/* 编辑器内核打包（重构方案 5.7）：把 Milkdown kit 连同 Vue 组件打成一个经典脚本，
   连同组件样式、第三方许可证、版本与来源一起写进 assets/template/资源/编辑器/milkdown/。
   用法：node scripts/build-editor.js
   只有升级 Milkdown（或改 scripts/editor-entry.mjs 的导出）时才需要跑；
   改适配（资源/笔记适配.js）不用重新打包。产物提交进仓库：项目运行时不装
   东西、不联网、不走 ES module，file:// 照常可用。
   五步：
     ① 检查 prosemirror 只有一份（出现嵌套副本直接失败：输入法和选区会出问题）
     ② esbuild 打包（IIFE，全局名 MilkdownKit，入口 scripts/editor-entry.mjs）
     ③ 拼 Crepe 组件样式（列表标签 / 表格控件 / 链接浮层 + ProseMirror 基础样式）
     ④ 收第三方许可证：按打包元数据找出用到的每个包；相同的许可证文本只收一份，
        用到它的包和主页列在每份文本的开头（版权行在文本里）
     ⑤ 写 版本与来源.txt（来源、许可证在哪、入口和打包命令、改适配不用重新打包、
        Vue 运行时是硬规则「不引入运行时框架」的唯一例外、主要依赖版本、产物体积） */
"use strict";
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const esbuild = require("esbuild");

const 这里 = __dirname;
const 仓库 = path.resolve(这里, "..");
const 入口 = path.join(这里, "editor-entry.mjs");
const 产物目录 = path.join(仓库, "assets/template/资源/编辑器/milkdown");
const 包根 = path.join(仓库, "node_modules");
const 版本 = (名) => JSON.parse(fs.readFileSync(path.join(包根, 名, "package.json"), "utf8")).version;
const KB = (n) => (n / 1024).toFixed(0) + "KB";

/* ⑤ 版本与来源里的日期：本地日期（不是 UTC 的 toISOString） */
function 本地日期() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
}

/* ① prosemirror 只能有一份：递归扫 node_modules，出现嵌套副本就失败 */
function 找目录(名前缀, 目录, 出) {
  for (const 名 of fs.readdirSync(目录)) {
    if (名.startsWith(".")) continue;
    const p = path.join(目录, 名);
    if (!fs.statSync(p).isDirectory()) continue;
    if (名.startsWith("@")) { 找目录(名前缀, p, 出); continue; }
    if (名.startsWith(名前缀)) 出.push(p);
    if (名 !== "node_modules" && fs.existsSync(path.join(p, "node_modules"))) 找目录(名前缀, path.join(p, "node_modules"), 出);
  }
  return 出;
}

/* ④ 每个包的许可证文本：包里的 LICENSE / COPYING，没有就按 package.json 的声明给一句说明 */
function 许可证文本(目录, pkg) {
  const 文件 = fs.readdirSync(目录).find((f) => /^licen[sc]e(\.|$)/i.test(f)) || fs.readdirSync(目录).find((f) => /^copying(\.|$)/i.test(f));
  return 文件 ? fs.readFileSync(path.join(目录, 文件), "utf8").trim() : "（包里没有带许可证文件；package.json 声明：" + (pkg.license ?? "未知") + "）";
}

/* ④ 相同的许可证文本只收一份：文本（归一换行）→ 用到它的包列表 */
function 按文本分组(包们) {
  const 组 = [];
  const 索引 = new Map();
  for (const 包 of 包们) {
    const 文本 = 许可证文本(包.目录, 包.pkg).replace(/\r\n/g, "\n");
    if (!索引.has(文本)) { 索引.set(文本, 组.length); 组.push({ 文本: 文本, 包: [] }); }
    组[索引.get(文本)].包.push(包);
  }
  return 组;
}

async function main() {
  /* ① 一份 prosemirror */
  const pm目录们 = 找目录("prosemirror-", 包根, []);
  const 嵌套 = pm目录们.filter((p) => path.dirname(p) !== 包根);
  if (嵌套.length) {
    console.error("发现嵌套的 prosemirror 副本，先理顺依赖再打包：\n" + 嵌套.map((p) => path.relative(仓库, p)).join("\n"));
    process.exit(1);
  }

  /* ② 打包 */
  fs.mkdirSync(产物目录, { recursive: true });
  const 结果 = await esbuild.build({
    entryPoints: [入口],
    absWorkingDir: 仓库,
    bundle: true,
    format: "iife",
    globalName: "MilkdownKit",
    minify: true,
    target: "es2020",
    legalComments: "eof",
    outfile: path.join(产物目录, "milkdown-kit.js"),
    metafile: true,
    logLevel: "warning",
  });
  const kit文件 = path.join(产物目录, "milkdown-kit.js");
  const kit字节 = fs.readFileSync(kit文件);
  const kit体积 = kit字节.length;
  const gzip体积 = zlib.gzipSync(kit字节, { level: 9 }).length;

  /* ③ 组件样式：只取用到的三样（列表标签、表格控件、链接浮层）和 ProseMirror 基础样式。
     包里的样式文件按包自己的 exports 解析，不猜磁盘路径 */
  const 样式来源 = [
    ["@milkdown/kit/prose/view/style/prosemirror.css", true],
    ["@milkdown/kit/prose/gapcursor/style/gapcursor.css", true],
    ["@milkdown/crepe/lib/theme/common/list-item.css", false],
    ["@milkdown/crepe/lib/theme/common/table.css", false],
    ["@milkdown/crepe/lib/theme/common/link-tooltip.css", false],
  ];
  let 样式 = "/* Milkdown 组件样式。由 scripts/build-editor.js 从 @milkdown/kit 和 @milkdown/crepe（MIT）拼出，不要手改。 */\n";
  for (const [名, 走解析] of 样式来源) {
    const 文本 = fs.readFileSync(走解析 ? require.resolve(名) : path.join(包根, 名), "utf8").replace(/^@import[^;]*;\s*$/gm, "");
    样式 += "\n/* ---- " + 名 + " ---- */\n" + 文本.trim() + "\n";
  }
  fs.writeFileSync(path.join(产物目录, "milkdown-components.css"), 样式);

  /* ④ 第三方许可证：按打包元数据找出用到的每个包，按许可证文本去重收齐 */
  const 用到的 = new Map();
  for (const 输入 of Object.keys(结果.metafile.inputs)) {
    const p = path.resolve(仓库, 输入);
    const 段 = path.relative(包根, p).split(/[\\/]/);
    const 名 = 段[0].startsWith("@") ? 段[0] + "/" + 段[1] : 段[0];
    if (名.startsWith("..") || 名 === "" || 名 === "scripts") continue;
    if (!用到的.has(名)) {
      const 目录 = path.join(包根, 名);
      用到的.set(名, { 名: 名, 目录: 目录, pkg: JSON.parse(fs.readFileSync(path.join(目录, "package.json"), "utf8")) });
    }
  }
  const 包们 = [...用到的.values()].sort((a, b) => a.名.localeCompare(b.名));
  const 组们 = 按文本分组(包们).sort((a, b) => a.包[0].名.localeCompare(b.包[0].名));
  let 许可证 = "MilkdownKit 打包产物用到的第三方包及许可证（" + 包们.length + " 个包，" + 组们.length + " 份不同的许可证文本）。\n" +
    "由 scripts/build-editor.js 生成，不要手改。\n" +
    "相同的许可证文本只保留一份，用到它的包和主页列在每份文本的开头（版权行在文本里）。\n";
  组们.forEach((组, i) => {
    许可证 += "\n\n========================================================================\n";
    许可证 += "[" + (i + 1) + "] 用到这份许可证文本的包（" + 组.包.length + " 个）：\n";
    for (const 包 of 组.包) {
      许可证 += "  " + 包.名 + "@" + 包.pkg.version + "（" + (包.pkg.license ?? "未知") + "）  " + (包.pkg.homepage ?? "") + "\n";
    }
    许可证 += "------------------------------------------------------------------------\n\n" + 组.文本 + "\n";
  });
  fs.writeFileSync(path.join(产物目录, "第三方许可证.txt"), 许可证);

  /* ⑤ 版本与来源 */
  const 主要 = ["@milkdown/kit", "@milkdown/crepe", "vue", "prosemirror-view", "prosemirror-model", "prosemirror-state", "unified", "remark-parse", "remark-stringify", "micromark", "esbuild"];
  const 来源 = [
    "MilkdownKit：笔记区所见即所得编辑器的第三方内核（预编译产物）。",
    "",
    "来源：https://github.com/Milkdown/milkdown（Milkdown kit，MIT）。许可证见同目录「第三方许可证.txt」。",
    "入口：scripts/editor-entry.mjs（只有导出）。打包：node scripts/build-editor.js。",
    "我们的适配代码在 资源/笔记适配.js（格式适配与装配），改适配不用重新打包；只有升级 Milkdown 才重新打包。",
    "产物里带 Vue 运行时（只在 Milkdown 的界面组件内部使用，我们的代码不碰它）：",
    "这是硬规则「不引入运行时框架」的唯一例外（重构方案第 7 节拍板 N1）。",
    "",
    "打包日期：" + 本地日期() + "（本地日期）",
    "产物体积：milkdown-kit.js " + KB(kit体积) + "（gzip " + KB(gzip体积) + "）、milkdown-components.css " + KB(样式.length),
    "",
    "主要依赖：",
    ...主要.map((名) => "- " + 名 + "@" + 版本(名)),
    "",
    "产物里共用到的第三方包 " + 包们.length + " 个（prosemirror " + pm目录们.length + " 个均在顶层，只有一份），",
    "许可证文本去重后 " + 组们.length + " 份，全表见「第三方许可证.txt」。",
    "",
  ];
  fs.writeFileSync(path.join(产物目录, "版本与来源.txt"), 来源.join("\n"));

  console.log("milkdown-kit.js " + KB(kit体积) + "（gzip " + KB(gzip体积) + "），组件样式 " + KB(样式.length) + "，第三方包 " + 包们.length +
    " 个（许可证去重 " + 组们.length + " 份），prosemirror 副本 " + pm目录们.length + " 个（均在顶层）");
}

main().catch((err) => { console.error(err); process.exit(1); });
