/* 2.3 拼页面端到端验收（HTML 页，所见即所得）；2.4 补上拼装：
   画面点选 → 改文字 / 点选外观 → 元素属性（跳转下拉）→ 套件组件参数 → 样式类 / 额外属性 / 自定义样式 / 笔记标识 → 显隐
   → 加内容（点一下加、拖进画面：容器里 / 它后面）→ 参数控件（选项按钮 / 滑块 / 开关 / 对象选项）→ 上移下移 / 复制 / 删除 / 撤销
   → 结构树拖动排序 → 新增 / 删除状态浮层
   → 保存（服务端按改动列表打补丁：老块原文本整段搬、新块按文件缩进写，别处字节不变）→ 改动日志（含 新增 / 删除）→ 文件在别处改过时保存被拒（409）
   → 新建 HTML 页（和 CLI new-page 同一份骨架）并登记到流程 → 同名不覆盖。
   用法：node scripts/test-page-builder.js [输出目录]
   在模板的临时副本（默认 out/test-page-builder/，示例首页是套件页）里跑，真本地服务 + 无头 Chromium。
   补丁本身的字节级用例在 test-page-patch.js；这里验拼页面 + 本地服务的整条链路。
   原来（声明页轨道）的 45 条用例逐条对到这里：哪一条换了做法见 docs/2.2补足清单.md「第 4 步」。 */
"use strict";
const path = require("path");
const fs = require("fs");
const { spawn } = require("child_process");
const { chromium } = require("playwright");
const 补丁 = require("../assets/template/资源/页面补丁.js");
const 骨架 = require("../assets/template/资源/页面骨架.js");
const JS对象 = require("../assets/template/资源/JS对象.js");
const htmlRules = require("./lib/html-rules.js");
const kitLib = require("./lib/kit.js");

const WORK = path.resolve(process.argv[2] || path.join(__dirname, "../out/test-page-builder"));
const results = [];
function check(name, ok, detail) {
  results.push({ name, ok });
  console.log((ok ? "通过 " : "失败 ") + name + (detail !== undefined && !ok ? "  （" + String(detail).slice(0, 240) + "）" : ""));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/* 页面里的下拉都走了美化下拉（原生 select 藏起来了，触发钮和弹层是它的兄弟 / 子节点）。选值仍然写原生 select：
   force 跳过「可见」检查，change 照常触发；美化下拉自己的界面另有专门的用例（见 下拉 一节） */
const 选 = (locator, value) => locator.selectOption(value, { force: true });

/* ———— 块名生成（纯 Node 单元用例；页面拼装台.js 是浏览器脚本，把「数据块起名」这一段函数切出来跑）————
   x-steps 的描述是「步骤条 / 审批进度。」——带斜杠和空格。以前自动配的块名把这段整当 id 写出去
   （「步骤条 / 审批进度数据」），运行时 src 匹配不上（套件.js S.data）、体检报 kit.data-src，用户看到的就是「src 不存在」。
   现在按标点取第一段、剔掉非法字符；自动起名和手动「＋ 新建数据块」共用 规范块名 / 块名合法 一把尺子 */
{
  const 台源码 = fs.readFileSync(path.resolve(__dirname, "../assets/template/资源/页面拼装台.js"), "utf8");
  const a = 台源码.indexOf("function 规范块名"), b = 台源码.indexOf("/* 按套件「数据」规格生成一份起步内容");
  if (a === -1 || b === -1 || b < a) throw new Error("页面拼装台.js 里找不到 数据块起名 的函数段");
  const def = { 数据块: {} };
  const { 规范, 合法, 生成 } = new Function("trim", "def", 台源码.slice(a, b) + "\nreturn { 规范: 规范块名, 合法: 块名合法, 生成: 生成数据块名 };")(
    (v) => String(v === undefined || v === null ? "" : v).trim(), def);
  const 是合法 = (n) => typeof n === "string" && /^[\w\-.\u4e00-\u9fa5]+$/.test(n) && /^#([\w\-.\u4e00-\u9fa5]+)$/.test("#" + n);
  check("块名生成：x-steps 描述带「/」（步骤条 / 审批进度。）自动配出合法块名「步骤条数据」，运行时 src 正则能匹配", (() => {
    def.数据块 = {}; const n = 生成({}, { 描述: "步骤条 / 审批进度。" }); return n === "步骤条数据" && 是合法(n);
  })(), "");
  check("块名生成：描述里的「：」「（）」「/」都出合法块名，x-table / x-tabs / x-desc 不回归（x-table 仍叫「数据表格」）", (() => {
    return ["步骤条 / 审批进度。", "表格：列和行（两列）。", "进度 / 时间线。", "数据表格：列和行都放在数据块里。", "选项卡：点一项跳到对应页面。", "描述列表：左边标签、右边值，常用在详情页。"]
      .every((d) => { def.数据块 = {}; return 是合法(生成({}, { 描述: d })); }) && (def.数据块 = {}, 生成({}, { 描述: "数据表格：列和行都放在数据块里。" })) === "数据表格";
  })(), "");
  check("块名生成：重名仍在基名后拼 2、3；备注（data-note）带符号也出合法块名", (() => {
    def.数据块 = { 步骤条数据: { 值: [] } };
    const n2 = 生成({}, { 描述: "步骤条 / 审批进度。" });
    def.数据块[n2] = { 值: [] };
    const n3 = 生成({}, { 描述: "步骤条 / 审批进度。" });
    def.数据块 = {};
    return n2 === "步骤条数据2" && n3 === "步骤条数据3" && 是合法(生成({ 备注: "步骤条 / 审批" }, { 描述: "" }));
  })(), "");
  check("块名生成：规范块名 / 块名合法 和手动「＋ 新建数据块」对话框的校验同一把尺子", 合法("步骤条数据") && !合法("步骤条 / 审批") && !合法("") && 规范(" 销售数据 ") === "销售数据", "");
}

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
const previewText = async (page) => page.evaluate(() => { const fr = document.getElementById("preview"); return fr && fr.contentDocument ? fr.contentDocument.body.textContent : ""; });
async function waitPreview(page, fn, timeout) {
  await page.waitForFunction(fn, null, { timeout: timeout || 8000 }).catch(() => {});
  await sleep(350);
}
const previewAttrs = (page, sel) => page.evaluate((sel) => { const d = document.getElementById("preview").contentDocument.querySelector(sel); if (!d) return null; const o = {}; Array.from(d.attributes).forEach((a) => { o[a.name] = a.value; }); return o; }, sel);

/* 等预览里的条件成立（等不到也不报错，后面的检查自己会说明）；arg 传给条件函数 */
const 等预览 = (page, fn, arg) => page.waitForFunction(fn, arg, { timeout: 8000 }).catch(() => {}).then(() => sleep(350));
/* 从左边内容库拖一张卡片到预览里的某个元素上：先在卡片上 dragstart，再在预览文档里 dragenter / dragover / drop，最后 dragend。
   返回落点元素高亮时的 class（放进去 = pb-drop-in，放后面 = pb-drop-after） */
async function 拖卡片到(page, cardSel, frameSel) {
  await page.evaluate((sel) => { const c = document.querySelector(sel); if (!c) throw new Error("找不到拖拽源 " + sel); c.scrollIntoView({ block: "center" }); const dt = new DataTransfer(); c.dispatchEvent(new DragEvent("dragstart", { bubbles: true, cancelable: true, dataTransfer: dt })); }, cardSel);
  await sleep(140);
  let fr = null;
  for (let i = 0; i < 30 && !fr; i++) {
    fr = page.frames().find((f) => decodeURIComponent(f.url()).includes("__预览=") && decodeURIComponent(f.url()).includes("示例-首页.html"));
    if (fr) { try { await fr.evaluate(() => 1); } catch (e) { fr = null; } }
    if (!fr) await sleep(150);
  }
  if (!fr) throw new Error("预览画面还没就绪");
  const 事件 = (a) => { const sel = a[0], t = document.querySelector(sel); if (!t) throw new Error("找不到落点 " + sel); const r = t.getBoundingClientRect(); const dt = new DataTransfer(); const o = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }; let 后 = ""; a[1].forEach((n) => { t.dispatchEvent(new DragEvent(n, o)); 后 = t.className; }); return 后; };
  const hl = await fr.evaluate(事件, [frameSel, ["dragenter", "dragover"]]);
  await fr.evaluate(事件, [frameSel, ["drop"]]);
  await page.evaluate((sel) => { const c = document.querySelector(sel); if (c) c.dispatchEvent(new DragEvent("dragend", { bubbles: true, cancelable: true })); }, cardSel).catch(() => {});
  return hl;
}

async function main() {
  fs.rmSync(WORK, { recursive: true, force: true }); copyTree(path.resolve(__dirname, "../assets/template"), WORK);
  /* 模板上自己的 页面改动.js（有人在模板上用过拼页面时才有）不参与：这份测试验的是这一轮拼页面写出来的日志 */
  try { fs.unlinkSync(path.join(WORK, "页面改动.js")); } catch (err) { /* 模板本来就没有 */ }
  /* 给 demo-list 临时加一组规则（编号数字 / id 文字 / show 开关 / tone 对象选项），验参数控件的各类交互；
     页面里放一个 demo-list（HTML 页里它不渲染内容，只看属性怎么写） */
  const 登记表文件 = path.join(WORK, "原型/组件/公共/登记表.js");
  let regText = fs.readFileSync(登记表文件, "utf8"), regPatched = false;
  regText = regText.replace(/("属性规则":\s*\{)(\s*"title":\s*\{[^}]*\})/, (m, a, b) => { regPatched = true; return a + b +
    ',\n      "编号": { "类型": "number", "说明": "卡片编号", "默认": 3, "最小": 1, "最大": 20, "步长": 1 },\n      "id": { "类型": "string", "说明": "编号", "默认": "card-1" },\n' +
    '      "show": { "类型": "boolean", "说明": "是否显示卡片", "默认": true },\n      "tone": { "类型": "enum", "说明": "配色方案", "选项": [ { "值": "a", "中文": "方案甲" }, { "值": "b", "中文": "方案乙" } ], "默认": "a" }'; });
  if (!regPatched) throw new Error("没能把测试参数规则注入 登记表.js");
  fs.writeFileSync(登记表文件, regText, "utf8");
  const 页 = "原型/示例-首页.html";
  const 页文件 = path.join(WORK, 页);
  const demo行 = '  <demo-list data-note="list" title="成员列表" state="empty"></demo-list>';
  const 盘上原 = fs.readFileSync(页文件, "utf8");
  if (!盘上原.includes("  </x-grid>\n")) throw new Error("模板示例首页里找不到 x-grid 的结束标签");
  fs.writeFileSync(页文件, 盘上原.replace("  </x-grid>\n", "  </x-grid>\n" + demo行 + "\n"), "utf8");
  const 原文 = fs.readFileSync(页文件, "utf8");
  const 按钮原标签 = '<button slot="actions" class="btn btn--primary" data-go="示例-详情" data-note="btn-detail">';
  if (!原文.includes(按钮原标签)) throw new Error("模板示例首页里的按钮和这份测试对不上");
  const { proc, url } = await startService(WORK);
  const browser = await chromium.launch({ headless: true });
  try {
    const ctx = await browser.newContext({ viewport: { width: 1760, height: 1000 } });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e).slice(0, 180)));
    await page.goto(url + "/资源/页面拼装台.html?页=" + encodeURIComponent(页), { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => {
      const fr = document.getElementById("preview");
      return fr && fr.contentDocument && fr.contentDocument.querySelector("[data-画布节点]");
    }, null, { timeout: 20000 });
    await sleep(700);

    check("打开 HTML 页：按页面自己的地址渲染真实画面", (await previewText(page)).includes("示例首页") && (await page.inputValue("#pageSelect")) === 页, await page.inputValue("#pageSelect"));
    check("左边两个页签「添加内容 / 页面结构」，默认停在页面结构", (await page.locator("#pageSelect").count()) === 1 && (await page.locator("[data-left-tab]").count()) === 2 &&
      (await page.locator('[data-left-tab="outline"]').getAttribute("class")).includes("active") && (await page.locator('[data-left-panel="outline"]').isVisible()) && !(await page.locator('[data-left-panel="insert"]').isVisible()) &&
      (await page.locator("#outline .outline-row").count()) >= 16, String(await page.locator("#outline .outline-row").count()));
    await page.click('[data-left-tab="insert"]'); await sleep(150);
    check("组件库与常用内容渲染：项目组件（套件按目录顺序）+ 常用内容", (await page.locator("#palette .comp-card").count()) >= 19 && (await page.locator("#basics button").count()) === 12 &&
      (await page.locator("#palette .comp-card").first().getAttribute("data-tag")) === "x-row" && (await page.locator(".comp-card[data-tag='demo-list']").count()) === 1 &&
      (await page.locator("#componentCount").textContent()).includes("个可用") && (await page.locator("#addHint").textContent()).includes("点一下则会加到页面主内容区的最后"),
      (await page.locator("#palette .comp-card").count()) + " / " + (await page.locator("#basics button").count()) + " / " + (await page.locator("#addHint").textContent()));
    await page.fill("#librarySearch", "x-card"); await sleep(150);
    const 搜后可见 = await page.locator("#palette .comp-card:visible").count(), 搜后常用 = await page.locator("#basics button:visible").count();
    await page.fill("#librarySearch", ""); await sleep(100);
    check("搜索内容或组件：只留名字对得上的", 搜后可见 === 1 && 搜后常用 === 0, 搜后可见 + " / " + 搜后常用);
    /* 2.4：搜索是模糊匹配（资源/工作台公共.js 的 模糊匹配）——拼音首字母、多个词都要对上 */
    const 可见组件 = () => page.locator("#palette .comp-card:visible").evaluateAll((els) => els.map((e) => e.getAttribute("data-tag")));
    await page.fill("#librarySearch", "sjbg"); await sleep(150);
    const 拼音搜 = await 可见组件();
    await page.fill("#librarySearch", "bd"); await sleep(150);
    const 首字母搜 = await 可见组件();
    await page.fill("#librarySearch", "卡片 card"); await sleep(150);
    const 两词搜 = await 可见组件();
    await page.fill("#librarySearch", "成员列表"); await sleep(150);
    const 搜不到 = await 可见组件();
    const 搜不到提示 = await page.locator("#palette .wb-empty--search").textContent().catch(() => "");
    await page.fill("#librarySearch", ""); await sleep(100);
    check("模糊搜索：拼音首字母能搜到（sjbg → 数据表格 x-table；bd → 表单 x-form / 表单字段 x-field）", 拼音搜.join() === "x-table" && 首字母搜.slice(0, 2).sort().join() === "x-field,x-form", 拼音搜.join() + " / " + 首字母搜.join());
    check("模糊搜索：空格隔开的几个词都要对上（卡片 card → 只剩 x-card）", 两词搜.join() === "x-card", 两词搜.join());
    check("模糊搜索：没有对得上的就提示换个说法", 搜不到.length === 0 && 搜不到提示.includes("换个说法"), 搜不到.join() + " / " + 搜不到提示);
    await page.click('[data-left-tab="outline"]'); await sleep(100);
    check("状态浮层列出来（中文标题），状态元素在结构里带标记", (await page.locator("#sceneBar .scene-chip").allTextContents()).some((t) => t.includes("完成态")) && (await page.locator("#outline .outline-row__tag", { hasText: "状态 done" }).count()) === 1);
    await page.locator("#sceneBar .scene-chip", { hasText: "完成态" }).click();
    await sleep(900);
    check("切到状态：画面里多出状态浮层", (await previewText(page)).includes("提交完成"), (await previewText(page)).slice(0, 80));
    await page.locator("#sceneBar .scene-chip", { hasText: "底页" }).click();
    await sleep(900);

    /* 画面里点选：预览桥拦下点击，页面不跳转（预览 iframe 每次改完都会重新载入，先等它就绪；地址里的中文是编码过的） */
    const 是预览框 = (f) => decodeURIComponent(f.url()).includes("__预览=");
    const 等预览框 = async (sel) => {
      for (let i = 0; i < 60; i += 1) {
        const f = page.frames().find(是预览框);
        if (f) { try { if (!sel || (await f.locator(sel).count())) return f; } catch (e) { /* 还在加载 */ } }
        await sleep(150);
      }
      return null;
    };
    const 预览框 = await 等预览框('[data-note="btn-detail"]');
    await 预览框.locator('[data-note="btn-detail"]').click();
    await sleep(400);
    check("画面里点一块就选中它（点击被预览桥拦下，页面没有跳走）", (await page.locator("#nodeRaw").textContent()) === "<button>" && 是预览框(预览框) && decodeURIComponent(预览框.url()).includes("示例-首页.html"), await page.locator("#nodePath").textContent() + " / " + 预览框.url());

    /* ① 从页面结构选中按钮里的文字，改文字 */
    const 行 = (what) => page.locator("#outline .outline-row", what).first();
    const 按钮行 = () => page.locator("#outline .outline-row[title^='<button>']").first();
    await 行({ hasText: "查看详情" }).click();
    await sleep(300);
    check("选中文字后右侧出现中文属性面板", await page.locator("#nodePanel").isVisible() && (await page.locator("#nodeKind").textContent()).includes("文字"), await page.locator("#nodeKind").textContent());
    check("四个分类标签齐全（含组件参数）", (await page.locator("#nodePanel [data-tab]").count()) === 4);
    await page.click('[data-tab="style"]'); await sleep(150);
    check("一段文字没有样式 / 属性：页签里说明去选外面那一块", (await page.locator("#tabContent .wb-empty").textContent()).includes("外面那一块"), await page.locator("#tabContent").textContent());
    await page.click('[data-tab="content"]');
    await page.fill("#pText", "零代码改过的文字");
    await waitPreview(page, () => { const fr = document.getElementById("preview"); return fr && fr.contentDocument && fr.contentDocument.body.textContent.includes("零代码改过的文字"); });
    check("改文字后画面立刻更新", (await previewText(page)).includes("零代码改过的文字"));

    /* ② 外观：点选控件，下拉是「中文说明 · 原始值」 */
    await 按钮行().click(); await sleep(250);
    await page.click('[data-tab="style"]');
    await sleep(200);
    const fontSel = page.locator('#styleControls select[data-sk="font-size"]');
    const fontOpts = await fontSel.locator("option").allTextContents();
    check("外观下拉同时写中文说明和原始值（字号只用套件令牌的档位）", fontOpts.some((t) => t.includes("标题") && t.includes("20px")) && !fontOpts.some((t) => t.includes("22px")), fontOpts.join(" | "));
    await 选(fontSel, "20px");
    await sleep(700);
    const fontSize = await page.evaluate(() => { const b = document.getElementById("preview").contentDocument.querySelector('[data-note="btn-detail"]'); return b ? getComputedStyle(b).fontSize : ""; });
    check("点选外观直接改样式（不用写 CSS）", fontSize === "20px", fontSize);

    /* ③ 普通元素属性：按钮的跳转是下拉（中文 + 动作名） */
    await page.click('[data-tab="params"]');
    await page.waitForSelector("#tabContent [data-ctx-card] select", { timeout: 5000, state: "attached" });
    const routeSel = page.locator("#tabContent [data-ctx-card]").first().locator("select");
    const routeOpts = await routeSel.locator("option").allTextContents();
    check("元素属性用下拉选择，清单里的页面名称与页名并列（跳转写目标页名）", routeOpts.some((t) => t.includes("不跳转")) && routeOpts.some((t) => t.includes("示例 · 首页") && t.includes("示例-首页")) && routeOpts.some((t) => t.includes("示例-详情")), routeOpts.join(" | "));
    await 选(routeSel, "示例-首页");
    await sleep(500);
    const routeLine = await page.locator("#tabContent [data-ctx-card]").first().locator(".prop-value").textContent();
    check("选中跳转后写进 data-go（目标页名）并显示文件写法（HTML 属性写法）", routeLine.includes('data-go="示例-首页"'), routeLine);

    /* ④ 套件组件的参数：规则来自 资源/套件/<标签>.json */
    await 行({ hasText: "左边标题和说明" }).click(); await sleep(250);
    check("套件组件认得（参数页签带数量）", (await page.locator("#nodeKind").textContent()) === "组件" && (await page.locator("#paramCount").textContent()) === "2", await page.locator("#nodeKind").textContent() + " / " + await page.locator("#paramCount").textContent());
    await page.click('[data-tab="params"]');
    await page.waitForSelector("#tabContent .prop-card", { timeout: 5000 });
    const 参数卡 = (名) => page.locator("#tabContent .prop-card").filter({ has: page.locator(".prop-card__raw", { hasText: "参数名 · " + 名 }) }).first();
    const valLine0 = await 参数卡("title").locator(".prop-value").textContent();
    check("参数卡片写清文件里的真实写法（title=\"示例首页\"）", valLine0.includes('title="示例首页"'), valLine0);
    await 参数卡("title").locator('[data-ctl="text"]').fill("套件首页"); await sleep(900);
    const valLine1 = await 参数卡("title").locator(".prop-value").textContent();
    check("改参数后画面立刻变化，值行同步显示新写法", (await previewText(page)).includes("套件首页") && valLine1.includes('title="套件首页"'), valLine1);
    await 行({ hasText: "卡片：可选的标题" }).click(); await sleep(250);
    await page.click('[data-tab="params"]'); await sleep(200);
    const 开关 = () => 参数卡("compact").locator('[data-ctl="bool"]');
    await 开关().evaluate((el) => { el.checked = true; el.dispatchEvent(new Event("change", { bubbles: true })); }); await sleep(850);
    const a1 = await previewAttrs(page, '[data-note="member-list"]');
    check("布尔参数用开关：打开后写 compact=\"true\"", a1.compact === "true" && (await 参数卡("compact").locator(".prop-value").textContent()).includes('compact="true"'), JSON.stringify(a1));
    await 开关().evaluate((el) => { el.checked = false; el.dispatchEvent(new Event("change", { bubbles: true })); }); await sleep(850);
    const a2 = await previewAttrs(page, '[data-note="member-list"]');
    check("布尔参数关掉写 compact=\"false\"", a2.compact === "false" && (await 参数卡("compact").locator(".prop-value").textContent()).includes('compact="false"'), JSON.stringify(a2));

    /* ⑥c 高级：样式类名下拉 + 额外属性 + 自定义样式 + 笔记标识 */
    await 按钮行().click(); await sleep(250);
    await page.click('[data-tab="advanced"]'); await sleep(250);
    check("高级里的样式类名是下拉选择", await page.evaluate(() => document.getElementById("pClass").tagName === "SELECT"));
    /* 2.4：页面里所有下拉都走美化下拉；美化下拉自己——选项多时带筛选框（模糊匹配）、弹层里能滚动、页面滚动才关 */
    check("页面里的下拉都走了美化下拉（原生 select 藏在包裹层里，触发钮是它的兄弟）", await page.evaluate(() => {
      const all = Array.from(document.querySelectorAll("select"));
      return all.length >= 6 && all.every((s) => !!s._wb美化 && s.parentNode.classList.contains("wb-select") && s.parentNode.querySelector(".wb-select__btn"));
    }), await page.evaluate(() => Array.from(document.querySelectorAll("select")).filter((s) => !s._wb美化).map((s) => s.id || s.className).join()));
    const 下拉 = await page.evaluate(() => {
      const T = window.工作台;
      const host = document.createElement("div");
      host.id = "ddProbe";
      host.style.cssText = "position:fixed;left:20px;top:20px;width:260px;z-index:9999;background:#fff;padding:8px";
      const s = document.createElement("select");
      ["首页", "成员列表", "登录页", "设置页", "订单详情", "订单列表", "数据看板", "审批流程", "消息中心", "个人资料", "系统设置", "help", "card", "list", "table", "form", "dialog", "tabs", "steps", "pager", "nav", "empty", "banner", "desc", "shell", "grid", "row", "col", "stat"].forEach((n, i) => { const o = document.createElement("option"); o.value = "v" + i; o.textContent = n; s.appendChild(o); });
      host.appendChild(s);
      document.body.appendChild(host);
      T.美化下拉(s);
      const wrap = s.parentNode, btn = wrap.querySelector(".wb-select__btn"), pop = wrap.querySelector(".wb-select__pop");
      btn.click();
      const 开 = { 隐: pop.hidden, 有筛选: !!pop.querySelector(".wb-select__search"), 行: pop.querySelectorAll(".wb-select__opt").length };
      pop.dispatchEvent(new Event("scroll"));                                   /* 弹层自己滚动：不该关 */
      const 滚后没关 = !pop.hidden;
      document.dispatchEvent(new Event("scroll"));                              /* 页面滚动：该关 */
      const 页滚后关 = pop.hidden;
      btn.click();
      const 搜索 = pop.querySelector(".wb-select__search");
      搜索.value = "cy"; 搜索.dispatchEvent(new Event("input", { bubbles: true }));
      const 首字母筛 = Array.from(pop.querySelectorAll(".wb-select__opt")).filter((r) => !r.hidden).map((r) => r.textContent);
      搜索.value = "dingdan liebiao"; 搜索.dispatchEvent(new Event("input", { bubbles: true }));
      const 全不匹配 = !!pop.querySelector(".wb-select__empty");
      搜索.value = ""; 搜索.dispatchEvent(new Event("input", { bubbles: true }));
      搜索.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
      搜索.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
      return { 开, 滚后没关, 页滚后关, 首字母筛, 全不匹配, 值: s.value, 文: s.options[s.selectedIndex].textContent, 关了: pop.hidden, 钮文: btn.textContent, 焦点在钮: document.activeElement === btn };
    });
    check("美化下拉：选项 ≥ 10 个时弹层带筛选框，弹层里滚动不关、页面滚动才关", 下拉.开.隐 === false && 下拉.开.有筛选 && 下拉.开.行 === 29 && 下拉.滚后没关 && 下拉.页滚后关, JSON.stringify(下拉));
    check("美化下拉：筛选框里打拼音首字母只剩对得上的（cy → 成员列表）；对不上提示没有匹配", 下拉.首字母筛.join() === "成员列表" && 下拉.全不匹配, JSON.stringify(下拉));
    check("美化下拉：上下键走到的那一项回车选中，写回原生 select、弹层关闭、焦点回到触发钮", 下拉.文 === "成员列表" && 下拉.值 === "v1" && 下拉.关了 && 下拉.钮文 === "成员列表" && 下拉.焦点在钮, JSON.stringify(下拉));
    const 真滚 = await page.evaluate(() => { const btn = document.querySelector("#ddProbe .wb-select__btn"); btn.click(); return true; });
    const 弹层框 = await page.locator("#ddProbe .wb-select__pop").boundingBox();
    await page.mouse.move(弹层框.x + 60, 弹层框.y + 120);
    await page.mouse.wheel(0, 240);
    await sleep(250);
    const 滚轮 = await page.evaluate(() => { const pop = document.querySelector("#ddProbe .wb-select__pop"); return { 顶: pop.scrollTop, 隐: pop.hidden }; });
    check("美化下拉：鼠标滚轮能在弹层里滚动（滚过以后弹层还开着）", 真滚 && 滚轮.顶 > 0 && 滚轮.隐 === false, JSON.stringify(滚轮));
    await page.keyboard.press("Escape");
    await page.evaluate(() => { const p = document.getElementById("ddProbe"); if (p) p.remove(); });
    const clsOpts = await page.locator("#pClass option").allTextContents();
    check("样式类下拉每项写中文说明 + 原始类名", clsOpts.some((t) => t.includes("不使用样式类")) && clsOpts.some((t) => t.includes("主按钮") && t.includes("btn btn--primary")), clsOpts.slice(0, 4).join(" | "));
    await 选(page.locator("#pClass"), "btn btn--danger"); await sleep(850);
    check("选样式类后画面立刻生效", (await page.evaluate(() => document.getElementById("preview").contentDocument.querySelectorAll('[data-note="btn-detail"].btn--danger').length)) >= 1);
    await page.click("#btnAddExt"); await sleep(200);
    const attrSel = page.locator("#extList .ext-row").last().locator(".ext-key");
    const attrOpts = await attrSel.locator("option").allTextContents();
    check("额外属性用下拉选原始属性名 + 中文注释", attrOpts.some((t) => t.includes("测试标识") && t.includes("data-testid")), attrOpts.slice(0, 5).join(" | "));
    await 选(attrSel, "data-testid"); await sleep(250);
    await page.locator("#extList .ext-row").last().locator(".ext-val-wrap input").fill("save-btn"); await sleep(850);
    check("选好属性名并填值后写进页面", await page.evaluate(() => !!document.getElementById("preview").contentDocument.querySelector('[data-note="btn-detail"][data-testid="save-btn"]')));
    await page.click("#btnAddStyle"); await sleep(200);
    const styleKeySel = page.locator("#styleList .style-row").last().locator(".ext-key");
    const styleKeyOpts = await styleKeySel.locator("option").allTextContents();
    check("自定义样式逐条下拉（样式名带中文说明 + 原始写法）", styleKeyOpts.some((t) => t.includes("外边距") && t.includes("margin")) && styleKeyOpts.some((t) => t.includes("鼠标样式") && t.includes("cursor")), styleKeyOpts.slice(0, 5).join(" | "));
    await 选(styleKeySel, "margin"); await sleep(250);
    await page.locator("#styleList .style-row").last().locator('[data-style-val="text"]').fill("8px 0"); await sleep(900);
    const marginTop = await page.evaluate(() => getComputedStyle(document.getElementById("preview").contentDocument.querySelector('[data-note="btn-detail"]')).marginTop);
    check("填样式值后画面立刻生效（margin: 8px 0）", marginTop === "8px", marginTop);
    await page.click("#btnAddStyle"); await sleep(200);
    await 选(page.locator("#styleList .style-row").last().locator(".ext-key"), "cursor"); await sleep(250);
    const cursorSel = page.locator("#styleList .style-row").last().locator('[data-style-val="select"]');
    check("选了有预设的样式名后值控件变成下拉（中文 + 原始值）", (await cursorSel.locator("option").allTextContents()).some((t) => t.includes("手型") && t.includes("pointer")));
    await 选(cursorSel, "pointer"); await sleep(900);
    const cursorVal = await page.evaluate(() => getComputedStyle(document.getElementById("preview").contentDocument.querySelector('[data-note="btn-detail"]')).cursor);
    check("下拉选样式值后画面立刻生效（鼠标手型）", cursorVal === "pointer", cursorVal);
    await page.click("#btnAutoNote"); await sleep(700);
    const noteId = await page.inputValue("#pNote");
    check("笔记标识可自动生成（页面内唯一）并写进页面", /^note-/.test(noteId) && await page.evaluate((id) => !!document.getElementById("preview").contentDocument.querySelector('[data-note="' + id + '"]'), noteId), noteId);

    /* 显隐 */
    const 按钮 = '[data-go="示例-首页"][data-testid="save-btn"]';
    const 按钮状态 = () => page.evaluate((sel) => { const b = document.getElementById("preview").contentDocument.querySelector(sel); return b ? { hidden: b.hasAttribute("hidden"), display: getComputedStyle(b).display } : null; }, 按钮);
    await page.click("#btnToggleHidden"); await sleep(850);
    const 隐 = await 按钮状态();
    check("显隐：点一下就隐藏这一块（hidden 属性），结构里标出来", 隐 && 隐.hidden && 隐.display === "none" && (await page.locator("#outline .outline-row__tag", { hasText: "隐藏" }).count()) >= 1, JSON.stringify(隐));
    await page.click("#btnToggleHidden"); await sleep(850);
    const 显 = await 按钮状态();
    check("显隐：再点一下恢复显示", 显 && !显.hidden && (await page.locator("#outline .outline-row__tag", { hasText: "隐藏" }).count()) === 0, JSON.stringify(显));

    /* ⑥d 拼装：点一下加内容（没选中 → 加到外壳内容区的最后），自动选中新块；新块在画面里也能点选 */
    const 计数 = (sel) => page.evaluate((sel) => document.getElementById("preview").contentDocument.querySelectorAll(sel).length, sel);
    await page.locator("#breadcrumb .crumb--root").click(); await sleep(200);
    await page.click('[data-left-tab="insert"]'); await sleep(150);
    const h1Before = await 计数("h1");
    await page.locator("#basics button", { hasText: "大标题" }).click();
    await 等预览(page, (n) => { const fr = document.getElementById("preview"); return fr && fr.contentDocument && fr.contentDocument.querySelectorAll("h1").length === n + 1; }, h1Before);
    const 新h1信息 = () => page.evaluate(() => { const h = Array.from(document.getElementById("preview").contentDocument.querySelectorAll("h1")).filter((x) => x.textContent.trim() === "大标题")[0]; return h ? { 在外壳: !!h.closest("x-shell"), 最后: h.parentElement.lastElementChild === h, 路径: h.getAttribute("data-画布节点") || "", 前: h.previousElementSibling && h.previousElementSibling.tagName, 后: h.nextElementSibling && h.nextElementSibling.tagName } : null; });
    const 新h1a = await 新h1信息();
    check("点一下就往页面上加内容（没选中时加到外壳内容区的最后），并自动选中新块", (await 计数("h1")) === h1Before + 1 && (await page.locator("#nodeRaw").textContent()) === "<h1>" && (await page.inputValue("#pText")) === "大标题" &&
      !!新h1a && 新h1a.在外壳 && 新h1a.最后, h1Before + " → " + (await 计数("h1")) + " " + JSON.stringify(新h1a));
    const 新h1b = await 新h1信息();
    check("新加的块在画面里也能点选（预览给它带上了节点路径）", !!新h1b && 新h1b.路径 !== "", JSON.stringify(新h1b));
    /* 选中容器再点一下 → 放进它里面；选中按钮再点一下 → 放它后面（同一插槽） */
    const 选结构行 = async (前缀, nth) => { await page.click('[data-left-tab="outline"]'); await page.locator("#outline .outline-row[title^='" + 前缀 + "']").nth(nth || 0).click(); await sleep(250); };
    await 选结构行("组件 x-grid"); await page.click('[data-left-tab="insert"]'); await sleep(150);
    check("选中容器时提示「点一下会放进它里面」", (await page.locator("#addHint").textContent()).includes("放进它里面"), await page.locator("#addHint").textContent());
    await page.locator("#basics button", { hasText: "分隔线" }).click();
    await 等预览(page, () => document.getElementById("preview").contentDocument.querySelectorAll("x-grid > hr").length === 1);
    const hr进 = await 计数("x-grid > hr");
    await page.locator("#btnUndo").click(); await sleep(200);
    await 等预览(page, () => !document.getElementById("preview").contentDocument.querySelector("x-grid > hr"));
    check("选中容器再点一下：放进了它里面；撤销后没了", hr进 === 1 && (await 计数("x-grid > hr")) === 0 && (await page.locator("#saveState").textContent()).includes("未保存"), "放进 " + hr进 + "，撤销后 " + (await 计数("x-grid > hr")));
    await 选结构行("<button>"); await page.click('[data-left-tab="insert"]'); await sleep(150);
    check("选中按钮时提示「点一下会加在它后面」", (await page.locator("#addHint").textContent()).includes("加在它后面"), await page.locator("#addHint").textContent());
    await page.locator("#basics button", { hasText: "链接" }).click();
    await 等预览(page, () => { const b = document.getElementById("preview").contentDocument.querySelector('[data-go="示例-首页"][data-testid="save-btn"]'); return b && b.nextElementSibling && b.nextElementSibling.tagName === "A"; });
    const 链接处 = await page.evaluate(() => { const b = document.getElementById("preview").contentDocument.querySelector('[data-go="示例-首页"][data-testid="save-btn"]'); const a = b && b.nextElementSibling; return a ? { 标签: a.tagName, 槽: a.getAttribute("slot"), 链接: a.getAttribute("href"), 字: a.textContent } : null; });
    check("选中按钮再点一下：加在它后面，进了同一个插槽（slot=\"actions\"）", !!链接处 && 链接处.标签 === "A" && 链接处.槽 === "actions" && 链接处.链接 === "#" && 链接处.字 === "链接文字", JSON.stringify(链接处));
    await page.locator("#btnUndo").click(); await sleep(200);
    await 等预览(page, () => { const b = document.getElementById("preview").contentDocument.querySelector('[data-go="示例-首页"][data-testid="save-btn"]'); return b && (!b.nextElementSibling || b.nextElementSibling.tagName !== "A"); });

    /* ⑥e 组件参数的各类控件（demo-list 上注入的规则）：选项按钮、恢复默认、滑块 + 数字输入、开关、对象型选项 */
    await 选结构行("组件 demo-list"); await page.click('[data-tab="params"]');
    await page.waitForSelector("#tabContent .prop-pill", { timeout: 5000 });
    const pillTexts = await page.locator("#tabContent .prop-pill").allTextContents();
    check("组件参数是交互控件（选项按钮），中文 + 原始值都写出来", pillTexts.some((t) => t.includes("空状态") && t.includes("empty")) && pillTexts.some((t) => t.includes("正常内容") && t.includes("ok")), pillTexts.join(" | "));
    const 状态行0 = await 参数卡("state").locator(".prop-value").textContent();
    check("参数卡片写清文件里的真实写法（当前是文件里的 empty）", 状态行0.includes('state="empty"'), 状态行0);
    await 参数卡("state").locator('.prop-pill[data-opt="ok"]').click();
    await 等预览(page, () => (document.getElementById("preview").contentDocument.querySelector('[data-note="list"]') || {}).getAttribute("state") === "ok");
    const 状态行1 = await 参数卡("state").locator(".prop-value").textContent();
    check("点选项后预览里的值同步变化（empty → ok），值行同步显示新写法", ((await previewAttrs(page, '[data-note="list"]')) || {}).state === "ok" && 状态行1.includes('state="ok"'), 状态行1);
    const resetHiddenOnDefault = await 参数卡("state").locator("[data-reset]").isHidden();
    check("参数等于默认值时「恢复默认」自动收起", resetHiddenOnDefault);
    await 参数卡("state").locator('.prop-pill[data-opt="empty"]').click();
    await 等预览(page, () => (document.getElementById("preview").contentDocument.querySelector('[data-note="list"]') || {}).getAttribute("state") === "empty");
    const resetVisible = await 参数卡("state").locator("[data-reset]").isVisible();
    check("改成非默认值后出现「恢复默认」，预览同步", resetVisible && ((await previewAttrs(page, '[data-note="list"]')) || {}).state === "empty");
    check("数字参数「编号」生成滑块 + 数字输入", (await 参数卡("编号").locator('input[type="range"]').count()) === 1 && (await 参数卡("编号").locator(".prop-card__title").textContent()).includes("编号"));
    await 参数卡("编号").locator('input[type="number"]').fill("7");
    await 参数卡("id").locator('input[type="text"]').fill("card-9"); /* 紧接着改下一个参数：不能因失焦重建面板丢掉输入 */
    await 等预览(page, () => { const d = document.getElementById("preview").contentDocument.querySelector('[data-note="list"]'); return d && d.getAttribute("编号") === "7" && d.getAttribute("id") === "card-9"; });
    const pa = await previewAttrs(page, '[data-note="list"]');
    check("改数字参数立刻写进页面，紧接着改文字参数不丢焦点", !!pa && pa["编号"] === "7" && pa["id"] === "card-9" && (await page.evaluate(() => document.activeElement && document.activeElement.getAttribute("data-ctl") === "text")), JSON.stringify(pa && { n: pa["编号"], id: pa["id"] }));
    check("英文参数 id 的中文名显示为「编号」", (await 参数卡("id").locator(".prop-card__title").textContent()).includes("编号"));
    const tonePills = await 参数卡("tone").locator(".prop-pill").allTextContents();
    check("对象型选项显示中文标注 + 原始值", tonePills.some((t) => t.includes("方案甲") && t.includes("a")) && tonePills.some((t) => t.includes("方案乙") && t.includes("b")), tonePills.join(" | "));
    await 参数卡("tone").locator(".prop-pill", { hasText: "方案乙" }).click();
    await 等预览(page, () => (document.getElementById("preview").contentDocument.querySelector('[data-note="list"]') || {}).getAttribute("tone") === "b");
    check("点对象选项后写入原始值 b", ((await previewAttrs(page, '[data-note="list"]')) || {}).tone === "b");
    await 参数卡("show").locator('input[type="checkbox"]').evaluate((el) => { el.checked = false; el.dispatchEvent(new Event("change", { bubbles: true })); });
    await 等预览(page, () => (document.getElementById("preview").contentDocument.querySelector('[data-note="list"]') || {}).getAttribute("show") === "false");
    check("布尔参数用开关，关闭后写入 false", ((await previewAttrs(page, '[data-note="list"]')) || {}).show === "false");
    /* ⑥e' 高级：样式和属性的区别、组件的额外参数下拉（枚举参数的值控件变下拉、带默认值） */
    await page.click('[data-tab="advanced"]'); await sleep(250);
    const 高级说明 = await page.locator("#tabContent .callout").textContent();
    check("高级里说明样式和属性的区别", 高级说明.includes("样式") && 高级说明.includes("属性") && 高级说明.includes("长什么样"), 高级说明.slice(0, 120));
    await page.click("#btnAddExt"); await sleep(200);
    const pKeySel = page.locator("#extList .ext-row").last().locator(".ext-key");
    const pKeyOpts = await pKeySel.locator("option").allTextContents();
    check("组件额外参数下拉写中文 + 原始参数名", pKeyOpts.some((t) => t.includes("显示状态") && t.includes("state")) && pKeyOpts.some((t) => t.includes("标题") && t.includes("title")), pKeyOpts.slice(0, 6).join(" | "));
    await 选(pKeySel, "state");
    await 等预览(page, () => (document.getElementById("preview").contentDocument.querySelector('[data-note="list"]') || {}).getAttribute("state") === "ok");
    const extraValSel = page.locator("#extList .ext-row").last().locator(".ext-val-wrap select");
    check("选到枚举参数后值控件自动变成下拉，并带上默认值", (await extraValSel.count()) === 1 && (await extraValSel.inputValue()) === "ok" && ((await previewAttrs(page, '[data-note="list"]')) || {}).state === "ok");
    await 选(extraValSel, "empty");
    await 等预览(page, () => (document.getElementById("preview").contentDocument.querySelector('[data-note="list"]') || {}).getAttribute("state") === "empty");
    check("改额外参数下拉的值后预览同步", ((await previewAttrs(page, '[data-note="list"]')) || {}).state === "empty");

    /* ⑥f 从内容库拖进画面：容器上放进去 / 按钮后放后面；拖完仍停留在「添加内容」 */
    await page.click('[data-left-tab="insert"]'); await sleep(150);
    const 列表按钮Before = await 计数('[data-note="list"] button');
    const hlIn = await 拖卡片到(page, "#basics .basic-card:nth-child(4)", '[data-note="list"]');
    check("拖到容器上时画面高亮「放进去」", String(hlIn).includes("pb-drop-in"), hlIn);
    await 等预览(page, (n) => document.getElementById("preview").contentDocument.querySelectorAll('[data-note="list"] button').length === n + 1, 列表按钮Before);
    const 拖入明细 = { 块: await page.locator("#nodeRaw").textContent(), 字: await page.inputValue("#pText"), 页签: await page.locator('[data-left-panel="insert"]').isVisible(), 数: (await 计数('[data-note="list"] button')) - 列表按钮Before, 属性: await previewAttrs(page, '[data-note="list"] button:last-child'), 列表: await page.evaluate(() => { const d = document.getElementById("preview").contentDocument.querySelector('[data-note="list"]'); return d ? d.outerHTML.slice(0, 300) : null; }) };
    check("从组件库把「按钮」拖进内容列表：自动放进容器（它的 actions 插槽）并选中，无需切换左侧页签",
      String(拖入明细.块).includes("<button>") && 拖入明细.字 === "按钮" && 拖入明细.页签 && 拖入明细.数 === 1 && 拖入明细.属性 && 拖入明细.属性.slot === "actions",
      JSON.stringify(拖入明细));
    const listsBefore = await 计数("demo-list");
    const hlAfter = await 拖卡片到(page, ".comp-card[data-tag='demo-list']", '[data-go="示例-首页"][data-testid="save-btn"]');
    check("拖到按钮等非容器上时高亮「放后面」", String(hlAfter).includes("pb-drop-after"), hlAfter);
    await 等预览(page, (n) => document.getElementById("preview").contentDocument.querySelectorAll("demo-list").length === n + 1, listsBefore);
    check("松手后插在它后面（同一插槽），新块带着组件默认值", (await page.locator("#nodeRaw").textContent()).includes("组件 demo-list") && (await 计数("demo-list")) === listsBefore + 1 &&
      await page.evaluate(() => { const b = document.getElementById("preview").contentDocument.querySelector('[data-go="示例-首页"][data-testid="save-btn"]'); const d = b && b.nextElementSibling; return !!d && d.tagName === "DEMO-LIST" && d.getAttribute("slot") === "actions" && d.getAttribute("title") === "成员列表" && d.getAttribute("state") === "ok" && d.getAttribute("编号") === "3" && !d.hasAttribute("show"); }));

    /* ⑥g 上移 / 下移、复制、删除、键盘删除 + 撤销 / 重做 */
    await 选结构行("组件 x-stat", 1);
    const 顺序 = () => page.evaluate(() => Array.from(document.getElementById("preview").contentDocument.querySelectorAll("x-grid > x-stat")).map((s) => s.getAttribute("label")).join(","));
    const 顺序0 = await 顺序();
    check("上移 / 下移按钮：中间那块两个都能点", (await page.locator("#btnMoveUp").isEnabled()) && (await page.locator("#btnMoveDown").isEnabled()));
    await page.click("#btnMoveUp");
    await 等预览(page, () => Array.from(document.getElementById("preview").contentDocument.querySelectorAll("x-grid > x-stat")).map((s) => s.getAttribute("label")).indexOf("成员总数") === 1);
    const 顺序1 = await 顺序();
    await page.click("#btnMoveDown");
    await 等预览(page, (a) => Array.from(document.getElementById("preview").contentDocument.querySelectorAll("x-grid > x-stat")).map((s) => s.getAttribute("label")).join(",") === a, 顺序0);
    check("点「上移」「下移」调整同一层里的顺序，选中的还是那一块", 顺序1 !== 顺序0 && 顺序1.indexOf("成员总数") === 0 && (await 顺序()) === 顺序0 && (await page.locator("#nodeRaw").textContent()) === "组件 x-stat", 顺序0 + " → " + 顺序1);
    await 选结构行("组件 x-card");
    const 卡Before = await 计数("x-card");
    await page.click("#btnDup");
    await 等预览(page, (n) => document.getElementById("preview").contentDocument.querySelectorAll("x-card").length === n + 1, 卡Before);
    check("复制：在后面放一份，笔记标识不重复（副本不带 data-note），选中的是副本", (await 计数("x-card")) === 卡Before + 1 && (await 计数('[data-note="member-list"]')) === 1 && (await page.locator("#nodeRaw").textContent()) === "组件 x-card", await page.locator("#nodeRaw").textContent());
    await page.click("#btnDelete");
    await 等预览(page, (n) => document.getElementById("preview").contentDocument.querySelectorAll("x-card").length === n, 卡Before);
    check("删除按钮：删掉选中的块，选中挪到原来位置的那一块", (await 计数("x-card")) === 卡Before && (await 计数('[data-note="member-list"]')) === 1);
    await 选结构行("<h1>");
    await page.evaluate(() => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); });
    await page.keyboard.press("Delete");
    await 等预览(page, (n) => document.getElementById("preview").contentDocument.querySelectorAll("h1").length === n - 1, h1Before + 1);
    check("键盘 Delete 删掉选中的块", (await 计数("h1")) === h1Before);
    await page.keyboard.press("Control+z"); await sleep(250);
    await 等预览(page, (n) => document.getElementById("preview").contentDocument.querySelectorAll("h1").length === n, h1Before + 1);
    const 撤销后 = await 计数("h1");
    await page.keyboard.press("Control+Shift+z"); await sleep(250);
    await 等预览(page, (n) => document.getElementById("preview").contentDocument.querySelectorAll("h1").length === n - 1, h1Before + 1);
    const 重做后 = await 计数("h1");
    await page.keyboard.press("Control+z"); await sleep(250);
    await 等预览(page, (n) => document.getElementById("preview").contentDocument.querySelectorAll("h1").length === n, h1Before + 1);
    check("Ctrl+Z 撤销删除、Ctrl+Shift+Z 重做，再撤销回来（加的块留着）", 撤销后 === h1Before + 1 && 重做后 === h1Before && (await 计数("h1")) === h1Before + 1, [撤销后, 重做后, await 计数("h1")].join(" → "));

    /* ⑥h 页面结构里拖动排序：只能同一层；高亮「放前面 / 放后面」 */
    const 拖标记 = await page.evaluate(() => {
      const rows = Array.from(document.querySelectorAll("#outline .outline-row"));
      const h1 = rows.find((r) => (r.getAttribute("title") || "").startsWith("<h1>")), grid = rows.find((r) => (r.getAttribute("title") || "").startsWith("组件 x-grid"));
      const dt = new DataTransfer();
      h1.dispatchEvent(new DragEvent("dragstart", { bubbles: true, cancelable: true, dataTransfer: dt }));
      const r = grid.getBoundingClientRect(), o = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + 10, clientY: r.bottom - 2 };
      grid.dispatchEvent(new DragEvent("dragover", o));
      const 标记 = grid.className;
      grid.dispatchEvent(new DragEvent("drop", o));
      h1.dispatchEvent(new DragEvent("dragend", { bubbles: true, cancelable: true }));
      return 标记;
    });
    await sleep(300);
    const 新h1c = await 新h1信息();
    check("结构树里拖动：拖到下半边高亮「放后面」，松手后挪到那一块后面", String(拖标记).includes("drop-after") && !!新h1c && 新h1c.前 === "X-GRID" && 新h1c.后 === "DEMO-LIST", 拖标记 + " " + JSON.stringify(新h1c));
    const 跨层 = await page.evaluate(() => {
      const rows = Array.from(document.querySelectorAll("#outline .outline-row"));
      const card = rows.find((r) => (r.getAttribute("title") || "").startsWith("组件 x-card")), stat = rows.find((r) => (r.getAttribute("title") || "").startsWith("组件 x-stat"));
      const dt = new DataTransfer();
      card.dispatchEvent(new DragEvent("dragstart", { bubbles: true, cancelable: true, dataTransfer: dt }));
      const o = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: 0, clientY: 0 };
      stat.dispatchEvent(new DragEvent("drop", o));
      card.dispatchEvent(new DragEvent("dragend", { bubbles: true, cancelable: true }));
      const t = document.querySelector(".wb-toast span");
      return t ? t.textContent : "";
    });
    await sleep(200);
    check("跨层拖动不挪，只提示怎么放（先选它再用别的办法放进容器）", 跨层.includes("同一层") && await page.evaluate(() => { const c = document.getElementById("preview").contentDocument.querySelector('[data-note="member-list"]'); return !!c && !!c.closest("x-shell") && !!c.previousElementSibling && c.previousElementSibling.tagName === "DEMO-LIST"; }), 跨层);

    /* ⑥i 状态浮层：新增一个（状态名 + 中文标题）、删一个 */
    await page.locator("#breadcrumb .crumb--root").click(); await sleep(200);
    await page.click("#btnAddScene"); await sleep(300);
    await page.locator(".wb-mask:not([hidden]) .wb-dialog input").nth(0).fill("审核中");
    await page.locator(".wb-mask:not([hidden]) .wb-dialog input").nth(1).fill("审核中提示");
    await page.locator('.wb-mask:not([hidden]) .wb-dialog [data-act="ok"]').click(); await sleep(400);
    const 新框 = await 等预览框('[data-state="审核中"]');
    const 新浮层 = 新框 ? await 新框.evaluate(() => { const d = document.querySelector('x-dialog[data-state="审核中"]'); return d ? { 标题: d.getAttribute("title"), 字: d.textContent.slice(0, 80), 父: d.parentElement && d.parentElement.tagName, 在文档: !!d.closest("body") } : null; }) : null;
    check("新增状态：浮层写在页面里（带 data-state、标题），预览切到这个状态", (await page.locator("#sceneBar .scene-chip").allTextContents()).some((t) => t.includes("审核中提示")) &&
      !!新框 && 新框.url().includes("scene=" + encodeURIComponent("审核中")) && !!新浮层 && 新浮层.标题 === "审核中提示" && 新浮层.字.includes("在这里写这个状态要显示的内容。"),
      (await page.locator("#sceneBar .scene-chip").allTextContents()).join(" | ") + " / " + (新框 ? 新框.url() : "没有预览框") + " / " + JSON.stringify(新浮层));
    check("新增状态：自动选中新浮层、焦点在它的文字上；结构里带「状态」标记；右侧状态列表多一行", (await page.inputValue("#pText")) === "在这里写这个状态要显示的内容。" &&
      (await page.locator("#outline .outline-row__tag", { hasText: "状态 审核中" }).count()) === 1, await page.inputValue("#pText"));
    await page.locator("#breadcrumb .crumb--root").click(); await sleep(200);
    check("状态列表里新状态带中文标题和 ?scene= 链接参数，每行有「去看看」「删除」", (await page.locator("#sceneList .scene-row").allTextContents()).some((t) => t.includes("审核中提示") && t.includes("?scene=审核中") && t.includes("删除")), (await page.locator("#sceneList .scene-row").allTextContents()).join(" | "));
    await page.locator("#sceneList .scene-row", { hasText: "完成态" }).locator(".scene-row__del").click(); await sleep(300);
    await page.locator('.wb-mask:not([hidden]) .wb-dialog [data-act="ok"]').click(); await sleep(500);
    await 等预览(page, () => !document.getElementById("preview").contentDocument.querySelector('[data-state="done"]'));
    check("删除状态：确认后浮层从页面里去掉，状态页签和列表里也没了", (await page.locator("#sceneBar .scene-chip").allTextContents()).every((t) => !t.includes("完成态")) &&
      (await page.locator("#outline .outline-row__tag", { hasText: "状态 done" }).count()) === 0 && (await 计数('[data-state="done"]')) === 0, (await page.locator("#sceneBar .scene-chip").allTextContents()).join(" | "));
    await page.locator("#sceneBar .scene-chip", { hasText: "底页" }).click();
    await sleep(1200);

    /* ⑦ 保存：服务端按改动列表打补丁——轻改只换目标片段；加的块按文件缩进写，删的块连行拿掉，挪动的块原文本搬 */
    const [resp] = await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/canvas/save-page"), { timeout: 20000 }),
      page.click("#btnSave"),
    ]);
    const saved = await resp.json();
    let 盘 = fs.readFileSync(页文件, "utf8");
    const 标签表 = (盘.match(/<button slot="actions" class="btn btn--danger"[^>]*>/) || [])[0] || "";
    let 还原 = 盘, 字节核对 = "";
    const 还原处 = (a, b) => { const i = 还原.indexOf(a); if (i === -1) throw new Error("保存后的文件里找不到 " + JSON.stringify(a)); 还原 = 还原.slice(0, i) + b + 还原.slice(i + a.length); };
    try {
      if (!标签表) throw new Error("按钮的开始标签没变");
      还原处(标签表, 按钮原标签);
      还原处("零代码改过的文字", "查看详情");
      还原处('title="套件首页"', 'title="示例首页"');
      还原处(' compact="false"', "");
    } catch (err) { 字节核对 = err.message; }
    /* 轻改撤回以后，逐行比对：少的行只能是被删的状态浮层和改过的那一行 demo-list，多的行只能是新加的块、改过的那两行 */
    const 原文行 = 原文.split("\n"), 盘行 = 还原.split("\n");
    const 丢失 = 原文行.filter((l) => 盘行.indexOf(l) === -1);
    const 多出 = 盘行.filter((l) => 原文行.indexOf(l) === -1);
    const 副本行 = '    <demo-list slot="actions" title="成员列表" 编号="3" id="card-1" tone="a" state="ok"></demo-list>';
    const 多出应 = [
      '<html lang="zh-CN" data-zcode-design data-page-name="示例-首页" data-page-size="1440x900" data-page-states="审核中=审核中提示">',
      "  <h1>大标题</h1>",
      '  <demo-list data-note="list" title="成员列表" state="empty" 编号="7" id="card-9" tone="b" show="false">',
      '    <button slot="actions" class="btn btn--primary">按钮</button>',
      "  </demo-list>",
      副本行,
      '<x-dialog data-state="审核中" id="审核中-dialog" title="审核中提示" width="380">',
      "  <p>在这里写这个状态要显示的内容。</p>",
      '  <div slot="foot">',
      '    <button data-close="审核中-dialog" class="btn btn--primary">知道了</button>',
      "  </div>",
    ];
    const 丢失应 = [
      '<html lang="zh-CN" data-zcode-design data-page-name="示例-首页" data-page-size="1440x900" data-page-states="done=完成态">',
      demo行,
      '<x-dialog data-state="done" id="done-dialog" title="提交完成" width="380">',
      '  <x-col gap="3">',
      "    <p>这是 ?scene=done 状态浮层：同一份页面，按地址参数显示。</p>",
      "    <p>清单里登记 <code>原型/示例-首页.html?scene=done</code>，画布上多一张状态卡，不复制页面文件。</p>",
      "  </x-col>",
      '  <div slot="foot"><button class="btn btn--primary" data-go="示例-首页">返回首页</button></div>',
    ];
    const 排 = (a) => a.slice().sort();
    if (JSON.stringify(排(多出)) !== JSON.stringify(排(多出应)) || JSON.stringify(排(丢失)) !== JSON.stringify(排(丢失应))) fs.writeFileSync(path.join(WORK, "保存后逐行比对.json"), JSON.stringify({ 多出, 多出应, 丢失, 丢失应 }, null, 2), "utf8");
    check("保存落盘：除了改动的那几处，其余每一行和原文件一字不差（注释、缩进、数据块、没动的块都没动）", saved.ok === true && 字节核对 === "" && JSON.stringify(排(多出)) === JSON.stringify(排(多出应)) && JSON.stringify(排(丢失)) === JSON.stringify(排(丢失应)),
      saved.错误 || 字节核对 || ("多出：" + JSON.stringify(多出) + " 少了：" + JSON.stringify(丢失)));
    check("保存：新加的块按文件的缩进写在落点上（h1 在外壳里拖到的那一处、按钮进列表、副本进页头插槽、新浮层在 body 层）",
      /<\/x-grid>\n  <h1>大标题<\/h1>\n  <demo-list data-note="list"[^\n]*\n    <button slot="actions" class="btn btn--primary">按钮<\/button>\n  <\/demo-list>\n/.test(盘) &&
      /<button slot="actions" class="btn btn--danger"[^\n]*\n    <demo-list slot="actions" title="成员列表"[^\n]*state="ok"><\/demo-list>\n  <\/x-page-head>/.test(盘) &&
      /<\/x-shell>\n<x-dialog data-state="审核中" id="审核中-dialog" title="审核中提示" width="380">\n  <p>[^\n]*<\/p>\n  <div slot="foot">\n    <button data-close="审核中-dialog" class="btn btn--primary">知道了<\/button>\n  <\/div>\n<\/x-dialog>\n\n<!-- 状态浮层：地址带 \?scene=done/.test(盘) && !盘.includes("done-dialog"),
      盘.slice(盘.indexOf("</x-grid>"), 盘.indexOf("</x-grid>") + 260) + " … " + 盘.slice(盘.indexOf("</x-shell>"), 盘.indexOf("</x-shell>") + 330));
    check("保存：按钮的开始标签里写进了文字以外的全部改动（hidden 来回一次、不留痕迹）", /class="btn btn--danger"/.test(标签表) && /data-go="示例-首页"/.test(标签表) && 标签表.includes('data-note="' + noteId + '"') && /style="font-size:20px;margin:8px 0;cursor:pointer"/.test(标签表) && /data-testid="save-btn"/.test(标签表) && !/hidden/.test(标签表) && 盘.includes(' compact="false"'), 标签表);
    check("保存：服务端回了改动日志的条数", /记了 \d+ 条改动/.test(saved.日志 || ""), saved.日志);
    const 日志 = 补丁.读日志(fs.readFileSync(path.join(WORK, "页面改动.js"), "utf8"));
    const 条 = (日志 && 日志.改动) || [];
    check("改动日志：每条都有文件 / 元素标识 / 字段 / 原值 / 新值，编号不重复", 条.length >= 9 && new Set(条.map((e) => e.编号)).size === 条.length && 条.every((e) => e.文件 === 页 && e.标识 && e.字段 && typeof e.原值 === "string" && typeof e.新值 === "string" && e.原值 !== e.新值), JSON.stringify(条.map((e) => [e.编号, e.标识, e.字段, e.原值, e.新值])));
    check("改动日志：字段覆盖文字 / 样式 / 属性 / 样式类 / 笔记标识 / 组件参数", ["文本", "样式:font-size", "属性:data-go", "属性:title", "属性:compact", "样式类", "属性:data-testid", "样式:margin", "样式:cursor", "笔记标识"].every((f) => 条.some((e) => e.字段 === f)), JSON.stringify(条.map((e) => e.字段)));
    check("改动日志：字号那条记的是令牌档位（拼页面改完不会被体检警告）", 条.some((e) => e.字段 === "样式:font-size" && e.新值 === "20px"), JSON.stringify(条.filter((e) => e.字段 === "样式:font-size")));
    check("改动日志：按日志核对保存后的文件，每条都生效（verify 的口径）", 条.every((e) => 补丁.核对(盘, e).状态 === "生效"), JSON.stringify(条.filter((e) => 补丁.核对(盘, e).状态 !== "生效").map((e) => [e.字段, e.新值, 补丁.核对(盘, e).状态])));
    const 删除条 = 条.find((e) => e.字段 === "删除");
    check("改动日志：加进来的 4 块各记一条「新增」、删掉的状态浮层记「删除」（按 id 记，核对得了）、状态表记「页面状态表」、列表上的参数按笔记标识记",
      条.filter((e) => e.字段 === "新增").length === 4 && !!删除条 && 删除条.标识 === "id:done-dialog" && 删除条.原值 === "x-dialog" &&
      条.some((e) => e.字段 === "页面状态表" && e.原值 === "done=完成态" && e.新值 === "审核中=审核中提示") &&
      ["属性:编号", "属性:id", "属性:tone", "属性:show"].every((f) => 条.some((e) => e.字段 === f && e.标识 === "data-note:list")) &&
      !条.some((e) => e.字段 === "属性:state") && 条.some((e) => e.字段 === "新增" && e.标识 === "id:审核中-dialog") &&
      条.filter((e) => e.字段 === "新增").every((e) => 补丁.核对(盘, e).状态 === "生效") && 补丁.核对(盘, 删除条).状态 === "生效",
      JSON.stringify(条.filter((e) => ["新增", "删除", "页面状态表"].indexOf(e.字段) >= 0 || e.标识 === "data-note:list").map((e) => [e.编号, e.字段, e.标识, e.原值, e.新值])));
    const 索引文本 = fs.readFileSync(path.join(WORK, "页面索引.js"), "utf8");
    const 生效数 = 条.filter((e) => e.文件 === 页 && e.状态 !== "已放弃").length;
    check("保存后页面索引的「改动」段跟着更新（画布按它给改过的卡打标记，不用等下一次同步）",
      索引文本.includes("\n  改动: {\n") && 索引文本.includes("    \"" + 页 + "\": " + 生效数 + ","),
      索引文本.split("\n").filter((l) => l.includes("改动") || l.includes(页)).join(" | "));
    await sleep(900);
    check("保存后拼页面显示「已与文件同步」、画面与文件一致", (await page.locator("#saveState").textContent()).includes("已与文件同步") && (await page.locator("#previewBadge").textContent()).includes("与文件一致"), await page.locator("#saveState").textContent() + " / " + await page.locator("#previewBadge").textContent());

    /* ⑦b 2.4：组件里的内容也能点、能改——x-table 的内容在数据块里，以前只能选到 <x-table> 整个组件。
       点画面里的某一格 → 选中组件、右侧「内容」里是表格编辑器、焦点落在那一格；改完画面更新；保存只动数据块里的那几行 */
    {
      const 块id = "成员数据", 数据 = 补丁.建模(盘, {}).def.数据块[块id].值, 行数 = 数据.rows.length, 键 = 数据.columns[0].key;
      const 表框 = await 等预览框('[data-note="member-table"] td[data-x-路径]');
      const 格 = 表框.locator('[data-note="member-table"] td[data-x-路径]');
      const 标了 = await 格.evaluateAll((els) => els.map((e) => e.getAttribute("data-x-路径")));
      const 第二格路径 = "rows.0." + 数据.columns[1].key;
      await 格.nth(1).click(); await sleep(450);
      const 选中后 = await page.evaluate(() => {
        const a = document.activeElement;
        return { 焦点: a && a.getAttribute ? a.getAttribute("data-数据路径") : null, 有编辑器: !!document.getElementById("dataEditor"), 提示: document.getElementById("selHint").textContent, 格数: document.querySelectorAll("#dataEditor [data-数据路径]").length, 表头: Array.from(document.querySelectorAll("#dataEditor .data-grid th")).slice(1, -1).map((t) => t.textContent) };
      });
      const 高亮 = await 表框.evaluate(() => { const el = document.querySelector(".画布预览选中"); return el ? { 格: el.getAttribute("data-x-路径"), 标签: el.tagName } : null; });
      check("点表格里的某一格：选中的是 x-table 组件，预览里只框那一格（不是整个组件），每一格都标着数据路径", 标了.length === 行数 * 数据.columns.length && 标了[0] === "rows.0." + 键 &&
        (await page.locator("#nodeRaw").textContent()) === "组件 x-table" && 高亮 && 高亮.标签 === "TD" && 高亮.格 === 第二格路径, JSON.stringify({ 标了: 标了.slice(0, 3), 高亮, raw: await page.locator("#nodeRaw").textContent() }));
      check("右侧「内容」里是表格编辑器（表头 = 各列的标题），焦点落在点的那一格上", 选中后.有编辑器 && 选中后.格数 === 行数 * 数据.columns.length + 数据.columns.length * 4 && 选中后.表头.join() === 数据.columns.map((c) => c.title).join() &&
        选中后.焦点 === 第二格路径 && 选中后.提示.includes("rows.0." + 数据.columns[1].key), JSON.stringify(选中后));
      const 旧值 = String(数据.rows[0][数据.columns[1].key]);
      await page.fill('#dataEditor [data-数据路径="' + 第二格路径 + '"]', "改过的格子");
      await waitPreview(page, () => { const fr = document.getElementById("preview"); return fr && fr.contentDocument && fr.contentDocument.body.textContent.includes("改过的格子"); });
      check("改格子里的文字：画面立刻更新，焦点还在那一格（边打边写不重画面板）", (await previewText(page)).includes("改过的格子") && (await page.evaluate(() => document.activeElement && document.activeElement.getAttribute("data-数据路径"))) === 第二格路径, 旧值);
      /* 外面只包着一层标签的格子（<span class="tag">在职</span>）：输入框里只露文字，改完标签原样包回去 */
      const 状态路径 = "rows.0." + 数据.columns[2].key, 状态原 = String(数据.rows[0][数据.columns[2].key]);
      const 状态框 = await page.evaluate((p) => { const c = document.querySelector('#dataEditor [data-数据路径="' + p + '"]'); return c ? { 值: c.value, 保标签: c.hasAttribute("data-保标签"), 类型: c.tagName } : null; }, 状态路径);
      await page.fill('#dataEditor [data-数据路径="' + 状态路径 + '"]', "已离职");
      await waitPreview(page, () => { const fr = document.getElementById("preview"); return fr && fr.contentDocument && !!fr.contentDocument.querySelector('[data-note="member-table"] .tag:not(.tag--success)'); });
      check("带标签的格子只露文字（在职），改完标签还在：写成 <span class=\"tag tag--success\">已离职</span>", 状态框 && 状态框.值 === "在职" && 状态框.保标签 && 状态框.类型 === "INPUT" &&
        await page.evaluate(() => { const t = document.getElementById("preview").contentDocument.querySelector('[data-note="member-table"] td .tag'); return !!t && t.className === "tag tag--success" && t.textContent === "已离职"; }), JSON.stringify(状态框) + " / " + 状态原);
      await page.click('#dataEditor [data-数据操作="加行"]'); await sleep(450);
      const 新行路径 = "rows." + 行数 + "." + 键;
      const 加行后 = await page.evaluate((p) => ({ 行: document.querySelectorAll("#dataEditor .data-grid tbody tr[data-行]").length, 焦点: document.activeElement && document.activeElement.getAttribute("data-数据路径") === p, 提示: document.getElementById("selHint").textContent }), 新行路径);
      await page.fill('#dataEditor [data-数据路径="' + 新行路径 + '"]', "新加的一行");
      await 等预览(page, (n) => { const fr = document.getElementById("preview"); return fr && fr.contentDocument && fr.contentDocument.querySelectorAll('[data-note="member-table"] tbody tr').length === n; }, 行数 + 1);
      check("「加一行」：编辑器和画面都多一行，焦点落在新行的第一格", 加行后.行 === 行数 + 1 && 加行后.焦点 && (await page.evaluate(() => document.getElementById("preview").contentDocument.querySelectorAll('[data-note="member-table"] tbody tr').length)) === 行数 + 1, JSON.stringify(加行后));
      const [resp数据] = await Promise.all([
        page.waitForResponse((r) => r.url().includes("/api/canvas/save-page"), { timeout: 20000 }).then((r) => r.json()),
        page.click("#btnSave"),
      ]);
      await sleep(600);
      const 盘数据 = fs.readFileSync(页文件, "utf8");
      const 块 = (t) => { const m = t.match(/<script type="application\/json" id="成员数据">([\s\S]*?)<\/script>/); return m ? m[1] : null; };
      const 块后 = 块(盘数据), 值后 = 补丁.建模(盘数据, {}).def.数据块[块id].值;
      const 块外一样 = 盘数据.replace(块(盘数据), "") === 盘.replace(块(盘), "");
      const 块行前 = 块(盘).split("\n"), 块行后 = 块后.split("\n");
      const 块内改动行 = 块行后.filter((l) => 块行前.indexOf(l) === -1);
      /* 动了的行（按「文件里还有没有这一行」比，别的行里一样的写法不算）：第 1 行的「部门」那一格、原来最后一行不带逗号的收尾；
         多出来的是「部门」「状态」两格的新写法和新加的那一行（「状态」那一行别的行里也有同样的写法，所以不算少） */
      check("保存：只动了数据块里的内容，数据块以外一个字节不变；没改的行连写法都一字不差", resp数据.ok === true && 块外一样 && 块行前.filter((l) => 块行后.indexOf(l) === -1).length === 2 && 块内改动行.length === 3 && 块后.includes('"dept": "改过的格子"') && 块后.includes('"state": "<span class=\\"tag tag--success\\">已离职</span>"'),
        (resp数据.错误 || "") + "\n少的：" + JSON.stringify(块行前.filter((l) => 块行后.indexOf(l) === -1)) + "\n多的：" + JSON.stringify(块内改动行));
      check("保存后的数据块读回来和编辑的一致（多了一行、两格是新值），写法还是文件原来的（一行一个列定义，长的一行一项展开）",
        值后.rows.length === 行数 + 1 && 值后.rows[行数][键] === "新加的一行" && 值后.rows[0][数据.columns[1].key] === "改过的格子" && 值后.rows[0][数据.columns[2].key] === "<span class=\"tag tag--success\">已离职</span>" &&
        /^    \{ "title": "成员", "key": "name" \},$/m.test(块后) && /^      "action": "<button/m.test(块后), 块后.slice(0, 200));
      const 日志数据 = 补丁.读日志(fs.readFileSync(path.join(WORK, "页面改动.js"), "utf8"));
      const 数据条 = (日志数据 && 日志数据.改动 || []).filter((e) => e.标识 === "数据块:" + 块id);
      const 格条 = 数据条.find((e) => e.字段 === "数据:" + 第二格路径), 新行条 = 数据条.find((e) => e.字段 === "数据:" + 新行路径);
      check("改动日志：数据块里的改动一格一条（标识「数据块:成员数据」，字段是数据路径），按日志核对保存后的文件每条都生效",
        数据条.length === 3 && !!格条 && 格条.原值 === 旧值.trim() && 格条.新值 === "改过的格子" && !!新行条 && 新行条.原值 === "" && 新行条.新值 === "新加的一行" && 数据条.every((e) => e.文件 === 页 && e.标签 === "x-table" && 补丁.核对(盘数据, e).状态 === "生效"),
        JSON.stringify(数据条.map((e) => [e.字段, e.原值, e.新值, 补丁.核对(盘数据, e).状态])));
      check("改动核对：别处把用户改的格子冲掉了就报「被覆盖」（verify 的口径）", 补丁.核对(盘数据.replace("改过的格子", "agent 重写的"), 格条).状态 === "被覆盖");
      盘 = 盘数据;
    }

    /* ⑧ 文件在别处改过：保存被拒（409），不覆盖别人的改动 */
    fs.writeFileSync(页文件, 盘.replace("</body>", "<!-- 别处改过 -->\n</body>"), "utf8");
    await 行({ hasText: "零代码改过的文字" }).click(); await sleep(250);
    await page.click('[data-tab="content"]');
    await page.fill("#pText", "第二次改的文字");
    await waitPreview(page, () => { const fr = document.getElementById("preview"); return fr && fr.contentDocument && fr.contentDocument.body.textContent.includes("第二次改的文字"); });
    const [resp2] = await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/canvas/save-page"), { timeout: 20000 }),
      page.click("#btnSave"),
    ]);
    const j2 = await resp2.json();
    await sleep(300);
    const 盘2 = fs.readFileSync(页文件, "utf8");
    check("文件在别处改过时保存被拒（409），磁盘上的改动原样保留", resp2.status() === 409 && j2.ok === false && 盘2.includes("别处改过") && !盘2.includes("第二次改的文字"), resp2.status() + " " + JSON.stringify(j2));
    check("拼页面说明原因，并问要不要放弃修改重新载入", (await page.locator("#status").textContent()).includes("别处改过") && (await page.locator(".wb-dialog .wb-dialog__title").allTextContents()).some((t) => t.includes("文件在别处改过了")), await page.locator("#status").textContent());
    await page.locator('.wb-dialog [data-act="cancel"]').first().click().catch(() => {});
    await sleep(200);
    fs.writeFileSync(页文件, 盘, "utf8");

    /* ⑨ 新建 HTML 页（和 CLI new-page 同一份骨架）并登记到流程 */
    await page.click("#btnNewPage");
    await page.waitForFunction(() => !document.getElementById("btnCreate").disabled, null, { timeout: 15000 });
    await page.fill("#newName", "验收新页");
    const [resp3] = await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/canvas/save-page"), { timeout: 20000 }),
      page.click("#btnCreate"),
    ]);
    const created = await resp3.json();
    await waitPreview(page, () => { const fr = document.getElementById("preview"); return fr && fr.contentDocument && fr.contentDocument.body.textContent.includes("把页面内容写在这里"); }, 15000);
    const manifest = fs.readFileSync(path.join(WORK, "页面清单.js"), "utf8");
    const 新页文件 = path.join(WORK, "原型/验收新页.html");
    const 新页文 = fs.existsSync(新页文件) ? fs.readFileSync(新页文件, "utf8") : "";
    check("新建页面：写成 HTML（和 CLI new-page 同一份骨架）并登记到清单", created.ok === true && 新页文 === 骨架.占位页({ 名称: "验收新页", 尺寸: "1440x900" }) && manifest.includes("验收新页"), created.错误 || 新页文.slice(0, 120));
    check("新建页面：登记后的清单还能按数据读出来（不用执行）", JS对象.读取(manifest, "画布清单").ok);
    const 索引文 = fs.readFileSync(path.join(WORK, "页面索引.js"), "utf8");
    check("新建页面：页面索引里多了这一页（名称 / 宽高 / 40 位指纹），别的记录一字不动", /"原型\/验收新页\.html": \{ 名称: "验收新页", 宽: 1440, 高: 900, 指纹: "[0-9a-f]{40}"/.test(索引文) && 索引文.includes('状态: { "done": "完成态" }') && 索引文.split("\n").filter((l) => l.includes('"组件: [')).length === (原文 && fs.readFileSync(path.join(path.resolve(__dirname, "../assets/template"), "页面索引.js"), "utf8").split("\n").filter((l) => l.includes('"组件: [')).length), 索引文.split("\n").filter((l) => l.includes("示例-首页") || l.includes("验收新页")).join(" | "));
    check("新建后直接进入这一页的编辑", (await page.inputValue("#pageSelect")) === "原型/验收新页.html" && (await previewText(page)).includes("把页面内容写在这里"));
    const 没改就存 = await (async () => { const before = fs.readFileSync(新页文件, "utf8"); await page.click("#btnSave"); await sleep(600); return fs.readFileSync(新页文件, "utf8") === before; })();
    check("没有改动时保存不碰文件", 没改就存);

    /* ⑩ 同名页面不覆盖 */
    await page.click("#btnNewPage");
    await page.waitForFunction(() => !document.getElementById("btnCreate").disabled, null, { timeout: 15000 });
    await page.fill("#newName", "验收新页");
    await page.click("#btnCreate");
    await sleep(500);
    const dupErr = await page.locator("#newError").textContent();
    check("同名页面被拒绝（不覆盖）", dupErr.includes("同名"), dupErr);
    await page.click("#btnCancelNew");

    /* ⑪ 2.4：拼清单的页面库——目录里有、还没进 页面索引.js 的页面（AI 新生成、没跑同步）也列出来（标「未登记」），
       搜索是模糊匹配（拼音首字母）。接口是本地服务的 GET /api/canvas/pages（按同步脚本同一套规则现扫 原型/ 和 标注/） */
    {
      const 名字 = "AI新生成的订单页", 文件 = path.join(WORK, "原型", 名字 + ".html");
      fs.writeFileSync(文件, "<!doctype html>\n<html data-page-name=\"" + 名字 + "\">\n<head><meta charset=\"utf-8\"><title>订单中心</title></head>\n<body></body>\n</html>\n", "utf8");
      const 无令牌 = await page.evaluate(async () => (await fetch("/api/canvas/pages")).status);
      const 接口 = await page.evaluate(async () => { const r = await fetch("/api/canvas/pages", { headers: { "x-canvas-token": window.画布本地服务.令牌 } }); return { 状态: r.status, 体: await r.json() }; });
      check("本地服务 GET /api/canvas/pages：令牌不对 403；带令牌按同步规则列出 原型/、标注/ 的页面和名称（data-page-name 优先），组件目录里的不算",
        无令牌 === 403 && 接口.状态 === 200 && 接口.体.ok && 接口.体.页面.some((p) => p.文件 === "原型/" + 名字 + ".html" && p.名称 === 名字) &&
        接口.体.页面.some((p) => p.文件 === "标注/示例-首页-标注.html") && 接口.体.页面.some((p) => p.文件 === "原型/验收新页.html" && p.名称 === "验收新页") && !接口.体.页面.some((p) => p.文件.indexOf("/组件/") >= 0),
        JSON.stringify(接口.体).slice(0, 300));
      const 台 = await ctx.newPage();
      const 台错 = [];
      台.on("pageerror", (e) => 台错.push(String(e).slice(0, 180)));
      await 台.goto(url + "/资源/拼装台.html", { waitUntil: "domcontentloaded" });
      await 台.waitForFunction(() => document.querySelector("#library .lib-item.is-unregistered"), null, { timeout: 15000 }).catch(() => {});
      await sleep(400);
      const 库 = await 台.evaluate((n) => Array.from(document.querySelectorAll("#library .lib-item")).map((t) => ({ 文件: t.dataset.file, 字: t.querySelector("small").textContent, 未登记: t.classList.contains("is-unregistered"), 题: t.title })).filter((x) => x.文件.indexOf(n) >= 0 || x.未登记), 名字);
      check("拼清单的页面库列出了目录里有、索引里没有的页面，并标「未登记」（鼠标停上去说明怎么回事）", 库.length === 1 && 库[0].文件 === "原型/" + 名字 + ".html" && 库[0].未登记 && 库[0].题.includes("没跑过同步"), JSON.stringify(库));
      const 全 = await 台.evaluate(() => document.querySelectorAll("#library .lib-item").length);
      await 台.fill("#pageSearch", "dd"); await sleep(250);
      const 搜 = await 台.evaluate(() => ({ 数: document.querySelectorAll("#library .lib-item").length, 计数: document.getElementById("libraryCount").textContent, 文件: Array.from(document.querySelectorAll("#library .lib-item")).map((t) => t.dataset.file) }));
      check("拼清单的搜索是模糊匹配：打「dd」（订单的拼音首字母）能搜到没登记的新页面", 搜.数 === 1 && 搜.文件[0] === "原型/" + 名字 + ".html" && 搜.计数 === "1" && 全 >= 4, JSON.stringify(搜) + " / " + 全);
      check("拼清单打开、搜索全程无未捕获错误", 台错.length === 0, 台错.slice(0, 3).join("；"));
      await 台.close();
      fs.unlinkSync(文件);
    }

    /* ---------- 选择框不伸出容器：美化下拉的触发钮和弹层都不得超出所在卡片 / 虚线框 / 面板 ----------
       用户反馈「部分组件的选择框存在超出范围问题」。量出来的根因有两处：
       ① 弹层 position:fixed 不会被祖先裁剪，以前只按视口夹位置，长选项把弹层撑到 420px 时
          就从右侧面板左缘横出去压在画布上（372 宽面板伸出 56px，280 宽伸出 148px）；
       ② 数据编辑器的 .data-fields 栅格轨道最小 170px，容器（嵌了几层的虚线 data-nested）比
          170px 还窄时轨道不跟着收，里面的下拉被推出卡片 ~11px。 */
    {
      /* 页内量取（字符串表达式）：面板的可视区间（让开滚动条）+ 每个触发钮和它所在容器的矩形 */
      const 量取 = () => page.evaluate("(function() {" +
        " function rect(e) { var r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; }" +
        " var insp = document.getElementById('inspector'); var ir = insp.getBoundingClientRect();" +
        " var 钮们 = Array.prototype.map.call(document.querySelectorAll('#tabContent .wb-select__btn'), function (btn) {" +
        "  var 容 = btn.closest('.prop-card') || btn.closest('.wb-card');" +
        "  return { 文: btn.textContent.slice(0, 10), 钮: rect(btn), 容: 容 ? rect(容) : null };" +
        " });" +
        " return JSON.stringify({ 可视左: ir.left, 可视右: ir.right - (insp.offsetWidth - insp.clientWidth), 钮们: 钮们 });" +
      "})()").then((s) => JSON.parse(s));
      /* 点开第 序 个下拉量弹层，量完关掉 */
      const 量弹层 = (序) => page.evaluate("(function() {" +
        " var btn = document.querySelectorAll('#tabContent .wb-select__btn')[" + 序 + "]; if (!btn) return 'null';" +
        " var pop = btn.parentNode.querySelector('.wb-select__pop');" +
        " btn.click();" +
        " function rect(e) { var r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; }" +
        " var insp = document.getElementById('inspector'); var ir = insp.getBoundingClientRect();" +
        " var o = { 弹: rect(pop), 钮左: btn.getBoundingClientRect().left, 可视左: ir.left, 可视右: ir.right - (insp.offsetWidth - insp.clientWidth), 视宽: window.innerWidth, 视高: window.innerHeight };" +
        " btn.click();" +
        " return JSON.stringify(o);" +
      "})()").then((s) => (s === "null" ? null : JSON.parse(s)));
      const 钮都合规 = (数据) => 数据.钮们.length > 0 && 数据.钮们.every((b) => b.容 && b.钮.r <= b.容.r + 0.5 && b.钮.l >= b.容.l - 0.5);
      const 弹层合规 = (o) => !!o && o.弹.l >= o.钮左 - 1 && o.弹.l <= o.钮左 + 1 &&   /* 左边和触发钮对齐（≤1px） */
        o.弹.r <= o.可视右 + 0.5 && o.弹.l >= o.可视左 - 0.5 &&                        /* 不伸出面板可视区 */
        o.弹.t >= -0.5 && o.弹.b <= o.视高 + 0.5 && o.弹.r <= o.视宽 + 0.5;            /* 完整落在视口里 */
      /* 上面新建页面的检查把当前页切走了：回示例-首页再量 */
      await 选(page.locator("#pageSelect"), 页);
      await sleep(900);
      const 回归预览 = await 等预览框('[data-note="member-table"] td[data-x-路径]');
      if (!回归预览) throw new Error("回归段：预览画面没就绪");
      await 按钮行().click(); await sleep(250);
      await page.click('[data-tab="params"]'); await sleep(350);
      const 参数372 = await 量取();
      check("选择框不伸出容器：参数页签每个美化下拉的触发钮都在所在卡片里", 钮都合规(参数372), JSON.stringify(参数372).slice(0, 220));
      const 跳转弹层372 = await 量弹层(0);
      check("下拉弹层不伸出面板：跳转下拉的弹层左边和触发钮对齐、完整落在面板可视区和视口里（372 宽）", 弹层合规(跳转弹层372), JSON.stringify(跳转弹层372));
      /* 面板拉窄再量（320 / 280）：面板越窄弹层伸出去越多，是用户截图里的场景 */
      let 窄全过 = true, 窄细节 = "";
      for (const 宽 of [320, 280]) {
        await page.evaluate("document.querySelector('.pb-shell').style.gridTemplateColumns = '264px minmax(0,1fr) " + 宽 + "px'");
        await sleep(250);
        await 按钮行().click(); await sleep(200);
        await page.click('[data-tab="params"]'); await sleep(300);
        const 参数窄 = await 量取();
        const 弹窄 = await 量弹层(0);
        if (!钮都合规(参数窄) || !弹层合规(弹窄)) 窄细节 += " @" + 宽 + " 钮合规=" + 钮都合规(参数窄) + " 弹层=" + JSON.stringify(弹窄);
        if (!钮都合规(参数窄) || !弹层合规(弹窄)) 窄全过 = false;
      }
      /* 内容页签：表格「列设置」里的对齐下拉（格子只有 130px 宽）+ 三层虚线嵌套里的下拉（容器比 170px 还窄，仍在 280 宽下量） */
      await 行({ hasText: "数据表格" }).click(); await sleep(300);
      await page.click('[data-tab="content"]'); await sleep(300);
      await page.evaluate("(function () { var s = document.querySelector('#tabContent .data-cols-box summary'); if (s) s.click(); return true; })()");
      await sleep(250);
      const 列设置窄 = await 量取();
      if (!钮都合规(列设置窄)) { 窄全过 = false; 窄细节 += " 列设置：" + JSON.stringify(列设置窄).slice(0, 160); }
      const 对齐弹层窄 = await 量弹层(0);
      if (!弹层合规(对齐弹层窄)) { 窄全过 = false; 窄细节 += " 对齐弹层：" + JSON.stringify(对齐弹层窄); }
      await page.evaluate("(function() {" +
        " var d = document.createElement('div'); d.id = 'sel回归探针';" +
        " d.innerHTML = '<section class=\"wb-card\"><div class=\"data-fields\"><div class=\"data-nested\"><div class=\"data-fields\"><div class=\"data-nested\"><div class=\"data-fields\"><div class=\"data-nested\"><div class=\"data-fields\"><label class=\"data-field\"><span>状态</span><select id=\"sel回归C\"><option>在职</option><option>离职</option></select></label></div></div></div></div></div></div></div></section>';" +
        " document.getElementById('tabContent').appendChild(d);" +
        " window.工作台.美化下拉(document.getElementById('sel回归C'));" +
        " return true;" +
      "})()");
      await sleep(150);
      const 嵌套钮 = await page.evaluate("(function() {" +
        " var btn = document.getElementById('sel回归C').parentNode.querySelector('.wb-select__btn');" +
        " function rect(e) { var r = e.getBoundingClientRect(); return { l: Math.round(r.left * 10) / 10, r: Math.round(r.right * 10) / 10 }; }" +
        " return JSON.stringify({ 钮: rect(btn), 卡: rect(btn.closest('.wb-card')), 框: rect(btn.closest('.data-nested')) });" +
      "})()").then((s) => JSON.parse(s));
      const 嵌套合规 = 嵌套钮.钮.r <= 嵌套钮.卡.r + 0.5 && 嵌套钮.钮.l >= 嵌套钮.卡.l - 0.5 && 嵌套钮.钮.r <= 嵌套钮.框.r + 0.5 && 嵌套钮.钮.l >= 嵌套钮.框.l - 0.5;
      if (!嵌套合规) { 窄全过 = false; 窄细节 += " 嵌套：" + JSON.stringify(嵌套钮); }
      await page.evaluate("document.querySelector('.pb-shell').style.gridTemplateColumns = ''");
      await page.evaluate("(function () { var d = document.getElementById('sel回归探针'); if (d) d.remove(); return true; })()");
      await sleep(200);
      check("选择框不伸出容器：面板拉窄（320 / 280）后触发钮和弹层不伸出卡片 / 面板，列设置对齐下拉（窄格子）和三层虚线嵌套里的下拉也都在容器里", 窄全过, 窄细节.slice(0, 220));
    }

    /* ---------- 提示条浮层：x-banner 是固定顶部的浮层，不是页内的一块 ----------
       用户反馈「提示条组件不该作为页内一块出现，应该是固定顶部等浮层，宽度也不该是整个页宽」：
       新加的 x-banner 默认落在外壳之外的 body 层（和状态浮层同一层，不塞进外壳内容区）；
       预览里它浮在顶部居中、宽度不满页；点它能选中，选框跟着它浮动的位置走
       （预览桥用 outline 画框、画在元素自己的盒子上，fixed 元素不参与滚动换算，天然一致）；保存后写在外壳后面。 */
    {
      await page.click('[data-left-tab="insert"]'); await sleep(200);
      await page.fill("#librarySearch", "x-banner"); await sleep(200);
      const 卡 = page.locator("#palette .comp-card[data-tag='x-banner']");
      if (!(await 卡.count())) throw new Error("组件库里找不到 x-banner");
      await 卡.first().click();
      await sleep(400);
      /* 结构树里它在外壳后面（body 层），右侧选中的就是它 */
      const 结构 = await page.evaluate(() => {
        const rows = Array.from(document.querySelectorAll("#outline .outline-row"));
        const i = rows.findIndex((r) => (r.getAttribute("title") || "").includes("x-banner"));
        return { 有: i >= 0, 后面还有: i >= 0 && i < rows.length - 1, 选中: rows[i] ? rows[i].classList.contains("sel") : false };
      });
      check("新加提示条：结构树里落在外壳之后的 body 层，自动选中", 结构.有 && 结构.选中, JSON.stringify(结构));
      /* 预览里：宿主标签自己是 fixed 浮层（和 x-dialog 同一个做法），浮在顶部居中、宽度不满页；
         它的父级是 body（不在外壳内容区里），不占页面布局 */
      const 预览 = await 等预览框("x-banner");
      if (!预览) throw new Error("提示条段：预览画面没就绪");
      const 浮层 = await 预览.evaluate(() => {
        const b = document.querySelector("x-banner");
        if (!b) return null;
        const cs = getComputedStyle(b);
        const rc = b.getBoundingClientRect();
        return {
          父: b.parentElement ? b.parentElement.tagName : "",
          在外壳: !!b.closest("x-shell"),
          pos: cs.position, zIndex: cs.zIndex,
          l: Math.round(rc.left * 10) / 10, r: Math.round(rc.right * 10) / 10, t: Math.round(rc.top * 10) / 10, w: Math.round(rc.width * 10) / 10,
          vw: innerWidth, vh: innerHeight,
        };
      });
      check("新加提示条：预览里它是 fixed 浮层（父级是 body、在外壳之外），浮在顶部居中、宽度不满页",
        !!浮层 && 浮层.父 === "BODY" && !浮层.在外壳 && 浮层.pos === "fixed" &&
        Math.abs(浮层.l - (浮层.vw - 浮层.r)) <= 1 && 浮层.t <= 20 && 浮层.w < 浮层.vw - 40,
        JSON.stringify(浮层));
      /* 点它能选中，选框和它浮动的位置一致：预览桥把「画布预览选中」标在宿主上，宿主的盒子就是浮层的盒子 */
      await 预览.locator("x-banner").click();
      await sleep(400);
      const 选中 = await 预览.evaluate(() => {
        const el = document.querySelector(".画布预览选中");
        if (!el) return null;
        const rc = el.getBoundingClientRect();
        return {
          标: el.tagName, 路径: el.getAttribute("data-画布节点") || "",
          l: Math.round(rc.left * 10) / 10, r: Math.round(rc.right * 10) / 10, t: Math.round(rc.top * 10) / 10, w: Math.round(rc.width * 10) / 10,
          vw: innerWidth,
        };
      });
      check("点提示条能选中（右侧面板认得组件 x-banner），选框和它浮动的位置一致（顶部居中那个盒子）",
        (await page.locator("#nodeRaw").textContent()).includes("x-banner") && !!选中 && 选中.标 === "X-BANNER" &&
        选中.t <= 20 && Math.abs(选中.l - (选中.vw - 选中.r)) <= 1 && 选中.w < 选中.vw - 40,
        JSON.stringify([await page.locator("#nodeRaw").textContent(), 选中]));
      /* 保存：新块写在 body 层（外壳之后），不是外壳内容区里 */
      const [respB] = await Promise.all([
        page.waitForResponse((r) => r.url().includes("/api/canvas/save-page"), { timeout: 20000 }),
        page.click("#btnSave"),
      ]);
      const savedB = await respB.json();
      const 盘B = fs.readFileSync(页文件, "utf8");
      const 条 = 盘B.split("\n").filter((l) => l.includes("<x-banner"));
      check("保存：提示条按 body 层缩进写在外壳后面（外壳之外只有这一条），服务端记了改动",
        savedB.ok === true && 条.length === 1 && 条[0] === '<x-banner tone="info" placement="top"></x-banner>' &&
        盘B.indexOf("<x-banner") > 盘B.indexOf("</x-shell>") && 盘B.indexOf("<x-banner") < 盘B.indexOf('<script type="application/json" id="'),
        JSON.stringify([savedB.错误 || savedB.日志, 条]));
    }

    /* ---------- 新建数据块（2.4 补）：需要 src 的组件当场配一份新内容，不用先去页面文件里手写数据块 ----------
       用户反馈「src 只能写已有内容，想加新内容做不到」。这一段切到 ⑨ 新建的「验收新页」（占位页：x-shell >
       x-page-head + x-card，没有数据块），从组件库拖一张数据表格进画面：自动配上一份新数据块、src 指向它；
       「参数」里 src 是下拉（已有块带简介 + ＋ 新建数据块 + 手写 #id）；新建的块保存时整段写进文件
       （资源/页面补丁.js 的 数据块新增），改动日志记「新增」（标识 数据块:名字）；刷新重进编辑器还在。 */
    {
      const 新页文件 = path.join(WORK, "原型/验收新页.html");
      const 占位原文 = fs.readFileSync(新页文件, "utf8");
      /* 预览框要等它真的换到验收新页（并行跑测试时机器很忙，给足时间；等不到把现场状态带出来好排查） */
      const 等新页框 = async (超次) => {
        let fr = null;
        for (let i = 0; i < (超次 || 200) && !fr; i += 1) {
          fr = page.frames().find((f) => decodeURIComponent(f.url()).includes("__预览=") && decodeURIComponent(f.url()).includes("验收新页"));
          if (fr) { try { if (!(await fr.locator('[data-note="content"]').count())) fr = null; } catch (e) { fr = null; } }
          if (!fr) await sleep(200);
        }
        return fr;
      };
      const 现场 = async () => JSON.stringify({
        页: await page.inputValue("#pageSelect").catch(() => ""),
        框: page.frames().map((f) => decodeURIComponent(f.url()).split("?")[0].split("/").pop()).join(","),
        脏: await page.locator("#saveState").textContent().catch(() => ""),
        对话框: await page.locator(".wb-mask:not([hidden])").count(),
      });
      /* 切页时别的段落留下的未保存修改会弹确认：点「放弃修改并继续」（测试页面状态不需要保留） */
      const 过确认 = async () => {
        const ok钮 = page.locator('.wb-mask:not([hidden]) .wb-dialog [data-act="ok"]');
        try { await ok钮.waitFor({ state: "visible", timeout: 2500 }); await ok钮.click(); await sleep(400); return true; }
        catch (e) { return false; }
      };
      await page.fill("#librarySearch", ""); await sleep(150);
      await 选(page.locator("#pageSelect"), "原型/验收新页.html");
      await 过确认();
      if (!(await 等新页框())) { await 过确认(); if (!(await 等新页框(100))) throw new Error("新数据块段：验收新页的预览画面没就绪 " + (await 现场())); }
      await sleep(500);
      /* ① 从组件库拖一张数据表格进画面：自动配上新数据块并选中，「内容」里直接是编辑器、焦点在第一格，体检没有报错 */
      await page.click('[data-left-tab="insert"]'); await sleep(150);
      const 表前 = await 计数("x-table");
      const 拖卡片到新页 = async (cardSel, frameSel) => {
        await page.evaluate((sel) => { const c = document.querySelector(sel); if (!c) throw new Error("找不到拖拽源 " + sel); c.scrollIntoView({ block: "center" }); const dt = new DataTransfer(); c.dispatchEvent(new DragEvent("dragstart", { bubbles: true, cancelable: true, dataTransfer: dt })); }, cardSel);
        await sleep(140);
        let fr = null;
        for (let i = 0; i < 30 && !fr; i++) {
          fr = page.frames().find((f) => decodeURIComponent(f.url()).includes("__预览=") && decodeURIComponent(f.url()).includes("验收新页"));
          if (fr) { try { await fr.evaluate(() => 1); } catch (e) { fr = null; } }
          if (!fr) await sleep(150);
        }
        if (!fr) throw new Error("新数据块段：预览画面还没就绪");
        const 事件 = (a) => { const sel = a[0], t = document.querySelector(sel); if (!t) throw new Error("找不到落点 " + sel); const r = t.getBoundingClientRect(); const dt = new DataTransfer(); const o = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }; let 后 = ""; a[1].forEach((n) => { t.dispatchEvent(new DragEvent(n, o)); 后 = t.className; }); return 后; };
        await fr.evaluate(事件, [frameSel, ["dragenter", "dragover"]]);
        await fr.evaluate(事件, [frameSel, ["drop"]]);
        await page.evaluate((sel) => { const c = document.querySelector(sel); if (c) c.dispatchEvent(new DragEvent("dragend", { bubbles: true, cancelable: true })); }, cardSel).catch(() => {});
      };
      await 拖卡片到新页(".comp-card[data-tag='x-table']", '[data-note="content"]');
      await 等预览(page, (n) => { const fr = document.getElementById("preview"); return fr && fr.contentDocument && fr.contentDocument.querySelectorAll("x-table").length === n + 1; }, 表前);
      const 拖后 = await page.evaluate(() => {
        const fr = document.getElementById("preview"), 表 = fr && fr.contentDocument ? fr.contentDocument.querySelector("x-table") : null;
        return {
          raw: document.getElementById("nodeRaw").textContent,
          有编辑器: !!document.getElementById("dataEditor"),
          焦点: document.activeElement && document.activeElement.getAttribute ? document.activeElement.getAttribute("data-数据路径") : null,
          src: 表 ? 表.getAttribute("src") : "",
          报错: Array.prototype.map.call(document.querySelectorAll("#lint .err"), (e) => e.textContent).join("；"),
        };
      });
      check("拖进数据表格：自动配上新数据块「数据表格」并选中它，src 指向它，「内容」直接是编辑器、焦点在第一格，体检没有报错",
        拖后.raw === "组件 x-table" && 拖后.有编辑器 && 拖后.焦点 === "rows.0.name" && 拖后.src === "#数据表格" && 拖后.报错 === "", JSON.stringify(拖后));
      /* ② 「参数」里 src 是下拉：本页已有的块（带简介）＋「＋ 新建数据块」＋ 手写 */
      await page.click('[data-tab="params"]'); await sleep(250);
      await page.waitForSelector("[data-src-card] select", { timeout: 5000, state: "attached" });   /* 原生 select 被美化下拉藏起来了，等到挂载就行 */
      const src选项 = await page.locator("[data-src-card] select option").allTextContents();
      check("「参数」的 src 是下拉：列出本页已有的块（带简介「表格 1 行」），还有「＋ 新建数据块」和手写",
        (await page.locator("[data-src-card] select").inputValue()) === "#数据表格" && src选项.some((t) => t.includes("数据表格") && t.includes("表格 1 行")) &&
        src选项.some((t) => t.includes("＋ 新建数据块")) && src选项.some((t) => t.includes("手写")), src选项.join(" | "));
      /* ③ 选「＋ 新建数据块」→ 对话框起名 → 自动切到「内容」、焦点落在第一格 */
      await 选(page.locator("[data-src-card] select"), "__新__"); await sleep(400);
      await page.locator(".wb-mask:not([hidden]) .wb-dialog input").fill("销售数据");
      await page.locator('.wb-mask:not([hidden]) .wb-dialog [data-act="ok"]').click(); await sleep(500);
      const 建后 = await page.evaluate(() => {
        const b = document.querySelector("[data-tab].active");
        return {
          tab: b ? b.getAttribute("data-tab") : "",
          有编辑器: !!document.getElementById("dataEditor"),
          标题: (document.querySelector("#dataEditor .raw") || {}).textContent || "",
          焦点: document.activeElement && document.activeElement.getAttribute ? document.activeElement.getAttribute("data-数据路径") : null,
        };
      });
      check("选「＋ 新建数据块」起名创建：自动切到「内容」，新块 #销售数据 出现编辑器、焦点在第一格", 建后.tab === "content" && 建后.有编辑器 && 建后.标题.includes("销售数据") && 建后.焦点 === "rows.0.name", JSON.stringify(建后));
      /* ④ 改一格、加一行（编辑器和画面同步） */
      await page.fill('#dataEditor [data-数据路径="rows.0.name"]', "首单客户");
      await waitPreview(page, () => { const fr = document.getElementById("preview"); return fr && fr.contentDocument && fr.contentDocument.body.textContent.includes("首单客户"); });
      await page.click('#dataEditor [data-数据操作="加行"]'); await sleep(450);
      await page.fill('#dataEditor [data-数据路径="rows.1.name"]', "第二家客户");
      await 等预览(page, (n) => { const fr = document.getElementById("preview"); return fr && fr.contentDocument && fr.contentDocument.querySelectorAll("x-table tbody tr").length === n; }, 2);
      /* ⑤ src 换一个块：先手写（文本框带着现在的值，写另一个已有块的 id），再切回下拉选 */
      await page.click('[data-tab="params"]'); await sleep(200);
      await 选(page.locator("[data-src-card] select"), "__写__"); await sleep(300);
      const 手写框 = page.locator('[data-src-card] [data-ctl="src-text"]');
      check("src 支持手写：切到手写出现文本框，带着现在写着的值", (await 手写框.count()) === 1 && (await 手写框.inputValue()) === "#销售数据", await 手写框.inputValue());
      await 手写框.fill("#数据表格"); await sleep(400);
      await page.click('[data-tab="content"]'); await sleep(250);
      const 手写后 = await page.evaluate(() => ({ 标题: (document.querySelector("#dataEditor .raw") || {}).textContent || "", 行数: document.querySelectorAll("#dataEditor .data-grid tbody tr").length }));
      check("手写 #id 指到另一个已有块：「内容」里换成那个块的编辑器（起步内容 1 行）", 手写后.标题.includes("#数据表格") && 手写后.行数 === 1, JSON.stringify(手写后));
      await page.click('[data-tab="params"]'); await sleep(200);
      await 选(page.locator("[data-src-card] select"), "#销售数据"); await sleep(400);
      /* ⑥ 保存：两个数据块整段写进文件，数据块以外一个字节不变；体检（html-rules 的 kit 规则）不报「src 指向的数据块不存在」 */
      const [resp4] = await Promise.all([
        page.waitForResponse((r) => r.url().includes("/api/canvas/save-page"), { timeout: 20000 }),
        page.click("#btnSave"),
      ]);
      const saved4 = await resp4.json();
      await sleep(600);
      const 盘后 = fs.readFileSync(新页文件, "utf8");
      const 行前 = 占位原文.split("\n"), 行后 = 盘后.split("\n");
      const 少 = 行前.filter((l) => 行后.indexOf(l) === -1);
      const 多出 = 行后.filter((l) => 行前.indexOf(l) === -1);
      const 多出应 = [
        '<x-table empty="暂无数据" src="#销售数据"></x-table>',
        '<script type="application/json" id="数据表格">',
        "{",
        '  "columns": [',
        '    { "title": "名称", "key": "name" },',
        '    { "title": "说明", "key": "desc" }',
        "  ],",
        '  "rows": [{ "name": "", "desc": "" }]',
        "}",
        "</script>",
        '<script type="application/json" id="销售数据">',
        "{",
        '  "columns": [',
        '    { "title": "名称", "key": "name" },',
        '    { "title": "说明", "key": "desc" }',
        "  ],",
        '  "rows": [',
        '    { "name": "首单客户", "desc": "" },',
        '    { "name": "第二家客户", "desc": "" }',
        "  ]",
        "}",
        "</script>",
      ];
      const 排 = (a) => a.slice().sort();
      check("保存：两个数据块整段写进文件（自动配的 + 新建的），只增不减：原有每一行一字不动，多出来的只有表格那一行和两个数据块",
        saved4.ok === true && 少.length === 0 && JSON.stringify(排(多出)) === JSON.stringify(排(多出应)),
        saved4.错误 || ("少了：" + JSON.stringify(少) + "；多出：" + JSON.stringify(多出)));
      let 体检OK = false, 体检细节 = "";
      try {
        const ctx = htmlRules.上下文(WORK, kitLib.loadKit(WORK));
        const kit错 = htmlRules.检查页面(盘后, ctx, 页).filter((p) => p.级别 === "错误" && p.规则.indexOf("kit.data") === 0);
        体检OK = kit错.length === 0;
        体检细节 = JSON.stringify(kit错.slice(0, 3));
      } catch (err) { 体检细节 = "体检跑不了：" + String(err && err.message || err); }
      check("保存：新块紧跟在外壳后面（脚本之前、组件用法示例的位置，短的一行写一行），体检 kit 规则不报「src 指向的数据块不存在」",
        /<\/x-shell>\n<script type="application\/json" id="数据表格">\n\{\n  "columns": \[\n    \{ "title": "名称", "key": "name" \},\n    \{ "title": "说明", "key": "desc" \}\n  \],\n  "rows": \[\{ "name": "", "desc": "" \}\]\n\}\n<\/script>\n<script type="application\/json" id="销售数据">/.test(盘后) && 体检OK,
        体检细节 || "落点或写法不对");
      const 日志4 = 补丁.读日志(fs.readFileSync(path.join(WORK, "页面改动.js"), "utf8"));
      const 条4 = ((日志4 && 日志4.改动) || []).filter((e) => e.文件 === "原型/验收新页.html");
      check("改动日志：自动配的块、新建的块、拖进来的表格各记一条「新增」（数据块按标识 数据块:名字），每条都核对生效",
        条4.some((e) => e.字段 === "新增" && e.标识 === "数据块:数据表格") && 条4.some((e) => e.字段 === "新增" && e.标识 === "数据块:销售数据") &&
        条4.some((e) => e.字段 === "新增" && e.标识.indexOf("数据块:") !== 0) &&
        条4.length > 0 && 条4.every((e) => 补丁.核对(盘后, e).状态 === "生效"), JSON.stringify(条4.map((e) => [e.编号, e.字段, e.标识, e.新值, 补丁.核对(盘后, e).状态])));
      const 索引4 = fs.readFileSync(path.join(WORK, "页面索引.js"), "utf8");
      check("保存后页面索引的「改动」段也记到新页上", /改动: \{/.test(索引4) && /"原型\/验收新页\.html": \d+,/.test(索引4), 索引4.split("\n").filter((l) => l.includes("验收新页") || l.includes("改动")).join(" | "));
      /* ⑦ 刷新重进：组件还指着新建的数据块，编辑器还在、改过的两行也在（重载后地址参数是示例-首页，切回验收新页再验） */
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => { const fr = document.getElementById("preview"); return fr && fr.contentDocument && fr.contentDocument.querySelector("[data-画布节点]"); }, null, { timeout: 20000 });
      await sleep(700);
      await 选(page.locator("#pageSelect"), "原型/验收新页.html");
      await 过确认();
      if (!(await 等新页框())) { await 过确认(); if (!(await 等新页框(100))) throw new Error("新数据块段：重进后验收新页的预览画面没就绪 " + (await 现场())); }
      await sleep(400);
      await page.locator('#outline .outline-row[title^="组件 x-table"]').first().click(); await sleep(400);
      await page.click('[data-tab="content"]'); await sleep(250);
      const 重进 = await page.evaluate(() => ({
        raw: document.getElementById("nodeRaw").textContent,
        有编辑器: !!document.getElementById("dataEditor"),
        首格: (document.querySelector('#dataEditor [data-数据路径="rows.0.name"]') || {}).value || "",
        行数: document.querySelectorAll("#dataEditor .data-grid tbody tr").length,
      }));
      check("刷新重进：组件还指着新建的数据块，编辑器还在、改过的两行也在", 重进.raw === "组件 x-table" && 重进.有编辑器 && 重进.首格 === "首单客户" && 重进.行数 === 2, JSON.stringify(重进));
      /* ⑧ 步骤条（x-steps）：描述是「步骤条 / 审批进度。」——带斜杠和空格。以前自动配的块名把这一段整当 id
         写出去（「步骤条 / 审批进度数据」），运行时 src 匹配不上、体检报 kit.data-src，用户看到的就是「src 不存在」。
         现在块名按标点取第一段、剔掉非法字符（「步骤条数据」）：拖进来就自动配、组件正常渲染、保存后体检不报 */
      const 步前 = await 计数("x-steps");
      await 拖卡片到新页(".comp-card[data-tag='x-steps']", '[data-note="content"]');
      await 等预览(page, (n) => { const fr = document.getElementById("preview"); return fr && fr.contentDocument && fr.contentDocument.querySelectorAll("x-steps").length === n + 1; }, 步前);
      const 步后 = await page.evaluate(() => {
        const fr = document.getElementById("preview"), 步 = fr && fr.contentDocument ? fr.contentDocument.querySelector("x-steps") : null;
        return {
          raw: document.getElementById("nodeRaw").textContent,
          src: 步 ? 步.getAttribute("src") : "",
          渲染了: !!(步 && 步.querySelector("ol.x-steps li.x-steps__item")),
          红带: !!(步 && 步.querySelector(".x-error")),
          有编辑器: !!document.querySelector('#dataEditor [data-数据路径="0.title"]'),
          报错: Array.prototype.map.call(document.querySelectorAll("#lint .err"), (e) => e.textContent).join("；"),
        };
      });
      check("拖进步骤条（描述带「/」和空格）：自动配的块名是合法 id「#步骤条数据」，组件渲染出一步而不是 S.fail 红带，体检没有报错",
        步后.raw === "组件 x-steps" && 步后.src === "#步骤条数据" && /^#([\w\-.\u4e00-\u9fa5]+)$/.test(步后.src) && 步后.渲染了 && !步后.红带 && 步后.有编辑器 && 步后.报错 === "", JSON.stringify(步后));
      const [resp5] = await Promise.all([
        page.waitForResponse((r) => r.url().includes("/api/canvas/save-page"), { timeout: 20000 }),
        page.click("#btnSave"),
      ]);
      const saved5 = await resp5.json();
      const 盘5 = fs.readFileSync(新页文件, "utf8");
      let 步体检OK = false, 步体检细节 = "";
      try {
        const ctx5 = htmlRules.上下文(WORK, kitLib.loadKit(WORK));
        const kit错5 = htmlRules.检查页面(盘5, ctx5, "原型/验收新页.html").filter((p) => p.级别 === "错误" && p.规则.indexOf("kit.data") === 0);
        步体检OK = kit错5.length === 0;
        步体检细节 = JSON.stringify(kit错5.slice(0, 3));
      } catch (err) { 步体检细节 = "体检跑不了：" + String(err && err.message || err); }
      check("保存：步骤条的块「步骤条数据」整段写进文件（组件和块都在，默认参数跟着写），体检 kit 规则不报「src 指向的数据块不存在」",
        saved5.ok === true && /<x-steps [^>]*src="#步骤条数据"><\/x-steps>/.test(盘5) && 盘5.includes('<script type="application/json" id="步骤条数据">') && 步体检OK,
        saved5.错误 || 步体检细节 || "组件或块没写出来");
      /* 收尾：切回示例-首页，把页面还给后面的段落 */
      await 选(page.locator("#pageSelect"), 页);
      await 过确认();
      await sleep(600);
      await 等预览框('[data-note="member-table"]');
    }

    /* ---------- 外壳菜单 ---------- */
    /* x-shell 的菜单过去只在 菜单.js 里（模板自带两项示例，谁也改不了）。现在选中外壳 → 参数里有菜单卡：
       加一项（图标 / 目标页用下拉）、上移、改名 → 保存到 菜单.js（只动数组，注释缩进原样，改动日志记到菜单.js）；
       切「只给这一页」写成 menu 属性、菜单.js 不动；删光属性删掉；菜单.js 在别处改过 → 保存被拒（409）。 */
    {
      const 菜单文件 = path.join(WORK, "原型/组件/公共/菜单.js");
      const 菜单原文 = fs.readFileSync(菜单文件, "utf8");
      const 数组段 = (t) => { const m = t.match(/menu: \[[\s\S]*?\n  \],/); return m ? m[0] : ""; };
      const 旧段 = 数组段(菜单原文);
      if (!旧段) throw new Error("模板 菜单.js 里找不到 menu 数组段");
      await 选(page.locator("#pageSelect"), 页); await sleep(900);
      await 选结构行("组件 x-shell");
      await page.click('[data-tab="params"]'); await sleep(250);
      await page.waitForSelector("#tabContent .wb-menu-row", { timeout: 8000 });
      const 行题 = () => page.evaluate(() => Array.from(document.querySelectorAll('#tabContent .wb-menu-row [data-menu-ctl="title"]')).map((x) => x.value));
      check("选中外壳：参数里有菜单卡，默认范围「所有页面共用」，列出 菜单.js 的两项（不再有 menu 的 JSON 文本框）",
        (await 行题()).join() === "首页,成员管理" && await page.evaluate(() => document.querySelector('#tabContent [data-menu-范围="共用"]').classList.contains("active")) &&
        (await page.locator('#tabContent [data-prop-key="menu"]').count()) === 0, (await 行题()).join());
      check("active（当前高亮项）是下拉：选项带「不写」和当前菜单各项的名字", await page.evaluate(() => {
        const c = document.querySelector("#tabContent [data-active-card]"), s = c && c.querySelector('[data-ctl="active"]');
        return !!s && s.tagName === "SELECT" && Array.from(s.options).some((o) => o.value === "") && Array.from(s.options).some((o) => o.textContent.includes("成员管理"));
      }));
      /* 加一项（图标 / 名字 / 目标页都用下拉或文本选）、上移、改名 → 保存到 菜单.js */
      await page.click('#tabContent [data-menu-op="add"]'); await sleep(250);
      await page.waitForFunction(() => document.querySelectorAll("#tabContent .wb-menu-row").length === 3, null, { timeout: 5000 }).catch(() => {});
      const 新行 = page.locator("#tabContent .wb-menu-row").last();
      await 选(新行.locator('[data-menu-ctl="icon"]'), "home");
      await 选(新行.locator('[data-menu-ctl="go"]'), "示例-详情");
      await 新行.locator('[data-menu-ctl="title"]').fill("帮助中心");
      await sleep(400);
      await 新行.locator('[data-menu-op="up"]').click(); await sleep(300);
      await page.locator("#tabContent .wb-menu-row").nth(2).locator('[data-menu-ctl="title"]').fill("团队成员");
      await sleep(300);
      const 顺序卡 = await 行题();
      check("菜单卡：加一项（图标 / 目标页用下拉选）、上移、改名，卡上的顺序和名字跟着变", 顺序卡.join() === "首页,帮助中心,团队成员", 顺序卡.join());
      const [resp菜单] = await Promise.all([
        page.waitForResponse((r) => r.url().includes("/api/canvas/save-shell-menu"), { timeout: 15000 }),
        page.click('#tabContent [data-menu-op="save"]'),
      ]);
      const j菜单 = await resp菜单.json();
      await sleep(600);
      const 菜单新文 = fs.readFileSync(菜单文件, "utf8");
      const 新段 = 数组段(菜单新文);
      const 读回 = JS对象.读取(菜单新文, "外壳");
      const 除段与标题 = (t) => t.replace(数组段(t), "").replace(/title: "[^"]*"/, 'title: "X"');
      check("保存菜单：菜单.js 只动了 window.外壳 的 menu 数组（注释、title 行、缩进一字不动），还能按数据读出来",
        resp菜单.status() === 200 && j菜单.ok === true && 新段 !== 旧段 && 新段.includes("帮助中心") && 除段与标题(菜单新文) === 除段与标题(菜单原文) && !!读回.ok,
        (j菜单.错误 || "") + " " + (读回 && 读回.错误 ? 读回.错误 : ""));
      check("保存菜单：数组内容对（首页 / 帮助中心在第 2 位带图标和跳转 / 团队成员），改动日志记到 菜单.js 上",
        !!读回.ok && 读回.值.menu.length === 3 && 读回.值.menu[1].title === "帮助中心" && 读回.值.menu[1].go === "示例-详情" && 读回.值.menu[1].icon === "home" && 读回.值.menu[2].title === "团队成员" && 读回.值.title === "示例系统" &&
        ((补丁.读日志(fs.readFileSync(path.join(WORK, "页面改动.js"), "utf8")).改动) || []).some((e) => e.文件 === "原型/组件/公共/菜单.js" && e.字段 === "菜单" && e.标识 === "window.外壳"),
        JSON.stringify(读回.ok ? 读回.值.menu : 读回.错误));
      await 等预览(page, () => { const fr = document.getElementById("preview"); return fr && fr.contentDocument && Array.from(fr.contentDocument.querySelectorAll(".x-shell__item .x-shell__label")).some((x) => x.textContent === "帮助中心"); });
      const 预览菜单 = await page.evaluate(() => Array.from(document.getElementById("preview").contentDocument.querySelectorAll(".x-shell__item .x-shell__label")).map((x) => x.textContent));
      check("保存后预览里的外壳菜单立刻更新（三项、含新加的帮助中心）", 预览菜单.join() === "首页,帮助中心,团队成员", 预览菜单.join());
      /* 切「只给这一页」：写成 x-shell 的 menu 属性，菜单.js 不动 */
      await page.click('#tabContent [data-menu-范围="页面"]'); await sleep(400);
      await 等预览(page, () => { const fr = document.getElementById("preview"); const s = fr && fr.contentDocument && fr.contentDocument.querySelector("x-shell"); return s && s.getAttribute("menu"); });
      const 页属性 = await previewAttrs(page, "x-shell");
      const 属性三项 = (() => { try { return JSON.parse(页属性.menu).length === 3; } catch (err) { return false; } })();
      check("切「只给这一页」：三项菜单写进 x-shell 的 menu 属性（JSON 数组，和手写一样），菜单.js 一个字节没动",
        页属性 && typeof 页属性.menu === "string" && 属性三项 && fs.readFileSync(菜单文件, "utf8") === 菜单新文, String(页属性 && 页属性.menu).slice(0, 120));
      /* 删光：属性一起删掉，卡上显示「还没有菜单，加一项」（不塞预置项） */
      for (let k = 0; k < 3; k += 1) {
        await page.click("#tabContent .wb-menu-row [data-menu-op=\"del\"]"); await sleep(350);
      }
      await 等预览(page, () => { const fr = document.getElementById("preview"); const s = fr && fr.contentDocument && fr.contentDocument.querySelector("x-shell"); return s && !s.hasAttribute("menu"); });
      const 属性没了 = await previewAttrs(page, "x-shell");
      check("删光：menu 属性从页面上删掉，菜单卡显示「还没有菜单，加一项」",
        属性没了 && !("menu" in 属性没了) && (await page.locator("#tabContent .wb-menu-empty").textContent()).includes("还没有菜单") && (await page.locator("#tabContent .wb-menu-row").count()) === 0, JSON.stringify(属性没了 && 属性没了.menu));
      /* 菜单.js 在别处改过：保存被拒（409），有提示，磁盘上的改动原样保留 */
      const 盘上3 = fs.readFileSync(菜单文件, "utf8");
      await page.click('#tabContent [data-menu-范围="共用"]'); await sleep(400);
      await page.waitForSelector("#tabContent .wb-menu-row", { timeout: 5000 });
      fs.writeFileSync(菜单文件, 盘上3 + "\n/* 别处改过 */\n", "utf8");
      await page.locator("#tabContent .wb-menu-row").first().locator('[data-menu-ctl="title"]').fill("别处改的首页");
      await sleep(250);
      const [resp409] = await Promise.all([
        page.waitForResponse((r) => r.url().includes("/api/canvas/save-shell-menu"), { timeout: 15000 }),
        page.click('#tabContent [data-menu-op="save"]'),
      ]);
      await sleep(400);
      check("菜单.js 在别处改过：保存被拒（409），磁盘上的改动原样保留", resp409.status() === 409 && fs.readFileSync(菜单文件, "utf8").includes("别处改过"), resp409.status());
      check("拼页面说明原因，并问要不要放弃修改重新载入菜单", (await page.locator("#status").textContent()).includes("别处改过") && (await page.locator(".wb-dialog .wb-dialog__title").allTextContents()).some((t) => t.includes("菜单.js")), await page.locator("#status").textContent());
      await page.locator('.wb-dialog [data-act="cancel"]').first().click().catch(() => {});
      await sleep(200);
      fs.writeFileSync(菜单文件, 盘上3, "utf8");
    }

    /* ---------- 点一下添加：之前没选中任何块时，右侧要从「页面设置」切到新块的属性 ----------
       放入 只重画块属性面板的内容，面板的显示 / 隐藏只在 renderInspector 里换：从「没选中」加第一块时，
       结构树里新块是选中的，右边却还停在页面设置。以前的检查都读隐藏的 DOM，一直没暴露。 */
    {
      const 放行 = (d) => d.accept();
      page.on("dialog", 放行);   /* 前面留下的未保存修改会让刷新弹确认，直接放行 */
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => { const fr = document.getElementById("preview"); return fr && fr.contentDocument && fr.contentDocument.querySelector("[data-画布节点]"); }, null, { timeout: 20000 });
      page.off("dialog", 放行);
      await sleep(700);
      const 没选中 = await page.evaluate(() => ({ 页: !document.getElementById("pagePanel").hidden, 块: !document.getElementById("nodePanel").hidden }));
      await page.click('[data-left-tab="insert"]'); await sleep(200);
      await page.fill("#librarySearch", "x-stat"); await sleep(200);
      const 统计卡 = page.locator("#palette .comp-card[data-tag='x-stat']");
      if (!(await 统计卡.count())) throw new Error("组件库里找不到 x-stat");
      await 统计卡.first().click();
      await sleep(500);
      const 加后 = await page.evaluate(() => ({ 页: !document.getElementById("pagePanel").hidden, 块: !document.getElementById("nodePanel").hidden, raw: document.getElementById("nodeRaw").textContent }));
      check("从没选中任何块的状态点一下添加：右侧从「页面设置」切到新加的块的属性（面板真的可见，不只是隐藏的 DOM 里有）",
        没选中.页 && !没选中.块 && 加后.块 && !加后.页 && 加后.raw === "组件 x-stat", JSON.stringify([没选中, 加后]));
    }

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
