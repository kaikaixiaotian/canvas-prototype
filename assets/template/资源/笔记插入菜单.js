/* ═══════════════════════════════════════════════════════════
   笔记插入菜单：空行里插入块级内容的菜单（重构方案 3.3 的第二个格式化入口）。
   经典脚本，挂 window.笔记插入菜单 = { 项目, 创建(环境) }，由 笔记编辑器.js 在
   编辑器实例创建之后装配（环境对象的结构见 笔记编辑器.js 的 环境 一节）。

   ▍入口有两个
   ① 空行左侧的「+」：光标在一个没有内容的块里（空段落、空标题、列表项里的
      空段落）时，在这个块的左外侧显示「+」，点它打开菜单。中文输入法会把
      「/」变成「、」，所以「+」是主入口。
   ② 在空段落里输入「/」：这个字符被吃掉（不进正文），打开菜单，接着打的字
      做过滤（菜单项中文名的子串匹配）；退格删到过滤词为空，再退格一次就关
      菜单。输入法组词期间不触发（组词输入不走 ProseMirror 的 handleTextInput，
      「、」也不会打开菜单——这正是「+」是主入口的原因）。

   ▍菜单项（可追加清单）
   项目 = [{ 名称, 图标名, 运行(环境, 关) }] 是本文件导出的数组：加一项就在这里 push，
   不用动其它代码。现有十项：标题 1–3、分隔线、清单（任务列表）、引用、表格（3×3 带表头）、
   代码（围栏，语言留空）、附件图片（弹文件选择框，走和粘贴图片同一条上传路径，上传完以
   ![](_附件/…) 插回）、HTML 片段（选 .html 文件，走和粘贴 HTML 同一条路：存进 笔记/_附件/、
   以 ```x-html 片段块插回，2.3.3）。页面嵌入没有菜单项：块源码手写或粘贴进笔记（方案 5.9）。
   存成 笔记渲染.js 认的写法：# 、---、- [ ]、> 、表格、``` 。

   ▍键盘
   菜单开着时：上下键选择、回车确认、Esc 关闭（Esc 走 画布-笔记编辑.js 的
   两段式，经 实例.关弹层() 到弹层栈，这里只管回车和上下键）。确认后过滤词
   从正文里删掉、光标留在新插的块里；Esc 关闭后「/」不在正文里（它压根没进过），
   光标留在原处，输入法状态不被打断。

   ▍定位（面板在画布层里跟着画布缩放，见重构方案 5.8；弹层按屏幕坐标摆，不跟着缩放，画布视图一变就关）
   按光标（或「+」所锚的块）的屏幕坐标，在下方弹出，放不下翻到上方，左右
   不出视口。挂在 笔记编辑器.js 给的弹层根（挂 body、position: fixed、
   data-note-editor-popup）里，显示前从面板读一遍配色变量。

   加载顺序：index.html 里在 笔记编辑器.js 之前（它创建实例时才用 window.笔记插入菜单；
   本文件加载时不依赖 MilkdownKit，「/」的拦截经 view 属性 handleTextInput 接进来）。
   ═══════════════════════════════════════════════════════════ */
(() => {
  "use strict";

  /* ===== 菜单项目清单（可追加：新项目在这里 push）=====
     名称用于菜单显示和「/」过滤；图标名对应 笔记编辑器.js 的 图标 表；
     运行(环境, 关) 在点选（或回车）时执行，关 = 收起菜单的回调 */
  const 项目 = [
    { 名称: "标题 1", 图标名: "h1Icon", 运行: (环境, 关) => { 环境.插标题(1); 关(); } },
    { 名称: "标题 2", 图标名: "h2Icon", 运行: (环境, 关) => { 环境.插标题(2); 关(); } },
    { 名称: "标题 3", 图标名: "h3Icon", 运行: (环境, 关) => { 环境.插标题(3); 关(); } },
    { 名称: "分隔线", 图标名: "dividerIcon", 运行: (环境, 关) => { 环境.命令(环境.MK.commonmark.insertHrCommand.key); 关(); } },
    { 名称: "清单", 图标名: "todoListIcon", 运行: (环境, 关) => { 环境.插清单(); 关(); } },
    { 名称: "引用", 图标名: "quoteIcon", 运行: (环境, 关) => { 环境.命令(环境.MK.commonmark.toggleBlockquoteCommand.key); 关(); } },
    { 名称: "表格", 图标名: "tableIcon", 运行: (环境, 关) => { 环境.命令(环境.MK.gfm.insertTableCommand.key, { row: 3, col: 3 }); 关(); } },
    { 名称: "代码", 图标名: "codeBlockIcon", 运行: (环境, 关) => { 环境.命令(环境.MK.commonmark.createCodeBlockCommand.key, ""); 关(); } },
    { 名称: "附件图片", 图标名: "imageIcon", 运行: (环境, 关) => { 关(); 环境.选图片(); } },
    { 名称: "HTML 片段", 图标名: "fragmentIcon", 运行: (环境, 关) => { 关(); 环境.选片段(); } },
  ];

  /* ===== 创建（环境）→ 控件 { 更新, 输入, 按键, 销毁, 关, 开着 } ===== */
  function 创建(环境) {
    /* 「+」按钮：光标在空块里时显示在块的左外侧 */
    const 加号 = document.createElement("button");
    加号.type = "button";
    加号.className = "note-plus";
    加号.title = "插入";
    加号.setAttribute("aria-label", "插入");
    加号.hidden = true;
    加号.innerHTML = (环境.图标 && 环境.图标.plusIcon) || "+";
    环境.容器.appendChild(加号);

    /* 菜单本体：列表按过滤词重画（DOM 全部 createElement / textContent，
       不拼 innerHTML——名称虽然是我们自己的清单，写法上仍不借道 HTML） */
    const 菜单 = document.createElement("div");
    菜单.className = "note-menu";
    菜单.hidden = true;
    const 列表 = document.createElement("div");
    列表.className = "note-menu-list";
    菜单.appendChild(列表);
    环境.容器.appendChild(菜单);

    const 状态 = { 开: false, 过滤: "", 活动: 0, 加号开: false };

    function 得视图() { return 环境.得视图(); }
    function 开着() { return 状态.开; }

    function 显示菜单() {
      if (状态.开) return;
      状态.开 = true;
      收加号();
      环境.配色();
      画列表();
      菜单.hidden = false;
      摆菜单();
      环境.栈.开("菜单", function () { 真.关(); });
      环境.挂滚动关闭();
    }
    const 真 = {
      关() {
        if (!状态.开) return;
        状态.开 = false;
        状态.过滤 = "";
        状态.活动 = 0;
        菜单.hidden = true;
        环境.栈.关("菜单");
      },
    };

    /* ===== 画列表：按 过滤 词过滤（名称子串匹配），活动项高亮 ===== */
    function 过滤后() {
      const 词 = 状态.过滤.trim().toLowerCase();
      if (!词) return 项目.slice();
      return 项目.filter(function (p) { return String(p.名称).toLowerCase().indexOf(词) !== -1; });
    }
    function 画列表() {
      列表.replaceChildren();
      const 项 = 过滤后();
      if (状态.活动 >= 项.length) 状态.活动 = 0;
      项.forEach(function (p, i) {
        const 行 = document.createElement("button");
        行.type = "button";
        行.className = "note-menu-item" + (i === 状态.活动 ? " is-active" : "");
        const 图 = document.createElement("span");
        图.className = "note-menu-icon";
        图.innerHTML = (环境.图标 && 环境.图标[p.图标名]) || "";   /* 写死的 SVG，允许 innerHTML */
        const 名 = document.createElement("span");
        名.className = "note-menu-name";
        名.textContent = p.名称;
        行.appendChild(图);
        行.appendChild(名);
        行.addEventListener("mousedown", function (e) { e.preventDefault(); });  /* 不抢编辑器焦点 */
        行.addEventListener("click", function () { 跑(p); });
        列表.appendChild(行);
      });
      if (!项.length) {
        const 空 = document.createElement("div");
        空.className = "note-menu-empty";
        空.textContent = "没有匹配的项目";
        列表.appendChild(空);
      }
    }
    function 跑(p) {
      /* 确认前把过滤词从锚块里删掉（「/」被吃掉了，块里剩的就是过滤词本身） */
      清锚块();
      const v = 得视图();
      p.运行(环境, 真.关);
      if (v) v.focus();
    }

    /* ===== 锚块：菜单打开时所在的块 =====
       两个版本：宽松版只认「光标停在段落 / 标题里」——菜单开着时过滤词打进了
       块里，块不再是空的，跟踪过滤词、确认前清块都用它；严格版额外要求块没有
       内容——「+」的显隐和「/」的入口用（空行才有得插） */
    function 锚块宽松(v) {
      const TS = 环境.MK.pm.state.TextSelection;
      const sel = v.state.selection;
      if (!(sel instanceof TS) || !sel.empty) return null;
      const $from = sel.$from;
      const 类型 = $from.parent.type.name;
      if (类型 !== "paragraph" && 类型 !== "heading") return null;
      return $from;
    }
    function 锚块选区(v) {
      const $from = 锚块宽松(v);
      return $from && !$from.parent.content.size ? $from : null;
    }
    function 清锚块() {
      const v = 得视图();
      if (!v) return;
      const $from = 锚块宽松(v);
      if (!$from) return;
      const 起 = $from.start(), 止 = 起 + $from.parent.content.size;
      if (止 > 起) v.dispatch(v.state.tr.delete(起, 止));
    }

    /* ===== 摆位：光标（或加号锚的块）下方，放不下翻上方，左右夹进视口 ===== */
    function 锚矩形(v, $from) {
      let rect;
      try { rect = v.coordsAtPos($from ? $from.pos : v.state.selection.head); }
      catch (err) { rect = null; }
      if (!rect) return null;
      return { left: rect.left, width: Math.max(1, rect.right - rect.left), top: rect.top, bottom: rect.bottom };
    }
    function 摆菜单() {
      const v = 得视图();
      if (!v) return;
      const $from = 锚块宽松(v);
      const 锚 = 锚矩形(v, $from);
      if (!锚) { 真.关(); return; }
      const 宽 = 菜单.offsetWidth, 高 = 菜单.offsetHeight;
      const vw = window.innerWidth, vh = window.innerHeight;
      let left = Math.round(锚.left);
      left = Math.max(8, Math.min(left, vw - 宽 - 8));
      let top = Math.round(锚.bottom + 6);
      if (top + 高 > vh - 8) top = Math.round(锚.top - 高 - 6);
      top = Math.max(8, Math.min(top, Math.max(8, vh - 高 - 8)));
      菜单.style.left = left + "px";
      菜单.style.top = top + "px";
    }

    /* =====「+」按钮：光标在空块里 → 块的左外侧 =====
       只在「编辑器拿着焦点、面板开着、块画得出来」的时候显示（2.3.3 修）：
       · 面板收起（hidden）以后块元素量出来的位置全是 0，以前「重摆」会把「+」摆到视口左上角；
       · 编辑器失焦（点了画布别处）光标还留在那个空块里，但人已经不在编辑了；
       · 拿到 / 失去焦点不产生编辑器状态更新，插件的 更新 不会被调——创建时自己监听 focus / blur；
       · 收它的监听（面板收起、画布视图一变、点了外面）第一次显示时就挂上，以前要等菜单开过一次才有 */
    function 面板开着(v) {
      const p = v.dom.closest(".note-panel");
      return !!p && !p.hidden;
    }
    function 摆加号(v) {
      const $from = 锚块选区(v);
      if (!$from || 状态.开 || !v.editable || v.composing || !v.hasFocus() || !面板开着(v)) { 收加号(); return; }
      let 块DOM = null;
      try {
        const 块位置 = $from.before($from.depth);
        块DOM = v.nodeDOM(块位置);
      } catch (err) { 块DOM = null; }
      if (!(块DOM instanceof Element)) { 收加号(); return; }
      /* 列表项里的空段落锚在整项上（项的标签列外侧），别的一律锚在块自己上 */
      const 项DOM = 块DOM.closest(".milkdown-list-item-block") || 块DOM;
      const r = 项DOM.getBoundingClientRect();
      if (!(r.width > 0 && r.height > 0)) { 收加号(); return; }   /* 没画出来（祖先 display:none）：没有可锚的位置 */
      const vw = window.innerWidth;
      let left = Math.round(r.left - 26);
      left = Math.max(4, Math.min(left, vw - 26));
      加号.style.left = left + "px";
      加号.style.top = Math.round(r.top) + "px";
      if (!状态.加号开) {
        状态.加号开 = true;
        环境.配色();
        环境.挂滚动关闭();
        加号.hidden = false;
      }
    }
    function 收加号() {
      if (!状态.加号开) return;
      状态.加号开 = false;
      加号.hidden = true;
    }
    加号.addEventListener("mousedown", function (e) { e.preventDefault(); });
    加号.addEventListener("click", function () {
      const v = 得视图();
      if (!v || 状态.开) return;
      if (!锚块选区(v)) return;
      状态.过滤 = "";
      显示菜单();
    });
    /* 编辑器拿到 / 失去焦点：失焦收「+」，拿回焦点按当前选区重新决定显隐 */
    (function () {
      const dom = 得视图() && 得视图().dom;
      if (!dom) return;
      dom.addEventListener("blur", function () { 收加号(); }, true);
      dom.addEventListener("focus", function () { 更新(得视图(), null); });
    })();

    /* ===== 更新（插件桥每轮编辑器状态变化都调）=====
       · 菜单开着：过滤词跟着锚块内容走（用户接着打的字）；光标离开锚块就关；
         文档变化后重画列表、重摆位。
       · 菜单没开：按当前选区摆 / 收「+」。 */
    function 更新(view, 前) {
      if (状态.开) {
        const v = view || 得视图();
        if (!v) { 真.关(); return; }
        const $from = 锚块宽松(v);
        if (!$from) { 真.关(); 收加号(); return; }
        const 词 = String($from.parent.textContent || "");
        if (词 !== 状态.过滤) {
          状态.过滤 = 词;
          画列表();
        }
        摆菜单();
        return;
      }
      if (!view || !view.editable || view.composing || !view.hasFocus()) { 收加号(); return; }
      if (前 && 前.doc.eq(view.state.doc) && 前.selection.eq(view.state.selection) && 状态.加号开) return;
      摆加号(view);
    }

    /* ===== 「/」拦截（view 属性 handleTextInput 接进来）=====
       只在空段落里认「/」：字符不进正文（返回 true = 已接管），打开菜单。
       菜单开着时返回 false——后续打字照常进正文，过滤词由 更新 从锚块内容重算 */
    function 输入(view, from, to, text) {
      if (!view || !view.editable) return false;
      if (text !== "/") return false;
      if (状态.开) return false;
      const TS = 环境.MK.pm.state.TextSelection;
      const sel = view.state.selection;
      if (!(sel instanceof TS) || !sel.empty || sel.from !== from) return false;
      const $from = sel.$from;
      if (($from.parent.type.name !== "paragraph" && $from.parent.type.name !== "heading")) return false;
      if ($from.parent.content.size) return false;
      状态.过滤 = "";
      显示菜单();
      return true;
    }

    /* ===== 键盘（插件桥的 handleKeyDown 接进来；菜单开着才有机会被调）===== */
    function 按键(event) {
      if (!状态.开) return false;
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const 项 = 过滤后();
        if (!项.length) return true;
        状态.活动 = (状态.活动 + (event.key === "ArrowDown" ? 1 : 项.length - 1)) % 项.length;
        画列表();
        return true;
      }
      if (event.key === "Enter") {
        event.preventDefault();
        const 项 = 过滤后();
        if (项.length) 跑(项[状态.活动]);
        else 真.关();
        return true;
      }
      if (event.key === "Backspace") {
        /* 光标不在段落 / 标题里了：关菜单；过滤词已经删空（块没内容）再退格：
           也关菜单，这一下不再删块 */
        const v = 得视图();
        if (v && !锚块宽松(v)) { 真.关(); return true; }
        if (v) {
          const TS = 环境.MK.pm.state.TextSelection;
          const sel = v.state.selection;
          if (sel instanceof TS && sel.empty && sel.$from.parent.content.size === 0) { 真.关(); return true; }
        }
        return false;
      }
      return false;
    }

    function 销毁() {
      状态.开 = false; 状态.加号开 = false;
      加号.remove(); 菜单.remove();
    }

    return {
      更新: 更新,
      输入: 输入,
      按键: 按键,
      销毁: 销毁,
      关: 真.关,
      开着: 开着,
      收加号: 收加号,
      加号开着: function () { return 状态.加号开; },
      /* 面板滚动后重摆「+」（滚动只收弹层栈，不收它——光标还在那个空块里） */
      重摆: function () { const v = 得视图(); if (v && !状态.开) 摆加号(v); },
    };
  }

  window.笔记插入菜单 = { 名称: "插入菜单", 项目: 项目, 创建: 创建 };
})();
