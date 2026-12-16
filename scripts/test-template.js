/* 2.0 模板验收：干净的示例内容 + 声明式首页 + HTML 逃生页 + 拼装入口 + 构建产物 / 快照可用。
   用法：node scripts/test-template.js
   只读检查 assets/template，不改模板文件；全部通过退出码 0，任一失败退出码 1。 */
"use strict";
const path = require("path");
const fs = require("fs");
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
  /* ① 模板内容：声明式默认轨道 + HTML 逃生页，旧示例页不再残留 */
  const manifest = fs.readFileSync(path.join(ROOT, "页面清单.js"), "utf8");
  const files = [
    "原型/示例-首页.page.js", "原型/示例-详情.html", "标注/示例-首页-标注.html",
    "笔记/示例-首页/页面.md", "页面索引.js", "构建/布局.js", "template.vbs",
    "快照/_webp/原型/示例-首页.webp", "快照/_webp/原型/示例-详情.webp",
    "快照/_webp/原型/示例-首页@scene=done.webp", "快照/_webp/标注/示例-首页-标注.webp",
  ];
  const missing = files.filter((rel) => !fs.existsSync(path.join(ROOT, rel)));
  check("模板含声明式示例 / HTML 逃生页 / 标注 / 笔记 / 索引 / 构建 / 快照",
    missing.length === 0 && manifest.includes("原型/示例-首页.page.js") && manifest.includes("原型/示例-详情.html"),
    missing.join("、"));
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
  check("页面索引含 .page.js 与 HTML 双轨条目",
    indexText.includes('"原型/示例-首页.page.js"') && indexText.includes('"原型/示例-详情.html"') &&
    indexText.includes("示例-首页-标注.html"));

  /* ② 2.0 体检：错误 / 警告均为 0 */
  const lint = spawnSync(process.execPath, [path.join(__dirname, "lint-2.js"), ROOT, "--json"], { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 });
  let lintReport = null;
  try { lintReport = JSON.parse(lint.stdout); } catch (err) { lintReport = null; }
  check("模板 2.0 体检通过（错误 0、警告 0）",
    lint.status === 0 && lintReport && lintReport.汇总.错误 === 0 && lintReport.汇总.警告 === 0,
    lint.stdout.slice(0, 300) + (lint.stderr || "").slice(-160));

  /* ③ 浏览器直开模板：只读渲染、三张页卡 + 一张标注卡、声明页壳与组件树正常 */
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
      const fr = document.querySelector('#world .canvas-el[data-file="原型/示例-首页.page.js"] iframe');
      return fr && fr.src.includes("声明页.html");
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
        jsonCard: !!document.querySelector('#world .canvas-el[data-file="原型/示例-首页.page.js"]'),
        htmlCard: !!document.querySelector('#world .canvas-el[data-file="原型/示例-详情.html"]'),
        shellFrame: Array.from(document.querySelectorAll("#world iframe")).some((f) => decodeURIComponent(f.src).includes("声明页.html")),
        toolLinks: Array.from(document.querySelectorAll(".top-right-cluster a.tool-launcher")).map((a) => a.getAttribute("href")),
        built: !!(window.画布构建 && window.画布构建.cards),
        builtFp: window.画布构建 && window.画布构建.指纹,
        builtCards: window.画布构建 && window.画布构建.cards.length,
        fp,
      };
    });
    check("画布直开有 4 张卡（3 页 + 1 标注）", info.cards === 4 && info.builtCards === 4,
      JSON.stringify({ cards: info.cards, builtCards: info.builtCards }));
    check("声明式首页与 HTML 逃生页均上画布",
      info.jsonCard && info.htmlCard && info.labels.some((t) => t.includes("声明式")) &&
      info.labels.some((t) => t.includes("HTML 逃生页")) && info.labels.some((t) => t.includes("完成态")),
      info.labels.join(" | "));
    check("声明式卡片经统一渲染壳加载", info.shellFrame);
    check("构建产物指纹与当前清单 / 索引一致（走只读渲染）",
      info.built && info.fp === info.builtFp, JSON.stringify({ fp: info.fp, built: info.builtFp }));
    check("右上角有拼装台与页面拼装台入口",
      info.toolLinks.includes("资源/拼装台.html") && info.toolLinks.includes("资源/页面拼装台.html"),
      info.toolLinks.join(","));

    const frame = page.frames().find((f) => decodeURIComponent(f.url()).includes("声明页.html"));
    let frameDom = null;
    if (frame) {
      frameDom = await frame.evaluate(() => ({
        shell: !!document.querySelector("demo-shell"),
        list: !!document.querySelector("demo-list"),
        btn: !!document.querySelector('[data-note="btn-detail"]'),
        size: document.documentElement.getAttribute("data-page-size"),
        overflow: document.documentElement.scrollHeight - window.innerHeight,
      }));
    }
    check("声明页壳渲染组件树、data-note 与声明尺寸",
      frameDom && frameDom.shell && frameDom.list && frameDom.btn && frameDom.size === "1440x900" && frameDom.overflow <= 1,
      JSON.stringify(frameDom));

    /* ④ 参数状态页 ?scene=done 浮层；无参数时不出现 */
    const scene = await page.context().newPage();
    await scene.goto(origin + "/资源/声明页.html?页=" + encodeURIComponent("../原型/示例-首页.page.js") + "&scene=done&canvas=1",
      { waitUntil: "domcontentloaded" });
    await scene.waitForSelector("#done-dialog", { timeout: 10000 });
    const sceneText = await scene.evaluate(() => document.getElementById("done-dialog").textContent);
    check("?scene=done 状态浮层渲染", sceneText.includes("提交完成"), sceneText);
    await scene.close();

    /* ⑤ HTML 逃生页直开可用 */
    const htmlPage = await page.context().newPage();
    await htmlPage.goto(origin + "/" + encodeURI("原型/示例-详情.html"), { waitUntil: "domcontentloaded" });
    await sleep(500);
    const htmlDom = await htmlPage.evaluate(() => ({
      shell: !!document.querySelector("demo-shell"),
      note: !!document.querySelector('[data-note="btn-back"]'),
      size: document.documentElement.getAttribute("data-page-size"),
    }));
    check("HTML 逃生页独立打开可用", htmlDom.shell && htmlDom.note && htmlDom.size === "1440x900", JSON.stringify(htmlDom));
    await htmlPage.close();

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
