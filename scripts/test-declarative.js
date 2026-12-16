/* P2 双轨对等验收（2.0）：JSON 声明式页面与 HTML 页能力对等——
   卡片尺寸、组件渲染、?scene 浮层、笔记区与角标、快照、导出、体检。
   用法：node scripts/test-declarative.js [项目根，默认 corpus/notes-demo]
   前置：build-corpus（含 N-声明页.page.js 与笔记）、build-layout、capture-snapshots 已跑。 */
"use strict";
const path = require("path");
const fs = require("fs");
const { spawnSync } = require("child_process");
const { createStaticServer, listenSafePort } = require("./serve.js");
const { chromium } = require("playwright");

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok });
  console.log((ok ? "通过 " : "失败 ") + name + (detail !== undefined && !ok ? "  （" + String(detail).slice(0, 180) + "）" : ""));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const root = path.resolve(process.argv[2] || path.join(__dirname, "../corpus/notes-demo"));
  const server = createStaticServer(root);
  const port = await listenSafePort(server);
  const origin = "http://127.0.0.1:" + port;
  const browser = await chromium.launch({ headless: true });
  const errors = [];
  try {
    const page = await (await browser.newContext({ viewport: { width: 1700, height: 1000 } })).newPage();
    page.on("pageerror", (e) => errors.push(String(e).slice(0, 150)));
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 150)); });
    await page.goto(origin + "/index.html", { waitUntil: "domcontentloaded" });
    await sleep(4000);

    /* ① 卡片：dataset 与尺寸 = 声明 */
    const card = await page.evaluate(() => {
      const el = Array.from(document.querySelectorAll('#world .canvas-el[id^="page-"]'))
        .find((c) => (c.dataset.file || "").endsWith(".page.js"));
      return el ? { file: el.dataset.file, src: el.dataset.src, w: el.offsetWidth, h: el.offsetHeight - 40 } : null;
    });
    check("JSON 页卡片 dataset.file 保持清单文件名", card && card.file === "原型/N-声明页.page.js", card && card.file);
    check("JSON 页卡片尺寸 = 声明 1440×900", card && card.w === 1440 && card.h === 900, card && (card.w + "x" + card.h));

    /* ② 壳内组件渲染与 data-note */
    const frame = page.frames().find((f) => decodeURIComponent(f.url()).includes("声明页.html"));
    check("声明页壳 iframe 加载", !!frame);
    if (frame) {
      const dom = await frame.evaluate(() => ({
        shell: !!document.querySelector("demo-shell"),
        list: !!document.querySelector("demo-list"),
        btn: !!document.querySelector('[data-note="btn-new"]'),
        size: document.documentElement.getAttribute("data-page-size"),
      }));
      check("壳内组件树渲染（demo-shell/demo-list）", dom.shell && dom.list, JSON.stringify(dom));
      check("壳内 data-note 锚点", dom.btn);
      check("壳内尺寸声明", dom.size === "1440x900", dom.size);
    }

    /* ③ ?scene=done 浮层（单独打开壳地址） */
    const p2 = await page.context().newPage();
    await p2.goto(origin + "/资源/声明页.html?页=" + encodeURIComponent("../原型/N-声明页.page.js") + "&scene=done&canvas=1",
      { waitUntil: "domcontentloaded" });
    await sleep(1500);
    const dialog = await p2.evaluate(() => {
      const el = document.getElementById("new-dialog");
      return el ? el.textContent : null;
    });
    check("?scene=done 浮层渲染", !!dialog && dialog.includes("完成弹窗"), dialog);
    await p2.close();

    /* ④ 笔记区与角标：双击 JSON 卡 → 面板打开、btn-new 角标在 */
    const pt = await page.evaluate(() => {
      const el = Array.from(document.querySelectorAll('#world .canvas-el[id^="page-"]'))
        .find((c) => (c.dataset.file || "").endsWith(".page.js"));
      el.scrollIntoView();
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + Math.min(r.height / 2, 200) };
    });
    await page.mouse.dblclick(pt.x, pt.y);
    await page.waitForSelector("#notePanel:not([hidden])", { timeout: 15000 });
    await sleep(600);
    check("双击 JSON 卡笔记区打开（@page 层）", true);
    const badges = await page.evaluate(() =>
      Array.from(document.querySelectorAll('.note-badge-wrap')).map((w) => w.dataset.key));
    check("JSON 页 btn-new 角标存在", badges.includes("btn-new"), badges.join(","));

    /* ⑤ 快照文件 */
    check("JSON 页快照文件存在", fs.existsSync(path.join(root, "快照/_webp/原型/N-声明页.webp")));

    /* ⑥ 导出 HTML 画布：含 JSON 页快照（快照源消歧验证） */
    await page.keyboard.press("Escape");
    await page.click("#exportLauncher");
    await page.waitForSelector('#exportMenu [data-export="html"]', { state: "visible", timeout: 8000 });
    const dlPromise = page.waitForEvent("download", { timeout: 60000 });
    await page.click('#exportMenu [data-export="html"]');
    const dl = await dlPromise;
    const html = fs.readFileSync(await dl.path(), "utf8");
    check("导出 HTML 含 JSON 页条目", html.includes("N-声明页"), "");
    check("导出 HTML 内嵌 WebP 图片", html.includes("data:image/webp"), "");

    /* ⑦ 2.0 体检（旧版规则 + schema / 组件登记） */
    const lint = spawnSync(process.execPath,
      [path.join(__dirname, "lint-2.js"), root], { encoding: "utf8" });
    check("体检通过（错误 0）", lint.status === 0, (lint.stdout || "").split("\n").filter((l) => l.includes("错误")).slice(0, 3).join("；"));

    check("全程无控制台错误", errors.length === 0, errors.slice(0, 3).join("；"));
  } finally {
    await browser.close().catch(() => {});
    server.close();
  }
  const failed = results.filter((r) => !r.ok);
  console.log("\n合计 " + results.length + " 条，通过 " + (results.length - failed.length) + "，失败 " + failed.length);
  process.exit(failed.length ? 1 : 0);
}
main().catch((err) => { console.error(err); process.exit(1); });