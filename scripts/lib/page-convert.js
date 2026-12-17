/* 页面转换（2.3，2 号迁移用）：.page.js（组件树）→ HTML 页。
   是「DOM → 规范化 HTML」的序列化：节点树逐个映射成标签，和 资源/声明页.js 的渲染规则一一对应——
   属性顺序（class、style、data-note、其余属性）、文本在前、插槽子元素在前并带 slot、然后是子级；
   组件节点没写备注时的自动标识（auto-…）落成显式 data-note，原来靠它挂的笔记不会失联；状态浮层写成 data-state。
   不借转换改页面：原来的 div 加内联样式照旧转成 div 加内联样式，渲染结果不变；用套件重写是另一件事。
   换行和缩进只在不会改变显示的地方加（见 可分隔）：两个行内级的内容之间绝不插空白。
   纯函数，不动磁盘。
   用法：const r = pageConvert.转换(页面定义, { 登记表, 基础css, 组件css }) → { ok, html, 组件: [标签…], 问题: […] } */
"use strict";
const jsObject = require("./js-object.js");

const VOID = new Set("area base br col embed hr img input link meta param source track wbr".split(" "));
const RAW = new Set(["script", "style", "textarea"]);
const 块级标签 = new Set("address article aside blockquote body caption dd details dialog div dl dt fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hgroup hr html legend li main nav ol p pre section summary table tbody td tfoot th thead tr ul".split(" "));
const 行内标签 = new Set("a abbr audio b bdi bdo br button canvas cite code data dfn em i iframe img input kbd label map mark math meter noscript object output picture progress q ruby s samp select small span strong sub sup svg template textarea time u var video wbr".split(" "));
const RE_RULE = /(?:^|[}\s,])((?:\.[\w-]+)|(?:[a-z][\w-]*))\s*\{([^}]*)\}/g;
const RE_DISPLAY = /(?:^|;)\s*display\s*:\s*([^;]+)/i;

function 转义文本(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function 转义属性(s) {
  return 转义文本(s).replace(/"/g, "&quot;");
}

/* 样式表里「单类选择器」「单标签选择器」的 display 值：判断一个元素是不是行内级、容器是不是 flex / grid */
function display表(cssText) {
  const map = new Map();
  for (const m of String(cssText || "").matchAll(RE_RULE)) {
    const d = m[2].match(RE_DISPLAY);
    if (d && !map.has(m[1])) map.set(m[1], d[1].trim().toLowerCase());
  }
  return map;
}

function 是行内级(display) {
  return /^(inline|table|ruby)/i.test(String(display || "inline"));
}
function 是弹性容器(display) {
  return /^(inline-)?(flex|grid)$/i.test(String(display || ""));
}

function 收集显式备注(node, set) {
  if (!node || typeof node !== "object") return;
  if (node.备注) set.add(String(node.备注));
  (node.子级 || []).forEach((c) => 收集显式备注(c, set));
  if (node.插槽) Object.keys(node.插槽).forEach((k) => (node.插槽[k] || []).forEach((c) => 收集显式备注(c, set)));
}
function 收集组件(node, set) {
  if (!node || typeof node !== "object") return;
  if (node.组件) set.add(String(node.组件));
  (node.子级 || []).forEach((c) => 收集组件(c, set));
  if (node.插槽) Object.keys(node.插槽).forEach((k) => (node.插槽[k] || []).forEach((c) => 收集组件(c, set)));
}
function 路径文本(path) {
  return path.map((段) => {
    if (段[0] === "子级") return "c" + 段[1];
    if (段[0] === "插槽") return "s-" + 段[1] + "-" + 段[2];
    return String(段[0]);
  }).join("-");
}

function 转换(def, opts) {
  opts = opts || {};
  if (!def || typeof def !== "object" || !def.根 || typeof def.根 !== "object") return { ok: false, 错误: "页面定义缺 根 节点" };
  const 用到 = new Set();
  收集组件(def.根, 用到);
  if (def.状态) Object.keys(def.状态).forEach((k) => 收集组件(def.状态[k] && def.状态[k].浮层, 用到));
  const 登记表 = opts.登记表 || {};
  const 组件 = [];
  for (const tag of 用到) {
    const e = 登记表[tag];
    if (!e) return { ok: false, 错误: "组件没登记：" + tag + "（原型/组件/公共/登记表.js 里没有）" };
    组件.push({ 标签: tag, 目录: String(e.目录 || ""), 样式: !!e.样式 });
  }
  const display = display表(opts.基础css);
  for (const c of 组件) {
    const t = display表(opts.组件css && opts.组件css[c.标签]);
    t.forEach((v, k) => { if (!display.has(k)) display.set(k, v); });
  }

  const 显式备注 = new Set();
  收集显式备注(def.根, 显式备注);
  if (def.状态) Object.keys(def.状态).forEach((k) => 收集显式备注(def.状态[k] && def.状态[k].浮层, 显式备注));
  const 已用标识 = new Set();
  function 自动标识(path) {
    const base = "auto-" + (path.length ? 路径文本(path) : "root");
    let id = base, n = 2;
    while (显式备注.has(id) || 已用标识.has(id)) { id = base + "-" + n; n += 1; }
    已用标识.add(id);
    return id;
  }

  /* 元素的 display：内联样式 > 类 / 标签在样式表里的声明 > 标签缺省（自定义元素按块级） */
  function displayOf(标签, 类, 样式) {
    const d = String(样式 || "").match(RE_DISPLAY);
    if (d) return d[1].trim().toLowerCase();
    for (const c of String(类 || "").split(/\s+/).filter(Boolean)) if (display.has("." + c)) return display.get("." + c);
    if (display.has(标签)) return display.get(标签);
    if (块级标签.has(标签)) return "block";
    if (行内标签.has(标签)) return "inline";
    return "block";
  }

  /* 一个节点 → { 种类: "元素" | "文本", … }；文本节点保留原文，元素节点带属性表和孩子列表 */
  function 规范(node, path, 强制属性) {
    if (node === null || node === undefined) return { 种类: "文本", 文本: "" };
    if (typeof node === "string") return { 种类: "文本", 文本: node };
    if (typeof node !== "object") return { 种类: "文本", 文本: String(node) };
    if (node.文本 !== undefined && !node.标签 && !node.组件) return { 种类: "文本", 文本: String(node.文本) };
    const 标签 = String(node.组件 || node.标签 || "div").toLowerCase();
    const attrs = new Map();
    if (node.类) attrs.set("class", String(node.类));
    if (node.样式) attrs.set("style", String(node.样式));
    let 备注 = node.备注;
    if (!备注 && node.组件) 备注 = 自动标识(path);
    if (备注) attrs.set("data-note", String(备注));
    if (node.属性 && typeof node.属性 === "object") {
      Object.keys(node.属性).forEach((k) => attrs.set(k, String(node.属性[k])));
    }
    if (强制属性) 强制属性.forEach((v, k) => attrs.set(k, v));
    const 孩 = [];
    if (node.文本 !== undefined) 孩.push({ 种类: "文本", 文本: String(node.文本) });
    if (node.插槽 && typeof node.插槽 === "object") {
      Object.keys(node.插槽).forEach((name) => {
        (node.插槽[name] || []).forEach((child, i) => {
          const c = 规范(child, path.concat([["插槽", name, i]]));
          if (c.种类 === "元素") c.attrs.set("slot", String(name));
          孩.push(c);
        });
      });
    }
    (Array.isArray(node.子级) ? node.子级 : []).forEach((child, i) => { 孩.push(规范(child, path.concat([["子级", i]]))); });
    return { 种类: "元素", 标签, attrs, 孩, display: displayOf(标签, attrs.get("class"), attrs.get("style")), 行内原样: RAW.has(标签) };
  }

  const 缩进 = (d) => "  ".repeat(d);
  /* 相邻两个孩子之间能不能加换行：父容器是 flex / grid（空白节点不渲染），
     或者前一个、后有一个是块级（块前后的空白会折叠掉）。两个行内级之间一律不加 */
  function 可分隔(父, 前一个, 后一个) {
    if (是弹性容器(父.display)) return true;
    const 块 = (x) => x.种类 === "元素" && !是行内级(x.display);
    return 块(前一个) || 块(后一个);
  }

  function 序列化(el, d) {
    if (el.种类 === "文本") return 转义文本(el.文本);
    let open = "<" + el.标签;
    el.attrs.forEach((v, k) => { open += " " + k + '="' + 转义属性(v) + '"'; });
    open += ">";
    if (VOID.has(el.标签)) return open;
    const 孩 = el.孩.filter((c) => c.种类 === "元素" || c.文本 !== "");
    if (!孩.length) return open + "</" + el.标签 + ">";
    if (孩.every((c) => c.种类 === "文本")) return open + 孩.map((c) => (el.行内原样 ? c.文本 : 转义文本(c.文本))).join("") + "</" + el.标签 + ">";
    let inner = "";
    孩.forEach((c, i) => {
      if (i > 0 && 可分隔(el, 孩[i - 1], c)) inner += "\n" + 缩进(d + 1);
      inner += c.种类 === "元素" ? 序列化(c, d + 1) : 转义文本(c.文本);
    });
    const 尾 = 可分隔(el, 孩[孩.length - 1], { 种类: "元素", display: "block" }) ? "\n" + 缩进(d) : "";
    return open + inner + 尾 + "</" + el.标签 + ">";
  }

  const eol = opts.eol || "\n";
  const 名称 = String(def.名称 || "");
  const 尺寸 = String(def.尺寸 || "1440x900");
  const lines = [];
  lines.push("<!DOCTYPE html>");
  lines.push('<html lang="zh-CN" data-zcode-design data-page-name="' + 转义属性(名称) + '" data-page-size="' + 转义属性(尺寸) + '">');
  lines.push("<head>");
  lines.push('<meta charset="UTF-8">');
  lines.push('<meta name="viewport" content="width=device-width, initial-scale=1">');
  lines.push("<title>" + 转义文本(名称) + "</title>");
  lines.push("<!-- 由 upgrade 从 .page.js 转换（2 号迁移）：节点树逐个映射成标签，渲染结果不变。");
  lines.push("     新写页面用套件组件（资源/套件/，目录见技能的 references/套件目录.md）；本页照常可以手改。 -->");
  lines.push('<link rel="stylesheet" href="组件/公共/令牌.css">');
  lines.push('<link rel="stylesheet" href="组件/公共/基础.css">');
  组件.forEach((c) => { if (c.样式 && c.目录) lines.push('<link rel="stylesheet" href="组件/' + 转义属性(c.目录 + "/" + c.标签 + ".css") + '">'); });
  lines.push("</head>");
  lines.push("<body>");
  lines.push(缩进(1) + 序列化(规范(def.根, []), 1).replace(/\n/g, (m) => m + 缩进(1)));
  Object.keys(def.状态 || {}).forEach((scene) => {
    const overlay = def.状态[scene] && def.状态[scene].浮层;
    if (overlay === undefined || overlay === null) return;
    lines.push("");
    lines.push("<!-- 状态浮层「" + 转义文本(scene) + "」：地址带 ?scene=" + 转义文本(scene) + " 时显示（基础.js 统一处理 data-state） -->");
    const node = 规范(overlay, [["状态", scene]]);
    if (node.种类 === "元素") {
      node.attrs.set("data-state", String(scene));
      lines.push(缩进(1) + 序列化(node, 1).replace(/\n/g, (m) => m + 缩进(1)));
    } else {
      lines.push(缩进(1) + '<div data-state="' + 转义属性(scene) + '">' + 转义文本(node.文本) + "</div>");
    }
  });
  lines.push("");
  lines.push("<!-- 组件脚本在前、页面脚本在后；跳转动作登记在 组件/公共/路由.js -->");
  lines.push('<script src="组件/公共/图标.js"></script>');
  lines.push('<script src="组件/公共/路由.js"></script>');
  lines.push('<script src="组件/公共/基础.js"></script>');
  组件.forEach((c) => { if (c.目录) lines.push('<script src="组件/' + 转义属性(c.目录 + "/" + c.标签 + ".js") + '"></script>'); });
  lines.push('<script src="../资源/画布桥.js"></script>');
  lines.push("</body>");
  lines.push("</html>");
  return { ok: true, html: lines.join(eol) + eol, 组件: 组件.map((c) => c.标签), 问题: [] };
}

/* 读一份 .page.js 的源码 → 页面定义（不执行它） */
function 读取页面(src) {
  const r = jsObject.读取(src, "画布页面");
  if (!r.ok) return r;
  if (!r.值 || typeof r.值 !== "object" || !r.值.根 || typeof r.值.根 !== "object") return { ok: false, 错误: "页面定义缺 根 节点" };
  return r;
}
function 读取登记表(src) {
  const r = jsObject.读取(src, "组件登记");
  return r.ok && r.值 && typeof r.值 === "object" ? r.值 : {};
}

module.exports = { 转换, 读取页面, 读取登记表 };
