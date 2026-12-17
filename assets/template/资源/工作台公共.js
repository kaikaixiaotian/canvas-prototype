/* 工作台公共组件（拼清单 / 拼页面共用，给不懂代码的人用的交互积木）：
   - 图标(name)：统一的线性图标，按钮不再用 ↑ ↓ ＋ 这类字符凑合；
   - 下拉选项：每个选项都写成「中文说明 · 原始名」，原始名是写进文件的真实值，
     中文说明是人看得懂的意思——两类人（只看中文 / 要对照文件）都不用猜；
   - 对话框 / 确认：替代浏览器原生 confirm / prompt（原生弹窗会打断、也说不清后果）；
   - 提示条：保存成功 / 失败这类瞬时反馈。
   纯经典脚本，无依赖；window.工作台。 */
(function () {
  "use strict";
  var 图标表 = {
    plus: '<path d="M12 5v14M5 12h14"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>',
    up: '<path d="M12 19V5M5 12l7-7 7 7"/>',
    down: '<path d="M12 5v14M5 12l7 7 7-7"/>',
    undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
    redo: '<path d="M15 14l5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.8.4-1 1-1 1.7M12 17h.01"/>',
    drag: '<path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01"/>',
    chevron: '<path d="M9 6l6 6-6 6"/>',
    chevronDown: '<path d="M6 9l6 6 6-6"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="M21 16l-5-5-8 8"/>',
    type: '<path d="M5 6V4h14v2M12 4v16M9 20h6"/>',
    box: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M4 10h16M10 10v10"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1.5 1.5M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.5-1.5"/>',
    layers: '<path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3 13l9 5 9-5M3 17l9 5 9-5"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.5-4.5"/>',
    save: '<path d="M5 4h11l4 4v12H5z"/><path d="M8 4v5h7V4M8 20v-6h8v6"/>',
    eye: '<path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z"/><circle cx="12" cy="12" r="2.5"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8"/>',
    fit: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
    fork: '<path d="M6 5v5a4 4 0 0 0 4 4h7"/><path d="M14 11l3 3-3 3"/><circle cx="6" cy="4" r="1.6"/>',
    note: '<path d="M5 4h14v12l-4 4H5z"/><path d="M15 20v-4h4M8 9h8M8 13h5"/>',
    flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
    more: '<circle cx="6" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="18" cy="12" r="1.4"/>',
    external: '<path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/>',
    download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
    arrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    zoomIn: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.5-4.5M8 11h6M11 8v6"/>',
    zoomOut: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.5-4.5M8 11h6"/>',
    card: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 14h6"/>',
    flow: '<rect x="3" y="4" width="7" height="6" rx="1.5"/><rect x="14" y="14" width="7" height="6" rx="1.5"/><path d="M10 7h4a3 3 0 0 1 3 3v4"/>',
    page: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>',
    warning: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17h.01"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    edit: '<path d="M4 20h4l11-11-4-4L4 16v4z"/><path d="M13 7l4 4"/>',
    stack: '<rect x="7" y="3" width="13" height="10" rx="2"/><rect x="4" y="11" width="13" height="10" rx="2"/>',
    swap: '<path d="M7 8h11M15 5l3 3-3 3M17 16H6M9 13l-3 3 3 3"/>',
    button: '<rect x="3" y="7" width="18" height="10" rx="3"/><path d="M8 12h8"/>',
    input: '<rect x="3" y="7" width="18" height="10" rx="2.5"/><path d="M7 10v4"/>',
    textarea: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M7 9h7M7 12h10M7 15h5"/>',
    hr: '<path d="M3 12h18"/><circle cx="12" cy="6" r="1"/><circle cx="12" cy="18" r="1"/>',
    list: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="5" cy="6" r="1"/><circle cx="5" cy="12" r="1"/><circle cx="5" cy="18" r="1"/>',
    switch: '<rect x="3" y="7" width="18" height="10" rx="5"/><circle cx="16" cy="12" r="3"/>',
    text: '<path d="M4 7h16M4 12h16M4 17h10"/>',
    box2: '<rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/><path d="M11 7h4a2 2 0 0 1 2 2v4"/>',
    minus: '<path d="M5 12h14"/>',
    paint: '<path d="M12 3a9 9 0 1 0 0 18c1.4 0 2-.9 2-1.8 0-1.4-1-1.7-1-2.7 0-.8.6-1.5 1.6-1.5H17a4 4 0 0 0 4-4c0-4.4-4-8-9-8z"/><circle cx="7.5" cy="10.5" r="1"/><circle cx="10.5" cy="7" r="1"/><circle cx="15" cy="7.5" r="1"/>',
    sliders: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
    monitor: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
    tablet: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M11 18h2"/>',
    phone: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
    eyeOff: '<path d="M3 3l18 18M10.6 6.2A9.7 9.7 0 0 1 12 6c6 0 9.5 6 9.5 6a16 16 0 0 1-3 3.7M6.2 6.6A16 16 0 0 0 2.5 12s3.5 6 9.5 6c1.6 0 3-.4 4.2-1M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    refresh: '<path d="M20 11a8 8 0 0 0-14.3-4.9L4 8M4 4v4h4M4 13a8 8 0 0 0 14.3 4.9L20 16M20 20v-4h-4"/>',
    sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/>',
    cursor: '<path d="M5 3l14 8-6 1.6L10 19z"/>',
    duplicate: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>'
  };
  function 图标(name, size) {
    var inner = 图标表[name] || 图标表.info;
    return '<svg class="wb-ic" width="' + (size || 16) + '" height="' + (size || 16) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + inner + '</svg>';
  }

  /* 下拉选项文字：「中文说明 · 原始名」；两者相同或没有原始名时只写一个 */
  function 选项文字(中文, 原始, 说明) {
    var a = String(中文 === undefined || 中文 === null ? "" : 中文), b = String(原始 === undefined || 原始 === null ? "" : 原始);
    var text = a && b && a !== b ? a + " · " + b : (a || b);
    return 说明 ? text + " · " + 说明 : text;
  }
  /* 填下拉：选项 = [{ 值, 中文, 原始, 说明, 次, 禁用 }]；当前值不在选项里时补一条「原值」让人看见并能改掉。
     次：弹层右侧的灰色补充说明（如文件名），不写进文字里。 */
  function 填下拉(select, 选项, 当前值, 原值说明) {
    select.innerHTML = "";
    var cur = 当前值 === undefined || 当前值 === null ? "" : String(当前值);
    var hit = false;
    选项.forEach(function (o) {
      var op = document.createElement("option");
      op.value = o.值 === undefined || o.值 === null ? "" : String(o.值);
      op.textContent = 选项文字(o.中文, o.原始, o.说明);
      if (o.次 !== undefined && o.次 !== null && o.次 !== "") op.setAttribute("data-wb次", String(o.次));
      if (o.禁用) op.disabled = true;
      if (op.value === cur && !o.禁用) hit = true;
      select.appendChild(op);
    });
    if (cur !== "" && !hit) {
      var extra = document.createElement("option");
      extra.value = cur; extra.textContent = cur + (原值说明 || "（文件里现在的写法）");
      extra.className = "wb-raw-value";
      select.appendChild(extra);
    }
    select.value = cur;
    if (select._wbSelUpd) select._wbSelUpd();
    return select;
  }
  function 下拉选项(值, 中文, 原始, 说明, 次) { return { 值: 值, 中文: 中文, 原始: 原始 === undefined ? 值 : 原始, 说明: 说明, 次: 次 }; }

  /* ---------- 模糊匹配（页面库、组件库、下拉里的筛选共用一份） ----------
     查询按空格拆成几个词，每个词都要对上；一个词对一段文字的打分：
       子串 100 起（越靠前、文字越短越高）＞ 按顺序出现的字 60 起 ＞ 拼音首字母 50 起（查询是纯英文字母时）＞ 字有重叠 20 起（容错）
     例：「cy」「cyb」能搜到「成员列表」，「shouye」不行（只有首字母，不带全拼表），「成员 列表」两个词都要求对上。
     拼音首字母用 Intl.Collator("zh") 比较 23 个声母边界字得到，不带的字表、不查接口；环境里没有中文排序（自检不过）就只按前几种匹配。
     模糊匹配(项, 查询) → 对上的那些项，按得分从高到低（项是字符串，或带 文本 字段的对象；查询为空原样返回） */
  var 首字母函数 = null;
  function 首字母(ch) {
    if (首字母函数) return 首字母函数(ch);
    var 取 = null;
    try {
      var c = new Intl.Collator("zh");
      var 界 = "啊芭擦搭蛾发噶哈击喀垃妈拿哦啪期然撒塌挖昔压匝", 母 = "ABCDEFGHJKLMNOPQRSTWXYZ";
      var 依次 = true;
      for (var i = 1; i < 界.length; i += 1) if (c.compare(界.charAt(i - 1), 界.charAt(i)) >= 0) { 依次 = false; break; }
      if (依次) {
        var 缓 = {};
        取 = function (ch2) {
          if (ch2 in 缓) return 缓[ch2];
          var out = "Z";
          for (var k = 0; k < 界.length; k += 1) if (c.compare(ch2, 界.charAt(k)) < 0) { out = k ? 母.charAt(k - 1) : ""; break; }
          缓[ch2] = out;
          return out;
        };
      }
    } catch (err) { 取 = null; }
    首字母函数 = 取 || function () { return ""; };
    return 首字母函数(ch);
  }
  function 双字(s) {
    var out = [], a = Array.from(s);
    for (var i = 0; i + 1 < a.length; i += 1) out.push(a[i] + a[i + 1]);
    return out;
  }
  function 词分(text, term) {
    var t = String(text).toLowerCase(), q = String(term).toLowerCase();
    if (!q) return 1;
    var at = t.indexOf(q);
    if (at >= 0) return 100 + Math.max(0, 20 - at) - Math.min(20, t.length - q.length);
    var j = 0, 上 = -1, 间隔 = 0;
    for (var i = 0; i < t.length && j < q.length; i += 1) {
      if (t.charAt(i) !== q.charAt(j)) continue;
      if (上 >= 0) 间隔 += i - 上 - 1;
      上 = i; j += 1;
    }
    if (j === q.length) return 60 - Math.min(30, 间隔);
    if (/^[a-z]+$/.test(q)) {
      var py = "", 字 = Array.from(String(text));
      for (var k = 0; k < 字.length; k += 1) py += 字[k].charCodeAt(0) > 255 ? 首字母(字[k]) : 字[k].toLowerCase();
      var p2 = py.toLowerCase().indexOf(q);
      if (p2 >= 0) return 50 - Math.min(20, p2);
    }
    var a = 双字(t), b = 双字(q);
    if (a.length && b.length) {
      var 同 = 0;
      b.forEach(function (g) { if (a.indexOf(g) >= 0) 同 += 1; });
      var 相似 = 2 * 同 / (a.length + b.length);
      if (相似 >= 0.5) return 20 + 相似 * 20;
    }
    return 0;
  }
  function 模糊匹配(项, 查询) {
    var 词 = String(查询 || "").trim().toLowerCase().split(/\s+/).filter(Boolean);
    var 出 = [];
    (项 || []).forEach(function (it) {
      var text = typeof it === "string" ? it : (it && it.文本) || "";
      var 分 = 0;
      for (var i = 0; i < 词.length; i += 1) {
        var s = 词分(text, 词[i]);
        if (!s) return;
        分 += s;
      }
      出.push({ 项: it, 分: 分, 长: String(text).length, 序: 出.length });
    });
    出.sort(function (a, b) { return b.分 - a.分 || a.长 - b.长 || a.序 - b.序; });
    return 出.map(function (x) { return x.项; });
  }

  /* ---------- 美化下拉：原生 <select> 仍是唯一事实源，外面包一层统一好看的自定义界面 ----------
     - 触发钮显示当前选中项文字；点开是自定义弹层（统一样式、悬停 / 选中 / 禁用态、可滚动）；
     - 选择时把值写回 <select> 并触发 change（冒泡的，和原生一样），既有 onchange 逻辑一行不用改；
     - 弹层是 <select> 包裹层的子节点、position:fixed（配合偏移补偿，对话框遮罩的 backdrop-filter
       也不影响定位），包裹层被重建时弹层随之销毁，不泄漏；
     - 弹层每次打开都按 <select> 当前选项重画；填下拉() 重新填选项后经 _wbSelUpd 自动同步；
       别处直接改了选项（innerHTML、option 的文字、disabled）由 MutationObserver 同步，select.value 改了调 刷新下拉()。
     - 选项 ≥ 10 个时弹层顶上带筛选框（模糊匹配），打开就能打字筛；上下键在筛出来的行里走，回车选中。
     - 弹层里可以滚动（页面滚动才关弹层，弹层自己滚动不关）。 */
  var 弹层序号 = 0;
  function 美化下拉(select) {
    if (!select || select._wb美化) return select;
    select._wb美化 = true;
    var wrap = el("div", "wb-select");
    if (select.parentNode) select.parentNode.insertBefore(wrap, select);
    wrap.appendChild(select);
    var btn = el("button", "wb-select__btn"); btn.type = "button";
    btn.setAttribute("aria-haspopup", "listbox");
    btn.setAttribute("aria-expanded", "false");
    wrap.appendChild(btn);
    var pop = el("div", "wb-select__pop");
    pop.setAttribute("role", "listbox");
    pop.hidden = true;
    wrap.appendChild(pop);
    var 打开 = false, 活动序 = -1, 行表 = [];

    function 当前选项() { return select.selectedOptions && select.selectedOptions[0] || null; }
    function 刷新按钮() {
      var op = 当前选项();
      btn.textContent = op ? op.textContent : "";
      btn.classList.toggle("is-empty", !op || op.value === "");
      btn.classList.toggle("is-raw", !!(op && op.classList.contains("wb-raw-value")));
      btn.disabled = !!select.disabled;
      btn.title = btn.textContent;
    }
    function 外点(e) { if (!pop.contains(e.target) && !btn.contains(e.target)) 关闭(); }
    /* 页面滚了要关弹层（按钮走了，弹层还停在原地就错了）；弹层自己内部的滚动不算——
       以前不分开，列表一滚就被当成页面滚动，弹层立刻关掉，长列表根本滚不动 */
    function 滚动(e) { if (pop.contains(e.target)) return; 关闭(); }
    function 关闭() {
      if (!打开) return;
      打开 = false; pop.hidden = true; btn.setAttribute("aria-expanded", "false");
      document.removeEventListener("mousedown", 外点, true);
      window.removeEventListener("resize", 关闭);
      window.removeEventListener("scroll", 滚动, true);
    }
    /* 弹层的「活动范围」：按钮往上最近一个会裁剪内容的祖先（overflow 非 visible，比如右侧属性面板、
       对话框、表格包裹层），用它和视口求出可视区间；一个都找不到就只用视口。
       弹层是 position:fixed，不会被这些祖先裁掉，以前只按视口夹，弹层一宽（长选项撑到 420px）
       就从面板左缘横出去压在画布上——面板越窄伸出去越多 */
    function 可视区() {
      var 左 = 8, 右 = window.innerWidth - 8;
      var n = btn.parentNode;
      while (n && n !== document.body && n.parentNode) {
        var s = n.currentStyle || getComputedStyle(n);
        if (s.overflowX !== "visible" || s.overflowY !== "visible") {
          var cr = n.getBoundingClientRect();
          if (cr.right - cr.left >= 80) {
            var 条 = n.offsetWidth - n.clientWidth;   /* 竖向滚动条占的宽：弹层别压在滚动条上 */
            左 = Math.max(左, cr.left + 6);
            右 = Math.min(右, cr.right - 条 - 6);
          }
          break;   /* 只看最近一层：更外层的裁剪容器只会更宽，夹最近的才贴合「它所在的容器」 */
        }
        n = n.parentNode;
      }
      if (右 - 左 < 80) { 左 = 8; 右 = window.innerWidth - 8; }   /* 容器几乎没宽（被折叠之类）时退回视口 */
      return { 左: 左, 右: 右 };
    }
    function 定位() {
      /* 先贴到 (0,0) 探测「固定定位真正的原点」：遇到 backdrop-filter / transform 这类
         会改写固定定位包含块的祖先时，probe 不在视口左上角，把差值补回去 */
      pop.style.maxHeight = ""; pop.style.minWidth = ""; pop.style.maxWidth = "";
      pop.style.visibility = "hidden"; pop.style.left = "0px"; pop.style.top = "0px";
      var probe = pop.getBoundingClientRect();
      var offX = probe.left, offY = probe.top;
      var r = btn.getBoundingClientRect();
      var 区 = 可视区();
      var 右距 = 区.右 - r.left;
      /* 弹层从按钮左缘往右展开：按钮右边放得下一个窄弹层（≥120px）时就地展开，最宽到容器右缘为止；
         放不下才往左收。宽也按容器夹：容器比弹层的 180px 最小宽还窄时连最小宽一起压，不再横跨出去 */
      if (右距 >= 120) {
        pop.style.minWidth = Math.min(180, Math.max(96, 右距)) + "px";
        pop.style.maxWidth = Math.max(96, Math.min(420, 右距)) + "px";
      } else {
        pop.style.minWidth = "96px";
        pop.style.maxWidth = Math.max(96, Math.min(420, 区.右 - 区.左)) + "px";
      }
      var 上方 = r.top - 6, 下方 = window.innerHeight - r.bottom - 6;
      var 高 = pop.offsetHeight;
      var 朝上 = 下方 < 高 && 上方 > 下方;      /* 下方放不下、且上方更宽裕时才朝上弹 */
      /* 剩余空间不足自然高度时限高（内部滚动），保证弹层完整落在窗口里，不再伸到屏幕外 */
      pop.style.maxHeight = Math.max(120, Math.min(288, 朝上 ? 上方 : 下方)) + "px";
      高 = pop.offsetHeight;
      var y = 朝上 ? Math.max(6, r.top - 6 - 高) : r.bottom + 6;
      var 宽 = pop.offsetWidth;
      var x = 右距 >= 120 ? r.left : Math.max(区.左, Math.min(r.left, 区.右 - 宽));
      pop.style.left = (x - offX) + "px";
      pop.style.top = (y - offY) + "px";
      pop.style.visibility = "";
    }
    function 可选行() { return 行表.filter(function (row) { return !row.hidden && !select.options[row._i].disabled; }); }
    function 亮活动() {
      行表.forEach(function (row, i) { row.classList.toggle("active", i === 活动序); });
      if (活动序 >= 0 && 行表[活动序]) {
        if (行表[活动序].scrollIntoView) 行表[活动序].scrollIntoView({ block: "nearest" });
        btn.setAttribute("aria-activedescendant", 行表[活动序].id);
      }
    }
    /* 选项多（≥ 10 个）时弹层顶上带一个筛选框：边打边筛，和页面库、组件库用同一个模糊匹配（子串 / 按顺序的字 / 拼音首字母） */
    var 搜索框 = null;
    function 画弹层() {
      pop.innerHTML = "";
      行表 = [];
      搜索框 = null;
      if (select.options.length >= 10) {
        搜索框 = el("input", "wb-select__search");
        搜索框.type = "text";
        搜索框.placeholder = "打几个字筛选（支持拼音首字母）";
        搜索框.setAttribute("aria-label", "筛选选项");
        搜索框.autocomplete = "off";
        搜索框.addEventListener("input", function () { 筛选(this.value); });
        pop.appendChild(搜索框);
      }
      Array.prototype.forEach.call(select.options, function (op, i) {
        var row = el("div", "wb-select__opt"
          + (op.disabled ? " is-dis" : "") + (op.selected ? " is-sel" : "")
          + (op.value === "" ? " is-empty" : "") + (op.classList.contains("wb-raw-value") ? " is-raw" : ""));
        row.id = "wb-selopt-" + (++弹层序号);
        row.setAttribute("role", "option");
        row.setAttribute("aria-selected", op.selected ? "true" : "false");
        row.appendChild(el("span", "wb-select__opt-text", op.textContent));
        var 次 = op.getAttribute("data-wb次");
        if (次) row.appendChild(el("span", "wb-select__opt-sub", 次));
        if (op.selected && !op.disabled) row.appendChild(el("span", "wb-select__tick", "✓"));
        row._i = i;
        row._文本 = op.textContent + " " + (次 || "");
        row.onclick = function () { if (!op.disabled) 选中(i); };
        行表.push(row); pop.appendChild(row);
      });
    }
    function 筛选(q) {
      var 词 = String(q || "").trim();
      var 命中 = 词 ? 模糊匹配(行表.map(function (row) { return { 行: row, 文本: row._文本 }; }), 词).map(function (x) { return x.行; }) : null;
      行表.forEach(function (row) { row.hidden = !!词 && 命中.indexOf(row) < 0; });
      var 旧 = pop.querySelector(".wb-select__empty");
      if (旧) 旧.remove();
      var 可 = 可选行();
      if (词 && !可.length) pop.appendChild(el("div", "wb-select__empty", "没有匹配的选项"));
      活动序 = 可.length ? 可[0]._i : -1;
      亮活动();
    }
    function 选中(i) {
      var op = select.options[i];
      if (!op || op.disabled) return;
      var changed = select.value !== op.value;
      select.value = op.value;
      刷新按钮(); 关闭();
      if (changed) select.dispatchEvent(new Event("change", { bubbles: true }));   /* 和原生一样冒泡：挂在容器上的统一处理才收得到 */
      btn.focus();
    }
    function 打开弹层() {
      if (select.disabled || select.options.length === 0) return;
      画弹层();
      /* 活动行：选中的那一项（它可见、可用时），否则第一个可用的 */
      活动序 = -1;
      var 选中序 = -1;
      Array.prototype.forEach.call(select.options, function (op, i) { if (op.selected && !op.disabled && 选中序 < 0) 选中序 = i; });
      if (选中序 >= 0 && !行表[选中序].hidden) 活动序 = 选中序;
      else { var 可 = 可选行(); 活动序 = 可.length ? 可[0]._i : -1; }
      打开 = true; pop.hidden = false; 定位(); 亮活动();
      btn.setAttribute("aria-expanded", "true");
      document.addEventListener("mousedown", 外点, true);
      window.addEventListener("resize", 关闭);
      window.addEventListener("scroll", 滚动, true);
      /* 带筛选框时光标直接落进去，打开就能打字 */
      if (搜索框) { 搜索框.value = ""; 搜索框.focus(); }
    }
    function 挪动(dir) {
      var 可 = 可选行();
      if (!可.length) return;
      var 位 = 可.indexOf(行表[活动序]);
      if (位 < 0) 活动序 = dir > 0 ? 可[0]._i : 可[可.length - 1]._i;
      else 活动序 = 可[(位 + dir + 可.length) % 可.length]._i;
      亮活动();
    }
    function 键盘(e) {
      var 在筛选框 = !!搜索框 && e.target === 搜索框;
      if (!打开) {
        if (!在筛选框 && (e.key === "Enter" || e.key === " " || e.key === "ArrowDown" || e.key === "ArrowUp")) { e.preventDefault(); e.stopPropagation(); 打开弹层(); }
        return;
      }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); e.stopPropagation(); 挪动(e.key === "ArrowDown" ? 1 : -1); }
      else if (e.key === "Enter" || (e.key === " " && !在筛选框)) {
        e.preventDefault(); e.stopPropagation();
        if (活动序 >= 0) 选中(活动序);
      } else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); 关闭(); btn.focus(); }
      else if (e.key === "Tab") { 关闭(); }
    }
    /* 键盘事件绑在包裹层上：触发钮和弹层里的筛选框都在里面 */
    wrap.addEventListener("keydown", 键盘);
    btn.addEventListener("click", function () { if (打开) 关闭(); else 打开弹层(); });
    刷新按钮();
    select._wbSelUpd = function () { 刷新按钮(); if (打开) { 画弹层(); 定位(); } };
    /* 别处直接改了选项（innerHTML 重建、改某个 option 的文字、改 disabled）也同步到按钮：
       不用每处都记得调 刷新下拉 */
    if (typeof MutationObserver === "function") {
      new MutationObserver(function () { select._wbSelUpd(); }).observe(select, { childList: true, subtree: true, attributes: true, attributeFilter: ["selected", "disabled"] });
    }
    return select;
  }
  /* 选项被程序改了以后（改了 select.value、换了 option 文字）同步一下触发钮 */
  function 刷新下拉(select) { if (select && select._wbSelUpd) select._wbSelUpd(); }
  /* 让被美化的下拉获得焦点：焦点落在触发钮上（select 本体已隐藏） */
  function 聚焦下拉(select) {
    if (select && select._wb美化) { var btn = select.parentNode.querySelector(".wb-select__btn"); if (btn) btn.focus(); }
    else if (select && select.focus) select.focus();
  }

  /* ---------- 对话框 ---------- */
  var mask = null;
  function 取遮罩() {
    if (mask) return mask;
    mask = document.createElement("div");
    mask.className = "wb-mask"; mask.hidden = true;
    mask.innerHTML = '<div class="wb-dialog" role="dialog" aria-modal="true"><div class="wb-dialog__head"></div><div class="wb-dialog__body"></div>' +
      '<div class="wb-dialog__foot"><button type="button" class="wb-btn" data-act="cancel"></button><button type="button" class="wb-btn wb-btn--primary" data-act="ok"></button></div></div>';
    document.body.appendChild(mask);
    return mask;
  }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  /* 对话框({ 标题, 说明, 输入:{ 标签, 值, 提示, 校验 }, 选择:{ 标签, 选项, 值 }, 确定文字, 取消文字, 危险 }) → Promise<值|true|null>
     null = 取消；只有输入框时解析为输入框的值；只有下拉时解析为选中的值；两个都有时解析为 { 输入, 选择 }。 */
  function 对话框(opt) {
    var m = 取遮罩(), dlg = m.querySelector(".wb-dialog"), head = m.querySelector(".wb-dialog__head"), body = m.querySelector(".wb-dialog__body");
    var okBtn = m.querySelector('[data-act="ok"]'), cancelBtn = m.querySelector('[data-act="cancel"]');
    head.innerHTML = ""; body.innerHTML = "";
    head.appendChild(el("h2", "wb-dialog__title", opt.标题 || "请确认"));
    if (opt.说明) head.appendChild(el("p", "wb-dialog__desc", opt.说明));
    var input = null, select = null, err = null;
    if (opt.输入) {
      var wrap = el("label", "wb-field");
      wrap.appendChild(el("span", "wb-field__label", opt.输入.标签 || ""));
      input = el("input"); input.type = "text"; input.value = opt.输入.值 || ""; input.placeholder = opt.输入.提示 || ""; input.maxLength = opt.输入.最大长度 || 200;
      wrap.appendChild(input); body.appendChild(wrap);
    }
    if (opt.选择) {
      var sw = el("div", "wb-field");
      sw.appendChild(el("span", "wb-field__label", opt.选择.标签 || ""));
      select = el("select"); 填下拉(select, opt.选择.选项 || [], opt.选择.值 === undefined ? "" : opt.选择.值);
      sw.appendChild(select); body.appendChild(sw);
      美化下拉(select);   /* 必须在 select 挂到 DOM 之后：美化下拉把 select 包进新包裹层 */
    }
    if (opt.输入 && opt.输入.校验) { err = el("p", "wb-field__error"); err.hidden = true; body.appendChild(err); }
    if (opt.内容) body.appendChild(typeof opt.内容 === "string" ? el("p", "wb-dialog__note", opt.内容) : opt.内容);
    okBtn.textContent = opt.确定文字 || "确定"; okBtn.className = "wb-btn " + (opt.危险 ? "wb-btn--danger" : "wb-btn--primary");
    cancelBtn.textContent = opt.取消文字 || "取消";
    m.hidden = false;
    var done = false;
    function 关闭(result) {
      if (done) return; done = true;
      m.hidden = true; m.onkeydown = null; dlg.onkeydown = null;
      if (opt.关闭后) opt.关闭后();
      resolve(result);
    }
    function 校验() {
      if (!opt.输入 || !opt.输入.校验) return "";
      var msg = opt.输入.校验(input.value, select ? select.value : undefined);
      if (err) { err.textContent = msg || ""; err.hidden = !msg; }
      return msg;
    }
    function 结果() {
      if (input && select) return { 输入: input.value, 选择: select.value };
      return input ? input.value : select ? select.value : true;
    }
    function 确定() {
      if (校验()) { if (input) { input.focus(); input.select(); } return; }
      关闭(结果());
    }
    function onKey(e) {
      if (e.key === "Escape") { e.stopPropagation(); 关闭(null); }
      else if (e.key === "Enter" && !(select && document.activeElement === select)) { e.preventDefault(); 确定(); }
    }
    okBtn.onclick = 确定; cancelBtn.onclick = function () { 关闭(null); };
    dlg.onkeydown = onKey;
    m.onclick = function (e) { if (e.target === m) 关闭(null); };
    var resolve;
    var p = new Promise(function (r) { resolve = r; });
    setTimeout(function () { if (input) { input.focus(); input.select(); } else if (select) 聚焦下拉(select); else okBtn.focus(); }, 0);
    return p;
  }
  function 确认(标题, 说明, 确定文字, 危险) { return 对话框({ 标题: 标题, 说明: 说明, 确定文字: 确定文字 || "确定", 危险: !!危险 }).then(function (v) { return v !== null; }); }
  function 输入(标题, 说明, 输入项, 确定文字) { return 对话框({ 标题: 标题, 说明: 说明, 输入: 输入项, 确定文字: 确定文字 }); }

  /* ---------- 提示条 ---------- */
  var toastTimer = null, toastEl = null;
  function 提示(text, 类型) {
    if (!toastEl) { toastEl = el("div", "wb-toast"); toastEl.setAttribute("role", "status"); document.body.appendChild(toastEl); }
    toastEl.className = "wb-toast" + (类型 ? " wb-toast--" + 类型 : "");
    toastEl.innerHTML = 图标(类型 === "err" ? "warning" : 类型 === "ok" ? "check" : "info") + "<span></span>";
    toastEl.querySelector("span").textContent = text;
    toastEl.classList.add("is-show");
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { toastEl.classList.remove("is-show"); }, 3200);
  }

  /* ---------- 本地记忆（面板开合这类小偏好） ---------- */
  function 记住(key, value) { try { if (value === undefined) return localStorage.getItem("画布工作台:" + key); localStorage.setItem("画布工作台:" + key, String(value)); } catch (e) { return null; } }
  function 忘掉(key) { try { localStorage.removeItem("画布工作台:" + key); } catch (e) { /* 隐私模式等 */ } }

  function 转义(text) { return String(text === undefined || text === null ? "" : text).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function 文件基名(file) { return String(file || "").split("?")[0].split("/").pop().replace(/\.(html|page\.js)$/i, ""); }
  function 文件参数(file) { var i = String(file || "").indexOf("?"); return i < 0 ? "" : String(file).slice(i + 1); }
  function 名称非法(name) { return /[<>]/.test(String(name || "")); }

  /* 颜色名归一：文件里可能写 orange / red 这类颜色名，面板上按同一个颜色显示和选中 */
  var 颜色名 = { orange: "#d48806", gold: "#d48806", red: "#f5222d", crimson: "#f5222d", blue: "#0958d9", green: "#389e0d", purple: "#722ed1", black: "#1f2327", gray: "#667085", grey: "#667085", white: "#ffffff" };
  function 归一色(v) { var s = String(v || "").trim().toLowerCase(); return /^[a-z]+$/.test(s) ? (颜色名[s] || s) : s; }
  /* 色板(host, 色表, 当前值, onPick)：色表 = [{ 值, 中文 }]（值 "" = 默认）。
     onPick(值, 事件)：点色块时 事件 为 undefined；用自定义取色器时为 "input"（连续）或 "change"（松手）。 */
  function 色板(host, 色表, 当前值, onPick) {
    host.innerHTML = "";
    host.classList.add("wb-swatches");
    var cur = String(当前值 || ""), norm = 归一色(cur);
    var same = function (c) { return cur === "" ? c.值 === "" : c.值.toLowerCase() === norm; };
    var known = cur === "" || 色表.some(same);
    色表.forEach(function (c) {
      var b = el("button", "wb-swatch" + (same(c) ? " sel" : "")); b.type = "button";
      b.style.background = c.值 || "transparent"; b.title = c.中文 + (c.值 ? "（" + c.值 + "）" : ""); b.setAttribute("aria-label", c.中文);
      if (!c.值) b.classList.add("wb-swatch--none");
      b.onclick = function () { onPick(c.值); };
      host.appendChild(b);
    });
    var wrap = el("label", "wb-swatch wb-swatch--custom" + (known ? "" : " sel")); wrap.title = "自定义颜色" + (known ? "" : "：" + cur);
    var input = el("input"); input.type = "color"; input.value = /^#[0-9a-f]{6}$/i.test(cur) ? cur : "#0f62d9";
    input.oninput = function () { onPick(input.value, "input"); };
    input.onchange = function () { onPick(input.value, "change"); };
    var face = el("span", "wb-swatch__face"); if (!known) face.style.background = cur;
    wrap.appendChild(input); wrap.appendChild(face);
    host.appendChild(wrap);
    var name = 色表.filter(same)[0];
    host.appendChild(el("span", "wb-swatches__name", cur === "" ? "默认" : name ? name.中文 + " · " + name.值 : "自定义 · " + cur));
  }
  /* 开关(是否开启, 文字, onChange)：返回 label.wb-switch 元素 */
  function 开关(checked, text, onChange) {
    var sw = el("label", "wb-switch"), input = el("input"); input.type = "checkbox"; input.checked = !!checked;
    var track = el("span", "wb-switch__track"), label = el("span", "wb-switch__text", text || "");
    input.onchange = function () { label.textContent = text || ""; onChange(input.checked); };
    sw.appendChild(input); sw.appendChild(track); sw.appendChild(label);
    return sw;
  }

  window.工作台 = { 图标: 图标, 选项文字: 选项文字, 填下拉: 填下拉, 下拉选项: 下拉选项, 模糊匹配: 模糊匹配, 美化下拉: 美化下拉, 刷新下拉: 刷新下拉, 聚焦下拉: 聚焦下拉, 对话框: 对话框, 确认: 确认, 输入: 输入, 提示: 提示, 色板: 色板, 开关: 开关, 归一色: 归一色,
    记住: 记住, 忘掉: 忘掉, 转义: 转义, 文件基名: 文件基名, 文件参数: 文件参数, 名称非法: 名称非法, el: el };
})();
