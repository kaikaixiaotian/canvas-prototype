/* 批量给存量项目的原型页加画布桥（页面自带 资源/画布桥.js 后，画布卡里才有
   hover 和滚动区滚动；协议见 SKILL.md「画布桥」）。
   用法：node scripts/install-bridge.js <项目根> [--dry-run] [--quiet]
     --dry-run  只打印会改哪些文件，不写任何文件、不复制画布桥
     --quiet    只打汇总，不打每个文件的行
   做什么：
     1. 扫 原型/ 直接子级的 *.html（跳过 _ 、. 开头的名字和「废弃」目录；标注页不在 原型/，不加）；
     2. 已经引用 画布桥.js 的页面跳过；没引用的在 </body> 前插入一行
        <script src="../资源/画布桥.js"></script>（缩进和 </body> 那行一样；
        没有 </body> 就追加到文件末尾）；
     3. 项目里没有 资源/画布桥.js 时，把技能自带的复制过去（已存在不覆盖）；
     4. 项目的 资源/ 下所有 画布*.js 里都没有 canvas-bridge 时提示引擎未升级，照常插入（无害）。
   每个文件保持原来的编码和行尾；内容没变不重写；任何情况下不删除文件。 */
"use strict";
const fs = require("fs");
const path = require("path");

const SCRIPT_LINE = '<script src="../资源/画布桥.js"></script>';
const BRIDGE_MARK = "画布桥.js";                 /* 页面里出现这个串就算已引用 */
const ENGINE_MARK = "canvas-bridge";            /* 引擎里出现这个串说明已升级 */
const ENGINE_HINT = "画布引擎还没升级，画布桥暂时不生效，升级引擎后即可用";
const TEMPLATE_BRIDGE = path.join(__dirname, "..", "assets", "template", "资源", "画布桥.js");

/* —— 参数 —— */
const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const quiet = args.includes("--quiet");
const root = path.resolve(args.find((a) => !a.startsWith("--")) || ".");
if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
  console.error("项目目录不存在：" + root);
  process.exit(1);
}
const protoDir = path.join(root, "原型");
if (!fs.existsSync(protoDir) || !fs.statSync(protoDir).isDirectory()) {
  console.error("项目里没有 原型/ 目录：" + root);
  process.exit(1);
}

/* 编码：非 UTF-8 的文件跳过不碰（插入的引用行带中文，写错编码会变乱码） */
function decode(buffer) {
  const hasBom = buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf;
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
    return { text, hasBom };
  } catch (err) {
    return null;
  }
}

/* 行尾：按文件里占多数的那种来（现有内容一个字都不动，只有插入的新行用它） */
function detectEol(text) {
  const crlf = (text.match(/\r\n/g) || []).length;
  const lf = (text.match(/(?<!\r)\n/g) || []).length;
  return crlf > lf ? "\r\n" : "\n";
}

/* 在 </body> 前插入引用行：单独一行、缩进和 </body> 那行一样；没有 </body> 追加到末尾 */
function insertBeforeBody(text, eol) {
  const re = /<\/body\s*>/gi;
  let m, last = null;
  while ((m = re.exec(text)) !== null) last = m;           /* 取最后一个 </body> */
  if (!last) {
    const nl = /\r?\n$/.test(text) ? "" : eol;
    return { out: text + nl + SCRIPT_LINE + eol, where: "文件末尾" };
  }
  const lineStart = text.lastIndexOf("\n", last.index) + 1;
  const head = text.slice(lineStart, last.index);
  if (/^[ \t]*$/.test(head)) {                             /* </body> 独占一行：照它的缩进插 */
    return { out: text.slice(0, lineStart) + head + SCRIPT_LINE + eol + text.slice(lineStart), where: "</body> 前" };
  }
  return { out: text.slice(0, last.index) + SCRIPT_LINE + eol + text.slice(last.index), where: "</body> 前（拆行）" };
}

/* —— 页面清单：原型/ 直接子级的 *.html，跳过 _ 、. 开头和「废弃」 —— */
const pages = fs.readdirSync(protoDir, { withFileTypes: true })
  .filter((e) => e.isFile() && /\.html$/i.test(e.name))
  .filter((e) => !e.name.startsWith("_") && !e.name.startsWith(".") && e.name !== "废弃")
  .map((e) => e.name)
  .sort();

/* —— 画布桥脚本：项目里没有就复制技能自带的（已存在不覆盖） —— */
const bridgeDest = path.join(root, "资源", "画布桥.js");
let bridgeCopied = false;
if (!fs.existsSync(bridgeDest)) {
  if (dryRun) {
    console.log("将复制画布桥：" + TEMPLATE_BRIDGE + " -> " + bridgeDest);
  } else {
    fs.mkdirSync(path.dirname(bridgeDest), { recursive: true });
    fs.copyFileSync(TEMPLATE_BRIDGE, bridgeDest);
    bridgeCopied = true;
  }
}

/* —— 画布引擎有没有升级：项目 资源/ 下任一 画布*.js 里认不认 canvas-bridge
   （引擎拆成多个文件后，这个标记在 画布-交互.js 里，不能再只看 画布.js）。
   画布桥.js 是页面侧脚本，自己就发 canvas-bridge 消息，要排除，不然引擎没
   升级也会误判成已升级 —— */
const engineDir = path.join(root, "资源");
let engineOk = false;
if (fs.existsSync(engineDir) && fs.statSync(engineDir).isDirectory()) {
  engineOk = fs.readdirSync(engineDir).some((name) =>
    name !== "画布桥.js" && /^画布.*\.js$/i.test(name) &&
    fs.readFileSync(path.join(engineDir, name)).toString("utf-8").includes(ENGINE_MARK));
}
if (!engineOk) console.log(ENGINE_HINT);

/* —— 逐页处理 —— */
let inserted = 0, skipped = 0;
for (const name of pages) {
  const file = path.join(protoDir, name);
  const buf = fs.readFileSync(file);
  const decoded = decode(buf);
  if (!decoded) {
    if (!quiet) console.log(name + "  编码不是 UTF-8，跳过");
    continue;
  }
  const { text, hasBom } = decoded;
  if (text.includes(BRIDGE_MARK)) {
    skipped += 1;
    if (!quiet) console.log(name + "  已引用，跳过");
    continue;
  }
  const eol = detectEol(text);
  const { out, where } = insertBeforeBody(text, eol);
  if (dryRun) {
    if (!quiet) console.log(name + "  将插入（" + where + "）");
  } else {
    const body = Buffer.from(out, "utf-8");
    fs.writeFileSync(file, hasBom ? Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), body]) : body);
    if (!quiet) console.log(name + "  已插入（" + where + "）");
  }
  inserted += 1;
}

/* —— 汇总 —— */
console.log("处理页面 " + pages.length + " 个；已引用跳过 " + skipped + " 个；" +
  (dryRun ? "将插入 " : "新插入 ") + inserted + " 个" +
  (dryRun ? "（dry-run，未写入）" : ""));
console.log("画布桥：" + (fs.existsSync(bridgeDest)
  ? (bridgeCopied ? "已复制到 " + bridgeDest : "项目里已有，未覆盖")
  : "未复制（dry-run）"));
console.log("画布引擎：" + (engineOk ? "已升级（认画布桥）" : "未升级"));
