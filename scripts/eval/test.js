/* 评测脚本自己的验收：打分（lib/score.js）和会话记录（lib/transcript.js）里的判断。
   尺子自己不准，后面的比较就都没意义——这里用最小的手造数据把每条判断钉住：
   ① 从构建产物读流程模型：框内按画布编号排序（不是纵坐标）、标注挂在哪页、连线两端是哪两页（编号在不同框里会重复）；
      版本 2 的产物（纯数据）和以前的（outerHTML）读出来一样；
   ② 页面文字：.page.js 取字符串（注释不算），HTML 取正文和属性（style、script 不算，实体要还原），带 ?scene= 的文件路径照常读；
      图标名另从源码里取（E4 实测：在整页文字里搜 'data-icon': 'x' 永远搜不到）；
   ③ 会话记录的一行 → 模型调用 / 工具调用 / token，只数对话主轮，需求原文去掉运行环境塞的 <system-reminder>。
   用法：node scripts/eval/test.js   全部通过退出码 0，任一失败退出码 1 */
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const score = require("./lib/score.js");
const transcript = require("./lib/transcript.js");

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok });
  console.log((ok ? "通过 " : "失败 ") + name + (detail !== undefined && !ok ? "  （实际：" + JSON.stringify(detail) + "）" : ""));
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/* ---------- ① 流程模型 ---------- */

/* 照 E1 基线的真实布局造：采购申请列表被「驳回」指回去，垂直居中，纵坐标排在新建采购申请后面 */
const frame = (name, left, top, width, height) =>
  '<div class="group-frame" style="left: ' + left + 'px; top: ' + top + 'px; width: ' + width + 'px; height: ' + height + 'px;">' +
  '<div class="group-frame-title">' + name + '</div></div>';
const page = (num, label, src, x, y, w, h) => ({ num, label, src, x, y, w, h });
const BUILT = {
  cards: [
    page("1-1", "申请进度-手机", "原型/申请进度-手机.page.js?canvas=1", 100, 40, 390, 844),
    page("1-1", "采购申请列表", "原型/采购申请列表.page.js?canvas=1", 100, 2514, 1440, 900),
    Object.assign(page("1-1-b", "采购申请列表 · 交互标注", "标注/采购申请列表-标注.html?canvas=1", 100, 3614, 1440, 290), { annot: true }),
    page("1-2.1", "新建采购申请", "原型/新建采购申请.page.js?scene=success", 1900, 1944, 1440, 900),
    page("1-2.2", "审批", "原型/审批.page.js?canvas=1", 1900, 3084, 1440, 900),
    page("1-3", "审批通过", "原型/审批通过.page.js?canvas=1", 3700, 3084, 1440, 900),
  ],
  frames: [
    { html: frame("移动端", -20, -380, 630, 1504) },
    { html: frame("采购申请流程", -20, 1524, 5280, 2700) },
  ],
  arrows: [
    { html: '<div class="arrow" style="left: 1546px; top: 2406px; width: 360px; height: 560px;"></div>' },
    { html: '<div class="arrow" style="left: 2620px; top: 2890px; width: 40px; height: 190px;"></div>' },
    { html: '<div class="arrow" style="left: 3346px; top: 3496px; width: 350px; height: 40px;"></div>' },
    { html: '<div class="arrow" style="left: 1549px; top: 3044px; width: 360px; height: 500px;"></div>' },
  ],
  links: [
    { from: "1-1", to: "1-2.1", text: "点击「新建申请」", main: true },
    { from: "1-2.1", to: "1-2.2", text: "提交", main: true },
    { from: "1-2.2", to: "1-3", text: "通过", main: true },
    { from: "1-2.2", to: "1-1", text: "驳回", main: false },
  ],
};
/* 同一份布局写成版本 2 的产物（2.4 起：流程框、箭头是纯数据，不再是 outerHTML）——读出来的流程模型要一模一样 */
const BUILT2 = {
  版本: 2,
  cards: BUILT.cards,
  frames: [
    { left: -20, top: -380, width: 630, height: 1504, title: "移动端", cardIdx: [0, 1] },
    { left: -20, top: 1524, width: 5280, height: 2700, title: "采购申请流程", cardIdx: [1, 6] },
  ],
  arrows: [
    { left: 1546, top: 2406, w: 360, h: 560, arrow: {} },
    { left: 2620, top: 2890, w: 40, h: 190, arrow: {} },
    { left: 3346, top: 3496, w: 350, h: 40, arrow: {} },
    { left: 1549, top: 3044, w: 360, h: 500, arrow: {} },
  ],
  links: BUILT.links,
};

function testModel() {
  const m = score.modelOf(BUILT);
  check("版本 2 的产物（流程框、箭头是纯数据，2.4 起）读出的流程模型，和以前存 outerHTML 的产物一模一样", eq(score.modelOf(BUILT2), m));
  check("流程框按从上到下、从左到右排", eq(m.流程框.map((f) => f.名称), ["移动端", "采购申请流程"]), m.流程框.map((f) => f.名称));
  const main = m.流程框.find((f) => f.名称 === "采购申请流程");
  check("框内页面按画布编号排（= 清单顺序），不按纵坐标",
    eq(main.页面.map((p) => p.名称), ["采购申请列表", "新建采购申请", "审批", "审批通过"]), main.页面.map((p) => p.名称));
  check("手机页归到「移动端」框", m.流程框.find((f) => f.名称 === "移动端").页面.length === 1);
  const list = m.页面.find((p) => p.名称 === "采购申请列表");
  check("标注卡挂到同一列、紧贴其下的页面卡上（文件路径去掉 canvas 参数）",
    list.标注文件 === "标注/采购申请列表-标注.html", list.标注文件);
  check("没挂标注的页面标注文件为空", m.页面.find((p) => p.名称 === "申请进度-手机").标注文件 === "");
  check("状态页的文件路径保留 ?scene=", m.页面.find((p) => p.名称 === "新建采购申请").文件 === "原型/新建采购申请.page.js?scene=success");
  const line = (l) => l.从 + " → " + l.到 + "「" + l.文字 + "」" + (l.分支 ? "（分支）" : "");
  check("连线的两端按名字解析；编号在两个框里都是 1-1 时取同一个框里的那对",
    eq(m.连线.map(line), [
      "采购申请列表 → 新建采购申请「点击「新建申请」」",
      "新建采购申请 → 审批「提交」",
      "审批 → 审批通过「通过」",
      "审批 → 采购申请列表「驳回」（分支）",
    ]), m.连线.map(line));
}

/* ---------- ② 页面文字 ---------- */

function testPageText() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "canvas-eval-test-"));
  const put = (rel, lines) => fs.writeFileSync(score.under(root, rel), lines.join("\n"));
  put("a.page.js", [
    "/* 块注释独有 */",
    "window.画布页面 = {",
    "  根: { 文本: '采购申请', 属性: { \"data-icon\": 'plus', placeholder: \"它说\\\"好\\\"\" },",
    "    子级: [{ 文本: `模板串 ${x}` }, { 文本: 'http://x/y' }] },",
    "}; // 行注释独有",
    "",
  ]);
  put("b.html", [
    "<!DOCTYPE html><html><head><style>.x::after{content:\"样式独有\"}</style></head><body>",
    "<button data-go=\"request.new\" title=\"查看 &lt;详情&gt;\">新建&nbsp;申请</button><i data-icon=\"search\"></i>",
    "<script>var s = \"脚本独有\";</script></body></html>",
    "",
  ]);
  const a = score.pageText(root, "a.page.js");
  check(".page.js：字符串里的文字和属性值都算（单引号、双引号里的转义引号、模板串、地址）",
    ["采购申请", "plus", '它说"好"', "模板串 ${x}", "http://x/y"].every((s) => a.indexOf(s) !== -1), a);
  check(".page.js：注释里的字不算", a.indexOf("注释独有") === -1, a);
  const b = score.pageText(root, "b.html?scene=done");
  check("HTML：正文和属性值都算，实体还原成 < > 空格，带 ?scene= 也读得到同一个文件",
    ["request.new", "查看 <详情>", "新建 申请"].every((s) => b.indexOf(s) !== -1), b);
  check("HTML：style 和 script 里的字不算", b.indexOf("样式独有") === -1 && b.indexOf("脚本独有") === -1, b);
  check("图标名从源码里取：.page.js 认 属性: { 'data-icon': '名称' }，HTML 认 data-icon=\"名称\"（整页文字里键和值是拆开的，搜不出来）",
    eq(score.pageIcons(root, "a.page.js"), ["plus"]) && eq(score.pageIcons(root, "b.html"), ["search"]),
    [score.pageIcons(root, "a.page.js"), score.pageIcons(root, "b.html")]);
  check("文件不存在时返回 null，不抛错", score.pageText(root, "没有.page.js") === null);
  check("状态页复用页面文件：用例里写 .page.js、成品是 .html（或反过来）算同一页；参数不同、页名不同不算",
    score.同一页文件("原型/a.html?scene=success", "原型/a.page.js?scene=success") && score.同一页文件("原型/a.page.js", "原型/a.html") &&
      !score.同一页文件("原型/a.html?scene=success", "原型/a.html?scene=draft") && !score.同一页文件("原型/a.html", "原型/b.html"));
  let threw = "";
  try { score.checkProjectRoot(root); } catch (err) { threw = err.message; }
  check("checkProjectRoot：缺 index.html、页面清单.js 的目录不认", threw.indexOf("不是画布项目根") !== -1, threw);
  put("index.html", ["<!DOCTYPE html><html></html>"]);
  put("页面清单.js", ["window.画布清单 = { 流程框: [] };"]);
  check("checkProjectRoot：两个文件都在就认，返回绝对路径", score.checkProjectRoot(root) === path.resolve(root));
  threw = "";
  try { score.checkProjectRoot("out/../.."); } catch (err) { threw = err.message; }
  check("checkProjectRoot：带 .. 的不认", threw.indexOf("不能带 ..") !== -1, threw);
  fs.rmSync(root, { recursive: true, force: true });
}

/* ---------- ③ 会话记录 ---------- */

const call = (turn, source, tools, usage) => transcript.slim({
  startedAt: "2026-01-01T00:00:0" + turn.slice(-1) + "Z", turnId: turn, querySource: source,
  request: { messages: [{ role: "user", content: [{ type: "text", text: "<system-reminder>git 状态</system-reminder>" }, { type: "text", text: "做个采购申请的原型" }] }] },
  response: { toolCalls: tools, usage },
});
const tool = (toolName, command) => ({ toolName, args: { command } });
const usage = (i, c, w, o) => ({ inputTokens: i, cacheReadTokens: c, cacheWriteTokens: w, outputTokens: o });

function testTranscript() {
  const c = call("turn_1", "main_turn", [tool("Bash", "cat 页面清单.js"), tool("Write", "")], usage(100, 60, 5, 7));
  check("一行记录：工具名和命令取出来", eq(c.tools.map((t) => t.名 + ":" + t.命令), ["Bash:cat 页面清单.js", "Write:"]));
  check("一行记录：token 四项对上字段", eq(c.usage, { 输入: 100, 缓存读: 60, 缓存写: 5, 输出: 7 }), c.usage);
  check("需求原文：去掉运行环境塞的 <system-reminder>，只留用户说的话",
    transcript.promptOf(c.firstMessage) === "做个采购申请的原型", transcript.promptOf(c.firstMessage));
  const calls = [
    call("turn_1", "main_turn", [], usage(1, 0, 0, 1)),
    call("turn_1", "sub_agent", [tool("Read", "")], usage(1000, 0, 0, 1000)),
    call("turn_2", "main_turn", [tool("Read", "")], usage(500, 0, 0, 500)),
  ];
  check("只数对话主轮（sub_agent 这类不算），可按轮限定",
    eq(transcript.pick(calls, { 轮: "turn_1" }).map((x) => x.turn), ["turn_1"]) && transcript.pick(calls, {}).length === 2);
}

testModel();
testPageText();
testTranscript();

const failed = results.filter((r) => !r.ok);
console.log("\n评测脚本自检：" + results.length + " 条，失败 " + failed.length);
process.exit(failed.length ? 1 : 0);
