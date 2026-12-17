/* canvas-prototype agent CLI（2.0 P4 建立，2.2 补齐，2.3 页面换成 HTML）：小改动直达命令 + 统一 verify。
   用法：node scripts/prototype-cli.js <命令> ...；帮助：... help
   命令：
     new <目录> [--title 标题] [--name 画布标题] [--export-name 文件名前缀] [--keep-examples] [--no-sync]
     new-component <项目根> --tag 标签名 [--category 分类] [--props title,state] [--desc 用途] [--no-sync]
     new-page <项目根> --name 页面名 [--size 1440x900] [--component 组件标签 --title 标题] [--frame 流程框 | --new-frame 流程框 | --after 页面名] [--arrow 文字] [--annotation 标注] [--no-sync]
     add-page <项目根> --name 页面名 --file 原型/xx.html [--frame 流程框 | --new-frame 流程框 | --after 页面名] [--arrow 文字] [--annotation 标注] [--no-sync]
     edit-page <项目根> --page 页面名 [--arrow 文字] [--arrow-color 色] [--title-color 色] [--annotation 标注]
               [--annotation-name 名称] [--annotation-color 色] [--row N] [--col N] [--stack N] [--anchor 目标]
               [--branch-to 目标] [--branch-text 文字] [--clear-branch]
     remove-page <项目根> --page 页面名 [--delete-file] [--no-sync]
     move-page <项目根> --page 页面名 (--after 页面名 | --frame 流程框 | --to-top) [--no-sync]
     new-annotation <项目根> --name 标注名 [--page 页面名] [--no-sync]
     upgrade <项目根> [--dry-run] [--json] [--no-sync]
     render <项目根> [--json]
     snapshot <项目根> [捕获脚本参数，如 --only A,B / --all / --png]
     verify <项目根> [--no-snapshot] [--no-build] [--no-lint] [--json]
     changes <项目根> [--drop 编号[,编号]]
               列出拼页面记下的用户改动（项目根 页面改动.js）；--drop 把某几条标成已放弃（verify 不再核对），并同步页面索引
   约定：清单改动一律走项目里的 资源/清单写回.js（保注释 / 保格式 / 一行一页）；
        new-page 写一页套件占位页（原型/<页面名>.html），原子写，并自动登记清单 + 同步页面索引；报错退出码 1。
        流程框（2.2）：--frame 写的框不存在就自动建；--new-frame 要求必须不存在；不写框名时，项目里只有一个流程框就放进去，
        没有框或有多个框就报错——不再悄悄给每一页各建一个框。 */
"use strict";
const path = require("path");
const fs = require("fs");
const vm = require("vm");
const { spawnSync } = require("child_process");
const { writeAtomic } = require("./lib/atomic-write.js");
const pageTemplate = require("./lib/page-template.js");
const upgradeLib = require("./lib/upgrade.js");
const layoutState = require("./lib/layout-state.js");
const jsObject = require("./lib/js-object.js");
const 补丁 = require("../assets/template/资源/页面补丁.js");
const { findPlaywright } = require("./lib/playwright-avail.js");
const { renderPaths } = require("./render.js");
const buildLayout = require("./build-layout.js").build;

const HERE = __dirname;
const WORKSPACE = path.resolve(HERE, "..");
const TEMPLATE = path.join(WORKSPACE, "assets/template");
/* 布尔开关（不带值）。snapshot 命令原样转发给截图脚本，所以它的开关也要认得，才不会被当成缺值的选项 */
const BOOL_FLAGS = new Set(["help", "json", "keep-examples", "no-sync", "no-snapshot", "no-build", "no-lint", "clear-branch", "dry-run", "delete-file", "to-top",
  "overview", "plan", "all", "png"]);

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
    /* --frame（2.2）：框已经在就放进去；不存在就按这个名字建一个，空项目建第一页不用再先 --new-frame */
    const hits = neu.流程框.filter((f) => f.名称 === opts.frame);
    if (hits.length > 1) throw new Error("流程框名称重复：「" + opts.frame + "」");
    if (hits.length) {
      if (!Array.isArray(hits[0].页面)) hits[0].页面 = [];
      hits[0].页面.push(page);
      return { frame: hits[0].名称, page: page.名称 };
    }
    checkFrameName(opts.frame, neu);
    neu.流程框.push({ 名称: opts.frame, 页面: [page] });
    return { frame: opts.frame, page: page.名称, 新框: true };
  }
  if (opts.newFrame) {
    /* --new-frame：要求这个框还不存在 */
    checkFrameName(opts.newFrame, neu);
    neu.流程框.push({ 名称: opts.newFrame, 页面: [page] });
    return { frame: opts.newFrame, page: page.名称, 新框: true };
  }
  /* 没写框名：项目里只有一个流程框就放进去；没有框或有多个框都要写明。
     以前默认给每一页各建一个「<页名>流程」，忘了写 --frame 就得到一页一框 */
  if (neu.流程框.length === 1) {
    const f = neu.流程框[0];
    if (!Array.isArray(f.页面)) f.页面 = [];
    f.页面.push(page);
    return { frame: f.名称, page: page.名称 };
  }
  if (!neu.流程框.length) throw new Error("项目里还没有流程框：写 --frame <框名>（不存在会自动建）或 --new-frame <框名>");
  throw new Error("项目里有 " + neu.流程框.length + " 个流程框（" + neu.流程框.map((f) => f.名称).join("、") +
    "），没写 --frame 不知道放进哪一个");
}
function checkFrameName(name, manifest) {
  if (/[<>]/.test(name) || /[\r\n\u0000-\u001f]/.test(name)) throw new Error("流程框名称含尖括号或控制字符：" + name);
  if (manifest.流程框.some((f) => f.名称 === name)) throw new Error("流程框已存在：" + name);
}
function appendPage(root, opts) {
  const r = mutateManifest(root, (neu, writer) => {
    Object.defineProperty(neu, "__root", { value: root, enumerable: false });
    return appendPageToNew(neu, opts, writer);
  });
  return { frame: r.note.frame, page: r.note.page, 新框: !!r.note.新框, 修改: r.修改 };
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
    if (fs.existsSync(routeFile)) {       /* 示例页已删，示例路由表换成新项目的首页路由，后面留一行注释掉的样例：文件头说「照下面格式登记一条」 */
      const oldText = fs.readFileSync(routeFile, "utf8");
      const eol = oldText.indexOf("\r\n") !== -1 ? "\r\n" : "\n";
      const sample = pageTemplate.路由文件(eol);
      fs.writeFileSync(routeFile, oldText.replace(/window\.路由 = \{[\s\S]*?\};/, () => sample), "utf8");
    }
    /* 2.3：新项目自带中性的外壳菜单（原型/组件/公共/菜单.js，按标题生成，不是示例的那两项）和一页占位首页 */
    const wMenu = writeAtomic(path.join(dest, "原型/组件/公共/菜单.js"), pageTemplate.菜单文件(title));
    if (!wMenu.ok) throw new Error("菜单文件写入失败：" + wMenu.error);
    const wHome = writeAtomic(path.join(dest, "原型/首页.html"), pageTemplate.首页(title));
    if (!wHome.ok) throw new Error("首页写入失败：" + wHome.error);
    const clean = pageTemplate.清单文件(title, exportName, name);
    const wr = writeAtomic(manifestPath, clean);
    if (!wr.ok) throw new Error("清单写入失败：" + wr.error);
  }
  /* 记下引擎版本（2.2）：新建的项目等于「当前技能的引擎 + 全部迁移都已到位」，以后 upgrade 据此判断要做什么 */
  const stamped = upgradeLib.writeStamp(dest, upgradeLib.skillVersion(), upgradeLib.allMigrationIds());
  if (!stamped.ok) throw new Error("引擎版本写入失败：" + stamped.error);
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
  /* --component：已登记的项目组件当根元素（套件外壳 x-shell 就是缺省，不用写）；不写就是套件外壳 + 页头 + 占位卡片 */
  let 组件 = "";
  if (flags.component) {
    const tag = String(flags.component).trim();
    const registry = readProjectRegistry(root);
    if (tag !== "x-shell" && !registry[tag]) throw new Error("未登记的组件：" + tag + "；现有：" + Object.keys(registry).join("、"));
    组件 = tag === "x-shell" ? "" : tag;
  }
  if (!/^\d{2,5}x\d{2,5}$/.test(size)) throw new Error("--size 要写成 宽x高，如 1440x900：" + size);
  const rel = "原型/" + name + ".html";
  if (fs.existsSync(path.join(root, rel))) throw new Error("页面已存在，不会覆盖：" + rel);
  if (fs.existsSync(path.join(root, "原型", name + ".page.js"))) throw new Error("同名的 .page.js 还在：先运行 upgrade 把它转成 HTML：" + name);
  const text = pageTemplate.占位页({ 名称: name, 尺寸: size, 组件, 标题: flags.title || name });
  const file = path.join(root, rel);
  const w = writeAtomic(file, text);
  if (!w.ok) throw new Error("页面写入失败：" + w.error);
  let registered = false;
  try {
    const out = appendPage(root, {
      name,
      file: rel,
      arrow: flags.arrow || "",
      annotation: flags.annotation || "",
      frame: flags.frame || null,
      newFrame: flags.after ? null : (flags["new-frame"] || null),
      after: flags.after || null,
    });
    registered = true;
    console.log("已创建页面 " + rel + " 并登记到流程框「" + out.frame + "」" + (out.新框 ? "（新流程框）" : ""));
  } catch (err) {
    if (!registered) { try { fs.unlinkSync(file); } catch (e) { /* 回滚尽力而为 */ } }
    throw err;
  }
  if (!flags["no-sync"]) syncProject(root, false);
}

/* ---------- add-page ---------- */
function commandAddPage(argv) {
  const { pos, flags } = parseArgs(argv);
  ensureFlags(flags, ["name", "file", "frame", "new-frame", "after", "arrow", "annotation", "no-sync"]);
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
  console.log("已登记页面「" + out.page + "」→ 流程框「" + out.frame + "」（--file " + flags.file + "）" + (out.新框 ? "（新流程框）" : ""));
  /* 2.2 起默认同步页面索引（批量登记时加 --no-sync，最后一次 verify 会同步） */
  if (!flags["no-sync"]) syncProject(root, false);
}

/* ---------- remove-page / move-page：在清单里找到唯一的一张卡 ---------- */
function locatePage(neu, key) {
  const hits = [];
  neu.流程框.forEach((f, fi) => (f.页面 || []).forEach((p, pi) => {
    if (p.名称 === key || p.文件 === key) hits.push({ p, f, fi, pi });
  }));
  if (!hits.length) throw new Error("找不到页面：「" + key + "」（按 名称 或 文件 匹配）");
  if (hits.length > 1) throw new Error("页面匹配到多张卡（" + hits.length + "），请改用唯一的 文件 路径：" + key);
  return hits[0];
}

/* ---------- remove-page ---------- */
function commandRemovePage(argv) {
  const { pos, flags } = parseArgs(argv);
  ensureFlags(flags, ["page", "delete-file", "no-sync"]);
  const root = requireProject(pos[0]);
  const key = flags.page;
  if (!key) throw new Error("缺 --page 页面名称");
  const out = mutateManifest(root, (neu) => {
    const hit = locatePage(neu, key);
    const file = String(hit.p.文件 || "").split("?")[0];
    let 删文件 = false;
    if (flags["delete-file"]) {
      /* 同一个页面文件可能还挂着别的卡（状态卡 ?scene=…）：还有卡在用就不删 */
      const stillUsed = [];
      neu.流程框.forEach((f) => (f.页面 || []).forEach((p) => {
        if (p !== hit.p && String(p.文件 || "").split("?")[0] === file) stillUsed.push(p.名称);
      }));
      if (stillUsed.length) throw new Error("页面文件还被这些卡引用：" + stillUsed.join("、") + "；先删那些卡，或者去掉 --delete-file 只注销这一张");
      删文件 = true;
    }
    hit.f.页面.splice(hit.pi, 1);
    /* 框里一页不剩就把空框一起删掉，画布上不留空的虚线框 */
    if (!hit.f.页面.length) neu.流程框.splice(neu.流程框.indexOf(hit.f), 1);
    return { 文件: file, 名称: hit.p.名称, 删文件 };
  });
  if (out.note.删文件) {
    const rel = checkFileRel(root, out.note.文件, "原型/", "页面文件");
    fs.rmSync(path.resolve(root, rel.split("?")[0]), { force: true });
  }
  if (!flags["no-sync"]) syncProject(root, false);
  console.log("已从清单移除页面「" + out.note.名称 + "」" + (out.note.删文件 ? "，并删除文件 " + out.note.文件 : "（页面文件还在，要一起删加 --delete-file）"));
}

/* ---------- move-page ---------- */
function commandMovePage(argv) {
  const { pos, flags } = parseArgs(argv);
  ensureFlags(flags, ["page", "after", "frame", "to-top", "no-sync"]);
  const root = requireProject(pos[0]);
  const key = flags.page;
  if (!key) throw new Error("缺 --page 页面名称");
  const how = ["after", "frame", "to-top"].filter((k) => has(flags, k));
  if (how.length !== 1) throw new Error("要写且只写一个：--after <页面名>（放到它后面）、--frame <流程框>（放到该框末尾）或 --to-top（挪到本框最前）");
  const out = mutateManifest(root, (neu, writer) => {
    const hit = locatePage(neu, key);
    const page = hit.p;
    let targetFrame = null, after = null, 描述 = "", 新框 = false;
    if (has(flags, "after")) {
      if (String(flags.after) === key) throw new Error("--after 不能写它自己：" + key);
      after = locatePage(neu, flags.after);
      targetFrame = after.f;
      描述 = "放到「" + after.p.名称 + "」后面";
    } else if (has(flags, "frame")) {
      /* 和 new-page / add-page 同一个规矩：--frame 写的框不存在就按这个名字建一个 */
      const hits = neu.流程框.filter((f) => f.名称 === flags.frame);
      if (hits.length > 1) throw new Error("流程框名称重复：「" + flags.frame + "」");
      if (hits.length) {
        targetFrame = hits[0];
      } else {
        checkFrameName(flags.frame, neu);
        targetFrame = { 名称: flags.frame, 页面: [] };
        neu.流程框.push(targetFrame);
        新框 = true;
      }
      描述 = "放到流程框「" + flags.frame + "」末尾";
    } else {
      targetFrame = hit.f;
      描述 = "挪到本流程框最前";
    }
    if (!Array.isArray(targetFrame.页面)) targetFrame.页面 = [];
    const sameFrame = targetFrame === hit.f;
    /* 写回器的约定：同一个框里调顺序，页面带着原来的来源标记按新顺序排，整段数组按新顺序重写、注释保留；
       跨框移动相当于「那边新插一页」：插到某一页之后用插入标记指明，插到末尾就不打标记（当新页追加） */
    if (!sameFrame) {
      if (!writer || typeof writer.标记来源 !== "function") throw new Error("项目缺少支持插入标记的 清单写回.js");
      writer.标记来源(page, after ? "插入:f" + after.fi + ":p" + after.pi : "");
    }
    hit.f.页面.splice(hit.pi, 1);
    /* 先移除再定位：同框时目标页在自己后面的，下标这时才是对的 */
    const index = after ? targetFrame.页面.indexOf(after.p) + 1 : (sameFrame ? 0 : targetFrame.页面.length);
    targetFrame.页面.splice(index, 0, page);
    /* 源框里一页不剩就把空框一起删掉 */
    if (!sameFrame && !hit.f.页面.length) neu.流程框.splice(neu.流程框.indexOf(hit.f), 1);
    return { 名称: page.名称, 描述, 框: targetFrame.名称, 新框 };
  });
  if (!flags["no-sync"]) syncProject(root, false);
  console.log("已移动页面「" + out.note.名称 + "」：" + out.note.描述 + "（流程框「" + out.note.框 + "」" + (out.note.新框 ? "，新流程框" : "") +
    "，清单修改 " + out.修改 + " 处）");
}

/* ---------- new-annotation ---------- */
function commandNewAnnotation(argv) {
  const { pos, flags } = parseArgs(argv);
  ensureFlags(flags, ["name", "page", "no-sync"]);
  const root = requireProject(pos[0]);
  const name = flags.name;
  if (!name) throw new Error("缺 --name 标注名（也是文件名，如 首页-标注）");
  checkPageName(name);
  const rel = "标注/" + name + ".html";
  const file = path.join(root, rel);
  if (fs.existsSync(file)) throw new Error("标注已存在，不会覆盖：" + rel);
  /* 以模板里的示例标注为底（数据块上方带着写法说明），只换标题和数据块 */
  const skeleton = fs.readFileSync(path.join(TEMPLATE, "标注", "示例-首页-标注.html"), "utf8");
  const data = "window.标注数据 = {\n  内容: [\n    {\n      底色: '黄',\n      文字: [\n" +
    "        { 标题: '一、交互说明', 字号: 18 },\n" +
    "        { 正文: '1.在这里写这一页的交互逻辑、UI 需求、业务规则，一行一条。' },\n" +
    "      ],\n    },\n  ],\n};";
  const title = name.replace(/-标注$/, "") + " 交互标注";
  const text = skeleton
    .replace(/<title[^>]*>[\s\S]*?<\/title>/i, () => "<title>" + title + "</title>")
    .replace(/window\.标注数据 = \{[\s\S]*?\n\};/, () => data);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const w = writeAtomic(file, text);
  if (!w.ok) throw new Error("标注写入失败：" + w.error);
  let 挂接 = "";
  if (has(flags, "page")) {
    try {
      const hit = mutateManifest(root, (neu) => {
        const h = locatePage(neu, flags.page);
        h.p.标注 = rel;
        return h.p.名称;
      });
      挂接 = hit.note;
    } catch (err) {
      /* 没挂上（页面名写错等）：刚写的标注文件撤掉，不留一份清单里没有的孤儿标注 */
      try { fs.unlinkSync(file); } catch (e) { /* 撤销尽力而为 */ }
      throw err;
    }
  }
  if (!flags["no-sync"]) syncProject(root, false);
  console.log("已创建标注 " + rel + (挂接 ? "，并挂到页面「" + 挂接 + "」" : "") +
    "（只改文件里的「标注内容」数据块；样式和渲染程序在 资源/ 下共用）");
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

/* ---------- changes（2.3）：看 / 放弃 用户改动日志 ---------- */
/* 项目根 页面改动.js 是拼页面保存时自动记的（每条 = 某页某元素某字段的原值 → 新值），verify 逐条核对还在不在，
   被覆盖报 user.edit-lost。不带参数列出来；--drop <编号>（可逗号分隔多写几个）把某几条标成「已放弃」——
   只有用户确认这条改动不要了才这么做——写回日志并同步页面索引（画布卡上的「改过 N 处」跟着变）。 */
function commandChanges(argv) {
  const { pos, flags } = parseArgs(argv);
  ensureFlags(flags, ["drop"]);
  const root = requireProject(pos[0]);
  const 日志文件 = path.join(root, "页面改动.js");
  if (!fs.existsSync(日志文件)) { console.log("项目里没有 页面改动.js：还没有人在拼页面里改过页面。"); return 0; }
  const got = jsObject.读取(fs.readFileSync(日志文件, "utf8"), "页面改动");
  if (!got.ok) throw new Error("页面改动.js 读不出来：" + got.错误);
  const 条 = got.值 && Array.isArray(got.值.改动) ? got.值.改动 : [];
  const 生效 = 条.filter((e) => e && e.状态 !== "已放弃");
  const 截 = (v) => { const s = String(v === undefined || v === null ? "" : v); return s.length > 40 ? s.slice(0, 39) + "…" : s; };
  if (flags.drop === undefined) {
    if (!生效.length) { console.log("页面改动.js 里没有生效的改动（共 " + 条.length + " 条，都已放弃）。"); return 0; }
    console.log("用户改动 " + 生效.length + " 条（" + 日志文件 + "）：改这些页面时要保留，verify 会逐条核对");
    生效.forEach((e) => console.log("  #" + e.编号 + "  " + e.文件 + (e.行 ? ":" + e.行 : "") + "  " + (e.标签 ? "<" + e.标签 + "> " : "") + (e.标识 || "") +
      "\n        " + e.字段 + "：" + 截(e.原值) + "  →  " + 截(e.新值) + "（" + (e.时间 || "") + (Number(e.次数) > 1 ? "，改过 " + e.次数 + " 次" : "") + "）"));
    console.log("确认某条不要了：node scripts/prototype-cli.js changes <项目根> --drop <编号>");
    return 0;
  }
  const 放弃的 = [];
  String(flags.drop).split(",").map((s) => s.trim()).filter(Boolean).forEach((s) => {
    const e = 生效.find((x) => Number(x.编号) === Number(s));
    if (!e) throw new Error("没有编号为 " + s + " 的生效改动（先不带 --drop 列出来看编号）");
    e.状态 = "已放弃";
    放弃的.push(e);
  });
  const out = writeAtomic(日志文件, 补丁.日志文本(got.值));
  if (!out.ok) throw new Error("写 页面改动.js 失败：" + out.error);
  放弃的.forEach((e) => console.log("已放弃 #" + e.编号 + "  " + e.文件 + "  " + e.字段 + "：" + 截(e.新值)));
  syncProject(root, false);
  console.log("共放弃 " + 放弃的.length + " 条，还生效 " + (生效.length - 放弃的.length) + " 条；页面索引已同步。");
  return 0;
}

/* ---------- verify ---------- */
/* 截图脚本带 --json 时最后一行是「快照结果 {…}」；取不出来返回 null */
function parseShotResult(stdout) {
  const line = String(stdout || "").split(/\r?\n/).reverse().find((l) => l.indexOf("快照结果 ") === 0);
  if (!line) return null;
  try { return JSON.parse(line.slice("快照结果 ".length)); } catch (err) { return null; }
}

/* 一步跑一个脚本，记进 steps。pick 从脚本输出里取结构化结果（比如体检的整个问题数组）并进这一步 */
function makeStepRunner(steps, root, quiet) {
  return (name, script, args, pick) => {
    const t0 = Date.now();
    const r = runNode([script].concat(args || []), root, true);
    const step = Object.assign({ name, ok: r.status === 0, ms: Date.now() - t0 }, pick ? pick(r) : {});
    if (!step.ok && !step.错误) step.错误 = tail(r.stderr || r.stdout, 40) || ("exit " + r.status);
    steps.push(step);
    if (!quiet) console.log((step.ok ? "✔ " : "✘ ") + name + "（" + step.ms + "ms）");
    if (!step.ok) console.error(step.错误);
    return step;
  };
}

/* 快照那一步要是不用开浏览器（没有要截的），整画布总览图就在这次构建的会话里顺手出——浏览器已经开着，不用再开一次；
   快照那一步要开浏览器的话，总览图由它出（新截的页面内容才是新的），这里就不出。返回 {} 表示构建时要出图，null 表示不出 */
function overviewInBuild(root, flags) {
  if (flags["no-snapshot"]) return null;
  const p = runNode([path.join(HERE, "capture-snapshots.js"), root, "--plan", "--no-sync"], root, true);
  const line = String(p.stdout || "").split(/\r?\n/).find((l) => l.indexOf("快照计划 ") === 0);
  if (!line) return null;
  try { return JSON.parse(line.slice("快照计划 ".length)).可跳过 ? {} : null; } catch (err) { return null; }
}

async function verifyProject(root, flags) {
  const started = Date.now();
  const steps = [];
  const quiet = !!flags.json;
  const pw = findPlaywright();
  const execStep = makeStepRunner(steps, root, quiet);
  /* 这一步不跑，原因记下来（用了跳过开关、缺 Playwright、产物还新） */
  const skipStep = (name, why) => {
    steps.push({ name, ok: true, skipped: true, 原因: why, ms: 0 });
    if (!quiet) console.log("－ " + name + "（跳过：" + why + "）");
  };
  /* 前面有步骤失败：后面的步骤没跑，不记成失败 */
  const giveUp = (name) => { steps.push({ name, ok: false, skipped: true, 原因: "前面有步骤失败" }); };

  if (!quiet) console.log("verify：" + root);
  let failed = false;

  /* 1 同步索引 */
  failed = !execStep("同步索引", path.join(HERE, "sync-index.js"), [root]).ok;

  /* 2 体检：问题数组整个放进这一步的「问题」（以前只留输出末 6 行，问题一多就看不全） */
  if (failed) giveUp("体检");
  else if (flags["no-lint"]) skipStep("体检", "--no-lint");
  else {
    const step = execStep("体检", path.join(HERE, "lint-2.js"), [root, "--json"], (r) => {
      let report = null;
      try { report = JSON.parse(r.stdout); } catch (err) { report = null; }
      if (!report || !Array.isArray(report.问题)) return {};
      const errs = report.问题.filter((p) => p.级别 === "错误");
      return {
        汇总: report.汇总, 问题: report.问题,
        错误: errs.length ? "体检错误 " + errs.length + " 条（全部见这一步的「问题」）：\n" +
          errs.slice(0, 8).map((p) => "  " + p.文件 + (p.行 ? ":" + p.行 : "") + "  " + p.信息).join("\n") : "",
      };
    });
    failed = !step.ok;
  }

  /* 3 构建布局：清单、页面索引、引擎文件都没变就沿用产物，不开浏览器；缺 Playwright 跳过并给安装命令 */
  if (failed) giveUp("构建布局");
  else if (flags["no-build"]) skipStep("构建布局", "--no-build");
  else if (!pw.ok) skipStep("构建布局", pw.提示);
  else {
    const fresh = layoutState.isFresh(root);
    if (fresh.fresh) skipStep("构建布局", "清单、页面索引、引擎文件都没变，沿用 构建/布局.js");
    else {
      const t0 = Date.now();
      let step;
      try {
        const r = await buildLayout(root, { 总览: overviewInBuild(root, flags) });
        step = { name: "构建布局", ok: true, ms: Date.now() - t0, 原因: fresh.原因, 卡片: r.卡片, 虚线框: r.虚线框, 箭头: r.箭头, 页面错误: r.页面错误, 页面错误列表: r.页面错误列表 };
        if (r.总览) step.总览 = r.总览;
      } catch (err) {
        step = { name: "构建布局", ok: false, ms: Date.now() - t0, 错误: String((err && err.message) || err) };
      }
      steps.push(step);
      if (!quiet) console.log((step.ok ? "✔ " : "✘ ") + "构建布局（" + step.ms + "ms，" + fresh.原因 + "）");
      if (!step.ok) { console.error(step.错误); failed = true; }
      else if (step.页面错误) console.error("页面脚本报错 " + step.页面错误 + " 条：\n" + step.页面错误列表.join("\n"));
    }
  }

  /* 4 增量快照 + 整画布总览图：截图脚本自己判断「快照记录都没变」，没变就不开浏览器 */
  let 新截 = [];
  if (failed) giveUp("增量快照");
  else if (flags["no-snapshot"]) skipStep("增量快照", "--no-snapshot");
  else if (!pw.ok) skipStep("增量快照", pw.提示);
  else {
    const step = execStep("增量快照", path.join(HERE, "capture-snapshots.js"), [root, "--jobs", "2", "--no-sync", "--overview", "--json"], (r) => {
      const shot = parseShotResult(r.stdout);
      /* 没开浏览器也算「跳过」：机器可读的汇总里和其它跳过的步骤一个样子 */
      return shot ? { 新截: shot.新截, 跳过: shot.跳过, 原因: shot.未开浏览器 ? "快照记录都没变，没开浏览器" : "",
        skipped: !!shot.未开浏览器 } : {};
    });
    新截 = step.新截 || [];
    /* 截图脚本带 --no-sync：新截的页面要把实测尺寸并回页面索引，这里补一次同步 */
    if (step.ok && 新截.length) {
      const s = runNode([path.join(HERE, "sync-index.js"), root], root, true);
      if (s.status !== 0) step.警告 = "收尾同步页面索引失败：" + tail(s.stderr || s.stdout, 10);
      /* 量出来的尺寸并回索引后索引可能变了（比如标注高度和原来记的不一样）：布局跟着重建一次，verify 结束时产物是新的。
         总览图也在这次重建里重出——刚才快照那一步出过一张，但那是按重建前的布局截的，不重出就比布局产物旧 */
      const after = layoutState.isFresh(root);
      if (!after.fresh) {
        try {
          const r = await buildLayout(root, { 总览: {} });
          step.收尾重建 = { 原因: after.原因, 卡片: r.卡片, 页面错误: r.页面错误 };
          if (r.总览) step.总览 = r.总览;
        } catch (err) {
          step.警告 = "收尾重建布局失败：" + String((err && err.message) || err);
        }
      }
    }
    if (!quiet) console.log("  新截 " + 新截.length + " 张，跳过 " + step.跳过 + " 张" +
      (step.skipped ? "（快照记录都没变，没开浏览器）" : "") + (step.警告 ? "；" + step.警告 : ""));
    failed = !step.ok;
  }

  /* render：总览图和每张卡快照的路径，交付前先看图（见 lib/overview.js） */
  const render = renderPaths(root, 新截);
  const summary = { ok: !failed, root, ms: Date.now() - started, steps, render };
  if (quiet) console.log(JSON.stringify(summary, null, 2));
  else {
    console.log(failed ? "verify 未通过" : "verify 通过（" + summary.ms + "ms）");
    console.log("总览图：" + (render.画布图 || "没有（需要 Playwright；或用了 --no-snapshot）") +
      "；快照 " + render.快照.length + " 张" + (render.缺快照.length ? "，没有快照的卡 " + render.缺快照.length + " 张" : ""));
    if (!failed && render.画布图) console.log("交付前先看图：读总览图，再读这一轮新截页面的快照（路径见 --json 的 render）。");
  }
  return summary.ok;
}

const HELP = `canvas-prototype CLI
用法：node scripts/prototype-cli.js <命令> [参数]

常用小改动（写清单均保注释/格式）：
  new <目录> [--title 标题] [--name 画布标题] [--export-name 前缀] [--keep-examples] [--no-sync]
      从模板建新项目（删示例页并首次同步）：自带按标题生成的外壳菜单（原型/组件/公共/菜单.js）和一页占位首页 原型/首页.html
  new-component <根> --tag 标签名 [--category 分类] [--props title,state] [--desc 用途] [--no-sync]
      生成组件 JS/CSS 骨架（customElements + slots + props），同步更新登记表/组件清单
  new-page <根> --name 页面名 [--size 1440x900] [--component 组件标签 --title 标题] [--frame 框 | --new-frame 框 | --after 页面名] [--arrow 文字] [--annotation 标注] [--no-sync]
      新建 HTML 占位页 原型/<页面名>.html（套件外壳 + 页头 + 占位卡片；宽 < 600 按手机页出顶栏）→ 登记清单 → 同步索引
  add-page <根> --name 页面名 --file 原型/xx.html [--frame 框 | --new-frame 框 | --after 页面名] [--arrow 文字] [--annotation 标注] [--no-sync]
      登记已有页面（.html，可带 ?scene=）到流程框末尾，或插到 --after 指定页面之后
  remove-page <根> --page 页面名 [--delete-file] [--no-sync]
      从清单移除一页（空流程框一并删）；--delete-file 连页面文件一起删（还被别的卡引用时拒绝）
  move-page <根> --page 页面名 (--after 页面名 | --frame 流程框 | --to-top) [--no-sync]
      调整页面顺序，或挪到别的流程框
  new-annotation <根> --name 标注名 [--page 页面名] [--no-sync]
      生成一份标注文件（标注/<名>.html，只含数据块）；带 --page 顺手挂到这一页下面
  edit-page <根> --page 页面名 [--arrow 文字] [--arrow-color 色] [--title-color 色] [--annotation 标注]
            [--annotation-name 名称] [--annotation-color 色] [--row N] [--col N] [--stack N] [--anchor 目标]
            [--branch-to 目标] [--branch-text 文字] [--clear-branch]
      改卡片字段（空字符串删除对应字段；数字字段按整数校验）
  upgrade <根> [--dry-run] [--json] [--no-sync]
      把技能里的引擎（资源/、index.html）更新到存量项目，并执行还没跑过的迁移；覆盖前备份到 _升级备份/
  render <根> [--json]
      出一张整画布总览图 快照/画布总览.jpg，并列出各卡快照的路径（布局旧了会先重新构建；不重新截图）
  lint <根> [--json]
      体检：旧版体检（死链与死路由、颜色、组件、页面写法、清单、笔记、体积…）+ HTML 体检
      （套件词汇——未知的参数、插槽、数据块字段；内联样式里的色值和字号；图标名、类名、状态标记、标签结构）/ 同名 .page.js 冲突
  snapshot <根> [--only 页名,页名 | --all | --png | --overview | --json | --no-sync]
      复用增量截图脚本
  verify <根> [--no-snapshot] [--no-build] [--no-lint] [--json]
      一条命令依次执行：同步索引 → 体检 → 构建布局 → 增量快照（带总览图）。
      布局产物还新、快照记录都没变时不开浏览器；缺 Playwright 时构建和快照两步跳过并提示安装命令。
      --json 输出机器可读汇总：每步结果、体检的全部问题、总览图和快照路径（render）。
      通过之后先看图再交付：读 render.画布图，再读这一轮新截页面的快照（render.新截快照）。
  changes <根> [--drop 编号[,编号]]
      列出拼页面记下的用户改动（项目根 页面改动.js；改这些页面时要保留，verify 逐条核对，被覆盖报 user.edit-lost）；
      --drop 把某几条标成已放弃（用户确认这条改动不要了才用），并同步页面索引

流程框：--frame 写的框不存在会自动建；--new-frame 要求必须不存在；不写框名时项目里只有一个流程框就放进去，
        没有框或有多个框会报错。批量建页每条都加 --no-sync，最后一次 verify 会同步。

帮助：node scripts/prototype-cli.js help
文档：技能按需读——改清单字段看 资源/拼装台.html 或 资源/清单写回.js 顶部注释；写页面前先读 references/套件目录.md 和项目里的 组件清单.md。`;

function commandUpgrade(argv) {
  const { pos, flags } = parseArgs(argv);
  ensureFlags(flags, ["json", "dry-run", "no-sync"]);
  const root = requireProject(pos[0]);
  const s = upgradeLib.run(root, { dryRun: !!flags["dry-run"] });
  /* 真有文件变了才需要同步页面索引（引擎文件、index、迁移改写的都算） */
  const changed = s.说明 === "升级完成" &&
    (s.引擎文件.length > 0 || s.index !== "相同" || s.迁移结果.some((m) => m.改了.length > 0));
  if (changed && !flags["no-sync"]) syncProject(root, !!flags.json);
  if (flags.json) {
    console.log(JSON.stringify(s, null, 2));
  } else {
    console.log("项目：" + root + "（项目原版本 " + (s.项目原版本 || "没有记录") + " → 技能 " + s.技能版本 + "）");
    console.log("引擎文件：替换 " + s.引擎.替换 + "、新增 " + s.引擎.新增 + "、相同 " + s.引擎.相同 + "；index.html " + s.index +
      (s.自定义脚本 ? "（保留 " + s.自定义脚本 + " 个项目自定义脚本）" : ""));
    s.引擎文件.slice(0, 30).forEach((e) => console.log("  " + e.状态 + "  " + e.文件));
    if (s.引擎文件.length > 30) console.log("  …共 " + s.引擎文件.length + " 个");
    s.迁移.forEach((m) => console.log((s.预演 ? "待执行迁移 " : "已执行迁移 ") + m.编号 + " " + m.名称 + "：" + (m.文件.length ? m.文件.join("、") : "没有要改的文件")));
    s.迁移结果.forEach((m) => m.跳过.forEach((x) => console.log("  跳过 " + x.文件 + "：" + x.原因)));
    if (s.备份目录) console.log("被覆盖的旧文件备份在：" + s.备份目录);
    console.log(s.说明);
  }
  return 0;
}

/* 体检的机器可读结果。评测脚本（scripts/eval/run.js）在同一个进程里调它：
   lint 命令的输出走的是继承的 stdio，被别的脚本 require 时收不回来，这里单独给一个能拿到返回值的入口 */
function lintReport(root) {
  root = requireProject(root);
  const r = runNode([path.join(HERE, "lint-2.js"), root, "--json"], root, true);
  let report = null;
  try { report = JSON.parse(r.stdout); } catch (err) { report = null; }
  return {
    ok: r.status === 0 && !!report,
    汇总: report ? report.汇总 : null,
    问题: report && Array.isArray(report.问题) ? report.问题 : [],
    错误: report ? "" : (tail(r.stderr || r.stdout, 10) || "exit " + r.status),
  };
}

function main(args) {
  /* 不传参数就是命令行入口；测试（test-upgrade.js）直接传参数数组调，不起子进程 */
  const argv = args || process.argv.slice(2);
  const cmd = argv[0];
  if (!cmd || cmd === "help" || cmd === "--help" || cmd === "-h") { console.log(HELP); return 0; }
  const rest = argv.slice(1);
  switch (cmd) {
    case "new": commandNew(rest); return 0;
    case "new-component": commandNewComponent(rest); return 0;
    case "new-page": commandNewPage(rest); return 0;
    case "add-page": commandAddPage(rest); return 0;
    case "remove-page": commandRemovePage(rest); return 0;
    case "move-page": commandMovePage(rest); return 0;
    case "new-annotation": commandNewAnnotation(rest); return 0;
    case "edit-page": commandEditPage(rest); return 0;
    case "upgrade": return commandUpgrade(rest);
    case "changes": return commandChanges(rest);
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
      return verifyProject(root, flags).then((ok) => (ok ? 0 : 1));
    }
    case "render": {
      const { pos, flags } = parseArgs(rest);
      ensureFlags(flags, ["json"]);
      const root = requireProject(pos[0]);
      return require("./render.js").renderProject(root).then((r) => {
        if (flags.json) { console.log(JSON.stringify(r, null, 2)); return r.ok ? 0 : 1; }
        if (!r.ok) { console.error(r.原因); return 1; }
        console.log("画布总览：" + r.画布图 + "（" + r.总览.宽 + "×" + r.总览.高 + "，" + r.总览.卡 + " 张卡）");
        console.log("布局：" + r.布局 + "；快照 " + r.快照.length + " 张" +
          (r.缺快照.length ? "，没有快照的卡 " + r.缺快照.length + " 张（先跑 verify）" : ""));
        return 0;
      });
    }
    default: throw new Error("未知命令：" + cmd + "；运行 help 查看命令");
  }
}

/* main 多数情况同步返回数字；verify / render 返回 Promise（要等浏览器）。
   命令行直接跑时在这里收尾（出错打印并退出码 1）；被测试 require 时不自动执行，直接调 main(参数数组) */
function run() {
  return Promise.resolve()
    .then(() => main())
    .then((code) => { process.exitCode = typeof code === "number" ? code : 0; return code; })
    .catch((err) => {
      console.error("错误：" + (err && err.message || err));
      process.exitCode = 1;
      return 1;
    });
}
if (require.main === module) run();
module.exports = { main, run, HELP, lintReport };
