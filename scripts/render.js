/* render（2.2 第 1 版）：出一张整画布总览图，并列出画布上每张卡的快照文件，给 agent「先看图再交付」用。
   用法：node scripts/prototype-cli.js render <项目根> [--json]    （校验项目根、解析参数都在 CLI 里做）
   做什么：布局产物旧了先重新构建（直接调 build-layout.js 的 build，2.3 起在 Node 里同步算、不开浏览器；项目里的布局引擎
   和模板的不是一套时不替它算，画布打开时自己算）；然后打开画布，给每张卡盖上快照图、框住全图截一张（见 lib/overview.js）。
   结果写进 快照/画布总览.jpg。
   不重新截图：快照旧了图上就是旧样子。verify 会在快照那一步顺带出这张图，平时不用单独跑 render。
   需要 Playwright。本文件导出两个函数：
     renderProject(root, opts) → { ok, root, 画布图, 快照: [绝对路径…], 新截快照: [], 缺快照: [卡地址…], 布局, 总览 }；缺 Playwright 时 ok 为 false 并带原因
     renderPaths(root, 新截) → 只算上面那几个路径、不开浏览器（verify 汇总的 render 段用） */
"use strict";
const fs = require("fs");
const path = require("path");
const { createStaticServer, listenSafePort } = require("./serve.js");
const layoutState = require("./lib/layout-state.js");
const snapshotPlan = require("./lib/snapshot-plan.js");
const { composeOverview, OUT } = require("./lib/overview.js");
const { findPlaywright } = require("./lib/playwright-avail.js");

async function renderProject(arg, opts) {
  const o = Object.assign({ 最长边: 2200 }, opts || {});
  const root = path.resolve(arg);
  if (!fs.existsSync(path.join(root, "index.html"))) throw new Error("这个文件夹里没有 index.html，不是画布项目：" + root);
  const pw = findPlaywright();
  if (!pw.ok) return { ok: false, root, 原因: pw.提示 };
  const fresh = layoutState.isFresh(root);
  let 布局 = "沿用 构建/布局.js";
  if (!fresh.fresh) {
    try {
      require("./build-layout.js").build(root);        /* 2.3 起是同步函数，在 Node 里算，不开浏览器 */
      布局 = "已重新构建（" + fresh.原因 + "）";
    } catch (err) {
      /* 项目里的布局引擎和模板的不是一套：不替它算（画布打开时用它自己的引擎在浏览器里算），照常出图 */
      if (!(err && err.code === "engine-differ")) throw err;
      布局 = "没有重新构建（" + err.message + "）；画布打开时自己算";
    }
  }
  const server = createStaticServer(root);
  const origin = "http://127.0.0.1:" + (await listenSafePort(server)) + "/";
  const browser = await pw.mod.chromium.launch({ headless: true });
  let shot = null;
  try {
    shot = await composeOverview(browser, origin, root, { 最长边: o.最长边 });
  } finally {
    await browser.close().catch(() => {});
    if (typeof server.closeAllConnections === "function") server.closeAllConnections();
    server.close();
  }
  return Object.assign({ ok: true, root, 布局, 总览: shot }, renderPaths(root));
}

/* 只算路径、不开浏览器：总览图和每张卡快照的绝对路径。verify 汇总的 render 段用它；
   新截 是这一轮刚截的快照文件（相对项目根），换成绝对路径方便直接读图 */
function renderPaths(root, 新截) {
  const sf = snapshotPlan.snapshotFiles(root);
  return {
    画布图: fs.existsSync(path.join(root, OUT)) ? path.join(root, OUT) : null,
    快照: Object.keys(sf.文件).map((src) => path.join(root, sf.文件[src])),
    新截快照: (新截 || []).map((f) => path.join(root, f)),
    缺快照: sf.缺快照,
  };
}

module.exports = { renderProject, renderPaths };
