/* ═══════════════════════════════════════════════════════════
   画布引擎 · 布局入口与唯一的渲染器（2.3，预设 D7）。
   排版、连线是纯函数（画布-排版.js、画布-连线.js：不碰 DOM，Node 构建用的是同一份），这里只做两件事：
     1. 取布局数据：构建期产物（构建/布局.js）还在就用它；没有、过期（指纹对不上）、或是旧版产物（存的是 outerHTML），
        就在浏览器里用同一份纯函数重算。页面报来的尺寸、标注报来的高度和产物不一样时也重算（重排）。
     2. 按数据建 DOM：卡片（addPageFrame / placePageFrame）、大标题、虚线框、箭头。
   以前有两条路：有产物走只读渲染（贴 outerHTML），没有就 1.x 现算（建 DOM、量尺寸）——两套代码、两种量法，
   还得靠三对照证明它们一样。现在只剩这一条：数据从哪来不同，画出来的是同一个渲染器。
   挂到 window.画布引擎（E）上的接口：
     E.renderBuilt(manifest)   启动时用（画布.js startCanvas）：产物有效就贴产物，否则重算
     E.buildCanvas(manifest)    重算并重渲染（拼清单的预览、?rebuild=1）：已有的卡片元素复用，页面不重新加载
     E.relayout()               页面报来尺寸、标注报来高度之后重排（画布-页面.js 调；画布-笔记.js 在外面又包了一层）
     E.MAIN_TITLE_SIZE / E.MAIN_TITLE_LINE、E.ARROW_LABEL_SIZE / E.ARROW_LABEL_LINE / E.LABEL_COL   导出绘制时用
     E.首次布局() / E.最近布局() / E.启动用了产物() / E.重算(manifest) / E.产物有效()   自检和调试用（scripts/test-renderer.js）：
         启动时第一次摆的数据、最近一次摆的数据、启动有没有用产物、按当前输入再算一份、产物还能不能用
   产物里没有的副作用都要在这里补齐：
     - E.laidOut / E.annotHUsed（页面或标注报来的尺寸与数据一致时不触发重排）
     - 虚线框的 _cards（按框导出时用）
     - window.画布连线 的 marks / names / units（自动检查、导出）
     - E.scheduleLazy（取景与懒加载照旧） */
(() => {
  const E = window.画布引擎;
  const 排版 = window.画布排版核心;
  const 连线 = window.画布连线核心;
  const world = E.dom.world;
  E.MAIN_TITLE_SIZE = 排版.MAIN_TITLE_SIZE;
  E.MAIN_TITLE_LINE = 排版.MAIN_TITLE_LINE;
  E.ARROW_LABEL_SIZE = 连线.ARROW_LABEL_SIZE;
  E.ARROW_LABEL_LINE = 连线.ARROW_LABEL_LINE;
  E.LABEL_COL = 连线.LABEL_COL;

  /* 对象指纹（与 scripts/build-layout.js 同一算法）：清单 + 页面索引改动后产物即过期 */
  function cyrb53(str, seed) {
    let h1 = 0xdeadbeef ^ (seed || 0), h2 = 0x41c6ce57 ^ (seed || 0);
    for (let i = 0, ch; i < str.length; i++) {
      ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
    h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
    h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return 4294967296 * (2097151 & h2) + (h1 >>> 0);
  }

  /* 画布这一边的排版输入：页面自报的尺寸优先（E.pageSizeOf）、索引、标注页报来的高度、提示文字 */
  function env() {
    return {
      pageSizeOf: E.pageSizeOf,
      页面表: E.索引页面表,
      标注表: E.索引标注表,
      annotHeights: E.annotHeights,
      strings: E.UI_STRINGS.ungrouped,
      warn: (key, text) => { console.warn('[画布] ' + text); },
    };
  }
  const 重算 = (manifest) => 排版.排版(manifest || E.manifest, env());
  let 首次数据 = null, 最近数据 = null, 启动用了产物 = null;

  /* 产物还能不能用：结构是这一版的（版本 2：结构化数据；版本 1 存的是 outerHTML，渲染器不认）、指纹对得上。
     只读渲染绝不展示过期布局：对不上就在浏览器里重算 */
  function 产物有效() {
    const B = window.画布构建;
    if (!B || !B.cards || !Array.isArray(B.cards) || B.版本 !== 2) return false;
    if (!B.指纹) return true;
    const fp = String(cyrb53(JSON.stringify(window.画布清单 || null) + '|' + JSON.stringify(window.页面索引 || null), 0));
    return B.指纹 === fp;
  }

  /* ===== 建元素 ===== */
  function mainTitleEl(t) {
    const el = document.createElement('div');
    el.className = 'canvas-el canvas-maintitle';
    el.id = E.uid('mainTitle');
    el.style.left = t.left + 'px';
    el.style.top = t.top + 'px';
    el.style.fontSize = t.fontSize + 'px';
    el.textContent = t.text;
    return el;
  }
  function frameEl(f) {
    const el = document.createElement('div');
    el.className = 'canvas-el group-frame';
    el.id = E.uid('group');
    el.style.left = f.left + 'px';
    el.style.top = f.top + 'px';
    el.style.width = f.width + 'px';
    el.style.height = f.height + 'px';
    el.style.setProperty('--group-label-space', f.labelSpace + 'px');
    /* 清单文字不拼进 HTML：标题、附注用 textContent 赋值，颜色用属性赋值（写错的值被样式表忽略） */
    const border = document.createElement('div');
    border.className = 'group-frame-border';
    border.style.top = f.labelSpace + 'px';
    const titleEl = document.createElement('div');
    titleEl.className = 'group-frame-title';
    titleEl.append(f.title || '');
    if (f.titleColor) titleEl.style.color = f.titleColor;
    if (f.titleNote) {
      const noteEl = document.createElement('span');
      noteEl.className = 'group-frame-note';
      noteEl.append(f.titleNote);
      if (f.titleNoteColor) noteEl.style.color = f.titleNoteColor;
      titleEl.append(noteEl);
    }
    el.append(border, titleEl);
    return el;
  }
  /* 箭头：线、标记、箭头尖是一段 SVG，文字是绝对定位的 div（v1.13）。画法（arrow）记在元素的 _arrow 上，导出图片、导出 HTML 画布据此重绘 */
  function arrowEl(a) {
    const spec = a.arrow;
    const w = a.w, h = a.h;
    const lab = spec.label;
    const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    let labelHtml = '';
    if (lab) {
      /* 横排一折行一个 div；竖排一列一个 div，第一列贴着线，多出来的列向外排 */
      labelHtml = `<div class="arrow-label${lab.onLine ? ' is-on-line' : ''}${lab.vertical ? ' is-vertical' : ''}" style="left:${lab.x}px;top:${lab.y}px;width:${lab.w}px;height:${lab.h}px;">`
        + (lab.vertical
          ? lab.rows.map((col, c) => `<div class="arrow-col" style="left:${(lab.side > 0 ? c : lab.rows.length - 1 - c) * 连线.LABEL_COL}px;">${Array.from(col).map((ch) => `<div>${esc(ch)}</div>`).join('')}</div>`).join('')
          : lab.rows.map((row) => `<div>${esc(row)}</div>`).join(''))
        + '</div>';
    }
    const el = document.createElement('div');
    el.className = 'canvas-el canvas-arrow';
    el.id = E.uid('flowArrow');
    el.style.left = a.left + 'px';
    el.style.top = a.top + 'px';
    el.style.width = w + 'px';
    el.style.height = h + 'px';
    /* 先画线和标记，文字在最后：垫了底色的文字才盖在线的上面 */
    el.innerHTML = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" fill="none" style="position:absolute;inset:0;overflow:visible;">
        <path class="arrow-line${spec.dashed ? ' is-fallback' : ''}${spec.auto ? ' is-auto' : ''}" d="${spec.path}" stroke="var(--accent)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
        ${spec.marks.map((m) => (m.kind === 'ring'
          ? `<circle class="arrow-mark" data-kind="ring" cx="${m.x}" cy="${m.y}" r="${m.r}" fill="var(--bg)" stroke="var(--accent)" stroke-width="2.5"/>`
          : `<circle class="arrow-mark" data-kind="${m.kind}" cx="${m.x}" cy="${m.y}" r="${m.r}" fill="var(--accent)"/>`)).join('')}
        <path class="arrow-head" d="M${spec.head[0]} ${spec.head[1]} L${spec.head[2]} ${spec.head[3]} L${spec.head[4]} ${spec.head[5]} Z" fill="var(--accent)"/>
      </svg>${labelHtml}`;
    /* 文字颜色用属性赋值：写错的值被样式表忽略，仍按默认色显示 */
    if (a.color && lab) el.querySelector('.arrow-label').style.color = String(a.color);
    el._arrow = spec;
    return el;
  }

  /* ===== 按数据摆 =====
     opts.reuse：已有卡片元素按顺序复用（只挪位置、改大小），里面的页面不重新加载——重排、拼清单预览用 */
  function render(data, opts) {
    if (!data || !Array.isArray(data.cards)) return;
    if (!首次数据) 首次数据 = data;          /* 启动时第一次摆的那份数据（自检用：Node 产物 vs 浏览器重算） */
    最近数据 = data;                          /* 最近一次摆的（重排以后 DOM 上是这一份；自检拿它对 DOM） */
    const reuse = opts && opts.reuse ? Array.from(world.querySelectorAll('.canvas-el[id^="page-"]')) : [];
    world.querySelectorAll('.canvas-arrow, .group-frame, .canvas-maintitle').forEach((el) => el.remove());
    /* 尺寸表：页面 / 标注报来的尺寸与数据一致时不重排；不一致由 画布-页面.js 触发 relayout（重算） */
    E.laidOut.clear();
    Object.entries(data.laidOut || {}).forEach(([k, v]) => E.laidOut.set(k, v));
    E.annotHUsed.clear();
    Object.entries(data.annotH || {}).forEach(([k, v]) => E.annotHUsed.set(k, v));

    /* 卡片：addPageFrame（dataset、占位、懒加载登记全一致） */
    let cursor = 0;
    const cardEls = data.cards.map((spec) => {
      const el = reuse[cursor];
      cursor += 1;
      return el ? E.placePageFrame(el, spec) : E.addPageFrame(spec.x, spec.y, spec.w, spec.h, spec.label, spec.src, spec.num, spec.annot, spec.labelColor);
    });
    reuse.slice(cursor).forEach((el) => el.remove());     /* 清单变短时多出来的旧卡片 */
    if (data.mainTitle) world.appendChild(mainTitleEl(data.mainTitle));
    /* 虚线框：逐框插到最前，首框最终在最前。_cards 关联补上（按框导出时用） */
    (data.frames || []).slice().reverse().forEach((f) => {
      const el = frameEl(f);
      const [from, to] = Array.isArray(f.cardIdx) ? f.cardIdx : [0, 0];
      el._cards = cardEls.slice(from, to);
      world.insertBefore(el, world.firstChild);
    });
    /* 箭头：按给的先后画（带圆环的排在最后，后画的线不能从圆环里穿过去） */
    (data.arrows || []).forEach((a) => { world.appendChild(arrowEl(a)); });

    /* 连线数据：自动检查与导出按同一份数据工作 */
    window.画布连线 = data.links || [];
    window.画布连线.marks = data.marks || [];
    window.画布连线.names = data.names || [];
    window.画布连线.units = data.units || [];

    E.scheduleLazy();
  }

  /* 启动：产物有效就贴产物，否则重算 */
  function renderBuilt(manifest) {
    启动用了产物 = 产物有效();
    render(启动用了产物 ? window.画布构建 : 重算(manifest));
  }
  /* 重算并重渲染。画布上已经有卡（重排、拼清单改清单后的预览）就复用卡片元素 */
  function buildCanvas(manifest) {
    render(重算(manifest), { reuse: E.laidOut.size > 0 && !!world.querySelector('.canvas-el[id^="page-"]') });
  }
  const relayout = () => { buildCanvas(E.manifest); };

  E.renderBuilt = renderBuilt;
  E.buildCanvas = buildCanvas;
  E.relayout = relayout;
  E.DEFAULT_PAGE_W = 排版.DEFAULT_PAGE_W;
  E.DEFAULT_PAGE_H = 排版.DEFAULT_PAGE_H;
  /* 给自检和调试看的（scripts/test-renderer.js 用）：启动时第一次摆的数据、最近一次摆的数据、启动有没有用产物、按当前输入重算一份 */
  E.首次布局 = () => 首次数据;
  E.最近布局 = () => 最近数据;
  E.启动用了产物 = () => 启动用了产物;
  E.重算 = 重算;
  E.产物有效 = 产物有效;
})();
