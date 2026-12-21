/* 构建器（2.3，预设 D7）：清单 + 页面索引 → 构建/布局.js。在 Node 里调 资源/画布-排版.js 的纯函数，不开浏览器。
   用法：node scripts/build-layout.js <项目根>
   产物是布局数据（版本 2）：卡片、虚线框、大标题、箭头画法、连线记录、交汇点、名称占位、障碍、尺寸表（laidOut / annotH）。
   画布打开时按它摆（资源/构建渲染.js）；产物没有、过期（指纹对不上）时，画布在浏览器里用同一份纯函数重算——
   两条来路逐字段一样，不再需要「只读渲染 vs 现算」的三对照。
   指纹（清单 + 索引对象的 cyrb53，和 构建渲染.js 同一算法）写在产物里，画布据此判断产物过没过期。
   产物头部注释另记两个哈希（2.2）：输入（清单 + 索引的字节）和引擎（项目里画布排版 / 连线 / 渲染文件的字节），
   verify 据此判断产物还能不能用，能用就不重新构建（见 lib/layout-state.js）。
   算法用的是模板里那一份（引擎随项目复制，upgrade 负责换新）：项目里的 画布-排版.js / 画布-连线.js 和模板的不是逐字节相同
   （旧版引擎、或被人改过）就报错（err.code = "engine-differ"），先跑 upgrade——不然 Node 算的和项目画布自己算的不是一套。
   整画布总览图是画布截图，要浏览器，不在这里出（verify 的「增量快照」一步、render 命令，见 lib/overview.js）。
   也可以当模块用（verify 和 render.js 直接调 build，同步函数，返回结果对象）。 */
"use strict";
const path = require("path");
const fs = require("fs");
const layoutState = require("./lib/layout-state.js");
const jsObject = require("./lib/js-object.js");
const 排版 = require("../assets/template/资源/画布-排版.js");

const TEMPLATE = path.resolve(__dirname, "..", "assets", "template", "资源");
/* 布局算法所在的两个文件（引擎里只有它们参与排版计算） */
const LAYOUT_FILES = ["画布-排版.js", "画布-连线.js"];

/* 相对路径 → 绝对路径，并保证没跑出 base（base 先规范化，正反斜杠都认） */
function inside(base, rel) {
  const root = path.resolve(base);
  const abs = path.resolve(root, rel);
  if (abs !== root && !abs.startsWith(root + path.sep)) throw new Error("路径跑出目录之外：" + rel);
  return abs;
}

/* 项目里的布局算法和模板的是不是逐字节相同；不同时返回那个文件名 */
function differEngine(root) {
  for (const name of LAYOUT_FILES) {
    const file = inside(root, "资源/" + name);
    if (!fs.existsSync(file) || fs.readFileSync(file, "utf8") !== fs.readFileSync(inside(TEMPLATE, name), "utf8")) return name;
  }
  return "";
}

/* 对象指纹：清单 + 页面索引（cyrb53，浏览器可重算；file:// 下也能用，不依赖文件读取）。
   和 资源/构建渲染.js 同一算法：渲染器按它重算当前对象，指纹不一致就不用产物（在浏览器里重算） */
function cyrb53(str, seed) {
  let h1 = 0xdeadbeef ^ (seed || 0), h2 = 0x41c6ce57 ^ (seed || 0);
  for (let i = 0, ch; i < str.length; i += 1) {
    ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return String(4294967296 * (2097151 & h2) + (h1 >>> 0));
}

function main() {
  const argv = process.argv.slice(2);
  const root = path.resolve(argv[0] || '.');
  if (!fs.existsSync(path.join(root, 'index.html'))) {
    console.error('项目目录里没有 index.html：' + root);
    process.exit(1);
  }
  const r = build(root);
  console.log("已构建：" + r.文件);
  console.log("卡片 " + r.卡片 + "，虚线框 " + r.虚线框 + "，箭头 " + r.箭头 + "，连线记录 " + r.连线记录 + "，构建 " + r.构建ms + "ms（Node，不开浏览器）");
  r.提示.forEach((t) => console.warn("  " + t));
}

/* 真正的构建（verify 和 render.js 直接调它并拿返回值）。
   返回 { 文件, 卡片, 虚线框, 箭头, 连线记录, 构建ms, 指纹, 输入, 引擎, 提示 } */
function build(root) {
  const t0 = Date.now();
  const differ = differEngine(root);
  if (differ) {
    const err = new Error("项目里的 资源/" + differ + " 和模板的不一样（引擎是旧版，或被改过），Node 没法按它构建布局：先跑 upgrade");
    err.code = "engine-differ";          /* verify / render 据此当成「跳过并提醒」，不算失败 */
    throw err;
  }
  const 清单 = jsObject.读取(fs.readFileSync(inside(root, "页面清单.js"), "utf8"), "画布清单");
  if (!清单.ok || !清单.值 || !Array.isArray(清单.值.流程框)) throw new Error("页面清单.js 读不出来：" + (清单.错误 || "缺 流程框"));
  const 索引 = jsObject.读取(fs.readFileSync(inside(root, "页面索引.js"), "utf8"), "页面索引");
  const index = 索引.ok && 索引.值 ? 索引.值 : {};
  const 提示 = [];
  const env = {
    pageSizeOf: (page) => 排版.页尺寸(page, { reported: null, 页面表: index.页面 || null }),
    页面表: index.页面 || null,
    标注表: index.标注 || null,
    annotHeights: new Map(),          /* Node 里没有标注页报高度：用索引里按宽度记的（截图脚本量了并进索引的），没有按兜底 */
    strings: {
      missing: "清单引用的页面文件不存在，已跳过：{path}",
      noTarget: "分支「到」解析不到目标，已忽略：{to}",
      unsettled: "流程框「{frame}」的锚点排了 12 轮还没稳定，个别卡可能没对上：看看这一框里的锚是不是互相顶着",
    },
    warn: (key, text) => { 提示.push(text); },
  };
  const data = 排版.排版(清单.值, env);
  if (!data.cards.length) throw new Error("没有排出卡片（清单为空或页面都不存在）");
  const 指纹 = cyrb53(JSON.stringify(清单.值) + "|" + JSON.stringify(索引.ok ? 索引.值 : null), 0);
  /* Node 这边另记两个哈希在头部注释里，给 verify 判断「要不要重新构建」用（见文件头） */
  const 输入 = layoutState.inputsHash(root), 引擎 = layoutState.engineHash(root);
  const out = Object.assign({ 版本: 2, 生成时间: new Date().toISOString(), 指纹: 指纹 }, data);
  const file = inside(root, "构建/布局.js");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file,
    "/* 构建期布局数据（build-layout.js 生成，勿手改）：清单 + 索引 → 布局 / 连线，画布按它摆。\n" +
    "   指纹 " + out.指纹 + "（清单 + 页面索引）；输入 " + 输入 + "；引擎 " + 引擎 + "；改页面或清单后重新构建。 */\n" +
    "window.画布构建 = " + JSON.stringify(out, null, 2) + ";\n", "utf8");
  return {
    文件: file,
    卡片: data.cards.length, 虚线框: data.frames.length, 箭头: data.arrows.length, 连线记录: data.links.length,
    构建ms: Date.now() - t0,
    指纹: 指纹, 输入: 输入, 引擎: 引擎, 提示: 提示,
  };
}

if (require.main === module) {
  try { main(); } catch (err) { console.error(err && err.message ? err.message : err); process.exit(1); }
}
module.exports = { build };
