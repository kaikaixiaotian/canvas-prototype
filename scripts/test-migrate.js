/* 转换验收（2.3）：.page.js → HTML 的 2 号迁移。
   查：
   ① 渲染不变——评测基线里的每个页面（含 ?scene= 状态页）先用 资源/声明页.html 渲染截图，升级转换后再截一次，逐字节相同；
   ② 路径改写——清单、路由表、笔记头部里的 .page.js 换成 .html（带 ?scene= 的保留参数），别的内容一字不动；
   ③ 幂等——转换过的项目再升级是「无需升级」；认不出的页面放进「跳过」、原文件不动；
   ④ 换行符——CRLF 的页面转出来还是 CRLF。
   用法：node scripts/test-migrate.js   （截图留在 out/test-migrate-<pid>/） */
"use strict";
const fs = require("fs");
const path = require("path");
const { createStaticServer, listenSafePort } = require("./serve.js");
const { chromium } = require("playwright");
const up = require("./lib/upgrade.js");
const mig = require("./lib/migrations.js");
const convert = require("./lib/page-convert.js");
const ev = require("./eval/run.js");

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok });
  console.log((ok ? "通过 " : "失败 ") + name + (detail !== undefined && !ok ? "  （" + String(detail).slice(0, 400) + "）" : ""));
}
const BASELINE = path.resolve(__dirname, "eval/baseline");
const CASES = path.resolve(__dirname, "eval/cases");

/* 目标必须落在 base 目录里面 */
function under(base, rel) {
  const root = path.resolve(base);
  const abs = path.resolve(root, rel);
  if (abs !== root && !abs.startsWith(root + path.sep)) throw new Error("路径越出目录：" + rel);
  return abs;
}
const 读 = (base, rel) => fs.readFileSync(under(base, rel), "utf8");
const 写 = (base, rel, text) => fs.writeFileSync(under(base, rel), text);

function cases() {
  return fs.readdirSync(CASES).filter((f) => f.endsWith(".json")).sort()
    .map((f) => JSON.parse(fs.readFileSync(path.join(CASES, f), "utf8")))
    .filter((c) => c.基线)
    .map((c) => {
      const start = c.起点 && c.起点.类型 === "存量项目" && c.起点.基线 ? String(c.起点.基线) : "";
      return { id: c.编号, layers: [start, c.基线].filter(Boolean).map((n) => under(BASELINE, n)) };
    });
}

/* 收走 CLI 的输出（materialize 里会打印「已创建项目」） */
async function quiet(fn) {
  const keep = { log: console.log, error: console.error };
  console.log = () => {}; console.error = () => {};
  try { return await fn(); } finally { console.log = keep.log; console.error = keep.error; }
}

async function main() {
  const out = path.resolve(__dirname, "../out", "test-migrate-" + process.pid);
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  let 张数 = 0;
  const 不同 = [];
  const 认不出 = [];
  try {
    for (const c of cases()) {
      const root = under(out, c.id);
      await quiet(() => ev.materialize(c.layers, root, { 迁移: false }));
      const 原型 = under(root, "原型");
      const pages = fs.readdirSync(原型).filter((n) => n.endsWith(".page.js")).sort();
      const 项 = [];
      for (const n of pages) {
        const def = convert.读取页面(fs.readFileSync(under(原型, n), "utf8"));
        if (!def.ok) { 认不出.push(c.id + " " + n + "：" + def.错误); continue; }
        const 尺寸 = String(def.值.尺寸 || "1440x900").toLowerCase().split("x");
        项.push({ n, w: Number(尺寸[0]) || 1440, h: Number(尺寸[1]) || 900, states: Object.keys(def.值.状态 || {}), before: {} });
      }
      const shot = async (url, p) => {
        const server = createStaticServer(root);
        const port = await listenSafePort(server);
        const ctx = await browser.newContext({ viewport: { width: p.w, height: p.h } });
        const page = await ctx.newPage();
        page.on("pageerror", (e) => 不同.push(c.id + " 脚本报错：" + String(e).slice(0, 120)));
        await page.goto("http://127.0.0.1:" + port + "/" + url, { waitUntil: "load" });
        await page.waitForTimeout(800);
        const buf = await page.screenshot();
        await ctx.close();
        server.close();
        return buf;
      };
      for (const p of 项) {
        for (const st of ["", ...p.states]) {
          p.before[st] = await shot("资源/声明页.html?页=../原型/" + encodeURIComponent(p.n) + (st ? "&scene=" + st : ""), p);
        }
      }
      /* new 建的项目版本戳记着全部迁移都跑过了；这里当成 2.2 的存量项目：只跑过 1 号 */
      写(root, "引擎版本.js", 'window.引擎版本 = { 技能: "2.2.2", 迁移: [1] };\n');
      const r = up.run(root);
      const m2 = r.迁移结果.find((m) => m.编号 === 2);
      check(c.id + "：2 号迁移执行，页数 " + 项.length + "，没有跳过", !!m2 && m2.改了.length >= 项.length * 2 && m2.跳过.length === 0, JSON.stringify(m2));
      check(c.id + "：.page.js 全部转成了 .html", fs.readdirSync(原型).every((n) => !n.endsWith(".page.js")));
      check(c.id + "：删掉的 .page.js 先进了备份目录（升级框架按「检测」清单先备份再执行）",
        !!r.备份目录 && pages.every((n) => fs.existsSync(under(r.备份目录, "原型/" + n))), String(r.备份目录) + " " + pages.join("|"));
      for (const p of 项) {
        for (const st of ["", ...p.states]) {
          张数 += 1;
          const label = c.id + " " + p.n.replace(/\.page\.js$/, "") + (st ? "@" + st : "");
          const after = await shot("原型/" + encodeURIComponent(p.n.replace(/\.page\.js$/, ".html")) + (st ? "?scene=" + st : ""), p);
          if (after.equals(p.before[st])) fs.writeFileSync(under(out, label.replace(/[^\w\u4e00-\u9fa5.@-]/g, "_") + ".png"), after);
          else 不同.push(label);
        }
      }
      check(c.id + "：再升级是「无需升级」（幂等）", up.run(root).说明 === "已是新引擎，无需升级");
    }
  } finally {
    await browser.close();
  }
  check("评测基线的每个页面（含状态页）转换前后截图逐字节相同：" + 张数 + " 张", 不同.length === 0 && 张数 >= 15, 不同.join(" | "));
  check("评测基线里的 .page.js 都认得出", 认不出.length === 0, 认不出.join(" | "));

  /* ② 路径改写：只动路径文字 */
  const 清单 = "window.画布清单 = {\n  标题: 't',\n  流程框: [{ 名称: 'f', 页面: [\n" +
    "    // 示例：文件: '原型/提交申请.page.js'（注释里也换，无害）\n" +
    "    { 文件: '原型/提交申请.page.js', 名称: '提交申请', 箭头: '审批' },\n" +
    "    { 文件: \"原型/申请进度-手机.page.js?scene=done\", 名称: '进度' },\n" +
    "    { 文件: '原型/详情.html', 名称: '详情' },\n  ] }],\n};\n";
  const 清单2 = mig.改写引号里的页面路径(清单);
  check("清单：引号里的 .page.js 换成 .html，?scene= 保留，其余不动",
    清单2.indexOf("'原型/提交申请.html', 名称") !== -1 && 清单2.indexOf("\"原型/申请进度-手机.html?scene=done\"") !== -1 &&
    清单2.split("\n").length === 清单.split("\n").length && 清单2.indexOf("'原型/详情.html'") !== -1, 清单2);
  const 路由 = 'window.路由 = {\n  "home": { 到: "../资源/声明页.html?页=../原型/菜单.page.js", 文字: "首页" },\n' +
    "  'done': { 到: '../资源/声明页.html?页=../原型/申请进度-手机.page.js&scene=done', 文字: '完成' },\n" +
    '  "detail": { 到: "../原型/详情.html", 文字: "详情" },\n};\n';
  const 路由2 = mig.改写引号里的页面路径(mig.改写路由(路由));
  check("路由：经渲染壳的地址换成直达 .html，scene 参数保留",
    路由2.indexOf('到: "../原型/菜单.html"') !== -1 && 路由2.indexOf("到: '../原型/申请进度-手机.html?scene=done'") !== -1 &&
      路由2.indexOf('到: "../原型/详情.html"') !== -1 && 路由2.indexOf("声明页.html") === -1, 路由2);
  const 笔记 = "页面: 申请进度-手机\n组件: steps\n卡片: 原型/申请进度-手机.page.js?scene=done\n\n正文里提到 原型/a.page.js 不动\n";
  const 笔记2 = mig.改写笔记卡片(笔记);
  check("笔记：只改「卡片:」那一行", 笔记2 === "页面: 申请进度-手机\n组件: steps\n卡片: 原型/申请进度-手机.html?scene=done\n\n正文里提到 原型/a.page.js 不动\n", JSON.stringify(笔记2));

  /* ③ 认不出的页面跳过；④ CRLF 保留 */
  const 跳过项目 = under(out, "跳过");
  fs.mkdirSync(under(跳过项目, "原型"), { recursive: true });
  写(跳过项目, "index.html", "<html></html>");
  写(跳过项目, "原型/坏.page.js", "window.画布页面 = { 名称: 'x', 根: { 标签: 'div', 文本: (() => 1)() } };\n");
  写(跳过项目, "原型/旧.page.js", "window.画布页面 = { 名称: '旧', 根: { 标签: 'p', 文本: 'a < b & c' } };\r\n");
  写(跳过项目, "原型/旧.html", "<html><body>同名</body></html>");
  写(跳过项目, "原型/好.page.js", "window.画布页面 = { 名称: '好', 尺寸: '390x844', 根: { 标签: 'p', 文本: 'a < b & c' } };\r\n");
  const 计划 = mig.页面迁移计划(跳过项目);
  check("认不出的、同名 .html 已存在的：放进跳过，不转",
    计划.跳过.length === 2 && 计划.转换.length === 1 && 计划.转换[0].源 === "原型/好.page.js", JSON.stringify(计划.跳过));
  const 转 = mig.转换一页(跳过项目, "好.page.js");
  check("文本转义正确、CRLF 的页面转出来还是 CRLF、尺寸写进 data-page-size",
    转.ok && 转.文本.indexOf("<p>a &lt; b &amp; c</p>") !== -1 && 转.文本.indexOf("\r\n") !== -1 && 转.文本.indexOf('data-page-size="390x844"') !== -1, 转.ok ? 转.文本.slice(0, 200) : 转.原因);
  const 执行 = mig.MIGRATIONS.find((m) => m.id === 2).执行(跳过项目);
  check("执行：只转认得出的那页；跳过的两页原文件还在",
    执行.改了.join() === "原型/好.html,原型/好.page.js" && fs.existsSync(under(跳过项目, "原型/坏.page.js")) && fs.existsSync(under(跳过项目, "原型/旧.page.js")) && !fs.existsSync(under(跳过项目, "原型/好.page.js")),
    JSON.stringify(执行));
  check("没有 .page.js 的项目：2 号迁移什么都不做", mig.页面迁移计划(under(out, cases()[0].id)).改了.length === 0);

  const failed = results.filter((x) => !x.ok);
  console.log("\n转换验收：" + results.length + " 项，失败 " + failed.length + "；产物在 " + out);
  process.exit(failed.length ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
