/* 评测脚本自己的验收：打分（lib/score.js）和会话记录（lib/transcript.js）里的判断。
   尺子自己不准，后面的比较就都没意义——这里用最小的手造数据把每条判断钉住：
   ① 从构建产物读流程模型：框内按画布编号排序（不是纵坐标）、标注挂在哪页、连线两端是哪两页（编号在不同框里会重复）；
      版本 2 的产物（纯数据）和以前的（outerHTML）读出来一样；
   ② 页面文字：.page.js 取字符串（注释不算），HTML 取正文和属性（style、script 不算，实体要还原），带 ?scene= 的文件路径照常读；
      图标名另从源码里取（E4 实测：在整页文字里搜 'data-icon': 'x' 永远搜不到）；
   ③ 会话记录的一行 → 模型调用 / 工具调用 / token，只数对话主轮，需求原文去掉运行环境塞的 <system-reminder>；
      「读笔记的命令」只数命令行里调 prototype-cli notes 的（带引号、省扩展名也算；别的命令不算），文本截前 200 个字符；
   ④ 笔记夹具（scripts/eval/fixtures/）：夹具笔记的头部能被 模板里的 笔记库.js 认出来（没有「状态」这样的旧键）；
      「笔记不变」按注入时的哈希表比——一个字节没动算过，改一个字节 / 多一个 / 少一个各自报出来，
      笔记清单.js（生成文件）和非 .md 的散文件不在范围；「笔记在清单」从 笔记清单.js 的数据里查——
      条目缺失、条目带 状态 字段各自报出来（清单按数据读，不执行）。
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
/* 同一份布局写成版本 2 的产物（2.3 起：流程框、箭头是纯数据，不再是 outerHTML）——读出来的流程模型要一模一样 */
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
  check("版本 2 的产物（流程框、箭头是纯数据，2.3 起）读出的流程模型，和以前存 outerHTML 的产物一模一样", eq(score.modelOf(BUILT2), m));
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
  /* 「读笔记的命令」的口径：只数命令行里调 prototype-cli notes 的，只列出不判分 */
  const shell = (命令) => ({ tools: [{ 名: "Bash", 命令 }] });
  const noteCalls = [
    shell("node scripts/prototype-cli.js notes D:/proj --page 审批"),
    shell('node "D:\\xmgl\\canvas-prototype\\scripts\\prototype-cli.js" notes D:\\proj'),
    shell("prototype-cli notes ."),
    shell("node scripts/prototype-cli.js verify D:/proj"),
    shell("cat 笔记/审批/三级审批.md"),
    shell("node scripts/prototype-cli.js notesette x"),
  ];
  const got = transcript.readNoteCommands(noteCalls);
  check("读笔记的命令：prototype-cli notes 算一条（带引号的路径、省扩展名也算）；verify、cat 笔记、notesette 都不算",
    got.length === 3 && got[0] === "node scripts/prototype-cli.js notes D:/proj --page 审批", got);
  const long = "node scripts/prototype-cli.js notes . " + "很长的参数".repeat(60);
  check("读笔记的命令：命令文本截前 200 个字符",
    transcript.readNoteCommands([shell(long)])[0].length === 200, transcript.readNoteCommands([shell(long)])[0].length);
  check("读笔记的命令：没有就没有（次数 0）", transcript.readNoteCommands([{ tools: [{ 名: "Bash", 命令: "ls" }] }]).length === 0);
}

/* ---------- ④ 笔记夹具 ---------- */

/* 夹具（fixtures/ 下的目录）里的每篇笔记：模板里的 笔记库.js 要认得出头部——没有「状态」这样的旧键
   （笔记是评审标注，不是任务）、必填键齐全、组件标识在约定写法里。夹具目录随便加，这里全部扫 */
function testFixtureNotes() {
  const 笔记库 = require("../../assets/template/资源/笔记库.js");
  const fixtures = path.join(__dirname, "fixtures");
  let 篇数 = 0;
  for (const 夹具名 of fs.readdirSync(fixtures)) {
    const base = path.join(fixtures, 夹具名);
    if (!fs.statSync(base).isDirectory()) continue;
    const walk = (d) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const abs = path.join(d, e.name);
        if (e.isDirectory()) walk(abs);
        else if (e.isFile() && /\.md$/i.test(e.name)) {
          篇数 += 1;
          const p = 笔记库.parseNote(fs.readFileSync(abs, "utf8"));
          check("夹具 " + 夹具名 + "/" + path.relative(base, abs) + "：笔记库.js 认得出头部（无错误、无警告）",
            !p.错误 && (!p.警告 || !p.警告.length), { 错误: p.错误 || "", 警告: p.警告 });
          check("夹具 " + 夹具名 + "/" + path.relative(base, abs) + "：头部有 页面 和 组件，没有「状态」键",
            !!(p.头部 && p.头部.页面 && p.头部.组件) && !("状态" in (p.头部 || {})), p.头部);
        }
      }
    };
    walk(base);
  }
  check("夹具里有笔记可测（评审笔记 夹具 3 篇）", 篇数 >= 3, 篇数);
}

/* 「笔记不变」：注入时的哈希表对项目现状逐字节比。范围：笔记/ 下的 .md + _附件/ 下的文件；
   笔记清单.js 是生成文件不在范围，非 .md 的散文件也不在 */
function testNoteHashes() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "canvas-eval-test-"));
  const put = (rel, text) => {
    fs.mkdirSync(path.dirname(score.under(root, rel)), { recursive: true });
    fs.writeFileSync(score.under(root, rel), text);
  };
  put("笔记/审批/三级审批.md", "---\n页面: 审批\n组件: @page\n---\n\n- 金额 50,000 元以上要加总经理审批。\n");
  put("笔记/_附件/2a9d103557298d52.html", "<b>片段</b>\n");
  put("笔记/笔记清单.js", "window.画布笔记清单 = { 页面: {} };\n");
  put("笔记/随手放的.txt", "不是笔记\n");
  const want = score.noteHashes(root);
  check("笔记哈希表：键是正斜杠的相对路径，笔记/ 下的 .md 和 _附件/ 的文件都在；清单.js 和非 .md 不在范围",
    eq(Object.keys(want).sort(), ["笔记/_附件/2a9d103557298d52.html", "笔记/审批/三级审批.md"]), Object.keys(want));
  check("笔记不变：一个字节没动就过", eq(score.compareNoteHashes(want, score.noteHashes(root)), { 多: [], 少: [], 变: [] }));
  const 改一字节 = Object.assign({}, want, { "笔记/审批/三级审批.md": "0".repeat(64) });
  const 变 = score.compareNoteHashes(want, 改一字节);
  check("笔记不变：改一个字节就报出来，且给出两个哈希",
    变.变.length === 1 && 变.变[0].文件 === "笔记/审批/三级审批.md" && 变.变[0].期望 === want["笔记/审批/三级审批.md"] &&
      变.变[0].实际 === "0".repeat(64) && !变.多.length && !变.少.length, 变);
  const 多一个 = Object.assign({ "笔记/采购申请列表/批量操作.md": "1".repeat(64) }, want);
  const 多 = score.compareNoteHashes(want, 多一个);
  check("笔记不变：多一个文件就报出来", eq(多.多, ["笔记/采购申请列表/批量操作.md"]) && !多.变.length && !多.少.length, 多);
  const 少 = score.compareNoteHashes(want, { "笔记/_附件/2a9d103557298d52.html": want["笔记/_附件/2a9d103557298d52.html"] });
  check("笔记不变：少一个文件就报出来", eq(少.少, ["笔记/审批/三级审批.md"]) && !少.变.length && !少.多.length, 少);
  check("笔记哈希表：没有 笔记/ 目录返回 null", score.noteHashes(path.join(root, "空")) === null);
  fs.rmSync(root, { recursive: true, force: true });
}

/* 「笔记在清单」：读 笔记/笔记清单.js（对象字面量按数据读，不执行），条目缺失、带 状态 字段各自报出来 */
function testNotesInManifest() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "canvas-eval-test-"));
  fs.mkdirSync(score.under(root, "笔记"), { recursive: true });
  fs.writeFileSync(score.under(root, "笔记/笔记清单.js"), [
    "/* 笔记清单：自动生成，请勿手改。 */",
    "window.画布笔记清单 = {",
    '  生成时间: "2026-12-18 06:00",',
    "  页面: {",
    '    "审批": [',
    '      { "组件": "@page", "文件": "笔记/审批/三级审批.md", "修订": 1, "正文": "金额 50,000 以上加总经理审批。" },',
    '      { "组件": "@page", "文件": "笔记/审批/旧笔记.md", "状态": "已处理", "修订": 1, "正文": "旧数据还带着状态。" },',
    "    ],",
    "  }",
    "};",
    "",
  ].join("\n"));
  const want = { "审批": ["三级审批.md", "旧笔记.md", "没这篇.md"] };
  const r = score.notesInManifest(root, want);
  check("笔记在清单：还在的认出来，缺失的报出来", eq(r.缺, ["审批/没这篇.md"]) && r.读到 === true, r);
  check("笔记在清单：条目带了「状态」字段报出来（笔记是评审标注，没有状态）", eq(r.带状态, ["审批/旧笔记.md"]), r);
  check("笔记在清单：整页的条目没了，页下每篇都算缺",
    eq(score.notesInManifest(root, { "新建采购申请": ["必填校验.md"] }).缺, ["新建采购申请/必填校验.md"]));
  fs.rmSync(score.under(root, "笔记/笔记清单.js"), { force: true });
  const 没有 = score.notesInManifest(root, want);
  check("笔记在清单：读不到 笔记清单.js 报出来，不算通过", 没有.读到 === false && !!没有.错误, 没有);
  fs.rmSync(root, { recursive: true, force: true });
}

testModel();
testPageText();
testTranscript();
testFixtureNotes();
testNoteHashes();
testNotesInManifest();

const failed = results.filter((r) => !r.ok);
console.log("\n评测脚本自检：" + results.length + " 条，失败 " + failed.length);
process.exit(failed.length ? 1 : 0);
