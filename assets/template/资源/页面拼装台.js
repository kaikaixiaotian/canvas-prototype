/* 拼页面（零代码所见即所得搭建器）
   布局：左侧「页面结构」→ 中间真实页面画面（点哪块选哪块）→ 右侧中文属性面板。
   设计原则：不懂代码也能用 —— 点选为主、下拉写「中文 · 原始名」、组件参数和元素属性全部交互化
   （选项按钮 / 开关 / 滑块 / 颜色板 / 图标选择 / 图片选择 / JSON 校验），不要求用户背字段。
   2.3 起页面是 HTML（原型/<名>.html）：
   - 打开：资源/页面补丁.js 的 建模 把文件读成节点树（和原来声明页同一形状，属性面板照旧）；
   - 预览：改完的页面文本交给本地服务暂存，iframe 按页面自己的地址取（../原型/x.html?__预览=<编号>），
     相对路径、?scene= 都和真页面一样；文本里每个元素带 data-画布节点，点选协议见 资源/预览桥.js；
   - 保存：差异 算出改了哪儿，本地服务按改动列表打补丁（资源/页面补丁.js 的 应用）——注释、缩进、
     引号写法、没动过的字节原样保留；服务端同时把每条用户改动记进 页面改动.js，verify 据此核对有没有被覆盖。
   2.3 拼装功能补齐：左边「添加内容」（常用内容 + 项目组件）点一下加、拖进画面按落点放（容器里 / 它后面），
     页面结构里拖动排序，上移 / 下移 / 复制 / 删除，新增 / 删除状态浮层。结构改动也走同一份补丁：
     老块原文本整段搬、新块按文件的缩进写，加进来的块记「新增」、删掉的块记「删除」。
   2.3 组件里的内容也能改：x-table / x-steps 这类组件的内容在数据块里（<script type="application/json">），以前只能选到组件本身。
     现在数据块进 def.数据块，「内容」tab 里按表格 / 列表 / 字段画编辑器；组件里由参数、数据生成的文字标着 data-x-路径
     （资源/套件/套件.js），点画面里的哪一格就对到哪一格（资源/预览桥.js 把路径带回来）。
   2.3 补：需要 src 的组件当场就能配一份新内容，不用先去页面文件里手写数据块 —— 「参数」里 src 是下拉
     （本页已有的块 + 「＋ 新建数据块」 + 手写 #id），拖进 / 点添加这类组件时自动配一份；新建的块保存时整段
     写进文件（资源/页面补丁.js 的 数据块新增），改动日志记一条「新增」（标识 数据块:名字）。 */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var T = window.工作台, 图标 = T.图标, esc = T.转义;
  var 补丁 = window.页面补丁;
  function el(tag, cls, text) { return T.el(tag, cls, text); }
  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  function say(text, isErr) { var e = $("status"); e.textContent = text; e.className = "status-chip" + (isErr ? " err" : ""); e.title = text; }
  function trim(v) { return String(v === undefined || v === null ? "" : v).trim(); }

  /* ---------- 状态 ---------- */
  var def = null, sourceDef = null, currentFile = "", rawText = "";
  var savedJSON = "";
  var selected = null, activeScene = "", currentTab = "content";
  var sceneList = [];            /* 页面里写了 data-state 的元素：[{ 序号, 名称, 标题 }]（状态页 = 同一文件 + ?scene=） */
  var previewTimer = null, loadToken = 0, previewToken = 0, previewLoaded = false;
  var undoStack = [], redoStack = [], lastHistoryAt = 0, zoomFactor = 1;
  var 页面列表 = [], 新建状态 = null;
  var 库拖动 = null, 拖路径 = null, 套件顺序 = [];
  /* 外壳菜单（2.3）：x-shell 的菜单默认在 原型/组件/公共/菜单.js（window.外壳，所有页面共用）。
     外壳菜单 = 盘上这份文件的现状（启动读一次、保存后用响应里的文本更新）；外壳菜单草稿 = 菜单卡上正在编辑的
     { 范围: "共用"|"页面", title, 菜单: [项] }——共用模式攒着等「保存菜单」，页面模式随改随写 x-shell 的 menu 属性 */
  var 外壳菜单 = { 状态: "未载入", 原文: "", title: "", 菜单: [], 错误: "" };
  var 外壳菜单草稿 = null;
  var 外壳菜单请求 = 0;

  /* ---------- 基础工具 ---------- */
  function baseName(file) { return String(file || "").split("/").pop().replace(/\.(html|page\.js)$/i, ""); }
  function activeRoot() { return def ? def.根 : null; }
  function samePath(a, b) { return JSON.stringify(a || []) === JSON.stringify(b || []); }
  function locate(path) {
    var node = activeRoot();
    (path || []).forEach(function (step) { node = node && step[0] === "子级" ? ((node.子级 || [])[step[1]] || null) : null; });
    return { node: node, path: path || [] };
  }
  /* 同一层的第 newIndex 个：只换路径的最后一步 */
  function 同级路径(path, newIndex) { var p = path.slice(); p[p.length - 1] = ["子级", newIndex]; return p; }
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
  function 是隐藏的(node) { return !!(node && node.属性 && node.属性.hidden === "true"); }
  /* 纯文字节点（一段文字）没有标签，带不了属性 / 样式 / 笔记标识：这些要选它外面那一块来改 */
  function 是纯文字(node) { return !!node && node.文本 !== undefined && !node.标签 && !node.组件; }
  var 叶子标签 = { button: 1, a: 1, span: 1, p: 1, h1: 1, h2: 1, h3: 1, h4: 1, label: 1, i: 1, img: 1, input: 1, textarea: 1, hr: 1, select: 1, b: 1, strong: 1, em: 1, small: 1 };
  /* 组件的插槽（登记表 / 资源/套件/<标签>.json 里的 插槽）：[{ 名称, 说明 }]，名称空的是默认插槽 */
  function 插槽列表(node) {
    var entry = 组件信息(node), list = entry && Array.isArray(entry.插槽) ? entry.插槽 : [];
    return list.map(function (s) { return { 名称: (s && s.名称) || "", 说明: (s && s.说明) || "" }; });
  }
  /* 这一块里能不能放别的内容：有插槽的组件、不是叶子的普通标签。按钮、文字、图片这些放了也没处显示 */
  function 有子容器(node) {
    if (!node) return false;
    if (node.组件) return 插槽列表(node).length > 0;
    if (!node.标签 || 叶子标签[node.标签] || (window.页面分词 && window.页面分词.VOID.has(node.标签))) return false;
    return true;
  }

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
    selected = null;
    if (oldSel && locate(oldSel.path).node) selected = { node: locate(oldSel.path).node, path: oldSel.path, 内部: oldSel.内部 || null };
    toast("已" + (to === undoStack ? "重做" : "撤销") + "上一步");
    同步状态(); renderAll(); previewNow(false);
  }
  function toast(text, type) { T.提示(text, type); }

  /* 任何模型修改后：刷新脏标记、大纲、面包屑、检查、预览；opts.inspector=true 时重建右侧面板 */
  function afterEdit(opts) {
    opts = opts || {};
    updateDirty();
    同步状态();
    renderBreadcrumb();
    renderOutline();
    if (selected) { renderNodeHeader(); renderTabs(); }
    renderLint();
    schedulePreview();
    if (opts.inspector && selected) renderTabPanel();
    else if (!selected && opts.inspector) fillPagePanel();
  }
  /* 状态浮层列表跟着节点树走（新增 / 删除状态浮层、删掉带 data-state 的块都会变）：标题取 html[data-page-states] 里写的 */
  function 状态标题表() {
    var m = {};
    String((def && def.状态表) || "").split(",").forEach(function (s) { var i = s.indexOf("="); if (i > 0) m[s.slice(0, i).trim()] = s.slice(i + 1).trim(); });
    return m;
  }
  function 取状态列表() {
    var out = [], 表 = 状态标题表();
    if (def) walk(def.根, function (node) {
      var key = node && node.属性 && node.属性["data-state"];
      if (key && !out.some(function (s) { return s.名称 === key; })) out.push({ 序号: node.源, 名称: key, 标题: 表[key] || key });
    });
    return out;
  }
  function 同步状态() {
    var 名 = function (l) { return l.map(function (s) { return [s.名称, s.标题]; }); };
    var next = 取状态列表(), 变 = JSON.stringify(名(next)) !== JSON.stringify(名(sceneList));
    sceneList = next;
    if (变) renderSceneTabs();
    if (!$("pagePanel").hidden) renderSceneList();
  }

  /* ---------- 预览（所见即所得） ---------- */
  function highlight() {
    var w = $("preview").contentWindow;
    if (!w) return;
    try {
      if (selected) w.postMessage({ type: "画布预览高亮", 路径: selected.path, 内部: selected.内部 || null }, "*");
      else w.postMessage({ type: "画布预览清除" }, "*");
    } catch (err) { /* 预览还没就绪 */ }
  }
  function schedulePreview() {
    clearTimeout(previewTimer);
    $("previewBadge").textContent = "更新中…"; $("previewBadge").className = "preview-badge loading";
    previewTimer = setTimeout(function () { previewNow(false); }, 260);
  }
  /* 改动列表（和保存时发给服务端的是同一份） */
  function 当前改动() { return def && sourceDef ? 补丁.差异(sourceDef, def) : []; }
  /* 当前画面文本 = 打开时的文件 + 改动 */
  function 当前文本() {
    var ops = 当前改动();
    var out = ops.length ? 补丁.应用(rawText, ops) : { ok: true, 文本: rawText, 错误: "" };
    out.ops = ops;
    return out;
  }
  function previewNow(blocking) {
    if (!def || !currentFile) return;
    var token = ++previewToken;
    var got = 当前文本();
    if (!got.ok) {
      $("previewLoading").hidden = true;
      $("previewBadge").textContent = "预览不了：" + got.错误; $("previewBadge").className = "preview-badge stale";
      return;
    }
    var 文本 = 补丁.预览(got.文本, 补丁.路径表(def));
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
    /* 没保存的文本交给本地服务暂存，预览按页面自己的地址取（见 资源/本地服务.js 的 预览暂存） */
    服务请求("/api/canvas/preview", { method: "POST", headers: { "Content-Type": "application/json", "x-canvas-token": 取页面令牌() }, body: JSON.stringify({ 文件: currentFile, 内容: 文本 }) })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (token !== previewToken) return;
        if (!j || !j.ok) throw new Error((j && j.错误) || "暂存失败");
        fr.src = "../" + encodeURI(currentFile) + "?__预览=" + encodeURIComponent(j.编号) + (activeScene ? "&scene=" + encodeURIComponent(activeScene) : "") + "&t=" + Date.now();
      })
      .catch(function (err) {
        if (token !== previewToken) return;
        $("previewLoading").hidden = true;
        $("previewBadge").textContent = "预览失败：" + err.message; $("previewBadge").className = "preview-badge stale";
      });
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

  /* ---------- 套件组件的元数据 ---------- */
  /* 套件组件（x-row、x-card…）的参数规则、插槽、描述写在 资源/套件/<标签>.json 里，不在项目的登记表.js 里：
     读进来并进 window.组件登记，属性面板和页面检查才认得它们。老项目没有套件目录就跳过。 */
  function 载入套件登记() {
    if (!window.fetch) return Promise.resolve();
    var 读 = function (url) { return fetch(url, { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }); };
    return 读("套件/套件.json").then(function (idx) {
      if (!idx || !Array.isArray(idx.组件)) return;
      if (!window.组件登记) window.组件登记 = {};
      套件顺序 = idx.组件.slice();
      return Promise.all(idx.组件.map(function (tag) {
        if (window.组件登记[tag]) return null;
        return 读("套件/" + tag + ".json").then(function (meta) { if (meta && meta.标签 === tag) window.组件登记[tag] = meta; });
      }));
    });
  }

  /* ---------- 页面下拉与载入 ---------- */
  function 索引页面() {
    var pages = (window.页面索引 && window.页面索引.页面) || {}, out = [];
    Object.keys(pages).forEach(function (file) {
      if (!/\.html$/i.test(file)) return;
      out.push({ 文件: file, 名称: pages[file].名称 || baseName(file) });
    });
    out.sort(function (a, b) { return a.名称.localeCompare(b.名称, "zh-Hans-CN"); });
    return out;
  }
  function 有存量声明页() {
    var pages = (window.页面索引 && window.页面索引.页面) || {};
    return Object.keys(pages).some(function (file) { return /\.page\.js$/i.test(file); });
  }
  function populatePageSelect(wanted, list) {
    var sel = $("pageSelect"); sel.innerHTML = "";
    if (list) 页面列表 = list;
    else { var fresh = 索引页面(); if (fresh.length) 页面列表 = fresh; }
    页面列表.forEach(function (p) {
      var o = document.createElement("option"); o.value = p.文件; o.textContent = T.选项文字(p.名称, baseName(p.文件)); sel.appendChild(o);
    });
    if (wanted && 页面列表.some(function (p) { return p.文件 === wanted; })) sel.value = wanted;
    T.刷新下拉(sel);
    return 页面列表;
  }
  function 建模(text) { return 补丁.建模(text, { 组件登记: window.组件登记 || {} }); }
  function loadPage(file, opts) {
    外壳菜单草稿 = null;   /* 换了一页：菜单卡按这一页的现状（menu 属性 / 菜单.js）重新算 */
    opts = opts || {};
    var token = ++loadToken;
    selected = null; activeScene = ""; currentTab = "content"; previewLoaded = false; zoomFactor = 1;
    $("pageSelect").value = file;
    say("正在读取页面…"); $("previewBadge").textContent = "正在载入"; $("previewBadge").className = "preview-badge loading";
    fetch("../" + encodeURI(file), { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error("读不到页面文件：" + file);
      return r.text();
    }).then(function (text) {
      if (token !== loadToken) return;
      var got = 建模(text);
      if (!got.ok) throw new Error(got.错误);
      currentFile = file; rawText = text;
      def = got.def; sourceDef = clone(def); sceneList = got.状态;
      savedJSON = JSON.stringify(def);
      undoStack = []; redoStack = []; lastHistoryAt = 0;
      renderAll(); previewNow(true);
      say("正在编辑「" + (def.名称 || baseName(file)) + "」：点画面里的任意一块就能修改");
    }).catch(function (err) {
      if (token !== loadToken) return;
      def = null; sourceDef = null; currentFile = ""; rawText = ""; sceneList = [];
      renderBreadcrumb(); renderOutline(); renderInspector(); updateDirty();
      say(err.message, true);
      if (!opts.noFallback && 页面列表.length > 1) {
        var tried = (opts.tried || []).concat([file]);
        var next = 页面列表.filter(function (p) { return tried.indexOf(p.文件) < 0; });
        if (next.length) { T.提示("打不开 " + baseName(file) + "，先换下一个页面", "warn"); loadPage(next[0].文件, { noFallback: false, tried: tried }); return; }
      }
      T.提示(err.message, "err");
    });
  }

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
  /* 状态浮层写在页面文件里（元素带 data-state），在页面结构里和别的块一样能点选修改；这里只是切换预览时带不带 ?scene= */
  function renderSceneTabs() {
    var bar = $("sceneBar"); bar.innerHTML = "";
    if (!def) return;
    var chips = [{ key: "", label: "底页", title: "整个页面（不带状态参数）" }];
    sceneList.forEach(function (s) {
      if (!chips.some(function (c) { return c.key === s.名称; })) chips.push({ key: s.名称, label: "状态：" + (s.标题 || s.名称), title: "地址带 ?scene=" + s.名称 + " 时多显示的浮层" });
    });
    chips.forEach(function (c) {
      var b = el("button", "scene-chip" + (activeScene === c.key ? " active" : ""), c.label); b.type = "button"; b.title = c.title;
      b.setAttribute("role", "tab"); b.setAttribute("aria-selected", activeScene === c.key ? "true" : "false");
      b.onclick = function () { switchScene(c.key); };
      bar.appendChild(b);
    });
  }
  function switchScene(name) {
    if (!def) return;
    activeScene = name || "";
    renderSceneTabs(); renderBreadcrumb(); renderSceneList(); previewNow(true);
    say(activeScene ? "正在看状态「" + activeScene + "」：浮层和底页在同一个文件里，照常点选修改" : "正在看整个页面（底页）");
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
    if (!def) return;
    if (!sceneList.length) { host.appendChild(el("div", "wb-empty", "页面里还没有状态浮层。")); return; }
    sceneList.forEach(function (s) {
      var row = el("div", "scene-row" + (activeScene === s.名称 ? " is-active" : ""));
      var txt = el("div"); txt.style.minWidth = "0"; txt.style.flex = "1";
      txt.appendChild(el("div", "scene-row__name", "状态：" + (s.标题 || s.名称)));
      txt.appendChild(el("div", "scene-row__raw", "链接参数 ?scene=" + s.名称 + (activeScene === s.名称 ? "（正在看）" : "")));
      row.appendChild(txt);
      var edit = el("button", "text-btn", activeScene === s.名称 ? "回到底页" : "去看看"); edit.type = "button"; edit.onclick = function () { switchScene(activeScene === s.名称 ? "" : s.名称); };
      row.appendChild(edit);
      var del = el("button", "text-btn scene-row__del", "删除"); del.type = "button"; del.title = "删掉这个状态浮层（可以按 Ctrl+Z 撤销）"; del.onclick = function () { 删除状态(s.名称); };
      row.appendChild(del); host.appendChild(row);
    });
  }
  /* 新增状态浮层：写在 body 的最后（数据块之前），带 data-state；html 的 data-page-states 加上「名字=中文标题」 */
  function 新增状态() {
    if (!def) return;
    var 已有 = 取状态列表().map(function (s) { return s.名称; });
    var 标题框 = el("label", "wb-field");
    标题框.appendChild(el("span", "wb-field__label", "显示给用户看的标题"));
    var 标题 = el("input"); 标题.type = "text"; 标题.placeholder = "例如：提交成功"; 标题.maxLength = 40; 标题框.appendChild(标题);
    T.对话框({
      标题: "新增状态",
      说明: "状态是叠在页面上的弹窗、完成提示，例如「提交完成」。链接地址带 ?scene=状态名 时显示它；写在同一个页面文件里，不用复制页面。",
      输入: {
        标签: "状态名称（链接里 ?scene= 后面写的名字）", 值: "", 提示: "例如：提交完成", 最大长度: 20,
        校验: function (v) {
          var s = trim(v); if (!s) return "先给状态起个名字";
          if (!/^[\u4e00-\u9fa5A-Za-z][\u4e00-\u9fa5\w-]{0,19}$/.test(s)) return "状态名只能用中文、字母、数字、短横线，最多 20 个字";
          if (已有.indexOf(s) >= 0) return "已经有同名状态了，换一个名字";
          return "";
        }
      },
      内容: 标题框, 确定文字: "创建状态"
    }).then(function (name) {
      if (name === null) return;
      var key = trim(name), 标题文字 = trim(标题.value) || key;
      remember(true);
      var 表 = 状态标题表(); 表[key] = 标题文字;
      def.状态表 = Object.keys(表).map(function (k) { return k + "=" + 表[k]; }).join(",");
      if (!Array.isArray(def.根.子级)) def.根.子级 = [];
      def.根.子级.push({ 组件: "x-dialog", 属性: { "data-state": key, id: key + "-dialog", title: 标题文字, width: "380" }, 子级: [
        { 标签: "p", 文本: "在这里写这个状态要显示的内容。" },
        { 标签: "div", 属性: { slot: "foot" }, 子级: [{ 标签: "button", 类: "btn btn--primary", 属性: { "data-close": key + "-dialog" }, 文本: "知道了" }] }
      ] });
      activeScene = key; selected = null; previewLoaded = false;
      同步状态(); renderAll();
      selectPath([["子级", def.根.子级.length - 1], ["子级", 0]], { tab: "content" });
      previewNow(true);
      setTimeout(function () { var t = $("pText"); if (t) { t.focus(); t.select(); } }, 120);
      toast("已新增状态「" + key + "」，正在改它的内容文字", "ok");
    });
  }
  function 删除状态(key) {
    if (!def || !key) return;
    T.确认("删除状态「" + key + "」？", "这个状态的浮层会一起删掉，底页不受影响。可以按 Ctrl+Z 撤销。", "删除状态", true).then(function (ok) {
      if (!ok) return;
      remember(true);
      walk(def.根, function (node) {
        var arr = node && node.子级; if (!arr) return;
        for (var i = arr.length - 1; i >= 0; i -= 1) if (arr[i] && arr[i].属性 && arr[i].属性["data-state"] === key) arr.splice(i, 1);
      });
      var 表 = 状态标题表(); delete 表[key];
      var 剩 = Object.keys(表).map(function (k) { return k + "=" + 表[k]; }).join(",");
      if (剩) def.状态表 = 剩; else delete def.状态表;
      if (activeScene === key) { activeScene = ""; selected = null; previewLoaded = false; }
      同步状态(); renderAll(); previewNow(true);
      toast("已删除状态「" + key + "」", "ok");
    });
  }
  function bindPagePanel() {
    $("pageName").addEventListener("input", function () {
      if (!def) return; if (!$("pageName")._hist) { remember(true); $("pageName")._hist = true; }
      var v = this.value; if (trim(v)) def.名称 = v; else delete def.名称;
      /* 同步顶部页面下拉里的文字 */
      var opt = $("pageSelect").querySelector('option[value="' + (window.CSS && CSS.escape ? CSS.escape(currentFile) : currentFile) + '"]');
      if (opt) opt.textContent = T.选项文字(trim(v) || baseName(currentFile), baseName(currentFile));
      T.刷新下拉($("pageSelect"));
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
    var rootBtn = el("button", "crumb crumb--root" + (!selected ? " current" : ""), "页面");
    rootBtn.type = "button"; rootBtn.title = "回到页面设置（不选中任何内容）"; rootBtn.onclick = clearSelection; host.appendChild(rootBtn);
    if (!def) return;
    if (selected) {
      var cur = [];
      for (var i = 0; i < selected.path.length; i++) {
        cur = cur.concat([selected.path[i]]);
        var node = locate(cur).node; if (!node) break;
        host.appendChild(el("span", "crumb-sep", "›"));
        var b = el("button", "crumb" + (i === selected.path.length - 1 ? " current" : ""), crumbText(node)); b.type = "button"; b.title = nodeRawLabel(node) + " · " + nodeDisplayName(node);
        (function (path) { b.onclick = function () { selectPath(path); }; })(cur);
        host.appendChild(b);
      }
    }
  }
  /* opts.内部（2.3）：点的是组件里由参数 / 数据块生成的那一段（预览桥带来的 data-x-路径）——"@参数名" 打开「参数」tab、
     "rows.2.name" 打开「内容」tab 里的数据编辑器，并把那一项滚到眼前、给焦点。高亮也只框那一块（见 highlight） */
  function selectPath(path, opts) {
    opts = opts || {};
    var loc = locate(path);
    if (!loc.node) { clearSelection(); return; }
    var 内部 = opts.内部 ? String(opts.内部) : "";
    selected = { node: loc.node, path: path, 内部: 内部 || null, 待聚焦: !!内部 };
    if (opts.tab) currentTab = opts.tab;
    else if (内部) currentTab = 内部.charAt(0) === "@" ? "params" : "content";
    renderBreadcrumb(); renderOutline(); renderInspector(); highlight();
    updateHint();
  }
  function clearSelection() {
    selected = null; renderBreadcrumb(); renderOutline(); renderInspector(); highlight(); updateHint();
  }
  function updateHint() {
    var hint = $("selHint");
    if (!def) { hint.textContent = "正在读取页面…"; 插入说明(); return; }
    if (!selected) { hint.textContent = "在画面里点一下要改的那一块，或点左边「页面结构」里的一行；点空白处回到页面设置。"; 插入说明(); return; }
    var 里 = selected.内部 ? "，改的是其中的「" + (selected.内部.charAt(0) === "@" ? 参数名显示(selected.内部.slice(1)) : "数据 " + selected.内部) + "」" : "";
    hint.textContent = "已选中：" + nodeDisplayName(selected.node) + 里 + "。" + (selected.path.length ? "左边「页面结构」里高亮的那一行就是它。" : "");
    插入说明();
  }
  function 参数名显示(key) {
    var node = selected && selected.node, rules = 组件信息(node) && 组件信息(node).属性规则;
    return 参数中文(key, rules && rules[key] ? 规范规则(rules[key]) : null);
  }

  /* 预览 iframe 里点了哪一块（内部 = 组件里的某一段 / 某一格，见 资源/预览桥.js） */
  window.addEventListener("message", function (e) {
    var d = e.data; if (!d || typeof d.type !== "string") return;
    if (d.type !== "画布预览选中") return;
    if (!d.路径 || !d.路径.length) { clearSelection(); return; }
    selectPath(d.路径, { 内部: d.内部 });
  });

  /* ---------- 显隐 ---------- */
  function 切换显隐() {
    if (!selected || !selected.path.length) return;
    var node = selected.node, hidden = 是隐藏的(node);
    remember(true);
    写属性(node, "hidden", hidden ? "" : "true");
    afterEdit({ inspector: true });
    say((hidden ? "已重新显示「" : "已隐藏「") + nodeDisplayName(node) + "」（保存后生效）");
  }

  /* ---------- 加内容：落在哪、怎么放 ---------- */
  /* 放进 node 里：有默认插槽（普通标签也算）就接在子级末尾；只有具名插槽的组件，放进 actions 插槽（没有就第一个），新内容带上 slot */
  function 子级落点(node, path) {
    var slots = 插槽列表(node), 有默认 = slots.some(function (s) { return !s.名称; });
    if (!Array.isArray(node.子级)) node.子级 = [];
    var slot = "";
    if (node.组件 && !有默认) { var pick = slots.filter(function (s) { return s.名称 === "actions"; })[0] || slots[0]; slot = pick ? pick.名称 : ""; }
    return { arr: node.子级, at: node.子级.length, path: path.concat([["子级", node.子级.length]]), slot: slot };
  }
  /* 放在 path 这一块的后面：同一层紧挨着；那一块在具名插槽里的话，新内容也进同一个插槽 */
  function 兄弟落点(path) {
    if (!path || !path.length) return null;
    var node = locate(path).node, 父 = locate(path.slice(0, -1)).node;
    if (!node || !父 || !Array.isArray(父.子级)) return null;
    var i = path[path.length - 1][1], slot = (node.属性 && node.属性.slot) || "";
    if (slot && (!父.组件 || !插槽列表(父).some(function (s) { return s.名称 === slot; }))) slot = "";
    return { arr: 父.子级, at: i + 1, path: 同级路径(path, i + 1), slot: slot };
  }
  /* body 层落点：接在页面根的最后（状态浮层同一层） */
  function body落点(root) {
    if (!Array.isArray(root.子级)) root.子级 = [];
    return { arr: root.子级, at: root.子级.length, path: [["子级", root.子级.length]], slot: "" };
  }
  /* 没指定落点时的去处：页面主内容区（外壳 x-shell 里）的最后；没有外壳就接在 body 的最后。
     x-banner 是固定顶部的浮层提示条、不占页面布局：也接在 body 的最后（状态浮层同一层），不塞进外壳内容区 */
  function 主内容落点(新块) {
    var root = activeRoot(), shell = null;
    walk(root, function (node, path) { if (!shell && node && node.组件 === "x-shell") shell = { node: node, path: path }; });
    if (新块 && 新块.组件 === "x-banner") return body落点(root);
    if (shell && 有子容器(shell.node)) return 子级落点(shell.node, shell.path);
    return body落点(root);
  }
  /* 选中这一块时点一下加内容会落在哪：容器 → 放进它里面；文字 / 按钮 → 放它后面；没选中 → 主内容区最后。
     x-banner（浮层提示条）不占布局，点一下加也接在 body 层，不进容器 */
  function 找插入位置(新块) {
    if (新块 && 新块.组件 === "x-banner") return { 落点: 主内容落点(新块), 模式: "main" };
    if (selected && selected.node && selected.path) {
      if (有子容器(selected.node)) return { 落点: 子级落点(selected.node, selected.path), 模式: "child" };
      var sib = 兄弟落点(selected.path);
      if (sib) return { 落点: sib, 模式: "sibling" };
    }
    return { 落点: 主内容落点(), 模式: "main" };
  }
  /* 把一块新内容放进落点，选中新块、焦点落到它的文字上 */
  function 放入(落点, newNode, 说明) {
    if (!def) { toast("请先打开或新建一个页面", "warn"); return null; }
    remember(true);
    if (落点.slot) 写属性(newNode, "slot", 落点.slot);
    落点.arr.splice(落点.at, 0, newNode);
    var loc = locate(落点.path);
    selected = loc.node ? { node: loc.node, path: 落点.path } : null;
    currentTab = "content";
    /* 之前没选中任何块时，右侧要从「页面设置」切到新块的属性：两个面板谁显示只在 renderInspector 里换，
       afterEdit 只重画面板里的内容——少了这一步，新块加进来了、结构树里也选中了，右边却还停在页面设置 */
    renderInspector();
    afterEdit({ noInspector: true });
    say(说明 || "已加进页面，在右边改文字和外观");
    var tt = 文本目标(newNode);
    if (tt) setTimeout(function () { var t = $("pText"); if (t) { t.focus(); t.select(); } }, 80);
    return selected;
  }
  function addNode(newNode, label) {
    if (!def) { toast("请先打开或新建一个页面", "warn"); return; }
    var t = 找插入位置(newNode);
    var where = t.模式 === "sibling" ? "「" + nodeDisplayName(selected.node) + "」后面" : t.模式 === "child" ? "「" + nodeDisplayName(selected.node) + "」里面" + (t.落点.slot ? "的 " + t.落点.slot + " 插槽" : "") : (newNode && newNode.组件 === "x-banner" ? "body 层（提示条是浮层，不占页面布局）" : "页面主内容区的最后");
    放入(t.落点, newNode, "已把「" + label + "」加到" + where + "，在右边改文字和外观");
  }
  function addComponent(tag) {
    if (!def) { toast("请先打开或新建一个页面", "warn"); return; }
    var entry = (window.组件登记 && window.组件登记[tag]) || {};
    var node = { 组件: tag }, attrs = 默认组件属性(tag);
    if (Object.keys(attrs).length) node.属性 = attrs;
    addNode(node, (entry.描述 || tag) + "（组件 " + tag + "）");
    /* 需要 src 的组件（数据表格这类）：当场自动配一份新数据块，一进来就能填内容，不是体检报错的状态 */
    var 配了 = 自动配数据块(node);
    if (配了) 落到内容格(node);
  }
  function 插入说明() {
    var hint = $("addHint");
    if (!hint) return;
    if (!def) { hint.innerHTML = 图标("info", 13) + "<span>先打开或新建一个页面，再从这里添加内容。</span>"; return; }
    if (!selected) { hint.innerHTML = 图标("info", 13) + "<span><b>直接拖</b>：把上面的内容拖到画面里想放的位置——拖到容器上会放进去，拖到文字或按钮上会放在它后面。点一下则会加到页面主内容区的最后。</span>"; return; }
    var t = 找插入位置();
    var txt = (t.模式 === "sibling" ? "现在选中了「" + nodeDisplayName(selected.node) + "」，点一下会加在它后面。"
      : t.模式 === "child" ? "现在选中了「" + nodeDisplayName(selected.node) + "」，点一下会放进它里面" + (t.落点.slot ? "的 " + t.落点.slot + " 插槽" : "") + "。"
      : "点一下会加到页面主内容区的最后。") + "也可以直接拖到画面里任意位置。";
    hint.innerHTML = 图标("info", 13) + "<span>" + esc(txt) + "</span>";
  }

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
  /* 新加的组件先带上参数默认值：空串不写、开关不写（组件默认就是这样，写了反而成了显式属性），其余照组件登记的默认值 */
  function 默认组件属性(tag) {
    var entry = window.组件登记 && window.组件登记[tag], attrs = {};
    if (entry && entry.属性规则) Object.keys(entry.属性规则).forEach(function (k) {
      var r = 规范规则(entry.属性规则[k]), d = r.默认;
      if (d === undefined || d === null || d === "" || r.类型 === "boolean") return;
      attrs[k] = String(d);
    });
    return attrs;
  }
  function buildLibrary() {
    var basics = $("basics"); basics.innerHTML = "";
    基础块.forEach(function (b) {
      var btn = el("button", "basic-card"); btn.type = "button"; btn.dataset.search = (b.名称 + " " + (b.节点.标签 || "")).toLowerCase();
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
    var reg = window.组件登记 || {}, tags = 套件顺序.filter(function (t) { return reg[t]; }).concat(Object.keys(reg).filter(function (t) { return 套件顺序.indexOf(t) < 0; }));
    $("componentCount").textContent = tags.length ? tags.length + " 个可用 · 按住拖进画面" : "还没有组件";
    if (!tags.length) { pal.appendChild(el("div", "wb-empty", "项目里还没有登记组件。可以先用上面的常用内容搭页面。")); return; }
    tags.forEach(function (tag) {
      var entry = reg[tag] || {};
      var card = el("button", "comp-card"); card.type = "button"; card.draggable = true; card.dataset.search = ((entry.描述 || "") + " " + tag + " 组件").toLowerCase(); card.dataset.tag = tag;
      var thumb = el("span", "comp-card__thumb"); thumb.innerHTML = 图标("box", 18); card.appendChild(thumb);
      var text = el("span", "comp-card__text");
      text.appendChild(el("span", "comp-card__name", entry.描述 || tag));
      text.appendChild(el("span", "comp-card__desc", (entry.分类 ? entry.分类 + " · " : "") + "拖进画面，或点一下添加"));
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
    var q = trim($("librarySearch").value);
    var cards = Array.prototype.slice.call(document.querySelectorAll("#basics .basic-card, #palette .comp-card"));
    /* 模糊匹配（子串 / 按顺序的字 / 拼音首字母，见 工作台公共.js）：对上的按得分排前面，没输入时保持原顺序 */
    var 命中 = q ? T.模糊匹配(cards.map(function (c) { return { 卡: c, 文本: c.dataset.search || "" }; }), q).map(function (x) { return x.卡; }) : cards;
    cards.forEach(function (c) { c.hidden = 命中.indexOf(c) < 0; });
    Array.prototype.forEach.call(document.querySelectorAll("#basics, #palette"), function (host) {
      var 旧 = host.querySelector(".wb-empty--search");
      if (旧) 旧.remove();
      if (q && !命中.some(function (c) { return c.parentNode === host; })) host.appendChild(el("div", "wb-empty wb-empty--search", "没有匹配的内容。换个说法试试，拼音首字母也行。"));
    });
    命中.forEach(function (c) { c.parentNode.appendChild(c); });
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
  /* 预览 iframe 每次重新载入都是新文档，拖放要在每次载入后装一遍 */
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
      var t = e.target && e.target.closest ? e.target.closest("[data-画布节点]") : null;
      if (!t) return null;
      var path = null; try { path = JSON.parse(t.getAttribute("data-画布节点") || "[]"); } catch (err) { return null; }
      var loc = locate(path); if (!loc || !loc.node) return null;
      return { el: t, path: path, mode: 有子容器(loc.node) ? "in" : "after" };
    }
    doc.addEventListener("dragenter", function (e) { if (!库拖动) return; e.preventDefault(); var t = 判(e); 清(); if (t) t.el.classList.add(t.mode === "in" ? "pb-drop-in" : "pb-drop-after"); });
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
    var 落点 = null, 说明 = "已把「" + label + "」加到页面主内容区的最后，在右边改文字和外观";
    var loc = hit ? locate(hit.path) : null;
    if (loc && loc.node && hit.mode === "in" && 有子容器(loc.node) && hit.path.length) {
      落点 = 子级落点(loc.node, hit.path);
      说明 = "已把「" + label + "」放进「" + nodeDisplayName(loc.node) + "」里面，在右边改文字和外观";
    } else if (loc && loc.node && hit.mode === "after") {
      落点 = 兄弟落点(hit.path);
      if (落点) 说明 = "已把「" + label + "」放在「" + nodeDisplayName(loc.node) + "」后面，在右边改文字和外观";
    }
    if (!落点) 落点 = 主内容落点(node);
    放入(落点, node, 说明);
    /* 需要 src 的组件（数据表格这类）：松手就自动配一份新数据块，焦点直接落到它的第一格上 */
    var 配了 = 自动配数据块(node);
    if (配了) 落到内容格(node);
  }

  /* ---------- 页面结构大纲 ---------- */
  function renderOutline() {
    var host = $("outline"); host.innerHTML = "";
    if (!def) return;
    function addRow(node, path, depth) {
      var isRoot = depth === 0;
      var row = el("div", "outline-row" + (selected && samePath(selected.path, path) ? " sel" : ""));
      row.style.paddingLeft = (3 + depth * 12) + "px";
      row.dataset.path = JSON.stringify(path);
      var grip = el("span", "outline-row__drag"); grip.innerHTML = isRoot ? "" : 图标("drag", 13); row.appendChild(grip);
      var ic = el("span", "outline-row__icon"); ic.innerHTML = 图标(isRoot ? "page" : nodeIconName(node), 13); row.appendChild(ic);
      var nameText = isRoot ? "页面整体" : nodeDisplayName(node);
      if (!isRoot && node.属性 && node.属性.id) nameText += " #" + node.属性.id;
      var nm = el("span", "outline-row__name", nameText); row.appendChild(nm);
      var raw = el("span", "outline-row__raw", isRoot ? "" : (node.组件 || node.标签 || "文字"));
      if (!isRoot && node.属性 && node.属性["data-state"]) raw.appendChild(el("span", "outline-row__tag", "状态 " + node.属性["data-state"]));
      if (!isRoot && 是隐藏的(node)) raw.appendChild(el("span", "outline-row__tag outline-row__tag--muted", "隐藏"));
      row.appendChild(raw);
      row.title = nodeRawLabel(node) + " · " + nameText;
      row.onclick = function () { selectPath(path); };
      /* 拖动排序：只能拖到同一层的另一块前面 / 后面（跨层用右侧的上移 / 下移不行，先放进容器再加） */
      if (!isRoot) {
        row.draggable = true;
        row.ondragstart = function (e) { 拖路径 = path; row.classList.add("dragging"); if (e.dataTransfer) { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", "outline"); } };
        row.ondragend = function () { row.classList.remove("dragging"); 拖路径 = null; 清大纲落点(); };
        row.ondragover = function (e) {
          if (!拖路径) return;
          e.preventDefault(); e.stopPropagation();
          清大纲落点();
          var r = row.getBoundingClientRect();
          row.classList.add(e.clientY < r.top + r.height / 2 ? "drop-before" : "drop-after");
        };
        row.ondrop = function (e) {
          if (!拖路径) return; e.preventDefault(); e.stopPropagation();
          var before = row.classList.contains("drop-before"); 清大纲落点();
          大纲移动(拖路径, path, before);
        };
      }
      host.appendChild(row);
      (node.子级 || []).forEach(function (c, i) { addRow(c, path.concat([["子级", i]]), depth + 1); });
    }
    addRow(def.根, [], 0);
    updateHint();
  }
  function 清大纲落点() { Array.prototype.forEach.call(document.querySelectorAll(".outline-row.drop-before,.outline-row.drop-after"), function (r) { r.classList.remove("drop-before", "drop-after"); }); }
  /* 选中块在父元素子级里的位置：{ 数组, 下标 }；选中的是页面整体或位置已经对不上时为 null */
  function 选中位置() {
    if (!selected || !selected.path || !selected.path.length) return null;
    var 父 = locate(selected.path.slice(0, -1)).node, i = selected.path[selected.path.length - 1][1];
    if (!父 || !Array.isArray(父.子级) || 父.子级[i] !== selected.node) return null;
    return { arr: 父.子级, i: i };
  }
  function 大纲移动(fromPath, toPath, before) {
    var from = locate(fromPath), to = locate(toPath);
    var 同层 = fromPath.length && fromPath.length === toPath.length && samePath(fromPath.slice(0, -1), toPath.slice(0, -1));
    if (!from.node || !to.node || !同层) { toast("只能在同一层里拖动排序；要放进别的容器，先选它再用右侧的按钮", "warn"); return; }
    if (from.node === to.node) return;
    var 父 = locate(fromPath.slice(0, -1)).node;
    if (!父 || !Array.isArray(父.子级)) return;
    var arr = 父.子级, i = fromPath[fromPath.length - 1][1], j = toPath[toPath.length - 1][1], insert = j + (before ? 0 : 1);
    remember(true);
    arr.splice(i, 1);
    if (i < insert) insert -= 1;
    arr.splice(insert, 0, from.node);
    selectPath(同级路径(toPath, insert)); updateDirty(); renderLint(); schedulePreview();
    say("已调整顺序（保存后生效）");
  }
  function 上移下移(delta) {
    var pos = 选中位置();
    if (!pos) return;
    var j = pos.i + delta;
    if (j < 0 || j >= pos.arr.length) return;
    remember(true);
    var tmp = pos.arr[pos.i]; pos.arr[pos.i] = pos.arr[j]; pos.arr[j] = tmp;
    selectPath(同级路径(selected.path, j)); updateDirty(); renderLint(); schedulePreview();
    say("已" + (delta < 0 ? "上移" : "下移") + "一位（保存后生效）");
  }
  /* 复制出来的块是新内容：不带走原块的来源、笔记标识和编号（同一页面里不能重复） */
  function 清掉身份(node) {
    if (!node || typeof node !== "object") return;
    delete node.源; delete node.备注;
    if (node.属性) { delete node.属性.id; if (!Object.keys(node.属性).length) delete node.属性; }
    (node.子级 || []).forEach(清掉身份);
  }
  function 复制选中() {
    var pos = 选中位置();
    if (!pos) return;
    remember(true);
    var copy = clone(selected.node); 清掉身份(copy);
    pos.arr.splice(pos.i + 1, 0, copy);
    selectPath(同级路径(selected.path, pos.i + 1)); updateDirty(); renderLint(); schedulePreview();
    say("已复制一份放在后面（笔记标识、编号已清空，避免重复；保存后生效）");
  }
  function 删除选中() {
    var pos = 选中位置();
    if (!pos) return;
    var name = nodeDisplayName(selected.node), path = selected.path, 父路径 = path.slice(0, -1);
    remember(true);
    pos.arr.splice(pos.i, 1);
    var nextPath = pos.arr.length ? 同级路径(path, Math.min(pos.i, pos.arr.length - 1)) : (父路径.length ? 父路径 : null);
    if (nextPath && locate(nextPath).node) selectPath(nextPath); else clearSelection();
    updateDirty(); renderLint(); schedulePreview();
    toast("已删除「" + name + "」，可以按 Ctrl+Z 撤销", "ok");
  }

  function renderAll() {
    renderSceneTabs(); renderBreadcrumb(); renderOutline(); renderInspector(); renderLint(); updateDirty(); updateHint();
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
    $("nodeKind").textContent = node.组件 ? "组件" : nodeDisplayName(node);
    $("nodeRaw").textContent = nodeRawLabel(node);
    var names = [], cur = [];
    for (var i = 0; i < selected.path.length; i++) {
      cur = cur.concat([selected.path[i]]);
      var n = locate(cur).node; if (!n) break;
      names.push(i === selected.path.length - 1 ? nodeDisplayName(n) : crumbText(n));
    }
    $("nodePath").textContent = "位置：" + (names.length ? names.join(" › ") : "页面最外层（body）");
    $("nodePath").title = $("nodePath").textContent;
    var 是根 = !selected.path.length, hidden = 是隐藏的(node), pos = 选中位置();
    $("btnMoveUp").disabled = !pos || pos.i <= 0;
    $("btnMoveDown").disabled = !pos || pos.i >= pos.arr.length - 1;
    $("btnDup").disabled = !pos;
    $("btnDelete").disabled = !pos;
    $("btnToggleHidden").hidden = 是根 || 是纯文字(node);
    $("btnToggleHidden").innerHTML = 图标("eye", 14) + (hidden ? "显示" : "隐藏");
    $("btnToggleHidden").title = hidden ? "去掉 hidden，这一块重新显示（保存后生效）" : "加上 hidden，这一块不显示（保存后生效）";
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
    if (是纯文字(node) && currentTab !== "content") {
      host.innerHTML = '<div class="wb-empty">一段文字本身没有' + (currentTab === "style" ? "单独的样式" : currentTab === "params" ? "参数和属性" : "样式、属性和笔记标识") +
        "。要给它加这些，在左边「页面结构」里选中它外面那一块（它的上一行）再改。</div>";
      return;
    }
    if (currentTab === "style") renderStyleTab(host, node);
    else if (currentTab === "params") renderParamsTab(host, node);
    else if (currentTab === "advanced") renderAdvancedTab(host, node);
    else renderContentTab(host, node);
    美化全部下拉(host);
    聚焦内部();
  }
  /* 页面里所有 <select> 都走统一的美化下拉（原生 select 仍是唯一事实源，事件绑定不用改）。
     面板每重画一次、行里的值控件换一次都调一遍；已经美化过的跳过 */
  function 美化全部下拉(scope) {
    Array.prototype.forEach.call((scope || document).querySelectorAll("select"), function (s) { T.美化下拉(s); });
  }
  Array.prototype.forEach.call(document.querySelectorAll("[data-tab]"), function (b) {
    b.addEventListener("click", function () { currentTab = b.getAttribute("data-tab"); renderTabs(); renderTabPanel(); });
  });

  /* ---------- 内容 tab ---------- */
  function renderContentTab(host, node) {
    var entry = 组件信息(node);
    var tt = 文本目标(node);
    var 数据 = entry ? 数据块信息(node) : null;
    var html = "";
    if (entry) {
      var 插槽说明 = entry.插槽 && entry.插槽.length ? " · 里面有 " + entry.插槽.length + " 个插槽（" + entry.插槽.map(function (s) { return s.名称 || "默认"; }).join("、") + "），放进去的内容在左边「页面结构」里" : "";
      var 数据说明 = 数据 ? " · 表格里的字、步骤名这些内容在数据块里，下面直接改；点画面里的哪一格就对到哪一格" : "";
      html += '<div class="callout" style="margin-bottom:10px">' + 图标("info", 14) + '<span><b>' + esc(entry.描述 || node.组件) + "</b>" + 插槽说明 + 数据说明 + ' <span class="mono">组件 ' + esc(node.组件) + "</span></span></div>";
    }
    /* 内容全在数据块里的组件（x-table）没有「直接写的文字」：不放一张空卡片，下面直接是数据编辑器 */
    if (tt || !(node.组件 && 数据)) {
    html += '<section class="wb-card"><h3 class="wb-card__title">显示的文字</h3><label class="wb-field">';
    if (tt) {
      var 说明 = tt.node === node
        ? (tt.pure ? "这段文字会原样显示在页面上；改完画面马上更新。" : "改的是这一块直接显示的文字；改完画面马上更新。")
        : "这一块里面还有小文字，这里改的是它（比如按钮上的字）；改完画面马上更新。";
      html += '<textarea id="pText" rows="3" placeholder="输入要显示的文字">' + esc(tt.node.文本 || "") + "</textarea>";
      html += '<small class="wb-help">' + 说明 + "</small>";
    } else if (node.组件) {
      html += '<div class="wb-empty">这个组件没有可以直接改的文字。它的标题这些在「参数」里改；放进去的内容在左边「页面结构」里展开后选中修改。</div>';
    } else {
      html += '<textarea id="pText" rows="3" disabled placeholder="这一块没有可以直接改的文字"></textarea><small class="wb-help">' +
        (node.标签 === "img" ? "图片没有文字。想改图片说明，到「参数」里改「图片说明」。"
          : node.标签 === "input" || node.标签 === "textarea" ? "输入框里显示的是提示文字或默认内容，到「参数」里改。"
          : node.标签 === "hr" ? "分隔线没有文字。"
          : node.标签 === "i" ? "图标没有文字，到「参数」里换图标。"
          : "这一块里没有直接写的文字；在左边「页面结构」里展开它，选中里面的文字来改。") + "</small>";
    }
    html += "</label>";
    if (tt) html += '<div class="wb-help" id="textCount" style="margin-top:4px">当前 ' + String(tt.node.文本 || "").length + " 个字</div>";
    html += "</section>";
    }
    if (数据) html += 数据编辑器HTML(数据);
    else if (node.组件 && 有数据规格(entry)) {
      /* 内容全在数据块里的组件，src 却指不到有效的块（手写错了、块被删了、还没配）：给一条路子当场新建，不让它停在报错状态 */
      var curSrc = String((node.属性 && node.属性.src) || "");
      html += '<section class="wb-card"><h3 class="wb-card__title">内容</h3><div class="wb-empty">' +
        "这个组件的内容放在页面的数据块里，" + (curSrc ? "现在写的 " + esc(curSrc) + " 在本页不存在。" : "还没有指定数据来源。") +
        '<div style="margin-top:8px"><button type="button" class="wb-btn" data-新建数据块>＋ 新建数据块并填写</button></div>' +
        '<p class="wb-help">也可以到「参数」页签，把数据来源指到本页已有的数据块。</p></div></section>';
    }
    host.innerHTML = html;
    var 新块钮 = host.querySelector("[data-新建数据块]");
    if (新块钮) 新块钮.addEventListener("click", function () { 新建数据块流程(node); });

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
  }

  /* ---------- 数据块编辑（2.3）：x-table / x-steps / x-desc / x-tabs 这类组件的内容在数据块里 ----------
     组件写 src="#数据块 id"，数据是页面里的 <script type="application/json" id="…">（不进节点树，建模 时记在 def.数据块）。
     按登记表里这个组件的 数据 规格（资源/套件/<标签>.json 的 数据.字段）画编辑器，没登记的字段按实际有的键也画出来：
       { columns, rows }   表格：每格一个输入框，行尾上移 / 下移 / 删行，下面加行；表头、键、列宽、对齐收在「列设置」里
       数组                列表：一项一张小卡片（上移 / 下移 / 删除），下面加一项
       对象                字段表
     每个控件带 data-数据路径（"rows.2.name"）；改了写回 def.数据块[id]，预览、保存、改动日志和别的改动走同一条路
     （差异 → 应用 → 记改动，见 资源/页面补丁.js 的 数据差异）。事件挂在 #tabContent 上统一处理，面板重画不用重绑 */
  function 是对象(v) { return !!v && typeof v === "object" && !Array.isArray(v); }
  function 数据块信息(node) {
    var src = node && node.属性 ? String(node.属性.src || "") : "";
    var m = /^#([\w\-.\u4e00-\u9fa5]+)$/.exec(src);
    if (!m || !def || !def.数据块 || !def.数据块[m[1]]) return null;
    var rec = def.数据块[m[1]], entry = 组件信息(node);
    return { id: m[1], 值: rec.错误 !== undefined ? undefined : rec.值, 错误: rec.错误 || "", 规格: entry && 是对象(entry.数据) ? entry.数据 : null };
  }
  /* 单元格的值里可以写 HTML（<span class="tag">待审批</span>）。给不懂代码的人只露文字：外面只包着一层标签、里面是纯文字的，
     输入框里只显示文字，改完原样包回去（标签、颜色不变）；更复杂的（里面还有标签）就显示整段，照原样改 */
  function 单层标签(v) { return typeof v === "string" ? /^<([a-z][\w-]*)(\s[^<>]*)?>([^<>]*)<\/\1>\s*$/i.exec(v.trim()) : null; }
  function 能只改文字(v) { return typeof v !== "string" || v.indexOf("<") < 0 || !!单层标签(v); }
  function 显示文字(v) { var m = 单层标签(v); return m ? m[3] : v === undefined || v === null ? "" : String(v); }
  function 写回文字(原, 文字) { var m = 单层标签(原); return m ? "<" + m[1] + (m[2] || "") + ">" + 文字 + "</" + m[1] + ">" : 文字; }
  /* 一个值的输入控件。延迟 = 改完（失焦 / 回车）才写回：键名这种边打边写会把别处带乱的用 */
  function 字段控件HTML(名, 值, 路, 规则, 延迟) {
    var r = 规范规则(规则 || {}), t = r.类型, 属 = ' data-数据路径="' + esc(路) + '"' + (延迟 ? ' data-数据延迟="1"' : "");
    if (t === "enum") {
      var opts = 选项列表(r), 有 = opts.some(function (o) { return o.值 === String(值); });
      return "<select" + 属 + ' data-数据类型="enum" aria-label="' + esc(名) + '">' +
        (值 === undefined || 值 === null || 值 === "" || !有 ? '<option value="">（不写）</option>' : "") +
        (值 !== undefined && 值 !== null && 值 !== "" && !有 ? '<option value="' + esc(值) + '" selected>' + esc(值) + "（当前值）</option>" : "") +
        opts.map(function (o) { return '<option value="' + esc(o.值) + '"' + (String(值) === o.值 ? " selected" : "") + ">" + esc(o.中文) + (o.中文 !== o.值 ? " · " + esc(o.值) : "") + "</option>"; }).join("") + "</select>";
    }
    if (t === "boolean") return '<label class="wb-switch"><input type="checkbox"' + 属 + ' data-数据类型="boolean"' + (值 === true ? " checked" : "") + ' aria-label="' + esc(名) + '"><span class="wb-switch__track"></span></label>';
    if (t === "number") return '<input type="number"' + 属 + ' data-数据类型="number" value="' + esc(值 === undefined || 值 === null ? "" : 值) + '" aria-label="' + esc(名) + '">';
    if (r.多行 || (typeof 值 === "object" && 值 !== null) || !能只改文字(值)) {
      return "<textarea" + 属 + ' rows="2" spellcheck="false" aria-label="' + esc(名) + '">' + esc(typeof 值 === "string" ? 值 : 值 === undefined || 值 === null ? "" : JSON.stringify(值)) + "</textarea>";
    }
    return '<input type="text"' + 属 + ' value="' + esc(显示文字(值)) + '"' + (单层标签(值) ? ' data-保标签="1"' : "") + ' aria-label="' + esc(名) + '">';
  }
  function 字段名(k, 规则) {
    var r = 规范规则(规则 || {});
    if (r.名称) return r.名称;
    if (r.说明 && r.说明.length <= 10 && r.说明.indexOf("；") < 0) return r.说明;
    return 参数中文(k, r);
  }
  function 字段说明(k, 规则) { var r = 规范规则(规则 || {}); return r.说明 && r.说明 !== 字段名(k, 规则) ? esc(r.说明) : ""; }
  /* 一行里带上标签的控件 */
  function 字段HTML(k, 值, 路, 规则, 延迟) {
    return '<label class="data-field" title="' + 字段说明(k, 规则) + '"><span>' + esc(字段名(k, 规则)) + (参数中文(k, 规范规则(规则 || {})) !== k ? ' <small class="raw">' + esc(k) + "</small>" : "") + "</span>" + 字段控件HTML(字段名(k, 规则), 值, 路, 规则, 延迟) + "</label>";
  }
  function 项操作HTML(数组路, i, 长, 动词) {
    var 属 = ' data-数组="' + esc(数组路) + '" data-下标="' + i + '"';
    return '<button type="button" class="icon-btn" data-数据操作="上移"' + 属 + ' title="上移"' + (i === 0 ? " disabled" : "") + ">" + 图标("up", 13) + "</button>" +
      '<button type="button" class="icon-btn" data-数据操作="下移"' + 属 + ' title="下移"' + (i === 长 - 1 ? " disabled" : "") + ">" + 图标("down", 13) + "</button>" +
      '<button type="button" class="icon-btn" data-数据操作="删项"' + 属 + ' title="删掉这一' + (动词 || "项") + '" aria-label="删掉这一' + (动词 || "项") + '">' + 图标("trash", 13) + "</button>";
  }
  /* 数组：一项一张卡片。数组路 是这个数组在数据里的路径（根数组是空串），字段表 是规格里给每一项的字段 */
  function 列表HTML(数组, 数组路, 字段表, 名) {
    var h = '<div class="data-items">';
    if (!数组.length) h += '<div class="wb-empty">还没有' + esc(名) + '。点下面加一个。</div>';
    数组.forEach(function (项, i) {
      var 项路 = (数组路 ? 数组路 + "." : "") + i;
      h += '<div class="data-item" data-项="' + esc(项路) + '"><div class="data-item__head"><b>' + esc(名) + " " + (i + 1) + '</b><span class="data-item__ops">' + 项操作HTML(数组路, i, 数组.length, 名) + "</span></div>" + 项内容HTML(项, 项路, 字段表) + "</div>";
    });
    return h + "</div>" + '<button type="button" class="wb-btn wb-btn--sm" data-数据操作="加项" data-数组="' + esc(数组路) + '">＋ 加一个' + esc(名) + "</button>";
  }
  function 项内容HTML(项, 项路, 字段表) {
    if (!是对象(项) && !Array.isArray(项)) return '<div class="data-fields">' + 字段HTML("内容", 项, 项路, 字段表.值 || null) + "</div>";
    var 键 = [];
    Object.keys(字段表 || {}).forEach(function (k) { if (!(k in 项)) 键.push([k, undefined]); else 键.push([k, 项[k]]); });
    Object.keys(项).forEach(function (k) { if (!字段表 || !(k in 字段表)) 键.push([k, 项[k]]); });
    var 子路 = function (k) { return 项路 ? 项路 + "." + k : String(k); };
    return '<div class="data-fields">' + 键.map(function (p) {
      var k = p[0], v = p[1], r = (字段表 || {})[k];
      if (Array.isArray(v)) return '<div class="data-nested"><span class="data-field__名">' + esc(字段名(k, r)) + "</span>" + 列表HTML(v, 子路(k), 规范规则(r).字段 || {}, 字段名(k, r)) + "</div>";
      if (是对象(v)) return '<div class="data-nested"><span class="data-field__名">' + esc(字段名(k, r)) + "</span>" + 项内容HTML(v, 子路(k), 规范规则(r).字段 || {}) + "</div>";
      return 字段HTML(k, v, 子路(k), r);
    }).join("") + "</div>";
  }
  /* 表格 { columns, rows }：rows 的每一项是对象，键就是 columns 里的 key，所以列定义就是它的字段表 */
  function 表格HTML(数据, 名) {
    var 值 = 数据.值, 列 = Array.isArray(值.columns) ? 值.columns : [], 行 = Array.isArray(值.rows) ? 值.rows : [];
    var h = '<div class="data-grid-wrap"><table class="data-grid"><thead><tr><th class="data-grid__num">#</th>' +
      列.map(function (c) { return "<th>" + esc(显示文字(c && c.title) || (c && c.key) || "（未命名的列）") + "</th>"; }).join("") + '<th class="data-grid__ops">行</th></tr></thead><tbody>';
    if (!行.length) h += '<tr><td class="data-grid__empty" colspan="' + (列.length + 2) + '">还没有数据行，点下面「加一行」。</td></tr>';
    行.forEach(function (r, ri) {
      h += '<tr data-行="' + ri + '"><td class="data-grid__num">' + (ri + 1) + "</td>";
      列.forEach(function (c) {
        var k = c && c.key !== undefined && c.key !== null ? String(c.key) : "";
        h += "<td>" + (k ? 字段控件HTML(显示文字(c.title) || k, 是对象(r) ? r[k] : undefined, "rows." + ri + "." + k, null) : '<span class="wb-help">这一列没有「键」</span>') + "</td>";
      });
      h += '<td class="data-grid__ops"><span class="data-item__ops">' + 项操作HTML("rows", ri, 行.length, "行") + "</span></td></tr>";
    });
    h += "</tbody></table></div>";
    h += '<div class="data-foot"><button type="button" class="wb-btn wb-btn--sm" data-数据操作="加行">＋ 加一行</button><span class="wb-help">' + 行.length + " 行 · " + 列.length + " 列</span></div>";
    h += '<details class="wb-details data-cols-box"><summary>列设置（表头文字、对应键、列宽、对齐）</summary><div class="data-cols">';
    列.forEach(function (c, i) {
      h += '<div class="data-col">' + 字段HTML("表头", c && c.title, "columns." + i + ".title", { 类型: "string" }) +
        字段HTML("键", c && c.key, "columns." + i + ".key", { 类型: "string", 说明: "行里对应的是哪个键；改了它，各行里的键跟着改" }, true) +
        字段HTML("列宽", c && c.width, "columns." + i + ".width", { 类型: "number" }) +
        字段HTML("对齐", c && c.align, "columns." + i + ".align", { 类型: "enum", 选项: ["left", "center", "right"] }) +
        '<button type="button" class="icon-btn data-col__del" data-数据操作="删列" data-下标="' + i + '" title="删掉这一列（各行里对应的值一起删）" aria-label="删掉这一列">' + 图标("trash", 13) + "</button></div>";
    });
    h += "</div>" + '<button type="button" class="text-btn" data-数据操作="加列">＋ 加一列</button></details>';
    /* columns / rows 之外的顶层字段（别的组件可能带着）也列出来 */
    var 其它 = Object.keys(值).filter(function (k) { return k !== "columns" && k !== "rows"; });
    if (其它.length) h += '<div class="data-fields" style="margin-top:10px">' + 其它.map(function (k) { return 字段HTML(k, 值[k], k, (数据.规格 && 数据.规格.字段 && 数据.规格.字段[k]) || null); }).join("") + "</div>";
    return h;
  }
  function 数据编辑器HTML(数据) {
    var h = '<section class="wb-card" id="dataEditor"><h3 class="wb-card__title">' + (数据.错误 ? "数据块" : "内容") + ' <span class="raw">数据块 #' + esc(数据.id) + "</span></h3>";
    if (数据.错误) return h + '<div class="wb-error">这个数据块读不出来，暂时不能在这里改：' + esc(数据.错误) + "</div></section>";
    var 值 = 数据.值, 规格 = 数据.规格 || {}, 字段表 = 是对象(规格.字段) ? 规格.字段 : {};
    h += '<p class="wb-help">点画面里的哪一格，这里就对到哪一格；改完画面马上更新。</p>';
    if (是对象(值) && Array.isArray(值.columns)) h += 表格HTML(数据, "行");
    else if (Array.isArray(值)) h += 列表HTML(值, "", 字段表, "项");
    else if (是对象(值)) h += 项内容HTML(值, "", 字段表);
    else h += '<div class="wb-empty">这个数据块的内容不是表格 / 列表 / 字段，暂时不能在这里改。</div>';
    return h + "</section>";
  }

  /* ---------- 数据块的「新建」（2.3 补）：需要 src 的组件当场配一份内容，不用先去页面文件里造 ----------
     需要 src 的组件 = 套件里带「数据」规格的（x-table / x-steps / x-tabs 的 src 必填；x-desc 的可省，也能新建）。
     「参数」里 src 的控件是下拉：本页已有的数据块（带简介）＋「＋ 新建数据块」＋「手写 #id」；新建：起一个
     不重复的中文名 → 按套件「数据」规格生成起步内容 → 写进 def.数据块、组件 src="#名字" → 切到「内容」把
     焦点落在第一格。拖进 / 点添加这类组件时自动配一份（不弹框），一进来就不是体检报错的状态。保存时整块
     写进文件（差异 出 数据块新增，见 资源/页面补丁.js），改动日志记一条「新增」（标识 数据块:名字）。 */
  function 有数据规格(entry) { return !!(entry && 是对象(entry.数据)); }
  function 必须有数据块(node) {
    var entry = 组件信息(node);
    var r = entry && entry.属性规则 && entry.属性规则.src ? 规范规则(entry.属性规则.src) : null;
    return !!(r && r.必填);
  }
  /* 下拉里给每个块的一句话简介：表格 X 行 / 列表 X 项 / 字段 N 个 */
  function 数据块简介(值) {
    if (Array.isArray(值)) return "列表 " + 值.length + " 项";
    if (是对象(值) && Array.isArray(值.columns)) return "表格 " + (Array.isArray(值.rows) ? 值.rows.length : 0) + " 行";
    if (是对象(值)) return "字段 " + Object.keys(值).length + " 个";
    return "内容";
  }
  function 数据块选项() {
    var out = [];
    if (def && def.数据块) Object.keys(def.数据块).forEach(function (id) {
      var rec = def.数据块[id];
      out.push({ 值: "#" + id, 中文: id + " · " + (rec.错误 !== undefined ? "读不出来" : 数据块简介(rec.值)) });
    });
    return out;
  }
  /* 数据块的名字就是组件 src 里的 id（#名字），只能用中文、字母、数字、下划线、短横线和点。
     自动起名和手动起名共用这两把尺子：规范块名 把不合法的字符（空格、斜杠这类）剔掉，块名合法 给手动输入把关 */
  function 规范块名(名字) { return trim(名字).replace(/[^\w\-.\u4e00-\u9fa5]+/g, ""); }
  function 块名合法(名字) { return /^[\w\-.\u4e00-\u9fa5]+$/.test(trim(名字)); }
  /* 默认名：组件的中文描述当基名（备注本身是中文就用备注），页面里重了就在后面拼 2、3…。
     基名按标点取第一段（描述「步骤条 / 审批进度。」→「步骤条」），再剔掉剩下的不合法字符，保证出来就能当 src 用 */
  function 生成数据块名(node, entry) {
    var 备注 = node && node.备注 ? String(node.备注).trim() : "";
    var 描述 = entry && entry.描述 ? String(entry.描述) : "";
    var 基 = 规范块名((/[\u4e00-\u9fa5]/.test(备注) ? 备注 : 描述).split(/[：:，,。；;（(\/]/)[0]);
    if (!基) 基 = "数据";
    if (基.indexOf("数据") < 0) 基 += "数据";
    if (!def || !def.数据块 || !def.数据块[基]) return 基;
    var i = 2;
    while (def.数据块[基 + i]) i += 1;
    return 基 + i;
  }
  /* 按套件「数据」规格生成一份起步内容：表格给两列 + 一行空格子；数组给一项；字段表给一组空格子。
     只有规格里标了 string 的字段给空串（新项），别的不写——组件按自己的默认显示 */
  function 起步数据(entry) {
    var 规 = entry && 是对象(entry.数据) ? entry.数据 : null;
    var 字段表 = 规 && 是对象(规.字段) ? 规.字段 : {};
    if (是对象(字段表.columns) && 是对象(字段表.rows)) {
      return { columns: [{ title: "名称", key: "name" }, { title: "说明", key: "desc" }], rows: [{ name: "", desc: "" }] };
    }
    if (规 && String(规.类型) === "数组") return [新项(字段表)];
    if (Object.keys(字段表).length) return 新项(字段表);
    return {};
  }
  /* 新块的第一个可改的格子（数据路径）：新建完把焦点落到它上面，直接就能填 */
  function 起步首格(值) {
    if (是对象(值) && Array.isArray(值.columns) && Array.isArray(值.rows) && 值.rows.length && 值.columns.length && 值.columns[0] && 值.columns[0].key) return "rows.0." + 值.columns[0].key;
    if (Array.isArray(值) && 值.length) {
      if (是对象(值[0])) { var k = Object.keys(值[0])[0]; return k ? "0." + k : "0"; }
      return "0";
    }
    if (是对象(值)) return Object.keys(值)[0] || "";
    return "";
  }
  /* 拖进 / 点添加时给组件自动配一份新数据块（不弹框，名字取不重复的）；返回 null 表示不用配 */
  function 自动配数据块(node) {
    if (!def) return null;
    var entry = 组件信息(node);
    if (!entry || !有数据规格(entry) || !必须有数据块(node)) return null;
    var cur = node.属性 && node.属性.src ? String(node.属性.src) : "";
    if (/^#/.test(cur)) return null;
    var 名字 = 生成数据块名(node, entry), 值 = 起步数据(entry);
    if (!def.数据块) def.数据块 = {};
    def.数据块[名字] = { 值: 值 };
    node.属性 = node.属性 || {};
    node.属性.src = "#" + 名字;
    return { 名字: 名字, 值: 值 };
  }
  /* 新块跟着组件放进画面以后：面板切到这块（放入 只换选中、不切面板可见性，这里补上）、「内容」的编辑器
     焦点落到第一格；体检重跑一遍——src 是刚补上的，别把「缺少必填参数 src」的旧错误留在面板里 */
  function 落到内容格(node) {
    if (!selected || selected.node !== node || currentTab !== "content") return;
    var 信息 = 数据块信息(node);
    if (!信息 || 信息.值 === undefined) return;
    var 首 = 起步首格(信息.值);
    if (!首) return;
    selected.内部 = 首;
    selected.待聚焦 = true;
    renderInspector();
    renderLint();
    say("已自动配上数据块「" + 信息.id + "」：在「内容」里直接填，保存时写进文件");
  }
  /* 「＋ 新建数据块」：起名（默认不重复，可改）→ 按套件规格生成起步内容 → 写进 def.数据块、src 指过去 → 切「内容」直接填 */
  function 新建数据块流程(node) {
    if (!def || !selected || selected.node !== node) return;
    var entry = 组件信息(node);
    T.对话框({
      标题: "新建数据块",
      说明: "数据块是页面里放重复内容的地方（表格的行、步骤名这些），组件用 src=\"#名字\" 引用它；保存时会整段写进页面文件。",
      输入: {
        标签: "数据块名称（组件的 src 写 #名称）", 值: 生成数据块名(node, entry), 提示: "例如：申请列表", 最大长度: 40,
        校验: function (v) {
          var s = trim(v);
          if (!s) return "先给数据块起个名字";
          if (!块名合法(s)) return "名称只能用中文、字母、数字、下划线、短横线和点";
          if (def.数据块 && def.数据块[s]) return "已经有同名数据块了，换一个名字";
          return "";
        }
      },
      确定文字: "创建并填写"
    }).then(function (名字) {
      if (名字 === null) { renderTabPanel(); return; }
      var s = trim(名字);
      remember(true);
      if (!def.数据块) def.数据块 = {};
      var 值 = 起步数据(entry);
      def.数据块[s] = { 值: 值 };
      写参数(node, "src", "#" + s);
      currentTab = "content";
      selected.内部 = 起步首格(值) || null;
      selected.待聚焦 = !!selected.内部;
      afterEdit({ inspector: true });
      toast("已新建数据块「" + s + "」，直接在「内容」里填", "ok");
    });
  }
  /* src 的下拉选项：本页已有的块（带简介）＋ 新建 ＋ 手写；现在写的值对不上已有块时先原样列出来，不至于一打开就被改掉 */
  function src下拉选项(node, rule) {
    var cur = String((node.属性 && node.属性.src) || "");
    var opts = [];
    if (!rule.必填) opts.push(T.下拉选项("", "不引用数据块", ""));
    数据块选项().forEach(function (b) { opts.push(T.下拉选项(b.值, b.中文, b.值)); });
    if (cur && !opts.some(function (o) { return o.值 === cur; })) opts.unshift(T.下拉选项(cur, cur + "（本页没有这个数据块）", cur));
    opts.push(T.下拉选项("__新__", "＋ 新建数据块", "新建"));
    opts.push(T.下拉选项("__写__", "手写 #id…", "手写"));
    return opts;
  }
  function 更新src值行(card, node, rule) {
    var line = card.querySelector(".prop-value");
    if (line) line.innerHTML = 值行HTML("src", rule, 取参数(node, "src", rule));
  }
  function src卡片HTML(node, rule) {
    var info = 取参数(node, "src", rule);
    return '<div class="prop-card" data-src-card data-prop-key="src">' +
      '<div class="prop-card__head"><div><div class="prop-card__title">数据来源' + (rule.必填 ? ' <span class="badge badge--danger">必填</span>' : "") + ' <span class="badge">数据块</span></div>' +
      '<span class="prop-card__raw">参数名 · src</span></div>' +
      '<button type="button" class="text-btn" data-src-换写法 hidden title="不用手写，回到下拉选">改用下拉</button></div>' +
      '<div class="prop-control"><select data-ctl="src-select" aria-label="数据来源"></select></div>' +
      '<p class="prop-card__help">这个组件的内容（表格的行、步骤名）放在页面的数据块里：选一个本页已有的，或新建一份直接填。</p>' +
      '<div class="prop-value">' + 值行HTML("src", rule, info) + "</div></div>";
  }
  function 绑定src卡片(card, node, rule) {
    var sel = card.querySelector('[data-ctl="src-select"]');
    var 换写法 = card.querySelector("[data-src-换写法]");
    if (sel && 换写法) 换写法.addEventListener("click", function () { afterEdit({ inspector: true }); });   /* 重画整个面板：回到下拉视图（手写视图那一次不重复绑，按钮没被换掉） */
    if (!sel) {
      /* 手写视图：prop-control 里是文本框。input 只写值不重画（不丢焦点），面板重画后值对得上已有块就回到下拉 */
      var ip = card.querySelector('[data-ctl="src-text"]');
      if (!ip) return;
      ip.addEventListener("focus", function () { ip._hist = false; });
      ip.addEventListener("input", function () {
        if (!ip._hist) { remember(true); ip._hist = true; }
        写参数(node, "src", trim(ip.value));
        更新src值行(card, node, rule);
        afterEdit({ noInspector: true });
      });
      return;
    }
    T.填下拉(sel, src下拉选项(node, rule), String((node.属性 && node.属性.src) || ""), "（文件里现在写的）");
    sel.addEventListener("change", function () {
      var v = sel.value;
      if (v === "__新__") { 新建数据块流程(node); return; }
      if (v === "__写__") {
        var box = card.querySelector(".prop-control");
        var cur = String((node.属性 && node.属性.src) || "");
        box.innerHTML = '<input type="text" data-ctl="src-text" value="' + esc(cur) + '" placeholder="#数据块的 id，例如 #成员数据" autocomplete="off">' +
          '<small class="wb-help">直接写数据块的 id（# 开头）。写成本页已有的块，「内容」页签就会出现编辑器。</small>';
        if (换写法) 换写法.hidden = false;
        绑定src卡片(card, node, rule);
        var ip2 = card.querySelector('[data-ctl="src-text"]');
        if (ip2) setTimeout(function () { ip2.focus(); }, 40);
        return;
      }
      remember(true);
      写参数(node, "src", v);
      afterEdit({ inspector: true });
      say(v ? "数据来源已指向 " + v + "（保存后生效）" : "已去掉数据来源（保存后生效）");
    });
  }

  /* ---------- 数据块的写回 ---------- */
  function 路径段(路) { return String(路).split("."); }
  function 写数据(id, 路, 值) {
    var 块 = def && def.数据块 && def.数据块[id];
    if (!块 || 块.错误 !== undefined) return;
    var 段 = 路径段(路), 容 = 块.值;
    for (var i = 0; i < 段.length - 1; i += 1) {
      var s = 段[i], 下 = 容;
      if (Array.isArray(容)) 下 = 容[Number(s)];
      else if (是对象(容)) 下 = 容[s];
      if (!下 || typeof 下 !== "object") return;
      容 = 下;
    }
    var 末 = 段[段.length - 1];
    if (Array.isArray(容)) 容[Number(末)] = 值;
    else if (是对象(容)) {
      if (值 === undefined) delete 容[末]; else 容[末] = 值;
    }
  }
  function 读数据(id, 路) {
    var 块 = def && def.数据块 && def.数据块[id];
    if (!块 || 块.错误 !== undefined) return undefined;
    var v = 块.值, 段 = 路径段(路);
    for (var i = 0; i < 段.length; i += 1) {
      if (v === null || v === undefined) return undefined;
      if (Array.isArray(v)) { var k = Number(段[i]); if (!(k >= 0 && k < v.length)) return undefined; v = v[k]; }
      else if (是对象(v)) { if (!(段[i] in v)) return undefined; v = v[段[i]]; }
      else return undefined;
    }
    return v;
  }
  /* 新加的一项：规格里是文字的字段给空串，其余不写（组件按默认显示） */
  function 新项(字段表) {
    var 项 = {};
    Object.keys(字段表 || {}).forEach(function (k) { if (规范规则(字段表[k]).类型 === "string") 项[k] = ""; });
    return 项;
  }
  /* 控件里的文字 → 数据值 */
  function 控件值(ctl, 原) {
    var t = ctl.getAttribute("data-数据类型");
    if (t === "boolean") return ctl.checked;
    if (t === "number") { var n = Number(ctl.value); return String(ctl.value).trim() === "" ? "" : isFinite(n) ? n : ctl.value; }
    if (ctl.tagName === "TEXTAREA" && (typeof 原 === "object" && 原 !== null)) { try { return JSON.parse(ctl.value); } catch (err) { return 原; } }
    if (ctl.tagName === "TEXTAREA" && !能只改文字(ctl.value)) return ctl.value;
    return ctl.hasAttribute("data-保标签") ? 写回文字(原, ctl.value) : ctl.value;
  }
  function 数据输入(e, 收尾) {
    var ctl = e.target.closest ? e.target.closest("[data-数据路径]") : null;
    if (!ctl || !selected) return;
    var 信息 = 数据块信息(selected.node);
    if (!信息 || 信息.值 === undefined) return;
    var 路 = ctl.getAttribute("data-数据路径"), 延迟 = ctl.hasAttribute("data-数据延迟"), 类型 = ctl.getAttribute("data-数据类型") || "";
    if (延迟 && !收尾) return;                                     /* 延迟的只认收尾 */
    /* 边打边写的控件：change 是 input 之后再来一次，不用重算；下拉（美化下拉只发 change）和开关例外 */
    if (!延迟 && 收尾 && ctl.tagName !== "SELECT" && ctl.type !== "checkbox") return;
    var 原 = 读数据(信息.id, 路);
    var 值 = 控件值(ctl, 原);
    if ((类型 === "enum" || 类型 === "number") && 值 === "") 值 = undefined;   /* 「不写」：把这个键去掉，不留空串 */
    if (JSON.stringify(值) === JSON.stringify(原)) return;
    if (ctl._hist !== true) { remember(true); ctl._hist = true; }
    if (!延迟) ctl.addEventListener("blur", function 清() { ctl._hist = false; }, { once: true });
    写数据(信息.id, 路, 值);
    /* 列的「键」改了：各行里对应的键跟着改，数据不断档 */
    var mk = /^columns\.(\d+)\.key$/.exec(路);
    if (mk && 收尾 && 是对象(信息.值) && Array.isArray(信息.值.rows) && typeof 原 === "string" && typeof 值 === "string" && 值) {
      信息.值.rows.forEach(function (r) { if (是对象(r) && 原 in r) { r[值] = r[原]; delete r[原]; } });
      selected.待聚焦 = true; selected.内部 = 路;
      afterEdit({ inspector: true });
      return;
    }
    afterEdit({ noInspector: true });
  }
  function 数据操作(e) {
    var btn = e.target.closest ? e.target.closest("[data-数据操作]") : null;
    if (!btn || btn.disabled || !selected) return;
    var 信息 = 数据块信息(selected.node);
    if (!信息 || 信息.值 === undefined) return;
    var op = btn.getAttribute("data-数据操作"), 路 = btn.getAttribute("数据-数组") || "", i = Number(btn.getAttribute("数据-下标"));
    var 块 = 信息.值, 表 = 路径段(路).reduce(function (v, s) { return v === undefined ? v : Array.isArray(v) ? v[Number(s)] : v[s]; }, 块);
    var 目标 = "";
    if (op === "加行" && 是对象(块) && Array.isArray(块.rows)) {
      块.rows.push(新项按列(块.columns || []));
      目标 = "rows." + (块.rows.length - 1);
    } else if (op === "加列" && 是对象(块) && Array.isArray(块.columns)) {
      var 用 = {}, n = 块.columns.length + 1, 键 = "col" + n;
      (块.columns || []).forEach(function (c) { if (c && c.key !== undefined) 用[String(c.key)] = true; });
      while (用[键]) { n += 1; 键 = "col" + n; }
      块.columns.push({ title: "新列", key: 键 });
      目标 = "columns." + (块.columns.length - 1) + ".title";
    } else if (!Array.isArray(表)) return;
    else if (op === "上移" && i > 0) { 表.splice(i - 1, 0, 表.splice(i, 1)[0]); 目标 = 项路径(路, i - 1); }
    else if (op === "下移" && i < 表.length - 1) { 表.splice(i + 1, 0, 表.splice(i, 1)[0]); 目标 = 项路径(路, i + 1); }
    else if (op === "删项") { 表.splice(i, 1); 目标 = 表.length ? 项路径(路, Math.min(i, 表.length - 1)) : ""; }
    else if (op === "加项") { 表.push(新项(规格字段(信息, 路))); 目标 = 项路径(路, 表.length - 1); }
    else if (op === "删列" && 是对象(块) && Array.isArray(块.columns)) {
      var 键2 = (块.columns[i] || {}).key;
      块.columns.splice(i, 1);
      if (键2 !== undefined && 键2 !== null) (块.rows || []).forEach(function (r) { if (是对象(r)) delete r[键2]; });
      目标 = 块.columns.length ? "columns." + Math.min(i, 块.columns.length - 1) + ".title" : "";
    } else return;
    remember(true);
    selected.内部 = 目标 || null;
    selected.待聚焦 = !!目标;
    afterEdit({ inspector: true });
  }
  /* 规格里某个数组的每一项有哪些字段（规格.字段 一路按 数据.字段 往下找；数组段是下标，不改变当前的字段表） */
  function 规格字段(信息, 路) {
    var 表 = 信息.规格 && 是对象(信息.规格.字段) ? 信息.规格.字段 : {};
    路径段(路).forEach(function (s) { if (表[s]) 表 = 规范规则(表[s]).字段 || {}; else if (!/^\d+$/.test(s)) 表 = {}; });
    return 表;
  }
  /* 表格新行：每个列键给空串 */
  function 新项按列(列) {
    var 项 = {};
    列.forEach(function (c) { if (c && c.key !== undefined && c.key !== null) 项[String(c.key)] = ""; });
    return 项;
  }
  /* 数组里第 i 项的路径（表格行是 rows.i） */
  function 项路径(数组路, i) { return (数组路 ? 数组路 + "." : "") + i; }
  /* 面板画好以后对到 selected.内部 那一项（点画面里的某一格、加了一行）：滚到可见、给焦点、闪一下。
     内部 是 "@参数名" 时找参数卡片（data-prop-key），是数据路径时找那个控件；路径只到某一项（加了一行）就找它里面第一个 */
  function 聚焦内部() {
    if (!selected || !selected.待聚焦 || !selected.内部) return;
    selected.待聚焦 = false;
    var 内 = selected.内部, host = $("tabContent"), 目标 = null;
    function 选(选择器) { try { return host.querySelector(选择器); } catch (err) { return null; } }
    if (内.charAt(0) === "@") {
      var 卡 = 选('[data-prop-key="' + 内.slice(1).replace(/"/g, '\\"') + '"]');
      目标 = 卡 ? (卡.querySelector(".prop-pill.active, [data-ctl]") || 卡) : null;
    } else {
      目标 = 选('[data-数据路径="' + 内.replace(/"/g, '\\"') + '"]');
      if (!目标) {
        var 项 = 选('[data-项="' + 内.replace(/"/g, '\\"') + '"]') || 选('[data-行="' + 内.replace(/^rows\./, "") + '"]');
        目标 = 项 ? 项.querySelector("[data-数据路径]") : null;
      }
    }
    if (!目标) return;
    if (目标.scrollIntoView) 目标.scrollIntoView({ block: "center" });
    var 可聚焦 = 目标.matches && 目标.matches("select") && 目标.parentNode ? (目标.parentNode.querySelector(".wb-select__btn") || 目标) : 目标;
    try { 可聚焦.focus({ preventScroll: true }); } catch (err) { 可聚焦.focus(); }
    可聚焦.classList.add("is-target");
    setTimeout(function () { 可聚焦.classList.remove("is-target"); }, 1800);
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
      /* 字号只用套件令牌里的几档（令牌.css 的 --font-*），拼页面改完不会因为写死字号被体检警告 */
      { key: "font-size", 名: "字号", 类型: "select", 选项: [["", "默认"], ["12px", "小字"], ["14px", "正文"], ["16px", "稍大"], ["18px", "大"], ["20px", "标题"], ["24px", "大标题"], ["30px", "特大"]] },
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
            html += '<button type="button" class="seg__btn' + ((cur || "") === o[0] ? " active" : "") + '" data-val="' + esc(o[0]) + '" title="' + esc(it.key + ": " + (o[0] || "默认")) + '">' + esc(o[1]) + "</button>";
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
    var 映射 = { string: "string", text: "string", 文本: "string", 文字: "string", enum: "enum", select: "enum", 单选: "enum", 枚举: "enum", boolean: "boolean", bool: "boolean", switch: "boolean", 开关: "boolean", 布尔: "boolean", number: "number", int: "number", float: "number", 数字: "number", 数值: "number", color: "color", 颜色: "color", json: "json", object: "json", array: "json", 对象: "json" };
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
  /* 文件里的真实写法：页面是 HTML，就是属性写法 */
  function 原始写法(key, val) {
    var s = String(val === undefined || val === null ? "" : val);
    if (s.length > 70) s = s.slice(0, 67) + "…";
    return key + '="' + s.replace(/&/g, "&amp;").replace(/"/g, "&quot;") + '"';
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
    return '<div class="prop-card" data-prop-card="' + idx + '" data-prop-key="' + esc(key) + '">' +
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
      add("data-go", "点击后去哪一页", "route", { 说明: "从 页面清单.js 里选一个目标页；留空就不跳转。写进文件的是 data-go 里的目标页名（页面文件名去扩展名）。" });
      add("data-params", "跳转时附带的参数", "text", { 占位: "例如：scene=done", 说明: "接在目标地址后面的参数，一般不用填。" });
      add("data-open", "点击后打开浮层", "open", { 说明: "选页面上某个元素的编号（id），点了就打开它。浮层一般带 data-state。" });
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
  /* 跳转目标（2.3）：页面清单.js 里的每一页。写进文件的是页名（文件名去扩展名），下拉里显示卡片上的名称。
     清单外的页名（手写进文件的）由 填下拉 补一条「文件里现在写着的值」，不至于一打开就被改掉。
     还没升级、仍在用路由表的老项目（window.路由 有条目）：照旧列动作名，运行 upgrade 后换成页名 */
  function 跳转目标表() {
    var list = [], 见过 = {};
    var routes = window.路由 && typeof window.路由 === "object" ? window.路由 : null;
    if (routes && Object.keys(routes).length) {
      Object.keys(routes).forEach(function (k) { list.push({ 页名: k, 名称: String((routes[k] && routes[k].文字) || k), 文件: String((routes[k] && routes[k].到) || ""), 按名称: false }); });
      return list;
    }
    var 框们 = (window.画布清单 && window.画布清单.流程框) || [];
    框们.forEach(function (f) {
      ((f && f.页面) || []).forEach(function (p) {
        if (!p || !p.文件) return;
        var 页名 = T.文件基名(p.文件);
        if (见过[页名]) return;
        见过[页名] = true;
        list.push({ 页名: 页名, 名称: String(p.名称 || "").trim(), 文件: String(p.文件), 按名称: true });
      });
    });
    return list;
  }
  function 跳转目标集合() {
    var set = new Set();
    跳转目标表().forEach(function (x) { set.add(x.页名); if (x.按名称 && x.名称) set.add(x.名称); });
    return set;
  }
  function 浮层选项() {
    var ids = [], seen = {};
    function 路径文字(np) { return (np || []).map(function (s) { return s[0] === "子级" ? "第 " + (s[1] + 1) + " 项" : String(s[0]); }).join(" › "); }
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
    if (def) 收(def.根, "");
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
    if (field.类型 === "route") return [T.下拉选项("", "不跳转")].concat(跳转目标表().map(function (x) {
      return T.下拉选项(x.页名, x.名称 && x.名称 !== x.页名 ? x.名称 + " · " + x.页名 : x.页名, x.页名, x.文件);
    }));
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
    return "写进文件：<b>" + esc(field.key + '="' + shown.replace(/&/g, "&amp;").replace(/"/g, "&quot;") + '"') + "</b>";
  }
  function 元素卡片HTML(field, node) {
    var attrs = node.属性 || {}, own = Object.prototype.hasOwnProperty.call(attrs, field.key) && attrs[field.key] !== undefined && attrs[field.key] !== "";
    var val = own ? String(attrs[field.key]) : "";
    return '<div class="prop-card" data-ctx-card data-prop-key="' + esc(field.key) + '">' +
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
  /* ---------- 参数 tab：外壳菜单卡（x-shell，2.3） ----------
     菜单默认所有页面共用，配置在 原型/组件/公共/菜单.js 的 window.外壳 里；过去「参数」里 menu 只是一个 JSON
     文本框，模板自带的两项示例菜单没有任何地方能改。现在菜单卡直接改：一行一项（图标下拉 / 菜单名 / 跳转下拉，
     行尾上移 / 下移 / 删除，底部加一项），没有菜单就只有「还没有菜单，加一项」，不塞任何预置项。
     卡顶选范围——「所有页面共用（菜单.js）」走本地服务 save-shell-menu 存回文件（带令牌、原文比对 409、
     只换 window.外壳 里的 menu 数组和 title 字面量，注释、缩进原样保留；没有 菜单.js 就按模板的写法新建）；
     「只给这一页（menu 属性）」写成 x-shell 的 menu 属性（和手写一样的 JSON 数组），走现有的属性写回 / 保存 /
     改动日志，删光就删掉属性。active 的当前高亮项也改成下拉，选项是当前生效菜单里各项的 title，可以「不写」。
     保存共用菜单后预览要重新载入（菜单.js 改了，预览里的外壳菜单才会变）。 */

  /* 菜单.js 读成数据（不执行文件内容）。原文留着给 save-shell-menu 做原文比对（别处改过 409） */
  function 载入外壳菜单() {
    var token = ++外壳菜单请求;
    外壳菜单 = { 状态: "载入中", 原文: "", title: "", 菜单: [], 错误: "" };
    return window.fetch("../原型/组件/公共/菜单.js", { cache: "no-store" }).then(function (r) {
      if (token !== 外壳菜单请求) return null;
      if (r.status === 404) { 外壳菜单 = { 状态: "没有", 原文: "", title: "", 菜单: [], 错误: "" }; return null; }
      if (!r.ok) throw new Error("读不到 菜单.js（" + r.status + "）");
      return r.text();
    }).then(function (text) {
      if (token !== 外壳菜单请求 || text === null) return;
      var got = window.JS对象 ? window.JS对象.读取(text, "外壳") : { ok: false, 错误: "缺 资源/JS对象.js" };
      if (!got.ok || !got.值 || typeof got.值 !== "object" || Array.isArray(got.值)) {
        外壳菜单 = { 状态: "读不出", 原文: text, title: "", 菜单: [], 错误: got.错误 || "菜单.js 里没有 window.外壳 = { … }" };
        return;
      }
      外壳菜单 = { 状态: "读到", 原文: text, title: String(got.值.title === undefined || got.值.title === null ? "" : got.值.title), 菜单: Array.isArray(got.值.menu) ? got.值.menu : [], 错误: "" };
    }).catch(function (err) {
      if (token !== 外壳菜单请求) return;
      外壳菜单 = { 状态: "读不出", 原文: "", title: "", 菜单: [], 错误: err && err.message ? err.message : String(err) };
    });
  }
  /* 一项菜单的规整写法：icon / title / go 是空的就不写这个键，其余键（手写进去的备注这类）原样带着 */
  function 整菜单项(m) {
    var out = {};
    ["icon", "title", "go"].forEach(function (k) {
      var v = m ? m[k] : undefined;
      if (v !== undefined && v !== null && String(v) !== "") out[k] = String(v);
    });
    if (m && typeof m === "object") Object.keys(m).forEach(function (k) { if (!(k in out)) out[k] = m[k]; });
    return out;
  }
  /* 这一页现在生效的菜单：写了 menu 属性就是它（只给这一页），否则是 菜单.js 里的共用菜单 */
  function 生效菜单项(node) {
    var attr = node.属性 && typeof node.属性.menu === "string" ? trim(node.属性.menu) : "";
    if (attr !== "") {
      try { var a = JSON.parse(attr); if (Array.isArray(a)) return a; } catch (err) { /* 写法坏了：下拉里就没有 */ }
      return [];
    }
    return 外壳菜单.菜单 || [];
  }
  function 页面attr菜单(node) {
    var attr = node.属性 && typeof node.属性.menu === "string" ? node.属性.menu : "";
    if (trim(attr) === "") return null;
    try { var a = JSON.parse(attr); return Array.isArray(a) ? a : []; } catch (err) { return []; }
  }
  function 菜单草稿初值(node) {
    var 页 = 页面attr菜单(node);
    if (页) return { 范围: "页面", title: 外壳菜单.title || "", 菜单: clone(页) };
    return { 范围: "共用", title: 外壳菜单.title || "", 菜单: clone(外壳菜单.菜单 || []) };
  }
  /* 菜单卡开着的话重画一次（菜单.js 读完 / 别处改动后）；共用的草稿还没被人编过就按盘上的新内容重算 */
  function 刷新外壳菜单卡() {
    if (!selected || !selected.node || selected.node.组件 !== "x-shell" || currentTab !== "params" || !$("shellMenuBody")) return;
    if (!外壳菜单草稿 || (外壳菜单草稿.范围 === "共用" && !外壳菜单草稿.编过)) 外壳菜单草稿 = null;
    渲染外壳菜单体(selected.node);
  }
  function 外壳菜单改了吗() {
    var d = 外壳菜单草稿;
    if (!d || d.范围 !== "共用") return false;
    if (外壳菜单.状态 === "没有") return trim(d.title) !== "" || d.菜单.length > 0;
    if (外壳菜单.状态 !== "读到") return false;
    var 原菜单 = JSON.stringify((外壳菜单.菜单 || []).map(整菜单项));
    return trim(d.title) !== trim(外壳菜单.title) || JSON.stringify(d.菜单.map(整菜单项)) !== 原菜单;
  }
  function 菜单行HTML(m, i, len) {
    return '<div class="wb-menu-row" data-menu行="' + i + '">' +
      '<select class="wb-menu-icon" data-menu-ctl="icon" aria-label="图标"></select>' +
      '<input type="text" class="wb-menu-title" data-menu-ctl="title" value="' + esc(m && m.title !== undefined && m.title !== null ? String(m.title) : "") + '" placeholder="菜单名" aria-label="菜单名" autocomplete="off">' +
      '<select class="wb-menu-go" data-menu-ctl="go" aria-label="跳转"></select>' +
      '<span class="wb-menu-ops">' +
        '<button type="button" class="icon-btn" data-menu-op="up" title="上移"' + (i === 0 ? " disabled" : "") + ">" + 图标("up", 13) + "</button>" +
        '<button type="button" class="icon-btn" data-menu-op="down" title="下移"' + (i === len - 1 ? " disabled" : "") + ">" + 图标("down", 13) + "</button>" +
        '<button type="button" class="icon-btn" data-menu-op="del" title="删掉这一项" aria-label="删掉这一项">' + 图标("trash", 13) + "</button>" +
      "</span></div>";
  }
  function 外壳菜单体HTML(node) {
    var d = 外壳菜单草稿;
    if (!d) {
      if (外壳菜单.状态 === "未载入" || 外壳菜单.状态 === "载入中") return '<div class="wb-empty">正在读取菜单…</div>';
      外壳菜单草稿 = 菜单草稿初值(node);
      d = 外壳菜单草稿;
    }
    var h = '<div class="wb-menu-range" role="group" aria-label="菜单范围">' +
      '<button type="button" class="wb-menu-pill' + (d.范围 === "共用" ? " active" : "") + '" data-menu-范围="共用">所有页面共用（菜单.js）</button>' +
      '<button type="button" class="wb-menu-pill' + (d.范围 === "页面" ? " active" : "") + '" data-menu-范围="页面">只给这一页（menu 属性）</button></div>';
    if (d.范围 === "共用") {
      h += '<label class="wb-field wb-menu-sys"><span class="wb-field__label">系统名 <span class="raw">菜单.js 的 title</span></span>' +
        '<input type="text" data-menu-ctl="sysTitle" value="' + esc(d.title) + '" placeholder="例如：采购系统" autocomplete="off">' +
        '<small class="wb-help">x-shell 不写 title 参数时，外壳左上角显示的就是这个名字。</small></label>';
      if (外壳菜单.状态 === "读不出") h += '<div class="wb-error">菜单.js 读不出来，先在编辑器里修好再在这里改：' + esc(外壳菜单.错误 || "") + "</div>";
    }
    if (!d.菜单.length) h += '<div class="wb-empty wb-menu-empty">还没有菜单，加一项。</div>';
    else h += '<div class="wb-menu-list">' + d.菜单.map(function (m, i) { return 菜单行HTML(m, i, d.菜单.length); }).join("") + "</div>";
    h += '<div class="wb-menu-foot"><button type="button" class="wb-btn wb-btn--sm" data-menu-op="add">＋ 加一项</button>' +
      (d.范围 === "共用" ? '<button type="button" class="wb-btn wb-btn--sm wb-btn--primary" data-menu-op="save"' + (外壳菜单改了吗() ? "" : " disabled") + ">保存菜单（所有页面生效）</button>" : "") +
      "</div>";
    h += d.范围 === "共用"
      ? '<p class="wb-help" style="margin-top:8px">菜单.js 是所有页面共用的项目配置：保存只改 window.外壳 里的 menu 数组和 title，注释、缩进一字不动。</p>'
      : '<p class="wb-help" style="margin-top:8px">只给这一页的菜单写成 x-shell 的 menu 属性（和手写一样的 JSON 数组），跟页面一起保存；删光就删掉这个属性。</p>';
    return h;
  }
  function 渲染外壳菜单体(node) {
    var 旧 = $("shellMenuBody");
    if (!旧 || !selected || selected.node !== node) return;
    if (外壳菜单草稿 && 外壳菜单草稿.范围 === "页面") {
      /* 页面模式的草稿跟着 menu 属性走：撤销 / 重做把属性改回去了，卡上要跟得上；删光后属性没了就停在空状态 */
      var 页 = 页面attr菜单(node);
      if (页) 外壳菜单草稿.菜单 = clone(页);
      else if (外壳菜单草稿.菜单.length) { 外壳菜单草稿 = 菜单草稿初值(node); }
    }
    /* 卡体重画时换掉整个节点：监听器跟着旧节点一起销毁，不会一层一层叠上去（叠上去的话上移会被连点两次又换回来） */
    var body = document.createElement("div");
    body.id = "shellMenuBody";
    旧.parentNode.replaceChild(body, 旧);
    body.innerHTML = 外壳菜单体HTML(node);
    if (!外壳菜单草稿) return;   /* 还在「正在读取菜单…」 */
    Array.prototype.forEach.call(body.querySelectorAll(".wb-menu-row"), function (row) {
      var m = 外壳菜单草稿.菜单[Number(row.getAttribute("data-menu行"))];
      if (!m) return;
      var names = Object.keys(window.图标 || {});
      T.填下拉(row.querySelector('[data-menu-ctl="icon"]'), [T.下拉选项("", "（不带图标）")].concat(names.map(function (nm) { return T.下拉选项(nm, 图表中文(nm)); })), String(m.icon || ""));
      T.填下拉(row.querySelector('[data-menu-ctl="go"]'), [T.下拉选项("", "不跳转")].concat(跳转目标表().map(function (x) {
        return T.下拉选项(x.页名, x.名称 && x.名称 !== x.页名 ? x.名称 + " · " + x.页名 : x.页名, x.页名, x.文件);
      })), String(m.go || ""));
    });
    绑定外壳菜单体(body, node);
    美化全部下拉(body);
  }
  /* 菜单卡上的一次编辑：页面模式写回 menu 属性（走预览 / 保存 / 改动日志那条路），共用模式只更新草稿和保存钮 */
  function 绑定外壳菜单体(body, node) {
    var d = 外壳菜单草稿;
    function 项(e) {
      var row = e.target.closest ? e.target.closest(".wb-menu-row") : null;
      if (!row) return null;
      var i = Number(row.getAttribute("data-menu行"));
      return { i: i, m: d.菜单[i] };
    }
    function 存菜单属性() {
      if (d.菜单.length) 写参数(node, "menu", JSON.stringify(d.菜单.map(整菜单项)));
      else 写参数(node, "menu", "");   /* 删光了：属性一起删掉 */
    }
    function 改了(opts) {
      d.编过 = true;
      if (d.范围 === "页面") {
        remember(true);
        存菜单属性();
        afterEdit(opts || { noInspector: true });
        刷新active下拉(node);
      } else {
        var btn = body.querySelector('[data-menu-op="save"]');
        if (btn) btn.disabled = !外壳菜单改了吗();
      }
    }
    body.addEventListener("change", function (e) {
      var t = e.target;
      if (t.tagName !== "SELECT" || !t.matches("[data-menu-ctl]")) return;
      var it = 项(e);
      if (!it || !it.m) return;
      it.m[t.getAttribute("data-menu-ctl")] = t.value;
      改了({ noInspector: true });
    });
    body.addEventListener("input", function (e) {
      var t = e.target;
      if (t.matches('[data-menu-ctl="title"]')) {
        var it = 项(e);
        if (!it || !it.m) return;
        if (!t._hist) { remember(); t._hist = true; }
        t.addEventListener("blur", function () { t._hist = false; }, { once: true });
        it.m.title = t.value;
        改了({ noInspector: true });
      } else if (t.matches('[data-menu-ctl="sysTitle"]')) {
        d.title = t.value;
        d.编过 = true;
        var btn = body.querySelector('[data-menu-op="save"]');
        if (btn) btn.disabled = !外壳菜单改了吗();
      }
    });
    body.addEventListener("click", function (e) {
      var opBtn = e.target.closest ? e.target.closest("[data-menu-op]") : null;
      if (!opBtn || opBtn.disabled) return;
      var op = opBtn.getAttribute("data-menu-op");
      if (op === "add") {
        d.编过 = true;
        d.菜单.push({ title: "", icon: "", go: "" });
        if (d.范围 === "页面") { remember(true); 存菜单属性(); afterEdit({ inspector: true }); 刷新active下拉(node); }
        else 渲染外壳菜单体(node);
        return;
      }
      if (op === "save") { 保存共用菜单(node); return; }
      var it = 项(e);
      if (!it || !it.m) return;
      if (op === "del") d.菜单.splice(it.i, 1);
      else if (op === "up" || op === "down") {
        var j = op === "up" ? it.i - 1 : it.i + 1;
        if (j < 0 || j >= d.菜单.length) return;
        var tmp = d.菜单[it.i]; d.菜单[it.i] = d.菜单[j]; d.菜单[j] = tmp;
      } else return;
      改了({ inspector: true });
      if (d.范围 !== "页面") 渲染外壳菜单体(node);   /* 页面模式 inspector 重画已经把卡重画了 */
    });
    Array.prototype.forEach.call(body.querySelectorAll("[data-menu-范围]"), function (b) {
      b.addEventListener("click", function () {
        var 目标 = b.getAttribute("data-menu-范围");
        if (!d || 目标 === d.范围) return;
        remember(true);
        d.编过 = true;
        if (目标 === "页面") {
          d.范围 = "页面";
          if (d.菜单.length) 写参数(node, "menu", JSON.stringify(d.菜单.map(整菜单项)));
          else 写参数(node, "menu", "");
        } else {
          写参数(node, "menu", "");   /* 切回共用：这一页不再带自己的 menu 属性，回到共用的那份 */
          d.范围 = "共用";
          d.title = 外壳菜单.title || "";
          d.菜单 = clone(外壳菜单.菜单 || []);
        }
        afterEdit({ inspector: true });
        say(目标 === "页面" ? "菜单已改成只给这一页（menu 属性），跟页面一起保存" : "已切回所有页面共用（菜单.js）");
      });
    });
  }
  /* 共用菜单存回 菜单.js：本地服务的 save-shell-menu，同一套安全约定（令牌、原文比对 409、写完记改动日志）。
     保存后用响应里的文本当新的原文，预览重新载入（预览里的外壳菜单才会变） */
  function 保存共用菜单(node) {
    var d = 外壳菜单草稿;
    if (!d || d.范围 !== "共用") return;
    var token = 取页面令牌();
    if (!token) { say("没有本地服务：请双击项目启动器后再打开本页；在启动器打开的窗口里才能保存菜单", true); T.提示("没有本地服务，不能直接保存菜单", "err"); return; }
    var btn = $("shellMenuBody") ? $("shellMenuBody").querySelector('[data-menu-op="save"]') : null;
    if (btn) btn.disabled = true;
    服务请求("/api/canvas/save-shell-menu", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-canvas-token": token },
      body: JSON.stringify({ 原文: 外壳菜单.原文, title: trim(d.title), 菜单: d.菜单.map(整菜单项), 新建: 外壳菜单.状态 === "没有" }),
    }).then(function (r) { return r.json().then(function (j) { return { 状态: r.status, j: j }; }); }).then(function (out) {
      if (!out.j || !out.j.ok) {
        if (out.状态 === 409) {
          say("没有保存：菜单.js 在别处改过了，没有覆盖它的改动", true);
          T.确认("菜单.js 在别处改过了", "这个文件被编辑器、agent 或同步改过，和拼页面打开时不一样。要放弃这里的菜单修改、重新载入文件吗？", "放弃修改并重新载入", true).then(function (重来) {
            if (!重来) { if (btn) btn.disabled = false; return; }
            外壳菜单草稿 = null;
            载入外壳菜单().then(刷新外壳菜单卡);
          });
          return;
        }
        throw new Error((out.j && out.j.错误) || "服务返回失败");
      }
      外壳菜单 = { 状态: "读到", 原文: String(out.j.文本 || ""), title: trim(d.title), 菜单: clone(d.菜单.map(整菜单项)), 错误: "" };
      say("菜单.js 已保存（所有页面共用）" + (out.j.日志 ? "，" + out.j.日志 : ""));
      T.提示("菜单已保存，所有页面生效", "ok");
      previewLoaded = false;
      previewNow(true);
      afterEdit({ inspector: true });   /* 重画面板：active 下拉的选项、保存钮的状态都跟着新菜单走 */
    }).catch(function (err) {
      say("菜单保存失败：" + (err && err.message ? err.message : err), true);
      T.提示("菜单保存失败：" + (err && err.message ? err.message : err), "err");
      if (btn) btn.disabled = false;
    });
  }
  /* active（当前高亮项）的下拉：选项 = 当前生效菜单里各项的 title，可以「不写」；
     菜单变了（改名字 / 保存共用菜单 / 切范围）就重填一遍选项，当前值还在就不动 */
  function active下拉选项(node) {
    var 见过 = {}, opts = [T.下拉选项("", "不写（没有高亮项）")];
    生效菜单项(node).forEach(function (m, i) {
      var t = m && m.title !== undefined && m.title !== null ? String(m.title) : "";
      if (!t || 见过[t]) return;
      见过[t] = true;
      opts.push(T.下拉选项(t, "第 " + (i + 1) + " 项 · " + t));
    });
    return opts;
  }
  function 刷新active下拉(node) {
    var card = $("tabContent") ? $("tabContent").querySelector("[data-active-card]") : null;
    if (!card) return;
    var sel = card.querySelector('[data-ctl="active"]');
    var entry = 组件信息(node);
    var rule = 规范规则(entry && entry.属性规则 && entry.属性规则.active ? entry.属性规则.active : {});
    T.填下拉(sel, active下拉选项(node), 取参数(node, "active", rule).val, "（文件里现在写着的值）");
    更新参数卡片值(card, node, "active", rule);
  }
  function active卡片HTML(node, rule) {
    var info = 取参数(node, "active", rule);
    var cn = 参数中文("active", rule);
    return '<div class="prop-card" data-active-card data-prop-key="active">' +
      '<div class="prop-card__head"><div><div class="prop-card__title">' + esc(cn) + ' <span class="badge">文字</span></div>' +
      '<span class="prop-card__raw">参数名 · active</span></div>' +
      '<button type="button" class="text-btn" data-reset' + (info.explicit ? "" : " hidden") + ">恢复默认</button></div>" +
      '<div class="prop-control"><select data-ctl="active" aria-label="' + esc(cn) + '"></select></div>' +
      (rule.说明 && rule.说明 !== cn ? '<p class="prop-card__help">' + esc(rule.说明) + "</p>" : "") +
      '<div class="prop-value">' + 值行HTML("active", rule, info) + "</div></div>";
  }
  function 绑定active卡片(card, node, rule) {
    var sel = card.querySelector('[data-ctl="active"]');
    T.填下拉(sel, active下拉选项(node), 取参数(node, "active", rule).val, "（文件里现在写着的值）");
    sel.addEventListener("change", function () {
      remember(true);
      写参数(node, "active", sel.value);
      更新参数卡片值(card, node, "active", rule);
      afterEdit({ noInspector: true });
    });
    var reset = card.querySelector("[data-reset]");
    if (reset) reset.addEventListener("click", function () {
      remember(true);
      写参数(node, "active", rule.默认 !== undefined && rule.默认 !== "" ? String(rule.默认) : "");
      afterEdit({ inspector: true });
    });
  }
  /* x-shell 的参数 tab：菜单卡在最上面（这是外壳最主要的东西），后面还是 active / title / size 的参数卡，
     只是 active 从文本框换成了下拉 */
  function renderShellParams(host, node, entry, rawRules) {
    var keys = Object.keys(rawRules).filter(function (k) { return k !== "menu"; });
    var rules = {};
    keys.forEach(function (k) { rules[k] = 规范规则(rawRules[k]); });
    host.innerHTML = '<div class="callout" style="margin-bottom:10px">' + 图标("sliders", 14) +
      "<span>外壳的菜单默认来自 <b>原型/组件/公共/菜单.js</b>（所有页面共用一份），下面这张菜单卡直接改；个别页面要不一样的菜单，就切到「只给这一页」。点选或输入立刻生效。</span></div>" +
      '<section class="wb-card" id="shellMenuCard"><h3 class="wb-card__title">菜单 <span class="raw">原型/组件/公共/菜单.js · menu 属性</span></h3><div id="shellMenuBody"><div class="wb-empty">正在读取菜单…</div></div></section>' +
      keys.map(function (k, i) {
        if (k === "active") return active卡片HTML(node, rules[k]);
        return 参数卡片HTML(node, k, rules[k], i);
      }).join("");
    Array.prototype.forEach.call(host.querySelectorAll("[data-prop-card]"), function (card) {
      var i = Number(card.getAttribute("data-prop-card"));
      var k = keys[i];
      if (k) 绑定参数卡片(card, node, k, rules[k]);
    });
    var active卡 = host.querySelector("[data-active-card]");
    if (active卡) 绑定active卡片(active卡, node, rules.active);
    渲染外壳菜单体(node);
  }

  function renderParamsTab(host, node) {
    var entry = 组件信息(node);
    if (entry) {
      if (node.组件 === "x-shell") { renderShellParams(host, node, entry, entry.属性规则 || {}); return; }   /* 外壳：菜单卡 + active 下拉，menu 不再是 JSON 文本框 */
      var rawRules = entry.属性规则 || {}, keys = Object.keys(rawRules);
      if (!keys.length) { host.innerHTML = '<div class="wb-empty">这个组件没有可配置的参数。</div>'; return; }
      var rules = {}; keys.forEach(function (k) { rules[k] = 规范规则(rawRules[k]); });
      host.innerHTML = '<div class="callout" style="margin-bottom:10px">' + 图标("sliders", 14) + "<span>点选或输入就会立刻生效。每张卡片下面写着这个参数在文件里的真实写法；点「恢复默认」回到组件默认值。</span></div>" +
        keys.map(function (k, i) {
          if (k === "src" && 有数据规格(entry)) return src卡片HTML(node, rules[k]);   /* 数据来源不用手抄 id：下拉选块、或新建一份 */
          return 参数卡片HTML(node, k, rules[k], i);
        }).join("");
      Array.prototype.forEach.call(host.querySelectorAll("[data-prop-card]"), function (card) {
        var i = Number(card.getAttribute("data-prop-card")); 绑定参数卡片(card, node, keys[i], rules[keys[i]]);
      });
      var src卡 = host.querySelector("[data-src-card]");
      if (src卡) 绑定src卡片(src卡, node, rules.src);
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
    if (def) walk(def.根, function (node) { if (node && node.备注) used[node.备注] = true; });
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
    if (def) walk(def.根, function (x) { if (x && x.类) { var v = trim(x.类); if (v) push(v, 类组合中文(v)); } });
    扫描样式类().forEach(function (t) { push(t, 类中文表[t] || "项目样式类"); });
    if (node && node.类 && !seen[trim(node.类)]) push(trim(node.类), 类组合中文(node.类));
    return out;
  }
  var 公共属性中文 = { role: "无障碍角色", "aria-label": "读屏名称", "aria-hidden": "读屏是否跳过", tabindex: "Tab 键顺序", title: "鼠标停留提示", id: "元素编号", "data-go": "点击后去哪一页（目标页名）", "data-params": "跳转附带参数", "data-open": "点击后打开浮层（id）", "data-close": "点击后关闭浮层（id）", "data-icon": "图标名称", "data-note": "笔记标识", "data-testid": "测试标识", "data-id": "数据编号", "data-index": "数据序号", "data-type": "数据类型", "data-value": "数据值", "data-state": "状态浮层的名字（?scene=）", "data-scroll": "内容超长时在这里滚动", slot: "放进具名插槽", for: "关联的表单元素", target: "链接打开方式", rel: "链接关系", name: "表单字段名", value: "默认值", placeholder: "输入提示文字", disabled: "是否禁用", readonly: "是否只读", required: "是否必填", checked: "是否选中（勾选）", selected: "是否选中（下拉）", multiple: "是否多选", rows: "文本行数", cols: "文本列数", min: "最小值", max: "最大值", step: "步长", maxlength: "最大长度", href: "链接网址", src: "图片地址", alt: "图片说明", width: "宽度", height: "高度", loading: "图片加载方式", type: "类型", accept: "可接受的文件类型", autofocus: "自动聚焦", hidden: "是否隐藏", style: "内联样式" };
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
      var wrap = row.querySelector(".ext-val-wrap"); wrap.innerHTML = 额外值控件HTML(node, nk, entry, false); 绑值控件(); 美化全部下拉(wrap);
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
    "object-fit": [["cover", "铺满裁切"], ["contain", "完整显示"], ["fill", "拉伸铺满"], ["none", "原始尺寸"]],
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
      wrap.innerHTML = 样式值控件HTML(nk, ctlVal, false); 绑值(); 美化全部下拉(wrap);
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
      '<label class="wb-field"><span class="wb-field__label">样式类 <span class="raw">class</span></span><select id="pClass"></select>' +
      '<small class="wb-help">下拉里写着「中文说明 · 原始类名」，常用的按钮、标签、卡片已经做成组合，直接选就行；上面的「外观」点选更直观，这一项一般不用动。</small></label></section>';

    html += '<section class="wb-card"><div class="wb-subhead" style="margin-top:0"><b>自定义样式</b><span class="badge badge--brand">决定长什么样</span></div>' +
      '<p class="wb-help" style="margin-top:0;margin-bottom:8px">样式就是 CSS，决定颜色、大小、间距这些外观。这里和「外观」页签改的是同一份内容：常用项到「外观」里点选更快；这里逐条列出当前样式，每一行都是「下拉选样式名（中文说明 · 原始写法）+ 填值」，也可以再加一条。保存时只改动了的那一条，别的写法原样保留。</p>' +
      '<div id="styleList">' + (decls.length ? decls.map(function (d) { return 样式行HTML(d.key, d.value, 样式候选, false); }).join("") : '<div class="wb-empty" id="styleEmpty">还没有单独设置样式；点上面「外观」点选，或点下面添加一条。</div>') + "</div>" +
      '<button id="btnAddStyle" class="wb-btn wb-btn--sm" type="button" style="margin-top:6px">＋ 添加一条样式</button></section>';

    html += '<section class="wb-card"><div class="wb-subhead" style="margin-top:0"><b>' + (entry ? "额外参数" : "额外属性") + '</b><span class="badge badge--brand">' + (entry ? "写给组件本身看的设置" : "标签自带的设置，不是样式") + "</span></div>" +
      '<p class="wb-help" style="margin-top:0;margin-bottom:8px">' + (entry ? "参数是写给组件本身看的设置（不是外观），例如标题文字、显示状态；常用的已经在「参数」页签里，这里可以再补别的或组件原本就写着的参数。" : "属性是写在标签上的设置（不是外观），例如元素编号 id、输入提示 placeholder、测试标识 data-testid；先下拉选名字（中文说明 · 原始名），再填值；开关类属性会变成下拉。") + "</p>" +
      '<div id="extList">' + (extras.length ? extras.map(function (k) { return 额外行HTML(node, k, entry, 候选, false); }).join("") : '<div class="wb-empty" id="extEmpty">还没有额外' + (entry ? "参数" : "属性") + "。</div>") + "</div>" +
      '<button id="btnAddExt" class="wb-btn wb-btn--sm" type="button" style="margin-top:6px">＋ 添加一项' + (entry ? "参数" : "属性") + "</button></section>";

    html += '<section class="wb-card"><h3 class="wb-card__title">笔记标记</h3>' +
      '<div class="wb-field"><span class="wb-field__label">这块内容的笔记标识 <span class="raw">data-note</span></span>' +
      '<div class="attr-row"><input id="pNote" value="' + esc(node.备注 || "") + '" placeholder="留空就按元素位置记" autocomplete="off"><button id="btnAutoNote" class="wb-btn" type="button" title="生成一个页面内不重复的标识">自动生成</button></div>' +
      '<small class="wb-help">写画布笔记时用这个标识找到这一块；同一页面里不能重复。留空的话笔记按元素在页面里的位置记。</small></div></section>';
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
  function 页面检查() { return window.页面校验 ? window.页面校验.校验页面(def, { 组件登记: window.组件登记, 页面名: 跳转目标集合() }) : { 错误: [], 警告: [] }; }
  function renderLint() {
    var host = $("lint"); host.innerHTML = "";
    if (!def) return;
    var res = 页面检查();
    if (!res.错误.length && !res.警告.length) { var ok = el("div", "ok"); ok.innerHTML = 图标("check", 13) + "<span>页面没有问题，可以放心保存</span>"; host.appendChild(ok); return; }
    res.错误.slice(0, 8).forEach(function (t) { host.appendChild(el("div", "err", "• " + t)); });
    if (res.错误.length > 8) host.appendChild(el("div", "err", "还有 " + (res.错误.length - 8) + " 处错误，保存前会逐条提示"));
    res.警告.slice(0, 4).forEach(function (t) { host.appendChild(el("div", "warn", "• " + t)); });
  }

  /* ---------- 保存 / 保存并上画布 ---------- */
  function 取页面令牌() { return (window.画布本地服务 && window.画布本地服务.令牌) || ""; }
  /* 带令牌的请求（资源/服务客户端.js 的 画布服务.请求，2.3.3）：服务重启过、页面里注入的令牌作废时
     它自己取新令牌重发一遍，保存不会莫名其妙失败；老版本的服务客户端没有这个对象时退回普通 fetch */
  function 服务请求(url, opts) {
    var s = window.画布服务;
    return s && s.请求 ? s.请求(url, opts) : window.fetch(url, opts);
  }
  async function 保存当前页(quiet) {
    if (!def) return false;
    var res = 页面检查();
    if (res.错误.length) { say("保存前还有 " + res.错误.length + " 处要改：" + res.错误[0], true); T.提示("保存前还有 " + res.错误.length + " 处要改，看右下角「页面检查」", "warn"); renderLint(); return false; }
    var token = 取页面令牌();
    if (!token) { say("没有本地服务：请双击项目启动器后再打开本页；在启动器打开的窗口里才能保存", true); T.提示("没有本地服务，不能直接保存", "err"); return false; }
    var ops = 当前改动();
    if (!ops.length) {
      savedJSON = JSON.stringify(def);
      if (!quiet) { say("没有要保存的修改"); T.提示("页面和文件一致，不用保存", "ok"); }
      return true;
    }
    try {
      /* 原文 = 打开这一页时的文件文本：服务端拿它和磁盘上的比，别处改过就 409，不会盖掉别人的改动 */
      var resp = await 服务请求("/api/canvas/save-page", { method: "POST", headers: { "Content-Type": "application/json", "x-canvas-token": token }, body: JSON.stringify({ 文件: currentFile, 原文: rawText, 改动: ops }) });
      var j = await resp.json();
      if (!j.ok) {
        if (resp.status === 409) {
          say("没有保存：文件在别处改过了，没有覆盖它的改动", true);
          var 重来 = await T.确认("文件在别处改过了", "这个页面文件被编辑器、agent 或同步改过，和拼页面打开时不一样。要放弃这里没保存的修改、重新载入文件吗？", "放弃修改并重新载入", true);
          if (重来) loadPage(currentFile);
          return false;
        }
        throw new Error(j.错误 || "服务返回失败");
      }
      /* 以磁盘上的为准重新读一遍（回退重写子树时，文件和本地算出来的会差一点空白） */
      var text = await fetch("../" + encodeURI(currentFile), { cache: "no-store" }).then(function (r) { return r.text(); });
      var got = 建模(text);
      if (!got.ok) throw new Error("保存后的页面读不回来：" + got.错误);
      var keepPath = selected ? selected.path : null;
      rawText = text; def = got.def; sourceDef = clone(def); sceneList = got.状态;
      savedJSON = JSON.stringify(def);
      undoStack = []; redoStack = []; lastHistoryAt = 0;
      selected = keepPath && locate(keepPath).node ? { node: locate(keepPath).node, path: keepPath, 内部: selected && selected.内部 || null } : null;
      renderAll(); previewLoaded = false; previewNow(true);
      $("previewBadge").textContent = "已保存到文件"; $("previewBadge").className = "preview-badge";
      if (!quiet) {
        var 回退数 = Array.isArray(j.回退) ? j.回退.length : 0;
        say("已保存到 " + currentFile + "（改了 " + ops.length + " 处" + (回退数 ? "，其中 " + 回退数 + " 处定位不到、重写了整个元素" : "") + "）" + (j.日志 ? "，" + j.日志 : ""));
        T.提示("页面已保存", "ok");
      }
      return true;
    } catch (err) { say("保存失败：" + err.message, true); T.提示("保存失败：" + err.message, "err"); return false; }
  }
  /* 页面清单.js 读成数据（不执行文件内容）；原文留着给 清单写回 定位 */
  async function 读取清单() {
    var r = await fetch("/页面清单.js", { cache: "no-store" });
    if (!r.ok) throw new Error("读不到 页面清单.js");
    var text = await r.text();
    var got = window.JS对象 ? window.JS对象.读取(text, "画布清单") : { ok: false, 错误: "缺 资源/JS对象.js" };
    if (!got.ok) throw new Error("页面清单.js 读不出来：" + got.错误);
    if (!got.值 || !Array.isArray(got.值.流程框)) throw new Error("页面清单.js 的格式不对（缺 流程框）");
    return { 原文: text, 清单: got.值 };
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
    var resp = await 服务请求("/api/canvas/save", { method: "POST", headers: { "Content-Type": "application/json", "x-canvas-token": token }, body: JSON.stringify({ 清单: wr.文本 }) });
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
    var file = "原型/" + name + ".html";
    if ((window.页面索引 && window.页面索引.页面 && window.页面索引.页面[file]) || 页面列表.some(function (p) { return p.文件 === file; })) { newError("已经有同名页面了：「" + name + "」。换一个名字吧。"); return; }
    var size = $("newSize").value || "1440x900";
    /* 和 CLI new-page 同一份骨架（资源/页面骨架.js） */
    var content = window.页面骨架.占位页({ 名称: name, 尺寸: size });
    var btn = $("btnCreate"); btn.disabled = true; btn.textContent = "正在创建…"; newError("");
    try {
      var r = await 服务请求("/api/canvas/save-page", { method: "POST", headers: { "Content-Type": "application/json", "x-canvas-token": token }, body: JSON.stringify({ 文件: file, 内容: content, 新建: true }) });
      var j = await r.json();
      if (!j.ok) throw new Error(j.错误 || "创建失败");
      var choice = $("newFrame").value, fname = $("newFrameName").value, regErr = "";
      if (choice !== "__none__" && choice !== "") {
        try { var reg = await 登记到画布(file, name, choice, fname || (name + "流程")); if (!reg || !reg.ok) regErr = (reg && reg.错误) || "登记失败"; }
        catch (err) { regErr = err.message; }
      }
      var wh = String(size).toLowerCase().split("x"), w = Number(wh[0]) || 1440, h = Number(wh[1]) || 900;
      if (!window.页面索引) window.页面索引 = {}; if (!window.页面索引.页面) window.页面索引.页面 = {};
      window.页面索引.页面[file] = { 名称: name, 宽: w, 高: h };
      关闭新建(); populatePageSelect(file); loadPage(file);
      if (regErr) { say("页面已创建，但登记到画布失败：" + regErr, true); T.提示("页面已创建，但登记到画布失败：" + regErr, "err"); }
      else { say("已创建页面「" + name + "」" + (choice === "__none__" ? "（暂未登记到画布）" : "，并登记到画布流程") + "：点画面里的内容就能开始改"); T.提示("已创建页面「" + name + "」", "ok"); }
    } catch (err) { newError("创建失败：" + err.message); }
    finally { btn.disabled = false; btn.textContent = "创建并开始编辑"; }
  }

  /* ---------- 绑定与初始化 ---------- */
  $("btnHelp").innerHTML = 图标("help", 17); $("btnUndo").innerHTML = 图标("undo", 17); $("btnRedo").innerHTML = 图标("redo", 17);
  $("pageTipIcon").innerHTML = 图标("info", 15);
  $("searchIcon").innerHTML = 图标("search", 15);
  $("btnMoveUp").innerHTML = 图标("up", 14) + "上移"; $("btnMoveDown").innerHTML = 图标("down", 14) + "下移";
  $("btnDup").innerHTML = 图标("copy", 14) + "复制"; $("btnDelete").innerHTML = 图标("trash", 14) + "删除";
  $("btnNewPage").innerHTML = 图标("plus", 14) + "新建页面";
  $("outlineHint").innerHTML = 图标("info", 13) + "<span>点一行就选中那一块；拖动一行可以在同一层里排序。带「状态」的是状态浮层（地址带 ?scene= 时显示），带「隐藏」的现在不显示。</span>";
  Array.prototype.forEach.call(document.querySelectorAll("[data-zoom]"), function (b) {
    var z = b.getAttribute("data-zoom"); b.innerHTML = 图标(z === "in" ? "zoomIn" : z === "out" ? "zoomOut" : "fit", 15);
    b.addEventListener("click", function () { setZoom(z); });
  });
  $("btnUndo").addEventListener("click", function () { 恢复历史(undoStack, redoStack); });
  $("btnRedo").addEventListener("click", function () { 恢复历史(redoStack, undoStack); });
  $("btnRefresh").addEventListener("click", function () { previewLoaded = false; previewNow(true); });
  $("btnOpenPage").addEventListener("click", function () {
    if (!currentFile) return;
    window.open("../" + encodeURI(currentFile) + (activeScene ? "?scene=" + encodeURIComponent(activeScene) : ""), "_blank");
  });
  $("btnToggleHidden").addEventListener("click", 切换显隐);
  $("btnMoveUp").addEventListener("click", function () { 上移下移(-1); });
  $("btnMoveDown").addEventListener("click", function () { 上移下移(1); });
  $("btnDup").addEventListener("click", 复制选中);
  $("btnDelete").addEventListener("click", 删除选中);
  $("btnAddScene").addEventListener("click", 新增状态);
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
  bindPagePanel(); buildLibrary(); 插入说明();
  美化全部下拉(document);   /* 页面上写死的下拉（页面、尺寸、新建对话框里的） */
  /* 数据块编辑器的输入和按钮都挂在面板容器上统一处理（面板每次重画，逐个绑会丢） */
  $("tabContent").addEventListener("input", function (e) { 数据输入(e, false); });
  $("tabContent").addEventListener("change", function (e) { 数据输入(e, true); });
  $("tabContent").addEventListener("click", function (e) { 数据操作(e); });
  var qp = "";
  try { qp = new URLSearchParams(location.search).get("页") || ""; } catch (err) { qp = ""; }
  var wanted = qp.replace(/^\.\.\//, "");
  (async function 启动() {
    载入外壳菜单().then(刷新外壳菜单卡);   /* 菜单.js 是项目配置，启动读一次；读完时菜单卡正开着就刷新它 */
    await 载入套件登记();
    buildLibrary();   /* 套件组件登记进来以后内容库才是全的 */
    var all = 索引页面();
    if (取页面令牌()) {
      var ok = await Promise.all(all.map(function (p) { return fetch("../" + encodeURI(p.文件), { cache: "no-store", method: "HEAD" }).then(function (r) { return r.ok; }).catch(function () { return true; }); }));
      all = all.filter(function (p, i) { return ok[i]; });
    }
    var 可选页面 = populatePageSelect(wanted, all);
    if (可选页面.length) loadPage($("pageSelect").value);
    else {
      say(有存量声明页() ? "项目里的页面还是存量的 .page.js：先跑 upgrade 转成 HTML，再在这里改" : "项目里还没有可编辑的页面：点「＋ 新建页面」创建第一个", true);
      $("pagePanel").hidden = true; $("nodePanel").hidden = true; updateDirty(); $("selHint").textContent = "还没有页面。"; $("previewLoading").hidden = true;
      renderBreadcrumb(); renderOutline();
    }
  })();
})();
