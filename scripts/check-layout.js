/* 布局基线检查：无头浏览器打开画布，等卡片数量和尺寸稳定后导出布局 JSON。
   用法：node scripts/check-layout.js <项目根> [--out 文件]
   例：  node scripts/check-layout.js "D:/…/scratch/P1-base" --out "D:/…/scratch/golden/P1-old.json"
   输出内容：每张卡 {id, file, src, annot, label, num, x, y, w, h}（x、y 取 style.left/top，w、h 不含卡片下方 40px 编号留白）、
   每个流程框的名称和位置、全部连线的路径数据和文字、从打开页面到卡片稳定的耗时。
   供引擎改造前后对照：同一项目两次导出的 cards/frames/arrows 应完全一致。 */
"use strict";
const path = require("path");
const fs = require("fs");
const { createStaticServer, listenSafePort } = require("./serve.js");
const { chromium } = require("playwright");

/* 轮询间隔与稳定判定：签名（全部卡片的 id、位置、尺寸）连续 stableMs 不变即算稳定 */
const POLL_MS = 120;
const STABLE_MS = 1400;
const CAP_MS = 60000;

/* 无头启动参数：--gpu 时启用真实显卡（参照 exp3-a 实测可用的组合），默认软件渲染 */
function launchOptions(argv) {
  const opts = { headless: true };
  if (argv.includes("--gpu")) {
    opts.channel = "chromium";
    opts.args = ["--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=d3d11"];
  }
  return opts;
}

/* 在页面里收集布局。卡片下方 40px 的编号留白不计入 h */
const COLLECT = () => {
  const cards = Array.from(document.querySelectorAll('#world .canvas-el[id^="page-"]')).map((el) => {
    const label = el.querySelector('.page-label');
    const numEl = label ? label.querySelector('.label-num') : null;
    const num = numEl ? numEl.textContent.trim() : '';
    const text = label ? label.textContent.trim().slice(num.length) : '';
    return {
      id: el.id,
      file: el.dataset.file || '',
      src: el.dataset.src || '',
      annot: el.dataset.annot === '1',
      label: text,
      num,
      x: parseFloat(el.style.left),
      y: parseFloat(el.style.top),
      w: el.offsetWidth,
      h: el.offsetHeight - 40,
    };
  });
  /* 流程框名：只取框名自己的文字节点，不含红字附注 */
  const titleText = (el) => {
    const t = el.querySelector('.group-frame-title');
    if (!t) return '';
    return Array.from(t.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim();
  };
  const frames = Array.from(document.querySelectorAll('#world .group-frame')).map((el) => ({
    id: el.id,
    name: titleText(el),
    x: parseFloat(el.style.left),
    y: parseFloat(el.style.top),
    w: el.offsetWidth,
    h: el.offsetHeight,
  }));
  const arrows = Array.from(document.querySelectorAll('#world .canvas-arrow')).map((el) => {
    const pathEl = el.querySelector('.arrow-line');
    const labelEl = el.querySelector('.arrow-label');
    return {
      id: el.id,
      x: parseFloat(el.style.left),
      y: parseFloat(el.style.top),
      w: el.offsetWidth,
      h: el.offsetHeight,
      path: pathEl ? pathEl.getAttribute('d') : '',
      text: labelEl ? labelEl.textContent.trim() : '',
    };
  });
  return { cards, frames, arrows };
};

/* 卡片布局签名：数量、位置、尺寸都算进去，任何一个变了就不算稳定 */
const SIGNATURE = () => {
  const els = Array.from(document.querySelectorAll('#world .canvas-el[id^="page-"]'));
  return els.length + '|' + els.map((el) => el.id + ':' + el.style.left + ',' + el.style.top + ',' + el.offsetWidth + ',' + el.offsetHeight).join(';');
};

async function main() {
  const argv = process.argv.slice(2);
  const root = path.resolve(argv[0] || '.');
  let out = null;
  const oi = argv.indexOf('--out');
  if (oi >= 0 && argv[oi + 1]) out = path.resolve(argv[oi + 1]);
  if (!fs.existsSync(path.join(root, 'index.html'))) {
    console.error('项目目录里没有 index.html：' + root);
    process.exit(1);
  }

  const server = createStaticServer(root);
  let url = 'http://127.0.0.1:' + (await listenSafePort(server)) + '/index.html';

  const browser = await chromium.launch(launchOptions(argv));
  const errors = [];
  try {
    const context = await browser.newContext({ viewport: { width: 1600, height: 900 } });
    const page = await context.newPage();
    page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
    page.on('pageerror', (err) => errors.push(String(err)));

    const t0 = Date.now();
    try {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    } catch (err) {
      /* listenSafePort 已避开 Chromium 的禁用端口；这里再兜一次底：万一主文档导航仍因
         ERR_UNSAFE_PORT 失败，换端口重开一次 */
      if (String(err).indexOf('ERR_UNSAFE_PORT') < 0) throw err;
      if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      url = 'http://127.0.0.1:' + (await listenSafePort(server)) + '/index.html';
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    }

    /* 等卡片布局稳定：签名连续 STABLE_MS 不变，或到上限 */
    let stableAt = 0;
    let last = '';
    let data = null;
    for (;;) {
      const s = await page.evaluate(SIGNATURE).catch(() => '');
      const now = Date.now();
      if (s && s === last) {
        if (!stableAt) stableAt = now;
        if (now - stableAt >= STABLE_MS) break;
      } else {
        stableAt = 0;
        last = s;
      }
      if (now - t0 > CAP_MS) break;
      await page.waitForTimeout(POLL_MS);
    }
    const loadMs = Date.now() - t0;
    data = await page.evaluate(COLLECT);
    await browser.close();

    const result = {
      项目: root,
      导出时间: new Date().toISOString(),
      加载耗时ms: loadMs,
      卡片数: data.cards.length,
      流程框数: data.frames.length,
      连线数: data.arrows.length,
      控制台错误: errors,
      cards: data.cards,
      frames: data.frames,
      arrows: data.arrows,
    };
    const json = JSON.stringify(result, null, 2);
    if (out) {
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, json, 'utf8');
      console.log('已导出：' + out);
    }
    console.log('卡片 ' + data.cards.length + '，流程框 ' + data.frames.length + '，连线 ' + data.arrows.length + '，加载 ' + loadMs + 'ms，控制台错误 ' + errors.length);
  } finally {
    await browser.close().catch(() => {});
    server.close();
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
