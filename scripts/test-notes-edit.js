/* 段级就地编辑自动化测试（2.0 P0：补齐 1.x 唯一没有自动化的缺口）。
   用法：node scripts/test-notes-edit.js [项目根，默认 corpus/notes-demo] [输出目录]
   在项目的临时副本（默认 out/test-notes-edit/）里跑：真本地服务（可写笔记接口 + 令牌注入）+
   无头 Chromium。覆盖约定第 12 节核心行为：
     阅读态分块渲染 + 末尾蓝框；单击段落只编辑这一段；没改就离开不发保存；
     改后自动保存落盘 + 清单自动重生成；末尾蓝框追加新单元；删空即删单元；
     整篇清空（两段确认）= 文件保留、正文空、清单与角标消失。
   全部通过退出码 0，任一失败退出码 1。 */
"use strict";
const path = require("path");
const fs = require("fs");
const { spawn } = require("child_process");
const { chromium } = require("playwright");

const WORK = path.resolve(process.argv[3] || path.join(__dirname, "../out/test-notes-edit"));
const results = [];
function check(name, ok, detail) {
  results.push({ name, ok });
  console.log((ok ? "通过 " : "失败 ") + name + (detail !== undefined && !ok ? "  （" + String(detail).slice(0, 200) + "）" : ""));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function copyTree(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    if (e.name.startsWith(".") || e.name === "node_modules") continue;
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    if (e.isDirectory()) copyTree(s, d);
    else fs.writeFileSync(d, fs.readFileSync(s));
  }
}

function startService(root) {
  return new Promise((resolve, reject) => {
    const proc = spawn(process.execPath, [path.join(root, "资源/本地服务.js"), "--no-browser"], {
      cwd: root, stdio: ["ignore", "pipe", "pipe"],
    });
    let buf = "";
    const timer = setTimeout(() => { proc.kill(); reject(new Error("本地服务启动超时：" + buf)); }, 20000);
    proc.stdout.on("data", (d) => {
      buf += String(d);
      const m = buf.match(/http:\/\/127\.0\.0\.1:\d+/);
      if (m) { clearTimeout(timer); resolve({ proc, url: m[0] }); }
    });
    proc.stderr.on("data", (d) => { buf += String(d); });
    proc.on("exit", (code) => { clearTimeout(timer); reject(new Error("本地服务提前退出 " + code + "：" + buf)); });
  });
}

async function waitFile(file, pred, capMs) {
  const t0 = Date.now();
  for (;;) {
    let text = "";
    try { text = fs.readFileSync(file, "utf8"); } catch (err) { /* 还没写 */ }
    if (pred(text)) return text;
    if (Date.now() - t0 > (capMs || 10000)) return null;
    await sleep(200);
  }
}

async function main() {
  const src = path.resolve(process.argv[2] || path.join(__dirname, "../corpus/notes-demo"));
  fs.rmSync(WORK, { recursive: true, force: true });
  copyTree(src, WORK);
  const { proc, url } = await startService(WORK);
  const browser = await chromium.launch({ headless: true });
  let saveCalls = 0;
  try {
    const context = await browser.newContext({ viewport: { width: 1700, height: 1000 } });
    const page = await context.newPage();
    page.on("request", (r) => { if (r.url().includes("/api/notes/save")) saveCalls += 1; });
    page.on("pageerror", (e) => console.log("页面错误：" + String(e).slice(0, 160)));
    await page.goto(url + "/index.html", { waitUntil: "domcontentloaded" });
    await page.waitForSelector('#world .canvas-el[id^="page-"]', { timeout: 30000 });
    await sleep(2500);

    /* 双击 N-首页 卡：整页选中、笔记区打开（@page 笔记 = 页面.md） */
    const card = await page.evaluate(() => {
      const el = Array.from(document.querySelectorAll('#world .canvas-el[id^="page-"]'))
        .find((c) => (c.dataset.src || "").startsWith("原型/N-首页.html"));
      if (!el) return null;
      el.scrollIntoView();
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + Math.min(r.height / 2, 200) };
    });
    if (!card) throw new Error("找不到 N-首页 卡");
    await page.mouse.dblclick(card.x, card.y);
    await page.waitForSelector("#notePanel:not([hidden])", { timeout: 15000 });
    await sleep(800);

    const blocks = await page.locator("#notePanel .note-md .note-block[data-u]").count();
    check("阅读态按单元渲染（.note-block[data-u]）", blocks > 0, "单元数 " + blocks);
    check("末尾常驻蓝框 .note-newbox", await page.locator("#notePanel .note-newbox").count() === 1);
    check("整页选中显示 @page 笔记", (await page.locator("#notePanel .note-panel-key").textContent() || "").includes("@page"),
      await page.locator("#notePanel .note-panel-key").textContent());

    const noteFile = path.join(WORK, "笔记/N-首页/页面.md");
    const listFile = path.join(WORK, "笔记/笔记清单.js");

    /* ① 单击第一段进入编辑；没改就 Esc → 不发保存 */
    const first = page.locator("#notePanel .note-md .note-block[data-u]").first();
    await first.click();
    await page.waitForSelector("#notePanel .note-edit-mount .cm-content", { timeout: 20000 });
    check("单击段落进入编辑（编辑器挂载）", true);
    const before = saveCalls;
    await page.keyboard.press("Escape");
    await sleep(1300);
    check("没改就离开不发保存", saveCalls === before, "save 调用 " + before + "→" + saveCalls);

    /* ② 单击第一段 → 末尾追加一句话 → Esc → 自动保存落盘、清单重生成 */
    await first.click();
    await page.waitForSelector("#notePanel .note-edit-mount .cm-content", { timeout: 20000 });
    await page.locator("#notePanel .note-edit-mount .cm-content").click();
    await page.keyboard.press("Control+End");
    await page.keyboard.type("，补充一句验收");
    await page.keyboard.press("Escape");
    const saved = await waitFile(noteFile, (t) => t.includes("补充一句验收"));
    check("改后自动保存落盘", !!saved, saved ? "" : fs.readFileSync(noteFile, "utf8"));
    const list1 = await waitFile(listFile, (t) => t.includes("页面.md") || t.includes("@page"));
    check("保存后笔记清单自动重生成", !!list1);

    /* ③ 末尾蓝框追加新单元 */
    await page.locator("#notePanel .note-newbox").click();
    await page.waitForSelector("#notePanel .note-edit-mount .cm-content", { timeout: 20000 });
    await page.keyboard.type("新单元：验收蓝框追加");
    await page.keyboard.press("Escape");
    const saved2 = await waitFile(noteFile, (t) => t.includes("新单元：验收蓝框追加"));
    check("末尾蓝框追加新单元并保存", !!saved2);

    /* ④ 删空即删单元：把刚追加的单元清空（末尾单元 = 最后一个 .note-block） */
    const lastBlock = page.locator("#notePanel .note-md .note-block[data-u]").last();
    await lastBlock.click();
    await page.waitForSelector("#notePanel .note-edit-mount .cm-content", { timeout: 20000 });
    await page.locator("#notePanel .note-edit-mount .cm-content").click();
    await page.keyboard.press("Control+a");
    await page.keyboard.press("Delete");
    await page.keyboard.press("Escape");
    const saved3 = await waitFile(noteFile, (t) => !t.includes("新单元：验收蓝框追加") && t.includes("补充一句验收"));
    check("删空即删单元（其余内容不动）", !!saved3);

    /* ⑤ 列表按项编辑：切到 btn-new 笔记（点角标） */
    await page.locator('.note-badge-wrap[data-key="btn-new"] .note-badge-hit').first().click();
    await sleep(800);
    check("点角标切到组件笔记", (await page.locator("#notePanel .note-panel-key").textContent() || "").includes("btn-new"),
      await page.locator("#notePanel .note-panel-key").textContent());
    const li = page.locator("#notePanel .note-md li[data-u]").first();
    check("列表按项渲染 li[data-u]", await li.count() > 0);
    if (await li.count() > 0) {
      await li.click();
      await page.waitForSelector("#notePanel .note-edit-mount .cm-content", { timeout: 20000 });
      await page.locator("#notePanel .note-edit-mount .cm-content").click();
      await page.keyboard.press("Control+End");
      await page.keyboard.type("（已复核）");
      await page.keyboard.press("Escape");
      const btnFile = path.join(WORK, "笔记/N-首页/btn-new.md");
      const savedBtn = await waitFile(btnFile, (t) => t.includes("已复核"));
      check("列表项就地编辑并保存", !!savedBtn);
    }

    /* ⑥ 整篇清空（两段确认）：member-list → 文件保留、正文空、清单与角标消失 */
    await page.locator('.note-badge-wrap[data-key="member-list"] .note-badge-hit').first().click();
    await sleep(800);
    const clearBtn = page.locator("#notePanel .note-panel-clear");
    await clearBtn.click();
    await sleep(200);
    await clearBtn.click();
    const memberFile = path.join(WORK, "笔记/N-首页/member-list.md");
    const cleared = await waitFile(memberFile, (t) => {
      const i = t.lastIndexOf("---");
      return i >= 0 && !t.slice(i + 3).trim();
    });
    check("整篇清空：文件保留、正文为空", !!cleared, cleared === null ? "未清空" : "");
    /* 清单里别的页面（示例页A）也有 member-list 笔记：必须按组解析，只看 N-首页 这一组 */
    const list2 = await waitFile(listFile, (t) => {
      try {
        const m = new Function("window", t + "\nreturn window.画布笔记清单;")({});
        return !(m.页面["N-首页"] || []).some((e) => e.组件 === "member-list");
      } catch (e) { return false; }
    });
    check("清空后清单自动移除该笔记", !!list2);
    await sleep(600);
    /* 角标同理：只数 N-首页 卡上的（示例页A 卡的同名角标不动） */
    const badgeLeft = await page.evaluate(() => {
      const el = Array.from(document.querySelectorAll('#world .canvas-el[id^="page-"]'))
        .find((c) => (c.dataset.src || "").startsWith("原型/N-首页.html"));
      return el ? el.querySelectorAll('.note-badge-wrap[data-key="member-list"]').length : -1;
    });
    check("清空后角标消失", badgeLeft === 0, "N-首页 卡上残留 " + badgeLeft);
  } finally {
    await browser.close().catch(() => {});
    proc.kill();
  }
  const failed = results.filter((r) => !r.ok);
  console.log("\n合计 " + results.length + " 条，通过 " + (results.length - failed.length) + "，失败 " + failed.length);
  process.exit(failed.length ? 1 : 0);
}
main().catch((err) => { console.error(err); process.exit(1); });