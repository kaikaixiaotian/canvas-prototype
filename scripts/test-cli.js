/* P4 CLI 端到端验收（2.0）：new → new-page → add-page → edit-page → verify → snapshot。
   用法：node scripts/test-cli.js [输出基目录]
   每次在唯一子目录创建全新临时项目，不清理旧输出；全部通过退出码 0，任一失败退出码 1。 */
"use strict";
const path = require("path");
const fs = require("fs");
const vm = require("vm");
const { spawnSync } = require("child_process");

const WORKSPACE = path.resolve(__dirname, "..");
const CLI = path.join(__dirname, "prototype-cli.js");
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

function main() {
  fs.mkdirSync(WORK, { recursive: true });
  const project = path.join(WORK, "报销项目");
  const manifestFile = path.join(project, "页面清单.js");

  /* ① help 与 new */
  const help = cli(["help"]);
  check("help 输出命令路由（new/new-component/new-page/add-page/edit-page/lint/verify）", help.status === 0 &&
    ["new-component", "new-page", "add-page", "edit-page", "lint", "verify"].every((k) => help.stdout.includes(k)), help.text);

  const created = cli(["new", project, "--title", "费用报销", "--name", "费用报销系统", "--export-name", "费用报销-画布"]);
  check("new 创建项目并首次同步", created.status === 0 && fs.existsSync(path.join(project, "index.html")) &&
    fs.existsSync(path.join(project, "资源/拼装台.js")) && fs.existsSync(path.join(project, "页面索引.js")), created.text);
  const m0 = manifestOf(project);
  check("new 写入标题/画布名/导出前缀并默认清示例",
    m0.标题 === "费用报销" && m0.名称 === "费用报销系统" && m0.导出文件名 === "费用报销-画布" &&
    m0.流程框.length === 0 && !fs.existsSync(path.join(project, "原型/示例-首页.page.js")) &&
    !fs.existsSync(path.join(project, "原型/示例-详情.html")) &&
    !fs.existsSync(path.join(project, "标注/示例-首页-标注.html")) &&
    !fs.existsSync(path.join(project, "快照")) && !fs.existsSync(path.join(project, "构建")), JSON.stringify(m0));
  const route0 = evalJs(path.join(project, "原型/组件/公共/路由.js"), "路由");
  check("new 清空示例路由（无死链）", Object.keys(route0).length === 0, JSON.stringify(route0));

  const keep = path.join(WORK, "保留示例项目");
  const kept = cli(["new", keep, "--title", "保留示例", "--keep-examples", "--no-sync"]);
  const mk = manifestOf(keep);
  check("new --keep-examples 保留示例并保注释改标题",
    kept.status === 0 && fs.existsSync(path.join(keep, "原型/示例-首页.page.js")) &&
    fs.existsSync(path.join(keep, "原型/示例-详情.html")) &&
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

  /* ② new-page：第一页顺手建流程框，后续追加/插入/引用组件 */
  const p1 = cli(["new-page", project, "--name", "报销列表", "--size", "1440x900", "--arrow", "去填写"]);
  check("new-page 创建第一张声明页并新建流程框", p1.status === 0 && p1.stdout.includes("报销列表流程") &&
    fs.existsSync(path.join(project, "原型/报销列表.page.js")) &&
    fs.readFileSync(path.join(project, "原型/报销列表.page.js"), "utf8").includes('"尺寸": "1440x900"'), p1.text);
  const p2 = cli(["new-page", project, "--name", "填写报销单", "--size", "1440x900", "--frame", "报销列表流程", "--arrow", "看手机"]);
  const p3 = cli(["new-page", project, "--name", "手机详情", "--size", "390x844", "--frame", "报销列表流程", "--arrow", "提交完成"]);
  check("new-page 追加到已有流程框", p2.status === 0 && p3.status === 0, p2.text + p3.text);
  let m1 = manifestOf(project);
  check("清单含 3 页并保留箭头/尺寸声明",
    m1.流程框.length === 1 && m1.流程框[0].名称 === "报销列表流程" &&
    m1.流程框[0].页面.map((p) => p.名称).join(",") === "报销列表,填写报销单,手机详情" &&
    m1.流程框[0].页面[0].箭头 === "去填写" && m1.流程框[0].页面[2].箭头 === "提交完成",
    JSON.stringify(m1.流程框));
  const idx1 = indexOf(project);
  check("new-page 自动同步页面索引（尺寸/指纹）",
    idx1.页面["原型/报销列表.page.js"].宽 === 1440 && idx1.页面["原型/填写报销单.page.js"].高 === 900 &&
    idx1.页面["原型/手机详情.page.js"].宽 === 390 && idx1.页面["原型/手机详情.page.js"].高 === 844 &&
    /^[0-9a-f]{64}$/.test(idx1.页面["原型/报销列表.page.js"].指纹), JSON.stringify(idx1.页面));
  const idxRaw = fs.readFileSync(path.join(project, "页面索引.js"), "utf8");
  check("同步后保留 .page.js 双轨索引条目", !idxRaw.includes("N-声明页") && Object.keys(idx1.页面).length === 3);

  const compPage = cli(["new-page", project, "--name", "费用总览", "--component", "cost-card", "--title", "费用总览卡片", "--after", "填写报销单"]);
  m1 = manifestOf(project);
  check("new-page --component 校验组件并引用；--after 插到指定页后",
    compPage.status === 0 && compPage.stdout.includes("报销列表流程") &&
    m1.流程框[0].页面.map((p) => p.名称).join(",") === "报销列表,填写报销单,费用总览,手机详情" &&
    fs.readFileSync(path.join(project, "原型/费用总览.page.js"), "utf8").includes('"组件": "cost-card"'),
    compPage.text + JSON.stringify(m1.流程框[0].页面));

  /* ③ add-page：已有文件登记 / 带 query 状态 / 插入 / 重复与缺文件拦截 */
  const add = cli(["add-page", project, "--name", "填写完成", "--file", "原型/填写报销单.page.js?scene=done",
    "--after", "填写报销单", "--arrow", "返回列表"]);
  check("add-page 登记已有文件并保注释", add.status === 0 && add.stdout.includes("填写完成") &&
    add.stdout.includes("报销列表流程") && fs.readFileSync(manifestFile, "utf8").includes("页面清单（prototype-cli new 创建"),
    add.text);
  m1 = manifestOf(project);
  check("add-page 插入到 --after 之后且保留 query 状态",
    m1.流程框[0].页面.length === 5 &&
    m1.流程框[0].页面.map((p) => p.名称).join(",") === "报销列表,填写报销单,填写完成,费用总览,手机详情" &&
    m1.流程框[0].页面[2].文件 === "原型/填写报销单.page.js?scene=done" && m1.流程框[0].页面[2].箭头 === "返回列表",
    JSON.stringify(m1.流程框[0].页面));
  const dup = cli(["add-page", project, "--name", "填写完成", "--file", "原型/填写报销单.page.js", "--frame", "报销列表流程"]);
  check("add-page 拒绝同名页面", dup.status !== 0 && dup.text.includes("同名页面"), dup.text);
  const missingFile = cli(["add-page", project, "--name", "不存在", "--file", "原型/不存在.html", "--frame", "报销列表流程"]);
  check("add-page 拒绝不存在的文件", missingFile.status !== 0 && missingFile.text.includes("不存在"), missingFile.text);
  const badFrame = cli(["add-page", project, "--name", "无框", "--file", "原型/填写报销单.page.js", "--frame", "不存在框"]);
  check("add-page 拒绝不存在的流程框", badFrame.status !== 0 && badFrame.text.includes("找不到流程框"), badFrame.text);
  check("失败的 add-page 不修改清单", manifestOf(project).流程框[0].页面.length === 5);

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
    fs.readFileSync(manifestFile, "utf8").includes("// 流程框示例："), JSON.stringify(firstPage));

  /* ⑤ 重复新建拒绝、不覆盖已有声明页 */
  const beforeReject = fs.readFileSync(path.join(project, "原型/报销列表.page.js"), "utf8");
  const dupNew = cli(["new-page", project, "--name", "报销列表", "--no-sync"]);
  check("new-page 拒绝覆盖同名声明页", dupNew.status !== 0 && fs.readFileSync(path.join(project, "原型/报销列表.page.js"), "utf8") === beforeReject,
    dupNew.text);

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

  const snapshotCmd = cli(["snapshot", project, "--only", "报销列表", "--no-sync"]);
  check("snapshot 子命令转发增量捕获参数", snapshotCmd.status === 0 && snapshotCmd.stdout.includes("报销列表"), snapshotCmd.text);

  /* ⑦ 2.0 体检：声明页 schema / 未注册组件 / 同名双轨冲突 */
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
  check("2.0 体检拦截未注册组件与 HTML/JSON 同名冲突",
    badLint.status !== 0 && lintReport && lintReport.版本 === 2 &&
    lintMsgs.includes("未注册的组件") && lintMsgs.includes("不能共存"), badLint.text.slice(0, 500));
  for (const f of [badPage, conflictJs, conflictHtml]) { try { fs.unlinkSync(f); } catch (err) { /* 清理测试夹具 */ } }
  const cleanLint = cli(["lint", project, "--json"]);
  check("2.0 体检清理夹具后通过", cleanLint.status === 0, cleanLint.text.slice(0, 300));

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
