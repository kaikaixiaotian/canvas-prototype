/* CI 一键回归（2.0）：确定性语料 → 构建期布局 → 体检 → 规则 / 渲染 / 笔记 / 拼装台 / CLI（含骨架先行）/ 模板验收 / 导出标题 → 套件 → 引用检查 → agent 级评测。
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
  run("九类体检规则探针（死链 / 超卡 / 颜色 / 重复片段 / 组件 / 页面写法 / 清单 / 笔记 / 体积，2.3）", path.join(HERE, "test-lint-rules.js"), []);
  run("§4.2 规则测试（排版 / 连线 / 箭头文字）", path.join(HERE, "test-layout-rules.js"), []);
  run("P1 布局单路径自检（产物 / 浏览器重算 / DOM 一致，2.3）", path.join(HERE, "test-renderer.js"), []);
  run("笔记渲染器无回归与新语法（T0，笔记区重构）", path.join(HERE, "test-notes-syntax.js"), []);
  run("笔记编辑器内核往返（T1 / T2，笔记区重构）", path.join(HERE, "test-notes-roundtrip.js"), [runOut("test-notes-roundtrip-ci")]);
  run("笔记里嵌入页面：带笔记导出的单文件断网可开、弹窗状态可见（笔记区重构）", path.join(HERE, "test-notes-embed.js"), []);
  run("笔记区整篇所见即所得编辑自动化（重构方案第 9 节交互用例，笔记区重构）", path.join(HERE, "test-notes-edit.js"), [path.join(CORPUS, "notes-demo"), runOut("test-notes-edit-ci")]);
  run("笔记面板是页卡的附属部分：三档视口下随画布缩放、与页卡等高、取景给面板留位、固定界面不挪位（笔记区重构）", path.join(HERE, "test-notes-panel.js"), []);
  run("快照 notes-demo（含 JSON 页）", path.join(HERE, "capture-snapshots.js"), [path.join(CORPUS, "notes-demo")]);
  run("P2 双轨对等验收", path.join(HERE, "test-declarative.js"), []);
  run("图标填充验收（时序 / Shadow DOM / 动态插入）", path.join(HERE, "test-icons.js"), []);
  run("P3 写路径安全 spike", path.join(HERE, "spike-write-path.js"), [runOut("spike-write-path-ci")]);
  run("线上同步：笔记三方合并 / 站点文件 / 部署包 / 线上模式起服务", path.join(HERE, "test-notes-merge.js"), [runOut("test-notes-merge-ci")]);
  run("P3 拼装台端到端验收", path.join(HERE, "test-editor.js"), [runOut("test-editor-ci")]);
  run("页面补丁单元验收（建模 / 最小编辑 / 结构改动 / 预览 / 改动日志核对，2.3）", path.join(HERE, "test-page-patch.js"), []);
  run("图文一致与 3 号迁移验收（线 ↔ 跳转 / 自动流转 / 状态 / 路由表换页名，2.3）", path.join(HERE, "test-flow-rules.js"), [runOut("test-flow-rules-ci")]);
  run("P3 拼页面端到端验收（HTML 轨道：轻改 + 拼装 + 保存 + 改动日志，2.3）", path.join(HERE, "test-page-builder.js"), [runOut("test-page-builder-ci")]);
  run("P4 CLI 端到端验收", path.join(HERE, "test-cli.js"), [runOut("test-cli-ci")]);
  run("骨架先行验收（plan 出骨架 / 重跑 / 改方案 / 浏览器点去向，2.3）", path.join(HERE, "test-plan.js"), [runOut("test-plan-ci")]);
  run("upgrade 与迁移验收（2.2 / 2.3）", path.join(HERE, "test-upgrade.js"), [runOut("test-upgrade-ci")]);
  run("套件目录与元数据同步（build-kit-docs --check，2.3）", path.join(HERE, "build-kit-docs.js"), ["--check"]);
  run("骨架方案文档同步（build-plan-docs --check，2.3）", path.join(HERE, "build-plan-docs.js"), ["--check"]);
  run("套件浏览器验收（19 个组件，2.3）", path.join(HERE, "test-kit.js"), []);
  run("表格选框验收（预览里的悬停 / 选中框不被滚动容器裁掉，2.3 补）", path.join(HERE, "test-table-frame.js"), []);
  run("声明页转 HTML 与 2 号迁移验收（截图逐字节相同，2.3）", path.join(HERE, "test-migrate.js"), []);
  run("2.0 模板验收", path.join(HERE, "test-template.js"), []);
  run("导出里的画布大标题与虚线框标题（HTML 画布不换行 / 当前视图行距与框名位置 / 按框不裁框名）", path.join(HERE, "test-export-titles.js"), []);
  run("文档与脚本里的路径引用检查（2.2）", path.join(HERE, "check-refs.js"), []);
  run("评测脚本自检：流程模型 / 页面文字 / 会话记录 / 笔记夹具（2.2）", path.join(HERE, "eval", "test.js"), []);
  run("agent 级评测：七条成品不低于基线分，E3 / E5 / E6 / E7 改动前核对不得满分（2.2；E6 / E7 查笔记是标注）", path.join(HERE, "eval", "run.js"), []);

  const failed = results.filter((r) => !r.ok);
  console.log("\n════════ CI 汇总 ════════");
  results.forEach((r) => console.log((r.ok ? "✔ " : "✘ ") + r.name + "（" + Math.round(r.ms / 1000) + "s）"));
  console.log("合计 " + results.length + " 项，失败 " + failed.length);
  process.exit(failed.length ? 1 : 0);
}
main();
