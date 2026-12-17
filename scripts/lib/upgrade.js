/* 引擎升级与迁移（2.2）：把技能模板里的引擎更新到存量项目，再按编号执行还没跑过的迁移。
   由 CLI 的 upgrade 命令调用：node scripts/prototype-cli.js upgrade <项目根> [--dry-run] [--json] [--no-sync]
   做什么：
     1. 引擎文件：模板 资源/ 下的全部文件逐个和项目里的比字节，相同的跳过，不同的替换，缺的新增；
     2. index.html：以模板为准重写（脚本引用顺序、DOM 结构），保留项目自己的 <title> 和模板里没有的自定义脚本；
     3. 迁移：项目根的 引擎版本.js 记着已执行过的迁移编号，没执行过的按编号依次跑（清单见 migrations.js）；
     4. 任何会被覆盖的已有文件先复制到 <项目根>/_升级备份/<时间戳>/，保持相对路径；同一次升级的备份放同一个目录；
     5. 框架自己不删除文件；迁移要删的（如 2 号迁移转换后删掉的 .page.js）也在「检测」的清单里，同样先备份。
      全部没变、也没有待执行的迁移时什么都不写，也不建备份目录（幂等）。
   --dry-run 只列出将替换 / 新增 / 改写哪些文件，不写任何东西。
   没有 引擎版本.js 的项目（upgrade 命令出现之前建的）按「一个迁移都没跑过」处理。
   只换 资源/ 和 index.html；原型/、标注/、笔记/、页面清单.js 是项目自己的内容，只有迁移会动，迁移也只动认得出的文件。 */
"use strict";
const fs = require("fs");
const path = require("path");
const { writeAtomic } = require("./atomic-write.js");
const { MIGRATIONS } = require("./migrations.js");

const WORKSPACE = path.resolve(__dirname, "../..");
const TEMPLATE = path.join(WORKSPACE, "assets/template");
const STAMP_FILE = "引擎版本.js";

/* 相对路径 → 绝对路径，并保证没跑出 base（不让 ../ 逃出项目根或模板目录） */
function inside(base, rel) {
  const root = path.resolve(base);
  const abs = path.resolve(root, rel);
  if (abs !== root && !abs.startsWith(root + path.sep)) throw new Error("路径跑出目录之外：" + rel);
  return abs;
}

/* 技能版本：SKILL.md 头部的 version */
function skillVersion() {
  try {
    const m = fs.readFileSync(path.join(WORKSPACE, "SKILL.md"), "utf8").match(/^version:\s*(\S+)/m);
    return m ? m[1] : "";
  } catch (err) { return ""; }
}

/* 模板 资源/ 下的全部文件（跳过 . 开头的和 node_modules），返回相对项目根的正斜杠路径 */
function listEngineFiles() {
  const out = [];
  /* rel 是正在遍历的目录相对模板的路径（资源、资源/编辑器…），文件路径在它后面接 */
  const walk = (rel) => {
    for (const e of fs.readdirSync(inside(TEMPLATE, rel), { withFileTypes: true })) {
      if (e.name.startsWith(".") || e.name === "node_modules") continue;
      const r = rel + "/" + e.name;
      if (e.isDirectory()) walk(r);
      else if (e.isFile()) out.push(r);
    }
  };
  walk("资源");
  return out.sort();
}

/* 引擎版本.js 是 new / upgrade 自己写的固定格式（见 stampText），按文本读，不执行它。
   读不到、格式不对都返回 null，按「没有版本记录」处理 */
function readStamp(root) {
  const file = inside(root, STAMP_FILE);
  if (!fs.existsSync(file)) return null;
  const text = fs.readFileSync(file, "utf8");
  const v = text.match(/技能:\s*"([^"]*)"/);
  const ids = text.match(/迁移:\s*(\[[^\]]*\])/);
  if (!v || !ids) return null;
  let list = [];
  try { list = JSON.parse(ids[1]); } catch (err) { return null; }
  return { 技能: v[1], 迁移: Array.isArray(list) ? list : [] };
}
function stampText(version, ids) {
  return "/* 引擎版本：new 和 upgrade 写入，勿手改。技能 = 上次新建或升级时的技能版本；迁移 = 已执行过的迁移编号。 */\n" +
    "window.引擎版本 = { 技能: " + JSON.stringify(version) + ", 迁移: " + JSON.stringify(ids) + " };\n";
}
function writeStamp(root, version, ids) {
  return writeAtomic(inside(root, STAMP_FILE), stampText(version, ids));
}
const allMigrationIds = () => MIGRATIONS.map((m) => m.id);

/* —— 文本细节 —— */
function decode(buf) {
  const hasBom = buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf;
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(buf);
    return { text: hasBom ? text.replace(/^\uFEFF/, "") : text, hasBom };
  } catch (err) { return null; }
}
function detectEol(text) {
  const crlf = (text.match(/\r\n/g) || []).length;
  const lf = (text.match(/(?<!\r)\n/g) || []).length;
  return crlf > lf ? "\r\n" : "\n";
}
const RE_SCRIPT_TAG = /<script\b[^>]*>[\s\S]*?<\/script\s*>/gi;
function scriptSrc(tag) {
  const sm = tag.match(/\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
  if (!sm) return null;
  return sm[1] !== undefined ? sm[1] : sm[2] !== undefined ? sm[2] : sm[3];
}
function normSrc(src) {
  return String(src).trim().replace(/\\/g, "/").split(/[?#]/)[0].replace(/^\.\//, "");
}
/* 本地时间「20261216-213000」 */
function stampName() {
  const t = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return t.getFullYear() + pad(t.getMonth() + 1) + pad(t.getDate()) + "-" + pad(t.getHours()) + pad(t.getMinutes()) + pad(t.getSeconds());
}

/* index.html 以模板为准：保留项目的 <title>，项目里模板没有的 <script>（别的 src 或内联）原样追加在模板脚本之后 */
function planIndex(root) {
  const tpl = decode(fs.readFileSync(path.join(TEMPLATE, "index.html")));
  const file = inside(root, "index.html");
  if (!fs.existsSync(file)) return { 文件: "index.html", 状态: "新增", 文本: tpl.text, 保留标题: "", 自定义脚本: 0 };
  const proj = decode(fs.readFileSync(file));
  if (!proj) throw new Error("项目的 index.html 编码不是 UTF-8，自动升级会把中文变成乱码，先手工转成 UTF-8 再升级：" + file);
  const tplSrcs = new Set((tpl.text.match(RE_SCRIPT_TAG) || []).map(scriptSrc).filter(Boolean).map(normSrc));
  let title = "";
  const custom = [];
  {
    const t = proj.text.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    if (t && t[1].trim()) title = t[1].trim();
    for (const tag of proj.text.match(RE_SCRIPT_TAG) || []) {
      const src = scriptSrc(tag);
      if (src !== null && tplSrcs.has(normSrc(src))) continue;
      custom.push(tag.trim());
    }
  }
  let html = tpl.text;
  if (title) html = html.replace(/<title[^>]*>([\s\S]*?)<\/title>/i, () => "<title>" + title + "</title>");
  if (custom.length) {
    const eol = detectEol(html);
    const note = "<!-- 以下 " + custom.length + " 个脚本是项目自定义的，升级引擎时原样保留 -->";
    const idx = html.search(/<\/body\s*>/i);
    const block = note + eol + custom.join(eol) + eol;
    html = idx !== -1 ? html.slice(0, idx) + block + html.slice(idx) : html + eol + block;
  }
  return { 文件: "index.html", 状态: html === proj.text ? "相同" : "替换", 文本: html, 保留标题: title, 自定义脚本: custom.length };
}

/* 只读：算出这次升级会做什么，不写任何东西 */
function plan(root) {
  const stamp = readStamp(root);
  const applied = stamp ? stamp.迁移.map(Number) : [];
  const engine = listEngineFiles().map((rel) => {
    const tpl = fs.readFileSync(inside(TEMPLATE, rel));
    const dst = inside(root, rel);
    const exists = fs.existsSync(dst);
    const same = exists && tpl.equals(fs.readFileSync(dst));
    return { 文件: rel, 状态: same ? "相同" : exists ? "替换" : "新增" };
  });
  const migrations = MIGRATIONS
    .filter((m) => !applied.includes(m.id))
    .map((m) => ({ 编号: m.id, 名称: m.名称, 说明: m.说明, 文件: m.检测(root) }));
  return {
    root, 技能版本: skillVersion(), 项目原版本: stamp ? stamp.技能 : "",
    已执行迁移: applied, 引擎: engine, index: planIndex(root), 迁移: migrations,
  };
}

function summarize(p, dryRun) {
  const engine = { 替换: 0, 新增: 0, 相同: 0 };
  p.引擎.forEach((e) => { engine[e.状态] += 1; });
  return {
    项目: p.root, 技能版本: p.技能版本, 项目原版本: p.项目原版本, 预演: !!dryRun,
    引擎: engine, 引擎文件: p.引擎.filter((e) => e.状态 !== "相同").map((e) => ({ 文件: e.文件, 状态: e.状态 })),
    index: p.index.状态, 保留标题: p.index.保留标题, 自定义脚本: p.index.自定义脚本,
    迁移: p.迁移, 迁移结果: [], 备份目录: null, 说明: "",
  };
}

/* 执行升级。opts.dryRun 只出计划。返回汇总（给 --json 用） */
function run(root, opts) {
  opts = opts || {};
  root = path.resolve(root);
  const p = plan(root);
  const s = summarize(p, opts.dryRun);
  const touched = p.引擎.filter((e) => e.状态 !== "相同").map((e) => e.文件);
  if (p.index.状态 !== "相同") touched.push("index.html");
  p.迁移.forEach((m) => touched.push(...m.文件));
  const stampBefore = readStamp(root);
  const needStamp = !stampBefore || stampBefore.技能 !== p.技能版本 || p.迁移.length > 0;
  if (opts.dryRun) { s.说明 = touched.length || needStamp ? "预演：未写入任何文件" : "已是新引擎，无需升级"; return s; }
  if (!touched.length && !needStamp) { s.说明 = "已是新引擎，无需升级"; return s; }

  /* 备份：只收会被覆盖的已有文件（新增的没有旧内容，不备份） */
  const existing = touched.filter((rel) => fs.existsSync(inside(root, rel)));
  let backupDir = null;
  if (existing.length) {
    backupDir = inside(root, "_升级备份/" + stampName());
    for (const rel of existing) {
      const dst = inside(backupDir, rel);
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.copyFileSync(inside(root, rel), dst);
    }
    s.备份目录 = backupDir;
  }

  for (const e of p.引擎) {
    if (e.状态 === "相同") continue;
    const dst = inside(root, e.文件);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.writeFileSync(dst, fs.readFileSync(inside(TEMPLATE, e.文件)));
  }
  if (p.index.状态 !== "相同") {
    const w = writeAtomic(inside(root, "index.html"), p.index.文本);
    if (!w.ok) throw new Error("index.html 写入失败：" + w.error);
  }

  const applied = stampBefore ? stampBefore.迁移.map(Number) : [];
  for (const m of MIGRATIONS) {
    if (applied.includes(m.id)) continue;
    const r = m.执行(root);
    applied.push(m.id);
    s.迁移结果.push({ 编号: m.id, 名称: m.名称, 改了: r.改了, 跳过: r.跳过 });
  }
  const w = writeStamp(root, p.技能版本, applied);
  if (!w.ok) throw new Error("引擎版本写入失败：" + w.error);
  s.说明 = "升级完成";
  return s;
}

module.exports = { plan, run, readStamp, writeStamp, skillVersion, allMigrationIds, listEngineFiles, STAMP_FILE };
