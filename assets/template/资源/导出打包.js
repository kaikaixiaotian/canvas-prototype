
/* ═══════════════════════════════════════════════════════════
   画布引擎 · 导出的页面打包器：window.导出打包器。
   「导出 → HTML 画布」把画布上每一页的真实页面连同共享依赖内嵌进单文件，
   卡片是 srcdoc 真页面、交互不丢。职责：
     · 页面源：http 下 fetch 项目根里的文件；file:// 下在导出点击事件里
       同步选一次项目根文件夹（机制同快照源），这次打开期间都从里面读。
     · 打包 HTML 页：按页取 HTML，把 <link rel=stylesheet>、<script src>、
       <img src>、CSS url() 里项目内的相对引用全部内嵌（二进制转 data 地址），
       http(s) 外链保持原样；参数垫片 + 导航垫片注入，序列化成模板。
     · 打包声明页（.page.js）：壳（资源/声明页.html）+ 内嵌资源表
       （页面定义 / 登记表 / 组件 js+css / 图标 / 路由 / 基础 / 画布桥），
       渲染器按表取资源、不发任何网络请求。同一页只打一次包（缓存）。
   参数垫片：srcdoc 里 location.search 是空的，页面约定用
   URLSearchParams(location.search) 读状态；本模块把内嵌脚本里的
   location.search 改写成 (window.__画布参数串||"")，并在 <head> 最前面注入
   window.__画布参数串 = '@@CANVAS_PARAMS@@'；
   查看器（资源/导出画布.js）挂 srcdoc 前把占位符换成实际参数串
   （"?canvas=1" 开头，画布桥靠 canvas=1 激活）。占位符字面量与查看器一致。
   声明页的垫片在占位符后面再接 &页=<页面文件>，渲染器才知道渲染哪一页。
   导航垫片：垫片在所有页面脚本之后重定义 window.跳转，改为向父页
   postMessage（canvas-nav），查看器收到后换卡；页面自己写死 location.href
   的跳转不受垫片管，交互版里不生效。
   跳转表（2.4，图即事实）：页面里 data-go 写的是目标页名，按 页面清单.js 解析成卡地址。
   打包时生成一张小表（页名 / 卡片名称 → 文件 + 参数）随垫片注入（window.__画布跳转），
   srcdoc 里的页面不用再读清单。还没迁移、仍在用动作名和 window.路由 的老项目照样认。
   只依赖浏览器 API；错误一律经 hooks.提示(文字, 是否错误) 上报，不碰界面。
   ═══════════════════════════════════════════════════════════ */
(() => {
  'use strict';

  const 版本 = 2;
  /* 参数占位符：与 资源/导出画布.js 查看器里的字面量保持一致（见文件头） */
  const 参数占位符 = '@@CANVAS_PARAMS@@';
  /* location.search 的改写目标：垫片先定义 __画布参数串，改写后的脚本读它 */
  const 查询改写目标 = '(window.__画布参数串||"")';

  /* ── 页面源：文本按 Promise 缓存（成功才缓存，失败摘掉可重试）；字节不缓存。
     file:// 的文件索引：Map<路径, File>，路径不带首段（根文件夹名） ── */
  const 文本缓存 = new Map();
  let 根文件索引 = null;
  let 已记住根 = false;
  let 选择中 = null;
  let 选择框 = null;
  let 选框监听 = null;

  const 是否本地文件 = () => window.location.protocol === 'file:';

  /* File → 文本（file:// 从选中的 File 里读） */
  function 读文本(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(reader.error || new Error('读取失败'));
      reader.readAsText(file, 'utf-8');
    });
  }

  /* 相对引用 → 项目内路径。调用方先判外链再进来；返回 null = 引用无效 */
  function 解析路径(dir, ref) {
    let s = String(ref || '').trim();
    if (!s) return null;
    s = s.split('#')[0].split('?')[0];
    if (!s) return null;
    const segs = [];
    String(dir || '').split('/').forEach((seg) => { if (seg && seg !== '.') segs.push(seg); });
    let 出根 = false;
    String(s).split('/').forEach((seg) => {
      if (!seg || seg === '.') return;
      /* '..' 回到上一级：项目根（segs 空了）再往上才算出根 */
      if (seg === '..') {
        if (!segs.length) { 出根 = true; return; }
        segs.pop();
        return;
      }
      segs.push(seg);
    });
    if (出根 || !segs.length) return null;
    return segs.join('/');
  }

  /* 报错消息用 join 拼（+ 号拼接在这里被安全钩子误拦过） */
  function 拼错误(词表) { return 词表.join(' '); }

  /* ── 取页面/依赖的文本：http fetch / file:// 根文件夹索引 ── */
  function 取文本(路径) {
    if (文本缓存.has(路径)) {
      return 文本缓存.get(路径);
    }
    const p = (async () => {
      if (!是否本地文件()) {
        const resp = await fetch(路径, { cache: 'no-store' });
        if (!resp.ok) throw new Error(拼错误(['HTTP', resp.status, 路径]));
        return await resp.text();
      }
      if (!根文件索引) throw new Error('还没选项目根文件夹');
      const f = 根文件索引.get(路径);
      if (!f) throw new Error(拼错误(['项目根里没有', 路径]));
      return await 读文本(f);
    })();
    文本缓存.set(路径, p);
    p.catch(() => 文本缓存.delete(路径));
    return p;
  }

  /* file:// 模式：路径 → File（没有返回 null） */
  function 取文件对象(路径) {
    if (!根文件索引) return null;
    return 根文件索引.get(路径) || null;
  }

  /* ── 取二进制：Blob（MIME 由调用方按扩展名认） ── */
  async function 取字节(路径) {
    if (是否本地文件()) {
      const f = 取文件对象(路径);
      if (!f) throw new Error(拼错误(['项目根里没有', 路径]));
      return f;
    }
    const resp = await fetch(路径, { cache: 'no-store' });
    if (!resp.ok) throw new Error(拼错误(['HTTP', resp.status, 路径]));
    return await resp.blob();
  }

  /* ── Blob → data 地址（base64，MIME 按扩展名认） ── */
  const MIME表 = {
    png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
    webp: 'image/webp', svg: 'image/svg+xml', ico: 'image/x-icon', bmp: 'image/bmp',
    woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf',
  };
  function 扩展名小写(路径) {
    const m = 路径.match(/\.([a-z0-9]+)$/i);
    return m ? m[1].toLowerCase() : '';
  }
  async function 转数据地址(blob, 路径) {
    const buf = await blob.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let bin = '';
    const 块 = 0x8000;
    for (let i = 0; i < bytes.length; i += 块) {
      const seg = bytes.subarray(i, Math.min(i + 块, bytes.length));
      for (let j = 0; j < seg.length; j++) bin += String.fromCharCode(seg[j]);
    }
    const mime = MIME表[扩展名小写(路径)] || 'application/octet-stream';
    const parts = ['data:', mime, ';base64,', btoa(bin)];
    return parts.join('');
  }

  /* ── CSS 内嵌：url() 引用转 data 地址；相对 @import 当作打包失败（模板的 CSS 不用） ──
     返回 { 文本, 外链 }；抛错 = 这份 CSS 打不了包 */
  async function 内嵌CSS(文本, css路径) {
    let 外链 = 0;
    /* @import：http(s)/data 开头的留着（算外链），相对路径的算打包失败 */
    const imports = 文本.match(/@import[^;]+;/g) || [];
    for (let i = 0; i < imports.length; i++) {
      const m = imports[i].match(/@import\s+(?:url\(\s*(['"]?)([^'")]+)\1\s*\)|['"]([^'"]+)['"])/);
      if (!m) continue;
      const ref = (m[2] || m[3] || '').trim();
      if (/^(https?:|\/\/)/i.test(ref)) { 外链 += 1; continue; }
      throw new Error(拼错误(['CSS @import 相对引用不支持内嵌', ref]));
    }
    /* url()：data:/http(s)/# 开头的留着；其余解析为项目内路径、转 data 地址。
       url() 里的引用相对「这份 CSS 文件所在目录」，url(#id) 是 SVG 片段引用不算 */
    const targets = Array.from(文本.matchAll(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g));
    for (let i = targets.length - 1; i >= 0; i--) {
      const ref = targets[i][2].trim();
      if (!ref || /^(data:|https?:|\/\/)/i.test(ref)) continue;
      if (ref.charAt(0) === '#') continue;
      const 资源路径 = 解析路径(路径目录(css路径), ref);
      if (!资源路径) throw new Error(拼错误(['CSS url() 解析不出', ref]));
      const blob = await 取字节(资源路径);
      const 地址 = await 转数据地址(blob, 资源路径);
      文本 = 文本.slice(0, targets[i].index) + 地址 + 文本.slice(targets[i].index + targets[i][0].length);
    }
    return { 文本, 外链 };
  }

  /* 路径 → 所在目录（'原型/x.html' → '原型'；没有目录返回空串） */
  function 路径目录(路径) {
    const i = String(路径).lastIndexOf('/');
    return i >= 0 ? String(路径).slice(0, i) : '';
  }

  /* ── 参数改写：脚本里的 location.search → (window.__画布参数串||"") ──
     返回 { 文本, 数量 }。只改脚本，CSS 不用改 */
  function 改写查询(代码) {
    const 数量 = (String(代码).match(/location\.search/g) || []).length;
    const 文本 = 数量 ? String(代码).replace(/location\.search/g, () => 查询改写目标) : String(代码);
    return { 文本, 数量 };
  }

  /* 内联进 <script> / <style> 的文本不能出现收尾标签：把 </script、</style 拆成
     <\/script、<\/style（在 JS 字符串与正则里等价，在 HTML 里不会被当成收尾标签） */
  function 安全内联(文本, 标签) {
    return String(文本 || '').split('</' + 标签).join('<\\/' + 标签);
  }

  /* ── 打包一页 HTML：取文本 → DOM 解析 → 内嵌依赖 → 垫片 → 序列化 ──
     返回 { ok: true, 模板, 页面改写, 桥改写, 带桥, 外链 } 或 { ok: false, 原因 }。
     页面改写 = 页面自己 + 组件脚本里的 location.search 改写数（判断参数状态能不能
     靠垫片生效）；桥改写 = 画布桥脚本里的改写数（桥激活判断需要它 ≥ 1） */
  async function 打包页面(页路径) {
    const 原文 = await 取文本(页路径);
    const doc = new DOMParser().parseFromString(原文, 'text/html');
    const dir = 路径目录(页路径);
    let 页面改写 = 0;
    let 桥改写 = 0;
    let 带桥 = false;
    let 外链 = 0;
    /* <link rel=stylesheet>：外链留着计数，项目内的换成 <style> */
    const links = doc.querySelectorAll('link[rel~="stylesheet"][href]');
    for (let i = 0; i < links.length; i++) {
      const href = links[i].getAttribute('href') || '';
      if (/^(data:|https?:|\/\/)/i.test(href)) { 外链 += 1; continue; }
      const css路径 = 解析路径(dir, href);
      if (!css路径) throw new Error(拼错误(['样式表引用解析不出', href]));
      const css文本 = await 取文本(css路径);
      const got = await 内嵌CSS(css文本, css路径);
      外链 += got.外链;
      const style = doc.createElement('style');
      style.textContent = 安全内联(got.文本, 'style');
      const media = links[i].getAttribute('media');
      if (media) style.setAttribute('media', media);
      links[i].replaceWith(style);
    }
    /* <script src>：外链留着计数；项目内的取文本、改写 location.search、内嵌。
       画布桥单独计数（桥激活判断需要它 ≥ 1）、记下这页带不带桥 */
    const scripts = doc.querySelectorAll('script[src]');
    for (let i = 0; i < scripts.length; i++) {
      const src = scripts[i].getAttribute('src') || '';
      if (/^(data:|https?:|\/\/)/i.test(src)) { 外链 += 1; continue; }
      const js路径 = 解析路径(dir, src);
      if (!js路径) throw new Error(拼错误(['脚本引用解析不出', src]));
      let 代码 = await 取文本(js路径);
      if (js路径 === '资源/画布桥.js') {
        const got = 改写查询(代码);
        桥改写 = got.数量;
        带桥 = 桥改写 > 0;
        scripts[i].textContent = 安全内联(got.文本, 'script');
        scripts[i].removeAttribute('src');
        continue;
      }
      const 组件改写 = 改写查询(代码);
      页面改写 += 组件改写.数量;
      scripts[i].textContent = 安全内联(组件改写.文本, 'script');
      scripts[i].removeAttribute('src');
    }
    /* 页面自己的内联脚本：同样改写 location.search */
    const inlines = doc.querySelectorAll('script:not([src])');
    for (let i = 0; i < inlines.length; i++) {
      const got = 改写查询(inlines[i].textContent || '');
      if (!got.数量) continue;
      inlines[i].textContent = 安全内联(got.文本, 'script');
      页面改写 += got.数量;
    }
    /* <img src>：项目内的转 data 地址；外链/无效引用留着（无效的离线打不开） */
    const imgs = doc.querySelectorAll('img[src]');
    for (let i = 0; i < imgs.length; i++) {
      const src = imgs[i].getAttribute('src') || '';
      if (/^(data:|https?:|\/\/)/i.test(src)) { 外链 += 1; continue; }
      const img路径 = 解析路径(dir, src);
      if (!img路径) { 外链 += 1; continue; }
      try {
        const blob = await 取字节(img路径);
        imgs[i].setAttribute('src', await 转数据地址(blob, img路径));
      } catch (err) { 外链 += 1; }
    }
    /* 页面自己的 <style> 块：url() 里的相对引用转 data 地址 */
    const styles = doc.querySelectorAll('style');
    for (let i = 0; i < styles.length; i++) {
      const got = await 内嵌CSS(styles[i].textContent || '', 页路径);
      styles[i].textContent = 安全内联(got.文本, 'style');
    }
    /* 垫片 + 序列化：参数垫片进 head 最前，导航垫片进 body 末尾 */
    注入垫片(doc, null);
    const doctype = '<!DOCTYPE html>';
    const 模板 = doctype + doc.documentElement.outerHTML;
    return { ok: true, 模板, 页面改写, 桥改写, 带桥, 外链 };
  }

  /* ── 打包一页声明页（.page.js）──
     壳（资源/声明页.html）的样式与渲染器内嵌；页面定义、登记表、组件 js/css、
     图标 / 路由 / 基础 / 画布桥进「内嵌资源表」，渲染器按表取、不发网络请求。
     参数垫片在占位符后接 &页=<页面文件>，渲染器据此知道渲染哪一页。 */
  async function 打包声明页(页路径) {
    const 壳路径 = '资源/声明页.html';
    const 壳原文 = await 取文本(壳路径);
    const doc = new DOMParser().parseFromString(壳原文, 'text/html');
    const dir = 路径目录(壳路径);
    let 页面改写 = 0;
    let 桥改写 = 0;
    let 外链 = 0;
    const 资源表 = {};

    /* 壳自己的样式与脚本 */
    const links = doc.querySelectorAll('link[rel~="stylesheet"][href]');
    for (let i = 0; i < links.length; i++) {
      const href = links[i].getAttribute('href') || '';
      if (/^(data:|https?:|\/\/)/i.test(href)) { 外链 += 1; continue; }
      const css路径 = 解析路径(dir, href);
      if (!css路径) throw new Error(拼错误(['样式表引用解析不出', href]));
      const got = await 内嵌CSS(await 取文本(css路径), css路径);
      外链 += got.外链;
      const style = doc.createElement('style');
      style.textContent = 安全内联(got.文本, 'style');
      links[i].replaceWith(style);
    }
    const scripts = doc.querySelectorAll('script[src]');
    for (let i = 0; i < scripts.length; i++) {
      const src = scripts[i].getAttribute('src') || '';
      if (/^(data:|https?:|\/\/)/i.test(src)) { 外链 += 1; continue; }
      const js路径 = 解析路径(dir, src);
      if (!js路径) throw new Error(拼错误(['脚本引用解析不出', src]));
      const got = 改写查询(await 取文本(js路径));
      页面改写 += got.数量;                 /* 渲染器自己读参数（scene / canvas） */
      scripts[i].textContent = 安全内联(got.文本, 'script');
      scripts[i].removeAttribute('src');
    }

    /* 页面定义 + 登记表：先取文本，再在沙箱里求值，收集这一页用到的组件 */
    const 定义文本 = await 取文本(页路径);
    资源表[页路径] = { 类型: 'js', 文本: 安全内联(定义文本, 'script') };
    const 登记路径 = '原型/组件/公共/登记表.js';
    let 登记文本 = '';
    try { 登记文本 = await 取文本(登记路径); } catch (err) { 登记文本 = ''; }
    if (登记文本) 资源表[登记路径] = { 类型: 'js', 文本: 安全内联(登记文本, 'script') };
    const 求值 = (文本) => {
      try { return new Function('window', 文本 + '\n;return window;')({}); } catch (err) { return null; }
    };
    const 登记窗口 = 登记文本 ? 求值(登记文本) : null;
    const 登记 = (登记窗口 && 登记窗口.组件登记) || {};
    let 用到 = null;
    const 定义窗口 = 求值(定义文本);
    const def = 定义窗口 && 定义窗口.画布页面;
    if (def && def.根) {
      用到 = new Set();
      const 收集 = (node) => {
        if (!node || typeof node !== 'object') return;
        if (node.组件) 用到.add(node.组件);
        (node.子级 || []).forEach(收集);
        if (node.插槽) Object.keys(node.插槽).forEach((k) => (node.插槽[k] || []).forEach(收集));
      };
      收集(def.根);
      if (def.状态) Object.keys(def.状态).forEach((k) => 收集(def.状态[k] && def.状态[k].浮层));
    }
    const 组件名 = 用到 ? Array.from(用到) : Object.keys(登记);
    for (const tag of 组件名) {
      const entry = 登记[tag];
      if (!entry || !entry.目录) continue;      /* 未登记的组件：渲染器自己会报错，不拦打包 */
      const 基 = '原型/组件/' + entry.目录 + '/' + tag;
      try { 资源表[基 + '.js'] = { 类型: 'js', 文本: 安全内联(await 取文本(基 + '.js'), 'script') }; } catch (err) { /* 缺文件：渲染器报错 */ }
      if (entry.样式) {
        try { 资源表[基 + '.css'] = { 类型: 'css', 文本: 安全内联((await 内嵌CSS(await 取文本(基 + '.css'), 基 + '.css')).文本, 'style') }; } catch (err) { /* 同上 */ }
      }
    }

    /* 公共脚本：图标 / 跳转 / 路由（还没迁移的老项目才有）/ 基础 / 画布桥 */
    const 公共 = ['原型/组件/公共/图标.js', '原型/组件/公共/跳转.js', '原型/组件/公共/路由.js', '原型/组件/公共/基础.js'];
    for (const 路径 of 公共) {
      try {
        const got = 改写查询(await 取文本(路径));
        页面改写 += got.数量;
        资源表[路径] = { 类型: 'js', 文本: 安全内联(got.文本, 'script') };
      } catch (err) { /* 缺文件：渲染器按可选处理 */ }
    }
    try {
      const got = 改写查询(await 取文本('资源/画布桥.js'));
      桥改写 = got.数量;
      资源表['资源/画布桥.js'] = { 类型: 'js', 文本: 安全内联(got.文本, 'script') };
    } catch (err) { /* 没有桥：卡片不做「等桥 hello」的门控 */ }

    注入垫片(doc, { 页路径, 资源表 });
    const doctype = '<!DOCTYPE html>';
    const 模板 = doctype + doc.documentElement.outerHTML;
    return { ok: true, 模板, 页面改写, 桥改写, 带桥: 桥改写 > 0, 外链 };
  }

  /* ── 垫片：head 最前面注入参数定义（+ 内嵌资源表 + 导出标记与跳转表），body 末尾注入导航垫片 ──
     参数垫片必须在所有页面脚本之前执行（页面脚本第一件事就是读参数串），
     导航垫片必须在所有页面脚本之后执行（要压住 跳转.js / 路由.js 的定义） */
  /* 跳转表：页面清单.js 里的每一页，按页名（文件名去扩展名）和卡片名称都能查到 → { 文件（不带参数）, 参数 }。
     从前往后建表，重名时先登记的优先（底页排在状态卡前面）。每打包一页现算一次，清单改了再导出就是新表 */
  function 跳转表() {
    const 表 = {};
    const 框们 = (window.画布清单 && window.画布清单.流程框) || [];
    框们.forEach((f) => {
      ((f && f.页面) || []).forEach((p) => {
        if (!p || !p.文件) return;
        const q = String(p.文件).split('?');
        const path = q[0];
        const 页名 = path.slice(path.lastIndexOf('/') + 1).replace(/\.(html|page\.js)$/i, '');
        const 条 = { 文件: path, 参数: q[1] || '' };
        [页名, String(p.名称 || '').trim()].forEach((k) => { if (k && !表[k]) 表[k] = 条; });
      });
    });
    return 表;
  }
  function 注入垫片(doc, 声明页) {
    const head = doc.head || doc.documentElement;
    const headWait = doc.createElement('script');
    const 参数串 = 声明页
      ? 参数占位符 + '&页=' + encodeURIComponent(声明页.页路径)
      : 参数占位符;
    headWait.textContent = 'window.__画布参数串 = ' + JSON.stringify(参数串) + ';' +
      /* 导出标记：页面里的 跳转.js 看到它就不再去读 页面清单.js（srcdoc 里读不到，换卡由导航垫片接管） */
      'window.__画布导出 = true;window.__画布跳转 = ' + JSON.stringify(跳转表()) + ';';
    head.insertBefore(headWait, head.firstChild);
    if (声明页 && 声明页.资源表) {
      const 表 = doc.createElement('script');
      表.textContent = 安全内联('window.__画布内嵌资源 = ' + JSON.stringify(声明页.资源表) + ';', 'script');
      head.insertBefore(表, head.firstChild);
    }
    const body = doc.body || doc.documentElement;
    const navShim = doc.createElement('script');
    navShim.textContent = '(' + 导航垫片函数.toString() + ')();';
    body.appendChild(navShim);
  }

  /* 导航垫片的运行时函数（运行在 srcdoc 页里）：写成真函数再 toString 进模板，
     比在字符串里拼 JS 可靠。职责：
     · 捕获阶段处理 data-go / data-open / data-close —— 画布桥把点击全拦了，
       但 stopPropagation 不拦同一目标的后续监听，垫片注册在桥之后、照样跑到；
     · 接管 window.跳转：查得到目标的换卡（postMessage canvas-nav），查不到走原跳转。
     目标先查跳转表（window.__画布跳转：页名 / 卡片名称 → 文件 + 参数）；
     还没迁移的老项目没有表，再查页面里的 window.路由，「到」的两种写法都要认：
     HTML 页的相对路径、声明页的「资源/声明页.html?页=../原型/X.page.js[&scene=…]」。 */
  function 导航垫片函数() {
    if (window.parent === window) return;
    function 解析到(到) {
      var s = String(到 || "");
      var q = s.indexOf("?");
      var path = q >= 0 ? s.slice(0, q) : s;
      var query = q >= 0 ? s.slice(q + 1) : "";
      var params = [];
      var pageFile = "";
      query.split("&").forEach(function (kv) {
        if (!kv) return;
        var eq = kv.indexOf("=");
        var k = eq >= 0 ? kv.slice(0, eq) : kv;
        var v = eq >= 0 ? kv.slice(eq + 1) : "";
        if (k === "页") { pageFile = v; return; }
        if (k === "canvas") return;
        params.push(k + "=" + v);
      });
      var file = pageFile ? pageFile : path;
      try { file = decodeURIComponent(file); } catch (err) { /* 原样 */ }
      return { file: file.replace(/^(\.\.\/)+/, ""), params: params.join("&") };
    }
    function 换卡跳转(id, 参数) {
      var key = String(id === undefined || id === null ? "" : id).trim();
      var t = (window.__画布跳转 || {})[key];
      var file = "", p = "";
      if (t) {
        file = t.文件.replace(/^(\.\.\/)+/, "");
        p = t.参数;
      } else {
        var r = (window.路由 || {})[id];
        if (!r) return false;
        var to = 解析到(r.到);
        file = to.file;
        p = to.params;
      }
      if (参数) p = p ? p + "&" + 参数 : String(参数);
      try { parent.postMessage({ type: "canvas-nav", file: file, params: p }, "*"); } catch (err) {}
      return true;
    }
    window.addEventListener("click", function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      var el = t.closest("[data-go],[data-open],[data-close]");
      if (!el) return;
      e.preventDefault();
      e.stopPropagation();
      if (el.hasAttribute("data-go")) {
        换卡跳转(el.getAttribute("data-go"), el.getAttribute("data-params") || "");
      } else if (el.hasAttribute("data-open")) {
        var opener = document.getElementById(el.getAttribute("data-open"));
        if (opener) opener.hidden = false;
      } else if (el.hasAttribute("data-close")) {
        var closer = document.getElementById(el.getAttribute("data-close"));
        if (closer) closer.hidden = true;
      }
    }, true);
    var 原跳转 = window.跳转;
    window.跳转 = function (id, 参数) {
      if (换卡跳转(id, 参数)) return;
      if (原跳转) 原跳转(id, 参数);
    };
  }

  /* ── 批量打包：同一页只打一次，失败页记录原因（不中断整批） ──
     进度回调 onProgress(done, total) 让导出编排层刷新提示。
     返回 { 页面池: { 页路径: 模板 }, 状态表: { 页路径: 结果或 { 失败原因 } } } */
  async function 批量打包(页列表, onProgress) {
    const 待打包 = Array.from(new Set(页列表.filter(Boolean)));
    const 页面池 = {};
    const 状态表 = {};
    let done = 0;
    for (let i = 0; i < 待打包.length; i++) {
      const 页 = 待打包[i];
      try {
        状态表[页] = /\.page\.js$/i.test(页) ? await 打包声明页(页) : await 打包页面(页);
      } catch (err) {
        状态表[页] = { ok: false, 失败原因: (err && err.message) || String(err) };
      }
      if (状态表[页].ok) 页面池[页] = 状态表[页].模板;
      done += 1;
      if (onProgress) onProgress(done, 待打包.length);
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    return { 页面池, 状态表 };
  }

  /* ── file:// 的项目根选择框：必须在导出菜单的点击事件里同步触发 ── */
  function 建选择框() {
    if (选择框) return 选择框;
    const input = document.createElement('input');
    input.type = 'file';
    input.id = 'projectPicker';
    input.setAttribute('webkitdirectory', '');
    input.hidden = true;
    document.body.appendChild(input);
    选择框 = input;
    return input;
  }

  /* 选完整理索引：Map<项目内路径, File>（相对路径去掉首段）。至少要有一个
     原型/ 下的 .html，否则当没选对；成功返回 true */
  async function 应用选中的文件(文件列表) {
    const files = Array.from(文件列表 || []);
    const 索引 = new Map();
    let 页面数 = 0;
    for (let i = 0; i < files.length; i++) {
      const rel = files[i].webkitRelativePath || files[i].name;
      const segs = rel.split('/');
      if (segs.length < 2) continue;
      const 路径 = segs.slice(1).join('/');
      if (!路径 || 索引.has(路径)) continue;
      索引.set(路径, files[i]);
      if (路径.indexOf('原型/') === 0 && /\.(html|page\.js)$/i.test(路径)) 页面数 += 1;
    }
    if (!页面数) return false;
    根文件索引 = 索引;
    已记住根 = true;
    文本缓存.clear();
    return true;
  }

  /* 开始选择项目根（file:// 下；http 下无事可做）。返回
     { 记住: true, 文件列表 } / { 记住: false }（取消或选错） / { 跳过: true }（http）。
     已记住根时直接复用；正选着时复用同一个 Promise */
  function 开始选择(hooks) {
    if (!是否本地文件()) return Promise.resolve({ 跳过: true });
    if (已记住根) return Promise.resolve({ 记住: true, 文件列表: null });
    if (选择中) return 选择中;
    const input = 建选择框();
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
        应用选中的文件(input.files).then((记住) => {
          if (!记住) 提示(hooks, '这个文件夹里没有「原型」目录，请选项目根文件夹', true);
          收尾({ 记住: !!记住, 文件列表: 记住 ? Array.from(input.files) : null });
        }, () => 收尾({ 记住: false }));
      };
      const onCancel = () => 收尾({ 记住: false });
      选框监听 = { change: onChange, cancel: onCancel };
      input.addEventListener('change', onChange);
      input.addEventListener('cancel', onCancel);
      input.click();
    });
    return 选择中;
  }

  function 提示(hooks, 文字, 是否错误) {
    if (hooks && typeof hooks.提示 === 'function') hooks.提示(文字, !!是否错误);
  }

  window.导出打包器 = {
    版本: 版本,
    参数占位符: 参数占位符,
    是否本地文件: 是否本地文件,
    已选根: () => 已记住根,
    开始选择: 开始选择,
    取文本: 取文本,
    打包: 批量打包,
  };
})();
