/* 原子写（2.0 P3 写路径安全）：先写同目录临时文件再改名，读者永远看不到写了一半的文件。
   Windows 上目标被占用（EPERM / EBUSY）每 40ms 重试一次、最多 3 秒（与 笔记库.writeAtomic 同策略）。 */
"use strict";
const fs = require("fs");
const path = require("path");

function sleepSync(ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) { /* 同步退避（写文件是短操作，与 笔记库 一致） */
    const sab = new SharedArrayBuffer(4);
    const ia = new Int32Array(sab);
    Atomics.wait(ia, 0, 0, Math.min(ms, end - Date.now()));
  }
}

/* 原子写文本。返回 { ok: true } 或 { ok: false, error }；失败时原文件不动、临时文件清掉 */
function writeAtomic(file, text) {
  const dir = path.dirname(file);
  const tmp = path.join(dir, "." + path.basename(file) + "." + process.pid + "." + Date.now() + ".tmp");
  try {
    fs.writeFileSync(tmp, text, "utf8");
    let lastErr = null;
    const t0 = Date.now();
    for (;;) {
      try {
        fs.renameSync(tmp, file);
        return { ok: true };
      } catch (err) {
        lastErr = err;
        if ((err.code === "EPERM" || err.code === "EBUSY") && Date.now() - t0 < 3000) {
          sleepSync(40);
          continue;
        }
        break;
      }
    }
    try { fs.rmSync(tmp, { force: true }); } catch (e) { /* 清理失败不影响结果 */ }
    return { ok: false, error: lastErr && lastErr.message || "改名失败" };
  } catch (err) {
    try { fs.rmSync(tmp, { force: true }); } catch (e) { /* 同上 */ }
    return { ok: false, error: err.message };
  }
}

module.exports = { writeAtomic };