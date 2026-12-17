/* ============================================================
   基础脚本：每个页面都要引入（放在 路由.js 之后、组件脚本和页面脚本之前）。
   负责：
   1. 把 <i data-icon="名称"></i> 填成 <svg>（登记表在 组件/公共/图标.js）；
   2. 画布显示模式（地址带 canvas=1）：给 <html> 加 data-canvas（显示样式和滚动
      处理由 资源/画布桥.js 统一负责，这里不碰 overflow）；
   3. 事件委托：data-go（跳转）、data-open / data-close（开关浮层）；
   4. 状态浮层：带 data-state="名称" 的元素只在地址带 ?scene=名称 时显示（显示样式在 基础.css）；
   5. 向画布上报页面尺寸（尺寸读自 <html data-page-size>，旧版引擎也认这条消息）。
   ============================================================ */
(function () {
  "use strict";

  /* —— 页面尺寸：只认 <html data-page-size="宽x高"> 这一处声明 —— */
  var sizePair = (document.documentElement.getAttribute("data-page-size") || "").toLowerCase().split("x");
  var PAGE_W = parseInt(sizePair[0], 10) || 1440;
  var PAGE_H = parseInt(sizePair[1], 10) || 900;

  /* 消息格式和旧版画布联动脚本完全一致，旧版引擎也能量到尺寸 */
  function reportSize() {
    if (window.self === window.top) return;   /* 不在画布里（单独打开）时不用报告 */
    try {
      parent.postMessage({ type: 'page-size', file: decodeURIComponent(location.pathname.split('/').pop() || ''), w: PAGE_W, h: PAGE_H }, '*');
    } catch (err) {}
  }

  /* —— 图标：把 <i data-icon="名称"> 填成 <svg>；填不上的不记账，下次调用还能再试。
     三条约定：
     1. 登记表（图标.js）还没加载、或没有这个名称时，不写 data-icon-done —— 之前先记账后查表，
        登记表晚到就永远填不上（声明页把组件脚本排在基础.js 前面时最容易踩）。
     2. 穿透 Shadow DOM：组件开 shadowRoot 时 document.querySelectorAll 扫不到里面的图标。
     3. 组件动态生成的内容不用自己记得调 fillIcons：下面挂了 MutationObserver 自动兜底。 —— */
  var 缺图标提示 = {};
  function 填一个(el) {
    var 名称 = el.getAttribute("data-icon") || "";
    var 表 = window.图标;
    var inner = 表 && 表[名称];
    if (!inner) {
      /* 登记表没到：静默等下次；登记表到了但没这个名称：提示一次（多为 原型/图标/ 缺 svg） */
      if (表 && window.console && !缺图标提示[名称]) {
        缺图标提示[名称] = true;
        console.warn("[图标] 登记表里没有「" + 名称 + "」：原型/图标/ 下缺这个 svg，或图标.js 没重新生成");
      }
      return false;
    }
    el.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor"' +
      ' stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + inner + '</svg>';
    el.dataset.iconDone = "1";
    return true;
  }
  function 填充(root, 深度) {
    if (!root || (深度 || 0) > 8) return;
    if (root.nodeType === 1 && root.matches && root.matches("i[data-icon]") && !root.dataset.iconDone) 填一个(root);
    if (!root.querySelectorAll) return;
    root.querySelectorAll("i[data-icon]").forEach(function (el) { if (!el.dataset.iconDone) 填一个(el); });
    /* Shadow DOM：带 shadowRoot 的宿主要进去扫一层 */
    root.querySelectorAll("*").forEach(function (el) { if (el.shadowRoot) 填充(el.shadowRoot, (深度 || 0) + 1); });
  }

  /* —— 动态内容兜底：页面 / 组件后来插进来的图标自动填，不用谁记得调 fillIcons —— */
  var 待处理 = [];
  var 排队中 = false;
  function 排队(node) {
    待处理.push(node);
    if (排队中) return;
    排队中 = true;
    var 跑 = function () {
      排队中 = false;
      var 批 = 待处理;
      待处理 = [];
      if (!window.图标) return;                 /* 登记表还没到：observer 不动，等 fillIcons 显式调用 */
      批.forEach(function (n) { if (n.isConnected !== false) 填充(n, 0); });
    };
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(跑);
    else setTimeout(跑, 16);
  }
  function 观察图标() {
    if (typeof MutationObserver !== "function" || !document.documentElement) return;
    new MutationObserver(function (records) {
      records.forEach(function (r) {
        Array.prototype.forEach.call(r.addedNodes, function (n) { if (n.nodeType === 1) 排队(n); });
      });
    }).observe(document.documentElement, { childList: true, subtree: true });
  }

  /* —— 画布显示模式：卡片里静态展示，页面据此呈现初始状态、不读 localStorage。
     只加标记；画布里的显示样式（整页收成 clip 等）和滚动分流由 资源/画布桥.js
     统一负责——页面引用它就有 hover 和卡内滚动，不引用只是少这两个效果 —— */
  function setupCanvasMode() {
    if (new URLSearchParams(location.search).get("canvas") !== "1") return;
    document.documentElement.setAttribute("data-canvas", "");
  }

  /* —— 状态浮层：页面里用 data-state="名称" 标出状态浮层，地址带 ?scene=名称 时只显示同名的那一个
     （给它加 data-state-on；其余的由 基础.css 隐藏，不带 scene 时全部隐藏）。原地显示，不挪位置：
     盖在底页内容上的浮层（弹窗、提示）自己就是 fixed，顶部的提示条留在顶部 —— */
  function setupStates() {
    var scene = "";
    try { scene = new URLSearchParams(location.search).get("scene") || ""; } catch (err) {}
    if (!scene) return;
    Array.prototype.forEach.call(document.querySelectorAll("[data-state]"), function (el) {
      if (el.getAttribute("data-state") === scene) el.setAttribute("data-state-on", "");
    });
  }

  /* —— 事件委托：整个页面的跳转和浮层开关只认这三个属性，组件里不用再绑事件 —— */
  document.addEventListener("click", function (e) {
    var el = e.target && e.target.closest ? e.target.closest("[data-go],[data-open],[data-close]") : null;
    if (!el) return;
    if (el.hasAttribute("data-go")) {
      e.preventDefault();
      window.跳转(el.getAttribute("data-go"), el.getAttribute("data-params") || "");
    } else if (el.hasAttribute("data-open")) {
      var opener = document.getElementById(el.getAttribute("data-open"));
      if (opener) opener.hidden = false;
    } else if (el.hasAttribute("data-close")) {
      var closer = document.getElementById(el.getAttribute("data-close"));
      if (closer) closer.hidden = true;
    }
  });

  /* 供组件和页面脚本使用：window.基础.fillIcons(元素) */
  window.基础 = { fillIcons: function (root) { 填充(root || document, 0); } };

  function init() {
    填充(document, 0);
    观察图标();
    setupCanvasMode();
    setupStates();
    reportSize();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
