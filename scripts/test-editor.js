/* P3 拼清单端到端验收（列表式流程工作台）：页面库 → 步骤列表 → 右侧设置 → 预览 → 保存落盘。
   用法：node scripts/test-editor.js [输出目录] [--unit-only]
   在 notes-demo 的临时副本（默认 out/test-editor/）里跑，真本地服务 + 无头 Chromium；--unit-only 只跑写回器的单元检查。
   覆盖：写回器单元检查（保注释 / 调顺序 / 隐藏与显示 / 流程框调顺序）、流程列表（非卡片画板、列宽紧凑）、页面库加页、
        拖拽排序 / 从页面库拖入、分支、分支开关（设置面板滚动后点它，页面下方不出空白）、下拉带中文 + 原始名、失焦自动预览、保存落盘与注释保留、
        新建流程后空框排在已有各框下方、连续保存不重复追加、画布出现新流程、尖括号拦截、下载兜底、
        隐藏 / 显示步骤（列表里变灰留着、预览不出、落盘是注释掉的一行、读回来还在）、流程上移 / 下移（含撤销后来源不串）。 */
"use strict";
const path = require("path");
const fs = require("fs");
const vm = require("vm");
const { spawn } = require("child_process");
const { chromium } = require("playwright");
const 写回库 = require("../assets/template/资源/清单写回.js");
const 目标 = require("../assets/template/资源/目标解析.js");

/* 输出目录是第一个不以 -- 开头的参数（直接 node scripts/test-editor.js --unit-only 时用默认目录） */
const WORK = path.resolve((process.argv[2] && !process.argv[2].startsWith("--") ? process.argv[2] : null) || path.join(__dirname, "../out/test-editor"));
const results = [];
function check(name, ok, detail) {
  results.push({ name, ok });
  console.log((ok ? "通过 " : "失败 ") + name + (detail !== undefined && !ok ? "  （" + String(detail).slice(0, 240) + "）" : ""));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function copyTree(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    if (e.name.startsWith(".") || e.name === "node_modules") continue;
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    if (e.isDirectory()) copyTree(s, d); else fs.writeFileSync(d, fs.readFileSync(s));
  }
}
function startService(root) {
  return new Promise((resolve, reject) => {
    const proc = spawn(process.execPath, [path.join(root, "资源/本地服务.js"), "--no-browser"], { cwd: root });
    let buf = "";
    const timer = setTimeout(() => { proc.kill(); reject(new Error("服务启动超时：" + buf)); }, 20000);
    proc.stdout.on("data", (d) => { buf += String(d); const m = buf.match(/http:\/\/127\.0\.0\.1:\d+/); if (m) { clearTimeout(timer); resolve({ proc, url: m[0] }); } });
    proc.on("exit", (code) => { clearTimeout(timer); reject(new Error("服务提前退出 " + code + "：" + buf)); });
  });
}
function evalManifest(text) { const sb = { window: {} }; vm.runInNewContext(text, sb); return sb.window.画布清单; }
function markAll(manifest) {
  manifest.流程框.forEach((f, fi) => { 写回库.标记来源(f, "f" + fi); (f.页面 || []).forEach((p, pi) => 写回库.标记来源(p, "f" + fi + ":p" + pi)); });
  return manifest;
}
function unitWriteBackChecks() {
  const text = [
    "/* 头注释-保留 */", "window.画布清单 = {", "  标题: '保真夹具', // 标题行尾-保留", "  /* 顶层独立-保留 */",
    "  流程框: [", "    // 框前独立-保留", "    {", "      名称: '甲', // 框名行尾-保留", "      页面: [",
    "        // 第一页前独立-保留", "        { 文件: '原型/A.html', 名称: 'A', 箭头: '去B' }, // A 行尾-保留",
    "        { 文件: '原型/B.html', 名称: 'B' },", "      ],", "    },", "  ],", "};", "",
  ].join("\r\n");
  const old = evalManifest(text), neu = markAll(JSON.parse(JSON.stringify(old)));
  check("写回：未改清单逐字节不变（含 CRLF）", 写回库.写回(text, old, neu).文本 === text);
  neu.流程框[0].页面[0].箭头 = "去 C"; neu.流程框[0].标题色 = "red"; neu.流程框[0].页面.splice(1, 1); neu.流程框[0].页面.push({ 文件: "原型/C.html", 名称: "C" });
  const r = 写回库.写回(text, old, neu);
  const markers = ["头注释", "标题行尾", "顶层独立", "框前独立", "框名行尾", "第一页前独立", "A 行尾"];
  const stable = (v) => Array.isArray(v) ? v.map(stable) : v && typeof v === "object" ? Object.keys(v).sort().reduce((o, k) => { o[k] = stable(v[k]); return o; }, {}) : v;
  check("写回：改/删/增页与框字段后注释和 CRLF 均保留",
    r.ok && JSON.stringify(stable(evalManifest(r.文本))) === JSON.stringify(stable(neu)) && markers.every((m) => r.文本.includes(m + "-保留")), r.错误 || r.文本);
  const reorder = markAll(JSON.parse(JSON.stringify(old))); reorder.流程框[0].页面.reverse();
  const rr = 写回库.写回(text, old, reorder), after = rr.ok ? evalManifest(rr.文本) : null;
  check("写回：调整页面顺序可保存且语义一致",
    rr.ok && !!after && after.流程框[0].页面.map((p) => p.名称).join(",") === "B,A" && rr.文本.includes("第一页前独立-保留"), rr.错误 || (after && after.流程框[0].页面.map((p) => p.名称).join(",")));
  const demo = { 流程框: [{ 名称: "框1", 页面: [
    { 文件: "原型/a.html", 名称: "A" }, { 文件: "原型/b.html", 名称: "B", 叠放: 1 },
    { 文件: "原型/c.html", 名称: "C", 列: 1 }, { 文件: "原型/d.html", 名称: "D", 列: 1, 叠放: 1 },
  ] }] };
  const nums = 目标.计算自动编号(demo)[0], hitAuto = 目标.解析目标(demo, "1-2.2", 0);
  check("目标解析：自动编号 1-2.2 命中第二列叠放第二页",
    nums.join(",") === "1-1.1,1-1.2,1-2.1,1-2.2" && !!hitAuto && hitAuto.条目.名称 === "D", nums.join(","));
  check("目标解析：名称 / 文件名 / 序号均可命中",
    目标.可解析(demo, "C", 0) && 目标.可解析(demo, "a", 0) && 目标.可解析(demo, 0, 0) && !目标.可解析(demo, "不存在", 0));
}

/* ---------- 隐藏 / 显示、流程框调顺序（2.3.6）：写回器的单元检查 ----------
   隐藏 = 清单里把那一行注释掉；写回器要把它读出来、按「可见 + 隐藏」的下标对位、隐藏 / 显示只动行首几个字节。 */
function unitHiddenChecks() {
  const run = (text, oldM, newM) => { const r = 写回库.写回(text, oldM, newM); if (!r.ok) throw new Error(r.错误); return r.文本; };
  /* 带隐藏条目的原清单：照拼清单的做法，把注释掉的条目读出来按原来的位置插回去 */
  const extOriginal = (text) => {
    const o = evalManifest(text), byFrame = {};
    写回库.隐藏条目(text).forEach((h) => { (byFrame[h.框] = byFrame[h.框] || []).push(h); });
    Object.keys(byFrame).forEach((k) => byFrame[k].sort((a, b) => a.位 - b.位).forEach((h) => { o.流程框[k].页面.splice(h.位, 0, 写回库.标记隐藏(h.页, true)); }));
    return markAll(o);
  };
  /* JSON 克隆会丢不枚举的隐藏标记：克隆时带上 */
  const cloneH = (m) => {
    const c = JSON.parse(JSON.stringify(m));
    m.流程框.forEach((f, fi) => (f.页面 || []).forEach((p, pi) => { if (写回库.是否隐藏(p)) 写回库.标记隐藏(c.流程框[fi].页面[pi], true); }));
    return markAll(c);
  };
  const names = (text, fi) => evalManifest(text).流程框[fi].页面.map((p) => p.名称).join(",");
  const A = [
    "/* 头注释 */", "window.画布清单 = {", "  标题: 'T', // 标题行尾", "  流程框: [",
    "    // 框甲", "    {", "      名称: '甲',", "      页面: [", "        // 第一页前",
    "        { 文件: '原型/A.html', 名称: 'A', 箭头: '去B' }, // A 行尾",
    "        { 文件: '原型/B.html', 名称: 'B' },",
    "        { 文件: '原型/C.html', 名称: 'C' },",
    "      ],", "    },",
    "    // 框乙", "    {", "      名称: '乙',", "      页面: [", "        { 文件: '原型/D.html', 名称: 'D' },", "      ],", "    },",
    "  ],", "};", "",
  ].join("\n");
  const B行 = "        { 文件: '原型/B.html', 名称: 'B' },", B隐 = "        // { 文件: '原型/B.html', 名称: 'B' },";
  const 隐B = A.replace(B行, B隐);

  /* 隐藏 → 显示 */
  {
    const o = extOriginal(A), neu = cloneH(o);
    写回库.标记隐藏(neu.流程框[0].页面[1], true);
    const t = run(A, o, neu);
    check("隐藏：只在那一行行首加了注释记号，别的字节不动", t === 隐B, t);
    check("隐藏后清单读出来只剩可见的页", names(t, 0) === "A,C", names(t, 0));
    const hid = 写回库.隐藏条目(t);
    check("隐藏条目：读出 B 在第 1 框第 2 位、这框可见 2 页", JSON.stringify(hid.map((h) => [h.框, h.位, h.页.名称, h.可见数])) === JSON.stringify([[0, 1, "B", 2]]), JSON.stringify(hid));
    const o2 = extOriginal(t), neu2 = cloneH(o2);
    check("带隐藏条目的清单：不改写回逐字节不变", 写回库.写回(t, o2, neu2).文本 === t);
    写回库.标记隐藏(neu2.流程框[0].页面[1], false);
    check("显示：去掉行首的注释记号，回到原文一个字节不差", run(t, o2, neu2) === A, run(t, o2, neu2));
  }
  /* 隐藏着改内容、删掉 */
  {
    const o = extOriginal(隐B), neu = cloneH(o);
    neu.流程框[0].页面[1].名称 = "B2";
    check("隐藏着改名：只换注释里的对象", run(隐B, o, neu) === 隐B.replace("名称: 'B' },", "名称: 'B2' },"), run(隐B, o, neu));
    const neu2 = cloneH(o);
    neu2.流程框[0].页面.splice(1, 1);
    check("删掉隐藏的条目：那一行注释一起去掉", run(隐B, o, neu2) === A.replace(B行 + "\n", ""), run(隐B, o, neu2));
  }
  /* 调顺序：隐藏的条目按新顺序各就各位 */
  {
    const o = extOriginal(隐B), neu = cloneH(o), pg = neu.流程框[0].页面;
    pg.splice(0, 0, pg.splice(2, 1)[0]);            /* C, A, B（隐藏） */
    const t = run(隐B, o, neu), L = t.split("\n"), at = (s) => L.findIndex((l) => l.includes(s));
    check("调顺序：隐藏的条目跟着新顺序走，普通注释留在开头",
      at("C.html'") < at("A.html'") && at("A.html'") < at("// { 文件: '原型/B.html'") && t.includes("        // 第一页前") && t.includes("// A 行尾"), t);
  }
  /* 新页本身是隐藏的 */
  {
    const o = extOriginal(A), neu = cloneH(o);
    neu.流程框[0].页面.push(写回库.标记隐藏({ 文件: "原型/E.html", 名称: "E" }, true));
    const t = run(A, o, neu);
    check("新加的页是隐藏的：追加成注释掉的一行", t.includes("        // { 文件: '原型/E.html', 名称: 'E' },") && names(t, 0) === "A,B,C", t);
  }
  /* 块注释：包住一行的、包住多行的、挤在一行的数组 */
  {
    const 块B = A.replace(B行, "        /* { 文件: '原型/B.html', 名称: 'B' }, */");
    check("块注释包住的条目也读得出", 写回库.隐藏条目(块B).map((h) => h.页.名称).join() === "B", JSON.stringify(写回库.隐藏条目(块B)));
    const o = extOriginal(块B), neu = cloneH(o);
    写回库.标记隐藏(neu.流程框[0].页面[1], false);
    check("块注释条目显示：去掉两头的记号，回到原文", run(块B, o, neu) === A, run(块B, o, neu));

    const 多行 = A.replace(B行, "        {\n          文件: '原型/B.html', 名称: 'B',\n          分支: { 到: 'A', 文字: '回' },\n        },");
    const o2 = extOriginal(多行), neu2 = cloneH(o2);
    写回库.标记隐藏(neu2.流程框[0].页面[1], true);
    const 包 = run(多行, o2, neu2);
    check("多行的条目隐藏：行注释包不住，块注释连逗号把原文整段包住",
      包 === 多行.replace("        {\n          文件: '原型/B.html'", "        /* {\n          文件: '原型/B.html'").replace("文字: '回' },\n        },", "文字: '回' },\n        }, */") && names(包, 0) === "A,C", 包);
    const o3 = extOriginal(包), neu3 = cloneH(o3);
    写回库.标记隐藏(neu3.流程框[0].页面[1], false);
    check("多行的隐藏条目显示：回到原文一个字节不差", run(包, o3, neu3) === 多行, run(包, o3, neu3));

    const 紧凑 = A.replace(/      页面: \[[\s\S]*?\n      \],/, "      页面: [ { 文件: '原型/A.html', 名称: 'A' }, { 文件: '原型/B.html', 名称: 'B' }, { 文件: '原型/C.html', 名称: 'C' } ],");
    const o4 = extOriginal(紧凑), neu4 = cloneH(o4);
    写回库.标记隐藏(neu4.流程框[0].页面[1], true);
    const 包2 = run(紧凑, o4, neu4);
    check("挤在一行的数组里隐藏：块注释包住那一条，读回来只剩 A、C",
      包2.includes("{ 文件: '原型/A.html', 名称: 'A' }, /* { 文件: '原型/B.html', 名称: 'B' }, */ { 文件: '原型/C.html'") && names(包2, 0) === "A,C", 包2);
    const o5 = extOriginal(包2), neu5 = cloneH(o5);
    写回库.标记隐藏(neu5.流程框[0].页面[1], false);
    check("挤在一行的数组里显示：回到原文", run(包2, o5, neu5) === 紧凑, run(包2, o5, neu5));
  }
  /* 排在最后、没带逗号的条目 */
  {
    const 无逗 = A.replace("        { 文件: '原型/C.html', 名称: 'C' },", "        { 文件: '原型/C.html', 名称: 'C' }");
    const 隐C = 无逗.replace("        { 文件: '原型/C.html', 名称: 'C' }", "        // { 文件: '原型/C.html', 名称: 'C' }");
    const o = extOriginal(隐C), neu = cloneH(o);
    写回库.标记隐藏(neu.流程框[0].页面[2], false);
    check("显示排在最后、没带逗号的条目：不多补逗号，回到原文", run(隐C, o, neu) === 无逗, run(隐C, o, neu));
    const neu2 = cloneH(o);
    写回库.标记隐藏(neu2.流程框[0].页面[2], false);
    neu2.流程框[0].页面.push({ 文件: "原型/E.html", 名称: "E" });
    const t = run(隐C, o, neu2);
    check("显示它并在后面加页：给它补上逗号隔开", names(t, 0) === "A,B,C,E", t);
  }
  /* 手写的、不算条目的注释 */
  {
    const 手写 = A.replace(B行, "        //{ 文件: '原型/B.html', 名称: 'B' }, // 暂时下线");
    const o = extOriginal(手写), neu = cloneH(o);
    写回库.标记隐藏(neu.流程框[0].页面[1], false);
    const t = run(手写, o, neu);
    check("手写的「//{ … }, // 说明」也认：显示后行尾的说明留着", 写回库.隐藏条目(手写).length === 1 && t.includes(B行.replace(" },", " }, // 暂时下线")), t);
    const 杂 = A.replace("        // 第一页前", "        // 示例：{ 文件: '原型/X.html', 名称: 'X' },\n        // { 到: 'A', 文字: '不是页面' },\n        // 第一页前")
      .replace("// A 行尾", "// A 行尾\n        { 文件: '原型/A.html', 名称: 'A', 箭头: '去B' }, // { 文件: '原型/Y.html', 名称: 'Y' },");
    check("带说明文字的、没有 文件 的、挤在行尾的注释：都不算隐藏条目", 写回库.隐藏条目(杂).length === 0, JSON.stringify(写回库.隐藏条目(杂)));
  }
  /* 只认可见条目的调用方（CLI、拼页面）：原文里的隐藏行原样保留 */
  {
    const o = markAll(evalManifest(隐B)), neu = markAll(JSON.parse(JSON.stringify(o)));      /* 只有 A、C */
    check("CLI：原文有隐藏行，不改写回逐字节不变", 写回库.写回(隐B, o, neu).文本 === 隐B);
    neu.流程框[0].页面[0].箭头 = "去C";
    check("CLI：改 A 的箭头只动 A 那一行，隐藏行不碰", run(隐B, o, neu) === 隐B.replace("箭头: '去B' }, // A 行尾", "箭头: '去C' }, // A 行尾"), run(隐B, o, neu));
    const neu2 = markAll(JSON.parse(JSON.stringify(o))), pg = neu2.流程框[0].页面;
    pg.splice(0, 0, pg.splice(1, 1)[0]);                                                /* C 挪到 A 前面 */
    const t = run(隐B, o, neu2), L = t.split("\n"), at = (s) => L.findIndex((l) => l.includes(s));
    check("CLI：调顺序后隐藏行跟在它前面那一页（A）后面", at("C.html'") < at("A.html'") && at("A.html'") < at("// { 文件: '原型/B.html'"), t);
    const neu3 = markAll(JSON.parse(JSON.stringify(o)));
    neu3.流程框[0].页面.splice(0, 1);                                                   /* 删掉 A */
    const t3 = run(隐B, o, neu3);
    check("CLI：删掉隐藏行前面的 A，隐藏行留着", !t3.includes("'A.html'") && t3.includes(B隐) && names(t3, 0) === "C", t3);
    const neu4 = markAll(JSON.parse(JSON.stringify(o)));
    neu4.流程框[0].页面.push({ 文件: "原型/E.html", 名称: "E" });
    const t4 = run(隐B, o, neu4);
    check("CLI：追加新页，隐藏行原位不动", t4.includes(B隐 + "\n        { 文件: '原型/C.html', 名称: 'C' },\n        { 文件: '原型/E.html', 名称: 'E' },"), t4);
  }
  /* 流程框调顺序 */
  {
    const o = markAll(evalManifest(A)), neu = markAll(JSON.parse(JSON.stringify(o)));
    neu.流程框.reverse();
    const want = [
      "/* 头注释 */", "window.画布清单 = {", "  标题: 'T', // 标题行尾", "  流程框: [",
      "    // 框乙", "    {", "      名称: '乙',", "      页面: [", "        { 文件: '原型/D.html', 名称: 'D' },", "      ],", "    },",
      "    // 框甲", "    {", "      名称: '甲',", "      页面: [", "        // 第一页前",
      "        { 文件: '原型/A.html', 名称: 'A', 箭头: '去B' }, // A 行尾", B行, "        { 文件: '原型/C.html', 名称: 'C' },",
      "      ],", "    },", "  ],", "};", "",
    ].join("\n");
    const t = run(A, o, neu);
    check("流程框对调：两框整块搬、框前的注释跟着各自的框走，别的字节不变", t === want, t);
    const o2 = markAll(evalManifest(t)), neu2 = markAll(JSON.parse(JSON.stringify(o2)));
    neu2.流程框.reverse();
    check("流程框再对调回去：回到原文", run(t, o2, neu2) === A, run(t, o2, neu2));

    const o3 = markAll(evalManifest(A)), neu3 = markAll(JSON.parse(JSON.stringify(o3)));
    neu3.流程框.splice(1, 0, { 名称: "丙", 页面: [{ 文件: "原型/F.html", 名称: "F" }] });   /* 甲、丙（新）、乙 */
    neu3.流程框[0].页面.splice(1, 1);
    neu3.流程框[2].名称 = "乙2";
    const t3 = run(A, o3, neu3), L3 = t3.split("\n"), at3 = (s) => L3.findIndex((l) => l.includes(s));
    check("新流程夹在中间 + 删页 + 改框名：一次写回全落盘、顺序对",
      evalManifest(t3).流程框.map((f) => f.名称).join() === "甲,丙,乙2" && names(t3, 0) === "A,C" && at3("// 框乙") < at3("名称: '乙2'") && at3("名称: '丙'") < at3("// 框乙"), t3);

    const o4 = markAll(evalManifest(A)), neu4 = markAll(JSON.parse(JSON.stringify(o4)));
    neu4.流程框.splice(0, 1);
    neu4.流程框.splice(0, 0, { 名称: "丙", 页面: [] });                                  /* 删了甲，新框丙排在乙前面 */
    const t4 = run(A, o4, neu4);
    check("删一个框 + 新框排在剩下的旧框前面", evalManifest(t4).流程框.map((f) => f.名称).join() === "丙,乙" && t4.includes("// 框乙"), t4);
  }
  /* CRLF */
  {
    const C = A.replace(/\n/g, "\r\n"), 隐C = 隐B.replace(/\n/g, "\r\n");
    const o = extOriginal(C), neu = cloneH(o);
    写回库.标记隐藏(neu.流程框[0].页面[1], true);
    const t = run(C, o, neu);
    check("CRLF：隐藏只动行首，换行符不变", t === 隐C, JSON.stringify(t.slice(170, 300)));
    const o2 = extOriginal(t), neu2 = cloneH(o2);
    写回库.标记隐藏(neu2.流程框[0].页面[1], false);
    check("CRLF：显示回去一个字节不差", run(t, o2, neu2) === C, run(t, o2, neu2));
    const o3 = markAll(evalManifest(C)), neu3 = markAll(JSON.parse(JSON.stringify(o3)));
    neu3.流程框.reverse();
    const t3 = run(C, o3, neu3);
    check("CRLF：流程框对调后换行符不变", !t3.replace(/\r\n/g, "").includes("\n") && evalManifest(t3).流程框[0].名称 === "乙", t3);
  }
  /* 挤在一行的流程框：调不了就报错，不留半份 */
  {
    const compact = "window.画布清单 = {\n  流程框: [ { 名称: '甲', 页面: [] }, { 名称: '乙', 页面: [] } ],\n};\n";
    const o = markAll(evalManifest(compact)), neu = markAll(JSON.parse(JSON.stringify(o)));
    neu.流程框.reverse();
    const r = 写回库.写回(compact, o, neu);
    check("挤在一行的流程框调顺序：报错、不给半份结果", !r.ok && /各占一行/.test(r.错误), JSON.stringify(r));
    check("挤在一行的流程框不改：照旧能写回", 写回库.写回(compact, o, markAll(JSON.parse(JSON.stringify(o)))).文本 === compact);
  }
}
async function saveAndWait(page) {
  try {
    const [resp] = await Promise.all([page.waitForResponse((r) => r.url().includes("/api/canvas/save"), { timeout: 20000 }), page.click("#btnSave")]);
    return resp.json();
  } catch (err) {
    console.log("保存调试：status =", await page.locator("#status").textContent(),
      "｜ lint =", (await page.locator("#lint").textContent()).trim().slice(0, 240),
      "｜ saveState =", await page.locator("#saveState").textContent());
    throw err;
  }
}
/* 模拟真实拖拽：dragstart → dragover（带落点坐标）→ drop */
async function simulateDrag(page, sourceSel, targetSel, where) {
  await page.evaluate(({ sourceSel, targetSel, where }) => {
    const src = document.querySelector(sourceSel), target = document.querySelector(targetSel);
    if (!src || !target) throw new Error("找不到拖拽源或目标：" + sourceSel + " / " + targetSel);
    const dt = new DataTransfer();
    src.dispatchEvent(new DragEvent("dragstart", { bubbles: true, cancelable: true, dataTransfer: dt }));
    const rect = target.getBoundingClientRect();
    const y = where === "top" ? rect.top + 4 : rect.bottom - 4;
    const opts = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: rect.left + 20, clientY: y };
    target.dispatchEvent(new DragEvent("dragenter", opts));
    target.dispatchEvent(new DragEvent("dragover", opts));
    target.dispatchEvent(new DragEvent("drop", opts));
    src.dispatchEvent(new DragEvent("dragend", { bubbles: true, cancelable: true, dataTransfer: dt }));
  }, { sourceSel, targetSel, where });
  await sleep(450);
}
const stepNames = (page) => page.evaluate(() => Array.from(document.querySelectorAll("#stepList .step .step__title .t")).map((x) => x.textContent));

async function main() {
  const src = path.resolve(__dirname, "../corpus/notes-demo");
  unitWriteBackChecks();
  unitHiddenChecks();
  if (process.argv.includes("--unit-only")) {
    const bad = results.filter((r) => !r.ok);
    console.log("\n写回器单元检查 " + results.length + " 条，失败 " + bad.length);
    process.exit(bad.length ? 1 : 0);
  }

  fs.rmSync(WORK, { recursive: true, force: true }); copyTree(src, WORK);
  const manifestFile = path.join(WORK, "页面清单.js");
  let fixture = fs.readFileSync(manifestFile, "utf8");
  const 未改行 = fixture.split(/\r?\n/).find((l) => l.includes("N-详情.html"));
  fixture = fixture.replace("  标题: '含笔记语料',", "  标题: '含笔记语料', // 标题行尾-保留\n  /* 顶层独立-保留 */");
  fixture = fixture.replace("      名称: '示例流程',", "      // 流程框说明-保留\n      名称: '示例流程',");
  fs.writeFileSync(manifestFile, fixture, "utf8");

  const { proc, url } = await startService(WORK);
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await (await browser.newContext({ viewport: { width: 1800, height: 1000 } })).newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));
    await page.goto(url + "/资源/拼装台.html", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#stepList .step", { timeout: 15000 });
    await sleep(600);

    check("页面库列出项目里的页面（竖排，可点击 / 可拖）",
      (await page.locator("#library .lib-item").count()) >= 2 && await page.locator("#library .lib-item").first().getAttribute("draggable") === "true");
    check("流程用步骤列表展示（没有卡片画板）", (await page.locator("#stepList .step").count()) >= 2 && (await page.locator(".mf-card").count()) === 0);
    const flowBox = await page.locator("#flowPane").boundingBox();
    check("流程列宽度紧凑（≤ 460px，不再撑宽整屏）", !!flowBox && flowBox.width <= 460, flowBox && flowBox.width);
    check("存在拖拽手柄与步骤之间连线文字按钮",
      (await page.locator("#stepList .step .step__grip").count()) >= 2 && (await page.locator("#stepList .step-after__btn").count()) >= 1);

    /* ① 选中一个步骤：右侧出现设置，下拉带「中文 · 原始名」 */
    await page.locator("#stepList .step").first().click();
    check("点步骤选中并显示设置面板", await page.locator("#pageEditor").isVisible());
    const fileOpts = await page.locator("#fFile option").allTextContents();
    check("页面下拉同时写中文名与原始文件名", fileOpts.length >= 2 && fileOpts.every((t) => t.includes(" · ")) && fileOpts.some((t) => t.includes("原型/") || t.includes("示例")), fileOpts.join(" | "));
    const anchorOpts = await page.locator("#fAnchor option").allTextContents();
    check("对齐目标下拉：本框画布名（编号 名字），只列当前虚线框", anchorOpts.length >= 2 && anchorOpts.some((t) => /^\d/.test(t) && t.includes("示例页A")) && !anchorOpts.some((t) => t.includes("N-首页")),
      anchorOpts.join(" | "));
    await page.fill("#fArrow", "点击进入下一页（保留注释）");
    await page.keyboard.press("Tab");

    /* ② 新建流程（对话框）+ 页面库加页 + 分支 */
    await page.click("#btnCanvasSettings");
    await page.click("#btnAddFrame");
    await page.waitForSelector(".wb-dialog input", { timeout: 5000 });
    await page.fill(".wb-dialog input", "验收流程");
    await page.click('.wb-dialog [data-act="ok"]');
    await sleep(300);
    check("新建流程后成为当前流程（流程标签增为 4 条）", (await page.locator("#flowTabs .flow-tab").count()) === 4, await page.locator("#flowTabs .flow-tab").count());
    /* 新建的流程还没有步骤：预览里它的虚线框排在已有各框下方，不和任何一个框重叠
       （2.3.5 之前的引擎给没有卡的框拿前面各框的卡来算，整框叠在第一个框上） */
    await page.waitForFunction(() => {
      const d = document.getElementById("preview").contentDocument;
      return d && Array.from(d.querySelectorAll("#world .group-frame-title")).some((el) => el.textContent.includes("验收流程"));
    }, null, { timeout: 15000 }).catch(() => {});
    const emptyBox = await page.evaluate(() => {
      const d = document.getElementById("preview").contentDocument;
      const all = Array.from(d.querySelectorAll("#world .group-frame")).map((el) => ({
        t: el.querySelector(".group-frame-title").textContent, y: parseFloat(el.style.top), h: el.offsetHeight,
      }));
      const mine = all.find((f) => f.t.includes("验收流程"));
      return { count: all.length, mine, others: all.filter((f) => f !== mine) };
    });
    check("新建流程后预览里多出一个虚线框、排在已有各框下方（不重叠）",
      !!emptyBox.mine && emptyBox.count === 4 && emptyBox.others.every((f) => emptyBox.mine.y >= f.y + f.h),
      JSON.stringify(emptyBox).slice(0, 220));
    await page.locator("#library .lib-item").nth(1).locator(".lib-item__add").click();
    await sleep(350);
    check("从页面库点一下即可加入当前流程", (await page.locator("#stepList .step").count()) === 1, (await page.locator("#stepList .step").count()));
    await page.fill("#fArrow", "去验收");
    await page.keyboard.press("Tab");

    /* ③ 自动预览（不写盘） */
    const beforeText = fs.readFileSync(manifestFile, "utf8");
    await page.waitForFunction(() => document.getElementById("previewBadge").textContent.includes("已显示最新修改"), null, { timeout: 15000 }).catch(() => {});
    const previewCards = await page.evaluate(() => {
      const w = document.getElementById("preview").contentWindow;
      return w && w.document ? w.document.querySelectorAll('#world .canvas-el[id^="page-"]').length : 0;
    });
    check("修改后自动刷新预览（不写盘）", previewCards > 0 && fs.readFileSync(manifestFile, "utf8") === beforeText,
      "预览卡片 " + previewCards + " / " + (await page.locator("#previewBadge").textContent()));

    /* ④ 添加分支：下拉只列本流程页面（虚线框过滤）；此时流程里只有 1 步，可选项只有自己（禁用） */
    await page.click("#btnAddBranch");
    await sleep(200);
    const branchOpts = await page.locator("#branchList select").first().locator("option").allTextContents();
    check("分支目标下拉只列本流程页面（虚线框过滤）", branchOpts.length === 2 && branchOpts[1].includes("就是这一页"), branchOpts.join(" | "));

    /* ⑤ 拖拽排序 + 从页面库拖入（列表交互） */
    await page.locator("#library .lib-item").nth(2).locator(".lib-item__add").click();
    await sleep(350);
    let names = await stepNames(page);
    check("新页追加在流程末尾（共 2 步）", names.length === 2, names.join(" → "));
    const beforeDrag = names.slice();
    await simulateDrag(page, "#library .lib-item:nth-child(3)", "#stepList .step-item:nth-of-type(1) .step", "top");
    names = await stepNames(page);
    check("从页面库拖进列表可在落点插入第 1 步", names.length === 3 && names[1] === beforeDrag[0] && names[2] === beforeDrag[1], beforeDrag.join(" → ") + " ｜ " + names.join(" → "));
    /* 拖步骤本身换顺序：把第 2 步拖到第 3 步下面 */
    const beforeReorder = names.slice();
    await simulateDrag(page, "#stepList .step-item:nth-of-type(2) .step", "#stepList .step-item:nth-of-type(3) .step", "bottom");
    const names2 = await stepNames(page);
    check("拖动步骤可调整先后顺序", names2.length === 3 && names2[0] === beforeReorder[0] && names2[1] === beforeReorder[2] && names2[2] === beforeReorder[1], beforeReorder.join(" → ") + " ｜ " + names2.join(" → "));
    await page.click("#btnUndo"); await sleep(400);
    const names3 = await stepNames(page);
    check("撤销可还原拖动前的顺序", JSON.stringify(names3) === JSON.stringify(beforeReorder), names3.join(" → "));

    /* ④b 分支去向选定（美化下拉交互）：先选中带着分支的那一步，再选去向。
       本框里 N-状态页 有两份（本测试故意重复加），所以目标写法会落到画布编号兜底 */
    await page.locator("#stepList .step").nth(1).click();
    await sleep(300);
    await page.locator("#branchList .wb-select__btn").first().click();
    await sleep(200);
    await page.locator(".wb-select__pop:not([hidden]) .wb-select__opt").nth(1).click();
    await sleep(300);
    check("分支去向选定后步骤列表出现分支小标签", (await page.locator("#stepList .step-branch").count()) === 1 && (await page.locator("#stepList .step-branch").first().textContent()).includes("N-状态页"), (await page.locator("#stepList .step-branch").first().textContent()));

    /* ④c 开关（分支的「虚线：系统自动」）：设置面板滚过之后点它，页面下方不能多出空白。
       开关里藏着的 checkbox 是绝对定位，包含块得是开关自己：往上找不到已定位的祖先时包含块是整个文档——
       面板滚动它不跟着走、也不被面板裁掉，停在原地把文档撑高；点开关时浏览器聚焦它再滚进视口，窗口就被滚到空白上 */
    const 开关位置 = await page.evaluate(() => {
      const insp = document.getElementById("inspector"), sw = document.querySelector("#branchList .wb-switch");
      sw.scrollIntoView({ block: "center" });
      const l = sw.getBoundingClientRect(), i = sw.querySelector("input").getBoundingClientRect();   /* 修好时 checkbox 垂直居中在开关里 */
      return { 滚过: insp.scrollTop, 贴着: i.top >= l.top - 1 && i.bottom <= l.bottom + 1 && i.left >= l.left - 1 && i.right <= l.right + 1, 偏移: Math.round(i.top - l.top) };
    });
    check("设置面板滚过之后，开关里的 checkbox 还贴在开关上", 开关位置.滚过 > 0 && 开关位置.贴着, JSON.stringify(开关位置));
    await page.setViewportSize({ width: 1800, height: 560 });   /* 矮窗口（笔记本开了缩放就是这样）：藏着的 checkbox 更容易落到视口外 */
    await sleep(250);
    await page.locator("#branchList .wb-switch__text").first().click();
    await sleep(300);
    const 空白 = await page.evaluate(() => ({ 高: document.documentElement.scrollHeight, 视口: innerHeight, 滚动: scrollY, 开: document.querySelector("#branchList .wb-switch input").checked }));
    check("点分支的「虚线：系统自动」开关：切换生效、窗口没滚、页面下方没有空白", 空白.开 === true && 空白.滚动 === 0 && 空白.高 <= 空白.视口, JSON.stringify(空白));
    await page.setViewportSize({ width: 1800, height: 1000 });
    await sleep(250);

    /* ⑥ 保存落盘：注释保留 + 连续保存不重复追加 */
    const saveResp = await saveAndWait(page);
    await page.waitForFunction(() => document.getElementById("status").textContent.includes("已保存"), null, { timeout: 20000 }).catch(() => {});
    const savedText = fs.readFileSync(manifestFile, "utf8");
    check("保存落盘：清单含验收流程、新页与连线文字", saveResp.ok === true && savedText.includes("验收流程") && savedText.includes("去验收") && savedText.includes("（保留注释）"), saveResp.错误 || savedText.slice(0, 200));
    check("GUI 写回：原有注释与行尾注释全部保留",
      ["标题行尾", "顶层独立", "流程框说明"].every((m) => savedText.includes(m + "-保留")) && savedText.includes("点击进入下一页（保留注释）"), savedText.slice(0, 300));
    if (未改行) check("GUI 写回：未修改的页保持原行", savedText.split(/\r?\n/).includes(未改行));
    await page.fill("#fArrow", "去验收二次"); await page.keyboard.press("Tab");
    const saveResp2 = await saveAndWait(page);
    const savedText2 = fs.readFileSync(manifestFile, "utf8");
    const 出现次数 = (hay, needle) => hay.split(needle).length - 1;
    check("连续保存：新流程只出现一次（无重复追加）", saveResp2.ok === true && 出现次数(savedText2, "名称: '验收流程'") === 1 && savedText2.includes("去验收二次"), savedText2.slice(0, 200));

    /* ⑦ 画布打开：新流程在 */
    await page.goto(url + "/index.html", { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => Array.from(document.querySelectorAll("#world .group-frame-title")).some((el) => el.textContent.includes("验收流程")), null, { timeout: 15000 }).catch(() => {});
    const frames = await page.evaluate(() => Array.from(document.querySelectorAll("#world .group-frame-title")).map((el) => el.textContent));
    check("画布出现验收流程", frames.some((t) => t.includes("验收流程")), frames.join(" | "));

    /* ⑦b 隐藏 / 显示步骤（2.3.6）：隐藏 = 清单里把那一行注释掉。列表里变灰留着、预览里没有、
       落盘是注释掉的一行（别的字节不动）、重新打开读回来还在；指向它的分支是提醒不拦保存 */
    await page.goto(url + "/资源/拼装台.html", { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => document.querySelectorAll("#stepList .step").length >= 2, null, { timeout: 15000 });
    const 未改清单 = fs.readFileSync(manifestFile, "utf8");                       /* 隐藏之前的文件 */
    const 预览卡数 = () => page.evaluate(() => document.getElementById("preview").contentDocument.querySelectorAll('#world .canvas-el[id^="page-"]').length);
    await page.locator("#flowTabs .flow-tab").nth(1).click();
    await page.waitForFunction(() => document.getElementById("previewBadge").textContent.includes("已显示最新修改"), null, { timeout: 15000 }).catch(() => {});
    const 卡数前 = await 预览卡数(), 详情行 = 未改清单.split(/\r?\n/).find((l) => l.includes("N-详情.html"));
    check("隐藏之前：第 2 条流程 4 步，文件里 N-详情 是没注释的一行", (await page.locator("#stepList .step").count()) === 4 && !!详情行 && !详情行.includes("//"), 详情行);
    await page.locator("#stepList .step-item:nth-of-type(2) .step__tool--toggle").click();
    await sleep(250);
    const 隐藏行 = page.locator("#stepList .step-item:nth-of-type(2) .step");
    check("点眼睛隐藏：这一步变灰带「已隐藏」，列表里还在（还是 4 步）",
      ((await 隐藏行.getAttribute("class")) || "").includes("is-hidden") && (await 隐藏行.locator(".badge--hidden").textContent()) === "已隐藏" && (await page.locator("#stepList .step").count()) === 4,
      await 隐藏行.getAttribute("class"));
    check("隐藏后：流程概况和流程标签都写明有一步隐藏", (await page.locator("#flowSummary").textContent()).includes("其中 1 步隐藏") && (await page.locator("#flowTabs .flow-tab__n").nth(1).textContent()) === "3",
      (await page.locator("#flowSummary").textContent()) + " ｜ " + (await page.locator("#flowTabs .flow-tab__n").nth(1).textContent()));
    await page.waitForFunction(() => document.getElementById("previewBadge").textContent.includes("已显示最新修改"), null, { timeout: 15000 }).catch(() => {});
    check("隐藏后：预览里少了这一张卡，文件还没动", (await 预览卡数()) === 卡数前 - 1 && fs.readFileSync(manifestFile, "utf8") === 未改清单, "卡数 " + 卡数前 + " → " + (await 预览卡数()));
    const 存隐藏 = await saveAndWait(page), 隐藏后文件 = fs.readFileSync(manifestFile, "utf8");
    const 去掉详情 = (t) => t.split(/\r?\n/).filter((l) => !l.includes("N-详情.html")).join("\n");
    check("保存：N-详情 那一行变成注释掉的，别的行一个字节不动",
      存隐藏.ok === true && 隐藏后文件.includes(详情行.replace(/^(\s*)\{/, "$1// {")) && 去掉详情(隐藏后文件) === 去掉详情(未改清单),
      隐藏后文件.split(/\r?\n/).filter((l) => l.includes("N-详情")).join(" | "));
    check("保存后的清单里第 2 条流程只剩 3 页", evalManifest(隐藏后文件).流程框[1].页面.map((p) => p.名称).join() === "N-首页,N-编辑,N-声明页", evalManifest(隐藏后文件).流程框[1].页面.map((p) => p.名称).join());
    await page.goto(url + "/index.html", { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => !!window.画布清单, null, { timeout: 10000 });
    check("画布读到的清单里没有这一页", await page.evaluate(() => window.画布清单.流程框[1].页面.map((p) => p.名称).join()) === "N-首页,N-编辑,N-声明页");
    await page.goto(url + "/资源/拼装台.html", { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => document.querySelectorAll("#stepList .step").length >= 2 && document.getElementById("status").textContent.includes("隐藏着"), null, { timeout: 15000 }).catch(() => {});
    await page.locator("#flowTabs .flow-tab").nth(1).click();
    await sleep(300);
    const 读回 = page.locator("#stepList .step-item:nth-of-type(2) .step");
    check("重新打开：注释掉的那一行读回来还是隐藏的一步（眼睛按钮变成「显示」）",
      ((await 读回.getAttribute("class")) || "").includes("is-hidden") && ((await 读回.locator(".step__tool--toggle").getAttribute("title")) || "").startsWith("显示") && (await page.locator("#status").textContent()).includes("有 1 步隐藏着"),
      await page.locator("#status").textContent());
    await 读回.click();
    await sleep(300);
    check("选中隐藏的一步：右侧有说明、按钮是「显示」", await page.locator("#hiddenNote").isVisible() && (await page.locator("#btnToggleHidden").textContent()) === "显示" && (await page.locator("#selectedPagePath").textContent()).includes("已隐藏"),
      (await page.locator("#selectedPagePath").textContent()) + " ｜ " + (await page.locator("#btnToggleHidden").textContent()));
    await page.locator("#stepList .step").nth(0).click();
    await sleep(300);
    const 对齐选项 = await page.locator("#fAnchor option").allTextContents();
    check("目标下拉不列隐藏的步骤（N-详情 不在对齐目标里，别的都在）", 对齐选项.some((t) => t.includes("N-编辑")) && !对齐选项.some((t) => t.includes("N-详情")), 对齐选项.join(" | "));
    await page.click("#btnAddBranch");
    await sleep(200);
    await page.locator("#branchList .wb-select__btn").first().click();
    await sleep(200);
    await page.locator(".wb-select__pop:not([hidden]) .wb-select__opt", { hasText: "N-编辑" }).first().click();
    await sleep(250);
    await page.locator("#stepList .step-item:nth-of-type(3) .step__tool--toggle").click();        /* N-编辑 是第 3 步 */
    await sleep(300);
    const 提醒 = await page.locator("#lint .warn").allTextContents();
    check("分支指向隐藏的步骤：流程检查里是提醒、不拦保存，小标签标着「已隐藏」",
      提醒.length === 1 && 提醒[0].includes("已隐藏") && (await page.locator("#lint .err").count()) === 0 && (await page.locator("#lint .ok").textContent()).includes("可以保存") &&
      (await page.locator("#stepList .step-branch").first().textContent()).includes("（已隐藏）"), 提醒.join(" | ") + " ｜ " + (await page.locator("#lint").textContent()));
    await page.click("#btnUndo");
    await sleep(400);
    check("撤销：N-编辑 回来了、提醒消失", !((await page.locator("#stepList .step-item:nth-of-type(3) .step").getAttribute("class")) || "").includes("is-hidden") && (await page.locator("#lint .warn").count()) === 0);
    await page.locator("#stepList .step-item:nth-of-type(2) .step__tool--toggle").click();         /* 显示 N-详情 */
    await sleep(250);
    await page.locator("#stepList .step").nth(0).click();
    await sleep(300);
    await page.locator("#branchList .text-btn--danger").first().click();                           /* 删掉刚加的分支 */
    await sleep(250);
    check("都显示回来、分支删掉：没有隐藏的步骤、流程检查通过", (await page.locator("#stepList .step.is-hidden").count()) === 0 && (await page.locator("#lint .ok").textContent()).includes("放心保存"));
    const 存回来 = await saveAndWait(page);
    check("保存：文件回到隐藏之前的样子，一个字节不差", 存回来.ok === true && fs.readFileSync(manifestFile, "utf8") === 未改清单);

    /* ⑦c 流程上移 / 下移（2.3.6）：标签顺序跟着变、到头变灰；挪动后再改一步、连着撤销，来源标记不串；落盘整块搬、注释跟着框走 */
    await page.click("#btnCanvasSettings");
    await sleep(200);
    const 标签 = () => page.evaluate(() => Array.from(document.querySelectorAll("#flowTabs .flow-tab__name")).map((x) => x.textContent));
    check("第 2 条流程：上移 / 下移都能点", (await page.locator("#btnFrameUp").isDisabled()) === false && (await page.locator("#btnFrameDown").isDisabled()) === false);
    await page.click("#btnFrameUp");
    await sleep(250);
    check("点上移：这条流程排到第 1 位、成了当前流程，上移按钮变灰", (await 标签())[0] === "笔记主流程" && (await page.locator("#flowTabs .flow-tab.active .flow-tab__name").textContent()) === "笔记主流程" &&
      (await page.locator("#btnFrameUp").isDisabled()) === true && (await page.locator("#btnFrameDown").isDisabled()) === false, (await 标签()).join(" | "));
    await page.click("#btnFrameDown");
    await sleep(250);
    check("点下移：回到第 2 位", (await 标签())[1] === "笔记主流程", (await 标签()).join(" | "));
    await page.click("#btnFrameUp");
    await sleep(200);
    await page.locator("#stepList .step").nth(0).click();
    await page.fill("#fName", "临时改名");
    await page.keyboard.press("Tab");
    await sleep(250);
    await page.locator("#stepList .step").nth(0).click();                /* 焦点从输入框挪回列表，Ctrl+Z 才生效 */
    await page.keyboard.press("Control+z");
    await sleep(400);
    await page.locator("#stepList .step").nth(0).click();
    await page.keyboard.press("Control+z");
    await sleep(400);
    check("挪动后再改名、连着撤销两次：流程顺序还原、仍是当前流程", (await 标签())[1] === "笔记主流程" && (await page.locator("#flowTabs .flow-tab.active .flow-tab__name").textContent()) === "笔记主流程", (await 标签()).join(" | "));
    check("撤销后这一步的名字没串", (await stepNames(page))[0] === "N-首页", (await stepNames(page)).join(" → "));
    await page.click("#btnCanvasSettings");
    await page.click("#btnFrameUp");
    await sleep(250);
    const 存挪动 = await saveAndWait(page), 挪动后 = fs.readFileSync(manifestFile, "utf8"), 挪清单 = evalManifest(挪动后);
    const L挪 = 挪动后.split(/\r?\n/), 位 = (s) => L挪.findIndex((l) => l.includes(s));
    check("保存：流程框整块换了位置，框里的页原样跟着",
      存挪动.ok === true && 挪清单.流程框.map((f) => f.名称).join() === "笔记主流程,示例流程,笔记状态与手机,验收流程" &&
        JSON.stringify(挪清单.流程框[0].页面) === JSON.stringify(evalManifest(未改清单).流程框[1].页面) && JSON.stringify(挪清单.流程框[1].页面) === JSON.stringify(evalManifest(未改清单).流程框[0].页面),
      挪清单.流程框.map((f) => f.名称).join());
    check("保存：框前的注释跟着各自的框走，顶层注释不动", 位("名称: '笔记主流程'") < 位("流程框说明-保留") && 位("流程框说明-保留") < 位("名称: '示例流程'") &&
      ["标题行尾-保留", "顶层独立-保留"].every((m) => 挪动后.includes(m)), 挪动后.slice(0, 420));
    await page.goto(url + "/index.html", { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => Array.from(document.querySelectorAll("#world .group-frame-title")).some((el) => el.textContent.includes("验收流程")), null, { timeout: 15000 }).catch(() => {});
    const 框序 = await page.evaluate(() => Array.from(document.querySelectorAll("#world .group-frame-title")).map((el) => el.textContent));
    check("画布上虚线框的顺序跟着变（笔记主流程排到最上面）", 框序[0].includes("笔记主流程"), 框序.join(" | "));
    await page.goto(url + "/资源/拼装台.html", { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => document.querySelectorAll("#stepList .step").length >= 2, null, { timeout: 15000 });
    await page.click("#btnCanvasSettings");
    await sleep(200);
    check("排在最上面的流程：上移变灰", (await page.locator("#btnFrameUp").isDisabled()) === true && (await 标签())[0] === "笔记主流程");
    await page.click("#btnFrameDown");
    await sleep(250);
    const 存挪回 = await saveAndWait(page);
    check("再下移、保存：文件回到原来的顺序，一个字节不差", 存挪回.ok === true && fs.readFileSync(manifestFile, "utf8") === 未改清单);

    /* ⑧ 尖括号被拦 */
    await page.goto(url + "/资源/拼装台.html", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#stepList .step", { timeout: 15000 });
    const framesBefore = await page.locator("#flowTabs .flow-tab").count();
    await page.fill("#frameName", "坏<框>");
    await page.click("#btnAddFrame");
    await page.waitForSelector(".wb-dialog input", { timeout: 5000 });
    await page.fill(".wb-dialog input", "坏<框>");
    await page.click('.wb-dialog [data-act="ok"]');
    await sleep(300);
    const dialogErr = await page.locator(".wb-dialog .wb-field__error").textContent();
    check("尖括号流程名被拦截", dialogErr.includes("尖括号") && (await page.locator("#flowTabs .flow-tab").count()) === framesBefore, dialogErr);
    await page.keyboard.press("Escape");

    /* ⑨ 状态选择：声明页 = 状态下拉；HTML 页 = 状态参数输入；目标下拉只列本框（换一条流程再验一次） */
    await page.locator("#flowTabs .flow-tab").nth(1).click();
    await sleep(400);
    await page.locator("#stepList .step").nth(3).click();   /* N-声明页.page.js（有 状态: done） */
    await sleep(600);
    check("声明页显示状态下拉并认出已有状态", await page.locator("#fieldScene").isVisible() && (await page.locator("#fScene option").allTextContents()).some((t) => t.includes("状态：done")));
    const anchorOpts2 = await page.locator("#fAnchor option").allTextContents();
    check("对齐目标只列本流程（换条流程再验虚线框过滤）", anchorOpts2.some((t) => t.includes("N-首页")) && !anchorOpts2.some((t) => t.includes("N-手机") || t.includes("示例页A")), anchorOpts2.join(" | "));
    await page.locator("#stepList .step").nth(0).click();   /* N-首页.html */
    await sleep(500);
    check("HTML 页也有状态入口：状态参数输入框", await page.locator("#fieldScene").isVisible() && await page.locator("#sceneInput").isVisible());

    check("下载清单按钮存在（无本地服务时的兜底）", (await page.locator("#btnDownload").count()) === 1);
    check("全程无未捕获错误", errors.length === 0, errors.slice(0, 3).join("；"));
  } finally {
    await browser.close().catch(() => {});
    proc.kill();
  }
  const failed = results.filter((r) => !r.ok);
  console.log("\n合计 " + results.length + " 条，通过 " + (results.length - failed.length) + "，失败 " + failed.length);
  process.exit(failed.length ? 1 : 0);
}
main().catch((err) => { console.error(err); process.exit(1); });
