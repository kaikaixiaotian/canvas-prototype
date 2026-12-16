/* P4 标准任务集自动复跑（2.0 侧）：用 CLI 走 T1–T5，记录工具往返、墙钟、一次通过率。
   用法：node scripts/benchmark-tasks.js [输出目录] [--no-snapshot] [--only T1,T3] [--json] [--label 2.0]
   说明：token 不由脚本伪造，需由运行 agent 的环境另行记录；1.x 对照需在旧技能环境复跑同一组 prompt。
   每次在唯一子目录生成项目，不清理旧结果。 */
"use strict";
const path = require("path");
const fs = require("fs");
const { spawnSync } = require("child_process");

const WORKSPACE = path.resolve(__dirname, "..");
const CLI = path.join(__dirname, "prototype-cli.js");
const ANNOT_SRC = path.join(WORKSPACE, "assets/template/标注/示例-首页-标注.html");
const rawArgs = process.argv.slice(2);
const flags = {};
const pos = [];
for (let i = 0; i < rawArgs.length; i += 1) {
  const a = rawArgs[i];
  if (a === "--no-snapshot" || a === "--json") flags[a.slice(2)] = true;
  else if (a === "--only" || a === "--label") { flags[a.slice(2)] = rawArgs[i + 1]; i += 1; }
  else pos.push(a);
}
const BASE = path.resolve(pos[0] || path.join(__dirname, "../out/benchmark-tasks"));
const WORK = path.join(BASE, "run-" + process.pid + "-" + Date.now());
const PROJECT = path.join(WORK, "费用报销");

let current = null;
function begin(id, name, prompt) {
  current = { 任务: id, 名称: name, 提示词: prompt, 步骤: [], 工具往返: 0, 墙钟ms: 0, 一次通过: false };
}
function call(desc, cmd, args, fsOp) {
  const t0 = Date.now();
  let ok = false, error = "";
  if (fsOp) {
    try { fsOp(); ok = true; } catch (err) { error = String(err && err.message || err); }
  } else {
    const r = spawnSync(process.execPath, [cmd].concat(args), {
      cwd: WORKSPACE, encoding: "utf8", maxBuffer: 32 * 1024 * 1024, env: process.env,
    });
    ok = r.status === 0;
    if (!ok) error = String((r.stderr || r.stdout || "").trim()).slice(-400);
  }
  const step = { 操作: desc, ok, ms: Date.now() - t0 };
  if (!ok) step.错误 = error;
  current.步骤.push(step);
  current.工具往返 += 1;
  current.墙钟ms += step.ms;
  if (!ok) throw new Error(desc + " 失败：" + error);
}
function cli(desc, args) { call(desc, CLI, args); }
function verify() {
  const args = ["verify", PROJECT, "--json"];
  if (flags["no-snapshot"]) args.push("--no-snapshot");
  cli("verify 同步+体检+构建" + (flags["no-snapshot"] ? "" : "+快照"), args);
}
function end() {
  current.一次通过 = current.步骤.every((s) => s.ok);
  return current;
}

function runT1() {
  begin("T1", "新建 3 页项目",
    "用画布模板新建「费用报销」原型：报销列表（1440×900，带标注）、填写报销单（1440×900）、报销详情-手机（390×844）。列表 → 填写 → 手机详情顺序连线。");
  cli("new 费用报销项目", ["new", PROJECT, "--title", "费用报销", "--name", "费用报销系统", "--export-name", "费用报销-画布"]);
  call("写入标注文件（复用标准标注骨架）", null, null, () => {
    const dst = path.join(PROJECT, "标注/费用报销-标注.html");
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(ANNOT_SRC, dst);
  });
  cli("new-page 报销列表并挂标注", ["new-page", PROJECT, "--name", "报销列表", "--size", "1440x900", "--annotation", "标注/费用报销-标注.html", "--arrow", "去填写"]);
  cli("new-page 填写报销单", ["new-page", PROJECT, "--name", "填写报销单", "--size", "1440x900", "--frame", "报销列表流程", "--arrow", "看手机"]);
  cli("new-page 报销详情-手机", ["new-page", PROJECT, "--name", "报销详情-手机", "--size", "390x844", "--frame", "报销列表流程"]);
  verify();
  return end();
}
function runT2() {
  begin("T2", "加一页", "在 T1 项目的「填写报销单」后面加一页「提交成功」（1440×900），连箭头「点击提交」。");
  cli("new-page --after 填写报销单", ["new-page", PROJECT, "--name", "提交成功", "--size", "1440x900", "--after", "填写报销单", "--arrow", "点击提交"]);
  verify();
  return end();
}
function runT3() {
  begin("T3", "改一行清单", "把 T1 项目里「报销列表」卡片的标题色改成红色（#F5222D）。");
  cli("edit-page 标题色", ["edit-page", PROJECT, "--page", "报销列表", "--title-color", "#F5222D"]);
  verify();
  return end();
}
function runT4() {
  begin("T4", "写标注", "给「报销详情-手机」挂一份标注：黄/青两条色带与正文，并挂到对应页卡。");
  call("写入标注文件", null, null, () => {
    const dst = path.join(PROJECT, "标注/报销详情-手机-标注.html");
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(ANNOT_SRC, dst);
  });
  cli("edit-page 挂标注", ["edit-page", PROJECT, "--page", "报销详情-手机", "--annotation", "标注/报销详情-手机-标注.html"]);
  verify();
  return end();
}
function runT5() {
  begin("T5", "挂笔记", "给「填写报销单」页面挂一条评审笔记：「按钮文案定为「提交报销」，主按钮样式全项目统一。」");
  call("写入笔记 Markdown", null, null, () => {
    const dir = path.join(PROJECT, "笔记/填写报销单");
    fs.mkdirSync(dir, { recursive: true });
    const now = "2026-12-15 16:00";
    fs.writeFileSync(path.join(dir, "页面.md"), [
      "---", "页面: 填写报销单", "组件: @page", "名称: 填写报销单 · 整页", "路径: 填写报销单",
      "位置: 0, 0 · 1440×900", "创建: " + now, "修改: " + now, "修订: 1", "---", "",
      "按钮文案定为「提交报销」，主按钮样式全项目统一。", "",
    ].join("\n"), "utf8");
  });
  verify();
  return end();
}

const TASKS = [["T1", runT1], ["T2", runT2], ["T3", runT3], ["T4", runT4], ["T5", runT5]];
const only = flags.only ? String(flags.only).split(/[,，]/).map((s) => s.trim().toUpperCase()).filter(Boolean) : null;
const results = [];
let fatal = null;
fs.mkdirSync(WORK, { recursive: true });
for (const [id, fn] of TASKS) {
  if (only && !only.includes(id)) continue;
  try { results.push(fn()); }
  catch (err) {
    if (current) { current.失败 = String(err.message || err); results.push(end()); }
    fatal = err;
    break;
  }
}
const totals = {
  工具往返: results.reduce((n, r) => n + r.工具往返, 0),
  墙钟ms: results.reduce((n, r) => n + r.墙钟ms, 0),
  一次通过: results.filter((r) => r.一次通过).length,
  任务数: results.length,
  一次通过率: results.length ? Math.round(results.filter((r) => r.一次通过).length / results.length * 100) / 100 : 0,
  token: null,
  备注: "token 不在脚本内伪造；由运行 agent 环境记录。1.x 基线需在旧技能环境按同一 prompt 复跑。",
};
const report = { 版本: flags.label || "2.0", 生成时间: new Date().toISOString(), 项目: PROJECT, 快照: !flags["no-snapshot"], 任务: results, 合计: totals };
fs.writeFileSync(path.join(WORK, "结果.json"), JSON.stringify(report, null, 2), "utf8");
if (flags.json) console.log(JSON.stringify(report, null, 2));
else {
  console.log("P4 标准任务复跑（" + report.版本 + "）：" + path.join(WORK, "结果.json"));
  results.forEach((r) => console.log((r.一次通过 ? "✔ " : "✘ ") + r.任务 + " " + r.名称 +
    "  往返 " + r.工具往返 + "  墙钟 " + (r.墙钟ms / 1000).toFixed(1) + "s" + (r.失败 ? "  " + r.失败 : "")));
  console.log("合计：任务 " + totals.任务数 + "，工具往返 " + totals.工具往返 + "，墙钟 " +
    (totals.墙钟ms / 1000).toFixed(1) + "s，一次通过 " + totals.一次通过 + "/" + totals.任务数);
}
process.exit(fatal ? 1 : 0);
