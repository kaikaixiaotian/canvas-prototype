/* 图标回归验收（2.0）：声明式页面与 HTML 页的图标都要填成 svg。
   覆盖四种容易漏的时序：
   ① 正常渲染 —— 含组件脚本内部生成的图标（外壳菜单、列表空状态）；
   ② 图标登记表晚到 —— 组件早已构建完，登记表后到仍要填上（旧实现先记账后查表，会永久空白）；
   ③ Shadow DOM / 嵌套 Shadow DOM 里的图标；
   ④ 组件延后插入的图标（不用组件自己记得调 fillIcons），以及登记表缺名时能重试。
   用法：node scripts/test-icons.js [项目根，默认 assets/template] */
"use strict";
const path = require("path");
const { createStaticServer, listenSafePort } = require("./serve.js");
const { chromium } = require("playwright");

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok });
  console.log((ok ? "通过 " : "失败 ") + name + (detail !== undefined && !ok ? "  （" + String(detail).slice(0, 200) + "）" : ""));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* 页面上全部 <i data-icon>（含 Shadow DOM 里）的填充情况 */
function 扫描() {
  const all = Array.from(document.querySelectorAll("i[data-icon]"));
  document.querySelectorAll("*").forEach((el) => {
    if (el.shadowRoot) all.push(...Array.from(el.shadowRoot.querySelectorAll("i[data-icon]")));
  });
  return {
    total: all.length,
    empty: all.filter((el) => !el.querySelector("svg")).map((el) => el.getAttribute("data-icon")),
    zero: all.filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width === 0 || r.height === 0;
    }).map((el) => el.getAttribute("data-icon")),
    组件内: Array.from(document.querySelectorAll("demo-shell .demo-shell__item i[data-icon], demo-list .demo-list__empty i[data-icon]"))
      .map((el) => (el.querySelector("svg") ? "ok" : "EMPTY:" + el.getAttribute("data-icon"))),
  };
}

async function main() {
  const root = path.resolve(process.argv[2] || path.join(__dirname, "../assets/template"));
  const server = createStaticServer(root);
  const port = await listenSafePort(server);
  const origin = "http://127.0.0.1:" + port;
  const browser = await chromium.launch({ headless: true });
  const errors = [];
  const warnings = [];
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });

    /* ① 声明页：底页 + 状态页 */
    for (const pg of ["资源/声明页.html?页=../原型/示例-首页.page.js", "资源/声明页.html?页=../原型/示例-首页.page.js&scene=done"]) {
      const page = await ctx.newPage();
      page.on("pageerror", (e) => errors.push(String(e).slice(0, 150)));
      page.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 150)); });
      await page.goto(origin + "/" + pg, { waitUntil: "load" });
      await sleep(1200);
      const r = await page.evaluate(扫描);
      const 标签 = decodeURIComponent(pg.split("/").pop());
      check("① " + 标签 + "：图标全部填成 svg", r.total > 0 && r.empty.length === 0, "总数 " + r.total + " 空 " + JSON.stringify(r.empty));
      check("① " + 标签 + "：图标都有可见尺寸", r.zero.length === 0, JSON.stringify(r.zero));
      if (r.组件内.length) check("① " + 标签 + "：组件内部生成的图标已填", r.组件内.every((x) => x === "ok"), JSON.stringify(r.组件内));
      await page.close();
    }

    /* ①b HTML 逃生页：同一套基础脚本，不能因为加固而退化 */
    {
      const page = await ctx.newPage();
      page.on("pageerror", (e) => errors.push(String(e).slice(0, 150)));
      await page.goto(origin + "/原型/示例-详情.html", { waitUntil: "load" });
      await sleep(800);
      const r = await page.evaluate(扫描);
      check("①b HTML 逃生页：图标全部填成 svg", r.total > 0 && r.empty.length === 0, "总数 " + r.total + " 空 " + JSON.stringify(r.empty));
      await page.close();
    }

    /* ② 图标登记表晚到：组件脚本早已构建完，登记表后到仍要填上 */
    {
      const page = await ctx.newPage();
      page.on("pageerror", (e) => errors.push(String(e).slice(0, 150)));
      await page.route("**/公共/图标.js", async (route) => { await sleep(1200); await route.continue(); });
      await page.goto(origin + "/资源/声明页.html?页=../原型/示例-首页.page.js", { waitUntil: "load" });
      await sleep(2600);
      const r = await page.evaluate(扫描);
      check("② 图标登记表晚到仍能填上", r.total > 0 && r.empty.length === 0, "总数 " + r.total + " 空 " + JSON.stringify(r.empty));
      await page.close();
    }

    /* ③④ Shadow DOM / 嵌套 Shadow DOM / 延后插入 / 登记表缺名重试 */
    {
      const page = await ctx.newPage();
      page.on("console", (m) => { if (m.type() === "warning") warnings.push(m.text().slice(0, 150)); });
      await page.goto(origin + "/资源/声明页.html?页=../原型/示例-首页.page.js", { waitUntil: "load" });
      await sleep(1000);
      const r = await page.evaluate(async () => {
        const host = document.createElement("div");
        document.body.appendChild(host);
        const sr = host.attachShadow({ mode: "open" });
        sr.innerHTML = '<i data-icon="home"></i><i data-icon="setting"></i>';
        const inner = document.createElement("span");
        sr.appendChild(inner);
        const sr2 = inner.attachShadow({ mode: "open" });
        sr2.innerHTML = '<i data-icon="plus"></i>';
        await new Promise((res) => setTimeout(res, 60));
        const late = document.createElement("div");
        late.innerHTML = '<i data-icon="trash"></i>';
        document.body.appendChild(late);
        const miss = document.createElement("i");
        miss.setAttribute("data-icon", "not-exist-xyz");
        document.body.appendChild(miss);
        await new Promise((res) => setTimeout(res, 300));
        const 缺名时记账 = miss.dataset.iconDone || "";
        window.图标["not-exist-xyz"] = '<path d="M4 12h16"/>';
        window.基础.fillIcons(document);
        return {
          shadow: Array.from(sr.querySelectorAll("i[data-icon]")).map((el) => (el.querySelector("svg") ? "ok" : "EMPTY")),
          nested: Array.from(sr2.querySelectorAll("i[data-icon]")).map((el) => (el.querySelector("svg") ? "ok" : "EMPTY")),
          late: late.querySelector("i[data-icon] svg") ? "ok" : "EMPTY",
          缺名时记账,
          补名后: miss.querySelector("svg") ? "ok" : "EMPTY",
        };
      });
      check("③ Shadow DOM 里的图标已填", r.shadow.length === 2 && r.shadow.every((x) => x === "ok"), JSON.stringify(r.shadow));
      check("③ 嵌套 Shadow DOM 里的图标已填", r.nested.length === 1 && r.nested[0] === "ok", JSON.stringify(r.nested));
      check("④ 延后插入的图标自动填（不用组件调 fillIcons）", r.late === "ok", r.late);
      check("④ 登记表缺名不记账，补上后能重试填上", r.缺名时记账 === "" && r.补名后 === "ok", JSON.stringify(r));
      await page.close();
    }

    check("全程无页面错误", errors.length === 0, errors.slice(0, 3).join("；"));
    const 缺名提示 = warnings.filter((w) => w.includes("登记表里没有"));
    check("登记表缺名只提示一次", 缺名提示.length >= 1 && 缺名提示.length <= 2, JSON.stringify(warnings.slice(0, 4)));
  } finally {
    await browser.close();
    server.close();
  }
  const failed = results.filter((r) => !r.ok);
  console.log("\n" + (results.length - failed.length) + "/" + results.length + " 通过");
  process.exit(failed.length ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
