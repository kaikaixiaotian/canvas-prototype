/* 笔记读写接口的自动化测试（不依赖 test-notes.js，自包含）。
   用法：node scripts/test-notes-api.js
   全部通过退出码 0，任何一条失败退出码 1。
   Playwright 只有「浏览器首发场景」一组用（可选项，装了才跑、没装该组记为跳过）：
   画布编辑界面报过「全新服务 + 浏览器加载页面后的第一发保存慢 / 偶发 500」，纯 HTTP
   复现不出来，所以要像真实使用那样先加载页面再发第一发（每轮全新副本 + 全新服务）。
   覆盖：
     单元    资源/笔记库.js：parseNote（模板样例、CRLF、BOM、坏结构、未知键）、keyToFileName、
             noteFileText 往返、formatPosition、saveNote（新建 / 更新 / 路径越界）、
             buildNotesManifest 金样、readNotes+buildNotesManifest 重建版库里的 笔记清单.js
             逐字节一致；scripts/lib/notes.js 和 笔记库.js 同源（委托，导出同一批函数）
     附件    POST /api/notes/attachment：七种类型（png/jpg/jpeg/gif/webp/svg/html）各存一个、
             存进去的字节和上传的一致；同内容重复上传复用同一个标识（盘上只有一份）；
             类型 / 内容对不上、类型不在白名单、解码超 5 MB、html 超 512 KB 都被拒
     保存    POST /api/notes/save：新笔记落盘（头部八个键齐全、修订 = 1）；再存修订 +1、
             修改变了、创建不变；名称 / 路径 / 位置给了就更新；正文清空文件还在、
             清单里没有这一条；组件 @page 和 /0/1 落对文件名；保存后下一次
             GET /笔记/笔记清单.js 拿到的就是新的
     清单    服务生成的 笔记/笔记清单.js 和 scripts/sync-index.js 在同一副本上重建的
             逐字节一致（sync 报告「内容没变，未重写」）；空正文不进清单；键顺序同金样
     拒绝    令牌不对 403（且不落回静态文件）；本地模式 Origin 不对 403；页面 带 .. / /
             / NUL、正文不是字符串、位置.w 负数 → 400（错误信息点名字段）；请求体超限 413
             （save 4 MB / attachment 8 MB，分块传输同样被挡）；GET /api/notes/save 405；
             GET /api/notes/export 不带令牌 403；未知 /api/notes/* 404
     导出    GET /api/notes/export：含全部 .md 和 _附件、不含 _同步、base64 解出来和磁盘一致
     线上    CANVAS_DATA_DIR 非空：GET / 200 且注入带 线上: true；模板笔记被复制进数据目录；
             保存落在数据目录而不是项目目录；/笔记/… 从数据目录读；带任意 Origin + 正确令牌
             能存、不带令牌 403；X-Forwarded-Proto/Host 都在且能核对时才比对（缺头 /
             逗号多值不比对，第一个值对不上 403）；换一个空数据目录重启后重新初始化；
             项目笔记没有清单时哨兵 .已初始化 保证重启不覆盖线上笔记；_同步 不进导出包
     复核    旧笔记头部损坏时保存被拒（500 + 原文保留，单元和 HTTP 各一条）；页面 / 组件
             拒半角冒号（NTFS 备用数据流）、名称 / 路径的冒号放行；正文 CRLF / CR 归一
             成 LF（单元 + HTTP）；用户手加的未知头部键保存后按原顺序保留
     重试    writeAtomic 改名遇占用的退避重试（注入 fs.renameSync 模拟：两次 EBUSY 后
             成功；一直 EPERM 到 3 秒上限抛错、目标不出现、临时文件清掉）；清单更新失败
             时保存整次报 500 不假装成功（HTTP 层注入：清单临时换成同名目录制造改名
             EPERM）；浏览器首发场景（≤3 轮全新服务 + 页面加载完的第一发保存）
   临时副本：assets/template 复制到临时目录（排除 out、.mimosa；目录可用环境变量
   CANVAS_NOTES_API_TMP 指定，缺省在系统临时目录），结束时删除。服务进程：自己起
   （--port <空闲端口> --no-browser）、按进程树结束、确认无残留。 */
"use strict";
const path = require("path");
const fs = require("fs");
const os = require("os");
const http = require("http");
const net = require("net");
const vm = require("vm");
const { spawn, spawnSync } = require("child_process");

const PROJ = path.resolve(__dirname, "..");
const TEMPLATE = path.join(PROJ, "assets", "template");
const SYNC_JS = path.join(PROJ, "scripts", "sync-index.js");
const TMP_ROOT = process.env.CANVAS_NOTES_API_TMP || path.join(os.tmpdir(), "canvas-notes-api-test");

/* Playwright 只给「浏览器首发场景」用（可选依赖）：画布编辑界面那边报过「全新服务 +
   浏览器加载页面后的第一发保存慢 / 偶发 500」，本机直连 HTTP 复现不出来（见文件尾说明），
   要像真实使用那样先让页面把 index.html、资源脚本、清单都加载完再发第一发。
   装了 playwright 就跑这组；没装只跳过这一组（依赖缺失不算产品缺陷）。 */
let chromium = null;
try { chromium = require(require.resolve("playwright", { paths: [PROJ, "C:/Users/90530/AppData/Roaming/npm/node_modules"] })).chromium; } catch (err) { chromium = null; }

/* ---------- 断言 ---------- */
const results = [];
function check(name, ok, detail) {
  results.push({ name, ok: !!ok });
  console.log((ok ? "通过 " : "失败 ") + name + (detail !== undefined && detail !== "" ? "  （" + String(detail).slice(0, 200) + "）" : ""));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- HTTP 小工具（每条请求独立连接，不复用被服务端销毁的 keep-alive） ---------- */
function httpReq(port, method, reqPath, headers, body) {
  return new Promise((resolve) => {
    const data = body === undefined || body === null ? null : (Buffer.isBuffer(body) ? body : Buffer.from(String(body), "utf8"));
    const req = http.request({ host: "127.0.0.1", port, method, path: reqPath, headers: headers || {}, timeout: 20000, agent: false }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, buf: Buffer.concat(chunks) }));
    });
    req.on("error", (err) => resolve({ error: err.code || String(err) }));
    req.on("timeout", () => { req.destroy(); resolve({ error: "timeout" }); });
    if (data) req.write(data);
    req.end();
  });
}
function jsonOf(r) {
  if (!r || r.error || !r.buf) return null;
  try { return JSON.parse(r.buf.toString("utf8")); } catch (err) { return null; }
}
function apiJson(port, method, reqPath, token, payload, extraHeaders) {
  const h = Object.assign({ "content-type": "application/json" }, extraHeaders || {});
  if (token !== undefined && token !== null) h["x-canvas-token"] = token;
  return httpReq(port, method, reqPath, h, payload === undefined || payload === null ? undefined : JSON.stringify(payload));
}
function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const p = srv.address().port;
      srv.close(() => resolve(p));
    });
  });
}

/* ---------- 服务进程：起、等、杀（进程树） ---------- */
async function startService(rootDir, env, tries) {
  const maxTries = tries || 3;
  const serviceJs = path.join(rootDir, "资源", "本地服务.js");
  if (!fs.existsSync(serviceJs)) return { proc: null, port: null, stderr: "副本里没有 资源/本地服务.js：" + rootDir };
  for (let i = 0; i < maxTries; i += 1) {
    const port = await getFreePort();
    const proc = spawn(process.execPath, [serviceJs, "--port", String(port), "--no-browser"], {
      cwd: rootDir,
      env: Object.assign({}, process.env, env || {}),
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stderr = "";
    proc.stderr.on("data", (d) => { stderr += d; });
    let ready = false;
    for (let t = 0; t < 100; t += 1) {
      if (proc.exitCode !== null) break;   /* 起来就退（多半端口被占） */
      const r = await httpReq(port, "GET", "/index.html");
      if (r.status === 200) { ready = true; break; }
      await sleep(150);
    }
    if (ready) return { proc, port, stderr };
    await killTree(proc);
    if (proc.exitCode !== null && proc.exitCode !== 1) {
      return { proc, port: null, stderr };   /* 不是端口占用（比如崩了），重试没意义 */
    }
  }
  return { proc: null, port: null, stderr: "重试 " + maxTries + " 次都没起来" };
}
async function killTree(proc) {
  if (!proc || proc.exitCode !== null) return true;
  if (process.platform === "win32") {
    await new Promise((resolve) => {
      const t = spawn("taskkill", ["/T", "/F", "/PID", String(proc.pid)], { stdio: "ignore" });
      t.on("exit", () => resolve(true));
      t.on("error", () => resolve(false));
    });
  } else {
    try { process.kill(-proc.pid, "SIGKILL"); } catch (err) { try { proc.kill("SIGKILL"); } catch (err2) { /* 已经没了 */ } }
  }
  return pidGone(proc.pid);
}
async function pidGone(pid) {
  for (let i = 0; i < 50; i += 1) {
    let alive = true;
    try { process.kill(pid, 0); } catch (err) { alive = false; }
    if (!alive) return true;
    await sleep(100);
  }
  return false;
}

/* ---------- 其它小工具 ---------- */
function copyTemplate(dest) {
  fs.cpSync(TEMPLATE, dest, {
    recursive: true,
    filter: (s) => {
      const rel = path.relative(TEMPLATE, s);
      if (!rel) return true;
      const segs = rel.split(path.sep);
      if (segs[0] === "out") return false;
      if (segs.some((x) => x === ".mimosa")) return false;
      return true;
    },
  });
}
function evalManifest(text) {
  const sandbox = { window: {} };
  vm.runInNewContext(text, sandbox);
  return sandbox.window.画布笔记清单;
}
function tokenFromPage(buf) {
  return (buf.toString("utf8").match(/令牌: "([^"]+)"/) || [])[1] || "";
}
function walkMd(rootDir) {
  const out = [];
  const walk = (dir, rel) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (err) { return; }
    for (const e of entries) {
      const r = rel ? rel + "/" + e.name : e.name;
      if (e.isDirectory()) {
        if (e.name.startsWith(".") || e.name.startsWith("_")) continue;
        walk(path.join(dir, e.name), r);
      } else if (e.isFile() && /\.md$/i.test(e.name) && !e.name.startsWith(".")) {
        out.push(r);
      }
    }
  };
  walk(rootDir, "");
  return out.sort();
}
/* 固定随机尾巴，同一次运行里内容唯一、跨运行不撞；每隔几个字节塞一个 NUL，
   贴近真实二进制文件（位图里的长度字段都是零字节） */
const RUN = Date.now().toString(36) + "-" + process.pid;
function bufWith(prefixBytes, extraLen) {
  const tail = Buffer.alloc(extraLen || 24);
  for (let i = 0; i < tail.length; i += 1) {
    tail[i] = i % 4 === 0 ? 0 : (RUN.charCodeAt(i % RUN.length) + i) % 256;
  }
  return Buffer.concat([Buffer.from(prefixBytes), tail]);
}
const FIXTURES = {
  png: bufWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 60),
  jpg: bufWith([0xff, 0xd8, 0xff, 0xe0], 50),
  jpeg: bufWith([0xff, 0xd8, 0xff, 0xe1], 48),
  gif: bufWith(Buffer.from("GIF89a", "latin1"), 40),
  webp: Buffer.concat([Buffer.from("RIFF\0\0\0\0WEBPVP8 ", "latin1"), bufWith([], 30)]),
  svg: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><!-- ' + RUN + ' --></svg>', "utf8"),
  html: Buffer.from("<p>片段" + RUN + "</p>", "utf8"),
};
const ATTACH_TYPES = ["png", "jpg", "jpeg", "gif", "webp", "svg", "html"];

/* ================================================================
   主流程
   ================================================================ */
async function main() {
  fs.mkdirSync(TMP_ROOT, { recursive: true });
  const session = fs.mkdtempSync(path.join(TMP_ROOT, "run-"));
  const copy1 = path.join(session, "local");      /* 本地模式副本 */
  const copy2 = path.join(session, "online");     /* 线上模式副本（项目目录） */
  const dataDir1 = path.join(session, "data1");   /* 线上数据目录（第一次起） */
  const dataDir2 = path.join(session, "data2");   /* 线上数据目录（空目录重启） */
  copyTemplate(copy1);
  copyTemplate(copy2);

  const lib = require(path.join(TEMPLATE, "资源", "笔记库.js"));
  const notesjs = require(path.join(PROJ, "scripts", "lib", "notes.js"));
  const manifestRel = path.join("笔记", "笔记清单.js");
  const manifestUrl = "/" + encodeURIComponent("笔记") + "/" + encodeURIComponent("笔记清单.js");

  try {
    /* ---------- 单元：笔记库.js ---------- */
    const btnNew = fs.readFileSync(path.join(TEMPLATE, "笔记", "示例页A", "btn-new.md"), "utf8");
    const parsed1 = lib.parseNote(btnNew);
    check("单元：parseNote 解析模板样例的头部", parsed1.头部.页面 === "示例页A" && parsed1.头部.组件 === "btn-new" &&
      parsed1.头部.修订 === "1" && parsed1.头部.位置 === "1258, 96 · 134×36" &&
      parsed1.头部.名称 === "示例页A › 新建成员按钮" && parsed1.警告.length === 0,
      JSON.stringify(parsed1.头部));
    check("单元：parseNote 对 CRLF / BOM 的结果和 LF 一致",
      JSON.stringify(lib.parseNote("\uFEFF" + btnNew.replace(/\n/g, "\r\n"))) === JSON.stringify(parsed1));
    const bad1 = lib.parseNote("没有头部\n正文");
    const bad2 = lib.parseNote("---\n页面: x\n正文没有第二个 ---");
    check("单元：parseNote 结构坏掉报错误和行号", !!bad1.错误 && bad1.行 === 1 && !!bad2.错误 && bad2.行 > 1,
      bad1.错误 + " / " + bad2.错误);
    const warnParsed = lib.parseNote("---\n页面: x\n组件: y\n奇怪键: z\n---\n\n正文");
    check("单元：parseNote 未知键给警告、已知键不警告",
      warnParsed.警告.length === 1 && warnParsed.警告[0].信息.includes("奇怪键"), JSON.stringify(warnParsed.警告));

    const keyCases = [
      ["@page", "页面"], ["/1/0/2", "1-0-2"], ["/0/1", "0-1"], ["//lead", "lead"],
      ["btn-new", "btn-new"], ["a b:c*d?e\"f<g>h|i", "a-b-c-d-e-f-g-h-i"],
      ["x".repeat(100), "x".repeat(80)],
    ];
    const keyBad = keyCases.filter(([k, v]) => lib.keyToFileName(k) !== v);
    check("单元：keyToFileName 各形态", keyBad.length === 0, JSON.stringify(keyBad));

    const pos = lib.formatPosition({ x: 1.4, y: 2.5, w: 3, h: 0 });
    check("单元：formatPosition 取整写法", pos === "1, 3 · 3×0", pos);
    const headSample = { 页面: "示例页A", 组件: "btn-x", 名称: "按钮", 路径: "A › btn-x", 位置: pos, 创建: "2026-12-13 09:00", 修改: "2026-12-13 09:30", 修订: 3 };
    const roundTrip = lib.parseNote(lib.noteFileText(headSample, "  正文一\n\n- 要点  "));
    check("单元：noteFileText → parseNote 往返",
      roundTrip.头部.组件 === "btn-x" && roundTrip.头部.位置 === pos && roundTrip.头部.修订 === "3" &&
      roundTrip.正文 === "正文一\n\n- 要点" && roundTrip.警告.length === 0,
      JSON.stringify(roundTrip.头部));
    const emptyBodyFile = lib.noteFileText(headSample, "   ");
    check("单元：空正文的文件文本（头部后只有空行，解析回空正文）",
      lib.parseNote(emptyBodyFile).正文 === "" && emptyBodyFile.endsWith("---\n\n"), JSON.stringify(emptyBodyFile.slice(-12)));

    const manifestGolden =
      '/* 笔记清单：自动生成，请勿手改。由「scripts/sync-index.js」生成于 T。 */\n' +
      'window.画布笔记清单 = {\n' +
      '  生成时间: "T",\n' +
      '  页面: {\n' +
      '    "示例页A": [\n' +
      '      { "组件": "shell", "文件": "笔记/示例页A/shell.md", "名称": "示例页A › 外壳", "路径": "示例页A › demo-shell", "修订": 1, "修改": "2026-12-11 10:20", "正文": "s" },\n' +
      '      { "组件": "btn-x", "文件": "笔记/示例页A/btn-x.md", "名称": "按钮", "路径": "A › btn-x", "修订": 3, "修改": "2026-12-13 09:30", "正文": "正文一\\n\\n- 要点" },\n' +
      '    ],\n' +
      '    "示例页B": [\n' +
      '      { "组件": "@page", "文件": "笔记/示例页B/页面.md", "名称": "整页", "路径": "整页", "修订": 9, "修改": "2026-12-13 08:00", "正文": "p" },\n' +
      '    ]\n' +
      '  }\n' +
      '};\n';
    const manifestSample = {
      "示例页B": [{ 组件: "@page", 文件: "笔记/示例页B/页面.md", 名称: "整页", 路径: "整页", 修订: 9, 修改: "2026-12-13 08:00", 正文: "p" }],
      "示例页A": [
        { 组件: "shell", 文件: "笔记/示例页A/shell.md", 名称: "示例页A › 外壳", 路径: "示例页A › demo-shell", 修订: 1, 修改: "2026-12-11 10:20", 正文: "s" },
        { 组件: "btn-x", 文件: "笔记/示例页A/btn-x.md", 名称: "按钮", 路径: "A › btn-x", 修订: 3, 修改: "2026-12-13 09:30", 正文: "正文一\n\n- 要点" },
      ],
    };
    check("单元：buildNotesManifest 金样（页面排序、条目顺序、键顺序、空页不出现）",
      lib.buildNotesManifest(manifestSample, "T") === manifestGolden,
      JSON.stringify(lib.buildNotesManifest(manifestSample, "T")));
    check("单元：空清单生成 页面: {}",
      lib.buildNotesManifest({}, "T").includes("  页面: {}\n") && lib.buildNotesManifest({ "空页": [] }, "T").includes("  页面: {}\n"));

    const committedManifest = fs.readFileSync(path.join(TEMPLATE, manifestRel), "utf8");
    const committedTs = (committedManifest.match(/生成时间: "([^"]+)"/) || [])[1];
    const rebuilt = lib.buildNotesManifest(lib.readNotes(TEMPLATE, lib.scanPages(TEMPLATE)).清单, committedTs);
    check("单元：readNotes + buildNotesManifest 用旧时间重建 = 版库里的 笔记清单.js（逐字节）",
      rebuilt === committedManifest, "长度 " + rebuilt.length + " vs " + committedManifest.length);

    /* saveNote 单元（在临时目录里，不经 HTTP） */
    const scratch = path.join(session, "scratch", "笔记");
    const s1 = lib.saveNote(scratch, { 页面: "页一", 组件: "btn-u", 正文: "第一版", 名称: "按钮U", 路径: "页一 › btn-u", 位置: { x: 5, y: 6, w: 7, h: 8 } });
    const s1Text = fs.readFileSync(path.join(scratch, "页一", "btn-u.md"), "utf8");
    const s1Parsed = lib.parseNote(s1Text);
    check("单元：saveNote 新建（修订 1、八个键齐全、正文落盘）",
      s1.修订 === 1 && s1.文件名 === "btn-u" &&
      ["页面", "组件", "名称", "路径", "位置", "创建", "修改", "修订"].every((k) => s1Parsed.头部[k] !== undefined) &&
      s1Parsed.正文 === "第一版" && s1Parsed.头部.位置 === "5, 6 · 7×8",
      s1Text.slice(0, 120));
    const s2 = lib.saveNote(scratch, { 页面: "页一", 组件: "btn-u", 正文: "第二版" });
    const s2Parsed = lib.parseNote(fs.readFileSync(path.join(scratch, "页一", "btn-u.md"), "utf8"));
    check("单元：saveNote 更新（修订 +1、创建不变、名称 / 路径 / 位置保留）",
      s2.修订 === 2 && s2Parsed.头部.创建 === s1Parsed.头部.创建 &&
      s2Parsed.头部.名称 === "按钮U" && s2Parsed.头部.路径 === "页一 › btn-u" && s2Parsed.头部.位置 === "5, 6 · 7×8" &&
      s2Parsed.正文 === "第二版", JSON.stringify(s2Parsed.头部));
    const s3 = lib.saveNote(scratch, { 页面: "页一", 组件: "@page", 正文: "" });
    check("单元：saveNote 空正文也写文件、@page 落 页面.md",
      s3.文件名 === "页面" && fs.existsSync(path.join(scratch, "页一", "页面.md")) &&
      lib.parseNote(fs.readFileSync(path.join(scratch, "页一", "页面.md"), "utf8")).正文 === "");
    let saveNoteThrew = false;
    try { lib.saveNote(scratch, { 页面: "..", 组件: "escape", 正文: "x" }); }
    catch (err) { saveNoteThrew = err.message.includes("笔记根"); }
    check("单元：saveNote 路径跑出笔记根直接抛错", saveNoteThrew);

    /* 头部损坏的旧文件：拒绝覆盖、原样保留（复核意见 1） */
    const brokenDir = path.join(session, "broken", "笔记");
    const brokenPath = path.join(brokenDir, "页一", "broken.md");
    const BROKEN_TEXT = "---\n页面: 页一\n组件: broken\n名称: 头部坏了\n正文在这里，删了闭合的 --- 之后就找不回来";
    fs.mkdirSync(path.dirname(brokenPath), { recursive: true });
    fs.writeFileSync(brokenPath, BROKEN_TEXT, "utf8");
    let brokenThrew = "";
    try { lib.saveNote(brokenDir, { 页面: "页一", 组件: "broken", 正文: "覆盖尝试" }); }
    catch (err) { brokenThrew = String(err.message); }
    check("单元：saveNote 遇到头部损坏的旧文件拒绝保存、原内容原样保留",
      brokenThrew.includes("头部解析失败") && fs.readFileSync(brokenPath, "utf8") === BROKEN_TEXT, brokenThrew.slice(0, 120));

    /* 正文 CRLF 归一成 LF、未知键按原顺序保留在修订后面（复核意见 4） */
    const extraPath = path.join(scratch, "页一", "extra.md");
    fs.writeFileSync(extraPath, [
      "---",
      "页面: 页一",
      "组件: extra",
      "名称: 附加键",
      "路径: 页一 › extra",
      "创建: 2026-01-01 08:00",
      "修订: 4",
      "颜色: 蓝",
      "标签: 重要",
      "修改: 2020-06-01 09:30",
      "---",
      "",
      "旧正文",
      "",
    ].join("\n"), "utf8");
    const extraSaved = lib.saveNote(scratch, { 页面: "页一", 组件: "extra", 正文: "第一行\r\n\r\n第二行\r第三行" });
    const extraText = fs.readFileSync(extraPath, "utf8");
    const extraParsed = lib.parseNote(extraText);
    check("单元：saveNote 正文 CRLF/CR 归一成 LF、修订 +1、创建保留",
      extraSaved.修订 === 5 && extraSaved.创建 === "2026-01-01 08:00" &&
      !extraText.includes("\r") && extraParsed.正文 === "第一行\n\n第二行\n第三行",
      JSON.stringify(extraParsed.正文) + " 含CR=" + extraText.includes("\r"));
    check("单元：saveNote 保留未知键且按原顺序跟在修订后面",
      extraParsed.头部["颜色"] === "蓝" && extraParsed.头部["标签"] === "重要" &&
      extraText.indexOf("修订: 5") < extraText.indexOf("颜色: 蓝") && extraText.indexOf("颜色: 蓝") < extraText.indexOf("标签: 重要") && extraText.indexOf("标签: 重要") < extraText.indexOf("\n---"),
      extraText.split("\n---")[0].split("修订: 5")[1]);

    /* 改名遇占用的退避重试（注入：把 fs.renameSync 前两次换成抛 EBUSY，重试逻辑走真的 40ms 延时） */
    const origRename = fs.renameSync;
    let ebusyLeft = 2;
    fs.renameSync = function patchedBusy(a, b) {
      if (ebusyLeft > 0) { ebusyLeft -= 1; const e = new Error("EBUSY: resource busy or locked, rename"); e.code = "EBUSY"; throw e; }
      return origRename.call(fs, a, b);
    };
    const retryT0 = Date.now();
    let retrySaved = null;
    let retryErr = "";
    try { retrySaved = lib.saveNote(scratch, { 页面: "页一", 组件: "n1-retry", 正文: "重试后成功" }); }
    catch (err) { retryErr = String((err && err.code) || err); }
    const retryWaited = Date.now() - retryT0;
    fs.renameSync = origRename;
    check("单元：writeAtomic 改名遇 EBUSY 退避重试（两次）后成功、内容正确",
      retrySaved && retrySaved.文件名 === "n1-retry" && ebusyLeft === 0 && retryWaited >= 70 &&
      lib.parseNote(fs.readFileSync(path.join(scratch, "页一", "n1-retry.md"), "utf8")).正文 === "重试后成功",
      "等了 " + retryWaited + "ms" + (retryErr ? "，err=" + retryErr : ""));

    /* 重试到底还不行（注入：一直 EPERM）→ 3 秒上限后抛 EPERM、目标不出现、临时文件清掉 */
    fs.renameSync = function patchedAlways() {
      const e = new Error("EPERM: operation not permitted, rename"); e.code = "EPERM"; throw e;
    };
    const capT0 = Date.now();
    let capErr = "";
    try { lib.saveNote(scratch, { 页面: "页一", 组件: "n1-cap", 正文: "永远占不到" }); }
    catch (err) { capErr = String((err && err.code) || err); }
    const capWaited = Date.now() - capT0;
    fs.renameSync = origRename;
    const leftoverTmp = fs.readdirSync(path.join(scratch, "页一")).filter((n) => n.includes(".tmp-"));
    check("单元：writeAtomic 重试到 3 秒上限后抛 EPERM、目标不出现、临时文件清掉",
      capErr === "EPERM" && capWaited >= 2900 && !fs.existsSync(path.join(scratch, "页一", "n1-cap.md")) && leftoverTmp.length === 0,
      "等了 " + capWaited + "ms，err=" + capErr + "，残留临时文件 " + leftoverTmp.length + " 个");

    /* notes.js 委托：同一批函数（没有第二份实现） */
    check("单元：scripts/lib/notes.js 和 资源/笔记库.js 同源（导出同一批函数 / 常量）",
      notesjs.parseNote === lib.parseNote && notesjs.keyToFileName === lib.keyToFileName &&
      notesjs.buildNotesManifest === lib.buildNotesManifest && notesjs.readNotes !== undefined &&
      notesjs.KNOWN_KEYS === lib.KNOWN_KEYS && notesjs.ENTRY_KEYS === lib.ENTRY_KEYS);
    const doubleParsed = notesjs.parseNote(btnNew);
    check("单元：notes.js 委托后解析模板样例结果一致", JSON.stringify(doubleParsed) === JSON.stringify(parsed1));

    /* ---------- 本地模式服务 ---------- */
    const local = await startService(copy1);
    if (!local.port) {
      check("本地服务能启动", false, local.stderr || "启动失败");
      throw new Error("本地服务起不来，后续用例无法执行");
    }
    check("本地服务能启动（--port 指定空闲端口）", true, "端口 " + local.port);
    try {
      const idx = await httpReq(local.port, "GET", "/index.html");
      const token = tokenFromPage(idx.buf);
      check("本地：GET /index.html 200 且注入令牌", idx.status === 200 && !!token);
      check("本地：注入没有 线上: true（本地模式不带这个字段）", idx.buf.toString("utf8").indexOf("线上") === -1);
      const ping = await apiJson(local.port, "POST", "/api/ping", token, undefined, { "x-canvas-client": "t1" });
      check("本地：/api/ping 正常令牌 204（报活不受影响）", ping.status === 204, "status=" + ping.status);
      const manifest0 = await httpReq(local.port, "GET", manifestUrl);
      const templateManifest = fs.readFileSync(path.join(TEMPLATE, manifestRel), "utf8");
      check("本地：GET /笔记/笔记清单.js = 模板原样（还没保存过）",
        manifest0.status === 200 && manifest0.buf.toString("utf8") === templateManifest);

      /* ---- 附件 ---- */
      const attachDir = path.join(copy1, "笔记", "_附件");
      const savedAttach = {};
      for (const t of ATTACH_TYPES) {
        const data = FIXTURES[t].toString("base64");
        const r = jsonOf(await apiJson(local.port, "POST", "/api/notes/attachment", token, { "类型": t, "数据": data }));
        const onDisk = r && r.ok ? fs.readFileSync(path.join(copy1, "笔记", r.文件)) : null;
        savedAttach[t] = r;
        check("附件：" + t + " 存进去、字节一致、命名 _附件/<标识16hex>." + t,
          r && r.ok && /^[0-9a-f]{16}$/.test(r.标识) && r.文件 === "_附件/" + r.标识 + "." + t &&
          onDisk && onDisk.equals(FIXTURES[t]),
          JSON.stringify(r));
      }
      const again = jsonOf(await apiJson(local.port, "POST", "/api/notes/attachment", token, { "类型": "png", "数据": FIXTURES.png.toString("base64") }));
      const dupCount = fs.existsSync(attachDir) ? fs.readdirSync(attachDir).filter((n) => n.startsWith(again.标识 + ".")).length : -1;
      check("附件：同内容重复上传复用同一个标识、盘上只有一份",
        again.ok && again.标识 === savedAttach.png.标识 && again.文件 === savedAttach.png.文件 && dupCount === 1,
        JSON.stringify(again) + " 盘上 " + dupCount + " 份");
      const mismatch1 = await apiJson(local.port, "POST", "/api/notes/attachment", token, { "类型": "png", "数据": FIXTURES.gif.toString("base64") });
      const mismatch2 = await apiJson(local.port, "POST", "/api/notes/attachment", token, { "类型": "html", "数据": FIXTURES.png.toString("base64") });
      const mismatch3 = await apiJson(local.port, "POST", "/api/notes/attachment", token, { "类型": "svg", "数据": FIXTURES.png.toString("base64") });
      check("附件：类型和内容对不上被拒（png 收 gif / html 收 png / svg 收二进制）",
        mismatch1.status === 400 && mismatch2.status === 400 && mismatch3.status === 400,
        mismatch1.status + "/" + mismatch2.status + "/" + mismatch3.status);
      const badType = await apiJson(local.port, "POST", "/api/notes/attachment", token, { "类型": "bmp", "数据": FIXTURES.png.toString("base64") });
      check("附件：类型不在白名单被拒（bmp）", badType.status === 400 && jsonOf(badType).错误.includes("类型"), "status=" + badType.status);
      const bigPng = bufWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 5 * 1024 * 1024 + 100);
      const tooBig = await apiJson(local.port, "POST", "/api/notes/attachment", token, { "类型": "png", "数据": bigPng.toString("base64") });
      check("附件：解码后超过 5 MB 被拒（413，服务不坏）", tooBig.status === 413, "status=" + tooBig.status);
      const bigHtml = Buffer.from("<p>" + "字".repeat(600 * 1024) + "</p>", "utf8");
      const htmlBig = await apiJson(local.port, "POST", "/api/notes/attachment", token, { "类型": "html", "数据": bigHtml.toString("base64") });
      check("附件：html 超过 512 KB 被拒（413）", htmlBig.status === 413, "status=" + htmlBig.status);
      const badB64 = await apiJson(local.port, "POST", "/api/notes/attachment", token, { "类型": "png", "数据": "不是base64###" });
      check("附件：数据不是合法 base64 被拒（400）", badB64.status === 400, "status=" + badB64.status);
      const still1 = await httpReq(local.port, "GET", "/index.html");
      check("附件：被拒之后服务还活着", still1.status === 200);

      /* ---- 保存 ---- */
      const pageAUrl = "/" + encodeURIComponent("笔记") + "/" + encodeURIComponent("示例页A");
      const save = async (payload) => apiJson(local.port, "POST", "/api/notes/save", token, payload);
      const v1 = jsonOf(await save({
        "页面": "示例页A", "组件": "n1-btn-" + RUN, "正文": "第一版",
        "名称": "示例页A › 接口测试", "路径": "示例页A › n1 › 接口测试", "位置": { x: 10.4, y: 20.6, w: 30, h: 40 },
      }));
      const v1File = path.join(copy1, "笔记", "示例页A", "n1-btn-" + RUN + ".md");
      const v1Parsed = fs.existsSync(v1File) ? lib.parseNote(fs.readFileSync(v1File, "utf8")) : null;
      check("保存：新笔记 200、文件出现、修订 = 1、响应格式对",
        v1 && v1.ok && v1.文件 === "笔记/示例页A/n1-btn-" + RUN + ".md" && v1.修订 === 1 &&
        /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(v1.修改) && fs.existsSync(v1File), JSON.stringify(v1));
      check("保存：头部八个键齐全、位置取整成头部写法",
        v1Parsed && ["页面", "组件", "名称", "路径", "位置", "创建", "修改", "修订"].every((k) => v1Parsed.头部[k] !== undefined) &&
        v1Parsed.头部.位置 === "10, 21 · 30×40" && v1Parsed.正文 === "第一版", JSON.stringify(v1Parsed && v1Parsed.头部));
      const createdV1 = v1Parsed.头部.创建;

      /* 把盘上文件的 修改 拨回一个旧时刻（修改只有分钟精度，同一分钟内比不出「变了」），
         顺路塞两个用户手加的未知键，再存一次断言 修改 变了、未知键被保留（复核意见 4） */
      const oldHeader = Object.assign({}, v1Parsed.头部, { 修改: "2020-01-02 03:04", 修订: 1 });
      fs.writeFileSync(v1File, lib.noteFileText(oldHeader, v1Parsed.正文, [["评审人", "甲"], ["颜色", "蓝"]]), "utf8");
      const v2 = jsonOf(await save({ "页面": "示例页A", "组件": "n1-btn-" + RUN, "正文": "第二版" }));
      const v2Parsed = lib.parseNote(fs.readFileSync(v1File, "utf8"));
      check("保存：再存修订 = 2、修改变了、创建不变、名称 / 路径 / 位置保留、未知键跟着保留",
        v2 && v2.ok && v2.修订 === 2 && v2Parsed.头部.修改 !== "2020-01-02 03:04" &&
        v2Parsed.头部.创建 === createdV1 && v2Parsed.头部.名称 === "示例页A › 接口测试" &&
        v2Parsed.正文 === "第二版" && v2Parsed.头部["评审人"] === "甲" && v2Parsed.头部["颜色"] === "蓝",
        JSON.stringify(v2Parsed.头部));

      /* 保存后同一进程里下一次 GET 清单就是新的 */
      const m1 = evalManifest((await httpReq(local.port, "GET", manifestUrl)).buf.toString("utf8"));
      const entryA = m1 && m1.页面 && m1.页面["示例页A"] ? m1.页面["示例页A"].find((e) => e.组件 === "n1-btn-" + RUN) : null;
      check("保存：清单立刻能用（下一次 GET 就带新条目、正文是新值）",
        !!entryA && entryA.正文 === "第二版" && entryA.修订 === 2, JSON.stringify(entryA));

      const v3 = jsonOf(await save({
        "页面": "示例页A", "组件": "n1-btn-" + RUN, "正文": "第二版",
        "名称": "示例页A › 新名称", "路径": "示例页A › 新路径", "位置": { x: 111, y: 222, w: 333, h: 44 },
      }));
      const v3Parsed = lib.parseNote(fs.readFileSync(v1File, "utf8"));
      check("保存：给了名称 / 路径 / 位置就更新（修订 3）",
        v3 && v3.ok && v3.修订 === 3 && v3Parsed.头部.名称 === "示例页A › 新名称" &&
        v3Parsed.头部.路径 === "示例页A › 新路径" && v3Parsed.头部.位置 === "111, 222 · 333×44",
        JSON.stringify(v3Parsed.头部));

      const v4 = jsonOf(await save({ "页面": "示例页A", "组件": "n1-btn-" + RUN, "正文": "" }));
      const v4Parsed = lib.parseNote(fs.readFileSync(v1File, "utf8"));
      const m2 = evalManifest((await httpReq(local.port, "GET", manifestUrl)).buf.toString("utf8"));
      const goneA = m2 && m2.页面 && m2.页面["示例页A"] ? m2.页面["示例页A"].some((e) => e.组件 === "n1-btn-" + RUN) : false;
      check("保存：正文清空 → 文件还在、正文为空、修订继续 +1、清单里没有这一条",
        v4 && v4.ok && fs.existsSync(v1File) && v4Parsed.正文 === "" && v4.修订 === 4 && !goneA,
        "修订 " + (v4 && v4.修订) + " 清单里还有=" + goneA);

      const v5 = jsonOf(await save({ "页面": "示例页B", "组件": "@page", "正文": "整页备注（接口写入）" }));
      const v5File = path.join(copy1, "笔记", "示例页B", "页面.md");
      const v5Parsed = fs.existsSync(v5File) ? lib.parseNote(fs.readFileSync(v5File, "utf8")) : null;
      check("保存：组件 @page → 文件 页面.md、头部组件还是 @page",
        v5 && v5.ok && v5.文件 === "笔记/示例页B/页面.md" && v5Parsed && v5Parsed.头部.组件 === "@page" &&
        v5Parsed.正文 === "整页备注（接口写入）", JSON.stringify(v5 && v5.文件));
      const v6 = jsonOf(await save({ "页面": "示例页B", "组件": "/0/1", "正文": "自动路径组件的笔记" }));
      const v6File = path.join(copy1, "笔记", "示例页B", "0-1.md");
      check("保存：组件 /0/1 → 文件 0-1.md", v6 && v6.ok && v6.文件 === "笔记/示例页B/0-1.md" && fs.existsSync(v6File),
        JSON.stringify(v6 && v6.文件));
      const saveRespList = v6 && v6.清单 && v6.清单.页面 && Array.isArray(v6.清单.页面["示例页B"]);
      check("保存：响应带清单对象（window.画布笔记清单 的结构）",
        saveRespList && typeof v6.清单.生成时间 === "string", JSON.stringify(v6 && Object.keys(v6.清单 || {})));

      /* 旧文件头部损坏：接口回 500、原文保留（复核意见 1，走 HTTP） */
      const corruptRel = path.join("示例页B", "n1-broken.md");
      const corruptPath = path.join(copy1, "笔记", corruptRel);
      const CORRUPT_TEXT = "---\n页面: 示例页B\n组件: n1-broken\n名称: 坏头部的笔记\n这篇正文很重要但没有闭合的 ---";
      fs.writeFileSync(corruptPath, CORRUPT_TEXT, "utf8");
      const brokenSave = await save({ "页面": "示例页B", "组件": "n1-broken", "正文": "接口覆盖尝试" });
      check("保存：旧文件头部损坏 → 500、提示修头部、原内容原样保留",
        brokenSave.status === 500 && jsonOf(brokenSave).错误.includes("头部解析失败") &&
        fs.readFileSync(corruptPath, "utf8") === CORRUPT_TEXT,
        brokenSave.status + "：" + (jsonOf(brokenSave) || {}).错误);

      /* 页面 / 组件带半角冒号：拒（NTFS 备用数据流）；名称 / 路径带冒号：放行（复核意见 2） */
      const colonPage = await save({ "页面": "C:", "组件": "k", "正文": "b" });
      const colonKey = await save({ "页面": "示例页A", "组件": "a:b", "正文": "b" });
      check("拒绝：页面 / 组件带半角冒号 → 400 且点名冒号",
        colonPage.status === 400 && jsonOf(colonPage).错误.includes("冒号") &&
        colonKey.status === 400 && jsonOf(colonKey).错误.includes("冒号"),
        colonPage.status + "：" + jsonOf(colonPage).错误 + " / " + colonKey.status + "：" + jsonOf(colonKey).错误);
      const colonName = jsonOf(await save({
        "页面": "示例页A", "组件": "n1-colon-" + RUN, "正文": "名称里带半角冒号的笔记",
        "名称": "评审: 意见", "路径": "示例页A › 评审: 意见",
      }));
      const colonNameParsed = fs.existsSync(path.join(copy1, "笔记", "示例页A", "n1-colon-" + RUN + ".md"))
        ? lib.parseNote(fs.readFileSync(path.join(copy1, "笔记", "示例页A", "n1-colon-" + RUN + ".md"), "utf8")) : null;
      check("保存：名称 / 路径里的冒号放行（只是头部记录文本，往返一致）",
        colonName && colonName.ok && colonNameParsed && colonNameParsed.头部.名称 === "评审: 意见" &&
        colonNameParsed.头部.路径 === "示例页A › 评审: 意见",
        JSON.stringify(colonNameParsed && colonNameParsed.头部));

      /* 正文带 CRLF / CR：文件里归一成 LF、清单里是 LF（复核意见 4，走 HTTP） */
      const crlfComp = "n1-crlf-" + RUN;
      const crlfSave = jsonOf(await save({ "页面": "示例页A", "组件": crlfComp, "正文": "第一行\r\n\r\n第二行\r第三行" }));
      const crlfFile = path.join(copy1, "笔记", "示例页A", crlfComp + ".md");
      const crlfOnDisk = fs.existsSync(crlfFile) ? fs.readFileSync(crlfFile) : null;
      const crlfManifest = evalManifest((await httpReq(local.port, "GET", manifestUrl)).buf.toString("utf8"));
      const crlfEntry = crlfManifest.页面["示例页A"] ? crlfManifest.页面["示例页A"].find((e) => e.组件 === crlfComp) : null;
      check("保存：正文 CRLF/CR 落盘归一成 LF、清单里是 LF",
        crlfSave && crlfSave.ok && crlfOnDisk && !crlfOnDisk.includes(13) &&
        crlfEntry && crlfEntry.正文 === "第一行\n\n第二行\n第三行",
        "含CR=" + (crlfOnDisk ? crlfOnDisk.includes(13) : "-") + " 清单正文=" + JSON.stringify(crlfEntry && crlfEntry.正文));

      /* ---- 拒绝 ---- */
      const wrongTok = await apiJson(local.port, "POST", "/api/notes/save", "wrong-token", { "页面": "示例页A", "组件": "x", "正文": "y" });
      check("拒绝：令牌不对 → 403，回 JSON 而不是静态文件",
        wrongTok.status === 403 && (wrongTok.headers["content-type"] || "").includes("application/json"), "status=" + wrongTok.status);
      const badOrigin2 = await apiJson(local.port, "POST", "/api/notes/save", token, { "页面": "示例页A", "组件": "x", "正文": "y" }, { origin: "http://127.0.0.1:1" });
      check("拒绝：本地模式 Origin 不对 → 403", badOrigin2.status === 403, "status=" + badOrigin2.status);
      const rPage1 = await save({ "页面": "../x", "组件": "k", "正文": "b" });
      const rPage2 = await save({ "页面": "a/b", "组件": "k", "正文": "b" });
      const rPage3 = await save({ "页面": "a\u0000b", "组件": "k", "正文": "b" });
      const rPage4 = await save({ "组件": "k", "正文": "b" });
      check("拒绝：页面 ../x、带 /、带 NUL、缺失 → 400 且错误信息点名「页面」",
        rPage1.status === 400 && rPage2.status === 400 && rPage3.status === 400 && rPage4.status === 400 &&
        jsonOf(rPage1).错误.includes("页面") && jsonOf(rPage4).错误.includes("页面"),
        rPage1.status + "/" + rPage2.status + "/" + rPage3.status + "/" + rPage4.status + "：" + jsonOf(rPage1).错误);
      const rBody = await save({ "页面": "示例页A", "组件": "k", "正文": 123 });
      check("拒绝：正文不是字符串 → 400 且点名「正文」", rBody.status === 400 && jsonOf(rBody).错误.includes("正文"),
        "status=" + rBody.status);
      const rPos = await save({ "页面": "示例页A", "组件": "k", "正文": "b", "位置": { x: 0, y: 0, w: -1, h: 0 } });
      check("拒绝：位置.w 是负数 → 400 且点名「位置.w」", rPos.status === 400 && jsonOf(rPos).错误.includes("位置.w"),
        "status=" + rPos.status + "：" + jsonOf(rPos).错误);
      const rLongBody = await save({ "页面": "示例页A", "组件": "k", "正文": "长".repeat(1024 * 1024 + 10) });
      check("拒绝：正文超过 1 MB → 400", rLongBody.status === 400, "status=" + rLongBody.status);
      const bigSaveBody = JSON.stringify({ "页面": "示例页A", "组件": "k", "正文": "x", "垫": "y".repeat(4 * 1024 * 1024 + 200) });
      const save413b = await httpReq(local.port, "POST", "/api/notes/save", { "content-type": "application/json", "x-canvas-token": token }, bigSaveBody);
      check("拒绝：save 请求体超 4 MB → 413", save413b.status === 413, "status=" + save413b.status);
      const bigAttachBody = JSON.stringify({ "类型": "png", "数据": "A".repeat(8 * 1024 * 1024 + 200) });
      const attach413 = await httpReq(local.port, "POST", "/api/notes/attachment", { "content-type": "application/json", "x-canvas-token": token }, bigAttachBody);
      check("拒绝：attachment 请求体超 8 MB → 413", attach413.status === 413, "status=" + attach413.status);
      /* 分块传输（无 content-length）走累加计数那条判断：先发一半（没到上限），再发剩余越限 */
      const half = Buffer.from(JSON.stringify({ "页面": "示例页A", "组件": "k", "正文": "x", "垫": "y".repeat(2 * 1024 * 1024) }), "utf8");
      const chunk413 = await new Promise((resolve) => {
        const req = http.request({
          host: "127.0.0.1", port: local.port, method: "POST", path: "/api/notes/save",
          headers: { "content-type": "application/json", "x-canvas-token": token, "transfer-encoding": "chunked" },
          timeout: 20000, agent: false,
        }, (res) => {
          const cs = [];
          res.on("data", (c) => cs.push(c));
          res.on("end", () => resolve({ status: res.statusCode }));
        });
        req.on("error", (err) => resolve({ error: err.code || String(err) }));
        req.write(half);
        setTimeout(() => {
          req.write(half);
          req.end();
        }, 300);
      });
      check("拒绝：分块传输累计超 4 MB → 413", chunk413.status === 413, JSON.stringify(chunk413));
      const badJson = await httpReq(local.port, "POST", "/api/notes/save", { "content-type": "application/json", "x-canvas-token": token }, "{坏掉的json");
      check("拒绝：请求体不是 JSON → 400", badJson.status === 400, "status=" + badJson.status);
      const getSave = await httpReq(local.port, "GET", "/api/notes/save", { "x-canvas-token": token });
      check("拒绝：GET /api/notes/save → 405", getSave.status === 405, "status=" + getSave.status);
      const exportNoTok = await httpReq(local.port, "GET", "/api/notes/export");
      check("拒绝：GET /api/notes/export 不带令牌 → 403", exportNoTok.status === 403, "status=" + exportNoTok.status);
      const unknownApi = await apiJson(local.port, "POST", "/api/notes/" + encodeURIComponent("什么"), token, {});
      check("拒绝：未知的 /api/notes/* → 404（不落回静态文件）", unknownApi.status === 404, "status=" + unknownApi.status);
      const still2 = await httpReq(local.port, "GET", "/index.html");
      check("拒绝：一连串坏请求之后服务还活着", still2.status === 200);

      /* ---- 导出 ---- */
      const syncDir = path.join(copy1, "笔记", "_同步", "基线");
      fs.mkdirSync(syncDir, { recursive: true });
      fs.writeFileSync(path.join(syncDir, "x.md"), "线上基线，不该出现在导出包里\n", "utf8");
      const exp = jsonOf(await httpReq(local.port, "GET", "/api/notes/export", { "x-canvas-token": token }));
      const diskMd = walkMd(path.join(copy1, "笔记"));
      const expFiles = exp && exp.ok ? exp.笔记.map((e) => e.文件).sort() : [];
      const diskSet = new Set(diskMd);
      const expSet = new Set(expFiles);
      const sameSet = diskMd.length === expFiles.length && diskMd.every((f) => expSet.has(f));
      const textsOk = exp && exp.ok ? exp.笔记.every((e) => e.文本 === fs.readFileSync(path.join(copy1, "笔记", e.文件), "utf8").replace(/^\uFEFF/, "")) : false;
      const attachOnDisk = fs.existsSync(attachDir) ? fs.readdirSync(attachDir) : [];
      const expAttach = exp && exp.ok ? exp.附件 : [];
      const attachOk = expAttach.length === attachOnDisk.length && expAttach.every((a) => {
        const onDisk = fs.readFileSync(path.join(attachDir, a.标识 + "." + a.类型));
        return Buffer.from(a.数据, "base64").equals(onDisk);
      });
      check("导出：含全部 .md（和磁盘一一对应）、文本一致",
        exp && exp.ok && sameSet && textsOk, "盘上 " + diskMd.length + " 个，包里 " + expFiles.length + " 个");
      check("导出：不含 _同步 下的文件", exp && exp.ok && expFiles.every((f) => !f.includes("_同步")));
      check("导出：附件和 _附件 目录一一对应、base64 解出来和磁盘一致", attachOk,
        "包里 " + expAttach.length + " 个，盘上 " + attachOnDisk.length + " 个");

      /* ---- 清单：和 sync-index 逐字节一致 ---- */
      const manifestPath = path.join(copy1, manifestRel);
      const before = fs.readFileSync(manifestPath, "utf8");
      const syncRun = spawnSync(process.execPath, [SYNC_JS, copy1], { encoding: "utf8" });
      const after = fs.readFileSync(manifestPath, "utf8");
      check("清单：服务生成的清单和 sync-index 重建的逐字节一致（没被重写）",
        syncRun.status === 0 && before === after, "sync 退出码 " + syncRun.status + (before !== after ? "（内容变了）" : ""));
      check("清单：sync-index 报告这份清单「内容没变，未重写」", syncRun.stdout.includes("笔记/笔记清单.js（内容没变，未重写"),
        (syncRun.stdout.match(/.*笔记清单\.js.*/) || [""])[0].trim());
      const m3 = evalManifest(after);
      const emptyGone = !m3.页面["示例页A"].some((e) => e.组件 === "n1-btn-" + RUN);
      const keysOk = m3.页面["示例页A"].every((e) => JSON.stringify(Object.keys(e)) === JSON.stringify(["组件", "文件", "名称", "路径", "修订", "修改", "正文"]));
      check("清单：空正文不进清单、条目键顺序和约定一致", emptyGone && keysOk);

      /* 清单那一步失败 → 整次 500 带说明、不假装成功（复核：把清单换成同名目录制造
         改名 EPERM，服务端退避重试到 3 秒上限后报错；这轮约 3 秒）。 */
      const manifestFile = path.join(copy1, manifestRel);
      fs.renameSync(manifestFile, manifestFile + ".bak");
      fs.mkdirSync(manifestFile);
      const staleSave = await save({ "页面": "示例页A", "组件": "n1-stale-" + RUN, "正文": "清单更新失败的这一发" });
      const staleFile = path.join(copy1, "笔记", "示例页A", "n1-stale-" + RUN + ".md");
      const staleOnDisk = fs.existsSync(staleFile) ? lib.parseNote(fs.readFileSync(staleFile, "utf8")) : null;
      check("保存：清单更新失败 → 整次 500 且错误带「清单」、笔记文件已写入（不报成功）",
        staleSave.status === 500 && jsonOf(staleSave).错误.includes("清单") &&
        staleOnDisk && staleOnDisk.正文 === "清单更新失败的这一发" && staleOnDisk.头部.修订 === "1",
        staleSave.status + "：" + (jsonOf(staleSave) || {}).错误);
      fs.rmSync(manifestFile, { recursive: true, force: true });
      fs.renameSync(manifestFile + ".bak", manifestFile);

      const localPort = local.port;
      const localProc = local.proc;
      const killed = await killTree(localProc);
      const gone = await pidGone(localProc.pid);
      check("本地服务进程按树结束、无残留", killed && gone, "PID " + localProc.pid);
      const afterKill = await httpReq(localPort, "GET", "/index.html");
      check("本地服务停止后端口不再响应", !!afterKill.error, afterKill.error || "仍有响应");

      /* ---------- 线上模式 ---------- */
      const online = await startService(copy2, { CANVAS_DATA_DIR: dataDir1, CANVAS_HOST: "127.0.0.1" });
      if (!online.port) {
        check("线上服务能启动", false, online.stderr || "启动失败");
        throw new Error("线上服务起不来");
      }
      check("线上服务能启动（CANVAS_DATA_DIR + CANVAS_HOST=127.0.0.1）", true, "端口 " + online.port);
      try {
        const oidx = await httpReq(online.port, "GET", "/");
        const otext = oidx.buf.toString("utf8");
        const otoken = tokenFromPage(oidx.buf);
        check("线上：GET / 200 且注入带 线上: true",
          oidx.status === 200 && otext.includes("线上: true") && !!otoken, "status=" + oidx.status);
        check("线上：数据目录里被复制了模板笔记（清单 + 页面文件夹 + 哨兵 .已初始化）",
          fs.existsSync(path.join(dataDir1, manifestRel)) && fs.existsSync(path.join(dataDir1, "笔记", "示例页A", "btn-new.md")) &&
          fs.existsSync(path.join(dataDir1, "笔记", ".已初始化")));
        const projManifestBefore = fs.readFileSync(path.join(copy2, manifestRel), "utf8");
        /* 附件上传到线上（落在数据目录），再 GET 它 */
        const oa = jsonOf(await apiJson(online.port, "POST", "/api/notes/attachment", otoken, { "类型": "png", "数据": FIXTURES.png.toString("base64") }, { origin: "https://any.example" }));
        check("线上：带任意 Origin + 正确令牌能传附件，文件落在数据目录",
          oa && oa.ok && fs.existsSync(path.join(dataDir1, "笔记", oa.文件)) &&
          !fs.existsSync(path.join(copy2, "笔记", "_附件", oa.标识 + ".png")), JSON.stringify(oa));
        const oaGet = await httpReq(online.port, "GET", "/" + encodeURIComponent("笔记") + "/" + encodeURIComponent("_附件") + "/" + oa.标识 + ".png");
        check("线上：GET /笔记/_附件/… 从数据目录读出来（字节一致）", oaGet.status === 200 && oaGet.buf.equals(FIXTURES.png));
        const osave = jsonOf(await apiJson(online.port, "POST", "/api/notes/save", otoken, {
          "页面": "示例页A", "组件": "online-" + RUN, "正文": "线上保存的一条", "名称": "线上测试", "位置": { x: 1, y: 2, w: 3, h: 4 },
        }, { origin: "https://any.example" }));
        const onlineFile = path.join(dataDir1, "笔记", "示例页A", "online-" + RUN + ".md");
        check("线上：保存成功、文件落在数据目录而不是项目目录",
          osave && osave.ok && fs.existsSync(onlineFile) && !fs.existsSync(path.join(copy2, "笔记", "示例页A", "online-" + RUN + ".md")),
          JSON.stringify(osave && osave.文件));
        const oManifestText = (await httpReq(online.port, "GET", manifestUrl)).buf.toString("utf8");
        check("线上：GET /笔记/笔记清单.js 是数据目录里的（带新保存的条目）",
          oManifestText.includes("online-" + RUN), "长度 " + oManifestText.length);
        const projManifestAfter = fs.readFileSync(path.join(copy2, manifestRel), "utf8");
        check("线上：项目目录的笔记清单没被线上保存动过", projManifestAfter === projManifestBefore);
        const oNoTok = await httpReq(online.port, "GET", "/api/notes/export");
        check("线上：export 不带令牌 → 403", oNoTok.status === 403, "status=" + oNoTok.status);
        fs.mkdirSync(path.join(dataDir1, "笔记", "_同步", "基线"), { recursive: true });
        fs.writeFileSync(path.join(dataDir1, "笔记", "_同步", "基线", "y.md"), "线上基线\n", "utf8");
        const oexp = jsonOf(await httpReq(online.port, "GET", "/api/notes/export", { "x-canvas-token": otoken, origin: "https://any.example" }));
        check("线上：任意 Origin + 令牌能导出、包里不含 _同步",
          oexp && oexp.ok && oexp.笔记.every((e) => !e.文件.includes("_同步")) &&
          oexp.笔记.some((e) => e.文件 === "示例页A/online-" + RUN + ".md"),
          "包里 " + (oexp ? oexp.笔记.length : "-") + " 个 .md");
        const fwdOk = await httpReq(online.port, "GET", "/api/notes/export", {
          "x-canvas-token": otoken, origin: "https://site.example",
          "x-forwarded-proto": "https", "x-forwarded-host": "site.example",
        });
        const fwdBad = await httpReq(online.port, "GET", "/api/notes/export", {
          "x-canvas-token": otoken, origin: "https://site.example",
          "x-forwarded-proto": "https", "x-forwarded-host": "other.example",
        });
        check("线上：两个 X-Forwarded 头都在且能核对时才比对（不等 → 403）",
          fwdOk.status === 200 && fwdBad.status === 403, fwdOk.status + "/" + fwdBad.status);
        /* 真实代理可能只传其中一个头，或 Host 是逗号多值：这些情况不比对 Origin，
           令牌对就能存（复核意见 5） */
        const savePayload = { "页面": "示例页A", "组件": "online-fwd", "正文": "转发头变体" };
        const fwdHostOnly = await apiJson(online.port, "POST", "/api/notes/save", otoken, savePayload, {
          origin: "https://site.example", "x-forwarded-host": "site.example",
        });
        const fwdProtoOnly = await apiJson(online.port, "POST", "/api/notes/save", otoken, savePayload, {
          origin: "https://site.example", "x-forwarded-proto": "https",
        });
        const fwdMultiHost = await apiJson(online.port, "POST", "/api/notes/save", otoken, savePayload, {
          origin: "https://site.example", "x-forwarded-proto": "https", "x-forwarded-host": "site.example, inner.example:8443",
        });
        check("线上：只带 X-Forwarded-Host / 只带 Proto / Host 逗号多值，正确令牌都能存",
          fwdHostOnly.status === 200 && fwdProtoOnly.status === 200 && fwdMultiHost.status === 200,
          fwdHostOnly.status + "/" + fwdProtoOnly.status + "/" + fwdMultiHost.status);
        const fwdHostBadMulti = await apiJson(online.port, "POST", "/api/notes/save", otoken, savePayload, {
          origin: "https://evil.example", "x-forwarded-proto": "https", "x-forwarded-host": "site.example, inner.example",
        });
        check("线上：逗号多值取第一个值核对，第一个对不上仍 403", fwdHostBadMulti.status === 403, "status=" + fwdHostBadMulti.status);
        const oLocalOrigin = await apiJson(online.port, "POST", "/api/notes/save", "wrong", { "页面": "示例页A", "组件": "k", "正文": "b" }, { origin: "https://any.example" });
        check("线上：令牌不对照样 403（Origin 只认令牌）", oLocalOrigin.status === 403, "status=" + oLocalOrigin.status);
      } finally {
        const ok1 = await killTree(online.proc);
        check("线上服务进程按树结束、无残留", ok1 && await pidGone(online.proc.pid), "PID " + online.proc.pid);
      }

      /* 换一个空的数据目录重启：重新初始化 */
      const online2 = await startService(copy2, { CANVAS_DATA_DIR: dataDir2, CANVAS_HOST: "127.0.0.1" });
      if (online2.port) {
        const reinit = fs.existsSync(path.join(dataDir2, manifestRel)) && fs.existsSync(path.join(dataDir2, "笔记", "示例页A", "btn-new.md"));
        const oidx2 = await httpReq(online2.port, "GET", "/");
        check("线上：换一个空数据目录重启后重新初始化（模板笔记复制过去、GET / 200）",
          reinit && oidx2.status === 200 && oidx2.buf.toString("utf8").includes("线上: true"),
          "清单在=" + fs.existsSync(path.join(dataDir2, manifestRel)));
        await killTree(online2.proc);
        await pidGone(online2.proc.pid);
      } else {
        check("线上：换一个空数据目录重启后重新初始化", false, online2.stderr || "起不来");
      }

      /* 项目自带笔记没有清单：首次照常复制并写哨兵；重启有哨兵就不再复制，
         线上笔记不会被覆盖（复核意见 3） */
      const copy3 = path.join(session, "online-nomanifest");
      copyTemplate(copy3);
      fs.rmSync(path.join(copy3, manifestRel), { force: true });
      const dataDir3 = path.join(session, "data3");
      const on3a = await startService(copy3, { CANVAS_DATA_DIR: dataDir3, CANVAS_HOST: "127.0.0.1" });
      if (on3a.port) {
        const markerFile = path.join(dataDir3, "笔记", "示例页A", "btn-new.md");
        const copied3 = fs.existsSync(markerFile);
        const sentinel3 = fs.existsSync(path.join(dataDir3, "笔记", ".已初始化"));
        fs.appendFileSync(markerFile, "\n线上改过的一行-MARKER-" + RUN + "\n", "utf8");
        await killTree(on3a.proc);
        await pidGone(on3a.proc.pid);
        const on3b = await startService(copy3, { CANVAS_DATA_DIR: dataDir3, CANVAS_HOST: "127.0.0.1" });
        const survived = !!(on3b.port && fs.readFileSync(markerFile, "utf8").includes("MARKER-" + RUN));
        const projUntouched = !fs.readFileSync(path.join(copy3, "笔记", "示例页A", "btn-new.md"), "utf8").includes("MARKER-" + RUN);
        const idx3 = on3b.port ? await httpReq(on3b.port, "GET", "/") : { status: 0 };
        check("线上：项目笔记没有清单 → 首次照常复制并写哨兵；重启哨兵挡住再复制、线上笔记不被覆盖",
          copied3 && sentinel3 && survived && projUntouched && idx3.status === 200,
          "复制=" + copied3 + " 哨兵=" + sentinel3 + " 重启保留=" + survived + " 项目未动=" + projUntouched + " GET /=" + idx3.status);
        if (on3b.port) { await killTree(on3b.proc); await pidGone(on3b.proc.pid); }
      } else {
        check("线上：项目笔记没有清单时哨兵防覆盖", false, on3a.stderr || "起不来");
      }

      /* ---------- 浏览器首发场景（≤3 轮）----------
         全新副本 + 全新服务，无头 Chromium 打开画布、等页面把清单和引擎都加载完
         （和真实使用一致），然后立刻发第一发保存：断言不是 500、清单立刻带上。 */
      if (!chromium) {
        check("浏览器首发场景跳过（找不到 playwright）", true, "依赖缺失，这组没跑；npm install playwright 后再跑");
      } else {
        const browser = await chromium.launch({ headless: true });
        try {
          for (let i = 1; i <= 3; i += 1) {
            const copyB = path.join(session, "browser-" + i);
            copyTemplate(copyB);
            const svcB = await startService(copyB);
            if (!svcB.port) {
              check("浏览器：全新服务能启动（第 " + i + " 轮）", false, svcB.stderr || "启动失败");
              continue;
            }
            try {
              const page = await browser.newPage();
              const loadT0 = Date.now();
              await page.goto("http://127.0.0.1:" + svcB.port + "/index.html", { waitUntil: "load", timeout: 30000 });
              await page.waitForFunction("window.画布本地服务 && window.画布笔记清单 && window.画布引擎", { timeout: 30000 });
              await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
              const tokenB = await page.evaluate("window.画布本地服务.令牌");
              const first = await page.evaluate(async (t) => {
                const t0 = performance.now();
                const r = await fetch("/api/notes/save", {
                  method: "POST",
                  headers: { "content-type": "application/json", "x-canvas-token": t },
                  body: JSON.stringify({ "页面": "示例页A", "组件": "browser-first", "正文": "浏览器加载完的第一发保存" }),
                });
                const text = await r.text();
                return { status: r.status, ms: Math.round(performance.now() - t0), body: text.slice(0, 220) };
              }, tokenB);
              const manifestB = (await httpReq(svcB.port, "GET", manifestUrl)).buf.toString("utf8");
              check("浏览器：全新服务 + 页面加载完的第一发保存 200、清单立刻带上（第 " + i + " 轮）",
                first.status === 200 && manifestB.includes("browser-first"),
                "第一发 " + first.status + " " + first.ms + "ms，页面加载 " + (Date.now() - loadT0) + "ms" +
                (first.status !== 200 ? "，响应：" + first.body : ""));
              await page.close();
            } finally {
              await killTree(svcB.proc);
              await pidGone(svcB.proc.pid);
            }
            try { fs.rmSync(copyB, { recursive: true, force: true }); } catch (err) { /* 删不掉就算了 */ }
          }
        } finally {
          try { await browser.close(); } catch (err) { /* 已经没了 */ }
        }
      }
    } finally {
      /* 兜底清理：上面任何一步抛错也把进程收掉 */
      if (local && local.proc && local.proc.exitCode === null) await killTree(local.proc);
    }
  } finally {
    /* 汇总 */
    const failed = results.filter((r) => !r.ok);
    console.log("");
    console.log("汇总：通过 " + (results.length - failed.length) + " / " + results.length + "，失败 " + failed.length);
    if (failed.length) {
      for (const f of failed) console.log("  失败：" + f.name);
      console.log("临时目录保留供排查：" + session);
      process.exitCode = 1;
      return;
    }
    try { fs.rmSync(session, { recursive: true, force: true }); } catch (err) { /* 删不掉就算了 */ }
    if (process.exitCode) process.exitCode = 0;
  }
}

main().catch((err) => {
  console.error("测试脚本本身出错：" + (err && err.stack ? err.stack : err));
  process.exitCode = 1;
});
