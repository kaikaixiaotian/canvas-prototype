/* ═══════════════════════════════════════════════════════════
   画布引擎 · 笔记区（画布侧）：被选中卡片右侧的 Markdown 笔记面板、
   画布渲染的蓝框和角标（装饰层）、页面 ⇄ 画布的笔记消息、开关与自动隐藏规则、
   正文区的装载挂接点（整篇所见即所得的编辑主体、自动保存、清空都在
   画布-笔记编辑.js，重构方案第 8 节第 4 步：能编辑时正文区是 Milkdown 编辑器，
   没有阅读态 / 编辑态之分，也没有蓝框；本文件留的钩子——renderPanel 先调
   画布笔记编辑.渲染前（返回 true = 编辑器已在位或正在装载，正文不重建、
   不渲染只读 HTML），返回 false（不能编辑 / 编辑器不可用）才用 笔记渲染.js
   渲染只读正文，渲染后调 面板已渲染 同步头部（保存状态 + 清空）；cancel 调
   选中失效（切层 / 拖动缩放 / 点空白 → 面板隐藏，草稿照防抖保存）；
   isPanelTarget / 遮挡判定把编辑器弹层（[data-note-editor-popup]）算进
   「面板自己的一块」）。
   LOCALIZE: instantiating agent MUST translate every value in
   NOTES_STRINGS to the user's conversation language. Machine fields
   (id/class/data-*) remain English.
   依赖：画布.js（E）、笔记渲染.js（window.笔记渲染）。清单「笔记/笔记清单.js」
   是同步脚本生成的可选文件（window.画布笔记清单）：老项目没有它、加载 404，
   引擎要照常工作（面板只显示占位）。加载顺序在 画布-交互.js 之后；
   画布-笔记编辑.js 再在本文件之后。
   ▍页面 ⇄ 画布的笔记协议（页面侧是 资源/画布桥.js）
     canvas-press           页面 → 画布：（无字段）页面里一次真实的指针按下
     canvas-notes-select    页面 → 画布：{ key, name, path, rect, root } 选中 / 切到某一层
     canvas-notes-cleared   页面 → 画布：（无字段）页面自己把选中清掉了
     canvas-notes-anchors   页面 → 画布：{ page, missing } 页面按笔记数据解析锚点的结果：missing 是
                            解析不到的 key 数组（失联笔记，面板底部提示用）；结果变了才发
     canvas-notes-geometry  页面 → 画布：{ rect, clip, badges, bg, fg } 蓝框 / 角标几何 + 右缘配色：
                            rect 是当前选中层的文档坐标矩形（整页 = 页面矩形；没选中或没渲染
                            = null）；clip 是裁剪它的祖先滚动区的盒子交集（不含元素自己的矩形，
                            无滚动裁剪 = null）；badges = [{ key, n, x, y }] 角标圆心的文档坐标；
                            bg / fg 是页面右缘的底色和正文字色（取不到 = null）。rAF 节流、变化才发
     canvas-notes-data      画布 → 页面：{ page, list } 这一页的笔记数据，list = [{ key, n }]
     canvas-notes-clear     画布 → 页面：（无字段）取消选中
     canvas-notes-up        画布 → 页面：（无字段）退回上一层（画布这边按了 Esc）
     canvas-notes-root      画布 → 页面：（无字段）选中整页（原生双击还没加载的卡：页面就绪后补发）
     canvas-notes-pick      画布 → 页面：{ key } 干净地点了角标（画布侧判定），页面选中并上报
     canvas-scroll          画布 → 页面：{ x, y, dx, dy } 滚轮落在角标上：x / y 是页面内坐标，
                            页面替落点下的滚动区滚（滚到头或不在滚动区上就什么都不做）
   ▍自动隐藏（逐条实现，每条都能单独验证）
     1 父文档一次真实按下、落点不在面板也不在选中卡（缩放按钮除外）→ 取消并回发 canvas-notes-clear；
       按在选中卡的角标上不算点到外面，按在别的卡的角标上等同按了别的卡
     2 收到别的卡的 canvas-press → 取消；同一张卡的不取消
     3 开始拖动 / 缩放 / 捏合（核心在画布.js 派发 window 的 canvas:gesturestart）→ 取消；
       focusPage 的放大动画和缩放按钮不走那条路，不会取消
     4 页面的 canvas-notes-cleared → 只隐藏（页面已经清了，不回发 clear）
     5 选中卡的 iframe 被卸载（懒加载）→ 隐藏，并把这张卡的角标和几何一并清掉
       （页面没了，不回发 clear；卡片重新加载后角标随几何上报回来）
     6 点面板自己不算点到外面（规则 1 里排除）
     7 隐藏之后只有再次 canvas-notes-select / canvas-notes-root（选中）才重新打开
   ▍面板（方案 10-② / 重构方案 5.8：屏幕尺寸，不随画布缩放）
     div#notePanel.note-panel 挪出画布层：直接挂在 body 下（和导出菜单、目录抽屉
     同一套「界面自己的一块」），position: fixed、层级 1200 同层（目录抽屉的遮罩
     1300 / 抽屉 1400 在它之上）；不带 canvas-el class（取景 fitView / fitAllView、
     导出 collectScene、测试都用 .canvas-el 找卡）。它不在 #viewport 里，画布的
     指针按下 / 滚轮 / 触摸监听（都挂在 viewport 上）天然收不到——点面板不触发
     平移缩放、滚轮原生滚面板内容；角标拾取的 UI_COVER 把它算成遮挡。位置按页卡
     的屏幕坐标算：left = 页卡右缘屏幕坐标 + 8（画布里留着看蓝框伸出的 3px）、
     top 0、高度 = 视口高、宽 380（窄视口按比例收，见 panelWidthFor）；画布平移 /
     缩放写 #world 的 style，syncHitSize 的观察器顺带把开着的面板挪到新位置。
     页卡右缘跑出视口左边时面板贴视口左边（留 8px），不跟着跑出去。靠页卡那一侧
     仍是面板的 border-left 2px 深灰（#4b4b4b）竖线，无圆角，阴影只往右投。
     面板开着时固定界面避让：摆位把面板左缘写进根元素的 --notes-left、body 加
     notes-open 类（隐藏时在 cancel 里清掉），右上角操作行 / 缩放控件 / 导出菜单
     靠它挪到面板左边（画布.css 的 body.notes-open 规则）——面板盖着的入口要一直点得到。
     ① 底色跟页面右缘（canvas-notes-geometry 的 bg / fg），正文字色按对比度挑（WCAG
     ≥ 4.5 用页面的，否则按底色明暗选深字 / 浅字），取不到 bg 默认白底；头部 / 表格线 /
     引用条 / 代码块底 / 分隔线 / 链接色都从这对颜色派生（画布.css 的 --np-bg / --np-fg）。
   ▍装饰层（方案 10-③：蓝框和角标由画布渲染，可以超出原型范围）
     div#noteDecor.note-decor 放在 #world 里：蓝框 .note-frame 画在选中矩形外侧 3px
     （2px 蓝 + 淡白外圈），和「页面矩形外扩 4px」及页面报来的滚动可视交集（clip）
     求交后用 clip-path 裁出看得见的部分；角标 .note-badge-wrap 定位在页面报来的锚点
     上，20px 圆（视觉随缩放变小是预期的），命中区反向缩放保持约 28px 屏幕尺寸——
     缩放到 25% 以下也能稳定点到。层级 40，高于卡片（面板挪到了屏幕层，盖过它的
     遮挡判定在 nearestBadge 的 UI_COVER 里；贴页面边缘的角标在画布上完整露出）。
     角标用不带语义的 div（不设 tabindex），不用 button：手指 / 鼠标从角标
     上起手拖动照常进画布的平移手势；单击的判定在画布侧（位移 > 6px 不算干净），
     干净抬起发 canvas-notes-pick；滚轮落在角标上转发 canvas-scroll 给页面。
   ▍双击
     双击已加载的卡：页面发 canvas-notes-select（选中整页）再发 canvas-dblclick；
     画布-交互.js 聚焦时经 window.画布笔记.asideFor(card) 给右侧面板留位
     （aside = 面板占位宽，屏幕 px = 面板宽 380 + 间距 8 + 右缘边距 24 = 412）。
     原生双击还没加载的卡：这里记下「刚被原生双击过」，等这张卡的页面发来
     canvas-bridge 后补发 canvas-notes-root 并按「卡 + 面板」重新取景，面板随之打开。
     点角标（canvas-notes-pick → select）时卡可能没放大：面板打开后不在视野里就把它
     带进视野——放得下只平移（尽量少动、留 24px），放不下用 focusPage(card, { aside })
     取景；这段平移不派发 canvas:gesturestart，不会触发规则 3 的取消。
   ▍测试接口：window.画布笔记.state()（当前选中或 null）、panel()（面板屏幕矩形或
   null）、frameRect()（蓝框屏幕矩形或 null）、badges()（画布侧角标列表）。
   ═══════════════════════════════════════════════════════════ */
(() => {
  const E = window.画布引擎;
  const world = E.dom.world;
  const viewport = E.dom.viewport;

  const NOTES_STRINGS = {
    keyLine: '组件标识：{key}',
    emptyTitle: '这一层还没有笔记',
    emptyHint: '要给这一层写笔记：在「笔记/{page}/」下新建 Markdown 文件，文件头部写「页面:」和「组件:」两行。',
    fileHint: '当前是双击打开的只读模式：请从启动器打开。',
    missingOne: '有 1 篇笔记找不到对应的组件：{names}',
    missingMany: '有 {n} 篇笔记找不到对应的组件：{names}',
    /* —— 编辑（画布-笔记编辑.js / 笔记编辑器.js 消费；面板头部的保存状态和清空也在这张表）—— */
    editorPlaceholder: '在这里写笔记…',
    linkBadHint: '链接地址只能是 http(s)、mailto、#锚点 或 _附件/…，这次没有改。',
    embedOff: '这个地址不是项目里的页面，没有加载。',
    onlineHint: '这里的笔记是临时存储的，需要同步回本地',
    saveStateSaving: '保存中…',
    saveStateSaved: '已保存 {时间}',
    saveStateFail: '保存失败：本地服务已停止，内容留在草稿里',
    saveStateDirty: '有未保存的修改',
    editorLoading: '正在加载编辑器…',
    editorLoadFail: '编辑器没有加载起来，先以只读排版显示；切到别的层再切回来会重试。',
    editorClear: '清空',
    editorClearConfirm: '确认清空',
    editorUploading: '正在上传附件…',
    pasteFail: '粘贴处理失败：{原因}。这次没有插入。',
    pasteBadImage: '不支持的图片类型：只支持 png、jpg、jpeg、gif、webp、svg。',
  };

  const PANEL_W = 380;               /* 面板宽（屏幕 px，不随画布缩放——重构方案 5.8 / N2） */
  const PANEL_GAP = 8;               /* 面板与卡的间距（屏幕 px，方案 5.8「留 8px」；画布里留着看蓝框伸出卡外的 3px） */
  const PANEL_DOCK_PAD = 8;          /* 页卡右缘跑出视口左边时，面板贴视口左边留的边距（屏幕 px） */
  const PANEL_MIN_W = 220;           /* 窄视口下面板收窄的下限（屏幕 px，再小没法用了） */
  const PANEL_SHRINK_RATIO = 0.32;   /* 窄视口下面板宽 = 视口宽 × 这个比例（面板全宽放不下时才起作用） */
  const CARD_LABEL_H = 40;           /* 卡高 = 页面高 + 40（编号留白，与引擎 / 脚本同一口径） */
  const PANEL_EDGE_PAD = 24;         /* 取景给面板右缘留的边距（屏幕 px，和 ENSURE_MARGIN 同一口径） */
  const NOTES_ASIDE = PANEL_W + PANEL_GAP + PANEL_EDGE_PAD;   /* focusPage 取景给「卡 + 面板」留的宽度 = 412（屏幕 px，满宽面板） */
  const FRAME_OUT = 3;               /* 蓝框画在选中矩形外侧 3px（画布渲染，可以出原型范围） */
  const PAGE_EXTEND = 4;             /* 蓝框最多伸出页面矩形 4px：和「页面矩形外扩 4px」求交，防框飘远 */
  const PICK_SLOP = 6;               /* 角标按压位移超过这个屏幕像素数就不算「干净地点了角标」 */
  const ROOT_PENDING_MS = 8000;      /* 原生双击后等多久内的 canvas-bridge 还算「刚双击过」 */
  const ENSURE_DELAY_MS = 450;       /* 面板打开后过多久查「在不在视野里」（让双击的取景动画先跑完） */
  const ENSURE_MARGIN = 24;          /* 带进视野时四周留的边距（屏幕 px） */

  /* 窄视口的面板宽：视口宽 × 比例和下限取大、和满宽取小，最后绝不超出视口。
     ≥ 1188px 的视口都是满宽 380（1280 / 1440 / 1920 全在内），再窄按比例收 */
  function panelWidthFor(viewW) {
    const w = Math.min(PANEL_W, Math.max(PANEL_MIN_W, Math.round(viewW * PANEL_SHRINK_RATIO)));
    return Math.max(24, Math.min(w, viewW - PANEL_DOCK_PAD * 2));
  }
  /* 当前视口下 focusPage 的 aside（屏幕 px）：面板宽 + 间距 + 右缘边距；
     满宽面板时就是 NOTES_ASIDE（412） */
  function asideWidthFor(viewW) {
    return panelWidthFor(viewW) + PANEL_GAP + PANEL_EDGE_PAD;
  }

  let sel = null;                    /* 当前选中：{ card, key, name, path } | null */
  const missingByCard = new Map();   /* 卡片地址 → 失联笔记 key 数组 */
  const geoByCard = new Map();       /* 卡 → 最近一次 canvas-notes-geometry（rect / clip / badges / bg / fg） */
  const badgeWraps = new Map();      /* 卡 → Map(key → 角标 wrap 元素)，画在 #world 的装饰层里 */
  let ensureTimer = 0;               /* 「带进视野」的延迟检查 */
  let panAnim = 0;                   /* 面板带进视野的平移动画 */
  let pickTrack = null;              /* 角标上按着的指针：{ key, card, pointerId, sx, sy, moved } */

  let panel = null, panelCrumb = null, panelName = null, panelKeyEl = null, panelBody = null, panelFoot = null;
  let panelSave = null, panelClear = null;   /* 头部右侧：保存状态文字 + 「清空」（画布-笔记编辑.js 用） */
  let decor = null, frameEl = null;  /* 装饰层（蓝框 + 角标，画布渲染、可出原型范围） */

  function esc(s) {
    return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  /* ===== 面板骨架：启动时建好、hidden 着；打开只是摆位置 + 填内容 =====
     挂在 body 下（重构方案 5.8：面板是屏幕尺寸的「界面自己的一块」，和导出菜单、
     目录抽屉同层，见文件头▍面板）。头部右侧的保存状态 + 「清空」在这里建、默认
     hidden：可见性和点击都归 画布-笔记编辑.js（能编辑且这一层有内容才显示；清空
     是两段确认）。没有「编辑 / 保存 / 取消」按钮——编辑是点进正文就地开始（约定
     第 11 节） */
  function buildPanel() {
    panel = document.createElement('div');
    panel.id = 'notePanel';
    panel.className = 'note-panel';
    panel.hidden = true;
    panel.innerHTML = '<header class="note-panel-head">' +
        '<div class="note-panel-crumb"></div>' +
        '<div class="note-panel-name"></div>' +
        '<div class="note-panel-key"></div>' +
        '<div class="note-panel-headside">' +
          '<span class="note-panel-savestate" hidden></span>' +
          '<button type="button" class="note-panel-clear" hidden></button>' +
        '</div>' +
      '</header>' +
      '<div class="note-panel-body"></div>' +
      '<footer class="note-panel-foot"></footer>';
    panelCrumb = panel.querySelector('.note-panel-crumb');
    panelName = panel.querySelector('.note-panel-name');
    panelKeyEl = panel.querySelector('.note-panel-key');
    panelSave = panel.querySelector('.note-panel-savestate');
    panelClear = panel.querySelector('.note-panel-clear');
    panelBody = panel.querySelector('.note-panel-body');
    panelFoot = panel.querySelector('.note-panel-foot');
    panelClear.textContent = NOTES_STRINGS.editorClear;
    document.body.appendChild(panel);
  }

  /* ===== 清单（可选）：按卡片取条目；清单不存在（404）时返回空 =====
     笔记按画布卡片隔离：条目带「卡片」（清单里的「文件」原样，可带 ?参数）；
     没写的旧笔记算底页卡（不带参数的那张）。同一页面文件的不同卡片各记各的。 */
  function cardSrcOf(card) { return 归一卡地址(card.dataset.src || card.dataset.file || ''); }
  /* 卡片地址 = 清单里的「文件」原样：去掉引擎自己加的 canvas=1（它不是卡片身份的一部分） */
  function 归一卡地址(src) {
    const s = String(src || '');
    const q = s.indexOf('?');
    if (q < 0) return s;
    const base = s.slice(0, q);
    const params = s.slice(q + 1).split('&').filter((kv) => kv && kv.split('=')[0] !== 'canvas');
    return params.length ? base + '?' + params.join('&') : base;
  }
  function 卡片匹配(条目, cardSrc) {
    const 卡片 = String((条目 && 条目.卡片) || '');
    if (!卡片) return cardSrc.indexOf('?') < 0;      /* 旧笔记：底页卡 */
    return 卡片 === cardSrc;
  }
  function manifestEntries(card) {
    const m = window.画布笔记清单;
    if (!m || !m.页面 || typeof m.页面 !== 'object') return [];
    const list = m.页面[pageNameOf(card)];
    if (!Array.isArray(list)) return [];
    const src = cardSrcOf(card);
    return list.filter((en) => 卡片匹配(en, src));
  }
  function entryFor(card, key) {
    const list = manifestEntries(card);
    for (const en of list) if (en && en.组件 === key) return en;
    return null;
  }
  /* 页面名：页面文件名去掉扩展名（dataset.file 是去掉 ? 参数的地址） */
  function pageNameOf(card) {
    return E.annotFileBase(card.dataset.file || '').replace(/\.(html|page\.js)$/i, '');
  }
  function sendToCard(card, data) {
    const f = card.querySelector('iframe');
    if (!f || !f.contentWindow) return;
    try { f.contentWindow.postMessage(data, '*'); } catch (err) { /* 发不出去（跨源 / 已卸载）就算了 */ }
  }
  /* 把清单里这一页的条目发给这张卡的页面（{ key, n }，n 是页内序号）。
     页面就绪（canvas-bridge）和编辑保存成功（清单变了，角标数字要按新清单重排、
     失联提示要刷新）都会走这里；页面收到后重解析并回发几何 */
  function sendCardData(card) {
    const pageName = pageNameOf(card);
    const list = manifestEntries(card).map((en, i) => ({ key: String(en && en.组件 !== undefined ? en.组件 : ''), n: i + 1 }));
    /* card：这张卡的地址（带参数）。页面侧据此核对笔记归属，不是自己的卡的数据一律不收 */
    sendToCard(card, { type: 'canvas-notes-data', page: pageName, card: cardSrcOf(card), list: list });
  }

  /* ===== 打开 / 切层：摆位置、填头部和正文 ===== */
  function select(card, d) {
    if (!card || card.dataset.annot) return;
    const pageName = pageNameOf(card);
    const key = typeof d.key === 'string' && d.key ? d.key : '@page';
    const name = typeof d.name === 'string' && d.name ? d.name : (key === '@page' ? pageName : key);
    sel = {
      card: card,
      key: key,
      name: name,
      path: typeof d.path === 'string' && d.path ? d.path : name,
    };
    renderPanel();
    panel.hidden = false;
    /* 蓝框跟着换到这张卡（几何已上报的话） */
    const d0 = geoByCard.get(card);
    if (d0) {
      const px = parseFloat(card.style.left) || 0;
      const py = parseFloat(card.style.top) || 0;
      refreshFrame(card, px, py, card.offsetWidth, card.offsetHeight - CARD_LABEL_H);
    }
    scheduleEnsure();                 /* 稍后确认面板在视野里（等双击的取景动画先跑完） */
  }

  /* ===== 面板摆位（屏幕坐标，重构方案 5.8）：left = 页卡右缘的屏幕坐标 + 8，
     top 0、高 = 视口高、宽 380（窄视口按 panelWidthFor 收，绝不超出视口）。
     页卡右缘的屏幕坐标 = 视口原点 + 画布坐标 × zoom + pan；右缘跑到视口左边
     外面时面板贴视口左边（留 PANEL_DOCK_PAD），不跟着跑出去。
     同时把面板左缘的屏幕坐标写进根元素的 --notes-left、给 body 加 notes-open 类：
     右上角操作行、缩放控件、导出菜单 / 提示条这些固定界面据此避让到面板左边
     （画布.css 的 body.notes-open 规则）。位置是「页卡右缘 + 8」不是贴死右边，
     所以每次摆位都要重写这个变量；面板藏起来时在 cancel 里清掉，界面回原位 */
  function layoutPanel() {
    const r = viewport.getBoundingClientRect();
    const z = E.view.zoom > 0 ? E.view.zoom : 1;
    const px = parseFloat(sel.card.style.left) || 0;
    const cardRight = r.left + (px + sel.card.offsetWidth) * z + E.view.panX;
    const left = Math.round(Math.max(cardRight + PANEL_GAP, r.left + PANEL_DOCK_PAD));
    panel.style.left = left + 'px';
    panel.style.top = Math.round(r.top) + 'px';
    panel.style.height = Math.round(r.height) + 'px';
    panel.style.width = panelWidthFor(r.width) + 'px';
    document.documentElement.style.setProperty('--notes-left', left + 'px');
    document.body.classList.add('notes-open');
  }

  function renderPanel() {
    const card = sel.card;
    const pageName = pageNameOf(card);
    applyPanelColors(card);                         /* 底色 / 字色跟页面右缘（取不到 = 白底深字） */
    layoutPanel();
    panelCrumb.textContent = sel.path;
    panelName.textContent = sel.name;
    panelKeyEl.textContent = NOTES_STRINGS.keyLine.split('{key}').join(sel.key);
    /* 正文装载（重构方案第 8 节第 4 步）：能编辑时正文区是整篇所见即所得编辑器，
       装载走 画布-笔记编辑.js 的 渲染前 钩子（返回 true = 它已把正文区装好——
       编辑器在位或正在装载，renderPanel 不再渲染正文；没有蓝框、没有阅读态 /
       编辑态之分）。返回 false（不能编辑 / 编辑器加载失败）→ 这里用 笔记渲染.js
       渲染只读正文（同一套排版）；空层保持占位结构 */
    const ed = window.画布笔记编辑;
    let skip = false;
    if (ed && typeof ed.渲染前 === 'function') skip = !!ed.渲染前(card, sel.key, sel);
    if (!skip) {
      let 正文 = '';
      /* 正文从 画布-笔记编辑.js 取：它的实时正文含没存成功的草稿。保存是异步的，
         只读清单里已保存的那份会有「改完没保存就切走」的旧内容。它没有这个接口
         （旧版引擎）才退回清单 */
      if (ed && typeof ed.取正文 === 'function') 正文 = String(ed.取正文() || '');
      else {
        const entry = entryFor(card, sel.key);
        正文 = entry && typeof entry.正文 === 'string' ? entry.正文 : '';
      }
      if (String(正文).trim()) {
        const render = typeof window.笔记渲染 === 'function' ? window.笔记渲染 : null;
        panelBody.innerHTML = '<div class="note-md">' + (render ? render(正文) : '<p>' + esc(正文) + '</p>') + '</div>';
      } else {
        panelBody.innerHTML = '<div class="note-panel-empty">' +
          '<p class="note-panel-empty-title">' + esc(NOTES_STRINGS.emptyTitle) + '</p>' +
          '<p class="note-panel-empty-hint">' + esc(NOTES_STRINGS.emptyHint.split('{page}').join(pageName)) + '</p>' +
        '</div>';
      }
      panelBody.scrollTop = 0;
    }
    renderFoot();
    /* 画布-笔记编辑.js 的挂接点：头部保存状态 / 清空可见性按当前状态同步 */
    if (ed && typeof ed.面板已渲染 === 'function') ed.面板已渲染();
  }

  /* 底部提示：失联笔记（这一张卡有、页面里找不到组件的）+ file:// 双击打开的只读提示 */
  function renderFoot() {
    if (!panelFoot || !sel) return;
    const card = sel.card;
    const parts = [];
    const miss = missingByCard.get(cardSrcOf(card)) || [];
    if (miss.length) {
      const names = miss.map((k) => {
        const en = entryFor(card, k);
        return en && en.名称 ? String(en.名称) : k;
      });
      const tpl = miss.length === 1 ? NOTES_STRINGS.missingOne : NOTES_STRINGS.missingMany;
      parts.push('<p class="note-panel-missing">' + esc(tpl.split('{n}').join(String(miss.length)).split('{names}').join(names.join('、'))) + '</p>');
    }
    if (location.protocol === 'file:') {
      parts.push('<p class="note-panel-file">' + esc(NOTES_STRINGS.fileHint) + '</p>');
    }
    /* 线上运行模式（本地服务注入 线上: true）：提醒线上笔记是临时的（方案 3.8） */
    const svc = window.画布本地服务;
    if (svc && svc.线上) {
      parts.push('<p class="note-panel-online">' + esc(NOTES_STRINGS.onlineHint) + '</p>');
    }
    panelFoot.innerHTML = parts.join('');
  }

  /* ===== 装饰层：蓝框 + 角标（画布渲染，可以超出原型范围；方案 10-③）===== */
  /* 页面按 rAF 节流上报 canvas-notes-geometry（rect / clip / badges / bg / fg，文档坐标），
     这里按卡片在画布里的位置换算成画布坐标，画成 #world 里的 DOM 元素：跟缩放平移，
     不带 canvas-el class（取景 / 导出 / 测试都以 .canvas-el 找卡），层级 40 高于卡片。
     蓝框 / 角标留在画布层跟缩放（面板挪出去了，屏幕层的遮挡判定在 nearestBadge
     的 UI_COVER 里）——贴着页面边缘的角标要完整露出来 */
  function buildDecor() {
    decor = document.createElement('div');
    decor.id = 'noteDecor';
    decor.className = 'note-decor';
    frameEl = document.createElement('div');
    frameEl.className = 'note-frame';
    frameEl.hidden = true;
    decor.appendChild(frameEl);
    world.appendChild(decor);
  }
  /* 取（建）一枚角标的包装：wrap 定位在锚点（圆心）上，里面是命中区（反向缩放、
     屏幕尺寸不随缩放变小，见 .note-badge-hit 的样式）和 20px 视觉圆。命中判定按
     坐标就近（见 nearestBadge），命中区只为悬停样式服务。角标不设 tabindex（div
     本身不可聚焦），不用 button。数字变了才写 textContent（几何是每帧节奏的上报） */
  function badgeWrapOf(card, key, n) {
    let m = badgeWraps.get(card);
    if (!m) { m = new Map(); badgeWraps.set(card, m); }
    let w = m.get(key);
    if (!w) {
      w = document.createElement('div');
      w.className = 'note-badge-wrap';
      w.dataset.key = key;
      w.dataset.card = card.id;
      const hit = document.createElement('div');
      hit.className = 'note-badge-hit';
      const v = document.createElement('div');
      v.className = 'note-badge';
      w.appendChild(hit);
      w.appendChild(v);
      decor.appendChild(w);
      m.set(key, w);
    }
    const v = w.querySelector('.note-badge');
    const text = String(n == null ? '' : n);
    if (v.textContent !== text) v.textContent = text;
    return w;
  }
  /* 清掉一张卡的角标（iframe 被卸载 / 卡片没了：页面没了，几何作废） */
  function removeCardDecor(card) {
    const m = badgeWraps.get(card);
    if (m) { m.forEach((w) => w.remove()); badgeWraps.delete(card); }
  }
  /* 离屏幕坐标最近的可见角标（任意卡）：命中判定用「就近 + 阈值」，不用 DOM 命中区——
     命中区反向缩放保持屏幕尺寸，缩放低于 ~25% 时它们互相重叠，按 DOM 目标取会取错
     卡。阈值 = max(14px 屏幕, 视觉半径 10×zoom + 4)：缩放小的时候命中范围不缩水
     （25% 以下角标小得看不清，也能稳定点到）；缩放大的时候跟随角标变大。
     落点被别的界面元素盖着（笔记区 / 编辑器弹层 [data-note-editor-popup] / 目录抽屉 /
     导出菜单 / 顶部提示条 / 缩放按钮 / 坐标指示）时不拾取——那里是它自己的一块，
     角标不该越界抢事件 */
  const UI_COVER = '.note-panel, [data-note-editor-popup], .dir-panel, .dir-launcher, .dir-backdrop, .export-launcher, .export-menu, .export-toast, .kbd-hint, .zoom-controls, .coord-indicator';
  function nearestBadge(x, y) {
    const top = document.elementFromPoint(x, y);
    if (top && top.closest(UI_COVER)) return null;
    const rMax = Math.max(14, 10 * E.view.zoom + 4);
    let best = null;
    badgeWraps.forEach((m, card) => m.forEach((w, key) => {
      const v = w.querySelector('.note-badge');
      if (!v) return;
      const r = v.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;
      const d = Math.hypot(r.left + r.width / 2 - x, r.top + r.height / 2 - y);
      if (d <= rMax && (!best || d < best.d)) best = { key: key, card: card, d: d };
    }));
    return best;
  }
  /* 把一张卡最近一次上报的几何画出来（角标 + 蓝框）。先读卡的尺寸再写样式（写后读
     offsetWidth / offsetHeight 会强制排版，几何上报是每帧节奏的）；角标位置 / 数字
     变了才写 DOM */
  function applyDecor(card, d) {
    if (!d) { removeCardDecor(card); hideFrame(); return; }
    const px = parseFloat(card.style.left) || 0;
    const py = parseFloat(card.style.top) || 0;
    const cardW = card.offsetWidth, cardH = card.offsetHeight;   /* 先读：写样式会强制排版 */
    /* 角标：集合变了先摘掉多余的，再逐个摆位置（变了才写）。
       这张卡的登记表必须先放进 badgeWraps 再调 badgeWrapOf：它往 badgeWraps 里这张卡的表上登记角标，
       事后再 set 一张别的表会把登记好的角标丢掉——角标画在画布上却不在表里，点不中（2.4 修） */
    let m = badgeWraps.get(card);
    if (!m) { m = new Map(); badgeWraps.set(card, m); }
    const want = new Set((d.badges || []).map((b) => b.key));
    m.forEach((w, key) => { if (!want.has(key)) { w.remove(); m.delete(key); } });
    (d.badges || []).forEach((b) => {
      const w = badgeWrapOf(card, b.key, b.n);
      const lx = (px + b.x) + 'px', ty = (py + b.y) + 'px';
      if (w.style.left !== lx) w.style.left = lx;
      if (w.style.top !== ty) w.style.top = ty;
      if (w.style.display) w.style.display = '';
    });
    refreshFrame(card, px, py, cardW, cardH - CARD_LABEL_H);
  }
  /* 蓝框：只画选中卡的。框画在选中矩形外侧 3px；看得见的部分 = 框落在裁剪范围里的那段
     ——裁剪范围 = 页面报来的 clip（裁剪选中元素的祖先滚动区的盒子交集，不含元素自己的
     矩形）各边外扩 3px（一个框宽）后再和「页面矩形外扩 4px」求交。外扩这一个框宽的
     意思是：只有元素自己被滚动区裁掉的那一侧才裁框。不外扩的话，正好摆满一个
     overflow:hidden 祖先的组件（卡片里的图、圆角容器里的内容）四边的框会被整圈裁没，
     看起来就像没有蓝框。框可以出原型范围，但不许飘到离页面很远的地方；交集为空不画。
     clip-path 的 inset 相对框自己的边框盒，四个分量都 ≥0：滚动区里选中的元素滚出一半
     时，框只剩看得见的那段。卡片的位置 / 尺寸由调用方读好传入（避免写后读的强制
     排版） */
  function refreshFrame(card, px, py, pageW, pageH) {
    if (!sel) { hideFrame(); return; }
    const d = geoByCard.get(sel.card);
    if (!d || !d.rect || sel.card !== card) { hideFrame(); return; }
    const fx = px + d.rect.x - FRAME_OUT;
    const fy = py + d.rect.y - FRAME_OUT;
    const fw = d.rect.w + FRAME_OUT * 2;
    const fh = d.rect.h + FRAME_OUT * 2;
    let ix0 = px - PAGE_EXTEND, iy0 = py - PAGE_EXTEND;
    let ix1 = px + pageW + PAGE_EXTEND, iy1 = py + pageH + PAGE_EXTEND;
    if (d.clip) {
      ix0 = Math.max(ix0, px + d.clip.x - FRAME_OUT);
      iy0 = Math.max(iy0, py + d.clip.y - FRAME_OUT);
      ix1 = Math.min(ix1, px + d.clip.x + d.clip.w + FRAME_OUT);
      iy1 = Math.min(iy1, py + d.clip.y + d.clip.h + FRAME_OUT);
    }
    if (ix1 <= ix0 + 0.5 || iy1 <= iy0 + 0.5) { hideFrame(); return; }
    frameEl.hidden = false;
    frameEl.style.left = fx + 'px';
    frameEl.style.top = fy + 'px';
    frameEl.style.width = fw + 'px';
    frameEl.style.height = fh + 'px';
    const insT = Math.max(0, iy0 - fy), insL = Math.max(0, ix0 - fx);
    const insR = Math.max(0, fx + fw - ix1), insB = Math.max(0, fy + fh - iy1);
    frameEl.style.clipPath = (insT > 0.01 || insR > 0.01 || insB > 0.01 || insL > 0.01)
      ? 'inset(' + insT.toFixed(2) + 'px ' + insR.toFixed(2) + 'px ' + insB.toFixed(2) + 'px ' + insL.toFixed(2) + 'px)'
      : 'none';
  }
  function hideFrame() {
    if (frameEl) { frameEl.hidden = true; frameEl.style.clipPath = ''; }
  }

  /* ===== 配色（方案 10-①）：面板底色 = 页面右缘底色，正文字色保证对比度 =====
     页面把右缘取到的底色 bg 和正文字色 fg 随几何一起上报。正文字色的挑选：候选是
     「页面上报的字色（带 alpha 先和底色合成）」和深 / 测两个兜底色，逐个算 WCAG
     对比度取最大——中间调底色（#808080、#999999、中绿这类）靠亮度阈值选会选错，
     必须两个都算。解析不了的字色（oklch()、color() 这类）跳过该候选。最终颜色用
     解析出来的数字重建 rgb(r, g, b)，不把页面传来的原始字符串回传。取不到 bg 默认
     白底。头部、正文、表格线、引用条、代码块底、分隔线、链接色都从这对颜色派生
     （见 画布.css 里 --np-bg / --np-fg 的 color-mix 用法），深浅底上都可读 */
  function relLum(rgb) {   /* WCAG 相对亮度；rgb = { r, g, b }（0–255） */
    const ch = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * ch(rgb.r) + 0.7152 * ch(rgb.g) + 0.0722 * ch(rgb.b);
  }
  function parseRgb(s) {
    const str = String(s || '').trim();
    const hex = /^#([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(str);
    if (hex) {
      const h = hex[1].length === 3 ? hex[1].split('').map((c) => c + c).join('') : hex[1];
      return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
    }
    const m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/.exec(str);
    return m ? { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : parseFloat(m[4]) } : null;
  }
  function contrastRatio(a, b) {
    const la = relLum(a), lb = relLum(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }
  function rgbStr(c) { return 'rgb(' + Math.round(c.r) + ', ' + Math.round(c.g) + ', ' + Math.round(c.b) + ')'; }
  function pickFg(pageFg, bg) {
    const bgRgb = parseRgb(bg) || { r: 255, g: 255, b: 255 };
    /* 兜底链：先深 / 浅两个软兜底（常用底色上观感更好），再加纯黑 / 纯白压底——
       两者取大的对比度在任何底色上都 ≥ 4.5（最差在中灰 L≈0.21 处 ≈ 4.58），
       「对比度 ≥ 4.5」因此永远成立 */
    const cands = [{ r: 31, g: 31, b: 31 }, { r: 236, g: 233, b: 228 },
      { r: 0, g: 0, b: 0 }, { r: 255, g: 255, b: 255 }];
    if (pageFg) {
      const f = parseRgb(pageFg);
      if (f) {
        const a = f.a === undefined ? 1 : f.a;
        if (a >= 1) cands.unshift(f);                                       /* 不透明：直接当候选 */
        else cands.unshift({                                                /* 带 alpha：先和底色合成再算 */
          r: f.r * a + bgRgb.r * (1 - a),
          g: f.g * a + bgRgb.g * (1 - a),
          b: f.b * a + bgRgb.b * (1 - a),
        });
      }
    }
    let best = cands[0], bestScore = -1;
    for (const c of cands) {
      const score = contrastRatio(c, bgRgb);
      if (score > bestScore) { bestScore = score; best = c; }
    }
    return rgbStr(best);
  }
  function applyPanelColors(card) {
    const geo = geoByCard.get(card);
    const bg = geo && geo.bg ? geo.bg : 'rgb(255, 255, 255)';   /* 取不到：默认白底 */
    const bgRgb = parseRgb(bg) || { r: 255, g: 255, b: 255 };
    panel.style.background = rgbStr(bgRgb);
    panel.style.setProperty('--np-bg', rgbStr(bgRgb));
    panel.style.setProperty('--np-fg', pickFg(geo && geo.fg ? geo.fg : null, rgbStr(bgRgb)));
    /* 分隔线：深灰 #4b4b4b / 浅灰 #8c8c8c 两个候选都和底色算对比度、取大的——
       按亮度阈值选会在 #808080～#a8a8a8 一段选错（分隔线和底色几乎同色） */
    const divCands = [{ r: 0x4b, g: 0x4b, b: 0x4b }, { r: 0x8c, g: 0x8c, b: 0x8c }];
    let divBest = divCands[0], divScore = -1;
    for (const dc of divCands) {
      const sc = contrastRatio(dc, bgRgb);
      if (sc > divScore) { divScore = sc; divBest = dc; }
    }
    panel.style.setProperty('--np-divider', rgbStr(divBest));
  }

  /* 命中区直径（画布坐标）＝ max(28, 20×zoom + 8) / zoom：屏幕上始终是
     max(28, 20×zoom + 8)px——缩放很小时保底 28px（小圆也点得到），放大时跟着视觉圆
     变大（200% 时视觉圆半径 20px、外圈也在命中区里），并且和 nearestBadge 的命中
     阈值 max(14, 10×zoom + 4)（屏幕半径）一致。zoom 只在画布 updateTransform 里变
     （写 #world 的 style），这里监听它的变化把 --hz 写到装饰层，CSS 按它算命中区 */
  let lastHz = '';
  function syncHitSize() {
    const z = E.view.zoom > 0 ? E.view.zoom : 1;
    const hz = Math.max(28, 20 * z + 8) / z;
    const s = hz.toFixed(4);
    if (s !== lastHz) { lastHz = s; decor.style.setProperty('--hz', s); }
    /* 面板跟随（重构方案 5.8）：面板是屏幕尺寸、不随缩放，但页卡的屏幕位置跟着
       缩放平移变了——updateTransform 每次都写 #world 的 style，同一个观察器顺带
       把开着的面板挪到页卡右缘的新屏幕位置（宽高不变） */
    if (sel && panel && !panel.hidden) layoutPanel();
  }
  buildPanel();
  buildDecor();   /* 面板骨架和装饰层先建好：下面的模块级监听（角标拾取等）要用到 decor */
  syncHitSize();
  new MutationObserver(syncHitSize).observe(world, { attributes: true, attributeFilter: ['style'] });
  /* 视口大小变了：面板是屏幕尺寸（高度占满视口、窄视口按比例收宽），跟着重摆。
     画布自己的缩放平移不派发 resize——那条路走上面的观察器 */
  window.addEventListener('resize', () => { if (sel && panel && !panel.hidden) layoutPanel(); });

  /* ===== 取消选中并隐藏（toPage 为假时不回发消息：页面自己清的、页面已经没了）===== */
  function cancel(toPage) {
    if (!sel) return;
    const card = sel.card;
    sel = null;
    if (ensureTimer) { clearTimeout(ensureTimer); ensureTimer = 0; }
    if (panAnim) { cancelAnimationFrame(panAnim); panAnim = 0; }
    /* 编辑态开着：一起结束（画布-笔记编辑.js 先立刻存一次，再销毁编辑器、回阅读
       态）。放在 sel 置空之后：那边按快照收尾，不看当前选中。输入法组词中会先
       挂起（编辑器和正文 DOM 都留着，compositionend 再收尾）——所以这里不清
       panelBody / panelFoot：每次打开 renderPanel / renderFooter 都会整块重建，
       清了反而会弄坏挂起中的编辑器 */
    const ed = window.画布笔记编辑;
    if (ed && typeof ed.选中失效 === 'function') ed.选中失效();
    panel.hidden = true;
    /* 固定界面回原位：清掉避让变量和「面板开着」标记（见 layoutPanel） */
    document.body.classList.remove('notes-open');
    document.documentElement.style.removeProperty('--notes-left');
    hideFrame();                      /* 取消选中：蓝框清掉（角标保留，还能点选） */
    if (toPage !== false) sendToCard(card, { type: 'canvas-notes-clear' });
  }

  /* ===== 带进视野：放得下只平移（留 24px 边距、尽量少动），放不下按「卡 + 面板」取景 =====
     全按屏幕像素算（重构方案 5.8：面板是屏幕尺寸，「放不放得下」看卡的屏幕矩形 +
     面板宽 + 间距；面板自己不再随缩放变大变小）。这段平移 / 取景不派发
     canvas:gesturestart——单击角标打开面板不能把自己取消掉 */
  function scheduleEnsure() {
    if (ensureTimer) clearTimeout(ensureTimer);
    ensureTimer = setTimeout(() => { ensureTimer = 0; ensurePanelVisible(); }, ENSURE_DELAY_MS);
  }
  function ensurePanelVisible() {
    if (!sel || panel.hidden) return;
    const card = sel.card;
    const r = viewport.getBoundingClientRect();
    const z = E.view.zoom;
    const px = parseFloat(card.style.left) || 0;
    const py = parseFloat(card.style.top) || 0;
    const pw = panelWidthFor(r.width);
    const cardW = card.offsetWidth * z;
    const ph = Math.max(80, (card.offsetHeight - CARD_LABEL_H)) * z;
    if (cardW + PANEL_GAP + pw > r.width - ENSURE_MARGIN * 2 || ph > r.height - ENSURE_MARGIN * 2) {
      E.focusPage(card, { aside: asideWidthFor(r.width) });
      return;
    }
    /* 屏幕位置 = 视口原点 + 画布坐标 × zoom + pan；由「卡和面板（卡右缘 + 8 + 面板宽）
       各边要留出边距」解出 pan 的可行区间，现值夹进去就是最小平移 */
    const loX = ENSURE_MARGIN - px * z;
    const hiX = (r.right - r.left - ENSURE_MARGIN) - (px + card.offsetWidth) * z - PANEL_GAP - pw;
    const loY = ENSURE_MARGIN - py * z;
    const hiY = (r.bottom - r.top - ENSURE_MARGIN) - (py + card.offsetHeight - CARD_LABEL_H) * z;
    const nx = Math.min(Math.max(E.view.panX, Math.min(loX, hiX)), Math.max(loX, hiX));
    const ny = Math.min(Math.max(E.view.panY, Math.min(loY, hiY)), Math.max(loY, hiY));
    if (nx === E.view.panX && ny === E.view.panY) return;
    const sx = E.view.panX, sy = E.view.panY;
    const t0 = performance.now(), D = 240;
    const step = (t) => {
      const k = Math.min(1, (t - t0) / D);
      const e = 1 - Math.pow(1 - k, 3);
      E.view.panX = sx + (nx - sx) * e;
      E.view.panY = sy + (ny - sy) * e;
      E.updateTransform();                        /* 与 focusPage 同一条写变换的路 */
      if (k < 1) panAnim = requestAnimationFrame(step);
      else { panAnim = 0; E.updateTransform(); }
    };
    if (panAnim) cancelAnimationFrame(panAnim);
    panAnim = requestAnimationFrame(step);
  }

  /* ===== 消息：页面 → 画布（只处理来源是某张原型卡 iframe 的 canvas-* 消息）===== */
  window.addEventListener('message', (e) => {
    const d = e.data;
    if (!d || typeof d.type !== 'string' || d.type.indexOf('canvas-') !== 0) return;
    const card = E.cardByContentWindow(e.source);
    if (!card || card.dataset.annot) return;          /* 标注卡没有笔记功能 */

    if (d.type === 'canvas-bridge') {
      /* 页面就绪：把清单里这一页的条目发给它（老项目没有清单 → 空列表）；
         这张卡「刚被原生双击过」（双击时还没加载）的话补发 canvas-notes-root，
         页面会选中整页、上报 canvas-notes-select，面板随之打开 */
      sendCardData(card);
      if (card._notesRootPending && performance.now() - card._notesRootPending < ROOT_PENDING_MS) {
        sendToCard(card, { type: 'canvas-notes-root' });
        /* 原生双击当时走的是不带留位的放大（面板还没开，asideFor 返回 0）；这里按
           「原型页 + 笔记区」重新取一次景，最终画面和双击已加载的卡一致。
           页面没带画布桥时收不到 canvas-bridge、走不到这里，还是原来的放大 */
        E.focusPage(card, { aside: asideWidthFor(viewport.getBoundingClientRect().width) });
      }
      delete card._notesRootPending;
      return;
    }

    if (d.type === 'canvas-press') {
      /* 别的卡被按下：取消（规则 2）；同一张卡自己按下不取消 */
      if (sel && sel.card !== card) cancel(true);
      return;
    }

    if (d.type === 'canvas-notes-select') {
      select(card, d);
      return;
    }

    if (d.type === 'canvas-notes-cleared') {
      /* 页面自己清掉了选中（Esc 退到整页再退一次）：只隐藏，不用回发 clear（规则 4） */
      if (sel && sel.card === card) cancel(false);
      return;
    }

    if (d.type === 'canvas-notes-anchors') {
      /* 页面按笔记数据解析锚点的结果（结果变了才发来）：解析不到的 key 记下来，面板底部
         要列出「这一页有、页面里找不到组件」的笔记（失联笔记）。清单和角标一样设硬上限，
         异常数据不进面板；正看着这一页时，底部提示马上跟着刷新 */
      const miss = Array.isArray(d.missing)
        ? d.missing.filter((k) => typeof k === 'string' && k).slice(0, 500) : [];
      missingByCard.set(cardSrcOf(card), miss);
      if (sel && sel.card === card) renderFoot();
      return;
    }

    if (d.type === 'canvas-notes-geometry') {
      /* 蓝框 / 角标的几何 + 这一页的右缘配色（页面 rAF 节流、变化才发）。硬上限：
         角标最多收 500 个（超出的忽略）、坐标必须是有限数且 |v| ≤ 1e5、矩形的 x / y
         是有限数、w / h 是有限数且 ≥ 0、bg / fg 必须严格是 rgb() / rgba()（alpha
         0–1，不匹配用默认色）——页面端任何异常数据都不能变成画布上的乱框或坏配色 */
      const okNum = (v) => typeof v === 'number' && isFinite(v) && Math.abs(v) <= 1e5;
      /* x、y 只要求有限数（元素可以是负坐标：负 margin、贴顶的小红点、负偏移弹层）；
         w、h 才要求 ≥ 0。clip 拒掉时只丢裁剪，rect 照常用 */
      const okRect = (r) => !!r && [r.x, r.y].every((v) => okNum(v)) &&
        [r.w, r.h].every((v) => okNum(v) && v >= 0);
      const RGB_STRICT = /^rgba?\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*(?:,\s*(?:0(?:\.\d+)?|1(?:\.0+)?)\s*)?\)$/;
      /* rgb() 和 rgba()（alpha 0–1）都收：带 alpha 的字色（rgba(0,0,0,.65) 这类很常见）
         由画布侧和底色合成后再重建 rgb()，不再直接丢成默认色 */
      const okColor = (s) => typeof s === 'string' && RGB_STRICT.test(s)
        ? s.replace(/\s+/g, ' ').trim() : null;
      const geo = {
        rect: okRect(d.rect) ? { x: d.rect.x, y: d.rect.y, w: d.rect.w, h: d.rect.h } : null,
        clip: okRect(d.clip) ? { x: d.clip.x, y: d.clip.y, w: d.clip.w, h: d.clip.h } : null,
        badges: Array.isArray(d.badges) ? d.badges
          .filter((b) => b && typeof b.key === 'string' && b.key && okNum(b.x) && okNum(b.y))
          .slice(0, 500)
          .map((b) => ({ key: b.key, n: b.n, x: b.x, y: b.y })) : [],
        bg: okColor(d.bg),
        fg: okColor(d.fg),
      };
      geoByCard.set(card, geo);
      applyDecor(card, geo);
      if (sel && sel.card === card) applyPanelColors(card);
      return;
    }
  });

  /* ===== 规则 3：开始拖动 / 缩放 / 捏合（画布.js 派发的手势事件）→ 取消；
     手势一开始就作废角标拾取（捏合 / 平移时按在角标上的手指抬起不能变成选中）===== */
  window.addEventListener('canvas:gesturestart', () => {
    pickTrack = null;
    cancel(true);
  });

  /* ===== 规则 1 + 角标拾取（一次捕获全处理，方案 10-③）=====
     角标命中是「坐标就近」判定的（见 nearestBadge），不依赖 DOM 目标——所以监听要挂
     window 捕获：按在角标命中范围内（哪怕 DOM 目标是它底下的 iframe / 面板）都算按了
     角标。分三种：
     · 按在角标命中范围内 → 记下 pickTrack：干净抬起（位移 ≤ PICK_SLOP）= canvas-notes-pick；
       拖动超过阈值不算，起手拖动照常进画布的平移手势（手指 / 鼠标同理，捏合不受影响）；
     · 按在选中卡的角标上 → 规则 1 豁免（不算点到外面）；
     · 按在别的卡的角标上 → 等同按了别的卡：取消旧的（干净抬起后 pick 选新的）。
     其余按落点走原规则：面板自己不算、选中卡元素上不算、缩放按钮不算，否则取消。
     卡片 iframe 里转发上来的合成按下 isTrusted 为假，不算（页面按下走 canvas-press） */
  window.addEventListener('pointerdown', (e) => {
    if (!e.isTrusted) return;
    const t = e.target;
    if (!(t instanceof Element)) return;
    /* 编辑器弹出的小面板（颜色下拉这类，可能挂在 body 下，用
       data-note-editor-popup 标记）：按在里面不算点空白取消选中，也不参与角标
       拾取。编辑器本体在面板里，走下面「面板自己不算点到外面」那条 */
    if (t.closest('[data-note-editor-popup]')) return;
    /* 第二根指针落下：清掉已按着的角标拾取（捏合不能变成选中），也不为它新开拾取 */
    if (pickTrack && e.pointerId !== pickTrack.pointerId) { pickTrack = null; return; }
    const nb = nearestBadge(e.clientX, e.clientY);
    if (nb && (e.pointerType !== 'mouse' || e.button === 0)) {
      pickTrack = { key: nb.key, card: nb.card, pointerId: e.pointerId, sx: e.clientX, sy: e.clientY, moved: false };
    } else if (pickTrack && pickTrack.pointerId === e.pointerId && !nb) {
      pickTrack = null;   /* 同一根指针：按在角标命中范围外，作废拾取 */
    }
    if (!sel) return;
    if (panel.contains(t)) return;                    /* 规则 6：面板自己不算点到外面 */
    if (nb) {
      if (nb.card === sel.card) return;
      cancel(true);
      return;
    }
    if (sel.card.contains(t)) return;                 /* 选中卡的卡元素上不取消 */
    if (t.closest('.zoom-controls')) return;          /* 缩放按钮不算（任务规则 3 的豁免） */
    cancel(true);
  }, true);

  /* ===== Esc：给选中卡的页面发 canvas-notes-up（目录抽屉 / 导出菜单开着时不抢）。
     就地编辑时按 Esc 由 画布-笔记编辑.js 在捕获阶段接管（离开编辑态并停传播，
     到不了这里；编辑器弹层开着时 Esc 让给编辑器，body 拦截器挡住这里） */
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !sel) return;
    const dirPanel = document.getElementById('dirPanel');
    const exportMenu = document.getElementById('exportMenu');
    if (dirPanel && dirPanel.classList.contains('is-open')) return;
    if (exportMenu && exportMenu.classList.contains('is-open')) return;
    sendToCard(sel.card, { type: 'canvas-notes-up' });
  });

  /* ===== 规则 5：选中卡的 iframe 被卸载（懒加载回收 / 卡片整个没了）→ 隐藏 =====
     不看 sel.card._frame：卸载方（画布-页面.js 的 removeFrame）在观察器回调跑之前就把
     它清成 null 了，靠变更记录的 target（被摘节点的父级）判断位置。任何一张卡的
     iframe 被卸载都同时清掉它的几何和画布侧角标（页面没了，上报作废；卡片重新加载
     后 bridge / 数据 / 几何会重新到来，角标跟着回来） */
  const noteFrameObserver = new MutationObserver((muts) => {
    for (const m of muts) {
      const host = m.target;
      if (!(host instanceof Element)) continue;
      for (const n of m.removedNodes) {
        if (n.nodeType !== 1) continue;
        const hadFrame = n.tagName === 'IFRAME' || (n.querySelector && n.querySelector('iframe'));
        if (!hadFrame) continue;
        const owner = host.closest('.canvas-el[id^="page-"]');
        if (owner && geoByCard.has(owner)) { geoByCard.delete(owner); removeCardDecor(owner); }
        if (!sel) continue;
        if (n === sel.card || n.contains(sel.card) || host === sel.card || sel.card.contains(host) || host.contains(sel.card)) {
          cancel(false);                            /* 页面已经没了：不回发 clear */
          return;
        }
      }
    }
  });
  noteFrameObserver.observe(world, { childList: true, subtree: true });

  /* ===== 原生双击还没加载的卡：记下「刚被原生双击过」，等页面就绪后补发 canvas-notes-root =====
     卡元素上的原生 dblclick（画布-页面.js）在 iframe 不存在 / 不接收鼠标时才会发生：
     ensureFrame + focusPage 已经把卡加载并放大，这里只补「选整页」那一步。
     屏蔽窗口（刚平移 / 刚捏合过）里的双击和原生放大一样不响应 */
  world.addEventListener('dblclick', (e) => {
    let card = null;
    if (e.target instanceof Element) card = e.target.closest('.canvas-el[id^="page-"]');
    if (!card) {
      /* 双击占位卡时，卡自己的双击处理器（画布-页面.js）先跑：ensureFrame 把占位
         .page-ph 从 DOM 里摘掉，冒泡到这里 e.target 已经是游离节点，closest 找不到
         卡（parentElement 被摘断）。派发路径是事件发出时定好的，从 composedPath
         里把卡找回来——缺了这一步，原生双击后的 canvas-notes-root 永远不会补发 */
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
      for (let i = 0; i < path.length; i += 1) {
        const n = path[i];
        if (n instanceof Element && n.matches('.canvas-el[id^="page-"]')) { card = n; break; }
      }
    }
    if (!card || card.dataset.annot) return;
    if (performance.now() < E.view.suppressPageDblClickUntil) return;
    card._notesRootPending = performance.now();
  });

  /* ===== 角标拾取的收尾：干净抬起 = canvas-notes-pick（方案 10-③）===== */
  window.addEventListener('pointermove', (e) => {
    if (pickTrack && e.pointerId === pickTrack.pointerId &&
        Math.hypot(e.clientX - pickTrack.sx, e.clientY - pickTrack.sy) > PICK_SLOP) pickTrack.moved = true;
  }, true);
  window.addEventListener('pointerup', (e) => {
    if (!pickTrack || e.pointerId !== pickTrack.pointerId) return;
    const t = pickTrack;
    pickTrack = null;
    if (!t.moved) sendToCard(t.card, { type: 'canvas-notes-pick', key: t.key });
  }, true);
  window.addEventListener('pointercancel', (e) => {
    if (pickTrack && e.pointerId === pickTrack.pointerId) pickTrack = null;
  }, true);

  /* ===== 滚轮落在角标上：转发给页面（方案 10-③）=====
     画布.js 的 viewport 滚轮监听在「不带 Ctrl/⌘」时调这里；把这次滚轮转成
     canvas-scroll { x, y, dx, dy } 发给那张卡的页面（x / y 是页面内坐标），页面用
     scrollAt 替落点下的滚动区滚，滚到头或不在滚动区上就什么都不做。返回真表示这轮
     滚轮归笔记区（画布那边 preventDefault、不再缩放）；Ctrl/⌘ + 滚轮不进这里，照旧缩放画布 */
  function forwardBadgeWheel(e) {
    const nb = nearestBadge(e.clientX, e.clientY);
    if (!nb) return false;
    const f = nb.card.querySelector('iframe');
    if (!f) return false;
    const fr = f.getBoundingClientRect();
    const z = E.view.zoom;
    sendToCard(nb.card, {
      type: 'canvas-scroll',
      x: Math.round((e.clientX - fr.left) / z),
      y: Math.round((e.clientY - fr.top) / z),
      dx: e.deltaMode === 1 ? e.deltaX * 16 : e.deltaX,
      dy: e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY,
    });
    return true;
  }

  /* ===== 对外（给 画布-交互.js / 画布.js 和测试用）===== */
  window.画布笔记 = {
    /* 当前选中：{ card, key, name, path } 或 null */
    state() { return sel ? { card: sel.card, key: sel.key, name: sel.name, path: sel.path } : null; },
    /* 面板的屏幕矩形（getBoundingClientRect），没开着时 null */
    panel() { return (panel && !panel.hidden) ? panel.getBoundingClientRect() : null; },
    /* 画布-交互.js 用：canvas-dblclick 聚焦时给右侧面板留位（笔记区开着且是这张卡时
       返回面板占位宽，屏幕 px = 面板宽 + 间距 8 + 右缘边距 24；满宽面板 = NOTES_ASIDE，
       窄视口面板收窄时跟着变小，见 asideWidthFor） */
    asideFor(card) {
      if (!sel || sel.card !== card) return 0;
      return asideWidthFor(viewport.getBoundingClientRect().width);
    },
    /* 画布.js 用：落点在笔记区面板里时滚轮 / 触摸留给面板自己（面板内部滚动；
       编辑器就在面板里，编辑态的滚轮同样走这条——普通滚轮滚编辑器内容，
       Ctrl/⌘+滚轮不进这条、照旧缩放画布，约定 11.3）。编辑器弹出的小面板
       （data-note-editor-popup，可能挂在 body 下）也算「面板自己的一块」 */
    isPanelTarget(t) {
      if (!(t instanceof Element)) return false;
      if (panel && !panel.hidden && panel.contains(t)) return true;
      return !!t.closest('[data-note-editor-popup]');
    },
    /* 画布.js 的滚轮监听用：普通滚轮落在角标上 → 转发 canvas-scroll 给页面（返回真 = 转发成功） */
    forwardBadgeWheel: forwardBadgeWheel,
    /* 测试用：某屏幕坐标的角标就近命中（含界面遮挡判定），没有返回 null */
    /* 测试钩子：手动触发一次「面板带进视野」 */
    ensureVisible: ensurePanelVisible,
    /* —— 画布-笔记编辑.js 消费的接口 —— */
    /* 文案（就地编辑的状态提示 / 占位也在这张表里，LOCALIZE 同一份） */
    NOTES_STRINGS: NOTES_STRINGS,
    /* 保存要用的「位置」：画布为这张卡记下的最近一次 canvas-notes-geometry
       （rect 是选中层的页面文档坐标矩形，整页 = 页面矩形；没有上报过 → null） */
    geometryOf(card) {
      const g = geoByCard.get(card);
      return g ? { rect: g.rect, clip: g.clip, bg: g.bg, fg: g.fg } : null;
    },
    /* 保存成功后重画面板（清单已整个替换，正文 / 失联提示按新清单来） */
    refreshPanel() { if (sel) renderPanel(); },
    /* 保存成功后把这一页的笔记数据重发给页面：角标数字按新清单重排、失联重解析 */
    刷新卡片数据(card) { if (card && card.isConnected) sendCardData(card); },
    /* 装饰层（测试用）：frame = 蓝框屏幕矩形或 null；badges = 画布侧角标列表 */
    frameRect() { return (frameEl && !frameEl.hidden) ? frameEl.getBoundingClientRect() : null; },
    badges() {
      const out = [];
      badgeWraps.forEach((m, card) => m.forEach((w, key) => {
        const v = w.querySelector('.note-badge');
        const r = v.getBoundingClientRect();
        out.push({ key: key, card: card.id, n: v.textContent, visible: r.width > 0 && r.height > 0,
          cx: r.left + r.width / 2, cy: r.top + r.height / 2,
          l: r.left, t: r.top, r: r.right, b: r.bottom });
      }));
      return out;
    },
    /* focusPage 的满宽 aside（屏幕 px）：面板宽 380 + 间距 8 + 右缘边距 24 = 412。
       窄视口面板收窄后实际占位用 asideFor(card) 拿 */
    NOTES_ASIDE: NOTES_ASIDE,
  };

  /* ===== 重排跟着挪：页面报来尺寸触发整体重排时，卡挪了面板和装饰（蓝框 / 角标）
     都要跟着挪回卡边上 ===== 本文件加载时 排版模块已就绪，包一层即可；标注卡高度
     等事后重排都走 E.relayout */
  if (typeof E.relayout === "function") {
    const origRelayout = E.relayout;
    E.relayout = function () {
      const r = origRelayout.apply(this, arguments);
      if (sel && !panel.hidden) renderPanel();
      geoByCard.forEach((d, c) => {
        if (c.isConnected) applyDecor(c, d);
        else { geoByCard.delete(c); removeCardDecor(c); }
      });
      return r;
    };
  }
})();
