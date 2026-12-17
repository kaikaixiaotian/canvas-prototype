/* 页面清单保真写回（2.0 P3）：结构没变的文本一个字节不动，只改被编辑的条目。
   用法（浏览器 / Node 均可，无依赖）：
     var r = window.清单写回.写回(原文, 原清单对象, 新清单对象);
     r.ok ? r.文本 : r.错误
   约定：
     - 原清单与新清单里的流程框、页面带不枚举的 __清单来源 标签（用 标记来源 打）；
       标记是 f<框序> / f<框序>:p<页序>，指回原文里的条目。新加的条目不标记或标记不在原文里。
   - 保留所有未改行、注释、空行、行尾注释、换行符；修改的页只重写对象本身（一行一页），
     行尾注释留在原位；原页对象内部的注释移到新页对象上方；新增页追加在数组末尾之前。
   - 调整页面顺序（拖动排序）时整段页面数组按新顺序重写，数组内的注释统一保留在开头；
     流程框之间仍不支持调顺序。
   - 清空字段：页面条目改了就整体重写该条（增删字段都行）；流程框 / 顶层字段独占一行时整行删除，
     与别的字段挤在同一行时返回 { ok: false, 错误 }。 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.清单写回 = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var SOURCE_KEY = "__清单来源";
  var 页字段顺序 = ["文件", "名称", "编号", "标题色", "箭头", "箭头文字色", "自动", "行", "列", "叠放", "分支", "锚",
    "标注", "标注名称", "标注名称色", "宽度", "高度"];

  function 标记来源(obj, id) {
    if (!obj || typeof obj !== "object") return obj;
    Object.defineProperty(obj, SOURCE_KEY, { value: String(id), writable: true, configurable: true, enumerable: false });
    return obj;
  }
  function 来源(obj) { return obj && typeof obj === "object" && obj[SOURCE_KEY] ? String(obj[SOURCE_KEY]) : ""; }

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

  function 解析清单结构(src) {
    if (typeof src !== "string" || !src.trim()) throw new Error("原文为空");
    if (src.charCodeAt(0) === 0xFEFF) throw new Error("原文带 BOM，约定应为无 BOM 的 UTF-8");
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
        return { type: "scalar", raw: src.slice(t.start, t.end), start: t.start, end: t.end };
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

    var root = null;
    for (var i = 0; i + 4 < tokens.length; i += 1) {
      if (tokens[i].value === "window" && tokens[i + 1].value === "." && tokens[i + 2].value === "画布清单" && tokens[i + 3].value === "=") {
        p = i + 4;
        root = 值节点();
        if (p < tokens.length && tokens[p].value !== ";") throw new Error("清单赋值后面还有不支持的内容");
        break;
      }
    }
    if (!root || root.type !== "object") throw new Error("没找到 window.画布清单 = { ... }");
    if (!root.propMap["流程框"] || root.propMap["流程框"].value.type !== "array") throw new Error("清单缺 流程框 数组");
    return { tokens: tokens, comments: lex.comments, root: root, flow: root.propMap["流程框"].value };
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

  function 写回(原文, 原清单, 新清单) {
    try {
      if (!原清单 || !新清单 || !Array.isArray(原清单.流程框) || !Array.isArray(新清单.流程框)) return 失败("原清单或新清单缺 流程框 数组");
      var ast = 解析清单结构(原文);
      var flow = ast.flow;
      var framesAst = flow.elements;
      if (framesAst.length !== 原清单.流程框.length) return 失败("原文里的流程框数量与原清单不一致（可能不是同一版本的原文）");
      var eol = 换行符(原文);
      var edits = [];

      var oldFrames = [], frameById = Object.create(null), pageById = Object.create(null);
      原清单.流程框.forEach(function (f, fi) {
        var fn = framesAst[fi];
        if (!fn || fn.type !== "object" || !fn.propMap["页面"] || fn.propMap["页面"].value.type !== "array") {
          throw new Error("原文第 " + (fi + 1) + " 个流程框结构不完整（缺页面数组）");
        }
        var pages = Array.isArray(f.页面) ? f.页面 : [];
        var pnodes = fn.propMap["页面"].value.elements;
        if (pages.length !== pnodes.length) throw new Error("原文第 " + (fi + 1) + " 个流程框的页面数与原清单不一致");
        var rec = { index: fi, obj: f, node: fn, pages: pages, pageNodes: pnodes };
        oldFrames.push(rec);
        frameById[fi] = rec;
        pages.forEach(function (p, pi) { pageById[fi + ":" + pi] = p; });
      });

      /* ① 对齐新框：原有框必须保序、新框只能追加在末尾 */
      var usedFrames = {}, lastOldFrame = -1, seenNewFrame = false, newFrameObjs = [];
      var framePlan = [];
      新清单.流程框.forEach(function (f, idx) {
        var id = 来源(f), parsed = id ? 解析来源(id) : null;
        if (parsed && parsed.page === null && frameById[parsed.frame]) {
          if (seenNewFrame) throw new Error("新流程框只能追加在末尾，暂不支持插入到已有流程框之间");
          if (parsed.frame <= lastOldFrame) throw new Error("暂不支持调整流程框顺序");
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
        var origPages = rec.pages;
        var pArr = rec.node.propMap["页面"].value;
        var usedPages = {}, lastOldPage = -1, seenNewPage = false, appended = [], insertAfter = {};

        /* 顺序变了（拖动排序）：整段页面数组按新顺序重写，数组里的注释统一保留在开头。
           2.0 拼清单要支持「拖一下换顺序」，不再拒绝。 */
        var 顺序变了 = false;
        (function () {
          var last = -1, seenNew = false;
          (f.页面 || []).forEach(function (p) {
            var id = 来源(p), parsed = id ? 解析来源(id) : null;
            var isOld = parsed && parsed.frame === rec.index && parsed.page !== null && origPages[parsed.page] && !parsed.insert;
            if (!isOld) { seenNew = true; return; }
            if (seenNew || parsed.page <= last) 顺序变了 = true;
            last = parsed.page;
          });
        })();
        if (顺序变了) {
          var itemIndent = origPages.length ? 行缩进(原文, rec.pageNodes[0].start) : "        ";
          if (!itemIndent) itemIndent = "        ";
          var closeIndent = 原文.slice(行首(原文, pArr.closeStart), pArr.closeStart);
          if (!/^[ \t]*$/.test(closeIndent)) closeIndent = "";
          var innerComments = 对象内部注释(原文, ast, pArr);
          var head = innerComments.length
            ? innerComments.map(function (c) { return itemIndent + c.text.split(/\r?\n/).join(eol + itemIndent); }).join(eol) + eol
            : "";
          var body = (f.页面 || []).map(function (p) { return itemIndent + 页文本(p) + "," + eol; }).join("");
          edits.push({ start: pArr.start, end: pArr.end, text: "[" + eol + head + body + closeIndent + "]" });
          return;
        }

        (f.页面 || []).forEach(function (p) {
          var id = 来源(p), parsed = id ? 解析来源(id) : null;
          if (parsed && parsed.frame === rec.index && parsed.page !== null && origPages[parsed.page]) {
            if (parsed.insert) {
              /* 插入标记「插入:f框:p页」：把新页插到原页所在行之后，不动相邻页与注释。 */
              if (!insertAfter[parsed.page]) insertAfter[parsed.page] = [];
              insertAfter[parsed.page].push(页文本(p));
              return;
            }
            if (seenNewPage) throw new Error("新增页面只能追加在所在流程框的末尾");
            if (parsed.page <= lastOldPage) throw new Error("暂不支持调整页面顺序");
            if (usedPages[parsed.page]) throw new Error("页面来源标记重复：" + id);
            usedPages[parsed.page] = true;
            lastOldPage = parsed.page;
            var oldPage = origPages[parsed.page], pnode = rec.pageNodes[parsed.page];
            if (同(oldPage, p)) return;
            var inner = 对象内部注释(原文, ast, pnode);
            var indent = 行缩进(原文, pnode.start);
            var prefix = inner.length ? inner.map(function (c) { return c.text + eol + indent; }).join("") : "";
            edits.push({ start: pnode.start, end: pnode.end, text: prefix + 页文本(p) });
          } else {
            if (parsed && parsed.insert) throw new Error("插入目标页不存在或不在同一流程框：" + id);
            seenNewPage = true;
            appended.push(页文本(p));
          }
        });

        origPages.forEach(function (p, pi) {
          if (usedPages[pi]) return;
          edits.push(Object.assign({ text: "" }, 删除条目区间(原文, rec.pageNodes[pi])));
        });

        Object.keys(insertAfter).forEach(function (afterKey) {
          var ai = Number(afterKey);
          if (!usedPages[ai]) throw new Error("插入位置所在页面已被删除：" + afterKey);
          var targetNode = rec.pageNodes[ai];
          var ind = 行缩进(原文, targetNode.start) || "        ";
          if (ai === origPages.length - 1 && !pArr.trailingComma) {
            edits.push({ start: targetNode.end, end: targetNode.end, text: "," });   /* 原最后一页无逗号时补上 */
          }
          var nl = 原文.indexOf("\n", targetNode.end);
          var pos = nl < 0 ? 原文.length : nl + 1;
          edits.push({ start: pos, end: pos, text: (nl < 0 ? eol : "") + 新页文本(insertAfter[afterKey], ind, eol) });
        });

        if (appended.length) {
          var lastSurvives = origPages.length > 0 && !!usedPages[origPages.length - 1];
          追加前补逗号(原文, pArr, edits, lastSurvives);
          var indent = origPages.length ? 行缩进(原文, rec.pageNodes[0].start) : "        ";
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
      解析清单结构(out);                   /* 复核结果仍是合法清单 */
      return { ok: true, 文本: out, 修改: edits.length };
    } catch (err) {
      return 失败(String(err && err.message || err));
    }
  }

  return { 写回: 写回, 解析清单结构: 解析清单结构, 标记来源: 标记来源, 来源: 来源, 页文本: 页文本, 值: 值, 属性行区间: 属性行区间 };
});
