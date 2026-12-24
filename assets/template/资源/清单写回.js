/* 页面清单保真写回（2.0 P3）：结构没变的文本一个字节不动，只改被编辑的条目。
   用法（浏览器 / Node 均可，无依赖）：
     var r = window.清单写回.写回(原文, 原清单对象, 新清单对象);
     r.ok ? r.文本 : r.错误
   约定：
     - 原清单与新清单里的流程框、页面带不枚举的 __清单来源 标签（用 标记来源 打）；
       标记是 f<框序> / f<框序>:p<页序>，指回原文里的条目。新加的条目不标记或标记不在原文里。
   - 保留所有未改行、注释、空行、行尾注释、换行符；修改的页只重写对象本身（一行一页），
     行尾注释留在原位；原页对象内部的注释移到新页对象上方；新增页追加在数组末尾之前。
   - 调整页面顺序（拖动排序）时整段页面数组按新顺序重写，数组内的注释统一保留在开头，隐藏的条目按新顺序各就各位；
     调整流程框顺序（2.3.6）时整段流程框数组按新顺序重写，每个框前面的注释、空行跟着框走（框要各占一行）。
   - 清空字段：页面条目改了就整体重写该条（增删字段都行）；流程框 / 顶层字段独占一行时整行删除，
     与别的字段挤在同一行时返回 { ok: false, 错误 }。

   隐藏的页面（2.3.6）：清单里注释掉的一行页面条目就是拼清单里的「隐藏」——画布、CLI、体检都看不到它。
     - 读：隐藏条目(原文) 列出每个框里注释掉的页面条目，位 是它在这框全部条目（可见 + 隐藏）里的下标。
       认两种写法：独占一行的行注释（「斜杠斜杠 空格」开头，拼清单写的就是这种，手写注释掉一行也算），和把条目连逗号包起来的块注释；
     - 写：页面带不枚举的 __清单隐藏 标记（标记隐藏）就写成注释掉的一行，没有标记写成可见的一行。
       隐藏 / 显示只动行首那几个字节，条目自己的写法（引号、字段顺序、行尾注释）原样保留；
     - 原清单里的页面数组带不带隐藏条目都行：带了（拼清单）下标按「可见 + 隐藏」算；没带（CLI、拼页面）
       只认可见条目、下标按可见的算——这些调用方看不见隐藏条目，写回时原样保留，调顺序时跟在它前面那一页的后面。 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.清单写回 = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var SOURCE_KEY = "__清单来源";
  var HIDDEN_KEY = "__清单隐藏";
  var 页字段顺序 = ["文件", "名称", "编号", "标题色", "箭头", "箭头文字色", "自动", "行", "列", "叠放", "分支", "锚",
    "标注", "标注名称", "标注名称色", "宽度", "高度"];

  function 标记来源(obj, id) {
    if (!obj || typeof obj !== "object") return obj;
    Object.defineProperty(obj, SOURCE_KEY, { value: String(id), writable: true, configurable: true, enumerable: false });
    return obj;
  }
  function 来源(obj) { return obj && typeof obj === "object" && obj[SOURCE_KEY] ? String(obj[SOURCE_KEY]) : ""; }
  /* 隐藏标记：和来源标记一样不枚举——写进文件的只是「这一行有没有注释掉」，不是一个字段。
     JSON.stringify / clone 之后标记会丢，克隆出来那份要重新打（拼清单的 快照 / 预览 / 保存都各自处理） */
  function 标记隐藏(obj, on) {
    if (!obj || typeof obj !== "object") return obj;
    if (on) Object.defineProperty(obj, HIDDEN_KEY, { value: true, writable: true, configurable: true, enumerable: false });
    else delete obj[HIDDEN_KEY];
    return obj;
  }
  function 是否隐藏(obj) { return !!(obj && typeof obj === "object" && obj[HIDDEN_KEY]); }

  function 值(x) {
    if (typeof x === "string") {
      return "'" + x.replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/\r/g, "\\r")
        .replace(/\n/g, "\\n").replace(/\t/g, "\\t").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029") + "'";
    }
    if (typeof x === "number") return Number.isFinite(x) ? String(x) : "null";
    if (typeof x === "boolean" || x === null) return String(x);
    if (Array.isArray(x)) return "[ " + x.map(值).join(", ") + " ]";
    if (x && typeof x === "object") {
      return "{ " + Object.keys(x).filter(function (k) { return x[k] !== undefined; })
        .map(function (k) { return k + ": " + 值(x[k]); }).join(", ") + " }";
    }
    return "undefined";
  }
  function 页文本(p) {
    var seen = {};
    var keys = [];
    页字段顺序.forEach(function (k) { if (p[k] !== undefined) { keys.push(k); seen[k] = true; } });
    Object.keys(p).forEach(function (k) { if (!seen[k] && p[k] !== undefined) keys.push(k); });
    return "{ " + keys.map(function (k) { return k + ": " + 值(p[k]); }).join(", ") + " }";
  }
  function 同(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
  function 失败(错误) { return { ok: false, 错误: 错误 }; }

  /* ---------- 词法：只读清单静态字面量，注释跳过但记下区间 ---------- */
  function 解码转义(src, i) {
    var e = src.charAt(i + 1);
    var map = { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f", v: "\v", "0": "\0", "\\": "\\", "'": "'", '"': '"', "`": "`" };
    if (Object.prototype.hasOwnProperty.call(map, e)) return { 文本: map[e], 后: i + 2 };
    if (e === "\n") return { 文本: "", 后: i + 2 };
    if (e === "\r") return { 文本: "", 后: src.charAt(i + 2) === "\n" ? i + 3 : i + 2 };
    if (e === "x") {
      var hx = src.slice(i + 2, i + 4);
      if (!/^[0-9a-fA-F]{2}$/.test(hx)) throw new Error("清单字符串里的 \\x 转义不完整");
      return { 文本: String.fromCharCode(parseInt(hx, 16)), 后: i + 4 };
    }
    if (e === "u") {
      if (src.charAt(i + 2) === "{") {
        var end = src.indexOf("}", i + 3);
        var cp = end > 0 ? parseInt(src.slice(i + 3, end), 16) : NaN;
        if (!Number.isFinite(cp) || cp > 0x10FFFF) throw new Error("清单字符串里的 \\u{} 转义不合法");
        return { 文本: String.fromCodePoint(cp), 后: end + 1 };
      }
      var hu = src.slice(i + 2, i + 6);
      if (!/^[0-9a-fA-F]{4}$/.test(hu)) throw new Error("清单字符串里的 \\u 转义不完整");
      return { 文本: String.fromCharCode(parseInt(hu, 16)), 后: i + 6 };
    }
    return { 文本: e, 后: i + 2 };
  }

  function 取词法(src) {
    var tokens = [], comments = [], i = 0, n = src.length;
    function 词(type, value, raw, start, end) { tokens.push({ type: type, value: value, raw: raw, start: start, end: end }); }
    while (i < n) {
      var c = src.charAt(i);
      if (/\s/.test(c)) { i += 1; continue; }
      if (c === "/" && src.charAt(i + 1) === "/") {
        var ls = i;
        i += 2;
        while (i < n && src.charAt(i) !== "\n" && src.charAt(i) !== "\r") i += 1;
        comments.push({ start: ls, end: i, text: src.slice(ls, i) });
        continue;
      }
      if (c === "/" && src.charAt(i + 1) === "*") {
        var bs = i, be = src.indexOf("*/", i + 2);
        if (be < 0) throw new Error("清单里有未闭合的块注释");
        i = be + 2;
        comments.push({ start: bs, end: i, text: src.slice(bs, i) });
        continue;
      }
      if (c === "'" || c === '"' || c === "`") {
        var q = c, s = i, v = "";
        i += 1;
        var closed = false;
        while (i < n) {
          var d = src.charAt(i);
          if (d === q) { i += 1; closed = true; break; }
          if (d === "\\") {
            var esc = 解码转义(src, i);
            v += esc.文本;
            i = esc.后;
            continue;
          }
          if ((d === "\n" || d === "\r") && q !== "`") throw new Error("清单字符串里有未转义的换行");
          if (d === "$" && q === "`" && src.charAt(i + 1) === "{") throw new Error("清单字符串不支持模板插值");
          v += d;
          i += 1;
        }
        if (!closed) throw new Error("清单里有未闭合的字符串");
        词("str", v, src.slice(s, i), s, i);
        continue;
      }
      if ("{}[]:,.=;()".indexOf(c) >= 0) {
        词("punct", c, c, i, i + 1);
        i += 1;
        continue;
      }
      var ws = i;
      while (i < n) {
        c = src.charAt(i);
        if (/\s/.test(c) || "{}[]:,.=;()'\"`".indexOf(c) >= 0) break;
        if (c === "/" && (src.charAt(i + 1) === "/" || src.charAt(i + 1) === "*")) break;
        i += 1;
      }
      if (i === ws) throw new Error("清单里有不支持的字符：" + c);
      var raw = src.slice(ws, i);
      词(/^-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(raw) ? "num" : "word", raw, raw, ws, i);
    }
    return { tokens: tokens, comments: comments };
  }

  /* 语法分析器：从一段文本里读值（对象 / 数组 / 标量），只读纯数据。整份清单和注释里的页面条目共用这一套。
     位置以传进来的这段文本为准（从 0 起） */
  function 语法(src) {
    var lex = 取词法(src), tokens = lex.tokens, p = 0;
    function 看() { return tokens[p]; }
    function 吃(v) {
      var t = tokens[p];
      if (!t || (v !== undefined && t.value !== v)) throw new Error("清单结构不合法：期望 " + (v || "更多内容") + "，实际 " + (t ? t.value : "结束"));
      p += 1;
      return t;
    }
    function 值节点() {
      var t = 看();
      if (!t) throw new Error("清单在值的位置提前结束");
      if (t.value === "{") return 对象();
      if (t.value === "[") return 数组();
      if (t.type === "str" || t.type === "num" || t.type === "word") {
        p += 1;
        return { type: "scalar", raw: src.slice(t.start, t.end), value: t.value, start: t.start, end: t.end };
      }
      throw new Error("清单里有不支持的值：" + t.raw);
    }
    function 对象() {
      var open = 吃("{");
      var props = [], propMap = Object.create(null);
      while (看() && 看().value !== "}") {
        var kt = 看();
        if (!kt || (kt.type !== "word" && kt.type !== "str" && kt.type !== "num")) throw new Error("清单对象里缺字段名");
        p += 1;
        var key = String(kt.value);
        if (propMap[key]) throw new Error("清单对象里字段重复：" + key);
        吃(":");
        var val = 值节点();
        var prop = { key: key, keyStart: kt.start, keyEnd: kt.end, value: val };
        props.push(prop);
        propMap[key] = prop;
        if (看() && 看().value === ",") {
          p += 1;
          if (看() && 看().value === "}") break;
        } else {
          break;
        }
      }
      var close = 吃("}");
      return { type: "object", start: open.start, end: close.end, closeStart: close.start, props: props, propMap: propMap };
    }
    function 数组() {
      var open = 吃("[");
      var elements = [], trailingComma = false;
      while (看() && 看().value !== "]") {
        elements.push(值节点());
        if (看() && 看().value === ",") {
          p += 1;
          trailingComma = true;
          if (看() && 看().value === "]") break;
        } else {
          trailingComma = false;
          break;
        }
      }
      var close = 吃("]");
      return { type: "array", start: open.start, end: close.end, closeStart: close.start, elements: elements, trailingComma: trailingComma };
    }
    return { tokens: tokens, comments: lex.comments, 看: 看, 吃: 吃, 值节点: 值节点, 跳到: function (at) { p = at; } };
  }

  function 解析清单结构(src) {
    if (typeof src !== "string" || !src.trim()) throw new Error("原文为空");
    if (src.charCodeAt(0) === 0xFEFF) throw new Error("原文带 BOM，约定应为无 BOM 的 UTF-8");
    var g = 语法(src), tokens = g.tokens, root = null;
    for (var i = 0; i + 4 < tokens.length; i += 1) {
      if (tokens[i].value === "window" && tokens[i + 1].value === "." && tokens[i + 2].value === "画布清单" && tokens[i + 3].value === "=") {
        g.跳到(i + 4);
        root = g.值节点();
        if (g.看() && g.看().value !== ";") throw new Error("清单赋值后面还有不支持的内容");
        break;
      }
    }
    if (!root || root.type !== "object") throw new Error("没找到 window.画布清单 = { ... }");
    if (!root.propMap["流程框"] || root.propMap["流程框"].value.type !== "array") throw new Error("清单缺 流程框 数组");
    return { tokens: tokens, comments: g.comments, root: root, flow: root.propMap["流程框"].value };
  }

  /* 把一个值节点读成数据（只认字面量：字符串、数字、true / false / null、对象、数组；别的写法抛错） */
  function 求值(node) {
    if (node.type === "object") {
      var o = {};
      node.props.forEach(function (pr) { o[pr.key] = 求值(pr.value); });
      return o;
    }
    if (node.type === "array") return node.elements.map(求值);
    if (node.type === "scalar") {
      if (typeof node.value === "string") return node.value;
      if (node.raw === "true") return true;
      if (node.raw === "false") return false;
      if (node.raw === "null") return null;
      if (/^-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(node.raw)) return Number(node.raw);
    }
    throw new Error("清单里只能写纯数据");
  }

  /* ---------- 文本位置工具 ---------- */
  function 行首(src, pos) { return src.lastIndexOf("\n", pos - 1) + 1; }
  function 换行符(src) { return src.indexOf("\r\n") >= 0 ? "\r\n" : "\n"; }
  function 行缩进(src, pos) {
    var ls = 行首(src, pos), pre = src.slice(ls, pos);
    return /^[ \t]*$/.test(pre) ? pre : "";
  }
  function 删除条目区间(src, node) {
    var ls = 行首(src, node.start);
    var nl = src.indexOf("\n", node.end);
    var lineEnd = nl < 0 ? src.length : nl + 1;
    var pre = src.slice(ls, node.start);
    var suf = src.slice(node.end, nl < 0 ? src.length : nl).replace(/\r$/, "");
    if (/^[ \t]*$/.test(pre) && /^[ \t]*,?[ \t]*(\/\/.*)?$/.test(suf)) return { start: ls, end: lineEnd };
    var e = node.end;
    while (e < src.length && (src.charAt(e) === " " || src.charAt(e) === "\t")) e += 1;
    if (src.charAt(e) === ",") e += 1;
    while (e < src.length && (src.charAt(e) === " " || src.charAt(e) === "\t")) e += 1;
    return { start: node.start, end: e };
  }
  function 对象内部注释(src, ast, node) {
    return ast.comments.filter(function (c) { return c.start >= node.start && c.end <= node.end; });
  }

  function 新页文本(lines, indent, eol) {
    return lines.map(function (t) { return indent + t + "," + eol; }).join("");
  }

  /* 数组末尾追加文本（texts 是不带基础缩进的条目文本；多行条目内部缩进自带） */
  function 追加指令(src, arr, texts, indent, eol, edits) {
    if (!texts.length) return;
    var closeLS = 行首(src, arr.closeStart);
    var closePre = src.slice(closeLS, arr.closeStart);
    if (closeLS === 0 || !/^[ \t]*$/.test(closePre)) {
      /* 同一行的紧凑数组（[ {...} ]）：尾逗号由 追加前补逗号 负责，这里只填条目 */
      edits.push({ start: arr.closeStart, end: arr.closeStart, text: texts.join(", ") });
      return;
    }
    edits.push({ start: closeLS, end: closeLS, text: 新页文本(texts, indent, eol) });
  }
  function 追加前补逗号(src, arr, edits, 末尾原有条目保留) {
    if (!末尾原有条目保留 || !arr.elements.length || arr.trailingComma) return;
    var last = arr.elements[arr.elements.length - 1];
    edits.push({ start: last.end, end: last.end, text: "," });
  }

  /* 字段独占一行（值可以跨行，如多行的 分支 数组）时返回整行区间（含换行），否则 null。
     清空某个字段（例如把流程标题颜色改回「默认」）时要把它整行拿掉。 */
  function 属性行区间(src, prop) {
    var ls = 行首(src, prop.keyStart);
    if (!/^[ \t]*$/.test(src.slice(ls, prop.keyStart))) return null;
    var e = prop.value.end;
    while (e < src.length && (src.charAt(e) === " " || src.charAt(e) === "\t")) e += 1;
    if (src.charAt(e) === ",") e += 1;
    while (e < src.length && (src.charAt(e) === " " || src.charAt(e) === "\t")) e += 1;
    var m = /^(\/\/[^\r\n]*)?(\r?\n|$)/.exec(src.slice(e));
    return m ? { start: ls, end: e + m[0].length } : null;
  }

  /* 标量字段原位替换 / 在锚点字段前补新字段；未知字段若变了就拒绝，避免静默丢数据。
     清空字段：字段独占一行时整行删除（行尾注释一起去掉）；同一行还挤着别的内容时拒绝。 */
  function 修补对象字段(src, oldObj, newObj, node, 结构键, edits, label, eol, 锚点键) {
    var oldKeys = Object.keys(oldObj || {}), newKeys = Object.keys(newObj || {});
    var seen = {};
    oldKeys.concat(newKeys).forEach(function (k) {
      if (seen[k] || k === 结构键) return;
      seen[k] = true;
      var hadOld = Object.prototype.hasOwnProperty.call(oldObj || {}, k);
      var hasNew = Object.prototype.hasOwnProperty.call(newObj || {}, k);
      var prop = node.propMap[k];
      if (!hasNew) {
        if (hadOld && prop) {
          var range = 属性行区间(src, prop);
          if (!range) throw new Error(label + "的字段 " + k + " 和别的字段挤在同一行，清空它需要改成独立一行");
          edits.push({ start: range.start, end: range.end, text: "" });
        }
        return;
      }
      if (!prop) {
        if (hadOld) throw new Error(label + "的字段 " + k + " 在原文里找不到");
        return;                         /* 新增字段统一在下面按锚点插入 */
      }
      if (hadOld && 同(oldObj[k], newObj[k])) return;
      var val = newObj[k];
      if (val !== null && typeof val === "object") throw new Error(label + "的字段 " + k + " 不支持由拼装台改写为对象/数组");
      edits.push({ start: prop.value.start, end: prop.value.end, text: 值(val) });
    });
    var added = [];
    newKeys.forEach(function (k) {
      if (k === 结构键 || !seen[k]) return;
      if (!node.propMap[k] && !Object.prototype.hasOwnProperty.call(oldObj || {}, k)) added.push(k);
    });
    if (!added.length) return;
    var anchor = 锚点键 && node.propMap[锚点键];
    var pos, indent;
    if (anchor) {
      pos = 行首(src, anchor.keyStart);
      indent = src.slice(pos, anchor.keyStart);
      if (!/^[ \t]*$/.test(indent)) throw new Error(label + "新增字段时锚点字段不在独立行");
    } else {
      pos = 行首(src, node.closeStart);
      indent = src.slice(pos, node.closeStart);
      if (!/^[ \t]*$/.test(indent)) throw new Error(label + "新增字段时对象闭合不在独立行");
      anchor = null;
    }
    var text = added.map(function (k) { return indent + k + ": " + 值(newObj[k]) + "," + eol; }).join("");
    edits.push({ start: pos, end: pos, text: text });
  }

  function 解析来源(id) {
    var ins = /^插入:f(\d+):p(\d+)$/.exec(id || "");
    if (ins) return { frame: Number(ins[1]), page: Number(ins[2]), insert: true };
    var m = /^f(\d+)(?::p(\d+))?$/.exec(id || "");
    return m ? { frame: Number(m[1]), page: m[2] === undefined ? null : Number(m[2]) } : null;
  }

  function 流程框文本(f, baseIndent, eol) {
    var i1 = baseIndent + "  ", i2 = baseIndent + "    ";
    var fields = ["名称", "标题色", "标题附注", "标题附注色"].filter(function (k) { return f[k] !== undefined; });
    Object.keys(f).forEach(function (k) { if (k !== "页面" && fields.indexOf(k) < 0 && f[k] !== undefined) fields.push(k); });
    var lines = ["{", i1 + "名称: " + 值(f.名称) + ","];
    fields.forEach(function (k) { if (k !== "名称") lines.push(i1 + k + ": " + 值(f[k]) + ","); });
    lines.push(i1 + "页面: [");
    (f.页面 || []).forEach(function (p) { lines.push(i2 + 页文本(p) + ","); });
    lines.push(i1 + "],");
    lines.push(baseIndent + "}");
    return lines.join(eol);
  }

  /* ---------- 隐藏的页面条目：框的「页面」数组里注释掉的一行 ---------- */
  /* 每条条目一份记录（可见的、隐藏的同一种）：
       hidden 是否隐藏；node 语法节点（可见的才有）；comment 注释（隐藏的才有）；
       start / end 对象本身的起止；hasComma 对象后面有没有紧跟一个逗号，commaEnd 那个逗号的后一位置（没有逗号 = end）；
       own 独占一行；single 对象只占一行；block 是块注释包住的隐藏条目；
       lineStart / lineEnd / indent 这一行；尾 逗号后面到行尾的文字（行尾注释）；页 隐藏条目读出来的数据 */
  function 可见条目(src, node) {
    var e = node.end;
    while (e < src.length && (src.charAt(e) === " " || src.charAt(e) === "\t")) e += 1;
    var hasComma = src.charAt(e) === ",";
    if (hasComma) e += 1;
    var ls = 行首(src, node.start), nl = src.indexOf("\n", node.end), le = nl < 0 ? src.length : nl;
    var firstNl = src.indexOf("\n", ls), indent = 行缩进(src, node.start), rest = src.slice(e, le).replace(/\r$/, "");
    return {
      hidden: false, node: node, comment: null, start: node.start, end: node.end, commaEnd: e, hasComma: hasComma, 页: null, block: false,
      lineStart: ls, lineEnd: le, indent: indent, 尾: rest,
      single: firstNl < 0 || firstNl >= node.end,
      own: !!indent && /^[ \t]*(\/\/[^\r\n]*)?$/.test(rest)
    };
  }

  /* 注释 c 是不是一条注释掉的页面条目。行注释要独占一行；块注释在哪都行（一行的中间也包得住）。
     对象后面只许跟一个逗号，再后面只能是空白或注释；没有 文件 字段的不是页面条目 */
  function 注释条目(src, c) {
    var line = c.text.charAt(1) === "/", inner;
    if (line) {
      if (!/^[ \t]*$/.test(src.slice(行首(src, c.start), c.start))) return null;   /* 行尾的注释里碰巧像个对象，不算 */
      inner = c.text.slice(2);
    } else {
      if (c.text.slice(-2) !== "*/") return null;
      inner = c.text.slice(2, -2);
    }
    var lead = inner.length - inner.replace(/^\s+/, "").length;
    if (inner.charAt(lead) !== "{") return null;
    var node;
    try { node = 语法(inner.slice(lead)).值节点(); } catch (err) { return null; }
    if (node.type !== "object") return null;
    var rest = inner.slice(lead + node.end), k = 0;
    while (rest.charAt(k) === " " || rest.charAt(k) === "\t") k += 1;
    var hasComma = rest.charAt(k) === ",";
    if (hasComma) k += 1;
    var 值;
    try {
      if (取词法(rest.slice(k)).tokens.length) return null;
      值 = 求值(node);
    } catch (err) { return null; }
    if (!值 || typeof 值 !== "object" || Array.isArray(值) || !("文件" in 值)) return null;
    var base = c.start + 2, ls = 行首(src, c.start);
    var nl = line ? c.end : src.indexOf("\n", c.end), le = nl < 0 ? src.length : nl;
    var after = line ? "" : src.slice(c.end, le).replace(/\r$/, "");
    return {
      hidden: true, node: null, comment: c, start: base + lead, end: base + lead + node.end,
      commaEnd: base + lead + node.end + k, hasComma: hasComma, 页: 值, block: !line,
      lineStart: ls, lineEnd: le, indent: src.slice(ls, c.start), 尾: line ? rest.slice(k) : after,
      single: true,
      own: /^[ \t]*$/.test(src.slice(ls, c.start)) && (line || /^[ \t]*(\/\/[^\r\n]*)?$/.test(after))
    };
  }

  /* 框的「页面」数组里按原文顺序排好的全部条目：可见的 + 隐藏的（条目内部的注释不算条目） */
  function 扩展条目(src, ast, pArr) {
    var out = pArr.elements.map(function (n) { return 可见条目(src, n); });
    ast.comments.forEach(function (c) {
      if (c.start < pArr.start || c.end > pArr.end) return;
      if (out.some(function (e) { return c.start >= e.start && c.end <= e.end; })) return;
      var h = 注释条目(src, c);
      if (h) out.push(h);
    });
    out.sort(function (a, b) { return a.start - b.start; });
    return out;
  }

  /* 隐藏条目(原文) → [{ 框, 位, 页, 可见数 }]：第 框 条流程里注释掉的页面条目，位 是它在这框全部条目里的下标，
     可见数 是这框里没注释掉的条目数（拼清单拿它核对：页面读到的清单和这份原文是不是同一版） */
  function 隐藏条目(原文) {
    var ast = 解析清单结构(原文), out = [];
    ast.flow.elements.forEach(function (fn, fi) {
      if (!fn || fn.type !== "object" || !fn.propMap["页面"] || fn.propMap["页面"].value.type !== "array") return;
      var pArr = fn.propMap["页面"].value;
      扩展条目(原文, ast, pArr).forEach(function (e, k) {
        if (e.hidden) out.push({ 框: fi, 位: k, 页: e.页, 可见数: pArr.elements.length });
      });
    });
    return out;
  }

  function 整行区间(src, pos) {
    var ls = 行首(src, pos), nl = src.indexOf("\n", pos);
    return nl < 0 ? { start: ls, end: src.length } : { start: ls, end: nl + 1 };
  }
  function 条目文本(p) { return (是否隐藏(p) ? "// " : "") + 页文本(p); }
  /* 整段重写时一行页面怎么写：可见的原样一行；隐藏的写成注释掉的一行（没改过的隐藏条目把原来的注释原样搬过去） */
  function 行文本(p, e, indent, eol) {
    if (!是否隐藏(p)) return indent + 页文本(p) + "," + eol;
    if (e && e.hidden && 同(e.页, p)) return indent + e.comment.text + eol;
    return indent + "// " + 页文本(p) + "," + (e ? e.尾 : "") + eol;
  }

  /* 页面顺序变了：整段「页面」数组按新顺序重写。不是条目的注释统一留在开头。
     带隐藏条目的调用方（拼清单）按它给的顺序各就各位；不带的（CLI）看不见隐藏条目——
     每条跟在原文里它前面最近的一张还留着的页面后面，前面没有的留在开头 */
  function 重写页面数组(src, ast, rec, order, used, eol) {
    var pArr = rec.node.propMap["页面"].value, ext = rec.ext;
    var itemIndent = rec.pageNodes.length ? 行缩进(src, rec.pageNodes[0].start) : "        ";
    if (!itemIndent) itemIndent = "        ";
    var closeIndent = src.slice(行首(src, pArr.closeStart), pArr.closeStart);
    if (!/^[ \t]*$/.test(closeIndent)) closeIndent = "";
    var innerComments = ast.comments.filter(function (c) {
      return c.start >= pArr.start && c.end <= pArr.end && !ext.some(function (e) { return e.comment === c; });
    });
    var head = innerComments.length
      ? innerComments.map(function (c) { return itemIndent + c.text.split(/\r?\n/).join(eol + itemIndent); }).join(eol) + eol
      : "";
    var body = "";
    if (rec.extended) {
      order.forEach(function (it) { body += 行文本(it.p, it.slot >= 0 ? ext[it.slot] : null, itemIndent, eol); });
    } else {
      var anchors = ext.map(function (e, k) {
        if (!e.hidden) return null;
        for (var i = k - 1; i >= 0; i -= 1) if (ext[i].real >= 0 && used[rec.realSlot[ext[i].real]]) return rec.realSlot[ext[i].real];
        return "top";
      });
      ext.forEach(function (e, k) { if (anchors[k] === "top") body += itemIndent + e.comment.text + eol; });
      order.forEach(function (it) {
        body += 行文本(it.p, it.slot >= 0 ? ext[it.slot] : null, itemIndent, eol);
        ext.forEach(function (e, k) { if (anchors[k] === it.slot) body += itemIndent + e.comment.text + eol; });
      });
    }
    return "[" + eol + head + body + closeIndent + "]";
  }

  /* 流程框数组按新清单的顺序重排：每个框连同它前面的注释、空行，从上一框的下一行到「},」那一行整块搬
     （第一个框前面的注释也跟着第一个框走——写在框上面的多半是「// 某流程」这样的标签）；最后一个框后面的留在结尾。
     框挤在同一行的写法调不了，报错 */
  function 重排流程框(text, 新清单, usedFrames, oldFrames, newFrameObjs) {
    var ast = 解析清单结构(text), arr = ast.flow, els = arr.elements;
    var survivors = oldFrames.filter(function (r) { return usedFrames[r.index]; });
    var 同一行 = "流程框和别的内容写在同一行上，调整顺序需要每个流程框各占一行";
    if (!els.length || els.length !== survivors.length + newFrameObjs.length) throw new Error("内部错误：流程框数量对不上，没法调整顺序");
    var openNl = text.indexOf("\n", arr.start), bodyStart = openNl + 1;
    if (openNl < 0 || openNl >= arr.closeStart || !/^[ \t]*(\/\/[^\r\n]*)?\r?$/.test(text.slice(arr.start + 1, openNl))) throw new Error(同一行);
    var closeLS = 行首(text, arr.closeStart), closeIndent = text.slice(closeLS, arr.closeStart);
    if (!/^[ \t]*$/.test(closeIndent)) closeIndent = "";
    var segs = els.map(function (el, i) {
      if (!行缩进(text, el.start) || el.end > closeLS) throw new Error("第 " + (i + 1) + " 个" + 同一行);
      var e = el.end;
      while (e < text.length && (text.charAt(e) === " " || text.charAt(e) === "\t")) e += 1;
      if (text.charAt(e) === ",") e += 1;
      var m = /^[ \t]*(\/\/[^\r\n]*)?(\r?\n|$)/.exec(text.slice(e));
      if (!m) throw new Error("第 " + (i + 1) + " 个" + 同一行);
      return { start: 0, end: e + m[0].length };
    });
    segs.forEach(function (s, i) { s.start = i ? segs[i - 1].end : bodyStart; });
    var idxOf = {};
    survivors.forEach(function (r, k) { idxOf[r.index] = k; });
    var taken = {}, body = "";
    新清单.流程框.forEach(function (f) {
      var k = newFrameObjs.indexOf(f), id = 来源(f), parsed = id ? 解析来源(id) : null;
      if (k >= 0) k += survivors.length;                        /* 新框在 ① 里追加在存活下来的旧框后面 */
      else k = parsed && parsed.page === null && idxOf[parsed.frame] !== undefined ? idxOf[parsed.frame] : -1;
      if (k < 0 || k >= els.length) throw new Error("内部错误：流程框对不上原文，没法调整顺序");
      if (taken[k]) throw new Error("流程框来源标记重复：" + (id || ""));
      taken[k] = true;
      body += text.slice(segs[k].start, segs[k].end);
    });
    return text.slice(0, bodyStart) + body + text.slice(segs[segs.length - 1].end, closeLS) + closeIndent + "]" + text.slice(arr.end);
  }

  function 写回(原文, 原清单, 新清单) {
    try {
      if (!原清单 || !新清单 || !Array.isArray(原清单.流程框) || !Array.isArray(新清单.流程框)) return 失败("原清单或新清单缺 流程框 数组");
      var ast = 解析清单结构(原文);
      var flow = ast.flow;
      var framesAst = flow.elements;
      if (framesAst.length !== 原清单.流程框.length) return 失败("原文里的流程框数量与原清单不一致（可能不是同一版本的原文）");
      var eol = 换行符(原文);
      var edits = [];

      var oldFrames = [], frameById = Object.create(null);
      原清单.流程框.forEach(function (f, fi) {
        var fn = framesAst[fi];
        if (!fn || fn.type !== "object" || !fn.propMap["页面"] || fn.propMap["页面"].value.type !== "array") {
          throw new Error("原文第 " + (fi + 1) + " 个流程框结构不完整（缺页面数组）");
        }
        var pages = Array.isArray(f.页面) ? f.页面 : [];
        var pnodes = fn.propMap["页面"].value.elements;
        var ext = 扩展条目(原文, ast, fn.propMap["页面"].value);
        /* 原文里有注释掉的条目、调用方的页面数组又正好是「可见 + 隐藏」的长度：调用方带着隐藏条目（拼清单）。
           其余情况都按只认可见条目算（CLI、拼页面）；原文没有隐藏条目时两种算法本来就一样 */
        var extended = ext.length !== pnodes.length && pages.length === ext.length;
        if (pages.length !== (extended ? ext.length : pnodes.length)) throw new Error("原文第 " + (fi + 1) + " 个流程框的页面数与原清单不一致");
        /* slot = 条目在原文「全部条目」里的下标：slotOf[调用方下标] → slot；realSlot[可见条目下标] → slot；origOf[slot] → 调用方下标（-1 = 调用方不认识） */
        var slotOf = [], realSlot = [], origOf = [], j = 0, k;
        for (k = 0; k < ext.length; k += 1) {
          if (ext[k].node) { ext[k].real = j; realSlot[j] = k; j += 1; } else ext[k].real = -1;
          if (extended) { slotOf[k] = k; origOf[k] = k; }
          else if (ext[k].real >= 0) { slotOf[ext[k].real] = k; origOf[k] = ext[k].real; }
          else origOf[k] = -1;
        }
        var rec = { index: fi, obj: f, node: fn, pages: pages, pageNodes: pnodes, ext: ext, extended: extended, slotOf: slotOf, realSlot: realSlot, origOf: origOf };
        oldFrames.push(rec);
        frameById[fi] = rec;
      });

      /* ① 对齐新框：原有框按来源标记找回原文里的位置。框的顺序可以变、新框可以夹在中间（2.3.6）：
         这里先按「旧框保序、新框追加在末尾」各就各位，最后（⑥）再把整段流程框按新顺序重排 */
      var usedFrames = {}, lastOldFrame = -1, seenNewFrame = false, newFrameObjs = [], 框顺序变了 = false;
      var framePlan = [];
      新清单.流程框.forEach(function (f, idx) {
        var id = 来源(f), parsed = id ? 解析来源(id) : null;
        if (parsed && parsed.page === null && frameById[parsed.frame]) {
          if (seenNewFrame || parsed.frame <= lastOldFrame) 框顺序变了 = true;
          if (usedFrames[parsed.frame]) throw new Error("流程框来源标记重复：" + id);
          usedFrames[parsed.frame] = true;
          lastOldFrame = parsed.frame;
          framePlan.push({ kind: "old", rec: frameById[parsed.frame], obj: f });
        } else {
          seenNewFrame = true;
          newFrameObjs.push(f);
          framePlan.push({ kind: "new", obj: f });
        }
      });

      /* ② 删除的旧框（整块删除，框内页面不再单独处理） */
      oldFrames.forEach(function (rec) {
        if (usedFrames[rec.index]) return;
        edits.push(Object.assign({ text: "" }, 删除条目区间(原文, rec.node)));
      });

      /* ③ 逐框处理：旧框补字段、删改增页；新框整体在流程框数组末尾生成 */
      framePlan.forEach(function (plan) {
        if (plan.kind !== "old") return;
        var rec = plan.rec, f = plan.obj;
        修补对象字段(原文, rec.obj, f, rec.node, "页面", edits, "流程框「" + (rec.obj.名称 || rec.index + 1) + "」", eol, "页面");
        var origPages = rec.pages, pArr = rec.node.propMap["页面"].value, ext = rec.ext, slotOf = rec.slotOf;
        var used = {}, lastSlot = -1, seenNew = false, insertAfter = {}, order = [], 顺序变了 = false;

        (f.页面 || []).forEach(function (p) {
          var id = 来源(p), parsed = id ? 解析来源(id) : null;
          if (parsed && parsed.insert) {
            /* 插入标记「插入:f框:p页」：把新页插到原页所在行之后，不动相邻页与注释。 */
            if (parsed.frame !== rec.index || slotOf[parsed.page] === undefined) throw new Error("插入目标页不存在或不在同一流程框：" + id);
            if (!insertAfter[parsed.page]) insertAfter[parsed.page] = [];
            insertAfter[parsed.page].push(条目文本(p));
            return;
          }
          var slot = parsed && parsed.frame === rec.index ? slotOf[parsed.page] : undefined;
          if (slot === undefined) { seenNew = true; order.push({ p: p, slot: -1 }); return; }
          if (seenNew || slot <= lastSlot) 顺序变了 = true;
          if (used[slot]) throw new Error("页面来源标记重复：" + id);
          used[slot] = true;
          lastSlot = slot;
          order.push({ p: p, slot: slot });
        });

        /* 顺序变了（拖动排序、隐藏的条目挪了地方）：整段页面数组按新顺序重写，注释留在开头 */
        if (顺序变了) {
          edits.push({ start: pArr.start, end: pArr.end, text: 重写页面数组(原文, ast, rec, order, used, eol) });
          return;
        }

        /* 新页面（带隐藏标记的也算）排在后面的条目前面要靠逗号隔开：原来没带逗号的条目显示时据此补一个 */
        var 新页数 = order.filter(function (it) { return it.slot < 0; }).length;
        order.forEach(function (it) {
          if (it.slot < 0) return;
          var p = it.p, e = ext[it.slot], orig = origPages[rec.origOf[it.slot]];
          var now = 是否隐藏(p), same = 同(orig, p);
          if (same && now === e.hidden) return;              /* 没改：这一行原样留着（隐藏的也原样留着） */
          var text = 页文本(p);
          if (!e.hidden && !now) {
            /* 可见 → 可见：只换对象本身，对象里面的注释挪到新对象上方，行尾注释留在原位 */
            var inner = 对象内部注释(原文, ast, e.node), indent = 行缩进(原文, e.node.start);
            edits.push({ start: e.node.start, end: e.node.end, text: (inner.length ? inner.map(function (c) { return c.text + eol + indent; }).join("") : "") + text });
          } else if (!e.hidden) {
            if (e.own && e.single) {
              /* 隐藏：独占一行的一行条目只在行首加「// 」，别的一个字节不动 */
              if (!same) edits.push({ start: e.start, end: e.end, text: text });
              edits.push({ start: e.lineStart + e.indent.length, end: e.lineStart + e.indent.length, text: "// " });
            } else {
              /* 占多行、或和别的条目挤在同一行：行注释包不住，用块注释把条目连逗号一起包起来（没改过就包原文） */
              edits.push({ start: e.start, end: e.commaEnd, text: "/* " + (same ? 原文.slice(e.start, e.commaEnd) : text + (e.hasComma ? "," : "")) + " */" });
            }
          } else if (now) {
            /* 隐藏 → 隐藏：只换注释里的对象 */
            edits.push({ start: e.start, end: e.commaEnd, text: text + (e.hasComma ? "," : "") });
          } else {
            /* 显示：只去掉注释记号，条目原样露出来（隐藏再显示，一个字节不差） */
            var needComma = !e.hasComma && (新页数 > 0 || ext.some(function (x) { return x.start > e.end; }));
            edits.push({ start: e.comment.start, end: e.start, text: "" });                /* 行首的「//」或「/*」 */
            if (!same) edits.push({ start: e.start, end: e.end, text: text });
            if (e.block) edits.push({ start: e.end, end: e.comment.end, text: e.hasComma || needComma ? "," : "" });   /* 收尾的「*／」，注释里的逗号一并去掉再补回 */
            else if (needComma) edits.push({ start: e.end, end: e.end, text: "," });
          }
        });

        /* 调用方删掉的条目：可见的删那一行（原有的删法），隐藏的删掉那行注释；调用方不认识的隐藏条目留着 */
        ext.forEach(function (e, k) {
          if (rec.origOf[k] < 0 || used[k]) return;
          edits.push(Object.assign({ text: "" }, e.hidden ? (e.own ? 整行区间(原文, e.comment.start) : { start: e.comment.start, end: e.comment.end }) : 删除条目区间(原文, e.node)));
        });

        Object.keys(insertAfter).forEach(function (afterKey) {
          var ai = Number(afterKey), slot = slotOf[ai];
          if (slot === undefined || !used[slot]) throw new Error("插入位置所在页面已被删除：" + afterKey);
          var targetNode = rec.pageNodes[ai];
          var ind = 行缩进(原文, targetNode.start) || "        ";
          if (ai === origPages.length - 1 && !pArr.trailingComma) {
            edits.push({ start: targetNode.end, end: targetNode.end, text: "," });   /* 原最后一页无逗号时补上 */
          }
          var nl = 原文.indexOf("\n", targetNode.end);
          var pos = nl < 0 ? 原文.length : nl + 1;
          edits.push({ start: pos, end: pos, text: (nl < 0 ? eol : "") + 新页文本(insertAfter[afterKey], ind, eol) });
        });

        var appended = order.filter(function (it) { return it.slot < 0; }).map(function (it) { return 条目文本(it.p); });
        if (appended.length) {
          var lastReal = rec.pageNodes.length - 1;
          var lastSurvives = lastReal >= 0 && !!used[rec.realSlot[lastReal]];
          追加前补逗号(原文, pArr, edits, lastSurvives);
          var indent = rec.pageNodes.length ? 行缩进(原文, rec.pageNodes[0].start) : "        ";
          if (!indent) indent = "        ";
          追加指令(原文, pArr, appended, indent, eol, edits);
        }
      });

      /* ④ 新流程框：按流程框数组的缩进生成，追加到末尾 */
      var appendedFrames = [];
      if (newFrameObjs.length) {
        var frameIndent = flow.elements.length ? 行缩进(原文, flow.elements[0].start) : "    ";
        if (!frameIndent) frameIndent = "    ";
        newFrameObjs.forEach(function (f) { appendedFrames.push(流程框文本(f, frameIndent, eol)); });
        var lastFrameSurvives = oldFrames.length > 0 && !!usedFrames[oldFrames.length - 1];
        追加前补逗号(原文, flow, edits, lastFrameSurvives);
        追加指令(原文, flow, appendedFrames, frameIndent, eol, edits);
      }

      /* ⑤ 顶层字段（标题 / 导出文件名 / 画布大标题等） */
      修补对象字段(原文, 原清单, 新清单, ast.root, "流程框", edits, "画布清单", eol, "流程框");

      edits.sort(function (a, b) { return (b.start - a.start) || (b.end - a.end); });
      var out = 原文, appliedStart = Infinity;
      edits.forEach(function (e) {
        if (e.end > appliedStart) throw new Error("内部错误：写回区间重叠");
        out = out.slice(0, e.start) + e.text + out.slice(e.end);
        appliedStart = e.start;
      });
      /* ⑥ 流程框换了顺序：各框里面的改动上面已经落进 out，这里把整段流程框按新顺序重排 */
      if (框顺序变了) out = 重排流程框(out, 新清单, usedFrames, oldFrames, newFrameObjs);
      解析清单结构(out);                   /* 复核结果仍是合法清单 */
      return { ok: true, 文本: out, 修改: edits.length + (框顺序变了 ? 1 : 0) };
    } catch (err) {
      return 失败(String(err && err.message || err));
    }
  }

  return { 写回: 写回, 解析清单结构: 解析清单结构, 标记来源: 标记来源, 来源: 来源, 页文本: 页文本, 值: 值, 属性行区间: 属性行区间,
    标记隐藏: 标记隐藏, 是否隐藏: 是否隐藏, 隐藏条目: 隐藏条目 };
});
