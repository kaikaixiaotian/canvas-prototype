/* 拼页面（零代码所见即所得搭建器）
   布局：左侧「添加内容 / 页面结构」→ 中间真实页面画面（点哪块选哪块）→ 右侧中文属性面板。
   设计原则：不懂代码也能用 —— 点选为主、下拉写「中文 · 原始名」、组件参数和元素属性全部交互化
   （选项按钮 / 开关 / 滑块 / 颜色板 / 图标选择 / 图片选择 / JSON 校验），不要求用户背字段。
   保存走保注释写回；「保存并上画布」保存后选择流程登记进页面清单，再打开画布。 */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var T = window.工作台, 图标 = T.图标, esc = T.转义;
  function el(tag, cls, text) { return T.el(tag, cls, text); }
  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  function say(text, isErr) { var e = $("status"); e.textContent = text; e.className = "status-chip" + (isErr ? " err" : ""); e.title = text; }
  function trim(v) { return String(v === undefined || v === null ? "" : v).trim(); }

  /* ---------- 状态 ---------- */
  var def = null, sourceDef = null, currentFile = "", rawText = "", rawReady = Promise.resolve("");
  var savedJSON = "";
  var selected = null, activeScene = "", currentTab = "content";
  var previewTimer = null, loadToken = 0, previewToken = 0, previewLoaded = false;
  var undoStack = [], redoStack = [], lastHistoryAt = 0, zoomFactor = 1;
  var 拖路径 = null, 页面列表 = [], 新建状态 = null, 库拖动 = null;

  /* ---------- 基础工具 ---------- */
  function baseName(file) { return String(file || "").split("/").pop().replace(/\.(html|page\.js)$/i, ""); }
  function activeRoot() { return !def ? null : activeScene ? (def.状态 && def.状态[activeScene] ? def.状态[activeScene].浮层 : null) : def.根; }
  function basePath() { return activeScene ? [["状态", activeScene]] : []; }
  function samePath(a, b) { return JSON.stringify(a || []) === JSON.stringify(b || []); }
  function locate(path) {
    var node = activeRoot(), parentArray = null, index = 0, slotName = null;
    (path || []).forEach(function (step) {
      if (!node) return;
      if (step[0] === "状态") { node = def && def.状态 && def.状态[step[1]] ? def.状态[step[1]].浮层 : null; parentArray = null; index = 0; slotName = null; return; }
      if (step[0] === "子级") { parentArray = node.子级 || []; index = step[1]; node = (node.子级 || [])[index]; slotName = null; return; }
      if (step[0] === "插槽") { parentArray = (node.插槽 || {})[step[1]] || []; index = step[2]; node = parentArray[index]; slotName = step[1]; }
    });
    return { node: node, parentArray: parentArray, index: index, slotName: slotName, path: path || [] };
  }
  function 同级路径(path, newIndex) {
    var p = path.slice(), last = p[p.length - 1];
    p[p.length - 1] = last[0] === "子级" ? ["子级", newIndex] : ["插槽", last[1], newIndex];
    return p;
  }
  var 标签名 = { div: "容器", span: "文字", h1: "大标题", h2: "小标题", h3: "标题", h4: "小标题", p: "正文", button: "按钮", a: "链接", input: "输入框", textarea: "多行输入", select: "下拉框", img: "图片", hr: "分隔线", section: "区块", form: "表单", i: "图标", label: "标签", ul: "列表", li: "列表项", table: "表格", strong: "加粗文字", b: "加粗文字" };
  function nodeDisplayName(node) {
    if (!node) return "空内容";
    if (node.组件) return (window.组件登记 && window.组件登记[node.组件] && window.组件登记[node.组件].描述) || node.组件;
    if (node.文本 !== undefined && !node.标签) return "文字：" + String(node.文本).slice(0, 14);
    return 标签名[node.标签] || node.标签 || "内容";
  }
  function nodeRawLabel(node) {
    if (!node) return "";
    if (node.组件) return "组件 " + node.组件;
    if (node.标签) return "<" + node.标签 + ">";
    return "纯文字";
  }
  function nodeIconName(node) {
    if (!node) return "box";
    if (node.组件) return "box";
    var m = { div: "box2", section: "box2", form: "box2", span: "text", p: "text", h1: "type", h2: "type", h3: "type", h4: "type", button: "button", a: "link", input: "input", textarea: "textarea", select: "list", img: "image", hr: "hr", i: "sparkle", label: "type", ul: "list", li: "list", table: "grid" };
    return m[node.标签] || (node.文本 !== undefined ? "type" : "box");
  }
  function walk(node, fn, path) {
    if (!node || typeof node !== "object") return;
    fn(node, path || []);
    if (Array.isArray(node.子级)) node.子级.forEach(function (c, i) { walk(c, fn, (path || []).concat([["子级", i]])); });
    if (node.插槽 && typeof node.插槽 === "object") Object.keys(node.插槽).forEach(function (s) {
      (node.插槽[s] || []).forEach(function (c, i) { walk(c, fn, (path || []).concat([["插槽", s, i]])); });
    });
  }
  /* 节点里可编辑的那段文字：节点自身有 文本 就用它；否则找子级里的第一段纯文字（例如按钮里的字） */
  function 文本目标(node) {
    if (!node) return null;
    if (node.文本 !== undefined) return { node: node, pure: !node.标签 && !node.组件 };
    if (Array.isArray(node.子级)) {
      for (var i = 0; i < node.子级.length; i++) {
        var c = node.子级[i];
        if (c && c.文本 !== undefined && !c.标签 && !c.组件) return { node: c, pure: true };
      }
    }
    return null;
  }
  function 组件信息(node) { return node && node.组件 && window.组件登记 ? window.组件登记[node.组件] || null : null; }
  var 叶子标签 = { button: 1, a: 1, span: 1, p: 1, h1: 1, h2: 1, h3: 1, h4: 1, label: 1, i: 1, img: 1, input: 1, textarea: 1, hr: 1, select: 1 };
  function 有子容器(node) { return !!node && (!!node.组件 || !!(node.标签 && !叶子标签[node.标签] && node.文本 === undefined)); }

  /* ---------- 属性 / 参数写入 ---------- */
  function 清理空属性(node) { if (node.属性 && typeof node.属性 === "object" && !Object.keys(node.属性).length) delete node.属性; }
  function 写属性(node, key, value) {
    if (value === undefined || value === null || value === "") { if (node.属性) delete node.属性[key]; 清理空属性(node); return; }
    if (!node.属性) node.属性 = {};
    node.属性[key] = String(value);
  }
  function 写参数(node, key, value) { 写属性(node, key, value); }

  /* ---------- 历史 ---------- */
  function isDirty() { return !!def && JSON.stringify(def) !== savedJSON; }
  function updateDirty() {
    var dirty = isDirty(), elx = $("saveState");
    elx.textContent = dirty ? "有未保存的修改" : "已与文件同步"; elx.className = "save-pill " + (dirty ? "dirty" : "saved");
    $("btnUndo").disabled = !undoStack.length; $("btnRedo").disabled = !redoStack.length;
  }
  function remember(force) {
    if (!def) return;
    var now = Date.now();
    if (!force && now - lastHistoryAt < 420 && undoStack.length) return;
    lastHistoryAt = now;
    undoStack.push(JSON.stringify(def));
    if (undoStack.length > 60) undoStack.shift();
    redoStack = []; updateDirty();
  }
  function 恢复历史(from, to) {
    if (!from.length || !def) return;
    to.push(JSON.stringify(def));
    var text = from.pop();
    var oldSel = selected;
    def = JSON.parse(text);
    savedJSON = savedJSON; /* 不变 */
    selected = null;
    if (oldSel && locate(oldSel.path).node) selected = { node: locate(oldSel.path).node, parentArray: locate(oldSel.path).parentArray, index: locate(oldSel.path).index, slotName: oldSel.slotName, path: oldSel.path };
    toast("已" + (to === undoStack ? "重做" : "撤销") + "上一步");
    renderAll(); previewNow(false);
  }
  function toast(text, type) { T.提示(text, type); }

  /* 任何模型修改后：刷新脏标记、大纲、面包屑、检查、预览；opts.inspector=true 时重建右侧面板 */
  function afterEdit(opts) {
    opts = opts || {};
    updateDirty();
    renderBreadcrumb();
    renderOutline();
    if (opts.scenes) renderSceneTabs();
    if (selected) { renderNodeHeader(); renderTabs(); }
    renderLint();
    schedulePreview();
    if (opts.inspector && selected) renderTabPanel();
    else if (!selected && opts.inspector) fillPagePanel();
  }

  /* ---------- 预览（所见即所得） ---------- */
  function highlight() {
    var w = $("preview").contentWindow;
    if (!w) return;
    try {
      if (selected) w.postMessage({ type: "画布预览高亮", 路径: selected.path }, "*");
      else w.postMessage({ type: "画布预览清除" }, "*");
    } catch (err) { /* 预览还没就绪 */ }
  }
  function schedulePreview() {
    clearTimeout(previewTimer);
    $("previewBadge").textContent = "更新中…"; $("previewBadge").className = "preview-badge loading";
    previewTimer = setTimeout(function () { previewNow(false); }, 260);
  }
  function previewNow(blocking) {
    if (!def || !currentFile) return;
    var token = ++previewToken;
    try { sessionStorage.setItem("画布页面预览:../" + currentFile, JSON.stringify(def)); }
    catch (err) { say("浏览器不允许写入即时预览数据：" + err.message, true); return; }
    if (blocking || !previewLoaded) {
      $("previewLoading").hidden = false;
      $("previewBadge").textContent = "正在准备画面…"; $("previewBadge").className = "preview-badge loading";
    } else {
      $("previewBadge").textContent = "更新中…"; $("previewBadge").className = "preview-badge loading";
    }
    var fr = $("preview");
    fr.onload = function () {
      if (token !== previewToken) return;
      previewLoaded = true;
      $("previewLoading").hidden = true;
      $("previewBadge").textContent = (isDirty() ? "未保存的预览" : "与文件一致") + (activeScene ? " · 状态：" + activeScene : "");
      $("previewBadge").className = "preview-badge" + (isDirty() ? " stale" : "");
      fitCanvas(); highlight(); 装预览拖放();
    };
    var url = "../资源/声明页.html?预览=1&页=" + encodeURIComponent("../" + currentFile) + (activeScene ? "&scene=" + encodeURIComponent(activeScene) : "") + "&t=" + Date.now();
    fr.src = url;
  }
  function fitCanvas() {
    if (!def) return;
    var size = window.页面校验 ? window.页面校验.解析尺寸(def) : { w: 1440, h: 900 };
    var stage = $("stage");
    var availW = Math.max(200, stage.clientWidth - 44), availH = Math.max(200, stage.clientHeight - 68);
    var fit = Math.min(availW / size.w, availH / size.h, 1);
    zoomFactor = fit;
    applyZoom();
  }
  function applyZoom() {
    if (!def) return;
    var size = window.页面校验 ? window.页面校验.解析尺寸(def) : { w: 1440, h: 900 };
    var sc = zoomFactor;
    var fr = $("preview"), box = $("canvasViewport");
    fr.style.width = size.w + "px"; fr.style.height = size.h + "px"; fr.style.transform = "scale(" + sc + ")";
    box.style.width = Math.round(size.w * sc) + "px"; box.style.height = Math.round(size.h * sc) + "px";
    $("zoomLabel").textContent = Math.round(sc * 100) + "%";
  }
  function setZoom(mode) {
    if (!def) return;
    if (mode === "in") { 自动缩放 = false; zoomFactor = Math.min(2, zoomFactor + 0.1); applyZoom(); }
    else if (mode === "out") { 自动缩放 = false; zoomFactor = Math.max(0.2, zoomFactor - 0.1); applyZoom(); }
    else { 自动缩放 = true; fitCanvas(); }
  }

  /* ---------- 页面下拉与载入 ---------- */
  function 索引页面() {
    var pages = (window.页面索引 && window.页面索引.页面) || {}, out = [];
    Object.keys(pages).forEach(function (file) {
      if (!/\.page\.js$/i.test(file)) return;
      out.push({ 文件: file, 名称: pages[file].名称 || baseName(file) });
    });
    out.sort(function (a, b) { return a.名称.localeCompare(b.名称, "zh-Hans-CN"); });
    return out;
  }
  function populatePageSelect(wanted, list) {
    var sel = $("pageSelect"); sel.innerHTML = "";
    if (list) 页面列表 = list;
    else { var fresh = 索引页面(); if (fresh.length) 页面列表 = fresh; }
    页面列表.forEach(function (p) {
      var o = document.createElement("option"); o.value = p.文件; o.textContent = T.选项文字(p.名称, baseName(p.文件)); sel.appendChild(o);
    });
    if (wanted && 页面列表.some(function (p) { return p.文件 === wanted; })) sel.value = wanted;
    return 页面列表;
  }
  function markSources() {
    if (window.页面写回) { try { window.页面写回.标记来源(def, "$"); window.页面写回.标记来源(sourceDef, "$"); } catch (err) { /* 忽略 */ } }
  }
  function loadScript(url) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement("script"); s.src = url;
      s.onload = function () { s.remove(); resolve(true); };
      s.onerror = function () { s.remove(); reject(new Error("打不开页面文件：" + url)); };
      document.head.appendChild(s);
    });
  }
  function loadPage(file, opts) {
    opts = opts || {};
    var token = ++loadToken;
    selected = null; activeScene = ""; currentTab = "content"; previewLoaded = false; zoomFactor = 1;
    $("pageSelect").value = file;
    say("正在读取页面…"); $("previewBadge").textContent = "正在载入"; $("previewBadge").className = "preview-badge loading";
    var prev = window.画布页面;
    loadScript("../" + encodeURI(file) + "?t=" + Date.now()).then(function () {
      if (token !== loadToken) return;
      var loaded = window.画布页面; window.画布页面 = prev;
      if (!loaded || typeof loaded !== "object" || !loaded.根) throw new Error("这个文件里没有找到 window.画布页面 定义");
      currentFile = file;
      def = clone(loaded); sourceDef = clone(loaded); markSources();
      savedJSON = JSON.stringify(def);
      rawText = ""; rawReady = Promise.resolve("");
      if (window.画布本地服务 && window.画布本地服务.令牌) {
        rawReady = fetch("../" + encodeURI(file), { cache: "no-store" }).then(function (r) { return r.ok ? r.text() : ""; }).catch(function () { return ""; })
          .then(function (txt) { if (token === loadToken) rawText = txt; return txt; });
      }
      undoStack = []; redoStack = []; lastHistoryAt = 0;
      renderAll(); previewNow(true);
      say("正在编辑「" + (def.名称 || baseName(file)) + "」：点画面里的任意一块就能修改");
    }).catch(function (err) {
      if (token !== loadToken) return;
      window.画布页面 = prev;
      say(err.message, true);
      if (!opts.noFallback && 页面列表.length > 1) {
        var tried = (opts.tried || []).concat([file]);
        var next = 页面列表.filter(function (p) { return tried.indexOf(p.文件) < 0; });
        if (next.length) { T.提示("打不开 " + baseName(file) + "，先换下一个页面", "warn"); loadPage(next[0].文件, { noFallback: false, tried: tried }); return; }
      }
      T.提示(err.message, "err");
    });
  }
  var 存在性提示 = {};

  /* 切换页面前确认是否放弃未保存的修改 */
  function guardDirty(action) {
    if (!isDirty()) return Promise.resolve(true);
    return T.确认("当前页面还没保存", "切换后，这个页面里没保存的修改会丢失。想保留就先点「保存」。", action || "放弃修改并继续", true);
  }
  $("pageSelect").addEventListener("change", function () {
    var selEl = this, next = selEl.value, prevFile = currentFile;
    guardDirty("放弃修改并切换").then(function (ok) {
      if (!ok) { selEl.value = prevFile; return; }
      loadPage(next);
    });
  });

  /* ---------- 页面状态（底页 / 状态浮层） ---------- */
  function renderSceneTabs() {
    var bar = $("sceneBar"); bar.innerHTML = "";
    if (!def) return;
    var chips = [{ key: "", label: "底页", title: "整个页面（不带状态参数）" }];
    Object.keys(def.状态 || {}).forEach(function (k) { chips.push({ key: k, label: "状态：" + k, title: "叠在底页上的浮层，地址带 ?scene=" + k }); });
    chips.forEach(function (c) {
      var b = el("button", "scene-chip" + (activeScene === c.key ? " active" : ""), c.label); b.type = "button"; b.title = c.title;
      b.setAttribute("role", "tab"); b.setAttribute("aria-selected", activeScene === c.key ? "true" : "false");
      b.onclick = function () { switchScene(c.key); };
      bar.appendChild(b);
    });
    var add = el("button", "scene-chip scene-chip--add", "＋ 状态"); add.type = "button"; add.title = "新增一个状态浮层，例如「提交完成」";
    add.onclick = addScene; bar.appendChild(add);
  }
  function switchScene(name, keepSel) {
    if (!def) return;
    if (name && !(def.状态 && def.状态[name])) return;
    activeScene = name || "";
    if (!keepSel) { selected = null; previewLoaded = false; }
    renderSceneTabs(); renderBreadcrumb(); renderOutline(); renderInspector(); previewNow(!keepSel);
    if (!keepSel) say(activeScene ? "正在看状态「" + activeScene + "」：它叠在底页上；点底页可回到整页" : "正在看整个页面（底页）");
  }
  function addScene() {
    if (!def) return;
    T.输入("新增状态", "状态是叠在页面上的弹窗、提示层，例如「提交完成」「加载中」。起个看得懂的中文名就行。", {
      标签: "状态名称", 值: "", 提示: "例如：提交完成", 最大长度: 20,
      校验: function (v) {
        var s = trim(v); if (!s) return "先给状态起个名字";
        if (!/^[\u4e00-\u9fa5A-Za-z][\u4e00-\u9fa5\w-]{0,19}$/.test(s)) return "状态名只能用中文、字母、数字、短横线，最多 20 个字";
        if (def.状态 && def.状态[s]) return "已经有同名状态了，换一个名字";
        return "";
      }
    }, "创建状态").then(function (name) {
      if (name === null) return;
      var key = trim(name);
      remember(true);
      if (!def.状态) def.状态 = {};
      def.状态[key] = { 浮层: { 标签: "div", 类: "modal-mask", 子级: [{ 标签: "div", 类: "modal", 子级: [{ 标签: "h2", 文本: "状态标题" }, { 标签: "p", 文本: "在这里写这个状态要显示的内容。" }] }] } };
      activeScene = key; selected = null; previewLoaded = false;
      var p = [["状态", key], ["子级", 0], ["子级", 0], ["子级", 0]];
      renderAll();
      selectPath(p, { tab: "content" });
      previewNow(true);
      setTimeout(function () { var t = $("pText"); if (t) { t.focus(); t.select(); } }, 120);
      toast("已新增状态「" + key + "」，正在改它的标题文字", "ok");
    });
  }
  function deleteScene(key) {
    if (!def || !def.状态 || !def.状态[key]) return;
    T.确认("删除状态「" + key + "」？", "这个状态里的浮层内容会一起删掉，底页不受影响。", "删除状态", true).then(function (ok) {
      if (!ok) return;
      remember(true);
      delete def.状态[key];
      if (!Object.keys(def.状态).length) delete def.状态;
      if (activeScene === key) { activeScene = ""; selected = null; previewLoaded = false; }
      renderAll(); previewNow(true);
      toast("已删除状态「" + key + "」", "ok");
    });
  }

  /* ---------- 右侧：页面设置（没选中任何块时） ---------- */
  var 尺寸预设 = [
    { v: "1440x900", cn: "桌面标准", note: "1440×900" }, { v: "1280x800", cn: "笔记本", note: "1280×800" },
    { v: "1920x1080", cn: "全高清", note: "1920×1080" }, { v: "1024x768", cn: "平板横屏", note: "1024×768" },
    { v: "768x1024", cn: "平板竖屏", note: "768×1024" }, { v: "390x844", cn: "手机竖屏", note: "390×844" },
    { v: "844x390", cn: "手机横屏", note: "844×390" }
  ];
  function 尺寸选项() {
    return 尺寸预设.map(function (s) { return T.下拉选项(s.v, s.cn, s.v, s.note); }).concat([T.下拉选项("__custom__", "自定义尺寸", "自定义")]);
  }
  function 当前尺寸() { return window.页面校验 ? window.页面校验.解析尺寸(def) : { w: 1440, h: 900 }; }
  function fillPagePanel() {
    if (!def) return;
    $("pageName").value = def.名称 || "";
    var cur = trim(def.尺寸) || "1440x900", hit = 尺寸预设.some(function (s) { return s.v.toLowerCase() === cur.toLowerCase(); });
    T.填下拉($("pageSize"), 尺寸选项(), hit ? cur : "__custom__", "（文件里现在的尺寸）");
    $("customSizeWrap").hidden = hit;
    if (!hit) { var sz = 当前尺寸(); $("pageW").value = sz.w; $("pageH").value = sz.h; }
    renderSceneList(); renderLint();
  }
  function renderSceneList() {
    var host = $("sceneList"); host.innerHTML = "";
    var keys = Object.keys(def && def.状态 || {});
    if (!keys.length) { var e = el("div", "wb-empty", "还没有状态。需要弹窗或完成提示时再加。" ); host.appendChild(e); return; }
    keys.forEach(function (k) {
      var row = el("div", "scene-row" + (activeScene === k ? " is-active" : ""));
      var txt = el("div"); txt.style.minWidth = "0"; txt.style.flex = "1";
      txt.appendChild(el("div", "scene-row__name", "状态：" + k));
      txt.appendChild(el("div", "scene-row__raw", "链接参数 ?scene=" + k + (activeScene === k ? "（正在看）" : "")));
      row.appendChild(txt);
      var edit = el("button", "text-btn", "去编辑"); edit.type = "button"; edit.onclick = function () { switchScene(k); };
      var del = el("button", "text-btn text-btn--danger", "删除"); del.type = "button"; del.onclick = function () { deleteScene(k); };
      row.appendChild(edit); row.appendChild(del); host.appendChild(row);
    });
  }
  function bindPagePanel() {
    var nameTimer = null;
    $("pageName").addEventListener("input", function () {
      if (!def) return; if (!$("pageName")._hist) { remember(true); $("pageName")._hist = true; }
      var v = this.value; if (trim(v)) def.名称 = v; else delete def.名称;
      /* 同步顶部页面下拉里的文字 */
      var opt = $("pageSelect").querySelector('option[value="' + (window.CSS && CSS.escape ? CSS.escape(currentFile) : currentFile) + '"]');
      if (opt) opt.textContent = T.选项文字(trim(v) || baseName(currentFile), baseName(currentFile));
      updateDirty(); renderLint(); schedulePreview();
    });
    $("pageName").addEventListener("blur", function () { this._hist = false; this.value = trim(this.value); });
    $("pageSize").addEventListener("change", function () {
      if (!def) return;
      if (this.value === "__custom__") {
        var sz = 当前尺寸(); $("pageW").value = sz.w; $("pageH").value = sz.h; $("customSizeWrap").hidden = false; $("pageW").focus(); return;
      }
      remember(true); def.尺寸 = this.value; $("customSizeWrap").hidden = true;
      afterEdit({ inspector: false }); updateDirty(); fitCanvas(); flash("页面尺寸已改成 " + this.value);
    });
    ["pageW", "pageH"].forEach(function (id) {
      $(id).addEventListener("change", function () {
        if (!def) return;
        var w = Math.round(Number($("pageW").value)), h = Math.round(Number($("pageH").value));
        if (!(w >= 200 && w <= 4000 && h >= 200 && h <= 4000)) { toast("宽和高请填 200 到 4000 之间的数字", "warn"); var sz = 当前尺寸(); $("pageW").value = sz.w; $("pageH").value = sz.h; return; }
        remember(true); def.尺寸 = w + "x" + h; updateDirty(); renderLint(); schedulePreview(); fitCanvas();
      });
    });
    $("btnAddScene").onclick = addScene;
  }
  document.addEventListener("focusin", function (e) {
    if (e.target && e.target.id === "pageName") e.target._hist = false;
  }, true);

  /* 顶部瞬时提示：用状态栏文字即可，避免频繁弹 toast */
  var flashTimer = null;
  function flash(text) { say(text); clearTimeout(flashTimer); flashTimer = setTimeout(function () { if (def) say("正在编辑「" + (def.名称 || baseName(currentFile)) + "」：点画面里的任意一块就能修改"); }, 2600); }

  /* ---------- 面包屑与选中 ---------- */
  function crumbText(node) {
    var n = nodeDisplayName(node);
    return n.length > 14 ? n.slice(0, 14) + "…" : n;
  }
  function renderBreadcrumb() {
    var host = $("breadcrumb"); host.innerHTML = "";
    var rootBtn = el("button", "crumb crumb--root" + (!selected ? " current" : ""), activeScene ? "状态：" + activeScene : "页面");
    rootBtn.type = "button"; rootBtn.title = "回到页面设置（不选中任何内容）"; rootBtn.onclick = clearSelection; host.appendChild(rootBtn);
    if (!def) return;
    if (selected) {
      var base = basePath(), cur = base.slice();
      for (var i = base.length; i < selected.path.length; i++) {
        cur = cur.concat([selected.path[i]]);
        var loc = locate(cur), node = loc.node; if (!node) break;
        var step = selected.path[i];
        var sep = el("span", "crumb-sep", "›"); host.appendChild(sep);
        var label = crumbText(node);
        if (step[0] === "插槽") label = "插槽 " + step[1];
        var b = el("button", "crumb" + (i === selected.path.length - 1 ? " current" : ""), label); b.type = "button"; b.title = nodeRawLabel(node) + " · " + nodeDisplayName(node);
        (function (path) { b.onclick = function () { selectPath(path); }; })(cur);
        host.appendChild(b);
      }
    }
    if (activeScene && !selected) { host.appendChild(el("span", "crumb-sep", "›")); host.appendChild(el("span", "crumb current", "点浮层里的任意一块就能改它")); }
  }
  function selectPath(path, opts) {
    opts = opts || {};
    var loc = locate(path);
    if (!loc.node) { clearSelection(); return; }
    selected = { node: loc.node, parentArray: loc.parentArray, index: loc.index, slotName: opts.slotName !== undefined ? opts.slotName : null, path: path };
    if (opts.tab) currentTab = opts.tab;
    renderBreadcrumb(); renderOutline(); renderInspector(); highlight();
    updateHint();
  }
  function clearSelection() {
    selected = null; renderBreadcrumb(); renderOutline(); renderInspector(); highlight(); updateHint();
  }
  function updateHint() {
    var hint = $("selHint");
    if (!def) { hint.textContent = "正在读取页面…"; return; }
    if (!selected) { hint.textContent = "在画面里点一下要改的那一块；点空白处回到页面设置。"; return; }
    var target = 找插入位置();
    var where = target.mode === "child" ? "新内容会放进这一块里面" : target.mode === "slot" ? "新内容会放进插槽「" + target.slot + "」里" : "新内容会放在这一块后面";
    hint.textContent = "已选中：" + nodeDisplayName(selected.node) + " · " + where + "。";
  }
  function updateHintTargetLabel() { updateHint(); }

  /* 预览 iframe 里点了哪一块 */
  window.addEventListener("message", function (e) {
    var d = e.data; if (!d || typeof d.type !== "string") return;
    if (d.type !== "画布预览选中") return;
    if (!d.路径 || !d.路径.length) { clearSelection(); return; }
    var p = d.路径[0];
    if (p && p[0] === "状态" && p[1] !== activeScene) { activeScene = p[1]; renderSceneTabs(); renderSceneList(); }
    selectPath(d.路径);
  });

  /* ---------- 左侧：常用内容 + 项目组件 ---------- */
  var 基础块 = [
    { 名称: "大标题", 图标: "type", 节点: { 标签: "h1", 文本: "大标题" } },
    { 名称: "小标题", 图标: "type", 节点: { 标签: "h2", 文本: "小标题" } },
    { 名称: "正文", 图标: "text", 节点: { 标签: "p", 文本: "在这里写一段说明文字。" } },
    { 名称: "按钮", 图标: "button", 节点: { 标签: "button", 类: "btn btn--primary", 文本: "按钮" } },
    { 名称: "文字", 图标: "text", 节点: { 标签: "span", 文本: "一段文字" } },
    { 名称: "输入框", 图标: "input", 节点: { 标签: "input", 属性: { type: "text", placeholder: "请输入" } } },
    { 名称: "多行输入", 图标: "textarea", 节点: { 标签: "textarea", 属性: { placeholder: "请输入内容", rows: "3" } } },
    { 名称: "图片", 图标: "image", 节点: { 标签: "img", 属性: { src: "", alt: "图片说明" }, 样式: "max-width:100%" } },
    { 名称: "分隔线", 图标: "hr", 节点: { 标签: "hr" } },
    { 名称: "链接", 图标: "link", 节点: { 标签: "a", 文本: "链接文字", 属性: { href: "#" } } },
    { 名称: "图标", 图标: "sparkle", 节点: { 标签: "i", 属性: { "data-icon": "arrow-right" } } },
    { 名称: "容器", 图标: "box", 节点: { 标签: "div", 类: "card", 子级: [{ 标签: "p", 文本: "容器里的内容" }] } }
  ];
  function 默认组件属性(tag) {
    var entry = window.组件登记 && window.组件登记[tag], attrs = {};
    if (entry && entry.属性规则) Object.keys(entry.属性规则).forEach(function (k) { var d = 规范规则(entry.属性规则[k]).默认; if (d !== undefined && d !== "") attrs[k] = String(d); });
    return attrs;
  }
  function buildLibrary() {
    var basics = $("basics"); basics.innerHTML = "";
    基础块.forEach(function (b) {
      var btn = el("button", "basic-card"); btn.type = "button"; btn.dataset.search = (b.名称 + " " + b.标签).toLowerCase();
      btn.innerHTML = 图标(b.图标, 20) + "<span>" + esc(b.名称) + "</span>";
      btn.title = "拖进画面里想放的位置；也可以点一下，加到选中位置";
      btn.draggable = true;
      btn.onclick = function () { addNode(clone(b.节点), b.名称); };
      btn.addEventListener("dragstart", function (e) {
        库拖动 = { 类型: "基础", 名称: b.名称, 节点: clone(b.节点) };
        document.body.classList.add("is-lib-dragging");
        if (e.dataTransfer) { e.dataTransfer.effectAllowed = "copy"; e.dataTransfer.setData("text/plain", b.名称); }
      });
      btn.addEventListener("dragend", 清库拖动);
      basics.appendChild(btn);
    });
    var pal = $("palette"); pal.innerHTML = "";
    var reg = window.组件登记 || {};
    var tags = Object.keys(reg);
    $("componentCount").textContent = tags.length ? tags.length + " 个可用 · 按住拖进画面" : "还没有组件";
    if (!tags.length) { pal.appendChild(el("div", "wb-empty", "项目里还没有登记组件。可以先用上面的常用内容搭页面。")); return; }
    tags.forEach(function (tag) {
      var entry = reg[tag] || {};
      var card = el("button", "comp-card"); card.type = "button"; card.draggable = true; card.dataset.search = ((entry.描述 || "") + " " + tag + " 组件").toLowerCase(); card.dataset.tag = tag;
      var thumb = el("span", "comp-card__thumb");
      var fr = document.createElement("iframe"); fr.tabIndex = -1; fr.title = ""; fr.setAttribute("aria-hidden", "true");
      try {
        var previewNode = entry.预览 || { 组件: tag, 属性: 默认组件属性(tag) };
        var previewDef = previewNode && previewNode.根 ? previewNode : { 名称: "预览", 尺寸: "480x320", 根: previewNode };
        var key = "../__组件预览__/" + tag + ".page.js";
        sessionStorage.setItem("画布页面预览:" + key, JSON.stringify(previewDef));
        fr.src = "../资源/声明页.html?预览=1&页=" + encodeURIComponent(key);
      } catch (err) { /* 忽略 */ }
      thumb.appendChild(fr); card.appendChild(thumb);
      var text = el("span", "comp-card__text");
      text.appendChild(el("span", "comp-card__name", entry.描述 || tag));
      text.appendChild(el("span", "comp-card__desc", "拖进画面，或点一下添加"));
      text.appendChild(el("span", "comp-card__raw", "组件 · " + tag));
      card.appendChild(text);
      card.onclick = function () { addComponent(tag); };
      card.addEventListener("dragstart", function (e) {
        库拖动 = { 类型: "组件", 标签: tag, 名称: entry.描述 || tag };
        document.body.classList.add("is-lib-dragging");
        if (e.dataTransfer) { e.dataTransfer.effectAllowed = "copy"; e.dataTransfer.setData("text/plain", "组件 " + tag); }
      });
      card.addEventListener("dragend", 清库拖动);
      pal.appendChild(card);
    });
  }
  function filterLibrary() {
    var q = trim($("librarySearch").value).toLowerCase();
    Array.prototype.forEach.call(document.querySelectorAll("#basics .basic-card, #palette .comp-card"), function (c) {
      c.hidden = !!q && (c.dataset.search || "").indexOf(q) < 0;
    });
  }
  $("librarySearch").addEventListener("input", filterLibrary);
  Array.prototype.forEach.call(document.querySelectorAll("[data-left-tab]"), function (btn) {
    btn.addEventListener("click", function () {
      Array.prototype.forEach.call(document.querySelectorAll("[data-left-tab]"), function (b) { b.classList.toggle("active", b === btn); });
      Array.prototype.forEach.call(document.querySelectorAll("[data-left-panel]"), function (p) { p.hidden = p.getAttribute("data-left-panel") !== btn.getAttribute("data-left-tab"); });
    });
  });

  /* ---------- 从组件库拖进画面：按落点元素决定放在容器里还是它后面 ---------- */
  function 清库拖动() {
    库拖动 = null; document.body.classList.remove("is-lib-dragging");
    try {
      var doc = $("preview").contentDocument;
      if (doc) Array.prototype.forEach.call(doc.querySelectorAll(".pb-drop-in,.pb-drop-after"), function (x) { x.classList.remove("pb-drop-in", "pb-drop-after"); });
    } catch (err) { /* 预览还没就绪 */ }
  }
  function 装预览拖放() {
    var fr = $("preview"), doc = null;
    try { doc = fr.contentDocument; } catch (err) { doc = null; }
    if (!doc || doc.__pb拖放装好) return;
    doc.__pb拖放装好 = true;
    var style = doc.createElement("style");
    style.textContent = "[data-画布节点].pb-drop-in{outline:3px dashed #2563eb!important;outline-offset:3px!important;background:rgba(37,99,235,.07)!important;cursor:copy!important}" +
      "[data-画布节点].pb-drop-after{outline:3px solid #2563eb!important;outline-offset:2px!important;box-shadow:0 4px 0 0 #2563eb!important;cursor:copy!important}";
    (doc.head || doc.documentElement).appendChild(style);
    function 清() { Array.prototype.forEach.call(doc.querySelectorAll(".pb-drop-in,.pb-drop-after"), function (x) { x.classList.remove("pb-drop-in", "pb-drop-after"); }); }
    function 判(e) {
      var el = e.target && e.target.closest ? e.target.closest("[data-画布节点]") : null;
      if (!el) return null;
      var path = null; try { path = JSON.parse(el.getAttribute("data-画布节点") || "[]"); } catch (err) { return null; }
      var loc = locate(path); if (!loc || !loc.node) return null;
      return { el: el, path: path, mode: 有子容器(loc.node) ? "in" : "after" };
    }
    doc.addEventListener("dragenter", function (e) { if (!库拖动) return; e.preventDefault(); var t = 判(e); if (t) { 清(); t.el.classList.add(t.mode === "in" ? "pb-drop-in" : "pb-drop-after"); } });
    doc.addEventListener("dragover", function (e) {
      if (!库拖动) return; e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
      var t = 判(e); 清(); if (t) t.el.classList.add(t.mode === "in" ? "pb-drop-in" : "pb-drop-after");
    });
    doc.addEventListener("dragleave", function (e) { if (库拖动 && !e.relatedTarget) 清(); });
    doc.addEventListener("drop", function (e) {
      if (!库拖动) return; e.preventDefault(); e.stopPropagation();
      var d = 库拖动; 库拖动 = null; document.body.classList.remove("is-lib-dragging");
      var t = 判(e); 清();
      按落点添加(d, t ? { path: t.path, mode: t.mode } : null);
    });
  }
  function 按落点添加(d, hit) {
    if (!def || !d) return;
    var node, label;
    if (d.类型 === "组件") {
      node = { 组件: d.标签 };
      var attrs = 默认组件属性(d.标签); if (Object.keys(attrs).length) node.属性 = attrs;
      label = d.名称 + "（组件 " + d.标签 + "）";
    } else { node = clone(d.节点); label = d.名称; }
    if (!hit) { addNode(node, label); return; }
    if (hit.path[0] && hit.path[0][0] === "状态" && hit.path[0][1] !== activeScene) { activeScene = hit.path[0][1]; renderSceneTabs(); renderSceneList(); }
    var loc = locate(hit.path);
    if (!loc || !loc.node) { addNode(node, label); return; }
    var target;
    if (hit.mode === "in" && 有子容器(loc.node)) {
      var nd = loc.node;
      if (!Array.isArray(nd.子级)) nd.子级 = [];
      target = { mode: "child", arr: nd.子级, at: nd.子级.length, path: hit.path.concat([["子级", nd.子级.length]]) };
    } else if (loc.parentArray) {
      target = { mode: "sibling", arr: loc.parentArray, at: loc.index + 1, path: 同级路径(hit.path, loc.index + 1) };
    } else {
      var root = activeRoot();
      if (!Array.isArray(root.子级)) root.子级 = [];
      target = { mode: "child", arr: root.子级, at: root.子级.length, path: basePath().concat([["子级", root.子级.length]]) };
    }
    remember(true);
    target.arr.splice(target.at, 0, node);
    var nl = locate(target.path);
    selected = { node: nl.node, parentArray: nl.parentArray, index: nl.index, slotName: nl.slotName, path: target.path };
    currentTab = "content";
    renderOutline(); renderBreadcrumb(); renderInspector(); updateDirty(); renderLint(); schedulePreview(); highlight(); updateHint(); 插入说明();
    var where = hit.mode === "in" ? "「" + nodeDisplayName(loc.node) + "」里面" : "「" + nodeDisplayName(loc.node) + "」后面";
    say("已把「" + label + "」放进" + where + "，在右边改文字和外观");
    var tt = 文本目标(node);
    if (tt) setTimeout(function () { var t = $("pText"); if (t) { t.focus(); t.select(); } }, 80);
  }

  /* ---------- 加一块内容：容器里追加；选中文字/按钮时放在它后面 ---------- */
  function 找插入位置() {
    var root = activeRoot();
    if (!selected || !selected.node) return { mode: "child", path: basePath().concat([["子级", Array.isArray(root.子级) ? root.子级.length : 0]]) };
    var node = selected.node;
    if (有子容器(node)) {
      if (node.组件 && selected.slotName && node.插槽 && Array.isArray(node.插槽[selected.slotName])) {
        return { mode: "slot", slot: selected.slotName, path: selected.path.concat([["插槽", selected.slotName, node.插槽[selected.slotName].length]]) };
      }
      return { mode: "child", path: selected.path.concat([["子级", Array.isArray(node.子级) ? node.子级.length : 0]]) };
    }
    if (selected.parentArray) return { mode: "sibling", path: 同级路径(selected.path, selected.index + 1) };
    return { mode: "child", path: basePath().concat([["子级", 0]]) };
  }
  function addNode(newNode, label) {
    if (!def) { toast("请先打开或新建一个页面", "warn"); return; }
    /* 先算插入位置（此时 selected 仍指向当前选中块） */
    var target;
    if (selected && selected.node && 有子容器(selected.node)) {
      var nd = selected.node;
      if (nd.组件 && selected.slotName && nd.插槽 && Array.isArray(nd.插槽[selected.slotName])) {
        target = { mode: "slot", arr: nd.插槽[selected.slotName], at: nd.插槽[selected.slotName].length, path: selected.path.concat([["插槽", selected.slotName, nd.插槽[selected.slotName].length]]) };
      } else {
        if (!Array.isArray(nd.子级)) nd.子级 = [];
        target = { mode: "child", arr: nd.子级, at: nd.子级.length, path: selected.path.concat([["子级", nd.子级.length]]) };
      }
    } else if (selected && selected.parentArray) {
      target = { mode: "sibling", arr: selected.parentArray, at: selected.index + 1, path: 同级路径(selected.path, selected.index + 1) };
    } else {
      var root = activeRoot();
      if (!Array.isArray(root.子级)) root.子级 = [];
      target = { mode: "child", arr: root.子级, at: root.子级.length, path: basePath().concat([["子级", root.子级.length]]) };
    }
    remember(true);
    target.arr.splice(target.at, 0, newNode);
    var loc = locate(target.path);
    selected = { node: loc.node, parentArray: loc.parentArray, index: loc.index, slotName: loc.slotName, path: target.path };
    currentTab = "content";
    renderOutline(); renderBreadcrumb(); renderInspector(); updateDirty(); renderLint(); schedulePreview(); highlight(); updateHint();
    var where = target.mode === "slot" ? "插槽「" + target.slot + "」" : target.mode === "sibling" ? "选中块后面" : "当前容器里";
    say("已把「" + label + "」加到" + where + "，在右边改文字和外观");
    var tt = 文本目标(newNode);
    if (tt) setTimeout(function () { var t = $("pText"); if (t) { t.focus(); t.select(); } }, 60);
  }
  function addComponent(tag) {
    if (!def) { toast("请先打开或新建一个页面", "warn"); return; }
    var entry = (window.组件登记 && window.组件登记[tag]) || {};
    var node = { 组件: tag };
    var attrs = 默认组件属性(tag); if (Object.keys(attrs).length) node.属性 = attrs;
    addNode(node, (entry.描述 || tag) + "（组件 " + tag + "）");
  }
  function 插入说明() {
    var hint = $("addHint");
    if (!def) { hint.innerHTML = 图标("info", 13) + "<span>先打开或新建一个页面，再从这里添加内容。</span>"; return; }
    if (!selected) { hint.innerHTML = 图标("info", 13) + "<span><b>直接拖</b>：把上面的内容拖到画面里想放的位置——拖到容器上会放进去，拖到文字或按钮上会放在它后面。点一下则会加到页面最下面。</span>"; return; }
    var target = 找插入位置();
    var txt = (target.mode === "slot" ? "现在选中了「" + nodeDisplayName(selected.node) + "」的插槽：" + target.slot + "，点一下会加到插槽里。"
      : target.mode === "sibling" ? "现在选中了「" + nodeDisplayName(selected.node) + "」，点一下会加在它后面。"
      : "现在选中了「" + nodeDisplayName(selected.node) + "」，点一下会放进它里面。") + "也可以直接拖到画面里任意位置。";
    hint.innerHTML = 图标("info", 13) + "<span>" + esc(txt) + "</span>";
  }

  /* ---------- 页面结构大纲 ---------- */
  function renderOutline() {
    var host = $("outline"); host.innerHTML = "";
    if (!def) return;
    function addRow(node, path, depth) {
      var loc = locate(path);
      var isRoot = depth === 0;
      var row = el("div", "outline-row" + (selected && samePath(selected.path, path) ? " sel" : ""));
      row.style.paddingLeft = (3 + depth * 12) + "px";
      row.dataset.path = JSON.stringify(path);
      var grip = el("span", "outline-row__drag"); grip.innerHTML = isRoot ? "" : 图标("drag", 13); row.appendChild(grip);
      var ic = el("span", "outline-row__icon"); ic.innerHTML = 图标(isRoot ? "page" : nodeIconName(node), 13); row.appendChild(ic);
      var nameText = isRoot ? (activeScene ? "状态浮层（整块）" : "页面整体（根）") : nodeDisplayName(node);
      if (!isRoot && node.属性 && node.属性.id) nameText += " #" + node.属性.id;
      var nm = el("span", "outline-row__name", nameText); row.appendChild(nm);
      row.appendChild(el("span", "outline-row__raw", isRoot ? "" : (node.组件 || node.标签 || "文字")));
      row.title = nodeRawLabel(node) + " · " + nameText;
      row.onclick = function () { selectPath(path); };
      if (!isRoot) {
        row.draggable = true;
        row.ondragstart = function (e) { 拖路径 = path; row.classList.add("dragging"); if (e.dataTransfer) { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", "outline"); } };
        row.ondragend = function () { row.classList.remove("dragging"); 拖路径 = null; clearOutlineDrop(); };
        row.ondragover = function (e) {
          if (!拖路径) return;
          e.preventDefault(); e.stopPropagation();
          clearOutlineDrop();
          var r = row.getBoundingClientRect(), before = e.clientY < r.top + r.height / 2;
          row.classList.add(before ? "drop-before" : "drop-after");
        };
        row.ondrop = function (e) {
          if (!拖路径) return; e.preventDefault(); e.stopPropagation();
          var before = row.classList.contains("drop-before"); clearOutlineDrop();
          大纲移动(拖路径, path, before);
        };
      }
      host.appendChild(row);
      if (Array.isArray(node.子级)) node.子级.forEach(function (c, i) { addRow(c, path.concat([["子级", i]]), depth + 1); });
      if (node.插槽 && typeof node.插槽 === "object") Object.keys(node.插槽).forEach(function (s) {
        var sh = el("div", "outline-row"); sh.style.paddingLeft = (3 + (depth + 1) * 12) + "px"; sh.style.color = "var(--muted)"; sh.style.cursor = "default";
        sh.appendChild(el("span", "outline-row__name", "插槽：" + s)); host.appendChild(sh);
        (node.插槽[s] || []).forEach(function (c, i) { addRow(c, path.concat([["插槽", s, i]]), depth + 2); });
      });
    }
    addRow(activeRoot(), basePath(), 0);
    updateHint();
  }
  function clearOutlineDrop() { Array.prototype.forEach.call(document.querySelectorAll(".outline-row.drop-before,.outline-row.drop-after"), function (r) { r.classList.remove("drop-before", "drop-after"); }); }
  function 大纲移动(fromPath, toPath, before) {
    var from = locate(fromPath), to = locate(toPath);
    if (!from.parentArray || from.parentArray !== to.parentArray || !to.parentArray) { toast("只能在同一层里拖动排序，或改用右侧的上移 / 下移", "warn"); return; }
    var arr = to.parentArray; if (from.node === to.node) return;
    var insert = to.index + (before ? 0 : 1);
    remember(true);
    arr.splice(from.index, 1);
    if (from.index < insert) insert -= 1;
    arr.splice(insert, 0, from.node);
    var newPath = 同级路径(toPath, insert);
    selectPath(newPath); updateDirty(); renderLint(); schedulePreview();
    say("已调整顺序（保存后生效）");
  }
  function 上移下移(delta) {
    if (!selected || !selected.parentArray) return;
    var arr = selected.parentArray, i = selected.index, j = i + delta;
    if (j < 0 || j >= arr.length) return;
    remember(true);
    var tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    var newPath = 同级路径(selected.path, j);
    selectPath(newPath); updateDirty(); renderLint(); schedulePreview();
    say("已" + (delta < 0 ? "上移" : "下移") + "一位（保存后生效）");
  }
  function 清掉备注(node) {
    if (!node || typeof node !== "object") return;
    delete node.备注;
    if (Array.isArray(node.子级)) node.子级.forEach(清掉备注);
    if (node.插槽) Object.keys(node.插槽).forEach(function (k) { (node.插槽[k] || []).forEach(清掉备注); });
  }
  function 复制选中() {
    if (!selected || !selected.parentArray) return;
    remember(true);
    var copy = clone(selected.node); 清掉备注(copy);
    var at = selected.index + 1;
    selected.parentArray.splice(at, 0, copy);
    var newPath = 同级路径(selected.path, at);
    selectPath(newPath); updateDirty(); renderLint(); schedulePreview();
    say("已复制一份放在后面（笔记标记已清空，避免重复；保存后生效）");
  }
  function 删除选中() {
    if (!selected || !selected.parentArray) return;
    var name = nodeDisplayName(selected.node), arr = selected.parentArray, i = selected.index, path = selected.path;
    var 父路径 = path.slice(0, -1);
    remember(true);
    arr.splice(i, 1);
    var nextPath = null;
    if (arr.length) nextPath = 同级路径(path, Math.min(i, arr.length - 1));
    else if (父路径.length > basePath().length && locate(父路径).node) nextPath = 父路径;
    var hadText = 文本目标(selected.node);
    if (nextPath && locate(nextPath).node) selectPath(nextPath); else clearSelection();
    updateDirty(); renderLint(); schedulePreview();
    toast("已删除「" + name + "」" + (hadText ? "" : "") + "，可以按 Ctrl+Z 撤销", "ok");
  }

  function renderAll() {
    renderSceneTabs(); renderBreadcrumb(); renderOutline(); renderInspector(); renderLint(); updateDirty(); updateHint(); 插入说明();
  }

  /* ---------- 右侧面板：页面设置 / 选中块属性 ---------- */
  function renderInspector() {
    var has = !!(def && selected && selected.node);
    $("pagePanel").hidden = !def || has;
    $("nodePanel").hidden = !has;
    if (!def) return;
    if (!has) { fillPagePanel(); return; }
    renderNodeHeader(); renderTabs(); renderTabPanel();
  }
  function renderNodeHeader() {
    if (!selected || !selected.node) return;
    var node = selected.node;
    $("nodeIcon").innerHTML = 图标(nodeIconName(node), 22);
    $("nodeKind").textContent = node.组件 ? "项目组件" : nodeDisplayName(node);
    $("nodeRaw").textContent = nodeRawLabel(node);
    var names = [];
    var base = basePath(), cur = base.slice();
    if (activeScene) names.push("状态：" + activeScene);
    for (var i = base.length; i < selected.path.length; i++) {
      cur = cur.concat([selected.path[i]]);
      var n = locate(cur).node; if (!n) break;
      names.push(i === selected.path.length - 1 ? nodeDisplayName(n) : crumbText(n));
    }
    $("nodePath").textContent = "位置：" + names.join(" › ");
    $("nodePath").title = $("nodePath").textContent;
    var canMove = !!selected.parentArray;
    $("btnMoveUp").disabled = !canMove || selected.index <= 0;
    $("btnMoveDown").disabled = !canMove || selected.index >= selected.parentArray.length - 1;
    $("btnDup").disabled = !canMove;
    $("btnDelete").disabled = !canMove;
  }
  function renderTabs() {
    Array.prototype.forEach.call(document.querySelectorAll("[data-tab]"), function (b) { b.classList.toggle("active", b.getAttribute("data-tab") === currentTab); });
    var entry = selected && selected.node ? 组件信息(selected.node) : null;
    var rules = entry && entry.属性规则 ? Object.keys(entry.属性规则) : [];
    $("paramCount").hidden = !rules.length;
    $("paramCount").textContent = String(rules.length);
  }
  function renderTabPanel() {
    var host = $("tabContent"); host.innerHTML = "";
    if (!selected || !selected.node) return;
    var node = selected.node;
    if (currentTab === "style") renderStyleTab(host, node);
    else if (currentTab === "params") renderParamsTab(host, node);
    else if (currentTab === "advanced") renderAdvancedTab(host, node);
    else renderContentTab(host, node);
  }
  Array.prototype.forEach.call(document.querySelectorAll("[data-tab]"), function (b) {
    b.addEventListener("click", function () { currentTab = b.getAttribute("data-tab"); renderTabs(); renderTabPanel(); });
  });

  /* ---------- 内容 tab ---------- */
  function renderContentTab(host, node) {
    var entry = 组件信息(node);
    var tt = 文本目标(node);
    var html = "";
    if (entry) {
      html += '<div class="callout" style="margin-bottom:10px">' + 图标("info", 14) + '<span><b>' + esc(entry.描述 || node.组件) + "</b>" +
        (entry.插槽 && entry.插槽.length ? " · 可以往里面放内容" : "") + ' <span class="mono">组件 ' + esc(node.组件) + "</span></span></div>";
    }
    html += '<section class="wb-card"><h3 class="wb-card__title">显示的文字</h3><label class="wb-field">';
    if (tt) {
      var 说明 = tt.node === node
        ? (tt.pure ? "这段文字会原样显示在页面上；改完画面马上更新。" : "改的是这一块直接显示的文字；改完画面马上更新。")
        : "这一块里面还有小文字，这里改的是它（比如按钮上的字）；改完画面马上更新。";
      html += '<textarea id="pText" rows="3" placeholder="输入要显示的文字">' + esc(tt.node.文本 || "") + "</textarea>";
      html += '<small class="wb-help">' + 说明 + "</small>";
    } else if (node.组件) {
      html += '<div class="wb-empty">这个组件没有可以直接改的文字。它里面的标题、内容在左边「页面结构」里展开后选中修改。</div>';
    } else {
      html += '<textarea id="pText" rows="3" disabled placeholder="这一块没有可以直接改的文字"></textarea><small class="wb-help">' +
        (node.标签 === "img" ? "图片没有文字。想改图片说明，到「参数」里改「图片说明」。"
          : node.标签 === "input" || node.标签 === "textarea" ? "输入框里显示的是提示文字或默认内容，到「参数」里改。"
          : node.标签 === "hr" ? "分隔线没有文字。"
          : node.标签 === "i" ? "图标没有文字，到「参数」里换图标。"
          : "这一块里没有文字；可以给它加子内容，或选中里面的文字来改。") + "</small>";
    }
    html += "</label>";
    if (tt) html += '<div class="wb-help" id="textCount" style="margin-top:4px">当前 ' + String(tt.node.文本 || "").length + " 个字</div>";
    html += "</section>";

    if (entry && entry.插槽 && entry.插槽.length) {
      html += '<section class="wb-card"><h3 class="wb-card__title">可放置内容的位置</h3><p class="wb-help" style="margin-top:0">选中一个位置后，从左边「添加内容」点内容，新内容就会放进这个位置。</p><div id="slotList" class="slot-list">';
      html += '<button type="button" class="slot-opt' + (!selected.slotName ? " active" : "") + '" data-slot=""><span>主要内容区</span><small>默认位置</small></button>';
      entry.插槽.forEach(function (s) {
        html += '<button type="button" class="slot-opt' + (selected.slotName === s.名称 ? " active" : "") + '" data-slot="' + esc(s.名称) + '"><span>' + esc(s.说明 || s.名称) + '</span><small>' + esc(s.名称) + "</small></button>";
      });
      html += "</div></section>";
    }
    host.innerHTML = html;

    var ta = $("pText");
    if (ta && !ta.disabled) {
      ta.addEventListener("focus", function () { ta._hist = false; });
      ta.addEventListener("input", function () {
        var cur = selected && selected.node ? 文本目标(selected.node) : null; if (!cur) return;
        if (!this._hist) { remember(true); this._hist = true; }
        var v = this.value;
        if (cur.pure) cur.node.文本 = v; else if (v === "") delete cur.node.文本; else cur.node.文本 = v;
        var cnt = $("textCount"); if (cnt) cnt.textContent = "当前 " + v.length + " 个字";
        afterEdit({ noInspector: true });
      });
    }
    var slots = $("slotList");
    if (slots) Array.prototype.forEach.call(slots.querySelectorAll(".slot-opt"), function (b) {
      b.addEventListener("click", function () {
        if (!selected) return;
        selected.slotName = b.getAttribute("data-slot") || null;
        Array.prototype.forEach.call(slots.querySelectorAll(".slot-opt"), function (x) { x.classList.toggle("active", x === b); });
        updateHint();
        var target = 找插入位置();
        say(target.mode === "slot" ? "已选位置：插槽「" + target.slot + "」。现在从左边点内容，就会放进去" : "已选位置：主要内容区。现在从左边点内容，就会放进去");
      });
    });
  }

  /* ---------- 外观 tab ---------- */
  function 解析样式(text) {
    var map = Object.create(null);
    String(text || "").split(";").forEach(function (p) { var i = p.indexOf(":"); if (i < 0) return; var k = p.slice(0, i).trim(); if (k) map[k] = p.slice(i + 1).trim(); });
    return map;
  }
  function 合并样式(map) { var parts = []; Object.keys(map).forEach(function (k) { if (map[k] !== "" && map[k] !== undefined) parts.push(k + ":" + map[k]); }); return parts.join(";"); }
  function 设样式(node, key, value) {
    var map = 解析样式(node.样式);
    if (value === "" || value === undefined) delete map[key]; else map[key] = value;
    var text = 合并样式(map);
    if (text) node.样式 = text; else delete node.样式;
  }
  var 文字色板 = [{ 值: "", 中文: "默认" }, { 值: "#1f2327", 中文: "正文黑" }, { 值: "#3f4854", 中文: "深灰" }, { 值: "#667085", 中文: "中灰" }, { 值: "#2563eb", 中文: "品牌蓝" }, { 值: "#157347", 中文: "成功绿" }, { 值: "#946200", 中文: "警告黄" }, { 值: "#c43232", 中文: "危险红" }, { 值: "#ffffff", 中文: "白色" }];
  var 背景色板 = [{ 值: "", 中文: "默认（透明）" }, { 值: "#ffffff", 中文: "白色" }, { 值: "#f7f9fc", 中文: "浅灰" }, { 值: "#eef4ff", 中文: "浅蓝" }, { 值: "#ecf8f2", 中文: "浅绿" }, { 值: "#fdf7e8", 中文: "浅黄" }, { 值: "#fdeff0", 中文: "浅红" }, { 值: "#161b22", 中文: "深黑" }];
  var 外观分组 = [
    { 名: "文字", 项: [
      { key: "font-size", 名: "字号", 类型: "select", 选项: [["", "默认"], ["12px", "小字"], ["14px", "正文"], ["16px", "稍大"], ["18px", "大"], ["22px", "标题"], ["28px", "大标题"], ["36px", "特大"], ["48px", "超大"]] },
      { key: "font-weight", 名: "字重", 类型: "seg", 选项: [["", "默认"], ["400", "常规"], ["600", "加粗"], ["700", "特粗"]] },
      { key: "text-align", 名: "对齐", 类型: "seg", 选项: [["", "默认"], ["left", "靠左"], ["center", "居中"], ["right", "靠右"]] },
      { key: "line-height", 名: "行高", 类型: "select", 选项: [["", "默认"], ["1.4", "紧凑"], ["1.6", "标准"], ["1.8", "宽松"], ["2", "很宽"]] },
      { key: "color", 名: "文字颜色", 类型: "color", 色板: 文字色板 }
    ] },
    { 名: "区块", 项: [
      { key: "background", 名: "背景色", 类型: "color", 色板: 背景色板 },
      { key: "padding", 名: "内边距", 类型: "select", 选项: [["", "默认"], ["4px", "很小"], ["8px", "小"], ["12px", "稍小"], ["16px", "中"], ["24px", "大"], ["32px", "很大"]] },
      { key: "border-radius", 名: "圆角", 类型: "select", 选项: [["", "默认"], ["4px", "小圆角"], ["8px", "中圆角"], ["12px", "大圆角"], ["16px", "很大"], ["999px", "胶囊形"]] },
      { key: "width", 名: "宽度", 类型: "select", 选项: [["", "默认"], ["100%", "铺满整行"], ["50%", "占一半"], ["320px", "固定 320 宽"], ["200px", "固定 200 宽"]] },
      { key: "margin-top", 名: "上间距", 类型: "select", 选项: [["", "默认"], ["0px", "无"], ["4px", "很小"], ["8px", "小"], ["16px", "中"], ["24px", "大"], ["32px", "很大"]] },
      { key: "margin-bottom", 名: "下间距", 类型: "select", 选项: [["", "默认"], ["0px", "无"], ["4px", "很小"], ["8px", "小"], ["16px", "中"], ["24px", "大"], ["32px", "很大"]] }
    ] }
  ];
  function renderStyleTab(host, node) {
    var st = 解析样式(node.样式);
    var html = '<section class="wb-card"><div class="wb-subhead" style="margin-top:0"><b>外观</b><button id="btnResetStyle" class="text-btn" type="button">恢复默认外观</button></div>' +
      '<p class="wb-help" style="margin-top:0;margin-bottom:10px">点选就生效，不用写样式代码。下拉里写着「中文说明 · 原始值」，原始值就是写进文件的写法。</p><div id="styleControls">';
    外观分组.forEach(function (g) {
      html += '<div class="style-group"><div class="style-group__title">' + esc(g.名) + "</div>";
      g.项.forEach(function (it) {
        var cur = st[it.key] || "";
        html += '<div class="style-item' + (cur ? " is-set" : "") + '"><span class="style-item__label" title="写进文件的写法：' + esc(it.key) + '"><i></i>' + esc(it.名) + "</span>";
        if (it.类型 === "select") {
          html += '<select data-sk="' + it.key + '" aria-label="' + esc(it.名) + '"></select>';
        } else if (it.类型 === "seg") {
          html += '<div class="seg" data-sk-seg="' + it.key + '" role="group" aria-label="' + esc(it.名) + '">';
          it.选项.forEach(function (o) {
            html += '<button type="button" class="seg__btn' + ((cur || "") === o[0] ? " active" : "") + '" data-val="' + esc(o[0]) + '" title="' + esc(it.key + ": " + (o[0] || "默认")) + '"' + (cur === o[0] && o[0] ? "" : "") + ">" + esc(o[1]) + "</button>";
          });
          html += "</div>";
        } else {
          html += '<div class="style-color" data-sk-color="' + it.key + '"></div>';
        }
        html += "</div>";
      });
      html += "</div>";
    });
    html += "</div></section>";
    html += '<section class="wb-card wb-card--soft"><h3 class="wb-card__title">小提示</h3><p class="wb-help" style="margin-top:0">每个选项左边的小蓝点表示这一项已经单独设置过；想全部重来就点上面的「恢复默认外观」。</p></section>';
    host.innerHTML = html;

    function commit(key, val, colorEv) {
      if (colorEv === "input") { remember(); 设样式(node, key, val); afterEdit({ noInspector: true }); return; }
      remember(true); 设样式(node, key, val);
      afterEdit({ inspector: true });
    }
    Array.prototype.forEach.call(host.querySelectorAll("select[data-sk]"), function (sel) {
      var it = findItem(sel.getAttribute("data-sk"));
      var opts = it.选项.map(function (o) { return T.下拉选项(o[0], o[1], o[0]); });
      T.填下拉(sel, opts, st[it.key] || "", "（文件里现在的写法）");
      sel.addEventListener("change", function () { commit(it.key, sel.value); });
    });
    Array.prototype.forEach.call(host.querySelectorAll("[data-sk-seg]"), function (seg) {
      var key = seg.getAttribute("data-sk-seg");
      Array.prototype.forEach.call(seg.querySelectorAll(".seg__btn"), function (b) {
        b.addEventListener("click", function () { commit(key, b.getAttribute("data-val")); });
      });
    });
    Array.prototype.forEach.call(host.querySelectorAll("[data-sk-color]"), function (box) {
      var key = box.getAttribute("data-sk-color"), it = findItem(key);
      T.色板(box, it.色板, st[key] || "", function (v, ev) { commit(key, v, ev || "click"); });
    });
    $("btnResetStyle").addEventListener("click", function () {
      if (!node.样式) { toast("这一块没有单独设置外观，已经是默认样子", "warn"); return; }
      remember(true); delete node.样式; afterEdit({ inspector: true }); say("已恢复默认外观");
    });
  }
  function findItem(key) {
    for (var i = 0; i < 外观分组.length; i++) for (var j = 0; j < 外观分组[i].项.length; j++) if (外观分组[i].项[j].key === key) return 外观分组[i].项[j];
    return null;
  }

  /* ---------- 参数 tab：组件参数（按属性规则生成交互控件） ---------- */
  var 参数中文名 = { title: "标题", subtitle: "副标题", desc: "说明文字", description: "说明文字", active: "当前高亮项", size: "尺寸档位", state: "显示状态", status: "状态", placeholder: "输入提示", disabled: "是否禁用", readonly: "是否只读", required: "是否必填", loading: "是否加载中", value: "当前值", type: "类型", kind: "种类", mode: "模式", src: "图片地址", image: "图片", img: "图片", alt: "图片说明", count: "数量", total: "总数", visible: "是否显示", show: "是否显示", hidden: "是否隐藏", color: "颜色", bg: "背景色", background: "背景色", text: "文字", label: "标签文字", name: "名称", items: "选项列表", options: "可选项", data: "数据", list: "列表内容", content: "内容", max: "最大值", min: "最小值", step: "步长", width: "宽度", height: "高度", gap: "间距", columns: "列数", cols: "列数", rows: "行数", url: "链接地址", href: "链接地址", target: "打开方式", align: "对齐方式", level: "级别", icon: "图标", index: "序号", no: "编号", number: "编号", num: "编号", seq: "序号", order: "顺序", code: "编码", id: "编号", "编号": "编号", "序号": "序号", "名称": "名称", "标题": "标题", "内容": "内容", "状态": "状态", "类型": "类型", "数量": "数量", "颜色": "颜色", "图标": "图标", "图片": "图片", "链接": "链接", "说明": "说明", "提示": "提示文字", tip: "提示文字", page: "页码", pageSize: "每页条数", ratio: "比例", position: "位置", offset: "偏移", duration: "时长", delay: "延迟", loop: "是否循环", autoplay: "是否自动播放", border: "边框", radius: "圆角", round: "是否圆角", theme: "主题", variant: "样式变体", checked: "是否选中", selected: "是否已选", open: "是否展开", multiple: "是否多选", default: "默认值", empty: "空状态文字", value2: "值" };
  var 枚举中文 = { ok: "正常内容", empty: "空状态", desktop: "桌面版", wide: "宽屏版", mobile: "手机版", true: "开启", false: "关闭", yes: "是", no: "否", on: "开", off: "关", primary: "主要样式", secondary: "次要样式", ghost: "透明样式", danger: "危险", warning: "警告", success: "成功", info: "提示", link: "文字链接", default: "默认", active: "激活", disabled: "禁用", loading: "加载中", left: "靠左", center: "居中", right: "靠右", top: "顶部", middle: "垂直居中", bottom: "底部", horizontal: "横向排列", vertical: "纵向排列", small: "小号", medium: "中号", large: "大号", mini: "迷你", dark: "深色", light: "浅色", auto: "自动", solid: "实线", dashed: "虚线", dotted: "点线", cover: "铺满裁切", contain: "完整显示", round: "圆形", circle: "圆形", square: "方形", row: "横向", column: "纵向", grid: "网格", list: "列表", card: "卡片", table: "表格", day: "日间", night: "夜间", asc: "升序", desc: "降序", always: "总是", never: "从不", hover: "悬停时", click: "点击时", "0": "否（0）", "1": "是（1）" };
  var 参数色板 = [{ 值: "", 中文: "默认" }, { 值: "#2563eb", 中文: "品牌蓝" }, { 值: "#157347", 中文: "成功绿" }, { 值: "#946200", 中文: "警告黄" }, { 值: "#c43232", 中文: "危险红" }, { 值: "#161b22", 中文: "深黑" }, { 值: "#667085", 中文: "中灰" }, { 值: "#ffffff", 中文: "白色" }];
  /* 统一规则写法：兼容中文键（模板默认）和英文键（手写组件元数据时常见） */
  function 规范规则(rule) {
    rule = rule && typeof rule === "object" ? rule : {};
    var rawType = rule.类型 !== undefined ? rule.类型 : rule.type;
    var 选项 = rule.选项 !== undefined ? rule.选项 : rule.options;
    var 默认 = rule.默认 !== undefined ? rule.默认 : rule.default;
    var 必填 = rule.必填 !== undefined ? rule.必填 : rule.required;
    var 说明 = rule.说明 !== undefined ? rule.说明 : (rule.description !== undefined ? rule.description : rule.desc);
    var 名称 = rule.名称 !== undefined ? rule.名称 : (rule.label !== undefined ? rule.label : rule.title);
    var t = String(rawType === undefined || rawType === null ? "" : rawType).trim();
    var tl = t.toLowerCase();
    var 映射 = { string: "string", text: "string", "文本": "string", "文字": "string", enum: "enum", select: "enum", "单选": "enum", "枚举": "enum", boolean: "boolean", bool: "boolean", switch: "boolean", "开关": "boolean", "布尔": "boolean", number: "number", int: "number", float: "number", "数字": "number", "数值": "number", color: "color", "颜色": "color", json: "json", object: "json", array: "json", "对象": "json" };
    var nt = 映射[tl] || 映射[t] || "";
    if (!nt) {
      if (Array.isArray(选项)) nt = "enum";
      else if (typeof 默认 === "boolean") nt = "boolean";
      else if (typeof 默认 === "number") nt = "number";
      else nt = "string";
    }
    var norm = { 类型: nt, 默认: 默认, 必填: !!必填, 说明: 说明 ? String(说明) : "", 名称: 名称 ? String(名称) : "" };
    if (Array.isArray(选项)) norm.选项 = 选项;
    var 最小 = rule.最小 !== undefined ? rule.最小 : rule.min;
    var 最大 = rule.最大 !== undefined ? rule.最大 : rule.max;
    var 步长 = rule.步长 !== undefined ? rule.步长 : rule.step;
    if (最小 !== undefined && 最小 !== null && 最小 !== "") norm.最小 = 最小;
    if (最大 !== undefined && 最大 !== null && 最大 !== "") norm.最大 = 最大;
    if (步长 !== undefined && 步长 !== null && 步长 !== "") norm.步长 = 步长;
    if (rule.占位 !== undefined || rule.placeholder !== undefined) norm.占位 = String(rule.占位 !== undefined ? rule.占位 : rule.placeholder);
    norm.多行 = !!(rule.多行 || rule.multiline || rule.textarea);
    return norm;
  }
  function 参数中文(key, rule) {
    if (rule && rule.名称) return rule.名称;
    if (参数中文名[key]) return 参数中文名[key];
    if (/[\u4e00-\u9fa5]/.test(String(key))) return String(key);
    if (rule && rule.说明) return rule.说明;
    return String(key);
  }
  function 枚举显示(v) { var s = String(v); return 枚举中文[s] || 枚举中文[s.toLowerCase()] || s; }
  /* 选项可以是字符串数组，也可以是 { 值, 中文 } / { value, label } 对象数组 */
  function 选项列表(rule) {
    var opts = rule && Array.isArray(rule.选项) ? rule.选项 : [];
    return opts.map(function (o) {
      if (o && typeof o === "object") {
        var v = o.值 !== undefined ? o.值 : (o.value !== undefined ? o.value : (o.代码 !== undefined ? o.代码 : (o.code !== undefined ? o.code : "")));
        var cn = o.中文 !== undefined ? o.中文 : (o.label !== undefined ? o.label : (o.名称 !== undefined ? o.名称 : (o.text !== undefined ? o.text : "")));
        var raw = String(v === undefined || v === null ? "" : v);
        return { 值: raw, 中文: String(cn || 枚举显示(raw)) };
      }
      var raw2 = String(o);
      return { 值: raw2, 中文: 枚举显示(raw2) };
    });
  }
  function 取参数(node, key, rule) {
    var attrs = node.属性 || {}, own = Object.prototype.hasOwnProperty.call(attrs, key) && attrs[key] !== undefined && attrs[key] !== "";
    var def = rule && rule.默认 !== undefined ? String(rule.默认) : "";
    return { val: own ? String(attrs[key]) : def, explicit: own, def: def };
  }
  function 原始写法(key, val) {
    var s = String(val === undefined ? "" : val);
    if (s.length > 70) s = s.slice(0, 67) + "…";
    return key + ": '" + s.replace(/\\/g, "\\\\").replace(/'/g, "\\'") + "'";
  }
  function 值行HTML(key, rule, info) {
    if (info.explicit) return "写进文件：<b>" + esc(原始写法(key, info.val)) + "</b>";
    if (info.val !== "") return "文件里没单独写，画面按默认值显示：<b>" + esc(原始写法(key, info.val)) + "</b>";
    return "还没设置（文件里不写这个参数）";
  }
  function 更新参数卡片值(card, node, key, rule) {
    var info = 取参数(node, key, rule);
    var line = card.querySelector(".prop-value"); if (line) line.innerHTML = 值行HTML(key, rule, info);
    var reset = card.querySelector("[data-reset]"); if (reset) reset.hidden = !(info.explicit && (rule.默认 === undefined || info.val !== info.def));
  }
  function 参数控件HTML(type, rule, info) {
    if (type === "enum") {
      var opts = 选项列表(rule);
      var s = '<div class="prop-pills">' + opts.map(function (o) {
        var raw = o.值, label = o.中文, active = String(info.val) === raw;
        return '<button type="button" class="prop-pill' + (active ? " active" : "") + '" data-opt="' + esc(raw) + '" title="写进文件的值：' + esc(raw) + '">' + esc(label) + (label !== raw ? " <small>" + esc(raw) + "</small>" : "") + "</button>";
      }).join("") + "</div>";
      var hit = opts.some(function (o) { return o.值 === String(info.val); });
      if (opts.length && String(info.val) !== "" && !hit) s += '<p class="wb-error">文件里现在的值是「' + esc(info.val) + "」，不在可选项里；点上面任意一个选项就能改成合法的值。</p>";
      return s;
    }
    if (type === "boolean") {
      var bv = String(info.val) === "true";
      return '<label class="wb-switch"><input type="checkbox" data-ctl="bool"' + (bv ? " checked" : "") + '><span class="wb-switch__track"></span><span class="wb-switch__text">' + (bv ? "开启 · true" : "关闭 · false") + "</span></label>";
    }
    if (type === "number") {
      var n = Number(info.val); if (!isFinite(n)) n = 0;
      var min = rule.最小 !== undefined ? rule.最小 : 0;
      var max = rule.最大 !== undefined ? rule.最大 : Math.max(100, n + 10, min + 1);
      var step = rule.步长 !== undefined ? rule.步长 : 1;
      return '<div class="attr-row"><input type="range" data-ctl="range" min="' + esc(min) + '" max="' + esc(max) + '" step="' + esc(step) + '" value="' + esc(n) + '" aria-label="' + esc(参数中文("", rule)) + '">' +
        '<input type="number" data-ctl="num" min="' + esc(min) + '" max="' + esc(max) + '" step="' + esc(step) + '" value="' + esc(info.val) + '" aria-label="' + esc(参数中文("", rule)) + ' 数值"></div>';
    }
    if (type === "color") return '<div data-ctl="color"></div>';
    if (type === "json") {
      var ok = true, msg = "还没填内容";
      if (String(info.val).trim() !== "") { try { JSON.parse(info.val); msg = "格式正确 ✓"; } catch (err) { ok = false; msg = "现在的内容不是合法 JSON：" + err.message; } }
      else ok = false;
      return '<textarea data-ctl="json" rows="3" spellcheck="false" placeholder="例如：{&quot;a&quot;: 1} 或 [&quot;x&quot;, &quot;y&quot;]">' + esc(info.val) + '</textarea><div class="json-state ' + (ok ? "ok" : "err") + '" data-json-state>' + esc(msg) + "</div>";
    }
    if (rule.多行) return '<textarea data-ctl="text" rows="3">' + esc(info.val) + "</textarea>";
    return '<input type="text" data-ctl="text" value="' + esc(info.val) + '" placeholder="' + esc(rule.占位 || "输入文字") + '" autocomplete="off">';
  }
  function 参数卡片HTML(node, key, rule, idx) {
    var info = 取参数(node, key, rule);
    var type = rule.类型 || "string";
    var cn = 参数中文(key, rule);
    var help = rule.说明 && rule.说明 !== cn ? rule.说明 : "";
    var type名 = type === "enum" ? "单选" : type === "boolean" ? "开关" : type === "number" ? "数字" : type === "color" ? "颜色" : type === "json" ? "JSON" : "文字";
    var canReset = info.explicit && (rule.默认 === undefined || info.val !== info.def);
    return '<div class="prop-card" data-prop-card="' + idx + '">' +
      '<div class="prop-card__head"><div><div class="prop-card__title">' + esc(cn) + (rule.必填 ? ' <span class="badge badge--danger">必填</span>' : "") + ' <span class="badge">' + type名 + "</span></div>" +
      '<span class="prop-card__raw">参数名 · ' + esc(key) + "</span></div>" +
      '<button type="button" class="text-btn" data-reset' + (canReset ? "" : " hidden") + ">恢复默认</button></div>" +
      '<div class="prop-control">' + 参数控件HTML(type, rule, info) + "</div>" +
      (help ? '<p class="prop-card__help">' + esc(help) + "</p>" : "") +
      '<div class="prop-value">' + 值行HTML(key, rule, info) + "</div></div>";
  }
  function 绑定参数卡片(card, node, key, rule) {
    var type = rule.类型 || "string";
    function 写(v, opts) { 写参数(node, key, v); afterEdit(opts || { noInspector: true }); }
    var reset = card.querySelector("[data-reset]");
    if (reset) reset.addEventListener("click", function () {
      remember(true);
      if (rule.默认 !== undefined && rule.默认 !== "") 写参数(node, key, String(rule.默认)); else 写参数(node, key, "");
      afterEdit({ inspector: true });
    });
    if (type === "enum") {
      Array.prototype.forEach.call(card.querySelectorAll(".prop-pill"), function (b) {
        b.addEventListener("click", function () { remember(true); 写参数(node, key, b.getAttribute("data-opt")); afterEdit({ inspector: true }); });
      });
    } else if (type === "boolean") {
      var cb = card.querySelector('[data-ctl="bool"]');
      cb.addEventListener("change", function () { remember(true); 写参数(node, key, cb.checked ? "true" : "false"); afterEdit({ inspector: true }); });
    } else if (type === "number") {
      var rg = card.querySelector('[data-ctl="range"]'), nm = card.querySelector('[data-ctl="num"]');
      rg.addEventListener("input", function () { remember(); 写参数(node, key, rg.value); nm.value = rg.value; 更新参数卡片值(card, node, key, rule); afterEdit({ noInspector: true }); });
      nm.addEventListener("input", function () {
        if (nm.value === "") return;
        var v = Number(nm.value); if (!isFinite(v)) return;
        remember(); 写参数(node, key, String(v)); rg.value = String(v); 更新参数卡片值(card, node, key, rule); afterEdit({ noInspector: true });
      });
    } else if (type === "color") {
      var box = card.querySelector('[data-ctl="color"]');
      T.色板(box, 参数色板, 取参数(node, key, rule).val, function (v, ev) {
        if (ev === "input") { remember(); 写参数(node, key, v); 更新参数卡片值(card, node, key, rule); afterEdit({ noInspector: true }); }
        else { remember(true); 写参数(node, key, v); afterEdit({ inspector: true }); }
      });
    } else if (type === "json") {
      var ta = card.querySelector('[data-ctl="json"]'), st = card.querySelector("[data-json-state]");
      function setMsg(ok, msg) { if (!st) return; st.textContent = msg; st.className = "json-state " + (ok ? "ok" : "err"); }
      ta.addEventListener("input", function () {
        var v = ta.value;
        if (v.trim() === "") { remember(); 写参数(node, key, ""); setMsg(false, "已清空，不写这个参数"); 更新参数卡片值(card, node, key, rule); afterEdit({ noInspector: true }); return; }
        try { JSON.parse(v); remember(); 写参数(node, key, v); setMsg(true, "格式正确 ✓"); 更新参数卡片值(card, node, key, rule); afterEdit({ noInspector: true }); }
        catch (err) { setMsg(false, "还不是合法 JSON：" + err.message); }
      });
    } else {
      var ip = card.querySelector('[data-ctl="text"]');
      ip.addEventListener("input", function () { remember(); 写参数(node, key, ip.value); 更新参数卡片值(card, node, key, rule); afterEdit({ noInspector: true }); });
    }
  }

  /* ---------- 参数 tab：普通元素的常用属性也做成交互控件 ---------- */
  function 上下文字段(node) {
    var tag = node && node.标签 ? node.标签 : "";
    var list = [];
    if (!tag) return list;
    function add(key, cn, type, extra) { var f = { key: key, 中文: cn, 类型: type }; if (extra) Object.keys(extra).forEach(function (k) { f[k] = extra[k]; }); list.push(f); }
    if (tag === "button" || tag === "a") {
      add("data-go", "点击后去哪一页", "route", { 说明: "从项目的跳转表里选一个页面动作；留空就不跳转。写进文件的是 data-go 里的动作名。" });
      add("data-params", "跳转时附带的参数", "text", { 占位: "例如：scene=done", 说明: "接在目标地址后面的参数，一般不用填。" });
      add("data-open", "点击后打开浮层", "open", { 说明: "选页面上某个元素的编号（id），点了就打开它。浮层一般写在「状态」里。" });
      add("data-close", "点击后关闭浮层", "close", { 说明: "选页面上某个元素的编号（id），点了就关掉它。" });
      if (tag === "a") add("href", "链接网址", "text", { 占位: "https://… 或 #", 说明: "普通网址链接；页面内跳转优先用上面的「点击后去哪一页」。" });
    } else if (tag === "img") {
      add("src", "图片", "image", { 说明: "填图片网址，或点「选择图片」从电脑选一张。选中的图片会存进页面文件，建议小于 1MB。" });
      add("alt", "图片说明", "text", { 占位: "给看不到图片的人看的说明", 说明: "图片加载失败或读屏时显示的文字。" });
    } else if (tag === "input" || tag === "textarea" || tag === "select") {
      if (tag !== "textarea") add("type", "输入类型", "select", { 选项: [["text", "单行文字"], ["password", "密码"], ["email", "邮箱"], ["number", "数字"], ["tel", "电话"], ["search", "搜索"], ["date", "日期"], ["url", "网址"], ["checkbox", "勾选框"]], 说明: "决定输入框长什么样、让不让输入对应内容。" });
      add("placeholder", "输入提示文字", "text", { 占位: "显示在输入框里的灰字", 说明: "还没输入内容时显示在框里的提示。" });
      add("name", "字段名", "text", { 占位: "例如：email", 说明: "给程序识别用的名字，一般不用填。" });
      add("value", "默认内容", "text", { 占位: "一打开就填好的内容", 说明: "输入框一开始显示的内容。" });
    } else if (tag === "i") {
      add("data-icon", "图标", "icon", { 说明: "从项目图标库里点一个，图标名会写进 data-icon。" });
    }
    add("id", "元素编号", "text", { 占位: "例如：done-dialog", 说明: "给这一块起个编号（id），其他按钮就能按编号打开或关闭它。" });
    add("title", "鼠标停留提示", "text", { 占位: "鼠标停在上面时显示的小字", 说明: "鼠标移到这一块上时浮出来的提示。" });
    return list;
  }
  function 上下文键集合(node) { return 上下文字段(node).map(function (f) { return f.key; }); }
  function 路由选项() {
    var routes = window.路由 && typeof window.路由 === "object" ? window.路由 : {};
    return [T.下拉选项("", "不跳转")].concat(Object.keys(routes).map(function (k) {
      var r = routes[k] || {};
      return T.下拉选项(k, r.文字 || k, k);
    }));
  }
  function 浮层选项() {
    var ids = [], seen = {};
    function 路径文字(np) { return (np || []).map(function (s) { return s[0] === "子级" ? "第 " + (s[1] + 1) + " 项" : (s[0] === "插槽" ? "插槽 " + s[1] : "状态 " + s[1]); }).join(" › "); }
    function 收(n, label) {
      walk(n, function (node, np) {
        var id = node && node.属性 && node.属性.id;
        if (id && !seen[id]) {
          seen[id] = true;
          var 子 = 路径文字(np);
          ids.push({ id: id, 名: nodeDisplayName(node), 位置: (label ? label + (子 ? " › " + 子 : "") : 子) });
        }
      });
    }
    if (def) { 收(def.根, ""); Object.keys(def.状态 || {}).forEach(function (k) { 收(def.状态[k] && def.状态[k].浮层, "状态：" + k); }); }
    return [T.下拉选项("", "不指定")].concat(ids.map(function (x) { return T.下拉选项(x.id, "#" + x.id + "（" + x.名 + "）", x.id, x.位置 || undefined); }));
  }
  function 图表中文(name) {
    var m = { "arrow-right": "右箭头", "back": "返回", "check": "对勾", "chevron-down": "展开箭头", "close": "关闭", "home": "首页", "more": "更多", "plus": "加号", "search": "搜索", "setting": "设置", "trash": "删除", "user": "用户" };
    return m[name] || name;
  }
  function 图标svg(name, size) {
    var paths = (window.图标 && window.图标[name]) || "";
    return '<svg width="' + (size || 18) + '" height="' + (size || 18) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths + "</svg>";
  }
  function 控件下拉选项(field) {
    if (field.类型 === "route") return 路由选项();
    if (field.类型 === "open" || field.类型 === "close") return 浮层选项();
    return (field.选项 || []).map(function (o) { return T.下拉选项(o[0], o[1], o[0]); });
  }
  function 元素控件HTML(field, val) {
    if (field.类型 === "select" || field.类型 === "route" || field.类型 === "open" || field.类型 === "close") return '<select data-ctl="select" aria-label="' + esc(field.中文) + '"></select>';
    if (field.类型 === "image") return '<div class="img-pick"><input type="text" data-ctl="text" value="' + esc(val) + '" placeholder="图片网址，或点右边选择图片" autocomplete="off"><button type="button" class="wb-btn" data-pick>选择图片</button><input type="file" accept="image/*" hidden></div>';
    if (field.类型 === "icon") {
      var names = Object.keys(window.图标 || {});
      if (!names.length) return '<div class="wb-empty">项目里还没有图标库（组件/公共/图标.js）。</div>';
      return '<div class="icon-picker" data-ctl="icon">' + names.map(function (n) {
        return '<button type="button" class="icon-opt' + (val === n ? " active" : "") + '" data-icon="' + esc(n) + '" title="' + esc(图表中文(n) + " · " + n) + '">' + 图标svg(n, 18) + "<span>" + esc(图表中文(n)) + "</span><small>" + esc(n) + "</small></button>";
      }).join("") + "</div>";
    }
    return '<input type="text" data-ctl="text" value="' + esc(val) + '" placeholder="' + esc(field.占位 || "输入内容") + '" autocomplete="off">';
  }
  function 元素值行HTML(field, node) {
    var attrs = node.属性 || {}, own = Object.prototype.hasOwnProperty.call(attrs, field.key) && attrs[field.key] !== undefined && attrs[field.key] !== "";
    if (!own) return "还没设置（文件里不写这个属性）";
    var v = String(attrs[field.key]);
    var shown = v.indexOf("data:") === 0 ? "data:…（已内嵌图片）" : v;
    if (shown.length > 90) shown = shown.slice(0, 87) + "…";
    return "写进文件：<b>" + esc(field.key + '="' + shown.replace(/"/g, "&quot;") + '"') + "</b>";
  }
  function 元素卡片HTML(field, node) {
    var attrs = node.属性 || {}, own = Object.prototype.hasOwnProperty.call(attrs, field.key) && attrs[field.key] !== undefined && attrs[field.key] !== "";
    var val = own ? String(attrs[field.key]) : "";
    return '<div class="prop-card" data-ctx-card>' +
      '<div class="prop-card__head"><div><div class="prop-card__title">' + esc(field.中文) + ' <span class="badge">属性</span></div><span class="prop-card__raw">属性名 · ' + esc(field.key) + "</span></div>" +
      '<button type="button" class="text-btn" data-reset' + (own ? "" : " hidden") + ">清除</button></div>" +
      '<div class="prop-control">' + 元素控件HTML(field, val) + "</div>" +
      (field.说明 ? '<p class="prop-card__help">' + esc(field.说明) + "</p>" : "") +
      '<div class="prop-value">' + 元素值行HTML(field, node) + "</div></div>";
  }
  function 刷新元素卡片(card, node, field) {
    var attrs = node.属性 || {}, own = Object.prototype.hasOwnProperty.call(attrs, field.key) && attrs[field.key] !== undefined && attrs[field.key] !== "";
    var line = card.querySelector(".prop-value"); if (line) line.innerHTML = 元素值行HTML(field, node);
    var reset = card.querySelector("[data-reset]"); if (reset) reset.hidden = !own;
  }
  function 绑定元素卡片(card, node, field) {
    function 值(v) { 写属性(node, field.key, v); 刷新元素卡片(card, node, field); afterEdit({ noInspector: true }); }
    var reset = card.querySelector("[data-reset]");
    if (reset) reset.addEventListener("click", function () { remember(true); 写属性(node, field.key, field.默认 || ""); afterEdit({ inspector: true }); });
    if (field.类型 === "select" || field.类型 === "route" || field.类型 === "open" || field.类型 === "close") {
      var sel = card.querySelector('[data-ctl="select"]');
      T.填下拉(sel, 控件下拉选项(field), (node.属性 && node.属性[field.key]) || "", "（文件里现在写着的值）");
      sel.addEventListener("change", function () { remember(true); 写属性(node, field.key, sel.value); afterEdit({ inspector: true }); });
    } else if (field.类型 === "icon") {
      Array.prototype.forEach.call(card.querySelectorAll(".icon-opt"), function (b) {
        b.addEventListener("click", function () { remember(true); 写属性(node, field.key, b.getAttribute("data-icon")); afterEdit({ inspector: true }); });
      });
    } else if (field.类型 === "image") {
      var ip = card.querySelector('[data-ctl="text"]'), pick = card.querySelector("[data-pick]"), file = card.querySelector('input[type="file"]');
      ip.addEventListener("input", function () { remember(); 值(ip.value); });
      pick.addEventListener("click", function () { file.click(); });
      file.addEventListener("change", function () {
        var f = file.files && file.files[0]; if (!f) return;
        if (f.size > 1.6 * 1024 * 1024) { toast("图片超过 1.5MB 了，建议压缩后再选（图片会直接存进页面文件）", "warn"); file.value = ""; return; }
        var reader = new FileReader();
        reader.onload = function () { remember(true); 写属性(node, field.key, String(reader.result)); afterEdit({ inspector: true }); toast("图片已放进页面，保存后写进文件", "ok"); };
        reader.onerror = function () { toast("读取图片失败，换一张试试", "err"); };
        reader.readAsDataURL(f);
      });
    } else {
      var inp = card.querySelector('[data-ctl="text"]');
      inp.addEventListener("input", function () { remember(); 值(inp.value); });
    }
  }
  function renderParamsTab(host, node) {
    var entry = 组件信息(node);
    if (entry) {
      var rawRules = entry.属性规则 || {}, keys = Object.keys(rawRules);
      if (!keys.length) { host.innerHTML = '<div class="wb-empty">这个组件没有可配置的参数。</div>'; return; }
      var rules = {}; keys.forEach(function (k) { rules[k] = 规范规则(rawRules[k]); });
      host.innerHTML = '<div class="callout" style="margin-bottom:10px">' + 图标("sliders", 14) + "<span>点选或输入就会立刻生效。每张卡片下面写着这个参数在文件里的真实写法；点「恢复默认」回到组件默认值。</span></div>" +
        keys.map(function (k, i) { return 参数卡片HTML(node, k, rules[k], i); }).join("");
      Array.prototype.forEach.call(host.querySelectorAll("[data-prop-card]"), function (card) {
        var i = Number(card.getAttribute("data-prop-card")); 绑定参数卡片(card, node, keys[i], rules[keys[i]]);
      });
      return;
    }
    var fields = 上下文字段(node);
    if (!fields.length) { host.innerHTML = '<div class="wb-empty">纯文字没有额外参数。到「内容」里改文字，到「外观」里调样式就行。</div>'; return; }
    host.innerHTML = '<div class="callout" style="margin-bottom:10px">' + 图标("sliders", 14) + "<span>这些是「" + esc(node.标签) + "」常用的设置，已经做成点选控件；卡片下面写着它在文件里的属性名和写法。</span></div>" +
      fields.map(function (f) { return 元素卡片HTML(f, node); }).join("");
    Array.prototype.forEach.call(host.querySelectorAll("[data-ctx-card]"), function (card, i) { 绑定元素卡片(card, node, fields[i]); });
  }

  /* ---------- 高级 tab ---------- */
  function 生成笔记标识() {
    var used = {};
    if (def) {
      function 收(n) { walk(n, function (node) { if (node && node.备注) used[node.备注] = true; }); }
      收(def.根); Object.keys(def.状态 || {}).forEach(function (k) { 收(def.状态[k] && def.状态[k].浮层); });
    }
    var id;
    do { id = "note-" + Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 4); } while (used[id]);
    return id;
  }
  /* ---------- 高级：样式类下拉 + 额外参数 / 属性下拉 ---------- */
  var 类中文表 = { btn: "按钮基础样式", "btn--primary": "主按钮（蓝底白字）", "btn--secondary": "次按钮（白底描边）", "btn--ghost": "透明按钮", "btn--danger": "危险按钮（红底白字）", "btn--sm": "小号按钮", "btn--icon": "图标按钮",
    tag: "标签基础样式", "tag--brand": "品牌蓝标签", "tag--success": "成功绿标签", "tag--warning": "警告黄标签", "tag--danger": "危险红标签",
    card: "卡片", "card__head": "卡片头部", "card__body": "卡片内容区", "card__title": "卡片标题",
    "list-row": "列表行", "list-row__main": "列表行主内容", "list-row__title": "列表行标题", "list-row__desc": "列表行描述", "list-row__extra": "列表行右侧附加",
    avatar: "头像", "avatar--lg": "大头像", "avatar--sm": "小头像",
    "modal-mask": "弹窗遮罩", modal: "弹窗面板", "modal__head": "弹窗头部", "modal__body": "弹窗内容", "modal__foot": "弹窗底部",
    "drawer-mask": "抽屉遮罩", drawer: "抽屉面板", "drawer__head": "抽屉头部", "drawer__body": "抽屉内容", "drawer__foot": "抽屉底部",
    alert: "提示条", "alert--success": "成功提示条", "alert--warning": "警告提示条", "alert--danger": "危险提示条", "alert--info": "信息提示条",
    toast: "轻提示", "toast--success": "成功轻提示", "toast--danger": "失败轻提示", popover: "气泡浮层",
    input: "输入框样式", textarea: "多行输入框样式", select: "下拉框样式", switch: "开关样式", checkbox: "复选框样式",
    tab: "单个标签页", tabs: "标签页容器", table: "表格", "scroll-area": "滚动区域", ellipsis: "单行省略", "ellipsis-2": "两行省略",
    "is-active": "激活状态", "is-open": "展开状态",
    "demo-shell__root": "外壳整体", "demo-shell__side": "外壳侧栏", "demo-shell__brand": "外壳品牌区", "demo-shell__logo": "外壳标志", "demo-shell__nav": "外壳导航", "demo-shell__item": "外壳菜单项", "demo-shell__label": "外壳文字", "demo-shell__main": "外壳主区", "demo-shell__top": "外壳顶栏", "demo-shell__topextra": "外壳顶栏右侧", "demo-shell__body": "外壳内容区",
    "demo-list": "列表组件整体", "demo-list__head": "列表头部", "demo-list__title": "列表标题", "demo-list__actions": "列表操作区", "demo-list__body": "列表内容区", "demo-list__empty": "列表空状态" };
  var 样式类组合 = [["", "不使用样式类"], ["btn btn--primary", "主按钮（蓝底白字）"], ["btn btn--secondary", "次按钮（白底描边）"], ["btn btn--ghost", "透明按钮"], ["btn btn--danger", "危险按钮（红底白字）"],
    ["btn btn--primary btn--sm", "主按钮 · 小号"], ["btn btn--secondary btn--sm", "次按钮 · 小号"], ["btn btn--ghost btn--sm", "透明按钮 · 小号"], ["btn btn--icon", "图标按钮"],
    ["tag tag--brand", "品牌蓝标签"], ["tag tag--success", "成功绿标签"], ["tag tag--warning", "警告黄标签"], ["tag tag--danger", "危险红标签"],
    ["card", "卡片容器"], ["list-row", "列表行"], ["avatar", "头像"], ["modal-mask", "弹窗遮罩"], ["modal", "弹窗面板"],
    ["alert alert--success", "成功提示条"], ["alert alert--warning", "警告提示条"], ["alert alert--danger", "危险提示条"], ["ellipsis", "单行省略"], ["ellipsis-2", "两行省略"],
    ["input", "输入框样式"], ["textarea", "多行输入框样式"], ["select", "下拉框样式"], ["switch", "开关样式"], ["checkbox", "复选框样式"], ["scroll-area", "滚动区域"]];
  function 类组合中文(cls) {
    var toks = String(cls || "").split(/\s+/).filter(Boolean);
    if (!toks.length) return "";
    var all = toks.every(function (t) { return 类中文表[t]; });
    return all ? toks.map(function (t) { return 类中文表[t]; }).join(" + ") : "项目样式组合";
  }
  function 扫描样式类() {
    var found = {};
    try {
      var doc = $("preview").contentDocument;
      if (doc && doc.styleSheets) Array.prototype.forEach.call(doc.styleSheets, function (sh) {
        var rules = null; try { rules = sh.cssRules; } catch (err) { rules = null; }
        if (!rules) return;
        Array.prototype.forEach.call(rules, function (r) {
          var sel = r && r.selectorText ? r.selectorText : "";
          (sel.match(/\.[A-Za-z_][A-Za-z0-9_-]*/g) || []).forEach(function (x) { found[x.slice(1)] = true; });
        });
      });
    } catch (err) { /* 预览还没就绪时用内置字典就够了 */ }
    return Object.keys(found);
  }
  function 样式类候选(node) {
    var seen = {}, out = [];
    function push(值, 中文) { if (seen[值]) return; seen[值] = true; out.push({ 值: 值, 中文: 中文 }); }
    样式类组合.forEach(function (c) { push(c[0], c[1]); });
    Object.keys(类中文表).forEach(function (t) { push(t, 类中文表[t]); });
    /* 当前页面里已经用过的类组合也放进去，免得现有值变成「未知写法」 */
    if (def) {
      function 收(n) { walk(n, function (x) { if (x && x.类) { var v = trim(x.类); if (v) push(v, 类组合中文(v)); } }); }
      收(def.根); Object.keys(def.状态 || {}).forEach(function (k) { 收(def.状态[k] && def.状态[k].浮层); });
    }
    扫描样式类().forEach(function (t) { push(t, 类中文表[t] || "项目样式类"); });
    if (node && node.类 && !seen[trim(node.类)]) push(trim(node.类), 类组合中文(node.类));
    return out;
  }
  var 公共属性中文 = { role: "无障碍角色", "aria-label": "读屏名称", "aria-hidden": "读屏是否跳过", tabindex: "Tab 键顺序", title: "鼠标停留提示", id: "元素编号", "data-go": "点击后去哪一页（动作名）", "data-params": "跳转附带参数", "data-open": "点击后打开浮层（id）", "data-close": "点击后关闭浮层（id）", "data-icon": "图标名称", "data-note": "笔记标识", "data-testid": "测试标识", "data-id": "数据编号", "data-index": "数据序号", "data-type": "数据类型", "data-value": "数据值", for: "关联的表单元素", target: "链接打开方式", rel: "链接关系", name: "表单字段名", value: "默认值", placeholder: "输入提示文字", disabled: "是否禁用", readonly: "是否只读", required: "是否必填", checked: "是否选中（勾选）", selected: "是否选中（下拉）", multiple: "是否多选", rows: "文本行数", cols: "文本列数", min: "最小值", max: "最大值", step: "步长", maxlength: "最大长度", href: "链接网址", src: "图片地址", alt: "图片说明", width: "宽度", height: "高度", loading: "图片加载方式", type: "类型", accept: "可接受的文件类型", autofocus: "自动聚焦", hidden: "是否隐藏", style: "内联样式" };
  var 布尔属性集 = { disabled: 1, readonly: 1, required: 1, checked: 1, selected: 1, multiple: 1, autofocus: 1, hidden: 1, open: 1 };
  function 规则候选(entry) {
    var rules = entry.属性规则 || {};
    return Object.keys(rules).map(function (k) { var rr = 规范规则(rules[k]); var cn = 参数中文(k, rr); return { 值: k, 中文: cn, 说明: rr.说明 && rr.说明 !== cn ? rr.说明 : "" }; });
  }
  function 元素额外候选(node) {
    var managed = 上下文键集合(node);
    return Object.keys(公共属性中文).filter(function (k) { return managed.indexOf(k) < 0; }).map(function (k) { return { 值: k, 中文: 公共属性中文[k] }; });
  }
  function 额外选项HTML(候选, key, blank, label) {
    var found = false, html = "";
    if (blank) html += '<option value="">请选择' + label + "…</option>";
    候选.forEach(function (c) {
      if (c.值 === key) found = true;
      html += '<option value="' + esc(c.值) + '"' + (c.值 === key ? " selected" : "") + (c.说明 ? ' title="' + esc(c.说明) + '"' : "") + ">" + esc(T.选项文字(c.中文, c.值)) + "</option>";
    });
    if (!found && key) html = '<option value="' + esc(key) + '" selected class="wb-raw-value">' + esc(key) + "（文件里现在写的）</option>" + html;
    return html;
  }
  function 额外值控件HTML(node, key, entry, disabled) {
    if (disabled) return '<input type="text" data-val-ctl="text" value="" placeholder="先选' + (entry ? "参数" : "属性") + '" disabled autocomplete="off">';
    var attrs = node.属性 || {}, val = Object.prototype.hasOwnProperty.call(attrs, key) && attrs[key] !== undefined ? String(attrs[key]) : "";
    if (entry && key) {
      var rawRule = entry.属性规则 && entry.属性规则[key];
      if (rawRule) {
        var rr = 规范规则(rawRule);
        if (rr.类型 === "enum") {
          var opts = 选项列表(rr), has = opts.some(function (o) { return o.值 === val; });
          var h = '<option value="">不设置（删掉这一项）</option>';
          if (val !== "" && !has) h += '<option value="' + esc(val) + '" selected>' + esc(val) + "（当前值，不在可选项里）</option>";
          h += opts.map(function (o) { return '<option value="' + esc(o.值) + '"' + (o.值 === val ? " selected" : "") + ">" + esc(T.选项文字(o.中文, o.值)) + "</option>"; }).join("");
          return '<select data-val-ctl="select" aria-label="参数值">' + h + "</select>";
        }
        if (rr.类型 === "boolean") return '<select data-val-ctl="select" aria-label="参数值"><option value="">不设置（删掉这一项）</option><option value="true"' + (val === "true" ? " selected" : "") + '>开启 · true</option><option value="false"' + (val === "false" ? " selected" : "") + '>关闭 · false</option></select>';
        if (rr.类型 === "number") return '<input type="number" data-val-ctl="text" value="' + esc(val) + '" placeholder="数字"' + (rr.最小 !== undefined ? ' min="' + esc(rr.最小) + '"' : "") + (rr.最大 !== undefined ? ' max="' + esc(rr.最大) + '"' : "") + (rr.步长 !== undefined ? ' step="' + esc(rr.步长) + '"' : "") + ' autocomplete="off">';
        return '<input type="text" data-val-ctl="text" value="' + esc(val) + '" placeholder="' + esc(rr.占位 || "参数值") + '" autocomplete="off">';
      }
    }
    if (布尔属性集[key]) return '<select data-val-ctl="select" aria-label="值"><option value="">不设置（删掉这一项）</option><option value="true"' + (val === "true" ? " selected" : "") + '>开启 · true</option><option value="false"' + (val === "false" ? " selected" : "") + '>关闭 · false</option></select>';
    return '<input type="text" data-val-ctl="text" value="' + esc(val) + '" placeholder="值" autocomplete="off">';
  }
  function 额外行HTML(node, key, entry, 候选, blank) {
    return '<div class="ext-row" data-key="' + esc(key) + '">' +
      '<select class="ext-key" aria-label="' + (entry ? "参数名" : "属性名") + '">' + 额外选项HTML(候选, key, blank, entry ? "参数" : "属性") + "</select>" +
      '<div class="ext-val-wrap">' + 额外值控件HTML(node, key, entry, !!blank) + "</div>" +
      '<button type="button" class="icon-btn ext-del" title="删掉这一项" aria-label="删掉这一项">' + 图标("trash", 14) + "</button></div>";
  }
  function 绑定额外行(row, node, entry) {
    var keySel = row.querySelector(".ext-key"), del = row.querySelector(".ext-del");
    function 当前键() { return row.getAttribute("data-key") || ""; }
    function 绑值控件() {
      var ctl = row.querySelector(".ext-val-wrap [data-val-ctl]"); if (!ctl) return;
      if (ctl.getAttribute("data-val-ctl") === "select") {
        ctl.addEventListener("change", function () { var k = 当前键(); if (!k) return; remember(true); 写属性(node, k, ctl.value); afterEdit({ noInspector: true }); });
      } else {
        ctl.addEventListener("input", function () { var k = 当前键(); if (!k) return; remember(); 写属性(node, k, ctl.value); afterEdit({ noInspector: true }); });
      }
    }
    keySel.addEventListener("change", function () {
      var nk = keySel.value; if (!nk) return;
      var oldKey = 当前键(); if (nk === oldKey) return;
      var attrsNow = node.属性 || {};
      var oldVal = oldKey && Object.prototype.hasOwnProperty.call(attrsNow, oldKey) ? String(attrsNow[oldKey]) : undefined;
      remember(true);
      if (oldKey && attrsNow[oldKey] !== undefined) { delete attrsNow[oldKey]; 清理空属性(node); }
      var initVal = oldVal;
      if (initVal === undefined && entry) {
        var rr = 规范规则(entry.属性规则 && entry.属性规则[nk]);
        if (rr.默认 !== undefined && rr.默认 !== "") initVal = String(rr.默认);
      }
      if (initVal !== undefined && initVal !== "") { 写属性(node, nk, initVal); afterEdit({ noInspector: true }); }
      row.setAttribute("data-key", nk);
      var wrap = row.querySelector(".ext-val-wrap"); wrap.innerHTML = 额外值控件HTML(node, nk, entry, false); 绑值控件();
      say("已选中「" + (entry ? "参数" : "属性") + " " + nk + "」" + (initVal !== undefined && initVal !== "" ? "，当前值 " + initVal : "，填个值就会写进页面") + "（保存后生效）");
    });
    绑值控件();
    del.addEventListener("click", function () {
      var k = 当前键();
      if (!k) {
        row.remove();
        var lst = $("extList");
        if (lst && !lst.querySelector(".ext-row")) { var e0 = el("div", "wb-empty", "还没有额外" + (entry ? "参数" : "属性") + "。"); e0.id = "extEmpty"; lst.appendChild(e0); }
        return;
      }
      remember(true); 写属性(node, k, ""); afterEdit({ inspector: true });
    });
  }
  var 样式属性中文 = { display: "显示方式", position: "定位方式", top: "上偏移", right: "右偏移", bottom: "下偏移", left: "左偏移",
    margin: "外边距（四周）", "margin-top": "上外边距", "margin-right": "右外边距", "margin-bottom": "下外边距", "margin-left": "左外边距",
    padding: "内边距（四周）", "padding-top": "上内边距", "padding-right": "右内边距", "padding-bottom": "下内边距", "padding-left": "左内边距",
    gap: "子元素间距", "row-gap": "行间距", "column-gap": "列间距",
    "font-size": "字号", "font-weight": "字重", "font-family": "字体", "font-style": "斜体", "line-height": "行高", "letter-spacing": "字间距",
    "text-align": "文字对齐", "text-decoration": "文字装饰", "text-transform": "英文大小写", "white-space": "换行方式", "text-overflow": "溢出省略",
    color: "文字颜色", background: "背景", "background-color": "背景色", "background-image": "背景图片", "background-size": "背景图大小", "background-position": "背景图位置", "background-repeat": "背景图平铺",
    width: "宽度", "min-width": "最小宽度", "max-width": "最大宽度", height: "高度", "min-height": "最小高度", "max-height": "最大高度", "aspect-ratio": "宽高比",
    border: "边框", "border-top": "上边框", "border-bottom": "下边框", "border-left": "左边框", "border-right": "右边框", "border-color": "边框颜色", "border-width": "边框粗细", "border-style": "边框线型", "border-radius": "圆角",
    "box-shadow": "阴影", opacity: "不透明度", overflow: "溢出处理", "overflow-x": "横向溢出", "overflow-y": "纵向溢出", cursor: "鼠标样式", visibility: "是否可见", "pointer-events": "是否响应鼠标",
    flex: "弹性伸缩", "flex-direction": "主轴方向", "flex-wrap": "是否换行", "flex-grow": "放大比例", "flex-shrink": "缩小比例", "flex-basis": "基础宽度", order: "排列顺序",
    "justify-content": "主轴对齐", "align-items": "交叉轴对齐", "align-self": "自身对齐", "align-content": "多行对齐",
    "grid-template-columns": "网格列定义", "grid-template-rows": "网格行定义", "grid-column": "网格列位置", "grid-row": "网格行位置", "grid-column-gap": "网格列间距", "grid-row-gap": "网格行间距", "grid-auto-flow": "网格排列方向",
    transform: "变换（旋转/缩放/位移）", "transform-origin": "变换原点", transition: "过渡动画", animation: "关键帧动画", "z-index": "层级（谁盖住谁）", "object-fit": "图片填充方式", "list-style": "列表符号", "text-shadow": "文字阴影", filter: "滤镜" };
  var 样式值选项表 = {
    display: [["block", "块级（独占一行）"], ["inline", "行内（跟文字排一起）"], ["inline-block", "行内块"], ["flex", "弹性横排"], ["inline-flex", "行内弹性"], ["grid", "网格"], ["none", "隐藏不显示"]],
    position: [["static", "普通位置"], ["relative", "相对定位"], ["absolute", "绝对定位"], ["fixed", "固定在窗口"], ["sticky", "滚动吸顶"]],
    "text-align": [["left", "靠左"], ["center", "居中"], ["right", "靠右"], ["justify", "两端对齐"]],
    "font-weight": [["400", "常规 400"], ["500", "中等 500"], ["600", "加粗 600"], ["700", "特粗 700"]],
    "font-style": [["normal", "正常"], ["italic", "斜体"]],
    "text-decoration": [["none", "无装饰"], ["underline", "下划线"], ["line-through", "删除线"]],
    "white-space": [["normal", "正常换行"], ["nowrap", "不换行"]],
    "text-overflow": [["ellipsis", "省略号"], ["clip", "直接裁掉"]],
    overflow: [["visible", "超出也显示"], ["hidden", "超出隐藏"], ["auto", "需要时出滚动条"], ["scroll", "一直显示滚动条"]],
    "overflow-x": [["visible", "超出也显示"], ["hidden", "超出隐藏"], ["auto", "需要时出滚动条"], ["scroll", "一直显示滚动条"]],
    "overflow-y": [["visible", "超出也显示"], ["hidden", "超出隐藏"], ["auto", "需要时出滚动条"], ["scroll", "一直显示滚动条"]],
    cursor: [["default", "默认箭头"], ["pointer", "手型（可点击）"], ["text", "文本选择"], ["not-allowed", "禁止符号"], ["grab", "可抓取"]],
    visibility: [["visible", "可见"], ["hidden", "隐藏（仍占位置）"]],
    "pointer-events": [["auto", "正常响应鼠标"], ["none", "不接收鼠标（点不到）"]],
    "flex-direction": [["row", "横向排列"], ["column", "纵向排列"], ["row-reverse", "横向反向"], ["column-reverse", "纵向反向"]],
    "flex-wrap": [["nowrap", "不换行"], ["wrap", "自动换行"], ["wrap-reverse", "反向换行"]],
    "justify-content": [["flex-start", "起始对齐"], ["center", "居中"], ["flex-end", "末尾对齐"], ["space-between", "两端分布"], ["space-around", "环绕分布"]],
    "align-items": [["stretch", "拉伸填满"], ["flex-start", "起始对齐"], ["center", "居中"], ["flex-end", "末尾对齐"], ["baseline", "基线对齐"]],
    "align-self": [["auto", "跟随父容器"], ["stretch", "拉伸填满"], ["flex-start", "起始对齐"], ["center", "居中"], ["flex-end", "末尾对齐"]],
    "text-transform": [["none", "不转换"], ["uppercase", "全部大写"], ["lowercase", "全部小写"], ["capitalize", "首字母大写"]],
    "background-size": [["cover", "铺满裁切"], ["contain", "完整显示"], ["auto", "原始尺寸"], ["100% 100%", "拉伸铺满"]],
    "background-repeat": [["no-repeat", "不平铺"], ["repeat", "平铺"], ["repeat-x", "横向平铺"], ["repeat-y", "纵向平铺"]],
    "object-fit": [["cover", "铺满裁切"], ["contain", "完整显示"], ["fill", "拉伸填满"], ["none", "原始尺寸"]],
    "border-style": [["solid", "实线"], ["dashed", "虚线"], ["dotted", "点线"], ["none", "无边框"]],
    "grid-auto-flow": [["row", "按行排列"], ["column", "按列排列"]],
    transition: [["all .2s ease", "平滑过渡（常用）"]]
  };
  var 样式占位提示 = { "font-size": "例如 14px、1.2rem", color: "例如 #2563eb、red", "background-color": "例如 #f7f9fc", background: "例如 #fff、linear-gradient(…)",
    margin: "例如 8px、8px 0、0 auto", "margin-top": "例如 16px、0", "margin-bottom": "例如 24px、12px", "margin-left": "例如 auto", "margin-right": "例如 8px",
    padding: "例如 16px、8px 16px", "padding-top": "例如 12px", "padding-bottom": "例如 12px", "padding-left": "例如 16px", "padding-right": "例如 16px",
    gap: "例如 8px、12px 16px", "row-gap": "例如 8px", "column-gap": "例如 12px", width: "例如 100%、320px、50%", height: "例如 40px、auto",
    "min-width": "例如 120px", "max-width": "例如 600px、100%", "min-height": "例如 200px", "max-height": "例如 80vh", "line-height": "例如 1.6、24px",
    "letter-spacing": "例如 1px", "border-radius": "例如 8px、999px", border: "例如 1px solid #e4e8ee", "border-top": "例如 1px solid #e4e8ee", "border-color": "例如 #e4e8ee",
    "border-width": "例如 1px", "box-shadow": "例如 0 2px 8px rgba(0,0,0,.1)", "text-shadow": "例如 0 1px 2px rgba(0,0,0,.2)", opacity: "0 到 1，例如 0.8",
    "z-index": "整数，例如 10", transform: "例如 translateX(8px) rotate(3deg)", "grid-template-columns": "例如 repeat(3, 1fr)", "grid-template-rows": "例如 auto 1fr",
    "grid-column": "例如 1 / 3", "grid-row": "例如 1 / 2", "font-family": "例如 \"Microsoft YaHei\", sans-serif", filter: "例如 blur(2px) brightness(1.1)", "aspect-ratio": "例如 16 / 9", "flex-basis": "例如 200px", flex: "例如 1" };
  function 样式声明(node) {
    var out = [];
    String(node && node.样式 || "").split(";").forEach(function (part) {
      var i = part.indexOf(":"); if (i < 0) return;
      var k = part.slice(0, i).trim(), v = part.slice(i + 1).trim();
      if (k) out.push({ key: k, value: v });
    });
    return out;
  }
  function 样式属性候选(node) {
    var out = Object.keys(样式属性中文).map(function (k) { return { 值: k, 中文: 样式属性中文[k] }; });
    样式声明(node).forEach(function (d) { if (!样式属性中文[d.key]) out.push({ 值: d.key, 中文: "自定义样式" }); });
    return out;
  }
  function 样式值控件HTML(key, value, disabled) {
    if (disabled || !key) return '<input type="text" data-style-val="text" value="" placeholder="先选样式名" disabled autocomplete="off">';
    var opts = 样式值选项表[key];
    if (opts) {
      var has = opts.some(function (o) { return o[0] === value; });
      var h = "";
      if (!value) h += '<option value="" selected>请选择…</option>';
      if (value && !has) h += '<option value="' + esc(value) + '" selected>' + esc(value) + "（当前值）</option>";
      h += opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === value ? " selected" : "") + ">" + esc(T.选项文字(o[1], o[0])) + "</option>"; }).join("");
      return '<select data-style-val="select" aria-label="样式值">' + h + "</select>";
    }
    return '<input type="text" data-style-val="text" value="' + esc(value || "") + '" placeholder="' + esc(样式占位提示[key] || "输入 CSS 值，例如 8px") + '" autocomplete="off">';
  }
  function 样式行HTML(key, value, 候选, blank) {
    return '<div class="ext-row style-row" data-key="' + esc(key) + '">' +
      '<select class="ext-key" aria-label="样式名">' + 额外选项HTML(候选, key, blank, "样式") + "</select>" +
      '<div class="ext-val-wrap">' + 样式值控件HTML(key, value, !!blank) + "</div>" +
      '<button type="button" class="icon-btn ext-del" title="删掉这一条样式" aria-label="删掉这一条样式">' + 图标("trash", 14) + "</button></div>";
  }
  function 绑定样式行(row, node) {
    var keySel = row.querySelector(".ext-key"), del = row.querySelector(".ext-del");
    function 当前键() { return row.getAttribute("data-key") || ""; }
    function 绑值() {
      var ctl = row.querySelector("[data-style-val]"); if (!ctl) return;
      var 是下拉 = ctl.getAttribute("data-style-val") === "select";
      ctl.addEventListener("change", function () {
        var k = 当前键(); if (!k) return;
        remember(true); 设样式(node, k, ctl.value); afterEdit({ noInspector: true });
      });
      if (!是下拉) ctl.addEventListener("input", function () {
        var k = 当前键(); if (!k) return;
        remember(); 设样式(node, k, ctl.value); afterEdit({ noInspector: true });
      });
    }
    keySel.addEventListener("change", function () {
      var nk = keySel.value; if (!nk) return;
      var oldKey = 当前键(); if (nk === oldKey) return;
      var oldCtl = row.querySelector("[data-style-val]");
      var oldVal = oldKey && oldCtl ? oldCtl.value : undefined;
      var isNew = !oldKey;
      /* 选到别的行里已经有的样式名：把旧行合并过来，避免同一份样式出现两行 */
      var other = null;
      Array.prototype.forEach.call($("styleList").querySelectorAll(".style-row"), function (r) { if (r !== row && r.getAttribute("data-key") === nk) other = r; });
      var otherVal;
      if (other) { var oc = other.querySelector("[data-style-val]"); otherVal = oc ? oc.value : ""; }
      remember(true);
      if (other) other.remove();
      if (oldKey) 设样式(node, oldKey, "");
      var ctlVal;
      if (other) ctlVal = otherVal || "";
      else ctlVal = isNew || oldVal === undefined ? "" : oldVal;
      var opts = 样式值选项表[nk];
      if (opts && opts.length && (ctlVal === "" || !opts.some(function (o) { return o[0] === ctlVal; }))) ctlVal = opts[0][0];
      row.setAttribute("data-key", nk);
      var wrap = row.querySelector(".ext-val-wrap");
      wrap.innerHTML = 样式值控件HTML(nk, ctlVal, false); 绑值();
      设样式(node, nk, ctlVal);
      afterEdit({ noInspector: true });
      say("已选样式「" + (样式属性中文[nk] || nk) + "（" + nk + "）」" + (ctlVal !== "" ? "，当前值 " + ctlVal : "，填个值就会生效") + "（保存后生效）");
    });
    绑值();
    del.addEventListener("click", function () {
      var k = 当前键();
      if (!k) {
        row.remove();
        var lst = $("styleList");
        if (lst && !lst.querySelector(".style-row")) { var e0 = el("div", "wb-empty", "还没有单独设置样式，点上面「外观」点选，或点下面添加一条。"); e0.id = "styleEmpty"; lst.appendChild(e0); }
        return;
      }
      remember(true); 设样式(node, k, ""); afterEdit({ inspector: true });
    });
  }
  function renderAdvancedTab(host, node) {
    var entry = 组件信息(node);
    var managed = entry ? Object.keys(entry.属性规则 || {}) : 上下文键集合(node);
    var attrs = node.属性 || {};
    var extras = Object.keys(attrs).filter(function (k) { return managed.indexOf(k) < 0; });
    var 候选 = entry ? 规则候选(entry) : 元素额外候选(node);
    extras.forEach(function (k) { if (!候选.some(function (c) { return c.值 === k; })) 候选.push({ 值: k, 中文: 公共属性中文[k] || (entry ? "自定义参数" : "自定义属性") }); });
    var decls = 样式声明(node), 样式候选 = 样式属性候选(node);

    var html = '<div class="callout" style="margin-bottom:10px;align-items:flex-start">' + 图标("info", 14) +
      "<span><b>样式</b>决定「长什么样」（颜色、字号、间距、圆角……）；<b>属性</b>是标签自带的设置（元素编号、输入提示、跳转、测试标识……），不改变外观。下面两处都是「下拉选名字 + 填值」。</span></div>";

    html += '<section class="wb-card"><h3 class="wb-card__title">样式类名（套用现成样式组合）</h3>' +
      '<label class="wb-field"><span class="wb-field__label">样式类 <span class="raw">类</span></span><select id="pClass"></select>' +
      '<small class="wb-help">下拉里写着「中文说明 · 原始类名」，常用的按钮、标签、卡片已经做成组合，直接选就行；上面的「外观」点选更直观，这一项一般不用动。</small></label></section>';

    html += '<section class="wb-card"><div class="wb-subhead" style="margin-top:0"><b>自定义样式</b><span class="badge badge--brand">决定长什么样</span></div>' +
      '<p class="wb-help" style="margin-top:0;margin-bottom:8px">样式就是 CSS，决定颜色、大小、间距这些外观。这里和「外观」页签改的是同一份内容：常用项到「外观」里点选更快；这里逐条列出当前样式，每一行都是「下拉选样式名（中文说明 · 原始写法）+ 填值」，也可以再加一条。</p>' +
      '<div id="styleList">' + (decls.length ? decls.map(function (d) { return 样式行HTML(d.key, d.value, 样式候选, false); }).join("") : '<div class="wb-empty" id="styleEmpty">还没有单独设置样式；点上面「外观」点选，或点下面添加一条。</div>') + "</div>" +
      '<button id="btnAddStyle" class="wb-btn wb-btn--sm" type="button" style="margin-top:6px">＋ 添加一条样式</button></section>';

    html += '<section class="wb-card"><div class="wb-subhead" style="margin-top:0"><b>' + (entry ? "额外参数" : "额外属性") + '</b><span class="badge badge--brand">' + (entry ? "写给组件本身看的设置" : "标签自带的设置，不是样式") + "</span></div>" +
      '<p class="wb-help" style="margin-top:0;margin-bottom:8px">' + (entry ? "参数是写给组件本身看的设置（不是外观），例如标题文字、显示状态；常用的已经在「参数」页签里，这里可以再补别的或组件原本就写着的参数。" : "属性是写在标签上的设置（不是外观），例如元素编号 id、输入提示 placeholder、测试标识 data-testid；先下拉选名字（中文说明 · 原始名），再填值；开关类属性会变成下拉。") + "</p>" +
      '<div id="extList">' + (extras.length ? extras.map(function (k) { return 额外行HTML(node, k, entry, 候选, false); }).join("") : '<div class="wb-empty" id="extEmpty">还没有额外' + (entry ? "参数" : "属性") + "。</div>") + "</div>" +
      '<button id="btnAddExt" class="wb-btn wb-btn--sm" type="button" style="margin-top:6px">＋ 添加一项' + (entry ? "参数" : "属性") + "</button></section>";

    html += '<section class="wb-card"><h3 class="wb-card__title">笔记标记</h3>' +
      '<div class="wb-field"><span class="wb-field__label">这块内容的笔记标识 <span class="raw">备注</span></span>' +
      '<div class="attr-row"><input id="pNote" value="' + esc(node.备注 || "") + '" placeholder="留空就自动生成" autocomplete="off"><button id="btnAutoNote" class="wb-btn" type="button" title="生成一个页面内不重复的标识">自动生成</button></div>' +
      '<small class="wb-help">写画布笔记时用这个标识找到这一块；同一页面里不能重复，留空时渲染器会自动生成。</small></div></section>';
    host.innerHTML = html;

    var cls = $("pClass");
    T.填下拉(cls, 样式类候选(node).map(function (c) { return T.下拉选项(c.值, c.中文, c.值); }), node.类 || "", "（文件里现在的写法）");
    cls.addEventListener("change", function () {
      remember(true);
      if (cls.value === "") delete node.类; else node.类 = cls.value;
      afterEdit({ inspector: true });
      say(cls.value ? "样式类已改成 " + cls.value + "（保存后生效）" : "已去掉样式类（保存后生效）");
    });

    var styleList = $("styleList");
    Array.prototype.forEach.call(styleList.querySelectorAll(".style-row"), function (row) { 绑定样式行(row, node); });
    $("btnAddStyle").addEventListener("click", function () {
      var empty = $("styleEmpty"); if (empty) empty.remove();
      styleList.insertAdjacentHTML("beforeend", 样式行HTML("", "", 样式候选, true));
      var rows = styleList.querySelectorAll(".style-row"), row = rows[rows.length - 1];
      绑定样式行(row, node);
      var sel = row.querySelector(".ext-key"); if (sel) sel.focus();
    });

    var note = $("pNote");
    note.addEventListener("focus", function () { note._hist = false; });
    note.addEventListener("input", function () {
      if (!note._hist) { remember(true); note._hist = true; }
      var v = trim(note.value); if (v) node.备注 = v; else delete node.备注;
      afterEdit({ noInspector: true });
    });
    $("btnAutoNote").addEventListener("click", function () {
      remember(true); var id = 生成笔记标识(); node.备注 = id; note.value = id;
      afterEdit({ noInspector: true }); say("已生成笔记标识：" + id + "（保存后生效）");
    });

    var list = $("extList");
    Array.prototype.forEach.call(list.querySelectorAll(".ext-row"), function (row) { 绑定额外行(row, node, entry); });
    $("btnAddExt").addEventListener("click", function () {
      var empty = $("extEmpty"); if (empty) empty.remove();
      list.insertAdjacentHTML("beforeend", 额外行HTML(node, "", entry, 候选, true));
      var rows = list.querySelectorAll(".ext-row"), row = rows[rows.length - 1];
      绑定额外行(row, node, entry);
      var sel = row.querySelector(".ext-key"); if (sel) sel.focus();
    });
  }

  /* ---------- 页面检查 ---------- */
  function renderLint() {
    var host = $("lint"); host.innerHTML = "";
    if (!def) return;
    var res = window.页面校验 ? window.页面校验.校验页面(def, { 组件登记: window.组件登记 }) : { 错误: [], 警告: [] };
    if (!res.错误.length && !res.警告.length) { var ok = el("div", "ok"); ok.innerHTML = 图标("check", 13) + "<span>页面没有问题，可以放心保存</span>"; host.appendChild(ok); return; }
    res.错误.slice(0, 8).forEach(function (t) { host.appendChild(el("div", "err", "• " + t)); });
    if (res.错误.length > 8) host.appendChild(el("div", "err", "还有 " + (res.错误.length - 8) + " 处错误，保存前会逐条提示"));
    res.警告.slice(0, 4).forEach(function (t) { host.appendChild(el("div", "warn", "• " + t)); });
  }

  /* ---------- 保存 / 保存并上画布 ---------- */
  function 取页面令牌() { return (window.画布本地服务 && window.画布本地服务.令牌) || ""; }
  async function 保存当前页(quiet) {
    if (!def) return false;
    var res = window.页面校验 ? window.页面校验.校验页面(def, { 组件登记: window.组件登记 }) : { 错误: [] };
    if (res.错误.length) { say("保存前还有 " + res.错误.length + " 处要改：" + res.错误[0], true); T.提示("保存前还有 " + res.错误.length + " 处要改，看右下角「页面检查」", "warn"); renderLint(); return false; }
    var token = 取页面令牌();
    if (!token) { say("没有本地服务：请双击项目启动器后再打开本页；在启动器打开的窗口里才能保存", true); T.提示("没有本地服务，不能直接保存", "err"); return false; }
    try {
      var raw = await rawReady; if (!raw) raw = await fetch("../" + encodeURI(currentFile), { cache: "no-store" }).then(function (r) { return r.ok ? r.text() : ""; });
      if (!raw) throw new Error("读不到原来的页面文件：" + currentFile);
      var wr = window.页面写回.写回(raw, sourceDef, def);
      if (!wr.ok) throw new Error(wr.错误);
      var resp = await fetch("/api/canvas/save-page", { method: "POST", headers: { "Content-Type": "application/json", "x-canvas-token": token }, body: JSON.stringify({ 文件: currentFile, 内容: wr.文本 }) });
      var j = await resp.json();
      if (!j.ok) throw new Error(j.错误 || "服务返回失败");
      rawText = wr.文本; rawReady = Promise.resolve(wr.文本); sourceDef = clone(def); window.页面写回.标记来源(sourceDef, "$"); savedJSON = JSON.stringify(def);
      undoStack = []; redoStack = []; updateDirty();
      $("previewBadge").textContent = "已保存到文件"; $("previewBadge").className = "preview-badge";
      if (!quiet) { say("已保存到 " + currentFile + (wr.修改 ? "（改了 " + wr.修改 + " 处）" : "（没有内容变化）")); T.提示("页面已保存", "ok"); }
      return true;
    } catch (err) { say("保存失败：" + err.message, true); T.提示("保存失败：" + err.message, "err"); return false; }
  }
  async function 读取清单() {
    var r = await fetch("/页面清单.js", { cache: "no-store" });
    if (!r.ok) throw new Error("读不到页面清单.js");
    var text = await r.text();
    var m = new Function("window", text + "\n;return window.画布清单;")({});
    if (!m || !Array.isArray(m.流程框)) throw new Error("页面清单.js 的格式不对（缺 流程框）");
    return { 原文: text, 清单: m };
  }
  function 标记清单(m) {
    if (!window.清单写回) return;
    m.流程框.forEach(function (f, fi) { window.清单写回.标记来源(f, "f" + fi); (f.页面 || []).forEach(function (p, pi) { window.清单写回.标记来源(p, "f" + fi + ":p" + pi); }); });
  }
  async function 登记到画布(file, pageName, choice, newFlowName) {
    var token = 取页面令牌(); if (!token) throw new Error("没有本地服务");
    var got = await 读取清单();
    var orig = got.清单; 标记清单(orig);
    var neu = clone(orig); 标记清单(neu);
    var cleanName = String(pageName || baseName(file)).replace(/[<>]/g, "") || baseName(file);
    var entry = { 文件: file, 名称: cleanName };
    if (choice === "__new__") {
      var fname = trim(newFlowName) || (cleanName + "流程"); fname = fname.replace(/[<>]/g, "");
      neu.流程框.push({ 名称: fname, 页面: [entry] });
    } else {
      var fi = Number(choice);
      if (!neu.流程框[fi]) throw new Error("找不到选中的流程");
      if (!Array.isArray(neu.流程框[fi].页面)) neu.流程框[fi].页面 = [];
      neu.流程框[fi].页面.push(entry);
    }
    var wr = window.清单写回.写回(got.原文, orig, neu);
    if (!wr.ok) throw new Error(wr.错误);
    var resp = await fetch("/api/canvas/save", { method: "POST", headers: { "Content-Type": "application/json", "x-canvas-token": token }, body: JSON.stringify({ 清单: wr.文本 }) });
    return resp.json();
  }
  async function 保存并上画布() {
    var ok = await 保存当前页(false); if (!ok) return;
    try {
      var got = await 读取清单();
      var exists = (got.清单.流程框 || []).some(function (f) { return (f.页面 || []).some(function (p) { return String(p.文件 || "").split("?")[0] === currentFile; }); });
      if (exists) { say("页面已保存；画布上已经有这一页，正在打开画布…"); T.提示("已保存，正在打开画布", "ok"); window.open("../index.html", "_blank"); return; }
      var flows = got.清单.流程框 || [];
      var opts = flows.map(function (f, i) { return T.下拉选项(String(i), f.名称 || "未命名流程", "第 " + (i + 1) + " 条流程", "已有 " + (f.页面 || []).length + " 页"); });
      opts.push(T.下拉选项("__new__", "＋ 新建一条流程", "新流程", "流程名默认用「页面名 + 流程」"));
      var choice = await T.对话框({
        标题: "页面已保存，放到哪条流程里？",
        说明: "选一条流程，这个页面会加到它的最后一步；同名页面不会重复登记。也可以取消，稍后在「拼清单」里再加。",
        选择: { 标签: "放到哪条流程", 选项: opts, 值: opts[0].值 },
        确定文字: "放到画布上"
      });
      if (choice === null) { say("页面已保存；还没有登记到画布，之后可以在「拼清单」里加进去"); return; }
      var j = await 登记到画布(currentFile, def.名称 || baseName(currentFile), choice, (def.名称 || baseName(currentFile)) + "流程");
      if (!j || !j.ok) throw new Error((j && j.错误) || "登记失败");
      say("已保存并登记到画布，正在打开画布…"); T.提示("已保存并上画布", "ok");
      window.open("../index.html", "_blank");
    } catch (err) { say("页面已保存，但登记到画布失败：" + err.message, true); T.提示("页面已保存，但登记到画布失败：" + err.message, "err"); }
  }

  /* ---------- 新建页面 ---------- */
  function newError(msg) { var e = $("newError"); e.textContent = msg || ""; e.hidden = !msg; }
  function toggleNewFrameName() { $("newFrameNameWrap").hidden = $("newFrame").value !== "__new__"; }
  function 关闭新建() { $("newMask").hidden = true; 新建状态 = null; newError(""); }
  function 打开新建() {
    $("newMask").hidden = false; newError(""); $("newName").value = "";
    T.填下拉($("newSize"), 尺寸选项().filter(function (o) { return o.值 !== "__custom__"; }), "1440x900");
    var fs = $("newFrame"); fs.innerHTML = ""; fs.disabled = true; $("newFrameName").value = ""; $("newFrameNameWrap").hidden = true;
    $("btnCreate").disabled = true;
    var opt = document.createElement("option"); opt.value = ""; opt.textContent = "正在读取流程…"; fs.appendChild(opt);
    setTimeout(function () { $("newName").focus(); }, 30);
    if (!取页面令牌()) { newError("没有本地服务：请双击项目启动器打开本页后再新建页面。"); return; }
    读取清单().then(function (got) {
      var flows = got.清单.流程框 || []; 新建状态 = got;
      fs.innerHTML = "";
      flows.forEach(function (f, fi) { var o = document.createElement("option"); o.value = String(fi); o.textContent = T.选项文字(f.名称 || "未命名流程", "第 " + (fi + 1) + " 条流程", "已有 " + (f.页面 || []).length + " 页"); fs.appendChild(o); });
      var on = document.createElement("option"); on.value = "__new__"; on.textContent = T.选项文字("＋ 新建一条流程", "新流程", "流程名默认用页面名 + 流程"); fs.appendChild(on);
      var none = document.createElement("option"); none.value = "__none__"; none.textContent = T.选项文字("暂不登记到画布", "只创建页面", "稍后在拼清单里加"); fs.appendChild(none);
      if (!flows.length) fs.value = "__new__";
      fs.disabled = false; $("btnCreate").disabled = false; toggleNewFrameName();
    }).catch(function (err) { newError("读取流程失败：" + err.message); });
  }
  async function 创建页面() {
    var name = trim($("newName").value);
    if (!name) { newError("先给页面起个名字"); $("newName").focus(); return; }
    if (/[\\/:*?"<>|<>]/.test(name)) { newError("页面名称不能包含 \\ / : * ? \" < > | 这些符号"); return; }
    var token = 取页面令牌(); if (!token) { newError("没有本地服务，不能创建页面"); return; }
    var file = "原型/" + name + ".page.js";
    if (window.页面索引 && window.页面索引.页面 && window.页面索引.页面[file]) { newError("已经有同名页面了：「" + name + "」。换一个名字吧。"); return; }
    var size = $("newSize").value || "1440x900";
    var 新定义 = { 名称: name, 尺寸: size, 根: { 标签: "div", 样式: "padding:32px", 子级: [{ 标签: "h1", 文本: name, 样式: "margin:0 0 12px;font-size:28px" }, { 标签: "p", 文本: "这是新建的页面，从左边「添加内容」开始搭吧。", 样式: "margin:0;color:#667085" }] } };
    var content = "/* 声明式页面（由拼页面创建） */\nwindow.画布页面 = " + JSON.stringify(新定义, null, 2) + ";\n";
    var btn = $("btnCreate"); btn.disabled = true; btn.textContent = "正在创建…"; newError("");
    try {
      var r = await fetch("/api/canvas/save-page", { method: "POST", headers: { "Content-Type": "application/json", "x-canvas-token": token }, body: JSON.stringify({ 文件: file, 内容: content, 新建: true }) });
      var j = await r.json();
      if (!j.ok) throw new Error(j.错误 || "创建失败");
      var choice = $("newFrame").value, fname = $("newFrameName").value, regErr = "";
      if (choice !== "__none__" && choice !== "") {
        try { var reg = await 登记到画布(file, name, choice, fname || (name + "流程")); if (!reg || !reg.ok) regErr = (reg && reg.错误) || "登记失败"; }
        catch (err) { regErr = err.message; }
      }
      var m = /^(\d+)x(\d+)$/i.exec(size) || [0, 1440, 900];
      if (!window.页面索引) window.页面索引 = {}; if (!window.页面索引.页面) window.页面索引.页面 = {};
      window.页面索引.页面[file] = { 名称: name, 宽: Number(m[1]), 高: Number(m[2]) };
      关闭新建(); populatePageSelect(file); loadPage(file);
      if (regErr) { say("页面已创建，但登记到画布失败：" + regErr, true); T.提示("页面已创建，但登记到画布失败：" + regErr, "err"); }
      else { say("已创建页面「" + name + "」" + (choice === "__none__" ? "（暂未登记到画布）" : "，并登记到画布流程") + "：现在可以开始搭了"); T.提示("已创建页面「" + name + "」", "ok"); }
    } catch (err) { newError("创建失败：" + err.message); }
    finally { btn.disabled = false; btn.textContent = "创建并开始搭建"; }
  }

  /* ---------- 绑定与初始化 ---------- */
  $("btnHelp").innerHTML = 图标("help", 17); $("btnUndo").innerHTML = 图标("undo", 17); $("btnRedo").innerHTML = 图标("redo", 17);
  $("searchIcon").innerHTML = 图标("search", 14); $("pageTipIcon").innerHTML = 图标("info", 15);
  $("btnMoveUp").innerHTML = 图标("up", 14) + "上移"; $("btnMoveDown").innerHTML = 图标("down", 14) + "下移";
  $("btnDup").innerHTML = 图标("copy", 14) + "复制"; $("btnDelete").innerHTML = 图标("trash", 14) + "删除";
  $("btnNewPage").innerHTML = 图标("plus", 14) + "新建页面";
  Array.prototype.forEach.call(document.querySelectorAll("[data-zoom]"), function (b) {
    var z = b.getAttribute("data-zoom"); b.innerHTML = 图标(z === "in" ? "zoomIn" : z === "out" ? "zoomOut" : "fit", 15);
    b.addEventListener("click", function () { setZoom(z); });
  });
  $("btnUndo").addEventListener("click", function () { 恢复历史(undoStack, redoStack); });
  $("btnRedo").addEventListener("click", function () { 恢复历史(redoStack, undoStack); });
  $("btnRefresh").addEventListener("click", function () { previewLoaded = false; previewNow(true); });
  $("btnOpenPage").addEventListener("click", function () {
    if (!currentFile) return;
    window.open("../资源/声明页.html?页=" + encodeURIComponent("../" + currentFile) + (activeScene ? "&scene=" + encodeURIComponent(activeScene) : ""), "_blank");
  });
  $("btnMoveUp").addEventListener("click", function () { 上移下移(-1); });
  $("btnMoveDown").addEventListener("click", function () { 上移下移(1); });
  $("btnDup").addEventListener("click", 复制选中);
  $("btnDelete").addEventListener("click", 删除选中);
  $("btnSave").addEventListener("click", function () { 保存当前页(false); });
  $("btnSaveCanvas").addEventListener("click", 保存并上画布);
  $("btnNewPage").addEventListener("click", 打开新建);
  $("btnCancelNew").addEventListener("click", 关闭新建);
  $("btnCreate").addEventListener("click", 创建页面);
  $("newFrame").addEventListener("change", toggleNewFrameName);
  $("newMask").addEventListener("mousedown", function (e) { if (e.target === $("newMask")) 关闭新建(); });
  $("newName").addEventListener("keydown", function (e) { if (e.key === "Enter") 创建页面(); });
  $("pageName").addEventListener("keydown", function (e) { if (e.key === "Enter") this.blur(); });
  window.addEventListener("resize", function () { if (自动缩放) fitCanvas(); });

  document.addEventListener("keydown", function (e) {
    if (!$("newMask").hidden) { if (e.key === "Escape") { e.preventDefault(); 关闭新建(); } return; }
    var ae = document.activeElement, tag = (ae && ae.tagName) || "";
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (ae && ae.isContentEditable)) return;
    var k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && k === "z") { e.preventDefault(); if (e.shiftKey) 恢复历史(redoStack, undoStack); else 恢复历史(undoStack, redoStack); }
    else if ((e.ctrlKey || e.metaKey) && k === "y") { e.preventDefault(); 恢复历史(redoStack, undoStack); }
    else if ((e.ctrlKey || e.metaKey) && k === "s") { e.preventDefault(); 保存当前页(false); }
    else if ((e.key === "Delete" || e.key === "Backspace") && selected) { e.preventDefault(); 删除选中(); }
    else if (e.key === "Escape") { if (selected) { e.preventDefault(); clearSelection(); } }
  });
  window.addEventListener("beforeunload", function (e) { if (isDirty()) { e.preventDefault(); e.returnValue = ""; } });

  var 自动缩放 = true;
  bindPagePanel();
  buildLibrary();
  var qp = "";
  try { qp = new URLSearchParams(location.search).get("页") || ""; } catch (err) { qp = ""; }
  var wanted = qp.replace(/^\.\.\//, "");
  (async function 启动() {
    var all = 索引页面();
    if (取页面令牌()) {
      var ok = await Promise.all(all.map(function (p) { return fetch("../" + encodeURI(p.文件), { cache: "no-store", method: "HEAD" }).then(function (r) { return r.ok; }).catch(function () { return true; }); }));
      all = all.filter(function (p, i) { return ok[i]; });
    }
    var 可选页面 = populatePageSelect(wanted, all);
    if (可选页面.length) loadPage($("pageSelect").value);
    else {
      say("项目里还没有可编辑的页面：点「＋ 新建页面」创建第一个", true);
      $("pagePanel").hidden = true; $("nodePanel").hidden = true; updateDirty(); $("selHint").textContent = "还没有页面。"; $("previewLoading").hidden = true;
      $("addHint").innerHTML = 图标("info", 13) + "<span>先新建一个页面，再从这里添加内容。</span>";
    }
  })();
})();

