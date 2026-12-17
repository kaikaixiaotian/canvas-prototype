/* 路径引用检查（2.2）：技能入口、README、CLI help、脚本里的提示文字、模板注释里提到的文件都要真实存在。
   背景：工作区里删掉一批历史文档以后，SKILL.md 的路由表、README、脚本注释还指着它们——agent 照着读会扑空，
   baseline.js 甚至把「读不到的文档」按 0 字节算进指标。这条检查让这种悬空引用在 CI 里变红。
   查哪些文件：SKILL.md、README.md、CLI help 文本、scripts/ 下的脚本、assets/template/ 里的文件（会复制进每个项目）、
   references/ 下的参考文档。docs/ 目录本身不查（放历史和方案，里面的证据行会提到已经删掉的文件）。
   查什么引用：docs 下和 references 下的文件，以及 scripts 目录里的 js。项目里的相对路径（资源、原型、标注下面）不受影响。
   用法：node scripts/check-refs.js      全部存在退出码 0，有缺失退出码 1 并逐条列出。 */
"use strict";
const path = require("path");
const fs = require("fs");

const ROOT = path.resolve(__dirname, "..");
/* 不扫的目录：生成物、依赖、隐藏目录、第三方编辑器、测试夹具（夹具是旧文件的原文） */
const SKIP_DIRS = new Set(["node_modules", "out", "corpus", "baseline", "fixtures", "screenshots", "编辑器"]);
const SCAN_EXT = /\.(js|md|html|css|vbs)$/;
const RE = /(docs|references)\/[A-Za-z0-9_.\u4e00-\u9fa5\/-]+\.(md|js|html|json|jpg|png)|scripts\/[A-Za-z0-9_-]+\.js/g;

/* root 下的一个路径：相对路径拼成绝对路径，并校验没跑出 root */
function under(root, rel) {
  const base = path.resolve(root);
  const abs = path.resolve(base, rel);
  if (abs !== base && !abs.startsWith(base + path.sep)) throw new Error("路径跑出目录之外：" + rel);
  return abs;
}

function walk(dir, rel, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith(".") || SKIP_DIRS.has(e.name)) continue;
    const r = rel ? rel + "/" + e.name : e.name;
    if (e.isDirectory()) walk(under(dir, e.name), r, out);
    else if (e.isFile() && SCAN_EXT.test(e.name)) out.push(r);
  }
  return out;
}

/* 一段文本里的文件引用，带上行号 */
function refsIn(name, text) {
  const out = [];
  for (const m of text.matchAll(RE)) {
    out.push({ 文件: name, 行: text.slice(0, m.index).split("\n").length, 引用: m[0] });
  }
  return out;
}

function main() {
  const sources = [];
  ["SKILL.md", "README.md"].forEach((f) => { if (fs.existsSync(under(ROOT, f))) sources.push([f, fs.readFileSync(under(ROOT, f), "utf8")]); });
  let help = "";
  try {
    help = require("./prototype-cli.js").HELP;
  } catch (err) {
    console.error("读不到 CLI 的 help 文本：" + err.message);
    process.exit(1);
  }
  if (typeof help === "string") sources.push(["prototype-cli.js help", help]);
  const self = "scripts/" + path.basename(__filename);
  const files = ["scripts", "assets/template", "references"].filter((d) => fs.existsSync(under(ROOT, d)))
    .reduce((acc, d) => acc.concat(walk(under(ROOT, d), d, [])), [])
    .filter((rel) => rel !== self);
  for (const rel of files) sources.push([rel, fs.readFileSync(under(ROOT, rel), "utf8")]);

  const all = [];
  sources.forEach(([name, text]) => { refsIn(name, text).forEach((x) => all.push(x)); });
  const missing = all.filter((x) => !fs.existsSync(under(ROOT, x.引用)));
  console.log("引用检查：" + sources.length + " 个来源，共 " + all.length + " 处文件引用，缺失 " + missing.length + " 处。");
  missing.forEach((x) => console.log("  ✘ " + x.文件 + ":" + x.行 + "  →  " + x.引用));
  process.exit(missing.length ? 1 : 0);
}
main();
