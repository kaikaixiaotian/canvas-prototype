/* 笔记区（第一期：只读 + 逐层选中）端到端回归测试：页面侧画布桥、画布侧笔记区、
   清单 / 角标 / 本地服务 / 启动器三块放在一起的完整回归。
   用法：node scripts/test-notes.js <项目根目录> [--file] [--touch] [--mobile]
     --file   用 file:/// 打开画布（默认用 scripts/serve.js 起本地服务走 http）
     --touch  跑「触屏」场景（context 开 hasTouch，CDP 合成触摸）：双击轻点选中整页并取景、
              单指拖动取消、双指捏合取消、点角标选中并打开笔记区、点空白取消、Esc 清掉
     --mobile 配合 --touch：isMobile + 390×844 小屏，只跑核心几条
   不带场景开关时跑主场景。断言全部通过退出码 0，任何一条失败退出码 1。
   依赖：playwright（仓库目录下 require 可用）、scripts/serve.js；行为 7（本地服务 /
   启动器）和特制数据组只随主场景跑，需要能 spawn 子进程（node、cmd、taskkill、netstat）。
   覆盖（主场景，http + 鼠标；项目没有对应数据时相关组打印「跳过」不算失败）：
     启动    引擎 / 笔记区 / 渲染器就绪、面板初始隐藏；清单已加载（没有→内容组跳过）
     取景    双击已加载卡：按「原型页 + 笔记区」整体取景（1600×900 / 1366×768 / 1280×720 /
             800×1000 四个视口都量），面板紧贴卡右侧（left = 卡 left + 卡宽，中间只有 2px
             深灰竖线、左缘无圆角，宽 400、高 = 卡高 − 40），跟画布缩放平移；再双击进到
             鼠标下的下一层、不再放大、不发 canvas-dblclick
     补发    双击还没加载的卡（占位）：页面就绪后补发 canvas-notes-root，最终画面和双击
             已加载的卡一致（各视口都量）；没带画布桥的页面仍是原来的原生放大（行为 6）
     面板    只显示这一层自己的笔记（绝不带下级）；空层占位；http 下没有 file 提示；
             没有失联笔记时底部不列失联提示；① 配色跟页面右缘：浅底深字 / 深底浅字 /
             取不到白底，前景背景对比度 ≥ 4.5
     隐藏    点空白 / 按下别的卡 / Ctrl+拖动 / Ctrl+滚轮都取消并隐藏；点面板自己 /
             缩放按钮 / 放大动画不取消；Esc 逐层退、整页再按清掉（页面发
             canvas-notes-cleared，画布不回发 clear）；面板上普通滚轮留给面板
     装饰    蓝框和角标由画布渲染（#noteDecor，可以出原型范围）：整页蓝框整圈都在页面
             矩形外侧；贴页面边缘的角标完整露出；被滚动区裁掉的列表行角标夹进可视区
             或不画、蓝框被裁（clip-path）；单击角标选中；按在选中卡角标上不取消、
             按在别的卡角标上取消并选新；滚轮落在角标上转发 canvas-scroll，底下滚动区
             能滚；触屏从角标起手拖动是平移画布；拖动 / 缩放后蓝框清掉、角标保留；
             卸 iframe 后角标和蓝框清掉；角标是 div、没有 tabindex、不是 Tab 焦点；
             数字 = 清单序号 + 1；@page 不画；（模板）隐藏弹窗的角标不画、打开后出现
     渲染    笔记渲染器：标题 / 列表 / 表格 / 代码块 / 粗体；原始 HTML 转义；javascript:
             链接去掉；畸形输入不抛异常
     包裹层  纯包裹层不进层级链：连点到底选中的是它最近的有意义祖先，不是包裹层自己
     数据    （特制临时副本）清单按文件名排序、角标数字跟着序号走；空笔记不进清单、
             不显示角标；页面没有 @page 笔记时没有页面角标、占位照常；失联笔记进面板
             底部；canvas-notes-resolved 报缺失
     行为7   本地服务：只监听 127.0.0.1、GET / HEAD 200、笔记清单 Content-Type 是 JS、
             POST 405、GET /api/* 405、no-store / nosniff、路径穿越（..%5c、盘符、/../、
             %2e%2e）拿不到根外文件、index.html 注入 window.画布本地服务（令牌）、
             /api/ping 令牌不对 / Origin 不符 403、/api/bye 超 2KB（含分块传输）413、
             请求体 null 400、GET /api/bye 405；启动器：主形式 .vbs
             （launcher.wscriptAvailable() 判定，不可用回退 .bat——同样带 --open，关掉
             浏览器标签服务也会自动退出，关窗即停）在项目临时副本上真跑：后台运行无
             命令窗（wscript 和它的子 node——按父进程 ID 找——MainWindowHandle 全 0）、
             地址来自私有日志文件（不碰共享日志）、请求 200；原型页（顶层文档）也注入、
             卡片 iframe（sec-fetch-dest=iframe/embed/object）不注入、/INDEX.HTML
             大小写不敏感注入；关掉画布标签（原型页标签还开着）服务不退；刷新竞态
             （连刷 30 次）服务不退；全关后进程树退出、wscript 退出码 0、wscript 和
             子 node 双 PID 无残留；提示条：服务活着不显示、服务被结束后下一次报活
             失败出现（pointer-events=none）、同端口恢复后收起；从没有客户端 →
             退出码 2，启动器日志有手动命令和日志位置；sweepDecisions 纯函数：
             睡眠补偿 / 宽限删除 / 退出码 2（进程内断言）
   项目没有笔记（清单为空或没有清单文件）时：选中 / 取景 / 隐藏 / 行为 7 照常跑，
   笔记内容、角标数字这类组自动跳过并打印原因。
   「空笔记不显示角标」等需要特别数据的组：脚本把技能模板复制到系统临时目录、写入
   特制的笔记文件、跑 scripts/sync-index.js 生成清单后对副本断言；临时目录结束即删。
   进程纪律：本脚本起的所有服务 / 子进程（静态服务、本地服务、wscript / cmd 启动器、浏览器）
   都在 finally 里结束并等待退出；启动器 / 本地服务用 taskkill /T /F 按进程树结束，
   结束前逐个确认无残留。 */
"use strict";
const path = require("path");
const fs = require("fs");
const os = require("os");
const http = require("http");
const { spawn, spawnSync, execFile } = require("child_process");
const { createStaticServer, listenSafePort } = require("./serve.js");
const launcher = require("./lib/launcher.js");
const { chromium } = require("playwright");

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok: !!ok });
  console.log((ok ? "通过 " : "失败 ") + name + (detail !== undefined && detail !== "" ? "  （" + detail + "）" : ""));
}
function skip(name, reason) {
  results.push({ name, ok: true, skipped: true, reason });
  console.log("跳过 " + name + "（" + reason + "）");
}
const near = (a, b, tol) => Math.abs(a - b) <= (tol === undefined ? 2 : tol);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/* ① 配色断言用的色彩小工具：WCAG 相对亮度 / 对比度（rgb 串 → { r, g, b }） */
function parseRgbColor(s) {
  const str = String(s || "").trim();
  const hex = /^#([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(str);
  if (hex) {
    const h = hex[1].length === 3 ? hex[1].split("").map((c) => c + c).join("") : hex[1];
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
  }
  const m = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(str);
  return m ? { r: +m[1], g: +m[2], b: +m[3] } : null;
}
function relLumOf(c) {
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
}
function contrastRatioOf(a, b) {
  const la = relLumOf(a), lb = relLumOf(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/* ===== 页面内小工具（serialize 后传给 evaluate）===== */
const JS = {
  boot: () => !!window.画布引擎 && !!window.画布笔记 && typeof window.笔记渲染 === "function" && !!document.getElementById("notePanel"),
  manifest: () => !!(window.画布笔记清单 && window.画布笔记清单.页面 && typeof window.画布笔记清单.页面 === "object" && Object.keys(window.画布笔记清单.页面).length),
  manifestKeys: (pageName) => {
    const m = window.画布笔记清单;
    const list = m && m.页面 && m.页面[pageName];
    return Array.isArray(list) ? list.map((e) => e && e.组件) : null;
  },
  manifestEntry: (arg) => {
    const m = window.画布笔记清单;
    const list = m && m.页面 && m.页面[arg.page];
    if (!Array.isArray(list)) return null;
    const en = list.find((e) => e && e.组件 === arg.key);
    return en ? { 正文: String(en.正文 || ""), 名称: String(en.名称 || "") } : null;
  },
  firstPageCard: () => {
    const el = Array.from(document.querySelectorAll('#world .canvas-el[id^="page-"]')).find((e) => !e.dataset.annot);
    return el ? { id: el.id, file: el.dataset.file || "" } : null;
  },
  nthPageCard: (i) => {
    const list = Array.from(document.querySelectorAll('#world .canvas-el[id^="page-"]')).filter((e) => !e.dataset.annot);
    const el = list[i];
    return el ? { id: el.id, file: el.dataset.file || "" } : null;
  },
  centerCard: (arg) => {
    const E = window.画布引擎;
    const c = document.getElementById(arg.id);
    const r = E.dom.viewport.getBoundingClientRect();
    const z = arg.z;
    E.view.zoom = z;
    E.view.panX = arg.px !== undefined ? arg.px : r.width / 2 - (parseFloat(c.style.left) + c.offsetWidth / 2) * z;
    E.view.panY = arg.py !== undefined ? arg.py : r.height / 2 - (parseFloat(c.style.top) + (c.offsetHeight - 40) / 2) * z;
    E.updateTransform();
  },
  cardReady: (id) => { const c = document.getElementById(id); return !!c && c._lazy === "ready" && !!c.querySelector("iframe"); },
  /* 桥已就绪：canvas-bridge 收到后画布把 iframe 放开（pointer-events:auto）；
     iframe 的 load 事件在 about:blank 就会先响一次，_lazy==='ready' 不代表页面脚本活了 */
  bridgeUp: (id) => {
    const c = document.getElementById(id);
    const f = c && c.querySelector("iframe");
    return !!f && f.style.pointerEvents === "auto";
  },
  cardOnScreen: (id) => {
    const c = document.getElementById(id);
    if (!c) return null;
    const r = c.getBoundingClientRect();
    const vr = document.getElementById("viewport").getBoundingClientRect();
    return { l: r.left, t: r.top, r: r.right, b: r.bottom, cx: r.left + r.width / 2, cy: r.top + r.height / 2,
      inView: r.left < vr.right - 20 && r.right > vr.left + 20 && r.top < vr.bottom - 20 && r.bottom > vr.top + 20 };
  },
  view: () => ({ zoom: window.画布引擎.view.zoom, panX: window.画布引擎.view.panX, panY: window.画布引擎.view.panY }),
  selKey: () => { const s = window.画布笔记.state(); return s ? s.key : null; },
  panelHidden: () => document.getElementById("notePanel").hidden,
  panelView: () => {
    const p = document.getElementById("notePanel");
    if (p.hidden) return { hidden: true };
    const r = p.getBoundingClientRect();
    const vr = document.getElementById("viewport").getBoundingClientRect();
    return {
      hidden: false,
      style: { left: parseFloat(p.style.left), top: parseFloat(p.style.top), w: parseFloat(p.style.width), h: parseFloat(p.style.height) },
      screen: { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height },
      inView: r.left >= vr.left - 2 && r.top >= vr.top - 2 && r.right <= vr.right + 2 && r.bottom <= vr.bottom + 2,
      name: p.querySelector(".note-panel-name").textContent,
      body: p.querySelector(".note-panel-body").innerHTML,
      bodyText: p.querySelector(".note-panel-body").textContent,
      foot: p.querySelector(".note-panel-foot").innerHTML,
      bodyScrollTop: p.querySelector(".note-panel-body").scrollTop,
      bodyScrollable: (() => { const b2 = p.querySelector(".note-panel-body"); return b2.scrollHeight > b2.clientHeight + 4; })(),
    };
  },
  cardGeom: (id) => {
    const c = document.getElementById(id);
    return { left: parseFloat(c.style.left), top: parseFloat(c.style.top), w: c.offsetWidth, h: c.offsetHeight, file: c.dataset.file };
  },
  expectedFit: (arg) => {
    const E = window.画布引擎;
    const c = document.getElementById(arg.id);
    const vr = E.dom.viewport.getBoundingClientRect();
    const aside = arg.aside || 0;
    return Math.min((vr.width - 120) / (c.offsetWidth + aside), (vr.height - 120) / c.offsetHeight);
  },
  screenOfFramePoint: (arg) => {
    const c = document.getElementById(arg.id);
    const f = c.querySelector("iframe");
    if (!f) return null;
    const rr = f.getBoundingClientRect();
    const z = window.画布引擎.view.zoom;
    return { x: rr.left + arg.x * z, y: rr.top + arg.y * z };
  },
  screenOfFrameRect: (arg) => {
    /* iframe 视口里的矩形 → 画布屏幕矩形（和 screenOfFramePoint 同一套换算） */
    const c = document.getElementById(arg.id);
    const f = c && c.querySelector("iframe");
    if (!f || !arg.r) return null;
    const rr = f.getBoundingClientRect();
    const z = window.画布引擎.view.zoom;
    const x = rr.left + arg.r.x * z, y = rr.top + arg.r.y * z;
    return { x: x, y: y, w: arg.r.w * z, h: arg.r.h * z, l: x, t: y, r: x + arg.r.w * z, b: y + arg.r.h * z };
  },
  framePointOf: (arg) => {
    /* （在卡片 iframe 里跑）页面内坐标：某个选择器元素的中心（或顶部偏移）；不可见返回 null */
    const el = document.querySelector(arg.sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return null;
    return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + Math.min(r.height / 2, arg.topCap || 14)),
      key: el.getAttribute("data-note") || el.id || "" };
  },
  /* 蓝框与角标（画布侧装饰层，父页面 DOM 直接可读；#noteDecor 由 画布-笔记.js 维护，
     蓝框 / 角标不再画在页面 iframe 里） */
  decorState: () => {
    const d = document.getElementById("noteDecor");
    if (!d) return { frame: null, badges: [], absent: true };
    const f = d.querySelector(".note-frame");
    const fr = f && !f.hidden ? f.getBoundingClientRect() : null;
    const pn = document.getElementById("notePanel");
    const pns = getComputedStyle(pn);
    const badges = Array.from(d.querySelectorAll(".note-badge-wrap")).map((w) => {
      const v = w.querySelector(".note-badge");
      const vs = getComputedStyle(v);
      const r = v.getBoundingClientRect();
      const hit = w.querySelector(".note-badge-hit");
      return { key: w.dataset.key, card: w.dataset.card, n: v.textContent,
        tag: v.tagName, hasTabAttr: v.hasAttribute("tabindex"),
        size: v.offsetWidth, border: vs.borderTopWidth + " " + vs.borderTopStyle + " " + vs.borderTopColor,
        bg: vs.backgroundColor, color: vs.color,
        visible: r.width > 0 && r.height > 0 && getComputedStyle(w).display !== "none",
        cx: r.left + r.width / 2, cy: r.top + r.height / 2,
        sl: r.left, stop: r.top, sr: r.right, sb: r.bottom,
        hitScale: hit ? getComputedStyle(hit).transform : "" };
    });
    return {
      frame: fr ? { l: fr.left, t: fr.top, r: fr.right, b: fr.bottom, w: fr.width, h: fr.height, clip: f.style.clipPath || "" } : null,
      badges,
      panelBorderLeft: pns.borderLeftWidth + " " + pns.borderLeftStyle + " " + pns.borderLeftColor,
      panelRadiusLeft: pns.borderTopLeftRadius + "/" + pns.borderBottomLeftRadius,
      panelShadow: pns.boxShadow,
      panelStyleBg: pn.style.background || pns.backgroundColor,
      /* 画布选出的正文字色（--np-fg；占位面板没有 .note-md，读计算样式会落空） */
      panelFg: (pn.style.getPropertyValue("--np-fg") || pns.getPropertyValue("--np-fg")).trim(),
    };
  },
  /* （在卡片 iframe 里跑）元素的右上角（页面视口坐标）；不可见返回 null */
  frameTopRightOf: (arg) => {
    const el = document.querySelector(arg.sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return null;
    return { x: r.right, y: r.top };
  },
  /* （在卡片 iframe 里跑）某个选择器的视口矩形（角标 / 蓝框换算屏幕坐标用） */
  frameRectOf: (arg) => {
    const el = document.querySelector(arg.sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  },
  /* 弹窗开 / 关（在卡片 iframe 里跑） */
  frameToggleDialog: (arg) => {
    const d = document.getElementById(arg.dialog);
    if (!d) return "absent";
    d.hidden = arg.show ? false : true;
    return d.hidden ? "hidden" : "shown";
  },
  frameHiddenComp: (arg) => {
    /* （在卡片 iframe 里跑）这页清单条目里、元素带 id 且当前隐藏的组件（如 done-dialog）；
       keys 由父页面传进来（iframe 里没有清单全局）。角标在画布侧：有没有画由父页面查 */
    const doc = document;
    const keys = Array.isArray(arg.keys) ? arg.keys : [];
    for (const key of keys) {
      if (!key || key === "@page" || key.charAt(0) === "/") continue;
      const el = doc.getElementById(key) || (() => { try { return doc.querySelector('[data-note="' + key + '"]'); } catch (e) { return null; } })();
      if (el && el.id && (el.hidden === true || el.getClientRects().length === 0)) return { key };
    }
    return null;
  },
  /* 找某层「自己的地盘」上的点：命中点的最深有意义层就是该层（可能是该层自己，
     也可能是它下面没有更深层级的包裹段）+ 它的组件标识（keyOf 复刻；「双击父级」用；
     在卡片 iframe 里跑）。网格加密：外壳根被子层盖满时，留白往往很小 */
  frameOwnPointOf: (arg) => {
    const doc = document;
    const SKIP = { HTML: 1, HEAD: 1, BODY: 1, SCRIPT: 1, STYLE: 1, TEMPLATE: 1, TITLE: 1, META: 1, LINK: 1 };
    function keyOf(el) {
      if (!el || el === doc.body) return "@page";
      var v = el.getAttribute("data-note"); if (v) return v;
      if (el.id) return el.id;
      var segs = [];
      for (var n = el; n && n.nodeType === 1 && n !== doc.body; n = n.parentElement) {
        var par = n.parentElement, idx = 0, at = -1;
        for (var cc = par.firstElementChild; cc; cc = cc.nextElementSibling) { if (cc === n) at = idx; idx += 1; }
        if (at < 0) return null;
        segs.unshift(at);
      }
      return segs.length ? "/" + segs.join("/") : null;
    }
    function isMarked(el) { return el.hasAttribute("data-note") || el.tagName.indexOf("-") > 0; }
    function isPure(el) { var only = el.firstElementChild; if (!only || only.nextElementSibling) return false;
      var t = ""; for (var n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 3 && n.nodeValue) t += n.nodeValue;
      return !t.replace(/\s+/g, ""); }
    function isLayer(el) { if (!el || el.nodeType !== 1) return false; if (SKIP[el.tagName]) return false;
      if (getComputedStyle(el).display === "contents") return false; return isMarked(el) || !isPure(el); }
    const el = doc.querySelector(arg.sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const vw = doc.documentElement.clientWidth, vh = doc.documentElement.clientHeight;
    for (let ty = 0.05; ty <= 0.96; ty += 0.05) {
      for (let tx = 0.05; tx <= 0.96; tx += 0.05) {
        const px = Math.round(r.x + r.width * tx), py = Math.round(r.y + r.height * ty);
        if (px < 0 || py < 0 || px >= vw || py >= vh) continue;
        const hit = doc.elementFromPoint(px, py);
        if (!hit || hit.nodeType !== 1) continue;
        let last = null;
        for (let n = hit; n && n.nodeType === 1 && n !== doc.body; n = n.parentElement) {
          if (isLayer(n)) { last = n; break; }
        }
        if (last === el) return { x: px, y: py, key: keyOf(el) };
      }
    }
    return null;
  },
  /* 记录父页面收到的 canvas-* 消息：监听由 openCanvas 的 addInitScript 从一开始就装好
     （不漏早发的消息），这里只负责清零 */
  parentRecord: () => { window.__msgs = []; },
  parentMsgs: () => (window.__msgs || []),
  blankPoint: () => {
    const vr = document.getElementById("viewport").getBoundingClientRect();
    /* 全视口扫描，命中点周围 ±10px 一圈必须仍是空白画布（触摸有接触半径，贴着控件
       起手会误触——比如小屏上贴着目录按钮的轻点会把抽屉点开）；「页+面板」贴满视口
       的取景下边角带也有空白点 */
    for (let y = vr.top + 30; y < vr.bottom - 30; y += 18) {
      for (let x = vr.left + 8; x < vr.right - 8; x += 14) {
        let ok = true;
        for (const [dx, dy] of [[0, 0], [10, 0], [-10, 0], [0, 10], [0, -10]]) {
          const el = document.elementFromPoint(x + dx, y + dy);
          if (!el || (el.id !== "viewport" && el.id !== "world")) { ok = false; break; }
        }
        if (ok) return { x: Math.round(x), y: Math.round(y) };
      }
    }
    return null;
  },
  /* 复刻引擎的 removeFrame：把一张已加载的卡打回占位（行为 5 的「还没加载」前提） */
  unloadCard: (id) => {
    const el = document.getElementById(id);
    if (!el || el._lazy !== "ready") return "not-ready";
    if (el._frame) { el._frame.remove(); el._frame = null; }
    const pg = el.querySelector(".design-page");
    if (pg && !pg.querySelector(".page-ph")) {
      const ph = document.createElement("div");
      ph.className = "page-ph";
      ph.innerHTML = '<span class="page-ph-name"></span>';
      ph.querySelector(".page-ph-name").textContent = el._pageLabel || "";
      pg.appendChild(ph);
    }
    el._lazy = "ph";
    return "ok";
  },
  renderMarkdown: (md) => {
    try { return { html: String(window.笔记渲染(md)), threw: false }; }
    catch (err) { return { html: "", threw: true, err: String(err) }; }
  },
  /* 找一个渲染中、无清单条目的 [data-note] 组件（空层占位用；在卡片 iframe 里跑，
     keys 由父页面从清单里取好传进来——iframe 里没有清单全局） */
  frameNotelessPoint: (arg) => {
    const doc = document;
    const keys = Array.isArray(arg.keys) ? arg.keys : [];
    const cand = Array.from(doc.querySelectorAll("[data-note]")).find((el) => {
      const k = el.getAttribute("data-note");
      const r = el.getBoundingClientRect();
      return k !== "@page" && keys.indexOf(k) < 0 &&
        r.width > 60 && r.height > 24 && r.top > 0 && r.left > 0 && r.bottom < 900 && r.right < 1440;
    });
    if (!cand) return null;
    const r = cand.getBoundingClientRect();
    return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + Math.min(r.height / 2, 16)) };
  },
  /* 找一个渲染中的纯包裹层 + 最近有意义祖先的 key（层级链断言用；在卡片 iframe 里跑） */
  frameWrapperProbe: (arg) => {
    const doc = document;
    const SKIP = { HTML: 1, HEAD: 1, BODY: 1, SCRIPT: 1, STYLE: 1, TEMPLATE: 1, TITLE: 1, META: 1, LINK: 1 };
    function tidy(s, cap) { s = String(s == null ? "" : s).replace(/\s+/g, " ").trim(); return !s ? "" : s.length > cap ? s.slice(0, cap - 1) + "…" : s; }
    function directText(el) { var out = ""; for (var n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 3 && n.nodeValue) out += n.nodeValue; return tidy(out, 24); }
    function isMarked(el) { return el.hasAttribute("data-note") || el.tagName.indexOf("-") > 0; }
    function isFloat(el) { if (el.tagName === "DIALOG") return true; if (el.getAttribute("role") === "dialog" || el.getAttribute("aria-modal") === "true") return true; var cls = typeof el.className === "string" ? el.className : ""; return /modal|dialog|mask|overlay|popup|dropdown|drawer|toast|popover/i.test(cls); }
    function isPure(el) { var only = el.firstElementChild; if (!only || only.nextElementSibling) return false; return !directText(el); }
    function isLayer(el) { if (!el || el.nodeType !== 1) return false; if (SKIP[el.tagName]) return false; if (getComputedStyle(el).display === "contents") return false; return isMarked(el) || isFloat(el) || !isPure(el); }
    function keyOf(el) {
      if (!el || el === doc.body) return "@page";
      var v = el.getAttribute("data-note"); if (v) return v;
      if (el.id) return el.id;
      var segs = [];
      for (var n = el; n && n.nodeType === 1 && n !== doc.body; n = n.parentElement) {
        var par = n.parentElement, idx = 0, at = -1;
        for (var cc = par.firstElementChild; cc; cc = cc.nextElementSibling) {
          if (cc.closest && cc.closest("[data-note-overlay]")) continue;
          if (cc === n) at = idx;
          idx += 1;
        }
        if (at < 0) return null;
        segs.unshift(at);
      }
      return segs.length ? "/" + segs.join("/") : null;
    }
    const all = doc.querySelectorAll("body *");
    for (const el of all) {
      if (isLayer(el) || el === doc.body) continue;
      if (!isPure(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 60 || r.height < 18 || r.top < 0 || r.left < 0 || r.bottom > 900 || r.right > 1440) continue;
      let a = el.parentElement;
      while (a && a !== doc.body && !isLayer(a)) a = a.parentElement;
      if (!a || a === doc.body) continue;
      /* 找包裹层矩形里一个「空白」点：elementFromPoint 命中的是包裹层自己（不是它的
         子元素——子元素是有意义的层，点上去进的是子层，验的不是这条规则） */
      for (let ty = 0.3; ty <= 0.7; ty += 0.2) {
        for (let tx = 0.15; tx <= 0.85; tx += 0.2) {
          const px = Math.round(r.x + r.width * tx), py = Math.round(r.y + r.height * ty);
          const hit = doc.elementFromPoint(px, py);
          if (hit === el) return { wrapperKey: keyOf(el), ancestorKey: keyOf(a), x: px, y: py };
        }
      }
    }
    return null;
  },
};

async function waitFor(page, fn, capMs, intervalMs) {
  const t0 = Date.now();
  for (;;) {
    let ok = false;
    try { ok = await fn(page); } catch (err) { ok = false; }
    if (ok) return true;
    if (Date.now() - t0 > (capMs || 8000)) return false;
    await sleep(intervalMs || 140);
  }
}
async function readZoom(page) { return page.evaluate(() => window.画布引擎.view.zoom); }
async function selKey(page) { return page.evaluate(JS.selKey); }
async function frameOf(page, id) {
  const handle = await page.evaluateHandle((cid) => {
    const c = document.getElementById(cid);
    return c ? c.querySelector("iframe") : null;
  }, id);
  const el = handle.asElement();
  if (!el) return null;
  return el.contentFrame();
}
/* 在卡片 iframe 的 Frame 里求值（file:// 下 iframe 跨源，必须走 CDP，不能用 contentDocument） */
async function frameEval(page, id, fn, arg) {
  const f = await frameOf(page, id);
  if (!f) return null;
  try {
    return await f.evaluate(fn, arg === undefined ? null : arg);
  } catch (err) {
    /* 装饰组制造 iframe 卸载 / 重载窗口期的「执行环境已销毁」按找不到处理；其他异常
       原样抛出——页面函数抛错要记成失败，不能吞成 null 让调用方走「找不到」的跳过 */
    const msg = String((err && err.message) || err);
    if (/Execution context was destroyed|Target closed|Cannot find context/i.test(msg)) return null;
    throw err;
  }
}
/* 某张卡上指定角标（缺省第一枚可见的）的屏幕中心坐标（画布侧装饰层直接可读，
   不再需要「Frame 里取文档坐标再换算」那一步） */
async function badgeScreenPt(page, id, key) {
  return page.evaluate((arg) => {
    const arr = (window.画布笔记 ? window.画布笔记.badges() : []).filter((x) => x.card === arg.id && x.visible && (!arg.key || x.key === arg.key));
    return arr.length ? { x: Math.round(arr[0].cx), y: Math.round(arr[0].cy), key: arr[0].key } : null;
  }, { id, key: key || null });
}
async function pointOn(page, id, fx, fy) {
  return page.evaluate(JS.screenOfFramePoint, { id, x: fx, y: fy });
}
/* 页面内坐标换算屏幕坐标，x 按这一页的宽度收紧：窄页（如 390 宽的手机页）上
   写死的 720 会落到卡外，取 min(720, 页宽 − 60) */
async function pagePoint(page, id, fx, fy) {
  const w = await frameEval(page, id, () => Math.max(document.documentElement.clientWidth, document.body ? document.body.clientWidth : 0));
  const x = w && w > 160 ? Math.min(fx, w - 60) : fx;
  return pointOn(page, id, x, fy);
}

/* ===== 输入工具 ===== */
const KEY_DEFS = { Control: ["Control", "ControlLeft", 17, 2], Alt: ["Alt", "AltLeft", 18, 1], Shift: ["Shift", "ShiftLeft", 16, 8], Meta: ["Meta", "MetaLeft", 91, 4] };
const heldKeys = new Set();
let mouseHeld = false, touchHeld = 0;
async function keyCmd(cdp, name, down) {
  const [key, code, vk, bit] = KEY_DEFS[name];
  if (down) heldKeys.add(name); else heldKeys.delete(name);
  await cdp.send("Input.dispatchKeyEvent", { type: down ? "rawKeyDown" : "keyUp", key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers: down ? bit : 0 });
}
async function wheelAt(cdp, x, y, dy, mods) {
  await cdp.send("Input.dispatchMouseEvent", { type: "mouseWheel", x: Math.round(x), y: Math.round(y), deltaX: 0, deltaY: dy, modifiers: mods || 0 });
}
async function resetInput(page, cdp) {
  if (touchHeld > 0) { await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }).catch(() => {}); touchHeld = 0; }
  if (mouseHeld) { await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: 0, y: 0, button: "left", clickCount: 1, modifiers: 0 }).catch(() => {}); mouseHeld = false; }
  for (const name of Array.from(heldKeys)) await keyCmd(cdp, name, false).catch(() => {});
  const bp = await page.evaluate(JS.blankPoint).catch(() => null);
  if (bp) await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: bp.x, y: bp.y, button: "none", buttons: 0, modifiers: 0 }).catch(() => {});
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))).catch(() => {});
}
const finger = (id, x, y) => ({ x: Math.round(x), y: Math.round(y), id });
async function touchTap(cdp, x, y, holdMs) {
  touchHeld = 1;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [finger(1, x, y)] });
  await sleep(holdMs || 55);
  touchHeld = 0;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}
async function dblTap(page, cdp, x, y) {
  await touchTap(cdp, x, y);
  await sleep(130);
  await touchTap(cdp, x, y);
  await sleep(900);
}
async function fingerDrag(cdp, x0, y0, dx, dy, steps) {
  touchHeld = 1;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [finger(1, x0, y0)] });
  for (let i = 1; i <= steps; i += 1) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [finger(1, x0 + (dx * i) / steps, y0 + (dy * i) / steps)] });
    await sleep(16);
  }
  touchHeld = 0;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await sleep(400);
}
async function pinch(cdp, cx, cy, k, steps) {
  touchHeld = 2;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [finger(1, cx - 24, cy)] });
  await sleep(30);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [finger(1, cx - 24, cy), finger(2, cx + 24, cy)] });
  await sleep(30);
  for (let i = 1; i <= steps; i += 1) {
    const kk = 1 + ((k - 1) * i) / steps;
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [finger(1, cx - 24 * kk, cy), finger(2, cx + 24 * kk, cy)] });
    await sleep(16);
  }
  touchHeld = 0;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await sleep(450);
}
/* 页面里两次干净的按下-松开（页面桥判定）；对占位卡是原生 dblclick（卡元素监听） */
async function dblclickAt(page, x, y) {
  await page.mouse.move(x, y, { steps: 4 });
  await sleep(90);
  await page.mouse.down(); await sleep(45); await page.mouse.up();
  await sleep(115);
  await page.mouse.down(); await sleep(45); await page.mouse.up();
  await sleep(800);
}
/* 焦点挪回画布页面（Esc 走画布侧转发那条路） */
async function focusParent(page) {
  await page.evaluate(() => {
    const v = document.getElementById("viewport");
    if (!v.hasAttribute("tabindex")) v.setAttribute("tabindex", "-1");
    v.focus({ preventScroll: true });
  });
  await sleep(60);
}

/* ===== 进程管理 ===== */
const children = [];
const tempDirs = [];
function trackChild(proc, label) {
  children.push({ proc, label, exited: false });
  proc.on("exit", () => { const c = children.find((x) => x.proc === proc); if (c) c.exited = true; });
  return proc;
}
async function killTree(proc, label) {
  const pid = proc.pid;
  if (process.platform === "win32") {
    await new Promise((resolve) => execFile("taskkill", ["/PID", String(pid), "/T", "/F"], { timeout: 10000 }, () => resolve()));
  } else {
    try { process.kill(-pid, "SIGKILL"); } catch (err) { try { proc.kill("SIGKILL"); } catch (err2) {} }
  }
  const t0 = Date.now();
  while (proc.exitCode === null && Date.now() - t0 < 8000) await sleep(100);
  return proc.exitCode !== null;
}
async function pidGone(pid) {
  if (process.platform !== "win32") return true;
  const out = await new Promise((resolve) => execFile("tasklist", ["/FI", "PID eq " + pid, "/FO", "CSV"], { timeout: 10000 }, (err, stdout) => resolve(err ? "" : stdout)));
  return String(out).indexOf('"' + pid + '"') === -1;
}

/* ===== HTTP 小客户端（行为 7）===== */
function httpReq(port, method, reqPath) {
  return new Promise((resolve) => {
    const req = http.request({ host: "127.0.0.1", port, method, path: reqPath, timeout: 5000 }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString("utf8") }));
    });
    req.on("error", (err) => resolve({ error: err.code || String(err) }));
    req.on("timeout", () => { req.destroy(); resolve({ error: "timeout" }); });
    req.end();
  });
}
function portFromStdout(text) {
  const m = /127\.0\.0\.1:(\d+)\/index\.html/.exec(text || "");
  return m ? Number(m[1]) : null;
}

/* ================================================================
   打开画布：http 每次起一个自己的静态服务（随机端口，避开 Chromium 禁用清单），
   用完由调用方关；--file 走 file://
   ================================================================ */
function watchErrors(page, errors) {
  page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text().slice(0, 180)); });
  page.on("pageerror", (e) => errors.push("pageerror: " + String(e).slice(0, 180)));
}
/* 消息记录器：addInitScript 在所有 frame 的脚本之前装上，页面 / iframe 一加载就开记，
   不漏「画布早于测试装监听就发出去」的消息。另存一份不清零的 canvas-notes-resolved
   （按 page 查最新一条，window.__resolvedByPage）——__msgs 会被测试清零，失联判断用它 */
const MSG_RECORDER = "(function () { window.addEventListener('message', function (e) { var d = e.data; if (d && typeof d.type === 'string' && d.type.indexOf('canvas-') === 0) { try { (window.__msgs = window.__msgs || []).push(JSON.parse(JSON.stringify(d))); if (d.type === 'canvas-notes-resolved') { var pg = typeof d.page === 'string' ? d.page : ''; window.__resolvedByPage = window.__resolvedByPage || {}; window.__resolvedByPage[pg] = { found: Array.isArray(d.found) ? d.found : [], missing: Array.isArray(d.missing) ? d.missing : [] }; } } catch (err) {} } }); })();";
async function openCanvas(browser, root, opts, ctxOpts, errors) {
  const isFile = !!opts.isFile;
  let server = null, context = null, page = null;
  try {
    if (isFile) {
      context = await browser.newContext(ctxOpts);
      await context.addInitScript(MSG_RECORDER).catch(() => {});
      page = await context.newPage();
      watchErrors(page, errors);
      await page.goto("file:///" + root.replace(/\\/g, "/") + "/index.html", { waitUntil: "domcontentloaded" });
    } else {
      for (let attempt = 0; attempt < 4; attempt += 1) {
        server = createStaticServer(root);
        const port = await listenSafePort(server);
        context = await browser.newContext(ctxOpts);
        await context.addInitScript(MSG_RECORDER).catch(() => {});
        page = await context.newPage();
        watchErrors(page, errors);
        try {
          await page.goto("http://127.0.0.1:" + port + "/index.html", { waitUntil: "domcontentloaded" });
          break;
        } catch (err) {
          page.removeAllListeners("console").removeAllListeners("pageerror");
          await context.close().catch(() => {});
          context = null; page = null;
          server.close(); server = null;
          if (String(err).indexOf("ERR_UNSAFE_PORT") < 0 || attempt === 3) throw err;
        }
      }
    }
    const cdp = await context.newCDPSession(page);
    await sleep(350);
    return { ctx: context, page, cdp, server, isFile };
  } catch (err) {
    errors.push("打开画布失败：" + String(err).slice(0, 160));
    if (context) await context.close().catch(() => {});
    if (server) server.close();
    return null;
  }
}
async function closeFrame(fr) {
  if (!fr) return;
  await fr.ctx.close().catch(() => {});
  if (fr.server) fr.server.close();
}

/* ================================================================
   主场景（http / file，鼠标）
   ================================================================ */
async function mainScenario(browser, root, opts, ctxOpts, errors, repoRoot) {
  const fr = await openCanvas(browser, root, opts, ctxOpts, errors);
  if (!fr) { check("启动：画布能打开", false); return; }
  const page = fr.page;
  const cdp = fr.cdp;

  /* —— 启动 —— */
  check("启动：引擎 / 笔记区 / 渲染器就绪", await waitFor(page, (p) => p.evaluate(JS.boot), 10000));
  const hasManifest = await page.evaluate(JS.manifest);
  if (!hasManifest) skip("启动：笔记清单已加载", "项目没有笔记清单或清单为空");
  else check("启动：笔记清单已加载", true);
  check("启动：面板初始隐藏、无选中、无面板矩形", await page.evaluate(() =>
    document.getElementById("notePanel").hidden && !window.画布笔记.state() && !window.画布笔记.panel()));
  check("启动：面板不带 canvas-el class（导出 / 取景按 .canvas-el 找卡）", await page.evaluate(() =>
    document.getElementById("notePanel").className === "note-panel"));
  await page.evaluate(JS.parentRecord);

  const card = await page.evaluate(JS.firstPageCard);
  if (!card) { check("启动：画布里至少有一张原型卡", false, "没有找到原型卡"); await closeFrame(fr); return; }
  check("启动：画布里至少有一张原型卡", true, card.file);

  const pageName = path.basename(card.file).replace(/\.html$/i, "");
  const keys = hasManifest ? await page.evaluate(JS.manifestKeys, pageName) : null;

  /* —— 行为 1：双击已加载卡 —— */
  await page.evaluate(JS.centerCard, { id: card.id, z: 0.5 });
  check("懒加载：0.5 缩放下卡片加载完成", await waitFor(page, (p) => p.evaluate(JS.cardReady, card.id), 15000));
  await waitFor(page, (p) => p.evaluate(JS.bridgeUp, card.id), 15000);
  await sleep(500);
  check("启动：卡片 iframe 能取到 Frame", !!(await frameOf(page, card.id)));
  let pt = await pagePoint(page, card.id, 720, 60);
  if (!pt) { check("行为1：双击点换算屏幕坐标", false, "iframe 不存在"); await closeFrame(fr); return; }
  await dblclickAt(page, pt.x, pt.y);
  const pv1 = await page.evaluate(JS.panelView);
  const zoom1 = await readZoom(page);
  const fit1 = await page.evaluate(JS.expectedFit, { id: card.id, aside: 400 });
  check("行为1：双击后选中整页（@page）", (await selKey(page)) === "@page");
  check("行为1：笔记区打开", pv1 && !pv1.hidden);
  check("行为1：缩放 = 「原型页 + 笔记区」取景公式（aside = 400，紧贴无间距）", near(zoom1, Math.min(fit1, 8), 0.002), "实际 " + zoom1.toFixed(4) + " 期望 " + fit1.toFixed(4));
  const geom = await page.evaluate(JS.cardGeom, card.id);
  const iframeRect = await page.evaluate((id) => { const r = document.getElementById(id).querySelector("iframe").getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; }, card.id);
  const vr = await page.evaluate(() => { const r = document.getElementById("viewport").getBoundingClientRect(); return { w: r.width, h: r.height }; });
  check("行为1：原型页和笔记区都完整在视口里", !!(pv1 && !pv1.hidden && pv1.inView),
    pv1 && !pv1.hidden ? JSON.stringify(pv1.screen) + " 视口 " + vr.w + "x" + vr.h : "面板没开");
  const decor1 = await page.evaluate(JS.decorState);
  check("行为1：蓝框选中整页（画布渲染，整圈都在页面矩形外侧）", !!(decor1 && decor1.frame) &&
    decor1.frame.l < iframeRect.l - 1 && decor1.frame.t < iframeRect.t - 1 &&
    decor1.frame.r > iframeRect.r + 1 && decor1.frame.b > iframeRect.b + 1,
    decor1 && decor1.frame ? "框=[" + [decor1.frame.l, decor1.frame.t, decor1.frame.r, decor1.frame.b].map((v) => v.toFixed(1)).join(",") +
      "] 页面=[" + [iframeRect.l, iframeRect.t, iframeRect.r, iframeRect.b].map((v) => v.toFixed(1)).join(",") + "]" : "没有蓝框");
  check("行为1：消息顺序 select(@page) 在 canvas-dblclick 之前、只发一次 dblclick", await page.evaluate(() => {
    const ms = window.__msgs || [];
    const iSel = ms.findIndex((m) => m.type === "canvas-notes-select" && m.key === "@page");
    const iDbl = ms.findIndex((m) => m.type === "canvas-dblclick");
    const dbls = ms.filter((m) => m.type === "canvas-dblclick").length;
    return iSel >= 0 && iDbl > iSel && dbls === 1;
  }));
  if (pv1 && !pv1.hidden) {
    check("行为1：面板紧贴原型（left = 卡 left + 卡宽）、分隔线 2px 深灰、靠原型一侧无圆角",
      near(pv1.style.left, geom.left + geom.w, 1) && near(pv1.style.top, geom.top, 1) &&
      near(pv1.style.w, 400, 0.5) && near(pv1.style.h, geom.h - 40, 1) &&
      decor1.panelBorderLeft === "2px solid rgb(75, 75, 75)" && decor1.panelRadiusLeft === "0px/0px",
      "left " + pv1.style.left + "/" + (geom.left + geom.w) + " top " + pv1.style.top + "/" + geom.top +
      " w " + pv1.style.w + " h " + pv1.style.h + "/" + (geom.h - 40) +
      " 线=" + decor1.panelBorderLeft + " 左圆角=" + decor1.panelRadiusLeft + " 阴影=" + decor1.panelShadow.slice(0, 40));
    /* ① 配色：浅色页 → 浅底深字（深色页 / 渐变图在特制副本的整页暗条夹具里量），
       前景背景对比度 ≥ 4.5 */
    const bgC = parseRgbColor(decor1.panelStyleBg), fgC = parseRgbColor(decor1.panelFg);
    const lb = bgC ? relLumOf(bgC) : -1, lf = fgC ? relLumOf(fgC) : -1;
    const ratio = bgC && fgC ? contrastRatioOf(bgC, fgC) : 0;
    check("行为1：① 配色跟页面右缘（底色亮 → 深字、底色暗 → 浅字）且对比度 ≥ 4.5",
      !!bgC && !!fgC && ratio >= 4.5 && (lb > 0.42 ? lf < 0.42 : lf > 0.42),
      "bg=" + decor1.panelStyleBg + " fg=" + decor1.panelFg + " 对比=" + ratio.toFixed(1));
  }
  check("行为1：面板跟着画布平移（pan +40 → 面板屏幕左沿 +40）", await (async () => {
    const a = await page.evaluate(JS.panelView);
    await page.evaluate(() => { window.画布引擎.view.panX += 40; window.画布引擎.updateTransform(); });
    await sleep(120);
    const b = await page.evaluate(JS.panelView);
    await page.evaluate(() => { window.画布引擎.view.panX -= 40; window.画布引擎.updateTransform(); });
    await sleep(120);
    return a && b && !b.hidden && near(b.screen.l, a.screen.l + 40, 2);
  })());
  check("行为1：面板跟着画布缩放（zoom ×1.1 → 面板屏幕宽 ×1.1）", await (async () => {
    const a = await page.evaluate(JS.panelView);
    await page.evaluate(() => { window.画布引擎.view.zoom *= 1.1; window.画布引擎.updateTransform(); });
    await sleep(120);
    const b = await page.evaluate(JS.panelView);
    await page.evaluate(() => { window.画布引擎.view.zoom /= 1.1; window.画布引擎.updateTransform(); });
    await sleep(120);
    return a && b && !b.hidden && near(b.screen.w, a.screen.w * 1.1, Math.max(2, a.screen.w * 0.02));
  })());

  /* —— 行为 1：选中整页后双击卡下方的编号条（40px 那一条）：卡的原生双击处理器
     在笔记区开着且正是这张卡时带 aside（按「卡 + 右侧笔记区」整体取景），
     双击后卡和面板仍然都完整在视口里 —— */
  /* 原生双击带 aside 的改动已落盘：不再按源码特征串把门，这组直接硬跑 */
  {
    const strip = await page.evaluate((id) => {
      const c = document.getElementById(id);
      const r = c.getBoundingClientRect();
      return { x: Math.round(r.left + r.width / 2), y: Math.round(r.bottom - 20) };
    }, card.id);
    await page.mouse.dblclick(strip.x, strip.y);
    await sleep(900);
    const fitStrip = await page.evaluate(JS.expectedFit, { id: card.id, aside: 400 });
    const pvStrip = await page.evaluate(JS.panelView);
    check("行为1：双击编号条按「卡+面板」取景，卡和面板都在视口里",
      near(await readZoom(page), Math.min(fitStrip, 8), 0.002) && pvStrip && !pvStrip.hidden && pvStrip.inView &&
        (await selKey(page)) === "@page",
      "zoom=" + (await readZoom(page)).toFixed(4) + " 期望=" + fitStrip.toFixed(4) +
      (pvStrip && !pvStrip.hidden ? " 面板=" + JSON.stringify(pvStrip.screen) : " 面板没开"));
  }

  /* —— 行为 1：再双击进层，不放大、不发 canvas-dblclick —— */
  await page.evaluate(() => { window.__msgs = []; });
  const zoomAfterFirst = await readZoom(page);
  pt = await pagePoint(page, card.id, 720, 60);
  await dblclickAt(page, pt.x, pt.y);
  const key2 = await selKey(page);
  const zoom2 = await readZoom(page);
  check("行为1：再双击进到鼠标下的下一层（不再停留在整页）", !!key2 && key2 !== "@page", "key=" + key2);
  check("行为1：进层双击不再放大", near(zoom2, zoomAfterFirst, 0.002), zoom2.toFixed(4) + " vs " + zoomAfterFirst.toFixed(4));
  check("行为1：进层不再发 canvas-dblclick", await page.evaluate(() =>
    !(window.__msgs || []).some((m) => m.type === "canvas-dblclick")));

  /* —— 行为 2：连点进入带笔记的组件、只显示这一层自己的笔记 —— */
  const btnPt = hasManifest && keys && keys.indexOf("btn-new") >= 0
    ? await (async () => {
      const fp = await frameEval(page, card.id, JS.framePointOf, { sel: '[data-note="btn-new"]' });
      if (!fp) return null;
      return pointOn(page, card.id, fp.x, fp.y);
    })() : null;
  if (!btnPt) {
    if (!hasManifest) skip("行为2：连点进入带笔记的组件", "项目清单里没有 btn-new 或组件不可见");
    else check("行为2：连点进入带笔记的组件", false, "清单在但 btn-new 找不到或不可见");
  }
  else {
    for (let i = 0; i < 6 && (await selKey(page)) !== "btn-new"; i += 1) {
      const p2 = await frameEval(page, card.id, JS.framePointOf, { sel: '[data-note="btn-new"]' });
      if (!p2) break;
      const sp = await pointOn(page, card.id, p2.x, p2.y);
      await dblclickAt(page, sp.x, sp.y);
    }
    const deepKey = await selKey(page);
    check("行为2：连续双击能进到带笔记的组件（btn-new）", deepKey === "btn-new", "key=" + deepKey);
    const pvBtn = await page.evaluate(JS.panelView);
    const en = await page.evaluate(JS.manifestEntry, { page: pageName, key: "btn-new" });
    if (en) {
      const uniq = String(en.正文).split("\n").map((l) => l.trim().replace(/^[-+*]\s+/, "").replace(/^\d{1,9}[.)]\s+/, ""))
        .filter((l) => l.length > 12)[0] || String(en.正文).slice(0, 20);
      check("行为2：面板显示该层自己的笔记正文", pvBtn.bodyText.indexOf(uniq.slice(0, 12)) >= 0, uniq.slice(0, 16) + "…");
    }
    /* Esc 逐层退到 shell（层数因页面而异，退到 shell 为止；Esc 走画布侧转发） */
    await focusParent(page);
    let shellKey = await selKey(page);
    for (let i = 0; i < 9 && shellKey !== "shell" && shellKey !== null; i += 1) {
      await page.keyboard.press("Escape");
      await sleep(430);
      shellKey = await selKey(page);
    }
    const shellBody = await page.evaluate(JS.panelView);
    const shellEn = await page.evaluate(JS.manifestEntry, { page: pageName, key: "shell" });
    const btnEn = await page.evaluate(JS.manifestEntry, { page: pageName, key: "btn-new" });
    if (shellEn && btnEn) {
      /* shell 和 btn 两篇笔记都在清单里时，退到 shell 是硬性要求，退不到就是失败 */
      const strip = (l) => l.trim().replace(/^[-+*]\s+/, "").replace(/^\d{1,9}[.)]\s+/, "");
      const shellUniq = String(shellEn.正文).split("\n").map(strip).filter((l) => l.length > 12)[0] || "";
      const btnUniq = String(btnEn.正文).split("\n").map(strip).filter((l) => l.length > 12)[0] || "";
      check("行为2：Esc 逐层退到外壳层", shellKey === "shell", "最终 key=" + shellKey);
      check("行为2：选中外壳层时显示外壳的笔记（不含按钮的下级笔记）",
        shellKey === "shell" && shellBody.bodyText.indexOf(shellUniq.slice(0, 12)) >= 0 && shellBody.bodyText.indexOf(btnUniq.slice(0, 12)) < 0,
        "key=" + shellKey);
      /* 继续退到整页层 */
      for (let i = 0; i < 9; i += 1) {
        const k = await selKey(page);
        if (k === "@page" || k === null) break;
        await page.keyboard.press("Escape");
        await sleep(430);
      }
      const pvPage = await page.evaluate(JS.panelView);
      const pageEn = await page.evaluate(JS.manifestEntry, { page: pageName, key: "@page" });
      if (pageEn) {
        const pageUniq = String(pageEn.正文).split("\n").map((l) => l.trim().replace(/^[-+*]\s+/, "").replace(/^\d{1,9}[.)]\s+/, ""))
          .filter((l) => l.length > 12)[0] || "";
        check("行为2：整页层显示整页的笔记、不出现下级笔记",
          (await selKey(page)) === "@page" && pvPage.bodyText.indexOf(pageUniq.slice(0, 12)) >= 0 && pvPage.bodyText.indexOf(btnUniq.slice(0, 12)) < 0,
          "key=" + (await selKey(page)));
      } else skip("行为2：整页层显示整页的笔记", "这个页面没有 @page 笔记");
    } else skip("行为2：逐层只显示自己的笔记", "清单里没有 shell / btn-new 成对的对照");
  }

  /* —— 行为 8（方案 10-⑥）：双击父级自己的地盘 → 退回父级 ——
     选中按钮后，双击按钮自己不变；双击页头（.page-head）自己的空白处（命中点的最深
     有意义层就是页头）→ 退到页头层；双击外壳内容区（.demo-shell__body 留白，最深层
     是外壳的内层根）→ 退到外壳内层根。以前这两种「鼠标在父级地盘上」的双击都没有
     任何响应（方案 10-⑥） */
  const headOwn = await frameEval(page, card.id, JS.frameOwnPointOf, { sel: ".page-head" });
  const bodyOwn = await frameEval(page, card.id, JS.frameOwnPointOf, { sel: ".demo-shell__body" });
  const btnNewPt = await frameEval(page, card.id, JS.framePointOf, { sel: '[data-note="btn-new"]' });
  if (!headOwn || !btnNewPt) {
    if (!hasManifest) skip("行为8：双击父级退回父级（页头部分）", "页头没有自己的空白点，或按钮不在（headOwn=" + !!headOwn + " btnNewPt=" + !!btnNewPt + "）");
    else check("行为8：双击父级退回父级（页头部分）", false, "清单在但页头 / 按钮找不到（headOwn=" + !!headOwn + " btnNewPt=" + !!btnNewPt + "）");
  } else {
    await page.evaluate(JS.centerCard, { id: card.id, z: 0.5 });
    await sleep(250);
    /* 选中按钮：点空白清掉 → 双击整页（这次会按「页 + 面板」重新取景）→ 再一层一层
       双击进到按钮（有选中时双击是「进到下一层」，不会直接跳到最深层） */
    const bp8 = await page.evaluate(JS.blankPoint);
    if (bp8) { await page.mouse.click(bp8.x, bp8.y); await sleep(350); }
    let sp = await pointOn(page, card.id, btnNewPt.x, btnNewPt.y);
    await dblclickAt(page, sp.x, sp.y);
    await sleep(650);   /* 等整页取景动画停 */
    for (let i = 0; i < 10 && (await selKey(page)) !== "btn-new"; i += 1) {
      const spD = await pointOn(page, card.id, btnNewPt.x, btnNewPt.y);
      await dblclickAt(page, spD.x, spD.y);
      await sleep(220);
    }
    check("行为8：先选中按钮（btn-new）", (await selKey(page)) === "btn-new", "key=" + (await selKey(page)));
    /* 双击按钮自己：不动 */
    sp = await pointOn(page, card.id, btnNewPt.x, btnNewPt.y);
    await dblclickAt(page, sp.x, sp.y);
    await sleep(300);
    check("行为8：双击按钮自己 → 选中不变", (await selKey(page)) === "btn-new", "key=" + (await selKey(page)));
    /* 双击页头自己的地盘 → 退到页头层（以前这里没有任何响应） */
    sp = await pointOn(page, card.id, headOwn.x, headOwn.y);
    await dblclickAt(page, sp.x, sp.y);
    await sleep(400);
    check("行为8：双击页头自己的地盘 → 退到页头层", (await selKey(page)) === headOwn.key,
      "key=" + (await selKey(page)) + " 期望 " + headOwn.key);
    await page.evaluate(JS.centerCard, { id: card.id, z: 0.5 });
    await sleep(250);
  }
  /* 外壳内容区部分独立跑（demo-shell 根被子层盖满时，「外壳自身的空白点」可能不存在） */
  if (bodyOwn) {
    await page.evaluate(JS.centerCard, { id: card.id, z: 0.5 });
    await sleep(250);
    /* 重新选中按钮（有选中时双击是「进到下一层」，一层层来） */
    let spB = await pointOn(page, card.id, btnNewPt.x, btnNewPt.y);
    await dblclickAt(page, spB.x, spB.y);
    await sleep(220);
    for (let i = 0; i < 10 && (await selKey(page)) !== "btn-new"; i += 1) {
      const spE = await pointOn(page, card.id, btnNewPt.x, btnNewPt.y);
      await dblclickAt(page, spE.x, spE.y);
      await sleep(220);
    }
    if ((await selKey(page)) !== "btn-new") check("行为8：双击外壳内容区退到内层根（先选中按钮）", false, "没能选中按钮 key=" + (await selKey(page)));
    else {
      const spB2 = await pointOn(page, card.id, bodyOwn.x, bodyOwn.y);
      await dblclickAt(page, spB2.x, spB2.y);
      await sleep(400);
      check("行为8：双击外壳内容区（.demo-shell__body 留白）→ 退到外壳内层根", (await selKey(page)) === bodyOwn.key,
        "key=" + (await selKey(page)) + " 期望 " + bodyOwn.key);
    }
    await page.evaluate(JS.centerCard, { id: card.id, z: 0.5 });
    await sleep(250);
  }

  /* —— 行为 2：空层占位 —— */
  const emptyPt = await frameEval(page, card.id, JS.frameNotelessPoint, { keys });
  if (!emptyPt) {
    if (!hasManifest) skip("行为2：空层占位", "页面里没有可用的无笔记组件");
    else check("行为2：空层占位", false, "清单在但找不到无笔记组件的点");
  }
  else {
    const bp = await page.evaluate(JS.blankPoint);
    if (bp) { await page.mouse.click(bp.x, bp.y); await sleep(350); }
    let last = null;
    for (let i = 0; i < 8; i += 1) {
      const sp = await pointOn(page, card.id, emptyPt.x, emptyPt.y);   /* 每次重算（双击会触发取景动画挪视图） */
      await dblclickAt(page, sp.x, sp.y);
      const k = await selKey(page);
      if (k === last) break;
      last = k;
    }
    const pv = await page.evaluate(JS.panelView);
    if (pv && !pv.hidden) {
      check("行为2：空层显示「这一层还没有笔记」占位和写法提示", pv.body.indexOf("note-panel-empty") >= 0 &&
        pv.bodyText.indexOf("这一层还没有笔记") >= 0 && pv.bodyText.indexOf("新建 Markdown 文件") >= 0,
        "最终层 key=" + last);
    } else check("行为2：空层显示「这一层还没有笔记」占位和写法提示", false, "面板没开");
  }

  /* —— 行为 2：file 提示只在 file:// 下出现 —— */
  if (fr.isFile) {
    const pvF = await page.evaluate(JS.panelView);
    if (pvF && !pvF.hidden) {
      check("行为2：file:// 下面板底部有「请从启动器打开」提示", pvF.foot.indexOf("启动器") >= 0, pvF.foot.slice(0, 60));
    } else check("行为2：file:// 提示（前面步骤未选中，面板应开着）", false, "面板没开");
  } else {
    check("行为2：http 下面板底部没有「请从启动器打开」提示", await page.evaluate(() =>
      document.getElementById("notePanel").querySelector(".note-panel-file") === null));
  }

  /* —— 行为 3：隐藏规则 —— */
  await focusParent(page);
  const bp1 = await page.evaluate(JS.blankPoint);
  await page.mouse.click(bp1.x, bp1.y);
  await sleep(350);
  check("行为3：点空白取消选中并隐藏面板", (await selKey(page)) === null && (await page.evaluate(JS.panelHidden)));
  /* 按下别的卡 */
  await page.evaluate(() => { window.__msgs = []; });
  pt = await pagePoint(page, card.id, 720, 60);
  await dblclickAt(page, pt.x, pt.y);
  check("行为3：双击重新选中整页", (await selKey(page)) === "@page");
  const other = await page.evaluate(JS.nthPageCard, 1);
  if (other && other.id !== card.id) {
    await page.evaluate(JS.centerCard, { id: other.id, z: 0.3, px: 150, py: 50 });
    check("懒加载：第二张卡加载完成", await waitFor(page, (p) => p.evaluate(JS.cardReady, other.id), 15000));
  await waitFor(page, (p) => p.evaluate(JS.bridgeUp, other.id), 15000);
    const opt = await page.evaluate(JS.cardOnScreen, other.id);
    await page.mouse.click(Math.round(opt.cx), Math.round(opt.t + 8));
    await sleep(400);
    check("行为3：按下别的原型卡取消选中", (await selKey(page)) === null);
    /* ③ 规则 1 与角标的边界（第一张卡有可见角标才有得测）：先双击别的卡选中它整页，
       再按第一张卡（此刻的「别的卡」）的角标——按下的那一刻取消旧选中，干净抬起
       选中角标那一层，面板挪到第一张卡 */
    await sleep(150);
    /* 先双击别的卡 → 它选中整页、面板挪过去（focusPage 会把视野聚焦到它） */
    const optD = await page.evaluate(JS.cardOnScreen, other.id);
    await dblclickAt(page, Math.round(optD.cx), Math.round(optD.cy));
    await sleep(700);
    /* 全景视图：两张卡都在屏上、都在懒加载区里（刚聚焦了别的卡，第一张卡别被甩出视野）。
       直接改视图不是手势，不会把刚选上的整页取消掉 */
    await page.evaluate(() => {
      const E = window.画布引擎;
      const els = Array.from(document.querySelectorAll('#world .canvas-el[id^="page-"]')).filter((e) => !e.dataset.annot);
      const x0 = Math.min(...els.map((e) => parseFloat(e.style.left)));
      const y0 = Math.min(...els.map((e) => parseFloat(e.style.top)));
      const x1 = Math.max(...els.map((e) => parseFloat(e.style.left) + e.offsetWidth));
      const y1 = Math.max(...els.map((e) => parseFloat(e.style.top) + e.offsetHeight));
      const r = E.dom.viewport.getBoundingClientRect();
      E.view.zoom = Math.min(0.4, Math.max(0.09, Math.min((r.width - 60) / (x1 - x0), (r.height - 60) / (y1 - y0))));
      E.view.panX = r.width / 2 - ((x0 + x1) / 2) * E.view.zoom;
      E.view.panY = r.height / 2 - ((y0 + y1) / 2) * E.view.zoom;
      E.updateTransform();
    });
    await sleep(500);
    await waitFor(page, (p) => p.evaluate(JS.cardReady, card.id), 10000);
    await waitFor(page, (p) => p.evaluate(JS.bridgeUp, card.id), 10000);
    await sleep(500);
    const otherSel = await selKey(page);
    const firstBadge = await badgeScreenPt(page, card.id);
    if (!otherSel) check("行为3：按在别的卡的角标上取消并选新", false, "双击另一张卡后没有选中（第一次双击不看笔记）");
    else if (!firstBadge) {
      if (!hasManifest) skip("行为3：按在别的卡的角标上取消并选新", "项目没有笔记清单，本就没有角标");
      else check("行为3：按在别的卡的角标上取消并选新", false, "清单在但另一张卡没有可见角标");
    }
    else {
      await page.mouse.move(firstBadge.x, firstBadge.y, { steps: 2 });
      await page.mouse.down();
      await sleep(280);
      const oldGone = (await selKey(page)) === null;
      await page.mouse.up();
      await sleep(1100);
      const ns = await page.evaluate(() => { const s = window.画布笔记.state(); return s ? { key: s.key, card: s.card.id } : null; });
      check("行为3：按在别的卡的角标上 → 取消旧的选中、干净抬起选中角标那一层（面板挪到那张卡）",
        oldGone && !!ns && ns.card === card.id,
        "按住时旧的已取消=" + oldGone + " 抬起后=" + JSON.stringify(ns));
    }
    await resetInput(page, cdp);
  } else skip("行为3：按下别的原型卡取消选中", "画布里只有一张原型卡");

  /* —— 拾取边界 + 装饰层级 / 阴影（规则 3 的落点边界；无清单的真实项目整组不适用）—— */
  if (!hasManifest) skip("拾取边界：面板 / 目录抽屉 / 导出菜单里的落点不拾取角标", "项目没有笔记清单，本就没有角标");
  else {
    const key0 = await selKey(page);
    /* 阴影不溢出：面板 clip-path 左分量必须是 0（去掉 clip-path，右投阴影会压到原型
       左缘上）。层级：装饰层（角标 / 蓝框）必须高于面板 */
    const decoZ = await page.evaluate(() => {
      const d = document.getElementById("noteDecor");
      const p = document.getElementById("notePanel");
      if (!d || !p) return null;
      const ds = getComputedStyle(d), ps = getComputedStyle(p);
      return { dz: parseInt(ds.zIndex, 10), pz: parseInt(ps.zIndex, 10),
        posD: ds.position, posP: ps.position,
        clip: (p.style.clipPath || ps.clipPath || "").replace(/\s+/g, " "),
        shadow: ps.boxShadow !== "none" };
    });
    check("层级：角标 / 蓝框装饰层在笔记区面板之上（z-index 更大且都定位）",
      !!decoZ && decoZ.dz > decoZ.pz && decoZ.posD === "absolute" && decoZ.posP === "absolute",
      JSON.stringify(decoZ));
    check("阴影不溢出：面板 clip-path 左分量 = 0（面板左边线之外没有阴影）且有右投阴影",
      !!decoZ && decoZ.shadow && /^inset\(-?\d+px -?\d+px -?\d+px 0(?:px)?\)$/.test(decoZ.clip),
      "clip=" + (decoZ && decoZ.clip));
    /* 笔记区：在面板表面上选一个离所有角标中心都 > 24px 的点，点下去不拾取、不取消 */
    const pvPick = await page.evaluate(JS.panelView);
    const panelPt = await page.evaluate(() => {
      const p = document.getElementById("notePanel");
      if (!p || p.hidden) return null;
      const r = p.getBoundingClientRect();
      const badges = (window.画布笔记 ? window.画布笔记.badges() : []).filter((b) => b.visible);
      let best = null, bestD = -1;
      for (let gy = r.top + 30; gy <= r.bottom - 30; gy += 24) {
        for (let gx = r.left + 30; gx <= r.right - 30; gx += 40) {
          let dMin = 1e9;
          for (const b of badges) dMin = Math.min(dMin, Math.hypot(b.cx - gx, b.cy - gy));
          if (dMin > bestD) { bestD = dMin; best = { x: Math.round(gx), y: Math.round(gy), d: dMin }; }
        }
      }
      return best && best.d > 24 ? best : null;
    });
    if (!pvPick || pvPick.hidden || !panelPt) check("拾取边界：落点在笔记区面板里（附近有角标）不拾取", false,
      "面板没开=" + (!pvPick || pvPick.hidden) + " 或找不到离角标足够远的点");
    else {
      await page.mouse.move(panelPt.x, panelPt.y, { steps: 2 });
      await page.mouse.down(); await page.mouse.up();
      await sleep(900);
      check("拾取边界：落点在笔记区面板里（附近有角标）不拾取、也不取消", (await selKey(page)) === key0,
        "key " + key0 + " → " + (await selKey(page)));
    }
    /* 目录抽屉：把一枚角标平移到展开的抽屉底下再点 → 抽屉拦截，不拾取 */
    await page.evaluate(() => document.getElementById("dirLauncher").click());
    await sleep(500);
    const dirR = await page.evaluate(() => {
      const d = document.getElementById("dirPanel");
      const r = d.getBoundingClientRect();
      return d.classList.contains("is-open") && r.width > 0 && r.height > 0 ? { l: r.left, t: r.top, w: r.width, h: r.height } : null;
    });
    let dirBadge = await badgeScreenPt(page, card.id);
    if (!dirR || !dirBadge) check("拾取边界：目录抽屉盖住的角标点下去不拾取", false,
      "抽屉没开=" + !dirR + " 或没有可见角标=" + !dirBadge);
    else {
      await page.evaluate((arg) => {
        const E = window.画布引擎;
        E.view.panX += arg.tx - arg.bx;
        E.view.panY += arg.ty - arg.by;
        E.updateTransform();
      }, { bx: dirBadge.cx, by: dirBadge.cy, tx: dirR.l + dirR.w / 2, ty: dirR.t + dirR.h / 2 });
      await sleep(400);
      dirBadge = await badgeScreenPt(page, card.id, dirBadge.key);
      if (!dirBadge) check("拾取边界：目录抽屉盖住的角标点下去不拾取", false, "平移后角标不在屏幕上");
      else {
        await page.mouse.move(dirBadge.x, dirBadge.y, { steps: 2 });
        await page.mouse.down(); await page.mouse.up();
        await sleep(900);
        /* 抽屉不是面板也不是选中卡：规则 1 的「按空白取消」在这里触发是引擎既有行为，
           允许；不能发生的是「穿过抽屉拾取到角标」（选中变成角标那一层） */
        const keyDir = await selKey(page);
        check("拾取边界：目录抽屉盖住的角标点下去不拾取（不会选中角标那一层）",
          keyDir !== dirBadge.key, "key " + key0 + " → " + keyDir + "（角标层=" + dirBadge.key + "）");
      }
      await page.evaluate(() => document.getElementById("dirClose").click());
      await sleep(350);
    }
    /* 导出菜单：把一枚角标平移到展开的菜单底下再点 → 菜单拦截，不拾取 */
    await page.evaluate(() => document.getElementById("exportLauncher").click());
    await sleep(400);
    const menuR = await page.evaluate(() => {
      const m = document.getElementById("exportMenu");
      const r = m.getBoundingClientRect();
      return r.width > 0 && r.height > 0 ? { l: r.left, t: r.top, w: r.width, h: r.height } : null;
    });
    let exBadge = await badgeScreenPt(page, card.id);
    if (!menuR || !exBadge) check("拾取边界：导出菜单盖住的角标点下去不拾取", false,
      "菜单没开=" + !menuR + " 或没有可见角标=" + !exBadge);
    else {
      await page.evaluate((arg) => {
        const E = window.画布引擎;
        E.view.panX += arg.tx - arg.bx;
        E.view.panY += arg.ty - arg.by;
        E.updateTransform();
      }, { bx: exBadge.cx, by: exBadge.cy, tx: menuR.l + menuR.w / 2, ty: menuR.t + menuR.h / 2 });
      await sleep(400);
      exBadge = await badgeScreenPt(page, card.id, exBadge.key);
      if (!exBadge) check("拾取边界：导出菜单盖住的角标点下去不拾取", false, "平移后角标不在屏幕上");
      else {
        await page.mouse.move(exBadge.x, exBadge.y, { steps: 2 });
        await page.mouse.down(); await page.mouse.up();
        await sleep(900);
        check("拾取边界：导出菜单盖住的角标点下去不拾取（选中不变）", (await selKey(page)) === key0,
          "key " + key0 + " → " + (await selKey(page)));
      }
      await page.keyboard.press("Escape");
      await sleep(350);
      const menuStill = await page.evaluate(() => {
        const m = document.getElementById("exportMenu");
        const r = m.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      });
      if (menuStill) { await page.evaluate(() => document.getElementById("exportLauncher").click()); await sleep(300); }
    }
    await page.evaluate(JS.centerCard, { id: card.id, z: 0.5 });
    await sleep(250);
  }

  /* Ctrl+拖动 */
  await page.evaluate(JS.centerCard, { id: card.id, z: 0.5 });
  await sleep(200);
  /* 上一组的角标按压把选中换到了角标那一层：先清掉，再验「第一次双击」 */
  const bpRe = await page.evaluate(JS.blankPoint);
  if (bpRe) { await page.mouse.click(bpRe.x, bpRe.y); await sleep(300); }
  pt = await pagePoint(page, card.id, 720, 60);
  await dblclickAt(page, pt.x, pt.y);
  check("行为3：双击再选中（拖动用）", (await selKey(page)) === "@page");
  /* ③ 按在选中卡的角标上不取消（规则 1 的角标边界）：按住时选中还在；干净抬起 =
     canvas-notes-pick → 换到角标那一层 */
  await sleep(150);
  const myBadge = await badgeScreenPt(page, card.id);
  if (!myBadge) {
    if (!hasManifest) skip("行为3：按在选中卡的角标上不取消", "项目没有笔记清单，本就没有角标");
    else check("行为3：按在选中卡的角标上不取消", false, "清单在但没有可见角标");
  }
  else {
    await page.mouse.move(myBadge.x, myBadge.y, { steps: 2 });
    await page.mouse.down();
    await sleep(280);
    const holdSel = await selKey(page);
    await page.mouse.up();
    await sleep(1100);
    check("行为3：按在选中卡的角标上不取消选中（干净抬起 = 换到这枚角标的 key）",
      holdSel !== null && (await selKey(page)) === myBadge.key,
      "按住时 " + holdSel + " → 抬起后 " + (await selKey(page)) + " 期望 " + myBadge.key);
    await page.evaluate(JS.centerCard, { id: card.id, z: 0.5 });
    await sleep(250);
  }
  await keyCmd(cdp, "Control", true);
  const bp2 = await page.evaluate(JS.blankPoint);
  await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: bp2.x, y: bp2.y, button: "left", clickCount: 1, buttons: 1, modifiers: 2 });
  mouseHeld = true;
  for (let i = 1; i <= 8; i += 1) {
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: bp2.x + i * 16, y: bp2.y, button: "left", buttons: 1, modifiers: 2 });
    await sleep(12);
  }
  await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: bp2.x + 128, y: bp2.y, button: "left", clickCount: 1, modifiers: 2 });
  mouseHeld = false;
  await resetInput(page, cdp);
  await sleep(250);
  check("行为3：开始拖动画布（Ctrl+拖动）取消选中", (await selKey(page)) === null);

  /* Ctrl+滚轮 */
  pt = await pagePoint(page, card.id, 720, 60);
  await dblclickAt(page, pt.x, pt.y);
  const zA = await readZoom(page);
  const cp = await pagePoint(page, card.id, 720, 300);
  await keyCmd(cdp, "Control", true);
  await wheelAt(cdp, cp.x, cp.y, -240, 2);
  await keyCmd(cdp, "Control", false);
  await resetInput(page, cdp);
  await sleep(250);
  const zB = await readZoom(page);
  check("行为3：Ctrl+滚轮缩放并取消选中", (await selKey(page)) === null && Math.abs(zB - zA) > 0.01, zA.toFixed(3) + "→" + zB.toFixed(3));

  /* 不取消：点面板自己 / 缩放按钮 */
  await page.evaluate(JS.centerCard, { id: card.id, z: 0.5 });
  await sleep(200);
  pt = await pagePoint(page, card.id, 720, 60);
  await dblclickAt(page, pt.x, pt.y);
  const pp = await page.evaluate(() => {
    const p = document.getElementById("notePanel");
    const r = p.getBoundingClientRect();
    return { x: Math.round(r.left + Math.min(r.width / 2, 200)), y: Math.round(r.top + Math.min(120, r.height / 2)) };
  });
  await page.mouse.click(pp.x, pp.y);
  await sleep(300);
  check("行为3：点笔记区自己不取消", (await selKey(page)) === "@page" && !(await page.evaluate(JS.panelHidden)));
  for (const btn of ["#zoomIn", "#zoomOut", "#zoomReset"]) {
    try { await page.click(btn, { timeout: 3000 }); } catch (err) {
      check("行为3：缩放按钮（" + btn + "）点得到", false, String((err && err.message) || err).slice(0, 120));
    }
    await sleep(220);
  }
  check("行为3：缩放按钮（+ − 复位）不取消选中", (await selKey(page)) === "@page" && !(await page.evaluate(JS.panelHidden)));
  await page.evaluate(JS.centerCard, { id: card.id, z: 0.5 });
  await sleep(200);

  /* Esc（焦点在画布页面上）：逐层退；整页再按清掉 */
  await page.evaluate(() => { window.__msgs = []; });
  const escSel = hasManifest && keys && keys.indexOf("btn-new") >= 0 ? "btn-new" : null;
  let startKey = null;
  if (escSel) {
    let p2 = await frameEval(page, card.id, JS.framePointOf, { sel: '[data-note="btn-new"]' });
    if (p2) {
      const sp = await pointOn(page, card.id, p2.x, p2.y);
      /* 先清掉再连点到 btn-new */
      const bp = await page.evaluate(JS.blankPoint);
      if (bp) { await page.mouse.click(bp.x, bp.y); await sleep(300); }
      for (let i = 0; i < 6 && (await selKey(page)) !== "btn-new"; i += 1) {
        p2 = await frameEval(page, card.id, JS.framePointOf, { sel: '[data-note="btn-new"]' });
        const sp2 = await pointOn(page, card.id, p2.x, p2.y);
        await dblclickAt(page, sp2.x, sp2.y);
      }
      startKey = await selKey(page);
    }
  }
  if (!startKey || startKey === "@page") {
    /* 没能进入非整页层：至少验证「从整页 Esc 清掉」 */
    pt = await pagePoint(page, card.id, 720, 60);
    await dblclickAt(page, pt.x, pt.y);
    startKey = await selKey(page);
  }
  /* Esc 序列前后数一下 iframe 收到的 canvas-notes-clear：清掉那一步是页面自己做的，
     画布不该回发 clear（clear 计数不增）；父页面 __msgs 里只有页面 → 画布的消息，看不到 */
  const clearBefore = (await frameEval(page, card.id, () =>
    (window.__msgs || []).filter((m) => m.type === "canvas-notes-clear").length)) || 0;
  await focusParent(page);
  const escSeq = [startKey];
  for (let i = 0; i < 10; i += 1) {
    const k = await selKey(page);
    if (k === null) break;
    await page.keyboard.press("Escape");
    await sleep(430);
    const nk = await selKey(page);
    escSeq.push(nk);
    if (nk === null || nk === k) break;
  }
  const clearAfter = (await frameEval(page, card.id, () =>
    (window.__msgs || []).filter((m) => m.type === "canvas-notes-clear").length)) || 0;
  check("行为3：Esc 逐层退（经过整页）再按清掉", escSeq.indexOf("@page") >= 0 && escSeq[escSeq.length - 1] === null,
    "序列 " + JSON.stringify(escSeq));
  check("行为3：清掉后面板隐藏", await page.evaluate(JS.panelHidden));
  check("行为3：页面自己清掉时发 canvas-notes-cleared、画布不回发 canvas-notes-clear（iframe 侧 clear 计数不增）",
    (await page.evaluate(() => (window.__msgs || []).some((m) => m.type === "canvas-notes-cleared"))) &&
      clearBefore === clearAfter,
    "clear 计数 " + clearBefore + "→" + clearAfter);

  /* 面板上普通滚轮：留给面板，画布不动；正文真的滚了（scrollTop 变化）。
     正文可能不够长（不溢出就滚不动）：往面板里临时塞填充段落造出溢出，滚完随面板
     下一次渲染自然清掉，不动清单和笔记文件 */
  pt = await pagePoint(page, card.id, 720, 60);
  await dblclickAt(page, pt.x, pt.y);
  const panA = await page.evaluate(JS.view);
  const pvw = await page.evaluate(JS.panelView);
  if (pvw && !pvw.hidden) {
    const injected = await page.evaluate(() => {
      const md = document.querySelector("#notePanel .note-panel-body .note-md");
      if (!md) return false;
      md.insertAdjacentHTML("beforeend", "<p>滚轮测试填充段落</p>".repeat(120));
      const body = document.querySelector("#notePanel .note-panel-body");
      body.scrollTop = 0;
      return body.scrollHeight > body.clientHeight + 4;
    });
    const scrollBefore = (await page.evaluate(JS.panelView)).bodyScrollTop;
    await wheelAt(cdp, pvw.screen.l + pvw.screen.w / 2, pvw.screen.t + Math.min(150, pvw.screen.h / 2), 160, 0);
    await sleep(250);
    const panB = await page.evaluate(JS.view);
    const pvw2 = await page.evaluate(JS.panelView);
    check("行为3：普通滚轮落在面板上画布不动（留给面板滚内容）",
      near(panB.panX, panA.panX, 1) && near(panB.panY, panA.panY, 1) && near(panB.zoom, panA.zoom, 0.001));
    if (injected) {
      check("行为3：滚轮滚的是面板正文（scrollTop 增大）", pvw2.bodyScrollTop > scrollBefore,
        "scrollTop " + scrollBefore + "→" + pvw2.bodyScrollTop);
    } else check("行为3：滚轮滚的是面板正文", false, "面板正文塞了填充仍不溢出（injected=false）");
    check("行为3：面板选中状态不被滚轮取消", (await selKey(page)) === "@page");
  } else check("行为3：面板上滚轮", false, "面板没开");
  await page.evaluate(JS.centerCard, { id: card.id, z: 0.5 });
  await sleep(300);

  /* —— 行为 4：角标（实现在文件尾的 badgeGroup，特制副本变体共用）—— */
  await badgeGroup(page, card, pageName, keys, hasManifest);

  /* —— 行为 4：隐藏弹窗的角标不画、打开后出现（清单里有挂弹窗的笔记的页面，任意一张卡）—— */
  let dialogTarget = null;
  if (hasManifest) {
    const pages = await page.evaluate(() => Object.keys((window.画布笔记清单 || {}).页面 || {}));
    /* 按页面名找卡（页面名 = 文件名去掉 .html），逐张查有没有默认隐藏又挂笔记的弹窗 */
    const map = await page.evaluate(() => {
      const out = {};
      document.querySelectorAll('#world .canvas-el[id^="page-"]:not([data-annot])').forEach((c) => {
        const base = String(c.dataset.file || "").split("/").pop().replace(/\.html$/i, "");
        out[base] = c.id;
      });
      return out;
    }).catch(() => ({}));
    for (const pg of pages) {
      const cid = map[pg];
      if (!cid) continue;
      const pgKeys = await page.evaluate(JS.manifestKeys, pg);
      const hit = await frameEval(page, cid, JS.frameHiddenComp, { keys: pgKeys });
      if (hit) { dialogTarget = { cardId: cid, page: pg, key: hit.key }; break; }
    }
  }
  if (!dialogTarget) {
    if (!hasManifest) skip("行为4：没渲染的元素不画角标、打开后出现", "清单里没有挂在默认隐藏弹窗上的笔记");
    else check("行为4：没渲染的元素不画角标、打开后出现", false, "清单在但找不到挂默认隐藏弹窗的条目");
  }
  else {
    /* 把那张卡摆进视野并等加载（角标在画布侧：几何上报到了才会出现） */
    await page.evaluate(JS.centerCard, { id: dialogTarget.cardId, z: 0.5 });
    await waitFor(page, (p) => p.evaluate(JS.cardReady, dialogTarget.cardId), 15000);
    await waitFor(page, (p) => p.evaluate(JS.bridgeUp, dialogTarget.cardId), 15000);
    await sleep(600);
    const beforeDecor = await page.evaluate(JS.decorState);
    const stillHidden = await frameEval(page, dialogTarget.cardId, JS.frameHiddenComp, { keys: await page.evaluate(JS.manifestKeys, dialogTarget.page) });
    check("行为4：没渲染出来的元素（没打开的弹窗）不画角标", !!(beforeDecor && stillHidden) &&
      !beforeDecor.badges.some((b) => b.card === dialogTarget.cardId && b.key === dialogTarget.key),
      dialogTarget.page + " / " + dialogTarget.key);
    const shown = await frameEval(page, dialogTarget.cardId, JS.frameToggleDialog, { dialog: dialogTarget.key, show: true });
    await sleep(600);
    const afterDecor = await page.evaluate(JS.decorState);
    const b = afterDecor && afterDecor.badges.find((x) => x.card === dialogTarget.cardId && x.key === dialogTarget.key);
    check("行为4：弹窗打开后角标出现（画布渲染）", shown === "shown" && b && b.visible,
      dialogTarget.page + " / " + dialogTarget.key);
    await frameEval(page, dialogTarget.cardId, JS.frameToggleDialog, { dialog: dialogTarget.key, show: false });
    await sleep(450);
    await page.evaluate(JS.centerCard, { id: card.id, z: 0.5 });
    await sleep(300);
  }

  /* —— 行为 4：单击角标 → 选中 + 面板（平移分支），再放大后点角标（取景分支）—— */
  const badge1 = await badgeScreenPt(page, card.id);
  if (!badge1) skip("行为4：单击角标选中并打开笔记区", "项目没有可见角标");
  else {
    await page.mouse.click(Math.round(badge1.x), Math.round(badge1.y));
    await sleep(1300);
    const pvB = await page.evaluate(JS.panelView);
    check("行为4：单击角标选中该组件并打开笔记区", (await selKey(page)) === badge1.key && pvB && !pvB.hidden,
      "key=" + (await selKey(page)));
    check("行为4：面板在视野里、过程没有把自己取消掉", pvB && !pvB.hidden && pvB.inView && (await selKey(page)) === badge1.key);
    /* 放不下 → 取景分支：放大到 1.05（面板高 945 > 视口 − 48，走 focusPage 分支；
       不能再大——角标都贴在页面右侧，再大就出视口了） */
    await page.evaluate(JS.centerCard, { id: card.id, z: 1.05 });
    await sleep(300);
    const badge2 = await badgeScreenPt(page, card.id);
    if (!badge2) skip("行为4：放不下时按「卡 + 面板」取景", "放大后没有可见角标");
    else {
      await page.mouse.click(Math.round(badge2.x), Math.round(badge2.y));
      await sleep(1500);
      const fitBig = await page.evaluate(JS.expectedFit, { id: card.id, aside: 400 });
      const zNow = await readZoom(page);
      const pvC = await page.evaluate(JS.panelView);
      check("行为4：放不下时按「卡 + 面板」取景（缩放 = 取景公式）", near(zNow, Math.min(fitBig, 8), 0.002), zNow.toFixed(4) + " vs " + fitBig.toFixed(4));
      check("行为4：取景分支面板也在视野里、选中保留", pvC && !pvC.hidden && pvC.inView && (await selKey(page)) === badge2.key);
    }
    await page.evaluate(JS.centerCard, { id: card.id, z: 0.5 });
    await sleep(250);
  }

  /* —— 复核 3：缩放 200% 时角标外圈仍然点得到（命中半径随缩放变大）—— */
  await page.evaluate(JS.centerCard, { id: card.id, z: 2 });
  await sleep(400);
  /* 200% 时页面比视口宽，第一枚角标可能在视口外：先把视图平移到角标在视口里 */
  const ringRaw = await page.evaluate((id) => {
    const arr = (window.画布笔记 ? window.画布笔记.badges() : []).filter((x) => x.card === id);
    return arr.length ? { key: arr[0].key, cx: arr[0].cx, cy: arr[0].cy, visible: arr[0].visible } : null;
  }, card.id);
  if (!ringRaw) {
    if (!hasManifest) skip("复核：缩放 200% 角标外圈可点", "项目没有笔记清单，本就没有角标");
    else check("复核：缩放 200% 角标外圈可点", false, "清单有条目但没有角标");
  } else {
    if (!ringRaw.visible) {
      await page.evaluate((arg) => {
        const E = window.画布引擎;
        const vr = E.dom.viewport.getBoundingClientRect();
        E.view.panX += vr.width / 2 - arg.cx;
        E.view.panY += vr.height / 2 - arg.cy;
        E.updateTransform();
      }, { cx: ringRaw.cx, cy: ringRaw.cy });
      await sleep(400);
    }
    const ringB = await badgeScreenPt(page, card.id, ringRaw.key);
    /* 先点空白清掉选中：这次按下必须是「拾取」，不是延续旧选中 */
    const bpR = await page.evaluate(JS.blankPoint);
    if (bpR) { await page.mouse.click(bpR.x, bpR.y); await sleep(350); }
    if (!ringB) check("复核：缩放 200% 角标外圈可点", false, "平移后角标不在屏幕上");
    else {
      await page.mouse.click(Math.round(ringB.x + 22), Math.round(ringB.y));
      await sleep(1100);
      check("复核：缩放 200% 时角标外圈（中心外 22px）仍可点中", (await selKey(page)) === ringB.key,
        "key=" + (await selKey(page)) + " 期望 " + ringB.key);
    }
    await page.evaluate(JS.centerCard, { id: card.id, z: 0.5 });
    await sleep(250);
  }

  /* —— ③ 贴页面边缘的角标完整露出（画布渲染可以出原型范围）：先把视图回中（避免上一组
     的取景视图影响「在视口里」的判定），再取最靠右的角标。外壳层右缘距页面右缘还有
     一点页边距，角标圆心不必正好压在页缘上——判据是：圆的右半到达 / 越过页面右缘
     （画布渲染不裁它），且整个圆都在视口里。别的项目没有贴边的角标时跳过 —— */
  await page.evaluate(JS.centerCard, { id: card.id, z: 0.5 });
  await sleep(300);
  const edge = await page.evaluate((id) => {
    const arr = window.画布笔记.badges().filter((b) => b.card === id && b.visible);
    if (!arr.length) return null;
    const f = document.getElementById(id).querySelector("iframe").getBoundingClientRect();
    let best = arr[0];
    for (const b of arr) if (b.cx > best.cx) best = b;
    const vr2 = document.getElementById("viewport").getBoundingClientRect();
    return { key: best.key, cx: best.cx, sl: best.l, stop: best.t, sr: best.r, sb: best.b,
      pageR: f.right, pageT: f.top,
      inVp: best.l >= vr2.left && best.r <= vr2.right && best.t >= vr2.top && best.b <= vr2.bottom };
  }, card.id);
  if (!edge) {
    if (!hasManifest) skip("行为1：贴页面边缘的角标完整露出", "项目没有笔记清单，本就没有角标");
    else check("行为1：贴页面边缘的角标完整露出", false, "清单有条目但没有可见角标");
  } else if (edge.sr < edge.pageR - 1) skip("行为1：贴页面边缘的角标完整露出", "这一页没有贴着页面右缘的角标");
  else check("行为1：贴页面边缘的角标完整露出（圆心压在页面右缘上、右半在页面外、左半在内、整圆都在视口里）",
    Math.abs(edge.cx - edge.pageR) <= 1 && edge.sr > edge.pageR && edge.sl < edge.pageR && edge.inVp,
    JSON.stringify(edge));

  /* —— ③ 装饰层生命周期：拖动 / 缩放清蓝框留角标；选中卡卸 iframe 后两者都清 —— */
  await page.evaluate(JS.centerCard, { id: card.id, z: 0.5 });
  await sleep(250);
  /* 先清掉选中再双击：双击在有选中时是「进下一层」，这里要验的是「第一次双击」 */
  const bpClear = await page.evaluate(JS.blankPoint);
  if (bpClear) { await page.mouse.click(bpClear.x, bpClear.y); await sleep(300); }
  pt = await pagePoint(page, card.id, 720, 60);
  await dblclickAt(page, pt.x, pt.y);
  check("装饰：双击后蓝框画上", (await selKey(page)) === "@page" &&
    !!(await page.evaluate(() => window.画布笔记.frameRect())));
  if (!hasManifest) skip("装饰：双击后角标也在", "项目没有笔记清单，本就没有角标");
  else check("装饰：双击后角标也在",
    (await page.evaluate(() => window.画布笔记.badges().filter((b) => b.visible).length)) >= 1);
  await keyCmd(cdp, "Control", true);
  const bpDrag = await page.evaluate(JS.blankPoint);
  await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: bpDrag.x, y: bpDrag.y, button: "left", clickCount: 1, buttons: 1, modifiers: 2 });
  mouseHeld = true;
  for (let i = 1; i <= 6; i += 1) {
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: bpDrag.x + i * 14, y: bpDrag.y, button: "left", buttons: 1, modifiers: 2 });
    await sleep(12);
  }
  await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: bpDrag.x + 84, y: bpDrag.y, button: "left", clickCount: 1, modifiers: 2 });
  mouseHeld = false;
  await resetInput(page, cdp);
  await sleep(250);
  check("装饰：拖动画布后蓝框清掉", !(await page.evaluate(() => !!window.画布笔记.frameRect())));
  if (!hasManifest) skip("装饰：拖动画布后角标保留（还能点选）", "项目没有笔记清单，本就没有角标");
  else check("装饰：拖动画布后角标保留（还能点选）",
    (await page.evaluate(() => window.画布笔记.badges().filter((b) => b.visible).length)) >= 1);
  await page.evaluate(JS.centerCard, { id: card.id, z: 0.5 });
  await sleep(250);
  pt = await pagePoint(page, card.id, 720, 60);
  await dblclickAt(page, pt.x, pt.y);
  check("装饰：再次双击蓝框又画上", (await selKey(page)) === "@page" && !!(await page.evaluate(() => window.画布笔记.frameRect())));
  const unloadRes = await page.evaluate(JS.unloadCard, card.id);
  if (unloadRes === "ok") {
    await sleep(400);
    check("装饰：选中卡 iframe 被卸载 → 蓝框和这张卡的角标都清掉",
      !(await page.evaluate(() => !!window.画布笔记.frameRect())) &&
      (await page.evaluate((id) => window.画布笔记.badges().filter((b) => b.card === id && b.visible).length, card.id)) === 0);
    /* 恢复：卡片重新加载（后续组还要用） */
    await waitFor(page, (p) => p.evaluate(JS.cardReady, card.id), 15000);
    await waitFor(page, (p) => p.evaluate(JS.bridgeUp, card.id), 15000);
    await sleep(500);
  } else check("装饰：卸 iframe 清角标蓝框", false, "卡片不是 ready 状态，无法制造卸载");

  /* —— 行为 2：失联笔记提示的有无 ——
     用记录器里不清零的 __resolvedByPage 按 page 查（__msgs 在前面被清过，这一页
     加载时的 canvas-notes-resolved 已不在里面）。面板开着才核对得到底部 */
  if (!hasManifest) skip("行为2：失联笔记列在面板底部", "项目没有笔记清单");
  else {
    const resolved = await page.evaluate((pg) => (window.__resolvedByPage || {})[pg] || null, pageName);
    const missing = !!(resolved && Array.isArray(resolved.missing) && resolved.missing.length);
    /* 装饰组把这张卡卸载重载过：重新双击选中整页，把面板开回来再核对底部 */
    await page.evaluate(JS.centerCard, { id: card.id, z: 0.5 });
    await sleep(250);
    const ptM = await pagePoint(page, card.id, 720, 60);
    await dblclickAt(page, ptM.x, ptM.y);
    await sleep(500);
    let pvM = await page.evaluate(JS.panelView);
    if (pvM && !pvM.hidden && missing && pvM.foot.indexOf("note-panel-missing") === -1) {
      /* 面板刚重开时底部可能还没带上失联：再刷一次选中 */
      const bpM = await page.evaluate(JS.blankPoint);
      if (bpM) { await page.mouse.click(bpM.x, bpM.y); await sleep(300); }
      const ptM2 = await pagePoint(page, card.id, 720, 60);
      await dblclickAt(page, ptM2.x, ptM2.y);
      await sleep(500);
      pvM = await page.evaluate(JS.panelView);
    }
    if (!pvM || pvM.hidden) {
      check("行为2：失联笔记提示有无（面板底部）", false, "面板没开，无从核对底部");
    } else if (!missing) {
      check("行为2：这一页没有失联笔记时底部不列失联提示", pvM.foot.indexOf("note-panel-missing") === -1,
        pvM.foot.slice(0, 60));
    } else {
      check("行为2：这一页有失联笔记时底部列出", pvM.foot.indexOf("note-panel-missing") >= 0,
        "foot=" + JSON.stringify(pvM.foot.slice(0, 120)));
    }
  }

  /* —— 渲染：笔记渲染器关键断言 —— */
  const mdSrc = [
    "# 标题一",
    "",
    "- 列表甲",
    "- 列表乙",
    "",
    "| 列A | 列B |",
    "| --- | :---: |",
    "| 甲1 | 乙1 |",
    "",
    "**粗体文字** and <script>alert(1)</script>",
    "",
    "[点我](javascript:alert(1)) [正常](https://example.com)",
    "",
    "```js",
    "未闭合的代码块",
  ].join("\n");
  const md = await page.evaluate(JS.renderMarkdown, mdSrc);
  check("渲染：标题 / 列表 / 表格 / 代码块 / 粗体都渲染", !md.threw &&
    md.html.indexOf("<h1>") >= 0 && md.html.indexOf("<ul>") >= 0 && md.html.indexOf("<table>") >= 0 &&
    md.html.indexOf("<pre><code>") >= 0 && md.html.indexOf("<strong>粗体文字</strong>") >= 0,
    md.threw ? "抛异常：" + md.err : "");
  check("渲染：原始 HTML 被转义（script 不进输出）", md.html.indexOf("<script>") === -1 && md.html.indexOf("&lt;script&gt;") >= 0);
  check("渲染：javascript: 链接被去掉（只留文字）", md.html.indexOf("javascript:") === -1);
  const mdBad = await page.evaluate(JS.renderMarkdown, "```\n只有开头\n| --- |");
  check("渲染：畸形输入（未闭合围栏 / 孤立表格线）不抛异常", mdBad.threw === false);
  /* 链接 / 图片的标签先摘出来再走强调规则：地址里的 __init__、*x*、~~ 不能被当成格式记号 */
  const mdUrl = await page.evaluate(JS.renderMarkdown,
    "[文档](https://example.com/__init__/mod*x) ![图__a__](https://example.com/a__b__.png) 和 [**粗的链接文字**](https://example.com)");
  check("渲染：链接和图片地址里的下划线、星号不被强调语法改坏，链接文字照样能加粗", !mdUrl.threw &&
    mdUrl.html.indexOf('href="https://example.com/__init__/mod*x"') >= 0 &&
    mdUrl.html.indexOf('src="https://example.com/a__b__.png"') >= 0 &&
    mdUrl.html.indexOf('<a href="https://example.com" target="_blank" rel="noopener"><strong>粗的链接文字</strong></a>') >= 0,
    mdUrl.threw ? "抛异常：" + mdUrl.err : mdUrl.html.slice(0, 200));

  /* —— 包裹层：纯包裹层不进层级链 —— */
  const bpW = await page.evaluate(JS.blankPoint);
  if (bpW) { await page.mouse.click(bpW.x, bpW.y); await sleep(300); }
  const wrapProbe = await frameEval(page, card.id, JS.frameWrapperProbe, { page: pageName });
  if (!wrapProbe) {
    if (!hasManifest) skip("包裹层：纯包裹层不进层级链", "这一页找不到渲染中的纯包裹层");
    else check("包裹层：纯包裹层不进层级链", false, "清单在但找不到渲染中的纯包裹层");
  }
  else {
    /* 连点这个空白点，退到（进到）鼠标下最深的有意义层为止；重算屏幕点（双击会触发取景） */
    let last = null;
    for (let i = 0; i < 9; i += 1) {
      const sp = await pointOn(page, card.id, wrapProbe.x, wrapProbe.y);
      await dblclickAt(page, sp.x, sp.y);
      const k = await selKey(page);
      if (k === last) break;
      last = k;
    }
    const finalKey = await selKey(page);
    check("包裹层：纯包裹层的空白处双击不选包裹层（选中它最近的有意义祖先）",
      finalKey === wrapProbe.ancestorKey && finalKey !== wrapProbe.wrapperKey,
      "包裹层 key=" + wrapProbe.wrapperKey + " 祖先 key=" + wrapProbe.ancestorKey + " 最终=" + finalKey);
  }

  /* —— 行为 6：没带画布桥的页面 —— */
  await noBridgeChecks(browser, root, ctxOpts, errors);

  /* —— 多视口取景矩阵（行为 1 + 行为 5）—— */
  await framingMatrix(browser, root, opts, errors);

  /* —— 行为 7 + 特制数据组（只随默认场景跑；--file 不需要服务）—— */
  if (!fr.isFile) {
    await localServiceChecks(root, errors);
    await specialProjectChecks(browser, repoRoot, errors);
  } else {
    skip("行为7：本地服务 / 启动器 / 特制数据组", "--file 场景不跑（默认场景跑）");
  }

  await resetInput(page, cdp);
  await closeFrame(fr);
}

/* ================================================================
   行为 6：没带画布桥的页面（请求拦截；iframe 地址里中文是百分号编码的）
   ================================================================ */
async function noBridgeChecks(browser, root, ctxOpts, errors) {
  const server = createStaticServer(root);
  const port = await listenSafePort(server);
  const ctx = await browser.newContext(ctxOpts);
  await ctx.route(/画布桥\.js$|%E7%94%BB%E5%B8%83%E6%A1%A5\.js$/i, (r) => r.abort());
  const page = await ctx.newPage();
  const errs = [];
  page.on("pageerror", (e) => errs.push(String(e).slice(0, 200)));
  try {
    await page.goto("http://127.0.0.1:" + port + "/index.html", { waitUntil: "domcontentloaded" });
    await sleep(500);
    const card = await page.evaluate(JS.firstPageCard);
    check("行为6：拦截画布桥后启动正常", !!card && await waitFor(page, (p) => p.evaluate(JS.boot), 8000));
    if (!card) return;
    await page.evaluate(JS.centerCard, { id: card.id, z: 0.5 });
    check("行为6：卡片加载完成", await waitFor(page, (p) => p.evaluate(JS.cardReady, card.id), 15000));
  await waitFor(page, (p) => p.evaluate(JS.bridgeUp, card.id), 15000);
    const pe = await page.evaluate((id) => document.getElementById(id).querySelector("iframe").style.pointerEvents, card.id);
    check("行为6：没带桥的 iframe 不接收鼠标（pointer-events 仍是 none）", pe === "none", pe);
    const ctr = await page.evaluate(JS.cardOnScreen, card.id);
    await page.mouse.dblclick(Math.round(ctr.cx), Math.round(ctr.cy));
    await sleep(900);
    const fit = await page.evaluate(JS.expectedFit, { id: card.id, aside: 0 });
    const zoom = await readZoom(page);
    check("行为6：无桥双击仍是原来的原生放大（缩放不带笔记区留位）", near(zoom, Math.min(fit, 8), 0.002), zoom.toFixed(4) + " vs " + fit.toFixed(4));
    check("行为6：无桥没有蓝框、没有笔记区、画布侧没有角标", (await selKey(page)) === null && (await page.evaluate(JS.panelHidden)) &&
      (await page.evaluate(() => (window.画布笔记 ? window.画布笔记.badges() : []).length)) === 0);
    /* 占位卡：加载 + 原生放大，同样没有面板 */
    await page.evaluate((id) => {
      const el = document.getElementById(id);
      if (el._frame) { el._frame.remove(); el._frame = null; }
      const pg = el.querySelector(".design-page");
      if (pg && !pg.querySelector(".page-ph")) {
        const ph = document.createElement("div");
        ph.className = "page-ph";
        ph.innerHTML = '<span class="page-ph-name"></span>';
        pg.appendChild(ph);
      }
      el._lazy = "ph";
      const E = window.画布引擎;
      E.view.zoom = 0.3;
      E.view.panX = 120; E.view.panY = 60;
      E.updateTransform();
    }, card.id);
    await sleep(250);
    const ctr2 = await page.evaluate(JS.cardOnScreen, card.id);
    await page.mouse.dblclick(Math.round(ctr2.cx), Math.round(ctr2.cy));
    await sleep(2500);
    check("行为6：无桥双击占位卡：加载并原生放大，没有选中、没有面板", (await selKey(page)) === null &&
      (await page.evaluate(JS.panelHidden)) &&
      (await page.evaluate((id) => document.getElementById(id)._lazy, card.id)) === "ready");
    check("行为6：无桥场景没有报错", errs.length === 0, errs.length ? errs[0] : "");
  } finally {
    await ctx.close().catch(() => {});
    server.close();
  }
}

/* ================================================================
   行为 1 + 5：多视口取景矩阵
   ================================================================ */
async function framingMatrix(browser, root, opts, errors) {
  const sizes = [[1600, 900], [1366, 768], [1280, 720], [800, 1000]];
  for (const [w, h] of sizes) {
    const fr = await openCanvas(browser, root, opts, { viewport: { width: w, height: h } }, errors);
    if (!fr) { check("取景矩阵 " + w + "x" + h + "：打不开画布", false); continue; }
    const page = fr.page;
    try {
      const card = await page.evaluate(JS.firstPageCard);
      if (!card) { check("取景矩阵 " + w + "x" + h + "：没有原型卡", false); continue; }
      await page.evaluate(JS.centerCard, { id: card.id, z: 0.5 });
      check("取景矩阵 " + w + "x" + h + "：卡片加载", await waitFor(page, (p) => p.evaluate(JS.cardReady, card.id), 15000));
      await waitFor(page, (p) => p.evaluate(JS.bridgeUp, card.id), 15000);
      await sleep(400);
      let pt = await pagePoint(page, card.id, 720, 60);
      await dblclickAt(page, pt.x, pt.y);
      const pv = await page.evaluate(JS.panelView);
      const zoom = await readZoom(page);
      const fit = await page.evaluate(JS.expectedFit, { id: card.id, aside: 400 });
      check("取景矩阵 " + w + "x" + h + "：双击已加载卡按「页+面板」取景",
        near(zoom, Math.min(fit, 8), 0.002) && pv.inView && (await selKey(page)) === "@page",
        "zoom=" + zoom.toFixed(4) + " 期望=" + fit.toFixed(4) + " 卡+面板屏幕=" + JSON.stringify(pv.screen));
      /* 行为 5：占位卡原生双击 → 最终画面和已加载的双击一致 */
      const bp = await page.evaluate(JS.blankPoint);
      await page.mouse.click(bp.x, bp.y);
      await sleep(300);
      const unloadOk = await page.evaluate(JS.unloadCard, card.id);
      if (unloadOk !== "ok") { check("行为5 " + w + "x" + h + "：制造占位卡", false, unloadOk); continue; }
      const ctr = await page.evaluate(JS.cardOnScreen, card.id);
      await page.mouse.dblclick(Math.round(ctr.cx), Math.round(ctr.cy));
      await waitFor(page, (p) => p.evaluate((id) => { const s2 = window.画布笔记.state(); return s2 && s2.key === "@page" && !document.getElementById("notePanel").hidden; }, card.id), 12000);
      await sleep(600);
      const pv5 = await page.evaluate(JS.panelView);
      const zoom5 = await readZoom(page);
      const fit5 = await page.evaluate(JS.expectedFit, { id: card.id, aside: 400 });
      check("行为5 " + w + "x" + h + "：双击未加载卡 → 补发 root + 按「页+面板」取景，与已加载一致",
        near(zoom5, Math.min(fit5, 8), 0.002) && pv5.inView && (await selKey(page)) === "@page",
        "zoom=" + zoom5.toFixed(4) + " 期望=" + fit5.toFixed(4) + " 卡+面板屏幕=" + JSON.stringify(pv5.screen));
    } finally {
      await closeFrame(fr);
    }
  }
}

/* ================================================================
   行为 7：本地服务 + 启动器
   ================================================================ */
async function localServiceChecks(root, errors) {
  const svcJs = path.join(root, "资源", "本地服务.js");
  const manifestJs = path.join(root, "笔记", "笔记清单.js");
  if (!fs.existsSync(svcJs)) { skip("行为7：本地服务", "项目里没有 资源/本地服务.js"); return; }
  const proc = spawn(process.execPath, [svcJs, "--no-browser"], { cwd: root, stdio: ["ignore", "pipe", "pipe"] });
  trackChild(proc, "本地服务");
  let stdout = "";
  proc.stdout.on("data", (d) => { stdout += d; });
  const t0 = Date.now();
  let port = null;
  while (Date.now() - t0 < 10000 && port === null) { port = portFromStdout(stdout); if (port === null) await sleep(150); }
  if (port === null) {
    check("行为7：本地服务能启动（随机端口）", false, String(stdout).slice(0, 120));
    await killTree(proc, "本地服务");
    return;
  }
  check("行为7：本地服务能启动（随机端口）", true, "端口 " + port);
  try {
    /* 只监听 127.0.0.1：netstat 里这个端口的 LISTENING 本机地址必须是 127.0.0.1 */
    const ns = await new Promise((resolve) => execFile("netstat", ["-ano", "-p", "tcp"], { timeout: 15000, maxBuffer: 1 << 21 }, (err, so) => resolve(err ? "" : String(so))));
    const bound = ns.split("\n")
      .filter((l) => l.indexOf("LISTENING") >= 0 && new RegExp("[:.]" + port + "\\s").test(l))
      .map((l) => l.trim().split(/\s+/)[1]);
    check("行为7：只监听 127.0.0.1", bound.length >= 1 && bound.every((a) => a === "127.0.0.1:" + port),
      bound.join(" ") || "netstat 没查到（按端口响应判定）");
    if (!bound.length) {
      const probe = await httpReq(port, "GET", "/index.html");
      check("行为7：只监听 127.0.0.1（netstat 没查到，回环可达）", probe.status === 200);
    }
    const idx = await httpReq(port, "GET", "/index.html");
    check("行为7：GET /index.html 200", idx.status === 200, "status=" + idx.status);
    check("行为7：index.html 注入 window.画布本地服务（令牌 + 心跳毫秒）",
      idx.body.indexOf("window.画布本地服务") >= 0 && idx.body.indexOf("令牌") >= 0 && idx.body.indexOf("心跳毫秒") >= 0,
      "注入片段在 " + idx.body.indexOf("window.画布本地服务"));
    if (fs.existsSync(manifestJs)) {
      const ml = await httpReq(port, "GET", "/" + encodeURIComponent("笔记") + "/" + encodeURIComponent("笔记清单.js"));
      check("行为7：GET /笔记/笔记清单.js 200 且 Content-Type 是 JS", ml.status === 200 && /javascript/i.test(ml.headers["content-type"] || ""),
        "status=" + ml.status + " type=" + ml.headers["content-type"]);
    } else skip("行为7：GET /笔记/笔记清单.js", "项目没有 笔记/笔记清单.js");
    const head = await httpReq(port, "HEAD", "/index.html");
    check("行为7：HEAD 200", head.status === 200, "status=" + head.status);
    const post = await httpReq(port, "POST", "/index.html");
    check("行为7：POST 405", post.status === 405, "status=" + post.status);
    /* 接口契约：令牌 / Origin / 请求体上限 / 非 POST / 坏请求体（服务不能崩）。
       这几条要带头和请求体，用本地的 apiPost（httpReq 只收 3 个参数）。 */
    const apiPost = (reqPath, headers, body) => new Promise((resolve) => {
      /* agent:false：每条探测都新建连接——上一条被服务端销毁的 keep-alive 连接会污染复用 */
      const req = http.request({ host: "127.0.0.1", port, method: "POST", path: reqPath, headers, timeout: 5000, agent: false }, (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => resolve({ status: res.statusCode }));
      });
      req.on("error", (err) => resolve({ error: err.code || String(err) }));
      req.on("timeout", () => { req.destroy(); resolve({ error: "timeout" }); });
      if (body !== undefined) req.write(body);
      req.end();
    });
    const tokenInPage = (idx.body.match(/令牌: "([^"]+)"/) || [])[1] || "";
    const pingBad = await apiPost("/api/ping", { "x-canvas-token": "wrong", "x-canvas-client": "x" }, "");
    check("行为7：/api/ping 令牌不对 → 403", pingBad.status === 403, "status=" + pingBad.status);
    const pingOrigin = await apiPost("/api/ping",
      { "x-canvas-token": tokenInPage, "x-canvas-client": "o", origin: "http://127.0.0.1:1" }, "");
    check("行为7：/api/ping Origin 不符 → 403", pingOrigin.status === 403, "status=" + pingOrigin.status);
    const byeBig = await apiPost("/api/bye", { "content-type": "application/json" },
      JSON.stringify({ 令牌: tokenInPage, 客户端: "big", pad: "x".repeat(3000) }));
    check("行为7：/api/bye 超过 2KB → 413", byeBig.status === 413, "status=" + byeBig.status);
    const byeNull = await apiPost("/api/bye", { "content-type": "application/json" }, "null");
    check("行为7：/api/bye 请求体 null → 400", byeNull.status === 400, "status=" + byeNull.status);
    const byeGet = await httpReq(port, "GET", "/api/bye");
    check("行为7：GET /api/bye → 405（只收 POST）", byeGet.status === 405, "status=" + byeGet.status);
    /* 超过 2KB 的分块传输路径（无 content-length，走数据累加计数的那条判断） */
    const pingChunked = await new Promise((resolve) => {
      const req = http.request({ host: "127.0.0.1", port, method: "POST", path: "/api/ping",
        headers: { "x-canvas-token": tokenInPage, "x-canvas-client": "chunky", "transfer-encoding": "chunked" }, timeout: 5000, agent: false },
        (res) => { const cs = []; res.on("data", (c) => cs.push(c)); res.on("end", () => resolve({ status: res.statusCode })); });
      req.on("error", (err) => resolve({ error: err.code || String(err) }));
      req.write("x".repeat(1500));
      req.write("x".repeat(1500));
      req.end();
    });
    check("行为7：分块传输超 2KB → 413", pingChunked.status === 413, "status=" + pingChunked.status);
    const stillUp = await httpReq(port, "GET", "/index.html");
    check("行为7：坏请求体之后服务还活着", stillUp.status === 200, "status=" + stillUp.status);
    const okGet = await httpReq(port, "GET", "/index.html");
    check("行为7：响应带 Cache-Control: no-store 和 X-Content-Type-Options: nosniff",
      okGet.headers["cache-control"] === "no-store" && okGet.headers["x-content-type-options"] === "nosniff",
      "cache-control=" + okGet.headers["cache-control"] + " nosniff=" + okGet.headers["x-content-type-options"]);
    /* 路径穿越：哨兵放在系统临时目录（任何项目根之外） */
    const sentinelName = "canvas-notes-sentinel-" + process.pid + ".txt";
    const sentinelPath = path.join(os.tmpdir(), sentinelName);
    const MARKER = "CANVAS-NOTES-TRAVERSAL-SENTINEL-" + Date.now();
    fs.writeFileSync(sentinelPath, MARKER, "utf8");
    try {
      const bs = await httpReq(port, "GET", "/..%5c" + sentinelName);
      check("行为7：穿越 ..%5c 被拒（400/403）", bs.status === 400 || bs.status === 403, "status=" + bs.status);
      const drive = await httpReq(port, "GET", "/C:/windows/win.ini");
      check("行为7：盘符冒号路径被拒（403）", drive.status === 403, "status=" + drive.status);
      const dotdot = await httpReq(port, "GET", "/../" + sentinelName);
      check("行为7：/../ 拿不到根目录外的文件", dotdot.status !== 200 || dotdot.body.indexOf(MARKER) === -1, "status=" + dotdot.status);
      const enc = await httpReq(port, "GET", "/%2e%2e/" + sentinelName);
      check("行为7：编码过的 %2e%2e 拿不到根目录外的文件", enc.status !== 200 || enc.body.indexOf(MARKER) === -1, "status=" + enc.status);
    } finally {
      try { fs.rmSync(sentinelPath, { force: true }); } catch (err) { /* 清理失败不阻塞 */ }
    }
  } finally {
    const stopped = await killTree(proc, "本地服务");
    check("行为7：本地服务进程按树结束", stopped);
    const gone = await pidGone(proc.pid);
    check("行为7：本地服务进程无残留", gone, "PID " + proc.pid);
    const after = await httpReq(port, "GET", "/index.html");
    check("行为7：服务停止后端口不再响应", !!after.error, after.error || "仍然有响应");
  }
}

/* ================================================================
   特制数据组 + 启动器：复制模板到系统临时目录、写特制笔记、改示例页（夹具）、
   跑 sync-index。opts.onlyB：删掉整个 示例页A 笔记目录（清单里有示例页B 的笔记、
   第一张卡那一页没有——badgeGroup 的 keys=null 分支要用真实代码路径验证）
   ================================================================ */
function buildSpecialProject(repoRoot, buildErrs, opts) {
  const tpl = path.join(repoRoot, "assets", "template");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "canvas-notes-special-"));
  tempDirs.push(tmp);
  fs.cpSync(tpl, tmp, { recursive: true });
  const dirA = path.join(tmp, "笔记", "示例页A");
  if (opts && opts.onlyB) {
    /* 变体 B：只留示例页B 的笔记 */
    try { fs.rmSync(dirA, { recursive: true, force: true }); } catch (err) { buildErrs.push("删 笔记/示例页A 失败：" + err.message); }
  } else {
    /* 页面自己的笔记删掉（验证「页面没有自己的笔记时」）；member-list 换成空正文 */
    for (const name of ["页面.md", "member-list.md"]) {
      try { fs.rmSync(path.join(dirA, name), { force: true }); } catch (err) { buildErrs.push("删 " + name + " 失败：" + err.message); }
    }
    const head = (comp, name) => "---\n页面: 示例页A\n组件: " + comp + "\n名称: " + name + "\n路径: 示例页A\n位置: 0, 0 · 100x24\n创建: 2026-12-12 10:00\n修改: 2026-12-12 10:00\n修订: 1\n---\n\n";
    /* aa-approval 按文件名排在 btn-new 前面：角标数字跟着清单顺序走 */
    fs.writeFileSync(path.join(dirA, "aa-approval.md"),
      head("approval-list", "示例页A › 待处理审批") + "待处理审批（空状态）的评审意见：这条笔记用来验证清单按文件名排序、角标数字跟着序号走。\n", "utf8");
    /* 空正文：清单里不出现、不显示角标 */
    fs.writeFileSync(path.join(dirA, "mm-empty.md"),
      "---\n页面: 示例页A\n组件: member-list\n名称: 示例页A › 成员列表\n路径: 示例页A\n位置: 0, 0 · 100x24\n创建: 2026-12-12 10:00\n修改: 2026-12-12 10:00\n修订: 1\n---\n", "utf8");
    /* 失联：页面里没有 ghost-x 这个组件 */
    fs.writeFileSync(path.join(dirA, "zz-missing.md"),
      head("ghost-x", "示例页A › 幽灵组件") + "这篇笔记对应的组件在页面里不存在，应列入失联笔记。\n", "utf8");
    /* 滚动区里的列表行（验证被滚动区裁掉的角标）；带 transform 过渡进场的抽屉
       （验证角标跟随 CSS 过渡）——都挂笔记。页面文件只改这份临时副本 */
    const pageFile = path.join(tmp, "原型", "示例页A.html");
    let html = fs.readFileSync(pageFile, "utf8");
    const rowAnchor = '<div class="list-row">\n      <span class="avatar">秦</span>';
    if (html.indexOf(rowAnchor) === -1) buildErrs.push("示例页A 里没找到最后一个列表行（夹具注入失败）");
    else html = html.replace(rowAnchor, '<div class="list-row" data-note="row-d">\n      <span class="avatar">秦</span>');
    const rowBAnchor = '<div class="list-row">\n      <span class="avatar">周</span>';
    if (html.indexOf(rowBAnchor) === -1) buildErrs.push("示例页A 里没找到第二个列表行（夹具注入失败）");
    else html = html.replace(rowBAnchor, '<div class="list-row" data-note="row-b">\n      <span class="avatar">周</span>');
    const drawerFixture = '<!-- 测试夹具（test-notes.js 特制副本注入）：带 transform 过渡进场的抽屉 -->\n' +
      '<div id="t-drawer" data-note="t-drawer" hidden style="position:fixed;right:12px;top:64px;width:220px;height:140px;background:#fff;border:1px solid #ddd;box-shadow:0 8px 24px rgba(0,0,0,.18);transform:translateX(260px);transition:transform .35s linear;">\n' +
      '  <div style="padding:12px;">抽屉内容（test-notes.js 夹具）</div>\n</div>\n';
    /* ① 配色夹具：整页暗条 / 整页渐变图条（fixed、盖住右缘采样点；hidden 切换会触发
       桥的重上报，画布那边即时换面板配色） */
    const colorFixture = '<!-- 测试夹具（test-notes.js 特制副本注入）：① 配色切换钩子 -->\n' +
      '<div id="np-edge-dark" hidden style="position:fixed;inset:0;background:#141414;color:#e8e6e3;z-index:2147483646"></div>\n' +
      '<div id="np-edge-img" hidden style="position:fixed;inset:0;background:linear-gradient(#dfe6ee,#9fb0c4);z-index:2147483646"></div>\n' +
      '<div id="np-edge-gray80" hidden style="position:fixed;inset:0;background:#808080;z-index:2147483646"></div>\n' +
      '<div id="np-edge-gray99" hidden style="position:fixed;inset:0;background:#999999;z-index:2147483646"></div>\n' +
      '<div id="np-edge-green" hidden style="position:fixed;inset:0;background:#67c23a;z-index:2147483646"></div>\n';
    const scriptAnchor = '<script src="组件/外壳/demo-shell/demo-shell.js"></script>';
    if (html.indexOf(scriptAnchor) === -1) buildErrs.push("示例页A 里没找到脚本锚点（夹具注入失败）");
    else html = html.replace(scriptAnchor, drawerFixture + colorFixture + scriptAnchor);
    try { fs.writeFileSync(pageFile, html, "utf8"); } catch (err) { buildErrs.push("写示例页A 失败：" + err.message); }
    fs.writeFileSync(path.join(dirA, "drawer-x.md"),
      head("t-drawer", "示例页A › 测试抽屉") + "带 transform 过渡进场的抽屉（测试夹具）：验证角标跟着 CSS 过渡走。\n", "utf8");
    fs.writeFileSync(path.join(dirA, "row-b.md"),
      head("row-b", "示例页A › 第二行") + "滚动区里的第二行（测试夹具）：验证两枚半截可见的角标不重叠、各自落在看得见部分的右上角。\n", "utf8");
    fs.writeFileSync(path.join(dirA, "row-d.md"),
      head("row-d", "示例页A › 最后一行") + "滚动区里的最后一行（测试夹具）：验证被滚动区裁掉的角标不画或夹进可视区。\n", "utf8");
  }
  const run = spawnSync(process.execPath, [path.join(repoRoot, "scripts", "sync-index.js"), tmp], { timeout: 120000, encoding: "utf8" });
  if (run.error || run.status !== 0) {
    buildErrs.push("sync-index 失败：" + (run.error ? run.error.message : "退出码 " + run.status + " " + String(run.stderr).slice(0, 200)));
    return { tmp, ok: false };
  }
  return { tmp, ok: true };
}

async function specialProjectChecks(browser, repoRoot, errors) {
  const tpl = path.join(repoRoot, "assets", "template");
  if (!fs.existsSync(tpl)) { skip("特制数据组 / 启动器", "找不到技能模板 assets/template"); return; }
  const buildErrs = [];
  const sp = buildSpecialProject(repoRoot, buildErrs);
  if (!sp.ok) {
    /* 副本构建是脚本自己控制的（复制模板 + 写笔记 + 跑 sync-index），失败就是失败，
       不算跳过 */
    check("特制数据组：副本构建（复制模板 + 写笔记 + sync-index）", false, buildErrs.join("；") || "构建失败");
    check("行为7：启动器真跑", false, "特制副本构建失败");
    return;
  }
  const fr = await openCanvas(browser, sp.tmp, { isFile: false }, { viewport: { width: 1600, height: 900 }, hasTouch: true }, errors);
  if (!fr) { check("特制数据组：打不开副本", false); skip("行为7：启动器真跑", "副本打不开"); return; }
  const page = fr.page;
  try {
    /* 不清消息：清单 / 角标数据在卡片首次加载时就发，resolved 要从加载起就记录 */
    const card = await page.evaluate(JS.firstPageCard);
    if (!card) { check("特制数据组：副本里没有原型卡", false); return; }
    await page.evaluate(JS.centerCard, { id: card.id, z: 0.5 });
    check("特制副本：卡片加载", await waitFor(page, (p) => p.evaluate(JS.cardReady, card.id), 15000));
    await waitFor(page, (p) => p.evaluate(JS.bridgeUp, card.id), 15000);
    await sleep(600);
    const pageName = path.basename(card.file).replace(/\.html$/i, "");
    const entries = await page.evaluate((pg) => ((window.画布笔记清单 || {}).页面 || {})[pg] || [], pageName);
    const keys = entries.map((e) => e && e.组件);
    const files = entries.map((e) => e && e.文件);
    /* 清单按文件名排序（aa-approval < btn-new < drawer-x < mm-empty(空正文不进) <
       row-d < shell < zz-missing；页面.md 已删）；成员齐全、空正文不进、没有 @page */
    check("特制数据：清单按文件名排序、空笔记不进清单",
      JSON.stringify(files) === JSON.stringify([...files].sort()) &&
      ["approval-list", "btn-new", "t-drawer", "row-b", "row-d", "shell", "ghost-x"].every((k) => keys.indexOf(k) >= 0) &&
      keys.indexOf("member-list") === -1 && keys.indexOf("@page") === -1,
      JSON.stringify(keys));
    const ps = await page.evaluate((id) => {
      const all = window.画布笔记 ? window.画布笔记.badges() : [];
      return { badges: all.filter((b) => b.card === id).map((b) => ({ key: b.key, text: b.n, card: b.card, visible: b.visible })) };
    }, card.id);
    const get = (k) => ps && ps.badges.find((b) => b.key === k);
    /* 角标数字跟清单顺序走：每条可解析的条目，角标数字 = 它在清单数组里的序号 + 1。
       没画出来的角标（默认隐藏的弹窗这类未渲染组件）不算失败——它们本来就不显示 */
    let numOk = true, numDetail = "";
    entries.forEach((en, i) => {
      const k = en && en.组件;
      if (!k || k === "@page" || k === "ghost-x") return;
      const b = ps && ps.badges.find((x) => x.key === k);
      if (!b) return;
      if (b.text !== String(i + 1)) { numOk = false; numDetail += k + "=" + b.text + "(期望" + (i + 1) + ") "; }
    });
    check("特制数据：角标数字跟清单顺序走（每条 = 序号 + 1）", numOk,
      numDetail || (ps ? JSON.stringify(ps.badges.map((b) => b.key + "=" + b.text)) : "没有角标"));
    check("特制数据：空笔记不显示角标（member-list）", !get("member-list"));
    check("特制数据：页面没有自己的笔记时没有页面（@page）角标", !get("@page"));
    /* 失联笔记列在面板底部：双击选中整页 */
    const pt = await pagePoint(page, card.id, 720, 60);
    await dblclickAt(page, pt.x, pt.y);
    await sleep(400);
    const pv = await page.evaluate(JS.panelView);
    check("特制数据：页面没有 @page 笔记时整层显示占位", pv.bodyText.indexOf("这一层还没有笔记") >= 0);
    if (pv.foot.indexOf("幽灵组件") === -1) {
      await sleep(900);
      const pt2 = await pagePoint(page, card.id, 720, 60);
      await dblclickAt(page, pt2.x, pt2.y);
      await sleep(700);
    }
    const pv2 = await page.evaluate(JS.panelView);
    check("特制数据：失联笔记列在面板底部", pv2.foot.indexOf("幽灵组件") >= 0,
      "foot=" + JSON.stringify(pv2.foot.slice(0, 120)));
    const resolvedA = await page.evaluate((pg) => (window.__resolvedByPage || {})[pg] || null, pageName);
    check("特制数据：canvas-notes-resolved 报了缺失（missing 含 ghost-x）",
      !!resolvedA && Array.isArray(resolvedA.missing) && resolvedA.missing.indexOf("ghost-x") >= 0,
      JSON.stringify(resolvedA));

    /* —— 夹具组：滚动区裁剪 / 角标不死的区 / 跟随过渡（按 画布桥.js 落地的实现判）—— */
    await clippedBadgeChecks(page, fr.cdp, card.id, sp.tmp);

    /* —— 畸形几何消息被过滤且画布不报错：非有限数 / 非数组 / 类型不对 / 颜色串
       不合规 / 坐标超出范围都被丢弃；角标超过 500 个只收 500 —— */
    {
      const errBefore = errors.length;
      await frameEval(page, card.id, () => {
        const post = (d) => parent.postMessage(d, "*");
        post({ type: "canvas-notes-geometry", rect: { x: NaN, y: 1, w: 10, h: 10 }, badges: [] });
        post({ type: "canvas-notes-geometry", rect: { x: "a", y: 1, w: 10, h: 10 }, badges: {} });
        post({ type: "canvas-notes-geometry", badges: [{ key: "bad-inf", x: Infinity, y: 0 }] });
        post({ type: "canvas-notes-geometry", badges: [{ key: "bad-big", x: 2e5, y: 0 }] });
        post({ type: "canvas-notes-geometry", badges: [], bg: "red", fg: "rgb(1, 2)" });
        post({ type: "canvas-notes-geometry", badges: [], fg: "rgba(0, 0, 0, 1.5)" });
        const many = [];
        for (let i = 0; i < 501; i += 1) many.push({ key: "flood-" + i, x: 20 + (i % 50) * 2, y: 20 + Math.floor(i / 50) * 2 });
        post({ type: "canvas-notes-geometry", badges: many });
        return true;
      });
      await sleep(600);
      const flood = await page.evaluate((id) => {
        const arr = (window.画布笔记 ? window.画布笔记.badges() : []).filter((b) => b.card === id);
        return { n: arr.length, bad: arr.some((b) => b.key === "bad-inf" || b.key === "bad-big") };
      }, card.id);
      check("夹具：畸形几何消息被过滤、画布不报错（非有限数 / 非数组 / 类型不对 / 坏颜色 / 超范围坐标）",
        errors.length === errBefore && !flood.bad && flood.n === 500,
        "pageErrors " + errBefore + "→" + errors.length + " 收到角标 " + flood.n + "（上限 500）含坏角标=" + flood.bad);
      /* 恢复：清掉选中再双击整页，让页面重报真实几何，冲掉 flood 角标 */
      const bpF = await page.evaluate(JS.blankPoint);
      if (bpF) { await page.mouse.click(bpF.x, bpF.y); await sleep(350); }
      const recP = await pagePoint(page, card.id, 720, 60);
      await dblclickAt(page, recP.x, recP.y);
      await sleep(700);
    }

    /* —— ① 配色夹具：右缘整页暗条 → 深底浅字；整页渐变图条 → 取不到 → 白底深字；
       前景背景对比度都要 ≥ 4.5（先双击选中整页把面板打开）—— */
    let colPt = await pagePoint(page, card.id, 720, 60);
    await dblclickAt(page, colPt.x, colPt.y);
    await sleep(400);
    const colCheck = async (showId, hideId, expect) => {
      await frameEval(page, card.id, (arg) => {
        const a = document.getElementById(arg.show);
        const b = document.getElementById(arg.hide);
        if (a) a.hidden = false;
        if (b) b.hidden = true;
        return true;
      }, { show: showId, hide: hideId });
      await sleep(800);
      const dec = await page.evaluate(JS.decorState);
      const bg = parseRgbColor(dec.panelStyleBg), fg = parseRgbColor(dec.panelFg);
      const ratio = bg && fg ? contrastRatioOf(bg, fg) : 0;
      const lb = bg ? relLumOf(bg) : -1, lf = fg ? relLumOf(fg) : -1;
      const ok = expect === "dark"
        ? !!bg && !!fg && lb <= 0.3 && lf >= 0.6 && ratio >= 4.5
        : !!bg && !!fg && bg.r >= 250 && bg.g >= 250 && bg.b >= 250 && ratio >= 4.5;
      check("① 配色：" + (expect === "dark" ? "右缘是深色 → 面板深底浅字" : "右缘是渐变图 → 取不到 → 默认白底深字"),
        ok, "bg=" + dec.panelStyleBg + " fg=" + dec.panelFg + " 对比=" + ratio.toFixed(1));
    };
    await colCheck("np-edge-dark", "np-edge-img", "dark");
    await colCheck("np-edge-img", "np-edge-dark", "white");
    await frameEval(page, card.id, () => {
      const a = document.getElementById("np-edge-dark");
      const b = document.getElementById("np-edge-img");
      if (a) a.hidden = true;
      if (b) b.hidden = true;
      return true;
    });
    await sleep(400);
    /* —— 兜底分支：中灰 / 中绿底色上「页面字色对比不够 → 兜底」。把 body 字色设成
       和底色同色（对比 1:1，必然不够）→ 兜底链（软兜底 + 纯黑 / 纯白）必须给出
       对比度 ≥ 4.5 的字色。底色 #808080 / #999999 / #67c23a 各一条 —— */
    for (const cc of [
      ["np-edge-gray80", "rgb(128, 128, 128)", [128, 128, 128]],
      ["np-edge-gray99", "rgb(153, 153, 153)", [153, 153, 153]],
      ["np-edge-green", "rgb(103, 194, 58)", [103, 194, 58]],
    ]) {
      await frameEval(page, card.id, (arg) => {
        const el = document.getElementById(arg.id);
        if (el) el.hidden = false;
        document.body.style.color = arg.fg;   /* 页面字色 = 底色：必走兜底 */
        return true;
      }, { id: cc[0], fg: cc[1] });
      await sleep(800);
      const decC = await page.evaluate(JS.decorState);
      const bgC = parseRgbColor(decC.panelStyleBg), fgC = parseRgbColor(decC.panelFg);
      const ratioC = bgC && fgC ? contrastRatioOf(bgC, fgC) : 0;
      const bgHit = !!bgC && bgC.r === cc[2][0] && bgC.g === cc[2][1] && bgC.b === cc[2][2];
      check("① 配色：底色 " + cc[1] + "（页面字色对比不够 → 兜底）→ 面板字色对比 ≥ 4.5",
        bgHit && ratioC >= 4.5, "bg=" + decC.panelStyleBg + " fg=" + decC.panelFg + " 对比=" + ratioC.toFixed(2));
      await frameEval(page, card.id, (id2) => { const el = document.getElementById(id2); if (el) el.hidden = true; return true; }, cc[0]);
    }
    await frameEval(page, card.id, () => { document.body.style.color = ""; return true; });
    await sleep(400);

    /* —— 变体 B：删掉示例页A 的笔记目录（清单里只剩示例页B），第一张卡那一页没有笔记——
       badgeGroup 的 keys=null 跳过分支要用真实代码路径走到，不能只有「清单为空」的形态 —— */
    await keysNullBadgeChecks(browser, repoRoot, errors);
  } finally {
    await closeFrame(fr);
  }

  /* —— 行为 7：启动器（临时副本上真跑）——
     主形式 .vbs（launcher.wscriptAvailable() 判定）：后台运行、无命令窗、服务的地址在
     日志文件里、自动打开浏览器（测试用 CANVAS_NO_BROWSER=1 关掉，配 CANVAS_AUTO_EXIT=1
     启用「关标签自动退出」）；WScript 不可用的机器回退 .bat（cmd /c 真跑——.bat 同样
     带 --open，关掉浏览器标签服务也会自动退出；关窗即停）。
     所有真跑都带 CANVAS_NO_MSGBOX=1：服务非 0 退出时桌面会真弹对话框，测试不能弹。 */
  const useVbs = launcher.wscriptAvailable();
  const launcherExt = useVbs ? ".vbs" : ".bat";
  const launcherPath = path.join(sp.tmp, path.basename(sp.tmp) + launcherExt);
  if (!fs.existsSync(launcherPath)) { check("行为7：启动器已生成（<文件夹名>" + launcherExt + "）", false, launcherPath); return; }
  check("行为7：启动器已生成（<文件夹名>" + launcherExt + "，主形式按 WScript 可用性选）", true, path.basename(launcherPath));
  /* 服务日志用临时目录里的私有路径（CANVAS_SERVICE_LOG 传给 .vbs/.bat → 本地服务）：
     不删、不读共享的 %TEMP%\canvas-prototype-service.log（别的实例可能在用） */
  const svcLog = path.join(os.tmpdir(), "canvas-prototype-service-" + path.basename(sp.tmp) + ".log");
  const svcJs = path.join(sp.tmp, "资源", "本地服务.js");
  /* 清理判定的纯函数 sweepDecisions（本地服务.js 导出）：进程内覆盖「睡眠补偿」——
     睡过的那段时间不算失联（时间戳补回睡眠时长后，所有客户端都视为新鲜）；
     不睡时超宽限的照常删；从没有客户端时退出码 2。 */
  {
    const { sweepDecisions } = require(path.join(sp.tmp, "资源", "本地服务.js"));
    const now = Date.now();
    const timing = { graceMs: 300000, byeGraceMs: 5000, startGraceMs: 60000, sweepMs: 5000, everHadClient: true, startedAt: now - 610000 };
    /* 睡过 600 秒：客户端在睡前 1 秒报活 → 补回时长后相当于刚报活 */
    const d1 = sweepDecisions(now, now - 600000, [{ id: "a", last: now - 1000, bye: null }], timing);
    check("行为7：sweepDecisions 睡眠补偿（睡过不算失联）",
      d1.slept === true && !d1.removeIds.includes("a") && !d1.shouldExit,
      "slept=" + d1.slept + " removeIds=" + JSON.stringify(d1.removeIds));
    /* 不睡：超宽限的 b 删掉，新鲜的 f 留下（一个不剩 + 有过客户端时按设计要退出，
       所以断言里必须还有一个活着的客户端，不能只放一个超宽限的） */
    const d2 = sweepDecisions(now, now - 1000,
      [{ id: "b", last: now - 400000, bye: null }, { id: "f", last: now - 200, bye: null }], timing);
    check("行为7：sweepDecisions 不睡时超宽限照常删（新鲜的留下、不退出）",
      d2.removeIds.includes("b") && !d2.removeIds.includes("f") && !d2.shouldExit,
      "removeIds=" + JSON.stringify(d2.removeIds) + " shouldExit=" + d2.shouldExit);
    /* 收到 bye 6 秒前、告别宽限 5 秒：到点删除 */
    const d3 = sweepDecisions(now, now - 1000, [{ id: "c", last: now, bye: now - 6000 }],
      { graceMs: 300000, byeGraceMs: 5000, startGraceMs: 60000, sweepMs: 5000, everHadClient: true, startedAt: now - 610000 });
    check("行为7：sweepDecisions 告别宽限到点删除", d3.removeIds.includes("c"),
      "removeIds=" + JSON.stringify(d3.removeIds));
    /* 从没有客户端、超过启动宽限 → 退出码 2 */
    const d4 = sweepDecisions(now, now - 1000, [], { graceMs: 300000, byeGraceMs: 5000, startGraceMs: 60000, sweepMs: 5000, everHadClient: false, startedAt: now - 70000 });
    check("行为7：sweepDecisions 从没有客户端 → 退出码 2", d4.shouldExit === true && d4.exitCode === 2,
      "exitCode=" + d4.exitCode);
  }
  fs.rmSync(svcLog, { force: true });
  const launchEnv = {
    ...process.env,
    CANVAS_NO_BROWSER: "1",
    CANVAS_AUTO_EXIT: "1",
    CANVAS_NO_MSGBOX: "1",
    CANVAS_PING_MS: "300",
    CANVAS_SWEEP_MS: "50",
    CANVAS_BYE_GRACE_MS: "2000",
    CANVAS_GRACE_MS: "8000",   /* 调短：个别 bye 在 headless 下被丢弃时，僵尸客户端也能在窗口内被宽限清扫 */
    CANVAS_START_GRACE_MS: "120000",
    CANVAS_SERVICE_LOG: svcLog,
  };
  const proc = useVbs
    ? spawn("wscript.exe", [launcherPath], { cwd: sp.tmp, env: launchEnv, stdio: "ignore" })
    : spawn("cmd.exe", ["/c", launcherPath], { cwd: sp.tmp, env: launchEnv, stdio: ["ignore", "pipe", "pipe"] });
  trackChild(proc, "启动器");
  let out = "";
  if (!useVbs) {
    proc.stdout.on("data", (d) => { out += d; });
    proc.stderr.on("data", (d) => { out += d; });
  }
  let port = null;
  const t0 = Date.now();
  while (Date.now() - t0 < 15000 && port === null) {
    if (useVbs) {
      /* .vbs 后台运行没有 stdout：地址在服务日志的最后一行 */
      try {
        const log = fs.readFileSync(svcLog, "utf8");
        const all = [...log.matchAll(/127\.0\.0\.1:(\d+)/g)];
        if (all.length) port = all[all.length - 1][1];
      } catch (err) { /* 日志还没出现，继续等 */ }
    } else {
      port = portFromStdout(out);
    }
    if (port === null) await sleep(200);
  }
  if (port === null) {
    check("行为7：双击启动器能起服务", false, useVbs ? "日志里没有地址：" + svcLog : String(out).slice(0, 160));
    await killTree(proc, "启动器");
    return;
  }
  check("行为7：双击启动器能起服务" + (useVbs ? "（后台运行，地址来自日志文件）" : "（CANVAS_NO_BROWSER=1，不弹浏览器）"), true, "端口 " + port);
  /* wscript 的子 node 服务进程：按父进程 ID 找（不枚举机器上所有命令行含「本地服务」的
     node——用户自己开着服务时会误报）。找到后顺带用于「无残留」断言。 */
  const childPs = spawnSync("powershell", ["-NoProfile", "-Command",
    "Get-CimInstance Win32_Process -Filter \"ParentProcessId = " + proc.pid + "\" | " +
    "Where-Object { $_.Name -eq 'node.exe' } | Select-Object -ExpandProperty ProcessId"],
    { encoding: "utf8", timeout: 30000 });
  const childNodePid = Number(String(childPs.stdout || "").trim().split(/\r?\n/).filter(Boolean)[0]) || null;
  try {
    const resp = await httpReq(port, "GET", "/index.html");
    if (resp.status !== 200) {
      check("行为7：启动器起的服务请求成功", false, "status=" + resp.status + " " + (resp.error || ""));
      return;
    }
    check("行为7：启动器起的服务请求成功", true, "status=200");
    /* 注入判定：画布 index.html 只注入配置（页面自己引用了 服务客户端.js） */
    check("行为7：index.html 注入 window.画布本地服务（令牌 + 心跳毫秒）",
      resp.body.indexOf("window.画布本地服务") >= 0 && resp.body.indexOf("令牌") >= 0 && resp.body.indexOf("心跳毫秒") >= 0,
      "注入片段在 " + resp.body.indexOf("window.画布本地服务"));
    if (useVbs) {
      /* 无命令窗证明：wscript 自己 + 它的子 node（按父进程 ID 找）MainWindowHandle 全 0。
         只查到 wscript 一行不算通过——必须查到子进程 node 那一行。 */
      const psScript =
        "$w = (Get-Process -Id " + proc.pid + " -ErrorAction SilentlyContinue).MainWindowHandle; " +
        "$n = if (" + (childNodePid || 0) + ") { (Get-Process -Id " + (childNodePid || 0) + " -ErrorAction SilentlyContinue).MainWindowHandle } else { 'gone' }; " +
        "\"wscript=$w\"; \"node=" + "$n\"";
      const q = spawnSync("powershell", ["-NoProfile", "-Command", psScript], { encoding: "utf8", timeout: 30000 });
      const rows = String(q.stdout || "").split(/\r?\n/).filter((l) => l.includes("="));
      const nodeRow = rows.find((l) => l.startsWith("node="));
      const hidden = rows.some((l) => l.startsWith("wscript=")) && !!nodeRow && nodeRow.endsWith("=0") &&
        rows.every((l) => l.split("=")[1] === "0");
      check("行为7：后台运行无命令窗（wscript 和它的子 node 的 MainWindowHandle 全 0）", hidden,
        rows.join(" ") || "没查到进程");
    }
  /* —— 顶层文档客户端：画布标签 + 原型页标签 ——
     原型页 HTML 也被注入（报活配置 + <script src="/资源/服务客户端.js">，绝对路径）。
     断言：关掉画布标签后服务不退出（原型页标签还在报活；同时证明卡片 iframe 不算
     客户端——它们没被注入，画布标签的 bye 过了告别宽限就被清掉，若 iframe 算客户端
     服务就退不掉）；刷新竞态（清理 50ms / 告别宽限 2s / 心跳 300ms，连刷 30 次）；
     全关之后进程树退出，wscript 退出码 0，wscript 和子 node 两个 PID 都不在。 */
  const leavePage = async (p) => {
    await p.goto("about:blank", { waitUntil: "load", timeout: 15000 }).catch(() => {});
    await p.close().catch(() => {});
  };
  const protoUrl = "/%E5%8E%9F%E5%9E%8B/%E7%A4%BA%E4%BE%8B%E9%A1%B5A.html";
  const protoResp = await httpReq(port, "GET", protoUrl);
  check("行为7：原型页 HTML 也注入报活配置和服务客户端引用",
    protoResp.status === 200 && protoResp.body.indexOf("window.画布本地服务") >= 0 &&
    protoResp.body.indexOf('src="/资源/服务客户端.js"') >= 0,
    "status=" + protoResp.status);
  /* sec-fetch-dest 注入判定（带请求头的 GET）：只有顶层文档（document / 无此头的老浏览器）
     注入；iframe / embed / object 不注入（卡片 iframe 不算客户端） */
  const hdrGet = (reqPath, headers) => new Promise((resolve) => {
    const req = http.request({ host: "127.0.0.1", port, method: "GET", path: reqPath, headers, timeout: 5000, agent: false },
      (res) => { const cs = []; res.on("data", (c) => cs.push(c)); res.on("end", () => resolve({ status: res.statusCode, body: Buffer.concat(cs).toString("utf8") })); });
    req.on("error", (err) => resolve({ error: err.code || String(err) }));
    req.end();
  });
  for (const [dest, wantInject] of [["iframe", false], ["embed", false], ["object", false], ["document", true], ["(无此头)", true]]) {
    const hh = dest === "(无此头)" ? {} : { "sec-fetch-dest": dest };
    const r = await hdrGet(protoUrl, hh);
    const has = r.body.indexOf("window.画布本地服务") >= 0;
    check("行为7：sec-fetch-dest=" + dest + " → " + (wantInject ? "注入" : "不注入"), has === wantInject,
      "status=" + r.status + " 注入=" + has);
  }
  const idxUpper = await hdrGet("/INDEX.HTML", {});
  check("行为7：/INDEX.HTML（大小写不敏感）也注入", idxUpper.body.indexOf("window.画布本地服务") >= 0,
    "status=" + idxUpper.status);
  let wscriptExitCode = null;
  proc.on("exit", (code) => { wscriptExitCode = code; });
  const canvasTab = await browser.newPage();
  let canvasUp = false;
  try {
    await canvasTab.goto("http://127.0.0.1:" + port + "/index.html", { waitUntil: "load", timeout: 20000 });
    canvasUp = true;
  } catch (err) { /* 打不开就跳过标签行为判定 */ }
  const protoTab = await browser.newPage();
  let protoUp = false;
  try {
    await protoTab.goto("http://127.0.0.1:" + port + protoUrl, { waitUntil: "load", timeout: 20000 });
    protoUp = true;
  } catch (err) { /* 打不开就跳过标签行为判定 */ }
  await sleep(1600);   /* 两个客户端都报过活 */
  if (canvasUp) {
    await leavePage(canvasTab);
    let stillAlive = true;
    const tAlive = Date.now();
    while (Date.now() - tAlive < 9000) {
      if (await pidGone(proc.pid)) { stillAlive = false; break; }
      const probe = await httpReq(port, "GET", "/index.html");
      if (probe.error) { stillAlive = false; break; }
      await sleep(300);
    }
    check("行为7：关掉画布标签（原型页标签还开着）服务不退出；卡片 iframe 不算客户端", stillAlive,
      stillAlive ? "服务持续 9 秒在" : "服务提前退了");
  } else {
    skip("行为7：关掉画布标签服务不退出（原型页标签还开着）", "画布标签打不开");
  }
  if (protoUp) {
    let reloads = 0;
    for (let i = 0; i < 30; i += 1) {
      await protoTab.reload({ waitUntil: "load", timeout: 20000 });
      reloads += 1;
      await sleep(350);   /* 新页面立即报活 fired on load */
    }
    const raceAlive = (await pidGone(proc.pid) === false) && (await httpReq(port, "GET", "/index.html")).status === 200;
    check("行为7：刷新竞态（连刷 " + reloads + " 次，清理 50ms / 告别宽限 2s / 心跳 300ms）服务不退",
      raceAlive, raceAlive ? "30 次刷新后服务仍在" : "服务退了");
    await leavePage(protoTab);
  } else {
    skip("行为7：刷新竞态", "原型页标签打不开");
  }
  /* 全关之后：wscript 退出码 0；wscript 和子 node 两个 PID 都不在；端口不再响应。
     30 秒窗口：bye 是页面卸载时的 sendBeacon，浏览器销毁重页面（P1 61 卡 / 全内联大页）
     时可能晚到，窗口按「告别宽限 + 清理 + 销毁余量」留足；
     消息出现（服务决定退出）→ 进程 3 秒内退出（unref 兜底）→ wscript 收尾。 */
  const tExit = Date.now();
  let sawStopMsg = false;
  let exited = false;
  while (Date.now() - tExit < 30000) {
    if (wscriptExitCode !== null) { exited = true; break; }
    try {
      if (fs.readFileSync(svcLog, "utf8").includes("本地服务自动停止")) { sawStopMsg = true; break; }
    } catch (err) { /* 日志还没出现，继续等 */ }
    await sleep(250);
  }
  /* 消息出现（服务决定退出）→ 等进程树消失（unref 兜底 3 秒，等 6 秒） */
  if (sawStopMsg) {
    const tg = Date.now();
    while (!(await pidGone(proc.pid)) && Date.now() - tg < 6000) await sleep(200);
  }
  if (await pidGone(proc.pid)) exited = true;
  check("行为7：全关之后服务进程树自动退出（30 秒窗口，退出码 0）", exited,
    exited ? "用时约 " + (Date.now() - tExit) + "ms，自动停止消息=" + sawStopMsg : "没退出");
  /* 进程消失后，'exit' 事件可能晚到：最多再等 2 秒拿退出码再断言 */
  const tCode = Date.now();
  while (wscriptExitCode === null && Date.now() - tCode < 2000) await sleep(100);
  check("行为7：wscript 退出码 0", wscriptExitCode === 0, "退出码 " + wscriptExitCode);
  if (useVbs && childNodePid) {
    const nodeGone = await pidGone(childNodePid);
    check("行为7：子 node 进程也无残留", nodeGone, "node PID " + childNodePid);
  } else {
    skip("行为7：子 node 进程无残留", useVbs ? "没找到子 node 进程" : ".bat 回退机器：子进程结构不同，跳过");
  }
  const afterExit = await httpReq(port, "GET", "/index.html");
  check("行为7：自动退出后端口不再响应", !!afterExit.error, afterExit.error || "仍然有响应");

  /* —— 提示条：页面开着、服务没了 → 下一次报活失败时页面顶部出现提示（不挡操作）——
     起第二个实例（心跳 300ms、清理 200ms），页面开着把服务进程树杀掉，轮询页面 DOM。
     「页面不可见时不显示」无法自动化（Playwright 不能把页面置为隐藏），如实说明不测。 */
  {
    fs.rmSync(svcLog, { force: true });
    const proc2 = useVbs
      ? spawn("wscript.exe", [launcherPath], { cwd: sp.tmp, env: { ...launchEnv, CANVAS_PING_MS: "300", CANVAS_SWEEP_MS: "200", CANVAS_START_GRACE_MS: "120000" }, stdio: "ignore" })
      : spawn("cmd.exe", ["/c", launcherPath], { cwd: sp.tmp, env: { ...launchEnv, CANVAS_PING_MS: "300", CANVAS_SWEEP_MS: "200", CANVAS_START_GRACE_MS: "120000" }, stdio: ["ignore", "pipe", "pipe"] });
    trackChild(proc2, "启动器（提示条）");
    let out2 = "";
    if (!useVbs) {
      proc2.stdout.on("data", (d) => { out2 += d; });
      proc2.stderr.on("data", (d) => { out2 += d; });
    }
    let port2 = null;
    const t2 = Date.now();
    while (Date.now() - t2 < 15000 && port2 === null) {
      if (useVbs) {
        try {
          const log = fs.readFileSync(svcLog, "utf8");
          const all = [...log.matchAll(/127\.0\.0\.1:(\d+)/g)];
          if (all.length) port2 = all[all.length - 1][1];
        } catch (err) { /* 等日志 */ }
      } else {
        port2 = portFromStdout(out2);
      }
      if (port2 === null) await sleep(200);
    }
    if (port2 === null) { check("行为7：提示条（第二个实例起服务）", false, "没起来"); return; }
    const bannerPage = await browser.newPage();
    let bannerUp = false;
    try {
      await bannerPage.goto("http://127.0.0.1:" + port2 + "/index.html", { waitUntil: "load", timeout: 20000 });
      bannerUp = true;
    } catch (err) { /* 打不开 */ }
    if (bannerUp) {
      await sleep(1200);   /* 报活成功，此时不应有提示 */
      const beforeShown = await bannerPage.evaluate(() => document.body.innerText.indexOf("本地服务已停止") >= 0);
      check("行为7：提示条——服务活着时不显示", beforeShown === false, "before=" + beforeShown);
      await killTree(proc2, "启动器（提示条）");   /* 服务被结束，页面还开着 */
      let shown = false;
      const t3 = Date.now();
      while (Date.now() - t3 < 8000 && !shown) {
        shown = await bannerPage.evaluate(() => document.body.innerText.indexOf("本地服务已停止") >= 0).catch(() => false);
        await sleep(200);
      }
      check("行为7：提示条——服务被结束后下一次报活失败，页面顶部出现提示（不挡操作）", shown,
        shown ? "提示已出现" : "8 秒内没出现");
      /* pointer-events 必须是 none（提示条不挡操作） */
      const pe = await bannerPage.evaluate(() => {
        const el = [...document.querySelectorAll("div")].find((d) => d.textContent.indexOf("本地服务已停止") >= 0);
        return el ? getComputedStyle(el).pointerEvents : "未找到元素";
      }).catch(() => "查询失败");
      check("行为7：提示条 pointer-events=none", pe === "none", "pointer-events=" + pe);
      /* 报活恢复就收起：在同一个端口上再起一个本地服务（令牌不同会回 403，
         但只要 fetch 有响应就算「服务在」）→ 提示条收起 */
      const svc2 = spawn(process.execPath, [svcJs, "--port", String(port2), "--no-browser"], { cwd: sp.tmp, stdio: "ignore" });
      trackChild(svc2, "恢复用本地服务");
      let hidden = false;
      const t4 = Date.now();
      while (Date.now() - t4 < 8000 && !hidden) {
        hidden = await bannerPage.evaluate(() => document.body.innerText.indexOf("本地服务已停止") < 0).catch(() => false);
        await sleep(300);
      }
      check("行为7：提示条——报活恢复后收起（同端口新服务，令牌不同也算服务在）", hidden,
        hidden ? "提示已收起" : "8 秒内没收起");
      await killTree(svc2, "恢复用本地服务");
      await bannerPage.close().catch(() => {});
    } else {
      check("行为7：提示条（第二个实例起服务）", false, "没起来");
    }
    await killTree(proc2, "启动器（提示条）");
  }

  /* —— 从来没有出现过客户端（浏览器没自动打开 / 页面没加载）→ 启动宽限到了以退出码 2
     退出；启动器日志给出手动命令和日志位置（不含地址——共享日志跨项目跨次不可靠，
     且退出码 2 时服务已退出，地址本来就打不开）。只测 .vbs 主形式（.bat 回退没有
     自动退出逻辑）。 —— */
  if (useVbs) {
    const launcherLog = path.join(os.tmpdir(), "canvas-prototype-launcher.log");
    fs.rmSync(launcherLog, { force: true });
    const proc3 = spawn("wscript.exe", [launcherPath], {
      cwd: sp.tmp,
      env: {
        ...launchEnv,
        CANVAS_START_GRACE_MS: "4000",
        CANVAS_SWEEP_MS: "500",
        CANVAS_PING_MS: "1000",
        CANVAS_GRACE_MS: "100000",
      },
      stdio: "ignore",
    });
    trackChild(proc3, "启动器（无客户端）");
    let exitCode2 = null;
    proc3.on("exit", (code) => { exitCode2 = code; });
    const t2 = Date.now();
    while (Date.now() - t2 < 20000 && exitCode2 === null) await sleep(300);
    check("行为7：从未有客户端时以退出码 2 退出（浏览器没打开的场景）", exitCode2 === 2,
      "退出码 " + exitCode2);
    let ltext = "";
    try { ltext = fs.readFileSync(launcherLog, "utf16le"); } catch (err) { /* 没写出来 */ }
    check("行为7：退出码 2 的提示有手动命令和日志位置、不含地址",
      ltext.includes("手动运行") && ltext.includes("详细日志") && ltext.indexOf("这次的服务地址") === -1,
      JSON.stringify(ltext.replace(/\r/g, "").slice(0, 220)));
  }
  if (useVbs) return;
  /* —— 回退 .bat 的机器：按旧版行为收尾（cmd /c 真跑 → 按树结束 → 无残留）—— */
  const killed = await killTree(proc, "启动器");
  check("行为7：启动器进程树结束（taskkill /T /F）", killed);
  const gone = await pidGone(proc.pid);
  check("行为7：启动器无残留进程", gone, "PID " + proc.pid);
  const after = await httpReq(port, "GET", "/index.html");
  check("行为7：启动器的服务停止后端口不再响应", !!after.error, after.error || "仍然有响应");
  } catch (err) {
    /* 任何一步异常都要把进程树清掉，不让后台服务残留 */
    check("行为7：启动器真跑异常", false, String((err && err.message) || err));
  } finally {
    if (await pidGone(proc.pid) === false) await killTree(proc, "启动器");
  }
}

/* ================================================================
   触屏场景
   ================================================================ */
async function touchScenario(browser, root, opts, ctxOpts, errors, mobileMode) {
  const fr = await openCanvas(browser, root, opts, ctxOpts, errors);
  if (!fr) { check("启动：画布能打开", false); return; }
  const page = fr.page;
  const cdp = fr.cdp;
  try {
    check("启动：引擎 / 笔记区 / 渲染器就绪", await waitFor(page, (p) => p.evaluate(JS.boot), 10000));
    const hasManifest = await page.evaluate(JS.manifest);
    if (!hasManifest) skip("启动：笔记清单已加载", "项目没有笔记清单或清单为空");
    await page.evaluate(JS.parentRecord);
    const card = await page.evaluate(JS.firstPageCard);
    if (!card) { check("启动：至少一张原型卡", false); return; }
    await page.evaluate(JS.centerCard, { id: card.id, z: mobileMode ? 0.35 : 0.5 });
    check("懒加载：卡片加载完成", await waitFor(page, (p) => p.evaluate(JS.cardReady, card.id), 15000));
  await waitFor(page, (p) => p.evaluate(JS.bridgeUp, card.id), 15000);
    await sleep(400);
    let pt = await pagePoint(page, card.id, 720, 60);

    /* 双击轻点：选中整页 + 按页+面板取景 */
    await dblTap(page, cdp, pt.x, pt.y);
    const fit = await page.evaluate(JS.expectedFit, { id: card.id, aside: 400 });
    const zoom = await readZoom(page);
    const pv = await page.evaluate(JS.panelView);
    check("触屏：双击轻点选中整页并按「页+面板」取景",
      (await selKey(page)) === "@page" && near(zoom, Math.min(fit, 8), 0.002) && pv && !pv.hidden && pv.inView,
      "zoom=" + zoom.toFixed(4) + " 期望=" + fit.toFixed(4));
    check("触屏：轻点双击后发 canvas-dblclick（画布聚焦）", await page.evaluate(() =>
      (window.__msgs || []).some((m) => m.type === "canvas-dblclick")));

    if (!mobileMode) {
      await page.evaluate(() => { window.__msgs = []; });
      const zA = await readZoom(page);
      pt = await pagePoint(page, card.id, 720, 60);
      await dblTap(page, cdp, pt.x, pt.y);
      const zB = await readZoom(page);
      check("触屏：再双击轻点进到下一层、不放大、不发 canvas-dblclick", (await selKey(page)) !== "@page" &&
        near(zA, zB, 0.002) && !(await page.evaluate(() => (window.__msgs || []).some((m) => m.type === "canvas-dblclick"))));
    }

    /* 单指拖动（非滚动区落点）→ 取消（拖动 / 捏合会挪视图：每次重算双击点） */
    pt = await pagePoint(page, card.id, 720, 60);
    await dblTap(page, cdp, pt.x, pt.y);
    const dp = await pagePoint(page, card.id, 720, 26);
    await fingerDrag(cdp, dp.x, dp.y, 120, 16, 8);
    check("触屏：开始单指拖动画布取消选中", (await selKey(page)) === null);

    /* 双指捏合 → 取消 */
    pt = await pagePoint(page, card.id, 720, 60);
    await dblTap(page, cdp, pt.x, pt.y);
    const cp = await pagePoint(page, card.id, 700, 120);
    await pinch(cdp, cp.x, cp.y, 1.7, 6);
    check("触屏：双指捏合取消选中", (await selKey(page)) === null);

    /* 点空白（轻点）取消 */
    await page.evaluate(JS.centerCard, { id: card.id, z: mobileMode ? 0.35 : 0.5 });
    await sleep(250);
    let tapAttempts = 0;
    for (let i = 0; i < 3 && (await selKey(page)) !== "@page"; i += 1) {
      tapAttempts += 1;
      pt = await pagePoint(page, card.id, 720, 60);
      await dblTap(page, cdp, pt.x, pt.y);
    }
    check("触屏：重新选中整页", (await selKey(page)) === "@page",
      "双击轻点尝试 " + tapAttempts + " 次" + (tapAttempts > 1 ? "（第 1 次没配上，重试成功）" : ""));
    const bp = await page.evaluate(JS.blankPoint);
    await touchTap(cdp, bp.x, bp.y);
    await sleep(400);
    check("触屏：点空白取消选中", (await selKey(page)) === null);

    /* 行为 8（⑥）：双击父级自己的地盘 → 退回父级（触屏同一套规则） */
    const headOwnT = await frameEval(page, card.id, JS.frameOwnPointOf, { sel: ".page-head" });
    const btnPtT = await frameEval(page, card.id, JS.framePointOf, { sel: '[data-note="btn-new"]' });
    if (!headOwnT || !btnPtT) {
      if (!hasManifest) skip("触屏：双击父级退回父级", "页头没有自己的空白点或按钮不在");
      else check("触屏：双击父级退回父级", false, "清单在但页头 / 按钮找不到（headOwn=" + !!headOwnT + " btnPt=" + !!btnPtT + "）");
    }
    else {
      let spB = await pointOn(page, card.id, btnPtT.x, btnPtT.y);
      for (let i = 0; i < 6 && (await selKey(page)) !== "btn-new"; i += 1) {
        spB = await pointOn(page, card.id, btnPtT.x, btnPtT.y);
        await dblTap(page, cdp, spB.x, spB.y);
      }
      if ((await selKey(page)) !== "btn-new") check("触屏：双击父级退回父级（先选中按钮）", false, "没能双击选中按钮 key=" + (await selKey(page)));
      else {
        const hp = await pointOn(page, card.id, headOwnT.x, headOwnT.y);
        await dblTap(page, cdp, hp.x, hp.y);
        await sleep(600);
        check("触屏：双击父级（页头）自己的地盘 → 退回页头层", (await selKey(page)) === headOwnT.key,
          "key=" + (await selKey(page)) + " 期望 " + headOwnT.key);
      }
    }

    /* 点角标 → 选中 + 面板打开且在视野里。先把卡片摆回居中视图（双击取景的小视图里
       角标只有 2–3 像素大，点不准）；角标在视口外时把视图挪到角标处再点 */
    await page.evaluate(JS.centerCard, { id: card.id, z: mobileMode ? 0.35 : 0.5 });
    await sleep(250);
    let badge = await badgeScreenPt(page, card.id);
    if (badge) {
      const vw = await page.evaluate(() => document.getElementById("viewport").clientWidth);
      const vh = await page.evaluate(() => document.getElementById("viewport").clientHeight);
      if (badge.x < 10 || badge.y < 10 || badge.x > vw - 10 || badge.y > vh - 10) {
        /* 角标在视口外：把视图挪到角标处（平移量 = 角标当前屏幕位置到视口中心的差） */
        await page.evaluate(({ x, y }) => {
          if (!isFinite(x) || !isFinite(y)) return;   /* 坐标偶发不可用时跳过，等下一次取位 */
          const E = window.画布引擎;
          const vr = E.dom.viewport.getBoundingClientRect();
          E.view.panX -= x - (vr.left + vr.width / 2);
          E.view.panY -= y - (vr.top + vr.height / 2);
          E.updateTransform();
        }, { x: badge.cx, y: badge.cy });
        await sleep(250);
        badge = await badgeScreenPt(page, card.id);
      }
    }
    if (!badge) {
      if (!hasManifest) skip("触屏：点角标选中并打开笔记区", "项目没有笔记清单，本就没有角标");
      else check("触屏：点角标选中并打开笔记区", false, "清单在但没有可见角标");
    }
    else {
      /* 防御：目录抽屉若因上一步的输入残留开着会挡住点角标，先关掉（不是被测行为） */
      const drawerOpen = await page.evaluate(() => document.getElementById("dirPanel").classList.contains("is-open"));
      if (drawerOpen) {
        await page.evaluate(() => document.getElementById("dirClose").click());
        await sleep(300);
        badge = await badgeScreenPt(page, card.id);
        if (!badge) { check("触屏：点角标选中并打开笔记区（关抽屉后）", false, "关抽屉后没有可见角标"); badge = null; }
      }
    }
    if (badge) {
      await touchTap(cdp, badge.x, badge.y);
      await sleep(1200);
      const pvB = await page.evaluate(JS.panelView);
      check("触屏：点角标选中该组件并打开笔记区（面板在视野里）", (await selKey(page)) === badge.key && pvB && !pvB.hidden && pvB.inView,
        "key=" + (await selKey(page)) + " 角标=" + badge.key + " 面板=" + (pvB && !pvB.hidden ? JSON.stringify(pvB.screen) : "hidden"));
    }

    /* —— 触摸从角标起手拖动 = 平移画布（滚动区不动）——
       给页面造一个滚动区：把包着页头的容器变成 overflow:auto（页头和按钮都在里面）。
       夹具是脚本自己造的，缺了算失败；无清单的真实项目没有角标，整组不适用 —— */
    if (!hasManifest) skip("触屏：从角标起手拖动 = 平移画布（滚动区不动）", "项目没有笔记清单，本就没有角标");
    else {
      const scOk = await frameEval(page, card.id, () => {
        const head = document.querySelector(".page-head");
        if (!head || !head.parentElement) return false;
        head.parentElement.style.overflow = "auto";
        head.parentElement.style.maxHeight = "240px";
        return true;
      });
      const panBadge = await badgeScreenPt(page, card.id);
      const scTop = () => frameEval(page, card.id, () => {
        const head = document.querySelector(".page-head");
        let n2 = head.parentElement;
        while (n2 && getComputedStyle(n2).overflowY !== "auto") n2 = n2.parentElement;
        return n2 ? n2.scrollTop : -1;
      });
      if (!scOk || !panBadge) check("触屏：从角标起手拖动 = 平移画布（滚动区不动）", false,
        "造滚动区失败=" + !scOk + " 或没有可见角标=" + !panBadge);
      else {
        const scB3 = await scTop();
        const vB3 = await page.evaluate(() => { const v = window.画布引擎.view; return { x: v.panX, y: v.panY, z: v.zoom }; });
        await fingerDrag(cdp, panBadge.x, panBadge.y, 90, 40, 8);
        const scA3 = await scTop();
        const vA3 = await page.evaluate(() => { const v = window.画布引擎.view; return { x: v.panX, y: v.panY, z: v.zoom }; });
        check("触屏：从角标起手拖动 = 平移画布（画布动了、滚动区不动）",
          Math.abs(vA3.x - vB3.x) > 30 && Math.abs(vA3.y - vB3.y) > 15 &&
          near(vA3.z, vB3.z, 0.001) && scA3 === scB3,
          "view " + JSON.stringify(vB3) + "→" + JSON.stringify(vA3) + " scrollTop " + scB3 + "→" + scA3);
        await frameEval(page, card.id, () => {
          const head = document.querySelector(".page-head");
          if (head && head.parentElement) { head.parentElement.style.overflow = ""; head.parentElement.style.maxHeight = ""; }
          return true;
        });
        await page.evaluate(JS.centerCard, { id: card.id, z: mobileMode ? 0.15 : 0.5 });
        await sleep(250);
      }
    }

    /* —— 捏合：一根手指按在角标上不动、另一根拖动缩放 → 缩放发生、不触发选中 —— */
    if (!hasManifest) skip("触屏：一根手指按在角标上、另一根捏合缩放 → 不触发选中", "项目没有笔记清单，本就没有角标");
    else {
      const pzBadge = await badgeScreenPt(page, card.id);
      if (!pzBadge) check("触屏：一根手指按在角标上、另一根捏合缩放 → 不触发选中", false, "没有可见角标");
      else {
        const bpPz = await page.evaluate(JS.blankPoint);
        if (bpPz) { await touchTap(cdp, bpPz.x, bpPz.y); await sleep(500); }   /* 先清掉选中 */
        const keyPz = await selKey(page);
        const zPz0 = await readZoom(page);
        touchHeld = 2;
        await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [finger(1, pzBadge.x, pzBadge.y)] });
        await sleep(60);
        await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [finger(1, pzBadge.x, pzBadge.y), finger(2, pzBadge.x + 60, pzBadge.y)] });
        for (let i = 1; i <= 6; i += 1) {
          await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [
            finger(1, pzBadge.x, pzBadge.y),
            finger(2, pzBadge.x + 60 + i * 14, pzBadge.y)] });
          await sleep(16);
        }
        touchHeld = 0;
        await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        await sleep(700);
        const zPz1 = await readZoom(page);
        check("触屏：一根手指按在角标上、另一根捏合缩放 → 缩放发生且不触发选中",
          zPz1 > zPz0 * 1.05 && (await selKey(page)) === keyPz,
          "zoom " + zPz0.toFixed(3) + "→" + zPz1.toFixed(3) + " key " + keyPz + " → " + (await selKey(page)));
        await page.evaluate(JS.centerCard, { id: card.id, z: mobileMode ? 0.15 : 0.5 });
        await sleep(250);
      }
    }

    /* Esc（焦点在画布页面）清掉整页选中。小屏先把视图缩到 0.15：390 宽的视口在面板
       展开后没有空白画布可点（卡片 + 面板 + 角标命中区把屏幕盖满，空白点扫描返回
       null）；直接改视图不算手势，不会把当前选中取消掉 */
    await page.evaluate(JS.centerCard, { id: card.id, z: mobileMode ? 0.15 : 0.5 });
    await sleep(250);
    /* 目录抽屉若因上一步输入残留开着会挡住空白点和整页卡：先关掉（不是被测行为，
       点角标组里同款防御） */
    const drawerOpen2 = await page.evaluate(() => document.getElementById("dirPanel").classList.contains("is-open"));
    if (drawerOpen2) {
      await page.evaluate(() => document.getElementById("dirClose").click());
      await sleep(300);
    }
    const bp2 = await page.evaluate(JS.blankPoint);
    if (bp2) { await touchTap(cdp, bp2.x, bp2.y); await sleep(350); }
    const diagEsc = { blankFound: !!bp2, blankPos: bp2, afterCancel: await selKey(page),
      dblPt: await pagePoint(page, card.id, 720, 60),
      hitAtDbl: await page.evaluate((arg) => { const el = document.elementFromPoint(arg.pt.x, arg.pt.y);
        return el ? (el.id || el.className || el.tagName).toString().slice(0, 30) : "null"; }, { pt: await pagePoint(page, card.id, 720, 60) }) };
    pt = await pagePoint(page, card.id, 720, 60);
    await dblTap(page, cdp, pt.x, pt.y);
    diagEsc.afterDbl = await selKey(page);
    if ((await selKey(page)) === "@page") {
      await focusParent(page);
      await page.keyboard.press("Escape");
      await sleep(420);
      check("触屏：Esc（画布页面焦点）清掉整页选中", (await selKey(page)) === null);
    } else check("触屏：Esc 清掉整页选中", false, "没能重新选中整页（点空白取消或双击整页未生效） 诊断=" + JSON.stringify(diagEsc));

    /* 浏览器自己没有缩放页面 */
    const vv = await page.evaluate(() => ({ scale: window.visualViewport.scale, sx: window.scrollX, sy: window.scrollY }));
    check("触屏：浏览器没有自己缩放 / 滚动画布页", vv.scale === 1 && vv.sx === 0 && vv.sy === 0, JSON.stringify(vv));
  } finally {
    await closeFrame(fr);
  }
}

/* ================================================================
   夹具组：角标 / 蓝框改由画布渲染后的行为（滚动区裁剪 / 滚轮转发 canvas-scroll /
   触摸从角标起手是平移 / 不可 Tab 聚焦 / 跟随 CSS 过渡 / 蓝框被滚动区裁剪）。
   跑在特制副本的示例页A 上（夹具由 buildSpecialProject 注入：row-d 挂在最后一个
   列表行上，t-drawer 是带 transform 过渡进场的抽屉）。
   NEW_BRIDGE_MARKER 是新实现里的特征串：旧引擎没有它时整组跳过并说明原因，
   断言按落地实现能接受两种策略（不画，或夹进滚动区可视区）。
   NEW_PAGE_DBLCLICK_MARKER 同理，对应 画布-页面.js 原生双击带 aside 的改动。
   ================================================================ */
const NEW_BRIDGE_MARKER = "scrollClipOf";
const NEW_PAGE_DBLCLICK_MARKER = "asideFor";

async function clippedBadgeChecks(page, cdp, cardId, tmp) {
  /* 新几何上报已落盘：不再按源码特征串把门 */
  const scRectOf = async () => {
    for (let k = 0; k < 3; k += 1) {
      const fr2 = await frameEval(page, cardId, JS.frameRectOf, { sel: ".list-scroll" });
      if (fr2) return page.evaluate(JS.screenOfFrameRect, { id: cardId, r: fr2 });
      await sleep(300);
    }
    return null;
  };
  /* 把 row 滚到「可见 visPx 像素」的位置（负数 = 上沿出界），返回滚动条位置 */
  const scrollRowTo = async (sel2, visPx) => {
    const got = await frameEval(page, cardId, (arg) => {
      const sc = document.querySelector(".list-scroll");
      const row = document.querySelector(arg.sel);
      if (!sc || !row) return null;
      const d = row.getBoundingClientRect().top - sc.getBoundingClientRect().top;
      sc.scrollTop += d - arg.visPx;
      return sc.scrollTop;
    }, { sel: sel2, visPx });
    await sleep(700);
    return got;
  };
  const badgeOf = (id, key) => page.evaluate((arg) => {
    const arr = window.画布笔记.badges().filter((b) => b.card === arg.id && b.key === arg.key);
    return arr.length ? { visible: arr[0].visible, l: arr[0].l, t: arr[0].t, r: arr[0].r, b: arr[0].b, cx: arr[0].cx, cy: arr[0].cy } : null;
  }, { id, key });

  /* —— ① 严格：滚动区压矮到 90px 并滚到顶，row-d 整行在可视区之外 → 角标必须不画
     （复核 1：以前「不画或夹进可视区」两种结果都算，掩盖了整行滚出还画角标的毛病）—— */
  const shrunk = await frameEval(page, cardId, () => {
    const sc = document.querySelector(".list-scroll");
    if (!sc) return false;
    sc.style.height = "90px";
    sc.scrollTop = 0;
    return true;
  });
  if (!shrunk) { check("夹具：滚动区裁剪", false, "特制副本的示例页A 里没有 .list-scroll"); return; }
  await sleep(700);
  const outBadge = await badgeOf(cardId, "row-d");
  check("夹具：完全滚出滚动区的行角标不画（严格）", !outBadge || outBadge.visible === false,
    outBadge ? JSON.stringify(outBadge) : "角标未渲染");

  /* —— ② 半截可见：row-d 只露上部 30px → 圆心落在看得见那部分的右上角
     （被裁 → 锚点 = 可视部分右上角本身，不内缩；屏幕 = 帧坐标 × zoom）—— */
  const half = await scrollRowTo('[data-note="row-d"]', 30);
  const sr = await scRectOf();
  const bd = await badgeOf(cardId, "row-d");
  const rowRect = await frameEval(page, cardId, JS.frameRectOf, { sel: '[data-note="row-d"]' });
  const rowTRs = rowRect ? await page.evaluate(JS.screenOfFrameRect, { id: cardId, r: rowRect }) : null;
  const zoom2 = await page.evaluate(() => window.画布引擎.view.zoom);
  /* 圆心 = 可视部分右上角本身：x 取行右缘和滚动区右缘里靠左的那个，y 取看得见的行上
     沿。容差 2px——和「内缩 10px」的旧语义区分得开（0.5 倍缩放下旧语义差 5px、
     0.8 倍下差 8px，都超出 2px）。圆心压在可视右上角上，圆的右半出滚动区是这套
     语义的必然结果（画布渲染可以出界），不再有「圆不出滚动区」约束 */
  const halfOk = !!(bd && bd.visible && sr && rowTRs &&
    Math.abs(bd.cx - Math.min(rowTRs.r, sr.r)) < 2 && Math.abs(bd.cy - rowTRs.t) < 2);
  check("夹具：半截可见的行角标落在看得见部分的右上角（不内缩）", halfOk,
    JSON.stringify({ badge: bd, rowTRs, sr, zoom: zoom2 }));

  /* —— ③ 两枚半截可见的角标：row-b 上沿出界 20px、row-d 下沿裁剩 50px——
     两枚都在、圆心相距足够远（不叠成一堆）—— */
  await frameEval(page, cardId, () => { const sc = document.querySelector(".list-scroll"); if (sc) sc.style.height = "120px"; return true; });
  await scrollRowTo('[data-note="row-b"]', -20);
  const bB = await badgeOf(cardId, "row-b");
  const bD = await badgeOf(cardId, "row-d");
  const bothOk = !!(bB && bB.visible && bD && bD.visible) &&
    Math.hypot(bB.cx - bD.cx, bB.cy - bD.cy) >= 24;
  check("夹具：两枚半截可见的角标各自落在可视区右上角、互不重叠", bothOk,
    JSON.stringify({ rowB: bB, rowD: bD }));
  await frameEval(page, cardId, () => { const sc = document.querySelector(".list-scroll"); if (sc) sc.style.height = "90px"; return true; });
  await sleep(500);

  /* —— ④ Ctrl+滚轮落在角标上：缩放画布（不转发 canvas-scroll，滚动区不动）—— */
  await scrollRowTo('[data-note="row-d"]', 30);
  const badgeW = await badgeOf(cardId, "row-d");
  if (!badgeW || !badgeW.visible) check("夹具：Ctrl+滚轮落在角标上是缩放", false, "row-d 角标不在屏幕上");
  else {
    const scB = await frameEval(page, cardId, () => document.querySelector(".list-scroll").scrollTop);
    const zB = await readZoom(page);
    await keyCmd(cdp, "Control", true);
    await wheelAt(cdp, badgeW.cx, badgeW.cy, -160, 2);
    await keyCmd(cdp, "Control", false);
    await resetInput(page, cdp);
    await sleep(350);
    const scA = await frameEval(page, cardId, () => document.querySelector(".list-scroll").scrollTop);
    const zA = await readZoom(page);
    check("夹具：Ctrl+滚轮落在角标上是缩放（不转发、滚动区不动）",
      Math.abs(zA - zB) > 0.01 && scA === scB, "zoom " + zB.toFixed(3) + "→" + zA.toFixed(3) + " scrollTop " + scB + "→" + scA);
  }

  /* —— ④b 普通滚轮落在角标上：转发 canvas-scroll，替落点下的滚动区滚，画布不动。
     row-d 是最后一行，scrollRowTo 已把滚动区滚到底 → 向下滚滚不动（滚到头不滚是
     正确行为），这里向上滚、断言 scrollTop 减小 —— */
  await scrollRowTo('[data-note="row-d"]', 30);
  const badgeW2 = await badgeOf(cardId, "row-d");
  if (!badgeW2 || !badgeW2.visible) check("夹具：角标上普通滚轮转发 canvas-scroll（滚动区能滚、画布不动）", false, "row-d 角标不在屏幕上");
  else {
    const scB2 = await frameEval(page, cardId, () => document.querySelector(".list-scroll").scrollTop);
    const vB2 = await page.evaluate(() => { const v = window.画布引擎.view; return { x: v.panX, y: v.panY, z: v.zoom }; });
    await wheelAt(cdp, badgeW2.cx, badgeW2.cy, -160, 0);
    await resetInput(page, cdp);
    await sleep(450);
    const scA2 = await frameEval(page, cardId, () => document.querySelector(".list-scroll").scrollTop);
    const vA2 = await page.evaluate(() => { const v = window.画布引擎.view; return { x: v.panX, y: v.panY, z: v.zoom }; });
    check("夹具：角标上普通滚轮转发 canvas-scroll（滚动区能滚、画布不动）",
      scA2 < scB2 && near(vA2.z, vB2.z, 0.001) && near(vA2.x, vB2.x, 1) && near(vA2.y, vB2.y, 1),
      "scrollTop " + scB2 + "→" + scA2 + " view " + JSON.stringify(vB2) + "→" + JSON.stringify(vA2));
  }

  /* —— ⑤ 点角标选中 row-d：蓝框画在画布侧、被滚动区裁掉的部分用 clip-path 裁 —— */
  await scrollRowTo('[data-note="row-d"]', 30);
  const badge2 = await badgeOf(cardId, "row-d");
  if (!badge2 || !badge2.visible) check("夹具：点角标选中 row-d", false, "row-d 角标不在屏幕上");
  else {
    await page.mouse.move(badge2.cx, badge2.cy, { steps: 2 });
    await page.mouse.down(); await page.mouse.up();
    await sleep(900);
    check("夹具：点角标选中 row-d（蓝框画在画布侧）", (await selKey(page)) === "row-d" &&
      !!(await page.evaluate(() => window.画布笔记.frameRect())));
    /* 蓝框只裁「组件自己被滚动区裁掉」的那一侧。把滚动区压到 30px 高、滚到底：row-d 只露
       下沿、上沿出界 → 上边 inset = 出界高度，其余三边必须是 0（clip-path 的值是页面像素，
       不随画布缩放）。以前页面把元素自己的矩形当裁剪范围报上来，四边都是 inset(3px)，
       整圈 2px 边框被裁光——选中组件看不到蓝框；更早这条只查「有 inset(」所以一直是绿的。
       浏览器会把 inset 序列化成 2～4 个值的简写，这里展开成 [上, 右, 下, 左] */
    const cg = await frameEval(page, cardId, () => {
      const sc = document.querySelector(".list-scroll"), row = document.querySelector('[data-note="row-d"]');
      if (!sc || !row) return null;
      sc.style.height = "30px";
      sc.scrollTop = 1e5;
      const a = sc.getBoundingClientRect();
      return { scT: a.top, scB: a.bottom, rowT: row.getBoundingClientRect().top, rowH: row.offsetHeight };
    });
    await sleep(700);
    const readClip = () => page.evaluate(() => {
      const f = document.querySelector("#noteDecor .note-frame");
      return !f || f.hidden ? "hidden" : (f.style.clipPath || "none");
    });
    const insetOf = (c) => {
      if (c === "none") return [0, 0, 0, 0];
      const m = String(c || "").match(/^inset\(([-\d.]+)px(?: ([-\d.]+)px)?(?: ([-\d.]+)px)?(?: ([-\d.]+)px)?\)$/);
      if (!m) return null;
      const r = m.slice(1).filter((v) => v !== undefined).map(Number);
      return r.length === 4 ? r : r.length === 3 ? [r[0], r[1], r[2], r[1]] : r.length === 2 ? [r[0], r[1], r[0], r[1]] : [r[0], r[0], r[0], r[0]];
    };
    const clip3 = await readClip();
    const iv = insetOf(clip3);
    const exp = cg ? [cg.scT - cg.rowT, 0, 0, 0] : null;
    check("夹具：滚动区里选中的元素半截被裁 → 蓝框只裁被滚动区裁掉的那一边（上边 inset = 出界高度，其余三边 = 0）",
      !!cg && !!iv && exp[0] > 3 && iv.every((v, i) => Math.abs(v - exp[i]) < 1.5),
      JSON.stringify({ clip: clip3, got: iv, exp, cg }));
    /* 组件正好摆满裁剪它的祖先（卡片里的图、圆角容器里的内容都是这样）：四边都没被裁，
       框必须整圈可见。以前这种情况四边都是 inset(3px)，看起来就像没有蓝框 */
    const hug = await frameEval(page, cardId, () => {
      const sc = document.querySelector(".list-scroll"), row = document.querySelector('[data-note="row-d"]');
      if (!sc || !row) return null;
      sc.style.height = row.offsetHeight + "px";
      sc.scrollTop += row.getBoundingClientRect().top - sc.getBoundingClientRect().top;
      const a = sc.getBoundingClientRect(), b = row.getBoundingClientRect();
      return { same: Math.abs(a.left - b.left) < 0.5 && Math.abs(a.top - b.top) < 0.5 && Math.abs(a.right - b.right) < 0.5 && Math.abs(a.bottom - b.bottom) < 0.5 };
    });
    await sleep(700);
    const clip4 = await readClip();
    check("夹具：组件正好摆满裁剪它的祖先 → 蓝框整圈可见（clip-path 为空）",
      !!hug && hug.same && clip4 === "none", JSON.stringify({ hug, clip: clip4 }));
    await frameEval(page, cardId, () => { const sc = document.querySelector(".list-scroll"); if (sc) sc.style.height = "90px"; return true; });
    await scrollRowTo('[data-note="row-d"]', 30);
  }

  /* —— ⑥ 不可被 Tab 聚焦：角标是画布侧 div、没有 tabindex 属性 —— */
  const tb = await page.evaluate(() => {
    const w = document.querySelector("#noteDecor .note-badge-wrap");
    if (!w) return null;
    const v = w.querySelector(".note-badge");
    return { tag: v.tagName, hasTabAttr: v.hasAttribute("tabindex"), tabIndex: v.tabIndex };
  });
  check("夹具：角标不可被 Tab 聚焦（div、没有 tabindex 属性）", !!tb && tb.tag === "DIV" && !tb.hasTabAttr && tb.tabIndex === -1, JSON.stringify(tb));

  /* —— ⑦ 跟随过渡：抽屉从屏外以 transform 过渡进场，角标在中途跟着走、结束贴住右上角 —— */
  await frameEval(page, cardId, () => {
    const d = document.getElementById("t-drawer");
    d.hidden = false;
  });
  await sleep(500);
  const topRightOf = async (sel) => {
    const p2 = await frameEval(page, cardId, JS.frameTopRightOf, { sel });
    if (!p2) return null;
    const sp = await page.evaluate(JS.screenOfFramePoint, { id: cardId, x: p2.x, y: p2.y });
    return sp ? { x: sp.x, y: sp.y } : null;
  };
  const badgeCenter = async (key) => {
    const b = await page.evaluate((arg) => {
      const arr = window.画布笔记.badges().filter((x) => x.card === arg.id && x.key === arg.key && x.visible);
      return arr.length ? { x: arr[0].cx, y: arr[0].cy } : null;
    }, { id: cardId, key });
    return b;
  };
  await frameEval(page, cardId, () => {
    const d = document.getElementById("t-drawer");
    requestAnimationFrame(() => requestAnimationFrame(() => { d.style.transform = "translateX(0px)"; }));
  });
  await sleep(160);
  const mid = await badgeCenter("t-drawer");
  await sleep(900);
  const endTR = await topRightOf("#t-drawer");
  const endB = await badgeCenter("t-drawer");
  const zoomEnd7 = await page.evaluate(() => window.画布引擎.view.zoom);
  check("夹具：角标跟随 CSS 过渡（结束圆心落在元素右上角上，容差 1px）",
    !!endTR && !!endB && Math.abs(endB.x - endTR.x) <= 1 && Math.abs(endB.y - endTR.y) <= 1,
    JSON.stringify({ end: endB, 期望: endTR, zoom: zoomEnd7 }));
  /* 抽屉从页面右缘外滑进来、终点贴着右缘停靠：看得见部分的右上角在过渡全程都被页面
     右缘钳住（被裁 → 圆心 = 可视部分右上角，不内缩），中途锚位就是钳制位。判「中途
     角标画在钳制位」：只在结尾才画（中途没有角标）或画去了未钳制的原始矩形右上角
     （中途没跟着可视部分走）都会失败。钳制位 = iframe 视口右缘（帧坐标 × zoom +
     iframe 屏幕左沿，和 screenOfFramePoint 同一套换算） */
  const vpW7 = await frameEval(page, cardId, () => document.documentElement.clientWidth);
  const fLeft7 = await page.evaluate((id) => {
    const c = document.getElementById(id);
    const f = c && c.querySelector("iframe");
    return f ? f.getBoundingClientRect().left : null;
  }, cardId);
  const zoom7 = await page.evaluate(() => window.画布引擎.view.zoom);
  const expMidX = fLeft7 != null && vpW7 ? fLeft7 + vpW7 * zoom7 : null;
  check("夹具：角标在过渡中途跟着走（中途就画在当时看得见部分的右上角）",
    !!mid && expMidX != null && Math.abs(mid.x - expMidX) < 7,
    "钳制锚 x=" + (expMidX != null && Math.round(expMidX)) + " 中途角标 x=" + (mid && Math.round(mid.x)) +
      " y=" + (mid && Math.round(mid.y)));
  /* 收尾：抽屉藏回去，滚动区高度还原 */
  await frameEval(page, cardId, () => {
    const d = document.getElementById("t-drawer");
    d.hidden = true;
    d.style.transform = "";
  });
  await frameEval(page, cardId, () => { const sc = document.querySelector(".list-scroll"); if (sc) sc.style.height = ""; });
  await sleep(300);
}

/* ================================================================
   变体 B：清单里只剩示例页B 的笔记、第一张卡那一页没有——
   badgeGroup 以 keys=null 走真实代码路径（不崩、整组跳过、本页无角标、选中照常）
   ================================================================ */
async function keysNullBadgeChecks(browser, repoRoot, errors) {
  const buildErrs = [];
  const sp = buildSpecialProject(repoRoot, buildErrs, { onlyB: true });
  if (!sp.ok) { check("特制数据：变体 B（只有示例页B 有笔记）构建", false, buildErrs.join("；")); return; }
  const fr = await openCanvas(browser, sp.tmp, { isFile: false }, { viewport: { width: 1600, height: 900 }, hasTouch: true }, errors);
  if (!fr) { check("特制数据：变体 B 打不开副本", false); return; }
  const page = fr.page;
  try {
    const card = await page.evaluate(JS.firstPageCard);
    if (!card) { check("特制数据：变体 B 里没有原型卡", false); return; }
    await page.evaluate(JS.centerCard, { id: card.id, z: 0.5 });
    check("特制数据：变体 B 卡片加载", await waitFor(page, (p) => p.evaluate(JS.cardReady, card.id), 15000));
    await waitFor(page, (p) => p.evaluate(JS.bridgeUp, card.id), 15000);
    await sleep(500);
    const pageName = path.basename(card.file).replace(/\.html$/i, "");
    const keys = await page.evaluate(JS.manifestKeys, pageName);
    const manifestLoaded = await page.evaluate(JS.manifest);
    check("特制数据：变体 B 清单只有示例页B，这一页 keys 是 null", manifestLoaded && keys === null, JSON.stringify(keys));
    /* 与主场景同一个角标组函数、同一个 keys=null 入口：走到这里不崩就是修复生效 */
    await badgeGroup(page, card, pageName, keys, manifestLoaded);
    const ps = await page.evaluate((id) => {
      const all = window.画布笔记 ? window.画布笔记.badges() : [];
      return all.filter((b) => b.card === id);
    }, card.id);
    check("特制数据：变体 B 这一页没有任何角标", ps.length === 0, JSON.stringify(ps.map((b) => b.key)));
    const pt = await pagePoint(page, card.id, 720, 60);
    await dblclickAt(page, pt.x, pt.y);
    await sleep(500);
    const pv = await page.evaluate(JS.panelView);
    check("特制数据：变体 B 双击选中照常、面板占位照常",
      (await selKey(page)) === "@page" && pv && !pv.hidden && pv.bodyText.indexOf("这一层还没有笔记") >= 0);
  } finally {
    await closeFrame(fr);
  }
}

/* ================================================================
   行为 4：角标组。keys=null（清单里没有这一页的笔记条目）时整组跳过——
   项目清单里有别的页面的笔记、当前卡那一页没有时就是这种形态，
   这里必须照样能走完（特制副本「只有示例页B 有笔记」变体会以 keys=null 调进来）
   ================================================================ */
async function badgeGroup(page, card, pageName, keys, hasManifest) {
  /* 富字段（size / border / bg / color / tag / tabindex）直接读装饰层 DOM */
  const ps = await page.evaluate((id) => {
    const d = document.getElementById("noteDecor");
    if (!d) return { badges: null };
    const badges = Array.from(d.querySelectorAll(".note-badge-wrap")).map((w) => {
      const v = w.querySelector(".note-badge");
      const vs = getComputedStyle(v);
      const r = v.getBoundingClientRect();
      return { key: w.dataset.key, card: w.dataset.card, n: v.textContent, tag: v.tagName,
        hasTabAttr: v.hasAttribute("tabindex"), size: v.offsetWidth,
        border: vs.borderTopWidth + " " + vs.borderTopStyle + " " + vs.borderTopColor,
        bg: vs.backgroundColor, color: vs.color,
        visible: getComputedStyle(w).display !== "none" && r.width > 0 && r.height > 0,
        cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
    });
    return { badges: badges.filter((b) => b.card === id) };
  }, card.id);
  if (!ps || ps.badges === null) { check("行为4：角标可检查（画布装饰层可达）", false, "拿不到装饰层"); return; }
  if (!hasManifest) { skip("行为4：角标几何 / 数字", "项目没有笔记清单，本就没有角标"); return; }
  if (!keys || !keys.length) { skip("行为4：角标几何 / 数字", "清单里没有这一页的笔记条目，本页没有角标"); return; }
  {
    const visBadges = ps.badges.filter((b) => b.visible);
    check("行为4：有笔记的组件有角标（画布渲染）", visBadges.length >= 1, "可见 " + visBadges.length + " 个：" + visBadges.map((b) => b.key).join(","));
    check("行为4：@page（整页）不画角标", !ps.badges.some((b) => b.key === "@page"));
    const expectedNum = keys.map((k, i) => ({ key: k, n: i + 1 })).filter((e) => e.key !== "@page");
    const numOk = expectedNum.every((e) => {
      const b = ps.badges.find((x) => x.key === e.key);
      return b ? b.n === String(e.n) : true;   /* 解析不到的条目本来就没有角标 */
    });
    check("行为4：角标数字 = 清单里这一页数组的序号 + 1", numOk, JSON.stringify(ps.badges.map((b) => b.key + "=" + b.n)));
    const probe = visBadges[0];
    if (probe) {
      /* 元素右上角的屏幕坐标：Frame 里取页面视口坐标，父页面换算 */
      const keySel = probe.key.charAt(0) === "/" ? null : '[data-note="' + probe.key.replace(/"/g, '\\') + '"]';
      let trDoc = keySel ? await frameEval(page, card.id, JS.frameTopRightOf, { sel: keySel }) : null;
      if (!trDoc && probe.key.charAt(0) !== "/") trDoc = await frameEval(page, card.id, JS.frameTopRightOf, { sel: '[id="' + probe.key + '"]' });
      let target = null;
      if (trDoc) {
        const sp = await page.evaluate(JS.screenOfFramePoint, { id: card.id, x: trDoc.x, y: trDoc.y });
        if (sp) target = { x: sp.x, y: sp.y };
      }
      if (!target && probe.key.charAt(0) !== "/") {
      }
      check("行为4：角标是 20px 圆、透明底、1px #bfbfbf 线圈和同色数字", near(probe.size, 20, 1) &&
        probe.bg === "rgba(0, 0, 0, 0)" &&
        probe.border === "1px solid rgb(191, 191, 191)" && probe.color === "rgb(191, 191, 191)",
        probe.size + "px bg=" + probe.bg + " border=" + probe.border + " color=" + probe.color);
      check("行为4：角标不是 button、没有 tabindex 属性（不进 Tab 序，起手拖动照常进画布手势）",
        probe.tag === "DIV" && !probe.hasTabAttr, probe.tag + " tabindex属性=" + probe.hasTabAttr);
      if (target) {
        /* 圆心落在元素矩形的右上角上（不内缩半径，方案 10-③）。容差 1px：锚点的帧
           坐标取整 + 缩放换算的合计误差 */
        check("行为4：角标圆心落在元素矩形的右上角上（容差 1px）",
          near(probe.cx, target.x, 1) && near(probe.cy, target.y, 1),
          "圆心 (" + probe.cx.toFixed(1) + "," + probe.cy.toFixed(1) + ") 期望 (" +
          target.x.toFixed(1) + "," + target.y.toFixed(1) + ")");
      } else check("行为4：角标圆心落在元素右上角", false, "找不到角标对应的元素");
    }
  }
}

/* ================================================================
   入口
   ================================================================ */
(async () => {
  const argv = process.argv.slice(2);
  const root = path.resolve(argv.find((a) => !a.startsWith("--")) || ".");
  const useFile = argv.includes("--file");
  const touchMode = argv.includes("--touch");
  const mobileMode = argv.includes("--mobile");
  const repoRoot = path.resolve(__dirname, "..");
  if (!fs.existsSync(path.join(root, "index.html"))) {
    console.error("项目目录里没有 index.html：" + root);
    process.exit(1);
  }
  const browser = await chromium.launch({ headless: true });
  const errors = [];
  try {
    const ctxOpts = mobileMode ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }
      : touchMode ? { viewport: { width: 1600, height: 900 }, hasTouch: true }
      : { viewport: { width: 1600, height: 900 } };
    const opts = { isFile: useFile };
    if (touchMode) await touchScenario(browser, root, opts, ctxOpts, errors, mobileMode);
    else await mainScenario(browser, root, opts, ctxOpts, errors, repoRoot);
    await sleep(250);
    check("控制台 / 页面没有报错", errors.length === 0, errors.length ? errors[0].slice(0, 150) : "");
  } finally {
    await browser.close().catch(() => {});
    /* 子进程收尾：全部按树结束并确认 */
    for (const c of children) {
      if (!c.exited) await killTree(c.proc, c.label);
    }
    const leftover = [];
    for (const c of children) {
      if (!(await pidGone(c.proc.pid))) leftover.push(c.label + "(PID " + c.proc.pid + ")");
    }
    console.log(leftover.length ? "进程自查：有残留 " + leftover.join("、") : "进程自查：本脚本启动的服务 / 子进程全部退出，无残留");
    for (const d of tempDirs) {
      for (let i = 0; i < 3; i += 1) {
        try { fs.rmSync(d, { recursive: true, force: true }); break; } catch (err) { await sleep(300); }
      }
      if (fs.existsSync(d)) console.log("临时目录清理失败（不影响测试结果）：" + d);
    }
  }
  const skippedList = results.filter((r) => r.skipped);
  const failedList = results.filter((r) => !r.ok);
  const passedN = results.length - skippedList.length - failedList.length;
  console.log("通过 " + passedN + "、跳过 " + skippedList.length + "、失败 " + failedList.length + "（共 " + results.length + " 条）");
  skippedList.forEach((r) => console.log("  跳过: " + r.name + "（" + r.reason + "）"));
  process.exit(failedList.length ? 1 : 0);
})().catch((e) => { console.error("脚本异常：", e); process.exit(1); });
