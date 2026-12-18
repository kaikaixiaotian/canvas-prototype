/* ═══════════════════════════════════════════════════════════
   笔记气泡：选中文字时浮出来的格式按钮条（重构方案 3.3 的第一个格式化入口）。
   经典脚本，挂 window.笔记气泡 = { 创建(环境) }，由 笔记编辑器.js 在编辑器实例
   创建之后装配（环境对象的结构见 笔记编辑器.js 的 环境 一节）。没有顶部工具栏
   （用户明确不要），气泡和「+」插入菜单是仅有的两个格式化入口。

   ▍按钮
   粗体、斜体、删除线、字色、清除颜色、链接。字色点开是 8 个色块的小面板
   （色值沿用旧实现的色板：红橙黄绿蓝紫粉黑）；清除颜色剥掉选区所在的颜色
   标签（文字留着）；链接点开一个地址输入框（回车或「确定」提交，Esc 取消，
   选区里已有链接时预填原地址；地址走环境.地址放行 的白名单，不过就提示一句
   不提交）。存成笔记渲染.js 认的写法：**粗体**、*斜体*、~~删除线~~、
   <span style="color: #rrggbb">文字</span>、[文字](地址)。

   ▍出现 / 隐藏
   编辑器里有非空选区且编辑器有焦点 → 显示；选区变空、点别处（window 的
   pointerdown，由 笔记编辑器.js 统一关弹层）、失焦、面板滚动、输入法组词期间
   → 隐藏。选区在代码块里时不出（格式标记进不了代码块，按钮没意义）；片段块
   是原子节点，选区进不去。链接输入框开着时气泡不藏（焦点在输入框里）。

   ▍定位（面板在画布层里跟着画布缩放，见重构方案 5.8；弹层按屏幕坐标摆，不跟着缩放，画布视图一变就关）
   按选区的屏幕坐标（ProseMirror 的 view.coordsAtPos）：默认在选区上方，
   上面放不下就放下方，左右不出视口。挂在 笔记编辑器.js 给的弹层根（挂 body、
   position: fixed、data-note-editor-popup）里，显示前从面板读一遍配色变量。

   ▍焦点
   气泡按钮和色块在 mousedown 上阻止默认——点了不抢编辑器的焦点，光标回到
   选区、格式立刻生效。链接输入框是 <input>，要拿焦点才能打字；关掉它时把
   焦点还给编辑器。按钮的 title 即无障碍名称，用中文。

   ▍快捷键
   粗体 Ctrl+B、斜体 Ctrl+I 是 kit 自带；删除线 Ctrl+Shift+X、链接 Ctrl+K 在
   笔记编辑器.js 里绑（气泡只是入口之一）。macOS 的 ⌘ 由内核的 Mod- 前缀处理。

   加载顺序：index.html 里在 笔记编辑器.js 之前（它创建实例时才用 window.笔记气泡；
   本文件不依赖 MilkdownKit，加载时只建函数）。依赖只在运行时经 环境传入。
   ═══════════════════════════════════════════════════════════ */
(() => {
  "use strict";

  /* ===== 字色色板（沿用旧实现的 8 色，色值照旧） ===== */
  const 色板 = [
    ["红", "#ff0000"], ["橙", "#ff8800"], ["黄", "#ffcc00"], ["绿", "#00aa00"],
    ["蓝", "#0066ff"], ["紫", "#aa00ff"], ["粉", "#ff6699"], ["黑", "#333333"],
  ];

  /* ===== 气泡按钮的图标（写死的 SVG 字符串，允许 innerHTML；文字用 text 节点） ===== */
  const 图标 = {
    粗体: '<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><text x="12" y="17.5" text-anchor="middle" font-size="17" font-weight="700" font-family="Georgia, serif">B</text></svg>',
    斜体: '<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><text x="12" y="17.5" text-anchor="middle" font-size="17" font-style="italic" font-weight="600" font-family="Georgia, serif">I</text></svg>',
    删除线: '<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><text x="12" y="17" text-anchor="middle" font-size="16" font-family="Georgia, serif">S</text><path d="M4.5 11.4h15" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" fill="none"/></svg>',
    字色: '<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><text x="12" y="14.5" text-anchor="middle" font-size="14" font-weight="600" font-family="Georgia, serif">A</text><rect x="5" y="17" width="14" height="3.4" rx="1" fill="#e5504f"/></svg>',
    清除颜色: '<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><circle cx="12" cy="12" r="6.4" fill="currentColor"/><path d="M3.6 20.4 20.4 4.4" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/></svg>',
  };

  /* ===== 创建（环境）→ 控件 { 更新, 销毁, 打开链接框, 开空链接 } =====
     环境的结构和提供者见 笔记编辑器.js；这里只用它的约定接口，不碰内核对象 */
  function 创建(环境) {
    const 根 = document.createElement("div");
    根.className = "note-bubble";
    根.hidden = true;
    环境.容器.appendChild(根);

    /* 字色小面板：8 个色块 + 一行提示文字（当次点了哪块，纯提示） */
    const 色面板 = document.createElement("div");
    色面板.className = "note-colors";
    色面板.hidden = true;
    环境.容器.appendChild(色面板);

    /* 链接地址输入框：一个输入框 + 确定；Esc 取消（document 的 keydown 走弹层栈） */
    const 链接框 = document.createElement("div");
    链接框.className = "note-linkbox";
    链接框.hidden = true;
    const 地址输入 = document.createElement("input");
    地址输入.type = "text";
    地址输入.className = "note-linkbox-input";
    地址输入.placeholder = "链接地址（http(s)、mailto、#锚点、_附件/…）";
    地址输入.setAttribute("aria-label", "链接地址");
    const 确定钮 = document.createElement("button");
    确定钮.type = "button";
    确定钮.className = "note-linkbox-ok";
    确定钮.textContent = "确定";
    链接框.appendChild(地址输入);
    链接框.appendChild(确定钮);
    环境.容器.appendChild(链接框);

    const 状态 = {
      开: false,                /* 气泡可见 */
      色开: false,              /* 字色面板可见 */
      链开: false,              /* 链接输入框可见 */
      范围: null,               /* 链接输入框作用的选择范围 { from, to } */
      脚手架: null,             /* Ctrl+K 没选区时插入的空链接段 { from, to, 文字 }；取消时撤掉 */
    };

    /* ===== 得视图：实例创建期间（视图还没就位）一律不显示 ===== */
    function 得视图() { return 环境.得视图(); }

    /* ===== 显示 / 隐藏（可重入；栈登记在 显示/关闭 两侧都安全） ===== */
    function 显示() {
      if (状态.开) return;
      状态.开 = true;
      环境.配色();                       /* 从面板读一遍 --np-* 配色到弹层根 */
      根.hidden = false;
      环境.栈.开("气泡", function () { 真.关(); });
      环境.挂滚动关闭();
    }
    const 真 = {
      关() {
        if (!状态.开) return;
        状态.开 = false;
        根.hidden = true;
        收色面板();
        收链接框(false);
        环境.栈.关("气泡");
      },
      /* 弹层栈的 关顶 直接调这一组：链接框开着时 Esc 先收输入框、再收气泡 */
      关顶() {
        if (状态.链开) { 收链接框(true); return true; }
        if (状态.色开) { 收色面板(); return true; }
        if (状态.开) { 真.关(); return true; }
        return false;
      },
    };

    /* ===== 选区矩形：coordsAtPos 两端合成（屏幕坐标，面板在画布层里跟着缩放） ===== */
    function 选区矩形(view) {
      const sel = view.state.selection;
      const a = view.coordsAtPos(sel.from);
      const b = view.coordsAtPos(sel.to);
      const left = Math.min(a.left, b.left);
      return {
        left: left, width: Math.max(a.right, b.right) - left,
        top: Math.min(a.top, b.top), bottom: Math.max(a.bottom, b.bottom),
      };
    }
    /* 弹层摆进视口：上面放不下放下方，左右夹进视口（元素先可见才量得到尺寸，
       所以先 hidden → 量 → 摆，或已经可见直接重摆） */
    function 摆(锚, 元素, 上方优先) {
      const 宽 = 元素.offsetWidth, 高 = 元素.offsetHeight;
      const vw = window.innerWidth, vh = window.innerHeight;
      let left = Math.round(锚.left + 锚.width / 2 - 宽 / 2);
      left = Math.max(8, Math.min(left, vw - 宽 - 8));
      let top;
      if (上方优先) {
        top = Math.round(锚.top - 高 - 8);
        if (top < 8) top = Math.round(锚.bottom + 8);
      } else {
        top = Math.round(锚.bottom + 8);
        if (top + 高 > vh - 8) top = Math.round(锚.top - 高 - 8);
      }
      top = Math.max(8, Math.min(top, Math.max(8, vh - 高 - 8)));
      元素.style.left = left + "px";
      元素.style.top = top + "px";
    }

    /* ===== 显示条件（见文件头「出现 / 隐藏」）===== */
    function 该显示(view) {
      if (!view || !view.editable || view.composing) return false;
      if (界面忙()) return false;                      /* 插入菜单开着：让位 */
      const TS = 环境.MK.pm.state.TextSelection;
      const sel = view.state.selection;
      if (!(sel instanceof TS) || sel.empty) return false;
      /* 代码块里的内容可以选，但格式按钮没意义 */
      if (sel.$from.parent.type.name === "code_block" || sel.$to.parent.type.name === "code_block") return false;
      /* 焦点在编辑器里，或在气泡自己的输入框里（链接框开着时不失） */
      const active = document.activeElement;
      const 焦点在弹层 = active instanceof Element && 环境.容器.contains(active);
      if (!view.hasFocus() && !焦点在弹层) return false;
      return true;
    }
    function 界面忙() { return 环境.栈.顶名() === "菜单" || 环境.栈.顶名() === "链接浮层"; }

    /* ===== 更新（插件桥每轮编辑器状态变化都调）===== */
    function 更新(view) {
      if (!状态.开) {
        if (该显示(view)) {
          显示();
          重摆(view);
          /* 关联面板：色面板 / 链接框如果开着跟着重摆（理论上不该开着） */
        }
        return;
      }
      if (!该显示(view)) { 真.关(); return; }
      重摆(view);
    }
    function 重摆(view) {
      const v = view || 得视图();
      if (!v) return;
      摆(选区矩形(v), 根, true);
      if (状态.链开) 摆链接框();
      if (状态.色开) 摆色面板();
    }

    /* ===== 通用：气泡里的按钮（mousedown 阻止默认 = 不抢编辑器焦点）===== */
    function 建(类名, 题名, svg) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = 类名;
      b.title = 题名;
      b.setAttribute("aria-label", 题名);
      b.addEventListener("mousedown", function (e) { e.preventDefault(); });
      根.appendChild(b);
      if (svg) b.innerHTML = svg;
      return b;
    }

    /* ===== 命令按钮：粗体 / 斜体 / 删除线（点完光标回到选区、格式立刻生效）===== */
    function 命令钮(名, 题名, svg, 命令键, 载荷) {
      const b = 建(名, 题名, svg);
      b.addEventListener("click", function () {
        const v = 得视图();
        if (!v || !v.editable) return;
        环境.命令(命令键, 载荷);
      });
      return b;
    }

    /* ===== 字色：色板面板（挂在字色钮下方）；清除颜色直接剥色 ===== */
    let 色钮 = null;
    function 建色面板() {
      for (const [名, 值] of 色板) {
        const 块 = document.createElement("button");
        块.type = "button";
        块.className = "note-color";
        块.title = 名;
        块.setAttribute("aria-label", "字色 " + 名);
        块.style.background = 值;
        块.addEventListener("mousedown", function (e) { e.preventDefault(); });
        块.addEventListener("click", function () { 环境.设色(值); 收色面板(); });
        色面板.appendChild(块);
      }
    }
    function 摆色面板() {
      if (!色钮 || !状态.色开) return;
      const r = 色钮.getBoundingClientRect();
      摆({ left: r.left, width: r.width, top: r.top, bottom: r.bottom }, 色面板, false);
    }
    function 展色面板() {
      if (状态.色开) { 收色面板(); return; }
      状态.色开 = true;
      环境.配色();
      色面板.hidden = false;
      摆色面板();
      环境.栈.开("字色", function () { 收色面板(); });
    }
    function 收色面板() {
      if (!状态.色开) return;
      状态.色开 = false;
      色面板.hidden = true;
      环境.栈.关("字色");
    }

    /* ===== 链接输入框（气泡「链接」和 Ctrl+K 共用）===== */
    function 取预填(范围) {
      return 环境.取链接(范围) || "";
    }
    function 摆链接框() {
      const v = 得视图();
      if (!v) return;
      const 锚 = 选区矩形(v);
      摆(锚, 链接框, true);
    }
    function 展链接框() {
      const v = 得视图();
      if (!v) return false;
      const sel = v.state.selection;
      if (sel.empty) return false;
      状态.范围 = { from: sel.from, to: sel.to };
      状态.脚手架 = null;
      状态.链开 = true;
      地址输入.value = 取预填(状态.范围);
      环境.配色();
      链接框.hidden = false;
      显示();                                  /* 气泡先登记（栈底），链接框再登记（栈顶） */
      摆链接框();
      地址输入.focus();
      地址输入.select();
      环境.栈.开("链接框", function () { 收链接框(true); });
      return true;
    }
    function 收链接框(还焦点) {
      if (!状态.链开) return;
      状态.链开 = false;
      链接框.hidden = true;
      环境.栈.关("链接框");
      /* 取消时撤掉 Ctrl+K 插进来的空链接段（有选区的路径没插过东西，不用撤） */
      if (状态.脚手架) { 环境.撤脚手架(状态.脚手架); 状态.脚手架 = null; }
      const v = 得视图();
      if (v && 还焦点) v.focus();
    }
    function 提交链接() {
      const 地址 = String(地址输入.value || "").trim();
      if (!环境.地址放行(地址)) {
        环境.提示(环境.文案.linkBadHint || "链接地址只能是 http(s)、mailto、#锚点 或 _附件/…，这次没有改。");
        地址输入.focus();
        return;
      }
      const 范围 = 状态.范围;
      状态.脚手架 = null;                 /* 提交成功：空链接段转正为真链接，不再撤 */
      收链接框(true);
      if (!范围) return;
      环境.设链接(范围, 地址);
    }
    地址输入.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); 提交链接(); }
      else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); 收链接框(); }
    });
    确定钮.addEventListener("mousedown", function (e) { e.preventDefault(); });
    确定钮.addEventListener("click", function () { 提交链接(); });

    /* ===== Ctrl+K 没选区的入口：插一段空链接文字并选中，再开输入框 =====
       文字存成 [链接文字]()（白名单外的空地址在编辑器里画成不可点的文字），
       取消时由 撤脚手架 撤掉 */
    function 开空链接() {
      const v = 得视图();
      if (!v || !v.editable) return false;
      const 放 = 环境.开空链接文字();
      if (!放) return false;
      状态.范围 = { from: 放.from, to: 放.to };
      状态.脚手架 = { from: 放.from, to: 放.to };
      状态.链开 = true;
      地址输入.value = "";
      环境.配色();
      链接框.hidden = false;
      显示();                                  /* 气泡先登记（栈底），链接框再登记（栈顶） */
      摆链接框();
      地址输入.focus();
      环境.栈.开("链接框", function () { 收链接框(true); });
      return true;
    }

    /* ===== 组装按钮条：粗体、斜体、删除线、字色、清除颜色、链接 ===== */
    const MK = 环境.MK;
    命令钮("note-bubble-b", "粗体 Ctrl+B", 图标.粗体, MK.commonmark.toggleStrongCommand.key);
    命令钮("note-bubble-i", "斜体 Ctrl+I", 图标.斜体, MK.commonmark.toggleEmphasisCommand.key);
    命令钮("note-bubble-s", "删除线 Ctrl+Shift+X", 图标.删除线, MK.gfm.toggleStrikethroughCommand.key);
    色钮 = 建("note-bubble-color", "字色", 图标.字色);
    色钮.addEventListener("click", function () { 展色面板(); });
    建色面板();
    const 清色钮 = 建("note-bubble-clear", "清除颜色", 图标.清除颜色);
    清色钮.addEventListener("click", function () {
      const v = 得视图();
      if (!v || !v.editable) return;
      环境.设色(null);
      收色面板();
    });
    const 链钮 = 建("note-bubble-link", "链接 Ctrl+K", (环境.图标 && 环境.图标.linkIcon) || "");
    链钮.addEventListener("click", function () { 展链接框(); });

    /* ===== 销毁：面板销毁时全部收掉、元素摘掉 ===== */
    function 销毁() {
      状态.链开 = false; 状态.色开 = false; 状态.开 = false;
      根.remove(); 色面板.remove(); 链接框.remove();
    }

    return {
      更新: 更新,
      销毁: 销毁,
      关: 真.关,
      关顶: 真.关顶,
      开着: function () { return 状态.开 || 状态.色开 || 状态.链开; },
      打开链接框: 展链接框,
      开空链接: 开空链接,
    };
  }

  window.笔记气泡 = { 名称: "气泡", 创建: 创建 };
})();
