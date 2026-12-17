/* 图文一致与 3 号迁移验收（2.4，D3 图即事实）：
   ① 迁移的纯函数——解析路由表、「到」→ 页名、页面 / 组件脚本里的动作名改写；
   ② 迁移在临时项目上的计划与执行——改了哪些、认不出的怎么跳过、幂等、还有 .page.js 时留着路由表、改动日志跟着改；
   ③ 图文一致体检——线有没有出处、跳转有没有线、自动流转、状态、目标存不存在、跳转脚本、还在用路由表时不查。
   用法：node scripts/test-flow-rules.js [输出基目录]；全部通过退出码 0，任一失败退出码 1。 */
"use strict";
const path = require("path");
const fs = require("fs");
const mig = require("./lib/migrations.js");
const flow = require("./lib/flow-rules.js");
const 补丁 = require("../assets/template/资源/页面补丁.js");

const BASE = path.resolve(process.argv[2] || path.join(__dirname, "../out/test-flow-rules"));
const WORK = path.join(BASE, "run-" + process.pid + "-" + Date.now());
const results = [];
function check(name, ok, detail) {
  results.push({ name, ok });
  console.log((ok ? "通过 " : "失败 ") + name + (detail !== undefined && !ok ? "  （" + String(detail).slice(0, 400) + "）" : ""));
}
/* root 下的一个文件：相对路径拼成绝对路径，并校验没跑出 root */
function under(root, rel) {
  const base = path.resolve(root);
  const abs = path.resolve(base, rel);
  if (abs !== base && !abs.startsWith(base + path.sep)) throw new Error("路径跑出目录之外：" + rel);
  return abs;
}
function 写(root, rel, text) {
  if (text === null) return;
  fs.mkdirSync(path.dirname(under(root, rel)), { recursive: true });
  fs.writeFileSync(under(root, rel), text, "utf8");
}
function 读(root, rel) {
  try { return fs.readFileSync(under(root, rel), "utf8"); } catch (err) { return null; }
}

/* ---------- ① 迁移的纯函数 ---------- */
function 纯函数() {
  const 表文本 = [
    "/* 路由：注释 */",
    "window.路由 = {",
    '  "home": { 到: "../原型/首页.html", 文字: "首页" },   // 行注释',
    "  'member.list': { 到: '成员.html', 文字: '成员' },",
    '  "detail": { 到: "../原型/详情.html?scene=done", 文字: "详情" },',
    '  "old": { 到: "../资源/声明页.html?页=../原型/旧页.page.js&scene=rejected", 文字: "旧页" },',
    '  "old2": { 到: "../资源/声明页.html?页=../原型/旧页2.page.js", 文字: "旧页 2" },',
    "};",
  ].join("\n");
  const p = mig.解析路由表(表文本);
  check("解析路由表：认注释里的、单双引号的键，取到每条的「到」",
    p.ok === true && p.条目.map((e) => e.键 + "=" + e.到).join("|") ===
      "home=../原型/首页.html|member.list=成员.html|detail=../原型/详情.html?scene=done|old=../资源/声明页.html?页=../原型/旧页.page.js&scene=rejected|old2=../资源/声明页.html?页=../原型/旧页2.page.js",
    JSON.stringify(p));
  const 空 = mig.解析路由表("window.路由 = {};\n");
  check("解析路由表：空表算解析成功、没有条目", 空.ok === true && 空.条目.length === 0, JSON.stringify(空));
  check("解析路由表：文件不在 → 存在: false；找不到 window.路由 → ok: false",
    mig.解析路由表(null).存在 === false && mig.解析路由表("var x = 1;").ok === false && mig.解析路由表("window.路由 = { 坏").ok === false, "");
  const d = (s) => JSON.stringify(mig.到到页名(s));
  check("「到」→ 页名：相对路径、不带目录、带 ?scene=、声明页的渲染壳地址都认；目标不是 HTML 页（没转成的 .page.js）返回 null",
    d("../原型/首页.html") === '{"页名":"首页","参数":""}' && d("成员.html") === '{"页名":"成员","参数":""}' &&
      d("../原型/详情.html?scene=done") === '{"页名":"详情","参数":"scene=done"}' &&
      d("../资源/声明页.html?页=../原型/旧页2.html&scene=rejected") === '{"页名":"旧页2","参数":"scene=rejected"}' &&
      mig.到到页名("../原型/还没转.page.js") === null && mig.到到页名("../资源/声明页.html?页=../原型/还没转.page.js") === null && mig.到到页名("") === null,
    d("../资源/声明页.html?页=../原型/旧页2.html&scene=rejected"));

  const 表 = new Map([["home", { 页名: "首页", 参数: "" }], ["detail", { 页名: "详情", 参数: "scene=done" }]]);
  const 统计 = { 改了: 0 };
  const 页 = [
    "<!DOCTYPE html>",
    "<body>",
    "<!-- 跳转动作登记在 组件/公共/路由.js -->",
    '<button data-go="home" data-note="a">首页</button>',
    "<button class=\"btn\" data-go='home'>首页 2</button>",
    '<button data-go="detail" data-note="b">详情</button>',
    '<button data-go="detail" data-params="tab=2">详情 2</button>',
    '<button data-go="unknown">认不出</button>',
    "<x-shell menu='[{ \"icon\": \"home\", \"title\": \"首页\", \"go\": \"home\" }, { \"title\": \"别处\", \"go\": \"unknown\" }]'></x-shell>",
    "<script type=\"application/json\" id=\"成员数据\">",
    "{ \"rows\": [ { \"action\": \"<button class=\\\"btn\\\" data-go=\\\"home\\\">查看</button>\" }, { \"action\": \"<a data-go=\\\"detail\\\">详情</a>\" } ] }",
    "</script>",
    "<script>if (x) window.跳转(\"home\"); else window.跳转('nope');</script>",
    '<script src="组件/公共/路由.js"></script>',
    '<script src="组件/公共/基础.js"></script>',
    "</body>",
    "</html>",
    "",
  ].join("\r\n");
  const out = mig.改写跳转文本(页, 表, 统计);
  const 行 = out.split("\r\n");
  check("改写页面：标签里的 data-go 换成页名；路由带 ?scene= 而标签没有 data-params 时补上，已有的不动",
    行[3] === '<button data-go="首页" data-note="a">首页</button>' && 行[4] === "<button class=\"btn\" data-go='首页'>首页 2</button>" &&
      行[5] === '<button data-go="详情" data-params="scene=done" data-note="b">详情</button>' && 行[6] === '<button data-go="详情" data-params="tab=2">详情 2</button>',
    [行[3], 行[4], 行[5], 行[6]].join(" / "));
  check("改写页面：表里没有的动作名原样留着",
    行[7] === '<button data-go="unknown">认不出</button>' && 行[8].indexOf('"go": "unknown"') !== -1 && 行[12].indexOf("跳转('nope')") !== -1, 行[7] + " / " + 行[8] + " / " + 行[12]);
  check("改写页面：x-shell 的 menu 参数、数据块里转义写法的 data-go、页面脚本里的 跳转(\"动作名\") 都换成页名",
    行[8].indexOf('"go": "首页"') !== -1 && 行[10].indexOf('data-go=\\"首页\\"') !== -1 && 行[10].indexOf('data-go=\\"详情\\"') !== -1 &&
      行[12].indexOf('window.跳转("首页")') !== -1, 行[8] + " / " + 行[10] + " / " + 行[12]);
  check("改写页面：注释里的旧说法、引入的脚本换成 跳转.js；换行符（CRLF）原样保留",
    行[2] === "<!-- 跳转写目标页名（data-go），由 组件/公共/跳转.js 按清单解析 -->" && 行[13] === '<script src="组件/公共/跳转.js"></script>' &&
      out.indexOf("\r\n") !== -1 && out.indexOf("路由.js") === -1, 行[2] + " / " + 行[13] + " / 残留路由.js=" + (out.indexOf("路由.js") !== -1));
  check("改写页面：统计换了几处", 统计.改了 === 8, String(统计.改了));
  const 无脚本 = mig.改写跳转文本('<html>\n<body>\n  <button data-go="home">x</button>\n  <script src="组件/公共/基础.js"></script>\n</body>\n</html>\n', 表, { 改了: 0 });
  check("改写页面：用了 data-go 却没引入跳转脚本的页，补在 基础.js 之前（缩进照抄）",
    无脚本 === '<html>\n<body>\n  <button data-go="首页">x</button>\n  <script src="组件/公共/跳转.js"></script>\n  <script src="组件/公共/基础.js"></script>\n</body>\n</html>\n', 无脚本);
  const 无基础 = mig.改写跳转文本('<html>\n<body>\n<button data-go="home">x</button>\n</body>\n</html>\n', 表, { 改了: 0 });
  check("改写页面：没有 基础.js 的页补在 </body> 之前；注释里的 data-go 不算用了", 无基础.indexOf('<script src="组件/公共/跳转.js"></script>\n</body>') !== -1 &&
    mig.改写跳转文本("<!-- data-go=\"home\" -->\n<body></body>", 表, { 改了: 0 }) === "<!-- data-go=\"home\" -->\n<body></body>", 无基础);

  const js = mig.改写组件脚本([
    "/* 依赖：组件/公共/基础.js、组件/公共/路由.js */",
    "var 菜单 = [ { 图标: \"home\", 名称: \"首页\", 动作: \"home\" }, { go: \"detail\" }, { go: \"nope\" } ];",
    "var 其它 = { logo: \"home\", gox: \"home\" };",
    "window.跳转(\"home\");",
  ].join("\n"), 表, { 改了: 0 });
  check("改写组件脚本：go: / 动作: 的动作名、直接调用、依赖注释都换；长得像的字段（logo、gox）和表里没有的不动",
    js.indexOf('动作: "首页"') !== -1 && js.indexOf('{ go: "详情" }') !== -1 && js.indexOf('{ go: "nope" }') !== -1 &&
      js.indexOf('logo: "home"') !== -1 && js.indexOf('gox: "home"') !== -1 && js.indexOf('window.跳转("首页")') !== -1 && js.indexOf("跳转.js") !== -1, js);
}

/* ---------- ② 迁移的计划与执行（临时项目） ---------- */
function 迁移() {
  const root = path.join(WORK, "迁移项目");
  写(root, "index.html", "<!DOCTYPE html><html><body>canvas</body></html>");
  写(root, "原型/组件/公共/路由.js", [
    "window.路由 = {",
    '  "home": { 到: "../原型/首页.html", 文字: "首页" },',
    '  "detail": { 到: "../原型/详情.html?scene=done", 文字: "详情" },',
    '  "dead": { 到: "../原型/没有的页.html", 文字: "死路由" },',
    "};",
  ].join("\n"));
  写(root, "原型/首页.html", [
    "<!DOCTYPE html>",
    "<body>",
    '<button data-go="detail">详情</button>',
    '<button data-go="dead">死路由</button>',
    '<button data-go="home">自己</button>',
    '<script src="组件/公共/路由.js"></script>',
    '<script src="组件/公共/基础.js"></script>',
    "</body>",
    "</html>",
  ].join("\n"));
  写(root, "原型/详情.html", '<!DOCTYPE html>\n<body>\n<button data-go="home">返回</button>\n<script src="组件/公共/基础.js"></script>\n</body>\n</html>\n');
  写(root, "原型/组件/公共/菜单.js", 'window.外壳 = { menu: [{ icon: "home", title: "首页", go: "home" }] };\n');
  写(root, "页面改动.js", 补丁.日志文本({ 改动: [
    { 编号: 1, 文件: "原型/首页.html", 标识: "data-note:a", 标签: "button", 行: 3, 字段: "属性:data-go", 原值: "home", 新值: "detail", 时间: "2026-12-17 10:00", 次数: 1, 状态: "生效" },
    { 编号: 2, 文件: "原型/首页.html", 标识: "data-note:b", 标签: "button", 行: 3, 字段: "属性:title", 原值: "a", 新值: "b", 时间: "2026-12-17 10:00", 次数: 1, 状态: "生效" },
  ] }));

  const plan = mig.跳转迁移计划(root);
  check("迁移计划：列出会改的页面、组件脚本、改动日志、新建的 跳转.js、要删的 路由.js",
    ["原型/首页.html", "原型/详情.html", "原型/组件/公共/菜单.js", "页面改动.js", "原型/组件/公共/跳转.js", "原型/组件/公共/路由.js"].every((f) => plan.改了.indexOf(f) !== -1) && plan.改了.length === 6,
    JSON.stringify(plan.改了));
  check("迁移计划：「到」不是 HTML 页面的路由记进跳过", plan.跳过.length === 0 || plan.跳过.every((s) => /不是 HTML 页面/.test(s.原因)), JSON.stringify(plan.跳过));
  const r = mig.执行跳转迁移(root);
  const 首页 = 读(root, "原型/首页.html").split("\n");
  check("迁移执行：data-go 换成页名（带 ?scene= 的补 data-params）、动作名在表里而目标页不存在的也按文件名换、脚本换成 跳转.js",
    r.改了.length === 6 && 首页[2] === '<button data-go="详情" data-params="scene=done">详情</button>' && 首页[3] === '<button data-go="没有的页">死路由</button>' &&
      首页[4] === '<button data-go="首页">自己</button>' && 首页[5] === '<script src="组件/公共/跳转.js"></script>',
    JSON.stringify(r) + 首页.slice(2, 6).join(" / "));
  const 详情 = 读(root, "原型/详情.html");
  check("迁移执行：没有引入路由脚本的页面补上 跳转.js（基础.js 之前）", 详情.indexOf('<script src="组件/公共/跳转.js"></script>\n<script src="组件/公共/基础.js"></script>') !== -1, 详情);
  check("迁移执行：菜单.js 的 go、页面改动.js 里 data-go 的原值 / 新值跟着换，别的条目不动",
    读(root, "原型/组件/公共/菜单.js").indexOf('go: "首页"') !== -1 &&
      读(root, "页面改动.js").indexOf('"新值":"详情"') !== -1 && 读(root, "页面改动.js").indexOf('"原值":"首页"') !== -1 &&
      读(root, "页面改动.js").indexOf('"新值":"b"') !== -1, 读(root, "页面改动.js"));
  check("迁移执行：跳转.js 是模板那一份；路由.js 删掉了", 读(root, "原型/组件/公共/跳转.js") === 读(path.resolve(__dirname, "../assets/template"), "原型/组件/公共/跳转.js") &&
    读(root, "原型/组件/公共/路由.js") === null, "");
  const again = mig.跳转迁移计划(root);
  check("迁移幂等：迁完再算计划，没有要改的文件", again.改了.length === 0 && again.跳过.length === 0, JSON.stringify(again));

  /* 还有转不成 HTML 的 .page.js：路由表留着（声明页仍靠它），其余照常 */
  const 混合 = path.join(WORK, "混合项目");
  写(混合, "index.html", "<!DOCTYPE html><html><body>canvas</body></html>");
  写(混合, "原型/组件/公共/路由.js", 'window.路由 = { "home": { 到: "../原型/首页.html", 文字: "首页" } };\n');
  写(混合, "原型/首页.html", '<!DOCTYPE html>\n<body>\n<button data-go="home">x</button>\n</body>\n</html>\n');
  写(混合, "原型/老页.page.js", "window.画布页面 = { 名称: '老页', 尺寸: '1440x900', 根: { 组件: '不存在组件' } };\n");
  const r2 = mig.执行跳转迁移(混合);
  check("迁移：项目里还有 .page.js 时路由表留着，页面和跳转脚本照常换", r2.改了.indexOf("原型/组件/公共/路由.js") === -1 && 读(混合, "原型/组件/公共/路由.js") !== null &&
    读(混合, "原型/首页.html").indexOf('data-go="首页"') !== -1 && 读(混合, "原型/组件/公共/跳转.js") !== null, JSON.stringify(r2));
  check("迁移幂等（混合项目）：再算计划没有要改的", mig.跳转迁移计划(混合).改了.length === 0, JSON.stringify(mig.跳转迁移计划(混合)));

  /* 认不出的不动：路由表解析不出 → 整个跳过；没有路由表也没有页面引用它 → 没事可做 */
  const 坏 = path.join(WORK, "坏路由表");
  写(坏, "index.html", "<!DOCTYPE html><html><body>canvas</body></html>");
  写(坏, "原型/组件/公共/路由.js", "var 路由 = 别的东西;\n");
  写(坏, "原型/首页.html", '<!DOCTYPE html>\n<body>\n<button data-go="home">x</button>\n</body>\n</html>\n');
  const r3 = mig.执行跳转迁移(坏);
  check("迁移：路由表解析不出时整个迁移跳过、一个文件不动，原因写进跳过",
    r3.改了.length === 0 && r3.跳过.length === 1 && r3.跳过[0].文件 === "原型/组件/公共/路由.js" && /解析不出/.test(r3.跳过[0].原因) &&
      读(坏, "原型/首页.html").indexOf('data-go="home"') !== -1 && 读(坏, "原型/组件/公共/跳转.js") === null, JSON.stringify(r3));
  const 新 = path.join(WORK, "新项目");
  写(新, "index.html", "<!DOCTYPE html><html><body>canvas</body></html>");
  写(新, "原型/首页.html", '<!DOCTYPE html>\n<body>\n<button data-go="详情">x</button>\n</body>\n</html>\n');
  写(新, "原型/组件/公共/跳转.js", 读(path.resolve(__dirname, "../assets/template"), "原型/组件/公共/跳转.js"));
  check("迁移：没有路由表（已是新写法的项目）→ 没事可做", mig.跳转迁移计划(新).改了.length === 0 && mig.跳转迁移计划(新).跳过.length === 0, "");
}

/* ---------- ③ 图文一致体检 ---------- */
function 清单(页面们) {
  return "window.画布清单 = {\n  流程框: [{ 名称: '主流程', 页面: [\n" + 页面们.map((l) => "    " + l + ",").join("\n") + "\n  ] }],\n};\n";
}
function 页(跳转们, extra) {
  return "<!DOCTYPE html>\n<html data-page-size=\"1440x900\">\n<body>\n" + (extra || "") + (跳转们 || []).map((j) => "  " + j + "\n").join("") +
    '  <script src="组件/公共/跳转.js"></script>\n  <script src="组件/公共/基础.js"></script>\n</body>\n</html>\n';
}
function 建体检项目(名字, 页面们, 文件们, 保留路由) {
  const root = path.join(WORK, 名字);
  写(root, "index.html", "<!DOCTYPE html><html><body>canvas</body></html>");
  写(root, "原型/组件/公共/跳转.js", 保留路由 ? null : 读(path.resolve(__dirname, "../assets/template"), "原型/组件/公共/跳转.js"));
  if (保留路由) 写(root, "原型/组件/公共/路由.js", 'window.路由 = { "home": { 到: "../原型/A.html", 文字: "A" } };\n');
  if (页面们) 写(root, "页面清单.js", 清单(页面们));
  Object.keys(文件们 || {}).forEach((rel) => 写(root, rel, 文件们[rel]));
  return root;
}
function 体检() {
  const 规则 = (r) => r.问题.map((p) => p.规则 + "@" + p.文件 + (p.行 ? ":" + p.行 : "")).join(" | ");
  const 模板 = flow.检查(path.resolve(__dirname, "../assets/template"));
  check("体检：模板项目图文一致（两条规则 0 条问题）", 模板.按页名 === true && 模板.问题.length === 0, JSON.stringify(模板.问题));

  const 好 = 建体检项目("一致", [
    "{ 文件: '原型/A.html', 名称: '甲', 箭头: '去乙', 分支: { 到: '丁', 文字: '自动去丁', 自动: true } }",
    "{ 文件: '原型/B.html', 名称: '乙', 分支: [{ 到: '丙（完成）', 文字: '去完成态' }, { 到: '甲', 文字: '返回' }] }",
    "{ 文件: '原型/C.html?scene=done', 名称: '丙（完成）', 叠放: 1, 分支: { 到: '丙', 文字: '回底页' } }",
    "{ 文件: '原型/C.html', 名称: '丙', 箭头: '去丁', 分支: { 到: '乙', 文字: '看乙' } }",
    "{ 文件: '原型/D.html', 名称: '丁' }",
  ], {
    "原型/A.html": 页(['<button data-go="B">去乙</button>']),
    "原型/B.html": 页(['<button data-go="C" data-params="scene=done">去完成态</button>', '<button data-go="A" data-note="back">返回</button>']),
    "原型/C.html": "<!DOCTYPE html>\n<html data-page-size=\"1440x900\">\n<body>\n<x-dialog data-state=\"done\" id=\"d\">\n  <button data-go=\"C\">回底页</button>\n</x-dialog>\n" +
      '<script type="application/json" id="成员数据">{ "rows": [ { "action": "<button data-go=\\"B\\">看乙</button>" } ] }</script>\n' +
      '  <script>window.跳转("D", "x=1");</script>\n  <script src="组件/公共/跳转.js"></script>\n  <script src="组件/公共/基础.js"></script>\n</body>\n</html>\n',
  });
  const r好 = flow.检查(好);
  check("体检：线和跳转一对一对得上 → 没有问题（分支按卡片名称指到状态卡、状态卡引出的线、数据块里的跳转、脚本里的 跳转() 都算）",
    r好.问题.length === 0, JSON.stringify(r好.问题));

  const 少跳转 = 建体检项目("少跳转", [
    "{ 文件: '原型/A.html', 名称: '甲', 箭头: '去乙' }",
    "{ 文件: '原型/B.html', 名称: '乙' }",
  ], { "原型/A.html": 页([]), "原型/B.html": 页([]) });
  const r1 = flow.检查(少跳转).问题;
  check("体检①：图上有线、页面上没有跳转 → 警告 flow.arrow-without-jump，落在出发页的文件上，信息里给出怎么改",
    r1.length === 1 && r1[0].规则 === "flow.arrow-without-jump" && r1[0].级别 === "警告" && r1[0].类别 === "图文一致" && r1[0].文件 === "原型/A.html" && r1[0].行 === null &&
      r1[0].信息.indexOf("去乙") !== -1 && r1[0].信息.indexOf('data-go="B"') !== -1 && r1[0].信息.indexOf("自动: true") !== -1, JSON.stringify(r1));
  const 少线 = 建体检项目("少线", [
    "{ 文件: '原型/A.html', 名称: '甲' }",
    "{ 文件: '原型/B.html', 名称: '乙' }",
  ], { "原型/A.html": 页(['<button class="btn" data-go="乙">去乙</button>']), "原型/B.html": 页([]) });
  const r2 = flow.检查(少线).问题;
  check("体检②：页面上有跳转、图上没有线 → 警告 flow.jump-without-arrow，行指到那个 data-go；按卡片名称写的目标也认",
    r2.length === 1 && r2[0].规则 === "flow.jump-without-arrow" && r2[0].级别 === "警告" && r2[0].文件 === "原型/A.html" && r2[0].行 === 4 &&
      r2[0].信息.indexOf('分支: { 到: "B"') !== -1, JSON.stringify(r2));
  const 自动 = 建体检项目("自动", [
    "{ 文件: '原型/A.html', 名称: '甲', 箭头: '系统自动', 自动: true, 分支: { 到: '乙', 文字: '也是自动', 自动: true } }",
    "{ 文件: '原型/B.html', 名称: '乙' }",
  ], { "原型/A.html": 页([]), "原型/B.html": 页([]) });
  const r3 = flow.检查(自动);
  check("体检：标了 自动: true 的箭头和分支不要求页面上有出处", r3.问题.length === 0, JSON.stringify(r3.问题));
  const 坏目标 = 建体检项目("坏目标", [
    "{ 文件: '原型/A.html', 名称: '甲', 分支: { 到: '不存在的卡', 文字: 'x' }, 锚: '也没有' }",
    "{ 文件: '原型/B.html', 名称: '乙' }",
  ], { "原型/A.html": 页([]), "原型/B.html": 页([]) });
  const r4 = flow.检查(坏目标).问题.filter((p) => p.规则 === "flow.branch-target");
  check("体检：分支 / 锚 的目标解析不到 → 警告 flow.branch-target，落在 页面清单.js", r4.length === 2 && r4.every((p) => p.级别 === "警告" && p.文件 === "页面清单.js"), JSON.stringify(r4));

  const 目标 = 建体检项目("目标", [
    "{ 文件: '原型/A.html', 名称: '甲', 箭头: '去乙' }",
    "{ 文件: '原型/B.html', 名称: '乙' }",
  ], {
    "原型/A.html": "<!DOCTYPE html>\n<html data-page-size=\"1440x900\">\n<body>\n" +
      '<button data-go="没有的页">x</button>\n<button data-go="清单外">x</button>\n<button data-go="B">x</button>\n' +
      '<x-shell menu=\'[{ "title": "没的", "go": "也没的" }]\'>\n' +
      '<script type="application/json" id="选项卡">[{ "title": "全部" }, { "title": "乙", "go": "B" }, { "title": "坏", "go": "坏页" }]</script>\n' +
      '<x-tabs src="#选项卡"></x-tabs>\n</x-shell>\n<script src="组件/公共/基础.js"></script>\n</body>\n</html>\n',
    "原型/清单外.html": 页([]),
  });
  const r5 = flow.检查(目标).问题;
  const dataGo = r5.filter((p) => p.规则 === "page.data-go");
  check("体检：data-go 的目标不存在是错误（指到那一行）、在清单外是警告；导航（menu 参数、x-tabs 数据里的 go）的目标也查，但不要求画成线",
    dataGo.length === 4 && dataGo.some((p) => p.级别 === "错误" && p.行 === 4 && p.信息.indexOf("没有的页") !== -1) &&
      dataGo.some((p) => p.级别 === "警告" && p.行 === 5 && p.信息.indexOf("之外") !== -1) &&
      dataGo.some((p) => p.级别 === "错误" && p.行 === null && p.信息.indexOf("也没的") !== -1) &&
      dataGo.some((p) => p.级别 === "错误" && p.行 === null && p.信息.indexOf("坏页") !== -1) &&
      dataGo.every((p) => p.类别 === "死链与死路由") && !r5.some((p) => p.规则 === "flow.jump-without-arrow"),
    JSON.stringify(r5));
  check("体检：页面用了 data-go 却没引入 跳转.js → 错误 page.go-script", r5.some((p) => p.规则 === "page.go-script" && p.级别 === "错误" && p.文件 === "原型/A.html"),
    JSON.stringify(r5.filter((p) => p.规则 === "page.go-script")));
  const r跳线 = flow.检查(建体检项目("有线没脚本", ["{ 文件: '原型/A.html', 名称: '甲', 箭头: 'x' }", "{ 文件: '原型/B.html', 名称: '乙' }"], {
    "原型/A.html": "<!DOCTYPE html>\n<html data-page-size=\"1440x900\">\n<body>\n<button data-go=\"B\">x</button>\n</body>\n</html>\n",
    "原型/B.html": 页([]),
  })).问题;
  check("体检：跳转有线、只是没引入跳转脚本 → 只报 page.go-script 一条", r跳线.length === 1 && r跳线[0].规则 === "page.go-script", JSON.stringify(r跳线));

  const 菜单 = 建体检项目("菜单", [
    "{ 文件: '原型/A.html', 名称: '甲' }",
    "{ 文件: '原型/B.html', 名称: '乙' }",
  ], {
    "原型/A.html": 页([]), "原型/B.html": 页([]), "原型/清单外.html": 页([]),
    "原型/组件/公共/菜单.js": '/* 外壳菜单：每一项 { icon, title, go }，如 { icon: "home", title: "甲", go: "注释里的示例" } */\n' +
      'window.外壳 = {\n  title: "x",\n  menu: [\n    { icon: "home", title: "甲", go: "A" },\n' +
      '    { icon: "user", title: "没的", go: "没有的页" },\n    { "title": "清单外", "go": "清单外" },\n  ],\n};\n',
  });
  const r菜 = flow.检查(菜单).问题;
  check("体检：外壳菜单（组件/公共/菜单.js）里的 go 目标也查——不存在是错误（行号指到那一行）、清单外是警告、合法的不报；菜单跳转不要求画成线",
    r菜.length === 2 && r菜.every((p) => p.规则 === "page.data-go" && p.文件 === "原型/组件/公共/菜单.js" && p.信息.indexOf("外壳菜单的 go") !== -1) &&
      r菜.some((p) => p.级别 === "错误" && p.行 === 6 && p.信息.indexOf("没有的页") !== -1) &&
      r菜.some((p) => p.级别 === "警告" && p.行 === 7 && p.信息.indexOf("清单外") !== -1), JSON.stringify(r菜));

  const 状态 = 建体检项目("状态", [
    "{ 文件: '原型/A.html', 名称: '甲', 箭头: '提交' }",
    "{ 文件: '原型/B.html', 名称: '乙', 分支: { 到: '乙（完成）', 文字: '自动', 自动: true } }",
    "{ 文件: '原型/B.html?scene=done', 名称: '乙（完成）', 叠放: 1, 分支: { 到: '甲', 文字: '返回' } }",
  ], {
    "原型/A.html": 页(['<button data-go="B" data-params="scene=done">提交</button>']),
    "原型/B.html": "<!DOCTYPE html>\n<html data-page-size=\"1440x900\">\n<body>\n<button data-go=\"甲\">返回</button>\n" +
      "<x-dialog data-state=\"done\"><button data-go=\"A\">完成态里返回</button></x-dialog>\n" +
      '<script src="组件/公共/跳转.js"></script>\n<script src="组件/公共/基础.js"></script>\n</body>\n</html>\n',
  });
  const r6 = flow.检查(状态).问题;
  check("体检：跳转指到状态、线只指到底页（或反过来）→ 提示 flow.state-mismatch，不算警告；状态浮层里的跳转有线从状态卡出发就对",
    r6.length === 1 && r6[0].规则 === "flow.state-mismatch" && r6[0].级别 === "提示" && r6[0].文件 === "原型/A.html" && r6[0].行 === 4 &&
      r6[0].信息.indexOf("状态 done") !== -1, JSON.stringify(r6));
  const 浮层 = 建体检项目("浮层", [
    "{ 文件: '原型/A.html', 名称: '甲', 分支: { 到: '乙', 文字: '返回' } }",
    "{ 文件: '原型/A.html?scene=done', 名称: '甲（完成）', 叠放: 1 }",
    "{ 文件: '原型/B.html', 名称: '乙' }",
  ], {
    "原型/A.html": "<!DOCTYPE html>\n<html data-page-size=\"1440x900\">\n<body>\n<x-dialog data-state=\"done\"><button data-go=\"B\">完成态里返回</button></x-dialog>\n" +
      '<script src="组件/公共/跳转.js"></script>\n<script src="组件/公共/基础.js"></script>\n</body>\n</html>\n',
    "原型/B.html": 页([]),
  });
  const r7 = flow.检查(浮层).问题;
  check("体检：跳转在状态浮层里、线却从底页出发 → 提示（把出发卡改成状态卡）", r7.length === 1 && r7[0].规则 === "flow.state-mismatch" && r7[0].信息.indexOf("从底页") !== -1, JSON.stringify(r7));

  const 老项目 = 建体检项目("老项目", ["{ 文件: '原型/A.html', 名称: '甲', 箭头: 'x' }", "{ 文件: '原型/B.html', 名称: '乙' }"], {
    "原型/A.html": "<!DOCTYPE html>\n<html data-page-size=\"1440x900\">\n<body>\n<button data-go=\"home\">x</button>\n<script src=\"组件/公共/路由.js\"></script>\n</body>\n</html>\n",
    "原型/B.html": 页([]),
  }, true);
  const r老 = flow.检查(老项目);
  check("体检：还在用路由表的项目（有 路由.js、没有 跳转.js）这里不查，交给旧体检", r老.按页名 === false && r老.问题.length === 0, JSON.stringify(r老));
  const 无清单 = 建体检项目("无清单", null, {});
  check("体检：页面清单.js 读不出来 → 一条警告，不崩", 无清单 && flow.检查(无清单).问题.length === 1 && flow.检查(无清单).问题[0].规则 === "flow.manifest", JSON.stringify(flow.检查(无清单)));
}

function main() {
  fs.mkdirSync(WORK, { recursive: true });
  纯函数();
  迁移();
  体检();
  const failed = results.filter((r) => !r.ok);
  console.log("\n合计 " + results.length + " 条，通过 " + (results.length - failed.length) + "，失败 " + failed.length);
  process.exit(failed.length ? 1 : 0);
}
try { main(); } catch (err) { console.error(err); process.exit(1); }
