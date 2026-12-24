/* 同步索引（sync-core.js）、体检规则（lint-rules.js）、线上同步、快照计划、HTML 规则共用的代码：
   扫描项目、解析页面、算指纹、读页面清单、解析令牌和路由。只用 Node 内置模块和模板里的 资源/JS对象.js、资源/清单写回.js。
   约定：凡「相对路径」都指相对项目根、正斜杠分隔（如 原型/X.html）。
   2.3.0 起放在 scripts/lib/（之前在 scripts/legacy/lib/，行为不变；读 页面清单.js 不再起 node --check，见 checkManifestSyntax）。 */
"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const jsObject = require("./js-object.js");

/* ---------- 基础工具 ---------- */

/* 读文本文件（自动去掉 BOM）；读不到返回 null */
function readText(file) {
  try {
    return fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "");
  } catch (err) {
    return null;
  }
}

/* 按技能约定写文件：UTF-8 无 BOM、LF。内容和磁盘上不一样才写，返回是否真的写了 */
function writeIfChanged(file, content) {
  const old = readText(file);
  if (old !== null && old === content) return false;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content, "utf8");
  return true;
}

function sha1Hex(buf) {
  return crypto.createHash("sha1").update(buf).digest("hex");
}

/* 内容指纹：entries = [{ 路径, 内容 }]（页面文件排第一个，其余按路径排序）。
   把每个「路径\0文件sha1\n」依次拼起来，对拼接结果再算一次 sha1，取 40 位十六进制。 */
function fingerprint(entries) {
  const sorted = entries.slice().sort((a, b) => (a.路径 < b.路径 ? -1 : a.路径 > b.路径 ? 1 : 0));
  const joined = sorted.map((e) => e.路径 + "\0" + sha1Hex(e.内容) + "\n").join("");
  return sha1Hex(Buffer.from(joined, "utf8"));
}

/* 行号：内容里第 idx 个字符在第几行（从 1 起算） */
function lineAt(text, idx) {
  let line = 1;
  for (let i = 0; i < idx; i += 1) if (text.charCodeAt(i) === 10) line += 1;
  return line;
}

/* ---------- 注释屏蔽（不算行号用） ---------- */

/* 把 JS 里的 // 和注释内容换成空格（保留换行，行号不变），字符串、正则字面量里的内容不动 */
function stripJsComments(src) {
  const out = [];
  let i = 0;
  const n = src.length;
  /* 栈里存还没闭合的模板字符串的反引号层级，处理 `xxx ${ yyy } xxx` */
  const templates = [];
  let mode = "code"; /* code | line | block | ' | " | ` | regex */
  let inClass = false; /* regex 模式里 [字符类] 中的 / 不结束正则 */
  let prev = ""; /* 最近一个非空白的 code 字符，用来分辨 / 是除号还是正则字面量开头 */
  while (i < n) {
    const c = src[i];
    const d = i + 1 < n ? src[i + 1] : "";
    if (mode === "line") {
      if (c === "\n") { mode = templates.length ? "`" : "code"; out.push(c); }
      else out.push(" ");
      i += 1;
      continue;
    }
    if (mode === "block") {
      if (c === "*" && d === "/") { out.push("  "); i += 2; mode = templates.length ? "`" : "code"; }
      else { out.push(c === "\n" ? "\n" : " "); i += 1; }
      continue;
    }
    if (mode === "'" || mode === '"') {
      if (c === "\\") { out.push(c, d); i += 2; continue; }
      if (c === mode) { mode = templates.length ? "`" : "code"; out.push(c); i += 1; prev = c; continue; }
      if (c === "\n") { mode = templates.length ? "`" : "code"; out.push(c); i += 1; continue; }
      out.push(c); i += 1;
      continue;
    }
    if (mode === "`") {
      if (c === "\\") { out.push(c, d); i += 2; continue; }
      if (c === "`") { out.push(c); i += 1; templates.pop(); mode = "code"; prev = c; continue; }
      if (c === "$" && d === "{") { out.push(c, d); i += 2; templates.push("`"); mode = "code"; continue; }
      out.push(c); i += 1;
      continue;
    }
    if (mode === "regex") {
      if (c === "\\") { out.push(c, d); i += 2; continue; }
      if (c === "[") { inClass = true; out.push(c); i += 1; continue; }
      if (c === "]") { inClass = false; out.push(c); i += 1; continue; }
      if (c === "/" && !inClass) { out.push(c); i += 1; mode = templates.length ? "`" : "code"; prev = c; continue; }
      if (c === "\n") { mode = templates.length ? "`" : "code"; out.push(c); i += 1; continue; } /* 正则不该跨行，防呆 */
      out.push(c); i += 1;
      continue;
    }
    /* code */
    if (c === "/" && d === "/") { out.push("  "); i += 2; mode = "line"; continue; }
    if (c === "/" && d === "*") { out.push("  "); i += 2; mode = "block"; continue; }
    /* / 在「值」（标识符、数字、) ] ' " `）后面是除号；在标点/行首后面按正则字面量处理，
       正则体里的 //、/* 之类不是注释，照原样输出 */
    if (c === "/" && (prev === "" || "([{};,=:!&|?+-*%~^".indexOf(prev) !== -1)) {
      out.push(c); i += 1; mode = "regex"; inClass = false; continue;
    }
    if (c === "'" || c === '"') { out.push(c); i += 1; mode = c; prev = c; continue; }
    if (c === "`") { out.push(c); i += 1; templates.push("`"); mode = "`"; continue; }
    if (!/\s/.test(c)) prev = c;
    out.push(c); i += 1;
  }
  return out.join("");
}

/* 把 HTML 注释内容换成空格（保留换行，行号不变） */
function blankHtmlComments(html) {
  return html.replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, " "));
}

/* ---------- 项目扫描 ---------- */

const 资源目录 = new Set(["组件", "图标", "assets"]);

/* 目录里（含更深层）有没有 html 文件 */
function dirHasHtml(dir) {
  let found = false;
  let list;
  try {
    list = fs.readdirSync(dir, { withFileTypes: true });
  } catch (err) {
    return false;
  }
  for (const item of list) {
    if (found) break;
    const full = path.join(dir, item.name);
    if (item.isDirectory()) found = dirHasHtml(full);
    else if (item.isFile() && /\.html?$/i.test(item.name)) found = true;
  }
  return found;
}

/* 列出一个目录直接子级的 html 页面。label 是目录名（原型 / 标注），提示放进 notes */
function listPages(dir, label, notes) {
  const out = [];
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (err) {
    return out;
  }
  for (const item of entries) {
    if (item.name.startsWith("_") || item.name.startsWith(".")) continue;
    const full = path.join(dir, item.name);
    if (item.isDirectory()) {
      if (item.name === "废弃") notes.push(label + "/废弃 已忽略（废弃目录不扫描）");
      else if (!(label === "原型" && 资源目录.has(item.name)) && dirHasHtml(full)) {
        notes.push("子目录 " + label + "/" + item.name + "/ 里有 html，不当作页面（截图脚本只认一级目录）");
      }
      continue;
    }
    if (item.isFile() && /\.(html|page\.js)$/i.test(item.name)) {   /* 2.0 双轨：.page.js 声明式页面也算页面 */
      out.push({ 文件: label + "/" + item.name, 绝对路径: full });
    }
  }
  out.sort((a, b) => (a.文件 < b.文件 ? -1 : a.文件 > b.文件 ? 1 : 0));
  return out;
}

/* 扫描项目：原型页和标注页（只认 原型\ 和 标注\ 的直接子级），顺带收集目录提示 */
function scanProject(root) {
  const notes = [];
  const pages = listPages(path.join(root, "原型"), "原型", notes);
  const annotations = listPages(path.join(root, "标注"), "标注", notes);
  return { pages, annotations, notes };
}

/* ---------- 页面解析 ---------- */

/* 引用地址 → 相对项目根的正斜杠路径；带参数/锚点的去掉；认不出的（外链、空）返回 null */
function cleanRef(ref, fromDir) {
  let v = String(ref || "").trim().replace(/\\/g, "/");
  if (!v) return null;
  const q = v.search(/[?#]/);
  if (q !== -1) v = v.slice(0, q);
  if (!v) return null;
  if (/^[a-z][a-z0-9+.-]*:/i.test(v)) return null; /* http: file: data: mailto: javascript: */
  if (v.startsWith("/")) v = v.slice(1);
  else v = (fromDir ? fromDir + "/" : "") + v;
  /* 归一化 ./ 和 ../ */
  const parts = [];
  for (const seg of v.split("/")) {
    if (seg === "." || seg === "") continue;
    if (seg === "..") parts.pop();
    else parts.push(seg);
  }
  return parts.join("/") || null;
}

function attrValue(tagText, name) {
  const re = new RegExp("\\b" + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))', "i");
  const m = tagText.match(re);
  if (!m) return null;
  return (m[1] !== undefined ? m[1] : m[2] !== undefined ? m[2] : m[3]).trim();
}

function toNumber(v) {
  if (v === null || v === undefined) return null;
  const n = Number(String(v).replace(/[x×]/i, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/* 收集页面里静态可识别的全部尺寸声明（按出现位置先后）：
   1. <html> 的 data-page-size（也认 data-page-width / data-page-height）
   2. 脚本里的 var PAGE_W = 1440, PAGE_H = 900（数字可带小数）
   3. page-size 消息里的字面量 w:1440,h:900（w、h 都是数字字面量才算；是变量走上一条）
   返回 { 声明: [{来源, 宽, 高, 位置}], 尺寸: {宽, 高}|null }。
   尺寸取第一处声明；多处声明不一致时由调用方提示（sync 的笔记）。 */
function collectSizeDeclarations(noComments, htmlTag, htmlTagIndex) {
  const 声明 = [];
  const at = htmlTagIndex >= 0 ? htmlTagIndex : 0;
  if (htmlTag) {
    const both = attrValue(htmlTag, "data-page-size");
    if (both) {
      const m = both.match(/^\s*(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)\s*$/i);
      if (m) 声明.push({ 来源: "attr", 宽: Number(m[1]), 高: Number(m[2]), 位置: at });
    }
    const w = toNumber(attrValue(htmlTag, "data-page-width"));
    const h = toNumber(attrValue(htmlTag, "data-page-height"));
    if (w || h) 声明.push({ 来源: "attr", 宽: w, 高: h, 位置: at });
  }
  for (const m of noComments.matchAll(/PAGE_W\s*=\s*(\d+(?:\.\d+)?)\s*,\s*PAGE_H\s*=\s*(\d+(?:\.\d+)?)/g)) {
    声明.push({ 来源: "变量", 宽: Number(m[1]), 高: Number(m[2]), 位置: m.index });
  }
  /* page-size 消息字面量：只在 postMessage({... type:'page-size' ...}) 这个对象里找 w/h 数字 */
  for (const m of noComments.matchAll(/postMessage\s*\(\s*\{[^{}]*\btype\s*:\s*(['"])page-size\1[^{}]*\}/g)) {
    const obj = m[0];
    const w = obj.match(/[^a-zA-Z0-9_$]w\s*:\s*(\d+(?:\.\d+)?)\s*[,}]/);
    const h = obj.match(/[^a-zA-Z0-9_$]h\s*:\s*(\d+(?:\.\d+)?)\s*[,}]/);
    if (w && h) 声明.push({ 来源: "字面量", 宽: Number(w[1]), 高: Number(h[1]), 位置: m.index });
  }
  声明.sort((a, b) => a.位置 - b.位置);
  const 尺寸 = 声明.length && 声明[0].宽 && 声明[0].高 ? { 宽: 声明[0].宽, 高: 声明[0].高 } : null;
  return { 声明, 尺寸 };
}

/* data-page-states="a=状态A,b=状态B" → { a: "状态A", ... }；空返回 null */
function parseStates(htmlTag) {
  const raw = attrValue(htmlTag, "data-page-states");
  if (!raw) return null;
  const out = {};
  let any = false;
  for (const piece of raw.split(/[,，]/)) {
    const eq = piece.indexOf("=");
    if (eq === -1) continue;
    const k = piece.slice(0, eq).trim();
    const v = piece.slice(eq + 1).trim();
    if (!k) continue;
    out[k] = v;
    any = true;
  }
  return any ? out : null;
}

/* 页面引用的组件（原型\组件\ 下的 script src / link href）。
   列表统一存相对 原型\ 的路径（如 组件/公共/基础.js）；缺失的单独报出来。
   2.3 起页面还会直接引用引擎文件（资源/套件/套件.js、套件.css……）：单独列在 引擎引用 里（相对项目根），给指纹用 */
function pageComponents(root, pageRel, noComments) {
  const fromDir = path.posix.dirname(pageRel.replace(/\\/g, "/"));
  const seen = new Set();
  const list = [];
  const missing = [];
  const engine = [];
  for (const m of noComments.matchAll(/<(?:script\b[^>]*?\bsrc|link\b[^>]*?\bhref)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
    const ref = cleanRef(m[1] !== undefined ? m[1] : m[2], fromDir);
    if (!ref) continue;
    if (ref.startsWith("资源/")) {
      if (!engine.some((e) => e.文件 === ref)) engine.push({ 文件: ref, 存在: fs.existsSync(path.join(root, ref)) });
      continue;
    }
    if (!ref.startsWith("原型/组件/")) continue;
    const relToProto = ref.slice("原型/".length); /* 原型/组件/x.js → 组件/x.js */
    if (seen.has(relToProto)) continue;
    seen.add(relToProto);
    list.push(relToProto);
    if (!fs.existsSync(path.join(root, ref))) missing.push(relToProto);
  }
  list.sort();
  engine.sort((a, b) => (a.文件 < b.文件 ? -1 : 1));
  return { 组件: list, 缺失组件: missing, 引擎引用: engine };
}

/* 页面里用 data-state="名称" 标出的状态浮层（2.3 套件约定）：和 <html data-page-states> 合在一起进索引。
   script / style 里的字样不算（挖空再扫） */
function collectStateMarkers(noComments) {
  const text = noComments
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, (s) => s.replace(/[^\n]/g, " "))
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, (s) => s.replace(/[^\n]/g, " "));
  const out = [];
  for (const m of text.matchAll(/\bdata-state\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
    const name = String(m[1] !== undefined ? m[1] : m[2]).trim();
    if (name && out.indexOf(name) === -1) out.push(name);
  }
  return out;
}

/* 解析一个原型页，得到索引记录需要的字段（除指纹外） */
function parsePage(root, pageRel, 实测) {
  const abs = path.join(root, pageRel);
  const src = readText(abs) || "";
  const noComments = blankHtmlComments(src);
  /* 尺寸声明和联动脚本只认真实代码：先把 HTML 注释清掉（里面的 JS 注释不算），再把 JS 注释清掉
     （被注释掉的 postMessage、PAGE_W 不能算数）。两次都保留换行，行号和原文一致 */
  const noJsComments = stripJsComments(noComments);
  const htmlTagMatch = noComments.match(/<html\b[^>]*>/i);
  const htmlTag = htmlTagMatch ? htmlTagMatch[0] : "";
  const baseName = pageRel.replace(/^.*\//, "").replace(/\.(html|page\.js)$/i, "");

  /* 2.0 双轨：.page.js 声明式页面直接读 schema 字段（名称 / 尺寸），不走 HTML 解析 */
  if (/\.page\.js$/i.test(pageRel)) {
    const nameM = noComments.match(/名称:\s*'([^']*)'/);
    const sizeM = noComments.match(/尺寸:\s*'(\d{2,5})x(\d{2,5})'/i);
    return {
      名称: nameM ? nameM[1] : baseName,
      尺寸: sizeM ? { 宽: Number(sizeM[1]), 高: Number(sizeM[2]) } : null,
      尺寸来源: sizeM ? "声明" : null,
      尺寸声明: sizeM ? [{ 来源: "声明", 宽: Number(sizeM[1]), 高: Number(sizeM[2]), 位置: sizeM.index }] : [],
      状态: [],
      组件: [],
      缺失组件: [],
      引擎引用: [],
      有联动脚本: true,          /* 声明页壳负责上报尺寸 */
      用图标: false,
      内容: src,
    };
  }

  /* 名称：data-page-name → <title> → 文件名 */
  let 名称 = attrValue(htmlTag, "data-page-name");
  if (!名称) {
    const t = noComments.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    if (t) 名称 = t[1].replace(/\s+/g, " ").trim();
  }
  if (!名称) 名称 = baseName;

  /* 尺寸：页面声明（attr > PAGE_W > page-size 字面量，同为声明取靠前的一处）→ 实测兜底 */
  const htmlTagIndex = htmlTagMatch ? htmlTagMatch.index : -1;
  const decl = collectSizeDeclarations(noJsComments, htmlTag, htmlTagIndex);
  let 尺寸 = decl.尺寸;
  let 尺寸来源 = 尺寸 ? "声明" : null;
  if ((!尺寸 || !尺寸.宽 || !尺寸.高) && 实测 && 实测.页面 && 实测.页面[pageRel]) {
    const sh = 实测.页面[pageRel];
    尺寸 = {
      宽: (尺寸 && 尺寸.宽) || toNumber(sh.宽),
      高: (尺寸 && 尺寸.高) || toNumber(sh.高),
    };
    尺寸来源 = "实测";
  }

  const comps = pageComponents(root, pageRel, noComments);
  /* 状态：<html data-page-states="a=状态A">（带显示名）+ 页面里的 data-state 标记（名字就是显示名） */
  const 状态 = parseStates(htmlTag) || {};
  collectStateMarkers(noComments).forEach((name) => { if (!(name in 状态)) 状态[name] = name; });
  return {
    名称,
    尺寸: 尺寸 && (尺寸.宽 || 尺寸.高) ? 尺寸 : null,
    尺寸来源,
    尺寸声明: decl.声明,
    状态: Object.keys(状态).length ? 状态 : null,
    组件: comps.组件,
    缺失组件: comps.缺失组件,
    引擎引用: comps.引擎引用,
    有联动脚本: /page-size/i.test(noJsComments),
    用图标: /\bdata-icon\b/.test(noComments),
    内容: src,
  };
}

/* 解析一个标注页（指纹用得到文件列表，高度来自实测文件） */
function parseAnnotation(root, annotRel, 实测) {
  const abs = path.join(root, annotRel);
  const src = readText(abs) || "";
  const dir = path.posix.dirname(annotRel);
  const files = [{ 路径: annotRel, 内容: src }];
  /* 标注依赖的共享样式和渲染程序也进指纹：改了它们，标注的快照要重截。
     2.2 起在 资源/ 下（标注渲染.js、标注样式.css）；更早的项目可能带着同目录的 标注引擎.js、标注样式.css */
  for (const rel of [dir + "/标注引擎.js", dir + "/标注样式.css", "资源/标注渲染.js", "资源/标注样式.css"]) {
    const buf = (() => { try { return fs.readFileSync(path.join(root, rel)); } catch (err) { return null; } })();
    if (buf) files.push({ 路径: rel, 内容: buf });
  }
  let 高度 = null;
  if (实测 && 实测.标注 && 实测.标注[annotRel] && 实测.标注[annotRel].高度) 高度 = 实测.标注[annotRel].高度;
  return { 指纹: fingerprint(files), 高度, 内容: src };
}

/* 原型页的指纹：页面本身 + 组件列表里实际存在的文件 + 用了 data-icon 时的 图标.js
   + 页面直接引用的引擎文件（资源/套件/……，2.3）。
   组件列表存的是相对 原型\ 的路径，指纹里的路径统一用相对项目根的写法 */
function pageFingerprint(root, pageRel, parsed) {
  const files = [{ 路径: pageRel, 内容: parsed.内容 }];
  for (const ref of parsed.引擎引用 || []) {
    const buf = (() => { try { return fs.readFileSync(path.join(root, ref.文件)); } catch (err) { return null; } })();
    if (buf) files.push({ 路径: ref.文件, 内容: buf });
  }
  for (const comp of parsed.组件) {
    const rootRel = "原型/" + comp;
    const buf = (() => { try { return fs.readFileSync(path.join(root, "原型", comp)); } catch (err) { return null; } })();
    if (buf) files.push({ 路径: rootRel, 内容: buf });
  }
  if (parsed.用图标) {
    const iconRel = "原型/组件/公共/图标.js";
    const buf = (() => { try { return fs.readFileSync(path.join(root, iconRel)); } catch (err) { return null; } })();
    if (buf) files.push({ 路径: iconRel, 内容: buf });
  }
  return fingerprint(files);
}

/* ---------- 快照实测尺寸 ---------- */

function read实测尺寸(root) {
  const raw = readText(path.join(root, "快照", "实测尺寸.json"));
  if (raw === null) return null;
  try {
    const data = JSON.parse(raw);
    return data && typeof data === "object" ? data : null;
  } catch (err) {
    return null;
  }
}

/* ---------- 页面清单 ---------- */

/* 从 页面清单.js 抽出所有 文件: 和 标注: 的值（先去掉注释）；能不能读成数据由 checkManifestSyntax 单独验 */
function extractManifestRefs(root) {
  const abs = path.join(root, "页面清单.js");
  const src = readText(abs);
  if (src === null) return { 存在: false, 引用: [] };
  const blanked = stripJsComments(src);
  const 引用 = [];
  for (const m of blanked.matchAll(/(文件|标注)\s*:\s*(['"])([^'"\n]+)\2/g)) {
    const ref = cleanRef(m[3], "");
    if (ref) 引用.push({ 键: m[1], 路径: ref, 行号: lineAt(blanked, m.index) });
  }
  return { 存在: true, 引用 };
}

/* 页面清单.js 能不能读成数据；返回 null 或错误描述。
   只认对象字面量写法、不执行文件（资源/JS对象.js），和构建布局读清单（build-layout.js）是同一份判断：
   这里读不出来的，构建布局也读不出来，所以提前在这里报。2.3 以前是起一个 node --check 只验语法，
   清单里写表达式（变量、拼接）能过，到构建布局才失败 */
function checkManifestSyntax(root) {
  const src = readText(path.join(root, "页面清单.js"));
  if (src === null) return null;
  const got = jsObject.读取(src, "画布清单");
  return got.ok ? null : got.错误;
}

/* 页面清单.js 里注释掉的页面条目指向的文件——拼清单里「隐藏」的步骤（2.3.6）。判定和写回器是同一份代码
   （模板 资源/清单写回.js 的 隐藏条目）：独占一行的行注释、包住条目的块注释都算。清单读不出来就当没有 */
function hiddenManifestRefs(root) {
  const src = readText(path.join(root, "页面清单.js"));
  if (src === null) return [];
  let list;
  try {
    list = require("../../assets/template/资源/清单写回.js").隐藏条目(src);
  } catch (err) {
    return [];
  }
  const out = [];
  for (const h of list) {
    const ref = cleanRef(String((h.页 && h.页.文件) || ""), "");
    if (ref) out.push(ref);
  }
  return out;
}

/* 清单核对：缺文件 + 清单外页面 + 隐藏的原型页。scan 是 scanProject 的结果。
   只在注释里出现的页面算「隐藏」（用户有意不上画布，单独列、不当成清单外的页去补登记）；
   可见的条目也引用了它的，就是正常页面 */
function checkManifest(root, scan, refs) {
  const seen = new Set(refs.map((r) => r.路径));
  const hidden = new Set(hiddenManifestRefs(root));
  const 缺文件 = refs.filter((r) => !fs.existsSync(path.join(root, r.路径)));
  const 在清单外 = (list) => list.filter((p) => !seen.has(p.文件) && !hidden.has(p.文件)).map((p) => p.文件);
  return {
    缺文件,
    清单外原型: 在清单外(scan.pages),
    清单外标注: 在清单外(scan.annotations),
    隐藏原型: scan.pages.filter((p) => !seen.has(p.文件) && hidden.has(p.文件)).map((p) => p.文件),
  };
}

/* ---------- 令牌与路由（lint 和组件清单共用） ---------- */

/* 色值归一化成 6 位十六进制（小写）；#abc 展开，rgb() 折算；认不出返回 null */
function normalizeColor(raw) {
  const s = String(raw).trim().toLowerCase();
  let m = s.match(/^#([0-9a-f]{3})$/);
  if (m) return m[1].split("").map((c) => c + c).join("");
  m = s.match(/^#([0-9a-f]{4})$/);
  if (m) return m[1].slice(0, 3).split("").map((c) => c + c).join("");
  m = s.match(/^#([0-9a-f]{6})/);
  if (m) return m[1];
  m = s.match(/rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})/);
  if (m) {
    return m.slice(1, 4).map((x) => {
      const h = Number(x).toString(16);
      return h.length === 1 ? "0" + h : h;
    }).join("");
  }
  return null;
}

function hexToRgb(hex) {
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
}

/* 解析 原型\组件\公共\令牌.css 里 :root 下的 --名称: 值;，带上同行或上一行的注释 */
function parseTokens(root) {
  const rel = "原型/组件/公共/令牌.css";
  const css = readText(path.join(root, rel));
  if (css === null) return { 存在: false, 令牌: [] };
  const 令牌 = [];
  for (const block of css.match(/:root\s*\{[\s\S]*?\n\}/g) || []) {
    let prevComment = null;
    for (const line of block.split(/\r?\n/)) {
      const sameLine = line.match(/\/\*([^*]*?)\*\//);
      const cm = sameLine ? sameLine[1].replace(/^[\s:：-]+|[\s-]+$/g, "").trim() : null;
      const vm = line.match(/^\s*(--[\w-]+)\s*:\s*([^;]+);/);
      if (vm) {
        let note = cm || prevComment || "";
        note = note.replace(/\s+/g, " ").trim();
        令牌.push({ 名称: vm[1], 值: vm[2].trim(), 注释: note });
        prevComment = null;
      } else {
        const pure = line.match(/^\s*\/\*([\s\S]*?)\*\/\s*$/);
        prevComment = pure ? pure[1].replace(/^[\s:：-]+|[\s-]+$/g, "").replace(/\s+/g, " ").trim() : null;
      }
    }
  }
  return { 存在: true, 令牌 };
}

/* 解析 原型\组件\公共\路由.js 里 window.路由 = { … } 的每个键和它的 到；解析不出来返回 ok: false */
function parseRoutes(root) {
  const rel = "原型/组件/公共/路由.js";
  const src = readText(path.join(root, rel));
  if (src === null) return { 存在: false, ok: false, 条目: [] };
  const blanked = stripJsComments(src);
  const head = blanked.match(/window\.路由\s*=/);
  if (!head) return { 存在: true, ok: false, 条目: [] };
  /* 找到 = 后面第一个 {，按括号配对找对象结束位置 */
  let i = head.index + head[0].length;
  while (i < blanked.length && blanked[i] !== "{") i += 1;
  let depth = 0, end = -1;
  for (let j = i; j < blanked.length; j += 1) {
    if (blanked[j] === "{") depth += 1;
    else if (blanked[j] === "}") { depth -= 1; if (depth === 0) { end = j; break; } }
  }
  if (end === -1) return { 存在: true, ok: false, 条目: [] };
  const body = blanked.slice(i + 1, end);
  const 条目 = [];
  for (const m of body.matchAll(/(['"]?)([\w.-]+)\1\s*:\s*\{([^{}]*)\}/g)) {
    const tm = m[3].match(/到\s*:\s*(['"])([^'"]+)\1/);
    条目.push({ 键: m[2], 到: tm ? tm[2] : null, 行: lineAt(blanked, i + 1 + m.index) });
  }
  /* 表是空的（window.路由 = {}，新项目就是这样）也算解析成功（2.2）：调用方据此把任何 data-go 都判成「没登记」；
     括号里有内容却一条都认不出，才是解析失败 */
  if (!条目.length && body.trim() !== "") return { 存在: true, ok: false, 条目 };
  return { 存在: true, ok: true, 条目, 空表: !条目.length };
}

/* ---------- 组件布局（新布局：组件/<分类>/<标签名>/<标签名>.js） ---------- */

/* 组件脚本在 组件/ 下的布局检查。relSegs 是相对 原型/组件/ 的路径段数组（正斜杠分隔），
   tag 是这个脚本里 customElements.define 的标签名。
   公共/ 是保留名字，下面的文件不检查（返回 null）。
   不合规返回 { 类型, 提示 }；合规或属于不报的情况返回 null：
   - 直接放在 组件/ 根下（组件/foo.js）→ 类型 "根下"
   - 直接放在分类文件夹里（组件/外壳/foo.js，旧布局）→ 类型 "分类下散文件"
   - 文件夹名和标签名不一致（组件/外壳/bar/foo.js 里定义的是 foo）→ 类型 "文件夹名不一致"
   只有定义了 customElements.define 的脚本才算组件脚本，调用方先保证这一点。 */
function componentLayoutProblem(relSegs, tag) {
  if (!Array.isArray(relSegs) || relSegs.length < 1) return null;
  if (relSegs[0] === "公共") return null;
  if (relSegs.length === 1) {
    return {
      类型: "根下",
      提示: "组件 " + tag + " 直接放在 组件/ 根下，要先归类到某个分类文件夹里：组件/<分类>/" + tag + "/" + tag + ".js",
    };
  }
  if (relSegs.length === 2) {
    return {
      类型: "分类下散文件",
      提示: "组件 " + tag + " 应该放进自己的文件夹：组件/" + relSegs[0] + "/" + tag + "/" + tag + ".js",
    };
  }
  if (relSegs[1] !== tag) {
    return {
      类型: "文件夹名不一致",
      提示: "组件 " + tag + " 所在的文件夹名要等于标签名：文件夹应是 组件/" + relSegs[0] + "/" + tag + "/（现在是 " + relSegs[1] + "）",
    };
  }
  return null;
}

module.exports = {
  readText,
  writeIfChanged,
  sha1Hex,
  fingerprint,
  lineAt,
  stripJsComments,
  blankHtmlComments,
  scanProject,
  cleanRef,
  collectSizeDeclarations,
  parsePage,
  parseAnnotation,
  pageFingerprint,
  read实测尺寸,
  extractManifestRefs,
  hiddenManifestRefs,
  checkManifestSyntax,
  checkManifest,
  normalizeColor,
  hexToRgb,
  parseTokens,
  parseRoutes,
  componentLayoutProblem,
};
