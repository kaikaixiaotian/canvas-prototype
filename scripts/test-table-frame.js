/* 表格选框验收（2.3 补）：数据表格格子（.x-table-wrap 滚动容器里）的悬停 / 选中框，四条边都要完整可见。
   背景：outline 会被 overflow ≠ visible 的祖先裁到容器可视区里，贴着容器内缘的格子（末列、表头行）
   朝外的边整条看不见——资源/预览桥.js（和 声明页.js 的 装预览桥）对滚动容器里的元素改画覆盖框：
   几何照 outline 的算（格子外扩 offset 2 + 线宽 2），按「格子看得见的部分」外扩开窗裁剪。
   查：悬停 / 选中 / 空状态 / 横向滚动裁剪 / 滚动跟随 / 普通元素仍走 outline / 画布预览清除 /
   声明页轨道（?预览=1）同一套行为。几何断言：修后框的四条边都不被 wrap 裁掉（贴边格子框压着容器边框画出来）。
   用法：node scripts/test-table-frame.js   （临时项目与截图放系统临时目录，不进仓库） */
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const { createStaticServer, listenSafePort } = require("./serve.js");
const { chromium } = require("playwright");
const cli = require("./prototype-cli.js");
const 补丁 = require("../assets/template/资源/页面补丁.js");

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok });
  console.log((ok ? "通过 " : "失败 ") + name + (detail !== undefined && !ok ? "  （" + String(detail).slice(0, 300) + "）" : ""));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const 近 = (a, b, 差) => Math.abs(a - b) <= (差 || 0.6);
/* 线盒四条边都落在裁剪窗里（右、下不许探出窗外——探出去就被 overflow:hidden 裁掉） */
const 线在窗内 = (m) => !!m.线 && !!m.窗 && m.线.左 >= m.窗.左 - 0.01 && m.线.上 >= m.窗.上 - 0.01 && m.线.右 <= m.窗.右 + 0.01 && m.线.下 <= m.窗.下 + 0.01;
/* 线盒 = 目标外扩 4（offset 2 + 线宽 2，和 outline 的几何一样）；裁剪时按可视交集 */
const 线合 = (m, 盒) => 近(m.线.左, 盒.左 - 4) && 近(m.线.上, 盒.上 - 4) && 近(m.线.右, 盒.右 + 4) && 近(m.线.下, 盒.下 + 4);

/* 特例页：宽表（列宽 200×4，wrap 只有 420 宽 → 横向滚动）、空表、不套外壳的卡片（普通元素走 outline） */
const 特例页 = `<!DOCTYPE html>
<html lang="zh-CN" data-page-name="框特例" data-page-size="900x600">
<head>
<meta charset="utf-8">
<title>框特例</title>
<link rel="stylesheet" href="组件/公共/令牌.css">
<link rel="stylesheet" href="组件/公共/基础.css">
<link rel="stylesheet" href="../资源/套件/套件.css">
</head>
<body>
<x-card title="宽表" data-note="wide-card" style="margin:20px">
  <x-table src="#宽表数据" data-note="wide-table" style="width:420px"></x-table>
</x-card>
<x-card title="空表" data-note="empty-card" style="margin:20px">
  <x-table src="#空数据" data-note="empty-table"></x-table>
</x-card>
<script type="application/json" id="宽表数据">
{ "columns": [
    { "title": "甲", "key": "a" },
    { "title": "乙", "key": "b" },
    { "title": "丙", "key": "c" },
    { "title": "丁", "key": "d", "align": "right" }
  ],
  "rows": [ { "a": "<span style=\\"display:inline-block;width:700px;height:8px\\"></span>", "b": "2", "c": "3", "d": "4" } ] }
</script>
<script type="application/json" id="空数据">
{ "columns": [ { "title": "甲", "key": "a" } ], "rows": [] }
</script>
<script src="组件/公共/图标.js"></script>
<script src="组件/公共/跳转.js"></script>
<script src="组件/公共/基础.js"></script>
<script src="../资源/套件/套件.js"></script>
<script src="../资源/画布桥.js"></script>
</body>
</html>`;

/* 声明页轨道用的定义（?预览=1 + sessionStorage）：滚动容器里的普通元素 */
const 声明定义 = {
  名称: "框声明", 尺寸: "900x600",
  根: { 标签: "div", 属性: { style: "padding:20px" }, 子级: [
    { 标签: "div", 属性: { style: "width:300px;height:60px;overflow:auto;border:1px solid #ccc", "data-note": "scroller" },
      子级: [ { 标签: "div", 属性: { style: "width:600px;height:30px" }, 文本: "滚出来的格子" } ] },
  ] },
};

/* 预览桥的宿主页：iframe 按 ?页= 装预览文本（桥只在 iframe 里生效；宿主和预览页同在 原型/ 下） */
const 宿主页 = `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>框测试宿主</title></head>
<body style="margin:0">
<iframe id="f" style="display:block;width:1200px;height:820px;border:0"></iframe>
<script>
  var p = new URLSearchParams(location.search).get("页") || "框测试.html";
  document.getElementById("f").src = p;
</script>
</body></html>`;

/* 预览文本 = 页面原文 + data-画布节点（补丁.预览，与页面拼装台 previewNow 同一条路），末尾自带 预览桥 <script> */
function 预览文本(原文) {
  const def = 补丁.建模(原文, { 组件登记: {} }).def;
  return 补丁.预览(原文, 补丁.路径表(def));
}

/* iframe 里把悬停 / 点选做出来再量：框（覆盖窗）和格子（目标）的几何 */
const 量 = (frame, sel) => frame.evaluate((sel) => {
  const t = document.querySelector(sel);
  if (!t) return { err: "找不到 " + sel };
  t.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
  const r = (x) => { const b = x.getBoundingClientRect(); return { 左: b.left, 上: b.top, 右: b.right, 下: b.bottom, 宽: b.width, 高: b.height }; };
  const 盒 = Array.prototype.filter.call(document.querySelectorAll("body > div > div"), (x) => x.parentNode.style.zIndex === "2147483647" && x.style.display !== "none");
  const 窗 = 盒.length ? r(盒[盒.length - 1]) : null;
  /* 框本体 = 裁剪窗里那个带边框的线盒（线画在它的四条边上）；光量窗不够——窗对了、线盒摆歪，
     右边线和下边线一样会落到窗外被裁掉（试用反馈：所有组件的悬停框都缺右、下两条边） */
  const 线盒 = 盒.length ? 盒[盒.length - 1].firstElementChild : null;
  const 线 = 线盒 ? r(线盒) : null;
  const wrap = t.closest(".x-table-wrap");
  return {
    目标: r(t), 窗: 窗, 线: 线, 线样式: 线盒 ? getComputedStyle(线盒).borderTopStyle + " " + getComputedStyle(线盒).borderTopWidth : "",
    类: t.getAttribute("class") || "",
    outline: getComputedStyle(t).outlineStyle,
    窗在wrap里: 盒.length ? (wrap ? wrap.contains(盒[盒.length - 1]) : false) : null,
    wrap可视: wrap ? (() => { const b = wrap.getBoundingClientRect(); const s = getComputedStyle(wrap);
      return { 左: b.left + parseFloat(s.borderLeftWidth), 上: b.top + parseFloat(s.borderTopWidth), 右: b.right - parseFloat(s.borderRightWidth), 下: b.bottom - parseFloat(s.borderBottomWidth) }; })() : null,
  };
}, sel);

async function main() {
  const out = path.join(os.tmpdir(), "test-table-frame-" + process.pid);
  const project = path.join(out, "项目");
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(project, { recursive: true });
  cli.main(["new", project, "--title", "框测试", "--no-sync"]);

  /* 主页面：示例首页（套件组件、x-shell 外壳）原样出预览文本（new 骨架只带 首页.html，示例页单独拷） */
  const 原文 = fs.readFileSync(path.join(__dirname, "../assets/template/原型/示例-首页.html"), "utf8");
  fs.writeFileSync(path.join(project, "原型/示例-首页.html"), 原文, "utf8");
  fs.writeFileSync(path.join(project, "原型/框测试.html"), 预览文本(原文), "utf8");
  fs.writeFileSync(path.join(project, "原型/框特例.html"), 预览文本(特例页), "utf8");
  fs.writeFileSync(path.join(project, "原型/框宿主.html"), 宿主页, "utf8");

  const server = createStaticServer(project);
  const port = await listenSafePort(server);
  const origin = "http://127.0.0.1:" + port;
  const browser = await chromium.launch({ headless: true });
  const errors = [];
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => errors.push(String(e).slice(0, 200)));
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 160) + " @ " + ((m.location() && m.location().url) || "")); });

    /* —— 主页面：表头 / 末列格子的悬停与选中，四条边都不缺 —— */
    await page.goto(origin + "/原型/框宿主.html?页=" + encodeURIComponent("框测试.html"), { waitUntil: "load" });
    const frame = await (async () => {
      for (let i = 0; i < 50; i += 1) {
        const f = page.frames().find((x) => x !== page.mainFrame() && decodeURIComponent(x.url()).includes("框测试"));
        if (f) { try { if (await f.locator('th[data-x-路径="columns.3.title"]').count()) return f; } catch (e) { /* 还没出 */ } }
        await sleep(200);
      }
      throw new Error("预览 iframe 没起来");
    })();
    await sleep(500);

    const 表头 = await 量(frame, 'th[data-x-路径="columns.3.title"]');
    let 格 = 表头.目标, 框 = 表头.窗;
    check("表头悬停：类照加（悬停 + 覆盖），outline 本体关掉", 表头.类.indexOf("画布预览悬停") !== -1 && 表头.类.indexOf("画布预览覆盖") !== -1 && 表头.outline === "none", 表头.类 + " / " + 表头.outline);
    check("表头悬停：框 = 格子外扩 offset2+线宽2（四条边都在）", !!框 && 近(框.左, 格.左 - 4) && 近(框.上, 格.上 - 4) && 近(框.右, 格.右 + 4) && 近(框.下, 格.下 + 4), JSON.stringify([框, 格]));
    check("表头悬停：框挂在页面顶层（不在 .x-table-wrap 里，滚动容器裁不到）", 表头.窗在wrap里 === false, String(表头.窗在wrap里));
    check("表头悬停：右缘整条画出来（压着 wrap 内缘往外画，不被裁）", !!框 && 表头.wrap可视 && 框.右 > 表头.wrap可视.右 - 0.6 && 近(框.右, 格.右 + 4), JSON.stringify([框 && 框.右, 表头.wrap可视 && 表头.wrap可视.右, 格 && 格.右]));
    check("表头悬停：上缘整条画出来", !!框 && 表头.wrap可视 && 框.上 < 表头.wrap可视.上 + 0.6 && 近(框.上, 格.上 - 4), JSON.stringify([框 && 框.上, 表头.wrap可视 && 表头.wrap可视.上, 格 && 格.上]));
    check("表头悬停：框本体（线盒）= 格子外扩4，四条边都落在裁剪窗内（右、下整条画得出来）", 线合(表头, 格) && 线在窗内(表头) && 表头.线样式.indexOf("dashed") === 0, JSON.stringify([表头.线, 表头.窗, 格, 表头.线样式]));

    /* 先悬停末列格子（此时还没有点选，覆盖窗只有悬停这一个），再回头点表头验选中 */
    const 末格 = await 量(frame, 'td[data-x-路径="rows.0.action"]');
    check("末列格子悬停：框 = 格子外扩4，右缘不被 wrap 裁", 末格.类.indexOf("画布预览覆盖") !== -1 && 末格.outline === "none" && !!末格.窗 &&
      近(末格.窗.左, 末格.目标.左 - 4) && 近(末格.窗.上, 末格.目标.上 - 4) && 近(末格.窗.右, 末格.目标.右 + 4) && 近(末格.窗.下, 末格.目标.下 + 4) &&
      末格.窗.右 > 末格.wrap可视.右 - 0.6, JSON.stringify([末格.窗, 末格.目标, 末格.wrap可视]));
    await page.screenshot({ path: path.join(out, "悬停末列格.png"), clip: { x: 0, y: 0, width: 1200, height: 500 } });

    await frame.evaluate(() => document.querySelector('th[data-x-路径="columns.3.title"]').dispatchEvent(new MouseEvent("click", { bubbles: true })));
    await sleep(200);
    const 表头选中 = await 量(frame, 'th[data-x-路径="columns.3.title"]');
    check("表头点选：类照加（选中 + 覆盖），框 = 格子外扩4", 表头选中.类.indexOf("画布预览选中") !== -1 && 表头选中.类.indexOf("画布预览覆盖") !== -1 && 表头选中.outline === "none" &&
      !!表头选中.窗 && 近(表头选中.窗.左, 表头选中.目标.左 - 4) && 近(表头选中.窗.右, 表头选中.目标.右 + 4) && 近(表头选中.窗.上, 表头选中.目标.上 - 4) && 近(表头选中.窗.下, 表头选中.目标.下 + 4), JSON.stringify([表头选中.类, 表头选中.outline, 表头选中.窗]));
    check("表头点选：框本体（线盒）= 格子外扩4、落在裁剪窗内，实线", 线合(表头选中, 表头选中.目标) && 线在窗内(表头选中) && 表头选中.线样式.indexOf("solid") === 0, JSON.stringify([表头选中.线, 表头选中.窗, 表头选中.目标, 表头选中.线样式]));
    await page.screenshot({ path: path.join(out, "选中表头.png"), clip: { x: 0, y: 0, width: 1200, height: 500 } });

    /* 画布预览清除（父窗口从宿主页发进 iframe 的）：类和框都清掉 */
    await page.evaluate(() => { document.getElementById("f").contentWindow.postMessage({ type: "画布预览清除" }, "*"); });
    await sleep(200);
    const 清后 = await frame.evaluate(() => {
      const t = document.querySelector('th[data-x-路径="columns.3.title"]');
      const 盒 = Array.prototype.filter.call(document.querySelectorAll("body > div > div"), (x) => x.parentNode.style.zIndex === "2147483647");
      return { 类: t.getAttribute("class") || "", 窗: 盒.map((x) => x.style.display) };
    });
    check("画布预览清除：类和覆盖框都清掉", 清后.类.indexOf("画布预览") === -1 && 清后.窗.every((d) => d === "none"), JSON.stringify(清后));

    /* 外壳的内容区自己就是滚动容器（.x-shell__body overflow:auto）——带外壳的页面里每个组件都走覆盖框，
       不只是表格里的格子。普通块（页头）的框同样要四条边齐全（试用反馈：虚线框的下边线和右边线全局看不见） */
    const 页头 = await 量(frame, "x-page-head");
    check("外壳里的普通块（页头）悬停：走覆盖框，框本体 = 块外扩4、四条边都落在裁剪窗内", 页头.类.indexOf("画布预览悬停") !== -1 && 页头.类.indexOf("画布预览覆盖") !== -1 && 页头.outline === "none" &&
      线合(页头, 页头.目标) && 线在窗内(页头), JSON.stringify([页头.类, 页头.outline, 页头.线, 页头.窗, 页头.目标]));
    await page.screenshot({ path: path.join(out, "悬停页头.png"), clip: { x: 0, y: 0, width: 1200, height: 500 } });
    const 页头格 = await 量(frame, 'x-stat[data-note], x-grid x-stat');
    check("外壳里的统计卡悬停：框本体 = 卡外扩4、四条边都落在裁剪窗内", 页头格.类.indexOf("画布预览覆盖") !== -1 && 线合(页头格, 页头格.目标) && 线在窗内(页头格), JSON.stringify([页头格.类, 页头格.线, 页头格.窗, 页头格.目标]));

    /* —— 特例页：空状态、普通元素走 outline、横向滚动裁剪、滚动跟随 —— */
    await page.goto(origin + "/原型/框宿主.html?页=" + encodeURIComponent("框特例.html"), { waitUntil: "load" });
    const 特例 = await (async () => {
      for (let i = 0; i < 50; i += 1) {
        const f = page.frames().find((x) => x !== page.mainFrame() && decodeURIComponent(x.url()).includes("框特例"));
        if (f) { try { if (await f.locator(".x-table__empty").count()) return f; } catch (e) { /* 还没出 */ } }
        await sleep(200);
      }
      throw new Error("特例 iframe 没起来");
    })();
    await sleep(500);

    const 空表 = await 量(特例, 'p[data-x-路径="@empty"]');
    check("空状态悬停：框 = 格子外扩4，四条边完整（提示在 wrap 里也走覆盖框）", 空表.类.indexOf("画布预览悬停") !== -1 && 空表.类.indexOf("画布预览覆盖") !== -1 && 空表.outline === "none" &&
      !!空表.窗 && 近(空表.窗.左, 空表.目标.左 - 4) && 近(空表.窗.右, 空表.目标.右 + 4) && 近(空表.窗.上, 空表.目标.上 - 4) && 近(空表.窗.下, 空表.目标.下 + 4), JSON.stringify([空表.类, 空表.窗]));

    const 卡 = await 量(特例, 'x-card[data-note="wide-card"]');
    check("普通元素（不在滚动容器里）仍走 outline：类没有覆盖、outline dashed、无覆盖窗", 卡.类.indexOf("画布预览悬停") !== -1 && 卡.类.indexOf("画布预览覆盖") === -1 && 卡.outline === "dashed" && !卡.窗, JSON.stringify([卡.类, 卡.outline]));

    /* 宽表横向滚动（表格 851 宽、wrap 418）：滚到 240，末列表头（表格内 806..851）整个滚出可视区 */
    await 特例.evaluate(() => { document.querySelector('x-table[data-note="wide-table"] .x-table-wrap').scrollLeft = 240; });
    await sleep(150);
    const 滚没 = await 量(特例, 'th[data-x-路径="columns.3.title"]');
    check("横向滚动：格子整个滚出可视区时框不画（不悬在滚出去的位置上）", !滚没.窗 && 滚没.类.indexOf("画布预览覆盖") !== -1, JSON.stringify([滚没.窗, 滚没.目标, 滚没.wrap可视]));

    /* 滚到 410：末列表头只剩左半截可见，框按可视交集裁 */
    await 特例.evaluate(() => { document.querySelector('x-table[data-note="wide-table"] .x-table-wrap').scrollLeft = 410; });
    await sleep(150);
    const 滚格 = await 量(特例, 'th[data-x-路径="columns.3.title"]');
    const 期望右 = Math.min(滚格.目标.右, 滚格.wrap可视.右) + 4;   /* 框 = 格子可视部分外扩4 */
    check("横向滚动：末列表头滚出一截，框跟着可视交集裁（窗右缘 = min(格右, wrap可视右) + 4，不画到滚出去的区域）",
      !!滚格.窗 && 近(滚格.窗.右, 期望右) && 滚格.窗.右 < 滚格.目标.右 + 4 - 1, JSON.stringify([滚格.窗, 滚格.目标, 滚格.wrap可视, 期望右]));
    check("横向滚动：框左缘也跟着可视交集（窗左缘 = max(格左, wrap可视左) − 4）",
      !!滚格.窗 && 近(滚格.窗.左, Math.max(滚格.目标.左, 滚格.wrap可视.左) - 4), JSON.stringify([滚格.窗 && 滚格.窗.左, 滚格.目标 && 滚格.目标.左, 滚格.wrap可视 && 滚格.wrap可视.左]));
    await page.screenshot({ path: path.join(out, "横向滚动.png"), clip: { x: 0, y: 0, width: 1200, height: 400 } });

    /* 滚动跟随：再滚 15（悬停不动，靠 scroll 事件 / rAF 重画），框跟着可视区走 */
    const 滚格2 = await 特例.evaluate(async (sel) => {
      document.querySelector('x-table[data-note="wide-table"] .x-table-wrap').scrollLeft = 425;
      await new Promise((r) => setTimeout(r, 150));
      const t = document.querySelector(sel);
      const 盒 = Array.prototype.filter.call(document.querySelectorAll("body > div > div"), (x) => x.parentNode.style.zIndex === "2147483647" && x.style.display !== "none");
      const r = (x) => { const b = x.getBoundingClientRect(); return { 左: b.left, 右: b.right }; };
      const w = t.closest(".x-table-wrap"); const b = w.getBoundingClientRect(); const s = getComputedStyle(w);
      return { 窗: 盒.map(r)[盒.length - 1] || null, 格: r(t), wrap可视: { 左: b.left + parseFloat(s.borderLeftWidth), 右: b.right - parseFloat(s.borderRightWidth) } };
    }, 'th[data-x-路径="columns.3.title"]');
    check("滚动跟随：wrap 再滚后框跟着可视区走（窗 = 格子可视部分外扩4）", 滚格2.窗 &&
      近(滚格2.窗.左, Math.max(滚格2.格.左, 滚格2.wrap可视.左) - 4) && 近(滚格2.窗.右, Math.min(滚格2.格.右, 滚格2.wrap可视.右) + 4), JSON.stringify([滚格2.窗, 滚格2.格, 滚格2.wrap可视]));

    /* 布局跟随（不发事件）：悬停不动，上面的卡片挪高 37px（字体迟到、过渡动画挪位置都是这类，不发 scroll / resize），
       框要靠每帧重画跟着走——只靠 scroll / resize 事件的话会停在老位置上 */
    const 挪 = await 特例.evaluate(async () => {
      const t = document.querySelector('th[data-x-路径="columns.3.title"]');
      const 前 = t.getBoundingClientRect().top;
      document.querySelector('x-card[data-note="wide-card"]').style.marginTop = "57px";   /* 原来是 20px */
      await new Promise((r) => setTimeout(r, 200));
      const 盒 = Array.prototype.filter.call(document.querySelectorAll("body > div > div"), (x) => x.parentNode.style.zIndex === "2147483647" && x.style.display !== "none");
      const b = 盒.length ? 盒[盒.length - 1].getBoundingClientRect() : null;
      return { 前: 前, 后: t.getBoundingClientRect().top, 窗上: b ? b.top : null };
    });
    check("布局跟随：不发 scroll / resize 的布局变化（上方卡片挪高），框跟着重画（窗上缘 = 格子上缘 − 4）",
      挪.后 - 挪.前 > 30 && 挪.窗上 !== null && 近(挪.窗上, 挪.后 - 4), JSON.stringify(挪));

    /* —— 声明页轨道（声明页.html?预览=1，装预览桥同一套画法） —— */
    await page.goto(origin + "/index.html", { waitUntil: "load" });
    await page.evaluate((def) => sessionStorage.setItem("画布页面预览:框声明", JSON.stringify(def)), 声明定义);
    await page.goto(origin + "/资源/声明页.html?页=框声明&预览=1", { waitUntil: "load" });
    await page.waitForSelector('[data-note="scroller"] div', { timeout: 8000 }).catch(() => {});
    await sleep(400);
    const 声明量 = await page.evaluate(() => {
      const t = document.querySelector('[data-note="scroller"] div');
      if (!t) return { err: "声明页里没找到格子" };
      t.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
      const r = (x) => { const b = x.getBoundingClientRect(); return { 左: b.left, 上: b.top, 右: b.right, 下: b.bottom }; };
      const 盒 = Array.prototype.filter.call(document.querySelectorAll("body > div > div"), (x) => x.parentNode.style.zIndex === "2147483647");
      const w = t.parentNode.getBoundingClientRect(); const s = getComputedStyle(t.parentNode);
      return { 类: t.getAttribute("class") || "", outline: getComputedStyle(t).outlineStyle, 窗: 盒.map(r)[盒.length - 1] || null, 目标: r(t),
        可视: { 左: w.left + parseFloat(s.borderLeftWidth), 右: w.right - parseFloat(s.borderRightWidth), 上: w.top + parseFloat(s.borderTopWidth), 下: w.bottom - parseFloat(s.borderBottomWidth) } };
    });
    check("声明页轨道：滚动容器里的元素悬停走覆盖框（类 + outline none）", !声明量.err && 声明量.类.indexOf("画布预览覆盖") !== -1 && 声明量.outline === "none", JSON.stringify(声明量.类 || 声明量));
    check("声明页轨道：框挂在页面顶层、按可视交集外扩4（左右被 300 宽滚出区裁、上下完整）", !声明量.err && !!声明量.窗 &&
      近(声明量.窗.左, Math.max(声明量.目标.左, 声明量.可视.左) - 4) && 近(声明量.窗.右, Math.min(声明量.目标.右, 声明量.可视.右) + 4) &&
      近(声明量.窗.上, 声明量.目标.上 - 4) && 近(声明量.窗.下, 声明量.目标.下 + 4), JSON.stringify([声明量.窗, 声明量.目标, 声明量.可视]));

    const unexpected = errors.filter((e) => !/^\[套件\] <x-table>/.test(e) &&
      !(e.indexOf("Failed to load resource") !== -1 && (e.indexOf("%E7%AC%94%E8%AE%B0%E6%B8%85%E5%8D%95.js") !== -1 || e.indexOf("%E6%9E%84%E5%BB%BA/%E5%B8%83%E5%B1%80.js") !== -1 || e.indexOf("%E8%B7%AF%E7%94%B1.js") !== -1)));   /* new --no-sync 的项目没有 笔记清单.js / 构建/布局.js，路由.js 本来就可选：页面按设计兜底，缺了不报错 */
    check("全程没有脚本报错", unexpected.length === 0, unexpected.join(" | "));
  } finally {
    await browser.close();
    server.close();
  }
  const failed = results.filter((x) => !x.ok);
  console.log("\n表格选框验收：" + results.length + " 项，失败 " + failed.length + "；截图在 " + out);
  process.exit(failed.length ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
