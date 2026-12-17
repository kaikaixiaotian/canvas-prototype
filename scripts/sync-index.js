/* 2.0 同步索引：先执行 1.x 同步（页面索引 / 笔记清单 / 启动器），再补充双轨产物：
     1. .page.js 声明式页面的尺寸与指纹补进 页面索引.js（与 HTML 页同构）；
     2. 组件机读登记表 原型/组件/公共/登记表.js（声明页渲染器按它加载组件）。
   用法：node scripts/sync-index.js <项目根> */
"use strict";
const path = require("path");
const fs = require("fs");
const vm = require("vm");
const crypto = require("crypto");
const { spawnSync } = require("child_process");

const OLD_SYNC = path.join(require("./lib/legacy-root.js").LEGACY_ROOT, "sync-index.js");
const { writeAtomic } = require("./lib/atomic-write.js");
const { readIndexText } = require("./lib/index-file.js");

function main() {
  const root = path.resolve(process.argv[2] || ".");
  /* 1.x 同步跑之前先把旧文件读出来留着（原因见下面写文件那一段） */
  const idxBefore = readIndexText(root);
  const r = spawnSync(process.execPath, [OLD_SYNC, root], { stdio: "inherit" });
  if (r.status !== 0) process.exit(r.status || 1);

  /* —— 1. .page.js 尺寸补进页面索引 —— */
  const protoDir = path.join(root, "原型");
  const idxFile = path.join(root, "页面索引.js");
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(idxFile, "utf8"), sandbox);
  const idx = sandbox.window.页面索引;
  let added = 0;
  for (const e of fs.readdirSync(protoDir, { withFileTypes: true })) {
    if (!e.isFile() || !e.name.endsWith(".page.js")) continue;
    const rel = "原型/" + e.name;
    const text = fs.readFileSync(path.join(protoDir, e.name), "utf8");
    /* 定义体可能是单引号手写，也可能是拼装台/CLI 的 JSON 双引号；键和值都按两种引号读取。 */
    const field = (key) => {
      const m = new RegExp("[\"']?" + key + "[\"']?\\s*:\\s*(?:\"([^\"]*)\"|'([^']*)')").exec(text);
      return m ? (m[1] !== undefined ? m[1] : m[2]) : "";
    };
    const name = field("名称") || e.name.replace(/\.page\.js$/, "");
    const size = field("尺寸") || "1440x900";
    const [w, h] = size.split("x").map((n) => parseInt(n, 10) || 0);
    idx.页面[rel] = {
      名称: name, 宽: w || 1440, 高: h || 900,
      指纹: crypto.createHash("sha256").update(text).digest("hex"),
      有联动脚本: true,   /* 声明页壳负责上报尺寸（file = 页面文件名） */
    };
    added += 1;
  }
  if (added) {
    const body = Object.entries(idx.页面).map(([k, v]) =>
      '    "' + k + '": { 名称: ' + JSON.stringify(v.名称) + ", 宽: " + v.宽 + ", 高: " + v.高 +
      ', 指纹: "' + v.指纹 + '", 有联动脚本: ' + v.有联动脚本 + " },"
    ).join("\n");
    const annotBody = idx.标注 ? Object.entries(idx.标注).map(([k, v]) =>
      '    "' + k + '": ' + JSON.stringify(v) + ",").join("\n") : "";
    /* 2.3：1.x 同步写进去的「改动」（各页还在生效的用户改动数）原样带着，画布按它给改过的卡打标记 */
    const 改动Body = idx.改动 && typeof idx.改动 === "object" ? Object.keys(idx.改动).sort().map((k) =>
      '    "' + k + '": ' + Number(idx.改动[k]) + ",").join("\n") : "";
    const fullText = (ts) =>
      "/* 页面索引：自动生成，请勿手改。由「sync-index.js」（2.0 补充 .page.js）生成于 " +
      ts + "。 */\nwindow.页面索引 = {\n  生成时间: " + JSON.stringify(ts) +
      ",\n  页面: {\n" + body + "\n  },\n" + (idx.标注 ? "  标注: {\n" + annotBody + "\n  },\n" : "") +
      (改动Body ? "  改动: {\n" + 改动Body + "\n  },\n" : "") + "};\n";
    /* 1.x 同步认不出本文件的格式，每跑一次都带着新时间把它重写一遍（它比的是自己生成的全文）。
       这里按旧文件的生成时间重建全文，和同步前读到的旧文本比：一样就把旧文本原样写回去——
       内容没变时 页面索引.js 一个字节都不变，构建布局才判断得出产物还能用（lib/layout-state.js），
       画布打开时也才走只读渲染而不是回退现算 */
    let outText = fullText(idx.生成时间);
    let kept = false;
    if (idxBefore && idxBefore.生成时间 && fullText(idxBefore.生成时间) === idxBefore.文本) {
      outText = idxBefore.文本;
      kept = true;
    }
    const idxOut = writeAtomic(idxFile, outText);
    if (!idxOut.ok) throw new Error("写页面索引失败：" + idxOut.error);
    if (kept) console.log("2.0 补充：页面索引.js 内容没变，保持原文件");
  }
  console.log("2.0 补充：.page.js 页面 " + added + " 个");

  /* —— 2. 组件登记表 —— */
  const compDir = path.join(root, "原型/组件");
  if (fs.existsSync(compDir)) {
    const registry = {};
    for (const cat of fs.readdirSync(compDir, { withFileTypes: true })) {
      if (!cat.isDirectory() || cat.name === "公共") continue;
      for (const tag of fs.readdirSync(path.join(compDir, cat.name), { withFileTypes: true })) {
        if (!tag.isDirectory()) continue;
        const dir = cat.name + "/" + tag.name;
        if (fs.existsSync(path.join(compDir, dir, tag.name + ".js"))) {
          const entry = { 目录: dir, 样式: fs.existsSync(path.join(compDir, dir, tag.name + ".css")) };
          /* 可选 <标签>.json：组件说明、props 规则、插槽和可视化预览数据。
             与运行时代码分离，sync 后嵌入机读登记表，浏览器无需额外请求元数据。 */
          const metaFile = path.join(compDir, dir, tag.name + ".json");
          if (fs.existsSync(metaFile)) {
            try {
              const meta = JSON.parse(fs.readFileSync(metaFile, "utf8"));
              for (const key of ["描述", "属性规则", "插槽", "预览"]) if (meta[key] !== undefined) entry[key] = meta[key];
            } catch (err) { throw new Error("组件元数据不是合法 JSON：" + metaFile + "；" + err.message); }
          }
          registry[tag.name] = entry;
        }
      }
    }
    const regOut = writeAtomic(path.join(compDir, "公共/登记表.js"),
      "/* 组件登记表：sync-index.js 生成，勿手改。声明页渲染器按它加载组件 js/css。 */\n" +
      "window.组件登记 = " + JSON.stringify(registry, null, 2) + ";\n");
    if (!regOut.ok) throw new Error("写组件登记表失败：" + regOut.error);
    console.log("2.0 补充：组件登记 " + Object.keys(registry).length + " 个");
  }
}
main();