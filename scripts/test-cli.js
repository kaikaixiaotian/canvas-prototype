/* CLI 端到端验收（2.0 P4 建立，2.2 补流程框 / remove / move / new-annotation / upgrade / render / verify 跳过逻辑，
   2.3 页面换成 HTML + 套件：new 自带菜单和占位首页、new-page 出 HTML、体检报 HTML 页上的笔误；
   2.3.6 补清单里隐藏的步骤——拼清单里点眼睛隐藏的、注释掉的那一行——建页 / 挪页 / 删页 / 体检绕得开）：
   new → new-page → add-page → edit-page → move-page → new-annotation → remove-page → verify（两次：第二次零改动不开浏览器）
   → render → lint → notes 只读列出（含 --page / --json）→ 缺 Playwright 时的 verify。upgrade 的端到端在 test-upgrade.js。
   用法：node scripts/test-cli.js [输出基目录]
   每次在唯一子目录创建全新临时项目，不清理旧输出；全部通过退出码 0，任一失败退出码 1。 */
"use strict";
const path = require("path");
const fs = require("fs");
const vm = require("vm");
const { spawnSync } = require("child_process");

const WORKSPACE = path.resolve(__dirname, "..");
const CLI = path.join(__dirname, "prototype-cli.js");
const upgradeLib = require("./lib/upgrade.js");
const notesLib = require("../assets/template/资源/笔记库.js");
/* 让子进程里的 require("playwright") 失败，模拟没装 Playwright 的机器（见文件头说明） */
const NO_PLAYWRIGHT = "--require " + path.join(__dirname, "fixtures", "no-playwright.js");
const BASE = path.resolve(process.argv[2] || path.join(__dirname, "../out/test-cli"));
const WORK = path.join(BASE, "run-" + process.pid + "-" + Date.now());
const results = [];
function check(name, ok, detail) {
  results.push({ name, ok });
  console.log((ok ? "通过 " : "失败 ") + name + (detail !== undefined && !ok ? "  （" + String(detail).slice(0, 240) + "）" : ""));
}
function cli(args) {
  const r = spawnSync(process.execPath, [CLI].concat(args), {
    cwd: WORKSPACE, encoding: "utf8", maxBuffer: 32 * 1024 * 1024, env: process.env,
  });
  return { status: r.status, stdout: r.stdout || "", stderr: r.stderr || "", text: (r.stdout || "") + (r.stderr || "") };
}
function evalJs(file, key) {
  const sb = { window: {} };
  vm.runInNewContext(fs.readFileSync(file, "utf8"), sb);
  return sb.window[key];
}
function manifestOf(root) { return evalJs(path.join(root, "页面清单.js"), "画布清单"); }
function indexOf(root) { return evalJs(path.join(root, "页面索引.js"), "页面索引"); }
/* root 下的一个文件：相对路径拼成绝对路径，并校验没跑出 root */
function under(root, rel) {
  const base = path.resolve(root);
  const abs = path.resolve(base, rel);
  if (abs !== base && !abs.startsWith(base + path.sep)) throw new Error("路径跑出目录之外：" + rel);
  return abs;
}

function main() {
  fs.mkdirSync(WORK, { recursive: true });
  const project = path.join(WORK, "报销项目");
  const manifestFile = path.join(project, "页面清单.js");

  /* ① help 与 new */
  const help = cli(["help"]);
  check("help 输出命令路由（new/new-component/new-page/add-page/edit-page/remove-page/move-page/new-annotation/upgrade/plan/notes/render/lint/snapshot/verify/changes）",
    help.status === 0 && ["new-component", "new-page", "add-page", "edit-page", "remove-page", "move-page", "new-annotation", "upgrade", "plan", "notes", "render", "lint", "snapshot", "verify", "changes"]
      .every((k) => help.stdout.includes(k)) && !help.stdout.includes("docs/"), help.text);

  const created = cli(["new", project, "--title", "费用报销", "--name", "费用报销系统", "--export-name", "费用报销-画布"]);
  check("new 创建项目并首次同步", created.status === 0 && fs.existsSync(path.join(project, "index.html")) &&
    fs.existsSync(path.join(project, "资源/拼装台.js")) && fs.existsSync(path.join(project, "页面索引.js")), created.text);
  const m0 = manifestOf(project);
  check("new 写入标题/画布名/导出前缀并默认清示例（只留一页占位首页）",
    m0.标题 === "费用报销" && m0.名称 === "费用报销系统" && m0.导出文件名 === "费用报销-画布" &&
      m0.流程框.length === 1 && m0.流程框[0].名称 === "主流程" &&
      m0.流程框[0].页面.map((p) => p.文件).join(",") === "原型/首页.html" &&
      !fs.existsSync(path.join(project, "原型/示例-首页.html")) && !fs.existsSync(path.join(project, "原型/示例-首页.page.js")) &&
      !fs.existsSync(path.join(project, "原型/示例-详情.html")) &&
      !fs.existsSync(path.join(project, "标注/示例-首页-标注.html")) &&
      !fs.existsSync(path.join(project, "快照")) && !fs.existsSync(path.join(project, "构建")), JSON.stringify(m0));
  check("new 写入引擎版本（技能版本 + 全部迁移编号）",
    /技能:\s*"2\./.test(fs.readFileSync(path.join(project, "引擎版本.js"), "utf8")) &&
    JSON.stringify(upgradeLib.readStamp(project).迁移) === JSON.stringify(upgradeLib.allMigrationIds()),
    fs.existsSync(path.join(project, "引擎版本.js")) ? fs.readFileSync(path.join(project, "引擎版本.js"), "utf8") : "没有 引擎版本.js");
  /* 2.3：跳转只写目标页名、由 页面清单.js 解析——新项目不再有路由表，带进来的是 组件/公共/跳转.js */
  check("new 的项目带 跳转.js（跳转写目标页名、按 页面清单.js 解析），不再有路由表",
    fs.existsSync(path.join(project, "原型/组件/公共/跳转.js")) && !fs.existsSync(path.join(project, "原型/组件/公共/路由.js")),
    fs.readdirSync(path.join(project, "原型/组件/公共")).join(","));
  /* 2.3（补足清单第 9 条）：新项目的外壳菜单按标题生成，不是示例的那两项；换菜单只改 菜单.js，不动组件代码 */
  const menuFile = path.join(project, "原型/组件/公共/菜单.js");
  const menu0 = evalJs(menuFile, "外壳");
  const menuText = fs.readFileSync(menuFile, "utf8");
  const homeText = fs.readFileSync(path.join(project, "原型/首页.html"), "utf8");
  check("new 自带中性的外壳菜单（标题取 --title，只有首页一项，go 写页名）和占位首页；套件随模板带进项目",
    !!menu0 && menu0.title === "费用报销" && JSON.stringify(menu0.menu) === JSON.stringify([{ icon: "home", title: "首页", go: "首页" }]) &&
      !homeText.includes("成员管理") && !homeText.includes("member.list") &&
      /<x-shell active="首页" data-note="shell">/.test(homeText) && homeText.includes('<x-page-head title="费用报销"') &&
      homeText.includes('<script src="组件/公共/菜单.js"></script>') && homeText.includes('<script src="组件/公共/跳转.js"></script>') &&
      homeText.includes("../资源/套件/套件.css") &&
      homeText.includes("../资源/套件/套件.js") && fs.existsSync(path.join(project, "资源/套件/套件.json")),
    homeText.slice(0, 600));
  /* 后面的流程从「没有流程框」起步：删掉占位首页（连文件），空框随之删掉；
     外壳菜单里还指着它的 go 成了死目标，体检要报出来 —— 先把菜单清空再往下 */
  const rmHome = cli(["remove-page", project, "--page", "首页", "--delete-file", "--no-sync"]);
  const deadHome = cli(["lint", project, "--json"]);
  check("删掉占位首页：空掉的流程框一起删；外壳菜单里还指着它的 go，体检报成死目标（指到 菜单.js 那一行）",
    rmHome.status === 0 && manifestOf(project).流程框.length === 0 && !fs.existsSync(path.join(project, "原型/首页.html")) &&
      deadHome.status !== 0 && deadHome.text.includes("原型/组件/公共/菜单.js") && deadHome.text.includes("外壳菜单的 go「首页」"),
    rmHome.text + deadHome.text.slice(0, 400));
  fs.writeFileSync(menuFile, "window.外壳 = {\n  title: \"费用报销\",\n  menu: [],\n};\n", "utf8");

  const keep = path.join(WORK, "保留示例项目");
  const kept = cli(["new", keep, "--title", "保留示例", "--keep-examples", "--no-sync"]);
  const mk = manifestOf(keep);
  check("new --keep-examples 保留示例并保注释改标题（示例是 HTML + 套件，示例菜单照旧，不加占位首页）",
    kept.status === 0 && fs.existsSync(path.join(keep, "原型/示例-首页.html")) &&
      !fs.existsSync(path.join(keep, "原型/示例-首页.page.js")) && !fs.existsSync(path.join(keep, "原型/首页.html")) &&
      fs.existsSync(path.join(keep, "原型/示例-详情.html")) &&
      evalJs(path.join(keep, "原型/组件/公共/菜单.js"), "外壳").title === "示例系统" &&
      fs.existsSync(path.join(keep, "标注/示例-首页-标注.html")) &&
      mk.标题 === "保留示例" && fs.readFileSync(path.join(keep, "页面清单.js"), "utf8").includes("常用写法速查"), kept.text);

  /* ①b new-component：组件骨架 + 登记表/组件清单 */
  const comp = cli(["new-component", project, "--tag", "cost-card", "--category", "业务", "--props", "title,amount", "--desc", "费用卡片"]);
  const compDir = path.join(project, "原型/组件/业务/cost-card");
  const reg = fs.existsSync(path.join(project, "原型/组件/公共/登记表.js")) ? evalJs(path.join(project, "原型/组件/公共/登记表.js"), "组件登记") : {};
  check("new-component 生成组件 JS/CSS 并登记",
    comp.status === 0 && fs.existsSync(path.join(compDir, "cost-card.js")) &&
    fs.existsSync(path.join(compDir, "cost-card.css")) && reg["cost-card"] &&
    fs.readFileSync(path.join(compDir, "cost-card.js"), "utf8").includes('customElements.define("cost-card"') &&
    fs.readFileSync(path.join(compDir, "cost-card.css"), "utf8").includes("var(--space-4)") &&
    fs.readFileSync(path.join(project, "原型/组件/公共/组件清单.md"), "utf8").includes("cost-card"), comp.text);
  const dupComp = cli(["new-component", project, "--tag", "cost-card", "--no-sync"]);
  check("new-component 拒绝覆盖已有组件目录", dupComp.status !== 0 && dupComp.text.includes("已存在"), dupComp.text);

  /* ② new-page：流程框语义（2.2）——不写框名：没有框就报错、只有一个框就放进去；
        --frame 写的框不存在就自动建；--new-frame 要求框必须不存在 */
  const noFrame = cli(["new-page", project, "--name", "报销列表", "--size", "1440x900", "--arrow", "去填写"]);
  check("new-page：项目里没有流程框又没写框名时报错（不再悄悄建「<页名>流程」）",
    noFrame.status !== 0 && noFrame.text.includes("还没有流程框") && !fs.existsSync(path.join(project, "原型/报销列表.html")), noFrame.text);
  const p1 = cli(["new-page", project, "--name", "报销列表", "--size", "1440x900", "--arrow", "去填写", "--frame", "报销流程"]);
  const listText1 = fs.existsSync(path.join(project, "原型/报销列表.html")) ? fs.readFileSync(path.join(project, "原型/报销列表.html"), "utf8") : "";
  check("new-page --frame 写的框不存在时自动建框；页面是套件搭的 HTML（外壳 + 页头 + 占位卡片）",
    p1.status === 0 && p1.stdout.includes("报销流程") && p1.stdout.includes("新流程框") && p1.stdout.includes("已创建页面 原型/报销列表.html") &&
      /<html lang="zh-CN" data-zcode-design data-page-name="报销列表" data-page-size="1440x900">/.test(listText1) &&
      /<x-shell active="报销列表" data-note="shell">/.test(listText1) && listText1.includes('<x-page-head title="报销列表" data-note="page-head"></x-page-head>') &&
      listText1.includes('<x-card title="页面内容" data-note="content">') && listText1.includes("../资源/套件/套件.js") && !listText1.includes("page.js"),
    p1.text + listText1.slice(0, 600));
  const p2 = cli(["new-page", project, "--name", "填写报销单", "--size", "1440x900", "--arrow", "看手机", "--no-sync"]);
  const p3 = cli(["new-page", project, "--name", "手机详情", "--size", "390x844", "--frame", "报销流程", "--arrow", "提交完成"]);
  check("new-page 只有一个流程框时不写框名也放进去；--no-sync 不触发同步",
    p2.status === 0 && p3.status === 0 && !p2.stdout.includes("同步完成"), p2.text + p3.text);
  const phoneText = fs.readFileSync(path.join(project, "原型/手机详情.html"), "utf8");
  check("new-page 手机尺寸（宽 < 600）不带外壳：x-nav 顶栏 + 占位卡片，尺寸写进 data-page-size",
    /data-page-name="手机详情" data-page-size="390x844"/.test(phoneText) && phoneText.includes('<x-nav title="手机详情" data-note="nav"></x-nav>') &&
      !phoneText.includes("<x-shell") && !phoneText.includes("<x-page-head") && phoneText.includes('<x-card title="页面内容" data-note="content">'),
    phoneText.slice(0, 600));
  let m1 = manifestOf(project);
  check("清单含 3 页并保留箭头/尺寸声明",
    m1.流程框.length === 1 && m1.流程框[0].名称 === "报销流程" &&
    m1.流程框[0].页面.map((p) => p.名称).join(",") === "报销列表,填写报销单,手机详情" &&
    m1.流程框[0].页面[0].箭头 === "去填写" && m1.流程框[0].页面[2].箭头 === "提交完成",
    JSON.stringify(m1.流程框));
  const dupFrame = cli(["new-page", project, "--name", "重复框页", "--new-frame", "报销流程"]);
  check("new-page --new-frame 要求框还不存在", dupFrame.status !== 0 && dupFrame.text.includes("已存在"), dupFrame.text);
  const idx1 = indexOf(project);
  check("new-page 自动同步页面索引（尺寸/指纹）",
    idx1.页面["原型/报销列表.html"].宽 === 1440 && idx1.页面["原型/填写报销单.html"].高 === 900 &&
    idx1.页面["原型/手机详情.html"].宽 === 390 && idx1.页面["原型/手机详情.html"].高 === 844 &&
      /^[0-9a-f]{40}$/.test(idx1.页面["原型/报销列表.html"].指纹), JSON.stringify(idx1.页面));
  const idxRaw = fs.readFileSync(path.join(project, "页面索引.js"), "utf8");
  check("同步后索引里就是这 3 页 HTML（没有 .page.js 条目，也没有删掉的占位首页）",
    !idxRaw.includes(".page.js") && !idxRaw.includes("原型/首页.html") && Object.keys(idx1.页面).length === 3);

  const compPage = cli(["new-page", project, "--name", "费用总览", "--component", "cost-card", "--title", "费用总览卡片", "--after", "填写报销单"]);
  m1 = manifestOf(project);
  const compPageText = fs.readFileSync(path.join(project, "原型/费用总览.html"), "utf8");
  check("new-page --component 校验组件并以它为根（外面不再套 x-shell）；--after 插到指定页后",
    compPage.status === 0 && compPage.stdout.includes("报销流程") &&
      m1.流程框[0].页面.map((p) => p.名称).join(",") === "报销列表,填写报销单,费用总览,手机详情" &&
      compPageText.includes('<cost-card title="费用总览卡片" data-note="root">') && !compPageText.includes("<x-shell") &&
      compPageText.includes("../资源/套件/套件.js"),
    compPage.text + JSON.stringify(m1.流程框[0].页面) + compPageText.slice(0, 500));
  const compBad = cli(["new-page", project, "--name", "坏组件页", "--component", "没有这个组件", "--no-sync"]);
  check("new-page --component 写没登记的组件时报错，不留文件", compBad.status !== 0 && compBad.text.includes("未登记的组件") &&
    !fs.existsSync(path.join(project, "原型/坏组件页.html")), compBad.text);

  /* ③ add-page：已有文件登记 / 带 query 状态 / 插入 / 重复与缺文件拦截 */
  const add = cli(["add-page", project, "--name", "填写完成", "--file", "原型/填写报销单.html?scene=done",
    "--after", "填写报销单", "--arrow", "返回列表"]);
  check("add-page 登记已有文件并保注释", add.status === 0 && add.stdout.includes("填写完成") &&
    add.stdout.includes("报销流程") && fs.readFileSync(manifestFile, "utf8").includes("页面清单（prototype-cli new 创建"),
    add.text);
  m1 = manifestOf(project);
  check("add-page 插入到 --after 之后且保留 query 状态",
    m1.流程框[0].页面.length === 5 &&
    m1.流程框[0].页面.map((p) => p.名称).join(",") === "报销列表,填写报销单,填写完成,费用总览,手机详情" &&
    m1.流程框[0].页面[2].文件 === "原型/填写报销单.html?scene=done" && m1.流程框[0].页面[2].箭头 === "返回列表",
    JSON.stringify(m1.流程框[0].页面));
  const dup = cli(["add-page", project, "--name", "填写完成", "--file", "原型/填写报销单.html", "--frame", "报销流程"]);
  check("add-page 拒绝同名页面", dup.status !== 0 && dup.text.includes("同名页面"), dup.text);
  const missingFile = cli(["add-page", project, "--name", "不存在", "--file", "原型/不存在.html", "--frame", "报销流程"]);
  check("add-page 拒绝不存在的文件", missingFile.status !== 0 && missingFile.text.includes("不存在"), missingFile.text);
  const newFrame = cli(["add-page", project, "--name", "无框页", "--file", "原型/填写报销单.html", "--frame", "另一个流程框"]);
  check("add-page --frame 写的框不存在时自动建框", newFrame.status === 0 && newFrame.stdout.includes("新流程框") &&
    manifestOf(project).流程框.map((f) => f.名称).join(",") === "报销流程,另一个流程框", newFrame.text);
  const twoFrames = cli(["new-page", project, "--name", "不知道放哪", "--no-sync"]);
  check("有多个流程框又不写框名时报错并列出框名", twoFrames.status !== 0 && twoFrames.text.includes("另一个流程框") &&
    !fs.existsSync(path.join(project, "原型/不知道放哪.html")), twoFrames.text);
  const rmPage = cli(["remove-page", project, "--page", "无框页"]);
  check("remove-page 移除页面并把空流程框一起删掉（文件还在）", rmPage.status === 0 &&
    manifestOf(project).流程框.map((f) => f.名称).join(",") === "报销流程" &&
    fs.existsSync(path.join(project, "原型/填写报销单.html")), rmPage.text);
  check("失败的 add-page / new-page 不修改清单", manifestOf(project).流程框[0].页面.length === 5);

  /* ④ edit-page：改箭头/颜色、删字段、分支、整数校验、保注释 */
  const edit1 = cli(["edit-page", project, "--page", "报销列表", "--arrow", "点击填写", "--title-color", "#F5222D", "--arrow-color", "#52C41A"]);
  check("edit-page 改箭头与颜色", edit1.status === 0 && edit1.stdout.includes("报销列表"), edit1.text);
  const editClear = cli(["edit-page", project, "--page", "报销列表", "--arrow", ""]);
  check("edit-page 空字符串删除字段", editClear.status === 0 && manifestOf(project).流程框[0].页面[0].箭头 === undefined,
    JSON.stringify(manifestOf(project).流程框[0].页面[0]));
  const editRe = cli(["edit-page", project, "--page", "报销列表", "--arrow", "点击填写"]);
  const editBranch = cli(["edit-page", project, "--page", "手机详情", "--branch-to", "报销列表", "--branch-text", "返回列表"]);
  const branchPage = manifestOf(project).流程框[0].页面.find((p) => p.名称 === "手机详情");
  check("edit-page 写回分支目标与文字", editRe.status === 0 && editBranch.status === 0 &&
    branchPage.分支[0].到 === "报销列表" && branchPage.分支[0].文字 === "返回列表",
    editBranch.text + JSON.stringify(branchPage));
  const editBadInt = cli(["edit-page", project, "--page", "报销列表", "--row", "abc"]);
  check("edit-page 拒绝非整数字段", editBadInt.status !== 0 && editBadInt.text.includes("整数"), editBadInt.text);
  const editMissing = cli(["edit-page", project, "--page", "不存在的页", "--arrow", "x"]);
  check("edit-page 拒绝不存在的页面", editMissing.status !== 0 && editMissing.text.includes("找不到页面"), editMissing.text);
  const m2 = manifestOf(project);
  const firstPage = m2.流程框[0].页面[0];
  check("edit-page 最终字段正确且未改行/注释保留",
    firstPage.箭头 === "点击填写" && firstPage.标题色 === "#F5222D" && firstPage.箭头文字色 === "#52C41A" &&
      fs.readFileSync(manifestFile, "utf8").includes("状态卡：同一份页面按地址参数多出一张卡"), JSON.stringify(firstPage));

  /* ④b move-page：同框调顺序、跨框挪动（目标框不存在会自动建、源框空了会删）、挪到最前、字段跟着走 */
  const orderOf = () => manifestOf(project).流程框.map((f) => f.名称 + "[" + f.页面.map((p) => p.名称).join(",") + "]").join(" ");
  const mv = (page, args) => cli(["move-page", project, "--page", page].concat(args, ["--no-sync"]));
  const mv1 = mv("手机详情", ["--after", "报销列表"]);
  check("move-page --after：同框挪到某页后面", mv1.status === 0 &&
    orderOf() === "报销流程[报销列表,手机详情,填写报销单,填写完成,费用总览]", mv1.text + orderOf());
  const mv2 = mv("费用总览", ["--frame", "统计流程"]);
  check("move-page --frame：挪到别的框，框不存在会自动建", mv2.status === 0 &&
    orderOf() === "报销流程[报销列表,手机详情,填写报销单,填写完成] 统计流程[费用总览]", mv2.text + orderOf());
  const mv3 = mv("填写完成", ["--after", "费用总览"]);
  const mv4 = mv("填写完成", ["--to-top"]);
  check("move-page 跨框 --after 与同框 --to-top", mv3.status === 0 && mv4.status === 0 &&
    orderOf() === "报销流程[报销列表,手机详情,填写报销单] 统计流程[填写完成,费用总览]", mv3.text + mv4.text + orderOf());
  const mv5 = mv("费用总览", ["--after", "填写报销单"]);
  const mv6 = mv("填写完成", ["--after", "费用总览"]);
  check("move-page 挪回原框后，空掉的框被删掉", mv5.status === 0 && mv6.status === 0 &&
    orderOf() === "报销流程[报销列表,手机详情,填写报销单,费用总览,填写完成]", mv5.text + mv6.text + orderOf());
  const movedDone = manifestOf(project).流程框[0].页面.find((p) => p.名称 === "填写完成");
  const movedPhone = manifestOf(project).流程框[0].页面.find((p) => p.名称 === "手机详情");
  check("move-page 挪动后字段不变（query 状态、箭头、分支）",
    movedDone.文件 === "原型/填写报销单.html?scene=done" && movedDone.箭头 === "返回列表" &&
    movedPhone.分支[0].到 === "报销列表" && movedPhone.箭头 === "提交完成", JSON.stringify([movedDone, movedPhone]));
  const orderBefore = orderOf();
  const mvNoOpt = mv("报销列表", []), mvSelf = mv("报销列表", ["--after", "报销列表"]), mvMissing = mv("不存在的页", ["--to-top"]);
  const mvBoth = mv("报销列表", ["--after", "费用总览", "--to-top"]);
  check("move-page 参数不对时报错且不改清单",
    mvNoOpt.status !== 0 && mvNoOpt.text.includes("要写且只写一个") && mvSelf.status !== 0 && mvSelf.text.includes("它自己") &&
    mvMissing.status !== 0 && mvMissing.text.includes("找不到页面") && mvBoth.status !== 0 && orderOf() === orderBefore,
    [mvNoOpt, mvSelf, mvMissing, mvBoth].map((x) => x.text).join(" | "));

  /* ④c new-annotation：只含数据块的标注文件 + 顺手挂到页面；挂不上不留孤儿文件 */
  const ann = cli(["new-annotation", project, "--name", "报销列表-标注", "--page", "报销列表"]);
  const annFile = path.join(project, "标注/报销列表-标注.html");
  const annText = fs.existsSync(annFile) ? fs.readFileSync(annFile, "utf8") : "";
  check("new-annotation 生成只含数据块的标注并挂到页面",
    ann.status === 0 && annText.includes('<script src="../资源/标注渲染.js"></script>') &&
    annText.includes('<link rel="stylesheet" href="../资源/标注样式.css">') && !annText.includes("<style>") &&
    /window\.标注数据 = \{[\s\S]*\n\};/.test(annText) && annText.includes("<title>报销列表 交互标注</title>") &&
    manifestOf(project).流程框[0].页面.find((p) => p.名称 === "报销列表").标注 === "标注/报销列表-标注.html", ann.text + annText.slice(0, 200));
  const annDup = cli(["new-annotation", project, "--name", "报销列表-标注"]);
  const annBad = cli(["new-annotation", project, "--name", "孤儿-标注", "--page", "不存在的页"]);
  check("new-annotation 不覆盖已有标注；--page 找不到时报错并撤掉刚写的文件",
    annDup.status !== 0 && annDup.text.includes("已存在") && annBad.status !== 0 && annBad.text.includes("找不到页面") &&
    !fs.existsSync(path.join(project, "标注/孤儿-标注.html")), annDup.text + annBad.text);

  /* ④d remove-page --delete-file：同一个页面文件还挂着别的卡（状态卡）时拒绝 */
  const extra = cli(["add-page", project, "--name", "草稿态", "--file", "原型/填写报销单.html?scene=draft", "--after", "填写完成", "--no-sync"]);
  const rmRefused = cli(["remove-page", project, "--page", "填写报销单", "--delete-file"]);
  check("remove-page --delete-file：页面文件还被别的卡引用时拒绝",
    extra.status === 0 && rmRefused.status !== 0 && rmRefused.text.includes("还被这些卡引用") && rmRefused.text.includes("填写完成") &&
    fs.existsSync(path.join(project, "原型/填写报销单.html")) && orderOf().includes("填写完成,草稿态"),
    extra.text + rmRefused.text);
  const rmExtra = cli(["remove-page", project, "--page", "草稿态", "--no-sync"]);
  const tmpPage = cli(["new-page", project, "--name", "临时页", "--frame", "报销流程", "--no-sync"]);
  const rmTmp = cli(["remove-page", project, "--page", "临时页", "--delete-file", "--no-sync"]);
  check("remove-page 不带 --delete-file 时文件还在；带了就连文件一起删",
    rmExtra.status === 0 && tmpPage.status === 0 && rmTmp.status === 0 && !fs.existsSync(path.join(project, "原型/临时页.html")) &&
    fs.existsSync(path.join(project, "原型/填写报销单.html")) &&
    orderOf() === "报销流程[报销列表,手机详情,填写报销单,费用总览,填写完成]", rmExtra.text + rmTmp.text + orderOf());
  const rmMissing = cli(["remove-page", project, "--page", "不存在的页"]);
  check("remove-page 找不到页面时报错", rmMissing.status !== 0 && rmMissing.text.includes("找不到页面"), rmMissing.text);

  /* ⑤ 重复新建拒绝、不覆盖已有页面；同名的 .page.js 还在时提示先 upgrade */
  const beforeReject = fs.readFileSync(path.join(project, "原型/报销列表.html"), "utf8");
  const dupNew = cli(["new-page", project, "--name", "报销列表", "--no-sync"]);
  check("new-page 拒绝覆盖同名页面", dupNew.status !== 0 && fs.readFileSync(path.join(project, "原型/报销列表.html"), "utf8") === beforeReject,
    dupNew.text);
  const legacyPage = path.join(project, "原型/老页.page.js");
  fs.writeFileSync(legacyPage, "window.画布页面 = { 名称: '老页', 尺寸: '1440x900', 根: { 标签: 'div', 文本: 'x' } };\n", "utf8");
  const dupLegacy = cli(["new-page", project, "--name", "老页", "--no-sync"]);
  check("new-page 遇到同名的 .page.js：不建 HTML，提示先运行 upgrade",
    dupLegacy.status !== 0 && dupLegacy.text.includes("upgrade") && !fs.existsSync(path.join(project, "原型/老页.html")), dupLegacy.text);
  try { fs.unlinkSync(legacyPage); } catch (err) { /* 清理测试夹具 */ }

  /* ⑥ verify 全链路（同步 + 体检 + 构建 + 增量快照），--json 只输出机器可读汇总 */
  const ver = cli(["verify", project, "--json"]);
  let summary = null;
  try { summary = JSON.parse(ver.stdout); } catch (err) { summary = null; }
  check("verify --json 输出可解析汇总且全部步骤通过",
    ver.status === 0 && summary && summary.ok === true &&
    summary.steps.map((s) => s.name).join(",") === "同步索引,体检,构建布局,增量快照" &&
    summary.steps.every((s) => s.ok === true), ver.stdout + ver.stderr);
  check("verify 生成快照文件与布局产物",
    fs.existsSync(path.join(project, "快照/_webp/原型/报销列表.webp")) &&
    fs.existsSync(path.join(project, "快照/_webp/原型/费用总览.webp")) &&
    fs.existsSync(path.join(project, "快照/快照记录.json")) &&
    fs.existsSync(path.join(project, "构建/布局.js")), "缺少快照或构建产物");
  check("verify --json 的 render 段给出总览图和每张卡的快照路径（5 页 + 1 份标注，文件都在）",
    summary.render && typeof summary.render.画布图 === "string" && /画布总览\.jpg$/.test(summary.render.画布图) &&
    fs.existsSync(summary.render.画布图) && summary.render.快照.length === 6 && summary.render.缺快照.length === 0 &&
    summary.render.快照.every((f) => fs.existsSync(f)) && summary.render.新截快照.length === 6 &&
    summary.steps[3].新截.length === summary.render.新截快照.length &&
    summary.steps[1].问题 && summary.steps[1].汇总 && summary.steps[1].汇总.错误 === 0, JSON.stringify(summary.render));
  check("第一次 verify：构建布局和快照都真跑了（不是跳过）", summary.steps[2].skipped !== true && summary.steps[3].skipped !== true,
    JSON.stringify(summary.steps));

  /* ⑥b 零改动再跑一次：布局产物还新、快照记录没变 → 不开浏览器，两步都是 skipped，结果照样 ok */
  const ver2 = cli(["verify", project, "--json"]);
  let summary2 = null;
  try { summary2 = JSON.parse(ver2.stdout); } catch (err) { summary2 = null; }
  check("零改动第二次 verify：构建与快照两步跳过（不开浏览器），仍通过",
    ver2.status === 0 && summary2 && summary2.ok === true && summary2.steps[2].skipped === true && summary2.steps[3].skipped === true &&
    summary2.steps[3].新截.length === 0 && summary2.render.新截快照.length === 0 && fs.existsSync(summary2.render.画布图) &&
    fs.statSync(path.join(project, "快照/画布总览.jpg")).mtimeMs >= fs.statSync(path.join(project, "构建/布局.js")).mtimeMs,
    ver2.stdout.slice(0, 1500) + ver2.stderr);
  check("零改动第二次 verify 比第一次快（没开浏览器）", summary2 && summary2.ms < summary.ms,
    summary2 && summary ? summary2.ms + "ms vs " + summary.ms + "ms" : "");
  const verHuman = cli(["verify", project]);
  check("verify 人读输出提醒先看图再交付", verHuman.status === 0 && verHuman.stdout.includes("先看图") && verHuman.stdout.includes("跳过"),
    verHuman.text.slice(0, 400));
  /* 改一个页面再 verify：页面指纹变了 → 只重截这一张，render.新截快照 只列它 */
  const listPage = path.join(project, "原型/报销列表.html");
  fs.writeFileSync(listPage, fs.readFileSync(listPage, "utf8").replace("<title>报销列表</title>", "<title>报销列表（改）</title>"), "utf8");
  const ver3 = cli(["verify", project, "--json"]);
  let summary3 = null;
  try { summary3 = JSON.parse(ver3.stdout); } catch (err) { summary3 = null; }
  check("改了一页再 verify：只重截这一页，其余跳过",
    ver3.status === 0 && summary3 && summary3.ok === true && summary3.steps[3].新截.length === 1 &&
    /报销列表\.webp$/.test(summary3.render.新截快照[0] || "") && summary3.steps[3].跳过 === 5,
    ver3.stdout.slice(0, 600) + ver3.stderr);
  const ver4 = cli(["verify", project, "--json"]);
  let summary4 = null;
  try { summary4 = JSON.parse(ver4.stdout); } catch (err) { summary4 = null; }
  check("verify 结束时布局产物是新的、总览图不比它旧：紧跟着再跑一次仍然全跳过",
    ver4.status === 0 && summary4 && summary4.ok === true && summary4.steps[2].skipped === true && summary4.steps[3].skipped === true &&
    fs.statSync(path.join(project, "快照/画布总览.jpg")).mtimeMs >= fs.statSync(path.join(project, "构建/布局.js")).mtimeMs,
    ver4.stdout.slice(0, 600));

  /* ⑥c render：只出总览图 + 列快照路径，不重新截图 */
  const shotBefore = fs.statSync(path.join(project, "快照/快照记录.json")).mtimeMs;
  const ren = cli(["render", project, "--json"]);
  let renderJson = null;
  try { renderJson = JSON.parse(ren.stdout); } catch (err) { renderJson = null; }
  check("render --json：布局沿用、总览图在、每张卡的快照路径齐、快照记录没被重写",
    ren.status === 0 && renderJson && renderJson.ok === true && renderJson.布局 === "沿用 构建/布局.js" &&
    renderJson.总览 && renderJson.总览.卡 === 6 && fs.existsSync(renderJson.画布图) && renderJson.快照.length === 6 &&
    fs.statSync(path.join(project, "快照/快照记录.json")).mtimeMs === shotBefore,
    ren.text.slice(0, 400) + JSON.stringify(renderJson && renderJson.总览));
  const renHuman = cli(["render", project]);
  check("render 人读输出（6 张卡 = 5 页 + 1 份标注）", renHuman.status === 0 && renHuman.stdout.includes("画布总览") && renHuman.stdout.includes("6 张卡"), renHuman.text);

  /* ⑥d 只动了布局（挪了一页）：构建在 Node 里重排（不开浏览器）；页面没变、没有要截的，但总览图比布局产物旧了——
         快照那一步开一次浏览器只为出图（新截 0 张、跳过 6 张），总览挂在「增量快照」这一步 */
  const mvTop = cli(["move-page", project, "--page", "填写完成", "--to-top", "--no-sync"]);
  const overviewFile = path.join(project, "快照/画布总览.jpg");
  const ovBefore = fs.statSync(overviewFile).mtimeMs;
  const ver5 = cli(["verify", project, "--json"]);
  let summary5 = null;
  try { summary5 = JSON.parse(ver5.stdout); } catch (err) { summary5 = null; }
  check("只动布局再 verify：构建在 Node 里重排，快照那一步只开浏览器出总览图（不重截），总览图比布局产物新",
    mvTop.status === 0 && ver5.status === 0 && summary5 && summary5.ok === true && summary5.steps[2].skipped !== true && summary5.steps[2].ok === true &&
      summary5.steps[2].卡片 === 6 && !summary5.steps[2].总览 &&
      summary5.steps[3].skipped !== true && summary5.steps[3].新截.length === 0 && summary5.steps[3].跳过 === 6 &&
      summary5.steps[3].总览 && summary5.steps[3].总览.卡 === 6 && !summary5.steps[3].总览.失败 &&
      fs.statSync(overviewFile).mtimeMs > ovBefore &&
      fs.statSync(overviewFile).mtimeMs >= fs.statSync(path.join(project, "构建/布局.js")).mtimeMs,
    ver5.text.slice(0, 600) + JSON.stringify(summary5 && summary5.steps.slice(2)));
  cli(["move-page", project, "--page", "填写完成", "--after", "费用总览", "--no-sync"]);
  const planOnly = cli(["snapshot", project, "--plan", "--no-sync"]);
  check("截图脚本 --plan 只算不截：打一行快照计划", planOnly.status === 0 && planOnly.stdout.includes("快照计划 ") &&
    /"可跳过":(true|false)/.test(planOnly.stdout) && !planOnly.stdout.includes("本次新截"), planOnly.text.slice(0, 300));

  const snapshotCmd = cli(["snapshot", project, "--only", "报销列表", "--no-sync"]);
  check("snapshot 子命令转发增量捕获参数", snapshotCmd.status === 0 && snapshotCmd.stdout.includes("报销列表"), snapshotCmd.text);

  /* ⑦ 存量 .page.js 的体检：组件没登记报错（转不成 HTML，upgrade 会跳过）；.page.js 与同名 HTML 不能共存；剩下的 .page.js 记成提示 */
  const badPage = path.join(project, "原型/坏声明.page.js");
  const conflictJs = path.join(project, "原型/冲突页.page.js");
  const conflictHtml = path.join(project, "原型/冲突页.html");
  fs.writeFileSync(badPage, "window.画布页面 = { 名称: '坏声明', 尺寸: '1440x900', 根: { 组件: '不存在组件' } };\n", "utf8");
  fs.writeFileSync(conflictJs, "window.画布页面 = { 名称: '冲突页', 尺寸: '1440x900', 根: { 标签: 'div', 文本: 'x' } };\n", "utf8");
  fs.writeFileSync(conflictHtml, "<!DOCTYPE html><html data-page-size=\"1440x900\"><body>x</body></html>", "utf8");
  const badLint = cli(["lint", project, "--json"]);
  let lintReport = null;
  try { lintReport = JSON.parse(badLint.stdout); } catch (err) { lintReport = null; }
  const lintMsgs = lintReport ? lintReport.问题.map((x) => x.信息).join("\n") : "";
  const broken = lintReport ? lintReport.问题.filter((p) => p.规则 === "page.pagejs-broken") : [];
  check("体检拦住存量 .page.js 里没登记的组件（错误）和 .page.js/HTML 同名冲突（错误），剩下的 .page.js 记成提示",
    badLint.status !== 0 && lintReport && lintReport.版本 === 4 && lintMsgs.includes("组件没登记：不存在组件") && lintMsgs.includes("不能共存") &&
      broken.length === 1 && broken[0].文件 === "原型/坏声明.page.js" && broken[0].级别 === "错误" &&
      lintReport.问题.some((p) => p.规则 === "page.dual-form" && p.级别 === "错误" && /冲突页\.page\.js$/.test(p.文件)) &&
      lintReport.问题.some((p) => p.规则 === "page.pagejs" && p.级别 === "提示"),
    badLint.text.slice(0, 500));
  for (const f of [badPage, conflictJs, conflictHtml]) { try { fs.unlinkSync(f); } catch (err) { /* 清理测试夹具 */ } }
  const cleanLint = cli(["lint", project, "--json"]);
  check("体检清理夹具后通过", cleanLint.status === 0, cleanLint.text.slice(0, 300));

  /* ⑦b 体检的问题结构（2.3）：级别 / 类别 / 规则 / 文件 / 行 / 列 / 信息。
     HTML 页上的笔误（补足清单第 3 条）都要报出来，行 / 列 指到源码里的位置：
     套件参数拼错、不在可选值里、放错插槽（错误）；data-go 目标不存在（错误）；未知图标名、写死色值、非令牌字号（警告） */
  const badField = path.join(project, "原型/坏字段.html");
  fs.writeFileSync(badField, [
    "<!DOCTYPE html>",
    '<html lang="zh-CN" data-zcode-design data-page-name="坏字段" data-page-size="1440x900">',
    '<head><meta charset="UTF-8">',
    '<link rel="stylesheet" href="组件/公共/令牌.css">',
    '<link rel="stylesheet" href="组件/公共/基础.css">',
    '<link rel="stylesheet" href="../资源/套件/套件.css">',
    '<script src="组件/公共/菜单.js"></script>',
    "</head>",
    "<body>",
    '<x-shell active="首页" data-note="shell">',
    '  <x-page-head titel="坏字段" data-note="page-head"></x-page-head>',
    '  <x-card title="坏卡片" data-note="card">',
    '    <x-row gap="7" data-note="row">',
    '      <button class="btn" data-go="没有这个路由" data-icon="没有这个图标" style="color: #ff0000; font-size: 13px">x</button>',
    "    </x-row>",
    '    <span slot="nope">放错插槽</span>',
    "  </x-card>",
    "</x-shell>",
    "</body>",
    "</html>",
    "",
  ].join("\n"), "utf8");
  const lint2 = cli(["lint", project, "--json"]);
  let rep2 = null;
  try { rep2 = JSON.parse(lint2.stdout); } catch (err) { rep2 = null; }
  const probs = rep2 ? rep2.问题 : [];
  const byRule = (rule) => probs.filter((p) => p.规则 === rule);
  const 指到源码 = (p, 行, 列) => p && p.文件 === "原型/坏字段.html" && p.行 === 行 && (列 === undefined || p.列 === 列);
  check("体检问题带 级别/类别/规则/文件/行/列/信息；套件规则的问题 行/列 指到源码里的位置",
    rep2 && probs.length >= 6 && probs.every((p) => ["错误", "警告", "提示"].includes(p.级别) && typeof p.类别 === "string" &&
      typeof p.规则 === "string" && typeof p.文件 === "string" && typeof p.信息 === "string" && p.信息.length > 0) &&
      probs.filter((p) => p.规则.indexOf("kit.") === 0).every((p) => (p.行 === null && p.列 === null) || (Number.isInteger(p.行) && Number.isInteger(p.列))) &&
      probs.filter((p) => p.类别 === "死链与死路由").every((p) => Number.isInteger(p.行)) &&
      byRule("kit.attr-unknown").length === 1 && 指到源码(byRule("kit.attr-unknown")[0], 11, 16) && byRule("kit.attr-unknown")[0].级别 === "错误" &&
      byRule("kit.attr-unknown")[0].信息.includes("titel") && byRule("kit.attr-unknown")[0].信息.includes("title"),
    lint2.text.slice(0, 900));
  check("HTML 页的笔误（错误）：套件参数拼错、gap 不在档位里、放错插槽、data-go 目标不存在（page.data-go）、用了 data-go 没引入 跳转.js（page.go-script）",
    byRule("kit.attr-enum").length === 1 && 指到源码(byRule("kit.attr-enum")[0], 13) && byRule("kit.attr-enum")[0].信息.includes('gap="7"') &&
      byRule("kit.slot-unknown").length === 1 && 指到源码(byRule("kit.slot-unknown")[0], 16) && byRule("kit.slot-unknown")[0].信息.includes("nope") &&
      byRule("page.data-go").length === 1 && 指到源码(byRule("page.data-go")[0], 14) && byRule("page.data-go")[0].信息.includes("没有这个路由") &&
      byRule("page.data-go")[0].类别 === "死链与死路由" && byRule("page.go-script").length === 1 && byRule("page.go-script")[0].级别 === "错误" &&
      [byRule("kit.attr-enum")[0], byRule("kit.slot-unknown")[0], byRule("page.data-go")[0]].every((p) => p && p.级别 === "错误"),
    JSON.stringify(probs));
  check("未知图标名、写死色值、非令牌字号是警告（不拦交付，但每条都指到行列）",
    byRule("icon.unknown").length === 1 && byRule("icon.unknown")[0].级别 === "警告" && 指到源码(byRule("icon.unknown")[0], 14) &&
      byRule("style.color").length === 1 && byRule("style.color")[0].级别 === "警告" && byRule("style.color")[0].信息.includes("#ff0000") &&
      byRule("style.font-size").length === 1 && byRule("style.font-size")[0].级别 === "警告" && byRule("style.font-size")[0].信息.includes("13px") &&
      lint2.status !== 0 && rep2.汇总 && rep2.汇总.错误 === probs.filter((p) => p.级别 === "错误").length &&
      rep2.汇总.警告 === probs.filter((p) => p.级别 === "警告").length,
    JSON.stringify(probs));

  /* ⑦b2 标签结构与数据块：自闭合 / 没闭合 / 多余的闭标签 / 标签没结束（错误）；数据块字段拼错、缺必填（错误，指到块里那一行） */
  const badHtml = path.join(project, "原型/坏写法.html");
  const badTag = path.join(project, "原型/坏标签.html");
  fs.writeFileSync(badHtml, [
    "<!DOCTYPE html>",
    '<html lang="zh-CN" data-zcode-design data-page-name="坏写法" data-page-size="1440x900">',
    '<head><meta charset="UTF-8"></head>',
    "<body>",
    '<x-col gap="2"/>',
    "<div><span>没闭合",
    "</div>",
    "</span>",
    '<x-table src="#成员数据" data-note="t"></x-table>',
    '<script type="application/json" id="成员数据">',
    '{ "columns": [ { "title": "成员", "keyy": "name" } ], "rowss": [] }',
    "</script>",
    "</body>",
    "</html>",
    "",
  ].join("\n"), "utf8");
  fs.writeFileSync(badTag, '<!DOCTYPE html>\n<html data-page-size="1440x900">\n<head><meta charset="UTF-8"></head>\n<body>\n<div class="x>\n<p>标签没结束\n</body>\n</html>\n', "utf8");
  const lint3 = cli(["lint", project, "--json"]);
  let rep3 = null;
  try { rep3 = JSON.parse(lint3.stdout); } catch (err) { rep3 = null; }
  const probs3 = rep3 ? rep3.问题 : [];
  const r3 = (rule) => probs3.filter((p) => p.规则 === rule);
  const 结构 = ["html.self-closing", "html.unclosed", "html.stray-close", "html.tag-unterminated"];
  check("标签结构的笔误是错误，指到行列：自闭合 <x-col/>、没闭合的 <span>、多余的 </span>、没结束的标签",
    结构.every((k) => r3(k).length === 1 && r3(k)[0].级别 === "错误") &&
      r3("html.self-closing")[0].行 === 5 && r3("html.self-closing")[0].列 === 1 && r3("html.self-closing")[0].文件 === "原型/坏写法.html" &&
      r3("html.unclosed")[0].行 === 6 && r3("html.unclosed")[0].信息.includes("span") &&
      r3("html.stray-close")[0].行 === 8 && r3("html.stray-close")[0].信息.includes("span") &&
      r3("html.tag-unterminated")[0].行 === 5 && r3("html.tag-unterminated")[0].文件 === "原型/坏标签.html",
    JSON.stringify(probs3.filter((p) => 结构.indexOf(p.规则) !== -1)));
  check("数据块里字段拼错 / 缺必填字段是错误，位置落在数据块里",
    r3("kit.data-field-unknown").length === 2 && r3("kit.data-field-required").length === 2 &&
      r3("kit.data-field-unknown").every((p) => p.级别 === "错误" && p.行 === 11 && p.信息.includes("#成员数据")) &&
      r3("kit.data-field-unknown").map((p) => p.信息).join("|").includes("keyy") && r3("kit.data-field-unknown").map((p) => p.信息).join("|").includes("rowss") &&
      r3("kit.data-field-required").map((p) => p.信息).join("|").includes("rows") && r3("kit.data-field-required").every((p) => p.行 === 10),
    JSON.stringify(probs3.filter((p) => p.规则.indexOf("kit.data") === 0)));
  for (const f of [badField, badHtml, badTag]) { try { fs.unlinkSync(f); } catch (err) { /* 清理测试夹具 */ } }
  const cleanLint2 = cli(["lint", project, "--json"]);
  check("清掉 HTML 笔误夹具后体检通过", cleanLint2.status === 0, cleanLint2.text.slice(0, 300));

  /* ⑦c 体检不通过时 verify：体检步骤带全部问题，后面的步骤记成没跑，退出码 1 */
  fs.writeFileSync(badField, '<!DOCTYPE html>\n<html data-page-size="1440x900">\n<body>\n<x-card gap="7"></x-card>\n</body>\n</html>\n', "utf8");
  const verBad = cli(["verify", project, "--json"]);
  let summaryBad = null;
  try { summaryBad = JSON.parse(verBad.stdout); } catch (err) { summaryBad = null; }
  check("verify 遇到体检错误：退出码 1，体检步骤带完整问题数组，构建和快照记成没跑",
    verBad.status === 1 && summaryBad && summaryBad.ok === false && summaryBad.steps[0].ok === true &&
      summaryBad.steps[1].ok === false && Array.isArray(summaryBad.steps[1].问题) && summaryBad.steps[1].问题.length >= 1 &&
      summaryBad.steps[1].问题.some((p) => p.规则 === "kit.attr-unknown" && p.行 === 4) && typeof summaryBad.steps[1].错误 === "string" &&
      summaryBad.steps[1].错误.includes("坏字段.html:4") && summaryBad.steps[2].skipped === true && summaryBad.steps[2].ok === false &&
      summaryBad.steps[3].skipped === true && summaryBad.steps[3].ok === false, verBad.text.slice(0, 700));
  try { fs.unlinkSync(badField); } catch (err) { /* 清理测试夹具 */ }
  const verOk = cli(["verify", project, "--json"]);
  check("清掉坏文件后 verify 恢复通过", verOk.status === 0, verOk.text.slice(0, 300));

  /* ⑦c2 体检错误很多时：--json 里一条不少，每条带文件和行（以前只留输出末 6 行） */
  const dead = [];
  for (let i = 1; i <= 10; i += 1) {
    const f = under(project, "原型/坏链接" + i + ".html");
    fs.writeFileSync(f, '<!DOCTYPE html><html data-page-size="1440x900"><body>\n<a href="不存在的页面' + i + '.html">x</a>\n</body></html>\n', "utf8");
    dead.push(f);
  }
  const verMany = cli(["verify", project, "--json"]);
  let summaryMany = null;
  try { summaryMany = JSON.parse(verMany.stdout); } catch (err) { summaryMany = null; }
  const linkProblems = summaryMany ? summaryMany.steps[1].问题.filter((p) => /坏链接\d+\.html$/.test(p.文件) && p.信息.includes("不存在的页面")) : [];
  check("10 条体检错误在 verify --json 里一条不少，每条带文件和行号",
    verMany.status === 1 && linkProblems.length === 10 && linkProblems.every((p) => p.行 === 2 && p.级别 === "错误" && p.列 === null) &&
    summaryMany.steps[1].汇总.错误 >= 10 && /体检错误 \d+ 条/.test(summaryMany.steps[1].错误), JSON.stringify(linkProblems.slice(0, 3)));
  for (const f of dead) { try { fs.unlinkSync(f); } catch (err) { /* 清理测试夹具 */ } }

  /* ⑦d 缺 Playwright 的机器：同步、体检、构建照常（构建在 Node 里算，不用浏览器）；只有快照那一步跳过并给出安装命令，
         verify 不算失败；没有总览图时 render.画布图 是 null；render 命令给出原因、退出码 1 */
  const plain = path.join(WORK, "没装浏览器");
  const withNoPlaywright = (args) => {
    const saved = process.env.NODE_OPTIONS;
    process.env.NODE_OPTIONS = ((saved ? saved + " " : "") + NO_PLAYWRIGHT).trim();
    try { return cli(args); } finally {
      if (saved === undefined) delete process.env.NODE_OPTIONS; else process.env.NODE_OPTIONS = saved;
    }
  };
  const plainNew = cli(["new", plain, "--title", "无浏览器", "--no-sync"]);
  const plainPage = cli(["new-page", plain, "--name", "设置", "--frame", "主流程", "--no-sync"]);
  const noPw = withNoPlaywright(["verify", plain, "--json"]);
  let noPwJson = null;
  try { noPwJson = JSON.parse(noPw.stdout); } catch (err) { noPwJson = null; }
  check("缺 Playwright 时 verify：同步、体检、构建照常（构建在 Node 里算，产物照出），只有快照跳过并提示安装命令，仍算通过",
    plainNew.status === 0 && plainPage.status === 0 && noPw.status === 0 && noPwJson && noPwJson.ok === true &&
      noPwJson.steps[0].ok === true && noPwJson.steps[0].skipped !== true && noPwJson.steps[1].ok === true && noPwJson.steps[1].skipped !== true &&
      noPwJson.steps[2].skipped !== true && noPwJson.steps[2].ok === true && noPwJson.steps[2].卡片 === 2 &&
      noPwJson.steps[3].skipped === true && noPwJson.steps[3].ok === true && noPwJson.steps[3].原因.includes("Playwright") &&
      noPwJson.steps[3].原因.includes("npx playwright install") &&
      fs.existsSync(path.join(plain, "构建/布局.js")) && !fs.existsSync(path.join(plain, "快照")) &&
      noPwJson.render.画布图 === null && noPwJson.render.快照.length === 0 && noPwJson.render.缺快照.length === 2,
    plainNew.text.slice(0, 200) + plainPage.text.slice(0, 200) + noPw.text.slice(0, 700) + JSON.stringify(noPwJson && noPwJson.steps.slice(2)));
  const noPwHuman = withNoPlaywright(["verify", plain]);
  check("缺 Playwright 时人读输出写明跳过原因", noPwHuman.status === 0 && noPwHuman.stdout.includes("跳过") &&
    noPwHuman.stdout.includes("npx playwright install"), noPwHuman.text.slice(0, 500));
  const noPwRender = withNoPlaywright(["render", plain, "--json"]);
  let noPwRenderJson = null;
  try { noPwRenderJson = JSON.parse(noPwRender.stdout); } catch (err) { noPwRenderJson = null; }
  check("缺 Playwright 时 render：退出码 1，--json 里 ok 为 false 并带原因",
    noPwRender.status === 1 && noPwRenderJson && noPwRenderJson.ok === false && noPwRenderJson.原因.includes("Playwright"),
    noPwRender.text.slice(0, 400));
  const pwBack = cli(["verify", plain, "--json"]);
  check("装了 Playwright 的同一个项目随后正常出图", pwBack.status === 0 && fs.existsSync(path.join(plain, "快照/画布总览.jpg")) &&
    fs.existsSync(path.join(plain, "构建/布局.js")), pwBack.text.slice(0, 400));

  /* ⑦e 用户改动日志（2.3）：拼页面每次保存记在项目根 页面改动.js；体检逐条核对——生效的不报、被覆盖是错误（user.edit-lost）、
         元素 / 文件找不到是警告（user.edit-missing）、已放弃的不核；页面索引带每页还在生效的条数；changes 列出来、--drop 标成已放弃。
         日志条目照拼页面保存时记的样子手写：#1 在页面上改了（生效）、#2 没落到页面上（被覆盖）、#3 元素没了、#4 文件没了、#5 已放弃 */
  const 补丁 = require("../assets/template/资源/页面补丁.js");
  const noneLog = cli(["changes", project]);
  const homeFile = under(plain, "原型/首页.html");
  fs.writeFileSync(homeFile, fs.readFileSync(homeFile, "utf8").replace(/title="[^"]*" data-note="page-head"/, 'title="报销首页" data-note="page-head"'), "utf8");
  const 条 = [
    { 编号: 1, 文件: "原型/首页.html", 标识: "data-note:page-head", 标签: "x-page-head", 行: 13, 字段: "属性:title", 原值: "无浏览器", 新值: "报销首页", 时间: "2026-12-17 10:00", 次数: 1, 状态: "生效" },
    { 编号: 2, 文件: "原型/首页.html", 标识: "data-note:content", 标签: "x-card", 行: 14, 字段: "样式类", 原值: "", 新值: "x-card--plain", 时间: "2026-12-17 10:01", 次数: 1, 状态: "生效" },
    { 编号: 3, 文件: "原型/首页.html", 标识: "data-note:nope", 标签: "x-card", 行: 14, 字段: "属性:title", 原值: "页面内容", 新值: "内容", 时间: "2026-12-17 10:02", 次数: 1, 状态: "生效" },
    { 编号: 4, 文件: "原型/没有的页.html", 标识: "data-note:x", 标签: "div", 行: 1, 字段: "文本", 段: 0, 原值: "a", 新值: "b", 时间: "2026-12-17 10:03", 次数: 1, 状态: "生效" },
    { 编号: 5, 文件: "原型/首页.html", 标识: "data-note:shell", 标签: "x-shell", 行: 12, 字段: "属性:active", 原值: "首页", 新值: "别的", 时间: "2026-12-17 10:04", 次数: 1, 状态: "已放弃" },
  ];
  fs.writeFileSync(under(plain, "页面改动.js"), 补丁.日志文本({ 改动: 条 }), "utf8");
  const listChanges = cli(["changes", plain]);
  const lintLog = cli(["lint", plain, "--json"]);
  let repLog = null;
  try { repLog = JSON.parse(lintLog.stdout); } catch (err) { repLog = null; }
  const probsLog = repLog ? repLog.问题 : [];
  const userProbs = probsLog.filter((p) => String(p.规则 || "").indexOf("user.") === 0);
  const lost = userProbs.filter((p) => p.规则 === "user.edit-lost");
  const missing = userProbs.filter((p) => p.规则 === "user.edit-missing");
  check("没有 页面改动.js 的项目：changes 说还没有人在拼页面里改过",
    noneLog.status === 0 && noneLog.stdout.includes("没有 页面改动.js"), noneLog.text.slice(0, 300));
  check("changes 列出还在生效的改动（已放弃的不列），带文件、行、标识、字段、原值 → 新值",
    listChanges.status === 0 && listChanges.stdout.includes("用户改动 4 条") && listChanges.stdout.includes("#1") && listChanges.stdout.includes("原型/首页.html:13") &&
      listChanges.stdout.includes("data-note:page-head") && listChanges.stdout.includes("属性:title：无浏览器  →  报销首页") && listChanges.stdout.includes("#4") &&
      !listChanges.stdout.includes("#5") && listChanges.stdout.includes("--drop"), listChanges.text.slice(0, 500));
  check("体检逐条核对用户改动：被覆盖是错误（user.edit-lost，指到那一行）、元素 / 文件找不到是警告（user.edit-missing）、生效的和已放弃的不报",
    lintLog.status !== 0 && lost.length === 1 && lost[0].文件 === "原型/首页.html" && lost[0].行 === 14 && lost[0].级别 === "错误" && lost[0].类别 === "用户改动" &&
      lost[0].信息.includes("样式类") && lost[0].信息.includes("被覆盖") && lost[0].信息.includes("--drop 2") &&
      missing.length === 2 && missing.every((p) => p.级别 === "警告") && missing.some((p) => p.文件 === "原型/首页.html" && p.行 === 14 && p.信息.includes("元素找不到了")) &&
      missing.some((p) => p.文件 === "原型/没有的页.html" && p.信息.includes("文件不存在")) && userProbs.length === 3 &&
      probsLog.filter((p) => p.类别 === "用户改动").length === 3,
    JSON.stringify(userProbs));
  const verLog = cli(["verify", plain, "--json"]);
  let summaryLog = null;
  try { summaryLog = JSON.parse(verLog.stdout); } catch (err) { summaryLog = null; }
  const idxLog = indexOf(plain);
  check("用户改动被覆盖时 verify 退出码 1：体检步骤带这条错误并指到文件行；页面索引里带上每页还在生效的改动数",
    verLog.status === 1 && summaryLog && summaryLog.ok === false && summaryLog.steps[1].ok === false &&
      summaryLog.steps[1].问题.some((p) => p.规则 === "user.edit-lost" && p.行 === 14) && summaryLog.steps[1].错误.includes("原型/首页.html:14") &&
      summaryLog.steps[2].skipped === true && !!idxLog.改动 && idxLog.改动["原型/首页.html"] === 3 && idxLog.改动["原型/没有的页.html"] === 1,
    verLog.text.slice(0, 700) + JSON.stringify(idxLog.改动));
  const dropBad = cli(["changes", plain, "--drop", "999"]);
  const 报错时日志没动 = fs.readFileSync(under(plain, "页面改动.js"), "utf8") === 补丁.日志文本({ 改动: 条 });
  const dropSome = cli(["changes", plain, "--drop", "2,3,4"]);
  const droppedLog = 补丁.读日志(fs.readFileSync(under(plain, "页面改动.js"), "utf8"));
  const idxLog2 = indexOf(plain);
  const lintAfter = cli(["lint", plain, "--json"]);
  const listAfter = cli(["changes", plain]);
  const 明细 = JSON.stringify({
    报错: [dropBad.status, dropBad.text.includes("编号为 999"), 报错时日志没动], 放弃: [dropSome.status, dropSome.stdout.includes("已放弃 #2"), dropSome.stdout.includes("共放弃 3 条，还生效 1 条")],
    日志: droppedLog.改动.map((e) => e.编号 + ":" + e.状态).join(" "), 索引: JSON.stringify(idxLog2.改动), 体检: [lintAfter.status, lintAfter.stdout.indexOf("user.edit")],
    列表: [listAfter.status, listAfter.stdout.includes("用户改动 1 条"), listAfter.stdout.indexOf("#3")],
  }) + dropSome.text.slice(-200) + lintAfter.text.slice(0, 200) + listAfter.text.slice(0, 200);
  check("changes --drop 把指定几条标成已放弃并同步页面索引；没有的编号报错退出码 1、日志一个字节不动",
    dropBad.status === 1 && dropBad.text.includes("编号为 999") && 报错时日志没动 &&
      dropSome.status === 0 && dropSome.stdout.includes("已放弃 #2") && dropSome.stdout.includes("共放弃 3 条，还生效 1 条") &&
      droppedLog.改动.filter((e) => e.状态 === "已放弃").map((e) => e.编号).join(",") === "2,3,4,5" && droppedLog.改动.length === 5 &&
      droppedLog.改动[0].状态 === "生效" && droppedLog.改动[1].新值 === "x-card--plain" &&
      idxLog2.改动["原型/首页.html"] === 1 && !("原型/没有的页.html" in idxLog2.改动) &&
      lintAfter.status === 0 && !lintAfter.stdout.includes("user.edit") && listAfter.stdout.includes("用户改动 1 条") && !listAfter.stdout.includes("#3"),
    明细);
  if (results[results.length - 1].ok === false) console.log(明细);
  const badLogFile = under(plain, "页面改动.js");
  const logGood = fs.readFileSync(badLogFile, "utf8");
  fs.writeFileSync(badLogFile, logGood.replace('"改动": [', '"改动": [{ 编号: 1, 文件: "x", '), "utf8");
  const lintBadLog = cli(["lint", plain, "--json"]);
  let repBadLog = null;
  try { repBadLog = JSON.parse(lintBadLog.stdout); } catch (err) { repBadLog = null; }
  fs.writeFileSync(badLogFile, logGood, "utf8");
  const logProblems = repBadLog ? repBadLog.问题.filter((p) => p.规则 === "user.edit-log") : [];
  check("改动日志本身读不出来：体检给一条警告（user.edit-log），不让同步和体检挂掉，也不算错误",
    logProblems.length === 1 && logProblems[0].级别 === "警告" && logProblems[0].文件 === "页面改动.js" && lintBadLog.status === 0,
    lintBadLog.text.slice(0, 400));

  /* ⑦f notes 只读列出（笔记是评审标注，不是任务队列：没有状态、没有排序，命令只读） */
  const notesRoot = path.join(WORK, "笔记标注项目");
  const notesCreated = cli(["new", notesRoot, "--title", "笔记标注"]);
  check("notes 用例的前置：new 出干净项目", notesCreated.status === 0, notesCreated.text);
  const 写笔记 = (rel, 组件, 正文, 额外) => {
    const file = under(notesRoot, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, notesLib.noteFileText(Object.assign(
      { 页面: "首页", 组件, 名称: 组件, 路径: 组件, 创建: "2026-12-17 10:00", 修改: "2026-12-17 10:00", 修订: 1 }, 额外 || {}), 正文));
  };
  写笔记("笔记/首页/content.md", "content", "把内容换成待办列表");
  写笔记("笔记/首页/page-head.md", "page-head", "标题再短一点");
  写笔记("笔记/首页/页面@scene-done.md", "@page", "完成态上再写一句", { 卡片: "原型/首页.html?scene=done" });
  const n0 = cli(["notes", notesRoot]);
  check("notes：只读列出，每条带编号、页面 / 卡片 / 锚点、修订和正文；没有状态、没有队列",
    n0.status === 0 && n0.stdout.includes("笔记（") && n0.stdout.includes("）：3 条") &&
      n0.stdout.includes("首页/content") && n0.stdout.includes("首页/page-head") && n0.stdout.includes("首页/页面@scene-done") &&
      n0.stdout.includes('锚点 data-note="content" 或 id="content"') && n0.stdout.includes("锚点 整页") &&
      n0.stdout.includes("卡片 ?scene=done") && n0.stdout.includes("把内容换成待办列表") &&
      n0.stdout.indexOf("首页/content") < n0.stdout.indexOf("首页/page-head") &&
      n0.stdout.indexOf("首页/page-head") < n0.stdout.indexOf("首页/页面@scene-done") &&
      !n0.stdout.includes("笔记队列") && !n0.stdout.includes("[待") && !n0.stdout.includes("[已") &&
      !n0.stdout.includes("resolve") && !n0.stdout.includes("--open"),
    n0.text);
  const n1 = cli(["notes", notesRoot, "--page", "首页"]);
  check("notes --page：只列这一页",
    n1.status === 0 && n1.stdout.includes("只列页面「首页」") && n1.stdout.includes("首页/content") &&
      n1.stdout.includes("首页/页面@scene-done") && n1.stdout.includes("）：3 条"), n1.text);
  const n1b = cli(["notes", notesRoot, "--page", "没有的页"]);
  check("notes --page：没有笔记的页面提示一句，退出码 0", n1b.status === 0 && n1b.stdout.includes("页面「没有的页」还没有笔记"), n1b.text);
  const n2 = cli(["notes", notesRoot, "--json"]);
  let nj = null;
  try { nj = JSON.parse(n2.stdout); } catch (err) { nj = null; }
  check("notes --json：能解析；每条的字段、没有状态字段、问题数组",
    n2.status === 0 && !!nj && nj.项目 === path.resolve(notesRoot) && nj.笔记.length === 3 &&
      nj.笔记[0].编号 === "首页/content" && nj.笔记[0].组件 === "content" && nj.笔记[0].正文 === "把内容换成待办列表" &&
      nj.笔记[2].编号 === "首页/页面@scene-done" && nj.笔记[2].卡片 === "原型/首页.html?scene=done" &&
      nj.笔记.every((x) => !("状态" in x)) && Array.isArray(nj.问题) &&
      JSON.stringify(nj).indexOf("状态") === -1,
    JSON.stringify(nj ? nj.笔记.map((x) => x.编号) : n2.stdout.slice(0, 300)));
  const emptyNotes = path.join(WORK, "空笔记项目");
  cli(["new", emptyNotes, "--title", "空"]);
  const n3 = cli(["notes", emptyNotes]);
  check("notes：项目里没有笔记时提示一句，退出码 0", n3.status === 0 && /还没有笔记/.test(n3.stdout), n3.text);
  const n4 = cli(["notes"]);
  check("notes 缺项目根：报错退出 1", n4.status === 1 && /缺项目根/.test(n4.text), n4.text);

  /* ⑦c 清单里有隐藏的步骤（拼清单里点眼睛隐藏的，或手工把那一行注释掉；2.3.6）时 CLI 照常能用：
     那行注释原样留着，建页 / 挪页绕得开；CLI 看不见隐藏的步骤（改不了）；框里只剩隐藏的步骤时框不删；
     同一个文件的隐藏卡算「还在用」；体检把隐藏的原型页单列成提示，不当成清单外的页 */
  const hid = path.join(WORK, "隐藏步骤项目");
  const hidManifest = path.join(hid, "页面清单.js");
  const hidText = () => fs.readFileSync(hidManifest, "utf8");
  const hidOrder = () => manifestOf(hid).流程框.map((f) => f.名称 + "[" + f.页面.map((p) => p.名称).join(",") + "]").join(" ");
  const hidAt = (names) => hidAtIn(hidText(), names);
  const hidAtIn = (text, names) => names.map((n) => text.indexOf("名称: '" + n + "'"));
  const 升序 = (a) => a.every((v, i) => v >= 0 && (i === 0 || a[i - 1] < v));
  const hideLine = (name) => {
    const lines = hidText().split("\n");
    const i = lines.findIndex((l) => l.includes("名称: '" + name + "'"));
    lines[i] = lines[i].replace(/^(\s*)/, "$1// ");
    fs.writeFileSync(hidManifest, lines.join("\n"), "utf8");
  };
  cli(["new", hid, "--title", "隐藏步骤", "--no-sync"]);
  cli(["remove-page", hid, "--page", "首页", "--delete-file", "--no-sync"]);
  /* 和上面一样：删掉占位首页后外壳菜单里指着它的 go 成了死目标，先清掉再往下 */
  fs.writeFileSync(path.join(hid, "原型/组件/公共/菜单.js"), "window.外壳 = {\n  title: '隐藏步骤',\n  menu: [],\n};\n", "utf8");
  cli(["new-page", hid, "--name", "甲", "--frame", "主流程", "--no-sync"]);
  cli(["new-page", hid, "--name", "乙", "--no-sync"]);
  cli(["new-page", hid, "--name", "丙", "--no-sync"]);
  cli(["add-page", hid, "--name", "甲的副本", "--file", "原型/甲.html", "--no-sync"]);
  hideLine("乙");
  hideLine("甲的副本");
  const hiddenRaw = hidText();
  const hidLint = cli(["lint", hid, "--json"]);
  let hidReport = null;
  try { hidReport = JSON.parse(hidLint.stdout); } catch (err) { hidReport = null; }
  const hidIssues = hidReport ? hidReport.问题.filter((p) => p.文件 === "原型/乙.html" || p.文件 === "原型/甲.html") : [];
  check("手工注释掉两行后清单还读得出来；体检把隐藏的原型页单列成提示（乙），同一文件还有可见卡的（甲的副本）不报，都不当成清单外的页",
    hidOrder() === "主流程[甲,丙]" && hidText().includes("// { 文件: '原型/乙.html', 名称: '乙' },") &&
      hidLint.status === 0 && hidReport && hidReport.版本 === 4 &&
      hidIssues.length === 1 && hidIssues[0].级别 === "提示" && hidIssues[0].文件 === "原型/乙.html" && hidIssues[0].信息.includes("清单里隐藏的原型页") &&
      !hidReport.问题.some((p) => p.信息.includes("清单没引用的原型页")),
    hidOrder() + " | " + hidLint.text.slice(0, 600));
  const hidAdd = cli(["new-page", hid, "--name", "丁", "--no-sync"]);
  check("new-page：新页排在框末尾，注释掉的两行原样留在原处",
    hidAdd.status === 0 && hidOrder() === "主流程[甲,丙,丁]" && 升序(hidAt(["甲", "乙", "丙", "甲的副本", "丁"])) &&
      hidText().includes("// { 文件: '原型/乙.html', 名称: '乙' },") && hidText().includes("// { 文件: '原型/甲.html', 名称: '甲的副本' },"),
    hidAdd.text + hidOrder() + " " + hidAt(["甲", "乙", "丙", "甲的副本", "丁"]).join(","));
  const hidMv1 = cli(["move-page", hid, "--page", "甲", "--after", "丙", "--no-sync"]);
  const afterMv1 = hidText(), orderAfterMv1 = hidOrder();
  const hidMv2 = cli(["move-page", hid, "--page", "甲", "--to-top", "--no-sync"]);
  check("move-page：同框调顺序时隐藏的条目跟在原文里它前面最近的那一页后面（乙跟着甲、甲的副本跟着丙）；挪回原位后清单和调之前一字不差",
    hidMv1.status === 0 && hidMv2.status === 0 && orderAfterMv1 === "主流程[丙,甲,丁]" && 升序(hidAtIn(afterMv1, ["丙", "甲的副本", "甲", "乙", "丁"])) &&
      hidOrder() === "主流程[甲,丙,丁]" && 升序(hidAt(["甲", "乙", "丙", "甲的副本", "丁"])) &&
      hidText().replace(/\n[ \t]*\{ 文件: '原型\/丁\.html'[^\n]*/, "") === hiddenRaw,
    hidMv1.text + hidMv2.text + orderAfterMv1 + " " + hidAtIn(afterMv1, ["丙", "甲的副本", "甲", "乙", "丁"]).join(",") + " | " +
      hidOrder() + " " + hidAt(["甲", "乙", "丙", "甲的副本", "丁"]).join(","));
  const hidAfterMv = hidText();
  const hidEdit = cli(["edit-page", hid, "--page", "乙", "--arrow", "下一步"]);
  check("edit-page 看不见隐藏的步骤：报「找不到页面」，清单不变",
    hidEdit.status !== 0 && hidEdit.text.includes("找不到页面") && hidText() === hidAfterMv && hidOrder() === "主流程[甲,丙,丁]",
    hidEdit.text + hidOrder());
  const hidRm丙 = cli(["remove-page", hid, "--page", "丙", "--delete-file", "--no-sync"]);
  const hidRm甲 = cli(["remove-page", hid, "--page", "甲", "--delete-file", "--no-sync"]);
  check("remove-page --delete-file：同一个页面文件还挂着隐藏的卡时拒绝（点名列出「甲的副本（隐藏的步骤）」），文件还在",
    hidRm丙.status === 0 && hidRm甲.status !== 0 && hidRm甲.text.includes("页面文件还被这些卡引用") && hidRm甲.text.includes("甲的副本（隐藏的步骤）") &&
      fs.existsSync(path.join(hid, "原型/甲.html")) && hidOrder() === "主流程[甲,丁]" && hidText().includes("// { 文件: '原型/甲.html', 名称: '甲的副本' },"),
    hidRm丙.text + hidRm甲.text + hidOrder());
  const hidRm甲2 = cli(["remove-page", hid, "--page", "甲", "--no-sync"]);
  const hidRm丁 = cli(["remove-page", hid, "--page", "丁", "--delete-file", "--no-sync"]);
  check("框里可见的页面删光、只剩隐藏的步骤：框留着（输出里说明），两行注释都还在",
    hidRm甲2.status === 0 && hidRm丁.status === 0 && hidOrder() === "主流程[]" &&
      hidRm丁.text.includes("还有 2 步隐藏着") && !fs.existsSync(path.join(hid, "原型/丁.html")) &&
      hidText().includes("// { 文件: '原型/乙.html', 名称: '乙' },") && hidText().includes("// { 文件: '原型/甲.html', 名称: '甲的副本' },"),
    hidRm甲2.text + hidRm丁.text + hidOrder());
  const hidLint2 = cli(["lint", hid, "--json"]);
  let hidReport2 = null;
  try { hidReport2 = JSON.parse(hidLint2.stdout); } catch (err) { hidReport2 = null; }
  const hidHidden2 = hidReport2 ? hidReport2.问题.filter((p) => p.信息.includes("清单里隐藏的原型页")) : [];
  check("只剩隐藏步骤的框：体检通过，两个隐藏的原型页都列成提示",
    hidLint2.status === 0 && hidHidden2.length === 2 && hidHidden2.every((p) => p.级别 === "提示") &&
      ["原型/甲.html", "原型/乙.html"].every((f) => hidHidden2.some((p) => p.文件 === f)),
    hidLint2.text.slice(0, 600));
  const hidAdd2 = cli(["new-page", hid, "--name", "戊", "--no-sync"]);
  const hidMv3 = cli(["move-page", hid, "--page", "戊", "--frame", "别的流程"]);
  check("往只剩隐藏步骤的框里建页可以；把这一页挪走时框照样留着，隐藏的条目不被带走；带着同步（不带 --no-sync）也跑得通，汇总里单列隐藏的原型页",
    hidAdd2.status === 0 && hidMv3.status === 0 && hidOrder() === "主流程[] 别的流程[戊]" && hidMv3.text.includes("原流程框里还有 2 步隐藏着") &&
      hidMv3.text.includes("隐藏的原型页 2 个") && fs.existsSync(path.join(hid, "页面索引.js")) &&
      升序(hidAt(["乙", "甲的副本", "戊"])) && hidText().includes("// { 文件: '原型/甲.html', 名称: '甲的副本' },"),
    hidAdd2.text + hidMv3.text + hidOrder());

  /* ⑧ 标准任务指标脚本（T1 快速路径） */
  const bench = spawnSync(process.execPath, [path.join(__dirname, "benchmark-tasks.js"), path.join(WORK, "bench"), "--only", "T1", "--no-snapshot", "--json"], {
    cwd: WORKSPACE, encoding: "utf8", maxBuffer: 32 * 1024 * 1024, env: process.env,
  });
  let benchReport = null;
  try { benchReport = JSON.parse(bench.stdout); } catch (err) { benchReport = null; }
  check("标准任务指标脚本输出 T1 往返/墙钟/一次通过",
    bench.status === 0 && benchReport && benchReport.任务.length === 1 && benchReport.任务[0].任务 === "T1" &&
    benchReport.任务[0].一次通过 === true && benchReport.任务[0].工具往返 >= 6 && benchReport.合计.token === null,
    bench.stdout.slice(0, 300) + bench.stderr.slice(-200));

  const failed = results.filter((r) => !r.ok);
  console.log("\n合计 " + results.length + " 条，通过 " + (results.length - failed.length) + "，失败 " + failed.length);
  process.exit(failed.length ? 1 : 0);
}
try { main(); } catch (err) { console.error(err); process.exit(1); }
