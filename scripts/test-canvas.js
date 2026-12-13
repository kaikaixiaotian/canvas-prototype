/* 画布引擎自动化测试：取景、懒加载、缩放平移减负、操作规则、真机节奏回归。
   用法：node scripts/test-canvas.js <项目根> [--gpu]
   --gpu 用真实显卡的无头 Chromium（channel chromium + d3d11），默认软件渲染。
   断言全部通过退出码 0，任何一条失败退出码 1。覆盖：
     取景   打开缩放高于全图取景；存活 iframe 少于总卡数
     懒加载 38% 时视野内的卡 2 秒内加载完；缩到 3% 等 2 秒不新增 iframe；
            回 38% 视野内的卡 2 秒内加载完；100% 挨个平移经过全部卡片都加载；
            双击未加载的卡立即加载
     减负   30 档连续 Ctrl+滚轮期间 #viewport 背景样式变化不超过 2 次；
            停稳后的缩放与 transform 和逐档计算的理论值一致
     规则   Ctrl/⌘+滚轮 = 以光标为中心缩放；Ctrl/⌘+左键拖动 = 平移（空白处）；
            普通滚轮在空白处什么都不做；普通左键拖动空白处不平移；
            滚轮落在缩放按钮上：普通滚轮什么都不做、Ctrl/⌘+滚轮照样缩放画布（不留给浏览器整页缩放）
     节奏   真机鼠标节奏（一帧内多条移动）：空白处与卡片上的主路径、
            卡片上的兜底路径（焦点在 iframe、父页面不知道 Ctrl 按着），
            稳态平移量与鼠标位移误差 ≤2px，逐帧曲线不折返（无闪烁） */
"use strict";
const path = require("path");
const fs = require("fs");
const { createStaticServer, listenSafePort } = require("./serve.js");
const { chromium } = require("playwright");

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok });
  console.log((ok ? "通过 " : "失败 ") + name + (detail !== undefined ? "  （" + detail + "）" : ""));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function zoomText(page) {
  return parseFloat(await page.evaluate(() => document.getElementById("zoomLabel").textContent));
}
/* 用 Ctrl+滚轮把缩放调到目标值（±4% 内算到；新规则：滚轮缩放必须带 Ctrl） */
async function zoomTo(page, cdp, target) {
  for (let g = 0; g < 14; g += 1) {
    const cur = await zoomText(page);
    if (Math.abs(cur - target) <= target * 0.04) return;
    const up = cur < target;
    const steps = Math.min(12, Math.max(1, Math.round(Math.abs(Math.log(target / cur)) / Math.abs(Math.log(up ? 1.05 : 0.95)))));
    const c = await viewCenter(page);
    for (let i = 0; i < steps; i += 1) {
      await wheelAt(cdp, c.cx, c.cy, up ? -100 : 100, 2);
      await page.waitForTimeout(24);
    }
    await page.waitForTimeout(200);
  }
}
/* 视口中心（屏幕坐标） */
async function viewCenter(page) {
  return page.evaluate(() => {
    const r = document.getElementById("viewport").getBoundingClientRect();
    return { cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
  });
}
/* CDP 滚轮（modifiers: 2 = Ctrl） */
async function wheelAt(cdp, x, y, dy, mods) {
  await cdp.send("Input.dispatchMouseEvent", { type: "mouseWheel", x, y, deltaX: 0, deltaY: dy, modifiers: mods || 0 });
}
/* CDP Ctrl 键按下 / 松开 */
async function ctrlKey(cdp, down) {
  await cdp.send("Input.dispatchKeyEvent", {
    type: down ? "rawKeyDown" : "keyUp",
    key: "Control", code: "ControlLeft", windowsVirtualKeyCode: 17, nativeVirtualKeyCode: 17, modifiers: down ? 2 : 0,
  });
}
/* CDP 拖动。mode：
   paced   逐条发出、每条间隔 paceMs（默认 3ms，模拟真机鼠标一帧多条的节奏）
   burst   全部一次发出（极端并发）
   slow    逐条 await 完成（Playwright 默认节奏，steps 拍）
   返回按下时刻的页面时钟（performance.now()），供切逐帧曲线 */
async function cdpDrag(page, cdp, x0, y0, x1, y1, opts) {
  const o = opts || {};
  const mods = o.mods || 0;
  const steps = o.steps || 12;
  await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: x0, y: y0, button: "left", clickCount: 1, buttons: 1, modifiers: mods });
  const t0 = await page.evaluate(() => performance.now());
  const modsAt = (i) => (o.modsAfter !== undefined && i > o.midAt ? o.modsAfter : mods);
  const send = (i) => cdp.send("Input.dispatchMouseEvent", {
    type: "mouseMoved", x: x0 + ((x1 - x0) * i) / steps, y: y0 + ((y1 - y0) * i) / steps,
    button: "left", buttons: 1, modifiers: modsAt(i),
  });
  if (o.mode === "burst") {
    await Promise.all(Array.from({ length: steps }, (_, k) => send(k + 1)));
  } else if (o.mode === "paced") {
    for (let i = 1; i <= steps; i += 1) {
      if (o.midAt && i === o.midAt + 1 && o.mid) await o.mid();
      send(i).catch(() => {});
      await sleep(o.paceMs || 3);
    }
  } else {
    for (let i = 1; i <= steps; i += 1) {
      if (o.midAt && i === o.midAt + 1 && o.mid) await o.mid();
      await send(i);
    }
  }
  await page.waitForTimeout(o.releaseDelay === undefined ? 120 : o.releaseDelay);
  await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: x1, y: y1, button: "left", clickCount: 1, modifiers: modsAt(steps + 1) });
  await page.waitForTimeout(o.afterMs === undefined ? 350 : o.afterMs);
  return t0;
}
/* 视口中心到目标点的位移，用 Ctrl+拖拽平移过去 */
async function panBy(page, cdp, dx, dy) {
  if (Math.abs(dx) < 2 && Math.abs(dy) < 2) return;
  const c = await viewCenter(page);
  await cdpDrag(page, cdp, c.cx, c.cy, c.cx + dx, c.cy + dy, { mods: 2, steps: 8, releaseDelay: 120, afterMs: 120 });
}
/* 等一个条件成立（轮询 intervalMs，最多 capMs） */
async function waitFor(page, fn, capMs, intervalMs) {
  const t0 = Date.now();
  for (;;) {
    if (await fn(page)) return true;
    if (Date.now() - t0 > capMs) return false;
    await page.waitForTimeout(intervalMs || 100);
  }
}
/* 逐帧曲线采样器：rAF 每帧记 [时间, 状态 panX, 已应用 translate.x] */
async function installSampler(page) {
  await page.evaluate(() => {
    if (window.__curve) return;
    const E = window.画布引擎;
    const parseA = () => {
      const m = /translate\((-?[\d.e+]+)px,\s*(-?[\d.e+]+)px\)/.exec(E.dom.world.style.transform || "");
      return m ? +m[1] : NaN;
    };
    window.__curve = [];
    (function tick() {
      window.__curve.push([performance.now(), E.view.panX, parseA()]);
      requestAnimationFrame(tick);
    })();
  });
}
/* 切出 t0 之后的曲线：稳态平移、误差、折返次数 */
async function readCurve(page, t0, D, P0) {
  const rows = await page.evaluate((t) => window.__curve.filter((r) => r[0] >= t - 5), t0);
  const A = rows.map((r) => r[2]).filter((v) => !Number.isNaN(v));
  const pan1 = await page.evaluate(() => window.画布引擎.view.panX);
  let reversals = 0, dir = 0;
  for (let i = 1; i < A.length; i += 1) {
    const s = Math.sign(A[i] - A[i - 1]);
    if (Math.abs(A[i] - A[i - 1]) > 1) { if (dir && s !== dir) reversals += 1; if (s) dir = s; }
  }
  return { steady: pan1 - P0, err: pan1 - P0 - D, reversals, frames: A.length, rows };
}
/* 挑一张已加载、按压点在视口内的原型卡（带桥的页面 iframe pointer-events=auto） */
async function pickCard(page) {
  return page.evaluate(() => {
    let best = null;
    for (const el of document.querySelectorAll('#world .canvas-el[id^="page-"]')) {
      if (el.dataset.annot || el._lazy !== "ready") continue;
      const f = el.querySelector("iframe");
      if (!f || getComputedStyle(f).pointerEvents !== "auto") continue;
      const r = f.getBoundingClientRect();
      const px = r.left + r.width * 0.35, py = r.top + r.height * 0.4;
      if (px < 60 || py < 60 || px > innerWidth - 200 || py > innerHeight - 60) continue;
      if (!best) best = { id: el.id, px: Math.round(px), py: Math.round(py) };
    }
    return best;
  });
}
/* 拖动的起点：视口里不被卡片 / 控件盖住的点当中（真实命中，同 blankPointOf），朝 (dx, dy) 这个方向余量最大的一个 */
async function blankStart(page, dx, dy) {
  return page.evaluate(({ dx, dy }) => {
    const vp = document.getElementById("viewport").getBoundingClientRect();
    const hit = (x, y) => { const el = document.elementFromPoint(x, y); return !!el && !!el.closest(".canvas-el, .zoom-controls, .export-launcher, .export-menu, .export-toast, .coord-indicator, .kbd-hint, .top-right-cluster, .note-panel, .dir-launcher, .dir-panel, .dir-backdrop"); };
    let best = null;
    for (let y = vp.top + 30; y < vp.bottom - 30; y += 60) {
      for (let x = vp.left + 30; x < vp.right - 30; x += 60) {
        if (hit(x, y)) continue;
        const roomX = Math.abs(dx) < 1 ? 1e9 : (dx > 0 ? vp.right - 20 - x : x - vp.left - 20);
        const roomY = Math.abs(dy) < 1 ? 1e9 : (dy > 0 ? vp.bottom - 20 - y : y - vp.top - 20);
        const k = Math.min(roomX / Math.max(Math.abs(dx), 1), roomY / Math.max(Math.abs(dy), 1));
        if (!best || k > best.k) best = { x, y, k };
      }
    }
    return best || { x: vp.left + 20, y: vp.top + 20, k: 0 };
  }, { dx, dy });
}
/* 视口里没有能按压的卡时（取景中心落在画布空白处的项目会这样）：挑一张够大的原型卡
   （之后要在它上面连着按三次，按压点挪 240px、80px 之后还得在卡里），按住 Ctrl（真实按键）
   用左键把它拖到视口中间，等它加载完、iframe 能接收鼠标后再挑。一次拖不到就分几次，
   每次都从不压着卡片 / 控件的点下手。挑够大的卡：之后要在它上面连着按三次，按压点挪 240px 之后还得在卡里 */
async function bringCard(page, cdp) {
  const id = await page.evaluate(() => {
    const z = window.画布引擎.view.zoom;
    const els = Array.from(document.querySelectorAll('#world .canvas-el[id^="page-"]')).filter((el) => !el.dataset.annot);
    return (els.find((el) => el.offsetWidth * z >= 720 && (el.offsetHeight - 40) * z >= 300) || els[0] || { id: null }).id;
  });
  if (!id) return null;
  await ctrlKey(cdp, true);
  try {
    for (let round = 0; round < 16; round += 1) {
      const d = await page.evaluate((id) => {
        const z = window.画布引擎.view.zoom;
        const r = document.getElementById(id).getBoundingClientRect();
        const vp = document.getElementById("viewport").getBoundingClientRect();
        return { dx: vp.left + vp.width / 2 - (r.left + r.width / 2), dy: vp.top + vp.height / 2 - (r.top + (r.height - 40 * z) / 2) };
      }, id);
      if (Math.abs(d.dx) <= 1 && Math.abs(d.dy) <= 1) break;
      const s = await blankStart(page, d.dx, d.dy);
      const k = Math.min(1, 700 / Math.max(Math.abs(d.dx), Math.abs(d.dy)), s.k);
      if (k <= 0.05) break;
      await cdpDrag(page, cdp, s.x, s.y, Math.round(s.x + d.dx * k), Math.round(s.y + d.dy * k), { mods: 2, steps: 12, releaseDelay: 60, afterMs: 120 });
    }
  } finally {
    await ctrlKey(cdp, false);
  }
  const ready = await waitFor(page, (p) => p.evaluate((id) => {
    const el = document.getElementById(id);
    const f = el && el.querySelector("iframe");
    return !!f && el._lazy === "ready" && getComputedStyle(f).pointerEvents === "auto";
  }, id), 15000, 100);
  return ready ? pickCard(page) : null;
}

(async () => {
  const argv = process.argv.slice(2);
  const root = path.resolve(argv.find((a) => !a.startsWith("--")) || ".");
  if (!fs.existsSync(path.join(root, "index.html"))) {
    console.error("项目目录里没有 index.html：" + root);
    process.exit(1);
  }
  const launchOpts = { headless: true };
  if (argv.includes("--gpu")) {
    launchOpts.channel = "chromium";
    launchOpts.args = ["--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=d3d11"];
  }
  const server = createStaticServer(root);
  let port = await listenSafePort(server);
  const browser = await chromium.launch(launchOpts);
  const pageErrors = [];
  try {
    const context = await browser.newContext({ viewport: { width: 1600, height: 900 } });
    const page = await context.newPage();
    page.on("pageerror", (e) => pageErrors.push(String(e)));

    /* ===== 打开 ===== */
    try {
      await page.goto("http://127.0.0.1:" + port + "/index.html", { waitUntil: "domcontentloaded" });
    } catch (err) {
      /* listenSafePort 已避开 Chromium 的禁用端口；这里再兜一次底：万一主文档导航仍因
         ERR_UNSAFE_PORT 失败，换端口重开一次 */
      if (String(err).indexOf("ERR_UNSAFE_PORT") < 0) throw err;
      if (typeof server.closeAllConnections === "function") server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      port = await listenSafePort(server);
      await page.goto("http://127.0.0.1:" + port + "/index.html", { waitUntil: "domcontentloaded" });
    }
    const opened = await waitFor(page, (p) => p.evaluate(() => document.querySelectorAll('#world .canvas-el[id^="page-"]').length > 0), 20000);
    check("打开后画布有卡片", opened);
    await page.waitForTimeout(400);
    const total = await page.evaluate(() => document.querySelectorAll('#world .canvas-el[id^="page-"]').length);
    const cdp = await context.newCDPSession(page);

    /* 取景：打开的缩放要高于「框住全图」的缩放（前者框前 5 个流程框） */
    const zooms = await page.evaluate(() => {
      const cur = parseFloat(document.getElementById("zoomLabel").textContent);
      const r = document.getElementById("viewport").getBoundingClientRect();
      const els = Array.from(document.querySelectorAll("#world .canvas-el"));
      const minX = Math.min(...els.map((e) => parseFloat(e.style.left)));
      const minY = Math.min(...els.map((e) => parseFloat(e.style.top)));
      const maxX = Math.max(...els.map((e) => parseFloat(e.style.left) + e.offsetWidth));
      const maxY = Math.max(...els.map((e) => parseFloat(e.style.top) + e.offsetHeight));
      const availW = Math.max(320, r.width - 140 - 40);
      const availH = Math.max(240, r.height - 80 - 40);
      const full = Math.max(0.03, Math.min(availW / (maxX - minX), availH / (maxY - minY)));
      return { cur, full };
    });
    check("打开缩放高于全图取景", zooms.cur > zooms.full, "打开 " + zooms.cur + "% vs 全图 " + (zooms.full * 100).toFixed(1) + "%");

    /* ===== 打开状态：缩放抬到懒加载门槛，第一屏就是加载好的真实页面 ===== */
    check("打开缩放不低于加载门槛 8%", zooms.cur >= 8 - 1e-9, "打开 " + zooms.cur + "%");
    const vr0 = await page.evaluate(() => {
      const r = document.getElementById("viewport").getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    });
    const openLoaded = await waitFor(page, (p) => p.evaluate((vr) => {
      const els = Array.from(document.querySelectorAll('#world .canvas-el[id^="page-"]'));
      return els.every((el) => {
        const r = el.getBoundingClientRect();
        const inView = r.right > vr.left && r.left < vr.right && r.bottom > vr.top && r.top < vr.bottom;
        return !inView || el._lazy === "ready";
      });
    }, vr0), 15000, 150);
    check("打开后视口内的卡都已加载", openLoaded);
    const alive0 = await page.evaluate(() => document.querySelectorAll('#world .canvas-el[id^="page-"] iframe').length);
    check("打开后存活 iframe 在 1～总数之间", alive0 > 0 && alive0 <= total, "存活 " + alive0 + " / " + total);

    /* ===== 38%：视野内的卡 2 秒内加载完 ===== */
    await zoomTo(page, cdp, 38);
    const vpRect = await page.evaluate(() => {
      const r = document.getElementById("viewport").getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    });
    const viewLoaded = await waitFor(page, (p) => p.evaluate((vr) => {
      const els = Array.from(document.querySelectorAll('#world .canvas-el[id^="page-"]'));
      return els.every((el) => {
        const r = el.getBoundingClientRect();
        const inView = r.right > vr.left && r.left < vr.right && r.bottom > vr.top && r.top < vr.bottom;
        return !inView || el._lazy === "ready";
      });
    }, vpRect), 2500, 100);
    check("38% 时视野内的卡 2 秒内加载完", viewLoaded);

    /* ===== 缩到 3% 等 2 秒：不再新增 iframe（降到 3% 停稳后再计数）；低缩放提示出现 ===== */
    await zoomTo(page, cdp, 3);
    await page.waitForTimeout(300);
    const alive1 = await page.evaluate(() => document.querySelectorAll('#world .canvas-el[id^="page-"] iframe').length);
    const hintAt3 = await page.evaluate(() => {
      const el = document.querySelector('.kbd-hint .diag-info.is-zoom-hint');
      return !!el && !el.hidden;
    });
    check("3% 时显示「页面不加载」提示", hintAt3);
    await page.waitForTimeout(2000);
    const alive2 = await page.evaluate(() => document.querySelectorAll('#world .canvas-el[id^="page-"] iframe').length);
    check("3% 等 2 秒没有新增 iframe", alive2 <= alive1, "停稳时 " + alive1 + " → 2 秒后 " + alive2);

    /* ===== 回 38%：视野内的卡 2 秒内加载完；低缩放提示消失 ===== */
    await zoomTo(page, cdp, 38);
    await page.waitForTimeout(300);
    const viewLoaded2 = await waitFor(page, (p) => p.evaluate((vr) => {
      const els = Array.from(document.querySelectorAll('#world .canvas-el[id^="page-"]'));
      return els.every((el) => {
        const r = el.getBoundingClientRect();
        const inView = r.right > vr.left && r.left < vr.right && r.bottom > vr.top && r.top < vr.bottom;
        return !inView || el._lazy === "ready";
      });
    }, vpRect), 2500, 100);
    check("回 38% 后视野内的卡 2 秒内加载完", viewLoaded2);
    const hintAt38 = await page.evaluate(() => {
      const el = document.querySelector('.kbd-hint .diag-info.is-zoom-hint');
      return !!el && !!el.hidden;
    });
    check("38% 时「页面不加载」提示消失", hintAt38);

    /* ===== 缩放平移减负：30 档连续 Ctrl+滚轮，背景样式变化 ≤ 2 次，最终值与逐档理论一致 =====
       注意：引擎内部 zoom 是小数（0.38 = 38%）；CSSOM 会把 transform 序列化成
       「translate(1px, 2px)」（逗号后带空格），正则要容空格 */
    const m0 = await page.evaluate(() => {
      const t = document.getElementById("world").style.transform || "";
      const m = t.match(/translate\((-?[\d.]+)px,\s*(-?[\d.]+)px\)\s*scale\((-?[\d.]+)\)/);
      return { zoom: m ? parseFloat(m[3]) : parseFloat(document.getElementById("zoomLabel").textContent) / 100, transform: t };
    });
    const tally = await page.evaluate(() => {
      window.__bgTally = { style: 0, class: 0 };
      const el = document.getElementById("viewport");
      window.__bgObs = new MutationObserver((list) => {
        for (const m of list) {
          if (m.attributeName === "style") window.__bgTally.style += 1;
          if (m.attributeName === "class") window.__bgTally.class += 1;
        }
      });
      window.__bgObs.observe(el, { attributes: true, attributeOldValue: true });
      const r = el.getBoundingClientRect();
      return { cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
    });
    await page.mouse.move(tally.cx, tally.cy);
    for (let i = 0; i < 30; i += 1) {
      await wheelAt(cdp, tally.cx, tally.cy, -100, 2);
      await page.waitForTimeout(20);
    }
    await page.waitForTimeout(400);          /* 停稳 */
    const m1 = await page.evaluate(() => {
      window.__bgObs.disconnect();
      return { tally: window.__bgTally, zoom: parseFloat(document.getElementById("zoomLabel").textContent) / 100, transform: document.getElementById("world").style.transform };
    });
    check("连续 Ctrl+滚轮期间背景样式变化 ≤ 2 次", m1.tally.style <= 2, "style 变化 " + m1.tally.style + " 次（class " + m1.tally.class + " 次）");
    const parseTr = (s) => {
      const m = s.match(/translate\((-?[\d.]+)px,\s*(-?[\d.]+)px\)\s*scale\((-?[\d.]+)\)/);
      return m ? [parseFloat(m[1]), parseFloat(m[2]), parseFloat(m[3])] : [];
    };
    /* 理论值：从起点逐档 ×1.05（放大方向，内部小数），锚点固定在视口中心 */
    const th = await page.evaluate(({ start, center }) => {
      const r = document.getElementById("viewport").getBoundingClientRect();
      let z = start.zoom;
      const mx = center.cx - r.left, my = center.cy - r.top;
      const tr = start.transform.match(/translate\((-?[\d.]+)px,\s*(-?[\d.]+)px\)\s*scale\((-?[\d.]+)\)/);
      let px = tr ? parseFloat(tr[1]) : 0;
      let py = tr ? parseFloat(tr[2]) : 0;
      for (let i = 0; i < 30; i += 1) {
        const wx = (mx - px) / z, wy = (my - py) / z;
        z = Math.min(8, Math.max(0.03, z * 1.05));
        px = mx - wx * z;
        py = my - wy * z;
      }
      return { zoom: z, transform: "translate(" + px + "px," + py + "px) scale(" + z + ")" };
    }, { start: m0, center: { cx: tally.cx, cy: tally.cy } });
    check("停稳后的缩放与逐档理论一致", Math.abs(parseTr(m1.transform)[2] - th.zoom) < 2e-5, "实际 " + (parseTr(m1.transform)[2] * 100).toFixed(2) + "% vs 理论 " + (th.zoom * 100).toFixed(2) + "%");
    const a = parseTr(m1.transform);
    const b = parseTr(th.transform);
    const close = a.length === 3 && b.length === 3 && a.every((v, i) => Math.abs(v - b[i]) < Math.max(0.5, Math.abs(b[i]) * 1e-4));
    check("最终 transform 与逐档理论一致", close, "实际 [" + a.map((v) => v.toFixed(1)).join(", ") + "] 理论 [" + b.map((v) => v.toFixed(1)).join(", ") + "]");

    /* ===== 新规则基础：普通滚轮 / 普通左键在空白处什么都不做 ===== */
    await zoomTo(page, cdp, 60);
    await page.waitForTimeout(300);
    const bp = await blankPointOf(page);
    const n0 = await page.evaluate(() => ({ x: window.画布引擎.view.panX, y: window.画布引擎.view.panY, z: window.画布引擎.view.zoom }));
    await wheelAt(cdp, bp.x, bp.y, 120, 0);
    await wheelAt(cdp, bp.x, bp.y, -120, 0);
    await page.waitForTimeout(250);
    const n1 = await page.evaluate(() => ({ x: window.画布引擎.view.panX, y: window.画布引擎.view.panY, z: window.画布引擎.view.zoom }));
    check("普通滚轮在空白处什么都不做", n1.x === n0.x && n1.y === n0.y && n1.z === n0.z,
      "Δpan=(" + (n1.x - n0.x).toFixed(2) + "," + (n1.y - n0.y).toFixed(2) + ") Δzoom=" + (n1.z - n0.z).toFixed(6));
    await cdpDrag(page, cdp, bp.x, bp.y, bp.x + 150, bp.y + 90, { mods: 0, steps: 10 });
    const n2 = await page.evaluate(() => ({ x: window.画布引擎.view.panX, y: window.画布引擎.view.panY }));
    check("普通左键拖动空白处不平移", n2.x === n0.x && n2.y === n0.y,
      "Δpan=(" + (n2.x - n0.x).toFixed(2) + "," + (n2.y - n0.y).toFixed(2) + ")");

    /* ===== 滚轮落在界面控件上（右下角缩放按钮，是 viewport 的兄弟节点）：
       普通滚轮什么都不做；Ctrl+滚轮照样缩放画布，不留给浏览器做整页缩放 ===== */
    const uc = await page.evaluate(() => { const r = document.querySelector(".zoom-controls").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    const readView = () => page.evaluate(() => ({ x: window.画布引擎.view.panX, y: window.画布引擎.view.panY, z: window.画布引擎.view.zoom }));
    const u0 = await readView();
    await wheelAt(cdp, uc.x, uc.y, 120, 0);
    await page.waitForTimeout(250);
    const u1 = await readView();
    check("普通滚轮落在缩放按钮上：什么都不做", u1.x === u0.x && u1.y === u0.y && u1.z === u0.z,
      "Δzoom=" + (u1.z - u0.z).toFixed(6) + " Δpan=(" + (u1.x - u0.x).toFixed(2) + "," + (u1.y - u0.y).toFixed(2) + ")");
    await wheelAt(cdp, uc.x, uc.y, -100, 2);
    await page.waitForTimeout(250);
    const u2 = await readView();
    check("Ctrl+滚轮落在缩放按钮上：画布照样缩放（约 ×1.05）", Math.abs(u2.z / u1.z - 1.05) < 1e-6, (u2.z / u1.z).toFixed(8));

    /* ===== 真机节奏回归：一帧内多条移动，稳态误差 ≤2px、逐帧曲线不折返 =====
       旧实现这里会闪烁（实测误差 +516px、折返 7 次）；新实现四条路径都应精确 */
    await installSampler(page);
    const st = await page.evaluate(() => ({ x: window.画布引擎.view.panX, y: window.画布引擎.view.panY }));

    /* 空白 · 主路径（父页面知道 Ctrl 按着）· 3ms 逐条 */
    await ctrlKey(cdp, true);
    let t0 = await cdpDrag(page, cdp, bp.x, bp.y, bp.x + 120, bp.y + 40, { mods: 2, mode: "paced", paceMs: 3, steps: 40, releaseDelay: 400 });
    let rc = await readCurve(page, t0, 120, st.x);
    check("节奏回归：空白主路径 3ms 逐条（误差 ≤2、不折返）", Math.abs(rc.err) <= 2 && rc.reversals === 0,
      "误差 " + rc.err.toFixed(2) + "px，折返 " + rc.reversals + "，" + rc.frames + " 帧");

    /* 空白 · 主路径 · 极端并发（一帧内全部发出） */
    let st2 = await page.evaluate(() => ({ x: window.画布引擎.view.panX }));
    t0 = await cdpDrag(page, cdp, bp.x, bp.y, bp.x + 120, bp.y + 40, { mods: 2, mode: "burst", steps: 40, releaseDelay: 400 });
    rc = await readCurve(page, t0, 120, st2.x);
    check("节奏回归：空白主路径极端并发（误差 ≤2、不折返）", Math.abs(rc.err) <= 2 && rc.reversals === 0,
      "误差 " + rc.err.toFixed(2) + "px，折返 " + rc.reversals + "，" + rc.frames + " 帧");
    await ctrlKey(cdp, false);

    /* 卡片 · 主路径（Ctrl 按下落在父页面，iframe pointer-events 被 CSS 压成 none） */
    await page.evaluate(() => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); });
    let card = await pickCard(page);
    if (!card) card = await bringCard(page, cdp);
    check("找到带桥、按压点在视口内的原型卡", !!card, card && card.id);
    await ctrlKey(cdp, true);
    if (card) {
      const iframePE = await page.evaluate((id) => getComputedStyle(document.getElementById(id).querySelector("iframe")).pointerEvents, card.id);
      check("按住 Ctrl 时卡片 iframe pointer-events=none（修法 B）", iframePE === "none", iframePE);
      let p0 = await page.evaluate(() => window.画布引擎.view.panX);
      t0 = await cdpDrag(page, cdp, card.px, card.py, card.px + 120, card.py + 40, { mods: 2, mode: "paced", paceMs: 3, steps: 40, releaseDelay: 400 });
      rc = await readCurve(page, t0, 120, p0);
      check("节奏回归：卡片主路径 3ms 逐条（误差 ≤2、不折返）", Math.abs(rc.err) <= 2 && rc.reversals === 0,
        "误差 " + rc.err.toFixed(2) + "px，折返 " + rc.reversals + "，" + rc.frames + " 帧");

      /* 拖动中松开 Ctrl：这次拖动照常完成（15 条之后的事件不再带修饰键） */
      p0 = await page.evaluate(() => window.画布引擎.view.panX);
      t0 = await cdpDrag(page, cdp, card.px, card.py, card.px + 120, card.py + 40, {
        mods: 2, mode: "paced", paceMs: 3, steps: 40, releaseDelay: 400,
        midAt: 15, mid: () => ctrlKey(cdp, false), modsAfter: 0,
      });
      rc = await readCurve(page, t0, 120, p0);
      check("拖动中途松开 Ctrl：拖动照常完成（误差 ≤2、不折返）", Math.abs(rc.err) <= 2 && rc.reversals === 0,
        "误差 " + rc.err.toFixed(2) + "px，折返 " + rc.reversals);
      const chordOff = await page.evaluate(() => !document.getElementById("world").classList.contains("is-chord-pan"));
      const pe = await page.evaluate((id) => getComputedStyle(document.getElementById(id).querySelector("iframe")).pointerEvents, card.id);
      check("松开 Ctrl 后状态恢复（类移除、iframe 回 auto）", chordOff && pe === "auto", "chord=" + !chordOff + " pe=" + pe);
    }
    await ctrlKey(cdp, false);
    await page.evaluate(() => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); });

    /* 卡片 · 兜底路径（焦点在 iframe 里按 Ctrl，父页面收不到 keydown；
       按下带 ctrlKey 落在页面里 → 走转发，屏幕位移协议应同样精确无闪烁） */
    const card2 = card || await pickCard(page);
    if (card2) {
      const fh = await page.$('#' + card2.id + ' iframe');
      const frame = fh ? await fh.contentFrame() : null;
      check("卡片 iframe 取到 Frame（兜底路径）", !!frame);
      await page.evaluate((id) => { const f = document.getElementById(id).querySelector("iframe"); if (f) f.focus(); }, card2.id);
      await page.evaluate(() => {
        window.__ctrlKeys = 0;
        window.addEventListener("keydown", (e) => { if (e.isTrusted && (e.key === "Control")) window.__ctrlKeys += 1; }, true);
      });
      await ctrlKey(cdp, true);
      const kdSeen = await page.evaluate(() => window.__ctrlKeys);
      check("焦点在 iframe 里按 Ctrl：父页面收不到 keydown", kdSeen === 0, "父页面计数 " + kdSeen);
      await installMsgCounter(page);
      const p0 = await page.evaluate(() => window.画布引擎.view.panX);
      t0 = await cdpDrag(page, cdp, card2.px, card2.py, card2.px + 120, card2.py + 40, { mods: 2, mode: "paced", paceMs: 3, steps: 40, releaseDelay: 400 });
      const fwdMsgs = await readMsgCounter(page, "canvas-pointermove");
      rc = await readCurve(page, t0, 120, p0);
      check("节奏回归：卡片兜底路径 3ms 逐条（误差 ≤2、不折返、走转发）",
        Math.abs(rc.err) <= 2 && rc.reversals === 0 && fwdMsgs > 10,
        "误差 " + rc.err.toFixed(2) + "px，折返 " + rc.reversals + "，转发 move " + fwdMsgs + " 条");
      await ctrlKey(cdp, false);
    }

    /* ===== 100% 挨个平移经过全部卡片 ===== */
    await zoomTo(page, cdp, 100);
    await page.waitForTimeout(300);
    const order = await page.evaluate(() => {
      const els = Array.from(document.querySelectorAll('#world .canvas-el[id^="page-"]'));
      return els.map((el) => ({
        id: el.id,
        x: parseFloat(el.style.left) + el.offsetWidth / 2,
        y: parseFloat(el.style.top) + (el.offsetHeight - 40) / 2,
        w: el.offsetWidth,
        h: el.offsetHeight,
      })).sort((p, q) => p.y - q.y || p.x - q.x);
    });
    let sweepBad = 0;
    for (const c of order) {
      /* 把这张卡挪到视口中心：先算它在当前 transform 下的屏幕位置 */
      const pos = await page.evaluate((id) => {
        const el = document.getElementById(id);
        const r = el.getBoundingClientRect();
        const vp = document.getElementById("viewport").getBoundingClientRect();
        return { mx: r.left + r.width / 2, my: r.top + r.height / 2, cx: vp.left + vp.width / 2, cy: vp.top + vp.height / 2 };
      }, c.id);
      await panBy(page, cdp, Math.round(pos.cx - pos.mx), Math.round(pos.cy - pos.my));
      await page.waitForTimeout(60);
      const ok = await page.evaluate((id) => {
        const el = document.getElementById(id);
        return !!el && el._lazy !== "ph";
      }, c.id);
      if (!ok) sweepBad += 1;
    }
    check("100% 平移经过全部卡片时都会加载", sweepBad === 0, "经过时没加载的 " + sweepBad + " / " + order.length + " 张");

    /* ===== 双击未加载的卡立即加载 ===== */
    const phCard = await page.evaluate(() => {
      const el = Array.from(document.querySelectorAll('#world .canvas-el[id^="page-"]')).find((e) => e._lazy === "ph");
      return el ? el.id : null;
    });
    if (phCard) {
      await page.evaluate((id) => {
        document.getElementById(id).dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
      }, phCard);
      const got = await waitFor(page, (p) => p.evaluate((id) => {
        const el = document.getElementById(id);
        return !!el && el._lazy !== "ph";
      }, phCard), 1200, 60);
      check("双击未加载的卡立即加载", got, phCard);
    } else {
      check("双击未加载的卡立即加载", true, "（全部卡都已加载，跳过）");
    }

    check("页面没有未捕获错误", pageErrors.length === 0, pageErrors.length ? pageErrors[0].slice(0, 120) : "");
    await context.close();
  } finally {
    await browser.close().catch(() => {});
    server.close();
  }
  const bad = results.filter((r) => !r.ok).length;
  console.log(bad ? "有 " + bad + " 条断言失败" : "全部 " + results.length + " 条断言通过");
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

/* 视口里不被卡片 / 界面控件盖住的屏幕点（普通滚轮、Ctrl 拖拽从这里下手）。
   用真实命中（elementFromPoint）判断：鼠标落在卡片（含虚线框、箭头、编号）或控件上才算被盖住。
   不能按外接矩形算——目录抽屉的遮罩铺满视口但不接鼠标，虚线框、箭头、快捷键提示也是 pointer-events:none，
   按矩形算会把它们当成障碍，一个空白点都挑不出来（只会悄悄退到右下角的备用点） */
async function blankPointOf(page) {
  return page.evaluate(() => {
    const vp = document.getElementById("viewport").getBoundingClientRect();
    const hit = (x, y) => { const el = document.elementFromPoint(x, y); return !!el && !!el.closest(".canvas-el, .zoom-controls, .export-launcher, .export-menu, .export-toast, .coord-indicator, .kbd-hint, .top-right-cluster, .note-panel, .dir-launcher, .dir-panel, .dir-backdrop"); };
    for (let y = vp.top + 20; y < vp.bottom - 20; y += 40) {
      for (let x = vp.left + 30; x < vp.right - 30; x += 40) {
        if (!hit(x, y)) return { x: Math.round(x), y: Math.round(y) };
      }
    }
    return { x: Math.round(vp.left + vp.width - 20), y: Math.round(vp.bottom - 20) };
  });
}
/* 转发消息计数器：数「canvas-<type>」消息条数（兜底路径断言用） */
async function installMsgCounter(page) {
  await page.evaluate(() => {
    window.__msgCount = {};
    window.addEventListener("message", (e) => {
      const d = e.data;
      if (d && typeof d.type === "string" && d.type.indexOf("canvas-") === 0) {
        window.__msgCount[d.type] = (window.__msgCount[d.type] || 0) + 1;
      }
    });
  });
}
async function readMsgCounter(page, type) {
  await page.waitForTimeout(100);
  return page.evaluate((t) => (window.__msgCount && window.__msgCount[t]) || 0, type);
}
