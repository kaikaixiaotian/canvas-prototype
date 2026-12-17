/* 测试夹具（不是技能功能）：用 NODE_OPTIONS="--require <本文件>" 预加载后，这个进程里的 require("playwright")
   会报「找不到模块」，用来模拟没装 Playwright 的机器——验证 verify 遇到缺依赖时是把几步跳过并提示安装，
   而不是直接失败。scripts/test-cli.js 用。 */
"use strict";
const Module = require("module");
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  if (request === "playwright" || request.startsWith("playwright/")) {
    const err = new Error("Cannot find module '" + request + "'（test fixture：模拟没装 Playwright）");
    err.code = "MODULE_NOT_FOUND";
    throw err;
  }
  return origResolve.call(this, request, ...rest);
};
