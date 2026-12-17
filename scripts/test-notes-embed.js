/* 笔记里嵌入页面（x-page，重构方案 3.6 / 5.9 后半）——仓库侧验收：
   带笔记导出的单文件 HTML 画布里，笔记正文中的页面嵌入块照常显示、断网能开、
   ?scene= 状态浮层能显示出来；体检规则的正反例在 test-lint-rules.js（8b 节）已覆盖，这里不重复。
   用法：node scripts/test-notes-embed.js [项目根，默认 corpus/notes-demo]
   做什么：
     1. 起项目自带的本地服务（资源/本地服务.js：注入令牌 + api/notes/export），
        打开 index.html，点「导出 → HTML 画布」，把下载的单文件落盘到 out/。
     2. 断言导出 HTML 里有两块页面嵌入（canvas-page: 内部记号，N-状态页带 done、示例页A 不带）。
     3. 断网（context.setOffline(true)）用 file:// 打开导出文件，点「全语法样例」的笔记角标，
        笔记区里两块嵌入都在（标题条、iframe 挂上 srcdoc、按页面比例撑出高度）；
        ?scene=done 那块的页面里 done-dialog 浮层是显示出来的，不带状态的那块没有浮层。
     4. 断网打开全程没有网络请求、没有未捕获错误。
   前置：语料已是最新（不需要重建）；没装 Playwright 时按 scripts/lib/playwright-avail.js 的约定提示并跳过。 */
"use strict";
const path = require("path");
const fs = require("fs");
const { pathToFileURL } = require("url");
const { startService } = require("./lib/local-service.js");
const { findPlaywright } = require("./lib/playwright-avail.js");

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok });
  console.log((ok ? "通过 " : "失败 ") + name + (detail !== undefined && !ok ? "  （" + String(detail).slice(0, 300) + "）" : ""));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const pw = findPlaywright();
  if (!pw.ok) {
    console.log("跳过 " + pw.提示);
    return;
  }
  const root = path.resolve(process.argv[2] || path.join(__dirname, "../corpus/notes-demo"));
  const outDir = path.join(__dirname, "../out", "test-notes-embed-" + process.pid);
  fs.mkdirSync(outDir, { recursive: true });
  const exported = path.join(outDir, "导出画布.html");

  const svc = await startService(root);
  const browser = await pw.mod.chromium.launch({ headless: true });
  try {
    /* ① 带笔记导出：本地服务下打开画布，点导出 HTML 画布，单文件落盘 */
    const page = await (await browser.newContext({ viewport: { width: 1700, height: 1000 } })).newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));
    await page.goto(svc.url + "/index.html", { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => document.querySelectorAll("#world .canvas-el[id^=\"page-\"]").length > 0, null, { timeout: 20000 });
    await sleep(1500);
    const waitDownload = page.waitForEvent("download", { timeout: 120000 });
    await page.click("#exportLauncher");
    await page.click("#exportMenu [data-export=\"html\"]");
    const download = await waitDownload;
    await download.saveAs(exported);
    await page.waitForFunction(() => {
      const t = document.getElementById("exportToast");
      return t && t.classList.contains("is-show") && /已导出单文件/.test(t.textContent);
    }, null, { timeout: 30000 });
    const toast = await page.evaluate(() => document.getElementById("exportToast").textContent);
    check("带笔记导出：单文件落盘、提示没有打包失败 / 参数不生效",
      /\.html$/i.test(download.suggestedFilename()) && fs.statSync(exported).size > 100000 &&
        !/没拼进文件|没按约定读参数|外链/.test(toast), toast.slice(0, 200));

    /* ② 导出 HTML 里有页面嵌入块：内部记号（canvas-page: 页路径 + scene）+ 尺寸。
       笔记正文在 scene 数据的 JSON 字符串里，引号是 \" 转义的，按 class=… 裸子串查 */
    const html = fs.readFileSync(exported, "utf8");
    check("导出 HTML 含两块页面嵌入（嵌入 iframe 标签正好两个）",
      (html.match(/class=\\?"note-page-frame\\?"/g) || []).length === 2, String((html.match(/class=\\?"note-page-frame\\?"/g) || []).length));
    check("导出 HTML 含带状态那块的内部记号（canvas-page:原型/N-状态页.html?scene=done）",
      html.includes("canvas-page:原型/N-状态页.html?scene=done"));
    check("导出 HTML 含不带状态那块的内部记号（canvas-page:原型/示例页A.html）",
      html.includes("canvas-page:原型/示例页A.html"));
    check("导出 HTML 里 x-html 片段块保持沙箱（sandbox 正好 allow-same-origin，没有带 allow-scripts 的沙箱）",
      /class=\\?"enote-frag\\?"/.test(html) && (html.match(/sandbox=\\?"allow-same-origin\\?"/g) || []).length >= 1 &&
        !/sandbox=\\?"[^"\\]*allow-scripts/.test(html));
    await page.close();

    /* ③ 断网 file:// 打开导出文件：点开笔记面板，两块嵌入都挂上了 srcdoc */
    const offline = await browser.newContext({ viewport: { width: 1600, height: 950 } });
    await offline.setOffline(true);
    const view = await offline.newPage();
    const viewErrors = [];
    const netRequests = [];
    view.on("pageerror", (e) => viewErrors.push(String(e).slice(0, 160)));
    view.on("request", (r) => { if (!/^(file|data|blob|about|javascript):/i.test(r.url())) netRequests.push(r.url().slice(0, 120)); });
    await view.goto(pathToFileURL(exported).href, { waitUntil: "load" });
    await view.waitForFunction(() => document.querySelectorAll("#world .canvas-el[id^=\"page-\"]").length > 0, null, { timeout: 20000 });
    await sleep(800);
    const opened = await view.evaluate(() => {
      const badge = document.querySelector(".enote-badge-wrap[data-note-key=\"全语法样例\"]");
      if (!badge) return false;
      badge.click();
      return true;
    });
    check("断网打开导出文件：全语法样例的笔记角标在，点开笔记面板", opened, "角标没找到");
    await view.waitForSelector(".enote-panel:not([hidden]) .note-md .note-page", { timeout: 15000 });
    await sleep(800);
    const blocks = await view.evaluate(() => {
      const pages = Array.from(document.querySelectorAll(".enote-body .note-md .note-page"));
      return {
        count: pages.length,
        heads: pages.map((p) => ((p.querySelector(".note-page-head") || {}).textContent || "").trim()),
        frames: pages.map((p) => {
          const f = p.querySelector("iframe.note-page-frame");
          return f ? {
            srcdoc: !!(f.getAttribute("srcdoc") || "").length,
            srcGone: f.getAttribute("src") === null,
            w: f.getAttribute("data-w"), h: f.getAttribute("data-h"),
            boxH: (f.parentElement && f.parentElement.style.height) || "",
          } : null;
        }),
      };
    });
    check("笔记面板里页面嵌入块有两块，标题条是「页面名 · 状态」",
      blocks.count === 2 && blocks.heads.includes("N-状态页 · done") && blocks.heads.includes("示例页A"), JSON.stringify(blocks.heads));
    check("两块嵌入的 iframe 都按内部记号挂上了 srcdoc（src 已摘掉），外框按页面比例撑出高度",
      blocks.frames.length === 2 && blocks.frames.every((f) => f && f.srcdoc && f.srcGone && f.boxH && Number(f.w) > 0 && Number(f.h) > 0),
      JSON.stringify(blocks.frames));

    /* ④ 状态浮层：?scene=done 那块里浮层显示；不带状态的那块没有浮层。
       只看笔记区里两个嵌入 iframe 自己的 contentDocument（srcdoc 同源读得到），
       不扫全页的 srcdoc 帧——画布上的页卡（示例页B）也有 #done-dialog，别抓错 */
    let doneCheck = null, plainCheck = null;
    for (let i = 0; i < 30 && !(doneCheck && plainCheck); i += 1) {
      await sleep(500);
      const states = await view.evaluate(() => {
        return Array.from(document.querySelectorAll(".enote-body iframe.note-page-frame")).map((f) => {
          let doc = null;
          try { doc = f.contentDocument; } catch (err) { doc = null; }
          if (!doc || !doc.body || !doc.body.childElementCount) return { ready: false };
          const d = doc.getElementById("done-dialog");
          return {
            ready: true,
            params: String((doc.defaultView && doc.defaultView.__画布参数串) || ""),
            hasDialog: !!d,
            dialogVisible: d ? (!d.hidden && getComputedStyle(d).display !== "none" && d.getBoundingClientRect().width > 0) : false,
            page: doc.documentElement.getAttribute("data-page-name") || "",
          };
        });
      }).catch(() => []);
      for (const got of states || []) {
        if (!got || !got.ready) continue;
        if (got.page === "N-状态页") doneCheck = got;
        else if (got.page === "示例页A") plainCheck = got;
      }
    }
    check("?scene=done 那块：参数垫片带 scene，页面里完成弹窗显示出来",
      doneCheck && /scene=done/.test(doneCheck.params) && doneCheck.dialogVisible, JSON.stringify(doneCheck));
    check("不带状态那块：没有 scene、页面里没有状态浮层",
      plainCheck && !/scene=/.test(plainCheck.params) && !plainCheck.hasDialog, JSON.stringify(plainCheck));

    check("断网打开全程没有网络请求（单文件自给自足）", netRequests.length === 0, netRequests.slice(0, 3).join("；"));
    check("断网打开全程没有未捕获的错误", viewErrors.length === 0, viewErrors.slice(0, 3).join("；"));
    check("导出画布打开期间没有未捕获的错误", errors.length === 0, errors.slice(0, 3).join("；"));
    await offline.close();
  } finally {
    await browser.close().catch(() => {});
    svc.kill();
  }
  const failed = results.filter((r) => !r.ok);
  console.log("\n合计 " + results.length + " 条，通过 " + (results.length - failed.length) + "，失败 " + failed.length);
  process.exit(failed.length ? 1 : 0);
}
main().catch((err) => { console.error(err); process.exit(1); });
