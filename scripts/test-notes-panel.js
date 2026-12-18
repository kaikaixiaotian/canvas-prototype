/* 笔记面板是页卡的附属部分：跟着画布一起缩放、和页卡等高、不挪动固定界面
   （2026-12-18 看过「挪出画布层、改成屏幕尺寸」的实际效果后定的口径；重构方案第 9 节
   交互用例 26 按这个口径查）。
   用法：node scripts/test-notes-panel.js（不带参数：固定用 corpus/notes-demo，临时副本固定在
   out/test-notes-panel/，每次整目录重建）
   在项目的临时副本里跑：真本地服务（随机端口）+ 无头 Chromium。查什么：
     1. 几何随缩放：面板在画布层（#world 里、position: absolute）。三档视口各双击打开一次，
        之后用缩放按钮放大、缩小——任何缩放下都是：面板顶 = 页面区顶、面板高 = 页面区高、
        面板左 = 页面区右缘、面板屏幕宽 = 面板画布宽 × 缩放、正文字号 15（画布坐标，
        屏幕上就是 15 × 缩放）。面板跟着页卡一起缩放，始终和它等高。
     2. 双击打开后「页卡 + 面板」整体取景：页面区完整在视口里，面板右缘不出视口，两者不重叠。
     3. 固定界面不挪位：右上角操作行（拼清单 / 拼页面 / 导出 / 清单）、缩放控件、左上角一行
        （目录 / 原型）——面板开着和关着的位置一模一样（四档视口都查）；没有避让标记；
        入口浮在面板之上、点得到。
     4. 1024 窄视口：取景后页卡和面板仍在视口里。
     5. 隔离：点 / 拖面板不动画布、面板不关、选中不变；滚轮在面板上滚面板内容，不缩放画布。
     6. 页面嵌入块：把 ```x-page 块的源码整段粘贴进笔记，渲染成嵌入块（地址只认项目里的
        页面）并自动保存、源码原样写回——页面嵌入没有插入菜单项，粘贴 / 手写源码是它的入口。
   产出：out/test-notes-panel/ 里四张整屏截图——1440×900 下双击打开、缩放按钮放大后、
   缩小后各一张（面板应该跟着页卡一起变大变小、始终等高），1024 窄视口一张。
   前置：没装 Playwright 时按 scripts/lib/playwright-avail.js 的约定提示并跳过；
   语料的 资源/ 会被模板当前的 资源/ 盖上（测的是当前引擎）。
   全部通过退出码 0，任一失败退出码 1。 */
"use strict";
const path = require("path");
const fs = require("fs");
const { startService } = require("./lib/local-service.js");
const { findPlaywright } = require("./lib/playwright-avail.js");

const REPO = path.dirname(__dirname);               /* 仓库根（scripts/ 的上一级） */
const 项目 = path.join(REPO, "corpus", "notes-demo");
const 模板资源 = path.join(REPO, "assets", "template", "资源");
const WORK = path.join(REPO, "out", "test-notes-panel");   /* 临时副本：固定位置，不从命令行取路径 */

/* 整树拷贝（只覆盖不删除；跳过点开头的和 node_modules）：和 test-notes-edit.js 同一套
   临时项目做法。readdir 拿到的名字拼成目标路径后，校验仍落在目标根之下才写盘 */
function copyTree(from, to) {
  const root = path.resolve(to);
  fs.mkdirSync(root, { recursive: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    if (e.name.startsWith(".") || e.name === "node_modules") continue;
    const s = path.join(from, e.name);
    const d = path.resolve(root, e.name);
    if (!d.startsWith(root + path.sep)) continue;
    if (e.isDirectory()) copyTree(s, d);
    else fs.writeFileSync(d, fs.readFileSync(s));
  }
}

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok });
  console.log((ok ? "通过 " : "失败 ") + name + (detail !== undefined && !ok ? "  （" + String(detail).slice(0, 400) + "）" : ""));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const 近 = (a, b, 差) => Math.abs(a - b) <= (差 || 1);

async function main() {
  const pw = findPlaywright();
  if (!pw.ok) {
    console.log("跳过 " + pw.提示);
    return;
  }
  fs.rmSync(WORK, { recursive: true, force: true });
  copyTree(项目, WORK);
  copyTree(模板资源, path.join(WORK, "资源"));
  const svc = await startService(WORK);
  const browser = await pw.mod.chromium.launch({ headless: true });
  const errors = [];
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push("[pageerror] " + String(e && e.stack || e).slice(0, 300)));
    page.on("console", (m) => { if (m.type() === "error") errors.push("[console] " + m.text().slice(0, 200)); });
    await page.goto(svc.url + "/index.html", { waitUntil: "domcontentloaded" });
    await page.waitForSelector('#world .canvas-el[id^="page-"]', { timeout: 30000 });
    await page.waitForSelector('#world .canvas-el iframe', { timeout: 30000 });
    await sleep(2000);

    const 卡名 = "原型/N-首页.html";

    /* 把画布摆到「zoom preset、卡居中」：缩放和平移都走 updateTransform 这条写变换的路 */
    async function 摆画布(zoom) {
      await page.evaluate(([z, 名]) => {
        const E = window.画布引擎;
        const el = Array.from(document.querySelectorAll('#world .canvas-el[id^="page-"]'))
          .find((c) => (c.dataset.src || "").startsWith(名));
        E.view.zoom = z;
        E.view.panX = window.innerWidth / 2 - (parseFloat(el.style.left) + el.offsetWidth / 2) * z;
        E.view.panY = window.innerHeight / 2 - (parseFloat(el.style.top) + el.offsetHeight / 2) * z;
        E.updateTransform();
      }, [zoom, 卡名]);
      await sleep(150);
    }

    /* 关掉面板（Esc 一层层退，退无可退面板隐藏）：每组都从「没选中」开始双击，
       页面桥才会走「选中整页 + canvas-dblclick」这条路（画布随之按「页卡 + 面板」取景） */
    async function 关面板() {
      for (let i = 0; i < 8; i++) {
        if (await page.evaluate(() => document.getElementById("notePanel").hidden)) return;
        await page.keyboard.press("Escape");
        await sleep(400);
      }
      if (!(await page.evaluate(() => document.getElementById("notePanel").hidden))) {
        throw new Error("Esc 退不出：面板没隐藏");
      }
    }

    /* 双击卡打开面板（页面桥判定双击 → canvas-notes-select + canvas-dblclick），
       等取景动画（350ms）和「带进视野」的延迟检查（450ms + 平移 240ms）都落定 */
    async function 打开面板() {
      const 点 = await page.evaluate((名) => {
        const el = Array.from(document.querySelectorAll('#world .canvas-el[id^="page-"]'))
          .find((c) => (c.dataset.src || "").startsWith(名));
        const r = el.getBoundingClientRect();
        const x = Math.max(12, Math.min(r.left + r.width / 2, window.innerWidth - 12));
        const y = Math.max(12, Math.min(r.top + Math.min(r.height / 2, 200), window.innerHeight - 12));
        const 命中 = document.elementFromPoint(x, y);
        return { x: x, y: y, 在卡上: !!(命中 && 命中.closest && 命中.closest('.canvas-el')) };
      }, 卡名);
      if (!点.在卡上) throw new Error("双击点没落在卡上：" + JSON.stringify(点));
      await page.mouse.dblclick(点.x, 点.y, { delay: 60 });
      await page.waitForSelector("#notePanel:not([hidden])", { timeout: 8000 });
      await page.waitForSelector("#notePanel .note-prose", { timeout: 20000 });
      await sleep(1400);
    }

    /* 面板、页面区、缩放的一组几何（都是屏幕坐标；页面区 = 卡矩形去掉底部 40 × 缩放的编号留白；
       面板画布宽取 offsetWidth——版式宽，含边线，不受 box-sizing 影响） */
    const 量 = () => page.evaluate(() => {
      const E = window.画布引擎;
      const st = window.画布笔记.state();
      const p = document.getElementById("notePanel");
      if (!st || !p || p.hidden) return null;
      const z = E.view.zoom;
      const pr = p.getBoundingClientRect();
      const cr = st.card.getBoundingClientRect();
      const cs = getComputedStyle(p);
      const prose = document.querySelector("#notePanel .note-prose");
      return {
        在画布层: !!p.parentElement && p.parentElement.id === "world",
        position: cs.position,
        zoom: z,
        面板画布宽: p.offsetWidth,
        panel: { left: pr.left, top: pr.top, right: pr.right, bottom: pr.bottom, width: pr.width, height: pr.height },
        页: { left: cr.left, top: cr.top, right: cr.right, bottom: cr.bottom - 40 * z },
        字号: prose ? parseFloat(getComputedStyle(prose).fontSize) : null,
        vw: window.innerWidth, vh: window.innerHeight,
      };
    });

    /* 一组几何断言：在画布层、和页面区等高顶对齐、贴着右缘、宽 = 画布宽 × 缩放 */
    function 验几何(步骤, s) {
      let ok = !!s;
      check(步骤 + " 面板开着", ok, JSON.stringify(s));
      if (!ok) return;
      const 细节 = JSON.stringify({ panel: s.panel, 页: s.页, zoom: s.zoom, 字号: s.字号 });
      check(步骤 + " 面板在画布层（#world 里、position: absolute）", s.在画布层 && s.position === "absolute", 细节);
      check(步骤 + " 面板和页面区等高、顶对齐", 近(s.panel.top, s.页.top) && 近(s.panel.height, s.页.bottom - s.页.top), 细节);
      check(步骤 + " 面板贴着页面区右缘", 近(s.panel.left, s.页.right), 细节);
      check(步骤 + " 面板屏幕宽 = 画布宽 × 缩放（跟着画布缩放）", 近(s.panel.width, s.面板画布宽 * s.zoom, 1.5), 细节);
      check(步骤 + " 正文字号 15（画布坐标）", s.字号 === 15, "字号 " + s.字号);
    }

    /* ===== 1. 三档视口：双击打开后「页卡 + 面板」在视口里；缩放按钮放大、缩小，面板跟着页卡缩放 ===== */
    const 视口s = [[1280, 720], [1440, 900], [1920, 1080]];
    const 比例记录 = [];   /* 每一步的 面板屏幕宽 ÷ 缩放 ÷ 画布宽，收尾断言全是 1 */
    for (const [vw, vh] of 视口s) {
      await page.setViewportSize({ width: vw, height: vh });
      await sleep(250);
      await 关面板();
      await 摆画布(0.5);
      await 打开面板();
      const 名 = vw + "×" + vh;
      const s = await 量();
      验几何(名 + " 双击打开", s);
      if (s) {
        check(名 + " 双击打开：页面区完整在视口里、面板右缘不出视口、两者不重叠",
          s.页.left >= -1 && s.页.top >= -1 && s.页.bottom <= s.vh + 1 && s.panel.right <= s.vw + 1 && s.panel.left >= s.页.right - 1,
          JSON.stringify({ 页: s.页, panel: s.panel, 视口: [s.vw, s.vh] }));
        比例记录.push(s.panel.width / s.zoom / s.面板画布宽);
        /* 缩放按钮（不走手势、面板不关）：放大两档、缩小四档，每一步面板都跟着页卡缩放、保持等高 */
        await page.click("#zoomIn");
        await sleep(250);
        await page.click("#zoomIn");
        await sleep(500);
        const 大 = await 量();
        验几何(名 + " 放大两档后", 大);
        if (大) {
          check(名 + " 放大后面板跟着变大（宽、高都按缩放比例）",
            大.zoom > s.zoom && 近(大.panel.width, s.panel.width * 大.zoom / s.zoom, 2) && 近(大.panel.height, s.panel.height * 大.zoom / s.zoom, 2),
            JSON.stringify({ 前: s.panel, 后: 大.panel, zoom: [s.zoom, 大.zoom] }));
          比例记录.push(大.panel.width / 大.zoom / 大.面板画布宽);
        }
        if (vw === 1440) await page.screenshot({ path: path.join(WORK, "面板-放大后.png") });
        for (let i = 0; i < 4; i += 1) { await page.click("#zoomOut"); await sleep(200); }
        await sleep(500);
        const 小 = await 量();
        验几何(名 + " 缩小四档后", 小);
        if (小) {
          check(名 + " 缩小后面板跟着变小（宽、高都按缩放比例）",
            小.zoom < s.zoom && 近(小.panel.width, s.panel.width * 小.zoom / s.zoom, 2) && 近(小.panel.height, s.panel.height * 小.zoom / s.zoom, 2),
            JSON.stringify({ 前: s.panel, 后: 小.panel, zoom: [s.zoom, 小.zoom] }));
          比例记录.push(小.panel.width / 小.zoom / 小.面板画布宽);
        }
        if (vw === 1440) await page.screenshot({ path: path.join(WORK, "面板-缩小后.png") });
      }
    }
    check("九种状态下 面板屏幕宽 ÷ 缩放 = 面板画布宽（面板跟着画布缩放）",
      比例记录.length === 9 && 比例记录.every((k) => 近(k, 1, 0.01)), 比例记录.map((k) => k.toFixed(4)).join("，"));

    /* ===== 2. 1440×900 双击打开后的一张（人眼核对：面板贴着页卡右侧、和它等高）===== */
    await page.setViewportSize({ width: 1440, height: 900 });
    await sleep(250);
    await 关面板();
    await 摆画布(0.5);
    await 打开面板();
    await page.screenshot({ path: path.join(WORK, "面板-双击打开.png") });

    /* ===== 3. 固定界面不挪位：面板开着和关着，右上角操作行 / 缩放控件 / 目录按钮 / 快捷键提示
       位置一模一样；没有避让标记；入口浮在画布之上、点得到（四档视口）===== */
    const 界面 = () => page.evaluate(() => {
      const r = (sel) => { const e = document.querySelector(sel); if (!e) return null; const b = e.getBoundingClientRect(); return [b.left, b.top, b.width, b.height].map((n) => Math.round(n * 100) / 100); };
      const hint = document.querySelector(".top-right-cluster .kbd-hint");
      const 摸得到 = (sel) => { const e = document.querySelector(sel); if (!e) return false; const b = e.getBoundingClientRect(); const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return !!hit && (hit === e || e.contains(hit)); };
      return {
        行: r(".top-right-cluster"), 导出: r("#exportLauncher"), 缩放: r(".zoom-controls"), 目录: r("#dirLauncher"),
        提示display: hint ? getComputedStyle(hint).display : null,
        避让类: document.body.classList.contains("notes-open"),
        避让变量: document.documentElement.style.getPropertyValue("--notes-left"),
        导出可点: 摸得到("#exportLauncher"), 缩放可点: 摸得到(".zoom-controls"), 目录可点: 摸得到("#dirLauncher"),
      };
    });
    for (const [vw, vh] of [[1280, 720], [1440, 900], [1920, 1080], [1024, 768]]) {
      await page.setViewportSize({ width: vw, height: vh });
      await sleep(250);
      await 关面板();
      await 摆画布(0.5);
      const 前 = await 界面();
      await 打开面板();
      const 后 = await 界面();
      const 同 = JSON.stringify(前.行) === JSON.stringify(后.行) && JSON.stringify(前.导出) === JSON.stringify(后.导出) &&
        JSON.stringify(前.缩放) === JSON.stringify(后.缩放) && JSON.stringify(前.目录) === JSON.stringify(后.目录) && 前.提示display === 后.提示display;
      check(vw + "×" + vh + " 面板开着：导出 / 拼清单 / 拼页面、缩放控件、目录按钮、快捷键提示位置不变（不挪位）", 同,
        JSON.stringify({ 前: 前, 后: 后 }));
      check(vw + "×" + vh + " 面板开着：没有避让标记，入口浮在面板之上点得到",
        !后.避让类 && 后.避让变量 === "" && 后.导出可点 && 后.缩放可点 && 后.目录可点, JSON.stringify(后));
      if (vw === 1024) {
        const s = await 量();
        check("1024×768 窄视口：取景后页面区完整在视口里、面板右缘不出视口",
          !!s && s.页.left >= -1 && s.页.top >= -1 && s.页.bottom <= s.vh + 1 && s.panel.right <= s.vw + 1, JSON.stringify(s));
        await page.screenshot({ path: path.join(WORK, "面板-1024.png") });
      }
    }

    /* ===== 4. 隔离：点 / 拖面板不动画布；滚轮滚面板内容、不缩放画布 ===== */
    {
      await page.setViewportSize({ width: 1440, height: 900 });
      await sleep(250);
      await 关面板();
      await 摆画布(0.5);
      await 打开面板();
      const 视图前 = await page.evaluate(() => {
        const v = window.画布引擎.view;
        return { zoom: v.zoom, panX: v.panX, panY: v.panY };
      });
      /* 点面板正文（拖 10px 再抬起，模拟选词起手） */
      const 段 = await page.evaluate(() => {
        const p = document.querySelector("#notePanel .note-prose > p");
        if (!p) return null;
        p.scrollIntoView({ block: "center" });
        const r = p.getBoundingClientRect();
        return { x: r.x + Math.min(30, r.width / 2), y: r.y + r.height / 2 };
      });
      check("隔离 前置：面板里有正文段落", !!段, JSON.stringify(段));
      if (段) {
        await page.mouse.move(段.x, 段.y);
        await page.mouse.down();
        await page.mouse.move(段.x + 10, 段.y + 2, { steps: 3 });
        await page.mouse.up();
        await sleep(300);
        const 视图后 = await page.evaluate(() => {
          const v = window.画布引擎.view;
          const st = window.画布笔记.state();
          return { zoom: v.zoom, panX: v.panX, panY: v.panY, 选中: st && st.key, 开: !document.getElementById("notePanel").hidden };
        });
        check("隔离 点 / 拖面板里面不动画布、面板不关、选中不变",
          视图后.zoom === 视图前.zoom && 视图后.panX === 视图前.panX && 视图后.panY === 视图前.panY &&
          视图后.选中 === "@page" && 视图后.开, JSON.stringify({ 前: 视图前, 后: 视图后 }));
      }
      /* 滚轮落在面板上：不缩放不平移画布；面板体滚得动就断 scrollTop，滚不动就退回断机制 */
      const 滚点 = await page.evaluate(() => {
        const b = document.querySelector("#notePanel .note-panel-body");
        const r = b.getBoundingClientRect();
        const x = r.x + r.width / 2, y = Math.min(r.y + 120, r.y + r.height / 2);
        return { x: x, y: y, 可滚: b.scrollHeight > b.clientHeight, 在面板: window.画布笔记.isPanelTarget(document.elementFromPoint(x, y)) };
      });
      check("隔离 前置：滚点落在面板里（isPanelTarget）", 滚点.在面板, JSON.stringify(滚点));
      await page.mouse.move(滚点.x, 滚点.y);
      await page.mouse.wheel(0, 400);
      await sleep(300);
      const 滚后 = await page.evaluate(() => {
        const v = window.画布引擎.view;
        return { zoom: v.zoom, panX: v.panX, panY: v.panY, scrollTop: document.querySelector("#notePanel .note-panel-body").scrollTop };
      });
      check("隔离 滚轮在面板上不缩放 / 不平移画布",
        滚后.zoom === 视图前.zoom && 滚后.panX === 视图前.panX && 滚后.panY === 视图前.panY, JSON.stringify(滚后));
      if (滚点.可滚) {
        check("隔离 滚轮滚的是面板内容（scrollTop 变了）", 滚后.scrollTop > 0, "scrollTop " + 滚后.scrollTop);
      } else {
        console.log("注：这一层内容没长过面板体（不可滚），滚动本身由 test-notes-edit.js 用例 25 覆盖，这里只断了不缩放画布和 isPanelTarget。");
      }
    }

    /* ===== 5. 页面嵌入块：整段粘贴 ```x-page 块的源码 → 渲染成嵌入块并自动保存 ===== */
    {
      await 关面板();
      await 摆画布(0.5);
      await 打开面板();
      const 前 = await page.evaluate(() => document.querySelectorAll("#notePanel .note-embed-page iframe").length);
      /* 光标落到正文末尾，另起一段再粘（粘在最后一个块后面） */
      await page.evaluate(() => {
        const root = document.querySelector("#notePanel .note-prose");
        root.focus();
        const sel = window.getSelection();
        sel.selectAllChildren(root);
        sel.collapseToEnd();
      });
      await sleep(200);
      await page.keyboard.press("End");
      await page.keyboard.press("Enter");
      const 源码 = "```x-page\n原型/N-状态页.html?scene=done\n```";
      /* 合成一次粘贴事件（剪贴板里只有纯文本）。dispatchEvent 返回 false = 事件被
         preventDefault 了 = 编辑器接管了这次粘贴；true = 没人接管、走内核默认 */
      const 受理 = await page.evaluate((文本) => {
        const root = document.querySelector("#notePanel .note-prose");
        const dt = new DataTransfer();
        dt.setData("text/plain", 文本);
        return root.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
      }, 源码);
      await sleep(1500);
      const 后 = await page.evaluate(() => Array.from(document.querySelectorAll("#notePanel .note-embed-page iframe")).map((f) => ({
        src: f.getAttribute("src"), 框宽: f.offsetWidth, 台高: f.parentElement.classList.contains("note-embed-scale") ? f.parentElement.offsetHeight : 0,
      })));
      check("5 粘贴 ```x-page 块的源码 → 编辑器接管、渲染成嵌入块（多了一块）", 受理 === false && 后.length === 前 + 1, JSON.stringify({ 受理, 前, 后 }));
      check("5 嵌入块的地址是项目里的页面（带状态）", 后.length === 前 + 1 && /N-状态页\.html\?scene=done/.test(后[后.length - 1].src || ""), JSON.stringify(后));
      check("5 整页缩小显示：iframe 按页面尺寸铺开（1440 宽），外框高 = 页面高 × 0.24（216）",
        后.length === 前 + 1 && 后[后.length - 1].框宽 === 1440 && 后[后.length - 1].台高 === 216, JSON.stringify(后));
      const 盘 = await new Promise((resolve) => {
        const t0 = Date.now();
        (function 等() {
          let t = "";
          try { t = fs.readFileSync(path.join(WORK, "笔记/N-首页/页面.md"), "utf8"); } catch (err) { /* 还没写 */ }
          if (t.indexOf("N-状态页.html?scene=done") !== -1) return resolve(t);
          if (Date.now() - t0 > 15000) return resolve("");
          setTimeout(等, 150);
        })();
      });
      check("5 粘贴的块自动保存，源码原样写回（围栏 + 地址一行）", 盘.indexOf(源码) !== -1, 盘.slice(-200));
      await page.screenshot({ path: path.join(WORK, "嵌入块-粘贴后.png") });
    }

    check("全程没有未捕获的错误", errors.length === 0, errors.slice(0, 5).join(" | "));
  } finally {
    await browser.close().catch(() => {});
    svc.kill();
  }
  const failed = results.filter((r) => !r.ok);
  console.log("\n合计 " + results.length + " 条，通过 " + (results.length - failed.length) + "，失败 " + failed.length);
  console.log("截图目录：" + WORK);
  process.exit(failed.length ? 1 : 0);
}
main().catch((err) => { console.error(err); process.exit(1); });
