/* 2.3 页面补丁单元验收（纯 Node，不起服务、不开浏览器）：
   建模（HTML → 节点树）/ 差异 / 应用（只换目标片段，其余字节不变）/ 回退重写子树 / 预览标记 / 改动核对 / 改动日志文件。
   外加三处转发（分词器、JS 对象解析、页面骨架）和模板里所有 HTML 页的来回一致性。
   用法：node scripts/test-page-patch.js */
"use strict";
const fs = require("fs");
const path = require("path");
const 补丁 = require("../assets/template/资源/页面补丁.js");
const 分词 = require("../assets/template/资源/页面分词.js");
const 校验 = require("../assets/template/资源/页面校验.js");
const JS对象 = require("../assets/template/资源/JS对象.js");
const 骨架 = require("../assets/template/资源/页面骨架.js");

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok });
  console.log((ok ? "通过 " : "失败 ") + name + (detail !== undefined && !ok ? "  （" + String(detail).slice(0, 300) + "）" : ""));
}
const clone = (x) => JSON.parse(JSON.stringify(x));
/* 仓库根下的文件：相对路径先 resolve 再核对没越出仓库根，才拿去读 */
const 仓库根 = path.resolve(__dirname, "..");
function 根下(rel) {
  const p = path.resolve(仓库根, rel);
  if (p !== 仓库根 && !p.startsWith(仓库根 + path.sep)) throw new Error("路径越出仓库根：" + rel);
  return p;
}
function 读文件(rel) { return fs.readFileSync(根下(rel), "utf8"); }
/* 外层相同、中间只差一段：返回那一段（旧, 新） */
function 中间差异(a, b) {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i += 1;
  let j = 0;
  while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j += 1;
  return { 前: i, 后: j, 旧: a.slice(i, a.length - j), 新: b.slice(i, b.length - j) };
}
function 设属性(node, k, v) { node.属性 = Object.assign({}, node.属性 || {}); node.属性[k] = v; return node; }
function 按(nodes, pred) { let hit = null; (function 走(n) { if (!n || hit) return; if (pred(n)) { hit = n; return; } (n.子级 || []).forEach(走); })(nodes); return hit; }
function 收(nodes, pred, out) { out = out || []; (function 走(n) { if (!n) return; if (pred(n)) out.push(n); (n.子级 || []).forEach(走); })(nodes); return out; }

const 首页 = 读文件("assets/template/原型/示例-首页.html");
const 登记表 = JS对象.读取(读文件("assets/template/原型/组件/公共/登记表.js"), "组件登记").值;
const 套件 = {};
fs.readdirSync(根下("assets/template/资源/套件")).filter((f) => /^x-.*\.json$/.test(f)).forEach((f) => { const m = JSON.parse(读文件("assets/template/资源/套件/" + f)); 套件[m.标签] = m; });
const 全登记 = Object.assign({}, 登记表, 套件);
const 排序 = (x) => JSON.stringify(x, (k, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.keys(v).sort().reduce((o, kk) => { o[kk] = v[kk]; return o; }, {}) : v));
/* 回读比较前把样式字符串规范成「名:值;名:值」（源文件里的空格、分号写法不算差异） */
function 规范化(def) {
  return JSON.parse(JSON.stringify(def, (k, v) => {
    if (k === "样式" && typeof v === "string") { const m = 补丁.解析样式(v); return Object.keys(m).sort().map((kk) => kk + ":" + m[kk]).join(";"); }
    return v;
  }));
}

/* ---------- 建模 ---------- */
const 模 = 补丁.建模(首页, { 组件登记: 全登记 });
check("建模：模板首页能读成节点树", 模.ok && 模.def && 模.def.根 && 模.def.根.标签 === "body", 模.错误);
check("建模：名称 / 尺寸取自 html 上的 data-page-*", 模.def.名称 === "示例-首页" && 模.def.尺寸 === "1440x900", 模.def.名称 + " " + 模.def.尺寸);
check("建模：状态浮层列出来（名称 + 中文标题）", 模.状态.length === 1 && 模.状态[0].名称 === "done" && 模.状态[0].标题 === "完成态", JSON.stringify(模.状态));
check("建模：套件标签按登记表认成组件，普通标签还是标签", !!按(模.def.根, (n) => n.组件 === "x-card") && !!按(模.def.根, (n) => n.标签 === "button" && !n.组件));
const btn = 按(模.def.根, (n) => n.备注 === "btn-detail");
check("建模：类 / 备注 / 属性分开，slot 子元素也在子级里按源码顺序", btn && btn.类 === "btn btn--primary" && btn.属性["data-go"] === "示例-详情" && btn.子级.length === 2 && btn.子级[0].标签 === "i" && btn.子级[1].文本 === "查看详情", JSON.stringify(btn));
const 文字们 = 收(模.def.根, (n) => n.文本 !== undefined);
check("建模：直接文字成纯文字节点，带源码位置（元素序号.段序号）", 文字们.length >= 5 && 文字们.every((t) => /^\d+\.\d+$/.test(t.源)), JSON.stringify(文字们.slice(0, 3)));
check("建模：脚本、样式、head 不进节点树", !收(模.def.根, (n) => n.标签 === "script" || n.标签 === "style" || n.标签 === "head" || n.标签 === "title").length);
check("建模：def 是纯数据（JSON 来回不变）", JSON.stringify(clone(模.def)) === JSON.stringify(模.def));
const 坏结构 = "<html><body><div><span>x</div></body></html>";
check("建模：标签结构有问题的文件拒绝（报出行号）", !补丁.建模(坏结构, {}).ok && /第 1 行/.test(补丁.建模(坏结构, {}).错误));
check("建模：没有 body 的文件拒绝", !补丁.建模("<p>片段</p>", {}).ok);
const 裸页 = 补丁.建模("<html><body><button disabled>x</button><x-card compact></x-card></body></html>", { 组件登记: 套件 });
check("建模：只写了属性名的布尔属性读成 true", 按(裸页.def.根, (n) => n.标签 === "button").属性.disabled === "true" && 按(裸页.def.根, (n) => n.组件 === "x-card").属性.compact === "true");
check("建模：没写 data-page-size 时尺寸为空（按默认）", 补丁.建模("<html><head><title>t</title></head><body><p>x</p></body></html>", {}).def.尺寸 === undefined && 补丁.建模("<html><head><title>t</title></head><body><p>x</p></body></html>", {}).def.名称 === "t");

/* ---------- 差异 + 应用：字节级 ---------- */
/* 改一处：改后的文件里，目标片段（期望旧 → 期望新，期望旧 取源文件里第一处）之前和之后的字节必须和源文件一字不差 */
function 一处改动(名, 源, 改, 期望旧, 期望新, 选项) {
  const d1 = 补丁.建模(源, { 组件登记: 全登记 }).def;
  const d2 = clone(d1);
  改(d2);
  const ops = 补丁.差异(d1, d2);
  const out = 补丁.应用(源, ops);
  if (!out.ok) { check(名, false, out.错误); return null; }
  const at = 源.indexOf(期望旧);
  let ok = at !== -1 && out.回退.length === 0;
  if (ok) {
    const 前22 = 源.slice(0, at), 后22 = 源.slice(at + 期望旧.length);
    ok = out.文本.startsWith(前22) && out.文本.endsWith(后22) && out.文本.slice(前22.length, out.文本.length - 后22.length) === 期望新;
  }
  check(名, ok, ok ? "" : "ops " + JSON.stringify(ops) + "；中间 " + JSON.stringify(中间差异(源, out.文本)) + (at === -1 ? "；源里找不到 " + JSON.stringify(期望旧) : ""));
  if (!选项 || 选项.回读 !== false) {
    const 回 = 补丁.建模(out.文本, { 组件登记: 全登记 }).def;
    check(名 + "（回读一致）", 排序(规范化(回)) === 排序(规范化(d2)), "");
  }
  return { ops, 文本: out.文本, out };
}
check("差异：没改就没有改动", 补丁.差异(模.def, clone(模.def)).length === 0);
一处改动("文本：只换那几个字，前后的空白和标签一字不动", 首页, (d) => { 按(d.根, (n) => n.文本 === "查看详情").文本 = "看详情"; }, "查看详情", "看详情");
一处改动("文本：新文字里的 & < > 转义后再写", 首页, (d) => { 按(d.根, (n) => n.文本 === "查看详情").文本 = "a < b & c"; }, "查看详情", "a &lt; b &amp; c");
一处改动("文本：原文里的实体只动改的那段，首尾空白留着", "<html><body><p>\n   a &amp; b\n  </p></body></html>", (d) => { d.根.子级[0].子级[0].文本 = "c & d"; }, "a &amp; b", "c &amp; d");
一处改动("属性：值原位换，引号写法不变（单引号）", "<html><body><a href='#' title='旧' data-x=\"1\">x</a></body></html>", (d) => { d.根.子级[0].属性.title = "新"; }, "title='旧'", "title='新'");
一处改动("属性：没动的属性里的实体、等号两边的空白都保留", "<html><body><a title = \"a &amp; b\"  href='#'>x</a></body></html>", (d) => { d.根.子级[0].属性.href = "/new"; }, "href='#'", "href='/new'");
一处改动("属性：新值按外层引号转义", "<html><body><a title='旧'>x</a></body></html>", (d) => { d.根.子级[0].属性.title = "it's \"q\""; }, "title='旧'", "title='it&#39;s \"q\"'");
一处改动("属性：原来没加引号的值改成带引号", "<html><body><a href=#>x</a></body></html>", (d) => { d.根.子级[0].属性.href = "/a b"; }, "href=#", "href=\"/a b\"");
一处改动("属性：新属性加在开始标签末尾", "<html><body><div class=\"x\">y</div></body></html>", (d) => { 设属性(d.根.子级[0], "data-testid", "save"); }, "<div class=\"x\">", "<div class=\"x\" data-testid=\"save\">");
一处改动("属性：多行写的开始标签里新属性加在最后一个属性后面", "<html><body>\n<div\n  title=\"a\"\n  data-note=\"c\"\n>\n<p>x</p>\n</div>\n</body></html>", (d) => { d.根.子级[0].属性["data-x"] = "1"; }, "  data-note=\"c\"\n>", "  data-note=\"c\" data-x=\"1\"\n>");
一处改动("属性：删属性时连同前面的空白", "<html><body><a href=\"#\" title=\"t\" disabled>x</a></body></html>", (d) => { delete d.根.子级[0].属性.title; }, "<a href=\"#\" title=\"t\" disabled>", "<a href=\"#\" disabled>");
const 裸 = 一处改动("布尔属性：设成 false 等于去掉，原来只写名字的也去得掉", "<html><body><button hidden>x</button></body></html>", (d) => { d.根.子级[0].属性.hidden = "false"; }, "<button hidden>", "<button>", { 回读: false });
裸 && check("布尔属性：去掉后回读没有这一项", !补丁.建模(裸.文本, {}).def.根.子级[0].属性);
一处改动("布尔属性：写成 =\"false\" 的也算开着，关掉就把属性去掉", "<html><body><button hidden=\"false\">x</button></body></html>", (d) => { d.根.子级[0].属性.hidden = "false"; }, " hidden=\"false\"", "", { 回读: false });
check("建模：hidden=\"false\" 读成开着（HTML 布尔属性写了就是开了）", 补丁.建模("<html><body><button hidden=\"false\">x</button></body></html>", {}).def.根.子级[0].属性.hidden === "true");
一处改动("布尔属性：新加的写成 hidden（不带 =\"true\"）", "<html><body><button class=\"b\">x</button></body></html>", (d) => { 设属性(d.根.子级[0], "hidden", "true"); }, "<button class=\"b\">", "<button class=\"b\" hidden>");
一处改动("组件的布尔参数：新加写 compact=\"true\"", "<html><body><x-card title=\"a\"></x-card></body></html>", (d) => { 设属性(d.根.子级[0], "compact", "true"); }, "<x-card title=\"a\">", "<x-card title=\"a\" compact=\"true\">");
一处改动("组件的布尔参数：关掉写 compact=\"false\"（组件认这个值）", "<html><body><x-card compact title=\"a\"></x-card></body></html>", (d) => { d.根.子级[0].属性.compact = "false"; }, " compact", " compact=\"false\"");
{
  const d1 = 补丁.建模("<html><body><x-card compact=\"true\" title=\"a\"></x-card></body></html>", { 组件登记: 全登记 }).def, d2 = clone(d1);
  d2.根.子级[0].属性.compact = "true";
  check("组件的布尔参数：本来就是开着、再开一次不改文件", 补丁.差异(d1, d2).length === 0);
}
一处改动("样式类：class 原位换", 首页, (d) => { 按(d.根, (n) => n.备注 === "btn-detail").类 = "btn btn--danger"; }, "btn btn--primary", "btn btn--danger");
const 样1 = 一处改动("样式：只换那一条声明的值（写法里的空格、分号不动）", "<html><body><p style=\"margin:0 0 12px;font-size:22px\">x</p></body></html>", (d) => { d.根.子级[0].样式 = "margin:0 0 12px;font-size:18px"; }, "font-size:22px", "font-size:18px");
样1 && check("样式：只换了一条，另一条还在", 样1.文本.includes("margin:0 0 12px;"));
一处改动("样式：新声明追加在最后（补一个分号，分隔符跟着文件里的写法走）", "<html><body><p style=\"color:red\">x</p></body></html>", (d) => { d.根.子级[0].样式 = "color:red;font-weight:700"; }, "style=\"color:red\"", "style=\"color:red;font-weight:700\"");
一处改动("样式：没有 style 属性时新加", "<html><body><p>x</p></body></html>", (d) => { d.根.子级[0].样式 = "font-size:18px"; }, "<p>", "<p style=\"font-size:18px\">");
一处改动("样式：删中间一条连同分号", "<html><body><p style=\"a:b;c:d;e:f\">x</p></body></html>", (d) => { d.根.子级[0].样式 = "a:b;e:f"; }, ";c:d", "");
一处改动("样式：全部删掉时整个 style 属性去掉", "<html><body><p class=\"k\" style=\"a:b;c:d\">x</p></body></html>", (d) => { delete d.根.子级[0].样式; }, " style=\"a:b;c:d\"", "");
{
  const 源 = "<html><body><p class=\"k\" style=\"a:b; font-size: 14px\">x</p></body></html>";
  const d1 = 补丁.建模(源, {}).def, d2 = clone(d1);
  d2.根.子级[0].样式 = "font-size:18px;c:d;e:f";
  const out = 补丁.应用(源, 补丁.差异(d1, d2));
  const d = 中间差异(源, out.文本);
  check("样式：同一元素上改一条、删一条、加两条合成一次，没动的声明原文不变", out.ok && d.旧 === "a:b; font-size: 14px" && d.新 === "font-size: 18px; c:d; e:f", JSON.stringify(d));
  const 源2 = "<html><body><p class=\"k\">x</p></body></html>";
  const e1 = 补丁.建模(源2, {}).def, e2 = clone(e1);
  e2.根.子级[0].样式 = "font-size:22px;margin:8px 0;cursor:pointer";
  const out2 = 补丁.应用(源2, 补丁.差异(e1, e2));
  check("样式：原来没有 style、一次加三条 → 只写一个 style 属性", out2.ok && out2.文本 === "<html><body><p class=\"k\" style=\"font-size:22px;margin:8px 0;cursor:pointer\">x</p></body></html>", out2.文本);
  const e3 = clone(e2);
  e3.根.子级[0].样式 = "font-size:22px";
  const out3 = 补丁.应用(out2.文本, 补丁.差异(e2, e3));
  check("样式：删掉两条后剩下的一条还在、没有多余的 style", out3.ok && out3.文本 === "<html><body><p class=\"k\" style=\"font-size:22px\">x</p></body></html>", out3.文本);
  const f1 = 补丁.建模("<html><body><p style=\"a:b;\">x</p></body></html>", {}).def, f2 = clone(f1);
  f2.根.子级[0].样式 = "a:b;c:d";
  const out4 = 补丁.应用("<html><body><p style=\"a:b;\">x</p></body></html>", 补丁.差异(f1, f2));
  check("样式：值以分号结尾时追加不加多余分号", out4.ok && out4.文本.includes('style="a:b;c:d"'), out4.文本);
}
{
  const d1 = 补丁.建模(首页, { 组件登记: 全登记 }).def, d2 = clone(d1);
  d2.名称 = "首页2";
  const out = 补丁.应用(首页, 补丁.差异(d1, d2));
  check("页面：改名时 data-page-name 和 <title> 一起换，别处一字不动", out.ok && (out.文本.match(/首页2/g) || []).length === 2 && out.文本.replace(/首页2/g, "示例-首页") === 首页, out.错误);
}
一处改动("页面：改尺寸只动 data-page-size", 首页, (d) => { d.尺寸 = "1280x800"; }, "1440x900", "1280x800");
{
  const d1 = 补丁.建模(首页, { 组件登记: 全登记 }).def, d2 = clone(d1);
  按(d2.根, (n) => n.文本 === "查看详情").文本 = "看详情";
  按(d2.根, (n) => n.备注 === "btn-detail").属性["data-go"] = "home";
  d2.名称 = "首页2";
  const out = 补丁.应用(首页, 补丁.差异(d1, d2));
  const 去掉 = out.文本.replace("看详情", "查看详情").replace("data-go=\"home\"", "data-go=\"示例-详情\"").replace(/首页2/g, "示例-首页");
  check("应用：多处改动互不干扰，还原后和原文件一字不差", out.ok && 去掉 === 首页 && out.回退.length === 0, out.错误);
}
check("应用：定位不到又没给子树就报错、不写", !补丁.应用(首页, [{ 类型: "文本", 元素: 12, 段: 99, 值: "x" }]).ok && !补丁.应用(首页, [{ 类型: "属性", 元素: 99999, 名: "id", 值: "x" }]).ok);
check("应用：空改动列表原样返回", 补丁.应用(首页, []).文本 === 首页 && 补丁.应用(首页, null).文本 === 首页);

/* ---------- 回退重写子树 ---------- */
{
  const 源 = "<html><body>\n<!-- 注释 -->\n<p title=\"t\">\n  旧文字\n</p>\n<p>别的</p>\n</body></html>";
  const out = 补丁.应用(源, [{ 类型: "文本", 元素: 2, 段: 7, 值: "新", 子树: "<p title=\"t\">新</p>" }]);
  check("回退：文字段定位不到时重写这个元素的子树，别处（注释、空白）不动", out.ok && out.回退.length === 1 && out.文本 === "<html><body>\n<!-- 注释 -->\n<p title=\"t\">新</p>\n<p>别的</p>\n</body></html>", out.文本);
  const same = 补丁.应用(源, [{ 类型: "文本", 元素: 2, 段: 0, 值: "新", 子树: "<p title=\"t\">新</p>" }]);
  check("回退：能定位时不用子树（子树只是备胎）", same.ok && same.回退.length === 0 && same.文本.includes("  新\n"), same.文本);
  const two = 补丁.应用(源, [{ 类型: "文本", 元素: 2, 段: 7, 值: "新", 子树: "<p title=\"t\">新</p>" }, { 类型: "属性", 元素: 2, 名: "title", 值: "u" }]);
  check("回退：元素上另一处改动也跟着走子树（按元素归组，不重叠）", two.ok && two.回退.length === 1 && two.文本.includes("<p title=\"t\">新</p>") && !two.文本.includes('title="u"'), two.文本);
}

/* ---------- 预览标记 / 路径表 / 序列化 ---------- */
{
  const 表 = 补丁.路径表(模.def);
  const 预 = 补丁.预览(首页, 表);
  check("预览：每个元素带上节点路径（body 是 []，x-shell 是第一项）", 预.includes("<body data-画布节点=\"[]\">") && 预.includes("<x-shell active=\"首页\" data-note=\"shell\" data-画布节点=\"[[&quot;子级&quot;,0]]\">"), 预.slice(预.indexOf("<body"), 预.indexOf("<body") + 200));
  check("预览：脚本前补上预览桥，页面自己的脚本不动", 预.lastIndexOf("<script src=\"../资源/预览桥.js\"></script>") > 预.lastIndexOf("../资源/套件/套件.js") && 预.endsWith("</body>\n</html>\n"), 预.slice(-160));
  check("预览：预览文本本身没有标签结构问题", 补丁.结构问题(预).length === 0, JSON.stringify(补丁.结构问题(预).slice(0, 2)));
  const 全 = 收(模.def.根, () => true);
  const 元素节点 = 全.filter((n) => n.文本 === undefined);
  const 按路径找 = (根, p) => { let n = 根; (p || []).forEach((s) => { n = n && n.子级 ? n.子级[s[1]] || null : null; }); return n; };
  check("路径表：元素节点按文档顺序各有一项（根是 []，文字节点不占），每项都指回那个节点",
    表.length === 元素节点.length && JSON.stringify(表[0]) === "[]" && JSON.stringify(表[1]) === JSON.stringify([["子级", 0]]) &&
      元素节点.every((n, i) => 按路径找(模.def.根, 表[i]) === n), 表.length + " / " + 元素节点.length);
  const 序列 = 补丁.序列化({ 标签: "button", 类: "btn", 属性: { hidden: "true", "data-go": "home" }, 子级: [{ 文本: "a<b" }] });
  check("序列化：节点 → HTML（布尔只写名字、文字转义）", 序列 === "<button class=\"btn\" hidden data-go=\"home\">a&lt;b</button>", 序列);
}

/* ---------- 结构改动（拼装：加内容 / 删除 / 挪动） ---------- */
/* 写法照模板的样子：块各占一行、2 个空格缩进；body 最后是数据块和脚本 */
const 页 = [
  "<!DOCTYPE html>",
  '<html lang="zh-CN" data-page-name="示例" data-page-size="1440x900">',
  "<head>",
  '<meta charset="UTF-8">',
  "<title>示例</title>",
  "</head>",
  "<body>",
  "<!-- 页面内容 -->",
  '<x-shell active="首页" data-note="shell">',
  '  <h1 data-note="title">大标题</h1>',
  '  <x-card title="成员列表" data-note="list">',
  '    <p>第一段</p>',
  '    <button class="btn btn--primary" data-note="b1">按钮一</button>',
  '    <button class="btn" data-note="b2">按钮二</button>',
  "  </x-card>",
  "</x-shell>",
  '<p data-note="tail">尾部说明</p>',
  '<script type="application/json" id="数据">{ "a": 1 }</script>',
  '<script src="../资源/套件/套件.js"></script>',
  "</body>",
  "</html>",
  "",
].join("\n");
const 壳 = (d) => 按(d.根, (n) => n.备注 === "shell");
const 卡 = (d) => 按(d.根, (n) => n.备注 === "list");
const 甲 = (d) => 按(d.根, (n) => n.备注 === "b1");
const 乙 = (d) => 按(d.根, (n) => n.备注 === "b2");
const 标题 = (d) => 按(d.根, (n) => n.备注 === "title");
function 从父里拿掉(根, n) {
  let 父 = null;
  (function 走(x) { if (!x || 父) return; if ((x.子级 || []).indexOf(n) !== -1) { 父 = x; return; } (x.子级 || []).forEach(走); })(根);
  if (!父) throw new Error("这个节点没有父元素");
  父.子级.splice(父.子级.indexOf(n), 1);
  if (!父.子级.length) delete 父.子级;
  return 父;
}
/* 回读比较前把两棵树弄成同一副样子：去掉 源；新节点自己的 文本 算作第一个子文字节点；样式字符串规范写法 */
function 归一(根) {
  return (function 走(n) {
    if (!n || typeof n !== "object") return n;
    const o = {};
    ["标签", "组件", "类", "备注"].forEach((k) => { if (n[k]) o[k] = n[k]; });
    if (n.样式) o.样式 = 排序(补丁.解析样式(n.样式));
    if (n.属性 && Object.keys(n.属性).length) o.属性 = n.属性;
    if (n.文本 !== undefined && !(n.标签 || n.组件)) { o.文本 = n.文本; return o; }
    const 子 = (n.子级 || []).map(走);
    if (n.文本 !== undefined && n.文本 !== "") 子.unshift({ 文本: n.文本 });
    if (子.length) o.子级 = 子;
    return o;
  })(根);
}
/* 改一份节点树 → 差异 → 应用。核对三样：应用成功没有回退；改完的文本回读出来的树和改后的那棵一样；
   给了 期望 时文本逐字节相等 */
function 结构改动(名, 源, 改, 期望) {
  const d1 = 补丁.建模(源, { 组件登记: 全登记 }).def, d2 = clone(d1);
  改(d2);
  const ops = 补丁.差异(d1, d2);
  const out = 补丁.应用(源, ops);
  let ok = out.ok && out.回退.length === 0, 详情 = out.错误 || "";
  if (ok) {
    const 回 = 补丁.建模(out.文本, { 组件登记: 全登记 }).def;
    if (排序(归一(回.根)) !== 排序(归一(d2.根))) {
      ok = false;
      const d = 中间差异(排序(归一(d2.根)), 排序(归一(回.根)));
      详情 = "回读不一致：期望 …" + d.旧.slice(0, 100) + "… 实际 …" + d.新.slice(0, 100) + "…";
    }
  }
  if (ok && 期望 !== undefined && out.文本 !== 期望) { ok = false; 详情 = "文本不对：" + JSON.stringify(中间差异(期望, out.文本)).slice(0, 260); }
  check(名, ok, 详情);
  out.ops = ops;
  return out;
}
const 改一行 = (源, 旧, 新) => { const i = 源.indexOf(旧); if (i === -1) throw new Error("测试夹具里找不到：" + 旧); return 源.slice(0, i) + 新 + 源.slice(i + 旧.length); };
const 行 = (缩, 文) => 缩 + 文 + "\n";

结构改动("加内容：加在 body 最后一个子级后面（数据块、脚本之前），别的字节不动", 页, (d) => { d.根.子级.push({ 标签: "h2", 文本: "新标题" }); },
  改一行(页, 行("", '<p data-note="tail">尾部说明</p>'), 行("", '<p data-note="tail">尾部说明</p>') + 行("", "<h2>新标题</h2>")));
结构改动("加内容：插在两个兄弟之间", 页, (d) => { d.根.子级.splice(1, 0, { 组件: "x-banner", 属性: { tone: "warning" }, 文本: "提示" }); },
  改一行(页, 行("", "</x-shell>"), 行("", "</x-shell>") + 行("", '<x-banner tone="warning">提示</x-banner>')));
结构改动("加内容：放进容器最后，缩进跟着容器走（4 个空格）", 页, (d) => { 卡(d).子级.push({ 组件: "x-empty", 属性: { title: "还没有数据" } }); },
  改一行(页, 行("    ", '<button class="btn" data-note="b2">按钮二</button>'), 行("    ", '<button class="btn" data-note="b2">按钮二</button>') + 行("    ", '<x-empty title="还没有数据"></x-empty>')));
结构改动("加内容：放进容器最前面", 页, (d) => { 卡(d).子级.unshift({ 标签: "p", 文本: "说明" }); },
  改一行(页, 行("    ", "<p>第一段</p>"), 行("    ", "<p>说明</p>") + 行("    ", "<p>第一段</p>")));
结构改动("加内容：有子元素的新块每个子元素一行", 页, (d) => { d.根.子级.push({ 组件: "x-card", 属性: { title: "新卡片" }, 子级: [{ 标签: "p", 文本: "内容" }, { 组件: "x-stat", 属性: { label: "数量", value: "3" } }] }); },
  改一行(页, 行("", '<p data-note="tail">尾部说明</p>'), 行("", '<p data-note="tail">尾部说明</p>') + '<x-card title="新卡片">\n  <p>内容</p>\n  <x-stat label="数量" value="3"></x-stat>\n</x-card>\n'));
{
  const 源 = "<html><body><p><b>甲</b>和<b>乙</b></p></body></html>";
  结构改动("加内容：落在行内位置时不换行，紧挨着放", 源, (d) => { d.根.子级[0].子级.splice(1, 0, { 标签: "i", 文本: "x" }); }, "<html><body><p><b>甲</b><i>x</i>和<b>乙</b></p></body></html>");
  结构改动("加内容：带子元素的新块落在行内位置时压成一行", 源, (d) => { d.根.子级[0].子级.splice(1, 0, { 标签: "span", 子级: [{ 标签: "b", 文本: "y" }] }); }, "<html><body><p><b>甲</b><span><b>y</b></span>和<b>乙</b></p></body></html>");
}
{
  const 源 = '<html><body>\n<x-card title="空"></x-card>\n</body></html>';
  结构改动("加内容：放进写成一行的空容器，展开成多行", 源, (d) => { d.根.子级[0].子级 = [{ 标签: "p", 文本: "内容" }]; }, '<html><body>\n<x-card title="空">\n  <p>内容</p>\n</x-card>\n</body></html>');
  结构改动("加内容：放进多行写的空容器", '<html><body>\n<x-card title="空">\n</x-card>\n</body></html>', (d) => { d.根.子级[0].子级 = [{ 标签: "p", 文本: "内容" }]; }, '<html><body>\n<x-card title="空">\n  <p>内容</p>\n</x-card>\n</body></html>');
}
结构改动("删除：独占一行的元素连同行尾换行一起拿掉，不留空行", 页, (d) => { 从父里拿掉(d.根, 标题(d)); },
  改一行(页, 行("  ", '<h1 data-note="title">大标题</h1>'), ""));
结构改动("删除：行内元素只拿它自己", "<html><body><p><b>甲</b>和<b>乙</b></p></body></html>", (d) => { 从父里拿掉(d.根, d.根.子级[0].子级[0]); }, "<html><body><p>和<b>乙</b></p></body></html>");
const 整块删 = 结构改动("删除：整块子树一起删", 页, (d) => { 从父里拿掉(d.根, 卡(d)); },
  改一行(页, 行("  ", '<x-card title="成员列表" data-note="list">') + 行("    ", "<p>第一段</p>") + 行("    ", '<button class="btn btn--primary" data-note="b1">按钮一</button>') + 行("    ", '<button class="btn" data-note="b2">按钮二</button>') + 行("  ", "</x-card>"), ""));
check("删除：整块子树只记最外层那一条", 整块删.ops.filter((op) => op.类型 === "删除").length === 1, JSON.stringify(整块删.ops));
结构改动("删除：容器里的内容全删了，容器自己留着", 页, (d) => { 卡(d).子级.slice().forEach((c) => 从父里拿掉(d.根, c)); },
  改一行(页, 行("    ", "<p>第一段</p>") + 行("    ", '<button class="btn btn--primary" data-note="b1">按钮一</button>') + 行("    ", '<button class="btn" data-note="b2">按钮二</button>'), ""));
{
  const 源 = "<html><body>\n<div>\n  一段说明\n  <b>加粗</b>\n</div>\n</body></html>";
  结构改动("删除：纯文字节点独占一行时整行拿掉", 源, (d) => { 从父里拿掉(d.根, d.根.子级[0].子级[0]); }, "<html><body>\n<div>\n  <b>加粗</b>\n</div>\n</body></html>");
}
结构改动("挪动：同一层里换顺序，只挪动的那一块换个位置（原文本不变）", 页, (d) => { const k = 卡(d), b = 乙(d); k.子级.splice(k.子级.indexOf(b), 1); k.子级.splice(1, 0, b); },
  改一行(页, 行("    ", '<button class="btn btn--primary" data-note="b1">按钮一</button>') + 行("    ", '<button class="btn" data-note="b2">按钮二</button>'),
    行("    ", '<button class="btn" data-note="b2">按钮二</button>') + 行("    ", '<button class="btn btn--primary" data-note="b1">按钮一</button>')));
结构改动("挪动：挪进另一个容器，块里每一行按落点重新缩进（+2）", 页, (d) => { const t = 标题(d); 从父里拿掉(d.根, t); 卡(d).子级.push(t); },
  改一行(改一行(页, 行("  ", '<h1 data-note="title">大标题</h1>'), ""), 行("    ", '<button class="btn" data-note="b2">按钮二</button>'),
    行("    ", '<button class="btn" data-note="b2">按钮二</button>') + 行("    ", '<h1 data-note="title">大标题</h1>')));
{
  const 源 = "<html><body>\n<div>\n  <p data-note=\"a\">甲</p>\n  <p data-note=\"b\">乙</p>\n  <p data-note=\"c\">丙</p>\n</div>\n</body></html>";
  结构改动("挪动：三块轮换一个位置，只挪一块", 源, (d) => { const c = 按(d.根, (n) => n.备注 === "c"), p = d.根.子级[0]; p.子级.splice(2, 1); p.子级.unshift(c); },
    "<html><body>\n<div>\n  <p data-note=\"c\">丙</p>\n  <p data-note=\"a\">甲</p>\n  <p data-note=\"b\">乙</p>\n</div>\n</body></html>");
}
结构改动("挪动：同一遍里既改了这一块的属性又把它挪走（先改后搬，改动的跟着走）", 页, (d) => {
  const b = 甲(d); 设属性(b, "data-go", "home"); 从父里拿掉(d.根, b); d.根.子级.splice(1, 0, b);
}, 改一行(改一行(页, 行("    ", '<button class="btn btn--primary" data-note="b1">按钮一</button>'), ""), 行("", "</x-shell>"), 行("", "</x-shell>") + 行("", '<button class="btn btn--primary" data-note="b1" data-go="home">按钮一</button>')));
结构改动("挪动：新容器里放进已有的块（先加容器，再把老块拖进去）", 页, (d) => {
  const n = { 组件: "x-card", 属性: { title: "新" }, 子级: [] }; d.根.子级.push(n); const b = 甲(d); 从父里拿掉(d.根, b); n.子级.push(b);
}, 改一行(改一行(页, 行("    ", '<button class="btn btn--primary" data-note="b1">按钮一</button>'), ""), 行("", '<p data-note="tail">尾部说明</p>'),
  行("", '<p data-note="tail">尾部说明</p>') + '<x-card title="新">\n  <button class="btn btn--primary" data-note="b1">按钮一</button>\n</x-card>\n'));
结构改动("挪动：已有的纯文字挪进新块里", 页, (d) => {
  const p = 卡(d).子级[0], t = p.子级[0]; p.子级.splice(0, 1); d.根.子级.push({ 标签: "p", 子级: [t] });
}, 改一行(改一行(页, 行("    ", "<p>第一段</p>"), 行("    ", "<p></p>")), '<p data-note="tail">尾部说明</p>\n', '<p data-note="tail">尾部说明</p>\n<p>第一段</p>\n'));
结构改动("加内容：同一处连放三块，先后不变", 页, (d) => { d.根.子级.splice(1, 0, { 标签: "h3", 文本: "一" }, { 标签: "h3", 文本: "二" }, { 标签: "h3", 文本: "三" }); },
  改一行(页, 行("", "</x-shell>"), 行("", "</x-shell>") + 行("", "<h3>一</h3>") + 行("", "<h3>二</h3>") + 行("", "<h3>三</h3>")));
结构改动("加内容 + 挪动：同一处先加一块、挪一块老的和进来、再加一块，顺序照改后的树", 页, (d) => {
  const t = 标题(d); 从父里拿掉(d.根, t); d.根.子级.splice(1, 0, { 标签: "h3", 文本: "一" }, t, { 标签: "h3", 文本: "二" });
}, 改一行(改一行(页, 行("  ", '<h1 data-note="title">大标题</h1>'), ""), 行("", "</x-shell>"),
  行("", "</x-shell>") + 行("", "<h3>一</h3>") + 行("", '<h1 data-note="title">大标题</h1>') + 行("", "<h3>二</h3>")));
{
  const 源 = "<html><body>\n<div>\n<pre>\n  保留   空格\n    第二行\n</pre>\n</div>\n</body></html>";
  结构改动("挪动：块里有 pre 时 pre 里面的行一个字不动（行首空白有意义），标签行跟着落点缩进", 源, (d) => {
    const pre = d.根.子级[0].子级[0]; d.根.子级[0].子级.splice(0, 1);
    const n = { 标签: "section", 子级: [pre] }; d.根.子级.push(n);
  }, "<html><body>\n<div>\n</div>\n<section>\n  <pre>\n  保留   空格\n    第二行\n  </pre>\n</section>\n</body></html>");
  check("挪动：pre 的内容一个字没改（只是换了位置）", (() => {
    const d1 = 补丁.建模(源, {}).def, d2 = clone(d1);
    const pre = d2.根.子级[0].子级[0]; d2.根.子级[0].子级.splice(0, 1);
    d2.根.子级.push({ 标签: "section", 子级: [pre] });
    const t = 补丁.应用(源, 补丁.差异(d1, d2)).文本;
    return t.includes("\n  保留   空格\n    第二行\n  </pre>") && !t.includes("保留   空格\n    第二行\n</pre>\n</div>") && t.indexOf("<pre>") === t.lastIndexOf("<pre>");
  })(), "");
  {
    /* script 里的行、跨行属性值里的行也不动（</script> 前面那两个空格也算 script 的内容）；别的行跟着落点缩进 */
    const 源 = "<html><body>\n<div>\n  <p>甲</p>\n</div>\n<section>\n  <script>\n    var a = 1;\n  </script>\n  <p title=\"第一行\n  第二行\">乙</p>\n</section>\n</body></html>";
    const 期望 = "<html><body>\n<div>\n  <p>甲</p>\n  <section>\n    <script>\n    var a = 1;\n  </script>\n    <p title=\"第一行\n  第二行\">乙</p>\n  </section>\n</div>\n</body></html>";
    结构改动("挪动：块里有 script 和跨行属性值时，它们里面的行不动，其余行按落点缩进", 源, (d) => {
      const s = d.根.子级[1]; 从父里拿掉(d.根, s); d.根.子级[0].子级.push(s);
    }, 期望);
    check("挪动：script 和跨行属性值里的内容一个字没改", (() => {
      const d1 = 补丁.建模(源, {}).def, d2 = clone(d1);
      const s = d2.根.子级[1]; 从父里拿掉(d2.根, s); d2.根.子级[0].子级.push(s);
      const t = 补丁.应用(源, 补丁.差异(d1, d2)).文本;
      return t.includes("\n    var a = 1;\n") && t.includes("第一行\n  第二行\">乙");
    })(), "");
  }
  {
    /* 整块往外挪的同时，它里面的子级也换了顺序：外面的块原文本搬，里面的两块只挪一块 */
    const 旧 = 行("  ", '<x-card title="成员列表" data-note="list">') + 行("    ", "<p>第一段</p>") +
      行("    ", '<button class="btn btn--primary" data-note="b1">按钮一</button>') + 行("    ", '<button class="btn" data-note="b2">按钮二</button>') + 行("  ", "</x-card>");
    const 新 = 行("", '<x-card title="成员列表" data-note="list">') + 行("  ", "<p>第一段</p>") +
      行("  ", '<button class="btn" data-note="b2">按钮二</button>') + 行("  ", '<button class="btn btn--primary" data-note="b1">按钮一</button>') + 行("", "</x-card>");
    const 期望 = 改一行(改一行(页, 旧, ""), 行("", "</x-shell>"), 行("", "</x-shell>") + 新);
    结构改动("挪动：整块挪到别处的同时里面的子级换顺序（先改里面，再整块搬，缩进跟着变）", 页, (d) => {
      const k = 卡(d), b = 乙(d); k.子级.splice(k.子级.indexOf(b), 1); k.子级.splice(1, 0, b);
      从父里拿掉(d.根, k); d.根.子级.splice(1, 0, k);
    }, 期望);
    check("挪回去以后和原文件一字不差（整块挪 + 里面换顺序）", (() => {
      const d1 = 补丁.建模(页, { 组件登记: 全登记 }).def, d2 = clone(d1);
      const k = 卡(d2), b = 乙(d2); k.子级.splice(k.子级.indexOf(b), 1); k.子级.splice(1, 0, b);
      从父里拿掉(d2.根, k); d2.根.子级.splice(1, 0, k);
      const 前进 = 补丁.应用(页, 补丁.差异(d1, d2)).文本, 回 = 补丁.建模(前进, { 组件登记: 全登记 }).def;
      const 还原 = 补丁.应用(前进, 补丁.差异(回, d1));
      return 还原.ok && 还原.文本 === 页;
    })(), "");
  }
}
{
  const 源 = 页.replace(/\n/g, "\r\n");
  结构改动("换行：文件用 CRLF 时新加的行也是 CRLF", 源, (d) => { d.根.子级.push({ 标签: "h2", 文本: "新标题" }); },
    改一行(源, '<p data-note="tail">尾部说明</p>\r\n', '<p data-note="tail">尾部说明</p>\r\n<h2>新标题</h2>\r\n'));
  const 源2 = "<html><body>\n<div>\n\t<p>甲</p>\n</div>\n</body></html>";
  结构改动("缩进：文件用 Tab 缩进时新块也用 Tab", 源2, (d) => { d.根.子级[0].子级.push({ 标签: "p", 文本: "乙" }); }, "<html><body>\n<div>\n\t<p>甲</p>\n\t<p>乙</p>\n</div>\n</body></html>");
}
{
  /* 挪回去 = 原文件：撤销一类改动不留痕迹 */
  const d1 = 补丁.建模(页, { 组件登记: 全登记 }).def, d2 = clone(d1);
  const k = 卡(d2), b = 乙(d2); k.子级.splice(k.子级.indexOf(b), 1); k.子级.splice(1, 0, b);
  const 前进 = 补丁.应用(页, 补丁.差异(d1, d2)).文本;
  const 回 = 补丁.建模(前进, { 组件登记: 全登记 }).def;
  const 退 = 补丁.差异(回, d1);
  const 还原 = 补丁.应用(前进, 退);
  check("挪回去以后和原文件一字不差（来回不留痕迹）", 还原.ok && 还原.文本 === 页, 还原.错误 || JSON.stringify(中间差异(页, 还原.文本)).slice(0, 200));
  check("没动的结构不出结构改动", 补丁.差异(d1, d2).every((op) => op.类型 === "拼装") && 补丁.差异(d1, d2).length === 1);
}
  {
    /* 对应：改前的元素序号 → 改后的序号（改动日志靠它给元素换标识）。新加的没有，删掉的没有，挪走的跟着走 */
    const 源 = "<html><body>\n  <p data-note=\"a\">甲</p>\n  <p data-note=\"b\">乙</p>\n  <p data-note=\"c\">丙</p>\n</body>\n</html>\n";
    const d1 = 补丁.建模(源, { 组件登记: 全登记 }).def, d2 = clone(d1);
    d2.根.子级.splice(1, 0, { 标签: "h2", 文本: "新" });
    d2.根.子级.push({ 标签: "section", 子级: [d2.根.子级[0]] });
    d2.根.子级.splice(0, 1);
    d2.根.子级.splice(2, 1);
    const out = 补丁.应用(源, 补丁.差异(d1, d2));
    const 序号 = (d, 备注) => 按(d.根, (n) => n.备注 === 备注).源;
    const d3 = 补丁.建模(out.文本, { 组件登记: 全登记 }).def;
    check("对应：加一块、挪一块、删一块以后，改前 → 改后的元素序号对得上（新块没有、删掉的没有）",
      out.ok && out.对应[序号(d1, "a")] === 序号(d3, "a") && out.对应[序号(d1, "b")] === 序号(d3, "b") &&
      out.对应[序号(d1, "c")] === undefined && out.对应[d1.根.源] === d3.根.源 && !out.文本.includes("data-拼装"),
      JSON.stringify(out.对应) + " " + JSON.stringify(out.文本));
    check("对应：没有结构改动时是 null（元素序号不变）", (() => {
      const a = 补丁.建模(页, { 组件登记: 全登记 }).def, b = clone(a);
      设属性(甲(b), "data-go", "home");
      const o = 补丁.应用(页, 补丁.差异(a, b));
      return o.ok && o.对应 === null && !o.文本.includes("data-拼装");
    })(), "");
  }
  {
    /* 新加的节点在预览里也有路径：拼页面的点选对它同样有效 */
  const d1 = 补丁.建模(页, { 组件登记: 全登记 }).def, d2 = clone(d1);
  卡(d2).子级.push({ 标签: "p", 文本: "新加的" });
  const out = 补丁.应用(页, 补丁.差异(d1, d2));
  const 预 = 补丁.预览(out.文本, 补丁.路径表(d2));
  check("预览：新加的元素带上它的节点路径，老元素的路径也对得上", 预.includes('<p data-画布节点="[[&quot;子级&quot;,0],[&quot;子级&quot;,1],[&quot;子级&quot;,3]]">新加的</p>') &&
    预.includes('<x-card title="成员列表" data-note="list" data-画布节点="[[&quot;子级&quot;,0],[&quot;子级&quot;,1]]">'), 预.slice(预.indexOf("<x-card"), 预.indexOf("<x-card") + 420));
  check("路径取序号：按拼页面的节点路径找到新元素在改后文本里的序号", 补丁.路径取序号(out.文本, [["子级", 0], ["子级", 1], ["子级", 3]]) === 补丁.建模(out.文本, {}).def.根.子级[0].子级[1].子级[3].源);
}
{
  /* 状态浮层：加一个 / 删一个，html 上的状态表连着改 */
  const 加后 = 结构改动("状态：新增一个状态浮层（写在 body 最后、数据块之前），html 的状态表加上它", 首页, (d) => {
    d.根.子级.push({ 组件: "x-dialog", 属性: { "data-state": "rejected", title: "已驳回" }, 子级: [{ 标签: "p", 文本: "驳回后申请退回申请人修改。" }] });
    d.状态表 = (d.状态表 ? d.状态表 + "," : "") + "rejected=已驳回";
  });
  check("状态：新浮层的位置和写法（块状、body 层不缩进）、状态表改在 html 上",
    加后.ok && 加后.文本.includes('data-page-states="done=完成态,rejected=已驳回"') && 加后.文本.includes("</x-dialog>\n<x-dialog data-state=\"rejected\" title=\"已驳回\">\n  <p>驳回后申请退回申请人修改。</p>\n</x-dialog>\n\n<script type=\"application/json\""),
    加后.文本.slice(加后.文本.lastIndexOf("</x-dialog>") - 10, 加后.文本.lastIndexOf("</x-dialog>") + 120));
  const 删后 = 结构改动("状态：删掉状态浮层，状态表里的那一项一起去掉", 首页, (d) => {
    const dlg = 按(d.根, (n) => n.属性 && n.属性["data-state"] === "done"); 从父里拿掉(d.根, dlg); delete d.状态表;
  });
  check("状态：删浮层只动浮层那几行（前面的说明注释留着），没有状态时 data-page-states 整个去掉",
    删后.ok && !删后.文本.includes("data-page-states") && 删后.文本.includes("<!-- 状态浮层：地址带 ?scene=done 时显示这一个（基础.js 统一处理 data-state） -->\n\n<script type=\"application/json\""),
    删后.文本.slice(删后.文本.indexOf("<!-- 状态浮层"), 删后.文本.indexOf("<!-- 状态浮层") + 160));
}
{
  /* 改动日志的核对：新增 / 删除 两种字段 */
  check("核对：新增的块还在就生效，没了算找不到；按笔记标识记的删除，元素又出现算被覆盖；按位置记的删除只当记录",
    补丁.核对(页, { 标识: "data-note:b2", 字段: "新增", 新值: "<button>" }).状态 === "生效" &&
      补丁.核对(页, { 标识: "data-note:没有的", 字段: "新增", 新值: "<button>" }).状态 === "找不到" &&
      补丁.核对(页, { 标识: "data-note:没有的", 字段: "删除", 原值: "<p>" }).状态 === "生效" &&
      补丁.核对(页, { 标识: "data-note:b2", 字段: "删除", 原值: "<button>" }).状态 === "被覆盖" &&
      补丁.核对(页, { 标识: "路径:x-shell:nth-of-type(1)", 字段: "删除", 原值: "<x-shell>" }).状态 === "生效");
  /* 把外壳挪进它自己里面的标题：拒绝（ok 为 false），不写坏文件 */
  const 坏 = 补丁.应用(页, [{ 类型: "拼装", 父: 5, 后: null, 前: null, 序: 0, 移: 4 }]);
  check("挪进自己里面：拒绝（ok 为 false），不写坏文件", 坏.ok === false && /挪进它自己/.test(坏.错误) && 坏.文本 === 页, 坏.错误);
  /* 结构改动打不上时整份拒绝：找一个不存在的元素当父 */
  const 坏2 = 补丁.应用(页, [{ 类型: "拼装", 父: 999, 后: null, 前: null, 序: 0, 节点: { 标签: "p", 文本: "x" } }]);
  check("父元素找不到：整份拒绝，文件原样", 坏2.ok === false && 坏2.文本 === 页, 坏2.错误);
}

/* ---------- 核对 ---------- */
{
  const d1 = 补丁.建模(首页, { 组件登记: 全登记 }).def, d2 = clone(d1);
  按(d2.根, (n) => n.文本 === "查看详情").文本 = "看详情";
  const b = 按(d2.根, (n) => n.备注 === "btn-detail");
  b.属性["data-go"] = "home"; b.类 = "btn btn--danger"; b.备注 = "btn-go"; b.样式 = "font-weight:700"; b.属性.hidden = "true";
  d2.名称 = "首页2";
  const ops = 补丁.差异(d1, d2);
  const out = 补丁.应用(首页, ops);
  const doc = 分词.解析(out.文本);
  const 文本op = ops.find((op) => op.类型 === "文本");
  const 条目 = ops.filter((op) => op.类型 !== "文本").map((op) => {
    const id = op.类型 === "页面" ? { 标识: "页面" } : 补丁.标识(doc, op.元素);
    const 字段 = op.类型 === "样式" ? "样式:" + op.名 : op.名 === "class" ? "样式类" : op.名 === "data-note" ? "笔记标识" : op.类型 === "页面" ? (op.名 === "尺寸" ? "页面尺寸" : "页面名称") : "属性:" + op.名;
    return { 标识: id.标识, 字段, 新值: op.值 };
  });
  const 文本条 = { 标识: "路径:" + 补丁.路径(doc, doc.元素[文本op.元素]), 字段: "文本", 段: 文本op.段, 新值: "看详情" };
  check("核对：改完的文件里每条改动都是「生效」", 条目.concat([文本条]).every((e) => 补丁.核对(out.文本, e).状态 === "生效"), JSON.stringify(条目.map((e) => [e.字段, 补丁.核对(out.文本, e).状态])));
  /* 反过来把用户改动都撤掉：每条都该报「被覆盖」（备注撤回后 data-note:btn-go 不存在了，这几条改按位置找） */
  const 撤 = 补丁.应用(out.文本, 补丁.差异(d2, d1));
  const 按钮位置 = "路径:" + 补丁.路径(doc, doc.元素[ops.find((op) => op.名 === "class").元素]);
  const 撤后条目 = 条目.map((e) => (e.标识 === "data-note:btn-go" ? Object.assign({}, e, { 标识: 按钮位置 }) : e));
  check("核对：改动被撤掉了就报「被覆盖」", 撤.ok && 撤后条目.concat([文本条]).every((e) => 补丁.核对(撤.文本, e).状态 === "被覆盖"), JSON.stringify(撤后条目.map((e) => [e.字段, 补丁.核对(撤.文本, e).状态])));
  check("核对：按位置找元素（路径不记 html，从 body 那层算）", 补丁.核对("<html><body><p>x</p></body></html>", { 标识: "路径:body:nth-of-type(1)>p:nth-of-type(1)", 字段: "文本", 新值: "x" }).状态 === "生效");
  check("核对：元素找不到了报「找不到」", 补丁.核对(首页, { 标识: "data-note:nope", 字段: "文本", 新值: "x" }).状态 === "找不到" && 补丁.核对(首页, { 标识: "路径:body:nth-of-type(1)>nav:nth-of-type(1)", 字段: "文本", 新值: "x" }).状态 === "找不到");
  const dialog = doc.元素.find((e) => e.标签 === "x-dialog" && e.属性["data-state"] === "done");
  check("核对：标识优先用笔记标识，其次 id，再次位置", 补丁.标识(doc, ops.find((op) => op.名 === "class").元素).标识 === "data-note:btn-go" && 补丁.标识(doc, dialog).标识 === "id:done-dialog" && 补丁.标识(doc, dialog.父).标识.indexOf("路径:") === 0);
  const 类条 = { 标识: "data-note:btn-go", 字段: "样式类", 新值: "btn btn--danger" };
  check("核对：样式类只要求用户加的类还在（agent 另外加类不算覆盖）", 补丁.核对(out.文本.replace('class="btn btn--danger"', 'class="btn btn--danger extra"'), 类条).状态 === "生效" && 补丁.核对(out.文本.replace('class="btn btn--danger"', 'class="btn extra"'), 类条).状态 === "被覆盖");
  check("核对：去掉属性这一条（新值空）在属性不在时生效、又出现时被覆盖", 补丁.核对("<html><body><p>x</p></body></html>", { 标识: "路径:body:nth-of-type(1)>p:nth-of-type(1)", 字段: "属性:hidden", 新值: "" }).状态 === "生效" && 补丁.核对("<html><body><p hidden>x</p></body></html>", { 标识: "路径:body:nth-of-type(1)>p:nth-of-type(1)", 字段: "属性:hidden", 新值: "" }).状态 === "被覆盖");
  check("核对：不认识的字段报找不到", 补丁.核对(首页, { 标识: "id:done-dialog", 字段: "别的", 新值: "x" }).状态 === "找不到");
}

/* ---------- 改动日志文件 ---------- */
{
  const 日志 = { 改动: [{ 编号: 1, 文件: "原型/a.html", 标识: "data-note:btn", 标签: "button", 行: 25, 字段: "文本", 原值: "旧", 新值: "新", 时间: "2026-12-17 09:00", 次数: 1, 状态: "生效" }, { 编号: 2, 文件: "原型/a.html", 标识: "页面", 标签: "", 行: 0, 字段: "页面名称", 原值: "a", 新值: "b", 时间: "2026-12-17 09:01", 次数: 2, 状态: "已放弃" }] };
  const 文 = 补丁.日志文本(日志);
  const 读 = 补丁.读日志(文);
  check("改动日志：写出来再读回来一样（不执行脚本，只取 JSON）", 读 && JSON.stringify(读.改动) === JSON.stringify(日志.改动), 文.slice(0, 200));
  check("改动日志：文件头写明用途和放弃办法", /^\/\* 页面改动：/.test(文) && 文.includes("--drop"), 文.split("\n")[0]);
  check("改动日志：一条一行", 文.split("\n").filter((l) => l.trim().startsWith("{\"编号\"")).length === 2, 文);
  const 空 = 补丁.读日志(补丁.日志文本({ 改动: [] }));
  check("改动日志：空列表也是合法文件", 空 && 空.改动.length === 0, 补丁.日志文本({ 改动: [] }));
  check("改动日志：坏文件读成 null（不抛）", 补丁.读日志("not a log") === null && 补丁.读日志("window.页面改动 = { 改动: [ broken") === null && 补丁.读日志("") === null);
}

/* ---------- 页面校验认得带 源 的节点 ---------- */
{
  const res = 校验.校验页面(模.def, { 组件登记: 全登记 });
  check("页面校验：拼页面的 def（节点带 源）没有错误", res.错误.length === 0, res.错误.join("；"));
  const 坏 = clone(模.def);
  按(坏.根, (n) => n.备注 === "page-head").备注 = "btn-detail";
  check("页面校验：备注重复照样拦", 校验.校验页面(坏, { 组件登记: 全登记 }).错误.some((t) => t.includes("备注")));
  check("页面校验：套件组件的参数规则也查", 校验.校验页面({ 名称: "x", 根: { 组件: "x-stat", 属性: { tone: "nope" }, 子级: [] } }, { 组件登记: 套件 }).错误.some((t) => t.includes("tone")));
}

/* ---------- 三处转发 ---------- */
check("转发：scripts/lib/html-tokens.js 就是模板里的分词器", require("./lib/html-tokens.js") === 分词);
check("转发：scripts/lib/js-object.js 就是模板里的 JS对象", require("./lib/js-object.js") === JS对象 && JS对象.读取("window.画布页面 = { 名称: '页' };", "画布页面").ok);
const 模板 = require("./lib/page-template.js");
check("转发：CLI new-page 的骨架和拼页面新建用的是同一份", 模板.占位页 === 骨架.占位页 && 模板.占位页({ 名称: "a" }) === 骨架.占位页({ 名称: "a" }));

/* ---------- 模板和语料里所有 HTML 页：建模 ↔ 差异 ↔ 应用 来回一致 ----------
   只在仓库根下的几个固定目录里按 readdir 递归，路径都经过 根下() 核对 */
{
  const 页们 = [];
  const 跳过 = /^(node_modules|快照|构建|_升级备份|标注|图标)$/;
  const 收集 = (relDir) => {
    const abs = 根下(relDir);
    if (!fs.existsSync(abs)) return;
    for (const e of fs.readdirSync(abs, { withFileTypes: true })) {
      const rel = relDir + "/" + e.name;
      if (e.isDirectory()) { if (!跳过.test(e.name)) 收集(rel); }
      else if (e.name.endsWith(".html") && !/^声明页/.test(e.name)) 页们.push(rel);
    }
  };
  ["assets/template/原型", "corpus", "scripts/eval/baseline"].forEach(收集);
  let 一致 = 0, 结构坏 = 0, 失败 = [];
  for (const rel of 页们) {
    const 源 = 读文件(rel);
    const m = 补丁.建模(源, { 组件登记: 全登记 });
    if (!m.ok) { 结构坏 += 1; continue; }
    if (补丁.差异(m.def, clone(m.def)).length) { 失败.push(rel + "：没改也有差异"); continue; }
    const d2 = clone(m.def);
    const 文 = 收(d2.根, (n) => n.文本 !== undefined && n.文本.trim().length > 3)[0];
    if (文) {
      const 旧 = 文.文本, 新 = 旧.slice(0, 2) + "改" + 旧.slice(3);
      文.文本 = 新;
      const out = 补丁.应用(源, 补丁.差异(m.def, d2));
      const 去掉 = out.文本.replace(补丁.编码文本(新), 旧);
      if (!out.ok || 去掉 !== 源 || out.回退.length) { 失败.push(rel + "：改一段文字后还原对不上 " + (out.错误 || "")); continue; }
    }
    const 预 = 补丁.预览(源, 补丁.路径表(m.def));
    if (补丁.结构问题(预).length) { 失败.push(rel + "：预览标记把结构弄坏了"); continue; }
    一致 += 1;
  }
  check("存量页面 " + 页们.length + " 个：改一段文字只动那几个字、预览标记不破坏结构（" + 一致 + " 个通过，" + 结构坏 + " 个本来就有结构问题）", 失败.length === 0, 失败.slice(0, 4).join("；"));
}

/* ———— 2.3 数据块（x-table 这类组件的内容）———— */
(function 数据块用例() {
  const 块 = (体) => '<!doctype html>\n<html>\n<body>\n  <x-table src="#t"></x-table>\n  <script type="application/json" id="t">\n' + 体 + '</script>\n  <script type="application/json" id="坏">\n  { 不是 json\n  </script>\n</body>\n</html>\n';
  const 多行 = "  {\n    \"columns\": [\n      { \"title\": \"姓名\", \"key\": \"name\" },\n      { \"title\": \"状态\", \"key\": \"state\" }\n    ],\n    \"rows\": [\n      { \"name\": \"张三\", \"state\": \"<span class=\\\"tag\\\">待审</span>\" },\n      { \"name\": \"李四\", \"state\": \"\" }\n    ]\n  }\n  ";
  const 源 = 块(多行);
  const m = 补丁.建模(源, {});
  check("建模：数据块记在 def.数据块（值 = 解析出来的 JSON），读不出来的块带 错误；没数据块的页面没有这一项", m.ok && JSON.stringify(m.def.数据块.t) === JSON.stringify({ 值: JSON.parse(多行) }) && /不是合法 JSON/.test(m.def.数据块.坏.错误) && 补丁.建模("<html><body><p>x</p></body></html>", {}).def.数据块 === undefined, JSON.stringify(m.def.数据块));
  check("没改就没有差异", 补丁.差异(m.def, clone(m.def)).length === 0);

  /* 只改一格：文件里只动那一处，写法（一行一个列定义 / 一行一项、缩进、收尾）一字不差 */
  const d1 = clone(m.def);
  d1.数据块.t.值.rows[0].state = "<span class=\"tag\">已审</span>";
  const ops1 = 补丁.差异(m.def, d1);
  const out1 = 补丁.应用(源, ops1);
  check("改一格：差异只有一条「数据块」（带细目），应用后只换了那一格的几个字，其余字节不变", ops1.length === 1 && ops1[0].类型 === "数据块" && ops1[0].块 === "t" && JSON.stringify(ops1[0].细目) === JSON.stringify([{ 路径: "rows.0.state", 原值: "<span class=\"tag\">待审</span>", 新值: "<span class=\"tag\">已审</span>" }]) && JSON.stringify(ops1[0].对应) === "{}" &&
    out1.ok && out1.文本 === 源.replace("待审", "已审") && out1.文本.split("\n").length === 源.split("\n").length, JSON.stringify(ops1) + "\n" + 中间差异(源, out1.文本).旧 + " → " + 中间差异(源, out1.文本).新);

  /* 加一行 + 删一行 + 改一行里的一格：细目按改后的下标，对应 记「改前 → 改后」；加的项里每个值各一条（原值空） */
  const d2 = clone(d1);
  d2.数据块.t.值.rows.splice(1, 1);                                     /* 删掉李四 */
  d2.数据块.t.值.rows.push({ name: "王五", state: "" });               /* 加王五 */
  const ops2 = 补丁.差异(m.def, d2), op2 = ops2[0];
  check("增删行：细目按改后的下标写，对应 记数组的「改前下标 → 改后下标」", ops2.length === 1 && JSON.stringify(op2.对应) === JSON.stringify({ rows: { 0: 0 } }) &&
    JSON.stringify(op2.细目) === JSON.stringify([{ 路径: "rows.0.state", 原值: "<span class=\"tag\">待审</span>", 新值: "<span class=\"tag\">已审</span>" }, { 路径: "rows.1.name", 原值: null, 新值: "王五" }, { 路径: "rows.1.state", 原值: null, 新值: "" }]), JSON.stringify(op2.细目) + " " + JSON.stringify(op2.对应));
  const out2 = 补丁.应用(源, ops2);
  check("增删行：写回的数据块还是原来的写法（一行一项、缩进不变），别处不变", out2.ok && out2.文本.includes("    \"rows\": [\n      { \"name\": \"张三\", \"state\": \"<span class=\\\"tag\\\">已审</span>\" },\n      { \"name\": \"王五\", \"state\": \"\" }\n    ]\n  }\n  ") && out2.文本.startsWith(源.slice(0, 源.indexOf("<script"))), out2.文本.slice(0, 420));
  check("挪了行还认得出是同一项：改了一格又上移，细目记成「改」而不是「删 + 加」", (() => {
    const d = clone(m.def);
    d.数据块.t.值.rows[1].name = "李四四";
    d.数据块.t.值.rows.unshift(d.数据块.t.值.rows.pop());
    const op = 补丁.差异(m.def, d)[0];
    return JSON.stringify(op.对应) === JSON.stringify({ rows: { 0: 1, 1: 0 } }) && op.细目.length === 1 && op.细目[0].路径 === "rows.0.name" && op.细目[0].原值 === "李四" && op.细目[0].新值 === "李四四";
  })(), "");

  /* 压成一行的数据块：还写一行；CRLF 文件换行符跟着走 */
  const 单行 = 块('[{ "title": "甲" }, { "title": "乙" }]'), m3 = 补丁.建模(单行, {});
  const d3 = clone(m3.def);
  d3.数据块.t.值[1].title = "丙";
  const out3 = 补丁.应用(单行, 补丁.差异(m3.def, d3));
  const 紧凑 = 块('[{"title":"甲"},{"title":"乙"}]'), m35 = 补丁.建模(紧凑, {});
  const d35 = clone(m35.def);
  d35.数据块.t.值[1].title = "丙";
  const out35 = 补丁.应用(紧凑, 补丁.差异(m35.def, d35));
  const cr = 块(多行.replace(/\n/g, "\r\n")).replace(/\n/g, "\r\n"), m4 = 补丁.建模(cr, {});
  const d4 = clone(m4.def);
  d4.数据块.t.值.columns[0].title = "名字";
  const out4 = 补丁.应用(cr, 补丁.差异(m4.def, d4));
  check("压成一行的数据块改完还写一行（</script> 前后原来不换行就还不换行）；CRLF 文件里换行符不变、没混进 LF", out3.ok && out3.文本.includes('<script type="application/json" id="t">\n[{ "title": "甲" }, { "title": "丙" }]</script>') &&
    out35.ok && out35.文本.includes('id="t">\n[{ "title": "甲" }, { "title": "丙" }]</script>') && out4.ok && out4.错误 === "" && /名字/.test(out4.文本) && !/(?<!\r)\n/.test(out4.文本), (out3.错误 || "") + " / " + (out35.错误 || "") + " / " + (out4.错误 || "") + " / " + JSON.stringify(out4.文本.slice(40, 140)));
  check("数据块在文件里找不到了：报错不写（不静默）", 补丁.应用(源.replace('id="t"', 'id="tt"'), ops1).ok === false && /数据块/.test(补丁.应用(源.replace('id="t"', 'id="tt"'), ops1).错误));
  check("读不出来的数据块不出差异（拼页面也不让改）", (() => { const d = clone(m.def); d.数据块.坏.值 = { a: 1 }; return !补丁.差异(m.def, d).some((o) => o.类型 === "数据块" && o.块 === "坏"); })());

  /* 核对（改动日志的口径） */
  const 条 = (字段, 新值) => ({ 标识: "数据块:t", 字段, 新值 });
  const 核 = (文本, e) => 补丁.核对(文本, e);
  check("核对：这一格还是用户新改的值 → 生效；被别处改了 → 被覆盖；这一项没了 → 找不到", 核(out1.文本, 条("数据:rows.0.state", "<span class=\"tag\">已审</span>")).状态 === "生效" && 核(out1.文本, 条("数据:rows.0.state", "别的")).状态 === "被覆盖" && 核(out1.文本, 条("数据:rows.5.state", "x")).状态 === "找不到" && 核(out1.文本, 条("数据:rows.0.state", "")).状态 === "被覆盖", JSON.stringify([核(out1.文本, 条("数据:rows.0.state", "<span class=\"tag\">已审</span>")), 核(out1.文本, 条("数据:rows.5.state", "x"))]));
  check("核对：这一项挪了位置（数组别处重排过）同个数组里还有这个值 → 生效并说明挪到哪", 核(out2.文本, 条("数据:rows.2.name", "王五")).状态 === "生效" && /挪到了 rows\.1\.name/.test(核(out2.文本, 条("数据:rows.2.name", "王五")).说明 || ""), JSON.stringify(核(out2.文本, 条("数据:rows.2.name", "王五"))));
  check("核对：数据块本身没了 / 不是 JSON → 找不到并说明原因", 核(源.replace('id="t"', 'id="tt"'), 条("数据:rows.0.name", "x")).状态 === "找不到" && /数据块/.test(核(源.replace('id="t"', 'id="tt"'), 条("数据:rows.0.name", "x")).说明) && 核(out1.文本.replace('"name": "张三"', '"name": '), 条("数据:rows.0.name", "x")).状态 === "找不到" && /不是合法 JSON/.test(核(out1.文本.replace('"name": "张三"', '"name": '), 条("数据:rows.0.name", "x")).说明));
  check("核对：数字、开关这类不是文字的值按文本比（120 和 \"120\" 算一样）", (() => {
    const 源5 = 块('[{ "w": 120, "on": true }]'), m5 = 补丁.建模(源5, {}), d5 = clone(m5.def);
    d5.数据块.t.值[0].w = 130;
    const o = 补丁.应用(源5, 补丁.差异(m5.def, d5));
    return 核(o.文本, { 标识: "数据块:t", 字段: "数据:0.w", 新值: "130" }).状态 === "生效" && 核(o.文本, { 标识: "数据块:t", 字段: "数据:0.w", 新值: "120" }).状态 === "被覆盖" && 核(o.文本, { 标识: "数据块:t", 字段: "数据:0.on", 新值: "true" }).状态 === "生效";
  })(), "");
  const 存量 = 读文件("assets/template/原型/示例-首页.html"), m6 = 补丁.建模(存量, {}), d6 = clone(m6.def);
  d6.数据块.成员数据.值.columns[0].title = "成员（改）";
  const out6 = 补丁.应用(存量, 补丁.差异(m6.def, d6));
  const 回 = 补丁.建模(out6.文本, {}).def.数据块;
  check("模板示例首页的数据块：改一个列标题后，文件里只有那一处变了，写法一字不差", out6.ok && out6.文本 === 存量.replace('"title": "成员", "key": "name"', '"title": "成员（改）", "key": "name"') && JSON.stringify(回.成员数据.值) === JSON.stringify(d6.数据块.成员数据.值), (中间差异(存量, out6.文本).前) + "：" + 中间差异(存量, out6.文本).旧 + " → " + 中间差异(存量, out6.文本).新);

  /* ———— 拼页面新建的数据块（2.3 补）：差异出「数据块新增」，整段 <script> 写进文件；落点、缩进、幂等、字节核对 ———— */
  {
    const m7 = 补丁.建模(存量, {}), d7 = clone(m7.def);
    d7.数据块["新表"] = { 值: { columns: [ { title: "名称", key: "name" }, { title: "状态", key: "state" } ], rows: [ { name: "张三", state: "" } ] } };
    const ops7 = 补丁.差异(m7.def, d7);
    const out7 = 补丁.应用(存量, ops7);
    const 块尾 = 存量.indexOf("</script>", 存量.indexOf('<script type="application/json" id="成员数据">')) + "</script>".length;
    const 新段 = '\n<script type="application/json" id="新表">\n{\n  "columns": [\n    { "title": "名称", "key": "name" },\n    { "title": "状态", "key": "state" }\n  ],\n  "rows": [{ "name": "张三", "state": "" }]\n}\n</script>';
    check("新增数据块：差异只有一条「数据块新增」（不带细目），应用成功没有回退", ops7.length === 1 && ops7[0].类型 === "数据块新增" && ops7[0].块 === "新表" && ops7[0].细目 === undefined && out7.ok && out7.回退.length === 0, JSON.stringify(ops7) + " " + out7.错误);
    check("新增数据块：整段写在前一个数据块后面（同一层、同一缩进，短的一行写一行），数据块以外一个字节不变",
      out7.ok && out7.文本 === 存量.slice(0, 块尾) + 新段 + 存量.slice(块尾), out7.ok ? JSON.stringify(中间差异(存量.slice(0, 块尾) + 新段 + 存量.slice(块尾), out7.文本)).slice(0, 200) : out7.错误);
    const 回7 = 补丁.建模(out7.文本, {}).def;
    check("新增数据块：回读的值一致，再比一次没有差异（幂等）", JSON.stringify(回7.数据块["新表"].值) === JSON.stringify(d7.数据块["新表"].值) && 补丁.差异(回7, d7).length === 0, "");
    check("核对：新增的数据块还在 → 生效；整块被拿掉 → 找不到", 补丁.核对(out7.文本, { 标识: "数据块:新表", 字段: "新增", 新值: "数据块" }).状态 === "生效" &&
      补丁.核对(存量, { 标识: "数据块:新表", 字段: "新增", 新值: "数据块" }).状态 === "找不到", JSON.stringify(补丁.核对(存量, { 标识: "数据块:新表", 字段: "新增", 新值: "数据块" })));
    /* 没有数据块的页面：插在 body 最后一个可见元素后面（和组件用法示例一致：组件后面跟着它的数据块）、脚本之前 */
    const 源8 = '<html><body>\n  <x-table src="#新表"></x-table>\n  <script src="a.js"></script>\n</body></html>\n';
    const m8 = 补丁.建模(源8, {}), d8 = clone(m8.def);
    d8.数据块 = { 新表: { 值: { columns: [ { title: "甲", key: "k1" } ], rows: [ { k1: "" } ] } } };
    const out8 = 补丁.应用(源8, 补丁.差异(m8.def, d8));
    check("新增数据块：没有现有块时插在 body 最后一个可见元素后面、脚本之前，缩进照它（两个空格）",
      out8.ok && out8.文本 === '<html><body>\n  <x-table src="#新表"></x-table>\n  <script type="application/json" id="新表">\n  {\n    "columns": [{ "title": "甲", "key": "k1" }],\n    "rows": [{ "k1": "" }]\n  }\n  </script>\n  <script src="a.js"></script>\n</body></html>\n', out8.ok ? out8.文本.slice(0, 300) : out8.错误);
    /* 同一遍里两个新块：按顺序都写进，前一个块后面接着后一个 */
    const m9 = 补丁.建模(存量, {}), d9 = clone(m9.def);
    d9.数据块["块甲"] = { 值: [ { a: "1" } ] };
    d9.数据块["块乙"] = { 值: [ { b: "2" } ] };
    const out9 = 补丁.应用(存量, 补丁.差异(m9.def, d9));
    check("新增数据块：同一遍新建两个，先后都写进、互不覆盖", out9.ok && out9.文本.indexOf('id="块甲"') > -1 && out9.文本.indexOf('id="块甲"') < out9.文本.indexOf('id="块乙"') &&
      out9.文本.includes('id="块甲">\n[{ "a": "1" }]'), out9.错误 || "顺序或写法不对");
    const 坏9 = 补丁.应用(存量, [{ 类型: "数据块新增", 块: "成员数据", 值: { a: 1 } }]);
    check("新增数据块：页面里已有同名块时整份拒绝（不静默覆盖），文件原样", 坏9.ok === false && /已经有/.test(坏9.错误) && 坏9.文本 === 存量, 坏9.错误);
    /* id 同时是组件 src 的写法（#id，正则 /^#([\w\-.\u4e00-\u9fa5]+)$/）：带空格 / 斜杠的 id 组件匹配不上、体检报 kit.data-src，
       以前拼页面自动起名把描述整段（「步骤条 / 审批进度数据」）当 id 写出去过。写盘处兜一道：非法 id 整份拒绝，不静默写出坏块 */
    const 坏名 = 补丁.应用(存量, [{ 类型: "数据块新增", 块: "步骤条 / 审批进度数据", 值: [{ title: "" }] }]);
    check("新增数据块：id 不合法（带空格 / 斜杠，组件 src 匹配不上）时整份拒绝（不静默写出坏块），文件原样",
      坏名.ok === false && /数据块的 id 只能用/.test(坏名.错误) && 坏名.文本 === 存量, 坏名.错误 || "竟然通过了");
    const 好名 = 补丁.应用(存量, [{ 类型: "数据块新增", 块: "审批进度数据", 值: [{ title: "" }] }]);
    check("新增数据块：合法的中文 id 照常整段写出", 好名.ok === true && 好名.文本.includes('<script type="application/json" id="审批进度数据">') &&
      JSON.stringify(补丁.建模(好名.文本, {}).def.数据块["审批进度数据"].值) === JSON.stringify([{ title: "" }]), 好名.错误 || "没写出来");
    const 源10 = '<html><body>\r\n  <x-table src="#t"></x-table>\r\n</body></html>\r\n';
    const m10 = 补丁.建模(源10, {}), d10 = clone(m10.def);
    d10.数据块 = { t: { 值: { columns: [ { title: "甲", key: "k1" } ], rows: [] } } };
    const out10 = 补丁.应用(源10, 补丁.差异(m10.def, d10));
    check("新增数据块：CRLF 文件里新块也用 CRLF，没混进 LF", out10.ok && !/(?<!\r)\n/.test(out10.文本), out10.错误 || "混进了 LF");
  }
})();

const failed = results.filter((r) => !r.ok);
console.log("\n合计 " + results.length + " 条，通过 " + (results.length - failed.length) + "，失败 " + failed.length);
process.exit(failed.length ? 1 : 0);
