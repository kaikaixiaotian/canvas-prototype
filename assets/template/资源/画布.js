
(() => {
  // ═══════════════════════════════════════════════════════════
  // LOCALIZE: instantiating agent MUST translate every value in
  // UI_STRINGS to the user's conversation language. Machine fields
  // (id/class/data-*) remain English.
  // 标题、页面名、框名、导出文件名由「页面清单.js」提供（window.画布清单），
  // 那是给非程序员准备的填空式文件；本文件是画布引擎，一般项目不用动。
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
      html: '整个画布', htmlHint: '单文件 · 可缩放',
      loading: '正在加载原型快照…',
      working: '正在生成图片，请稍候…',
      progress: '正在生成图片 {percent}%，请稍候…',
      htmlLoading: '正在生成 HTML 画布…',
      htmlCompress: '正在压缩快照 {done}/{total}…',
      htmlWorking: '正在拼接 HTML 画布…',
      htmlDone: '已导出 HTML 画布（{size}）。',
      htmlSnapshotAt: '原型快照生成于 {time}；之后原型有改动的话，这个文件里仍是旧的。',
      htmlCompressedNote: '快照已压缩为 WebP，体积比原来小一半左右。',
      htmlNoCompressNote: '当前浏览器不支持压缩快照，已原样内嵌，文件较大。',
      missing: '找不到快照数据（快照/快照数据.js），暂时无法导出。',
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
        cardAction: '放大',
        hints: [['滚轮', '缩放'], ['拖动', '平移'], ['双击页卡', '放大'], ['Ctrl K', '目录']],
        noSnapshot: '暂无快照',
      },
    },
    /* 读取页面尺寸要等得久时（网络慢），画布中间的提示 */
    loading: {
      measuring: '正在读取页面尺寸…',
      retrying: '网络较慢，正在重新加载 {n} 个页面…',
    },
    kbdHints: [['滚轮', '平移'], ['Ctrl / ⌘ + 滚轮', '缩放'], ['Ctrl / ⌘ + Z', '撤销']],
    sections: { intro: '01 项目介绍', designSystem: '02 设计系统', deliverables: '03 设计稿' },
    intro: {
      title: 'MO 移动办公',
      desc: '移动办公与 MO 智能体整合的新版桌面客户端，一级导航精简为 MO智能体 / 消息 / 通讯录 / 工作台。',
      tags: ['桌面端 1440×900', '高保真原型', '双界面', 'AI 智能体入口'],
    },
    diagram: {
      home: 'MO智能体主页', subMo: 'body data-view="mo"',
      msg: '消息界面', subMsg: 'body data-view="msg"',
      caption: '点击左侧导航切换',
    },
    notes: {
      avatar: { tag: '复刻说明', body: '头像为 SVG 剪影占位。' },
      watermark: { tag: '复刻说明', body: '生产水印未复刻。' },
      todo: { tag: '本次新增', body: '通讯录 / 工作台为本次新增页面。' },
    },
    ds: {
      colorTitle: '色彩令牌（取自页面令牌定义）',
      typeTitle: '字体阶梯 · Microsoft YaHei',
      compTitle: '核心组件样例',
    },
    pages: {
        pageA: '示例页 · 首页',
        pageB: '示例页 · 详情',
        annotA: '示例页A · 交互标注',
    },
    groups: {
        demoFlow: '示例流程',
    },
  };

  // Chrome strings live in UI_STRINGS too — applied here so the static HTML
  // above carries no visible copy at all (machine-checkable invariant).
  document.getElementById('zoomIn').setAttribute('aria-label', UI_STRINGS.zoom.zoomIn);
  document.getElementById('zoomOut').setAttribute('aria-label', UI_STRINGS.zoom.zoomOut);
  document.getElementById('zoomReset').setAttribute('aria-label', UI_STRINGS.zoom.reset);
  document.getElementById('kbdHint').innerHTML = UI_STRINGS.kbdHints
    .map(([keys, action]) => `<span><kbd>${keys}</kbd> ${action}</span>`)
    .join('');

  const viewport = document.getElementById('viewport');
  const world = document.getElementById('world');
  const zoomLabel = document.getElementById('zoomLabel');
  const coordIndicator = document.getElementById('coordIndicator');

  /* ===== canvas state ===== */
  let panX = 0, panY = 0, zoom = 1;
  const MIN_ZOOM = 0.03, MAX_ZOOM = 8;

  function updateTransform() {
    world.style.transform = `translate(${panX}px,${panY}px) scale(${zoom})`;
    /* 页卡编号反向缩放：缩放画布时保持屏幕字号可读 */
    world.style.setProperty('--page-label-scale', Math.min(8, 1 / zoom));
    /* 分组框虚线宽度反向缩放：画布缩小时线宽仍保持 2px 屏幕尺寸 */
    world.style.setProperty('--zoom', zoom);
    zoomLabel.textContent = Math.round(zoom * 100) + '%';
    updateGrid();
    nudgeFramesAfterZoom();
  }

  /* ===== 缩放停稳后让可视范围内的原型 iframe 按新缩放重绘一遍 =====
     画布用 transform 整体缩放，浏览器对强缩小的 iframe 常不重绘，出现黑块/花屏；
     缩放停稳 250ms 后把可视卡片的 iframe 短暂隐藏再显示，逼浏览器重建它的绘制表面 */
  let nudgeTimer = 0;
  let nudgedAtZoom = 0;
  function nudgeFramesAfterZoom() {
    clearTimeout(nudgeTimer);
    nudgeTimer = setTimeout(() => {
      if (zoom === nudgedAtZoom || zoom >= 0.6) return;
      nudgedAtZoom = zoom;
      const vr = viewport.getBoundingClientRect();
      world.querySelectorAll('.canvas-el[id^="page-"] iframe').forEach((f) => {
        const r = f.getBoundingClientRect();
        if (r.right < vr.left || r.left > vr.right || r.bottom < vr.top || r.top > vr.bottom) return;
        f.style.display = 'none';
        requestAnimationFrame(() => { f.style.display = ''; });
      });
    }, 250);
  }

  /* ===== dot grid ===== */
  function updateGrid() {
    const g = 40 * zoom;
    const ox = panX % g, oy = panY % g;
    viewport.style.backgroundImage = `radial-gradient(circle, var(--grid-color) 0.8px, transparent 0.8px)`;
    viewport.style.backgroundSize = `${g}px ${g}px`;
    viewport.style.backgroundPosition = `${ox}px ${oy}px`;
  }

  /* ===== panning ===== */
  let isPanning = false, panSX, panSY;
  let panPending = false, panPointerId = null, panStartX = 0, panStartY = 0;
  let suppressPageDblClickUntil = 0;

  function isCanvasInteractiveTarget(target) {
    return target instanceof Element &&
      !!target.closest('button, a, input, textarea, select, [contenteditable], .zoom-controls');
  }

  function endCanvasPan(pointerId) {
    if (pointerId !== undefined && panPointerId !== null && pointerId !== panPointerId) return;
    panPending = false;
    isPanning = false;
    panPointerId = null;
    viewport.classList.remove('panning');
    document.body.classList.remove('is-panning');
  }

  viewport.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !e.isPrimary) return;
    if (isCanvasInteractiveTarget(e.target)) return;
    panPending = true;
    panPointerId = e.pointerId;
    panStartX = e.clientX;
    panStartY = e.clientY;
  });

  window.addEventListener('pointermove', (e) => {
    if (!panPending || e.pointerId !== panPointerId) return;
    if (!isPanning) {
      if (Math.hypot(e.clientX - panStartX, e.clientY - panStartY) < 4) return;
      isPanning = true;
      suppressPageDblClickUntil = performance.now() + 300;
      viewport.classList.add('panning');
      document.body.classList.add('is-panning');
      panSX = panStartX - panX;
      panSY = panStartY - panY;
    }
    panX = e.clientX - panSX;
    panY = e.clientY - panSY;
    updateTransform();
  });

  window.addEventListener('pointerup', (e) => endCanvasPan(e.pointerId));
  window.addEventListener('pointercancel', (e) => endCanvasPan(e.pointerId));
  window.addEventListener('blur', () => endCanvasPan());

  /* ===== 页面内胶囊栏：隐藏滚动条，按住横向拖动，不触发画布平移 ===== */
  let capDrag = null;
  world.addEventListener('pointerdown', (e) => {
    const scroller = e.target instanceof Element && e.target.closest('.skill-caps');
    if (!scroller || e.pointerType !== 'mouse' || e.button !== 0) return;
    capDrag = { el: scroller, x: e.clientX, left: scroller.scrollLeft, moved: false, id: e.pointerId };
    try { scroller.setPointerCapture(e.pointerId); } catch (err) {}
    e.stopPropagation();
  }, true);
  window.addEventListener('pointermove', (e) => {
    if (!capDrag || e.pointerId !== capDrag.id) return;
    const dx = e.clientX - capDrag.x;
    if (!capDrag.moved && Math.abs(dx) > 4) {
      capDrag.moved = true;
      capDrag.el.classList.add('dragging');
    }
    if (capDrag.moved) {
      capDrag.el.scrollLeft = capDrag.left - dx / zoom;
      e.preventDefault();
    }
  });
  function endCapDrag(e) {
    if (!capDrag || (e.pointerId !== undefined && e.pointerId !== capDrag.id)) return;
    const el = capDrag.el, moved = capDrag.moved, id = capDrag.id;
    capDrag = null;
    el.classList.remove('dragging');
    try { el.releasePointerCapture(id); } catch (err) {}
    if (moved) {
      const suppress = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
      el.addEventListener('click', suppress, true);
      setTimeout(() => el.removeEventListener('click', suppress, true), 300);
    }
  }
  window.addEventListener('pointerup', endCapDrag);
  window.addEventListener('pointercancel', endCapDrag);

  /* ===== wheel: trackpad scroll = pan, pinch/ctrl+scroll = zoom ===== */
  viewport.addEventListener('wheel', (e) => {
    e.preventDefault();
    const rect = viewport.getBoundingClientRect();

    if (e.ctrlKey || e.metaKey) {
      const mx = e.clientX - rect.left, my = e.clientY - rect.top;
      const wx = (mx - panX) / zoom, wy = (my - panY) / zoom;
      const factor = e.deltaY > 0 ? 0.95 : 1.05;
      zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom * factor));
      panX = mx - wx * zoom;
      panY = my - wy * zoom;
    } else {
      const hasX = Math.abs(e.deltaX) > 0.5;
      if (hasX || Math.abs(e.deltaX) > Math.abs(e.deltaY) * 0.3) {
        panX -= e.deltaX;
        panY -= e.deltaY;
      } else {
        const mx = e.clientX - rect.left, my = e.clientY - rect.top;
        const wx = (mx - panX) / zoom, wy = (my - panY) / zoom;
        const factor = e.deltaY > 0 ? 0.95 : 1.05;
        zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom * factor));
        panX = mx - wx * zoom;
        panY = my - wy * zoom;
      }
    }
    updateTransform();
  }, { passive: false });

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
  document.getElementById('zoomReset').onclick = () => { zoom = 1; panX = 0; panY = 0; updateTransform(); };
  document.getElementById('zoomReset').title = UI_STRINGS.zoom.reset;

  /* ===== 点击页面：动画放大并居中进入该页面 ===== */
  function focusPage(el) {
    const r = viewport.getBoundingClientRect();
    const px = parseFloat(el.style.left), py = parseFloat(el.style.top);
    const w = el.offsetWidth, h = el.offsetHeight;
    const fit = Math.min((r.width - 120) / w, (r.height - 120) / h);
    const tz = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, fit));
    const tx = r.width / 2 - (px + w / 2) * tz;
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

  /* ===== coord indicator ===== */
  viewport.addEventListener('pointermove', (e) => {
    if (isPanning) return;
    const r = viewport.getBoundingClientRect();
    coordIndicator.textContent = `${Math.round((e.clientX - r.left - panX) / zoom)}, ${Math.round((e.clientY - r.top - panY) / zoom)}`;
  });

  /* ===== touch gestures ===== */
  let lastPinchDist = null, lastPinchCenter = null;

  viewport.addEventListener('touchstart', (e) => {
    if (e.touches.length === 2) {
      const t0 = e.touches[0], t1 = e.touches[1];
      lastPinchDist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
      lastPinchCenter = { x: (t0.clientX + t1.clientX) / 2, y: (t0.clientY + t1.clientY) / 2 };
      e.preventDefault();
    }
  }, { passive: false });

  viewport.addEventListener('touchmove', (e) => {
    if (e.touches.length !== 2) return;
    e.preventDefault();
    const t0 = e.touches[0], t1 = e.touches[1];
    const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
    const center = { x: (t0.clientX + t1.clientX) / 2, y: (t0.clientY + t1.clientY) / 2 };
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
    updateTransform();
  }, { passive: false });

  viewport.addEventListener('touchend', (e) => {
    if (e.touches.length < 2) { lastPinchDist = null; lastPinchCenter = null; }
  });

  /* ===== undo ===== */
  const undoStack = [];
  function saveUndo() {
    const s = [];
    world.querySelectorAll('.canvas-el').forEach(el => {
      s.push({ id: el.id, left: el.style.left, top: el.style.top });
    });
    undoStack.push({ panX, panY, zoom, assets: s });
    if (undoStack.length > 60) undoStack.shift();
  }
  function undo() {
    if (!undoStack.length) return;
    const st = undoStack.pop();
    panX = st.panX; panY = st.panY; zoom = st.zoom;
    st.assets.forEach(a => {
      const el = document.getElementById(a.id);
      if (el) { el.style.left = a.left; el.style.top = a.top; }
    });
    updateTransform();
  }
  document.addEventListener('keydown', (e) => {
    if (e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable]')) return;
    if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); undo(); }
  });

  /* ===== draggable ===== */
  function makeDraggable(el) {
    if (el.classList.contains('canvas-arrow')) return;  /* 连线不随缩放变动、也不可拖动：点击穿透到画布变成平移 */
    let dragging = false, sx, sy, ox, oy;
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || (e.target instanceof Element && e.target.closest('button, a, input, textarea, select, [contenteditable]'))) return;
      dragging = true;
      el.classList.add('dragging');
      saveUndo();
      sx = e.clientX; sy = e.clientY;
      ox = parseFloat(el.style.left); oy = parseFloat(el.style.top);
      el.setPointerCapture(e.pointerId);
      e.stopPropagation();
    });
    el.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      el.style.left = (ox + (e.clientX - sx) / zoom) + 'px';
      el.style.top = (oy + (e.clientY - sy) / zoom) + 'px';
    });
    el.addEventListener('pointerup', () => {
      if (dragging) { dragging = false; el.classList.remove('dragging'); }
    });
  }

  /* ===== unique id ===== */
  let _id = 0;
  function uid(prefix) { return (prefix || 'el') + '-' + (++_id); }

  /* ===== API: addSection ===== */
  function addSection(rowY, label) {
    const parts = label.split(' ');
    const num = parts[0] || '';
    const rest = parts.slice(1).join(' ');
    const el = document.createElement('div');
    el.className = 'section-header';
    el.style.left = '60px';
    el.style.top = rowY + 'px';
    el.innerHTML = `<span class="section-line"></span><span class="section-num">${num}</span><span class="section-label">${rest}</span>`;
    world.appendChild(el);
    return rowY;
  }

  /* ===== API: addTitle ===== */
  function addTitle(x, y, text, options = {}) {
    const el = document.createElement('div');
    el.className = 'canvas-title';
    el.id = uid('title');
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    el.style.fontSize = (options.fontSize || 48) + 'px';
    if (options.fontWeight) el.style.fontWeight = options.fontWeight;
    if (options.color) el.style.color = options.color;
    if (options.maxWidth) el.style.maxWidth = options.maxWidth + 'px';
    el.textContent = text;
    world.appendChild(el);
    return el;
  }

  /* ===== API: addText ===== */
  function addText(x, y, text, options = {}) {
    const el = document.createElement('div');
    el.className = 'canvas-text canvas-el';
    el.id = uid('text');
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    el.style.fontSize = (options.fontSize || 14) + 'px';
    if (options.color) el.style.color = options.color;
    if (options.maxWidth) el.style.maxWidth = options.maxWidth + 'px';
    el.textContent = text;
    world.appendChild(el);
    makeDraggable(el);
    return el;
  }

  /* ===== API: addTag ===== */
  function addTag(x, y, label, options = {}) {
    const el = document.createElement('div');
    el.className = 'canvas-el';
    el.id = uid('tag');
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    const dotColor = options.color || 'var(--accent)';
    el.innerHTML = `<div class="canvas-tag"><span class="tag-dot" style="background:${dotColor}"></span>${label}</div>`;
    world.appendChild(el);
    makeDraggable(el);
    return el;
  }

  /* ===== API: addContextCard ===== */
  function addContextCard(x, y, w, h, title, content) {
    const el = document.createElement('div');
    el.className = 'canvas-el';
    el.id = uid('ctx');
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    el.style.width = w + 'px';
    if (h) el.style.height = h + 'px';
    el.innerHTML = `<div class="context-card" style="width:100%;${h ? 'height:100%' : ''}">
      <div class="card-head"><div class="head-indicator"></div><h3>${title}</h3></div>
      <div class="card-content">${content}</div>
    </div>`;
    world.appendChild(el);
    makeDraggable(el);
    return el;
  }

  /* ===== API: addDesignSystemCard ===== */
  function addDesignSystemCard(x, y, w, h, type, data) {
    const el = document.createElement('div');
    el.className = 'canvas-el';
    el.id = uid('ds');
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    el.style.width = w + 'px';
    if (h) el.style.height = h + 'px';

    let body = '';
    if (type === 'color' && Array.isArray(data.colors)) {
      body = `<div class="color-grid">${data.colors.map(c =>
        `<div class="color-chip" style="background:${c.hex}"><span class="chip-label">${c.name || c.hex}</span></div>`
      ).join('')}</div>`;
    } else if (type === 'typography' && Array.isArray(data.samples)) {
      body = `<div class="type-stack">${data.samples.map(s =>
        `<div class="type-row"><span class="type-label">${s.label}</span><span class="type-sample" style="font-size:${s.size}px;font-weight:${s.weight || 400}">${s.text || 'Aa'}</span></div>`
      ).join('')}</div>`;
    } else if (typeof data.html === 'string') {
      body = data.html;
    }

    el.innerHTML = `<div class="ds-card" style="width:100%;${h ? 'height:100%' : ''}">
      <div class="ds-head">${data.title || type}</div>
      <div class="ds-body">${body}</div>
    </div>`;
    world.appendChild(el);
    makeDraggable(el);
    return el;
  }

  /* ===== API: addColorSwatch ===== */
  function addColorSwatch(x, y, colors) {
    const el = document.createElement('div');
    el.className = 'canvas-el';
    el.id = uid('swatch');
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    el.innerHTML = `<div class="color-swatch-group">${colors.map(c =>
      `<div class="swatch-item">
        <div class="swatch-circle" style="background:${c.hex}"></div>
        <div class="swatch-name">${c.name || ''}</div>
        <div class="swatch-hex">${c.hex}</div>
      </div>`
    ).join('')}</div>`;
    world.appendChild(el);
    makeDraggable(el);
    return el;
  }

  /* ===== API: addTypeSample ===== */
  function addTypeSample(x, y, samples) {
    const el = document.createElement('div');
    el.className = 'canvas-el';
    el.id = uid('typesample');
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    el.innerHTML = `<div class="type-sample-group">${samples.map(s =>
      `<div class="type-sample-row">
        <span class="type-sample-meta">${s.label}<br>${s.size}px</span>
        <span class="type-sample-text" style="font-size:${s.size}px;font-weight:${s.weight || 400};${s.font ? 'font-family:' + s.font : ''}">${s.text || 'The quick brown fox'}</span>
      </div>`
    ).join('')}</div>`;
    world.appendChild(el);
    makeDraggable(el);
    return el;
  }

  /* ===== API: addPage ===== */
  let _pageNum = 0;
  function addPage(x, y, w, h, label, htmlContent, file, num) {
    _pageNum++;
    const labelNum = num || String(_pageNum).padStart(2, '0');
    const el = document.createElement('div');
    el.className = 'canvas-el';
    el.id = uid('page');
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    el.style.width = w + 'px';
    el.style.height = (h + 40) + 'px';
    if (file) {
      el.dataset.file = file;
      el.title = '双击放大：' + file;
    }
    el.innerHTML = `<div class="design-page" style="width:${w}px;height:${h}px;">
      <div class="page-content">${htmlContent}</div>
    </div>
    <div class="page-label"><span class="label-num">${labelNum}</span>${label}</div>`;
    world.appendChild(el);
    /* 页卡单击让位给画布拖动；双击放大并居中到该页卡（要打开原型文件，走左上角「目录」） */
    el.addEventListener('dblclick', () => {
      if (performance.now() < suppressPageDblClickUntil) return;
      focusPage(el);
    });
    return el;
  }

  /* ===== API: addPageFrame — 独立原型 iframe（画布内只读预览，双击放大） ===== */
  function addPageFrame(x, y, w, h, label, src, num, isAnnot, labelColor) {
    _pageNum++;
    const labelNum = num || String(_pageNum).padStart(2, '0');
    const el = document.createElement('div');
    el.className = 'canvas-el';
    el.id = uid('page');
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    el.style.width = w + 'px';
    el.style.height = (h + 40) + 'px';
    el.dataset.file = src.split('?')[0];
    el.dataset.src = src;
    if (isAnnot) el.dataset.annot = '1';    /* 标注卡的标记由调用方显式传入：原型卡的地址也带 canvas=1，不能再靠地址判断 */
    el.title = '双击放大：' + el.dataset.file;
    el.innerHTML = `<div class="design-page" style="width:${w}px;height:${h}px;">
      <iframe src="${src}" title="${label}" style="display:block;width:100%;height:100%;border:0;pointer-events:none;background:#fff;"></iframe>
    </div>
    <div class="page-label"><span class="label-num">${labelNum}</span>${label}</div>`;
    /* 标题色（页卡的 标题色、标注卡的 标注名称色）用属性赋值：写错的值被样式表忽略，按默认色显示 */
    if (labelColor) el.querySelector('.page-label').style.color = labelColor;
    world.appendChild(el);
    el.addEventListener('dblclick', () => {
      if (performance.now() < suppressPageDblClickUntil) return;
      focusPage(el);
    });
    return el;
  }

  /* 重排时复用已有的卡片元素：只挪位置、改大小、换编号和名称，里面的页面不重新加载 */
  function placePageFrame(el, spec) {
    el.style.left = spec.x + 'px';
    el.style.top = spec.y + 'px';
    el.style.width = spec.w + 'px';
    el.style.height = (spec.h + 40) + 'px';
    const page = el.querySelector('.design-page');
    if (page) {
      page.style.width = spec.w + 'px';
      page.style.height = spec.h + 'px';
    }
    const label = el.querySelector('.page-label');
    if (label) {
      label.innerHTML = `<span class="label-num">${spec.num}</span>${spec.label}`;
      label.style.color = spec.labelColor || '';
    }
    return el;
  }

  /* ===== API: addNote ===== */
  function addNote(x, y, tag, text) {
    const el = document.createElement('div');
    el.className = 'canvas-el';
    el.id = uid('note');
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    el.innerHTML = `<div class="canvas-note">
      <div class="note-tag">${tag}</div>
      <div class="note-body">${text}</div>
    </div>`;
    world.appendChild(el);
    makeDraggable(el);
    return el;
  }

  /* ===== API: addDiagram ===== */
  function addDiagram(x, y, w, h, htmlContent) {
    const el = document.createElement('div');
    el.className = 'canvas-el';
    el.id = uid('diagram');
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    el.style.width = w + 'px';
    el.style.height = h + 'px';
    el.innerHTML = `<div class="canvas-diagram" style="width:100%;height:100%;">
      <div class="diagram-content">${htmlContent}</div>
    </div>`;
    world.appendChild(el);
    makeDraggable(el);
    return el;
  }

  /* ===== Layout helpers (overlap prevention) ===== */
  function below(el, gap) { if (gap === undefined) gap = 20; return parseFloat(el.style.top) + el.offsetHeight + gap; }
  function rightOf(el, gap) { if (gap === undefined) gap = 20; return parseFloat(el.style.left) + el.offsetWidth + gap; }
  function maxY(els, gap) { if (gap === undefined) gap = 20; return Math.max(...els.map(e => parseFloat(e.style.top) + e.offsetHeight)) + gap; }
  function maxX(els, gap) { if (gap === undefined) gap = 20; return Math.max(...els.map(e => parseFloat(e.style.left) + e.offsetWidth)) + gap; }

  /* ===== expose API ===== */
  window.canvas = { addSection, addTitle, addText, addTag, addContextCard, addDesignSystemCard, addColorSwatch, addTypeSample, addPage, addNote, addDiagram, below, rightOf, maxY, maxX };

  /* ═══ 画布内容：全部来自根目录的「页面清单.js」（window.画布清单） ═══
     清单是给非程序员准备的填空式文件：加页、删页、改名称与一级编号、连流程，都只改清单；
     引擎自动生成编号（1-1、1-2…）、生成目录抽屉条目，并在载入时一次性读取每页的宽高、测量标注高度。 */

  /* 页卡的默认尺寸：页面没报尺寸、清单也没写「宽度」「高度」时使用 */
  const DEFAULT_PAGE_W = 1440;
  const DEFAULT_PAGE_H = 900;
  const ORIGIN_X = 100;
  const ORIGIN_Y = 40;

  /* 标注与原型之间留出编号行的高度：编号会随缩放反向放大，避免被标注卡遮住 */
  const ANNOT_GAP = 200;
  /* 标注页缺联动脚本、量不出高度时的兜底高度 */
  const ANNOT_H_FALLBACK = 240;
  const GROUP_PAD_X = 120;
  const GROUP_PAD_TOP = 210;
  const GROUP_PAD_BOTTOM = 200;
  const GROUP_LABEL_SPACE = 210;
  const GROUP_GAP = 400;
  /* 画布大标题（清单「名称」）：默认字号、行高，以及与第一个虚线框框名的间距。
     间距要给足：大标题和框名都带反向缩放（缩小画布时两段文字在屏幕上不变小），
     屏幕间距 = 间距×缩放，按 12.5% 缩放留到不重叠反推，这里取 160 */
  const MAIN_TITLE_SIZE = 24;
  const MAIN_TITLE_LINE = 1.35;
  const MAIN_TITLE_GAP = 160;
  /* 箭头文字：字号、行高、文字底边离连线的间隙。和 画布.css、导出画布.js 里 .arrow-label 的写法保持一致 */
  const ARROW_LABEL_SIZE = 22;
  const ARROW_LABEL_LINE = 30;
  const ARROW_LABEL_GAP = 8;
  /* 箭头转角的圆角半径；分叉点（竖干上有分支拐出去的地方）圆点的半径 */
  const ARROW_CORNER = 18;
  const ARROW_DOT = 5;
  /* 连线端口与走线（v1.12）：入口离中线的距离；第二个出口再让开的距离；箭头尖离目标卡边缘、出线点离本卡边缘；
     线离画布内容的最小距离；通道里竖干离列边缘的距离和彼此的间距；跨线弧的半径、断口的半长 */
  const PORT_OFF = 80;
  const PORT_OFF2 = 160;
  const TIP_GAP = 9;
  const EXIT_GAP = 6;
  const ARROW_CLEAR = 24;
  const LANE_EDGE = 40;
  const LANE_GAP = 22;
  /* 出口出来只要要拐弯，第一段至少这么长（v1.13）；空间不够时才放宽。不直接改 LANE_EDGE——它在别处还有别的含义 */
  const EXIT_RUN = 160;
  /* 进目标卡只要要拐弯，最后一段至少这么长（v1.13，和 EXIT_RUN 对称）；空间不够时才放宽 */
  const ENTRY_RUN = 160;
  const HOP_R = 8;
  const GAP_HALF = 6;
  /* 挑走法时的评分，一律折成「多走多少像素」：一处交叉、和不相连的线重合一段、多拐一个弯、端口方案每往后排一位各记多少 */
  const CROSS_COST = 1500;
  const OVERLAP_COST = 12000;
  const BEND_COST = 300;
  const PLAN_COST = 600;
  /* 连线文字：每一小段线周围「空间」的半宽（文字只待在自己的空间里，和别的线的空间重叠处是禁区）；
     竖排一列的宽度；文字离箭头尖、离线段另一头的距离 */
  const LABEL_HALF = 80;
  const LABEL_COL = 34;
  const LABEL_ANCHOR = 16;

  /* ===== 标注高度自动测量 =====
     标注卡的高度不用登记：画布先在屏幕外把每个标注页加载一遍，标注页里的联动脚本
     postMessage 把内容高度发回来，全部到齐（或超时兜底）后再排版画布。
     之后改标注内容只需刷新画布；排版后才收到的消息：和排版时用的高度一样就不动，不一样就重排。 */
  const annotHeights = new Map();      /* 标注文件名 → 内容高度（px） */
  const annotHUsed = new Map();        /* 最近一次排版每个标注用的高度 */
  let annotRelayoutTimer = 0;
  window.addEventListener('message', (e) => {
    const d = e.data;
    if (!d || d.type !== 'annot-h' || typeof d.file !== 'string' || typeof d.h !== 'number') return;
    /* 标注页在自己的卡片里刚加载完时，偶尔还没来得及排版、量出来是 0（画布越大越容易出现）。
       标注总有内容，0 不是真实高度：收下会把标注卡压成一条、下面的卡错位，这样的消息直接丢掉 */
    if (!(d.h > 0)) return;
    const h = Math.max(56, Math.round(d.h));
    annotHeights.set(d.file, h);
    if (relayoutBusy) return;
    if (annotHUsed.get(d.file) === h) return;        /* 和排版时用的一样：不用动 */
    if (!annotHUsed.has(d.file)) return;             /* 画布上没挂这份标注 */
    /* 排过版了、报来的高度却和排版时的不一样（比如预量超时、当时按兜底高度排的）：整体重排。
       标注变高时，它下面的卡、锚点、后面的虚线框都跟着让开，虚线框之间不会叠到一起
       （以前只把标注卡本身改高，框跟着变高，会压到下一个虚线框上）。
       几张标注卡先后报来，合并成一次 */
    clearTimeout(annotRelayoutTimer);
    annotRelayoutTimer = setTimeout(relayout, 150);
  });

  /* 文件路径 → 文件名（去掉 ? 后面的参数：清单里可以写 原型/xxx.html?scene=group 这样的地址） */
  function annotFileBase(path) { return path.slice(path.lastIndexOf('/') + 1).split('?')[0]; }

  /* 原型页在画布卡里带 canvas=1 打开（画布静态展示）：页面据此不读不写演示记录，始终呈现初始状态。
     目录抽屉和浏览器直接打开不带这个参数，仍是交互模式；标注页本来就带 canvas=1。 */
  function staticSrc(file) {
    return file + (file.indexOf('?') === -1 ? '?canvas=1' : '&canvas=1');
  }

  /* ===== 页面尺寸：载入时一次性收齐，自动测量 =====
     每页可以有自己的尺寸（桌面 1440×900、大屏 1920×1080、手机 390×844、长页面……）：
     页面底部的「画布联动脚本」用 postMessage 把 { type: 'page-size', file, w, h } 报给画布，
     报了就以页面为准——清单里的「宽度」「高度」只是兜底，不覆盖自动测量，
     所以页面改了尺寸、清单忘了改也不会显示错。取值顺序：
       页面自报的尺寸 → 清单「宽度」「高度」（仅当页面没报）→ 默认 1440×900。
     双击打开（file://）时浏览器不允许画布直接读取卡片里页面的内容，所以要由页面自己报告。
     标注卡的宽度和它所挂的页卡一致，高度在页卡宽度下测量。 */
  const reportedSizes = new Map();       /* 原型文件名 → 页面报告的 { w, h } */

  /* 消息里的尺寸要是一对合理的数字，才采信 */
  function cleanSize(w, h) {
    const ok = (n) => typeof n === 'number' && isFinite(n) && n >= 40 && n <= 20000;
    return ok(w) && ok(h) ? { w: Math.round(w), h: Math.round(h) } : null;
  }
  /* 清单里手写的尺寸：数字（带不带 px 都认），不像合理尺寸就当没写 */
  function parseSize(value) {
    const n = Number(String(value === undefined || value === null ? '' : value).replace(/[^\d.]/g, ''));
    return isFinite(n) && n >= 40 ? Math.min(20000, Math.round(n)) : null;
  }
  /* 一页页卡的宽高（清单「页面」里的一项；页面尺寸收齐之后才调用）：
     页面自报的尺寸优先；页面没有联动脚本、没报尺寸时，用清单「宽度」「高度」兜底；都没有按默认值 */
  function pageSizeOf(page) {
    const reported = reportedSizes.get(annotFileBase(page.文件));
    return {
      w: (reported && reported.w) || parseSize(page.宽度) || DEFAULT_PAGE_W,
      h: (reported && reported.h) || parseSize(page.高度) || DEFAULT_PAGE_H,
    };
  }

  /* 页面报来的尺寸随时都收：测量阶段靠它收齐，排版之后才报来的也不丢。
     排版之后报来的尺寸和排版时用的不一样（网络慢，第一次没加载完，当时按兜底尺寸排的），就重排一次补上 */
  const laidOut = new Map();               /* 原型文件名 → 排版时用的 { w, h } */
  const sizeWatchers = new Map();          /* 测量阶段登记的回调：某个文件报了尺寸时通知它 */
  let relayoutTimer = 0;
  window.addEventListener('message', (e) => {
    const d = e.data;
    if (!d || d.type !== 'page-size' || typeof d.file !== 'string') return;
    const size = cleanSize(d.w, d.h);
    if (!size) return;
    const wake = sizeWatchers.get(d.file);
    if (wake) wake();
    const known = reportedSizes.get(d.file);
    if (known && known.w === size.w && known.h === size.h) return;        /* 和已经知道的一样，不用处理 */
    reportedSizes.set(d.file, size);
    const used = laidOut.get(d.file);
    if (!used) return;                                                     /* 还没排版，或者不是这个项目里的页面 */
    const now = pageSizeOf({ 文件: d.file });
    if (now.w === used.w && now.h === used.h) return;                      /* 清单里手写了尺寸：以清单为准，不用重排 */
    clearTimeout(relayoutTimer);
    relayoutTimer = setTimeout(relayout, 300);                             /* 几页先后报来时，合并成一次重排 */
  });

  /* 屏幕外预加载每个原型页，等它们报尺寸。为了不让个别页面卡住画布，分两段等：
       第一段 3 秒内没加载完的页面，重新加载一次（网络抖动、连接中断，重来一次往往就好了）；
       加载完却没报尺寸的页面，如果别的页面报了（说明这个项目的页面带联动脚本），也重载一次——可能是加载失败，打开了错误页；
       第二段再等 3 秒，还没结果的就不等了：先按「清单里手写的尺寸 → 默认尺寸」排版。
     排版之后页面才把尺寸报来的，由重排补上（见 relayout）。没有联动脚本的页面不会报告，按清单或默认尺寸算 */
  const MEASURE_WAIT = 3000;
  function measurePages(manifest) {
    const files = new Map();             /* 原型文件名 → 清单里写的路径 */
    manifest.流程框.forEach((frame) => (frame.页面 || []).forEach((page) => {
      if (page.文件 && !files.has(annotFileBase(page.文件))) files.set(annotFileBase(page.文件), page.文件);
    }));
    if (!files.size) return Promise.resolve();
    return new Promise((resolve) => {
      const host = document.createElement('div');
      host.setAttribute('aria-hidden', 'true');
      host.style.cssText = 'position:fixed;left:-20000px;top:0;width:200px;height:200px;visibility:hidden;';
      document.body.appendChild(host);
      const slots = new Map();           /* 原型文件名 → { iframe, status, tries, timer, done }；status 是 loading / reported / silent */
      const sleep = (ms) => new Promise((wake) => setTimeout(wake, ms));
      const within = (promise, ms) => Promise.race([promise, sleep(ms)]);   /* 等它完成，但最多等 ms 毫秒 */
      /* （重新）加载一个页面：报了尺寸（reported）或加载完（silent）时结束；中途被重载替代的就作废 */
      const load = (file) => new Promise((done) => {
        const slot = slots.get(file);
        if (slot.iframe) slot.iframe.remove();
        clearTimeout(slot.timer);
        const iframe = document.createElement('iframe');
        iframe.style.cssText = 'width:' + DEFAULT_PAGE_W + 'px;height:' + DEFAULT_PAGE_H + 'px;border:0;display:block;';
        slot.iframe = iframe;
        slot.status = 'loading';
        slot.tries += 1;
        slot.done = (status) => {
          slot.status = status;
          done(status);
        };
        iframe.addEventListener('load', () => {
          if (slot.iframe !== iframe || slot.status === 'reported') return;
          /* 加载完却没报尺寸：稍等一小会儿再下结论，接住随 load 一起发出的尺寸消息 */
          slot.timer = setTimeout(() => {
            if (slot.iframe === iframe && slot.done) slot.done('silent');
          }, 80);
        });
        sizeWatchers.set(file, () => {
          if (slot.iframe === iframe && slot.done) slot.done('reported');
        });
        iframe.src = staticSrc(files.get(file));
        host.appendChild(iframe);
      });
      (async () => {
        const all = Array.from(files.keys());
        try {
          all.forEach((file) => slots.set(file, { iframe: null, status: 'loading', tries: 0, timer: 0, done: null }));
          await within(Promise.all(all.map(load)), MEASURE_WAIT);
          const reported = Array.from(slots.values()).some((slot) => slot.status === 'reported');
          const retry = all.filter((file) => {
            const slot = slots.get(file);
            if (slot.status === 'loading') return true;                       /* 还没加载完 */
            return slot.status === 'silent' && reported && slot.tries === 1;   /* 加载完却没报尺寸：可能加载失败了 */
          });
          if (retry.length) {
            /* 很快就重试成功的话，提示来不及出现，不闪一下 */
            clearTimeout(hintTimer);
            hintTimer = setTimeout(() => showCanvasHint(UI_STRINGS.loading.retrying.split('{n}').join(retry.length)), 600);
            await within(Promise.all(retry.map(load)), MEASURE_WAIT);
          }
        } finally {
          all.forEach((file) => {
            const slot = slots.get(file);
            clearTimeout(slot.timer);
            sizeWatchers.delete(file);
          });
          host.remove();
          resolve();
        }
      })();
    });
  }

  /* 屏幕外预加载标注页：宽度与它所挂的页卡一致（换行位置才一致），标注页的联动脚本把高度发回来。
     第一次把所有标注量一遍；之后重排时，只重量「所挂页卡的宽度变了」和「还没量到」的标注。3 秒超时兜底 */
  const annotPaths = new Map();        /* 标注文件名 → { path: 清单里写的路径, w: 上次测量时用的宽度 } */
  function measureAnnots(manifest) {
    const fresh = new Map();           /* 这次每个标注该用的宽度 */
    manifest.流程框.forEach((frame) => (frame.页面 || []).forEach((page) => {
      if (page.标注 && !fresh.has(annotFileBase(page.标注))) {
        fresh.set(annotFileBase(page.标注), { path: page.标注, w: pageSizeOf(page).w });
      }
    }));
    const todo = Array.from(fresh.keys()).filter((name) => {
      const last = annotPaths.get(name);
      return !last || last.w !== fresh.get(name).w || !annotHeights.has(name);
    });
    annotPaths.clear();
    fresh.forEach((item, name) => annotPaths.set(name, item));
    if (!todo.length) return Promise.resolve(annotHeights);
    return new Promise((resolve) => {
      const host = document.createElement('div');
      host.setAttribute('aria-hidden', 'true');
      const widest = Math.max(...todo.map((name) => fresh.get(name).w));
      host.style.cssText = 'position:fixed;left:-20000px;top:0;width:' + widest + 'px;visibility:hidden;';
      document.body.appendChild(host);
      let remaining = todo.length;
      let settleTimer = 0;
      const seen = new Set();
      const finish = () => {
        clearTimeout(guardTimer);
        clearTimeout(settleTimer);
        window.removeEventListener('message', onMsg);
        host.remove();
        resolve(annotHeights);
      };
      const guardTimer = setTimeout(finish, 3000);
      const onMsg = (e) => {
        const d = e.data;
        /* 高度不是正数的消息不算数（见上面收消息处的说明），等标注页量好了再发来的那条 */
        if (!d || d.type !== 'annot-h' || !fresh.has(d.file) || seen.has(d.file) || !(d.h > 0)) return;
        seen.add(d.file);
        remaining -= 1;
        if (remaining <= 0) {
          /* 高度稳定 200ms 再收工，接住标注页紧接着发的修正值 */
          clearTimeout(settleTimer);
          settleTimer = setTimeout(finish, 200);
        }
      };
      window.addEventListener('message', onMsg);
      todo.forEach((name) => {
        const item = fresh.get(name);
        const iframe = document.createElement('iframe');
        iframe.src = item.path + '?canvas=1';
        iframe.style.cssText = 'width:' + item.w + 'px;height:120px;border:0;display:block;';
        host.appendChild(iframe);
      });
    });
  }

  /* 排版之后才有页面报来尺寸（网络慢，第一次没加载完，当时按兜底尺寸排的）：按新尺寸重排。
     先在新的页卡宽度下重量受影响的标注，再重排；卡片元素原样复用，页面不重新加载 */
  let relayoutBusy = false;           /* 重排期间量到的标注高度是新宽度下的，先不往旧宽度的卡上套 */
  function relayout() {
    relayoutBusy = true;
    measureAnnots(manifest).then(() => buildCanvas(manifest)).then(() => { relayoutBusy = false; });
  }

  /* ===== 分组虚线框：框住一组原型，标题在左上角（标题可换色 标题色；可跟一段红字附注 标题附注/标题附注色） ===== */
  function addGroupFrame(title, cards, titleColor, titleNote, titleNoteColor) {
    const els = cards && cards.length ? cards : Array.from(world.querySelectorAll('.canvas-el:not(.group-frame)'));
    const minX = Math.min(...els.map((el) => parseFloat(el.style.left)));
    const minY = Math.min(...els.map((el) => parseFloat(el.style.top)));
    const maxX = Math.max(...els.map((el) => parseFloat(el.style.left) + el.offsetWidth));
    const maxY = Math.max(...els.map((el) => parseFloat(el.style.top) + el.offsetHeight));
    const el = document.createElement('div');
    el.className = 'canvas-el group-frame';
    el.id = uid('group');
    el.style.left = (minX - GROUP_PAD_X) + 'px';
    el.style.top = (minY - GROUP_PAD_TOP - GROUP_LABEL_SPACE) + 'px';
    el.style.width = (maxX - minX + GROUP_PAD_X * 2) + 'px';
    el.style.height = (maxY - minY + GROUP_PAD_TOP + GROUP_PAD_BOTTOM + GROUP_LABEL_SPACE) + 'px';
    el.style.setProperty('--group-label-space', GROUP_LABEL_SPACE + 'px');
    el._cards = els;                       /* 卡片列表记在框上，标注高度变化时框跟着重算 */
    const noteHtml = titleNote
      ? `<span class="group-frame-note"${titleNoteColor ? ` style="color:${titleNoteColor}"` : ''}>${titleNote}</span>`
      : '';
    el.innerHTML = `<div class="group-frame-border" style="top:${GROUP_LABEL_SPACE}px"></div>
      <div class="group-frame-title"${titleColor ? ` style="color:${titleColor}"` : ''}>${title}${noteHtml}</div>`;
    world.insertBefore(el, world.firstChild);
    return el;
  }

  /* ===== 画布排版：按「页面清单.js」把全部流程框排出来 =====
     各虚线框纵向依次排列、左缘对齐成一列；框内编号 = 行-列（清单写了「编号」就用手写的）。
     每行从左到右排成一条流程，每两页之间一支「箭头 + 文字」；
     每页的宽高各不相同（见 pageSizeOf）：同一列按这一列里最宽的页卡定宽，列里的卡水平居中；
     分叉流程（分支）把两个结果上下叠放在同一列，同行其余卡片相对这叠卡纵向居中；
     标注卡跟在原型下方、与原型卡同宽，高度用自动测量的值。 */
  function buildCanvas(manifest) {
    const FLOW_GAP = 360;          /* 同一行相邻两列之间至少留的间距，箭头画在其中 */
    const FLOW_ROW_GAP = 240;      /* 同一组里换行时，上一行（连同标注）与下一行的间距 */
    const FLOW_STACK_GAP = 240;    /* 同一列上下叠放的两张卡（分叉的两个结果）之间的间距 */
    /* 重排（排版之后才有页面报来尺寸）：复用已有的卡片元素，只挪位置、改大小，里面的页面不重新加载；
       箭头和虚线框是按卡片位置画的，重画一遍 */
    const reuse = laidOut.size ? Array.from(world.querySelectorAll('.canvas-el[id^="page-"]')) : [];
    if (reuse.length) world.querySelectorAll('.canvas-arrow[id^="flowArrow-"], .group-frame').forEach((el) => el.remove());
    let cursor = 0;                 /* 已经用到第几张已有卡片 */
    laidOut.clear();
    annotHUsed.clear();
    window.画布连线.length = 0;     /* 全部连线的数据（自动检查用）按这一次排版重新收集 */
    window.画布连线.marks = [];
    /* 清单（中文字段）→ 引擎字段；页卡尺寸、标注高度都来自载入时的测量 */
    const canvasFrames = manifest.流程框.map((frame) => ({
      title: frame.名称 || '未命名流程',
      titleColor: frame.标题色 || '',
      titleNote: frame.标题附注 || '',
      titleNoteColor: frame.标题附注色 || '',
      steps: (frame.页面 || []).map((page) => {
        const size = pageSizeOf(page);
        if (page.文件) laidOut.set(annotFileBase(page.文件), size);       /* 记下这次排版用的尺寸：之后页面报来不同的尺寸就重排 */
        return {
          file: page.文件,
          label: page.名称 || annotFileBase(page.文件).replace(/\.html$/, ''),
          labelColor: page.标题色 || '',
          num: typeof page.编号 === 'string' && page.编号 ? page.编号 : undefined,
          size,
          arrow: page.箭头 || null,
          arrowColor: page.箭头文字色 || '',          /* 这一支箭头上文字的颜色；分支的文字颜色写在各支的 文字色 里 */
          row: page.行, col: page.列, stack: page.叠放, anchor: page.锚,
          branch: page.分支 ? [].concat(page.分支).filter((b) => b && typeof b === 'object').map((b) => ({ to: b.到, text: b.文字, color: b.文字色 || '' })) : [],   /* 单个对象或数组都认 */
          annot: page.标注 ? {
            file: page.标注,
            label: page.标注名称 || ((page.名称 || annotFileBase(page.标注).replace(/\.html$/, '')).split(' · ')[0] + ' · 交互标注'),
            labelColor: page.标注名称色 || '',      /* 标注卡下方文字的颜色；不跟页卡的 标题色，要一样就两处都写 */
          } : null,
        };
      }),
    }));
    /* 每张卡的行列和叠放次序：默认排在第 1 行、依次占下一列；
       换行：在换行后的第一张卡上写 行: 1（第 2 行）。上一张卡用「箭头」连到这张卡（跨行连线）时，
       这张卡跟着上一张卡所在的列往下排，两张卡在同一条竖线上，行内空出来的列就空着；
       没有连线时回到最左边。后面的卡跟着这一行继续向右。也可以用 列: 手动指定列位。
       写了 stack 的叠放在上一张卡的同一列（从上到下次序，从 0 起） */
    const flowGrid = (frame) => {
      let nextCol = 0;
      let lastRow = null;
      const cells = [];
      frame.steps.forEach((step, i) => {
        const stacked = step.stack !== undefined;
        const row = step.row !== undefined ? step.row : (lastRow === null ? 0 : lastRow);
        if (lastRow !== null && row !== lastRow) {
          /* 跨行连线：跟着上一张卡的列；没有连线（上一张卡没写 箭头）回到最左边 */
          nextCol = (frame.steps[i - 1] && frame.steps[i - 1].arrow) ? cells[cells.length - 1].col : 0;
        }
        lastRow = row;
        const col = step.col !== undefined ? step.col : stacked && cells.length ? cells[cells.length - 1].col : nextCol++;
        cells.push({ row, col, stack: step.stack || 0 });
      });
      return cells;
    };
    /* 各组左缘对齐成一列：以列数最多的一组为准，让它的右缘与第一组（主框）保持组间距，
       列数少的组右侧留空；组与组上下留组间距 */
    const flowFirstX = ORIGIN_X;
    let flowTop = ORIGIN_Y;
    const laidUnits = [];           /* 已经排好的各个框里，每张卡连同标注的整体：后面几个框的连线不穿过 */
    const laidNames = [];           /* 已经排好的各个框里，卡片名称放大后（最多 8 倍）占的地方：连线也要避开 */
    /* 画布大标题：清单写了「名称」才显示。画在第一个虚线框的框名上方，左缘与各框名对齐；
       重排（页面尺寸、标注高度变化后）会先清掉旧的再重建。文字里的 \n 换行。
       先于各个框画出来：连线把它当作不能穿过的画布内容 */
    world.querySelectorAll('.canvas-maintitle').forEach((el) => el.remove());
    if (manifest.名称 && String(manifest.名称).trim()) {
      const n = Number(String(manifest.名称字号 === undefined ? '' : manifest.名称字号).replace(/[^\d.]/g, ''));
      const size = isFinite(n) && n >= 8 ? Math.min(200, n) : MAIN_TITLE_SIZE;
      const lines = String(manifest.名称).trim().split('\n');
      const boxH = lines.length * size * MAIN_TITLE_LINE;
      /* 第一个虚线框的框名贴在框线上方 28px 处（行高 1.3，高约 21px），大标题再抬高一截 */
      const titleBottom = ORIGIN_Y - GROUP_LABEL_SPACE - 28 - 21 - MAIN_TITLE_GAP;
      const el = document.createElement('div');
      el.className = 'canvas-el canvas-maintitle';
      el.id = uid('mainTitle');
      el.style.left = (flowFirstX - GROUP_PAD_X) + 'px';
      el.style.top = (titleBottom - boxH) + 'px';
      el.style.fontSize = size + 'px';
      el.textContent = lines.join('\n');
      world.appendChild(el);
    }
    canvasFrames.forEach((frame) => {
      const pages = frame.steps;
      if (!pages.every((p) => p && p.file)) return;
      const grid = flowGrid(frame);
      const cards = [];
      const annotated = new Set();
      const placed = new Array(grid.length);
      /* 每页的宽高；同一列的宽度取这一列里最宽的页卡（标注卡与页卡同宽），各行的同名列上下对齐。
         空列（手动跳过了列位）仍占一个默认页卡的宽度 */
      const colWidth = (col) => {
        let w = 0;
        grid.forEach((cell, i) => { if (cell.col === col) w = Math.max(w, pages[i].size.w); });
        return w || DEFAULT_PAGE_W;
      };
      const colX = (col) => {
        let x = flowFirstX;
        for (let c = 0; c < col; c += 1) x += colWidth(c) + FLOW_GAP;
        return x;
      };
      /* 按行摆放：同一行里各列从左到右，同一列叠放的多张卡从上到下。
         行高按「只算卡片」的最高一列来定，各列的卡片相对它纵向居中；标注挂在卡片下方，不参与居中 */
      const stackHeight = (list) => list.reduce((s, i) => s + pages[i].size.h, 0) + (list.length - 1) * FLOW_STACK_GAP;
      const rowIndices = Array.from(new Set(grid.map((cell) => cell.row))).sort((a, b) => a - b);
      /* 行内编号从左到右、按实际存在的卡依次编（叠放的一列算一个位置）；列位留空不占号 */
      const seqByRow = new Map();
      rowIndices.forEach((rowIndex) => {
        const cols = Array.from(new Set(grid.filter((cell) => cell.row === rowIndex).map((cell) => cell.col))).sort((a, b) => a - b);
        const seq = new Map(cols.map((col, k) => [col, k + 1]));
        seqByRow.set(rowIndex, seq);
      });
      const rowInfo = new Map();           /* 每一行的上下边界：跨多列的连线走两行之间的空隙时要用 */
      let rowTop = flowTop;
      rowIndices.forEach((rowIndex) => {
        const rowStart = rowTop;
        const columns = new Map();
        grid.forEach((cell, i) => {
          if (cell.row !== rowIndex) return;
          if (!columns.has(cell.col)) columns.set(cell.col, []);
          columns.get(cell.col).push(i);
        });
        const rowHeight = Math.max(...Array.from(columns.values()).map(stackHeight));
        let rowBottom = rowTop;
        columns.forEach((list, col) => {
          list.sort((a, b) => grid[a].stack - grid[b].stack);
          const stacked = list.length > 1;
          let y = rowTop + (rowHeight - stackHeight(list)) / 2;
          list.forEach((i, order) => {
            const page = pages[i];
            const w = page.size.w;
            const h = page.size.h;
            const x = colX(col) + (colWidth(col) - w) / 2;      /* 在这一列里水平居中 */
            /* 清单写了「编号」就用清单里的；标注卡自动加 -b */
            const num = page.num || (`${rowIndex + 1}-${seqByRow.get(rowIndex).get(col)}` + (stacked ? `.${order + 1}` : ''));
            const specIdx = cards.length;                        /* 本页卡在 cards 里的位置：锚点挪卡时连下方标注一起挪 */
            cards.push({ x, y, w, h, label: page.label, labelColor: page.labelColor, src: staticSrc(page.file), num, annot: false });
            let bottom = y + h + 40;                             /* 页卡元素含卡片下方 40px 的编号留白 */
            let next = y + h + FLOW_STACK_GAP;                   /* 叠放的下一张卡默认从这里开始 */
            if (page.annot && !annotated.has(page.file)) {
              annotated.add(page.file);
              const annotName = annotFileBase(page.annot.file);
              const annotH = annotHeights.get(annotName) || ANNOT_H_FALLBACK;
              annotHUsed.set(annotName, annotH);                     /* 记下这次排版用的高度：之后报来不同的就重排 */
              cards.push({ x, y: y + h + ANNOT_GAP, w, h: annotH, label: page.annot.label, labelColor: page.annot.labelColor, src: page.annot.file + '?canvas=1', num: `${num}-b`, annot: true });
              bottom = y + h + ANNOT_GAP + annotH + 40;
              next = bottom + FLOW_STACK_GAP;                   /* 有标注时，下一张叠放的卡让到标注下方 */
            }
            placed[i] = { x, y, bottom, w, h, row: rowIndex, col, colX: colX(col), colW: colWidth(col), num, label: page.label, specIdx };
            rowBottom = Math.max(rowBottom, bottom);
            y = next;
          });
        });
        rowTop = rowBottom + FLOW_ROW_GAP;
        rowInfo.set(rowIndex, { top: rowStart, bottom: rowBottom });
      });
      /* 锚点：清单写了「锚」的卡，把它和它下面叠放的卡（同列、同一行，含下方标注）整体平移，
         让这张卡自己的中心对齐目标卡的竖直中心；本列更上面的卡、别的行的卡不动。
         分组（v1.8）：同一列里前后紧挨着的几张卡锚向同一个目标（同一个原型的后续分支都写了锚）时，
         它们是一组：整组的中点对齐目标的竖直中心，目标在这一组里垂直居中。不是每张卡各自对齐目标——
         各自对齐会互相挤：第二张被第一张挡住就去推目标那一列，一张推一次，目标被越推越远、整框被拉得老长。
         组挪不上去（上面有卡）时，目标那一列一起往下让，组仍围着目标，相当于一个整体在避让。
         托举（v1.9）：写了锚的卡（组）要往下挪、而它下面同一列里还顶着一个整体（两张起的一组锚定卡，或者带着后续的单张）时，
         它其实是被下面那个整体托着的、落不下去：不把它连同下面整组拉下去，改成目标卡那一段上移过来对齐。
         例：1-3.1 锚向 1-2.1，1-3.1 下面是 1-2.2 那一组后续 → 1-2.1 提升到和 1-3.1 同一行。
         整体避让（v1.10）：一张卡和它挂了锚的后续是一个矩形整体，避让全按整体的矩形算，不按单张卡算——
         同一列里上下挨着的两个整体互不重叠，上一个的底边到下一个的顶边留固定间距（带着两张起的组时再多留一段，和虚线框之间一样宽）。
         例：1-3.1 在 1-3.2 那一组的上方时，1-3.2 的后续（1-4.1）往上冒出来的那一截也在 1-3.1 下方，两个矩形不交错。
         组内先排紧（v1.11）：排一个组之前，先把它自己组里上下挨着的两张排紧（下面那张落在上面那张的后续下方一个间距处）。
         层深的组先排，所以一条线往下分支多少层都是一两轮排完（以前每深一层要多排一轮，超过十层 12 轮就排不完）。
         被挡住的组不再偏下（v1.11）：一个组被上面的卡挡着、上不去时，把目标卡自己挪到这个组的中间——哪怕目标是自己那一组的第一张
         （以前这种目标不挪，排在后面的那一支会掉下去，层数越深掉得越多）。
         逐行跟随：这张卡（组是最后一张）对上之后，它下面没写锚的叠放卡依次对齐目标卡下面的叠放卡——两列一行一行地对上。
         哪一列后来加了标注、页面高矮不一，下面的行也跟着对齐，不用每张卡各写一个锚。
         对齐不会把卡叠到上一张卡（或它的标注）上：上面让不出位置时这一行往下让，
         目标那一列没写锚的卡也跟着往下挪，两列仍在同一行；目标自己写了锚就只让本卡、不强行对齐。
         目标卡写法照搬「分支 到」的路数：写数字按页面序数（从 0 起算），写 '1-2.3' 按画布编号，
         写文字按卡片名称（重名取第一张）。目标卡自己也被锚点挪过时，反复迭代直到位置稳定 */
      const anchors = [];
      const hasAnchor = new Set();       /* 自己写了锚的卡 */
      frame.steps.forEach((step, i) => {
        if (step.anchor === undefined || !placed[i]) return;
        let to = -1;
        if (typeof step.anchor === 'number') to = step.anchor;
        else {
          const key = String(step.anchor).trim();
          to = placed.findIndex((p) => p && p.num === key);
          if (to < 0) to = placed.findIndex((p) => p && p.label === key);
        }
        if (to < 0 || to === i || !placed[to]) return;
        anchors.push({ i, to });
        hasAnchor.add(i);
      });
      if (anchors.length) {
        const colLists = new Map();
        grid.forEach((cell, idx) => {
          if (!colLists.has(cell.col)) colLists.set(cell.col, []);
          colLists.get(cell.col).push(idx);
        });
        /* 一列里从上到下的次序：先按画布行、再按叠放次序（跨了画布行的上下两张，也算「上一张」「下一张」） */
        colLists.forEach((list) => list.sort((a, b) => grid[a].row - grid[b].row || grid[a].stack - grid[b].stack || a - b));
        /* 一列里从某张卡起、和它同一画布行的卡（下方标注跟着挪）：挪动时的整体 */
        const tailOf = (idx) => {
          const list = colLists.get(placed[idx].col) || [];
          return list.slice(list.indexOf(idx)).filter((k) => grid[k].row === grid[idx].row);
        };
        const shift = (list, delta) => list.forEach((idx) => {
          const p = placed[idx];
          p.y += delta; p.bottom += delta;
          cards[p.specIdx].y += delta;
          const nxt = cards[p.specIdx + 1];
          if (nxt && nxt.annot) nxt.y += delta;
        });
        /* 分组：每个目标下，一列里前后紧挨着锚向它的几张卡是一组（中间隔着别的卡、或者跨了画布行，就另起一组）。
           记下每组的第一张、最后一张和组里的每一张；组里后面的卡跟着第一张走，不单独对齐。
           同一列里锚向同一个目标的第二组不排：它和第一组要的是同一个位置，排了会互相推 */
        const targetOf = new Map(anchors.map((a) => [a.i, a.to]));
        const blockLast = new Map();       /* 组的第一张卡 → 组的最后一张卡（只有一张的组：自己 → 自己） */
        const blockMembers = new Map();    /* 组的第一张卡 → 组里的每一张（从上到下） */
        const blockOf = new Map();         /* 组里的每一张卡 → 组的第一张卡 */
        const grouped = new Set();         /* 已经有组的「列｜目标」 */
        colLists.forEach((list, col) => {
          for (let k = 0; k < list.length;) {
            const to = targetOf.get(list[k]);
            if (to === undefined) { k += 1; continue; }
            let end = k;
            while (end + 1 < list.length && targetOf.get(list[end + 1]) === to && grid[list[end + 1]].row === grid[list[k]].row) end += 1;
            if (!grouped.has(col + '|' + to)) {
              grouped.add(col + '|' + to);
              blockLast.set(list[k], list[end]);
              blockMembers.set(list[k], list.slice(k, end + 1));
              for (let m = k; m <= end; m += 1) blockOf.set(list[m], list[k]);
            }
            k = end + 1;
          }
        });
        /* 整体（v1.10）：一张卡和它挂了锚的后续是一个矩形整体——以它为目标的那一组，再加组里每张卡各自的后续，一层层往下。
           避让全按整体的矩形算：同一列里上下挨着的两个整体互不重叠，上一个的底边到下一个的顶边留固定间距。
           例：1-2.1 + 1-3.1 是一个整体，1-2.2 连同 1-3.2 和它的后续分支是另一个整体，后者整个排在前者下方——
           1-3.2 的后续（1-4.1）往上冒出来的那一截也不会和 1-3.1 交错 */
        const childrenOf = new Map();      /* 目标卡 → 它那一组的每一张（没有后续的卡不在这张表里） */
        blockMembers.forEach((members, first) => childrenOf.set(targetOf.get(first), members));
        const unitCards = new Map();       /* 每张卡 → 它那个整体的每一张。只跟锚的写法有关，算一次就够 */
        const collect = (start) => {
          const out = [];
          const seen = new Set();
          const add = (idx) => {
            if (seen.has(idx)) return;          /* 锚互相指成环时也不会绕不出来 */
            seen.add(idx);
            out.push(idx);
            (childrenOf.get(idx) || []).forEach(add);
          };
          start.forEach(add);
          return out;
        };
        const unitOf = (idx) => {               /* 这张卡那个整体：是组里的一员就算整组，不然就是它自己这一支 */
          if (!unitCards.has(idx)) unitCards.set(idx, collect(blockOf.has(idx) ? blockMembers.get(blockOf.get(idx)) : [idx]));
          return unitCards.get(idx);
        };
        const branchOf = (idx) => {             /* 只算它自己这一支（不带同组的其它卡）：同一组里上下两张互相比的时候用 */
          const key = 'branch-' + idx;
          if (!unitCards.has(key)) unitCards.set(key, collect([idx]));
          return unitCards.get(key);
        };
        /* 这几张卡里有没有两张起的组（以组的第一张卡为准）：有的话，它和别的整体之间要多留一段组间距（和虚线框之间一样宽）。
           skip：同一个组里的上下两张互相比时，把所在的这个组本身跳过——组里上下两张之间还是普通的叠放间距 */
        const hasGroup = (list, skip) => list.some((idx) => idx !== skip && blockLast.has(idx) && blockMembers.get(idx).length >= 2);
        const cardBottom = (idx) => {           /* 卡的底边：有标注算到标注底边；没有标注去掉 40px 的编号留白 */
          const p = placed[idx];
          const annot = cards[p.specIdx + 1];
          return annot && annot.annot ? p.bottom : p.bottom - 40;
        };
        /* 同一列里上下紧挨的两张 a、b，各算哪个整体：
           b 是一组的第一张 → 算整组；a、b 在同一组里 → 各算自己这一支（各自的后续互不重叠）；其余 a 也算它那个整体。
           间距 = 叠放间距，两个整体里有一个带着两张起的组时再加一段组间距 */
        const pairUnits = (a, b) => {
          const shared = blockOf.has(a) && blockOf.get(a) === blockOf.get(b) ? blockOf.get(a) : undefined;
          const below = blockLast.has(b) ? unitOf(b) : branchOf(b);
          const belowSet = new Set(below);
          const above = (shared !== undefined ? branchOf(a) : unitOf(a)).filter((idx) => !belowSet.has(idx));
          return { above, below, gap: FLOW_STACK_GAP + (hasGroup(above, shared) || hasGroup(below, shared) ? GROUP_GAP : 0) };
        };
        const restTop = (u) => (u.above.length ? Math.max.apply(null, u.above.map(cardBottom)) + u.gap : -Infinity);   /* 下面那个整体的顶边，最低要到这里 */
        const unitTop = (u) => Math.min.apply(null, u.below.map((idx) => placed[idx].y));
        /* b 这张卡最高能放到哪：下面那个整体的顶边要是比 b 自己还高（b 的后续往上冒），连那一截一起让开 */
        const restY = (a, b) => {
          const u = pairUnits(a, b);
          return restTop(u) + (placed[b].y - unitTop(u));
        };
        /* 这张卡挪动时要一起带走的后续：组的第一张卡带走整组（连各自的后续）；组里别的卡、不属于组的卡只带走自己这一支 */
        const movesWith = (idx) => (blockLast.has(idx) ? unitOf(idx) : branchOf(idx));
        /* 挪一个整体：这几张卡挪多少，它们各自挂了锚的后续也挪多少——后续是围着各自的目标摆的，跟着走才不会错位。
           keep：这次不该跟着动的卡（比如正对着它对齐的那一张） */
        const shiftBranch = (list, delta, keep) => {
          shift(list, delta);
          const own = new Set(list);
          const extra = new Set();
          list.forEach((idx) => movesWith(idx).forEach((k) => { if (!own.has(k) && !(keep && keep.has(k))) extra.add(k); }));
          shift(Array.from(extra), delta);
        };
        const unitCenter = (idx) => {
          const u = unitOf(idx);
          return (Math.min.apply(null, u.map((k) => placed[k].y)) + Math.max.apply(null, u.map(cardBottom))) / 2;
        };
        /* 把 b（连同它下面的卡和各自的后续）往下挪 s。b 是一组里的一员时，这一组的中间跟着往下移了多少，
           它的目标卡（连同目标下面的卡）也往下移多少——目标始终对着这一组的中间 */
        const pushDown = (b, s) => {
          const first = blockOf.get(b);
          const to = first !== undefined && blockLast.has(first) ? targetOf.get(first) : undefined;
          const track = to !== undefined && placed[to] && grid[to].col !== grid[b].col;
          const before = track ? unitCenter(first) : 0;
          shiftBranch(tailOf(b), s);
          if (track) {
            const d = unitCenter(first) - before;
            if (d > 0.5) shift(tailOf(to), d);
          }
        };
        /* 对齐关系：每个锚是一条「本组第一张 → 目标卡」，后面跟着逐行跟随的几条
           （组里最后一张下面没写锚的叠放卡 → 目标卡下面的叠放卡）。目标那一列下面没有卡了、或者到了另一个画布行，
           跟随就停，再下面的卡仍按原间距跟着走。
           目标和自己同在一列的锚不排：中心对上去就是叠在一张卡上，没有意义 */
        const links = [];
        anchors.forEach(({ i, to }) => {
          if (!blockLast.has(i) || grid[to].col === grid[i].col) return;
          const last = blockLast.get(i);
          links.push({ i, to, last });
          const li = colLists.get(grid[i].col) || [];
          const lt = colLists.get(grid[to].col) || [];
          for (let k = 1; li.indexOf(last) + k < li.length && lt.indexOf(to) + k < lt.length; k += 1) {
            const a = li[li.indexOf(last) + k];
            const b = lt[lt.indexOf(to) + k];
            if (grid[a].row !== grid[i].row || grid[b].row !== grid[to].row || hasAnchor.has(a)) break;
            links.push({ i: a, to: b, last: a });
          }
        });
        /* 先排层深的（后续分支），后排层浅的：上面那张卡要看自己后续摆在哪时，后续已经围着它摆好了 */
        const depthOf = (idx) => {
          let d = 0;
          const seen = new Set();
          for (let cur = idx; targetOf.has(cur) && !seen.has(cur); cur = targetOf.get(cur)) { seen.add(cur); d += 1; }
          return d;
        };
        links.sort((p, q) => depthOf(q.i) - depthOf(p.i));
        /* 位置由自己的对齐关系决定的卡（组的第一张、逐行跟随的卡）：别的卡对不上时不去推它。
           pushed：这次排版里被挡住的组往下推过的目标卡 */
        const selfAligned = new Set(links.map((l) => l.i));
        const pushed = new Set();
        for (let round = 0; round < 12; round += 1) {
          let moved = false;
          links.forEach(({ i, to, last }) => {
            const card = placed[i];
            const target = placed[to];
            if (!card || !target) return;
            const list = colLists.get(card.col) || [];
            const pos = list.indexOf(i);
            if (pos < 0) return;
            const group = list.slice(pos).filter((idx) => grid[idx].row === grid[i].row);   /* 本卡（连同它这一组）和它下面叠放的卡（同列、同一行；下方标注跟着挪） */
            if (group.includes(to)) return;                  /* 目标在要挪的这段里：跳过，免得来回追 */
            /* 组内先排紧（v1.11）：组里上下挨着的两张，下面那张要落在上面那张的后续的下方一个间距处（见 restY），
               它下面的卡连同各自的后续一起往下挪。层深的组排在前面、已经排好，这一步做完这一组的整体就是个准矩形，
               接下来的居中、避让都按它算——不用等后面列扫描时再一张张往下推、推完目标又要重新居中（那样每深一层要多排一轮） */
            if (blockLast.has(i)) {
              const members = blockMembers.get(i);
              for (let m = 1; m < members.length; m += 1) {
                const lack = restY(members[m - 1], members[m]) - placed[members[m]].y;
                if (lack > 0.5) { moved = true; shiftBranch(tailOf(members[m]), lack); }
              }
            }
            const prevIdx = list[pos - 1];
            const above = pos > 0 ? placed[prevIdx] : null;  /* 本卡上面那张（可能在上一个画布行） */
            /* 本组这个整体（组里的每一张，连同它们各自的后续）的中间对齐目标卡的中心：
               每一层都是原型对着它内部的内容（嵌套的小矩形 + 单张卡）整体垂直居中，不是只看第一张和最后一张卡 */
            const unit = blockLast.has(i) ? unitOf(i) : [i];
            const centerDelta = () => {
              const top = Math.min.apply(null, unit.map((idx) => placed[idx].y));
              const bottom = Math.max.apply(null, unit.map(cardBottom));
              return (target.y + target.h / 2) - (top + bottom) / 2;
            };
            let delta = centerDelta();
            /* 本组要往下挪，而它下面（同列、同一画布行）还顶着一个整体——两张起的一组锚定卡，或者带着后续的单张锚定卡：
               本组是被下面那个整体托着的、落不下去——不把本组连同下面整个拉下去，改成目标卡那一段上移过来对齐（v1.9）。
               例：1-3.1 锚向 1-2.1，1-3.1 下面是 1-2.2 那一组后续 → 1-2.1 提升到和 1-3.1 同行。
               目标那一段 = 目标在它那一列里、同一画布行里挨着的上下几张（位置由自己的对齐关系定的卡不算，它是上限）。
               目标上面有卡、让不到位的差额，再由本组往下补；
               目标的位置由它自己的对齐关系定、或者正被别的组往下推时，不这么做（仍按老规矩本组下移） */
            const belowCards = group.slice(group.indexOf(last) + 1);
            if (delta > 0.5 && !selfAligned.has(to) && !pushed.has(to)
              && (belowCards.filter((idx) => hasAnchor.has(idx)).length >= 2
                || belowCards.some((idx) => hasAnchor.has(idx) && hasGroup(unitOf(idx), undefined)))) {
              const tList = colLists.get(target.col) || [];
              const tPos = tList.indexOf(to);
              /* 目标是一组里的一员：这一组从第一张起整个上移；不然从目标往上找挨着的、同一个画布行的卡，一起上移 */
              let head = blockOf.has(to) ? tList.indexOf(blockOf.get(to)) : tPos;
              while (!blockOf.has(to) && head > 0 && grid[tList[head - 1]].row === grid[to].row && !selfAligned.has(tList[head - 1])) head -= 1;
              const keep = new Set(unitOf(i));           /* 本卡和它的后续不动 */
              let rise = delta;                            /* 要上移的距离 */
              if (head > 0) {
                const u = pairUnits(tList[head - 1], tList[head]);
                rise = Math.min(rise, Math.max(0, unitTop(u) - restTop(u)));   /* 上面压着别的整体：只让到两个整体不重叠的位置 */
              }
              if (rise > 0.5) {
                moved = true;
                /* 目标那一段（从 head 往下、同一画布行的卡，连同各自的后续）上移；目标是一组里的一员时，
                   这一组往上各级的目标（它们是围着这一组摆的）连同各自下面的卡也一起上移，不然下一轮又被拉回来 */
                shiftBranch(tList.slice(head).filter((idx) => grid[idx].row === grid[to].row && !keep.has(idx)), -rise, keep);
                for (let cur = to, guard = 0; blockOf.has(cur) && guard < 24; guard += 1) {
                  const top = targetOf.get(blockOf.get(cur));
                  if (top === undefined || !placed[top] || grid[top].col === target.col) break;
                  shiftBranch(tailOf(top).filter((idx) => !keep.has(idx)), -rise, keep);
                  cur = top;
                }
              }
              delta = centerDelta();                        /* 让完还差的，由本组往下补 */
            }
            /* 上面有卡时不能叠上去：本组这个整体至少要落在上面那个整体的下方一个间距处（见 restY） */
            if (above) {
              const minY = restY(prevIdx, i);
              if (card.y + delta < minY - 0.5) {
                if (blockLast.has(to) && selfAligned.has(to) && grid[prevIdx].row === grid[i].row) {
                  /* 目标是另一组的第一张（v1.11）：以前遇到这种目标只让本组、不挪目标，本组被上面挡住时就对着目标偏下——
                     排在后面的那一支会掉下去，层数越深掉得越多。现在只把目标卡自己往下挪到本组的中间；它那一组紧接着
                     （同一轮里，它那一层排在后面）对着它重新居中，连同各自的后续一起走，上面每一层也跟着对中。
                     只挪这一张卡、不挪它下面的组员：不然组里会被顶出多余的一段空白 */
                  shift([to], minY - (card.y + delta));
                  pushed.add(to);
                  delta = minY - card.y;
                  moved = true;
                } else if (selfAligned.has(to) || grid[prevIdx].row !== grid[i].row) {
                  delta = minY - card.y;                      /* 目标在逐行跟随（位置由自己的对齐关系定），或者上面是上一个画布行的卡：目标不挪，本组只让到不重叠的位置 */
                } else {
                  shift(tailOf(to), minY - (card.y + delta));  /* 目标那一列一起往下让：目标仍在本组的中间 */
                  pushed.add(to);
                  delta = minY - card.y;
                  moved = true;
                }
              }
            }
            if (Math.abs(delta) < 0.5) return;
            moved = true;
            shiftBranch(group, delta);
          });
          /* 整体避让（v1.10）：每一列里上下紧挨的两张卡，各按它那个整体的矩形来比——
             上面那个整体的底边 + 间距 ≤ 下面那个整体的顶边。挨不上就往下载：下面这张（连同它下面的卡，还有它们各自的后续）；
             上面那个整体不动 */
          colLists.forEach((list) => {
            for (let k = 1; k < list.length; k += 1) {
              if (grid[list[k - 1]].row !== grid[list[k]].row) continue;
              const need = restY(list[k - 1], list[k]);
              if (placed[list[k]].y >= need - 0.5) continue;
              moved = true;
              pushDown(list[k], need - placed[list[k]].y);
            }
          });
          /* 同在一列、上下跨了画布行的两张卡也不能叠在一起：上面那张被挪下来压住了下面的卡时，
             下面的卡（连同它在那一行里下面的卡）往下让 */
          colLists.forEach((list) => {
            for (let k = 1; k < list.length; k += 1) {
              if (grid[list[k - 1]].row === grid[list[k]].row) continue;
              const above = placed[list[k - 1]];
              const card = placed[list[k]];
              const aboveAnnot = cards[above.specIdx + 1];
              const minY = (aboveAnnot && aboveAnnot.annot ? above.bottom : above.bottom - 40) + FLOW_STACK_GAP;
              if (card.y >= minY - 0.5) continue;
              moved = true;
              shift(tailOf(list[k]), minY - card.y);
            }
          });
          if (!moved) break;
        }
      }
      /* 这个框的内容不越过本框该有的上沿：锚点把卡往上挪过了头（比如高页锚向矮页）时，全框的卡一起下移。
         这样各个虚线框之间始终保持原来的间距，不会和上一个虚线框叠到一起 */
      let contentTop = Infinity;
      placed.forEach((p) => { if (p) contentTop = Math.min(contentTop, p.y); });
      if (contentTop < flowTop - 0.5) {
        const lift = flowTop - contentTop;
        placed.forEach((p) => { if (p) { p.y += lift; p.bottom += lift; } });
        cards.forEach((c) => { c.y += lift; });
      }
      /* 挪完之后行的上下边界跟着重算（跨行连线的走廊要用） */
      rowIndices.forEach((rowIndex) => {
        let top = Infinity;
        let bottom = -Infinity;
        let any = false;
        grid.forEach((cell, i) => {
          if (cell.row !== rowIndex || !placed[i]) return;
          any = true;
          top = Math.min(top, placed[i].y);
          bottom = Math.max(bottom, placed[i].bottom);
        });
        if (any) rowInfo.set(rowIndex, { top, bottom });
      });
      /* 每张卡记下所在行的下边界和下一行的上边界（没有下一行为 null） */
      rowIndices.forEach((rowIndex, k) => {
        const info = rowInfo.get(rowIndex);
        const next = k + 1 < rowIndices.length ? rowInfo.get(rowIndices[k + 1]) : null;
        const prev = k > 0 ? rowInfo.get(rowIndices[k - 1]) : null;
        grid.forEach((cell, i) => {
          if (cell.row !== rowIndex) return;
          placed[i].rowTop = info.top;
          placed[i].rowBottom = info.bottom;
          placed[i].prevRowBottom = prev ? prev.bottom : null;
          placed[i].nextRowTop = next ? next.top : null;
        });
      });
      /* 卡片：第一次排版时新建；重排时按顺序复用已有的卡片元素（清单没变，卡的先后顺序就不变） */
      const els = cards.map((spec) => {
        const el = reuse[cursor];
        cursor += 1;
        return el ? placePageFrame(el, spec) : addPageFrame(spec.x, spec.y, spec.w, spec.h, spec.label, spec.src, spec.num, spec.annot, spec.labelColor);
      });
      /* 连线：arrow 指向流程里的下一张卡；branch 是从同一张卡再引出的箭头（to 是目标卡在 steps 里的序号）。
         目标不存在就不画这一支：流程框最后一页写的箭头（没有下一页）、分支的「到」超出范围。
         走线、交汇点、文字都在 drawFlowArrows 里（v1.12） */
      const arrows = [];
      placed.forEach((card, i) => {
        const step = frame.steps[i];
        /* 目标不存在就不画这一支：流程框最后一页写的箭头（没有下一页）、分支的「到」超出范围 */
        if (step.arrow && placed[i + 1]) arrows.push({ from: card, to: placed[i + 1], text: step.arrow, color: step.arrowColor, main: true });
        (step.branch || []).forEach((b) => { if (placed[b.to]) arrows.push({ from: card, to: placed[b.to], text: b.text, color: b.color }); });
      });
      /* 连线不穿过的画布内容：每张卡连同编号留白、标注算一个整体，中间不留通道；
         前面几个框已经排好的卡、它们的框名（在框顶部的留白里）和画布大标题也算 */
      const obstacles = laidUnits.slice();
      world.querySelectorAll('.group-frame').forEach((el) => {
        obstacles.push({ x: parseFloat(el.style.left), y: parseFloat(el.style.top), w: el.offsetWidth, h: GROUP_LABEL_SPACE });
      });
      world.querySelectorAll('.canvas-maintitle').forEach((el) => {
        obstacles.push({ x: parseFloat(el.style.left), y: parseFloat(el.style.top), w: el.offsetWidth, h: el.offsetHeight });
      });
      placed.forEach((p) => {
        if (!p) return;
        p.unit = unitRect(p);
        obstacles.push(p.unit);
        laidUnits.push(p.unit);
      });
      /* 名称占位（v1.13）：卡片下方那行名称，缩小看时按 --page-label-scale 放大（最多 8 倍），连线也要避开。
         占位按放大到 8 倍算：x 是卡元素左缘，y 从卡元素底边下方 32px（名称的 bottom）减去名称自身高度起，
         宽是名称布局宽（.page-label 的 offsetWidth 不受 transform 影响）× 8、收到不超过卡宽，高是名称高 × 8。
         名称元素这时都已在 DOM 里，尺寸集中一次读完；读不到名称元素时按「字数 × 11 + 16」估宽、高 15 */
      const nameOfIdx = {};
      cards.forEach((spec, i) => {
        const el = els[i];
        if (!el) return;
        const label = el.querySelector('.page-label');
        const lw = label ? label.offsetWidth : Array.from(String((spec.num || '') + (spec.label || ''))).length * 11 + 16;
        const lh = label ? label.offsetHeight : 15;
        const rect = {
          num: spec.num,
          x: el.offsetLeft,
          y: el.offsetTop + el.offsetHeight + 32 - lh,
          w: Math.min(lw * 8, el.offsetWidth),
          h: lh * 8,
        };
        nameOfIdx[i] = rect;
        laidNames.push(rect);
      });
      placed.forEach((p) => { if (p && nameOfIdx[p.specIdx]) p.name = nameOfIdx[p.specIdx]; });
      /* 行与行之间的走廊：跨行连线走这里 */
      const corridors = [];
      for (let k = 0; k + 1 < rowIndices.length; k += 1) {
        const upper = rowInfo.get(rowIndices[k]);
        const lower = rowInfo.get(rowIndices[k + 1]);
        corridors.push({ r0: rowIndices[k], r1: rowIndices[k + 1], y0: upper.bottom, y1: lower.top, lane: new Map() });
      }
      drawFlowArrows(arrows, {
        units: obstacles,
        names: laidNames,
        colX: colX,
        colW: colWidth,
        maxCol: Math.max.apply(null, grid.map((cell) => cell.col)),
        gap: FLOW_GAP,
        corridors: corridors,
      });
      const frameEl = addGroupFrame(frame.title, els, frame.titleColor, frame.titleNote, frame.titleNoteColor);
      flowTop = parseFloat(frameEl.style.top) + frameEl.offsetHeight + GROUP_GAP + GROUP_PAD_TOP + GROUP_LABEL_SPACE;
    });
    reuse.slice(cursor).forEach((el) => el.remove());     /* 清单变短时多出来的旧卡片（正常不会发生） */
    /* 连线不穿过的画布内容，给自动检查用：每张卡连同标注的整体、各个框名所在的留白、画布大标题 */
    const rectOf = (el) => ({ x: parseFloat(el.style.left), y: parseFloat(el.style.top), w: el.offsetWidth, h: el.offsetHeight });
    window.画布连线.units = laidUnits.concat(
      Array.from(world.querySelectorAll('.group-frame')).map((el) => Object.assign(rectOf(el), { h: GROUP_LABEL_SPACE })),
      Array.from(world.querySelectorAll('.canvas-maintitle')).map(rectOf));
    /* 各张卡的名称占位（带卡的编号），自动检查用 */
    window.画布连线.names = laidNames;

  }

  /* 双向箭头连线 + 标注（复用模板的 uid / world / makeDraggable 基础设施） */
  function addNavConnector(gapX, gapY, gapW, label) {
    const h = 96;
    const el = document.createElement('div');
    el.className = 'canvas-el canvas-arrow';
    el.id = uid('connector');
    el.style.left = gapX + 'px';
    el.style.top = gapY + 'px';
    el.style.width = gapW + 'px';
    el.style.height = h + 'px';
    el.innerHTML = `<div style="position:absolute;left:50%;top:16px;transform:translateX(-50%);white-space:nowrap;font-size:18px;color:var(--text-secondary);">${label}</div>
      <svg width="${gapW}" height="${h}" viewBox="0 0 ${gapW} ${h}" fill="none" style="position:absolute;inset:0;">
        <line x1="8" y1="64" x2="${gapW - 12}" y2="64" stroke="var(--accent)" stroke-width="2"/>
        <path d="M18,56 L5,64 L18,72 Z" fill="var(--accent)"/>
        <path d="M${gapW - 22},56 L${gapW - 9},64 L${gapW - 22},72 Z" fill="var(--accent)"/>
      </svg>`;
    world.appendChild(el);
    makeDraggable(el);
    return el;
  }

  /* 纵向双向箭头连线 + 标注（上下布局用） */
  function addNavConnectorV(x, y, w, label) {
    const h = 120;
    const el = document.createElement('div');
    el.className = 'canvas-el canvas-arrow';
    el.id = uid('connector');
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    el.style.width = w + 'px';
    el.style.height = h + 'px';
    el.innerHTML = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" fill="none" style="position:absolute;inset:0;">
        <line x1="${w / 2 - 14}" y1="20" x2="${w / 2 - 14}" y2="${h - 20}" stroke="var(--accent)" stroke-width="2"/>
        <path d="M${w / 2 - 20},26 L${w / 2 - 14},12 L${w / 2 - 8},26 Z" fill="var(--accent)"/>
        <line x1="${w / 2 + 14}" y1="20" x2="${w / 2 + 14}" y2="${h - 20}" stroke="var(--accent)" stroke-width="2"/>
        <path d="M${w / 2 + 8},${h - 26} L${w / 2 + 14},${h - 12} L${w / 2 + 20},${h - 26} Z" fill="var(--accent)"/>
      </svg>
      <div style="position:absolute;left:${w + 14}px;top:50%;transform:translateY(-50%);white-space:nowrap;font-size:18px;color:var(--text-secondary);">${label}</div>`;
    world.appendChild(el);
    makeDraggable(el);
    return el;
  }

  /* ===== 流程连线（v1.13）：定端口 → 排次序、选车道 → 避开画布内容 → 标交汇点 → 放文字 =====
     from / to 是两张页面卡在画布上的位置（placed[i]：x、y、w、h 是页卡；bottom 含编号留白和标注）。
     端口：出口在一条边的正中，没有圆点，方向只靠箭头尖；同一条边的出线共用，逆向的回线从下半区出（上下两条边是右半区）。
     出口方向：目标跨行又跨列的，隔两列及以上从朝向目标那一行的边出（在下底边、在上顶边），走两行之间的走廊，只隔一列从左、右缘出一拐下去；同行从左、右缘出，同列从上、下边出。
     入口不变：正中一个、偏上偏下 80px 各一个，同半区进来的线共用；对齐的顺向直线落在对方的正中（卡片的「尾巴」）。
     每条边最多两个出口。第二个出口只在一种情况下开：从正中出去必然和进本卡这一侧半区的线交叉，这时在那条线的外侧另开一个。
     底边上的出口、入口避开本卡的名称占位（按放大 8 倍的占位算），挪到占位右边 24px 处，放不下就不从底边出、进（尾巴除外）。
     走法：直线 → 一次拐 → 经通道的折线 → 跨行走廊（含从侧面进）→ 绕开中间的卡；出口出来、进目标之前只要要拐弯，
     第一段至少 160px（EXIT_RUN）、最后一段至少 160px（ENTRY_RUN），
     空间不够、免不了交叉时才放宽，放宽取拐弯最少那一档里「第一段、最后一段、到旁边并行线的间距三者里最小」大的；免不了交叉时按代价挑（拐弯、交叉重合、长短折在代价里，
     同样拐弯同样交叉里短的那段长的优先），比严格那遍挑中的便宜才用；都走不通时用通用正交寻路，仍不通画虚线并在控制台提示。
     障碍：只走卡片之间的空隙，名称占位也是障碍；所有走法都得穿名称时才穿过去并提示，实在不通画虚线，不静默穿过卡片。
     同列上下正对着的竖直直线（尾巴）保持正中，允许经过起点卡、终点卡（连同标注卡）自己的名称。
     合并：同一张卡引出的几支先并成一条再分头拐；汇到同一张卡同一个入口、但不同卡的几支尽早并成一条干线，既不同源也不同目标的不并。
     交汇点：相连（共用出口、入口或一段线）的两线画实心圆点，三线及以上画空心圆环；不相连的线交叉时后让先、分支让主线，
     让的那支画跨线弧，密集处改断口。文字见 placeArrowLabel。 */
  const SIDE_OUT = { r: [1, 0], l: [-1, 0], t: [0, -1], b: [0, 1] };        /* 一条边朝外的方向 */
  const MIN_STUB = 14;        /* 出来、进去那两小段至少这么长 */
  const MIN_SEG = 8;          /* 折线里每一段至少这么长 */
  const RING_R = 7.5;         /* 多线相连的空心圆环的半径 */
  const isHoriz = (v) => v[1] === 0;
  const nearPt = (p, q, d) => Math.abs(p[0] - q[0]) <= d && Math.abs(p[1] - q[1]) <= d;
  const round2 = (v) => Math.round(v * 100) / 100;
  const unitRect = (c) => ({ x: c.x, y: c.y, w: c.w, h: c.bottom - c.y });  /* 页卡 + 编号留白 + 标注，算一个整体 */
  const rectsHit = (a, b, gap) => a.x < b.x + b.w + gap && a.x + a.w > b.x - gap && a.y < b.y + b.h + gap && a.y + a.h > b.y - gap;
  /* 画布上全部连线的数据，自动检查用：每支线从哪出、进哪、拐点、交叉数、是不是兜底的虚线 */
  window.画布连线 = [];

  /* 卡片某条边上离中线 off 的位置（左右两条边往下为正，上下两条边往右为正）。卡太矮、太窄时收进来，不出边 */
  function clampOff(c, side, off) {
    const half = Math.max(0, (side === 'l' || side === 'r' ? c.h : c.w) / 2 - ARROW_CLEAR);
    return Math.max(-half, Math.min(half, off));
  }
  /* 卡片某条边上的一个点，gap 是离边缘的距离：出线那一头是线的起点，进线那一头是箭头尖 */
  function sidePoint(c, side, off, gap) {
    const o = clampOff(c, side, off);
    if (side === 'r') return [c.x + c.w + gap, c.y + c.h / 2 + o];
    if (side === 'l') return [c.x - gap, c.y + c.h / 2 + o];
    if (side === 't') return [c.x + c.w / 2 + o, c.y - gap];
    return [c.x + c.w / 2 + o, c.bottom + gap];
  }
  /* 底边上的口避开本卡的名称占位（v1.13）：离原来的位置最近、又在线的安全距离（ARROW_CLEAR）之外的点，
     就是挪到占位右边、恰好让出安全距离的地方（取整后仍要不碰到，必要时向上取整）；原来就碰不到的不动。
     挪过去超出 clampOff 的范围时返回 null：这条边对这个口不可用 */
  function dodgeName(c, side, off) {
    if (side !== 'b' || !c.name) return off;
    const r = c.name;
    const mid = c.x + c.w / 2;
    const x = mid + off;
    if (x + ARROW_CLEAR <= r.x || x - ARROW_CLEAR >= r.x + r.w) return off;      /* 碰不到占位，不用挪 */
    /* 先取整再比：拿没取整的值比会差出不到 1px，取整后被 clampOff 夹回去又碰到占位 */
    const moved = Math.ceil(r.x + r.w + ARROW_CLEAR - mid);
    return moved <= Math.max(0, c.w / 2 - ARROW_CLEAR) ? moved : null;
  }
  /* 一个口（[边, 离中线]）过 dodgeName：放不下返回 null，挪了返回新的口 */
  const dodgePort = (c, port) => {
    const off = dodgeName(c, port[0], port[1]);
    return off === null ? null : (off === port[1] ? port : [port[0], off]);
  };

  /* ===== 定端口：这支线从 from 的哪条边、哪个口出，进 to 的哪条边、哪个口。按优先级列出几套 ===== */
  function portPlans(link, units) {
    const f = link.from;
    const t = link.to;
    const dx = t.x + t.w / 2 - (f.x + f.w / 2);
    const dy = t.y + t.h / 2 - (f.y + f.h / 2);
    const plans = [];
    if (Math.abs(dy) < PORT_OFF) {
      /* 横向对齐：顺向的直线落在对方的正中；逆向的回线走两边的下半区，也是直线 */
      const out = dx > 0 ? 'r' : 'l';
      const off = dx > 0 ? 0 : PORT_OFF;
      plans.push(dx > 0
        ? { exit: ['r', 0], entry: ['l', 0], pair: 'fwd', straightOnly: true }
        : { exit: ['l', PORT_OFF], entry: ['r', PORT_OFF], pair: 'back', straightOnly: true });
      /* 中间隔着卡、直线走不通时（隔一列回指这类）：还从这个口出，在两列之间的通道里拐上去或拐下来，绕过中间的卡 */
      plans.push({ exit: [out, off], entry: [dx > 0 ? 'l' : 'r', -PORT_OFF], pair: 'fan' });
      plans.push({ exit: [out, off], entry: [out, -PORT_OFF], pair: 'fan' });
    } else if (Math.abs(dx) < PORT_OFF) {
      /* 同列上下：顺向的竖直线落在正中；逆向的回线走右半区 */
      plans.push(dy > 0
        ? { exit: ['b', 0], entry: ['t', 0], pair: 'fwd', straightOnly: true }
        : { exit: ['t', PORT_OFF], entry: ['b', PORT_OFF], pair: 'back', straightOnly: true });
      /* 中间隔着叠放的卡（连同标注）时：从朝向目标的那条边出来，沿列旁的通道绕。
         往下的走右侧的通道、进目标卡的右半边；往上的走左侧的通道、进左半边——一上一下的两支各走一边，不会交叉 */
      plans.push(dy > 0
        ? { exit: ['b', 0], entry: ['r', -PORT_OFF], pair: 'detour' }
        : { exit: ['t', 0], entry: ['l', PORT_OFF], pair: 'detour' });
      plans.push(dy > 0
        ? { exit: ['b', 0], entry: ['l', -PORT_OFF], pair: 'detour' }
        : { exit: ['t', 0], entry: ['r', PORT_OFF], pair: 'detour' });
    } else if (f.row === t.row) {
      /* 同一行、上下错开：从朝向目标的那条边出来，在两列之间的通道里拐上去或拐下来，进目标正对的那条边 */
      const out = dx > 0 ? 'r' : 'l';
      const half = dy > 0 ? -PORT_OFF : PORT_OFF;             /* 从上面来进上半区，从下面来进下半区 */
      plans.push({ exit: [out, 0], entry: [dx > 0 ? 'l' : 'r', half], pair: 'fan' });
      plans.push({ exit: [out, 0], entry: [out, half], pair: 'fan' });   /* 正对的那条边进不去时，从同一侧绕 */
    } else {
      /* 不同行又不同列：隔两列及以上从朝向目标那一行的边出（目标在下从底边出、在上从顶边出），走两行之间的走廊；
         左右缘出线的两套排在后面并记 late 罚分（tryPlan 里按 (pi + late) × PLAN_COST 加价）——
         罚分取 600 × 2：隔两列及以上时，底边 / 顶边那套 2～3 个拐弯的走廊走法压得过左右缘那套 1 拐弯的
         （1 拐要先多付 1800 排位分，2 拐只多花 600 的拐弯钱），但底边 / 顶边那套要 4 个拐弯以上才能不交叉时
         （4 拐的 1200 加上绕远的长度压不过 1800），就让左右缘那套赢；
         只隔一列照 v1.12 的次序：左右缘两套在前（出一拐直接下去更自然，硬走走廊会挤成三拐），底边 / 顶边那套在后。
         入口沿用原来的选择——目标卡这一侧紧挨着叠放卡时不往两张卡中间插、先从侧面进，否则从上、下边缘进 */
      const out = dx > 0 ? 'r' : 'l';
      const down = t.row > f.row;
      const edge = { exit: [out, 0], entry: [down ? 't' : 'b', dx > 0 ? -PORT_OFF : PORT_OFF], pair: 'cross' };
      const side = { exit: [out, 0], entry: [dx > 0 ? 'l' : 'r', down ? -PORT_OFF : PORT_OFF], pair: 'cross' };
      const crowded = stackedBeside(t, down ? 't' : 'b', units, [f.unit, t.unit]);
      const through = { exit: [down ? 'b' : 't', 0], entry: (crowded ? side : edge).entry, pair: 'cross' };
      if (Math.abs(t.col - f.col) >= 2) {
        plans.push(through);
        plans.push(Object.assign({ late: 2 }, crowded ? side : edge));
        plans.push(Object.assign({ late: 2 }, crowded ? edge : side));
      } else {
        plans.push(crowded ? side : edge);
        plans.push(crowded ? edge : side);
        plans.push(through);
      }
    }
    /* 口都保持原始位置（v1.13）：底边上的口避不避开名称占位，等走线时按「名称算不算障碍」再定（tryPlan 里做），
       这样名称不算障碍的那一遍还能用回原始的口 */
    return plans;
  }
  /* 一张卡的某一侧是不是紧挨着叠放的卡（上、下 420px 之内有压着它 x 范围的整体） */
  const stackedBeside = (t, side, units, skip) => units.some((u) => u !== skip[0] && u !== skip[1]
    && u.x < t.x + t.w && u.x + u.w > t.x
    && (side === 't' ? u.y + u.h <= t.y && u.y + u.h > t.y - 420 : u.y >= t.bottom - 40 && u.y < t.bottom + 420));
  /* 走廊：紧挨着 toRow 那一行、朝向 fromRow 那一侧的行间空隙 */
  const corridorNear = (info, toRow, fromRow) => info.corridors.find((c) => (toRow > fromRow ? c.r1 === toRow : c.r0 === toRow)) || null;
  /* 通道：列与列之间的空隙（-1 是第一列左边，maxCol 是最后一列右边）。竖干从靠左那一列的边缘 LANE_EDGE 起、每根隔 LANE_GAP；
     最左边的通道没有左列，从右往左数 */
  function laneX(info, ch, k) {
    const lx = ch >= 0 ? info.colX(ch) + info.colW(ch) : info.colX(0) - info.gap;
    return (ch < 0 ? lx + info.gap - LANE_EDGE : lx + LANE_EDGE) + (ch < 0 ? -LANE_GAP : LANE_GAP) * k;
  }

  /* ===== 几何：相碰、相交、共线重叠 ===== */
  /* 一段横平竖直的线（四周留 clear）是否碰到矩形 */
  function lineHitsRect(p, q, r, clear) {
    return Math.min(p[0], q[0]) - clear < r.x + r.w && Math.max(p[0], q[0]) + clear > r.x
      && Math.min(p[1], q[1]) - clear < r.y + r.h && Math.max(p[1], q[1]) + clear > r.y;
  }
  /* 整条折线是否避开画布内容。出发那一小段可以伸进本卡的安全边（从出线点往里数，只让得到边的这一截），
     到达那一小段可以伸进目标卡的安全边（只让得到箭头尖的这一截）：线就是贴着它的边出来、进去的。
     伸进去更长的不要——那是从背面穿过卡片再拐进端口，或者贴着卡的边缘滑行 */
  function pathClear(pts, units, own, names, exempt) {
    for (let i = 0; i + 1 < pts.length; i += 1) {
      const a = pts[i];
      const b = pts[i + 1];
      const last = i + 2 === pts.length;
      const k = a[1] === b[1] ? 0 : 1;                 /* 横线量 x，竖线量 y */
      const s = Math.min(a[k], b[k]);
      const e = Math.max(a[k], b[k]);
      for (let n = 0; n < units.length; n += 1) {
        const u = units[n];
        if (!lineHitsRect(a, b, u, ARROW_CLEAR)) continue;
        const fromOwn = i === 0 && u === own[0];       /* 出发那一小段贴着本卡 */
        const toOwn = last && u === own[1];            /* 到达那一小段贴着目标卡 */
        if (!fromOwn && !toOwn) return false;
        let allow = 0;
        if (fromOwn) allow = ARROW_CLEAR - EXIT_GAP + 1;
        if (toOwn) allow = Math.max(allow, ARROW_CLEAR - TIP_GAP + 1);
        const lo = (k ? u.y : u.x) - ARROW_CLEAR;
        const hi = k ? u.y + u.h : u.x + u.w;
        if (Math.min(e, hi + ARROW_CLEAR) - Math.max(s, lo) > allow) return false;
      }
      /* 名称占位也是障碍（v1.13），exempt 里的豁免（同列直线两端卡自己的名称）不算 */
      if (names) {
        for (let n = 0; n < names.length; n += 1) {
          const r = names[n];
          if (!r || (exempt && exempt.indexOf(r) >= 0)) continue;
          if (lineHitsRect(a, b, r, ARROW_CLEAR)) return false;
        }
      }
    }
    return true;
  }
  /* 同列上下正对的竖直直线（straightOnly）是卡片的「尾巴」：允许穿过起点卡、终点卡自己的名称占位，
     连同挂在两张卡整体底边下面的全部名称占位（标注卡的，v1.13）。names 是 ctx.names，拿它来挑底边下的占位 */
  const tailNames = (link, plan, names) => {
    if (!(plan.straightOnly && !isHoriz(SIDE_OUT[plan.exit[0]]))) return null;
    const ends = [link.from.unit, link.to.unit];
    const out = [link.from.name, link.to.name];
    (names || []).forEach((r) => {
      if (!r || out.indexOf(r) >= 0) return;
      /* 顶边不高于整体底边、左缘落在整体的横向范围里：挂在整体底边下面的（标注卡的名称） */
      if (ends.some((u) => r.y >= u.y + u.h - 1 && r.x >= u.x && r.x < u.x + u.w)) out.push(r);
    });
    return out;
  };
  /* 这条折线穿过了哪些名称占位，返回卡的编号列表（尾巴豁免的不算） */
  function namesHitBy(pts, names, exempt) {
    const out = [];
    (names || []).forEach((r) => {
      if (!r || (exempt && exempt.indexOf(r) >= 0)) return;
      for (let i = 0; i + 1 < pts.length; i += 1) {
        if (lineHitsRect(pts[i], pts[i + 1], r, ARROW_CLEAR)) { out.push(r.num); break; }
      }
    });
    return out;
  }
  /* 两段横平竖直的线段的交点。共线的不算，返回 null */
  function segCross(a, b, c, d) {
    const aH = a[1] === b[1];
    if (aH === (c[1] === d[1])) return null;
    const h = aH ? [a, b] : [c, d];
    const v = aH ? [c, d] : [a, b];
    const x = v[0][0];
    const y = h[0][1];
    if (x < Math.min(h[0][0], h[1][0]) || x > Math.max(h[0][0], h[1][0])) return null;
    if (y < Math.min(v[0][1], v[1][1]) || y > Math.max(v[0][1], v[1][1])) return null;
    return [x, y];
  }
  /* 交点是不是落在这段线的中间（离两头至少 1px） */
  const segInside = (p, a, b) => (a[1] === b[1]
    ? p[0] > Math.min(a[0], b[0]) + 1 && p[0] < Math.max(a[0], b[0]) - 1
    : p[1] > Math.min(a[1], b[1]) + 1 && p[1] < Math.max(a[1], b[1]) - 1);
  /* 两根折线的外接矩形不搭界：既不会有交点也共不了线。量外接矩形便宜，先把远处的线挡掉
     （结果和逐段算完全一样，少扫很多段；性能修复） */
  const bboxApart = (pts, line) => {
    let ax0 = pts[0][0], ax1 = ax0, ay0 = pts[0][1], ay1 = ay0;
    for (let i = 1; i < pts.length; i += 1) {
      if (pts[i][0] < ax0) ax0 = pts[i][0]; else if (pts[i][0] > ax1) ax1 = pts[i][0];
      if (pts[i][1] < ay0) ay0 = pts[i][1]; else if (pts[i][1] > ay1) ay1 = pts[i][1];
    }
    let bx0 = line[0][0], bx1 = bx0, by0 = line[0][1], by1 = by0;
    for (let j = 1; j < line.length; j += 1) {
      if (line[j][0] < bx0) bx0 = line[j][0]; else if (line[j][0] > bx1) bx1 = line[j][0];
      if (line[j][1] < by0) by0 = line[j][1]; else if (line[j][1] > by1) by1 = line[j][1];
    }
    return ax1 < bx0 || bx1 < ax0 || ay1 < by0 || by1 < ay0;
  };
  /* 两条折线共线重叠的部分：每一项 { h, at, lo, hi }（h：是不是横线；at：另一个坐标；lo～hi：重叠范围） */
  function sharedRuns(pts, line) {
    const out = [];
    if (bboxApart(pts, line)) return out;
    for (let i = 0; i + 1 < pts.length; i += 1) {
      for (let j = 0; j + 1 < line.length; j += 1) {
        const a = pts[i];
        const b = pts[i + 1];
        const c = line[j];
        const d = line[j + 1];
        const h = a[1] === b[1];
        if (h !== (c[1] === d[1])) continue;
        const k = h ? 1 : 0;
        const m = h ? 0 : 1;
        if (Math.abs(a[k] - c[k]) > 0.5) continue;
        const lo = Math.max(Math.min(a[m], b[m]), Math.min(c[m], d[m]));
        const hi = Math.min(Math.max(a[m], b[m]), Math.max(c[m], d[m]));
        if (hi - lo > 1) out.push({ h: h, at: a[k], lo: lo, hi: hi });
      }
    }
    return out;
  }
  const onRun = (p, run) => Math.abs(p[run.h ? 1 : 0] - run.at) <= 0.5 && p[run.h ? 0 : 1] >= run.lo - 3 && p[run.h ? 0 : 1] <= run.hi + 3;
  /* 这条折线和一条已经走好的线的交叉数：交点至少落在其中一段的中间，并且不在两条线共线重叠的部分（那是在汇合）。
     skip 是相连点（圆点、圆环）的位置：落在它 3px 以内的交点不算，那是相接不是交叉（markMeetings 同一口径，v1.13） */
  function crossingsWith(pts, other, skip) {
    const line = other.pts || other.route.pts;
    if (bboxApart(pts, line)) return 0;              /* 外接矩形不搭界就没有交叉（性能修复） */
    const runs = sharedRuns(pts, line);
    let n = 0;
    for (let i = 0; i + 1 < pts.length; i += 1) {
      for (let j = 0; j + 1 < line.length; j += 1) {
        const p = segCross(pts[i], pts[i + 1], line[j], line[j + 1]);
        if (!p || (!segInside(p, pts[i], pts[i + 1]) && !segInside(p, line[j], line[j + 1]))) continue;
        if (skip && skip.some((q) => nearPt(p, q, 3))) continue;
        if (!runs.some((run) => onRun(p, run))) n += 1;
      }
    }
    return n;
  }
  /* 去掉重复、共线的点，算出拐弯数和长度 */
  function tidy(pts) {
    const out = [pts[0]];
    for (let i = 1; i < pts.length; i += 1) {
      const p = pts[i];
      const q = out[out.length - 1];
      if (p[0] === q[0] && p[1] === q[1]) continue;
      if (out.length > 1) {
        const o = out[out.length - 2];
        if ((o[0] === q[0] && q[0] === p[0]) || (o[1] === q[1] && q[1] === p[1])) out.pop();
      }
      out.push(p);
    }
    let len = 0;
    for (let i = 1; i < out.length; i += 1) len += Math.abs(out[i][0] - out[i - 1][0]) + Math.abs(out[i][1] - out[i - 1][1]);
    return { pts: out, bends: out.length - 2, len: len };
  }

  /* ===== 列出候选走法 =====
     xs、ys 是可以走竖线、横线的位置（v 是坐标，pen 越小越优先）。从少拐到多拐：
     直线 → 一次拐 → 两次拐（经通道）→ 三次拐（经走廊）→ 四次拐（绕开中间的卡）。
     P0 是出线点、nE 是出来那一小段的方向；P1 是箭头尖、aN 是进去那一小段的方向 */
  function shapeCandidates(P0, nE, P1, aN, xs, ys) {
    const out = [[], [], [], [], []];                       /* 按拐弯数分开放 */
    const add = (pts, pen) => {
      const t = tidy(pts);
      if (out[t.bends]) out[t.bends].push({ pts: t.pts, bends: t.bends, len: t.len, pen: pen || 0 });
    };
    const hE = isHoriz(nE);
    const hN = isHoriz(aN);
    const far = (delta, dir) => delta * dir >= MIN_STUB;    /* 朝着 dir 至少走 MIN_STUB */
    if (hE === hN) {
      if (hE ? Math.abs(P1[1] - P0[1]) < 0.5 && far(P1[0] - P0[0], nE[0])
        : Math.abs(P1[0] - P0[0]) < 0.5 && far(P1[1] - P0[1], nE[1])) add([P0, P1]);
    } else if (hE ? far(P1[0] - P0[0], nE[0]) && far(P1[1] - P0[1], aN[1])
      : far(P1[1] - P0[1], nE[1]) && far(P1[0] - P0[0], aN[0])) {
      add(hE ? [P0, [P1[0], P0[1]], P1] : [P0, [P0[0], P1[1]], P1]);
    }
    if (hE && hN) {
      /* 横—竖—横：进通道拐上去或拐下来 */
      xs.forEach((x) => {
        if (far(x.v - P0[0], nE[0]) && far(P1[0] - x.v, aN[0]) && Math.abs(P1[1] - P0[1]) >= MIN_SEG) add([P0, [x.v, P0[1]], [x.v, P1[1]], P1], x.pen);
      });
      /* 横—竖—横—竖—横：经走廊，或者绕开中间的卡 */
      xs.forEach((x1) => {
        if (!far(x1.v - P0[0], nE[0])) return;
        xs.forEach((x2) => {
          if (!far(P1[0] - x2.v, aN[0]) || Math.abs(x2.v - x1.v) < MIN_SEG) return;
          ys.forEach((y) => {
            if (Math.abs(y.v - P0[1]) < MIN_SEG || Math.abs(y.v - P1[1]) < MIN_SEG) return;
            add([P0, [x1.v, P0[1]], [x1.v, y.v], [x2.v, y.v], [x2.v, P1[1]], P1], x1.pen + x2.pen + y.pen);
          });
        });
      });
    } else if (!hE && !hN) {
      /* 竖—横—竖 */
      ys.forEach((y) => {
        if (far(y.v - P0[1], nE[1]) && far(P1[1] - y.v, aN[1]) && Math.abs(P1[0] - P0[0]) >= MIN_SEG) add([P0, [P0[0], y.v], [P1[0], y.v], P1], y.pen);
      });
      /* 竖—横—竖—横—竖 */
      ys.forEach((y1) => {
        if (!far(y1.v - P0[1], nE[1])) return;
        ys.forEach((y2) => {
          if (!far(P1[1] - y2.v, aN[1]) || Math.abs(y2.v - y1.v) < MIN_SEG) return;
          xs.forEach((x) => {
            if (Math.abs(x.v - P0[0]) < MIN_SEG || Math.abs(x.v - P1[0]) < MIN_SEG) return;
            add([P0, [P0[0], y1.v], [x.v, y1.v], [x.v, y2.v], [P1[0], y2.v], P1], x.pen + y1.pen + y2.pen);
          });
        });
      });
    } else {
      /* 横—竖—横—竖：走走廊，从上边缘或下边缘进；竖—横—竖—横：沿列旁的通道绕，从侧面进 */
      xs.forEach((x) => {
        ys.forEach((y) => {
          if (hE) {
            if (!far(x.v - P0[0], nE[0]) || !far(P1[1] - y.v, aN[1]) || Math.abs(y.v - P0[1]) < MIN_SEG || Math.abs(P1[0] - x.v) < MIN_SEG) return;
            add([P0, [x.v, P0[1]], [x.v, y.v], [P1[0], y.v], P1], x.pen + y.pen);
          } else {
            if (!far(y.v - P0[1], nE[1]) || !far(P1[0] - x.v, aN[0]) || Math.abs(x.v - P0[0]) < MIN_SEG || Math.abs(P1[1] - y.v) < MIN_SEG) return;
            add([P0, [P0[0], y.v], [x.v, y.v], [x.v, P1[1]], P1], x.pen + y.pen);
          }
        });
      });
    }
    return out;
  }

  /* 可以走竖线、横线的位置：出线后进的那条通道里的车道（排好的那根不加分）、目标那一列旁边的通道、
     两行之间的走廊、卡片上下的空隙 */
  function guideLines(link, plan, ctx) {
    const info = ctx.info;
    const f = link.from;
    const t = link.to;
    const xs = [];
    const ys = [];
    const push = (list, v, pen) => {
      if (!isFinite(v)) return;
      const got = list.find((l) => Math.abs(l.v - v) < 0.5);
      if (got) got.pen = Math.min(got.pen, pen);
      else list.push({ v: v, pen: pen });
    };
    const lanes = (ch, own, pen) => {
      const k = own ? (ctx.laneOf.get(own.owner + '|' + ch) || 0) : -1;      /* 这张卡在这条通道里排到的车道 */
      const base = pen === undefined ? 300 : pen;   /* 从上、下边出线的（没有自己的竖干车道），目标那一侧的通道给低些的加分（v1.13） */
      /* 排到较高车道号时也要把那根（和它旁边一根）列进候选（v1.13）：不够 8 根就按需要多列几根，
         超出通道范围的候选本来就会被 pathClear 挡掉 */
      const n = Math.max(8, k + 2);
      for (let i = 0; i < n; i += 1) push(xs, laneX(info, ch, i), k < 0 ? base : (i === k ? 0 : base + 40 * Math.abs(i - k)));
    };
    const es = plan.exit[0];
    const ns = plan.entry[0];
    if (plan.pair === 'detour') {
      /* 同列绕行：沿进线这一侧的通道（排到的车道不加分），对面的通道留作退路 */
      lanes(ns === 'r' ? f.col : f.col - 1, link.trunk);
      for (let i = 0; i < 3; i += 1) push(xs, laneX(info, ns === 'r' ? f.col - 1 : f.col, i), 400);
    } else {
      const chE = es === 'r' ? f.col : (es === 'l' ? f.col - 1 : null);
      const chN = ns === 'l' ? t.col - 1 : (ns === 'r' ? t.col : null);
      if (chE !== null) lanes(chE, link.trunk);
      /* 从上、下边出的跨行线没有竖干车道，最后拐进端口的那根竖线全靠这条通道：加分给低些（不高于 100），
         别让它比左右缘出线的走法多付上千分；其余照旧（v1.13） */
      if (chN !== null && chN !== chE) lanes(chN, null, chE === null ? 100 : undefined);
      if (es === 't' || es === 'b' || ns === 't' || ns === 'b') {
        /* 从上、下出线或进线：列两侧的通道 */
        [f, t].forEach((c) => {
          push(xs, info.colX(c.col) - LANE_EDGE, 200);
          push(xs, info.colX(c.col) + info.colW(c.col) + LANE_EDGE, 200);
        });
      }
    }
    /* 两行之间的走廊：紧挨目标那一行的优先 */
    const near = corridorNear(info, t.row, f.row);
    const mine = ctx.corridorOf.get(link);
    info.corridors.forEach((c) => {
      if (c.r0 < Math.min(f.row, t.row) || c.r1 > Math.max(f.row, t.row)) return;
      const mid = (c.y0 + c.y1) / 2;
      for (let q = -2; q <= 2; q += 1) {
        const v = round2(mid + q * LANE_GAP);
        push(ys, v, (mine !== undefined && Math.abs(mine - v) < 0.5 ? 0 : 300) + (c === near ? 0 : 200));
      }
      if (mine !== undefined) push(ys, mine, c === near ? 0 : 200);       /* 排给自己的车道不在上面几个里时也列上 */
    });
    /* 卡片上下的空隙；同一行里的线还可以从这一行的上方、下方绕过去（虚线框内侧的留白）。
       卡片底下有名称占位时（v1.13），贴着卡底的那条横线导引挪到占位下方安全距离处，不从占位里穿过，加分不变 */
    push(ys, f.name ? f.name.y + f.name.h + ARROW_CLEAR : f.bottom + LANE_EDGE, es === 'b' ? 0 : 200);
    push(ys, f.y - LANE_EDGE, es === 't' ? 0 : 200);
    push(ys, t.name ? t.name.y + t.name.h + ARROW_CLEAR : t.bottom + LANE_EDGE, 200);
    push(ys, t.y - LANE_EDGE, 200);
    if (f.row === t.row) {
      push(ys, f.rowTop - LANE_EDGE, 200);
      push(ys, f.rowBottom + LANE_EDGE, 200);
    }
    return { xs: xs, ys: ys };
  }

  /* 这支线在通道里有竖干时按哪套走法算：同列的直线被中间的卡挡住时，按「沿列旁的通道绕」那套算；对齐的直线没有竖干 */
  function trunkPlan(link, ctx) {
    const plan = link.plans[0];
    const es = plan.exit[0];
    if ((es === 'r' || es === 'l') && plan.pair !== 'fwd' && plan.pair !== 'back') return plan;
    const alt = link.plans.find((p) => p.pair === 'detour');
    if (!alt) return null;
    return pathClear(
      [sidePoint(link.from, plan.exit[0], plan.exit[1], EXIT_GAP), sidePoint(link.to, plan.entry[0], plan.entry[1], TIP_GAP)],
      ctx.units, [link.from.unit, link.to.unit], ctx.names, tailNames(link, plan, ctx.names)) ? null : alt;
  }

  /* ===== 排次序：通道里竖干的先后 =====
     同一个通道里、上下范围有重叠的两根竖干（不同卡的）：谁的横线经过另一根竖干所在的位置，另一根就得让开——
     从左边缘到竖干的横线，对方的竖干要在它右边；从竖干到右边缘的横线，对方的竖干要在它左边。
     两条横线在同一高度朝同一边走的是汇合，不算。有环（怎么排都要交叉）时去掉排在后面的线的约束，保证排得出来 */
  function orderLanes(links, ctx) {
    const channels = new Map();
    links.forEach((link, idx) => {
      const plan = trunkPlan(link, ctx);
      if (!plan) return;
      const f = link.from;
      const t = link.to;
      const es = plan.exit[0];
      const detour = plan.pair === 'detour';
      const rightward = detour ? plan.entry[0] === 'r' : es === 'r';   /* 这张卡在通道的左边：出来的那小段从卡的边缘走到竖干 */
      const ch = rightward ? f.col : f.col - 1;
      /* 从右缘出的竖干（v1.13）：卡边到竖干的这一小段要留够 EXIT_RUN，车道号有下限——按卡的实际边缘算
         （卡可能比列窄），取落在「卡右缘 + EXIT_GAP + EXIT_RUN」及更右的最小车道号。
         同列绕行的竖干是第二段（第一段是竖的），不受这个限制。
         进线同在这条通道里、从目标右缘进的（v1.13，和出口的下限对称；含同列绕行从右半区进的）：
         竖干到目标右缘的最后一段要留够 ENTRY_RUN，下限取落在「目标右缘 + TIP_GAP + ENTRY_RUN」及更右的最小车道号。
         从左缘进的（目标在通道右边）合这一条的车道在目标那侧的反方向，下限表达不了，
         由走线时严、宽两遍的滤选去保证（tryPlan） */
      const exitFloor = rightward && !detour
        ? Math.max(0, Math.ceil((f.x + f.w + EXIT_GAP + EXIT_RUN - laneX(ctx.info, f.col, 0)) / LANE_GAP))
        : 0;
      const entryFloor = plan.entry[0] === 'r' && ch === t.col
        ? Math.max(0, Math.ceil((t.x + t.w + TIP_GAP + ENTRY_RUN - laneX(ctx.info, t.col, 0)) / LANE_GAP))
        : 0;
      const laneFloor = Math.max(exitFloor, entryFloor);
      let y0;
      let y1;
      if (detour) {
        /* 同列隔着卡：出来、进去那两小段都在列和自己之间，经过的都是排在自己这一侧的竖干 */
        y0 = es === 'b' ? f.bottom + LANE_EDGE : f.y - LANE_EDGE;
        y1 = t.y + t.h / 2 + clampOff(t, plan.entry[0], plan.entry[1]);
      } else {
        y0 = f.y + f.h / 2 + clampOff(f, es, link.exit2 && link.exit2.side === es ? link.exit2.off : plan.exit[1]);
        y1 = t.y + t.h / 2 + clampOff(t, plan.entry[0], plan.entry[1]);
        if (plan.pair === 'cross') {
          const cor = corridorNear(ctx.info, t.row, f.row);
          if (cor) y1 = (cor.y0 + cor.y1) / 2;
        }
      }
      link.trunk = {
        owner: f.specIdx + '|' + (detour ? 'd' + plan.entry[0] : es),
        ch: ch,
        idx: idx,
        kMin: laneFloor,
        lo: Math.min(y0, y1),
        hi: Math.max(y0, y1),
        hor: detour
          ? [{ y: y0, side: rightward ? 'L' : 'R' }, { y: y1, side: rightward ? 'L' : 'R' }]
          : [{ y: y0, side: rightward ? 'L' : 'R' }, { y: y1, side: rightward ? 'R' : 'L' }],
      };
      if (!channels.has(link.trunk.ch)) channels.set(link.trunk.ch, []);
      channels.get(link.trunk.ch).push(link.trunk);
    });
    channels.forEach((list, ch) => {
      const owners = Array.from(new Set(list.map((it) => it.owner)));
      const cons = [];
      const add = (lo, hi) => {
        if (lo !== hi && !cons.some((c) => c.lo === lo && c.hi === hi)) cons.push({ lo: lo, hi: hi });
      };
      list.forEach((a) => {
        list.forEach((b) => {
          if (a.owner === b.owner) return;
          if (Math.min(a.hi, b.hi) - Math.max(a.lo, b.lo) < 6) return;        /* 上下不挨着：各走各的 */
          a.hor.forEach((h) => {
            if (h.y < b.lo + 6 || h.y > b.hi - 6) return;                     /* 这条横线没经过对方的竖干 */
            if (b.hor.some((g) => Math.abs(g.y - h.y) < 1 && g.side === h.side)) return;   /* 两条横线在这里汇合 */
            if (h.side === 'L') add(a.owner, b.owner);                        /* 对方的竖干要在它右边 */
            else add(b.owner, a.owner);                                        /* 对方的竖干要在它左边 */
          });
        });
      });
      const rankOf = (owner) => Math.min.apply(null, list.filter((it) => it.owner === owner).map((it) => it.idx));
      const sorted = topologicOrder(owners, cons, rankOf);
      const lane = new Map();
      sorted.order.forEach((owner) => {
        let need = 0;
        sorted.keep.forEach((c) => { if (c.hi === owner && lane.has(c.lo)) need = Math.max(need, lane.get(c.lo) + 1); });
        /* rightward 的竖干车道号不能低于下限（v1.13）：受约束时取「前一根 + 1」和下限里较大的 */
        list.forEach((it) => { if (it.owner === owner) need = Math.max(need, it.kMin); });
        lane.set(owner, need);
      });
      lane.forEach((k, owner) => ctx.laneOf.set(owner + '|' + ch, k));
    });
  }
  /* 按约束排次序：cons 里每一项 { lo, hi } 表示 lo 要排在 hi 的左边。有环时去掉排在后面的那条线发出的约束 */
  function topologicOrder(items, cons, rankOf) {
    let keep = cons.slice();
    for (;;) {
      const wait = new Map(items.map((it) => [it, 0]));
      const next = new Map(items.map((it) => [it, []]));
      keep.forEach((c) => { wait.set(c.hi, wait.get(c.hi) + 1); next.get(c.lo).push(c.hi); });
      const order = [];
      const ready = items.filter((it) => !wait.get(it));
      while (ready.length) {
        let best = 0;                                   /* 没有前置的里面先取排在前面（主线、先写的）的 */
        ready.forEach((it, i) => { if (rankOf(it) < rankOf(ready[best])) best = i; });
        const it = ready.splice(best, 1)[0];
        order.push(it);
        next.get(it).forEach((n) => { wait.set(n, wait.get(n) - 1); if (!wait.get(n)) ready.push(n); });
      }
      if (order.length === items.length || !keep.length) return { order: order, keep: keep };
      const drop = keep.slice().sort((p, q) => rankOf(q.lo) - rankOf(p.lo) || rankOf(q.hi) - rankOf(p.hi))[0];
      keep = keep.filter((c) => c !== drop);
    }
  }
  /* 选车道：走廊里横线的先后。同一方向走的几支里，竖干在前面（顺着走的方向）的那支：本卡在走廊上方就走上面，
     本卡在走廊下方就走下面；一上一下的两支，卡在上面的那支走上面。这样每根竖干都不会穿过别人的横线。
     排成先后次序：顺着走的方向量位置，卡在上面的按位置从大到小、卡在下面的从小到大，排在前的走上面 */
  function orderCorridors(links, ctx) {
    links.forEach((link) => {
      const plan = link.plans[0];
      const own = link.trunk;
      const es = plan.exit[0];
      /* 跨行线在走廊里都有份：左右缘出线的按竖干的车道量位置；从上、下边出的没有竖干，
         顺着走的方向量出口的 x（出口挪开名称占位后按挪过的算）（v1.13） */
      if (!own && !(plan.pair === 'cross' && (es === 'b' || es === 't'))) return;
      if (own && plan.pair !== 'cross') return;
      const cor = corridorNear(ctx.info, link.to.row, link.from.row);
      if (!cor) return;
      const dir = link.to.x > link.from.x ? 1 : -1;
      let pos;
      if (own) pos = dir * laneX(ctx.info, own.ch, ctx.laneOf.get(own.owner + '|' + own.ch) || 0);   /* 顺着走的方向量：越大越靠前 */
      else {
        const rawOff = link.exit2 && link.exit2.side === es ? link.exit2.off : plan.exit[1];
        const off = dodgeName(link.from, es, rawOff);
        pos = dir * sidePoint(link.from, es, off === null ? rawOff : off, EXIT_GAP)[0];
      }
      cor.lane.set(link, {
        pos: pos,
        dir: dir,
        above: link.from.row < link.to.row,
        rank: link.idx,
      });
    });
    ctx.info.corridors.forEach((cor) => {
      const list = Array.from(cor.lane.keys());
      list.sort((p, q) => {
        const a = cor.lane.get(p);
        const b = cor.lane.get(q);
        if (a.dir !== b.dir) return a.dir - b.dir;
        /* 同方向的里面，位置从 0 起算：上面的卡取负，下面的卡取正，小的走上面 */
        const base = Math.min.apply(null, list.filter((l) => cor.lane.get(l).dir === a.dir).map((l) => cor.lane.get(l).pos));
        return (a.above ? base - a.pos : a.pos - base) - (b.above ? base - b.pos : b.pos - base) || a.rank - b.rank;
      });
      const mid = (cor.y0 + cor.y1) / 2;
      list.forEach((link, m) => ctx.corridorOf.set(link, round2(mid + (m - (list.length - 1) / 2) * LANE_GAP)));
    });
  }

  /* ===== 走一支线 =====
     几套端口方案都试，按评分挑：交叉少 → 不重合 → 方案的先后（排在前面的方案优先，少一处交叉才值得换后面一套）→ 车道靠前 → 线短。
     每套方案里从少拐到多拐：拐弯少的那一档里有走得通的，就在这一档里挑。几套都走不通用通用正交寻路；
     仍然不通画虚线并在控制台提示 */
  function routeLink(link, ctx) {
    const own = [link.from.unit, link.to.unit];
    /* 先把名称占位当障碍走（v1.13）；全都走不通，按名称不算障碍再走一遍，穿过了名称记进 nameHits 并在控制台提示；
       仍然不通才画虚线兜底。
       网格寻路挪到最后关头（性能修复）：先把名称算不算障碍 × 首末段严不严格这四种组合的非网格走法都试完，
       只要有一支过得了避障的候选（带交叉、重合的也算，和 v1.12 一样：带交叉的非网格走法优先于网格寻路）就不上网格；
       四种组合下连一个候选都没有，才调通用正交寻路——先按名称算障碍，再按不算 */
    let best = walkPlans(link, ctx, own, true);
    if (!best) {
      best = walkPlans(link, ctx, own, false) || gridPlans(link, ctx, own, true) || gridPlans(link, ctx, own, false);
      const hits = best ? namesHitBy(best.pts, ctx.names, tailNames(link, best.plan, ctx.names)) : [];
      /* 一处都没穿过就不用记 nameHits；控制台提示挪到画出来的时候打（addFlowArrow），routeLink 两轮各走一遍会打两遍（v1.13） */
      if (best && hits.length) best.nameHits = hits;
    }
    if (!best) {
      /* 还是不通：不画成穿过卡片的样子，画虚线 */
      const plan = link.plans[0];
      const P0 = sidePoint(link.from, plan.exit[0], plan.exit[1], EXIT_GAP);
      const P1 = sidePoint(link.to, plan.entry[0], plan.entry[1], TIP_GAP);
      const nE = SIDE_OUT[plan.exit[0]];
      best = {
        pts: tidy(isHoriz(nE) ? [P0, [P1[0], P0[1]], P1] : [P0, [P0[0], P1[1]], P1]).pts,
        plan: plan, P0: P0, P1: P1, cross: 0, cost: 0, fallback: true,
      };
      console.warn('[画布] 连线走不通，已画成虚线：' + (link.from.num || '') + ' → ' + (link.to.num || '') + ' ' + (link.text || ''));
    }
    return best;
  }
  /* 把几套端口方案的非网格走法都试一遍。withNames：名称占位算不算障碍。
     先按「第一段 ≥ EXIT_RUN、最后一段 ≥ ENTRY_RUN」走（v1.13）：所有方案里都找不到不交叉、不重合的走法时才放宽，
     改成「原来那一档的干净走法里第一段、最后一段、到旁边并行线的间距三者里最小的那条」。段加长不能以多绕远为代价：
     严格那遍挑中的走法干净、又是排最前的那套方案、拐弯不超过 2 个时，放宽那遍翻不了盘，不跑这一遍（省时间）；
     挑中的走法拐了 3 个以上的弯、或干净走法排在有罚分的后面几套时，跑一遍放宽的比代价
     （拐弯、排位罚分 (pi + late) × PLAN_COST、长短都折在代价里，排位靠后的要先多付排位分，
     跨行线「底边 / 顶边那套 2～3 拐压过左右缘那套 1 拐」靠的就是它），放宽那遍更便宜才换，一样便宜用严格那条；
     严格那遍挑中的走法带交叉、重合时（不管它有没有干净走法），放宽那遍也要跑、也按代价比：
     放宽那遍有更便宜的干净走法换干净的，没有就更便宜才换它挑出的兜底（兜底的挑法见 tryPlan）；
     严格那遍连干净走法都没有时，放宽那遍有干净的就直接用（照旧不比代价），
     两边都没有干净走法，兜底比严格挑中的便宜才换，一样便宜用严格那条。
     网格寻路不在这里调（性能修复）：带交叉的非网格走法也优先于网格寻路，
     四种组合（见 routeLink）的非网格候选全都没有时才上网格 */
  function walkPlans(link, ctx, own, withNames) {
    const strict = walkOnce(link, ctx, own, withNames, false);
    if (!strict.best) return walkOnce(link, ctx, own, withNames, true).best;
    if (strict.clean) {
      /* 严格那遍挑中的走法本身就是干净的：排最前的那套方案、拐弯又不超过 2 个时，放宽那遍的干净走法
         得从靠后的方案里翻盘（先多付排位分），拐弯上占不到这么大的便宜，一般不会更便宜，不用比（省时间）；
         其余情形（拐了 3 个以上的弯、或干净走法排在后面几套）跑一遍放宽的比一比 */
      if (!strict.best.cross && !strict.best.overlap) {
        if (strict.best.pts.length - 2 <= 2 && strict.best.plan === link.plans[0]) return strict.best;
        const relaxed = walkOnce(link, ctx, own, withNames, true);
        if (relaxed.clean && relaxed.best.cost < strict.best.cost) return relaxed.best;
        return strict.best;
      }
      /* 严格那遍有干净走法、但挑中的是更便宜的带交叉、重合走法：放宽那遍照跑，
         更便宜的干净走法、更便宜的兜底都换，一样便宜（或更贵）用严格挑中的这条 */
      const relaxed = walkOnce(link, ctx, own, withNames, true);
      if (relaxed.best && relaxed.best.cost < strict.best.cost) return relaxed.best;
      if (relaxed.alt && relaxed.alt.cost < strict.best.cost) return relaxed.alt;
      return strict.best;
    }
    /* 严格那遍连一个干净走法都没有：放宽那遍有干净的就直接用；两边都没有，
       兜底比严格挑中的便宜才换（兜底的挑法见 walkOnce、tryPlan），一样便宜用严格这条 */
    const relaxed = walkOnce(link, ctx, own, withNames, true);
    if (relaxed.best) return relaxed.best;
    return relaxed.alt && relaxed.alt.cost < strict.best.cost ? relaxed.alt : strict.best;
  }
  /* 一遍：各套方案的非网格候选都试。relax：第一段、最后一段分别不到 EXIT_RUN / ENTRY_RUN 的收不收进来；
     saw 是这一遍的记账：clean 记「见没见到过干净的走法」，alt 记放宽那遍挑不出干净走法时的兜底
     （挑选规则见 tryPlan：同类候选里第一段、最后一段、到旁边并行线段的间距三者里最小的大者优先，跨类比代价），放宽与否按整个一遍算，不看最后挑中的那条。
     通用正交寻路不在这遍里兜底（性能修复）：见 routeLink、gridPlans */
  function walkOnce(link, ctx, own, withNames, relax) {
    let best = null;
    const saw = { clean: false, alt: null };
    for (let p = 0; p < link.plans.length; p += 1) {
      const got = tryPlan(link, link.plans[p], p, ctx, own, false, withNames, relax, saw);
      if (got && (!best || got.cost < best.cost)) best = got;
    }
    if (best) saw.clean = saw.clean || (!best.cross && !best.overlap);
    return { best: best, alt: saw.alt, clean: saw.clean };
  }
  /* 最后关头的通用正交寻路：四种组合的非网格走法连一个过得了避障的候选都没有时才到这里（性能修复）。
     几套端口方案按先后试，寻到一套就算数（和原来 walkOnce 里的网格兜底一样）。withNames：名称占位算不算障碍 */
  function gridPlans(link, ctx, own, withNames) {
    for (let p = 0; p < link.plans.length; p += 1) {
      const got = tryPlan(link, link.plans[p], p, ctx, own, true, withNames, false, null);
      if (got) return got;
    }
    return null;
  }
  /* pi 是这套方案排在第几位：越靠后加分越多。relax、saw 见 walkOnce */
  function tryPlan(link, plan, pi, ctx, own, useGrid, withNames, relax, saw) {
    const es = plan.exit[0];
    const rawOff = link.exit2 && es === link.exit2.side && plan.pair !== 'back' ? link.exit2.off : plan.exit[1];
    /* 名称占位算障碍的这一遍：出口、入口避开本卡的名称占位（第二个出口同样），放不下这套方案不可用；
       不算障碍的那一遍用原始的口（v1.13）——portPlans 里避不开而「删掉」的方案，这一遍还能找回来。
       同列上下正对的直线（straightOnly）是卡片的尾巴，口保持原位，允许穿过两端卡自己的名称占位 */
    const dodge = withNames && !plan.straightOnly;
    const exitOff = dodge ? dodgeName(link.from, es, rawOff) : rawOff;
    if (exitOff === null) return null;
    const entry = dodge ? dodgePort(link.to, plan.entry) : plan.entry;
    if (entry === null) return null;
    const P0 = sidePoint(link.from, es, exitOff, EXIT_GAP);
    const P1 = sidePoint(link.to, entry[0], entry[1], TIP_GAP);
    const nE = SIDE_OUT[es];
    /* 对着的两个口差着不到一小段（锚点挪过、两张卡宽高不同）：两个口取中间的位置，线仍是直的 */
    if (plan.pair === 'fwd' || plan.pair === 'back') {
      if (isHoriz(nE) && Math.abs(P1[1] - P0[1]) < MIN_SEG) P0[1] = P1[1] = (P0[1] + P1[1]) / 2;
      if (!isHoriz(nE) && Math.abs(P1[0] - P0[0]) < MIN_SEG) P0[0] = P1[0] = (P0[0] + P1[0]) / 2;
    }
    const aN = [-SIDE_OUT[plan.entry[0]][0], -SIDE_OUT[plan.entry[0]][1]];
    const guide = guideLines(link, plan, ctx);
    const names = withNames ? ctx.names : null;            /* 名称占位和画布内容一样是障碍；豁免的是同列直线的「尾巴」 */
    const exempt = tailNames(link, plan, ctx.names);
    let best = null;
    if (useGrid) {
      const pts = gridRoute(P0, nE, P1, aN, guide, own, link, ctx, names, exempt);
      if (pts) best = { pts: pts, plan: plan, P0: P0, P1: P1, cross: 0, cost: 0 };
    } else {
      /* 拐弯少的那一档里有不交叉、不重合的走法就只在这一档里挑；这一档非要交叉（或重合）不可时，多拐几档但不交叉的走法也拿出来比。
         出口出来、进目标之前只要要拐弯，第一段至少 EXIT_RUN、最后一段至少 ENTRY_RUN（v1.13；直线不受影响）：不到的候选先不要，
         严、宽两遍什么时候各跑一遍由 walkPlans 定，放宽的这一档里按「第一段、最后一段、到旁边并行线段的间距三者里最小」大的优先 */
      const groups = shapeCandidates(P0, nE, P1, aN, guide.xs, guide.ys);
      const firstRun = (c) => Math.abs(c.pts[1][0] - c.pts[0][0]) + Math.abs(c.pts[1][1] - c.pts[0][1]);
      const lastRun = (c) => {
        const p = c.pts[c.pts.length - 1];
        const q = c.pts[c.pts.length - 2];
        return Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]);
      };
      const others = relax ? parallelOthers(P0, P1, link, ctx) : null;      /* 放宽才需要：一套方案把「旁边线」挑一遍 */
      groups.slice(0, plan.straightOnly ? 1 : groups.length).some((group) => {
        group.forEach((c) => {
          if (!relax && c.bends > 0 && (firstRun(c) < EXIT_RUN - 0.5 || lastRun(c) < ENTRY_RUN - 0.5)) return;
          if (!pathClear(c.pts, ctx.units, own, names, exempt)) return;
          const cross = countCross(c.pts, link, ctx);
          const overlap = countOverlap(c.pts, P0, P1, link, ctx);
          const clean = !cross && !overlap;
          const cost = cross * CROSS_COST + overlap * OVERLAP_COST + c.bends * BEND_COST + (pi + (plan.late || 0)) * PLAN_COST + c.pen + c.len;
          if (clean && saw) saw.clean = true;
          if (relax) {
            const run = Math.min(firstRun(c), lastRun(c), nearParallelGap(c.pts, others));
            /* 放宽：有干净的走法只挑干净的，第一段、最后一段、到旁边并行线段的间距三者里最小的大者优先（一样按原来的代价）；
               没有干净走法时记一条兜底（saw.alt，见 walkPlans）：同一套方案、同样拐弯、
               同样交叉数、同样重合数的候选算同一类，同类的三者里最小的大者优先（一样按代价）；
               不同类的按代价比——一次重合的代价是一次交叉的八倍（OVERLAP_COST 对 CROSS_COST），
               交叉、重合的总数少不代表代价低（一处重合比两处交叉贵） */
            if (clean) {
              if (!best || run > best.run + 0.5 || (Math.abs(run - best.run) <= 0.5 && cost < best.cost)) {
                best = { pts: c.pts, plan: plan, P0: P0, P1: P1, cross: cross, overlap: overlap, cost: cost, run: run };
              }
            } else if (saw && (!saw.alt
              || (saw.alt.plan !== plan || saw.alt.cross !== cross
                || saw.alt.overlap !== overlap || saw.alt.bends !== c.bends
                ? cost < saw.alt.cost
                : run > saw.alt.run + 0.5 || (Math.abs(run - saw.alt.run) <= 0.5 && cost < saw.alt.cost)))) {
              saw.alt = { pts: c.pts, plan: plan, P0: P0, P1: P1, cross: cross, overlap: overlap, cost: cost, run: run, bends: c.bends };
            }
          } else if (!best || cost < best.cost) {
            best = { pts: c.pts, plan: plan, P0: P0, P1: P1, cross: cross, overlap: overlap, cost: cost };
          }
        });
        return !!best && !best.cross && !best.overlap;
      });
    }
    return best;
  }
  /* 这条折线和已经走好的线一共有几处交叉 */
  function countCross(pts, link, ctx) {
    let n = 0;
    ctx.done.forEach((other) => { if (other !== link && other.route) n += crossingsWith(pts, other.route); });
    return n;
  }
  /* 这条折线和已经走好的、不相连的线（不共用出口、入口）重合了几段：重合比交叉更糟，读不出是哪条线 */
  function countOverlap(pts, P0, P1, link, ctx) {
    let n = 0;
    ctx.done.forEach((other) => {
      if (other === link || !other.route) return;
      if (nearPt(P0, other.route.P0, 2) || nearPt(P1, other.route.P1, 2)) return;    /* 相连的线（共用出口或入口）可以汇合 */
      n += sharedRuns(pts, other.route.pts).filter((run) => run.hi - run.lo > 1).length;
    });
    return n;
  }
  /* 放宽遍用：把「不算画在一起」的已走好的线挑出来（起点、终点都相同的不算——判定和 placeArrowLabel 里的 strokes 一致，
     那几支会并成干线，文字挨着排），每条的外接盒和描好的段（{ h, at, lo, hi }）缓存在 route 上，一套方案只挑一遍 */
  const gapSegs = new WeakMap();
  function parallelOthers(P0, P1, link, ctx) {
    const out = [];
    const done = ctx.done;
    for (let s = 0; s < done.length; s += 1) {
      const other = done[s];
      if (other === link || !other.route) continue;
      if (nearPt(other.route.P0, P0, 2) && nearPt(other.route.P1, P1, 2)) continue;    /* 画在一起的线（共用两口）不算 */
      let got = gapSegs.get(other.route);
      if (!got) {
        const line = other.route.pts;
        let x0 = line[0][0], x1 = x0, y0 = line[0][1], y1 = y0;
        for (let j = 1; j < line.length; j += 1) {
          if (line[j][0] < x0) x0 = line[j][0]; else if (line[j][0] > x1) x1 = line[j][0];
          if (line[j][1] < y0) y0 = line[j][1]; else if (line[j][1] > y1) y1 = line[j][1];
        }
        const segs = [];
        for (let j = 0; j + 1 < line.length; j += 1) {
          const c = line[j];
          const d = line[j + 1];
          const h = c[1] === d[1];
          segs.push({ h: h, at: h ? c[1] : c[0], lo: h ? Math.min(c[0], d[0]) : Math.min(c[1], d[1]), hi: h ? Math.max(c[0], d[0]) : Math.max(c[1], d[1]) });
        }
        got = { x0: x0, x1: x1, y0: y0, y1: y1, segs: segs };
        gapSegs.set(other.route, got);
      }
      out.push(got);
    }
    return out;
  }
  /* 放宽遍用：这条候选折线到「旁边并行线段」的最近距离。others 是 parallelOthers 挑好的已走好的线；
     只和方向相同的段（都是竖的或都是横的）比，取垂直方向上的间距；只统计两者在延伸方向上有重叠、并且间距小于 EXIT_RUN 的；
     外接盒不搭界的线先挡掉（和 bboxApart 一个口径）。几乎重合（间距 3px 内）的不算——那是共线共用的干线，另有规则。
     没有这样的并行线段时按 EXIT_RUN 算，等于不起作用 */
  function nearParallelGap(pts, others) {
    let best = EXIT_RUN;
    let ax0 = pts[0][0], ax1 = ax0, ay0 = pts[0][1], ay1 = ay0;
    for (let i = 1; i < pts.length; i += 1) {
      if (pts[i][0] < ax0) ax0 = pts[i][0]; else if (pts[i][0] > ax1) ax1 = pts[i][0];
      if (pts[i][1] < ay0) ay0 = pts[i][1]; else if (pts[i][1] > ay1) ay1 = pts[i][1];
    }
    for (let s = 0; s < others.length; s += 1) {
      const o = others[s];
      if (ax1 < o.x0 || o.x1 < ax0 || ay1 < o.y0 || o.y1 < ay0) continue;
      const segs = o.segs;
      for (let i = 0; i + 1 < pts.length; i += 1) {
        const a = pts[i];
        const b = pts[i + 1];
        const h = a[1] === b[1];
        const at = h ? a[1] : a[0];
        const lo = h ? Math.min(a[0], b[0]) : Math.min(a[1], b[1]);
        const hi = h ? Math.max(a[0], b[0]) : Math.max(a[1], b[1]);
        for (let j = 0; j < segs.length; j += 1) {
          const t = segs[j];
          if (t.h !== h) continue;
          const gap = Math.abs(at - t.at);
          if (gap >= best || gap >= EXIT_RUN || gap <= 3) continue;
          if (Math.min(hi, t.hi) - Math.max(lo, t.lo) > 0) best = gap;
        }
      }
    }
    return best;
  }

  /* 全部线的交叉数，加上和不相连的线重合的段数（重合按 OVERLAP_COST 折成交叉数） */
  function totalTrouble(links) {
    let n = 0;
    for (let i = 0; i < links.length; i += 1) {
      for (let j = i + 1; j < links.length; j += 1) {
        const a = links[i].route;
        const b = links[j].route;
        n += crossingsWith(a.pts, b);
        if (!nearPt(a.P0, b.P0, 2) && !nearPt(a.P1, b.P1, 2)) n += sharedRuns(a.pts, b.pts).filter((run) => run.hi - run.lo > 1).length * OVERLAP_COST / CROSS_COST;
      }
    }
    return n;
  }

  /* 第二个出口：从正中出来、头一下就拐向某个半区的那几支线，如果和进这个半区的线交叉了，或者一出门口就压在进正中的直线上，
     就改从那条线的外侧（再让开 80px）出来；改过以后全部线的交叉、重合确实少了才采用。每条边最多两个出口，所以只在这种情况下开 */
  function secondExits(links, ctx) {
    const groups = new Map();                  /* 卡｜边｜半区 → 从正中出、拐向这个半区的线 */
    const inbound = new Map();                 /* 卡｜边｜半区 → 进这个半区的线 */
    const addIn = (key, link) => {
      if (!inbound.has(key)) inbound.set(key, []);
      inbound.get(key).push(link);
    };
    links.forEach((link) => {
      const r = link.route;
      if (!r) return;
      const inHalf = Math.sign(r.plan.entry[1]);
      /* 进正中的是对齐的直线：正中是两个半区的分界，哪半区的线从正中出来都会先压在它上面 */
      (inHalf ? [inHalf] : [-1, 1]).forEach((h) => addIn(link.to.specIdx + '|' + r.plan.entry[0] + '|' + h, link));
      if (r.plan.pair === 'back' || r.pts.length < 3) return;
      const a = r.pts[1];
      const b = r.pts[2];
      const half = a[1] === b[1] ? (b[0] > a[0] ? 1 : -1) : (b[1] > a[1] ? 1 : -1);   /* 头一下拐向哪半区 */
      const key = link.from.specIdx + '|' + r.plan.exit[0] + '|' + half;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(link);
    });
    groups.forEach((members, key) => {
      const incoming = inbound.get(key) || [];
      const parts = key.split('|');
      members.forEach((link) => {
        const clashes = (inc) => inc !== link && (crossingsWith(link.route.pts, inc.route) > 0
          || sharedRuns(link.route.pts, inc.route.pts).some((run) => run.hi - run.lo > 1));
        if (!incoming.some(clashes)) return;
        const before = link.route;
        const n0 = totalTrouble(links);
        link.exit2 = { side: parts[1], off: Number(parts[2]) * PORT_OFF2 };
        const after = routeLink(link, ctx);
        link.route = after;
        if (after.fallback || totalTrouble(links) >= n0) {
          link.route = before;
          link.exit2 = null;
        }
      });
    });
  }

  /* 在其余线都不动的前提下把这一支重走一遍：全部线的交叉、重合（见 totalTrouble）确实少了，或者原来走不通现在走通了，才换 */
  function reroute(link, ctx) {
    const before = link.route;
    const n0 = totalTrouble(ctx.done);
    link.route = routeLink(link, Object.assign({}, ctx, { done: ctx.done.filter((other) => other !== link) }));
    if (!before.fallback && (link.route.fallback || totalTrouble(ctx.done) >= n0)) link.route = before;
  }

  /* 通用正交寻路：网格线取卡片四周留好安全距离的位置，加上通道、走廊里的车道。拐一次弯按 300px 计，
     压到一条已经走好的线按 1500px 计。只在四种组合的非网格走法都走不通时才用（见 gridPlans）。
     出来那一小段先按 EXIT_RUN 试（v1.13），寻不到路再按原来的 40；进去的那一小段不变 */
  function gridRoute(P0, nE, P1, aN, guide, own, link, ctx, names, exempt) {
    return gridSearch(P0, nE, P1, aN, guide, own, link, ctx, names, exempt, EXIT_RUN + EXIT_GAP)
      || gridSearch(P0, nE, P1, aN, guide, own, link, ctx, names, exempt, 40);
  }
  function gridSearch(P0, nE, P1, aN, guide, own, link, ctx, names, exempt, stub) {
    const S = [P0[0] + nE[0] * stub, P0[1] + nE[1] * stub];      /* 出来的那一小段先走完 */
    const G = [P1[0] + aN[0] * 40, P1[1] + aN[1] * 40];          /* 找到这儿，再走进去那一小段 */
    const gx = [S[0], G[0]];
    const gy = [S[1], G[1]];
    ctx.units.forEach((u) => {
      gx.push(u.x - ARROW_CLEAR - 6, u.x + u.w + ARROW_CLEAR + 6);
      gy.push(u.y - ARROW_CLEAR - 6, u.y + u.h + ARROW_CLEAR + 6);
    });
    (names || []).forEach((r) => {                               /* 名称占位的边也进网格（豁免的「尾巴」不列） */
      if (!r || (exempt && exempt.indexOf(r) >= 0)) return;
      gx.push(r.x - ARROW_CLEAR - 6, r.x + r.w + ARROW_CLEAR + 6);
      gy.push(r.y - ARROW_CLEAR - 6, r.y + r.h + ARROW_CLEAR + 6);
    });
    guide.xs.forEach((l) => gx.push(l.v));
    guide.ys.forEach((l) => gy.push(l.v));
    const span = Math.max(Math.abs(S[0] - G[0]), Math.abs(S[1] - G[1]), 400) / 2 + LANE_EDGE * 4;
    const uniq = (arr, lo, hi) => arr.filter((v, i) => v >= lo && v <= hi && arr.indexOf(v) === i).sort((p, q) => p - q);
    const X = uniq(gx, Math.min(S[0], G[0]) - span, Math.max(S[0], G[0]) + span);
    const Y = uniq(gy, Math.min(S[1], G[1]) - span, Math.max(S[1], G[1]) + span);
    const si = X.indexOf(S[0]);
    const sj = Y.indexOf(S[1]);
    const gi = X.indexOf(G[0]);
    const gj = Y.indexOf(G[1]);
    if (si < 0 || sj < 0 || gi < 0 || gj < 0) return null;
    const NX = X.length;
    const key = (x, y, d) => (y * NX + x) * 5 + d + 1;
    const passMemo = new Map();
    const passable = (x, y, dx, dy) => {           /* 相邻两条网格线之间这一段走不走得通 */
      const k = x + ',' + y + ',' + dx + ',' + dy;
      if (passMemo.has(k)) return passMemo.get(k);
      const a = [X[x], Y[y]];
      const b = [X[x + dx], Y[y + dy]];
      let ok = true;
      for (let i = 0; i < ctx.units.length && ok; i += 1) ok = !lineHitsRect(a, b, ctx.units[i], ARROW_CLEAR);
      for (let i = 0; names && i < names.length && ok; i += 1) {
        const r = names[i];
        if (r && !(exempt && exempt.indexOf(r) >= 0)) ok = !lineHitsRect(a, b, r, ARROW_CLEAR);
      }
      passMemo.set(k, ok);
      return ok;
    };
    const heap = [];
    const push = (item) => {                       /* 小顶堆：按「已走 + 估计还剩」排序 */
      heap.push(item);
      let i = heap.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heap[p][0] <= heap[i][0]) break;
        [heap[p], heap[i]] = [heap[i], heap[p]];
        i = p;
      }
    };
    const pop = () => {
      const top = heap[0];
      const last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        let i = 0;
        for (;;) {
          const l = i * 2 + 1;
          const r = l + 1;
          let m = i;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
          if (m === i) break;
          [heap[m], heap[i]] = [heap[i], heap[m]];
          i = m;
        }
      }
      return top;
    };
    const h = (x, y) => Math.abs(X[x] - G[0]) + Math.abs(Y[y] - G[1]);
    const best = new Map();
    const from = new Map();
    const posOf = new Map();
    const start = key(si, sj, -1);
    posOf.set(start, [si, sj]);
    push([h(si, sj), start, si, sj, -1, 0]);
    let goal = null;
    const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    while (heap.length) {
      const top = pop();
      const k = top[1];
      const x = top[2];
      const y = top[3];
      const g = top[5];
      if ((best.has(k) ? best.get(k) : Infinity) < g) continue;
      if (x === gi && y === gj) { goal = k; break; }
      DIRS.forEach(([dx, dy], d) => {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= X.length || ny >= Y.length || !passable(x, y, dx, dy)) return;
        const nk = key(nx, ny, d);
        let cross = 0;
        ctx.done.forEach((other) => {
          if (other !== link && other.route) cross += crossingsWith([[X[x], Y[y]], [X[nx], Y[ny]]], other.route);
        });
        const ng = g + Math.abs(X[nx] - X[x]) + Math.abs(Y[ny] - Y[y]) + (top[4] === -1 || top[4] === d ? 0 : 300) + cross * 1500;
        if (ng >= (best.has(nk) ? best.get(nk) : Infinity)) return;
        best.set(nk, ng);
        from.set(nk, k);
        posOf.set(nk, [nx, ny]);
        push([ng + h(nx, ny), nk, nx, ny, d, ng]);
      });
    }
    if (!goal) return null;
    const path = [];
    for (let k = goal; k !== undefined; k = from.get(k)) path.unshift(posOf.get(k).slice());
    const pts = tidy([P0].concat(path, [P1])).pts;
    return pathClear(pts, ctx.units, own, names, exempt) && !countOverlap(pts, P0, P1, link, ctx) ? pts : null;
  }

  /* ===== 归并：汇到同一个入口的线尽早并成一条干线（v1.13）=====
     几支线汇到同一张卡的同一个人口时，各自在走廊里占一条车道、并排走到入口前才叠到一起：这里把后走的支线
     贴到先走的线上——两支之间有同方向、共线平行的段（横对横、竖对竖），沿线重叠够长（≥ MERGE_RUN）就并：
     贴的那段挪到对方的车道上（前一段顺着原来的方向伸长或缩短，缩短后剩下的长度要够），
     从重叠开始的地方起逐点改成对方的点，一直到箭头尖。
     并出来的折线要过 tidy、每段 ≥ MIN_SEG、避得开画布内容和名称占位、不新增交叉、不和不相连的线重合，
     和对方共线 ≥ MERGE_RUN 才算并上；可行的配对里选共用最长的（并列取横向偏移最小的）。
     出口也相同的（同一张卡引出的）不并、虚线兜底的不并、既不同源也不同目标的不并。
     只改 pts（记进 route.merge），不再重走线；交汇处的圆点、圆环由 markMeetings 照常标 */
  function mergeSameEntry(lines, ctx) {
    const MERGE_RUN = 160;                     /* 并线要满足：沿线方向重叠（并好后共线）至少这么长 */
    const groups = [];                         /* 按入口分组：P1 相距 2px 以内算同一个口 */
    lines.forEach((link) => {
      if (link.route.fallback) return;
      const g = groups.find((grp) => nearPt(grp.p1, link.route.P1, 2));
      if (g) g.links.push(link);
      else groups.push({ p1: link.route.P1.slice(), links: [link] });
    });
    groups.forEach((grp) => {
      if (grp.links.length < 2) return;
      const members = grp.links.slice().sort((p, q) => p.rank - q.rank || p.idx - q.idx);
      const done = [members[0]];               /* 先走的是干线；后面的每支不管并没并成，都算「已经处理过的」 */
      members.slice(1).forEach((link) => {
        const mine = link.route.pts;
        const tipL = mine[mine.length - 1];
        let best = null;
        done.forEach((trunk) => {
          if (nearPt(link.route.P0, trunk.route.P0, 2)) return;            /* 出口也相同：同一张卡引出的，不并 */
          if (link.from !== trunk.from && link.to !== trunk.to) return;    /* 既不同源也不同目标的永远不并 */
          const theirs = trunk.route.pts;
          const tipT = theirs[theirs.length - 1];
          /* 试这支的第 s 段（s ≥ 1，前一段还在）贴到对方第 t 段的车道上 */
          for (let s = 1; s + 1 < mine.length; s += 1) {
            const a = mine[s];
            const b = mine[s + 1];
            const h = a[1] === b[1];
            const k = h ? 0 : 1;               /* 沿线方向的坐标 */
            const m = h ? 1 : 0;               /* 车道所在的坐标 */
            const dL = Math.sign(b[k] - a[k]);
            if (!dL) continue;
            for (let t = 0; t + 1 < theirs.length; t += 1) {
              const c = theirs[t];
              const d = theirs[t + 1];
              if ((c[1] === d[1]) !== h) continue;                         /* 横对横、竖对竖 */
              const dT = Math.sign(d[k] - c[k]);
              if (dT !== dL) continue;                                     /* 同方向走 */
              if ((tipL[k] - a[k]) * dL <= 0 || (tipT[k] - c[k]) * dT <= 0) continue;    /* 都朝着箭头尖走 */
              const lo = Math.max(Math.min(a[k], b[k]), Math.min(c[k], d[k]));
              const hi = Math.min(Math.max(a[k], b[k]), Math.max(c[k], d[k]));
              if (hi - lo < MERGE_RUN) continue;                           /* 沿线重叠不够长 */
              const prev = mine[s - 1];
              if (prev[k] !== a[k]) continue;                              /* 前一段得和这段垂直 */
              const dPrev = Math.sign(a[m] - prev[m]);
              const prevLen = (c[m] - prev[m]) * dPrev;                    /* 挪到对方车道后前一段的长度 */
              /* 挪过去的点要在前一段的前方（只能顺着原来的方向伸到对方的车道上）；
                 出口出来的第一段要保持 EXIT_RUN，其余段缩短后剩下的至少 MIN_SEG */
              if (!dPrev || prevLen < (s === 1 ? EXIT_RUN : MIN_SEG)) continue;
              /* 交汇点：顺着走的方向刚进入重叠的地方。从这儿起逐点改成对方的点，一直到箭头尖 */
              const at = dL > 0 ? lo : hi;
              const moved = h ? [a[0], c[1]] : [c[0], a[1]];
              const joint = h ? [at, c[1]] : [c[0], at];
              const joined = tidy(mine.slice(0, s).concat([moved], [joint], theirs.slice(t + 1))).pts;
              /* 并出来的折线要过得了这些检查，有一项不行就不并这一对 */
              let ok = true;
              for (let i = 0; ok && i + 1 < joined.length; i += 1) {
                ok = Math.abs(joined[i + 1][0] - joined[i][0]) + Math.abs(joined[i + 1][1] - joined[i][1]) >= MIN_SEG;
              }
              if (ok) ok = pathClear(joined, ctx.units, [link.from.unit, link.to.unit], ctx.names, tailNames(link, link.route.plan, ctx.names));
              if (ok) ok = countCross(joined, link, ctx) <= countCross(mine, link, ctx);    /* 不新增交叉 */
              if (ok) ok = !countOverlap(joined, link.route.P0, link.route.P1, link, ctx);  /* 不和不相连的线重合 */
              const shared = ok ? sharedRuns(joined, theirs).reduce((mx, r) => Math.max(mx, r.hi - r.lo), 0) : 0;
              if (ok && shared < MERGE_RUN) ok = false;                    /* 和对方共线要够长 */
              if (!ok) continue;
              /* 可行的配对里选共用最长的（并列取横向偏移最小的） */
              const off = Math.abs(c[m] - a[m]);
              if (!best || shared > best.shared + 0.5 || (Math.abs(shared - best.shared) <= 0.5 && off < best.off)) {
                best = { pts: joined, into: trunk.idx, at: joint, shared: shared, off: off };
              }
            }
          }
        });
        if (best) {
          link.route.pts = best.pts;
          link.route.merge = { into: best.into, at: [round2(best.at[0]), round2(best.at[1])] };
        }
        done.push(link);
      });
    });
  }

  /* ===== 标交汇点 =====
     相连：两条线共线重叠（共用出口、入口或一段线）。重叠段的一头，一支拐走或到头、另一支接着直走，
     或者两支从这里拐向不同的方向，就是一个相连点：两线画实心圆点，三线及以上画空心圆环，画在排在最前面的那条线上。
     交叉：不相连的线相交。每一处交叉里排在最前面的那条线直走，其余的线在这里让路——画跨线弧；
     三线以上交叉、同一条线上挨着的交叉、压在转角或紧挨出口的改成断口。排在前面 = 主线在前、先写的在前 */
  function markMeetings(lines) {
    const joints = [];
    const addJoint = (p, a, b) => {
      const got = joints.find((j) => nearPt(j.p, p, 3));
      if (got) [a, b].forEach((l) => { if (!got.lines.includes(l)) got.lines.push(l); });
      else joints.push({ p: [round2(p[0]), round2(p[1])], lines: [a, b] });
    };
    const turnAt = (pts, p, run) => {              /* 经过 p 的、不在这条重叠线上的那一段朝哪边走 */
      for (let i = 0; i + 1 < pts.length; i += 1) {
        const a = pts[i];
        const b = pts[i + 1];
        if (!nearPt(a, p, 0.5) && !nearPt(b, p, 0.5)) continue;
        if ((a[1] === b[1]) === run.h && Math.abs(a[run.h ? 1 : 0] - run.at) <= 0.5) continue;
        return b[0] !== a[0] ? (b[0] > a[0] ? 'r' : 'l') : (b[1] > a[1] ? 'd' : 'u');
      }
      return '';
    };
    for (let i = 0; i < lines.length; i += 1) {
      for (let j = i + 1; j < lines.length; j += 1) {
        const a = lines[i];
        const b = lines[j];
        sharedRuns(a.route.pts, b.route.pts).forEach((run) => {
          [run.lo, run.hi].forEach((end) => {
            const p = run.h ? [end, run.at] : [run.at, end];
            const straightA = extendsBeyond(a.route.pts, run, end);
            const straightB = extendsBeyond(b.route.pts, run, end);
            const ta = turnAt(a.route.pts, p, run);
            const tb = turnAt(b.route.pts, p, run);
            /* 一支直走、一支拐走：分叉或汇合。两支都在这里拐、拐向不同的方向：从这里分开 */
            if (straightA !== straightB || (!straightA && ta && tb && ta !== tb)) addJoint(p, a, b);
          });
        });
      }
    }
    const marks = [];
    joints.forEach((j) => {
      const many = j.lines.length >= 3;
      marks.push({ p: j.p, kind: many ? 'ring' : 'dot', r: many ? RING_R : ARROW_DOT, owner: j.lines.slice().sort((p, q) => p.rank - q.rank)[0] });
      /* 相连点上的转角保持直角，两条线才分得开 */
      j.lines.forEach((l) => {
        l.route.pts.forEach((v, i) => { if (i > 0 && i + 1 < l.route.pts.length && nearPt(v, j.p, 0.5)) l.sharp[i] = true; });
      });
    });
    const meets = [];
    for (let i = 0; i < lines.length; i += 1) {
      for (let j = i + 1; j < lines.length; j += 1) {
        const pa = lines[i].route.pts;
        const pb = lines[j].route.pts;
        const runs = sharedRuns(pa, pb);
        for (let s = 0; s + 1 < pa.length; s += 1) {
          for (let u = 0; u + 1 < pb.length; u += 1) {
            const p = segCross(pa[s], pa[s + 1], pb[u], pb[u + 1]);
            if (!p || (!segInside(p, pa[s], pa[s + 1]) && !segInside(p, pb[u], pb[u + 1]))) continue;
            if (runs.some((run) => onRun(p, run)) || joints.some((jn) => nearPt(jn.p, p, 3))) continue;
            const got = meets.find((m) => nearPt(m.p, p, 2));
            if (got) [lines[i], lines[j]].forEach((l) => { if (!got.lines.includes(l)) got.lines.push(l); });
            else meets.push({ p: [round2(p[0]), round2(p[1])], lines: [lines[i], lines[j]] });
          }
        }
      }
    }
    meets.forEach((m) => {
      marks.push({ p: m.p, kind: 'cross', r: HOP_R });          /* 文字要躲开的地方，不另画标记 */
      m.lines.slice().sort((p, q) => p.rank - q.rank).slice(1).forEach((l) => {
        const ev = eventAt(l, m.p);
        if (ev) { ev.many = m.lines.length >= 3; l.events.push(ev); }
      });
    });
    lines.forEach((l) => {
      l.events.forEach((ev) => {
        ev.hop = !ev.many;
        if (l.events.some((other) => other !== ev && nearPt(other.p, ev.p, HOP_R * 3))) ev.hop = false;              /* 挨着的交叉 */
        l.route.pts.forEach((v, i) => {
          if (i === 0 && nearPt(v, ev.p, ARROW_CORNER + 6)) ev.hop = false;                                    /* 紧挨着出口的那一小段 */
          if (i > 0 && i + 1 < l.route.pts.length && nearPt(v, ev.p, ARROW_CORNER + HOP_R)) ev.hop = false;      /* 转角上 */
        });
      });
    });
    return marks;
  }
  /* 重叠段的这一头是不是落在某一段的中间：这条线在这里接着直走 */
  function extendsBeyond(pts, run, end) {
    const k = run.h ? 1 : 0;
    const m = run.h ? 0 : 1;
    for (let i = 0; i + 1 < pts.length; i += 1) {
      const a = pts[i];
      const b = pts[i + 1];
      if ((a[1] === b[1]) !== run.h || Math.abs(a[k] - run.at) > 0.5) continue;
      if (end > Math.min(a[m], b[m]) + 1 && end < Math.max(a[m], b[m]) - 1) return true;
    }
    return false;
  }
  /* 交叉点 p 落在这支线的第几段、离这段起点多远。紧挨着箭头尖的不用标（箭头尖盖在上面），返回 null */
  function eventAt(link, p) {
    const pts = link.route.pts;
    if (nearPt(p, pts[pts.length - 1], 16)) return null;
    for (let i = 0; i + 1 < pts.length; i += 1) {
      const a = pts[i];
      const b = pts[i + 1];
      const on = a[1] === b[1]
        ? Math.abs(p[1] - a[1]) <= 0.5 && p[0] >= Math.min(a[0], b[0]) - 0.5 && p[0] <= Math.max(a[0], b[0]) + 0.5
        : Math.abs(p[0] - a[0]) <= 0.5 && p[1] >= Math.min(a[1], b[1]) - 0.5 && p[1] <= Math.max(a[1], b[1]) + 0.5;
      if (on) return { i: i, t: Math.abs(p[0] - a[0]) + Math.abs(p[1] - a[1]), p: p, hop: true, many: false };
    }
    return null;
  }
  /* 折线 → 路径（实时画布、导出图片、导出 HTML 画布画的是同一条）。普通转角用圆弧，半径不超过相邻两段的一半，
     紧挨着交叉标记的转角把半径收小，给跨线弧、断口让出位置；相连点上的转角保持直角，两条线才分得开。
     events 按段分好，是这条线让路的交叉：画跨线弧（从行进方向的左侧跨过去）或断口 */
  function arrowPath(pts, sharp, events) {
    const segLen = (i) => Math.abs(pts[i + 1][0] - pts[i][0]) + Math.abs(pts[i + 1][1] - pts[i][1]);
    const room = (ev) => (ev.hop ? HOP_R : GAP_HALF) + 2;       /* 一个标记连头带尾要占的长度的一半 */
    const rad = pts.map((p, i) => (i === 0 || i + 1 === pts.length || sharp[i]) ? 0 : Math.min(ARROW_CORNER, segLen(i - 1) / 2, segLen(i) / 2));
    for (let i = 0; i + 1 < pts.length; i += 1) {
      const list = (events[i] || []).slice().sort((p, q) => p.t - q.t);
      events[i] = list;
      if (!list.length) continue;
      rad[i] = Math.max(0, Math.min(rad[i], list[0].t - room(list[0])));
      rad[i + 1] = Math.max(0, Math.min(rad[i + 1], segLen(i) - list[list.length - 1].t - room(list[list.length - 1])));
    }
    const P = (q) => round2(q[0]) + ' ' + round2(q[1]);
    let d = '';
    let pen = false;                           /* 当前有没有落笔：断口之后要重新 M */
    for (let i = 0; i + 1 < pts.length; i += 1) {
      const a = pts[i];
      const b = pts[i + 1];
      const len = segLen(i);
      if (len < 0.01) continue;
      const u = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      const at = (t) => [a[0] + u[0] * t, a[1] + u[1] * t];
      let t = rad[i];                                        /* 这一段从哪儿开始画：开头是上一个转角的圆弧 */
      const stop = len - rad[i + 1];                         /* 画到哪儿：结尾是下一个转角的圆弧 */
      const resume = () => { if (!pen) { d += ' M' + P(at(t)); pen = true; } };   /* 没落笔就从这儿起笔 */
      const lineTo = (q) => { resume(); d += ' L' + P(q); };
      resume();
      events[i].forEach((ev) => {
        const before = ev.t - t;                 /* 这个标记前面还有多长 */
        const after = stop - ev.t;               /* 后面还有多长 */
        if (ev.hop && before >= HOP_R + 2 && after >= HOP_R + 2) {           /* 跨线弧：从行进方向的左侧跨过去 */
          lineTo(at(ev.t - HOP_R));
          d += ` A${HOP_R} ${HOP_R} 0 0 1 ${P(at(ev.t + HOP_R))}`;
          t = ev.t + HOP_R;
        } else if (before >= GAP_HALF + 2 && after >= GAP_HALF + 2) {        /* 断口 */
          lineTo(at(ev.t - GAP_HALF));
          pen = false;
          t = ev.t + GAP_HALF;
        }
        /* 两个标记挨得太近、摆不下的那个不标 */
      });
      lineTo(at(stop));
      if (i + 2 < pts.length) {
        const c = pts[i + 1];
        const e = pts[i + 2];
        const r = rad[i + 1];
        if (r) {
          const l2 = segLen(i + 1);
          d += ` Q${P(c)} ${P([c[0] + (e[0] - c[0]) / l2 * r, c[1] + (e[1] - c[1]) / l2 * r])}`;
        } else d += ' L' + P(c);
      }
    }
    return d;
  }

  /* ===== 文字 ===== */
  /* 每一小段线周围的空间：半宽 LABEL_HALF 的长条。文字只能待在自己的空间里 */
  function labelBands(pts) {
    return pts.slice(0, -1).map((p, i) => {
      const q = pts[i + 1];
      return { x: Math.min(p[0], q[0]) - LABEL_HALF, y: Math.min(p[1], q[1]) - LABEL_HALF, w: Math.abs(q[0] - p[0]) + LABEL_HALF * 2, h: Math.abs(q[1] - p[1]) + LABEL_HALF * 2 };
    });
  }
  /* 文字的禁区一：这支线的空间和别的线的空间重叠的部分。两条线离得近的地方都在这里，文字放进去分不清属于哪条 */
  function labelForbidden(link, lines) {
    const mine = labelBands(link.route.pts);
    const out = [];
    lines.forEach((other) => {
      if (other === link) return;
      /* 和这支线从同一个口出、进同一个口的（一对卡之间同方向的两支）：画在一起，文字挨着排，互不算禁区 */
      if (nearPt(other.route.P0, link.route.P0, 2) && nearPt(other.route.P1, link.route.P1, 2)) return;
      if (!other.bands) other.bands = labelBands(other.route.pts);
      other.bands.forEach((b) => {
        mine.forEach((a) => {
          const hit = { x: Math.max(a.x, b.x), y: Math.max(a.y, b.y) };
          hit.w = Math.min(a.x + a.w, b.x + b.w) - hit.x;
          hit.h = Math.min(a.y + a.h, b.y + b.h) - hit.y;
          if (hit.w > 0.5 && hit.h > 0.5) out.push(hit);
        });
      });
    });
    return out;
  }
  /* 竖排折成几列：每列不超过 maxH 高，各列的字数尽量齐 */
  function splitColumns(text, maxH) {
    const chars = Array.from(text);
    const per = Math.floor(maxH / ARROW_LABEL_LINE);
    if (per < 1) return null;
    const cols = Math.ceil(chars.length / per);
    const base = Math.floor(chars.length / cols);
    const extra = chars.length % cols;
    const out = [];
    let i = 0;
    for (let c = 0; c < cols; c += 1) {
      const n = base + (c < extra ? 1 : 0);
      out.push(chars.slice(i, i + n).join(''));
      i += n;
    }
    return out;
  }
  /* 放文字。从箭头尖往回逐段找，贴着靠箭头尖的那一头，离箭头尖（或线段另一头）LABEL_ANCHOR；
     先上方（竖线先右侧），是禁区再下方（左侧）；一行放得下就不折，两头都碰到禁区或线段两头才开始折行（竖排折成几列）；
     箭头尖那一头两侧都不行时沿这段线往回挪。禁区：画布内容、和别的线的空间重叠处、别的线的线身、交汇点、已放好的文字。
     都不行时退回箭头尖那一头、垫画布底色压在自己的线上 */
  function placeArrowLabel(link, ctx) {
    const text = link.text === undefined || link.text === null ? '' : String(link.text);
    const pts = link.route.pts;
    if (!text || pts.length < 2) return null;
    const chars = Array.from(text);
    const oneW = labelTextWidth(text) + 12;
    /* 别的线的线身也不能压（v1.13）：文字放上去会被别人的线穿过。禁区带（link.bad）只盖
       和别的线空间交叠的地方，文字挪出带子以后还可能正好停在别人的线上。
       和这支线同一对出入口的线除外（画在一起，文字挨着排，见 labelForbidden）。
       先把每条线的包盒和段矩形算好，挑位时先看包盒（多数候选一步就排掉） */
    const strokes = (ctx.done || []).filter((o) => o !== link && o.route
      && !(nearPt(o.route.P0, link.route.P0, 2) && nearPt(o.route.P1, link.route.P1, 2)))
      .map((o) => {
        const ps = o.route.pts;
        const bb = { x: Math.min.apply(null, ps.map((p) => p[0])), y: Math.min.apply(null, ps.map((p) => p[1])), w: 0, h: 0 };
        bb.w = Math.max.apply(null, ps.map((p) => p[0])) - bb.x;
        bb.h = Math.max.apply(null, ps.map((p) => p[1])) - bb.y;
        return {
          bb: bb,
          segs: ps.slice(0, -1).map((p, i) => ({ x: Math.min(p[0], ps[i + 1][0]), y: Math.min(p[1], ps[i + 1][1]), w: Math.abs(ps[i + 1][0] - p[0]), h: Math.abs(ps[i + 1][1] - p[1]) })),
        };
      });
    const clear = (b) => !ctx.units.some((u) => rectsHit(b, u, ARROW_LABEL_GAP))
      && !(ctx.names || []).some((u) => rectsHit(b, u, ARROW_LABEL_GAP))      /* 文字也不压名称占位（v1.13） */
      && !link.bad.some((r) => rectsHit(b, r, 2))
      && !strokes.some((st) => rectsHit(b, st.bb, 4) && st.segs.some((r) => rectsHit(b, r, 3)))   /* 不压别的线的线身（外扩 3px） */
      && !ctx.placed.some((p) => rectsHit(b, p, 8))
      && ctx.marks.every((m) => {
        const cx = Math.max(b.x, Math.min(m.p[0], b.x + b.w));
        const cy = Math.max(b.y, Math.min(m.p[1], b.y + b.h));
        return Math.hypot(m.p[0] - cx, m.p[1] - cy) >= m.r + 10;
      });
    let fallback = null;
    /* 贴着线的那一排在每一段、两侧都放不下时，向外再退一排（隔开一排的高度），最多退两排：
       从同一个口引出、画在一起的几支线，文字就这样挨着排 */
    for (let lvl = 0; lvl < 3; lvl += 1) {
      for (let i = pts.length - 2; i >= 0; i -= 1) {
        const p = pts[i];
        const q = pts[i + 1];
        const horizontal = p[1] === q[1];
        const toward = horizontal ? (q[0] > p[0] ? 1 : -1) : (q[1] > p[1] ? 1 : -1);       /* 指向箭头尖的方向 */
        const len = horizontal ? Math.abs(q[0] - p[0]) : Math.abs(q[1] - p[1]);
        const sides = horizontal ? [-1, 1] : [1, -1];                                       /* 横线先上方，竖线先右侧 */
        const slim = horizontal ? ARROW_LABEL_LINE : LABEL_COL;                             /* 一行的高度、一列的宽度 */
        const gap = ARROW_LABEL_GAP + lvl * (slim + 8);                                     /* 文字框离线多远 */
        for (let d = 0; d <= len - LABEL_ANCHOR * 2; d += 12) {
          const maxLen = len - LABEL_ANCHOR - d - LABEL_ANCHOR;                             /* 这一头到线段另一头之间能用多长 */
          for (let s = 0; s < 2; s += 1) {
            /* 文字框贴着靠箭头尖的那一头：along 是沿线的长度，thick 是垂直于线的厚度 */
            const boxOf = (along, thick) => (horizontal
              ? { x: toward > 0 ? q[0] - LABEL_ANCHOR - d - along : q[0] + LABEL_ANCHOR + d, y: sides[s] < 0 ? p[1] - gap - thick : p[1] + gap, w: along, h: thick }
              : { x: sides[s] > 0 ? p[0] + gap : p[0] - gap - thick, y: toward > 0 ? q[1] - LABEL_ANCHOR - d - along : q[1] + LABEL_ANCHOR + d, w: thick, h: along });
            const made = (box, rows, ok) => ({ x: box.x, y: box.y, w: box.w, h: box.h, rows: rows, vertical: !horizontal, side: sides[s], onLine: !ok });
            const one = horizontal ? oneW : chars.length * ARROW_LABEL_LINE;
            if (one <= maxLen) {
              const box = boxOf(one, slim);
              if (clear(box)) return made(box, [text], true);
            }
            /* 量出这一侧到这里为止的可用长度，再折行 */
            let avail = 0;
            for (let L = 12; L <= maxLen; L += 6) {
              if (!clear(boxOf(L, slim))) break;
              avail = L;
            }
            const rows = avail ? (horizontal ? wrapLabel(text, avail - 12) : splitColumns(text, avail)) : null;
            /* 折了以后每行（每列）至少两个字：只剩一个字一行的太碎，不如换前一段线放 */
            if (rows && rows.length > 1 && rows.length <= 3 && rows.every((row) => Array.from(row).length >= 2)) {
              const box = boxOf(horizontal
                ? Math.max.apply(null, rows.map((row) => labelTextWidth(row))) + 12
                : Math.max.apply(null, rows.map((col) => col.length)) * ARROW_LABEL_LINE, slim * rows.length);
              if (clear(box)) return made(box, rows, true);
            }
            if (!fallback) {
              /* 兜底：贴着箭头尖、一侧各让 16px 的长度内放得下就一行（一列）；放不下才折 */
              const full = Math.max(ARROW_LABEL_SIZE, avail, Math.min(one, len - LABEL_ANCHOR * 2));
              const many = full < one ? (horizontal ? wrapLabel(text, Math.max(full - 12, ARROW_LABEL_SIZE)) : (splitColumns(text, full) || [text])) : [text];
              fallback = made(boxOf(horizontal
                ? Math.max.apply(null, many.map((row) => labelTextWidth(row))) + 12
                : Math.max.apply(null, many.map((col) => col.length)) * ARROW_LABEL_LINE, slim * many.length), many, false);
            }
          }
        }
      }
    }
    return fallback;
  }

  /* ===== 画出来 ===== */
  /* 画一支线：路径、标记（分叉圆点、圆环）、箭头尖、文字。画法记在 el._arrow 上，导出图片、导出 HTML 画布据此重绘 */
  function addFlowArrow(link, ctx) {
    const pad = 12;                            /* 箭头和文字四周留的余量 */
    const route = link.route;
    const pts = route.pts;
    const lab = link.label;
    const marks = ctx.marks.filter((m) => m.owner === link);
    const xs = pts.map((p) => p[0]).concat(marks.map((m) => m.p[0]), lab ? [lab.x, lab.x + lab.w] : []);
    const ys = pts.map((p) => p[1]).concat(marks.map((m) => m.p[1]), lab ? [lab.y, lab.y + lab.h] : []);
    const left = Math.floor(Math.min.apply(null, xs) - pad);
    const top = Math.floor(Math.min.apply(null, ys) - pad);
    const w = Math.ceil(Math.max.apply(null, xs) + pad) - left;
    const h = Math.ceil(Math.max.apply(null, ys) + pad) - top;
    const local = pts.map((p) => [round2(p[0] - left), round2(p[1] - top)]);
    const events = [];
    link.events.forEach((ev) => { if (!events[ev.i]) events[ev.i] = []; events[ev.i].push(ev); });
    const path = arrowPath(local, link.sharp, events);
    /* 箭头尖是折线最后一点；三角形的底边在它后面 13px、宽 16px */
    const tip = local[local.length - 1];
    const back = local[local.length - 2];
    const l = Math.hypot(tip[0] - back[0], tip[1] - back[1]);
    const u = [(tip[0] - back[0]) / l, (tip[1] - back[1]) / l];
    const bx = tip[0] - u[0] * 13;
    const by = tip[1] - u[1] * 13;
    const head = [round2(bx - u[1] * 8), round2(by + u[0] * 8), round2(tip[0]), round2(tip[1]), round2(bx + u[1] * 8), round2(by - u[0] * 8)];
    const localMarks = marks.map((m) => ({ x: round2(m.p[0] - left), y: round2(m.p[1] - top), r: m.r, kind: m.kind }));
    const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    let labelHtml = '';
    if (lab) {
      /* 横排一折行一个 div；竖排一列一个 div，第一列贴着线，多出来的列向外排 */
      labelHtml = `<div class="arrow-label${lab.onLine ? ' is-on-line' : ''}${lab.vertical ? ' is-vertical' : ''}" style="left:${round2(lab.x - left)}px;top:${round2(lab.y - top)}px;width:${round2(lab.w)}px;height:${lab.h}px;">`
        + (lab.vertical
          ? lab.rows.map((col, c) => `<div class="arrow-col" style="left:${(lab.side > 0 ? c : lab.rows.length - 1 - c) * LABEL_COL}px;">${Array.from(col).map((ch) => `<div>${esc(ch)}</div>`).join('')}</div>`).join('')
          : lab.rows.map((row) => `<div>${esc(row)}</div>`).join(''))
        + '</div>';
    }
    const el = document.createElement('div');
    el.className = 'canvas-el canvas-arrow';
    el.id = uid('flowArrow');
    el.style.left = left + 'px';
    el.style.top = top + 'px';
    el.style.width = w + 'px';
    el.style.height = h + 'px';
    /* 先画线和标记，文字在最后：垫了底色的文字才盖在线的上面 */
    el.innerHTML = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" fill="none" style="position:absolute;inset:0;overflow:visible;">
        <path class="arrow-line${route.fallback ? ' is-fallback' : ''}" d="${path}" stroke="var(--accent)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
        ${localMarks.map((m) => (m.kind === 'ring'
          ? `<circle class="arrow-mark" data-kind="ring" cx="${m.x}" cy="${m.y}" r="${m.r}" fill="var(--bg)" stroke="var(--accent)" stroke-width="2.5"/>`
          : `<circle class="arrow-mark" data-kind="${m.kind}" cx="${m.x}" cy="${m.y}" r="${m.r}" fill="var(--accent)"/>`)).join('')}
        <path class="arrow-head" d="M${head[0]} ${head[1]} L${head[2]} ${head[3]} L${head[4]} ${head[5]} Z" fill="var(--accent)"/>
      </svg>${labelHtml}`;
    /* 文字颜色用属性赋值：写错的值被样式表忽略，仍按默认色显示 */
    if (link.color && lab) el.querySelector('.arrow-label').style.color = String(link.color);
    world.appendChild(el);
    link.el = el;
    el._arrow = {
      path: path,
      dashed: !!route.fallback,
      marks: localMarks,
      head: head,
      label: lab ? { x: round2(lab.x - left), y: round2(lab.y - top), w: round2(lab.w), h: lab.h, rows: lab.rows, vertical: lab.vertical, side: lab.side, onLine: lab.onLine } : null,
    };
    /* 记录里的交叉数和 markMeetings 一个口径：落在相连点（圆点、圆环）3px 以内的交点不算（v1.13）。
       走线时算代价用的 countCross 保持原样——那时相连点还没标出来，口径变了会改走线结果 */
    const joints = ctx.marks.filter((m) => m.kind === 'dot' || m.kind === 'ring').map((m) => m.p);
    const cross = ctx.done.reduce((n, other) => (other !== link && other.route ? n + crossingsWith(pts, other.route, joints) : n), 0);
    const rec = {
      from: link.from.num, to: link.to.num, text: link.text, main: !!link.main,
      exit: { side: route.plan.exit[0], p: route.P0.slice() }, entry: { side: route.plan.entry[0], p: route.P1.slice() },
      fromUnit: link.from.unit, toUnit: link.to.unit,
      pts: pts.map((p) => [round2(p[0]), round2(p[1])]), bends: pts.length - 2,
      cross: cross, fallback: !!route.fallback,
      marks: marks.map((m) => ({ kind: m.kind, p: m.p.slice() })),
      events: link.events.map((ev) => ({ p: ev.p.slice(), hop: ev.hop })),
      label: lab,
    };
    /* 名称不算障碍的第二遍才走通的线，记下穿过了哪些卡的名称占位，并在控制台提示一遍
       （提示原来在 routeLink 里，第一轮、第二轮重走各打一遍会重复，挪到这里 v1.13） */
    if (route.nameHits) {
      rec.nameHits = route.nameHits;
      console.warn('[画布] 连线穿过了卡片名称：' + (link.from.num || '') + ' → ' + (link.to.num || '') + ' ' + (link.text || ''));
    }
    /* 并线信息（v1.13）：这支线贴到了哪支干线上、从哪里开始共线 */
    if (route.merge) rec.merge = route.merge;
    window.画布连线.push(rec);
  }

  /* 画一个流程框里的全部连线。
     links：{ from, to, text, color, main }（main 是清单里的「箭头」，其余是「分支」）；
     info：{ units 不穿过的画布内容, names 卡片名称占位（也不穿过）, colX, colW 列的位置和宽度, maxCol 最后一列, gap 列间距, corridors 行与行之间的走廊 } */
  function drawFlowArrows(links, info) {
    links = links.filter((link) => link.from !== link.to);
    if (!links.length) return;
    const ctx = { info: info, units: info.units, names: info.names || [], done: [], laneOf: new Map(), corridorOf: new Map(), marks: [], placed: [] };
    links.forEach((link, i) => {
      link.idx = i;
      link.plans = portPlans(link, ctx.units);
      link.exit2 = null;
      link.events = [];
      link.sharp = [];
      link.bands = null;
    });
    orderLanes(links, ctx);
    orderCorridors(links, ctx);
    /* 先走主线、后走分支：先走的线不让后写的 */
    const order = links.map((link, i) => i).sort((p, q) => (links[p].main ? 0 : 1) - (links[q].main ? 0 : 1) || p - q);
    order.forEach((i, rank) => { links[i].rank = rank; });
    /* 第一轮：先走主线、后走分支，先走的线不让后写的 */
    order.forEach((i) => {
      links[i].route = routeLink(links[i], ctx);
      ctx.done.push(links[i]);
    });
    secondExits(links, ctx);
    /* 有的线改从第二个出口出，出来的位置变了：通道里竖干的次序按新位置重排 */
    orderLanes(links, ctx);
    orderCorridors(links, ctx);
    /* 第二轮：每支线在其余线都不动的前提下重走一遍，全部线的交叉、重合确实少了才换
       （第一轮先走的线当时还看不见后走的线，可能占了让后面非交叉不可的位置） */
    order.forEach((i) => reroute(links[i], ctx));
    const lines = links.filter((link) => link.route);
    mergeSameEntry(lines, ctx);              /* 汇到同一个入口的线尽早并成一条干线（v1.13） */
    ctx.marks = markMeetings(lines);
    window.画布连线.marks = (window.画布连线.marks || []).concat(ctx.marks.map((m) => ({ kind: m.kind, p: m.p.slice(), r: m.r })));
    lines.forEach((link) => { link.bad = labelForbidden(link, lines); });
    lines.slice().sort((p, q) => p.rank - q.rank).forEach((link) => {     /* 文字：主线先放，后放的让先放的 */
      link.label = placeArrowLabel(link, ctx);
      if (link.label && !link.label.onLine) ctx.placed.push(link.label);
    });
    lines.forEach((link) => addFlowArrow(link, ctx));
    /* 带圆环的连线元素挪到最上面：后画的线不能从圆环里面穿过去 */
    lines.filter((link) => link.el._arrow.marks.some((m) => m.kind === 'ring')).forEach((link) => world.appendChild(link.el));
  }

  /* ===== 箭头文字：量宽、折行、找位置（字号、行高和页面上显示的一致） ===== */
  let labelRuler = null;
  function labelTextWidth(text) {
    if (!labelRuler) labelRuler = document.createElement('canvas');
    const ctx = labelRuler.getContext('2d');
    if (!ctx || !ctx.measureText) return Array.from(text).reduce((w, ch) => w + (ch.charCodeAt(0) > 255 ? ARROW_LABEL_SIZE : ARROW_LABEL_SIZE / 2), 0);
    ctx.font = ARROW_LABEL_SIZE + 'px ' + (FONT_SANS || 'sans-serif');
    return ctx.measureText(text).width;
  }
  /* 按最大宽度折行：先按 maxW 贪心折；末行太短就把上一行末尾的几个字挪下来，
     避免「……（普通版」/「本）」这样只剩一两个字的孤行 */
  function wrapLabel(text, maxW) {
    const rows = [];
    let cur = '';
    Array.from(text).forEach((ch) => {
      if (cur && labelTextWidth(cur + ch) > maxW) {
        rows.push(cur);
        cur = ch;
      } else {
        cur += ch;
      }
    });
    if (cur) rows.push(cur);
    if (rows.length > 1) {
      const prev = Array.from(rows[rows.length - 2]);
      const last = Array.from(rows[rows.length - 1]);
      while (prev.length > 1 && labelTextWidth(last.join('')) < maxW * 0.5) {
        const ch = prev[prev.length - 1];
        if (labelTextWidth(ch + last.join('')) > maxW) break;
        prev.pop();
        last.unshift(ch);
      }
      rows[rows.length - 2] = prev.join('');
      rows[rows.length - 1] = last.join('');
    }
    return rows.length ? rows : [''];
  }
  /* ===== 首屏取景：按画布内容包围盒自动适配，左上角给目录按钮留安全区 ===== */
  function fitView() {
    const pageEls = Array.from(world.querySelectorAll('.canvas-el'));
    if (!pageEls.length) return;
    const r = viewport.getBoundingClientRect();
    const boundsMinX = Math.min(...pageEls.map((el) => parseFloat(el.style.left)));
    const boundsMinY = Math.min(...pageEls.map((el) => parseFloat(el.style.top)));
    const boundsMaxX = Math.max(...pageEls.map((el) => parseFloat(el.style.left) + el.offsetWidth));
    const boundsMaxY = Math.max(...pageEls.map((el) => parseFloat(el.style.top) + el.offsetHeight));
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

  /* ===== 目录抽屉条目：由清单自动生成，不用再改 index.html ===== */
  function buildDrawer(manifest) {
    const host = document.getElementById('dirGroups');
    if (!host) return;
    const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const annotName = (p) => p.标注名称 || ((p.名称 || annotFileBase(p.标注).replace(/\.html$/, '')).split(' · ')[0] + ' · 交互标注');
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
    const pageItems = Array.from(pageMap.values()).map((p) => item(p.文件, 'dirIcPage', p.名称 || annotFileBase(p.文件).replace(/\.html$/, ''), '交互'));
    const annotItems = Array.from(annotMap.values()).map((p) => item(p.标注, 'dirIcNote', annotName(p), '标注'));
    host.innerHTML = section('原型', pageItems) + section('标注', annotItems);
  }

  /* ===== 读取页面尺寸时的提示：网络慢、要等的时候才出现在画布正中，正常情况不到一秒就排版了 ===== */
  const canvasHint = document.getElementById('canvasHint');
  let hintTimer = 0;
  function showCanvasHint(text) {
    if (!canvasHint) return;
    canvasHint.textContent = text;
    canvasHint.hidden = false;
  }

  /* ===== 启动：读清单 → 生成目录 → 收齐每页宽高 → 量标注高度 → 排画布 → 取景 ===== */
  const manifest = window.画布清单;
  if (!manifest || !Array.isArray(manifest.流程框)) {
    document.body.insertAdjacentHTML('beforeend',
      '<div style="position:fixed;inset:0;z-index:99;display:flex;align-items:center;justify-content:center;background:var(--bg);font:15px/2 var(--font-sans),sans-serif;color:var(--text-secondary);text-align:center;">' +
      '没找到页面清单文件 <b>页面清单.js</b><br>请确认它和 index.html 在同一文件夹，里面定义了 window.画布清单</div>');
  } else {
    document.title = (manifest.标题 || 'MO 画布') + ' · 模板v1.13';
    buildDrawer(manifest);
    /* 先收每页的宽高，再按页卡宽度量标注高度，最后一次性排版。
       等得久（网络慢）才给提示；个别页面第一次没加载完时会重试，重试后还没结果的先按兜底尺寸排版，
       之后页面报来尺寸再重排补上（见 relayout） */
    hintTimer = setTimeout(() => showCanvasHint(UI_STRINGS.loading.measuring), 800);
    measurePages(manifest)
      .then(() => measureAnnots(manifest))
      .then(() => {
        clearTimeout(hintTimer);
        if (canvasHint) canvasHint.hidden = true;
        buildCanvas(manifest);
        fitView();
      });
  }

  /* ===== 导出图片 =====
     画布里的原型卡是实时 iframe，浏览器不允许网页直接取用其中的像素，所以导出时用每个页面的预渲染快照拼图：
     快照在「快照/快照数据.js」，首次导出时才加载。虚线框、箭头、编号不靠快照，
     按画布元素当前的位置重新绘制，所以拖动、调整过的布局也能如实导出。 */
  const EXPORT = UI_STRINGS.export;
  /* 导出图片文件名前缀，来自清单 */
  const EXPORT_PREFIX = (window.画布清单 && window.画布清单.导出文件名) || '画布';
  const SNAPSHOT_FILE = '快照/快照数据.js';
  /* 输出图的像素数超过这个值（整张画布、最大的虚线框按 1:1 输出时）就改用分块编码：
     浏览器单块画布最多约 2.7 亿像素，而且一次要占上 GB 内存；分块编码没有这个限制 */
  const EXPORT_TILED_ABOVE = 60000000;
  /* 输出密度：输出图里每 1 个画布单位画 2×2 个像素。快照也按 2 倍密度截，拼图时正好一一对应、不经缩放，文字才清楚。
     虚线框、箭头、编号按画布单位绘制，密度提高时同比例变细，整图缩到同样大小时观感不变 */
  const EXPORT_DENSITY = 2;
  /* JPG 用一整块画布编码，受浏览器单块画布的像素上限限制；按密度 1 算超过这个数的大画布只能走分块编码的 PNG */
  const JPG_MAX_PIXELS = 120000000;
  /* 图片格式：jpg 体积小（默认），png 无损；记住上次的选择 */
  let exportFormat = 'jpg';
  try { exportFormat = localStorage.getItem('canvas-export-format') === 'png' ? 'png' : 'jpg'; } catch (err) { /* 存储不可用：用默认值 */ }
  const exportLauncher = document.getElementById('exportLauncher');
  const exportMenu = document.getElementById('exportMenu');
  const exportToast = document.getElementById('exportToast');
  const exportStyle = getComputedStyle(document.documentElement);
  const FONT_SANS = exportStyle.getPropertyValue('--font-sans').trim();
  const FONT_MONO = exportStyle.getPropertyValue('--font-mono').trim();
  const snapshotImages = new Map();
  let snapshotPromise = null;
  let exportBusy = false;
  let exportToastTimer = null;

  document.getElementById('exportLauncherText').textContent = EXPORT.button;
  exportLauncher.title = EXPORT.button;
  exportMenu.querySelectorAll('[data-export]').forEach((item) => {
    const key = item.dataset.export;
    item.querySelector('[data-export-text]').textContent = EXPORT[key];
    item.querySelector('[data-export-hint]').textContent = EXPORT[key + 'Hint'];
  });
  /* 菜单两组的小标题（图片 / HTML 画布），和条目一样由 UI_STRINGS 填入 */
  exportMenu.querySelectorAll('[data-export-group]').forEach((el) => {
    el.textContent = EXPORT[el.dataset.exportGroup] || '';
  });
  /* 图片格式切换：点一下切换，菜单不收起；按钮的高亮跟着当前格式走（包括上次记住的选择） */
  const exportFormatGroup = document.getElementById('exportFormat');
  document.getElementById('exportFormatLabel').textContent = EXPORT.formatLabel;
  const showExportFormat = () => exportFormatGroup.querySelectorAll('[data-format]').forEach((btn) => {
    btn.setAttribute('aria-pressed', btn.dataset.format === exportFormat ? 'true' : 'false');
  });
  exportFormatGroup.querySelectorAll('[data-format]').forEach((item) => {
    item.textContent = EXPORT[item.dataset.format === 'png' ? 'formatPng' : 'formatJpg'];
    item.addEventListener('click', () => {
      exportFormat = item.dataset.format === 'png' ? 'png' : 'jpg';
      try { localStorage.setItem('canvas-export-format', exportFormat); } catch (err) { /* 存储不可用：只对这次生效 */ }
      showExportFormat();
    });
  });
  showExportFormat();

  const fillText = (template, values) => Object.keys(values)
    .reduce((text, key) => text.split('{' + key + '}').join(String(values[key])), template);
  const cssColor = (value) => {
    const ref = value.trim().match(/^var\((--[\w-]+)\)$/);
    return ref ? exportStyle.getPropertyValue(ref[1]).trim() : value.trim();
  };
  const boxOf = (el) => ({
    x: parseFloat(el.style.left),
    y: parseFloat(el.style.top),
    w: el.offsetWidth,
    h: el.offsetHeight,
  });

  function showExportToast(text, isError, url) {
    exportToast.classList.toggle('is-error', !!isError);
    exportToast.textContent = '';
    exportToast.appendChild(document.createTextNode(text));
    if (url) {
      /* 浏览器拦截了自动下载时，可以从这里在新标签页打开图片再保存 */
      const link = document.createElement('a');
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener';
      link.textContent = EXPORT.open;
      exportToast.appendChild(link);
    }
    exportToast.classList.add('is-show');
    clearTimeout(exportToastTimer);
    exportToastTimer = setTimeout(() => exportToast.classList.remove('is-show'), isError ? 12000 : 9000);
  }
  function setExportMenu(open) {
    exportMenu.classList.toggle('is-open', open);
    exportLauncher.setAttribute('aria-expanded', open ? 'true' : 'false');
  }
  exportLauncher.addEventListener('click', (e) => {
    e.stopPropagation();
    setExportMenu(!exportMenu.classList.contains('is-open'));
  });
  exportMenu.addEventListener('click', (e) => e.stopPropagation());
  exportToast.addEventListener('click', (e) => e.stopPropagation());
  document.addEventListener('click', () => setExportMenu(false));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') setExportMenu(false);
  });

  /* 虚线框标题的纯文字（不含附注 span）：导出图里画标题、按框导出起文件名都用它 */
  const frameTitleText = (el) => {
    const t = el.querySelector('.group-frame-title');
    return Array.from(t.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent).join('');
  };

  /* 画布上要画进图片的三类东西：原型卡（含编号）、虚线框、箭头连线 */
  function collectScene() {
    const cards = Array.from(world.querySelectorAll('.canvas-el[id^="page-"]')).map((el) => {
      const label = el.querySelector('.page-label');
      const num = label.querySelector('.label-num').textContent.trim();
      return Object.assign(boxOf(el), {
        pageH: el.offsetHeight - 40,          /* 元素高度含卡片下方 40px 的编号留白 */
        file: el.dataset.file || '',
        src: snapshotKey(el.dataset.src || el.dataset.file || ''),
        num,
        text: label.textContent.trim().slice(num.length),
        labelColor: label.style.color || '',
        annot: el.dataset.annot === '1',      /* 标注卡的标记：导出 HTML 画布的抽屉里要挂「标注」小标 */
      });
    });
    const frames = Array.from(world.querySelectorAll('.group-frame')).map((el) => {
      const titleEl = el.querySelector('.group-frame-title');
      const noteEl = el.querySelector('.group-frame-note');
      return Object.assign(boxOf(el), {
        /* 标题文本只取附注 span 前面的文本节点，附注单独记录、按附注色画 */
        title: frameTitleText(el),
        titleColor: titleEl.style.color || '',
        note: noteEl ? noteEl.textContent : '',
        noteColor: noteEl ? (noteEl.style.color || getComputedStyle(noteEl).color) : '',
        labelSpace: parseFloat(el.style.getPropertyValue('--group-label-space')) || 0,
      });
    });
    const arrows = Array.from(world.querySelectorAll('.canvas-el[id^="flowArrow-"], .canvas-el[id^="connector-"]')).map((el) => {
      const lineAttrs = (line) => ({
        x1: +line.getAttribute('x1'), y1: +line.getAttribute('y1'),
        x2: +line.getAttribute('x2'), y2: +line.getAttribute('y2'),
        stroke: cssColor(line.getAttribute('stroke')),
      });
      const labelEl = el.querySelector('.arrow-label');
      const pathEl = el.querySelector('.arrow-line');          /* 流程箭头的折线（带圆角、跨线弧、断口）是一条路径；旧式连线是若干 line */
      const headAttrs = (head) => ({
        points: (head.getAttribute('d').match(/-?[\d.]+/g) || []).map(Number),
        fill: cssColor(head.getAttribute('fill')),
      });
      if (el._arrow) {
        /* 流程箭头（v1.12）：画法在画的时候记在 el._arrow 上，这里直接取，不重新解析 DOM。
           dots 是标记：分叉圆点（kind dot，实心）和圆环（kind ring，画布底色填充、描边） */
        const m = el._arrow;
        return Object.assign(boxOf(el), {
          rows: m.label ? m.label.rows : [],
          labelColor: labelEl ? (labelEl.style.color || '') : '',
          lines: [],
          path: m.path,
          pathStroke: pathEl ? cssColor(pathEl.getAttribute('stroke')) : '',
          dashed: m.dashed,
          dots: m.marks.map((mk) => ({
            x: mk.x, y: mk.y, r: mk.r, kind: mk.kind,
            fill: cssColor(mk.kind === 'ring' ? 'var(--bg)' : 'var(--accent)'),
            stroke: mk.kind === 'ring' ? cssColor('var(--accent)') : '',
          })),
          /* 文字框（元素内坐标）。vertical：竖线的文字竖排，rows 是一列一列的文字，第一列贴线；side：文字在线的右侧（1）还是左侧（-1） */
          label: m.label ? { x: m.label.x, y: m.label.y, w: m.label.w, h: m.label.h, legacy: false, onLine: m.label.onLine, vertical: !!m.label.vertical, side: m.label.side || 0 } : null,
          heads: Array.from(el.querySelectorAll('.arrow-head')).map(headAttrs),
        });
      }
      /* 旧式连线（模板早期的双向箭头 connector，现在没有调用方）：文字一行，没有记文字框，导出时居中、贴顶 */
      return Object.assign(boxOf(el), {
        rows: labelEl
          ? Array.from(labelEl.children).map((row) => row.textContent.trim())
          : Array.from(el.children).filter((child) => child.tagName === 'DIV').map((child) => child.textContent.trim()),
        labelColor: labelEl ? (labelEl.style.color || '') : '',     /* 文字颜色：清单的 箭头文字色 / 分支 文字色，没写为空 */
        /* 线逐段记录，圆点按 .arrow-dot 取 */
        lines: Array.from(el.querySelectorAll('line')).map(lineAttrs),
        path: pathEl ? pathEl.getAttribute('d') : '',
        pathStroke: pathEl ? cssColor(pathEl.getAttribute('stroke')) : '',
        dots: Array.from(el.querySelectorAll('.arrow-dot')).map((dot) => ({
          x: +dot.getAttribute('cx'), y: +dot.getAttribute('cy'), r: +dot.getAttribute('r') || ARROW_DOT, fill: cssColor(dot.getAttribute('fill')),
        })),
        label: labelEl
          ? { x: +el.dataset.labelX, y: +el.dataset.labelY, w: +el.dataset.labelW, h: +el.dataset.labelH, legacy: false, onLine: el.dataset.labelOnLine === '1' }
          : { x: el.offsetWidth / 2, y: 16, legacy: true, onLine: el.dataset.labelOnLine === '1' },
        heads: Array.from(el.querySelectorAll('path')).filter((head) => head !== pathEl).map(headAttrs),
      });
    });
    const titles = Array.from(world.querySelectorAll('.canvas-maintitle')).map((el) => Object.assign(boxOf(el), {
      text: el.textContent,
      size: parseFloat(el.style.fontSize) || MAIN_TITLE_SIZE,
      color: el.style.color || '',
    }));
    return { cards, frames, arrows, titles };
  }

  const unionOf = (boxes) => ({
    x: Math.min(...boxes.map((b) => b.x)),
    y: Math.min(...boxes.map((b) => b.y)),
    w: Math.max(...boxes.map((b) => b.x + b.w)) - Math.min(...boxes.map((b) => b.x)),
    h: Math.max(...boxes.map((b) => b.y + b.h)) - Math.min(...boxes.map((b) => b.y)),
  });
  const padded = (b, margin) => ({ x: b.x - margin, y: b.y - margin, w: b.w + margin * 2, h: b.h + margin * 2 });

  /* 三种导出范围：整个画布 / 每个虚线框各一张（按从上到下、从左到右的顺序）/ 当前视图（按屏幕缩放比例原样输出） */
  function exportRegions(kind) {
    if (kind === 'view') {
      return [{
        name: EXPORT.view,
        bounds: { x: -panX / zoom, y: -panY / zoom, w: viewport.clientWidth / zoom, h: viewport.clientHeight / zoom },
        scale: zoom,
      }];
    }
    if (kind === 'frames') {
      return Array.from(world.querySelectorAll('.group-frame'))
        .map((el) => ({ name: frameTitleText(el), bounds: padded(boxOf(el), 40) }))
        .sort((a, b) => a.bounds.y - b.bounds.y || a.bounds.x - b.bounds.x);
    }
    const scene = collectScene();
    return [{ name: EXPORT.all, bounds: padded(unionOf(scene.cards.concat(scene.frames, scene.arrows, scene.titles)), 80) }];
  }

  /* 画布静态展示标记 canvas=1 不参与快照取材：同一页面的不同参数状态各自成键 */
  const snapshotKey = (src) => String(src).replace(/[?&]canvas=1/g, "").replace(/\?$/, "");

  /* 快照数据按需加载一次；加载失败不缓存，补上快照文件后可以直接重试 */
  function loadSnapshots() {
    if (window.CANVAS_SNAPSHOTS) return Promise.resolve(window.CANVAS_SNAPSHOTS);
    if (!snapshotPromise) {
      snapshotPromise = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = SNAPSHOT_FILE + '?t=' + Date.now();
        script.onload = () => (window.CANVAS_SNAPSHOTS ? resolve(window.CANVAS_SNAPSHOTS) : reject(new Error('empty')));
        script.onerror = () => reject(new Error('missing'));
        document.head.appendChild(script);
      }).catch((err) => {
        snapshotPromise = null;
        throw err;
      });
    }
    return snapshotPromise;
  }
  function snapshotImage(key, fallbackKey) {
    if (!snapshotImages.has(key)) {
      snapshotImages.set(key, new Promise((resolve, reject) => {
        const img = new Image();
        /* decode() 提前把快照解成位图，正式绘制时不用再逐张解码。
           带参数的页面按完整地址取快照，取不到再回退到不带参数的快照；exact 记下这次是不是回退的 */
        const pages = window.CANVAS_SNAPSHOTS.pages;
        const entry = pages[key] || pages[fallbackKey];
        const exact = !!pages[key];
        const ready = (image) => resolve({ img: image, exact });
        img.onload = () => (img.decode ? img.decode().then(() => ready(img), () => ready(img)) : ready(img));
        img.onerror = () => reject(new Error(key));
        if (!entry) { reject(new Error(key)); return; }
        img.src = entry.src;
      }).catch((err) => {
        snapshotImages.delete(key);
        throw err;
      }));
    }
    return snapshotImages.get(key);
  }

  function roundedPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  /* 画布大标题（清单「名称」）：逐行画（文字里的 \n 换行），字号、行高和页面上显示的一致 */
  function drawMainTitle(ctx, titles, scale) {
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    titles.forEach((t) => {
      ctx.fillStyle = t.color || cssColor('var(--accent)');
      ctx.font = '600 ' + (t.size || MAIN_TITLE_SIZE) / scale + 'px ' + FONT_SANS;
      String(t.text).split('\n').forEach((row, i) => ctx.fillText(row, t.x, t.y + i * (t.size || MAIN_TITLE_SIZE) * MAIN_TITLE_LINE));
    });
    ctx.restore();
  }
  /* 以下绘制的线宽、圆角、字号都按「密度为 1 时的输出图像素」给定，与输出密度无关（密度提高时它们同比例变细）：
     先除以 viewScale，再由画布变换放大回来 */
  function drawFrames(ctx, frames, scale) {
    frames.forEach((f) => {
      const top = f.y + f.labelSpace;        /* 标题区在虚线框上方，框线从它下面开始 */
      ctx.save();
      ctx.strokeStyle = 'rgba(200,155,108,0.45)';
      ctx.lineWidth = 2 / scale;
      ctx.setLineDash([6 / scale, 6 / scale]);
      roundedPath(ctx, f.x + 1 / scale, top + 1 / scale, f.w - 2 / scale, f.y + f.h - top - 2 / scale, 18 / scale);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = f.titleColor || cssColor('var(--accent)');
      ctx.font = '600 ' + 16 / scale + 'px ' + FONT_SANS;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(f.title, f.x, top - 35 / scale);
      /* 附注跟在标题后面，按附注色画（未指定颜色时默认红） */
      if (f.note) {
        ctx.fillStyle = f.noteColor || '#F5222D';
        ctx.fillText(f.note, f.x + ctx.measureText(f.title).width, top - 35 / scale);
      }
      ctx.restore();
    });
  }
  function drawArrows(ctx, arrows, scale) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const lw = Math.max(2, 2 / scale);
    ctx.lineWidth = lw;
    /* 分四层画：线 → 标记 → 箭头尖 → 文字。标记（尤其是空心圆环）要盖在所有线的上面，和实时画布的叠放次序一致 */
    arrows.forEach((a) => {
      a.lines.forEach((line) => {
        ctx.strokeStyle = line.stroke;
        ctx.beginPath();
        ctx.moveTo(a.x + line.x1, a.y + line.y1);
        ctx.lineTo(a.x + line.x2, a.y + line.y2);
        ctx.stroke();
      });
      if (a.path) {
        /* 流程箭头的折线（带圆角、跨线弧、断口）是一条路径；走不通的兜底连线画成虚线 */
        ctx.strokeStyle = a.pathStroke;
        if (a.dashed) ctx.setLineDash([6 / scale, 6 / scale]);
        ctx.save();
        ctx.translate(a.x, a.y);
        ctx.stroke(new Path2D(a.path));
        ctx.restore();
        ctx.setLineDash([]);
      }
    });
    arrows.forEach((a) => {
      (a.dots || []).forEach((dot) => {
        /* 标记：分叉圆点（实心）；多线相连的圆环（画布底色填充、描边）。线宽放大时（缩小导出）标记跟着放大 */
        const ring = dot.kind === 'ring';
        ctx.beginPath();
        ctx.arc(a.x + dot.x, a.y + dot.y, Math.max(dot.r, lw * (ring ? 1.8 : 1.25)), 0, Math.PI * 2);
        ctx.fillStyle = dot.fill;
        ctx.fill();
        if (ring && dot.stroke) {
          ctx.strokeStyle = dot.stroke;
          ctx.lineWidth = Math.max(2.5, 2.5 / scale);
          ctx.stroke();
          ctx.lineWidth = lw;
        }
      });
    });
    arrows.forEach((a) => {
      a.heads.forEach((head) => {
        if (head.points.length < 6) return;
        ctx.fillStyle = head.fill;
        ctx.beginPath();
        ctx.moveTo(a.x + head.points[0], a.y + head.points[1]);
        ctx.lineTo(a.x + head.points[2], a.y + head.points[3]);
        ctx.lineTo(a.x + head.points[4], a.y + head.points[5]);
        ctx.closePath();
        ctx.fill();
      });
    });
    arrows.forEach((a) => {
      if (!a.rows || !a.rows.length) return;
      if (a.label.legacy) {
        /* 旧式连线：一行文字，居中、贴顶 */
        const t = a.rows.join(' ');
        ctx.fillStyle = cssColor('var(--text-secondary)');
        ctx.font = 12 / scale + 'px ' + FONT_SANS;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        const textX = a.x + a.label.x;
        const textY = a.y + a.label.y;
        if (a.label.onLine) {
          const textW = ctx.measureText(t).width;
          ctx.fillStyle = cssColor('var(--bg)');
          ctx.fillRect(textX - textW / 2 - 6 / scale, textY - 8 / scale, textW + 12 / scale, 16 / scale);
          ctx.fillStyle = cssColor('var(--text-secondary)');
        }
        ctx.fillText(t, textX, textY);
        return;
      }
      /* 流程箭头：按页面上量好的文字框画，字号、行高也和页面一致，折行逐行画 */
      if (a.label.onLine) {            /* 找不到空位的文字：先垫一块画布底色把线遮住 */
        ctx.fillStyle = cssColor('var(--bg)');
        ctx.fillRect(a.x + a.label.x, a.y + a.label.y, a.label.w, a.label.h);
      }
      ctx.fillStyle = a.labelColor || cssColor('var(--text-secondary)');
      ctx.font = ARROW_LABEL_SIZE / scale + 'px ' + FONT_SANS;
      ctx.textAlign = 'center';
      /* 文字的竖直位置照页面的排法算：每行行高 ARROW_LABEL_LINE，字体的上下伸出居中在行里，基线 = 行顶 + (行高 − 上伸 − 下伸) / 2 + 上伸。
         直接按字身中线对齐的话，「/」「，」这类不在字身正中的符号会比页面上偏高十来个像素。
         字号是按输出密度折算过的，量出来的上伸、下伸要乘回密度才是画布单位 */
      const metric = ctx.measureText('字');
      const byBaseline = typeof metric.fontBoundingBoxAscent === 'number' && typeof metric.fontBoundingBoxDescent === 'number';
      const ascent = metric.fontBoundingBoxAscent * scale;
      const descent = metric.fontBoundingBoxDescent * scale;
      const baseline = (k) => a.y + a.label.y + ARROW_LABEL_LINE * k
        + (byBaseline ? (ARROW_LABEL_LINE - ascent - descent) / 2 + ascent : ARROW_LABEL_LINE / 2);
      ctx.textBaseline = byBaseline ? 'alphabetic' : 'middle';
      if (a.label.vertical) {
        /* 竖线的文字竖排：一列一列画，一个字一格（行高同横排），列宽 LABEL_COL，第一列贴着线 */
        const n = a.rows.length;
        a.rows.forEach((col, c) => {
          const cx = a.x + a.label.x + ((a.label.side < 0 ? n - 1 - c : c) + 0.5) * LABEL_COL;
          Array.from(col).forEach((ch, k) => ctx.fillText(ch, cx, baseline(k)));
        });
      } else {
        a.rows.forEach((row, i) => ctx.fillText(row, a.x + a.label.x + a.label.w / 2, baseline(i)));
      }
    });
    ctx.restore();
  }
  function drawCards(ctx, cards, images, scale) {
    cards.forEach((card) => {
      ctx.save();
      roundedPath(ctx, card.x, card.y, card.w, card.pageH, 10 / scale);
      ctx.clip();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(card.x, card.y, card.w, card.pageH);
      const img = images.get(card.src || card.file);
      if (img) {
        ctx.drawImage(img, card.x, card.y, card.w, card.pageH);
      } else {
        ctx.fillStyle = cssColor('var(--text-tertiary)');
        ctx.font = 16 / scale + 'px ' + FONT_SANS;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(EXPORT.noSnapshot + '：' + card.file, card.x + card.w / 2, card.y + card.pageH / 2);
      }
      ctx.restore();
    });
  }
  function drawLabels(ctx, cards, scale) {
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    cards.forEach((card) => {
      const top = card.y + card.pageH + 8 / scale;
      ctx.globalAlpha = 0.6;
      ctx.fillStyle = cssColor('var(--accent)');
      ctx.font = 10 / scale + 'px ' + FONT_MONO;
      const numWidth = ctx.measureText(card.num).width;
      ctx.fillText(card.num, card.x, top);
      ctx.globalAlpha = 1;
      ctx.fillStyle = card.labelColor || cssColor('var(--text-tertiary)');
      ctx.font = '500 ' + 11 / scale + 'px ' + FONT_SANS;
      ctx.fillText(card.text, card.x + numWidth + 8 / scale, top);
    });
    ctx.restore();
  }
  /* 把导出范围内的元素和快照准备好（只保留落在范围内的元素），之后交给 paintScene 画。
     opts.skipTitles：按框导出时不画画布大标题（它是整张画布的标题，不属于单个虚线框） */
  async function prepareScene(bounds, opts) {
    /* 先让「正在生成」的提示渲染出来，再开始占主线程的绘制 */
    await new Promise((resolve) => requestAnimationFrame(resolve));
    const scene = collectScene();
    /* 只画落在导出范围内的元素：导出当前视图或单个虚线框时，不必把整张画布都画一遍 */
    const inBounds = (b) => b.x < bounds.x + bounds.w && b.x + b.w > bounds.x && b.y < bounds.y + bounds.h && b.y + b.h > bounds.y;
    scene.cards = scene.cards.filter(inBounds);
    scene.frames = scene.frames.filter(inBounds);
    scene.arrows = scene.arrows.filter(inBounds);
    scene.titles = (opts && opts.skipTitles) ? [] : scene.titles.filter(inBounds);
    const images = new Map();
    const fellBack = [];                    /* 带参数、却没找到对应状态快照的卡片：导出图里用的是它不带参数的画面 */
    await Promise.all(scene.cards.map((card) => snapshotImage(card.src, card.file)
      .catch(() => null)
      .then((got) => {
        if (!got) return;
        images.set(card.src || card.file, got.img);
        if (!got.exact && card.src !== card.file) fellBack.push(card.src);
      })));
    return { scene, images, fellBack };
  }
  /* 在 ctx 上画出导出图里的一块：这块的左上角对应输出图的 (x0, y0)，大小 tileW × tileH（输出图像素）。
     scale 是输出密度（输出图像素 / 画布单位）；viewScale 只用于线宽、字号这些「不随密度变」的量。
     分块编码时会被同一块画布反复调用，所以每次都重新设置变换，并只画落在这块范围内的元素 */
  function paintScene(ctx, prepared, bounds, scale, viewScale, x0, y0, tileW, tileH) {
    ctx.setTransform(scale, 0, 0, scale, -bounds.x * scale - x0, -bounds.y * scale - y0);
    /* 快照按 2 倍密度截、输出密度也是 2 时正好一一对应，不经缩放；需要缩小时用高质量重采样 */
    ctx.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = cssColor('var(--bg)');
    ctx.fillRect(bounds.x + x0 / scale, bounds.y + y0 / scale, tileW / scale, tileH / scale);
    const area = { x: bounds.x + x0 / scale, y: bounds.y + y0 / scale, w: tileW / scale, h: tileH / scale };
    const hits = (b) => b.x < area.x + area.w && b.x + b.w > area.x && b.y < area.y + area.h && b.y + b.h > area.y;
    const scene = prepared.scene;
    drawMainTitle(ctx, scene.titles.filter(hits), viewScale);
    drawFrames(ctx, scene.frames.filter(hits), viewScale);
    drawArrows(ctx, scene.arrows.filter(hits), viewScale);
    drawCards(ctx, scene.cards.filter(hits), prepared.images, viewScale);
    drawLabels(ctx, scene.cards.filter(hits), viewScale);
  }
  /* 小图：用一整块画布画完，交给浏览器编码（默认 PNG；type 给 image/jpeg 时编码成 JPG） */
  async function renderToBlob(prepared, bounds, scale, viewScale, type, quality) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bounds.w * scale));
    canvas.height = Math.max(1, Math.round(bounds.h * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas ' + canvas.width + 'x' + canvas.height);
    paintScene(ctx, prepared, bounds, scale, viewScale, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, type || 'image/png', quality));
    const failed = blob ? '' : (type || 'image/png') + ' ' + canvas.width + 'x' + canvas.height;
    canvas.width = 0;
    canvas.height = 0;                      /* 立刻释放这块画布占的内存，连续导出不会越积越多 */
    if (!blob) throw new Error(failed);
    return blob;
  }

  /* CRC32：PNG 每个块的校验值，覆盖块类型和数据 */
  const CRC_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c >>> 0;
    }
    return table;
  })();
  const crc32 = (parts) => {
    let c = 0xffffffff;
    parts.forEach((part) => {
      for (let i = 0; i < part.length; i++) c = CRC_TABLE[(c ^ part[i]) & 0xff] ^ (c >>> 8);
    });
    return (c ^ 0xffffffff) >>> 0;
  };
  /* PNG 块 = 长度(4) + 类型(4) + 数据 + 校验(4)；数据不复制，分段交给 Blob 拼接 */
  function pngChunk(type, data) {
    const head = new Uint8Array(8);
    new DataView(head.buffer).setUint32(0, data.length);
    for (let i = 0; i < 4; i++) head[4 + i] = type.charCodeAt(i);
    const crc = new Uint8Array(4);
    new DataView(crc.buffer).setUint32(0, crc32([head.subarray(4), data]));
    return [head, data, crc];
  }
  /* 分块编码 PNG（每通道 8 位、RGBA、不隔行）。导出区域按横向条带逐条处理：每条带切成几块小画布依次画出，
     再把各行像素从左到右拼成完整的一行，前置一个「无过滤」字节后压进同一个 zlib 数据流（即 PNG 的 IDAT）。
     全程只需要一块小画布和一条带的数据，输出图多大都不受浏览器单块画布上限的限制 */
  async function encodePngByBands(width, height, paint, onProgress) {
    const BAND = 512;                      /* 每条带的行数 */
    const COLUMN = 4096;                   /* 小画布的最大宽度 */
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx || typeof CompressionStream === 'undefined') throw new Error('canvas ' + width + 'x' + height);
    const deflate = new CompressionStream('deflate');
    const writer = deflate.writable.getWriter();
    /* 压缩结果边写边读进这个 Promise，避免写满缓冲后互相等待 */
    const compressed = new Response(deflate.readable).arrayBuffer();
    const rowBytes = width * 4 + 1;
    for (let y0 = 0; y0 < height; y0 += BAND) {
      const bandHeight = Math.min(BAND, height - y0);
      const tiles = [];
      for (let x0 = 0; x0 < width; x0 += COLUMN) {
        const tileWidth = Math.min(COLUMN, width - x0);
        canvas.width = tileWidth;          /* 改尺寸会清空画布并重置状态，每块都从头画 */
        canvas.height = bandHeight;
        paint(ctx, x0, y0, tileWidth, bandHeight);
        tiles.push(ctx.getImageData(0, 0, tileWidth, bandHeight));
      }
      const band = new Uint8ClampedArray(rowBytes * bandHeight);
      for (let row = 0; row < bandHeight; row++) {
        let offset = row * rowBytes;
        band[offset] = 0;                  /* 过滤方式：无 */
        offset += 1;
        tiles.forEach((tile) => {
          band.set(tile.data.subarray(row * tile.width * 4, (row + 1) * tile.width * 4), offset);
          offset += tile.width * 4;
        });
      }
      await writer.write(band);
      if (onProgress) onProgress(Math.min(1, (y0 + bandHeight) / height));
    }
    await writer.close();
    const data = new Uint8Array(await compressed);
    const ihdr = new Uint8Array(13);
    const view = new DataView(ihdr.buffer);
    view.setUint32(0, width);
    view.setUint32(4, height);
    ihdr[8] = 8;                           /* 每个通道 8 位 */
    ihdr[9] = 6;                           /* 颜色类型：RGBA */
    return new Blob([
      new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),   /* PNG 文件签名 */
      ...pngChunk('IHDR', ihdr),
      ...pngChunk('IDAT', data),
      ...pngChunk('IEND', new Uint8Array(0)),
    ], { type: 'image/png' });
  }

  const safeName = (text) => text.replace(/[\\/:*?"<>|\s]+/g, '-');
  function downloadBlob(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return url;
  }
  async function exportImages(kind) {
    if (exportBusy) return;
    setExportMenu(false);
    exportBusy = true;
    exportLauncher.setAttribute('aria-busy', 'true');
    try {
      showExportToast(EXPORT.loading);
      const snapshots = await loadSnapshots();
      showExportToast(EXPORT.working);
      const regions = exportRegions(kind);
      const now = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      const stamp = now.getFullYear() + pad(now.getMonth() + 1) + pad(now.getDate()) + '-' + pad(now.getHours()) + pad(now.getMinutes());
      const urls = [];
      const lowRes = new Set();            /* 还在用旧版 1× 快照的页面：导出图里这几张卡会偏糊 */
      const paramMiss = new Set();         /* 带参数却没截到对应状态快照的页面：导出图里用的是不带参数的画面 */
      let reduced = 0;                      /* 因画布较大而降低了清晰度的图数 */
      let minDensity = EXPORT_DENSITY;
      for (const region of regions) {
        /* 当前视图按屏幕上的缩放比例输出；整张画布、单个虚线框按 1:1 输出。
           再乘上输出密度（EXPORT_DENSITY）：每 1 个画布单位画 2×2 个像素，文字才清楚 */
        const viewScale = region.scale || 1;
        const basePixels = region.bounds.w * region.bounds.h * viewScale * viewScale;   /* 密度为 1 时的像素数 */
        const usePng = exportFormat === 'png' || basePixels > JPG_MAX_PIXELS;             /* 超大画布只能走分块编码的 PNG */
        const density = usePng ? EXPORT_DENSITY : Math.max(1, Math.min(EXPORT_DENSITY, Math.sqrt(JPG_MAX_PIXELS / basePixels)));
        if (density < EXPORT_DENSITY) {
          reduced += 1;
          minDensity = Math.min(minDensity, density);
        }
        const scale = viewScale * density;
        const width = Math.max(1, Math.round(region.bounds.w * scale));
        const height = Math.max(1, Math.round(region.bounds.h * scale));
        const prepared = await prepareScene(region.bounds, { skipTitles: kind === 'frames' });
        prepared.scene.cards.forEach((card) => {
          const img = prepared.images.get(card.src || card.file);
          if (img && img.naturalWidth < card.w * 1.5) lowRes.add(card.src || card.file);
        });
        prepared.fellBack.forEach((src) => paramMiss.add(src));
        let blob;
        let ext = 'png';
        if (!usePng) {
          blob = await renderToBlob(prepared, region.bounds, scale, viewScale, 'image/jpeg', 0.92);
          ext = blob.type === 'image/jpeg' ? 'jpg' : 'png';    /* 浏览器不支持 JPG 编码时会退回 PNG */
        } else if (width * height > EXPORT_TILED_ABOVE) {
          /* 大图分块编码，提示里显示进度 */
          blob = await encodePngByBands(width, height,
            (ctx, x0, y0, tileW, tileH) => paintScene(ctx, prepared, region.bounds, scale, viewScale, x0, y0, tileW, tileH),
            (done) => showExportToast(fillText(EXPORT.progress, { percent: Math.round(done * 100) })));
        } else {
          blob = await renderToBlob(prepared, region.bounds, scale, viewScale);
        }
        urls.push(downloadBlob(blob, EXPORT_PREFIX + '-' + safeName(region.name) + '-' + stamp + '.' + ext));
        if (regions.length > 1) await new Promise((resolve) => setTimeout(resolve, 400));   /* 多张连发留点间隔，避免被浏览器拦截 */
      }
      const lowResNote = lowRes.size ? ' ' + fillText(EXPORT.lowRes, { n: lowRes.size }) : '';
      const densityNote = reduced ? ' ' + fillText(EXPORT.densityNote, { n: reduced, d: minDensity.toFixed(1) }) : '';
      const paramNote = paramMiss.size ? ' ' + fillText(EXPORT.paramMiss, { n: paramMiss.size }) : '';
      showExportToast(fillText(regions.length > 1 ? EXPORT.doneMany : EXPORT.doneOne, { n: regions.length }) + ' ' +
        fillText(EXPORT.snapshotAt, { time: snapshots.generatedAt || '-' }) + lowResNote + densityNote + paramNote, false, urls[0]);
    } catch (err) {
      showExportToast(err.message === 'missing' ? EXPORT.missing : fillText(EXPORT.failed, { error: err.message || err }), true);
    } finally {
      exportBusy = false;
      exportLauncher.removeAttribute('aria-busy');
    }
  }

  /* ===== 导出 HTML 画布 =====
     把整个画布（页卡、虚线框、箭头的世界坐标与文字）连同内嵌的快照图片装进一个单文件，
     文档由 资源/导出画布.js 的 画布导出HTML.build 生成；这里只负责备料：快照按实际取到的键去重后内嵌，
     jpg 格式压成 WebP 0.85（比 JPEG 小得多、画质更好），png 格式原样内嵌 */
  async function exportHtml() {
    if (exportBusy) return;
    setExportMenu(false);
    exportBusy = true;
    exportLauncher.setAttribute('aria-busy', 'true');
    try {
      showExportToast(EXPORT.htmlLoading);
      const snapshots = await loadSnapshots();
      const bounds = exportRegions('all')[0].bounds;
      const prepared = await prepareScene(bounds);
      const pages = window.CANVAS_SNAPSHOTS.pages;
      const lowRes = new Set();            /* 还在用旧版 1× 快照的页面：导出文件里这几张卡放大后会偏糊 */
      const paramMiss = new Set();
      prepared.fellBack.forEach((src) => paramMiss.add(src));
      /* 每张卡记下实际取到的快照键：带参数的卡回退到不带参数的快照时，键也跟着回退——
         同一快照（同一页的几个参数状态都回了退、多张卡引用同一标注……）只内嵌一份 */
      const imgBySnapshot = new Map();     /* 快照键 → 解码后的图（jpg 模式重压要用） */
      prepared.scene.cards.forEach((card) => {
        const wanted = card.src || card.file;
        const key = pages[wanted] ? wanted : (pages[card.file] ? card.file : '');
        card.snapshot = key;
        const img = prepared.images.get(wanted);
        if (img && key) imgBySnapshot.set(key, img);
        if (exportFormat === 'jpg') {
          if (img && img.naturalWidth < card.w * 1.5) lowRes.add(key);
        } else {
          /* png 模式不解码，按快照数据里记的像素高判断 */
          const entry = pages[key];
          if (entry && entry.h < card.pageH * 1.5) lowRes.add(key);
        }
      });
      /* 快照内嵌：jpg（体积小）模式把每个快照压成 WebP 0.85——界面截图压成 JPEG 0.92 体积和原 PNG 差不多，
         WebP 只有原来的三分之一到一半、画质还更接近原图；先垫白底再画（快照可能带透明底，
         直接编码透明处会变黑），拿不到 WebP（浏览器不支持编码）或出错就退回原 PNG。
         png 模式原样内嵌、不重编码。同一键只处理一次，逐张让出主线程，提示才能刷新出进度 */
      const keys = Array.from(new Set(prepared.scene.cards.map((card) => card.snapshot).filter(Boolean)));
      const snapshotData = new Map();      /* 快照键 → 内嵌的 data 地址 */
      let webpCount = 0;                   /* 成功压成 WebP 的快照数 */
      let done = 0;
      for (const key of keys) {
        const raw = pages[key].src;
        let dataUrl = raw;
        if (exportFormat === 'jpg') {
          let tile = null;
          try {
            const img = imgBySnapshot.get(key);
            if (img) {
              tile = document.createElement('canvas');
              tile.width = img.naturalWidth;
              tile.height = img.naturalHeight;
              const ctx = tile.getContext('2d');
              if (ctx) {
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, tile.width, tile.height);
                ctx.drawImage(img, 0, 0);
                const blob = await new Promise((resolve) => tile.toBlob(resolve, 'image/webp', 0.85));
                if (blob && blob.type === 'image/webp') {
                  dataUrl = await new Promise((resolve) => {
                    const reader = new FileReader();
                    reader.onload = () => resolve(String(reader.result));
                    reader.onerror = () => resolve(raw);
                    reader.readAsDataURL(blob);
                  });
                }
              }
            }
          } catch (err) { dataUrl = raw; }    /* 压缩失败：退回原 PNG */
          if (tile) { tile.width = 0; tile.height = 0; }    /* 立刻释放画布内存 */
          if (dataUrl !== raw) webpCount += 1;
          done += 1;
          showExportToast(fillText(EXPORT.htmlCompress, { done, total: keys.length }));
          await new Promise((resolve) => setTimeout(resolve, 0));
        }
        snapshotData.set(key, dataUrl);
      }
      /* 每张卡标上所属虚线框的序号（框元素在 _cards 里记着它的页卡元素）：导出文件的目录抽屉按框分组要用 */
      const frameEls = Array.from(world.querySelectorAll('.group-frame'));
      const frameOfCard = new Map();
      frameEls.forEach((el, fi) => (el._cards || []).forEach((c) => frameOfCard.set(c, fi)));
      const elByPos = new Map();
      world.querySelectorAll('.canvas-el[id^="page-"]').forEach((el) => {
        elByPos.set(parseFloat(el.style.left) + ',' + parseFloat(el.style.top), el);
      });
      prepared.scene.cards.forEach((card) => {
        const el = elByPos.get(card.x + ',' + card.y);
        card.frame = el && frameOfCard.has(el) ? frameOfCard.get(el) : -1;
      });
      if (!window.画布导出HTML) throw new Error('画布导出HTML');
      showExportToast(EXPORT.htmlWorking);
      const scene = Object.assign({}, prepared.scene, {
        title: (window.画布清单 && window.画布清单.标题) || 'MO 画布',
        generatedAt: snapshots.generatedAt || '',
        bounds,
        snapshots: Object.fromEntries(snapshotData),
      });
      const html = window.画布导出HTML.build(scene, { theme: collectThemeVars(), strings: EXPORT.viewer, version: 'v1.13' });
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      const now = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      const stamp = now.getFullYear() + pad(now.getMonth() + 1) + pad(now.getDate()) + '-' + pad(now.getHours()) + pad(now.getMinutes());
      const mb = blob.size / 1048576;
      const size = (mb >= 10 ? Math.round(mb) : mb.toFixed(1)) + ' MB';
      const url = downloadBlob(blob, EXPORT_PREFIX + '-' + safeName(EXPORT.html) + '-' + stamp + '.html');
      const lowResNote = lowRes.size ? ' ' + fillText(EXPORT.lowRes, { n: lowRes.size }) : '';
      const paramNote = paramMiss.size ? ' ' + fillText(EXPORT.paramMiss, { n: paramMiss.size }) : '';
      /* jpg 模式带一句压缩情况：压成了 WebP 说压缩了；一张都没成（浏览器不支持）提醒文件会大。
         png 模式两句都不带；一张快照都没有时也不带 */
      const compressNote = exportFormat !== 'jpg' || !keys.length ? '' :
        (webpCount > 0 ? ' ' + EXPORT.htmlCompressedNote : ' ' + EXPORT.htmlNoCompressNote);
      showExportToast(fillText(EXPORT.htmlDone, { size }) + ' ' +
        fillText(EXPORT.htmlSnapshotAt, { time: snapshots.generatedAt || '-' }) + compressNote + lowResNote + paramNote, false, url);
    } catch (err) {
      showExportToast(err.message === 'missing' ? EXPORT.missing : fillText(EXPORT.failed, { error: err.message || err }), true);
    } finally {
      exportBusy = false;
      exportLauncher.removeAttribute('aria-busy');
    }
  }
  /* 实时画布 :root 上的全部 --* 自定义属性，原样注入导出文件的 :root。
     优先读样式表里 :root 规则的声明（http 下读得到）；file:// 下样式表对脚本是跨源的、cssRules 读不了，
     就按模板 :root 现有的变量清单逐个取计算值——模板加了新变量时记得同步这份清单 */
  function collectThemeVars() {
    const found = new Map();
    try {
      Array.from(document.styleSheets).forEach((sheet) => {
        let rules = null;
        try { rules = sheet.cssRules; } catch (err) { return; }    /* 跨源样式表：跳过 */
        Array.from(rules || []).forEach((rule) => {
          if (!(rule instanceof CSSStyleRule) || !rule.style) return;
          const sel = String(rule.selectorText || '');
          const isRoot = sel.split(',').every((s) => { const t = s.trim(); return t === ':root' || t === 'html'; });
          if (!isRoot) return;
          Array.from(rule.style).forEach((name) => {
            if (name.indexOf('--') === 0) found.set(name, rule.style.getPropertyValue(name).trim());
          });
        });
      });
    } catch (err) { /* 样式表读不了：走下面的清单兜底 */ }
    if (!found.size) {
      ['--bg', '--bg-subtle', '--surface', '--surface-raised', '--border', '--border-hover', '--accent', '--accent-dim',
        '--text', '--text-secondary', '--text-tertiary', '--shadow-sm', '--shadow-md', '--shadow-lg', '--shadow-drag',
        '--radius-sm', '--radius-md', '--radius-lg', '--radius-xl', '--font-sans', '--font-mono',
        '--note-bg', '--note-border', '--transition-fast', '--transition-normal'].forEach((name) => {
        const v = exportStyle.getPropertyValue(name).trim();
        if (v) found.set(name, v);
      });
    }
    return Object.fromEntries(found);
  }
  exportMenu.querySelectorAll('[data-export]').forEach((item) => {
    item.addEventListener('click', () => (item.dataset.export === 'html' ? exportHtml() : exportImages(item.dataset.export)));
  });
})();
