/* 预览桥（2.3）：页面拼装台的即时预览用。拼页面把没保存的 HTML 页文本交给本地服务暂存，再按页面自己的地址
   （../原型/x.html?__预览=<编号>）在 iframe 里打开；文本末尾被补上了这一行 <script>，进来就装点选桥：
   每个元素带着 data-画布节点（节点路径，拼页面给的），点击 / 悬停 postMessage 给父窗口，父窗口可以反向高亮。
   协议和 资源/声明页.js 的 装预览桥 是同一套：
     页面 → 拼页面   { type: "画布预览选中" | "画布预览悬停", 路径, 内部? }
     拼页面 → 页面   { type: "画布预览高亮", 路径, 内部? } / { type: "画布预览清除" }
   内部（2.4）：点的是组件里由参数 / 数据块生成的那一段文字（元素上标着 data-x-路径，见 资源/套件/套件.js 文件头）时，
     带上这个路径——拼页面据此直接对到那一格（表格的某一格、卡片标题），高亮也只框那一块，而不是整个 <x-table>。
   点击在捕获阶段就拦下（preventDefault + stopPropagation）：预览是为了点选，页面里的 data-go 跳转、弹层开关不触发。
   只在 iframe 里生效。 */
(function () {
  "use strict";
  if (window.self === window.top) return;
  var style = document.createElement("style");
  style.textContent =
    '[data-画布节点]{cursor:pointer}' +
    '[data-画布节点].画布预览悬停,[data-x-路径].画布预览悬停{outline:2px dashed #315efb !important;outline-offset:2px}' +
    '[data-画布节点].画布预览选中,[data-x-路径].画布预览选中{outline:2px solid #315efb !important;outline-offset:2px}';
  (document.head || document.documentElement).appendChild(style);
  var 当前选中 = null, 当前悬停 = null;
  function 清除(el, cls) { if (el && el.classList) el.classList.remove(cls); }
  function 标记(el, cls) { if (el && el.classList) el.classList.add(cls); }
  /* 命中的那一块：节点元素（data-画布节点）+ 它里面离点击最近的带 data-x-路径 的元素（没有就是 null） */
  function 找节点(target) {
    if (!target || !target.closest) return null;
    var el = target.closest("[data-画布节点]");
    if (!el) return null;
    var 内部 = null, t = target;
    while (t && t !== el && t.nodeType === 1) {
      if (t.hasAttribute("data-x-路径")) { 内部 = t; break; }
      t = t.parentNode;
    }
    try { return { el: el, path: JSON.parse(el.getAttribute("data-画布节点") || "[]"), 内部: 内部, 元素: 内部 || el }; } catch (err) { return null; }
  }
  function 发(类型, hit) {
    try { parent.postMessage({ type: 类型, 路径: hit ? hit.path : null, 内部: hit && hit.内部 ? hit.内部.getAttribute("data-x-路径") : null }, "*"); } catch (err) { /* 不在父窗口里 */ }
  }
  window.addEventListener("click", function (e) {
    var hit = 找节点(e.target);
    e.preventDefault();
    e.stopPropagation();
    if (!hit) { 清除(当前选中, "画布预览选中"); 当前选中 = null; 发("画布预览选中", null); return; }
    清除(当前选中, "画布预览选中");
    当前选中 = hit.元素;
    标记(当前选中, "画布预览选中");
    发("画布预览选中", hit);
  }, true);
  window.addEventListener("mouseover", function (e) {
    var hit = 找节点(e.target);
    if (!hit || (当前悬停 && 当前悬停 === hit.元素)) return;
    清除(当前悬停, "画布预览悬停");
    当前悬停 = hit.元素;
    标记(当前悬停, "画布预览悬停");
    发("画布预览悬停", hit);
  }, true);
  window.addEventListener("message", function (e) {
    if (e.source !== window.parent) return;
    var d = e.data;
    if (!d || typeof d.type !== "string") return;
    if (d.type === "画布预览高亮") {
      var el = null;
      try { el = document.querySelector('[data-画布节点="' + CSS.escape(JSON.stringify(d.路径 || [])) + '"]'); } catch (err) { el = null; }
      var 里 = null;
      if (el && typeof d.内部 === "string" && d.内部) {
        try {
          里 = el.querySelector('[data-x-路径="' + CSS.escape(d.内部) + '"]');
          /* 只给到某一项（加了一行、挪了一行）：框那一项——表格就框整行 */
          if (!里) {
            里 = el.querySelector('[data-x-路径^="' + CSS.escape(d.内部 + ".") + '"]');
            if (里 && 里.parentNode && 里.parentNode.tagName === "TR") 里 = 里.parentNode;
          }
        } catch (err) { 里 = null; }
      }
      清除(当前选中, "画布预览选中");
      当前选中 = 里 || el;
      标记(当前选中, "画布预览选中");
      if (当前选中 && 当前选中.scrollIntoView) 当前选中.scrollIntoView({ block: "nearest", inline: "nearest" });
    } else if (d.type === "画布预览清除") {
      清除(当前选中, "画布预览选中");
      清除(当前悬停, "画布预览悬停");
      当前选中 = null; 当前悬停 = null;
    }
  });
})();
