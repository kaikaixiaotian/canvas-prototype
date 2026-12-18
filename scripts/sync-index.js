/* 同步索引（2.0 入口；2.3 起在一个进程里跑完，不再起子进程）：先做 1.x 的同步（页面索引 / 笔记清单 / 启动器 /
   图标登记表 / 组件清单），再补充双轨产物（.page.js 的尺寸与指纹补进 页面索引.js、组件机读登记表 原型/组件/公共/登记表.js）。
   实现都在 lib/sync-core.js（syncIndex）；这里只管读命令行、打印、退出。
   用法：node scripts/sync-index.js <项目根>
   不执行项目里的任何文件：页面索引.js 用模板里的对象字面量解析器读成数据（资源/JS对象.js），以前是放进 vm 里跑一遍。
   2.2 及以前这个入口是起子进程跑 scripts/legacy/sync-index.js 再补双轨产物；legacy 目录 2.3.0 删除，主体搬进了 lib。 */
"use strict";
const path = require("path");
const { syncIndex } = require("./lib/sync-core.js");

function main() {
  const root = path.resolve(process.argv[2] || ".");
  const r = syncIndex(root, {});
  if (r.stderr) console.error(r.行.join("\n"));
  else console.log(r.行.join("\n"));
  if (r.code !== 0) process.exit(r.code);
}
try { main(); } catch (err) {
  console.error(err && err.message ? err.message : err);
  process.exit(1);
}
