/* Playwright 装没装（2.2）：要在无头浏览器里做事的几步（构建布局、快照、总览图）先问一句。
   装不了不影响画原型，只影响这几步和导出图片；verify 遇到缺依赖时把这几步标成 skipped 并给出安装命令，不再直接失败。
   用法：const pw = require("./lib/playwright-avail.js").findPlaywright();
         pw.ok ? pw.mod.chromium.launch() : console.log(pw.提示); */
"use strict";

const 安装命令 = "npm install --no-save --no-package-lock playwright && npx playwright install chromium";

function findPlaywright() {
  try {
    return { ok: true, mod: require("playwright"), 提示: "" };
  } catch (err) {
    return {
      ok: false, mod: null,
      提示: "找不到 Playwright，需要开浏览器的步骤已跳过（同步、体检照常）。装一次即可：在技能的 scripts 目录里运行 `" + 安装命令 + "`",
    };
  }
}

module.exports = { findPlaywright, 安装命令 };
