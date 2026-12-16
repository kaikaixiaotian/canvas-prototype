/* 本地静态服务：浏览器工具打不开 file://，用它把原型项目临时变成 http 地址（只读、只监听本机）。
   用法：node serve.js <项目根目录> [端口，默认 8642]
   例：  node serve.js "D:/项目/我的原型" 8642
   然后用浏览器打开 http://127.0.0.1:8642/index.html ；看完 Ctrl+C（或结束后台任务）停掉。
   人自己看效果不需要它——直接双击项目里的 index.html 即可。
   被别的脚本引用时（require）：导出 createStaticServer(项目根目录)，返回一个还没监听端口的服务，由调用方决定怎么用；
   另有 isBlockedPort(端口) 和 listenSafePort(server, 重试次数)，给截图、测试脚本挑一个 Chromium 不禁用的随机端口。
   （2.0 P0：自 1.x scripts/serve.js 原样复制，作为测试基建；渲染器重写时再评估。） */
"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

/* 建一个只读静态服务。root 是项目根目录（绝对路径，正反斜杠混用也行，进来先归一化）；只允许读到项目目录里面的文件 */
function createStaticServer(root) {
  root = path.resolve(root);
  const insideRoot = (file) => file === root || file.startsWith(root + path.sep);
  return http.createServer((req, res) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.statusCode = 405;
      res.end("Method Not Allowed");
      return;
    }
    let rel;
    try {
      rel = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
    } catch (err) {
      res.statusCode = 400;
      res.end("Bad Request");
      return;
    }
    if (rel === "/favicon.ico") {          /* 画布没有图标：直接回空，免得控制台里多一条 404 */
      res.statusCode = 204;
      res.end();
      return;
    }
    if (rel.endsWith("/")) rel += "index.html";
    const file = path.resolve(root, "." + rel);
    if (!insideRoot(file)) {
      res.statusCode = 403;
      res.end("Forbidden");
      return;
    }
    fs.readFile(file, (err, data) => {
      if (err) {
        res.statusCode = 404;
        res.end("Not Found: " + rel);
        return;
      }
      res.setHeader("Content-Type", TYPES[path.extname(file).toLowerCase()] || "application/octet-stream");
      res.setHeader("Cache-Control", "no-store");   /* 改完文件刷新就能看到，不被浏览器缓存坑 */
      res.end(req.method === "HEAD" ? undefined : data);
    });
  });
}

/* Chromium 拒绝访问的端口（页面报 net::ERR_UNSAFE_PORT）：
   server.listen(0) 让系统随机分配的端口偶尔会落进这份清单，页面直接打不开、整个脚本无意义地失败。
   清单照抄 Chromium 源码 net/base/port_util.cc 的 kRestrictedPorts（2026-12 对齐），Chromium 更新时跟着改。 */
const BLOCKED_PORTS = new Set([
  0, 1, 7, 9, 11, 13, 15, 17, 19, 20, 21, 22, 23, 25, 37, 42, 43, 53, 69, 77, 79, 87,
  95, 101, 102, 103, 104, 109, 110, 111, 113, 115, 117, 119, 123, 135, 137, 139, 143,
  161, 179, 389, 427, 465, 512, 513, 514, 515, 526, 530, 531, 532, 540, 548, 554, 556,
  563, 587, 601, 636, 989, 990, 993, 995, 1719, 1720, 1723, 2049, 3659, 4045, 5060,
  5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669, 6697, 10080,
]);

/* 这个端口是不是被 Chromium 禁了 */
function isBlockedPort(port) {
  return BLOCKED_PORTS.has(Number(port));
}

/* 监听 127.0.0.1 的随机端口（listen(0)），分到的端口落在 Chromium 禁用清单里就关掉重听，
   最多 attempts 次（默认 8 次；禁用端口只有约 80 个，连续撞上基本不可能）。返回端口号。 */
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

module.exports = { createStaticServer, isBlockedPort, listenSafePort };

/* 直接用命令行运行时：读参数、监听端口 */
if (require.main === module) {
  const ROOT = path.resolve(process.argv[2] || ".");
  const PORT = Number(process.argv[3]) || 8642;

  if (!fs.existsSync(ROOT) || !fs.statSync(ROOT).isDirectory()) {
    console.error("项目目录不存在：" + ROOT);
    process.exit(1);
  }

  const server = createStaticServer(ROOT);
  server.on("error", (err) => {
    if (err.code === "EADDRINUSE") console.error("端口 " + PORT + " 被占用，换一个端口再试，例如：" + (PORT + 1));
    else console.error("预览服务启动失败：" + err.message);
    process.exit(1);
  });
  server.listen(PORT, "127.0.0.1", () => {
    console.log("预览服务已启动：" + ROOT);
    console.log("画布：http://127.0.0.1:" + PORT + "/index.html   （看完 Ctrl+C 停掉）");
  });
}