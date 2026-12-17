/* 整画布总览图（2.2）：打开画布，给每张卡盖上它的快照图，框住全图截一张。给 agent「先看图再交付」用。
   不直接截画布：缩到 8% 以下时卡片是灰色占位、页面内容看不到，大画布框住全图必然缩到那么小。
   流程框、箭头、编号、标题色都是画布自己的 DOM，所以连线的画法和用户看到的一致；页面内容取自快照。
   不重新构建布局、不重新截图：布局旧了画布会在浏览器里现算，快照旧了图上就是旧样子（verify 会先处理这两样）。
   需要 Playwright；调用方负责检查依赖和报错。
   用法（被 capture-snapshots.js、build-layout.js 和 render.js 调用）：
     const { composeOverview, composeInPage } = require("./lib/overview.js");
     const r = await composeOverview(browser, origin, root);            // 自己开一个标签页 → { 文件, 宽, 高, 缩放, 卡, 缺快照 }
     const r = await composeInPage(page, origin, root);                 // 用一个已经打开的标签页（构建排完版顺手出图时用）
   出图的那一步是谁：verify 里快照那一步要开浏览器就由它出（新截的页面内容才是新的）；
   快照不用开浏览器而构建要重新排版，就由构建在那个会话里顺手出；两边都不开浏览器时图本来就和布局一样新。 */
"use strict";
const fs = require("fs");
const path = require("path");
const snapshotPlan = require("./snapshot-plan.js");

const OUT = "快照/画布总览.jpg";

/* 在画布页里做的准备：藏掉工具栏等界面、视图归零量出内容的世界坐标、给每张卡盖上快照图、等图片加载 */
async function PREP(map) {
  const E = window.画布引擎;
  const world = document.getElementById("world");
  const viewport = document.getElementById("viewport");
  const style = document.createElement("style");
  style.textContent = "body > :not(#viewport){visibility:hidden!important}#viewport > :not(#world){visibility:hidden!important}";
  document.head.appendChild(style);
  E.view.zoom = 1; E.view.panX = 0; E.view.panY = 0; E.updateTransform();
  const vr = viewport.getBoundingClientRect();
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  Array.from(world.children).forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return;
    minX = Math.min(minX, r.left - vr.left); minY = Math.min(minY, r.top - vr.top);
    maxX = Math.max(maxX, r.right - vr.left); maxY = Math.max(maxY, r.bottom - vr.top);
  });
  const 缺 = [], imgs = [];
  Array.from(world.querySelectorAll('.canvas-el[id^="page-"]')).forEach((el) => {
    el._lazy = "shot";                    /* 截图期间不再给这张卡创建页面 iframe（有快照图盖着） */
    /* 卡片地址带着 canvas=1（画布显示态），快照记录的键不带：去掉再对（和截图脚本 dropCanvasFlag 同一规则） */
    const key = String(el.dataset.src || "").replace(/[?&]canvas=1/g, "").replace(/\?$/, "");
    const f = map[key];
    if (!f) { 缺.push(key); return; }
    const box = el.querySelector(".design-page");
    if (!box) return;
    if (getComputedStyle(box).position === "static") box.style.position = "relative";
    const img = document.createElement("img");
    img.alt = "";
    img.src = encodeURI(f);
    img.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%;object-fit:fill;display:block;z-index:5;pointer-events:none";
    box.appendChild(img);
    imgs.push(img);
  });
  await Promise.race([
    Promise.all(imgs.map((i) => (i.complete ? null : new Promise((r) => { i.onload = r; i.onerror = r; })))),
    new Promise((r) => setTimeout(r, 8000)),
  ]);
  return { minX, minY, w: maxX - minX, h: maxY - minY, 卡: imgs.length, 缺 };
}

/* 把视图摆到「内容左上角在 (边距, 边距)、缩放为 zoom」 */
function APPLY(o) {
  const E = window.画布引擎;
  E.view.zoom = o.zoom; E.view.panX = o.panX; E.view.panY = o.panY; E.updateTransform();
}

/* 在已经打开的画布页上出图（页面可以停在 ?rebuild=1 的现算状态，也可以是只读渲染，DOM 一样）。
   构建（build-layout.js）排完版顺手出图时直接把它那个页面传进来，省一次开浏览器 */
async function composeInPage(page, origin, root, opts) {
  const o = Object.assign({ 最长边: 2200, 边距: 60, 文件表: null }, opts || {});
  const map = o.文件表 || snapshotPlan.snapshotFiles(root).文件;
  const outFile = path.join(root, OUT);
  await page.goto(origin + "index.html", { waitUntil: "domcontentloaded", timeout: 30000 });
  await page.waitForFunction(() => document.querySelectorAll('#world .canvas-el[id^="page-"]').length > 0, null, { timeout: 20000 });
  /* 等卡片尺寸稳定（连续 1 秒不变，最多 15 秒）：和截图脚本读卡是同一口径 */
  const sizeKey = () => page.evaluate(() => Array.from(document.querySelectorAll('#world .canvas-el[id^="page-"]'))
    .map((el) => el.offsetWidth + "x" + (el.offsetHeight - 40)).join("|"));
  let last = await sizeKey(), quiet = 0;
  for (let i = 0; i < 60 && quiet < 1000; i += 1) {
    await page.waitForTimeout(250);
    const key = await sizeKey();
    quiet = key === last ? quiet + 250 : 0;
    last = key;
  }
  const box = await page.evaluate(PREP, map);
  if (!box || !(box.w > 0) || !(box.h > 0)) throw new Error("画布上没有可截的内容：" + root);
  const zoom = Math.min(1, o.最长边 / Math.max(box.w, box.h));
  const vw = Math.max(320, Math.ceil(box.w * zoom + o.边距 * 2));
  const vh = Math.max(240, Math.ceil(box.h * zoom + o.边距 * 2));
  await page.setViewportSize({ width: vw, height: vh });
  await page.waitForTimeout(200);
  const panX = o.边距 - box.minX * zoom, panY = o.边距 - box.minY * zoom;
  await page.evaluate(APPLY, { zoom, panX, panY });
  await page.waitForTimeout(500);
  await page.evaluate(APPLY, { zoom, panX, panY });     /* 改过视口尺寸以后再摆一次，免得中途被动过 */
  await page.waitForTimeout(150);
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  await page.screenshot({ path: outFile, type: "jpeg", quality: 82 });
  return { 文件: OUT, 宽: vw, 高: vh, 缩放: Math.round(zoom * 1000) / 1000, 卡: box.卡, 缺快照: box.缺 };
}

/* opts：{ 最长边: 2200, 边距: 60, 文件表: { 卡地址: 快照文件 } }（文件表不传就从 快照记录.json 读） */
async function composeOverview(browser, origin, root, opts) {
  const context = await browser.newContext({ deviceScaleFactor: 1, viewport: { width: 1600, height: 1000 } });
  const page = await context.newPage();
  try {
    return await composeInPage(page, origin, root, opts);
  } finally {
    await context.close();
  }
}

/* 总览图在不在（给截图脚本判断「跳过浏览器」时用：要出图而图还没有，就不能跳） */
function overviewExists(root) {
  return fs.existsSync(path.join(root, OUT));
}

/* 总览图是不是比布局产物旧：构建重新排过版而图没重出，图上卡片的位置就是旧的 */
function overviewStale(root) {
  const out = path.join(root, OUT), built = path.join(root, "构建/布局.js");
  if (!fs.existsSync(out)) return true;
  if (!fs.existsSync(built)) return false;
  return fs.statSync(out).mtimeMs < fs.statSync(built).mtimeMs;
}

module.exports = { composeOverview, composeInPage, overviewExists, overviewStale, OUT };
