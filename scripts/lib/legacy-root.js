/* 2.0 兼容内核目录：从 1.x 保留的同步（页面索引 / 笔记清单 / 启动器）与体检规则实现，
   放在 scripts/legacy/ 内供 2.0 的 sync-index.js 与 lint-2.js 复用，不再携带旧版模板、文档或独立副本。
   可用环境变量 CANVAS_LEGACY_ROOT 覆盖（指向含 lint-prototype.js 与 sync-index.js 的旧技能 scripts 目录）。 */
"use strict";
const path = require("path");
const fs = require("fs");

const candidates = [
  process.env.CANVAS_LEGACY_ROOT,
  path.resolve(__dirname, "../legacy"),
].filter(Boolean);
const LEGACY_ROOT = candidates.find((root) =>
  fs.existsSync(path.join(root, "lint-prototype.js")) &&
  fs.existsSync(path.join(root, "sync-index.js"))
) || candidates[candidates.length - 1];

module.exports = { LEGACY_ROOT };
