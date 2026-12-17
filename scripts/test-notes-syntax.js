/* T0 渲染器无回归 + 新语法断言（笔记区重构 第 2 步的「尺子」）。Node 里跑，不需要浏览器。
   用法：
     node scripts/test-notes-syntax.js              跑全部：T0 + 新语法断言 + 全语法样例笔记
     node scripts/test-notes-syntax.js --重建基线   用【当前】渲染器重建 scripts/fixtures/notes-render-golden.json
   基线（golden）的口径：存量笔记（assets/template/笔记 和 corpus/notes-demo/笔记 两个目录下的
   全部 .md）的正文（资源/笔记库.js 的 parseNote 取）各用改动前的渲染器渲染一遍，键是仓库相对路径、
   值是渲染出的 HTML。改 渲染器 之前必须先有基线；之后任何时候重开工作，都先跑一次本测试：
   T0 逐字节比对，动过渲染器还想重建基线必须显式 --重建基线（那是「接受新输出」的决定）。
   - 没有 corpus/ 目录时，基线里语料那部分自动跳过并在汇总里说明（其余照跑）。
   - 基线里没有、现在新加的笔记（比如全语法样例）不算失败，只提示不在基线里。
   退出码：全部通过 0，有失败 1。 */

"use strict";
const fs = require("fs");
const path = require("path");
const 笔记库 = require("../assets/template/资源/笔记库.js");

const 根 = path.resolve(__dirname, "..");
const 渲染器文件 = path.join(根, "assets", "template", "资源", "笔记渲染.js");
const 基线文件 = path.join(根, "scripts", "fixtures", "notes-render-golden.json");
const 笔记目录s = [
  { 前缀: "assets/template/笔记", 目录: path.join(根, "assets", "template", "笔记") },
  { 前缀: "corpus/notes-demo/笔记", 目录: path.join(根, "corpus", "notes-demo", "笔记") },
];
const 样例笔记相对 = "corpus/notes-demo/笔记/N-首页/全语法样例.md";

/* ---------- 加载渲染器：经典脚本，读源码后在空 window 上执行，取 window.笔记渲染 ---------- */
function 加载渲染器() {
  const 源 = fs.readFileSync(渲染器文件, "utf8");
  const window对象 = {};
  const 渲染 = new Function("window", 源 + "\nreturn window.笔记渲染;")(window对象);
  if (typeof 渲染 !== "function") throw new Error("加载渲染器失败：" + 渲染器文件);
  return 渲染;
}

/* ---------- 收集存量笔记：仓库相对路径（/ 分隔）→ 正文 ---------- */
function 收集笔记() {
  const out = {};
  const walk = (dir, 前缀) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (err) { return; }
    entries.sort((a, b) => (a.name < b.name ? -1 : 1));
    for (const e of entries) {
      if (e.name.startsWith(".") || e.name.startsWith("_")) continue;
      const rel = 前缀 ? 前缀 + "/" + e.name : e.name;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) { walk(full, rel); continue; }
      if (!/\.md$/i.test(e.name)) continue;
      const parsed = 笔记库.parseNote(fs.readFileSync(full, "utf8"));
      out[rel] = parsed.错误 ? "" : (parsed.正文 || "");
    }
  };
  for (const d of 笔记目录s) walk(d.目录, d.前缀);
  return out;
}

let 通过 = 0;
let 失败 = 0;
let 跳过 = 0;
const 失败明细 = [];
function 断言(名称, ok, 说明) {
  if (ok) { 通过 += 1; console.log("✔ " + 名称); }
  else {
    失败 += 1;
    失败明细.push(名称);
    console.log("✘ " + 名称 + (说明 ? "\n    " + String(说明).split("\n").join("\n    ") : ""));
  }
}

/* 渲染一篇正文（选项原样透传），出错返回 { 错误 } 不抛 */
function 渲染(渲染器, 正文, 选项) {
  try { return { html: 渲染器(正文, 选项) }; }
  catch (err) { return { 错误: err && err.message ? err.message : String(err) }; }
}
/* 两段 HTML 的第一处差异（给失败信息用） */
function 首差异(a, b) {
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i += 1) {
    if (a.charAt(i) !== b.charAt(i)) {
      return "第 " + i + " 个字符起不同：\n    基线：" + JSON.stringify(a.slice(Math.max(0, i - 20), i + 40)) +
        "\n    当前：" + JSON.stringify(b.slice(Math.max(0, i - 20), i + 40));
    }
  }
  return "长度不同：" + a.length + " vs " + b.length;
}

/* ---------- 重建基线 ---------- */
function 重建基线(渲染器) {
  const 笔记 = 收集笔记();
  const 基线 = {};
  let 坏 = 0;
  for (const rel of Object.keys(笔记)) {
    const r = 渲染(渲染器, 笔记[rel]);
    if (r.错误) { console.log("✘ 渲染失败：" + rel + "（" + r.错误 + "）"); 坏 += 1; continue; }
    基线[rel] = r.html;
  }
  if (坏) { console.log("\n有渲染失败的笔记，基线没写。"); process.exitCode = 1; return; }
  fs.mkdirSync(path.dirname(基线文件), { recursive: true });
  const keys = Object.keys(基线).sort();
  const 排好 = {};
  for (const k of keys) 排好[k] = 基线[k];
  fs.writeFileSync(基线文件, JSON.stringify(排好, null, 2) + "\n", "utf8");
  console.log("基线已重建：" + 基线文件);
  console.log("  存量笔记 " + keys.length + " 篇（assets/template/笔记 " +
    keys.filter((k) => k.indexOf("assets/") === 0).length + " 篇、corpus/notes-demo " +
    keys.filter((k) => k.indexOf("corpus/") === 0).length + " 篇）");
}

/* ---------- T0：逐字节比对基线 ---------- */
function 跑T0(渲染器) {
  let 基线 = null;
  try { 基线 = JSON.parse(fs.readFileSync(基线文件, "utf8")); } catch (err) { 基线 = null; }
  if (!基线 || typeof 基线 !== "object") {
    断言("T0 基线文件存在且可读", false, 基线文件 + " 读不出来（先跑 node scripts/test-notes-syntax.js --重建基线）");
    return;
  }
  const 现在 = 收集笔记();
  const corpus缺 = !fs.existsSync(path.join(根, "corpus", "notes-demo"));
  let 比了 = 0, 跳过数 = 0;
  for (const rel of Object.keys(基线).sort()) {
    if (corpus缺 && rel.indexOf("corpus/") === 0) { 跳过数 += 1; continue; }
    const r = 渲染(渲染器, 现在[rel] === undefined ? "" : 现在[rel]);
    if (r.错误) { 断言("T0 " + rel, false, "渲染抛错：" + r.错误); continue; }
    比了 += 1;
    断言("T0 " + rel, r.html === 基线[rel], "渲染结果和基线不一致\n    " + 首差异(基线[rel], r.html));
  }
  const 新增 = Object.keys(现在).filter((rel) => !(rel in 基线));
  console.log("  T0 汇总：比对 " + 比了 + " 篇" + (跳过数 ? "、跳过（没有 corpus/）" + 跳过数 + " 篇" : "") +
    (新增.length ? "；不在基线里的笔记 " + 新增.length + " 篇（" + 新增.join("、") + "）" : ""));
}

/* ---------- 新语法：每条用最小输入直接断言 ---------- */
function 跑新语法(渲染器) {
  const 有 = (html, 片段) => html.indexOf(片段) !== -1;

  /* --- 反斜杠转义 --- */
  {
    const r = 渲染(渲染器, "\\*重点\\*不是强调\\*");
    断言("转义：行内 \\* 显示成字面星号", !r.错误 && 有(r.html, "<p>*重点*不是强调*</p>") && !有(r.html, "<em>"), r.错误 || r.html);
  }
  {
    const r = 渲染(渲染器, "```\n\\*x 和 \\\\y\n```");
    断言("转义：围栏代码块里的反斜杠原样", !r.错误 && 有(r.html, "<pre><code>\\*x 和 \\\\y</code></pre>"), r.错误 || r.html);
  }
  {
    const r = 渲染(渲染器, "`a\\*b`");
    断言("转义：行内代码里的反斜杠原样", !r.错误 && 有(r.html, "<code>a\\*b</code>"), r.错误 || r.html);
  }
  {
    const r = 渲染(渲染器, "\\甲乙和\\1");
    断言("转义：\\ 后面不是 ASCII 标点时反斜杠保留", !r.错误 && 有(r.html, "<p>\\甲乙和\\1</p>"), r.错误 || r.html);
  }
  {
    const r = 渲染(渲染器, "\\<u\\>字\\</u\\>");
    断言("转义：\\<u\\> 显示成字面的 <u>，不当白名单标签", !r.错误 && 有(r.html, "&lt;u&gt;") && !有(r.html, "<u>字"), r.错误 || r.html);
  }
  {
    const r = 渲染(渲染器, "反斜杠\\\\和\\`反引号");
    断言("转义：\\\\ 与 \\` 各显示成字面字符", !r.错误 && 有(r.html, "<p>反斜杠\\和`反引号</p>"), r.错误 || r.html);
  }
  /* 转义的反引号和行内代码的先后（和 Milkdown 的实测对齐）：\` 不开代码段，闭定界符不看转义 */
  {
    const r = 渲染(渲染器, "\\`a\\`");
    断言("转义：成对的 \\`a\\` 显示成字面的 `a`，不当行内代码", !r.错误 && 有(r.html, "<p>`a`</p>") && !有(r.html, "<code>"), r.错误 || r.html);
  }
  {
    const r = 渲染(渲染器, "`a\\`");
    断言("转义：`a\\` 是行内代码，内容 a\\（闭定界符不看转义）", !r.错误 && 有(r.html, "<code>a\\</code>"), r.错误 || r.html);
  }
  {
    const r = 渲染(渲染器, "\\`a`b\\`");
    断言("转义：\\`a`b\\` → 字面 `a + 代码段 b\\", !r.错误 && 有(r.html, "<p>`a<code>b\\</code></p>"), r.错误 || r.html);
  }

  /* --- 带反引号的行内代码（CommonMark 写法） --- */
  {
    const r = 渲染(渲染器, "`` `code` ``");
    断言("行内代码：两个反引号包住含单反引号的内容", !r.错误 && 有(r.html, "<code>`code`</code>"), r.错误 || r.html);
  }
  {
    const r = 渲染(渲染器, "``a`b``");
    断言("行内代码：两个反引号包住 a`b", !r.错误 && 有(r.html, "<code>a`b</code>"), r.错误 || r.html);
  }
  {
    const r = 渲染(渲染器, "`` 两头空格 ``");
    断言("行内代码：内容两头的单个空格去掉（不是全空格时）", !r.错误 && 有(r.html, "<code>两头空格</code>"), r.错误 || r.html);
  }
  {
    const r = 渲染(渲染器, "`普通`");
    断言("行内代码：单反引号写法照旧", !r.错误 && 有(r.html, "<code>普通</code>"), r.错误 || r.html);
  }

  /* --- <br> 三种写法一致 --- */
  {
    const a = 渲染(渲染器, "第一行\n<br>\n第二行");
    const b = 渲染(渲染器, "第一行\n<br/>\n第二行");
    const c = 渲染(渲染器, "第一行\n<br />\n第二行");
    const ok = !a.错误 && !b.错误 && !c.错误 && a.html === b.html && b.html === c.html;
    断言("白名单 HTML：<br> / <br/> / <br /> 三种写法渲染一致", ok, a.错误 || b.错误 || c.错误 || JSON.stringify([a.html, b.html, c.html]));
  }

  /* --- *** 分割线 --- */
  {
    const r = 渲染(渲染器, "上面\n\n***\n\n下面");
    断言("分割线：*** 算分隔线（和 --- 一样）", !r.错误 && 有(r.html, 'data-type="hr"') && 有(r.html, "<hr>"), r.错误 || r.html);
  }

  /* --- x-page 页面嵌入块 --- */
  {
    const 块 = "```x-page\n原型/新建申请.html?scene=done\n```";
    const 信息 = () => ({ 宽: 1440, 高: 900 });
    const 地址 = (p, s) => "页面视图.html?目标=" + encodeURIComponent(p) + (s ? "&状态=" + encodeURIComponent(s) : "");
    const r1 = 渲染(渲染器, 块, { 页面信息: 信息, 页面地址: 地址 });
    断言("x-page：结构带 note-page / 标题条 / 缩放 iframe，地址来自 页面地址 回调", !r1.错误 &&
      有(r1.html, '<div class="note-page-head">新建申请 · done</div>') &&
      有(r1.html, '<iframe class="note-page-frame" src="页面视图.html?目标=' + encodeURIComponent("原型/新建申请.html") + "&amp;状态=" + encodeURIComponent("done") + '"') &&
      有(r1.html, 'data-w="1440"') && 有(r1.html, 'data-h="900"'), r1.错误 || r1.html);
    const r2 = 渲染(渲染器, 块, { 页面信息: 信息 });
    断言("x-page：没有 页面地址 回调时用默认地址（路径 + 原样查询串）", !r2.错误 &&
      有(r2.html, '<iframe class="note-page-frame" src="原型/新建申请.html?scene=done"'), r2.错误 || r2.html);
    const r3 = 渲染(渲染器, 块);
    断言("x-page：没有 页面信息 回调时输出占位说明，不抛错", !r3.错误 &&
      有(r3.html, '<div class="note-page-missing">页面：原型/新建申请.html?scene=done</div>') &&
      有(r3.html, '<div class="note-page-head">新建申请 · done</div>'), r3.错误 || r3.html);
    const r4 = 渲染(渲染器, "```x-page\n原型/覆盖地址.html\n```", { 页面地址: () => "回调地址.html", 页面信息: () => ({ 宽: 100, 高: 50, 地址: "信息里的地址.html" }) });
    断言("x-page：页面地址 回调存在时以回调为准", !r4.错误 && 有(r4.html, 'src="回调地址.html"'), r4.错误 || r4.html);
    const r5 = 渲染(渲染器, "```x-page\n原型/无状态.html\n```", { 页面信息: 信息 });
    断言("x-page：没有状态参数时标题条只显示页面名", !r5.错误 && 有(r5.html, '<div class="note-page-head">无状态</div>') &&
      !有(r5.html, "无状态 ·"), r5.错误 || r5.html);
    let 抛 = null;
    try { 渲染(渲染器, "```x-page\n\n```", null); } catch (err) { 抛 = err; }
    断言("x-page：空内容的块不抛错", !抛, 抛 && 抛.stack);
    const r6 = 渲染(渲染器, 块, { 页面信息: () => { throw new Error("回调坏了"); } });
    断言("x-page：页面信息 回调抛错时输出占位，不抛错", !r6.错误 && 有(r6.html, "note-page-missing"), r6.错误 || r6.html);
  }

  /* --- 全语法样例笔记 --- */
  {
    const full = path.join(根, 样例笔记相对.split("/").join(path.sep));
    if (!fs.existsSync(full)) {
      断言("全语法样例笔记存在（" + 样例笔记相对 + "）", false, "找不到文件；先跑 node scripts/build-corpus.js");
    } else {
      const parsed = 笔记库.parseNote(fs.readFileSync(full, "utf8"));
      if (parsed.错误) { 断言("全语法样例笔记能解析", false, parsed.错误); }
      else {
        const r = 渲染(渲染器, parsed.正文);
        断言("全语法样例：渲染不抛错", !r.错误, r.错误);
        if (!r.错误) {
          const h = r.html;
          断言("全语法样例：标题 1–6 各一块（data-level）", [1, 2, 3, 4, 5, 6].every((n) => h.indexOf('data-type="h" data-level="' + n + '"') !== -1), "");
          断言("全语法样例：闭合井号的标题去掉尾井号", h.indexOf(">带闭合井号的标题</h2>") !== -1, "");
          断言("全语法样例：强调 / 删除线 / 高亮 / 粗斜体都在", h.indexOf("<strong>") !== -1 && h.indexOf("<em>") !== -1 &&
            h.indexOf("<del>") !== -1 && h.indexOf("<mark>") !== -1 && h.indexOf("<strong><em>") !== -1, "");
          断言("全语法样例：行内代码和带反引号的行内代码都在", h.indexOf("<code>行内代码</code>") !== -1 && h.indexOf("<code>a`b</code>") !== -1, "");
          断言("全语法样例：白名单 HTML（span/u/sub/sup/br/mark）生效", h.indexOf('<span style="color: #f5222d">') !== -1 &&
            h.indexOf("<u>") !== -1 && h.indexOf("<sub>") !== -1 && h.indexOf("<sup>") !== -1 && h.indexOf("<mark>") !== -1 &&
            (h.match(/<br>/g) || []).length >= 2, "");
          断言("全语法样例：不认识的标签转义成文字", h.indexOf("&lt;abbr&gt;") !== -1 && h.indexOf("<abbr>") === -1, "");
          断言("全语法样例：任务列表已办 / 待办", h.indexOf('type="checkbox" disabled checked') !== -1 && h.indexOf('type="checkbox" disabled>') !== -1, "");
          断言("全语法样例：无序 / 有序 / 嵌套列表", h.indexOf("<ul>") !== -1 && h.indexOf("<ol>") !== -1 &&
            /<li[^>]*><div class="note-li-body">[^<]*<\/div><[uo]l>/.test(h), "");
          断言("全语法样例：引用 / 表格 / 两种围栏 / 分割线", h.indexOf("<blockquote>") !== -1 && h.indexOf("<table>") !== -1 &&
            (h.match(/<pre><code>/g) || []).length >= 2 && (h.match(/data-type="hr"/g) || []).length >= 2, "");
          断言("全语法样例：x-html 片段块渲染成 note-frag iframe", h.indexOf('iframe class="note-frag"') !== -1, "");
          断言("全语法样例：x-page 嵌入两块（带状态 / 无状态）", h.indexOf('data-type="page"') !== -1 &&
            h.indexOf('<div class="note-page-head">N-状态页 · done</div>') !== -1 &&
            h.indexOf('<div class="note-page-head">示例页A</div>') !== -1, "");
          断言("全语法样例：转义的字面星号和反斜杠在", h.indexOf("<p>*字面星号") !== -1 && h.indexOf("字面反斜杠\\") !== -1, "");
        }
      }
    }
  }
}

/* ---------- 入口 ---------- */
const 渲染器 = 加载渲染器();
if (process.argv.includes("--重建基线")) {
  重建基线(渲染器);
} else {
  跑T0(渲染器);
  跑新语法(渲染器);
  console.log("\n汇总：通过 " + 通过 + "、失败 " + 失败 + (跳过 ? "、跳过 " + 跳过 : "") +
    (失败明细.length ? "\n失败项：" + 失败明细.join("；") : ""));
  process.exitCode = 失败 ? 1 : 0;
}
