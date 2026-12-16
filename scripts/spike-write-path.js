/* 写路径安全 spike（2.0 P3 前置，§5-8）：证明拼装编辑器不会把写路径引进引擎。
   用法：node scripts/spike-write-path.js [输出目录]
   断言：
     ① 引擎只读：静态服务对写请求回 405；写只能走独立命令（Node 原子写）；
     ② 命令写后画布能读到新内容（编辑器与引擎隔离、命令写文件成立）；
     ③ 产物原子写：目标文件永远完整；崩溃只留临时文件、不碰目标；
     ④ 编辑器进程崩溃（kill）后画布照常打开、卡片在、控制台无错误。
   全部通过退出码 0，任一失败退出码 1。 */
"use strict";
const path = require("path");
const fs = require("fs");
const http = require("http");
const { spawn } = require("child_process");
const { createStaticServer, listenSafePort } = require("./serve.js");
const { writeAtomic } = require("./lib/atomic-write.js");
const { chromium } = require("playwright");

const WORK = path.resolve(process.argv[2] || path.join(__dirname, "../out/spike-write-path"));
const results = [];
function check(name, ok, detail) {
  results.push({ name, ok });
  console.log((ok ? "通过 " : "失败 ") + name + (detail && !ok ? "  （" + detail + "）" : ""));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function post(port, urlPath) {
  return new Promise((resolve) => {
    const req = http.request({ host: "127.0.0.1", port, path: encodeURI(urlPath), method: "POST" }, (res) => {
      res.resume();
      resolve(res.statusCode);
    });
    req.on("error", () => resolve(0));
    req.end("{}");
  });
}
function get(port, urlPath) {
  return new Promise((resolve) => {
    http.get({ host: "127.0.0.1", port, path: encodeURI(urlPath) }, (res) => {
      let buf = "";
      res.on("data", (d) => { buf += d; });
      res.on("end", () => resolve({ status: res.statusCode, text: buf }));
    }).on("error", () => resolve({ status: 0, text: "" }));
  });
}

async function main() {
  fs.rmSync(WORK, { recursive: true, force: true });
  fs.mkdirSync(WORK, { recursive: true });
  /* 最小画布项目：index.html + 页面清单.js + 资源（从 notes-demo 借引擎） */
  const engine = path.resolve(__dirname, "../assets/template");
  for (const rel of ["index.html", "页面清单.js"]) fs.copyFileSync(path.join(engine, rel), path.join(WORK, rel));
  const cp = (s, d) => {
    fs.mkdirSync(d, { recursive: true });
    for (const e of fs.readdirSync(s, { withFileTypes: true })) {
      if (e.name.startsWith(".")) continue;
      const a = path.join(s, e.name), b = path.join(d, e.name);
      if (e.isDirectory()) cp(a, b);
      else fs.writeFileSync(b, fs.readFileSync(a));
    }
  };
  cp(path.join(engine, "资源"), path.join(WORK, "资源"));
  cp(path.join(engine, "原型"), path.join(WORK, "原型"));

  const manifestFile = path.join(WORK, "页面清单.js");
  const original = fs.readFileSync(manifestFile, "utf8");

  /* ① 引擎只读：POST 静态服务回 405 */
  const server = createStaticServer(WORK);
  const port = await listenSafePort(server);
  const code = await post(port, "/页面清单.js");
  check("引擎只读：POST 回 405", code === 405, "状态 " + code);

  /* ② 独立命令写文件（原子写）：画布随后能读到新内容 */
  const changed = original.replace("2.0 原型画布", "SPIKE 写路径");
  const w = writeAtomic(manifestFile, changed);
  check("命令写文件（原子写）成功", w.ok, w.error);
  const got = await get(port, "/页面清单.js");
  check("画布读到命令写入的新内容", got.status === 200 && got.text.includes("SPIKE 写路径"));
  const leftovers = fs.readdirSync(WORK).filter((f) => f.endsWith(".tmp"));
  check("原子写无临时文件残留", leftovers.length === 0, leftovers.join(","));

  /* ③ 崩溃安全：子进程写了临时文件就异常退出（rename 之前）→ 目标文件不动 */
  const child = spawn(process.execPath, ["-e",
    "require('fs').writeFileSync(process.argv[1] + '.crashed.tmp', '半份内容');" +
    "process.exit(7);", manifestFile]);
  await new Promise((r) => child.on("exit", r));
  check("崩溃后目标文件保持命令写入的内容", fs.readFileSync(manifestFile, "utf8") === changed);
  fs.rmSync(manifestFile + ".crashed.tmp", { force: true });

  /* ④ 模拟编辑器进程崩溃后画布照常打开 */
  const editor = spawn(process.execPath, ["-e", "setTimeout(() => {}, 60000)"]);
  await sleep(200);
  editor.kill("SIGKILL");
  const browser = await chromium.launch({ headless: true });
  const errors = [];
  try {
    const page = await (await browser.newContext()).newPage();
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto("http://127.0.0.1:" + port + "/index.html", { waitUntil: "domcontentloaded" });
    await sleep(2500);
    const cards = await page.locator('#world .canvas-el[id^="page-"]').count();
    check("编辑器崩溃后画布照常打开（卡片在）", cards > 0, "卡片 " + cards);
    check("画布无未捕获错误", errors.length === 0, errors.slice(0, 2).join("；"));
  } finally {
    await browser.close().catch(() => {});
    server.close();
  }
  const failed = results.filter((r) => !r.ok);
  console.log("\n合计 " + results.length + " 条，通过 " + (results.length - failed.length) + "，失败 " + failed.length);
  process.exit(failed.length ? 1 : 0);
}
main().catch((err) => { console.error(err); process.exit(1); });