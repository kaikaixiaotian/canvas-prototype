/* 把原型快照打包成画布导出用的数据文件：快照/快照数据.js
   输入：「快照/_png/原型」「快照/_png/标注」两个目录下的 PNG，文件名 = 页面文件名 + .png。
        带参数的页面每个参数状态各一张，文件名「页面名@参数.png」（? 记作 @，& = 原样），还原成完整地址作键。
        它们按画布卡片的尺寸、2 倍密度截图得到（导出图按 2 倍密度输出，文字才清楚）；原型页和标注页都带 ?canvas=1 打开，
        原型页按页面自己的宽×高截图，标注页按所挂页卡的宽度、标签页标题提示的「画布卡高度」截图。
   输出：每个页面一条 { h, src }，src 是 data 地址。画布里的原型卡是实时 iframe，网页取不到其中的像素，
        「导出图片」只能用这些快照拼图；直接加载本地图片文件会让画布被污染而无法导出，所以用 data 地址内嵌。
   用法：node 工具/pack-snapshots.js（原型或标注有改动后，先重新截图，再运行本脚本） */
"use strict";
const fs = require("fs");
const path = require("path");

/* 项目根目录：本脚本固定放在项目的「工具」目录下 */
const ROOT = path.resolve(__dirname, "..");
const PNG_DIR = "快照/_png";
const OUT_FILE = "快照/快照数据.js";
const DIRS = ["原型", "标注"];
/* 截图文件名就是页面文件名，不含路径分隔符和特殊字符 */
const NAME_OK = /^[^\/\\:*?"<>|]+\.png$/;

/* 相对路径限定在项目目录内，越界即拒绝 */
function projectPath(relative) {
  const target = path.resolve(ROOT, relative);
  if (target !== ROOT && !target.startsWith(ROOT + path.sep)) {
    throw new Error("路径越出项目目录，已拒绝：" + relative);
  }
  return target;
}

const pages = [];
DIRS.forEach((dir) => {
  const folder = projectPath(PNG_DIR + "/" + dir);
  if (!fs.existsSync(folder)) return;
  fs.readdirSync(folder)
    .filter((name) => NAME_OK.test(name))
    .sort()
    .forEach((name) => {
      const buf = fs.readFileSync(path.join(folder, name));
      /* 带参数的快照：文件名「页面名@参数」（? 记作 @，& = 原样保留），@ 前是页面名、@ 后是地址参数 */
      const base = name.replace(/\.png$/, "");
      const at = base.indexOf("@");
      const key = at === -1
        ? dir + "/" + base + ".html"
        : dir + "/" + base.slice(0, at) + ".html?" + base.slice(at + 1);
      pages.push({
        key: key,
        h: buf.readUInt32BE(20),          /* PNG 头里的高度：IHDR 数据块位于第 16 字节起 */
        src: "data:image/png;base64," + buf.toString("base64"),
      });
    });
});
if (!pages.length) {
  console.error("没有找到快照 PNG：" + PNG_DIR);
  process.exit(1);
}

const stamp = new Date();
const pad = (n) => String(n).padStart(2, "0");
const generatedAt = stamp.getFullYear() + "-" + pad(stamp.getMonth() + 1) + "-" + pad(stamp.getDate()) + " " +
  pad(stamp.getHours()) + ":" + pad(stamp.getMinutes());
const out = projectPath(OUT_FILE);
fs.writeFileSync(out, [
  "/* 画布「导出图片」用的原型快照。自动生成，请勿手改：由「工具/pack-snapshots.js」打包于 " + generatedAt + "。 */",
  "window.CANVAS_SNAPSHOTS = {",
  "  generatedAt: " + JSON.stringify(generatedAt) + ",",
  "  pages: {",
  pages.map((page) => "    " + JSON.stringify(page.key) + ": { h: " + page.h + ", src: " + JSON.stringify(page.src) + " },").join("\n"),
  "  },",
  "};",
  "",
].join("\n"), "utf8");
console.log("已写入 " + out);
console.log("页面数：" + pages.length + "（" + (fs.statSync(out).size / 1048576).toFixed(1) + " MB），打包时间 " + generatedAt);
