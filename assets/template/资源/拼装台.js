/* 拼清单（零代码流程工作台 · 列表版）
   四列：页面库 ｜ 流程步骤列表 ｜ 画布实时预览 ｜ 设置面板。
   设计思路：一列从上到下就是流程的先后顺序，不要求用户理解画布排版；
   - 页面库：点一下加到流程末尾，或直接拖进列表任意位置；
   - 步骤列表：按住拖动改顺序，步骤之间的「箭头文字」点一下就改，分支作为小标签列出；
     每一步右边有「隐藏 / 显示」——隐藏 = 清单里把这一行注释掉：画布上看不到，列表里变灰留着，随时放回来；
   - 右侧全部是点选或下拉，下拉写成「中文说明 · 原始名」，原始名就是写进文件的真实值；
   - 画布排版（另起一行 / 上下叠放 / 对齐）收进「在画布上怎么摆」，默认不用管；
   - 「流程与画布设置」里能把当前流程上移 / 下移（画布上虚线框从上到下的顺序）；
   - 任何修改自动刷新画布预览（不写盘），「保存清单」才写文件；支持撤销 / 重做 / 下载兜底。 */
(function () {
  "use strict";
  var T = window.工作台, $ = function (id) { return document.getElementById(id); };
  var 图标 = T.图标;
  function say(text, isErr) { var el = $("status"); el.textContent = text; el.className = "status-chip" + (isErr ? " err" : ""); el.title = text; }
  if (!window.画布清单) { say("读不到 页面清单.js：请从项目根目录打开这个页面", true); return; }

  var W = window.清单写回;                 /* 清单写回器：来源标记、隐藏标记、把注释掉的条目读出来 */
  var 原清单 = clone(window.画布清单);     /* 文件里的清单（读进来之后会把隐藏的条目补进去）；页面上的全局对象不动 */
  var 清单 = clone(原清单);
  var 原文 = "", 原文就绪 = Promise.resolve("");
  var sel = null, activeFrame = 0;
  var hasChanges = false;
  var undoStack = [], redoStack = [];
  var 快照表 = null, 快照图 = {}, 存在性 = {}, 状态缓存 = {};
  var previewReady = false, previewBusy = false, previewOn = true, previewStale = true;
  var autoTimer = null, 拖动中 = false, 待重绘 = false, 拖动数据 = null;
  var 对象表 = {}, 序号 = 0, 已启动 = false;
  var 颜色表 = [{ 值: "", 中文: "默认" }, { 值: "#F5222D", 中文: "红" }, { 值: "#D4380D", 中文: "橙" }, { 值: "#D48806", 中文: "金" },
    { 值: "#389E0D", 中文: "绿" }, { 值: "#0958D9", 中文: "蓝" }, { 值: "#722ED1", 中文: "紫" }, { 值: "#1F2327", 中文: "黑" }];
  var 常用连线文字 = ["确定", "提交", "查看详情", "返回", "下一步", "编辑", "删除", "取消"];
  var 有服务 = !!(window.画布本地服务 && window.画布本地服务.令牌);

  /* 带令牌的请求（资源/服务客户端.js 的 画布服务.请求，2.3.3）：服务重启过、页面里注入的令牌作废时
     它自己取新令牌重发一遍，保存不会莫名其妙失败；老版本的服务客户端没有这个对象时退回普通 fetch */
  function 服务请求(url, opts) {
    var s = window.画布服务;
    return s && s.请求 ? s.请求(url, opts) : window.fetch(url, opts);
  }

  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  function 帧() { return 清单.流程框[activeFrame]; }
  function 当前页() { return sel && 清单.流程框[sel.frame] ? (清单.流程框[sel.frame].页面 || [])[sel.page] : null; }
  function 页面显示名(p) { return (p && p.名称) || T.文件基名(p && p.文件) || "（未命名）"; }

  /* ---------- 隐藏的步骤（2.3.6）：清单里注释掉的那一行 ----------
     标记挂在页面对象上、不枚举，clone / JSON 之后会丢——快照、预览、保存各处带着它走（见 快照 / 还原 / 可见清单 / 标记整份） */
  function 隐藏(p) { return !!(W && W.是否隐藏 && W.是否隐藏(p)); }
  function 设隐藏(p, on) { if (W && W.标记隐藏) W.标记隐藏(p, on); return p; }
  function 某框可见页面(fi) { return (清单.流程框[fi].页面 || []).filter(function (p) { return !隐藏(p); }); }
  function 某框隐藏数(fi) { return (清单.流程框[fi].页面 || []).length - 某框可见页面(fi).length; }
  /* 画布真正看得到的那份清单（去掉隐藏的步骤）：预览、编号、目标解析都以它为准 */
  function 可见清单() {
    var m = clone(清单);
    m.流程框.forEach(function (f, fi) { f.页面 = f.页面.filter(function (_, pi) { return !隐藏(清单.流程框[fi].页面[pi]); }); });
    return m;
  }

  /* ---------- 身份与来源标记：撤销 / 重做后仍能认出「原来是文件里的哪一行」 ---------- */
  /* 流程框和页面都有身份：撤销 / 重做时原对象原样找回，来源标记（指向原文里的位置）不会因为换了个下标而串掉——
     流程能上移 / 下移以后，按位置重打来源会把两条流程弄混 */
  function 发身份(obj) {
    if (!obj.__id) {
      Object.defineProperty(obj, "__id", { value: "p" + (++序号), enumerable: false, writable: true, configurable: true });
      对象表[obj.__id] = obj;
    }
    return obj;
  }
  /* 给一份清单按当前位置打来源标记；给了 如同（另一份同结构的清单）时把隐藏标记也照着抄过来 */
  function 标记整份(m, 如同) {
    if (!W || !m) return;
    m.流程框.forEach(function (f, fi) {
      W.标记来源(f, "f" + fi);
      (f.页面 || []).forEach(function (p, pi) {
        W.标记来源(p, "f" + fi + ":p" + pi);
        var src = 如同 && 如同.流程框[fi] && (如同.流程框[fi].页面 || [])[pi];
        if (src) 设隐藏(p, 隐藏(src));
      });
    });
  }
  /* 原文里注释掉的页面条目读出来，按原来的位置放回两条清单（原清单给写回定位、清单给界面用），
     来源标记按「可见 + 隐藏」的下标重打。要有本地服务才读得到原文；原文和页面读到的清单对不上（两次读取之间文件变了）
     的那一条流程先不认，保存时写回器会报出来 */
  function 载入隐藏步骤() {
    if (!原文 || !W || !W.隐藏条目) return;
    var list, byFrame = {}, 对不上 = false;
    try { list = W.隐藏条目(原文); } catch (err) { return; }
    list.forEach(function (h) { (byFrame[h.框] = byFrame[h.框] || []).push(h); });
    Object.keys(byFrame).forEach(function (k) {
      var a = 原清单.流程框[k] && 原清单.流程框[k].页面, b = 清单.流程框[k] && 清单.流程框[k].页面;
      if (!Array.isArray(a) || !Array.isArray(b)) { 对不上 = true; return; }
      byFrame[k].sort(function (x, y) { return x.位 - y.位; }).forEach(function (h) {
        if (a.length !== h.可见数) { 对不上 = true; return; }
        a.splice(h.位, 0, 设隐藏(clone(h.页), true));
        b.splice(h.位, 0, 发身份(设隐藏(clone(h.页), true)));
      });
    });
    标记整份(原清单); 标记整份(清单);
    if (对不上) setTimeout(function () { T.提示("页面清单.js 刚被别处改过，隐藏的步骤这次没全列出来；刷新页面即可", "warn"); }, 600);
  }
  (function () {
    if (!W) return;
    标记整份(原清单);
    清单.流程框.forEach(function (f) { 发身份(f); (f.页面 || []).forEach(function (p) { 发身份(p); }); });
    标记整份(清单);
  })();

  function 字段副本(obj) { var o = {}; Object.keys(obj).forEach(function (k) { o[k] = clone(obj[k]); }); return o; }
  function 快照() {
    return JSON.stringify({ sel: sel, activeFrame: activeFrame, frames: 清单.流程框.map(function (f) {
      return { id: 发身份(f).__id, f: 字段副本(f), pages: (f.页面 || []).map(function (p) { return { id: p.__id, h: 隐藏(p) ? 1 : 0, d: 字段副本(p) }; }) };
    }) });
  }
  function 还原(text) {
    var s = JSON.parse(text), frames = [];
    s.frames.forEach(function (sf) {
      var fr = 对象表[sf.id] || 发身份({});
      Object.keys(fr).forEach(function (k) { delete fr[k]; });
      Object.keys(sf.f).forEach(function (k) { fr[k] = clone(sf.f[k]); });
      fr.页面 = sf.pages.map(function (sp) {
        var obj = 对象表[sp.id] || 发身份({});
        Object.keys(obj).forEach(function (k) { delete obj[k]; });
        Object.keys(sp.d).forEach(function (k) { obj[k] = clone(sp.d[k]); });
        return 设隐藏(obj, !!sp.h);
      });
      frames.push(fr);
    });
    清单.流程框 = frames;
    activeFrame = Math.min(s.activeFrame, Math.max(0, frames.length - 1));
    sel = s.sel && frames[s.sel.frame] && (frames[s.sel.frame].页面 || [])[s.sel.page] ? s.sel : null;
  }
  function remember(force) {
    var now = Date.now();
    if (!force && now - lastHistory < 380 && undoStack.length) return;
    lastHistory = now;
    undoStack.push(快照());
    if (undoStack.length > 80) undoStack.shift();
    redoStack = [];
    updateState();
  }
  var lastHistory = 0;
  function 历史恢复(from, to) {
    if (!from.length) return;
    to.push(快照());
    还原(from.pop());
    hasChanges = true;
    renderLibrary(); renderList(); fillForm(); showLint(); updateState(); markPreviewStale(); schedulePreview();
    say(to === undoStack ? "已重做上一步" : "已撤销上一步");
  }

  /* ---------- 服务与原始文本 ---------- */
  if (有服务) {
    原文就绪 = fetch("/页面清单.js", { cache: "no-store" }).then(function (r) { return r.ok ? r.text() : ""; }).catch(function () { return ""; });
    fetch("../快照/快照记录.json", { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; })
      .then(function (t) { 快照表 = t && typeof t === "object" ? t : null; 建快照索引(); if (已启动) { renderLibrary(); renderList(); } }).catch(function () { 快照表 = null; });
  }

  function updateState() {
    var el = $("saveState"), dirty = hasChanges;
    el.textContent = dirty ? "有未保存的修改" : "已与文件同步";
    el.className = "save-pill " + (dirty ? "dirty" : "saved");
    $("btnUndo").disabled = !undoStack.length;
    $("btnRedo").disabled = !redoStack.length;
  }
  function markPreviewStale() {
    previewStale = true;
    var b = $("previewBadge");
    if (!previewBusy) { b.textContent = "等待更新"; b.className = "preview-badge stale"; }
  }
  function 已改(quiet, opts) {
    hasChanges = true;
    opts = opts || {};
    if (!opts.live) renderLibrary();
    if (!拖动中) renderList(); else 待重绘 = true;
    if (sel && !当前页()) sel = null;
    if (!opts.live) fillForm(); else updateState();
    showLint(); markPreviewStale(); schedulePreview();
    if (!quiet) say("已记下修改；预览会自动更新，确认后点「保存清单」");
  }
  function 绑定实时输入(el, apply) {
    var 已记 = false;
    el.addEventListener("focus", function () { 已记 = false; });
    el.addEventListener("input", function () {
      if (!已记) { remember(true); 已记 = true; }
      apply(el.value); hasChanges = true;
      renderList(); showLint(); updateState(); markPreviewStale(); schedulePreview();
    });
    el.addEventListener("blur", function () { 已记 = false; schedulePreview(); });
  }

  /* ---------- 页面库 ---------- */
  /* 目录里有、但还没进 页面索引.js 的页面（AI 新生成的页面没跑过同步就是这样）：由本地服务的 /api/canvas/pages 现扫目录得来，
     没有服务（直接双击打开）就是空的。列进页面库并标「未登记」，不用等同步也能搜到、能拖进流程 */
  var 未登记页面 = [];
  function 全部页面() {
    var pages = (window.页面索引 && window.页面索引.页面) || {}, out = [];
    Object.keys(pages).forEach(function (file) { out.push({ 文件: file, 名称: pages[file].名称 || T.文件基名(file) }); });
    未登记页面.forEach(function (p) { if (!pages[p.文件]) out.push({ 文件: p.文件, 名称: p.名称 || T.文件基名(p.文件), 未登记: true }); });
    out.sort(function (a, b) { return a.文件 < b.文件 ? -1 : a.文件 > b.文件 ? 1 : 0; });
    return out;
  }
  function 刷新页面库() {
    if (!有服务) return;
    var 表 = (window.页面索引 && window.页面索引.页面) || {};
    服务请求("/api/canvas/pages", { cache: "no-store", headers: { "x-canvas-token": window.画布本地服务.令牌 } })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j || !j.ok || !Array.isArray(j.页面)) return;
        /* 页面库只放原型页（标注页在流程里是另一类，用「标注」下拉选）；索引里已有的不算 */
        var 下 = j.页面.filter(function (p) { return p.文件.indexOf("原型/") === 0 && !表[p.文件]; });
        var 变了 = JSON.stringify(下) !== JSON.stringify(未登记页面);
        未登记页面 = 下;
        if (变了) { 存在性 = {}; renderLibrary(); if (sel) fillForm(); }
      })
      .catch(function () { /* 列不出来就只按索引显示 */ });
  }
  function 建快照索引() { 快照图 = {}; if (!快照表) return; Object.keys(快照表).forEach(function (k) { var b = k.split("?")[0]; if (!快照图[b]) 快照图[b] = 快照表[k]; }); }
  function 缩略图地址(file) {
    if (!快照表) return "";
    var 条 = 快照表[file] || 快照表[String(file || "").split("?")[0]] || 快照图[String(file || "").split("?")[0]];
    return 条 && 条.文件 ? "../" + 条.文件 : "";
  }
  function 缩略图元素(file, cls) {
    var th = T.el("div", cls), src = 缩略图地址(file);
    if (src) th.style.backgroundImage = "url('" + src + "')"; else { th.classList.add("is-empty"); th.innerHTML = 图标("page", 20); }
    return th;
  }
  function 当前流程里的页面(file) { var p = 帧(); return p ? (p.页面 || []).filter(function (x) { return String(x.文件 || "").split("?")[0] === file; })[0] : null; }
  function 核对存在性() {
    if (!有服务) return;
    全部页面().forEach(function (p) {
      if (存在性[p.文件] !== undefined) return;
      存在性[p.文件] = true;
      fetch("../" + encodeURI(p.文件), { cache: "no-store", method: "HEAD" }).then(function (r) { if (!r.ok) { 存在性[p.文件] = false; renderLibrary(); } }).catch(function () {});
    });
  }
  function renderLibrary() {
    var host = $("library"), q = ($("pageSearch").value || "").trim();
    if (!host) return;
    host.innerHTML = "";
    /* 搜索是模糊匹配（子串 / 按顺序的字 / 拼音首字母，见 工作台公共.js 的 模糊匹配）；没输入时按文件名顺序列全部 */
    var 候选 = 全部页面().map(function (p) { return { 文件: p.文件, 名称: p.名称, 未登记: p.未登记, 文本: p.名称 + " " + T.文件基名(p.文件) + " " + p.文件 }; });
    var list = q ? T.模糊匹配(候选, q) : 候选;
    $("libraryCount").textContent = String(list.length);
    if (!list.length) { host.appendChild(T.el("div", "lib-empty", "没有匹配的页面。换个说法试试（拼音首字母也行），或点下面的「去拼一个新页面」。")); return; }
    list.forEach(function (p) {
      var missing = 存在性[p.文件] === false, hit = 当前流程里的页面(p.文件), used = !!hit, usedHidden = used && 隐藏(hit);
      var tile = T.el("div", "lib-item" + (missing ? " is-missing" : "") + (used ? " is-used" : "") + (p.未登记 ? " is-unregistered" : ""));
      tile.setAttribute("role", "listitem"); tile.draggable = !missing; tile.dataset.file = p.文件; tile.tabIndex = 0;
      tile.title = missing ? "找不到这个页面文件：" + p.文件
        : usedHidden ? "这条流程里有它，目前是隐藏的（画布上不显示）：要放回画布，在步骤列表里点它旁边的「显示」"
        : p.未登记 ? "目录里有这个页面文件，但还没进 页面索引.js（没跑过同步）。可以先加进流程；保存后跑一次同步（sync / verify）就登记了"
        : "点一下加到流程末尾，或拖到中间的步骤列表里" + (used ? "（这条流程里已经有它）" : "");
      tile.appendChild(缩略图元素(p.文件, "lib-item__thumb"));
      var info = T.el("div", "lib-item__text");
      var name = T.el("b", "", p.名称); name.title = p.名称; info.appendChild(name);
      info.appendChild(T.el("small", "", T.文件基名(p.文件) + (missing ? "（文件不存在）" : "")));
      var add = T.el("button", "lib-item__add"); add.type = "button"; add.innerHTML = 图标("plus", 13); add.title = "加到流程末尾"; add.setAttribute("aria-label", "把「" + p.名称 + "」加入流程");
      tile.appendChild(info); tile.appendChild(add);
      tile.onclick = function () { if (!missing) 从页面库加入(p.文件, p.名称); };
      tile.onkeydown = function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); if (!missing) 从页面库加入(p.文件, p.名称); } };
      tile.ondragstart = function (e) {
        if (missing) { e.preventDefault(); return; }
        拖动中 = true; 拖动数据 = { kind: "library", 文件: p.文件, 名称: p.名称 };
        document.body.classList.add("is-dragging"); tile.classList.add("dragging");
        if (e.dataTransfer) { e.dataTransfer.effectAllowed = "copy"; e.dataTransfer.setData("text/plain", JSON.stringify(拖动数据)); }
      };
      tile.ondragend = function () { 清拖拽(); };
      host.appendChild(tile);
    });
    核对存在性();
  }
  function 清拖拽() {
    拖动中 = false; 拖动数据 = null; document.body.classList.remove("is-dragging"); clearDropMarks();
    Array.prototype.forEach.call(document.querySelectorAll(".dragging"), function (x) { x.classList.remove("dragging"); });
    if (待重绘) { 待重绘 = false; renderList(); }
  }
  function 从页面库加入(file, name) {
    if (!清单.流程框.length) { 新建流程对话框().then(function (ok) { if (ok) 从页面库加入(file, name); }); return; }
    插入页面({ kind: "library", 文件: file, 名称: name || T.文件基名(file) }, activeFrame, (帧().页面 || []).length);
  }

  /* ---------- 画布摆法（与排版引擎同一套规则）：列表按顺序显示，摆放方式只在右侧调整 ----------
     画布上看不到隐藏的步骤，所以编号、行、列都按「可见的那几页」算，再对回列表里的下标 */
  function 编号表() {
    try {
      var api = window.画布目标;
      if (!api) return [];
      var out = [];
      api.页面表(可见清单()).forEach(function (e) {
        var full = 某框可见页面(e.框序)[e.页序];
        if (full) out.push({ 框序: e.框序, 页序: 清单.流程框[e.框序].页面.indexOf(full), 编号: e.编号, 名称: e.名称, 文件名: e.文件名 });
      });
      return out;
    } catch (err) { return []; }
  }
  function 单元(pages) {
    var cells = [], nextCol = 0, lastRow = null;
    pages.forEach(function (p, i) {
      var stacked = p.叠放 !== undefined;
      var row = p.行 !== undefined ? Number(p.行) : (lastRow === null ? 0 : lastRow);
      if (lastRow !== null && row !== lastRow) nextCol = (i > 0 && pages[i - 1].箭头) ? cells[cells.length - 1].col : 0;
      lastRow = row;
      var col = p.列 !== undefined ? Number(p.列) : (stacked && cells.length ? cells[cells.length - 1].col : nextCol++);
      cells.push({ row: row, col: col, stack: p.叠放 !== undefined ? Number(p.叠放) : 0 });
    });
    return cells;
  }
  /* 这一步的摆法跟谁比：可见的按可见的那几页算；隐藏的按整份算（显示出来之前先给它一个摆法） */
  function 摆放依据(fi, p) { return 隐藏(p) ? (清单.流程框[fi].页面 || []) : 某框可见页面(fi); }
  function 摆放方式(fi, pi) {
    var all = 清单.流程框[fi].页面 || [], p = all[pi];
    if (!p) return "inline";
    if (p.叠放 !== undefined) return "stack";
    var list = 摆放依据(fi, p), i = list.indexOf(p);
    if (i <= 0) return "inline";
    var cells = 单元(list);
    return cells[i].row !== cells[i - 1].row ? "newline" : "inline";
  }
  function 编号of(fi, pi) {
    var e = 编号表().filter(function (n) { return n.框序 === fi && n.页序 === pi; })[0];
    return e && e.编号 ? e.编号 : String(pi + 1);
  }
  function 分支名(b, fi) {
    if (!window.画布目标 || b.到 === undefined || b.到 === "") return "";
    /* 数字目标 = 本框内页面的序数（画布上隐藏的不占位，按可见的算）；字符串目标按整份清单解析，隐藏的也认得出名字 */
    var hit = window.画布目标.解析目标(typeof b.到 === "number" ? 可见清单() : 清单, b.到, fi);
    return hit ? hit.条目.名称 : String(b.到);
  }
  /* 这个目标指向的是不是一条隐藏的步骤（按整份清单找；数字目标不做这个判断） */
  function 目标已隐藏(to, fi) {
    var api = window.画布目标;
    if (!api || typeof to === "number") return false;
    var hit = api.解析目标(清单, to, fi);
    return !!(hit && 隐藏(清单.流程框[hit.框序].页面[hit.页序]));
  }
  /* 全画布里指向某一步的分支 / 对齐有几处（隐藏这一步时提醒用） */
  function 指向这一步的连线数(fi, pi) {
    var api = window.画布目标, n = 0;
    if (!api) return 0;
    清单.流程框.forEach(function (f, i) {
      (f.页面 || []).forEach(function (p) {
        if (隐藏(p)) return;
        分支列表(p).concat(p.锚 !== undefined && p.锚 !== "" ? [{ 到: p.锚 }] : []).forEach(function (b) {
          if (!b || typeof b !== "object" || b.到 === undefined || b.到 === "" || typeof b.到 === "number") return;
          var hit = api.解析目标(清单, b.到, i);
          if (hit && hit.框序 === fi && hit.页序 === pi) n += 1;
        });
      });
    });
    return n;
  }
  /* 分支双形态归一：清单契约允许单分支写对象（分支: { 到, 文字 }）、多分支写数组；
     拼装台统一按列表处理，别的地方不再各自判断 */
  function 分支列表(p) {
    return Array.isArray(p.分支) ? p.分支 : (p.分支 ? [p.分支] : []);
  }

  /* ---------- 流程标签页与步骤列表 ---------- */
  function renderTabs() {
    var host = $("flowTabs"); host.innerHTML = "";
    if (activeFrame >= 清单.流程框.length) activeFrame = Math.max(0, 清单.流程框.length - 1);
    清单.流程框.forEach(function (f, fi) {
      var tab = T.el("button", "flow-tab" + (fi === activeFrame ? " active" : ""));
      var hid = 某框隐藏数(fi);
      tab.type = "button"; tab.setAttribute("role", "tab"); tab.setAttribute("aria-selected", fi === activeFrame ? "true" : "false");
      tab.title = "第 " + (fi + 1) + " 条流程：" + (f.名称 || "未命名流程") + (hid ? "（另有 " + hid + " 步隐藏着）" : "");
      tab.appendChild(T.el("span", "flow-tab__name", f.名称 || "未命名流程"));
      tab.appendChild(T.el("span", "flow-tab__n", String((f.页面 || []).length - hid)));
      tab.onclick = function () { if (fi === activeFrame) return; activeFrame = fi; sel = null; renderTabs(); renderList(); fillForm(); markPreviewStale(); schedulePreview(); };
      host.appendChild(tab);
    });
  }
  function clearDropMarks() {
    Array.prototype.forEach.call(document.querySelectorAll(".drop-before,.drop-after"), function (x) { x.classList.remove("drop-before", "drop-after"); });
    $("stepsWrap").classList.remove("is-over-end");
  }
  function 取拖动(e) { if (拖动数据) return 拖动数据; try { var d = JSON.parse(e.dataTransfer ? e.dataTransfer.getData("text/plain") : ""); return d && d.kind ? d : null; } catch (err) { return null; } }
  function 绑定放置目标(node, 求索引) {
    node.addEventListener("dragenter", function (e) { if (拖动中) e.preventDefault(); });
    node.addEventListener("dragover", function (e) { if (!拖动中) return; e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = "copy"; });
  }
  function 步骤行(fi, p, pi, pages) {
    var item = T.el("div", "step-item"); item.dataset.index = String(pi);
    var hid = 隐藏(p);
    var row = T.el("div", "step" + (sel && sel.frame === fi && sel.page === pi ? " sel" : "") + (hid ? " is-hidden" : ""));
    row.draggable = true; row.tabIndex = 0; row.setAttribute("role", "button");
    row.setAttribute("aria-label", "第 " + (pi + 1) + " 步：" + 页面显示名(p) + (hid ? "（已隐藏）" : "") + "，点一下修改设置，拖动调整顺序");
    var grip = T.el("span", "step__grip"); grip.title = "按住拖动，调整步骤先后"; grip.innerHTML = 图标("drag", 16); row.appendChild(grip);
    row.appendChild(T.el("span", "step__num", String(pi + 1)));
    row.appendChild(缩略图元素(p.文件, "step__thumb"));
    var main = T.el("div", "step__main");
    var title = T.el("div", "step__title");
    var t = T.el("span", "t", 页面显示名(p)); t.title = 页面显示名(p) + " · " + T.文件基名(p.文件); title.appendChild(t);
    if (hid) { var hb = T.el("span", "badge badge--hidden", "已隐藏"); hb.title = "画布上不显示这一步：清单里注释掉了这一行"; title.appendChild(hb); }
    var 参 = T.文件参数(p.文件);
    if (参) title.appendChild(T.el("span", "badge badge--brand", 参.replace(/^scene=/, "状态：")));
    if (p.叠放 !== undefined) title.appendChild(T.el("span", "badge", "叠放 " + p.叠放));
    else if (摆放方式(fi, pi) === "newline") title.appendChild(T.el("span", "badge", "另起一行"));
    main.appendChild(title);
    var meta = T.el("div", "step__meta");
    if (p.标题色) { var dot = T.el("span", "dot"); dot.style.background = p.标题色; dot.title = "名字颜色 " + p.标题色; meta.appendChild(dot); }
    meta.appendChild(T.el("span", "fname", T.文件基名(p.文件) + (p.标注 ? " · 有标注" : "")));
    var 分支数 = 分支列表(p).length;
    if (分支数) meta.appendChild(T.el("span", "badge", "分支 " + 分支数));
    main.appendChild(meta); row.appendChild(main);
    /* 工具：隐藏 / 显示（眼睛）、复制、移出。隐藏着的行上「显示」按钮常亮，不然找不到怎么放回来 */
    var tools = T.el("div", "step__tools");
    [[hid ? "eye" : "eyeOff", hid ? "显示：把这一步放回画布（去掉清单里行首的注释）" : "隐藏：画布上不显示这一步（清单里注释掉这一行，随时可以再显示）", false, "toggle", function () { 切换隐藏(fi, pi); }],
      ["duplicate", "复制一份放在后面", false, "", function () { 复制页(fi, pi); }],
      ["trash", hid ? "从流程里删掉这一行（不删页面文件）" : "从流程移出（不删页面文件）", true, "", function () { 移出(fi, pi); }]].forEach(function (x) {
      var b = T.el("button", "step__tool" + (x[2] ? " step__tool--danger" : "") + (x[3] ? " step__tool--" + x[3] : "")); b.type = "button"; b.innerHTML = 图标(x[0], 14); b.title = x[1]; b.setAttribute("aria-label", x[1]); b.draggable = false;
      b.onmousedown = function (e) { e.stopPropagation(); };
      b.onclick = function (e) { e.stopPropagation(); x[4](); };
      tools.appendChild(b);
    });
    row.appendChild(tools); item.appendChild(row);

    row.onclick = function () { selectPage(fi, pi); };
    row.onkeydown = function (e) { if (e.target !== row) return; if (e.key === "Enter" || e.key === " ") { e.preventDefault(); selectPage(fi, pi); } };
    row.ondragstart = function (e) {
      拖动中 = true; 拖动数据 = { kind: "page", frame: fi, index: pi };
      row.classList.add("dragging"); document.body.classList.add("is-dragging");
      if (e.dataTransfer) { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", JSON.stringify(拖动数据)); }
    };
    row.ondragend = function () { 清拖拽(); };
    row.addEventListener("dragover", function (e) {
      if (!拖动中) return; e.preventDefault(); e.stopPropagation();
      var rect = row.getBoundingClientRect(), before = e.clientY < rect.top + rect.height / 2;
      Array.prototype.forEach.call(document.querySelectorAll(".drop-before,.drop-after"), function (x) { if (x !== item) x.classList.remove("drop-before", "drop-after"); });
      $("stepsWrap").classList.remove("is-over-end");
      item.classList.toggle("drop-before", before); item.classList.toggle("drop-after", !before);
      if (e.dataTransfer) e.dataTransfer.dropEffect = 拖动数据 && 拖动数据.kind === "page" ? "move" : "copy";
    });
    row.addEventListener("drop", function (e) {
      if (!拖动中) return; e.preventDefault(); e.stopPropagation();
      var before = item.classList.contains("drop-before"); clearDropMarks();
      var d = 取拖动(e); if (!d) { 清拖拽(); return; }
      插入页面(d, fi, pi + (before ? 0 : 1));
    });
    return item;
  }
  /* 步骤下面的连接条：箭头文字、插入按钮、分支小标签。画布上看不到隐藏的步骤——
     隐藏的步骤自己那条线不画（整条变灰）；它前面一步的线越过它连到下一张可见的页面；
     后面没有可见的步骤了，画布上的流程就在那一步结束 */
  function 连接条(fi, p, pi, pages) {
    var hid = 隐藏(p), last = pi === pages.length - 1, k, nextVis = -1;
    for (k = pi + 1; k < pages.length; k++) if (!隐藏(pages[k])) { nextVis = k; break; }
    var 画布到此 = !hid && nextVis < 0;          /* 画布上这一步是最后一张可见的 */
    var box = T.el("div", "step-after" + ((last || 画布到此) ? " step-after--end" : "") + (hid ? " is-hidden" : ""));
    if (last || 画布到此) {
      var end = T.el("span", "step-after__end"); end.innerHTML = 图标("check", 12) + "<span></span>";
      end.querySelector("span").textContent = 画布到此 && !last ? "画布上的流程到这里结束（后面的步骤隐藏着）" : "流程结束（下一步可加在这里）";
      box.appendChild(end);
    } else {
      var btn = T.el("button", "step-after__btn" + (p.箭头 ? "" : " is-empty")); btn.type = "button";
      btn.title = p.箭头 ? "连线文字：" + p.箭头 + "（点一下修改）" : "点一下写连线文字（不写就不连线，下一页另起一行）";
      if (hid) btn.title = "连线文字：" + (p.箭头 || "（还没写）") + "（这一步隐藏时这条线不画；点一下修改）";
      btn.innerHTML = 图标("arrowRight", 12) + "<span></span>";
      btn.querySelector("span").textContent = p.箭头 || "写连线文字";
      if (p.箭头文字色) btn.style.color = p.箭头文字色;
      btn.onclick = function (e) { e.stopPropagation(); selectPage(fi, pi, "fArrow"); };
      box.appendChild(btn);
      if (!hid && nextVis > pi + 1) {
        var skip = T.el("span", "step-after__skip");
        skip.textContent = p.箭头 ? "跳过隐藏的步骤，连到「" + 页面显示名(pages[nextVis]) + "」" : "后面 " + (nextVis - pi - 1) + " 步隐藏着";
        skip.title = "画布上没有隐藏的步骤：" + (p.箭头 ? "这一步的连线直接连到下一张可见的页面「" + 页面显示名(pages[nextVis]) + "」" : "写了连线文字，就连到下一张可见的页面「" + 页面显示名(pages[nextVis]) + "」");
        box.appendChild(skip);
      }
    }
    var plus = T.el("button", "step-after__plus"); plus.type = "button"; plus.innerHTML = 图标("plus", 12); plus.title = "在这一步后面插入页面"; plus.setAttribute("aria-label", "在这一步后面插入页面");
    plus.onclick = function (e) { e.stopPropagation(); 插入页面对话框(fi, pi + 1); };
    box.appendChild(plus);
    分支列表(p).forEach(function (b) {
      var 目标藏 = !!b.到 && 目标已隐藏(b.到, fi);
      var pill = T.el("button", "step-branch" + (!b.到 || 目标藏 ? " step-branch--warn" : "")); pill.type = "button";
      var 名 = 分支名(b, fi);
      pill.innerHTML = 图标("fork", 11) + "<b></b>" + (名 ? "<span></span>" : "");
      pill.querySelector("b").textContent = (b.文字 || "分支") + (名 ? " → " : "");
      if (名) pill.querySelector("span").textContent = 名 + (目标藏 ? "（已隐藏）" : "");
      if (!b.到) { pill.querySelector("b").textContent = "未选去向"; }
      pill.title = !b.到 ? "分支还没选去向：点一下修改" : 目标藏 ? "分支指向的「" + 名 + "」已隐藏：隐藏期间这条线不画（点一下修改去向）" : "分支：点一下修改去向";
      pill.onclick = function (e) { e.stopPropagation(); selectPage(fi, pi, "branchList"); };
      box.appendChild(pill);
    });
    return box;
  }
  function renderList() {
    if (拖动中) { 待重绘 = true; return; }
    renderTabs();
    var host = $("stepList"); host.innerHTML = "";
    var frame = 帧();
    if (!frame) {
      $("flowSummary").textContent = "还没有流程";
      var empty = T.el("div", "mf-empty");
      empty.innerHTML = '<div class="mf-empty__art">' + 图标("flow", 26) + '</div><b>先新建一条流程</b><p>一条流程就是一整条操作路径，例如「报销申请」。新建后，把左边页面库里的页面点进来或拖进来就行。</p>';
      var b = T.el("button", "wb-btn wb-btn--primary"); b.type = "button"; b.textContent = "＋ 新建流程"; b.onclick = 新建流程对话框;
      empty.appendChild(b); host.appendChild(empty);
      $("flowHint").innerHTML = "";
      return;
    }
    var pages = frame.页面 || [], rows = 0, 藏 = 某框隐藏数(activeFrame);
    $("flowSummary").textContent = "「" + (frame.名称 || "未命名流程") + "」共 " + pages.length + " 步" + (藏 ? "（其中 " + 藏 + " 步隐藏，画布上不显示）" : "") + (pages.length ? " · 从上到下就是操作顺序" : "");
    if (!pages.length) {
      var e = T.el("div", "mf-empty mf-empty--small");
      e.innerHTML = "<b>这条流程还没有步骤</b><p>点左边页面库里的任意页面，或者点下面的「添加步骤」挑一个加进来。</p>";
      var add0 = T.el("button", "wb-btn wb-btn--primary wb-btn--sm"); add0.type = "button"; add0.textContent = "＋ 添加第一步";
      add0.onclick = function () { 插入页面对话框(activeFrame, 0); };
      e.appendChild(add0); host.appendChild(e);
    } else {
      pages.forEach(function (p, pi) {
        var item = 步骤行(activeFrame, p, pi, pages);
        item.appendChild(连接条(activeFrame, p, pi, pages));
        host.appendChild(item);
      });
    }
    $("flowHint").innerHTML = 图标("info", 13) + "<span>提示：按住步骤左边的小点「⠿」拖动可以换顺序；按住页面库里的页面直接拖进列表，会在松手的位置插入；步骤右边的眼睛按钮可以隐藏 / 显示这一步（隐藏 = 清单里注释掉这一行，画布上不显示）。</span>";
    var addBtn = $("btnAddStep"); addBtn.textContent = pages.length ? "＋ 添加步骤" : "＋ 添加第一步";
  }
  function 绑定末尾放置() {
    var wrap = $("stepsWrap");
    wrap.addEventListener("dragover", function (e) {
      if (!拖动中) return;
      var t = e.target;
      if (t && t.closest && (t.closest(".step-item") || t.closest(".step-after"))) return;
      e.preventDefault(); clearDropMarks(); wrap.classList.add("is-over-end");
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    });
    wrap.addEventListener("drop", function (e) {
      if (!拖动中) return;
      var t = e.target;
      if (t && t.closest && (t.closest(".step-item") || t.closest(".step-after"))) return;
      e.preventDefault(); clearDropMarks();
      var d = 取拖动(e); if (!d) { 清拖拽(); return; }
      if (!帧()) { 清拖拽(); return; }
      插入页面(d, activeFrame, (帧().页面 || []).length);
    });
    wrap.addEventListener("dragleave", function (e) { if (e.target === wrap) wrap.classList.remove("is-over-end"); });
  }
  function selectPage(fi, pi, focusId) {
    sel = { frame: fi, page: pi }; activeFrame = fi;
    renderList(); fillForm(); updateState();
    if (focusId) { var el = $(focusId); if (el) { el.focus(); if (el.select) el.select(); } }
  }
  /* 把页面插到 fi 流程的第 at 个位置（at = pages.length 表示放到末尾） */
  function 插入页面(data, fi, at) {
    var frame = 清单.流程框[fi]; if (!frame) return;
    var pages = frame.页面 || [];
    var 说明 = "";
    if (data.kind === "page" && data.frame !== fi) {
      say("不能直接拖到另一条流程里：先切到那条流程，再从页面库把它加进去（或在右侧改「显示哪个页面」）", true);
      T.提示("跨流程拖动暂不支持，请从页面库添加", "warn"); return;
    }
    remember(true);
    var entry;
    if (data.kind === "library") entry = 发身份({ 文件: data.文件, 名称: data.名称 || T.文件基名(data.文件) });
    else {
      if (data.index < 0 || data.index >= pages.length) { 清拖拽(); return; }
      entry = pages.splice(data.index, 1)[0];
      if (data.index < at) at -= 1;
    }
    if (at < 0) at = 0; if (at > pages.length) at = pages.length;
    pages.splice(at, 0, entry);
    frame.页面 = pages;
    sel = { frame: fi, page: at };
    已改(true);
    if (data.kind === "library") 说明 = "已把「" + 页面显示名(entry) + "」加到流程「" + (frame.名称 || "未命名") + "」的第 " + (at + 1) + " 步（保存后生效）";
    else 说明 = "已把「" + 页面显示名(entry) + "」移到第 " + (at + 1) + " 步（保存后生效）";
    say(说明);
    var row = $("stepList").querySelectorAll(".step")[at];
    if (row && row.scrollIntoView) row.scrollIntoView({ block: "nearest" });
  }
  function 移动(fi, pi, delta) {
    var pages = 清单.流程框[fi].页面 || [], j = pi + delta;
    if (j < 0 || j >= pages.length) return;
    remember(true);
    var tmp = pages[pi]; pages[pi] = pages[j]; pages[j] = tmp;
    sel = { frame: fi, page: j };
    已改(true); say("已把「" + 页面显示名(pages[j]) + "」移到第 " + (j + 1) + " 步（保存后生效）");
  }
  function 复制页(fi, pi) {
    var pages = 清单.流程框[fi].页面 || [], src = pages[pi]; if (!src) return;
    remember(true);
    var copy = 发身份(clone(src)); delete copy.叠放; delete copy.列;
    设隐藏(copy, 隐藏(src));                       /* 复制一份隐藏的，副本也先隐藏着（画布不因为复制而多出一页） */
    pages.splice(pi + 1, 0, copy); sel = { frame: fi, page: pi + 1 };
    已改(true); say("已复制一份「" + 页面显示名(copy) + "」放在后面（保存后生效）");
  }
  /* 隐藏 / 显示这一步：隐藏 = 清单里把这一行注释掉。可逆、保存前不落盘，所以不用确认；
     有分支 / 对齐指着它时提醒一句（隐藏期间那几条线不画，右侧流程检查里也列着） */
  function 切换隐藏(fi, pi) {
    var p = (清单.流程框[fi].页面 || [])[pi]; if (!p) return;
    remember(true);
    var on = !隐藏(p), 名 = 页面显示名(p);
    设隐藏(p, on);
    已改(true);
    if (on) {
      var n = 指向这一步的连线数(fi, pi);
      say("已隐藏「" + 名 + "」（保存后生效）：画布上不显示这一步，清单里注释掉这一行；想放回来点眼睛按钮");
      if (n) T.提示("有 " + n + " 处分支 / 对齐指向「" + 名 + "」：隐藏期间这几条线不画（右侧流程检查里有说明）", "warn");
    } else say("已显示「" + 名 + "」（保存后生效）：回到画布");
  }
  function 移出(fi, pi) {
    var p = (清单.流程框[fi].页面 || [])[pi]; if (!p) return;
    var hid = 隐藏(p);
    T.确认("把「" + 页面显示名(p) + "」移出这条流程？", hid ? "这一步现在是隐藏的：移出后清单里那一行注释会一起去掉，页面文件不会被删除；之后还可以从左边页面库再加回来。"
      : "只是从流程里拿掉这一步，页面文件不会被删除；之后还可以从左边页面库再加回来。", "移出流程", true)
      .then(function (ok) { if (!ok) return; remember(true); 清单.流程框[fi].页面.splice(pi, 1); if (sel && sel.frame === fi) sel = null; 已改(true); say("已移出（保存后生效）"); });
  }
  /* 当前流程往上 / 往下挪一位：画布上虚线框从上到下的顺序跟着变（保存时整段流程框按新顺序写回） */
  function 移动流程(delta) {
    var fs = 清单.流程框, j = activeFrame + delta;
    if (j < 0 || j >= fs.length) return;
    remember(true);
    fs.splice(j, 0, fs.splice(activeFrame, 1)[0]);
    activeFrame = j; if (sel) sel.frame = j;
    已改(true);
    say("已把流程「" + (帧().名称 || "未命名") + "」" + (delta < 0 ? "往上" : "往下") + "挪了一位（保存后生效）");
  }
  function 新建流程对话框() {
    return T.输入("新建一条流程", "一条流程就是一整条操作路径，例如「报销申请」「成员审批」。", {
      标签: "流程名称", 值: "新流程 " + (清单.流程框.length + 1), 提示: "例如：报销申请",
      校验: function (v) { if (!v.trim()) return "先给流程起个名字"; if (T.名称非法(v)) return "流程名字里不能有尖括号 < >"; return ""; }
    }, "创建流程").then(function (name) {
      if (name === null) return false;
      remember(true);
      清单.流程框.push(发身份({ 名称: name.trim(), 页面: [] }));
      activeFrame = 清单.流程框.length - 1; sel = null;
      已改(true); say("已新建流程「" + name.trim() + "」，现在可以从左边页面库加页面了（保存后生效）");
      return true;
    });
  }
  function 插入页面对话框(fi, at) {
    var pages = 全部页面();
    if (!pages.length) { T.提示("页面库里还没有页面，先去「拼页面」新建一个吧", "warn"); return; }
    var 名称表 = {};
    var 选项 = pages.map(function (p) { 名称表[p.文件] = p.名称; return T.下拉选项(p.文件, p.名称, T.文件基名(p.文件), /\.page\.js$/i.test(p.文件) ? "声明式页面" : "HTML 页面"); });
    var frame = 清单.流程框[fi], total = (frame.页面 || []).length;
    var 位置 = total === 0 ? "作为第一步" : (at >= total ? "放在最后一步后面" : (at === 0 ? "放在最前面" : "放在第 " + at + " 步后面"));
    T.对话框({
      标题: "添加一个步骤" + (total ? "（" + 位置 + "）" : ""),
      说明: "选一个页面放进流程。加进来以后，可以拖动它换顺序，也可以在右边改名字和连线。",
      选择: { 标签: "选择页面", 选项: 选项, 值: 选项[0].值 },
      确定文字: "加进流程"
    }).then(function (file) { if (file === null) return; 插入页面({ kind: "library", 文件: file, 名称: 名称表[file] }, fi, at); });
  }

  /* ---------- 右侧设置面板：全部点选 / 下拉，选项写成「中文 · 原始名」 ---------- */
  /* 分支「到」与「锚」的目标下拉：只列当前虚线框（这条流程）里的页面卡，选项写成画布卡片上的
     样子「编号 名字」——用户在画布上看到什么，下拉里就是什么。写进文件的值仍按唯一性挑最稳的
     写法（本框内名称唯一 → 名称；其次文件名；再退到画布编号），与引擎「先本框再跨框」的解析
     规则一致，跨框同名也不会解析错。 */
  function 目标选项(当前框, 当前页序) {
    var list = 编号表().filter(function (e) { return e.框序 === 当前框; });
    var 名称数 = {}, 文件数 = {};
    list.forEach(function (e) { 名称数[e.名称] = (名称数[e.名称] || 0) + 1; 文件数[e.文件名] = (文件数[e.文件名] || 0) + 1; });
    return list.map(function (e) {
      var value = 名称数[e.名称] === 1 ? e.名称 : (文件数[e.文件名] === 1 ? e.文件名 : e.编号);
      var 画布名 = (e.编号 ? e.编号 + " " : "") + e.名称;
      var o = T.下拉选项(value, 画布名, 画布名);
      o.次 = e.文件名 !== e.名称 ? e.文件名 : "";
      if (e.框序 === 当前框 && e.页序 === 当前页序) { o.中文 = 画布名 + "（就是这一页）"; o.原始 = o.中文; o.次 = ""; o.禁用 = true; }
      return o;
    });
  }
  function 空选项(文字) { return T.下拉选项("", 文字 || "不指定"); }
  function 页面文件选项() {
    return 全部页面().map(function (p) { return T.下拉选项(p.文件, p.名称, T.文件基名(p.文件), /\.page\.js$/i.test(p.文件) ? "声明式页面" : "HTML 页面"); });
  }
  function 标注选项() {
    var annots = (window.页面索引 && window.页面索引.标注) || {};
    return Object.keys(annots).sort().map(function (f) { return T.下拉选项(f, f.replace(/^标注\//, "").replace(/\.html$/i, ""), f); });
  }
  function 取页面状态(file) {
    var base = String(file || "").split("?")[0];
    if (!/\.page\.js$/i.test(base)) return Promise.resolve([]);
    if (状态缓存[base]) return 状态缓存[base];
    状态缓存[base] = new Promise(function (resolve) {
      var s = document.createElement("script"), prev = window.画布页面;
      s.src = "../" + encodeURI(base) + "?t=" + Date.now();
      s.onload = function () { s.remove(); var d = window.画布页面; window.画布页面 = prev; resolve(d && d.状态 && typeof d.状态 === "object" ? Object.keys(d.状态) : []); };
      s.onerror = function () { s.remove(); window.画布页面 = prev; resolve([]); };
      document.head.appendChild(s);
    });
    return 状态缓存[base];
  }
  /* 当前文件带的场景参数值：文件 = 基名 + "?scene=done" → "done"；没有 scene 参数 → ""。
     其他参数（tab=x 这类）不当作状态。 */
  function 当前场景值(file) {
    var m = T.文件参数(file).match(/^scene=([^&]*)/);
    return m ? m[1] : "";
  }
  /* 选状态（两种页面通用）：状态值写进文件参数 ?scene=…；名字沿用「页面名 · 状态」的自动拼法 */
  function 设页面状态(状态值) {
    var p = 当前页(); if (!p) return;
    remember(true);
    var base = String(p.文件 || "").split("?")[0], scene = String(状态值 || "").trim();
    var lib = 全部页面().filter(function (x) { return x.文件 === base; })[0], libName = lib ? lib.名称 : T.文件基名(base);
    p.文件 = base + (scene ? "?scene=" + scene : "");
    if (!p.名称 || p.名称 === libName || p.名称.indexOf(libName + " · ") === 0) p.名称 = libName + (scene ? " · " + scene : "");
    已改(true);
    say(scene ? "这一步现在显示状态「" + scene + "」（保存后生效）" : "这一步现在显示完整页面（保存后生效）");
  }
  function 用色板(host, 色表, getter, setter) {
    var touched = false;
    function paint() {
      T.色板(host, 色表, getter(), function (v, ev) {
        if (ev === "input") {
          if (!touched) { remember(); touched = true; }
          setter(v); hasChanges = true; updateState(); markPreviewStale(); schedulePreview();
        } else if (ev === "change") { touched = false; setter(v); 已改(true); }
        else { remember(true); setter(v); 已改(true); }
      });
    }
    paint();
  }
  function renderColors() {
    var p = 当前页(); if (!p) return;
    用色板($("fColor"), 颜色表, function () { return p.标题色 || ""; }, function (c) { if (c) p.标题色 = c; else delete p.标题色; });
    用色板($("fArrowColor"), 颜色表, function () { return p.箭头文字色 || ""; }, function (c) { if (c) p.箭头文字色 = c; else delete p.箭头文字色; });
    /* 自动流转（2.3）：到下一步的箭头是系统自动的 → 画虚线，体检不要求页面上有对应的跳转 */
    var autoHost = $("fAuto"); autoHost.innerHTML = "";
    autoHost.appendChild(T.开关(!!p.自动, p.自动 ? "虚线：系统自动走到下一步" : "实线：用户点出来的", function (on) {
      var cur = 当前页(); if (!cur) return;
      remember(true);
      if (on) cur.自动 = true; else delete cur.自动;
      已改(true);
    }));
    $("fieldAnnotColor").hidden = !p.标注;
    if (p.标注) 用色板($("fAnnotColor"), 颜色表, function () { return p.标注名称色 || ""; }, function (c) { if (c) p.标注名称色 = c; else delete p.标注名称色; });
  }
  function 绑定小输入(el, apply) {
    var 已记 = false;
    el.addEventListener("focus", function () { 已记 = false; });
    el.addEventListener("input", function () {
      if (!已记) { remember(true); 已记 = true; }
      apply(el.value); hasChanges = true; renderList(); showLint(); updateState(); markPreviewStale(); schedulePreview();
    });
    el.addEventListener("blur", function () { 已记 = false; schedulePreview(); });
  }
  /* 字段标签：主文字 + 可选的灰色原始字段名。必须用 DOM 拼，别把 HTML 串当纯文本传（会被原样显示） */
  function 字段标签(text, raw) {
    var s = T.el("span", "wb-field__label", text);
    if (raw) { s.appendChild(document.createTextNode(" ")); s.appendChild(T.el("span", "raw", raw)); }
    return s;
  }
  function renderBranches() {
    var host = $("branchList"); host.innerHTML = "";
    var p = 当前页(); if (!p) return;
    var branches = 分支列表(p);
    if (!branches.length) {
      var empty = T.el("div", "wb-empty"); empty.appendChild(document.createTextNode("还没有其他去向。"));
      var add0 = T.el("button", "text-btn"); add0.type = "button"; add0.textContent = "＋ 添加一条分支";
      add0.onclick = function () { var cur = 当前页(); if (!cur) return; remember(true); if (cur.分支 && !Array.isArray(cur.分支)) cur.分支 = [cur.分支]; (Array.isArray(cur.分支) ? cur.分支 : (cur.分支 = [])).push({ 到: "" }); 已改(true); var s = $("branchList").querySelector("select"); if (s) T.聚焦下拉(s); };
      empty.appendChild(add0); host.appendChild(empty); return;
    }
    branches.forEach(function (b, bi) {
      var row = T.el("div", "branch-card");
      var head = T.el("div", "branch-card__head");
      var ttl = T.el("span"); ttl.innerHTML = 图标("fork", 12) + "分支 " + (bi + 1); head.appendChild(ttl);
      var rm = T.el("button", "text-btn text-btn--danger"); rm.type = "button"; rm.innerHTML = 图标("trash", 12) + "删除"; rm.title = "删掉这条分支";
      rm.onclick = function () {
        var cur = 当前页(); if (!cur) return;
        remember(true);
        if (cur.分支 && !Array.isArray(cur.分支)) cur.分支 = [cur.分支];
        if (Array.isArray(cur.分支)) { cur.分支.splice(bi, 1); if (!cur.分支.length) delete cur.分支; }
        已改(true);
      };
      head.appendChild(rm); row.appendChild(head);
      var toWrap = T.el("div", "wb-field");
      toWrap.appendChild(字段标签("走到哪一页"));
      toWrap.appendChild(T.el("small", "wb-help", "只列这条流程（虚线框）里的页面；选项的名字就是画布卡片上的「编号 名字」。"));
      var to = T.el("select"); T.填下拉(to, [空选项("请选择页面")].concat(目标选项(sel.frame, sel.page)), b.到 === undefined ? "" : b.到, "（文件里现在写着的目标）");
      to.onchange = function () {
        var cur = 当前页(); if (!cur) return;
        var it = 分支列表(cur)[bi]; if (!it) return;
        remember(true);
        if (to.value === "") {
          delete it.到;
          if (!Array.isArray(cur.分支) && cur.分支 && !Object.keys(cur.分支).length) delete cur.分支;
        } else it.到 = to.value;
        已改(true);
      };
      toWrap.appendChild(to); row.appendChild(toWrap);
      T.美化下拉(to);
      var textWrap = T.el("div", "wb-field");
      textWrap.appendChild(字段标签("连线上的文字", "文字"));
      var text = T.el("input"); text.value = b.文字 || ""; text.placeholder = "例如：审核不通过"; text.maxLength = 60; text.autocomplete = "off";
      绑定小输入(text, function (v) { var cur = 当前页(); var it = cur && cur.分支 ? 分支列表(cur)[bi] : null; if (!it) return; if (v) it.文字 = v; else delete it.文字; });
      textWrap.appendChild(text); row.appendChild(textWrap);
      /* 自动流转（2.3）：这一支是系统自动的 → 画虚线，体检不要求页面上有对应的跳转 */
      var autoWrap = T.el("div", "wb-field");
      autoWrap.appendChild(T.开关(!!b.自动, b.自动 ? "虚线：系统自动" : "虚线：系统自动", function (on) {
        var cur = 当前页(); var it = cur && cur.分支 ? 分支列表(cur)[bi] : null; if (!it) return;
        remember(true);
        if (on) it.自动 = true; else delete it.自动;
        已改(true);
      }));
      row.appendChild(autoWrap);
      var colorWrap = T.el("div", "wb-field");
      colorWrap.appendChild(字段标签("这条线的颜色", "文字色"));
      var colorHost = T.el("div"); colorWrap.appendChild(colorHost); row.appendChild(colorWrap);
      用色板(colorHost, 颜色表, function () { var cur = 当前页(); var it = cur && cur.分支 ? 分支列表(cur)[bi] : null; return it ? (it.文字色 || "") : ""; },
        function (c) { var cur = 当前页(); var it = cur && cur.分支 ? 分支列表(cur)[bi] : null; if (it) { if (c) it.文字色 = c; else delete it.文字色; } });
      host.appendChild(row);
    });
  }
  function renderPlace() {
    var host = $("fPlace"); host.innerHTML = "";
    var p = 当前页(); if (!p || !sel) return;
    var mode = 摆放方式(sel.frame, sel.page), first = 摆放依据(sel.frame, p)[0] === p;
    [["inline", "接在上一页右边"], ["newline", "另起一行"], ["stack", "和上一页叠放"]].forEach(function (o) {
      var b = T.el("button", "seg__btn" + (mode === o[0] ? " active" : "")); b.type = "button"; b.setAttribute("role", "radio"); b.setAttribute("aria-checked", mode === o[0] ? "true" : "false");
      b.textContent = o[1];
      if (o[0] !== "inline" && first) { b.disabled = true; b.title = "第一步前面没有别的页面"; }
      b.onclick = function () { 设摆放方式(o[0]); };
      host.appendChild(b);
    });
    $("placeHelp").textContent = mode === "stack" ? "这一页叠在上一页下面、在同一列，适合放分支的几个结果；流程列表里它仍是下一步。" : mode === "newline" ? "这一页从画布的新一行开始；流程列表里的先后不变。" : "默认摆法：这一页接在上一页的右边。";
  }
  /* 「上一页」= 画布上它前面那张可见的页面（隐藏的不算）；给隐藏的步骤设摆法时按整份清单算 */
  function 设摆放方式(mode) {
    var p = 当前页(), fi = sel.frame; if (!p) return;
    var list = 摆放依据(fi, p), i = list.indexOf(p), prev = list[i - 1];
    if (!prev) return;
    remember(true);
    if (mode === "newline") { var c1 = 单元(list); p.行 = c1[i - 1].row + 1; delete p.叠放; delete p.列; }
    else if (mode === "stack") {
      var c2 = 单元(list), pr = c2[i - 1].row;
      p.叠放 = (prev.叠放 !== undefined ? Number(prev.叠放) : 0) + 1;
      if (prev.列 !== undefined) p.列 = prev.列; else delete p.列;
      if (pr === 0) delete p.行; else p.行 = pr;
    } else {
      delete p.叠放; delete p.列;
      if (p.行 !== undefined) { var c3 = 单元(list); if (c3[i].row === c3[i - 1].row) delete p.行; }
    }
    已改(true); say(mode === "newline" ? "这一页在画布上会另起一行（保存后生效）" : mode === "stack" ? "这一页在画布上会叠在上一页下面（保存后生效）" : "这一页在画布上会接在上一页右边（保存后生效）");
  }
  function 填数字(id, v) { $(id).value = v === undefined ? "" : String(v); }

  function fillForm() {
    var p = 当前页(), frame = 帧();
    $("pageEditor").hidden = !p;
    $("flowEditor").hidden = !!p;
    if (frame) {
      $("noFlowGuide").hidden = true; $("flowFields").hidden = false; $("btnDeleteFrame").disabled = false;
      $("btnFrameUp").disabled = activeFrame === 0;
      $("btnFrameDown").disabled = activeFrame >= 清单.流程框.length - 1;
      $("frameName").value = frame.名称 || ""; $("frameNote").value = frame.标题附注 || "";
      用色板($("frameColor"), 颜色表, function () { var f = 帧(); return f ? (f.标题色 || "") : ""; }, function (c) { var f = 帧(); if (!f) return; if (c) f.标题色 = c; else delete f.标题色; });
      $("fieldFrameNoteColor").hidden = !frame.标题附注;
      if (frame.标题附注) 用色板($("frameNoteColor"), 颜色表, function () { var f = 帧(); return f ? (f.标题附注色 || "") : ""; }, function (c) { var f = 帧(); if (!f) return; if (c) f.标题附注色 = c; else delete f.标题附注色; });
    } else {
      $("noFlowGuide").hidden = false; $("flowFields").hidden = true; $("btnDeleteFrame").disabled = true;
      $("btnFrameUp").disabled = true; $("btnFrameDown").disabled = true;
    }
    $("canvasTitle").value = 清单.标题 || "";
    $("canvasExportName").value = 清单.导出文件名 || "";
    /* 选中的是隐藏的步骤：面板顶上说明一句，按钮变成「显示」 */
    $("hiddenNote").hidden = !(p && 隐藏(p));
    $("btnToggleHidden").textContent = p && 隐藏(p) ? "显示" : "隐藏";
    $("btnToggleHidden").title = p && 隐藏(p) ? "显示：把这一步放回画布（去掉清单里行首的注释）" : "隐藏：画布上不显示这一步（清单里注释掉这一行）";
    if (p) {
      var th = $("selThumb"), src = 缩略图地址(p.文件);
      th.style.backgroundImage = src ? "url('" + src + "')" : ""; th.classList.toggle("is-empty", !src); th.innerHTML = src ? "" : 图标("page", 22);
      $("selectedPageName").textContent = 页面显示名(p);
      $("selectedPagePath").textContent = "第 " + (sel.page + 1) + " 步" + (隐藏(p) ? "（已隐藏）" : "") + " · 流程「" + (frame.名称 || "未命名") + "」 · " + T.文件基名(p.文件);
      $("fName").value = p.名称 || "";
      $("fArrow").value = p.箭头 || "";
      var base = String(p.文件 || "").split("?")[0];
      T.填下拉($("fFile"), 页面文件选项(), base, "（清单里现在写的文件）");
      填数字("fRow", p.行 === undefined ? "" : Number(p.行) + 1);
      填数字("fCol", p.列 === undefined ? "" : Number(p.列) + 1);
      填数字("fStack", p.叠放);
      $("fNum").value = p.编号 || "";
      T.填下拉($("fAnchor"), [空选项("不指定（自动）")].concat(目标选项(sel.frame, sel.page)), p.锚 === undefined ? "" : p.锚, "（清单里现在写的目标）");
      T.填下拉($("fAnnot"), [空选项("不挂标注")].concat(标注选项()), p.标注 === undefined ? "" : p.标注, "（清单里现在写的标注）");
      var chips = $("arrowChips"); chips.innerHTML = "";
      常用连线文字.forEach(function (t) {
        var c = T.el("button", "chip" + ((p.箭头 || "") === t ? " active" : "")); c.type = "button"; c.textContent = t;
        c.onclick = function () { var cur = 当前页(); if (!cur) return; remember(true); cur.箭头 = t; 已改(true); };
        chips.appendChild(c);
      });
      var 期望文件 = p.文件;
      取页面状态(p.文件).then(function (states) {
        var cur = 当前页();
        if (!cur || cur !== p || cur.文件 !== 期望文件) return;
        var base = String(cur.文件 || "").split("?")[0];
        var 是声明页 = /\.page\.js$/i.test(base);
        var scene = 当前场景值(cur.文件);
        $("fieldScene").hidden = false;
        $("sceneInput").hidden = false;   /* 静态 HTML 上的初始 hidden 在此摘掉，之后由 data-scene-mode 的 CSS 接管显隐 */
        $("fieldScene").setAttribute("data-scene-mode", 是声明页 ? "select" : "input");
        if (是声明页) {
          var 选项 = [T.下拉选项("", "完整页面", "不带状态参数")].concat(states.map(function (s) { return T.下拉选项(s, "状态：" + s, "?scene=" + s); }));
          T.填下拉($("fScene"), 选项, scene, "（文件里现在的状态）");
          var 有状态 = states.length > 0;
          $("sceneLink").hidden = 有状态;
          $("sceneLink").href = 有状态 ? "" : "页面拼装台.html?页=" + encodeURIComponent(base);
          $("sceneHelp").textContent = 有状态
            ? "状态是同一页面的另一种样子（弹窗、完成提示等）；画布上这张卡显示的就是选中的状态。"
            : "这个页面还没有状态。状态是同一页面的另一种样子——弹窗、完成提示这类；点下面去「拼页面」给页面加状态。";
        } else {
          $("sceneInput").value = scene;
          $("sceneLink").hidden = true;
          $("sceneHelp").textContent = "HTML 页面的状态由页面自己响应链接参数（例如 ?scene=done 显示完成弹窗）。填状态名即可，留空 = 完整页面；页面没响应的参数不会有效果。";
        }
      });
      renderBranches(); renderColors(); renderPlace();
    }
    $("btnUp").disabled = !p || sel.page === 0;
    $("btnDown").disabled = !p || sel.page >= (frame.页面 || []).length - 1;
    updateState();
  }

  /* ---------- 校验 ----------
     错误拦保存和预览；提醒不拦（「指向隐藏的步骤」这类：隐藏期间那条线不画，画布本来就这么处理，显示出来就恢复）。
     目标按画布真正看得到的那份清单解析；隐藏的步骤不上画布，它自己的分支 / 对齐先不查 */
  function 体检() {
    var errs = [], warns = [], api = window.画布目标, 可见 = 可见清单();
    function ok(to, fi) { return api ? api.可解析(可见, to, fi) : true; }
    清单.流程框.forEach(function (f, fi) {
      if (!f.名称) errs.push({ at: { frame: fi, page: -1 }, text: "第 " + (fi + 1) + " 条流程还没有名字" });
      (f.页面 || []).forEach(function (p, pi) {
        var at = "流程「" + (f.名称 || fi + 1) + "」第 " + (pi + 1) + " 步";
        if (隐藏(p)) return;
        if (!p.文件) errs.push({ at: { frame: fi, page: pi }, text: at + "没有指定页面" });
        if (p.名称 && T.名称非法(p.名称)) errs.push({ at: { frame: fi, page: pi }, text: at + "的名字里有尖括号，请换成普通文字" });
        if (p.箭头 && T.名称非法(p.箭头)) errs.push({ at: { frame: fi, page: pi }, text: at + "的连线文字里有尖括号" });
        分支列表(p).forEach(function (b) {
          if (b === null || typeof b !== "object") { errs.push({ at: { frame: fi, page: pi }, text: at + "有一条分支写法不对（要写 到: 目标）" }); return; }
          if (b.到 === undefined || b.到 === "") errs.push({ at: { frame: fi, page: pi }, text: at + "有一条分支还没选去向" });
          else if (!ok(b.到, fi)) {
            if (目标已隐藏(b.到, fi)) warns.push({ at: { frame: fi, page: pi }, text: at + "的分支指向「" + 分支名(b, fi) + "」：这一步已隐藏，隐藏期间这条线不画（显示它就恢复）" });
            else errs.push({ at: { frame: fi, page: pi }, text: at + "的分支找不到目标页面：" + b.到 });
          }
        });
        if (p.锚 !== undefined && p.锚 !== "" && !ok(p.锚, fi)) {
          if (目标已隐藏(p.锚, fi)) warns.push({ at: { frame: fi, page: pi }, text: at + "的「上下对齐」对着「" + 分支名({ 到: p.锚 }, fi) + "」：这一步已隐藏，隐藏期间不对齐（显示它就恢复）" });
          else errs.push({ at: { frame: fi, page: pi }, text: at + "的「上下对齐」目标找不到：" + p.锚 });
        }
      });
    });
    return { 错误: errs, 提醒: warns };
  }
  function lint() { return 体检().错误; }
  function showLint() {
    var r = 体检(), errs = r.错误, host = $("lint"); host.innerHTML = "";
    function 一条(cls, e) {
      var d = T.el("div", cls); d.appendChild(T.el("span", "", "• " + e.text));
      if (e.at && e.at.page >= 0) { var go = T.el("button", "text-btn"); go.type = "button"; go.textContent = "去看看"; go.onclick = function () { selectPage(e.at.frame, e.at.page); }; d.appendChild(go); }
      host.appendChild(d);
    }
    r.提醒.slice(0, 6).forEach(function (e) { 一条("warn", e); });
    if (!errs.length) {
      var ok = T.el("div", "ok"); ok.innerHTML = 图标("check", 13) + "<span>" + (r.提醒.length ? "可以保存；上面的提醒不拦保存" : "流程没有问题，可以放心保存") + "</span>";
      host.appendChild(ok); return errs;
    }
    errs.slice(0, 6).forEach(function (e) { 一条("err", e); });
    if (errs.length > 6) host.appendChild(T.el("div", "err", "还有 " + (errs.length - 6) + " 处，保存前会逐条提示"));
    return errs;
  }

  /* ---------- 实时预览 ---------- */
  function val(x) {
    if (typeof x === "string") return "'" + x.replace(/\\/g, "\\\\").replace(/'/g, "\\'") + "'";
    if (typeof x === "number" || typeof x === "boolean") return String(x);
    if (Array.isArray(x)) return "[ " + x.map(val).join(", ") + " ]";
    if (x && typeof x === "object") return "{ " + Object.keys(x).map(function (k) { return k + ": " + val(x[k]); }).join(", ") + " }";
    return String(x);
  }
  function serialize() {
    var body = 清单.流程框.map(function (f) {
      var lines = (f.页面 || []).map(function (p) { var keys = Object.keys(p); return (隐藏(p) ? "        // " : "        ") + "{ " + keys.map(function (k) { return k + ": " + val(p[k]); }).join(", ") + " },"; }).join("\n");
      var extra = ["标题色", "标题附注", "标题附注色"].filter(function (k) { return f[k] !== undefined; }).map(function (k) { return "      " + k + ": " + val(f[k]) + ",\n"; }).join("");
      return "    {\n      名称: " + val(f.名称) + ",\n" + extra + "      页面: [\n" + lines + "\n      ],\n    },";
    }).join("\n");
    var top = ["标题", "导出文件名"].filter(function (k) { return 清单[k] !== undefined; }).map(function (k) { return "  " + k + ": " + val(清单[k]) + ",\n"; }).join("");
    return "/* 页面清单（由拼清单写回） */\nwindow.画布清单 = {\n" + top + "  流程框: [\n" + body + "\n  ],\n};\n";
  }
  function 当前文本() {
    if (原文 && window.清单写回) { var r = window.清单写回.写回(原文, 原清单, 清单); if (!r.ok) throw new Error(r.错误); return r.文本; }
    return serialize();
  }
  function setLoading(on, text) {
    previewBusy = on; $("previewLoading").hidden = !on;
    if (on) { $("previewBadge").textContent = text || "正在更新"; $("previewBadge").className = "preview-badge loading"; }
  }
  function paintPreview() {
    var fr = $("preview"), w = fr.contentWindow;
    if (!w || !w.画布引擎 || !w.画布引擎.buildCanvas) { setLoading(true, "等待画布就绪"); return false; }
    try {
      w.画布清单 = 可见清单(); w.画布引擎.manifest = w.画布清单; w.画布引擎.buildCanvas(w.画布清单);
      previewReady = true; previewStale = false; setLoading(false);
      $("previewBadge").textContent = "已显示最新修改"; $("previewBadge").className = "preview-badge";
      return true;
    } catch (err) { setLoading(false); $("previewBadge").textContent = "预览失败"; $("previewBadge").className = "preview-badge stale"; say("预览失败：" + err.message, true); return false; }
  }
  function loadAndPreview(force) {
    if (!previewOn) { markPreviewStale(); return; }
    if (lint().length) { $("previewBadge").textContent = "先改完流程检查再看预览"; $("previewBadge").className = "preview-badge stale"; return; }
    var fr = $("preview"); setLoading(true, force ? "正在载入" : "正在更新");
    if (force || !fr.getAttribute("src")) {
      previewReady = false;
      fr.onload = function () { previewReady = true; paintPreview(); };
      fr.src = "../index.html?rebuild=1&t=" + Date.now();
    } else if (!previewReady) fr.onload = function () { previewReady = true; paintPreview(); };
    else paintPreview();
  }
  function schedulePreview() { clearTimeout(autoTimer); autoTimer = setTimeout(function () { loadAndPreview(false); }, 280); }
  function setPreview(on) {
    previewOn = on; T.记住("mf-preview", on ? "1" : "0");
    $("mfShell").classList.toggle("no-preview", !on);
    $("btnPreviewToggle").setAttribute("aria-pressed", on ? "true" : "false");
    $("btnPreviewToggle").innerHTML = 图标(on ? "eye" : "eyeOff", 15) + "<span>画布预览</span>";
    $("btnPreviewToggle").classList.toggle("is-on", on);
    if (on && (previewStale || !$("preview").getAttribute("src"))) loadAndPreview(true);
  }

  /* ---------- 保存 / 下载 ---------- */
  function 校验通过(动作) {
    var errs = lint();
    if (!errs.length) return true;
    say(动作 + "前还有 " + errs.length + " 处没填完，按右侧「流程检查」改一下", true);
    T.提示(动作 + "前还有 " + errs.length + " 处要改", "warn");
    if (errs[0].at && errs[0].at.page >= 0) selectPage(errs[0].at.frame, errs[0].at.page);
    return false;
  }
  function 保存() {
    if (!校验通过("保存")) return;
    var svc = window.画布本地服务;
    if (!svc || !svc.令牌) { say("现在不能直接保存：请双击项目里的启动器再打开本页；或者点「下载清单」", true); T.提示("没有本地服务：请用启动器打开，或点「下载清单」", "warn"); return; }
    原文就绪.then(function (raw) { if (raw && !原文) 原文 = raw; }).then(function () {
      var text;
      try { text = 当前文本(); } catch (err) { say("保存失败：" + err.message, true); T.提示("保存失败：" + err.message, "err"); return; }
      return 服务请求("/api/canvas/save", { method: "POST", headers: { "Content-Type": "application/json", "x-canvas-token": svc.令牌 }, body: JSON.stringify({ 清单: text }) }).then(function (r) { return r.json(); });
    }).then(function (res) {
      if (!res) return;
      if (!res.ok) { say("保存失败：" + res.错误, true); T.提示("保存失败：" + res.错误, "err"); return; }
      hasChanges = false;
      原文 = 当前文本(); 原清单 = clone(清单); 标记整份(清单); 标记整份(原清单, 清单);
      undoStack = []; redoStack = []; updateState();
      状态缓存 = {};   /* 保存后页面文件可能已在别处（拼页面）更新过，状态列表重新读 */
      say("已保存到 页面清单.js"); T.提示("清单已保存", "ok");
      previewReady = false;
      if (previewOn) {
        setLoading(true, "正在刷新预览");
        var fr = $("preview");
        fr.onload = function () { previewReady = true; setLoading(false); $("previewBadge").textContent = "已保存并刷新"; $("previewBadge").className = "preview-badge"; previewStale = false; };
        fr.src = "../index.html?rebuild=1&t=" + Date.now();
      } else previewStale = true;
    }).catch(function (err) { say("保存失败：" + err.message, true); T.提示("保存失败：" + err.message, "err"); });
  }
  function 下载() {
    if (!校验通过("下载")) return;
    原文就绪.then(function (raw) { if (raw && !原文) 原文 = raw; }).then(function () {
      if (!原文) {
        /* 读不到原文（直接双击打开没有本地服务）：只能按现在的清单重新生成一份，原文里的注释都不在里面——
           隐藏的步骤就是记在注释里的，这里说清楚，免得拿这份文件覆盖回去把隐藏的步骤弄丢了 */
        T.提示("读不到清单原文（要用启动器打开才有本地服务）：下载的是重新生成的清单，原文里的注释不在里面，包括隐藏的步骤", "warn");
      }
      try {
        var blob = new Blob([当前文本()], { type: "text/javascript;charset=utf-8" });
        var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "页面清单.js"; a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
        say("已下载 页面清单.js：把它放回项目根目录覆盖同名文件后刷新画布即可"); T.提示("已下载清单文件", "ok");
      } catch (err) { say("下载失败：" + err.message, true); }
    });
  }

  /* ---------- 事件绑定 ---------- */
  $("btnHelp").innerHTML = 图标("help", 17); $("btnUndo").innerHTML = 图标("undo", 17); $("btnRedo").innerHTML = 图标("redo", 17);
  $("btnAddFrame").innerHTML = 图标("plus", 14) + "<span>新建流程</span>";
  绑定实时输入($("fName"), function (v) { var p = 当前页(); if (!p) return; if (v) p.名称 = v; else delete p.名称; });
  绑定实时输入($("fArrow"), function (v) { var p = 当前页(); if (!p) return; if (v) p.箭头 = v; else delete p.箭头; });
  $("fName").addEventListener("blur", function () { this.value = this.value.trim(); var p = 当前页(); if (p) { if (this.value) p.名称 = this.value; else delete p.名称; renderList(); } });
  $("fArrow").addEventListener("blur", function () { this.value = this.value.trim(); var p = 当前页(); if (p) { if (this.value) p.箭头 = this.value; else delete p.箭头; renderList(); } });

  ["fRow", "fCol", "fStack", "fNum"].forEach(function (id) {
    $(id).addEventListener("focus", function () { this._hist = false; });
    $(id).addEventListener("change", function () {
      var p = 当前页(); if (!p) return;
      if (!this._hist) { remember(true); this._hist = true; }
      try {
        if (id === "fRow" || id === "fCol") {
          var k = id === "fRow" ? "行" : "列", raw = this.value.trim();
          if (raw === "") delete p[k];
          else { var n = Number(raw); if (!Number.isInteger(n) || n < 1) throw new Error("「" + (k === "行" ? "第几行" : "第几列") + "」要填 1 以上的整数"); p[k] = n - 1; }
        } else if (id === "fStack") {
          var raw2 = this.value.trim();
          if (raw2 === "") delete p.叠放;
          else { var s = Number(raw2); if (!Number.isInteger(s) || s < 0) throw new Error("「叠放次序」要填 0 以上的整数"); p.叠放 = s; }
        } else { var num = this.value.trim(); if (num) p.编号 = num; else delete p.编号; }
        已改(true);
      } catch (err) { say(err.message, true); T.提示(err.message, "err"); fillForm(); }
    });
  });

  $("fFile").onchange = function () {
    var p = 当前页(); if (!p) return;
    var base = this.value, old = String(p.文件 || ""), oldBase = old.split("?")[0];
    remember(true);
    if (!p.名称 || p.名称 === T.文件基名(oldBase)) p.名称 = T.文件基名(base);
    p.文件 = base; delete p.标注; delete p.标注名称色;
    状态缓存 = {};   /* 换了页面文件：状态列表按新文件重新读 */
    已改(true); say("已换成页面「" + T.文件基名(base) + "」（保存后生效）");
  };
  $("fScene").onchange = function () { 设页面状态(this.value); };
  $("sceneInput").addEventListener("change", function () { 设页面状态(this.value); });
  $("fAnchor").onchange = function () { var p = 当前页(); if (!p) return; remember(true); if (this.value === "") delete p.锚; else p.锚 = this.value; 已改(true); };
  $("fAnnot").onchange = function () { var p = 当前页(); if (!p) return; remember(true); if (this.value === "") { delete p.标注; delete p.标注名称色; } else p.标注 = this.value; 已改(true); };
  $("btnAddBranch").onclick = function () { var p = 当前页(); if (!p) return; remember(true); if (!Array.isArray(p.分支)) p.分支 = p.分支 ? [p.分支] : []; p.分支.push({ 到: "" }); 已改(true); var s = $("branchList").querySelector("select"); if (s) T.聚焦下拉(s); };
  $("btnUp").onclick = function () { if (sel) 移动(sel.frame, sel.page, -1); };
  $("btnDown").onclick = function () { if (sel) 移动(sel.frame, sel.page, 1); };
  $("btnDup").onclick = function () { if (sel) 复制页(sel.frame, sel.page); };
  $("btnToggleHidden").onclick = function () { if (sel) 切换隐藏(sel.frame, sel.page); };
  $("btnDelete").onclick = function () { if (sel) 移出(sel.frame, sel.page); };
  $("pageSearch").oninput = renderLibrary;
  $("btnAddFrame").onclick = 新建流程对话框;
  $("btnAddStep").onclick = function () { if (!帧()) { 新建流程对话框(); return; } 插入页面对话框(activeFrame, (帧().页面 || []).length); };
  $("btnCanvasSettings").onclick = function () { sel = null; renderList(); fillForm(); var el = $("frameName"); if (el) { el.focus(); if (el.select) el.select(); } };
  $("btnFrameUp").onclick = function () { 移动流程(-1); };
  $("btnFrameDown").onclick = function () { 移动流程(1); };
  $("btnDeleteFrame").onclick = function () {
    var f = 帧(); if (!f) return;
    T.确认("删除流程「" + (f.名称 || "未命名") + "」？", "里面的 " + (f.页面 || []).length + " 个步骤只是从画布上拿掉，页面文件不会被删除。", "删除流程", true).then(function (ok) {
      if (!ok) return;
      remember(true); 清单.流程框.splice(activeFrame, 1); sel = null; activeFrame = Math.min(activeFrame, Math.max(0, 清单.流程框.length - 1));
      已改(true); say("已删除流程（保存后生效）");
    });
  };

  绑定实时输入($("frameName"), function (v) { var f = 帧(); if (f) f.名称 = v; });
  $("frameName").addEventListener("blur", function () { this.value = this.value.trim(); var f = 帧(); if (f) f.名称 = this.value; renderList(); });
  绑定实时输入($("frameNote"), function (v) { var f = 帧(); if (!f) return; if (v) f.标题附注 = v; else delete f.标题附注; $("fieldFrameNoteColor").hidden = !v; });
  绑定实时输入($("canvasTitle"), function (v) { if (v) 清单.标题 = v; else delete 清单.标题; });
  绑定实时输入($("canvasExportName"), function (v) { if (v) 清单.导出文件名 = v; else delete 清单.导出文件名; });
  $("frameNote").addEventListener("blur", function () { this.value = this.value.trim(); var f = 帧(); if (f) { if (this.value) f.标题附注 = this.value; else delete f.标题附注; } });

  $("btnUndo").onclick = function () { 历史恢复(undoStack, redoStack); };
  $("btnRedo").onclick = function () { 历史恢复(redoStack, undoStack); };
  $("btnPreviewToggle").onclick = function () { setPreview(!previewOn); };
  $("btnHelp").onclick = function () {
    T.对话框({ 标题: "拼清单怎么用", 内容: '<ol class="steps"><li><b>加步骤</b>：点左边页面库里的页面，或者把它拖进中间的步骤列表。</li><li><b>排先后</b>：按住步骤左边的小点「⠿」拖动；也可以选中步骤后在右边点上移 / 下移。</li><li><b>写连线</b>：点步骤之间的箭头文字，在右边写「连线上写的字」，还可以加分支。</li><li><b>隐藏 / 显示</b>：点步骤右边的眼睛按钮。隐藏后画布上看不到这一步（清单里注释掉这一行），列表里变灰留着，随时点眼睛放回来。</li><li><b>调流程顺序</b>：点「流程与画布设置」，右上移 / 下移，画布上的虚线框跟着换位置。</li><li><b>保存</b>：点右上角「保存清单」，修改才会写进文件。</li></ol><p class="wb-dialog__note">小提示：Ctrl+Z 撤销，Ctrl+Shift+Z 重做；下拉里写着「中文说明 · 原始名」，原始名就是文件里的真实写法。</p>', 确定文字: "知道了" });
  };
  $("btnSave").onclick = 保存;
  $("btnDownload").onclick = 下载;

  document.addEventListener("keydown", function (e) {
    var tag = (document.activeElement && document.activeElement.tagName) || "";
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) 历史恢复(redoStack, undoStack); else 历史恢复(undoStack, redoStack); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") { e.preventDefault(); 历史恢复(redoStack, undoStack); }
    else if ((e.key === "Delete" || e.key === "Backspace") && sel) { e.preventDefault(); 移出(sel.frame, sel.page); }
  });
  window.addEventListener("beforeunload", function (e) { if (hasChanges) { e.preventDefault(); e.returnValue = ""; } });
  window.addEventListener("focus", function () {
    状态缓存 = {};   /* 回到本页时页面文件可能已在「拼页面」里改过：状态列表重新读 */
    刷新页面库();    /* 也可能多了新页面（AI 生成的）：目录里现扫一遍 */
    if (!有服务) return;
    var prev = window.页面索引;
    var s = document.createElement("script"); s.src = "../页面索引.js?t=" + Date.now();
    s.onload = function () { s.remove(); var now = window.页面索引; if (now && prev && now.生成时间 === prev.生成时间) window.页面索引 = prev; else { 存在性 = {}; renderLibrary(); if (sel) fillForm(); } 刷新页面库(); };
    s.onerror = function () { s.remove(); window.页面索引 = prev; };
    document.head.appendChild(s);
  });

  绑定末尾放置();
  /* 静态下拉（页面文件 / 状态 / 标注 / 对齐目标）统一换自定义弹层（原生 select 仍是事实源）；
     分支卡里的下拉在 renderBranches 里随渲染美化 */
  ["fFile", "fScene", "fAnnot", "fAnchor"].forEach(function (id) { T.美化下拉($(id)); });
  var 预览偏好 = T.记住("mf-preview");
  setPreview(预览偏好 === null ? window.innerWidth >= 1360 : 预览偏好 === "1");
  /* 有本地服务：等原文到了、把注释掉的条目补进清单再画第一屏（隐藏的步骤要读原文才看得见）。
     原文读不到就当没有隐藏的步骤，照常启动 */
  if (有服务) 原文就绪.then(function (raw) { 原文 = raw || ""; 载入隐藏步骤(); 启动(); });
  else 启动();

  function 启动() {
    if (已启动) return;
    已启动 = true;
    var 藏 = 0;
    清单.流程框.forEach(function (f, fi) { 藏 += 某框隐藏数(fi); });
    renderLibrary(); renderList(); fillForm(); showLint(); updateState();
    刷新页面库();
    say(清单.流程框.length ? "清单已读取：点左侧页面加步骤，或按住步骤拖动调整顺序" + (藏 ? "（有 " + 藏 + " 步隐藏着，画布上不显示）" : "") : "清单已读取：先点「新建流程」开始");
    markPreviewStale();
    setTimeout(function () { loadAndPreview(false); }, 0);
  }
})();
