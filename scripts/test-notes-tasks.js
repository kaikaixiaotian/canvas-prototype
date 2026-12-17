/* 笔记即任务验收（2.4，预设 D6）：笔记头部 状态（待处理 / 已处理）、notes 命令、画布上显示已处理。
   查：笔记库——头部写 状态、清单条目带 状态（待处理的清单逐字节不变）、保存时保留状态 / 正文变了重新打开；
       任务队列——待处理在前、处理（回复追加在末尾、状态、修订 +1，文件名和组件标识不一致的旧笔记写回同一个文件）、
       重开、报错；CLI——列出 / --open / --json / resolve / reopen 的输出和退出码，清单跟着再生成；
       画布（装了 Playwright 时）——已处理的角标是绿色 ✓、面板头部显示「✓ 已处理」，待处理的不变。
   用法：node scripts/test-notes-tasks.js [输出基目录]
   每次在唯一子目录创建全新临时项目，不清理旧输出；全部通过退出码 0，任一失败退出码 1。 */
"use strict";
const path = require("path");
const fs = require("fs");

const WORKSPACE = path.resolve(__dirname, "..");
const cli = require("./prototype-cli.js");
const notesLib = require("../assets/template/资源/笔记库.js");
const notesTasks = require("./lib/notes-tasks.js");
const BASE = path.resolve(process.argv[2] || path.join(WORKSPACE, "out/test-notes-tasks"));
const WORK = path.join(BASE, "run-" + process.pid + "-" + Date.now());
const results = [];
function check(name, ok, detail) {
  results.push({ name, ok });
  console.log((ok ? "通过 " : "失败 ") + name + (detail !== undefined && !ok ? "  （" + String(detail).slice(0, 300) + "）" : ""));
}
/* 在本进程里跑 CLI（同 test-upgrade 的做法）：main(参数数组) 同步返回退出码，输出走 console.log，先收起来再还给断言 */
function run(args) {
  const 出 = [];
  const 原log = console.log;
  console.log = (...a) => { 出.push(a.map((x) => String(x)).join(" ")); };
  let status = 0;
  let text = "";
  try {
    const code = cli.main(args);
    status = code === 1 ? 1 : 0;
  } catch (err) {
    status = 1;
    text = "错误：" + ((err && err.message) || err);
  } finally {
    console.log = 原log;
  }
  const stdout = 出.join("\n") + (出.length ? "\n" : "");
  return { status, stdout, stderr: "", text: stdout + text };
}
const 读 = (root, rel) => fs.readFileSync(path.join(root, rel), "utf8");
const 写 = (root, rel, text) => { fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true }); fs.writeFileSync(path.join(root, rel), text); };
function 笔记文本(组件, 正文, 额外) {
  return notesLib.noteFileText(Object.assign({ 页面: "首页", 组件, 名称: 组件, 路径: 组件, 创建: "2026-12-17 10:00", 修改: "2026-12-17 10:00", 修订: 1 }, 额外 || {}), 正文);
}

async function main() {
  fs.mkdirSync(WORK, { recursive: true });

  /* ① 笔记库：头部、清单、保存 */
  const 已处理文本 = 笔记文本("content", "把内容换成待办列表", { 状态: "已处理" });
  check("noteFileText：状态 写在 修订 后面；没写状态就没有这一行", 已处理文本.includes("修订: 1\n状态: 已处理\n") && !笔记文本("content", "x").includes("状态"));
  const 格式根 = path.join(WORK, "格式");
  const 页面们 = [{ 文件: "原型/首页.html" }];
  写(格式根, "笔记/首页/content.md", 已处理文本);
  写(格式根, "笔记/首页/page-head.md", 笔记文本("page-head", "标题再短一点"));
  写(格式根, "笔记/首页/shell.md", 笔记文本("shell", "随便什么", { 状态: "done" }));
  const res = notesLib.readNotes(格式根, 页面们);
  const 条 = Object.fromEntries(res.清单.首页.map((e) => [e.组件, e]));
  check("readNotes：清单条目带 状态——只有「已处理」才算已处理，别的值（done）和没写都是待处理",
    条.content.状态 === "已处理" && 条["page-head"].状态 === "" && 条.shell.状态 === "" && res.问题.length === 0, JSON.stringify(res.问题));
  const 行 = (e) => "      { " + ["组件", "卡片", "文件", "名称", "路径", "修订", "修改", "正文"].map((k) => JSON.stringify(k) + ": " + (k === "修订" ? String(e[k]) : JSON.stringify(e[k]))).join(", ") + " },";
  const 清单全文 = notesLib.buildNotesManifest({ 首页: [条["page-head"], 条.content] }, "2026-12-17 10:30");
  check("buildNotesManifest：待处理的条目和 2.4 之前逐字节相同（没有 状态 项）；已处理的条目末尾多一项",
    清单全文.includes(行(条["page-head"])) && 清单全文.includes(行(条.content).replace(/ \},$/, ', "状态": "已处理" },')), 清单全文.split("\n")[4]);
  const 存根 = path.join(WORK, "保存");
  const 文 = () => 读(存根, "首页/content.md");
  const s1 = notesLib.saveNote(存根, { 页面: "首页", 组件: "content", 正文: "第一版" });
  const 新 = !文().includes("状态") && s1.状态 === "";
  const s2 = notesLib.saveNote(存根, { 页面: "首页", 组件: "content", 正文: "第一版", 状态: "已处理" });
  const 写了状态 = 文().includes("修订: 2\n状态: 已处理\n") && s2.状态 === "已处理";
  const s3 = notesLib.saveNote(存根, { 页面: "首页", 组件: "content", 正文: "第一版", 名称: "内容区" });
  const 改名保留 = 文().includes("名称: 内容区\n") && 文().includes("状态: 已处理\n") && s3.状态 === "已处理" && s3.修订 === 3;
  const s4 = notesLib.saveNote(存根, { 页面: "首页", 组件: "content", 正文: "评审又补了一句" });
  const 正文变了清掉 = !文().includes("状态:") && s4.状态 === "";
  const s5 = notesLib.saveNote(存根, { 页面: "首页", 组件: "shell", 正文: "x", 状态: "done" });
  check("saveNote：新笔记没有状态；显式给了 已处理 才写；正文没变（只改名）状态保留；正文变了状态清掉；「已处理」以外的值不写",
    新 && 写了状态 && 改名保留 && 正文变了清掉 && s5.状态 === "" && !读(存根, "首页/shell.md").includes("状态"),
    JSON.stringify([新, 写了状态, 改名保留, 正文变了清掉, s5.状态]));

  /* ② 任务队列（纯函数 + 临时目录） */
  const 根 = path.join(WORK, "队列");
  写(根, "原型/首页.html", "<!DOCTYPE html><html><body></body></html>\n");
  写(根, "笔记/首页/content.md", 笔记文本("content", "把内容换成待办列表"));
  写(根, "笔记/首页/page-head.md", 笔记文本("page-head", "标题再短一点", { 状态: "已处理" }));
  写(根, "笔记/首页/随便起的名.md", 笔记文本("shell", "菜单换个图标"));
  const l1 = notesTasks.列出(根);
  check("列出：待处理在前、已处理在后，编号 = 页面/文件名，带页面 / 卡片 / 组件锚点和正文（文件名不一致的旧笔记带一条警告，照样进队列）",
    l1.任务.map((t) => t.编号).join(",") === "首页/content,首页/随便起的名,首页/page-head" && l1.任务[0].组件 === "content" &&
      l1.任务[0].状态 === "待处理" && l1.任务[2].已处理 === true && l1.任务[0].正文 === "把内容换成待办列表" &&
      l1.问题.length === 1 && l1.问题[0].级别 === "警告" && /随便起的名/.test(l1.问题[0].文件),
    l1.任务.map((t) => t.编号).join(",") + JSON.stringify(l1.问题));
  const p1 = notesTasks.处理(根, "首页/content", "  已改成待办列表，见 12 行 ");
  const 处理后 = 读(根, "笔记/首页/content.md");
  check("处理：回复追加在正文末尾（分隔线 + 处理回复 + 时间）、状态 已处理、修订 2",
    p1.修订 === 2 && 处理后.includes("状态: 已处理") && /把内容换成待办列表\n\n---\n\n\*\*处理回复（\d{4}-\d{2}-\d{2} \d{2}:\d{2}）\*\*：已改成待办列表，见 12 行\n$/.test(处理后), 处理后);
  const p2 = notesTasks.处理(根, "首页/随便起的名.md", "图标换好了");
  check("处理文件名和组件标识不一致的旧笔记：写回清单登记的那个文件，不另存第二篇",
    p2.文件 === "笔记/首页/随便起的名.md" && 读(根, "笔记/首页/随便起的名.md").includes("状态: 已处理") && !fs.existsSync(path.join(根, "笔记/首页/shell.md")));
  check("处理两次 = 再追加一段回复", notesTasks.处理(根, "首页/content", "又改了一处").修订 === 3 && (读(根, "笔记/首页/content.md").match(/\*\*处理回复/g) || []).length === 2);
  let 错 = "";
  try { notesTasks.处理(根, "首页/page-head", ""); } catch (err) { 错 = err.message; }
  check("处理：空回复报错（缺 --reply），文件不动", /缺 --reply/.test(错) && !读(根, "笔记/首页/page-head.md").includes("处理回复"), 错);
  错 = "";
  try { notesTasks.处理(根, "首页/没有的", "x"); } catch (err) { 错 = err.message; }
  check("处理：编号不存在报错，并列出现有的", /没有编号为「首页\/没有的」/.test(错) && /首页\/content/.test(错), 错);
  const o1 = notesTasks.重开(根, "首页/content.md", "改错了，要重来");
  check("重开：去掉状态、正文不动（给了原因就追加一段）、修订 +1；编号末尾带 .md 也认；重开后排回待处理那组的前面",
    o1.修订 === 4 && !读(根, "笔记/首页/content.md").includes("状态:") && 读(根, "笔记/首页/content.md").includes("**重新打开（") &&
      notesTasks.列出(根).任务.map((t) => t.编号).join(",") === "首页/content,首页/page-head,首页/随便起的名", JSON.stringify(notesTasks.列出(根).任务.map((t) => t.编号)));
  错 = "";
  try { notesTasks.重开(根, "首页/content"); } catch (err) { 错 = err.message; }
  check("重开一条本来就是待处理的：报错", /本来就是待处理/.test(错), 错);
  const 重开前 = 读(根, "笔记/首页/page-head.md");
  notesTasks.重开(根, "首页/page-head");
  const 重开后 = 读(根, "笔记/首页/page-head.md");
  const 去头部波动 = (t) => t.replace(/^(修订|修改|状态): .*\n/gm, "");
  check("重开没给原因：只改头部的修订 / 修改、去掉状态，正文一个字不动",
    !重开后.includes("状态:") && 去头部波动(重开后) === 去头部波动(重开前), JSON.stringify([去头部波动(重开后), 去头部波动(重开前)]));

  /* ③ CLI 端到端：new 一个项目，放几篇笔记，notes 列出 / 处理 / 重开 */
  const 项目 = path.join(WORK, "项目");
  run(["new", 项目, "--title", "笔记任务"]);
  写(项目, "笔记/首页/content.md", 笔记文本("content", "把内容换成待办列表"));
  写(项目, "笔记/首页/page-head.md", 笔记文本("page-head", "标题再短一点", { 状态: "已处理" }));
  写(项目, "笔记/首页/页面@scene-done.md", notesLib.noteFileText({ 页面: "首页", 组件: "@page", 卡片: "原型/首页.html?scene=done", 名称: "首页", 路径: "首页", 创建: "2026-12-17 10:00", 修改: "2026-12-17 10:00", 修订: 1 }, "完成态上再写一句"));
  const c0 = run(["notes", 项目]);
  check("notes：列出队列（待处理在前），每条带编号、页面 / 卡片 / 锚点、修订和正文",
    c0.status === 0 && c0.stdout.includes("待处理 2 条，已处理 1 条") && c0.stdout.includes("[待处理] 首页/content") && c0.stdout.includes("[待处理] 首页/页面@scene-done") &&
      c0.stdout.includes("[已处理] 首页/page-head") && c0.stdout.includes('锚点 data-note="content" 或 id="content"') && c0.stdout.includes("锚点 整页") &&
      c0.stdout.includes("卡片 ?scene=done") && c0.stdout.includes("把内容换成待办列表") && c0.stdout.includes("notes resolve <项目根> <编号> --reply"), c0.text);
  const c1 = run(["notes", 项目, "--open"]);
  check("notes --open：只列待处理的", c1.status === 0 && c1.stdout.includes("[待处理] 首页/content") && !c1.stdout.includes("[已处理]"), c1.text);
  const c2 = run(["notes", 项目, "--json"]);
  let j = null;
  try { j = JSON.parse(c2.stdout); } catch (err) { j = null; }
  check("notes --json：能解析；计数、每条的字段、问题数组",
    c2.status === 0 && !!j && j.待处理 === 2 && j.已处理 === 1 && j.笔记.length === 3 && j.笔记[0].编号 === "首页/content" && j.笔记[0].组件 === "content" &&
      j.笔记[2].状态 === "已处理" && Array.isArray(j.问题),
    JSON.stringify(j ? [j.待处理, j.已处理, j.笔记.length, j.笔记.map((x) => x.编号 + x.状态), j.问题] : c2.stdout.slice(0, 300)));
  const c3 = run(["notes", "resolve", 项目, "首页/content", "--reply", "已改成待办列表，首页第 12 行"]);
  const 清单 = 读(项目, "笔记/笔记清单.js");
  check("notes resolve：回复写进文件、状态 已处理；笔记清单.js 跟着再生成（条目带 状态）；输出还剩几条",
    c3.status === 0 && 读(项目, "笔记/首页/content.md").includes("状态: 已处理") && 清单.includes('"组件": "content"') && /"组件": "content"[^\n]*"状态": "已处理"/.test(清单) &&
      c3.stdout.includes("已处理 首页/content（修订 2）") && c3.stdout.includes("还剩 1 条待处理，下一条 首页/页面@scene-done"), c3.text + 清单.slice(0, 400));
  const c4 = run(["notes", 项目, "--open"]);
  check("处理后再 --open：这条不在队列里了", c4.stdout.includes("待处理 1 条") && !c4.stdout.includes("[待处理] 首页/content\n") && c4.stdout.includes("[待处理] 首页/页面@scene-done"), c4.text);
  const c5 = run(["notes", "resolve", 项目, "首页/页面@scene-done"]);
  check("notes resolve 缺 --reply：报错退出 1，文件不动", c5.status === 1 && /缺 --reply/.test(c5.text) && !读(项目, "笔记/首页/页面@scene-done.md").includes("状态:"), c5.text);
  const c6 = run(["notes", "resolve", 项目, "首页/没有的", "--reply", "x"]);
  check("notes resolve 编号不存在：报错退出 1", c6.status === 1 && /没有编号为/.test(c6.text), c6.text);
  const c7 = run(["notes", "reopen", 项目, "首页/page-head", "--reason", "标题还要再改"]);
  check("notes reopen：重新变成待处理（正文追加原因）、清单跟着变",
    c7.status === 0 && !读(项目, "笔记/首页/page-head.md").includes("状态:") && 读(项目, "笔记/首页/page-head.md").includes("**重新打开（") &&
      !/"组件": "page-head"[^\n]*"状态": "已处理"/.test(读(项目, "笔记/笔记清单.js")) && c7.stdout.includes("已重新打开 首页/page-head（修订 2）"), c7.text);
  const c8 = run(["notes", "reopen", 项目, "首页/page-head"]);
  check("notes reopen 一条待处理的：报错退出 1", c8.status === 1 && /本来就是待处理/.test(c8.text), c8.text);
  const 空 = path.join(WORK, "空项目");
  run(["new", 空, "--title", "空"]);
  const c9 = run(["notes", 空]);
  check("notes：项目里没有笔记时提示一句，退出码 0", c9.status === 0 && /还没有笔记/.test(c9.stdout), c9.text);

  /* ④ 画布：已处理的角标是 ✓、面板显示「✓ 已处理」（装了 Playwright 才跑） */
  const pw = require("./lib/playwright-avail.js").findPlaywright();
  if (!pw.ok) {
    console.log("跳过 画布验收：" + pw.提示);
  } else {
    /* 回到「content 待处理、page-head 已处理」给画布看 */
    run(["notes", "reopen", 项目, "首页/content", "--reason", "再改一版"]);
    run(["notes", "resolve", 项目, "首页/page-head", "--reply", "标题已改短"]);
    /* 真本地服务（lib/local-service.js，同 test-notes-edit）：画布的笔记区要靠它注入令牌才打开 */
    const svc = await require("./lib/local-service.js").startService(项目);
    const browser = await pw.mod.chromium.launch({ headless: true });
    const errors = [];
    try {
      const page = await (await browser.newContext({ viewport: { width: 1700, height: 1000 } })).newPage();
      page.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));
      await page.goto(svc.url + "/index.html", { waitUntil: "domcontentloaded" });
      await page.waitForSelector('#world .canvas-el[id^="page-"]', { timeout: 30000 });
      await page.waitForSelector('#world .note-badge-wrap[data-key="content"] .note-badge', { timeout: 30000 });
      await page.waitForSelector('#world .note-badge-wrap[data-key="page-head"] .note-badge', { timeout: 30000 });
      await page.waitForTimeout(2500);   /* 同 test-notes-edit：等页面桥接和首屏取景动画都停下来 */
      const 角标 = await page.evaluate(() => Array.from(document.querySelectorAll("#world .note-badge-wrap")).map((w) => ({
        key: w.dataset.key, 文: w.querySelector(".note-badge").textContent, 类: w.className,
      })));
      check("画布：已处理的笔记角标是绿色 ✓（is-resolved），待处理的还是数字",
        角标.some((b) => b.key === "page-head" && b.文 === "✓" && b.类.includes("is-resolved")) &&
          角标.some((b) => b.key === "content" && b.文 !== "✓" && !b.类.includes("is-resolved")), JSON.stringify(角标));
      check("画布：画出来的角标都在登记表里（没有只画出来、点不中的孤儿角标）",
        角标.length === await page.evaluate(() => window.画布笔记.badges().length), JSON.stringify(await page.evaluate(() => window.画布笔记.badges().map((b) => b.key))));
      await page.locator('#world .note-badge-wrap[data-key="page-head"] .note-badge-hit').first().click();
      await page.waitForSelector("#notePanel:not([hidden])", { timeout: 15000 });
      const 状态1 = await page.evaluate(() => { const el = document.querySelector("#notePanel .note-panel-state"); return { 隐: el.hidden, 文: el.textContent }; });
      check("画布：打开已处理的笔记，面板头部显示「✓ 已处理」", !状态1.隐 && 状态1.文 === "✓ 已处理", JSON.stringify(状态1));
      await page.locator('#world .note-badge-wrap[data-key="content"] .note-badge-hit').first().click();
      await page.waitForFunction(() => { const el = document.querySelector("#notePanel .note-panel-key"); return el && el.textContent.includes("content"); }, null, { timeout: 15000 });
      const 状态2 = await page.evaluate(() => document.querySelector("#notePanel .note-panel-state").hidden);
      check("画布：打开待处理的笔记，状态行不占位", 状态2 === true);
      check("画布：全程无脚本报错", errors.length === 0, errors.join(" | "));
    } finally {
      await browser.close();
      svc.kill();
    }
  }

  const failed = results.filter((r) => !r.ok);
  console.log("合计 " + results.length + " 条，通过 " + (results.length - failed.length) + "，失败 " + failed.length + "；输出在 " + WORK);
  process.exit(failed.length ? 1 : 0);
}
main().catch((err) => { console.error(err); process.exit(1); });
