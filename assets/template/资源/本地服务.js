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
     GET  /api/canvas-token      （2.3.3）→ { ok, 令牌 }：页面发现写接口 403（服务重启过、页面里
                                   注入的令牌作废了）时取当前令牌重试（资源/服务客户端.js）。
                                   令牌本来就注入在每个 HTML 文档里，能打开站点就看得到，这个
                                   接口只是让页面不刷新也能拿到新令牌；响应是 JSON 对象、不带
                                   CORS 头，别的源读不到，带 Origin 的请求照 Origin 规则核对。
   - 不主动访问任何外部地址（打开浏览器只是调用系统命令，不发网络请求）。
   - 拼装台的写接口（/api/canvas/*，约定同笔记接口：令牌 / Origin / JSON）：
       POST /api/canvas/save         { 清单: 文本 }                 → 写 页面清单.js
       POST /api/canvas/save-page    { 文件, 原文, 改动 } 或 { 文件, 内容, 新建: true }
                                                                   → 写 原型/<名>.html（只打补丁，原文对不上 409），
                                                                     顺手更新 页面索引.js 的这一页（记录行 + 「改动」段）、记 页面改动.js
       POST /api/canvas/preview      { 文件, 内容 }                 → 暂存没保存的页面文本，
                                                                     /原型/<名>.html?__预览=<编号> 返回它（不落盘）
       GET  /api/canvas/pages        （请求头带令牌）                → { ok, 页面: [{ 文件, 名称 }] }：现扫 原型/ 和 标注/，
                                                                     拼清单据此列出还没进 页面索引.js 的新页面
       POST /api/canvas/save-shell-menu { 原文, title, 菜单, 新建? }  → 写 原型/组件/公共/菜单.js（只换 window.外壳
                                                                     里的 menu 数组和 title 字面量，原文对不上 409）、记 页面改动.js
       细节见各处理函数前的注释。

   线上运行模式（环境变量 CANVAS_DATA_DIR 非空时启用；部署到 ZCode Sites 用）：
   - 监听 process.env.PORT || 3000，地址 process.env.CANVAS_HOST || "0.0.0.0"
     （测试用 CANVAS_HOST=127.0.0.1；--port 指定的端口优先于 PORT）；静态根目录不变
     （还是脚本所在项目的根），URL 里的 笔记/…（清单、附件）从笔记根读，不从项目目录读。
   - 笔记根 = <CANVAS_DATA_DIR>/笔记。启动时笔记根里没有哨兵文件 .已初始化（点开头，
     清单扫描和导出都跳过它）才初始化：把项目自带的笔记（不含 _同步/）复制过去，
     成功后写哨兵；哨兵在（数据目录被平台保留下来）就不再复制，避免覆盖线上笔记。
   - 注入的配置多一个字段：window.画布本地服务 = { 令牌, 心跳毫秒, 线上: true }。
   - 令牌是持久的：数据目录里的 .服务令牌（点开头，清单扫描和导出都会跳过）没有就生成一份
     写进去，有就沿用；多个实例、重启、重新部署之后都不变。云端实例闲置会被回收、重新部署
     会换进程，令牌跟着变的话，重启前打开的页面里注入的令牌就作废了，保存一律 403、页面
     显示「保存失败」（2.3.3 修）。写不进数据目录就用临时令牌（日志里说明）。
   - 不自动退出、不开浏览器；线上 Origin 比主机名：Origin 的主机名和 X-Forwarded-Host
     第一跳 或 Host 头 任一对上就放行（zai.site 代理会把 X-Forwarded-Host 改写成内部
     主机名，整串比对会把同源保存误拒 403，2026-12-21 修）；都拿不到就不检查 Origin。
   - 日志写标准输出。本地模式（启动器、node 资源\本地服务.js --open）行为不变。
   - 拼页面保存的落点是数据目录覆盖层（<CANVAS_DATA_DIR>/原型/<名>.html、页面改动.js、页面索引.js）：
     读的底稿是覆盖层里的、没有就用站点原件；静态读取覆盖层优先，所以 pull 拉得到。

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
/* 页面补丁 / 分词：拼页面写 HTML 页时打补丁、记改动日志用（和拼页面、体检共用同一份判断）。
   同样不拦启动：缺了只是页面写接口回 500。 */
let pagePatch = null;
let 分词 = null;
try {
  pagePatch = require("./页面补丁.js");
  分词 = require("./页面分词.js");
} catch (err) { pagePatch = null; 分词 = null; }
/* JS 对象字面量解析：外壳菜单接口写完 菜单.js 后按数据读一遍，确认 window.外壳 没被写坏。
   同样不拦启动：缺了只是少一道写后核对。 */
let jsObject = null;
try { jsObject = require("./JS对象.js"); } catch (err) { jsObject = null; }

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

/* 线上覆盖层里的路径：页面清单.js、页面索引.js、页面改动.js、原型/<名>.page.js、原型/<名>.html
   （线上写接口的落点：拼清单、拼页面保存）。这些路径在静态读取时优先查覆盖根（数据目录），
   覆盖层没有该文件再回项目根。 */
function 是覆盖路径(rel) {
  return rel === "/页面清单.js" || rel === "/页面索引.js" || rel === "/页面改动.js" ||
    rel === "/原型/组件/公共/菜单.js" ||
    /^\/原型\/[^\/]+\.page\.js$/.test(rel) || /^\/原型\/[^\/]+\.html$/.test(rel);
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
   - 覆盖根：线上拼清单 / 拼页面保存的数据目录。给了它，页面清单.js / 页面索引.js / 页面改动.js /
     原型/*.page.js / 原型/*.html 这几类路径先查覆盖根里的文件（存在才优先，没有回项目根）。 */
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
    /* 线上模式：/笔记/… 从笔记根读（opts.notesRoot）；页面清单 / 索引 / 改动日志 / 原型页先查覆盖根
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
   跨源一律拒绝。线上模式：令牌才是唯一凭证，Origin 只在能核对时才核对——比较主机名：
   Origin 的主机名和 X-Forwarded-Host 第一跳 或 Host 头 任一对上就放行。旧规则要求
   「proto://第一跳」整串相等，但 zai.site 的代理会把 X-Forwarded-Host 改写成内部主机名，
   和浏览器 Origin 的公开域名永远对不上，同源保存被误拒 403（2026-12-21 实测）。
   主机名比整串稳：真实代理转发 Host 名不会凭空多出来；都对不上（真跨源）仍拒绝，
   一个可核对的主机名都拿不到就不检查 Origin（学旧规则的兜底）。 */
function originAllowed(req, port, online) {
  const origin = req.headers.origin;
  if (origin === undefined) return true;
  if (!online) return origin === "http://127.0.0.1:" + port;
  const hostOf = (v) => {
    try {
      return new URL(v).hostname.toLowerCase().replace(/\.$/, "");
    } catch (err) {
      return null;
    }
  };
  const originHost = hostOf(origin);
  if (!originHost) return true;
  const 备选 = [];
  const fwdHost = req.headers["x-forwarded-host"];
  if (fwdHost !== undefined) 备选.push(String(Array.isArray(fwdHost) ? fwdHost[0] : fwdHost).split(",")[0].trim());
  const host = req.headers.host;
  if (host !== undefined) 备选.push(String(Array.isArray(host) ? host[0] : host).trim());
  const 可比 = 备选.filter((h) => h).map((h) => h.toLowerCase().replace(/\.$/, ""));
  if (!可比.length) return true;
  return 可比.indexOf(originHost) !== -1;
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

module.exports = { createStaticServer, isBlockedPort, listenSafePort, sweepDecisions, 取或建令牌, 读令牌文件, 写令牌文件 };

/* ---------- 令牌（写接口的凭证，2.3.3 起持久）----------
   来源按优先级：
     环境变量 CANVAS_TOKEN（平台 / 测试指定，32–128 位十六进制）→
     线上模式（数据目录非空）：数据目录里的 .服务令牌（点开头，清单扫描和导出都会跳过）——有就沿用，
       没有就生成一份原子写进去 →
     数据目录为空（本地模式）：每次启动随机生成（服务是用户自己双击起来的，换一次换一个令牌没有
       影响，页面端遇到 403 同样会取新令牌重试）。
   线上必须持久：云端实例闲置会被回收、重新部署会换进程，令牌跟着变的话，重启前打开的页面里注入的
   令牌就作废了，保存一律 403、页面显示「保存失败」。
   写不进去（只读挂载、文件被占用：EPERM / EBUSY 退避重试几次）返回 已持久: false，调用方先用临时令牌。
   多个实例同时起、同时写令牌文件时以磁盘上的为准（命令行入口的 同步令牌：请求带的令牌和内存里的对不上
   就重读一遍文件）。三个都是纯函数（参数传目录和环境），测试在进程内直接调 */
function 读令牌文件(数据目录) {
  try {
    const t = fs.readFileSync(path.join(数据目录, ".服务令牌"), "utf8").trim();
    return /^[0-9a-f]{32}$/i.test(t) ? t.toLowerCase() : "";
  } catch (err) {
    return "";
  }
}
function 写令牌文件(数据目录, 令牌) {
  const 文件 = path.join(数据目录, ".服务令牌");
  const 临时 = 文件 + ".tmp-" + process.pid;
  for (let 次 = 0; 次 < 3; 次 += 1) {
    try {
      fs.mkdirSync(数据目录, { recursive: true });
      fs.writeFileSync(临时, 令牌 + "\n", "utf8");
      fs.renameSync(临时, 文件);
      return true;
    } catch (err) {
      const 占用 = err && (err.code === "EPERM" || err.code === "EBUSY");
      try { fs.rmSync(临时, { force: true }); } catch (e2) { /* 清不掉就算了 */ }
      if (!占用) return false;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 40);   /* 同步等 40ms 再试 */
    }
  }
  return false;
}
function 取或建令牌(数据目录, 环境 = process.env) {
  const 指定 = String((环境 && 环境.CANVAS_TOKEN) || "").trim();
  if (/^[0-9a-f]{32,128}$/i.test(指定)) return { 令牌: 指定.toLowerCase(), 已持久: true };
  if (!数据目录) return { 令牌: crypto.randomBytes(16).toString("hex"), 已持久: false };
  const 已有 = 读令牌文件(数据目录);
  if (已有) return { 令牌: 已有, 已持久: true };
  const t = crypto.randomBytes(16).toString("hex");
  return { 令牌: t, 已持久: 写令牌文件(数据目录, t) };
}

/* ---------- 直接用命令行运行：读参数、起服务 ---------- */
if (require.main === module) {
  const args = process.argv.slice(2);
  const hasFlag = (name) => args.includes(name);
  const flagValue = (name) => {
    const i = args.indexOf(name);
    return i !== -1 ? args[i + 1] : undefined;
  };
  /* 线上运行模式：CANVAS_DATA_DIR 非空时启用（见文件头「线上运行模式」）。
     数据目录 resolve 成绝对路径：Windows 上环境变量里写成正斜杠时，和 path.resolve 出来的文件路径
     一个正一个反，覆盖层里的文件会被静态服务的越界检查当成跑出目录（回 403） */
  const DATA_DIR_ENV = (process.env.CANVAS_DATA_DIR || "").trim();
  const ONLINE = DATA_DIR_ENV !== "";
  const DATA_DIR = ONLINE ? path.resolve(DATA_DIR_ENV) : "";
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

  /* 令牌：写接口的凭证（取用规则是模块级的 取或建令牌 / 同步令牌用的 读令牌文件，见「令牌」一节，
     测试在进程内直接调）。线上模式启动时没写进数据目录（写失败）就先用临时令牌，之后每次
     同步令牌 都会再试一次写，写进去就转成持久的 */
  const 初 = 取或建令牌(ONLINE ? DATA_DIR : "", process.env);
  let token = 初.令牌;
  let 令牌已持久 = 初.已持久;
  if (ONLINE && !令牌已持久) {
    console.error("线上模式：令牌没能写进数据目录（" + path.join(DATA_DIR, ".服务令牌") + "），先用临时令牌，页面端遇到 403 会自动续期；之后写进去了会转成持久的。");
  }
  function 同步令牌() {
    if (!ONLINE) return;
    const t = 读令牌文件(DATA_DIR);
    if (t) {
      令牌已持久 = true;
      if (!safeEqualBuffers(t, token)) token = t;    /* 别的实例重写过：以磁盘上的为准 */
      return;
    }
    if (!令牌已持久 && 写令牌文件(DATA_DIR, token)) {
      令牌已持久 = true;
      console.log("线上模式：令牌已写进数据目录，之后重启不变。");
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
      const relLower = path.relative(ROOT, file).replace(/\\/g, "/").toLowerCase();
      /* 拼页面的即时预览：地址带 ?__预览=<编号> 的 HTML 页返回暂存的文本（不落盘），其它照旧 */
      if (relLower.endsWith(".html")) {
        const 预览文本 = 取预览(req.url, relLower);
        if (预览文本 !== null) return Buffer.from(预览文本, "utf8");
      }
      const dest = String(req.headers["sec-fetch-dest"] || "document").toLowerCase();
      if (dest !== "document") return body;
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

  /* 浏览器报活：/api/ping、/api/bye 校验令牌（取或建令牌，见上），不对回 403 */
  const clients = new Map();          /* 客户端 id → { last: 最近报活时间, bye: 告别时间或 null } */
  let everHadClient = false;
  const startedAt = Date.now();
  /* GET /api/canvas-token → { ok, 令牌 }：页面里的令牌作废（服务重启过）时取当前令牌重试，
     见文件头「接口与安全约定」 */
  function handleToken(req, res) {
    if (req.method !== "GET") {
      res.statusCode = 405;
      res.setHeader("Content-Type", "text/plain; charset=utf-8");
      res.end("GET Only");
      return;
    }
    if (!originAllowed(req, port, ONLINE)) {
      res.statusCode = 403;
      res.setHeader("Content-Type", "text/plain; charset=utf-8");
      res.end("Forbidden");
      return;
    }
    同步令牌();
    sendJson(res, 200, { ok: true, 令牌: token });
  }
  function handleApi(req, res, pathname) {
    if (pathname === "/api/canvas-token") { handleToken(req, res); return true; }
    /* 请求带了令牌却和内存里的对不上：线上先对一遍磁盘上的令牌（别的实例重写过、或自己
       启动时拿到的是临时令牌），再往下校验 */
    const 呈上的令牌 = req.headers["x-canvas-token"];
    if (ONLINE && typeof 呈上的令牌 === "string" && 呈上的令牌 && !safeEqualBuffers(呈上的令牌, token)) 同步令牌();
    if (pathname !== "/api/ping" && pathname !== "/api/bye") {
      if (pathname === "/api/canvas/save") {
        handleCanvasSave(req, res);           /* 2.0 P3：清单写接口（拼装台），同源安全约定 */
        return true;
      }
      if (pathname === "/api/canvas/save-page") {
        handlePageSave(req, res);             /* 2.3：页面拼装台写 HTML 页（只允许 原型/<名称>.html，打补丁） */
        return true;
      }
      if (pathname === "/api/canvas/preview") {
        handlePagePreview(req, res);          /* 2.3：拼页面暂存没保存的页面文本，给即时预览用 */
        return true;
      }
      if (pathname === "/api/canvas/pages") {
        handlePageList(req, res);             /* 2.3：列目录里现有的页面文件，拼清单据此显示没进索引的新页面 */
        return true;
      }
      if (pathname === "/api/canvas/save-shell-menu") {
        handleShellMenuSave(req, res);        /* 2.3：拼页面写外壳菜单（原型/组件/公共/菜单.js，只换 window.外壳 里的 menu / title） */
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

  /* 2.3：POST /api/canvas/save-page —— 页面拼装台写 HTML 页（轻改：文字 / 外观 / 参数 / 属性 / 标识；
     2.3 起加上拼装：加内容 / 删除 / 挪动 / 状态浮层，改动列表里多出 删除、拼装 两种，老块原文本整段搬；
     2.3 起加上数据块：x-table 这类组件的内容在 <script type="application/json"> 里，改动列表里的 数据块 一种只换那一段内容；
     2.3 补：拼页面当场新建的数据块走 数据块新增，整段 <script> 插进文件（落点见 资源/页面补丁.js 的 数据块新增一处）。
     安全边界：Origin → 令牌 → POST → ≤ 2 MB → 文件只允许 原型/<名称>.html → 拒绝符号链接 / 目录逃逸 → 原子写。
     两种请求：
       新建  { 文件, 内容, 新建: true }   同名页面（.html / .page.js）已存在就 409，不覆盖
       修改  { 文件, 原文, 改动 }           原文 必须和磁盘上的一字不差（别处改过就 409，重新打开再改）；
                                     改动 是 资源/页面补丁.js 的改动列表，由服务端打补丁——没动过的部分
                                     一个字节都不变；打不上补丁 400，不写文件
     写完顺手做两件事：页面索引.js 里这一页的记录（名称 / 宽高 / 指纹）；项目根 页面改动.js 记下这次改动
     （verify 据此核对用户改动有没有被 agent 覆盖；加进来的块记「新增」、删掉的块记「删除」）。线上模式两样都写数据目录覆盖层。 */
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
      if (!notesLib || typeof notesLib.writeAtomic !== "function" || !pagePatch) {
        sendJson(res, 500, { ok: false, 错误: "服务缺少 资源/笔记库.js 或 资源/页面补丁.js，页面接口不可用" });
        req.resume();
        return;
      }
      let body;
      try {
        body = await readBodyLimited(req, 2 * 1024 * 1024);
      } catch (err) {
        sendJson(res, err && err.超限 ? 413 : 400, { ok: false, 错误: err && err.超限 ? "页面超过 2 MB" : "请求体读取失败：" + (err && err.message ? err.message : err) });
        return;
      }
      let json;
      try { json = JSON.parse(body.toString("utf8") || "{}"); }
      catch (err) { sendJson(res, 400, { ok: false, 错误: "Bad JSON" }); return; }
      if (!json || typeof json !== "object" || Array.isArray(json)) {
        sendJson(res, 400, { ok: false, 错误: "请求体必须是 JSON 对象" });
        return;
      }
      const rel = typeof json.文件 === "string" ? json.文件 : "";
      const m = rel.match(/^原型\/([^\/\\:*?"<>|\u0000-\u001f]+)\.html$/);
      if (!m || rel.includes("\\") || rel.includes("..") || /[. ]$/.test(m[1]) ||
          /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(m[1]) || m[1].length > 80) {
        sendJson(res, 400, { ok: false, 错误: "文件 只允许 原型/<页面名>.html（文件名不含路径、控制字符或 Windows 保留名）" });
        return;
      }
      const 新建 = json.新建 === true;
      if (新建 ? (typeof json.内容 !== "string" || !json.内容.trim())
               : (typeof json.原文 !== "string" || !Array.isArray(json.改动))) {
        sendJson(res, 400, { ok: false, 错误: 新建 ? "新建要带 内容（整份页面）" : "修改要带 原文（打开这一页时的文本）和 改动（列表，可以空）" });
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
      /* 落点：线上模式写数据目录覆盖层（原型/<名>.html；名字合法性已由正则 + 保留名把关，
         覆盖层目录在受控数据目录里，dirname 再核一遍双保险），读的底稿是覆盖层里的、没有就用项目原件；
         本地读写都是项目 原型/。新建查重两边都查：覆盖层已有、或项目自带同名页面都不允许新建覆盖。 */
      const protoDirEff = ONLINE ? path.join(DATA_DIR, "原型") : protoDir;
      const file = ONLINE ? path.join(DATA_DIR, "原型", m[1] + ".html") : path.resolve(protoDir, m[1] + ".html");
      if (path.dirname(file) !== protoDirEff) {
        sendJson(res, 400, { ok: false, 错误: "文件路径不允许离开 原型 目录" });
        return;
      }
      const 盘上 = ONLINE && !fs.existsSync(file) ? path.join(protoDir, m[1] + ".html") : file;
      const 同名 = ["html", "page.js"].some((ext) =>
        fs.existsSync(path.join(protoDirEff, m[1] + "." + ext)) ||
        (ONLINE && fs.existsSync(path.join(protoDir, m[1] + "." + ext))));
      if (新建 && 同名) {
        sendJson(res, 409, { ok: false, 错误: "同名页面已存在（.html 或 .page.js）；新建不会覆盖已有页面" });
        return;
      }
      if (!新建 && !fs.existsSync(盘上)) {
        sendJson(res, 404, { ok: false, 错误: "页面文件不存在：" + rel });
        return;
      }
      if ([file, 盘上].some((p) => fs.existsSync(p) && fs.lstatSync(p).isSymbolicLink())) {
        sendJson(res, 400, { ok: false, 错误: "目标是符号链接，拒绝写入" });
        return;
      }
      let 原文 = "", 新文本, 回退 = [], 对应 = null;
      if (新建) {
        if (json.内容.charCodeAt(0) === 0xFEFF) {
          sendJson(res, 400, { ok: false, 错误: "页面文本应为无 BOM 的 UTF-8" });
          return;
        }
        新文本 = json.内容;
      } else {
        原文 = fs.readFileSync(盘上, "utf8");
        if (原文 !== json.原文) {
          sendJson(res, 409, { ok: false, 错误: "文件在别处改过了（编辑器、agent 或同步），和拼页面打开时不一样。重新打开这一页再改" });
          return;
        }
        const out = pagePatch.应用(原文, json.改动);
        if (!out.ok) {
          sendJson(res, 400, { ok: false, 错误: "改动打不上补丁，页面没有保存：" + out.错误 });
          return;
        }
        新文本 = out.文本;
        回退 = out.回退;
        对应 = out.对应;
      }
      const 结构问题 = pagePatch.结构问题(新文本);
      if (结构问题.length) {
        sendJson(res, 400, { ok: false, 错误: "改完的页面标签结构有问题（第 " + 结构问题[0].行 + " 行：" + 结构问题[0].信息 + "），没有保存" });
        return;
      }
      try {
        notesLib.writeAtomic(file, 新文本, "utf8");
      } catch (err) {
        sendJson(res, 500, { ok: false, 错误: "写入失败：" + err.message });
        return;
      }
      const 模型 = pagePatch.建模(新文本, {});
      const def = 模型.def || { 名称: m[1], 尺寸: "" };
      const sz = pageValidator ? pageValidator.解析尺寸(def) : { w: 1440, h: 900 };
      /* 指纹只是「内容变没变」的记号：取 SHA-256 的前 40 位，和 页面索引.js 里 HTML 页的写法一样长；
         下一次同步脚本会换成它自己的算法（页面 + 组件 + 图标文件的复合指纹） */
      const 指纹 = crypto.createHash("sha256").update(新文本, "utf8").digest("hex").slice(0, 40);
      /* 改动日志：新建的页面不记（整页都是新写的）；修改按改动列表逐条记。
         先记日志再改索引：索引的「改动」段要写这一页还在生效的条数（画布按它给卡打标记） */
      let 日志状态 = "", 改动数;
      if (!新建) {
        try {
          const r = 记改动(rel, 原文, 新文本, json.改动 || [], 对应);
          日志状态 = r.文本;
          改动数 = r.生效;
        } catch (err) { 日志状态 = "改动日志没写上：" + (err && err.message ? err.message : err); }
      }
      /* 页面写成功后同步更新 页面索引.js 里这一页的记录（名称 / 宽高 / 指纹）和改动数，只改那一行；
         新建页无需手工跑同步脚本就能在画布按声明尺寸显示。 */
      let 索引状态 = "已更新";
      try {
        /* 线上：覆盖层已有索引用它做底稿，没有用项目自带索引做底稿；写入永远进覆盖层 */
        const idxFile = ONLINE && fs.existsSync(path.join(DATA_DIR, "页面索引.js")) ? path.join(DATA_DIR, "页面索引.js") : path.join(rootReal, "页面索引.js");
        const idxOut = ONLINE ? path.join(DATA_DIR, "页面索引.js") : idxFile;
        if (!fs.existsSync(idxFile)) {
          索引状态 = "未找到 页面索引.js，请运行同步脚本";
        } else {
          const patched = 索引补丁(fs.readFileSync(idxFile, "utf8"), rel, {
            名称: def.名称, 宽: sz.w, 高: sz.h, 指纹: 指纹, 有联动脚本: /page-size/i.test(新文本),
          }, 改动数);
          if (patched === null) 索引状态 = "页面索引.js 的格式认不出，请运行同步脚本";
          else notesLib.writeAtomic(idxOut, patched, "utf8");
        }
      } catch (err) {
        sendJson(res, 500, { ok: false, 错误: "页面已写入，但页面索引更新失败：" + err.message });
        return;
      }
      sendJson(res, 200, { ok: true, 文件: rel, 修改: new Date().toISOString(), 索引: 索引状态, 回退, 日志: 日志状态 });
    } catch (err) {
      sendJson(res, 500, { ok: false, 错误: String(err && err.message || err) });
    }
  }

  /* 页面索引.js 里某一页的记录行换成新的，别的记录和字段原样不动（只动这一行，不走整份重写）。
     记录行是 1.x 同步脚本的写法：`    "原型/x.html": { 名称: "…", 宽: 1440, 高: 900, … },`。
     这一页已有记录就只改 名称 / 宽 / 高 / 指纹（状态、组件这些字段留着）；没有就插进 页面 段末尾。
     改动数（可选）：这一页还在生效的用户改动条数——写进「改动」段（`    "原型/x.html": 2,`，同步脚本的同一种写法），
     0 就去掉这一行、段空了连段去掉；undefined 不动这一段（新建的页面不记改动）。
     认不出格式（没有 页面 段、段没有收尾）返回 null。 */
  function 索引补丁(idxText, rel, 记录, 改动数) {
    const 行 = idxText.split("\n");
    const 头 = "    " + JSON.stringify(rel) + ": {";
    const i = 行.findIndex((l) => l.startsWith(头));
    if (i !== -1) {
      let l = 行[i];
      l = l.replace(/名称: "(?:[^"\\]|\\.)*"/, "名称: " + JSON.stringify(记录.名称));
      l = l.replace(/宽: \d+/, "宽: " + 记录.宽);
      l = l.replace(/高: \d+/, "高: " + 记录.高);
      l = l.replace(/指纹: "[0-9a-f]+"/, "指纹: " + JSON.stringify(记录.指纹));
      行[i] = l;
      if (!改改动段(行, rel, 改动数)) return null;
      return 行.join("\n");
    }
    const s = 行.findIndex((l) => l === "  页面: {");
    if (s === -1) return null;
    let e = s + 1;
    while (e < 行.length && 行[e] !== "  },") e += 1;
    if (e >= 行.length) return null;
    行.splice(e, 0, "    " + JSON.stringify(rel) + ": { 名称: " + JSON.stringify(记录.名称) + ", 宽: " + 记录.宽 + ", 高: " + 记录.高 +
      ", 指纹: " + JSON.stringify(记录.指纹) + ", 有联动脚本: " + (记录.有联动脚本 ? "true" : "false") + " },");
    if (!改改动段(行, rel, 改动数)) return null;
    return 行.join("\n");
  }
  /* 「改动」段里这一页的那一行（就地在行数组上改）：有段就改 / 插 / 删这一行，段空了连段去掉；
     没段而条数大于 0 就在文件末尾的 `};` 前起一段。改动数是 undefined 就什么都不动。
     段没有收尾、文件末尾没有 `};` 时返回 false（认不出格式）。 */
  function 改改动段(行, rel, 改动数) {
    if (改动数 === undefined || 改动数 === null) return true;
    const 头 = "    " + JSON.stringify(rel) + ":";
    const s = 行.findIndex((l) => l === "  改动: {");
    if (s === -1) {
      if (!(改动数 > 0)) return true;
      const 末 = 行.lastIndexOf("};");
      if (末 === -1) return false;
      行.splice(末, 0, "  改动: {", 头 + " " + 改动数 + ",", "  },");
      return true;
    }
    let e = s + 1;
    while (e < 行.length && 行[e] !== "  },") e += 1;
    if (e >= 行.length) return false;
    const k = 行.findIndex((l, n) => n > s && n < e && l.startsWith(头));
    if (改动数 > 0) {
      if (k !== -1) 行[k] = 头 + " " + 改动数 + ",";
      else 行.splice(e, 0, 头 + " " + 改动数 + ",");
    } else if (k !== -1) {
      行.splice(k, 1);
      if (e - s === 2) 行.splice(s, 2);     /* 这一段只有这一行：连段头、段尾一起去掉（和同步脚本的输出一致） */
    }
    return true;
  }

  /* 改动日志 项目根 页面改动.js（线上写覆盖层），格式见 资源/页面补丁.js 的 日志文本：
     一条 = 某个页面的某个元素的某个字段 { 编号, 文件, 标识, 标签, 行, 字段, 段?, 原值, 新值, 时间, 次数, 状态 }。
     同一处再改只更新新值、次数加一；改回原值就把这条删掉。标识按 资源/页面补丁.js 的规则
     （笔记标识 → id → 位置）；元素后来有了笔记标识 / id 的，按位置记的旧条目跟着换成新标识。
     结构改动（2.3 拼页面补齐）：加进来的块记一条「新增」，删掉的块记一条「删除」，被删的块原来记的条目一起去掉，
     挪动不记。有结构改动时元素序号会变，按 应用 给的 对应（改前的序号 → 改后的序号）换算；
     按位置记的旧条目按改后的位置重写标识。
     返回 { 文本: 给拼页面看的一句话（没记什么就是空串）, 生效: 这一页还在生效的条数（写进页面索引的「改动」段） }。 */
  function 改动字段(op) {
    if (op.类型 === "文本") return { 字段: "文本", 段: op.段 || 0 };
    if (op.类型 === "样式") return { 字段: "样式:" + op.名 };
    if (op.类型 === "属性") return { 字段: op.名 === "class" ? "样式类" : op.名 === "data-note" ? "笔记标识" : "属性:" + op.名 };
    if (op.类型 === "页面") return { 字段: op.名 === "尺寸" ? "页面尺寸" : op.名 === "状态表" ? "页面状态表" : "页面名称" };
    return null;
  }
  function 记改动(rel, 原文, 新文本, ops, 对应) {
    const 日志文件 = ONLINE ? path.join(DATA_DIR, "页面改动.js") : path.join(ROOT, "页面改动.js");
    const 底稿 = ONLINE && !fs.existsSync(日志文件) ? path.join(ROOT, "页面改动.js") : 日志文件;
    const 日志 = (fs.existsSync(底稿) && pagePatch.读日志(fs.readFileSync(底稿, "utf8"))) || { 改动: [] };
    const 条 = 日志.改动;
    const 原doc = 分词.解析(原文), doc = 分词.解析(新文本);
    const 挪 = 对应 && typeof 对应 === "object" ? 对应 : null;          /* 有结构改动时才有：改前的元素序号 → 改后的序号 */
    const 改后的 = (旧序号) => (挪 ? (旧序号 in 挪 ? doc.元素[挪[旧序号]] || null : null) : doc.元素[旧序号] || null);
    const now = new Date();
    const p2 = (x) => String(x).padStart(2, "0");
    const 时间 = now.getFullYear() + "-" + p2(now.getMonth() + 1) + "-" + p2(now.getDate()) + " " + p2(now.getHours()) + ":" + p2(now.getMinutes());
    const 值文本 = (v) => (v === undefined || v === null ? "" : String(v));
    const 同值 = (a, b) => 值文本(a).trim() === 值文本(b).trim();
    let 记 = 0;
    /* 旧条目先跟着结构改动走（日志里的标识是上一次保存时的样子，按改前的文本找）：
       这一遍被删的块，它的条目不要了（下面另记一条「删除」）；删掉的块又回来了，「删除」那条不要了 */
    const 用户加的 = new Set(条.filter((e) => e.文件 === rel && e.字段 === "新增").map((e) => pagePatch.找元素(原doc, e.标识)).filter(Boolean));
    if (挪) {
      for (let i = 条.length - 1; i >= 0; i -= 1) {
        const e = 条[i];
        if (e.文件 !== rel) continue;
        const 旧el = pagePatch.找元素(原doc, e.标识), 还在 = !!旧el && 原doc.元素.indexOf(旧el) in 挪;
        if (e.字段 === "删除") { if (还在) { 条.splice(i, 1); 记 += 1; } continue; }
        if (旧el && !还在) { 条.splice(i, 1); 记 += 1; }
      }
    }
    /* 按位置记的旧条目：元素换到改后的位置上重新取标识（有了笔记标识 / id 就用它——位置在增删元素后会变，标识不会） */
    条.forEach((e) => {
      if (e.文件 !== rel || e.标识.indexOf("路径:") !== 0) return;
      const 旧el = pagePatch.找元素(挪 ? 原doc : doc, e.标识);
      const id = 旧el ? pagePatch.标识(doc, 挪 ? 改后的(原doc.元素.indexOf(旧el)) : 旧el) : null;
      if (id && id.标识 !== e.标识) e.标识 = id.标识;
    });
    let 下一个编号 = 条.reduce((mx, e) => Math.max(mx, Number(e.编号) || 0), 0) + 1;
    const 记一条 = (标识, 标签, 行, 字段, 原值, 新值) => {
      const 旧 = 条.find((e) => e.文件 === rel && e.标识 === 标识 && e.字段 === 字段.字段 && (字段.段 === undefined || e.段 === 字段.段));
      if (旧 && 同值(旧.原值, 新值)) { 条.splice(条.indexOf(旧), 1); 记 += 1; return; }   /* 改回原值：这条不要了 */
      if (旧) {
        旧.新值 = 新值; 旧.时间 = 时间; 旧.次数 = (Number(旧.次数) || 1) + 1; 旧.状态 = "生效";
        旧.标签 = 标签; 旧.行 = 行;
      } else {
        const e = { 编号: 下一个编号, 文件: rel, 标识, 标签, 行, 字段: 字段.字段, 原值, 新值, 时间, 次数: 1, 状态: "生效" };
        if (字段.段 !== undefined) e.段 = 字段.段;
        条.push(e);
        下一个编号 += 1;
      }
      记 += 1;
    };
    for (const op of ops) {
      if (!op || typeof op !== "object") continue;
      if (op.类型 === "删除") {
        if (op.段 !== undefined) continue;                               /* 删掉的文字段不记（文本一条就够） */
        const el = 原doc.元素[op.元素], id = el ? pagePatch.标识(原doc, el) : null;   /* 按改前的样子记：核对时看这个块还在不在 */
        if (id && !用户加的.has(el)) 记一条(id.标识, id.标签, id.行, { 字段: "删除" }, id.标签, "");   /* 用户自己加的块删了就两清 */
      } else if (op.类型 === "拼装") {
        if (!op.节点) continue;                                          /* 挪动不记 */
        const 序号 = pagePatch.路径取序号(新文本, op.路径), id = 序号 === null ? null : pagePatch.标识(doc, 序号);
        if (!id) continue;
        const 曾删 = 条.find((e) => e.文件 === rel && e.字段 === "删除" && e.标识 === id.标识);
        if (曾删) { 条.splice(条.indexOf(曾删), 1); 记 += 1; continue; }   /* 删掉的块又加回来（撤销删除）：两清 */
        记一条(id.标识, id.标签, id.行, { 字段: "新增" }, "", id.标签);
      } else if (op.类型 === "数据块") {
        /* 数据块（2.3）：一格一条，标识 "数据块:<id>"、字段 "数据:<路径>"。数组重排 / 增删项时旧条目的下标按 对应 换算，
           被删掉的项的条目一起去掉；新加的项不记「新增」，它里面填了内容的格子各记一条（原值空）；清空的格子把旧条目去掉 */
        const did = String(op.块), 标识 = "数据块:" + did;
        for (let i = 条.length - 1; i >= 0; i -= 1) {
          const e = 条[i];
          if (e.文件 !== rel || e.标识 !== 标识) continue;
          const 路 = 换数据下标(String(e.字段 || "").slice(3), op.对应 || {});
          if (路 === null) { 条.splice(i, 1); 记 += 1; } else e.字段 = "数据:" + 路;
        }
        const 用 = doc.元素.find((x) => x.标签 !== "script" && String(x.属性.src || "") === "#" + did);
        const 标签 = 用 ? 用.标签 : "数据块", 行 = 用 ? 用.行 : 0;
        (op.细目 || []).forEach((d) => {
          const 字段 = { 字段: "数据:" + d.路径 };
          if (d.新值 === null || d.新值 === undefined || d.新值 === "") {
            const 旧 = 条.find((e) => e.文件 === rel && e.标识 === 标识 && e.字段 === 字段.字段);
            if (旧) { 条.splice(条.indexOf(旧), 1); 记 += 1; }
            return;
          }
          记一条(标识, 标签, 行, 字段, 值文本(d.原值), 值文本(d.新值));
        });
      } else if (op.类型 === "数据块新增") {
        /* 拼页面新建的数据块（2.3 补）：记一条「新增」（标识 数据块:<id>，核对看这一块还在不在、还是不是合法 JSON）。
           标签 / 行取引用它的组件；同一遍里才加进来的组件也能对上（改动列表先拼装后数据块，doc 是改后的文本） */
        const did = String(op.块);
        const 用 = doc.元素.find((x) => x.标签 !== "script" && String(x.属性.src || "") === "#" + did);
        记一条("数据块:" + did, 用 ? 用.标签 : "数据块", 用 ? 用.行 : 0, { 字段: "新增" }, "", "数据块");
      } else {
        const 字段 = 改动字段(op);
        if (!字段) continue;
        let 标识 = "页面", 标签 = "", 行 = 0;
        if (op.类型 !== "页面") {
          const id = 改后的(op.元素) ? pagePatch.标识(doc, 改后的(op.元素)) : null;
          if (!id) continue;                                             /* 这一块在同一遍里删掉了：不用记 */
          标识 = id.标识; 标签 = id.标签; 行 = id.行;
        }
        记一条(标识, 标签, 行, 字段, 值文本(op.原值), 值文本(op.值));
      }
    }
    if (记) notesLib.writeAtomic(日志文件, pagePatch.日志文本(日志), "utf8");
    return { 文本: 记 ? "记了 " + 记 + " 条改动" : "", 生效: 条.filter((e) => e.文件 === rel && e.状态 !== "已放弃").length };
  }
  /* 数据块日志条目的路径按 对应（数组路径 → { 改前下标: 改后下标 }，数组路径按改后的下标写）换算：
     外层数组先换，换完再换里层的。某一段所在的项被删了返回 null（这条不要了）。没动的数组不在 对应 里 */
  function 换数据下标(路径, 对应) {
    const 段 = String(路径).split(".");
    const 键们 = Object.keys(对应).sort((a, b) => a.split(".").length - b.split(".").length);
    for (const 键 of 键们) {
      const 前 = 键 === "" ? [] : 键.split(".");
      if (前.length >= 段.length || 前.some((s, i) => s !== 段[i])) continue;
      const 老 = 段[前.length];
      const 映 = 对应[键];
      if (!(老 in 映)) return null;
      段[前.length] = String(映[老]);
    }
    return 段.join(".");
  }

  /* 2.3：GET /api/canvas/pages —— 列出 原型/ 和 标注/ 里现有的页面文件。拼清单的页面库读的是 页面索引.js
     （上次同步扫出来的），AI 新生成、还没跑同步的页面在索引里没有，搜也搜不到。这里按同步脚本同一套规则现扫目录：
     只认 原型/、标注/ 的直接子级；_ 或 . 开头的不算；.html 和 .page.js 都算页面；名称 data-page-name → <title> → 文件名。
     只读不写（登记进索引还是同步脚本的事）。拼清单拿它和索引一比，多出来的标「未登记」。
     安全边界同其它 /api/canvas/*：Origin → 令牌 → GET。线上模式数据目录覆盖层里的页面也算（和保存的落点一致）。 */
  function handlePageList(req, res) {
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
      if (req.method !== "GET") {
        sendJson(res, 405, { ok: false, 错误: "GET Only：/api/canvas/pages" });
        req.resume();
        return;
      }
      const 根们 = ONLINE && DATA_DIR && DATA_DIR !== ROOT ? [DATA_DIR, ROOT] : [ROOT];
      const 页面 = [], 见过 = new Set();
      for (const 根 of 根们) {
        for (const 目录 of ["原型", "标注"]) {
          let 项 = [];
          try { 项 = fs.readdirSync(path.join(根, 目录), { withFileTypes: true }); } catch (err) { 项 = []; }
          for (const it of 项) {
            if (!it.isFile() || it.name.startsWith("_") || it.name.startsWith(".") || !/\.(html|page\.js)$/i.test(it.name)) continue;
            const rel = 目录 + "/" + it.name;
            if (见过.has(rel)) continue;                                  /* 覆盖层里有的优先，项目原件里同名的不再列 */
            见过.add(rel);
            页面.push({ 文件: rel, 名称: 页面名称(path.join(根, 目录, it.name), rel) });
          }
        }
      }
      页面.sort((a, b) => (a.文件 < b.文件 ? -1 : a.文件 > b.文件 ? 1 : 0));
      sendJson(res, 200, { ok: true, 页面 });
    } catch (err) {
      sendJson(res, 500, { ok: false, 错误: String(err && err.message || err) });
    }
  }
  /* 页面名称：data-page-name → <title> → 文件名（和同步脚本同一个口径）；.page.js 读 名称: '…'。只读文件开头 64 KB，注释里的不算 */
  function 页面名称(abs, rel) {
    const base = rel.replace(/^.*\//, "").replace(/\.(html|page\.js)$/i, "");
    let text = "";
    try {
      const fd = fs.openSync(abs, "r");
      try {
        const buf = Buffer.alloc(64 * 1024);
        text = buf.toString("utf8", 0, fs.readSync(fd, buf, 0, buf.length, 0));
      } finally { fs.closeSync(fd); }
    } catch (err) { return base; }
    if (/\.page\.js$/i.test(rel)) {
      const m = text.replace(/\/\*[\s\S]*?\*\//g, "").match(/名称:\s*'([^']*)'/);
      return m && m[1] ? m[1] : base;
    }
    const 无注释 = text.replace(/<!--[\s\S]*?-->/g, "");
    const html = 无注释.match(/<html\b[^>]*>/i);
    const 名 = html ? (html[0].match(/data-page-name\s*=\s*(?:"([^"]*)"|'([^']*)')/i) || []) : [];
    if (名[1] || 名[2]) return 名[1] || 名[2];
    const t = 无注释.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    return t && t[1].replace(/\s+/g, " ").trim() || base;
  }

  /* 2.3：拼页面的即时预览不落盘——保存前的页面文本暂存在服务内存里，预览 iframe 按页面自己的地址取：
     ../原型/x.html?__预览=<编号>。相对路径、?scene= 这些都和真页面一样。只留最近 12 份，服务停了就没了。 */
  const 预览暂存 = new Map();
  let 预览序号 = 0;
  function 存预览(文件, 内容) {
    预览序号 += 1;
    预览暂存.set(String(预览序号), { 文件: String(文件).toLowerCase(), 内容 });
    while (预览暂存.size > 12) 预览暂存.delete(预览暂存.keys().next().value);
    return String(预览序号);
  }
  function 取预览(url, relLower) {
    let u = String(url || "");
    try { u = decodeURIComponent(u); } catch (err) { /* 编码坏的地址当没带参数 */ }
    const m = u.match(/[?&]__预览=([0-9]+)/);
    if (!m) return null;
    const hit = 预览暂存.get(m[1]);
    return hit && hit.文件 === relLower ? hit.内容 : null;
  }
  /* 2.3：POST /api/canvas/preview —— 拼页面把没保存的页面文本暂存起来（见 预览暂存）。
     { 文件: "原型/<名>.html", 内容 } → { ok, 编号 }。约定同其它写接口：Origin → 令牌 → POST → ≤ 2 MB。 */
  function handlePagePreview(req, res) {
    if (!originAllowed(req, port, ONLINE)) { sendJson(res, 403, { ok: false, 错误: "Forbidden：Origin 不符" }); req.resume(); return; }
    if (!safeEqualBuffers(req.headers["x-canvas-token"] || "", token)) { sendJson(res, 403, { ok: false, 错误: "Forbidden：令牌不对" }); req.resume(); return; }
    if (req.method !== "POST") { sendJson(res, 405, { ok: false, 错误: "POST Only：/api/canvas/preview" }); req.resume(); return; }
    readBodyLimited(req, 2 * 1024 * 1024).then((body) => {
      let json;
      try { json = JSON.parse(body.toString("utf8") || "{}"); }
      catch (err) { sendJson(res, 400, { ok: false, 错误: "Bad JSON" }); return; }
      if (!json || typeof json.文件 !== "string" || !/^原型\/[^\/\\]+\.html$/.test(json.文件) || typeof json.内容 !== "string") {
        sendJson(res, 400, { ok: false, 错误: "字段 文件（原型/<名>.html）与 内容 必须是字符串" });
        return;
      }
      sendJson(res, 200, { ok: true, 编号: 存预览(json.文件, json.内容) });
    }).catch((err) => {
      sendJson(res, err && err.超限 ? 413 : 400, { ok: false, 错误: err && err.超限 ? "页面超过 2 MB" : "请求体读取失败：" + (err && err.message ? err.message : err) });
    });
  }

  /* ---------- 2.3：POST /api/canvas/save-shell-menu —— 拼页面写外壳菜单（原型/组件/公共/菜单.js） ----------
     x-shell 的菜单默认所有页面共用，配置在 菜单.js 的 window.外壳 里；拼页面右侧的菜单卡改完存这里。
     只替换 window.外壳 里的 menu 数组和 title 字符串两个字面量（模板风格：一行一项、双引号、尾逗号），
     注释、缩进、其余字节原样不动；项目里没有 菜单.js 时按模板的写法新建一份（同样的说明注释）。
     安全边界同其它 /api/canvas/*：Origin → 令牌 → POST → ≤ 512 KB；落点固定这一个文件（线上模式写数据目录覆盖层），
     原文 和磁盘对不上 409（别处改过，不覆盖）；写完后把这次改动记进 页面改动.js（文件是 菜单.js：核对按页面元素做，
     这类记录只做记录，lint-2 的用户改动核对会跳过非页面文件）。 */

  /* 没有菜单.js 的项目第一次保存时按模板的写法新建（说明注释和模板的 菜单.js 一致） */
  const 菜单模板头 = [
    "/* ============================================================",
    "   外壳菜单：套件外壳（资源/套件/ 的 x-shell）读这里，所有页面共用一份。",
    "   换菜单、改名字、改跳转只改这个文件，不用动组件代码。",
    "   每一项：icon 图标名（原型/图标/ 下的 svg 文件名）、title 菜单名、",
    "          go 目标页名（页面文件名去掉扩展名，如 原型/首页.html → go: \"首页\"；页面要在 页面清单.js 里）。",
    "   ============================================================ */",
  ].join("\n") + "\n";

  /* 定位 window.外壳 = { … } 里的 menu 数组和 title 字符串：只做文本定位、不执行文件。
     跳过字符串（单双引号 + 转义、模板串）和两种注释，按 {} [] () 配对找字面量边界。
     返回 { ok, 对象起点, menu起点, menu终点, title起点, title终点, 行 }：区间都是 [起, 终)，menu终点在 "]" 之后，
     title起点/终点是含引号的整个字符串字面量；找不到 / 没闭合返回 { ok: false, 错误 }。 */
  function 跳过注释空白(s, i) {
    for (;;) {
      while (i < s.length && /\s/.test(s[i])) i += 1;
      if (s[i] === "/" && s[i + 1] === "/") { const e = s.indexOf("\n", i); i = e === -1 ? s.length : e; continue; }
      if (s[i] === "/" && s[i + 1] === "*") { const e = s.indexOf("*/", i + 2); i = e === -1 ? s.length : e + 2; continue; }
      return i;
    }
  }
  /* i 在引号上：返回闭引号之后的位置（转义的引号不算闭）；没有闭合就停在换行 / 结尾，让上层当错误处理 */
  function 跳字符串(s, i) {
    const q = s[i];
    i += 1;
    while (i < s.length) {
      if (s[i] === "\\") { i += 2; continue; }
      if (s[i] === q) return i + 1;
      if (s[i] === "\n" && q !== "`") return i;
      i += 1;
    }
    return i;
  }
  /* i 在 { [ ( 上：返回配对的闭符号之后的位置；字符串、注释照跳；找不到闭合返回 -1 */
  function 跳配对(s, i) {
    const 开 = s[i], 闭 = 开 === "{" ? "}" : 开 === "[" ? "]" : ")";
    let 深 = 0;
    while (i < s.length) {
      const c = s[i];
      if (c === '"' || c === "'" || c === "`") { i = 跳字符串(s, i); continue; }
      if (c === "/" && (s[i + 1] === "/" || s[i + 1] === "*")) {
        const e = s[i + 1] === "/" ? s.indexOf("\n", i) : s.indexOf("*/", i + 2);
        i = e === -1 ? s.length : (s[i + 1] === "/" ? e : e + 2);
        continue;
      }
      if (c === 开) { 深 += 1; i += 1; continue; }
      if (c === 闭) { 深 -= 1; i += 1; if (深 === 0) return i; continue; }
      i += 1;
    }
    return -1;
  }
  function 定位外壳(text) {
    const s = String(text), 头 = "window.外壳";
    let at = s.indexOf(头), eq = -1;
    while (at !== -1) {
      let k = at + 头.length;
      while (k < s.length && /\s/.test(s[k])) k += 1;
      if (s[k] === "=" && s[k + 1] !== "=") { eq = k + 1; break; }
      at = s.indexOf(头, at + 1);
    }
    if (eq === -1) return { ok: false, 错误: "文件里找不到 window.外壳 = { … }" };
    let i = 跳过注释空白(s, eq);
    if (s[i] !== "{") return { ok: false, 错误: "window.外壳 后面不是对象字面量 { … }" };
    const 对象起点 = i, 行 = s.slice(0, at).split("\n").length;
    i += 1;
    let 深度 = 1, menu起点 = -1, menu终点 = -1, title起点 = -1, title终点 = -1;
    while (i < s.length) {
      const c = s[i];
      /* 深度 1 处的键（标识符或带引号），读键名、跳过冒号，记下 menu / title 的字面量区间，再把值整个跳过 */
      if (深度 === 1 && (/[A-Za-z_$\u4e00-\u9fa5]/.test(c) || c === '"' || c === "'")) {
        let key = "";
        if (c === '"' || c === "'") {
          const e = 跳字符串(s, i);
          key = s.slice(i + 1, e - 1);
          const p = 跳过注释空白(s, e);
          if (s[p] !== ":") { i = e; continue; }          /* 不是键值对：当普通字符串跳过 */
          i = p;
        } else {
          const m = s.slice(i).match(/^[\w$\u4e00-\u9fa5]+/);
          if (!m) { i += 1; continue; }
          key = m[0];
          const p = 跳过注释空白(s, i + key.length);
          if (s[p] !== ":") { i = p; continue; }
          i = p;
        }
        const v = 跳过注释空白(s, i + 1);
        if (key === "menu" && s[v] === "[") { menu起点 = v; menu终点 = 跳配对(s, v); }
        else if (key === "title" && (s[v] === '"' || s[v] === "'" || s[v] === "`")) { title起点 = v; title终点 = 跳字符串(s, v); }
        if (s[v] === "{" || s[v] === "[") i = 跳配对(s, v);
        else if (s[v] === '"' || s[v] === "'" || s[v] === "`") i = 跳字符串(s, v);
        else { i = v; while (i < s.length && s[i] !== "," && s[i] !== "}") i += 1; }
        continue;
      }
      if (c === '"' || c === "'" || c === "`") { i = 跳字符串(s, i); continue; }
      if (c === "/" && (s[i + 1] === "/" || s[i + 1] === "*")) { i = 跳过注释空白(s, i); continue; }
      if (c === "{" || c === "[" || c === "(") { 深度 += 1; i += 1; continue; }
      if (c === "}" || c === "]" || c === ")") {
        深度 -= 1;
        if (深度 === 0) break;
        i += 1;
        continue;
      }
      i += 1;
    }
    if (深度 !== 0) return { ok: false, 错误: "window.外壳 的对象字面量没有闭合" };
    return { ok: true, 对象起点, menu起点, menu终点, title起点, title终点, 行 };
  }
  /* 校验并规整一项菜单：icon / title / go 是空的就不写这个键，其余键原样带着（类型只收 文字 / 数字 / 开关）。
   键名不合法或值超长就抛错（调用方回 400） */
  function 外壳菜单整项(m) {
    if (!m || typeof m !== "object" || Array.isArray(m)) throw new Error("菜单的每一项都要是对象 { icon, title, go }");
    const out = {};
    for (const k of ["icon", "title", "go"]) {
      const v = m[k];
      if (v !== undefined && v !== null && String(v) !== "") out[k] = String(v);
    }
    Object.keys(m).forEach((k) => {
      if (k in out || k === "icon" || k === "title" || k === "go") return;
      if (!/^[A-Za-z_$\u4e00-\u9fa5][\w$\u4e00-\u9fa5]*$/.test(k)) throw new Error("菜单项的键名「" + k + "」写法不合法");
      out[k] = m[k];
    });
    Object.keys(out).forEach((k) => {
      const v = out[k];
      if (typeof v === "string" && (v.length > 120 || /[\u0000-\u001f]/.test(v))) throw new Error("菜单项的 " + k + " 值太长或带控制字符");
      if (["string", "number", "boolean"].indexOf(typeof v) === -1 && v !== null) throw new Error("菜单项的 " + k + " 只能是文字、数字或开关值");
    });
    return out;
  }
  /* 一项 → 文件里的写法：{ icon: "home", title: "首页", go: "…", 其余键原样 } */
  function 外壳菜单项文本(m) {
    return "{ " + Object.keys(m).map((k) => (/^[A-Za-z_$\u4e00-\u9fa5][\w$\u4e00-\u9fa5]*$/.test(k) ? k : JSON.stringify(k)) + ": " + JSON.stringify(m[k])).join(", ") + " }";
  }
  /* 数组 → 文件里的写法（模板风格：一行一项、尾逗号）。缩进 是 menu: 那一行的缩进，项再深两格 */
  function 外壳菜单数组文本(menu, 缩进) {
    const 项缩进 = 缩进 + "  ";
    const 行们 = menu.map((m) => 项缩进 + 外壳菜单项文本(m) + ",");
    return "[" + (行们.length ? "\n" + 行们.join("\n") + "\n" + 缩进 : "") + "]";
  }
  /* menu 或 title 缺失时往 window.外壳 的 { 后插一个键。对象是单行紧凑写法就不插（没法不碰别的字节），让用户先换行 */
  function 插入键(文本, at, 名, 字面量) {
    const 后 = 文本.slice(at.对象起点 + 1, at.对象起点 + 2);
    if (后 !== "" && !/\s/.test(后)) return { ok: false, 错误: "window.外壳 是单行紧凑写法（{ title: …, menu: … }），先在编辑器里给它换成一行一个参数，再在拼页面里改" };
    return { ok: true, 位置: at.对象起点 + 1, 文本: " " + 名 + ": " + 字面量 + "," };
  }
  /* 把 menu 数组 / title 写进 菜单.js 文本：只换这两个字面量，其余字节原样。返回 { ok, 文本, 项 } */
  function 写外壳菜单(原文, title, menu) {
    let items;
    try { items = menu.map(外壳菜单整项); } catch (err) { return { ok: false, 错误: err.message }; }
    const at = 定位外壳(原文);
    if (!at.ok) return at;
    let 文本 = 原文;
    if (at.menu起点 !== -1) {
      if (at.menu终点 === -1) return { ok: false, 错误: "menu 的数组字面量没有闭合" };
      const 行首 = 原文.lastIndexOf("\n", at.menu起点 - 1) + 1;
      const 缩进 = (原文.slice(行首, at.menu起点).match(/^\s*/) || [""])[0];
      文本 = 文本.slice(0, at.menu起点) + 外壳菜单数组文本(items, 缩进) + 文本.slice(at.menu终点);
    } else {
      const 插 = 插入键(文本, at, "menu", 外壳菜单数组文本(items, "  "));
      if (!插.ok) return 插;
      文本 = 文本.slice(0, 插.位置) + 插.文本 + 文本.slice(插.位置);
    }
    const at2 = 定位外壳(文本);   /* 插过 menu 后位置变了：重定位一遍再换 title */
    if (!at2.ok) return at2;
    const 新标题 = JSON.stringify(String(title));
    if (at2.title起点 !== -1) 文本 = 文本.slice(0, at2.title起点) + 新标题 + 文本.slice(at2.title终点);
    else {
      const 插 = 插入键(文本, at2, "title", 新标题);
      if (!插.ok) return 插;
      文本 = 文本.slice(0, 插.位置) + 插.文本 + 文本.slice(插.位置);
    }
    return { ok: true, 文本, 项: items };
  }
  /* 外壳菜单的改动日志：条目和页面保存是同一种（文件是 菜单.js，标识 window.外壳）。
     同一字段再改只更新新值、次数加一；改回原值就把这条去掉。返回给拼页面看的一句话 */
  function 记外壳改动(rel, 行, 条目们) {
    const 日志文件 = ONLINE ? path.join(DATA_DIR, "页面改动.js") : path.join(ROOT, "页面改动.js");
    const 底稿 = ONLINE && !fs.existsSync(日志文件) ? path.join(ROOT, "页面改动.js") : 日志文件;
    const 日志 = (fs.existsSync(底稿) && pagePatch.读日志(fs.readFileSync(底稿, "utf8"))) || { 改动: [] };
    const 条 = 日志.改动;
    const now = new Date();
    const p2 = (x) => String(x).padStart(2, "0");
    const 时间 = now.getFullYear() + "-" + p2(now.getMonth() + 1) + "-" + p2(now.getDate()) + " " + p2(now.getHours()) + ":" + p2(now.getMinutes());
    let 下一个编号 = 条.reduce((mx, e) => Math.max(mx, Number(e.编号) || 0), 0) + 1;
    let 记 = 0;
    条目们.forEach((d) => {
      const 旧 = 条.find((e) => e.文件 === rel && e.字段 === d.字段 && e.标识 === "window.外壳");
      const 新值 = String(d.新值 === undefined || d.新值 === null ? "" : d.新值);
      /* 改回这条日志里记的原值：条目去掉（和页面保存的 记改动 一个口径）；同一字段再改只更新新值、次数加一 */
      if (旧 && String(旧.原值 === undefined || 旧.原值 === null ? "" : 旧.原值).trim() === 新值.trim()) { 条.splice(条.indexOf(旧), 1); 记 += 1; return; }
      if (旧) { 旧.新值 = 新值; 旧.时间 = 时间; 旧.次数 = (Number(旧.次数) || 1) + 1; 旧.状态 = "生效"; 记 += 1; return; }
      /* 没有旧条目：这次真的变了（原值 ≠ 新值）才记 */
      if (String(d.原值 === undefined || d.原值 === null ? "" : d.原值).trim() === 新值.trim()) return;
      条.push({ 编号: 下一个编号, 文件: rel, 标识: "window.外壳", 标签: "x-shell", 行, 字段: d.字段, 原值: d.原值, 新值, 时间, 次数: 1, 状态: "生效" });
      下一个编号 += 1;
      记 += 1;
    });
    if (记) notesLib.writeAtomic(日志文件, pagePatch.日志文本(日志), "utf8");
    return 记 ? "记了 " + 记 + " 条改动" : "";
  }
  /* 按 JS对象.读取 把 window.外壳 读回来对一遍（title / menu 都要和这次保存的一致），读不回或不一致都不落盘 */
  function 外壳读回一致(文本, title, items) {
    if (!jsObject || typeof jsObject.读取 !== "function") return true;   /* 缺 JS对象.js：少一道核对，写入照旧 */
    const got = jsObject.读取(文本, "外壳");
    if (!got.ok || !got.值 || typeof got.值 !== "object") return false;
    const 值 = got.值;
    const 一致 = (a, b) => JSON.stringify(a === undefined || a === null ? "" : a) === JSON.stringify(b === undefined || b === null ? "" : b);
    return 一致(值.title, String(title)) && 一致(Array.isArray(值.menu) ? 值.menu : [], items);
  }
  async function handleShellMenuSave(req, res) {
    try {
      if (!originAllowed(req, port, ONLINE)) { sendJson(res, 403, { ok: false, 错误: "Forbidden：Origin 不符" }); req.resume(); return; }
      if (!safeEqualBuffers(req.headers["x-canvas-token"] || "", token)) { sendJson(res, 403, { ok: false, 错误: "Forbidden：令牌不对" }); req.resume(); return; }
      if (req.method !== "POST") { sendJson(res, 405, { ok: false, 错误: "POST Only：/api/canvas/save-shell-menu" }); req.resume(); return; }
      if (!notesLib || typeof notesLib.writeAtomic !== "function") { sendJson(res, 500, { ok: false, 错误: "服务缺少 资源/笔记库.js（writeAtomic），菜单接口不可用" }); req.resume(); return; }
      let body;
      try { body = await readBodyLimited(req, 512 * 1024); }
      catch (err) {
        sendJson(res, err && err.超限 ? 413 : 400, { ok: false, 错误: err && err.超限 ? "请求体超过 512 KB" : "请求体读取失败：" + (err && err.message ? err.message : err) });
        return;
      }
      let json;
      try { json = JSON.parse(body.toString("utf8") || "{}"); }
      catch (err) { sendJson(res, 400, { ok: false, 错误: "Bad JSON" }); return; }
      if (!json || typeof json !== "object" || Array.isArray(json)) { sendJson(res, 400, { ok: false, 错误: "请求体必须是 JSON 对象" }); return; }
      if (typeof json.原文 !== "string" || typeof json.title !== "string" || !Array.isArray(json.菜单)) {
        sendJson(res, 400, { ok: false, 错误: "要带 原文（打开时的菜单.js 文本，新建时是空串）、title（系统名）和 菜单（数组）" });
        return;
      }
      if (json.菜单.length > 200) { sendJson(res, 400, { ok: false, 错误: "菜单最多 200 项" }); return; }
      if (json.title.length > 80) { sendJson(res, 400, { ok: false, 错误: "系统名最长 80 个字" }); return; }
      const relMenu = "原型/组件/公共/菜单.js";
      const 项目文件 = path.join(ROOT, "原型", "组件", "公共", "菜单.js");
      const 文件 = ONLINE ? path.join(DATA_DIR, "原型", "组件", "公共", "菜单.js") : 项目文件;
      /* 线上模式读的底稿：覆盖层里没有就用项目原件；本地读写都是项目里的这一个文件 */
      const 盘上 = ONLINE && !fs.existsSync(文件) ? 项目文件 : 文件;
      const 新建 = !fs.existsSync(盘上) || json.新建 === true;
      if (新建 && fs.existsSync(盘上)) { sendJson(res, 409, { ok: false, 错误: "菜单.js 已经存在；新建不会覆盖它" }); return; }
      if ([文件, 盘上].some((p) => fs.existsSync(p) && fs.lstatSync(p).isSymbolicLink())) {
        sendJson(res, 400, { ok: false, 错误: "目标是符号链接，拒绝写入" });
        return;
      }
      let 旧文本 = "", 新文本, items, 旧值 = { title: "", menu: [] }, 行 = 0;
      if (新建) {
        try { items = json.菜单.map(外壳菜单整项); } catch (err) { sendJson(res, 400, { ok: false, 错误: err.message }); return; }
        新文本 = 菜单模板头 + "window.外壳 = {\n  title: " + JSON.stringify(String(json.title)) + ",\n  menu: " + 外壳菜单数组文本(items, "  ") + ",\n};\n";
      } else {
        旧文本 = fs.readFileSync(盘上, "utf8");
        if (旧文本 !== json.原文) {
          sendJson(res, 409, { ok: false, 错误: "菜单.js 在别处改过了（编辑器、agent 或同步），和拼页面打开时不一样。重新载入菜单再改" });
          return;
        }
        const at旧 = 定位外壳(旧文本);
        行 = at旧.ok ? at旧.行 : 0;
        if (jsObject && typeof jsObject.读取 === "function") {
          const g = jsObject.读取(旧文本, "外壳");
          if (g.ok && g.值 && typeof g.值 === "object") 旧值 = { title: String(g.值.title === undefined || g.值.title === null ? "" : g.值.title), menu: Array.isArray(g.值.menu) ? g.值.menu : [] };
        }
        const out = 写外壳菜单(旧文本, json.title, json.菜单);
        if (!out.ok) { sendJson(res, 400, { ok: false, 错误: "菜单写不进 菜单.js：" + out.错误 }); return; }
        新文本 = out.文本;
        items = out.项;
      }
      if (!外壳读回一致(新文本, json.title, items)) {
        sendJson(res, 400, { ok: false, 错误: "改完的 菜单.js 按数据读不回来（会破坏 window.外壳），没有保存" });
        return;
      }
      try { notesLib.writeAtomic(文件, 新文本, "utf8"); }
      catch (err) { sendJson(res, 500, { ok: false, 错误: "写入失败：" + err.message }); return; }
      let 日志状态 = "";
      try {
        const 条目们 = [];
        if (JSON.stringify(旧值.menu) !== JSON.stringify(items)) 条目们.push({ 字段: "菜单", 原值: JSON.stringify(旧值.menu), 新值: JSON.stringify(items) });
        if (旧值.title.trim() !== String(json.title).trim()) 条目们.push({ 字段: "外壳标题", 原值: 旧值.title, 新值: String(json.title) });
        日志状态 = 记外壳改动(relMenu, 行, 条目们);
      } catch (err) { 日志状态 = "改动日志没写上：" + (err && err.message ? err.message : err); }
      sendJson(res, 200, { ok: true, 文件: relMenu, 新建, 文本: 新文本, 日志: 日志状态 });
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
        sendJson(res, 500, { ok: false, 错误: "服务缺少 资源/笔记库.js（引擎升级不完整），笔记接口不可用；请在技能目录里跑 node scripts/prototype-cli.js upgrade <项目根>" });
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
