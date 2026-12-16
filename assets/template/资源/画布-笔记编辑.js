/* ═══════════════════════════════════════════════════════════
   画布引擎 · 笔记编辑（画布侧）：笔记区面板的「段级就地编辑」（约定第 12 节，
   用户定稿：不要整个正文区切换——单击哪一段就只编辑哪一段，列表按项编辑，
   新内容写在末尾常驻的蓝框里，失焦回到阅读态）。
   LOCALIZE: instantiating agent MUST translate every value in
   NOTES_STRINGS（文案集中在 画布-笔记.js 的 NOTES_STRINGS，这里经
   window.画布笔记.NOTES_STRINGS 取用）to the user's conversation
   language. Machine fields (id/class/data-*) remain English.
   依赖：画布-笔记.js（window.画布笔记：state / geometryOf / refreshPanel /
   刷新卡片数据 / NOTES_STRINGS / isPanelTarget / 面板钩子 渲染前 / 面板已渲染）、
   笔记渲染.js（window.笔记渲染：渲染 + 切单元 同一套分块）、
   笔记编辑器.js（R 的封装，约定第 4 + 12.4 节：失焦 / 光标落在 / 回车 /
   自适应高度 / 挂载点可挪动 / 销毁）、本地服务的 /api/notes/save 和
   /api/notes/attachment（约定第 2 节）。加载顺序：在 画布-笔记.js 之后。

   ▍正文是唯一的事实（12.3）
   模块变量 正文 = 整篇 Markdown 源码（进入面板时从清单 / 草稿取）。单元用
   笔记渲染.切单元(正文) 每次重新推出。进入某单元：编辑框的值 =
   正文.slice(u.start, u.end) 去掉尾部空行（见 切尾部）。提交：正文 = 前 + 新值 +
   后（后 从尾部空行起）→ 整理空行 → 重绘。
   进了编辑框没改就失焦：正文一个字节都不动、不发保存。空单元（去首尾空白后
   为空）提交时删除。编辑器实例只建一个，挂载点在 DOM 里挪到当前单元的占位，
   挪完 设值 / 聚焦 / 光标落在；提交后挪回隐藏的存放处，不销毁实例。

   ▍交互（12.2）
   阅读态：单元外层 .note-block[data-u]，列表项 li[data-u]（内容在
   .note-li-body 里）。单击单元（左键、位移 ≤ 4px、不是链接 / 输入控件）→ 只有
   这个单元原地变编辑框（浅蓝底，内容是它的源码），其它单元保持渲染；列表项的
   子列表留在编辑框下面。失焦（焦点离开面板；窗口失焦不算）、Esc（弹层开着先
   让给编辑器，见两段式）→ 回阅读态；内容变了才写回正文。
   新内容：正文末尾常驻浅蓝底空框 .note-newbox（空时显示提示），单击变编辑框；
   失焦有内容 → 追加成新单元（和上文空一行）并出现新的蓝框；没内容 → 回蓝框。
   整篇为空时正文里只有蓝框。回车（封装 选项.回车 调这里）：段落 / 标题 / 引用
   = 光标前结束当前单元、光标后成为下面的新单元并进入编辑（光标在开头）；列表项
   = 当前项去掉标记后为空 → 删项并在列表块后新开段落进入编辑，否则下面插入同级
   新项（同缩进、同符号、有序 = 上一项序号 + 1）并进入编辑；Shift+回车、表格 /
   代码 / 片段 / 分隔线、输入法组词中的回车照常（返回 false）。

   ▍自动保存 / 草稿 / 状态（11.2 继续有效）
   编辑中的任何变更 → 正文实时合成 → 草稿 → 600ms 防抖自动保存；失败按指数
   退避（1s、2s…上限 30s），下一次输入或提交照常立刻存；页面隐藏 / 关闭
   keepalive 补发。状态文字（头部）：保存中… / 已保存 HH:MM / 保存失败：本地
   服务已停止… / 有未保存的修改；没有要存的东西不显示。清空（头部按钮两段确认）
   = 正文设成空、立刻保存、回到蓝框并聚焦。还有草稿时 beforeunload 提醒。

   ▍在被缩放的容器里（11.3）
   挂载点根字号 = clamp(14px, 14px / var(--np-zoom), 24px)（画布-笔记.js 随缩放
   写入 --np-zoom），屏幕上编辑器字号 ≥ 14px；编辑框高度随内容，不在内部滚动，
   跟着面板滚。单击落点的横坐标按阅读态 / 编辑态的字号比例折算（读物度量 /
   编辑度量），封装的 光标落在 本身是准的。焦点在编辑器（或弹层）里时，画布的
   全局按键由 body 冒泡拦截器挡住；Esc 两段式（弹层可见第一发给编辑器——cherry
   的选中气泡不吃 Esc，弹层还开着则第二发强制离开）；输入法组词中的按键一律不
   接管；气泡 / 菜单里的 mousedown 在捕获阶段 preventDefault（它们的按钮是不可
   聚焦的 span，按下会把焦点挪走导致编辑器被销毁）；编辑中点别的单元 / 蓝框时
   mousedown 同样 preventDefault（否则焦点一走就提交重绘、Chrome 不再发 click，
   要点第二下才进得去）。窗口失焦（relatedTarget 为 null 且 document.hasFocus()
   为假）不算离开。

   ▍挂载与超宽（12.2 / 12.4）
   列表 / 表格 / 代码块的内层 .note-block-scroll 做横向滚动；编辑列表项时该项
   所在块的内层包裹加 .note-block-noscroll（气泡不被裁切），结束恢复。片段
   iframe 在面板里 pointer-events: none（CSS 类实现，导出不受影响）。
   ═══════════════════════════════════════════════════════════ */
(() => {
  const NB = window.画布笔记;
  const E = window.画布引擎;
  if (!NB || !E) return;
  const NOTES = NB.NOTES_STRINGS || {};

  const AUTOSAVE_MS = 600;
  const CLEAR_CONFIRM_MS = 3000;
  const CLICK_SLOP = 4;
  const 编辑选择器 = '.note-edit-mount, [data-note-editor-popup]';

  let panelBody = null, parkEl = null, mountEl = null, saveStateEl = null, clearBtn = null;
  let 正文 = '';                     /* 编辑会话里的事实（面板打开时从清单 / 草稿取） */
  let 当前 = null;                    /* 当前选中层：{ card, pageName, key, name, path } | null */
  let 编辑 = null;                    /* 正在编辑的单元：{ u, start, end, type, 原值, 追加, card, cardSrc, key, pageName } | null
                                          （card / cardSrc / key 记下属于哪一层：渲染前 据此判断同层重绘不重建正文） */
  let instance = null;               /* 编辑器实例（只建一个） */
  let editorPromise = null;          /* 确保编辑器只创建一次（失败可重试） */
  let saving = false;
  let pendingSave = 0;
  let saveRetryDelay = 0;            /* 保存失败后的指数退避（1s、2s…上限 30s；成功清零） */
  let clearArmed = false, clearTimer = 0;
  let downPos = null;                /* 指针按下：位置 + 点中的单元序号 */
  let escToEditorCount = 0;          /* 弹层开着时已经让给编辑器的连续 Esc 数 */
  let 待点单元 = null;                /* pointerdown 记下的点击目标（提交重绘后用） */
  let 挂起 = null;                    /* 输入法组词中离开：{ st0, inst }——编辑器先留着，compositionend 再真正离开 */
  const drafts = new Map();          /* 「卡片地址\u0000组件」→ { 正文, 名称, 路径 }：没存成功的内容 */

  function esc(s) {
    return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  /* 笔记按画布卡片隔离：草稿、保存、读清单都带卡片地址 */
  /* 卡片地址 = 清单里的「文件」原样：去掉引擎自己加的 canvas=1 */
  function 归一卡地址(src) {
    const s = String(src || '');
    const q = s.indexOf('?');
    if (q < 0) return s;
    const base = s.slice(0, q);
    const params = s.slice(q + 1).split('&').filter((kv) => kv && kv.split('=')[0] !== 'canvas');
    return params.length ? base + '?' + params.join('&') : base;
  }
  function cardSrcOf(card) { return 归一卡地址(card.dataset.src || card.dataset.file || ''); }
  function dk(card, key) { return cardSrcOf(card) + '\u0000' + key; }
  function 卡片匹配(条目, cardSrc) {
    const 卡片 = String((条目 && 条目.卡片) || '');
    if (!卡片) return cardSrc.indexOf('?') < 0;      /* 旧笔记：底页卡 */
    return 卡片 === cardSrc;
  }
  function token() {
    const cfg = window.画布本地服务;
    return cfg && typeof cfg.令牌 === 'string' ? cfg.令牌 : '';
  }
  function canEdit() {
    if (location.protocol === 'file:') return false;
    if (!token()) return false;
    try {
      if (window.matchMedia && !window.matchMedia('(pointer: fine)').matches) return false;
    } catch (err) { /* 查不了就当有精细指针 */ }
    return true;
  }
  function pageNameOf(card) {
    return E.annotFileBase(card.dataset.file || '').replace(/\.(html|page\.js)$/i, '');
  }
  function savedBody(card, key) {
    const m = window.画布笔记清单;
    const list = m && m.页面 && m.页面[pageNameOf(card)];
    if (!Array.isArray(list)) return '';
    const src = cardSrcOf(card);
    for (const en of list) {
      if (en && en.组件 === key && 卡片匹配(en, src)) return typeof en.正文 === 'string' ? en.正文 : '';
    }
    return '';
  }
  /* 整理空行：单元之间最多一个空行（围栏内部不动），首尾去空行。只有空格的行是
     内容行（段里保留空行的写法，同 笔记渲染.js 的分块）：不当空行折叠，只有真正的
     空行才折叠 */
  function 整理(源码) {
    const lines = String(源码 || '').replace(/\r\n?/g, '\n').split('\n');
    const out = [];
    let inFence = false, fenceMark = '', blankRun = 0;
    for (const line of lines) {
      const fm = !inFence ? /^ {0,3}(`{3,}|~{3,})/.exec(line) : null;
      if (fm) { inFence = true; fenceMark = fm[1].charAt(0); blankRun = 0; out.push(line); continue; }
      if (inFence) {
        if (new RegExp('^ {0,3}\\' + fenceMark + '{3,}\\s*$').test(line)) inFence = false;
        out.push(line);
        continue;
      }
      if (line === '') {
        blankRun += 1;
        if (blankRun <= 1) out.push(line);
        continue;
      }
      blankRun = 0;
      out.push(line);
    }
    while (out.length && out[0].trim() === '') out.shift();
    while (out.length && out[out.length - 1].trim() === '') out.pop();
    return out.join('\n');
  }
  /* 单元尾部的空行不进编辑框。切单元 把每个单元切到下一个单元的开头，单元之间的
     空行（列表项之间是那个换行）跟在前一个单元后面——带着进编辑框，文档末尾就多出
     空行：光标一落到那里（点在文字下方、Ctrl+End、↓），空行快捷菜单就弹出来；
     在列表项末尾回车时当前行是空行、认不出列表标记，也不会新开一项。编辑框里只放
     内容，尾部留在原处：编辑.end 指向尾部之前，compose / 提交 / 回车拼「后」时
     它自动还在。最后一个有字的行整行保留——新开的列表项是「- 」，标记后面那个
     空格要留着（去掉后回车认不出它是列表项） */
  function 切尾部(slice) {
    let k = slice.length - 1;
    while (k >= 0 && /\s/.test(slice.charAt(k))) k -= 1;
    if (k < 0) return '';
    const 行尾 = slice.indexOf('\n', k);
    return 行尾 === -1 ? slice : slice.slice(0, 行尾);
  }
  /* 提交时算「空」：去空白后没有内容；列表项只剩标记也算（回车新开一项后什么都没
     写就走开，不留一个空的项目符号） */
  function 是空单元(v, 类型) {
    const s = String(v);
    if (!s.trim()) return true;
    return 类型 === 'list' && /^ *(?:[-+*]|\d{1,9}[.)]) *$/.test(s);
  }
  /* 新单元在 整理 之后的新正文里的起点：在要定位的地方放一个哨兵字符再 整理。
     整理会去掉结尾的空行，直接量 整理(…).length 会短一截、指回当前单元（列表项
     末尾回车就进不了新项） */
  function 起点(文本) {
    return 整理(文本 + '\u0000').length - 1;
  }

  /* ===== 面板头部：保存状态 + 清空 ===== */
  function 状态(文本) {
    if (!saveStateEl) return;
    saveStateEl.textContent = String(文本 || '');
    saveStateEl.hidden = !saveStateEl.textContent;
  }
  function 是当前层(st) {
    const s = NB.state();
    return !!(s && s.card === st.card && s.key === st.key);
  }
  function 同步头部() {
    if (!clearBtn) return;
    let 有内容 = false;
    if (当前) {
      if (savedBody(当前.card, 当前.key).trim()) 有内容 = true;
      if (String(正文 || '').trim()) 有内容 = true;
      const d = drafts.get(dk(当前.card, 当前.key));
      if (d && String(d.正文 || '').trim()) 有内容 = true;
    }
    clearBtn.hidden = !(canEdit() && 有内容);
  }

  /* ===== 编辑器实例只建一个；挂载点在隐藏的存放处和单元之间挪动 ===== */
  function 确保编辑器() {
    if (instance) return Promise.resolve(true);
    if (!window.笔记编辑器 || typeof window.笔记编辑器.加载 !== 'function' || typeof window.笔记编辑器.创建 !== 'function') {
      状态(NOTES.editorLoadFail || '编辑器没有加载起来。');
      return Promise.resolve(false);
    }
    if (!editorPromise) {
      editorPromise = window.笔记编辑器.加载().then(() => window.笔记编辑器.创建(mountEl, {
        初始值: '',
        变更: onEditorChange,
        解析地址: 解析地址,
        粘贴: 粘贴,
        回车: onEnter,
      })).then((inst) => {
        instance = inst;
        return true;
      }).catch((err) => {
        editorPromise = null;
        console.error("[EDLOADFAIL]", err && (err.stack || err.message || err));
        状态(NOTES.editorLoadFail || '编辑器没有加载起来。');
        return false;
      });
    }
    return editorPromise;
  }
  function 挂到(el) {
    if (mountEl && el && mountEl.parentElement !== el) el.appendChild(mountEl);
  }
  function 收回挂载() {
    if (mountEl && parkEl && mountEl.parentElement !== parkEl) parkEl.appendChild(mountEl);
  }

  /* ===== 进入 / 提交 / 离开单元 ===== */
  /* 阅读态和编辑态的文字度量不一样（阅读态是面板原来的字号，编辑态根字号 =
     clamp(14px, 14px / 缩放, 24px)，左右内边距也不同），阅读态上点中的屏幕横坐标
     原样交给 光标落在 会换算错字符（实测偏左约两个字符）。进编辑态前先量阅读态
     被点中文本块的「左内边距起点 rx0 + 字号 rfs」，编辑器挂好后量正文区的
     「ex0 + efs」，横坐标按字号比例折算：x' = ex0 + (clientX − rx0) × (efs / rfs)。
     纵坐标照旧（行高差异小）。量不到任何一项就退回原坐标，不抛错 */
  function 读物度量(clientX, clientY) {
    try {
      if (!document.caretRangeFromPoint) return null;
      const range = document.caretRangeFromPoint(clientX, clientY);
      if (!range) return null;
      let node = range.startContainer;
      if (node && node.nodeType === 3) node = node.parentElement;
      if (!(node instanceof Element)) return null;
      const 块 = node.closest('p, li, h1, h2, h3, h4, h5, h6, blockquote, pre, td, th') || node.closest('.note-md') || node;
      const cs = getComputedStyle(块);
      const r = 块.getBoundingClientRect();
      const rx0 = r.left + parseFloat(cs.borderLeftWidth || '0') + parseFloat(cs.paddingLeft || '0');
      const rfs = parseFloat(cs.fontSize);
      if (!isFinite(rx0) || !rfs || rfs <= 0) return null;
      return { rx0: rx0, rfs: rfs };
    } catch (err) {
      return null;
    }
  }
  function 编辑度量() {
    try {
      const cm = mountEl && mountEl.querySelector('.cm-content');
      if (!cm) return null;
      const cs = getComputedStyle(cm);
      const efs = parseFloat(cs.fontSize);
      if (!isFinite(efs) || efs <= 0) return null;
      /* 正文区文字的真实起点：用第一个文本字符的矩形量（源码非空时）。直接拿
         .cm-content 的盒子加内边距算会错位——cherry 的内边距可能记在父级容器上，
         字符矩形才是排版事实 */
      let ex0 = null;
      const walker = document.createTreeWalker(cm, NodeFilter.SHOW_TEXT);
      const first = walker.nextNode();
      if (first && first.textContent.length) {
        const rg = document.createRange();
        rg.setStart(first, 0);
        rg.setEnd(first, Math.min(1, first.textContent.length));
        const rr = rg.getBoundingClientRect();
        if (rr.width > 0) ex0 = rr.left;
      }
      if (ex0 === null || !isFinite(ex0)) {
        const r = cm.getBoundingClientRect();
        ex0 = r.left + parseFloat(cs.borderLeftWidth || '0') + parseFloat(cs.paddingLeft || '0');
      }
      if (!isFinite(ex0)) return null;
      return { ex0: ex0, efs: efs };
    } catch (err) {
      return null;
    }
  }
  /* 进入：slot 是单元占位（块级单元的内容替换成编辑器；列表项隐藏 li-body 把
     编辑器放进去，子列表留在下面）；列表项所在块的内层包裹改成不裁切。度量是
     阅读态的落点（调用方在阅读态 DOM 还在时取好），用于 光标落在 的折算 */
  async function 进入单元(目标, 度量) {
    if (!canEdit() || !当前) return;
    if (编辑) { 提交当前(); renderBody(); }             /* 点了别的单元：先提交当前并重绘 */
    /* 重绘之后重新找元素和单元（提交会重切、重绘） */
    let slot = null, slice = '', start = 正文.length, type = 'p', u = -1;
    if (目标.追加) {
      slot = panelBody.querySelector('.note-newbox');
      if (!slot) return;
      start = 正文.length;
      type = 'p';
    } else {
      slot = panelBody.querySelector('[data-u="' + 目标.u + '"]');
      const units = window.笔记渲染.切单元(正文);
      const un = units[目标.u];
      slice = 切尾部(正文.slice(un.start, un.end));
      start = un.start;
      type = un.type;
      u = 目标.u;
    }
    /* 先把挂载点挪进可见的单元占位，再等库 / 创建——cherry / CM 在 display:none
       的容器里量不出尺寸（之前在隐藏存放处创建会失败），挂在可见槽里创建就没问题 */
    挂到(slot);
    const ok = await 确保编辑器();
    if (!ok) { 收回挂载(); return; }
    slot.setAttribute('data-editing', '1');
    if (type === 'list') {
      const body = slot.querySelector('.note-li-body');
      if (body) body.classList.add('note-li-editing');
    }
    const block = slot.closest('.note-block');
    const scroll = block && block.querySelector('.note-block-scroll');
    if (scroll) scroll.classList.add('note-block-noscroll');
    编辑 = { u: u, start: start, end: start + slice.length, type: type, 原值: slice, 追加: !!目标.追加, card: 当前.card, cardSrc: cardSrcOf(当前.card), key: 当前.key, pageName: 当前.pageName };
    instance.设值(slice);
    instance.聚焦();
    if (!目标.追加 && 度量 && instance.光标落在) {
      /* 横坐标按阅读态 / 编辑态的字号比例折算（编辑度量 量不到就退回原坐标） */
      let 光标X = 度量.x;
      const em = 编辑度量();
      if (em) 光标X = em.ex0 + (度量.x - 度量.rx0) * (em.efs / 度量.rfs);
      try { instance.光标落在(光标X, 度量.y); } catch (err) { /* 拿不到就保持默认光标 */ }
    }
    同步头部();
  }
  /* 提交当前单元：取值 → 写回正文（整理空行；空单元删除；追加按规则拼接）→
     草稿 + 立刻存（内容没变就不动正文、不存）→ 挂载点收回存放处。内容没变时
     正文不动、不发保存，只把编辑器收回并重建阅读态。拼接用 st0.end：它是实时正文
     里这一单元的结尾（onEditorChange 每次合成后跟着更新），不是进单元时的老位置——
     用老位置去切已经变长 / 变短的正文，后面的内容会重复或被截掉 */
  function 提交当前() {
    if (!编辑) return;
    const st0 = 编辑;
    编辑 = null;
    let v = null;
    if (instance) { try { v = String(instance.取值()); } catch (err) { v = null; } }
    if (v === null) v = st0.原值;
    收回挂载();
    let 新 = null;
    if (st0.追加) {
      if (!是空单元(v, 'list')) 新 = 整理(正文 + '\n\n' + v);
      /* 空则正文不动：蓝框回空 */
    } else if (是空单元(v, st0.type)) {
      新 = 整理(正文.slice(0, st0.start) + 正文.slice(st0.end));          /* 空单元删除 */
    } else {
      新 = 整理(正文.slice(0, st0.start) + v + 正文.slice(st0.end));
    }
    const k = dk(当前.card, 当前.key);
    if (新 !== null && 新 !== 正文) {
      正文 = 新;
      drafts.set(k, { 正文: 正文, 名称: 当前.name, 路径: 当前.path });
      保存({ 目标: { card: 当前.card, pageName: 当前.pageName, key: 当前.key, name: 当前.name, path: 当前.path }, 正文: 正文, 实例: null });
    } else {
      if (新 !== null) 正文 = 新;
      if (正文 === savedBody(当前.card, 当前.key)) drafts.delete(k);
    }
  }
  /* 失焦 / Esc / 切层：提交并回到阅读态 */
  function 离开单元() {
    if (!编辑) return;
    提交当前();
    同步头部();
    if (typeof NB.refreshPanel === 'function') NB.refreshPanel();
  }

  /* ===== 编辑器回调 ===== */
  function compose(值) {
    if (!编辑) return 正文;
    if (编辑.追加) return 正文 + '\n\n' + 值;
    return 正文.slice(0, 编辑.start) + 值 + 正文.slice(编辑.end);
  }
  function onEditorChange(源码) {
    if (!编辑) return;
    const 值 = String(源码);
    if (编辑.追加) {
      /* 蓝框：新内容还没成为正文（提交时才拼接），自动保存的值 = 拼接后的草稿 */
      const 草稿值 = 正文 + '\n\n' + 值;
      if (草稿值 !== savedBody(当前.card, 当前.key)) drafts.set(dk(当前.card, 当前.key), { 正文: 草稿值, 名称: 当前.name, 路径: 当前.path });
      else drafts.delete(dk(当前.card, 当前.key));
    } else {
      const 新 = compose(值);                      /* 已有单元：实时合成进正文 */
      if (新 !== 正文) {
        正文 = 新;
        编辑.end = 编辑.start + 值.length;           /* 结尾跟着实时正文走（见 提交当前） */
        if (正文 !== savedBody(当前.card, 当前.key)) drafts.set(dk(当前.card, 当前.key), { 正文: 正文, 名称: 当前.name, 路径: 当前.path });
        else drafts.delete(dk(当前.card, 当前.key));
      }
    }
    同步头部();
    scheduleSave();
  }
  function scheduleSave(delay) {
    if (!编辑 && !drafts.size) return;
    if (pendingSave) clearTimeout(pendingSave);
    pendingSave = setTimeout(() => {
      pendingSave = 0;
      if (saving) { scheduleSave(delay || AUTOSAVE_MS); return; }   /* 上一发还在途：再等一轮 */
      保存();
    }, delay || AUTOSAVE_MS);
  }
  /* 回车（约定 12.4：封装在非组词、非 Shift 的回车时调）。返回 true = 已处理 */
  function onEnter(实例, 信息) {
    if (!编辑) return false;
    const 类型 = 编辑.type;
    if (类型 === 'table' || 类型 === 'code' || 类型 === 'frag' || 类型 === 'hr') return false;
    const 信息2 = 信息 || {};
    const A = String(信息2.前 == null ? '' : 信息2.前);
    const B = String(信息2.后 == null ? '' : 信息2.后);
    const 行 = String(信息2.行 == null ? '' : 信息2.行);
    const 前 = 正文.slice(0, 编辑.start);
    const 后 = 正文.slice(编辑.end);
    if (类型 === 'list') {
      const im = /^(\s*)([-+*]|\d+[.)])(\s+)/.exec(行);
      if (im) {
        const 缩进 = im[1], 标记 = im[2];
        const 内容 = 行.slice(im[0].length);
        if (!内容.trim() && !B.trim()) {
          /* 当前项去掉标记后是空的：删掉这一项，在列表块后面新开段落进入编辑 */
          const units = window.笔记渲染.切单元(正文);
          let k = 编辑.u;
          let 列表尾 = 正文.length;
          while (k < units.length && units[k].type === 'list') { 列表尾 = units[k].end; k += 1; }
          /* 当前项整项删掉，连它后面的换行——编辑框里不放尾部空行，编辑.end 停在换行
             之前，从那里起会多带一个换行、把前后两项隔成两个列表 */
          const 余下 = units[编辑.u] ? 正文.slice(units[编辑.u].end, 列表尾) : 正文.slice(编辑.end, 列表尾);
          const 新 = 整理(正文.slice(0, 编辑.start) + 余下 + '\n\n' + B + 正文.slice(列表尾));
          const 插入偏移 = 起点(正文.slice(0, 编辑.start) + 余下 + '\n\n');
          提交替换(新, 插入偏移, !!B.trim());      /* 光标后有文字才真有新段落（空段落 整理 时会删掉） */
          return true;
        }
        /* 同级新项：同样缩进；无序用同一符号；有序 = 上一项序号 + 1 */
        let 新标记 = 标记;
        const om = /^(\d+)([.)])$/.exec(标记);
        if (om) 新标记 = (parseInt(om[1], 10) + 1) + om[2];
        const 新 = 整理(前 + A + '\n' + 缩进 + 新标记 + ' ' + B + 后);
        const 插入偏移 = 起点(前 + A + '\n');
        提交替换(新, 插入偏移, true);
        return true;
      }
    }
    /* 段落 / 标题 / 引用（以及列表续行上的回车）：光标前结束当前单元，光标后成为
       下面的新单元，新单元立刻进入编辑、光标在开头。光标后没有文字时新段落是空的、
       整理 时会删掉——这时没有新单元，不挪光标（见 提交替换） */
    const 新 = 整理(前 + A + '\n\n' + B + 后);
    const 插入偏移 = 起点(前 + A + '\n\n');
    提交替换(新, 插入偏移, !!B.trim());
    return true;
  }
  /* 提交 + 重绘 + 把编辑器挪进指定偏移所在的新单元。新单元 = 真：光标放进新单元
     （只剩标记的列表项放在标记后面、接着写内容；其它放在开头）——不放的话光标停在
     文档末尾，整篇替换后 CodeMirror 把原来的光标映射到新文档末尾，接着打的字会接在
     下一段的结尾。新单元 = 假（回车后没有产生新单元）：偏移落在哪个单元就进哪个，
     光标保持原样 */
  function 提交替换(新正文, 插入偏移, 新单元) {
    if (编辑) {
      编辑 = null;
      收回挂载();
    }
    正文 = 新正文;
    const k = dk(当前.card, 当前.key);
    if (正文 !== savedBody(当前.card, 当前.key)) drafts.set(k, { 正文: 正文, 名称: 当前.name, 路径: 当前.path });
    else drafts.delete(k);
    保存({ 目标: { card: 当前.card, pageName: 当前.pageName, key: 当前.key, name: 当前.name, path: 当前.path }, 正文: 正文, 实例: null });
    if (typeof NB.refreshPanel === 'function') NB.refreshPanel();
    const units = window.笔记渲染.切单元(正文);
    let 目标 = null;
    let 目标下标 = -1;
    for (let i = 0; i < units.length; i += 1) {
      if (插入偏移 >= units[i].start && 插入偏移 < units[i].end) { 目标 = units[i]; 目标下标 = i; break; }
    }
    if (!目标 && units.length) { 目标 = units[units.length - 1]; 目标下标 = units.length - 1; }
    if (!目标) return;
    const slot = panelBody.querySelector('[data-u="' + 目标下标 + '"]') || panelBody.querySelector('.note-newbox');
    if (!slot) return;
    slot.setAttribute('data-editing', '1');
    if (目标.type === 'list') {
      const body = slot.querySelector('.note-li-body');
      if (body) body.classList.add('note-li-editing');
    }
    const block = slot.closest('.note-block');
    const scroll = block && block.querySelector('.note-block-scroll');
    if (scroll) scroll.classList.add('note-block-noscroll');
    挂到(slot);
    const slice = 切尾部(正文.slice(目标.start, 目标.end));
    编辑 = { u: 目标下标, start: 目标.start, end: 目标.start + slice.length, type: 目标.type, 原值: slice, 追加: false, card: 当前.card, cardSrc: cardSrcOf(当前.card), key: 当前.key, pageName: 当前.pageName };
    instance.设值(slice);
    instance.聚焦();
    if (新单元 && instance.光标置于) instance.光标置于(目标.type === 'list' && 是空单元(slice, 'list') ? slice.length : 0);
    同步头部();
  }

  /* ===== 保存链（同 11.2：串行 + 竞态保护 + 指数退避）===== */
  let saveChain = Promise.resolve();
  function 保存(选项) {
    const run = saveChain.catch(() => { });
    saveChain = run.then(() => doSaveNow(选项 || {}));
    return saveChain;
  }
  function 是当前层(st) {
    const s = NB.state();
    return !!(s && s.card === st.card && s.key === st.key);
  }
  async function doSaveNow(选项) {
    const st = 选项.目标 || (当前 ? { card: 当前.card, pageName: 当前.pageName, key: 当前.key, name: 当前.name, path: 当前.path } : null);
    if (!st) return;
    const 正文值 = 选项.正文 !== undefined ? String(选项.正文) : 正文;
    if (正文值 === savedBody(st.card, st.key)) return;   /* 没有要存的东西：不发请求 */
    const body = {
      页面: st.pageName,
      组件: st.key,
      卡片: cardSrcOf(st.card),          /* 2.0：笔记按画布卡片隔离 */
      正文: 正文值,
      名称: st.name,
      路径: st.path,
    };
    const geo = typeof NB.geometryOf === 'function' ? NB.geometryOf(st.card) : null;
    if (geo && geo.rect && typeof geo.rect.x === 'number') {
      body.位置 = {
        x: Math.round(geo.rect.x), y: Math.round(geo.rect.y),
        w: Math.round(geo.rect.w), h: Math.round(geo.rect.h),
      };
    }
    saving = true;
    if (是当前层(st)) 状态(NOTES.saveStateSaving || '保存中…');
    try {
      const res = await fetch('/api/notes/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'x-canvas-token': token() },
        body: JSON.stringify(body),
      });
      let data = null;
      try { data = await res.json(); } catch (err) { /* 非 JSON 响应当失败 */ }
      if (!res.ok || !data || data.ok !== true) {
        throw new Error(data && data.错误 ? String(data.错误) : 'HTTP ' + res.status);
      }
      saveRetryDelay = 0;
      window.画布笔记清单 = data.清单;
      const k = dk(st.card, st.key);
      const d = drafts.get(k);
      if (!d || d.正文 === 正文值) drafts.delete(k);   /* 只删停在刚保存内容上的草稿 */
      if (typeof NB.refreshPanel === 'function') NB.refreshPanel();
      if (typeof NB.刷新卡片数据 === 'function') NB.刷新卡片数据(st.card);
      if (是当前层(st)) {
        const t = new Date();
        const hh = String(t.getHours()).padStart(2, '0'), mm = String(t.getMinutes()).padStart(2, '0');
        状态((NOTES.saveStateSaved || '已保存 {时间}').split('{时间}').join(hh + ':' + mm));
      }
    } catch (err) {
      saveRetryDelay = saveRetryDelay ? Math.min(saveRetryDelay * 2, 30000) : 1000;
      if (是当前层(st)) 状态(NOTES.saveStateFail || '保存失败：本地服务已停止…');
    } finally {
      saving = false;
      同步头部();
      if (drafts.has(dk(st.card, st.key)) && 正文 !== savedBody(st.card, st.key)) scheduleSave(saveRetryDelay);
    }
  }

  /* ===== 清空（两段确认）：正文设成空、立刻保存、回蓝框并聚焦 ===== */
  function disarmClear() {
    clearArmed = false;
    if (clearTimer) { clearTimeout(clearTimer); clearTimer = 0; }
    if (clearBtn) {
      clearBtn.textContent = NOTES.editorClear || '清空';
      clearBtn.classList.remove('is-armed');
      clearBtn.disabled = false;
    }
  }
  function onClearClick() {
    if (!当前 || !canEdit()) return;
    if (!clearArmed) {
      clearArmed = true;
      clearBtn.textContent = NOTES.editorClearConfirm || '确认清空';
      clearBtn.classList.add('is-armed');
      clearTimer = setTimeout(disarmClear, CLEAR_CONFIRM_MS);
      return;
    }
    disarmClear();
    /* 编辑态先提交收起（挂载点回存放处），再清空 */
    if (编辑) 提交当前();
    正文 = '';
    /* 清空先记成草稿再存。面板渲染取的是「草稿优先」的实时正文，保存是异步的——
       这里直接删草稿的话，紧接着的重绘又把清单里旧的内容取回来画上（蓝框一进入
       编辑就不再重绘），看着像没清掉，旧正文还会跟着下一次保存回来 */
    const k = dk(当前.card, 当前.key);
    if (savedBody(当前.card, 当前.key)) drafts.set(k, { 正文: '', 名称: 当前.name, 路径: 当前.path });
    else drafts.delete(k);
    保存({ 目标: { card: 当前.card, pageName: 当前.pageName, key: 当前.key, name: 当前.name, path: 当前.path }, 正文: '', 实例: null });
    if (typeof NB.refreshPanel === 'function') NB.refreshPanel();
    /* 焦点回编辑框：清空后直接打字有反应 */
    进入单元({ 追加: true }, null);
  }

  /* ===== 页面隐藏 / 关闭：没存成功的草稿 keepalive 补发 ===== */
  function 补发() {
    drafts.forEach((d, k) => {
      const i = k.indexOf('\u0000');
      if (i <= 0) return;
      const 卡片 = k.slice(0, i);
      const 文件 = 卡片.split('?')[0];
      const 页面 = 文件.slice(文件.lastIndexOf('/') + 1).replace(/\.(html|page\.js)$/i, '');
      const body = { 页面: 页面, 卡片: 卡片, 组件: k.slice(i + 1), 正文: String(d.正文 || '') };
      if (d.名称) body.名称 = d.名称;
      if (d.路径) body.路径 = d.路径;
      try {
        fetch('/api/notes/save', {
          method: 'POST',
          keepalive: true,
          headers: { 'Content-Type': 'application/json; charset=utf-8', 'x-canvas-token': token() },
          body: JSON.stringify(body),
        }).catch(() => { /* 收不收得到都不再处理 */ });
      } catch (err) { /* 页面正在卸载：尽力而为 */ }
    });
  }
  window.addEventListener('pagehide', () => 补发());
  document.addEventListener('visibilitychange', () => { if (document.hidden) 补发(); });
  window.addEventListener('beforeunload', (e) => {
    if (!drafts.size) return;
    e.preventDefault();
    e.returnValue = '';
  });

  /* ===== 解析地址 / 粘贴（约定第 4 节）===== */
  function 解析地址(相对地址) {
    const s = String(相对地址 || '');
    if (/^(https?:|data:|blob:|#|\/)/i.test(s)) return s;
    return '笔记/' + s;
  }
  function fileBase64(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onerror = () => reject(new Error('读文件失败'));
      r.onload = () => {
        const s = String(r.result || '');
        const i = s.indexOf(',');
        resolve(i >= 0 ? s.slice(i + 1) : '');
      };
      r.readAsDataURL(file);
    });
  }
  function textBase64(text) {
    const bytes = new TextEncoder().encode(text);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }
  async function 上传附件(类型, 数据) {
    const res = await fetch('/api/notes/attachment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'x-canvas-token': token() },
      body: JSON.stringify({ 类型: 类型, 数据: 数据 }),
    });
    let data = null;
    try { data = await res.json(); } catch (err) { /* 非 JSON 当失败 */ }
    if (!res.ok || !data || data.ok !== true || !data.文件) {
      throw new Error(data && data.错误 ? String(data.错误) : 'HTTP ' + res.status);
    }
    return data;
  }
  function imageTypeOf(file) {
    const m = /^image\/(png|jpeg|jpg|gif|webp|svg\+xml)$/i.exec(String(file.type || ''));
    if (m) return m[1].toLowerCase() === 'svg+xml' ? 'svg' : m[1].toLowerCase();
    const e = /\.(png|jpe?g|gif|webp|svg)$/i.exec(String(file.name || ''));
    return e ? e[1].toLowerCase() : null;
  }
  async function 粘贴(载荷, 实例) {
    if (!载荷 || (!Array.isArray(载荷.图片) && typeof 载荷.片段 !== 'string')) return false;
    try {
      let inserted = '';
      if (Array.isArray(载荷.图片)) {
        for (const f of 载荷.图片) {
          const 类型 = imageTypeOf(f);
          if (!类型) { 状态(NOTES.pasteBadImage || '不支持的图片类型。'); return false; }
          状态(NOTES.editorUploading || '正在上传附件…');
          const r = await 上传附件(类型, await fileBase64(f));
          inserted += (inserted ? '\n' : '') + '![](' + r.文件 + ')';
        }
      }
      if (typeof 载荷.片段 === 'string' && 载荷.片段.trim()) {
        状态(NOTES.editorUploading || '正在上传附件…');
        const r = await 上传附件('html', textBase64(载荷.片段));
        inserted += (inserted ? '\n' : '') + '\n```x-html\n' + r.文件 + '\n```\n';
      }
      if (!inserted) return false;
      实例.插入文本(inserted);
      状态('');
      return true;
    } catch (err) {
      状态((NOTES.pasteFail || '粘贴处理失败：{原因}').split('{原因}').join(String((err && err.message) || err)));
      return false;
    }
  }

  /* ===== 面板钩子（画布-笔记.js 调）===== */
  /* renderPanel 重建正文之前的守卫：编辑态属于同一层 → 返回 true（不重建正文，
     保住编辑器）；属于别的层（切层）→ 先提交收起再重建；组词挂起的编辑器随
     正文重建被移除，静默销毁。正文同步：未在编辑时从草稿 / 清单取 */
  function 渲染前(card, key, sel) {
    if (挂起) 静默结束挂起();
    const pageName = pageNameOf(card);
    const cardSrc = cardSrcOf(card);
    if (编辑) {
      const same = sel && sel.card === 编辑.card && key === 编辑.key && cardSrc === 编辑.cardSrc;
      if (same) return true;
      提交当前();
    }
    /* 先更新当前层，再取正文（当前正文 需要 当前 已就位，首次渲染时正文才会
       从清单里取到） */
    if (sel) {
      if (!当前) 当前 = { card: sel.card, pageName: pageName, key: key, name: sel.name, path: sel.path };
      else {
        当前.card = sel.card;
        当前.pageName = pageName;
        当前.key = key;
        当前.name = sel.name;
        当前.path = sel.path;
      }
    }
    正文 = 当前正文();
    return false;
  }
  function 当前正文() {
    if (!当前) return '';
    const d = drafts.get(dk(当前.card, 当前.key));
    if (d) return String(d.正文 || '');
    return savedBody(当前.card, 当前.key);
  }
  function renderBody() {
    if (typeof NB.refreshPanel === 'function') NB.refreshPanel();
  }
  /* renderPanel 每次：头部（清空可见性 / 阅读态的状态文字）同步。阅读态有草稿
     （没存成功的内容）就显示「有未保存的修改」；编辑态的状态归保存流程管 */
  function 面板已渲染() {
    同步头部();
    if (!编辑 && !saving) {
      if (当前 && drafts.has(dk(当前.card, 当前.key))) 状态(NOTES.saveStateDirty || '有未保存的修改');
      else 状态('');
    }
  }

  /* ===== 接线 ===== */
  const clearBtnEl = document.querySelector('#notePanel .note-panel-clear');
  const saveStateEl2 = document.querySelector('#notePanel .note-panel-savestate');
  if (clearBtnEl) {
    clearBtn = clearBtnEl;
    clearBtn.textContent = NOTES.editorClear || '清空';
    clearBtn.addEventListener('click', onClearClick);
  }
  if (saveStateEl2) saveStateEl = saveStateEl2;
  panelBody = document.querySelector('#notePanel .note-panel-body');
  /* 编辑器挂载点 + 存放处：挂在面板上（renderPanel 只重建 panelBody 的内容，
     存放处不能被重建掉） */
  const panelEl = document.getElementById('notePanel');
  if (panelEl) {
    parkEl = document.createElement('div');
    parkEl.className = 'note-edit-park';
    parkEl.hidden = true;
    mountEl = document.createElement('div');
    mountEl.className = 'note-edit-mount';
    parkEl.appendChild(mountEl);
    panelEl.appendChild(parkEl);
    /* 焦点离开面板 → 提交并回阅读态（relatedTarget 还在面板或弹层里不算；
       窗口失焦不算离开）。气泡 / 菜单里的 mousedown 在捕获阶段 preventDefault
       （那些按钮是不可聚焦的 span，按下会把焦点挪回 body 导致编辑器被销毁），
       见下面的捕获监听 */
    panelEl.addEventListener('focusout', (e) => {
      if (!编辑) return;
      if (!document.hasFocus()) return;              /* 切窗口 / 弹文件框：回来继续写 */
      const to = e.relatedTarget;
      if (to instanceof Element && (panelEl.contains(to) || to.closest('[data-note-editor-popup]'))) return;
      离开单元();
    });
    panelEl.addEventListener('mousedown', (e) => {
      if (!编辑) return;
      const t = e.target;
      if (!(t instanceof Element)) return;
      if (!t.closest('.cherry-bubble, .cherry-floatmenu, .cherry-dropdown, .cherry-color-wrap, .cherry-insert-table-menu, [data-note-editor-popup]')) {
        /* 编辑中点了别的单元 / 蓝框：也不让焦点挪走。焦点一走就触发上面的 focusout →
           提交并重绘，按下的那个元素被换掉，Chrome 就不再发 click（按下和松开的不是
           同一个元素）——这一下只会结束编辑，进不了点中的那一层，要点第二下。挡掉
           默认的焦点变化后 click 照常落在原元素上，由单击处理走「先提交当前、再进入
           点中的单元」。正在编辑的那个单元自己不挡（点它的标记 / 留白 = 退出编辑） */
        const 单元 = t.closest('.note-panel-body [data-u], .note-panel-body .note-newbox');
        if (e.button === 0 && 单元 && !单元.hasAttribute('data-editing')) e.preventDefault();
        return;
      }
      if (t.closest('input, textarea, select, [contenteditable], button')) return;
      e.preventDefault();                            /* 焦点留在编辑器，pointerup 照常 */
    }, true);
  }
  /* 单击落点（约定 12.3）：document 捕获阶段监听——提交 / 失焦会把单元的原始
     元素重建替换掉，随后的 click 可能落在 #notePanel 甚至不冒泡到面板；捕获
     阶段在 document 上必然最先、必然收到。pointerdown 记下点中的单元
     （data-u / 蓝框），click 用记下的序号重新找元素进入 */
  document.addEventListener('pointerdown', (e) => {
    downPos = { x: e.clientX, y: e.clientY, button: e.button };
    待点单元 = null;
    if (!canEdit()) return;
    const t = e.target;
    if (!(t instanceof Element)) return;
    if (t.closest('.note-newbox')) { 待点单元 = { 追加: true }; return; }
    const uEl = t.closest('[data-u]');
    if (uEl && !uEl.closest('.note-edit-mount')) 待点单元 = { u: parseInt(uEl.getAttribute('data-u'), 10) };
  }, true);
  document.addEventListener('click', (e) => {
    if (!canEdit()) return;
    if (!downPos || downPos.button !== 0) return;
    if (Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > CLICK_SLOP) return;
    const t = e.target;
    if (!(t instanceof Element)) return;
    if (t.closest('a, button, iframe, input, textarea, select, [data-note-editor-popup], .note-edit-mount')) return;
    const 目标 = 待点单元;
    待点单元 = null;
    if (!目标) return;
    const 度量 = 读物度量(e.clientX, e.clientY);
    进入单元(目标, 度量);
  }, true);
  /* 气泡 / 空行菜单等弹层（约定 12.1/11.1：cherry 渲染在编辑器容器内部，挂到
     body 下的由封装补 data-note-editor-popup）。Esc 判定用：真实落在视口里的
     弹层才算开着——cherry 会把备用的弹层节点留在 DOM 里（画外 / 零尺寸） */
  function 弹层开着() {
    const vh = window.innerHeight, vw = window.innerWidth;
    const els = document.querySelectorAll('.cm-tooltip, .cherry-suggester-panel, .cherry-dropdown, .cherry-color-wrap, .cherry-insert-table-menu, .cherry-bubble, .cherry-floatmenu, [data-note-editor-popup]');
    for (const el of els) {
      if (!(el instanceof Element)) continue;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
      if (r.bottom <= 0 || r.right <= 0 || r.top >= vh || r.left >= vw) continue;
      return true;
    }
    return false;
  }
  /* Esc（捕获阶段）：编辑单元时第一发 Esc 给编辑器关弹层，弹层还开着则第二发
     强制提交并离开（cherry 的选中气泡不吃 Esc）；没有弹层就直接提交并离开。
     不发给页面 canvas-notes-up。输入法组词中一律不接管 */
  document.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if (e.key === 'Escape' && 编辑) {
      if (弹层开着()) {
        escToEditorCount += 1;
        if (escToEditorCount < 2) return;
        escToEditorCount = 0;
        e.preventDefault();
        e.stopPropagation();
        离开单元();
        return;
      }
      escToEditorCount = 0;
      e.preventDefault();
      e.stopPropagation();
      离开单元();
      return;
    }
    if (!弹层开着()) escToEditorCount = 0;
    const t = e.target;
    if (!(t instanceof Element) || !t.closest(编辑选择器)) return;
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key === 's' || e.key === 'S')) {
      e.preventDefault();
      保存();
    }
  }, true);
  /* 焦点在编辑器（或弹层）里时，画布的全局按键在 document 冒泡阶段由 body 拦截
     （挂在 body：必然先于 document 上的监听）；焦点不在编辑器里时画布按键和第一
     期完全一样 */
  (document.body || document.documentElement).addEventListener('keydown', (e) => {
    const t = e.target;
    if (!(t instanceof Element) || !t.closest(编辑选择器)) return;
    e.stopPropagation();
  });
  /* 挂在 body 下的编辑器弹层：普通滚轮留给弹层；Ctrl/⌘+滚轮不拦，照旧缩放画布。
     面板内的滚轮完全不拦（isPanelTarget），缩放走 选中失效 → 先提交 */
  document.addEventListener('wheel', (e) => {
    const t = e.target;
    if (!(t instanceof Element) || !t.closest('[data-note-editor-popup]')) return;
    e.stopPropagation();
  }, true);

  /* ===== 对外（画布-笔记.js 调的钩子 + 测试查询）===== */
  window.画布笔记编辑 = {
    /* renderPanel 重建正文之前的守卫：同层编辑态返回 true（不重建，保住编辑器）；
       换层先提交收起 */
    渲染前: 渲染前,
    /* renderPanel 渲染阅读态用的正文：这里给出实时正文（含还没存成功的草稿、刚回车
       拆出来的新单元）。面板原来直接读清单里已保存的正文——保存是异步的，回车后
       立刻重绘时读到的还是旧的，单元编号和实时正文对不上，编辑器会挂错位置 */
    取正文: 当前正文,
    /* 能不能编辑（file: / 预览 / 触屏 = 不能） */
    可编辑: canEdit,
    /* renderPanel 每次：头部同步 */
    面板已渲染: 面板已渲染,
    /* cancel（取消选中）：提交并收起 */
    选中失效() { if (编辑) 离开单元(); },
    /* 测试 / 调试用只读取法 */
    调试实例() { return instance || null; },
    调试草稿数() { return drafts.size; },
    调试正文() { return 正文; },
  };
})();
