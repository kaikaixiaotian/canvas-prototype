/* 预览桥（2.3）：页面拼装台的即时预览用。拼页面把没保存的 HTML 页文本交给本地服务暂存，再按页面自己的地址
   （../原型/x.html?__预览=<编号>）在 iframe 里打开；文本末尾被补上了这一行 <script>，进来就装点选桥：
   每个元素带着 data-画布节点（节点路径，拼页面给的），点击 / 悬停 postMessage 给父窗口，父窗口可以反向高亮。
   协议和 资源/声明页.js 的装预览桥 是同一套：
     页面 → 拼页面   { type: "画布预览选中" | "画布预览悬停", 路径 }
     拼页面 → 页面   { type: "画布预览高亮", 路径 } / { type: "画布预览清除" }
   点击在捕获阶段就拦下（preventDefault + stopPropagation）：预览是为了点选，页面里的 data-go 跳转、弹层开关不触发。
   只在 iframe 里生效。 */
(function () {
  "use strict";
  if (window.self === window.top) return;
  var style = document.createElement("style");
  style.textContent =
    '[data-画布节点]{cursor:pointer}' +
    '[data-画布节点].画布预览悬停{outline:2px dashed #315efb !important;outline-offset:2px}' +
    '[data-画布节点].画布预览选中{outline:2px solid #315efb !important;outline-offset:2px}';
  (document.head || document.documentElement).appendChild(style);
  var 当前选中 = null, 当前悬停 = null;
  function 清除(el, cls) { if (el && el.classList) el.classList.remove(cls); }
  function 标记(el, cls) { if (el && el.classList) el.classList.add(cls); }
  function 找节点(target) {
    if (!target || !target.closest) return null;
    var el = target.closest("[data-画布节点]");
    if (!el) return null;
    try { return { el: el, path: JSON.parse(el.getAttribute("data-画布节点") || "[]") }; } catch (err) { return null; }
  }
  function 发(类型, hit) {
    try { parent.postMessage({ type: 类型, 路径: hit ? hit.path : null }, "*"); } catch (err) { /* 不在父窗口里 */ }
  }
  window.addEventListener("click", function (e) {
    var hit = 找节点(e.target);
    e.preventDefault();
    e.stopPropagation();
    if (!hit) { 清除(当前选中, "画布预览选中"); 当前选中 = null; 发("画布预览选中", null); return; }
    清除(当前选中, "画布预览选中");
    当前选中 = hit.el;
    标记(当前选中, "画布预览选中");
    发("画布预览选中", hit);
  }, true);
  window.addEventListener("mouseover", function (e) {
    var hit = 找节点(e.target);
    if (!hit || (当前悬停 && 当前悬停 === hit.el)) return;
    清除(当前悬停, "画布预览悬停");
    当前悬停 = hit.el;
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
      清除(当前选中, "画布预览选中");
      当前选中 = el;
      标记(el, "画布预览选中");
      if (el && el.scrollIntoView) el.scrollIntoView({ block: "nearest", inline: "nearest" });
    } else if (d.type === "画布预览清除") {
      清除(当前选中, "画布预览选中");
      清除(当前悬停, "画布预览悬停");
      当前选中 = null; 当前悬停 = null;
    }
  });
})();
