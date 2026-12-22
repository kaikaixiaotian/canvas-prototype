/* P3 拼清单端到端验收（列表式流程工作台）：页面库 → 步骤列表 → 右侧设置 → 预览 → 保存落盘。
   用法：node scripts/test-editor.js [输出目录]
   在 notes-demo 的临时副本（默认 out/test-editor/）里跑，真本地服务 + 无头 Chromium。
   覆盖：写回器单元检查（保注释 / 调顺序）、流程列表（非卡片画板、列宽紧凑）、页面库加页、
        拖拽排序 / 从页面库拖入、分支、分支开关（设置面板滚动后点它，页面下方不出空白）、下拉带中文 + 原始名、失焦自动预览、保存落盘与注释保留、
        新建流程后空框排在已有各框下方、连续保存不重复追加、画布出现新流程、尖括号拦截、下载兜底。 */
"use strict";
const path = require("path");
const fs = require("fs");
const vm = require("vm");
const { spawn } = require("child_process");
const { chromium } = require("playwright");
const 写回库 = require("../assets/template/资源/清单写回.js");
const 目标 = require("../assets/template/资源/目标解析.js");

const WORK = path.resolve(process.argv[2] || path.join(__dirname, "../out/test-editor"));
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
function evalManifest(text) { const sb = { window: {} }; vm.runInNewContext(text, sb); return sb.window.画布清单; }
function markAll(manifest) {
  manifest.流程框.forEach((f, fi) => { 写回库.标记来源(f, "f" + fi); (f.页面 || []).forEach((p, pi) => 写回库.标记来源(p, "f" + fi + ":p" + pi)); });
  return manifest;
}
function unitWriteBackChecks() {
  const text = [
    "/* 头注释-保留 */", "window.画布清单 = {", "  标题: '保真夹具', // 标题行尾-保留", "  /* 顶层独立-保留 */",
    "  流程框: [", "    // 框前独立-保留", "    {", "      名称: '甲', // 框名行尾-保留", "      页面: [",
    "        // 第一页前独立-保留", "        { 文件: '原型/A.html', 名称: 'A', 箭头: '去B' }, // A 行尾-保留",
    "        { 文件: '原型/B.html', 名称: 'B' },", "      ],", "    },", "  ],", "};", "",
  ].join("\r\n");
  const old = evalManifest(text), neu = markAll(JSON.parse(JSON.stringify(old)));
  check("写回：未改清单逐字节不变（含 CRLF）", 写回库.写回(text, old, neu).文本 === text);
  neu.流程框[0].页面[0].箭头 = "去 C"; neu.流程框[0].标题色 = "red"; neu.流程框[0].页面.splice(1, 1); neu.流程框[0].页面.push({ 文件: "原型/C.html", 名称: "C" });
  const r = 写回库.写回(text, old, neu);
  const markers = ["头注释", "标题行尾", "顶层独立", "框前独立", "框名行尾", "第一页前独立", "A 行尾"];
  const stable = (v) => Array.isArray(v) ? v.map(stable) : v && typeof v === "object" ? Object.keys(v).sort().reduce((o, k) => { o[k] = stable(v[k]); return o; }, {}) : v;
  check("写回：改/删/增页与框字段后注释和 CRLF 均保留",
    r.ok && JSON.stringify(stable(evalManifest(r.文本))) === JSON.stringify(stable(neu)) && markers.every((m) => r.文本.includes(m + "-保留")), r.错误 || r.文本);
  const reorder = markAll(JSON.parse(JSON.stringify(old))); reorder.流程框[0].页面.reverse();
  const rr = 写回库.写回(text, old, reorder), after = rr.ok ? evalManifest(rr.文本) : null;
  check("写回：调整页面顺序可保存且语义一致",
    rr.ok && !!after && after.流程框[0].页面.map((p) => p.名称).join(",") === "B,A" && rr.文本.includes("第一页前独立-保留"), rr.错误 || (after && after.流程框[0].页面.map((p) => p.名称).join(",")));
  const demo = { 流程框: [{ 名称: "框1", 页面: [
    { 文件: "原型/a.html", 名称: "A" }, { 文件: "原型/b.html", 名称: "B", 叠放: 1 },
    { 文件: "原型/c.html", 名称: "C", 列: 1 }, { 文件: "原型/d.html", 名称: "D", 列: 1, 叠放: 1 },
  ] }] };
  const nums = 目标.计算自动编号(demo)[0], hitAuto = 目标.解析目标(demo, "1-2.2", 0);
  check("目标解析：自动编号 1-2.2 命中第二列叠放第二页",
    nums.join(",") === "1-1.1,1-1.2,1-2.1,1-2.2" && !!hitAuto && hitAuto.条目.名称 === "D", nums.join(","));
  check("目标解析：名称 / 文件名 / 序号均可命中",
    目标.可解析(demo, "C", 0) && 目标.可解析(demo, "a", 0) && 目标.可解析(demo, 0, 0) && !目标.可解析(demo, "不存在", 0));
}
async function saveAndWait(page) {
  try {
    const [resp] = await Promise.all([page.waitForResponse((r) => r.url().includes("/api/canvas/save"), { timeout: 20000 }), page.click("#btnSave")]);
    return resp.json();
  } catch (err) {
    console.log("保存调试：status =", await page.locator("#status").textContent(),
      "｜ lint =", (await page.locator("#lint").textContent()).trim().slice(0, 240),
      "｜ saveState =", await page.locator("#saveState").textContent());
    throw err;
  }
}
/* 模拟真实拖拽：dragstart → dragover（带落点坐标）→ drop */
async function simulateDrag(page, sourceSel, targetSel, where) {
  await page.evaluate(({ sourceSel, targetSel, where }) => {
    const src = document.querySelector(sourceSel), target = document.querySelector(targetSel);
    if (!src || !target) throw new Error("找不到拖拽源或目标：" + sourceSel + " / " + targetSel);
    const dt = new DataTransfer();
    src.dispatchEvent(new DragEvent("dragstart", { bubbles: true, cancelable: true, dataTransfer: dt }));
    const rect = target.getBoundingClientRect();
    const y = where === "top" ? rect.top + 4 : rect.bottom - 4;
    const opts = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: rect.left + 20, clientY: y };
    target.dispatchEvent(new DragEvent("dragenter", opts));
    target.dispatchEvent(new DragEvent("dragover", opts));
    target.dispatchEvent(new DragEvent("drop", opts));
    src.dispatchEvent(new DragEvent("dragend", { bubbles: true, cancelable: true, dataTransfer: dt }));
  }, { sourceSel, targetSel, where });
  await sleep(450);
}
const stepNames = (page) => page.evaluate(() => Array.from(document.querySelectorAll("#stepList .step .step__title .t")).map((x) => x.textContent));

async function main() {
  const src = path.resolve(__dirname, "../corpus/notes-demo");
  fs.rmSync(WORK, { recursive: true, force: true }); copyTree(src, WORK);
  unitWriteBackChecks();

  const manifestFile = path.join(WORK, "页面清单.js");
  let fixture = fs.readFileSync(manifestFile, "utf8");
  const 未改行 = fixture.split(/\r?\n/).find((l) => l.includes("N-详情.html"));
  fixture = fixture.replace("  标题: '含笔记语料',", "  标题: '含笔记语料', // 标题行尾-保留\n  /* 顶层独立-保留 */");
  fixture = fixture.replace("      名称: '示例流程',", "      // 流程框说明-保留\n      名称: '示例流程',");
  fs.writeFileSync(manifestFile, fixture, "utf8");

  const { proc, url } = await startService(WORK);
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await (await browser.newContext({ viewport: { width: 1800, height: 1000 } })).newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));
    await page.goto(url + "/资源/拼装台.html", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#stepList .step", { timeout: 15000 });
    await sleep(600);

    check("页面库列出项目里的页面（竖排，可点击 / 可拖）",
      (await page.locator("#library .lib-item").count()) >= 2 && await page.locator("#library .lib-item").first().getAttribute("draggable") === "true");
    check("流程用步骤列表展示（没有卡片画板）", (await page.locator("#stepList .step").count()) >= 2 && (await page.locator(".mf-card").count()) === 0);
    const flowBox = await page.locator("#flowPane").boundingBox();
    check("流程列宽度紧凑（≤ 460px，不再撑宽整屏）", !!flowBox && flowBox.width <= 460, flowBox && flowBox.width);
    check("存在拖拽手柄与步骤之间连线文字按钮",
      (await page.locator("#stepList .step .step__grip").count()) >= 2 && (await page.locator("#stepList .step-after__btn").count()) >= 1);

    /* ① 选中一个步骤：右侧出现设置，下拉带「中文 · 原始名」 */
    await page.locator("#stepList .step").first().click();
    check("点步骤选中并显示设置面板", await page.locator("#pageEditor").isVisible());
    const fileOpts = await page.locator("#fFile option").allTextContents();
    check("页面下拉同时写中文名与原始文件名", fileOpts.length >= 2 && fileOpts.every((t) => t.includes(" · ")) && fileOpts.some((t) => t.includes("原型/") || t.includes("示例")), fileOpts.join(" | "));
    const anchorOpts = await page.locator("#fAnchor option").allTextContents();
    check("对齐目标下拉：本框画布名（编号 名字），只列当前虚线框", anchorOpts.length >= 2 && anchorOpts.some((t) => /^\d/.test(t) && t.includes("示例页A")) && !anchorOpts.some((t) => t.includes("N-首页")),
      anchorOpts.join(" | "));
    await page.fill("#fArrow", "点击进入下一页（保留注释）");
    await page.keyboard.press("Tab");

    /* ② 新建流程（对话框）+ 页面库加页 + 分支 */
    await page.click("#btnCanvasSettings");
    await page.click("#btnAddFrame");
    await page.waitForSelector(".wb-dialog input", { timeout: 5000 });
    await page.fill(".wb-dialog input", "验收流程");
    await page.click('.wb-dialog [data-act="ok"]');
    await sleep(300);
    check("新建流程后成为当前流程（流程标签增为 4 条）", (await page.locator("#flowTabs .flow-tab").count()) === 4, await page.locator("#flowTabs .flow-tab").count());
    /* 新建的流程还没有步骤：预览里它的虚线框排在已有各框下方，不和任何一个框重叠
       （2.3.5 之前的引擎给没有卡的框拿前面各框的卡来算，整框叠在第一个框上） */
    await page.waitForFunction(() => {
      const d = document.getElementById("preview").contentDocument;
      return d && Array.from(d.querySelectorAll("#world .group-frame-title")).some((el) => el.textContent.includes("验收流程"));
    }, null, { timeout: 15000 }).catch(() => {});
    const emptyBox = await page.evaluate(() => {
      const d = document.getElementById("preview").contentDocument;
      const all = Array.from(d.querySelectorAll("#world .group-frame")).map((el) => ({
        t: el.querySelector(".group-frame-title").textContent, y: parseFloat(el.style.top), h: el.offsetHeight,
      }));
      const mine = all.find((f) => f.t.includes("验收流程"));
      return { count: all.length, mine, others: all.filter((f) => f !== mine) };
    });
    check("新建流程后预览里多出一个虚线框、排在已有各框下方（不重叠）",
      !!emptyBox.mine && emptyBox.count === 4 && emptyBox.others.every((f) => emptyBox.mine.y >= f.y + f.h),
      JSON.stringify(emptyBox).slice(0, 220));
    await page.locator("#library .lib-item").nth(1).locator(".lib-item__add").click();
    await sleep(350);
    check("从页面库点一下即可加入当前流程", (await page.locator("#stepList .step").count()) === 1, (await page.locator("#stepList .step").count()));
    await page.fill("#fArrow", "去验收");
    await page.keyboard.press("Tab");

    /* ③ 自动预览（不写盘） */
    const beforeText = fs.readFileSync(manifestFile, "utf8");
    await page.waitForFunction(() => document.getElementById("previewBadge").textContent.includes("已显示最新修改"), null, { timeout: 15000 }).catch(() => {});
    const previewCards = await page.evaluate(() => {
      const w = document.getElementById("preview").contentWindow;
      return w && w.document ? w.document.querySelectorAll('#world .canvas-el[id^="page-"]').length : 0;
    });
    check("修改后自动刷新预览（不写盘）", previewCards > 0 && fs.readFileSync(manifestFile, "utf8") === beforeText,
      "预览卡片 " + previewCards + " / " + (await page.locator("#previewBadge").textContent()));

    /* ④ 添加分支：下拉只列本流程页面（虚线框过滤）；此时流程里只有 1 步，可选项只有自己（禁用） */
    await page.click("#btnAddBranch");
    await sleep(200);
    const branchOpts = await page.locator("#branchList select").first().locator("option").allTextContents();
    check("分支目标下拉只列本流程页面（虚线框过滤）", branchOpts.length === 2 && branchOpts[1].includes("就是这一页"), branchOpts.join(" | "));

    /* ⑤ 拖拽排序 + 从页面库拖入（列表交互） */
    await page.locator("#library .lib-item").nth(2).locator(".lib-item__add").click();
    await sleep(350);
    let names = await stepNames(page);
    check("新页追加在流程末尾（共 2 步）", names.length === 2, names.join(" → "));
    const beforeDrag = names.slice();
    await simulateDrag(page, "#library .lib-item:nth-child(3)", "#stepList .step-item:nth-of-type(1) .step", "top");
    names = await stepNames(page);
    check("从页面库拖进列表可在落点插入第 1 步", names.length === 3 && names[1] === beforeDrag[0] && names[2] === beforeDrag[1], beforeDrag.join(" → ") + " ｜ " + names.join(" → "));
    /* 拖步骤本身换顺序：把第 2 步拖到第 3 步下面 */
    const beforeReorder = names.slice();
    await simulateDrag(page, "#stepList .step-item:nth-of-type(2) .step", "#stepList .step-item:nth-of-type(3) .step", "bottom");
    const names2 = await stepNames(page);
    check("拖动步骤可调整先后顺序", names2.length === 3 && names2[0] === beforeReorder[0] && names2[1] === beforeReorder[2] && names2[2] === beforeReorder[1], beforeReorder.join(" → ") + " ｜ " + names2.join(" → "));
    await page.click("#btnUndo"); await sleep(400);
    const names3 = await stepNames(page);
    check("撤销可还原拖动前的顺序", JSON.stringify(names3) === JSON.stringify(beforeReorder), names3.join(" → "));

    /* ④b 分支去向选定（美化下拉交互）：先选中带着分支的那一步，再选去向。
       本框里 N-状态页 有两份（本测试故意重复加），所以目标写法会落到画布编号兜底 */
    await page.locator("#stepList .step").nth(1).click();
    await sleep(300);
    await page.locator("#branchList .wb-select__btn").first().click();
    await sleep(200);
    await page.locator(".wb-select__pop:not([hidden]) .wb-select__opt").nth(1).click();
    await sleep(300);
    check("分支去向选定后步骤列表出现分支小标签", (await page.locator("#stepList .step-branch").count()) === 1 && (await page.locator("#stepList .step-branch").first().textContent()).includes("N-状态页"), (await page.locator("#stepList .step-branch").first().textContent()));

    /* ④c 开关（分支的「虚线：系统自动」）：设置面板滚过之后点它，页面下方不能多出空白。
       开关里藏着的 checkbox 是绝对定位，包含块得是开关自己：往上找不到已定位的祖先时包含块是整个文档——
       面板滚动它不跟着走、也不被面板裁掉，停在原地把文档撑高；点开关时浏览器聚焦它再滚进视口，窗口就被滚到空白上 */
    const 开关位置 = await page.evaluate(() => {
      const insp = document.getElementById("inspector"), sw = document.querySelector("#branchList .wb-switch");
      sw.scrollIntoView({ block: "center" });
      const l = sw.getBoundingClientRect(), i = sw.querySelector("input").getBoundingClientRect();   /* 修好时 checkbox 垂直居中在开关里 */
      return { 滚过: insp.scrollTop, 贴着: i.top >= l.top - 1 && i.bottom <= l.bottom + 1 && i.left >= l.left - 1 && i.right <= l.right + 1, 偏移: Math.round(i.top - l.top) };
    });
    check("设置面板滚过之后，开关里的 checkbox 还贴在开关上", 开关位置.滚过 > 0 && 开关位置.贴着, JSON.stringify(开关位置));
    await page.setViewportSize({ width: 1800, height: 560 });   /* 矮窗口（笔记本开了缩放就是这样）：藏着的 checkbox 更容易落到视口外 */
    await sleep(250);
    await page.locator("#branchList .wb-switch__text").first().click();
    await sleep(300);
    const 空白 = await page.evaluate(() => ({ 高: document.documentElement.scrollHeight, 视口: innerHeight, 滚动: scrollY, 开: document.querySelector("#branchList .wb-switch input").checked }));
    check("点分支的「虚线：系统自动」开关：切换生效、窗口没滚、页面下方没有空白", 空白.开 === true && 空白.滚动 === 0 && 空白.高 <= 空白.视口, JSON.stringify(空白));
    await page.setViewportSize({ width: 1800, height: 1000 });
    await sleep(250);

    /* ⑥ 保存落盘：注释保留 + 连续保存不重复追加 */
    const saveResp = await saveAndWait(page);
    await page.waitForFunction(() => document.getElementById("status").textContent.includes("已保存"), null, { timeout: 20000 }).catch(() => {});
    const savedText = fs.readFileSync(manifestFile, "utf8");
    check("保存落盘：清单含验收流程、新页与连线文字", saveResp.ok === true && savedText.includes("验收流程") && savedText.includes("去验收") && savedText.includes("（保留注释）"), saveResp.错误 || savedText.slice(0, 200));
    check("GUI 写回：原有注释与行尾注释全部保留",
      ["标题行尾", "顶层独立", "流程框说明"].every((m) => savedText.includes(m + "-保留")) && savedText.includes("点击进入下一页（保留注释）"), savedText.slice(0, 300));
    if (未改行) check("GUI 写回：未修改的页保持原行", savedText.split(/\r?\n/).includes(未改行));
    await page.fill("#fArrow", "去验收二次"); await page.keyboard.press("Tab");
    const saveResp2 = await saveAndWait(page);
    const savedText2 = fs.readFileSync(manifestFile, "utf8");
    const 出现次数 = (hay, needle) => hay.split(needle).length - 1;
    check("连续保存：新流程只出现一次（无重复追加）", saveResp2.ok === true && 出现次数(savedText2, "名称: '验收流程'") === 1 && savedText2.includes("去验收二次"), savedText2.slice(0, 200));

    /* ⑦ 画布打开：新流程在 */
    await page.goto(url + "/index.html", { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => Array.from(document.querySelectorAll("#world .group-frame-title")).some((el) => el.textContent.includes("验收流程")), null, { timeout: 15000 }).catch(() => {});
    const frames = await page.evaluate(() => Array.from(document.querySelectorAll("#world .group-frame-title")).map((el) => el.textContent));
    check("画布出现验收流程", frames.some((t) => t.includes("验收流程")), frames.join(" | "));

    /* ⑧ 尖括号被拦 */
    await page.goto(url + "/资源/拼装台.html", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#stepList .step", { timeout: 15000 });
    const framesBefore = await page.locator("#flowTabs .flow-tab").count();
    await page.fill("#frameName", "坏<框>");
    await page.click("#btnAddFrame");
    await page.waitForSelector(".wb-dialog input", { timeout: 5000 });
    await page.fill(".wb-dialog input", "坏<框>");
    await page.click('.wb-dialog [data-act="ok"]');
    await sleep(300);
    const dialogErr = await page.locator(".wb-dialog .wb-field__error").textContent();
    check("尖括号流程名被拦截", dialogErr.includes("尖括号") && (await page.locator("#flowTabs .flow-tab").count()) === framesBefore, dialogErr);
    await page.keyboard.press("Escape");

    /* ⑨ 状态选择：声明页 = 状态下拉；HTML 页 = 状态参数输入；目标下拉只列本框（换一条流程再验一次） */
    await page.locator("#flowTabs .flow-tab").nth(1).click();
    await sleep(400);
    await page.locator("#stepList .step").nth(3).click();   /* N-声明页.page.js（有 状态: done） */
    await sleep(600);
    check("声明页显示状态下拉并认出已有状态", await page.locator("#fieldScene").isVisible() && (await page.locator("#fScene option").allTextContents()).some((t) => t.includes("状态：done")));
    const anchorOpts2 = await page.locator("#fAnchor option").allTextContents();
    check("对齐目标只列本流程（换条流程再验虚线框过滤）", anchorOpts2.some((t) => t.includes("N-首页")) && !anchorOpts2.some((t) => t.includes("N-手机") || t.includes("示例页A")), anchorOpts2.join(" | "));
    await page.locator("#stepList .step").nth(0).click();   /* N-首页.html */
    await sleep(500);
    check("HTML 页也有状态入口：状态参数输入框", await page.locator("#fieldScene").isVisible() && await page.locator("#sceneInput").isVisible());

    check("下载清单按钮存在（无本地服务时的兜底）", (await page.locator("#btnDownload").count()) === 1);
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
