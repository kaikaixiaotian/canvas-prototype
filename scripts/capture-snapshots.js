/* 给画布原型项目截一套导出用的高清快照。
   快照按 2 倍密度截（导出图里文字才清楚）。每页的尺寸不靠手填：先打开 index.html，从画布上读出每张卡的实际宽高，
   再逐页按这个宽高截图。截完记得打包，画布的「导出图片」才会用到这些快照：
     node 工具/pack-snapshots.js

   用法：node capture-snapshots.js <项目根目录> [--scale 2] [--only 文件名1,文件名2]
     <项目根目录>   含 index.html 和 页面清单.js 的那个文件夹
     --scale 2      截图密度，默认 2（页面里的 1 个像素截成 2×2 个图片像素）；要普通清晰度用 --scale 1
     --only         只重截这几页：文件名，不带路径，逗号隔开；不给就全部重截

   依赖：Node.js 和 Playwright（含 Chromium 浏览器）。脚本按 Node 的常规规则加载 playwright：
   本机全局装了、并且 NODE_PATH 指向了全局 node_modules 时能直接用；否则在技能的 scripts 目录里装一份：
     npm install playwright && npx playwright install chromium
   实在装不了：改用浏览器工具手工截，步骤见技能的 references/verify-export.md。 */
"use strict";
const fs = require("fs");
const path = require("path");
const { createStaticServer } = require("./serve.js");

/* ---------- 参数 ---------- */
const args = process.argv.slice(2);
const flagValue = (name) => {
  const i = args.indexOf(name);
  return i !== -1 ? args[i + 1] : undefined;
};
const ROOT = path.resolve(args.filter((a) => !a.startsWith("--"))[0] || ".");
const SCALE = Math.max(1, Math.min(4, Number(flagValue("--scale")) || 2));
const ONLY = flagValue("--only")
  ? String(flagValue("--only")).split(/[,，]/).map((s) => s.trim().replace(/\.html$/i, "")).filter(Boolean)
  : null;

/* 页面地址（可带参数）→ 快照输出路径。只认 原型/ 和 标注/ 两个目录；
   带参数的页面每套参数一张：文件名「页面名@参数」（? 记作 @，& = 原样保留），无参数时就是页面名 */
function snapshotPath(src) {
  const q = String(src || "").indexOf("?");
  const file = q === -1 ? String(src || "") : String(src).slice(0, q);
  const params = q === -1 ? "" : String(src).slice(q + 1);
  const parts = file.split("/");
  const dir = parts[0];
  const name = parts.slice(1).join("/");
  const ok = parts.length === 2 && (dir === "原型" || dir === "标注") && /^[^\/\\:*?"<>|]+\.html$/i.test(name);
  if (!ok) throw new Error("认不出这个页面地址，没有截：" + src);
  /* 快照文件名用 @ 分隔页面名和参数，页面名自己不能再带 @，否则打包时还原不回来 */
  if (name.indexOf("@") !== -1) throw new Error("页面文件名里不能有 @（它用来分隔页面名和参数），没有截：" + src);
  const pngName = params
    ? name.replace(/\.html$/i, "") + "@" + params + ".png"
    : name.replace(/\.html$/i, ".png");
  const out = path.join(ROOT, "快照", "_png", dir, pngName);
  if (out !== ROOT && !out.startsWith(ROOT + path.sep)) throw new Error("输出路径越出项目目录：" + out);
  return out;
}

async function main() {
  if (!fs.existsSync(path.join(ROOT, "index.html"))) {
    throw new Error("这个文件夹里没有 index.html，不是画布项目：" + ROOT);
  }
  let playwright;
  try {
    playwright = require("playwright");
  } catch (err) {
    throw new Error("找不到 Playwright。在技能的 scripts 目录里装一次即可：npm install playwright && npx playwright install chromium");
  }

  const server = createStaticServer(ROOT);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + server.address().port + "/";
  const browser = await playwright.chromium.launch({ headless: true });
  const done = [];
  try {
    /* deviceScaleFactor 就是截图密度：2 表示页面里的 1 个 CSS 像素截成 2×2 个图片像素 */
    const context = await browser.newContext({ deviceScaleFactor: SCALE, viewport: { width: 1600, height: 1000 } });
    const page = await context.newPage();

    /* 1. 打开画布，读出每张卡的实际宽高（页面自报的尺寸、清单兜底值都在这里生效） */
    await page.goto(origin + "index.html");
    await page.waitForFunction(() => document.querySelectorAll(".group-frame").length > 0, null, { timeout: 20000 });
    /* 网络慢时画布会先用兜底尺寸排版、等页面报来尺寸后再重排：等卡片尺寸稳定下来再读 */
    const sizeKey = () => page.evaluate(() => Array.from(document.querySelectorAll('.canvas-el[id^="page-"]'))
      .map((el) => el.offsetWidth + "x" + (el.offsetHeight - 40)).join("|"));
    let lastKey = await sizeKey();
    let quiet = 0;
    for (let i = 0; i < 60 && quiet < 1000; i += 1) {          /* 尺寸连续 1 秒不变才算稳定，最多再等 15 秒 */
      await page.waitForTimeout(250);
      const key = await sizeKey();
      quiet = key === lastKey ? quiet + 250 : 0;
      lastKey = key;
    }
    const cards = await page.evaluate(() => {
      const seen = new Set();
      const dropCanvasFlag = (src) => String(src || "").replace(/[?&]canvas=1/g, "").replace(/\?$/, "");
      return Array.from(document.querySelectorAll('.canvas-el[id^="page-"]')).map((el) => ({
        file: el.dataset.file || "",
        raw: el.querySelector("iframe").getAttribute("src") || "",
        src: dropCanvasFlag((el.dataset.src || el.querySelector("iframe").getAttribute("src") || "")),
        w: el.offsetWidth,
        h: el.offsetHeight - 40,                 /* 元素高度含卡片下方 40px 的编号留白 */
        annot: !!el.dataset.annot,
      })).filter((card) => (seen.has(card.src) ? false : seen.add(card.src)));
    });
    if (!cards.length) throw new Error("画布上没有页面，没有东西可截：" + ROOT);

    /* 2. 逐页截图：原型页按卡片的宽×高；标注页宽度用卡片的宽度，高度从标签页标题里读。
       访问地址用画布卡片里的原始地址（带 canvas=1，保证静态初始态）；快照文件名按去掉 canvas=1 后的完整地址命名 */
    for (const card of cards) {
      if (ONLY && !ONLY.some((name) => card.file === "原型/" + name + ".html" || card.file === "标注/" + name + ".html")) continue;
      const out = snapshotPath(card.src);
      fs.mkdirSync(path.dirname(out), { recursive: true });
      await page.setViewportSize({ width: card.w, height: card.annot ? 600 : card.h });
      await page.goto(origin + encodeURI(card.raw || card.src));
      await page.waitForLoadState("load");
      await page.evaluate(() => (document.fonts && document.fonts.ready ? document.fonts.ready : null));
      await page.waitForTimeout(card.annot ? 350 : 900);       /* 等字体、淡入动画稳定 */
      let height = card.h;
      if (card.annot) {
        const title = await page.title();
        const match = title.match(/(\d+)\s*px/);
        if (!match) throw new Error("读不到标注的高度（标签页标题里没有「画布卡高度」）：" + card.file);
        height = Number(match[1]);
        await page.setViewportSize({ width: card.w, height });
        await page.waitForTimeout(250);
      }
      await page.screenshot({ path: out });
      done.push(card.src + "  " + card.w + "×" + height + "  →  " + card.w * SCALE + "×" + height * SCALE + " px");
    }
  } finally {
    await browser.close();
    server.close();
  }

  console.log("项目：" + ROOT);
  console.log("截图密度：" + SCALE + "×（" + (SCALE === 1 ? "普通清晰度" : "高清") + "）");
  done.forEach((line) => console.log("  " + line));
  if (done.length) console.log("共 " + done.length + " 张。接着运行打包：node 工具/pack-snapshots.js");
  else console.log("（--only 指定的页面在画布上没有找到，没有截图）");
}

main().catch((err) => {
  console.error("截图失败：" + (err && err.message ? err.message : err));
  process.exit(1);
});
