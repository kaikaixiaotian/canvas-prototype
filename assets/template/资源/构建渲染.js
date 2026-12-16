/* ═══════════════════════════════════════════════════════════
   2.0 新内核 · 只读渲染器：读构建期产物（构建/布局.js，build-layout.js 生成），
   直接摆放卡片、虚线框、箭头，不再现算排版与连线寻路。
   挂到 window.画布引擎（E）：E.renderBuilt(manifest)。
   接缝：画布.js 的 startCanvas —— 有产物且未带 ?rebuild=1 时走这里，否则回退现算
   （存量项目没有 构建/布局.js，行为与 1.x 完全一致）。
   产物里没有的任何现算副作用都要在这里补齐：
     - E.laidOut / E.annotHUsed（页面或标注报来的尺寸与产物一致时不触发重排）
     - 虚线框的 _cards（标注高度变化时框跟着重算）
     - window.画布连线 的 marks / names / units（自动检查、导出）
     - E.scheduleLazy（取景与懒加载照旧）
   尺寸或标注高度与产物不一致时，仍走 画布-排版.js 的现算重排（E.relayout）。 */
(() => {
  const E = window.画布引擎;
  /* 对象指纹（与 build-layout.js 同一算法）：清单 + 页面索引改动后产物即过期，
     渲染器据此回退现算——只读渲染绝不展示过期布局 */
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
  function renderBuilt(manifest) {
    const B = window.画布构建;
    const world = E.dom.world;
    if (!B || !B.cards) return E.buildCanvas(manifest);       /* 产物不完整：回退现算 */
    const fp = String(cyrb53(JSON.stringify(window.画布清单 || null) + '|' + JSON.stringify(window.页面索引 || null), 0));
    if (B.指纹 && B.指纹 !== fp) return E.buildCanvas(manifest);   /* 产物过期：回退现算 */

    /* 尺寸表：页面 / 标注报来的尺寸与产物一致时不重排；不一致由 画布-页面.js 触发 relayout（现算） */
    Object.entries(B.laidOut || {}).forEach(([k, v]) => E.laidOut.set(k, v));
    Object.entries(B.annotH || {}).forEach(([k, v]) => E.annotHUsed.set(k, v));

    /* 卡片：与现算同一个 addPageFrame（dataset、占位、懒加载登记全一致） */
    B.cards.forEach((spec) => {
      E.addPageFrame(spec.x, spec.y, spec.w, spec.h, spec.label, spec.src, spec.num, spec.annot, spec.labelColor);
    });
    if (B.mainTitle) world.insertAdjacentHTML('beforeend', B.mainTitle);

    /* 虚线框：与现算 addGroupFrame 一样逐框插到最前；现算最终 DOM 是正序（首框在最前），
       所以这里按产物顺序逆序插入。_cards 关联补回（标注高度变化时框跟着重算） */
    (B.frames || []).slice().reverse().forEach((f) => {
      world.insertAdjacentHTML('afterbegin', f.html);
      const el = world.firstElementChild;
      el._cards = (f.cardIds || []).map((id) => document.getElementById(id)).filter(Boolean);
    });
    /* 箭头：outerHTML 原样恢复（SVG 线、圆点圆环、箭头尖、文字及颜色全在里头）；
       _arrow 是 JS 属性（导出 collectScene 要用），随产物恢复 */
    (B.arrows || []).forEach((a) => {
      world.insertAdjacentHTML('beforeend', a.html);
      if (a.arrow) world.lastElementChild._arrow = a.arrow;
    });

    /* 连线数据：自动检查与导出按现算的同一份数据工作 */
    window.画布连线 = B.links || [];
    window.画布连线.marks = B.marks || [];
    window.画布连线.names = B.names || [];
    window.画布连线.units = B.units || [];

    E.scheduleLazy();
  }
  E.renderBuilt = renderBuilt;
})();