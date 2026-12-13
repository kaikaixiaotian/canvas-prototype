/* 把存量项目升级到新版画布引擎：把技能里拆分后的引擎文件（个数以下面 ENGINE_FILES 清单为准）
   复制进项目的 资源/，并按新的加载顺序重写 index.html（保留项目自己的 <title>）。
   用法：node scripts/upgrade-engine.js <项目根> [--dry-run] [--quiet]
     <项目根>   含 页面清单.js 和 index.html 的画布项目文件夹
     --dry-run  只列出会复制/替换/备份哪些文件，不写任何文件
     --quiet    只打汇总，不打每个文件的行
   做什么：
     1. 校验项目根：没有 页面清单.js 或 index.html 就报错退出（退出码 1）——不是画布项目；
     2. 技能 assets/template/资源/ 下的全部引擎文件（画布.js、画布-页面.js、画布-排版.js、
        画布-连线.js、画布-交互.js、快照源.js、画布桥.js、画布-导出.js、导出画布.js、
        目录抽屉.js、画布.css、画布-笔记.js、笔记渲染.js、笔记库.js、画布-笔记编辑.js、
        笔记编辑器.js、本地服务.js、服务客户端.js，以及 编辑器/cherry/ 下第三方编辑器的
        运行文件（js、css、字体、LICENSE、版本与来源.txt）——
        以 ENGINE_FILES 为准）
        复制到 <项目根>/资源/；逐个按字节比较，内容相同的跳过；
     3. <项目根>/index.html 按技能的 assets/template/index.html 重写：脚本引用顺序、DOM 结构
        都用技能版，只把项目原来的 <title> 带过来（没有 <title> 就用模板的）；
        项目里模板没有的额外 <script>（自定义 src 或内联脚本）会原样保留、追加在模板自己的
        脚本之后，不会丢；
     4. 任何会被覆盖的已有文件（内容与技能版不同，含 index.html）覆盖前先复制到
        <项目根>/_升级备份/<时间戳>/，保持相对路径（如 _升级备份/20261211-153000/资源/画布.js）；
        项目里本来不存在、这次新增的文件不备份；同一次运行的全部备份放同一个时间戳目录。
   幂等：全部引擎文件内容都相同、index.html 也相同时，输出「已是新引擎，无需升级」，
   什么都不改、不建备份目录。
   任何情况下不删除文件。升级完成后建议依次运行：
     sync-index.js → install-bridge.js → lint-prototype.js → capture-snapshots.js。 */
"use strict";
const fs = require("fs");
const path = require("path");

const TEMPLATE_DIR = path.join(__dirname, "..", "assets", "template");
const ENGINE_FILES = [
  "画布.js",
  "画布-页面.js",
  "画布-排版.js",
  "画布-连线.js",
  "画布-交互.js",
  "快照源.js",
  "画布桥.js",
  "画布-导出.js",
  "导出画布.js",
  "目录抽屉.js",
  "画布.css",
  /* 笔记区（第一期）：画布-笔记.js / 笔记渲染.js 由画布加载；本地服务.js 不进 index.html，
     由项目根的启动器（主形式 <文件夹名>.vbs，回退 .bat）后台运行；
     服务客户端.js 进 index.html：画布页向本地服务报活，关掉最后一个标签服务自动退出 */
  "画布-笔记.js",
  "笔记渲染.js",
  "本地服务.js",
  "服务客户端.js",
  /* 笔记区（第二、三期）：笔记库.js 是笔记文件格式的唯一实现（Node 模块，本地服务 require 它、
     scripts/lib/notes.js 委托给它，不进 index.html）；画布-笔记编辑.js 进 index.html
     （笔记区的「编辑」浮层）；笔记编辑器.js 进 index.html（第三方编辑器封装），它按需加载的
     第三方库在 编辑器/cherry/（cherry-markdown 0.11.14 的 js、css、图标字体，加 LICENSE
     和 版本与来源.txt）——带子目录的路径逐个列在下面，复制时递归建目录 */
  "笔记库.js",
  "画布-笔记编辑.js",
  "笔记编辑器.js",
  "编辑器/cherry/cherry-markdown.core.js",
  "编辑器/cherry/cherry-markdown.min.css",
  "编辑器/cherry/cherry-markdown.markdown.min.css",
  "编辑器/cherry/fonts/ch-icon.eot",
  "编辑器/cherry/fonts/ch-icon.svg",
  "编辑器/cherry/fonts/ch-icon.ttf",
  "编辑器/cherry/fonts/ch-icon.woff",
  "编辑器/cherry/fonts/ch-icon.woff2",
  "编辑器/cherry/LICENSE",
  "编辑器/cherry/版本与来源.txt",
];
/* 模板 index.html 自己会带的脚本引用（相对项目根、正斜杠）；项目里多出来的才算自定义脚本。
   笔记/笔记清单.js 也在里面：它是同步脚本生成的模板自带文件（画布启动时读），
   升级时不能被当成项目自定义脚本 */
const TEMPLATE_SCRIPT_SRCS = [
  "页面索引.js",
  "页面清单.js",
  "笔记/笔记清单.js",
  "资源/画布.js",
  "资源/画布-页面.js",
  "资源/画布-排版.js",
  "资源/画布-连线.js",
  "资源/画布-交互.js",
  "资源/快照源.js",
  "资源/画布-导出.js",
  "资源/导出画布.js",
  "资源/目录抽屉.js",
  "资源/画布-笔记.js",
  "资源/画布-笔记编辑.js",
  "资源/笔记编辑器.js",
  "资源/笔记渲染.js",
  "资源/服务客户端.js",
];

/* —— 参数 —— */
const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const quiet = args.includes("--quiet");
const root = path.resolve(args.find((a) => !a.startsWith("--")) || ".");

/* —— 项目校验 —— */
const indexFile = path.join(root, "index.html");
const missing = ["页面清单.js", "index.html"].filter((name) => !fs.existsSync(path.join(root, name)));
if (missing.length) {
  console.error("这个文件夹" + (fs.existsSync(root) ? "不是画布原型项目" : "不存在") +
    "（没有 " + missing.join(" 和 ") + "），不能升级：" + root);
  process.exit(1);
}

/* 技能模板缺文件属于安装问题，直接报错 */
const tplMissing = ENGINE_FILES.filter((name) => !fs.existsSync(path.join(TEMPLATE_DIR, "资源", name)));
if (tplMissing.length || !fs.existsSync(path.join(TEMPLATE_DIR, "index.html"))) {
  console.error("技能模板缺文件（assets/template/资源/）："
    + tplMissing.join("、") + (tplMissing.length ? "" : "、index.html"));
  process.exit(1);
}

/* 文本细节工具（和 install-bridge.js 同一套约定） */
function decode(buffer) {
  const hasBom = buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf;
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
    return { text: hasBom ? text.replace(/^\uFEFF/, "") : text, hasBom };
  } catch (err) {
    return null;
  }
}

function detectEol(text) {
  const crlf = (text.match(/\r\n/g) || []).length;
  const lf = (text.match(/(?<!\r)\n/g) || []).length;
  return crlf > lf ? "\r\n" : "\n";
}

/* 本地时间「20261211-153000」：同一次运行的备份都放这个目录 */
function stamp(d) {
  const t = d || new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return t.getFullYear() + pad(t.getMonth() + 1) + pad(t.getDate()) + "-" +
    pad(t.getHours()) + pad(t.getMinutes()) + pad(t.getSeconds());
}

/* —— 第 1 段：引擎文件逐个比较 —— */
/* rel 形如「资源/画布.js」；状态：相同 / 新增 / 替换（替换要先备份） */
const filePlans = [];
for (const name of ENGINE_FILES) {
  const rel = "资源/" + name;
  const tplBuf = fs.readFileSync(path.join(TEMPLATE_DIR, "资源", name));
  const dst = path.join(root, rel);
  const exists = fs.existsSync(dst);
  const same = exists && tplBuf.equals(fs.readFileSync(dst));
  filePlans.push({ rel, tplBuf, dst, status: same ? "相同" : exists ? "替换" : "新增" });
}

/* —— 第 2 段：index.html 以模板为准、保留项目的 <title> 和自定义脚本 —— */
const tplHtml = decode(fs.readFileSync(path.join(TEMPLATE_DIR, "index.html"))).text;
const projHtmlRaw = decode(fs.readFileSync(indexFile));
if (!projHtmlRaw) {
  console.error("项目的 index.html 编码不是 UTF-8，自动升级会把中文变成乱码，先手工转成 UTF-8 再升级：" + indexFile);
  process.exit(1);
}
let projTitle = null;
const customScripts = [];          /* 项目里模板没有的 <script>：外链（src 指向别处）或内联 */
{
  const t = projHtmlRaw.text.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (t && t[1].trim()) projTitle = t[1].trim();

  /* 逐个挑 <script>：模板自己有的 src 跳过（去掉 ?v= 参数再比）；内联脚本都是自定义的 */
  const re = /<script\b[^>]*>[\s\S]*?<\/script\s*>/gi;
  let m;
  while ((m = re.exec(projHtmlRaw.text)) !== null) {
    const tag = m[0];
    const sm = tag.match(/\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const src = sm ? (sm[1] !== undefined ? sm[1] : sm[2] !== undefined ? sm[2] : sm[3]) : null;
    if (src === null) { customScripts.push(tag.trim()); continue; }
    const norm = String(src).trim().replace(/\\/g, "/").split(/[?#]/)[0].replace(/^\.\//, "");
    if (!TEMPLATE_SCRIPT_SRCS.includes(norm)) customScripts.push(tag.trim());
  }
}

function buildIndexHtml() {
  let html = tplHtml;
  if (projTitle !== null) {
    html = html.replace(/<title[^>]*>([\s\S]*?)<\/title>/i, () => "<title>" + projTitle + "</title>");
  }
  if (customScripts.length) {
    const eol = detectEol(html);
    const note = "<!-- 以下 " + customScripts.length + " 个脚本是项目自定义的，升级引擎时原样保留 -->";
    const block = customScripts.map((s) => s).join(eol);
    const idx = html.search(/<\/body\s*>/i);
    if (idx !== -1) {
      html = html.slice(0, idx) + note + eol + block + eol + html.slice(idx);
    } else {
      html += eol + note + eol + block + eol;
    }
  }
  return Buffer.from(html, "utf8");          /* UTF-8 无 BOM */
}
const newIndexBuf = buildIndexHtml();
const indexExistsSame = newIndexBuf.equals(fs.readFileSync(indexFile));
const indexStatus = indexExistsSame ? "相同" : "替换";

/* —— 汇总判断：全都没变就是已是新引擎 —— */
const toCopy = filePlans.filter((p) => p.status !== "相同");
/* 备份只收「会被覆盖的已有文件」（替换 + index.html 重写）；新增文件没有旧内容，不备份 */
const toBackup = toCopy.filter((p) => p.status === "替换").map((p) => p.rel);
if (indexStatus === "替换") toBackup.push("index.html");

function relabel(p) {
  if (p.status === "相同") return p.rel + "  相同，跳过";
  if (p.status === "新增") return p.rel + (dryRun ? "  将新增（项目里还没有）" : "  已新增");
  return p.rel + (dryRun ? "  将替换（旧文件将备份）" : "  已替换（旧文件已备份）");
}

if (!quiet) {
  console.log("项目：" + root);
  console.log("引擎来源：" + path.join(TEMPLATE_DIR, "资源") + "（" + ENGINE_FILES.length + " 个文件）");
  for (const p of filePlans) console.log(relabel(p));
  console.log((dryRun ? "index.html 将重写" : "index.html 已重写") +
    "（脚本引用顺序、DOM 结构用技能模板版" +
    (projTitle !== null ? "，保留项目 <title>：" + projTitle : "") +
    (customScripts.length ? "；保留项目自定义脚本 " + customScripts.length + " 个" : "") +
    (indexStatus === "相同" ? "；内容没变，跳过" : "") + "）");
}

if (!toCopy.length && indexStatus === "相同") {
  console.log("已是新引擎，无需升级。");
  process.exit(0);
}

/* —— 备份 + 写入 —— */
let backupDir = null;
if (!dryRun && toBackup.length) {
  backupDir = path.join(root, "_升级备份", stamp());
  for (const rel of toBackup) {
    const src = path.join(root, rel);
    const dst = path.join(backupDir, rel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
  }
}
if (!dryRun) {
  for (const p of toCopy) {
    fs.mkdirSync(path.dirname(p.dst), { recursive: true });
    fs.writeFileSync(p.dst, p.tplBuf);
  }
  fs.writeFileSync(indexFile, newIndexBuf);
}

/* —— 汇总 + 后续步骤 —— */
const verb = dryRun ? "将" : "已";
const replaced = toCopy.filter((p) => p.status === "替换").length;
const added = toCopy.filter((p) => p.status === "新增").length;
console.log("升级" + (dryRun ? "预演（dry-run，未写入）" : "完成") + "：替换 " + replaced +
  " 个、新增 " + added + " 个、相同 " + (filePlans.length - toCopy.length) + " 个；index.html " +
  (indexStatus === "相同" ? "没变" : verb + "重写") + "。");
console.log(backupDir ? "备份目录：" + backupDir : (dryRun && toBackup.length ? "将建备份目录：<项目根>/_升级备份/<时间戳>/" : "本次没有文件被覆盖，不需要备份。"));
console.log("接下来请依次运行：");
for (const script of ["sync-index.js", "install-bridge.js", "lint-prototype.js", "capture-snapshots.js"]) {
  console.log('  node "' + path.join(__dirname, script) + '" "' + root + '"');
}
