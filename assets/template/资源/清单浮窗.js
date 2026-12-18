
/* ═══════════════════════════════════════════════════════════
   清单浮窗 + 左上角「原型」按钮（2.3.3）
   ▍清单浮窗
   右上角「清单」按钮（导出右边）打开的右侧悬浮窗：浮在画布上、不带遮罩，开着的时候
   画布照常拖动缩放。三个分页：
     笔记   笔记区清单（window.画布笔记清单，按页面分组）。点一条 = 画布转到那张页卡、
            右侧打开它的笔记区（画布-笔记.js 的 openNote，等同点了一枚角标）。浮窗开着
            时取景会给它让位，页卡和笔记区落在它左边的可见区里
     标注   画布上的标注卡（页面清单的「标注」），按流程框分组。点一条 = 转到那张卡
     操作   操作清单（画布 / 页卡 / 笔记区 / 界面四组）——右上角原来那一行快捷键提示
            挪到了这里；底部状态行是性能诊断（渲染方式、实时页面数）
   每一页都能搜索（名称 / 标识 / 摘要的子串匹配）。Esc 关浮窗（笔记区里打着字时按键
   先让给编辑器，到不了这里）。列表跟着画布走：笔记选中变了（canvas:noteschange）、
   保存成功清单换了（canvas:notesaved，都是 画布-笔记.js / 画布-笔记编辑.js 派发）
   时重画，正开着的那一条高亮。
   ▍「原型」按钮
   左上角「目录」右边。画布目前是唯一的页面，按钮给以后的别的页面留位：点它 = 收起
   目录抽屉和本浮窗、回到打开时的取景（E.fitView）。
   ▍和别的模块的约定
   · window.画布清单窗 = { 开着, 开, 关, 切到, 占宽, 当前分页 }：画布-笔记.js 取景让位
     用 占宽()；目录抽屉是模态的、盖在本浮窗之上，两边不互相关；
   · 本浮窗、它的按钮、「原型」按钮不触发「点到外面取消笔记选中」（画布-笔记.js 的
     指针捕获里列了豁免），也不是角标拾取的落点（UI_COVER）；
   · 界面文字全在 UI_STRINGS.lists / UI_STRINGS.proto（画布.js），本文件启动时填进
     index.html 里空着的结构。
   启动同样推迟到 DOMContentLoaded（条目要等页面清单、笔记清单和画布就绪）。
   ═══════════════════════════════════════════════════════════ */
(() => {
  const boot = () => {
  const E = window.画布引擎;
  const T = E.UI_STRINGS.lists;
  const P = E.UI_STRINGS.proto;
  const world = E.dom.world;
  const panel = document.getElementById('listPanel');
  const launcher = document.getElementById('listLauncher');
  if (!panel || !launcher) return;
  const closeBtn = document.getElementById('listClose');
  const search = document.getElementById('listSearch');
  const clearBtn = document.getElementById('listSearchClear');
  const body = document.getElementById('listBody');
  const emptyEl = document.getElementById('listEmpty');
  const footEl = document.getElementById('listFoot');
  const statusEl = document.getElementById('listStatus');
  const tabs = Array.from(panel.querySelectorAll('[data-list-tab]'));
  const MAX_ITEMS = 2000;            /* 清单条目的硬上限：异常大的清单不整个画出来 */
  let open = false;
  let tab = 'notes';
  let lastFocus = null;

  /* ---- 文字：index.html 里只放结构，看得见的字都从 UI_STRINGS 来 ---- */
  launcher.title = T.title;
  document.getElementById('listLauncherText').textContent = T.button;
  panel.setAttribute('aria-label', T.dialogLabel);
  closeBtn.setAttribute('aria-label', T.close);
  closeBtn.title = T.close;
  search.setAttribute('aria-label', T.ariaSearch);
  clearBtn.setAttribute('aria-label', T.clearSearch);
  tabs.forEach((b) => {
    b.textContent = T.tabs[b.dataset.listTab] || '';
    const n = document.createElement('span');
    n.className = 'list-tab-count';
    b.appendChild(n);
  });
  const protoBtn = document.getElementById('protoLauncher');
  if (protoBtn) {
    /* 写死的图标引用（index.html 里的 symbol），允许 innerHTML */
    protoBtn.innerHTML = '<svg width="16" height="16" aria-hidden="true"><use href="#dirIcGrid"/></svg>';
    const t = document.createElement('span');
    t.textContent = P.button;
    protoBtn.appendChild(t);
    protoBtn.title = P.title;
    protoBtn.setAttribute('aria-label', P.button + '：' + P.title);
  }
  /* 状态行：性能诊断的两个文字节点（画布.js 建、它自己更新）挂进来 */
  if (statusEl) {
    const label = document.createElement('span');
    label.className = 'list-status-label';
    label.textContent = T.statusLabel + '：';
    statusEl.appendChild(label);
    const d = E.diagNodes;
    if (d) {
      if (d.render && !d.render.parentNode) statusEl.appendChild(d.render);
      if (d.live && !d.live.parentNode) statusEl.appendChild(d.live);
    }
  }

  /* 摘要：正文开头像样的文字（去掉 Markdown 标记、图片和片段引用），跨段落凑到 80 字为止，最多取 5 行 */
  function excerpt(text) {
    const lines = String(text || '').split(/\r?\n/);
    const out = [];
    let inFence = false;
    for (const raw of lines) {
      const line = raw.trim();
      if (/^(```|~~~)/.test(line)) { inFence = !inFence; continue; }
      if (inFence || !line) continue;
      if (/^!\[[^\]]*\]\([^)]*\)$/.test(line)) continue;             /* 单独一行的图片不进摘要 */
      let s = line
        .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
        .replace(/<[^>]+>/g, '')
        .replace(/^(#{1,6}|>|[-*+] \[[ xX]\]|[-*+]|\d+\.)\s+/, '')
        .replace(/(\*\*|~~|`)/g, '')
        .replace(/\s*\|\s*/g, ' ')
        .trim();
      if (s) out.push(s);
      if (out.length >= 5 || out.join(' ').length >= 80) break;
    }
    const s = out.join(' ').replace(/\s+/g, ' ').trim();
    return s.length > 80 ? s.slice(0, 80) + '…' : s;
  }
  const 现在 = () => { const n = window.画布笔记; try { return n && typeof n.state === 'function' ? n.state() : null; } catch (err) { return null; } };

  /* ---- 三个分页的数据：[{ 组, 条目: [...] }] ----
     条目：{ 主, 副: [{ 键 } | { 文 }], 搜, 跑, 关（不能点）, 当前（是不是正开着的那条） } */
  function notesData() {
    const m = window.画布笔记清单;
    const notes = window.画布笔记;
    const pages = m && m.页面 && typeof m.页面 === 'object' ? m.页面 : {};
    const st = 现在();
    const groups = [];
    let total = 0;
    for (const page of Object.keys(pages)) {
      const list = Array.isArray(pages[page]) ? pages[page] : [];
      const items = [];
      for (const en of list) {
        const key = String((en && en.组件) || '');
        if (!key || total >= MAX_ITEMS) continue;
        total += 1;
        const cardSrc = String((en && en.卡片) || '');
        const whole = key === '@page';
        const name = String((en && en.名称) || '');
        /* 名称形如「页面 › 组件」：组头已经有页面名了，条目上只留组件那一段 */
        const title = whole ? (name || page) : (name.split(' › ').pop() || key);
        const sum = excerpt(en && en.正文);
        const card = notes && typeof notes.cardFor === 'function' ? notes.cardFor(page, cardSrc) : null;
        const missing = !whole && card && typeof notes.missingOf === 'function' && notes.missingOf(cardSrc).indexOf(key) !== -1;
        items.push({
          主: title,
          副: [{ 键: whole ? '' : key }, { 文: sum }],
          搜: (name + ' ' + key + ' ' + cardSrc + ' ' + sum).toLowerCase(),
          标记们: (whole ? [T.wholePage] : []).concat(missing ? [T.missing] : [], card ? [] : [T.notesNoCard]),
          关: !card,
          跑: card ? () => notes.openNote(card, key) : null,
          当前: !!(st && card && st.card === card && st.key === key),
        });
      }
      if (items.length) groups.push({ 组: page, 条目: items });
    }
    return groups;
  }
  function annotsData() {
    const m = E.manifest;
    const frames = m && Array.isArray(m.流程框) ? m.流程框 : [];
    const byFrame = new Map();
    const seen = new Set();
    for (const fr of frames) {
      for (const p of (fr && Array.isArray(fr.页面) ? fr.页面 : [])) {
        if (!p || !p.标注 || seen.has(p.标注)) continue;
        seen.add(p.标注);
        const file = String(p.标注).split('?')[0];
        const name = p.标注名称 || ((p.名称 || E.annotFileBase(p.标注).replace(/\.(html|page\.js)$/i, '')).split(' · ')[0] + ' · 交互标注');
        const cards = Array.from(world.querySelectorAll('.canvas-el[data-annot]')).filter((c) => c.dataset.file === file);
        const 组 = String((fr && fr.名称) || '');
        if (!byFrame.has(组)) byFrame.set(组, []);
        byFrame.get(组).push({
          主: name,
          副: [{ 文: p.标注 }],
          搜: (name + ' ' + p.标注).toLowerCase(),
          标记们: cards.length ? [] : [T.notesNoCard],
          关: !cards.length,
          跑: cards.length ? () => E.focusPage(cards[0]) : null,
          当前: false,
        });
      }
    }
    return Array.from(byFrame.keys()).map((k) => ({ 组: k, 条目: byFrame.get(k) }));
  }
  function opsData() {
    return (T.ops || []).map((g) => ({
      组: g.title,
      条目: (g.items || []).map((pair) => ({ 键: pair[0], 主: pair[1], 搜: (pair[0] + ' ' + pair[1]).toLowerCase() })),
    }));
  }
  const DATA = { notes: notesData, annots: annotsData, ops: opsData };
  const EMPTY_TEXT = { notes: T.notesEmpty, annots: T.annotsEmpty, ops: T.opsEmpty };
  const FOOT_TEXT = { notes: T.footNotes, annots: T.footAnnots, ops: T.footOps };
  const 条数 = (groups) => groups.reduce((s, g) => s + g.条目.length, 0);

  /* ---- 画列表：按组画。条目是 button；DOM 全部 createElement / textContent——清单内容
         （笔记名称、摘要）是用户数据，不借道 HTML ---- */
  function makeItem(it, kind) {
    const row = document.createElement('button');
    row.type = 'button';
    if (kind === 'ops') {
      row.className = 'list-op';
      row.tabIndex = -1;                       /* 操作清单只读：不进 Tab 序 */
      const k = document.createElement('kbd');
      k.textContent = it.键;
      k.title = it.键;
      row.appendChild(k);
      const a = document.createElement('span');
      a.className = 'list-op-name';
      a.textContent = it.主;
      row.appendChild(a);
      return row;
    }
    row.className = 'dir-item list-item';
    const ic = document.createElement('span');
    ic.className = 'dir-ic';
    /* 写死的图标引用（index.html 里的 symbol），允许 innerHTML */
    ic.innerHTML = '<svg width="16" height="16" aria-hidden="true"><use href="#dirIcNote"/></svg>';
    row.appendChild(ic);
    const text = document.createElement('span');
    text.className = 'list-text';
    const n = document.createElement('span');
    n.className = 'list-name';
    n.textContent = it.主;
    n.title = it.主;
    text.appendChild(n);
    const sub = document.createElement('span');
    sub.className = 'list-sub';
    for (const part of it.副 || []) {
      if (part.键 !== undefined && part.键) {
        const code = document.createElement('code');
        code.textContent = part.键;
        sub.appendChild(code);
      } else if (part.文) {
        sub.appendChild(document.createTextNode((sub.childNodes.length ? ' · ' : '') + part.文));
      }
    }
    sub.title = sub.textContent;
    text.appendChild(sub);
    row.appendChild(text);
    for (const mark of it.标记们 || []) {
      const b = document.createElement('span');
      b.className = 'dir-badge' + (mark === T.missing || mark === T.notesNoCard ? ' is-missing' : mark === T.wholePage ? ' is-live' : '');
      b.textContent = mark;
      row.appendChild(b);
    }
    if (it.关) { row.disabled = true; row.classList.add('is-off'); }
    if (it.当前) row.classList.add('is-current');
    if (it.跑) row.addEventListener('click', () => it.跑());
    return row;
  }

  function render() {
    const groups = DATA[tab]();
    body.replaceChildren();
    const q = search.value.trim().toLowerCase();
    let shown = 0;
    for (const g of groups) {
      const sec = document.createElement('section');
      sec.className = 'dir-group';
      sec.dataset.listGroup = '';
      const head = document.createElement('div');
      head.className = 'dir-group-head';
      const ht = document.createElement('span');
      ht.textContent = g.组;
      const hc = document.createElement('span');
      hc.className = 'dir-group-count';
      head.appendChild(ht);
      head.appendChild(hc);
      sec.appendChild(head);
      let vis = 0;
      for (const it of g.条目) {
        if (q && (it.搜 || '').indexOf(q) === -1) continue;
        sec.appendChild(makeItem(it, tab));
        vis += 1;
      }
      hc.textContent = String(vis);
      if (vis || !q) { body.appendChild(sec); shown += vis; }
    }
    emptyEl.hidden = shown !== 0;
    emptyEl.textContent = q ? T.noMatch : (EMPTY_TEXT[tab] || T.noMatch);
  }
  /* 数字：按钮上的笔记数、分页标签上的条数（不随搜索变）。打开浮窗时和清单换了时刷 */
  function refreshCount() {
    const n = 条数(notesData());
    const el = document.getElementById('listLauncherCount');
    if (el) {
      el.textContent = n ? String(n) : '';
      el.hidden = !n;
    }
    tabs.forEach((b) => {
      const c = b.querySelector('.list-tab-count');
      if (!c) return;
      const k = b.dataset.listTab;
      const v = k === 'ops' ? 0 : 条数(DATA[k]());
      c.textContent = v ? String(v) : '';
      c.hidden = !v;
    });
  }
  function setTab(next) {
    if (!DATA[next]) return;
    tab = next;
    tabs.forEach((b) => {
      const on = b.dataset.listTab === tab;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
    });
    search.placeholder = T.search[tab] || '';
    if (footEl) footEl.textContent = FOOT_TEXT[tab] || '';
    render();
  }

  /* ---- 开 / 关 ---- */
  function setOpen(next) {
    if (next === open) return;
    open = next;
    panel.classList.toggle('is-open', open);
    launcher.setAttribute('aria-expanded', open ? 'true' : 'false');
    panel.setAttribute('aria-hidden', open ? 'false' : 'true');
    if (open) {
      lastFocus = document.activeElement;
      search.value = '';
      clearBtn.hidden = true;
      refreshCount();
      setTab(tab);
      /* 浮窗滑入以后：正开着的笔记区挪到浮窗左边的可见区（放得下只平移，见画布-笔记.js） */
      window.setTimeout(() => { if (open && window.画布笔记 && typeof window.画布笔记.ensureVisible === 'function') window.画布笔记.ensureVisible(); }, 260);
    } else if (lastFocus && lastFocus.focus && document.contains(lastFocus) && lastFocus !== document.body) {
      lastFocus.focus();
    }
  }
  /* 浮窗宽度变了（窄屏铺满 / 宽屏 340）时也让笔记区回到可见区 */
  window.addEventListener('resize', () => { if (open && window.画布笔记 && typeof window.画布笔记.ensureVisible === 'function') window.画布笔记.ensureVisible(); });
  window.addEventListener('canvas:noteschange', () => { if (open) render(); });
  window.addEventListener('canvas:notesaved', () => { refreshCount(); if (open) render(); });

  launcher.addEventListener('click', (e) => { e.stopPropagation(); setOpen(!open); });
  closeBtn.addEventListener('click', () => setOpen(false));
  search.addEventListener('input', () => { clearBtn.hidden = !search.value; render(); });
  clearBtn.addEventListener('click', () => { search.value = ''; clearBtn.hidden = true; render(); search.focus(); });
  tabs.forEach((b) => {
    b.addEventListener('click', () => setTab(b.dataset.listTab));
    b.addEventListener('keydown', (e) => {
      /* 分页标签上的左右键：切换分页（tablist 的惯例） */
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      const i = tabs.indexOf(b);
      const n = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
      setTab(n.dataset.listTab);
      n.focus();
    });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !open) return;
    /* 笔记区里打着字时到不了这里（画布-笔记编辑.js 在 body 上拦了）；编辑器弹层开着时
       它的捕获监听先关弹层并停传播。这里只管「焦点不在编辑器里」的那一发。
       目录抽屉（模态）和导出菜单开着时这一下 Esc 归它们：它们的监听先跑、会 preventDefault，
       这里看到已处理就不再关浮窗 */
    if (e.isComposing || e.defaultPrevented) return;
    if (document.activeElement instanceof Element && document.activeElement.closest('.note-panel, [data-note-editor-popup]')) return;
    e.preventDefault();
    setOpen(false);
  });

  /* ---- 左上角「原型」：收起目录抽屉和本浮窗，回到打开时的取景 ---- */
  if (protoBtn) {
    protoBtn.addEventListener('click', () => {
      setOpen(false);
      const dir = window.画布目录;
      if (dir && typeof dir.关 === 'function') dir.关();
      if (typeof E.fitView === 'function') E.fitView();
    });
  }

  /* ---- 对外（画布-笔记.js 取景让位用 / 测试用）---- */
  window.画布清单窗 = {
    开着: () => open,
    开: () => setOpen(true),
    关: () => setOpen(false),
    切到: (k) => setTab(k),
    当前分页: () => tab,
    /* 浮窗遮住的视口右缘宽度（屏幕 px）= 浮窗宽度 + 它到视口右缘的距离；没开着是 0 */
    占宽: () => {
      if (!open) return 0;
      const r = panel.getBoundingClientRect();
      return r.width > 0 ? Math.max(0, r.width + Math.max(0, window.innerWidth - r.right)) : 0;
    },
  };

  setTab('notes');
  refreshCount();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
