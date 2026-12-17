/* 布局导出（2.0 P0）：无头浏览器打开画布，等卡片布局稳定后导出布局 JSON。
   在 1.x check-layout.js 基础上扩展：连线的完整走法数据（window.画布连线，含世界坐标折线 pts、
   出入口、文字放置、并线、名称命中）一并导出，供规则测试与布局自检（test-renderer.js）逐字段 diff。
   用法：node scripts/export-layout.js <项目根> [--out 文件] [--gpu]
   被 require 时导出 { collect, signature, openAndCollect }，供测试脚本复用。
   openAndCollect 另带 first / last / usedProduct（渲染器第一次摆的、最近摆的布局数据，启动有没有用产物），给 test-renderer.js 自检用。 */
"use strict";
const path = require("path");
const fs = require("fs");
const { createStaticServer, listenSafePort } = require("./serve.js");
const { chromium } = require("playwright");

const POLL_MS = 120;
const STABLE_MS = 1400;
const CAP_MS = 60000;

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
      color: label ? getComputedStyle(label).color : '',
    };
  });
  const titleText = (el) => {
    const t = el.querySelector('.group-frame-title');
    if (!t) return '';
    return Array.from(t.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim();
  };
  const frames = Array.from(document.querySelectorAll('#world .group-frame')).map((el) => ({
    id: el.id, name: titleText(el),
    x: parseFloat(el.style.left), y: parseFloat(el.style.top),
    w: el.offsetWidth, h: el.offsetHeight,
  }));
  const arrows = Array.from(document.querySelectorAll('#world .canvas-arrow')).map((el) => {
    const pathEl = el.querySelector('.arrow-line');
    const labelEl = el.querySelector('.arrow-label');
    return {
      id: el.id,
      x: parseFloat(el.style.left), y: parseFloat(el.style.top),
      w: el.offsetWidth, h: el.offsetHeight,
      path: pathEl ? pathEl.getAttribute('d') : '',
      text: labelEl ? labelEl.textContent.trim() : '',
      labelColor: labelEl ? getComputedStyle(labelEl).color : '',
    };
  });
  /* 连线走法明细：纯数据字段，逐个挑（unit 等内部对象不导出，避免循环引用） */
  const raw = window.画布连线 || [];
  const links = raw.map((a) => ({
    from: a.from, to: a.to, text: a.text, main: a.main,
    pts: a.pts, bends: a.bends,
    exit: a.exit, entry: a.entry,
    cross: a.cross, fallback: a.fallback,
    marks: a.marks, events: a.events, label: a.label,
    merge: a.merge, nameHits: a.nameHits,
  }));
  const linkMarks = raw.marks || [];
  const names = raw.names || [];
  /* 和 DOM 一次取回（中间隔着两次 evaluate 的话，恰好来一次重排就会对不上）：渲染器手里的一份数据
     （资源/构建渲染.js 给自检留的口子）——启动时第一次摆的布局数据、最近一次摆的（重排以后 DOM 上是它）、
     启动有没有用产物。数据是纯 JSON（laidOut / annotH 已是普通对象），取得回来；老引擎没有这些函数时为 null */
  const E = window.画布引擎 || {};
  return { cards, frames, arrows, links, linkMarks, names,
    engine: {
      first: typeof E.首次布局 === 'function' ? E.首次布局() : null,
      last: typeof E.最近布局 === 'function' ? E.最近布局() : null,
      usedProduct: typeof E.启动用了产物 === 'function' ? !!E.启动用了产物() : null,
    } };
};

const SIGNATURE = () => {
  const els = Array.from(document.querySelectorAll('#world .canvas-el[id^="page-"]'));
  return els.length + '|' + els.map((el) => el.id + ':' + el.style.left + ',' + el.style.top + ',' + el.offsetWidth + ',' + el.offsetHeight).join(';');
};

function launchOptions(argv) {
  const opts = { headless: true };
  if ((argv || []).includes("--gpu")) {
    opts.channel = "chromium";
    opts.args = ["--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=d3d11"];
  }
  return opts;
}

/* 打开一个项目的画布并收集布局。返回 { data, loadMs, reloadMs, errors, url, close } 由调用方关闭 */
async function openAndCollect(root, opts) {
  const o = opts || {};
  const server = createStaticServer(root);
  const url = 'http://127.0.0.1:' + (await listenSafePort(server)) + '/index.html' + (o.query || '');
  const browser = await chromium.launch(launchOptions(o.argv || []));
  const errors = [];
  try {
    const context = await browser.newContext({ viewport: { width: 1600, height: 900 } });
    const page = await context.newPage();
    page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
    page.on('pageerror', (err) => errors.push(String(err)));

    const waitStable = async (t0) => {
      let stableAt = 0, last = '';
      for (;;) {
        const s = await page.evaluate(SIGNATURE).catch(() => '');
        const now = Date.now();
        if (s && s === last) {
          if (!stableAt) stableAt = now;
          if (now - stableAt >= STABLE_MS) return stableAt;
        } else { stableAt = 0; last = s; }
        if (now - t0 > CAP_MS) return Date.now();
        await page.waitForTimeout(POLL_MS);
      }
    };

    const t0 = Date.now();
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    const stable0 = await waitStable(t0);
    const loadMs = Date.now() - t0;
    /* 布局稳定起点：扣除 1400ms 稳定判定等待，更接近真实「打开到可交互」 */
    const layoutMs = stable0 - t0;
    const got = await page.evaluate(COLLECT);
    const engine = got.engine;                 /* 渲染器手里的数据：单独带着，不混进 data（导出 JSON 里不要它） */
    const data = { cards: got.cards, frames: got.frames, arrows: got.arrows, links: got.links, linkMarks: got.linkMarks, names: got.names };

    /* 热态重排基线：同一浏览器第二次打开（清单改动后重排在 1.x 等价于重新打开） */
    const t1 = Date.now();
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    const stable1 = await waitStable(t1);
    const reloadMs = Date.now() - t1;
    const relayoutMs = stable1 - t1;

    return {
      data, first: engine.first, last: engine.last, usedProduct: engine.usedProduct,
      loadMs, reloadMs, layoutMs, relayoutMs, errors, url,
      close: async () => { await browser.close().catch(() => {}); server.close(); },
    };
  } catch (err) {
    await browser.close().catch(() => {});
    server.close();
    throw err;
  }
}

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
  const { data, loadMs, reloadMs, errors, close } = await openAndCollect(root, { argv });
  try {
    const result = {
      项目: root, 导出时间: new Date().toISOString(),
      加载耗时ms: loadMs, 热态重排ms: reloadMs,
      卡片数: data.cards.length, 流程框数: data.frames.length, 连线数: data.arrows.length,
      控制台错误: errors,
      ...data,
    };
    const json = JSON.stringify(result, null, 2);
    if (out) {
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, json, 'utf8');
      console.log('已导出：' + out);
    }
    console.log('卡片 ' + data.cards.length + '，流程框 ' + data.frames.length + '，连线 ' + data.arrows.length +
      '，加载 ' + loadMs + 'ms，热态重排 ' + reloadMs + 'ms，控制台错误 ' + errors.length);
  } finally {
    await close();
  }
}

module.exports = { collect: COLLECT, signature: SIGNATURE, openAndCollect };
if (require.main === module) main().catch((err) => { console.error(err); process.exit(1); });