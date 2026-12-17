/* 布局产物的新旧判断（2.2）：不开浏览器就能知道 构建/布局.js 还能不能用。
   build-layout.js 构建时把两个哈希写进产物头部的注释：
     输入 = 页面清单.js + 页面索引.js 的字节哈希（索引里带每页的内容指纹，页面改了它会变）
     引擎 = 项目里画布自己的排版 / 连线 / 渲染文件的字节哈希（upgrade 换了引擎它会变）
   两个都对得上就是新的，verify 可以跳过「构建布局」。
   和画布运行时的指纹不是一回事：那个（清单 + 索引对象的 cyrb53，写在产物头部）决定画布打开时用产物还是在浏览器里重算；
   这个只决定要不要重新构建。 */
"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const BUILT = "构建/布局.js";
const INPUT_FILES = ["页面清单.js", "页面索引.js"];

/* 相对路径 → 绝对路径，并保证没跑出项目根（项目根先规范化，正反斜杠都认） */
function inside(root, rel) {
  const base = path.resolve(root);
  const abs = path.resolve(base, rel);
  if (abs !== base && !abs.startsWith(base + path.sep)) throw new Error("路径跑出项目根之外：" + rel);
  return abs;
}

/* 参与排版 / 连线 / 渲染的引擎文件：index.html 加 资源/ 下画布前缀的脚本、样式和唯一的渲染器（构建渲染.js） */
function engineFiles(root) {
  const out = ["index.html"];
  let names = [];
  try { names = fs.readdirSync(inside(root, "资源")); } catch (err) { names = []; }
  names.filter((n) => /^画布.*\.(js|css)$/.test(n) || n === "构建渲染.js").sort().forEach((n) => out.push("资源/" + n));
  return out;
}

/* 几个文件的字节哈希；缺的文件记作「缺」，从无到有也会让哈希变 */
function hashFiles(root, rels) {
  const h = crypto.createHash("sha256");
  for (const rel of rels) {
    h.update(rel + "\0");
    const file = inside(root, rel);
    if (fs.existsSync(file)) h.update(fs.readFileSync(file));
    else h.update("(缺)");
    h.update("\0");
  }
  return h.digest("hex").slice(0, 16);
}

const inputsHash = (root) => hashFiles(path.resolve(root), INPUT_FILES);
const engineHash = (root) => hashFiles(path.resolve(root), engineFiles(path.resolve(root)));

/* 产物头部记的两个哈希；没有产物或是旧版产物（头部没有）返回 null */
function builtState(root) {
  const file = inside(path.resolve(root), BUILT);
  if (!fs.existsSync(file)) return null;
  const head = fs.readFileSync(file, "utf8").slice(0, 600);
  const m = head.match(/输入 ([0-9a-f]{8,64})；引擎 ([0-9a-f]{8,64})/);
  return m ? { 输入: m[1], 引擎: m[2] } : null;
}

/* 产物还能不能用。返回 { fresh, 原因, 输入, 引擎 } */
function isFresh(root) {
  root = path.resolve(root);
  const 输入 = inputsHash(root), 引擎 = engineHash(root);
  const built = builtState(root);
  if (!built) return { fresh: false, 原因: "没有可用的 构建/布局.js", 输入, 引擎 };
  if (built.输入 !== 输入) return { fresh: false, 原因: "清单或页面索引变了", 输入, 引擎 };
  if (built.引擎 !== 引擎) return { fresh: false, 原因: "引擎文件变了", 输入, 引擎 };
  return { fresh: true, 原因: "", 输入, 引擎 };
}

module.exports = { inputsHash, engineHash, builtState, isFresh, engineFiles, BUILT };
