/* 骨架先行（2.4，D4）：plan <项目根> --from 方案.json —— 一条命令按「流程方案」出骨架。
   方案是 agent 和用户讨论后写的 JSON（写法见 references/骨架方案.md，由 build-plan-docs.js 从这里生成）：
     { 标题?, 导出文件名?, 名称?, 待确认?: [问题…], 菜单?: [{ title, go, icon }],
       流程框: [ { 名称, 标题色?, 待确认?: [问题…], 页面: [ {
         名称（页名，也是文件名 原型/<名称>.html；同一页的几个状态写成几条记录：名称相同、状态不同）,
         状态?, 标题?, 意图?, 块?: [ "块名" | { 名称, 说明 } … ],
         箭头?, 自动?, 分支?: { 到, 文字, 自动?, 文字色? } | [ … ]（到 = 页面名称或「页名@状态」）,
         行?, 列?, 叠放?, 锚?, 尺寸?, 待确认?: [问题…] } ] } ] }
   产出：
     - 页面清单.js：流程框 / 页面 / 箭头 / 分支（「到」统一写成卡片名称），按方案重写；
     - 还没有的页面：灰盒骨架页 原型/<页名>.html——意图写进页头说明和页顶的「页面规格」注释，每个内容块一张卡片，
       顶部工具栏里每条出线一个跳转按钮（所以两条图文一致体检天然是绿的），状态各一个 data-state 浮层；
     - 「待确认」→ 每个页面文件一份标注（红 色带、【待确认】开头）；流程的问题挂在该流程第一页上，全局问题挂在第一页上；
     - 骨架页带一行「骨架页」注释：填内容时删掉它。
   重跑（改流程一条命令）：清单按新方案重写（页面的标题色、标注名称色、宽高这类方案里没有的字段按页保留）；
   还是骨架的页面（注释还在）跟着方案重新生成；填过内容的页面文件不动；清单里多出来的页——还是骨架就连文件、标注一起删，
   填过的只从清单注销。
   纯函数不碰磁盘的：读方案、骨架页、清单文本；应用(root, 方案, opts) 真正写盘（opts.dryRun 只算不写；opts.菜单 / opts.方案 给 写盘 用；
   opts.让位 = 当作不存在的页面文件——new 建好还没人动过的项目，占位首页 原型/首页.html 让位给方案的骨架，不算「填过的页」）。 */
"use strict";
const fs = require("fs");
const path = require("path");
const jsObject = require("./js-object.js");
const { writeAtomic } = require("./atomic-write.js");
const { 占位页, esc } = require("../../assets/template/资源/页面骨架.js");

const TEMPLATE = path.join(__dirname, "../../assets/template");
const 骨架标记 = "骨架页：plan 按方案生成的灰盒，还没有填内容";
const 骨架注释 = "<!-- " + 骨架标记 + "。填内容时删掉这一行；plan 重跑时只动还带这一行的页面 -->";
const 待确认标记 = "待确认标注：plan 按方案里的「待确认」生成";
/* 清单里方案没管、按页从旧清单带过来的字段 */
const 保留字段 = ["标题色", "箭头文字色", "标注", "标注名称", "标注名称色", "宽度", "高度", "编号"];
const 布局字段 = ["行", "列", "叠放"];
/* 外壳菜单能用的图标（模板 原型/图标/ 里的）；方案里写别的图标名会提示 */
const 菜单图标 = ["home", "user", "search", "setting", "plus", "check", "more", "arrow-right", "back", "chevron-down", "close", "trash"];

/* 相对路径 → 绝对路径，并保证没跑出项目根 */
function inside(root, rel) {
  const base = path.resolve(root);
  const abs = path.resolve(base, rel);
  if (abs !== base && !abs.startsWith(base + path.sep)) throw new Error("路径跑出项目之外：" + rel);
  return abs;
}
function 读(root, rel) {
  try { return fs.readFileSync(inside(root, rel), "utf8"); } catch (err) { return null; }
}

/* 清单对象 → 一行（写法和 清单写回.js 一致：单引号、一行一页） */
function val(x) {
  if (typeof x === "string") return "'" + x.replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/\r/g, "\\r").replace(/\n/g, "\\n") + "'";
  if (typeof x === "number" || typeof x === "boolean") return String(x);
  if (Array.isArray(x)) return "[ " + x.map(val).join(", ") + " ]";
  if (x && typeof x === "object") return "{ " + Object.keys(x).filter((k) => x[k] !== undefined).map((k) => k + ": " + val(x[k])).join(", ") + " }";
  return "undefined";
}

/* 页名当文件名用：和 new-page 的 --name 同一套限制；@ 留给「页名@状态」的写法 */
function 页名问题(name) {
  if (!name || typeof name !== "string") return "缺名称";
  if (/[\/\\:*?"<>|@\u0000-\u001f]/.test(name) || name.includes("..") || /[. ]$/.test(name) ||
      /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(name) || name.length > 80) {
    return "名称含禁用字符、路径写法、Windows 保留名或超长";
  }
  return "";
}
const 文字 = (v) => (v === undefined || v === null ? "" : String(v).trim());
function 文字数组(v, 哪里) {
  if (v === undefined || v === null) return { ok: true, 值: [] };
  if (!Array.isArray(v) || v.some((s) => typeof s !== "string" || !s.trim())) return { ok: false, 错误: 哪里 + "要是文字数组" };
  return { ok: true, 值: v.map((s) => s.trim()) };
}
function 整数(v, 哪里) {
  if (v === undefined || v === null || v === "") return { ok: true, 值: undefined };
  const n = Number(v);
  if (!Number.isInteger(n)) return { ok: false, 错误: 哪里 + "要是整数" };
  return { ok: true, 值: n };
}

/* 方案 JSON 文本 → 规范化的方案。返回 { ok: true, 方案 } 或 { ok: false, 错误 } */
function 读方案(text) {
  let raw;
  try { raw = JSON.parse(text); } catch (err) { return { ok: false, 错误: "方案不是合法 JSON：" + (err && err.message ? err.message : err) }; }
  return 规范方案(raw);
}

function 规范方案(raw) {
  const 错 = (错误) => ({ ok: false, 错误 });
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return 错("方案要是一个 JSON 对象");
  if (!Array.isArray(raw.流程框) || !raw.流程框.length) return 错("方案缺 流程框（数组，至少一条流程）");
  const 全局 = 文字数组(raw.待确认, "方案根上的 待确认 ");
  if (!全局.ok) return 错(全局.错误);
  const 名录 = new Map();
  const 流程框 = [];
  for (const [fi, f] of raw.流程框.entries()) {
    if (!f || typeof f !== "object") return 错("流程框[" + fi + "] 不是对象");
    const 框名 = 文字(f.名称);
    if (!框名) return 错("第 " + (fi + 1) + " 条流程缺 名称");
    if (/[<>]/.test(框名)) return 错("流程「" + 框名 + "」的名称里有尖括号");
    if (!Array.isArray(f.页面) || !f.页面.length) return 错("流程「" + 框名 + "」缺 页面（数组，至少一页）");
    const 框问 = 文字数组(f.待确认, "流程「" + 框名 + "」的 待确认 ");
    if (!框问.ok) return 错(框问.错误);
    const 页面 = [];
    for (const [pi, p] of f.页面.entries()) {
      const 哪里 = "流程「" + 框名 + "」第 " + (pi + 1) + " 页";
      if (!p || typeof p !== "object") return 错(哪里 + "不是对象");
      const 名 = 文字(p.名称);
      if (!名) return 错(哪里 + "缺 名称");
      const 名问题 = 页名问题(名);
      if (名问题) return 错("页面「" + 名 + "」" + 名问题);
      const 状态 = 文字(p.状态).replace(/[?&#=\s]/g, "");
      /* 一页的几个状态各是一条页面记录：页名相同、状态不同（没写状态 = 底页）。方案里靠「页名@状态」区分 */
      const 键 = 名 + (状态 ? "@" + 状态 : "");
      if (名录.has(键)) return 错(状态 ? "页面「" + 名 + "」的状态「" + 状态 + "」写了两遍" : "页面名称重复：「" + 名 + "」");
      const 文件基 = 文字(p.文件).replace(/\.html?$/i, "") || 名;
      const 文件问题 = 页名问题(文件基);
      if (文件问题) return 错("页面「" + 名 + "」的文件名「" + 文件基 + "」" + 文件问题);
      const 块问 = p.块 === undefined ? { ok: true, 值: [] }
        : Array.isArray(p.块) && p.块.every((b) => (typeof b === "string" && b.trim()) || (b && typeof b === "object" && 文字(b.名称)))
          ? { ok: true, 值: p.块.map((b) => (typeof b === "string" ? { 名称: b.trim(), 说明: "" } : { 名称: 文字(b.名称), 说明: 文字(b.说明) })) }
          : { ok: false, 错误: 哪里 + "的 块 要是数组，每项是文字或 { 名称, 说明 }" };
      if (!块问.ok) return 错(块问.错误);
      const 页问 = 文字数组(p.待确认, 哪里 + "的 待确认 ");
      if (!页问.ok) return 错(页问.错误);
      const 尺寸 = 文字(p.尺寸) || "1440x900";
      if (!/^\d{2,5}x\d{2,5}$/.test(尺寸)) return 错(哪里 + "的 尺寸 要写成 宽x高，如 1440x900：" + 尺寸);
      const 布局 = {};
      for (const k of 布局字段) {
        const r = 整数(p[k], 哪里 + "的 " + k + " ");
        if (!r.ok) return 错(r.错误);
        布局[k] = r.值;
      }
      const 页 = {
        名称: 名, 文件基, 状态, 卡名: 文字(p.标题) || 名 + (状态 ? " · " + 状态 : ""), 意图: 文字(p.意图), 块: 块问.值,
        箭头: 文字(p.箭头), 自动: p.自动 === true, 原分支: p.分支, 分支: [], 行: 布局.行, 列: 布局.列, 叠放: 布局.叠放, 锚: 文字(p.锚),
        尺寸, 待确认: 页问.值, 框序: fi, 页序: pi,
      };
      if (/[<>]/.test(页.箭头)) return 错("页面「" + 名 + "」的箭头文字里有尖括号");
      名录.set(键, 页);
      页面.push(页);
    }
    流程框.push({ 名称: 框名, 标题色: 文字(f.标题色), 待确认: 框问.值, 页面 });
  }
  /* 卡片名称在清单里当分支目标用，要唯一 */
  const 卡名数 = {};
  流程框.forEach((f) => f.页面.forEach((p) => { 卡名数[p.卡名] = (卡名数[p.卡名] || 0) + 1; }));
  const 重名 = Object.keys(卡名数).find((k) => 卡名数[k] > 1);
  if (重名) return 错("两页的卡片名称（标题）相同：「" + 重名 + "」——分支的「到」靠它找页面，请改成不一样的");
  /* 分支目标：方案里的页面名称，或「页名@状态」 */
  const 找目标 = (到, 哪里) => {
    const s = 文字(到);
    if (!s) return { ok: false, 错误: 哪里 + "的分支目标（到）是空的" };
    if (名录.has(s)) return { ok: true, 页: 名录.get(s) };
    const at = s.lastIndexOf("@");
    if (at > 0 && 名录.has(s.slice(0, at))) {
      const st = s.slice(at + 1);
      const hit = 流程框.flatMap((f) => f.页面).find((p) => p.文件基 === 名录.get(s.slice(0, at)).文件基 && p.状态 === st);
      if (hit) return { ok: true, 页: hit };
    }
    return { ok: false, 错误: 哪里 + "的分支目标「" + s + "」不是方案里的页面（写页面名称，或「页名@状态」）" };
  };
  for (const f of 流程框) {
    for (const p of f.页面) {
      const 哪里 = "流程「" + f.名称 + "」的页面「" + p.名称 + "」";
      if (p.箭头 && p === f.页面[f.页面.length - 1]) return 错(哪里 + "是流程的最后一页，写了箭头却没有下一页：去掉箭头，或改用分支");
      const 原分支 = p.原分支 === undefined ? [] : p.原分支;
      const 分支们 = Array.isArray(原分支) ? 原分支 : [原分支];
      for (const b of 分支们) {
        if (!b || typeof b !== "object") return 错(哪里 + "的分支要写成 { 到, 文字 }");
        const t = 找目标(b.到, 哪里);
        if (!t.ok) return 错(t.错误);
        if (t.页 === p) return 错(哪里 + "的分支指回自己");
        const 文字色 = 文字(b.文字色);
        if (/[<>]/.test(文字(b.文字))) return 错(哪里 + "的分支文字里有尖括号");
        p.分支.push({ 页: t.页, 文字: 文字(b.文字), 自动: b.自动 === true, 文字色 });
      }
      if (p.锚) {
        const a = 找目标(p.锚, 哪里);
        if (!a.ok) return 错("流程「" + f.名称 + "」的页面「" + p.名称 + "」的锚「" + p.锚 + "」不是方案里的页面");
        p.锚页 = a.页;
      }
    }
  }
  /* 状态卡的叠放次序：同一个文件的几张按方案里的先后 1、2……（没写叠放时） */
  const 次数 = {};
  流程框.forEach((f) => f.页面.forEach((p) => {
    if (!p.状态) return;
    次数[p.文件基] = (次数[p.文件基] || 0) + 1;
    if (p.叠放 === undefined) p.叠放 = 次数[p.文件基];
  }));
  /* 外壳菜单（可选）：[{ title, go, icon }]，go 是方案里的页面名称；不写时不生成，新项目给一条默认的（见 菜单文本） */
  let 菜单 = null;
  if (raw.菜单 !== undefined && raw.菜单 !== null) {
    if (!Array.isArray(raw.菜单) || !raw.菜单.length) return 错("方案根上的 菜单 要是数组：[{ title, go, icon }]");
    菜单 = [];
    for (const m of raw.菜单) {
      if (!m || typeof m !== "object" || !文字(m.title) || !名录.has(文字(m.go))) return 错("菜单项要写成 { title, go }，go 是方案里的页面名称：" + JSON.stringify(m));
      if (文字(m.icon) && !菜单图标.includes(文字(m.icon))) return 错("菜单项的图标「" + 文字(m.icon) + "」不在 原型/图标/ 里（可用：" + 菜单图标.join("、") + "）");
      菜单.push({ title: 文字(m.title), go: 名录.get(文字(m.go)), icon: 文字(m.icon) });
    }
  }
  return { ok: true, 方案: { 标题: 文字(raw.标题), 导出文件名: 文字(raw.导出文件名), 名称: 文字(raw.名称), 待确认: 全局.值, 菜单, 流程框 } };
}

/* 外壳菜单文件（原型/组件/公共/菜单.js）：给方案里的 菜单，或新项目的默认一条（第一条流程的第一页） */
function 菜单文本(方案, 标题) {
  const 项 = 方案.菜单 || [{ title: 方案.流程框[0].页面[0].卡名, go: 方案.流程框[0].页面[0], icon: "home" }];
  return [
    "/* 外壳菜单（套件 x-shell 读这里）：所有页面共用一份，换菜单只改这个文件，不用动组件代码。",
    "   每一项：icon 图标名（原型/图标/ 下的 svg 文件名）、title 菜单名、",
    "          go 目标页名（页面文件名去掉扩展名，如 原型/成员.html → go: \"成员\"；页面要在 页面清单.js 里）。 */",
    "window.外壳 = {",
    "  title: " + JSON.stringify(标题 || "") + ",",
    "  menu: [",
    项.map((m) => "    { icon: " + JSON.stringify(m.icon || "home") + ", title: " + JSON.stringify(m.title) + ", go: " + JSON.stringify(m.go.文件基) + " },").join("\n"),
    "  ],",
    "};",
    "",
  ].join("\n");
}

/* 一页在清单里引出的线：箭头（到同框下一页）+ 分支。每条 { 目标页, 文字, 自动, 类型 } */
function 出线(方案, p) {
  const 框 = 方案.流程框[p.框序];
  const out = [];
  if (p.箭头 && 框.页面[p.页序 + 1]) out.push({ 目标: 框.页面[p.页序 + 1], 文字: p.箭头, 自动: p.自动, 类型: "箭头" });
  p.分支.forEach((b) => out.push({ 目标: b.页, 文字: b.文字, 自动: b.自动, 类型: "分支" }));
  return out;
}

/* 跳转按钮：data-go 写目标页名，目标页是状态时带 data-params。前缀 用来区分页头的按钮和状态浮层里的按钮（data-note 在页面里要唯一） */
function 按钮HTML(线们, 前缀, 缩进) {
  return 线们.map((e, i) => 缩进 + '<button slot="actions" class="btn btn--primary" data-go="' + esc(e.目标.文件基) + '"' +
    (e.目标.状态 ? ' data-params="scene=' + esc(e.目标.状态) + '"' : "") + ' data-note="' + 前缀 + 'go-' + (i + 1) + '">' +
    esc(e.文字 || ("去" + e.目标.卡名)) + "</button>").join("\n");
}

/* 灰盒骨架页：页头说明 = 意图；顶部一条工具栏，每条出线一个跳转按钮；每个内容块一张卡片；
   状态页各带一个 data-state 浮层（写在外壳后面，同示例页），浮层里的按钮是它自己的出线 */
function 骨架页(方案, 文件基, 页们) {
  const 基 = 页们.find((p) => !p.状态) || 页们[0];
  const 状态们 = 页们.filter((p) => p.状态);
  const 线们 = 出线(方案, 基);
  const 工具条 = 线们.length
    ? '<x-toolbar data-note="flow">\n  <span>流程去向</span>\n' + 按钮HTML(线们, "", "  ") + "\n</x-toolbar>\n"
    : "";
  const 块 = 基.块.length
    ? '<x-col gap="4" data-note="blocks">\n' + 基.块.map((b, i) => '  <x-card title="' + esc(b.名称) + '" data-note="block-' + (i + 1) + '">\n' +
      "    <p>" + esc("灰盒：" + (b.说明 ? b.说明 : "这里放「" + b.名称 + "」")) + "</p>\n  </x-card>").join("\n") + "\n</x-col>"
    : '<p data-note="blocks">' + esc("灰盒：这一页还没有列内容块。") + "</p>";
  /* 占位页（new / new-page 用的那份骨架）负责外壳、页头和脚本；这里把它的「页面内容」卡片换成骨架正文 */
  const 位 = "@@骨架正文@@";
  let text = 占位页({ 名称: 文件基, 尺寸: 基.尺寸, 标题: 基.卡名, 附注: 基.意图, 正文: 位 });
  text = text.replace('<x-card title="页面内容" data-note="content">\n' + 位 + "\n</x-card>", () => 工具条 + 块);
  const 规格 = ["<!-- 页面规格（plan 按方案生成，填完可以删）：",
    基.意图 ? "     意图：" + 基.意图 : "     意图：（方案里没写）",
    基.块.length ? "     内容块：" + 基.块.map((b, i) => (i + 1) + ") " + b.名称 + (b.说明 ? "——" + b.说明 : "")).join("；") : "     内容块：（方案里没写）",
    线们.length ? "     去向：" + 线们.map((e) => (e.文字 || "（无文字）") + " → " + e.目标.卡名).join("；") : "     去向：没有",
    状态们.length ? "     状态：" + 状态们.map((s) => s.状态 + "（" + s.卡名 + "）").join("、") + "，各是一个 data-state 浮层" : "",
    "-->"].filter((l) => l !== "").join("\n");
  text = text.replace("<body>\n", (m) => m + 骨架注释 + "\n" + 规格 + "\n");
  if (状态们.length) {
    const 浮层 = 状态们.map((s) => {
      const 线 = 出线(方案, s);
      return '<x-dialog data-state="' + esc(s.状态) + '" id="' + esc(s.状态) + '-dialog" title="' + esc(s.卡名) + '" width="480" data-note="state-' + esc(s.状态) + '">\n' +
        "  <p>" + esc("状态「" + s.状态 + "」的内容（待填）。" + (s.意图 ? s.意图 : "")) + "</p>\n" +
        (线.length ? '  <div slot="foot">\n' + 按钮HTML(线, "state-" + s.状态 + "-", "    ") + "\n  </div>\n" : "") +
        "</x-dialog>";
    }).join("\n\n");
    const 收 = Number(基.尺寸.split("x")[0]) < 600 ? "</x-col>" : "</x-shell>";
    text = text.replace("\n" + 收 + "\n", (m) => m + "\n" + 浮层 + "\n");
    text = text.replace("<html ", (m) => m + 'data-page-states="' + esc(状态们.map((s) => s.状态 + "=" + s.卡名).join(",")) + '" ');
  }
  return text;
}

/* 待确认标注：以模板的示例标注为底，每个问题一条红色色带 */
function 标注文本(标题, 问题们) {
  const skeleton = fs.readFileSync(path.join(TEMPLATE, "标注", "示例-首页-标注.html"), "utf8");
  const 内容 = 问题们.map((q) => "    {\n      底色: '红',\n      文字: [\n        { 标题: " + JSON.stringify(q.标题) + " },\n" +
    (q.说明 ? "        { 正文: " + JSON.stringify(q.说明) + " },\n" : "") + "      ],\n    },").join("\n");
  const data = "window.标注数据 = {\n  内容: [\n" + 内容 + "\n  ],\n};";
  return skeleton
    .replace(/<title[^>]*>[\s\S]*?<\/title>/i, () => "<title>" + 标题 + "</title>")
    .replace(/window\.标注数据 = \{[\s\S]*?\n\};/, () => "<!-- " + 待确认标记 + "；问题都确认后可以删掉这份标注（连同清单里的 标注 字段） -->\n" + data);
}

/* 清单对象 → 文件文本（一行一页，写法和 new 出来的一致） */
function 清单文本(清单) {
  const L = ["/* 页面清单（prototype-cli plan 按方案生成；改流程就改方案再跑一次 plan）",
    "   流程框：画布上每个虚线框一组，框内一页一行；箭头 = 到同框下一页的连线，分支 = 其他去向（到 写卡片名称或页名）",
    "   自动: true 的线是系统自动的流转（虚线，页面上不用有跳转）；状态卡 文件: '原型/xx.html?scene=名称'",
    "   页面上的跳转（data-go=\"目标页名\"）和这里的连线一一对得上，体检会核对 */",
    "window.画布清单 = {",
    "  标题: " + val(清单.标题) + ",",
    "  导出文件名: " + val(清单.导出文件名) + ",",
    "  名称: " + val(清单.名称) + ",",
    "",
    "  流程框: ["];
  清单.流程框.forEach((f) => {
    L.push("    {", "      名称: " + val(f.名称) + "," + (f.标题色 ? " 标题色: " + val(f.标题色) + "," : ""), "      页面: [");
    f.页面.forEach((p) => L.push("        " + val(p) + ","));
    L.push("      ],", "    },");
  });
  L.push("  ],", "};", "");
  return L.join("\n");
}

/* 按方案重排清单、算出要建 / 要重建 / 要删的页面和标注。不写盘（写入在 写盘 里）。
   opts.让位：当作不存在的页面文件（见文件头） */
function 计划(root, 方案, opts) {
  const 让位 = new Set((opts && opts.让位) || []);
  const 旧文本 = 读(root, "页面清单.js");
  const 旧 = 旧文本 === null ? null : jsObject.读取(旧文本, "画布清单");
  const 旧清单 = 旧 && 旧.ok ? 旧.值 : null;
  const 旧页 = new Map();
  ((旧清单 && 旧清单.流程框) || []).forEach((f) => (f && f.页面 ? f.页面 : []).forEach((p) => { if (p && p.文件) 旧页.set(String(p.文件), p); }));
  const 标题 = 方案.标题 || (旧清单 && 旧清单.标题) || path.basename(root);
  const 清单 = {
    标题,
    导出文件名: 方案.导出文件名 || (旧清单 && 旧清单.导出文件名) || (标题 + "-画布"),
    名称: 方案.名称 || (旧清单 && 旧清单.名称) || 标题,
    流程框: [],
  };
  /* 每个页面文件的待确认问题（页的 + 挂在它上面的流程 / 全局问题） */
  const 问题表 = new Map();
  const 记问题 = (文件基, 标题文字, 说明) => {
    if (!问题表.has(文件基)) 问题表.set(文件基, []);
    问题表.get(文件基).push({ 标题: 标题文字, 说明 });
  };
  方案.流程框.forEach((f, fi) => {
    const 框 = { 名称: f.名称 };
    if (f.标题色) 框.标题色 = f.标题色;
    框.页面 = f.页面.map((p, pi) => {
      const 文件 = "原型/" + p.文件基 + ".html" + (p.状态 ? "?scene=" + p.状态 : "");
      const e = { 文件, 名称: p.卡名 };
      const 旧p = 旧页.get(文件) || {};
      if (p.箭头) e.箭头 = p.箭头;
      if (p.自动) e.自动 = true;
      if (p.分支.length) e.分支 = p.分支.length === 1
        ? Object.assign({ 到: p.分支[0].页.卡名, 文字: p.分支[0].文字 }, p.分支[0].自动 ? { 自动: true } : {}, p.分支[0].文字色 ? { 文字色: p.分支[0].文字色 } : {})
        : p.分支.map((b) => Object.assign({ 到: b.页.卡名, 文字: b.文字 }, b.自动 ? { 自动: true } : {}, b.文字色 ? { 文字色: b.文字色 } : {}));
      布局字段.forEach((k) => { if (p[k] !== undefined) e[k] = p[k]; });
      if (p.锚) e.锚 = p.锚页.卡名;
      保留字段.forEach((k) => { if (旧p[k] !== undefined) e[k] = 旧p[k]; });
      p.待确认.forEach((q) => 记问题(p.文件基, "【待确认】" + q));
      if (pi === 0) f.待确认.forEach((q) => 记问题(p.文件基, "【待确认·流程「" + f.名称 + "」】" + q));
      if (fi === 0 && pi === 0) 方案.待确认.forEach((q) => 记问题(p.文件基, "【待确认】" + q));
      p.清单条目 = e;
      return e;
    });
    清单.流程框.push(框);
  });
  /* 按页面文件归组（底页 + 它的状态页） */
  const 文件组 = new Map();
  方案.流程框.forEach((f) => f.页面.forEach((p) => {
    if (!文件组.has(p.文件基)) 文件组.set(p.文件基, []);
    文件组.get(p.文件基).push(p);
  }));
  const 结果 = { 清单文本: "", 新建页面: [], 重建骨架: [], 已填: [], 注销: [], 删除页面: [], 让位: [...让位], 写标注: [], 删标注: [], 保留标注: [], 待确认: 0, 写菜单: false };
  let 待确认数 = 0;
  for (const [文件基, 页们] of 文件组) {
    const rel = "原型/" + 文件基 + ".html";
    const 已有 = 让位.has(rel) ? null : 读(root, rel);
    if (已有 === null) 结果.新建页面.push({ 文件: rel, 文本: 骨架页(方案, 文件基, 页们) });
    else if (已有.includes(骨架标记)) 结果.重建骨架.push({ 文件: rel, 文本: 骨架页(方案, 文件基, 页们) });
    else 结果.已填.push(rel);
    /* 标注：有待确认 → 写（只在我们自己生成的那份上覆盖；这一页挂着用户自己的标注时不抢，记进 保留标注）；
       没有待确认了 → 我们生成的那份删掉。标注只挂在底页上（没有底页就挂第一张状态卡） */
    const 标注rel = "标注/" + 文件基 + "-标注.html";
    const 问题 = 问题表.get(文件基) || [];
    const 旧标注 = 读(root, 标注rel);
    const 挂哪张 = 页们.find((p) => !p.状态) || 页们[0];
    if (问题.length) {
      待确认数 += 问题.length;
      const 自己的 = typeof 挂哪张.清单条目.标注 === "string" && 挂哪张.清单条目.标注 !== 标注rel && 读(root, 挂哪张.清单条目.标注) !== null;
      if (自己的) 结果.保留标注.push({ 文件: 标注rel, 原因: "「" + 挂哪张.清单条目.标注 + "」已挂在这一页上，待确认没有另写标注" });
      else {
        页们.forEach((p) => { delete p.清单条目.标注; });
        挂哪张.清单条目.标注 = 标注rel;
        if (旧标注 === null || 旧标注.includes(待确认标记)) 结果.写标注.push({ 文件: 标注rel, 文本: 标注文本(文件基 + " 待确认", 问题) });
      }
    } else if (旧标注 !== null && 旧标注.includes(待确认标记)) {
      结果.删标注.push(标注rel);
      页们.forEach((p) => { if (p.清单条目.标注 === 标注rel) delete p.清单条目.标注; });
    }
  }
  /* 清单里多出来的页：还是骨架 → 连文件和我们生成的标注一起删；填过 → 只注销 */
  for (const [文件, p] of 旧页) {
    const base = String(文件).split("?")[0];
    const 文件基 = base.slice(base.lastIndexOf("/") + 1).replace(/\.html?$/i, "");
    if (文件组.has(文件基) || 让位.has(base)) continue;
    const text = 读(root, base);
    if (text !== null && text.includes(骨架标记)) {
      const 标注 = typeof p.标注 === "string" ? p.标注 : "";
      const 标注内 = 标注 ? 读(root, 标注) : null;
      结果.删除页面.push({ 文件: base, 标注: 标注 && 标注内 !== null && 标注内.includes(待确认标记) ? 标注 : "" });
    } else 结果.注销.push({ 文件: base });
  }
  结果.待确认 = 待确认数;
  结果.标题 = 标题;
  结果.清单文本 = 清单文本(清单);
  return 结果;
}

/* 真正写盘：页面和标注先写，清单最后写；删的最后做。opts.菜单 = true 时顺带写 菜单.js（方案里给了 菜单，或是刚建的新项目） */
function 写盘(root, r, opts) {
  const 改了 = [];
  const 写 = (rel, 文本) => {
    const w = writeAtomic(inside(root, rel), 文本);
    if (!w.ok) throw new Error(rel + " 写入失败：" + w.error);
    改了.push(rel);
  };
  r.写标注.forEach((f) => 写(f.文件, f.文本));
  r.新建页面.forEach((f) => 写(f.文件, f.文本));
  r.重建骨架.forEach((f) => 写(f.文件, f.文本));
  if (opts && opts.菜单) 写("原型/组件/公共/菜单.js", 菜单文本(opts.方案, r.标题));
  写("页面清单.js", r.清单文本);
  const 删 = (rel) => {
    try { fs.unlinkSync(inside(root, rel)); 改了.push(rel + "（删除）"); } catch (err) { /* 本来就不在 */ }
  };
  r.删除页面.forEach((x) => { 删(x.文件); if (x.标注) 删(x.标注); });
  r.删标注.forEach(删);
  /* 让位的占位页：方案里没有同名的页才删（有的话上面已经写成骨架了） */
  r.让位.forEach((rel) => { if (!改了.includes(rel)) 删(rel); });
  return 改了;
}

/* 应用方案：返回计划（dryRun 时只算不写） */
function 应用(root, 方案, opts) {
  const r = 计划(root, 方案, opts);
  r.改了 = opts && opts.dryRun ? [] : 写盘(root, r, opts);
  return r;
}

module.exports = { 读方案, 规范方案, 骨架页, 标注文本, 清单文本, 菜单文本, 出线, 计划, 应用, 骨架标记, 待确认标记, 菜单图标 };
