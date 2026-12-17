/* 给一个做好的项目按用例的「验收」打分。评测脚本不跑 agent，只看产物；读的都是文件本身，不执行项目里的 JS：
   - 构建/布局.js：头注释后面是纯 JSON（window.画布构建 = {…};），有卡片、流程框、连线——流程结构从这里看，
     所以 .page.js 的项目和 HTML 的项目同一套打法（第 2 步比两种格式时用例不用改）。
     版本 2 的产物（2.4 起）流程框、箭头是纯数据；2.3 以前存的是 outerHTML，两种都认；
   - 快照/实测尺寸.json：内容有没有超出卡片；
   - 页面文件：.page.js 里的字符串、HTML 的正文和属性 → 「图文一致」（需求里点到的东西页面上有没有）；图标名另取（pageIcons）；
   - 标注文件：数据块里的文字 → 标注质量（色带条数、有没有提到需求里的规则、有没有把模板机制当需求写）；
   - 笔记（注入了夹具的用例）：笔记/ 下的 .md 和 _附件/ 的 sha256 对「笔记不变」逐字节比；
     笔记/笔记清单.js（对象字面量，不执行）对「笔记在清单」查条目还在不在、带没带状态；
   - verify 的汇总：体检有没有错误。
   看不出来的（排版好不好看、连线绕不绕）不在这里打分，列进「待看图」交给人和 agent 看。
   用法：const { scoreProject, listImages } = require("./lib/score.js");
         scoreProject(项目根, verify汇总, 用例.验收, 笔记夹具哈希)   // → { 通过, 总数, 明细: [{ 项, 通过, 说明 }] }
         第四个参数是铺项目时注入的笔记哈希表（相对路径 → sha256，run.js 从夹具目录记，报告里叫 夹具文件）；
         用例没写「笔记不变」时不用给。 */
"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const snapshotPlan = require("../../lib/snapshot-plan.js");
const jsObject = require("../../lib/js-object.js");

const BUILT = "构建/布局.js";
const OVERVIEW = "快照/画布总览.jpg";
const BLANK_BYTES = 8000;      /* 比这还小的快照多半是空白页（手机页实测 24KB 起） */

/* root 下的一个路径：相对路径拼成绝对路径，并校验没跑出 root（root 先规范化，正反斜杠、尾部的点都认） */
function under(root, rel) {
  const base = path.resolve(root);
  const abs = path.resolve(base, rel);
  if (abs !== base && !abs.startsWith(base + path.sep)) throw new Error("路径跑出目录之外：" + rel);
  return abs;
}
/* 是不是一个画布项目根：路径不带 ..、是个目录、同时有 index.html 和 页面清单.js。是就返回规范化后的绝对路径 */
function checkProjectRoot(arg) {
  const raw = String(arg || "").trim();
  if (!raw) throw new Error("项目根不能为空");
  if (raw.split(/[\\/]+/).indexOf("..") !== -1) throw new Error("项目根不能带 ..：" + raw);
  const root = path.resolve(raw);
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) throw new Error("项目根不是目录：" + raw);
  if (!fs.existsSync(under(root, "index.html")) || !fs.existsSync(under(root, "页面清单.js"))) {
    throw new Error("不是画布项目根（要同时有 index.html 和 页面清单.js）：" + raw);
  }
  return root;
}
function readText(root, rel) {
  const f = under(root, rel);
  return fs.existsSync(f) ? fs.readFileSync(f, "utf8") : null;
}
function readJson(root, rel) {
  const t = readText(root, rel);
  if (t === null) return null;
  try { return JSON.parse(t); } catch (err) { return null; }
}

/* ---------- 文本工具 ---------- */

/* 去掉块注释和行注释（认字符串里的引号，不把 'http://x' 当注释切了） */
function stripComments(src) {
  let out = "", i = 0, quote = null;
  while (i < src.length) {
    const ch = src[i], nx = src[i + 1];
    if (quote) {
      out += ch;
      if (ch === "\\") { out += nx || ""; i += 2; continue; }
      if (ch === quote) quote = null;
      i += 1;
    } else if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch; out += ch; i += 1;
    } else if (ch === "/" && nx === "*") {
      const end = src.indexOf("*/", i + 2);
      i = end === -1 ? src.length : end + 2;
      out += " ";
    } else if (ch === "/" && nx === "/") {
      const end = src.indexOf("\n", i);
      i = end === -1 ? src.length : end;
    } else {
      out += ch; i += 1;
    }
  }
  return out;
}
/* 一段 JS 源码里的全部字符串字面量（值） */
function stringsOf(src) {
  const out = [];
  const re = /'((?:\\.|[^'\\\n])*)'|"((?:\\.|[^"\\\n])*)"|`((?:\\.|[^`\\])*)`/g;
  for (const m of stripComments(src).matchAll(re)) {
    const v = m[1] !== undefined ? m[1] : (m[2] !== undefined ? m[2] : m[3]);
    out.push(v.replace(/\\(.)/g, "$1"));
  }
  return out;
}
const decodeEntities = (s) => s.replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
  .replace(/&#39;/g, "'").replace(/&amp;/g, "&");
/* HTML 的正文和属性值里出现的文字 */
function htmlTextOf(src) {
  const noCode = src.replace(/<script\b[\s\S]*?<\/script>/gi, " ").replace(/<style\b[\s\S]*?<\/style>/gi, " ");
  const attrs = Array.from(noCode.matchAll(/="([^"]*)"/g)).map((m) => m[1]);
  const body = noCode.replace(/<[^>]+>/g, " ");
  return decodeEntities([body].concat(attrs).join("\n"));
}
/* 一个页面的全部可见文字 + 属性值（两种页面格式都认） */
function pageText(root, rel) {
  const file = String(rel).split("?")[0];
  const src = readText(root, file);
  if (src === null) return null;
  return /\.page\.js$/i.test(file) ? stringsOf(src).join("\n") : htmlTextOf(src);
}
/* 一个页面里用到的图标名。不能在 pageText 里搜：.page.js 的文字是抽取出来的字符串值，键和值已经拆开，
   'data-icon': 'search' 这个组合在文字里不成立。所以直接对源码认——.page.js 是 属性: { 'data-icon': '名称' }，HTML 是 data-icon="名称" */
function pageIcons(root, rel) {
  const file = String(rel).split("?")[0];
  const src = readText(root, file);
  if (src === null) return null;
  const re = /\.page\.js$/i.test(file) ? /['"]data-icon['"]\s*:\s*['"]([^'"]+)['"]/g : /\bdata-icon\s*=\s*["']([^"']+)["']/g;
  return Array.from(stripComments(src).matchAll(re)).map((m) => m[1]);
}

/* ---------- 读构建产物 ---------- */

function readBuilt(root) {
  const t = readText(root, BUILT);
  if (t === null) return null;
  const key = "window.画布构建 = ";
  const i = t.indexOf(key);
  if (i < 0) return null;
  try { return JSON.parse(t.slice(i + key.length, t.lastIndexOf(";"))); } catch (err) { return null; }
}
/* style="left: -20px; top: 1524px; width: 7080px; height: 2050px; …" → 矩形 */
function rectOf(html) {
  const m = String(html || "").match(/style="([^"]*)"/);
  const s = m ? m[1] : "";
  const rect = {};
  for (const p of s.matchAll(/(?:^|;)\s*([a-z-]+):\s*(-?[\d.]+)px/g)) rect[p[1]] = Number(p[2]);
  return ["left", "top", "width", "height"].every((k) => rect[k] !== undefined) ? rect : null;
}
/* 流程框 → { 名称, rect }。版本 2 的产物（2.4 起）直接是数据：title、left / top / width / height；
   2.3 以前的产物存的是 outerHTML（html），从 style 和标题 div 里取。矩形取不到返回 null（调用方过滤掉） */
function frameOf(f) {
  if (f && typeof f.left === "number" && typeof f.top === "number" && typeof f.width === "number" && typeof f.height === "number") {
    return { 名称: String(f.title === undefined || f.title === null ? "" : f.title).trim(), rect: { left: f.left, top: f.top, width: f.width, height: f.height } };
  }
  const t = String((f && f.html) || "").match(/<div class="group-frame-title">([\s\S]*?)<\/div>/);
  return { 名称: t ? t[1].trim() : "", rect: rectOf(f && f.html) };
}
/* 箭头的矩形：版本 2 是 left / top / w / h；以前存在 html 的 style 里 */
function arrowBox(a) {
  if (a && typeof a.left === "number" && typeof a.top === "number" && typeof a.w === "number" && typeof a.h === "number") {
    return { left: a.left, top: a.top, width: a.w, height: a.h };
  }
  return rectOf(a && a.html);
}
const inside = (rect, x, y) => x >= rect.left && x <= rect.left + rect.width && y >= rect.top && y <= rect.top + rect.height;
/* 画布编号「1-3.2」→ [[1],[3,2]]，能按数值比大小 */
function numKey(n) {
  return String(n === undefined || n === null ? "" : n).split("-").map((seg) => seg.split(".").map((x) => (Number(x) || 0)));
}
function cmpNum(a, b) {
  const ka = numKey(a), kb = numKey(b);
  for (let i = 0; i < Math.max(ka.length, kb.length); i += 1) {
    const x = ka[i] || [], y = kb[i] || [];
    for (let j = 0; j < Math.max(x.length, y.length); j += 1) {
      const d = (x[j] || 0) - (y[j] || 0);
      if (d) return d;
    }
  }
  return 0;
}
/* 箭头框到卡片矩形的距离（用来判断一支线连的是哪两张同编号的卡） */
function dist(box, card) {
  const cx = box.left + box.width / 2, cy = box.top + box.height / 2;
  const dx = Math.max(card.x - cx, 0, cx - (card.x + card.w));
  const dy = Math.max(card.y - cy, 0, cy - (card.y + card.h));
  return dx + dy;
}
const dropCanvas = (src) => String(src || "").replace(/[?&]canvas=1/g, "").replace(/\?$/, "");

/* 构建 JSON → { 流程框: [{ 名称, 页面: [页…] }], 页面: […], 连线: [{ 从, 到, 文字, 分支 }] } */
function modelOf(built) {
  const pages = (built.cards || []).filter((c) => !c.annot).map((c) => ({
    名称: c.label, 文件: dropCanvas(c.src), 编号: c.num, x: c.x, y: c.y, w: c.w, h: c.h, 框: "", 标注文件: "",
  }));
  const annots = (built.cards || []).filter((c) => c.annot).map((c) => ({ 名称: c.label, 文件: dropCanvas(c.src), x: c.x, y: c.y, w: c.w, h: c.h }));
  const frames = (built.frames || []).map(frameOf).filter((f) => f.rect).sort((a, b) => a.rect.top - b.rect.top || a.rect.left - b.rect.left);
  pages.forEach((p) => {
    const f = frames.find((fr) => inside(fr.rect, p.x + 4, p.y + 4));
    p.框 = f ? f.名称 : "";
  });
  frames.forEach((f) => {
    /* 框内顺序按画布编号：引擎按清单顺序编号（同列叠放的带小数点 1-2.1、1-2.2）。不能按纵坐标排——
       被分支指回去的那一页会垂直居中，纵坐标就落到后面几页中间去了 */
    f.页面 = pages.filter((p) => p.框 === f.名称).sort((a, b) => cmpNum(a.编号, b.编号));
  });
  /* 标注卡挂在哪一页下面：同一列、紧贴在页面卡的下方；对不上再按「页名 · 交互标注」的名字认 */
  annots.forEach((a) => {
    const host = pages.find((p) => Math.abs(p.x - a.x) < 8 && a.y >= p.y + p.h - 4 && a.y - (p.y + p.h) < 600) ||
      pages.find((p) => a.名称.indexOf(p.名称) === 0);
    if (host) host.标注文件 = a.文件;
  });
  const byNum = {};
  pages.forEach((p) => { (byNum[p.编号] = byNum[p.编号] || []).push(p); });
  const links = (built.links || []).map((l, i) => {
    let F = byNum[l.from] || [], T = byNum[l.to] || [];
    /* 编号在两个框里可能重复（各自从 1-1 编起）：优先取同一框里的一对 */
    const fSame = F.filter((f) => T.some((t) => t.框 === f.框));
    if (fSame.length) F = fSame;
    const tSame = T.filter((t) => F.some((f) => f.框 === t.框));
    if (tSame.length) T = tSame;
    const box = built.arrows && built.arrows[i] ? arrowBox(built.arrows[i]) : null;
    let best = null;
    F.forEach((f) => T.forEach((t) => {
      const d = box ? dist(box, f) + dist(box, t) : 0;
      if (!best || d < best.d) best = { f, t, d };
    }));
    return { 从: best ? best.f.名称 : String(l.from), 到: best ? best.t.名称 : String(l.to), 文字: l.text || "", 分支: !l.main };
  });
  return { 流程框: frames, 页面: pages, 连线: links };
}

/* ---------- 笔记夹具（「笔记不变」「笔记在清单」） ----------

   「笔记不变」的比对范围：项目 笔记/ 下的所有 .md（含页面文件夹里的），加上 笔记/_附件/ 下的所有文件。
   笔记/笔记清单.js 是同步生成的（生成时间一分一变文件就变），不在逐字节范围里，
   它由「笔记在清单」单独管；其余非 .md 的散文件也不是笔记，不在范围里。 */

/* base/笔记 下的文件哈希表：项目相对路径（正斜杠，带 笔记/ 前缀）→ sha256。base 传项目根就是项目里的现状，
   传夹具目录（夹具里的相对路径就是项目里的路径）就是注入时的期望。笔记/ 不存在返回 null */
function noteHashes(base) {
  const dir = under(base, "笔记");
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return null;
  const out = {};
  const walk = (d, rel, inAttach) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.name.startsWith(".")) continue;
      const r = rel + "/" + e.name;
      if (e.isDirectory()) walk(path.join(d, e.name), r, inAttach || e.name === "_附件");
      else if (e.isFile() && (inAttach || /\.md$/i.test(e.name))) {
        out[r] = crypto.createHash("sha256").update(fs.readFileSync(path.join(d, e.name))).digest("hex");
      }
    }
  };
  walk(dir, "笔记", false);
  return out;
}

/* 期望（注入时记的）对实际（项目里现在的）：多出来 / 少了 / 变了（带两个哈希）三张清单 */
function compareNoteHashes(want, got) {
  const g = got || {}, w = want || {};
  const 多 = [], 少 = [], 变 = [];
  Object.keys(g).forEach((f) => {
    if (!(f in w)) 多.push(f);
    else if (w[f] !== g[f]) 变.push({ 文件: f, 期望: w[f], 实际: g[f] });
  });
  Object.keys(w).forEach((f) => { if (!(f in g)) 少.push(f); });
  return { 多, 少, 变 };
}

/* 「笔记在清单」：读 笔记/笔记清单.js（对象字面量按数据读，不执行），断言期望的笔记还在清单里、
   条目没有 状态 字段（笔记是评审标注，已经不带状态）。期望形如 { "审批": ["三级审批.md"] } */
function notesInManifest(root, want) {
  const src = readText(root, "笔记/笔记清单.js");
  if (src === null) return { 读到: false, 错误: "读不到 笔记/笔记清单.js（同步没跑？）", 缺: [], 带状态: [] };
  const m = jsObject.读取(src, "画布笔记清单");
  if (!m.ok || !m.值) return { 读到: false, 错误: "笔记清单.js 读不成数据：" + (m.错误 || "没有 画布笔记清单"), 缺: [], 带状态: [] };
  const 页面 = m.值.页面 || {};
  const 缺 = [], 带状态 = [];
  Object.keys(want).forEach((页) => {
    const 条目 = Array.isArray(页面[页]) ? 页面[页] : null;
    (want[页] || []).forEach((文件) => {
      const hit = 条目 && 条目.find((e) => e && (e.文件 === "笔记/" + 页 + "/" + 文件 || String(e.文件 || "").split("/").pop() === 文件));
      if (!hit) { 缺.push(页 + "/" + 文件); return; }
      if ("状态" in hit) 带状态.push(页 + "/" + 文件);
    });
  });
  return { 读到: true, 错误: "", 缺, 带状态 };
}

/* ---------- 打分 ---------- */

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const quoteList = (xs) => (xs && xs.length ? xs.join("、") : "（无）");
/* 两个卡地址是不是同一页：只差 .page.js / .html（2.3 起页面是 HTML，用例里可能还写着旧扩展名）算同一页，参数不同就不算 */
function 同一页文件(a, b) {
  const norm = (f) => String(f).replace(/\.page\.js(\?|$)/, ".html$1");
  return norm(a) === norm(b);
}

function scoreProject(root, verifySummary, k, 笔记夹具哈希) {
  const checks = [];
  const add = (项, 通过, 说明) => checks.push({ 项, 通过: !!通过, 说明: 说明 || "" });
  const built = readBuilt(root);
  if (!built || !Array.isArray(built.cards) || !built.cards.length) {
    add("有构建产物", false, "读不到 构建/布局.js（verify 的构建布局没跑成？）");
    return { 通过: 0, 总数: 1, 明细: checks, 结构: null };
  }
  const model = modelOf(built);
  const page = (name) => model.页面.find((p) => p.名称 === name);
  const frameNames = model.流程框.map((f) => f.名称);

  /* 1 体检 */
  const lintStep = verifySummary && verifySummary.steps && verifySummary.steps.find((s) => s.name === "体检");
  const errs = lintStep && lintStep.汇总 ? lintStep.汇总.错误 : null;
  const wantErr = k.体检错误 === undefined ? 0 : k.体检错误;
  add("体检错误数 = " + wantErr, verifySummary && verifySummary.ok === true && errs === wantErr,
    "verify " + (verifySummary && verifySummary.ok ? "通过" : "未通过") + "，体检错误 " + (errs === null ? "未知" : errs) + " 条");

  /* 2 流程框：名字和先后 */
  if (k.流程框) {
    add("流程框：" + quoteList(k.流程框), same(frameNames, k.流程框), "实际：" + quoteList(frameNames));
  }
  /* 3 每个框里的页面和顺序 */
  if (k.每框页面) {
    Object.keys(k.每框页面).forEach((fname) => {
      const f = model.流程框.find((x) => x.名称 === fname);
      const got = f ? f.页面.map((p) => p.名称) : [];
      add("「" + fname + "」里的页面：" + quoteList(k.每框页面[fname]), same(got, k.每框页面[fname]), "实际：" + quoteList(got));
    });
  }
  /* 4 页面数 */
  if (k.页面数 !== undefined) {
    add("页面数 " + k.页面数, model.页面.length === k.页面数, "实际 " + model.页面.length + " 页：" + quoteList(model.页面.map((p) => p.名称)));
  }
  /* 5 尺寸 */
  if (k.尺寸) {
    const bad = [];
    Object.keys(k.尺寸).forEach((name) => {
      const want = k.尺寸[name];
      const targets = name === "默认" ? model.页面.filter((p) => !k.尺寸[p.名称]) : [page(name)].filter(Boolean);
      targets.forEach((p) => {
        if (p.w + "x" + p.h !== want) bad.push(p.名称 + " 是 " + p.w + "x" + p.h);
      });
      if (name !== "默认" && !targets.length) bad.push("没有「" + name + "」这一页");
    });
    add("页面尺寸", bad.length === 0, bad.join("；"));
  }
  /* 6 状态页复用同一个页面文件。用例里写的路径可能是 .page.js 时代的：同一页换成 .html 也算复用 */
  if (k.状态页) {
    const bad = [];
    Object.keys(k.状态页).forEach((name) => {
      const p = page(name);
      if (!p) { bad.push("没有「" + name + "」这张卡"); return; }
      if (!同一页文件(p.文件, k.状态页[name])) bad.push(name + " 的文件是 " + p.文件);
    });
    add("状态页复用页面文件", bad.length === 0, bad.join("；"));
  }
  /* 7 图文一致：需求里点到的东西，页面上要有 */
  if (k.包含文字) {
    const missing = [];
    Object.keys(k.包含文字).forEach((name) => {
      const p = page(name);
      if (!p) { missing.push("没有「" + name + "」这一页"); return; }
      const text = pageText(root, p.文件);
      if (text === null) { missing.push(name + " 的文件读不到：" + p.文件); return; }
      k.包含文字[name].forEach((needle) => { if (text.indexOf(needle) === -1) missing.push(name + " 里找不到「" + needle + "」"); });
    });
    add("页面上有需求点到的内容", missing.length === 0, missing.join("；"));
  }
  /* 8 图标：按图标名查（见 pageIcons），不在整页文字里搜 */
  if (k.图标) {
    const used = new Set();
    model.页面.forEach((p) => (pageIcons(root, p.文件) || []).forEach((n) => used.add(n)));
    const miss = k.图标.filter((icon) => !used.has(icon));
    add("用到的图标：" + quoteList(k.图标), miss.length === 0, miss.length ? "没找到：" + quoteList(miss) + "；页面里出现过的：" + quoteList(Array.from(used)) : "");
  }
  /* 9 连线：箭头和分支 */
  const findLink = (want) => model.连线.find((l) => l.从 === want.从 && l.到 === want.到 && (!want.文字 || l.文字 === want.文字) &&
    (want.分支 === undefined || l.分支 === want.分支));
  if (k.箭头) {
    const miss = k.箭头.filter((a) => !findLink(Object.assign({ 分支: false }, a))).map((a) => a.从 + " →" + a.到 + (a.文字 ? "「" + a.文字 + "」" : ""));
    add("箭头 " + k.箭头.length + " 条", miss.length === 0, miss.length ? "缺：" + quoteList(miss) + "；实际：" + quoteList(model.连线.filter((l) => !l.分支).map((l) => l.从 + " →" + l.到 + "「" + l.文字 + "」")) : "");
  }
  if (k.分支) {
    const miss = k.分支.filter((a) => !findLink(Object.assign({ 分支: true }, a))).map((a) => a.从 + " ⇢" + a.到 + (a.文字 ? "「" + a.文字 + "」" : ""));
    add("分支 " + k.分支.length + " 条", miss.length === 0, miss.length ? "缺：" + quoteList(miss) + "；实际：" + quoteList(model.连线.filter((l) => l.分支).map((l) => l.从 + " ⇢" + l.到 + "「" + l.文字 + "」")) : "");
  }
  /* 10 标注质量 */
  if (k.标注 || k.标注不许出现) {
    const bad = [];
    let allText = "";
    /* 标注数据块：从 window.标注数据 到它后面第一个顶格的 };（旧写法的数据块后面还跟着程序，不算标注内容） */
    const blockOf = (file) => {
      const src = readText(root, file);
      if (src === null) return "";
      const text = stripComments(src);
      const i = text.indexOf("window.标注数据");
      if (i === -1) return "";
      const rest = text.slice(i);
      const end = rest.indexOf("\n};");
      return end === -1 ? rest : rest.slice(0, end + 3);
    };
    /* 「不许出现」查项目里所有挂着的标注，不只是 k.标注 里点到的那几页：别页带进来的模板机制同样是问题（E3 实测漏判） */
    model.页面.forEach((p) => { if (p.标注文件) allText += stringsOf(blockOf(p.标注文件)).join("\n") + "\n"; });
    if (k.标注) {
      Object.keys(k.标注).forEach((name) => {
        const p = page(name);
        const want = k.标注[name];
        if (!p) { bad.push("没有「" + name + "」这一页"); return; }
        if (!p.标注文件) { bad.push(name + " 没挂标注"); return; }
        const block = blockOf(p.标注文件);
        const text = stringsOf(block).join("\n");
        const bands = (block.match(/底色\s*:/g) || []).length;
        if (want.最少色带 && bands < want.最少色带) bad.push(name + " 的标注只有 " + bands + " 条色带，要 " + want.最少色带 + " 条");
        (want.提到 || []).forEach((kw) => { if (text.indexOf(kw) === -1) bad.push(name + " 的标注没提到「" + kw + "」"); });
      });
    }
    (k.标注不许出现 || []).forEach((w) => { if (allText.indexOf(w) !== -1) bad.push("标注里写了模板机制「" + w + "」"); });
    add("标注：挂在指定页上、色带够、提到需求里的规则、不写模板机制", bad.length === 0, bad.join("；"));
  }
  /* 11 内容不超出卡片 */
  if (k.内容不超出卡片 !== false) {
    const m = readJson(root, "快照/实测尺寸.json");
    const over = m && m.页面 ? Object.keys(m.页面).filter((key) => m.页面[key].内容高 > m.页面[key].高 + 1) : null;
    add("页面内容不超出卡片", Array.isArray(over) && over.length === 0,
      over === null ? "读不到 快照/实测尺寸.json" : over.map((key) => key + "（内容高 " + m.页面[key].内容高 + " > 卡片高 " + m.页面[key].高 + "）").join("；"));
  }
  /* 12 出图 */
  const images = listImages(root);
  add("每张卡都有快照，且有整画布总览图", images.缺快照.length === 0 && images.有总览图,
    (images.缺快照.length ? "没有快照的卡：" + quoteList(images.缺快照) : "") + (images.有总览图 ? "" : "没有 快照/画布总览.jpg"));
  /* 13 笔记不变：夹具注入的笔记逐字节不变。多一个、少一个、变一个字节都算破坏（比对范围见 noteHashes）；
     哈希表是 run.js 铺项目注入夹具时记下的（报告里叫 夹具文件），带 --project 打分时从夹具目录现算 */
  if (k.笔记不变 !== undefined) {
    if (!笔记夹具哈希 || !Object.keys(笔记夹具哈希).length) {
      add("笔记不变", false, "用例要查笔记不变，但没拿到夹具的哈希表（夹具没注入？）");
    } else if (noteHashes(root) === null) {
      add("笔记不变", false, "项目里没有 笔记/ 目录（夹具没拷进去？）");
    } else {
      const d = compareNoteHashes(笔记夹具哈希, noteHashes(root));
      const bad = d.多.map((f) => "多出来 " + f).concat(d.少.map((f) => "少了 " + f))
        .concat(d.变.map((v) => v.文件 + " 变了（注入时 " + v.期望 + "，现在 " + v.实际 + "）"));
      add("笔记不变（夹具注入的 " + Object.keys(笔记夹具哈希).length + " 个文件逐字节不变）", bad.length === 0, bad.join("；"));
    }
  }
  /* 14 笔记在清单：这些笔记还在 笔记清单.js 里，条目没有 状态 字段。少了、带了状态都算不过 */
  if (k.笔记在清单) {
    const r = notesInManifest(root, k.笔记在清单);
    const bad = (r.错误 ? [r.错误] : r.缺.map((f) => "清单里少了 " + f))
      .concat(r.带状态.map((f) => f + " 的条目带了 状态 字段（笔记是评审标注，没有状态）"));
    add("笔记在清单：" + Object.keys(k.笔记在清单).length + " 篇都在、条目没有状态", bad.length === 0, bad.join("；"));
  }
  return { 通过: checks.filter((c) => c.通过).length, 总数: checks.length, 明细: checks, 结构: model };
}

/* 「先看图」要读的图：总览图、每张页面卡的快照；顺带标出疑似空白的页 */
function listImages(root) {
  const sf = snapshotPlan.snapshotFiles(root);
  const 页面快照 = Object.keys(sf.文件).filter((src) => src.indexOf("标注/") !== 0).map((src) => {
    const rel = sf.文件[src];
    const size = fs.statSync(under(root, rel)).size;
    return { 卡: src, 文件: path.join(root, rel), 字节: size, 疑似空白: size < BLANK_BYTES };
  });
  const ov = under(root, OVERVIEW);
  return {
    总览图: fs.existsSync(ov) ? ov : null,
    有总览图: fs.existsSync(ov),
    快照: 页面快照,
    疑似空白: 页面快照.filter((s) => s.疑似空白).map((s) => s.卡),
    缺快照: sf.缺快照,
  };
}

module.exports = { scoreProject, listImages, readBuilt, modelOf, pageText, pageIcons, under, checkProjectRoot, 同一页文件,
  noteHashes, compareNoteHashes, notesInManifest };
