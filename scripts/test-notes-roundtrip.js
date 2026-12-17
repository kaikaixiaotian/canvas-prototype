/* 笔记编辑器内核的往返测试（重构方案第 9 节的 T1 / T2，浏览器里跑）。
   用法：node scripts/test-notes-roundtrip.js [输出目录，默认 out/test-notes-roundtrip]
   前置：node scripts/build-editor.js 已经跑过（测试页直接加载仓库里的实际文件：
     assets/template/资源/编辑器/milkdown/milkdown-kit.js 和 资源/笔记适配.js，
     不拷贝到别处）。没装 Playwright 时按仓库约定提示一句并跳过（退出码 0）。
   语料：assets/template/笔记、corpus/notes-demo/笔记 下的全部 .md（正文用 资源/笔记库.js
     的 parseNote 取；后者由 build-corpus.js 生成，含一篇「全语法样例」），外加一组覆盖
     各种写法的合成样例（语料里还没有「全语法样例」时它就是那一篇的替身）。
   断言：
     T2 未编辑逐字节  每篇 取值() === 正文。
     T1 语义往返      serializer(doc) 得到规范化全文，再 parser 回去和原文档 eq；
                      再序列化一次结果不变。
     T2 改一块其余不变  对每个顶层文本块（段落 / 标题，其它块跳过）在末尾插一个 X，
                      其余每个顶层块的原源码逐字节不变（块范围用 remark.parse 的
                      position 取；被改的那一块不做断言）。改完销毁重建再测下一块。
     显示形态         段内换行是 <br>、==高亮== 是 <mark>、<span style> / <u> /
                      <sub> / <sup> 是真标签、不认识的标签是字面文字、片段块是
                      带 sandbox 的 iframe、只有空格的行是独占一行的节点。
     链接白名单       javascript: / tel: / ftp: 解析不抛错、写回原样、DOM 里没有
                      可点的危险地址；https: / mailto: / #锚点 / _附件/ 正常。
     图片白名单       http / https / data:image / _附件/ 正常成 <img src>，
                      白名单外（javascript: 这类）不加载、画成不可点的文字，
                      写回原样。
     全程没有未捕获的页面错误、没有 console.error。
   全部通过退出码 0，任一失败退出码 1。 */
"use strict";
const path = require("path");
const fs = require("fs");
const { pathToFileURL } = require("node:url");
const { findPlaywright } = require("./lib/playwright-avail.js");

const 仓库 = path.resolve(__dirname, "..");
const 输出目录 = path.resolve(process.argv[2] || path.join(仓库, "out/test-notes-roundtrip"));
const 笔记库 = require(path.join(仓库, "assets/template/资源/笔记库.js"));
const 内核文件 = path.join(仓库, "assets/template/资源/编辑器/milkdown/milkdown-kit.js");
const 适配文件 = path.join(仓库, "assets/template/资源/笔记适配.js");

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok });
  console.log((ok ? "✔ " : "✘ ") + name + (ok || detail === undefined ? "" : "  （" + String(detail).slice(0, 400) + "）"));
}

/* ---------- 语料：模板笔记 + 语料项目笔记（正文取 parseNote 的 正文） ---------- */
function 收集(dir, out) {
  let 列;
  try { 列 = fs.readdirSync(dir); } catch (err) { return out; }
  for (const 名 of 列) {
    const p = path.join(dir, 名);
    if (fs.statSync(p).isDirectory()) 收集(p, out);
    else if (名.endsWith(".md")) out.push(p);
  }
  return out;
}
function 读笔记() {
  const out = [];
  for (const 根 of [path.join(仓库, "assets/template/笔记"), path.join(仓库, "corpus/notes-demo/笔记")]) {
    for (const f of 收集(根, [])) {
      const 名 = path.relative(仓库, f).split(path.sep).join("/");
      const 解 = 笔记库.parseNote(fs.readFileSync(f, "utf8"));
      if (解.错误) { out.push({ 名, 正文: "", 错误: 解.错误 }); continue; }
      out.push({ 名, 正文: 解.正文 || "" });
    }
  }
  return out;
}

/* ---------- 合成样例（草稿实测用过的 12 组 + 显示形态 / 链接白名单两组最小样例） ---------- */
const 样例集 = {
  基本: "# 一级标题\n\n## 二级标题 ##\n\n### 三级标题\n\n段落第一行\n段落第二行\n\n**加粗：**说明，**“引号”**后面\n\n*斜体*、***粗斜***、~~删除线~~、==高亮==、==高亮==说明、==“引号”==、`行内代码`\n",
  标签: "<span style=\"color:red\">红字</span>、<u>下划线</u>、X<sup>2</sup>、H<sub>2</sub>O\n\n第一行<br>第二行\n\n不认识的标签 <div>x</div> 和落单的 <span>没样式</span>\n",
  空白行: "上面一行\n   \n下面一行\n\n普通分段\n",
  列表: "- 清单项\n- [ ] 待办\n- [x] 已办\n  - 嵌套项\n1. 有序一\n2. 有序二\n\n> 引用一\n> 引用二\n",
  表格: "| 列A | 列B |\n| --- | --- |\n| 1 | 2 |\n",
  代码: "~~~js\n代码块\n~~~\n",
  分隔线: "---\n",
  嵌入: "```x-html\n_附件/demo.html\n```\n\n之后一段\n",
  链接图片: "[链接文字](https://example.com \"标题\") 和 ![图片](_附件/a.png)\n\n[页内](#锚点) <https://auto.link>\n",
  转义字符: "星号 * 和波浪 ~ 和反引号 ` 和方括号 [ \n行首井号 # 不是标题\n",
  空段落: "第一段\n\n<br />\n\n第二段\n",
  嵌套标签: "**<u>粗下划线</u>** 和 <span style=\"color:blue\">蓝里的==高亮==</span>\n",
  显示形态: "段落第一行\n段落第二行\n\n==高亮==文字\n\n<span style=\"color:red\">红字</span>、<u>下划线</u>、X<sup>2</sup>、H<sub>2</sub>O\n\n第一行<br>第二行\n\n不认识的标签 <div>x</div>\n\n上面一行\n   \n下面一行\n\n```x-html\n_附件/demo.html\n```\n",
  链接白名单: "[a](javascript:alert(1))、[b](tel:123)、[c](ftp://x) 是白名单外的地址。\n\n正常：[官网](https://example.com)、[邮件](mailto:a@b.example)、[页内](#锚点)、[附件](_附件/demo.html)\n",
  图片白名单: "![好图](https://example.com/a.png) 和 ![附件图](_附件/a.png) 和 ![数据图](data:image/png;base64,AAAA)\n\n![坏图](javascript:alert(1)) 和 ![另一个坏图](ftp://x/b.png)\n",
};

/* ---------- 测试页：file:// 直接加载仓库里的产物和适配层 ---------- */
function 写测试页() {
  const 相对 = path.relative(输出目录, 仓库).split(path.sep).join("/");
  const html = "<!doctype html>\n<html lang=\"zh-CN\">\n<head>\n<meta charset=\"utf-8\">\n<title>笔记编辑器往返测试</title>\n</head>\n<body>\n<div id=\"mount\"></div>\n" +
    "<script src=\"" + 相对 + "/assets/template/资源/编辑器/milkdown/milkdown-kit.js\"></script>\n" +
    "<script src=\"" + 相对 + "/assets/template/资源/笔记适配.js\"></script>\n" +
    "<script>\n" + 页面脚本() + "\n</script>\n</body>\n</html>\n";
  fs.mkdirSync(输出目录, { recursive: true });
  const 文件 = path.join(输出目录, "page.html");
  fs.writeFileSync(文件, html);
  return 文件;
}

/* 页面里的助手：建 / 销毁实例、T1 检查、逐块编辑、显示形态、链接白名单。
   输入输出都是可序列化的。remark 顶层块和文档块的对位在 往返 里算好（链接
   引用定义不产生文档节点），逐块编辑按对位好的文档块下标插字。 */
function 页面脚本() {
  return `
window.建实例 = async function (正文) {
  const 根 = document.createElement('div');
  document.getElementById('mount').replaceChildren(根);
  return await window.笔记适配.创建(根, 正文, { 嵌入地址: function () { return 'about:blank'; } });
};
window.销毁实例 = async function (实例) {
  await 实例.销毁();
  document.getElementById('mount').replaceChildren();
};
/* 未编辑逐字节 + T1（规范化全文、重解析相等、二次序列化幂等）+ 块对位表 */
window.往返 = async function (正文) {
  const MK = window.MilkdownKit;
  const 实例 = await window.建实例(正文);
  try {
    const ctx = 实例.编辑器.ctx;
    const view = ctx.get(MK.core.editorViewCtx);
    const doc = view.state.doc;
    const tree = ctx.get(MK.core.remarkCtx).parse(正文);
    const 映射 = [];
    let pm = 0;
    const kids = tree.children || [];
    for (let i = 0; i < kids.length; i++) {
      if (kids[i].type === 'definition') continue;
      if (pm >= doc.childCount) return { 对齐: false };
      映射.push({ 文档块: pm, 类型: kids[i].type });
      pm += 1;
    }
    const 对齐 = pm === doc.childCount;
    const 未编辑 = 实例.取值();
    let 规范化 = null, 重解析相等 = null, 幂等 = null, 错 = null;
    try {
      规范化 = ctx.get(MK.core.serializerCtx)(doc);
      const doc2 = ctx.get(MK.core.parserCtx)(规范化);
      重解析相等 = doc2.eq(doc);
      幂等 = ctx.get(MK.core.serializerCtx)(doc2) === 规范化;
    } catch (e) { 错 = String((e && e.message) || e); }
    return { 对齐: 对齐, 映射: 映射, 未编辑相同: 未编辑 === 正文, 未编辑: 未编辑, 重解析相等: 重解析相等, 幂等: 幂等, 错: 错, 规范化: 规范化 };
  } finally {
    await window.销毁实例(实例);
  }
};
/* T2 改一块其余不变：在文档第 k 块末尾插一个 X，其余顶层块的原源码逐字节还在写回里 */
window.逐块编辑 = async function (正文, k) {
  const MK = window.MilkdownKit;
  const 实例 = await window.建实例(正文);
  try {
    const ctx = 实例.编辑器.ctx;
    const view = ctx.get(MK.core.editorViewCtx);
    const doc = view.state.doc;
    const tree = ctx.get(MK.core.remarkCtx).parse(正文);
    const kids = (tree.children || []).filter(function (c) { return c.type !== 'definition'; });
    if (!kids.length || kids.length !== doc.childCount || k >= kids.length) return { 对齐: false };
    const 块 = kids[k];
    if (块.type !== 'paragraph' && 块.type !== 'heading') return { 跳过: true, 类型: 块.type };
    const pm块 = doc.child(k);
    if (!pm块.isTextblock) return { 跳过: true, 类型: pm块.type.name };
    let pos = 0;
    for (let i = 0; i < k; i++) pos += doc.child(i).nodeSize;
    pos += 1 + pm块.content.size;
    view.focus();
    view.dispatch(view.state.tr.setSelection(MK.pm.state.TextSelection.create(view.state.doc, pos)).insertText('X'));
    await new Promise(function (r) { setTimeout(r, 260); });
    const 写回 = 实例.取值();
    const 其余 = [];
    for (let j = 0; j < kids.length; j++) {
      if (j === k) continue;
      const b = kids[j];
      if (!b.position) continue;
      const 源块 = 正文.slice(b.position.start.offset, b.position.end.offset);
      其余.push({ j: j, 类型: b.type, ok: 写回.indexOf(源块) !== -1 });
    }
    return { 对齐: true, 写回: 写回, 其余: 其余 };
  } finally {
    await window.销毁实例(实例);
  }
};
/* 显示形态（一个最小样例）：数编辑器 DOM 里的节点 */
window.显示形态 = async function (正文) {
  const 实例 = await window.建实例(正文);
  try {
    const dom = 实例.视图.dom;
    const q = function (s) { return dom.querySelectorAll(s).length; };
    const 框 = dom.querySelector('iframe.note-embed-frame');
    return {
      换行br: q('br[data-type="hardbreak"]') > 0,
      字面br: q('br[data-value]') > 0,
      mark: q('mark') > 0,
      span: q('span[style]') > 0,
      u: q('u') > 0,
      sub: q('sub') > 0,
      sup: q('sup') > 0,
      字面文字: dom.textContent.indexOf('<div>') !== -1,
      空行节点: q('span.note-blank') > 0,
      沙箱: !!框 && 框.getAttribute('sandbox') === 'allow-same-origin',
    };
  } finally {
    await window.销毁实例(实例);
  }
};
/* 链接白名单：危险地址没有可点的 a，白名单外的画成不可点的文字，白名单内的正常 */
window.链接白名单 = async function (正文) {
  const 实例 = await window.建实例(正文);
  try {
    const dom = 实例.视图.dom;
    const 数 = function (选择器) { return dom.querySelectorAll(选择器).length; };
    return {
      写回相同: 实例.取值() === 正文,
      危险a: 数('a[href^="javascript:"]') + 数('a[href^="tel:"]') + 数('a[href^="ftp:"]'),
      不可点: {
        javascript: 数('span.note-link[data-href^="javascript:"]'),
        tel: 数('span.note-link[data-href^="tel:"]'),
        ftp: 数('span.note-link[data-href^="ftp:"]'),
      },
      白名单内: {
        https: 数('a[href^="https:"]'),
        mailto: 数('a[href^="mailto:"]'),
        锚点: 数('a[href^="#"]'),
        附件: 数('a[href^="_附件/"]'),
      },
    };
  } finally {
    await window.销毁实例(实例);
  }
};
/* 图片白名单：http / https / data:image / _附件/ 成 <img src>；白名单外不加载
   （不带 src，画成 span.note-img-off 文字），写回原样 */
window.图片白名单 = async function (正文) {
  const 实例 = await window.建实例(正文);
  try {
    const dom = 实例.视图.dom;
    const 数 = function (选择器) { return dom.querySelectorAll(选择器).length; };
    return {
      写回相同: 实例.取值() === 正文,
      白名单内: {
        https: 数('img[src^="https:"]'),
        附件: 数('img[src^="_附件/"]'),
        数据: 数('img[src^="data:image/"]'),
      },
      白名单外: {
        不加载文字: 数('span.note-img-off[data-src^="javascript:"]') + 数('span.note-img-off[data-src^="ftp:"]'),
        坏img: 数('img[src^="javascript:"]') + 数('img[src^="ftp:"]'),
      },
    };
  } finally {
    await window.销毁实例(实例);
  }
};
`;
}

/* ---------- 附件占位：语料里的图片 / 片段按相对地址加载（file://），测试页旁边
   放上占位文件，缺资源不算页面错误；被测的两个文件（产物和适配层）始终用仓库里的真实文件 ---------- */
const 占位PNG = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63fcffff3f030005fe02fea7d0b47b0000000049454e44ae426082", "hex");
function 写附件占位(全部) {
  const 引用 = new Set();
  for (const n of 全部) {
    for (const m of n.正文.match(/_附件\/[A-Za-z0-9._-]+/g) || []) 引用.add(m.slice("_附件/".length));
  }
  const 目录 = path.join(输出目录, "_附件");
  fs.mkdirSync(目录, { recursive: true });
  for (const 名 of 引用) {
    const 文件 = path.join(目录, 名);
    if (fs.existsSync(文件)) continue;
    if (/\.png$/i.test(名)) fs.writeFileSync(文件, 占位PNG);
    else if (/\.html?$/i.test(名)) fs.writeFileSync(文件, "<!doctype html>\n<meta charset=\"utf-8\">\n<p>占位片段（往返测试用）</p>\n");
    else fs.writeFileSync(文件, "");
  }
  return 引用.size;
}

/* ---------- 主流程 ---------- */
async function main() {
  const pw = findPlaywright();
  if (!pw.ok) {
    console.log("跳过 笔记编辑器往返测试：" + pw.提示);
    process.exit(0);
  }
  for (const f of [内核文件, 适配文件]) {
    if (!fs.existsSync(f)) {
      console.error("✘ 缺 " + path.relative(仓库, f) + "，先跑 node scripts/build-editor.js");
      process.exit(1);
    }
  }

  const 笔记们 = 读笔记();
  const 坏笔记 = 笔记们.filter((n) => n.错误 || !n.正文.trim());
  const 好笔记 = 笔记们.filter((n) => !n.错误 && n.正文.trim());
  const 有全语法样例 = 笔记们.some((n) => n.名.includes("全语法"));
  console.log("语料：真实笔记 " + 好笔记.length + " 篇（模板 + corpus；「全语法样例」" + (有全语法样例 ? "已" : "还没") + "在语料里）+ 合成样例 " + Object.keys(样例集).length + " 篇" +
    (坏笔记.length ? "；跳过 " + 坏笔记.length + " 篇（" + 坏笔记.map((n) => n.名 + (n.错误 ? "：" + n.错误 : "：正文为空")).join("；") + "）" : ""));
  check("语料里有笔记", 好笔记.length > 0, "一篇都没有");

  const 页面 = 写测试页();
  const 全部预览 = [];
  for (const n of 好笔记) 全部预览.push({ 正文: n.正文 });
  for (const 正文 of Object.values(样例集)) 全部预览.push({ 正文 });
  const 附件数 = 写附件占位(全部预览);
  const { chromium } = pw.mod;
  const browser = await chromium.launch({ headless: true });
  const errors = [];
  let 逐块数 = 0;
  try {
    const page = await (await browser.newContext({ viewport: { width: 900, height: 700 } })).newPage();
    page.on("pageerror", (e) => errors.push(String(e)));
    page.on("console", (m) => { if (m.type() === "error") errors.push("[console.error] " + m.text()); });
    await page.goto(pathToFileURL(页面).href, { waitUntil: "domcontentloaded" });
    try {
      await page.waitForFunction(() => window.笔记适配 && window.MilkdownKit, null, { timeout: 15000 });
    } catch (err) {
      check("测试页就位（产物和适配层加载成功）", false, "window.笔记适配 / window.MilkdownKit 没就位；页面错误：" + errors.join(" | "));
      throw err;
    }
    check("测试页就位（产物和适配层加载成功）", true);

    /* 每篇（真实笔记 + 合成样例）：未编辑逐字节 + T1 */
    const 全部 = [];
    for (const n of 好笔记) 全部.push({ 名: n.名, 正文: n.正文 });
    for (const [名, 正文] of Object.entries(样例集)) 全部.push({ 名: "样例/" + 名, 正文 });
    const 对齐失败 = [];
    for (const n of 全部) {
      const r = await page.evaluate((正文) => window.往返(正文), n.正文);
      check("T2 未编辑逐字节 · " + n.名, r.未编辑相同, "写回 " + JSON.stringify(r.未编辑).slice(0, 200));
      if (r.对齐 === false) 对齐失败.push(n.名);
      if (!r.未编辑相同) continue;
      check("T1 重解析相等 · " + n.名, r.重解析相等 === true, r.错 || "重解析后的文档和原文档不相等");
      check("T1 规范化幂等 · " + n.名, r.幂等 === true, "二次序列化和第一次不同：" + JSON.stringify(r.规范化).slice(0, 200));
    }
    check("每篇的顶层块都能和文档块对上（改块检查的前提）", 对齐失败.length === 0, "对不上：" + 对齐失败.join("、"));

    /* T2 改一块其余不变：每个顶层文本块各来一次 */
    for (const n of 全部) {
      const r = await page.evaluate((正文) => window.往返(正文), n.正文);
      if (!r.未编辑相同 || r.对齐 === false) continue;
      let 跳过块 = 0, 坏块 = [];
      for (const 项 of r.映射) {
        if (项.类型 !== "paragraph" && 项.类型 !== "heading") { 跳过块 += 1; continue; }
        const e = await page.evaluate(({ 正文, k }) => window.逐块编辑(正文, k), { 正文: n.正文, k: 项.文档块 });
        逐块数 += 1;
        if (e.跳过) { 跳过块 += 1; continue; }
        if (e.对齐 === false) { 坏块.push(项.文档块 + "(对不上)"); continue; }
        const 坏 = e.其余.filter((x) => !x.ok);
        if (坏.length) 坏块.push("块" + 坏.map((x) => x.j + "(" + x.类型 + ")").join("、") + " 的原源码不在写回里");
      }
      check("T2 改一块其余不变 · " + n.名, 坏块.length === 0,
        "测了 " + (r.映射.length - 跳过块) + " 个文本块（跳过 " + 跳过块 + " 个非文本块）；" + 坏块.slice(0, 3).join("；"));
    }

    /* 显示形态（一个最小样例） */
    const 形态 = await page.evaluate((正文) => window.显示形态(正文), 样例集.显示形态);
    check("显示形态：段内换行画成 <br>", 形态.换行br, JSON.stringify(形态));
    check("显示形态：行内 <br> 标签画成真换行", 形态.字面br, JSON.stringify(形态));
    check("显示形态：==高亮== 画成 <mark>", 形态.mark, JSON.stringify(形态));
    check("显示形态：<span style> 是真标签", 形态.span, JSON.stringify(形态));
    check("显示形态：<u> / <sub> / <sup> 是真标签", 形态.u && 形态.sub && 形态.sup, JSON.stringify(形态));
    check("显示形态：不认识的标签是字面文字", 形态.字面文字, JSON.stringify(形态));
    check("显示形态：只有空格的行是独占一行的节点", 形态.空行节点, JSON.stringify(形态));
    check("显示形态：片段块是带 sandbox 的 iframe", 形态.沙箱, JSON.stringify(形态));

    /* 链接白名单 */
    const 链 = await page.evaluate((正文) => window.链接白名单(正文), 样例集.链接白名单);
    check("链接白名单：javascript: / tel: / ftp: 解析不抛错、写回原样", 链.写回相同, JSON.stringify(链));
    check("链接白名单：DOM 里没有可点的危险地址", 链.危险a === 0, JSON.stringify(链));
    check("链接白名单：危险地址画成不可点的文字（span.note-link ×3）",
      链.不可点.javascript === 1 && 链.不可点.tel === 1 && 链.不可点.ftp === 1, JSON.stringify(链.不可点));
    check("链接白名单：https: / mailto: / #锚点 / _附件/ 正常可点",
      链.白名单内.https === 1 && 链.白名单内.mailto === 1 && 链.白名单内.锚点 === 1 && 链.白名单内.附件 === 1, JSON.stringify(链.白名单内));

    /* 图片白名单 */
    const 图 = await page.evaluate((正文) => window.图片白名单(正文), 样例集.图片白名单);
    check("图片白名单：javascript: / ftp: 解析不抛错、写回原样", 图.写回相同, JSON.stringify(图));
    check("图片白名单：白名单外不加载（不可点的文字 ×2，没有 img）",
      图.白名单外.不加载文字 === 2 && 图.白名单外.坏img === 0, JSON.stringify(图.白名单外));
    check("图片白名单：http / https / _附件/ / data:image 正常成 <img>",
      图.白名单内.https === 1 && 图.白名单内.附件 === 1 && 图.白名单内.数据 === 1, JSON.stringify(图.白名单内));

    check("逐块编辑跑过文本块", 逐块数 > 0, "一次都没跑");
    check("全程没有未捕获的页面错误、没有 console.error", errors.length === 0, errors.slice(0, 5).join(" | "));
  } finally {
    await browser.close().catch(() => {});
  }

  const failed = results.filter((r) => !r.ok);
  console.log("\n合计 " + results.length + " 条断言（其中逐块编辑 " + 逐块数 + " 次的汇总各算一条），通过 " + (results.length - failed.length) + "，失败 " + failed.length + "；测试页在 " + 输出目录);
  process.exit(failed.length ? 1 : 0);
}

main().catch((err) => { console.error(err); process.exit(1); });
