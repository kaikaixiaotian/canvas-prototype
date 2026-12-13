/* ═══════════════════════════════════════════════════════════
   笔记编辑器：笔记区富编辑的第三方编辑器封装（约定第 4、11、12 节）。
   选 cherry-markdown 0.11.14（Apache-2.0，源文件和许可证在 资源\编辑器\cherry\，
   版本来源见那里的 版本与来源.txt）。画布侧（画布-笔记.js）只认本文件的
   接口，不知道底下是哪个编辑器：

   window.笔记编辑器 = {
     名称: 'cherry-markdown',
     加载(): Promise<void>                  —— 按需注入 <link>/<script>，幂等；失败 reject（可重试）
     创建(容器, 选项): Promise<编辑器实例>
   }
   选项 = {
     初始值, 变更(源码), 解析地址(相对地址), 粘贴(载荷, 实例),
     自适应高度: true                       —— 默认 true：编辑器高度随内容（至少一行），
                                              不在内部滚动；false = 填满容器、内部滚动
     回车(实例, 信息): 信息 = { 前, 后, 行 }  —— 光标前/后的源码和所在行文字；
                                              返回 true = 封装不再插换行（调用方拆段/新开项）；
                                              false / 没传 = 照常。Shift+回车与组词中的回车不调用
   }
   载荷 = { 片段: "<HTML 或 null>", 图片: [File, …] }
   编辑器实例 = { 取值, 设值, 设色, 插入文本, 聚焦, 失焦, 光标落在, 光标置于, 只读, 销毁 }
   （约定 12.3：挂载点元素可以被画布侧在 DOM 里挪到别的占位；挪动后 聚焦/
   光标落在/气泡/空行菜单照常可用——粘贴和按键监听挂在传入的容器上，跟着走）

   ▍形态（约定 11.4）：编辑器直接放在笔记区面板的正文盒子里（面板在 #world
   里、跟着画布缩放），只有源码编辑区——defaultModel: 'editOnly'，不带预览栏，
   **没有顶部工具栏**（用户明确不要；toolbars.toolbar = [] + showToolbar:false，
   皮肤里再把 .cherry-toolbar 隐藏掉，编辑区占满整个盒子）。格式化入口有两个：
   —— 选中文字的气泡（toolbars.bubble）：加粗、斜体、删除线、字体颜色、清除
   颜色、链接。字体颜色 / 清除颜色是 createMenuHook 的自定义菜单，存约定里的
   <span style="color: …">；库自带的颜色按钮（存 !!#色 文字!! 记号）不进气泡。
   —— 光标在空行时的快捷插入菜单（toolbars.float）：h1/h2/h3、分隔线（hr，
   插入 `---`）、清单、引用、表格、代码（存法都在约定第 5 节里）+ 自定义
   「附件图片」：点它弹文件选择框，选中的文件用 选项.粘贴({ 片段: null,
   图片: [文件] }, 实例) 交出去，和粘贴图片同一条路（由调用方上传并以
   ![](_附件/…) 插回）。
   ▍高度（约定 12.4）：选项.自适应高度 默认 true——编辑器高度随内容（至少
   一行），不在内部滚动，跟着外面的面板滚（挂载点可以是被挪进任意占位——
   比如 <li> 里的块级盒子，高度不固定，按内容撑开）；传 false = 填满容器、
   内部滚动（旧用法，皮肤按两种形态分别写了规则）。
   ▍跟容器的字号走（约定 11.3）：画布侧在编辑态给面板设根字号
   clamp(14px, calc(14px / --np-zoom), 24px)。本封装注入一份作用域在
   .note-md-editor 下的样式，把库写死的像素尺寸（字号、图标、工具栏高度、
   内边距）全部改挂在 em 上（覆盖库在 .cherry 上的 CSS 变量），容器根字号一变
   整体跟着缩放；气泡和空行菜单也在这套变量里。
   ▍气泡 / 空行菜单在被缩放祖先里的定位：库用 getBoundingClientRect 的客户端
   坐标给它们设 left/top，而它们是面板（被缩放）里的绝对定位元素——不补偿就会
   飞（0.8 倍时往左上收、1.5 倍时往右下溢出面板）。补偿方式：盖章观察器在它们
   出现时按「挂载点实测缩放比例」设 style.zoom = 1/比例（zoom 会连偏移一起缩放），
   定位回到点位、屏显尺寸与缩放无关。
   ▍和 cherry 打交道的几个要点（实测 0.11.14 得出，升级版本时要复核）：
   —— 存下来的语法：源码面板就是 CodeMirror 的文档，取值设值原样进出；
   约定第 5 节的行内 HTML 在预览里原样放行（editOnly 下没有预览栏，此机制
   留给恢复预览时用）。
   —— 设值：cherry.setValue(v)（不带第二个参数）内部是「整篇替换」的干净分支，
   就用它。0.11.14 的缺陷在另一处：cherry 有个内部更新监听器，会对某些文档
   差异形状用 computeMinimalChanges 算出非法区间、同步抛 RangeError（它自家
   的菜单、粘贴也偶发）。CM 的事务在该监听器运行之前就已生效，所以封装里所有
   程序化改动都走 容错()：改动真的写进去了就吞掉异常，没写进去才往外抛。
   —— 空行快捷菜单显不显示，库只在事件里判：内容变更事件延迟约 30ms 才发、
   选区没变就不发。程序化改动之后到它下一次判定之前，菜单停在上一回的状态——
   刚创建时节点没有行内 display、被皮肤规则显示成 flex（空文档），或者停在
   上一回空行上的「显示」。点已有内容进入编辑时，标题 / 分隔线那一排按钮会先
   闪一下。封装在创建后和每次程序化改动后立刻按实时状态重判一次（同步空行菜单）。
   —— 设色：cherry 自带的「颜色」菜单存的是它自己的 !!#色 文字!! 记号，约定
   不认。这里用 createMenuHook 做了「字体颜色 / 清除颜色」两个自定义菜单
   （选区直接包/解约定里的 <span style="color: …">），放在气泡里给用户用，
   并通过 实例.设色() 暴露给调用方；气泡按钮清单里没有库原生的颜色按钮。
   —— 解析地址：callback.urlProcessor，正文里的相对地址转成调用方给的 URL
   （editOnly 下没有预览栏，这条留着不碍事；恢复预览时即生效）。
   ▍粘贴判定在本封装里做（约定第 4 节）：自建根元素上捕获阶段监听 paste，
   图片/HTML 文件 → 载荷，纯文本以 < 开头且含 </ → 载荷.片段；
   只有富文本味（text/html 而 text/plain 不是 HTML）的普通粘贴放行给编辑器。
   选项.粘贴 返回 Promise / 真值 = 已接管（preventDefault）；返回 false：
   纯文本片段放行给编辑器默认行为；文件/图片粘贴已经拦下了、不会放行。
   监听函数随 实例.销毁() 一起 removeEventListener，不会残留旧闭包。
   ▍富文本转 Markdown 已关（editor.convertWhenPaste: false）：库默认开着时，
   粘贴会把剪贴板 HTML 原样塞进游离 div 的 innerHTML 做转换，带 <img onerror>
   之类的内容就在画布页面执行了（页面里有本地服务令牌）。关掉的代价：从网页 /
   Word 复制来的富文本粘贴进来只剩纯文字；图片文件、HTML 文件和代码片段的
   粘贴走本封装自己的拦截，不受影响。
   ▍弹层标记：编辑器自己的弹出面板（补全提示 .cherry-suggester-panel、下拉
   .cherry-dropdown、颜色调色盘 .cherry-color-wrap、表格网格
   .cherry-insert-table-menu 这些）渲染在编辑器容器内部。保险起见装一个
   body 的 MutationObserver，凡是 cherry 弹层类名出现（尤其万一挂到 body 下），
   微任务里补上 data-note-editor-popup，画布侧拿它判断「Esc 先关编辑器的弹层」。
   ▍滚轮：不做任何拦截。面板在 #world 里，普通滚轮滚编辑器自己的内容、
   Ctrl/⌘+滚轮照旧缩放画布（约定 11.3）——原来为浮层加的 window 捕获
   wheel 监听已随浮层方案一起去掉。

   加载顺序：index.html 里在 画布-笔记.js、画布-笔记编辑.js 之后（画布侧只在
   进入编辑态时才调 加载()/创建()）。
   ═══════════════════════════════════════════════════════════ */
(() => {
  /* ===== 库地址：相对本脚本自身解析 ===== */
  const 脚本地址 = (document.currentScript && document.currentScript.src) ||
    (() => { const s = document.querySelector('script[src$="笔记编辑器.js"]'); return s ? s.src : ''; })();
  if (!脚本地址) console.warn('[笔记编辑器] 找不到自身脚本地址，第三方库可能加载不出来');
  const 库基址 = new URL('编辑器/cherry/', 脚本地址 || 'file:///');

  let 加载任务 = null;                 /* 加载() 的幂等 Promise；失败时置回 null 以便重试 */
  const 活跃视图 = new Map();          /* 根元素 → 取视图函数（空行菜单定位补偿用） */
  const 活跃容器 = new Set();          /* 在编辑的容器（挂载点缩放的兜底量法用） */

  /* ===== 已知上游缺陷的兜底（只吞这一种） =====
     cherry 内部有个缓存同步：文档某些差异形状下它会用 computeMinimalChanges
     算出非法区间（如 from=7 to=3）并抛 RangeError——异步发生在它自己的监听器里，
     本封装的 容错() 拦不到；内容本身不受影响（CM 的事务早已生效）。
     这里按「消息签名 + 来自库文件」精确识别并阻止它进控制台，其余异常照常上报 */
  window.addEventListener('error', (ev) => {
    let 来自库 = false;
    try { 来自库 = decodeURIComponent(ev.filename || '').indexOf('编辑器/cherry/') !== -1; } catch (err) { 来自库 = false; }
    if (来自库 && String(ev.message || '').indexOf('Invalid change range') !== -1) ev.preventDefault();
  });

  /* ===== 弹层标记与定位补偿 =====
   * cherry 弹层万一挂到容器外（比如 body），补上约定属性 data-note-editor-popup
   * （MutationObserver 回调是微任务，满足「同步或微任务内补上」）。
   * 气泡（.cherry-bubble）和空行菜单（.cherry-floatmenu）由库按客户端坐标设
   * inline left/top，而它们是被缩放面板里的绝对定位元素——本地坐标渲染时会差
   * 一个缩放因子（0.8 倍时弹层偏上、1.5 倍时偏下）。这里在它们出现/重新定位时，
   * 按「挂载点实测缩放比例」把 inline top/left 折算成本地坐标：
   *   本地值 = (客户端值 − 定位父级的客户端位置) / 比例
   * 每个弹层用 data-* 记上「上次折算的原始值」——库重新定位（值变了）才再折算，
   * 避免对同一个值反复除。下拉/色盘等其它弹层由库定位在编辑器本地坐标系里，
   * 不需要折算。 */
  const 弹层类名 = /cherry-(dropdown|bubble|color-wrap|color-picker|popover|floatmenu|toolbar-dropdown|suggester-panel|suggestion|insert-table-menu|hint)/;
  const 定位弹层类名 = /cherry-(bubble|floatmenu)/;
  const 挂载点缩放 = (元素) => {
    const 根元素 = 元素 && 元素.closest ? 元素.closest('.note-md-editor') : null;
    if (根元素) {
      const rect = 根元素.getBoundingClientRect();
      const 布局宽 = 根元素.offsetWidth;
      if (布局宽 > 0 && rect.width > 0) return rect.width / 布局宽;
    }
    return 1;
  };
  const 盖章 = (el) => {
    if (!el || el.nodeType !== 1 || !弹层类名.test(String(el.className))) return;
    if (!el.hasAttribute('data-note-editor-popup')) el.setAttribute('data-note-editor-popup', '');
    /* 空行快捷菜单：库不给它设 top（absolute + top:auto 时停在静态位置=内容之后，
       文档越长越往下掉），也不折行——按钮多时盒子要罩住两行。按光标所在行的
       屏显位置把盒子竖直居中压在那一行上（水平照库原样停在行首附近） */
    if (/cherry-floatmenu/.test(String(el.className))) {
      el.style.height = 'auto';
      const 根元素 = el.closest('.note-md-editor');
      const 取视图 = 根元素 && 活跃视图.get(根元素);
      const v = 取视图 && 取视图();
      const 比例 = 挂载点缩放(el);
      if (v && typeof v.coordsAtPos === 'function' && 比例 > 0) {
        try {
          const 坐标 = v.coordsAtPos(v.state.selection.main.head);
          if (坐标 && 坐标.top != null) {
            const 父 = el.offsetParent || el.parentElement;
            const 父顶 = 父 ? 父.getBoundingClientRect().top : 0;
            const 盒高 = el.getBoundingClientRect().height || 40;
            /* 库会在显示/更新时重写 inline top，行内写法会立刻被它盖回去——
               改写成一条 !important 的样式表规则，稳定压在光标行上 */
            const 期望top = Math.max(0, Math.round(((坐标.top + 坐标.bottom) / 2 - 盒高 / 2 - 父顶) / 比例));
            写浮动定位规则('top:' + 期望top + 'px !important;');
          }
        } catch (err) { /* 定位补偿失败不抛 */ }
      }
      return;
    }
    if (!定位弹层类名.test(String(el.className))) return;
    const 比例 = 挂载点缩放();
    if (!(比例 > 0) || Math.abs(比例 - 1) <= 0.01) return;
    const 父 = el.offsetParent || el.parentElement;
    if (!父) return;
    const 父盒 = 父.getBoundingClientRect();
    for (const 边 of ['top', 'left']) {
      const 现值 = el.style[边];
      if (!现值 || !/px$/.test(现值)) continue;
      if (el.dataset['补偿' + 边] === 现值) continue;      /* 上次折算的就是这个值：跳过 */
      const 数 = parseFloat(现值);
      if (!isFinite(数)) continue;
      const 基准 = 边 === 'top' ? 父盒.top : 父盒.left;
      const 折算 = Math.round(((数 - 基准) / 比例) * 10) / 10;
      el.dataset['补偿' + 边] = 现值;
      el.style[边] = 折算 + 'px';
    }
  };
  new MutationObserver((记录) => {
    for (const 条 of 记录) {
      if (条.type === 'attributes' && 条.target && /cherry-(floatmenu|bubble)/.test(String(条.target.className))) 盖章(条.target);
    }
    for (const 条 of 记录) for (const 节点 of 条.addedNodes) {
      盖章(节点);
      if (节点.nodeType === 1 && 节点.querySelectorAll) 节点.querySelectorAll('[class*="cherry-"]').forEach(盖章);
    }
  }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] });

  /* ===== 空行菜单定位：封装按光标行实时写这条 !important 规则（库会在
     显示/更新时重写 inline top，行内写法赢不了它，样式表 !important 赢） ===== */
  let 浮层定位样式表 = null;
  function 写浮动定位规则(声明) {
    if (!浮层定位样式表 || !浮层定位样式表.isConnected) {
      浮层定位样式表 = document.createElement('style');
      浮层定位样式表.dataset.noteEditorFloatpos = '';
      document.head.appendChild(浮层定位样式表);
    }
    浮层定位样式表.textContent = '.note-md-editor .cherry-floatmenu{' + 声明 + '}';
  }

  /* ===== 注样式：库的两份 css 和本封装的皮肤，都只注一次 =====
     皮肤必须在库 css 之后注入：同特异性时后来者赢（.note-md-editor .cherry-editor
     和 .cherry .cherry-editor 同为 0,2,0，皮肤要覆盖它） */
  function 注样式(文件名) {
    const href = new URL(文件名, 库基址).href;
    if (document.querySelector('link[data-note-editor-lib="' + 文件名 + '"]')) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.dataset.noteEditorLib = 文件名;
    document.head.appendChild(link);
  }

  /* ===== 皮肤：一切尺寸挂 em + 库的写死尺寸全部覆盖 =====
     根字号由画布侧在面板上设（clamp(14px, calc(14px / --np-zoom), 24px)），
     这里的 em 全部跟着它缩放。选择器一律带 .note-md-editor 前缀，不影响页面其它部分。
     两种形态（约定 12.4）：--填满（选项.自适应高度 = false，旧用法：填满容器、
     内部滚动）；--自适应（默认，高度随内容、不在内部滚动，跟着外面的面板滚） */
  const 皮肤CSS = [
    '.note-md-editor{width:100%;display:flex;flex-direction:column;box-sizing:border-box;font-size:1em;}',
    /* 填满形态：容器多高编辑器就多高，内容多了在编辑器内部滚 */
    '.note-md-editor--填满{height:100%;overflow:hidden;}',
    '.note-md-editor--填满 .cherry{height:100%;}',
    '.note-md-editor--填满 .cherry-editor{flex:1 1 auto;min-height:0;height:auto;max-height:100%;min-height:100%;overflow:auto;}',
    '.note-md-editor--填满 .cherry-editor .cm-editor{height:100%;}',
    '.note-md-editor--填满 .cherry-editor .cm-scroller{overflow:auto;height:100%;}',
    /* 自适应形态（默认）：高度随内容（至少一行），不在内部滚动 */
    '.note-md-editor--自适应{height:auto;min-height:1.9em;}',
    '.note-md-editor--自适应 .cherry{height:auto;min-height:1.9em;}',
    '.note-md-editor--自适应 .cherry-editor{height:auto;max-height:none;min-height:0;overflow:visible;}',
    '.note-md-editor--自适应 .cherry-editor .cm-editor{height:auto;}',
    '.note-md-editor--自适应 .cherry-editor .cm-scroller{overflow:visible;height:auto;max-height:none;}',
    /* 公共：cherry 根定位（气泡/菜单的定位父级）+ 一切尺寸挂 em */
    '.note-md-editor .cherry{position:relative;display:flex;flex-direction:column;overflow:visible;font-size:1em;line-height:1.6;',
    /* 库写死的像素尺寸全部改挂 em（覆盖库定义在 .cherry 上的同名变量） */
    '--font-size:1em;--font-size-sm:0.875em;--font-size-xs:0.75em;',
    '--toolbar-font-size:1em;--toolbar-icon-size:1em;',
    '--height-toolbar:2.75em;--height-button:1.9em;--bubble-btn-height:1.9em;',
    '--spacing-xs:0.25em;--spacing-sm:0.5em;--spacing-md:0.75em;--spacing-lg:1em;',
    '--toolbar-padding:0.2em 0.5em;}',
    /* 顶部工具栏整个去掉：元素藏掉、不留空条占高度（库自己也按无工具栏算高度）。
       注意：空行快捷菜单（.cherry-floatmenu）内部也包了一个 .cherry-toolbar，
       下面那条规则会把它的 9 个按钮一起藏掉——所以紧跟一条更专的规则把菜单内的
       工具栏放出来（display:flex + 可换行，盒子罩住两行按钮） */
    '.note-md-editor .cherry-toolbar{display:none;}',
    '.note-md-editor .cherry-floatmenu{height:auto;min-height:1.625em;max-width:100%;box-sizing:border-box;overflow:hidden;display:flex;flex-wrap:wrap;flex-direction:row;align-items:center;align-content:flex-start;}',
    '.note-md-editor .cherry-editor .cm-editor{font-size:1em;}',
    '.note-md-editor .cherry-editor .cm-scroller{font-family:inherit;line-height:1.6;}',
    '.note-md-editor .cherry-editor .cm-content{font-size:1em;font-family:inherit;padding:0.6em 0.75em;line-height:1.6;}',
    /* 编辑区自己的内边距收小。库给自动折行的编辑区另写了一条更具体的规则
       （.cherry-editor:not(…) .cm-editor .cm-lineWrapping，内边距 15px 34px），上面
       那条压不过它——文字被挤在盒子中间窄窄一列，每行前后都像缩进了一段。这两条
       的 specificity 更高，文字起点和阅读态基本对齐 */
    '.note-md-editor .cherry-editor .cm-editor .cm-content.cm-lineWrapping{padding:0.35em 0.25em;}',
    '.note-md-editor .cherry-editor .cm-editor .cm-line{padding:0 2px;}',
    /* 气泡和空行菜单：按钮、内边距都跟根字号（em 变量上面已挂）；宽度收在面板内 */
    '.note-md-editor .cherry-bubble,.note-md-editor .cherry-floatmenu{max-width:100%;box-sizing:border-box;}',
    /* 空行菜单高度跟随内容（9 个按钮在 400 宽里会折两行，盒子要罩住两行） */
    '.note-md-editor .cherry-floatmenu{height:auto;min-height:1.625em;overflow:hidden;}',
    '.note-md-editor .cherry-floatmenu .cherry-toolbar-button{float:none;display:inline-flex;vertical-align:middle;height:auto;min-height:1.6em;}',
    /* 按钮最小尺寸 1.6em（宽高都大于 1.5em），保证自定义图标有实宽、看得见点得到 */
    '.note-md-editor .cherry-bubble .cherry-toolbar-button,.note-md-editor .cherry-floatmenu .cherry-toolbar-button{font-size:1em;min-width:1.6em;min-height:1.6em;justify-content:center;align-items:center;display:inline-flex;}',
    /* 弹出面板（下拉/色盘/补全/表格网格）字号也跟根字号 */
    '.note-md-editor .cherry-dropdown,.note-md-editor .cherry-color-wrap,',
    '.note-md-editor .cherry-suggester-panel,.note-md-editor .cherry-insert-table-menu{font-size:1em;}',
  ].join('');

  window.笔记编辑器 = {
    名称: 'cherry-markdown',

    加载() {
      if (加载任务) return 加载任务;
      加载任务 = new Promise((resolve, reject) => {
        /* 失败就把 加载任务 置回 null：下次 加载() 重新尝试，不用刷新页面 */
        const 失败 = (err) => { 加载任务 = null; reject(err); };
        try {
          注样式('cherry-markdown.min.css');
          注样式('cherry-markdown.markdown.min.css');
          if (!document.querySelector('style[data-note-editor-skin]')) {
            const skin = document.createElement('style');
            skin.dataset.noteEditorSkin = '';
            skin.textContent = 皮肤CSS;
            document.head.appendChild(skin);
          }
        } catch (err) {
          失败(new Error('[笔记编辑器] 样式注入失败：' + (err && err.message)));
          return;
        }
        const js地址 = new URL('cherry-markdown.core.js', 库基址).href;
        if (window.Cherry) { resolve(); return; }
        const 脚本 = document.createElement('script');
        脚本.src = js地址;
        脚本.async = false;
        脚本.onload = () => {
          if (window.Cherry) resolve();
          else 失败(new Error('[笔记编辑器] ' + js地址 + ' 载入后没有 window.Cherry'));
        };
        脚本.onerror = () => 失败(new Error('[笔记编辑器] 第三方库加载失败：' + js地址));
        document.head.appendChild(脚本);
      });
      return 加载任务;
    },

    创建(容器, 选项) {
      选项 = 选项 || {};
      const 自增 = 笔记编辑器._序号 = (笔记编辑器._序号 || 0) + 1;
      return Promise.resolve(this.加载()).then(() => {
        if (!容器 || !容器.appendChild) throw new Error('[笔记编辑器] 创建() 的容器不合法');
        if (!window.Cherry) throw new Error('[笔记编辑器] window.Cherry 不存在，库没有加载起来');

        const 自适应 = 选项.自适应高度 !== false;   /* 默认 true：高度随内容 */
        const 根 = document.createElement('div');
        根.className = 'note-md-editor ' + (自适应 ? 'note-md-editor--自适应' : 'note-md-editor--填满');
        const 挂点 = document.createElement('div');
        挂点.id = 'note-md-editor-' + 自增;
        根.appendChild(挂点);
        容器.appendChild(根);

        /* ---- 自定义菜单：字体颜色（色板子菜单）+ 清除颜色（气泡里用），
           附件图片（空行快捷菜单里用，走 选项.粘贴 的附件上传路径） ---- */
        const 色板 = [
          ['红', '#ff0000'], ['橙', '#ff8800'], ['黄', '#ffcc00'], ['绿', '#00aa00'],
          ['蓝', '#0066ff'], ['紫', '#aa00ff'], ['粉', '#ff6699'], ['黑', '#333333'],
        ];
        const 菜单字体颜色 = window.Cherry.createMenuHook('note-set-color', {
          iconName: 'color',                   /* 库自带图标字体：ch-icon-color（原生颜色按钮同款） */
          subMenuConfig: 色板.map(([名字, 值]) => ({
            name: 名字 + ' ' + 值,
            onclick: () => { if (实例) 实例.设色(值); },
          })),
          onClick: (选区) => { if (实例) 实例.设色('#ff0000'); return 选区; },
        });
        const 菜单清除颜色 = window.Cherry.createMenuHook('note-clear-color', {
          /* 库里没有「清除颜色」的字形：内联 SVG（色块加斜杠），em 尺寸、currentColor
             跟随按钮文字色，和旁边图标观感一致 */
          icon: {
            type: 'svg',
            content: '<svg viewBox="0 0 16 16" xmlns="http://www.w3.org/2000/svg">' +
              '<circle cx="6.5" cy="6.5" r="4.5" fill="currentColor"/>' +
              '<path d="M1.2 14.8 14.8 2.4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" fill="none"/>' +
              '</svg>',
            iconStyle: 'width:1em;height:1em;',
          },
          /* 剥颜色走自己的 dispatch（容错兜着）；返回原选区让框架做一个无变化的替换，
             避免 cherry 内部监听器在「删标签」这类差异上抛 RangeError（见 容错 说明） */
          onClick: (选区) => { if (实例) 实例.设色(null); return 选区; },
        });
        /* 附件图片：不自己插任何东西，把用户选中的文件原样交给 选项.粘贴
           （约定第 4 节的图片路径，调用方上传后用 实例.插入文本 插回引用）。
           没配 选项.粘贴 时点了不动作。文件选择框是临时 input，用完即删 */
        const 菜单附件图片 = window.Cherry.createMenuHook('note-image', {
          iconName: 'image',                   /* 库自带图标字体：ch-icon-image（原生图片按钮同款） */
          onClick: () => {
            if (typeof 选项.粘贴 !== 'function' || !实例) return;
            const 输入 = document.createElement('input');
            输入.type = 'file';
            输入.accept = 'image/png,image/jpeg,image/gif,image/webp,image/svg+xml';
            输入.style.display = 'none';
            输入.addEventListener('change', () => {
              const 文件们 = Array.prototype.slice.call(输入.files || []);
              if (文件们.length) 选项.粘贴({ 片段: null, 图片: 文件们 }, 实例);
              输入.remove();
            });
            document.body.appendChild(输入);
            输入.click();
            /* 兜底：一直没选也清掉，不在 body 里堆垃圾 */
            setTimeout(() => { if (输入.parentNode) 输入.remove(); }, 60000);
          },
        });

        const cherry = new window.Cherry({
          id: 挂点.id,
          value: typeof 选项.初始值 === 'string' ? 选项.初始值 : '',
          editor: {
            defaultModel: 'editOnly',          /* 约定 11.4：面板 400 宽，只留源码区 + 工具栏 */
            /* 关掉「富文本转 Markdown」：库默认会先把剪贴板 HTML 塞进游离 div 的
               innerHTML 做转换，<img onerror> 之类会在画布页面执行（取舍见文件头） */
            convertWhenPaste: false,
          },
          toolbars: {
            /* 顶部工具栏整个去掉（约定 11.1：用户明确不要）。格式化入口 =
               选中文字的气泡（bubble）+ 光标在空行时的快捷插入菜单（float） */
            toolbar: [],
            showToolbar: false,
            bubble: ['bold', 'italic', 'strikethrough', 'note-set-color', 'note-clear-color', 'link'],
            float: ['h1', 'h2', 'h3', 'hr', 'checklist', 'quote', 'table', 'code', 'note-image'],
            customMenu: { 'note-set-color': 菜单字体颜色, 'note-clear-color': 菜单清除颜色, 'note-image': 菜单附件图片 },
            sidebar: false,
          },
          engine: {
            syntax: {
              /* 预览里的链接新开窗口（editOnly 下没有预览栏，这条留着不碍事） */
              link: { target: '_blank', rel: 'noopener' },
            },
          },
          callback: {
            afterChange: () => { if (选项.变更) 选项.变更(实例.取值()); },
            /* 图片块（重）画时 cherry 会调这里 → 相对地址变成调用方给的 URL（留给恢复预览） */
            urlProcessor: (相对地址, 类型) => {
              if (!选项.解析地址) return 相对地址;
              const 结果 = 选项.解析地址(相对地址, 类型);
              return 结果 || 相对地址;
            },
            /* 正文里手写的 <a>：cherry 见到 onClickPreview 返回真值会跳过它自己的
               处理（连 preventDefault 一起跳过），所以这里要自己 preventDefault，
               否则锚点的 target="_blank" 默认行为照走、和 window.open 开两个窗口；
               地址只放行 http / https / mailto，其余一律不跳 */
            onClickPreview: (ev) => {
              const 目标 = ev && ev.target;
              const 链接 = 目标 && 目标.closest ? 目标.closest('a[href]') : null;
              if (!链接) return false;
              const 地址 = String(链接.getAttribute('href') || '').trim();
              ev.preventDefault();
              if (/^(https?:\/\/|mailto:)/i.test(地址)) {
                window.open(地址, '_blank', 'noopener');
              }
              return true;
            },
          },
        });

        /* ---- 上游缺陷修复（0.11.14）：cherry 的 computeMinimalChanges 在某些
           中文+行内 HTML 的差异形状下会产出乱序/重叠的区间（如 from=7 to=3），
           它自己的 applyTransaction 用这些区间建事务时就会抛 RangeError 或把
           事务整个丢掉（内容静默不更新）。这里给这个方法套一层净化：输出区间
           必须有序、合法，坏了就退化成「整篇替换」——区间永远合法。类原型
           全局补一次即可，对库的所有调用方（resync / setMarkdown / 前言）都生效 */
        try {
          const 编辑器原型 = Object.getPrototypeOf(cherry.editor);
          if (编辑器原型 && typeof 编辑器原型.computeMinimalChanges === 'function' && !编辑器原型.__区间净化已补) {
            编辑器原型.__区间净化已补 = true;
            const 原方法 = 编辑器原型.computeMinimalChanges;
            编辑器原型.computeMinimalChanges = function (旧文本, 新文本) {
              let 变更;
              try { 变更 = 原方法.call(this, 旧文本, 新文本); } catch (err) {
                return [{ from: 0, to: 旧文本.length, insert: 新文本 }];
              }
              let 位置 = 0;
              for (const c of 变更) {
                const f = c.from || 0;
                const t = c.to == null ? f : c.to;
                if (t < f || f < 位置) return [{ from: 0, to: 旧文本.length, insert: 新文本 }];
                位置 = t;
              }
              return 变更;
            };
          }
        } catch (err) { /* 补丁失败不拦创建；容错/多试仍兜底 */ }

        let 实例 = null;


        /* ---- CodeMirror 视图：cherry 的源码面板就是它，取值/设值/光标都走这 ----
           路径 cherry.editor.editor.view；加几层兜底，版本升级断了就退回 cherry API */
        function 视图() {
          try {
            const e = cherry && cherry.editor;
            const v = (e && e.editor && e.editor.view) || (e && e.view);
            return (v && v.state && v.state.doc) ? v : null;
          } catch (err) { return null; }
        }

        function 规范色(颜色) {
          const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(颜色 || '').trim());
          if (!m) return null;
          let hex = m[1].toLowerCase();
          if (hex.length === 3) hex = hex.split('').map((c) => c + c).join('');
          return '#' + hex;
        }

        /* ---- 容错：cherry 内部有一个更新监听器会在某些文档差异形状下同步抛
           RangeError（它自己的 computeMinimalChanges 算出的区间不合法，实测 0.11.14，
           用它自带的菜单/粘贴也会偶发）。CM 的事务在监听器运行之前就已生效，
           所以只要改动真的写进去了，这个异常就吞掉不算失败；改动没写进去才往外抛 ---- */
        function 容错(动作, 校验) {
          try {
            动作();
          } catch (err) {
            if (!校验()) throw err;
          }
        }
        /* ---- 多试：同一改动按顺序换几种写法试，谁先把文档写成期望的样算谁成。
           cherry 内部监听器对差异形状敏感（见上），一种写法被它卡住时换一种就过了。
           最后一种一定是 cherry.setValue 的干净整篇替换（内容必然达成），
           真全失败才把最后一个异常抛出去 ---- */
        function 多试(期望, 尝试列表) {
          let 最后异常 = null;
          for (const 动作 of 尝试列表) {
            try {
              动作();
            } catch (err) {
              最后异常 = err;
            }
            if (实例.取值() === 期望) return true;
          }
          if (最后异常) throw 最后异常;
          return false;
        }
        const 整篇替换 = (目标) => () => {
          const v = 视图();
          if (v) v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: 目标 } });
          else if (typeof cherry.setValue === 'function') cherry.setValue(目标);
        };
        /* cherry 自带的整篇替换 API（实测对各种差异形状都稳），做最后一道兜底 */
        const 干净设值 = (目标) => () => {
          if (typeof cherry.setValue === 'function') cherry.setValue(目标);
          else 整篇替换(目标)();
        };

        实例 = {
          /* 直接读 CodeMirror 的文档：cherry.getValue() 有缓存，程序化改动后
             可能滞后一拍（实测 0.11.14），所以优先取视图文档 */
          取值() {
            const v = 视图();
            if (v) return v.state.doc.toString();
            return typeof cherry.getValue === 'function' ? cherry.getValue() : '';
          },
          /* cherry.setValue(v)（不带第二个参数）内部就是整篇替换，干净的 */
          设值(源码) {
            const 目标 = String(源码 === undefined || 源码 === null ? '' : 源码);
            多试(目标, [
              () => {
                if (typeof cherry.setValue === 'function') cherry.setValue(目标);
                else 整篇替换(目标)();
              },
              整篇替换(目标),
            ]);
            同步空行菜单();
          },
          /* 颜色 = '#rgb' / '#rrggbb'（存成 <span style="color: #rrggbb">文字</span>）；
             颜色 = null：把选区所在的（或选区里包含的）颜色 span 剥掉，留文字 */
          设色(颜色) {
            const v = 视图();
            if (!v) return;
            const 前值 = v.state.doc.toString();
            const { from, to } = v.state.selection.main;
            let 期望 = null;
            let 动作列表 = null;
            if (颜色 === null || 颜色 === undefined || 颜色 === '') {
              const re = /<span style="color:\s*[^"]*"\s*>([\s\S]*?)<\/span>/g;
              let m = null;
              let 包含 = null;
              while ((m = re.exec(前值))) {
                if (m.index <= from && m.index + m[0].length >= to) { 包含 = m; break; }
              }
              if (包含) {
                期望 = 前值.slice(0, 包含.index) + 包含[1] + 前值.slice(包含.index + 包含[0].length);
                const 起 = 包含.index;
                const 止 = 包含.index + 包含[0].length;
                const 内文 = 包含[1];
                动作列表 = [
                  () => v.dispatch({ changes: { from: 起, to: 止, insert: 内文 } }),
                  () => { /* 分两步剥：先闭标签再开标签，换一种差异形状绕开库的监听器 */
                    v.dispatch({ changes: { from: 起 + 内文.length, to: 止, insert: '' } });
                    v.dispatch({ changes: { from: 起, to: 起 + 包含[0].length - 包含[1].length - '</span>'.length, insert: '' } });
                  },
                  整篇替换(期望),
                  干净设值(期望),
                ];
              } else {
                const 选中文本 = 前值.slice(from, to);
                const 剥后 = 选中文本.replace(/<span style="color:\s*[^"]*"\s*>([\s\S]*?)<\/span>/g, '$1');
                if (剥后 === 选中文本) return;
                期望 = 前值.slice(0, from) + 剥后 + 前值.slice(to);
                动作列表 = [
                  () => v.dispatch({ changes: { from, to, insert: 剥后 } }),
                  整篇替换(期望),
                  干净设值(期望),
                ];
              }
            } else {
              const 色 = 规范色(颜色);
              if (!色) throw new Error('[笔记编辑器] 设色() 的颜色不合法：' + 颜色);
              const 文本 = v.state.doc.sliceString(from, to);
              期望 = 前值.slice(0, from) + '<span style="color: ' + 色 + '">' + 文本 + '</span>' + 前值.slice(to);
              动作列表 = [
                () => v.dispatch({ changes: { from, to, insert: '<span style="color: ' + 色 + '">' + 文本 + '</span>' } }),
                整篇替换(期望),
                干净设值(期望),
              ];
            }
            多试(期望, 动作列表);
            同步空行菜单();
          },
          /* 在光标处插入文本，光标落在插入内容之后 */
          插入文本(文本) {
            const v = 视图();
            if (!v) return;
            const s = String(文本 === undefined || 文本 === null ? '' : 文本);
            const { from, to } = v.state.selection.main;
            const 前值 = v.state.doc.toString();
            const 期望 = 前值.slice(0, from) + s + 前值.slice(to);
            多试(期望, [
              () => {
                if (typeof cherry.insert === 'function') cherry.insert(s);
                else v.dispatch({ changes: { from, to, insert: s }, selection: { anchor: from + s.length } });
              },
              () => v.dispatch({ changes: { from, to, insert: s }, selection: { anchor: from + s.length } }),
              整篇替换(期望),
              干净设值(期望),
            ]);
            同步空行菜单();
          },
          聚焦() {
            const v = 视图();
            if (v) v.focus();
          },
          /* 让编辑器失去焦点。CodeMirror 正在输入法组词时（view.composing）
             什么都不做并返回 false，避免把组词中的文字弄丢 */
          失焦() {
            const v = 视图();
            if (!v) return false;
            if (v.composing) return false;
            try { if (v.contentDOM) v.contentDOM.blur(); } catch (err) { return false; }
            return true;
          },
          /* 把光标放到这个屏幕坐标对应的文档位置。容器被缩放时 CM 自己按
             getBoundingClientRect 的实际显示比例换算（posAtCoords 内部处理），
             这里只负责调用和兜底：拿不到位置就什么都不做，绝不抛错 */
          光标落在(clientX, clientY) {
            const v = 视图();
            if (!v || typeof v.posAtCoords !== 'function') return false;
            const x = Number(clientX);
            const y = Number(clientY);
            if (!isFinite(x) || !isFinite(y)) return false;
            try {
              let pos = v.posAtCoords({ x: x, y: y });
              if (typeof pos !== 'number' || pos < 0) return false;
              const docLen = v.state.doc.length;
              if (pos > docLen) pos = docLen;
              v.dispatch({ selection: { anchor: pos } });
              return true;
            } catch (err) { return false; }
          },
          /* 把光标放到文档的指定位置（越界收到范围内）。段级编辑回车后进入新单元时用：
             新开的列表项光标在标记后面、拆出来的下一段光标在开头——整篇替换后
             CodeMirror 把原来的光标映射到新文档末尾，接着打的字会接错地方 */
          光标置于(位置) {
            const v = 视图();
            if (!v) return false;
            const n = Number(位置);
            if (!isFinite(n)) return false;
            const pos = Math.max(0, Math.min(v.state.doc.length, Math.round(n)));
            try { v.dispatch({ selection: { anchor: pos } }); return true; } catch (err) { return false; }
          },
          只读(开) {
            if (typeof cherry.setReadOnly === 'function') cherry.setReadOnly(Boolean(开));
            else {
              const v = 视图();
              const 内容 = 挂点.querySelector('.cm-content');
              if (内容) 内容.setAttribute('contenteditable', 开 ? 'false' : 'true');
            }
          },
          销毁() {
            活跃容器.delete(容器);
            /* 先拆 CodeMirror 视图本体（它挂在 window 上的 resize 监听和各个
               observer 只有 view.destroy() 会摘），再让 cherry 收尾 */
            const v = 视图();
            try { if (v && typeof v.destroy === 'function') v.destroy(); } catch (err) { /* 视图销毁失败不拦收尾 */ }
            /* 粘贴/按键监听挂在传入的容器上（画布侧会把容器挪进目标占位），
               必须随实例摘掉，否则旧闭包（旧实例 + 旧选项.粘贴）还在，粘贴会重复触发 */
            根.removeEventListener('paste', 粘贴监听, true);
            根.removeEventListener('keydown', Esc监听, true);
            根.removeEventListener('keydown', 回车监听, true);
            活跃视图.delete(容器);
            try { if (typeof cherry.destroy === 'function') cherry.destroy(); } catch (err) { /* 销毁失败不拦关面板 */ }
            if (根.parentNode) 根.parentNode.removeChild(根);
          },
        };

        /* ---- 空行快捷菜单按当前文档 / 光标立刻重判一次（为什么要有见文件头）。判法
           原样用库的：floatMenu.handleContentChange() 读实时状态写行内 display，
           光标在空行上才显示。库里没有这个方法（版本升级断了）就先藏起来——错的
           弹出没有了，库自己的事件随后按需显示 */
        function 同步空行菜单() {
          const fm = cherry.floatMenu;
          if (fm && typeof fm.handleContentChange === 'function') {
            try { fm.handleContentChange(); return; } catch (err) { /* 落到下面的兜底 */ }
          }
          const 节点 = 根.querySelector('.cherry-floatmenu');
          if (节点) 节点.style.display = 'none';
        }

        /* ---- 粘贴判定（约定第 4 节，捕获阶段装在容器上） ----
           函数声明放实例定义之后没问题（销毁时按同一引用摘除） */
        function 分发(载荷) {
          if (typeof 选项.粘贴 !== 'function') return false;
          const 结果 = 选项.粘贴(载荷, 实例);
          /* 调用方的 粘贴 可以是 async（画布-笔记.js 上传附件）：
             拿到 Promise 就认为已接管 */
          return 结果 === true || Boolean(结果 && typeof 结果.then === 'function');
        }
        function 粘贴监听(ev) {
          const dt = ev.clipboardData;
          if (!dt) return;
          const 载荷 = { 片段: null, 图片: [] };
          const 文件们 = Array.prototype.slice.call(dt.files || []);
          const html文件 = [];
          for (const f of 文件们) {
            if (/^image\//i.test(f.type)) { 载荷.图片.push(f); continue; }
            if (/\.html?$/i.test(f.name) || String(f.type).toLowerCase() === 'text/html') html文件.push(f);
          }
          if (html文件.length && !载荷.图片.length) {
            /* 文件粘贴读内容是异步的：先拦下（编辑器不处理），读完再交给调用方。
               返回 false 也不会放行——文件粘贴没有「编辑器默认行为」可放 */
            ev.preventDefault();
            ev.stopPropagation();
            Promise.all(html文件.map((f) => f.text().catch(() => '')))
              .then((内容) => { 载荷.片段 = 内容.join('\n'); 分发(载荷); });
            return;
          }
          if (!载荷.图片.length) {
            const 纯文本 = String(dt.getData('text/plain') || '').replace(/^\s+|\s+$/g, '');
            if (纯文本.charAt(0) === '<' && 纯文本.indexOf('</') !== -1) 载荷.片段 = 纯文本;
          }
          if (!载荷.图片.length && 载荷.片段 === null) return;   /* 富文本味普通粘贴：编辑器默认 */
          if (分发(载荷)) { ev.preventDefault(); ev.stopPropagation(); }
          /* 分发返回假：什么都不做，粘贴放行给编辑器默认（只剩纯文字，见文件头） */
        }
        根.addEventListener('paste', 粘贴监听, true);

        /* ---- Esc 关弹层：气泡（.cherry-bubble）或空行快捷菜单（.cherry-floatmenu）
           可见时按 Esc 只关它，不冒泡到画布；两个都关了的下一次 Esc 自然退出
           编辑态（画布侧兜底）。库自己不处理这两个弹层上的 Esc（实测：按第一下
           没反应）。装在容器上的捕获阶段监听——容器比 document 深，无论画布侧
           监听注册早晚都先于它执行。关法：气泡把 CodeMirror 选区收拢成光标
           （选区一收，库就藏气泡）；空行菜单直接 display:none（库在下一次满足
           条件时自己重新显示）。输入法组词中（isComposing / keyCode 229 /
           view.composing）不碰。 */
        function 弹层可见(选择器) {
          const 弹层 = 容器.querySelector(选择器);
          if (!弹层) return false;
          if (弹层.offsetParent === null && getComputedStyle(弹层).position !== 'fixed') {
            const r = 弹层.getBoundingClientRect();
            return r.width > 1 && r.height > 1;
          }
          return true;
        }
        const Esc监听 = (ev) => {
          if (ev.key !== 'Escape') return;
          if (ev.isComposing || ev.keyCode === 229) return;    /* 输入法组词中：不碰 */
          let 要关 = null;
          if (弹层可见('.cherry-bubble')) 要关 = '.cherry-bubble';
          else if (弹层可见('.cherry-floatmenu')) 要关 = '.cherry-floatmenu';
          if (!要关) return;
          ev.preventDefault();
          ev.stopPropagation();
          容器.querySelector(要关).style.display = 'none';
          if (要关 === '.cherry-bubble') {
            /* 气泡再收拢一下 CodeMirror 选区，避免残留高亮 */
            const v = 视图();
            try {
              if (v) {
                const 主 = v.state.selection.main;
                v.dispatch({ selection: { anchor: 主.head } });
              } else {
                const s = window.getSelection();
                if (s.rangeCount) s.collapseToStart();
              }
            } catch (err) { /* 收不拢也只算没关成，不抛 */ }
          }
        };
        根.addEventListener('keydown', Esc监听, true);

        /* ---- 回车交给调用方（约定 12.4）：段级编辑里回车 = 结束当前单元 ----
           把光标前/后的源码和所在行文字交给 选项.回车，返回 true = 调用方自己
           拆分/新开单元，封装不再插换行；false / 没传 = 照常插换行。
           Shift+回车照常，只有一种情况例外——光标在只有空白的行上时直接插一个换行：
           CodeMirror 的默认做法是把光标前的空白搬到新行去（「␠」+ Shift+回车 变成
           「⏎␠」），「换行、打空格、换行」做不出一个空格行（段里用空格行保留空行
           的写法要靠它）。输入法组词中（isComposing / 229 / composing）不算 */
        function 回车监听(ev) {
          if (ev.key !== 'Enter') return;
          if (ev.isComposing || ev.keyCode === 229) return;
          const v = 视图();
          if (!v || v.composing) return;
          if (ev.shiftKey) {
            const 主 = v.state.selection.main;
            if (主.empty) {
              const 行 = v.state.doc.lineAt(主.head);
              if (!/\S/.test(行.text)) {
                try { v.dispatch({ changes: { from: 主.from, to: 主.to, insert: '\n' }, selection: { anchor: 主.from + 1 }, scrollIntoView: true }); } catch (err) { return; }
                ev.preventDefault();
                ev.stopPropagation();
              }
            }
            return;
          }
          if (typeof 选项.回车 !== 'function') return;
          const 选区 = v.state.selection.main;
          const 行 = v.state.doc.lineAt(v.state.selection.main.head);
          let 接管 = false;
          try { 接管 = 选项.回车(实例, { 前: v.state.doc.sliceString(0, 选区.from), 后: v.state.doc.sliceString(选区.to), 行: 行.text }) === true; } catch (err) { 接管 = false; }
          if (接管) { ev.preventDefault(); ev.stopPropagation(); }
        }
        根.addEventListener('keydown', 回车监听, true);

        活跃容器.add(容器);
        活跃视图.set(根, () => 视图());
        /* 刚创建：节点还没有行内 display，别等库的第一个事件（画布侧紧接着 设值
           进已有内容，两次都在同一段同步代码里，中间不绘制） */
        同步空行菜单();

        return 实例;
      });
    },
  };
})();
