/* HTML 分词器（2.3）：把一份 HTML 拆成带源码位置的元素树。浏览器与 Node 共用，放在模板里：
   静态体检（scripts/lib/html-tokens.js 转到这里）、拼页面的源码定位与补丁写回（资源/页面补丁.js）、
   改动日志的核对都用它——三处对「第几个元素、属性在哪一段」的判断必须是同一套。
   只读；不做完整的规范解析，够用为准——标签、属性（带行列和区间）、注释、script / style 的原文、数据块、
   每个元素的直接文本段。套件约束写法：标签都写闭合、不用自闭合；不合规范的报成「结构问题」，别带着病往下查。
   用法：const doc = 页面分词.解析(src)
   返回 {
     根        顶层元素挂在它下面（标签名 "#文档"）
     元素      所有元素，按出现顺序（下标就是「元素序号」，补丁写回按它定位）
     结构问题  [{ 规则, 信息, 行, 列 }]：没闭合、多余的闭标签、自闭合、标签没有结束
     注释      [{ 起点, 终点, 行 }]
     数据块    Map：id → { 元素, 内容, 行, ok, 数据, 错误 }（<script type="application/json" id="…">）
   }
   元素 = {
     标签（小写）, 行, 列,
     起点    开始标签的 "<" 在源码里的下标
     头终点  开始标签的 ">" 之后（不含）
     终点    整个元素结束之后（含结束标签）；没有结束标签时是把它关掉的位置
     尾起点  结束标签的 "<" 在源码里的下标；没有结束标签时等于 终点
     自闭合, 父, 子（子元素）,
     属性    { 名: 值（已解码实体；只写属性名时值是空串）}
     属性位置 { 名: { 行, 列 } }（属性名所在位置，体检报错用）
     属性范围 { 名: { 名起点, 名终点, 值起点, 值终点, 引号, 终点 } }（源码下标：值区间在引号里面；终点是整个属性之后）
     文本段  [{ 起点, 终点, 原文 }]：直接的文本，按出现顺序，只有空白的也算（script / style / title / textarea 是整段内容）
     文本    直接文本拼起来的结果（给体检看）
     文本位置 第一段非空白直接文本的行列
     原文    script / style / textarea / title 的内容
     内容位置 原文起始的行列
   } */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.页面分词 = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const VOID = new Set("area base br col embed hr img input link meta param source track wbr".split(" "));
  const RAW = new Set(["script", "style", "textarea", "title"]);
  /* 结束标签可以省的元素：被父元素的结束标签关掉时不算「没闭合」 */
  const 可省略 = new Set("html head body p li dt dd option optgroup colgroup caption thead tbody tfoot tr td th rt rp".split(" "));
  /* 遇到这些标签开始时，前面没写结束标签的 <p> 算自动关上（规范里的可选标签） */
  const 关闭p的 = new Set("address article aside blockquote details div dl fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hgroup hr main menu nav ol p pre section table ul".split(" "));
  /* 同级之间互相关：新标签开始时，栈顶如果是这几个之一就先关掉 */
  const 同级关闭 = {
    li: ["li"], dt: ["dt", "dd"], dd: ["dt", "dd"], option: ["option"], optgroup: ["option"],
    td: ["td", "th"], th: ["td", "th"], tr: ["td", "th", "tr"],
    thead: ["td", "th", "tr", "thead", "tbody", "tfoot"], tbody: ["td", "th", "tr", "thead", "tbody", "tfoot"], tfoot: ["td", "th", "tr", "thead", "tbody", "tfoot"],
    colgroup: ["col"],
  };
  const RE_END_TAG = /^<\/\s*([a-zA-Z][^\s>/]*)[^>]*>/;
  const RE_START_TAG = /^<([a-zA-Z][^\s>/]*)/;
  const RE_WS = /\s/;

  /* 行起点表：位置 → 行列 */
  function 行起点表(src) {
    const 表 = [0];
    for (let i = 0; i < src.length; i += 1) if (src.charCodeAt(i) === 10) 表.push(i + 1);
    return 表;
  }
  function 行列(表, pos) {
    let lo = 0, hi = 表.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (表[mid] <= pos) lo = mid; else hi = mid - 1;
    }
    return { 行: lo + 1, 列: pos - 表[lo] + 1 };
  }

  /* 属性值里的实体：常见的几个 + 数字形式 */
  function 解码实体(s) {
    if (s.indexOf("&") === -1) return s;
    return s.replace(/&(?:#(\d+)|#x([0-9a-f]+)|(amp|lt|gt|quot|apos|nbsp));?/gi, (all, dec, hex, name) => {
      if (dec) return String.fromCharCode(Number(dec));
      if (hex) return String.fromCharCode(parseInt(hex, 16));
      return { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0" }[name.toLowerCase()];
    });
  }

  /* 标签里属性区的文本 → { 属性, 位置（属性名在属性区里的起点）, 范围（名 / 值在属性区里的区间） } */
  function 解析属性(text) {
    const 属性 = {};
    const 位置 = {};
    const 范围 = {};
    let p = 0;
    while (p < text.length) {
      while (p < text.length && RE_WS.test(text[p])) p += 1;
      if (p >= text.length) break;
      if (text[p] === "/") { p += 1; continue; }
      const s = p;
      while (p < text.length && !/[\s=\/>"']/.test(text[p])) p += 1;
      const name = text.slice(s, p).toLowerCase();
      const 名终点 = p;
      let value = "";
      let q = p;
      while (q < text.length && RE_WS.test(text[q])) q += 1;
      let 值起点 = p, 值终点 = p, 引号 = "", 终点 = p;
      if (q < text.length && text[q] === "=") {
        q += 1;
        while (q < text.length && RE_WS.test(text[q])) q += 1;
        引号 = text[q] === '"' || text[q] === "'" ? text[q] : "";
        if (引号) {
          const e = text.indexOf(引号, q + 1);
          value = text.slice(q + 1, e === -1 ? text.length : e);
          值起点 = q + 1;
          值终点 = e === -1 ? text.length : e;
          终点 = e === -1 ? text.length : e + 1;
          p = 终点;
        } else {
          const vs = q;
          while (q < text.length && !/[\s>]/.test(text[q])) q += 1;
          value = text.slice(vs, q);
          值起点 = vs;
          值终点 = q;
          终点 = q;
          p = q;
        }
      }
      if (!name) { p += 1; continue; }
      if (!(name in 属性)) {
        属性[name] = 解码实体(value);
        位置[name] = s;
        范围[name] = { 名起点: s, 名终点, 值起点, 值终点, 引号, 终点 };
      }
    }
    return { 属性, 位置, 范围 };
  }

  function 解析(src) {
    src = String(src || "");
    const 行起点 = 行起点表(src);
    const 位置 = (pos) => 行列(行起点, pos);
    const 根 = { 标签: "#文档", 属性: {}, 属性位置: {}, 属性范围: {}, 行: 1, 列: 1, 起点: 0, 头终点: 0, 终点: src.length, 尾起点: src.length, 自闭合: false, 父: null, 子: [], 文本: "", 文本位置: null, 文本段: [], 原文: "" };
    const 元素 = [];
    const 结构问题 = [];
    const 注释 = [];
    const 栈 = [根];
    const 顶 = () => 栈[栈.length - 1];
    const n = src.length;

    const 加文本 = (el, s, from) => {
      if (!s) return;
      el.文本 += s;
      el.文本段.push({ 起点: from, 终点: from + s.length, 原文: s });
      if (!el.文本位置 && /\S/.test(s)) {
        const off = s.search(/\S/);
        el.文本位置 = 位置(from + off);
      }
    };
    const 报 = (规则, 信息, pos) => {
      const p = 位置(pos);
      结构问题.push({ 规则, 信息, 行: p.行, 列: p.列 });
    };
    /* 被后面的标签关掉（没写结束标签）：记下它是在哪儿结束的 */
    const 关掉 = (el, at) => {
      el.终点 = at;
      el.尾起点 = at;
    };
    const 自动闭合 = (tag, lt) => {
      const 关 = 同级关闭[tag];
      if (关) { while (栈.length > 1 && 关.indexOf(顶().标签) !== -1) 关掉(栈.pop(), lt); return; }
      if (关闭p的.has(tag)) { while (栈.length > 1 && 顶().标签 === "p") 关掉(栈.pop(), lt); }
    };
    const 闭合 = (tag, pos, len) => {
      let k = -1;
      for (let d = 栈.length - 1; d >= 1; d -= 1) if (栈[d].标签 === tag) { k = d; break; }
      if (k === -1) {
        if (!可省略.has(tag) && !VOID.has(tag)) 报("html.stray-close", "多余的闭标签 </" + tag + ">：前面没有对应的开始标签", pos);
        return;
      }
      while (栈.length > k) {
        const el = 栈.pop();
        el.终点 = pos + len;
        el.尾起点 = pos;
        /* 自闭合写法的元素已经按 html.self-closing 报过，这里不再重复报没闭合 */
        if (el.标签 !== tag && !可省略.has(el.标签) && !el.自闭合) {
          报("html.unclosed", "<" + el.标签 + ">（第 " + el.行 + " 行）没有闭合：在 </" + tag + " 之前就结束了", el.起点);
        }
      }
    };

    let i = 0;
    while (i < n) {
      const lt = src.indexOf("<", i);
      if (lt === -1) { 加文本(顶(), src.slice(i), i); break; }
      加文本(顶(), src.slice(i, lt), i);
      if (src.startsWith("<!--", lt)) {
        const e = src.indexOf("-->", lt + 4);
        const end = e === -1 ? n : e + 3;
        注释.push({ 起点: lt, 终点: end, 行: 位置(lt).行 });
        i = end;
        continue;
      }
      if (src.startsWith("<!", lt) || src.startsWith("<?", lt)) {
        const e = src.indexOf(">", lt);
        i = e === -1 ? n : e + 1;
        continue;
      }
      if (src.startsWith("</", lt)) {
        const m = src.slice(lt, lt + 400).match(RE_END_TAG);
        if (!m) { 加文本(顶(), "<", lt); i = lt + 1; continue; }
        闭合(m[1].toLowerCase(), lt, m[0].length);
        i = lt + m[0].length;
        continue;
      }
      const m = src.slice(lt, lt + 400).match(RE_START_TAG);
      if (!m) { 加文本(顶(), "<", lt); i = lt + 1; continue; }
      const tag = m[1].toLowerCase();
      /* 标签到引号外第一个 > 为止（属性值里的 > 不算） */
      let j = lt + m[0].length;
      let quote = "";
      for (; j < n; j += 1) {
        const c = src[j];
        if (quote) { if (c === quote) quote = ""; } else if (c === '"' || c === "'") quote = c; else if (c === ">") break;
      }
      if (j >= n) { 报("html.tag-unterminated", "<" + tag + "> 标签没有结束（缺 >）", lt); break; }
      const 属性区 = src.slice(lt + m[0].length, j);
      const 自闭合 = /\/\s*$/.test(属性区);
      const a = 解析属性(自闭合 ? 属性区.replace(/\/\s*$/, "") : 属性区);
      const base = lt + m[0].length;
      const el = { 标签: tag, 属性: a.属性, 属性位置: {}, 属性范围: {}, 行: 位置(lt).行, 列: 位置(lt).列, 起点: lt, 头终点: j + 1, 终点: j + 1, 尾起点: j + 1, 自闭合, 父: null, 子: [], 文本: "", 文本位置: null, 文本段: [], 原文: "" };
      Object.keys(a.位置).forEach((name) => {
        el.属性位置[name] = 位置(base + a.位置[name]);
        const r = a.范围[name];
        el.属性范围[name] = { 名起点: base + r.名起点, 名终点: base + r.名终点, 值起点: base + r.值起点, 值终点: base + r.值终点, 引号: r.引号, 终点: base + r.终点 };
      });
      元素.push(el);
      自动闭合(tag, lt);
      el.父 = 顶();
      el.父.子.push(el);
      i = j + 1;
      if (RAW.has(tag)) {
        const low = src.slice(i).toLowerCase();
        const close = low.indexOf("</" + tag);
        const end = close === -1 ? n : i + close;
        el.原文 = src.slice(i, end);
        el.文本段 = el.原文 ? [{ 起点: i, 终点: end, 原文: el.原文 }] : [];
        el.内容位置 = 位置(i);
        if (close === -1) { 报("html.unclosed", "<" + tag + "> 没有闭合", lt); el.终点 = n; el.尾起点 = n; break; }
        const gt = src.indexOf(">", end);
        el.尾起点 = end;
        el.终点 = gt === -1 ? n : gt + 1;
        i = el.终点;
        continue;
      }
      if (VOID.has(tag)) continue;
      if (自闭合) 报("html.self-closing", "<" + tag + " … />：HTML 里这样写不会闭合，后面的内容都会变成它的子元素；写成 <" + tag + " …></" + tag + ">", lt);
      栈.push(el);
    }
    while (栈.length > 1) {
      const el = 栈.pop();
      el.终点 = n;
      el.尾起点 = n;
      if (!可省略.has(el.标签) && !el.自闭合) 报("html.unclosed", "<" + el.标签 + "> 没有闭合（到文件结尾都开着）", el.起点);
    }

    /* 数据块：<script type="application/json" id="…">，内容按 JSON 解析，出错时行号换算成整份文件里的行 */
    const 数据块 = new Map();
    for (const el of 元素) {
      if (el.标签 !== "script" || !el.属性.id) continue;
      if (String(el.属性.type || "").toLowerCase() !== "application/json") continue;
      const 内容 = el.原文;
      const rec = { 元素: el, 内容, 行: el.内容位置.行, ok: false, 数据: undefined, 错误: null };
      try { rec.数据 = JSON.parse(内容); rec.ok = true; } catch (err) { rec.错误 = err && err.message ? err.message : String(err); }
      数据块.set(el.属性.id, rec);
    }
    return { 根, 元素, 结构问题, 注释, 数据块 };
  }

  return { 解析, 解码实体, VOID, RAW };
});
