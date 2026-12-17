/* 页面索引.js 的文本层读取（不执行文件内容）。
   syncIndex（lib/sync-core.js）在 1.x 同步跑之前读一次：1.x 同步认不出 2.0 包装层的文件格式，每次都会带着新时间重写一遍；
   包装层按旧生成时间重建全文一比，内容没变就把旧文本原样写回去，文件一个字节都不变。
   文件不变，构建布局才能判断产物还能用（lib/layout-state.js），画布打开时也才直接用产物摆。
   用法：const { readIndexText } = require("./lib/index-file.js");
         const old = readIndexText(root);   // → { 文件, 文本, 生成时间 }，没有这个文件返回 null */
"use strict";
const fs = require("fs");
const path = require("path");

const INDEX_FILE = "页面索引.js";

/* 相对路径 → 绝对路径，并保证没跑出项目根 */
function inside(base, rel) {
  const root = path.resolve(base);
  const abs = path.resolve(root, rel);
  if (abs !== root && !abs.startsWith(root + path.sep)) throw new Error("路径跑出目录之外：" + rel);
  return abs;
}

function readIndexText(root) {
  const file = inside(path.resolve(root), INDEX_FILE);
  if (!fs.existsSync(file)) return null;
  const text = fs.readFileSync(file, "utf8");
  const m = text.match(/生成时间:\s*"([^"]*)"/);
  return { 文件: file, 文本: text, 生成时间: m ? m[1] : "" };
}

module.exports = { readIndexText, INDEX_FILE };
