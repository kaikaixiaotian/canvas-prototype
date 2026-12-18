
/* ===== 项目目录抽屉：打开独立原型，体验完整交互 =====
   画布引擎的启动（生成目录条目）在 DOMContentLoaded 才跑（见 资源/画布.js），
   本文件要等条目生成后才能数到它们：初始化同样推迟到 DOMContentLoaded（已过则立即执行）。
   2.3.3：按钮从单独的 fixed 元素改成排在左上角一行里（.top-left-cluster，右边是「原型」
   按钮，见 清单浮窗.js）；对外给 window.画布目录 = { 开着, 开, 关 } */
(() => {
  const boot = () => {
  const launcher = document.getElementById('dirLauncher');
  const panel = document.getElementById('dirPanel');
  const backdrop = document.getElementById('dirBackdrop');
  const closeBtn = document.getElementById('dirClose');
  const search = document.getElementById('dirSearch');
  const clearBtn = document.getElementById('dirSearchClear');
  const currentBtn = document.getElementById('dirCurrent');
  const empty = document.getElementById('dirEmpty');
  const countEl = document.getElementById('dirLauncherCount');
  const items = Array.from(document.querySelectorAll('[data-dir-item]'));
  const groups = Array.from(document.querySelectorAll('[data-dir-group]'));
  let open = false;
  let lastFocus = null;

  if (!launcher || !panel) return;
  countEl.textContent = String(items.length + 1);

  function focusables() {
    return Array.from(panel.querySelectorAll('a[href], button:not([disabled]), input:not([disabled])'))
      .filter((el) => !el.hidden && el.offsetParent !== null);
  }

  function setOpen(next) {
    if (next === open) return;
    open = next;
    panel.classList.toggle('is-open', open);
    backdrop.classList.toggle('is-open', open);
    launcher.setAttribute('aria-expanded', open ? 'true' : 'false');
    panel.setAttribute('aria-hidden', open ? 'false' : 'true');

    if (open) {
      lastFocus = document.activeElement;
      search.value = '';
      filter();
      window.setTimeout(() => search.focus(), 70);
    } else {
      if (lastFocus && lastFocus.focus && document.contains(lastFocus)) lastFocus.focus();
    }
  }

  function filter() {
    const q = search.value.trim().toLowerCase();
    let visible = 0;
    items.forEach((item) => {
      const hay = (item.getAttribute('data-search') || item.textContent || '').toLowerCase();
      const hit = !q || hay.indexOf(q) !== -1;
      item.hidden = !hit;
      if (hit) visible += 1;
    });
    groups.forEach((group) => {
      const rows = Array.from(group.querySelectorAll('[data-dir-item]'));
      const any = rows.some((row) => !row.hidden);
      group.hidden = q ? !any : false;
    });
    empty.hidden = visible > 0;
    clearBtn.hidden = !q;
  }

  launcher.addEventListener('click', () => setOpen(!open));
  closeBtn.addEventListener('click', () => setOpen(false));
  backdrop.addEventListener('click', () => setOpen(false));
  currentBtn.addEventListener('click', () => setOpen(false));

  items.forEach((item) => {
    item.addEventListener('click', () => setOpen(false));
  });

  search.addEventListener('input', filter);
  clearBtn.addEventListener('click', () => {
    search.value = '';
    filter();
    search.focus();
  });

  panel.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab' || !open) return;
    const list = focusables();
    if (!list.length) return;
    const first = list[0];
    const last = list[list.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  });

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (!open) setOpen(true);
      else {
        search.focus();
        search.select();
      }
      return;
    }
    if (e.key === 'Escape' && open) {
      e.preventDefault();
      setOpen(false);
    }
  });

  /* 对外（左上角「原型」按钮用，清单浮窗.js）：开着 / 开 / 关 */
  window.画布目录 = {
    开着: () => open,
    开: () => setOpen(true),
    关: () => setOpen(false),
  };

  filter();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
