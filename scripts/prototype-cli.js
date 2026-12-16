/* canvas-prototype 2.0 agent CLI（P4）：小改动直达命令 + 统一 verify。
   用法：node scripts/prototype-cli.js <命令> ...；帮助：... help
   命令：
     new <目录> [--title 标题] [--name 画布标题] [--export-name 文件名前缀] [--keep-examples] [--no-sync]
     new-component <项目根> --tag 标签名 [--category 分类] [--props title,state] [--desc 用途] [--no-sync]
     new-page <项目根> --name 页面名 [--size 1440x900] [--component 组件标签 --title 标题] [--frame 流程框 | --new-frame 流程框] [--arrow 文字] [--annotation 标注] [--no-sync]
     add-page <项目根> --name 页面名 --file 原型/xx.html [--frame 流程框 | --new-frame 流程框] [--arrow 文字] [--annotation 标注]
     edit-page <项目根> --page 页面名 [--arrow 文字] [--arrow-color 色] [--title-color 色] [--annotation 标注]
               [--annotation-name 名称] [--annotation-color 色] [--row N] [--col N] [--stack N] [--anchor 目标]
               [--branch-to 目标] [--branch-text 文字] [--clear-branch]
     snapshot <项目根> [捕获脚本参数，如 --only A,B / --all / --png]
     verify <项目根> [--no-snapshot] [--no-build] [--no-lint] [--json]
   约定：清单改动一律走项目里的 资源/清单写回.js（保注释 / 保格式 / 一行一页）；
        new-page 校验 schema 后原子写，并自动登记清单 + 同步页面索引；报错退出码 1。 */
"use strict";
const path = require("path");
const fs = require("fs");
const vm = require("vm");
const { spawnSync } = require("child_process");
const { writeAtomic } = require("./lib/atomic-write.js");
const pageSchema = require("./lib/page-schema.js");

const HERE = __dirname;
const WORKSPACE = path.resolve(HERE, "..");
const TEMPLATE = path.join(WORKSPACE, "assets/template");
const BOOL_FLAGS = new Set(["help", "json", "keep-examples", "no-sync", "no-snapshot", "no-build", "no-lint", "clear-branch"]);

function parseArgs(argv) {
  const pos = [], flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--") { pos.push(...argv.slice(i + 1)); break; }
    if (!a.startsWith("--")) { pos.push(a); continue; }
    let key = a.slice(2), val;
    const eq = key.indexOf("=");
    if (eq >= 0) { val = key.slice(eq + 1); key = key.slice(0, eq); }
    else if (BOOL_FLAGS.has(key)) val = true;
    else {
      val = argv[i + 1];
      if (val === undefined || (val.startsWith("--") && val.length > 2)) throw new Error("选项 --" + key + " 缺少值");
      i += 1;
    }
    flags[key] = val;
  }
  return { pos, flags };
}
function ensureFlags(flags, allowed) {
  Object.keys(flags).forEach((k) => { if (!allowed.includes(k)) throw new Error("未知选项 --" + k); });
}
const has = (flags, k) => Object.prototype.hasOwnProperty.call(flags, k);
function jsStr(s) { return "'" + String(s).replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/\r/g, "\\r").replace(/\n/g, "\\n") + "'"; }
function runNode(args, cwd, capture) {
  const r = spawnSync(process.execPath, args, {
    cwd: cwd || WORKSPACE,
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
    stdio: capture ? ["ignore", "pipe", "pipe"] : "inherit",
    env: process.env,
  });
  return { status: r.status, stdout: r.stdout || "", stderr: r.stderr || "", error: r.error };
}
function tail(s, n) { const t = String(s || "").trim().split(/\r?\n/); return t.slice(-n).join("\n"); }

/* ---------- 项目路径与资源 ---------- */
function requireProject(root) {
  root = path.resolve(root);
  if (!fs.existsSync(path.join(root, "index.html")) || !fs.existsSync(path.join(root, "页面清单.js"))) {
    throw new Error("不是画布项目根（缺 index.html 或 页面清单.js）：" + root);
  }
  return root;
}
function loadWriter(root) {
  const file = path.join(root, "资源/清单写回.js");
  if (!fs.existsSync(file)) throw new Error("项目缺少 资源/清单写回.js，无法保注释写回清单：" + root);
  return require(file);
}
function readManifest(root) {
  const raw = fs.readFileSync(path.join(root, "页面清单.js"), "utf8");
  const sb = { window: {} };
  vm.runInNewContext(raw, sb);
  if (!sb.window.画布清单 || !Array.isArray(sb.window.画布清单.流程框)) throw new Error("页面清单.js 缺 window.画布清单.流程框");
  return { raw, manifest: sb.window.画布清单 };
}
function mutateManifest(root, mutate) {
  const writer = loadWriter(root);
  const { raw, manifest } = readManifest(root);
  const neu = JSON.parse(JSON.stringify(manifest));
  neu.流程框.forEach((f, fi) => {
    writer.标记来源(f, "f" + fi);
    (f.页面 || []).forEach((p, pi) => writer.标记来源(p, "f" + fi + ":p" + pi));
  });
  const note = mutate(neu, writer);
  const r = writer.写回(raw, manifest, neu);
  if (!r.ok) throw new Error(r.错误);
  const file = path.join(root, "页面清单.js");
  const w = writeAtomic(file, r.文本);
  if (!w.ok) throw new Error("清单写入失败：" + w.error);
  return { note, 修改: r.修改 };
}
function syncProject(root, quiet) {
  const r = runNode([path.join(HERE, "sync-index.js"), root], root, true);
  if (r.status !== 0) throw new Error("同步失败：" + (tail(r.stderr || r.stdout, 8) || "exit " + r.status));
  if (!quiet) console.log("同步完成：" + tail(r.stdout, 3));
}
function checkPageName(name) {
  if (!name || typeof name !== "string") throw new Error("缺页面名称（--name）");
  if (/[\/\\:*?"<>|\u0000-\u001f]/.test(name) || name.includes("..") || /[. ]$/.test(name) ||
      /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(name) || name.length > 80) {
    throw new Error("页面名称含禁用字符、路径写法、Windows 保留名或超长：" + name);
  }
  if (/[<>]/.test(name)) throw new Error("页面名称不能含尖括号：" + name);
}
function readProjectRegistry(root) {
  const file = path.join(root, "原型/组件/公共/登记表.js");
  if (!fs.existsSync(file)) return {};
  const sb = { window: {} };
  vm.runInNewContext(fs.readFileSync(file, "utf8"), sb);
  return sb.window.组件登记 || {};
}
function checkFileRel(root, rel, prefix, label) {
  if (!rel || typeof rel !== "string" || rel.includes("\\") || rel.includes("..")) throw new Error(label + " 路径不合法：" + rel);
  const clean = rel.split("?")[0];
  if (prefix && !clean.startsWith(prefix)) throw new Error(label + " 必须位于 " + prefix + " 下：" + rel);
  const abs = path.resolve(root, clean);
  if (abs !== root && !abs.startsWith(root + path.sep)) throw new Error(label + " 跑出项目根：" + rel);
  if (!fs.existsSync(abs)) throw new Error(label + " 文件不存在：" + rel);
  return rel;
}
function findFrame(manifest, name) {
  const hits = manifest.流程框.map((f, i) => ({ f, i })).filter((x) => x.f.名称 === name);
  if (!hits.length) throw new Error("找不到流程框：「" + name + "」；现有：" + manifest.流程框.map((f) => f.名称).join("、"));
  if (hits.length > 1) throw new Error("流程框名称重复：「" + name + "」");
  return hits[0];
}
function appendPageToNew(neu, opts, writer) {
  const pages = [];
  neu.流程框.forEach((f) => (f.页面 || []).forEach((p) => pages.push(p)));
  if (pages.some((p) => p.名称 === opts.name)) throw new Error("清单里已有同名页面：" + opts.name);
  checkFileRel(neu.__root, opts.file, "原型/", "页面文件");
  if (opts.annotation) checkFileRel(neu.__root, opts.annotation, "标注/", "标注文件");
  const page = { 文件: opts.file, 名称: opts.name };
  if (opts.arrow) page.箭头 = opts.arrow;
  if (opts.annotation) page.标注 = opts.annotation;
  if (opts.after) {
    const hits = [];
    neu.流程框.forEach((f, fi) => (f.页面 || []).forEach((p, pi) => {
      if (p.名称 === opts.after || p.文件 === opts.after) hits.push({ f, fi, pi, p });
    }));
    if (!hits.length) throw new Error("找不到 --after 目标页面：" + opts.after);
    if (hits.length > 1) throw new Error("--after 匹配到多张卡，请改用唯一的文件路径：" + opts.after);
    if (opts.newFrame) throw new Error("--after 与 --new-frame 不能一起用");
    const target = hits[0];
    if (opts.frame && findFrame(neu, opts.frame).i !== target.fi) throw new Error("--after 目标页不在所选流程框：" + opts.frame);
    if (!writer || typeof writer.标记来源 !== "function") throw new Error("项目缺少支持插入标记的 清单写回.js");
    writer.标记来源(page, "插入:f" + target.fi + ":p" + target.pi);
    if (!Array.isArray(target.f.页面)) target.f.页面 = [];
    target.f.页面.push(page);
    return { frame: target.f.名称, page: page.名称 };
  }
  if (opts.frame) {
    const hit = findFrame(neu, opts.frame);
    if (!Array.isArray(hit.f.页面)) hit.f.页面 = [];
    hit.f.页面.push(page);
    return { frame: hit.f.名称, page: page.名称 };
  }
  const frameName = opts.newFrame;
  if (!frameName) throw new Error("要指定 --frame <流程框>、--new-frame <新流程框> 或 --after <页面名>");
  if (/[<>]/.test(frameName) || /[\r\n\u0000-\u001f]/.test(frameName)) throw new Error("流程框名称含尖括号或控制字符：" + frameName);
  if (neu.流程框.some((f) => f.名称 === frameName)) throw new Error("流程框已存在：" + frameName);
  neu.流程框.push({ 名称: frameName, 页面: [page] });
  return { frame: frameName, page: page.名称 };
}
function appendPage(root, opts) {
  const r = mutateManifest(root, (neu, writer) => {
    Object.defineProperty(neu, "__root", { value: root, enumerable: false });
    return appendPageToNew(neu, opts, writer);
  });
  return { frame: r.note.frame, page: r.note.page, 修改: r.修改 };
}

/* ---------- new ---------- */
function copyTree(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    if (e.name.startsWith(".") || e.name === "node_modules" || e.name === "out" ||
        e.name === "快照" || e.name === "构建" || e.name.endsWith(".vbs")) continue;
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    if (e.isDirectory()) copyTree(s, d);
    else fs.copyFileSync(s, d);
  }
}
function commandNew(argv) {
  const { pos, flags } = parseArgs(argv);
  ensureFlags(flags, ["title", "name", "export-name", "keep-examples", "no-sync"]);
  if (!pos[0]) throw new Error("用法：new <目录> [--title 标题] ...");
  const dest = path.resolve(pos[0]);
  if (fs.existsSync(dest) && fs.readdirSync(dest).length) throw new Error("目标目录已存在且非空，不会覆盖：" + dest);
  fs.mkdirSync(dest, { recursive: true });
  copyTree(TEMPLATE, dest);
  const base = path.basename(dest);
  const title = flags.title || base;
  const name = flags.name || title;
  const exportName = flags["export-name"] || (title + "-画布");
  const manifestPath = path.join(dest, "页面清单.js");
  if (flags["keep-examples"]) {
    const w = loadWriter(dest);
    const raw = fs.readFileSync(manifestPath, "utf8");
    const sb = { window: {} };
    vm.runInNewContext(raw, sb);
    const old = sb.window.画布清单;
    const neu = JSON.parse(JSON.stringify(old));
    neu.流程框.forEach((f, fi) => {
      w.标记来源(f, "f" + fi);
      (f.页面 || []).forEach((p, pi) => w.标记来源(p, "f" + fi + ":p" + pi));
    });
    neu.标题 = title;
    neu.导出文件名 = exportName;
    if (flags.name) neu.名称 = name;
    const r = w.写回(raw, old, neu);
    if (!r.ok) throw new Error(r.错误);
    const wr = writeAtomic(manifestPath, r.文本);
    if (!wr.ok) throw new Error("清单写入失败：" + wr.error);
  } else {
    /* 按模板清单里登记的示例页面 / 标注清理，模板换成新的示例资产也不必改硬编码名单 */
    const tplSb = { window: {} };
    vm.runInNewContext(fs.readFileSync(manifestPath, "utf8"), tplSb);
    const tpl = tplSb.window.画布清单 || { 流程框: [] };
    const removeExample = (rel, prefix) => {
      if (!rel || typeof rel !== "string" || !rel.startsWith(prefix)) return;
      const clean = rel.split("?")[0];
      if (clean.includes("..")) return;
      const abs = path.resolve(dest, clean);
      if (abs.startsWith(dest + path.sep)) fs.rmSync(abs, { force: true });
    };
    (tpl.流程框 || []).forEach((f) => (f.页面 || []).forEach((p) => {
      removeExample(p.文件, "原型/");
      removeExample(p.标注, "标注/");
    }));
    fs.rmSync(path.join(dest, "笔记"), { recursive: true, force: true });   /* 模板示例笔记与附件随示例页一起清掉 */
    fs.mkdirSync(path.join(dest, "笔记"), { recursive: true });
    const routeFile = path.join(dest, "原型/组件/公共/路由.js");
    if (fs.existsSync(routeFile)) {       /* 示例页已删，示例路由表同步清空，避免新项目开局即死链 */
      const routeText = fs.readFileSync(routeFile, "utf8").replace(/window\.路由 = \{[\s\S]*?\};/, "window.路由 = {};");
      fs.writeFileSync(routeFile, routeText, "utf8");
    }
    const clean = "/* 页面清单（prototype-cli new 创建；2.0 默认轨道为声明式 .page.js，HTML 页平权共存）\n" +
      "   流程框：画布上每个虚线框一组，框内一页一行 { 文件, 名称, 箭头, 标注… }\n" +
      "   字段速查：文件 / 名称 / 编号 / 标题色 / 箭头 / 箭头文字色 / 行 / 列 / 叠放 / 分支 / 锚 / 标注… */\n" +
      "window.画布清单 = {\n" +
      "  标题: " + jsStr(title) + ",\n" +
      "  导出文件名: " + jsStr(exportName) + ",\n" +
      "  名称: " + jsStr(name) + ",\n" +
      "  流程框: [\n" +
      "    // 流程框示例：{ 名称: '主流程', 页面: [ { 文件: '原型/首页.html', 名称: '首页' } ] },\n" +
      "  ],\n};\n";
    const wr = writeAtomic(manifestPath, clean);
    if (!wr.ok) throw new Error("清单写入失败：" + wr.error);
  }
  if (!flags["no-sync"]) syncProject(dest, false);
  console.log("已创建项目：" + dest + "（标题：" + title + "）");
}

/* ---------- new-component ---------- */
function commandNewComponent(argv) {
  const { pos, flags } = parseArgs(argv);
  ensureFlags(flags, ["tag", "category", "dir", "props", "desc", "title", "no-sync"]);
  const root = requireProject(pos[0]);
  const tag = String(flags.tag || "").trim();
  if (!/^[a-z][a-z0-9]*(?:-[a-z0-9]+)+$/.test(tag) || tag.length > 48) {
    throw new Error("--tag 必须是带连字符的小写自定义元素名（如 cost-card）：" + tag);
  }
  const category = String(flags.category || flags.dir || "业务").trim();
  if (!category || /[\/\\:*?"<>|\u0000-\u001f]/.test(category) || category.includes("..") || /[. ]$/.test(category)) {
    throw new Error("--category 分类目录名不合法：" + category);
  }
  let desc = String(flags.desc || flags.title || (tag + " 业务组件")).replace(/\*\//g, "").replace(/[\r\n]+/g, " ");
  let props = String(flags.props || "title").split(/[,，]/).map((s) => s.trim()).filter(Boolean);
  if (!props.includes("title")) props.unshift("title");
  props = Array.from(new Set(props));
  for (const p of props) {
    if (!/^[a-z][a-z0-9-]*$/.test(p)) throw new Error("prop 名只能是小写字母/数字/连字符：" + p);
  }
  const dir = path.join(root, "原型/组件", category, tag);
  const jsFile = path.join(dir, tag + ".js");
  const cssFile = path.join(dir, tag + ".css");
  if (fs.existsSync(dir) && fs.readdirSync(dir).length) throw new Error("组件目录已存在且非空，不会覆盖：" + dir);
  fs.mkdirSync(dir, { recursive: true });
  const cls = tag.split("-").map((s) => s.charAt(0).toUpperCase() + s.slice(1)).join("") + "Element";
  const propDoc = props.map((p, i) => (i === 0 ? " *  参数：" : " *        ") + p + '="' + (p === "title" ? "标题" : "属性值") + '"').join("\n");
  const js = `/** 组件：${tag}
 *  用途：${desc}
${propDoc}
 *  变体：无
 *  依赖：组件/公共/令牌.css、组件/公共/基础.css、组件/公共/图标.js、组件/公共/基础.js
 *  用法：<${tag} title="…">…默认插槽内容写在标签里…</${tag}>
 */
(function () {
  "use strict";
  var 属性集 = ${JSON.stringify(props)};
  class ${cls} extends HTMLElement {
    connectedCallback() {
      if (this._built) return;
      if (document.readyState === "loading" && !this.childNodes.length) {
        document.addEventListener("DOMContentLoaded", () => this._build(), { once: true });
      } else this._build();
    }
    _build() {
      if (this._built) return;
      this._built = true;
      var incoming = Array.prototype.slice.call(this.childNodes);
      this.innerHTML =
        '<section class="${tag}">' +
          '<header class="${tag}__head"><h3 class="${tag}__title"></h3><span class="${tag}__props"></span></header>' +
          '<div class="${tag}__body"><slot></slot></div>' +
        '</section>';
      this.querySelector(".${tag}__title").textContent = this.getAttribute("title") || "";
      var host = this.querySelector(".${tag}__props");
      属性集.forEach(function (name) {
        if (name === "title") return;
        var v = this.getAttribute(name);
        if (v === null || v === "") return;
        var span = document.createElement("span");
        span.className = "${tag}__prop";
        span.textContent = name + "：" + v;
        host.appendChild(span);
      }, this);
      var bodySlot = this.querySelector("slot");
      incoming.forEach(function (node) { bodySlot.appendChild(node); });
      if (window.基础) window.基础.fillIcons(this);
    }
  }
  if (!customElements.get("${tag}")) customElements.define("${tag}", ${cls});
})();
`;
  const css = `/* 组件：${tag} —— 颜色 / 字号 / 间距只用 组件/公共/令牌.css 变量 */
${tag}{display:block;min-width:0}
.${tag}{background:var(--bg-raised);border:1px solid var(--border);border-radius:var(--radius-lg);overflow:hidden}
.${tag}__head{display:flex;align-items:center;justify-content:space-between;gap:var(--space-3);padding:var(--space-4) var(--space-5);border-bottom:1px solid var(--border)}
.${tag}__title{margin:0;font-size:var(--font-md);font-weight:600}
.${tag}__props{display:flex;align-items:center;gap:var(--space-2);flex-wrap:wrap}
.${tag}__prop{font-size:var(--font-xs);color:var(--ink-600)}
.${tag}__body{padding:var(--space-4) var(--space-5)}
`;
  let w = writeAtomic(jsFile, js);
  if (!w.ok) throw new Error("组件脚本写入失败：" + w.error);
  w = writeAtomic(cssFile, css);
  if (!w.ok) throw new Error("组件样式写入失败：" + w.error);
  const rules = {};
  props.forEach((p) => { rules[p] = { 类型: "string", 说明: p === "title" ? "组件标题" : p + " 参数", 默认: p === "title" ? "标题" : "" }; });
  w = writeAtomic(path.join(dir, tag + ".json"), JSON.stringify({ 描述: desc, 属性规则: rules }, null, 2) + "\n");
  if (!w.ok) throw new Error("组件元数据写入失败：" + w.error);
  if (!flags["no-sync"]) syncProject(root, false);
  console.log("已生成组件 <" + tag + ">：" + path.relative(root, dir).replace(/\\/g, "/") + "/（props：" + props.join(",") + "）");
}

/* ---------- new-page ---------- */
function commandNewPage(argv) {
  const { pos, flags } = parseArgs(argv);
  ensureFlags(flags, ["name", "size", "component", "title", "frame", "new-frame", "after", "arrow", "annotation", "no-sync"]);
  const root = requireProject(pos[0]);
  const name = flags.name;
  checkPageName(name);
  const size = flags.size || "1440x900";
  if (flags.frame && flags["new-frame"]) throw new Error("--frame 与 --new-frame 只能写一个");
  if (flags.after && flags["new-frame"]) throw new Error("--after 与 --new-frame 不能一起用");
  const registry = readProjectRegistry(root);
  let def;
  if (flags.component) {
    const tag = String(flags.component).trim();
    if (!registry[tag]) throw new Error("未登记的组件：" + tag + "；现有：" + Object.keys(registry).join("、"));
    def = { 名称: name, 尺寸: size, 根: { 组件: tag, 属性: { title: flags.title || name } } };
  } else {
    def = { 名称: name, 尺寸: size, 根: { 标签: "div", 类: "page-root", 子级: [{ 标签: "h1", 文本: name }] } };
  }
  const checked = pageSchema.校验页面(def, { 组件登记: registry });
  if (checked.错误.length) throw new Error("页面 schema 校验未过：" + checked.错误.join("；"));
  const rel = "原型/" + name + ".page.js";
  if (fs.existsSync(path.join(root, rel))) throw new Error("声明页已存在，不会覆盖：" + rel);
  if (fs.existsSync(path.join(root, "原型", name + ".html"))) throw new Error("同名 HTML 页已存在（不允许 HTML / JSON 双形态共存）：" + name);
  const text = "/* 声明式页面（prototype-cli 创建） */\nwindow.画布页面 = " + JSON.stringify(def, null, 2) + ";\n";
  const file = path.join(root, rel);
  const w = writeAtomic(file, text);
  if (!w.ok) throw new Error("声明页写入失败：" + w.error);
  let registered = false;
  try {
    const out = appendPage(root, {
      name,
      file: rel,
      arrow: flags.arrow || "",
      annotation: flags.annotation || "",
      frame: flags.frame || null,
      newFrame: flags.after ? null : (flags["new-frame"] || (name + "流程")),
      after: flags.after || null,
    });
    registered = true;
    console.log("已创建声明页 " + rel + " 并登记到流程框「" + out.frame + "」");
  } catch (err) {
    if (!registered) { try { fs.unlinkSync(file); } catch (e) { /* 回滚尽力而为 */ } }
    throw err;
  }
  if (!flags["no-sync"]) syncProject(root, false);
}

/* ---------- add-page ---------- */
function commandAddPage(argv) {
  const { pos, flags } = parseArgs(argv);
  ensureFlags(flags, ["name", "file", "frame", "new-frame", "after", "arrow", "annotation"]);
  const root = requireProject(pos[0]);
  const name = flags.name;
  if (!name) throw new Error("缺 --name 页面名称");
  if (/[<>]/.test(name) || /[\r\n\u0000-\u001f]/.test(name)) throw new Error("页面名称含尖括号或控制字符：" + name);
  if (!flags.file) throw new Error("缺 --file 页面文件（原型/...）");
  if (flags.frame && flags["new-frame"]) throw new Error("--frame 与 --new-frame 只能写一个");
  if (flags.after && flags["new-frame"]) throw new Error("--after 与 --new-frame 不能一起用");
  const out = appendPage(root, {
    name, file: flags.file, arrow: flags.arrow || "", annotation: flags.annotation || "",
    frame: flags.frame || null, newFrame: flags["new-frame"] || null, after: flags.after || null,
  });
  console.log("已登记页面「" + out.page + "」→ 流程框「" + out.frame + "」（--file " + flags.file + "）");
}

/* ---------- edit-page ---------- */
function parseTarget(raw, label) {
  if (raw === "" || raw === undefined) return undefined;
  return /^\d+$/.test(String(raw).trim()) ? Number(raw) : String(raw).trim();
}
function optInt(flags, key) {
  if (!has(flags, key)) return undefined;
  const s = String(flags[key]).trim();
  if (s === "") return null;
  if (!/^-?\d+$/.test(s)) throw new Error("--" + key + " 必须是整数：" + s);
  return Number(s);
}
function commandEditPage(argv) {
  const { pos, flags } = parseArgs(argv);
  ensureFlags(flags, ["page", "arrow", "arrow-color", "title-color", "annotation", "annotation-name", "annotation-color",
    "row", "col", "stack", "anchor", "branch-to", "branch-text", "clear-branch"]);
  const root = requireProject(pos[0]);
  const key = flags.page;
  if (!key) throw new Error("缺 --page 页面名称");
  const out = mutateManifest(root, (neu) => {
    const hits = [];
    neu.流程框.forEach((f) => (f.页面 || []).forEach((p) => {
      if (p.名称 === key || p.文件 === key) hits.push({ p, frame: f });
    }));
    if (!hits.length) throw new Error("找不到页面：「" + key + "」（按 名称 或 文件 匹配）");
    if (hits.length > 1) throw new Error("页面匹配到多张卡（" + hits.length + "），请改用唯一的 文件 路径：" + key);
    const p = hits[0].p;
    const setStr = (flag, prop) => {
      if (!has(flags, flag)) return;
      if (flags[flag] === "") delete p[prop]; else p[prop] = flags[flag];
    };
    setStr("arrow", "箭头");
    setStr("arrow-color", "箭头文字色");
    setStr("title-color", "标题色");
    setStr("annotation", "标注");
    setStr("annotation-name", "标注名称");
    setStr("annotation-color", "标注名称色");
    if (flags.annotation) checkFileRel(root, flags.annotation, "标注/", "标注文件");
    for (const [flag, prop] of [["row", "行"], ["col", "列"], ["stack", "叠放"]]) {
      const n = optInt(flags, flag);
      if (n === undefined) continue;
      if (n === null) delete p[prop]; else p[prop] = n;
    }
    if (has(flags, "anchor")) {
      const t = parseTarget(flags.anchor, "锚");
      if (t === undefined || t === "") delete p.锚; else p.锚 = t;
    }
    if (flags["clear-branch"]) delete p.分支;
    if (has(flags, "branch-to")) {
      const raw = String(flags["branch-to"]).trim();
      if (!raw) throw new Error("--branch-to 不能为空（删除分支用 --clear-branch）");
      p.分支 = [{ 到: parseTarget(raw, "分支目标"), 文字: has(flags, "branch-text") ? String(flags["branch-text"]) : "" }];
    } else if (has(flags, "branch-text") && !flags["clear-branch"]) {
      throw new Error("--branch-text 需与 --branch-to 一起使用");
    }
    return p.名称;
  });
  console.log("已更新页面「" + out.note + "」（清单修改 " + out.修改 + " 处，其余行与注释保留）");
}

/* ---------- snapshot ---------- */
function commandSnapshot(argv) {
  const { pos } = parseArgs(argv);
  const root = requireProject(pos[0]);
  const rawRoot = process.argv.slice(4);
  const r = runNode([path.join(HERE, "capture-snapshots.js"), root].concat(rawRoot), root, false);
  if (r.status !== 0) throw new Error("快照失败（exit " + r.status + "）");
}

/* ---------- verify ---------- */
function verifyProject(root, flags) {
  const started = Date.now();
  const steps = [];
  const quiet = !!flags.json;
  const execStep = (name, script, args) => {
    const t0 = Date.now();
    const r = runNode([script].concat(args || []), root, true);
    const ok = r.status === 0;
    const step = { name, ok, ms: Date.now() - t0 };
    if (!ok) step.错误 = tail(r.stderr || r.stdout, 6) || ("exit " + r.status);
    steps.push(step);
    if (!quiet) {
      console.log((ok ? "✔ " : "✘ ") + name + "（" + step.ms + "ms）");
      if (!ok) console.error(step.错误);
    }
    return ok;
  };
  const plan = [
    { name: "同步索引", script: path.join(HERE, "sync-index.js"), args: [root], skip: false },
    { name: "体检", script: path.join(HERE, "lint-2.js"), args: [root], skip: !!flags["no-lint"] },
    { name: "构建布局", script: path.join(HERE, "build-layout.js"), args: [root], skip: !!flags["no-build"] },
    { name: "增量快照", script: path.join(HERE, "capture-snapshots.js"), args: [root, "--jobs", "2"], skip: !!flags["no-snapshot"] },
  ];
  if (!quiet) console.log("verify：" + root);
  let failed = false;
  for (const item of plan) {
    if (failed) {
      steps.push({ name: item.name, ok: false, skipped: true });
      continue;
    }
    if (item.skip) { steps.push({ name: item.name, ok: true, skipped: true }); continue; }
    if (!fs.existsSync(item.script)) {
      steps.push({ name: item.name, ok: false, 错误: "缺少脚本：" + item.script });
      failed = true;
      continue;
    }
    if (!execStep(item.name, item.script, item.args)) failed = true;
  }
  const summary = { ok: !failed, root, ms: Date.now() - started, steps };
  if (quiet) console.log(JSON.stringify(summary, null, 2));
  else console.log(failed ? "verify 未通过" : "verify 通过（" + summary.ms + "ms）");
  return summary.ok;
}

const HELP = `canvas-prototype 2.0 CLI（P4）
用法：node scripts/prototype-cli.js <命令> [参数]

常用小改动（写清单均保注释/格式）：
  new <目录> [--title 标题] [--name 画布标题] [--export-name 前缀] [--keep-examples] [--no-sync]
      从 2.0 模板建新项目（默认删示例页并首次同步）
  new-component <根> --tag 标签名 [--category 分类] [--props title,state] [--desc 用途] [--no-sync]
      生成组件 JS/CSS 骨架（customElements + slots + props），同步更新登记表/组件清单
  new-page <根> --name 页面名 [--size 1440x900] [--component 组件标签 --title 标题] [--frame 框 | --new-frame 框 | --after 页面名] [--arrow 文字] [--annotation 标注] [--no-sync]
      新建声明式 .page.js → schema 校验 → 登记清单 → 同步索引
  add-page <根> --name 页面名 --file 原型/xx.html [--frame 框 | --new-frame 框 | --after 页面名] [--arrow 文字] [--annotation 标注]
      登记已有页面到流程框末尾，或插到 --after 指定页面之后
  edit-page <根> --page 页面名 [--arrow 文字] [--arrow-color 色] [--title-color 色] [--annotation 标注]
            [--annotation-name 名称] [--annotation-color 色] [--row N] [--col N] [--stack N] [--anchor 目标]
            [--branch-to 目标] [--branch-text 文字] [--clear-branch]
      改卡片字段（空字符串删除对应字段；数字字段按整数校验）
  lint <根> [--json]
      2.0 体检：旧版体检 + 声明页 schema / 未注册组件 / HTML-JSON 同名冲突 / 页面索引一致性
  snapshot <根> [--only 页名,页名 | --all | --png | --no-sync]
      复用增量截图脚本
  verify <根> [--no-snapshot] [--no-build] [--no-lint] [--json]
      一条命令依次执行：同步索引 → 体检 → 构建布局 → 增量快照；--json 只输出机器可读汇总

帮助：node scripts/prototype-cli.js help
文档：技能按需读——改清单字段看 资源/拼装台.html 或 资源/清单写回.js 顶部注释；改声明页看 docs/页面schema.md。`;

function main() {
  const argv = process.argv.slice(2);
  const cmd = argv[0];
  if (!cmd || cmd === "help" || cmd === "--help" || cmd === "-h") { console.log(HELP); return 0; }
  const rest = argv.slice(1);
  switch (cmd) {
    case "new": commandNew(rest); return 0;
    case "new-component": commandNewComponent(rest); return 0;
    case "new-page": commandNewPage(rest); return 0;
    case "add-page": commandAddPage(rest); return 0;
    case "edit-page": commandEditPage(rest); return 0;
    case "snapshot": commandSnapshot(rest); return 0;
    case "lint": {
      const { pos, flags } = parseArgs(rest);
      ensureFlags(flags, ["json"]);
      const root = requireProject(pos[0]);
      const r = runNode([path.join(HERE, "lint-2.js"), root].concat(flags.json ? ["--json"] : []), root, false);
      return r.status === 0 ? 0 : 1;
    }
    case "verify": {
      const { pos, flags } = parseArgs(rest);
      ensureFlags(flags, ["json", "no-snapshot", "no-build", "no-lint"]);
      const root = requireProject(pos[0]);
      return verifyProject(root, flags) ? 0 : 1;
    }
    default: throw new Error("未知命令：" + cmd + "；运行 help 查看命令");
  }
}
try {
  process.exitCode = main();
} catch (err) {
  console.error("错误：" + (err && err.message || err));
  process.exitCode = 1;
}
