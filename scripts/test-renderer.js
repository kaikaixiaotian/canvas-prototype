/* P1 三对照验收（2.0 新内核出口）：只读渲染器（构建/布局.js）与 1.x 现算逐字段对照。
   用法：node scripts/test-renderer.js [--only rules,large-84,deep-tree,notes-demo] [--rounds 3]
   前置：语料已切 2.0 引擎（build-corpus.js），且已对项目跑过 build-layout.js。
   对照：同一项目 ?rebuild=1（现算）与默认（只读渲染）各导一次布局，
   cards / frames / arrows / links 逐字段 diff（id 差异忽略——计数器可不同），并对比打开耗时。
   任何一处不一致退出码 1。 */
"use strict";
const path = require("path");
const { openAndCollect } = require("./export-layout.js");

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok });
  console.log((ok ? "通过 " : "失败 ") + name + (detail && !ok ? "  （" + detail + "）" : ""));
}

/* 逐字段 diff：返回差异路径列表（空 = 全等）。id 字段忽略（计数器允许不同） */
function diffAny(a, b, pathName, out) {
  if (pathName.endsWith(".id")) return;
  if (a === b) return;
  const ta = a === null ? "null" : typeof a, tb = b === null ? "null" : typeof b;
  if (ta !== tb) { out.push(pathName + " 类型 " + ta + "≠" + tb); return; }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b)) { out.push(pathName + " 数组不一致"); return; }
    if (a.length !== b.length) { out.push(pathName + " 长度 " + a.length + "≠" + b.length); return; }
    a.forEach((v, i) => diffAny(v, b[i], pathName + "[" + i + "]", out));
    return;
  }
  if (ta === "object") {
    const keys = new Set(Object.keys(a).concat(Object.keys(b)));
    keys.forEach((k) => diffAny(a[k], b[k], pathName + "." + k, out));
    return;
  }
  out.push(pathName + " " + JSON.stringify(a) + " ≠ " + JSON.stringify(b));
}

async function main() {
  const argv = process.argv.slice(2);
  const oi = argv.indexOf("--only");
  const only = oi >= 0 && argv[oi + 1] ? argv[oi + 1].split(",") : null;
  const names = ["rules", "large-84", "deep-tree", "notes-demo"].filter((n) => !only || only.includes(n));
  for (const name of names) {
    const root = path.resolve(__dirname, "../corpus/" + name);
    console.log("—— 三对照：" + name + " ——");
    const A = await openAndCollect(root, { query: "?rebuild=1" });   /* 现算 */
    const B = await openAndCollect(root);                            /* 只读渲染 */
    try {
      for (const key of ["cards", "frames", "arrows", "links"]) {
        const diffs = [];
        diffAny(A.data[key], B.data[key], key, diffs);
        check(name + " · " + key + " 逐字段一致（" + (A.data[key] || []).length + " 项）",
          diffs.length === 0, diffs.slice(0, 3).join("；"));
      }
      check(name + " · 现算控制台无错误", A.errors.length === 0, A.errors.slice(0, 2).join("；"));
      check(name + " · 渲染器控制台无错误", B.errors.length === 0, B.errors.slice(0, 2).join("；"));
      console.log("  布局稳定起点：现算 " + A.layoutMs + "ms → 只读渲染 " + B.layoutMs + "ms" +
        "（热态：现算 " + A.relayoutMs + "ms → 渲染 " + B.relayoutMs + "ms；含稳定等待的全程 " +
        A.loadMs + "ms → " + B.loadMs + "ms）");
      results.push({ name: name + " · 布局耗时记录", ok: true, 现算: A.layoutMs, 渲染: B.layoutMs,
        热态现算: A.relayoutMs, 热态渲染: B.relayoutMs });
    } finally {
      await A.close();
      await B.close();
    }
  }
  const failed = results.filter((r) => !r.ok);
  console.log("\n合计 " + results.length + " 条，通过 " + (results.length - failed.length) + "，失败 " + failed.length);
  process.exit(failed.length ? 1 : 0);
}
main().catch((err) => { console.error(err); process.exit(1); });