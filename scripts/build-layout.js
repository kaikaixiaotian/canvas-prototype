/* 构建器（2.0 P1）：清单 + 索引 → 构建期产物 构建/布局.js，画布运行时只读渲染、不再现算。
   用法：node scripts/build-layout.js <项目根> [--gpu]
   算法复用 1.x 排版 / 连线模块（无头 Chromium 打开画布强制现算 ?rebuild=1），
   产物与现算逐字段同源——三对照的布局对照因此可逐字段 diff。
   产物内容：卡片 spec、虚线框与箭头 outerHTML、大标题、连线明细（pts/出入口/文字/并线）、
   名称占位、障碍矩形、尺寸表（laidOut / annotHUsed）、内容指纹（清单 + 索引 + 实测尺寸）。
   产物头部注释另记两个哈希（2.2）：输入（清单 + 索引的字节）和引擎（画布排版 / 连线 / 渲染文件的字节），
   verify 据此判断产物还能不能用，能用就不开浏览器（见 lib/layout-state.js）。
   渲染器见 资源/构建渲染.js；没有产物时画布回退现算（存量项目兼容）。
   需要 Playwright：没装时给出安装命令并退出码 1。也可以当模块用（verify 和 render.js 直接调 build）。 */
"use strict";
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const { createStaticServer, listenSafePort } = require("./serve.js");
const layoutState = require("./lib/layout-state.js");
const { findPlaywright } = require("./lib/playwright-avail.js");

const POLL_MS = 120;
const STABLE_MS = 1400;
const CAP_MS = 60000;

const SIGNATURE = () => {
  const els = Array.from(document.querySelectorAll('#world .canvas-el[id^="page-"]'));
  return els.length + '|' + els.map((el) => el.id + ':' + el.style.left + ',' + el.style.top + ',' + el.offsetWidth + ',' + el.offsetHeight).join(';');
};

/* 采集构建产物（在现算完成的画布里执行） */
const HARVEST = () => {
  const E = window.画布引擎;
  const world = document.getElementById('world');
  const cards = Array.from(world.querySelectorAll('.canvas-el[id^="page-"]')).map((el) => {
    const label = el.querySelector('.page-label');
    const numEl = label ? label.querySelector('.label-num') : null;
    const num = numEl ? numEl.textContent.trim() : '';
    const text = label ? label.textContent.trim().slice(num.length) : '';
    return {
      x: parseFloat(el.style.left), y: parseFloat(el.style.top),
      w: el.offsetWidth, h: el.offsetHeight - 40,
      label: text, labelColor: label ? label.style.color || '' : '',
      src: el.dataset.src || '', num, annot: el.dataset.annot === '1',
    };
  });
  const frames = Array.from(world.querySelectorAll('.group-frame')).map((el) => ({
    html: el.outerHTML,
    cardIds: (el._cards || []).map((c) => c.id),
  }));
  const arrows = Array.from(world.querySelectorAll('.canvas-arrow')).map((el) => ({
    html: el.outerHTML,
    /* el._arrow 是 JS 属性（outerHTML 不含）：导出 collectScene 依赖它，必须随产物带 */
    arrow: el._arrow ? {
      path: el._arrow.path, dashed: el._arrow.dashed, auto: el._arrow.auto,
      marks: el._arrow.marks, head: el._arrow.head, label: el._arrow.label,
    } : null,
  }));
  const mt = world.querySelector('.canvas-maintitle');
  const raw = window.画布连线 || [];
  const links = raw.map((a) => ({
    from: a.from, to: a.to, text: a.text, main: a.main, auto: !!a.auto,
    pts: a.pts, bends: a.bends, exit: a.exit, entry: a.entry,
    cross: a.cross, fallback: a.fallback, marks: a.marks, events: a.events,
    label: a.label, merge: a.merge, nameHits: a.nameHits,
  }));
  const laidOut = {};
  (E.laidOut || new Map()).forEach((v, k) => { laidOut[k] = v; });
  const annotH = {};
  (E.annotHUsed || new Map()).forEach((v, k) => { annotH[k] = v; });
  return {
    cards, frames, arrows, links,
    mainTitle: mt ? mt.outerHTML : null,
    marks: raw.marks || [], names: raw.names || [], units: raw.units || [],
    laidOut, annotH,
  };
};

async function main() {
  const argv = process.argv.slice(2);
  const root = path.resolve(argv[0] || '.');
  if (!fs.existsSync(path.join(root, 'index.html'))) {
    console.error('项目目录里没有 index.html：' + root);
    process.exit(1);
  }
  const r = await buildLayout(root);
  console.log('已构建：' + r.文件);
  console.log('卡片 ' + r.卡片 + '，虚线框 ' + r.虚线框 + '，箭头 ' + r.箭头 +
    '，连线记录 ' + r.连线记录 + '，构建 ' + r.构建ms + 'ms，页面错误 ' + r.页面错误);
  if (r.页面错误) console.error(r.页面错误列表.join('\n'));
}

/* 真正的构建（2.2 从 main 里拆出来，verify 和 render.js 直接调它并拿返回值，不往控制台打日志）。
   opts.总览（可选，{} 即可）：排完版在这个会话里顺手出一张整画布总览图（见 lib/overview.js）。
   返回 { 文件, 卡片, 虚线框, 箭头, 连线记录, 构建ms, 页面错误, 页面错误列表, 指纹, 输入, 引擎, 总览? } */
async function buildLayout(root, opts) {
  const pw = findPlaywright();
  if (!pw.ok) throw new Error(pw.提示);
  const server = createStaticServer(root);
  const port = await listenSafePort(server);
  const browser = await pw.mod.chromium.launch({ headless: true });
  try {
    const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    const t0 = Date.now();
    /* rebuild=1：强制现算（即使已有产物） */
    await page.goto('http://127.0.0.1:' + port + '/index.html?rebuild=1', { waitUntil: 'domcontentloaded', timeout: 30000 });
    let last = '', stableAt = 0;
    for (;;) {
      const s = await page.evaluate(SIGNATURE).catch(() => '');
      const now = Date.now();
      if (s && s === last) { if (!stableAt) stableAt = now; if (now - stableAt >= STABLE_MS) break; }
      else { stableAt = 0; last = s; }
      if (now - t0 > CAP_MS) break;
      await page.waitForTimeout(POLL_MS);
    }
    const data = await page.evaluate(HARVEST);
    if (!data.cards.length) throw new Error('没有采集到卡片（清单或画布异常）');

    /* 对象指纹：清单 + 页面索引（cyrb53，浏览器可重算；file:// 下也能用，不依赖文件读取）。
       渲染器按同一算法重算当前对象，指纹不一致就回退现算（产物过期兜底） */
    const fingerprint = await page.evaluate(() => {
      function cyrb53(str, seed) {
        let h1 = 0xdeadbeef ^ (seed || 0), h2 = 0x41c6ce57 ^ (seed || 0);
        for (let i = 0, ch; i < str.length; i++) {
          ch = str.charCodeAt(i);
          h1 = Math.imul(h1 ^ ch, 2654435761);
          h2 = Math.imul(h2 ^ ch, 1597334677);
        }
        h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
        h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
        h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
        h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
        return 4294967296 * (2097151 & h2) + (h1 >>> 0);
      }
      return String(cyrb53(JSON.stringify(window.画布清单 || null) + '|' + JSON.stringify(window.页面索引 || null), 0));
    });
    /* Node 这边另记两个哈希在头部注释里，给 verify 判断「要不要重新构建」用（见文件头） */
    const 输入 = layoutState.inputsHash(root), 引擎 = layoutState.engineHash(root);
    const out = Object.assign({
      版本: 1, 生成时间: new Date().toISOString(), 指纹: fingerprint,
    }, data);
    const file = path.join(root, '构建/布局.js');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file,
      '/* 构建期产物（build-layout.js 生成，勿手改）：清单 + 索引 → 布局 / 连线，画布只读渲染。\n' +
      '   指纹 ' + out.指纹 + '（清单 + 页面索引 + 实测尺寸）；输入 ' + 输入 + '；引擎 ' + 引擎 + '；改页面或清单后重新构建。 */\n' +
      'window.画布构建 = ' + JSON.stringify(out, null, 2) + ';\n', 'utf8');
    /* 整画布总览图：verify 发现快照那一步不用开浏览器时，让这次构建顺手出图（浏览器已经开着，不用再开一次）；
       传了 opts.总览 才出。出不来不算构建失败——产物已经写好了 */
    let 总览 = null;
    if (opts && opts.总览) {
      try {
        总览 = await require("./lib/overview.js").composeInPage(page, 'http://127.0.0.1:' + port + '/', root, opts.总览);
      } catch (err) {
        总览 = { 失败: String((err && err.message) || err) };
      }
    }
    return Object.assign({
      文件: file,
      卡片: data.cards.length, 虚线框: data.frames.length, 箭头: data.arrows.length, 连线记录: data.links.length,
      构建ms: Date.now() - t0, 页面错误: errors.length, 页面错误列表: errors.slice(0, 3),
      指纹: fingerprint, 输入, 引擎,
    }, 总览 ? { 总览 } : {});
  } finally {
    await browser.close().catch(() => {});
    server.close();
  }
}

if (require.main === module) {
  main().catch((err) => { console.error(err && err.message ? err.message : err); process.exit(1); });
}
module.exports = { build: buildLayout };