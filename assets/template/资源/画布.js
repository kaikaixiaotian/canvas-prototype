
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
         先按经过的空隙给每支箭头排好次序（同一空隙里的第几支、共几支），给每张卡的竖干排好次序，再画 */
      const arrows = [];
      placed.forEach((card, i) => {
        const step = frame.steps[i];
        /* 目标不存在就不画这一支：流程框最后一页写的箭头（没有下一页）、分支的「到」超出范围 */
        if (step.arrow && placed[i + 1]) arrows.push({ from: card, to: placed[i + 1], text: step.arrow, color: step.arrowColor });
        (step.branch || []).forEach((b) => { if (placed[b.to]) arrows.push({ from: card, to: placed[b.to], text: b.text, color: b.color }); });
      });
      const total = Object.create(null);
      arrows.forEach((a) => {
        a.key = laneKey(a.from, a.to);
        total[a.key] = (total[a.key] || 0) + 1;
      });
      /* 竖干：同一张卡同一条边（左缘或右缘）引出的折线，转折点对齐到同一条竖线上。
         同一列、同一行里有几张卡都往同一边引出线时，竖干从近到远一人一条（清单里先出现的卡在前面） */
      const trunkOf = Object.create(null);
      const trunkCount = Object.create(null);
      arrows.forEach((a) => {
        const kind = arrowKind(a.from, a.to);
        if (kind !== 'e' && kind !== 'x') return;          /* 直线、竖直的箭头没有竖干 */
        a.side = (a.to.x + a.to.w / 2) > (a.from.x + a.from.w / 2) ? 'r' : 'l';
        const lane = a.from.col + '|' + a.from.row + '|' + a.side;     /* 这一列这一行、往这一边的所有竖干 */
        const own = lane + '|' + a.from.specIdx;                      /* 这张卡的竖干 */
        if (trunkOf[own] === undefined) {
          trunkOf[own] = trunkCount[lane] || 0;
          trunkCount[lane] = trunkOf[own] + 1;
        }
        a.trunk = trunkOf[own];
      });
      const seen = Object.create(null);
      arrows.forEach((a) => {
        a.n = seen[a.key] || 0;
        seen[a.key] = a.n + 1;
        a.total = total[a.key];
      });
      /* 先把每支箭头的折线都算出来，再画：判断一个转角是不是分叉点，要看同一根竖干上别的箭头 */
      const shapes = arrows.map((a) => arrowShape(a, placed));
      const drawn = [];                    /* 已经画好的箭头：后面的箭头给文字找位置时用它避让 */
      arrows.forEach((a, k) => {
        const shape = shapes[k];
        if (!shape) return;
        const mates = a.trunk === undefined ? [] : shapes.filter((s, j) => s && j !== k
          && arrows[j].trunk === a.trunk && arrows[j].from.specIdx === a.from.specIdx && arrows[j].side === a.side);
        const made = addFlowArrow(a, shape, mates, drawn);
        if (made) drawn.push(made);
      });
      const frameEl = addGroupFrame(frame.title, els, frame.titleColor, frame.titleNote, frame.titleNoteColor);
      flowTop = parseFloat(frameEl.style.top) + frameEl.offsetHeight + GROUP_GAP + GROUP_PAD_TOP + GROUP_LABEL_SPACE;
    });
    /* 画布大标题：清单写了「名称」才显示。画在第一个虚线框的框名上方，左缘与各框名对齐；
       重排（页面尺寸、标注高度变化后）会先清掉旧的再重建。文字里的 \n 换行 */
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
    reuse.slice(cursor).forEach((el) => el.remove());     /* 清单变短时多出来的旧卡片（正常不会发生） */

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

  /* 流程箭头 + 文字。from / to 是两张页面卡在画布上的位置（x、y、w、h；bottom 含标注和编号行；
     colX、colW 是所在列的位置和宽度，row、rowTop、rowBottom、prevRowBottom、nextRowTop 描述所在的行）。
     形态按 to 相对 from 的位置定（见 arrowKind）：
     - 同一行（中线相差不到 80px）：从 from 右缘（to 在右）或左缘（to 在左）水平指向 to；
     - 同一行、上下错开（比如一页扇出的几个结果）：从 from 右缘或左缘偏上 / 偏下的位置出发，
       先横向进入两列之间的空隙，竖向折向 to 的中线高度，再横向指向 to 的左缘或右缘；
     - 不同行又不同列（跨行连线、回环）：走「走廊」——从 from 的边缘进入本列外侧的空隙，
       折到紧挨 to 那一行的行间空隙，横向走过去，再从 to 的上边缘或下边缘进入 to。
       不沿着 to 的中线走，就不会和 to 左右方向上的连线（比如正向的「下一步」）叠成一条双向线；
     - 同一列（叠放、跨行连线）：从 from（连同标注）的下边缘或上边缘竖直指向 to。
     折线箭头的竖段是「竖干」，在本列外侧的空隙里：同一张卡同一条边引出的几支共用一根竖干（转折点对齐，
     分支从竖干上分头拐出去）；同一列同一行里不同卡的竖干从近到远逐条错开，不会叠在一起。
     n / total 是同一个空隙里的第几支、共几支：直线、竖直的箭头多支时线条依次错开，不会叠成一条。
     普通转角用圆弧连过去；竖干上有分支拐出去、同时还有线接着往前走的地方是分叉点，保持直角并点一个圆点。
     文字站在横线上方，不压卡片、也尽量不被别的折线穿过：放不下就在空隙里折行。位置记在 data-label-* 上，导出图片时据此重绘。
     color 是文字的颜色（清单的 箭头文字色、分支里的 文字色），没写沿用样式表的二级灰
     （复用模板的 uid / world 基础设施） */
  /* 箭头形态。两张卡各自的中心线：页卡宽高各不相同，同一行按水平中线对齐、同一列按垂直中线对齐；
     同列用中心线判断而不是左右边缘——同列的两卡宽度不同时，居中后边缘必然错开 */
  function arrowKind(from, to) {
    const dx = (to.x + to.w / 2) - (from.x + from.w / 2);
    const dy = (to.y + to.h / 2) - (from.y + from.h / 2);
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return 'none';
    if (Math.abs(dy) < 80) return dx > 0 ? 'h' : 'hl';            /* 中线相差不到 80px 就当同一行：直线比一小段折线清楚 */
    if (Math.abs(dx) < 2) return dy > 0 ? 'vd' : 'vu';
    if (from.row === to.row) return 'e';                          /* 同一行、上下错开：折线进入 to 的左缘或右缘 */
    return 'x';                                                   /* 不同行又不同列：走走廊 */
  }
  /* 排次序用的「空隙」：箭头经过的两列之间（或两行之间）那一段。同一个空隙里的箭头共用次序——
     不管是从同一张卡扇出的几支，还是两张卡之间一去一回的两支——画的时候才不会叠在一起 */
  function laneKey(from, to) {
    const kind = to ? arrowKind(from, to) : 'none';
    if (kind === 'none') return 'none';
    const a = Math.min(from.col, to.col);
    const b = Math.max(from.col, to.col);
    const r = Math.min(from.row, to.row);
    const s = Math.max(from.row, to.row);
    if (kind === 'h' || kind === 'hl') return 'h|' + from.row + '|' + a + '|' + b;
    if (kind === 'vd' || kind === 'vu') return 'v|' + from.col + '|' + r + '|' + s;
    return 'd|' + a + '|' + b + '|' + r + '|' + s;
  }
  /* 同一行的折线箭头，最后那段横线（在 to 的中线高度上）会不会穿过别的卡：to 和 from 隔着别的列时就会 */
  function pathBlocked(from, to, rightward, placed) {
    if (!placed) return false;
    const toCY = to.y + to.h / 2;
    return placed.some((c) => c && c.row === to.row
      && toCY > c.y && toCY < c.y + c.h
      && (rightward ? (c.x < to.x && c.x + c.w > from.x + from.w) : (c.x + c.w > to.x + to.w && c.x < from.x)));
  }
  const known = (v) => v !== null && v !== undefined;
  /* 走走廊时走哪条行间空隙、从 to 的哪条边进入：取紧挨 to 那一行的一侧——
     to 在上面就走它下方的空隙、从它的下边缘进入；to 在下面就走它上方的空隙、从它的上边缘进入；
     同一行时优先走下方，没有下一行再走上方。两侧都没有空隙返回 null */
  function corridorPlan(from, to) {
    if (to.row < from.row && known(to.nextRowTop)) {
      return { yc: (to.rowBottom + to.nextRowTop) / 2, fromTop: false };
    }
    if (to.row > from.row && known(to.prevRowBottom)) {
      return { yc: (to.prevRowBottom + to.rowTop) / 2, fromTop: true };
    }
    if (from.row === to.row && known(to.nextRowTop)) {
      return { yc: (to.rowBottom + to.nextRowTop) / 2, fromTop: false };
    }
    if (from.row === to.row && known(to.prevRowBottom)) {
      return { yc: (to.prevRowBottom + to.rowTop) / 2, fromTop: true };
    }
    return null;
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
  /* 文字框和一条横平竖直的线段是否相交（四周留 4px 余量） */
  function rectHitsSeg(r, p, q) {
    const minX = Math.min(p[0], q[0]);
    const maxX = Math.max(p[0], q[0]);
    const minY = Math.min(p[1], q[1]);
    const maxY = Math.max(p[1], q[1]);
    return r.x < maxX + 4 && r.x + r.w > minX - 4 && r.y < maxY + 4 && r.y + r.h > minY - 4;
  }
  /* 文字框是否碰到已画好的箭头（线段或文字），或自己这支箭头的折线（竖段可能正好穿过文字） */
  function rectBlocked(r, drawn, selfLine) {
    if (selfLine && selfLine.some((p, i) => i && rectHitsSeg(r, selfLine[i - 1], p))) return true;
    return (drawn || []).some((item) => {
      if (item.line.some((p, i) => i && rectHitsSeg(r, item.line[i - 1], p))) return true;
      const b = item.label;
      return !!b && r.x < b.x + b.w + 8 && r.x + r.w > b.x - 8 && r.y < b.y + b.h + 8 && r.y + r.h > b.y - 8;
    });
  }
  /* 在一条横向线段上方给文字找个位置：以中点为先，文字框（底边离线 ARROW_LABEL_GAP）被
     折线穿过、或压到已放好的文字时，就从中点向两边各试几个位置。返回文字框中心的 x */
  function labelSpot(x0, x1, y, textW, textH, drawn, selfLine) {
    const lo = Math.min(x0, x1) + textW / 2 + 8;
    const hi = Math.max(x0, x1) - textW / 2 - 8;
    const mid = (lo + hi) / 2;
    if (hi <= lo) return mid;
    const box = (cx) => ({ x: cx - textW / 2, y: y - ARROW_LABEL_GAP - textH, w: textW, h: textH });
    const hits = (cx) => rectBlocked(box(cx), drawn, selfLine);
    if (!hits(mid)) return mid;
    for (let step = 12; step <= (hi - lo) / 2 + 12; step += 12) {
      if (mid + step <= hi && !hits(mid + step)) return mid + step;
      if (mid - step >= lo && !hits(mid - step)) return mid - step;
    }
    return mid;                          /* 都不行就留在中点：文字底下垫画布底色，仍然可读 */
  }
  /* 箭头的折线：从哪出发、竖干在哪、从哪进目标卡。画之前先都算出来——判断一个转角是不是分叉点，
     要看同一根竖干上别的箭头（见 addFlowArrow） */
  function arrowShape(a, placed) {
    const n = a.n || 0;
    const total = a.total || 1;
    const from = a.from;
    const to = a.to;
    const kind = arrowKind(from, to);
    if (kind === 'none') return null;
    const fromCX = from.x + from.w / 2;
    const fromCY = from.y + from.h / 2;
    const toCX = to.x + to.w / 2;
    const toCY = to.y + to.h / 2;
    const rightward = toCX > fromCX;
    const upward = toCY < fromCY;
    /* 竖干离本列边缘的距离：a.trunk 是这张卡的竖干在空隙里的次序（同一张卡的箭头共用一根，所以同一个值）；
       没排竖干的旧调用退回按箭头次序逐支错开 */
    const offset = 80 + Math.min(a.trunk === undefined ? n : a.trunk, 10) * 22;
    let line;          /* 折线各端点（世界坐标），最后一点是箭头尖 */
    let dir;           /* 箭头尖朝向 */
    let spec;          /* 文字怎么放：left 是文字左边缘（竖线用）；x0 / x1 / y 是可以站文字的横线段 */
    if (kind === 'h' || kind === 'hl') {
      /* 同一行：从 from 右缘（to 在右）或左缘（to 在左）水平指向 to；一去一回两支时上下错开 */
      const ly = fromCY - 22 + Math.min(n, 6) * 44;             /* 线的高度 */
      const x0 = rightward ? from.x + from.w + 8 : from.x - 8;
      const x1 = rightward ? to.x - 9 : to.x + to.w + 9;
      if (Math.abs(x1 - x0) < 30) return null;
      line = [[x0, ly], [x1, ly]];
      dir = rightward ? 'right' : 'left';
      /* 文字在线上方、两列之间的空隙里；比空隙宽就折行 */
      spec = { x0, x1, y: ly, maxW: Math.abs(x1 - x0) - 14 };
    } else if (kind === 'vd' || kind === 'vu') {
      /* 同一列：从 from（连同标注）的下边缘向下、或上边缘向上，指向 to */
      const down = kind === 'vd';
      const x = fromCX - 20 + Math.min(n, 4) * 22;
      const y0 = down ? from.bottom + 8 : from.y - 8;
      const y1 = down ? to.y - 9 : to.bottom + 9;
      if (Math.abs(y1 - y0) < 24) return null;
      line = [[x, y0], [x, y1]];
      dir = down ? 'down' : 'up';
      /* 文字放在线的右侧（两段卡之间的空隙里），左边缘让过同一段里靠右的几条线；
         一上一下两支同时存在时，文字一个放在前段、一个放在后段 */
      const t = total > 1 ? 0.2 + (0.6 * n) / (total - 1) : 0.5;
      spec = { left: fromCX - 20 + 22 * Math.min(Math.max(total - 1, n), 4) + 14, y: Math.min(y0, y1) + Math.abs(y1 - y0) * t };
    } else {
      /* 出发点：平时在离 from 中线 200px 处，不出卡片 */
      let startY = upward ? Math.max(from.y + 24, fromCY - 200) : Math.min(from.y + from.h - 24, fromCY + 200);
      const xEdge = rightward ? from.x + from.w : from.x;      /* 出发点：from 的右缘或左缘 */
      const plan = kind === 'x' ? corridorPlan(from, to)
        : (pathBlocked(from, to, rightward, placed) ? corridorPlan(from, to) : null);
      /* 竖干在本列外侧的空隙里（离列缘 offset）：两列之间总是空的，不会穿到本列里比这张卡宽的叠放卡上 */
      const xs = (rightward ? from.colX + from.colW : from.colX) + (rightward ? offset : -offset);
      if (plan) {
        /* 走走廊：from 的边缘 → from 所在列外侧的空隙 → 紧挨 to 那一行的行间空隙 → 从 to 的上边缘或下边缘进入 */
        const yc = plan.yc + Math.min(n, 6) * 22;
        /* 入口落在 to 靠右的四分之一处：避开 to 中线上可能有的竖直箭头 */
        const xe = Math.min(to.x + to.w * 0.75 + Math.min(n, 6) * 22, to.x + to.w - 12);
        line = [[xEdge, startY], [xs, startY], [xs, yc], [xe, yc], [xe, plan.fromTop ? to.y - 9 : to.y + to.h + 9]];
        dir = plan.fromTop ? 'down' : 'up';
        /* 文字站在行间空隙里那段长横线的上方，不骑在线上；太宽就折行 */
        spec = { x0: xs, x1: xe, y: yc, maxW: Math.abs(xe - xs) - 18 };
      } else {
        /* to 的中线离得太近时把出发点挪到离它 40px 的位置，竖段不会缩成负数 */
        startY = upward ? Math.max(startY, toCY + 40) : Math.min(startY, toCY - 40);
        const xEnd = rightward ? to.x - 9 : to.x + to.w + 9;    /* 箭头尖：to 的左缘或右缘 */
        if (Math.abs(xEnd - xs) < 40) return null;
        line = [[xEdge, startY], [xs, startY], [xs, toCY], [xEnd, toCY]];
        dir = rightward ? 'right' : 'left';
        /* 文字站在最后那段横线的上方、靠近箭头尖的地方（扇出的每支终点高度不同，文字不会互相穿越） */
        spec = { x0: xs, x1: xEnd, y: toCY, nearEnd: true, maxW: Math.abs(xEnd - xs) - 18 };
      }
    }
    return { kind, line, dir, spec, rightward };
  }

  /* 一条线段是否从中间穿过某个点：点在线段上，但不在线段两端 */
  function segPasses(p0, p1, p) {
    const minX = Math.min(p0[0], p1[0]);
    const maxX = Math.max(p0[0], p1[0]);
    const minY = Math.min(p0[1], p1[1]);
    const maxY = Math.max(p0[1], p1[1]);
    if (p[0] < minX - 0.5 || p[0] > maxX + 0.5 || p[1] < minY - 0.5 || p[1] > maxY + 0.5) return false;
    return (p[0] - minX > 0.5 && maxX - p[0] > 0.5) || (p[1] - minY > 0.5 && maxY - p[1] > 0.5);
  }
  const round2 = (v) => Math.round(v * 100) / 100;
  /* 折线 → 路径（画布、导出图片、导出 HTML 画的是同一条）。普通转角用圆弧连过去，半径不超过相邻两段的一半；
     junction 标出的转角是分叉点——那里还有别的线接着往前走，保持直角，两条线才分得开 */
  function linePath(pts, junction, radius) {
    let d = `M${round2(pts[0][0])} ${round2(pts[0][1])}`;
    for (let i = 1; i < pts.length - 1; i += 1) {
      const p = pts[i];
      const a = pts[i - 1];
      const b = pts[i + 1];
      const l1 = Math.hypot(p[0] - a[0], p[1] - a[1]);
      const l2 = Math.hypot(b[0] - p[0], b[1] - p[1]);
      const r = l1 < 0.01 || l2 < 0.01 || junction[i - 1] ? 0 : Math.min(radius, l1 / 2, l2 / 2);
      if (!r) {
        d += ` L${round2(p[0])} ${round2(p[1])}`;
        continue;
      }
      d += ` L${round2(p[0] - (p[0] - a[0]) / l1 * r)} ${round2(p[1] - (p[1] - a[1]) / l1 * r)}`
        + ` Q${round2(p[0])} ${round2(p[1])} ${round2(p[0] + (b[0] - p[0]) / l2 * r)} ${round2(p[1] + (b[1] - p[1]) / l2 * r)}`;
    }
    const end = pts[pts.length - 1];
    return d + ` L${round2(end[0])} ${round2(end[1])}`;
  }

  /* 画一支箭头：折线（带圆弧的路径）、分叉点的圆点、箭头尖、文字。
     mates 是同一根竖干上别的箭头的折线：某个转角处有它们的线段从中间穿过，说明线到那里还接着往前走——这是分叉点 */
  function addFlowArrow(a, shape, mates, drawn) {
    const pad = 12;                          /* 箭头和文字四周留的余量 */
    const line = shape.line;
    const dir = shape.dir;
    const spec = shape.spec;
    const rightward = shape.rightward;
    const color = a.color;
    const text = a.text === undefined || a.text === null ? '' : String(a.text);
    const junction = line.slice(1, -1).map((p) => mates.some((m) => m.line.some((q, i) => i && segPasses(m.line[i - 1], q, p))));

    /* 文字：先按可用宽度折行，再定位置（站在横线上方，不被别的线穿过、不压已放好的文字） */
    const rows = text.length ? (spec.maxW > 0 && labelTextWidth(text) > spec.maxW ? wrapLabel(text, spec.maxW) : [text]) : [];
    const textW = rows.length ? Math.max(...rows.map(labelTextWidth)) : 0;
    const textH = rows.length * ARROW_LABEL_LINE;
    let lx = 0;                                      /* 文字框左上角（世界坐标） */
    let ly = 0;
    let onLine = false;                              /* 找不到空位时垫画布底色，线不从字中间穿过 */
    if (rows.length) {
      if (spec.left !== undefined) {
        lx = spec.left;
        ly = spec.y - textH / 2;
      } else {
        ly = spec.y - ARROW_LABEL_GAP - textH;
        let cx;
        if (spec.nearEnd) {
          cx = rightward ? spec.x1 - 10 - textW / 2 : spec.x1 + 10 + textW / 2;
          /* 文字宽到把竖段罩住时，退回在整段横线上找位置 */
          if (rectBlocked({ x: cx - textW / 2, y: ly, w: textW, h: textH }, drawn, line)) {
            cx = labelSpot(spec.x0, spec.x1, spec.y, textW, textH, drawn, line);
          }
        } else {
          cx = labelSpot(spec.x0, spec.x1, spec.y, textW, textH, drawn, line);
        }
        lx = cx - textW / 2;
        onLine = rectBlocked({ x: lx - 6, y: ly, w: textW + 12, h: textH }, drawn, line);
      }
    }

    /* 元素的范围：包住折线和文字，四周留余量；折线换成元素内的坐标 */
    const xs = line.map((p) => p[0]).concat(rows.length ? [lx - 6, lx + textW + 6] : []);
    const ys = line.map((p) => p[1]).concat(rows.length ? [ly, ly + textH] : []);
    const left = Math.floor(Math.min(...xs) - pad);
    const top = Math.floor(Math.min(...ys) - pad);
    const w = Math.ceil(Math.max(...xs) + pad) - left;
    const h = Math.ceil(Math.max(...ys) + pad) - top;
    const pts = line.map((p) => [p[0] - left, p[1] - top]);
    /* 箭头尖是折线最后一点；三角形的底边在它后面 13px、宽 16px */
    const tip = pts[pts.length - 1];
    const back = { right: [-13, 0], left: [13, 0], down: [0, -13], up: [0, 13] }[dir];
    const side = { right: [0, 8], left: [0, 8], down: [8, 0], up: [8, 0] }[dir];
    const head = [
      [tip[0] + back[0] + side[0], tip[1] + back[1] + side[1]],
      tip,
      [tip[0] + back[0] - side[0], tip[1] + back[1] - side[1]],
    ];
    const el = document.createElement('div');
    el.className = 'canvas-el canvas-arrow';
    el.id = uid('flowArrow');
    el.style.left = left + 'px';
    el.style.top = top + 'px';
    el.style.width = w + 'px';
    el.style.height = h + 'px';
    el.dataset.labelX = lx - left;
    el.dataset.labelY = ly - top;
    el.dataset.labelW = textW + 12;
    el.dataset.labelH = textH;
    el.dataset.labelOnLine = onLine ? '1' : '0';
    const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const point = (pt) => pt.join(' ');
    /* 折线画成一条路径：普通转角是圆弧，分叉点是直角；每个分叉点上一个圆点 */
    const path = linePath(pts, junction, ARROW_CORNER);
    const dots = line.filter((p, i) => i > 0 && i < line.length - 1 && junction[i - 1])
      .map((p) => [round2(p[0] - left), round2(p[1] - top)]);
    /* 文字一般站在线的上方；实在找不到空位时才垫一层画布底色，线不从字中间穿过。每一折行是一个 div */
    const labelHtml = rows.length
      ? `<div class="arrow-label${onLine ? ' is-on-line' : ''}" style="left:${lx - 6 - left}px;top:${ly - top}px;width:${textW + 12}px;">${rows.map((t) => `<div>${esc(t)}</div>`).join('')}</div>`
      : '';
    el.innerHTML = `${labelHtml}
      <svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" fill="none" style="position:absolute;inset:0;overflow:visible;">
        <path class="arrow-line" d="${path}" stroke="var(--accent)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
        ${dots.map((p) => `<circle class="arrow-dot" cx="${p[0]}" cy="${p[1]}" r="${ARROW_DOT}" fill="var(--accent)"/>`).join('')}
        <path class="arrow-head" d="M${point(head[0])} L${point(head[1])} L${point(head[2])} Z" fill="var(--accent)"/>
      </svg>`;
    /* 文字颜色用属性赋值：写错的值被样式表忽略，仍按默认色显示 */
    if (color && rows.length) el.querySelector('.arrow-label').style.color = String(color);
    world.appendChild(el);
    makeDraggable(el);
    return { line, label: rows.length ? { x: lx - 6, y: ly, w: textW + 12, h: textH } : null };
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
    document.title = (manifest.标题 || 'MO 画布') + ' · 模板v1.11';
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
      const pathEl = el.querySelector('.arrow-line');          /* 流程箭头的折线（带圆角）是一条路径；旧式连线是若干 line */
      return Object.assign(boxOf(el), {
        /* 文字逐行记录：流程箭头的文字在 .arrow-label 里，一折行一个 div；旧式连线只有一个 div */
        rows: labelEl
          ? Array.from(labelEl.children).map((row) => row.textContent.trim())
          : Array.from(el.children).filter((child) => child.tagName === 'DIV').map((child) => child.textContent.trim()),
        labelColor: labelEl ? (labelEl.style.color || '') : '',     /* 文字颜色：清单的 箭头文字色 / 分支 文字色，没写为空 */
        /* 流程箭头的折线：路径（元素内坐标）和分叉点的圆点；旧式连线逐段记录 */
        lines: Array.from(el.querySelectorAll('line')).map(lineAttrs),
        path: pathEl ? pathEl.getAttribute('d') : '',
        pathStroke: pathEl ? cssColor(pathEl.getAttribute('stroke')) : '',
        dots: Array.from(el.querySelectorAll('.arrow-dot')).map((dot) => ({
          x: +dot.getAttribute('cx'), y: +dot.getAttribute('cy'), r: +dot.getAttribute('r') || ARROW_DOT, fill: cssColor(dot.getAttribute('fill')),
        })),
        /* 文字框的位置由 addFlowArrow 记在 data-label-* 上；旧式连线没有记录，按居中、贴顶处理 */
        label: labelEl
          ? { x: +el.dataset.labelX, y: +el.dataset.labelY, w: +el.dataset.labelW, h: +el.dataset.labelH, legacy: false, onLine: el.dataset.labelOnLine === '1' }
          : { x: el.offsetWidth / 2, y: 16, legacy: true, onLine: el.dataset.labelOnLine === '1' },
        heads: Array.from(el.querySelectorAll('path')).filter((head) => head !== pathEl).map((head) => ({
          points: (head.getAttribute('d').match(/-?[\d.]+/g) || []).map(Number),
          fill: cssColor(head.getAttribute('fill')),
        })),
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
    arrows.forEach((a) => {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineWidth = Math.max(2, 2 / scale);
      a.lines.forEach((line) => {
        ctx.strokeStyle = line.stroke;
        ctx.beginPath();
        ctx.moveTo(a.x + line.x1, a.y + line.y1);
        ctx.lineTo(a.x + line.x2, a.y + line.y2);
        ctx.stroke();
      });
      if (a.path) {
        /* 流程箭头的折线（带圆角）是一条路径 */
        ctx.strokeStyle = a.pathStroke;
        ctx.lineJoin = 'round';
        ctx.translate(a.x, a.y);
        ctx.stroke(new Path2D(a.path));
        ctx.translate(-a.x, -a.y);
      }
      (a.dots || []).forEach((dot) => {
        /* 分叉点的圆点：线宽放大时（缩小导出）圆点跟着放大 */
        ctx.fillStyle = dot.fill;
        ctx.beginPath();
        ctx.arc(a.x + dot.x, a.y + dot.y, Math.max(dot.r, ctx.lineWidth * 1.25), 0, Math.PI * 2);
        ctx.fill();
      });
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
      if (a.rows && a.rows.length) {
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
        } else {
          /* 流程箭头：按页面上量好的文字框画，字号、行高也和页面一致，折行逐行画 */
          if (a.label.onLine) {            /* 找不到空位的文字：先垫一块画布底色把线遮住 */
            ctx.fillStyle = cssColor('var(--bg)');
            ctx.fillRect(a.x + a.label.x, a.y + a.label.y, a.label.w, a.label.h);
          }
          ctx.fillStyle = a.labelColor || cssColor('var(--text-secondary)');
          ctx.font = ARROW_LABEL_SIZE / scale + 'px ' + FONT_SANS;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          a.rows.forEach((row, i) => ctx.fillText(row, a.x + a.label.x + a.label.w / 2, a.y + a.label.y + ARROW_LABEL_LINE / 2 + ARROW_LABEL_LINE * i));
        }
      }
      ctx.restore();
    });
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
      const html = window.画布导出HTML.build(scene, { theme: collectThemeVars(), strings: EXPORT.viewer, version: 'v1.11' });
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
