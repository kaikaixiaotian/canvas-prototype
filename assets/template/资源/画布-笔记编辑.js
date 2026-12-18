/* ═══════════════════════════════════════════════════════════
   画布引擎 · 笔记编辑（画布侧）：面板正文区的整篇所见即所得装载和自动保存
   （重构方案第 3 节：面板打开就是排好版的笔记，能编辑时点哪里光标就在哪里、
   直接打字；没有编辑框、没有蓝框、没有「提交后重绘」。「段级就地编辑」的
   单元切分 / 提交 / 重绘 / 度量折算那一套已随第 4 步撤掉，见 方案 5.10）。
   LOCALIZE: instantiating agent MUST translate every value in
   NOTES_STRINGS（文案集中在 画布-笔记.js 的 NOTES_STRINGS，这里经
   window.画布笔记.NOTES_STRINGS 取用）to the user's conversation
   language. Machine fields (id/class/data-*) remain English.
   依赖：画布-笔记.js（window.画布笔记：state / geometryOf / refreshPanel /
   刷新卡片数据 / NOTES_STRINGS / isPanelTarget / 面板钩子 渲染前 / 面板已渲染）、
   笔记渲染.js（window.笔记渲染：不能编辑时的只读正文同一套排版）、
   笔记编辑器.js（window.笔记编辑器：Milkdown 的加载 / 创建，界面层）、
   笔记适配.js（window.笔记适配：编辑器创建时被 笔记编辑器.js 间接用到）、
   本地服务的 /api/notes/save 和 /api/notes/attachment（约定第 2 节）。
   加载顺序：在 画布-笔记.js 之后、笔记编辑器.js 之前（编辑器只在能编辑时
   才 加载()/创建()；加载失败退回只读渲染并在面板脚部提示一句）。

   ▍正文是唯一的事实（方案 5.5，不变）
   模块变量 正文 = 整篇 Markdown 源码（进入面板时从清单 / 草稿取）。编辑器
   直接持有整篇文档：进面板 = 设值(正文)；编辑器回调变更 = 正文 = 实例.取值()
   （去掉末尾常驻空段落的产物，见下）→ 草稿 → 0.6 秒防抖保存。不再有单元
   切片、提交拼接、回车拆段——那些是 Milkdown 内核的事。
   编辑器实例只建一个，跨层复用：换一层笔记 = 换一篇文档（设值），不销毁。
   「没动过就一个字节都不动」由 Milkdown 的保留原文（preserveSource）保证：
   没改时 取值() 逐字节等于载入的源码，变更回调里的等值判断把它拦下，不发保存。

   ▍末尾空段落
   文档末尾常驻一个空段落方便接着写（kit 的 trailing 插件）。它不进文件：
   变更回调里把序列化产物末尾的空行去掉（动过的正文才需要——没动过时取值
   逐字节等于源码，等值判断先拦住，不画蛇添足）。文件末尾格式以 笔记库.js
   的归一为准（正文 trim 后写文件，末尾一个换行由文件格式负责）。

   ▍自动保存 / 草稿 / 状态（方案 5.5，和 2.x 的保存链逐字节同一条）
   编辑中的任何变更 → 正文 → 草稿 → 600ms 防抖自动保存；串行 + 竞态保护 +
   失败指数退避（1s、2s…上限 30s），下一次输入照常立刻存；页面隐藏 / 关闭
   keepalive 补发。状态文字（头部）：保存中… / 已保存 HH:MM / 保存失败：本地
   服务已停止… / 有未保存的修改；没有要存的东西不显示。清空（头部按钮两段
   确认）= 正文设成空、立刻保存、设值('') 并聚焦。还有草稿时 beforeunload 提醒。
   Ctrl+S 立即保存（焦点在编辑器里时由这里的捕获监听拦）。

   ▍装载流程（画布-笔记.js 的 renderPanel 经 渲染前 钩子走这里）
   渲染前(card, key, sel)：
   · 同一层且编辑器在位 → 返回 true（正文不重建，保住光标 / 滚动 / 输入法）。
   · 能编辑 → panelBody 里只放编辑器挂载点，返回 true（编辑器异步就位后
     设值；期间显示「正在加载编辑器…」）。加载失败置 编辑器不可用 并触发
     重渲染 → 走只读装载 + 脚部提示一句。
   · 不能编辑（file: / 线上预览 / 触屏）→ 返回 false，renderPanel 用
     笔记渲染.js 渲染只读正文（同一套排版）。
   取正文() 给 renderPanel 的只读路径用：含没存成功的草稿。

   ▍Esc 的两段式（现有机制，方案 3.2）
   编辑器弹层开着 → 先关弹层（实例.弹层开着() / 关弹层()——本步是占位接口，
   恒 false / 空操作，选中气泡、插入菜单、链接浮层的界面在下一步填）；
   否则焦点在编辑器里时第一发 Esc = 编辑器失焦、面板留着（拦下，不给页面
   发 up），再按一次走画布原有的退层。输入法组词中的按键一律不接管。
   焦点在编辑器（或弹层）里时，画布的全局按键由 body 冒泡拦截器挡住（不变）。

   ▍粘贴上传（约定第 4 节，复用现成流程）
   图片 / 片段的识别在 笔记编辑器.js（内核的 handlePaste）；这里只管上传：
   图片 → /api/notes/attachment → 实例.插入图片(文件)；HTML 片段 → 存附件 →
   实例.插入片段(文件)。失败在头部状态文字说一句。
   ═══════════════════════════════════════════════════════════ */
(() => {
  const NB = window.画布笔记;
  const E = window.画布引擎;
  if (!NB || !E) return;
  const NOTES = NB.NOTES_STRINGS || {};

  const AUTOSAVE_MS = 600;
  const CLEAR_CONFIRM_MS = 3000;
  const 编辑选择器 = '.note-edit-mount, [data-note-editor-popup]';

  let panelBody = null, mountEl = null, saveStateEl = null, clearBtn = null;
  let 正文 = '';                     /* 编辑会话里的事实（面板打开时从清单 / 草稿取） */
  let 当前 = null;                    /* 当前选中层：{ card, pageName, key, name, path } | null */
  let instance = null;               /* 编辑器实例（只建一个，跨层复用） */
  let editorPromise = null;          /* 确保编辑器只创建一次（失败可重试） */
  let 装载序 = 0;                     /* 异步装载的序号：期间切层 / 关面板就作废 */
  let 编辑器不可用 = false;           /* 加载失败：本层退回只读渲染 + 脚部提示，下次换层重试 */
  let saving = false;
  let pendingSave = 0;
  let saveRetryDelay = 0;            /* 保存失败后的指数退避（1s、2s…上限 30s；成功清零） */
  let clearArmed = false, clearTimer = 0;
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
  function 线上() { return !!(window.画布本地服务 && window.画布本地服务.线上); }
  /* 带令牌的请求（资源/服务客户端.js 的 画布服务.请求）：服务重启过、页面里注入的令牌作废时，
     它自己取新令牌（GET /api/canvas-token）重发一遍，用户看不到「保存失败」；没有这个对象
     （老版本的服务客户端）退回普通 fetch */
  function 服务请求(地址, 选项) {
    const svc = window.画布服务;
    return svc && typeof svc.请求 === 'function' ? svc.请求(地址, 选项) : fetch(地址, 选项);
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
  /* 末尾常驻空段落的产物不进文件：序列化产物末尾的空行去掉（和 2.x 保存前
     整理的尾行为一致——首尾去空行；这里只管尾）。 */
  function 去尾空行(源码) {
    const lines = String(源码 || '').replace(/\r\n?/g, '\n').split('\n');
    while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
    return lines.join('\n');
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

  /* ===== 编辑器实例只建一个 ===== */
  function 实例在位() { return !!instance; }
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
        可编辑: canEdit,
        嵌入地址: 嵌入地址,
        嵌入尺寸: 嵌入尺寸,
        图片地址: 解析地址,
        提示: 状态,
        粘贴: 粘贴,
      })).then((inst) => {
        instance = inst;
        return true;
      }).catch((err) => {
        editorPromise = null;
        console.error("[EDLOADFAIL]", err && (err.stack || err.message || err));
        return false;
      });
    }
    return editorPromise;
  }
  /* 片段块 / 页面嵌入的 iframe 地址。x-html：解析成 笔记/_附件/…；
     x-page：只认项目里的页面（方案 5.9 / 5.11）——路径要在 页面索引.js 里，可以带
     ?scene=状态；外链、javascript:、带 .. 的路径一律不给地址，适配层就不加载。
     标题条、放大浮窗等界面在第 6 步做 */
  function 嵌入地址(node) {
    const v = String((node && node.attrs && node.attrs.value) || '');
    if (node && node.attrs && node.attrs.kind === 'page') return 页面嵌入地址(v, window.页面索引);
    return 解析地址(v);
  }
  function 页面嵌入地址(v, 索引) {
    const s = String(v || '').trim();
    const m = s.match(/^([^?#]+)(\?scene=[^&]*)?$/);
    if (!m) return '';
    const 页面 = (索引 && 索引.页面) || {};
    return Object.prototype.hasOwnProperty.call(页面, m[1]) ? s : '';
  }
  /* 页面嵌入块的页面尺寸（笔记里把整页缩小显示用）：取页面索引里的宽、高，取不到给 1440×900 */
  function 嵌入尺寸(node) {
    const s = String((node && node.attrs && node.attrs.value) || '').trim();
    const m = s.match(/^([^?#]+)/);
    const 页面 = (window.页面索引 && window.页面索引.页面) || {};
    const 条 = m && Object.prototype.hasOwnProperty.call(页面, m[1]) ? 页面[m[1]] : null;
    return { 宽: 条 && 条.宽 > 0 ? 条.宽 : 1440, 高: 条 && 条.高 > 0 ? 条.高 : 900 };
  }
  /* 进面板（或换层）：编辑器就位后整篇设值。异步装载用序号防串台 */
  async function 装载编辑器() {
    装载序 += 1;
    const 序 = 装载序;
    if (!panelBody) return;
    if (实例在位()) {
      panelBody.replaceChildren(mountEl);
      instance.设值(正文);
      同步头部();
      return;
    }
    panelBody.innerHTML = '<div class="note-editor-loading">' + esc(NOTES.editorLoading || '正在加载编辑器…') + '</div>';
    const ok = await 确保编辑器();
    if (序 !== 装载序) return;                 /* 期间切了层 / 关了面板 */
    if (!ok || !instance) {
      编辑器不可用 = true;
      if (typeof NB.refreshPanel === 'function') NB.refreshPanel();   /* 退回只读装载 + 脚部提示 */
      return;
    }
    panelBody.replaceChildren(mountEl);
    instance.设值(正文);
    同步头部();
  }

  /* ===== 编辑器回调：正文 = 实例.取值() → 草稿 → 防抖保存 ===== */
  function onEditorChange(源码) {
    if (!当前) return;
    const md = String(源码 == null ? '' : 源码);
    if (md === 正文) return;                   /* 程序化设值 / 没动：不发保存 */
    /* 输入法组词中的中间态不进草稿：内核在组词期间会把组词串实时读进文档，
       上屏（或取消）还会再来一次变更，以那一次为准（方案交互用例 23） */
    if (instance && instance.视图 && instance.视图.composing) return;
    正文 = 去尾空行(md);                        /* 末尾常驻空段落不进文件 */
    const k = dk(当前.card, 当前.key);
    if (正文 !== savedBody(当前.card, 当前.key)) drafts.set(k, { 正文: 正文, 名称: 当前.name, 路径: 当前.path });
    else drafts.delete(k);
    同步头部();
    scheduleSave();
  }
  function scheduleSave(delay) {
    if (!drafts.size) return;
    if (pendingSave) clearTimeout(pendingSave);
    pendingSave = setTimeout(() => {
      pendingSave = 0;
      if (saving) { scheduleSave(delay || AUTOSAVE_MS); return; }   /* 上一发还在途：再等一轮 */
      保存();
    }, delay || AUTOSAVE_MS);
  }

  /* ===== 保存链（和 2.x 逐字节同一条：串行 + 竞态保护 + 指数退避）===== */
  let saveChain = Promise.resolve();
  function 保存(选项) {
    const run = saveChain.catch(() => { });
    saveChain = run.then(() => doSaveNow(选项 || {}));
    return saveChain;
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
      const res = await 服务请求('/api/notes/save', {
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
      /* 清单浮窗（清单浮窗.js）听着：清单换了，它开着重画一遍（摘要、条数跟着变） */
      window.dispatchEvent(new CustomEvent('canvas:notesaved', { detail: { card: st.card, key: st.key } }));
      if (是当前层(st)) {
        const t = new Date();
        const hh = String(t.getHours()).padStart(2, '0'), mm = String(t.getMinutes()).padStart(2, '0');
        状态((NOTES.saveStateSaved || '已保存 {时间}').split('{时间}').join(hh + ':' + mm));
      }
    } catch (err) {
      saveRetryDelay = saveRetryDelay ? Math.min(saveRetryDelay * 2, 30000) : 1000;
      /* 线上没有「本地服务」这一说：文案分开（2.3.3）。令牌作废的那种失败（服务重启过）
         服务请求 里已经取新令牌重试过了，走到这里的是服务真的联系不上 */
      if (是当前层(st)) 状态(线上() ? (NOTES.saveStateFailOnline || '保存失败：和服务失去联系，内容留在草稿里，恢复后自动重试')
        : (NOTES.saveStateFail || '保存失败：本地服务已停止，内容留在草稿里'));
    } finally {
      saving = false;
      同步头部();
      if (drafts.has(dk(st.card, st.key)) && 正文 !== savedBody(st.card, st.key)) scheduleSave(saveRetryDelay);
    }
  }

  /* ===== 清空（两段确认）：正文设成空、立刻保存、设值('') 并聚焦 ===== */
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
    正文 = '';
    /* 清空先记成草稿再存。面板渲染取的是「草稿优先」的实时正文，保存是异步的——
       这里直接删草稿的话，紧接着的重绘又把清单里旧的内容取回来设值，看着像
       没清掉，旧正文还会跟着下一次保存回来 */
    const k = dk(当前.card, 当前.key);
    if (savedBody(当前.card, 当前.key)) drafts.set(k, { 正文: '', 名称: 当前.name, 路径: 当前.path });
    else drafts.delete(k);
    保存({ 目标: { card: 当前.card, pageName: 当前.pageName, key: 当前.key, name: 当前.name, path: 当前.path }, 正文: '' });
    /* 同层重绘不重建正文（渲染前 返回 true），编辑器保持——直接设值成空并聚焦 */
    if (instance) {
      instance.设值('');
      instance.聚焦();
    }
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

  /* ===== 解析地址 / 粘贴上传（约定第 4 节，流程原样）===== */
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
    const res = await 服务请求('/api/notes/attachment', {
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
  /* 识别在 笔记编辑器.js（内核 handlePaste），这里只管上传和插回 */
  async function 粘贴(载荷, 实例) {
    if (!载荷 || (!Array.isArray(载荷.图片) && typeof 载荷.片段 !== 'string')) return false;
    try {
      let 有货 = false;
      if (Array.isArray(载荷.图片)) {
        for (const f of 载荷.图片) {
          const 类型 = imageTypeOf(f);
          if (!类型) { 状态(NOTES.pasteBadImage || '不支持的图片类型。'); return true; }
          状态(NOTES.editorUploading || '正在上传附件…');
          const r = await 上传附件(类型, await fileBase64(f));
          if (实例 && typeof 实例.插入图片 === 'function') 实例.插入图片(r.文件);
          有货 = true;
        }
      }
      if (typeof 载荷.片段 === 'string' && 载荷.片段.trim()) {
        状态(NOTES.editorUploading || '正在上传附件…');
        const r = await 上传附件('html', textBase64(载荷.片段));
        if (实例 && typeof 实例.插入片段 === 'function') 实例.插入片段(r.文件);
        有货 = true;
      }
      if (!有货) return true;
      状态('');
      return true;
    } catch (err) {
      状态((NOTES.pasteFail || '粘贴处理失败：{原因}').split('{原因}').join(String((err && err.message) || err)));
      return true;    /* 已接管：别让编辑器把原内容再塞一遍 */
    }
  }

  /* ===== 面板钩子（画布-笔记.js 调）===== */
  /* renderPanel 重建正文之前：同层且编辑器在位 → true（不重建，保住光标 / 滚动 /
     输入法）；能编辑 → 装载编辑器（异步设值）并 true；不能编辑 / 编辑器不可用 →
     false（renderPanel 用 笔记渲染.js 渲染只读正文） */
  function 渲染前(card, key, sel) {
    const pageName = pageNameOf(card);
    const cardSrc = cardSrcOf(card);
    const 同层 = !!(当前 && 当前.card === card && 当前.key === key && cardSrcOf(当前.card) === cardSrc);
    if (同层 && 实例在位()) {
      /* 同一层：名称 / 路径可能更新，正文和文档不动（重建会丢光标 / 打断输入法） */
      当前.name = sel && sel.name ? sel.name : 当前.name;
      当前.path = sel && sel.path ? sel.path : 当前.path;
      return true;
    }
    /* 只在同层重渲染（编辑器加载失败后的退回重绘）时不重置标记，否则会无限重试；
       真正换层才给一次重试机会 */
    if (!同层) {
      编辑器不可用 = false;
      /* 换层：旧层还有没落盘的草稿就立刻补发（防抖还没到就切走了）——目标钉在
         旧层，不受下面的换层影响。内核读回键入内容有两层延迟：ProseMirror 的
         DOM 观察器（下一个事件循环）和 Milkdown 监听的 200ms 防抖，renderPanel
         同步跑到这里时草稿可能都还没建——两层都同步冲掉再补发；最后再推迟一拍
         兜底一次（重复保存有「内容没变就不发请求」挡着） */
      if (instance && instance.视图 && instance.视图.domObserver && typeof instance.视图.domObserver.flush === 'function') {
        try { instance.视图.domObserver.flush(); } catch (err) { /* 不可用就算了 */ }
      }
      if (instance && instance.编辑器 && window.MilkdownKit && window.MilkdownKit.listener && window.MilkdownKit.listener.listenerCtx) {
        try { instance.编辑器.ctx.get(window.MilkdownKit.listener.listenerCtx).flush(); } catch (err) { /* 不可用就算了 */ }
      }
      const 旧目标 = 当前 ? { card: 当前.card, pageName: 当前.pageName, key: 当前.key, name: 当前.name, path: 当前.path } : null;
      const 补一发 = () => {
        if (!旧目标 || !drafts.has(dk(旧目标.card, 旧目标.key))) return;
        const d0 = drafts.get(dk(旧目标.card, 旧目标.key));
        保存({ 目标: 旧目标, 正文: String(d0.正文 || '') });
      };
      补一发();
      setTimeout(补一发, 80);
    }
    /* 更新当前层，再取正文（当前正文 需要 当前 已就位，首次渲染时正文才会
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
    if (canEdit() && !编辑器不可用) {
      装载编辑器();
      return true;
    }
    return false;
  }
  function 当前正文() {
    if (!当前) return '';
    const d = drafts.get(dk(当前.card, 当前.key));
    if (d) return String(d.正文 || '');
    return savedBody(当前.card, 当前.key);
  }
  /* renderPanel 每次：头部（清空可见性 / 状态文字）同步 + 编辑器加载失败的脚部
     提示。有草稿（没存成功的内容）就显示「有未保存的修改」；保存流程进行中
     状态归保存链管 */
  function 面板已渲染() {
    同步头部();
    if (编辑器不可用 && 当前 && canEdit()) {
      const foot = panelEl && panelEl.querySelector('.note-panel-foot');
      if (foot && !foot.querySelector('.note-panel-editorfail')) {
        foot.insertAdjacentHTML('beforeend', '<p class="note-panel-editorfail">' + esc(NOTES.editorLoadFail || '编辑器没有加载起来。') + '</p>');
      }
    }
    if (!saving) {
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
  const panelEl = document.getElementById('notePanel');
  /* 编辑器挂载点：创建一次，装载编辑器 时放进 panelBody（replaceChildren，
     没有单元挂载 / 存放处了） */
  mountEl = document.createElement('div');
  mountEl.className = 'note-edit-mount';

  /* Esc（捕获阶段）：编辑器弹层开着 → 先关弹层（本步是占位接口，见文件头）；
     否则焦点在编辑器里时第一发 Esc = 编辑器失焦、面板留着（不给页面发 up），
     再按一次走画布原有的退层。输入法组词中一律不接管 */
  document.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if (e.key === 'Escape' && instance) {
      if (typeof instance.弹层开着 === 'function' && instance.弹层开着()) {
        e.preventDefault();
        e.stopPropagation();
        if (typeof instance.关弹层 === 'function') instance.关弹层();
        return;
      }
      const t = document.activeElement;
      if (t instanceof Element && mountEl.contains(t)) {
        e.preventDefault();
        e.stopPropagation();
        instance.失焦();
        return;
      }
    }
    const t = e.target;
    if (!(t instanceof Element) || !t.closest(编辑选择器)) return;
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key === 's' || e.key === 'S')) {
      e.preventDefault();
      保存();
    }
  }, true);
  /* 焦点在编辑器（或弹层）里时，画布的全局按键在 document 冒泡阶段由 body 拦截
     （挂在 body：必然先于 document 上的监听）；焦点不在编辑器里时画布按键不变 */
  (document.body || document.documentElement).addEventListener('keydown', (e) => {
    const t = e.target;
    if (!(t instanceof Element) || !t.closest(编辑选择器)) return;
    e.stopPropagation();
  });
  /* 挂在 body 下的编辑器弹层：普通滚轮留给弹层；Ctrl/⌘+滚轮不拦，照旧缩放画布。
     面板内的滚轮完全不拦（isPanelTarget），缩放走 选中失效 → 面板隐藏 */
  document.addEventListener('wheel', (e) => {
    const t = e.target;
    if (!(t instanceof Element) || !t.closest('[data-note-editor-popup]')) return;
    e.stopPropagation();
  }, true);

  /* ===== 对外（画布-笔记.js 调的钩子 + 测试查询）===== */
  window.画布笔记编辑 = {
    /* renderPanel 重建正文之前的装载守卫：见 渲染前 的说明 */
    渲染前: 渲染前,
    /* renderPanel 渲染只读正文用的正文：这里给出实时正文（含还没存成功的草稿）。
       面板原来直接读清单里已保存的正文——保存是异步的，重绘时读到的可能是旧的 */
    取正文: 当前正文,
    /* 能不能编辑（file: / 预览 / 触屏 = 不能） */
    可编辑: canEdit,
    /* renderPanel 每次：头部同步 + 加载失败的脚部提示 */
    面板已渲染: 面板已渲染,
    /* cancel（取消选中）：变更早已实时进草稿、防抖保存照走，这里没有要提交的
       单元了（旧实现的「提交并收起」） */
    选中失效() { },
    /* 测试 / 调试用只读取法 */
    调试实例() { return instance || null; },
    调试草稿数() { return drafts.size; },
    调试正文() { return 正文; },
    调试页面嵌入地址(地址, 索引) { return 页面嵌入地址(地址, 索引); },
  };
})();
