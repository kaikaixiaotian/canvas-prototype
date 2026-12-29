
/* ═══════════════════════════════════════════════════════════
   画布引擎 · 导出：导出图片（整个画布 / 各虚线框 / 当前视图）和导出 HTML 画布。
   collectScene（从画布元素收集要画进图里的东西）、各类 draw、分块编码 PNG、
   exportImages、exportHtml、collectThemeVars、导出菜单。
   快照不在这里加载：经 资源/快照源.js 的 画布快照源 按键取（快照/_webp 里的图片文件，
   缺了兜底到旧的 快照/快照数据.js）；导出 HTML 时新快照原样内嵌、不重压。
   导出 HTML 时还带笔记（第二期）：有本地服务时经 GET api/notes/export 取笔记包，
   解析头部、当场把正文渲染成 HTML（图片内嵌 data 地址、片段内嵌 sandbox iframe）放进
   scene.notes；正文里的 x-page 页面嵌入块只认清单里的页面（尺寸取卡片、地址是
   NOTE_PAGE_MARK 内部记号），查看器按记号从页面池挂 srcdoc；没有本地服务或请求
   失败照旧导出、提示去启动器。
   HTML 画布的文档由 资源/导出画布.js 的 画布导出HTML.build 生成（运行时才调用，载入顺序在它前面）。
   挂到 window.画布引擎（E）上的接口：无（本模块自己接菜单，只读 E 的共享状态）。
   ═══════════════════════════════════════════════════════════ */
(() => {
  const E = window.画布引擎;
  const world = E.dom.world;
  const viewport = E.dom.viewport;
  const exportStyle = E.themeStyle;
  const 快照源 = window.画布快照源;        /* 资源/快照源.js：快照图片文件 + 旧包兜底的统一来源 */

  /* ===== 导出图片 =====
     画布里的原型卡是实时 iframe，浏览器不允许网页直接取用其中的像素，所以导出时用每个页面的预渲染快照拼图：
     快照经 画布快照源 按键取（快照/_webp 里的图片文件，缺了再兜底到旧的 快照/快照数据.js）。
     虚线框、箭头、编号不靠快照，按画布元素当前的位置重新绘制，所以拖动、调整过的布局也能如实导出。 */
  const EXPORT = E.UI_STRINGS.export;
  /* 导出图片文件名前缀，来自清单 */
  const EXPORT_PREFIX = (window.画布清单 && window.画布清单.导出文件名) || '画布';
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
  const snapshotImages = new Map();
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
  /* 快照源模块的提示回调：统一起导出 toast */
  const hooks = { 提示: (文字, 是否错误) => showExportToast(文字, 是否错误) };
  /* 交互版导出：打包器（window.导出打包器）是否已经选到项目根（file:// 下判断要不要弹框） */
  function 打包器已可用() {
    const p = window.导出打包器;
    return !!(p && (!p.是否本地文件() || p.已选根()));
  }
  /* file:// 下快照文件夹的选择状态（自己记一份，好判断这次点导出会不会弹框）：
     true 已选到、这次打开期间两个选择框都不再弹；false 上次取消/选错、下次还会弹；null 还没弹过。
     http 打开时始终是 null（快照源用不上选文件夹） */
  let 文件夹已记住 = null;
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

  /* 画布上要画进图片的东西：原型卡（含编号）、虚线框、箭头连线、画布大标题 */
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
    const arrows = Array.from(world.querySelectorAll('.canvas-el[id^="flowArrow-"]')).map((el) => {
      const labelEl = el.querySelector('.arrow-label');
      const pathEl = el.querySelector('.arrow-line');          /* 流程箭头的折线（带圆角、跨线弧、断口）是一条路径 */
      const headAttrs = (head) => ({
        points: (head.getAttribute('d').match(/-?[\d.]+/g) || []).map(Number),
        fill: cssColor(head.getAttribute('fill')),
      });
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
        /* 自动流转（2.3）：清单里写了 自动 的箭头 / 分支，画成虚线 */
        auto: !!m.auto,
        dots: m.marks.map((mk) => ({
          x: mk.x, y: mk.y, r: mk.r, kind: mk.kind,
          fill: cssColor(mk.kind === 'ring' ? 'var(--bg)' : 'var(--accent)'),
          stroke: mk.kind === 'ring' ? cssColor('var(--accent)') : '',
        })),
        /* 文字框（元素内坐标）。vertical：竖线的文字竖排，rows 是一列一列的文字，第一列贴线；side：文字在线的右侧（1）还是左侧（-1） */
        label: m.label ? { x: m.label.x, y: m.label.y, w: m.label.w, h: m.label.h, legacy: false, onLine: m.label.onLine, vertical: !!m.label.vertical, side: m.label.side || 0 } : null,
        heads: Array.from(el.querySelectorAll('.arrow-head')).map(headAttrs),
      });
    });
    const titles = Array.from(world.querySelectorAll('.canvas-maintitle')).map((el) => Object.assign(boxOf(el), {
      text: el.textContent,
      size: parseFloat(el.style.fontSize) || E.MAIN_TITLE_SIZE,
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

  /* 虚线框标题在画布上的位置：框名不换行，比框宽就伸到框外，导出范围要把它算进去
     （以前只按框算，按框导出时伸出去的部分被裁掉）。标题是框的绝对定位子元素，offsetLeft / Top 相对框 */
  const frameTitleBox = (el) => {
    const t = el.querySelector('.group-frame-title');
    return t ? { x: parseFloat(el.style.left) + t.offsetLeft, y: parseFloat(el.style.top) + t.offsetTop, w: t.offsetWidth, h: t.offsetHeight } : null;
  };

  /* 三种导出范围：整个画布 / 每个虚线框各一张（按从上到下、从左到右的顺序）/ 当前视图（按屏幕缩放比例原样输出） */
  function exportRegions(kind) {
    if (kind === 'view') {
      return [{
        name: EXPORT.view,
        bounds: { x: -E.view.panX / E.view.zoom, y: -E.view.panY / E.view.zoom, w: viewport.clientWidth / E.view.zoom, h: viewport.clientHeight / E.view.zoom },
        scale: E.view.zoom,
      }];
    }
    const frameEls = Array.from(world.querySelectorAll('.group-frame'));
    if (kind === 'frames') {
      return frameEls
        .map((el) => ({ name: frameTitleText(el), bounds: padded(unionOf([boxOf(el), frameTitleBox(el)].filter(Boolean)), 40) }))
        .sort((a, b) => a.bounds.y - b.bounds.y || a.bounds.x - b.bounds.x);
    }
    const scene = collectScene();
    const titleBoxes = frameEls.map(frameTitleBox).filter(Boolean);    /* 伸到框外的框名也在整张画布里 */
    return [{ name: EXPORT.all, bounds: padded(unionOf(scene.cards.concat(scene.frames, scene.arrows, scene.titles, titleBoxes)), 80) }];
  }

  /* 画布静态展示标记 canvas=1 不参与快照取材：同一页面的不同参数状态各自成键 */
  const snapshotKey = (src) => String(src).replace(/[?&]canvas=1/g, "").replace(/\?$/, "");

  /* 每个导出入口共用：先等选文件夹的 Promise 落定（框是在点击事件里同步弹的，见文件末尾），
     再等快照来源就绪。来源为 none（快照/_webp 没图、旧包也没有）时提示怎么办并返回 null，
     调用方直接结束：不算异常，控制台也不报错 */
  async function 准备快照源(pick) {
    const picked = await pick;
    if (picked.记住 === true) {
      /* 刚选到文件夹（上次导出可能缓存过旧包的图）才清缓存；已记住时缓存仍然有效 */
      if (文件夹已记住 !== true) snapshotImages.clear();
      文件夹已记住 = true;
    } else if (picked.跳过) {
      文件夹已记住 = null;                   /* http 打开：用不上选文件夹 */
    } else {
      文件夹已记住 = false;                  /* 取消或选错：下次导出还会弹 */
    }
    const info = await 快照源.就绪(hooks);
    if (info.来源 === 'none') {
      showExportToast(快照源.是否本地文件() ? EXPORT.missing + EXPORT.missingPick : EXPORT.missing, true);
      return null;
    }
    return info;
  }
  /* 取一张快照并解码：走 画布快照源.取字节（新文件 → 旧包、键本身 → 回退键），
     Blob 挂到 objectURL 上喂给 Image，decode() 提前解成位图，正式绘制时不用再逐张解码。
     返回 { img, exact, 来源 }；成功结果按 Promise 缓存（同键复用），失败不缓存，补上快照后可以直接重试 */
  function snapshotImage(key, fallbackKey) {
    if (!snapshotImages.has(key)) {
      snapshotImages.set(key, 快照源.取字节(key, fallbackKey).then(async (got) => {
        const url = URL.createObjectURL(got.blob);
        const img = new Image();
        img.src = url;
        try {
          if (img.decode) await img.decode();
          else await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = reject; });
          return { img: img, exact: got.exact, 来源: got.来源 };
        } finally {
          URL.revokeObjectURL(url);         /* decode 完位图已在内存里，地址可以撤了 */
        }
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
  /* 画布大标题（清单「名称」）：逐行画（文字里的 \n 换行），字号、行高和页面上显示的一致。
     页面上整块标题靠 transform-origin: left bottom 反向缩放：块底不动、往上长，字号和行距在屏幕上都不变小。
     照这个口径画：行从块底往上排，行距和字号一样除以 scale。以前行距按画布单位、从块顶往下排，
     导出当前视图时缩放越小行越密，多行标题叠在一起，整块还往下沉压到第一个框名；1:1 导出（scale = 1）不受影响 */
  function drawMainTitle(ctx, titles, scale) {
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    titles.forEach((t) => {
      const size = t.size || E.MAIN_TITLE_SIZE;
      const rows = String(t.text).split('\n');
      const line = size * E.MAIN_TITLE_LINE;          /* 屏幕上的行高（输出图像素 ÷ 密度），不随缩放变 */
      const bottom = t.y + rows.length * line;        /* 块底：排版时的 titleBottom，页面上不动的那个边 */
      ctx.fillStyle = t.color || cssColor('var(--accent)');
      ctx.font = '600 ' + size / scale + 'px ' + E.FONT_SANS;
      rows.forEach((row, i) => ctx.fillText(row, t.x, bottom - (rows.length - i) * line / scale));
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
      ctx.font = '600 ' + 16 / scale + 'px ' + E.FONT_SANS;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      /* 基线照页面的排法：框名底边贴在框线上方 28px（画布单位，随缩放变小），字身再往上 7px
         （输出图像素，不随缩放变——页面靠 transform-origin: left bottom 反向缩放，字在屏幕上不变小）。
         1:1 时仍是框线上方 35px。以前整个 35px 都按输出图像素画：导出当前视图时缩放越小框名离框线越远，
         往上撞到大标题 */
      const baseline = top - 28 - 7 / scale;
      ctx.fillText(f.title, f.x, baseline);
      /* 附注跟在标题后面，按附注色画（未指定颜色时默认红） */
      if (f.note) {
        ctx.fillStyle = f.noteColor || '#F5222D';
        ctx.fillText(f.note, f.x + ctx.measureText(f.title).width, baseline);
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
        /* 流程箭头的折线（带圆角、跨线弧、断口）是一条路径；走不通的兜底连线、自动流转的线画成虚线 */
        ctx.strokeStyle = a.pathStroke;
        if (a.dashed || a.auto) ctx.setLineDash([6 / scale, 6 / scale]);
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
      /* 流程箭头：按页面上量好的文字框画，字号、行高也和页面一致，折行逐行画 */
      if (a.label.onLine) {            /* 找不到空位的文字：先垫一块画布底色把线遮住 */
        ctx.fillStyle = cssColor('var(--bg)');
        ctx.fillRect(a.x + a.label.x, a.y + a.label.y, a.label.w, a.label.h);
      }
      ctx.fillStyle = a.labelColor || cssColor('var(--text-secondary)');
      ctx.font = E.ARROW_LABEL_SIZE / scale + 'px ' + E.FONT_SANS;
      ctx.textAlign = 'center';
      /* 文字的竖直位置照页面的排法算：每行行高 ARROW_LABEL_LINE，字体的上下伸出居中在行里，基线 = 行顶 + (行高 − 上伸 − 下伸) / 2 + 上伸。
         直接按字身中线对齐的话，「/」「，」这类不在字身正中的符号会比页面上偏高十来个像素。
         字号是按输出密度折算过的，量出来的上伸、下伸要乘回密度才是画布单位 */
      const metric = ctx.measureText('字');
      const byBaseline = typeof metric.fontBoundingBoxAscent === 'number' && typeof metric.fontBoundingBoxDescent === 'number';
      const ascent = metric.fontBoundingBoxAscent * scale;
      const descent = metric.fontBoundingBoxDescent * scale;
      const baseline = (k) => a.y + a.label.y + E.ARROW_LABEL_LINE * k
        + (byBaseline ? (E.ARROW_LABEL_LINE - ascent - descent) / 2 + ascent : E.ARROW_LABEL_LINE / 2);
      ctx.textBaseline = byBaseline ? 'alphabetic' : 'middle';
      if (a.label.vertical) {
        /* 竖线的文字竖排：一列一列画，一个字一格（行高同横排），列宽 LABEL_COL，第一列贴着线 */
        const n = a.rows.length;
        a.rows.forEach((col, c) => {
          const cx = a.x + a.label.x + ((a.label.side < 0 ? n - 1 - c : c) + 0.5) * E.LABEL_COL;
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
        ctx.font = 16 / scale + 'px ' + E.FONT_SANS;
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
      ctx.font = 10 / scale + 'px ' + E.FONT_MONO;
      const numWidth = ctx.measureText(card.num).width;
      ctx.fillText(card.num, card.x, top);
      ctx.globalAlpha = 1;
      ctx.fillStyle = card.labelColor || cssColor('var(--text-tertiary)');
      ctx.font = '500 ' + 11 / scale + 'px ' + E.FONT_SANS;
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
    const metas = new Map();                /* 快照键 → { exact, 来源 }：低清判断、走没走旧包的判断用 */
    const fellBack = [];                    /* 带参数、却没找到对应状态快照的卡片：导出图里用的是它不带参数的画面 */
    await Promise.all(scene.cards.map((card) => snapshotImage(card.src, card.file)
      .catch(() => null)
      .then((got) => {
        if (!got) return;
        images.set(card.src || card.file, got.img);
        metas.set(card.src || card.file, got);
        if (!got.exact && card.src !== card.file) fellBack.push(card.src);
      })));
    return { scene, images, metas, fellBack };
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
  async function exportImages(kind, pick) {
    if (exportBusy) return;
    setExportMenu(false);
    exportBusy = true;
    exportLauncher.setAttribute('aria-busy', 'true');
    try {
      /* 先等选文件夹：file:// 下弹框期间保留「请在弹出的窗口里选择…」的提示，不急着起「正在生成」 */
      const snapInfo = await 准备快照源(pick);
      if (!snapInfo) return;                /* 什么快照都没有：提示已给，直接结束 */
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
          const key = card.src || card.file;
          const img = prepared.images.get(key);
          const meta = prepared.metas.get(key);
          /* 只有旧包的快照才可能是旧版 1× 密度（新文件按 2 倍截，不用判断） */
          if (img && meta && meta.来源 === 'legacy' && img.naturalWidth < card.w * 1.5) lowRes.add(key);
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
        fillText(EXPORT.snapshotAt, { time: snapInfo.生成时间 || '-' }) + lowResNote + densityNote + paramNote, false, urls[0]);
    } catch (err) {
      showExportToast(fillText(EXPORT.failed, { error: err.message || err }), true);
    } finally {
      exportBusy = false;
      exportLauncher.removeAttribute('aria-busy');
    }
  }

  /* ===== 带笔记的导出（第二期）：本地服务的笔记包 → scene.notes =====
     有本地服务（window.画布本地服务.令牌，本地服务注入 index.html）时 GET api/notes/export，
     请求头 x-canvas-token 带令牌，拿回 { ok, 笔记: [{ 文件, 文本 }], 附件: [{ 标识, 类型, 数据 }] }。
     每篇 .md 在导出时解析头部（页面 / 组件 / 名称 / 路径 / 位置 / 修订）和正文，空正文的不算有笔记；
     正文当场渲染成 HTML：window.笔记渲染(正文, { 地址, 片段, 页面信息, 页面地址 })——地址把
     _附件/<标识>.<扩展名> 换成 data 地址（base64 直接拼），片段换成 sandbox="allow-same-origin"
     的 srcdoc iframe（内容做 HTML 属性转义、没有 allow-scripts，片段里的脚本不会执行），
     x-page 页面嵌入块从 页面信息 / 页面地址 拿尺寸和内部记号（只有清单里的页面给，
     见 渲染笔记正文）。导出文件里因此
     不用带渲染器，也不依赖相对路径。没有本地服务（file:// 双击打开、预览服务）或请求失败：
     照旧不带笔记导出，提示一句去启动器导；失败只 warn 不抛，控制台没有未处理的错误。
     scene.notes = { pages: { <页面名>: [ { key, name, path, n, rect, rev, html } ] } }：
     rect = 头部 位置（x, y · w×h，页面 CSS 像素、文档坐标）取整，没有 = null；
     n = 页内序号（按接口返回的清单顺序，从 1 起）；rev = 头部 修订；html = 导出时渲染好的正文 */
  const NOTE_EXPORT = {
    apiPath: 'api/notes/export',
    fileHint: '带笔记的导出请从启动器打开。',
    keyLine: '组件标识：{key}',
    badgeLabel: '打开笔记',
  };
  const NOTE_MIME = {
    png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
    webp: 'image/webp', svg: 'image/svg+xml', html: 'text/html',
  };
  /* x-page 页面嵌入的内部记号（画布-导出与导出画布两边一致）：渲染好的笔记 HTML 里
     iframe.note-page-frame 的 src 是 NOTE_PAGE_MARK + 页路径 [+ ?scene=状态]。
     查看器认得这个记号：按页路径从页面池（scene.pages）取打包好的模板挂 srcdoc，
     状态经参数垫片给页面（和页卡 iframe 同一套）；没有记号的 src 不会被当成页面嵌入 */
  const NOTE_PAGE_MARK = 'canvas-page:';
  /* HTML 属性 / 文本转义（srcdoc 属性值和渲染兜底都要过） */
  const escNoteHtml = (text) => String(text === undefined || text === null ? '' : text)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  /* base64 → UTF-8 文本（HTML 片段附件） */
  function 笔记附件文本(b64) {
    try {
      const bin = atob(String(b64 || ''));
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
      return new TextDecoder().decode(bytes);
    } catch (err) { return ''; }
  }
  /* 解析一篇笔记 .md：返回 { 页面, 组件, 卡片, 名称, 路径, 修订, rect, 正文 } 或 null
     （没有头部、没有组件、正文为空都不算有笔记）。头部是第一个 --- 到第二个 --- 之间的
     「键: 值」行；位置格式 x, y · w×h，四个数取整。卡片 = 清单里的「文件」原样（可带 ?参数），
     旧笔记没写这一行 = 底页卡 */
  function 解析笔记文本(text) {
    const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r\n|\n|\r/);
    if ((lines[0] || '').trim() !== '---') return null;
    const head = {};
    let i = 1;
    for (; i < lines.length; i += 1) {
      if (lines[i].trim() === '---') { i += 1; break; }
      const m = /^([^:：]+):(?:\s*)([\s\S]*)$/.exec(lines[i]);
      if (m) head[m[1].trim()] = m[2].trim();
    }
    const 正文 = lines.slice(i).join('\n').trim();
    if (!正文 || !head.组件) return null;
    let rect = null;
    const pm = /^\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*·\s*(-?[\d.]+)\s*×\s*(-?[\d.]+)\s*$/.exec(head.位置 || '');
    if (pm) rect = { x: Math.round(+pm[1]), y: Math.round(+pm[2]), w: Math.round(+pm[3]), h: Math.round(+pm[4]) };
    const 修订 = /^\d+$/.test(String(head.修订 || '')) ? +head.修订 : undefined;
    return {
      页面: String(head.页面 || '').trim(),
      组件: String(head.组件).trim(),
      卡片: String(head.卡片 || '').trim(),
      名称: String(head.名称 || '').trim(),
      路径: String(head.路径 || '').trim(),
      修订,
      rect,
      正文,
    };
  }
  /* 正文渲染成 HTML。笔记渲染.js 暂时不认 选项（地址 / 片段 / 页面信息 / 页面地址）时，
     图片退化为替代文字、片段退化为代码块、x-page 退化为占位说明，导出本身不受影响
     （渲染器升级后自动生效）；渲染器缺失或抛错：整篇退回转义后的纯文本段落 */
  function 渲染笔记正文(正文, attachments, 页面查询) {
    const 选项 = {
      地址: (相对地址) => {
        const m = /^_附件\/([^\\/]+?)\.(?:png|jpe?g|gif|webp|svg)$/i.exec(String(相对地址 || '').trim());
        const hit = m && attachments.get(m[1].toLowerCase());
        return (hit && hit.dataUrl) || '';
      },
      片段: (标识) => {
        const hit = attachments.get(String(标识 || '').trim().toLowerCase());
        if (!hit || hit.类型 !== 'html' || !hit.html) return '';
        return '<iframe class="enote-frag" sandbox="allow-same-origin" srcdoc="' + escNoteHtml(hit.html) + '" title="HTML 片段"></iframe>';
      },
      /* x-page 页面嵌入（重构方案 3.6 / 5.9）：只有清单里的页面（画布上有卡、且不是标注卡）
         才给尺寸和地址——iframe 的 src 写一个查看器认得的内部记号（页路径 + scene），
         导出画布.js 按记号从页面池挂 srcdoc；不在清单里的页面 / 外部地址拿不到尺寸，
         渲染器输出占位说明，任何外部地址都不会进导出文件 */
      页面信息: (路径) => {
        const 尺寸 = 页面查询 && 页面查询.尺寸.get(String(路径 || '').trim());
        if (!尺寸) return null;
        return { 宽: 尺寸.宽, 高: 尺寸.高, 地址: NOTE_PAGE_MARK + String(路径 || '').trim() };
      },
      页面地址: (路径, 状态) => {
        const p = String(路径 || '').trim();
        return NOTE_PAGE_MARK + p + (状态 ? '?scene=' + encodeURIComponent(String(状态)) : '');
      },
    };
    if (typeof window.笔记渲染 !== 'function') return '<p>' + escNoteHtml(正文) + '</p>';
    try { return String(window.笔记渲染(正文, 选项) || ''); }
    catch (err) { return '<p>' + escNoteHtml(正文) + '</p>'; }
  }
  /* 取笔记包并整理：返回 { cards, 总数 }；没有本地服务返回 null。请求 / 解析失败向上抛，
     由调用方接住（不中断导出）。笔记按画布卡片分组：头部写了「卡片」就用它，
     旧笔记（没写）归到底页卡——画布上那张不带参数的卡。
     页面查询给 x-page 嵌入用：页路径 → { 宽, 高 }（卡片尺寸，pageH 已去掉编号留白），
     只收画布上的原型卡（标注卡不进页面池，嵌它没有页面可挂）。 */
  async function 取导出笔记(sceneCards) {
    const svc = window.画布本地服务;
    if (!svc || !svc.令牌) return null;
    /* 经 服务客户端.js 的 画布服务.请求 发（服务重启过、令牌作废时它自己取新令牌重试）；没有它就普通 fetch */
    const 发 = window.画布服务 && typeof window.画布服务.请求 === 'function' ? window.画布服务.请求 : fetch;
    const resp = await 发(NOTE_EXPORT.apiPath, { cache: 'no-store', headers: { 'x-canvas-token': String(svc.令牌) } });
    if (!resp.ok) throw new Error('HTTP ' + resp.status);
    const pack = await resp.json();
    if (!pack || pack.ok !== true || !Array.isArray(pack.笔记)) throw new Error('响应格式不对');
    const attachments = new Map();       /* 标识（小写）→ { 类型, dataUrl? | html? } */
    (Array.isArray(pack.附件) ? pack.附件 : []).forEach((a) => {
      if (!a || typeof a.标识 !== 'string' || !a.标识 || typeof a.数据 !== 'string' || !a.数据) return;
      const 类型 = String(a.类型 || '').toLowerCase();
      if (类型 === 'html') attachments.set(a.标识.toLowerCase(), { 类型, html: 笔记附件文本(a.数据) });
      else if (NOTE_MIME[类型]) attachments.set(a.标识.toLowerCase(), { 类型, dataUrl: 'data:' + NOTE_MIME[类型] + ';base64,' + a.数据 });
    });
    const 页面名 = (src) => {
      const base = String(src).split('?')[0];
      return base.slice(base.lastIndexOf('/') + 1).replace(/\.(html|page\.js)$/i, '');
    };
    const 底页卡 = new Map();           /* 页面名 → 画布上不带参数的那张卡 */
    const 页面尺寸 = new Map();         /* 页路径 → { 宽, 高 }（清单里的页面才查得到，见上） */
    const 归一卡地址 = (src) => {
      const s = String(src || '');
      const q = s.indexOf('?');
      if (q < 0) return s;
      const base = s.slice(0, q);
      const params = s.slice(q + 1).split('&').filter((kv) => kv && kv.split('=')[0] !== 'canvas');
      return params.length ? base + '?' + params.join('&') : base;
    };
    (sceneCards || []).forEach((c) => {
      if (c.annot) return;
      if (c.file && !页面尺寸.has(c.file)) {
        页面尺寸.set(c.file, { 宽: c.w > 0 ? c.w : 0, 高: c.pageH > 0 ? c.pageH : Math.max(0, (c.h || 0) - 40) });
      }
      const src = 归一卡地址(c.src || c.file || '');
      if (!src || src.indexOf('?') >= 0) return;
      const name = 页面名(src);
      if (!底页卡.has(name)) 底页卡.set(name, src);
    });
    const cards = {};
    let count = 0;
    pack.笔记.forEach((item) => {
      if (!item || typeof item.文本 !== 'string') return;
      const parsed = 解析笔记文本(item.文本);
      if (!parsed) return;               /* 空正文 = 没有笔记：不进导出 */
      const page = parsed.页面 || String(item.文件 || '').split('/')[0].trim();
      if (!page) return;
      const cardSrc = parsed.卡片 || 底页卡.get(page) || '';
      if (!cardSrc) return;              /* 画布上没有这张卡：不带笔记 */
      if (!cards[cardSrc]) cards[cardSrc] = [];
      const entry = {
        key: parsed.组件,
        name: parsed.名称 || parsed.组件,
        path: parsed.路径 || parsed.名称 || parsed.组件,
        rect: parsed.rect,
        rev: parsed.修订,
        html: 渲染笔记正文(parsed.正文, attachments, { 尺寸: 页面尺寸 }),
      };
      cards[cardSrc].push(entry);
      count += 1;
    });
    Object.keys(cards).forEach((cardSrc) => {
      cards[cardSrc].forEach((entry, i) => { entry.n = i + 1; });   /* 卡内序号：按清单顺序，从 1 起 */
    });
    return { cards, 总数: count };
  }

  /* ===== 导出 HTML 画布（单文件 · 真页面内嵌 + 快照兜底）=====
     页卡是内嵌的真实页面：HTML 页与 .page.js 声明页都由打包器内嵌进单文件，
     交互不丢；打包失败的卡和标注卡退回快照图。file:// 打开时要选一次项目根文件夹
     （快照文件夹也从里面顺带读）；http 打开全程不用选。 */
  async function exportHtml(pick) {
    if (exportBusy) return;
    setExportMenu(false);
    exportBusy = true;
    exportLauncher.setAttribute('aria-busy', 'true');
    const 打包器 = window.导出打包器;
    try {
      if (!打包器) throw new Error('导出打包器');
      const picked = await pick;
      if (picked && picked.记住 === false) {
        showExportToast(EXPORT.htmlCancel, true);
        return;
      }
      /* file:// 刚选的项目根：文件列表同时喂给快照源（快照给兜底卡用）。
         根里一个快照都没有也照常导出（允许为空：真页面卡不靠快照） */
      if (picked && picked.记住 === true && picked.文件列表) {
        await 快照源.用根文件夹(picked.文件列表);
      }
      const snapInfo = await 快照源.就绪(hooks);
      showExportToast(EXPORT.htmlLoading);
      const bounds = exportRegions('all')[0].bounds;
      const prepared = await prepareScene(bounds);
      if (!prepared.scene.cards.length) {
        showExportToast(EXPORT.htmlNoPages, true);
        return;
      }
      /* 笔记：只有本地服务打开时才有得取；失败不算导出失败，照旧导出并提示 */
      let notes = null;
      let notesHint = '';
      try {
        const got = await 取导出笔记(prepared.scene.cards);
        if (got === null) notesHint = NOTE_EXPORT.fileHint;
        else if (got.总数 > 0) notes = { cards: got.cards };
      } catch (err) {
        notesHint = NOTE_EXPORT.fileHint;
        if (window.console && console.warn) console.warn('笔记没有一起导出（' + NOTE_EXPORT.apiPath + ' 请求失败：' + ((err && err.message) || err) + '）。' + NOTE_EXPORT.fileHint);
      }
      /* 逐页打包（页路径不带参数，参数由查看器挂 srcdoc 时经垫片给）；标注卡不进 */
      const 页列表 = prepared.scene.cards.filter((c) => !c.annot).map((c) => c.file);
      const packed = await 打包器.打包(页列表, (done, total) => {
        showExportToast(fillText(EXPORT.htmlPacking, { done: done, total: total }));
      });
      /* 逐卡决定真页面卡还是快照卡 */
      const 打包失败 = [];
      const 参数不生效 = [];
      prepared.scene.cards.forEach((card) => {
        if (card.annot) return;
        const st = packed.状态表[card.file];
        if (!st || !st.ok) { 打包失败.push(card.file); return; }
        const 有参数 = card.src !== card.file;
        if (有参数 && st.页面改写 === 0) { 参数不生效.push(card.file); return; }
        card.page = card.file;
        card.snapshot = '';
      });
      /* 快照备料：只给仍是快照卡的卡嵌快照（真页面卡不需要） */
      const keys = new Set();
      prepared.scene.cards.forEach((card) => {
        if (card.page) return;
        const wanted = card.src || card.file;
        const meta = prepared.metas.get(wanted);
        card.snapshot = meta ? (meta.exact ? wanted : card.file) : '';
        if (card.snapshot) keys.add(card.snapshot);
      });
      const snapshotData = new Map();
      for (const key of keys) {
        try {
          const got = await 快照源.取数据地址(key);
          snapshotData.set(key, got.dataUrl);
        } catch (err) { /* 这张快照取不到：查看器显示「暂无快照」 */ }
      }
      /* 每张卡标上所属虚线框的序号（目录抽屉按框分组用） */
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
      /* 页面池进 scene：html 是打包好的模板（含参数占位符），bridge 记这页带不带画布桥
         （不带的页卡不做「等桥 hello」的门控，直接放开鼠标） */
      const 页面池 = {};
      Object.keys(packed.页面池).forEach((页) => {
        const st = packed.状态表[页];
        页面池[页] = { html: st.模板, bridge: st.带桥 ? true : undefined };
      });
      const scene = Object.assign({}, prepared.scene, {
        title: (window.画布清单 && window.画布清单.标题) || 'MO 画布',
        generatedAt: snapInfo.生成时间 || '',
        bounds,
        snapshots: Object.fromEntries(snapshotData),
        pages: 页面池,
        notes: notes || undefined,
      });
      const html = window.画布导出HTML.build(scene, {
        theme: collectThemeVars(),
        strings: Object.assign({}, EXPORT.viewer, {
          noteKeyLine: NOTE_EXPORT.keyLine,
          noteBadgeLabel: NOTE_EXPORT.badgeLabel,
          footNote: EXPORT.viewer.footNoteLive,
          drawerSub: EXPORT.viewer.drawerSubLive,
          navMiss: EXPORT.viewer.navMiss,
        }),
        version: 'v2.0',
      });
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      const now = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      const stamp = now.getFullYear() + pad(now.getMonth() + 1) + pad(now.getDate()) + '-' + pad(now.getHours()) + pad(now.getMinutes());
      const mb = blob.size / 1048576;
      const size = (mb >= 10 ? Math.round(mb) : mb.toFixed(1)) + ' MB';
      const url = downloadBlob(blob, EXPORT_PREFIX + '-' + safeName(EXPORT.html) + '-' + stamp + '.html');
      /* 完成提示：打包失败的卡、参数不生效的卡、外链、笔记提示 */
      const 截短 = (列表) => 列表.slice(0, 3).join('、') + (列表.length > 3 ? ' 等' : '');
      const failNote = 打包失败.length ? ' ' + fillText(EXPORT.htmlFail, { n: 打包失败.length, list: 截短(打包失败) }) : '';
      const paramNote = 参数不生效.length ? ' ' + fillText(EXPORT.htmlParam, { n: 参数不生效.length }) : '';
      const 外链页数 = Object.keys(packed.状态表).filter((页) => packed.状态表[页].ok && packed.状态表[页].外链 > 0).length;
      const extNote = 外链页数 ? ' ' + fillText(EXPORT.htmlExternal, { n: 外链页数 }) : '';
      showExportToast(fillText(EXPORT.htmlDone, { size: size }) + ' ' +
        fillText(EXPORT.htmlSnapshotAt, { time: snapInfo.生成时间 || '-' }) + failNote + paramNote + extNote + (notesHint ? ' ' + notesHint : ''), false, url);
    } catch (err) {
      showExportToast(fillText(EXPORT.failed, { error: err.message || err }), true);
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
    item.addEventListener('click', () => {
      if (exportBusy) return;
      if (item.dataset.export === 'html') {
        /* 单文件 HTML：file:// 下要选「项目根」文件夹（快照也从里面读）——选框必须在
           点击事件里同步触发；http 打开全程不用选 */
        if (快照源.是否本地文件() && !(打包器已可用())) showExportToast(EXPORT.htmlPickRoot);
        else showExportToast(EXPORT.htmlLoading);
        exportHtml(window.导出打包器.开始选择(hooks));
        return;
      }
      /* 选快照文件夹必须在点击事件里同步触发（file:// 下还没选过时，这里会同步弹出选择框）：
         弹框前先提示一句去哪选；已记住文件夹（true）或 http 打开时不会弹，就不提示 */
      if (快照源.是否本地文件() && 文件夹已记住 !== true) showExportToast(EXPORT.pickFolder);
      else showExportToast(EXPORT.loading);
      const pick = 快照源.开始选择(hooks);
      exportImages(item.dataset.export, pick);
    });
  });
})();
