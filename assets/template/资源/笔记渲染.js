/* ═══════════════════════════════════════════════════════════
   笔记渲染：笔记区（画布-笔记.js）、就地编辑（画布-笔记编辑.js，约定第 12 节
   段级编辑）和导出（E）共用的 Markdown → HTML 渲染器。
   window.笔记渲染(源码, 选项) 返回 HTML 字符串。
     选项.地址  可选：function (相对地址) → 图片 URL；返回空 = 这张图不画。
                不传时默认「笔记/ + 相对地址」。
     选项.片段  可选：function (标识) → 替代 x-html 片段块的 HTML（导出换成
                srcdoc 内嵌时用）。不传时默认：
                <iframe sandbox="allow-same-origin" src="笔记/_附件/<标识>.html">
     选项.页面信息 可选：function (路径) → { 宽, 高, 地址 }；x-page 页面嵌入块的
                尺寸（和备用地址）来自它。没给或返回空时嵌入块输出占位说明。
     选项.页面地址 可选：function (路径, 状态) → 嵌入 iframe 的地址；给了就以它
                为准，没给时默认「相对项目根的路径 + 原样的查询串」。
   window.笔记渲染.切单元(源码) → [{ start, end, type }]（字符串偏移，左闭右开）：
   段级编辑的单元切分（约定第 12 节）。单元 = 内容行 + 跟在后面的空行，首尾相接
   铺满整篇（每个字符恰好属于一个单元）。块级单元（段落 / 标题 / 引用 / 表格 /
   代码 / x-html 片段 / x-page 页面嵌入 / 分隔线）各是一个单元；列表块按项切，每个列表项行（任意
   缩进的 `- `、`* `、`+ `、`数字. `）开始一个新单元。type：p / h / quote /
   table / code / frag / page / hr / list。

   阅读态的渲染结果带单元标记（段级编辑用）：块级单元外层是
   <div class="note-block" data-u="序号" data-type="类型">，列表项是
   <li data-u="序号">（项内容包在 <div class="note-li-body"> 里，子列表跟在
   后面）。序号从 0 起、按文档顺序，和 切单元 的数组下标一一对应——两者用同一套
   分块（分块()），不是两套正则。列表 / 表格 / 代码块的内层套
   <div class="note-block-scroll">（超宽时这一块自己横向滚动）。只读场景
   （file:、预览、导出）的渲染结果带同样的标记，只是没有交互。

   支持（块级）：标题（#～######，块上带 data-level，样式按层级缩进）、段落（段里
                的换行照排；只有空格的行算内容行，用来在段里保留一个空行）、引用、
   有序 / 无序列表（支持嵌套）、任务列表（- [ ] / - [x]）、围栏代码块、分隔线
   （--- / *** / ___）、GFM 管道表格、x-html 片段块（信息串正好 x-html、内容正好一行
   _附件/<标识>.html；形状不对按普通代码块退化）、x-page 页面嵌入块（信息串正好
   x-page、内容一行是项目里的页面地址，可带状态参数（查询串里的 scene=xxx）；
   渲染成 div.note-page：标题条「页面名 · 状态」（没有状态只显示页面名）+ 按页面
   尺寸等比缩到笔记宽度的 iframe（缩放由 load 后的监听算，见 onPageLoad）；
   宽高从 选项.页面信息 取，拿不到或形状不对输出占位说明，不抛错）。
   支持（行内）：粗体、斜体、删除线、==高亮==、行内代码（单反引号；也认 CommonMark
   的写法——开、闭是等长的反引号串，内容里的反引号串长度不能和定界符相同，内容
   两头的单个空格在两侧都有且不是全是空格时去掉，如 `` `x` ``）、反斜杠转义
   （\ + ASCII 标点显示成字面的标点；只在行内文本里处理，围栏代码块、行内代码
   里面不处理；\ 后面不是 ASCII 标点时反斜杠保留）、链接、图片、白名单
   行内 HTML：<mark>、<u>、<sub>、<sup>、<br>（<br/>、<br /> 一样）、<span style="color: …">（style
   里只允许 color，值 #rgb / #rrggbb / rgb(r,g,b)；解析宽容：单双引号、值后多一
   个分号都认；style 里出现别的一律当不认识的 HTML 转义成文字）。

   安全：所有文本先做 HTML 转义，白名单之外的 HTML 一律不生效（<script>、
   <iframe>、事件属性、javascript: 都是转义后的文字）；白名单标签是在「已转义
   的文本」里认出转义形态再还原，代码块 / 行内代码里不还原。链接只放行
   http / https / mailto、页内锚点和 _附件/…（加 笔记/ 前缀）；图片只放行
   http / https / data:image 和 _附件/…（经 选项.地址 解析）。
   畸形输入不抛异常，按能解析的部分输出；空输入返回空串；内部异常退回「转义后
   放进段落」。片段 iframe 的高度自适应由 document 捕获阶段的 load 监听完成
   （安装一次）；是否可点（pointer-events）由使用方的 CSS 决定，渲染结果不带。
   加载顺序：在 画布-笔记.js 之前。
   ═══════════════════════════════════════════════════════════ */
(() => {
  /* ===== HTML 转义（所有进入 HTML 的文本都先过这里） ===== */
  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  /* ===== 本次调用的选项（地址 / 片段）。渲染是同步的，入口处存模块变量往下传 ===== */
  let ctx = null;

  /* ===== 白名单行内 HTML：在「已转义的文本」里认出转义形态，还原成真标签 ===== */
  const COLOR_VAL = '(?:#[0-9a-f]{3}|#[0-9a-f]{6}|rgb\\(\\s*\\d{1,3}\\s*,\\s*\\d{1,3}\\s*,\\s*\\d{1,3}\\s*\\))';
  const SPAN_COLOR_RE = new RegExp(
    '&lt;span\\s+style\\s*=\\s*(&quot;|&#39;)\\s*color\\s*:\\s*(' + COLOR_VAL + ')\\s*;?\\s*\\1\\s*&gt;', 'gi');
  function allowedHtml(s) {
    return s
      .replace(/&lt;(\/?)mark&gt;/gi, '<$1mark>')
      .replace(/&lt;(\/?)u&gt;/gi, '<$1u>')
      .replace(/&lt;(\/?)sub&gt;/gi, '<$1sub>')
      .replace(/&lt;(\/?)sup&gt;/gi, '<$1sup>')
      .replace(/&lt;br\s*\/?&gt;/gi, '<br>')
      .replace(SPAN_COLOR_RE, (m, q, v) => '<span style="color: ' + String(v).toLowerCase() + '">')
      .replace(/&lt;\/span&gt;/gi, '</span>');
  }

  /* ===== x-html 片段块：默认是沙箱 iframe；E 导出时用 选项.片段 整块替换 ===== */
  function fragmentHtml(id) {
    if (ctx && typeof ctx.片段 === 'function') {
      const r = ctx.片段(id);
      return typeof r === 'string' ? r : '';
    }
    return '<iframe class="note-frag" sandbox="allow-same-origin" src="笔记/_附件/' + id + '.html"></iframe>';
  }
  function onFragLoad(e) {
    const t = e.target;
    if (!(t instanceof Element) || !t.classList || !t.classList.contains('note-frag')) return;
    let h = 0;
    try {
      const doc = t.contentDocument;
      const b = doc && (doc.body || doc.documentElement);
      if (b) h = Math.max(b.scrollHeight || 0, (doc.documentElement && doc.documentElement.scrollHeight) || 0);
    } catch (err) { h = 0; }
    if (h > 0) {
      t.style.height = Math.min(Math.max(Math.ceil(h), 40), 4000) + 'px';
      try {
        const doc = t.contentDocument;
        if (doc && doc.documentElement) doc.documentElement.style.overflow = 'hidden';
      } catch (err) { /* 读不到就算了：保持默认滚动 */ }
    }
  }
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('load', onFragLoad, true);
    document.addEventListener('load', onPageLoad, true);
  }

  /* ===== x-page 页面嵌入块（信息串正好 x-page）：内容一行是项目里的页面地址，
     可带状态参数（查询串里的 scene=xxx）。渲染器自己不拼地址：宽高从
     选项.页面信息(路径) 取（{ 宽, 高, 地址 }），iframe 地址优先 选项.页面地址(路径, 状态)
     （给了就以回调为准），两个来源都没有时用「相对项目根的路径 + 原样的查询串」。
     等比缩到笔记宽度由 load 后的监听按容器宽度算（onPageLoad）；拿不到宽高、
     路径为空等形状不对时输出占位说明（「页面：xxx」），不抛错。
     是否可点（pointer-events）由使用方的 CSS 决定，渲染结果不带（和片段一致） */
  function onPageLoad(e) {
    const t = e.target;
    if (!(t instanceof Element) || !t.classList || !t.classList.contains('note-page-frame')) return;
    const w = Number(t.getAttribute('data-w'));
    const h = Number(t.getAttribute('data-h'));
    const box = t.parentElement;
    if (!(w > 0) || !(h > 0) || !box) return;
    const avail = box.clientWidth || 0;
    const scale = avail > 0 ? avail / w : 1;
    t.style.transform = 'scale(' + scale + ')';
    box.style.height = Math.round(h * scale) + 'px';
  }
  function 渲染页面块(buf) {
    const raw = buf.join('\n').trim()
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
      .replace(/&amp;/g, '&');
    const q = raw.indexOf('?');
    const 路径 = (q === -1 ? raw : raw.slice(0, q)).trim();
    const 查询 = q === -1 ? '' : raw.slice(q + 1).trim();
    const sm = 查询.match(/(?:^|&)scene=([^&]*)/);
    const 状态 = sm ? sm[1] : '';
    const 名称 = 路径.split('/').pop().replace(/\.html?$/i, '');
    const 标题 = '<div class="note-page-head">' + esc(名称) + (状态 ? ' · ' + esc(状态) : '') + '</div>';
    const 占位 = '<div class="note-page">' + 标题 + '<div class="note-page-missing">页面：' + esc(raw) + '</div></div>\n';
    if (!路径) return 占位;
    let info = null;
    if (ctx && typeof ctx.页面信息 === 'function') {
      try { info = ctx.页面信息(路径); } catch (err) { info = null; }
    }
    const w = info && isFinite(Number(info.宽)) ? Number(info.宽) : 0;
    const h = info && isFinite(Number(info.高)) ? Number(info.高) : 0;
    if (!(w > 0) || !(h > 0)) return 占位;
    let 地址 = '';
    if (ctx && typeof ctx.页面地址 === 'function') {
      let a = null;
      try { a = ctx.页面地址(路径, 状态); } catch (err) { a = null; }
      if (typeof a === 'string' && a) 地址 = a;
    }
    if (!地址 && info && typeof info.地址 === 'string' && info.地址) 地址 = info.地址;
    if (!地址) 地址 = 路径 + (查询 ? '?' + 查询 : '');
    return '<div class="note-page">' + 标题 +
      '<div class="note-page-body" style="position:relative;overflow:hidden">' +
      '<iframe class="note-page-frame" src="' + esc(地址) + '" data-w="' + w + '" data-h="' + h + '"' +
      ' style="position:absolute;top:0;left:0;transform-origin:0 0" scrolling="no"></iframe>' +
      '</div></div>\n';
  }

  /* ===== 链接 / 图片：手工扫描，地址带一层配对括号也认得 ===== */
  function parseDest(s, start) {
    let depth = 0;
    for (let k = start; k < s.length; k += 1) {
      const ch = s.charAt(k);
      if (ch === '(') depth += 1;
      else if (ch === ')') {
        depth -= 1;
        if (!depth) {
          const inner = s.slice(start + 1, k);
          const m = /^\s*(\S+)(?:\s+&quot;([\s\S]*?)&quot;)?\s*$/.exec(inner);
          return m ? { url: m[1], end: k + 1 } : null;
        }
      }
    }
    return null;
  }
  function tryLink(s, i, isImg) {
    const open = i + (isImg ? 2 : 1);
    const close = s.indexOf(']', open);
    if (close === -1 || s.charAt(close + 1) !== '(') return null;
    const label = s.slice(open, close);
    if (!label.length && !isImg) return null;
    const dest = parseDest(s, close + 1);
    if (!dest) return null;
    if (isImg) {
      if (/^(https?:\/\/|data:image\/)/i.test(dest.url)) {
        return { html: '<img src="' + dest.url + '" alt="' + label + '">', end: dest.end };
      }
      if (/^_附件\/[^/]+$/i.test(dest.url)) {
        const mapped = ctx && typeof ctx.地址 === 'function' ? ctx.地址(dest.url) : '笔记/' + dest.url;
        if (!mapped) return { html: label, end: dest.end };
        return { html: '<img src="' + esc(mapped) + '" alt="' + label + '">', end: dest.end };
      }
      return { html: label, end: dest.end };
    }
    if (dest.url.charAt(0) === '#') return { html: '<a href="' + dest.url + '">' + label + '</a>', end: dest.end };
    if (/^_附件\/[^/]+$/i.test(dest.url)) {
      return { html: '<a href="' + esc('笔记/' + dest.url) + '" target="_blank" rel="noopener">' + label + '</a>', end: dest.end };
    }
    if (!/^(https?:\/\/|mailto:)/i.test(dest.url)) return { html: label, end: dest.end };
    return { html: '<a href="' + dest.url + '" target="_blank" rel="noopener">' + label + '</a>', end: dest.end };
  }
  function inlineLinks(s) {
    let out = '';
    let i = 0;
    while (i < s.length) {
      const ch = s.charAt(i);
      if (ch === '!' && s.charAt(i + 1) === '[') {
        const res = tryLink(s, i, true);
        if (res) { out += res.html; i = res.end; continue; }
      } else if (ch === '[') {
        const res = tryLink(s, i, false);
        if (res) { out += res.html; i = res.end; continue; }
      }
      out += ch;
      i += 1;
    }
    return out;
  }

  /* ===== 行内代码：等长反引号串做定界符（CommonMark 写法——Milkdown 存盘会把
     内容含反引号的行内代码写成 `` `x` `` 这种）。开、闭是等长的反引号串；内容里
     的反引号串长度不能和定界符相同；内容两头各有一个空格、且内容不是全是空格时
     各去掉一个。找不到等长的闭串就按字面输出反引号。内容原样进 codes（反斜杠
     转义不进去——见 unescapePunct），换成 \u0000 占位符往下走。
     被反斜杠转义的反引号不当开定界符（CommonMark：\` 不开代码段，显示字面反引号；
     闭定界符不看转义），连同那个反斜杠原样留给 unescapePunct。和 Milkdown 实测一致：
     \`a\` → 字面 `a`；`a\` → 代码段 a\ */
  function codeSpans(s, codes) {
    let out = '';
    let i = 0;
    while (i < s.length) {
      if (s.charAt(i) === '\\' && i + 1 < s.length) { out += s.slice(i, i + 2); i += 2; continue; }
      if (s.charAt(i) !== '`') { out += s.charAt(i); i += 1; continue; }
      let j = i;
      while (j < s.length && s.charAt(j) === '`') j += 1;
      const n = j - i;
      let k = j;
      let close = -1;
      while (k < s.length) {
        if (s.charAt(k) === '`') {
          let m = k;
          while (m < s.length && s.charAt(m) === '`') m += 1;
          if (m - k === n) { close = k; break; }
          k = m;
        } else {
          k += 1;
        }
      }
      if (close === -1) { out += s.slice(i, j); i = j; continue; }
      let content = s.slice(j, close);
      if (content.length >= 2 && content.charAt(0) === ' ' && content.charAt(content.length - 1) === ' ' && content.trim() !== '') {
        content = content.slice(1, -1);
      }
      codes.push(content);
      out += '\u0000' + (codes.length - 1) + '\u0000';
      i = close + n;
    }
    return out;
  }

  /* ===== 反斜杠转义（Milkdown 存盘时给正文里打出的标点前面加 \）：\ + ASCII 标点
     显示成字面的标点。只在行内文本里处理——围栏代码块不走 inline；行内代码的内容
     已被 codeSpans 摘走、原样保留。\ 后面不是 ASCII 标点时反斜杠保留。
     输入是已转义的文本，所以「\ + 实体」也要认：源码里的 \< 到这里已经是 \&lt;
     （一个真的 & 在转义文本里写作 &amp;，不会混淆）。占位符 \u0002 n \u0002，
     在行内解析的末尾还原成转义后的字面文本，不参与强调 / 白名单 HTML / 链接 */
  const ESC_PUNCT = '!#$%&()*+,-./:;<=>?@[]^_`{|}~"\'\\';
  function unescapePunct(s, escs) {
    let out = '';
    let i = 0;
    while (i < s.length) {
      if (s.charAt(i) === '\\') {
        const ent = s.slice(i + 1).match(/^&(?:amp|lt|gt|quot|#39);/);
        if (ent) {
          escs.push({ '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" }[ent[0]]);
          out += '\u0002' + (escs.length - 1) + '\u0002';
          i += 1 + ent[0].length;
          continue;
        }
        const c = s.charAt(i + 1);
        if (c && ESC_PUNCT.indexOf(c) !== -1) {
          escs.push(c);
          out += '\u0002' + (escs.length - 1) + '\u0002';
          i += 2;
          continue;
        }
      }
      out += s.charAt(i);
      i += 1;
    }
    return out;
  }

  /* ===== 行内解析（输入是已转义的文本）：代码 span → 反斜杠转义 → 白名单 HTML →
     链接 / 图片 → 强调 → 删除线 → 高亮 → 还原。转义放在代码 span 之后、其余步骤
     之前：不会被强调吃掉，也不会把行内代码里的反斜杠处理掉 ===== */
  function inline(text) {
    let s = text;
    const codes = [];
    s = codeSpans(s, codes);
    const escs = [];
    s = unescapePunct(s, escs);
    s = allowedHtml(s);
    s = inlineLinks(s);
    const tags = [];
    s = s.replace(/<a href="[^"]*"(?: target="_blank" rel="noopener")?>|<img src="[^"]*" alt="[^"]*">/g,
      (m) => { tags.push(m); return '\u0001' + (tags.length - 1) + '\u0001'; });
    s = s.replace(/\*\*\*([^*]+)\*\*\*/g, '<strong><em>$1</em></strong>');
    s = s.replace(/___([^_]+)___/g, '<strong><em>$1</em></strong>');
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/__([^_]+)__/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?![*\w])/g, '$1<em>$2</em>');
    s = s.replace(/(^|[^\w])_([^_\s][^_]*?)_(?![\w])/g, '$1<em>$2</em>');
    s = s.replace(/~~([^~]+)~~/g, '<del>$1</del>');
    s = s.replace(/==([^=]+)==/g, '<mark>$1</mark>');
    s = s.replace(/\u0001(\d+)\u0001/g, (m, n) => (tags[+n] !== undefined ? tags[+n] : ''));
    s = s.replace(/\u0000(\d+)\u0000/g, (m, n) => '<code>' + (codes[+n] !== undefined ? codes[+n] : '') + '</code>');
    s = s.replace(/\u0002(\d+)\u0002/g, (m, n) => (escs[+n] !== undefined ? esc(escs[+n]) : ''));
    return s.replace(/[\u0000\u0001\u0002]\d*[\u0000\u0001\u0002]/g, '');
  }

  /* ===== 列表条目行：缩进、记号（- + * / 数字. 数字)）和剩余内容 ===== */
  function listItem(line) {
    let m = /^ *(?:[-+*]|\d{1,9}[.)]) +/.test(line) ? /^(\s*)([-+*]|\d{1,9}[.)]) +(.*)$/.exec(line) : null;
    if (m) return { indent: m[1].length, marker: m[2], content: m[3] };
    m = /^(\s*)([-+*]|\d{1,9}[.)])\s*$/.exec(line);
    if (m) return { indent: m[1].length, marker: m[2], content: '' };
    return null;
  }
  function taskOf(content) {
    const m = /^\[([ xX])\](?: (.*))?$/.exec(content);
    return m ? { checked: m[1].toLowerCase() === 'x', rest: m[2] === undefined ? '' : m[2] } : null;
  }

  const SEP_RE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
  function isHr(line) {
    return /^ {0,3}(?:\*[ \t]*){3,}$/.test(line) || /^ {0,3}(?:-[ \t]*){3,}$/.test(line) || /^ {0,3}(?:_[ \t]*){3,}$/.test(line);
  }
  function fenceOpen(line) {
    const fm = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (fm && (fm[1].charAt(0) === '~' || fm[2].indexOf('`') === -1)) return fm;
    return null;
  }

  /* ===== 分块：把正文按行切成块级单元（渲染和 切单元 共用同一套判定）=====
     返回 [{ type, start, end, items? }]，行下标左闭右开；列表块带 items
     （每个列表项行的下标，文档顺序；任意缩进的列表项行都开新项）。
     列表块的结束：缩进 ≤ 首项缩进的「非列表、非空行」。 */
  function 分块(lines) {
    const blocks = [];
    let i = 0;
    /* 块和块之间只认真正的空行；只有空白的行是内容行——段里用它保留一个空行
       （「第一行 / 一个空格 / 第三行」是一段，中间排一个空行）。列表块内部例外：
       空白行照旧当空行——列表项之间的空行画不出东西，带不带空格都一样 */
    const blank = (l) => l === '';
    const 空白 = (l) => /^\s*$/.test(l);
    while (i < lines.length) {
      if (blank(lines[i])) { i += 1; continue; }
      const start = i;
      const fm = fenceOpen(lines[i]);
      if (fm) {
        const mark = fm[1].charAt(0);
        const closeRe = new RegExp('^ {0,3}\\' + mark + '{' + fm[1].length + ',}\\s*$');
        const info = fm[2].trim().toLowerCase();
        let j = i + 1;
        while (j < lines.length && !closeRe.test(lines[j])) j += 1;
        if (j < lines.length) j += 1;
        blocks.push({ type: info === 'x-html' ? 'frag' : info === 'x-page' ? 'page' : 'code', start: start, end: j });
        i = j;
        continue;
      }
      if (isHr(lines[i])) { blocks.push({ type: 'hr', start: start, end: i + 1 }); i = i + 1; continue; }
      const hm = /^ {0,3}(#{1,6})\s+(.*?)\s*$/.exec(lines[i]);
      if (hm) { blocks.push({ type: 'h', start: start, end: i + 1 }); i = i + 1; continue; }
      if (/^ {0,3}>/.test(lines[i])) {
        let j = i;
        while (j < lines.length && !blank(lines[j]) && /^ {0,3}>/.test(lines[j])) j += 1;
        blocks.push({ type: 'quote', start: start, end: j });
        i = j;
        continue;
      }
      if (listItem(lines[i])) {
        const base = listItem(lines[i]).indent;
        const items = [];
        let j = i;
        while (j < lines.length) {
          if (listItem(lines[j])) { items.push(j); j += 1; continue; }   // 任意缩进的列表项行都开新项
          if (空白(lines[j])) { j += 1; continue; }
          if (lines[j].match(/^ */)[0].length > base) { j += 1; continue; }   // 缩进续行 / 子内容
          break;                                                         // 顶格非列表行：列表块结束
        }
        blocks.push({ type: 'list', start: start, end: j, items: items });
        i = j;
        continue;
      }
      if (lines[i].indexOf('|') !== -1 && i + 1 < lines.length && SEP_RE.test(lines[i + 1]) && lines[i + 1].indexOf('-') !== -1) {
        let j = i + 2;
        while (j < lines.length && !blank(lines[j]) && lines[j].indexOf('|') !== -1 &&
               !listItem(lines[j]) && !/^ {0,3}(#{1,6}\s|`{3,}|~{3,})/.test(lines[j]) &&
               !(j + 1 < lines.length && SEP_RE.test(lines[j + 1]))) j += 1;
        blocks.push({ type: 'table', start: start, end: j });
        i = j;
        continue;
      }
      let j = i;
      while (j < lines.length && !blank(lines[j]) &&
             !/^ {0,3}(`{3,}|~{3,}|#{1,6}\s|&gt;)/.test(lines[j]) && !listItem(lines[j]) &&
             !isHr(lines[j]) &&
             !(lines[j].indexOf('|') !== -1 && j + 1 < lines.length && SEP_RE.test(lines[j + 1]))) {
        j += 1;
      }
      blocks.push({ type: 'p', start: start, end: j });
      i = j;
    }
    return blocks;
  }

  /* ===== 切单元：约定第 12 节的单元切分（和渲染同一套 分块）=====
     单元 = 内容行 + 跟在后面的空行：单元 i 的结束 = 下一个单元第一行的起点
     （或全文末尾），首尾相接铺满整篇 */
  function 切单元(源码) {
    try {
      const prepared = String(源码 === undefined || 源码 === null ? '' : 源码).replace(/\r\n?/g, '\n').replace(/\t/g, '    ');
      const lines = prepared.split('\n');
      const starts = [];
      let off = 0;
      for (const l of lines) { starts.push(off); off += l.length + 1; }
      const blocks = 分块(lines);
      const units = [];
      for (const b of blocks) {
        if (b.type === 'list') {
          for (const s of b.items) units.push({ start: starts[s], end: 0, type: 'list' });
        } else {
          units.push({ start: starts[b.start], end: 0, type: b.type });
        }
      }
      for (let k = 0; k < units.length; k += 1) {
        units[k].end = k + 1 < units.length ? units[k + 1].start : prepared.length;
      }
      return units;
    } catch (err) {
      return [];
    }
  }

  /* ===== 表格 ===== */
  function splitRow(row) {
    let s = row.trim();
    if (s.charAt(0) === '|') s = s.slice(1);
    if (s.length && s.charAt(s.length - 1) === '|') s = s.slice(0, -1);
    const cells = [];
    let cur = '';
    for (let k = 0; k < s.length; k += 1) {
      const ch = s.charAt(k);
      if (ch === '\\' && s.charAt(k + 1) === '|') { cur += '|'; k += 1; continue; }
      if (ch === '|') { cells.push(cur); cur = ''; continue; }
      cur += ch;
    }
    cells.push(cur);
    return cells;
  }
  function 渲染表格(seg) {
    if (seg.length < 2) return '<p>' + seg.map((l) => inline(l)).join('<br>') + '</p>\n';
    const head = splitRow(seg[0]);
    const aligns = splitRow(seg[1]).map((cell) => {
      const t = cell.trim();
      if (/^:-+:$/.test(t)) return 'center';
      if (/^-+:$/.test(t)) return 'right';
      return '';
    });
    const th = (c, k) => '<th' + (aligns[k] ? ' style="text-align:' + aligns[k] + '"' : '') + '>' + inline(c.trim()) + '</th>';
    let out = '<table><thead><tr>' + head.map(th).join('') + '</tr></thead>';
    const rows = seg.slice(2);
    out += '<tbody>' + rows.map((row) => {
      const cells = splitRow(row);
      const td = (c, k) => '<td' + (aligns[k] ? ' style="text-align:' + aligns[k] + '"' : '') + '>' + inline((cells[k] === undefined ? '' : cells[k]).trim()) + '</td>';
      return '<tr>' + head.map((_, k) => td(cells[k] === undefined ? '' : cells[k], k)).join('') + '</tr>';
    }).join('') + '</tbody></table>\n';
    return out;
  }

  /* ===== 列表（渲染 + 切分同源）：任意缩进的列表项行都是一个项节点；缩进的
     非列表行是当前项的续行；同层记号类型变化（无序 ↔ 有序）拆成两个列表。
     序号状态 = { starts: [项起始行下标], next: 起始序号 } 或 null（引用内部不标）。
     树的先序遍历恰好是文档顺序，所以渲染时给每个 <li> 依次取 starts[next]，和
     切单元 的数组下标一一对应 */
  function 渲染列表(seg, 序号状态) {
    const nodes = [];
    const stack = [];
    let lastNode = null;
    let i = 0;
    while (i < seg.length) {
      const it = listItem(seg[i]);
      if (it) {
        const node = { indent: it.indent, marker: it.marker, ordered: /\d/.test(it.marker), content: [it.content], children: [] };
        while (stack.length && stack[stack.length - 1].indent >= node.indent) stack.pop();
        const parent = stack.length ? stack[stack.length - 1] : null;
        if (parent) parent.children.push(node);
        else nodes.push(node);
        stack.push(node);
        lastNode = node;
        i += 1;
        continue;
      }
      if (!/^\s*$/.test(seg[i])) {
        if (!lastNode) { i += 1; continue; }              /* 防御：没有打开的项就丢掉这行 */
        const ind = seg[i].match(/^ */)[0].length;
        lastNode.content.push(seg[i].slice(Math.min(ind, lastNode.indent + lastNode.marker.length + 1)));
      }
      i += 1;
    }
    /* data-u 用共享计数器按先序（= 文档顺序）依次分配，和 切单元 的数组下标一致 */
    const counter = 序号状态 ? { n: 序号状态.next } : null;
    return 渲染列表层(nodes, counter, null);
  }
  function 渲染列表层(nodes, counter, unused) {
    /* 同层里记号类型变化（无序 ↔ 有序）拆成多个列表 */
    let out = '';
    let groupStart = 0;
    for (let idx = 1; idx <= nodes.length; idx += 1) {
      if (idx === nodes.length || nodes[idx].ordered !== nodes[groupStart].ordered) {
        const group = nodes.slice(groupStart, idx);
        const tag = group[0].ordered ? 'ol' : 'ul';
        const inner = group.map((node) => {
          let uAttr = '';
          if (counter) {
            uAttr = ' data-u="' + counter.n + '"';
            counter.n += 1;
          }
          let task = '';
          if (node.content.length) {
            const t = taskOf(node.content[0]);
            if (t) {
              task = '<input type="checkbox" disabled' + (t.checked ? ' checked' : '') + '> ';
              node.content[0] = t.rest;
            }
          }
          let body = 内层块(node.content).replace(/\n+$/, '');
          body = body.replace(/^<p>([\s\S]*?)<\/p>\n?/, '$1');
          const sub = 渲染列表层(node.children, counter, null);
          return '<li' + uAttr + '><div class="note-li-body">' + task + body + '</div>' + sub + '</li>';
        }).join('');
        out += '<' + tag + '>' + inner + '</' + tag + '>\n';
        groupStart = idx;
      }
    }
    return out;
  }

  /* ===== 引用内部的块渲染（不带单元标记：单元只在顶层）===== */
  function 内层块(lines) {
    let out = '';
    let i = 0;
    /* 空行 / 空白行的区分同 分块 */
    const blank = (l) => l === '';
    const 空白 = (l) => /^\s*$/.test(l);
    while (i < lines.length) {
      if (blank(lines[i])) { i += 1; continue; }
      const fm = fenceOpen(lines[i]);
      if (fm) {
        const mark = fm[1].charAt(0);
        const closeRe = new RegExp('^ {0,3}\\' + mark + '{' + fm[1].length + ',}\\s*$');
        const buf = [];
        let j = i + 1;
        while (j < lines.length && !closeRe.test(lines[j])) { buf.push(lines[j]); j += 1; }
        if (j < lines.length) j += 1;
        out += '<pre><code>' + buf.join('\n') + '</code></pre>\n';
        i = j;
        continue;
      }
      if (isHr(lines[i])) { out += '<hr>\n'; i += 1; continue; }
      const hm = /^ {0,3}(#{1,6})\s+(.*?)\s*$/.exec(lines[i]);
      if (hm) {
        const level = hm[1].length;
        out += '<h' + level + '>' + inline(hm[2].replace(/\s+#+\s*$/, '')) + '</h' + level + '>\n';
        i += 1;
        continue;
      }
      if (/^ {0,3}&gt;/.test(lines[i])) {
        const buf = [];
        let j = i;
        while (j < lines.length && !blank(lines[j]) && /^ {0,3}&gt;/.test(lines[j])) { buf.push(lines[j].replace(/^ {0,3}&gt; ?/, '')); j += 1; }
        out += '<blockquote>' + 内层块(buf) + '</blockquote>\n';
        i = j;
        continue;
      }
      if (listItem(lines[i])) {
        const base = listItem(lines[i]).indent;
        const seg = [];
        let j = i;
        while (j < lines.length) {
          if (空白(lines[j])) {
            let k = j + 1;
            while (k < lines.length && 空白(lines[k])) k += 1;
            if (k >= lines.length) { j = k; break; }
            if (listItem(lines[k]) || lines[k].match(/^ */)[0].length > base) { seg.push(lines[j]); j = k; continue; }
            j = k;
            break;
          }
          if (listItem(lines[j]) || lines[j].match(/^ */)[0].length > base) { seg.push(lines[j]); j += 1; continue; }
          break;
        }
        out += 渲染列表(seg, null);
        i = j;
        continue;
      }
      if (lines[i].indexOf('|') !== -1 && i + 1 < lines.length && SEP_RE.test(lines[i + 1]) && lines[i + 1].indexOf('-') !== -1) {
        let j = i + 2;
        while (j < lines.length && !blank(lines[j]) && lines[j].indexOf('|') !== -1 && !listItem(lines[j])) j += 1;
        out += 渲染表格(lines.slice(i, j));
        i = j;
        continue;
      }
      const buf = [];
      let j = i;
      while (j < lines.length && !blank(lines[j]) &&
             !/^ {0,3}(`{3,}|~{3,}|#{1,6}\s|&gt;)/.test(lines[j]) && !listItem(lines[j]) && !isHr(lines[j]) &&
             !(lines[j].indexOf('|') !== -1 && j + 1 < lines.length && SEP_RE.test(lines[j + 1]))) {
        buf.push(lines[j]);
        j += 1;
      }
      if (!buf.length) { i += 1; continue; }
      out += '<p>' + 段落(buf) + '</p>\n';
      i = j;
    }
    return out;
  }
  /* 段落的各行：行间 <br>，换行照排——编辑器里 Shift+回车拆出来的行、只有空格的
     「空行」在阅读态原样显示。行尾两个空格 / 反斜杠是 Markdown 的硬换行记号，
     不显示（输入是已转义的文本） */
  function 段落(seg) {
    return seg.map((l) => inline(l.replace(/(?: {2,}|\\)$/, ''))).join('<br>');
  }

  /* ===== 单个块级单元的渲染（输入是该单元的行，已转义）===== */
  function 渲染块(type, seg) {
    if (type === 'h') {
      const hm = /^ {0,3}(#{1,6})\s+(.*?)\s*$/.exec(seg[0]);
      const level = hm ? hm[1].length : 1;
      const text = hm ? hm[2].replace(/\s+#+\s*$/, '') : (seg[0] || '');
      return '<h' + level + '>' + inline(text) + '</h' + level + '>\n';
    }
    if (type === 'hr') return '<hr>\n';
    if (type === 'quote') {
      const stripped = seg.map((l) => l.replace(/^ {0,3}&gt; ?/, ''));
      return '<blockquote>' + 内层块(stripped) + '</blockquote>\n';
    }
    if (type === 'code' || type === 'frag' || type === 'page') {
      const fm = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(seg[0]);
      const mark = fm ? fm[1].charAt(0) : '`';
      const closeRe = new RegExp('^ {0,3}\\' + mark + '{' + (fm ? fm[1].length : 3) + ',}\\s*$');
      const closed = seg.length > 1 && closeRe.test(seg[seg.length - 1]);
      const buf = closed ? seg.slice(1, -1) : seg.slice(1);
      if (type === 'frag') {
        const m = /^\s*_附件\/([0-9a-z]+)\.html\s*$/i.exec(buf.join('\n'));
        if (m) return fragmentHtml(m[1]);
        return '<pre><code>' + buf.join('\n') + '</code></pre>\n';
      }
      if (type === 'page') return 渲染页面块(buf);
      return '<pre><code>' + buf.join('\n') + '</code></pre>\n';
    }
    if (type === 'table') return 渲染表格(seg);
    if (type === 'list') return 渲染列表(seg, null);
    /* 段落（默认）：各行照排（见 段落） */
    return '<p>' + 段落(seg) + '</p>\n';
  }

  /* ===== 入口：整篇渲染。块级单元套 note-block / data-u / data-type（约定 12.1），
     列表 / 表格 / 代码的内层套 note-block-scroll（超宽横向滚动）===== */
  window.笔记渲染 = function (源码, 选项) {
    let src = '';
    const prevCtx = ctx;
    ctx = (选项 && typeof 选项 === 'object') ? 选项 : null;
    try {
      src = String(源码 === undefined || 源码 === null ? '' : 源码);
      if (!src.trim()) return '';
      const prepared = src.replace(/\r\n?/g, '\n').replace(/\t/g, '    ');
      const lines = prepared.split('\n');
      const blocks = 分块(lines);
      let u = 0;
      let out = '';
      for (const b of blocks) {
        const seg = lines.slice(b.start, b.end).map(esc);
        if (b.type === 'list') {
          const inner = 渲染列表(seg, { next: u });
          u += b.items.length;
          out += '<div class="note-block" data-type="list"><div class="note-block-scroll">' + inner + '</div></div>\n';
          continue;
        }
        const inner = 渲染块(b.type, seg);
        const scroll = (b.type === 'table' || b.type === 'code') ? '<div class="note-block-scroll">' + inner + '</div>' : inner;
        /* 标题块带上层级：样式按层级缩进（编辑时编辑框挂在这一块里，跟着缩进） */
        const hm = b.type === 'h' ? /^ {0,3}(#{1,6})\s/.exec(lines[b.start]) : null;
        const level = hm ? ' data-level="' + hm[1].length + '"' : '';
        out += '<div class="note-block" data-u="' + u + '" data-type="' + b.type + '"' + level + '>' + scroll + '</div>\n';
        u += 1;
      }
      return out;
    } catch (err) {
      try { return '<p>' + esc(src) + '</p>'; } catch (err2) { return ''; }
    } finally {
      ctx = prevCtx;
    }
  };
  window.笔记渲染.切单元 = 切单元;
})();
