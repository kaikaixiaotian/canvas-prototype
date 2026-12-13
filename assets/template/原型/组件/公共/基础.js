/* ============================================================
   基础脚本：每个页面都要引入（放在 路由.js 之后、组件脚本和页面脚本之前）。
   负责：
   1. 把 <i data-icon="名称"></i> 填成 <svg>（登记表在 组件/公共/图标.js）；
   2. 画布显示模式（地址带 canvas=1）：给 <html> 加 data-canvas（显示样式和滚动
      处理由 资源/画布桥.js 统一负责，这里不碰 overflow）；
   3. 事件委托：data-go（跳转）、data-open / data-close（开关浮层）；
   4. 向画布上报页面尺寸（尺寸读自 <html data-page-size>，旧版引擎也认这条消息）。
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

  /* —— 图标：只填一次；组件动态生成的内容可在生成后调 window.基础.fillIcons(元素) —— */
  function fillIcons(root) {
    (root || document).querySelectorAll("i[data-icon]").forEach(function (el) {
      if (el.dataset.iconDone) return;
      el.dataset.iconDone = "1";
      var inner = window.图标 && window.图标[el.getAttribute("data-icon")];
      if (!inner) return;                     /* 登记表里没有的名称：留空，别写占位字符 */
      el.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor"' +
        ' stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + inner + '</svg>';
    });
  }

  /* —— 画布显示模式：卡片里静态展示，页面据此呈现初始状态、不读 localStorage。
     只加标记；画布里的显示样式（整页收成 clip 等）和滚动分流由 资源/画布桥.js
     统一负责——页面引用它就有 hover 和卡内滚动，不引用只是少这两个效果 —— */
  function setupCanvasMode() {
    if (new URLSearchParams(location.search).get("canvas") !== "1") return;
    document.documentElement.setAttribute("data-canvas", "");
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
  window.基础 = { fillIcons: fillIcons };

  function init() {
    fillIcons();
    setupCanvasMode();
    reportSize();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
