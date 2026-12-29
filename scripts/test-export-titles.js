/* 导出里的画布大标题与虚线框标题——仓库侧验收：
     以前导出 HTML 画布时查看器把导出时量的 offsetWidth（取整）写死成大标题的盒宽，比文字窄零点几像素时最后一个字被挤到下一行，
     压到第一个框名上；导出图片「当前视图」时多行大标题的行距没除以缩放、整块从块顶往下排，框名基线也整个按输出像素画，
     缩小以后行叠行、框名往上撞大标题；按框导出只按框算范围，比框宽的框名被裁掉。
   用法：node scripts/test-export-titles.js
   做什么：把模板拷到 out/test-export-titles-<pid>/，清单写上两行「名称」和一个比框还长的框名（窄框），
           起静态服务打开画布，分别走右上角「导出」的三个图片入口和 HTML 入口，下载落盘后断言：
     1. HTML 画布：大标题没有写死的宽高、宽和实时画布上的逐像素相同、行数等于 \n 分出来的行数、整图取景下不压第一个框名。
     2. 当前视图（30%、12.5% 两档）：两行大标题之间有一整行没有墨（行距没变密），30% 下框名画在页面上的位置
        （贴着框线），框名原来被抬到的位置（框线上方 35 输出像素）没有墨。
     3. 各虚线框：窄框那张的宽把伸出去的框名算进去，框名末尾有墨；整个画布照常出图。
   像素断言的坐标：当前视图按屏幕缩放比例输出，输出图像素 = 屏幕坐标 × 密度（图宽 ÷ 视口宽），屏幕坐标取实时画布的 getBoundingClientRect；
   「墨」= 和画布底色差得多的像素。图片格式切到 PNG，不受 JPG 压缩噪声影响。
   前置：没装 Playwright 时按 scripts/lib/playwright-avail.js 的约定提示并跳过。 */
"use strict";
const path = require("path");
const fs = require("fs");
const { pathToFileURL } = require("url");
const { createStaticServer, listenSafePort } = require("./serve.js");
const { findPlaywright } = require("./lib/playwright-avail.js");

const TEMPLATE = path.resolve(__dirname, "../assets/template");
const VIEWPORT = { width: 1600, height: 900 };
const LONG_TITLE = "这是一个非常非常长的虚线框标题用来验收按框导出时伸到框外的框名不被裁掉还会更长一点";
const results = [];
function check(name, ok, detail) {
  results.push({ name, ok });
  console.log((ok ? "通过 " : "失败 ") + name + (detail !== undefined && !ok ? "  （" + String(detail).slice(0, 300) + "）" : ""));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const round1 = (v) => Math.round(v * 10) / 10;

/* 实时画布上的几何：大标题（两行）与第一个框的框名、框线，都是屏幕坐标（随缩放变；文字反向缩放后在屏幕上不变小） */
const GEOMETRY = () => {
  const title = document.querySelector("#world .canvas-maintitle");
  const frame = document.querySelector("#world .group-frame");
  const frameTitle = frame.querySelector(".group-frame-title");
  const r = title.getBoundingClientRect();
  const fr = frame.getBoundingClientRect();
  const tr = frameTitle.getBoundingClientRect();
  const labelSpace = parseFloat(frame.style.getPropertyValue("--group-label-space")) || 0;
  const zoom = window.画布引擎.view.zoom;
  const range = document.createRange();
  range.selectNodeContents(title);
  const tops = new Set(Array.from(range.getClientRects()).map((x) => Math.round(x.top * 100) / 100));
  return {
    zoom, lines: tops.size, bg: getComputedStyle(document.documentElement).getPropertyValue("--bg").trim(),
    title: { left: r.left, right: r.right, top: r.top, bottom: r.bottom, cssW: parseFloat(getComputedStyle(title).width) },
    frameTitle: { left: tr.left, right: tr.right, top: tr.top, bottom: tr.bottom },
    borderTop: fr.top + labelSpace * zoom,
  };
};

/* 导出图里的一块区域有没有墨。要先停在图的地址上（同源，画布不被污染）；box = { x0, x1, y0, y1 } 是输出图像素 */
const INK = async ({ x0, x1, y0, y1, bg }) => {
  const img = new Image();
  img.src = location.href;
  await img.decode();
  const c = document.createElement("canvas");
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const ctx = c.getContext("2d");
  ctx.drawImage(img, 0, 0);
  const d = ctx.getImageData(0, 0, c.width, c.height).data;
  const m = bg.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  const bgRgb = m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [17, 17, 16];
  const x1c = Math.min(c.width, Math.round(x1)), y1c = Math.min(c.height, Math.round(y1));
  let ink = 0;
  for (let y = Math.max(0, Math.round(y0)); y < y1c; y += 1) {
    for (let x = Math.max(0, Math.round(x0)); x < x1c; x += 1) {
      const i = (y * c.width + x) * 4;
      if (Math.abs(d[i] - bgRgb[0]) + Math.abs(d[i + 1] - bgRgb[1]) + Math.abs(d[i + 2] - bgRgb[2]) > 60) ink += 1;
    }
  }
  return ink;
};
const SIZE = () => { const i = new Image(); i.src = location.href; return i.decode().then(() => ({ w: i.naturalWidth, h: i.naturalHeight })); };

async function main() {
  const pw = findPlaywright();
  if (!pw.ok) {
    console.log("跳过 " + pw.提示);
    return;
  }
  const outDir = path.join(__dirname, "../out", "test-export-titles-" + process.pid);
  const project = path.join(outDir, "project");
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });
  fs.cpSync(TEMPLATE, project, { recursive: true });
  /* 没有 页面索引.js 时清单里的 宽度 / 高度 才生效（窄框靠一张小页面），页面也不算缺；清单改了，让浏览器重算布局 */
  fs.rmSync(path.join(project, "页面索引.js"), { force: true });
  fs.rmSync(path.join(project, "构建/布局.js"), { force: true });
  fs.writeFileSync(path.join(project, "原型/小页面.html"),
    '<!DOCTYPE html><html><head><meta charset="UTF-8"><style>html,body{margin:0;width:375px;height:667px;background:#fff;font:14px sans-serif}</style></head>'
    + '<body><div style="padding:24px">小页面占位</div></body></html>', "utf8");
  fs.writeFileSync(path.join(project, "页面清单.js"), `window.画布清单 = {
  标题: '导出标题验收',
  导出文件名: '导出标题验收',
  名称: '项目管理系统原型\\n采购申请与三级审批流程（移动端 + 后台）',
  流程框: [
    { 名称: '登录与首页', 页面: [
      { 文件: '原型/示例-首页.html', 名称: '示例 · 首页', 箭头: '查看详情' },
      { 文件: '原型/示例-详情.html', 名称: '示例 · 详情（自定义组件）' },
    ] },
    { 名称: '${LONG_TITLE}', 页面: [ { 文件: '原型/小页面.html', 名称: '小页面', 宽度: 375, 高度: 667 } ] },
  ],
};
`, "utf8");

  const server = createStaticServer(project);
  const url = "http://127.0.0.1:" + (await listenSafePort(server)) + "/index.html";
  const outServer = createStaticServer(outDir);
  const outUrl = "http://127.0.0.1:" + (await listenSafePort(outServer));
  const browser = await pw.mod.chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: VIEWPORT, acceptDownloads: true });
  try {
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));
    const openCanvas = async () => {
      await page.goto(url, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => document.querySelectorAll("#world .group-frame").length >= 2 && document.querySelector("#world .canvas-maintitle"), null, { timeout: 20000 });
      await sleep(3000);
    };
    await openCanvas();
    check("实时画布：大标题两行、窄框的框名伸到框外", await page.evaluate(() => {
      const t = document.querySelector("#world .canvas-maintitle");
      const f = document.querySelectorAll("#world .group-frame")[1];
      return t.textContent.split("\n").length === 2 && f.querySelector(".group-frame-title").offsetWidth > f.offsetWidth;
    }));
    /* 图片格式切到 PNG：像素断言不受 JPG 压缩噪声影响 */
    await page.click("#exportLauncher");
    await page.click('#exportFormat [data-format="png"]');
    await page.keyboard.press("Escape");
    const exportClick = async (key) => {
      const [dl] = await Promise.all([
        page.waitForEvent("download", { timeout: 120000 }),
        page.evaluate((k) => document.querySelector('#exportMenu [data-export="' + k + '"]').click(), key),
      ]);
      return dl;
    };
    /* 看导出图用另一个页面：画布页不能离开 */
    const probePage = await context.newPage();
    const probe = (file, x0, x1, y0, y1, bg) => probePage.goto(outUrl + "/" + file)
      .then(() => probePage.evaluate(INK, { x0, x1, y0, y1, bg }));
    const size = (file) => probePage.goto(outUrl + "/" + file).then(() => probePage.evaluate(SIZE));

    /* ===== 1. HTML 画布 ===== */
    const live = await page.evaluate(GEOMETRY);
    const bg = live.bg;
    const dlHtml = await exportClick("html");
    const htmlFile = path.join(outDir, "导出画布.html");
    await dlHtml.saveAs(htmlFile);
    const view = await context.newPage();
    const viewErrors = [];
    view.on("pageerror", (e) => viewErrors.push(String(e).slice(0, 160)));
    await view.goto(pathToFileURL(htmlFile).href, { waitUntil: "load" });
    await sleep(600);
    const got = await view.evaluate(() => {
      const t = document.querySelector("#world .canvas-maintitle");
      const ft = document.querySelector("#world .group-frame .group-frame-title");
      const range = document.createRange();
      range.selectNodeContents(t);
      const tops = new Set(Array.from(range.getClientRects()).map((x) => Math.round(x.top * 100) / 100));
      return {
        styleW: t.style.width, styleH: t.style.height, cssW: parseFloat(getComputedStyle(t).width),
        lines: tops.size, scrollH: t.scrollHeight, clientH: t.clientHeight,
        titleBottom: t.getBoundingClientRect().bottom, frameTitleTop: ft.getBoundingClientRect().top,
      };
    });
    check("HTML 画布：大标题不写死宽高（宽随文字），行数等于 \\n 分出来的行数，内容没溢出盒子",
      got.styleW === "" && got.styleH === "" && got.lines === 2 && got.scrollH <= got.clientH + 1,
      JSON.stringify({ styleW: got.styleW, styleH: got.styleH, lines: got.lines, scrollH: got.scrollH, clientH: got.clientH }));
    check("HTML 画布：大标题的宽和实时画布上逐像素相同（不再被取整压窄）",
      Math.abs(got.cssW - live.title.cssW) < 0.01, got.cssW + " vs " + live.title.cssW);
    check("HTML 画布：整图取景下大标题压不到第一个框名", got.titleBottom <= got.frameTitleTop + 0.5,
      round1(got.titleBottom) + " vs " + round1(got.frameTitleTop));
    check("HTML 画布打开期间没有未捕获的错误", viewErrors.length === 0, viewErrors.slice(0, 3).join("；"));
    await view.close();

    /* ===== 2. 当前视图 ===== */
    for (const zoom of [0.3, 0.125]) {
      const pct = Math.round(zoom * 100) + "%";
      /* 缩到这一档，大标题下方 100 单位处对到屏幕 (800, 400)：大标题、框名、框线都在视口里 */
      await page.evaluate((z) => {
        const E = window.画布引擎;
        const t = document.querySelector("#world .canvas-maintitle");
        const wx = parseFloat(t.style.left) + 300, wy = parseFloat(t.style.top) + 100;
        E.view.zoom = z;
        E.view.panX = window.innerWidth / 2 - wx * z;
        E.view.panY = 400 - wy * z;
        E.updateTransform();
      }, zoom);
      await sleep(500);
      const g = await page.evaluate(GEOMETRY);
      const file = "view-" + zoom + ".png";
      const dlView = await exportClick("view");
      await dlView.saveAs(path.join(outDir, file));
      const dims = await size(file);
      const density = dims.w / VIEWPORT.width;
      check("当前视图 " + pct + "：按屏幕缩放比例 2 倍密度出图", Math.abs(density - 2) < 0.01 && dims.h === VIEWPORT.height * 2, dims.w + "x" + dims.h);
      const tx0 = (g.title.left + 2) * density, tx1 = (g.title.right - 2) * density;
      const lineH = 24 * 1.35;
      const gapRow = (g.title.top + (24 + lineH) / 2) * density;               /* 两行字身之间 */
      const gap = await probe(file, tx0, tx1, gapRow - 1, gapRow + 1, bg);
      check("当前视图 " + pct + "：两行大标题之间有一整行没有墨（行距没随缩放变密）", gap === 0, gap + " 个像素");
      const l1 = await probe(file, tx0, tx1, (g.title.top + 10) * density, (g.title.top + 14) * density, bg);
      const l2 = await probe(file, tx0, tx1, (g.title.top + lineH + 10) * density, (g.title.top + lineH + 14) * density, bg);
      check("当前视图 " + pct + "：两行大标题都画在页面上那块的位置里（第一行、第二行都有墨）", l1 > 0 && l2 > 0, l1 + " / " + l2);
      if (zoom === 0.3) {
        const fx0 = (g.frameTitle.left + 1) * density, fx1 = (g.frameTitle.right - 1) * density;
        const old = await probe(file, fx0, fx1, (g.borderTop - 50) * density, (g.borderTop - 34) * density, bg);
        check("当前视图 30%：框名不再整个按输出像素抬到框线上方 35px（那里没有墨）", old === 0, old + " 个像素");
        const now = await probe(file, fx0, fx1, (g.frameTitle.top + 3) * density, (g.frameTitle.bottom - 7) * density, bg);
        check("当前视图 30%：框名画在页面上的位置（贴着框线上方）", now > 0, now + " 个像素");
      }
    }

    /* ===== 3. 各虚线框 / 整个画布 ===== */
    await openCanvas();
    const narrow = await page.evaluate(() => {
      const f = document.querySelectorAll("#world .group-frame")[1];
      const t = f.querySelector(".group-frame-title");
      return { frameW: f.offsetWidth, titleW: t.offsetWidth, titleLeft: t.offsetLeft, titleTop: t.offsetTop, titleH: t.offsetHeight };
    });
    const dlF1 = await exportClick("frames");
    await dlF1.saveAs(path.join(outDir, "frame-1.png"));
    const dlF2 = await page.waitForEvent("download", { timeout: 120000 });    /* 第二张在第一张 400ms 后自动发出 */
    await dlF2.saveAs(path.join(outDir, "frame-2.png"));
    await sleep(800);
    const f2 = await size("frame-2.png");
    check("各虚线框：窄框那张是 PNG、文件名带着框名、图宽把伸到框外的框名算进去（框名右端 + 两侧 40px 边距）",
      /\.png$/i.test(dlF2.suggestedFilename()) && dlF2.suggestedFilename().includes(LONG_TITLE.slice(0, 10)) &&
        Math.abs(f2.w - (narrow.titleLeft + narrow.titleW + 80) * 2) <= 2,
      dlF2.suggestedFilename() + " / " + f2.w + "px，框 " + narrow.frameW + "，框名 " + narrow.titleW);
    /* 框名末尾 36px（以前在图外）：标题区在图里从框顶上 40px 起，字在该往下几像素到二十像素之间 */
    const tail = await probe("frame-2.png", (40 + narrow.titleLeft + narrow.titleW - 36) * 2, (40 + narrow.titleLeft + narrow.titleW - 4) * 2,
      (narrow.titleTop + 40 + 4) * 2, (narrow.titleTop + 40 + narrow.titleH) * 2, bg);
    check("各虚线框：框名末尾画出来了（以前被裁掉）", tail > 0, tail + " 个像素");
    const dlAll = await exportClick("all");
    await dlAll.saveAs(path.join(outDir, "all.png"));
    const all = await size("all.png");
    const widest = await page.evaluate(() => Math.max.apply(null, Array.from(document.querySelectorAll("#world .group-frame")).map((f) => f.offsetWidth)));
    check("整个画布：照常出图，宽 = 最宽的框 + 两侧 80px 边距", Math.abs(all.w - (widest + 160) * 2) <= 2, all.w + " vs " + (widest + 160) * 2);
    check("画布打开期间没有未捕获的错误", errors.length === 0, errors.slice(0, 3).join("；"));
    await probePage.close();
  } finally {
    await browser.close();
    server.close();
    outServer.close();
  }
  const failed = results.filter((r) => !r.ok);
  console.log("\n合计 " + results.length + " 项，失败 " + failed.length);
  process.exit(failed.length ? 1 : 0);
}
main().catch((err) => { console.error(err); process.exit(1); });
