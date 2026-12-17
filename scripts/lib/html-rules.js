/* HTML 静态体检（2.3）：用分词器读 HTML 页，查套件词汇、令牌、数据块、状态标记、页面写法。
   和旧体检输出同一种问题对象 { 级别, 类别, 规则, 文件, 行, 列, 信息 }；行、列来自源码位置。
   级别的口径：
   - 套件词汇（未知的参数、插槽、数据块字段……）只管用了套件组件的页面，那都是新内容，写错就是错误；
   - 对所有 HTML 页生效的新规则（内联样式里的色值和字号、图标名、类名）先按警告上线一个版本，
     免得升级后存量项目的 verify 由绿变红（预设 1.2）。
   死链与路由（还没迁移、仍用路由表的项目）、未定义的组件、页面写法的旧规则仍由 scripts/legacy/lint-prototype.js 跑，这里不重复；
   按页名跳转的 data-go（目标存不存在、图上有没有线）在 scripts/lib/flow-rules.js。
   用法：const ctx = htmlRules.上下文(项目根, kit)；issues = htmlRules.检查页面(源码, ctx, "原型/xx.html") */
"use strict";
const fs = require("fs");
const path = require("path");
const tokens = require("./html-tokens.js");
const core = require("../legacy/lib/core.js");

const RE_HEX = /#(?:[0-9a-fA-F]{3,8})\b/g;
const RE_RGB = /rgba?\([^()]*\)/g;
const RE_SRC = /^#([\w.\-\u4e00-\u9fa5]+)$/;
/* 动态类 */
const 动态类 = new Set(["is-open", "is-active", "is-expanded", "is-hidden", "is-disabled", "is-selected", "is-current", "is-checked", "is-dragging", "is-over"]);

function walkCss(dir, out) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith(".") || e.name.startsWith("_") || e.name === "废弃") continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walkCss(full, out);
    else if (e.isFile() && /\.css$/i.test(e.name)) out.push(full);
  }
  return out;
}

function css类名(cssText, set) {
  /* 引擎脚本和页面脚本会动态切换的状态类（is-open 这类）样式里不一定有定义，不在这里收 */
  const src = String(cssText || "").replace(/\/\*[\s\S]*?\*\//g, "");
  (src.match(/\.(-?[_a-zA-Z][\w-]*)/g) || []).forEach((c) => set.add(c.slice(1)));
  return set;
}

/* 整个项目算一次的上下文：图标名、令牌、已知类名（2.4 起 data-go 的目标按 页面清单.js 查，在 lint-2 的图文一致体检里） */
function 上下文(root, kit) {
  const 图标名 = new Set();
  const iconDir = path.join(root, "原型", "图标");
  if (fs.existsSync(iconDir)) for (const n of fs.readdirSync(iconDir)) if (/\.svg$/i.test(n)) 图标名.add(n.replace(/\.svg$/i, ""));
  const 色令牌 = [];
  const 字号 = [];
  for (const t of core.parseTokens(root).令牌) {
    if (/^--font-(?!family)/.test(t.名称) && /^\d+(?:\.\d+)?px$/.test(t.值)) 字号.push({ 名称: t.名称, 值: t.值.toLowerCase() });
    const norm = core.normalizeColor(t.值);
    if (norm) 色令牌.push({ 名称: t.名称, norm, rgb: core.hexToRgb(norm) });
  }
  const 已知类 = new Set(动态类);
  css类名(core.readText(path.join(root, "原型/组件/公共/基础.css")), 已知类);
  for (const f of walkCss(path.join(root, "原型/组件"), [])) css类名(core.readText(f), 已知类);
  const kitCss = path.join(root, "资源/套件/套件.css");
  css类名(core.readText(fs.existsSync(kitCss) ? kitCss : path.join(kit.目录, "套件.css")), 已知类);
  return { 套件: kit, 图标名, 色令牌, 字号, 已知类 };
}

/* 数据块的内容和元数据里的「数据」规格对不对。返回 [{ 规则, 信息, 键 }]，键用来在源码里找行号 */
function 校验数据(规格, 值, 位置, out) {
  if (!规格 || !规格.类型) return;
  if (规格.类型 === "数组") {
    if (!Array.isArray(值)) { out.push({ 规则: "kit.data-shape", 信息: 位置 + "应是一个数组 [ … ]" }); return; }
    if (!规格.字段) return;
    值.forEach((it, i) => 校验数据({ 类型: "对象", 字段: 规格.字段 }, it, 位置 + " 第 " + (i + 1) + " 项", out));
    return;
  }
  if (规格.类型 === "对象") {
    if (!值 || typeof 值 !== "object" || Array.isArray(值)) { out.push({ 规则: "kit.data-shape", 信息: 位置 + "应是一个对象 { … }" }); return; }
    const 字段 = 规格.字段 || {};
    Object.keys(值).forEach((k) => { if (!(k in 字段)) out.push({ 规则: "kit.data-field-unknown", 信息: 位置 + " 的字段 " + k + " 不是这里认的（可用：" + Object.keys(字段).join("、") + "）", 键: k }); });
    Object.keys(字段).forEach((k) => {
      const f = 字段[k];
      const v = 值[k];
      if (v === undefined) { if (f.必填) out.push({ 规则: "kit.data-field-required", 信息: 位置 + " 缺少必填的 " + k }); return; }
      const 名 = 位置 + " 的 " + k;
      switch (f.类型) {
        case "string":
          if (typeof v !== "string" && typeof v !== "number") out.push({ 规则: "kit.data-field-type", 信息: 名 + " 应是文字", 键: k });
          break;
        case "number":
          if (typeof v !== "number" || !isFinite(v)) out.push({ 规则: "kit.data-field-type", 信息: 名 + " 应是数字", 键: k });
          break;
        case "boolean":
          if (typeof v !== "boolean") out.push({ 规则: "kit.data-field-type", 信息: 名 + " 应是 true / false", 键: k });
          break;
        case "enum":
          if ((f.选项 || []).map(String).indexOf(String(v)) === -1) out.push({ 规则: "kit.data-field-enum", 信息: 名 + '="' + v + '" 不在可选值里（' + (f.选项 || []).join(" / ") + "）", 键: k });
          break;
        case "数组":
        case "对象":
          校验数据(f, v, 名, out);
          break;
        default: break; /* any */
      }
    });
  }
}

function 检查页面(src, ctx, 文件) {
  const out = [];
  const 报 = (级别, 类别, 规则, pos, 信息) => out.push({ 级别, 类别, 规则, 文件, 行: pos ? pos.行 : null, 列: pos ? pos.列 : null, 信息 });
  const doc = tokens.解析(src);
  const kit = ctx.套件;
  doc.结构问题.forEach((p) => 报("错误", "页面写法", p.规则, p, p.信息));
  /* 本页 <style> 里定义的类也算已知 */
  const 已知类 = new Set(ctx.已知类);
  doc.元素.forEach((e) => { if (e.标签 === "style") css类名(e.原文, 已知类); });

  const 用了数据块 = new Set();
  const 状态名 = new Set();
  const 笔记标识 = new Map();
  let 用了套件 = false;
  let 有套件脚本 = false;
  let 有套件样式 = false;

  const 看颜色 = (raw, pos, 哪里) => {
    const norm = core.normalizeColor(raw);
    if (!norm) return;
    const same = ctx.色令牌.find((t) => t.norm === norm);
    if (same) { 报("警告", "颜色", "style.color", pos, 哪里 + "的色值 #" + norm + " 和令牌 " + same.名称 + " 相同：改用 var(" + same.名称 + ")"); return; }
    const rgb = core.hexToRgb(norm);
    const near = ctx.色令牌.map((t) => ({ 名称: t.名称, 差: Math.max(Math.abs(rgb[0] - t.rgb[0]), Math.abs(rgb[1] - t.rgb[1]), Math.abs(rgb[2] - t.rgb[2])) })).filter((t) => t.差 <= 8).sort((a, b) => a.差 - b.差)[0];
    报("警告", "颜色", "style.color", pos, near ? 哪里 + "的色值 #" + norm + " 和令牌 " + near.名称 + " 只差一点：确认后改用 var(" + near.名称 + ")" : 哪里 + "写死了色值 #" + norm + "：用 令牌.css 里的变量，没有合适的先加令牌");
  };
  const 看样式 = (styleText, pos, 哪里) => {
    const decl = String(styleText || "");
    const sizes = decl.match(/font-size\s*:\s*[^;]+/gi) || [];
    sizes.forEach((d) => {
      const val = d.replace(/^font-size\s*:\s*/i, "").trim().toLowerCase();
      if (/^var\(/.test(val) || !/\d/.test(val)) return;
      const same = ctx.字号.find((f) => f.值 === val);
      报("警告", "令牌", "style.font-size", pos, same ? 哪里 + "写死了字号 " + val + "，和令牌 " + same.名称 + " 相同：改用 var(" + same.名称 + ")" : 哪里 + "的字号 " + val + " 不是令牌字号（令牌.css 的 --font-*：" + ctx.字号.map((f) => f.值).join("、") + "）");
    });
    (decl.match(RE_HEX) || []).forEach((c) => 看颜色(c, pos, 哪里));
    (decl.match(RE_RGB) || []).forEach((c) => 看颜色(c, pos, 哪里));
  };

  for (const el of doc.元素) {
    const A = el.属性;
    if (el.标签 === "script" && /套件\.js$/.test(String(A.src || ""))) 有套件脚本 = true;
    if (el.标签 === "link" && /套件\.css$/.test(String(A.href || ""))) 有套件样式 = true;

    if ("data-state" in A) {
      if (!String(A["data-state"]).trim()) 报("错误", "组件", "kit.state-empty", el.属性位置["data-state"], 'data-state 的名字是空的：写 data-state="名称"，地址带 ?scene=名称 时显示它');
      else 状态名.add(String(A["data-state"]).trim());
    }
    if ("data-note" in A) {
      const id = String(A["data-note"]).trim();
      const prev = 笔记标识.get(id);
      if (prev) 报("错误", "组件", "kit.note-dup", el.属性位置["data-note"], 'data-note="' + id + '" 在这一页出现两次（第一次在第 ' + prev + " 行）：笔记标识要唯一");
      else 笔记标识.set(id, el.行);
    }
    if ("data-icon" in A && ctx.图标名.size && !ctx.图标名.has(String(A["data-icon"]).trim())) {
      报("警告", "组件", "icon.unknown", el.属性位置["data-icon"], 'data-icon="' + A["data-icon"] + '"：原型/图标/ 下没有这个图标（有：' + Array.from(ctx.图标名).join("、") + "）");
    }
    if ("class" in A) {
      const pos = el.属性位置.class;
      String(A.class).split(/\s+/).filter(Boolean).forEach((name) => {
        if (!已知类.has(name)) 报("警告", "页面写法", "class.unknown", pos, 'class="' + name + '" 没有定义：基础.css、套件.css、组件样式和本页 <style> 里都找不到');
      });
    }
    if ("style" in A) 看样式(A.style, el.属性位置.style, "style 属性里");

    if (!kit.标签集.has(el.标签)) continue;
    用了套件 = true;
    const meta = kit.组件[el.标签] || {};
    const 规则表 = meta.属性规则 || {};

    for (const name of Object.keys(A)) {
      if (kit.通用属性.has(name) || name === "slot" || kit.无障碍.indexOf(name) !== -1 || /^aria-/i.test(name)) continue;
      const r = 规则表[name];
      if (!r) {
        const 可用 = Object.keys(规则表);
        报("错误", "组件", "kit.attr-unknown", el.属性位置[name], "<" + el.标签 + "> 没有参数 " + name + (可用.length ? "（可用：" + 可用.join("、") + "）" : "（它不接受参数）"));
        continue;
      }
      const v = String(A[name]).trim();
      const 名 = "<" + el.标签 + "> 的 " + name;
      if (v === "") { if (r.必填) 报("错误", "组件", "kit.attr-required", el.属性位置[name], 名 + " 是必填的，不能是空值"); continue; }
      if (r.类型 === "enum" && (r.选项 || []).indexOf(v) === -1) {
        报("错误", "组件", "kit.attr-enum", el.属性位置[name], 名 + '="' + v + '" 不在可选值里（' + (r.选项 || []).join(" / ") + "）");
      } else if (r.类型 === "number") {
        const n = Number(v);
        if (!isFinite(n)) 报("错误", "组件", "kit.attr-type", el.属性位置[name], 名 + '="' + v + '" 要写数字');
        else if ((r.最小值 !== undefined && n < r.最小值) || (r.最大值 !== undefined && n > r.最大值)) 报("错误", "组件", "kit.attr-range", el.属性位置[name], 名 + '="' + v + '" 超出范围（' + r.最小值 + "～" + r.最大值 + "）");
      } else if (r.类型 === "boolean" && !/^(true|false|1|0|yes|no|on|off)$/i.test(v)) {
        报("错误", "组件", "kit.attr-type", el.属性位置[name], 名 + '="' + v + '" 要是 true / false（只写属性名也算 true）');
      } else if (r.类型 === "json") {
        try { JSON.parse(A[name]); } catch (err) { 报("错误", "组件", "kit.attr-json", el.属性位置[name], 名 + " 不是合法 JSON：" + (err && err.message ? err.message : err)); }
      } else if (el.标签 === "x-grid" && name === "cols") {
        /* 列数（1～12）或栅格模板（"200px 1fr"）；别的写法运行时会悄悄退回 2 列，这里要点出来 */
        if (/^\d+$/.test(v)) {
          if (Number(v) < 1 || Number(v) > 12) 报("错误", "组件", "kit.attr-range", el.属性位置[name], 名 + '="' + v + '" 列数要在 1～12 之间');
        } else if (!/(fr|px|%|rem|em|auto|minmax|repeat)/.test(v)) {
          报("错误", "组件", "kit.attr-type", el.属性位置[name], 名 + '="' + v + '" 要写列数（1～12）或栅格模板（如 "200px 1fr"）');
        }
      }
    }
    Object.keys(规则表).forEach((name) => {
      if (规则表[name].必填 && !(name in A)) 报("错误", "组件", "kit.attr-required", { 行: el.行, 列: el.列 }, "<" + el.标签 + "> 缺少必填的参数 " + name);
    });
    if ("style" in A) 报("警告", "组件", "kit.inline-style", el.属性位置.style, "<" + el.标签 + "> 上写了 style：排版用参数（gap、align、justify …）；确有需要就写一个 class 放进本页 <style>");

    const 插槽名 = new Set((meta.插槽 || []).map((s) => s.名称));
    el.子.forEach((child) => {
      if ("slot" in child.属性) {
        const s = child.属性.slot;
        if (!插槽名.has(s)) 报("错误", "组件", "kit.slot-unknown", child.属性位置.slot, 'slot="' + s + '" 不是 <' + el.标签 + "> 的插槽（" + ((meta.插槽 || []).map((x) => x.名称 || "默认").join("、") || "它没有插槽") + "）；不写 slot 的内容进默认插槽");
      } else if (!插槽名.has("")) {
        报("错误", "组件", "kit.content-dropped", { 行: child.行, 列: child.列 }, "<" + el.标签 + "> 不放内容（它没有默认插槽），写在里面的 <" + child.标签 + "> 显示时会丢掉");
      }
    });
    if (!插槽名.has("") && el.文本位置) 报("错误", "组件", "kit.content-dropped", el.文本位置, "<" + el.标签 + "> 不放内容（它没有默认插槽），写在里面的文字显示时会丢掉");

    if (el.标签 === "x-dialog" && !("hidden" in A) && !("data-state" in A)) {
      报("警告", "组件", "kit.dialog-always", { 行: el.行, 列: el.列 }, "<x-dialog> 既没有 hidden 也没有 data-state：页面一打开就盖着这个弹窗。普通弹窗写 hidden，用 data-open / data-close 开关；状态浮层写 data-state=\"名称\"");
    }
  }

  /* 数据块：src 指向的块存不存在、内容合不合组件认的形状；块本身的 JSON 对不对 */
  for (const el of doc.元素) {
    if (!kit.标签集.has(el.标签) || !("src" in el.属性)) continue;
    const m = String(el.属性.src).trim().match(RE_SRC);
    if (!m) { 报("错误", "组件", "kit.data-src", el.属性位置.src, '<' + el.标签 + ' 的 src="' + el.属性.src + '" 写法不对：写成 src="#数据块的 id"'); continue; }
    const block = doc.数据块.get(m[1]);
    if (!block) { 报("错误", "组件", "kit.data-missing", el.属性位置.src, 'src="' + el.属性.src + '"：页面里没有 id 为「' + m[1] + '」的数据块（<script type="application/json" id="…">）'); continue; }
    用了数据块.add(m[1]);
    if (!block.ok) continue;
    const 问题 = [];
    校验数据(kit.组件[el.标签].数据, block.数据, "", 问题);
    问题.forEach((p) => {
      /* 位置落在数据块上；能按字段名在块里找到时就指到那一行 */
      let pos = { 行: block.行, 列: 1 };
      if (p.键) {
        const k = block.内容.indexOf(JSON.stringify(p.键));
        if (k !== -1) pos = { 行: block.行 + block.内容.slice(0, k).split("\n").length - 1, 列: 1 };
      }
      报("错误", "组件", p.规则, pos, "数据块 #" + m[1] + "（给 <" + el.标签 + "> 用）" + p.信息);
    });
  }
  for (const [id, block] of doc.数据块) {
    if (!block.ok) {
      const lm = String(block.错误).match(/line (\d+)/);
      报("错误", "组件", "kit.data-json", { 行: block.行 + (lm ? Number(lm[1]) - 1 : 0), 列: 1 }, "数据块 #" + id + " 不是合法 JSON：" + block.错误);
    } else if (!用了数据块.has(id)) {
      报("提示", "组件", "kit.data-unused", { 行: block.行, 列: 1 }, "数据块 #" + id + " 没有组件引用：删掉，或者给组件写 src=\"#" + id + '"');
    }
  }

  /* 状态：<html data-page-states="a=状态A,…"> 里列了名字，页面里却没对应的 data-state */
  const html = doc.元素.find((e) => e.标签 === "html");
  if (html && html.属性["data-page-states"]) {
    String(html.属性["data-page-states"]).split(/[,，]/).forEach((piece) => {
      const key = piece.split("=")[0].trim();
      if (key && !状态名.has(key)) 报("提示", "组件", "kit.state-unmarked", html.属性位置["data-page-states"], 'data-page-states 里的 "' + key + '" 在页面里没有对应的 data-state="' + key + '"');
    });
  }

  if (用了套件) {
    if (!有套件脚本) 报("错误", "页面写法", "kit.requires", null, "页面用了套件组件，但没有引入 ../资源/套件/套件.js（放在 基础.js 之后）");
    if (!有套件样式) 报("错误", "页面写法", "kit.requires", null, "页面用了套件组件，但没有引入 ../资源/套件/套件.css（放在 基础.css 之后）");
  }
  return out;
}

module.exports = { 上下文, 检查页面, 校验数据 };
