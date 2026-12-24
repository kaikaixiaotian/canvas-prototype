/* 体检规则（1.x 的九类；2.3 从 scripts/legacy/lint-prototype.js 搬进 lib，规则和话术一字不变）：
   死链与死路由、内容超出卡片、颜色、重复片段、组件（未定义 / 稳定标记 / 布局）、页面写法、清单、
   笔记（解析校验见 notes.js，级别在 笔记库 里定；另核对启动器）、体积，一次查完。
   lint-2.js 在本文件之上加 2.3.0 的规则（HTML 体检、用户改动核对、图文一致），直接调用，不再起子进程。
   导出：体检(root) → { 问题: [{ 级别, 类别, 文件, 行, 信息, …附加字段 }], 说明: [String] }
     问题对象和 1.x 脚本 --json 输出的问题相同（个别类别带附加字段，如重复片段的 页面）；
     行定位不到是 null，不编造。问题按类别固定顺序、再按文件和行排好。
   能读到 页面索引.js、快照/实测尺寸.json 就用；读不到时跳过对应检查并写进 说明。 */
"use strict";
const fs = require("fs");
const path = require("path");
const core = require("./core.js");
const notesLib = require("./notes.js");
const launcher = require("./launcher.js");
const kitLib = require("./kit.js");
const jsObject = require("./js-object.js");

const CATEGORY_ORDER = ["死链与死路由", "内容超出卡片", "颜色", "重复片段", "组件", "页面写法", "清单", "笔记", "体积"];

/* ---------- 问题收集 ---------- */

/* 一次体检的收集器：问题去重后进 issues，跳过 / 说明进 notes。err / warn / hint 对应三档 */
function collector() {
  const issues = [];
  const notes = [];
  const seenIssue = new Set();
  function add(级别, 类别, 文件, 行, 信息, extra) {
    /* extra.去重键 只用来区分问题（比如重复片段的完整内容），不进输出 */
    const dk = extra && extra.去重键 !== undefined ? String(extra.去重键) : "";
    const key = [级别, 类别, 文件, 行, 信息, dk].join("\u0001");
    if (seenIssue.has(key)) return;
    seenIssue.add(key);
    const item = { 级别, 类别, 文件, 行, 信息 };
    if (extra) {
      const rest = Object.assign({}, extra);
      delete rest.去重键;
      if (Object.keys(rest).length) Object.assign(item, rest);
    }
    issues.push(item);
  }
  return {
    issues, notes,
    err: (c, f, l, m, e) => add("错误", c, f, l, m, e),
    warn: (c, f, l, m, e) => add("警告", c, f, l, m, e),
    hint: (c, f, l, m, e) => add("提示", c, f, l, m, e),
  };
}

/* ---------- 常用正则 ---------- */
const RE_HREF = /(?<!\.)\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/gi; /* (?<!\.) 排除 location.href 这类写法 */
const RE_LOCATION = /\blocation\.href\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
const RE_OPEN = /\bwindow\.open\s*\(\s*(?:"([^"]*)"|'([^']*)')/gi;
const RE_FILE_URI = /file:\/\/\//g;
const RE_DATA_GO = /\bdata-go\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
const RE_STYLE_BLOCK = /<style\b[^>]*>([\s\S]*?)<\/style>/gi;
const RE_CSS_RULE = /[^{}]+\{[^{}]*\}/g;
const RE_HEX_COLOR = /#(?:[0-9a-fA-F]{3,8})\b/g;
const RE_RGB_COLOR = /rgba?\([^()]*\)/g;
const RE_CUSTOM_TAG = /<([a-z][a-z0-9]*-[a-z0-9-]*)(?=[\s/>])/g;
/* 完整的开标签（含属性，属性值里的 > 算在引号里）：给「组件实例要带稳定标记」用 */
const RE_CUSTOM_TAG_FULL = /<([a-z][a-z0-9]*-[a-z0-9-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/g;
const RE_BLOCK_SPLIT = /(?=<(?:div|section|header|footer|main|nav|aside|article|ul|ol|table|form|tbody|thead|tr|li|dl|figure|dialog|details)\b)/gi;

/* 跳过清单：#、javascript:、http(s):、mailto: 以及 data:/blob:/about: */
function skippableLink(v) {
  const t = String(v || "").trim();
  return !t || t.startsWith("#") || /^(javascript|https?|mailto|data|blob|about):/i.test(t);
}

/* 指向的相对 html 在磁盘上存不存在 */
function htmlExists(root, ref, fromDir) {
  const rel = core.cleanRef(ref, fromDir);
  if (!rel || !/\.html?$/i.test(rel)) return null; /* 不以 .html 结尾的不归这条规则管 */
  return { rel, ok: fs.existsSync(path.join(root, rel)) };
}

/* ---------- 1. 死链与死路由 ---------- */
/* 2.3（图即事实）：项目里有 原型/组件/公共/跳转.js 说明已经迁移——HTML 页的 data-go 写目标页名、由 页面清单.js 解析，
   不再查路由表（目标存不存在、图上有线没线由 lint-2 的图文一致体检管）。还没迁移的项目（只有路由.js）照旧查；
   没转成 HTML 的 .page.js 仍靠路由表，也照旧查 */
function checkLinks(root, pages, routes, r) {
  const routeKeys = routes.ok ? new Set(routes.条目.map((x) => x.键)) : null;
  const 按页名跳转 = fs.existsSync(path.join(root, "原型", "组件", "公共", "跳转.js"));
  for (const page of pages) {
    const raw = core.readText(page.绝对路径) || "";
    const src = core.blankHtmlComments(raw);
    const dir = path.posix.dirname(page.文件);

    const linkChecks = [
      { re: RE_HREF, kind: "href" },
      { re: RE_LOCATION, kind: "location.href" },
      { re: RE_OPEN, kind: "window.open" },
    ];
    for (const { re, kind } of linkChecks) {
      for (const m of src.matchAll(re)) {
        const value = m[1] !== undefined ? m[1] : m[2];
        if (skippableLink(value)) continue;
        const target = htmlExists(root, value, dir);
        if (target && !target.ok) {
          r.err("死链与死路由", page.文件, core.lineAt(src, m.index),
            kind + " 指向不存在的页面：" + target.rel);
        }
      }
    }

    for (const fm of src.matchAll(RE_FILE_URI)) {
      r.err("死链与死路由", page.文件, core.lineAt(src, fm.index), "写死的本地绝对路径（file:///…）");
    }

    /* 已迁移项目的 HTML 页按页名跳转，这一段跳过（见函数头） */
    if (!(按页名跳转 && !/\.page\.js$/i.test(page.文件))) {
      for (const dm of src.matchAll(RE_DATA_GO)) {
        const id = (dm[1] !== undefined ? dm[1] : dm[2]).trim();
        if (!id) continue;
        if (routeKeys === null) {
          r.err("死链与死路由", page.文件, core.lineAt(src, dm.index),
            'data-go "' + id + '"：没有可用的 路由.js（未找到或没解析出路由）');
        } else if (!routeKeys.has(id)) {
          r.err("死链与死路由", page.文件, core.lineAt(src, dm.index),
            'data-go "' + id + '" 不在 原型/组件/公共/路由.js 里');
        }
      }
    }
  }

  /* 路由.js 里的目标页面存不存在（「到」写的是相对 原型\ 的路径） */
  if (routes.ok) {
    for (const x of routes.条目) {
      if (!x.到) continue;
      const target = htmlExists(root, x.到, "原型");
      if (target && !target.ok) {
        r.err("死链与死路由", "原型/组件/公共/路由.js", x.行 || null,
          '路由 "' + x.键 + '" 的目标页面不存在：' + target.rel);
      }
    }
  }
}

/* ---------- 2. 内容超出卡片 ---------- */
/* 页面索引.js 读成数据（不执行文件）；读不出来按没有 */
function loadIndex(root) {
  const raw = core.readText(path.join(root, "页面索引.js"));
  if (raw === null) return null;
  const got = jsObject.读取(raw, "页面索引");
  return got.ok && got.值 && typeof got.值 === "object" ? got.值 : null;
}

function checkOverflow(实测, index, r) {
  if (!实测 || !实测.页面) {
    r.notes.push("未找到 快照/实测尺寸.json，跳过「内容超出卡片」检查；运行截图脚本后可检查。");
    return;
  }
  if (!index || !index.页面) {
    r.notes.push("未找到 页面索引.js，「内容超出卡片」的卡片尺寸按 1440×900 兜底；可先运行 scripts/sync-index.js。");
  }
  for (const key of Object.keys(实测.页面)) {
    const m = 实测.页面[key] || {};
    const cw = Number(m.内容宽), ch = Number(m.内容高);
    if (!Number.isFinite(cw) && !Number.isFinite(ch)) continue;
    const card = (index && index.页面 && index.页面[key]) || {};
    const kw = Number(card.宽) > 0 ? Number(card.宽) : 1440;
    const kh = Number(card.高) > 0 ? Number(card.高) : 900;
    const overW = Number.isFinite(cw) ? cw - kw : 0;
    const overH = Number.isFinite(ch) ? ch - kh : 0;
    if (overW <= 0 && overH <= 0) continue;
    const parts = [];
    if (overW > 0) parts.push("宽超 " + Math.round(overW) + "px");
    if (overH > 0) parts.push("高超 " + Math.round(overH) + "px");
    r.err("内容超出卡片", key, null,
      "内容 " + (Number.isFinite(cw) ? Math.round(cw) : "?") + "×" + (Number.isFinite(ch) ? Math.round(ch) : "?") +
      " 超出卡片 " + kw + "×" + kh + "（" + parts.join("、") + "）");
  }
}

/* ---------- 3. 颜色 ---------- */

/* 从一段 css 文本里找出所有色值字面量及其行号（行号基于整份 blanked 内容） */
function collectColors(cssText, offsetInPage, blanked) {
  const found = [];
  const push = (rawText, idx) => {
    const norm = core.normalizeColor(rawText);
    if (!norm) return;
    found.push({ norm, line: core.lineAt(blanked, offsetInPage + idx) });
  };
  for (const m of cssText.matchAll(RE_HEX_COLOR)) push(m[0], m.index);
  for (const m of cssText.matchAll(RE_RGB_COLOR)) push(m[0], m.index);
  return found;
}

function checkColors(root, pages, tokens, r) {
  const exact = new Map(); /* 6位hex → 令牌名 */
  const rgbTokens = []; /* { name, rgb } */
  for (const t of tokens.令牌) {
    const norm = core.normalizeColor(t.值);
    if (!norm) continue;
    if (!exact.has(norm)) exact.set(norm, t.名称);
    rgbTokens.push({ name: t.名称, rgb: core.hexToRgb(norm) });
  }
  const hasTokens = tokens.存在 && rgbTokens.length > 0;

  const checkText = (cssText, offsetInPage, blanked, fileName) => {
    const colors = collectColors(cssText, offsetInPage, blanked);
    for (const c of colors) {
      if (!hasTokens) continue;
      const same = exact.get(c.norm);
      if (same) {
        r.warn("颜色", fileName, c.line, "色值 " + c.norm + " 和令牌 " + same + " 相同，应改用令牌 " + same);
        continue;
      }
      const rgb = core.hexToRgb(c.norm);
      let best = null;
      for (const t of rgbTokens) {
        const diff = Math.max(Math.abs(rgb[0] - t.rgb[0]), Math.abs(rgb[1] - t.rgb[1]), Math.abs(rgb[2] - t.rgb[2]));
        if (diff <= 8 && (best === null || diff < best.diff)) best = { name: t.name, diff };
      }
      if (best) r.warn("颜色", fileName, c.line, "色值 " + c.norm + " 和令牌 " + best.name + " 只差一点（每通道相差不超过 8），确认是否有意");
    }
    return colors;
  };

  for (const page of pages) {
    const raw = core.readText(page.绝对路径) || "";
    const src = core.blankHtmlComments(raw);
    const distinct = new Set();
    for (const m of src.matchAll(RE_STYLE_BLOCK)) {
      for (const c of checkText(m[1], m.index, src, page.文件)) distinct.add(c.norm);
    }
    if (distinct.size > 12) {
      r.warn("颜色", page.文件, null, "颜色过多：本页内联样式里出现了 " + distinct.size + " 个不同色值（超过 12 个）");
    }
  }

  /* 原型\组件\ 下的 css（组件/公共/令牌.css 是令牌本册，跳过） */
  const compRoot = path.join(root, "原型", "组件");
  if (fs.existsSync(compRoot)) {
    const cssFiles = walkFiles(compRoot).filter((f) => /\.css$/i.test(f) && "公共/令牌.css" !== path.relative(compRoot, f).replace(/\\/g, "/"));
    for (const f of cssFiles) {
      const raw = core.readText(f) || "";
      const src = core.blankHtmlComments(raw);
      const rel = "原型/组件/" + path.relative(compRoot, f).replace(/\\/g, "/");
      checkText(src, 0, src, rel, false);
    }
  }
}

/* ---------- 4. 重复片段（每段只报一条：文件:行号取第一次出现的位置，页面清单 --json 里给全） ---------- */
function normalizeFrag(s) {
  return s.replace(/\s+/g, "");
}

function cssRuleNorms(cssText) {
  const out = [];
  for (const m of cssText.matchAll(RE_CSS_RULE)) {
    const norm = normalizeFrag(m[0]);
    if (norm.length >= 120) out.push(norm);
  }
  return out;
}

function checkDuplicates(root, pages, r) {
  /* 共享 css 里已有的规则不算页面重复 */
  const shared = new Set();
  const compRoot = path.join(root, "原型", "组件");
  if (fs.existsSync(compRoot)) {
    for (const f of walkFiles(compRoot).filter((f) => /\.css$/i.test(f))) {
      for (const norm of cssRuleNorms(core.readText(f) || "")) shared.add(norm);
    }
  }

  /* norm → { pages:Set, first:{文件, 行} }；first 记第一次出现（页面按扫描顺序，即路径序） */
  const styleMap = new Map();
  const htmlMap = new Map();
  for (const page of pages) {
    const raw = core.readText(page.绝对路径) || "";
    const src = core.blankHtmlComments(raw);

    for (const m of src.matchAll(RE_STYLE_BLOCK)) {
      for (const rule of m[1].matchAll(/[^{}]+\{[^{}]*\}/g)) {
        const norm = normalizeFrag(rule[0]);
        if (norm.length < 120) continue;
        if (!styleMap.has(norm)) styleMap.set(norm, { pages: new Set(), first: { 文件: page.文件, 行: core.lineAt(src, m.index + rule.index) } });
        styleMap.get(norm).pages.add(page.文件);
      }
    }

    /* html 片段：style/script 挖空（保留位置，行号才准），从 <body> 起按块级标签切开 */
    const bodyText = src
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, (s) => s.replace(/[^\n]/g, " "))
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, (s) => s.replace(/[^\n]/g, " "));
    let bodyOffset = 0;
    const bodyIdx = bodyText.search(/<body\b/i);
    if (bodyIdx !== -1) {
      const gt = bodyText.indexOf(">", bodyIdx);
      if (gt !== -1) bodyOffset = gt + 1;
    }
    /* 对 body 之后的文本找切分点（位置是相对 bodyText 尾段的，要加回 bodyOffset 才是 src 里的位置） */
    const tailStart = bodyOffset;
    const tailText = bodyText.slice(tailStart);
    const starts = [];
    for (const cut of tailText.matchAll(RE_BLOCK_SPLIT)) starts.push(cut.index);   /* 前瞻是零宽匹配，matchAll 自己会往前走一位 */
    for (let i = 0; i < starts.length; i += 1) {
      const from = tailStart + starts[i];
      const to = tailStart + (i + 1 < starts.length ? starts[i + 1] : tailText.length);
      /* 归一化用挖空后的文本（脚本/样式不算进片段内容，跨页才可比），行号用 src 的位置 */
      const norm = normalizeFrag(bodyText.slice(from, to));
      if (norm.length < 200) continue;
      if (!htmlMap.has(norm)) htmlMap.set(norm, { pages: new Set(), first: { 文件: page.文件, 行: core.lineAt(src, from) } });
      htmlMap.get(norm).pages.add(page.文件);
    }
  }

  const report = (map, label, sharedSet) => {
    const hits = [];
    for (const [norm, rec] of map) {
      if (sharedSet && sharedSet.has(norm)) continue;
      const pageList = Array.from(rec.pages).sort();
      if (pageList.length >= 3) hits.push({ norm, pages: pageList, first: rec.first });
    }
    hits.sort((a, b) => b.pages.length - a.pages.length || (a.norm < b.norm ? -1 : 1));
    for (const h of hits) {
      const shown = h.pages.slice(0, 10);
      const tail = h.pages.length > 10 ? " 等 " + h.pages.length + " 个页面" : "";
      r.warn("重复片段", h.first.文件, h.first.行,
        label + "「" + h.norm.slice(0, 40) + "…」出现在 " + h.pages.length + " 个页面里：" + shown.join("、") + tail + "；应抽成组件或共享样式",
        { 页面: h.pages, 去重键: h.norm });
    }
  };
  report(styleMap, "相同样式规则", shared);
  report(htmlMap, "相同 HTML 片段", null);
}

/* ---------- 5. 未定义的组件 ---------- */
function checkComponents(root, pages, r) {
  const compRoot = path.join(root, "原型", "组件");
  const defined = new Set();
  if (fs.existsSync(compRoot)) {
    /* 递归找定义（组件在 组件/<分类>/<标签名>/<标签名>.js；公共/ 下是公共文件，不扫） */
    for (const f of walkFiles(compRoot).filter((f) => /\.js$/i.test(f) && path.relative(compRoot, f).replace(/\\/g, "/").split("/")[0] !== "公共")) {
      const src = core.readText(f) || "";
      for (const m of src.matchAll(/customElements\.define\(\s*(['"])([-\w]+)\1/g)) defined.add(m[2]);
    }
  } else {
    r.notes.push("没有 原型/组件/ 目录，自定义组件按「全部未定义」处理。");
  }
  /* 套件组件（2.3，资源/套件/）：标签以元数据为准（套件.js 用 define("x-row", …) 的小写法注册，上面的正则扫不到） */
  const 免标识 = new Set(); /* 套件里不当内容载体、不要求带稳定标记的组件（布局容器） */
  let 有套件 = false;
  try {
    const kit = kitLib.loadKit(root);
    Object.keys(kit.组件).forEach((tag) => {
      defined.add(tag);
      有套件 = true;
      if (kit.组件[tag].免标识) 免标识.add(tag);
    });
  } catch (err) {
    r.notes.push("套件元数据读不了，套件组件按「全部未定义」处理：" + (err && err.message ? err.message : err));
  }
  for (const page of pages) {
    const raw = core.readText(page.绝对路径) || "";
    const src = core.blankHtmlComments(raw);
    /* 页面里真正用到的标签不在 script/style 的内容里：把这两块挖空再扫（JS 字符串里的 <my-foo>
       不算用了组件）。挖空保留换行，行号和原文一致 */
    const noEmbed = src
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, (s) => s.replace(/[^\n]/g, " "))
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, (s) => s.replace(/[^\n]/g, " "));
    for (const m of noEmbed.matchAll(RE_CUSTOM_TAG)) {
      if (!defined.has(m[1])) {
        r.err("组件", page.文件, core.lineAt(noEmbed, m.index), "未定义的组件 <" + m[1] + ">（原型/组件/ 里找不到 customElements.define" + (有套件 ? "，也不在套件 资源/套件/ 里" : "") + "）");
      }
    }
    /* 稳定标记：自定义组件的实例既没有 data-note 也没有 id 时，笔记挂不到它上面（方案 3.4：
       「新做的组件要求带稳定标记」）。已定义的标签才查——未定义的上面那条错误已经报了。
       同一页同一种标签只报一条（写明个数、行号取第一个实例），免得几十个实例把别的类别挤出显示。
       data-note / id 前面不能是字母数字下划线连字符：data-id、x-id 这类不算带了 id */
    const 无标记 = new Map(); /* 标签名 → { 数, 行 } */
    for (const m of noEmbed.matchAll(RE_CUSTOM_TAG_FULL)) {
      const tag = m[1];
      if (!defined.has(tag) || 免标识.has(tag)) continue;
      const attrs = m[2] || "";
      if (/(?<![\w-])data-note\s*=/i.test(attrs) || /(?<![\w-])id\s*=/i.test(attrs)) continue;
      const rec = 无标记.get(tag) || { 数: 0, 行: core.lineAt(noEmbed, m.index) };
      rec.数 += 1;
      无标记.set(tag, rec);
    }
    for (const [tag, rec] of 无标记) {
      r.warn("组件", page.文件, rec.行,
        rec.数 === 1
          ? "自定义组件 <" + tag + "> 的实例既没有 data-note 也没有 id，笔记挂不到它上面：给标签加一个稳定标记，如 data-note=\"" + tag + "\""
          : "自定义组件 <" + tag + "> 有 " + rec.数 + " 个实例既没有 data-note 也没有 id，笔记挂不到它们上面：给标签加稳定标记，如 data-note=\"" + tag + "\"");
    }
  }
}

/* ---------- 5b. 组件布局（新布局：组件/<分类>/<标签名>/<标签名>.js） ---------- */
/* 组件脚本应放 组件/<分类>/<标签名>/<标签名>.js（文件夹名 = 标签名）。三种不合规都是警告：
   - 直接放在分类文件夹里（组件/外壳/foo.js，旧布局）；
   - 文件夹名和标签名不一致（组件/外壳/bar/foo.js 里定义的是 foo）；
   - 直接放在 组件/ 根下（组件/foo.js，要先归类）。
   公共/ 是保留名字，下面的文件不检查；组件文件夹里的子文件（不定义 customElements.define）
   不算组件脚本，也不检查。 */
function checkComponentLayout(root, r) {
  const compRoot = path.join(root, "原型", "组件");
  if (!fs.existsSync(compRoot)) return;
  for (const f of walkFiles(compRoot).filter((f) => /\.js$/i.test(f))) {
    const relSegs = path.relative(compRoot, f).replace(/\\/g, "/").split("/");
    if (relSegs[0] === "公共") continue;
    const src = core.readText(f) || "";
    for (const m of src.matchAll(/customElements\.define\(\s*(['"])([-\w]+)\1/g)) {
      const layout = core.componentLayoutProblem(relSegs, m[2]);
      if (layout) {
        r.warn("组件", "原型/组件/" + relSegs.join("/"), core.lineAt(src, m.index), layout.提示);
      }
    }
  }
}

/* ---------- 6. 页面写法 ---------- */
function checkPageStyle(pages, r) {
  for (const page of pages) {
    const raw = core.readText(page.绝对路径) || "";
    const src = core.blankHtmlComments(raw);
    /* 尺寸声明、type="module"、fetch( 都只认真实代码：先把 JS 注释去掉（注释里写的旧声明、旧写法
       不算，存量迁移时把旧脚本注释掉很常见）。保留换行，行号和原文一致 */
    const noJsComments = core.stripJsComments(src);
    /* 有没有声明尺寸：和 sync 共用同一套识别（attr / PAGE_W / page-size 字面量） */
    const htmlTagMatch = noJsComments.match(/<html\b[^>]*>/i);
    const decl = core.collectSizeDeclarations(noJsComments, htmlTagMatch ? htmlTagMatch[0] : "", htmlTagMatch ? htmlTagMatch.index : -1);
    if (!decl.声明.length) r.warn("页面写法", page.文件, 1, "页面没有声明尺寸（没有 data-page-size、PAGE_W，page-size 消息里也没有数字字面量）");

    let m = noJsComments.match(/<script\b[^>]*type\s*=\s*(?:"module"|'module')[^>]*>/i);
    if (m) r.err("页面写法", page.文件, core.lineAt(noJsComments, m.index), "<script type=\"module\"> 在 file:// 下不可用");
    m = noJsComments.match(/\bfetch\s*\(/);
    if (m) r.err("页面写法", page.文件, core.lineAt(noJsComments, m.index), "fetch( 在 file:// 下不可用");

    for (const x of src.matchAll(/<(?:script\b[^>]*\bsrc|link\b[^>]*\bhref)\s*=\s*(?:"(https?:\/\/[^"]*)"|'(https?:\/\/[^']*)')/gi)) {
      const url = x[1] !== undefined ? x[1] : x[2];
      r.warn("页面写法", page.文件, core.lineAt(src, x.index), "引用外链脚本或样式：" + url);
    }

    const fixedCount = (src.match(/position\s*:\s*fixed/gi) || []).length;
    if (fixedCount > 0) r.hint("页面写法", page.文件, null, "position:fixed 出现 " + fixedCount + " 次");
  }
}

/* ---------- 7. 清单 ---------- */
function checkManifest(root, scan, r) {
  const manifest = core.extractManifestRefs(root);
  if (!manifest.存在) {
    r.notes.push("没有找到 页面清单.js，跳过清单核对。");
    return;
  }
  const syntaxErr = core.checkManifestSyntax(root);
  if (syntaxErr) {
    r.err("清单", "页面清单.js", null, "页面清单.js 读不出来：" + syntaxErr);
    return;
  }
  const check = core.checkManifest(root, scan, manifest.引用);
  for (const x of check.缺文件) {
    r.err("清单", "页面清单.js", x.行号, "清单引用的文件不存在（" + x.键 + "）：" + x.路径);
  }
  for (const f of check.清单外原型) {
    r.hint("清单", f, null, "清单没引用的原型页（画布不显示）");
  }
  /* 拼清单里隐藏的步骤：用户有意不上画布，说清楚，免得被当成漏登记的页补回清单 */
  for (const f of check.隐藏原型) {
    r.hint("清单", f, null, "清单里隐藏的原型页（拼清单里点眼睛隐藏的：那一行注释掉了，画布不显示）——是有意隐藏的，别加回清单；要显示就在拼清单里点「显示」");
  }
  for (const f of check.清单外标注) {
    r.hint("清单", f, null, "清单没引用的标注页");
  }
}

/* ---------- 7b. 笔记（解析校验和 sync 共用 notes.js，级别在 笔记库 里定） ----------
   错误：头部缺失 / 必填项缺失 / 指向不存在的页面 / 同页同组件标识重复 / 重复的文件名（只差大小写）。
   警告：文件名和组件标识生成的文件名不一致；启动器文件名和当前项目文件夹名不一致、
         或是换主形式（.bat/.vbs）之后留下的旧扩展名启动器；没有 资源/本地服务.js 却有启动器；
         正文里 x-page 页面嵌入块的地址不是项目里的页面 / 页面不在 页面清单.js 里 /
         带的 ?scene=状态 在页面里没有声明（重构方案 3.6、5.9：先按警告上线）。
   提示：笔记/ 里有不被识别的文件；正文为空的笔记（不算有笔记，角标不会显示）。 */
function checkNotes(root, scan, r) {
  const res = notesLib.readNotes(root, scan.pages);
  for (const p of res.问题) {
    const fn = p.级别 === "错误" ? r.err : p.级别 === "警告" ? r.warn : r.hint;
    fn("笔记", p.文件, p.行, p.详情 ? p.信息 + "（" + p.详情 + "）" : p.信息);
  }
  /* 启动器核对：项目根下我们生成的启动器（.vbs 主形式 / .bat 回退，都认）。
     文件夹改过名（启动器名字和当前文件夹对不上）、或换主形式后旧扩展名的启动器还在，
     都给警告；旧的留着不删。 */
  const folder = path.basename(root);
  const ext = launcher.wscriptAvailable() ? "vbs" : "bat";
  for (const name of launcher.listOurLaunchers(root)) {
    const lower = name.toLowerCase();
    if (lower !== folder.toLowerCase() + ".vbs" && lower !== folder.toLowerCase() + ".bat") {
      r.warn("笔记", name, null,
        "启动器 " + name + " 是按旧项目文件夹名生成的，和当前文件夹名（" + folder + "）不一致；不影响使用，跑一次 scripts/sync-index.js 会补一个新的，旧的确认没用可以自己删");
    } else if (lower !== (folder + "." + ext).toLowerCase()) {
      r.warn("笔记", name, null,
        "启动器 " + name + " 是同步脚本以前生成的另一种形式，现在的主启动器是 " + folder + "." + ext + "；旧的留着不删，确认没用了可以自己删");
    }
  }
  /* 项目里没有 资源/本地服务.js 却有我们生成的启动器：双击起不来（它运行 node "资源\本地服务.js"，
     找不到模块直接报错退出）——多半是引擎被换回旧版或启动器是从别处复制来的。 */
  if (!fs.existsSync(path.join(root, "资源", "本地服务.js"))) {
    for (const name of launcher.listOurLaunchers(root)) {
      r.warn("笔记", name, null,
        "项目里没有 资源/本地服务.js（还没升级到新引擎），启动器 " + name + " 双击起不来；在技能目录里跑 node scripts/prototype-cli.js upgrade <项目根> 升级引擎，再跑一次 verify");
    }
  }
  checkNoteXPage(root, r);
}

/* ---------- 7b-2. 笔记正文里的 x-page 页面嵌入（方案 3.6 / 5.9，先按警告上线） ----------
   ```x-page 代码块内容一行是项目里的页面地址，可带 ?scene=状态。三条警告（文件是笔记文件、
   行号是地址那一行）：
   - 地址不是项目里的页面：空内容、http(s)/file 等带协议的绝对地址、以 / 开头的根地址、
     盘符地址、带 .. 段的相对地址——渲染和导出都不加载这种地址（x-page 只认清单里的页面）；
   - 页面不在 页面清单.js 里（清单引用的 原型 / 标注 里没有这个文件）；
   - 带了 ?scene=状态，但页面里没有声明这个状态。
   状态声明的认法（与 core.parsePage / 资源/套件 的 状态浮层约定一致）：
   浮层带 data-state="名称"（script / style 里的不算）、<html data-page-states="名称=显示名">、
   声明页 .page.js 的 状态: { 名称: … }（JS 注释里的不算）、以及手写页面脚本里
   get('scene') === '名称' 的字面比较（两种操作数次序都认，== 与 === 都算）。
   没有页面清单.js 或清单读不出来时，只查地址形状这一条（成员关系没法核对，不编造）。 */
function scanNoteXPageBlocks(text) {
  const lines = String(text).replace(/^\uFEFF/, "").replace(/\r\n|\r/g, "\n").split("\n");
  const out = [];
  for (let i = 0; i < lines.length; i += 1) {
    const fm = lines[i].match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    if (!fm || fm[2].trim().toLowerCase() !== "x-page") continue;
    const mark = fm[1].charAt(0);
    const closeRe = new RegExp("^ {0,3}\\" + mark + "{" + fm[1].length + ",}\\s*$");
    let j = i + 1;
    while (j < lines.length && !closeRe.test(lines[j])) j += 1;
    /* 行号取地址那一行（内容里第一行非空白的）；渲染器对内容 join 后 trim，这里同样归一 */
    let 行号 = i + 2;
    for (let k = i + 1; k < j; k += 1) {
      if (lines[k].trim()) { 行号 = k + 1; break; }
    }
    out.push({ 行: 行号, 内容: lines.slice(i + 1, j).join("\n").trim() });
    i = j;
  }
  return out;
}

/* 这个页面文件里声明过这个状态吗（认法见上面 7b-2 的说明）；页面读不到按没声明 */
function pageDeclaresState(root, 页路径, 状态) {
  const raw = core.readText(path.join(root, 页路径));
  if (raw === null) return false;
  const blanked = core.blankHtmlComments(raw);
  const src = core.stripJsComments(blanked);
  if (/\.page\.js$/i.test(页路径)) {
    /* 声明页：状态: { 名称: { 浮层… }, … }——按括号配对取出整个 状态 对象，抓第一层的键 */
    const head = src.search(/状态\s*:\s*\{/);
    if (head === -1) return false;
    const open = src.indexOf("{", head);
    let depth = 0, end = -1;
    for (let k = open; k < src.length; k += 1) {
      if (src.charAt(k) === "{") depth += 1;
      else if (src.charAt(k) === "}") { depth -= 1; if (!depth) { end = k; break; } }
    }
    if (end === -1) return false;
    const body = src.slice(open + 1, end);
    const pieces = [];
    let cur = "";
    for (const ch of body) {
      if (ch === "{" || ch === "[" || ch === "(") depth += 1;
      else if (ch === "}" || ch === "]" || ch === ")") depth -= 1;
      if (ch === "," && depth === 0) { pieces.push(cur); cur = ""; continue; }
      cur += ch;
    }
    pieces.push(cur);
    return pieces.some((piece) => {
      const km = piece.match(/^\s*(['"]?)([\w.-]+)\1\s*:/);
      return !!km && km[2] === 状态;
    });
  }
  /* HTML 页：<html data-page-states="名称=显示名">（html 标签属性，键即状态名） */
  const htmlTag = blanked.match(/<html\b[^>]*>/i);
  const rawStates = htmlTag ? (attrOf(htmlTag[0], "data-page-states") || "") : "";
  for (const piece of rawStates.split(/[,，]/)) {
    const eq = piece.indexOf("=");
    const k = (eq === -1 ? piece : piece.slice(0, eq)).trim();
    if (k && k === 状态) return true;
  }
  /* 浮层 data-state="名称"：script / style 里的不算（与 core.collectStateMarkers 同法挖空再扫） */
  const noEmbed = blanked
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, (s) => s.replace(/[^\n]/g, " "))
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, (s) => s.replace(/[^\n]/g, " "));
  for (const m of noEmbed.matchAll(/\bdata-state\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
    const name = String(m[1] !== undefined ? m[1] : m[2]).trim();
    if (name && name === 状态) return true;
  }
  /* 手写脚本里的字面比较（真实代码，JS 注释里的不算）：get('scene') === '名称'、'名称' === get("scene") */
  for (const m of src.matchAll(/get\(\s*(['"])scene\1\s*\)\s*===?\s*(['"])([^'"\s]+)\2/gi)) {
    if (m[3] === 状态) return true;
  }
  for (const m of src.matchAll(/(['"])([^'"\s]+)\1\s*===?\s*get\(\s*(['"])scene\3\s*\)/gi)) {
    if (m[2] === 状态) return true;
  }
  return false;
}

/* html 标签文本里的属性值（attrValue 的本地版，core.js 没导出） */
function attrOf(tagText, name) {
  const m = tagText.match(new RegExp("\\b" + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))', "i"));
  return m ? (m[1] !== undefined ? m[1] : m[2] !== undefined ? m[2] : m[3]).trim() : null;
}

function checkNoteXPage(root, r) {
  /* 成员关系的基准：清单引用的 原型 / 标注（cleanRef 已把 ?参数 去掉）。
     没有清单或清单读不出来时置 null：只查地址形状，不把「不在清单」编造出来 */
  const manifest = core.extractManifestRefs(root);
  const 在清单 = manifest.存在 && !core.checkManifestSyntax(root)
    ? new Set(manifest.引用.map((x) => x.路径))
    : null;
  const dir = path.join(root, "笔记");
  let top;
  try {
    top = fs.readdirSync(dir, { withFileTypes: true });
  } catch (err) {
    return;
  }
  for (const e of top) {
    if (!e.isDirectory() || e.name.startsWith(".") || e.name.startsWith("_")) continue;
    let subs;
    try {
      subs = fs.readdirSync(path.join(dir, e.name), { withFileTypes: true });
    } catch (err) {
      continue;
    }
    for (const f of subs) {
      if (!f.isFile() || !/\.md$/i.test(f.name) || f.name.startsWith(".") || f.name.startsWith("_")) continue;
      const rel = "笔记/" + e.name + "/" + f.name;
      const text = core.readText(path.join(dir, e.name, f.name));
      if (text === null) continue;
      for (const 块 of scanNoteXPageBlocks(text)) {
        const raw = 块.内容;
        const q = raw.indexOf("?");
        const 路径 = (q === -1 ? raw : raw.slice(0, q)).trim();
        const 查询 = q === -1 ? "" : raw.slice(q + 1).trim();
        const sm = 查询.match(/(?:^|&)scene=([^&]*)/);
        const 状态 = sm ? sm[1] : "";
        const 截短 = (s) => (s.length > 60 ? s.slice(0, 60) + "…" : s);
        /* ① 地址形状：不是项目里的页面（这类地址渲染和导出都不加载） */
        const 带协议 = /^[a-z][a-z0-9+.-]*:/i.test(路径);
        const 绝对 = 路径.startsWith("/") || /^[a-z]:[\\/]/i.test(路径);
        const 出根 = 路径.split(/[\\/]/).some((seg) => seg === "..");
        if (!raw) {
          r.warn("笔记", rel, 块.行, "嵌入的页面地址不是项目里的页面");
          continue;
        }
        if (带协议 || 绝对 || 出根) {
          r.warn("笔记", rel, 块.行, "嵌入的页面地址不是项目里的页面：" + 截短(raw));
          continue;
        }
        const 页路径 = core.cleanRef(路径, "");
        if (!页路径) {
          r.warn("笔记", rel, 块.行, "嵌入的页面地址不是项目里的页面：" + 截短(raw));
          continue;
        }
        /* ② 清单成员：清单里的页面才被渲染和导出当成页面嵌入 */
        if (在清单 && !在清单.has(页路径)) {
          r.warn("笔记", rel, 块.行, "嵌入的页面不在清单里：" + 页路径);
          continue;
        }
        /* ③ 状态声明：带的 scene 要是页面里声明过的（文件读不到时清单类已经报过缺文件，这里不重复） */
        if (在清单 && 状态 && fs.existsSync(path.join(root, 页路径)) && !pageDeclaresState(root, 页路径, 状态)) {
          r.warn("笔记", rel, 块.行, "嵌入的状态「" + 状态 + "」在页面 " + 页路径 + " 里没有声明");
        }
      }
    }
  }
}

/* ---------- 8. 体积 ---------- */
function walkFiles(dir, out = []) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (e) {
    return out;
  }
  for (const e of entries) {
    if (e.name.startsWith(".") || e.name.startsWith("_")) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walkFiles(full, out);
    else if (e.isFile()) out.push(full);
  }
  return out;
}

function fmtMB(bytes) {
  return (bytes / (1024 * 1024)).toFixed(1) + "MB";
}

function checkSizes(root, r) {
  const files = walkFiles(root, []);
  const LIMIT = 20 * 1024 * 1024;
  let snapshotTotal = 0;
  const snapshotDir = path.join(root, "快照");
  for (const f of files) {
    let st;
    try {
      st = fs.statSync(f);
    } catch (e) {
      continue;
    }
    if (f.startsWith(snapshotDir + path.sep) || f === snapshotDir) snapshotTotal += st.size;
    if (st.size > LIMIT) {
      r.warn("体积", path.relative(root, f).replace(/\\/g, "/"), null,
        "文件 " + fmtMB(st.size) + "，接近 zcode-site 单文件 25MB 上限");
    }
  }
  if (snapshotTotal > 50 * 1024 * 1024) {
    r.hint("体积", "快照/", null, "快照目录合计 " + fmtMB(snapshotTotal) + "，超过 50MB");
  }
}

/* ---------- 主体 ---------- */
function 体检(root) {
  const r = collector();
  const scan = core.scanProject(root);
  const 实测 = core.read实测尺寸(root);
  const index = loadIndex(root);
  const routes = core.parseRoutes(root);
  const tokens = core.parseTokens(root);
  if (routes.存在 && !routes.ok) {
    r.notes.push("组件/公共/路由.js 里没解析出 window.路由 的条目，data-go 与路由目标无法核对。");
  }

  checkLinks(root, scan.pages, routes, r);
  checkOverflow(实测, index, r);
  checkColors(root, scan.pages, tokens, r);
  checkDuplicates(root, scan.pages, r);
  checkComponents(root, scan.pages, r);
  checkComponentLayout(root, r);
  checkPageStyle(scan.pages, r);
  checkManifest(root, scan, r);
  checkNotes(root, scan, r);
  checkSizes(root, r);

  /* 排序：类别按固定顺序，再按文件、行 */
  r.issues.sort((a, b) => {
    const ca = CATEGORY_ORDER.indexOf(a.类别), cb = CATEGORY_ORDER.indexOf(b.类别);
    if (ca !== cb) return ca - cb;
    if (a.文件 !== b.文件) return a.文件 < b.文件 ? -1 : 1;
    return (a.行 || 0) - (b.行 || 0);
  });
  return { 问题: r.issues, 说明: r.notes };
}

module.exports = { 体检, CATEGORY_ORDER };
