/* 模板验收：干净的示例内容（HTML 页 + 套件组件）+ 自定义组件页 + 拼装入口 + 构建产物 / 快照可用 + 导出的单文件离线能开。
   用法：node scripts/test-template.js
   只读检查 assets/template，不改模板文件（导出的文件落在 out/）；全部通过退出码 0，任一失败退出码 1。 */
"use strict";
const path = require("path");
const fs = require("fs");
const { pathToFileURL } = require("url");
const { spawnSync } = require("child_process");
const { createStaticServer, listenSafePort } = require("./serve.js");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "../assets/template");
const results = [];
function check(name, ok, detail) {
  results.push({ name, ok });
  console.log((ok ? "通过 " : "失败 ") + name + (detail !== undefined && !ok ? "  （" + String(detail).slice(0, 220) + "）" : ""));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  /* ① 模板内容：示例页都是 HTML（首页用套件搭），旧示例页和 .page.js 不再残留 */
  const manifest = fs.readFileSync(path.join(ROOT, "页面清单.js"), "utf8");
  const files = [
    "原型/示例-首页.html", "原型/示例-详情.html", "标注/示例-首页-标注.html",
    "笔记/示例-首页/页面.md", "页面索引.js", "构建/布局.js", "template.vbs",
    "快照/_webp/原型/示例-首页.webp", "快照/_webp/原型/示例-详情.webp",
    "快照/_webp/原型/示例-首页@scene=done.webp", "快照/_webp/标注/示例-首页-标注.webp",
    "资源/标注渲染.js", "资源/标注样式.css", "快照/画布总览.jpg",
    "资源/套件/套件.js", "资源/套件/套件.css", "资源/套件/套件.json", "原型/组件/公共/菜单.js",
  ];
  const missing = files.filter((rel) => !fs.existsSync(path.join(ROOT, rel)));
  check("模板含示例首页（HTML）/ 自定义组件页 / 标注 / 笔记 / 索引 / 构建 / 快照 / 共享标注渲染 / 套件 / 画布总览图",
    missing.length === 0 && manifest.includes("原型/示例-首页.html") && manifest.includes("原型/示例-详情.html") &&
      !manifest.includes(".page.js") && !fs.existsSync(path.join(ROOT, "原型/示例-首页.page.js")),
    missing.join("、"));
  /* 标注瘦身（2.2）：模板标注只含数据块，样式和渲染程序在 资源/ 下共用 */
  const annotText = fs.readFileSync(path.join(ROOT, "标注/示例-首页-标注.html"), "utf8");
  check("模板标注只含数据块：引用共享样式和渲染程序，不再内联 <style> 和程序",
    annotText.includes('<link rel="stylesheet" href="../资源/标注样式.css">') &&
    annotText.includes('<script src="../资源/标注渲染.js"></script>') && !annotText.includes("<style>") &&
    !annotText.includes("parent.postMessage") && annotText.includes("< 20,000 元 & 不跨部门") &&
    annotText.split(/\r?\n/).length < 90, annotText.split(/\r?\n/).length + " 行");
  const overviewBuf = fs.existsSync(path.join(ROOT, "快照/画布总览.jpg")) ? fs.readFileSync(path.join(ROOT, "快照/画布总览.jpg")) : null;
  check("画布总览图是一张 JPEG（整画布：流程框、箭头、各卡快照）",
    !!overviewBuf && overviewBuf.length > 20000 && overviewBuf.slice(0, 3).toString("hex") === "ffd8ff",
    overviewBuf ? overviewBuf.length + " 字节" : "没有 快照/画布总览.jpg");
  check("旧版示例页 A/B 与旧标注已从模板移除",
    !fs.existsSync(path.join(ROOT, "原型/示例页A.html")) &&
    !fs.existsSync(path.join(ROOT, "原型/示例页B.html")) &&
    !fs.existsSync(path.join(ROOT, "标注/示例页A-标注.html")));
  const launcherBuf = fs.readFileSync(path.join(ROOT, "template.vbs"));
  const launcherText = launcherBuf.slice(0, 2).toString("hex") === "fffe"
    ? launcherBuf.toString("utf16le") : launcherBuf.toString("utf8");
  check("模板自带双击启动器（template.vbs，启动本地服务）",
    launcherText.includes("本地服务.js"), launcherBuf.slice(0, 8).toString("hex"));

  const indexText = fs.readFileSync(path.join(ROOT, "页面索引.js"), "utf8");
  check("页面索引含首页 / 详情两张 HTML 页和标注",
    indexText.includes('"原型/示例-首页.html"') && indexText.includes('"原型/示例-详情.html"') &&
    indexText.includes("示例-首页-标注.html") && !indexText.includes(".page.js"));

  /* ② 体检：错误 / 警告均为 0 */
  const lint = spawnSync(process.execPath, [path.join(__dirname, "lint-2.js"), ROOT, "--json"], { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 });
  let lintReport = null;
  try { lintReport = JSON.parse(lint.stdout); } catch (err) { lintReport = null; }
  check("模板体检通过（错误 0、警告 0）",
    lint.status === 0 && lintReport && lintReport.汇总.错误 === 0 && lintReport.汇总.警告 === 0,
    lint.stdout.slice(0, 300) + (lint.stderr || "").slice(-160));

  /* ③ 浏览器直开模板：按构建产物摆（产物过期就在浏览器里重算）、三张页卡 + 一张标注卡、HTML 页卡直接开页面、套件组件正常 */
  const server = createStaticServer(ROOT);
  const port = await listenSafePort(server);
  const origin = "http://127.0.0.1:" + port;
  const browser = await chromium.launch({ headless: true });
  const errors = [];
  try {
    const page = await (await browser.newContext({ viewport: { width: 1600, height: 950 } })).newPage();
    page.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 160)); });
    await page.goto(origin + "/index.html", { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => document.querySelectorAll("#world .canvas-el[id^='page-']").length >= 4, null, { timeout: 15000 });
    await page.waitForFunction(() => {
      const fr = document.querySelector('#world .canvas-el[data-file="原型/示例-首页.html"] iframe');
      return fr && fr.src.includes("示例-首页.html");
    }, null, { timeout: 15000 }).catch(() => {});
    await sleep(1200);

    const info = await page.evaluate(() => {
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
      const fp = String(cyrb53(JSON.stringify(window.画布清单 || null) + "|" + JSON.stringify(window.页面索引 || null), 0));
      return {
        cards: document.querySelectorAll("#world .canvas-el[id^='page-']").length,
        labels: Array.from(document.querySelectorAll("#world .page-label")).map((el) => el.textContent),
        homeCard: !!document.querySelector('#world .canvas-el[data-file="原型/示例-首页.html"]'),
        doneCard: document.querySelectorAll('#world .canvas-el[data-file="原型/示例-首页.html"]').length === 2,
        htmlCard: !!document.querySelector('#world .canvas-el[data-file="原型/示例-详情.html"]'),
        shellFrames: Array.from(document.querySelectorAll("#world iframe")).filter((f) => decodeURIComponent(f.src).includes("声明页.html")).length,
        toolLinks: Array.from(document.querySelectorAll(".top-right-cluster a.tool-launcher")).map((a) => a.getAttribute("href")),
        built: !!(window.画布构建 && window.画布构建.cards),
        builtFp: window.画布构建 && window.画布构建.指纹,
        builtCards: window.画布构建 && window.画布构建.cards.length,
        fp,
      };
    });
    check("画布直开有 4 张卡（3 页 + 1 标注）", info.cards === 4 && info.builtCards === 4,
      JSON.stringify({ cards: info.cards, builtCards: info.builtCards }));
    check("示例首页、详情页、完成态均上画布",
      info.homeCard && info.doneCard && info.htmlCard && info.labels.some((t) => t.includes("示例 · 首页")) &&
      info.labels.some((t) => t.includes("自定义组件")) && info.labels.some((t) => t.includes("完成态")),
      info.labels.join(" | "));
    check("页卡直接开 HTML 页面，没有卡走声明页壳", info.shellFrames === 0, "走声明页壳的卡：" + info.shellFrames);
    check("构建产物指纹与当前清单 / 索引一致（启动用产物摆的）",
      info.built && info.fp === info.builtFp, JSON.stringify({ fp: info.fp, built: info.builtFp }));
    check("右上角有拼装台与页面拼装台入口",
      info.toolLinks.includes("资源/拼装台.html") && info.toolLinks.includes("资源/页面拼装台.html"),
      info.toolLinks.join(","));

    const frame = page.frames().find((f) => decodeURIComponent(f.url()).includes("示例-首页.html"));
    let frameDom = null;
    if (frame) {
      frameDom = await frame.evaluate(() => ({
        shell: !!document.querySelector("x-shell .x-shell__root"),
        brand: (document.querySelector(".x-shell__brand .x-shell__label") || {}).textContent,
        menu: Array.from(document.querySelectorAll(".x-shell__item .x-shell__label")).map((e) => e.textContent),
        active: (document.querySelector(".x-shell__item.is-active .x-shell__label") || {}).textContent,
        rows: document.querySelectorAll("x-table tbody tr").length,
        stats: document.querySelectorAll("x-stat").length,
        btn: !!document.querySelector('[data-note="btn-detail"]'),
        list: !!document.querySelector('[data-note="member-list"]'),
        size: document.documentElement.getAttribute("data-page-size"),
        overflow: document.documentElement.scrollHeight - window.innerHeight,
      }));
    }
    check("示例首页：套件外壳读 菜单.js（标题、两项菜单、首页高亮），表格、统计卡、笔记标识、声明尺寸都在",
      frameDom && frameDom.shell && frameDom.brand === "示例系统" && frameDom.menu.join() === "首页,成员管理" &&
        frameDom.active === "首页" && frameDom.rows === 2 && frameDom.stats === 3 && frameDom.btn && frameDom.list &&
        frameDom.size === "1440x900" && frameDom.overflow <= 1,
      JSON.stringify(frameDom));

    /* ③b 2.3：页面索引的「改动」里记着的页，卡右上角挂「改过 N 处」角标（用户在拼页面里改过的），别的卡没有。
       只读模板、不改文件：拦下 页面索引.js 的请求，在响应末尾补上「改动」一段（指纹因此对不上，画布回退现算） */
    const edited = await page.context().newPage();
    await edited.route((url) => decodeURIComponent(url.href).endsWith("/页面索引.js"), (route) => route.fulfill({
      status: 200, contentType: "application/javascript; charset=utf-8",
      body: indexText + "\nwindow.页面索引.改动 = { \"原型/示例-首页.html\": 2 };\n",
    }));
    await edited.goto(origin + "/index.html", { waitUntil: "domcontentloaded" });
    await edited.waitForFunction(() => document.querySelectorAll("#world .canvas-el[id^='page-']").length >= 4, null, { timeout: 15000 });
    await sleep(600);
    const editedInfo = await edited.evaluate(() => Array.from(document.querySelectorAll("#world .canvas-el[id^='page-']")).map((el) => ({
      file: el.dataset.file, mark: el.classList.contains("is-user-edited"), badge: (el.querySelector(".page-edited") || {}).textContent || "",
    })));
    check("画布给用户在拼页面里改过的页打标记：索引「改动」里记着的卡挂「改过 2 处」角标，别的卡没有",
      editedInfo.filter((c) => c.file === "原型/示例-首页.html").length === 2 &&
        editedInfo.filter((c) => c.file === "原型/示例-首页.html").every((c) => c.mark && c.badge === "改过 2 处") &&
        editedInfo.filter((c) => c.file !== "原型/示例-首页.html").every((c) => !c.mark && !c.badge),
      JSON.stringify(editedInfo));
    await edited.close();

    /* ④ 状态页 ?scene=done：地址带参数时浮层显示；不带参数时不出现 */
    const scene = await page.context().newPage();
    await scene.goto(origin + "/" + encodeURI("原型/示例-首页.html") + "?scene=done&canvas=1", { waitUntil: "domcontentloaded" });
    await scene.waitForSelector("#done-dialog[data-state-on]", { timeout: 10000 });
    await sleep(300);
    const sceneInfo = await scene.evaluate(() => {
      const el = document.getElementById("done-dialog");
      const cs = getComputedStyle(el);
      return { text: el.textContent, shown: cs.display !== "none" && el.getBoundingClientRect().width > 0 };
    });
    check("?scene=done 状态浮层显示", sceneInfo.shown && sceneInfo.text.includes("提交完成"), JSON.stringify(sceneInfo));
    await scene.close();
    const plain = await page.context().newPage();
    await plain.goto(origin + "/" + encodeURI("原型/示例-首页.html") + "?canvas=1", { waitUntil: "domcontentloaded" });
    await sleep(500);
    check("不带 scene 时状态浮层不显示", await plain.evaluate(() => {
      const el = document.getElementById("done-dialog");
      return !el.hasAttribute("data-state-on") && getComputedStyle(el).display === "none";
    }));
    await plain.close();

    /* ⑤ 自定义组件页独立打开可用 */
    const htmlPage = await page.context().newPage();
    await htmlPage.goto(origin + "/" + encodeURI("原型/示例-详情.html"), { waitUntil: "domcontentloaded" });
    await sleep(500);
    const htmlDom = await htmlPage.evaluate(() => ({
      shell: !!document.querySelector("demo-shell"),
      note: !!document.querySelector('[data-note="btn-back"]'),
      size: document.documentElement.getAttribute("data-page-size"),
    }));
    check("自定义组件页独立打开可用", htmlDom.shell && htmlDom.note && htmlDom.size === "1440x900", JSON.stringify(htmlDom));
    await htmlPage.close();

    /* ⑥ 标注瘦身后的回归：共享样式和渲染程序生效，< > & 按字面显示（以前显示成 &lt; 这类实体） */
    const annPage = await page.context().newPage();
    await annPage.goto(origin + "/" + encodeURI("标注/示例-首页-标注.html"), { waitUntil: "domcontentloaded" });
    await sleep(500);
    const annDom = await annPage.evaluate(() => {
      const bands = Array.from(document.querySelectorAll(".annot-page .ann"));
      return {
        bands: bands.length,
        secs: bands.map((b) => b.querySelector(".sec") && b.querySelector(".sec").textContent),
        text: (document.querySelector(".annot-page") || document.body).innerText,
        bg: bands.length ? getComputedStyle(bands[0]).backgroundColor : "",
        font: bands.length ? getComputedStyle(bands[0]).fontFamily : "",
        bold: bands.length ? !!bands[0].querySelector("strong") : false,
        height: document.body.scrollHeight,
      };
    });
    check("模板标注：两条色带、标题、行内加粗都由共享渲染程序画出来",
      annDom.bands === 2 && annDom.secs[0] === "一、首页交互说明" && annDom.secs[1] === "二、UI 需求" && annDom.bold,
      JSON.stringify(annDom).slice(0, 300));
    check("模板标注：< > & 按字面显示，不再出现实体",
      annDom.text.includes("< 20,000 元 & 不跨部门") && !annDom.text.includes("&lt;") && !annDom.text.includes("&amp;"),
      JSON.stringify(annDom.text.slice(0, 400)));
    check("模板标注：共享样式表生效（色带底色、字体）",
      annDom.bg === "rgb(216, 235, 145)" && /YaHei|PingFang|Segoe UI/.test(annDom.font) && annDom.height > 150 && annDom.height < 400,
      JSON.stringify({ bg: annDom.bg, font: annDom.font, height: annDom.height }));
    await annPage.close();

    /* ⑦ 清单浮窗 + 「原型」按钮（2.3.3）：右上角「清单」在导出右边、快捷键提示行没有了；
       浮窗开在右侧（笔记 / 标注 / 操作三个分页），点一条笔记 = 画布转过去、笔记区开在浮窗
       左边的可见区、条目高亮；Esc 关浮窗不关笔记区；左上角「原型」在目录右边，点它收起
       浮窗和目录、回到打开时的取景 */
    {
      const 取景前 = await page.evaluate(() => window.画布引擎.view.zoom);
      const 布局 = await page.evaluate(() => {
        const r = (sel) => { const e = document.querySelector(sel); if (!e) return null; const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom].map((n) => Math.round(n * 100) / 100); };
        return {
          提示行: !!document.getElementById("kbdHint"),
          导出: r("#exportLauncher"), 清单: r("#listLauncher"), 目录: r("#dirLauncher"), 原型: r("#protoLauncher"),
          浮窗隐: !document.getElementById("listPanel").classList.contains("is-open"),
          小标隐: document.getElementById("zoomLowZoom") ? document.getElementById("zoomLowZoom").hidden : null,
          原型文字: (document.getElementById("protoLauncher") || {}).textContent || "",
        };
      });
      check("右上角没有快捷键提示行，「清单」排在「导出」右边同一行；左上角「原型」排在「目录」右边同一行",
        !布局.提示行 && !!布局.导出 && !!布局.清单 && 布局.清单[0] > 布局.导出[2] && Math.abs(布局.清单[1] - 布局.导出[1]) < 2 &&
          !!布局.目录 && !!布局.原型 && 布局.原型[0] > 布局.目录[2] && Math.abs(布局.原型[1] - 布局.目录[1]) < 2 &&
          布局.原型文字 === "原型" && 布局.浮窗隐 && 布局.小标隐 === true,
        JSON.stringify(布局));

      await page.click("#listLauncher");
      await sleep(600);
      const 笔记页 = await page.evaluate(() => ({
        开: document.getElementById("listPanel").classList.contains("is-open"),
        按钮: document.getElementById("listLauncher").getAttribute("aria-expanded"),
        按钮数: document.getElementById("listLauncherCount").textContent,
        分页: Array.from(document.querySelectorAll("#listPanel .list-tab")).map((b) => b.textContent),
        组: Array.from(document.querySelectorAll("#listBody .dir-group")).map((g) => g.querySelector(".dir-group-head span").textContent + "×" + g.querySelector(".dir-group-count").textContent),
        条目: Array.from(document.querySelectorAll("#listBody .list-item")).map((b) => (b.querySelector(".list-name").textContent || "") + "|" + (b.querySelector(".list-sub code") ? b.querySelector(".list-sub code").textContent : "") + "|" + Array.from(b.querySelectorAll(".dir-badge")).map((x) => x.textContent).join(",")),
        摘要: Array.from(document.querySelectorAll("#listBody .list-item .list-sub")).map((s) => s.textContent),
        浮窗: (() => { const b = document.getElementById("listPanel").getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom].map((n) => Math.round(n)).concat([innerWidth, innerHeight]); })(),
        占宽: window.画布清单窗.占宽(),
        在最上层: !!document.elementFromPoint(innerWidth - 60, 120) && !!document.elementFromPoint(innerWidth - 60, 120).closest("#listPanel"),
      }));
      check("清单浮窗开在右侧：三个分页带条数，笔记按页面分组、每条有名称和标识（整页的带「整页」徽章）",
        笔记页.开 && 笔记页.按钮 === "true" && 笔记页.按钮数 === "5" && 笔记页.分页.join("|") === "笔记5|标注1|操作" &&
          笔记页.组.join("|") === "示例-详情×1|示例-首页×4" &&
          笔记页.条目.join(";") === "示例-详情||整页;查看详情|btn-detail|;成员列表|member-list|;2.0 示例系统|shell|;示例-首页||整页" &&
          笔记页.浮窗[0] > 笔记页.浮窗[4] / 2 && 笔记页.浮窗[1] >= 60 && 笔记页.浮窗[3] < 笔记页.浮窗[5] - 60 &&
          Math.abs(笔记页.占宽 - (笔记页.浮窗[4] - 笔记页.浮窗[0])) <= 1 && 笔记页.在最上层,
        JSON.stringify(笔记页));
      check("笔记条目的摘要去了 Markdown 标记（没有列表符号、粗体、图片和片段引用）",
        笔记页.摘要.length === 5 && 笔记页.摘要.every((s) => s.length > 0 && !/^[\s\-*>`|]/.test(s.slice(s.indexOf("· ") + 2)) && !/!\[|x-html|_附件|\*\*/.test(s)),
        JSON.stringify(笔记页.摘要));

      /* 点「成员列表」：画布转到底页卡、笔记区打开这一层、落在浮窗左边的可见区、条目高亮 */
      await page.locator("#listBody .list-item", { hasText: "member-list" }).first().click();
      await page.waitForFunction(() => {
        const p = document.getElementById("notePanel");
        return !p.hidden && /member-list/.test((document.querySelector("#notePanel .note-panel-key") || {}).textContent || "");
      }, null, { timeout: 8000 });
      await sleep(900);
      const 开了 = await page.evaluate(() => {
        const p = document.getElementById("notePanel").getBoundingClientRect();
        const l = document.getElementById("listPanel").getBoundingClientRect();
        const st = window.画布笔记.state();
        return {
          面板右: Math.round(p.right), 浮窗左: Math.round(l.left), 面板左: Math.round(p.left), 面板上: Math.round(p.top), 面板下: Math.round(p.bottom),
          浮窗还开: document.getElementById("listPanel").classList.contains("is-open"),
          高亮: Array.from(document.querySelectorAll("#listBody .list-item.is-current .list-sub code")).map((x) => x.textContent),
          选中: st ? st.key : null, 卡: st ? st.card.dataset.src : null,
        };
      });
      check("点一条笔记：画布转过去、笔记区打开这一层，并且落在浮窗左边的可见区；浮窗不关、条目高亮",
        开了.面板右 <= 开了.浮窗左 && 开了.面板左 > 0 && 开了.面板上 >= 0 && 开了.浮窗还开 && 开了.高亮.join("") === "member-list" &&
          开了.选中 === "member-list" && /^原型\/示例-首页\.html(\?|$)/.test(开了.卡 || ""),
        JSON.stringify(开了));

      /* 搜索：名称 / 标识 / 摘要的子串过滤；清空恢复 */
      await page.fill("#listSearch", "btn-detail");
      await sleep(300);
      const 滤 = await page.evaluate(() => ({
        条: Array.from(document.querySelectorAll("#listBody .list-item .list-name")).map((x) => x.textContent),
        组: Array.from(document.querySelectorAll("#listBody .dir-group-head span:first-child")).map((x) => x.textContent),
        清空钮: !document.getElementById("listSearchClear").hidden,
      }));
      await page.click("#listSearchClear");
      await sleep(300);
      const 滤后 = await page.evaluate(() => ({ 数: document.querySelectorAll("#listBody .list-item").length, 清空钮隐: document.getElementById("listSearchClear").hidden }));
      check("搜索按子串过滤（「btn-detail」只剩「查看详情」），清空后恢复 5 条",
        滤.条.join("|") === "查看详情" && 滤.组.join("|") === "示例-首页" && 滤.清空钮 && 滤后.数 === 5 && 滤后.清空钮隐, JSON.stringify(滤) + " 恢复后 " + JSON.stringify(滤后));

      /* 标注分页：一张标注卡，点它画布转到那张卡 */
      await page.click("#listPanel [data-list-tab='annots']");
      await sleep(300);
      const 标注页 = await page.evaluate(() => ({
        条: Array.from(document.querySelectorAll("#listBody .list-item .list-name")).map((x) => x.textContent),
        组: Array.from(document.querySelectorAll("#listBody .dir-group-head span:first-child")).map((x) => x.textContent),
        占位: document.getElementById("listSearch").placeholder,
        脚注: document.getElementById("listFoot").textContent,
        选中态: document.querySelector("#listPanel [data-list-tab='annots']").getAttribute("aria-selected"),
      }));
      await page.locator("#listBody .list-item").first().click();
      await sleep(900);
      const 标注后 = await page.evaluate(() => {
        const c = document.querySelector('.canvas-el[data-annot]');
        const r = c.getBoundingClientRect();
        return { 在视野: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, 浮窗还开: document.getElementById("listPanel").classList.contains("is-open") };
      });
      check("标注分页列出标注卡（按流程框分组）；点它画布转到那张卡、浮窗不关",
        标注页.选中态 === "true" && 标注页.条.join("|") === "示例 · 交互标注" && 标注页.组.join("|") === "示例流程" &&
          /标注/.test(标注页.占位) && /标注/.test(标注页.脚注) && 标注后.在视野 && 标注后.浮窗还开,
        JSON.stringify({ 标注页, 标注后 }));

      /* 操作分页：四组操作清单，原来的快捷键提示都在这里 */
      await page.click("#listPanel [data-list-tab='ops']");
      await sleep(300);
      const 操作页 = await page.evaluate(() => ({
        组: Array.from(document.querySelectorAll("#listBody .dir-group-head span:first-child")).map((x) => x.textContent),
        行: Array.from(document.querySelectorAll("#listBody .list-op")).map((r) => r.querySelector("kbd").textContent + "=" + r.querySelector(".list-op-name").textContent),
        状态: document.getElementById("listStatus").textContent,
      }));
      check("操作分页是四组操作清单（画布 / 页卡 / 笔记区 / 界面），含 Ctrl / ⌘ + K、Esc、Ctrl / ⌘ + S；底部有性能诊断状态行",
        操作页.组.join("|") === "画布|页卡|笔记区|界面" && 操作页.行.length >= 17 && 操作页.行.some((r) => r.startsWith("Ctrl / ⌘ + K=")) &&
          操作页.行.some((r) => r.startsWith("Esc=")) && 操作页.行.some((r) => r.startsWith("Ctrl / ⌘ + S=")) && /状态：.*渲染.*实时页面 \d+/.test(操作页.状态),
        JSON.stringify(操作页));

      /* Esc 关浮窗：笔记区还开着（它归画布管） */
      await page.keyboard.press("Escape");
      await sleep(400);
      const 关后 = await page.evaluate(() => ({
        浮窗开: document.getElementById("listPanel").classList.contains("is-open"),
        按钮: document.getElementById("listLauncher").getAttribute("aria-expanded"),
        面板开: !document.getElementById("notePanel").hidden,
        占宽: window.画布清单窗.占宽(),
      }));
      check("Esc 关掉浮窗：笔记区不受影响、按钮状态同步、让位宽度归零",
        !关后.浮窗开 && 关后.按钮 === "false" && 关后.面板开 && 关后.占宽 === 0, JSON.stringify(关后));

      /* 缩到懒加载门槛以下：缩放按钮旁亮「页面未加载」 */
      await page.evaluate(() => { window.画布引擎.view.zoom = 0.05; window.画布引擎.updateTransform(); });
      await sleep(300);
      const 低 = await page.evaluate(() => { const e = document.getElementById("zoomLowZoom"); return { 隐: e.hidden, 字: e.textContent, 提示: e.title }; });
      check("缩到 8% 以下：缩放按钮旁亮「页面未加载」（悬停是完整的一句）",
        !低.隐 && 低.字 === "页面未加载" && /8%/.test(低.提示), JSON.stringify(低));

      /* 目录抽屉和浮窗各关各的：浮窗开着时按 Ctrl+K 开目录（模态，盖住浮窗），Esc 只关目录；
         然后「原型」收起浮窗、回到打开时的取景 */
      await page.click("#listLauncher");
      await sleep(500);
      await page.keyboard.press("Control+k");
      await sleep(400);
      const 目录开 = await page.evaluate(() => ({ 目录: document.getElementById("dirPanel").classList.contains("is-open"), 浮窗: document.getElementById("listPanel").classList.contains("is-open") }));
      await page.keyboard.press("Escape");
      await sleep(400);
      const 目录关 = await page.evaluate(() => ({ 目录: document.getElementById("dirPanel").classList.contains("is-open"), 浮窗: document.getElementById("listPanel").classList.contains("is-open") }));
      await page.click("#protoLauncher");
      await sleep(600);
      const 原 = await page.evaluate(() => ({
        目录开: document.getElementById("dirPanel").classList.contains("is-open"),
        浮窗开: document.getElementById("listPanel").classList.contains("is-open"),
        缩放: window.画布引擎.view.zoom,
        小标隐: document.getElementById("zoomLowZoom").hidden,
      }));
      check("浮窗开着时开目录抽屉再按 Esc：只关目录，浮窗留着",
        目录开.目录 && 目录开.浮窗 && !目录关.目录 && 目录关.浮窗, JSON.stringify({ 目录开, 目录关 }));
      check("左上角「原型」：收起清单浮窗，回到打开时的取景",
        !原.目录开 && !原.浮窗开 && Math.abs(原.缩放 - 取景前) < 1e-6 && 原.小标隐, JSON.stringify({ 原, 取景前 }));
    }

    /* ⑧ 导出 HTML 画布（单文件）：套件页原样内嵌；断网用 file:// 打开，页卡是真的
       （外壳、表格、图标、状态浮层），卡里点 data-go 能换卡；标注卡是快照图 */
    const outDir = path.join(__dirname, "../out", "test-export-" + process.pid);
    fs.mkdirSync(outDir, { recursive: true });
    const waitDownload = page.waitForEvent("download", { timeout: 120000 });
    await page.click("#exportLauncher");
    await page.click('#exportMenu [data-export="html"]');
    const download = await waitDownload;
    const exported = path.join(outDir, "导出画布.html");
    await download.saveAs(exported);
    await page.waitForFunction(() => {
      const t = document.getElementById("exportToast");
      return t && t.classList.contains("is-show") && /已导出单文件/.test(t.textContent);
    }, null, { timeout: 30000 });
    const toastText = await page.evaluate(() => document.getElementById("exportToast").textContent);
    check("导出 HTML 画布：三张页卡都打包成真页面（没有退回快照图的卡），单文件落盘",
      /\.html$/i.test(download.suggestedFilename()) && fs.statSync(exported).size > 100000 &&
        !/没拼进文件|没按约定读参数|外链/.test(toastText), toastText.slice(0, 300) + " / " + fs.statSync(exported).size + " 字节");

    const offline = await browser.newContext({ offline: true, viewport: { width: 1600, height: 950 } });
    const view = await offline.newPage();
    const viewErrors = [];
    const netRequests = [];
    view.on("pageerror", (e) => viewErrors.push(String(e).slice(0, 160)));
    view.on("request", (r) => { if (!/^(file|data|blob|about):/i.test(r.url())) netRequests.push(r.url().slice(0, 120)); });
    await view.goto(pathToFileURL(exported).href, { waitUntil: "load" });
    await view.waitForFunction(() => document.querySelectorAll('.canvas-el[id^="page-"][data-page] iframe').length >= 3, null, { timeout: 30000 });
    await sleep(1200);
    const cards = await view.evaluate(() => Array.from(document.querySelectorAll('.canvas-el[id^="page-"]')).map((el) => ({
      page: el.getAttribute("data-page") || "", params: el.getAttribute("data-params") || "",
      snap: !!el.querySelector(".design-page img"), frame: !!el.querySelector(".design-page iframe"),
      label: ((el.querySelector(".page-label") || {}).textContent || ""),
    })));
    const liveCards = cards.filter((c) => c.page);
    const 页卡 = (p) => liveCards.filter((c) => c.page === p);
    check("断网 file:// 打开导出文件：首页、完成态（?scene=done）、详情三张是真页面卡，标注卡是快照图",
      cards.length === 4 && liveCards.length === 3 && 页卡("原型/示例-首页.html").length === 2 && 页卡("原型/示例-详情.html").length === 1 &&
        页卡("原型/示例-首页.html").map((c) => c.params).sort().join("|") === "|scene=done" &&
        cards.filter((c) => !c.page).length === 1 && cards.filter((c) => !c.page)[0].snap && liveCards.every((c) => c.frame),
      JSON.stringify(cards));
    const frames = [];
    for (const f of view.frames()) {
      if (f.url() !== "about:srcdoc") continue;
      frames.push(await f.evaluate(() => ({
        name: document.documentElement.getAttribute("data-page-name") || "",
        shell: !!document.querySelector("x-shell .x-shell__root"), demo: !!document.querySelector("demo-shell"),
        rows: document.querySelectorAll("x-table tbody tr").length,
        icons: Array.from(document.querySelectorAll("i[data-icon]")).filter((el) => el.querySelector("svg")).length,
        iconsAll: document.querySelectorAll("i[data-icon]").length,
        done: !!document.querySelector("#done-dialog[data-state-on]"), canvas: document.documentElement.hasAttribute("data-canvas"),
        links: document.querySelectorAll('link[rel~="stylesheet"]').length, srcs: document.querySelectorAll("script[src]").length,
      })));
    }
    const home = frames.filter((x) => x.name === "示例-首页" && !x.done)[0];
    const done = frames.filter((x) => x.done)[0];
    const detail = frames.filter((x) => x.demo)[0];
    check("导出里的套件页离线照常渲染：外壳、表格两行、图标都填成 svg，样式和脚本全部内嵌（没有外链）",
      !!home && home.shell && home.rows === 2 && home.iconsAll > 0 && home.icons === home.iconsAll && home.canvas &&
        [home, done, detail].every((x) => !!x && x.links === 0 && x.srcs === 0),
      JSON.stringify(frames));
    check("导出里的状态卡按自己的参数显示：?scene=done 那张浮层在，首页那张不显示",
      !!done && done.shell && !!home && frames.filter((x) => x.name === "示例-首页").length === 2 &&
        frames.filter((x) => x.name === "示例-首页").every((x) => x.shell), JSON.stringify(frames.map((x) => [x.name, x.done])));
    check("导出里的自定义组件页（demo-shell）离线照常渲染", !!detail, JSON.stringify(frames));
    /* 卡里点 data-go：导航垫片把跳转转成「换卡」，这张卡换成目标页 */
    let navOk = false;
    for (const f of view.frames()) {
      if (f.url() !== "about:srcdoc") continue;
      const isHome = await f.evaluate(() => document.documentElement.getAttribute("data-page-name") === "示例-首页" && !document.querySelector("#done-dialog[data-state-on]"));
      if (!isHome) continue;
      await f.evaluate(() => document.querySelector('[data-note="btn-detail"]').click());
      navOk = true;
      break;
    }
    await view.waitForFunction(() => document.querySelectorAll('.canvas-el[data-page="原型/示例-详情.html"]').length === 2, null, { timeout: 10000 }).catch(() => {});
    await sleep(800);
    const after = await view.evaluate(() => Array.from(document.querySelectorAll('.canvas-el[id^="page-"][data-page]')).map((el) => el.getAttribute("data-page") + "|" + (el.getAttribute("data-params") || "")));
    const swapped = [];
    for (const f of view.frames()) {
      if (f.url() !== "about:srcdoc") continue;
      swapped.push(await f.evaluate(() => !!document.querySelector("demo-shell")));
    }
    check("导出里点 data-go 能换卡：首页卡换成目标详情页（真页面）",
      navOk && after.filter((x) => x.indexOf("原型/示例-详情.html") === 0).length === 2 && swapped.filter(Boolean).length === 2,
      JSON.stringify({ after, swapped }));
    await view.screenshot({ path: path.join(outDir, "viewer.png") });
    await offline.close();
    check("导出文件断网打开：全程没有网络请求、没有页面错误", netRequests.length === 0 && viewErrors.length === 0,
      JSON.stringify({ netRequests, viewErrors }));

    /* 2.3（图即事实）：跳转写目标页名，跳转.js 按 页面清单.js 把页名换成地址——页面单独打开（http 和 file:// 双击）都点得到 */
    const 单页 = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    单页.on("pageerror", (e) => errors.push("单页：" + String(e).slice(0, 160)));
    单页.on("console", (m) => { if (m.type() === "error") errors.push("单页：" + m.text().slice(0, 160)); });
    const 走一遍 = async (base) => {
      const out = [];
      await 单页.goto(base + "原型/示例-首页.html", { waitUntil: "load" });
      await 单页.click('[data-note="btn-detail"]');
      await 单页.waitForURL((u) => decodeURIComponent(u.pathname).endsWith("示例-详情.html"), { timeout: 10000 });
      out.push(await 单页.evaluate(() => document.documentElement.getAttribute("data-page-name")));
      await 单页.click('[data-note="btn-back"]');
      await 单页.waitForURL((u) => decodeURIComponent(u.pathname).endsWith("示例-首页.html"), { timeout: 10000 });
      out.push(await 单页.evaluate(() => document.documentElement.getAttribute("data-page-name")));
      await 单页.goto(base + "原型/示例-首页.html?scene=done", { waitUntil: "load" });
      const 浮层在 = await 单页.evaluate(() => !!document.querySelector("#done-dialog[data-state-on]"));
      await 单页.evaluate(() => document.querySelector("#done-dialog [data-go]").click());
      await 单页.waitForFunction(() => !location.search, null, { timeout: 10000 });
      out.push(浮层在 && !(await 单页.evaluate(() => !!document.querySelector("#done-dialog[data-state-on]"))));
      return out.join("|");
    };
    const 经http = await 走一遍(origin + "/");
    const 经文件 = await 走一遍("file:///" + ROOT.replace(/\\/g, "/") + "/");
    check("页面单独打开也点得到：data-go 的页名由 跳转.js 按清单换成地址（http 与 file:// 双击都行；完成态里的按钮回到底页）",
      经http === "示例-详情|示例-首页|true" && 经文件 === "示例-详情|示例-首页|true", 经http + " / " + 经文件);

    check("模板全程无控制台错误", errors.length === 0, errors.slice(0, 3).join("；"));
  } finally {
    await browser.close().catch(() => {});
    server.close();
  }

  const failed = results.filter((r) => !r.ok);
  console.log("\n合计 " + results.length + " 条，通过 " + (results.length - failed.length) + "，失败 " + failed.length);
  process.exit(failed.length ? 1 : 0);
}
main().catch((err) => { console.error(err); process.exit(1); });
