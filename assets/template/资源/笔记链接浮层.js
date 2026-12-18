/* ═══════════════════════════════════════════════════════════
   笔记链接浮层：点已有的链接时浮出来的小面板（重构方案 3.3）。
   经典脚本，挂 window.笔记链接浮层 = { 创建(环境) }，由 笔记编辑器.js 在编辑器
   实例创建之后装配（环境对象的结构见 笔记编辑器.js 的 环境 一节）。点击接管走
   ProseMirror 视图属性 handleClick（笔记编辑器.js 的 editorViewOptionsCtx），
   只有能编辑时才接手——只读场景链接照旧由渲染器画成 <a> 直接新开窗口。

   ▍三个动作
   打开：新标签页打开（window.open，带 noopener）；地址不在白名单里时这个按钮
   不出现（白名单外的地址在编辑器里画成不可点的文字 span.note-link，浮层照样
   出，只是没有「打开」）。编辑：浮层变成两个输入框——文字、地址；确定后整段
   写回 [文字](地址)，地址走 环境.地址放行 的白名单，不过就提示一句不提交。
   移除：只去掉链接标记，文字留着。

   ▍关闭时机
   点浮层外面（document 的 pointerdown，编辑器里的点击除外——那由 handleClick
   重新开）、面板滚动、文档变化（记录的链接范围失效）、Esc（走 画布-笔记编辑.js
   的两段式，经 实例.关弹层() 到弹层栈）。

   ▍安全（重构方案 5.11）
   浮层里显示的链接文字、地址一律当文本节点写进 DOM（textContent），不用
   innerHTML 拼用户内容；window.open 只对白名单内的地址、带 noopener；打开前
   相对地址按渲染器的口径解析（_附件/… 加 笔记/ 前缀）。

   ▍定位（面板在画布层里跟着画布缩放，见重构方案 5.8；弹层按屏幕坐标摆，不跟着缩放，画布视图一变就关）
   按被点的链接元素的屏幕矩形摆位（优先上方，放不下翻下方，左右不出视口）。
   挂在 笔记编辑器.js 给的弹层根（挂 body、position: fixed、
   data-note-editor-popup）里，显示前从面板读一遍配色变量。

   加载顺序：index.html 里在 笔记编辑器.js 之前（它创建实例时才用 window.笔记链接浮层；
   本文件加载时不依赖 MilkdownKit，点击接管经 handleClick 接进来）。
   ═══════════════════════════════════════════════════════════ */
(() => {
  "use strict";

  /* ===== 创建（环境）→ 控件 { 点击, 更新, 销毁, 关, 开着 } ===== */
  function 创建(环境) {
    const 根 = document.createElement("div");
    根.className = "note-linkpop";
    根.hidden = true;
    环境.容器.appendChild(根);

    const 状态 = { 开: false, 编辑: false, 链: null, 锚: null };

    function 得视图() { return 环境.得视图(); }

    /* ===== 预览态：地址文本（textContent）+ 打开 / 编辑 / 移除 ===== */
    function 画预览() {
      根.replaceChildren();
      状态.编辑 = false;
      const 链 = 状态.链;
      const 地址行 = document.createElement("div");
      地址行.className = "note-linkpop-href";
      地址行.textContent = String(链.href || "");           /* 用户内容：只走文本节点 */
      地址行.title = String(链.href || "");
      根.appendChild(地址行);
      const 行 = document.createElement("div");
      行.className = "note-linkpop-actions";
      /* 打开：只对白名单内的地址出现（白名单外的画成不可点文字，没有「打开」） */
      if (环境.地址放行(链.href)) {
        行.appendChild(钮("打开", function () { 环境.打开地址(链.href); }));
      }
      行.appendChild(钮("编辑", function () { 画编辑(); }));
      行.appendChild(钮("移除", function () {
        const v = 得视图();
        if (v && 状态.链) 环境.去链接({ from: 状态.链.from, to: 状态.链.to });
        关();
      }));
      根.appendChild(行);
    }

    /* ===== 编辑态：文字、地址两个输入框 + 确定 / 取消 ===== */
    function 画编辑() {
      根.replaceChildren();
      状态.编辑 = true;
      const 链 = 状态.链;
      const 行1 = document.createElement("div");
      行1.className = "note-linkpop-row";
      行1.appendChild(标签("文字"));
      const 文字输入 = document.createElement("input");
      文字输入.type = "text";
      文字输入.className = "note-linkpop-input";
      文字输入.setAttribute("aria-label", "链接文字");
      文字输入.value = String(链.文字 || "");
      行1.appendChild(文字输入);
      根.appendChild(行1);
      const 行2 = document.createElement("div");
      行2.className = "note-linkpop-row";
      行2.appendChild(标签("地址"));
      const 地址输入 = document.createElement("input");
      地址输入.type = "text";
      地址输入.className = "note-linkpop-input";
      地址输入.setAttribute("aria-label", "链接地址");
      地址输入.placeholder = "http(s)、mailto、#锚点、_附件/…";
      地址输入.value = String(链.href || "");
      行2.appendChild(地址输入);
      根.appendChild(行2);
      const 行3 = document.createElement("div");
      行3.className = "note-linkpop-actions";
      const 确定 = 钮("确定", function () { 提交(); });
      确定.className += " note-linkpop-ok";
      行3.appendChild(确定);
      行3.appendChild(钮("取消", function () { 关(); }));
      根.appendChild(行3);
      环境.摆层(根, 状态.锚, true);                     /* 尺寸变了重摆 */
      地址输入.focus();
      地址输入.select();

      function 提交() {
        const 文字 = String(文字输入.value || "");
        const 地址 = String(地址输入.value || "").trim();
        if (!环境.地址放行(地址)) {
          环境.提示(环境.文案.linkBadHint || "链接地址只能是 http(s)、mailto、#锚点 或 _附件/…，这次没有改。");
          地址输入.focus();
          return;
        }
        if (!文字) {
          环境.提示("链接文字不能是空的。");
          文字输入.focus();
          return;
        }
        const v = 得视图();
        if (v && 状态.链) {
          环境.设链接文字({ from: 状态.链.from, to: 状态.链.to }, 文字, 地址);
        }
        关();
      }
      [文字输入, 地址输入].forEach(function (输入框) {
        输入框.addEventListener("keydown", function (e) {
          if (e.key === "Enter") { e.preventDefault(); 提交(); }
          else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); 关(); }
        });
      });
    }

    function 标签(文字) {
      const l = document.createElement("span");
      l.className = "note-linkpop-label";
      l.textContent = 文字;
      return l;
    }
    function 钮(文字, 动作) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "note-linkpop-btn";
      b.textContent = 文字;
      b.addEventListener("mousedown", function (e) { e.preventDefault(); });
      b.addEventListener("click", 动作);
      return b;
    }

    /* ===== 开 / 关（可重入；栈登记两侧都安全）===== */
    function 开(链, 锚) {
      状态.链 = 链;
      状态.锚 = 锚;
      环境.配色();
      画预览();
      根.hidden = false;
      环境.摆层(根, 锚, true);
      if (!状态.开) {
        状态.开 = true;
        环境.栈.开("链接浮层", function () { 真.关(); });
        环境.挂滚动关闭();
      }
    }
    const 真 = {
      关() {
        if (!状态.开) return;
        状态.开 = false;
        状态.链 = null;
        根.hidden = true;
        环境.栈.关("链接浮层");
      },
    };
    function 关() { 真.关(); }

    /* ===== 点击接管（handleClick）：点在链接上 → 浮层；返回 true 拦下默认跳转 ===== */
    function 点击(view, pos, event) {
      if (!view || !view.editable) return false;
      const 链 = 找链接(view, pos);
      if (!链) { 关(); return false; }
      const 目标 = event && event.target instanceof Element
        ? event.target.closest("a[href], span.note-link") : null;
      const 锚 = 目标 instanceof Element
        ? 目标.getBoundingClientRect()
        : 环境.选区矩形(view, 链.from, 链.to);
      const rect = 锚 || { left: 0, width: 0, top: 0, bottom: 0 };
      开(链, rect);
      return true;
    }
    /* 链接标记的落点范围：先看点击位置上的节点，再看它前一个（点在链接左端）。
       注意起点必须是节点的起点——点击位置在文字节点中间，直接拿它当 from 会把
       范围算歪（编辑 / 移除只作用到半截链接） */
    function 找链接(view, pos) {
      const doc = view.state.doc;
      const 候选 = [pos, pos > 0 ? pos - 1 : -1];
      for (const p of 候选) {
        if (p < 0) continue;
        const n = doc.nodeAt(p);
        if (!n) continue;
        const m = (n.marks || []).find(function (mk) { return mk.type.name === "link"; });
        if (m) {
          let 起点 = p;
          if (n.isText) {
            try { 起点 = p - doc.resolve(p).textOffset; }
            catch (err) { 起点 = p; }
          }
          return {
            from: 起点, to: 起点 + n.nodeSize,
            href: String(m.attrs.href || ""),
            文字: String((n.textContent || "")),
          };
        }
      }
      return null;
    }

    /* ===== 更新（插件桥）：文档变了（记录的范围失效）就关 ===== */
    function 更新(view, 前) {
      if (!状态.开) return;
      if (前 && view && !前.doc.eq(view.state.doc)) { 关(); return; }
    }

    function 销毁() {
      状态.开 = false;
      根.remove();
    }

    return {
      点击: 点击,
      更新: 更新,
      销毁: 销毁,
      关: 关,
      开着: function () { return 状态.开; },
    };
  }

  window.笔记链接浮层 = { 名称: "链接浮层", 创建: 创建 };
})();
