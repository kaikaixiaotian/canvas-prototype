/* 给画布原型项目截一套导出用的快照：直接存成 WebP 图片文件。
   旧做法是截 PNG 再由 工具/pack-snapshots.js 打包成 快照/快照数据.js，体积贴着单文件上限，还带着画布上已经没有的旧页；
   （2.0 版：支持 .page.js 声明式页面。）现在快照就是 快照/_webp 里的图片文件，画布导出时按需读取，不再打包。
   快照默认按 2 倍密度截、0.85 画质压成 WebP（导出图里文字才清楚，体积比 PNG 小得多）。
   每页的尺寸不靠手填：先打开 index.html，从画布上读出每张卡的实际宽高（只读卡片属性，不进 iframe——
   新引擎只在卡片进入视野时才创建 iframe），再逐页按这个宽高截图。
   只给画布在用的页面截图；页面内容没变（记录里的指纹和页面索引里的当前指纹一致、密度画质没变、图片文件还在）才跳过；
   记录里没有指纹（上次截图时还没有页面索引）一律重截，绝不当作内容没变。
   每一轮截图开始前（没给 --no-sync）都会先调一次 sync-index.js，把页面索引刷到磁盘上的当前内容：
   改过页面的当轮就重截，不会晚一轮；第一次截图也能带上指纹。收尾再调一次，把实测尺寸并入索引。
   实测的页面尺寸记到 快照/实测尺寸.json；每张快照的指纹记到 快照/快照记录.json，供增量截图比对。
   笔记位置刷新（第二期）：每页加载完、截图前一刻（同一个视口状态），对这一页有笔记的组件
   调 画布桥 的只读钩子 window.画布桥.定位(key) 拿文档坐标矩形（页面 CSS 像素），和笔记
   头部记的「位置」比较，不一样就改写那一行（没有就在「路径:」后面补一行）；行尾和编码
   保持原样，解析不到的组件不动。旧页面没有这个钩子就整页跳过、只提示一次。
   任何情况下都不删除文件；旧的 快照/_png 和 快照/快照数据.js 一律不动。
   不开浏览器先算一遍（2.2）：画布上的卡都能从 页面清单.js 里认出来、每一张的快照记录都还有效，
   这一轮就没有东西要截，不开浏览器（见 lib/snapshot-plan.js）。--only / --all 不走这条。
   页面脚本报错（2.3）：构建布局改成在 Node 里算、不开浏览器，页面里没捕获的异常改在这里收集——
   逐页截图时听 pageerror，每页的报错（每条只留第一行）打出来、也放进 --json 的 页面错误列表；
   没重截的页面这一轮不加载，报错只在它上一次截图时报。

   用法：node capture-snapshots.js <项目根目录> [--scale 2] [--quality 0.85] [--only 文件名1,文件名2] [--all] [--png] [--no-sync] [--jobs 2] [--overview] [--json]
     <项目根目录>        含 index.html 的那个文件夹
     --scale 2           截图密度，默认 2（范围 1–4）：页面里的 1 个像素截成 N×N 个图片像素
     --quality 0.85      WebP 画质，默认 0.85（--png 时不生效）
     --only              只截这几页：文件名，不带路径，逗号隔开；名单里的页强制重截，不跳过
     --all               全部重截，无视快照记录
     --png               直接存 PNG，不做 WebP 转换
     --no-sync           截图前后都不自动调用 sync-index.js
     --jobs 2            并发截图的页面数（1–6，默认 1）：每页独立标签页，截图/转码互不排队
     --overview          截完顺带出一张整画布总览图 快照/画布总览.jpg（见 lib/overview.js）；图比布局产物旧时即使没有要截的也会开浏览器重出
     --json              结尾多打一行机器可读结果（以「快照结果 」开头的 JSON，含 页面错误 / 页面错误列表），给 verify 用
     --plan              只算不截：打一行「快照计划 {…}」（有没有要截的、总览图过没过期）就退出，不同步、不开浏览器
   每轮截图前会先调用 scripts 目录里的 sync-index.js 刷新页面索引（没给 --no-sync 时），
   截完再调一次把实测尺寸并入；它不存在或运行失败都不影响截图结果，只打印提示。

   依赖：Node.js 和 Playwright（含 Chromium 浏览器）。脚本按 Node 的常规规则加载 playwright：
   本机全局装了、并且 NODE_PATH 指向了全局 node_modules 时能直接用；否则在技能的 scripts 目录里装一份：
     npm install playwright && npx playwright install chromium
   实在装不了：改用浏览器工具手工截，步骤见技能的 references/verify-export.md。 */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { spawnSync } = require("child_process");
const { createStaticServer, listenSafePort } = require("./serve.js");
const snapshotPlan = require("./lib/snapshot-plan.js");
const { composeOverview, overviewStale } = require("./lib/overview.js");

/* ---------- 参数 ---------- */
const args = process.argv.slice(2);
const flagValue = (name) => {
  const i = args.indexOf(name);
  return i !== -1 ? args[i + 1] : undefined;
};
const ROOT = path.resolve(args.filter((a) => !a.startsWith("--"))[0] || ".");
const SCALE = Math.max(1, Math.min(4, Number(flagValue("--scale")) || 2));
const QUALITY_ARG = flagValue("--quality");
const QUALITY = (() => {
  if (QUALITY_ARG === undefined || String(QUALITY_ARG).trim() === "") return 0.85;
  const n = Number(QUALITY_ARG);
  return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0.85;
})();
const ONLY = flagValue("--only")
  ? String(flagValue("--only")).split(/[,，]/).map((s) => s.trim().replace(/\.html$/i, "")).filter(Boolean)
  : null;
const CAPTURE_ALL = args.indexOf("--all") !== -1;
const JOBS = Math.max(1, Math.min(6, parseInt(flagValue("--jobs"), 10) || 1));
const SAVE_PNG = args.indexOf("--png") !== -1;
const NO_SYNC = args.indexOf("--no-sync") !== -1;
const OVERVIEW = args.indexOf("--overview") !== -1;
const AS_JSON = args.indexOf("--json") !== -1;
/* 只算不截：输出「这一轮有没有要截的、总览图过没过期」就走，不同步、不开浏览器（verify 决定总览图在哪一步出时用） */
const PLAN_ONLY = args.indexOf("--plan") !== -1;

const OUT_DIR = path.join(ROOT, "快照", "_webp");
const RECORD_FILE = path.join(ROOT, "快照", "快照记录.json");
const MEASURE_FILE = path.join(ROOT, "快照", "实测尺寸.json");

/* ---------- 小工具 ---------- */

/* 本地时间「2026-12-11 10:30」 */
function stamp(d) {
  const t = d || new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return t.getFullYear() + "-" + pad(t.getMonth() + 1) + "-" + pad(t.getDate()) + " " +
    pad(t.getHours()) + ":" + pad(t.getMinutes());
}

/* 字节数 → 「182.3 KB」「3.42 MB」 */
function fmtSize(bytes) {
  if (bytes >= 1024 * 1024) return (bytes / 1024 / 1024).toFixed(2) + " MB";
  if (bytes >= 1024) return (bytes / 1024).toFixed(1) + " KB";
  return bytes + " B";
}

/* 键按名字排好序的新对象（写 JSON 前用，让输出稳定） */
function sortedKeys(obj) {
  const out = {};
  Object.keys(obj).sort().forEach((k) => { out[k] = obj[k]; });
  return out;
}

/* 读 JSON 文件：不存在返回 null；坏了打个提示也返回 null */
function readJson(file, label) {
  try {
    if (!fs.existsSync(file)) return null;
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (err) {
    console.warn("（" + label + " 读不出来：" + err.message + "，按空的处理。）");
    return null;
  }
}

/* 写 JSON 文件：UTF-8 无 BOM、LF、缩进两格 */
function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + "\n", "utf8");
}

/* 列出目录下所有文件（含子目录）：[{ rel: 相对项目根的 posix 路径, bytes: 字节数 }] */
function listFiles(folder) {
  const out = [];
  if (!fs.existsSync(folder)) return out;
  for (const name of fs.readdirSync(folder)) {
    const full = path.join(folder, name);
    if (fs.statSync(full).isDirectory()) out.push(...listFiles(full));
    else out.push({ rel: path.relative(ROOT, full).split(path.sep).join("/"), bytes: fs.statSync(full).size });
  }
  return out;
}

/* ---------- 快照路径 ---------- */

/* 页面地址（可带参数）→ 快照输出路径。只认 原型/ 和 标注/ 两个一级目录，其它一律报错；
   带参数的页面每套参数一张：文件名「页面名@参数」（? 记作 @，& = 原样保留），无参数时就是页面名 */
function snapshotPath(src, ext) {
  const s = String(src || "");
  const q = s.indexOf("?");
  const file = q === -1 ? s : s.slice(0, q);
  const params = q === -1 ? "" : s.slice(q + 1);
  const parts = file.split("/");
  const dir = parts[0];
  const name = parts.slice(1).join("/");
  const ok = parts.length === 2 && (dir === "原型" || dir === "标注") && /^[^\/\\:*?"<>|]+\.(html|page\.js)$/i.test(name);
  if (!ok) throw new Error("认不出这个页面地址（只认 原型/、标注/ 两个目录），没有截：" + src);
  /* 快照文件名用 @ 分隔页面名和参数，页面名自己不能再带 @，否则按文件名还原地址时会错 */
  if (name.indexOf("@") !== -1) throw new Error("页面文件名里不能有 @（它用来分隔页面名和参数），没有截：" + src);
  /* 参数也要进文件名（页面名@参数），清单里带了文件名不允许的字符（如 t=10:30 的冒号）就说明白，别等写文件才抛底层异常 */
  const badParams = Array.from(new Set(params.split(""))).filter((ch) => /[\\:*?"<>|]/.test(ch));
  if (badParams.length) {
    throw new Error("这一卡的参数里有不能进文件名的字符（" + badParams.map((ch) => JSON.stringify(ch)).join(" ") + "），没有截：" + src);
  }
  const base = params
    ? name.replace(/\.(html|page\.js)$/i, "") + "@" + params
    : name.replace(/\.(html|page\.js)$/i, "");
  const out = path.join(ROOT, "快照", "_webp", dir, base + ext);
  if (out !== ROOT && !out.startsWith(ROOT + path.sep)) throw new Error("输出路径越出项目目录：" + out);
  return out;
}

/* 截图地址（带 canvas=1）：.page.js 声明页经统一渲染壳加载，和画布里 iframe 走同一壳；
   HTML 页直接打开。快照键仍用 card.src（清单原地址），这里只决定浏览器访问哪个地址。 */
function captureNavSrc(src) {
  const q = src.indexOf("?");
  const file = q === -1 ? src : src.slice(0, q);
  const params = q === -1 ? "" : src.slice(q + 1);
  if (/^原型\/.+\.page\.js$/i.test(file)) {
    return "资源/声明页.html?页=../" + file + (params ? "&" + params : "") + "&canvas=1";
  }
  return src + (q === -1 ? "?canvas=1" : "&canvas=1");
}

/* 快照文件（相对项目根）→ 页面地址，和 snapshotPath 互为逆运算：
   快照/_webp/原型/X@scene=a.webp → 原型/X.html?scene=a */
function keyFromSnapshotFile(rel) {
  const m = rel.match(/^快照\/_webp\/(原型|标注)\/([^\/]+)\.(webp|png)$/);
  if (!m) return null;
  const at = m[2].indexOf("@");
  const base = at === -1 ? m[2] : m[2].slice(0, at);
  const qs = at === -1 ? "" : "?" + m[2].slice(at + 1);
  /* 2.0 双轨：按页面索引消歧 */
  const idx = loadPageIndex();
  if (idx && idx.页面 && idx.页面[m[1] + "/" + base + ".page.js"]) return m[1] + "/" + base + ".page.js" + qs;
  return m[1] + "/" + base + ".html" + qs;
}

/* ---------- 页面索引 ---------- */

/* 读项目根的 页面索引.js（vm 里跑一遍拿 window.页面索引）。没有或坏了都返回 null，不算错误 */
function loadPageIndex() {
  const file = path.join(ROOT, "页面索引.js");
  if (!fs.existsSync(file)) return null;
  try {
    const sandbox = { window: {} };
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(file, "utf8"), sandbox, { filename: "页面索引.js" });
    return sandbox.window.页面索引 || null;
  } catch (err) {
    console.warn("（页面索引.js 执行失败：" + err.message + "。本次不比对指纹，全部按重截处理。）");
    return null;
  }
}

/* 从索引里取某页的指纹：原型取「页面」，标注取「标注」；取不到返回 null（这一页就不跳过） */
function fingerprintOf(index, filePath, isAnnot) {
  if (!index) return null;
  const section = isAnnot ? index.标注 : index.页面;
  const item = section && section[filePath];
  return item && typeof item.指纹 === "string" && item.指纹 ? item.指纹 : null;
}

/* ---------- 笔记位置刷新（第二期） ----------

   截图脚本每次加载全部页面时，顺便刷新每篇笔记头部里的「位置」（方案 4.5）：
   每页加载完、和截图同一个视口状态时（页面按卡片尺寸开视口、截图前一刻），
   对这一页有笔记的组件逐个调 画布桥 的只读钩子 window.画布桥.定位(key)
   （组件标识 → 文档坐标矩形，页面 CSS 像素），和 .md 头部记的「位置」比较，
   不一样就改写那一行（格式严格是「位置: <x>, <y> · <w>×<h>」，四个数取整；
   没有这一行就在「路径:」后面补一行）。只动这一行，行尾和编码保持原样；
   解析不到的组件（失联笔记、这一状态没渲染出来的弹层）不动它的「位置」。
   旧项目页面没有这个钩子：整页跳过，只提示一次。 */

/* 列出 笔记/ 下所有 .md（跳过 _ 开头的目录和文件——_附件、_同步都不是笔记） */
function listNoteFiles() {
  const rootDir = path.join(ROOT, "笔记");
  const out = [];
  const walk = (dir) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (err) { return; }
    for (const ent of entries) {
      if (ent.name.startsWith("_")) continue;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(full);
      else if (ent.isFile() && ent.name.toLowerCase().endsWith(".md")) out.push(full);
    }
  };
  walk(rootDir);
  return out;
}

/* 解析一篇笔记的头部（第一个 --- 到第二个 ---）：取 页面 / 组件。没有头部或没有
   组件的返回 null（不是挂组件的笔记，不刷新） */
function parseNoteHead(text) {
  const lines = String(text).replace(/^\uFEFF/, "").split(/\r\n|\n|\r/);
  if ((lines[0] || "").trim() !== "---") return null;
  const head = {};
  for (let i = 1; i < lines.length; i += 1) {
    if (lines[i].trim() === "---") break;
    const m = /^([^:：]+):(?:\s*)([\s\S]*)$/.exec(lines[i]);
    if (m) head[m[1].trim()] = m[2].trim();
  }
  if (!head.组件) return null;
  return { 页面: String(head.页面 || "").trim(), 组件: String(head.组件).trim() };
}

/* 头部区域的结束位置（第二个 --- 行的行尾）：位置行的匹配只落在头部里，
   正文里以「位置:」开头的行不会被误改 */
function headerEndIndex(text) {
  let pos = 0;
  let count = 0;
  while (pos <= text.length) {
    const nl = text.indexOf("\n", pos);
    const lineEnd = nl === -1 ? text.length : (text[nl - 1] === "\r" ? nl - 1 : nl);
    if (/^---[ \t]*$/.test(text.slice(pos, lineEnd))) {
      count += 1;
      if (count === 2) return lineEnd;
    }
    if (nl === -1) break;
    pos = nl + 1;
  }
  return -1;
}

/* 把一篇笔记的「位置」改成 rect（{ x, y, w, h }，页面 CSS 像素）。值没变就不写文件
   （不动修改时间）；变了整行重写成规范格式。返回是否写盘 */
function 更新笔记位置(file, rect) {
  let text;
  try { text = fs.readFileSync(file, "utf8"); } catch (err) { return false; }
  const bom = text.charCodeAt(0) === 0xfeff ? "\uFEFF" : "";
  const body = bom ? text.slice(1) : text;
  const headEnd = headerEndIndex(body);
  if (headEnd < 0) return false;
  const head = body.slice(0, headEnd);
  const rest = body.slice(headEnd);
  const fmt = Math.round(rect.x) + ", " + Math.round(rect.y) + " · " +
    Math.round(rect.w) + "×" + Math.round(rect.h);
  const lineRe = /^([ \t]*)位置[ \t]*:[ \t]*([^\r\n]*)/m;
  const m = lineRe.exec(head);
  if (m) {
    const pm = /^(-?\d+)\s*,\s*(-?\d+)\s*·\s*(-?\d+)\s*×\s*(-?\d+)\s*$/.exec(m[2].trim());
    if (pm && +pm[1] === Math.round(rect.x) && +pm[2] === Math.round(rect.y) &&
        +pm[3] === Math.round(rect.w) && +pm[4] === Math.round(rect.h)) return false;
    const updated = head.replace(lineRe, (whole, pre) => pre + "位置: " + fmt);
    try { fs.writeFileSync(file, bom + updated + rest, "utf8"); } catch (err) { return false; }
    return true;
  }
  /* 没有这一行：在「路径:」后面补一行（路径行也没有就算了，别把头部改乱） */
  const pathRe = /^([ \t]*)路径[ \t]*:[ \t]*[^\r\n]*/m;
  const pm2 = pathRe.exec(head);
  if (!pm2) return false;
  const eol = body.includes("\r\n") ? "\r\n" : "\n";
  const updated = head.replace(pathRe, (line, pre) => line + eol + pre + "位置: " + fmt);
  try { fs.writeFileSync(file, bom + updated + rest, "utf8"); } catch (err) { return false; }
  return true;
}

/* 页面里没带钩子只提示一次 */
let noteBridgeWarned = false;

/* 在一页已加载好的页面里问 画布桥.定位：这一页有笔记的组件现在各在哪儿（文档坐标、
   页面 CSS 像素），和头部记的 位置 比较，不一样就改写那一行。
   时机由调用方保证：和截图同一个视口状态（截图前一刻）。
   返回改写了几篇；页面没有钩子（旧项目）或 evaluate 失败都按 0 算、只提示一次 */
async function refreshNotesForPage(page, pageName, items) {
  if (!items || !items.length) return 0;
  const results = await page.evaluate((keys) => {
    const bridge = window.画布桥;
    if (!bridge || typeof bridge.定位 !== "function") return null;   /* 页面没带新画布桥 */
    const out = {};
    for (const k of keys) {
      let r = null;
      try { r = bridge.定位(k); } catch (err) { r = null; }
      if (r && [r.x, r.y, r.w, r.h].every((v) => typeof v === "number" && isFinite(v))) {
        out[k] = { x: r.x, y: r.y, w: r.w, h: r.h };
      }
    }
    return out;
  }, items.map((it) => it.组件)).catch(() => null);
  if (results === null) {
    if (!noteBridgeWarned) {
      noteBridgeWarned = true;
      console.log("（页面里没有 画布桥.定位 只读钩子：笔记位置不刷新；页面升级 资源/画布桥.js 后再跑即可。）");
    }
    return 0;
  }
  let changed = 0;
  for (const it of items) {
    const r = results[it.组件];
    if (!r) continue;                       /* 解析不到（失联 / 这一状态没渲染）：不动它的 位置 */
    if (更新笔记位置(it.文件, r)) changed += 1;
  }
  if (changed) console.log("笔记位置已刷新 " + changed + " 篇（" + pageName + "）");
  return changed;
}

/* ---------- 画布读卡 ---------- */

/* 打开画布，等卡片数量和尺寸稳定，读出每张卡的信息。
   不依赖 iframe（新引擎只在卡片进入视野时才创建 iframe）：只读卡片元素自己的 dataset 和宽高 */
async function readCards(page, origin) {
  await page.goto(origin + "index.html");
  try {
    await page.waitForFunction(() => document.querySelectorAll(".group-frame").length > 0, null, { timeout: 20000 });
  } catch (err) {
    throw new Error("画布上没等到流程框（.group-frame），index.html 可能没加载好：" + ROOT);
  }
  /* 网络慢时画布会先用兜底尺寸排版、等页面报来尺寸后再重排：等卡片尺寸稳定下来再读 */
  const sizeKey = () => page.evaluate(() => Array.from(document.querySelectorAll('.canvas-el[id^="page-"]'))
    .map((el) => el.offsetWidth + "x" + (el.offsetHeight - 40)).join("|"));
  let lastKey = await sizeKey();
  let quiet = 0;
  for (let i = 0; i < 60 && quiet < 1000; i += 1) {          /* 尺寸连续 1 秒不变才算稳定，最多再等 15 秒 */
    await page.waitForTimeout(250);
    const key = await sizeKey();
    quiet = key === lastKey ? quiet + 250 : 0;
    lastKey = key;
  }
  const raw = await page.evaluate(() => Array.from(document.querySelectorAll('.canvas-el[id^="page-"]')).map((el) => ({
    file: el.dataset.file || "",
    src: el.dataset.src || "",
    w: el.offsetWidth,
    h: el.offsetHeight - 40,                 /* 元素高度含卡片下方 40px 的编号留白 */
    annot: !!el.dataset.annot,
  })));
  /* data-src 去掉 canvas=1（以及因此多出来的 ? 或 &）就是快照键，例如 原型/X.html、原型/X.html?scene=a */
  const dropCanvasFlag = (src) => String(src || "").replace(/[?&]canvas=1/g, "").replace(/\?$/, "");
  const noSrc = raw.filter((c) => !dropCanvasFlag(c.src)).length;
  if (noSrc) console.log("有 " + noSrc + " 张卡没有页面地址（不是 iframe 页卡），跳过不截。");
  const seen = new Set();
  return raw
    .map((c) => Object.assign(c, { src: dropCanvasFlag(c.src) }))
    .filter((c) => c.src)
    .filter((c) => (seen.has(c.src) ? false : seen.add(c.src)));
}

/* ---------- WebP 转换 ---------- */

/* 在空白标签页里把 PNG 字节转成 WebP：createImageBitmap 解码 → canvas.toBlob("image/webp", 画质) 编码 → 字节传回 Node。
   浏览器编不出 WebP（返回的 blob 类型不是 image/webp）时返回 null，由调用方退回存 PNG */
async function pngToWebp(convPage, pngBytes, quality) {
  const result = await convPage.evaluate(async (payload) => {
    const bin = atob(payload.b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
    const width = bitmap.width;
    const height = bitmap.height;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    canvas.getContext("2d").drawImage(bitmap, 0, 0);
    bitmap.close();
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/webp", payload.quality));
    if (!blob || blob.type !== "image/webp") return null;    /* 这个浏览器编不出 WebP */
    const buffer = new Uint8Array(await blob.arrayBuffer());
    /* 分块转 base64 再传回 Node，避免 String.fromCharCode 一次吃太多参数 */
    let chunk = "";
    for (let i = 0; i < buffer.length; i += 0x8000) {
      chunk += String.fromCharCode.apply(null, buffer.subarray(i, Math.min(i + 0x8000, buffer.length)));
    }
    return { b64: btoa(chunk), width: width, height: height };
  }, { b64: pngBytes.toString("base64"), quality: quality });
  if (!result) return null;
  return { bytes: Buffer.from(result.b64, "base64"), width: result.width, height: result.height };
}

/* 页面脚本没捕获的报错：给这个标签页挂上监听，返回一个函数——调用它停止收集并拿到这一页的报错（每条只留第一行、最多 240 字）。
   2.3 起构建布局不开浏览器，页面报错改在这里逐页截图时收集（以前只在构建时顺手收集视口内的页面） */
function 收集页面报错(page) {
  const 列表 = [];
  const 监听 = (e) => { 列表.push(String(e && e.message ? e.message : e).split("\n")[0].slice(0, 240)); };
  page.on("pageerror", 监听);
  return () => { page.removeListener("pageerror", 监听); return 列表; };
}

/* ---------- 主流程 ---------- */

async function main() {
  const startedAt = Date.now();
  if (!fs.existsSync(path.join(ROOT, "index.html"))) {
    throw new Error("这个文件夹里没有 index.html，不是画布项目：" + ROOT);
  }
  /* 只算计划：不同步、不开浏览器。页面索引由调用方保证是新的（verify 第一步就同步过）；索引读不到就按「有要截的」算 */
  if (PLAN_ONLY) {
    const idx0 = loadPageIndex();
    const pre0 = snapshotPlan.plan(ROOT, idx0, { 密度: SCALE, 画质: QUALITY, ext: SAVE_PNG ? ".png" : ".webp" });
    console.log("快照计划 " + JSON.stringify({
      可跳过: !!(idx0 && pre0 && pre0.可跳过), 卡片数: pre0 ? pre0.卡片数 : 0,
      待截: pre0 ? pre0.待截.length : 0, 原因: pre0 ? pre0.原因 : "", 总览过期: overviewStale(ROOT),
    }));
    return;
  }
  let playwright;
  try {
    playwright = require("playwright");
  } catch (err) {
    throw new Error("找不到 Playwright。在技能的 scripts 目录里装一次即可：npm install playwright && npx playwright install chromium");
  }

  /* 每一轮截图前都先调一次 sync-index.js（没给 --no-sync 且脚本存在）：
     页面索引里的指纹始终对齐磁盘上的当前内容，改过页面的当轮就重截，不会晚一轮；失败不影响截图 */
  if (!NO_SYNC) {
    const syncScript = path.join(__dirname, "sync-index.js");
    if (fs.existsSync(syncScript)) {
      console.log("先调用一次 sync-index.js，把页面索引刷到磁盘上的当前内容。");
      const r = spawnSync(process.execPath, [syncScript, ROOT], { encoding: "utf8" });
      if (r.status !== 0) console.warn("sync-index.js 运行失败（不影响截图）：" +
        String((r.stderr || "") + (r.stdout || "")).trim().slice(0, 300));
    }
  }
  const index = loadPageIndex();
  if (!index) console.log("项目根目录里没有可用的 页面索引.js，建议先运行 node scripts/sync-index.js <项目根>");

  /* 不开浏览器先算一遍（2.2）：画布上的卡都能从清单里认出来、每一张的快照记录都还有效，这一轮就没有东西要截。
     要出总览图（--overview）而图还没有、或图比布局产物旧（挪过页面、改过连线）时例外——那得开浏览器 */
  const pre = (ONLY || CAPTURE_ALL) ? null : snapshotPlan.plan(ROOT, index, { 密度: SCALE, 画质: QUALITY, ext: SAVE_PNG ? ".png" : ".webp" });
  if (pre && pre.可跳过 && !(OVERVIEW && overviewStale(ROOT))) {
    const sec = ((Date.now() - startedAt) / 1000).toFixed(1);
    console.log("项目：" + ROOT);
    console.log("画布上的 " + pre.卡片数 + " 张卡快照记录都没变，这一轮没有要截的，没有开浏览器。");
    console.log("----");
    console.log("本次新截 0 张，跳过 " + pre.卡片数 + " 张，失败 0 张，耗时 " + sec + " 秒。");
    if (AS_JSON) console.log("快照结果 " + JSON.stringify({ 未开浏览器: true, 新截: [], 跳过: pre.卡片数, 失败: 0, 总览: null }));
    return;
  }

  /* 笔记位置（第二期）：按页面名分组，每页加载完、截图前刷新头部里的「位置」。
     没有 笔记/ 目录（或里面没有挂组件的笔记）时是空表，什么都不做 */
  const notesByPage = new Map();
  for (const file of listNoteFiles()) {
    try {
      const head = parseNoteHead(fs.readFileSync(file, "utf8"));
      if (!head) continue;
      const pageName = head.页面 || path.basename(path.dirname(file));
      if (!pageName) continue;
      if (!notesByPage.has(pageName)) notesByPage.set(pageName, []);
      notesByPage.get(pageName).push({ 组件: head.组件, 文件: file });
    } catch (err) { /* 读不出来的笔记不动 */ }
  }
  if (notesByPage.size) {
    const total = Array.from(notesByPage.values()).reduce((n, list) => n + list.length, 0);
    console.log("笔记位置刷新：读到 " + total + " 篇挂组件的笔记（" + notesByPage.size + " 页），逐页加载时比对刷新。");
  }
  let notesChanged = 0;

  console.log("项目：" + ROOT);
  console.log("截图密度：" + SCALE + "×（" + (SCALE === 1 ? "普通清晰度" : "高清") + "）" +
    (SAVE_PNG ? "，直接存 PNG" : "，画质 " + QUALITY + "，存 WebP") + "，输出目录：快照/_webp");

  const server = createStaticServer(ROOT);
  let origin = "http://127.0.0.1:" + (await listenSafePort(server)) + "/";
  const browser = await playwright.chromium.launch({ headless: true });

  /* 汇总要用的数字，全部先声明，保证出错退出前 finally 也能收尾 */
  let captured = 0;
  const capturedFiles = [];     /* 这一轮新截的快照文件（相对项目根），给 --json 用 */
  let skipped = 0;
  let failed = 0;
  let pngFallback = 0;
  const pageErrors = [];          /* 页面脚本没捕获的报错（2.3 起构建不开浏览器了，在这里逐页截图时收集）：[{ 页面, 信息 }] */

  try {
    /* deviceScaleFactor 就是截图密度：2 表示页面里的 1 个 CSS 像素截成 2×2 个图片像素 */
    const context = await browser.newContext({ deviceScaleFactor: SCALE, viewport: { width: 1600, height: 1000 } });
    const page = await context.newPage();          /* 截图用的标签页：逐页改视口尺寸 */
    const conv = await context.newPage();          /* 转 WebP 用的空白标签页 */
    await conv.goto("about:blank");

    let cards;
    try {
      cards = await readCards(page, origin);
    } catch (err) {
      /* listenSafePort 已避开 Chromium 的禁用端口；这里再兜一次底：万一主文档导航仍因
         ERR_UNSAFE_PORT 失败（禁用清单没跟上浏览器版本），换端口把整个读取重来一次 */
      if (String(err).indexOf("ERR_UNSAFE_PORT") < 0) throw err;
      console.log("随机端口被 Chromium 拒绝（net::ERR_UNSAFE_PORT），换端口重来。");
      if (typeof server.closeAllConnections === "function") server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      origin = "http://127.0.0.1:" + (await listenSafePort(server)) + "/";
      cards = await readCards(page, origin);
    }
    if (!cards.length) throw new Error("画布上没有页面，没有东西可截：" + ROOT);
    console.log("画布上读到 " + cards.length + " 张卡（同一地址只截一张），开始逐页截图。");

    /* 增量比对的记录：上次快照的指纹、文件、密度、画质 */
    const prevRecords = readJson(RECORD_FILE, "快照/快照记录.json") || {};
    const records = Object.assign({}, prevRecords);
    /* 实测尺寸：本次截过的页面在这里，最后并入已有文件 */
    const prevMeasured = readJson(MEASURE_FILE, "快照/实测尺寸.json") || {};
    const measuredPage = {};       /* 原型页 → { 宽, 高, 内容宽, 内容高 } */
    const measuredAnnot = {};      /* 标注页 → { 高度: { "1440": 620 } } */

    const now = stamp();
    const matchedNames = new Set();

    const workCards = [];
    for (const card of cards) {
      /* --only：按文件名（不带路径）匹配卡片；名单里的页强制重截 */
      let forced = false;
      if (ONLY) {
        const hit = ONLY.find((name) => card.file === "原型/" + name + ".html" || card.file === "原型/" + name + ".page.js" || card.file === "标注/" + name + ".html");
        if (!hit) continue;
        matchedNames.add(hit);
        forced = true;
      }
      workCards.push({ card, forced });
    }
    let cursor = 0;
    async function runWorker(wpage, wconv) {
      while (true) {
        const job = workCards[cursor++];
        if (!job) return;
        const card = job.card, forced = job.forced;
      let out;
      try {
        out = snapshotPath(card.src, SAVE_PNG ? ".png" : ".webp");
      } catch (err) {
        failed += 1;
        console.log("失败 " + card.src + "：" + err.message);
        continue;
      }
      const relOut = path.relative(ROOT, out).split(path.sep).join("/");
      const filePath = card.src.split("?")[0];       /* 去掉参数的页面路径：索引、实测尺寸都用它做键 */
      const fingerprint = fingerprintOf(index, filePath, card.annot);

      /* 增量：记录在、指纹和索引里的当前指纹相同、密度画质相同、图片文件还在 → 跳过（--all 或 --only 名单里的页不跳）。
         索引里取不到指纹、或记录里没有指纹（null/空，比如上次截图时还没有页面索引）都不跳过，下次重截 */
      const rec = prevRecords[card.src];
      const fileThere = !!(rec && rec.文件 && fs.existsSync(path.resolve(ROOT, String(rec.文件))));
      const sameParams = !!(rec && rec.密度 === SCALE && rec.画质 === QUALITY && rec.文件 === relOut);
      const sameFingerprint = !!(fingerprint && rec && rec.指纹 === fingerprint);
      if (!forced && !CAPTURE_ALL && fileThere && sameParams && sameFingerprint) {
        skipped += 1;
        console.log("跳过 " + card.src + "（内容没变，沿用已有快照）");
        continue;
      }

      const 停收集 = 收集页面报错(wpage);
      try {
        /* 逐页截图：原型页按卡片的宽×高；标注页宽度用卡片的宽度，高度从标签页标题里读「画布卡高度」。
           访问地址带上 canvas=1（画布静态展示态）；快照键就是去掉 canvas=1 后的完整地址 */
        await wpage.setViewportSize({ width: card.w, height: card.annot ? 600 : card.h });
        const navSrc = captureNavSrc(card.src);
        await wpage.goto(origin + encodeURI(navSrc));
        await wpage.waitForLoadState("load");
        await wpage.evaluate(() => (document.fonts && document.fonts.ready ? document.fonts.ready : null));
        await wpage.waitForTimeout(card.annot ? 350 : 900);       /* 等字体、淡入动画稳定 */
        let height = card.h;
        if (card.annot) {
          const title = await wpage.title();
          const match = title.match(/(\d+)\s*px/);
          if (!match) throw new Error("读不到标注的高度（标签页标题里没有「画布卡高度」）：" + card.file);
          height = Number(match[1]);
          await wpage.setViewportSize({ width: card.w, height });
          await wpage.waitForTimeout(250);
        } else {
          /* 实测内容尺寸：卡片视口下整页文档的滚动宽高（同一页面的几个状态取最大值） */
          const content = await wpage.evaluate(() => ({
            w: document.documentElement.scrollWidth,
            h: document.documentElement.scrollHeight,
          }));
          const m = measuredPage[filePath] || (measuredPage[filePath] = { 宽: card.w, 高: card.h, 内容宽: 0, 内容高: 0 });
          m.内容宽 = Math.max(m.内容宽, content.w);
          m.内容高 = Math.max(m.内容高, content.h);
        }

        /* 笔记位置刷新（第二期）：和截图同一个视口状态，在截图前一刻问画布桥（只读），
           和笔记头部记的 位置 比对、不一样才改写那一行 */
        const notePage = filePath.split("/").pop().replace(/\.(html|page\.js)$/i, "");
        const changedNotes = await refreshNotesForPage(wpage, notePage, notesByPage.get(notePage));
        notesChanged += changedNotes;

        /* 先截成 PNG 放内存，再转 WebP；浏览器编不出 WebP 就退回存 PNG */
        let bytes = await wpage.screenshot();
        停收集().forEach((信息) => pageErrors.push({ 页面: card.file || card.src, 信息 }));
        let note = "";
        if (!SAVE_PNG) {
          const webp = await pngToWebp(wconv, bytes, QUALITY);
          if (webp) {
            bytes = webp.bytes;
          } else {
            out = snapshotPath(card.src, ".png");
            pngFallback += 1;
            note = "（浏览器编不出 WebP，退回存 PNG）";
          }
        }
        const relSaved = path.relative(ROOT, out).split(path.sep).join("/");
        fs.mkdirSync(path.dirname(out), { recursive: true });
        fs.writeFileSync(out, bytes);
        captured += 1;
        capturedFiles.push(relSaved);
        records[card.src] = { 指纹: fingerprint, 文件: relSaved, 密度: SCALE, 画质: QUALITY, 时间: now };
        if (card.annot) {
          const m = measuredAnnot[filePath] || (measuredAnnot[filePath] = { 高度: {} });
          m.高度[String(card.w)] = height;
        }
        console.log("新截 " + card.src + "  " + card.w + "×" + height + "  →  " +
          card.w * SCALE + "×" + height * SCALE + " px  " + fmtSize(bytes.length) + note);
      } catch (err) {
        停收集();
        failed += 1;
        console.log("失败 " + card.src + "：" + (err && err.message ? err.message : err));
      }
      }
    }
    const workers = [];
    for (let wi = 0; wi < JOBS; wi += 1) {
      let wp = page, wconv = conv;
      if (wi > 0) {
        wp = await context.newPage();
        if (!SAVE_PNG) {
          wconv = await context.newPage();
          await wconv.goto("about:blank");
        }
      }
      workers.push(runWorker(wp, wconv));
    }
    await Promise.all(workers);

    if (ONLY) {
      const missed = ONLY.filter((name) => !matchedNames.has(name));
      if (missed.length) console.log("（--only 里画布上没有的页面：" + missed.join("、") + "）");
      else if (!matchedNames.size) console.log("（--only 指定的页面在画布上没有找到，没有截图）");
    }

    /* 快照记录：键是快照键，按路径排序；只增改、不删 */
    writeJson(RECORD_FILE, sortedKeys(records));

    /* 记录里没有指纹的快照（比如 --no-sync 时还没有页面索引）下次会整页重截，这是预期行为 */
    const noFpCount = Object.values(records).filter((r) => !r || typeof r.指纹 !== "string" || !r.指纹).length;

    /* 实测尺寸：只更新这次截过的页面，其它页面保留原来的记录 */
    const measured = {
      生成时间: now,
      页面: Object.assign({}, prevMeasured.页面 || {}, measuredPage),
      标注: Object.assign({}, prevMeasured.标注 || {}),
    };
    Object.keys(measuredAnnot).forEach((key) => {
      const old = measured.标注[key];
      measured.标注[key] = old ? { 高度: Object.assign({}, old.高度 || {}, measuredAnnot[key].高度) } : measuredAnnot[key];
    });
    measured.页面 = sortedKeys(measured.页面);
    measured.标注 = sortedKeys(measured.标注);
    writeJson(MEASURE_FILE, measured);

    /* 收尾：调 sync-index.js 把实测尺寸并入页面索引（另一个脚本；不存在或失败都不影响截图结果） */
    if (!NO_SYNC) {
      const syncScript = path.join(__dirname, "sync-index.js");
      if (fs.existsSync(syncScript)) {
        const r = spawnSync(process.execPath, [syncScript, ROOT], { encoding: "utf8" });
        if (r.status === 0) console.log("已调用 sync-index.js，把实测尺寸并入页面索引。");
        else console.warn("sync-index.js 运行失败（不影响截图结果，可稍后单独再跑）：" +
          String((r.stderr || "") + (r.stdout || "")).trim().slice(0, 300));
      } else {
        console.log("（scripts 目录里还没有 sync-index.js，跳过页面索引同步。）");
      }
    }

    /* 汇总数字：_webp 体积、最大单文件、不在画布上的图片 */
    const files = listFiles(OUT_DIR);
    let totalBytes = 0;
    let maxSize = 0;
    let maxFile = "";
    files.forEach((f) => {
      totalBytes += f.bytes;
      if (f.bytes > maxSize) { maxSize = f.bytes; maxFile = f.rel; }
    });
    const onCanvas = new Set(cards.map((c) => c.src));
    const stale = files.filter((f) => !onCanvas.has(keyFromSnapshotFile(f.rel)));
    const overflow = Object.keys(measured.页面)
      .map((key) => ({ key, m: measured.页面[key] }))
      .filter((x) => typeof x.m.高 === "number" && typeof x.m.内容高 === "number" && x.m.内容高 > x.m.高)
      .sort((a, b) => (b.m.内容高 - b.m.高) - (a.m.内容高 - a.m.高));

    /* 总览图（--overview）：复用这次已经开着的浏览器，给每张卡盖上快照、框住全图截一张（见 lib/overview.js） */
    let 总览 = null;
    if (OVERVIEW) {
      try {
        总览 = await composeOverview(browser, origin, ROOT, { 文件表: snapshotPlan.snapshotFiles(ROOT).文件 });
      } catch (err) {
        console.log("总览图失败：" + (err && err.message ? err.message : err));
      }
    }

    console.log("----");
    console.log("本次新截 " + captured + " 张，跳过 " + skipped + " 张，失败 " + failed + " 张，耗时 " +
      ((Date.now() - startedAt) / 1000).toFixed(1) + " 秒。");
    if (notesByPage.size) console.log("笔记位置比对刷新：" + notesChanged + " 篇有改动" + (noteBridgeWarned ? "（部分页面没有画布桥钩子，已跳过）" : "") + "。");
    if (noFpCount) console.log("有 " + noFpCount + " 张快照没有指纹，下次会重截；运行同步脚本生成页面索引后可跳过。");
    if (pngFallback) console.log("注意：浏览器编不出 WebP，有 " + pngFallback + " 张退回存成了 PNG。");
    if (files.length) console.log("快照/_webp 合计 " + fmtSize(totalBytes) + "（" + files.length + " 个文件）；" +
      "最大单文件：" + maxFile + "（" + fmtSize(maxSize) + "）");
    if (overflow.length) {
      console.log("内容超出卡片的页面（内容高 > 卡片高）共 " + overflow.length + " 页：");
      overflow.forEach((x) => console.log("  " + x.key + "  内容高 " + x.m.内容高 + " / 卡片高 " + x.m.高 +
        "（超出 " + (x.m.内容高 - x.m.高) + "px）"));
    }
    if (stale.length) {
      console.log("快照/_webp 里不在画布上的图片 " + stale.length + " 张（只是提示，没有删除）：");
      stale.slice(0, 10).forEach((f) => console.log("  " + f.rel));
      if (stale.length > 10) console.log("  …等共 " + stale.length + " 张");
    }
    if (pageErrors.length) {
      console.log("页面脚本报错 " + pageErrors.length + " 条（这一轮新截的页面里没捕获的异常；--json 里在 页面错误列表）：");
      pageErrors.slice(0, 20).forEach((e) => console.log("  " + e.页面 + "：" + e.信息));
      if (pageErrors.length > 20) console.log("  …等共 " + pageErrors.length + " 条");
    }
    if (AS_JSON) console.log("快照结果 " + JSON.stringify({ 未开浏览器: false, 新截: capturedFiles, 跳过: skipped, 失败: failed, 总览,
      页面错误: pageErrors.length, 页面错误列表: pageErrors.slice(0, 50).map((e) => e.页面 + "：" + e.信息) }));
    if (failed > 0) process.exitCode = 1;
  } finally {
    await browser.close();
    if (typeof server.closeAllConnections === "function") server.closeAllConnections();
    server.close();
  }
}

main().catch((err) => {
  console.error("截图失败：" + (err && err.message ? err.message : err));
  process.exit(1);
});
