/* 标注渲染：标注/ 下的标注文件共用这一份（经典脚本，file:// 可用）。
   标注文件里只有顶部「标注内容」数据块 window.标注数据 和一行 <script src> 引用本文件，
   本文件分两段：先把数据块画成色带，再量高度报给画布。
   数据写错了页面不会白屏，会显示一条红色提示带。 */
/* ===== 画布联动：量高度发给画布。独立打开时，标签页标题显示内容高度，导出快照按它截图 ===== */
(function () {
  var t = 0;
  /* 量高度并发给画布。刚加载完时偶尔还没来得及排版、量出来是 0：这不是真实高度，隔 100ms 再量，最多等 2 秒 */
  function measure(tries) {
    var h = Math.ceil(document.body.scrollHeight);
    if (!(h > 0) && tries < 20) {
      t = setTimeout(function () { measure(tries + 1); }, 100);
      return;
    }
    try {
      parent.postMessage({ type: 'annot-h', file: decodeURIComponent(location.pathname.split('/').pop() || ''), h: h }, '*');
    } catch (err) {}
    if (window.self === window.top) {
      document.title = '画布卡高度 ' + h + ' px（截图按此高度）';
    }
  }
  function post() {
    clearTimeout(t);
    t = setTimeout(function () { measure(0); }, 80);
  }
  window.addEventListener('load', post);
  if (window.ResizeObserver) new ResizeObserver(post).observe(document.body);
  post();
})();

/* ===== 标注渲染：把标注文件的「标注内容」画成色带 ===== */
(function () {
  'use strict';

  /* 预设底色（名字 → 底色 + 默认字色）；底色/字色也都可以直接写颜色值 */
  var 预设色 = {
    黄: { 底: '#D8EB91', 字: '#1F2327' },
    青: { 底: '#16D5B5', 字: '#0B3F39' },
    红: { 底: '#FFE1DC', 字: '#8A2A1D' },
    蓝: { 底: '#D6E8FF', 字: '#123C6E' },
    空白: { 底: '#FFFFFF', 字: '#1F2327' },
    灰: { 底: '#F0F1F3', 字: '#1F2327' },
  };

  /* 名字或颜色值 → { 底, 字 }：预设色带配套字色；
     自定义颜色值只当底色用，字色默认深灰（想换另写 字色） */
  function 解析色(值, 备用) {
    if (值 === undefined || 值 === null || 值 === '') return 备用;
    值 = String(值).trim();
    if (预设色[值]) return 预设色[值];
    return { 底: 值, 字: 预设色.黄.字 };
  }

  /* 字号：色带可以设一个（整条色带的文字都用它，标题也是），每一行也可以单独设（比色带的优先）；
     都不写按 14。默认值和 标注样式.css 里 .ann 的 font-size / line-height 一致 */
  var 默认字号 = 14;

  /* 字号 → 像素数：数字、'18'、'18px' 都认；不像字号（不是数字、小于 6）就用备用值 */
  function 取字号(值, 备用) {
    var n = Number(String(值 === undefined || 值 === null ? '' : 值).replace(/[^\d.]/g, ''));
    return isFinite(n) && n >= 6 ? Math.min(120, n) : 备用;
  }
  /* 行高跟着字号走，比例和默认的 14 / 22 相同：字放大，行距也放大 */
  function 取行高(字号) { return Math.round(字号 * 22 / 14); }
  /* 给一行或一条色带设字号；和「本来跟着的那个值」（上级字号）一样就不写，沿用继承 */
  function 设字号(el, 字号, 上级字号) {
    if (字号 === 上级字号) return;
    el.style.fontSize = 字号 + 'px';
    el.style.lineHeight = 取行高(字号) + 'px';
  }

  /* 一行文字 → <p>。支持行首编号自动对齐、**行内加粗**、整行颜色/加粗/字号。
     文字一律用 textContent / createTextNode 写进文本节点，< > & 原样显示，不做实体转义
     （以前先转成 &amp; 这类实体再写文本节点，浏览器不再解码，「< 20,000」会显示成「&lt; 20,000」） */
  function 加富文本(p, 文字) {
    var 段 = String(文字).split(/\*\*([\s\S]+?)\*\*/g);
    for (var i = 0; i < 段.length; i++) {
      if (段[i] === '') continue;
      if (i % 2 === 1) {
        var st = document.createElement('strong');
        st.textContent = 段[i];
        p.appendChild(st);
      } else {
        p.appendChild(document.createTextNode(段[i]));
      }
    }
  }
  /* 色带字号 是这条色带的字号（色带没设就是默认值）：这一行自己没写 字号 时跟着它 */
  function 加一行(容器, 行, 色带字号) {
    if (typeof 行 === 'string') 行 = { 正文: 行 };
    if (!行 || typeof 行 !== 'object') return;
    var 是标题 = (行.标题 !== undefined && 行.标题 !== null && 行.标题 !== '');
    var 文 = 是标题 ? 行.标题 : 行.正文;
    if (文 === undefined || 文 === null || 文 === '') return;
    var p = document.createElement('p');
    if (是标题) p.className = 'sec';
    var 字号 = 取字号(行.字号, 色带字号);    /* 行里写了字号就用行的，没写跟着色带 */
    设字号(p, 字号, 色带字号);
    /* 行首编号（1、 2. （3）等）单独包一下，下一段文字左对齐更整齐；没识别出来也不影响 */
    var m = 是标题 ? null : /^(\d{1,3}[、.．)）]|（\d{1,3}）)(?!\d)/.exec(String(文).trim());
    var 剩 = String(文);
    if (m) {
      var sp = document.createElement('span');
      sp.className = 'num';
      sp.textContent = m[1];
      if (字号 !== 默认字号) sp.style.minWidth = Math.round(字号 * 17 / 14) + 'px';   /* 编号占位跟着字号放大 */
      p.appendChild(sp);
      剩 = String(文).trim().slice(m[0].length);
    }
    加富文本(p, 剩);
    if (行.加粗) p.style.fontWeight = '700';
    if (行.颜色) p.style.color = 解析色(行.颜色).字;
    容器.appendChild(p);
    return 取行高(字号);                  /* 把这一行的行高告诉色带：行首图标要和第一行对齐 */
  }

  /* 一条色带 → 一个 .ann 块（底色、字色、字号、行首图标、若干行文字） */
  function 加色带(父, 块) {
    if (!块 || typeof 块 !== 'object') return;
    var 预 = 解析色(块.底色 || '黄', null) || 预设色.黄;
    var 字号 = 取字号(块.字号, 默认字号);
    var band = document.createElement('div');
    band.className = 'ann';
    band.style.background = 预.底;
    band.style.color = (块.字色 ? 解析色(块.字色).字 : (预.字 || '#1F2327'));
    设字号(band, 字号, 默认字号);
    var 盒 = document.createElement('div');
    var 列表 = 块.文字;
    if (typeof 列表 === 'string') 列表 = [列表];
    var 首行高 = 0;                     /* 第一行的行高：行首图标跟着它居中 */
    (列表 || []).forEach(function (行) {
      var 高 = 加一行(盒, 行, 字号);
      if (高 && !首行高) 首行高 = 高;
    });
    if (块.图标) {
      band.style.display = 'flex';
      band.style.alignItems = 'flex-start';
      band.style.gap = '8px';
      band.style.minHeight = '56px';
      var ic = document.createElement('span');
      /* 图标跟着色带字号等比放大（14 号时就是 11 / 22），行高和第一行相同 */
      ic.style.cssText = 'flex:0 0 auto;font-size:' + Math.round(字号 * 11 / 14) + 'px;line-height:' + (首行高 || 取行高(字号)) + 'px;transform:translateY(-1px)';
      ic.textContent = 块.图标;
      band.appendChild(ic);
    }
    band.appendChild(盒);
    父.appendChild(band);
  }

  /* 渲染入口：先画到暂存容器，全部成功才上屏；出错显示红色提示带，方便定位 */
  function 渲染() {
    var stage = document.createElement('div');
    (window.标注数据.内容 || []).forEach(function (块) { 加色带(stage, 块); });
    var 页 = document.querySelector('.annot-page') || document.body;
    while (页.firstChild) 页.removeChild(页.firstChild);
    while (stage.firstChild) 页.appendChild(stage.firstChild);
  }

  /* 数据没读到或渲染出错时：整页显示一条红色提示带（不会白屏，方便定位） */
  function 显示错误() {
    var 页 = document.querySelector('.annot-page') || document.body;
    while (页.firstChild) 页.removeChild(页.firstChild);
    var band = document.createElement('div');
    band.className = 'ann';
    band.style.background = '#FFE1DC';
    band.style.color = '#8A2A1D';
    var t = document.createElement('p');
    t.className = 'sec';
    t.textContent = '⚠ 标注内容读不出来，本页只显示这条提示';
    var b = document.createElement('p');
    b.textContent = '多半是顶部「标注内容」里少了逗号或引号。请打开本文件检查最近改过的那几行：标点用英文符号，每个 { } 的括号、引号、逗号都要成对齐全，改完保存刷新。';
    band.appendChild(t);
    band.appendChild(b);
    页.appendChild(band);
  }

  try {
    if (!window.标注数据 || !window.标注数据.内容) throw new Error('缺');
    渲染();
  } catch (e) {
    显示错误();
  }
})();
