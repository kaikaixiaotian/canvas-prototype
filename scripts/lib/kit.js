/* 套件元数据（2.3）：读 资源/套件/套件.json 和每个组件的 <标签名>.json。
   体检、转换器、套件目录生成三处共用，元数据只写一份。
   先读项目里的 资源/套件/；项目里没有（还没升级的存量项目）时退回技能模板里的那一份。
   用法：const kit = require("./kit.js").loadKit(项目根)
   返回 { 目录, 索引, 组件: { 标签: 元数据 }, 标签集: Set, 通用属性: Set, 无障碍: […] } */
"use strict";
const fs = require("fs");
const path = require("path");

const TEMPLATE = path.resolve(__dirname, "../../assets/template");
/* 组件标签名只能是小写字母、数字、连字符，以 x- 开头 */
const RE_TAG = /^x-[a-z0-9]+(?:-[a-z0-9]+)*$/;

/* 目标必须落在 base 目录里面（本身就是 base，或在它下面一层以上） */
function under(base, target) {
  const root = path.resolve(base);
  const abs = path.resolve(target);
  if (abs !== root && !abs.startsWith(root + path.sep)) throw new Error("路径越出目录：" + target);
  return abs;
}

function 读目录(dir) {
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return null;
  /* 只读目录里实际存在的文件：先列出文件名，再按名字取路径，不从数据里拼路径 */
  const files = new Map();
  for (const name of fs.readdirSync(dir)) if (/\.json$/i.test(name)) files.set(name, under(dir, path.join(dir, name)));
  if (!files.has("套件.json")) return null;
  let idx;
  try { idx = JSON.parse(fs.readFileSync(files.get("套件.json"), "utf8")); } catch (err) { throw new Error("套件索引解析失败：" + dir + "：" + err.message); }
  const 组件 = {};
  for (const tag of idx.组件 || []) {
    if (typeof tag !== "string" || !RE_TAG.test(tag)) throw new Error("套件索引里的标签名不合法：" + tag);
    const f = files.get(tag + ".json");
    if (!f) throw new Error("套件组件元数据缺失：" + path.join(dir, tag + ".json"));
    try { 组件[tag] = JSON.parse(fs.readFileSync(f, "utf8")); } catch (err) { throw new Error("套件组件元数据读不了：" + f + "：" + err.message); }
  }
  return {
    目录: dir,
    索引: idx,
    组件,
    标签集: new Set(Object.keys(组件)),
    通用属性: new Set(Object.keys(idx.通用属性 || {})),
    无障碍: idx.无障碍属性 || [],
  };
}

function loadKit(root) {
  if (root) {
    const own = 读目录(path.join(root, "资源", "套件"));
    if (own) return own;
  }
  return 读目录(path.join(TEMPLATE, "资源", "套件"));
}

module.exports = { loadKit, TEMPLATE, RE_TAG };
