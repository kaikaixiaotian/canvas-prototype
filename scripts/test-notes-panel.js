/* 面板屏幕尺寸验收（重构方案 5.8 / N2，第 8 节第 5 步；方案第 9 节交互用例 26）。
   用法：node scripts/test-notes-panel.js [项目根，默认 corpus/notes-demo] [输出目录]
   在项目的临时副本（默认 out/test-notes-panel-d1/）里跑：真本地服务（随机端口）+
   无头 Chromium。查什么：
     1. 三档视口（1280×720、1440×900、1920×1080）× 四档缩放（30% / 67% / 100% / 150%）
        共十二种组合：先按 preset 把画布缩放平移到「卡居中」，双击页卡打开面板，等
        取景 / 带进视野的动画落定，然后断言——面板屏幕宽 380、正文（.note-prose）15px、
        面板高 = 视口高；页卡（页面区）完整在视口里；页卡屏幕矩形和面板屏幕矩形不相交。
        宽度 / 字号在十二种组合下必须全一样（同视口不同缩放尤其要一样）。
        窄视口公式：面板宽 = min(380, max(220, round(视口宽 × 0.32)))，再绝不超出视口
        （画布-笔记.js panelWidthFor；1188px 以上视口都是满宽 380）。
     2. 跟随：面板开着时点缩放按钮（不走手势、面板不关）和程序性平移（updateTransform
        这条路——面板跟随就挂在它上面），面板都跟着页卡右缘挪（左 = 卡右缘 + 8），
        宽高不变。用户手势平移 / 捏合会按自动隐藏规则 3 关面板（N5 拍板不变），
        那条不用例 22 已盖，这里不重复。
     3. 1024 宽的窄视口：面板宽 = 328（按上面的公式），不超出视口，页卡仍然可见。
     4. 隔离：点面板里面（含在面板里拖一下）不动画布的缩放 / 平移，面板不关、选中不变；
        滚轮落在面板上不缩放画布，滚的是面板内容（内容不长过面板体时退而断
        isPanelTarget 这条机制——用例 25 在 test-notes-edit.js 已断过滚动本身）。
     5. 固定界面避让：面板开着（body.notes-open + 根元素 --notes-left = 面板左缘屏幕
        坐标）时，右上角操作行（拼清单 / 拼页面 / 导出）、缩放控件、导出菜单都让到
        面板左边（right = 100vw − 面板左缘 + 12px）：四角加中心 elementFromPoint 都
        落在按钮自己上（完整可见、点得到）、不压左上角目录按钮、不出视口左边
        （1280 / 1440 / 1920 / 1024 四档都查）；1440 下真点一次「导出」，菜单跟到
        按钮下方；面板关掉后全部回原位（right 24、标记清掉）。
   产出：输出目录里五张整屏截图——1440×900 视口下 30% / 100% / 150% 缩放各一张
   （面板大小应该一眼看上去一样）、1440 避让一张、1024 窄视口避让一张。
   前置：没装 Playwright 时按 scripts/lib/playwright-avail.js 的约定提示并跳过；
   语料的 资源/ 会被模板当前的 资源/ 盖上（测的是当前引擎）。
   全部通过退出码 0，任一失败退出码 1。 */
"use strict";
const path = require("path");
const fs = require("fs");
const { copyTree, overlayDir } = (() => {
  /* 和 test-notes-edit.js 同一套临时项目做法：整树拷贝 + 模板资源盖上（只覆盖不删除） */
  function walkCopy(src, dst) {
    fs.mkdirSync(dst, { recursive: true });
    for (const e of fs.readdirSync(src, { withFileTypes: true })) {
      if (e.name.startsWith(".") || e.name === "node_modules") continue;
      const s = path.join(src, e.name), d = path.join(dst, e.name);
      if (e.isDirectory()) walkCopy(s, d);
      else fs.writeFileSync(d, fs.readFileSync(s));
    }
  }
  return { copyTree: walkCopy, overlayDir: walkCopy };
})();
const { startService } = require("./lib/local-service.js");
const { findPlaywright } = require("./lib/playwright-avail.js");

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok });
  console.log((ok ? "通过 " : "失败 ") + name + (detail !== undefined && !ok ? "  （" + String(detail).slice(0, 400) + "）" : ""));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* 和 画布-笔记.js 的 panelWidthFor 同一个公式（引擎里改了这里要跟着改） */
function 期望面板宽(视口宽) {
  const w = Math.min(380, Math.max(220, Math.round(视口宽 * 0.32)));
  return Math.max(24, Math.min(w, 视口宽 - 16));
}

/* 卡下方 40 画布坐标是编号留白（引擎 / 脚本多处写死同一口径）：「页卡完整在视口里」
   按页面区算（不含编号条），屏幕矩形 = 卡矩形去掉底部 40 × zoom */
async function 页面区矩形(page) {
  return page.evaluate(() => {
    const E = window.画布引擎;
    const st = window.画布笔记.state();
    if (!st) return null;
    const r = st.card.getBoundingClientRect();
    const z = E.view.zoom;
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom - 40 * z, w: r.width, h: r.height - 40 * z };
  });
}

async function main() {
  const pw = findPlaywright();
  if (!pw.ok) {
    console.log("跳过 " + pw.提示);
    return;
  }
  const src = path.resolve(process.argv[2] || path.join(__dirname, "../corpus/notes-demo"));
  const WORK = path.resolve(process.argv[3] || path.join(__dirname, "../out/test-notes-panel-d1"));
  fs.rmSync(WORK, { recursive: true, force: true });
  copyTree(src, WORK);
  overlayDir(path.join(__dirname, "../assets/template/资源"), path.join(WORK, "资源"));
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

    /* 把画布摆到「zoom preset、卡居中」：缩放和平移都走 updateTransform 这条
       写变换的路（跟引擎自己的缩放按钮 / 取景同一条），面板若开着会跟着挪 */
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
       页面桥才会走「选中整页 + canvas-dblclick」这条路（画布随之按「卡 + 面板」取景；
       已有选中时双击按 DOM 链切层、可以什么都不发——画布桥 notesOnDblclick 的约定），
       十二组的落点是同一个机制给出的，不是残留状态的巧合 */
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

    /* 双击卡打开面板（点在卡里、页面桥判定双击 → canvas-notes-select + canvas-dblclick），
       等取景动画（350ms）和「带进视野」的延迟检查（450ms + 平移 240ms）都落定。
       放大档（150%）时卡比视口大、矩形四边出屏：点夹在视口里（卡居中，夹完仍在卡上） */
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
      const 落定 = await page.evaluate(() => {
        const st = window.画布笔记.state();
        if (!st) return false;
        const r = st.card.getBoundingClientRect();
        const z = window.画布引擎.view.zoom;
        return r.left >= -1 && r.top >= -1 &&
          r.right <= window.innerWidth + 1 && (r.bottom - 40 * z) <= window.innerHeight + 1;
      });
      if (!落定) throw new Error("双击打开面板后页卡仍超出视口（取景没落定）：" + JSON.stringify(点));
    }

    /* ===== 一组（视口 × 缩放）的断言：面板宽 / 字号 / 高度、页卡完整、两矩形不相交 ===== */
    async function 验组合(组合名, 期望宽) {
      const 面 = await page.evaluate(() => {
        const p = window.画布笔记.panel();
        const pr = document.querySelector("#notePanel .note-prose");
        return {
          panel: p ? { left: p.left, top: p.top, right: p.right, bottom: p.bottom, width: p.width, height: p.height } : null,
          字号: pr ? getComputedStyle(pr).fontSize : null,
          vw: window.innerWidth, vh: window.innerHeight,
        };
      });
      const 卡 = await 页面区矩形(page);
      let ok = !!面.panel && !!卡;
      const 细节 = JSON.stringify({ 面板: 面.panel, 字号: 面.字号, 卡: 卡 });
      check(组合名 + " 面板开着", ok, 细节);
      if (!ok) return;
      check(组合名 + " 面板宽 " + 期望宽 + "px（屏幕像素，不随缩放）", Math.abs(面.panel.width - 期望宽) < 0.5, "实际 " + 面.panel.width);
      check(组合名 + " 正文字号 15px", 面.字号 === "15px", 面.字号);
      check(组合名 + " 面板高 = 视口高、top 0", Math.abs(面.panel.height - 面.vh) < 0.5 && Math.abs(面.panel.top) < 0.5,
        "高 " + 面.panel.height + " / 视口 " + 面.vh + "，top " + 面.panel.top);
      check(组合名 + " 页卡（页面区）完整在视口里",
        卡.left >= -1 && 卡.top >= -1 && 卡.right <= 面.vw + 1 && 卡.bottom <= 面.vh + 1,
        JSON.stringify({ 卡: 卡, 视口: [面.vw, 面.vh] }));
      const 相交 = 面.panel.left < 卡.right - 1 && 面.panel.right > 卡.left + 1 && 面.panel.top < 卡.bottom - 1 && 面.panel.bottom > 卡.top + 1;
      check(组合名 + " 页卡屏幕矩形和面板屏幕矩形不相交", !相交,
        JSON.stringify({ 面板: 面.panel, 卡: 卡 }));
    }

    /* ===== 1. 十二种组合（方案第 9 节用例 26）===== */
    const 视口s = [[1280, 720], [1440, 900], [1920, 1080]];
    const 缩放s = [[0.30, "30%"], [0.67, "67%"], [1.0, "100%"], [1.5, "150%"]];
    const 记录 = [];   /* 每组的（宽、字号），收尾时断言十二组全一样 */
    for (const [vw, vh] of 视口s) {
      await page.setViewportSize({ width: vw, height: vh });
      await sleep(250);
      for (const [z, z名] of 缩放s) {
        await 关面板();
        await 摆画布(z);
        await 打开面板();
        await 验组合(vw + "×" + vh + " @" + z名, 380);
        const 面 = await page.evaluate(() => ({
          w: window.画布笔记.panel() ? window.画布笔记.panel().width : null,
          字号: getComputedStyle(document.querySelector("#notePanel .note-prose")).fontSize,
        }));
        记录.push(面.w + "@" + 面.字号);
        /* 三张人眼核对图：1440×900 下的 30% / 100% / 150%，面板大小应一眼一样 */
        if (vw === 1440 && (z === 0.30 || z === 1.0 || z === 1.5)) {
          await page.screenshot({ path: path.join(WORK, "面板-" + Math.round(z * 100) + ".png") });
        }
      }
    }
    const 全同 = new Set(记录).size === 1 && 记录[0] === "380@15px";
    check("十二种组合面板宽度和字号全部一样（380 / 15px）", 全同, 记录.join("，"));

    /* ===== 2. 跟随：缩放按钮（不走手势、面板不关）和程序性平移，面板跟着卡右缘 + 8 ===== */
    {
      await page.setViewportSize({ width: 1440, height: 900 });
      await sleep(250);
      await 关面板();
      await 摆画布(0.30);
      await 打开面板();
      const 前尺寸 = await page.evaluate(() => {
        const p = window.画布笔记.panel();
        return { w: p.width, h: p.height };
      });
      const 跟随断言 = async (步骤) => {
        const s = await page.evaluate(() => {
          const st = window.画布笔记.state();
          const p = window.画布笔记.panel();
          const cr = st.card.getBoundingClientRect();
          return { panelL: p.left, 卡右: cr.right, w: p.width, h: p.height };
        });
        check(步骤 + " 面板左 = 页卡右缘 + 8", Math.abs(s.panelL - (s.卡右 + 8)) <= 1.5,
          JSON.stringify(s));
        check(步骤 + " 面板尺寸不变", Math.abs(s.w - 前尺寸.w) < 0.5 && Math.abs(s.h - 前尺寸.h) < 0.5,
          JSON.stringify({ 前: 前尺寸, 后: { w: s.w, h: s.h } }));
      };
      /* 手动缩放（缩放按钮不派发手势事件，面板照常开着——规则 3 不涉及） */
      await page.click("#zoomIn");
      await sleep(250);
      await page.click("#zoomIn");
      await sleep(400);
      await 跟随断言("缩放按钮 ×2 后");
      /* 平移（updateTransform 这条路；面板跟随就挂在 #world style 的观察器上） */
      await page.evaluate(() => {
        const E = window.画布引擎;
        E.view.panX -= 120;
        E.view.panY -= 40;
        E.updateTransform();
      });
      await sleep(400);
      await 跟随断言("平移后");
    }

    /* ===== 3. 1024 窄视口：面板按公式收窄到 328、不超出视口、页卡仍可见 ===== */
    {
      await page.setViewportSize({ width: 1024, height: 768 });
      await sleep(250);
      await 关面板();
      await 摆画布(0.5);
      await 打开面板();
      await 验组合("1024×768 窄视口 @50%", 期望面板宽(1024));
    }

    /* ===== 4. 隔离：点 / 拖面板不动画布；滚轮滚面板内容、不缩放画布 ===== */
    {
      await page.setViewportSize({ width: 1440, height: 900 });
      await sleep(250);
      await 关面板();
      await 摆画布(0.67);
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
      check("4 前置：面板里有正文段落", !!段, JSON.stringify(段));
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
        check("4 点 / 拖面板里面不动画布、面板不关、选中不变",
          视图后.zoom === 视图前.zoom && 视图后.panX === 视图前.panX && 视图后.panY === 视图前.panY &&
          视图后.选中 === "@page" && 视图后.开, JSON.stringify({ 前: 视图前, 后: 视图后 }));
      }
      /* 滚轮落在面板上：不缩放画布；面板体滚得动就断 scrollTop，滚不动就退回断机制 */
      const 滚点 = await page.evaluate(() => {
        const b = document.querySelector("#notePanel .note-panel-body");
        const r = b.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: Math.min(r.y + 200, r.y + r.height / 2),
          可滚: b.scrollHeight > b.clientHeight, 在面板: window.画布笔记.isPanelTarget(document.elementFromPoint(r.x + r.width / 2, Math.min(r.y + 200, r.y + r.height / 2))) };
      });
      check("4 前置：滚点落在面板里（isPanelTarget）", 滚点.在面板, JSON.stringify(滚点));
      await page.mouse.move(滚点.x, 滚点.y);
      await page.mouse.wheel(0, 400);
      await sleep(300);
      const 滚后 = await page.evaluate(() => {
        const v = window.画布引擎.view;
        return { zoom: v.zoom, panX: v.panX, panY: v.panY, scrollTop: document.querySelector("#notePanel .note-panel-body").scrollTop };
      });
      check("4 滚轮在面板上不缩放 / 不平移画布",
        滚后.zoom === 视图前.zoom && 滚后.panX === 视图前.panX && 滚后.panY === 视图前.panY, JSON.stringify(滚后));
      if (滚点.可滚) {
        check("4 滚轮滚的是面板内容（scrollTop 变了）", 滚后.scrollTop > 0, "scrollTop " + 滚后.scrollTop);
      } else {
        console.log("注：这一层内容没长过面板体（不可滚），滚动本身由 test-notes-edit.js 用例 25 覆盖，这里只断了不缩放画布和 isPanelTarget。");
      }
    }

    /* ===== 5. 面板开着时固定界面避让：右上角操作行（拼清单 / 拼页面 / 导出）、缩放
       控件整组挪到面板左边（body.notes-open + 根元素 --notes-left，right = 100vw −
       面板左缘 + 12px），四个入口完整可见、点得到（elementFromPoint 四角 + 中心都
       落在自己上）；1024 窄视口下还不能压左上角目录按钮、不能跑出视口左边；面板
       关掉后全部回原位（right 24）。导出菜单锚在「导出」按钮下方（同一条 right），
       1440 下真点一次导出按钮验证菜单跟着按钮走、盖不到面板 ===== */
    {
      const 避让检查 = () => page.evaluate(() => {
        /* 角上采样往里收 6px：按钮有 10px 圆角，贴角 2px 落在圆角外点不到那不是被盖，
           是圆角本身；边中点收 2px + 中心，覆盖四边和中间（被面板盖住的话哪里都落不上） */
        const 摸得到 = (el) => {
          const r = el.getBoundingClientRect();
          const 点s = [
            [r.left + 6, r.top + 6], [r.right - 6, r.top + 6], [r.left + 6, r.bottom - 6], [r.right - 6, r.bottom - 6],
            [r.left + r.width / 2, r.top + 2], [r.left + r.width / 2, r.bottom - 2],
            [r.left + 2, r.top + r.height / 2], [r.right - 2, r.top + r.height / 2],
            [r.left + r.width / 2, r.top + r.height / 2],
          ];
          return 点s.every(([x, y]) => {
            const hit = document.elementFromPoint(x, y);
            return !!hit && (hit === el || el.contains(hit));
          });
        };
        const 行 = document.querySelector(".top-right-cluster");
        const 启动器 = Array.from(行.querySelectorAll(".tool-launcher"));
        const 找 = (字) => 启动器.find((a) => (a.textContent || "").indexOf(字) !== -1);
        return {
          类在: document.body.classList.contains("notes-open"),
          变量: document.documentElement.style.getPropertyValue("--notes-left"),
          拼清单可点: !!找("拼清单") && 摸得到(找("拼清单")),
          拼页面可点: !!找("拼页面") && 摸得到(找("拼页面")),
          导出可点: 摸得到(document.getElementById("exportLauncher")),
          缩放可点: 摸得到(document.querySelector(".zoom-controls")),
          行右: 行.getBoundingClientRect().right,
          行左: 行.getBoundingClientRect().left,
          目录右: (document.getElementById("dirLauncher") || { getBoundingClientRect: () => ({ right: 0 }) }).getBoundingClientRect().right,
          缩放右: document.querySelector(".zoom-controls").getBoundingClientRect().right,
          缩放左: document.querySelector(".zoom-controls").getBoundingClientRect().left,
          面板左: window.画布笔记.panel() ? window.画布笔记.panel().left : null,
          vw: window.innerWidth,
        };
      });
      for (const [vw, vh] of [[1280, 720], [1440, 900], [1920, 1080], [1024, 768]]) {
        await page.setViewportSize({ width: vw, height: vh });
        await sleep(250);
        await 关面板();
        await 摆画布(0.5);
        await 打开面板();
        await sleep(400);                       /* 避让的 right 过渡走完 */
        const s = await 避让检查();
        const 细节 = JSON.stringify(s);
        check(vw + " 面板开着：避让标记在（body.notes-open + --notes-left）", s.类在 && !!s.变量, 细节);
        check(vw + " 面板开着：拼清单 / 拼页面 / 导出 / 缩放控件完整可见不被面板盖",
          s.拼清单可点 && s.拼页面可点 && s.导出可点 && s.缩放可点, 细节);
        check(vw + " 面板开着：操作行 / 缩放控件右缘让到面板左缘 − 12",
          Math.abs(s.行右 - (s.面板左 - 12)) <= 1.5 && Math.abs(s.缩放右 - (s.面板左 - 12)) <= 1.5, 细节);
        check(vw + " 面板开着：操作行不压目录按钮、不出视口左边；缩放控件不出左边",
          s.行左 >= s.目录右 + 8 && s.行左 >= 0 && s.缩放左 >= 0, 细节);
        if (vw === 1024) {
          await page.screenshot({ path: path.join(WORK, "面板-1024-避让.png") });
        }
        if (vw === 1440) {
          await page.screenshot({ path: path.join(WORK, "面板-1440-避让.png") });
          /* 真点一次「导出」：按钮挪位后照样点得到（菜单点开了）。这次点击本身按
             自动隐藏规则 1 把面板关了（点面板外 = 点到外面，既有行为），菜单随后
             回视口右缘原位——所以「菜单跟着按钮避让」的几何在面板开着时用 is-open
             类程序加上再量（真实点击链先关面板，量不到那一幕） */
          await page.click("#exportLauncher");
          await page.waitForSelector("#exportMenu.is-open", { timeout: 5000 });
          check("1440 面板开着：真点「导出」点得开菜单（避让后按钮点得到）", true);
          await page.keyboard.press("Escape");
          await sleep(300);
          await 关面板();
          await 摆画布(0.5);
          await 打开面板();
          const 菜单 = await page.evaluate(() => {
            document.getElementById("exportMenu").classList.add("is-open");
            const m = document.getElementById("exportMenu").getBoundingClientRect();
            const b = document.getElementById("exportLauncher").getBoundingClientRect();
            const p = window.画布笔记.panel();
            return { 菜单右: m.right, 按钮右: b.right, 菜单底: m.bottom, 按钮底: b.bottom, 面板左: p ? p.left : null };
          });
          check("1440 面板开着：导出菜单跟到按钮下方（右缘对齐、在按钮下面、不盖面板）",
            Math.abs(菜单.菜单右 - 菜单.按钮右) <= 1.5 && 菜单.菜单底 >= 菜单.按钮底 - 1 &&
            菜单.菜单右 <= 菜单.面板左 - 12 + 1.5, JSON.stringify(菜单));
          await page.evaluate(() => document.getElementById("exportMenu").classList.remove("is-open"));
          await sleep(200);
        }
      }
      await 关面板();
      await sleep(600);                           /* 回原位的过渡走完 */
      const 复位 = await page.evaluate(() => ({
        行右: document.querySelector(".top-right-cluster").getBoundingClientRect().right,
        缩放右: document.querySelector(".zoom-controls").getBoundingClientRect().right,
        vw: window.innerWidth,
        类在: document.body.classList.contains("notes-open"),
        变量: document.documentElement.style.getPropertyValue("--notes-left"),
      }));
      check("面板关掉：操作行 / 缩放控件回原位（右缘 = 视口宽 − 24、标记清掉）",
        !复位.类在 && 复位.变量 === "" && Math.abs(复位.行右 - (复位.vw - 24)) <= 2 && Math.abs(复位.缩放右 - (复位.vw - 24)) <= 2, JSON.stringify(复位));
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
