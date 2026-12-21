
(() => {
  // ═══════════════════════════════════════════════════════════
  // 画布引擎 · 核心：文案、视图状态（缩放 / 平移）、手势与滚轮、取景、启动。
  // LOCALIZE: instantiating agent MUST translate every value in
  // UI_STRINGS to the user's conversation language. Machine fields
  // (id/class/data-*) remain English.
  // 标题、页面名、框名、导出文件名由「页面清单.js」提供（window.画布清单），
  // 那是给非程序员准备的填空式文件；画布引擎拆在 画布.js（核心）、
  // 画布-页面.js、画布-排版.js、画布-连线.js、画布-导出.js 几个文件里，一般项目不用动。
  // 本文件创建并暴露 window.画布引擎（E）：view 是缩放平移状态（zoom / panX / panY 可读写），
  // dom 是 viewport / world 引用，其余是各模块共用的函数和常量。挂到 E 上给其它模块用的接口：
  //   applyWheel（应用一次 Ctrl/⌘ 滚轮缩放）  endCanvasPan（结束平移）  focusPage（动画放大并居中到一张卡，
  //   可选 opts.aside 给右侧笔记区留位、opts.rightInset 给右侧浮窗让位）  fitView（打开时的取景）
  //   updateTransform  updateLiveDiag  cardByContentWindow（按 iframe 的 contentWindow 找到卡片）
  //   diagNodes（性能诊断的两个文字节点，清单浮窗挂进自己的状态行）
  // 触屏的双指捏合在核心里统一按 pointer 事件算（空白处的原生手指 + 卡片里转发来的合成手指），
  // 画布-交互.js 只要把每根手指的 pointer 事件派发上来，不需要另调接口。
  // ═══════════════════════════════════════════════════════════
  const UI_STRINGS = {
    zoom: { zoomIn: '放大', zoomOut: '缩小', reset: '重置视图' },
    export: {
      button: '导出',
      imageGroup: '图片',
      htmlGroup: 'HTML 画布',
      all: '整个画布', allHint: '一张总览图',
      frames: '各虚线框', framesHint: '每个框一张',
      view: '当前视图', viewHint: '所见即所得',
      html: 'HTML 画布（单文件）', htmlHint: '真页面 · 可交互 · 离线双击可开',
      htmlPickRoot: '请在弹出的窗口里选择项目根文件夹（导出要把原型页面打包进文件）',
      htmlCancel: '已取消：导出需要项目根文件夹（file:// 打开时）',
      htmlLoading: '正在生成单文件 HTML 画布…',
      htmlPacking: '正在读取页面 {done}/{total}…',
      htmlWorking: '正在拼接单文件 HTML 画布…',
      htmlDone: '已导出单文件 HTML 画布（{size}）。',
      htmlFail: '其中 {n} 张卡片的页面没拼进文件，用的是快照图：{list}',
      htmlParam: '其中 {n} 张带参数的卡片，页面没按约定读参数，用的是快照图。',
      htmlExternal: '其中 {n} 个页面引用了 http(s) 外链资源，离线打开时这些资源不会加载。',
      htmlNoPages: '画布上一张页卡都没有，导出结束。',
      loading: '正在加载原型快照…',
      working: '正在生成图片，请稍候…',
      progress: '正在生成图片 {percent}%，请稍候…',
      htmlSnapshotAt: '原型快照生成于 {time}；之后原型有改动的话，兜底快照卡里仍是旧的。',
      missing: '找不到快照（快照/_webp 里没有图片，也没有旧的 快照/快照数据.js），暂时无法导出：请先运行截图命令 node scripts/capture-snapshots.js <项目根>。',
      missingPick: '导出前请选择项目里的「快照」文件夹。',
      pickFolder: '请在弹出的窗口里选择项目里的「快照」文件夹',
      failed: '导出失败：{error}',
      doneOne: '已导出 1 张图片。',
      doneMany: '已导出 {n} 张图片。',
      snapshotAt: '原型快照生成于 {time}；之后原型有改动的话，图片里仍是旧的。',
      open: '在新标签页查看',
      noSnapshot: '暂无快照',
      formatLabel: '图片格式',
      formatJpg: 'JPG · 体积小',
      formatPng: 'PNG · 无损',
      lowRes: '其中 {n} 页的快照还是旧版 1× 的，这几页会偏糊：重新截一遍快照即可。',
      densityNote: '其中 {n} 张图因为画布较大，清晰度按 {d}× 输出；要 2× 请把图片格式切到 PNG。',
      paramMiss: '其中 {n} 张带参数的卡片没找到对应状态的快照，导出图里用的是它不带参数的画面：重新运行截快照的命令即可。',
      /* viewer：导出的 HTML 画布文件里的界面文字，原样传给 画布导出HTML.build */
      viewer: {
        titleSuffix: '画布',
        snapshotAt: '原型快照 {time}',
        zoomIn: '放大',
        zoomOut: '缩小',
        fit: '显示整个画布',
        directory: '目录',
        drawerTitle: '画布目录',
        drawerSub: '这份文件是画布的静态快照：页卡不能再点开，点下面的条目可以跳到画布上的那张卡。',
        search: '搜索页卡…',
        clearSearch: '清空搜索',
        close: '关闭目录',
        empty: '未找到匹配的页卡',
        annotBadge: '标注',
        footNote: '页卡是原型快照，双击可放大；要体验完整交互，请打开原型项目的 index.html。',
        footNoteLive: '页卡是真实页面：可以直接点击、滚动，卡内跳转会换卡；双击页卡放大。',
        drawerSubLive: '这份文件里的页卡是真实页面：可以点击体验；点下面的条目跳到画布上的那张卡。',
        navMiss: '交互版：这一跳的目标页面不在文件里，换卡没有执行。',
        cardAction: '放大',
        hints: [['滚轮', '缩放'], ['拖动', '平移'], ['双击页卡', '放大'], ['Ctrl K', '目录']],
        noSnapshot: '暂无快照',
      },
    },
    /* 页面尺寸来自「页面索引.js」与页面自报，不再离屏测量，没有要等很久的提示了 */
    /* 清单引用的页面文件不存在、分支「到」解析不到目标、锚点排不稳时的控制台提示 */
    ungrouped: {
      missing: '清单引用的页面文件不存在，已跳过：{path}',
      noTarget: '分支「到」解析不到目标，已忽略：{to}',
      unsettled: '流程框「{frame}」的锚点排了 12 轮还没稳定，个别卡可能没对上：看看这一框里的锚是不是互相顶着',
    },
    /* 性能诊断：渲染方式 + 当前存活 iframe 数，显示在「清单」浮窗「操作」一栏底部的状态行
       （悬停看完整渲染器字符串）。缩放低于懒加载门槛（8%）时缩放按钮旁亮「页面未加载」小标，
       悬停是完整的一句 */
    diag: {
      gpu: '显卡渲染',
      sw: '软件渲染',
      pages: '实时页面 {n}',
      lowZoom: '已缩到 8% 以下：页面不加载，放大后显示',
      lowZoomShort: '页面未加载',
    },
    /* 右上角「清单」浮窗（资源/清单浮窗.js）的文案：按钮、三个分页、搜索、空状态、脚注、操作清单。
       右上角原来那一行快捷键提示（2.3.3 去掉）挪到这里：要查的时候打开看，平时不占位置 */
    lists: {
      button: '清单',
      title: '清单：笔记区、标注和操作',
      dialogLabel: '清单',
      close: '关闭清单',
      tabs: { notes: '笔记', annots: '标注', ops: '操作' },
      search: { notes: '搜索笔记…', annots: '搜索标注…', ops: '搜索操作…' },
      ariaSearch: '搜索清单',
      clearSearch: '清空搜索',
      notesEmpty: '这个项目还没有笔记',
      notesNoCard: '不在画布上',
      wholePage: '整页',
      missing: '失联',
      annotsEmpty: '画布上没有标注',
      opsEmpty: '没有匹配的操作',
      noMatch: '没有匹配的条目',
      footNotes: '点一条笔记：画布转到那张页卡，右侧打开它的笔记区。',
      footAnnots: '点一条标注：画布转到那张标注卡。',
      footOps: '在笔记区里打字时，按键先让给编辑器。',
      statusLabel: '状态',
      ops: [
        { title: '画布', items: [['Ctrl / ⌘ + 拖动', '平移'], ['Ctrl / ⌘ + 滚轮', '缩放'], ['触屏单指 / 双指', '平移 / 捏合缩放'], ['右下角 − + 重置', '缩放按钮']] },
        { title: '页卡', items: [['双击页卡', '放大并居中到这一页'], ['页卡里的滚动区', '鼠标停上去直接滚'], ['悬停页卡里的组件', '显示 hover 效果']] },
        { title: '笔记区', items: [['双击页卡', '打开这一页的笔记区'], ['点组件旁的红色角标', '切到这个组件的笔记'], ['点笔记正文', '就地编辑，停手自动保存'], ['空行的 + 或 /', '插入标题、表格、清单、图片、HTML 片段'], ['选中文字', '弹出格式气泡'], ['Ctrl / ⌘ + S', '立即保存'], ['Esc', '关弹层 → 退出编辑 → 退一层 → 收起']] },
        { title: '界面', items: [['Ctrl / ⌘ + K', '项目目录'], ['右上角「导出」', '导出图片或 HTML 画布'], ['右上角「清单」', '笔记区 / 标注 / 操作清单'], ['左上角「原型」', '回到画布']] },
      ],
    },
    /* 左上角「原型」按钮：目录右边，回到画布（目前画布是唯一的页面，按钮给以后的别的页面留位） */
    proto: { button: '原型', title: '回到画布：收起目录和清单，回到打开时的取景' },
  };

  // Chrome strings live in UI_STRINGS too — applied here so the static HTML
  // above carries no visible copy at all (machine-checkable invariant).
  document.getElementById('zoomIn').setAttribute('aria-label', UI_STRINGS.zoom.zoomIn);
  document.getElementById('zoomOut').setAttribute('aria-label', UI_STRINGS.zoom.zoomOut);
  document.getElementById('zoomReset').setAttribute('aria-label', UI_STRINGS.zoom.reset);

  /* ===== 性能诊断：渲染方式（显卡 / 软件）+ 当前存活 iframe 数 =====
     两个文字节点由「清单」浮窗（资源/清单浮窗.js）挂到它「操作」一栏底部的状态行里，
     这里只建、只更新。渲染器取 WEBGL_debug_renderer_info 的字符串，含 SwiftShader、llvmpipe、
     Software、Basic Render 时算软件渲染。存活 iframe 数随懒加载的创建 / 卸载更新（updateLiveDiag） */
  const diagRenderEl = document.createElement('span');
  const diagLiveEl = document.createElement('span');
  diagRenderEl.className = 'diag-info';
  diagLiveEl.className = 'diag-info';
  try {
    const cv = document.createElement('canvas');
    const gl = cv.getContext('webgl2') || cv.getContext('webgl');
    const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
    const full = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : (gl ? String(gl.getParameter(gl.RENDERER)) : '');
    const isSoft = /SwiftShader|llvmpipe|Software|Basic Render/i.test(full);
    diagRenderEl.title = full;
    diagRenderEl.textContent = (isSoft ? UI_STRINGS.diag.sw : UI_STRINGS.diag.gpu) + ' · ';
  } catch (err) { /* WebGL 探测不了：只显示存活数 */ }
  /* 存活 iframe 数变化时更新（ensureFrame / removeFrame / 加载完成处调用）。
     首次刷数在下面 world、viewport 取到之后（updateLiveDiag 引用 world） */
  function updateLiveDiag() {
    const n = world.querySelectorAll('.canvas-el[id^="page-"] iframe').length;
    diagLiveEl.textContent = UI_STRINGS.diag.pages.split('{n}').join(String(n));
  }
  /* 缩放低于懒加载门槛：缩放按钮旁亮「页面未加载」小标（悬停是完整的一句）；高于门槛收起。
     小标在 index.html 里（2.3.3 加的）：老项目的 index.html 没有它时只是不显示，不报错 */
  const diagZoomEl = document.getElementById('zoomLowZoom');
  if (diagZoomEl) {
    diagZoomEl.title = UI_STRINGS.diag.lowZoom;
    diagZoomEl.textContent = UI_STRINGS.diag.lowZoomShort;
  }
  function updateZoomHint() {
    if (diagZoomEl) diagZoomEl.hidden = !(zoom < E.LAZY_MIN_ZOOM);
  }

  const viewport = document.getElementById('viewport');
  const world = document.getElementById('world');
  const zoomLabel = document.getElementById('zoomLabel');
  const coordIndicator = document.getElementById('coordIndicator');
  /* 主题字体（连线文字量宽、导出绘制用）。排版在脚本载入时就跑，必须在 buildCanvas 之前取好 */
  const exportStyle = getComputedStyle(document.documentElement);
  const FONT_SANS = exportStyle.getPropertyValue('--font-sans').trim();
  const FONT_MONO = exportStyle.getPropertyValue('--font-mono').trim();
  updateLiveDiag();                       /* 右上角诊断先刷一次「实时页面 0」 */

  /* ===== canvas state ===== */
  let panX = 0, panY = 0, zoom = 1;
  const MIN_ZOOM = 0.03, MAX_ZOOM = 8;

  /* ===== 各模块共用的内部接口：window.画布引擎（其它文件开头 const E = window.画布引擎）=====
     zoom / panX / panY 是上面的 let 变量，经访问器挂到 E.view 上共享（仍是同一份状态，可读写）；
     平移进行中要压掉页卡双击的时点记在 E.view.suppressPageDblClickUntil（核心写、页面模块读）；
     跨模块要用的函数和常量在各自的文件里挂到 E 上 */
  const E = window.画布引擎 = {
    view: { suppressPageDblClickUntil: 0 },
    dom: { viewport: viewport, world: world },
    UI_STRINGS: UI_STRINGS,
    uid: uid,                             /* 自增 id（各模块建元素用，函数声明有提升） */
    annotFileBase: annotFileBase,         /* 文件路径 → 文件名（共用小工具） */
    themeStyle: exportStyle,
    FONT_SANS: FONT_SANS,
    FONT_MONO: FONT_MONO,
    /* 性能诊断的两个文字节点（见上）：「清单」浮窗把它们挂进自己的状态行 */
    diagNodes: { render: diagRenderEl, live: diagLiveEl },
  };
  Object.defineProperties(E.view, {
    zoom: { get() { return zoom; }, set(v) { zoom = v; } },
    panX: { get() { return panX; }, set(v) { panX = v; } },
    panY: { get() { return panY; }, set(v) { panY = v; } },
  });

  /* updateTransform 在下面「变换写入」一段；nudgeFramesAfterZoom 在 画布-页面.js（跟着懒加载走） */

  /* ===== 缩放平移减负 =====
     滚轮连续缩放或拖拽进行中（最后一次操作 180ms 内）算一次手势：
     #viewport 加 is-gesturing（样式里去掉点阵背景图），不重排背景；两个反向缩放的 CSS 变量
     最多每 100ms 更新一次；同一帧里的多次滚轮、拖拽合并成一次 transform 写入。
     停稳后一次性补齐：去掉手势类、更新变量、重排点阵、补白屏处理和懒加载 */
  const GESTURE_IDLE_MS = 180;      /* 最后一次操作之后过多久算停稳 */
  const GESTURE_VARS_MS = 100;      /* 手势里 CSS 变量的更新间隔 */
  let gesturing = false;
  let gestureSettleTimer = 0;
  let gestureTransformPending = false;
  let varsLastAt = 0;

  function writeTransformNow() {
    world.style.transform = `translate(${panX}px,${panY}px) scale(${zoom})`;
  }
  function writeVarsNow() {
    /* 页卡编号反向缩放：缩放画布时保持屏幕字号可读 */
    world.style.setProperty('--page-label-scale', Math.min(8, 1 / zoom));
    /* 分组框虚线宽度反向缩放：画布缩小时线宽仍保持 2px 屏幕尺寸 */
    world.style.setProperty('--zoom', zoom);
    varsLastAt = performance.now();
  }
  /* 手势里的逐帧写入：只动 transform，CSS 变量按 GESTURE_VARS_MS 节流 */
  function gestureFrame() {
    gestureTransformPending = false;
    writeTransformNow();
    zoomLabel.textContent = Math.round(zoom * 100) + '%';
    if (!varsLastAt || performance.now() - varsLastAt >= GESTURE_VARS_MS) writeVarsNow();
    E.scheduleLazy();
    updateZoomHint();
  }
  /* 手势里有人动了画布：同帧的多次改动合并成一次 transform 写入，停稳后统一补齐 */
  function gestureDirty() {
    if (!gesturing) {
      gesturing = true;
      viewport.classList.add('is-gesturing');
      varsLastAt = 0;                    /* 手势开始先更新一次变量 */
    }
    clearTimeout(gestureSettleTimer);
    gestureSettleTimer = setTimeout(settleGesture, GESTURE_IDLE_MS);
    if (!gestureTransformPending) {
      gestureTransformPending = true;
      requestAnimationFrame(gestureFrame);
    }
  }
  /* 停稳：去掉手势类，按最终状态补一次完整更新 */
  function settleGesture() {
    if (!gesturing) return;
    gesturing = false;
    viewport.classList.remove('is-gesturing');
    updateTransform();
  }
  /* 交互入口统一走这里：gesture 为真表示是滚轮 / 拖拽这类连续操作 */
  function requestTransform(gesture) {
    if (gesture) gestureDirty();
    else updateTransform();
  }

  /* ===== dot grid =====
     三个背景属性拼成一次 cssText 写入：既少两次样式变更，缩放平移减负时的统计也干净 */
  function updateGrid() {
    const g = 40 * zoom;
    const ox = panX % g, oy = panY % g;
    viewport.style.cssText = `background-image:radial-gradient(circle, var(--grid-color) 0.8px, transparent 0.8px);background-size:${g}px ${g}px;background-position:${ox}px ${oy}px;`;
  }

  /* ===== 变换写入 =====
     完整更新一次：transform、两个反向缩放的 CSS 变量、缩放标签、点阵背景、
     白屏缓解（画布-页面.js 的 nudgeFramesAfterZoom）、懒加载调度、低缩放提醒 */
  function updateTransform() {
    world.style.transform = `translate(${panX}px,${panY}px) scale(${zoom})`;
    /* 页卡编号反向缩放：缩放画布时保持屏幕字号可读 */
    world.style.setProperty('--page-label-scale', Math.min(8, 1 / zoom));
    /* 分组框虚线宽度反向缩放：画布缩小时线宽仍保持 2px 屏幕尺寸 */
    world.style.setProperty('--zoom', zoom);
    zoomLabel.textContent = Math.round(zoom * 100) + '%';
    updateGrid();
    E.nudgeFramesAfterZoom();
    E.scheduleLazy();
    updateZoomHint();
  }
  E.updateTransform = updateTransform;
  E.updateLiveDiag = updateLiveDiag;

  /* ===== panning：鼠标 = Ctrl/⌘ + 左键；触屏 / 触笔 = 单指 =====
     卡片里的按下由页面转发、画布-交互.js 派发合成指针事件，和原生事件走同一套监听。
     起步门槛：鼠标挪动 4px 才开始平移；触屏 / 触笔要挪过 TOUCH_PAN_SLOP——手指轻点时
     抖几个像素很常见，门槛太低的话每次轻点都会带着画布挪一下。
     「真正平移过」：触屏的一次平移从按下点累计挪满 REAL_PAN 才算，和画布桥.js 判定
     「干净的轻点」用的位移一致（没到这个数的算轻点、可以双击放大；到了的算平移）；
     从那一刻起一段时间内页面报来的双击不放大。鼠标的平移没有抖动，一开始就算 */
  const TOUCH_PAN_SLOP = 10, REAL_PAN = 24;
  let isPanning = false, panSX, panSY, panReal = false;
  let panPending = false, panPointerId = null, panStartX = 0, panStartY = 0;

  function isCanvasInteractiveTarget(target) {
    /* .note-panel：笔记区面板（画布-笔记.js）——按在面板上不开始平移画布；
       .list-panel：右上角「清单」浮窗（清单浮窗.js），浮在画布上、自己滚动 */
    return target instanceof Element &&
      !!target.closest('button, a, input, textarea, select, [contenteditable], .zoom-controls, .note-panel, .list-panel');
  }

  function endCanvasPan(pointerId) {
    if (pointerId !== undefined && panPointerId !== null && pointerId !== panPointerId) return;
    panPending = false;
    isPanning = false;
    panPointerId = null;
    viewport.classList.remove('panning');
    document.body.classList.remove('is-panning');
  }
  E.endCanvasPan = endCanvasPan;

  let panIsTouch = false;           /* 当前这次平移跟的是不是触屏指针（鼠标拖动进行中时忽略触摸） */
  function beginPan(pointerId, x, y, isTouch) {
    panPending = true;
    panIsTouch = !!isTouch;
    panReal = false;
    panPointerId = pointerId;
    panStartX = x;
    panStartY = y;
  }

  viewport.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    if (isCanvasInteractiveTarget(e.target)) return;
    if (e.pointerType === 'mouse') {
      /* 鼠标平移 = Ctrl/⌘ + 左键（且不带 Alt，AltGr 不算），空白处和卡片里一样 */
      if (!e.isPrimary || !((e.ctrlKey || e.metaKey) && !e.altKey)) return;
      beginPan(e.pointerId, e.clientX, e.clientY, false);
      return;
    }
    /* 触屏 / 触笔：每根指针都登记，由 syncTouchGesture 决定单指平移还是双指捏合 */
    if (touchPtrs.has(e.pointerId) || (panPending && !panIsTouch)) return;
    touchPtrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    syncTouchGesture();
  });

  window.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') {
      const t = touchPtrs.get(e.pointerId);
      if (!t) return;
      t.x = e.clientX; t.y = e.clientY;
      if (pinchIds && pinchIds.indexOf(e.pointerId) !== -1) {
        pinchMove(touchPtrs.get(pinchIds[0]), touchPtrs.get(pinchIds[1]));
        return;
      }
    }
    if (!panPending || e.pointerId !== panPointerId) return;
    if (!isPanning) {
      if (Math.hypot(e.clientX - panStartX, e.clientY - panStartY) < (panIsTouch ? TOUCH_PAN_SLOP : 4)) return;
      isPanning = true;
      /* 笔记区（画布-笔记.js）监听：开始拖动画布 → 取消选中。
         focusPage 的放大动画和缩放按钮不走这里，不会取消 */
      window.dispatchEvent(new CustomEvent('canvas:gesturestart', { detail: { type: 'pan' } }));
      panReal = !panIsTouch;
      if (panReal) E.view.suppressPageDblClickUntil = performance.now() + 300;
      viewport.classList.add('panning');
      document.body.classList.add('is-panning');
      panSX = panStartX - panX;
      panSY = panStartY - panY;
    }
    if (!panReal && Math.hypot(e.clientX - panStartX, e.clientY - panStartY) >= REAL_PAN) {
      panReal = true;
      /* 屏蔽到一次双击轻点可能结束的最晚时刻（页面侧：两次按下间隔 300ms + 按住 250ms） */
      E.view.suppressPageDblClickUntil = performance.now() + 600;
    }
    panX = e.clientX - panSX;
    panY = e.clientY - panSY;
    requestTransform(true);                /* 拖拽进行中走手势的快速路径 */
  });

  function endPointer(e) {
    if (e.pointerType === 'mouse') { endCanvasPan(e.pointerId); return; }
    if (touchPtrs.delete(e.pointerId)) syncTouchGesture();
  }
  window.addEventListener('pointerup', endPointer);
  window.addEventListener('pointercancel', endPointer);
  window.addEventListener('blur', () => {
    endCanvasPan();
    touchPtrs.clear();
    if (pinchIds) { pinchIds = null; pinchEnd(); }
  });

  /* ===== wheel: Ctrl/⌘ + 滚轮 = 缩放（以光标为中心）；普通滚轮画布不响应 =====
     普通滚轮的唯一作用是页面滚动区自己滚（画布桥里处理），滚到头、非滚动区、
     空白处画布一律不动——所以不带修饰键的滚轮在这里直接忽略。
     「应用一次滚轮」抽成独立函数给转发来的滚轮（卡片 iframe 接收鼠标时由页面
     转发）用；zoomChord 由调用方算好：(ctrlKey || metaKey) && !altKey（AltGr 不算） */
  function applyWheel(deltaX, deltaY, zoomChord, viewX, viewY) {
    if (!zoomChord) return;
    /* 笔记区（画布-笔记.js）监听：滚轮缩放开始 → 取消选中 */
    window.dispatchEvent(new CustomEvent('canvas:gesturestart', { detail: { type: 'zoom' } }));
    const wx = (viewX - panX) / zoom, wy = (viewY - panY) / zoom;
    const factor = deltaY > 0 ? 0.95 : 1.05;
    zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom * factor));
    panX = viewX - wx * zoom;
    panY = viewY - wy * zoom;
    requestTransform(true);
  }
  E.applyWheel = applyWheel;
  viewport.addEventListener('wheel', (e) => {
    const chord = (e.ctrlKey || e.metaKey) && !e.altKey;
    /* 笔记区面板（画布-笔记.js）例外：不带 Ctrl/⌘ 的普通滚轮落在面板里时不拦，
       留给面板自己滚内容 */
    if (!chord && window.画布笔记 && window.画布笔记.isPanelTarget(e.target)) return;
    /* 笔记区角标（画布-笔记.js）例外：普通滚轮落在角标上转发 canvas-scroll 给页面，
       替落点下的滚动区滚（滚到头或不在滚动区上页面什么都不做）；Ctrl/⌘ + 滚轮仍然
       缩放画布（走下面的 applyWheel） */
    if (!chord && window.画布笔记 && typeof window.画布笔记.forwardBadgeWheel === 'function' && window.画布笔记.forwardBadgeWheel(e)) {
      e.preventDefault();
      return;
    }
    e.preventDefault();
    const r = viewport.getBoundingClientRect();
    applyWheel(e.deltaX, e.deltaY, chord, e.clientX - r.left, e.clientY - r.top);
  }, { passive: false });
  /* Ctrl/⌘ + 滚轮落在界面控件上（右下角缩放按钮、「导出」、目录抽屉——它们是 viewport 的
     兄弟节点，事件不经过上面那个监听）：同样以光标为中心缩放画布。不拦的话这里会触发
     浏览器的整页缩放 */
  window.addEventListener('wheel', (e) => {
    if (!((e.ctrlKey || e.metaKey) && !e.altKey) || !(e.target instanceof Element) || viewport.contains(e.target)) return;
    e.preventDefault();
    const r = viewport.getBoundingClientRect();
    applyWheel(e.deltaX, e.deltaY, true, e.clientX - r.left, e.clientY - r.top);
  }, { capture: true, passive: false });

  /* ===== zoom buttons ===== */
  function zoomAt(factor) {
    const r = viewport.getBoundingClientRect();
    const cx = r.width / 2, cy = r.height / 2;
    const wx = (cx - panX) / zoom, wy = (cy - panY) / zoom;
    zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom * factor));
    panX = cx - wx * zoom;
    panY = cy - wy * zoom;
    updateTransform();
  }
  document.getElementById('zoomIn').onclick = () => zoomAt(1.25);
  document.getElementById('zoomOut').onclick = () => zoomAt(0.8);
  document.getElementById('zoomReset').onclick = fitAllView;
  document.getElementById('zoomReset').title = UI_STRINGS.zoom.reset;

  /* ===== 点击页面：动画放大并居中进入该页面 =====
     opts.aside（可选，画布坐标 px）：右侧笔记区的占位宽（面板 400，紧贴原型、无间距）。
     带上它就按「卡宽 + aside」取景和居中，卡和右侧笔记区一起落进视口；
     不带（目录抽屉跳转、缩放按钮、原生双击等）行为不变。
     opts.rightInset（可选，屏幕 px）：视口右侧被浮窗挡住的宽度（清单浮窗开着时）——
     取景和居中都只算左边没被挡住的那一段，卡和笔记区不会被压在浮窗底下 */
  function focusPage(el, opts) {
    const r = viewport.getBoundingClientRect();
    const px = parseFloat(el.style.left), py = parseFloat(el.style.top);
    const w = el.offsetWidth, h = el.offsetHeight;
    const aside = opts && typeof opts.aside === 'number' && opts.aside > 0 ? opts.aside : 0;
    const inset = opts && typeof opts.rightInset === 'number' && opts.rightInset > 0 ? Math.min(opts.rightInset, r.width * 0.6) : 0;
    const availW = r.width - inset;
    const fit = Math.min((availW - 120) / (w + aside), (r.height - 120) / h);
    const tz = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, fit));
    const tx = availW / 2 - (px + (w + aside) / 2) * tz;
    const ty = r.height / 2 - (py + h / 2) * tz;
    const sx = panX, sy = panY, sz = zoom, t0 = performance.now(), D = 350;
    function step(t) {
      const k = Math.min(1, (t - t0) / D);
      const e = 1 - Math.pow(1 - k, 3);
      zoom = sz + (tz - sz) * e;
      panX = sx + (tx - sx) * e;
      panY = sy + (ty - sy) * e;
      updateTransform();
      if (k < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }
  E.focusPage = focusPage;

  /* ===== coord indicator ===== */
  viewport.addEventListener('pointermove', (e) => {
    if (isPanning) return;
    const r = viewport.getBoundingClientRect();
    coordIndicator.textContent = `${Math.round((e.clientX - r.left - panX) / zoom)}, ${Math.round((e.clientY - r.top - panY) / zoom)}`;
  });

  /* ===== 触屏手势：每根手指都登记进 touchPtrs，由 syncTouchGesture 决定当前手势 =====
     一根手指 = 平移，两根 = 捏合（以两指中点为中心缩放 + 中点位移平移），第三根起
     不理；捏合中抬起一根，剩下的那根接着平移。空白处的手指是原生事件、卡片里的是
     页面转发来的合成事件，对这套逻辑没有区别——两根手指一根在空白处、一根在卡片里
     （或分在两张卡里）也能捏合。全部走 pointer 事件、不另听 touch 事件：触摸事件只
     派发给第一根手指所在的文档，跨文档的多指凑不齐两根 */
  const touchPtrs = new Map();      /* 按着的触屏 / 触笔指针：pointerId → { x, y } 视口坐标 */
  let pinchIds = null;              /* 参与捏合的两根指针；null = 没在捏合 */
  let lastPinchDist = null, lastPinchCenter = null;   /* 上一次的两指间距和中点（增量算缩放） */

  function pinchStart(p, q) {
    lastPinchDist = Math.hypot(q.x - p.x, q.y - p.y);
    lastPinchCenter = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
    E.view.suppressPageDblClickUntil = performance.now() + 400;
    /* 笔记区（画布-笔记.js）监听：双指捏合开始 → 取消选中 */
    window.dispatchEvent(new CustomEvent('canvas:gesturestart', { detail: { type: 'pinch' } }));
  }
  function pinchMove(p, q) {
    const dist = Math.hypot(q.x - p.x, q.y - p.y);
    const center = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
    if (lastPinchDist > 0) {
      const r = viewport.getBoundingClientRect();
      const mx = center.x - r.left, my = center.y - r.top;
      const wx = (mx - panX) / zoom, wy = (my - panY) / zoom;
      zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom * Math.pow(dist / lastPinchDist, 0.6)));
      panX = mx - wx * zoom;
      panY = my - wy * zoom;
    }
    if (lastPinchCenter) {
      panX += center.x - lastPinchCenter.x;
      panY += center.y - lastPinchCenter.y;
    }
    lastPinchDist = dist;
    lastPinchCenter = center;
    requestTransform(true);                /* 两根手指各来一条移动，合帧后再写 transform */
  }
  function pinchEnd() {
    lastPinchDist = null;
    lastPinchCenter = null;
  }
  function syncTouchGesture() {
    const ids = Array.from(touchPtrs.keys());
    if (pinchIds) {
      pinchIds = pinchIds.filter((id) => touchPtrs.has(id));
      if (pinchIds.length === 2) return;  /* 捏合还在进行（第三根手指落下或抬起都不影响） */
      pinchIds = null;                     /* 捏合结束：其中一根抬起了 */
      pinchEnd();
    }
    endCanvasPan();                        /* 手指有增减：先收掉单指平移，再按现状重新起算 */
    if (ids.length >= 2) {                 /* 两根手指按着：捏合 */
      pinchIds = [ids[0], ids[1]];
      pinchStart(touchPtrs.get(ids[0]), touchPtrs.get(ids[1]));
    } else if (ids.length === 1) {         /* 只剩一根：以它当前的位置重新起算单指平移 */
      beginPan(ids[0], touchPtrs.get(ids[0]).x, touchPtrs.get(ids[0]).y, true);
    }
  }

  /* 空白处的触摸归画布自己处理（上面这套 pointer 事件）：touchstart 一律 preventDefault，
     不让浏览器接管——接管后会派 pointercancel 掐断指针流，还会捏合缩放、双击缩放页面。
     落在卡片 iframe 里的触摸到不了这里（页面桥按规则处理） */
  /* 笔记区面板（画布-笔记.js）例外：落在面板里的手指不拦（面板 touch-action: pan-y，
     原生滚面板内容），也不登记进画布的触屏手势（pointerdown 里面板算交互区） */
  viewport.addEventListener('touchstart', (e) => {
    if (window.画布笔记 && window.画布笔记.isPanelTarget(e.target)) return;
    e.preventDefault();
  }, { passive: false });

  /* ===== unique id ===== */
  let _id = 0;
  function uid(prefix) { return (prefix || 'el') + '-' + (++_id); }

  /* ===== 文件路径 → 文件名（去掉 ? 后面的参数：清单里可以写 原型/xxx.html?scene=group 这样的地址） =====
     取法在 画布-排版.js（纯函数，Node 构建布局用的同一份）；调用时才取，排版脚本排在本文件后面加载 */
  function annotFileBase(path) { return window.画布排版核心.annotFileBase(path); }

  /* ===== 取景：按元素包围盒自动适配，左上角给目录按钮留安全区 =====
     打开时框住前 5 个流程框（不足 5 个就全部）并留边——开场的画面是离用户最近的流程，
     不必缩到全图；「复位视图」按钮框住全图。取景之后懒加载只装视野附近的页面 */
  function fitToEls(els) {
    if (!els || !els.length) return;
    const r = viewport.getBoundingClientRect();
    const boundsMinX = Math.min(...els.map((el) => parseFloat(el.style.left)));
    const boundsMinY = Math.min(...els.map((el) => parseFloat(el.style.top)));
    const boundsMaxX = Math.max(...els.map((el) => parseFloat(el.style.left) + el.offsetWidth));
    const boundsMaxY = Math.max(...els.map((el) => parseFloat(el.style.top) + el.offsetHeight));
    const contentW = boundsMaxX - boundsMinX;
    const contentH = boundsMaxY - boundsMinY;
    const safeLeft = 140;
    const safeTop = 80;
    const availW = Math.max(320, r.width - safeLeft - 40);
    const availH = Math.max(240, r.height - safeTop - 40);
    zoom = Math.min(1, Math.max(MIN_ZOOM, Math.min(availW / contentW, availH / contentH)));
    panX = safeLeft + (availW - contentW * zoom) / 2 - boundsMinX * zoom;
    panY = safeTop + (availH - contentH * zoom) / 2 - boundsMinY * zoom;
    updateTransform();
  }
  /* 首屏：框住前 5 个流程框（按框顶从上到下排序；不足 5 个全部），没有流程框时退回全部元素。
     框完低于懒加载门槛（LAZY_MIN_ZOOM）时取门槛值，并把取景范围的左上角（就是第一个流程框的
     左上角）放到视口左上角、留常规边距——保证一打开就是加载好的真实页面，而不是一屏没加载的占位卡。
     「复位视图」（fitAllView）不受门槛影响，照旧框住全图 */
  function fitView() {
    const frames = Array.from(world.querySelectorAll('.group-frame'))
      .sort((a, b) => parseFloat(a.style.top) - parseFloat(b.style.top))
      .slice(0, 5);
    const els = frames.length ? frames : Array.from(world.querySelectorAll('.canvas-el'));
    if (!els.length) return;
    const r = viewport.getBoundingClientRect();
    const boundsMinX = Math.min(...els.map((el) => parseFloat(el.style.left)));
    const boundsMinY = Math.min(...els.map((el) => parseFloat(el.style.top)));
    const boundsMaxX = Math.max(...els.map((el) => parseFloat(el.style.left) + el.offsetWidth));
    const boundsMaxY = Math.max(...els.map((el) => parseFloat(el.style.top) + el.offsetHeight));
    const safeLeft = 140;
    const safeTop = 80;
    const availW = Math.max(320, r.width - safeLeft - 40);
    const availH = Math.max(240, r.height - safeTop - 40);
    const fitZoom = Math.min(1, Math.min(availW / (boundsMaxX - boundsMinX), availH / (boundsMaxY - boundsMinY)));
    if (fitZoom >= E.LAZY_MIN_ZOOM) {
      /* 框得住（门槛之上）：居中框住这 5 个框 */
      zoom = Math.max(MIN_ZOOM, fitZoom);
      panX = safeLeft + (availW - (boundsMaxX - boundsMinX) * zoom) / 2 - boundsMinX * zoom;
      panY = safeTop + (availH - (boundsMaxY - boundsMinY) * zoom) / 2 - boundsMinY * zoom;
    } else {
      /* 门槛下限：取 LAZY_MIN_ZOOM，第一个流程框的左上角落在视口左上角（留常规边距） */
      zoom = E.LAZY_MIN_ZOOM;
      panX = safeLeft - boundsMinX * zoom;
      panY = safeTop - boundsMinY * zoom;
    }
    updateTransform();
  }
  E.fitView = fitView;               /* 左上角「原型」按钮（清单浮窗.js）：回到打开时的取景 */
  /* 复位视图：框住全图 */
  function fitAllView() {
    fitToEls(Array.from(world.querySelectorAll('.canvas-el')));
  }

  /* ===== 内部接口：根据卡片 iframe 的 contentWindow 找到卡片元素，找不到返回 null =====
     卡片 iframe 接收了鼠标、页面要把滚轮 / 按下转发给画布时（画布桥），用它定位事件属于哪张卡 */
  function cardByContentWindow(win) {
    if (!win) return null;
    const frames = world.querySelectorAll('.canvas-el[id^="page-"] iframe');
    for (const f of frames) {
      try { if (f.contentWindow === win) return f.closest('.canvas-el[id^="page-"]'); } catch (err) { /* 跨源取不到就找下一张 */ }
    }
    return null;
  }
  E.cardByContentWindow = cardByContentWindow;

  /* ===== 目录抽屉「原型」一组：由清单自动生成，不用再改 index.html；索引里有、清单没引用的页面不列 ===== */
  function buildDrawer(manifest) {
    const host = document.getElementById('dirGroups');
    if (!host) return;
    const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const annotName = (p) => p.标注名称 || ((p.名称 || E.annotFileBase(p.标注).replace(/\.(html|page\.js)$/i, '')).split(' · ')[0] + ' · 交互标注');
    const item = (href, icon, name, badge) =>
      '<a class="dir-item" href="' + esc(href) + '" target="_blank" rel="noopener" data-dir-item data-search="' + esc(name + ' ' + href) + '" title="' + esc(href) + '">' +
      '<span class="dir-ic"><svg width="16" height="16" aria-hidden="true"><use href="#' + icon + '"/></svg></span>' +
      '<span class="dir-name">' + esc(name) + '</span>' +
      (badge ? '<span class="dir-badge is-live">' + esc(badge) + '</span>' : '') +
      '<svg class="dir-ext" width="12" height="12" aria-hidden="true"><use href="#dirIcExt"/></svg></a>';
    const section = (title, items) => items.length
      ? '<section class="dir-group" data-dir-group><div class="dir-group-head"><span>' + esc(title) + '</span><span class="dir-group-count">' + items.length + '</span></div>' + items.join('') + '</section>'
      : '';
    const pageMap = new Map();
    const annotMap = new Map();
    manifest.流程框.forEach((frame) => (frame.页面 || []).forEach((p) => {
      if (p.文件 && !pageMap.has(p.文件)) pageMap.set(p.文件, p);
      if (p.标注 && !annotMap.has(p.标注)) annotMap.set(p.标注, p);
    }));
    const pageItems = Array.from(pageMap.values()).map((p) => item(p.文件, 'dirIcPage', p.名称 || E.annotFileBase(p.文件).replace(/\.(html|page\.js)$/i, ''), '交互'));
    const pageSection = pageItems.length
      ? '<section class="dir-group" data-dir-group><div class="dir-group-head"><span>原型</span><span class="dir-group-count">' + pageItems.length + '</span></div>' + pageItems.join('') + '</section>'
      : '';
    const annotItems = Array.from(annotMap.values()).map((p) => item(p.标注, 'dirIcNote', annotName(p), '标注'));
    host.innerHTML = pageSection + section('标注', annotItems);
  }

  /* ===== 启动：读清单 → 生成目录 → 排画布 → 取景 =====
     尺寸直接取「页面索引.js」（缺失时退回清单与默认值），不再离屏加载页面测量；
     页面加载后报来的尺寸、标注高度由 relayout 事后纠正（见 画布-页面.js 的两条消息处理）。
     排版、连线、导出在后面的模块文件里，要等它们都执行完才能启动：
     监听 DOMContentLoaded；脚本晚于它注入（事件已过）时立即执行 */
  const manifest = window.画布清单;
  E.manifest = manifest;
  const startCanvas = () => {
    if (!manifest || !Array.isArray(manifest.流程框)) {
      document.body.insertAdjacentHTML('beforeend',
        '<div style="position:fixed;inset:0;z-index:99;display:flex;align-items:center;justify-content:center;background:var(--bg);font:15px/2 var(--font-sans),sans-serif;color:var(--text-secondary);text-align:center;">' +
        '没找到页面清单文件 <b>页面清单.js</b><br>请确认它和 index.html 在同一文件夹，里面定义了 window.画布清单</div>');
    } else {
      document.title = (manifest.标题 || 'MO 画布') + ' · 模板v2.0';
      buildDrawer(manifest);
      /* 2.3：布局只有一条路——构建渲染.js 取布局数据（产物有效就用产物，否则在浏览器里用纯函数重算）再按数据摆。
         ?rebuild=1 不用产物，一律重算（构建、对照调试用） */
      const forceBuild = /[?&]rebuild=1/.test(location.search);
      if (!forceBuild && E.renderBuilt) E.renderBuilt(manifest);
      else E.buildCanvas(manifest);
      fitView();
    }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startCanvas);
  else startCanvas();
})();
