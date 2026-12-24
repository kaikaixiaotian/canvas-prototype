/* 同步索引的主体（2.3 从 scripts/legacy/sync-index.js 搬进 lib，输出和写出的文件一字不变）：
   扫描项目里的原型页和标注页，把名称、尺寸、状态、组件依赖、内容指纹等能自动得到的信息汇总成
   「页面索引.js」，给画布引擎和截图脚本用；顺带核对 页面清单.js，并在项目有 原型\图标\、原型\组件\ 时
   维护 图标登记表（图标.js）和 组件清单.md。还会同步两样笔记区的东西（解析、校验规则在 notes.js）：
     1. 笔记/笔记清单.js：扫描 笔记\<页面名>\*.md 生成；笔记/ 目录不存在也生成一份空的，
        老项目升级后画布读它不会 404。笔记的错误算【问题】但不改退出码（体检里才算错误）。
     2. 项目根的启动器：主形式 <文件夹名>.vbs，机器上没有 WScript 或被禁用时回退 <文件夹名>.bat；
        只在文件不存在或内容是本脚本生成时才写，规则见 launcher.js。非 Windows 不生成。模板目录也生成。
   两个入口（都不读命令行参数、不退出进程；入口 scripts/sync-index.js 打印 行、按 code 退出）：
     sync(项目根, { quiet })     上面这些（1.x 同步）          → { code, stderr?, 行: [String] }
     syncIndex(项目根, { quiet }) sync 之后再补双轨产物（2.0 那一层，以前在 scripts/sync-index.js 里）：
                                  .page.js 声明式页面的尺寸与指纹补进 页面索引.js（与 HTML 页同构）、
                                  组件机读登记表 原型/组件/公共/登记表.js（声明页渲染器按它加载组件）。
   不执行项目里的任何文件：页面索引.js、页面清单.js、页面改动.js 都用模板里的对象字面量解析器读成数据。
   指纹算法（截图脚本按它判断页面内容变没变）：
     1. 逐个取内容：页面文件本身；「组件」列表里实际存在的每个文件；
        存在 原型\组件\公共\图标.js 且页面用了 data-icon 时，图标.js 也算一个；
        标注页则是标注文件本身 + 共享的 资源\标注渲染.js、资源\标注样式.css（存在才算；
        更早项目里同目录的 标注引擎.js、标注样式.css 也认）。
     2. 按路径排序（页面文件排第一，路径相对项目根、正斜杠分隔），
        把每个「路径\0文件sha1\n」依次拼接成一段文本，对这段文本再算一次 sha1，
        取 40 位十六进制，就是这一页的指纹。 */
"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const core = require("./core.js");
const notesLib = require("./notes.js");
const launcher = require("./launcher.js");
const jsObject = require("./js-object.js");
const { writeAtomic } = require("./atomic-write.js");
const { readIndexText } = require("./index-file.js");

/* 相对路径 → 绝对路径，并保证没跑出 base（base 先规范化，正反斜杠都认） */
function inside(base, rel) {
  const root = path.resolve(base);
  const abs = path.resolve(root, rel);
  if (abs !== root && !abs.startsWith(root + path.sep)) throw new Error("路径跑出目录之外：" + rel);
  return abs;
}

/* ---------- 主体 ---------- */

function sync(ROOT, opts) {
  const QUIET = !!(opts && opts.quiet);
  const ctx = { out: [], problems: [], notes: [], generated: [] };   /* say / 问题 / 提示 / 已生成 */
  const say = (line) => { if (!QUIET) ctx.out.push(line); };

  if (!fs.existsSync(path.join(ROOT, "index.html"))) {
    return { code: 1, stderr: true, 行: ["这个文件夹里没有 index.html，不是画布项目：" + ROOT] };
  }

  /* ---------- 1. 扫描页面 ---------- */
  const scan = core.scanProject(ROOT);
  const 实测 = core.read实测尺寸(ROOT);
  for (const n of scan.notes) ctx.notes.push(n);

  /* ---------- 2. 图标登记表（要先做：页面指纹会用到 图标.js） ---------- */
  syncIcons(ROOT, ctx);

  /* ---------- 3. 解析页面、算指纹 ---------- */
  const 页面记录 = [];
  for (const page of scan.pages) {
    const parsed = core.parsePage(ROOT, page.文件, 实测);
    const 指纹 = core.pageFingerprint(ROOT, page.文件, parsed);
    页面记录.push({ 文件: page.文件, parsed, 指纹 });
    for (const miss of parsed.缺失组件) {
      ctx.problems.push("页面 " + page.文件 + " 引用的组件文件在磁盘上不存在：" + miss);
    }
    /* 多处尺寸声明互相矛盾时：取第一处（parsePage 已按它取值），提示一句 */
    const 全部 = parsed.尺寸声明.filter((d) => d.宽 && d.高);
    const 不同 = [];
    const seenPair = new Set();
    for (const d of 全部) {
      const key = d.宽 + "x" + d.高;
      if (!seenPair.has(key)) { seenPair.add(key); 不同.push(d.来源 + " " + d.宽 + "×" + d.高); }
    }
    if (不同.length > 1) {
      ctx.notes.push("页面 " + page.文件 + " 有多处不一致的尺寸声明（" + 不同.join("、") + "），已取第一处 " +
        parsed.尺寸.宽 + "×" + parsed.尺寸.高 + "。");
    }
  }
  const 标注记录 = scan.annotations.map((a) => ({
    文件: a.文件,
    指纹: core.parseAnnotation(ROOT, a.文件, 实测),
  }));
  /* 用户改动数（2.3）：项目根 页面改动.js 是拼页面保存时记的，按文件数还在生效的条数，画布据此给改过的卡打标记 */
  const 改动记录 = 改动表(ROOT, ctx);

  /* ---------- 4. 写 页面索引.js ---------- */
  const indexPath = path.join(ROOT, "页面索引.js");
  const build = (ts) => buildIndexContent(ts, 页面记录, 标注记录, 改动记录);
  const old = core.readText(indexPath);
  let 写了 = true;
  if (old !== null) {
    const m = old.match(/生成时间: "([^"]+)"/);
    if (m && build(m[1]) === old) 写了 = false;
  }
  if (写了) {
    const ts = timestamp();
    core.writeIfChanged(indexPath, build(ts));
    ctx.generated.push("页面索引.js（原型 " + 页面记录.length + " 页、标注 " + 标注记录.length + " 条）");
  } else {
    ctx.generated.push("页面索引.js（内容没变，未重写）");
  }

  /* ---------- 4b. 同步笔记清单（笔记/ 不存在也生成一份空的，画布读它不会 404） ---------- */
  const 笔记条数 = syncNotes(ROOT, scan, ctx);

  /* ---------- 4c. 同步启动器（主形式 <文件夹名>.vbs，回退 .bat；模板目录也生成） ---------- */
  launcher.syncLauncher(ROOT, ctx);

  /* ---------- 5. 组件清单 ---------- */
  if (fs.existsSync(path.join(ROOT, "原型", "组件"))) {
    writeComponentCatalog(ROOT, 页面记录, ctx);
  }

  /* ---------- 6. 清单核对 ---------- */
  const manifest = core.extractManifestRefs(ROOT);
  let 清单引用 = 0, 缺文件数 = 0, 清单外原型 = 0, 清单外标注 = 0, 隐藏原型 = 0;
  if (!manifest.存在) {
    say("没有找到 页面清单.js，跳过清单核对。");
  } else {
    const syntaxErr = core.checkManifestSyntax(ROOT);
    if (syntaxErr) {
      ctx.problems.push("页面清单.js 读不出来：" + syntaxErr);
      return report(ROOT, 1, null, QUIET, ctx);
    }
    const check = core.checkManifest(ROOT, scan, manifest.引用);
    清单引用 = manifest.引用.length;
    缺文件数 = check.缺文件.length;
    清单外原型 = check.清单外原型.length;
    清单外标注 = check.清单外标注.length;
    隐藏原型 = check.隐藏原型.length;

    say("");
    say("清单核对：引用 " + 清单引用 + " 条，缺文件 " + 缺文件数 + " 条，清单外页面 原型 " + 清单外原型 + " 个、标注 " + 清单外标注 + " 个" +
      (隐藏原型 ? "，隐藏的原型页 " + 隐藏原型 + " 个" : "") + "。");
    for (const r of check.缺文件) {
      const line = "清单缺文件：" + r.路径 + "（页面清单.js 第 " + r.行号 + " 行的 " + r.键 + "）";
      ctx.problems.push(line);
      say("  " + line);
    }
    if (清单外原型) {
      say("  清单没引用的原型页（画布不显示，共 " + 清单外原型 + " 个）：");
      for (const f of check.清单外原型) say("    " + f);
    }
    if (隐藏原型) {
      say("  清单里隐藏的原型页（拼清单里隐藏的步骤：那一行注释掉了，画布不显示，是有意的，共 " + 隐藏原型 + " 个）：");
      for (const f of check.隐藏原型) say("    " + f);
    }
    if (清单外标注) {
      say("  清单没引用的标注页（共 " + 清单外标注 + " 个）：");
      for (const f of check.清单外标注) say("    " + f);
    }
  }

  return report(ROOT, 0, { 页面: [scan.pages.length, scan.annotations.length], 清单引用, 缺文件数, 清单外原型, 清单外标注, 隐藏原型, 笔记: 笔记条数 }, QUIET, ctx);
}

/* ---------- 2.0 入口的补充（以前在 scripts/sync-index.js 里）----------
   在 1.x 同步之后补两样双轨产物。返回 { code, 行 }，行 是这一轮要打印的全部行（1.x 同步的 + 补充的）。
   出错（页面索引读不出来、文件没写成）直接抛，入口负责打印和退出码。 */
function syncIndex(ROOT, opts) {
  /* 同步跑之前先把旧的 页面索引.js 读出来留着（原因见下面写文件那一段） */
  const idxBefore = readIndexText(ROOT);
  const first = sync(ROOT, opts);
  if (first.code !== 0) return first;
  const 行 = first.行.slice();

  /* —— 1. .page.js 尺寸补进页面索引 —— */
  const protoDir = inside(ROOT, "原型");
  const idxFile = inside(ROOT, "页面索引.js");
  const got = jsObject.读取(fs.readFileSync(idxFile, "utf8"), "页面索引");
  if (!got.ok || !got.值 || typeof got.值 !== "object") throw new Error("页面索引.js 读不出来：" + (got.ok ? "不是对象" : got.错误));
  const idx = got.值;
  let added = 0;
  for (const e of fs.existsSync(protoDir) ? fs.readdirSync(protoDir, { withFileTypes: true }) : []) {
    if (!e.isFile() || !e.name.endsWith(".page.js")) continue;
    const rel = "原型/" + e.name;
    const text = fs.readFileSync(inside(ROOT, rel), "utf8");
    /* 定义体可能是单引号手写，也可能是拼装台/CLI 的 JSON 双引号；键和值都按两种引号读取。 */
    const field = (key) => {
      const m = text.match(new RegExp("[\"']?" + key + "[\"']?\\s*:\\s*(?:\"([^\"]*)\"|'([^']*)')"));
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
       画布打开时也才用产物而不用在浏览器里重算 */
    let outText = fullText(idx.生成时间);
    let kept = false;
    if (idxBefore && idxBefore.生成时间 && fullText(idxBefore.生成时间) === idxBefore.文本) {
      outText = idxBefore.文本;
      kept = true;
    }
    const idxOut = writeAtomic(idxFile, outText);
    if (!idxOut.ok) throw new Error("写页面索引失败：" + idxOut.error);
    if (kept) 行.push("2.0 补充：页面索引.js 内容没变，保持原文件");
  }
  行.push("2.0 补充：.page.js 页面 " + added + " 个");

  /* —— 2. 组件登记表 —— */
  const compDir = inside(ROOT, "原型/组件");
  if (fs.existsSync(compDir)) {
    const registry = {};
    for (const cat of fs.readdirSync(compDir, { withFileTypes: true })) {
      if (!cat.isDirectory() || cat.name === "公共") continue;
      for (const tag of fs.readdirSync(inside(compDir, cat.name), { withFileTypes: true })) {
        if (!tag.isDirectory()) continue;
        const dir = cat.name + "/" + tag.name;
        if (fs.existsSync(inside(compDir, dir + "/" + tag.name + ".js"))) {
          const entry = { 目录: dir, 样式: fs.existsSync(inside(compDir, dir + "/" + tag.name + ".css")) };
          /* 可选 <标签>.json：组件说明、props 规则、插槽和可视化预览数据。
             与运行时代码分离，sync 后嵌入机读登记表，浏览器无需额外请求元数据。 */
          const metaFile = inside(compDir, dir + "/" + tag.name + ".json");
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
    const regOut = writeAtomic(inside(compDir, "公共/登记表.js"),
      "/* 组件登记表：sync-index.js 生成，勿手改。声明页渲染器按它加载组件 js/css。 */\n" +
      "window.组件登记 = " + JSON.stringify(registry, null, 2) + ";\n");
    if (!regOut.ok) throw new Error("写组件登记表失败：" + regOut.error);
    行.push("2.0 补充：组件登记 " + Object.keys(registry).length + " 个");
  }
  return { code: 0, 行 };
}

/* ---------- 输出 ---------- */

/* 把这一轮的项目行、说明、提示、已生成、问题、汇总行拼成要打印的行（以前是 flushAndExit：拼完直接退出） */
function report(ROOT, code, summary, QUIET, ctx) {
  const lines = [];
  if (!QUIET) {
    lines.push("项目：" + ROOT);
    for (const l of ctx.out) lines.push(l);
    if (ctx.notes.length) {
      lines.push("");
      lines.push("提示：");
      for (const n of ctx.notes) lines.push("  - " + n);
    }
    lines.push("");
    lines.push("已生成/更新：");
    for (const g of ctx.generated) lines.push("  - " + g);
  }
  /* 问题不论 quiet 与否都要打印 */
  if (ctx.problems.length) {
    lines.push("");
    for (const p of ctx.problems) lines.push("【问题】" + p);
  }
  lines.push("");
  lines.push(summaryLine(summary, ctx.generated));
  return { code, 行: lines };
}

function summaryLine(s, generated) {
  if (!s) return "汇总：见上方输出。";
  const parts = [
    "原型 " + s.页面[0] + " 页、标注 " + s.页面[1] + " 页",
    "清单引用 " + s.清单引用 + " 条",
    "缺文件 " + s.缺文件数 + " 条",
    "清单外页面 原型 " + s.清单外原型 + " + 标注 " + s.清单外标注 + (s.隐藏原型 ? "，隐藏的原型页 " + s.隐藏原型 + " 个" : ""),
    "笔记 " + s.笔记 + " 条",
  ];
  const gen = generated.length ? "；生成：" + generated.join("；") : "";
  return "汇总：" + parts.join("，") + gen;
}

function timestamp() {
  const d = new Date();
  const p = (x) => String(x).padStart(2, "0");
  return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes());
}

/* 页面改动.js（没有就返回空表）：只取 JSON，不执行；读不出来当作没有，并提一句（不让同步失败） */
function 改动表(root, ctx) {
  const text = core.readText(path.join(root, "页面改动.js"));
  if (text === null) return {};
  const got = jsObject.读取(text, "页面改动");
  if (!got.ok) { ctx.notes.push("页面改动.js 读不出来，页面索引里先不带用户改动数：" + got.错误); return {}; }
  const out = {};
  ((got.值 && got.值.改动) || []).forEach((e) => {
    if (!e || e.状态 === "已放弃" || !e.文件) return;
    out[e.文件] = (out[e.文件] || 0) + 1;
  });
  return out;
}

/* ---------- 页面索引.js 内容 ---------- */

function serializeMap(obj) {
  return "{ " + Object.keys(obj).map((k) => JSON.stringify(k) + ": " + JSON.stringify(obj[k])).join(", ") + " }";
}

function serializeHeightMap(h) {
  return "{ " + Object.keys(h).map((k) => JSON.stringify(k) + ": " + String(h[k])).join(", ") + " }";
}

function pageRecordLine(rec) {
  const p = rec.parsed;
  const f = [];
  f.push("名称: " + JSON.stringify(p.名称));
  if (p.尺寸 && p.尺寸.宽) f.push("宽: " + p.尺寸.宽);
  if (p.尺寸 && p.尺寸.高) f.push("高: " + p.尺寸.高);
  if (p.状态) f.push("状态: " + serializeMap(p.状态));
  f.push("指纹: " + JSON.stringify(rec.指纹));
  if (p.组件.length) f.push("组件: [" + p.组件.map((c) => JSON.stringify(c)).join(", ") + "]");
  f.push("有联动脚本: " + (p.有联动脚本 ? "true" : "false"));
  return "    " + JSON.stringify(rec.文件) + ": { " + f.join(", ") + " },";
}

function annotationRecordLine(rec) {
  const f = ["指纹: " + JSON.stringify(rec.指纹.指纹)];
  if (rec.指纹.高度 && Object.keys(rec.指纹.高度).length) f.push("高度: " + serializeHeightMap(rec.指纹.高度));
  return "    " + JSON.stringify(rec.文件) + ": { " + f.join(", ") + " },";
}

function buildIndexContent(ts, 页面记录, 标注记录, 改动记录) {
  const lines = [];
  lines.push("/* 页面索引：自动生成，请勿手改。由「scripts/sync-index.js」生成于 " + ts + "。 */");
  lines.push("window.页面索引 = {");
  lines.push("  生成时间: " + JSON.stringify(ts) + ",");
  lines.push("  页面: {");
  for (const r of 页面记录) lines.push(pageRecordLine(r));
  lines.push("  },");
  if (标注记录.length) {
    lines.push("  标注: {");
    for (const r of 标注记录) lines.push(annotationRecordLine(r));
    lines.push("  },");
  } else {
    lines.push("  标注: {},");
  }
  /* 用户改动数（2.3）：{ "原型/x.html": 还在生效的条数 }，没有改动日志就不写这一段（存量项目的索引一字不变） */
  const 改动 = 改动记录 || {};
  const 改动文件 = Object.keys(改动).sort();
  if (改动文件.length) {
    lines.push("  改动: {");
    for (const f of 改动文件) lines.push("    " + JSON.stringify(f) + ": " + 改动[f] + ",");
    lines.push("  },");
  }
  lines.push("};");
  return lines.join("\n") + "\n";
}

/* ---------- 笔记清单 ---------- */

/* 扫描 笔记/ 生成 笔记/笔记清单.js。解析、校验、排序都在 notes.js：这里的职责只有汇报和写文件。
   返回进清单的条目数（汇总行用）。「内容没变，未重写」的比法和 页面索引.js 相同：从磁盘旧文件里取生成时间重建全文再比较。 */
function syncNotes(root, scan, ctx) {
  const res = notesLib.readNotes(root, scan.pages);
  let 条目数 = 0;
  const 页面名s = Object.keys(res.清单);
  for (const name of 页面名s) 条目数 += res.清单[name].length;
  const countText = "笔记 " + 条目数 + " 条、涉及 " + 页面名s.length + " 个页面";
  for (const p of res.问题) {
    const line = "笔记 " + p.文件 + (p.行 ? " 第 " + p.行 + " 行" : "") + "：" + p.信息 + (p.详情 ? "（" + p.详情 + "）" : "");
    if (p.级别 === "错误") ctx.problems.push(line);
    else ctx.notes.push((p.级别 === "警告" ? "警告：" : "") + line);
  }
  const target = path.join(root, "笔记", "笔记清单.js");
  const build = (ts) => notesLib.buildNotesManifest(res.清单, ts);
  const old = core.readText(target);
  let 写了 = true;
  if (old !== null) {
    const m = old.match(/生成时间: "([^"]+)"/);
    if (m && build(m[1]) === old) 写了 = false;
  }
  if (写了) {
    core.writeIfChanged(target, build(timestamp()));
    ctx.generated.push("笔记/笔记清单.js（" + countText + "）");
  } else {
    ctx.generated.push("笔记/笔记清单.js（内容没变，未重写；" + countText + "）");
  }
  return 条目数;
}

/* ---------- 图标登记表 ---------- */

function syncIcons(root, ctx) {
  const iconDir = path.join(root, "原型", "图标");
  if (!fs.existsSync(iconDir)) return;
  const svgs = fs.readdirSync(iconDir, { withFileTypes: true })
    .filter((e) => e.isFile() && /\.svg$/i.test(e.name) && !e.name.startsWith("_") && !e.name.startsWith("."))
    .map((e) => e.name)
    .sort();
  if (!svgs.length) return;
  const target = path.join(root, "原型", "组件", "公共", "图标.js");
  /* 和 组件清单.md 一样按内容比对：每次都生成完整内容（含头部注释），和磁盘上的不一样才写。
     不能按修改时间判断——svg 内容改了但修改时间更旧（git 检出、保留时间戳的复制）时会漏 */
  const lines = [];
  lines.push("/* 图标登记表：自动生成，请勿手改。来源：原型/图标/*.svg，由 scripts/sync-index.js 生成。 */");
  lines.push("window.图标 = {");
  for (const name of svgs) {
    const raw = core.readText(path.join(iconDir, name)) || "";
    const key = name.replace(/\.svg$/i, "");
    lines.push("  " + JSON.stringify(key) + ": " + JSON.stringify(svgInnerMarkup(raw)) + ",");
  }
  lines.push("};");
  const wrote = core.writeIfChanged(target, lines.join("\n") + "\n");
  ctx.generated.push((wrote ? "生成" : "确认") + " 原型/组件/公共/图标.js（" + svgs.length + " 个图标）");
}

/* svg 内部标记：去掉 XML 声明、DOCTYPE、注释和外层 <svg>，压成一行 */
function svgInnerMarkup(text) {
  let t = String(text).replace(/^\uFEFF/, "");
  t = t.replace(/<\?xml[\s\S]*?\?>/gi, " ");
  t = t.replace(/<!DOCTYPE[\s\S]*?>/gi, " ");
  t = t.replace(/<!--[\s\S]*?-->/g, " ");
  const open = t.search(/<svg\b/i);
  if (open !== -1) {
    const gt = t.indexOf(">", open);
    const tagText = gt !== -1 ? t.slice(open, gt + 1) : "";
    if (tagText.endsWith("/>")) return "";
    if (gt !== -1) t = t.slice(gt + 1);
  }
  const close = t.toLowerCase().lastIndexOf("</svg>");
  if (close !== -1) t = t.slice(0, close);
  return t.replace(/\s+/g, " ").trim();
}

/* ---------- 组件清单.md ---------- */

function mdCell(text) {
  return String(text === undefined || text === null || text === "" ? "（未注明）" : text).replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}

function walkFiles(dir, out) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (err) {
    return out;
  }
  for (const e of entries) {
    if (e.name.startsWith(".") || e.name.startsWith("_") || e.name === "废弃") continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walkFiles(full, out);
    else if (e.isFile()) out.push(full);
  }
  return out;
}

/* 文件头注释里的 用途 / 参数 / 变体；一个字段可以带续行（下一行没有「某某：」开头就算续行）。
   返回 { 标签: { 用途, 参数, 变体 } }，另带 _default 兜底 */
function parseComponentDocs(src) {
  const docs = {};
  const blocks = src.match(/\/\*\*[\s\S]*?\*\//g) || [];
  for (const b of blocks) {
    const lines = b.split(/\r?\n/).map((l) => l.replace(/^\s*\*\s?/, "").trim());
    const fields = {};
    let tag = null;
    let current = null; /* 正在收集续行的字段名 */
    for (const l of lines) {
      const fm = l.match(/^(组件|用途|参数|变体|依赖|用法)[:：]\s*(.*)$/);
      if (fm) {
        current = fm[1];
        if (fm[1] === "组件" && !tag) tag = (fm[2].match(/^\s*([\w-]+)/) || [])[1] || null;
        else if (fm[1] === "用途" || fm[1] === "参数" || fm[1] === "变体") fields[fm[1]] = fm[2].trim();
      } else if (/^[^:：\s]{1,20}[:：]/.test(l)) {
        current = "__other__"; /* 其它标签行（如 依赖：），当前字段的续行到此为止 */
      } else if (l && current && fields[current] !== undefined) {
        fields[current] += " " + l; /* 续行：拼到当前字段后面 */
      }
    }
    if (tag) docs[tag] = fields;
    else if (fields.用途 || fields.参数 || fields.变体) docs._default = docs._default || fields;
  }
  return docs;
}

function writeComponentCatalog(root, 页面记录, ctx) {
  const compRoot = path.join(root, "原型", "组件");
  /* 组件扫描：组件/ 下除 公共/（保留名，公共文件不是组件）以外，递归找所有 .js；
     只有定义了 customElements.define 的才算组件脚本（组件文件夹里的子文件不算） */
  const files = walkFiles(compRoot, []).filter((f) => {
    if (!/\.js$/i.test(f)) return false;
    const relSegs = path.relative(compRoot, f).replace(/\\/g, "/").split("/");
    return relSegs[0] !== "公共";
  });

  /* 每个组件文件被哪些页面用：组件列表存的是相对 原型\ 的路径 */
  const usage = new Map(); /* 组件文件绝对路径 → [页面文件] */
  const lower = new Map(); /* 绝对路径小写 → 原样，方便 Windows 下比对 */
  for (const rec of 页面记录) {
    for (const c of rec.parsed.组件) {
      const abs = path.join(root, "原型", c);
      const k = abs.toLowerCase();
      lower.set(k, abs);
      if (!usage.has(k)) usage.set(k, []);
      usage.get(k).push(rec.文件);
    }
  }

  /* 收集每个文件里 customElements.define 的标签 */
  const rows = [];
  const seenTag = new Set();
  const 布局备注 = []; /* 不合布局的组件：文件夹散放、文件夹名和标签名不一致、直接放在根下 */
  for (const file of files) {
    const src = core.readText(file) || "";
    const docs = parseComponentDocs(src);
    const relSegs = path.relative(compRoot, file).replace(/\\/g, "/").split("/");
    for (const m of src.matchAll(/customElements\.define\(\s*(['"])([-\w]+)\1/g)) {
      const tag = m[2];
      if (seenTag.has(tag)) continue;
      seenTag.add(tag);
      const d = docs[tag] || docs._default || {};
      const absLower = file.toLowerCase();
      const users = usage.get(absLower) || [];
      const layout = core.componentLayoutProblem(relSegs, tag);
      if (layout) 布局备注.push({ 标签: tag, 文件: "组件/" + relSegs.join("/"), 提示: layout.提示 });
      const dirRel = relSegs.slice(0, -1).join("/");
      rows.push({
        标签: tag,
        用途: d.用途,
        参数: d.参数,
        变体: d.变体,
        文件: "组件/" + relSegs.join("/"),
        文件夹: "组件/" + (dirRel ? dirRel + "/" : ""),
        页面: users,
      });
    }
  }
  rows.sort((a, b) => (a.标签 < b.标签 ? -1 : a.标签 > b.标签 ? 1 : 0));

  const tokens = core.parseTokens(root);
  const routes = core.parseRoutes(root);

  const lines = [];
  lines.push("<!-- 由 scripts/sync-index.js 自动生成，请勿手改。 -->");
  lines.push("");
  lines.push("# 组件清单");
  lines.push("");
  lines.push("新做页面先查这张表：已有的组件和令牌直接用，不要重复造；同一段写法在 3 个以上页面重复出现，才值得抽成新组件。");
  lines.push("");
  lines.push("## 组件（原型/组件/ 下定义了 customElements 的脚本）");
  lines.push("");
  if (rows.length) {
    lines.push("| 标签名 | 用途 | 参数 | 变体 | 文件路径 | 所在文件夹 | 被哪些页面使用 | 使用页数 |");
    lines.push("|---|---|---|---|---|---|---|---|");
    for (const r of rows) {
      lines.push("| " + [mdCell(r.标签), mdCell(r.用途), mdCell(r.参数), mdCell(r.变体), mdCell(r.文件), mdCell(r.文件夹), mdCell(r.页面.join("、")), String(r.页面.length)] .join(" | ") + " |");
    }
  } else {
    lines.push("（组件目录里还没有定义组件的脚本。）");
  }
  if (布局备注.length) {
    lines.push("");
    lines.push("**布局备注**（组件应放 组件/<分类>/<标签名>/<标签名>.js，公共文件在 组件/公共/）：");
    lines.push("");
    for (const b of 布局备注) {
      lines.push("- " + mdCell(b.提示) + "（文件：" + mdCell(b.文件) + "）");
    }
  }
  lines.push("");
  lines.push("## 令牌（组件/公共/令牌.css 的 :root）");
  lines.push("");
  if (tokens.存在 && tokens.令牌.length) {
    lines.push("| 名称 | 值 | 说明 |");
    lines.push("|---|---|---|");
    for (const t of tokens.令牌) {
      lines.push("| " + [mdCell(t.名称), mdCell(t.值), mdCell(t.注释)].join(" | ") + " |");
    }
  } else if (!tokens.存在) {
    lines.push("（没有 组件/公共/令牌.css。）");
  } else {
    lines.push("（令牌.css 的 :root 里没有解析到令牌。）");
  }
  lines.push("");
  /* 2.3（图即事实）：项目带了 组件/公共/跳转.js（或根本没有路由表）就是按页名跳转——组件清单里列的是能当跳转目标的页面；
     还没迁移、仍靠路由表的项目照旧列路由 */
  const 按页名 = fs.existsSync(path.join(root, "原型", "组件", "公共", "跳转.js")) || !routes.存在;
  const 页们 = 按页名 ? 清单页表(root) : [];
  if (!按页名) {
    lines.push("## 路由（组件/公共/路由.js 的 window.路由）");
    lines.push("");
    if (routes.ok && routes.条目.length) {
      lines.push("| 路由 id | 到 |");
      lines.push("|---|---|");
      for (const r of routes.条目) {
        lines.push("| " + [mdCell(r.键), mdCell(r.到 || "（未写 到）")].join(" | ") + " |");
      }
    } else {
      ctx.notes.push("组件/公共/路由.js 里没有解析出 window.路由 的条目，路由表是空的，请人工确认。");
      lines.push("（没能从 组件/公共/路由.js 解析出路由条目，请人工确认。）");
    }
  } else {
    lines.push("## 跳转（data-go 写目标页名，由 页面清单.js 解析；2.3 起不再有路由表）");
    lines.push("");
    lines.push("页面里的跳转写页名——页面文件名去掉扩展名（原型/成员.html → `data-go=\"成员\"`），要进某个状态再加 `data-params=\"scene=状态名\"`。");
    lines.push("图上从这一页到目标页要有连线（箭头 / 分支），体检会核对。下面是清单里能当跳转目标的页面：");
    lines.push("");
    lines.push("| 页名 | 卡片名称 | 状态 |");
    lines.push("|---|---|---|");
    if (页们.length) {
      for (const p of 页们) lines.push("| " + [mdCell(p.页名), mdCell(p.名称), mdCell(p.状态)].join(" | ") + " |");
    } else {
      lines.push("（页面清单.js 里还没有页面。）");
    }
  }
  lines.push("");
  const target = path.join(compRoot, "公共", "组件清单.md");
  const wrote = core.writeIfChanged(target, lines.join("\n"));
  ctx.generated.push((wrote ? "生成" : "确认") + " 原型/组件/公共/组件清单.md（组件 " + rows.length + " 个、令牌 " + tokens.令牌.length + " 个、" +
    (按页名 ? "跳转目标 " + 页们.length + " 页" : "路由 " + (routes.ok ? routes.条目.length : 0) + " 条") + "）");
}

/* 页面清单.js 里的每一页：页名（文件名去扩展名）、卡片名称、状态参数。静态读对象字面量（不执行），读不出来按没有页面 */
function 清单页表(root) {
  const raw = core.readText(path.join(root, "页面清单.js"));
  if (raw === null) return [];
  const got = jsObject.读取(raw, "画布清单");
  if (!got.ok) return [];
  const out = [];
  for (const f of (got.值 && got.值.流程框) || []) {
    for (const p of (f && f.页面) || []) {
      if (!p || !p.文件) continue;
      const q = String(p.文件).split("?");
      const 状态 = (q[1] || "").split("&").map((kv) => kv.split("=")).filter((kv) => kv[0] === "scene").map((kv) => kv.slice(1).join("="))[0] || "";
      out.push({ 页名: q[0].split("/").pop().replace(/\.(html|page\.js)$/i, ""), 名称: String(p.名称 || ""), 状态 });
    }
  }
  return out;
}

module.exports = { sync, syncIndex, buildIndexContent, svgInnerMarkup, parseComponentDocs, 清单页表, timestamp };
