/* 导出回归测试：无头浏览器打开画布，通过「导出」菜单逐项触发导出，用 Playwright 的
   download 事件接住文件存盘，记录每个文件的字节数、图片像素尺寸（从文件头读）、
   HTML 里内嵌的 data:image/webp 与 data:image/png 个数、每项耗时；供引擎改造前后对照
   （文件个数、像素尺寸应一致，HTML 允许 ±3% 的大小浮动）。任何一项导出失败（出现错误提示）
   或没有产生下载，退出码 1。
   用法：node scripts/test-export.js <项目根> [--view] [--html] [--frames] [--all] [--out 目录]
     [--file] [--pick 目录] [--cancel-picker] [--expect-chooser 0|1] [--notes]
     不带 --view/--html/--frames/--all 时默认跑「当前视图」和「HTML 画布」两项；
     「当前视图」固定在刚打开的状态，JPG、PNG 两种格式各导一次。
     --notes         追加「带笔记导出」场景：先把项目复制到系统临时目录（排除 out、
                     .mimosa，结束删除），夹具、导出、检查全在副本里做，不碰传入目录；
                     伪造 window.画布本地服务并拦截 api/notes/export（响应用副本 笔记/
                     目录现场拼的包，不依赖本地服务），断言单文件、角标位置、只读笔记区
                     的展开与收起、图片 data 地址、片段 sandbox、无位置回退、旧格式照常
     --file          用 file:// 直接打开项目（不 起本地服务），测快照选文件夹的流程
     --pick 目录     弹出快照文件夹选择框时自动选这个目录（要配合 --file）
     --cancel-picker 弹出选择框时不选，对 #snapshotPicker 派发 cancel 事件（走旧包）
     --expect-chooser n  期望整个过程中 filechooser 弹出的次数（默认不检查；
                         次数对不上算失败，用来验证「选过一次就不再弹」）
   输出：<out>/summary.json + 每个下载文件。 */
"use strict";
const path = require("path");
const fs = require("fs");
const os = require("os");
const url = require("url");
const { createStaticServer, listenSafePort } = require("./serve.js");
const { chromium } = require("playwright");

/* ── 文件头读像素尺寸 ── */
function pngSize(buf) {
  if (buf.length < 24 || buf.readUInt32BE(0) !== 0x89504e47) return null;
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}
function jpgSize(buf) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) { i += 1; continue; }
    const marker = buf[i + 1];
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
    const len = buf.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
    }
    i += 2 + len;
  }
  return null;
}
function imageSize(file) {
  const buf = fs.readFileSync(file);
  if (file.toLowerCase().endsWith(".png")) return pngSize(buf);
  if (file.toLowerCase().endsWith(".jpg") || file.toLowerCase().endsWith(".jpeg")) return jpgSize(buf);
  return null;
}

/* ── 起服务并打开画布（随机端口偶尔落在 Chromium 禁用端口上：换端口重试）。
   useFile 为真时不起服务，用 file:// 直接打开（测快照文件夹选择流程）。
   onContext(context)：可选，在第一次导航之前对 context 挂东西（addInitScript /
   route 等，带笔记导出的测试要用） ── */
async function openCanvas(browser, root, useFile, onContext) {
  if (useFile) {
    const context = await browser.newContext({ viewport: { width: 1600, height: 900 }, acceptDownloads: true });
    if (onContext) onContext(context);
    const page = await context.newPage();
    await page.goto(url.pathToFileURL(path.join(root, "index.html")).href, { waitUntil: "domcontentloaded", timeout: 30000 });
    return { server: null, context, page };
  }
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const server = createStaticServer(root);
    const port = await listenSafePort(server);          /* 禁用端口在 listenSafePort 里已避开 */
    const context = await browser.newContext({ viewport: { width: 1600, height: 900 }, acceptDownloads: true });
    if (onContext) onContext(context);
    const page = await context.newPage();
    try {
      await page.goto("http://127.0.0.1:" + port + "/index.html", { waitUntil: "domcontentloaded", timeout: 30000 });
      return { server, context, page };
    } catch (err) {
      await context.close().catch(() => {});
      server.close();
      if (String(err).indexOf("ERR_UNSAFE_PORT") < 0) throw err;
    }
  }
  throw new Error("随机端口连续落在 Chromium 禁用端口上");
}

/* 打开后等卡片稳定（不与画布交互：导出「当前视图」要用刚打开的画面） */
async function waitCardsReady(page) {
  await page.waitForFunction(() => document.querySelectorAll('#world .canvas-el[id^="page-"]').length > 0, null, { timeout: 30000 });
  /* 等签名连续 1.2 秒不变（标注高度重排等），超时也继续 */
  const t0 = Date.now();
  let last = "";
  let stableAt = 0;
  while (Date.now() - t0 < 15000) {
    const s = await page.evaluate(() => {
      const els = Array.from(document.querySelectorAll('#world .canvas-el[id^="page-"]'));
      return els.length + '|' + els.map((el) => el.style.left + ',' + el.style.top + ',' + el.offsetWidth).join(';');
    }).catch(() => "");
    if (s && s === last) {
      if (!stableAt) stableAt = Date.now();
      if (Date.now() - stableAt >= 1200) return;
    } else { stableAt = 0; last = s; }
    await page.waitForTimeout(120);
  }
}

/* 触发一项导出并接住下载。formats：'jpg' / 'both'（jpg+png，仅 view 用） */
async function runExportItem(page, item, formats, outDir, stamp, results, downloads) {
  const frameCount = await page.evaluate(() => document.querySelectorAll('#world .group-frame').length);
  const fmtList = formats === "both" ? ["jpg", "png"] : [formats || "jpg"];
  for (const fmt of fmtList) {
    const expected = item === "frames" ? frameCount : 1;
    downloads.length = 0;
    /* 菜单已开着就不再点按钮（再点一下反而会把它收起） */
    const isOpen = await page.evaluate(() => document.getElementById("exportMenu").classList.contains("is-open"));
    if (!isOpen) {
      await page.click("#exportLauncher");
      await page.waitForSelector("#exportMenu.is-open", { timeout: 5000 });
    }
    /* 把图片格式切到这一项要用的格式（点一下切换，菜单不收起；格式记在 localStorage，
       前一项切换过的话这里要切回来，避免后面的项跟着变） */
    const pressed = await page.evaluate((f) => {
      const btn = document.querySelector('#exportMenu [data-format="' + f + '"]');
      return !!btn && btn.getAttribute("aria-pressed") === "true";
    }, fmt);
    if (!pressed) {
      await page.click('#exportMenu [data-format="' + fmt + '"]');
      await page.waitForTimeout(120);
    }
    await page.click('#exportMenu [data-export="' + item + '"]');
    const started = Date.now();
    const t0 = Date.now();
    let failed = null;
    while (Date.now() - t0 < 300000) {
      const toast = await page.evaluate(() => {
        const el = document.getElementById("exportToast");
        return { cls: el ? el.className : "", text: el ? el.textContent : "" };
      }).catch(() => ({ cls: "", text: "" }));
      if (toast.cls.indexOf("is-error") >= 0) { failed = toast.text || "导出失败（错误提示）"; break; }
      if (downloads.length >= expected) {
        /* 下载都到了：再多等一拍，确认没有后续的错误提示或补发 */
        await page.waitForTimeout(1500);
        const late = await page.evaluate(() => document.getElementById("exportToast").className).catch(() => "");
        if (late.indexOf("is-error") >= 0) failed = "导出失败（下载后出现错误提示）";
        break;
      }
      await page.waitForTimeout(200);
    }
    if (!failed && downloads.length < expected) failed = "没有产生下载（应 " + expected + " 个，实得 " + downloads.length + " 个）";
    if (failed) throw new Error("「" + item + (fmt !== "jpg" ? " · " + fmt.toUpperCase() : "") + "」" + failed);
    for (const d of downloads) {
      const name = d.suggestedFilename();
      const file = path.join(outDir, stamp + "-" + name);
      await d.saveAs(file);
      const size = fs.existsSync(file) ? fs.statSync(file).size : 0;
      const dims = size ? imageSize(file) : null;
      let dataImages, dataWebp, dataPng;
      if (file.toLowerCase().endsWith(".html")) {
        const html = fs.readFileSync(file, "utf8");
        dataImages = (html.match(/data:image\//g) || []).length;
        dataWebp = (html.match(/data:image\/webp/g) || []).length;
        dataPng = (html.match(/data:image\/png/g) || []).length;
      }
      results.push({ item, format: fmt, file: name, bytes: size, width: dims ? dims.w : undefined, height: dims ? dims.h : undefined, dataImageCount: dataImages, dataImageWebp: dataWebp, dataImagePng: dataPng, elapsedMs: Date.now() - started });
    }
    console.log("通过 「" + item + (fmt !== "jpg" ? " · " + fmt.toUpperCase() : "") + "」：" +
      downloads.map((d) => d.suggestedFilename()).join(", "));
  }
  await page.waitForTimeout(300);
}

/* ════════════ 带笔记导出（--notes，第二期）════════════
   拦截 api/notes/export（不依赖本地服务的笔记接口是否已经就绪），响应用副本
   笔记/ 目录里现存的 .md 和 _附件/ 现场拼的包；先给 context 伪造
   window.画布本地服务 = { 令牌 }，再触发「导出 HTML」。
   断言：单文件（打开时没有任何非 data: 的外部请求）、角标位置和换算一致、
   点角标展开只读笔记区、点空白 / 缩放 / Esc / 拖动收起、同一时间只开一个、
   图片变成 data 地址、x-html 片段是带 sandbox（不含 allow-scripts）的 iframe
   且片段里的脚本没有执行、没有 位置 的笔记退回卡片右上角、旧格式（没有
   scene.notes）的导出照常。
   渲染器的 选项.地址 / 选项.片段（另一块工作）没就绪时，图片 / 片段两条
   标「待联调」跳过、不算失败，本脚本不改渲染器也不等它。 */
const NOTE_TEST = {
  pngId: "a1b2c3d4e5f60708",
  htmlId: "b2c3d4e5f6070809",
  pngBase64: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
};

/* 解析一篇 .md 的头部（页面 / 组件 / 名称 / 位置）：和引擎的解析保持同一口径，
   只为构造期望值，不参与导出本身 */
function parseNoteHeadTest(text) {
  const lines = String(text).replace(/^\uFEFF/, "").split(/\r\n|\n|\r/);
  if ((lines[0] || "").trim() !== "---") return null;
  const head = {};
  for (let i = 1; i < lines.length; i += 1) {
    if (lines[i].trim() === "---") break;
    const m = /^([^:：]+):(?:\s*)([\s\S]*)$/.exec(lines[i]);
    if (m) head[m[1].trim()] = m[2].trim();
  }
  if (!head.组件) return null;
  let rect = null;
  const pm = /^\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*·\s*(-?[\d.]+)\s*×\s*(-?[\d.]+)\s*$/.exec(head.位置 || "");
  if (pm) rect = { x: Math.round(+pm[1]), y: Math.round(+pm[2]), w: Math.round(+pm[3]), h: Math.round(+pm[4]) };
  const body = lines.slice(lines.findIndex((l, i) => i > 0 && l.trim() === "---") + 1).join("\n").trim();
  return { 页面: String(head.页面 || "").trim(), 组件: String(head.组件).trim(), 名称: String(head.名称 || "").trim(), rect, 正文空: !body };
}

/* 渲染器替身（只在测试的浏览器上下文里生效，不改真实的 笔记渲染.js）：
   真实渲染器还不认 选项.地址 / 选项.片段（另一块工作 U 在做）时，包一层——
   图片行和 x-html 围栏走 选项 渲染，其余原样交给真实渲染器（整段喂给它，
   排版不变）。真实渲染器已支持 选项 时什么都不包 */
const NOTES_RENDERER_SHIM = function () {
  var probeImg = false;
  try {
    probeImg = typeof window.笔记渲染 === "function" &&
      String(window.笔记渲染("![x](_附件/p.png)", { 地址: function () { return "data:image/png;base64,AAA"; } }))
        .indexOf("data:image/png;base64,AAA") >= 0;
  } catch (err) { probeImg = false; }
  if (probeImg || typeof window.笔记渲染 !== "function") return;
  window.__notesShimInstalled = true;    /* 测试用：替身装上了（真实渲染器还不认 选项） */
  var 原渲染 = window.笔记渲染;
  window.笔记渲染 = function (md, 选项) {
    if (!选项) return 原渲染(md);
    var lines = String(md).split("\n");
    var out = [];
    var buf = [];
    var flush = function () { if (buf.length) { out.push(原渲染(buf.join("\n"))); buf = []; } };
    for (var i = 0; i < lines.length; i++) {
      var t = lines[i].trim();
      var img = /^!\[([^\]]*)\]\((_附件\/[^)\s]+)\)$/.exec(t);
      if (img) {
        flush();
        var url = 选项.地址 ? 选项.地址(img[2]) : "";
        out.push(url ? '<p><img src="' + url + '" alt=""></p>' : "<p>" + 原渲染(img[1]) + "</p>");
        continue;
      }
      if (t === "```x-html") {
        var body = [];
        i += 1;
        while (i < lines.length && lines[i].trim() !== "```") { body.push(lines[i]); i += 1; }
        flush();
        var m = /^_附件\/([0-9a-fA-F]+)\.html$/.exec(body.join("\n").trim());
        var frag = (m && 选项.片段) ? 选项.片段(m[1]) : "";
        out.push(frag || "<pre><code>" + body.join("\n") + "</code></pre>");
        continue;
      }
      buf.push(lines[i]);
    }
    flush();
    return out.join("\n");
  };
};

/* 探测一个页面里的 笔记渲染 是否支持 选项.地址 / 选项.片段 */
async function probeRenderer(page) {
  return page.evaluate(() => {
    if (typeof window.笔记渲染 !== "function") return { img: false, frag: false };
    let img = false, frag = false;
    try {
      img = String(window.笔记渲染("![x](_附件/p.png)", { 地址: () => "data:image/png;base64,AAA" }))
        .indexOf("data:image/png;base64,AAA") >= 0;
    } catch (err) { /* 不支持 */ }
    try {
      frag = String(window.笔记渲染("```x-html\n_附件/abc.html\n```", { 片段: () => '<iframe sandbox="allow-same-origin"></iframe>' }))
        .indexOf("<iframe") >= 0;
    } catch (err) { /* 不支持 */ }
    return { img, frag };
  }).catch(() => ({ img: false, frag: false }));
}

/* 往副本里补两篇测试笔记和附件：一篇带图片 + x-html 片段（挂 示例页A 的
   approval-list，带 位置），一篇没有 位置（挂 示例页B 的 btn-done，测回退） */
function writeNotesFixtures(root) {
  const 附件 = path.join(root, "笔记", "_附件");
  fs.mkdirSync(附件, { recursive: true });
  fs.writeFileSync(path.join(附件, NOTE_TEST.pngId + ".png"), Buffer.from(NOTE_TEST.pngBase64, "base64"));
  const fragHtml = '<div id="frag-marker" style="font:14px sans-serif;color:#333">片段正常渲染（脚本应被沙箱拦住）</div>' +
    "<script>window.__fragRan = true;<" + "/script>";
  fs.writeFileSync(path.join(附件, NOTE_TEST.htmlId + ".html"), fragHtml, "utf8");
  const md = [
    "---",
    "页面: 示例页A",
    "组件: approval-list",
    "名称: 示例页A › 待处理审批（测试）",
    "路径: 示例页A › demo-shell › 待处理审批",
    "位置: 120, 700 · 1180×120",
    "创建: 2026-12-13 10:00",
    "修改: 2026-12-13 10:00",
    "修订: 1",
    "---",
    "",
    "带附件的笔记：图片和片段都要内嵌进导出文件。",
    "",
    "![测试图](" + "_附件/" + NOTE_TEST.pngId + ".png)",
    "",
    "```x-html",
    "_附件/" + NOTE_TEST.htmlId + ".html",
    "```",
    "",
    "图片上面一段、片段下面一段。",
    "",
  ].join("\n");
  fs.writeFileSync(path.join(root, "笔记", "示例页A", "附件示例.md"), md, "utf8");
  const md2 = [
    "---",
    "页面: 示例页B",
    "组件: btn-done",
    "名称: 示例页B › 提交变更按钮（测试）",
    "路径: 示例页B › demo-shell › 提交变更",
    "创建: 2026-12-13 10:00",
    "修改: 2026-12-13 10:00",
    "修订: 1",
    "---",
    "",
    "没有 位置 的笔记：角标退到卡片右上角。",
    "",
  ].join("\n");
  fs.writeFileSync(path.join(root, "笔记", "示例页B", "无位置.md"), md2, "utf8");
}

/* 读副本 笔记/ 目录，拼出 api/notes/export 的响应包；同时按同样的顺序
   算出期望值（页面 → [{ key, n, rect }]，空正文的不算）。 */
function buildNotesPack(root) {
  const files = [];
  const walk = (dir) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (err) { return; }
    for (const ent of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (ent.name.startsWith("_")) continue;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(full);
      else if (ent.isFile() && ent.name.toLowerCase().endsWith(".md")) files.push(full);
    }
  };
  walk(path.join(root, "笔记"));
  const 笔记 = [];
  const expected = {};
  for (const file of files) {
    const rel = "笔记/" + path.relative(path.join(root, "笔记"), file).split(path.sep).join("/");
    const text = fs.readFileSync(file, "utf8");
    笔记.push({ 文件: rel, 文本: text });
    const head = parseNoteHeadTest(text);
    if (!head || head.正文空) continue;
    const page = head.页面 || path.basename(path.dirname(file));
    if (!expected[page]) expected[page] = [];
    expected[page].push({ key: head.组件, rect: head.rect });
  }
  Object.keys(expected).forEach((page) => {
    expected[page].forEach((e, i) => { e.n = i + 1; });
  });
  const 附件 = [];
  let 附件目录 = null;
  try { 附件目录 = fs.readdirSync(path.join(root, "笔记", "_附件")); } catch (err) { /* 没有附件目录 */ }
  for (const name of 附件目录 || []) {
    const ext = path.extname(name).slice(1).toLowerCase();
    if (!/^(png|jpe?g|gif|webp|svg|html)$/.test(ext)) continue;
    附件.push({
      标识: path.basename(name, path.extname(name)),
      类型: ext,
      数据: fs.readFileSync(path.join(root, "笔记", "_附件", name)).toString("base64"),
    });
  }
  return { ok: true, 笔记, 附件 };
}

/* 挑一个空白处（elementFromPoint 命中 viewport 本体）：点它 = 「点别处」 */
async function blankPoint(page) {
  return page.evaluate(() => {
    for (let y = 90; y < window.innerHeight - 40; y += 40) {
      for (let x = 8; x < window.innerWidth - 8; x += 40) {
        const el = document.elementFromPoint(x, y);
        if (el && el.id === "viewport") return { x, y };
      }
    }
    return null;
  });
}

/* 带笔记场景的整套检查：files = { 带笔记: 路径, 旧格式: 路径 }；
   options.realSupport = 真实渲染器（未替身）对 选项 的支持情况；options.mocked = 检查用的
   文件是在替身渲染器下导出的。返回 { 失败: [文字], 待联调: [文字] } */
async function runNotesChecks(browser, root, files, options) {
  const failures = [];
  const pending = [];
  /* 导出文件可能不在副本里（--out 指了别处）：按文件所在目录起服务、按文件名引用 */
  const server = createStaticServer(path.dirname(files.带笔记));
  let context = null;
  try {
    const port = await listenSafePort(server);
    const base = "http://127.0.0.1:" + port + "/";
    const pack = buildNotesPack(root);
    context = await browser.newContext({ viewport: { width: 1600, height: 900 } });

    /* ── 带笔记的文件 ── */
    {
      const page = await context.newPage();
      const requests = [];
      const loadErrors = [];
      page.on("request", (r) => requests.push(r.url()));
      page.on("pageerror", (e) => loadErrors.push(String(e)));
      page.on("console", (m) => { if (m.type() === "error") loadErrors.push(m.text()); });
      const fileUrl = base + encodeURIComponent(path.basename(files.带笔记));
      await page.goto(fileUrl, { waitUntil: "load", timeout: 30000 });
      await page.waitForFunction(() => document.querySelectorAll("#world .canvas-el[id^=\"page-\"]").length > 0, null, { timeout: 30000 });
      await page.waitForTimeout(500);

      /* 单文件：除主文档和 favicon 外没有任何网络请求（快照都是 data: 地址） */
      const mainName = encodeURIComponent(path.basename(files.带笔记));
      const external = requests.filter((u) =>
        !u.startsWith("data:") && !/favicon\.ico$/.test(u) && /^(https?|file):/.test(u) && !u.endsWith(mainName));
      if (external.length) failures.push("带笔记的导出不是单文件，有外部请求：" + external.slice(0, 3).join(", "));
      if (loadErrors.length) failures.push("带笔记文件打开报错：" + loadErrors.slice(0, 3).join(" | "));

      /* 角标：每张卡每篇笔记一个，位置 = 头部 位置 按卡片尺寸换算（无位置回退右上角） */
      await page.waitForFunction(() => document.querySelectorAll("#world .enote-badge-wrap").length > 0, null, { timeout: 5000 }).catch(() => {});
      const badgeCheck = await page.evaluate((exp) => {
        const badges = Array.from(document.querySelectorAll("#world .enote-badge-wrap")).map((b) => ({
          key: b.getAttribute("data-note-key"),
          page: b.getAttribute("data-note-page"),
          x: parseFloat(b.style.left), y: parseFloat(b.style.top),
        }));
        const problems = [];
        let want = 0;
        document.querySelectorAll("#world .canvas-el[id^=\"page-\"]").forEach((card) => {
          const file = card.getAttribute("data-file") || "";
          const pageName = file.split("/").pop().replace(/\.html$/i, "");
          const list = exp[pageName];
          if (!list || !list.length) return;
          const cx = parseFloat(card.style.left), cy = parseFloat(card.style.top);
          const pw = card.offsetWidth, ph = card.offsetHeight - 40;
          list.forEach((e) => {
            want += 1;
            const p = e.rect ? {
              x: cx + Math.min(Math.max(e.rect.x, 0), pw) + Math.min(Math.max(e.rect.w, 0), pw - Math.min(Math.max(e.rect.x, 0), pw)),
              y: cy + Math.min(Math.max(e.rect.y, 0), ph),
            } : { x: cx + pw, y: cy };
            const hit = badges.find((b) => b.page === pageName && b.key === e.key &&
              Math.abs(b.x - p.x) < 1 && Math.abs(b.y - p.y) < 1);
            if (!hit) problems.push(pageName + "/" + e.key + " 期望(" + Math.round(p.x) + "," + Math.round(p.y) + ")，实际没有匹配的角标");
          });
        });
        return { problems, want, got: badges.length };
      }, (() => {
        /* 期望值：pack 的 笔记 顺序 = 页内序号；空正文的不算 */
        const e = {};
        let idx = {};
        for (const item of pack.笔记) {
          const head = parseNoteHeadTest(item.文本);
          if (!head || head.正文空) continue;
          const page = head.页面 || item.文件.split("/")[1];
          if (!e[page]) { e[page] = []; idx[page] = 0; }
          idx[page] += 1;
          e[page].push({ key: head.组件, rect: head.rect, n: idx[page] });
        }
        return e;
      })());
      if (badgeCheck.got !== badgeCheck.want) failures.push("角标数量不符：应 " + badgeCheck.want + "，实得 " + badgeCheck.got);
      badgeCheck.problems.forEach((p) => failures.push("角标位置不符：" + p));

      /* 点角标 → 只读笔记区；同一时间只开一个；内容是渲染后的文字 */
      await page.click('.enote-badge-wrap[data-note-key="btn-new"]');
      await page.waitForFunction(() => {
        const p = document.querySelector(".enote-panel");
        return p && !p.hidden;
      }, null, { timeout: 5000 }).catch(() => {});
      const open1 = await page.evaluate(() => {
        const p = document.querySelector(".enote-panel");
        if (!p || p.hidden) return null;
        return {
          name: p.querySelector(".enote-name").textContent,
          key: p.querySelector(".enote-key").textContent,
          text: p.querySelector(".enote-body").textContent,
          left: parseFloat(p.style.left), top: parseFloat(p.style.top),
        };
      });
      if (!open1) failures.push("点角标没有展开笔记区");
      else {
        if (open1.name.indexOf("新建成员按钮") < 0) failures.push("笔记区头部名称不对：" + open1.name);
        if (open1.key.indexOf("btn-new") < 0) failures.push("笔记区组件标识不对：" + open1.key);
        if (open1.text.indexOf("新建成员」弹窗") < 0) failures.push("笔记区正文不是渲染后的文字");
        /* 面板贴在卡片右侧：left = 卡 left + 卡宽 */
        const panelPos = await page.evaluate(() => {
          const p = document.querySelector(".enote-panel");
          const card = Array.from(document.querySelectorAll("#world .canvas-el[id^=\"page-\"]"))
            .find((c) => (c.getAttribute("data-file") || "").indexOf("示例页A") >= 0);
          return { cardL: parseFloat(card.style.left), cardW: card.offsetWidth, panelL: parseFloat(p.style.left), panelT: parseFloat(p.style.top), cardT: parseFloat(card.style.top) };
        });
        if (Math.abs(panelPos.panelL - (panelPos.cardL + panelPos.cardW)) > 1 ||
            Math.abs(panelPos.panelT - panelPos.cardT) > 1) {
          failures.push("笔记区没有贴在卡片右侧：" + JSON.stringify(panelPos));
        }
      }

      /* 点别处收起 */
      const blank1 = await blankPoint(page);
      if (!blank1) failures.push("找不到空白处可点");
      else {
        await page.mouse.click(blank1.x, blank1.y);
        const stillOpen = await page.evaluate(() => {
          const p = document.querySelector(".enote-panel");
          return !!(p && !p.hidden);
        });
        if (stillOpen) failures.push("点空白没有收起笔记区");
      }

      /* 换一篇：同一时间只开一个 */
      await page.click('.enote-badge-wrap[data-note-key="approval-list"]');
      await page.waitForFunction(() => {
        const k = document.querySelector(".enote-panel .enote-key");
        return k && k.textContent.indexOf("approval-list") >= 0;
      }, null, { timeout: 5000 }).catch(() => {});
      /* srcdoc iframe 异步加载：等标记元素出现再断言（读不到也别挂着） */
      await page.waitForFunction(() => {
        const f = document.querySelector(".enote-panel iframe.enote-frag");
        try { return !!(f && f.contentDocument && f.contentDocument.getElementById("frag-marker")); } catch (err) { return false; }
      }, null, { timeout: 5000 }).catch(() => {});
      const open2 = await page.evaluate(() => {
        const k = document.querySelector(".enote-panel .enote-key");
        const body = document.querySelector(".enote-panel .enote-body");
        const img = body ? body.querySelector(".note-md img") : null;
        const frag = body ? body.querySelector("iframe.enote-frag") : null;
        return {
          key: k ? k.textContent : "",
          hasText: body ? body.textContent.indexOf("带附件的笔记") >= 0 : false,
          imgSrc: img ? String(img.getAttribute("src") || "") : null,
          fragSandbox: frag ? frag.getAttribute("sandbox") : null,
          fragRan: frag && frag.contentWindow ? !!frag.contentWindow.__fragRan : null,
          fragMarker: (() => {
            try { const f = document.querySelector(".enote-panel iframe.enote-frag"); return !!(f && f.contentDocument && f.contentDocument.getElementById("frag-marker")); } catch (err) { return false; }
          })(),
        };
      });
      if (open2.key.indexOf("approval-list") < 0) failures.push("点另一篇角标没有切换笔记区（应同一时间只开一个）");
      else if (!open2.hasText) failures.push("切换后正文不是新一篇笔记的内容");

      /* 图片 / 片段：导出时的渲染器（替身或真实的）已保证支持 选项，直接断言 */
      if (!open2.imgSrc || open2.imgSrc.indexOf("data:image/png;base64,") !== 0) {
        failures.push("笔记里的图片没有内嵌成 data 地址：" + String(open2.imgSrc).slice(0, 60));
      }
      if (!open2.fragSandbox) failures.push("x-html 片段没有渲染成 iframe");
      else {
        if (String(open2.fragSandbox).indexOf("allow-scripts") >= 0) failures.push("片段 iframe 的 sandbox 里有 allow-scripts：" + open2.fragSandbox);
        if (open2.fragRan === true) failures.push("片段里的脚本被执行了（sandbox 没拦住）");
        if (!open2.fragMarker) failures.push("片段内容没有渲染出来（srcdoc 读不到标记元素）");
      }

      /* Esc 收起 */
      await page.keyboard.press("Escape");
      const escClosed = await page.evaluate(() => {
        const p = document.querySelector(".enote-panel");
        return !p || !!p.hidden;
      });
      if (!escClosed) failures.push("Esc 没有收起笔记区");

      /* 缩放按钮收起 */
      await page.click('.enote-badge-wrap[data-note-key="btn-new"]');
      await page.waitForFunction(() => {
        const p = document.querySelector(".enote-panel");
        return p && !p.hidden;
      }, null, { timeout: 5000 }).catch(() => {});
      await page.click("#zoomIn");
      const zoomClosed = await page.evaluate(() => {
        const p = document.querySelector(".enote-panel");
        return !p || !!p.hidden;
      });
      if (!zoomClosed) failures.push("缩放没有收起笔记区");

      /* 拖动平移收起 */
      const blank2 = await blankPoint(page);
      if (blank2) {
        await page.mouse.move(blank2.x, blank2.y);
        await page.mouse.down();
        await page.mouse.move(blank2.x + 120, blank2.y + 90, { steps: 6 });
        await page.mouse.up();
        const dragClosed = await page.evaluate(() => {
          const p = document.querySelector(".enote-panel");
          return !p || !!p.hidden;
        });
        if (!dragClosed) failures.push("开始拖动平移没有收起笔记区");
      } else failures.push("找不到空白处拖动");

      /* 面板内双击（选字）不改变视图：zoom 和世界变换都不动，面板也不收起 */
      await page.click('.enote-badge-wrap[data-note-key="btn-new"]');
      await page.waitForFunction(() => {
        const p = document.querySelector(".enote-panel");
        return p && !p.hidden;
      }, null, { timeout: 5000 }).catch(() => {});
      const dblBefore = await page.evaluate(() => {
        const body = document.querySelector(".enote-panel .enote-body");
        const r = body.getBoundingClientRect();
        return {
          zoom: document.getElementById("zoomLabel").textContent,
          world: document.getElementById("world").style.transform,
          x: Math.min(Math.max(r.left + r.width / 2, 0), window.innerWidth - 1),
          y: Math.min(Math.max(r.top + Math.min(r.height / 2, 40), 0), window.innerHeight - 1),
        };
      });
      await page.mouse.dblclick(dblBefore.x, dblBefore.y);
      await page.waitForTimeout(600);           /* 若误触发取景，350ms 的动画已完成 */
      const dblAfter = await page.evaluate(() => ({
        zoom: document.getElementById("zoomLabel").textContent,
        world: document.getElementById("world").style.transform,
        open: (() => { const p = document.querySelector(".enote-panel"); return !!(p && !p.hidden); })(),
      }));
      if (dblAfter.zoom !== dblBefore.zoom || dblAfter.world !== dblBefore.world) {
        failures.push("笔记区里双击改变了视图（zoom " + dblBefore.zoom + " → " + dblAfter.zoom + "）");
      }
      if (!dblAfter.open) failures.push("笔记区里双击把面板收起了");
      await page.keyboard.press("Escape");

      /* 缩小 + 平移到「卡片贴视口右缘、笔记区整块在视口外」，点角标应把
         「卡片 + 笔记区」整体带进视野（实时画布 ensurePanelVisible 同款行为） */
      for (let i = 0; i < 3; i += 1) { await page.click("#zoomOut"); await page.waitForTimeout(80); }
      const dragPlan = await page.evaluate(() => {
        const card = Array.from(document.querySelectorAll("#world .canvas-el[id^=\"page-\"]"))
          .find((c) => (c.getAttribute("data-file") || "").indexOf("示例页A") >= 0);
        if (!card) return null;
        const r = card.getBoundingClientRect();
        const vw = window.innerWidth, vh = window.innerHeight;
        /* 起手点必须是空白（viewport 本体）：左侧中部起找，找不到换几行 */
        let sx = null, sy = null;
        for (const fy of [0.5, 0.62, 0.38, 0.74, 0.86]) {
          const y = Math.round(vh * fy);
          for (let x = 8; x < vw - 8; x += 24) {
            const el = document.elementFromPoint(x, y);
            if (el && el.id === "viewport") { sx = x; sy = y; break; }
          }
          if (sx !== null) break;
        }
        if (sx === null) return null;
        return { sx, sy, vw, shift: Math.round((vw - 30) - r.right) };   /* 内容右移：卡右缘贴到视口右缘内 30px */
      });
      if (dragPlan && dragPlan.shift > 0) {
        /* 拖动终点不能出视口：最多拖到视口右缘内 9px，拖不到位就尽力而为 */
        const endX = Math.min(dragPlan.sx + dragPlan.shift, dragPlan.vw - 9);
        if (endX - dragPlan.sx > 60) {
          await page.mouse.move(dragPlan.sx, dragPlan.sy);
          await page.mouse.down();
          await page.mouse.move(endX, dragPlan.sy, { steps: 8 });
          await page.mouse.up();
          await page.waitForTimeout(150);
        }
      }
      await page.click('.enote-badge-wrap[data-note-key="btn-new"]');
      await page.waitForFunction(() => {
        const p = document.querySelector(".enote-panel");
        return p && !p.hidden;
      }, null, { timeout: 5000 }).catch(() => {});
      await page.waitForTimeout(700);           /* 等带进视野的动画跑完 */
      const visible = await page.evaluate(() => {
        const p = document.querySelector(".enote-panel");
        if (!p || p.hidden) return null;
        const r = p.getBoundingClientRect();
        return {
          left: r.left, top: r.top, right: r.right, bottom: r.bottom,
          vw: window.innerWidth, vh: window.innerHeight,
          zoom: document.getElementById("zoomLabel").textContent,
        };
      });
      if (!visible) failures.push("缩小后点角标没有展开笔记区");
      else if (visible.left < -1 || visible.top < -1 || visible.right > visible.vw + 1 || visible.bottom > visible.vh + 1) {
        failures.push("缩小后笔记区没有整体进视野：" + JSON.stringify(visible));
      }
      await page.keyboard.press("Escape");
      /* 视图还原，别影响后面的断言 */
      await page.click("#zoomReset");
      await page.waitForTimeout(400);

      /* 没有位置 的笔记退回卡片右上角（示例页B 的 btn-done；两张同页卡各有角标） */
      const fallback = await page.evaluate(() => {
        const badges = Array.from(document.querySelectorAll('#world .enote-badge-wrap[data-note-key="btn-done"]'));
        return badges.map((b) => {
          /* 关联到同一页面的某张卡：位置应等于 卡 left + 卡宽、卡 top */
          const cards = Array.from(document.querySelectorAll("#world .canvas-el[id^=\"page-\"]"))
            .filter((c) => (c.getAttribute("data-file") || "").indexOf("示例页B") >= 0)
            .map((c) => ({ x: parseFloat(c.style.left) + c.offsetWidth, y: parseFloat(c.style.top) }));
          return cards.some((p) => Math.abs(parseFloat(b.style.left) - p.x) < 1 && Math.abs(parseFloat(b.style.top) - p.y) < 1);
        });
      });
      if (!fallback.length || !fallback.every(Boolean)) failures.push("没有 位置 的笔记没有退回卡片右上角");

      await page.close();
    }

    /* ── 旧格式（没有 scene.notes）：照常工作，一个角标都不画 ── */
    {
      const page = await context.newPage();
      const loadErrors = [];
      page.on("pageerror", (e) => loadErrors.push(String(e)));
      page.on("console", (m) => { if (m.type() === "error") loadErrors.push(m.text()); });
      await page.goto(base + encodeURIComponent(path.basename(files.旧格式)), { waitUntil: "load", timeout: 30000 });
      await page.waitForFunction(() => document.querySelectorAll("#world .canvas-el[id^=\"page-\"]").length > 0, null, { timeout: 30000 });
      const legacy = await page.evaluate(() => ({
        badges: document.querySelectorAll("#world .enote-badge-wrap").length,
        panelHidden: (() => { const p = document.querySelector(".enote-panel"); return !p || !!p.hidden; })(),
        cards: document.querySelectorAll("#world .canvas-el[id^=\"page-\"]").length,
      }));
      if (!legacy.cards) failures.push("旧格式导出的文件里没有页卡");
      if (legacy.badges) failures.push("旧格式导出不应有笔记角标，实得 " + legacy.badges);
      if (!legacy.panelHidden) failures.push("旧格式导出不应打开笔记区");
      if (loadErrors.length) failures.push("旧格式文件打开报错：" + loadErrors.slice(0, 3).join(" | "));
      await page.close();
    }
  } catch (err) {
    failures.push("带笔记场景执行失败：" + (err && err.message ? err.message : err));
  } finally {
    if (context) await context.close().catch(() => {});
    if (typeof server.closeAllConnections === "function") server.closeAllConnections();
    server.close();
  }
  /* 图片 / 片段的待联调判定看真实渲染器：替身下导出并通过了断言，也算待联调 */
  const opts = options || { realSupport: { img: false, frag: false }, mocked: false };
  if (!opts.realSupport.img) pending.push("笔记图片内嵌成 data 地址（待联调：笔记渲染.js 还不认 选项.地址；本条已在渲染器替身下验证通过，替身只处理图片行，其余交给真实渲染器）");
  if (!opts.realSupport.frag) pending.push("x-html 片段内嵌成 sandbox iframe（待联调：笔记渲染.js 还不认 选项.片段；本条已在渲染器替身下验证通过）");
  return { failures, pending, mocked: opts.mocked };
}

/* 记一个目录下 笔记/ 的文件清单（相对路径 posix + 字节数，按名字排序）：
   带笔记场景开头 / 结尾各记一次传入目录的，断言完全一致——证明没污染传入的项目 */
function notesSnapshot(dir) {
  const out = [];
  const walk = (base, rel) => {
    let entries;
    try { entries = fs.readdirSync(base, { withFileTypes: true }); } catch (err) { return; }
    for (const ent of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const r = rel ? rel + "/" + ent.name : ent.name;
      const full = path.join(base, ent.name);
      if (ent.isDirectory()) walk(full, r);
      else out.push(r + " " + fs.statSync(full).size);
    }
  };
  walk(path.join(dir, "笔记"), "");
  return out.join("\n");
}

/* 带笔记导出全流程：把传入项目复制到系统临时目录（排除 out、.mimosa），夹具、
   起服务、导出、检查全部在副本里做，结束删掉副本——对着真实项目跑也不留文件。
   --out 输出目录保持原样。伪造本地服务 + 拦截接口（+ 渲染器替身，见
   NOTES_RENDERER_SHIM）→ 导出两份文件（带笔记 / 旧格式）→ 检查；
   开头 / 结尾各记一次传入目录 笔记/ 的清单+大小，断言一致 */
async function runNotesScenario(browser, root, outDir, stamp, results) {
  const beforeNotes = notesSnapshot(root);
  const copyRoot = fs.mkdtempSync(path.join(os.tmpdir(), "canvas-export-notes-"));
  fs.cpSync(root, copyRoot, {
    recursive: true,
    filter: (src) => {
      const top = path.relative(root, src).split(path.sep)[0];
      return top !== "out" && top !== ".mimosa";       /* 根目录本身 rel 为 ""，照常复制 */
    },
  });
  /* 副本里可能有上次留下的同名测试文件（对着曾跑过旧版场景的目录再跑）：先删再写，
     不依赖「已存在」的状态 */
  for (const rel of [
    "笔记/示例页A/附件示例.md",
    "笔记/示例页B/无位置.md",
    "笔记/_附件/" + NOTE_TEST.pngId + ".png",
    "笔记/_附件/" + NOTE_TEST.htmlId + ".html",
  ]) {
    fs.rmSync(path.join(copyRoot, ...rel.split("/")), { force: true });
  }
  writeNotesFixtures(copyRoot);
  const checks = { failures: [], pending: [], mocked: false };
  try {
    const downloadsA = [];
    const { context, page, server } = await openCanvas(browser, copyRoot, false, (ctx) => {
      ctx.addInitScript("window.画布本地服务 = { 令牌: 'test-token' };");
      ctx.addInitScript("(" + NOTES_RENDERER_SHIM.toString() + ")();");
      ctx.route("**/api/notes/export", (route) => {
        route.fulfill({ status: 200, contentType: "application/json; charset=utf-8", body: JSON.stringify(buildNotesPack(copyRoot)) });
      });
    });
    let mocked = false;
    const errsA = [];
    try {
      await waitCardsReady(page);
      mocked = await page.evaluate(() => !!window.__notesShimInstalled).catch(() => false);
      page.on("pageerror", (e) => errsA.push({ text: String(e), url: "" }));
      page.on("console", (m) => { if (m.type() === "error") errsA.push({ text: m.text(), url: (m.location() && m.location().url) || "" }); });
      page.on("download", (d) => downloadsA.push(d));
      const beforeA = results.length;
      /* 文件名里带上标记：同一分钟里导两份，文件名相同会互相覆盖 */
      await runExportItem(page, "html", "jpg", outDir, stamp + "-带笔记", results, downloadsA);
      var fileNotes = results[beforeA] || results[results.length - 1];
    } finally {
      await context.close().catch(() => {});
      if (server) server.close();
    }
    /* 旧格式：不带服务、不拦接口（也不装替身），再导一份；顺便在这里探测真实渲染器
       对 选项 的支持情况，决定待联调汇报 */
    const downloadsB = [];
    const errsB = [];
    const { context: ctxB, page: pageB, server: serverB } = await openCanvas(browser, copyRoot, false);
    let realSupport = { img: false, frag: false };
    let toastText = "";
    try {
      await waitCardsReady(pageB);
      realSupport = await probeRenderer(pageB);
      pageB.on("pageerror", (e) => errsB.push({ text: String(e), url: "" }));
      pageB.on("console", (m) => { if (m.type() === "error") errsB.push({ text: m.text(), url: (m.location() && m.location().url) || "" }); });
      pageB.on("download", (d) => downloadsB.push(d));
      const beforeB = results.length;
      await runExportItem(pageB, "html", "jpg", outDir, stamp + "-旧格式", results, downloadsB);
      var fileLegacy = results[beforeB] || results[results.length - 1];
      /* 没有本地服务：导出完成提示里要带一句「带笔记的导出请从启动器打开」 */
      toastText = await pageB.evaluate(() => {
        const el = document.getElementById("exportToast");
        return el ? el.textContent : "";
      }).catch(() => "");
    } finally {
      await ctxB.close().catch(() => {});
      if (serverB) serverB.close();
    }
    if (!fileNotes || !fileLegacy) throw new Error("带笔记场景没有拿到两份导出文件");
    const inner = await runNotesChecks(browser, copyRoot, {
      带笔记: path.join(outDir, stamp + "-带笔记-" + fileNotes.file),
      旧格式: path.join(outDir, stamp + "-旧格式-" + fileLegacy.file),
    }, { realSupport, mocked });
    checks.failures.push(...inner.failures);
    checks.pending.push(...inner.pending);
    checks.mocked = inner.mocked;
    if (toastText.indexOf("带笔记的导出请从启动器打开") < 0) {
      checks.failures.unshift("没有本地服务时完成提示里没有「带笔记的导出请从启动器打开」（toast：" + toastText.slice(0, 80) + "）");
    }
    const errA = errsA.filter((e) => !knownBenign(e));
    const errB = errsB.filter((e) => !knownBenign(e));
    if (errA.length) checks.failures.unshift("带笔记导出过程页面报错 " + errA.length + " 条：" + errA.slice(0, 3).map((e) => e.text).join(" | "));
    if (errB.length) checks.failures.unshift("旧格式导出过程页面报错 " + errB.length + " 条：" + errB.slice(0, 3).map((e) => e.text).join(" | "));
  } finally {
    fs.rmSync(copyRoot, { recursive: true, force: true });
  }
  /* 污染检查：传入目录的 笔记/ 前后必须一字不差 */
  const afterNotes = notesSnapshot(root);
  if (afterNotes !== beforeNotes) {
    checks.failures.unshift("传入目录的 笔记/ 被改动（前后清单不一致）");
    console.error("传入目录 笔记/ 前后差异：\n  前：\n" + beforeNotes.split("\n").map((l) => "    " + l).join("\n") +
      "\n  后：\n" + afterNotes.split("\n").map((l) => "    " + l).join("\n"));
  }
  checks.failures.forEach((t) => console.error("失败 「导出 HTML · 带笔记」" + t));
  checks.pending.forEach((t) => console.log("待联调 " + t));
  if (!checks.failures.length) {
    console.log("通过 「导出 HTML · 带笔记」：单文件、角标位置、展开/收起、切换、图片/片段内嵌、旧格式照常" +
      (checks.mocked ? "（渲染器替身下验证：真实 笔记渲染.js 还不认 选项，" + checks.pending.length + " 条待联调）" : "") +
      "（传入目录 笔记/ 前后一致）");
  }
  return checks;
}

/* 已知无害的页面报错（页面索引.js 可选；快照记录 / 旧包是快照源探测的请求；
   /api/ping、/api/bye 是报活客户端的请求——带笔记场景伪造了 画布本地服务，
   静态服务没有这些接口，心跳被拒是预期内的）。带笔记场景的报错也用它过滤 */
const knownBenign = (e) => {
  let u = e.url || "";
  try { u = decodeURIComponent(u); } catch (err) { /* 解不了就按原文匹配 */ }
  return /页面索引\.js/i.test(e.url) || /页面索引\.js/i.test(e.text)
    || /快照\/快照记录\.json/i.test(u) || /快照记录\.json/i.test(e.text)
    || /快照\/快照数据\.js/i.test(u) || /快照数据\.js/i.test(e.text)
    || /\/api\/(ping|bye)(\?|$)/i.test(u) || /\/api\/(ping|bye)/i.test(e.text);
};

async function main() {
  const argv = process.argv.slice(2);
  const root = path.resolve(argv.find((a) => !a.startsWith("--")) || ".");
  if (!fs.existsSync(path.join(root, "index.html"))) {
    console.error("项目目录里没有 index.html：" + root);
    process.exit(1);
  }
  const oi = argv.indexOf("--out");
  const outDir = path.resolve(oi >= 0 && argv[oi + 1] ? argv[oi + 1] : path.join(root, "out", "test-export"));
  fs.mkdirSync(outDir, { recursive: true });
  const useFile = argv.includes("--file");
  const pi = argv.indexOf("--pick");
  const pickDir = pi >= 0 && argv[pi + 1] ? path.resolve(argv[pi + 1]) : null;
  const cancelPicker = argv.includes("--cancel-picker");
  const ei = argv.indexOf("--expect-chooser");
  const expectChooser = ei >= 0 && argv[ei + 1] ? Number(argv[ei + 1]) : null;
  const items = [];
  if (argv.includes("--view")) items.push("view");
  if (argv.includes("--html")) items.push("html");
  if (argv.includes("--frames")) items.push("frames");
  if (argv.includes("--all")) items.push("all");
  if (!items.length) items.push("view", "html");       /* 默认两项：当前视图 + HTML 画布 */

  const browser = await chromium.launch({ headless: true });
  const errors = [];                                   /* { text, url } */
  const results = [];
  const downloads = [];
  let choosers = 0;                                    /* filechooser 弹出的次数 */
  let server = null;
  let context = null;
  let page = null;
  try {
    ({ server, context, page } = await openCanvas(browser, root, useFile));
    page.on("pageerror", (e) => errors.push({ text: String(e), url: "" }));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push({ text: m.text(), url: (m.location() && m.location().url) || "" });
    });
    page.on("download", (d) => downloads.push(d));
    /* 快照文件夹选择框：--pick 自动选目录；--cancel-picker 派发 cancel 事件走旧包 */
    page.on("filechooser", async (chooser) => {
      choosers += 1;
      console.log("弹出快照文件夹选择框（第 " + choosers + " 次）");
      if (pickDir) {
        try { await chooser.setFiles(pickDir); } catch (err) { console.error("选目录失败：" + err.message); process.exitCode = 1; }
      } else if (cancelPicker) {
        await page.waitForTimeout(150);
        await page.evaluate(() => document.getElementById("snapshotPicker").dispatchEvent(new Event("cancel")));
      }
    });
    await waitCardsReady(page);
    const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..*$/, "").replace("T", "-");
    for (const item of items) {
      /* view 固定在刚打开的状态：JPG、PNG 各导一次；其余项用当前格式（默认 jpg） */
      await runExportItem(page, item, item === "view" ? "both" : "jpg", outDir, stamp, results, downloads);
    }
    /* --notes：带笔记导出（第二期）。伪造本地服务 + 拦截 api/notes/export，
       另导两份文件（带笔记 / 旧格式）并逐条断言；失败计入退出码 */
    if (argv.includes("--notes")) {
      const checks = await runNotesScenario(browser, root, outDir, stamp, results);
      if (checks.failures.length) process.exitCode = 1;
    }
    fs.writeFileSync(path.join(outDir, "summary.json"), JSON.stringify({ 项目: root, 打开方式: useFile ? "file://" : "http", 选择框次数: choosers, 时间: new Date().toISOString(), 文件: results }, null, 2), "utf8");
    console.log("共 " + results.length + " 个下载，选择框弹出 " + choosers + " 次，摘要已写入 " + path.join(outDir, "summary.json"));
    if (expectChooser !== null && choosers !== expectChooser) {
      console.error("选择框弹出次数不符：期望 " + expectChooser + "，实得 " + choosers);
      process.exitCode = 1;
    }
  } catch (err) {
    console.error("失败：" + err.message);
    if (results.length) fs.writeFileSync(path.join(outDir, "summary.json"), JSON.stringify({ 项目: root, 打开方式: useFile ? "file://" : "http", 选择框次数: choosers, 时间: new Date().toISOString(), 文件: results }, null, 2), "utf8");
    process.exitCode = 1;
  } finally {
    await context.close().catch(() => {});
    await browser.close().catch(() => {});
    if (server) server.close();
  }
  /* 页面报错（已知无害的除外）也算失败：
     页面索引.js 是可选文件；快照/快照记录.json、快照/快照数据.js 是快照源探测两档快照的请求，
     什么快照都没有的项目必然各 404 一条（模块内部接住、不算导出错误） */
  const bad = errors.filter((e) => !knownBenign(e));
  if (bad.length) {
    console.error("控制台/页面错误 " + bad.length + " 条：\n  " + bad.slice(0, 6).map((e) => e.text + (e.url ? "  @" + e.url : "")).join("\n  "));
    process.exitCode = 1;
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
