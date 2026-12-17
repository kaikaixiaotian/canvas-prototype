/* ═══════════════════════════════════════════════════════════
   画布引擎 · 卡片页面交互：带画布桥的原型页在画布卡里可 hover、
   页面里的滚动区能滚；Ctrl/⌘+左键拖动平移、Ctrl/⌘+滚轮缩放、
   双击放大、触屏单指平移 / 双指捏合照常。
   只依赖核心，加载顺序在 画布-连线.js 之后、快照源.js 之前。
   页面侧脚本「资源/画布桥.js」在页面带 ?canvas=1 于卡里打开时生效，
   转发协议 v2 七条（六条页面 → 画布，一条画布 → 页面；详见画布桥.js 文件头与 SKILL.md）——
     canvas-bridge      页面支持交互：画布放开这张卡 iframe 的鼠标（pointer-events:auto）
     canvas-wheel       Ctrl/⌘ 滚轮：页面已 preventDefault，画布以光标为中心缩放
     canvas-pointerdown 页面收到按下（鼠标带 Ctrl/⌘，或触屏/触笔任意按下）
     canvas-pointermove 转发过 down 起每条移动都发：{ dx, dy } 是屏幕位移
     canvas-pointerup   pointerup / pointercancel 收尾（带最后一段位移；cancel 标记）
     canvas-dblclick    页面判定的双击 / 双击轻点（画布聚焦这张卡）
     canvas-multitouch  画布 → 页面：第二根手指已落下，正在原生滚动的那根转给画布
   ▍拖动闪烁的根因与「屏幕位移」协议
   页面报来的 clientX 跟随「已应用到样式」的 transform（记 A），画布的状态 pan
   （记 P）是 JS 里立刻改的、要等 rAF 才落到样式上。旧实现按「按下时 iframe 的
   矩形 + 页面内坐标 × zoom + (P − pan按下)」反推光标位置，合成位置 = 鼠标真实
   位置 + (P − A)：一帧之内事件来得比 rAF 多时，(P − A) 被逐条累加、冲出去，
   样式追上后又弹回来——「拖到新位置、瞬间返回旧位置再闪到新位置」的根因。
   v2 由页面直接报 screenX/screenY 的位移（与 iframe 的移动无关），画布维护
   「虚拟屏幕位置」：按下时 = iframe 当时矩形 + 页面内坐标 × zoom（不加补偿），
   之后逐条累加位移。合成位置不再依赖 A 与 P 的差，回路从根上断开。
   ▍修法 B：Ctrl/⌘ 按着时卡片 iframe 不接收鼠标
   按着 Ctrl/⌘（父页面能看见的情况下）给 world 加 is-chord-pan 类，CSS 用
   !important 把卡片 iframe 的 pointer-events 压成 none，同时给视口加 chord 类
   （光标变成「可抓取」）：按下直接落在父页面，平移走核心原生的那套，从根上
   没有转发。状态来源：keydown/keyup（Control/Meta）、父页面原生指针事件上的
   ctrlKey/metaKey（覆盖焦点在 iframe 里时收不到按键的缺口）、窗口 blur 清状态。
   焦点在 iframe 里按着 Ctrl 再按下时，按下落在页面里、带 ctrlKey 走转发
   （兜底路径，同样走屏幕位移，同样精确）。拖动中途松开 Ctrl：保持 none 到
   这次指针松开（panHold），这次拖动照常完成。
   ▍触屏
   触屏 / 触笔的按下、移动、松开全部转发，这里给每根指针派发合成 pointer 事件
   （pointerType 照原样带过去），核心把它们和画布空白处的原生手指放进同一张表里算：
   一根 = 平移、两根 = 捏合、捏合后抬起一根另一根接着平移——两根手指分在空白处和
   卡片里（或分在两张卡里）也能捏合。双击放大（鼠标双击、触屏双击轻点）由页面桥
   判定后发 canvas-dblclick，这里只负责聚焦那张卡。
   ═══════════════════════════════════════════════════════════ */
(() => {
  const E = window.画布引擎;
  const world = E.dom.world;
  const viewport = E.dom.viewport;

  /* ===== 状态 =====
     drags  转发中的指针：pointerId → { card, frame, virt, button, buttons, pointerType }
            virt 是这根指针的「虚拟屏幕位置」（视口坐标） */
  const watchedFrames = new WeakSet();     /* 挂过 load 监听、试过注入的 iframe */
  const drags = new Map();

  /* button → buttons：左键 1、滚轮 4、右键 2（侧键 8 / 16 一并照顾） */
  function buttonsOf(button) {
    return button === 0 ? 1 : button === 1 ? 4 : button === 2 ? 2 : button === 3 ? 8 : button === 4 ? 16 : 0;
  }
  /* 消息里的数字字段：不是有限数就当没传 */
  function num(v) { return typeof v === 'number' && isFinite(v) ? v : null; }

  function dispatchPointer(type, at, opts) {
    window.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, composed: true,
      clientX: at.x, clientY: at.y, screenX: at.x, screenY: at.y,
      button: opts.button, buttons: opts.buttons,
      pointerId: opts.pointerId, pointerType: opts.pointerType || 'mouse', isPrimary: true,
      ctrlKey: !!opts.ctrl, metaKey: !!opts.meta, altKey: !!opts.alt, shiftKey: !!opts.shift,
    }));
  }
  /* 结束一根转发中的指针：在它最后的位置派发松开（核心据此结束平移、或把它从
     触屏指针表里摘掉） */
  function releaseDrag(pid) {
    const s = drags.get(pid);
    if (!s) return;
    drags.delete(pid);
    dispatchPointer('pointerup', s.virt, { button: s.button, buttons: 0, pointerId: pid, pointerType: s.pointerType });
  }
  /* 安全兜底：任何原因让转发序列断了（窗口失焦、拖着拖着 iframe 被卸掉、鼠标已经松开
     而页面没把松开转发来），都给每根还在跟的指针补派发松开并结束画布平移——避免
     「没按着却还在平移」，也避免核心的触屏指针表里留下已经抬起的手指。自己派发的
     合成事件 isTrusted 为假，不会误触发下面的监听 */
  function dropDrag(filter) {
    let any = false;
    Array.from(drags.keys()).forEach((pid) => {
      if (filter && !filter(drags.get(pid))) return;
      releaseDrag(pid);
      any = true;
    });
    if (any) E.endCanvasPan();
  }

  /* ===== 收消息：只处理 canvas-* 且来源是某张卡片 iframe 的消息 ===== */
  window.addEventListener('message', (e) => {
    const d = e.data;
    if (!d || typeof d.type !== 'string' || d.type.indexOf('canvas-') !== 0) return;
    const card = E.cardByContentWindow(e.source);
    if (!card) return;

    if (d.type === 'canvas-bridge') {
      /* 页面支持交互：放开它当时那个 iframe 的鼠标（幂等；没发过这条消息的
         页面 iframe 保持 pointer-events:none）。Ctrl/⌘ 按着时 CSS 会压回 none */
      const f = card.querySelector('iframe');
      if (f) f.style.pointerEvents = 'auto';
      return;
    }

    if (d.type === 'canvas-wheel') {
      /* Ctrl/⌘ 滚轮：换算成视口内坐标交给核心「应用一次滚轮」（缩放，以光标为中心）。
         普通滚轮页面侧已按规则处理（能滚自己滚、否则不转发），到不了这里 */
      const dx = num(d.dx), dy = num(d.dy), x = num(d.x), y = num(d.y);
      if (dx === null || dy === null || x === null || y === null) return;
      if (!(d.ctrl || d.meta) || d.alt) return;      /* 兜底：不带修饰键 / 带 Alt 的不缩放 */
      const f = card.querySelector('iframe');
      if (!f) return;
      const fr = f.getBoundingClientRect();
      const vr = viewport.getBoundingClientRect();
      E.applyWheel(dx, dy, true, fr.left + x * E.view.zoom - vr.left, fr.top + y * E.view.zoom - vr.top);
      return;
    }

    if (d.type === 'canvas-pointerdown') {
      const x = num(d.x), y = num(d.y), pid = num(d.pointerId);
      if (x === null || y === null || pid === null) return;
      if (drags.has(pid)) return;                    /* 这根指针已经在跟：忽略 */
      const ptr = (typeof d.pointerType === 'string' && d.pointerType) || 'mouse';
      if (ptr === 'touch' && !d.primary) broadcastMultiTouch();   /* 第二根手指落在这张卡里 */
      const f = card.querySelector('iframe');
      if (!f) return;
      /* 虚拟屏幕位置 = iframe 当时的矩形（已应用的屏幕位置）+ 页面内坐标 × zoom。
         不加 (P − A) 补偿：A 落后于 P 的量属于上一段手势，不该算进这一段 */
      const rect = f.getBoundingClientRect();
      const button = num(d.button) || 0;
      const s = {
        card: card, frame: f,
        virt: { x: rect.left + x * E.view.zoom, y: rect.top + y * E.view.zoom },
        pointerId: pid, button: button, buttons: buttonsOf(button), pointerType: ptr,
      };
      drags.set(pid, s);
      /* 在卡片元素上派发合成 pointerdown，冒泡到 viewport：核心原有的按下处理照常跑
         （鼠标带 Ctrl/⌘ → 待平移；触屏 / 触笔 → 登记进触屏指针表，单指平移、双指捏合） */
      card.dispatchEvent(new PointerEvent('pointerdown', {
        bubbles: true, cancelable: true, composed: true,
        clientX: s.virt.x, clientY: s.virt.y, screenX: s.virt.x, screenY: s.virt.y,
        button: button, buttons: s.buttons,
        pointerId: pid, pointerType: ptr, isPrimary: true,
        shiftKey: !!d.shift, ctrlKey: !!d.ctrl, metaKey: !!d.meta, altKey: !!d.alt,
      }));
      return;
    }

    if (d.type === 'canvas-pointermove') {
      const pid = num(d.pointerId);
      const s = pid !== null ? drags.get(pid) : null;
      if (!s) return;
      /* 屏幕位移累加——与 iframe 的移动无关，反馈回路不存在 */
      const dx = num(d.dx), dy = num(d.dy);
      s.virt.x += dx === null ? 0 : dx;
      s.virt.y += dy === null ? 0 : dy;
      dispatchPointer('pointermove', s.virt, { button: -1, buttons: s.buttons, pointerId: pid, pointerType: s.pointerType });
      return;
    }

    if (d.type === 'canvas-pointerup') {
      const pid = num(d.pointerId);
      const s = pid !== null ? drags.get(pid) : null;
      if (!s) return;
      /* 最后一段位移（快速松开时可能没来得及发 move）在这里补齐，然后派发松开 */
      const dx = num(d.dx), dy = num(d.dy);
      s.virt = { x: s.virt.x + (dx === null ? 0 : dx), y: s.virt.y + (dy === null ? 0 : dy) };
      dispatchPointer('pointermove', s.virt, { button: -1, buttons: s.buttons, pointerId: pid, pointerType: s.pointerType });
      releaseDrag(pid);
      return;
    }

    if (d.type === 'canvas-dblclick') {
      /* 页面判定的双击（鼠标双击 / 触屏双击轻点）：聚焦这张卡。和原生双击同一条
         规则——刚平移过、刚捏合过的短时间内不响应（核心写的屏蔽窗口）。
         笔记区开着且正是这张卡时给右侧面板留位（aside = 面板占位宽，屏幕 px =
         面板 380 + 间距 8 + 右缘边距 24 = 412；面板是屏幕尺寸，画布按屏幕像素
         扣减取景，见 画布.js focusPage / 画布-笔记.js asideFor），
         卡和面板一起取景；笔记区没开（老页面只发 dblclick）行为和以前完全一样 */
      if (performance.now() < E.view.suppressPageDblClickUntil) return;
      const notes = window.画布笔记;
      const aside = notes && typeof notes.asideFor === 'function' ? notes.asideFor(card) : 0;
      E.focusPage(card, aside > 0 ? { aside: aside } : undefined);
      return;
    }
  });

  /* ===== 安全兜底 =====
     窗口失焦：全部收尾。父页面收到原生的鼠标按下、或 buttons === 0 的鼠标移动时还有
     鼠标指针在跟，说明页面没把上一次松开转发来：只收掉鼠标的那几根——触屏的转发
     会话不受影响（别的手指可能还按着）。原生触摸手指的抬起由核心自己处理 */
  window.addEventListener('blur', () => dropDrag());
  window.addEventListener('pointerdown', (e) => {
    if (e.isTrusted && e.pointerType === 'mouse') dropDrag((s) => s.pointerType === 'mouse');
  }, true);
  window.addEventListener('pointermove', (e) => {
    if (e.isTrusted && e.pointerType === 'mouse' && e.buttons === 0) dropDrag((s) => s.pointerType === 'mouse');
  }, true);

  /* ===== 多指手势广播 =====
     每根手指的按下事件只派发给它落在的那个文档。一根手指按在卡片滚动区上（页面桥
     交给浏览器原生滚动、没转发），另一根落在画布空白处或别的卡片里时，那张卡的
     页面桥不知道已经是多指，捏合就缺一根。父页面一发现「第二根手指」——原生的
     非主指针按下（isPrimary 为假），或转发来的非主指针按下——就给所有卡片 iframe
     广播 canvas-multitouch，页面桥把正在原生滚动的那根补发给画布 */
  function broadcastMultiTouch() {
    world.querySelectorAll('.canvas-el[id^="page-"] iframe').forEach((f) => {
      try { f.contentWindow.postMessage({ type: 'canvas-multitouch' }, '*'); } catch (err) { /* 发不出去（跨源）就跳过 */ }
    });
  }
  window.addEventListener('pointerdown', (e) => {
    if (e.isTrusted && e.pointerType === 'touch' && !e.isPrimary) broadcastMultiTouch();
  }, true);

  /* ===== Ctrl/⌘ 按着时卡片 iframe 不接收鼠标（修法 B，见文件头）=====
     keyChord = 按键所见；panHold = 这次按住修饰键开始的拖动还没结束
     （拖动中途松开 Ctrl 也保持 iframe 不接鼠标，到这次指针松开为止） */
  let keyChord = false, panHold = false;
  function applyChord() {
    const on = keyChord || panHold;
    world.classList.toggle('is-chord-pan', on);
    viewport.classList.toggle('chord', on);   /* 光标：按住 Ctrl 可抓取（画布.css） */
  }
  function isChordEvent(e) { return (e.ctrlKey || e.metaKey) && !e.altKey; }
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Control' || e.key === 'Meta') { keyChord = true; applyChord(); }
  }, true);
  window.addEventListener('keyup', (e) => {
    if (e.key === 'Control' || e.key === 'Meta') { keyChord = false; applyChord(); }
  }, true);
  window.addEventListener('blur', () => { keyChord = false; panHold = false; applyChord(); });
  window.addEventListener('pointerdown', (e) => {
    if (!e.isTrusted) return;
    if (e.pointerType === 'mouse' && e.button === 0 && isChordEvent(e)) panHold = true;   /* 只管左键：平移只有左键；右键 / 中键按下时置了位，菜单吞掉松开事件就清不掉 */
    /* 修饰键状态以真实事件为准（清掉焦点在 iframe 里按下/松开留下的残留；
       AltGr 的 ctrl+alt 不算） */
    keyChord = isChordEvent(e);
    applyChord();
  }, true);
  window.addEventListener('pointerup', (e) => {
    if (!e.isTrusted) return;
    if (panHold) { panHold = false; applyChord(); }
  }, true);
  window.addEventListener('pointercancel', (e) => {
    if (!e.isTrusted) return;
    if (panHold) { panHold = false; applyChord(); }
  }, true);
  window.addEventListener('pointermove', (e) => {
    /* 鼠标在父页面里移动时同步修饰键状态（触屏事件不带修饰键语义，不参与） */
    if (!e.isTrusted || e.pointerType !== 'mouse' || panHold) return;
    const on = isChordEvent(e);
    if (on !== keyChord) { keyChord = on; applyChord(); }
  }, true);

  /* ===== 本地服务（http 同源）打开时：替没带画布桥的页面自动注入 =====
     给 world 挂 MutationObserver 监听新增的 iframe（懒加载在卡里建 iframe），
     每个 iframe 挂 load 监听；加载完尝试读它的文档（file:// 跨源会抛异常，
     静默跳过），里面没有引用 画布桥.js 的 <script> 时往 head 里补一个，
     地址按画布文档的 baseURI 解析。页面自带画布桥的不重复注入；标注卡不注入。 */
  const bridgeUrl = new URL('资源/画布桥.js', document.baseURI).href;
  function hasBridgeScript(doc) {
    const scripts = doc.querySelectorAll('script[src]');
    for (const s of scripts) {
      if ((s.getAttribute('src') || '').indexOf('画布桥.js') !== -1) return true;
    }
    return false;
  }
  function tryInject(f) {
    let doc = null, href = '';
    try { doc = f.contentDocument; } catch (err) { return; }        /* file:// 跨源：读不到就不注入 */
    if (!doc) return;
    try { href = f.contentWindow.location.href; } catch (err) { return; }
    if (!href || href === 'about:blank') return;                    /* 占位文档不注入，等真正的加载 */
    const card = f.closest ? f.closest('.canvas-el[id^="page-"]') : null;
    if (!card || card.dataset.annot) return;                        /* 标注卡不需要交互 */
    if (hasBridgeScript(doc)) return;                               /* 页面自己带了画布桥 */
    const s = doc.createElement('script');
    s.src = bridgeUrl;
    (doc.head || doc.body || doc.documentElement).appendChild(s);
    /* 注入后页面会自己发 canvas-bridge，这里不用再做别的 */
  }
  function watchFrame(f) {
    if (watchedFrames.has(f)) return;
    watchedFrames.add(f);
    f.addEventListener('load', () => tryInject(f));
    tryInject(f);                                    /* 已经加载好的（脚本晚于它载入时）也处理一次 */
  }
  function forgetFrame(f) {
    watchedFrames.delete(f);                         /* 卸掉 iframe 时清掉为它记的状态 */
    dropDrag((s) => s.frame === f);                  /* 拖动中的 iframe 被卸掉：收尾 */
  }
  const frameObserver = new MutationObserver((muts) => {
    for (const m of muts) {
      m.addedNodes.forEach((n) => {
        if (n.nodeType !== 1) return;
        if (n.tagName === 'IFRAME') watchFrame(n);
        else if (n.querySelectorAll) n.querySelectorAll('iframe').forEach(watchFrame);
      });
      m.removedNodes.forEach((n) => {
        if (n.nodeType !== 1) return;
        if (n.tagName === 'IFRAME') forgetFrame(n);
        else if (n.querySelectorAll) n.querySelectorAll('iframe').forEach(forgetFrame);
      });
    }
  });
  frameObserver.observe(world, { childList: true, subtree: true });
  world.querySelectorAll('iframe').forEach(watchFrame);   /* 已存在的也处理一次 */
})();
