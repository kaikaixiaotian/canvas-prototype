/* canvas-prototype 2.0 体检（P4）：旧版体检全部规则 + 2.0 约束一起执行。
   用法：node scripts/lint-2.js <项目根> [--json]
   在旧版体检（死链/路由/超卡/颜色/重复片段/组件布局与稳定标记/清单/笔记等）之上追加：
     - 原型/*.page.js：JS 可执行、window.画布页面 存在、schema 校验、组件登记校验、data-note 唯一；
     - 同名 HTML 与 JSON 双形态冲突；
     - 多个声明页重名；
     - 页面索引里的声明页条目与当前文件指纹是否一致（过期给警告，运行同步即可刷新）。
   错误非 0 时退出码 1；--json 输出合并后的机器可读报告。 */
"use strict";
const path = require("path");
const fs = require("fs");
const vm = require("vm");
const crypto = require("crypto");
const { spawnSync } = require("child_process");
const schema = require("./lib/page-schema.js");

const args = process.argv.slice(2);
const AS_JSON = args.includes("--json");
const root = path.resolve(args.find((a) => !a.startsWith("--")) || ".");
const OLD_LINT = path.join(require("./lib/legacy-root.js").LEGACY_ROOT, "lint-prototype.js");

function loadJs(file, key) {
  const sb = { window: {} };
  vm.runInNewContext(fs.readFileSync(file, "utf8"), sb);
  return sb.window[key];
}
function main() {
  const issues = [];
  const push = (级别, 类别, 文件, 信息, 行) => issues.push({ 级别, 类别, 文件, 行: 行 || null, 信息 });

  if (!fs.existsSync(path.join(root, "index.html"))) {
    push("错误", "项目", "index.html", "项目根缺 index.html：" + root, null);
  }

  /* ① 旧版体检（作为 2.0 的子集规则） */
  if (!fs.existsSync(OLD_LINT)) {
    push("错误", "2.0体检", "scripts/lint-prototype.js", "找不到旧版体检脚本：" + OLD_LINT, null);
  } else {
    const r = spawnSync(process.execPath, [OLD_LINT, root, "--json"], { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
    let old = null;
    try { old = JSON.parse(r.stdout || ""); } catch (err) { old = null; }
    if (!old || !Array.isArray(old.问题)) {
      push("错误", "2.0体检", "scripts/lint-prototype.js",
        "旧版体检未返回可解析 JSON（exit " + r.status + "）：" + String((r.stderr || r.stdout || "").trim()).slice(0, 240), null);
    } else {
      /* 旧版体检把 .page.js 当 HTML 页扫描，会误报「没有 data-page-size」；
         声明式页面的尺寸由下面的 schema 校验负责，这里过滤掉该误报。 */
      old.问题.forEach((v) => {
        if (/\.page\.js$/i.test(v.文件 || "") && v.类别 === "页面写法" && /没有声明尺寸/.test(v.信息 || "")) return;
        push(v.级别, v.类别, v.文件, v.信息, v.行);
      });
    }
  }

  /* ② 声明式页面 schema 与组件登记 */
  const protoDir = path.join(root, "原型");
  let registry = {};
  const regFile = path.join(protoDir, "组件/公共/登记表.js");
  if (fs.existsSync(regFile)) {
    try { registry = loadJs(regFile, "组件登记") || {}; } catch (err) {
      push("错误", "组件", "原型/组件/公共/登记表.js", "组件登记表解析失败：" + err.message, null);
    }
  }
  const pageFiles = fs.existsSync(protoDir)
    ? fs.readdirSync(protoDir, { withFileTypes: true }).filter((e) => e.isFile() && /\.page\.js$/i.test(e.name)).map((e) => e.name).sort()
    : [];
  let index = null;
  const idxFile = path.join(root, "页面索引.js");
  if (fs.existsSync(idxFile)) {
    try { index = loadJs(idxFile, "页面索引"); } catch (err) {
      push("错误", "页面索引", "页面索引.js", "页面索引解析失败：" + err.message, null);
    }
  }
  const nameMap = new Map();
  for (const name of pageFiles) {
    const rel = "原型/" + name;
    const abs = path.join(protoDir, name);
    const text = fs.readFileSync(abs, "utf8");
    const stem = name.replace(/\.page\.js$/i, "");
    if (fs.existsSync(path.join(protoDir, stem + ".html"))) {
      push("错误", "声明页schema", rel, "同名的 .html 与 .page.js 不能共存：" + stem, 1);
    }
    let def = null;
    try {
      def = loadJs(abs, "画布页面");
    } catch (err) {
      push("错误", "声明页schema", rel, "不是合法可静态加载的声明式页面：" + err.message, 1);
    }
    if (!def) {
      if (!issues.some((x) => x.文件 === rel)) push("错误", "声明页schema", rel, "缺 window.画布页面", 1);
      continue;
    }
    const checked = schema.校验页面(def, { 组件登记: registry });
    checked.错误.forEach((msg) => push("错误", "声明页schema", rel, msg, 1));
    checked.警告.forEach((msg) => push("警告", "声明页schema", rel, msg, 1));
    const displayName = String(def.名称 || "");
    if (displayName) {
      if (nameMap.has(displayName)) push("警告", "声明页schema", rel, "与 " + nameMap.get(displayName) + " 的页面名称重复：" + displayName, 1);
      else nameMap.set(displayName, rel);
    }
    if (index && index.页面) {
      const entry = index.页面[rel];
      const fp = crypto.createHash("sha256").update(text, "utf8").digest("hex");
      if (!entry) push("警告", "页面索引", rel, "页面索引缺少此声明页（运行同步脚本刷新）", 1);
      else if (entry.指纹 && entry.指纹 !== fp) push("警告", "页面索引", rel, "页面索引指纹已过期（运行同步脚本刷新）", 1);
    }
  }

  const counts = { 错误: 0, 警告: 0, 提示: 0 };
  issues.forEach((v) => { if (counts[v.级别] !== undefined) counts[v.级别] += 1; });
  const report = { 项目: root, 版本: 2, 汇总: counts, 问题: issues };
  if (AS_JSON) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log("2.0 体检：" + root);
    issues.forEach((v) => {
      const mark = v.级别 === "错误" ? "✘" : v.级别 === "警告" ? "⚠" : "·";
      console.log(mark + " [" + v.类别 + "] " + v.文件 + (v.行 ? ":" + v.行 : "") + "  " + v.信息);
    });
    console.log("\n2.0 体检汇总：错误 " + counts.错误 + "、警告 " + counts.警告 + "、提示 " + counts.提示 +
      "（错误非 0 时退出码为 1）");
  }
  return counts.错误 === 0 ? 0 : 1;
}
try { process.exitCode = main(); } catch (err) {
  console.error("2.0 体检失败：" + (err && err.stack ? err.stack : err));
  process.exitCode = 1;
}
