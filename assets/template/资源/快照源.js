/* ═══════════════════════════════════════════════════════════
   画布快照源：window.画布快照源。导出时按页面地址（快照键）取快照图片的字节，
   本模块不碰界面，提示一律通过 hooks.提示(文字, 是否错误) 回调交给引擎显示。
   两种来源，对每个键按「新文件（键本身 → 回退键）→ 旧包（键本身 → 回退键）」取：
   1) 新快照文件：快照/_webp/原型|标注/<页面名>[@参数].webp（截图命令带 --png 时是 .png），
      配一份 快照/快照记录.json（键 → { 指纹, 文件, 密度, 画质, 时间 }）。
      快照键里的第一个 ? 在文件名里写成 @，其余参数原样，例：
      原型/X.html?scene=a&tab=b → X@scene=a&tab=b.webp
      - http（本地服务打开）：fetch 读记录和图片，全程不用用户参与；
      - file://（双击打开）：网页读不了本地文件，要用户在「导出」的点击事件里
        同步点开一次文件夹选择框（<input type="file" webkitdirectory>，id=snapshotPicker），
        选中的文件才能读、画到画布也不污染。选过的文件夹只在这次打开期间记得。
   2) 旧快照包：快照/快照数据.js（window.CANVAS_SNAPSHOTS，data 地址），
      经典 <script src> 加载，http / file:// 都行；按需加载一次，失败不缓存可重试。
      新快照整体拿不到时「就绪」主动加载它；混合来源下等取字节发现缺了再加载。
   ═══════════════════════════════════════════════════════════ */
(() => {
  'use strict';

  const 记录文件路径 = '快照/快照记录.json';
  const 旧包文件路径 = '快照/快照数据.js';

  /* ── 运行期状态（一次页面打开期间有效） ── */
  let 记录表 = null;          // 新快照记录：http 下 fetch 来的；file:// 下从选中文件夹里读出来的
  let 文件索引 = null;         // file:// 选中文件夹后的 Map<快照键, File>
  let 已记住文件夹 = false;     // file:// 这次打开期间已经选到可用的快照文件夹
  let 旧包数据 = null;         // window.CANVAS_SNAPSHOTS（加载成功后）
  let 旧包加载中 = null;        // 旧包加载 Promise（失败清空，允许下次重试）
  let 记录加载中 = null;        // http 记录文件的加载 Promise（成功缓存）
  let 记录加载失败 = false;      // http 记录文件拿不到时置真；就绪 里重置，每次导出准备再试一次
  let 选择框 = null;           // 复用的隐藏 <input webkitdirectory>
  let 选框监听 = null;          // 上一次挂在选择框上的监听，弹出前先摘掉
  let 选择中 = null;           // 进行中的 开始选择 Promise
  const 字节缓存 = new Map();   // 快照键 → 取字节成功的 Promise（失败的不缓存）

  const 是否本地文件 = () => window.location.protocol === 'file:';
  /* 回退键：去掉参数后的页面地址 */
  const 基础键 = (键) => String(键).split('?')[0];
  const 提示 = (hooks, 文字, 是否错误) => {
    if (hooks && typeof hooks.提示 === 'function') hooks.提示(文字, 是否错误);
  };
  const 文件来源可用 = () => (是否本地文件() ? !!(文件索引 && 文件索引.size) : !!记录表);

  /* ── 快照键 ↔ 文件名 ──
     文件名里页面名不带扩展名，第一个 ? 写成 @；还原时补回扩展名（2.0 双轨：
     .html 与 .page.js 快照同名，按清单文件集合消歧，清单不在时默认 .html）。
     例：原型/X@scene=a&tab=b.webp → 原型/X.html?scene=a&tab=b */
  function 补扩展名(目录, 名) {
    if (/\.(html|page\.js)$/i.test(名)) return 名;
    const 清单 = window.画布清单;
    const 候选 = 名 + '.page.js';
    if (清单 && Array.isArray(清单.流程框)) {
      const 命中 = 清单.流程框.some((f) => (f.页面 || []).some((p) => String(p.文件 || '').split('?')[0] === 目录 + '/' + 候选));
      if (命中) return 候选;
    }
    return 名 + '.html';
  }
  function 从文件名还原键(目录, 文件名) {
    const 点 = 文件名.lastIndexOf('.');
    if (点 <= 0) return null;
    const 名 = 文件名.slice(0, 点);
    const 问 = 名.indexOf('@');
    if (问 < 0) return 目录 + '/' + 补扩展名(目录, 名);
    const 页 = 名.slice(0, 问);
    return 目录 + '/' + 补扩展名(目录, 页) + '?' + 名.slice(问 + 1);
  }

  /* 选中文件相对路径里的快照图：<…>/_webp/原型|标注/<文件名>，其它位置不认 */
  function 解析快照路径(相对路径) {
    const 段 = String(相对路径).split('/');
    const i = 段.indexOf('_webp');
    if (i < 0 || i + 2 >= 段.length) return null;
    const 目录 = 段[i + 1];
    if (目录 !== '原型' && 目录 !== '标注') return null;
    return { 目录: 目录, 文件名: 段[i + 2] };
  }

  /* ── 记录文件 ── */
  function 解析记录文本(文本) {
    if (!文本) return null;
    try {
      const 表 = JSON.parse(文本);
      return (表 && typeof 表 === 'object' && !Array.isArray(表)) ? 表 : null;
    } catch (err) { return null; }
  }

  /* http：读 快照/快照记录.json。404 或读不出来当没有新快照，不算错误。
     同一次导出流程里失败只探一次（不逐键反复 404）；下次 就绪 会重置再试 */
  function 取记录表() {
    if (记录表) return Promise.resolve(记录表);
    if (记录加载中) return 记录加载中;
    if (记录加载失败) return Promise.resolve(null);
    记录加载中 = fetch(记录文件路径, { cache: 'no-store' }).then(async (resp) => {
      const 表 = resp.ok ? 解析记录文本(await resp.text()) : null;
      if (表) 记录表 = 表;
      else 记录加载失败 = true;
      return 表;
    }).catch(() => {
      记录加载失败 = true;
      return null;
    }).then((表) => {
      记录加载中 = null;
      return 表;
    });
    return 记录加载中;
  }

  /* ── 旧快照包 ── */
  function 加载旧包() {
    if (旧包数据) return Promise.resolve(旧包数据);
    if (!旧包加载中) {
      旧包加载中 = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 旧包文件路径 + '?t=' + Date.now();
        script.onload = () => {
          const 数据 = window.CANVAS_SNAPSHOTS;
          if (数据 && 数据.pages) { 旧包数据 = 数据; resolve(数据); }
          else reject(new Error('旧包里没有页面数据'));
        };
        script.onerror = () => reject(new Error('旧包加载失败'));
        document.head.appendChild(script);
      }).catch((err) => {
        旧包加载中 = null;
        throw err;
      });
    }
    return 旧包加载中;
  }

  /* ── file://：文件夹选择 ── */
  function 建选择框() {
    if (选择框) return 选择框;
    选择框 = document.createElement('input');
    选择框.type = 'file';
    选择框.id = 'snapshotPicker';
    选择框.setAttribute('webkitdirectory', '');
    选择框.hidden = true;
    (document.body || document.documentElement).appendChild(选择框);
    return 选择框;
  }

  function 读文本(文件句) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(reader.error || new Error('读取失败'));
      reader.readAsText(文件句, 'utf-8');
    });
  }

  /* 把用户选中的文件夹整理成可用的快照来源，返回是否记住这个文件夹。
     允许为空（导出打包器选的是项目根，里面一个快照都没有也照用——交互版导出
     的快照只给打包失败的卡兜底，没有就全靠页面本身） */
  async function 应用选中的文件(文件列表, hooks, 允许为空) {
    const files = Array.from(文件列表 || []);
    const 候选 = new Map();   /* 快照键 → { webp?: File, png?: File }：截图脚本不删旧文件，同一个键两种格式可能都在 */
    let 记录文件句 = null;
    let 有旧包 = false;
    for (let i = 0; i < files.length; i++) {
      const 相对 = files[i].webkitRelativePath || files[i].name;
      const 名 = 相对.split('/').pop();
      if (名 === '快照记录.json' && !记录文件句) 记录文件句 = files[i];
      if (名 === '快照数据.js') 有旧包 = true;
      if (!/\.(webp|png)$/i.test(名)) continue;
      const 解析 = 解析快照路径(相对);
      if (!解析) continue;
      const 键 = 从文件名还原键(解析.目录, 解析.文件名);
      if (!键) continue;
      let 条目 = 候选.get(键);
      if (!条目) { 条目 = {}; 候选.set(键, 条目); }
      if (/\.png$/i.test(解析.文件名)) 条目.png = files[i];
      else 条目.webp = files[i];
    }
    if (!候选.size && !有旧包) {
      if (!允许为空) {
        提示(hooks, '这个文件夹里没有快照，请选择项目里的「快照」文件夹', true);
        return false;
      }
      return true;
    }
    /* 选中的文件里有 快照记录.json 就读出来当记录；读不到只影响 记录/生成时间 和 webp/png 的挑选，不影响取图本身 */
    let 表 = null;
    if (记录文件句) {
      const 文本 = await 读文本(记录文件句).catch(() => null);
      表 = 解析记录文本(文本);
      if (表) 记录表 = 表;
    }
    /* 每个键用哪个文件：记录里有这个键、且 文件 字段的文件名和留下的对得上 → 听记录的（http 下也是按记录取，两边结果一致）；
       记录里没有或对不上 → webp 优先，没有 webp 再用 png */
    const 索引 = new Map();
    候选.forEach((条目, 键) => {
      const 条 = 表 && 表[键];
      const 记录名 = (条 && 条.文件) ? String(条.文件).split('/').pop() : '';
      let 选 = null;
      if (记录名 && 条目.webp && 条目.webp.name === 记录名) 选 = 条目.webp;
      else if (记录名 && 条目.png && 条目.png.name === 记录名) 选 = 条目.png;
      else 选 = 条目.webp || 条目.png;
      索引.set(键, 选);
    });
    文件索引 = 索引;
    已记住文件夹 = true;
    字节缓存.clear();
    return true;
  }

  /* 引擎必须在「导出」按钮的点击事件里同步调用本方法：
     file:// 下还没选过文件夹时，这里同步 input.click() 弹出选择框，晚一步会被浏览器拦掉。
     http 下什么都不做。返回 Promise，用户选完或取消后完成。 */
  function 开始选择(hooks) {
    if (!是否本地文件()) return Promise.resolve({ 记住: false, 跳过: true });
    if (已记住文件夹) return Promise.resolve({ 记住: true });
    if (选择中) return 选择中;
    const input = 建选择框();
    /* 上一次的监听摘干净、value 置空：同一个文件夹再选一次也能触发 change */
    if (选框监听) {
      input.removeEventListener('change', 选框监听.change);
      input.removeEventListener('cancel', 选框监听.cancel);
    }
    input.value = '';
    选择中 = new Promise((resolve) => {
      let 完成 = false;
      const 收尾 = (结果) => {
        if (完成) return;
        完成 = true;
        input.removeEventListener('change', onChange);
        input.removeEventListener('cancel', onCancel);
        选框监听 = null;
        选择中 = null;
        resolve(结果);
      };
      const onChange = () => {
        应用选中的文件(input.files, hooks).then(
          (记住) => 收尾({ 记住: 记住 }),
          () => 收尾({ 记住: false })
        );
      };
      const onCancel = () => 收尾({ 记住: false });
      选框监听 = { change: onChange, cancel: onCancel };
      input.addEventListener('change', onChange);
      input.addEventListener('cancel', onCancel);
      input.click();
    });
    return 选择中;
  }

  /* ── 取字节 ── */
  /* Blob 的类型按文件头认，不信任服务器给的 Content-Type */
  async function 修正Blob(blob) {
    let 类型 = '';
    try {
      const 头 = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
      if (头.length >= 12 && 头[0] === 0x52 && 头[1] === 0x49 && 头[2] === 0x46 && 头[3] === 0x46
        && 头[8] === 0x57 && 头[9] === 0x45 && 头[10] === 0x42 && 头[11] === 0x50) 类型 = 'image/webp';
      else if (头.length >= 4 && 头[0] === 0x89 && 头[1] === 0x50 && 头[2] === 0x4e && 头[3] === 0x47) 类型 = 'image/png';
      else if (头.length >= 3 && 头[0] === 0xff && 头[1] === 0xd8 && 头[2] === 0xff) 类型 = 'image/jpeg';
    } catch (err) { /* 文件头读不出来：沿用原来的类型 */ }
    if (!类型) 类型 = blob.type || '';
    if (blob.type === 类型) return blob;
    return blob.slice(0, blob.size, 类型);
  }

  /* 按键取新快照文件的字节；拿不到返回 null（不算错误，让调用方走下一档） */
  async function 取文件Blob(键) {
    if (!键) return null;
    if (!是否本地文件()) {
      const 表 = await 取记录表();
      const 条 = 表 && 表[键];
      if (!条 || !条.文件) return null;
      try {
        const resp = await fetch(条.文件, { cache: 'no-store' });
        if (!resp.ok) return null;
        return 修正Blob(await resp.blob());
      } catch (err) { return null; }
    }
    const f = 文件索引 && 文件索引.get(键);
    if (!f) return null;
    return 修正Blob(f);
  }

  /* 旧包里按传入的键精确找；没加载过会在这里按需加载，加载失败当没有。
     不在这里做基础键回退——回退交给 取字节 的候选循环，exact 标记才准确 */
  async function 取旧包页(键) {
    let 数据 = null;
    try { 数据 = await 加载旧包(); } catch (err) { return null; }
    const pages = 数据 && 数据.pages;
    if (!pages || !键) return null;
    return pages[键] || null;
  }

  /* 取值顺序：新文件（键本身 → 回退键）→ 旧包（键本身 → 回退键）→ reject(new Error(键)) */
  async function 取字节实现(键, 回退键) {
    const 候选 = [];
    if (键) 候选.push({ 键: 键, exact: true });
    if (回退键 && 回退键 !== 键) 候选.push({ 键: 回退键, exact: false });
    for (let i = 0; i < 候选.length; i++) {
      const blob = await 取文件Blob(候选[i].键).catch(() => null);
      if (blob) return { blob: blob, exact: 候选[i].exact, 来源: 'files' };
    }
    for (let i = 0; i < 候选.length; i++) {
      const 页 = await 取旧包页(候选[i].键);
      if (页 && 页.src) return { blob: data地址转Blob(页.src), exact: 候选[i].exact, 来源: 'legacy' };
    }
    throw new Error(键);
  }

  /* 成功结果按 Promise 缓存；失败的从缓存里摘掉，下次重取 */
  function 取字节(键, 回退键) {
    if (!键) return Promise.reject(new Error(键));
    if (字节缓存.has(键)) return 字节缓存.get(键);
    const p = 取字节实现(键, 回退键).catch((err) => {
      字节缓存.delete(键);
      throw err;
    });
    字节缓存.set(键, p);
    return p;
  }

  /* 旧包的 data 地址转 Blob；MIME 按地址里写的原样用 */
  function data地址转Blob(src) {
    const m = /^data:([^;,]*)(;base64)?,/.exec(src);
    const 类型 = (m && m[1]) || 'image/png';
    const 数据 = m ? src.slice(m[0].length) : String(src);
    const 二进制 = atob(数据);
    const 字节 = new Uint8Array(二进制.length);
    for (let i = 0; i < 二进制.length; i++) 字节[i] = 二进制.charCodeAt(i);
    return new Blob([字节], { type: 类型 });
  }

  /* 字节转 base64：分块拼二进制串，避免 String.fromCharCode.apply 一次塞太多参数 */
  function 字节转base64(字节) {
    let 文本 = '';
    const 块 = 0x8000;
    for (let i = 0; i < 字节.length; i += 块) {
      文本 += String.fromCharCode.apply(null, 字节.subarray(i, Math.min(i + 块, 字节.length)));
    }
    return btoa(文本);
  }

  /* 给导出 HTML 内嵌用：字节转 base64 拼成 data 地址，MIME 用文件头修正后的类型 */
  async function 取数据地址(键, 回退键) {
    const 结果 = await 取字节(键, 回退键);
    const 字节 = new Uint8Array(await 结果.blob.arrayBuffer());
    return {
      dataUrl: 'data:' + (结果.blob.type || 'application/octet-stream') + ';base64,' + 字节转base64(字节),
      exact: 结果.exact,
      来源: 结果.来源,
    };
  }

  /* ── 就绪与查询 ── */
  /* 把来源准备好，返回 { 来源: 'files'|'legacy'|'none', 生成时间 }。
     只有新快照整体拿不到时才主动加载旧包；混合来源下旧包等取字节发现缺了再加载 */
  async function 就绪(hooks) {
    记录加载失败 = false;   /* 每次导出准备都给记录文件一次重试机会 */
    let 来源 = 'none';
    if (是否本地文件()) {
      来源 = (文件索引 && 文件索引.size) ? 'files'
        : ((await 加载旧包().catch(() => null)) ? 'legacy' : 'none');
    } else if (await 取记录表()) {
      来源 = 'files';
    } else {
      来源 = (await 加载旧包().catch(() => null)) ? 'legacy' : 'none';
    }
    return { 来源: 来源, 生成时间: 计算生成时间() };
  }

  /* 记录里最大的 时间；只有旧包时用旧包 generatedAt；都没有返回空字符串 */
  function 计算生成时间() {
    let 最新 = '';
    const 表 = 文件来源可用() ? 记录表 : null;
    if (表) {
      Object.keys(表).forEach((键) => {
        const t = 表[键] && 表[键].时间;
        if (typeof t === 'string' && t > 最新) 最新 = t;
      });
    }
    if (!最新 && 旧包数据 && 旧包数据.generatedAt) return String(旧包数据.generatedAt);
    return 最新;
  }

  /* 同步判断（就绪之后调用）。混合来源下：键只在还没加载的旧包里时返回 false，
     引擎应当直接调 取字节 并处理 reject */
  function 有(键) {
    if (!键) return false;
    const 基 = 基础键(键);
    if (!是否本地文件()) {
      if (记录表 && (记录表[键] || 记录表[基])) return true;
    } else if (文件索引 && (文件索引.has(键) || 文件索引.has(基))) {
      return true;
    }
    return !!(旧包数据 && 旧包数据.pages && (旧包数据.pages[键] || 旧包数据.pages[基]));
  }

  /* 键的快照记录；没有返回 null */
  function 记录(键) {
    const 条 = (记录表 && 键) ? (记录表[键] || 记录表[基础键(键)]) : null;
    if (!条) return null;
    return { 指纹: 条.指纹, 时间: 条.时间, 密度: 条.密度, 画质: 条.画质 };
  }

  /* 当前可用的快照数量：文件 = 新快照（http 按记录条数，file:// 按选到的文件数），旧包 = 快照数据.js 的页数 */
  function 张数() {
    const 文件数 = 是否本地文件()
      ? (文件索引 ? 文件索引.size : 0)
      : (记录表 ? Object.keys(记录表).length : 0);
    return {
      文件: 文件数,
      旧包: (旧包数据 && 旧包数据.pages) ? Object.keys(旧包数据.pages).length : 0,
    };
  }

  /* 交互版导出用的入口：把「项目根文件夹」里选中的文件整理成快照来源
     （快照/ 在根下面，解析快照路径 按 _webp 段认位置，与选快照文件夹同一套逻辑）。
     允许根里没有快照：交互版导出的快照只给打包失败的卡兜底 */
  function 用根文件夹(文件列表) {
    return 应用选中的文件(文件列表, null, true);
  }

  window.画布快照源 = {
    版本: 1,
    是否本地文件: 是否本地文件,
    开始选择: 开始选择,
    用根文件夹: 用根文件夹,
    就绪: 就绪,
    有: 有,
    取字节: 取字节,
    取数据地址: 取数据地址,
    记录: 记录,
    张数: 张数,
  };
})();
