/* 本地静态服务：浏览器工具打不开 file://，用它把原型项目临时变成 http 地址（只读、只监听本机）。
   用法：node serve.js <项目根目录> [端口，默认 8642]
   例：  node serve.js "D:/项目/我的原型" 8642
   然后用浏览器打开 http://127.0.0.1:8642/index.html ；看完 Ctrl+C（或结束后台任务）停掉。
   人自己看效果不需要它——直接双击项目里的 index.html 即可。
   被别的脚本引用时（require）：导出 createStaticServer(项目根目录)，返回一个还没监听端口的服务，由调用方决定怎么用。 */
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
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

/* 建一个只读静态服务。root 是项目根目录（绝对路径）；只允许读到项目目录里面的文件 */
function createStaticServer(root) {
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

module.exports = { createStaticServer };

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
