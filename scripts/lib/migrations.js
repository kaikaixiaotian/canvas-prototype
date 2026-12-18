/* 迁移清单（2.2 起）：每个迁移是一步「把存量项目从旧写法改到新写法」的操作，由 upgrade 命令按编号依次执行。
   框架和备份在 upgrade.js；这里只放迁移本身。约定：
     - 只增不改：已经发布过的迁移不要改写内容——存量项目按编号记录「已执行」，改了也不会再跑；要调整就追加新编号。
     - 检测(root) 返回会被改写的文件（相对项目根、正斜杠路径），空数组表示这个项目不需要；只读，不写盘。
     - 执行(root) 真正改写，返回 { 改了: [文件…], 跳过: [{ 文件, 原因 }] }。备份由框架按「检测」的结果统一做，
       所以「检测」和「执行」必须用同一个判断。
     - 幂等：迁移过的文件，「检测」必须返回空。
     - 认不出的文件不动，放进「跳过」并写明原因；宁可漏迁，不冲掉项目自己改过的东西。
     - 要删旧文件（如 2 号迁移转换后删掉 .page.js、4 号迁移删掉不再加载的 旧编辑器目录）时，
       旧文件必须在「检测」的清单里——框架按清单先备份再执行。 */
"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { writeAtomic } = require("./atomic-write.js");

const sha = (s) => crypto.createHash("sha256").update(s, "utf8").digest("hex");

/* ===== 1 号迁移：标注渲染器收编 =====
   2.2 之前每个标注文件都自带一份 <style> 和两段程序（画布联动 + 色带渲染），约 220 行，
   渲染程序里的实体转义 bug（「< 20,000」显示成「&lt; 20,000」）因此修不到存量标注。
   现在样式在 资源/标注样式.css、程序在 资源/标注渲染.js（由引擎升级带进项目），
   这个迁移把标注文件里那两段换成一行引用，标注文件只剩数据块。
   只有样式段和程序段与 2.2 之前的模板逐字一致（按哈希比，忽略换行符和首尾空白）的文件才改写。 */
const 旧样式哈希 = "5cabd16e2feb4f9b85fd46c082c8f72d5f71bed6e6341b60320e4098c952d7a3";
const 旧程序哈希 = "b0ac8fbee3ee7e929db79b59f7ffe65f93e6f2842282d0993d4e3e4c2256c296";
const 旧程序标记 = "<!-- ===== 下面是程序，不用改；复制本页做新标注时整段保留 ===== -->";
const 样式引用 = '<link rel="stylesheet" href="../资源/标注样式.css">';
const 新尾部 = "<!-- 样式在 资源/标注样式.css，渲染程序在 资源/标注渲染.js：复制本页做新标注时这一行原样保留 -->\n" +
  '<script src="../资源/标注渲染.js"></script>\n';

/* 纯函数：一份标注文件的内容 → 改写后的内容，或不能改的原因。不动磁盘 */
function 改写标注(raw) {
  const bom = raw.charCodeAt(0) === 0xfeff ? "\uFEFF" : "";
  const body = bom ? raw.slice(1) : raw;
  const crlf = (body.match(/\r\n/g) || []).length > (body.match(/(?<!\r)\n/g) || []).length;
  const text = body.replace(/\r\n/g, "\n");
  if (text.includes("资源/标注渲染.js")) return { ok: false, 已迁移: true, 原因: "已经是新格式" };
  const style = text.match(/<style>[\s\S]*?<\/style>/);
  if (!style) return { ok: false, 原因: "找不到 <style> 样式段" };
  if (sha(style[0].slice(7, -8).trim()) !== 旧样式哈希) return { ok: false, 原因: "样式段和 2.2 之前的模板不一致（被改过）" };
  const start = text.indexOf(旧程序标记);
  const end = text.lastIndexOf("</body>");
  if (start < 0 || end < 0 || end < start) return { ok: false, 原因: "找不到程序段的标记注释" };
  if (sha(text.slice(start, end).trim()) !== 旧程序哈希) return { ok: false, 原因: "程序段和 2.2 之前的模板不一致（被改过）" };
  /* 先改靠后的程序段，再改靠前的样式段：前者的位置不受后者影响 */
  let out = text.slice(0, start) + 新尾部 + text.slice(end);
  out = out.replace(style[0], 样式引用);
  if (crlf) out = out.replace(/\n/g, "\r\n");
  return { ok: true, 文本: bom + out };
}

function 标注文件列表(root) {
  const dir = path.join(root, "标注");
  let names = [];
  try { names = fs.readdirSync(dir); } catch (err) { return []; }
  return names.filter((n) => /\.html$/i.test(n)).sort().map((n) => "标注/" + n);
}

function 逐个处理(root, 写) {
  const 改了 = [], 跳过 = [];
  标注文件列表(root).forEach((rel) => {
    let raw;
    try { raw = fs.readFileSync(path.join(root, rel), "utf8"); } catch (err) { 跳过.push({ 文件: rel, 原因: "读不出来：" + err.message }); return; }
    const r = 改写标注(raw);
    if (!r.ok) { if (!r.已迁移) 跳过.push({ 文件: rel, 原因: r.原因 }); return; }
    if (写) {
      const w = writeAtomic(path.join(root, rel), r.文本);
      if (!w.ok) { 跳过.push({ 文件: rel, 原因: "写入失败：" + w.error }); return; }
    }
    改了.push(rel);
  });
  return { 改了, 跳过 };
}

/* ===== 2 号迁移：声明页转 HTML（2.3） =====
   2.0 把页面写成 .page.js（组件树 JSON），2.3 起页面是普通 HTML。这个迁移把 原型/*.page.js 逐个转成同名 .html：
   节点树按 资源/声明页.js 的渲染规则逐个映射成标签（page-convert.js），渲染结果不变；
   页面清单.js、路由表、笔记头部里写着的 .page.js 路径同步改成 .html；转换成功后删掉 .page.js（升级前已备份）。
   认不出的不动：读不出、同名 .html 已存在、用到的组件没登记——放进「跳过」并写明原因。 */
const convert = require("./page-convert.js");

/* 相对路径 → 绝对路径，并保证没跑出项目根 */
function inside(root, rel) {
  const base = path.resolve(root);
  const abs = path.resolve(base, rel);
  if (abs !== base && !abs.startsWith(base + path.sep)) throw new Error("路径跑出项目之外：" + rel);
  return abs;
}
function 读(root, rel) {
  try { return fs.readFileSync(inside(root, rel), "utf8"); } catch (err) { return null; }
}
function 换行符(text) {
  const crlf = (text.match(/\r\n/g) || []).length;
  const lf = (text.match(/(?<!\r)\n/g) || []).length;
  return crlf > lf ? "\r\n" : "\n";
}

function 原型页列表(root) {
  let names = [];
  try { names = fs.readdirSync(inside(root, "原型")); } catch (err) { return []; }
  return names.filter((n) => /\.page\.js$/i.test(n)).sort();
}
function 笔记文件列表(root, rel, out) {
  let names = [];
  try { names = fs.readdirSync(inside(root, rel), { withFileTypes: true }); } catch (err) { return out; }
  for (const e of names) {
    if (e.name.startsWith(".") || e.name.startsWith("_")) continue;
    const r = rel + "/" + e.name;
    if (e.isDirectory()) 笔记文件列表(root, r, out);
    else if (e.isFile() && /\.md$/i.test(e.name)) out.push(r);
  }
  return out;
}

/* 引号里的 原型/xx.page.js（可带 ?参数）→ 原型/xx.html。只动引号里的路径文字，别的一个字节不碰 */
function 改写引号里的页面路径(text) {
  return text.replace(/(["'])原型\/([^"'`\r\n]*?)\.page\.js/g, (all, q, mid) => q + "原型/" + mid + ".html");
}
/* 路由表：经统一渲染壳打开的声明页 → 直接到 .html；?页=../原型/xx.page.js&scene=done → ../原型/xx.html?scene=done */
function 改写路由(text) {
  return text.replace(/(["'])\.\.\/资源\/声明页\.html\?页=\.\.\/原型\/([^"'`&\r\n]+?)\.page\.js(?:&scene=([^"'`&\r\n]+))?\1/g,
    (all, q, name, scene) => q + "../原型/" + name + ".html" + (scene ? "?scene=" + scene : "") + q);
}
/* 笔记头部「卡片: 原型/xx.page.js?scene=done」 */
function 改写笔记卡片(text) {
  return text.replace(/(^卡片:[ \t]*)原型\/([^\r\n]*?)\.page\.js/gm, (all, head, mid) => head + "原型/" + mid + ".html");
}

function 转换一页(root, name) {
  const stem = name.replace(/\.page\.js$/i, "");
  const htmlRel = "原型/" + stem + ".html";
  if (fs.existsSync(inside(root, htmlRel))) return { ok: false, 原因: "同名的 " + htmlRel + " 已经存在，不覆盖" };
  const src = 读(root, "原型/" + name);
  if (src === null) return { ok: false, 原因: "读不出来" };
  const def = convert.读取页面(src);
  if (!def.ok) return { ok: false, 原因: "认不出这份页面文件：" + def.错误 };
  const 登记表 = convert.读取登记表(读(root, "原型/组件/公共/登记表.js") || "");
  const 组件css = {};
  Object.keys(登记表).forEach((tag) => {
    const 目录 = 登记表[tag] && 登记表[tag].目录;
    if (目录) 组件css[tag] = 读(root, "原型/组件/" + String(目录).replace(/\\/g, "/") + "/" + tag + ".css") || "";
  });
  const r = convert.转换(def.值, { 登记表, 基础css: 读(root, "原型/组件/公共/基础.css") || "", 组件css, eol: 换行符(src) });
  if (!r.ok) return { ok: false, 原因: r.错误 };
  return { ok: true, 源: "原型/" + name, 目标: htmlRel, 文本: r.html };
}

/* 只读：这次会转哪些页、改哪些文件。检测和执行都用它，判断才一致 */
function 页面迁移计划(root) {
  const 改了 = [];
  const 跳过 = [];
  const 转换 = [];
  原型页列表(root).forEach((name) => {
    const r = 转换一页(root, name);
    if (!r.ok) { 跳过.push({ 文件: "原型/" + name, 原因: r.原因 }); return; }
    转换.push(r);
    改了.push(r.目标, r.源);
  });
  const 文本改写 = [];
  if (转换.length) {
    [["页面清单.js", 改写引号里的页面路径], ["原型/组件/公共/路由.js", (t) => 改写引号里的页面路径(改写路由(t))]].forEach(([rel, fn]) => {
      const old = 读(root, rel);
      if (old === null) return;
      const 文本 = fn(old);
      if (文本 !== old) { 文本改写.push({ 文件: rel, 文本 }); 改了.push(rel); }
    });
    笔记文件列表(root, "笔记", []).forEach((rel) => {
      const old = 读(root, rel);
      if (old === null) return;
      const 文本 = 改写笔记卡片(old);
      if (文本 !== old) { 文本改写.push({ 文件: rel, 文本 }); 改了.push(rel); }
    });
  }
  return { 改了, 跳过, 转换, 文本改写 };
}

function 执行页面迁移(root) {
  const p = 页面迁移计划(root);
  const 改了 = [];
  p.转换.forEach((c) => {
    const w = writeAtomic(inside(root, c.目标), c.文本);
    if (!w.ok) { p.跳过.push({ 文件: c.源, 原因: "写入失败：" + w.error + "（" + c.目标 + "）" }); return; }
    /* 新页面写成功才删旧的；旧文件升级前已经备份进 _升级备份/ */
    try { fs.unlinkSync(inside(root, c.源)); } catch (err) { p.跳过.push({ 文件: c.源, 原因: "新页面已写入 " + c.目标 + "，但旧文件删不掉：" + err.message }); }
    改了.push(c.目标, c.源);
  });
  p.文本改写.forEach((f) => {
    if (!p.转换.some((c) => 改了.includes(c.目标))) return;
    const w = writeAtomic(inside(root, f.文件), f.文本);
    if (w.ok) 改了.push(f.文件);
    else p.跳过.push({ 文件: f.文件, 原因: "路径改写失败：" + w.error });
  });
  return { 改了, 跳过: p.跳过 };
}

/* ===== 3 号迁移：跳转写页名（2.3，D3 图即事实） =====
   2.3 及之前页面里的跳转写路由动作名（data-go="member.detail"），登记在 原型/组件/公共/路由.js；
   2.3 起写目标页名（页面文件名去扩展名），由 页面清单.js 解析，路由表取消。这个迁移：
     - 按旧路由表把 原型/*.html 里的 data-go="动作名"（标签里的、数据块里转义的）、<x-shell menu='[{ "go": "动作名" }]'>、
       数据块里的 "go": "动作名"、页面脚本里的 跳转("动作名") 改成页名；路由的「到」带 ?scene= 时给标签补 data-params；
     - 原型/组件/ 下脚本里的 go: "动作名" / 动作: "动作名"（菜单.js、组件自带的菜单数据）改成页名；
     - 页面改动.js 里字段是 属性:data-go 的原值 / 新值同步改（不然 verify 会把用户改动报成被覆盖）；
     - 页面里的 <script src="组件/公共/路由.js"> 换成 跳转.js（模板那一份写进项目）；用了 data-go 却没引入的页面补上；
     - 项目里已经没有 .page.js 时删掉 路由.js（升级前已备份）；还有转不了的 .page.js 时留着（声明页仍靠它）。
   认不出的不动：没有路由表、表解析不出、动作名不在表里——这些 data-go 原样留着，写进「跳过」（体检会报）。 */
const jsObject = require("./js-object.js");
const 补丁 = require("../../assets/template/资源/页面补丁.js");
const 跳转脚本 = "原型/组件/公共/跳转.js";
const 路由脚本 = "原型/组件/公共/路由.js";
const 模板目录 = path.join(__dirname, "../../assets/template");

/* 去掉 JS 注释（字符串里的 // 和 /* 不算）。只给解析路由表用，不写回 */
function 去注释(src) {
  let out = "", i = 0;
  while (i < src.length) {
    const c = src[i], d = src[i + 1];
    if (c === "/" && d === "/") { while (i < src.length && src[i] !== "\n") i += 1; continue; }
    if (c === "/" && d === "*") { i += 2; while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) i += 1; i = Math.min(src.length, i + 2); continue; }
    if (c === "\"" || c === "'" || c === "`") {
      out += c; i += 1;
      while (i < src.length && src[i] !== c) {
        if (src[i] === "\\") { out += src[i] + (src[i + 1] || ""); i += 2; } else { out += src[i]; i += 1; }
      }
      out += c; i += 1; continue;
    }
    out += c; i += 1;
  }
  return out;
}

/* 解析路由表：window.路由 = { "键": { 到: "…", … }, … } → 条目 [{ 键, 到 }]。不执行文件内容。
   返回 { 存在, ok, 条目 }：文件不在 → 存在: false；找不到 window.路由 或括号配不上 → ok: false */
function 解析路由表(text) {
  if (text === null) return { 存在: false, ok: false, 条目: [] };
  const src = 去注释(String(text).replace(/^\uFEFF/, ""));
  const head = src.match(/window\.路由\s*=\s*\{/);
  if (!head) return { 存在: true, ok: false, 条目: [] };
  let depth = 0, end = -1;
  for (let i = head.index + head[0].length - 1; i < src.length; i += 1) {
    if (src[i] === "{") depth += 1;
    else if (src[i] === "}") { depth -= 1; if (depth === 0) { end = i; break; } }
  }
  if (end === -1) return { 存在: true, ok: false, 条目: [] };
  const body = src.slice(head.index + head[0].length, end);
  const 条目 = [];
  for (const m of body.matchAll(/(['"]?)([\w.$-]+)\1\s*:\s*\{([^{}]*)\}/g)) {
    const tm = m[3].match(/到\s*:\s*(['"])([^'"]*)\1/);
    条目.push({ 键: m[2], 到: tm ? tm[2] : "" });
  }
  if (!条目.length && body.trim() !== "") return { 存在: true, ok: false, 条目 };
  return { 存在: true, ok: true, 条目 };
}

/* 路由的「到」→ 目标页。「到」写相对 原型/ 的路径（../原型/X.html、X.html），可带 ?scene=…；
   2.2 之前的声明页写法 ../资源/声明页.html?页=../原型/X.page.js&scene=done 也认。
   返回 { 页名, 参数 }；不是 HTML 页面（目标 .page.js 没转成）返回 null */
function 到到页名(到) {
  const s = String(到 || "").trim();
  const q = s.indexOf("?");
  let p = q >= 0 ? s.slice(0, q) : s;
  let query = q >= 0 ? s.slice(q + 1) : "";
  if (/声明页\.html$/i.test(p)) {
    const kv = query.split("&").map((x) => x.split("=")).find((x) => x[0] === "页");
    if (!kv) return null;
    p = decodeURIComponent(kv.slice(1).join("=") || "");
    query = query.split("&").filter((x) => x.split("=")[0] !== "页").join("&");
  }
  if (!/\.html?$/i.test(p)) return null;
  return { 页名: p.slice(p.lastIndexOf("/") + 1).replace(/\.html?$/i, ""), 参数: query };
}

/* 把一份文本里的动作名换成页名。表：Map 动作名 → { 页名, 参数 }；统计.改了 记换了几处 */
function 改写跳转文本(text, 表, 统计) {
  const 换 = (action) => 表.get(String(action === undefined || action === null ? "" : action).trim()) || null;
  let out = text;
  /* ① 开始标签里的 data-go="动作名"：换页名；「到」带参数而这个标签没有 data-params 时补上 */
  out = out.replace(/<[a-zA-Z](?:"[^"]*"|'[^']*'|[^'">])*>/g, (tag) => {
    if (!/\bdata-go\s*=/.test(tag)) return tag;
    return tag.replace(/\bdata-go(\s*=\s*)(["'])([^"']*?)\2/g, (all, eq, q, val) => {
      const t = 换(val);
      if (!t) return all;
      统计.改了 += 1;
      return "data-go" + eq + q + t.页名 + q + (t.参数 && !/\bdata-params\s*=/.test(tag) ? " data-params=" + q + t.参数 + q : "");
    });
  });
  /* ② 数据块里（JSON 字符串内）的转义写法 data-go=\"动作名\" */
  out = out.replace(/\bdata-go(\s*=\s*)\\(["'])([^"'\\]*?)\\\2/g, (all, eq, q, val, offset) => {
    const t = 换(val);
    if (!t) return all;
    统计.改了 += 1;
    const 附近 = out.slice(offset, offset + 160);
    return "data-go" + eq + "\\" + q + t.页名 + "\\" + q + (t.参数 && !/\bdata-params/.test(附近) ? " data-params=\\" + q + t.参数 + "\\" + q : "");
  });
  /* ③ JSON 里的 "go": "动作名"（x-shell 的 menu 参数、x-tabs 的数据块） */
  out = out.replace(/("go"\s*:\s*)"([^"\\]*)"/g, (all, head, val) => {
    const t = 换(val);
    if (!t) return all;
    统计.改了 += 1;
    return head + JSON.stringify(t.页名);
  });
  /* ④ 页面脚本里的直接调用：跳转("动作名"（中文前面的 \b 不成立，不写词界） */
  out = out.replace(/(跳转\(\s*)(["'])([^"'\\]*)\2/g, (all, head, q, val) => {
    const t = 换(val);
    if (!t) return all;
    统计.改了 += 1;
    return head + q + t.页名 + q;
  });
  /* ⑤ 旧说法的注释、引入的脚本 */
  out = out.replace(/跳转动作登记在 组件\/公共\/路由\.js/g, () => "跳转写目标页名（data-go），由 组件/公共/跳转.js 按清单解析");
  out = out.replace(/(<script\s+src=["'])组件\/公共\/路由\.js(["'])/g, (all, a, b) => a + "组件/公共/跳转.js" + b);
  /* ⑥ 用了 data-go 却没有引入跳转脚本：补在 基础.js 之前（没有 基础.js 就补在 </body> 之前） */
  if (/\bdata-go\s*=/.test(out.replace(/<!--[\s\S]*?-->/g, "")) && !/组件\/公共\/跳转\.js/.test(out)) {
    const eol = 换行符(out);
    const 基础 = out.match(/[ \t]*<script\s+src=["']组件\/公共\/基础\.js["']\s*><\/script>/);
    if (基础) out = out.replace(基础[0], (m) => 基础[0].match(/^[ \t]*/)[0] + '<script src="组件/公共/跳转.js"></script>' + eol + m);
    else out = out.replace(/<\/body>/i, (m) => '<script src="组件/公共/跳转.js"></script>' + eol + m);
    统计.补脚本 = true;
  }
  return out;
}

/* 组件脚本（原型/组件/ 下所有 .js）：菜单数据里的 go: "动作名" / 动作: "动作名"、直接调用、依赖注释。
   生成物（图标.js、登记表.js）和跳转 / 路由两个公共脚本不碰 */
function 组件脚本列表(root) {
  const out = [];
  const walk = (rel) => {
    let names = [];
    try { names = fs.readdirSync(inside(root, rel), { withFileTypes: true }); } catch (err) { return; }
    for (const e of names) {
      if (e.name.startsWith(".") || e.name.startsWith("_")) continue;
      const r = rel + "/" + e.name;
      if (e.isDirectory()) walk(r);
      else if (e.isFile() && /\.js$/.test(e.name) && !/\/(图标|登记表|跳转|路由)\.js$/.test(r)) out.push(r);
    }
  };
  walk("原型/组件");
  return out.sort();
}
function 改写组件脚本(text, 表, 统计) {
  const 换 = (action) => 表.get(String(action === undefined || action === null ? "" : action).trim()) || null;
  let out = text.replace(/(^|[^\w$.])(go|动作)(\s*:\s*)(["'])([^"'\\]*)\4/g, (all, pre, key, eq, q, val) => {
    const t = 换(val);
    if (!t) return all;
    统计.改了 += 1;
    return pre + key + eq + q + t.页名 + q;
  });
  out = out.replace(/(跳转\(\s*)(["'])([^"'\\]*)\2/g, (all, head, q, val) => {
    const t = 换(val);
    if (!t) return all;
    统计.改了 += 1;
    return head + q + t.页名 + q;
  });
  return out.replace(/组件\/公共\/路由\.js/g, () => "组件/公共/跳转.js");
}

/* 页面改动.js：字段是 属性:data-go 的条目，原值 / 新值是动作名的一起换。读不出来或没有要换的返回 null */
function 改写改动日志(text, 表) {
  const got = jsObject.读取(text, "页面改动");
  if (!got.ok) return null;
  let n = 0;
  const 换值 = (v) => {
    const t = typeof v === "string" ? 表.get(v.trim()) : null;
    if (!t) return v;
    n += 1;
    return t.页名;
  };
  ((got.值 && got.值.改动) || []).forEach((e) => {
    if (e && e.字段 === "属性:data-go") { e.原值 = 换值(e.原值); e.新值 = 换值(e.新值); }
  });
  return n ? 补丁.日志文本(got.值) : null;
}

/* 只读：这次会改哪些文件。检测和执行都用它，判断才一致 */
function 跳转迁移计划(root) {
  const 空 = { 改了: [], 跳过: [], 文本改写: [], 新建: [], 删除: [] };
  const 路由文本 = 读(root, 路由脚本);
  const 表信息 = 解析路由表(路由文本);
  let 原型文件 = [];
  try { 原型文件 = fs.readdirSync(inside(root, "原型")); } catch (err) { 原型文件 = []; }
  const 页面们 = 原型文件.filter((n) => /\.html$/i.test(n)).sort().map((n) => "原型/" + n);
  const 有页面引用路由 = 页面们.some((rel) => /组件\/公共\/路由\.js/.test(读(root, rel) || ""));
  if (!表信息.存在 && !有页面引用路由) return 空;
  if (表信息.存在 && !表信息.ok) {
    空.跳过.push({ 文件: 路由脚本, 原因: "路由表解析不出（找不到 window.路由 = { … } 或括号配不上），认不出动作名对应的页面，整个迁移跳过" });
    return 空;
  }
  const 表 = new Map();
  const 跳过 = [];
  表信息.条目.forEach((e) => {
    const t = 到到页名(e.到);
    if (!t) 跳过.push({ 文件: 路由脚本, 原因: "路由「" + e.键 + "」的「到」不是 HTML 页面（" + (e.到 || "没写") + "）：用到它的 data-go 没法改，保持原样" });
    else 表.set(e.键, t);
  });
  const 文本改写 = [];
  const 统计 = { 改了: 0 };
  const 计划改 = (rel, 文本) => { if (文本 !== null) 文本改写.push({ 文件: rel, 文本 }); };
  页面们.forEach((rel) => {
    const old = 读(root, rel);
    if (old === null) return;
    const t = 改写跳转文本(old, 表, 统计);
    if (t !== old) 计划改(rel, t);
  });
  组件脚本列表(root).forEach((rel) => {
    const old = 读(root, rel);
    if (old === null) return;
    const t = 改写组件脚本(old, 表, 统计);
    if (t !== old) 计划改(rel, t);
  });
  const 日志 = 读(root, "页面改动.js");
  if (日志 !== null) 计划改("页面改动.js", 改写改动日志(日志, 表));
  /* 跳转.js：项目里没有就写模板那一份；有而且被项目改过（和模板不一样）就不动 */
  const 模板跳转 = fs.readFileSync(path.join(模板目录, 跳转脚本), "utf8");
  const 项目跳转 = 读(root, 跳转脚本);
  const 新建 = [];
  if (项目跳转 === null) 新建.push({ 文件: 跳转脚本, 文本: 模板跳转 });
  else if (项目跳转.replace(/\r\n/g, "\n") !== 模板跳转.replace(/\r\n/g, "\n")) 跳过.push({ 文件: 跳转脚本, 原因: "项目改过 跳转.js，不覆盖" });
  /* 路由.js：还有转不成 HTML 的 .page.js 时留着（声明页仍靠它），否则删掉 */
  const 删除 = [];
  if (路由文本 !== null && !原型页列表(root).length) 删除.push(路由脚本);
  return { 改了: 文本改写.map((f) => f.文件).concat(新建.map((f) => f.文件), 删除), 跳过, 文本改写, 新建, 删除 };
}

function 执行跳转迁移(root) {
  const p = 跳转迁移计划(root);
  const 改了 = [];
  const 写 = (rel, 文本) => {
    const w = writeAtomic(inside(root, rel), 文本);
    if (w.ok) 改了.push(rel);
    else p.跳过.push({ 文件: rel, 原因: "写入失败：" + w.error });
  };
  p.文本改写.forEach((f) => 写(f.文件, f.文本));
  p.新建.forEach((f) => 写(f.文件, f.文本));
  /* 页面都换好了才删路由表；旧文件升级前已经备份进 _升级备份/ */
  p.删除.forEach((rel) => {
    try { fs.unlinkSync(inside(root, rel)); 改了.push(rel); } catch (err) { p.跳过.push({ 文件: rel, 原因: "删除失败：" + err.message }); }
  });
  return { 改了, 跳过: p.跳过 };
}

/* ===== 4 号迁移：清掉旧笔记编辑器（笔记区换 Milkdown） =====
   笔记编辑器已换成 Milkdown kit（资源/编辑器/milkdown/ + 笔记适配.js + 笔记编辑器.js），
   模板里的 资源/编辑器/cherry/（Cherry Markdown 0.11.14 的运行文件，约 3.1MB）已经删掉；
   引擎升级只增不删，存量项目里多出来的这一份靠这个迁移清掉。
     - 「检测」列出 cherry 目录下存在的全部文件（递归子目录；相对项目根、正斜杠路径；目录不存在返回 []）；
     - 「执行」逐个删掉这些文件（框架按「检测」的清单先备份进 _升级备份/），文件删完再把清空的目录从里往外删掉；
       单个文件删不掉（只读盘、被占用）进「跳过」并写明原因，不中断整个迁移；
     - 符号链接不跟随：每个路径都按 fs.lstatSync 判断（readdir 带类型时个别平台会把链接标成目标的样子，不可靠），
       链接——包括指向目录的——当作一个文件列进「检测」，执行时只 unlink 链接本身，不碰链接指向的东西；
       cherry 目录本身是个链接（或普通文件）时同样只删它自己。
   幂等：目录没了，「检测」返回 []、执行返回空。 */
function cherry清理计划(root) {
  const 文件 = [], 目录 = [];
  const 根 = "资源/编辑器/cherry";
  let st = null;
  try { st = fs.lstatSync(inside(root, 根)); } catch (err) { return { 文件, 目录 }; }
  if (!st.isDirectory()) return { 文件: [根], 目录 };
  const walk = (rel) => {
    目录.push(rel);
    let names = [];
    try { names = fs.readdirSync(inside(root, rel)); } catch (err) { return; }
    names.sort().forEach((name) => {
      const r = rel + "/" + name;
      let ls;
      try { ls = fs.lstatSync(inside(root, r)); } catch (err) { return; }
      /* 只认 lstat：真目录才递归进去，符号链接一律当文件（删链接本身，不跟随） */
      if (ls.isDirectory()) walk(r);
      else 文件.push(r);
    });
  };
  walk(根);
  return { 文件: 文件.sort(), 目录: 目录.reverse() }; /* 目录最深的在前，执行时从里往外删 */
}

function 执行cherry清理(root) {
  const p = cherry清理计划(root);
  const 改了 = [], 跳过 = [];
  p.文件.forEach((rel) => {
    try { fs.unlinkSync(inside(root, rel)); 改了.push(rel); }
    catch (err) { 跳过.push({ 文件: rel, 原因: "删除失败：" + err.message }); }
  });
  /* 空目录从里往外删；还留着文件的目录（上面的 unlink 失败过）rmdir 会失败，算了，目录留在原地不报错 */
  p.目录.forEach((rel) => {
    try { fs.rmdirSync(inside(root, rel)); } catch (err) { /* 目录不空或删不掉：留着；文件级的结果已经在上面 */ }
  });
  return { 改了, 跳过 };
}

const MIGRATIONS = [
  {
    id: 1,
    名称: "标注渲染器收编",
    说明: "标注文件里自带的样式和程序段换成 资源/ 下的共享文件，顺带修掉 < > & 显示成实体的问题",
    检测: (root) => 逐个处理(root, false).改了,
    执行: (root) => 逐个处理(root, true),
  },
  {
    id: 2,
    名称: "声明页转 HTML",
    说明: "原型/*.page.js 逐个转成同名 .html（渲染结果不变）；清单、路由表、笔记里的路径跟着改；转换成功后删掉 .page.js",
    检测: (root) => 页面迁移计划(root).改了,
    执行: (root) => 执行页面迁移(root),
  },
  {
    id: 3,
    名称: "跳转写页名",
    说明: "按旧路由表把页面里的 data-go=\"动作名\" 改成目标页名（页面文件名去扩展名），由 页面清单.js 解析；路由.js 换成 跳转.js，" +
      "没有 .page.js 时删掉路由表；图上的连线和页面上的跳转从此是同一份数据，体检逐条核对",
    检测: (root) => 跳转迁移计划(root).改了,
    执行: (root) => 执行跳转迁移(root),
  },
  {
    id: 4,
    名称: "清掉旧笔记编辑器",
    说明: "笔记编辑器换成 Milkdown 之后，资源/编辑器/cherry/（约 3.1MB）不再被加载；删掉它，文件先备份",
    检测: (root) => cherry清理计划(root).文件,
    执行: (root) => 执行cherry清理(root),
  },
];

module.exports = { MIGRATIONS, 改写标注, 页面迁移计划, 转换一页, 改写引号里的页面路径, 改写路由, 改写笔记卡片,
  跳转迁移计划, 执行跳转迁移, 解析路由表, 到到页名, 改写跳转文本, 改写组件脚本, 组件脚本列表,
  cherry清理计划, 执行cherry清理 };
