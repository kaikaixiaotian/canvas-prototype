/* 黄金语料库生成器（2.0 P0，§7 前置）：确定性生成四个语料项目，作为布局自检与规则测试的固定输入。
   用法：node scripts/build-corpus.js [--no-sync] [--only rules,large-84,notes-demo,deep-tree]
   - 引擎直接复制 2.0 模板 assets/template 的 index.html 与 资源/，不带示例页、示例笔记、快照、启动器。
   - 页面是极简 HTML（data-page-size + 画布桥），内容按名称确定性生成。
   - 生成后默认调 scripts/sync-index.js（页面索引 / 笔记清单 / 启动器）。
   重建结果与语料目录现有内容一致（确定性）；要改语料就改本文件。 */
"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { spawnSync } = require("child_process");

const TEMPLATE = path.resolve(__dirname, "../assets/template"); /* 2.0 模板（引擎 / 组件 / 标注骨架来源） */
const ENGINE_2 = TEMPLATE;                                      /* 语料引擎统一来自 2.0 模板 */
const CORPUS = path.resolve(__dirname, "../corpus");
const flow = require("./lib/flow-rules.js");                     /* 连线表：给语料页面补跳转按钮时和体检用同一套解析 */

/* ---------------- 基础工具 ---------------- */
function ensure(dir) { fs.mkdirSync(dir, { recursive: true }); }
function write(root, rel, content) {
  const f = path.join(root, rel);
  ensure(path.dirname(f));
  fs.writeFileSync(f, content, "utf8");
}
/* 自实现递归复制（Windows 上 fs.cpSync 覆盖已有文件偶发 unlink 报错）：读+写，排除点开头目录 */
function copyTree(srcDir, dstDir) {
  ensure(dstDir);
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
    const s = path.join(srcDir, entry.name), d = path.join(dstDir, entry.name);
    if (entry.isDirectory()) copyTree(s, d);
    else fs.writeFileSync(d, fs.readFileSync(s));
  }
}
function copyEngine(root) {
  ensure(root);
  fs.copyFileSync(path.join(ENGINE_2, "index.html"), path.join(root, "index.html"));
  copyTree(path.join(ENGINE_2, "资源"), path.join(root, "资源"));
}

/* 极简原型页：声明尺寸（可关）、确定性内容、画布桥。
   opts.declare=false 时不写 data-page-size（测清单兜底 / 默认尺寸）；
   opts.notes=true 时带 shell / btn-new / member-list / done-dialog 等笔记锚点；
   opts.jumps 是这一页在清单里引出的连线的目标页名（2.3 图即事实：每条线在页面上要有出处）→ 渲染成一排跳转按钮，
   固定在右上角、不占文档流的高度（语料页面的内容是按声明尺寸配好的，多出一行就会「内容超出卡片」）。 */
function pageHtml(name, title, w, h, opts) {
  const o = opts || {};
  const declare = o.declare === false ? "" : ' data-page-size="' + w + "x" + h + '"';
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) % 360;
  const hue = hash;
  const 跳转按钮 = (t) => {
    const q = String(t).split("?scene=");
    return `<button data-go="${q[0]}"${q[1] ? ` data-params="scene=${q[1]}"` : ""} style="padding:2px 10px;margin-left:6px">去 ${q[0]}${q[1] ? "（" + q[1] + "）" : ""}</button>`;
  };
  const jumps = o.jumps && o.jumps.length ? `
<nav style="position:absolute;top:8px;right:12px;z-index:9;opacity:.85">${o.jumps.map(跳转按钮).join("")}</nav>` : "";
  const notesBody = o.notes ? `
<header data-note="shell" style="padding:16px 24px;background:hsl(${hue},45%,92%)">系统外壳 · ${name}</header>
<main style="padding:24px;min-height:calc(100vh - 58px)">
  <button data-note="btn-new" style="padding:8px 20px">新建成员</button>
  <div data-note="member-list" style="margin-top:16px;border:1px solid #ddd;padding:16px">
    <p>成员列表 · ${title}</p><p>林晓 · 产品设计部</p><p>周远 · 研发部</p>
  </div>
  <p><a href="#demo">演示链接</a></p>
  ${o.extraAnchors ? o.extraAnchors.map((k) => `<p data-note="${k}" style="margin-top:8px">${k}</p>`).join("") : ""}
  <div data-scroll style="max-height:140px;overflow:auto;border:1px solid #eee;margin-top:12px">
    ${Array.from({ length: 12 }, (_, i) => "<p>滚动行 " + (i + 1) + " · " + name + "</p>").join("")}
  </div>
</main>
<div id="done-dialog" ${o.sceneDialog ? "" : "hidden"} style="position:absolute;top:120px;left:40px;background:#fff;padding:24px;border:2px solid #888">完成弹窗 · ${name}</div>
<script>if (new URLSearchParams(location.search).get('scene') === 'done')
  document.getElementById('done-dialog').hidden = false;</script>` : `
<header style="padding:16px 24px;background:hsl(${hue},45%,92%)">${name}</header>
<main data-note="main" style="padding:24px;min-height:calc(100vh - 58px)">
  <h1 style="font-size:24px">${title}</h1>
  <p>语料页面 ${name} · 设计尺寸 ${w}×${h}</p>
  <p>固定内容：用于布局、连线、快照的对照输入。</p>
  <p><a href="#demo">演示链接</a></p>
  ${o.extraAnchors ? o.extraAnchors.map((k) => `<p data-note="${k}" style="margin-top:8px">${k}</p>`).join("") : ""}
  <div data-scroll style="max-height:140px;overflow:auto;border:1px solid #eee;margin-top:12px">
    ${Array.from({ length: 12 }, (_, i) => "<p>滚动行 " + (i + 1) + " · " + name + "</p>").join("")}
  </div>
</main>`;
  return `<!DOCTYPE html>
<html lang="zh-CN" data-page-name="${name}"${declare}>
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>*{margin:0;box-sizing:border-box}body{font-family:"Microsoft YaHei",sans-serif}</style>
</head>
<body>${jumps}${notesBody}
${jumps ? '<script src="组件/公共/跳转.js"></script>' : ""}
<script src="../资源/画布桥.js"></script>
</body>
</html>
`;
}

/* 2.3 图即事实：清单里的每条连线（箭头 = 到同框下一页；分支 = 到，数字 / 卡片名称 / 页名 / 编号都按画布的同一套解析）
   在出发页的源码里要有对应的 data-go。语料页面是生成的，按清单给每页补上跳转按钮：返回 Map<页名, [目标…]>，
   目标是状态卡时写成 "页名?scene=状态"。解析直接用体检那份连线表（lib/flow-rules.js），两边永远对得上 */
function 出边(frames) {
  const out = new Map();
  flow.连线表({ 流程框: frames }).线.forEach((e) => {
    if (e.自动) return;                              /* 自动的线页面上不用有跳转 */
    if (!out.has(e.from.文件名)) out.set(e.from.文件名, []);
    const list = out.get(e.from.文件名);
    const to = e.to.状态 ? e.to.文件名 + "?scene=" + e.to.状态 : e.to.文件名;
    if (!list.includes(to)) list.push(to);
  });
  return out;
}

/* 标注：以技能包里的标注模板为底，只换 title 和顶部数据区 */
let ANNOT_SKELETON = null;
function annotHtml(title, lines) {
  if (!ANNOT_SKELETON) {
    ANNOT_SKELETON = fs.readFileSync(path.join(TEMPLATE, "标注/示例-首页-标注.html"), "utf8");
  }
  const body = lines.map((l) => "        " + l).join(",\n");
  const data = "window.标注数据 = {\n  内容: [\n    {\n      底色: '黄',\n      文字: [\n" + body +
    "\n      ],\n    },\n    {\n      底色: '青',\n      图标: '◆',\n      文字: [\n" +
    "        { 正文: '**UI 需设计：**" + title + "的界面需求。' },\n      ],\n    },\n  ],\n};";
  return ANNOT_SKELETON
    .replace(/<title>[\s\S]*?<\/title>/, "<title>" + title + "</title>")
    .replace(/window\.标注数据 = \{[\s\S]*?\n\};/, () => data);
}

/* 清单序列化：中文字段、一行一页 */
function val(x) {
  if (typeof x === "string") return "'" + x.replace(/\\/g, "\\\\").replace(/'/g, "\\'") + "'";
  if (typeof x === "number" || typeof x === "boolean") return String(x);
  if (Array.isArray(x)) return "[ " + x.map(val).join(", ") + " ]";
  if (x && typeof x === "object") return "{ " + Object.entries(x).map(([k, v]) => k + ": " + val(v)).join(", ") + " }";
  return String(x);
}
function manifest(title, exportName, frames) {
  const body = frames.map((f) => "    {\n      名称: '" + f.名称 + "',\n      页面: [\n" +
    f.页面.map((p) => "        " + val(p).replace(/^\{ |\ }$/g, (m) => m) + ",").join("\n") +
    "\n      ],\n    },").join("\n");
  return "/* 黄金语料（build-corpus.js 生成，勿手改） */\nwindow.画布清单 = {\n" +
    "  标题: '" + title + "',\n  导出文件名: '" + exportName + "',\n  流程框: [\n" + body + "\n  ],\n};\n";
}

/* 一个语料项目：收集页面 / 标注 / 笔记，最后统一写盘。
   页面先记规格、done() 时按清单补好跳转再写（跳转要知道清单里的连线，见 出边） */
function project(name, title) {
  const root = path.join(CORPUS, name);
  const frames = [];
  const pages = [];
  return {
    root,
    page(file, ptitle, w, h, opts) { pages.push({ file, ptitle, w, h, opts }); },
    annot(file, atitle, lines) {
      write(root, "标注/" + file + ".html", annotHtml(atitle, lines || [
        "{ 标题: '一、交互说明', 字号: 18 }",
        "{ 正文: '1." + atitle + "的交互逻辑说明。' }",
        "{ 正文: '2.行内加粗用两个星号：**重点内容**。' }",
      ]));
      return "标注/" + file + ".html";
    },
    frame(fname, pagesOfFrame) { frames.push({ 名称: fname, 页面: pagesOfFrame }); },
    note(pageName, file, content) { write(root, "笔记/" + pageName + "/" + file, content); },
    attachment(file, buf) { write(root, "笔记/_附件/" + file, buf); },
    /* 携带 2.0 模板的组件库与图标，并生成固定示例页 A/B（拼装台与笔记回归的夹具）：
       页面内容保持最小，data-note 锚点与旧回归口径一致。 */
    examples() {
      copyTree(path.join(TEMPLATE, "原型/组件"), path.join(root, "原型/组件"));
      copyTree(path.join(TEMPLATE, "原型/图标"), path.join(root, "原型/图标"));
      /* 外壳菜单改成指语料自己的示例页（模板的菜单指着模板的示例页，语料里没有，体检会报死目标） */
      write(root, "原型/组件/公共/菜单.js", [
        "/* 黄金语料的外壳菜单（build-corpus.js 生成，勿手改） */",
        "window.外壳 = {",
        '  title: "示例系统",',
        "  menu: [",
        '    { icon: "home", title: "示例页A", go: "示例页A" },',
        "  ],",
        "};",
        "",
      ].join("\n"));
      const examplePage = (name, title, extra, script) => `<!DOCTYPE html>
<html lang="zh-CN" data-page-name="${name}" data-page-size="1440x900">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<link rel="stylesheet" href="组件/公共/令牌.css">
<link rel="stylesheet" href="组件/公共/基础.css">
</head>
<body>
<div data-note="shell">${title}</div>
${extra}
<script src="组件/公共/跳转.js"></script>
<script src="组件/公共/基础.js"></script>
<script src="../资源/画布桥.js"></script>
${script ? "<script>" + script + "</script>" : ""}
</body>
</html>
`;
      /* 示例页A 在清单里用箭头连到示例页B：页面上要有对应的跳转（2.3 起模板不再带路由表，也不用再复制模板的示例页） */
      write(root, "原型/示例页A.html", examplePage("示例页A", "示例页A · 首页",
        '<div data-note="member-list">成员列表 · 示例页A</div>\n<button data-note="btn-new">新建成员</button>\n<button data-go="示例页B">点击进入下一页</button>'));
      write(root, "原型/示例页B.html", examplePage("示例页B", "示例页B · 详情",
        '<div id="done-dialog" data-note="done-dialog" hidden>已完成弹窗 · 示例页B</div>',
        "if (new URLSearchParams(location.search).get('scene') === 'done') document.getElementById('done-dialog').hidden = false;"));
      this.annot("示例页A-标注", "示例页A 标注");
      const noteHead = (page, comp, name) => "---\n页面: " + page + "\n组件: " + comp + "\n名称: " + name + "\n路径: " + page + " › " + name + "\n---\n\n";
      this.note("示例页A", "member-list.md", noteHead("示例页A", "member-list", "成员列表") + "成员列表评审笔记（语料夹具）。\n");
      this.note("示例页A", "btn-new.md", noteHead("示例页A", "btn-new", "新建成员") + "新建成员按钮评审笔记（语料夹具）。\n");
      this.note("示例页A", "shell.md", noteHead("示例页A", "shell", "示例系统") + "外壳评审笔记（语料夹具）。\n");
      this.note("示例页A", "页面.md", noteHead("示例页A", "@page", "示例页A · 首页") + "整页评审笔记（语料夹具）。\n");
      this.note("示例页B", "done-dialog.md", noteHead("示例页B", "done-dialog", "示例页B › 已完成弹窗") + "完成弹窗评审笔记（语料夹具）。\n");
      frames.unshift({
        名称: "示例流程",
        页面: [
          { 文件: "原型/示例页A.html", 名称: "示例页A · 首页", 标题色: "#F5222D",
            标注: "标注/示例页A-标注.html", 标注名称色: "#F5222D", 箭头: "点击进入下一页" },
          { 文件: "原型/示例页B.html", 名称: "示例页B · 详情" },
        ],
      });
    },
    done() {
      copyEngine(root);
      /* 页面里的跳转脚本（2.3）：没带模板组件库的语料也放一份，页面引用得到 */
      if (!fs.existsSync(path.join(root, "原型/组件/公共/跳转.js"))) {
        write(root, "原型/组件/公共/跳转.js", fs.readFileSync(path.join(TEMPLATE, "原型/组件/公共/跳转.js"), "utf8"));
      }
      /* 2.3 起模板不带路由表：语料目录不重建、旧构建残留的 路由.js 清掉（留着会被体检当成死路由） */
      try { fs.unlinkSync(path.join(root, "原型/组件/公共/路由.js")); } catch (err) { /* 本来就没有 */ }
      /* 笔记编辑器换 Milkdown 后模板不再带 cherry（约 3.1MB，无代码加载）：旧构建残留的整目录清掉 */
      fs.rmSync(path.join(root, "资源/编辑器/cherry"), { recursive: true, force: true });
      /* 故意留了没升级的 .page.js 的语料（双轨对等用）：老项目的路由表跟着留一份空的、合法的——
         声明页壳按老顺序加载它，没有这个文件浏览器会报一条 404 */
      if (frames.some((f) => (f.页面 || []).some((p) => /\.page\.js$/i.test(String(p.文件 || ""))))) {
        write(root, "原型/组件/公共/路由.js",
          "/* 黄金语料的路由表（build-corpus.js 生成，勿手改）：模拟没升级的存量项目；2.3 起跳转写页名、不用它 */\nwindow.路由 = {};\n");
      }
      const jumps = 出边(frames);
      pages.forEach((p) => write(root, "原型/" + p.file + ".html",
        pageHtml(p.file, p.ptitle, p.w, p.h, Object.assign({}, p.opts, { jumps: jumps.get(p.file) || [] }))));
      write(root, "页面清单.js", manifest(title, name + "-画布", frames));
      return root;
    },
  };
}

/* ---------------- 语料 1：规则用例（§4.2 每条一个最小框） ---------------- */
function buildRules() {
  const P = project("rules", "规则语料");
  const pg = (f, w, h, opts) => P.page(f, f, w || 1440, h || 900, opts);

  /* R01 顺序与编号 */
  ["R01-A", "R01-B", "R01-C"].forEach((f) => pg(f));
  P.frame("R01 顺序与编号", [
    { 文件: "原型/R01-A.html", 名称: "R01-A", 箭头: "R01到B" },
    { 文件: "原型/R01-B.html", 名称: "R01-B" },
    { 文件: "原型/R01-C.html", 名称: "R01-C" },
  ]);

  /* R02 换色：标题色 / 标注名称色 / 箭头文字色 / 分支文字色 */
  ["R02-A", "R02-B", "R02-C"].forEach((f) => pg(f));
  P.annot("R02-A-标注", "R02-A 标注");
  P.frame("R02 换色", [
    { 文件: "原型/R02-A.html", 名称: "R02-A", 标题色: "#F5222D", 标注: "标注/R02-A-标注.html",
      标注名称色: "#F5222D", 箭头: "R02提交", 箭头文字色: "#52C41A",
      分支: { 到: "R02-C", 文字: "R02失败", 文字色: "blue" } },
    { 文件: "原型/R02-B.html", 名称: "R02-B" },
    { 文件: "原型/R02-C.html", 名称: "R02-C", 叠放: 1 },
  ]);

  /* R03 换行无连线：回最左 */
  ["R03-A", "R03-B", "R03-C"].forEach((f) => pg(f));
  P.frame("R03 换行无连线", [
    { 文件: "原型/R03-A.html", 名称: "R03-A", 箭头: "R03到B" },
    { 文件: "原型/R03-B.html", 名称: "R03-B" },
    { 文件: "原型/R03-C.html", 名称: "R03-C", 行: 1 },
  ]);

  /* R04 换行有连线：跟上一张卡的列，编号 2-1 / 2-2 */
  ["R04-A", "R04-B", "R04-C", "R04-D"].forEach((f) => pg(f));
  P.frame("R04 换行有连线", [
    { 文件: "原型/R04-A.html", 名称: "R04-A" },
    { 文件: "原型/R04-B.html", 名称: "R04-B", 箭头: "R04下一行" },
    { 文件: "原型/R04-C.html", 名称: "R04-C", 行: 1 },
    { 文件: "原型/R04-D.html", 名称: "R04-D" },
  ]);

  /* R05 分支多目标写法：序号 / 名称 / 编号 / 文件名 */
  ["R05-A", "R05-B", "R05-C", "R05-D", "R05-E", "R05-F"].forEach((f) => pg(f));
  P.frame("R05 分支多目标", [
    { 文件: "原型/R05-A.html", 名称: "R05-A", 箭头: "R05到B", 分支: [
      { 到: 2, 文字: "R05序号到C" },
      { 到: "R05-D页", 文字: "R05名称到D" },
      { 到: "1-2.4", 文字: "R05编号到E" },
      { 到: "R05-F", 文字: "R05文件名到F" },
    ] },
    { 文件: "原型/R05-B.html", 名称: "R05-B" },
    { 文件: "原型/R05-C.html", 名称: "R05-C", 叠放: 1 },
    { 文件: "原型/R05-D.html", 名称: "R05-D页", 叠放: 2 },
    { 文件: "原型/R05-E.html", 名称: "R05-E", 叠放: 3 },
    { 文件: "原型/R05-F.html", 名称: "R05-F", 叠放: 4 },
  ]);

  /* R06 逐行跟随：详情挂标注撑高，下面的行仍逐行对齐 */
  ["R06-列表", "R06-详情", "R06-结果", "R06-通过", "R06-重试"].forEach((f) => pg(f));
  P.annot("R06-详情-标注", "R06-详情 标注");
  P.frame("R06 逐行跟随", [
    { 文件: "原型/R06-列表.html", 名称: "R06-列表" },
    { 文件: "原型/R06-详情.html", 名称: "R06-详情", 叠放: 1, 标注: "标注/R06-详情-标注.html" },
    { 文件: "原型/R06-结果.html", 名称: "R06-结果", 叠放: 2 },
    { 文件: "原型/R06-通过.html", 名称: "R06-通过", 锚: "R06-详情" },
    { 文件: "原型/R06-重试.html", 名称: "R06-重试", 叠放: 1 },
  ]);

  /* R07 分组居中（v1.8）；R08 目标卡提升（v1.9）；R09 矩形整体（v1.10） */
  for (const [tag, lift, rect] of [["R07", false, false], ["R08", true, false], ["R09", true, true]]) {
    const names = ["入口", "分支A", "分支B", "A1", "B1", "B2", "B3"];
    if (rect) names.push("C1", "C2");
    names.forEach((n) => pg(tag + "-" + n));
    const N = (n) => tag + "-" + n;
    const pages = [
      { 文件: "原型/" + N("入口") + ".html", 名称: N("入口"), 箭头: tag + "下一张",
        分支: { 到: N("分支B"), 文字: tag + "另一支" } },
      { 文件: "原型/" + N("分支A") + ".html", 名称: N("分支A"),
        分支: { 到: N("A1"), 文字: tag + "只有一张后续" } },
      { 文件: "原型/" + N("分支B") + ".html", 名称: N("分支B"), 叠放: 1, 分支: [
        { 到: N("B1"), 文字: tag + "到B1" }, { 到: N("B2"), 文字: tag + "到B2" }, { 到: N("B3"), 文字: tag + "到B3" },
      ] },
    ];
    const a1 = { 文件: "原型/" + N("A1") + ".html", 名称: N("A1") };
    if (lift) a1.锚 = N("分支A");
    pages.push(a1);
    ["B1", "B2", "B3"].forEach((n, i) => {
      const p = { 文件: "原型/" + N(n) + ".html", 名称: N(n), 叠放: i + 1, 锚: N("分支B") };
      if (rect && n === "B1") p.分支 = [{ 到: N("C1"), 文字: tag + "到C1" }, { 到: N("C2"), 文字: tag + "到C2" }];
      pages.push(p);
    });
    if (rect) {
      pages.push({ 文件: "原型/" + N("C1") + ".html", 名称: N("C1"), 锚: N("B1") });
      pages.push({ 文件: "原型/" + N("C2") + ".html", 名称: N("C2"), 叠放: 1, 锚: N("B1") });
    }
    P.frame(tag + (rect ? " 矩形整体" : lift ? " 目标卡提升" : " 分组居中"), pages);
  }

  /* R10 跨行连线到行中间（列位留空不占号） */
  ["R10-列表", "R10-详情", "R10-结果", "R10-驳回", "R10-重提"].forEach((f) => pg(f));
  P.frame("R10 跨行到行中间", [
    { 文件: "原型/R10-列表.html", 名称: "R10-列表", 箭头: "R10下一页" },
    { 文件: "原型/R10-详情.html", 名称: "R10-详情", 箭头: "R10下一页" },
    { 文件: "原型/R10-结果.html", 名称: "R10-结果", 分支: { 到: "R10-重提", 文字: "R10情况B" } },
    { 文件: "原型/R10-驳回.html", 名称: "R10-驳回", 行: 1, 箭头: "R10情况A" },
    { 文件: "原型/R10-重提.html", 名称: "R10-重提", 列: 2 },
  ]);

  /* R11 尺寸取值顺序：页面声明 > 清单兜底 > 默认 */
  P.page("R11-声明", "R11-声明", 800, 600);
  P.page("R11-兜底", "R11-兜底", 1440, 900, { declare: false });
  P.page("R11-默认", "R11-默认", 1440, 900, { declare: false });
  P.frame("R11 尺寸取值顺序", [
    { 文件: "原型/R11-声明.html", 名称: "R11-声明", 宽度: 999, 高度: 777 },
    { 文件: "原型/R11-兜底.html", 名称: "R11-兜底", 宽度: 1024, 高度: 768 },
    { 文件: "原型/R11-默认.html", 名称: "R11-默认" },
  ]);

  /* R12 列宽取最宽、列内居中、标注卡同宽 */
  P.page("R12-窄", "R12-窄", 390, 844);
  P.page("R12-中", "R12-中", 1440, 900);
  P.page("R12-宽", "R12-宽", 1920, 1080);
  P.annot("R12-中-标注", "R12-中 标注");
  P.frame("R12 列宽与标注同宽", [
    { 文件: "原型/R12-窄.html", 名称: "R12-窄" },
    { 文件: "原型/R12-中.html", 名称: "R12-中", 叠放: 1, 标注: "标注/R12-中-标注.html" },
    { 文件: "原型/R12-宽.html", 名称: "R12-宽", 叠放: 2 },
  ]);

  /* R13 参数状态页：同一页面不同参数各成一张卡 */
  P.page("R13-状态页", "R13-状态页", 1440, 900);
  P.frame("R13 参数状态页", [
    { 文件: "原型/R13-状态页.html", 名称: "R13-默认态" },
    { 文件: "原型/R13-状态页.html?scene=done", 名称: "R13-完成态", 叠放: 1 },
  ]);

  /* R14 回环：分支指回前面 / 上面 / 左边 */
  ["R14-待审批", "R14-详情", "R14-结果", "R14-驳回", "R14-结果详情"].forEach((f) => pg(f));
  P.frame("R14 回环", [
    { 文件: "原型/R14-待审批.html", 名称: "R14-待审批", 箭头: "R14查看" },
    { 文件: "原型/R14-详情.html", 名称: "R14-详情", 箭头: "R14通过" },
    { 文件: "原型/R14-结果.html", 名称: "R14-结果", 分支: [
      { 到: "R14-结果详情", 文字: "R14查看详情" }, { 到: "R14-详情", 文字: "R14返回修改" },
    ] },
    { 文件: "原型/R14-驳回.html", 名称: "R14-驳回", 行: 1 },
    { 文件: "原型/R14-结果详情.html", 名称: "R14-结果详情", 列: 2, 分支: [
      { 到: "R14-待审批", 文字: "R14回列表" }, { 到: "R14-驳回", 文字: "R14去驳回" }, { 到: "R14-结果", 文字: "R14收起" },
    ] },
  ]);

  /* R15 标注挂接：下方 200、同宽、-b 编号、默认名称 */
  ["R15-A", "R15-B"].forEach((f) => pg(f));
  P.annot("R15-A-标注", "R15-A 标注");
  P.annot("R15-B-标注", "R15-B 标注");
  P.frame("R15 标注挂接", [
    { 文件: "原型/R15-A.html", 名称: "R15-A", 标注: "标注/R15-A-标注.html" },
    { 文件: "原型/R15-B.html", 名称: "R15-B", 标注: "标注/R15-B-标注.html", 标注名称: "R15自定义标注名" },
  ]);

  /* R16 手写编号：跨框连续 */
  ["R16-A", "R16-B"].forEach((f) => pg(f));
  P.annot("R16-A-标注", "R16-A 标注");
  P.frame("R16 手写编号", [
    { 文件: "原型/R16-A.html", 名称: "R16-A", 编号: "3-1", 标注: "标注/R16-A-标注.html" },
    { 文件: "原型/R16-B.html", 名称: "R16-B", 编号: "3-2" },
  ]);

  /* R17 锚卡带标注（2.3.4）：对齐只算页卡（标注不参与），避让按整体（标注不叠到下面的卡上）。
     D 带标注、锚向 B，E 跟着 D（逐行跟随）；T 是两张带标注的组（G1、G2）的目标 */
  ["R17-B", "R17-C", "R17-D", "R17-E", "R17-T", "R17-G1", "R17-G2"].forEach((f) => pg(f));
  P.annot("R17-D-标注", "R17-D 标注");
  P.annot("R17-G1-标注", "R17-G1 标注");
  P.annot("R17-G2-标注", "R17-G2 标注");
  P.frame("R17 锚卡带标注", [
    { 文件: "原型/R17-B.html", 名称: "R17-B" },
    { 文件: "原型/R17-C.html", 名称: "R17-C", 叠放: 1 },
    { 文件: "原型/R17-D.html", 名称: "R17-D", 标注: "标注/R17-D-标注.html", 锚: "R17-B" },
    { 文件: "原型/R17-E.html", 名称: "R17-E", 叠放: 1 },
    { 文件: "原型/R17-T.html", 名称: "R17-T" },
    { 文件: "原型/R17-G1.html", 名称: "R17-G1", 标注: "标注/R17-G1-标注.html", 锚: "R17-T" },
    { 文件: "原型/R17-G2.html", 名称: "R17-G2", 叠放: 1, 标注: "标注/R17-G2-标注.html", 锚: "R17-T" },
  ]);

  /* R18 后续被压住（2.3.4）：D 锚向 B1、上面压着 X；B1 和 B2 是锚向 Q 的一组。
     以前这一组被 D 带着往上撞、被避让推回来，来回撞满 12 轮，Q 对不上这一组；现在目标 Q 挪到组的中间 */
  ["R18-Q", "R18-B1", "R18-B2", "R18-X", "R18-D"].forEach((f) => pg(f));
  P.frame("R18 后续被压住", [
    { 文件: "原型/R18-Q.html", 名称: "R18-Q" },
    { 文件: "原型/R18-B1.html", 名称: "R18-B1", 锚: "R18-Q" },
    { 文件: "原型/R18-B2.html", 名称: "R18-B2", 叠放: 1, 锚: "R18-Q" },
    { 文件: "原型/R18-X.html", 名称: "R18-X" },
    { 文件: "原型/R18-D.html", 名称: "R18-D", 叠放: 1, 锚: "R18-B1" },
  ]);

  /* R19 空流程框（2.3.5）：没有卡的框按一张默认页卡在自己的位置上占位（拼清单里刚新建、还没加步骤的流程）。
     以前拿前面各框的卡来算，算出来和第一个框一样大、一样位置，整框叠在它上面 */
  P.frame("R19 空流程框", []);

  /* L01 同右直线（含横线箭头文字） */
  ["L01-A", "L01-B"].forEach((f) => pg(f));
  P.frame("L01 同右直线", [
    { 文件: "原型/L01-A.html", 名称: "L01-A", 箭头: "L01提交" },
    { 文件: "原型/L01-B.html", 名称: "L01-B" },
  ]);

  /* L02 同左返回：靠下 80 口 */
  ["L02-A", "L02-B"].forEach((f) => pg(f));
  P.frame("L02 同左返回", [
    { 文件: "原型/L02-A.html", 名称: "L02-A" },
    { 文件: "原型/L02-B.html", 名称: "L02-B", 分支: { 到: "L02-A", 文字: "L02返回" } },
  ]);

  /* L03 同列正下：竖直直线（名称框唯一例外，含竖排文字） */
  ["L03-A", "L03-B"].forEach((f) => pg(f));
  P.frame("L03 同列正下", [
    { 文件: "原型/L03-A.html", 名称: "L03-A", 分支: { 到: "L03-B", 文字: "L03筛选" } },
    { 文件: "原型/L03-B.html", 名称: "L03-B", 叠放: 1 },
  ]);

  /* L04 同列正上 */
  ["L04-A", "L04-B"].forEach((f) => pg(f));
  P.frame("L04 同列正上", [
    { 文件: "原型/L04-A.html", 名称: "L04-A" },
    { 文件: "原型/L04-B.html", 名称: "L04-B", 叠放: 1, 分支: { 到: "L04-A", 文字: "L04收起" } },
  ]);

  /* L05 同行上下错开：朝向边正中出、偏 80 口进 */
  ["L05-A", "L05-B", "L05-C"].forEach((f) => pg(f));
  P.frame("L05 同行错开", [
    { 文件: "原型/L05-A.html", 名称: "L05-A", 箭头: "L05通过", 分支: { 到: "L05-C", 文字: "L05驳回" } },
    { 文件: "原型/L05-B.html", 名称: "L05-B" },
    { 文件: "原型/L05-C.html", 名称: "L05-C", 叠放: 1 },
  ]);

  /* L06 跨行跨列隔两列及以上：从朝向目标行的边出 */
  ["L06-A", "L06-B", "L06-C", "L06-D", "L06-E"].forEach((f) => pg(f));
  P.frame("L06 跨行远列", [
    { 文件: "原型/L06-A.html", 名称: "L06-A", 箭头: "L06下一页" },
    { 文件: "原型/L06-B.html", 名称: "L06-B", 箭头: "L06下一页" },
    { 文件: "原型/L06-C.html", 名称: "L06-C", 分支: { 到: "L06-E", 文字: "L06情况B" } },
    { 文件: "原型/L06-D.html", 名称: "L06-D", 行: 1, 箭头: "L06情况A" },
    { 文件: "原型/L06-E.html", 名称: "L06-E", 列: 2 },
  ]);

  /* L07 同源两支并线：实心圆点 */
  ["L07-A", "L07-B", "L07-C"].forEach((f) => pg(f));
  P.frame("L07 并线圆点", [
    { 文件: "原型/L07-A.html", 名称: "L07-A", 箭头: "L07到B", 分支: { 到: "L07-C", 文字: "L07到C" } },
    { 文件: "原型/L07-B.html", 名称: "L07-B" },
    { 文件: "原型/L07-C.html", 名称: "L07-C", 叠放: 1 },
  ]);

  /* L08 同源三支并线：空心圆环 */
  ["L08-A", "L08-B", "L08-C", "L08-D"].forEach((f) => pg(f));
  P.frame("L08 并线圆环", [
    { 文件: "原型/L08-A.html", 名称: "L08-A", 箭头: "L08到B", 分支: [
      { 到: "L08-C", 文字: "L08到C" }, { 到: "L08-D", 文字: "L08到D" },
    ] },
    { 文件: "原型/L08-B.html", 名称: "L08-B" },
    { 文件: "原型/L08-C.html", 名称: "L08-C", 叠放: 1 },
    { 文件: "原型/L08-D.html", 名称: "L08-D", 叠放: 2 },
  ]);

  /* L09 汇入同一入口尽早并线：X、Y 各带一张叠放卡（中心都在 Z 上方），两支同进 Z 左缘偏上 80 口 */
  ["L09-X", "L09-X2", "L09-Y", "L09-Y2", "L09-Z"].forEach((f) => pg(f));
  P.frame("L09 汇入并线", [
    { 文件: "原型/L09-X.html", 名称: "L09-X", 分支: { 到: "L09-Z", 文字: "L09-X到Z" } },
    { 文件: "原型/L09-X2.html", 名称: "L09-X2", 叠放: 1 },
    { 文件: "原型/L09-Y.html", 名称: "L09-Y", 分支: { 到: "L09-Z", 文字: "L09-Y到Z" } },
    { 文件: "原型/L09-Y2.html", 名称: "L09-Y2", 叠放: 1 },
    { 文件: "原型/L09-Z.html", 名称: "L09-Z" },
  ]);

  return P.done();
}

/* ---------------- 语料 2：84 卡大项目（性能与三对照） ---------------- */
function buildLarge() {
  const P = project("large-84", "84卡大项目语料");
  for (let f = 0; f < 7; f += 1) {
    const N = (n) => "F" + (f + 1) + "-" + n;
    const defs = [
      ["列表", 1440, 900], ["详情", 1440, 900], ["编辑", f % 2 ? 1920 : 1440, f % 2 ? 1080 : 900],
      ["成功", 390, 844], ["失败", 390, 844], ["审核", 1440, 1400],
      ["审核结果", 1440, 900], ["归档", 1440, 900], ["统计", 1440, 900],
      ["统计详情", 1440, 900], ["设置", 1024, 768], ["设置完成", 1440, 900],
    ];
    defs.forEach(([n, w, h]) => P.page(N(n), N(n), w, h));
    P.annot(N("列表") + "-标注", N("列表") + " 标注");
    P.annot(N("失败") + "-标注", N("失败") + " 标注");
    const e = (n, extra) => Object.assign({ 文件: "原型/" + N(n) + ".html", 名称: N(n) }, extra || {});
    P.frame("流程" + (f + 1), [
      e("列表", { 标注: "标注/" + N("列表") + "-标注.html", 箭头: "F" + (f + 1) + "查看详情" }),
      e("详情", { 箭头: "F" + (f + 1) + "编辑" }),
      e("编辑", { 箭头: "F" + (f + 1) + "提交", 分支: { 到: N("失败"), 文字: "F" + (f + 1) + "校验失败" } }),
      e("成功"),
      e("失败", { 叠放: 1, 标注: "标注/" + N("失败") + "-标注.html", 箭头: "F" + (f + 1) + "人工审核" }),
      e("审核", { 行: 1, 箭头: "F" + (f + 1) + "通过" }),
      e("审核结果", { 箭头: "F" + (f + 1) + "归档" }),
      e("归档", { 分支: { 到: N("列表"), 文字: "F" + (f + 1) + "返回列表" } }),
      e("统计", { 行: 1, 箭头: "F" + (f + 1) + "下钻" }),
      e("统计详情"),
      e("设置", { 箭头: "F" + (f + 1) + "保存" }),
      e("设置完成"),
    ]);
  }
  return P.done();
}

/* ---------------- 语料 3：含笔记项目 ---------------- */
function buildNotes() {
  const P = project("notes-demo", "含笔记语料");
  P.examples();
  /* extraAnchors：页面上多挂几个笔记锚点——「全语法样例」那篇笔记挂在 N-首页 上，
     页面里要有它的 data-note（语料生成的页面高度不变） */
  P.page("N-首页", "N-首页", 1440, 900, { notes: true, extraAnchors: ["全语法样例"] });
  P.page("N-详情", "N-详情", 1440, 900);
  P.page("N-编辑", "N-编辑", 1440, 900);
  P.page("N-状态页", "N-状态页", 1440, 900, { notes: true });
  P.page("N-手机", "N-手机", 390, 844);
  P.annot("N-首页-标注", "N-首页 标注");
  /* 声明式页面（P2 双轨语料）：demo-shell + demo-list 组件、备注锚点、?scene=done 浮层 */
  write(P.root, "原型/N-声明页.page.js", `/* 声明式页面语料（build-corpus.js 生成） */
window.画布页面 = {
  名称: 'N-声明页', 尺寸: '1440x900',
  根: { 组件: 'demo-shell', 属性: { active: '首页', title: '声明式系统' }, 备注: 'shell', 子级: [
    { 标签: 'h1', 文本: '声明式页面', 样式: 'font-size:24px;margin:24px' },
    { 标签: 'button', 类: 'btn btn--primary', 文本: '新建成员', 备注: 'btn-new',
      属性: { 'data-open': 'new-dialog' }, 样式: 'margin:0 24px' },
    { 组件: 'demo-list', 属性: { title: '成员列表', state: 'empty' }, 备注: 'member-list', 样式: 'margin:24px' },
  ] },
  状态: { done: { 浮层: { 标签: 'div', 类: 'modal-mask', 属性: { id: 'new-dialog' }, 子级: [
    { 标签: 'div', 类: 'modal', 子级: [{ 标签: 'p', 文本: '完成弹窗 · 声明式页面' }] },
  ] } } },
};
`);
  P.frame("笔记主流程", [
    { 文件: "原型/N-首页.html", 名称: "N-首页", 标注: "标注/N-首页-标注.html", 箭头: "N查看" },
    { 文件: "原型/N-详情.html", 名称: "N-详情", 箭头: "N编辑" },
    { 文件: "原型/N-编辑.html", 名称: "N-编辑" },
    { 文件: "原型/N-声明页.page.js", 名称: "N-声明页" },
  ]);
  P.frame("笔记状态与手机", [
    { 文件: "原型/N-状态页.html", 名称: "N-状态默认" },
    { 文件: "原型/N-状态页.html?scene=done", 名称: "N-状态完成", 叠放: 1 },
    { 文件: "原型/N-手机.html", 名称: "N-手机" },
  ]);

  /* 附件：确定性内容 → sha256 前 16 位命名 */
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  const pngId = crypto.createHash("sha256").update(png).digest("hex").slice(0, 16);
  const frag = Buffer.from("<div style=\"padding:12px;border:1px solid #ccc\">评审片段：成员卡片</div>", "utf8");
  const fragId = crypto.createHash("sha256").update(frag).digest("hex").slice(0, 16);
  P.attachment(pngId + ".png", png);
  P.attachment(fragId + ".html", frag);

  const head = (page, comp, name) => "---\n页面: " + page + "\n组件: " + comp + "\n名称: " + name + "\n---\n\n";
  P.note("N-首页", "页面.md", head("N-首页", "@page", "N-首页 › 整页") + "整页评审：信息架构通过。\n");
  P.note("N-首页", "shell.md", head("N-首页", "shell", "N-首页 › 外壳") + "外壳导航与主流程对齐。\n");
  P.note("N-首页", "btn-new.md", head("N-首页", "btn-new", "N-首页 › 新建成员按钮") +
    "按钮评审：\n\n- 保留「图标 + 新建成员」。\n- 参考示意图：\n\n![示意图](_附件/" + pngId + ".png)\n\n" +
    "```x-html\n_附件/" + fragId + ".html\n```\n");
  P.note("N-首页", "member-list.md", head("N-首页", "member-list", "N-首页 › 成员列表") + "列表增加批量操作。\n");
  P.note("N-状态页", "done-dialog.md", head("N-状态页", "done-dialog", "N-状态页 › 完成弹窗") +
    "完成态弹窗：文案与主流程一致。\n");
  P.note("N-声明页", "btn-new.md", head("N-声明页", "btn-new", "N-声明页 › 新建成员按钮") +
    "声明式页面的按钮笔记：双轨能力对等验证。\n");
  /* 全语法样例（重构方案 第 8 节第 2 步）：每一种写法各出现一次，是 T1 / T2 / T3 和
     「全语法」的唯一事实来源，别处不要再各写一份。x-page 指向的页面和状态在清单和
     页面里真实存在（N-状态页 的 ?scene=done、示例页A 无状态）；图片 / 片段用语料已有的附件。 */
  P.note("N-首页", "全语法样例.md", head("N-首页", "全语法样例", "N-首页 › 全语法样例") + [
    "# 一级标题",
    "## 二级标题",
    "### 三级标题",
    "#### 四级标题",
    "##### 五级标题",
    "###### 六级标题",
    "## 带闭合井号的标题 ##",
    "",
    "普通一段，**粗体**、*斜体*、***粗斜体***、~~删除线~~、==高亮==、`行内代码`、``a`b``、`` `code` `` 都在这一段。",
    "段内换行的第二行",
    " ",
    "只有空格的行上面留了一个空行，这一行是第三行。",
    "带 [外部链接](https://example.com/ \"示例站点\") 和图片：",
    "",
    "![界面示意图](_附件/" + pngId + ".png)",
    "",
    "<span style=\"color: #F5222D\">红字</span>、<u>下划线</u>、<sub>下标</sub>、<sup>上标</sup>、<mark>标记</mark>，行内换行<br>写在一行里。",
    "<abbr>不认识的标签</abbr>按文字显示。",
    "",
    "- [x] 已办的事项",
    "- [ ] 待办的事项",
    "",
    "- 无序一",
    "- 无序二",
    "  - 嵌套子项",
    "1. 有序一",
    "2. 有序二",
    "",
    "> 引用一层",
    "> 引用的第二行",
    "",
    "| 列甲 | 列乙 |",
    "| --- | :---: |",
    "| 甲一 | 乙一 |",
    "| 甲二 | 乙二 |",
    "",
    "```js",
    "const 代码块 = \"反斜杠原样 \\\\* 不转义\";",
    "```",
    "",
    "~~~",
    "波浪线围栏，\\* 星号原样",
    "~~~",
    "",
    "---",
    "",
    "***",
    "",
    "```x-html",
    "_附件/" + fragId + ".html",
    "```",
    "",
    "```x-page",
    "原型/N-状态页.html?scene=done",
    "```",
    "",
    "```x-page",
    "原型/示例页A.html",
    "```",
    "",
    "\\*字面星号不是强调\\*，\\\\字面反斜杠\\\\，\\#井号，\\`反引号。",
  ].join("\n") + "\n");
  return P.done();
}

/* ---------------- 语料 4：深层分支树（v1.11） ---------------- */
function buildDeep() {
  const P = project("deep-tree", "深分支树语料");
  /* 一条线 10 层：根 + 9 层分支，每层两张、都锚向上一层第一张，只有第一张继续分支 */
  P.page("D-根", "D-根", 1440, 900);
  const line = [{ 文件: "原型/D-根.html", 名称: "D-根", 箭头: "D到L1A", 分支: { 到: "D-L1B", 文字: "D到L1B" } }];
  for (let i = 1; i <= 9; i += 1) {
    const a = "D-L" + i + "A", b = "D-L" + i + "B";
    const parent = i === 1 ? "D-根" : "D-L" + (i - 1) + "A";
    P.page(a, a, 1440, 900);
    P.page(b, b, 1440, 900);
    const pa = { 文件: "原型/" + a + ".html", 名称: a, 锚: parent };
    if (i < 9) {
      pa.箭头 = "D到L" + (i + 1) + "A";
      pa.分支 = { 到: "D-L" + (i + 1) + "B", 文字: "D到L" + (i + 1) + "B" };
    }
    line.push(pa);
    line.push({ 文件: "原型/" + b + ".html", 名称: b, 叠放: 1, 锚: parent });
  }
  P.frame("一条线10层", line);

  /* 满树 4 层：1 + 2 + 4 + 8 = 15 卡 */
  const tree = [];
  const tname = (depth, idx) => "T" + depth + "-" + idx;
  for (let d = 0; d <= 3; d += 1) {
    for (let i = 0; i < Math.pow(2, d); i += 1) P.page(tname(d, i), tname(d, i), 1440, 900);
  }
  for (let d = 0; d <= 3; d += 1) {
    for (let i = 0; i < Math.pow(2, d); i += 1) {
      const name = tname(d, i);
      const p = { 文件: "原型/" + name + ".html", 名称: name };
      if (d > 0) {
        if (i > 0) p.叠放 = i;
        p.锚 = tname(d - 1, Math.floor(i / 2));
      }
      if (d < 3) {
        p.箭头 = "T到" + tname(d + 1, i * 2);
        p.分支 = { 到: tname(d + 1, i * 2 + 1), 文字: "T到" + tname(d + 1, i * 2 + 1) };
      }
      tree.push(p);
    }
  }
  P.frame("满树4层", tree);
  return P.done();
}

/* ---------------- 入口 ---------------- */
function main() {
  const argv = process.argv.slice(2);
  const onlyIdx = argv.indexOf("--only");
  const only = onlyIdx >= 0 && argv[onlyIdx + 1] ? argv[onlyIdx + 1].split(",") : null;
  const builders = { rules: buildRules, "large-84": buildLarge, "notes-demo": buildNotes, "deep-tree": buildDeep };
  const roots = [];
  for (const [name, build] of Object.entries(builders)) {
    if (only && !only.includes(name)) continue;
    const root = build();
    roots.push(root);
    console.log("已生成语料：" + root);
  }
  if (argv.includes("--no-sync")) return;
  for (const root of roots) {
    const r = spawnSync(process.execPath, [path.join(__dirname, "sync-index.js"), root], { encoding: "utf8" });
    process.stdout.write(r.stdout || "");
    if (r.status !== 0) {
      process.stderr.write(r.stderr || "");
      console.error("同步失败：" + root);
      process.exit(1);
    }
  }
}
main();