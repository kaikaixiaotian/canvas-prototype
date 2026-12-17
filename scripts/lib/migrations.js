/* 迁移清单（2.2 起）：每个迁移是一步「把存量项目从旧写法改到新写法」的操作，由 upgrade 命令按编号依次执行。
   框架和备份在 upgrade.js；这里只放迁移本身。约定：
     - 只增不改：已经发布过的迁移不要改写内容——存量项目按编号记录「已执行」，改了也不会再跑；要调整就追加新编号。
     - 检测(root) 返回会被改写的文件（相对项目根、正斜杠路径），空数组表示这个项目不需要；只读，不写盘。
     - 执行(root) 真正改写，返回 { 改了: [文件…], 跳过: [{ 文件, 原因 }] }。备份由框架按「检测」的结果统一做，
       所以「检测」和「执行」必须用同一个判断。
     - 幂等：迁移过的文件，「检测」必须返回空。
     - 认不出的文件不动，放进「跳过」并写明原因；宁可漏迁，不冲掉项目自己改过的东西。
     - 要删旧文件（如 2 号迁移转换后删掉 .page.js）时，旧文件必须在「检测」的清单里——框架按清单先备份再执行。 */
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
];

module.exports = { MIGRATIONS, 改写标注, 页面迁移计划, 转换一页, 改写引号里的页面路径, 改写路由, 改写笔记卡片 };
