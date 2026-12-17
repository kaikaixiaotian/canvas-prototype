/* 骨架先行验收（2.4，预设 D4）：plan 一条命令出骨架；重跑只动还是骨架的页面，填过内容的不动。
   查：方案校验的报错；新目录 → 建项目 + 清单 + 灰盒页（去向按钮、内容块、状态浮层）+ 待确认标注 + 菜单，
   占位首页和模板的 页面改动.js 不留在新项目里；产出体检全绿（图文一致天然成立）；同一份方案重跑逐字节相同；
   填过的页面不动；改方案（删状态 / 删页 / 删待确认 / 加页）的重建、注销、删除、新建；--dry-run 不写盘；--json；
   new 建好还没人动过的项目上跑 plan（占位首页让位、菜单指到第一页；动过的照旧）；
   用法错误；装了 Playwright 时在浏览器里点骨架页的去向按钮（进状态页的浮层、回首页）并看画布上卡片齐全。
   用法：node scripts/test-plan.js [输出基目录]
   每次在唯一子目录创建全新临时项目，不清理旧输出；全部通过退出码 0，任一失败退出码 1。 */
"use strict";
const path = require("path");
const fs = require("fs");
const { spawnSync } = require("child_process");

const WORKSPACE = path.resolve(__dirname, "..");
const CLI = path.join(__dirname, "prototype-cli.js");
const planLib = require("./lib/plan.js");
const cli = require("./prototype-cli.js");
const BASE = path.resolve(process.argv[2] || path.join(WORKSPACE, "out/test-plan"));
const WORK = path.join(BASE, "run-" + process.pid + "-" + Date.now());
const results = [];
function check(name, ok, detail) {
  results.push({ name, ok });
  console.log((ok ? "通过 " : "失败 ") + name + (detail !== undefined && !ok ? "  （" + String(detail).slice(0, 300) + "）" : ""));
}
function run(args) {
  const r = spawnSync(process.execPath, [CLI].concat(args), { cwd: WORKSPACE, encoding: "utf8", maxBuffer: 32 * 1024 * 1024, env: process.env });
  return { status: r.status, stdout: r.stdout || "", stderr: r.stderr || "", text: (r.stdout || "") + (r.stderr || "") };
}
function 读(root, rel) { return fs.readFileSync(path.join(root, rel), "utf8"); }
function 有(root, rel) { return fs.existsSync(path.join(root, rel)); }
function 写方案(name, obj) {
  const file = path.join(WORK, name);
  fs.writeFileSync(file, JSON.stringify(obj, null, 2));
  return file;
}
const 方案 = () => ({
  标题: "报销流程",
  待确认: ["报销额度是否按部门区分？"],
  菜单: [{ title: "首页", go: "首页", icon: "home" }, { title: "发起报销", go: "发起报销", icon: "plus" }],
  流程框: [
    {
      名称: "发起",
      待确认: ["是否需要先选成本中心？"],
      页面: [
        { 名称: "首页", 意图: "看到待办和入口", 块: ["待办列表", "快捷入口"], 箭头: "发起报销" },
        {
          名称: "发起报销", 意图: "填一张报销单",
          块: [{ 名称: "报销明细", 说明: "可加多行" }, { 名称: "金额合计", 说明: "自动求和" }],
          分支: [{ 到: "发起报销@confirm", 文字: "提交", 自动: true }, { 到: "发起报销@draft", 文字: "存草稿" }],
          待确认: ["金额是否含税？"],
        },
        { 名称: "发起报销", 状态: "confirm", 标题: "提交确认", 意图: "确认后提交", 分支: { 到: "首页", 文字: "确认提交" } },
        { 名称: "发起报销", 状态: "draft", 标题: "草稿已保存", 意图: "草稿保存后的提示", 分支: { 到: "首页", 文字: "知道了" } },
      ],
    },
    {
      名称: "审批",
      页面: [
        { 名称: "审批列表", 意图: "审批人看待审的单子", 块: ["筛选", "单子列表"], 箭头: "处理" },
        { 名称: "审批处理", 意图: "通过或驳回", 块: ["单子详情", "审批意见"], 分支: [{ 到: "审批处理@rejected", 文字: "驳回" }] },
        { 名称: "审批处理", 状态: "rejected", 标题: "已驳回", 意图: "驳回后通知发起人" },
      ],
    },
  ],
});
const 清单 = (root) => {
  const got = require("./lib/js-object.js").读取(读(root, "页面清单.js"), "画布清单");
  if (!got.ok) throw new Error("清单读不出来：" + got.错误);
  return got.值;
};

async function main() {
  fs.mkdirSync(WORK, { recursive: true });

  /* ① 方案校验（纯函数） */
  const 坏 = (改) => { const p = 方案(); 改(p); return planLib.规范方案(p); };
  check("合法方案通过：页名相同、状态不同的几条记录各是一张卡", (() => {
    const r = planLib.规范方案(方案());
    return r.ok && r.方案.流程框[0].页面.length === 4 && r.方案.流程框[0].页面[2].卡名 === "提交确认" &&
      r.方案.流程框[0].页面[2].文件基 === "发起报销" && r.方案.流程框[0].页面[2].状态 === "confirm";
  })());
  check("不是 JSON：报「方案不是合法 JSON」", !planLib.读方案("{ 流程框: [").ok && /合法 JSON/.test(planLib.读方案("{ 流程框: [").错误));
  check("缺 流程框：报错", !planLib.读方案('{"标题":"x"}').ok);
  check("同一页同一个状态写两遍：报错", !坏((p) => { p.流程框[0].页面.push({ 名称: "发起报销", 状态: "draft", 标题: "又一个草稿" }); }).ok);
  check("页面名称重复（都没写状态）：报错", !坏((p) => { p.流程框[0].页面.push({ 名称: "首页" }); }).ok);
  check("分支目标不是方案里的页面：报错", !坏(p =>{ p.流程框[0].页面[0].分支 = { 到: "没有这页", 文字: "x" }; }).ok);
  check("「页名@状态」的状态没登记：报错", !坏(p =>{ p.流程框[0].页面[0].分支 = { 到: "首页@done", 文字: "x" }; }).ok);
  check("分支指回自己：报错", !坏(p =>{ p.流程框[0].页面[0].分支 = { 到: "首页", 文字: "x" }; }).ok);
  check("流程最后一页写了箭头：报错", !坏(p =>{ p.流程框[0].页面[3].箭头 = "还有下一页"; }).ok);
  check("两页卡片名称相同：报错", !坏(p =>{ p.流程框[1].页面[0].标题 = "审批处理"; }).ok);
  check("菜单 go 不是方案里的页面：报错", !坏(p =>{ p.菜单[0].go = "没有这页"; }).ok);
  check("菜单图标不存在：报错", !坏(p =>{ p.菜单[0].icon = "rocket"; }).ok);
  check("页名带路径写法：报错", !坏(p => { p.流程框[0].页面[0].名称 = "a/b"; }).ok);
  check("状态卡不写标题：卡名 = 名称 · 状态", (() => {
    const r = 坏(p => { delete p.流程框[1].页面[2].标题; });
    return r.ok && r.方案.流程框[1].页面[2].卡名 === "审批处理 · rejected";
  })());

  /* ② 新目录：建项目 + 出骨架 */
  const root = path.join(WORK, "新项目");
  const r1 = run(["plan", root, "--from", 写方案("方案.json", 方案())]);
  check("plan 在新目录上建项目并出骨架（退出码 0）", r1.status === 0 && 有(root, "index.html") && 有(root, "页面索引.js"), r1.text.slice(-400));
  const m1 = 清单(root);
  check("清单：两条流程、7 张卡，状态卡带 ?scene= 和叠放次序，分支的「到」是卡片名称，自动流转带 自动",
    m1.标题 === "报销流程" && m1.流程框.length === 2 && m1.流程框[0].页面.length === 4 && m1.流程框[1].页面.length === 3 &&
      m1.流程框[0].页面[2].文件 === "原型/发起报销.html?scene=confirm" && m1.流程框[0].页面[2].叠放 === 1 && m1.流程框[0].页面[3].叠放 === 2 &&
      m1.流程框[0].页面[1].分支[0].到 === "提交确认" && m1.流程框[0].页面[1].分支[0].自动 === true &&
      m1.流程框[0].页面[0].箭头 === "发起报销", JSON.stringify(m1.流程框[0].页面.map((p) => [p.文件, p.名称, p.叠放, p.分支 && p.分支.length])));
  check("骨架页：占位首页被方案的首页替换；带「骨架页」注释和页面规格",
    读(root, "原型/首页.html").includes(planLib.骨架标记) && 读(root, "原型/首页.html").includes("意图：看到待办和入口") &&
      读(root, "原型/首页.html").includes("data-go=\"发起报销\"") && 读(root, "原型/首页.html").includes('data-note="block-2"'));
  const 报销 = 读(root, "原型/发起报销.html");
  check("骨架页：每条出线一个按钮，进状态的带 data-params；每个内容块一张卡",
    报销.includes('data-go="发起报销" data-params="scene=confirm" data-note="go-1"') &&
      报销.includes('data-go="发起报销" data-params="scene=draft" data-note="go-2"') &&
      报销.includes('<x-card title="报销明细" data-note="block-1">') && 报销.includes('<x-card title="金额合计" data-note="block-2">'));
  check("骨架页：状态各一个 data-state 浮层（在外壳后面），浮层里的按钮带各自的 data-note",
    报销.includes('data-page-states="confirm=提交确认,draft=草稿已保存"') &&
      报销.indexOf("</x-shell>") < 报销.indexOf('<x-dialog data-state="confirm"') &&
      报销.includes('data-go="首页" data-note="state-confirm-go-1"') && 报销.includes('data-go="首页" data-note="state-draft-go-1"'));
  check("待确认 → 红色标注：全局 + 流程的问题挂在第一页，页面的问题挂在那页；清单里登记 标注",
    有(root, "标注/首页-标注.html") && 有(root, "标注/发起报销-标注.html") &&
      读(root, "标注/首页-标注.html").includes(planLib.待确认标记) && 读(root, "标注/首页-标注.html").includes("【待确认·流程「发起」】是否需要先选成本中心？") &&
      读(root, "标注/首页-标注.html").includes("【待确认】报销额度是否按部门区分？") && 读(root, "标注/发起报销-标注.html").includes("【待确认】金额是否含税？") &&
      m1.流程框[0].页面[0].标注 === "标注/首页-标注.html" && m1.流程框[0].页面[1].标注 === "标注/发起报销-标注.html");
  check("外壳菜单按方案重写；模板的 页面改动.js 不带进新项目；示例页不在",
    读(root, "原型/组件/公共/菜单.js").includes('{ icon: "plus", title: "发起报销", go: "发起报销" }') && !有(root, "页面改动.js") && !有(root, "原型/示例-首页.html"));
  const lint1 = cli.lintReport(root);
  check("骨架项目的体检全绿（错误 0、警告 0：每条线都有跳转、每个跳转都在图上、套件写法都对）",
    lint1.ok && lint1.汇总 && lint1.汇总.错误 === 0 && lint1.汇总.警告 === 0, JSON.stringify(lint1.汇总) + JSON.stringify(lint1.问题.slice(0, 4)));

  /* ③ 同一份方案重跑：逐字节相同 */
  const before = ["页面清单.js", "原型/首页.html", "原型/发起报销.html", "标注/首页-标注.html", "原型/组件/公共/菜单.js"].map((f) => 读(root, f));
  const r3 = run(["plan", root, "--from", 写方案("方案-重跑.json", 方案())]);
  const after = ["页面清单.js", "原型/首页.html", "原型/发起报销.html", "标注/首页-标注.html", "原型/组件/公共/菜单.js"].map((f) => 读(root, f));
  check("重跑：清单、骨架页、标注、菜单逐字节相同；输出写「重建骨架 4 页」",
    r3.status === 0 && r3.stdout.includes("重建骨架 4 页") && before.every((t, i) => t === after[i]), r3.text.slice(-300));

  /* ④ 填过的页面不动 */
  const 列表 = path.join(root, "原型/审批列表.html");
  fs.writeFileSync(列表, 读(root, "原型/审批列表.html").split("\n").filter((l) => !l.includes(planLib.骨架标记)).join("\n").replace("<body>\n", "<body>\n<!-- 我填的内容 -->\n"));
  const r4 = run(["plan", root, "--from", 写方案("方案-重跑2.json", 方案())]);
  check("填过内容的页面（骨架页注释已删）重跑不动；输出写「已填内容、没动 1 页」",
    r4.status === 0 && r4.stdout.includes("已填内容、没动 1 页：原型/审批列表.html") && 读(root, "原型/审批列表.html").includes("<!-- 我填的内容 -->"), r4.text.slice(-300));

  /* ⑤ 改方案：删状态、删页（填过的 → 注销）、删待确认、加页 */
  const 改 = 方案();
  改.待确认 = [];
  改.流程框[0].待确认 = [];
  改.流程框[0].页面[1].待确认 = [];
  改.流程框[1].页面 = [
    { 名称: "审批处理", 意图: "通过", 块: ["单子详情"], 分支: [{ 到: "统计", 文字: "看统计" }] },
    { 名称: "统计", 意图: "看数据", 块: ["本月报销"] },
  ];
  const r5 = run(["plan", root, "--from", 写方案("方案-改.json", 改)]);
  const m5 = 清单(root);
  check("改方案：清单按新方案重写（4 + 2 张卡），填过的 审批列表 从清单注销但文件还在，新的 统计 页建出来",
    r5.status === 0 && m5.流程框[0].页面.length === 4 && m5.流程框[1].页面.length === 2 && 有(root, "原型/审批列表.html") &&
      有(root, "原型/统计.html") && r5.stdout.includes("从清单注销 1 页（文件保留）：原型/审批列表.html") && r5.stdout.includes("新建骨架 1 页：原型/统计.html"),
    r5.text.slice(-400));
  check("改方案：审批处理 的 rejected 状态没了（浮层跟着删）、还是骨架所以重建；旧的 2 份待确认标注都删了",
    !读(root, "原型/审批处理.html").includes("data-state=\"rejected\"") && 读(root, "原型/审批处理.html").includes('data-go="统计"') &&
      !有(root, "标注/首页-标注.html") && !有(root, "标注/发起报销-标注.html") && r5.stdout.includes("问题都确认了、删掉标注") &&
      m5.流程框[0].页面.every((p) => p.标注 === undefined), r5.text.slice(-400));
  const lint5 = cli.lintReport(root);
  check("改完再体检仍然全绿", lint5.ok && lint5.汇总.错误 === 0 && lint5.汇总.警告 === 0, JSON.stringify(lint5.汇总) + JSON.stringify(lint5.问题.slice(0, 4)));

  /* ⑥ 删掉一个还是骨架的页：连文件一起删 */
  const 改2 = JSON.parse(JSON.stringify(改));
  改2.流程框[1].页面 = [改2.流程框[1].页面[0]];
  改2.流程框[1].页面[0].分支 = undefined;
  const r6 = run(["plan", root, "--from", 写方案("方案-删页.json", 改2)]);
  check("删掉还是骨架的页：页面文件一起删；指向它的跳转也没了", r6.status === 0 && !有(root, "原型/统计.html") &&
    !读(root, "原型/审批处理.html").includes('data-go="统计"') && r6.stdout.includes("删除骨架 1 页：原型/统计.html"), r6.text.slice(-300));

  /* ⑦ --dry-run 不写盘；--json 能解析 */
  const 改3 = JSON.parse(JSON.stringify(改2));
  改3.流程框[1].页面.push({ 名称: "新页", 意图: "预演用" });
  const dry = run(["plan", root, "--from", 写方案("方案-预演.json", 改3), "--dry-run"]);
  check("--dry-run：列出将新建的页，不写盘", dry.status === 0 && dry.stdout.includes("预演，不写盘") && dry.stdout.includes("新建骨架 1 页：原型/新页.html") &&
    !有(root, "原型/新页.html") && !读(root, "页面清单.js").includes("原型/新页.html"), dry.text.slice(-300));
  const js = run(["plan", root, "--from", 写方案("方案-预演2.json", 改3), "--json"]);   /* 不带 --no-sync：顺带同步，给下面的浏览器验收用 */
  let parsed = null;
  try { parsed = JSON.parse(js.stdout); } catch (err) { parsed = null; }
  check("--json：输出能解析，带新建页面 / 重建骨架 / 待确认数", js.status === 0 && parsed && parsed.新建项目 === false && parsed.预演 === false &&
    parsed.新建页面.join(",") === "原型/新页.html" && Array.isArray(parsed.重建骨架) && parsed.待确认 === 0, js.stdout.slice(0, 300));

  /* ⑦b new 建好、还没人动过的项目上跑 plan：和空目录一样——占位首页让位给骨架、外壳菜单指到第一页（方案没写 菜单） */
  const 小方案 = { 标题: "报销", 流程框: [{ 名称: "报销", 页面: [
    { 名称: "报销列表", 意图: "看所有单子", 块: ["列表"], 箭头: "新建" },
    { 名称: "新建报销", 意图: "填单", 块: ["表单"] },
  ] }] };
  const fresh = path.join(WORK, "new出来的");
  const fnew = run(["new", fresh, "--title", "报销", "--no-sync"]);
  const 旧首页 = 读(fresh, "原型/首页.html"), 旧菜单 = 读(fresh, "原型/组件/公共/菜单.js"), 旧清单 = 读(fresh, "页面清单.js");
  const fdry = run(["plan", fresh, "--from", 写方案("方案-小.json", 小方案), "--dry-run", "--no-sync"]);
  check("没动过的 new 项目：--dry-run 写明「将删除 原型/首页.html」，盘上一样没动", fnew.status === 0 && fdry.status === 0 && fdry.stdout.includes("将删除 原型/首页.html") &&
    读(fresh, "原型/首页.html") === 旧首页 && 读(fresh, "原型/组件/公共/菜单.js") === 旧菜单 && 读(fresh, "页面清单.js") === 旧清单, fdry.text.slice(0, 300));
  const fplan = run(["plan", fresh, "--from", 写方案("方案-小2.json", 小方案), "--no-sync"]);
  const lintF = cli.lintReport(fresh);
  check("没动过的 new 项目：占位首页删掉、外壳菜单换成指到第一页的一条（同新目录），体检全绿", fplan.status === 0 && !有(fresh, "原型/首页.html") &&
    有(fresh, "原型/报销列表.html") && 有(fresh, "原型/新建报销.html") && /go: "报销列表"/.test(读(fresh, "原型/组件/公共/菜单.js")) &&
    !fplan.stdout.includes("注销") && lintF.汇总.错误 === 0 && lintF.汇总.警告 === 0, fplan.text.slice(0, 300) + JSON.stringify(lintF.问题.slice(0, 3)));
  const 带首页 = path.join(WORK, "new出来带首页");
  run(["new", 带首页, "--title", "报销", "--no-sync"]);
  const f2 = run(["plan", 带首页, "--from", 写方案("方案-带首页.json", { 流程框: [{ 名称: "报销", 页面: [
    { 名称: "首页", 意图: "入口", 块: ["入口"], 箭头: "去列表" }, { 名称: "报销列表", 意图: "看单子", 块: ["列表"] },
  ] }] }), "--no-sync"]);
  check("方案里有「首页」这页：占位首页换成方案的骨架（不算「填过的页」），菜单照旧指首页", f2.status === 0 && 读(带首页, "原型/首页.html").includes(planLib.骨架标记) &&
    /go: "首页"/.test(读(带首页, "原型/组件/公共/菜单.js")) && 有(带首页, "原型/报销列表.html") && !f2.stdout.includes("注销"), f2.text.slice(0, 300));
  const 动过 = path.join(WORK, "new出来动过");
  run(["new", 动过, "--title", "报销", "--no-sync"]);
  fs.appendFileSync(path.join(动过, "原型/首页.html"), "\n<!-- 改过 -->\n");
  const f3 = run(["plan", 动过, "--from", 写方案("方案-小3.json", 小方案), "--no-sync"]);
  check("占位首页动过的项目：照旧——文件保留、从清单注销，外壳菜单不动", f3.status === 0 && 有(动过, "原型/首页.html") && f3.stdout.includes("从清单注销 1 页") &&
    /go: "首页"/.test(读(动过, "原型/组件/公共/菜单.js")) && !f3.stdout.includes("让位"), f3.text.slice(0, 300));

  /* ⑧ 用法错误 */
  const 非项目 = path.join(WORK, "非空目录");
  fs.mkdirSync(非项目, { recursive: true });
  fs.writeFileSync(path.join(非项目, "x.txt"), "x");
  const e1 = run(["plan", 非项目, "--from", 写方案("方案-e.json", 方案())]);
  check("目录非空又不是项目：报错、不覆盖", e1.status === 1 && /不会覆盖/.test(e1.text) && 有(非项目, "x.txt"), e1.text.slice(0, 200));
  const e2 = run(["plan", root]);
  check("缺 --from：报错", e2.status === 1 && /缺 --from/.test(e2.text), e2.text.slice(0, 200));
  const e3 = run(["plan", root, "--from", path.join(WORK, "没有这个文件.json")]);
  check("方案文件不存在：报错", e3.status === 1 && /方案文件不存在/.test(e3.text), e3.text.slice(0, 200));
  fs.writeFileSync(path.join(WORK, "坏方案.json"), "{ 流程框: [] }");
  const e4 = run(["plan", path.join(WORK, "又一个新项目"), "--from", path.join(WORK, "坏方案.json")]);
  check("方案有问题：报错、不建项目", e4.status === 1 && /方案有问题/.test(e4.text) && !有(WORK, "又一个新项目"), e4.text.slice(0, 200));
  const help = run(["help"]);
  check("help 里有 plan 和 notes", help.stdout.includes("plan <根> --from 方案.json") && help.stdout.includes("notes <根> [--page 页名] [--json]"));

  /* ⑨ 浏览器：骨架页的去向按钮能点，画布上卡片齐全 */
  const pw = require("./lib/playwright-avail.js").findPlaywright();
  if (!pw.ok) {
    console.log("跳过 浏览器验收：" + pw.提示);
  } else {
    const { createStaticServer, listenSafePort } = require("./serve.js");
    const server = createStaticServer(root);
    const port = await listenSafePort(server);
    const origin = "http://127.0.0.1:" + port;
    const browser = await pw.mod.chromium.launch({ headless: true });
    const errors = [];
    try {
      const page = await (await browser.newContext({ viewport: { width: 1600, height: 950 } })).newPage();
      page.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));
      page.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 160)); });
      await page.goto(origin + "/" + encodeURI("原型/发起报销.html"), { waitUntil: "domcontentloaded" });
      await page.waitForSelector('button[data-go="发起报销"][data-params="scene=confirm"]', { timeout: 10000 });
      const 浮层 = async (id) => page.evaluate((i) => { const el = document.getElementById(i); return !!el && !el.hidden && el.offsetWidth > 0 && el.offsetHeight > 0; }, id);
      check("浏览器：骨架页不带 scene 时两个状态浮层都不显示；工具栏里有两个去向按钮", !(await 浮层("confirm-dialog")) && !(await 浮层("draft-dialog")) &&
        (await page.$$("x-toolbar[data-note='flow'] button[data-go]")).length === 2);
      await page.click('button[data-go="发起报销"][data-params="scene=confirm"]');
      await page.waitForFunction(() => /scene=confirm/.test(decodeURIComponent(location.search)), null, { timeout: 10000 });
      await page.waitForSelector("#confirm-dialog");
      await page.waitForTimeout(300);
      check("点「提交」→ 进到 ?scene=confirm：只显示 confirm 浮层", (await 浮层("confirm-dialog")) && !(await 浮层("draft-dialog")) &&
        decodeURIComponent(page.url()).includes("原型/发起报销.html?scene=confirm"), page.url());
      await page.click('button[data-note="state-confirm-go-1"]');
      await page.waitForFunction(() => !location.search && /首页\.html/.test(decodeURIComponent(location.pathname)), null, { timeout: 10000 }).catch(() => {});
      check("浮层里点「确认提交」→ 回到首页", decodeURIComponent(new URL(page.url()).pathname).endsWith("原型/首页.html") && !new URL(page.url()).search, page.url());
      check("浏览器：骨架页全程无脚本报错", errors.length === 0, errors.join(" | "));

      const canvas = await (await browser.newContext({ viewport: { width: 1600, height: 950 } })).newPage();
      const cerr = [];
      /* 没跑过 verify 的项目没有 构建/布局.js：index.html 里那个 script 标签 404 一次是已知的（画布退回现算布局），new 出来的项目也一样 */
      canvas.on("pageerror", (e) => cerr.push(String(e).slice(0, 160)));
      canvas.on("console", (m) => {
        if (m.type() !== "error") return;
        const at = m.location ? decodeURIComponent(String((m.location() || {}).url || "")) : "";
        if (at.includes("构建/布局.js")) return;
        cerr.push(m.text().slice(0, 160) + (at ? " @" + at : ""));
      });
      canvas.on("response", (r) => { if (r.status() >= 400 && !decodeURIComponent(r.url()).includes("构建/布局.js")) cerr.push("HTTP " + r.status() + " " + r.url()); });
      await canvas.goto(origin + "/index.html", { waitUntil: "domcontentloaded" });
      await canvas.waitForFunction(() => document.querySelectorAll("#world .canvas-el[id^='page-']").length >= 5, null, { timeout: 15000 });
      const info = await canvas.evaluate(() => ({
        cards: document.querySelectorAll("#world .canvas-el[id^='page-']").length,
        labels: Array.from(document.querySelectorAll("#world .page-label")).map((el) => el.textContent),
      }));
      check("画布：改过的项目上 6 张卡都在（发起 4 + 审批 1 + 新页 1），除已知的 构建/布局.js 外没有报错",
        info.cards === 6 && cerr.length === 0, JSON.stringify(info) + cerr.join(" | "));
    } finally {
      await browser.close();
      server.close();
    }
  }

  const failed = results.filter((r) => !r.ok);
  console.log("合计 " + results.length + " 条，通过 " + (results.length - failed.length) + "，失败 " + failed.length + "；输出在 " + WORK);
  process.exit(failed.length ? 1 : 0);
}
main().catch((err) => { console.error(err); process.exit(1); });
