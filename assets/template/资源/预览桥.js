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
    '[data-画布节点].画布预览选中,[data-x-路径].画布预览选中{outline:2px solid #315efb !important;outline-offset:2px}' +
    /* 滚动容器里的元素改画覆盖框（见下面 覆盖 一段）：类照加、outline 本体不画 */
    '[data-画布节点].画布预览悬停.画布预览覆盖,[data-画布节点].画布预览选中.画布预览覆盖,' +
    '[data-x-路径].画布预览悬停.画布预览覆盖,[data-x-路径].画布预览选中.画布预览覆盖{outline:none !important}';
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
  /* —— 覆盖框：outline 会被 overflow ≠ visible 的祖先（比如 x-table 的 .x-table-wrap 滚动容器）裁到它的
     可视区里，贴着容器内缘的格子（表格末列、表头行），朝外那两条边整条看不见——用户看到的
     「虚线选框大于组件 / 框缺边」就是它。这样的元素类照加（点选协议、结构树对行还认这个类），
     outline 本体用 .画布预览覆盖 关掉，改在页面顶层画框（position:fixed，滚动容器裁不到）：
     几何照 outline 的算——格子四边外扩 outline-offset 2px + 线宽 2px；再按「格子看得见的部分」
     外扩同样的量开一个 overflow:hidden 的窗，格子滚出容器的部分不画，贴边格子的框压着容器边框
     画完整，和别的组件一样四条边都看得见。悬停 / 选中各占一个槽；有槽在画就开着 rAF 跟
     滚动 / 布局变化重画。 —— */
  var 覆盖层 = null, 覆盖帧 = 0;
  var 覆盖槽 = { 悬停: { 目标: null, 虚线: true, 窗: null, 线: null }, 选中: { 目标: null, 虚线: false, 窗: null, 线: null } };
  function 覆盖窗() {
    if (!覆盖层) {
      覆盖层 = document.createElement("div");
      覆盖层.style.cssText = "position:fixed;left:0;top:0;width:100%;height:100%;z-index:2147483647;pointer-events:none";
      (document.body || document.documentElement).appendChild(覆盖层);
    }
    return 覆盖层;
  }
  /* el 往上（body 为止）有没有裁剪 ink 的祖先：overflow 不是 visible 的元素会把里面元素的 outline 裁掉 */
  function 在滚动容器里(el) {
    var p = el && el.parentNode;
    while (p && p !== document.body) {
      if (p.nodeType === 1) {
        var s = window.getComputedStyle(p);
        if ((s.overflowX && s.overflowX !== "visible") || (s.overflowY && s.overflowY !== "visible")) return true;
      }
      p = p.parentNode;
    }
    return false;
  }
  function 求交(a, b) {
    return { 左: Math.max(a.左, b.左), 上: Math.max(a.上, b.上), 右: Math.min(a.右, b.右), 下: Math.min(a.下, b.下) };
  }
  /* 格子能露出的最大范围：往上所有裁剪祖先的可视区（padding box）求交，视口封底 */
  function 可视区(el) {
    var 区 = { 左: 0, 上: 0, 右: window.innerWidth, 下: window.innerHeight };
    var p = el && el.parentNode;
    while (p && p !== document.body) {
      if (p.nodeType === 1) {
        var s = window.getComputedStyle(p);
        if ((s.overflowX && s.overflowX !== "visible") || (s.overflowY && s.overflowY !== "visible")) {
          var b = p.getBoundingClientRect();
          区 = 求交(区, {
            左: b.left + (parseFloat(s.borderLeftWidth) || 0), 上: b.top + (parseFloat(s.borderTopWidth) || 0),
            右: b.right - (parseFloat(s.borderRightWidth) || 0), 下: b.bottom - (parseFloat(s.borderBottomWidth) || 0)
          });
        }
      }
      p = p.parentNode;
    }
    return 区;
  }
  function 画覆盖(槽) {
    var el = 槽.目标;
    if (!el || !el.isConnected) { 藏覆盖(槽); return; }
    var g = el.getBoundingClientRect();
    var 见 = 求交(可视区(el), { 左: g.left, 上: g.top, 右: g.right, 下: g.bottom });
    if (!槽.窗) {
      槽.窗 = document.createElement("div");          /* 裁剪窗：框只在这块里露出来 */
      槽.线 = document.createElement("div");          /* 框本体：border 2px，摆位照 outline 的几何 */
      槽.窗.style.cssText = "position:absolute;overflow:hidden;pointer-events:none";
      槽.线.style.cssText = "position:absolute;box-sizing:border-box;pointer-events:none";
      槽.窗.appendChild(槽.线);
      覆盖窗().appendChild(槽.窗);
    }
    if (见.左 >= 见.右 || 见.上 >= 见.下) { 槽.窗.style.display = "none"; return; }   /* 滚没了：不画 */
    var 外 = 4;   /* outline-offset 2px + 线宽 2px：框比格子四边多出来的量 */
    槽.窗.style.display = "";
    槽.窗.style.left = (见.左 - 外) + "px";
    槽.窗.style.top = (见.上 - 外) + "px";
    槽.窗.style.width = (见.右 - 见.左 + 外 * 2) + "px";
    槽.窗.style.height = (见.下 - 见.上 + 外 * 2) + "px";
    /* 框本体相对裁剪窗的摆位：窗的左上角在（见.左 − 外，见.上 − 外），框的左上角在
       （g.left − 外，g.top − 外）——两边都减了外，相对位移就是 g.left − 见.左（不能再减一次外：
       多减 4px 框就往右下挪，右边线和下边线整条落到窗外被裁掉） */
    槽.线.style.left = (g.left - 见.左) + "px";
    槽.线.style.top = (g.top - 见.上) + "px";
    槽.线.style.width = (g.width + 外 * 2) + "px";
    槽.线.style.height = (g.height + 外 * 2) + "px";
    槽.线.style.border = "2px " + (槽.虚线 ? "dashed" : "solid") + " #315efb";
  }
  function 藏覆盖(槽) { 槽.目标 = null; if (槽.窗) 槽.窗.style.display = "none"; }
  /* 重画：事件来了先同步画一遍（滚轮 / 拖滚动条的时候 rAF 可能不来），有框在画就每帧接着画——
     字体迟到、过渡 / 动画挪位置这类布局变化不发事件，只靠事件框会停在老位置上 */
  function 帧刷新() { 覆盖帧 = 0; 刷新覆盖(); }   /* rAF 回调先清掉自己这一帧的编号，刷新覆盖 才会接着挂下一帧 */
  function 刷新覆盖() {
    画覆盖(覆盖槽.悬停);
    画覆盖(覆盖槽.选中);
    if (覆盖槽.悬停.目标 || 覆盖槽.选中.目标) { if (!覆盖帧) 覆盖帧 = requestAnimationFrame(帧刷新); }
    else if (覆盖帧) { cancelAnimationFrame(覆盖帧); 覆盖帧 = 0; }
  }
  window.addEventListener("scroll", 刷新覆盖, true);   /* 捕获：页面滚、wrap 滚都能收到 */
  window.addEventListener("resize", 刷新覆盖);
  /* 高亮落到 el：在滚动容器里 → 类照加 + 画覆盖框；普通元素照旧走 outline（自己槽里的旧框藏掉） */
  function 呈现(槽, el, cls, 虚线) {
    if (!el) { 藏覆盖(槽); return; }
    标记(el, cls);
    if (在滚动容器里(el)) {
      标记(el, "画布预览覆盖");
      槽.目标 = el; 槽.虚线 = 虚线;
      画覆盖(槽);
      刷新覆盖();
    } else {
      清除(el, "画布预览覆盖");
      藏覆盖(槽);
    }
  }
  function 不呈现(el, cls) {
    清除(el, cls);
    清除(el, "画布预览覆盖");
  }
  window.addEventListener("click", function (e) {
    var hit = 找节点(e.target);
    e.preventDefault();
    e.stopPropagation();
    if (!hit) { 不呈现(当前选中, "画布预览选中"); 藏覆盖(覆盖槽.选中); 当前选中 = null; 发("画布预览选中", null); return; }
    不呈现(当前选中, "画布预览选中"); 藏覆盖(覆盖槽.选中);
    当前选中 = hit.元素;
    呈现(覆盖槽.选中, 当前选中, "画布预览选中", false);
    发("画布预览选中", hit);
  }, true);
  window.addEventListener("mouseover", function (e) {
    var hit = 找节点(e.target);
    if (!hit || (当前悬停 && 当前悬停 === hit.元素)) return;
    不呈现(当前悬停, "画布预览悬停"); 藏覆盖(覆盖槽.悬停);
    当前悬停 = hit.元素;
    呈现(覆盖槽.悬停, 当前悬停, "画布预览悬停", true);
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
      不呈现(当前选中, "画布预览选中"); 藏覆盖(覆盖槽.选中);
      当前选中 = 里 || el;
      呈现(覆盖槽.选中, 当前选中, "画布预览选中", false);
      if (当前选中 && 当前选中.scrollIntoView) 当前选中.scrollIntoView({ block: "nearest", inline: "nearest" });
    } else if (d.type === "画布预览清除") {
      不呈现(当前选中, "画布预览选中");
      不呈现(当前悬停, "画布预览悬停");
      藏覆盖(覆盖槽.选中); 藏覆盖(覆盖槽.悬停);
      当前选中 = null; 当前悬停 = null;
    }
  });
})();
