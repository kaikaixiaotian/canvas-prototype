/* ============================================================
   画布桥：页面 ↔ 画布 的交互桥（经典脚本、无依赖；页面可选引入，
   不引也不影响页面本身，只是画布里少 hover 和卡内滚动）。
   页面在画布卡里带 ?canvas=1 打开时，本脚本向画布报「支持交互」，
   画布随即放开这张卡 iframe 的鼠标——页面里的 hover 生效、页面里的
   滚动区能滚。转发规则（协议 v2）：
   · 平移 = Ctrl/⌘ + 左键拖动：鼠标只有带着 Ctrl/⌘（且不带 Alt，AltGr
     不算）的按下才转发，随后的移动 / 松开一并转发；普通左键按下不转发、
     页面也不响应（仍 preventDefault：不选中、不聚焦），只有 hover。
   · 缩放 = Ctrl/⌘ + 滚轮（任何位置）：页面看到带修饰键的滚轮一律拦下转发，
     画布以鼠标位置为中心缩放。
   · 普通滚轮：光标处的滚动区这个方向还能滚就自己滚（不拦不转发）；
     滚到头、或在非滚动区：preventDefault 但不转发（画布什么都不做）。
   · 触屏 / 触笔：没有修饰键，按下照旧全部转发（单指拖动 = 平移，多根手指
     按 pointerId 各跟各的）。唯一的例外：屏幕上只有一根手指、落在滚动区上
     时交给浏览器原生滚动（带惯性），不拦也不转发，画布从一开始就不动；这根
     手指还没开始滚动时第二根落下，会补发一条按下、一起参与捏合。已知限制：
     它已被浏览器接管、列表正在滚的时候再落第二根，凑不成捏合——被接管后
     浏览器只派 touch 事件、不再派 pointer 事件，这里跟不到它。
   · 双击：click / dblclick / auxclick 全拦（画布上不能把页面点跳走）；放大
     到这张卡由本脚本自己判定——两次干净的「按下-松开」（中间没拖动、没有
     第二根手指、间隔够短、位置够近）→ 选中整页（报 canvas-notes-select）后发
     canvas-dblclick。不靠浏览器的 dblclick 事件：触摸被拦下后浏览器不再合成
     点击事件。已有选中时双击按 DOM 链切层（不看矩形）：从当前选中层和鼠标下
     元素在「有意义的层」上的最近共同祖先分情况——当前选中层在鼠标链里且不是
     最深 → 进它的下一层；鼠标链里最深的就是当前选中层自己 → 不动；鼠标链里
     最深的是当前选中层的某个祖先（鼠标停在父级自己的地盘上）→ 退回这个父级
     （方案 10-⑥，以前这里没有任何响应）；共同祖先是整页 → 选鼠标链第一层。
     都只报 canvas-notes-select，不再发 canvas-dblclick（画布不重新放大）。
   笔记区（页面侧）：双击 index.html 打开画布时读不到卡里页面的内容（同源限制），
   所以层级判定、命中、组件标识解析、选中状态和几何计算都由页面自己做；蓝框和角标
   由画布渲染（画在卡片旁边的画布里，可以超出原型范围），页面按 rAF 节流把几何上报
   （canvas-notes-geometry）：当前选中层的矩形 rect 和裁剪它的祖先滚动区的盒子交集
   clip（文档坐标，不含元素自己的矩形——框画在矩形外侧，拿矩形当裁剪范围会把边框裁没；
   整页选中或没有滚动裁剪时 clip 为空；被祖先裁得一点不剩时画布求交为空、不画框）、
   每个有笔记组件的角标锚点 badges = [{ key, n, x, y }]
   （圆心的文档坐标；被滚动区裁掉一部分的夹进可视区右上角，完全看不见的不画），
   以及这一页右缘的底色 bg 和正文字色 fg——画布拿它们给笔记区配色，取不到 bg 时
   画布用白色兜底。CSS 过渡 / 动画期间逐帧跟随上报。角标和蓝框搬到画布之后，页面
   里的指针不再有角标分支：滚轮落在角标上由画布转发 canvas-scroll { x, y, dx, dy }
   （x / y 是页面内坐标）回来，页面用 scrollAt 替落点下的滚动区滚（滚到头或不在
   滚动区上就什么都不做）；画布发 canvas-notes-pick { key } 表示「干净地点了角标」，
   页面选中该组件并照常上报 canvas-notes-select。层级是经验规则，判定收在
   isLayer 一带的几个函数里（见「笔记区」一段的注释）。
   移动 / 松开报「屏幕位移」而不是页面内坐标（协议 v2 的关键）：screenX/screenY
   是光标在屏幕上的 CSS 像素位置，与卡片 iframe 的缩放、平移无关。旧实现报
   clientX，画布要按「按下时 iframe 的矩形 + (pan状态 − pan按下)」反推，而
   clientX 跟随「已应用到样式」的 transform、pan 状态要等 rAF 才落到样式，
   一帧之内事件来得比 rAF 多时补偿量被逐条累加——拖动一闪一闪的根因。改报
   屏幕位移后画布维护自己的「虚拟屏幕位置」，回路从根上断开。
   消息协议（v2）：
     页面 → 画布：
     canvas-bridge      { v: 2 }                      页面支持交互
     canvas-press       （无字段）                    页面里一次真实的指针按下（画布据此取消别的卡的选中）
     canvas-wheel       { dx, dy, mode, x, y, ctrl, meta, shift, alt }   只会带修饰键
     canvas-pointerdown { pointerId, x, y, dx: 0, dy: 0, button, pointerType, primary, shift, ctrl, meta }
     canvas-pointermove { pointerId, dx, dy, x, y }   dx/dy = 自上一条以来的屏幕位移（不节流）
     canvas-pointerup   { pointerId, dx, dy, x, y, cancel }              松开 / 取消收尾
     canvas-dblclick    { x, y }                      页面判定的双击 / 双击轻点（画布聚焦这张卡）；已有选中时不发
     canvas-notes-select    { key, name, path, rect, root }   选中（或切到）某一层：key 是组件标识（@page /
                        data-note / id / 自动路径），name 可读名称，path 是整页到该层的可读路径（各级用
                        「 › 」连），rect 是 { x, y, w, h } 文档坐标，root = true 表示选中的是整页
     canvas-notes-cleared   （无字段）                 页面自己把选中清掉了（整页上再按一次 Esc）
     canvas-notes-anchors   { page, missing }         每次按画布给的数据重新解析之后发：missing 是解析不到的 key
                                                 数组（失联笔记，画布在面板底部提示）；结果变了才发
     canvas-notes-geometry  { rect, clip, badges, bg, fg }   选中层几何 + 角标锚点 + 右缘配色：rAF 节流、
                            变化了才发。rect 是当前选中层的文档坐标矩形（整页 = 页面矩形；没选中或没渲染
                            = null，画布不画框）；clip 是裁剪它的祖先滚动区的盒子交集（文档坐标，不含
                            元素自己的矩形；没有滚动裁剪 = null）；badges = [{ key, n, x, y }] 角标圆心的文档坐标；bg / fg
                            是页面右缘的底色和正文字色（取不到 = null，画布用白色兜底）
     画布 → 页面：
     canvas-multitouch   第二根手指已落下：正在原生滚动的那根手指转给画布
     canvas-notes-data   { page, list }                这张卡的笔记数据：list = [{ key, n }]，n 是页内序号；
                         @page（整页自己的笔记）不画角标
     canvas-notes-clear  取消选中：去掉蓝框（角标保留）
     canvas-notes-up     退回上一层（用户在画布那边按了 Esc）
     canvas-notes-root   选中整页并上报（等同「没有选中时双击了一次」），但不发 canvas-dblclick
     canvas-notes-pick   { key }                       干净地点了角标（画布侧判定）：选中该组件并上报
     canvas-scroll       { x, y, dx, dy }              滚轮落在角标上：x / y 是页面内坐标，替落点下的
                         滚动区滚这一段；滚到头或不在滚动区上就什么都不做（和画布的滚轮规则一致）
   只在 iframe 里、且地址带 canvas=1 时生效；整段包在 try/catch 里，
   任何出错都不能影响页面自己显示。协议细节见 SKILL.md。
   ============================================================ */
(function () {
  'use strict';
  /* —— 只读查询钩子（第二期 · 笔记位置刷新用）：window.画布桥.定位(key) ——
     组件标识 → 该组件在页面里的矩形（文档坐标、页面 CSS 像素）：{ x, y, w, h }
     或 null。截图脚本（capture-snapshots.js）在顶层直接打开页面时会调用它；
     此时下面的交互桥因「顶层打开」提前返回、不运行，所以这段要放在所有提前
     返回之前、自带一份组件解析（语义和下面交互桥的 resolveKey 一致：data-note
     → id → /i/j/k 自动路径），不依赖下面的闭包。只读：不改任何状态、不发消息、
     不挂事件监听；解析不到、元素没渲染（hidden、宽高 0）都返回 null，调用方
     不得借此改动页面。页面已有同名全局时不覆盖，保持向后兼容 */
  if (!window.画布桥) {
    window.画布桥 = {
      版本: 1,
      定位: function (key) {
        try {
          if (!key || key === '@page') return null;
          var el = null;
          if (key.charAt(0) === '/') {
            var segs = key.split('/').slice(1);
            var n = document.body;
            for (var i = 0; i < segs.length; i++) {
              if (!/^\d+$/.test(segs[i])) return null;
              var want = parseInt(segs[i], 10), k = 0, next = null;
              for (var c = n.firstElementChild; c; c = c.nextElementSibling) {
                if (k === want) { next = c; break; }
                k += 1;
              }
              if (!next) return null;
              n = next;
            }
            el = n === document.body ? null : n;
          } else {
            var esc = key.replace(/["\\]/g, '\\$&');
            try { el = document.querySelector('[data-note="' + esc + '"]'); } catch (err) { el = null; }
            if (!el) el = document.getElementById(key);
          }
          if (!el || !el.getClientRects || !el.getClientRects().length) return null;
          var r = el.getBoundingClientRect();
          if (!(r.width > 0) || !(r.height > 0)) return null;
          return { x: r.left + (window.scrollX || 0), y: r.top + (window.scrollY || 0), w: r.width, h: r.height };
        } catch (err) { return null; }
      },
    };
  }
  if (window.parent === window) return;   /* 顶层打开（交互模式、快照）：不做事、不发消息 */
  try {
    if (new URLSearchParams(location.search).get('canvas') !== '1') return;

    function send(data) { try { parent.postMessage(data, '*'); } catch (err) {} }

    /* —— 启动：告诉画布这张卡支持交互，画布收到后让 iframe 开始接收鼠标 —— */
    send({ type: 'canvas-bridge', v: 2 });

    /* —— 显示样式：整页不滚（html、body 收成 clip；根一滚就多出二十多个合成
       图层，这也是减白屏），滚动只发生在页面里的滚动区。user-select / user-drag
       是给画布上的拖动用的：页面里不选中文字、图片链接不拖拽。
       touch-action 限 pan-x pan-y：手指可以滚滚动区，浏览器的捏合缩放、双击缩放
       在页面里进不来（画布有自己的缩放）。
       不要给页面里的元素加 overscroll-behavior:none（哪怕只是为了「滚到头不过卷」）：
       条目里常见的 overflow:hidden 盒子（带省略号的一行字、圆角图片的外框）自己
       也算一个滚动容器，带上它以后浏览器的滚动链在这个盒子上就断掉，真正的滚动
       区滚轮、触摸都滚不动。滚动区滚到头不把手势交给画布页、不触发下拉刷新和
       左右滑动前进后退，由画布页根节点上的 overscroll-behavior:none 保证 ——
       笔记区的覆盖层样式已随「蓝框 / 角标改由画布渲染」移除：页面里不再画任何东西，
       只保留整页不滚、禁选中禁拖拽这几条画布协作必须的规则 —— */
    var style = document.createElement('style');
    style.setAttribute('data-canvas-bridge', '');
    style.textContent = 'html,body{overflow:clip;touch-action:pan-x pan-y}' +
      'body{user-select:none;-webkit-user-select:none}' +
      'img,a,svg{-webkit-user-drag:none}';
    (document.head || document.documentElement).appendChild(style);

    /* 计算样式 overflow 是 hidden 且该方向内容溢出的元素：分轴收成 clip
       （这类元素本来就滚不动，收掉少生成合成图层；另一轴是 auto/scroll 的
       滚动区不受影响）。脚本执行时做一次、load 后再做一次，接住晚排好的内容 */
    function clipHiddenOverflow() {
      if (!document.body) return;
      document.querySelectorAll('body *').forEach(function (el) {
        var s = getComputedStyle(el);
        if (s.overflowX === 'hidden' && el.scrollWidth > el.clientWidth + 1) el.style.overflowX = 'clip';
        if (s.overflowY === 'hidden' && el.scrollHeight > el.clientHeight + 1) el.style.overflowY = 'clip';
      });
    }
    clipHiddenOverflow();
    window.addEventListener('load', clipHiddenOverflow);

    /* 沿祖先链找「内容溢出的滚动区」：overflow 是 auto/scroll，且这一轴内容比容器大 */
    function nearestScroller(el) {
      for (var n = el; n && n.nodeType === 1; n = n.parentElement) {
        var s = getComputedStyle(n);
        if ((s.overflowY === 'auto' || s.overflowY === 'scroll') && n.scrollHeight > n.clientHeight + 1) return n;
        if ((s.overflowX === 'auto' || s.overflowX === 'scroll') && n.scrollWidth > n.clientWidth + 1) return n;
      }
      return null;
    }
    /* 替落点下的滚动区滚一段（画布转来的 canvas-scroll）：沿祖先链找这个方向还能滚的
       滚动区，直接加到 scrollTop / scrollLeft 上；滚到头或不在滚动区上就什么都不做。
       返回是否真的滚了（画布那边不关心，调试用） */
    function scrollAt(x, y, dx, dy) {
      var el = document.elementFromPoint(x, y);
      for (var n = el; n && n.nodeType === 1; n = n.parentElement) {
        var took = false;
        if (dy && canScrollIn(n, true, dy > 0)) { n.scrollTop += dy; took = true; }
        if (dx && canScrollIn(n, false, dx > 0)) { n.scrollLeft += dx; took = true; }
        if (took) return true;
      }
      return false;
    }

    /* 这个方向还能不能滚：overflow 是 auto/scroll，且这一轴没滚到头 / 没滚到顶 */
    function canScrollIn(el, vertical, positive) {
      var s = getComputedStyle(el);
      var v = vertical ? s.overflowY : s.overflowX;
      if (v !== 'auto' && v !== 'scroll') return false;
      return vertical
        ? (positive ? el.scrollTop < el.scrollHeight - el.clientHeight - 0.5 : el.scrollTop > 0.5)
        : (positive ? el.scrollLeft < el.scrollWidth - el.clientWidth - 0.5 : el.scrollLeft > 0.5);
    }
    /* —— 滚轮：Ctrl/⌘（不带 Alt）= 缩放，拦下转发；普通滚轮只有光标处
       的滚动区这个方向还能滚时放行（内容自己滚），否则 preventDefault、
       不转发（画布什么都不做）。滚轮落在角标上的情况在画布那边处理：
       角标已经是画布的元素，滚轮根本不进页面，画布会转发 canvas-scroll
       回来走上面的 scrollAt —— */
    window.addEventListener('wheel', function (e) {
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        e.preventDefault();
        send({ type: 'canvas-wheel', dx: e.deltaX, dy: e.deltaY, mode: e.deltaMode,
          x: e.clientX, y: e.clientY,
          ctrl: !!e.ctrlKey, meta: !!e.metaKey, shift: !!e.shiftKey, alt: !!e.altKey });
        return;
      }
      var take = false;
      for (var n = e.target; n && n.nodeType === 1; n = n.parentElement) {
        if (e.deltaY !== 0 && canScrollIn(n, true, e.deltaY > 0)) { take = true; break; }
        if (e.deltaX !== 0 && canScrollIn(n, false, e.deltaX > 0)) { take = true; break; }
      }
      if (!take) e.preventDefault();   /* 滚到头 / 非滚动区：拦掉，什么都不做、不转发 */
    }, { capture: true, passive: false });

    /* —— 按下、拖动、双击（都在捕获阶段）——
       fwd      转发中的指针：pointerId → { sx, sy } 上一次报过的 screenX/screenY
       presses  按着还没松开的指针：pointerId → { t, sx, sy, cx, cy, nx, ny, touch, native, multi }
                  t 按下时刻；sx/sy 按下时的屏幕位置（判定「干净的按下-松开」用）；
                  cx/cy、nx/ny 最新的页面内 / 屏幕位置（多指时给「迟到的按下」用）
       鼠标：pointerdown 一律 preventDefault（不选中、不聚焦、不触发中键自动滚动；
       浏览器也不再合成 mousedown/mouseup，页面里的拖动逻辑不会被带起来）；
       只有带 Ctrl/⌘（不带 Alt，AltGr 不算）的左键才转发。
       触屏：touchstart 一律拦下——浏览器一接管手势就派 pointercancel 掐断指针流，
       画布的平移 / 捏合就断了；唯一例外是「单独一根手指落在滚动区上」，那次交给
       浏览器原生滚动（带惯性），不拦也不转发，画布从一开始就不动。第二根手指
       落下时一律拦下、两根一起转发给画布（原本在原生滚动的那根补发一条按下）：
       双指捏合不因为一根手指落在滚动区上而失效。 */
    var fwd = new Map();
    var presses = new Map();
    var lastClick = null;    /* 上一次干净的按下-松开：{ t, sx, sy, touch } */
    var TAP_MS = 250;         /* 触屏轻点：按下到松开的最长时长（长按不算） */
    var TAP_SLOP = 24;        /* 触屏轻点 / 两次轻点之间允许的屏幕位移（像素） */
    var TAP_GAP = 300;        /* 触屏两次轻点的最长间隔 */
    var CLICK_GAP = 400;      /* 鼠标两次按下的最长间隔 */
    var CLICK_SLOP = 8;       /* 鼠标：按住期间 / 两次按下之间允许的屏幕位移 */

    window.addEventListener('touchstart', function (e) {
      /* 单独一根手指落在滚动区上：放行给原生滚动 */
      var t0 = e.touches[0];
      if (e.touches.length === 1 && nearestScroller(t0 ? document.elementFromPoint(t0.clientX, t0.clientY) : null)) return;
      e.preventDefault();
      if (e.touches.length < 2) return;
      joinMultiTouch();                    /* 另一根在画布空白处或别的卡片里，见 joinMultiTouch */
    }, { capture: true, passive: false });
    /* 多指手势里本页那根原本交给浏览器原生滚动的手指，现在转给画布（补发一条按下），
       两根一起参与捏合。两种途径会走到这：本页的触摸事件带着两根以上的手指（另一根
       落在画布空白处时，触摸事件派发给这里）；或画布广播 canvas-multitouch（第二根
       手指的按下事件派发给了别的文档，本页看不见，只能由画布转告） */
    function joinMultiTouch() {
      presses.forEach(function (o, pid) {
        o.multi = true;
        if (o.native) { o.native = false; forwardDown(pid, o, 'touch'); }
      });
    }
    window.addEventListener('message', function (e) {
      var d = e.data;
      if (!d || d.type !== 'canvas-multitouch' || e.source !== window.parent) return;
      joinMultiTouch();
    });
    function forwardDown(pid, p, pointerType, primary) {
      fwd.set(pid, { sx: p.nx, sy: p.ny });
      send({ type: 'canvas-pointerdown', pointerId: pid, x: p.cx, y: p.cy, dx: 0, dy: 0,
        button: 0, pointerType: pointerType, primary: !!primary, shift: false, ctrl: false, meta: false });
    }
    window.addEventListener('pointerdown', function (e) {
      var touch = e.pointerType !== 'mouse';
      var others = 0;
      if (touch) presses.forEach(function (o) { o.multi = true; others += 1; });
      /* 角标上的按压不需要页面处理：角标已经是画布的元素，按在角标上的指针事件
         根本不进页面（画布自己判定「干净地点了角标」并转发 canvas-scroll / canvas-notes-pick） */
      /* isPrimary 为假 = 屏幕上已经有别的手指按着（落在画布空白处或别的卡片里，本页看不见） */
      var p = { t: performance.now(), sx: e.screenX, sy: e.screenY, cx: e.clientX, cy: e.clientY,
        nx: e.screenX, ny: e.screenY, touch: touch, native: false, multi: others > 0 || (touch && !e.isPrimary) };
      presses.set(e.pointerId, p);
      /* 每一次真实的指针按下都报给画布：画布据此取消其它卡的选中（笔记区隐藏规则） */
      if (e.isTrusted && (touch || e.button === 0)) send({ type: 'canvas-press' });
      /* 屏幕上第一根触屏 / 触笔的手指（isPrimary）、本页没有别的手指、落在滚动区上：浏览器原生
         滚动，不拦、不转发（触笔和手指同一口径：touchstart 那边也是这么放行的，两处要一致，
         否则笔会被转发成平移、随即又被浏览器的滚动手势掐断，画布抖一下）。isPrimary 为假说明
         这是第二根手指（另一根在画布空白处或别的卡片里，本页不知道它）：照常转发，画布凑齐
         两根做捏合 */
      if (touch && e.isPrimary && others === 0 && nearestScroller(document.elementFromPoint(e.clientX, e.clientY))) { p.native = true; return; }
      e.preventDefault();
      if (touch && others === 1) {
        presses.forEach(function (o, pid) {
          if (o !== p && o.native) { o.native = false; forwardDown(pid, o, 'touch'); }
        });
      }
      if (!touch) {
        if (e.button !== 0 || !((e.ctrlKey || e.metaKey) && !e.altKey)) return;   /* 普通左键：不转发，页面也不响应 */
        fwd.set(e.pointerId, { sx: e.screenX, sy: e.screenY });
        send({ type: 'canvas-pointerdown', pointerId: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0,
          button: e.button, pointerType: e.pointerType, primary: !!e.isPrimary,
          shift: !!e.shiftKey, ctrl: !!e.ctrlKey, meta: !!e.metaKey });
        return;
      }
      forwardDown(e.pointerId, p, e.pointerType, e.isPrimary);
    }, { capture: true });
    window.addEventListener('pointermove', function (e) {
      var p = presses.get(e.pointerId);
      if (p) { p.cx = e.clientX; p.cy = e.clientY; p.nx = e.screenX; p.ny = e.screenY; }
      var st = fwd.get(e.pointerId);
      if (!st) return;
      var dx = e.screenX - st.sx, dy = e.screenY - st.sy;
      st.sx = e.screenX; st.sy = e.screenY;
      if (!dx && !dy) return;
      send({ type: 'canvas-pointermove', pointerId: e.pointerId, dx: dx, dy: dy, x: e.clientX, y: e.clientY });
    }, { capture: true });
    function pointerEnded(e) {
      var p = presses.get(e.pointerId);
      var st = fwd.get(e.pointerId);
      if (st) {
        fwd.delete(e.pointerId);
        send({ type: 'canvas-pointerup', pointerId: e.pointerId,
          dx: e.screenX - st.sx, dy: e.screenY - st.sy, x: e.clientX, y: e.clientY,
          cancel: e.type === 'pointercancel' });
      }
      presses.delete(e.pointerId);
      /* —— 双击：两次干净的「按下-松开」（笔记选中时双击是「进到下一层」，见 notesOnDblclick）—— */
      if (!p || e.type !== 'pointerup' || p.multi) return;
      var slop = p.touch ? TAP_SLOP : CLICK_SLOP;
      var clean = Math.hypot(e.screenX - p.sx, e.screenY - p.sy) < slop &&
        (!p.touch || performance.now() - p.t < TAP_MS);
      if (!clean) { lastClick = null; return; }
      if (lastClick && lastClick.touch === p.touch && p.t - lastClick.t < (p.touch ? TAP_GAP : CLICK_GAP) &&
          Math.hypot(p.sx - lastClick.sx, p.sy - lastClick.sy) < slop) {
        lastClick = null;
        notesOnDblclick(e.clientX, e.clientY);
        return;
      }
      lastClick = { t: p.t, sx: p.sx, sy: p.sy, touch: p.touch };
    }
    window.addEventListener('pointerup', pointerEnded, { capture: true });
    window.addEventListener('pointercancel', pointerEnded, { capture: true });

    /* 点击全部拦掉（链接不跳、弹窗不开、绑定的点击不跑）。mousedown 另外阻止默认
       行为（不聚焦）：它只会在「滚动区上的触摸」之后被浏览器合成出来——鼠标的
       按下在 pointerdown 已被拦下，浏览器不再合成 mousedown / mouseup */
    ['click', 'dblclick', 'auxclick'].forEach(function (t) {
      window.addEventListener(t, function (e) { e.stopPropagation(); e.preventDefault(); }, { capture: true });
    });
    window.addEventListener('mousedown', function (e) { e.stopPropagation(); e.preventDefault(); }, { capture: true });
    ['mouseup', 'touchstart', 'touchend'].forEach(function (t) {
      window.addEventListener(t, function (e) { e.stopPropagation(); }, { capture: true });
    });
    ['dragstart', 'selectstart'].forEach(function (t) {
      window.addEventListener(t, function (e) { e.preventDefault(); }, { capture: true });
    });

    /* ════════════ 笔记区（页面侧）：逐层选中 + 几何上报 ════════════
       双击 index.html 打开画布时画布读不到卡里页面的内容（同源限制），所以命中测试、
       算层级链、组件标识解析和选中状态都在页面里做；蓝框和角标由画布渲染（可以超出
       原型范围），页面按 rAF 节流把几何上报给画布（canvas-notes-geometry，见文件头
       的消息协议）：选中层矩形 + 祖先滚动区里的可视交集 + 角标锚点 + 这一页右缘的
       底色 / 正文字色。没收到过 canvas-notes-data 时这些照常工作，只是没有角标。
       层级是经验规则（方案 3.1）：结构标签（html/head/script/style/template…）和没有
       盒子的元素（slot，display:contents）不算层；纯包裹层（恰好一个元素子元素、自己
       没有直接文字）跳过；带显式标记的（data-note、自定义标签）、按钮 / 链接 / 表单
       控件 / 图片 / svg 这类叶子、浮层（dialog / role=dialog / class 带 modal、mask、
       overlay…）都算有意义的层。要调规则改 isLayer 下面那几个判定函数就行。
       位置刷新走 rAF 节流：捕获阶段的 scroll / resize + MutationObserver
       （childList 重解析，class / style / hidden 只刷位置）。 */
    var sel = null;            /* 当前选中：null / { root: true } / { root: false, el, parentEl } */
    var notesPage = '';        /* 最近一次收到的页面名（原样带回给画布） */
    var notesList = [];        /* 最近一次收到的角标数据 [{ key, n }] */
    var resolved = new Map();  /* key → { el, n }：能解析到的角标条目（「解析得到」，不是笔记状态） */
    var anchorsSig = '';       /* 解析结果的签名：变了才发 canvas-notes-anchors */
    var forceAnchors = false;  /* 刚收到画布的数据：这次解析无论结果变没变都回一条 */
    var noteRaf = 0;           /* 刷新的 rAF 节流 */
    var noteLevel = 0;         /* 0 无事 / 1 只刷位置 / 2 重解析 + 刷位置 */
    var geoSig = '';           /* 上一次上报的几何签名：变了才发 canvas-notes-geometry */
    var colorCache = null;     /* 右缘配色缓存 { at, value }：400ms 内直接复用（采样强制排版） */
    var colorTimer = 0;        /* 缓存命中那一轮挂的到期重采定时器（见 sendGeometry） */
    var animRaf = 0;           /* 跟随过渡 / 动画的 rAF 循环 */
    var animStable = 0;        /* 循环里连续多少帧被跟踪的元素没动 */
    var animSig = '';          /* 上一帧被跟踪元素的位置签名 */

    function docRect(el) {
      var r = el.getBoundingClientRect();
      return { x: r.left + window.scrollX, y: r.top + window.scrollY, w: r.width, h: r.height };
    }
    function pageRect() {
      var de = document.documentElement;
      return { x: 0, y: 0, w: Math.max(de.clientWidth, de.scrollWidth), h: Math.max(de.clientHeight, de.scrollHeight) };
    }
    function isRendered(el) {
      if (!el || !el.getClientRects || !el.getClientRects().length) return false;
      var r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    }
    /* 裁剪元素的祖先（overflow 不是 visible 的）的盒子交集（文档坐标）：画布画蓝框时的
       裁剪范围。只沿祖先链求交，不跟元素自己的矩形求交——蓝框画在元素矩形外侧 3px，
       拿元素矩形当裁剪范围会把整圈边框裁没（选中组件时看不到蓝框）。没有裁剪它的祖先
       返回 null（不裁）；祖先是零尺寸的 overflow:hidden 时交集为空，照样返回（w / h
       算成 0），画布求交为空就不画框。只算滚动裁剪、不夹页面自己的可视范围（画布可以
       画出原型范围，页面可视范围不裁它，画布那边会和「页面矩形外扩 4px」求交防止框
       飘远）。不做缓存：上报只在滚动 / resize / DOM 变化 / 重解析 / 跟动画的帧发生，
       静止时不发也就不算（见 scheduleNotes） */
    function scrollClipOf(el) {
      var sx = window.scrollX, sy = window.scrollY;
      var x0 = -Infinity, y0 = -Infinity, x1 = Infinity, y1 = Infinity, clipped = false;
      for (var n = el.parentElement; n && n.nodeType === 1 && n !== document.body; n = n.parentElement) {
        var s = getComputedStyle(n);
        if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
        if (s.display === 'contents') continue;   /* 没有盒子的祖先（slot 这类）不参与裁 */
        var a = n.getBoundingClientRect();
        x0 = Math.max(x0, a.left + sx); y0 = Math.max(y0, a.top + sy);
        x1 = Math.min(x1, a.right + sx); y1 = Math.min(y1, a.bottom + sy);
        clipped = true;
        if (x1 <= x0 || y1 <= y0) break;          /* 零尺寸的 overflow:hidden 祖先把交集裁空 */
      }
      if (!clipped) return null;
      return { x0: x0, y0: y0, x1: Math.max(x0, x1), y1: Math.max(y0, y1) };
    }
    /* 角标用：元素的「看得见的部分」= 元素自身矩形 ∩ 祖先滚动区裁剪 ∩ 页面可视范围
       （文档坐标）。角标画在画布上、可以压着元素边缘和页面边缘，但圆心必须留在看得见
       的部分里——整行滚出滚动区、轮播的非当前页、折叠的内容，看得见的部分是空的 →
       不画角标；露出一部分的，圆心落在看得见那部分的右上角（完全可见的就是元素自己
       的右上角，不内缩）。宽或高不足 2px（两边都贴边）也按不可见处理。每轮上报只在
       变化帧发生（见 scheduleNotes），这里不做缓存 */
    function visibleRegionOf(el) {
      var r = el.getBoundingClientRect();
      var sx = window.scrollX, sy = window.scrollY;
      var x0 = r.left + sx, y0 = r.top + sy, x1 = x0 + r.width, y1 = y0 + r.height;
      for (var n = el.parentElement; n && n.nodeType === 1 && n !== document.body; n = n.parentElement) {
        var s = getComputedStyle(n);
        if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
        if (s.display === 'contents') continue;
        var a = n.getBoundingClientRect();
        x0 = Math.max(x0, a.left + sx); y0 = Math.max(y0, a.top + sy);
        x1 = Math.min(x1, a.right + sx); y1 = Math.min(y1, a.bottom + sy);
        if (x1 <= x0 || y1 <= y0) return null;
      }
      x0 = Math.max(x0, sx); y0 = Math.max(y0, sy);
      x1 = Math.min(x1, sx + document.documentElement.clientWidth);
      y1 = Math.min(y1, sy + document.documentElement.clientHeight);
      return (x1 <= x0 + 2 || y1 <= y0 + 2) ? null : { x0: x0, y0: y0, x1: x1, y1: y1 };
    }

    /* —— 可读名称：data-note-name / aria-label → 表单控件的关联 label → alt / title →
       自己的直接文字 → 按钮文字 → placeholder → 第一个 class → 标签名 —— */
    function tidyText(s, cap) {
      s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
      if (!s) return '';
      return s.length > cap ? s.slice(0, cap - 1) + '…' : s;
    }
    function directText(el) {
      var out = '';
      for (var n = el.firstChild; n; n = n.nextSibling) {
        if (n.nodeType === 3 && n.nodeValue) out += n.nodeValue;
      }
      return tidyText(out, 24);
    }
    function elementName(el) {
      var v = el.getAttribute('data-note-name') || el.getAttribute('aria-label');
      if (v) return tidyText(v, 24);
      var t = el.tagName;
      if (t === 'INPUT' || t === 'SELECT' || t === 'TEXTAREA') {
        try {
          if (el.labels && el.labels.length > 0 && el.labels[0]) {
            v = tidyText(el.labels[0].textContent, 24);
            if (v) return v;
          }
        } catch (err) { /* 老浏览器没有 labels：走后面的兜底 */ }
      }
      if (t === 'IMG') { v = el.getAttribute('alt'); if (v) return tidyText(v, 24); }
      v = el.getAttribute('title');
      if (v) return tidyText(v, 24);
      v = directText(el);
      if (v) return v;
      if (t === 'BUTTON' || t === 'A' || t === 'LABEL' || el.getAttribute('role') === 'button') {
        v = tidyText(el.textContent, 24);
        if (v) return v;
      }
      if ((t === 'INPUT' || t === 'TEXTAREA') && (v = el.getAttribute('placeholder'))) return tidyText(v, 24);
      var cls = typeof el.className === 'string' ? el.className : '';
      v = tidyText(cls.split(/\s+/)[0], 24);
      if (v) return v;
      return t.toLowerCase();
    }

    /* —— 层级判定（经验规则 v1；要调规则改这一带）—— */
    var SKIP_TAGS = { HTML: 1, HEAD: 1, BODY: 1, SCRIPT: 1, STYLE: 1, TEMPLATE: 1, TITLE: 1, META: 1, LINK: 1 };
    var LEAF_TAGS = { BUTTON: 1, A: 1, INPUT: 1, SELECT: 1, TEXTAREA: 1, IMG: 1, SVG: 1, LABEL: 1,
      VIDEO: 1, AUDIO: 1, CANVAS: 1, IFRAME: 1, PICTURE: 1, METER: 1, PROGRESS: 1 };
    function isMarked(el) {
      return el.hasAttribute('data-note') || el.tagName.indexOf('-') > 0;
    }
    function isLeaf(el) { return !!LEAF_TAGS[el.tagName]; }
    function isFloatLayer(el) {
      if (el.tagName === 'DIALOG') return true;
      if (el.getAttribute('role') === 'dialog' || el.getAttribute('aria-modal') === 'true') return true;
      var cls = typeof el.className === 'string' ? el.className : '';
      return /modal|dialog|mask|overlay|popup|dropdown|drawer|toast|popover/i.test(cls);
    }
    function isPureWrapper(el) {
      var only = el.firstElementChild;
      if (!only || only.nextElementSibling) return false;   /* 零个或多个元素子元素：不是纯包裹层 */
      return !directText(el);            /* 恰好一个元素子元素、自己没有直接文字：纯包裹层 */
    }
    function isLayer(el) {
      if (!el || el.nodeType !== 1) return false;
      if (SKIP_TAGS[el.tagName]) return false;
      if (getComputedStyle(el).display === 'contents') return false;   /* 没有盒子（slot 这类） */
      return isMarked(el) || isLeaf(el) || isFloatLayer(el) || !isPureWrapper(el);
    }
    /* 从一个元素往上收集有意义的层（到 body 为止，整页用 @page 代表）。
       只有 isLayer 判定通过的才进链：鼠标正下方的元素自己不是层（纯包裹层）时，
       链里最深的就是它最近的有意义祖先——方案 3.1「纯包裹层跳过」 */
    function chainOf(el) {
      var out = [];
      for (var n = el; n && n.nodeType === 1 && n !== document.body; n = n.parentElement) {
        if (isLayer(n)) out.unshift(n);
      }
      return out;
    }
    /* 鼠标下（页面内坐标）的层链：从整页下面第一层到最深一层 */
    function chainAt(x, y) {
      var hit = document.elementFromPoint(x, y);
      if (!hit || hit.nodeType !== 1) return null;
      return chainOf(hit);
    }
    function pathOf(el) {
      var names = [];
      var chain = chainOf(el);
      for (var i = 0; i < chain.length; i++) names.push(elementName(chain[i]));
      return names.join(' › ');
    }

    /* —— 组件标识：data-note → id → 自动路径 /1/0/2（从 body 数「第几个元素子元素」）—— */
    function autoPath(el) {
      var segs = [];
      for (var n = el; n && n.nodeType === 1 && n !== document.body; n = n.parentElement) {
        var parent = n.parentElement;
        if (!parent) return null;
        var idx = 0, at = -1;
        for (var c = parent.firstElementChild; c; c = c.nextElementSibling) {
          if (c === n) at = idx;
          idx += 1;
        }
        if (at < 0) return null;
        segs.unshift(at);
      }
      return segs.length ? '/' + segs.join('/') : null;
    }
    function keyOf(el) {
      if (!el || el === document.body) return '@page';
      var v = el.getAttribute('data-note');
      if (v) return v;
      if (el.id) return el.id;
      return autoPath(el) || '';
    }
    function resolveKey(key) {
      if (!key || key === '@page') return null;
      if (key.charAt(0) === '/') {
        var segs = key.split('/').slice(1);
        var n = document.body;
        for (var i = 0; i < segs.length; i++) {
          if (!/^\d+$/.test(segs[i])) return null;
          var want = parseInt(segs[i], 10), k = 0, next = null;
          for (var c = n.firstElementChild; c; c = c.nextElementSibling) {
            if (k === want) { next = c; break; }
            k += 1;
          }
          if (!next) return null;
          n = next;
        }
        return n === document.body ? null : n;
      }
      var esc = key.replace(/["\\]/g, '\\$&');
      try {
        var el = document.querySelector('[data-note="' + esc + '"]');
        if (el) return el;
      } catch (err) { /* 选择器不合法（key 里有怪字符）：当没找到 */ }
      return document.getElementById(key);
    }

    /* —— 选中与上报 —— */
    function reportSelect() {
      var key, name, path, rect;
      var pageName = tidyText(document.title, 48) || '整页';
      if (sel.root) {
        key = '@page'; name = pageName; path = pageName; rect = pageRect();
      } else {
        key = keyOf(sel.el); name = elementName(sel.el);
        path = pageName + ' › ' + pathOf(sel.el);
        rect = docRect(sel.el);
      }
      send({ type: 'canvas-notes-select', key: key, name: name, path: path, rect: rect, root: !!sel.root });
    }
    function selectRoot() {
      sel = { root: true, el: null, parentEl: null };
      reportSelect();
      scheduleNotes(1);
    }
    function selectElement(el) {
      var chain = chainOf(el);
      var last = chain.length ? chain[chain.length - 1] : null;
      var parentEl;
      if (last === el) parentEl = chain.length > 1 ? chain[chain.length - 2] : null;   /* el 自己是层 */
      else parentEl = last;                                                            /* el 不是层：退到它最近的有意义祖先 */
      sel = { root: false, el: el, parentEl: parentEl };
      reportSelect();
      scheduleNotes(1);
    }
    function clearSelection() {
      sel = null;
      send({ type: 'canvas-notes-cleared' });
      scheduleNotes(1);
    }
    function goUp() {
      if (!sel) return;
      if (sel.root) { clearSelection(); return; }
      if (sel.parentEl) selectElement(sel.parentEl);
      else selectRoot();
    }
    /* 双击（页面判定的两次干净按下-松开）：没有选中 → 选中整页 + 发 canvas-dblclick（画布
       放大这张卡）；有选中 → 按 DOM 链算、不看矩形：从当前选中层沿原始 DOM 父链往上，找
       第一个出现在鼠标链里的祖先（祖先只有是有意义的层才会出现在鼠标链里，所以这和「沿
       有意义的层往上」找最近共同祖先是一回事；自己就在链里就是自己），再分四种情况——
       ① 鼠标链里最深的就是当前选中层自己（鼠标在选中层自己的空白处）→ 不动；
       ② 鼠标链里最深的是当前选中层的某个祖先（鼠标停在这个父级自己的地盘上，没碰到
          任何子层）→ 选中它，退回这个父级（方案 10-⑥：以前这里没有任何响应）；
       ③ 共同祖先在鼠标链里、且不是最深的 → 照旧选它的下一层（侧边栏选中时双击顶栏、
          导航项 A 双击同组的 B）；弹窗视觉上溢出选中层盒子也照常进层；
       ④ 共同祖先是整页（base = -1）→ 选鼠标链第一层。都只报 canvas-notes-select，
       不再发 canvas-dblclick（画布不重新放大）。Esc 的梯子不变（按 parentEl 一层层退） */
    function notesOnDblclick(x, y) {
      if (!sel) {
        selectRoot();
        send({ type: 'canvas-dblclick', x: x, y: y });
        return;
      }
      var chain = chainAt(x, y);
      if (!chain || !chain.length) return;   /* 命中处整条链都不是有意义的层：不动 */
      if (sel.root) {
        selectElement(chain[0]);
        return;
      }
      var base = chain.indexOf(sel.el);   /* 选中层自己在鼠标链里：共同祖先就是它自己 */
      if (base < 0) {
        for (var n = sel.el.parentElement; n && n.nodeType === 1 && n !== document.body; n = n.parentElement) {
          base = chain.indexOf(n);
          if (base >= 0) break;
        }
      }
      if (base === chain.length - 1) {
        /* 共同祖先就是鼠标链里最深的一层：它就是当前选中层（鼠标在选中层自己的空白处）
           → 不动；是当前选中层的祖先（鼠标停在父级自己的地盘上）→ 退到这个父级 */
        if (base >= 0 && chain[base] === sel.el) return;
        selectElement(chain[base]);
        return;
      }
      if (base + 1 >= chain.length) return;   /* base = -1 是共同祖先到整页：进鼠标链第一层 */
      selectElement(chain[base + 1]);
    }
    /* 画布转来的「干净地点了角标」（canvas-notes-pick）：和原来页面里的单击角标一样，
       选中它对应的组件并上报（画布收到 canvas-notes-select 后切换笔记区） */
    function pickBadge(key) {
      var it = resolved.get(key);
      var el = it && it.el && it.el.isConnected ? it.el : resolveKey(key);
      if (!el) return;
      selectElement(el);
    }

    /* —— 右缘配色（笔记区跟页面底色，方案 10-①）——
       笔记区贴在页面右缘：取右缘上、中、下三个点，加顶部中间一个点作补充，每个点用
       elementsFromPoint 从最上面往下找第一个「背景色不透明」的元素（透明 / 半透明的
       继续往下看；带背景图 / 渐变的点算取不到——图下面是什么合成不出来），四个点里
       出现最多的颜色算这一页的底色（出现少于两次不算多数，也当取不到）。正文色取
       body 的计算字色，够不够对比由画布那边判断。零配置，旧项目一样适用，页面换主题
       后跟着变 */
    function parseColor(s) {
      var m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/.exec(String(s || '').trim());
      return m ? { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : parseFloat(m[4]) } : null;
    }
    function pointBackground(x, y) {
      var els;
      try { els = document.elementsFromPoint(x, y); } catch (err) { return null; }
      for (var i = 0; i < els.length; i++) {
        var s = getComputedStyle(els[i]);
        if (s.backgroundImage && s.backgroundImage !== 'none') return null;   /* 图 / 渐变盖着：取不到 */
        var c = parseColor(s.backgroundColor);
        if (c && c.a >= 0.99) return 'rgb(' + c.r + ', ' + c.g + ', ' + c.b + ')';
        /* 透明 / 半透明：继续往更下层找 */
      }
      return null;
    }
    function sampleColors() {
      var de = document.documentElement;
      var vw = Math.max(1, de.clientWidth), vh = Math.max(1, de.clientHeight);
      var pts = [[vw - 1, vh * 0.2], [vw - 1, vh * 0.5], [vw - 1, vh * 0.82], [vw * 0.5, vh * 0.08]];
      var found = [], counts = {};
      for (var i = 0; i < pts.length; i++) {
        var c = pointBackground(pts[i][0], Math.round(pts[i][1]));
        if (!c) continue;
        if (found.indexOf(c) === -1) found.push(c);
        counts[c] = (counts[c] || 0) + 1;
      }
      var bg = null;
      for (var k = 0; k < found.length; k++) if (counts[found[k]] >= 2) { bg = found[k]; break; }
      var fg = null;
      try { fg = getComputedStyle(document.body).color || null; } catch (err) { fg = null; }
      return { bg: bg, fg: fg };
    }
    /* 自身卡片身份：声明页壳写在 <html data-page-file / data-page-params>；
       HTML 页按自己的地址推（文件名 + 参数，去掉 canvas）。认不出自己时不拦
       （srcdoc 之类没有地址的场合）。 */
    function 自身卡片() {
      var de = document.documentElement;
      var file = de.getAttribute('data-page-file');
      var params = de.getAttribute('data-page-params') || '';
      if (!file) {
        try {
          var p = location.pathname || '';
          file = decodeURIComponent(p.slice(p.lastIndexOf('/') + 1));
        } catch (err) { file = ''; }
        try {
          var q = new URLSearchParams(location.search);
          var parts = [];
          q.forEach(function (v, k) { if (k !== 'canvas') parts.push(k + '=' + v); });
          params = parts.join('&');
        } catch (err2) { params = ''; }
      }
      if (!file) return '';
      return file + (params ? '?' + params : '');
    }
    function 文件名(s) { var b = String(s).split('?')[0]; return b.slice(b.lastIndexOf('/') + 1); }
    function 参数串(s) { var q = String(s).indexOf('?'); return q < 0 ? '' : String(s).slice(q + 1); }
    function applyNotesData(d) {
      notesPage = typeof d.page === 'string' ? d.page : '';
      notesList = Array.isArray(d.list) ? d.list : [];
      /* 笔记按画布卡片隔离：画布会带上这张卡的地址，页面核对不上就整包不收，
         别的卡上的笔记不会出现在这一页 */
      var card = typeof d.card === 'string' ? d.card : '';
      if (card) {
        var self = 自身卡片();
        if (self && (文件名(card) !== 文件名(self) || 参数串(card) !== 参数串(self))) {
          notesList = [];
        }
      }
      forceAnchors = true;   /* 画布给的数据每次都回一条解析结果，方便画布对账失联笔记 */
      scheduleNotes(2);
    }
    /* 按收到的数据重新解析一遍：能解析到的进 resolved（角标；这里的 resolved 指「锚点解析得到」，
       不是笔记的状态），解析不到的不画、记进 missing 报给画布（失联笔记：这一页有、页面上找不到
       组件的笔记，画布在面板底部提示）。刚收到画布的数据（forceAnchors）或解析结果变了才发
       canvas-notes-anchors，DOM 变化引起的重解析结果没变就不打扰画布 */
    function reparseNotes() {
      var missing = [];
      var next = new Map();
      for (var i = 0; i < notesList.length; i++) {
        var item = notesList[i];
        if (!item || typeof item.key !== 'string' || !item.key) continue;
        if (item.key === '@page') continue;   /* 整页不画角标，也无所谓失联 */
        var el = resolveKey(item.key);
        if (el) next.set(item.key, { el: el, n: item.n });
        else missing.push(item.key);
      }
      resolved = next;
      var sig = missing.join('|');
      if (forceAnchors || sig !== anchorsSig) {
        forceAnchors = false;
        anchorsSig = sig;
        send({ type: 'canvas-notes-anchors', page: notesPage, missing: missing });
      }
    }
    /* —— 组装并上报几何（canvas-notes-geometry）：内容变了才发，rAF 节流见 scheduleNotes。
       蓝框：整页选中框住页面矩形（画布会画在矩形外侧 3px，可以出界）；选中元素时给元素
       矩形和裁剪它的祖先滚动区的盒子交集（不含元素自己的矩形），画布用 clip-path 裁出
       看得见的那段；元素没渲染就不给 rect（画布不画框），被祖先裁得一点不剩时由画布
       求交为空不画框。
       角标：没渲染出来（display:none、hidden、宽高 0，比如没打开的弹窗）不画；被祖先的
       overflow 裁干净（滚出滚动区的列表条目、折叠的内容、轮播的非当前页）也不画；还能
       看见一部分的，锚点夹进可视交集的右上角 */
    function sendGeometry() {
      var rect = null, clip = null;
      if (sel && sel.root) {
        rect = pageRect();
      } else if (sel && sel.el && sel.el.isConnected && isRendered(sel.el)) {
        rect = docRect(sel.el);
        var sc = scrollClipOf(sel.el);
        clip = sc ? { x: sc.x0, y: sc.y0, w: sc.x1 - sc.x0, h: sc.y1 - sc.y0 } : null;
      }
      var badges = [];
      resolved.forEach(function (it, key) {
        if (!it.el || !it.el.isConnected || !isRendered(it.el)) return;
        var vis = visibleRegionOf(it.el);
        if (!vis) return;   /* 看得见的部分是空的：不画角标 */
        /* 锚点 = 角标 20px 圆的圆心（文档坐标），规则（方案 10-③：圆心落在组件右
           上角；贴着页面边缘的角标完整露出——不内缩半径）：
           · 元素自己的右上角还在可视部分的右上角上（完全可见，容差 0.5px）→ 圆心 =
             元素矩形的右上角；
           · 右边 / 上边被裁掉（滚出滚动区、出页面可视范围）→ 圆心 = 看得见那部分的
             右上角；
           最后把圆心夹回可视部分范围内兜底（可视部分再薄，圆心也在角上，不会落到
           可视部分之外）。文字不被圆压住：完全可见时圆只盖住右上角那一角 */
        var r0 = it.el.getBoundingClientRect();
        var ex1 = r0.right + window.scrollX, ey0 = r0.top + window.scrollY;
        var atCorner = Math.abs(ex1 - vis.x1) <= 0.5 && Math.abs(ey0 - vis.y0) <= 0.5;
        var cx = Math.min(vis.x1, Math.max(vis.x0, atCorner ? ex1 : vis.x1));
        var cy = Math.min(vis.y1, Math.max(vis.y0, atCorner ? ey0 : vis.y0));
        badges.push({ key: key, n: it.n, x: Math.round(cx), y: Math.round(cy) });
      });
      var now = performance.now();
      if (!colorCache || now - colorCache.at > 400) {
        colorCache = { at: now, value: sampleColors() };
      } else if (!colorTimer) {
        /* 命中缓存的这一轮发的是上次采的色（最多 400ms 旧）：挂一个定时器到到期再采
           一次、变了才补报——主题切换发生在缓存窗口内时不会卡在旧色上 */
        colorTimer = setTimeout(function () {
          colorTimer = 0;
          colorCache = null;
          scheduleNotes(1);
        }, Math.max(1, 400 - (now - colorCache.at)));
      }
      var cols = colorCache.value;
      var sig = JSON.stringify([rect, clip, badges, cols]);
      if (sig === geoSig) return;
      geoSig = sig;
      send({ type: 'canvas-notes-geometry', rect: rect, clip: clip, badges: badges, bg: cols.bg, fg: cols.fg });
    }
    /* rAF 节流的刷新入口：level 1 只刷位置（滚动 / 缩放窗口 / 样式变化 / 动画帧），2 先重解析
       （DOM 增删后 key → 元素可能变了）。变化了才发 canvas-notes-geometry（蓝框 / 角标画在
       画布那边）。静止时不发，也就不会重算 */
    function scheduleNotes(level) {
      if (level > noteLevel) noteLevel = level;
      if (noteRaf) return;
      noteRaf = requestAnimationFrame(function () {
        noteRaf = 0;
        var mode = noteLevel;
        noteLevel = 0;
        if (mode >= 2) reparseNotes();
        sendGeometry();
      });
    }
    /* —— 跟随 CSS 过渡 / 动画 ——
       弹窗、抽屉、下拉用 transform 过渡进场时，class 变化只触发一次重画（过渡起点），
       之后每帧都在动，靠事件刷不过来。transitionrun / animationstart 这类事件只说明
       「有东西开始动了」，这里起一个 rAF 循环：每一帧看被跟踪元素（选中的层 + 角标
       目标）的矩形动没动，动了就重画；连续几帧没动、或 document.getAnimations() 空
       了就停。常驻的无限循环动画（加载指示的转圈）会让 getAnimations() 一直不空，
       但只要被跟踪的元素不跟着动，几帧后就停——不会跟着转圈永久每帧重画 */
    function trackSig() {
      var sig = '';
      if (sel && sel.el && sel.el.isConnected) {
        var r = sel.el.getBoundingClientRect();
        sig += Math.round(r.left) + ',' + Math.round(r.top) + ',' + Math.round(r.width) + ',' + Math.round(r.height) + ';';
      }
      resolved.forEach(function (it) {
        if (!it.el || !it.el.isConnected) return;
        var r = it.el.getBoundingClientRect();
        sig += Math.round(r.left) + ',' + Math.round(r.top) + ',' + Math.round(r.width) + ',' + Math.round(r.height) + ';';
      });
      return sig;
    }
    function pumpAnimations() {
      if (animRaf) return;
      if (!sel && !resolved.size) return;   /* 没有角标也没选中：没什么可跟的 */
      animStable = 0;
      animSig = '';
      var tick = function () {
        animRaf = 0;
        var anims = document.getAnimations ? document.getAnimations() : [];
        var sig = trackSig();
        var moved = sig !== animSig;
        animSig = sig;
        animStable = moved ? 0 : animStable + 1;
        scheduleNotes(1);
        if (!anims.length || animStable >= 4) { animSig = ''; return; }   /* 动完了：最后一帧已重画，停 */
        animRaf = requestAnimationFrame(tick);
      };
      animRaf = requestAnimationFrame(tick);
    }
    function watchDom() {
      var mo = new MutationObserver(function (muts) {
        var structural = false, seen = false;
        for (var i = 0; i < muts.length; i++) {
          seen = true;
          if (muts[i].type === 'childList') structural = true;
        }
        if (seen) scheduleNotes(structural ? 2 : 1);
      });
      mo.observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
      /* scroll 不冒泡，但捕获阶段沿祖先链走：window 上一个捕获监听收齐页面里所有滚动区 */
      window.addEventListener('scroll', function () { scheduleNotes(1); }, { capture: true, passive: true });
      window.addEventListener('resize', function () { scheduleNotes(1); }, { capture: true, passive: true });
      window.addEventListener('load', function () { scheduleNotes(2); });
      /* CSS 过渡 / 动画：事件（都会冒泡）先刷一次当前位置，再让 pumpAnimations 逐帧跟
         到动画结束（见上面 pumpAnimations 的注释） */
      ['transitionrun', 'transitionend', 'transitioncancel',
       'animationstart', 'animationend', 'animationcancel'].forEach(function (t) {
        window.addEventListener(t, function () { scheduleNotes(1); pumpAnimations(); });
      });
      /* Esc：有选中退一层，整页上再按一次清掉并报 canvas-notes-cleared（画布发
         canvas-notes-up 时走同一个 goUp） */
      window.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && sel) goUp();
      }, { capture: true });
      /* 画布 → 页面：只认 e.source 是父窗口的消息 */
      window.addEventListener('message', function (e) {
        if (e.source !== window.parent) return;
        var d = e.data;
        if (!d || typeof d.type !== 'string') return;
        if (d.type === 'canvas-notes-data') applyNotesData(d);
        else if (d.type === 'canvas-notes-clear') { sel = null; scheduleNotes(1); }   /* 蓝框去掉，角标保留 */
        else if (d.type === 'canvas-notes-up') goUp();
        else if (d.type === 'canvas-notes-root') selectRoot();   /* 上报，但不发 canvas-dblclick */
        else if (d.type === 'canvas-notes-pick') pickBadge(typeof d.key === 'string' ? d.key : '');   /* 干净地点了角标 */
        else if (d.type === 'canvas-scroll' && typeof d.x === 'number' && typeof d.y === 'number') {
          /* 角标的圆心落在组件矩形的右上角上，这个点常常正好在矩形外侧的第一像素（那一侧
             没有滚动条时也就落在滚动区外面）：圆心这一点滚不动，就往矩形内侧（左下）挪几个
             点再试，挪的距离都在角标 20px 的圆里 */
          var sdx = typeof d.dx === 'number' ? d.dx : 0, sdy = typeof d.dy === 'number' ? d.dy : 0;
          var offs = [[0, 0], [-1, 1], [-3, 3], [-6, 6], [-10, 10]];
          for (var oi = 0; oi < offs.length; oi++) {
            if (scrollAt(d.x + offs[oi][0], d.y + offs[oi][1], sdx, sdy)) break;
          }
        }
      });
    }
    watchDom();
  } catch (err) { /* 画布桥出错不能连累页面显示 */ }
})();
