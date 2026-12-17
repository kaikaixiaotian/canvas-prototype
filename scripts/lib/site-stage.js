/* 搭 ZCode Sites 部署包：从零重建 <项目>/.zcode-site/stage/（scripts/notes-sync.js deploy 时用）。
   结构（p2 约定第 7 节）：
     stage/
     ├── start.sh          根下，LF 行尾；cd 到自己目录、导出 PORT/DATA_DIR/CANVAS_DATA_DIR、
     │                     mkdir -p "$DATA_DIR"、前台 exec node "site/资源/本地服务.js"；
     │                     不装东西、不构建（写法对齐 zcode-site 技能的 templates/node.sh）
     └── site/             运行需要的文件（本地服务的站点根就是它，/ 直接回 index.html）
         ├── index.html、页面索引.js、页面清单.js、页面改动.js（有才带）
         └── 原型/、标注/、资源/、快照/、笔记/（不含 笔记/_同步/）
   排除（任意层级都生效）：out/、启动器（*.vbs、*.bat）、.zcode-site/、.mimosa/、_同步/、
   node_modules/、以 . 开头的文件和文件夹（.git、.DS_Store、.env* 一类）、Thumbs.db。
   只按这份白名单复制，不打包项目根——白名单之外的文件带不进去（对齐 zcode-site packaging.md 的建议）。
   体积和数量限制对齐平台（包 ≤ 200 MB、文件 ≤ 20000 个、单文件 ≤ 25 MB、路径深度 ≤ 32），
   超限直接抛错，说明是哪一项、超了多少。同一个项目跑两次，stage 内容逐字节一致（便于比较）。
   纯本地操作：不碰网络、不调用 zcode-site.mjs、不上传任何东西。 */
"use strict";
const fs = require("fs");
const path = require("path");

/* 平台限制（zcode-site 0.5.1）：包 ≤ 200 MB、文件 ≤ 20000、单文件 ≤ 25 MB、深度 ≤ 32 */
const 限制 = {
  包字节: 200 * 1024 * 1024,
  文件数: 20000,
  单文件字节: 25 * 1024 * 1024,
  深度: 32,
};

/* site/ 里放的东西：项目根下的文件和目录（白名单）；页面改动.js 没有不强求（没人在拼页面里改过就没有） */
const 根文件 = ["index.html", "页面索引.js", "页面清单.js", "页面改动.js"];
const 根目录 = ["原型", "标注", "资源", "快照", "笔记", "构建"];

/* 排除的目录名（任意层级）和文件名模式 */
const 排除目录 = new Set(["out", ".mimosa", ".zcode-site", "_同步", "node_modules", "__pycache__"]);
function 排除文件(name) {
  if (name.startsWith(".")) return true; /* .git、.DS_Store、.env* 一类一律不带 */
  if (/\.(vbs|bat)$/i.test(name)) return true; /* 启动器：本地双击用的，线上不需要 */
  if (/^thumbs\.db$/i.test(name)) return true;
  return false;
}

/* start.sh 内容：LF 行尾由写盘保证（writeFileSync + "\n"，不经过任何 CRLF 转换） */
function startSh内容() {
  const lines = [
    "#!/usr/bin/env bash",
    "# ZCode Sites start.sh：线上运行画布原型（Node 服务，前台运行，监听 0.0.0.0:$PORT）。",
    "# 站点根是本文件旁边的 site/（本地服务脚本取自己的上级目录）；笔记写进 $DATA_DIR，可写但临时。",
    "set -euo pipefail",
    'cd "$(dirname "${BASH_SOURCE[0]}")"',
    "",
    "export NODE_ENV=production",
    'export PORT="${PORT:-3000}"',
    "export HOST=0.0.0.0 HOSTNAME=0.0.0.0",
    'export NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=768}"',
    'export DATA_DIR="${DATA_DIR:-$PWD/data}"',
    'export CANVAS_DATA_DIR="$DATA_DIR/canvas"',
    'mkdir -p "$DATA_DIR"',
    "",
    'exec node "site/资源/本地服务.js"',
    "",
  ];
  return lines.join("\n");
}

/* 遍历目录：回调(绝对路径, 相对 stage 的正斜杠路径, 是否目录)；排除规则在这里统一生效。
   目录和文件都过 排除文件（点开头的 .git/.vscode 一类、启动器、Thumbs.db），目录另加 排除目录 */
function 遍历(目录, 基准, 相对, 回调) {
  let entries;
  try {
    entries = fs.readdirSync(目录, { withFileTypes: true });
  } catch (err) {
    return;
  }
  entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const e of entries) {
    const rel = 相对 ? 相对 + "/" + e.name : e.name;
    if (排除文件(e.name)) continue;
    if (e.isDirectory()) {
      if (排除目录.has(e.name)) continue;
      回调(path.join(目录, e.name), rel, true);
      遍历(path.join(目录, e.name), 基准, rel, 回调);
    } else if (e.isFile()) {
      回调(path.join(目录, e.name), rel, false);
    }
  }
}

/* 复制一个目录（已套排除规则）到目标；目标目录先建好 */
function 复制目录(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  遍历(src, src, "", (abs, rel, 是目录) => {
    const target = path.join(dest, rel);
    if (是目录) fs.mkdirSync(target, { recursive: true });
    else fs.copyFileSync(abs, target);
  });
}

/* buildStage(项目根) → { stage, 文件数, 总字节, 最大单文件字节, 最大深度, 清单 }
   清单 = stage 内全部文件的正斜杠相对路径（排序过），测试用它比较两次构建是否一致。
   超限抛 Error（消息说明是哪一项、超了多少）；项目根没有 index.html 也抛错。 */
function buildStage(项目根) {
  项目根 = path.resolve(项目根);
  if (!fs.existsSync(path.join(项目根, "index.html"))) {
    throw new Error("项目根里没有 index.html，不是画布原型项目，不搭部署包：" + 项目根);
  }
  const stage = path.join(项目根, ".zcode-site", "stage");
  /* 从零重建：删旧stage（旧部署产物不留），再建 site/ */
  fs.rmSync(stage, { recursive: true, force: true });
  const siteDir = path.join(stage, "site");
  fs.mkdirSync(siteDir, { recursive: true });

  for (const name of 根文件) {
    const src = path.join(项目根, name);
    if (fs.existsSync(src)) fs.copyFileSync(src, path.join(siteDir, name));
  }
  for (const name of 根目录) {
    const src = path.join(项目根, name);
    if (fs.existsSync(src) && fs.statSync(src).isDirectory()) 复制目录(src, path.join(siteDir, name));
  }
  fs.writeFileSync(path.join(stage, "start.sh"), startSh内容(), "utf8");

  /* 量一遍：文件数、总体积、最大单文件、最大深度（相对 stage 根，start.sh 算 1 层） */
  let 文件数 = 0;
  let 总字节 = 0;
  let 最大单文件字节 = 0;
  let 最大单文件 = "";
  let 最大深度 = 0;
  const 清单 = [];
  遍历(stage, stage, "", (abs, rel, 是目录) => {
    if (是目录) return;
    const size = fs.statSync(abs).size;
    文件数 += 1;
    总字节 += size;
    清单.push(rel);
    const depth = rel.split("/").length;
    if (depth > 最大深度) 最大深度 = depth;
    if (size > 最大单文件字节) { 最大单文件字节 = size; 最大单文件 = rel; }
  });

  /* 超限检查：一项不合格就报哪一项、超了多少 */
  const 超项 = [];
  if (总字节 > 限制.包字节) 超项.push("包体积 " + (总字节 / 1024 / 1024).toFixed(1) + " MB，上限 " + (限制.包字节 / 1024 / 1024) + " MB，超出 " + ((总字节 - 限制.包字节) / 1024 / 1024).toFixed(1) + " MB");
  if (文件数 > 限制.文件数) 超项.push("文件数 " + 文件数 + " 个，上限 " + 限制.文件数 + " 个，超出 " + (文件数 - 限制.文件数) + " 个");
  if (最大单文件字节 > 限制.单文件字节) 超项.push("单文件 " + 最大单文件 + "（" + (最大单文件字节 / 1024 / 1024).toFixed(1) + " MB），上限 " + (限制.单文件字节 / 1024 / 1024) + " MB");
  if (最大深度 > 限制.深度) 超项.push("路径深度 " + 最大深度 + " 层，上限 " + 限制.深度 + " 层");
  if (超项.length) {
    throw new Error("部署包超出 ZCode Sites 的限制，已中止（stage 在 " + stage + "）：\n  - " + 超项.join("\n  - "));
  }

  清单.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return { stage, 文件数, 总字节, 最大单文件字节, 最大单文件, 最大深度, 清单 };
}

module.exports = { buildStage, 限制, startSh内容 };
