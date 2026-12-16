/* 画布原型项目自带的本地服务（只读静态服务 + 浏览器报活）：浏览器工具打不开 file://，
   笔记区、画布导出这些功能也要求页面跑在 http 下。启动方式：
   - 双击项目根的启动器：主形式 <文件夹名>.vbs（后台运行，不出现命令窗，自动打开浏览器，
     关闭浏览器的画布标签后服务自动退出；输出写进 %TEMP%\canvas-prototype-service.log，
     由环境变量 CANVAS_SERVICE_LOG 传入本文件）；回退 <文件夹名>.bat（带命令窗，关窗即停）。
     两种启动器都由 scripts/sync-index.js 生成。
   - 或本文件直接用 node 运行：
     node 资源/本地服务.js [--open] [--port N] [--no-browser]
       （不带参数也可以；脚本在 资源/ 里，站点根自动取它的上级目录，也就是项目根）
     --open        启动后用系统默认浏览器打开画布（http://127.0.0.1:<端口>/index.html）；
                   只有带这个参数才自动开浏览器，也只有带 --open（或测试用的
                   CANVAS_AUTO_EXIT=1）才启用「关标签自动退出」
     --port N      指定端口；被占用、或落在 Chromium 禁用端口清单里（浏览器报
                   net::ERR_UNSAFE_PORT，页面打不开）都会明确报错退出。不带就让系统
                   随机分配（自动避开 Chromium 禁用的端口）
     --no-browser  不开浏览器，优先于 --open；环境变量 CANVAS_NO_BROWSER=1 等价于它
                   （自动化测试用，避免真的弹浏览器）

   关标签自动退出（只带 --open 时启用）：服务在启动时生成随机令牌；返回 HTML 文档时
   在 </head> 前注入 window.画布本地服务 = { 令牌, 心跳毫秒 }（只有顶层文档注入：
   请求头 sec-fetch-dest 是 document、或没有这个头的老浏览器；卡片里的 iframe 不注入、
   不算客户端——它们被卸载时来不及告别，会把退出拖住）。页面里的 资源/服务客户端.js
   按心跳毫秒（默认 5000）POST /api/ping 报活（请求头带令牌和客户端 id），页面关闭
   （pagehide 且不是 bfcache）用 sendBeacon POST /api/bye（JSON：令牌、客户端 id）。
   服务维护「客户端 id → 最近报活时间」，每 5 秒清理一次：超过宽限期没报活的客户端删掉；
   收到 bye 不立刻删（刷新页面时旧页面告别、新页面要等脚本加载完才报活，中间有
   一两百毫秒的空档），把它的过期时间往后推一段（CANVAS_BYE_GRACE_MS，默认 5000），
   过了这个宽限还没回来才删。一个客户端都不剩、且（有过客户端，或启动超过启动宽限）→
   自动退出。退出码：有过客户端（浏览器真的打开过画布，后来关掉了标签）→ 0；
   从来没有客户端（浏览器没自动打开、或页面没加载出来）→ 2，.vbs 启动器会弹窗提示
   手动运行命令。系统睡眠期间不按失联算（清理时发现两次清理的实际间隔明显拉长，
   会把睡眠时长补回各客户端的时间戳）。
   时间都能用环境变量覆盖（默认值）：
     CANVAS_PING_MS          心跳毫秒（5000，注入给页面）
     CANVAS_GRACE_MS         报活宽限期（300000——后台标签的定时器会被浏览器节流到
                             一分钟一次，宽限期要盖得住）
     CANVAS_BYE_GRACE_MS     告别宽限（5000：收到 bye 后至少再留这么久，等刷新后的
                             新页面报上活）
     CANVAS_START_GRACE_MS   启动宽限（60000：还没出现过客户端时至少跑这么久）
     CANVAS_SWEEP_MS         清理间隔（5000）
     CANVAS_AUTO_EXIT=1      测试用：不开浏览器也启用自动退出（配合 --no-browser）
     CANVAS_SERVICE_LOG      把控制台输出追加写进这个文件（.vbs 启动器用）

   控制台输出三行：项目名、地址、停止提示（带 --open 时提示关闭浏览器标签自动停止；
   不带时提示 Ctrl+C / 关窗口），然后保持前台运行。Ctrl+C / Ctrl+Break 在这里按正常
   停止处理（退出码 0），启动器窗口不会把它显示成出错。
   项目根没有 index.html 时给出明确提示并以退出码 1 退出。

   接口与安全约定（第一期：只读 + 报活；第二期：笔记读写）：
   - 只监听 127.0.0.1（线上模式见下），别的机器连不上；
   - 只允许 GET / HEAD（只读项目目录里的文件，防路径穿越）和 POST 接口
     （/api/ping、/api/bye：校验令牌，不对回 403；请求体上限 2 KB；带 Origin 头的请求
     要求 Origin 等于 http://127.0.0.1:<端口>，否则 403）；
   - 笔记接口（第二期，前缀 /api/notes/，给画布的笔记区和脚本用）：
       POST /api/notes/attachment  存附件 { 类型, 数据(base64) } → { ok, 标识, 文件 }
       POST /api/notes/save        存笔记 { 页面, 组件, 正文, 名称?, 路径?, 位置? }
                                   → { ok, 文件, 修订, 修改, 清单 }（写完立刻再生成笔记清单.js）
       GET  /api/notes/export      打包笔记根（不含 _同步/）→ { ok, 笔记, 附件 }
     请求头 x-canvas-token: <令牌>（注入在 window.画布本地服务.令牌 的那个），令牌 /
     Origin 不对 403（绝不落回静态文件）；JSON / 字段不合法 400（错误信息指明字段）；
     超限 413（上限按接口分开：attachment 8 MB、save 4 MB，附件解码后单个 ≤ 5 MB、
     html ≤ 512 KB）；方法不对 405。请求体和响应体都是 JSON（application/json;
     charset=utf-8），响应带 Cache-Control: no-store。
     写文件只落在笔记根（本地 = <项目根>/笔记/，线上 = <数据目录>/笔记/）里：路径一律
     path.resolve 后核对在笔记根内，先写临时文件再改名（读者不会看到写了一半的文件）；
     Windows 上文件被占用（EPERM / EBUSY）在笔记库里退避重试（每 40ms 一次、最多 3 秒，
     重试记日志），还不行就回 500 带说明，服务不崩。保存要么整次成功（笔记文件和清单
     都更新），要么整次报失败：清单更新失败时这次响应就是 500（笔记文件可能已经写入，
     下一次成功的保存会把清单补齐），不会假装成功。解析、文件名、清单生成都在
     资源/笔记库.js（笔记格式的唯一实现），本文件只做 HTTP 壳。
   - 不主动访问任何外部地址（打开浏览器只是调用系统命令，不发网络请求）。

   线上运行模式（环境变量 CANVAS_DATA_DIR 非空时启用；部署到 ZCode Sites 用）：
   - 监听 process.env.PORT || 3000，地址 process.env.CANVAS_HOST || "0.0.0.0"
     （测试用 CANVAS_HOST=127.0.0.1；--port 指定的端口优先于 PORT）；静态根目录不变
     （还是脚本所在项目的根），URL 里的 笔记/…（清单、附件）从笔记根读，不从项目目录读。
   - 笔记根 = <CANVAS_DATA_DIR>/笔记。启动时笔记根里没有哨兵文件 .已初始化（点开头，
     清单扫描和导出都跳过它）才初始化：把项目自带的笔记（不含 _同步/）复制过去，
     成功后写哨兵；哨兵在（数据目录被平台保留下来）就不再复制，避免覆盖线上笔记。
   - 注入的配置多一个字段：window.画布本地服务 = { 令牌, 心跳毫秒, 线上: true }。
   - 不自动退出、不开浏览器；Origin 只认令牌：只有 Origin 和 X-Forwarded-Proto /
     X-Forwarded-Host 都在（Host 是逗号多值时取第一个）才比对「proto://第一个Host」
     要等于 Origin，缺任何一个头就不检查 Origin（真实代理可能只传其中一个）。
   - 日志写标准输出。本地模式（启动器、node 资源\本地服务.js --open）行为不变。

   本文件是项目自带的（复制模板时一起进项目），必须自包含：只用 Node 内置模块，
   不 require 项目外的任何文件（同目录的 资源/笔记库.js 是笔记格式的唯一实现，
   和本文件一起进项目；万一它缺失——升级拷漏了文件——静态服务照常跑，
   笔记接口回 500 说明原因，服务不因此起不来）。 */
"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const vm = require("vm");
const { spawn } = require("child_process");

/* 笔记库：笔记格式的唯一实现（解析、文件名、保存、附件、清单再生成、导出）。
   只在笔记接口里用；require 失败（文件缺失）不拦启动，接口层面回 500 说明。 */
let notesLib = null;
try { notesLib = require("./笔记库.js"); } catch (err) { notesLib = null; }
let pageValidator = null;
try { pageValidator = require("./页面校验.js"); } catch (err) { pageValidator = null; }

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".png": "image/png",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
};

/* Chromium 拒绝访问的端口（页面报 net::ERR_UNSAFE_PORT）：listen(0) 随机分配偶尔会落进
   这份清单，页面直接打不开。清单照抄 Chromium 源码 net/base/port_util.cc 的 kRestrictedPorts
   （2026-12 对齐，和 scripts/serve.js 保持一致），Chromium 更新时跟着改。 */
const BLOCKED_PORTS = new Set([
  0, 1, 7, 9, 11, 13, 15, 17, 19, 20, 21, 22, 23, 25, 37, 42, 43, 53, 69, 77, 79, 87,
  95, 101, 102, 103, 104, 109, 110, 111, 113, 115, 117, 119, 123, 135, 137, 139, 143,
  161, 179, 389, 427, 465, 512, 513, 514, 515, 526, 530, 531, 532, 540, 548, 554, 556,
  563, 587, 601, 636, 989, 990, 993, 995, 1719, 1720, 1723, 2049, 3659, 4045, 5060,
  5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669, 6697, 10080,
]);

function isBlockedPort(port) {
  return BLOCKED_PORTS.has(Number(port));
}

/* 监听 127.0.0.1 的随机端口，分到的端口落在 Chromium 禁用清单里就关掉重听（最多 8 次） */
function listenSafePort(server, attempts) {
  const maxAttempts = attempts || 8;
  return new Promise((resolve, reject) => {
    let attempt = 0;
    const tryOnce = () => {
      attempt += 1;
      const onError = (err) => { cleanup(); reject(err); };
      const onListening = () => {
        cleanup();
        const port = server.address().port;
        if (!isBlockedPort(port)) { resolve(port); return; }
        if (attempt >= maxAttempts) {
          reject(new Error("随机端口连续 " + attempt + " 次落在 Chromium 禁用端口上（最后一次 " + port + "）"));
          return;
        }
        server.close(() => tryOnce());
      };
      const cleanup = () => {
        server.removeListener("error", onError);
        server.removeListener("listening", onListening);
      };
      server.once("error", onError);
      server.once("listening", onListening);
      server.listen(0, "127.0.0.1");
    };
    tryOnce();
  });
}

/* 线上覆盖层里的路径：页面清单.js、页面索引.js、原型/<名>.page.js（线上写接口的落点）。
   这些路径在静态读取时优先查覆盖根（数据目录），覆盖层没有该文件再回项目根。 */
function 是覆盖路径(rel) {
  return rel === "/页面清单.js" || rel === "/页面索引.js" ||
    /^\/原型\/[^\/]+\.page\.js$/.test(rel);
}

/* 建只读静态服务。root = 项目根（绝对路径）；只允许读到项目目录里面的文件。
   opts（可选）：{ api, inject, notesRoot, 覆盖根 }
   - api(req, res, pathname)：返回 true 表示这个请求（比如 /api/ping、笔记接口）已处理；
     返回 false 落回静态处理。命令行入口用挂 /api/ping、/api/bye、/api/notes/*；
     serve.js 等不传，行为不变。
   - inject(req, 绝对路径, body)：返回处理后的响应体。命令行入口用它给 HTML 文档注入
     报活配置（见文件头），其它文件原样返回。
   - notesRoot：线上模式的笔记根（数据目录里的 笔记/）。给了它，URL 里的 /笔记/… 从
     这里读（清单、附件在数据目录里，不在项目目录）；不给（本地模式）行为和原来一字不差。
   - 覆盖根：线上拼清单 / 拼页面保存的数据目录。给了它，页面清单.js / 页面索引.js /
     原型/*.page.js 这三类路径先查覆盖根里的文件（存在才优先，没有回项目根）。 */
function createStaticServer(root, opts) {
  root = path.resolve(root);
  const insideDir = (dir, file) => file === dir || file.startsWith(dir + path.sep);
  return http.createServer((req, res) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    /* 错误响应体是纯文本：显式给上 charset=utf-8，浏览器不猜编码，404 提示里的中文路径才不乱码 */
    const fail = (code, text) => {
      res.statusCode = code;
      res.setHeader("Content-Type", "text/plain; charset=utf-8");
      res.end(text);
    };
    /* 请求路径只在本地解析（new URL 不发任何请求）；query / 锚点在这里丢掉 */
    let pathname;
    try {
      pathname = new URL(req.url, "http://localhost").pathname;
    } catch (err) {
      fail(400, "Bad Request");
      return;
    }
    if (opts && typeof opts.api === "function" && opts.api(req, res, pathname)) return;
    if (req.method !== "GET" && req.method !== "HEAD") {
      fail(405, "Method Not Allowed");
      return;
    }
    let rel;
    try {
      rel = decodeURIComponent(pathname);
    } catch (err) {
      fail(400, "Bad Request");
      return;
    }
    if (rel.includes("\0") || rel.includes("\\")) {
      fail(400, "Bad Request");
      return;
    }
    /* Windows 下的盘符 / ADS 形式（段里带冒号）、段是 .. 的都直接拒绝；
       ".." 其实到不了这里（URL 解析时已归一化），这里再挡一道 */
    const badSeg = rel.split("/").some((seg) => seg === ".." || seg.includes(":"));
    if (badSeg) {
      fail(403, "Forbidden");
      return;
    }
    if (rel === "/favicon.ico") {          /* 画布没有图标：直接回空，免得控制台里多一条 404 */
      res.statusCode = 204;
      res.end();
      return;
    }
    if (rel.endsWith("/")) rel += "index.html";   /* 目录请求补 index.html；不提供目录列表 */
    /* 线上模式：/笔记/… 从笔记根读（opts.notesRoot）；页面清单 / 索引 / 声明页先查覆盖根
       （opts.覆盖根 = 数据目录，线上写接口的落点，存在才优先）；其它路径照旧从项目根读 */
    let serveDir = root;
    let serveRel = rel;
    if (opts && opts.notesRoot && (rel === "/笔记" || rel.startsWith("/笔记/"))) {
      serveDir = opts.notesRoot;
      serveRel = rel.slice("/笔记".length) || "/";
    } else if (opts && opts.覆盖根 && 是覆盖路径(rel) && fs.existsSync(path.join(opts.覆盖根, "." + rel))) {
      serveDir = opts.覆盖根;
    }
    const file = path.resolve(serveDir, "." + serveRel);
    if (!insideDir(serveDir, file)) {
      fail(403, "Forbidden");
      return;
    }
    fs.readFile(file, (err, data) => {
      if (err) {
        fail(404, "Not Found: " + rel);
        return;
      }
      if (opts && typeof opts.inject === "function") data = opts.inject(req, file, data);
      res.setHeader("Content-Type", TYPES[path.extname(file).toLowerCase()] || "application/octet-stream");
      res.setHeader("Cache-Control", "no-store");   /* 改完文件刷新就能看到，不被浏览器缓存坑 */
      res.end(req.method === "HEAD" ? undefined : data);
    });
  });
}

/* 用系统默认浏览器打开地址：起个子进程就撤（detached + unref），浏览器死活不影响服务。
   只调用系统提供的「打开默认浏览器」命令，不访问任何外部地址。
   spawn 找不到命令（如 Linux 上没有 xdg-open）不会同步抛错，而是发异步的 error 事件，
   try/catch 接不到——所以要另挂 child.on("error")，否则进程会因未处理的 error 直接退出。 */
function openBrowser(url) {
  let cmd, args;
  if (process.platform === "win32") {
    cmd = "cmd";
    args = ["/c", "start", "", url];
  } else if (process.platform === "darwin") {
    cmd = "open";
    args = [url];
  } else {
    cmd = "xdg-open";
    args = [url];
  }
  const failed = (err) => {
    console.log("没能自动打开浏览器：" + (err && err.message ? err.message : err) + "；请手动打开上面的地址。");
  };
  try {
    const child = spawn(cmd, args, { detached: true, stdio: "ignore" });
    child.on("error", failed);
    child.unref();
  } catch (err) {
    failed(err);
  }
}

/* 清理与自动退出的判定抽成纯函数（导出给测试在进程内覆盖；命令行行为不变）。
   参数：now = 本轮清理时刻；lastSweepAt = 上一轮清理时刻；clients = 快照
   [{ id, last, bye }]；timing = { graceMs, byeGraceMs, startGraceMs, sweepMs,
   everHadClient, startedAt }。返回 { slept, removeIds, adjusted, shouldExit,
   exitCode, reason }：slept = 两次清理的实际间隔明显拉长（系统睡过），adjusted 里
   带补回睡眠时长后的时间戳（调用方据此回写）；removeIds = 要删除的客户端 id；
   shouldExit / exitCode / reason = 是否满足自动退出及退出码（有过客户端 → 0，
   从来没有 → 2）。 */
function sweepDecisions(now, lastSweepAt, clients, timing) {
  const interval = now - lastSweepAt;
  const slept = interval > Math.max(60000, timing.sweepMs * 10);
  const removeIds = [];
  const adjusted = [];
  for (const c of clients) {
    const last = slept ? c.last + interval : c.last;
    const bye = c.bye === null || c.bye === undefined ? null : (slept ? c.bye + interval : c.bye);
    adjusted.push({ id: c.id, last, bye });
    const stale = now - last > timing.graceMs;
    const byeGone = bye !== null && now - bye > timing.byeGraceMs;
    if (stale || byeGone) removeIds.push(c.id);
  }
  const remaining = clients.length - removeIds.length;
  const shouldExit = remaining === 0 && (timing.everHadClient || now - timing.startedAt > timing.startGraceMs);
  const exitCode = shouldExit ? (timing.everHadClient ? 0 : 2) : 0;
  const reason = shouldExit
    ? (timing.everHadClient
      ? "所有浏览器标签都已关闭，本地服务自动停止。"
      : "浏览器没能自动打开，或画布页面没有加载出来，本地服务已退出（退出码 2）。")
    : "";
  return { slept, removeIds, adjusted, shouldExit, exitCode, reason };
}

/* ---------- 笔记接口共用的小工具（命令行入口的 /api/notes/* 用） ---------- */

/* 时序安全的字符串比较（校验令牌用） */
function safeEqualBuffers(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

/* Origin 规则（见文件头）。本地模式：带 Origin 就必须等于 http://127.0.0.1:<端口>，
   跨源一律拒绝。线上模式：令牌才是唯一凭证，Origin 只在能核对时才核对——Origin 和
   X-Forwarded-Proto / X-Forwarded-Host 都在（X-Forwarded-Host 是逗号分隔的多值时取
   第一个）且第一个 Host 非空，才要求「proto://第一个Host」等于 Origin；缺任何一个
   头就不检查 Origin。真实代理可能只传其中一个头，按旧规则会整站 403。 */
function originAllowed(req, port, online) {
  const origin = req.headers.origin;
  if (origin === undefined) return true;
  if (!online) return origin === "http://127.0.0.1:" + port;
  const proto = req.headers["x-forwarded-proto"];
  const host = req.headers["x-forwarded-host"];
  if (proto === undefined || host === undefined) return true;
  const firstValue = (v) => String(Array.isArray(v) ? v[0] : v).split(",")[0].trim();
  const host1 = firstValue(host);
  if (!host1) return true;
  return origin === firstValue(proto) + "://" + host1;
}

/* 按上限读请求体：超限 reject（err.超限 = true）；正常 resolve 拼好的 Buffer。
   content-length 一眼超限的先拒；分块传输没有长度，按累加计数挡。两条路都不销毁连接：
   回了 413 之后把剩下的请求体读完丢掉（req.resume()），客户端能把请求发完、稳稳收到
   413——本地服务面对的是自己的页面和脚本，不是异常流量，不值得为此掐连接。 */
function readBodyLimited(req, limit) {
  return new Promise((resolve, reject) => {
    const len = Number(req.headers["content-length"] || 0);
    if (Number.isFinite(len) && len > limit) {
      const err = new Error("请求体超过上限");
      err.超限 = true;
      reject(err);
      req.resume();
      return;
    }
    const chunks = [];
    let size = 0;
    let done = false;
    req.on("data", (c) => {
      if (done) return;
      size += c.length;
      if (size > limit) {
        done = true;
        const err = new Error("请求体超过上限");
        err.超限 = true;
        reject(err);
        req.resume();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => { if (!done) { done = true; resolve(Buffer.concat(chunks)); } });
    req.on("error", (e) => { if (!done) { done = true; reject(e); } });
  });
}

/* Windows 上文件被占用的报错翻成人话（EPERM / EBUSY：编辑器或同步盘锁住了文件） */
function fileErrorText(err) {
  const code = err && err.code;
  if (code === "EPERM" || code === "EBUSY") {
    return "文件正被其它程序占用（" + code + "）：多半是编辑器或同步盘锁住了 笔记/ 里的文件，关掉占用的程序再保存一次。";
  }
  return (err && err.message ? err.message : String(err));
}

module.exports = { createStaticServer, isBlockedPort, listenSafePort, sweepDecisions };

/* ---------- 直接用命令行运行：读参数、起服务 ---------- */
if (require.main === module) {
  const args = process.argv.slice(2);
  const hasFlag = (name) => args.includes(name);
  const flagValue = (name) => {
    const i = args.indexOf(name);
    return i !== -1 ? args[i + 1] : undefined;
  };
  /* 线上运行模式：CANVAS_DATA_DIR 非空时启用（见文件头「线上运行模式」） */
  const DATA_DIR = (process.env.CANVAS_DATA_DIR || "").trim();
  const ONLINE = DATA_DIR !== "";
  const noBrowser = hasFlag("--no-browser") || process.env.CANVAS_NO_BROWSER === "1" || ONLINE;
  const wantOpen = hasFlag("--open") && !noBrowser;
  const ROOT = path.resolve(__dirname, "..");   /* 本文件在 资源/ 里，站点根是上级目录 */
  const portArg = flagValue("--port");
  /* 笔记根：本地 = 项目自带的 笔记/；线上 = 数据目录里的 笔记/（启动时从项目自带笔记初始化） */
  const NOTES_ROOT = ONLINE ? path.join(DATA_DIR, "笔记") : path.join(ROOT, "笔记");

  /* 关标签自动退出的时间参数：都能用环境变量覆盖（默认值见文件头注释） */
  const envMs = (name, def) => {
    const v = Number(process.env[name]);
    return Number.isFinite(v) && v > 0 ? v : def;
  };
  const pingMs = envMs("CANVAS_PING_MS", 5000);            /* 注入给页面的心跳间隔 */
  const graceMs = envMs("CANVAS_GRACE_MS", 300000);        /* 报活宽限期（后台标签定时器会被节流到一分钟一次） */
  const byeGraceMs = envMs("CANVAS_BYE_GRACE_MS", 5000);   /* 告别宽限（等刷新后的新页面报上活） */
  const startGraceMs = envMs("CANVAS_START_GRACE_MS", 60000); /* 没出现过客户端时的启动宽限 */
  const sweepMs = envMs("CANVAS_SWEEP_MS", 5000);          /* 清理间隔 */

  /* .vbs 启动器把输出重定向到这里（CANVAS_SERVICE_LOG）：控制台输出同时追加写进日志文件，
     服务的窗口是隐藏的，排障就看这个文件。写失败不致命，退回只打控制台。 */
  if (process.env.CANVAS_SERVICE_LOG) {
    const logPath = process.env.CANVAS_SERVICE_LOG;
    for (const name of ["log", "error"]) {
      const original = console[name].bind(console);
      console[name] = (...parts) => {
        original(...parts);
        try {
          fs.appendFileSync(logPath, parts.map((p) => (typeof p === "string" ? p : JSON.stringify(p))).join(" ") + "\n", "utf8");
        } catch (err) { /* 日志写失败就算了 */ }
      };
    }
  }

  if (!fs.existsSync(path.join(ROOT, "index.html"))) {
    console.error("项目根（" + ROOT + "）里没有 index.html：这不是画布原型项目，或者本文件被挪出了 资源/ 文件夹，服务不启动。");
    process.exit(1);
  }

  let port = 0;   /* 0 = 让系统分配 */
  if (portArg !== undefined) {
    port = Number(portArg);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      console.error("--port 要是 1–65535 的整数，现在是：" + portArg);
      process.exit(1);
    }
    if (isBlockedPort(port)) {
      let next = port + 1;                   /* 建议的下一个端口也要避开禁用清单（5060/5061、6665–6668 这些是连号的） */
      while (next <= 65535 && isBlockedPort(next)) next += 1;
      console.error("端口 " + port + " 在 Chromium 的禁用端口清单里：服务起得来，浏览器会报 net::ERR_UNSAFE_PORT、页面打不开。换一个端口再试，例如：node 资源/本地服务.js --port " + (next <= 65535 ? next : "<可用端口>") + " --open");
      process.exit(1);
    }
  } else if (ONLINE) {
    port = Number(process.env.PORT) || 3000;   /* 线上模式：平台注入 PORT，缺省 3000 */
  }

  /* 线上模式：笔记根在数据目录里。哨兵文件 .已初始化（点开头，清单扫描和导出都会跳过）
     标记「这个笔记根初始化过了」：哨兵在就不再碰数据目录——数据目录被平台保留下来
     （或上一版服务初始化过）时再复制，会把线上笔记覆盖掉。没有哨兵才初始化：把项目
     自带的笔记（不含 _同步/）复制过去——项目自带笔记没有 笔记清单.js 也照复制（文件
     就是数据；数据目录里已有清单说明上一版服务跑过，只补哨兵不复制）——复制成功后
     写哨兵；复制失败不写哨兵也不拦启动，下次启动重试。 */
  if (ONLINE && !fs.existsSync(path.join(NOTES_ROOT, ".已初始化"))) {
    try {
      fs.mkdirSync(NOTES_ROOT, { recursive: true });
      const src = path.join(ROOT, "笔记");
      const hadManifest = fs.existsSync(path.join(NOTES_ROOT, "笔记清单.js"));
      if (!hadManifest && fs.existsSync(src)) {
        fs.cpSync(src, NOTES_ROOT, {
          recursive: true,
          filter: (s) => {
            const rel = path.relative(src, s);
            if (!rel) return true;
            return rel.split(path.sep).every((seg) => seg !== "_同步");
          },
        });
      }
      fs.writeFileSync(path.join(NOTES_ROOT, ".已初始化"),
        "线上笔记根已初始化。有这个文件，服务重启就不会再从项目自带笔记复制（避免覆盖线上笔记）。\n", "utf8");
      console.log("线上模式：笔记根" + (hadManifest ? "沿用数据目录里已有的笔记" : "已从项目自带笔记初始化") + "（" + NOTES_ROOT + "）");
    } catch (err) {
      console.error("线上模式：笔记根初始化失败（" + NOTES_ROOT + "）：" + (err && err.message ? err.message : err));
    }
  }

  const server = createStaticServer(ROOT, {
    notesRoot: ONLINE ? NOTES_ROOT : undefined,   /* 线上模式：/笔记/… 从数据目录读 */
    覆盖根: ONLINE ? DATA_DIR : undefined,        /* 线上模式：清单 / 索引 / 声明页先查数据目录覆盖层 */
    /* HTML 文档（只有顶层文档：sec-fetch-dest 是 document、或没有这个头的老浏览器）
       在 </head> 前注入报活配置。项目根的 index.html 只注入配置（页面自己已经引用了
       资源/服务客户端.js）；其它 HTML（原型页、标注页、子目录 index.html）再补一个
       <script src="/资源/服务客户端.js"></script>（绝对路径，页面在任何深度都能加载）。
       Windows 上路径不分大小写，按小写比较。没有 </head> 的不注入。
       卡片里的 iframe 不注入（sec-fetch-dest 是 iframe）：它们被卸载时来不及告别，
       会把「关最后一个标签」的退出拖住。注入只发生在命令行入口这个实例上。 */
    inject: (req, file, body) => {
      const dest = String(req.headers["sec-fetch-dest"] || "document").toLowerCase();
      if (dest !== "document") return body;
      const relLower = path.relative(ROOT, file).replace(/\\/g, "/").toLowerCase();
      if (!relLower.endsWith(".html")) return body;
      const snippet = "<script>window.画布本地服务 = { 令牌: " + JSON.stringify(token) + ", 心跳毫秒: " + pingMs + (ONLINE ? ", 线上: true" : "") + " };</script>";
      const text = body.toString("utf8");
      /* 非 UTF-8 编码的页面（GBK、UTF-16 等）解码再编码会对不上：原样返回，不改坏 */
      if (!Buffer.from(text, "utf8").equals(body)) return body;
      const i = text.toLowerCase().indexOf("</head>");
      if (i === -1) return body;
      const extra = relLower === "index.html" ? snippet : snippet + "<script src=\"/资源/服务客户端.js\"></script>";
      return Buffer.from(text.slice(0, i) + extra + text.slice(i), "utf8");
    },
    api: handleApi,
  });
  /* 报活的心跳间隔不能撞上 Node 默认的 keep-alive 空闲断开（默认 5 秒）：
     空闲超时明显大于心跳（心跳 × 2 + 5 秒，下限 65 秒），头超时再大 5 秒 */
  server.keepAliveTimeout = Math.max(65000, pingMs * 2 + 5000);
  server.headersTimeout = server.keepAliveTimeout + 5000;

  /* 浏览器报活：令牌在启动时生成；/api/ping、/api/bye 校验令牌，不对回 403 */
  const token = crypto.randomBytes(16).toString("hex");
  const clients = new Map();          /* 客户端 id → { last: 最近报活时间, bye: 告别时间或 null } */
  let everHadClient = false;
  const startedAt = Date.now();
  function handleApi(req, res, pathname) {
    if (pathname !== "/api/ping" && pathname !== "/api/bye") {
      if (pathname === "/api/canvas/save") {
        handleCanvasSave(req, res);           /* 2.0 P3：清单写接口（拼装台），同源安全约定 */
        return true;
      }
      if (pathname === "/api/canvas/save-page") {
        handlePageSave(req, res);             /* 2.0 P3：声明页写接口（只允许 原型/<名称>.page.js） */
        return true;
      }
      if (pathname === "/api/notes" || pathname.startsWith("/api/notes/")) {
        handleNotesApi(req, res, pathname);   /* 笔记接口：自己回响应（含 403 / 404 / 405），绝不落回静态文件 */
        return true;
      }
      return false;
    }
    const fail = (code, text) => {
      res.statusCode = code;
      res.setHeader("Content-Type", "text/plain; charset=utf-8");
      res.end(text);
    };
    if (req.method !== "POST") { fail(405, "POST Only"); return true; }
    /* 带 Origin 的请求要求 Origin 等于本服务的地址（跨源一律拒绝）；线上模式规则不同（见 originAllowed） */
    if (!originAllowed(req, port, ONLINE)) { fail(403, "Forbidden"); return true; }
    const safeEqual = (a, b) => {
      const ba = Buffer.from(String(a)), bb = Buffer.from(String(b));
      return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
    };
    let body = "";
    const len = Number(req.headers["content-length"] || 0);
    if (Number.isFinite(len) && len > 2048) { fail(413, "Payload Too Large"); return true; }
    let done = false;
    const chunks = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > 2048) { fail(413, "Payload Too Large"); req.destroy(); done = true; return; }
      chunks.push(c);
    });
    req.on("end", () => {
      if (done) return;
      body = Buffer.concat(chunks).toString("utf8");
      /* 报活：令牌在请求头；bye：令牌和客户端 id 都在请求体 JSON 里（sendBeacon 发不了自定义头） */
      let json = {};
      if (body !== "") {
        try { json = JSON.parse(body); } catch (err) { fail(400, "Bad JSON"); return; }
        if (!json || typeof json !== "object") { fail(400, "Body 必须是 JSON 对象"); return; }   /* JSON.parse("null") 之类 */
      }
      if (pathname === "/api/bye") {
        if (typeof json.令牌 !== "string" || !safeEqual(json.令牌, token) || typeof json.客户端 !== "string" || !json.客户端) { fail(403, "Forbidden"); return; }
        /* 告别不立刻删：刷新页面时旧页面先告别、新页面要等脚本加载完才报活，中间有
           一两百毫秒空档，赶上一轮清理服务就退了。把过期时间推到 bye 宽限之后，
           到点还没回来（不是刷新）才真的删。没登记过的客户端也照此登记（真实标签的
           告别，只是清扫先把它删掉了）。 */
        const now = Date.now();
        const c = clients.get(json.客户端);
        if (c) c.bye = now;
        else { everHadClient = true; clients.set(json.客户端, { last: now, bye: now }); }   /* 没登记过的也走告别宽限 */
        res.statusCode = 204;
        res.end();
        return;
      }
      /* /api/ping */
      const id = req.headers["x-canvas-client"];
      if (!safeEqual(req.headers["x-canvas-token"] || "", token) || typeof id !== "string" || !id) { fail(403, "Forbidden"); return; }
      everHadClient = true;
      const c = clients.get(id);
      if (c) { c.last = Date.now(); c.bye = null; }   /* 刷新后同一 id 回来了：撤销告别 */
      else clients.set(id, { last: Date.now(), bye: null });
      res.statusCode = 204;
      res.end();
    });
    req.on("error", () => { done = true; });
    return true;
  }

  /* ---------- 笔记接口（第二期）：/api/notes/save、/api/notes/attachment、/api/notes/export ----------
     约定见文件头。顺序：Origin → 令牌（不对一律 403，绝不落回静态文件）→ 路由 / 方法
     （404 / 405）→ 请求体（上限按接口分，超限 413）→ JSON / 字段校验（400，错误信息指明字段）
     → 落盘（笔记库.js：临时文件 + 改名，只落在笔记根里）。实现里任何意外都收在 try/catch，
     服务不崩；Windows 上文件被占用（EPERM / EBUSY）回 500 带说明。 */
  const NOTE_BODY_LIMITS = {
    "/api/notes/save": 4 * 1024 * 1024,
    "/api/notes/attachment": 8 * 1024 * 1024,
  };
  const NOTE_FIELD_MAX = 200;          /* 页面 / 组件 / 名称 / 路径 的长度上限 */
  const NOTE_BODY_TEXT_MAX = 1024 * 1024;   /* 正文 UTF-8 上限（字段校验，超了 400） */
  const ATTACH_DECODED_MAX = 5 * 1024 * 1024;   /* 附件解码后单个 ≤ 5 MB */
  const ATTACH_HTML_MAX = 512 * 1024;           /* 其中 html 片段 ≤ 512 KB */
  const BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/;

  /* JSON 响应（约定：application/json; charset=utf-8 + Cache-Control: no-store） */
  function sendJson(res, code, obj) {
    res.statusCode = code;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.end(JSON.stringify(obj));
  }

  /* 字符串字段（页面 / 组件 / 名称 / 路径）：必填的缺了报错；可填的没给返回 undefined。
     校验：字符串、≤ NOTE_FIELD_MAX 字符、不含 NUL / 换行 / 反斜杠。 */
  function checkTextField(json, key, required, errs) {
    const v = json[key];
    if (v === undefined || v === null) {
      if (required) errs.push(key + " 缺失（必填字段）");
      return undefined;
    }
    if (typeof v !== "string") { errs.push(key + " 必须是字符串"); return undefined; }
    if (v.length > NOTE_FIELD_MAX) { errs.push(key + " 超过 " + NOTE_FIELD_MAX + " 个字符"); return undefined; }
    if (/[\u0000\u0007\f\v\r\n]/.test(v)) { errs.push(key + " 不能包含换行、NUL 这类控制字符"); return undefined; }
    if (v.includes("\\")) { errs.push(key + " 不能包含反斜杠"); return undefined; }
    return v;
  }

  /* /api/notes/save 的字段校验（约定第 2 节）。全部通过返回 { ok, 字段 }，否则 { ok: false, 错误 }。
     页面 / 组件要落成目录名 / 文件名，拒冒号（半角冒号会变成 NTFS 备用数据流，如 C:x）；
     名称 / 路径只是头部里的记录文本（值取第一个冒号之后的整段，解析不受影响），不拒冒号。 */
  function validateSave(json) {
    const errs = [];
    const 页面 = checkTextField(json, "页面", true, errs);
    const 组件 = checkTextField(json, "组件", true, errs);
    if (页面 !== undefined) {
      if (页面 === "") errs.push("页面 不能是空字符串（它要当目录名）");
      if (页面.includes("/")) errs.push("页面 不能包含 /（它要当目录名）");
      if (页面.includes(":")) errs.push("页面 不能包含半角冒号 :（它要当目录名，冒号在 NTFS 上是备用数据流分隔符）");
      if (页面 === "." || 页面 === "..") errs.push("页面 不能是 . 或 ..");
    }
    if (组件 !== undefined) {
      if (组件 === "") errs.push("组件 不能是空字符串");
      if (组件.includes(":")) errs.push("组件 不能包含半角冒号 :（它要生成文件名，冒号在 NTFS 上是备用数据流分隔符）");
    }
    const 正文 = json.正文;
    if (typeof 正文 !== "string") errs.push("正文 必须是字符串");
    else if (Buffer.byteLength(正文, "utf8") > NOTE_BODY_TEXT_MAX) errs.push("正文 的 UTF-8 超过 1 MB");
    const 卡片 = checkTextField(json, "卡片", false, errs);   /* 2.0：笔记按画布卡片隔离；没给 = 底页卡 */
    const 名称 = checkTextField(json, "名称", false, errs);
    const 路径 = checkTextField(json, "路径", false, errs);
    let 位置;
    const p = json.位置;
    if (p !== undefined && p !== null) {
      if (!p || typeof p !== "object" || Array.isArray(p)) {
        errs.push("位置 必须是 { x, y, w, h } 对象");
      } else {
        const nums = {};
        let bad = false;
        for (const k of ["x", "y", "w", "h"]) {
          const v = p[k];
          if (typeof v !== "number" || !Number.isFinite(v)) { errs.push("位置." + k + " 必须是有限数"); bad = true; }
          else nums[k] = v;
        }
        if (!bad) {
          if (nums.w < 0) errs.push("位置.w 不能是负数");
          else if (nums.h < 0) errs.push("位置.h 不能是负数");
          else 位置 = nums;
        }
      }
    }
    if (errs.length) return { ok: false, 错误: errs.join("；") };
    const 字段 = { 页面, 组件, 正文 };
    if (卡片 !== undefined) 字段.卡片 = 卡片;
    if (名称 !== undefined) 字段.名称 = 名称;
    if (路径 !== undefined) 字段.路径 = 路径;
    if (位置) 字段.位置 = 位置;
    return { ok: true, 字段 };
  }

  /* 2.0 P3：POST /api/canvas/save —— 拼装台写 页面清单.js。
     与笔记接口同一套约定：Origin → 令牌 → POST → 请求体 ≤ 2 MB → JSON { 清单: 文本 }
     → vm 结构校验（window.画布清单 + 流程框数组，防止把画布写坏）→ 原子写（只允许这一个文件）。 */
  async function handleCanvasSave(req, res) {
    try {
      if (!originAllowed(req, port, ONLINE)) {
        sendJson(res, 403, { ok: false, 错误: "Forbidden：Origin 不符" });
        req.resume();
        return;
      }
      if (!safeEqualBuffers(req.headers["x-canvas-token"] || "", token)) {
        sendJson(res, 403, { ok: false, 错误: "Forbidden：令牌不对" });
        req.resume();
        return;
      }
      if (req.method !== "POST") {
        sendJson(res, 405, { ok: false, 错误: "POST Only：/api/canvas/save" });
        req.resume();
        return;
      }
      if (!notesLib || typeof notesLib.writeAtomic !== "function") {
        sendJson(res, 500, { ok: false, 错误: "服务缺少 资源/笔记库.js（writeAtomic），清单接口不可用" });
        req.resume();
        return;
      }
      let size = 0, aborted = false;
      const chunks = [];
      req.on("data", (c) => {
        if (aborted) return;
        size += c.length;
        if (size > 2 * 1024 * 1024) {
          aborted = true;
          sendJson(res, 413, { ok: false, 错误: "清单超过 2 MB" });
          req.resume();
        } else chunks.push(c);
      });
      req.on("error", () => { aborted = true; });
      req.on("end", () => {
        if (aborted) return;
        let json;
        try { json = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"); }
        catch (err) { sendJson(res, 400, { ok: false, 错误: "Bad JSON" }); return; }
        if (!json || typeof json.清单 !== "string" || !json.清单.trim()) {
          sendJson(res, 400, { ok: false, 错误: "字段 清单 必须是非空字符串" });
          return;
        }
        try {
          const sandbox = { window: {} };
          vm.createContext(sandbox);
          vm.runInContext(json.清单, sandbox, { timeout: 1000 });
          if (!sandbox.window.画布清单 || !Array.isArray(sandbox.window.画布清单.流程框)) {
            sendJson(res, 400, { ok: false, 错误: "清单里必须有 window.画布清单 与 流程框数组" });
            return;
          }
        } catch (err) {
          sendJson(res, 400, { ok: false, 错误: "清单不是合法的 JS：" + err.message });
          return;
        }
        /* 线上模式写数据目录覆盖层（部署包照常带项目原件，pull 按基线比对拉回本地）；本地照旧写项目根 */
        const file = ONLINE ? path.join(DATA_DIR, "页面清单.js") : path.join(ROOT, "页面清单.js");
        try {
          notesLib.writeAtomic(file, json.清单, "utf8");   /* 同步；失败抛异常（含 EPERM 重试后） */
        } catch (err) {
          sendJson(res, 500, { ok: false, 错误: "写入失败：" + err.message });
          return;
        }
        sendJson(res, 200, { ok: true, 修改: new Date().toISOString() });
      });
    } catch (err) {
      sendJson(res, 500, { ok: false, 错误: String(err && err.message || err) });
    }
  }

  /* 2.0 P3：POST /api/canvas/save-page —— 页面拼装台写声明式页面定义。
     安全边界比清单更窄：Origin → 令牌 → POST → ≤2 MB → 文件只允许 原型/<名称>.page.js
     → vm 读出定义做 schema + 组件登记校验 → 拒绝符号链接 / 目录逃逸 → 原子写。 */
  async function handlePageSave(req, res) {
    try {
      if (!originAllowed(req, port, ONLINE)) {
        sendJson(res, 403, { ok: false, 错误: "Forbidden：Origin 不符" });
        req.resume();
        return;
      }
      if (!safeEqualBuffers(req.headers["x-canvas-token"] || "", token)) {
        sendJson(res, 403, { ok: false, 错误: "Forbidden：令牌不对" });
        req.resume();
        return;
      }
      if (req.method !== "POST") {
        sendJson(res, 405, { ok: false, 错误: "POST Only：/api/canvas/save-page" });
        req.resume();
        return;
      }
      if (!notesLib || typeof notesLib.writeAtomic !== "function" || !pageValidator) {
        sendJson(res, 500, { ok: false, 错误: "服务缺少 资源/笔记库.js 或 资源/页面校验.js，声明页接口不可用" });
        req.resume();
        return;
      }
      let size = 0, aborted = false;
      const chunks = [];
      req.on("data", (c) => {
        if (aborted) return;
        size += c.length;
        if (size > 2 * 1024 * 1024) {
          aborted = true;
          sendJson(res, 413, { ok: false, 错误: "声明页超过 2 MB" });
          req.resume();
        } else chunks.push(c);
      });
      req.on("error", () => { aborted = true; });
      req.on("end", () => {
        if (aborted) return;
        let json;
        try { json = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"); }
        catch (err) { sendJson(res, 400, { ok: false, 错误: "Bad JSON" }); return; }
        if (!json || typeof json.文件 !== "string" || !json.文件 || typeof json.内容 !== "string" || !json.内容.trim()) {
          sendJson(res, 400, { ok: false, 错误: "字段 文件 与 内容 必须是非空字符串" });
          return;
        }
        const rel = json.文件;
        const m = /^原型\/([^\/\\:*?"<>|\u0000-\u001f]+)\.page\.js$/.exec(rel);
        if (!m || rel.includes("\\") || rel.includes("..") || /[. ]$/.test(m[1]) ||
            /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(m[1]) || m[1].length > 80) {
          sendJson(res, 400, { ok: false, 错误: "文件 只允许 原型/<页面名>.page.js（文件名不含路径、控制字符或 Windows 保留名）" });
          return;
        }
        if (json.内容.charCodeAt(0) === 0xFEFF) {
          sendJson(res, 400, { ok: false, 错误: "声明页文本应为无 BOM 的 UTF-8" });
          return;
        }
        let def;
        try {
          const sandbox = { window: {} };
          vm.createContext(sandbox);
          vm.runInContext(json.内容, sandbox, { timeout: 1000 });
          def = sandbox.window.画布页面;
        } catch (err) {
          sendJson(res, 400, { ok: false, 错误: "声明页不是合法的 JS：" + err.message });
          return;
        }
        if (!def) { sendJson(res, 400, { ok: false, 错误: "声明页里必须有 window.画布页面" }); return; }
        let registry = {};
        try {
          const regFile = path.join(ROOT, "原型/组件/公共/登记表.js");
          if (fs.existsSync(regFile)) {
            const sb = { window: {} };
            vm.createContext(sb);
            vm.runInContext(fs.readFileSync(regFile, "utf8"), sb, { timeout: 1000 });
            registry = sb.window.组件登记 || {};
          }
        } catch (err) { registry = {}; }
        const checked = pageValidator.校验页面(def, { 组件登记: registry });
        if (checked.错误.length) {
          sendJson(res, 400, { ok: false, 错误: "schema 校验未过：" + checked.错误.join("；"), 校验: checked });
          return;
        }
        let protoDir, rootReal;
        try {
          rootReal = fs.realpathSync(ROOT);
          protoDir = fs.realpathSync(path.join(ROOT, "原型"));
          if (protoDir !== rootReal && !protoDir.startsWith(rootReal + path.sep)) throw new Error("原型目录跑出项目根");
        } catch (err) {
          sendJson(res, 400, { ok: false, 错误: "原型目录不可写：" + err.message });
          return;
        }
        /* 线上模式落点在数据目录覆盖层（原型/<名>.page.js；名字合法性已由正则 + 保留名把关，
           覆盖层目录在受控数据目录里，dirname 再核一遍双保险）；本地照旧写项目 原型/。
           新建查重两边都查：覆盖层已有、或项目自带同名页面都不允许新建覆盖。 */
        const protoDirEff = ONLINE ? path.join(DATA_DIR, "原型") : protoDir;
        const file = ONLINE ? path.join(DATA_DIR, "原型", m[1] + ".page.js") : path.resolve(protoDir, m[1] + ".page.js");
        if (path.dirname(file) !== protoDirEff) {
          sendJson(res, 400, { ok: false, 错误: "文件路径不允许离开 原型 目录" });
          return;
        }
        if (json.新建 === true && (fs.existsSync(path.join(protoDirEff, m[1] + ".page.js")) ||
            fs.existsSync(path.join(protoDirEff, m[1] + ".html")) ||
            (ONLINE && (fs.existsSync(path.join(protoDir, m[1] + ".page.js")) || fs.existsSync(path.join(protoDir, m[1] + ".html")))))) {
          sendJson(res, 409, { ok: false, 错误: "同名页面已存在（.page.js 或 .html）；新建不会覆盖已有页面" });
          return;
        }
        try {
          if (fs.existsSync(file) && fs.lstatSync(file).isSymbolicLink()) {
            sendJson(res, 400, { ok: false, 错误: "目标是符号链接，拒绝写入" });
            return;
          }
          notesLib.writeAtomic(file, json.内容, "utf8");
        } catch (err) {
          sendJson(res, 500, { ok: false, 错误: "写入失败：" + err.message });
          return;
        }
        /* 页面写成功后同步更新 页面索引.js（.page.js 尺寸 / 指纹 / 名称），
           新建页无需手工跑同步脚本就能在画布按声明尺寸显示。 */
        let 索引状态 = "已更新";
        try {
          /* 线上：覆盖层已有索引用它做底稿，没有用项目自带索引做底稿；写入永远进覆盖层 */
          const idxBase = ONLINE && fs.existsSync(path.join(DATA_DIR, "页面索引.js"))
            ? path.join(DATA_DIR, "页面索引.js") : path.join(rootReal, "页面索引.js");
          const idxFile = idxBase;
          const idxOut = ONLINE ? path.join(DATA_DIR, "页面索引.js") : idxFile;
          if (fs.existsSync(idxFile)) {
            const sb = { window: {} };
            vm.createContext(sb);
            vm.runInContext(fs.readFileSync(idxFile, "utf8"), sb, { timeout: 1000 });
            const idx = sb.window.页面索引;
            if (!idx || !idx.页面 || typeof idx.页面 !== "object") throw new Error("页面索引.js 缺 页面 对象");
            const sz = pageValidator.解析尺寸(def);
            const rel = "原型/" + m[1] + ".page.js";
            idx.页面[rel] = {
              名称: def.名称, 宽: sz.w, 高: sz.h,
              指纹: crypto.createHash("sha256").update(json.内容, "utf8").digest("hex"),
              有联动脚本: true,
            };
            const body = Object.entries(idx.页面).map(([k, v]) =>
              '    "' + k + '": { 名称: ' + JSON.stringify(v.名称) + ", 宽: " + v.宽 + ", 高: " + v.高 +
              ', 指纹: "' + v.指纹 + '", 有联动脚本: ' + v.有联动脚本 + " },").join("\n");
            const annotBody = idx.标注 ? Object.entries(idx.标注).map(([k, v]) =>
              '    "' + k + '": ' + JSON.stringify(v) + ",").join("\n") : "";
            const idxText = "/* 页面索引：自动生成，请勿手改。由「sync-index.js」（2.0 补充 .page.js）生成于 " +
              idx.生成时间 + "。 */\nwindow.页面索引 = {\n  生成时间: " + JSON.stringify(idx.生成时间) +
              ",\n  页面: {\n" + body + "\n  },\n" + (idx.标注 ? "  标注: {\n" + annotBody + "\n  },\n" : "") + "};\n";
            notesLib.writeAtomic(idxOut, idxText, "utf8");
          } else {
            索引状态 = "未找到 页面索引.js，请运行同步脚本";
          }
        } catch (err) {
          sendJson(res, 500, { ok: false, 错误: "声明页已写入，但页面索引更新失败：" + err.message });
          return;
        }
        sendJson(res, 200, { ok: true, 文件: "原型/" + m[1] + ".page.js", 修改: new Date().toISOString(), 索引: 索引状态 });
      });
    } catch (err) {
      sendJson(res, 500, { ok: false, 错误: String(err && err.message || err) });
    }
  }

  async function handleNotesApi(req, res, pathname) {
    try {
      /* 令牌 / Origin 先核：/api/notes/* 没带令牌或令牌不对一律 403。提前回响应时把
         没读完的请求体丢掉（req.resume()），连接不挂死。 */
      if (!originAllowed(req, port, ONLINE)) {
        sendJson(res, 403, { ok: false, 错误: "Forbidden：Origin 不符" });
        req.resume();
        return;
      }
      if (!safeEqualBuffers(req.headers["x-canvas-token"] || "", token)) {
        sendJson(res, 403, { ok: false, 错误: "Forbidden：令牌不对（请求头 x-canvas-token 要带注入的令牌）" });
        req.resume();
        return;
      }
      const isSave = pathname === "/api/notes/save";
      const isAttach = pathname === "/api/notes/attachment";
      const isExport = pathname === "/api/notes/export";
      if (!isSave && !isAttach && !isExport) {
        sendJson(res, 404, { ok: false, 错误: "未知的笔记接口：" + pathname });
        req.resume();
        return;
      }
      if (isExport ? req.method !== "GET" : req.method !== "POST") {
        sendJson(res, 405, { ok: false, 错误: (isExport ? "GET" : "POST") + " Only：" + pathname });
        req.resume();
        return;
      }
      if (!notesLib) {
        sendJson(res, 500, { ok: false, 错误: "服务缺少 资源/笔记库.js（引擎升级不完整），笔记接口不可用；请重新跑 scripts/upgrade-engine.js" });
        req.resume();
        return;
      }
      if (isExport) {
        let pack;
        try {
          pack = notesLib.exportNotes(NOTES_ROOT);
        } catch (err) {
          sendJson(res, 500, { ok: false, 错误: "导出失败：" + fileErrorText(err) });
          return;
        }
        sendJson(res, 200, { ok: true, 笔记: pack.笔记, 附件: pack.附件 });
        return;
      }
      /* save / attachment：读请求体（上限按接口分开） */
      let body;
      try {
        body = await readBodyLimited(req, NOTE_BODY_LIMITS[pathname]);
      } catch (err) {
        if (err && err.超限) sendJson(res, 413, { ok: false, 错误: "请求体超过 " + NOTE_BODY_LIMITS[pathname] + " 字节上限（" + pathname + "）" });
        else sendJson(res, 400, { ok: false, 错误: "请求体读取失败：" + (err && err.message ? err.message : err) });
        return;
      }
      let json;
      try {
        json = JSON.parse(body.toString("utf8"));
      } catch (err) {
        sendJson(res, 400, { ok: false, 错误: "请求体不是合法的 JSON" });
        return;
      }
      if (!json || typeof json !== "object" || Array.isArray(json)) {
        sendJson(res, 400, { ok: false, 错误: "请求体必须是 JSON 对象" });
        return;
      }
      if (isAttach) {
        /* 附件：类型在白名单里、数据是合法 base64、解码后不超限、内容和类型对得上 */
        const 类型 = json["类型"];
        if (typeof 类型 !== "string" || !notesLib.ATTACH_TYPES.has(类型)) {
          sendJson(res, 400, { ok: false, 错误: "类型 必须是这几个之一（字符串）：" + Array.from(notesLib.ATTACH_TYPES).join("、") });
          return;
        }
        const 数据 = json["数据"];
        if (typeof 数据 !== "string") { sendJson(res, 400, { ok: false, 错误: "数据 必须是字符串（base64）" }); return; }
        const compact = 数据.replace(/\s+/g, "");
        if (!compact || compact.length % 4 !== 0 || !BASE64_RE.test(compact)) {
          sendJson(res, 400, { ok: false, 错误: "数据 不是合法的 base64" });
          return;
        }
        const buf = Buffer.from(compact, "base64");
        if (buf.length > ATTACH_DECODED_MAX) {
          sendJson(res, 413, { ok: false, 错误: "附件解码后 " + buf.length + " 字节，超过单个 5 MB 上限" });
          return;
        }
        if (类型 === "html" && buf.length > ATTACH_HTML_MAX) {
          sendJson(res, 413, { ok: false, 错误: "html 片段解码后 " + buf.length + " 字节，超过 512 KB 上限" });
          return;
        }
        if (!notesLib.attachmentMatchesType(类型, buf)) {
          sendJson(res, 400, { ok: false, 错误: "附件内容和类型「" + 类型 + "」对不上（按文件魔数识别）" });
          return;
        }
        let saved;
        try {
          saved = notesLib.saveAttachment(NOTES_ROOT, 类型, buf);
        } catch (err) {
          sendJson(res, 500, { ok: false, 错误: "附件保存失败：" + fileErrorText(err) });
          return;
        }
        sendJson(res, 200, { ok: true, 标识: saved.标识, 文件: saved.文件 });
        return;
      }
      /* 保存：先写笔记文件，再立刻再生成清单（静态读盘无缓存，下一次 GET 就是新的） */
      const v = validateSave(json);
      if (!v.ok) { sendJson(res, 400, { ok: false, 错误: v.错误 }); return; }
      let saved;
      try {
        saved = notesLib.saveNote(NOTES_ROOT, v.字段);
      } catch (err) {
        sendJson(res, 500, { ok: false, 错误: "笔记保存失败：" + fileErrorText(err) });
        return;
      }
      let regen;
      try {
        regen = notesLib.regenManifest(ROOT, NOTES_ROOT);
      } catch (err) {
        sendJson(res, 500, { ok: false, 错误: "笔记已写入，但清单更新失败：" + fileErrorText(err) });
        return;
      }
      sendJson(res, 200, {
        ok: true,
        文件: "笔记/" + saved.页面 + "/" + saved.文件名 + ".md",
        修订: saved.修订,
        修改: saved.修改,
        清单: regen.清单,
      });
    } catch (err) {
      /* 兜底：接口里任何意外都不许带崩服务 */
      try { sendJson(res, 500, { ok: false, 错误: "服务内部错误：" + (err && err.message ? err.message : String(err)) }); }
      catch (err2) { try { res.end(); } catch (err3) { /* 连接已经没了 */ } }
    }
  }

  /* 自动退出：只在带 --open（或测试用 CANVAS_AUTO_EXIT=1）时启用。每 sweepMs 清理一次：
     超过 graceMs 没报活、或（收到过 bye 后）超过 byeGraceMs 没回来的客户端删掉；
     一个客户端都不剩、且（有过客户端，或启动超过 startGraceMs）→ 自动退出，不在后台
     留一个看不见的服务进程。退出码：
     - 有过客户端（浏览器真的打开过画布）→ 0：正常「关标签停止」；
     - 从来没有客户端（浏览器没自动打开，或页面没加载出来）→ 2：让启动器弹窗提示
       手动运行命令，而不是无声无息地退出。
     系统睡眠期间不算失联：两次清理的实际间隔明显不对（超过 60 秒且超过 10 倍清理
     间隔）就视为睡过，把睡眠时长补回各客户端的时间戳再判断。 */
  /* 清理与自动退出的判定用文件顶层的 sweepDecisions 纯函数（已导出，测试在进程内覆盖）。
     线上模式永不自动退出——云端没有「浏览器都关了」这回事，实例由平台管理。 */
  const autoExit = !ONLINE && (wantOpen || process.env.CANVAS_AUTO_EXIT === "1");
  let sweepTimer = null;
  let exitCode = 0;
  let exitReason = "";
  let lastSweepAt = Date.now();
  if (autoExit) {
    sweepTimer = setInterval(() => {
      const now = Date.now();
      const snapshot = [];
      for (const [id, c] of clients) snapshot.push({ id, last: c.last, bye: c.bye });
      const d = sweepDecisions(now, lastSweepAt, snapshot, {
        graceMs, byeGraceMs, startGraceMs, sweepMs, everHadClient, startedAt,
      });
      lastSweepAt = now;
      if (d.slept) {
        for (const a of d.adjusted) {
          const c = clients.get(a.id);
          if (c) { c.last = a.last; c.bye = a.bye; }
        }
      }
      for (const id of d.removeIds) clients.delete(id);
      if (d.shouldExit) {
        exitCode = d.exitCode;
        exitReason = d.reason;
        console.log(exitReason);
        stop();
      }
    }, sweepMs);
  }

  /* Ctrl+C / Ctrl+Break = 正常停止：关掉监听和现有连接，事件循环清空后进程自然以
     当前退出码（自动退出路径会预设 0 或 2，手动 Ctrl+C 恒为 0）退出，启动器窗口不会
     把正常停止显示成出错。不在这里直接调 process.exit()——Windows 上从 SIGINT
     处理器里直接退出实测会卡住不退；也要把自己这两个信号监听移除，否则信号 watcher
     本身会让事件循环一直活着。关窗口是系统直接结束进程，不走这里。 */
  process.on("SIGINT", stop);
  process.on("SIGBREAK", stop);
  function stop() {
    process.exitCode = exitCode;   /* 循环排空后自然退出走这个码（0 = 正常，2 = 从没有客户端） */
    process.removeListener("SIGINT", stop);
    process.removeListener("SIGBREAK", stop);
    if (sweepTimer) clearInterval(sweepTimer);
    server.closeAllConnections();
    server.close();
    /* 兜底：万一还有别的东西拖着事件循环（没关干净的连接之类），3 秒后照样按预设的
       退出码退出，不在后台留一个看不见的服务进程。定时器不引用（unref），循环先排空
       就轮不到它 */
    setTimeout(() => process.exit(exitCode), 3000).unref();
  }

  const start = async () => {
    /* 本地只听 127.0.0.1；线上模式听 CANVAS_HOST（缺省 0.0.0.0，平台要能从外面连进来） */
    const host = ONLINE ? (process.env.CANVAS_HOST || "0.0.0.0") : "127.0.0.1";
    const shownHost = host === "0.0.0.0" ? "127.0.0.1" : host;   /* 日志里显示本机可点的地址 */
    try {
      if (port === 0) port = await listenSafePort(server);
      else await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, host, resolve);
      });
    } catch (err) {
      if (err.code === "EADDRINUSE") {
        console.error("端口 " + port + " 已被别的程序占用，服务起不来。换一个端口再试，例如：node 资源/本地服务.js --port " + (port + 1) + (ONLINE ? "" : " --open"));
      } else {
        console.error("本地服务启动失败：" + err.message);
      }
      process.exit(1);
    }
    const url = "http://" + shownHost + ":" + port + "/index.html";
    console.log("项目：" + path.basename(ROOT) + "（" + ROOT + "）");
    if (ONLINE) console.log("线上模式：数据目录 " + DATA_DIR + "，笔记根 " + NOTES_ROOT);
    console.log("地址：" + url);
    console.log(ONLINE
      ? "按 Ctrl+C 停止服务"
      : (autoExit
        ? "关闭浏览器的画布和原型页标签后服务自动停止；也可以按 Ctrl+C 停止"
        : "关闭本窗口或按 Ctrl+C 停止服务"));
    if (wantOpen) openBrowser(url);
  };
  start();
}
