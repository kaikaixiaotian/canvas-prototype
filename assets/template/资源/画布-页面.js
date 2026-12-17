
/* ═══════════════════════════════════════════════════════════
   画布引擎 · 页面卡：addPageFrame / placePageFrame（卡片元素）、页面尺寸、
   标注卡高度、懒加载（进入视野才建 iframe）、白屏缓解。
   挂到 window.画布引擎（E）上的跨模块接口：
     E.addPageFrame / E.placePageFrame   排版模块建卡、复用卡时调用
     E.pageSizeOf / E.laidOut / E.annotHeights / E.annotHUsed
     E.indexEntryOf / E.索引页面表 / E.索引标注表   排版模块取尺寸、查索引用
     E.scheduleLazy / E.nudgeFramesAfterZoom / E.LAZY_MIN_ZOOM
     E.DEFAULT_PAGE_W / E.DEFAULT_PAGE_H
   ═══════════════════════════════════════════════════════════ */
(() => {
  const E = window.画布引擎;
  const world = E.dom.world;
  const viewport = E.dom.viewport;

  /* 页卡的默认尺寸：页面没报尺寸、清单也没写「宽度」「高度」时使用 */
  const DEFAULT_PAGE_W = 1440;
  const DEFAULT_PAGE_H = 900;

  /* ===== API: addPageFrame — 独立原型卡片（画布内只读预览，双击放大） =====
     卡片建好时只有白底占位（页面名称写在占位里），等它进入视野再由懒加载创建 iframe（见下面
     「懒加载」一段）；页面地址记在 data-src、data-file 里，截图、导出都从这两个属性取 */
  let _pageNum = 0;
  const esc = (s) => String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* 2.3：用户在拼页面里改过的页打标记。页面索引.js 的「改动」记着每页还在生效的改动条数（拼页面保存时写进
     页面改动.js，verify 同步进索引），改过的卡右上角挂一个「改过 N 处」的角标——agent 改这些页面时要保留
     用户的改动，体检会核对（user.edit-lost） */
  function 标用户改动(el, src) {
    const 表 = (window.页面索引 && window.页面索引.改动) || {};
    const n = Number(表[String(src === undefined || src === null ? '' : src).split('?')[0]]) || 0;
    const 旧 = el.querySelector('.page-edited');
    if (旧) 旧.remove();
    el.classList.toggle('is-user-edited', n > 0);
    if (n > 0) {
      const b = document.createElement('span');
      b.className = 'page-edited';
      b.textContent = '改过 ' + n + ' 处';
      b.title = '这一页有 ' + n + ' 处是用户在拼页面里改的：改这个页面时要保留，verify 会核对（见项目根 页面改动.js）';
      el.appendChild(b);
    }
  }

  function addPageFrame(x, y, w, h, label, src, num, isAnnot, labelColor) {
    _pageNum++;
    const labelNum = num || String(_pageNum).padStart(2, '0');
    const el = document.createElement('div');
    el.className = 'canvas-el';
    el.id = E.uid('page');
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    el.style.width = w + 'px';
    el.style.height = (h + 40) + 'px';
    el.dataset.file = src.split('?')[0];
    el.dataset.src = src;
    if (isAnnot) el.dataset.annot = '1';      /* 标注卡的标记由调用方显式传入：原型卡的地址也带 canvas=1，不能再靠地址判断 */
    el.title = '双击放大：' + el.dataset.file;
    el._pageLabel = label;
    el._lazy = 'ph';                        /* 占位状态：进入视野后由懒加载换成 iframe */
    el.innerHTML = `<div class="design-page" style="width:${w}px;height:${h}px;">
      <div class="page-ph"><span class="page-ph-name">${esc(label)}</span></div>
    </div>
    <div class="page-label"><span class="label-num">${esc(labelNum)}</span>${esc(label)}</div>`;
    if (!isAnnot) 标用户改动(el, src);        /* 要在 innerHTML 之后：角标是挂进卡片里的 */
    /* 标题色（页卡的 标题色、标注卡的 标注名称色）用属性赋值：写错的值被样式表忽略，按默认色显示 */
    if (labelColor) el.querySelector('.page-label').style.color = labelColor;
    world.appendChild(el);
    el.addEventListener('dblclick', () => {
      if (performance.now() < E.view.suppressPageDblClickUntil) return;
      ensureFrame(el);                       /* 双击聚焦的卡片立即加载，不排队 */
      /* 笔记区正开着且就是这张卡时（原生双击发生在卡下方的编号条上，或按着 Ctrl/⌘ 双击），
         和页面转发的双击一样按「卡 + 右侧笔记区」整体取景，面板不会被挤出视口；
         留位宽由 画布-笔记.js 给，没有笔记区时按原来的单卡取景 */
      const notes = window.画布笔记;
      const aside = notes && typeof notes.asideFor === 'function' ? notes.asideFor(el) : 0;
      E.focusPage(el, aside > 0 ? { aside: aside } : undefined);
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
      label.innerHTML = `<span class="label-num">${esc(spec.num)}</span>${esc(spec.label)}`;
      label.style.color = spec.labelColor || '';
    }
    el._pageLabel = spec.label;
    const ph = el.querySelector('.page-ph-name');
    if (ph) ph.textContent = spec.label;
    if (!el.dataset.annot && spec.src) {
      el.dataset.file = String(spec.src).split('?')[0];
      el.dataset.src = spec.src;
      标用户改动(el, spec.src);
    }
    return el;
  }
  E.addPageFrame = addPageFrame;
  E.placePageFrame = placePageFrame;

  /* ===== 懒加载：卡片进入「视口向外扩 50%」的区域、缩放不低于 0.08 时才创建 iframe =====
     没加载的卡片显示白底占位（页面名称写在占位里）；进入区域的卡片按离视口中心由近到远排队，
     同时最多 6 个在加载。同时存活的 iframe 超过 60 个时，把离视口最远、又在视野外的卸掉（移除
     iframe，回到占位）。缩放低于 0.08 时不创建新的 iframe，已加载的保留——最小缩放 3% 全图取景
     时一张都不加载，正好避开画布缩小时 iframe 白屏花屏的问题。双击聚焦的卡片立即加载，不排队。
     排版之后卡片复用原元素（重排不重新加载），卸掉再进视野会重新创建 iframe */
  const LAZY_ZONE = 0.5;          /* 视口每一边向外扩的比例 */
  const LAZY_MIN_ZOOM = 0.08;     /* 低于这个缩放不再创建 iframe */
  const LAZY_MAX_LOADING = 6;     /* 同时处于「加载中」的 iframe 上限 */
  const LAZY_MAX_ALIVE = 60;      /* 同时存活的 iframe 上限 */
  E.LAZY_MIN_ZOOM = LAZY_MIN_ZOOM;
  let lazyQueue = [];             /* 排队等加载的卡片（按离视口中心由近到远） */
  let loadingCount = 0;           /* 已创建、还没加载完的 iframe 数 */
  let lazyScheduled = false;

  /* 卡片的世界坐标矩形（宽高含卡片下方 40px 的编号留白，多算一点不妨碍相交判断） */
  function cardRect(el) {
    return { x: parseFloat(el.style.left), y: parseFloat(el.style.top), w: el.offsetWidth, h: el.offsetHeight };
  }
  /* 矩形到一点的最短距离（矩形外是到边的距离，矩形内是 0） */
  function distToRect(r, px, py) {
    return Math.hypot(Math.max(r.x - px, 0, px - r.x - r.w), Math.max(r.y - py, 0, py - r.y - r.h));
  }
  /* 给卡片真正创建 iframe：占位 → 加载中 → 就绪。load / error 都算加载完，队伍继续走 */
  /* 2.0 双轨：.page.js 的卡片经声明页壳加载；dataset.src/file 保持清单文件名
     （快照键、目录抽屉、笔记、尺寸上报匹配都不变），只有 iframe 实际地址换成壳 */
  function frameSrcOf(src) {
    const m = String(src || '').match(/^(原型\/[^?]+\.page\.js)(\?|$)/);
    if (!m) return src;
    /* 查询串必须用 & 接到壳地址后（壳已有 页 参数；用 ? 会把 canvas=1 吞进 页 值里，桥不激活） */
    const qs = src.indexOf('?') >= 0 ? src.slice(src.indexOf('?') + 1) : 'canvas=1';
    return '资源/声明页.html?页=' + encodeURIComponent('../' + m[1]) + '&' + qs;
  }
  function ensureFrame(el) {
    if (!el.isConnected || el._lazy && el._lazy !== 'ph') return;
    const page = el.querySelector('.design-page');
    if (!page) return;
    const f = document.createElement('iframe');
    f.src = frameSrcOf(el.dataset.src);
    f.title = el._pageLabel || '';
    f.style.cssText = 'display:block;width:100%;height:100%;border:0;pointer-events:none;background:#fff;';
    const done = () => {
      if (el._lazy !== 'loading') return;          /* 等加载的时候已被卸掉：什么都不做 */
      el._lazy = 'ready';
      loadingCount -= 1;
      E.updateLiveDiag();
      pumpLazyQueue();
      scheduleLazy();                              /* 队列排空后存活数可能超过上限：查一遍该卸的 */
    };
    f.addEventListener('load', done);
    f.addEventListener('error', done);
    const ph = page.querySelector('.page-ph');
    page.insertBefore(f, ph || null);
    if (ph) ph.remove();
    el._frame = f;
    el._frameCreatedAt = performance.now();
    el._lazy = 'loading';
    loadingCount += 1;
    E.updateLiveDiag();
  }
  /* 卸掉卡片的 iframe，回到白底占位 */
  function removeFrame(el) {
    if (el._lazy === 'loading') loadingCount -= 1;
    if (el._frame) { el._frame.remove(); el._frame = null; }
    const page = el.querySelector('.design-page');
    if (page && !page.querySelector('.page-ph')) {
      const ph = document.createElement('div');
      ph.className = 'page-ph';
      ph.innerHTML = '<span class="page-ph-name"></span>';
      ph.querySelector('.page-ph-name').textContent = el._pageLabel || '';
      page.appendChild(ph);
    }
    el._lazy = 'ph';
    E.updateLiveDiag();
  }
  /* 队列里还有空位就继续发车。缩放已经落到 0.08 以下时不再创建新的 iframe：把队列清掉 */
  function pumpLazyQueue() {
    if (E.view.zoom < LAZY_MIN_ZOOM) {
      lazyQueue = [];
      return;
    }
    while (loadingCount < LAZY_MAX_LOADING && lazyQueue.length) {
      const el = lazyQueue.shift();
      if (!el || !el.isConnected || el._lazy !== 'ph') continue;
      ensureFrame(el);
    }
  }
  /* 平移缩放停稳后各查一遍（rAF 合帧）：谁该加载、谁该卸掉 */
  function lazyCheck() {
    const cards = Array.from(world.querySelectorAll('.canvas-el[id^="page-"]'));
    if (!cards.length) return;
    const vr = viewport.getBoundingClientRect();
    const zone = {
      x: vr.left - vr.width * LAZY_ZONE,
      y: vr.top - vr.height * LAZY_ZONE,
      w: vr.width * (1 + LAZY_ZONE * 2),
      h: vr.height * (1 + LAZY_ZONE * 2),
    };
    const cx = vr.left + vr.width / 2;
    const cy = vr.top + vr.height / 2;
    const queued = [];
    const evictable = [];
    let alive = 0;
    cards.forEach((el) => {
      const r = cardRect(el);
      const sr = { x: r.x * E.view.zoom + E.view.panX, y: r.y * E.view.zoom + E.view.panY, w: r.w * E.view.zoom, h: r.h * E.view.zoom };
      const inZone = sr.x < zone.x + zone.w && sr.x + sr.w > zone.x && sr.y < zone.y + zone.h && sr.y + sr.h > zone.y;
      const inView = sr.x < vr.right && sr.x + sr.w > vr.left && sr.y < vr.bottom && sr.y + sr.h > vr.top;
      if (el._lazy && el._lazy !== 'ph') alive += 1;
      if (el._lazy === 'ph' && E.view.zoom >= LAZY_MIN_ZOOM && inZone) queued.push({ el, d: distToRect(sr, cx, cy) });
      if (el._lazy && el._lazy !== 'ph' && !inView) evictable.push({ el, d: distToRect(sr, cx, cy) });
    });
    queued.sort((a, b) => a.d - b.d);
    lazyQueue = queued.map((q) => q.el);
    pumpLazyQueue();
    if (alive > LAZY_MAX_ALIVE) {
      evictable.sort((a, b) => b.d - a.d);
      for (let i = 0; i < evictable.length && alive > LAZY_MAX_ALIVE; i += 1) {
        removeFrame(evictable[i].el);
        alive -= 1;
      }
    }
    softEnterFrames(cards, vr);
  }
  function scheduleLazy() {
    if (lazyScheduled) return;
    lazyScheduled = true;
    requestAnimationFrame(() => { lazyScheduled = false; lazyCheck(); });
  }
  E.scheduleLazy = scheduleLazy;

  /* ===== 白屏缓解（按推测做的缓解，未经真机验证）=====
     画布用 transform 整体缩放，浏览器对强缩小的 iframe 常不重绘，出现白块/花屏。
     缩放停稳 250ms 后把可视卡片的 iframe 短暂隐藏再显示，逼浏览器重建它的绘制表面；
     之后才进入视野的卡片（缩放仍低于 0.6）也补做一次；刚创建不到 300ms 的 iframe 不做。 */
  let nudgeTimer = 0;
  let nudgedAtZoom = 0;
  function nudgeFramesAfterZoom() {
    clearTimeout(nudgeTimer);
    nudgeTimer = setTimeout(() => {
      if (E.view.zoom === nudgedAtZoom || E.view.zoom >= 0.6) return;
      nudgedAtZoom = E.view.zoom;
      const vr = viewport.getBoundingClientRect();
      const now = performance.now();
      world.querySelectorAll('.canvas-el[id^="page-"] iframe').forEach((f) => {
        const el = f.closest('.canvas-el[id^="page-"]');
        if (!el || now - (el._frameCreatedAt || 0) < 300) return;    /* 创建不到 300ms 的不做 */
        const r = f.getBoundingClientRect();
        if (r.right < vr.left || r.left > vr.right || r.bottom < vr.top || r.top > vr.bottom) return;
        f.style.display = 'none';
        requestAnimationFrame(() => { f.style.display = ''; });
      });
    }, 250);
  }
  E.nudgeFramesAfterZoom = nudgeFramesAfterZoom;
  /* 懒加载之后才进入视野的卡片：加载好的那一刻缩放还低于 0.6 的话，稍等片刻补做一次 */
  function softEnterFrames(cards, vr) {
    if (E.view.zoom >= 0.6) return;
    const now = performance.now();
    cards.forEach((el) => {
      const f = el._frame;
      if (!f || el._softEnter) return;
      if (now - (el._frameCreatedAt || 0) < 300) return;
      const r = cardRect(el);
      const sr = { x: r.x * E.view.zoom + E.view.panX, y: r.y * E.view.zoom + E.view.panY, w: r.w * E.view.zoom, h: r.h * E.view.zoom };
      const inView = sr.x < vr.right && sr.x + sr.w > vr.left && sr.y < vr.bottom && sr.y + sr.h > vr.top;
      if (!inView) return;
      el._softEnter = true;
      setTimeout(() => {
        const f = el._frame;
        if (!f || !el.isConnected) return;
        f.style.display = 'none';
        requestAnimationFrame(() => { f.style.display = ''; });
      }, 250);
    });
  }

  /* ===== 标注卡高度 =====
     高度不用登记也不用在画布里预量：优先用「页面索引.js」里按宽度记的高度，
     标注页加载后自己的联动脚本 postMessage 报来的（annot-h）更准，收下后和排版时用的不一样就重排。 */
  const annotHeights = new Map();      /* 标注文件名 → 内容高度（px，标注页自己报的） */
  const annotHUsed = new Map();        /* 最近一次排版每个标注用的高度 */
  E.annotHeights = annotHeights;
  E.annotHUsed = annotHUsed;
  let annotRelayoutTimer = 0;
  window.addEventListener('message', (e) => {
    const d = e.data;
    if (!d || d.type !== 'annot-h' || typeof d.file !== 'string' || typeof d.h !== 'number') return;
    /* 标注页在自己的卡片里刚加载完时，偶尔还没来得及排版、量出来是 0（画布越大越容易出现）。
       标注总有内容，0 不是真实高度：收下会把标注卡压成一条、下面的卡错位，这样的消息直接丢掉。
       不是有限数、或离谱地高（比页面尺寸的上限 20000 还高）的也不收——页面报来的值不采信，
       这张标注卡沿用索引里的高度 */
    if (!(d.h > 0) || !isFinite(d.h) || d.h > 20000) return;
    const h = Math.max(56, Math.round(d.h));
    annotHeights.set(d.file, h);
    if (annotHUsed.get(d.file) === h) return;        /* 和排版时用的一样：不用动 */
    if (!annotHUsed.has(d.file)) return;             /* 画布上没挂这份标注 */
    /* 排过版了、报来的高度却和排版时的不一样（比如索引里没有、当时按兜底高度排的）：整体重排。
       标注变高时，它下面的卡、锚点、后面的虚线框都跟着让开，虚线框之间不会叠到一起
       （以前只把标注卡本身改高，框跟着变高，会压到下一个虚线框上）。
       几张标注卡先后报来，合并成一次 */
    clearTimeout(annotRelayoutTimer);
    annotRelayoutTimer = setTimeout(E.relayout, 150);
  });

  /* ===== 页面尺寸：取自「页面索引.js」，页面加载后自己报的为准 =====
     每页可以有自己的尺寸（桌面 1440×900、大屏 1920×1080、手机 390×844、长页面……）。
     排版直接用索引里记的尺寸，不再离屏加载页面测量；页面底部的「画布联动脚本」
     用 postMessage 把 { type: 'page-size', file, w, h } 报给画布，报了就修正——
     索引没赶上页面的改动时也不会显示错。取值顺序：
       页面自报的尺寸 → 索引 宽/高 → 清单「宽度」「高度」→ 默认 1440×900。
     双击打开（file://）时浏览器不允许画布直接读取卡片里页面的内容，所以要由页面自己报告。
     标注卡的宽度和它所挂的页卡一致，高度在页卡宽度下取值。 */
  const reportedSizes = new Map();       /* 原型文件名 → 页面报告的 { w, h } */

  /* ===== 页面索引（可选）：项目根的「页面索引.js」，由扫描 原型\、标注\ 自动生成 =====
     记着每个页面的名称、尺寸和每份标注按宽度的高度。文件缺失（旧项目、还没生成）时
     照旧工作：尺寸退回清单与默认值，名称用文件名。索引的键是不带参数的页面路径 */
  const 页面索引数据 = (window.页面索引 && typeof window.页面索引 === 'object') ? window.页面索引 : null;
  const 索引页面表 = (页面索引数据 && 页面索引数据.页面) || null;
  const 索引标注表 = (页面索引数据 && 页面索引数据.标注) || null;
  E.索引页面表 = 索引页面表;
  E.索引标注表 = 索引标注表;
  /* 在一张索引表里查记录：路径去掉 ? 后面的参数再查，兼容被 URL 编码过一次的键 */
  function indexEntryOf(table, path) {
    if (!table) return null;
    const key = String(path).split('?')[0];
    let got = table[key];
    if (!got) {
      try { got = table[decodeURIComponent(key)]; } catch (err) { got = undefined; }
    }
    return got || null;
  }
  E.indexEntryOf = indexEntryOf;
  /* 索引里记的页面尺寸（没有就返回 null，让调用方退回清单与默认值） */
  function indexedSize(path) {
    const entry = indexEntryOf(索引页面表, path);
    if (!entry) return null;
    const w = Number(entry.宽);
    const h = Number(entry.高);
    return (isFinite(w) && w >= 40 && isFinite(h) && h >= 40) ? { w: Math.round(w), h: Math.round(h) } : null;
  }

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
  /* 一页页卡的宽高（清单「页面」里的一项）：
     页面自报的尺寸优先；页面还没报（或没加载）时用索引「宽」「高」；
     索引里没有的页面用清单「宽度」「高度」兜底；都没有按默认值 */
  function pageSizeOf(page) {
    const reported = reportedSizes.get(E.annotFileBase(page.文件));
    const indexed = indexedSize(page.文件);
    return {
      w: (reported && reported.w) || (indexed && indexed.w) || parseSize(page.宽度) || DEFAULT_PAGE_W,
      h: (reported && reported.h) || (indexed && indexed.h) || parseSize(page.高度) || DEFAULT_PAGE_H,
    };
  }
  E.pageSizeOf = pageSizeOf;
  E.DEFAULT_PAGE_W = DEFAULT_PAGE_W;
  E.DEFAULT_PAGE_H = DEFAULT_PAGE_H;

  /* 页面报来的尺寸随时都收：排版之后才报来的也不丢。
     报来的尺寸和排版时用的一样（索引记对了）就不动，不一样（索引没赶上页面的改动、
     当时按清单或默认尺寸排的）就重排一次补上 */
  const laidOut = new Map();               /* 原型文件名 → 排版时用的 { w, h } */
  E.laidOut = laidOut;
  let relayoutTimer = 0;
  window.addEventListener('message', (e) => {
    const d = e.data;
    if (!d || d.type !== 'page-size' || typeof d.file !== 'string') return;
    const size = cleanSize(d.w, d.h);
    if (!size) return;
    const known = reportedSizes.get(d.file);
    if (known && known.w === size.w && known.h === size.h) return;        /* 和已经知道的一样，不用处理 */
    reportedSizes.set(d.file, size);
    const used = laidOut.get(d.file);
    if (!used) return;                                                     /* 还没排版，或者不是这个项目里的页面 */
    const now = pageSizeOf({ 文件: d.file });
    if (now.w === used.w && now.h === used.h) return;                      /* 清单里手写了尺寸：以清单为准，不用重排 */
    clearTimeout(relayoutTimer);
    relayoutTimer = setTimeout(E.relayout, 300);                           /* 几页先后报来时，合并成一次重排 */
  });
})();
