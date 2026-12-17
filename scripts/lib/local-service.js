/* 起一个项目的本地服务（给要在真服务下验收的脚本用，如 test-notes-edit.js、test-notes-merge.js）：
   子进程跑项目里的 资源/本地服务.js --no-browser（参数数组，不经 shell），等到它打印出地址就 resolve。
   用完 kill() 掉。用法：
     const svc = await startService(项目根);
     … svc.url …
     svc.kill(); */
"use strict";
const path = require("path");
const { spawn } = require("child_process");

function startService(root) {
  return new Promise((resolve, reject) => {
    const proc = spawn(process.execPath, [path.join(root, "资源", "本地服务.js"), "--no-browser"], {
      cwd: root, stdio: ["ignore", "pipe", "pipe"],
    });
    let buf = "";
    const timer = setTimeout(() => { proc.kill(); reject(new Error("本地服务启动超时：" + buf)); }, 20000);
    proc.stdout.on("data", (d) => {
      buf += String(d);
      const m = buf.match(/http:\/\/127\.0\.0\.1:\d+/);
      if (m) { clearTimeout(timer); resolve({ proc: proc, url: m[0], kill: () => proc.kill() }); }
    });
    proc.stderr.on("data", (d) => { buf += String(d); });
    proc.on("exit", (code) => { clearTimeout(timer); reject(new Error("本地服务提前退出 " + code + "：" + buf)); });
  });
}

module.exports = { startService };
