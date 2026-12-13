/* 画布桥（卡片页面交互）自动化测试：新操作规则下的卡片交互全回归。
   用法：node scripts/test-bridge.js <项目根> [--file] [--nobridge] [--scroll] [--touch] [--mobile]
     --file     用 file:/// 打开画布（默认用 scripts/serve.js 起本地服务走 http）
     --nobridge 跑「没带画布桥」场景：用请求拦截让 画布桥.js 加载失败（请求网址里中文是
                百分号编码的，先解码再匹配，拦不到的话桥会照常加载、场景假通过）；并断言
                等了一段时间后确实没有任何 canvas-* 消息、iframe 里没有桥注入的样式。
                iframe 保持 pointer-events:none，Ctrl+滚轮缩放、Ctrl+拖动平移、原生双击
                放大照常（不跑 hover / 转发那套）
     --scroll   跑「滚动区」场景：普通滚轮落在滚动区上内容自己滚、画布不动；滚到头、滚动区外、
                空白处普通滚轮什么都不做；Ctrl+滚轮在任何位置都缩放。项目里有「示例页A」（模板的
                演示页，列表标了 data-scroll）就用它的列表，没有（真实项目）就换一张页面里有
                能上下滚的滚动区的原型卡
     --touch    跑「触屏」场景（context 开 hasTouch，CDP 合成触摸，每根手指带固定 id）：空白处 / 卡片上
                单指平移，空白处 / 卡内 / 跨文档双指捏合，捏合中抬起一根另一根接着平移，双指同向平移，
                滚动区原生滚动，双击轻点放大（第一次双击的取景、消息语义同主场景），浏览器不自己缩放
     --mobile   配合 --touch：isMobile + 390×844 小屏，只跑核心几条
   不带场景开关时跑主场景。断言全部通过退出码 0，任何一条失败退出码 1。覆盖（主场景）：
     hover     卡片 iframe 里 :hover 生效、iframe 的 pointer-events 是 auto；标注卡仍是 none
     缩放      Ctrl+滚轮在空白处 / 卡片非滚动区 / 滚动区上都缩放（以鼠标为中心），滚动区内容不动；
               AltGr（Ctrl+Alt）滚轮不缩放
     平移      Ctrl+拖动卡片：主路径（父页面知道 Ctrl）与兜底路径（焦点在 iframe 里）都
               pan ≈ 位移（±2px）；拖动中松开 Ctrl 拖动照常完成；拖出卡片再松开也正确
     规则      普通左键在卡片里 0 平移 0 选中 0 转发；普通滚轮在滚动区上滚内容 / 到头、
               非滚动区、空白处什么都不做；空白双击不变；滚动区的条目自带 overflow:hidden
               盒子（带省略号的文字这类）时滚轮照样滚内容（夹具，见 injectClippedList）
     笔记/双击 笔记区新语义：页面里没有选中时，第一次双击 = 页面选中整页（先发一条
               canvas-notes-select { key:'@page', root:true }，再发一条 canvas-dblclick），
               画布把「卡 + 右侧笔记面板（宽 400，紧贴无间距）」整体取景居中——
               fit = min((视口宽−120)/(卡宽+400), (视口高−120)/卡高)，水平居中的是这一整块，
               卡片中心在视口中心左侧 400×zoom/2，垂直仍按卡高居中；已有选中时再双击 = 页面
               进到鼠标下的下一层，只发一条 canvas-notes-select（root:false），不发
               canvas-dblclick、不再放大。选中会被取消（空白处按下 / 按到别的卡 / Ctrl+拖动
               平移 / Ctrl+滚轮缩放 / 双指捏合；触屏单指在空白处按下也算），取消后双击又算
               「第一次」——凡是测「第一次双击」的断言都先用真实输入在空白处按一下并确认
               window.画布笔记.state() 为 null；缩放按钮和双击自己的取景动画不取消
     兜底      焦点在 iframe 里按 Ctrl 父页面收不到 keydown；按下带 ctrlKey 走转发，精确
     状态      拖动中松开 Ctrl 状态恢复；窗口 blur（合成事件）清掉修饰键状态
     链接      单击卡片里的链接：iframe 地址不变、hash 不变、没有弹窗被打开
     懒加载    平移到远处让这张卡被卸掉，再回到原处：hover / Ctrl+拖动仍然工作
   落点怎么挑、状态怎么隔（真实项目的页面千奇百怪，只看几何位置不行）：
     滚动区   口径同画布桥.js 的 nearestScroller（SCROLL_LIB）：沿落点元素的祖先链，任一轴 overflow
              是 auto / scroll 且这一轴内容溢出 1px 以上就算滚动区——横向能滚的条也算（手指落在
              上面，页面桥就交给浏览器原生滚动）。「非滚动区的点」= 命中元素整条祖先链上都没有
              这样的滚动区；「滚动区上的点」= 命中测试确认落在该滚动区里、且它是最里层的那一个
     可见     落点只在 iframe 和浏览器窗口 / 画布视口的交集里找（visibleBounds），换算成屏幕坐标后
              再在父文档里命中测试一次：必须落在这一张卡的 iframe 上（没出窗口、没被界面控件或
              别的卡盖住，pointOnCard）；候选点有一组，逐个试到有一个合格
     空白     用 document.elementFromPoint 判定（不在任何卡片和界面控件上）；触屏用的空白点
              周围一圈也要空白——触摸找目标带一块接触面积，贴着卡片边缘的点会被算到卡片上
     状态     每个 CDP 拖动收尾时补一条按真实按键状态带修饰键的鼠标移动（只带 Ctrl 标记的拖动
              结束后引擎不会自己清 is-chord-pan，卡片 iframe 一直收不到鼠标）；每个场景开头、
              直接改视图状态之前把输入状态归零（resetInput） */
"use strict";
const path = require("path");
const fs = require("fs");
const { createStaticServer, listenSafePort } = require("./serve.js");
const { chromium } = require("playwright");

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok: !!ok });
  console.log((ok ? "通过 " : "失败 ") + name + (detail !== undefined && detail !== "" ? "  （" + detail + "）" : ""));
}
const near = (a, b, tol) => Math.abs(a - b) <= (tol || 2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function readZoom(page) {
  return page.evaluate(() => window.画布引擎.view.zoom);
}
async function readPan(page) {
  return page.evaluate(() => ({ x: window.画布引擎.view.panX, y: window.画布引擎.view.panY }));
}
/* 用右上角的「放大」按钮把缩放抬到 target 以上（每次 ×1.25，瞬时生效） */
async function zoomUpTo(page, target) {
  for (let i = 0; i < 60 && (await readZoom(page)) < target; i += 1) {
    await page.click("#zoomIn").catch(() => {});
    await page.waitForTimeout(60);
  }
}
/* 用「缩小」按钮把缩放降到 target 以下（每次 ×0.8） */
async function zoomDownTo(page, target) {
  for (let i = 0; i < 60 && (await readZoom(page)) > target; i += 1) {
    await page.click("#zoomOut").catch(() => {});
    await page.waitForTimeout(60);
  }
}
/* 等一个条件成立（轮询 intervalMs，最多 capMs） */
async function waitFor(page, fn, capMs, intervalMs) {
  const t0 = Date.now();
  for (;;) {
    if (await fn(page)) return true;
    if (Date.now() - t0 > capMs) return false;
    await page.waitForTimeout(intervalMs || 120);
  }
}
/* ===== CDP 输入工具（修饰键必须随事件带上，Playwright 的 mouse API 不带）===== */
const KEY_DEFS = { Control: ["Control", "ControlLeft", 17, 2], Alt: ["Alt", "AltLeft", 18, 1], Shift: ["Shift", "ShiftLeft", 16, 8], Meta: ["Meta", "MetaLeft", 91, 4] };
const heldKeys = new Set();                /* 测试按下、还没松开的修饰键 */
let mouseHeld = false, touchHeld = 0;      /* 还没松开的左键 / 触摸点个数（resetInput 据此补发松开事件） */
async function keyCmd(cdp, name, down) {
  const [key, code, vk, bit] = KEY_DEFS[name];
  if (down) heldKeys.add(name); else heldKeys.delete(name);
  await cdp.send("Input.dispatchKeyEvent", { type: down ? "rawKeyDown" : "keyUp", key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers: down ? bit : 0 });
}
async function ctrlKey(cdp, down) { await keyCmd(cdp, "Control", down); }
async function wheelAt(cdp, x, y, dy, mods) {
  await cdp.send("Input.dispatchMouseEvent", { type: "mouseWheel", x, y, deltaX: 0, deltaY: dy, modifiers: mods || 0 });
}
/* 鼠标移到一个空白点（不按键；modifiers = mods）。引擎以真实的鼠标移动为准同步修饰键状态：
   不带修饰键的移动会把 is-chord-pan 清掉，同时悬停移出卡片 */
async function mouseToBlank(page, cdp, mods) {
  const bp = await blankPoint(page);
  await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: bp.x, y: bp.y, button: "none", buttons: 0, modifiers: mods || 0 });
  return bp;
}
/* 输入状态归零（每个场景开头、直接改视图状态之前调用）：上一步异常中断留下的按键 / 触摸补发
   松开事件，松开测试按下的修饰键，鼠标移到空白处（引擎据此清掉 is-chord-pan），等两帧让引擎
   和页面把状态收敛 */
async function resetInput(page, cdp) {
  if (touchHeld > 0) { await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }).catch(() => {}); touchHeld = 0; }
  if (mouseHeld) { await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: 0, y: 0, button: "left", clickCount: 1, modifiers: 0 }).catch(() => {}); mouseHeld = false; }
  for (const name of Array.from(heldKeys)) await keyCmd(cdp, name, false).catch(() => {});
  await mouseToBlank(page, cdp, 0).catch(() => {});
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}
/* CDP 拖动。opts：mods（事件修饰键）、mode（"paced" 逐条间隔 paceMs / 默认逐条 await）、
   paceMs、midAt+mid（第 midAt 条之后插一个动作，如松开 Ctrl）、modsAfter（mid 之后的修饰键）、
   releaseDelay。返回按下时刻的页面时钟。
   收尾：这次拖动带过 Ctrl 的话，松开之后补一条鼠标移动，修饰键按此刻真实的按键状态带。
   只带 Ctrl 标记的拖动没有按键事件，不补这一下引擎会一直认为 Ctrl 按着（is-chord-pan 挂着、
   所有卡片 iframe 都是 pointer-events:none）——真实使用里松开 Ctrl 键就清掉了 */
async function cdpDrag(page, cdp, x0, y0, x1, y1, opts) {
  const o = opts || {};
  const mods = o.mods || 0;
  const steps = o.steps || 12;
  await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: x0, y: y0, button: "left", clickCount: 1, buttons: 1, modifiers: mods });
  mouseHeld = true;
  const t0 = await page.evaluate(() => performance.now());
  const modsAt = (i) => (o.modsAfter !== undefined && i > (o.midAt || 0) ? o.modsAfter : mods);
  const send = (i) => cdp.send("Input.dispatchMouseEvent", {
    type: "mouseMoved", x: x0 + ((x1 - x0) * i) / steps, y: y0 + ((y1 - y0) * i) / steps,
    button: "left", buttons: 1, modifiers: modsAt(i),
  });
  for (let i = 1; i <= steps; i += 1) {
    if (o.midAt && i === o.midAt + 1 && o.mid) await o.mid();
    if (o.mode === "paced") { send(i).catch(() => {}); await sleep(o.paceMs || 3); }
    else await send(i);
  }
  await page.waitForTimeout(o.releaseDelay === undefined ? 160 : o.releaseDelay);
  await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: x1, y: y1, button: "left", clickCount: 1, modifiers: modsAt(steps + 1) });
  mouseHeld = false;
  await page.waitForTimeout(o.afterMs === undefined ? 350 : o.afterMs);
  if (mods & 2 || heldKeys.has("Control")) {
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: x1, y: y1, button: "none", buttons: 0, modifiers: heldKeys.has("Control") ? 2 : 0 });
  }
  return t0;
}
/* 转发消息计数器：数「canvas-<type>」消息条数，同时按到达顺序记一条流水（__msgLog：
   { type, key, root }，断言「canvas-notes-select 先于 canvas-dblclick」和消息字段用）。
   监听只挂一次（挂多次同一条消息会数多遍），每次用 resetMsgCounter 清零 */
async function resetMsgCounter(page) {
  await page.evaluate(() => {
    if (!window.__msgListen) {
      window.__msgListen = true;
      window.__msgLog = [];
      window.addEventListener("message", (e) => {
        const d = e.data;
        if (d && typeof d.type === "string" && d.type.indexOf("canvas-") === 0) {
          window.__msgCount[d.type] = (window.__msgCount[d.type] || 0) + 1;
          window.__msgLog.push({ type: d.type, key: typeof d.key === "string" ? d.key : null, root: d.root === true ? 1 : d.root === false ? 0 : -1 });
        }
      });
    }
    window.__msgCount = {};
    window.__msgLog = [];
  });
}
async function readMsgCounter(page, type) {
  await page.waitForTimeout(80);
  return page.evaluate((t) => (window.__msgCount && window.__msgCount[t]) || 0, type);
}
/* 这段时间里收到的 canvas-* 消息流水（到达顺序；见 resetMsgCounter） */
async function readMsgLog(page) {
  await page.waitForTimeout(80);
  return page.evaluate(() => window.__msgLog || []);
}
/* 一段流水里的「第一次双击」消息断言：恰好一条 canvas-notes-select（key '@page'、root:true）
   且先于恰好一条 canvas-dblclick。返回 { ok, detail } 给 check 用 */
function firstDblclickMsgs(log) {
  const sel = log.filter((m) => m.type === "canvas-notes-select");
  const dbl = log.filter((m) => m.type === "canvas-dblclick");
  const si = log.findIndex((m) => m.type === "canvas-notes-select");
  const di = log.findIndex((m) => m.type === "canvas-dblclick");
  const ok = sel.length === 1 && dbl.length === 1 && sel[0].key === "@page" && sel[0].root === 1 && si < di;
  return { ok: ok, detail: "select " + sel.length + " 条（key=" + (sel[0] ? sel[0].key : "-") + " root=" + (sel[0] ? sel[0].root : "-") + "），dblclick " + dbl.length + " 条，先后 " + (si < di ? "√" : "×") };
}
/* 逐帧曲线采样器（真机节奏回归用） */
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
async function readCurve(page, t0, D, P0) {
  const rows = await page.evaluate((t) => window.__curve.filter((r) => r[0] >= t - 5), t0);
  const A = rows.map((r) => r[2]).filter((v) => !Number.isNaN(v));
  const pan1 = await page.evaluate(() => window.画布引擎.view.panX);
  let reversals = 0, dir = 0;
  for (let i = 1; i < A.length; i += 1) {
    const s = Math.sign(A[i] - A[i - 1]);
    if (Math.abs(A[i] - A[i - 1]) > 1) { if (dir && s !== dir) reversals += 1; if (s) dir = s; }
  }
  return { steady: pan1 - P0, err: pan1 - P0 - D, reversals, frames: A.length };
}
/* ===== CDP 触摸工具 =====
   每个触点自带固定的 id（finger(id, x, y)），同一根手指从按下到抬起 id 不变。
   CDP 的 touchEnd：touchPoints 里列的是「这次被松开的点」，空列表 = 全部松开
   （列成「剩下的点」会被当成松开一根、再在它的位置新按下一根） */
const finger = (id, x, y) => ({ id, x, y });
const touchPts = (pts) => pts.map((p) => ({ x: p.x, y: p.y, id: p.id }));
async function touchStart(cdp, pts) {
  touchHeld = pts.length;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: touchPts(pts) });
}
async function touchMove(cdp, pts) {
  touchHeld = pts.length;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: touchPts(pts) });
}
async function touchEnd(cdp, lifting) {
  touchHeld = lifting && lifting.length ? Math.max(0, touchHeld - lifting.length) : 0;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: touchPts(lifting || []) });
}
/* 单指轻点 n 次（每次按 50ms，间隔 110ms） */
async function touchTap(cdp, x, y, n) {
  for (let k = 0; k < (n || 1); k += 1) {
    if (k) await sleep(110);
    await touchStart(cdp, [finger(1, x, y)]);
    await sleep(50);
    await touchEnd(cdp, []);
  }
  await sleep(600);
}
/* 单指拖动：steps 步、每步 16ms（浏览器每帧派发一条的节奏） */
async function fingerDrag(cdp, x0, y0, dx, dy, steps) {
  await touchStart(cdp, [finger(1, x0, y0)]);
  for (let i = 1; i <= steps; i += 1) {
    await touchMove(cdp, [finger(1, x0 + (dx * i) / steps, y0 + (dy * i) / steps)]);
    await sleep(16);
  }
  await touchEnd(cdp, []);
  await sleep(400);
}
/* 双指捏合：a 先落（id 1）、b 后落（id 2），绕两指中点把间距变成 k 倍（k<1 收拢）。
   liftFirst / liftSecond 为真时结束时只抬起那一根，另一根还按着（返回两指当前位置） */
async function pinchAt(cdp, a, b, k, steps, lift) {
  const c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const at = (kk) => [
    finger(1, c.x + (a.x - c.x) * kk, c.y + (a.y - c.y) * kk),
    finger(2, c.x + (b.x - c.x) * kk, c.y + (b.y - c.y) * kk),
  ];
  await touchStart(cdp, [at(1)[0]]);
  await sleep(30);
  await touchStart(cdp, at(1));
  await sleep(30);
  let cur = at(1);
  for (let i = 1; i <= steps; i += 1) {
    cur = at(1 + ((k - 1) * i) / steps);
    await touchMove(cdp, cur);
    await sleep(16);
  }
  if (!lift) { await touchEnd(cdp, []); await sleep(300); return cur; }
  await touchEnd(cdp, lift === "first" ? [cur[0]] : [cur[1]]);
  await sleep(80);
  return cur;
}
/* 双指同向移动（间距不变） */
async function twoFingerPan(cdp, a, b, dx, dy, steps) {
  await touchStart(cdp, [finger(1, a.x, a.y)]);
  await sleep(30);
  await touchStart(cdp, [finger(1, a.x, a.y), finger(2, b.x, b.y)]);
  await sleep(30);
  for (let i = 1; i <= steps; i += 1) {
    await touchMove(cdp, [finger(1, a.x + (dx * i) / steps, a.y + (dy * i) / steps), finger(2, b.x + (dx * i) / steps, b.y + (dy * i) / steps)]);
    await sleep(16);
  }
  await touchEnd(cdp, []);
  await sleep(300);
}
/* 捏合的读数：缩放比例（应为 k^0.6，引擎的捏合指数）、两指中点下的内容漂移（像素） */
function pinchReadings(v0, v1, c, k) {
  const wx = (c.x - v0.px) / v0.z, wy = (c.y - v0.py) / v0.z;
  return {
    ratio: v1.z / v0.z,
    expect: Math.pow(k, 0.6),
    driftX: ((c.x - v1.px) / v1.z - wx) * v1.z,
    driftY: ((c.y - v1.py) / v1.z - wy) * v1.z,
  };
}
/* 把某张卡挪到视口中心并设好缩放（直接写视图状态，测试准备工作） */
async function setViewOnCard(page, cardId, z) {
  await page.evaluate(({ id, z }) => {
    const E = window.画布引擎;
    const el = document.getElementById(id);
    const vp = document.getElementById("viewport").getBoundingClientRect();
    E.view.zoom = z;
    E.view.panX = vp.left + vp.width / 2 - (parseFloat(el.style.left) + el.offsetWidth / 2) * z;
    E.view.panY = vp.top + vp.height / 2 - (parseFloat(el.style.top) + (el.offsetHeight - 40) / 2) * z;
    E.updateTransform();
  }, { id: cardId, z });
  await page.waitForTimeout(500);
}

/* 视口里不被任何卡片 / 界面控件盖住的屏幕点。
   先用矩形粗筛（fixed 定位的控件 offsetParent 是 null，不能用它过滤，只滤掉零尺寸（隐藏）的），
   再用命中测试复核：这一点的命中元素不在任何卡片和界面控件里。
   yBias = "top" / "bottom" 时只在对应半边找（大距离拖拽分段用，避免拖出窗口外） */
const UI_SEL = ".canvas-el, button, a, input, textarea, select, .zoom-controls, .export-launcher, .export-menu, .export-toast, .coord-indicator, .kbd-hint, .top-right-cluster, .note-panel, .dir-launcher, .dir-panel, .dir-backdrop";
async function blankPoint(page, yBias) {
  return page.evaluate(([bias, sel]) => {
    const vp = document.getElementById("viewport").getBoundingClientRect();
    const blocks = [];
    document.querySelectorAll(sel).forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) blocks.push(r);
    });
    const hit = (x, y) => blocks.some((r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom);
    const blank = (x, y) => { const el = document.elementFromPoint(x, y); return !!el && !el.closest(sel); };
    const y0 = bias === "top" ? vp.top + 20 : vp.top + 30;
    const y1 = bias === "bottom" ? vp.bottom - 20 : vp.bottom - 30;
    const ys = [];
    for (let y = y0; y < y1; y += 40) ys.push(y);
    if (bias === "bottom") ys.reverse();
    for (const y of ys) {
      for (let x = vp.left + 30; x < vp.right - 30; x += 40) {
        if (!hit(x, y) && blank(x, y)) return { x: Math.round(x), y: Math.round(y) };
      }
    }
    return { x: Math.round(vp.left + vp.width - 20), y: Math.round(bias === "top" ? vp.top + 20 : vp.bottom - 20) };
  }, [yBias || null, UI_SEL]);
}
/* 从空白点起用 Ctrl+拖拽平移画布（新规则：平移必须带 Ctrl）。
   指针拖出窗口后，Chromium 不再把原生 move 派发给页面（合成事件不受影响），
   所以大距离要拆成 ≤600px 的几段，每段都从窗口里起手，
   往上拖用屏幕下半边的空白点、往下拖用上半边的，保证终点不出窗口 */
async function dragBlank(page, cdp, dx, dy) {
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 600));
  const stepX = Math.round(dx / steps);
  const stepY = Math.round(dy / steps);
  for (let k = 0; k < steps; k += 1) {
    const bp = await blankPoint(page, stepY > 0 ? "top" : stepY < 0 ? "bottom" : null);
    await cdpDrag(page, cdp, bp.x, bp.y, bp.x + stepX, bp.y + stepY, { mods: 2, steps: 6, releaseDelay: 60, afterMs: 60 });
  }
  await page.waitForTimeout(160);
}
/* 把某张卡挪到视口中心（用 Ctrl+拖拽） */
async function panCardToCenter(page, cdp, cardId) {
  const pos = await page.evaluate((id) => {
    const el = document.getElementById(id);
    const r = el.getBoundingClientRect();
    const vp = document.getElementById("viewport").getBoundingClientRect();
    return { sx: r.left + r.width / 2, sy: r.top + (r.height - 40) / 2, cx: vp.left + vp.width / 2, cy: vp.top + vp.height / 2 };
  }, cardId);
  await dragBlank(page, cdp, Math.round(pos.cx - pos.sx), Math.round(pos.cy - pos.sy));
}
/* 卡片 iframe 当时的屏幕矩形 */
async function frameRect(page, cardId) {
  return page.evaluate((id) => {
    const el = document.getElementById(id);
    const f = el && el.querySelector("iframe");
    if (!f) return null;
    const r = f.getBoundingClientRect();
    return { left: r.left, top: r.top, width: r.width, height: r.height };
  }, cardId);
}
/* 页面内坐标 → 屏幕坐标（页面内坐标是未缩放布局坐标，×zoom 才是屏幕位置） */
function toScreen(rect, ix, iy, zoom) {
  return { x: rect.left + ix * zoom, y: rect.top + iy * zoom };
}
/* 视口内已加载的一张原型卡（非标注，iframe 完整落在视口里）。
   取世界坐标最靠上（style.top 最小）的一张：这张卡是整个世界的最顶上，
   后面「挪到世界另一头等懒加载卸掉」时它离新视野最远，一定是第一个被卸的 */
async function pickCard(page) {
  return page.evaluate(() => {
    const vp = document.getElementById("viewport").getBoundingClientRect();
    let best = null;
    for (const el of document.querySelectorAll('#world .canvas-el[id^="page-"]')) {
      if (el.dataset.annot) continue;
      if (el._lazy !== "ready") continue;
      const f = el.querySelector("iframe");
      if (!f) continue;
      const r = f.getBoundingClientRect();
      if (r.width < 100 || r.height < 90) continue;
      if (r.left < vp.left + 10 || r.right > vp.right - 10 || r.top < vp.top + 10 || r.bottom > vp.bottom - 10) continue;
      const y = parseFloat(el.style.top);
      if (!best || y < best.y) best = { id: el.id, src: el.dataset.src || "", y: y };
    }
    return best ? { id: best.id, src: best.src } : null;
  });
}
/* 把视野的世界坐标挪到 (wantX, wantY)（用 Ctrl+拖拽；拖到空白处） */
async function panViewToWorld(page, cdp, wantX, wantY) {
  const d = await page.evaluate(([wx, wy]) => {
    const vp = document.getElementById("viewport").getBoundingClientRect();
    const z = window.画布引擎.view.zoom;
    const cx = (vp.left + vp.width / 2 - window.画布引擎.view.panX) / z;
    const cy = (vp.top + vp.height / 2 - window.画布引擎.view.panY) / z;
    return { dx: Math.round((cx - wx) * z), dy: Math.round((cy - wy) * z) };
  }, [wantX, wantY]);
  await dragBlank(page, cdp, d.dx, d.dy);
}
/* 找测试用的主卡：把世界最顶上的非标注卡挪到视口中心再选它——卸载阶段把视野挪到
   世界另一头时，这张卡是「离视口最远」的卡，一定第一个被卸；
   实在不行再往旁边挪一格找（最多 8 次） */
async function findCard(page, cdp) {
  const top = await page.evaluate(() => {
    const els = Array.from(document.querySelectorAll('#world .canvas-el[id^="page-"]'))
      .filter((e) => !e.dataset.annot);
    if (!els.length) return null;
    const best = els.reduce((a, b) => (parseFloat(b.style.top) < parseFloat(a.style.top) ? b : a));
    return {
      x: parseFloat(best.style.left) + best.offsetWidth / 2,
      y: parseFloat(best.style.top) + best.offsetHeight / 2,
    };
  });
  if (top) {
    await panViewToWorld(page, cdp, top.x, top.y);
    await page.waitForTimeout(700);
    const got = await pickCard(page);
    if (got) return got;
  }
  for (let i = 0; i < 8; i += 1) {
    await dragBlank(page, cdp, i % 2 ? 0 : 420, i % 2 ? -420 : 0);
    await page.waitForTimeout(600);
    const got = await pickCard(page);
    if (got) return got;
  }
  return null;
}
/* 卡片 iframe 的 Playwright Frame */
async function frameOf(page, cardId) {
  const fh = await page.$('#' + cardId + ' iframe');
  return fh ? fh.contentFrame() : null;
}
/* 等卡片加载完（懒加载建 iframe → ready） */
async function waitCardReady(page, cardId, capMs) {
  return waitFor(page, (p) => p.evaluate((id) => {
    const el = document.getElementById(id);
    return !!el && el._lazy === "ready" && !!el.querySelector("iframe");
  }, cardId), capMs || 15000, 120);
}
/* 找一张已加载的标注卡（有 iframe 的）；没有就把视野挪到第一张标注卡上等它装完 */
async function findAnnotCard(page, cdp) {
  const got = await page.evaluate(() => {
    const el = Array.from(document.querySelectorAll('#world .canvas-el[id^="page-"][data-annot]'))
      .find((e) => e._lazy === "ready" && e.querySelector("iframe"));
    return el ? { id: el.id } : null;
  });
  if (got) return got;
  const any = await page.evaluate(() => {
    const el = document.querySelector('#world .canvas-el[id^="page-"][data-annot]');
    return el ? { id: el.id } : null;
  });
  if (!any) return null;
  await panCardToCenter(page, cdp, any.id);
  const ready = await waitCardReady(page, any.id, 15000);
  return ready ? any : null;
}
/* 页面里有「能上下滚的滚动区」的非标注卡。先在已加载的 iframe 里直接查 DOM（便宜；file:// 下
   跨源读不到文档，就都算作没查过），返回 { ready: 已加载且有滚动区的 id, rest: 其余 id }，
   都按页面顺序 */
async function scrollerCards(page, skipId) {
  return page.evaluate((skip) => {
    const ready = [], rest = [];
    for (const el of document.querySelectorAll('#world .canvas-el[id^="page-"]')) {
      if (el.dataset.annot || el.id === skip) continue;
      const f = el._lazy === "ready" && el.querySelector("iframe");
      let hit = false;
      if (f) {
        try {
          const doc = f.contentDocument;
          hit = !!doc && Array.from(doc.querySelectorAll("body *")).some((n) => {
            const s = doc.defaultView.getComputedStyle(n);
            return (s.overflowY === "auto" || s.overflowY === "scroll") && n.scrollHeight > n.clientHeight + 10 && n.clientHeight > 40;
          });
        } catch (err) { hit = false; }              /* 跨源：读不到文档 */
      }
      (hit ? ready : rest).push(el.id);
    }
    return { ready, rest };
  }, skipId || null);
}
/* 页面内判断「滚动区」的公共函数。页面里拿不到这边的函数：各处 frame.evaluate 用 inFrame 把这段
   源码带进去。口径和画布桥.js 的 nearestScroller 一致——沿祖先链，任一轴 overflow 是 auto / scroll
   且这一轴内容比容器大 1px 以上，就算「这个方向还能滚的滚动区」。横向能滚的条（overflow-x:auto）
   同样算：手指落在上面，页面桥就交给浏览器原生滚动、不转发，所以「非滚动区的点」必须整条祖先链
   都没有这样的滚动区 */
const SCROLL_LIB = `
  const canScroll = (n, vertical) => {
    const s = getComputedStyle(n);
    return vertical
      ? (s.overflowY === "auto" || s.overflowY === "scroll") && n.scrollHeight > n.clientHeight + 1
      : (s.overflowX === "auto" || s.overflowX === "scroll") && n.scrollWidth > n.clientWidth + 1;
  };
  const scrollAreas = (el) => {
    const out = [];
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      const y = canScroll(n, true), x = canScroll(n, false);
      if (x || y) out.push({ el: n, y: y, x: x });
    }
    return out;
  };
`;
const inFrame = (frame, body, arg) => frame.evaluate(new Function("a", SCROLL_LIB + body), arg);
/* iframe 看得见的部分（页面内坐标）：iframe 矩形 ∩ 画布视口 ∩ 浏览器窗口，四周留 12 屏幕像素。
   落点只在这个范围里找——被视口裁掉的部分、伸出窗口的部分在屏幕上点不到。
   看得见的部分太小（不到 12px）返回 null */
async function visibleBounds(page, cardId) {
  const info = await page.evaluate((id) => {
    const card = document.getElementById(id);
    const f = card && card.querySelector("iframe");
    const r = f ? f.getBoundingClientRect() : null;
    const v = document.getElementById("viewport").getBoundingClientRect();
    return {
      r: r ? { left: r.left, top: r.top, width: r.width, height: r.height } : null, z: window.画布引擎.view.zoom,
      v: { left: Math.max(0, v.left), top: Math.max(0, v.top), right: Math.min(window.innerWidth, v.right), bottom: Math.min(window.innerHeight, v.bottom) },
    };
  }, cardId);
  if (!info.r || !(info.z > 0)) return null;
  const m = 12, r = info.r, v = info.v, z = info.z;
  const b = {
    x0: Math.max(0, (v.left + m - r.left) / z), y0: Math.max(0, (v.top + m - r.top) / z),
    x1: Math.min(r.width / z, (v.right - m - r.left) / z), y1: Math.min(r.height / z, (v.bottom - m - r.top) / z),
  };
  return b.x1 - b.x0 >= 12 && b.y1 - b.y0 >= 12 ? b : null;
}
/* 屏幕点 (sx, sy) 是不是落在这一张卡的 iframe 上：在窗口里，父文档命中测试的元素在卡片里
   （没被界面控件或别的卡盖住） */
async function pointOnCard(page, cardId, sx, sy) {
  return page.evaluate((o) => {
    if (!(o.x >= 8 && o.y >= 8 && o.x <= window.innerWidth - 8 && o.y <= window.innerHeight - 8)) return false;
    const card = document.getElementById(o.id);
    const el = card && document.elementFromPoint(o.x, o.y);
    return !!el && card.contains(el);
  }, { id: cardId, x: sx, y: sy });
}
/* 页面内的点换算成屏幕坐标并复核（见 pointOnCard）。合格返回原候选点加 sx / sy，否则 null */
async function onScreen(page, cardId, c) {
  const s = toScreen(await frameRect(page, cardId), c.x, c.y, await readZoom(page));
  return (await pointOnCard(page, cardId, s.x, s.y)) ? Object.assign({}, c, { sx: s.x, sy: s.y }) : null;
}
/* 一批屏幕点里哪些落在这张卡的 iframe 上（判法同 pointOnCard；一次往返批量判） */
async function pointsOnCard(page, cardId, pts) {
  return page.evaluate((o) => {
    const card = document.getElementById(o.id);
    return o.pts.map((p) => {
      if (!(p.x >= 8 && p.y >= 8 && p.x <= window.innerWidth - 8 && p.y <= window.innerHeight - 8)) return false;
      const el = document.elementFromPoint(p.x, p.y);
      return !!el && card.contains(el);
    });
  }, { id: cardId, pts });
}
/* 页面里「能上下滚的滚动区」上的候选点（页面内坐标，离滚动区可见部分的中心越近越靠前）：
   逐个竖向行程 ≥ 10px、高度 ≥ 40px 的滚动区，在它与可见范围 b 的交集里打网格，命中测试确认
   这一点最上面的元素就在这个滚动区里（没被别的东西盖住）、沿祖先链最里层的滚动区就是它
   （更里层没有别的滚动区截走这次滚动）。only 给了选择器时只看匹配它的滚动区 */
async function scrollerPointsInFrame(frame, b, only) {
  return inFrame(frame, `
    const out = [];
    const els = Array.from(document.querySelectorAll("body *")).filter((n) => canScroll(n, true) && n.scrollHeight - n.clientHeight >= 10 && n.clientHeight >= 40 && (!a.only || n.matches(a.only)));
    for (const el of els) {
      const r = el.getBoundingClientRect();
      const x0 = Math.max(a.b.x0, r.left + 6), x1 = Math.min(a.b.x1, r.right - 6);
      const y0 = Math.max(a.b.y0, r.top + 6), y1 = Math.min(a.b.y1, r.bottom - 6);
      if (x1 - x0 < 12 || y1 - y0 < 12) continue;
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
      for (let gy = 0; gy < 6; gy += 1) {
        for (let gx = 0; gx < 4; gx += 1) {
          const x = x0 + ((x1 - x0) * (gx + 0.5)) / 4, y = y0 + ((y1 - y0) * (gy + 0.5)) / 6;
          const hit = document.elementFromPoint(x, y);
          if (!hit || !el.contains(hit)) continue;
          const areas = scrollAreas(hit);
          if (!areas.length || areas[0].el !== el) continue;
          out.push({ x: x, y: y, d: Math.hypot(x - cx, y - cy), h: y1 - y0, top: el.scrollTop, max: el.scrollHeight - el.clientHeight, tag: el.tagName, cls: String(el.className).slice(0, 30) });
        }
      }
    }
    out.sort((p, q) => p.d - q.d);
    return out.slice(0, 16);
  `, { b, only: only || null });
}
/* 在当前摆位下，在这张卡里找一个屏幕上点得到的「滚动区上的点」：页面内候选点逐个换算到屏幕、
   在父文档里复核，取第一个合格的。卡在屏幕上看得见的部分太小、或页面里没有能上下滚的滚动区
   返回 null */
async function pickScrollerPoint(page, cardId, frame, only) {
  const b = await visibleBounds(page, cardId);
  if (!b) return null;
  for (const c of await scrollerPointsInFrame(frame, b, only)) {
    const s = await onScreen(page, cardId, c);
    if (s) return s;
  }
  return null;
}
/* 页面里「不在滚动区里」的候选点（页面内坐标，最多 limit 个）：在可见范围 b（没给就是整个页面
   四周留 30px）里打网格逐点命中测试，整条祖先链上都没有滚动区才算。avoidSel：命中元素在
   它里面的不要 */
async function plainPointsInFrame(frame, avoidSel, b, limit) {
  return inFrame(frame, `
    const b = a.b || { x0: 30, y0: 30, x1: window.innerWidth - 30, y1: window.innerHeight - 30 };
    const out = [];
    if (b.x1 - b.x0 >= 4 && b.y1 - b.y0 >= 4) {
      const dx = (b.x1 - b.x0) / 12, dy = (b.y1 - b.y0) / 12;
      for (let ky = 0; ky < 12 && out.length < a.limit; ky += 1) {
        for (let kx = 0; kx < 12 && out.length < a.limit; kx += 1) {
          const x = b.x0 + dx * (kx + 0.5), y = b.y0 + dy * (ky + 0.5);
          const el = document.elementFromPoint(x, y);
          if (!el || (a.avoid && el.closest(a.avoid)) || scrollAreas(el).length) continue;
          out.push({ x: x, y: y });
        }
      }
    }
    return out;
  `, { avoid: avoidSel || null, b: b || null, limit: limit || 1 });
}
/* 在当前摆位下，在这张卡里找一个屏幕上点得到的「非滚动区的点」（做法同 pickScrollerPoint） */
async function pickPlainPoint(page, cardId, frame, avoidSel) {
  const b = await visibleBounds(page, cardId);
  for (const c of await plainPointsInFrame(frame, avoidSel, b, 24)) {
    const s = await onScreen(page, cardId, c);
    if (s) return s;
  }
  return null;
}
/* 把一张卡摆到缩放 z、等它加载完，找它滚动区上的落点：{ id, frame, pt }（pt 见 pickScrollerPoint）。
   页面里没有能上下滚的滚动区 → null；有滚动区但屏幕上点不到 → { id, frame, unreachable: 原因 } */
async function scrollerPointOfCard(page, id, z, only) {
  await setViewOnCard(page, id, z);
  if (!(await waitCardReady(page, id, 15000))) return null;
  const frame = await frameOf(page, id);
  if (!frame) return null;
  const b = await visibleBounds(page, id);
  if (!b) return null;
  const cands = await scrollerPointsInFrame(frame, b, only);
  if (!cands.length) return null;
  for (const c of cands) {
    const s = await onScreen(page, id, c);
    if (s) return { id, frame, pt: s };
  }
  return { id, frame, unreachable: cands.length + " 个候选点换算到屏幕后都没落在这张卡的 iframe 上" };
}
/* 找一张「页面里有能上下滚的滚动区、并且屏幕上点得到」的非标注卡（主卡里没有滚动区时用）：
   先看已加载又有滚动区的，再按页面顺序把其余的逐张摆到视口中间（缩放 z）等它加载完来看。
   项目里一张都没有时返回 null；有滚动区但都点不到时返回第一个这样的（带 unreachable） */
async function findScrollerCard(page, skipId, z, only) {
  const list = await scrollerCards(page, skipId);
  const order = list.ready.concat(list.rest).slice(0, 80);
  let blocked = null;
  for (const id of order) {
    const got = await scrollerPointOfCard(page, id, z, only);
    if (!got) continue;
    if (got.pt) return got;
    if (!blocked) blocked = got;
  }
  return blocked;
}
/* 给落点所在的滚动区打上标记（命中点上最里层的那个滚动区），之后按标记读它的 scrollTop */
async function markScroller(frame, pt) {
  await frame.evaluate((pt) => {
    document.querySelectorAll("[data-test-scroller]").forEach((n) => n.removeAttribute("data-test-scroller"));
    const hit = document.elementFromPoint(pt.x, pt.y);
    let found = null;
    for (let n = hit; n && n.nodeType === 1; n = n.parentElement) {
      const s = getComputedStyle(n);
      if ((s.overflowY === "auto" || s.overflowY === "scroll") && n.scrollHeight > n.clientHeight + 10) { found = n; break; }
    }
    if (found) found.setAttribute("data-test-scroller", "1");
  }, pt);
}
const scrollerTop = (frame) => frame.evaluate(() => {
  const el = document.querySelector("[data-test-scroller]");
  return el ? el.scrollTop : -1;
});
const scrollerMax = (frame) => frame.evaluate(() => {
  const el = document.querySelector("[data-test-scroller]");
  return el ? el.scrollHeight - el.clientHeight : -1;
});
const scrollerAtEnd = (frame) => frame.evaluate(() => {
  const el = document.querySelector("[data-test-scroller]");
  return !!el && el.scrollTop >= el.scrollHeight - el.clientHeight - 1;
});
/* 把一个滚动区滚到底（直接设 scrollTop，测试准备工作） */
const scrollerToEnd = (frame) => frame.evaluate(() => {
  const el = document.querySelector("[data-test-scroller]");
  if (el) el.scrollTop = el.scrollHeight;
});
/* ===== 回归夹具：滚动区里的条目自带 overflow:hidden 的盒子 =====
   真实页面的列表里很常见：带省略号的一行字、圆角图片的外框。这种盒子自己也算一个（用户滚不动的）
   滚动容器，夹在落点和真正的滚动区之间；页面里给它加了 overscroll-behavior:none，浏览器的滚动链
   就在这里断掉，真正的滚动区滚不动（滚轮、触摸都是；1.25.0 开发中在一个真实项目的二级菜单上
   实测到）。项目自带的页面不一定有这种结构（模板的示例页就没有），所以往卡的页面里塞一个固定的
   列表来做这几条断言。列表钉在页面左上角（看得见的范围里），条目是一行放不下、带省略号的文字。
   返回 null = 这张卡在屏幕上太小，放不下 */
async function injectClippedList(page, cardId, frame) {
  const b = await visibleBounds(page, cardId);
  if (!b || b.x1 - b.x0 < 120 || b.y1 - b.y0 < 90) return null;
  await frame.evaluate((b) => {
    document.querySelectorAll("[data-test-clip-list]").forEach((n) => n.remove());
    const el = document.createElement("div");
    el.setAttribute("data-test-clip-list", "");
    el.style.cssText = "position:fixed;overflow:auto;background:#fff;border:1px solid #999;z-index:2147483647;box-sizing:border-box";
    el.style.left = Math.round(b.x0 + 4) + "px";
    el.style.top = Math.round(b.y0 + 4) + "px";
    el.style.width = Math.round(Math.min(220, b.x1 - b.x0 - 8)) + "px";
    el.style.height = Math.round(Math.min(96, b.y1 - b.y0 - 8)) + "px";
    let html = "";
    for (let i = 0; i < 12; i += 1) {
      html += '<div style="overflow:hidden;white-space:nowrap;text-overflow:ellipsis;height:30px;padding:0 8px;font:14px/30px sans-serif">第 ' + (i + 1) +
        " 行：这是一行很长很长很长很长很长很长很长很长的文字，用来把盒子撑出横向溢出</div>";
    }
    el.innerHTML = html;
    document.body.appendChild(el);
  }, b);
  const info = await frame.evaluate(() => {
    const el = document.querySelector("[data-test-clip-list]");
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const row = el.querySelector("div");
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + 15);
    return {
      x: r.left + r.width / 2, y: r.top + 15,                       /* 落点：第一条文字的正中 */
      hitInRow: !!hit && row === hit,                               /* 命中的就是这个盒子 */
      rowOverflow: getComputedStyle(row).overflowY,                 /* 盒子自己是 overflow:hidden */
      rowOverflows: row.scrollWidth > row.clientWidth + 1,           /* 而且内容溢出（算一个滚动容器） */
      max: el.scrollHeight - el.clientHeight,
    };
  });
  if (!info) return null;
  const s = toScreen(await frameRect(page, cardId), info.x, info.y, await readZoom(page));
  const onCard = await pointOnCard(page, cardId, s.x, s.y);
  return {
    sx: s.x, sy: s.y, max: info.max,
    /* 夹具就位：条目是 overflow:hidden 且内容溢出的盒子、落点在它上面、屏幕上点得到、滚动区有足够的行程 */
    ready: info.hitInRow && info.rowOverflow === "hidden" && info.rowOverflows && info.max >= 40 && onCard,
    info: "条目 " + info.rowOverflow + "、" + (info.rowOverflows ? "内容溢出" : "内容没溢出") + "；落点" + (info.hitInRow ? "" : "没") + "在条目上；" +
      (onCard ? "落点在卡的 iframe 上" : "落点没落在卡的 iframe 上") + "；行程 " + info.max + "px",
    top: () => frame.evaluate(() => { const el = document.querySelector("[data-test-clip-list]"); return el ? el.scrollTop : -1; }),
    reset: () => frame.evaluate(() => { const el = document.querySelector("[data-test-clip-list]"); if (el) el.scrollTop = 0; }),
    remove: () => frame.evaluate(() => document.querySelectorAll("[data-test-clip-list]").forEach((n) => n.remove())),
  };
}
/* 挂监听把控制台错误推进外层传入的 errors 数组。白名单（按被测项目 / 场景传 opts）：
   - 页面索引.js 的加载失败：项目自带、引擎可缺（老项目没有它）；
   - 笔记/笔记清单.js 的加载失败：同步脚本生成的可选清单，新引擎会加载它，老项目没有 → 404，
     引擎照常工作；opts.notesManifestMissing 为假（项目里有这个文件）时出现 404 要报；
   - --nobridge 场景里 画布桥.js 的加载失败：请求拦截故意让它加载失败（net::ERR_FAILED /
     404），是这个场景的预期噪声 */
function watchErrors(page, errors, opts) {
  const o = opts || {};
  const ignorable = (url, text) => {
    if (/页面索引\.js/.test(url) || /页面索引\.js/.test(text)) return true;
    if (o.notesManifestMissing && (/笔记清单\.js/.test(url) || /笔记清单\.js/.test(text))) return true;
    if (o.nobridge && (/画布桥\.js/.test(url) || /画布桥\.js/.test(text))) return true;
    return false;
  };
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    const raw = (m.location() && m.location().url) || "";
    let url = raw;
    try { url = decodeURIComponent(raw); } catch (err) { url = raw; }
    if (ignorable(url, m.text())) return;
    errors.push(m.text() + " @" + url.split("/").pop());
  });
  page.on("pageerror", (e) => {
    if (ignorable(String(e), String(e))) return;
    errors.push("pageerror: " + String(e).slice(0, 160));
  });
}
/* hover 三连：iframe 里 :hover 数、elementFromPoint 命中、iframe 的 pointer-events */
async function hoverChecks(page, frame, cardId, sx, sy, zoom) {
  await page.mouse.move(sx, sy, { steps: 5 });
  await page.waitForTimeout(200);
  const rect = await frameRect(page, cardId);
  const ix = (sx - rect.left) / zoom, iy = (sy - rect.top) / zoom;
  const st = await frame.evaluate((pt) => ({
    hoverCount: document.querySelectorAll(":hover").length,
    atHover: (() => { const el = document.elementFromPoint(pt.x, pt.y); return !!el && el.matches(":hover"); })(),
    scrollY: window.scrollY,
    docTop: document.scrollingElement ? document.scrollingElement.scrollTop : -1,
  }), { x: Math.round(ix), y: Math.round(iy) });
  const pe = await page.evaluate((id) => {
    const el = document.getElementById(id);
    return el ? getComputedStyle(el.querySelector("iframe")).pointerEvents : "";
  }, cardId);
  return Object.assign(st, { pe: pe });
}
/* 把焦点放进卡片 iframe（兜底路径前置：父页面收不到键盘事件） */
async function focusIframe(page, cardId) {
  await page.evaluate((id) => {
    const f = document.getElementById(id) && document.getElementById(id).querySelector("iframe");
    if (f) f.focus();
  }, cardId);
}
/* 焦点放回父页面（点一下空白处 + 主动 blur） */
async function focusParent(page, cdp) {
  const bp = await blankPoint(page);
  await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: bp.x, y: bp.y, button: "left", clickCount: 1, buttons: 1 });
  await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: bp.x, y: bp.y, button: "left", clickCount: 1 });
  await page.evaluate(() => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); });
}

/* ===== 笔记区（逐层选中）测试辅助 ===== */
/* 第一次双击的取景期望值：带笔记区时画布按「卡 + 右侧面板」整体取景（面板紧贴、无间距）——
   fit = min((视口宽 − 120) / (卡宽 + 400), (视口高 − 120) / 卡高)，与 focusPage(aside) 同一公式 */
async function fitWithAside(page, cardId) {
  return page.evaluate((id) => {
    const el = document.getElementById(id);
    const r = document.getElementById("viewport").getBoundingClientRect();
    const aside = window.画布笔记 && window.画布笔记.NOTES_ASIDE ? window.画布笔记.NOTES_ASIDE : 400;
    const f = Math.min((r.width - 120) / (el.offsetWidth + aside), (r.height - 120) / el.offsetHeight);
    return Math.min(8, Math.max(0.03, f));
  }, cardId);
}
/* 双击放大后卡片元素中心相对视口中心的偏移：水平按「卡 + 面板」整块居中 → 卡中心在
   视口中心左侧 400×zoom/2（= −200×zoom）；垂直仍按卡高居中（≈ 0） */
async function cardCenterOffset(page, cardId) {
  return page.evaluate((id) => {
    const r = document.getElementById(id).getBoundingClientRect();
    const vp = document.getElementById("viewport").getBoundingClientRect();
    return { dx: r.left + r.width / 2 - (vp.left + vp.width / 2), dy: r.top + r.height / 2 - (vp.top + vp.height / 2) };
  }, cardId);
}
/* 用真实鼠标输入在画布空白处按一下（新规则：空白处一次真实按下即取消笔记选中），
   返回取消后 window.画布笔记.state() 是否为 null（测「第一次双击」前都要过这一步） */
async function clearNotesSelMouse(page) {
  const c = await blankPoint(page);
  if (!c) return false;
  await page.mouse.move(c.x, c.y, { steps: 3 });
  await page.mouse.click(c.x, c.y);
  await page.waitForTimeout(200);
  return page.evaluate(() => !window.画布笔记 || !window.画布笔记.state());
}
/* 同上，触屏版：空白处单指轻点一下（触屏单指在空白处按下也算取消） */
async function clearNotesSelTouch(page, cdp) {
  const v = await page.evaluate(() => {
    const r = document.getElementById("viewport").getBoundingClientRect();
    return { left: r.left, top: r.top, w: r.width, h: r.height };
  });
  const c = await blankPointNear(page, v.left + v.w * 0.2, v.top + v.h * 0.25);
  if (!c) return false;
  await touchTap(cdp, c.x, c.y, 1);
  return page.evaluate(() => !window.画布笔记 || !window.画布笔记.state());
}
/* 页面里「命中真实元素」的落点（页面内坐标，做法同 plainPointsInFrame）：笔记区「已有选中时
   双击进层」需要鼠标下有元素——点在 body 空白上层链为空，页面什么都不做；角标自己收指针
   （按下走角标逻辑）也要避开。b 不给就是整页四周留 30px */
async function elementPointsInFrame(frame, b) {
  return inFrame(frame, `
    const b = a.b || { x0: 30, y0: 30, x1: window.innerWidth - 30, y1: window.innerHeight - 30 };
    const out = [];
    if (b.x1 - b.x0 >= 4 && b.y1 - b.y0 >= 4) {
      const dx = (b.x1 - b.x0) / 12, dy = (b.y1 - b.y0) / 12;
      for (let ky = 0; ky < 12 && out.length < a.limit; ky += 1) {
        for (let kx = 0; kx < 12 && out.length < a.limit; kx += 1) {
          const x = b.x0 + dx * (kx + 0.5), y = b.y0 + dy * (ky + 0.5);
          const el = document.elementFromPoint(x, y);
          if (!el || el === document.body || el === document.documentElement) continue;
          if (el.closest("[data-note-overlay]")) continue;
          out.push({ x: x, y: y });
        }
      }
    }
    return out;
  `, { b: b || null, limit: 16 });
}
/* 在当前摆位下找一个屏幕上点得到的「命中真实元素」的落点（做法同 pickPlainPoint） */
async function pickElementPoint(page, cardId, frame) {
  const b = await visibleBounds(page, cardId);
  if (!b) return null;
  for (const c of await elementPointsInFrame(frame, b)) {
    const s = await onScreen(page, cardId, c);
    if (s) return s;
  }
  return null;
}

/* ===== 主场景：带画布桥（http 自动注入 或 file:// 页面自带）===== */
async function mainScenario(page, context, cdp, isFile) {
  const popups = [];
  context.on("page", (p) => popups.push(p));

  /* —— 打开、抬缩放、等加载 —— */
  const opened = await waitFor(page, (p) => p.evaluate(() => document.querySelectorAll('#world .canvas-el[id^="page-"]').length > 0), 20000);
  check("打开后画布有卡片", opened);
  await page.waitForTimeout(400);
  await resetInput(page, cdp);
  await zoomUpTo(page, 0.34);
  const zoomNow = await readZoom(page);
  check("缩放已抬到 34% 以上", zoomNow >= 0.34, (zoomNow * 100).toFixed(1) + "%");

  const card = await findCard(page, cdp);
  check("视口里找到合适的原型卡", !!card, card && card.id);
  if (!card) return;
  await page.waitForTimeout(400);
  await resetMsgCounter(page);
  await installSampler(page);

  /* —— hover —— */
  const frame = await frameOf(page, card.id);
  check("卡片 iframe 取到 Frame", !!frame);
  let rect = await frameRect(page, card.id);
  const zoom1 = await readZoom(page);
  const hoverPt = { x: rect.left + rect.width * 0.5, y: rect.top + rect.height * 0.45 };
  const hv = await hoverChecks(page, frame, card.id, hoverPt.x, hoverPt.y, zoom1);
  check("hover：iframe 里 :hover 链生效（≥2）", hv.hoverCount >= 2, "数量 " + hv.hoverCount);
  check("hover：elementFromPoint 命中 :hover", hv.atHover);
  check("hover：原型卡 iframe pointer-events=auto", hv.pe === "auto", hv.pe);

  /* —— 标注卡 iframe 仍是 pointer-events:none —— */
  const annot = await findAnnotCard(page, cdp);
  if (annot) {
    await page.waitForTimeout(200);
    const annotPe = await page.evaluate((id) => {
      const el = document.getElementById(id);
      return el ? getComputedStyle(el.querySelector("iframe")).pointerEvents : "";
    }, annot.id);
    check("标注卡 iframe pointer-events 仍是 none", annotPe === "none", annotPe + " @" + annot.id);
    await panCardToCenter(page, cdp, card.id);
    await page.waitForTimeout(300);
  } else {
    check("标注卡 iframe pointer-events 仍是 none", false, "没找到已加载的标注卡");
  }

  /* —— Ctrl+滚轮：空白处 / 卡片非滚动区 / 卡片滚动区上都缩放；滚动区内容不动 —— */
  const bp = await blankPoint(page);
  const zoomRatioAt = async (x, y, dy, mods) => {
    const z0 = await readZoom(page);
    await wheelAt(cdp, x, y, dy, mods || 0);
    await page.waitForTimeout(300);
    return z0 ? (await readZoom(page)) / z0 : 0;
  };
  const blankRatio = await zoomRatioAt(bp.x, bp.y, -120, 2);
  check("Ctrl+滚轮落在空白处：缩放约 ×1.05", near(blankRatio, 1.05, 1e-6), blankRatio.toFixed(8));
  const plain = await pickPlainPoint(page, card.id, frame, null);
  check("卡片里找到非滚动区的点", !!plain, plain && ("页面内 (" + Math.round(plain.x) + "," + Math.round(plain.y) + ")，屏幕 (" + Math.round(plain.sx) + "," + Math.round(plain.sy) + ")"));
  if (plain) {
    const cardRatio = await zoomRatioAt(plain.sx, plain.sy, -120, 2);
    check("Ctrl+滚轮落在卡片非滚动区：缩放一致", near(cardRatio, 1.05, 1e-6), cardRatio.toFixed(8));
  }

  /* —— 普通滚轮：滚动区上内容滚；到头 / 非滚动区 / 空白处什么都不做 ——
     先把缩放抬到 60%：滚动区在屏幕上要够大，落点才稳定在滚动区里。
     主卡里不一定有滚动区（看项目）：没有就换一张有的卡来做滚动这几步 */
  await zoomUpTo(page, 0.6);
  await panCardToCenter(page, cdp, card.id);
  await page.waitForTimeout(250);
  await resetInput(page, cdp);                           /* 直接改视图状态之前：不让 is-chord-pan 挂着（见文件头「状态」） */
  let scFrame = frame, scCard = card;                  /* 滚动这几步所在的卡和它的 Frame */
  let scAny = await pickScrollerPoint(page, card.id, scFrame, null);
  let searched = false;                                /* 为了找滚动区挪过视野（之后要把主卡请回来） */
  let blocked = null;                                  /* 找到过有滚动区的卡，但落点换算到屏幕后点不到 */
  if (!scAny) {
    const alt = await findScrollerCard(page, card.id, 0.6);
    searched = true;
    if (alt && alt.pt) { scCard = { id: alt.id }; scFrame = alt.frame; scAny = alt.pt; }
    else if (alt) blocked = alt.id + "：" + alt.unreachable;
  }
  if (scAny) {
    check("卡片里找到滚动区（落点经命中测试确认在滚动区上）", true,
      scCard.id + " " + scAny.tag + " 行程 " + scAny.max + "px，屏幕 (" + Math.round(scAny.sx) + "," + Math.round(scAny.sy) + ")");
  } else if (blocked) {
    check("卡片里找到滚动区（落点经命中测试确认在滚动区上）", false, blocked);
  } else {
    check("项目里没有能上下滚的滚动区（滚动区上的普通滚轮 / Ctrl+滚轮这几条跳过）", true);
  }
  if (scAny) {
    await markScroller(scFrame, scAny);
    const pt = { x: scAny.sx, y: scAny.sy };
    const z0 = await readZoom(page);
    const pan0 = await readPan(page);
    await page.mouse.move(pt.x, pt.y, { steps: 5 });
    await page.waitForTimeout(120);
    await page.mouse.wheel(0, 120);
    await page.waitForTimeout(300);
    const z1 = await readZoom(page);
    const pan1 = await readPan(page);
    const s1 = await scrollerTop(scFrame);
    check("普通滚轮落在滚动区上：内容自己滚", s1 > scAny.top, scAny.top + " → " + s1);
    check("普通滚轮落在滚动区上：画布不动", z1 === z0 && pan1.x === pan0.x && pan1.y === pan0.y,
      "Δzoom=" + (z1 - z0).toFixed(6) + " Δpan=(" + (pan1.x - pan0.x).toFixed(2) + "," + (pan1.y - pan0.y).toFixed(2) + ")");

    /* 滚到底：内容停在下限；再往下滚画布什么都不做、内容也不再动 */
    for (let i = 0; i < 60 && !(await scrollerAtEnd(scFrame)); i += 1) {
      await page.mouse.wheel(0, 400);
      await page.waitForTimeout(120);
    }
    const sMax = await scrollerTop(scFrame);
    check("滚动区已滚到底", await scrollerAtEnd(scFrame), sMax + " / " + (await scrollerMax(scFrame)));
    const z2 = await readZoom(page);
    const pan2 = await readPan(page);
    await page.mouse.wheel(0, 240);
    await page.waitForTimeout(300);
    const z3 = await readZoom(page);
    const pan3 = await readPan(page);
    const s2 = await scrollerTop(scFrame);
    check("滚到头再滚：画布什么都不做", z3 === z2 && pan3.x === pan2.x && pan3.y === pan2.y,
      "Δzoom=" + (z3 - z2).toFixed(6) + " Δpan=(" + (pan3.x - pan2.x).toFixed(2) + "," + (pan3.y - pan2.y).toFixed(2) + ")");
    check("滚到头再滚：内容不再动", s2 === sMax, "scrollTop " + sMax + " → " + s2);

    /* —— Ctrl+滚轮落在滚动区上：缩放、内容不动（兜底：焦点在 iframe、父页面不知道 Ctrl）—— */
    await panCardToCenter(page, cdp, scCard.id);
    await page.waitForTimeout(250);
    await focusIframe(page, scCard.id);
    await resetMsgCounter(page);
    const zF0 = await readZoom(page);
    const sF0 = await scrollerTop(scFrame);
    const ptF = toScreen(await frameRect(page, scCard.id), scAny.x, scAny.y, zF0);
    await wheelAt(cdp, ptF.x, ptF.y, -120, 2);
    await page.waitForTimeout(300);
    const zF1 = await readZoom(page);
    const sF1 = await scrollerTop(scFrame);
    check("兜底：Ctrl+滚轮落在滚动区上（页面转发）→ 缩放约 ×1.05", near(zF1 / zF0, 1.05, 1e-6), (zF1 / zF0).toFixed(8));
    check("兜底：Ctrl+滚轮落在滚动区上：内容不动", sF1 === sF0, sF0 + " → " + sF1);
    check("兜底：Ctrl+滚轮带 ctrl 标记转发给画布", (await readMsgCounter(page, "canvas-wheel")) === 1);
    await focusParent(page, cdp);
  }
  if (scCard !== card || searched) {
    await panCardToCenter(page, cdp, card.id);         /* 换过卡 / 找卡时挪过视野：把主卡请回视口中间 */
    await page.waitForTimeout(250);
  }

  /* —— 回归：滚动区里的条目自带 overflow:hidden 的盒子，普通滚轮照样滚内容（见 injectClippedList）—— */
  const clip = await injectClippedList(page, card.id, frame);
  check("夹具：滚动区的条目带 overflow:hidden 盒子，落点在盒子上", !!(clip && clip.ready), clip ? clip.info : "主卡在屏幕上太小，放不下夹具");
  if (clip && clip.ready) {
    const zq0 = await readZoom(page), pq0 = await readPan(page);
    await page.mouse.move(clip.sx, clip.sy, { steps: 5 });
    await page.waitForTimeout(120);
    await page.mouse.wheel(0, 120);
    await page.waitForTimeout(300);
    const sq = await clip.top();
    check("条目带 overflow:hidden 盒子的滚动区：普通滚轮照样滚内容", sq > 0, "scrollTop 0 → " + sq + "（最大 " + clip.max + "）");
    const zq1 = await readZoom(page), pq1 = await readPan(page);
    check("条目带 overflow:hidden 盒子的滚动区：普通滚轮时画布不动", zq1 === zq0 && pq1.x === pq0.x && pq1.y === pq0.y,
      "Δzoom=" + (zq1 - zq0).toFixed(6) + " Δpan=(" + (pq1.x - pq0.x).toFixed(2) + "," + (pq1.y - pq0.y).toFixed(2) + ")");
  }
  if (clip) await clip.remove();
  /* 主卡挪回来过、缩放也变了：重新找一个屏幕上点得到的非滚动区点 */
  const plain2 = plain ? await pickPlainPoint(page, card.id, frame, null) : null;
  if (plain && !plain2) {
    check("普通滚轮落在卡片非滚动区：什么都不做", false, "主卡挪回视口中间之后，页面上找不到屏幕上点得到的非滚动区点");
  }
  if (plain2) {
    /* 非滚动区普通滚轮：什么都不做 */
    const pt2 = { x: plain2.sx, y: plain2.sy };
    const z4 = await readZoom(page);
    const pan4 = await readPan(page);
    await page.mouse.move(pt2.x, pt2.y, { steps: 4 });
    await page.waitForTimeout(80);
    await page.mouse.wheel(0, 120);
    await page.waitForTimeout(250);
    const z5 = await readZoom(page);
    const pan5 = await readPan(page);
    check("普通滚轮落在卡片非滚动区：什么都不做", z5 === z4 && pan5.x === pan4.x && pan5.y === pan4.y,
      "Δzoom=" + (z5 - z4).toFixed(6) + " Δpan=(" + (pan5.x - pan4.x).toFixed(2) + "," + (pan5.y - pan4.y).toFixed(2) + ")");
    const zB0 = await readZoom(page);
    const bp2 = await blankPoint(page);
    await wheelAt(cdp, bp2.x, bp2.y, 120, 0);
    await page.waitForTimeout(250);
    const zB1 = await readZoom(page);
    check("普通滚轮落在空白处：什么都不做", zB1 === zB0, "zoom " + (zB0 * 100).toFixed(4) + "% → " + (zB1 * 100).toFixed(4) + "%");
  }

  /* —— AltGr（Ctrl+Alt）滚轮不缩放 —— */
  const bp3 = await blankPoint(page);
  const zA0 = await readZoom(page);
  await wheelAt(cdp, bp3.x, bp3.y, -120, 3);
  await page.waitForTimeout(250);
  const zA1 = await readZoom(page);
  check("AltGr（Ctrl+Alt）滚轮：不缩放", zA1 === zA0, "zoom " + (zA0 * 100).toFixed(4) + "% → " + (zA1 * 100).toFixed(4) + "%");

  /* 卡片上的一个按压点（卡片中心偏上；每次用之前重新取：视野挪动过坐标就变了） */
  const cardPress = async () => {
    const r = await frameRect(page, card.id);
    return { x: r.left + r.width * 0.5, y: r.top + r.height * 0.4 };
  };

  /* —— Ctrl+拖动卡片（主路径）：pan ≈ 位移；期间 0 条转发消息；松开后不再跟随 —— */
  const press = await cardPress();
  await ctrlKey(cdp, true);
  const peWhileCtrl = await page.evaluate((id) => getComputedStyle(document.getElementById(id).querySelector("iframe")).pointerEvents, card.id);
  check("按住 Ctrl：卡片 iframe pointer-events=none（修法 B）", peWhileCtrl === "none", peWhileCtrl);
  const pan0 = await readPan(page);
  await resetMsgCounter(page);
  await cdpDrag(page, cdp, press.x, press.y, press.x + 160, press.y + 110, { mods: 2, steps: 10 });
  const pan1 = await readPan(page);
  const fwdDuring = await readMsgCounter(page, "canvas-pointerdown") + await readMsgCounter(page, "canvas-pointermove");
  check("Ctrl+拖动卡片（主路径）：pan 变化量 ≈ 鼠标位移（160,110 ±2）",
    near(pan1.x - pan0.x, 160, 2) && near(pan1.y - pan0.y, 110, 2),
    "Δ=(" + (pan1.x - pan0.x).toFixed(1) + "," + (pan1.y - pan0.y).toFixed(1) + ")");
  check("Ctrl+拖动卡片（主路径）：没有转发消息（按下落在父页面）", fwdDuring === 0, "转发 " + fwdDuring + " 条");
  const still0 = await readPan(page);
  const bp4 = await blankPoint(page);
  await page.mouse.move(bp4.x, bp4.y, { steps: 5 });
  await page.waitForTimeout(250);
  const still1 = await readPan(page);
  check("松开后移动鼠标：pan 不变（没有没按着却在平移）",
    near(still1.x, still0.x, 0.01) && near(still1.y, still0.y, 0.01),
    "Δ=(" + (still1.x - still0.x).toFixed(2) + "," + (still1.y - still0.y).toFixed(2) + ")");

  /* —— 拖动中松开 Ctrl：这次拖动照常完成 —— */
  await ctrlKey(cdp, true);
  const panMid0 = await readPan(page);
  await cdpDrag(page, cdp, press.x, press.y, press.x + 150, press.y + 100, {
    mods: 2, steps: 30, mode: "paced", paceMs: 4, midAt: 12, mid: () => ctrlKey(cdp, false), modsAfter: 0,
  });
  const panMid1 = await readPan(page);
  check("拖动中途松开 Ctrl：拖动照常完成（150,100 ±2）",
    near(panMid1.x - panMid0.x, 150, 2) && near(panMid1.y - panMid0.y, 100, 2),
    "Δ=(" + (panMid1.x - panMid0.x).toFixed(1) + "," + (panMid1.y - panMid0.y).toFixed(1) + ")");
  const chordOff = await page.evaluate(() => !document.getElementById("world").classList.contains("is-chord-pan"));
  const peAfter = await page.evaluate((id) => getComputedStyle(document.getElementById(id).querySelector("iframe")).pointerEvents, card.id);
  check("拖完松 Ctrl：修饰键状态恢复（类移除、iframe 回 auto）", chordOff && peAfter === "auto", "chordOff=" + chordOff + " pe=" + peAfter);

  /* —— 失焦清状态（无头里开不出真失焦：用合成 blur 事件验证处理器）—— */
  await ctrlKey(cdp, true);
  const chordOn = await page.evaluate(() => document.getElementById("world").classList.contains("is-chord-pan"));
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  const chordAfterBlur = await page.evaluate(() => document.getElementById("world").classList.contains("is-chord-pan"));
  await ctrlKey(cdp, false);
  check("失焦清掉修饰键状态（合成 blur 事件）", chordOn && !chordAfterBlur, "按住=" + chordOn + " blur后=" + chordAfterBlur);

  /* —— 兜底路径：焦点在 iframe 里按 Ctrl（父页面收不到），按下带 ctrlKey 走转发 —— */
  await focusIframe(page, card.id);
  await page.evaluate(() => {
    window.__ctrlKeys = 0;
    window.addEventListener("keydown", (e) => { if (e.isTrusted && e.key === "Control") window.__ctrlKeys += 1; }, true);
  });
  await ctrlKey(cdp, true);
  const kdSeen = await page.evaluate(() => window.__ctrlKeys);
  check("兜底：焦点在 iframe 里按 Ctrl 父页面收不到 keydown", kdSeen === 0, "父页面计数 " + kdSeen);
  await resetMsgCounter(page);
  const panFB0 = await readPan(page);
  await cdpDrag(page, cdp, press.x, press.y, press.x + 140, press.y + 90, { mods: 2, steps: 10 });
  const panFB1 = await readPan(page);
  const fbDowns = await readMsgCounter(page, "canvas-pointerdown");
  const fbMoves = await readMsgCounter(page, "canvas-pointermove");
  check("兜底：Ctrl+拖动卡片走转发（pan ≈ 位移 140,90 ±2）",
    near(panFB1.x - panFB0.x, 140, 2) && near(panFB1.y - panFB0.y, 90, 2),
    "Δ=(" + (panFB1.x - panFB0.x).toFixed(1) + "," + (panFB1.y - panFB0.y).toFixed(1) + ")");
  check("兜底：按下与移动都走了转发", fbDowns === 1 && fbMoves > 5, "down " + fbDowns + " move " + fbMoves);
  await ctrlKey(cdp, false);
  await focusParent(page, cdp);
  await panCardToCenter(page, cdp, card.id);
  await page.waitForTimeout(250);

  /* —— 普通左键在卡片里：0 平移、0 选中、0 转发 —— */
  await resetMsgCounter(page);
  const pressP = await cardPress();
  const panPlain0 = await readPan(page);
  await page.mouse.move(pressP.x, pressP.y, { steps: 4 });
  await page.waitForTimeout(80);
  await page.mouse.down();
  await page.mouse.move(pressP.x + 160, pressP.y + 110, { steps: 10 });
  await page.waitForTimeout(160);
  await page.mouse.up();
  await page.waitForTimeout(350);
  const panPlain1 = await readPan(page);
  const selText = await frame.evaluate(() => window.getSelection().toString());
  const plainDowns = await readMsgCounter(page, "canvas-pointerdown");
  const plainMoves = await readMsgCounter(page, "canvas-pointermove");
  check("普通左键在卡片里拖动：画布不平移", near(panPlain1.x - panPlain0.x, 0, 0.01) && near(panPlain1.y - panPlain0.y, 0, 0.01),
    "Δ=(" + (panPlain1.x - panPlain0.x).toFixed(2) + "," + (panPlain1.y - panPlain0.y).toFixed(2) + ")");
  check("普通左键在卡片里拖动：没有选中文本", selText === "", JSON.stringify(selText.slice(0, 30)));
  check("普通左键在卡片里拖动：不转发", plainDowns === 0 && plainMoves === 0, "down " + plainDowns + " move " + plainMoves);
  const activeEl = await frame.evaluate(() => document.activeElement && document.activeElement.tagName);
  check("普通左键在卡片里按下：焦点没有进页面元素", activeEl === "BODY" || activeEl === "HTML", "activeElement=" + activeEl);
  await panCardToCenter(page, cdp, card.id);
  await page.waitForTimeout(250);

  /* —— AltGr（Ctrl+Alt）按下：兜底路径不转发、不平移 —— */
  await focusIframe(page, card.id);
  await resetMsgCounter(page);
  const pressA = await cardPress();
  const panAlt0 = await readPan(page);
  await cdpDrag(page, cdp, pressA.x, pressA.y, pressA.x + 100, pressA.y + 60, { mods: 3, steps: 8 });
  const panAlt1 = await readPan(page);
  const altDowns = await readMsgCounter(page, "canvas-pointerdown");
  check("AltGr（Ctrl+Alt）在卡片里拖动：不转发不平移",
    near(panAlt1.x - panAlt0.x, 0, 0.01) && altDowns === 0,
    "Δ=(" + (panAlt1.x - panAlt0.x).toFixed(2) + "," + (panAlt1.y - panAlt0.y).toFixed(2) + ") down " + altDowns);
  await focusParent(page, cdp);
  await panCardToCenter(page, cdp, card.id);
  await page.waitForTimeout(250);

  /* —— 双击卡片（笔记区新语义）：页面里没有选中时，第一次双击 = 页面选中整页（先发一条
     canvas-notes-select { key:'@page', root:true }，再发一条 canvas-dblclick），画布把
     「卡 + 右侧笔记面板」整体取景居中：fit = min((视口宽−120)/(卡宽+400), (视口高−120)/卡高)，
     卡片中心在视口中心左侧 400×zoom/2、垂直仍按卡高居中。空白处双击不变；间隔长的两次单击
     不放大；真双击（第二次按下带 clickCount=2）同样算「第一次双击」。双击前把缩放压到 50%
     以下（取景值要大于起点才看得出「放大」，并避开平移后的双击屏蔽窗口）；每次双击前先用
     真实输入在空白处按一下清掉选中（选中被取消后双击又算「第一次」），断言 state() 为 null —— */
  await zoomDownTo(page, 0.5);
  await panCardToCenter(page, cdp, card.id);
  await page.waitForTimeout(500);
  check("双击前空白处按一下：笔记选中被清掉", await clearNotesSelMouse(page),
    "window.画布笔记.state() 应为 null");
  rect = await frameRect(page, card.id);
  const dblPt = { x: rect.left + rect.width * 0.5, y: rect.top + rect.height * 0.35 };
  const zoomBefore = await readZoom(page);
  await resetMsgCounter(page);
  await page.mouse.move(dblPt.x, dblPt.y, { steps: 4 });
  await page.waitForTimeout(120);
  await page.mouse.down(); await page.mouse.up();       /* 两次干净的按下-松开（clickCount 都是 1）： */
  await page.mouse.down(); await page.mouse.up();       /* 页面桥自己判定双击，不靠浏览器的 dblclick */
  await page.waitForTimeout(700);
  const zoomAfter = await readZoom(page);
  const fit = await fitWithAside(page, card.id);
  const msgs1 = firstDblclickMsgs(await readMsgLog(page));
  check("双击卡片：缩放到取景值（卡+笔记面板整体取景）", zoomAfter > zoomBefore && near(zoomAfter, fit, 0.02),
    (zoomBefore * 100).toFixed(1) + "% → " + (zoomAfter * 100).toFixed(1) + "%（取景 " + (fit * 100).toFixed(1) + "%）");
  check("双击卡片：先发一条 canvas-notes-select（@page、root）再发一条 canvas-dblclick", msgs1.ok, msgs1.detail);
  const center1 = await cardCenterOffset(page, card.id);
  check("双击卡片：卡 + 笔记面板整体居中（卡中心偏左 400×zoom/2，垂直居中）",
    near(center1.dx, -200 * zoomAfter, 8) && Math.abs(center1.dy) < 20,
    "偏移 (" + center1.dx.toFixed(0) + "," + center1.dy.toFixed(0) + ")px，期望 x ≈ " + Math.round(-200 * zoomAfter) + "px");
  /* 空白处双击：什么都不变 */
  await dragBlank(page, cdp, 200, 140);
  await page.waitForTimeout(250);
  const zDb0 = await readZoom(page);
  const bpDb = await blankPoint(page);
  await page.mouse.move(bpDb.x, bpDb.y, { steps: 4 });
  await page.mouse.dblclick(bpDb.x, bpDb.y);
  await page.waitForTimeout(500);
  const zDb1 = await readZoom(page);
  check("空白处双击：不变", zDb1 === zDb0, (zDb0 * 100).toFixed(2) + "% → " + (zDb1 * 100).toFixed(2) + "%");
  /* 间隔很长的两次单击：不放大 */
  await panCardToCenter(page, cdp, card.id);
  await page.waitForTimeout(250);
  rect = await frameRect(page, card.id);
  const slowPt = { x: rect.left + rect.width * 0.5, y: rect.top + rect.height * 0.35 };
  const zSlow0 = await readZoom(page);
  await page.mouse.move(slowPt.x, slowPt.y, { steps: 4 });
  await page.waitForTimeout(400);                       /* 避开「平移后短暂屏蔽双击」的窗口 */
  await page.mouse.down(); await page.mouse.up();
  await page.waitForTimeout(700);
  await page.mouse.down(); await page.mouse.up();
  await page.waitForTimeout(600);
  const zSlow1 = await readZoom(page);
  check("间隔 700ms 的两次单击：不放大", zSlow1 === zSlow0, (zSlow0 * 100).toFixed(2) + "% → " + (zSlow1 * 100).toFixed(2) + "%");
  /* 真双击：浏览器把第二次按下标成 clickCount=2，dblclick 事件照常派发（被页面桥拦下）。
     上一步双击已经放大到取景值，先压回 50% 以下；这也是「第一次双击」——先清掉选中，
     断言先发一条 canvas-notes-select（@page、root）再只发一条 canvas-dblclick（浏览器
     自己的 dblclick 不能再触发一次放大） */
  await zoomDownTo(page, 0.5);
  await panCardToCenter(page, cdp, card.id);
  await page.waitForTimeout(500);
  check("真双击前空白处按一下：笔记选中被清掉", await clearNotesSelMouse(page),
    "window.画布笔记.state() 应为 null");
  rect = await frameRect(page, card.id);
  if (rect && rect.left + rect.width > 0 && rect.top + rect.height > 0 && rect.left < 1600 && rect.top < 900) {
    const dblPt2 = { x: rect.left + rect.width * 0.5, y: rect.top + rect.height * 0.35 };
    await page.mouse.move(dblPt2.x, dblPt2.y, { steps: 4 });
    await page.waitForTimeout(400);
    const zReal0 = await readZoom(page);
    await resetMsgCounter(page);
    await page.mouse.dblclick(dblPt2.x, dblPt2.y);
    await page.waitForTimeout(700);
    const zReal1 = await readZoom(page);
    const fitR = await fitWithAside(page, card.id);
    const center3 = await cardCenterOffset(page, card.id);
    const msgsR = firstDblclickMsgs(await readMsgLog(page));
    check("真双击（clickCount=2）：放大到取景值（卡+笔记面板整体取景）", zReal1 > zReal0 && near(zReal1, fitR, 0.02),
      (zReal0 * 100).toFixed(1) + "% → " + (zReal1 * 100).toFixed(1) + "%（取景 " + (fitR * 100).toFixed(1) + "%）");
    check("真双击（clickCount=2）：卡 + 笔记面板整体居中（卡中心偏左 400×zoom/2，垂直居中）",
      near(center3.dx, -200 * zReal1, 8) && Math.abs(center3.dy) < 20,
      "偏移 (" + center3.dx.toFixed(0) + "," + center3.dy.toFixed(0) + ")px，期望 x ≈ " + Math.round(-200 * zReal1) + "px");
    check("真双击：先发一条 canvas-notes-select（@page、root）再只发一条 canvas-dblclick（不和浏览器 dblclick 重复）", msgsR.ok, msgsR.detail);

    /* —— 已有选中时再双击：页面进到鼠标下的下一层，只发一条 canvas-notes-select（root:false），
       不发 canvas-dblclick、不再放大（用上一次真双击留下的整页选中）—— */
    const ep = await pickElementPoint(page, card.id, frame);
    if (ep) {
      const zSel0 = await readZoom(page);
      await resetMsgCounter(page);
      await page.mouse.move(ep.sx, ep.sy, { steps: 4 });
      await page.waitForTimeout(120);
      await page.mouse.dblclick(ep.sx, ep.sy);
      await page.waitForTimeout(500);
      const zSel1 = await readZoom(page);
      const logS = await readMsgLog(page);
      const selS = logS.filter((m) => m.type === "canvas-notes-select");
      const dblS = logS.filter((m) => m.type === "canvas-dblclick");
      check("已有选中时再双击：不再放大", zSel1 === zSel0, (zSel0 * 100).toFixed(2) + "% → " + (zSel1 * 100).toFixed(2) + "%");
      check("已有选中时再双击：只发一条 canvas-notes-select（root=false）且不发 canvas-dblclick",
        selS.length === 1 && selS[0].root === 0 && dblS.length === 0,
        "select " + selS.length + " 条（root=" + (selS[0] ? selS[0].root : "-") + "），dblclick " + dblS.length + " 条");
    } else {
      check("已有选中时再双击：不再放大", false, "页面上没找到命中真实元素的落点");
      check("已有选中时再双击：只发一条 canvas-notes-select（root=false）且不发 canvas-dblclick", false, "页面上没找到命中真实元素的落点");
    }
  } else {
    check("真双击（clickCount=2）：放大到取景值（卡+笔记面板整体取景）", false, "挪开后卡片不在视口里");
  }

  /* —— 单击卡片里的链接：地址不变、hash 不变、没有弹窗 ——
     取页面里第一个「中心没被盖住、换算到屏幕后确实落在这张卡 iframe 上」的链接 */
  const rectL = await frameRect(page, card.id);
  const zoomL = await readZoom(page);
  const links = await frame.evaluate(() => {
    const out = [];
    for (const a of document.querySelectorAll("a[href]")) {
      const r = a.getBoundingClientRect();
      if (r.width < 10 || r.height < 8) continue;
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight) continue;
      const top = document.elementFromPoint(x, y);
      if (top && top.closest("a[href]")) out.push({ href: a.getAttribute("href"), x: x, y: y });
    }
    return out.slice(0, 200);
  }, null);
  let link = null;
  for (const l of links) {
    const s = toScreen(rectL, l.x, l.y, zoomL);
    if (await pointOnCard(page, card.id, s.x, s.y)) { link = Object.assign(l, { sx: s.x, sy: s.y }); break; }
  }
  if (link) {
    const pt = { x: link.sx, y: link.sy };
    const urlBefore = frame.url();
    await page.mouse.move(pt.x, pt.y, { steps: 4 });
    await page.waitForTimeout(80);
    await page.mouse.click(pt.x, pt.y);
    await page.waitForTimeout(450);
    const hash = await frame.evaluate(() => location.hash);
    check("单击链接：iframe 地址不变", frame.url() === urlBefore, (urlBefore.split("/").pop() || "") + " hash=" + JSON.stringify(hash));
    check("单击链接：hash 没被改（点击被拦下）", hash === "", JSON.stringify(hash));
    check("单击链接：没有弹窗被打开", popups.length === 0, "弹窗 " + popups.length + " 个");
  } else {
    check("单击链接：页面里没有可见链接（跳过）", true);
  }

  /* —— 拖出卡片再松开：平移量仍然正确（Ctrl+拖动，兜底路径——按下要落在页面里）——
     先把缩放降回 42% 左右、把卡片挪到视口右半边：从卡片左边缘往左上拖 (-720,-300)，
     起点和终点都要落在窗口里（指针拖出窗口后 Chromium 不再派发原生 move） */
  await zoomDownTo(page, 0.42);
  await panCardToCenter(page, cdp, card.id);
  await page.waitForTimeout(300);
  rect = await frameRect(page, card.id);
  if (rect.left < 680) {
    await dragBlank(page, cdp, Math.round(700 - rect.left), 0);
    rect = await frameRect(page, card.id);
    await page.waitForTimeout(200);
  }
  const pStart = { x: rect.left + 60, y: rect.top + rect.height * 0.5 };
  await focusIframe(page, card.id);
  await ctrlKey(cdp, true);
  const pan2 = await readPan(page);
  await cdpDrag(page, cdp, pStart.x, pStart.y, pStart.x - 720, pStart.y - 300, { mods: 2, steps: 14 });
  await ctrlKey(cdp, false);
  await focusParent(page, cdp);
  await page.waitForTimeout(350);
  const pan3 = await readPan(page);
  check("拖出卡片再松开：平移量 ≈ 鼠标位移（-720,-300 ±2）",
    near(pan3.x - pan2.x, -720, 2) && near(pan3.y - pan2.y, -300, 2),
    "Δ=(" + (pan3.x - pan2.x).toFixed(1) + "," + (pan3.y - pan2.y).toFixed(1) + ")");

  /* —— 真机节奏回归（兜底路径）：3ms 逐条，误差 ≤2、不折返 —— */
  rect = await frameRect(page, card.id);
  if (rect && rect.left + 60 > 0 && rect.top + rect.height * 0.5 > 0 && rect.left + 60 < 1590 && rect.top + rect.height * 0.5 < 890) {
    await focusIframe(page, card.id);
    await ctrlKey(cdp, true);
    const pR0 = await page.evaluate(() => window.画布引擎.view.panX);
    const t0 = await cdpDrag(page, cdp, rect.left + 60, rect.top + rect.height * 0.5, rect.left + 180, rect.top + rect.height * 0.5 + 40, {
      mods: 2, steps: 40, mode: "paced", paceMs: 3, releaseDelay: 400,
    });
    const rc = await readCurve(page, t0, 120, pR0);
    check("节奏回归：卡片兜底路径 3ms 逐条（误差 ≤2、不折返）", Math.abs(rc.err) <= 2 && rc.reversals === 0,
      "误差 " + rc.err.toFixed(2) + "px，折返 " + rc.reversals + "，" + rc.frames + " 帧");
    await ctrlKey(cdp, false);
    await focusParent(page, cdp);
  }

  /* —— 懒加载：平移到远处让这张卡被卸掉，再回到原处，hover / Ctrl+拖动仍工作 —— */
  const totalCards = await page.evaluate(() => document.querySelectorAll('#world .canvas-el[id^="page-"]').length);
  if (totalCards <= 60) {
    check("懒加载卸载 / 重建（卡片共 " + totalCards + " 张，不超过存活上限 60，不会触发卸载，跳过）", true);
  } else {
    await zoomDownTo(page, 0.105);
    if ((await readZoom(page)) < 0.085) {
      await page.click("#zoomIn");
      await page.waitForTimeout(80);
    }
    const jump = await page.evaluate((id) => {
      const el = document.getElementById(id);
      const els = Array.from(document.querySelectorAll('#world .canvas-el[id^="page-"]'));
      const ty = parseFloat(el.style.top) + el.offsetHeight / 2;
      const minY = Math.min(...els.map((e) => parseFloat(e.style.top)));
      const maxY = Math.max(...els.map((e) => parseFloat(e.style.top) + e.offsetHeight));
      const zoneHalf = 900 / window.画布引擎.view.zoom;
      const wantY = ty < (minY + maxY) / 2 ? maxY - zoneHalf + 600 : minY + zoneHalf - 600;
      const vp = document.getElementById("viewport").getBoundingClientRect();
      const z = window.画布引擎.view.zoom;
      const cy = (vp.top + vp.height / 2 - window.画布引擎.view.panY) / z;
      return { dy: Math.round((cy - wantY) * z) };
    }, card.id);
    await dragBlank(page, cdp, 0, jump.dy);
    await page.waitForTimeout(500);
    let evicted = false;
    let segFlip = false;
    for (let i = 0; i < 130 && !evicted; i += 1) {
      evicted = await page.evaluate((id) => {
        const el = document.getElementById(id);
        return !!el && el._lazy === "ph" && !el.querySelector("iframe");
      }, card.id);
      if (!evicted) {
        if (i % 12 === 11) {
          await dragBlank(page, cdp, segFlip ? 380 : -380, segFlip ? -560 : 560);
          segFlip = !segFlip;
        } else {
          await page.waitForTimeout(500);
        }
      }
    }
    check("平移到远处：这张卡的 iframe 被卸掉", evicted);
    await panCardToCenter(page, cdp, card.id);
    const reReady = await waitCardReady(page, card.id, 20000);
    check("回到原处：卡片重新加载完", reReady);
    const reFrame = reReady ? await frameOf(page, card.id) : null;
    check("回到原处：重新拿到 Frame", !!reFrame);
    if (reReady && reFrame) {
      const zoom5 = await readZoom(page);
      rect = await frameRect(page, card.id);
      const hvPt = { x: rect.left + rect.width * 0.5, y: rect.top + rect.height * 0.45 };
      const hv2 = await hoverChecks(page, reFrame, card.id, hvPt.x, hvPt.y, zoom5);
      check("重建后再 hover：:hover 链生效", hv2.hoverCount >= 2 && hv2.atHover, "数量 " + hv2.hoverCount);
      check("重建后 iframe pointer-events=auto", hv2.pe === "auto", hv2.pe);
      rect = await frameRect(page, card.id);
      const press2 = { x: rect.left + rect.width * 0.5, y: rect.top + rect.height * 0.4 };
      await ctrlKey(cdp, true);
      const pan4 = await readPan(page);
      await cdpDrag(page, cdp, press2.x, press2.y, press2.x + 130, press2.y + 90, { mods: 2, steps: 9 });
      await ctrlKey(cdp, false);
      const pan5 = await readPan(page);
      check("重建后再拖动：pan 变化量 ≈ 鼠标位移（130,90 ±2）",
        near(pan5.x - pan4.x, 130, 2) && near(pan5.y - pan4.y, 90, 2),
        "Δ=(" + (pan5.x - pan4.x).toFixed(1) + "," + (pan5.y - pan4.y).toFixed(1) + ")");
    }
  }
}

/* ===== 没带画布桥场景：请求拦截让 画布桥.js 加载失败（先解码网址再匹配，见 isBridgeRequest），
   断言桥确实没加载（无 canvas-* 消息、无桥注入样式），其余一切照旧（新规则仍适用）===== */
async function nobridgeScenario(page, cdp) {
  const opened = await waitFor(page, (p) => p.evaluate(() => document.querySelectorAll('#world .canvas-el[id^="page-"]').length > 0), 20000);
  check("打开后画布有卡片", opened);
  await page.waitForTimeout(400);
  await resetInput(page, cdp);
  await zoomUpTo(page, 0.34);
  const zoomNow = await readZoom(page);
  check("缩放已抬到 34% 以上", zoomNow >= 0.34, (zoomNow * 100).toFixed(1) + "%");
  const card = await findCard(page, cdp);
  check("视口里找到合适的原型卡", !!card, card && card.id);
  if (!card) return;

  /* 桥被拦（或页面没带桥）时要在这里就显出「没有桥」：给够加载时间（拦截失效的话桥会在这
     一秒多里加载完、发 canvas-bridge、iframe 被放开——以前拦截正则匹配不到百分号编码的
     中文网址，这条 pointer-events 断言只在桥消息到达前检查、碰巧通过），再核对三件事：
     iframe 仍是 pointer-events:none、父页面没收到任何 canvas-* 消息、iframe 里没有桥注入的
     style[data-canvas-bridge] */
  await resetMsgCounter(page);
  await page.waitForTimeout(1500);
  const msgTotal = await page.evaluate(() => Object.values(window.__msgCount || {}).reduce((s, n) => s + n, 0));
  const bridgeStyle = await page.evaluate((id) => {
    const el = document.getElementById(id);
    const f = el && el.querySelector("iframe");
    try { return !!(f && f.contentDocument && f.contentDocument.querySelector("style[data-canvas-bridge]")); }
    catch (err) { return "读不到 iframe 文档"; }      /* 同源 http 下不应发生；读不到按「无法确认没有桥」处理 */
  }, card.id);
  const pe = await page.evaluate((id) => {
    const el = document.getElementById(id);
    return getComputedStyle(el.querySelector("iframe")).pointerEvents;
  }, card.id);
  check("画布桥没加载：原型卡 iframe 保持 pointer-events=none", pe === "none", pe);
  check("画布桥确实被拦：等 1.5s 后没有一条 canvas-* 消息、iframe 里没有桥注入的样式",
    msgTotal === 0 && bridgeStyle === false, "canvas-* 消息 " + msgTotal + " 条，桥样式 " + (bridgeStyle === false ? "无" : String(bridgeStyle)));

  /* Ctrl+滚轮落在卡片上（iframe 不收事件，等于落在画布上）：照样缩放 */
  const bp = await blankPoint(page);
  const z0 = await readZoom(page);
  await wheelAt(cdp, bp.x, bp.y, -120, 2);
  await page.waitForTimeout(300);
  const z1 = await readZoom(page);
  const rect = await frameRect(page, card.id);
  const z2 = await readZoom(page);
  await wheelAt(cdp, rect.left + rect.width * 0.5, rect.top + rect.height * 0.4, -120, 2);
  await page.waitForTimeout(300);
  const z3 = await readZoom(page);
  check("Ctrl+滚轮：卡片上的缩放和空白处一致（约 ×1.05）",
    near(z1 / z0, 1.05, 1e-6) && near(z3 / z2, 1.05, 1e-6),
    (z1 / z0).toFixed(8) + " vs " + (z3 / z2).toFixed(8));

  /* 普通滚轮：空白处和卡片上都不缩放（新规则） */
  const z4 = await readZoom(page);
  await wheelAt(cdp, rect.left + rect.width * 0.5, rect.top + rect.height * 0.4, 120, 0);
  await page.waitForTimeout(250);
  const z5 = await readZoom(page);
  check("普通滚轮落在卡片上：不缩放（桥没加载也按新规则）", z5 === z4, (z4 * 100).toFixed(4) + "% → " + (z5 * 100).toFixed(4) + "%");

  /* Ctrl+拖动（按在卡片上，iframe 的 pointer-events 是 none）：平移生效 */
  const rect2 = await frameRect(page, card.id);
  const press = { x: rect2.left + rect2.width * 0.5, y: rect2.top + rect2.height * 0.4 };
  const pan0 = await readPan(page);
  await cdpDrag(page, cdp, press.x, press.y, press.x + 150, press.y + 100, { mods: 2, steps: 10 });
  const pan1 = await readPan(page);
  check("Ctrl+拖动：pan 变化量 ≈ 鼠标位移（150,100 ±2）",
    near(pan1.x - pan0.x, 150, 2) && near(pan1.y - pan0.y, 100, 2),
    "Δ=(" + (pan1.x - pan0.x).toFixed(1) + "," + (pan1.y - pan0.y).toFixed(1) + ")");

  /* 普通拖动：不平移（新规则） */
  const pan2 = await readPan(page);
  await cdpDrag(page, cdp, press.x, press.y, press.x + 150, press.y + 100, { mods: 0, steps: 10 });
  const pan3 = await readPan(page);
  check("普通拖动：不平移（新规则）", near(pan3.x - pan2.x, 0, 0.01) && near(pan3.y - pan2.y, 0, 0.01),
    "Δ=(" + (pan3.x - pan2.x).toFixed(2) + "," + (pan3.y - pan2.y).toFixed(2) + ")");

  /* 原生双击：放大并居中 */
  const zoomBefore = await readZoom(page);
  await page.mouse.dblclick(press.x, press.y);
  await page.waitForTimeout(700);
  const zoomAfter = await readZoom(page);
  check("原生双击：缩放明显变大", zoomAfter > zoomBefore * 1.3,
    (zoomBefore * 100).toFixed(1) + "% → " + (zoomAfter * 100).toFixed(1) + "%");
}

/* ===== 滚动区场景（新规则）===== */
async function scrollScenario(page, cdp) {
  const opened = await waitFor(page, (p) => p.evaluate(() => document.querySelectorAll('#world .canvas-el[id^="page-"]').length > 0), 20000);
  check("打开后画布有卡片", opened);
  await page.waitForTimeout(400);
  await resetInput(page, cdp);
  /* 用哪张卡：项目里有「示例页A」（模板的演示页，列表标了 data-scroll）就用它的列表；
     没有（真实项目）就换一张页面里有能上下滚的滚动区的原型卡（见 findScrollerCard） */
  const demo = await page.evaluate(() => {
    const el = Array.from(document.querySelectorAll('#world .canvas-el[id^="page-"]'))
      .find((e) => !e.dataset.annot && /示例页A/.test(e.dataset.file || ""));
    return el ? { id: el.id } : null;
  });
  let got = null;
  if (demo) {
    await panCardToCenter(page, cdp, demo.id);
    await zoomUpTo(page, 0.5);
    await panCardToCenter(page, cdp, demo.id);
    if (await waitCardReady(page, demo.id, 20000)) {
      const f = await frameOf(page, demo.id);
      const pt = f ? await pickScrollerPoint(page, demo.id, f, "[data-scroll]") : null;
      if (pt) got = { id: demo.id, frame: f, pt: pt };
    }
  }
  if (!got) got = await findScrollerCard(page, null, 0.5);
  check("找到用来做滚动测试的原型卡", !!(got && got.id),
    got ? got.id + (demo && got.id === demo.id ? "（示例页A 的 data-scroll 列表）" : "") : "项目里没有能上下滚的滚动区（这个场景跳过）");
  if (!got) return;
  const frame = got.frame;
  const ready = !!frame && (await page.evaluate((id) => {
    const el = document.getElementById(id);
    return el._lazy === "ready" && !!el.querySelector("iframe");
  }, got.id));
  check("这张卡已加载", ready);
  if (!ready) return;
  const pt = got.pt;
  const zoom = await readZoom(page);
  check("页面里找到滚动区上的落点", !!pt,
    pt ? (pt.tag + " 行程 " + pt.max + "px，页面内 (" + Math.round(pt.x) + "," + Math.round(pt.y) + ")，屏幕 (" + Math.round(pt.sx) + "," + Math.round(pt.sy) + ")") : got.unreachable);
  if (!pt) return;
  check("滚动区在屏幕上够大（高 ≥ 50px）", pt.h * zoom >= 50, (pt.h * zoom).toFixed(0) + "px");
  await markScroller(frame, pt);
  const scrollTopOf = () => scrollerTop(frame);

  /* 普通滚轮落在滚动区上：内容自己滚，画布不动 */
  const z0 = await readZoom(page);
  const p0 = await readPan(page);
  const s0 = await scrollTopOf();
  await page.mouse.move(pt.sx, pt.sy, { steps: 5 });
  await page.waitForTimeout(120);
  await page.mouse.wheel(0, 120);
  await page.waitForTimeout(300);
  const z1 = await readZoom(page);
  const p1 = await readPan(page);
  const s1 = await scrollTopOf();
  check("滚动区上普通滚轮：内容 scrollTop 增长", s1 > s0, s0 + " → " + s1);
  check("滚动区上普通滚轮：画布不动", z1 === z0 && p1.x === p0.x && p1.y === p0.y,
    "Δzoom=" + (z1 - z0).toFixed(6) + " Δpan=(" + (p1.x - p0.x).toFixed(2) + "," + (p1.y - p0.y).toFixed(2) + ")");

  /* 滚到底后再往下滚：什么都不做（画布不平移不缩放，内容停在底部） */
  for (let i = 0; i < 60 && !(await scrollerAtEnd(frame)); i += 1) {
    await page.mouse.wheel(0, 400);
    await page.waitForTimeout(120);
  }
  const sMax = await scrollerTop(frame);
  check("滚动区已滚到底", await scrollerAtEnd(frame), sMax + " / " + (await scrollerMax(frame)));
  const z2 = await readZoom(page);
  const p2 = await readPan(page);
  await page.mouse.wheel(0, 240);
  await page.waitForTimeout(300);
  const z3 = await readZoom(page);
  const p3 = await readPan(page);
  const s2 = await scrollTopOf();
  check("滚到底再往下滚：画布什么都不做", z3 === z2 && p3.x === p2.x && p3.y === p2.y,
    "Δzoom=" + (z3 - z2).toFixed(6) + " Δpan=(" + (p3.x - p2.x).toFixed(2) + "," + (p3.y - p2.y).toFixed(2) + ")");
  check("滚到底再往下滚：内容停在底部", s2 === sMax, "scrollTop " + sMax + " → " + s2);

  /* 滚动区外普通滚轮：什么都不做 */
  const plain = await pickPlainPoint(page, got.id, frame, "[data-test-scroller]");
  check("卡片里找到滚动区之外的点", !!plain, plain && ("页面内 (" + Math.round(plain.x) + "," + Math.round(plain.y) + ")，屏幕 (" + Math.round(plain.sx) + "," + Math.round(plain.sy) + ")"));
  if (plain) {
    const pt2 = { x: plain.sx, y: plain.sy };
    const z4 = await readZoom(page);
    const p4 = await readPan(page);
    await page.mouse.move(pt2.x, pt2.y, { steps: 4 });
    await page.waitForTimeout(80);
    await page.mouse.wheel(0, 120);
    await page.waitForTimeout(250);
    const z5 = await readZoom(page);
    const p5 = await readPan(page);
    check("滚动区外普通滚轮：什么都不做", z5 === z4 && p5.x === p4.x && p5.y === p4.y,
      "Δzoom=" + (z5 - z4).toFixed(6) + " Δpan=(" + (p5.x - p4.x).toFixed(2) + "," + (p5.y - p4.y).toFixed(2) + ")");
  }

  /* 滚动区上 Ctrl+滚轮：缩放、内容不动 */
  const zC0 = await readZoom(page);
  const sC0 = await scrollTopOf();
  await page.mouse.move(pt.sx, pt.sy, { steps: 4 });
  await page.waitForTimeout(80);
  await wheelAt(cdp, pt.sx, pt.sy, -120, 2);
  await page.waitForTimeout(300);
  const zC1 = await readZoom(page);
  const sC1 = await scrollTopOf();
  check("滚动区上 Ctrl+滚轮：缩放约 ×1.05", near(zC1 / zC0, 1.05, 1e-6), (zC1 / zC0).toFixed(8));
  check("滚动区上 Ctrl+滚轮：内容不动", sC1 === sC0, sC0 + " → " + sC1);
}

/* 离 (x, y) 最近的空白点。空白 = 这一点的命中元素在视口里、不在卡片上、也不是界面控件。
   avoid = { x, y, r }：离这个点不足 r 像素的候选不要（给双指手势挑两个分开的点）。
   clear = 候选点离卡片 / 控件至少多远（屏幕像素，默认 16）：触摸找目标带一块接触面积，贴着
   卡片边缘的点会被算到卡片上，所以候选点周围一圈（12 个方向 × 两个距离）也要空白。
   先找留得够远的，凑不出再依次退到一半、只看这一点本身 */
async function blankPointNear(page, x, y, avoid, clear) {
  return page.evaluate((o) => {
    const blank = (px, py) => {
      if (px < 12 || py < 12 || px > window.innerWidth - 12 || py > window.innerHeight - 12) return false;
      if (o.avoid && Math.hypot(px - o.avoid.x, py - o.avoid.y) < o.avoid.r) return false;
      const el = document.elementFromPoint(px, py);
      return !!el && !!el.closest("#viewport") && !el.closest(o.sel);
    };
    const clearAt = (px, py, c) => {
      for (const k of [c / 2, c]) {
        for (let a = 0; a < 360; a += 30) {
          if (!blank(px + k * Math.cos((a * Math.PI) / 180), py + k * Math.sin((a * Math.PI) / 180))) return false;
        }
      }
      return true;
    };
    const ok = (px, py, c) => (c > 0 ? clearAt(px, py, c) : blank(px, py));
    for (const c of [o.clear, o.clear / 2, 0]) {
      if (ok(o.x, o.y, c)) return { x: o.x, y: o.y };
      for (let r = 12; r <= 480; r += 12) {
        for (let a = 0; a < 360; a += 15) {
          const px = Math.round(o.x + r * Math.cos((a * Math.PI) / 180));
          const py = Math.round(o.y + r * Math.sin((a * Math.PI) / 180));
          if (ok(px, py, c)) return { x: px, y: py };
        }
      }
    }
    return null;
  }, { x: Math.round(x), y: Math.round(y), avoid: avoid || null, clear: clear === undefined ? 16 : clear, sel: UI_SEL });
}
/* 卡片页面可见范围里的落点（页面内坐标）：每 24px 网格取一点、逐点命中测试。
     plain / plainClear       非滚动区上的点 / 离分界线够远的非滚动区点
     vscroll / vClear         能上下滚的滚动区上的点 / 离分界线够远的这种点
   「滚动区」的口径同画布桥（SCROLL_LIB：最里层的滚动区、任一轴）：横向滚动条上的点两类都不进——
   手指落在那里页面桥就交给浏览器原生滚动，不能当非滚动区用；也滚不出上下方向的内容。
   「够远」= 周围一圈（8 个方向 × 两个距离）都是同一类，vClear 还要求是同一个滚动区。浏览器给
   触摸找目标时带一块接触面积：离分界线几像素以内的触摸会被算到另一类上，所以触屏手势一律用
   这些点起手。
   可见范围 b = 视口（留 14px 边距）、浏览器窗口与 iframe 矩形的交集，换成页面内坐标 */
async function touchPointsInCard(page, cardId) {
  const frame = await frameOf(page, cardId);
  const r = await frameRect(page, cardId);
  if (!frame || !r) return null;
  const z = await readZoom(page);
  const vp = await page.evaluate(() => {
    const v = document.getElementById("viewport").getBoundingClientRect();
    return { left: Math.max(0, v.left), top: Math.max(0, v.top), right: Math.min(window.innerWidth, v.right), bottom: Math.min(window.innerHeight, v.bottom) };
  });
  const m = 14;
  const b = {
    x0: Math.max(0, (vp.left + m - r.left) / z), y0: Math.max(0, (vp.top + m - r.top) / z),
    x1: Math.min(r.width / z, (vp.right - m - r.left) / z), y1: Math.min(r.height / z, (vp.bottom - m - r.top) / z),
    dPlain: 12 / z, dScroll: 9 / z,           /* 两个「够远」的距离：屏幕 12px / 9px 换算成页面内坐标 */
  };
  if (b.x1 - b.x0 < 40 || b.y1 - b.y0 < 40) return null;
  const lists = await inFrame(frame, `
    const b = a.b;
    const ids = new WeakMap();
    let seq = 0;
    const kind = (x, y) => {                  /* "none" 页面外 / "plain" 非滚动区 / { k: "s1"…, v: 能不能上下滚 } */
      const el = document.elementFromPoint(x, y);
      if (!el) return "none";
      const areas = scrollAreas(el);          /* 最里层的滚动区决定这次触摸归谁 */
      if (!areas.length) return "plain";
      /* 竖向行程不到 10px 的不算「能上下滚的滚动区」：拿它做落点，之后按标记读 scrollTop 时读到的是
         外层另一个滚动区（markScroller 只认行程超过 10px 的），两头的判断就对不上了 */
      if (!ids.has(areas[0].el)) ids.set(areas[0].el, { k: "s" + (seq += 1), v: areas[0].y && areas[0].el.scrollHeight - areas[0].el.clientHeight >= 10 });
      return ids.get(areas[0].el);
    };
    const keyOf = (k) => (typeof k === "string" ? k : k.k);
    const plain = [], vscroll = [];
    for (let y = Math.round(b.y0) + 8; y <= b.y1 - 8; y += 24) {
      for (let x = Math.round(b.x0) + 8; x <= b.x1 - 8; x += 24) {
        const k = kind(x, y);
        if (k === "plain") plain.push({ x: x, y: y });
        else if (k !== "none" && k.v) vscroll.push({ x: x, y: y });
      }
    }
    const clear = (p, d) => {                 /* 周围一圈是不是都还是它自己这一类（同一个滚动区） */
      const want = keyOf(kind(p.x, p.y));
      for (const k of [d / 2, d]) {
        for (let a = 0; a < 360; a += 45) {
          const s = keyOf(kind(p.x + k * Math.cos((a * Math.PI) / 180), p.y + k * Math.sin((a * Math.PI) / 180)));
          if (s !== "none" && s !== want) return false;
        }
      }
      return true;
    };
    return {
      plain, vscroll,
      plainClear: plain.filter((p) => clear(p, b.dPlain)),
      vClear: vscroll.filter((p) => clear(p, b.dScroll)),
    };
  `, { b });
  return Object.assign({ b }, lists);
}
/* 触屏场景用的卡：优先用「页面里有能上下滚的滚动区」的非标注卡（见 scrollerCards），其余的排在
   后面按页面顺序来。逐张摆到视口中间等它加载完——页面里同时找得到离分界线够远的非滚动区落点
   和滚动区落点就用它。缩放取 0.5；页面比视口宽时（小屏）降到刚好放得下整页宽度。
   整个项目都没有滚动区时退回第一张有非滚动区落点的卡（pts.vscroll 为空） */
async function placeTouchCard(page) {
  const vp = await page.evaluate(() => {
    const v = document.getElementById("viewport").getBoundingClientRect();
    return { w: v.width, h: v.height };
  });
  const list = await scrollerCards(page, null);
  let fallback = null;
  for (const id of list.ready.concat(list.rest).slice(0, 80)) {
    const w = await page.evaluate((id) => document.getElementById(id).offsetWidth, id);
    const z = Math.min(0.5, (vp.w - 20) / w);
    await setViewOnCard(page, id, z);
    if (!(await waitCardReady(page, id, 15000))) continue;
    const pts = await touchPointsInCard(page, id);
    if (!pts || !pts.plain.length) continue;
    const got = { id, z, pts };
    if (pts.vClear.length && pts.plainClear.length) return got;
    if (!fallback) fallback = got;
  }
  return fallback;
}

/* ===== 触屏场景（CDP 合成触摸）=====
   桌面尺寸（--touch）：
     空白处   单指平移；双指捏合（收拢 / 张开：比例 = 间距比^0.6、以两指中点为中心）；双指同向移动 = 平移；
              第三根手指落下、移动、抬起都不影响视图
     卡片     单指平移（非滚动区，转发路径）；卡内双指捏合；捏合中抬起一根另一根接着平移（两种先后都有）；
              跨文档捏合（先卡片后空白 / 先空白后卡片）
     滚动区   单指上滑：内容原生滚动、画布不动；滚到头再滑：内容停在底部、画布不动；
              滚动区上的手指 + 空白处 / 同卡非滚动区的手指：捏合照常，列表不滚；
              条目自带 overflow:hidden 盒子的滚动区，单指上滑照样滚内容（夹具，见 injectClippedList）
     双击轻点 滚动区上 / 非滚动区（都是「第一次双击」：先在空白处轻点清掉笔记选中）：
              先发一条 canvas-notes-select（@page、root）再只发一条 canvas-dblclick，
              放大到这张卡（「卡 + 笔记面板」整体取景，卡中心偏左 400×zoom/2）；已有选中时
              再双击轻点只进下一层（一条 select、root=false），不放大；点一下后立刻拖动不放大；
              间隔 600ms 的两次轻点不放大；带抖动（6px）的双击轻点照样放大；空白处双击不变
     规则     轻点卡片不留 hover；点链接不跳转；浏览器没有自己缩放页面、画布页不过卷
     注：原生滚动的惯性在无头浏览器里量不出来（合成的触摸没有速度），这里只断言内容在滚
   小屏（--touch --mobile）：空白处 / 卡片上单指平移、空白处 / 卡内捏合、双击轻点放大、
              滚动区原生滚动、空白处双击不变、浏览器不自己缩放 */
async function touchScenario(page, context, cdp, mobile) {
  const opened = await waitFor(page, (p) => p.evaluate(() => document.querySelectorAll('#world .canvas-el[id^="page-"]').length > 0), 20000);
  check("打开后画布有卡片", opened);
  await page.waitForTimeout(400);
  await resetInput(page, cdp);
  const popups = [];
  context.on("page", (pg) => popups.push(pg));
  const view = () => page.evaluate(() => {
    const E = window.画布引擎;
    return { z: E.view.zoom, px: E.view.panX, py: E.view.panY };
  });
  const vp = await page.evaluate(() => {
    const v = document.getElementById("viewport").getBoundingClientRect();
    return { left: v.left, top: v.top, right: v.right, bottom: v.bottom, w: v.width, h: v.height };
  });
  /* 一次捏合的两条断言：缩放比例 = 间距比^0.6（误差 <5%）、两指中点下的内容不漂移（<4px） */
  const pinched = (name, v0, v1, c, k) => {
    const r = pinchReadings(v0, v1, c, k);
    check("触屏：" + name + "：缩放比例 " + r.expect.toFixed(3) + "（误差 <5%）",
      Math.abs(r.ratio - r.expect) / r.expect < 0.05, "实际比例 " + r.ratio.toFixed(4));
    check("触屏：" + name + "：以两指中点为中心（漂移 <4px）",
      Math.abs(r.driftX) < 4 && Math.abs(r.driftY) < 4, "漂移 (" + r.driftX.toFixed(1) + "," + r.driftY.toFixed(1) + ")px");
  };
  const still = (v0, v1, name) => check(name,
    near(v1.z, v0.z, 1e-9) && near(v1.px - v0.px, 0, 0.01) && near(v1.py - v0.py, 0, 0.01),
    "Δzoom=" + (v1.z - v0.z).toExponential(1) + " Δpan=(" + (v1.px - v0.px).toFixed(2) + "," + (v1.py - v0.py).toFixed(2) + ")");
  const zoomSame = (name, v0, v1) => check(name, near(v1.z, v0.z, 1e-9),
    "Δzoom=" + (v1.z - v0.z).toExponential(1));

  /* —— 空白处：单指拖动 = 平移 —— */
  const D = mobile ? 96 : 120, DY = mobile ? 0 : 40;
  const bp = await blankPointNear(page, vp.left + vp.w * 0.2, vp.top + vp.h * 0.25);
  check("触屏：找到空白点", !!bp, bp && (bp.x + "," + bp.y));
  if (!bp) return;
  const DX = bp.x + D <= vp.right - 12 ? D : -D;
  let v0 = await view();
  await fingerDrag(cdp, bp.x, bp.y, DX, DY, 20);
  let v1 = await view();
  check("触屏：空白处单指拖动平移（" + DX + "," + DY + " ±2）",
    near(v1.px - v0.px, DX, 2) && near(v1.py - v0.py, DY, 2),
    "Δ=(" + (v1.px - v0.px).toFixed(1) + "," + (v1.py - v0.py).toFixed(1) + ")");
  zoomSame("触屏：空白处单指拖动不缩放", v0, v1);

  /* —— 空白处：双指捏合 = 缩放（以两指中点为中心）—— */
  const mid0 = { x: vp.left + vp.w / 2, y: vp.top + vp.h / 2 };
  const spread = mobile ? 50 : 100;
  const fa = await blankPointNear(page, mid0.x - spread, mid0.y - spread / 2);
  const fb = fa ? await blankPointNear(page, mid0.x + spread, mid0.y + spread / 2, { x: fa.x, y: fa.y, r: 60 }) : null;
  check("触屏：找到两个分开的空白点做捏合", !!fb, fa && fb && ((fa.x + "," + fa.y) + " / " + (fb.x + "," + fb.y)));
  if (fa && fb) {
    const c0 = { x: (fa.x + fb.x) / 2, y: (fa.y + fb.y) / 2 };
    v0 = await view();
    const cur = await pinchAt(cdp, fa, fb, mobile ? 1.6 : 0.4, 8);
    v1 = await view();
    pinched(mobile ? "空白处双指张开" : "空白处双指收拢", v0, v1, c0, mobile ? 1.6 : 0.4);
    if (!mobile) {
      v0 = v1;
      await pinchAt(cdp, cur[0], cur[1], 2.2, 8);      /* 从收拢后的位置再张开：不出窗口 */
      v1 = await view();
      pinched("空白处双指张开", v0, v1, c0, 2.2);

      /* —— 双指同向移动 = 平移 —— */
      v0 = await view();
      await twoFingerPan(cdp, fa, fb, 60, 0, 10);
      v1 = await view();
      check("触屏：双指同向移动平移（60 ±2）", near(v1.px - v0.px, 60, 2) && near(v1.py - v0.py, 0, 2),
        "Δ=(" + (v1.px - v0.px).toFixed(1) + "," + (v1.py - v0.py).toFixed(1) + ")");
      zoomSame("触屏：双指同向移动不缩放", v0, v1);

      /* —— 第三根手指：落下、移动、抬起都不影响视图 —— */
      v0 = await view();
      const f1 = finger(1, fa.x, fa.y), f2 = finger(2, fb.x, fb.y);
      const f3 = finger(3, c0.x, Math.min(vp.bottom - 30, c0.y + 120));
      await touchStart(cdp, [f1]);
      await sleep(30);
      await touchStart(cdp, [f1, f2]);
      await sleep(30);
      await touchStart(cdp, [f1, f2, f3]);
      await sleep(30);
      for (let i = 1; i <= 6; i += 1) {
        f3.x -= 10; f3.y -= 8;
        await touchMove(cdp, [f1, f2, f3]);
        await sleep(16);
      }
      await touchEnd(cdp, [f3]);
      await sleep(80);
      v1 = await view();
      still(v0, v1, "触屏：第三根手指落下、移动、抬起，视图不变");
      await touchEnd(cdp, []);
      await sleep(300);
    }
  }

  /* —— 卡片：选一张有滚动区、也有非滚动区的原型卡，摆到视口中间 —— */
  const card = await placeTouchCard(page);
  check("触屏：找到原型卡并摆到视口里", !!card, card && (card.id + "，缩放 " + card.z.toFixed(3)));
  if (!card) return;
  const frame = await frameOf(page, card.id);
  check("触屏：拿到卡片的 Frame", !!frame);
  if (!frame) return;
  const zc = card.z;
  const hasScroller = !!(card.pts && card.pts.vscroll.length);   /* 这张卡的页面里有没有能上下滚的滚动区 */
  /* 把卡摆到缩放 z（顺带重置视图），重算落点（页面内坐标 + 屏幕坐标），一律取离分界线够远的点：
     P 靠近页面中部的非滚动区点；Q 离 P 最远的非滚动区点（张开 1.8 倍后两指仍在可见范围里）；
     S 滚动区上偏下的点（给上滑留出距离） */
  const layout = async (z) => {
    await setViewOnCard(page, card.id, z);
    const q = await touchPointsInCard(page, card.id);
    const r = await frameRect(page, card.id);
    if (!q || !q.plain.length || !r) return null;
    const zz = await readZoom(page);
    /* 换算成屏幕坐标，在父文档里复核一遍：只留确实落在这张卡 iframe 上的点（没被界面控件或别的卡盖住） */
    const b = q.b, m = 8;
    const toScr = (p) => ({ x: r.left + p.x * zz, y: r.top + p.y * zz });
    const keep = async (list) => {
      const ok = await pointsOnCard(page, card.id, list.map(toScr));
      return list.filter((p, i) => ok[i]);
    };
    const plainAll = await keep(q.plain), plainClear = await keep(q.plainClear);
    const vAll = await keep(q.vscroll), vClear = await keep(q.vClear);
    const pool = plainClear.length ? plainClear : plainAll;      /* 一律取离分界线够远的点 */
    const spool = vClear.length ? vClear : vAll;
    if (!pool.length) return null;
    const all = pool.concat(spool);
    const cx = all.reduce((s, p) => s + p.x, 0) / all.length;
    const cy = all.reduce((s, p) => s + p.y, 0) / all.length;
    const d2 = (p, x, y) => (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y);
    const P = pool.reduce((a, p) => (d2(p, cx, cy) < d2(a, cx, cy) ? p : a));
    const inside = (p) => p.x >= b.x0 + m && p.x <= b.x1 - m && p.y >= b.y0 + m && p.y <= b.y1 - m;
    /* Q：离 P 最远的非滚动区点。两指张开 1.8 倍后的位置先要求仍在这张卡看得见的范围里；
       页面上的非滚动区太小时（手机页只有顶栏 / 底栏不是滚动区）退一步：只要求不出浏览器窗口——
       触摸事件始终派发给起手时所在的文档，手指张到卡片外面，这次捏合仍是从这张卡起的 */
    const win = page.viewportSize();
    const inWin = (s) => s.x >= 14 && s.y >= 14 && s.x <= win.width - 14 && s.y <= win.height - 14;
    const spread = (p, q, u) => { const mid = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }; return { x: mid.x + (u.x - mid.x) * 1.8, y: mid.y + (u.y - mid.y) * 1.8 }; };
    const far = pool.filter((p) => Math.hypot(p.x - P.x, p.y - P.y) * zz >= 80).sort((a, c) => d2(c, P.x, P.y) - d2(a, P.x, P.y));
    let Q = null;
    for (const strict of [true, false]) {
      for (const p of far) {
        const a1 = spread(P, p, P), a2 = spread(P, p, p);
        if (strict ? inside(a1) && inside(a2) : inWin(toScr(a1)) && inWin(toScr(a2))) { Q = p; break; }
      }
      if (Q) break;
    }
    let S = null;
    if (spool.length) {
      const scx = spool.reduce((s, p) => s + p.x, 0) / spool.length;
      const sorted = spool.slice().sort((a, c) => a.y - c.y);
      S = sorted.slice(Math.floor((sorted.length * 2) / 3)).reduce((a, p) => (Math.abs(p.x - scx) < Math.abs(a.x - scx) ? p : a));
    }
    return { z: zz, rect: r, b: b, P, Q, S, ps: toScr(P), qs: Q ? toScr(Q) : null, ss: S ? toScr(S) : null };
  };
  const hasQ = (name) => {
    const ok = !!(L && L.qs);
    if (!ok) check(name, false, L ? "页面里没找到两个分开的非滚动区点" : "页面里没找到非滚动区的点");
    return ok;
  };
  /* 第一次双击轻点的取景期望：同主场景，「卡 + 笔记面板」整体取景（fitWithAside） */
  const cardFit = () => fitWithAside(page, card.id);
  /* 双击轻点后的卡片中心偏移期望：卡中心偏左 400×zoom/2、垂直居中（cardCenterOffset） */
  const cardOffset = () => cardCenterOffset(page, card.id);
  let L = await layout(zc);
  check("触屏：页面里找到非滚动区的点", !!(L && L.ps), L && L.ps && ("页面内 (" + L.P.x + "," + L.P.y + ")"));
  /* 触屏没有 hover 的对照值：触摸之前这张卡的阴影、层级，和快捷键提示的透明度。
     卡片浮起、快捷键提示、缩放按钮的悬停反馈包在 (hover: hover) 里：能悬停的设备（鼠标 /
     触控板）上才有，触屏上即使浏览器把元素链标成了 :hover 也不生效 */
  const cardStyles = () => page.evaluate((id) => {
    const card = document.getElementById(id);
    const hint = document.querySelector(".kbd-hint");
    return {
      hovered: card.matches(":hover"),
      shadow: getComputedStyle(card.querySelector(".design-page")).boxShadow,
      z: getComputedStyle(card).zIndex,
      hint: hint ? getComputedStyle(hint).opacity : "无",
      hoverCapable: matchMedia("(hover: hover)").matches,
    };
  }, card.id);
  const baseStyle = await cardStyles();
  const noHoverStyle = async (name) => {
    const s = await cardStyles();
    if (baseStyle.hoverCapable) { check(name + "（当前环境 (hover: hover) 为真，跳过）", true); return; }
    const same = s.shadow === baseStyle.shadow && s.z === baseStyle.z && s.hint === baseStyle.hint;
    check(name, same, (s.hovered ? "卡片在 :hover 链上，" : "") + "阴影" + (s.shadow === baseStyle.shadow ? "没变" : "变了") +
      "，层级 " + baseStyle.z + " → " + s.z + "，提示透明度 " + baseStyle.hint + " → " + s.hint);
  };

  /* —— 触屏没有 hover（非滚动区）：页面桥拦下 touchstart，浏览器不再派发兼容鼠标事件，
     轻点前后页面里都没有 :hover 元素，卡片也不在 :hover 上 —— */
  if (L) {
    const hov0 = await frame.evaluate(() => document.querySelectorAll(":hover").length);
    await touchTap(cdp, L.ps.x, L.ps.y, 1);
    const hov1 = await frame.evaluate(() => document.querySelectorAll(":hover").length);
    const hovCard = await page.evaluate((id) => document.getElementById(id).matches(":hover"), card.id);
    check("触屏：轻点卡片（非滚动区）不留 hover", hov0 === 0 && hov1 === 0 && !hovCard,
      "轻点前 / 后页面里 :hover 元素 " + hov0 + " / " + hov1 + " 个，卡片" + (hovCard ? "在" : "不在") + " :hover");
  }

  /* —— 卡片（非滚动区）：单指拖动 = 平移（转发路径）—— */
  if (L) {
    const dx = L.ps.x + D <= vp.right - 12 ? D : -D;
    v0 = await view();
    await fingerDrag(cdp, L.ps.x, L.ps.y, dx, 0, 20);
    v1 = await view();
    check("触屏：卡片上单指拖动平移（转发路径，" + dx + " ±2）",
      near(v1.px - v0.px, dx, 2) && near(v1.py - v0.py, 0, 2),
      "Δ=(" + (v1.px - v0.px).toFixed(1) + "," + (v1.py - v0.py).toFixed(1) + ")");
    zoomSame("触屏：卡片上单指拖动不缩放", v0, v1);
  }

  /* —— 卡片内：双指捏合（两根手指都在这张卡的非滚动区）—— */
  L = await layout(zc);
  if (hasQ("触屏：卡片内双指张开：缩放比例")) {
    const c = { x: (L.ps.x + L.qs.x) / 2, y: (L.ps.y + L.qs.y) / 2 };
    v0 = await view();
    await pinchAt(cdp, L.ps, L.qs, 1.8, 8);
    v1 = await view();
    pinched("卡片内双指张开", v0, v1, c, 1.8);
  }

  if (!mobile) {
    /* —— 捏合中抬起一根，另一根接着平移（先抬第一根 / 先抬第二根）—— */
    for (const which of ["first", "second"]) {
      L = await layout(zc);
      const name = "触屏：捏合中抬起" + (which === "first" ? "第一根" : "第二根") + "，另一根接着平移";
      if (!hasQ(name)) continue;
      v0 = await view();
      const cur = await pinchAt(cdp, L.ps, L.qs, 1.3, 6, which);
      const vMid = await view();
      const rest = which === "first" ? cur[1] : cur[0];
      const mv = which === "first" ? { x: 80, y: 40 } : { x: -80, y: 0 };
      for (let i = 1; i <= 8; i += 1) {
        await touchMove(cdp, [finger(rest.id, rest.x + (mv.x * i) / 8, rest.y + (mv.y * i) / 8)]);
        await sleep(16);
      }
      await touchEnd(cdp, []);
      await sleep(400);
      v1 = await view();
      check(name + "（" + mv.x + "," + mv.y + " ±2）",
        near(v1.px - vMid.px, mv.x, 2) && near(v1.py - vMid.py, mv.y, 2),
        "Δ=(" + (v1.px - vMid.px).toFixed(1) + "," + (v1.py - vMid.py).toFixed(1) + ")");
      zoomSame("触屏：抬起后剩下的一根只平移、不再缩放", vMid, v1);
    }

    /* —— 跨文档捏合：一根在卡片里、一根在画布空白处（两种先后顺序）—— */
    for (const [order, k] of [["先卡片后空白", 1.8], ["先空白后卡片", 1.6]]) {
      L = await layout(zc);
      const nb = L ? await blankPointNear(page, vp.left + vp.w * 0.12, vp.top + vp.h * 0.75) : null;
      const name = "跨文档捏合（" + order + "）";
      if (!nb) { check("触屏：" + name + "：缩放比例", false, "没找到空白点"); continue; }
      const c = { x: (L.ps.x + nb.x) / 2, y: (L.ps.y + nb.y) / 2 };
      v0 = await view();
      if (order === "先卡片后空白") await pinchAt(cdp, L.ps, nb, k, 8);
      else await pinchAt(cdp, nb, L.ps, k, 8);
      v1 = await view();
      pinched(name, v0, v1, c, k);
    }
  }

  /* —— 滚动区：单指上滑 = 内容滚动（浏览器原生，带惯性）、画布不动 —— */
  L = await layout(zc);
  if (hasScroller) {
    check("触屏：页面里找到滚动区上的点", !!(L && L.ss), L && L.ss && ("页面内 (" + L.S.x + "," + L.S.y + ")"));
  } else {
    check("触屏：项目里没有能上下滚的滚动区（原生滚动、滚动区上的双击轻点、带滚动区手指的捏合这几条跳过）", true);
  }
  if (L && L.ss) {
    const up = mobile ? 60 : 96;
    const swipeUp = async (x, y) => {
      await touchStart(cdp, [finger(1, x, y)]);
      for (let i = 1; i <= 8; i += 1) {
        await touchMove(cdp, [finger(1, x, y - (up * i) / 8)]);
        await sleep(16);
      }
      await touchEnd(cdp, []);
      await sleep(500);
    };
    const listToTop = () => frame.evaluate(() => {
      const el = document.querySelector("[data-test-scroller]");
      if (el) el.scrollTop = 0;
    });
    await markScroller(frame, L.S);
    let t0 = await scrollerTop(frame);
    v0 = await view();
    await swipeUp(L.ss.x, L.ss.y);
    v1 = await view();
    const t1 = await scrollerTop(frame);
    check("触屏：滚动区上单指上滑，内容滚动（浏览器原生）", t1 > t0,
      "scrollTop " + t0 + " → " + t1 + "（最大 " + (await scrollerMax(frame)) + "）");
    still(v0, v1, "触屏：滚动区上单指上滑，画布不动");

    /* 滚到头再往上滑：内容停在底部（不过卷）、画布不动 */
    await scrollerToEnd(frame);
    const tEnd = await scrollerTop(frame);
    v0 = await view();
    await swipeUp(L.ss.x, L.ss.y);
    v1 = await view();
    const tEnd2 = await scrollerTop(frame);
    check("触屏：滚动区滚到头再滑，内容停在底部",
      tEnd >= (await scrollerMax(frame)) - 1 && tEnd2 === tEnd, "scrollTop " + tEnd + " → " + tEnd2);
    still(v0, v1, "触屏：滚动区滚到头再滑，画布不动");

    /* —— 回归：条目自带 overflow:hidden 盒子的滚动区，单指上滑照样滚内容（见 injectClippedList）—— */
    const clip = await injectClippedList(page, card.id, frame);
    check("触屏：夹具：滚动区的条目带 overflow:hidden 盒子，落点在盒子上", !!(clip && clip.ready), clip ? clip.info : "这张卡在屏幕上太小，放不下夹具");
    if (clip && clip.ready) {
      await clip.reset();
      v0 = await view();
      await swipeUp(clip.sx, clip.sy);
      v1 = await view();
      const tq = await clip.top();
      check("触屏：条目带 overflow:hidden 盒子的滚动区：单指上滑照样滚内容（浏览器原生）", tq > 0, "scrollTop 0 → " + tq + "（最大 " + clip.max + "）");
      still(v0, v1, "触屏：条目带 overflow:hidden 盒子的滚动区：单指上滑时画布不动");
    }
    if (clip) await clip.remove();

    if (!mobile) {
      /* 一根手指在滚动区上、一根在画布空白处：捏合照常，列表不滚 */
      await listToTop();
      L = await layout(zc);
      await markScroller(frame, L.S);
      const nb = await blankPointNear(page, vp.left + vp.w * 0.12, vp.top + vp.h * 0.75);
      const name = "滚动区上的手指 + 空白处手指捏合";
      if (nb) {
        let tA = await scrollerTop(frame);
        v0 = await view();
        await pinchAt(cdp, L.ss, nb, 1.5, 8);
        v1 = await view();
        pinched(name, v0, v1, { x: (L.ss.x + nb.x) / 2, y: (L.ss.y + nb.y) / 2 }, 1.5);
        check("触屏：捏合期间列表不滚", (await scrollerTop(frame)) === tA, "scrollTop " + tA + " → " + (await scrollerTop(frame)));
      } else check("触屏：" + name + "：缩放比例", false, "没找到空白点");

      /* 一根手指在滚动区上、另一根落在同一张卡的非滚动区：捏合照常 */
      await listToTop();
      L = await layout(zc);
      await markScroller(frame, L.S);
      const name2 = "滚动区上的手指 + 同卡非滚动区手指捏合";
      if (hasQ("触屏：" + name2 + "：缩放比例")) {
        const tA = await scrollerTop(frame);
        v0 = await view();
        await pinchAt(cdp, L.ss, L.ps, 1.5, 8);
        v1 = await view();
        pinched(name2, v0, v1, { x: (L.ss.x + L.ps.x) / 2, y: (L.ss.y + L.ps.y) / 2 }, 1.5);
        check("触屏：捏合期间列表不滚（同卡）", (await scrollerTop(frame)) === tA, "scrollTop " + tA + " → " + (await scrollerTop(frame)));
      }
    }
  }

  /* —— 单指双击卡片 = 放大到这张卡（滚动区上、非滚动区都一样；笔记区新语义：这是「第一次
     双击」——每次先在空白处轻点一下清掉选中，断言 state() 为 null 后再双击轻点：先发一条
     canvas-notes-select（@page、root）再只发一条 canvas-dblclick，按「卡 + 笔记面板」整体
     取景居中）—— 双击前的缩放：小屏上「取景值」很小（卡片是横向的），起点要更低才看得出放大 */
  const zt = mobile ? 0.12 : 0.3;
  /* 点击计数：window 上的监听和页面桥在同一个节点（拦不住它），数浏览器合成了几次 click；
     body 上的监听数页面内部收到几次——页面桥在捕获阶段拦下点击，页面内部应该收不到 */
  await frame.evaluate(() => {
    window.__clk = { win: 0, body: 0 };
    window.addEventListener("click", () => { window.__clk.win += 1; }, true);
    document.body.addEventListener("click", () => { window.__clk.body += 1; }, true);
  });
  for (const [where, key] of (hasScroller ? [["滚动区上", "S"], ["非滚动区", "P"]] : [["非滚动区", "P"]])) {
    L = await layout(zt);
    if (!L || (key === "S" && !L.ss)) { check("触屏：" + where + "双击轻点：放大到这张卡（取景值）", false, "没找到落点"); continue; }
    const t = key === "S" ? L.ss : L.ps;
    check("触屏：" + where + "双击轻点前空白处轻点：笔记选中被清掉", await clearNotesSelTouch(page, cdp),
      "window.画布笔记.state() 应为 null");
    const za = await readZoom(page);
    const fit = await cardFit();
    await resetMsgCounter(page);
    await touchTap(cdp, t.x, t.y, 2);
    await page.waitForTimeout(500);
    const zb = await readZoom(page);
    const msgs = await readMsgCounter(page, "canvas-dblclick");
    const off = await cardOffset();
    const msgsT = firstDblclickMsgs(await readMsgLog(page));
    check("触屏：" + where + "双击轻点：放大到这张卡（取景值，卡+笔记面板整体取景）", zb > za && near(zb, fit, 0.02),
      (za * 100).toFixed(1) + "% → " + (zb * 100).toFixed(1) + "%（取景 " + (fit * 100).toFixed(1) + "%）");
    check("触屏：" + where + "双击轻点：先发一条 canvas-notes-select（@page、root）再只发一条 canvas-dblclick", msgsT.ok, msgsT.detail);
    check("触屏：" + where + "双击轻点：卡 + 笔记面板整体居中（卡中心偏左 400×zoom/2，垂直居中）",
      near(off.dx, -200 * zb, 8) && Math.abs(off.dy) < 20,
      "偏移 (" + off.dx.toFixed(0) + "," + off.dy.toFixed(0) + ")px，期望 x ≈ " + Math.round(-200 * zb) + "px");
    if (key === "S") {
      /* 滚动区上的轻点不拦 touchstart（原生滚动），浏览器会合成 click：页面内部不能收到 */
      const clk = await frame.evaluate(() => window.__clk);
      check("触屏：滚动区上的轻点，点击到不了页面内部", clk.body === 0,
        "浏览器合成 click " + clk.win + " 次，页面内部收到 " + clk.body + " 次");
      /* 这次轻点拦不掉，浏览器照常派发兼容鼠标事件、把这条链标成 :hover；
       悬停效果在触屏上不生效（见 noHoverStyle 的说明） */
      await noHoverStyle("触屏：滚动区上轻点后，卡片和快捷键提示没有 hover 样式");
    }
  }

  /* —— 已有选中时再双击轻点：页面进到鼠标下的下一层，只发一条 canvas-notes-select（root=false），
     不发 canvas-dblclick、不再放大（用上一条双击轻点留下的整页选中）—— */
  L = await layout(zt);
  const selNow = await page.evaluate(() => {
    const s = window.画布笔记 && window.画布笔记.state();
    return s ? s.key : null;
  });
  const epT = L && selNow !== null ? await pickElementPoint(page, card.id, frame) : null;
  if (L && epT) {
    const za = await readZoom(page);
    await resetMsgCounter(page);
    await touchTap(cdp, epT.sx, epT.sy, 2);
    await page.waitForTimeout(500);
    const zb = await readZoom(page);
    const logT2 = await readMsgLog(page);
    const selT2 = logT2.filter((m) => m.type === "canvas-notes-select");
    const dblT2 = logT2.filter((m) => m.type === "canvas-dblclick");
    check("触屏：已有选中时再双击轻点：不再放大", zb === za, (za * 100).toFixed(2) + "% → " + (zb * 100).toFixed(2) + "%");
    check("触屏：已有选中时再双击轻点：只发一条 canvas-notes-select（root=false）且不发 canvas-dblclick",
      selT2.length === 1 && selT2[0].root === 0 && dblT2.length === 0,
      "select " + selT2.length + " 条（root=" + (selT2[0] ? selT2[0].root : "-") + "），dblclick " + dblT2.length + " 条");
  } else {
    const why = !L ? "没找到落点" : (selNow === null ? "上一条双击轻点没有留下笔记选中" : "页面上没找到命中真实元素的落点");
    check("触屏：已有选中时再双击轻点：不再放大", false, why);
    check("触屏：已有选中时再双击轻点：只发一条 canvas-notes-select（root=false）且不发 canvas-dblclick", false, why);
  }

  /* —— 点一下后立刻拖动：不算双击，不放大 —— */
  L = await layout(zt);
  if (L) {
    const za = await readZoom(page);
    await touchStart(cdp, [finger(1, L.ps.x, L.ps.y)]);
    await sleep(40);
    await touchEnd(cdp, []);
    await sleep(90);
    await touchStart(cdp, [finger(1, L.ps.x, L.ps.y)]);
    for (let i = 1; i <= 8; i += 1) {
      await touchMove(cdp, [finger(1, L.ps.x + 12 * i, L.ps.y)]);
      await sleep(16);
    }
    await touchEnd(cdp, []);
    await sleep(600);
    const zb = await readZoom(page);
    check("触屏：点一下后立刻拖动：不放大", zb === za, (za * 100).toFixed(2) + "% → " + (zb * 100).toFixed(2) + "%");
  }

  /* —— 真机的手指轻点会抖几个像素（合成的触摸没有抖动，这里手动加）：带抖动的双击轻点照样放大
     （这是「第一次双击」：每次先在空白处轻点清掉笔记选中，按「卡 + 笔记面板」的取景值断言）；
     第一下挪过了「干净轻点」的上限（24px）才是平移，不放大 —— */
  for (const [name, d1, d2, zooms] of [["第一下抖 6px", [6, 2], [0, 0], true], ["第二下抖 6px", [0, 0], [5, -4], true], ["第一下滑 40px", [40, 10], [0, 0], false]]) {
    L = await layout(zt);
    if (!L) { check("触屏：双击轻点" + name + "：" + (zooms ? "照样放大到这张卡（取景值）" : "不放大"), false, "没找到落点"); continue; }
    const za = await readZoom(page), pa = await readPan(page);
    if (zooms) {
      check("触屏：双击轻点" + name + "前空白处轻点：笔记选中被清掉", await clearNotesSelTouch(page, cdp),
        "window.画布笔记.state() 应为 null");
    }
    const driftTap = async (dx, dy) => {
      await touchStart(cdp, [finger(1, L.ps.x, L.ps.y)]);
      for (let i = 1; i <= 3; i += 1) {
        await touchMove(cdp, [finger(1, L.ps.x + (dx * i) / 3, L.ps.y + (dy * i) / 3)]);
        await sleep(20);
      }
      await touchEnd(cdp, []);
    };
    await driftTap(d1[0], d1[1]);
    await sleep(110);
    await driftTap(d2[0], d2[1]);
    await page.waitForTimeout(600);
    const zb = await readZoom(page), pb = await readPan(page);
    const moved = Math.hypot(pb.x - pa.x, pb.y - pa.y);
    if (zooms) {
      const fit = await cardFit();
      check("触屏：双击轻点" + name + "：照样放大到这张卡（取景值）", near(zb, fit, 0.02) && Math.abs(zb - za) > 1e-9,
        (za * 100).toFixed(1) + "% → " + (zb * 100).toFixed(1) + "%（取景 " + (fit * 100).toFixed(1) + "%）");
    } else {
      check("触屏：双击轻点" + name + "（算平移）：不放大", zb === za && moved > 30,
        (za * 100).toFixed(2) + "% → " + (zb * 100).toFixed(2) + "%，画布位移 " + moved.toFixed(0) + "px");
    }
  }

  /* —— 间隔 600ms 以上的两次轻点：不放大 —— */
  L = await layout(zt);
  if (L) {
    const za = await readZoom(page);
    await touchTap(cdp, L.ps.x, L.ps.y, 1);     /* touchTap 结尾等 600ms */
    await touchTap(cdp, L.ps.x, L.ps.y, 1);
    const zb = await readZoom(page);
    check("触屏：间隔 600ms 以上的两次轻点：不放大", zb === za, (za * 100).toFixed(2) + "% → " + (zb * 100).toFixed(2) + "%");
  }

  /* —— 空白处双击：不变 —— */
  const bb = await blankPointNear(page, vp.left + vp.w / 2, vp.top + vp.h * 0.1);
  if (bb) {
    v0 = await view();
    await touchTap(cdp, bb.x, bb.y, 2);
    still(v0, await view(), "触屏：空白处双击：不变");
  } else check("触屏：空白处双击：不变", false, "没找到空白点");

  /* —— 点链接不跳转（点击全部拦在页面桥）——
     取页面可见范围里第一个「中心没被盖住、换算到屏幕后落在这张卡 iframe 上」的链接 */
  L = await layout(zc);
  if (L) {
    const links = await frame.evaluate((b) => {
      const out = [];
      for (const a of document.querySelectorAll("a[href]")) {
        const r = a.getBoundingClientRect();
        if (r.width < 10 || r.height < 8) continue;
        const x = r.left + r.width / 2, y = r.top + r.height / 2;
        if (x < b.x0 || y < b.y0 || x > b.x1 || y > b.y1) continue;
        const top = document.elementFromPoint(x, y);
        if (top && top.closest("a[href]")) out.push({ x: x, y: y });
      }
      return out.slice(0, 200);
    }, L.b);
    let link = null;
    for (const l of links) {
      const s = { x: L.rect.left + l.x * L.z, y: L.rect.top + l.y * L.z };
      if (await pointOnCard(page, card.id, s.x, s.y)) { link = s; break; }
    }
    if (link) {
      const url0 = frame.url();
      await touchTap(cdp, link.x, link.y, 1);
      const hash = await frame.evaluate(() => location.hash);
      check("触屏：点卡片里的链接：地址和 hash 不变、没有弹窗",
        frame.url() === url0 && hash === "" && popups.length === 0,
        (url0.split("/").pop() || "") + " hash=" + JSON.stringify(hash) + " 弹窗 " + popups.length + " 个");
    } else {
      check("触屏：点卡片里的链接（页面里没有可见链接，跳过）", true);
    }
  }

  /* —— 浏览器自己没有缩放页面、画布页不过卷 —— */
  const vv = await page.evaluate(() => ({
    scale: window.visualViewport.scale, ox: window.visualViewport.offsetLeft, oy: window.visualViewport.offsetTop,
    sx: window.scrollX, sy: window.scrollY,
  }));
  const iScale = await frame.evaluate(() => window.visualViewport.scale);
  check("触屏：浏览器没有自己缩放页面", vv.scale === 1 && iScale === 1,
    "visualViewport.scale 画布页 " + vv.scale + " / 卡片页 " + iScale);
  check("触屏：画布页不过卷", vv.ox === 0 && vv.oy === 0 && vv.sx === 0 && vv.sy === 0,
    "visualViewport 偏移 (" + vv.ox + "," + vv.oy + ")，滚动 (" + vv.sx + "," + vv.sy + ")");
}

/* --nobridge 的请求拦截判定：请求网址里中文是百分号编码的（…/资源/%E7%94%BB%E5%B8%83%E6%A1%A5.js），
   直接拿中文正则匹配整个网址匹配不到——桥照常加载，这个场景以前一直假通过。
   这里先把 pathname 解码再判断，编码 / 未编码两种写法都认 */
function isBridgeRequest(u) {
  const p = u.pathname || "";
  let decoded = p;
  try { decoded = decodeURIComponent(p); } catch (err) { /* 保留原样 */ }
  return /画布桥\.js$/.test(decoded) || /画布桥\.js$/.test(p);
}

/* ===== 入口 ===== */
(async () => {
  const argv = process.argv.slice(2);
  const root = path.resolve(argv.find((a) => !a.startsWith("--")) || ".");
  const useFile = argv.includes("--file");
  const scrollMode = argv.includes("--scroll");
  const nobridgeMode = argv.includes("--nobridge");
  const touchMode = argv.includes("--touch");
  const mobileMode = argv.includes("--mobile");
  if (!fs.existsSync(path.join(root, "index.html"))) {
    console.error("项目目录里没有 index.html：" + root);
    process.exit(1);
  }
  /* 新引擎会加载 笔记/笔记清单.js（同步脚本生成的可选清单，见 index.html 的引用）：
     老项目没有这个文件时会 404，引擎照常工作——这种项目的 404 加进白名单；
     项目里存在这个文件时不白名单（出现了 404 要报） */
  const notesManifestMissing = !fs.existsSync(path.join(root, "笔记", "笔记清单.js"));
  const browser = await chromium.launch({ headless: true });
  const errors = [];
  let server = null;
  let context = null;
  let page = null;
  try {
    const ctxOpts = { viewport: mobileMode ? { width: 390, height: 844 } : { width: 1600, height: 900 } };
    if (touchMode) ctxOpts.hasTouch = true;
    if (mobileMode) ctxOpts.isMobile = true;
    if (useFile) {
      context = await browser.newContext(ctxOpts);
      page = await context.newPage();
      watchErrors(page, errors, { notesManifestMissing });   /* 导航前就挂上：加载期间的错误（模块 404、语法错误）也要抓 */
      await page.goto("file:///" + root.replace(/\\/g, "/") + "/index.html", { waitUntil: "domcontentloaded" });
    } else {
      /* 随机端口偶尔落在 Chromium 禁用端口上：listenSafePort（serve.js 的公共函数）
         挑端口时就对照禁用清单避开；万一 goto 还是撞上 ERR_UNSAFE_PORT，
         就关掉服务和上下文换端口重来（最多 4 次）。
         --nobridge 用请求拦截让 画布桥.js 加载失败（等于页面没带桥），
         拦截要在导航前挂上；请求网址里中文是百分号编码的，先解码再匹配（isBridgeRequest） */
      for (let attempt = 0; attempt < 4; attempt += 1) {
        server = createStaticServer(root);
        const port = await listenSafePort(server);
        context = await browser.newContext(ctxOpts);
        if (nobridgeMode) await context.route(isBridgeRequest, (r) => r.abort());
        page = await context.newPage();
        watchErrors(page, errors, { nobridge: nobridgeMode, notesManifestMissing });   /* 导航前就挂上，同上 */
        try {
          await page.goto("http://127.0.0.1:" + port + "/index.html", { waitUntil: "domcontentloaded" });
          break;
        } catch (err) {
          page.removeAllListeners("console").removeAllListeners("pageerror");
          await context.close().catch(() => {});
          context = null;
          page = null;
          server.close();
          server = null;
          if (String(err).indexOf("ERR_UNSAFE_PORT") < 0 || attempt === 3) throw err;
        }
      }
    }
    const cdp = await context.newCDPSession(page);
    if (scrollMode) await scrollScenario(page, cdp);
    else if (nobridgeMode) await nobridgeScenario(page, cdp);
    else if (touchMode) await touchScenario(page, context, cdp, mobileMode);
    else await mainScenario(page, context, cdp, useFile);
    await page.waitForTimeout(400);
    /* 白名单：测试项目自带、与引擎 / 画布桥无关的已知无害错误——
       原型页引用的装饰图片 robot-avatar.png 在项目里本来就没有（真实原型项目同样缺），404 不算失败 */
    const knownBenign = (msg) => /robot-avatar\.png/i.test(msg);
    const realErrors = errors.filter((msg) => !knownBenign(msg));
    check("控制台没有报错", realErrors.length === 0,
      realErrors.length ? realErrors[0].slice(0, 140) : (errors.length ? "已知无害 " + errors.length + " 条（项目缺图 404）" : ""));
    await context.close();
  } finally {
    await browser.close().catch(() => {});
    if (server) server.close();
  }
  const bad = results.filter((r) => !r.ok).length;
  console.log(bad ? "有 " + bad + " 条断言失败（共 " + results.length + " 条）" : "全部 " + results.length + " 条断言通过");
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error("脚本异常：", e); process.exit(1); });
