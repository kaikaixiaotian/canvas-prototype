/* 布局单路径自检（2.4，预设 D7）：构建期产物、浏览器重算、画出来的 DOM，三者一致。
   用法：node scripts/test-renderer.js [--only rules,large-84,deep-tree,notes-demo]
   前置：语料已切当前引擎（build-corpus.js），且已对项目跑过 build-layout.js（ci.js 先跑）。
   2.3 以前叫「三对照」：只读渲染（贴产物的 outerHTML）和 1.x 现算是两套代码，靠对照证明画出来的一样。
   现在只有一个渲染器（资源/构建渲染.js），布局数据的来路有两条——Node 构建（构建/布局.js）和浏览器重算
   （产物没有、过期、?rebuild=1）。这里证明两条来路的数据一样，DOM 也是按数据摆的：
     ① 默认打开：启动用的是产物；第一次摆的数据 == 产物文件里的数据（逐字段）
     ② ?rebuild=1：启动不用产物；浏览器重算的数据 == 产物文件里的数据（Node 和浏览器跑的是同一份纯函数）
     ③ 稳定后的 DOM（卡片 / 虚线框 / 箭头的位置、大小、文字、线的画法）== 最近一次摆的数据，两种打开方式各查一遍
     ④ 两种打开方式稳定后的 DOM（含连线走法、交汇点、名称占位）逐字段一致
   任何一处不一致退出码 1。 */
"use strict";
const path = require("path");
const fs = require("fs");
const jsObject = require("./lib/js-object.js");
const { openAndCollect } = require("./export-layout.js");

const 布局字段 = ["cards", "frames", "arrows", "links", "mainTitle", "marks", "names", "units", "laidOut", "annotH"];
const DOM字段 = ["cards", "frames", "arrows", "links", "linkMarks", "names"];
const MAX_DIFF = 200;                     /* 一个字段最多记这么多条差异，够定位就行 */

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok });
  console.log((ok ? "通过 " : "失败 ") + name + (detail && !ok ? "  （" + detail + "）" : ""));
}

/* 逐字段 diff：返回差异路径列表（空 = 全等）。ignoreId：id 字段忽略（DOM 元素的计数器允许不同） */
function diffAny(a, b, pathName, out, ignoreId) {
  if (out.length >= MAX_DIFF) return;
  if (ignoreId && pathName.endsWith(".id")) return;
  if (a === b) return;
  if (a !== a && b !== b) return;                        /* NaN 和 NaN 算一样；NaN 对产物里的 null（JSON 存不下 NaN）是差异，照常记下 */
  const ta = a === null ? "null" : typeof a, tb = b === null ? "null" : typeof b;
  if (ta !== tb) { out.push(pathName + " 类型 " + ta + "≠" + tb); return; }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b)) { out.push(pathName + " 数组不一致"); return; }
    if (a.length !== b.length) { out.push(pathName + " 长度 " + a.length + "≠" + b.length); return; }
    a.forEach((v, i) => diffAny(v, b[i], pathName + "[" + i + "]", out, ignoreId));
    return;
  }
  if (ta === "object") {
    const keys = new Set(Object.keys(a).concat(Object.keys(b)));
    keys.forEach((k) => diffAny(a[k], b[k], pathName + "." + k, out, ignoreId));
    return;
  }
  out.push(pathName + " " + JSON.stringify(a) + " ≠ " + JSON.stringify(b));
}

/* 读产物文件里的数据（不执行文件；和 build-layout.js、拼页面读 页面清单.js 用同一个解析器） */
function readProduct(root) {
  const file = path.join(root, "构建/布局.js");
  const r = jsObject.读取(fs.readFileSync(file, "utf8"), "画布构建");
  if (!r.ok || !r.值) throw new Error("构建/布局.js 读不出来：" + (r.错误 || file));
  return r.值;
}

/* ===== ③ 的口径：布局数据 → DOM（export-layout.js COLLECT 量到的样子）=====
   卡片下方的编号条不计入 h；宽高按 offsetWidth / offsetHeight 取整；文字按 textContent.trim() 的结果比 */
const 卡片键 = ["file", "src", "annot", "label", "num", "x", "y", "w", "h"];
const 框键 = ["name", "x", "y", "w", "h"];
const 箭头键 = ["x", "y", "w", "h", "path", "text"];
const 键 = { cards: 卡片键, frames: 框键, arrows: 箭头键 };
const 文本 = (v) => String(v === undefined || v === null ? "" : v).trim();
const 取整 = (o, keys) => {
  const r = {};
  keys.forEach((k) => { const v = o[k]; r[k] = (k === "w" || k === "h") && typeof v === "number" ? Math.round(v) : v; });
  return r;
};
/* 箭头文字：横排一行一个 div，竖排一列一个 div（每字一个 div），textContent 都是不带分隔拼起来 */
function 箭头文字(a) {
  const lab = a && a.arrow && a.arrow.label;
  if (!lab || !Array.isArray(lab.rows)) return "";
  return (lab.vertical ? lab.rows.map((col) => Array.from(col).join("")) : lab.rows).join("").trim();
}
function 数据口径(data) {
  return {
    cards: (data.cards || []).map((c) => 取整({ file: String(c.src || "").split("?")[0], src: c.src || "", annot: !!c.annot, label: 文本(c.label), num: 文本(c.num), x: c.x, y: c.y, w: c.w, h: c.h }, 卡片键)),
    frames: (data.frames || []).map((f) => 取整({ name: 文本(f.title), x: f.left, y: f.top, w: f.width, h: f.height }, 框键)),
    arrows: (data.arrows || []).map((a) => 取整({ x: a.left, y: a.top, w: a.w, h: a.h, path: (a.arrow && a.arrow.path) || "", text: 箭头文字(a) }, 箭头键)),
  };
}
function DOM口径(data) {
  return { cards: data.cards.map((o) => 取整(o, 卡片键)), frames: data.frames.map((o) => 取整(o, 框键)), arrows: data.arrows.map((o) => 取整(o, 箭头键)) };
}

async function main() {
  const argv = process.argv.slice(2);
  const oi = argv.indexOf("--only");
  const only = oi >= 0 && argv[oi + 1] ? argv[oi + 1].split(",") : null;
  const names = ["rules", "large-84", "deep-tree", "notes-demo"].filter((n) => !only || only.includes(n));
  for (const name of names) {
    const root = path.resolve(__dirname, "../corpus/" + name);
    console.log("—— 单路径自检：" + name + " ——");
    const 产物 = readProduct(root);
    const B = await openAndCollect(root);                            /* 默认打开：用产物 */
    const A = await openAndCollect(root, { query: "?rebuild=1" });   /* 不用产物：浏览器重算 */
    try {
      check(name + " · 默认打开用的是产物", B.usedProduct === true, "usedProduct=" + B.usedProduct);
      check(name + " · ?rebuild=1 不用产物", A.usedProduct === false, "usedProduct=" + A.usedProduct);
      /* ①② 两条来路的数据 == 产物 */
      布局字段.forEach((key) => {
        let diffs = [];
        diffAny(产物[key], B.first ? B.first[key] : null, key, diffs, false);
        check(name + " · 产物 == 默认打开第一次摆的数据：" + key + "（" + ((产物[key] || []).length || 1) + " 项）",
          diffs.length === 0, diffs.slice(0, 3).join("；"));
        diffs = [];
        diffAny(产物[key], A.first ? A.first[key] : null, key, diffs, false);
        check(name + " · 产物 == 浏览器重算：" + key, diffs.length === 0, diffs.slice(0, 3).join("；"));
      });
      /* ③ DOM 是按最近一次摆的数据摆的 */
      [["默认打开", B], ["?rebuild=1", A]].forEach(([how, r]) => {
        const 按 = 数据口径(r.last || {});
        const dom = DOM口径(r.data);
        Object.keys(键).forEach((key) => {
          const diffs = [];
          diffAny(dom[key], 按[key], key, diffs, false);
          check(name + " · " + how + " 的 DOM == 最近一次摆的数据：" + key + "（" + dom[key].length + " 项）",
            diffs.length === 0, diffs.slice(0, 3).join("；"));
        });
      });
      /* ④ 两种打开方式的 DOM 一样 */
      DOM字段.forEach((key) => {
        const diffs = [];
        diffAny(A.data[key], B.data[key], key, diffs, true);
        check(name + " · 两种打开方式的 DOM 一致：" + key + "（" + (B.data[key] || []).length + " 项）",
          diffs.length === 0, diffs.slice(0, 3).join("；"));
      });
      check(name + " · 现算控制台无错误", A.errors.length === 0, A.errors.slice(0, 2).join("；"));
      check(name + " · 用产物控制台无错误", B.errors.length === 0, B.errors.slice(0, 2).join("；"));
      console.log("  布局稳定起点：浏览器重算 " + A.layoutMs + "ms → 用产物 " + B.layoutMs + "ms" +
        "（热态：重算 " + A.relayoutMs + "ms → 产物 " + B.relayoutMs + "ms；含稳定等待的全程 " +
        A.loadMs + "ms → " + B.loadMs + "ms）");
      results.push({ name: name + " · 布局耗时记录", ok: true, 重算: A.layoutMs, 产物: B.layoutMs,
        热态重算: A.relayoutMs, 热态产物: B.relayoutMs });
    } finally {
      await A.close();
      await B.close();
    }
  }
  const failed = results.filter((r) => !r.ok);
  console.log("\n合计 " + results.length + " 条，通过 " + (results.length - failed.length) + "，失败 " + failed.length);
  process.exit(failed.length ? 1 : 0);
}
main().catch((err) => { console.error(err); process.exit(1); });
