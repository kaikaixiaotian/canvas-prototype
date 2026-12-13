/* 发布打包：把当前提交（HEAD）的全部已跟踪文件打成 zip，放进 releases/，发 GitHub Release 用。
   用法：node scripts/build-release.js
   从哪个目录运行都行——仓库根按脚本自己的位置推算。打出来的文件是
   releases/canvas-prototype-<版本号>.zip，版本号读自 SKILL.md 的 frontmatter，
   zip 顶层带 canvas-prototype/ 文件夹（技能安装时文件夹名必须是这个）。
   打包前做三样检查，过不去就退出（退出码 1）：
     1. 已跟踪文件有改动没提交——压缩包只装已提交的内容，先提交再打包；
     2. assets/、scripts/、references/ 下有未跟踪的新文件——git archive 只打已提交的内容，
        这些文件既进不了包，第 1 条的已跟踪检查也看不见它们，先 git add 并提交再打包；
     3. v<版本号> 标签已存在但不指向当前提交——压缩包会和标签对不上。
   它只打包，不提交、不打标签、不发布；打完把接下来的命令打印出来，人自己执行。
   压缩包不进 git：.gitignore 忽略 releases/ 下的 zip，只保留 README.md。 */
"use strict";
const { execFileSync } = require("child_process");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const GIT = ["-c", "core.quotePath=false"];   /* 中文文件名原样显示，不用八进制转义 */

/* 在仓库根目录跑一条 git 命令，返回 stdout 字符串；命令失败时抛错 */
function git(args) {
  return execFileSync("git", GIT.concat(args), { cwd: ROOT, encoding: "utf8" });
}

/* 跑一条允许失败的 git 命令：失败时（比如标签不存在）返回 null */
function gitTry(args) {
  try {
    return git(args);
  } catch (err) {
    return null;
  }
}

function die(message) {
  console.error(message);
  process.exit(1);
}

/* 从 SKILL.md 的 frontmatter 里取 version: */
function readVersion() {
  const skillPath = path.join(ROOT, "SKILL.md");
  if (!fs.existsSync(skillPath)) die("找不到 SKILL.md：" + skillPath);
  const text = fs.readFileSync(skillPath, "utf8");
  const front = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  const scope = front ? front[1] : text;   /* 没找到 frontmatter 就全文找 */
  const match = scope.match(/^version:[ \t]*(\S+?)[ \t]*$/m);
  if (!match) die("SKILL.md 的 frontmatter 里没有 version: 这一行，没法确定版本号");
  return match[1];
}

/* 从 README.md 里取「技能 x.y.z」，只用来跟 SKILL.md 的版本对一对 */
function readmeVersion() {
  const readmePath = path.join(ROOT, "README.md");
  if (!fs.existsSync(readmePath)) return null;
  const match = fs.readFileSync(readmePath, "utf8").match(/技能\s*(\d+\.\d+\.\d+)/);
  return match ? match[1] : null;
}

const VERSION = readVersion();
const readmeVer = readmeVersion();
if (readmeVer && readmeVer !== VERSION) {
  console.error("提醒：SKILL.md 的版本是 " + VERSION + "，README.md 里写的却是「技能 " + readmeVer + "」，记得把两处改成一致。");
}

/* 干净检查：已跟踪文件有改动没提交（含已暂存没提交的）就中止 */
const dirty = git(["status", "--porcelain", "--untracked-files=no"]);
if (dirty.trim()) {
  die("下面这些已跟踪文件改动还没提交，压缩包只包含已提交的内容，先提交再打包：\n" +
      dirty.replace(/\n+$/, "").split("\n").map((line) => "  " + line).join("\n"));
}

/* 未跟踪检查：assets/、scripts/、references/ 下有没提交的新文件也中止——
   压缩包是 git archive HEAD，只包含已提交的内容，未跟踪的新文件进不了包，
   上面那条已跟踪检查又看不见它们，不拦就会打出一个缺文件的包而检查全过 */
const untracked = git(["status", "--porcelain", "--untracked-files=all"])
  .split("\n")
  .filter((line) => line.startsWith("?? "))
  .map((line) => line.slice(3).trim())
  .filter(Boolean);
const untrackedInZip = untracked.filter((f) => /^(assets|scripts|references)\//.test(f));
if (untrackedInZip.length) {
  die("下面这些新文件还没被 git 跟踪，压缩包只包含已提交的内容，它们不会进包，先 git add 并提交再打包：\n" +
      untrackedInZip.map((f) => "  " + f).join("\n"));
}

/* 标签检查：v<版本号> 已存在但不指向当前提交就中止，免得压缩包和标签对不上 */
const tagName = "v" + VERSION;
const head = git(["rev-parse", "HEAD"]).trim();
const tagRaw = gitTry(["rev-parse", "--verify", "--quiet", "refs/tags/" + tagName + "^{commit}"]);
const tagExists = tagRaw !== null;
if (tagExists && tagRaw.trim() !== head) {
  die("标签 " + tagName + " 已存在，指向的是另一次提交（" + tagRaw.trim().slice(0, 12) +
      "），当前 HEAD 是 " + head.slice(0, 12) + "，压缩包会和标签对不上。" +
      "要重发这个版本，先把标签挪过来：git tag -f " + tagName + " HEAD；或者改 SKILL.md 里的版本号。");
}

/* 打包：git archive 打出当前提交的全部已跟踪文件，顶层带 canvas-prototype/ 文件夹 */
const outName = "canvas-prototype-" + VERSION + ".zip";
const outPath = "releases/" + outName;
fs.mkdirSync(path.join(ROOT, "releases"), { recursive: true });
if (fs.existsSync(path.join(ROOT, outPath))) {
  console.log("输出文件已存在，覆盖：" + outPath);
}
try {
  git(["archive", "--format=zip", "--prefix=canvas-prototype/", "-o", outPath, "HEAD"]);
} catch (err) {
  die("打包失败（git archive）：" + ((err.stderr && err.stderr.trim()) || err.message));
}

/* 报告：路径、大小、sha256、文件个数，以及接下来的建议命令（脚本自己不执行） */
const zipPath = path.join(ROOT, outPath);
const sizeMB = (fs.statSync(zipPath).size / (1024 * 1024)).toFixed(2);
const sha256 = crypto.createHash("sha256").update(fs.readFileSync(zipPath)).digest("hex");
const fileCount = git(["ls-tree", "-r", "--name-only", "HEAD"]).split("\n").filter(Boolean).length;

console.log("打包完成：");
console.log("  文件：" + outPath);
console.log("  大小：" + sizeMB + " MB");
console.log("  sha256：" + sha256);
console.log("  文件个数：" + fileCount);
console.log("");
console.log("接下来（在仓库根目录执行）：");
if (!tagExists) console.log("  git tag " + tagName);
console.log("  git push origin " + tagName);
console.log('  gh release create ' + tagName + ' ' + outPath + ' --title "canvas-prototype ' + VERSION + '" --generate-notes');
