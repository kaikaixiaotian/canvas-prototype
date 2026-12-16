/* CI 一键回归（2.0）：确定性语料 → 构建期布局 → 体检 → 规则 / 渲染 / 笔记 / 拼装台 / CLI / 模板验收。
   用法：node scripts/ci.js [--skip-build] [--skip-legacy]
     --skip-build   复用已有 corpus/（不重建语料）
     --skip-legacy  保留参数兼容（2.0 已不含 1.x 回归，传不传都一样）
   任何一步失败退出码 1，末尾打印汇总。 */
"use strict";
const path = require("path");
const { spawnSync } = require("child_process");

const HERE = __dirname;
const CORPUS = path.resolve(HERE, "../corpus");
const results = [];

function run(name, script, args) {
  console.log("\n══ " + name + " ══");
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [script].concat(args || []), {
    stdio: "inherit", maxBuffer: 16 * 1024 * 1024,
  });
  const ok = r.status === 0;
  results.push({ name, ok, ms: Date.now() - t0 });
  console.log((ok ? "✔ " : "✘ ") + name + "（" + Math.round((Date.now() - t0) / 1000) + "s）");
  return ok;
}

function main() {
  const argv = process.argv.slice(2);
  /* 会清空临时副本的测试使用本次 CI 专属目录，避免误伤手工验收现场。 */
  const runOut = (name) => path.resolve(HERE, "../out", name + "-" + process.pid);

  if (!argv.includes("--skip-build")) run("语料重建", path.join(HERE, "build-corpus.js"), []);
  const projects = ["rules", "large-84", "deep-tree", "notes-demo"];
  for (const p of projects) {
    run("构建期布局 " + p, path.join(HERE, "build-layout.js"), [path.join(CORPUS, p)]);
  }
  for (const p of projects) {
    run("2.0 体检 " + p, path.join(HERE, "lint-2.js"), [path.join(CORPUS, p)]);
  }
  run("§4.2 规则测试（排版/连线/箭头文字，只读渲染模式）", path.join(HERE, "test-layout-rules.js"), []);
  run("P1 三对照（只读渲染 vs 现算逐字段）", path.join(HERE, "test-renderer.js"), []);
  run("段级编辑自动化", path.join(HERE, "test-notes-edit.js"), [path.join(CORPUS, "notes-demo"), runOut("test-notes-edit-ci")]);
  run("快照 notes-demo（含 JSON 页）", path.join(HERE, "capture-snapshots.js"), [path.join(CORPUS, "notes-demo")]);
  run("P2 双轨对等验收", path.join(HERE, "test-declarative.js"), []);
  run("图标填充验收（时序 / Shadow DOM / 动态插入）", path.join(HERE, "test-icons.js"), []);
  run("P3 写路径安全 spike", path.join(HERE, "spike-write-path.js"), [runOut("spike-write-path-ci")]);
  run("线上同步：笔记三方合并 / 站点文件 / 部署包 / 线上模式起服务", path.join(HERE, "test-notes-merge.js"), [runOut("test-notes-merge-ci")]);
  run("P3 拼装台端到端验收", path.join(HERE, "test-editor.js"), [runOut("test-editor-ci")]);
  run("P3 声明页拼装台验收", path.join(HERE, "test-page-builder.js"), [runOut("test-page-builder-ci")]);
  run("P4 CLI 端到端验收", path.join(HERE, "test-cli.js"), [runOut("test-cli-ci")]);
  run("2.0 模板验收", path.join(HERE, "test-template.js"), []);

  const failed = results.filter((r) => !r.ok);
  console.log("\n════════ CI 汇总 ════════");
  results.forEach((r) => console.log((r.ok ? "✔ " : "✘ ") + r.name + "（" + Math.round(r.ms / 1000) + "s）"));
  console.log("合计 " + results.length + " 项，失败 " + failed.length);
  process.exit(failed.length ? 1 : 0);
}
main();
