/* 套件：页面默认用的组件（2.3 起）。页面是普通 HTML，结构用这里的组件搭，基本不写内联样式。
   引入：<link rel="stylesheet" href="../资源/套件/套件.css"> 放 <head>（在 基础.css 之后）；
        <script src="../资源/套件/套件.js"></script> 放在 基础.js 之后、页面脚本之前。
   目录：每个组件的参数、插槽、用法见 资源/套件/<标签>.json（技能的 references/套件目录.md 由它们生成）。
   约定：
   1. 不用 Shadow DOM（和项目自己的组件一样），页面样式、画布桥、笔记都能作用到组件里面；
   2. 内容走插槽，参数走属性；重复的数据（表格的行、步骤条）放数据块——
      <script type="application/json" id="申请数据">[…]</script>，组件写 src="#申请数据" 引用；
   3. 颜色、字号、间距只用 令牌.css 的变量；参数只给档位和对齐方式，不收任意 CSS 值。
   4. 组件里由参数或数据块生成的文字，元素上标 data-x-路径：值是 "@参数名"（这一段显示的是哪个参数）或 "rows.2.name" 这样的数据路径
      （显示的是数据块里的哪一项）。拼页面的预览桥据此做到「点哪一格就选中哪一项」——不给不懂代码的人只看到一个 <x-table>；
      页面运行时没有别的作用，项目自己的组件也可以照这个约定标。
   套件是引擎的一部分（资源/ 随 upgrade 更新），项目里不要改它；项目特有的组件照旧放 原型/组件/<分类>/<标签名>/。 */
(function () {
  "use strict";
  var S = {};

  /* ---------- 小工具 ---------- */

  S.esc = function (s) {
    return String(s === undefined || s === null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  };
  /* 属性 → 文字；没写或空串取默认 */
  S.attr = function (host, name, dft) {
    var v = host.getAttribute(name);
    return v === null || String(v).trim() === "" ? (dft || "") : String(v).trim();
  };
  S.pick = function (v, allowed, dft) {
    v = v === null || v === undefined ? "" : String(v).trim();
    return allowed.indexOf(v) !== -1 ? v : dft;
  };
  /* 布尔属性：只写属性名（required、compact）算 true；写了值时 true / 1 / yes / on 算 true */
  S.bool = function (v, dft) {
    if (v === null || v === undefined) return !!dft;
    v = String(v).trim().toLowerCase();
    if (v === "") return true;
    return v === "true" || v === "1" || v === "yes" || v === "on";
  };
  S.num = function (v, dft, min, max) {
    if (v === null || v === undefined || String(v).trim() === "") return dft;
    var n = Number(v);
    if (!isFinite(n)) return dft;
    if (min !== undefined) n = Math.max(min, n);
    if (max !== undefined) n = Math.min(max, n);
    return n;
  };
  /* 间距档位 → css 值。令牌.css 的间距阶梯是 4px 一档，只定义了 0～6、8、10、12（没有 7、9、11），
     写了没有的档位按默认值处理 */
  var GAPS = ["0", "1", "2", "3", "4", "5", "6", "8", "10", "12"];
  S.gap = function (v, dft) {
    var n = S.pick(v === null || v === undefined ? "" : String(v).trim(), GAPS, String(dft));
    return n === "0" ? "0" : "var(--space-" + n + ")";
  };
  var FLEX_ALIGN = { start: "flex-start", center: "center", end: "flex-end", stretch: "stretch", baseline: "baseline" };
  var FLEX_JUSTIFY = { start: "flex-start", center: "center", end: "flex-end", between: "space-between", around: "space-around", evenly: "space-evenly" };
  S.align = function (v, dft) { return FLEX_ALIGN[S.pick(v, ["start", "center", "end", "stretch", "baseline"], dft)]; };
  S.justify = function (v, dft) { return FLEX_JUSTIFY[S.pick(v, ["start", "center", "end", "between", "around", "evenly"], dft)]; };
  S.tone = function (v, dft) { return S.pick(v, ["info", "success", "warning", "danger"], dft); };
  S.fillIcons = function (root) {
    if (window.基础 && typeof window.基础.fillIcons === "function") window.基础.fillIcons(root);
  };

  /* 组件脚本在 </body> 前加载时内容已经解析完，直接搭；万一在 <head> 里提前加载，等 DOMContentLoaded。
     每个实例只搭一次 */
  S.ready = function (host, build) {
    if (host._built) return;
    if (document.readyState === "loading" && !host.childNodes.length) {
      document.addEventListener("DOMContentLoaded", function () {
        if (host._built) return;
        host._built = true;
        build();
      }, { once: true });
      return;
    }
    host._built = true;
    build();
  };
  /* 页面写在标签里、带 slot="名" 的子元素有没有（name 为空 = 没写 slot 的那些） */
  S.hasSlot = function (host, name) {
    return Array.prototype.some.call(host.childNodes, function (n) {
      return n.nodeType === 1 && (n.getAttribute("slot") || "") === name;
    });
  };
  /* 搭组件的内层 DOM，再把页面写在标签里的内容按 slot 属性挪到对应的挂载点上（和项目组件同一个做法）。
     html 里的 <slot> 只是占位：不带 name 的是默认插槽，没写 slot 的内容都进那里 */
  S.mount = function (host, html) {
    var incoming = Array.prototype.slice.call(host.childNodes);
    host.innerHTML = html;
    var slots = {};
    Array.prototype.forEach.call(host.querySelectorAll("slot"), function (s) { slots[s.getAttribute("name") || ""] = s; });
    incoming.forEach(function (node) {
      var name = node.nodeType === 1 ? (node.getAttribute("slot") || "") : "";
      var target = slots[name] || slots[""];
      if (target) target.appendChild(node);
    });
    S.fillIcons(host);
  };
  /* 数据块：<script type="application/json" id="申请数据">[…]</script>，组件写 src="#申请数据" */
  S.data = function (host) {
    var src = String(host.getAttribute("src") || "").trim();
    var m = /^#([\w\-.\u4e00-\u9fa5]+)$/.exec(src);
    if (!m) return { ok: false, 错误: "src 要写成「#数据块的 id」，现在写的是「" + (src || "空") + "」" };
    var el = document.getElementById(m[1]);
    if (!el) return { ok: false, 错误: "页面里没有 id 为「" + m[1] + "」的数据块" };
    try { return { ok: true, 数据: JSON.parse(el.textContent) }; }
    catch (err) { return { ok: false, 错误: "数据块 " + src + " 不是合法 JSON：" + (err && err.message ? err.message : err) }; }
  };
  /* 数据块要是一个数组，不是就报错 */
  S.list = function (host, d) {
    if (!d.ok) { S.fail(host, d.错误); return null; }
    if (!Array.isArray(d.数据)) { S.fail(host, "数据块要是一个数组 […]"); return null; }
    return d.数据;
  };
  /* 组件的参数或数据写错了不白屏：原位显示一条红色提示带 */
  S.fail = function (host, msg) {
    var tag = host.tagName.toLowerCase();
    host.innerHTML = '<div class="x-error" role="alert">&lt;' + tag + '&gt; ' + S.esc(msg) + '</div>';
    if (window.console && window.console.error) window.console.error("[套件] <" + tag + "> " + msg);
  };

  function define(tag, proto) { customElements.define(tag, proto); }
  /* 没有内层 DOM 的组件（排版容器）：只按参数设样式，页面写的内容原样留在里面 */
  function layout(tag, apply) {
    define(tag, class extends HTMLElement {
      connectedCallback() { var h = this; S.ready(h, function () { apply(h); }); }
    });
  }

  /* ═══════════ 布局 ═══════════ */

  /* x-row：一行里横排。gap 间距档位；align 交叉轴对齐；justify 主轴分布；wrap 排不下时换行 */
  layout("x-row", function (h) {
    h.style.gap = S.gap(h.getAttribute("gap"), 3);
    h.style.alignItems = S.align(h.getAttribute("align"), "center");
    h.style.justifyContent = S.justify(h.getAttribute("justify"), "start");
    if (S.bool(h.getAttribute("wrap"), false)) h.style.flexWrap = "wrap";
  });

  /* x-col：竖排。参数同 x-row（align 缺省为 stretch）；放在 x-grid 里时 span 占几列 */
  layout("x-col", function (h) {
    h.style.gap = S.gap(h.getAttribute("gap"), 3);
    h.style.alignItems = S.align(h.getAttribute("align"), "stretch");
    h.style.justifyContent = S.justify(h.getAttribute("justify"), "start");
    var span = S.num(h.getAttribute("span"), 1, 1, 12);
    if (span > 1) h.style.gridColumn = "span " + span;
  });

  /* x-grid：栅格。cols 是列数（等宽），也可以直接写栅格模板，如 cols="200px 1fr" */
  layout("x-grid", function (h) {
    var cols = S.attr(h, "cols", "");
    var n = /^\d{1,2}$/.test(cols) ? Math.min(12, Math.max(1, Number(cols))) : 0;
    h.style.gap = S.gap(h.getAttribute("gap"), 4);
    h.style.gridTemplateColumns = n ? "repeat(" + n + ", minmax(0, 1fr))"
      : (cols && /^[\w\s.()%,"']+$/.test(cols) ? cols : "repeat(2, minmax(0, 1fr))");
  });

  /* ═══════════ 模式 ═══════════ */

  /* x-page-head：页头。左边标题和说明（title / desc，或同名插槽），右边操作区（插槽 actions） */
  define("x-page-head", class extends HTMLElement { connectedCallback() { var h = this; S.ready(h, function () {
    var title = S.attr(h, "title"), desc = S.attr(h, "desc");
    S.mount(h,
      '<div class="x-page-head">' +
        '<div class="x-page-head__main">' +
          '<slot name="title">' + (title ? '<h1 class="x-page-head__title" data-x-路径="@title">' + S.esc(title) + '</h1>' : '') + '</slot>' +
          '<slot name="desc">' + (desc ? '<p class="x-page-head__desc" data-x-路径="@desc">' + S.esc(desc) + '</p>' : '') + '</slot>' +
        '</div>' +
        '<div class="x-page-head__actions"><slot name="actions"></slot></div>' +
      '</div>');
  }); } });

  /* x-toolbar：工具条。默认插槽放左边的筛选、搜索；插槽 actions 放右边的按钮 */
  define("x-toolbar", class extends HTMLElement { connectedCallback() { var h = this; S.ready(h, function () {
    S.mount(h,
      '<div class="x-toolbar">' +
        '<div class="x-toolbar__main"><slot></slot></div>' +
        '<div class="x-toolbar__actions"><slot name="actions"></slot></div>' +
      '</div>');
  }); } });

  /* x-card：卡片。title 标题；插槽 actions 放标题右侧的操作；内容放默认插槽。没有 title 也没有 actions 就只有内容 */
  define("x-card", class extends HTMLElement { connectedCallback() { var h = this; S.ready(h, function () {
    var title = S.attr(h, "title");
    var head = title || S.hasSlot(h, "actions")
      ? '<div class="card__head"><span class="card__title"' + (title ? ' data-x-路径="@title"' : '') + '>' + S.esc(title) + '</span>' +
        '<span class="x-card__actions"><slot name="actions"></slot></span></div>'
      : '';
    if (S.bool(h.getAttribute("compact"), false)) h.setAttribute("data-compact", "");
    S.mount(h,
      '<section class="card x-card">' + head +
        '<div class="card__body x-card__body"><slot></slot></div>' +
      '</section>');
  }); } });

  /* x-form：表单栅格。里面放 x-field；cols 一行几列；插槽 foot 放底部按钮（没写就不显示） */
  define("x-form", class extends HTMLElement { connectedCallback() { var h = this; S.ready(h, function () {
    var incoming = Array.prototype.slice.call(h.childNodes);
    var cols = S.num(h.getAttribute("cols"), 2, 1, 4);
    h.innerHTML = '<div class="x-form__fields"></div>' +
      (S.hasSlot(h, "foot") ? '<div class="x-form__foot"><slot name="foot"></slot></div>' : '');
    var fields = h.querySelector(".x-form__fields");
    fields.style.gridTemplateColumns = "repeat(" + cols + ", minmax(0, 1fr))";
    fields.style.gap = S.gap(h.getAttribute("gap"), 4);
    var body = h.ownerDocument.createElement("slot");
    fields.appendChild(body);
    var foot = h.querySelector(".x-form__foot slot");
    incoming.forEach(function (n) {
      var name = n.nodeType === 1 ? (n.getAttribute("slot") || "") : "";
      ((name === "foot" && foot) ? foot : body).appendChild(n);
    });
  }); } });

  /* x-field：表单字段。label 标签；hint 标签下的说明；required 显示必填星号；控件放默认插槽；span 在 x-form 里占几列 */
  define("x-field", class extends HTMLElement { connectedCallback() { var h = this; S.ready(h, function () {
    var label = S.attr(h, "label"), hint = S.attr(h, "hint");
    var span = S.num(h.getAttribute("span"), 1, 1, 4);
    if (span > 1) h.style.gridColumn = "span " + span;
    S.mount(h,
      '<div class="x-field">' +
        (label ? '<label class="x-field__label" data-x-路径="@label">' + S.esc(label) +
          (S.bool(h.getAttribute("required"), false) ? '<em class="x-field__req" aria-hidden="true">*</em>' : '') + '</label>' : '') +
        '<div class="x-field__control"><slot></slot></div>' +
        (hint ? '<p class="x-field__hint" data-x-路径="@hint">' + S.esc(hint) + '</p>' : '') +
      '</div>');
  }); } });

  /* x-desc：描述列表（标签：值）。两种写法：
     数据块 src="#id"：[{ label, value }]，value 里可以写 HTML；
     直接放子元素：每个子元素是一行，用 data-label="标签"。
     cols 分几组；label-width 标签列的宽度（像素） */
  define("x-desc", class extends HTMLElement { connectedCallback() { var h = this; S.ready(h, function () {
    var cols = S.num(h.getAttribute("cols"), 1, 1, 4);
    var lw = S.num(h.getAttribute("label-width"), 120, 40, 400);
    var incoming = Array.prototype.slice.call(h.childNodes);
    h.innerHTML = '<dl class="x-desc"></dl>';
    var dl = h.firstChild;
    dl.style.gridTemplateColumns = "repeat(" + cols + ", minmax(0, 1fr))";
    /* 每一行自己是「标签 | 值」的两列小栅格；标签列宽度相同，行与行之间自然对齐 */
    function addRow(label, value, i) {
      var row = h.ownerDocument.createElement("div");
      row.className = "x-desc__row";
      row.style.gridTemplateColumns = lw + "px minmax(0, 1fr)";
      row.innerHTML = "<dt></dt><dd></dd>";
      row.firstChild.textContent = label === undefined || label === null ? "" : label;
      if (i !== undefined) { row.firstChild.setAttribute("data-x-路径", i + ".label"); row.lastChild.setAttribute("data-x-路径", i + ".value"); }
      row.lastChild.appendChild(value);
      dl.appendChild(row);
    }
    if (h.hasAttribute("src")) {
      var list = S.list(h, S.data(h));
      if (!list) return;
      list.forEach(function (it, i) {
        var label = it && typeof it === "object" ? it.label : it;
        var value = it && typeof it === "object" ? it.value : "";
        var dd = h.ownerDocument.createElement("div");
        /* 值里可以写 HTML（标签、图标） */
        dd.innerHTML = value === undefined || value === null ? "" : String(value);
        addRow(label, dd, i);
      });
      S.fillIcons(h);
      return;
    }
    incoming.forEach(function (n) {
      if (n.nodeType !== 1) return;
      var label = n.getAttribute("data-label") || "";
      n.removeAttribute("data-label");
      addRow(label, n);
    });
  }); } });

  /* x-stat：统计卡。label 名称、value 数值、hint 说明；tone 强调色 */
  define("x-stat", class extends HTMLElement { connectedCallback() { var h = this; S.ready(h, function () {
    var tone = S.tone(h.getAttribute("tone"), "");
    if (tone) h.setAttribute("data-tone", tone);
    var hint = S.attr(h, "hint");
    h.innerHTML =
      '<div class="x-stat">' +
        '<span class="x-stat__label" data-x-路径="@label">' + S.esc(S.attr(h, "label")) + '</span>' +
        '<strong class="x-stat__value" data-x-路径="@value">' + S.esc(S.attr(h, "value")) + '</strong>' +
        (hint ? '<span class="x-stat__hint" data-x-路径="@hint">' + S.esc(hint) + '</span>' : '') +
      '</div>';
  }); } });

  /* x-steps：步骤条 / 进度。数据块 src="#id"：[{ title, desc, state }]，state 是 done / current / todo；
     direction 横排（horizontal）还是竖排（vertical） */
  define("x-steps", class extends HTMLElement { connectedCallback() { var h = this; S.ready(h, function () {
    var list = S.list(h, S.data(h));
    if (!list) return;
    h.innerHTML = '<ol class="x-steps" data-direction="' + S.pick(h.getAttribute("direction"), ["horizontal", "vertical"], "vertical") + '">' + list.map(function (it, i) {
      it = it && typeof it === "object" ? it : { title: it };
      var state = S.pick(it.state, ["done", "current", "todo"], "todo");
      return '<li class="x-steps__item is-' + state + '" data-x-路径="' + i + '.state">' +
        '<span class="x-steps__dot" aria-hidden="true">' + (state === "done" ? '<i data-icon="check"></i>' : '') + '</span>' +
        '<span class="x-steps__text"><strong class="x-steps__title" data-x-路径="' + i + '.title">' + S.esc(it.title) + '</strong>' +
        (it.desc ? '<span class="x-steps__desc" data-x-路径="' + i + '.desc">' + S.esc(it.desc) + '</span>' : '') + '</span>' +
      '</li>';
    }).join("") + '</ol>';
    S.fillIcons(h);
  }); } });

  /* x-table：数据表格。数据块 src="#id"：{ columns: [{ title, key, width, align }], rows: [{ key: 值 }] }；
     单元格的值里可以写 HTML（比如 <span class="tag tag--warning">待审批</span>）；没有行时显示 empty 文案 */
  define("x-table", class extends HTMLElement { connectedCallback() { var h = this; S.ready(h, function () {
    var d = S.data(h);
    if (!d.ok) { S.fail(h, d.错误); return; }
    var cols = d.数据 && Array.isArray(d.数据.columns) ? d.数据.columns : [];
    var rows = d.数据 && Array.isArray(d.数据.rows) ? d.数据.rows : [];
    if (!cols.length) { S.fail(h, "数据块里要有 columns（列）：{ \"columns\": [{ \"title\": \"姓名\", \"key\": \"name\" }], \"rows\": [] }"); return; }
    if (!rows.length) {
      h.innerHTML = '<div class="x-table-wrap"><div class="x-empty x-table__empty">' +
        '<p class="x-empty__title" data-x-路径="@empty">' + S.esc(S.attr(h, "empty", "暂无数据")) + '</p></div></div>';
      return;
    }
    h.innerHTML = '<div class="x-table-wrap"><table class="table x-table"><thead><tr>' +
      cols.map(function (c, i) {
        c = c && typeof c === "object" ? c : { key: String(c) };
        var st = [];
        if (c.width) st.push("width:" + S.num(c.width, 0) + "px");
        if (c.align) st.push("text-align:" + S.pick(c.align, ["left", "center", "right"], "left"));
        return '<th' + (st.length ? ' style="' + st.join(";") + '"' : '') + ' data-x-路径="columns.' + i + '.title">' + S.esc(c.title || c.key || "") + '</th>';
      }).join("") + '</tr></thead><tbody>' +
      rows.map(function (r, ri) {
        r = r && typeof r === "object" ? r : {};
        return '<tr>' + cols.map(function (c) {
          var v = r[c.key];
          return '<td' + (c.align ? ' style="text-align:' + S.pick(c.align, ["left", "center", "right"], "left") + '"' : '') +
            ' data-x-路径="rows.' + ri + '.' + S.esc(c.key) + '">' +
            (v === undefined || v === null ? "" : v) + '</td>';
        }).join("") + '</tr>';
      }).join("") + '</tbody></table></div>';
    S.fillIcons(h);
  }); } });

  /* x-empty：空状态。icon 图标名、title 标题、desc 说明；操作按钮放默认插槽 */
  define("x-empty", class extends HTMLElement { connectedCallback() { var h = this; S.ready(h, function () {
    var desc = S.attr(h, "desc");
    S.mount(h,
      '<div class="x-empty">' +
        '<i data-icon="' + S.esc(S.attr(h, "icon", "search")) + '" class="x-empty__icon" data-x-路径="@icon"></i>' +
        '<p class="x-empty__title" data-x-路径="@title">' + S.esc(S.attr(h, "title", "暂无数据")) + '</p>' +
        (desc ? '<p class="x-empty__desc" data-x-路径="@desc">' + S.esc(desc) + '</p>' : '') +
        (S.hasSlot(h, "") ? '<div class="x-empty__actions"><slot></slot></div>' : '') +
      '</div>');
  }); } });

  /* x-pager：分页。total 总条数、page 当前页、size 每页条数 */
  define("x-pager", class extends HTMLElement { connectedCallback() { var h = this; S.ready(h, function () {
    var total = S.num(h.getAttribute("total"), 0, 0);
    var size = S.num(h.getAttribute("size"), 20, 1);
    var pages = Math.max(1, Math.ceil(total / size));
    var page = Math.min(S.num(h.getAttribute("page"), 1, 1), pages);
    h.innerHTML =
      '<div class="x-pager">' +
        '<span class="x-pager__info" data-x-路径="@total">共 ' + total + ' 条</span>' +
        '<button type="button" class="btn btn--ghost btn--sm"' + (page <= 1 ? " disabled" : "") + '><i data-icon="back"></i>上一页</button>' +
        '<span class="x-pager__page" data-x-路径="@page">第 ' + page + ' / ' + pages + ' 页</span>' +
        '<button type="button" class="btn btn--ghost btn--sm"' + (page >= pages ? " disabled" : "") + '>下一页<i data-icon="arrow-right"></i></button>' +
      '</div>';
    S.fillIcons(h);
  }); } });

  /* x-nav：手机页顶栏。title 标题；back（默认开）显示返回图标；插槽 left / right 放两侧的内容 */
  define("x-nav", class extends HTMLElement { connectedCallback() { var h = this; S.ready(h, function () {
    var back = S.bool(h.getAttribute("back"), true) ? '<i data-icon="back"></i>' : "";
    S.mount(h,
      '<header class="x-nav">' +
        '<span class="x-nav__side"><slot name="left">' + back + '</slot></span>' +
        '<span class="x-nav__title ellipsis" data-x-路径="@title">' + S.esc(S.attr(h, "title")) + '</span>' +
        '<span class="x-nav__side"><slot name="right"></slot></span>' +
      '</header>');
  }); } });

  /* x-dialog：弹窗。标签自己就是遮罩（不写 hidden 时 fixed 铺满视口，见 套件.css），里面是窗体。两种用法：
     状态浮层：写 data-state="名称"，地址带 ?scene=名称 时显示（基础.js 统一处理）；
     普通弹窗：给 id 并写 hidden，用 data-open="id" / data-close="id" 开关。
     title 标题；width 窗体宽度（像素）；close 显示右上角关闭按钮；内容放默认插槽，按钮放插槽 foot */
  define("x-dialog", class extends HTMLElement { connectedCallback() { var h = this; S.ready(h, function () {
    var width = S.num(h.getAttribute("width"), 480, 240, 1200);
    var close = S.bool(h.getAttribute("close"), false);
    S.mount(h,
      '<div class="modal x-dialog__box" style="min-width:0;width:' + width + 'px;max-width:min(' + width + 'px, calc(100vw - 96px))">' +
        '<div class="modal__head"><span class="x-dialog__title" data-x-路径="@title">' + S.esc(S.attr(h, "title")) + '</span>' +
          (close ? '<button type="button" class="btn btn--ghost btn--icon x-dialog__close" aria-label="关闭"><i data-icon="close"></i></button>' : '') +
        '</div>' +
        '<div class="modal__body"><slot></slot></div>' +
        (S.hasSlot(h, "foot") ? '<div class="modal__foot"><slot name="foot"></slot></div>' : '') +
      '</div>');
    var btn = h.querySelector(".x-dialog__close");
    if (btn) btn.addEventListener("click", function () { h.hidden = true; });
  }); } });

  /* x-banner：顶部浮层提示条。标签自己是浮层（套件.css），固定浮在窗口顶部居中，不占页面布局、宽度随内容有上限；
     个别页面放全局提示用，别当页内的一块。tone 是 info / success / warning / danger；文字放默认插槽；
     placement 是 top（默认）/ bottom（贴着窗口底部居中）；closable 显示右侧关闭钮，点了整条隐藏 */
  define("x-banner", class extends HTMLElement { connectedCallback() { var h = this; S.ready(h, function () {
    var closable = S.bool(h.getAttribute("closable"), false);
    S.mount(h,
      '<div class="alert alert--' + S.tone(h.getAttribute("tone"), "info") + ' x-banner"><slot></slot>' +
        (closable ? '<button type="button" class="x-banner__close" aria-label="关闭"><i data-icon="close"></i></button>' : "") +
      '</div>');
    var btn = h.querySelector(".x-banner__close");
    if (btn) btn.addEventListener("click", function () { h.hidden = true; });
  }); } });

  /* x-tabs：选项卡。数据块 src="#id"：[{ title, value, go }]；active 是选中的那一项（value，或从 0 数的序号） */
  define("x-tabs", class extends HTMLElement { connectedCallback() { var h = this; S.ready(h, function () {
    var list = S.list(h, S.data(h));
    if (!list) return;
    var act = S.attr(h, "active");
    var idx = S.num(act, -1);
    h.innerHTML = '<div class="tabs x-tabs">' + list.map(function (t, i) {
      t = t && typeof t === "object" ? t : { title: t };
      var value = t.value === undefined || t.value === null ? "" : String(t.value);
      var on = act !== "" && (value === act || idx === i);
      return '<button type="button" class="tab' + (on ? " is-active" : "") + '"' +
        (t.go ? ' data-go="' + S.esc(t.go) + '"' : "") + ' data-x-路径="' + i + '.title">' + S.esc(t.title === undefined ? "" : t.title) + '</button>';
    }).join("") + '</div>';
  }); } });

  /* ═══════════ 外壳 ═══════════ */

  /* x-shell：后台外壳（左侧导航 + 顶栏 + 内容区）。
     菜单是项目配置，在 原型/组件/公共/菜单.js 的 window.外壳 里（所有页面共用一份，换菜单只改那一处）；
     个别页面要用自己的菜单时写 menu='[{ "icon": "home", "title": "首页", "go": "首页" }]'（go 是目标页名）。
     title 系统名（缺省取 window.外壳.title）；active 当前菜单名；size 是 desktop / wide / mobile（手机档收起侧栏）；
     内容放默认插槽；顶栏右侧的少量控件放插槽 top。弹窗、抽屉这类浮层写在外壳标签外面 */
  define("x-shell", class extends HTMLElement { connectedCallback() { var h = this; S.ready(h, function () {
    var cfg = window.外壳 && typeof window.外壳 === "object" ? window.外壳 : {};
    var menu = cfg.menu;
    if (h.hasAttribute("menu")) {
      try { menu = JSON.parse(h.getAttribute("menu")); }
      catch (err) { S.fail(h, "menu 不是合法 JSON：" + (err && err.message ? err.message : err)); return; }
    }
    if (!Array.isArray(menu)) menu = [];
    var active = S.attr(h, "active");
    var size = S.pick(h.getAttribute("size"), ["desktop", "wide", "mobile"], "desktop");
    var items = menu.map(function (m) {
      m = m && typeof m === "object" ? m : {};
      var name = m.title === undefined ? "" : String(m.title);
      var on = name !== "" && name === active;
      return '<button type="button" class="x-shell__item' + (on ? " is-active" : "") + '"' +
        (m.go ? ' data-go="' + S.esc(m.go) + '"' : "") + (on ? ' aria-current="page"' : "") + '>' +
        (m.icon ? '<i data-icon="' + S.esc(m.icon) + '"></i>' : '') +
        '<span class="x-shell__label ellipsis">' + S.esc(name) + '</span></button>';
    }).join("");
    S.mount(h,
      '<div class="x-shell__root" data-size="' + size + '">' +
        '<aside class="x-shell__side">' +
          '<div class="x-shell__brand"><span class="x-shell__logo"></span><span class="x-shell__label ellipsis" data-x-路径="@title">' + S.esc(S.attr(h, "title", cfg.title || "")) + '</span></div>' +
          '<nav class="x-shell__nav" aria-label="菜单">' + items + '</nav>' +
        '</aside>' +
        '<div class="x-shell__main">' +
          '<header class="x-shell__top"><span class="x-shell__topextra"><slot name="top"></slot></span></header>' +
          '<div class="x-shell__body"><slot></slot></div>' +
        '</div>' +
      '</div>');
  }); } });

  window.套件 = S;
})();
