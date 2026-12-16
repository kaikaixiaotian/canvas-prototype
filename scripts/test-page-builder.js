/* P3 拼页面端到端验收（所见即所得零代码搭建器）：
   画面点选 → 改文字 / 点选外观 → 交互式组件参数 / 元素属性 → 加内容 → 笔记标识 → 保存 → 新建并登记。
   用法：node scripts/test-page-builder.js [输出目录]
   在 notes-demo 的临时副本（默认 out/test-page-builder/）里跑，真本地服务 + 无头 Chromium。 */
"use strict";
const path = require("path");
const fs = require("fs");
const { spawn } = require("child_process");
const { chromium } = require("playwright");
const 校验 = require("../assets/template/资源/页面校验.js");
const 写回 = require("../assets/template/资源/页面写回.js");

const WORK = path.resolve(process.argv[2] || path.join(__dirname, "../out/test-page-builder"));
const results = [];
function check(name, ok, detail) {
  results.push({ name, ok });
  console.log((ok ? "通过 " : "失败 ") + name + (detail !== undefined && !ok ? "  （" + String(detail).slice(0, 240) + "）" : ""));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function copyTree(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    if (e.name.startsWith(".") || e.name === "node_modules") continue;
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    if (e.isDirectory()) copyTree(s, d); else fs.writeFileSync(d, fs.readFileSync(s));
  }
}
function startService(root) {
  return new Promise((resolve, reject) => {
    const proc = spawn(process.execPath, [path.join(root, "资源/本地服务.js"), "--no-browser"], { cwd: root });
    let buf = "";
    const timer = setTimeout(() => { proc.kill(); reject(new Error("服务启动超时：" + buf)); }, 20000);
    proc.stdout.on("data", (d) => { buf += String(d); const m = buf.match(/http:\/\/127\.0\.0\.1:\d+/); if (m) { clearTimeout(timer); resolve({ proc, url: m[0] }); } });
    proc.on("exit", (code) => { clearTimeout(timer); reject(new Error("服务提前退出 " + code + "：" + buf)); });
  });
}
function unitChecks() {
  const 登记 = { "demo-list": { 属性规则: { title: { 类型: "string" }, state: { 类型: "enum", 选项: ["ok", "empty"] } } } };
  const good = { 名称: "页", 尺寸: "1440x900", 根: { 组件: "demo-list", 属性: { title: "成员", state: "ok" }, 备注: "list", 子级: [] } };
  check("校验：合法页面通过", 校验.校验页面(good, { 组件登记: 登记 }).错误.length === 0);
  const bad = JSON.parse(JSON.stringify(good));
  bad.根.属性.state = "nope"; bad.根.备注 = "list"; bad.根.子级 = [{ 标签: "div", 备注: "list" }];
  const res = 校验.校验页面(bad, { 组件登记: 登记 });
  check("校验：枚举越界与备注重复被拦", res.错误.some((t) => t.includes("state")) && res.错误.some((t) => t.includes("备注")));
  const raw = "/* 头注释-保留 */\nwindow.画布页面 = {\n  名称: '页',\n  根: { 标签: 'div', 文本: '旧' },\n};\n";
  const oldDef = { 名称: "页", 根: { 标签: "div", 文本: "旧" } }, newDef = { 名称: "页", 根: { 标签: "div", 文本: "新" } };
  写回.标记来源(oldDef, "$"); 写回.标记来源(newDef, "$");
  const wr = 写回.写回(raw, oldDef, newDef);
  check("写回：标量原位改且头部注释保留", wr.ok && wr.文本.includes("头注释-保留") && /["']新["']/.test(wr.文本), wr.错误 || wr.文本);
}
async function dragCardTo(page, cardSel, frameSel) {
  await page.evaluate((sel) => { const c = document.querySelector(sel); if (!c) throw new Error("找不到拖拽源 " + sel); c.scrollIntoView({ block: "center" }); const dt = new DataTransfer(); c.dispatchEvent(new DragEvent("dragstart", { bubbles: true, cancelable: true, dataTransfer: dt })); }, cardSel);
  await sleep(140);
  let fr = null;
  for (let i = 0; i < 30 && !fr; i++) {
    fr = page.frames().find((f) => decodeURIComponent(f.url()).includes("声明页.html") && decodeURIComponent(f.url()).includes("页=../原型/"));
    if (fr) { try { await fr.evaluate(() => 1); } catch (e) { fr = null; } }
    if (!fr) await sleep(150);
  }
  if (!fr) throw new Error("预览画面还没就绪");
  const hl = await fr.evaluate((sel) => { const t = document.querySelector(sel); if (!t) throw new Error("找不到落点 " + sel); const r = t.getBoundingClientRect(); const dt = new DataTransfer(); const o = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }; t.dispatchEvent(new DragEvent("dragenter", o)); t.dispatchEvent(new DragEvent("dragover", o)); return t.className; }, frameSel);
  await fr.evaluate((sel) => { const t = document.querySelector(sel); const r = t.getBoundingClientRect(); const dt = new DataTransfer(); const o = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }; t.dispatchEvent(new DragEvent("drop", o)); }, frameSel);
  await page.evaluate((sel) => { const c = document.querySelector(sel); if (c) c.dispatchEvent(new DragEvent("dragend", { bubbles: true, cancelable: true })); }, cardSel).catch(() => {});
  await sleep(950);
  return hl;
}
const previewText = (page) => page.evaluate(() => { const fr = document.getElementById("preview"); return fr && fr.contentDocument ? fr.contentDocument.body.textContent : ""; });
async function waitPreview(page, fn) {
  await page.waitForFunction(fn, null, { timeout: 8000 }).catch(() => {});
  await sleep(350);
}

async function main() {
  const src = path.resolve(__dirname, "../corpus/notes-demo");
  fs.rmSync(WORK, { recursive: true, force: true }); copyTree(src, WORK);
  /* 给 demo-list 临时加一组规则（编号数字 / id 文字 / show 开关 / tone 对象选项），验证参数菜单的各类交互控件 */
  const regFile = path.join(WORK, "原型/组件/公共/登记表.js");
  let regText = fs.readFileSync(regFile, "utf8");
  const extraRules = `,
      "编号": { "类型": "number", "说明": "卡片编号", "默认": 3, "最小": 1, "最大": 20, "步长": 1 },
      "id": { "类型": "string", "说明": "编号", "默认": "card-1" },
      "show": { "类型": "boolean", "说明": "是否显示卡片", "默认": true },
      "tone": { "类型": "enum", "说明": "配色方案", "选项": [ { "值": "a", "中文": "方案甲" }, { "值": "b", "中文": "方案乙" } ], "默认": "a" }`;
  let regPatched = false;
  regText = regText.replace(/("属性规则":\s*\{)(\s*"title":\s*\{[^}]*\})/, (m, a, b) => { regPatched = true; return a + b + extraRules; });
  if (!regPatched) throw new Error("没能把测试参数规则注入 登记表.js");
  fs.writeFileSync(regFile, regText, "utf8");
  unitChecks();
  const { proc, url } = await startService(WORK);
  const browser = await chromium.launch({ headless: true });
  try {
    const ctx = await browser.newContext({ viewport: { width: 1760, height: 1000 } });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e).slice(0, 180)));
    await page.goto(url + "/资源/页面拼装台.html", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#palette .comp-card", { timeout: 20000 });
    await page.waitForFunction(() => {
      const fr = document.getElementById("preview");
      return fr && fr.contentDocument && fr.contentDocument.querySelector("[data-画布节点]");
    }, null, { timeout: 20000 });
    await sleep(700);

    check("组件库与常用内容渲染", (await page.locator("#palette .comp-card").count()) >= 2 && (await page.locator("#basics button").count()) >= 6);
    check("默认打开声明页并渲染真实画面", (await previewText(page)).includes("声明式页面"));

    /* ① 从页面结构选中大标题，改文字 */
    await page.click('[data-left-tab="outline"]');
    await page.locator("#outline .outline-row", { hasText: "大标题" }).first().click();
    await sleep(300);
    check("选中内容后右侧出现中文属性面板", await page.locator("#nodePanel").isVisible() && (await page.locator("#nodeKind").textContent()).includes("大标题"), await page.locator("#nodeKind").textContent());
    check("四个分类标签齐全（含组件参数）", (await page.locator("#nodePanel [data-tab]").count()) === 4);
    await page.fill("#pText", "零代码改过的文字");
    await waitPreview(page, () => { const fr = document.getElementById("preview"); return fr && fr.contentDocument && fr.contentDocument.body.textContent.includes("零代码改过的文字"); });
    check("改文字后画面立刻更新", (await previewText(page)).includes("零代码改过的文字"));

    /* ② 外观：点选控件，下拉是「中文说明 · 原始值」 */
    await page.click('[data-tab="style"]');
    await sleep(200);
    const fontSel = page.locator('#styleControls select[data-sk="font-size"]');
    const fontOpts = await fontSel.locator("option").allTextContents();
    check("外观下拉同时写中文说明和原始值", fontOpts.some((t) => t.includes("标题") && t.includes("22px")), fontOpts.join(" | "));
    await fontSel.selectOption("22px");
    await sleep(700);
    const fontSize = await page.evaluate(() => {
      const d = document.getElementById("preview").contentDocument;
      const h = d.querySelector("h1"); return h ? getComputedStyle(h).fontSize : "";
    });
    check("点选外观直接改样式（不用写 CSS）", fontSize === "22px", fontSize);

    /* ③ 加一块常用内容：大标题 h1 +1 */
    await page.click('[data-left-tab="insert"]');
    const h1Before = await page.evaluate(() => document.getElementById("preview").contentDocument.querySelectorAll("h1").length);
    await page.locator("#basics button", { hasText: "大标题" }).click();
    await page.waitForFunction((n) => { const fr = document.getElementById("preview"); return fr && fr.contentDocument && fr.contentDocument.querySelectorAll("h1").length === n + 1; }, h1Before, { timeout: 8000 }).catch(() => {});
    await sleep(500);
    const h1After = await page.evaluate(() => document.getElementById("preview").contentDocument.querySelectorAll("h1").length);
    check("点一下就往页面上加内容（并自动选中新块）", h1After === h1Before + 1, h1Before + " → " + h1After);

    /* ④ 笔记标识自动生成 */
    await page.click('[data-tab="advanced"]');
    await sleep(200);
    await page.click("#btnAutoNote");
    const noteId = await page.inputValue("#pNote");
    check("笔记标识可自动生成（页面内唯一）", /^note-/.test(noteId), noteId);

    /* ⑤ 组件参数：交互式选项按钮，带中文 + 原始值 */
    await page.click('[data-left-tab="outline"]');
    await page.locator("#outline .outline-row[title^='组件 demo-list']").click();
    await sleep(300);
    await page.click('[data-tab="params"]');
    await page.waitForSelector("#tabContent .prop-pill", { timeout: 5000 });
    const pillTexts = await page.locator("#tabContent .prop-pill").allTextContents();
    check("组件参数是交互控件（选项按钮），中文 + 原始值都写出来", pillTexts.some((t) => t.includes("空状态") && t.includes("empty")) && pillTexts.some((t) => t.includes("正常内容") && t.includes("ok")), pillTexts.join(" | "));
    const valLine0 = await page.locator("#tabContent .prop-card", { hasText: "显示状态" }).locator(".prop-value").textContent();
    check("参数卡片写清文件里的真实写法（当前是语料里的 empty）", valLine0.includes("state") && valLine0.includes("empty"), valLine0);
    await page.locator('#tabContent .prop-pill[data-opt="ok"]').click();
    await page.waitForFunction(() => { const fr = document.getElementById("preview"); return fr && fr.contentDocument && !fr.contentDocument.body.textContent.includes("没有找到相关内容"); }, null, { timeout: 8000 }).catch(() => {});
    await sleep(400);
    const valLine1 = await page.locator("#tabContent .prop-card", { hasText: "显示状态" }).locator(".prop-value").textContent();
    check("点选项后画面立刻变化（空状态 → 正常列表），值行同步显示新写法", !(await previewText(page)).includes("没有找到相关内容") && valLine1.includes("state: 'ok'"), valLine1);
    const resetHiddenOnDefault = await page.locator("#tabContent .prop-card", { hasText: "显示状态" }).locator("[data-reset]").isHidden();
    check("参数等于默认值时「恢复默认」自动收起", resetHiddenOnDefault);
    await page.locator('#tabContent .prop-pill[data-opt="empty"]').click();
    await page.waitForFunction(() => { const fr = document.getElementById("preview"); return fr && fr.contentDocument && fr.contentDocument.body.textContent.includes("没有找到相关内容"); }, null, { timeout: 8000 }).catch(() => {});
    await sleep(400);
    const resetVisible = await page.locator("#tabContent .prop-card", { hasText: "显示状态" }).locator("[data-reset]").isVisible();
    check("改成非默认值后出现「恢复默认」，画面同步", resetVisible && (await previewText(page)).includes("没有找到相关内容"));
    const rawCard = (raw) => page.locator("#tabContent .prop-card").filter({ has: page.locator(".prop-card__raw", { hasText: "参数名 · " + raw }) }).first();
    const previewAttrs = (sel) => page.evaluate((sel) => { const d = document.getElementById("preview").contentDocument.querySelector(sel); if (!d) return null; const o = {}; Array.from(d.attributes).forEach((a) => { o[a.name] = a.value; }); return o; }, sel);
    check("数字参数「编号」生成滑块 + 数字输入", (await rawCard("编号").locator('input[type="range"]').count()) === 1 && (await rawCard("编号").locator(".prop-card__title").textContent()).includes("编号"));
    await rawCard("编号").locator('input[type="number"]').fill("7");
    await rawCard("id").locator('input[type="text"]').fill("card-9"); /* 紧接着改下一个参数：不能因失焦重建面板丢掉输入 */
    await sleep(900);
    const pa = await previewAttrs('[data-note="member-list"]');
    check("改数字参数立刻写进页面，紧接着改文字参数不丢焦点", !!pa && pa["编号"] === "7" && pa["id"] === "card-9", JSON.stringify(pa && { n: pa["编号"], id: pa["id"] }));
    check("英文参数 id 的中文名显示为「编号」", (await rawCard("id").locator(".prop-card__title").textContent()).includes("编号"));
    const tonePills = await rawCard("tone").locator(".prop-pill").allTextContents();
    check("对象型选项显示中文标注 + 原始值", tonePills.some((t) => t.includes("方案甲") && t.includes("a")) && tonePills.some((t) => t.includes("方案乙") && t.includes("b")), tonePills.join(" | "));
    await rawCard("tone").locator(".prop-pill", { hasText: "方案乙" }).click(); await sleep(850);
    check("点对象选项后写入原始值 b", (await previewAttrs('[data-note="member-list"]') || {}).tone === "b");
    await rawCard("show").locator('input[type="checkbox"]').evaluate((el) => { el.checked = false; el.dispatchEvent(new Event("change", { bubbles: true })); }); await sleep(850);
    check("布尔参数用开关，关闭后写入 false", (await previewAttrs('[data-note="member-list"]') || {}).show === "false");

    /* ⑥ 普通元素属性：按钮的跳转是下拉（中文 + 动作名） */
    await page.click('[data-left-tab="outline"]');
    await page.locator("#outline .outline-row[title^='<button>']").first().click();
    await sleep(300);
    await page.click('[data-tab="params"]');
    await page.waitForSelector("#tabContent [data-ctx-card] select", { timeout: 5000 });
    const routeSel = page.locator("#tabContent [data-ctx-card]").first().locator("select");
    const routeOpts = await routeSel.locator("option").allTextContents();
    check("元素属性用下拉选择，手写动作名与中文说明并列", routeOpts.some((t) => t.includes("不跳转")) && routeOpts.some((t) => t.includes("查看详情") && t.includes("member.detail")), routeOpts.join(" | "));
    await routeSel.selectOption("member.detail");
    await sleep(500);
    const routeLine = await page.locator("#tabContent [data-ctx-card]").first().locator(".prop-value").textContent();
    check("选中跳转后写进 data-go 并显示文件写法", routeLine.includes("data-go") && routeLine.includes("member.detail"), routeLine);

    /* ⑥b 组件库直接拖进画面：容器上放进去 / 文字后放后面；拖完仍停留在「添加内容」 */
    await page.locator("#outline .outline-row[title^='组件 demo-list']").last().click(); await sleep(250);
    await page.click('[data-tab="params"]'); await sleep(250);
    await rawCard("state").locator('.prop-pill[data-opt="ok"]').click(); await sleep(850);
    await page.click('[data-left-tab="insert"]');
    const btnInListBefore = await page.evaluate(() => document.getElementById("preview").contentDocument.querySelectorAll('[data-note="member-list"] button').length);
    const hlIn = await dragCardTo(page, "#basics .basic-card:nth-child(4)", '[data-note="member-list"]');
    check("拖到容器上时画面高亮「放进去」", String(hlIn).includes("pb-drop-in"), hlIn);
    check("从组件库把「按钮」拖进内容列表：自动放进容器并选中，无需切换左侧页签",
      (await page.locator("#nodeRaw").textContent()).includes("<button>") && (await page.inputValue("#pText")) === "按钮" &&
      (await page.locator('[data-left-panel="insert"]').isVisible()) &&
      (await page.evaluate(() => document.getElementById("preview").contentDocument.querySelectorAll('[data-note="member-list"] button').length)) === btnInListBefore + 1);
    const listsBefore = await page.evaluate(() => document.getElementById("preview").contentDocument.querySelectorAll("demo-list").length);
    const hlAfter = await dragCardTo(page, '.comp-card[data-tag="demo-list"]', "h1");
    check("拖到标题等非容器上时高亮「放后面」，松手后插在它后面", String(hlAfter).includes("pb-drop-after") && (await page.locator("#nodeRaw").textContent()).includes("组件 demo-list") &&
      (await page.evaluate(() => document.getElementById("preview").contentDocument.querySelectorAll("demo-list").length)) === listsBefore + 1);

    /* ⑥c 高级：样式类名下拉 + 额外属性 / 额外参数下拉 */
    await page.click('[data-left-tab="outline"]');
    await page.locator("#outline .outline-row[title^='<button>']").first().click(); await sleep(250);
    await page.click('[data-tab="advanced"]'); await sleep(250);
    check("高级里的样式类名改成下拉选择", await page.evaluate(() => document.getElementById("pClass").tagName === "SELECT"));
    const clsOpts = await page.locator("#pClass option").allTextContents();
    check("样式类下拉每项写中文说明 + 原始类名", clsOpts.some((t) => t.includes("不使用样式类")) && clsOpts.some((t) => t.includes("主按钮") && t.includes("btn btn--primary")), clsOpts.slice(0, 4).join(" | "));
    await page.selectOption("#pClass", "btn btn--danger"); await sleep(850);
    check("选样式类后画面立刻生效", (await page.evaluate(() => document.getElementById("preview").contentDocument.querySelectorAll("button.btn--danger").length)) >= 1);
    await page.click("#btnAddExt"); await sleep(200);
    const attrSel = page.locator("#extList .ext-row").last().locator(".ext-key");
    const attrOpts = await attrSel.locator("option").allTextContents();
    check("额外属性用下拉选原始属性名 + 中文注释", attrOpts.some((t) => t.includes("测试标识") && t.includes("data-testid")), attrOpts.slice(0, 5).join(" | "));
    await attrSel.selectOption("data-testid"); await sleep(250);
    await page.locator("#extList .ext-row").last().locator(".ext-val-wrap input").fill("save-btn"); await sleep(850);
    check("选好属性名并填值后写进页面", await page.evaluate(() => !!document.getElementById("preview").contentDocument.querySelector('[data-testid="save-btn"]')));
    check("高级里说明样式和属性的区别", (await page.locator("#tabContent .callout").textContent()).includes("样式") && (await page.locator("#tabContent .callout").textContent()).includes("属性"));
    await page.click("#btnAddStyle"); await sleep(200);
    const styleKeySel = page.locator("#styleList .style-row").last().locator(".ext-key");
    const styleKeyOpts = await styleKeySel.locator("option").allTextContents();
    check("自定义样式改成逐条下拉（样式名带中文说明 + 原始写法）", styleKeyOpts.some((t) => t.includes("外边距") && t.includes("margin")) && styleKeyOpts.some((t) => t.includes("显示方式") && t.includes("display")), styleKeyOpts.slice(0, 5).join(" | "));
    await styleKeySel.selectOption("margin"); await sleep(250);
    const marginInp = page.locator("#styleList .style-row").last().locator('[data-style-val="text"]');
    await marginInp.fill("8px 0"); await sleep(900);
    const marginTop = await page.evaluate(() => { const d = document.getElementById("preview").contentDocument; const b = d.querySelector('[data-note="btn-new"]') || d.querySelector("button"); return b ? getComputedStyle(b).marginTop : ""; });
    check("填样式值后画面立刻生效（margin: 8px 0）", marginTop === "8px", marginTop);
    await page.click("#btnAddStyle"); await sleep(200);
    await page.locator("#styleList .style-row").last().locator(".ext-key").selectOption("cursor"); await sleep(250);
    const cursorSel = page.locator("#styleList .style-row").last().locator('[data-style-val="select"]');
    check("选了有预设的样式名后值控件变成下拉（中文 + 原始值）", (await cursorSel.locator("option").allTextContents()).some((t) => t.includes("手型") && t.includes("pointer")));
    await cursorSel.selectOption("pointer"); await sleep(900);
    const cursorVal = await page.evaluate(() => { const d = document.getElementById("preview").contentDocument; const b = d.querySelector('[data-note="btn-new"]') || d.querySelector("button"); return b ? getComputedStyle(b).cursor : ""; });
    check("下拉选样式值后画面立刻生效（鼠标手型）", cursorVal === "pointer", cursorVal);
    await page.locator("#outline .outline-row[title^='组件 demo-list']").last().click(); await sleep(250);
    await page.click('[data-tab="advanced"]'); await sleep(250);
    await page.click("#btnAddExt"); await sleep(200);
    const pKeySel = page.locator("#extList .ext-row").last().locator(".ext-key");
    const pKeyOpts = await pKeySel.locator("option").allTextContents();
    check("组件额外参数下拉写中文 + 原始参数名", pKeyOpts.some((t) => t.includes("显示状态") && t.includes("state")) && pKeyOpts.some((t) => t.includes("标题") && t.includes("title")), pKeyOpts.slice(0, 5).join(" | "));
    await pKeySel.selectOption("state"); await sleep(900);
    const extraValSel = page.locator("#extList .ext-row").last().locator(".ext-val-wrap select");
    check("选到枚举参数后值控件自动变成下拉，并带上默认值", (await extraValSel.count()) === 1 && (await extraValSel.inputValue()) === "ok" && !(await previewText(page)).includes("没有找到相关内容"));
    await extraValSel.selectOption("empty"); await sleep(900);
    check("改额外参数下拉的值后画面同步", (await previewText(page)).includes("没有找到相关内容"));

    /* ⑦ 保存 → 落盘且保留定义体注释 */
    const pageFile = path.join(WORK, "原型/N-声明页.page.js");
    const [resp] = await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/canvas/save-page"), { timeout: 20000 }),
      page.click("#btnSave"),
    ]);
    const saved = await resp.json();
    const text = fs.readFileSync(pageFile, "utf8");
    check("保存落盘：保留原注释，文字 / 样式 / 参数 / 属性 / 笔记标识都写进去",
      saved.ok === true && text.includes("声明式页面语料") && text.includes(noteId) && text.includes("零代码改过的文字") && text.includes("font-size:22px") && text.includes("cursor:pointer") && (text.includes('state: "empty"') || text.includes('"state": "empty"')) && text.includes("data-go") && text.includes("member.detail"),
      saved.错误 || text.slice(0, 200));

    /* ⑧ 新建声明页并自动登记到流程 */
    await page.click("#btnNewPage");
    await page.waitForFunction(() => !document.getElementById("btnCreate").disabled, null, { timeout: 15000 });
    await page.fill("#newName", "验收新页");
    const [resp2] = await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/canvas/save-page"), { timeout: 20000 }),
      page.click("#btnCreate"),
    ]);
    const created = await resp2.json();
    await page.waitForFunction(() => document.getElementById("status").textContent.includes("已创建") || document.getElementById("status").textContent.includes("失败"), null, { timeout: 15000 }).catch(() => {});
    await sleep(300);
    const manifest = fs.readFileSync(path.join(WORK, "页面清单.js"), "utf8");
    check("新建页面并登记到清单", created.ok === true && manifest.includes("验收新页") && fs.existsSync(path.join(WORK, "原型/验收新页.page.js")),
      created.错误 || await page.locator("#status").textContent());

    /* ⑨ 同名页面不覆盖 */
    await page.waitForFunction(() => { const fr = document.getElementById("preview"); return fr && fr.contentDocument && fr.contentDocument.body.textContent.includes("验收新页"); }, null, { timeout: 15000 }).catch(() => {});
    await page.click("#btnNewPage");
    await page.waitForFunction(() => !document.getElementById("btnCreate").disabled, null, { timeout: 15000 });
    await page.fill("#newName", "验收新页");
    await page.click("#btnCreate");
    await sleep(500);
    const dupErr = await page.locator("#newError").textContent();
    check("同名页面被拒绝（不覆盖）", dupErr.includes("同名") || dupErr.includes("已经"), dupErr);
    await page.click("#btnCancelNew");

    check("全程无未捕获错误", errors.length === 0, errors.slice(0, 3).join("；"));
  } finally {
    await browser.close().catch(() => {});
    proc.kill();
  }
  const failed = results.filter((r) => !r.ok);
  console.log("\n合计 " + results.length + " 条，通过 " + (results.length - failed.length) + "，失败 " + failed.length);
  process.exit(failed.length ? 1 : 0);
}
main().catch((err) => { console.error(err); process.exit(1); });
