/* upgrade 与迁移验收（2.2 第 1 步；2.3.0 起有 1–4 号迁移（3 号「跳转写页名」、4 号「清掉旧笔记编辑器」）；
   笔记区换 Milkdown 后又加 4 号「清掉旧笔记编辑器」）。用法：node scripts/test-upgrade.js [输出目录]
   ① 纯函数（lib/migrations.js 的 改写标注），不动磁盘：
      - 2.2 之前的模板标注（fixtures/标注-旧版示例.html，和当时模板里的文件逐字节相同）→ 新格式：
        样式段换成一行 <link>、程序段换成一行 <script>、数据块原样、BOM 和 CRLF 保留；
      - 已迁移的不动；样式段或程序段被改过一个字的不动并说明原因（宁可漏迁，不冲掉项目自己改过的东西）。
   ② 端到端（CLI 的 upgrade / verify），用旧版标注 + 旧引擎搭一个「存量项目」（没有版本戳 = 一个迁移都没跑过）：
      - upgrade --dry-run 只列计划，不写任何文件；
      - upgrade：替换 / 新增引擎文件、index.html 以模板为准并保留项目自己的标题和自定义脚本、依次跑 1–4 号迁移
        （模板已不带 cherry 目录，4 号在这里没有可删的）、被覆盖的旧文件进备份目录、写入 引擎版本.js、同步页面索引；
      - 再跑一次：已是新引擎，无需升级，不新建备份目录；
      - verify 通过，标注的快照因为指纹变了被重新截过。
   ③ 2.2 的存量项目（页面还是 .page.js，迁移只记到 [1]）：upgrade 跑 2 号迁移把页面转成 HTML，清单跟着改，
      删掉的 .page.js 先进备份目录；3 号把转出来的页面里引用的路由脚本换成 跳转.js；版本戳记到 [1,2,3,4]，verify 通过。
      转换本身的验收（截图逐字节相同）在 test-migrate.js。
   ④ 2.3 的存量项目（HTML 页 + 路由表，data-go 写动作名，迁移记到 [1,2]）：upgrade 跑 3 号迁移——动作名按路由表换成页名、
      菜单.js 的 go 跟着换、路由脚本换成 跳转.js、路由表先进备份目录再删；之后体检的图文一致 0 条、verify 通过；
      再 upgrade 无需升级。
   ⑤ 带旧编辑器目录的存量项目（4 号迁移）：手工塞一个假的 资源/编辑器/cherry/（含子目录）——
      --dry-run 列出这些文件且一个都不删；真跑先备份进 _升级备份/ 再把项目里的目录删干净，版本戳记到 4；
      再 upgrade 无需升级、不新建备份目录；没有这个目录的项目 4 号检测返回空；迁移本身连续执行两次，第二次返回空。
   CLI 不起子进程，直接在本进程里调 prototype-cli.js 导出的 main(参数数组)，输出临时接过来。
   每次在唯一子目录工作，不清理旧输出；全部通过退出码 0，任一失败退出码 1。 */
"use strict";
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const migrations = require("./lib/migrations.js");
const upgradeLib = require("./lib/upgrade.js");
const cliMain = require("./prototype-cli.js").main;
const lintReport = require("./prototype-cli.js").lintReport;

const WORKSPACE = path.resolve(__dirname, "..");
const TEMPLATE = path.join(WORKSPACE, "assets/template");
const OLD_ANNOT = path.join(__dirname, "fixtures", "标注-旧版示例.html");
const BASE = path.resolve(process.argv[2] || path.join(__dirname, "../out/test-upgrade"));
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
/* 在本进程里跑一条 CLI 命令：返回 { status, stdout, stderr, text }，和起子进程跑的结果同构 */
async function cli(args) {
  const out = [], errs = [];
  const log = console.log, error = console.error;
  console.log = (...a) => { out.push(a.map(String).join(" ") + "\n"); };
  console.error = (...a) => { errs.push(a.map(String).join(" ") + "\n"); };
  let status = 0;
  try {
    status = await cliMain(args);
    if (typeof status !== "number") status = 0;
  } catch (err) {
    errs.push("错误：" + ((err && err.message) || err) + "\n");
    status = 1;
  } finally {
    console.log = log;
    console.error = error;
  }
  return { status, stdout: out.join(""), stderr: errs.join(""), text: out.join("") + errs.join("") };
}
function parseJson(text) {
  try { return JSON.parse(text); } catch (err) { return null; }
}
function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    if (e.name.startsWith(".") || e.name === "node_modules") continue;
    const s = under(src, e.name), d = under(dst, e.name);
    if (e.isDirectory()) copyDir(s, d);
    else if (e.isFile()) fs.copyFileSync(s, d);
  }
}
const fileHash = (file) => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
/* 项目里每个文件（不含备份目录）→ 内容哈希 */
function snapshotTree(root) {
  const out = {};
  const walk = (dir, rel) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const r = rel ? rel + "/" + e.name : e.name;
      if (r === "_升级备份") continue;
      if (e.isDirectory()) walk(under(dir, e.name), r);
      else if (e.isFile()) out[r] = fileHash(under(dir, e.name));
    }
  };
  walk(root, "");
  return out;
}
/* 两次快照之间哪些文件变了：路径 → 新增 / 删除 / 修改 */
function diffFiles(before, after) {
  const out = {};
  Object.keys(after).forEach((r) => { if (!(r in before)) out[r] = "新增"; else if (before[r] !== after[r]) out[r] = "修改"; });
  Object.keys(before).forEach((r) => { if (!(r in after)) out[r] = "删除"; });
  return out;
}
function listFiles(dir, rel, out) {
  out = out || [];
  rel = rel || "";
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const r = rel ? rel + "/" + e.name : e.name;
    if (e.isDirectory()) listFiles(under(dir, e.name), r, out);
    else out.push(r);
  }
  return out;
}
const dataBlock = (text) => {
  const m = text.replace(/\r\n/g, "\n").match(/window\.标注数据 = \{[\s\S]*?\n\};/);
  return m ? m[0] : null;
};

function testRewrite() {
  const old = fs.readFileSync(OLD_ANNOT, "utf8");
  check("夹具是 2.2 之前的模板标注（自带样式段和程序段）",
    old.includes("<style>") && old.includes("下面是程序，不用改") && !old.includes("标注渲染.js"));
  const r = migrations.改写标注(old);
  const link = '<link rel="stylesheet" href="../资源/标注样式.css">';
  const script = '<script src="../资源/标注渲染.js"></script>';
  check("改写标注：样式段换成 <link>、程序段换成一行 <script>、数据块原样、不再有内联样式和程序",
    r.ok === true && r.文本.includes(link) && r.文本.includes(script) && !r.文本.includes("<style>") &&
    !r.文本.includes("下面是程序，不用改") && !r.文本.includes("parent.postMessage") &&
    dataBlock(r.文本) === dataBlock(old) && r.文本.includes('<div class="annot-page"></div>') &&
    r.文本.split("\n").length < old.split("\n").length / 2, JSON.stringify(r).slice(0, 300));
  check("改写后 link 在 head 里、script 引用是 body 的最后一行",
    r.文本.indexOf(link) < r.文本.indexOf("</head>") && r.文本.indexOf(link) < r.文本.indexOf("window.标注数据") &&
    r.文本.trim().endsWith(script + "\n</body>\n</html>"), r.文本.slice(-200));
  const again = migrations.改写标注(r.文本);
  check("改写标注：已经迁移过的文件不动", again.ok === false && again.已迁移 === true, JSON.stringify(again));

  /* BOM / CRLF 保留 */
  const crlf = "\uFEFF" + old.replace(/\n/g, "\r\n");
  const r2 = migrations.改写标注(crlf);
  check("改写标注：保留 BOM 和 CRLF 换行",
    r2.ok === true && r2.文本.charCodeAt(0) === 0xfeff && !/(?<!\r)\n/.test(r2.文本.slice(1)) && r2.文本.includes(link), JSON.stringify(r2).slice(0, 200));

  /* 被项目改过的文件：不动 */
  const a = migrations.改写标注(old.replace("--page-bg:#F5F5F5;", "--page-bg:#FAFAFA;"));
  const b = migrations.改写标注(old.replace("var 默认字号 = 14;", "var 默认字号 = 15;"));
  check("改写标注：样式段被改过 → 不动并说明", a.ok === false && /样式段/.test(a.原因), JSON.stringify(a));
  check("改写标注：程序段被改过 → 不动并说明", b.ok === false && /程序段/.test(b.原因), JSON.stringify(b));
  /* 数据块随便改不影响识别 */
  const dataChanged = old.replace("'一、首页交互说明'", "'一、我自己的说明'");
  const c = migrations.改写标注(dataChanged);
  check("改写标注：只改过数据块的文件照样迁移", dataChanged !== old && c.ok === true && c.文本.includes("一、我自己的说明"), JSON.stringify(c).slice(0, 200));
  check("改写标注：没有样式段的文件不动", migrations.改写标注("<html><body>x</body></html>").ok === false);
}

async function testUpgradeCli() {
  const project = under(WORK, "存量项目");
  copyDir(TEMPLATE, project);
  const annotRel = "标注/示例-首页-标注.html";
  const annotFile = under(project, annotRel);
  const indexFile = under(project, "index.html");
  const customRel = "资源/项目自定义脚本.js";
  fs.writeFileSync(annotFile, fs.readFileSync(OLD_ANNOT));           /* 旧版标注（模板升级前的那一份） */
  fs.appendFileSync(under(project, "资源/构建渲染.js"), "\n/* 存量项目里的旧版引擎 */\n");   /* 和新模板差一点 → 替换 */
  fs.rmSync(under(project, "资源/标注渲染.js"), { force: true });    /* 新模板才有 → 新增 */
  fs.rmSync(under(project, "资源/标注样式.css"), { force: true });
  fs.rmSync(under(project, "引擎版本.js"), { force: true });         /* upgrade 命令出现之前建的项目没有版本记录 */
  const customScript = '<script src="' + customRel + '"></script>';
  fs.writeFileSync(under(project, customRel), "/* 项目自己的脚本，不在模板里 */\nwindow.项目自定义 = true;\n", "utf8");
  const tplIndex = fs.readFileSync(under(TEMPLATE, "index.html"), "utf8");
  /* index.html 的换行跟着模板走（模板是 CRLF） */
  const eol = tplIndex.indexOf("\r\n") !== -1 ? "\r\n" : "\n";
  fs.writeFileSync(indexFile, fs.readFileSync(indexFile, "utf8")
    .replace(/<title>[^<]*<\/title>/, () => "<title>存量项目自己的标题</title>").replace(/<\/body>/i, () => customScript + eol + "</body>"), "utf8");
  const sameAsTemplate = (rel) => fs.readFileSync(under(project, rel)).equals(fs.readFileSync(under(TEMPLATE, rel)));

  /* ① --dry-run：只列计划 */
  const before = snapshotTree(project);
  const dry = await cli(["upgrade", project, "--dry-run", "--json"]);
  const dryJson = parseJson(dry.stdout);
  const dryChanges = diffFiles(before, snapshotTree(project));
  check("upgrade --dry-run：列出计划（新增 2、替换 1、index 替换、1–4 号迁移，4 号没有可删的），不写任何文件",
    dry.status === 0 && dryJson && dryJson.预演 === true && dryJson.引擎.新增 === 2 && dryJson.引擎.替换 === 1 && dryJson.index === "替换" &&
      dryJson.迁移.length === 4 && dryJson.迁移[0].编号 === 1 && dryJson.迁移[0].文件.join() === annotRel &&
      dryJson.迁移[1].编号 === 2 && dryJson.迁移[1].文件.length === 0 && dryJson.迁移[2].编号 === 3 && dryJson.迁移[2].文件.length === 0 &&
      dryJson.迁移[3].编号 === 4 && dryJson.迁移[3].文件.length === 0 &&
      dryJson.保留标题 === "存量项目自己的标题" && dryJson.自定义脚本 === 1 && dryJson.备份目录 === null &&
      Object.keys(dryChanges).length === 0 && !fs.existsSync(under(project, "_升级备份")) && !fs.existsSync(under(project, "引擎版本.js")),
    dry.text.slice(0, 600) + JSON.stringify(dryChanges));

  /* ② 真升级 */
  const up = await cli(["upgrade", project, "--json"]);
  const upJson = parseJson(up.stdout);
  const stamp = upgradeLib.readStamp(project);
  const newIndex = fs.readFileSync(indexFile, "utf8");
  const annotNow = fs.readFileSync(annotFile, "utf8");
  const backupDir = upJson && upJson.备份目录;
  const backedUp = backupDir && fs.existsSync(backupDir) ? listFiles(backupDir).sort() : [];
  const expectIndex = tplIndex.replace(/<title>[^<]*<\/title>/, () => "<title>存量项目自己的标题</title>")
    .replace(/<\/body>/i, () => "<!-- 以下 1 个脚本是项目自定义的，升级引擎时原样保留 -->" + eol + customScript + eol + "</body>");
  check("upgrade：替换 1 个、新增 2 个引擎文件，内容与模板一致",
    up.status === 0 && upJson && upJson.说明 === "升级完成" && upJson.引擎.替换 === 1 && upJson.引擎.新增 === 2 &&
    sameAsTemplate("资源/构建渲染.js") && sameAsTemplate("资源/标注渲染.js") && sameAsTemplate("资源/标注样式.css"), up.text.slice(0, 600));
  check("upgrade：index.html 以模板为准，保留项目标题和自定义脚本，自定义脚本文件没被动",
    newIndex === expectIndex && fs.readFileSync(under(project, customRel), "utf8").includes("项目自定义"), newIndex.slice(-400));
  check("upgrade：依次跑 1–4 号迁移 —— 1 号把标注文件改成只剩数据块（数据块原样），2 号（没有 .page.js）、3 号（已是新写法）和 4 号（没有 cherry 目录）什么都不动",
    upJson && upJson.迁移结果.length === 4 && upJson.迁移结果[0].编号 === 1 && upJson.迁移结果[0].改了.join() === annotRel &&
      upJson.迁移结果[1].编号 === 2 && upJson.迁移结果[1].改了.length === 0 && upJson.迁移结果[1].跳过.length === 0 &&
      upJson.迁移结果[2].编号 === 3 && upJson.迁移结果[2].改了.length === 0 && upJson.迁移结果[2].跳过.length === 0 &&
      upJson.迁移结果[3].编号 === 4 && upJson.迁移结果[3].改了.length === 0 && upJson.迁移结果[3].跳过.length === 0 &&
      annotNow.includes('<script src="../资源/标注渲染.js"></script>') && !annotNow.includes("<style>") &&
      dataBlock(annotNow) === dataBlock(fs.readFileSync(OLD_ANNOT, "utf8")), JSON.stringify(upJson && upJson.迁移结果));
  check("upgrade：被覆盖的旧文件进了备份目录（旧标注、旧 index、旧引擎），新增的文件不备份",
    backedUp.join("|") === [annotRel, "index.html", "资源/构建渲染.js"].sort().join("|") &&
    fs.readFileSync(under(backupDir, annotRel), "utf8").includes("<style>") &&
    fs.readFileSync(under(backupDir, "资源/构建渲染.js"), "utf8").includes("存量项目里的旧版引擎") &&
    fs.readFileSync(under(backupDir, "index.html"), "utf8").includes("存量项目自己的标题"), backedUp.join("|"));
  check("upgrade：写入 引擎版本.js（技能版本 + 迁移 [1,2,3,4]）",
    stamp && stamp.技能 === upgradeLib.skillVersion() && stamp.迁移.join() === "1,2,3,4" && stamp.技能.indexOf("2.") === 0,
    fs.existsSync(under(project, "引擎版本.js")) ? fs.readFileSync(under(project, "引擎版本.js"), "utf8") : "没有 引擎版本.js");
  const changed = diffFiles(before, snapshotTree(project));
  const newIndexText = fs.readFileSync(under(project, "页面索引.js"), "utf8");
  check("upgrade：同步了页面索引（重新生成过，标注条目还在）",
    changed["页面索引.js"] === "修改" && newIndexText.indexOf('"' + annotRel + '"') !== -1, JSON.stringify(changed));
  check("upgrade：只动了该动的文件，页面和清单没动，没有任何文件被删",
    ["资源/构建渲染.js", "资源/标注渲染.js", "资源/标注样式.css", "index.html", annotRel, "引擎版本.js"].every((f) => changed[f]) &&
    !changed["页面清单.js"] && !changed["原型/示例-首页.html"] && !changed["原型/示例-详情.html"] &&
    !changed[customRel] && Object.values(changed).indexOf("删除") === -1, JSON.stringify(changed));

  /* ③ 幂等：再跑一次什么都不做 */
  const before2 = snapshotTree(project);
  const again = await cli(["upgrade", project, "--json"]);
  const againJson = parseJson(again.stdout);
  const changes2 = diffFiles(before2, snapshotTree(project));
  check("upgrade 再跑一次：已是新引擎，无需升级，一个文件都不写，不新建备份目录",
    again.status === 0 && againJson && againJson.说明 === "已是新引擎，无需升级" && againJson.迁移.length === 0 &&
    Object.keys(changes2).length === 0 && fs.readdirSync(under(project, "_升级备份")).length === 1,
    again.text.slice(0, 400) + JSON.stringify(changes2));
  const againHuman = await cli(["upgrade", project]);
  check("upgrade 人读输出写明无需升级", againHuman.status === 0 && againHuman.stdout.includes("无需升级"), againHuman.text.slice(0, 300));

  /* ④ 升级后的项目能正常走 verify；标注文件指纹变了，标注快照被重新截 */
  const ver = await cli(["verify", project, "--json"]);
  const summary = parseJson(ver.stdout);
  const shot = summary && summary.steps[3];
  check("升级后 verify 通过，构建布局重新做过（引擎文件变了），标注快照重新截过",
    ver.status === 0 && summary && summary.ok === true && summary.steps[2].skipped !== true && shot && shot.ok === true &&
    shot.新截.some((f) => f.indexOf("标注/示例-首页-标注") !== -1) && fs.existsSync(under(project, "快照/画布总览.jpg")),
    ver.text.slice(0, 700));

  /* ③ 2.2 的存量项目：页面还是 .page.js，版本戳记着只跑过 1 号迁移 */
  const legacy = under(WORK, "存量项目-声明页");
  copyDir(TEMPLATE, legacy);
  const legacyJs = "原型/旧首页.page.js";
  const legacyHtml = "原型/旧首页.html";
  fs.writeFileSync(under(legacy, "引擎版本.js"), 'window.引擎版本 = { 技能: "2.2.2", 迁移: [1] };\n', "utf8");
  fs.writeFileSync(under(legacy, legacyJs), "window.画布页面 = { 名称: '旧首页', 尺寸: '1440x900', 根: { 组件: 'demo-shell', 备注: 'shell', " +
    "插槽: { top: [{ 标签: 'span', 类: 'tag tag--brand', 文本: '旧版' }] }, 子级: [{ 标签: 'h1', 文本: '旧首页' }, { 标签: 'p', 文本: 'a < b & c' }] } };\n", "utf8");
  const added = await cli(["add-page", legacy, "--name", "旧首页", "--file", legacyJs]);
  const up2 = await cli(["upgrade", legacy, "--json"]);
  const up2Json = parseJson(up2.stdout);
  const m2 = up2Json && Array.isArray(up2Json.迁移结果) ? up2Json.迁移结果.find((m) => m.编号 === 2) : null;
  const m3 = up2Json && Array.isArray(up2Json.迁移结果) ? up2Json.迁移结果.find((m) => m.编号 === 3) : null;
  const legacyManifest = fs.readFileSync(under(legacy, "页面清单.js"), "utf8");
  const legacyHtmlText = fs.existsSync(under(legacy, legacyHtml)) ? fs.readFileSync(under(legacy, legacyHtml), "utf8") : "";
  check("2.2 存量项目 upgrade：引擎都相同，跑 2、3、4 号迁移 —— .page.js 转成同名 .html、清单里的路径跟着改，转出来的页面里引用的路由脚本换成 跳转.js、没有跳过",
    added.status === 0 && up2.status === 0 && up2Json && up2Json.说明 === "升级完成" && up2Json.引擎.替换 === 0 && up2Json.引擎.新增 === 0 &&
      up2Json.迁移.length === 3 && up2Json.迁移[0].编号 === 2 && up2Json.迁移[1].编号 === 3 && up2Json.迁移[2].编号 === 4 &&
      !!m2 && m2.改了.indexOf(legacyHtml) !== -1 && m2.改了.indexOf(legacyJs) !== -1 &&
      m2.改了.indexOf("页面清单.js") !== -1 && m2.跳过.length === 0 && !!m3 && m3.改了.join() === legacyHtml && m3.跳过.length === 0 &&
      !fs.existsSync(under(legacy, legacyJs)) && /data-page-size="1440x900"/.test(legacyHtmlText) && legacyHtmlText.indexOf("<demo-shell") !== -1 &&
      legacyHtmlText.indexOf('src="组件/公共/跳转.js"') !== -1 && legacyHtmlText.indexOf("路由.js") === -1 &&
      legacyManifest.indexOf("'原型/旧首页.html'") !== -1 && legacyManifest.indexOf("旧首页.page.js") === -1,
    up2.text.slice(0, 600) + JSON.stringify([m2, m3]));
  const legacyBackup = up2Json && up2Json.备份目录;
  check("2.2 存量项目 upgrade：被删的 .page.js 和被改的清单先进了备份目录（新增的 .html、3 号改的也是它，都不备份）；版本戳记到 [1,2,3,4]",
    !!legacyBackup && fs.existsSync(under(legacyBackup, legacyJs)) && fs.existsSync(under(legacyBackup, "页面清单.js")) &&
      !fs.existsSync(under(legacyBackup, legacyHtml)) && upgradeLib.readStamp(legacy).迁移.join() === "1,2,3,4",
    String(legacyBackup) + " " + (legacyBackup && fs.existsSync(legacyBackup) ? listFiles(legacyBackup).join("|") : "没有备份目录"));
  const legacyAgain = await cli(["upgrade", legacy, "--json"]);
  const legacyVer = await cli(["verify", legacy, "--json"]);
  const legacySummary = parseJson(legacyVer.stdout);
  check("2.2 存量项目升级后：再 upgrade 无需升级；verify 通过（转出来的 HTML 页上画布、有快照）",
    legacyAgain.status === 0 && /无需升级/.test(legacyAgain.stdout) && legacyVer.status === 0 && legacySummary && legacySummary.ok === true &&
      legacySummary.render.快照.some((f) => /旧首页\.webp$/.test(f)),
    legacyAgain.text.slice(0, 300) + legacyVer.text.slice(0, 600));

  /* ④ 2.3 的存量项目：HTML 页 + 路由表（动作名），迁移记到 [1,2]——upgrade 跑 3 号迁移换成页名 */
  const r23 = under(WORK, "存量项目-路由表");
  copyDir(TEMPLATE, r23);
  ["原型/组件/公共/跳转.js", "原型/示例-首页.html", "原型/示例-详情.html", "标注/示例-首页-标注.html", "笔记/笔记清单.js"].forEach((rel) => fs.rmSync(under(r23, rel), { force: true }));
  for (const e of fs.readdirSync(under(r23, "笔记"), { withFileTypes: true })) if (e.isDirectory()) fs.rmSync(under(r23, "笔记/" + e.name), { recursive: true, force: true });
  fs.writeFileSync(under(r23, "引擎版本.js"), 'window.引擎版本 = { 技能: "2.3.0", 迁移: [1, 2] };\n', "utf8");
  const 路由表 = [
    "window.路由 = {",
    '  "home": { 到: "../原型/申请列表.html", 文字: "返回列表" },',
    '  "request.new": { 到: "../原型/新建申请.html", 文字: "新建申请" },',
    '  "request.done": { 到: "../原型/新建申请.html?scene=done", 文字: "提交完成" },',
    "};",
    "window.跳转 = function (id) { var item = window.路由[id]; if (item) location.href = item.到; };",
    "",
  ].join("\n");
  fs.writeFileSync(under(r23, "原型/组件/公共/路由.js"), 路由表, "utf8");
  const 旧页 = (名, 正文) => "<!DOCTYPE html>\n<html lang=\"zh-CN\" data-page-name=\"" + 名 + "\" data-page-size=\"1440x900\">\n<head><meta charset=\"UTF-8\"></head>\n<body>\n" +
    正文 + "\n<script src=\"组件/公共/路由.js\"></script>\n<script src=\"组件/公共/基础.js\"></script>\n</body>\n</html>\n";
  fs.writeFileSync(under(r23, "原型/申请列表.html"), 旧页("申请列表",
    '<button data-go="request.new">新建申请</button>\n<script type="application/json" id="行">{ "action": "<button data-go=\\"request.new\\">查看</button>" }</script>'), "utf8");
  fs.writeFileSync(under(r23, "原型/新建申请.html"), 旧页("新建申请",
    '<button data-go="home">返回列表</button>\n<button data-go="request.done">看完成态</button>\n<div data-state="done" id="done" data-note="done" hidden><p>提交完成</p></div>'), "utf8");
  fs.writeFileSync(under(r23, "原型/组件/公共/菜单.js"), 'window.外壳 = { title: "报销", menu: [{ icon: "home", title: "首页", go: "home" }] };\n', "utf8");
  fs.writeFileSync(under(r23, "页面清单.js"), [
    "window.画布清单 = {",
    "  标题: '报销',",
    "  流程框: [{ 名称: '报销流程', 页面: [",
    "    { 文件: '原型/申请列表.html', 名称: '申请列表', 箭头: '新建申请' },",
    "    { 文件: '原型/新建申请.html', 名称: '新建申请', 分支: [{ 到: '申请列表', 文字: '返回列表' }, { 到: '新建申请 · done', 文字: '提交后自动进入', 自动: true }] },",
    "    { 文件: '原型/新建申请.html?scene=done', 名称: '新建申请 · done', 叠放: 1 },",
    "  ] }],",
    "};",
    "",
  ].join("\n"), "utf8");
  const dry3 = await cli(["upgrade", r23, "--dry-run", "--json"]);
  const dry3Json = parseJson(dry3.stdout);
  const 计划文件 = dry3Json ? dry3Json.迁移.reduce((all, m) => all.concat(m.文件), []) : [];
  const 要改 = ["原型/申请列表.html", "原型/新建申请.html", "原型/组件/公共/菜单.js", "原型/组件/公共/跳转.js", "原型/组件/公共/路由.js"];
  check("2.3 存量项目 upgrade --dry-run：3 号迁移的计划列出两页、菜单.js、新建的 跳转.js 和要删的 路由.js（4 号没有 cherry 目录，计划为空）",
    dry3.status === 0 && dry3Json && dry3Json.迁移.length === 2 && dry3Json.迁移[0].编号 === 3 && dry3Json.迁移[1].编号 === 4 && dry3Json.迁移[1].文件.length === 0 &&
      要改.every((f) => 计划文件.indexOf(f) !== -1) && 计划文件.length === 要改.length, dry3.text.slice(0, 500));
  const up3 = await cli(["upgrade", r23, "--json"]);
  const up3Json = parseJson(up3.stdout);
  const m3b = up3Json && Array.isArray(up3Json.迁移结果) ? up3Json.迁移结果.find((m) => m.编号 === 3) : null;
  const 列表 = fs.readFileSync(under(r23, "原型/申请列表.html"), "utf8");
  const 新建 = fs.readFileSync(under(r23, "原型/新建申请.html"), "utf8");
  const 菜单 = fs.readFileSync(under(r23, "原型/组件/公共/菜单.js"), "utf8");
  check("2.3 存量项目 upgrade：data-go 的动作名按路由表换成页名（标签里的、数据块里的），路由带 ?scene= 的补 data-params，脚本换成 跳转.js，菜单的 go 跟着换，路由表删掉",
    up3.status === 0 && !!m3b && m3b.跳过.length === 0 && 要改.every((f) => m3b.改了.indexOf(f) !== -1) &&
      列表.indexOf('<button data-go="新建申请">新建申请</button>') !== -1 && 列表.indexOf('data-go=\\"新建申请\\"') !== -1 &&
      列表.indexOf('src="组件/公共/跳转.js"') !== -1 && 列表.indexOf("路由.js") === -1 &&
      新建.indexOf('<button data-go="申请列表">返回列表</button>') !== -1 && 新建.indexOf('data-go="新建申请" data-params="scene=done"') !== -1 &&
      新建.indexOf('src="组件/公共/跳转.js"') !== -1 && 菜单.indexOf('go: "申请列表"') !== -1 &&
      !fs.existsSync(under(r23, "原型/组件/公共/路由.js")) && fs.existsSync(under(r23, "原型/组件/公共/跳转.js")) &&
      upgradeLib.readStamp(r23).迁移.join() === "1,2,3,4",
    up3.text.slice(0, 600) + JSON.stringify(m3b) + 列表.slice(0, 500) + 新建.slice(0, 500));
  const backup3 = up3Json && up3Json.备份目录;
  check("2.3 存量项目 upgrade：被删的路由表和被改的页面先进了备份目录（新建的 跳转.js 不备份）",
    !!backup3 && fs.readFileSync(under(backup3, "原型/组件/公共/路由.js"), "utf8") === 路由表 &&
      fs.existsSync(under(backup3, "原型/申请列表.html")) && fs.existsSync(under(backup3, "原型/组件/公共/菜单.js")) &&
      !fs.existsSync(under(backup3, "原型/组件/公共/跳转.js")),
    String(backup3) + " " + (backup3 && fs.existsSync(backup3) ? listFiles(backup3).join("|") : "没有备份目录"));
  const lint3 = lintReport(r23);
  const ver3 = await cli(["verify", r23, "--json"]);
  const ver3Json = parseJson(ver3.stdout);
  const again3 = await cli(["upgrade", r23, "--json"]);
  check("2.3 存量项目升级后：体检通过且图文一致 0 条（换过来的页名和清单里的连线对得上）、verify 通过、再 upgrade 无需升级",
    lint3.ok === true && lint3.汇总.错误 === 0 && !lint3.问题.some((p) => /^(flow\.|page\.data-go|page\.go-script)/.test(p.规则)) &&
      ver3.status === 0 && ver3Json && ver3Json.ok === true && ver3Json.render.快照.length === 3 && again3.status === 0 && /无需升级/.test(again3.stdout),
    JSON.stringify(lint3.汇总) + JSON.stringify(lint3.问题.slice(0, 6)) + ver3.text.slice(0, 500) + again3.text.slice(0, 200));
}

/* ⑤ 4 号迁移（清掉旧笔记编辑器）：带假 cherry 目录的存量项目 —— 计划列全、先备份再删干净、幂等 */
async function testCherryCleanup() {
  const project = under(WORK, "存量项目-旧编辑器");
  copyDir(TEMPLATE, project);
  /* 引擎升级只增不删：模板已不带 cherry，这里手工塞回一份假的，模拟存量项目里多出来的旧编辑器（含子目录里的文件） */
  const 假文件 = ["资源/编辑器/cherry/cherry-markdown.core.js", "资源/编辑器/cherry/js/cherry.js", "资源/编辑器/cherry/js/themes/default.css"];
  假文件.forEach((rel) => {
    fs.mkdirSync(path.dirname(under(project, rel)), { recursive: true });
    fs.writeFileSync(under(project, rel), "/* 旧编辑器的占位文件（假内容） */\n", "utf8");
  });
  fs.rmSync(under(project, "引擎版本.js"), { force: true });   /* 一个迁移都没跑过的存量项目 */

  /* --dry-run：4 号的检测把 cherry 下（含子目录）的文件全列出来，一个字节都不动 */
  const before = snapshotTree(project);
  const dry = await cli(["upgrade", project, "--dry-run", "--json"]);
  const dryJson = parseJson(dry.stdout);
  const dryM4 = dryJson && dryJson.迁移.length === 4 ? dryJson.迁移[3] : null;
  const dryChanges = diffFiles(before, snapshotTree(project));
  check("4 号迁移 --dry-run：计划列出 cherry 下含子目录的全部文件，不删任何文件",
    dry.status === 0 && dryJson && dryJson.预演 === true && !!dryM4 && dryM4.编号 === 4 &&
      dryM4.文件.join("|") === 假文件.slice().sort().join("|") &&
      Object.keys(dryChanges).length === 0 && fs.existsSync(under(project, "资源/编辑器/cherry/cherry-markdown.core.js")),
    dry.text.slice(0, 500) + JSON.stringify(dryChanges));

  /* 真跑：文件先备份进 _升级备份/<时间>/资源/编辑器/cherry/…，项目里的目录（连子目录）删干净 */
  const up = await cli(["upgrade", project, "--json"]);
  const upJson = parseJson(up.stdout);
  const m4 = upJson && Array.isArray(upJson.迁移结果) ? upJson.迁移结果.find((m) => m.编号 === 4) : null;
  const backupDir = upJson && upJson.备份目录;
  const backupFiles = backupDir && fs.existsSync(backupDir) ? listFiles(backupDir).sort() : [];
  check("4 号迁移真跑：三个文件都删了（没有跳过），cherry 目录连同子目录删干净，milkdown 还在",
    up.status === 0 && upJson && upJson.说明 === "升级完成" && !!m4 && m4.改了.join("|") === 假文件.slice().sort().join("|") && m4.跳过.length === 0 &&
      !fs.existsSync(under(project, "资源/编辑器/cherry")) && fs.existsSync(under(project, "资源/编辑器/milkdown/milkdown-kit.js")),
    up.text.slice(0, 600) + JSON.stringify(m4));
  check("4 号迁移真跑：删掉的文件先备份进了 _升级备份/（相对路径原样），版本戳记到 4",
    !!backupDir && backupFiles.join("|") === 假文件.slice().sort().join("|") &&
      fs.readFileSync(under(backupDir, "资源/编辑器/cherry/cherry-markdown.core.js"), "utf8").includes("占位文件") &&
      upgradeLib.readStamp(project).迁移.join() === "1,2,3,4",
    String(backupDir) + " " + backupFiles.join("|"));

  /* 再跑一次：已是新引擎，无需升级，不新建备份目录 */
  const before2 = snapshotTree(project);
  const again = await cli(["upgrade", project, "--json"]);
  const againJson = parseJson(again.stdout);
  const changes2 = diffFiles(before2, snapshotTree(project));
  check("4 号迁移之后再 upgrade：无需升级，不写文件，备份目录还是原来的一个",
    again.status === 0 && againJson && /无需升级/.test(againJson.说明) && againJson.迁移.length === 0 &&
      Object.keys(changes2).length === 0 && fs.readdirSync(under(project, "_升级备份")).length === 1,
    again.text.slice(0, 300) + JSON.stringify(changes2));

  /* 没有这个目录的项目：4 号的检测返回空，不影响别的迁移 */
  const plain = under(WORK, "没有旧编辑器的项目");
  copyDir(TEMPLATE, plain);
  check("没有 cherry 目录的项目：4 号的检测返回空（目录不存在不报错）",
    migrations.cherry清理计划(plain).文件.length === 0 && migrations.cherry清理计划(plain).目录.length === 0 &&
      migrations.MIGRATIONS.find((m) => m.id === 4).检测(plain).length === 0,
    JSON.stringify(migrations.cherry清理计划(plain)));

  /* 幂等：对同一个项目连续「执行」两次，第二次返回空 */
  const twice = under(WORK, "迁移4-幂等");
  fs.mkdirSync(under(twice, "资源/编辑器/cherry/子目录"), { recursive: true });
  fs.writeFileSync(under(twice, "资源/编辑器/cherry/a.js"), "旧\n", "utf8");
  fs.writeFileSync(under(twice, "资源/编辑器/cherry/子目录/b.css"), "旧\n", "utf8");
  const 执行4 = migrations.MIGRATIONS.find((m) => m.id === 4).执行;
  const first = 执行4(twice);
  const second = 执行4(twice);
  check("4 号迁移幂等：连续执行两次，第一次删干净（目录也删掉），第二次改了和跳过都是空",
    first.改了.join("|") === ["资源/编辑器/cherry/a.js", "资源/编辑器/cherry/子目录/b.css"].join("|") && first.跳过.length === 0 &&
      fs.existsSync(under(twice, "资源/编辑器")) && !fs.existsSync(under(twice, "资源/编辑器/cherry")) &&
      second.改了.length === 0 && second.跳过.length === 0,
    JSON.stringify([first, second]));
}

async function main() {
  fs.mkdirSync(WORK, { recursive: true });
  testRewrite();
  await testUpgradeCli();
  await testCherryCleanup();
  const failed = results.filter((r) => !r.ok);
  console.log("\n合计 " + results.length + " 条，通过 " + (results.length - failed.length) + "，失败 " + failed.length);
  process.exit(failed.length ? 1 : 0);
}
main().catch((err) => { console.error(err); process.exit(1); });
