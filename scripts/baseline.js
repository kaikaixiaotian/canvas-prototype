/* 性能基线（2.0 P0，§6 分母）：对黄金语料逐项目测量，结果写 baseline/基线报告.json / .md。
   用法：node scripts/baseline.js [--only rules,large-84,deep-tree,notes-demo]
                                [--rounds 3] [--skip-snapshots] [--skip-export] [--gpu]
   指标：打开到可交互（布局稳定）、热态重排、快照全量 / 增量墙钟、导出 JPG / HTML 墙钟与体积、
   卡片数 / 连线数 / 控制台错误。另统计 2.2 文档量（首载 SKILL + 它路由到的参考文档）。
   布局 JSON 同时导出到 baseline/layout/<项目>.json（布局对照的旧引擎基准）。 */
"use strict";
const path = require("path");
const fs = require("fs");
const { spawnSync } = require("child_process");
const { createStaticServer, listenSafePort } = require("./serve.js");
const { openAndCollect, signature } = require("./export-layout.js");
const { chromium } = require("playwright");

const SKILL_ROOT = path.resolve(__dirname, "..");
const OUT = path.resolve(__dirname, "../baseline");
const median = (xs) => xs.slice().sort((a, b) => a - b)[Math.floor(xs.length / 2)];

/* 文档量：首载 SKILL.md；按需读的参考文档不手写清单，从 SKILL.md 里提到的文件取——
   以前这里手写文件名，文件挪走或删掉以后按 0 算，指标静默失真。现在读不到的在「缺失」里点名 */
function docStats() {
  const kb = (f) => {
    const p = path.resolve(SKILL_ROOT, f);
    if (p !== SKILL_ROOT && !p.startsWith(SKILL_ROOT + path.sep)) return null;
    return fs.existsSync(p) ? Math.round(fs.statSync(p).size / 1024 * 10) / 10 : null;
  };
  const skill = fs.readFileSync(path.join(SKILL_ROOT, "SKILL.md"), "utf8");
  const refs = Array.from(new Set(Array.from(skill.matchAll(/(references\/[A-Za-z0-9_.\u4e00-\u9fa5\/-]+\.md)/g)).map((m) => m[1])));
  const 按需参考 = refs.map((f) => ({ 文件: f, KB: kb(f) }));
  return {
    首载SKILL_KB: kb("SKILL.md"),
    按需参考,
    /* 做一页最多读这些：SKILL 加它路由到的全部参考文档 */
    做一页合计_KB: Math.round([kb("SKILL.md")].concat(按需参考.map((x) => x.KB)).reduce((n, v) => n + (v || 0), 0) * 10) / 10,
    缺失: 按需参考.filter((x) => x.KB === null).map((x) => x.文件),
  };
}

function runSnapshots(root, all) {
  const args = [path.join(__dirname, "capture-snapshots.js"), root];
  if (all) args.push("--all");
  const t0 = Date.now();
  const r = spawnSync(process.execPath, args, { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
  const ms = Date.now() - t0;
  if (r.status !== 0) {
    console.error("快照失败（" + root + "）：" + (r.stderr || "").slice(-500));
    return { ms, ok: false };
  }
  return { ms, ok: true };
}

/* 导出墙钟：http 打开画布（快照已截好），点菜单等下载。返回 { jpg:{ms,bytes}, html:{ms,bytes} } */
async function measureExport(root) {
  const server = createStaticServer(root);
  const port = await listenSafePort(server);
  const browser = await chromium.launch({ headless: true });
  const out = {};
  try {
    const context = await browser.newContext({ viewport: { width: 1600, height: 900 }, acceptDownloads: true });
    const page = await context.newPage();
    await page.goto("http://127.0.0.1:" + port + "/index.html", { waitUntil: "domcontentloaded" });
    /* 等卡片布局稳定（签名连续 1400ms 不变，上限 60s） */
    const t0 = Date.now();
    let last = "", stableAt = 0;
    for (;;) {
      const s = await page.evaluate(signature).catch(() => "");
      const now = Date.now();
      if (s && s === last) { if (!stableAt) stableAt = now; if (now - stableAt >= 1400) break; }
      else { stableAt = 0; last = s; }
      if (now - t0 > 60000) break;
      await page.waitForTimeout(150);
    }
    const dlDir = path.join(OUT, "_downloads");
    fs.mkdirSync(dlDir, { recursive: true });
    for (const [key, sel] of [["jpg", '[data-export="all"]'], ["html", '[data-export="html"]']]) {
      try {
        await page.click("#exportLauncher");
        await page.waitForSelector("#exportMenu " + sel, { state: "visible", timeout: 5000 });
        const dlPromise = page.waitForEvent("download", { timeout: 120000 });
        const t0 = Date.now();
        await page.click("#exportMenu " + sel);
        const dl = await dlPromise;
        const ms = Date.now() - t0;
        const file = await dl.path();
        const bytes = file ? fs.statSync(file).size : 0;
        out[key] = { ms, bytes, 文件名: dl.suggestedFilename() };
        await page.keyboard.press("Escape");
        await page.waitForTimeout(300);
      } catch (err) {
        out[key] = { 错误: String(err).slice(0, 200) };
        await page.keyboard.press("Escape").catch(() => {});
      }
    }
  } finally {
    await browser.close().catch(() => {});
    server.close();
  }
  return out;
}

async function main() {
  const argv = process.argv.slice(2);
  const oi = argv.indexOf("--only");
  const only = oi >= 0 && argv[oi + 1] ? argv[oi + 1].split(",") : null;
  const ri = argv.indexOf("--rounds");
  const rounds = ri >= 0 && argv[ri + 1] ? Number(argv[ri + 1]) : 3;
  const names = ["rules", "large-84", "deep-tree", "notes-demo"].filter((n) => !only || only.includes(n));
  const report = {
    时间: new Date().toISOString(),
    引擎: "2.0（只读构建产物 + 1.x 现算回退）",
    Node: process.version, 平台: process.platform,
    文档量: docStats(),
    项目: {},
  };

  for (const name of names) {
    const root = path.resolve(__dirname, "../corpus/" + name);
    console.log("—— 基线测量：" + name + " ——");
    const item = {};
    const loads = [], reloads = [];
    for (let r = 0; r < rounds; r += 1) {
      const { data, loadMs, reloadMs, errors, close } = await openAndCollect(root, { argv });
      loads.push(loadMs); reloads.push(reloadMs);
      item.卡片数 = data.cards.length;
      item.连线数 = data.links.length;
      item.控制台错误 = errors.length;
      if (r === 0) {
        fs.mkdirSync(path.join(OUT, "layout"), { recursive: true });
        fs.writeFileSync(path.join(OUT, "layout", name + ".json"), JSON.stringify({
          项目: root, 导出时间: new Date().toISOString(), 加载耗时ms: loadMs, ...data,
        }, null, 2), "utf8");
      }
      await close();
    }
    item.打开到可交互ms = { 各次: loads, 中位: median(loads) };
    item.热态重排ms = { 各次: reloads, 中位: median(reloads) };
    console.log("  打开中位 " + median(loads) + "ms，热态重排中位 " + median(reloads) + "ms");

    if (!argv.includes("--skip-snapshots")) {
      const full = runSnapshots(root, true);
      const inc = runSnapshots(root, false);
      item.快照全量 = full; item.快照增量 = inc;
      console.log("  快照全量 " + full.ms + "ms（" + (full.ok ? "成功" : "失败") + "），增量 " + inc.ms + "ms");
    }
    if (!argv.includes("--skip-export") && !argv.includes("--skip-snapshots")) {
      item.导出 = await measureExport(root);
      console.log("  导出 " + JSON.stringify(item.导出).slice(0, 220));
    }
    report.项目[name] = item;
  }

  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, "基线报告.json"), JSON.stringify(report, null, 2), "utf8");
  let md = "# 2.0 性能基线（P0 分母）\n\n- 时间：" + report.时间 + "\n- Node " + report.Node + " / " + report.平台 +
    "\n- 首载 SKILL.md：" + report.文档量.首载SKILL_KB + " KB；做一页文档合计：" + report.文档量.做一页合计_KB + " KB\n\n" +
    "| 项目 | 卡片 | 连线 | 打开中位ms | 热态重排ms | 快照全量ms | 快照增量ms | 导出JPG | 导出HTML |\n" +
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- |\n";
  for (const [name, it] of Object.entries(report.项目)) {
    const ex = (k) => it.导出 && it.导出[k] && it.导出[k].ms ?
      it.导出[k].ms + "ms / " + Math.round(it.导出[k].bytes / 1024) + "KB" : "未测";
    md += "| " + name + " | " + it.卡片数 + " | " + it.连线数 + " | " + it.打开到可交互ms.中位 +
      " | " + it.热态重排ms.中位 + " | " + (it.快照全量 ? it.快照全量.ms : "跳过") +
      " | " + (it.快照增量 ? it.快照增量.ms : "跳过") + " | " + ex("jpg") + " | " + ex("html") + " |\n";
  }
  fs.writeFileSync(path.join(OUT, "基线报告.md"), md, "utf8");
  console.log("\n基线报告已写入 " + OUT);
}
main().catch((err) => { console.error(err); process.exit(1); });