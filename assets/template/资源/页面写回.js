/* 声明页保真写回：标量原位修改；结构变化只重建对应数组 / 对象，并保留其中的注释。
   浏览器 / Node 共用，无依赖。页面对象通过 标记来源 获得不枚举的稳定路径，拖拽后仍能识别来源。 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.页面写回 = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  var SOURCE = "__页面来源";
  function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
  function mark(value, path, seen) {
    if (!value || typeof value !== "object") return value;
    seen = seen || [];
    if (seen.indexOf(value) >= 0) return value;
    seen.push(value);
    try { Object.defineProperty(value, SOURCE, { value: path || "$", writable: true, configurable: true, enumerable: false }); } catch (e) {}
    Object.keys(value).forEach(function (k) {
      var v = value[k], p = (path || "$") + "." + k;
      if (Array.isArray(v)) { mark(v, p, seen); v.forEach(function (x, i) { mark(x, p + "[" + i + "]", seen); }); }
      else mark(v, p, seen);
    });
    return value;
  }
  function source(v) { return v && typeof v === "object" && v[SOURCE] ? String(v[SOURCE]) : ""; }

  function lex(src) {
    var tokens = [], comments = [], i = 0;
    while (i < src.length) {
      var c = src.charAt(i);
      if (/\s/.test(c)) { i += 1; continue; }
      if (c === "/" && src.charAt(i + 1) === "/") {
        var s1 = i; i += 2; while (i < src.length && src.charAt(i) !== "\n" && src.charAt(i) !== "\r") i += 1;
        comments.push({ start: s1, end: i, text: src.slice(s1, i) }); continue;
      }
      if (c === "/" && src.charAt(i + 1) === "*") {
        var s2 = i, e2 = src.indexOf("*/", i + 2); if (e2 < 0) throw new Error("页面定义有未闭合块注释");
        i = e2 + 2; comments.push({ start: s2, end: i, text: src.slice(s2, i) }); continue;
      }
      if (c === "'" || c === '"' || c === "`") {
        var q = c, s = i; i += 1; var closed = false;
        while (i < src.length) {
          var d = src.charAt(i);
          if (d === "\\") { i += 2; continue; }
          if (d === q) { i += 1; closed = true; break; }
          if (d === "$" && q === "`" && src.charAt(i + 1) === "{") throw new Error("页面定义不支持模板插值");
          i += 1;
        }
        if (!closed) throw new Error("页面定义有未闭合字符串");
        tokens.push({ type: "str", value: src.slice(s + 1, i - 1), start: s, end: i }); continue;
      }
      if ("{}[]:,.=;()".indexOf(c) >= 0) { tokens.push({ type: "punct", value: c, start: i, end: i + 1 }); i += 1; continue; }
      var ws = i;
      while (i < src.length) {
        c = src.charAt(i);
        if (/\s/.test(c) || "{}[]:,.=;()'\"`".indexOf(c) >= 0) break;
        if (c === "/" && (src.charAt(i + 1) === "/" || src.charAt(i + 1) === "*")) break;
        i += 1;
      }
      var raw = src.slice(ws, i); if (!raw) throw new Error("页面定义含不支持的字符：" + c);
      tokens.push({ type: /^-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(raw) ? "num" : "word", value: raw, start: ws, end: i });
    }
    return { tokens: tokens, comments: comments };
  }
  function parse(src) {
    var lx = lex(src), ts = lx.tokens, p = 0;
    function peek() { return ts[p]; }
    function eat(v) { var t = ts[p]; if (!t || (v !== undefined && t.value !== v)) throw new Error("页面结构不合法，期望 " + v); p += 1; return t; }
    function value() {
      var t = peek(); if (!t) throw new Error("页面值提前结束");
      if (t.value === "{") return object();
      if (t.value === "[") return array();
      p += 1;
      if (["str", "num", "word"].indexOf(t.type) < 0) throw new Error("不支持的页面值：" + t.value);
      return { type: "scalar", start: t.start, end: t.end };
    }
    function object() {
      var open = eat("{"), props = [], map = Object.create(null);
      while (peek() && peek().value !== "}") {
        var key = peek(); if (["str", "num", "word"].indexOf(key.type) < 0) throw new Error("对象缺字段名"); p += 1; eat(":");
        var prop = { key: String(key.value), keyStart: key.start, start: key.start, value: value() };
        prop.end = prop.value.end; props.push(prop); map[prop.key] = prop;
        if (peek() && peek().value === ",") { p += 1; if (peek() && peek().value === "}") break; } else break;
      }
      var close = eat("}"); return { type: "object", start: open.start, end: close.end, closeStart: close.start, props: props, map: map };
    }
    function array() {
      var open = eat("["), elements = [];
      while (peek() && peek().value !== "]") {
        elements.push(value());
        if (peek() && peek().value === ",") { p += 1; if (peek() && peek().value === "]") break; } else break;
      }
      var close = eat("]"); return { type: "array", start: open.start, end: close.end, closeStart: close.start, elements: elements };
    }
    var rootNode = null;
    for (var i = 0; i + 4 < ts.length; i += 1) {
      if (ts[i].value === "window" && ts[i + 1].value === "." && ts[i + 2].value === "画布页面" && ts[i + 3].value === "=") { p = i + 4; rootNode = value(); break; }
    }
    if (!rootNode || rootNode.type !== "object") throw new Error("没找到 window.画布页面 = { ... }");
    return { root: rootNode, comments: lx.comments };
  }
  function annotate(node, value, path) {
    if (!node || !value || typeof value !== "object") return;
    node.id = source(value) || path;
    if (node.type === "object") node.props.forEach(function (prop) { annotate(prop.value, value[prop.key], path + "." + prop.key); });
    else if (node.type === "array") node.elements.forEach(function (el, i) { annotate(el, value[i], path + "[" + i + "]"); });
  }
  function eolOf(src) { return src.indexOf("\r\n") >= 0 ? "\r\n" : "\n"; }
  function lineStart(src, pos) { return src.lastIndexOf("\n", pos - 1) + 1; }
  function indentAt(src, pos) { var s = lineStart(src, pos), pre = src.slice(s, pos); return /^[ \t]*$/.test(pre) ? pre : ""; }
  function commentsWithin(ast, node) {
    return ast.comments.filter(function (c) { return c.start >= node.start && c.end <= node.end; });
  }
  function structural(value, node, src, ast) {
    var base = indentAt(src, node.start), eol = eolOf(src);
    var text = JSON.stringify(value, null, 2);
    if (text === undefined) text = "null";
    text = text.split("\n").join("\n" + base);
    var comments = commentsWithin(ast, node);
    if (comments.length && (node.type === "array" || node.type === "object")) {
      var indent = base + "  ";
      var block = comments.map(function (c) { return indent + c.text.split(/\r?\n/).join(eol + indent); }).join(eol);
      text = text.charAt(0) + eol + block + text.slice(1);
    }
    return text;
  }
  function stableArray(oldArr, newArr, node) {
    if (!Array.isArray(oldArr) || !Array.isArray(newArr) || oldArr.length !== newArr.length || node.elements.length !== oldArr.length) return false;
    for (var i = 0; i < newArr.length; i += 1) {
      var o = oldArr[i], n = newArr[i];
      if (o && n && typeof o === "object" && typeof n === "object") {
        if (source(o) && source(o) !== source(n)) return false;
      } else if (!same(o, n)) {
        /* 同位置标量允许原位改值；对象之外的类型变化仍原位处理。 */
      }
    }
    return true;
  }
  function diff(oldV, newV, node, src, ast, edits) {
    if (same(oldV, newV)) return;
    if (!node || node.type === "scalar" || oldV === null || newV === null || typeof oldV !== "object" || typeof newV !== "object") {
      edits.push({ start: node.start, end: node.end, text: structural(newV, node, src, ast) }); return;
    }
    if (node.type === "array" && Array.isArray(oldV) && Array.isArray(newV) && stableArray(oldV, newV, node)) {
      newV.forEach(function (v, i) { diff(oldV[i], v, node.elements[i], src, ast, edits); }); return;
    }
    if (node.type === "object" && !Array.isArray(oldV) && !Array.isArray(newV)) {
      var oldKeys = Object.keys(oldV), newKeys = Object.keys(newV);
      var sameKeys = oldKeys.length === newKeys.length && oldKeys.every(function (k) { return Object.prototype.hasOwnProperty.call(newV, k); });
      if (sameKeys) { newKeys.forEach(function (k) { if (node.map[k]) diff(oldV[k], newV[k], node.map[k].value, src, ast, edits); else throw new Error("原文找不到字段 " + k); }); return; }
    }
    /* 增删字段、增删节点、拖放重排：仅重建当前结构；旧注释统一保留在结构顶部。 */
    edits.push({ start: node.start, end: node.end, text: structural(newV, node, src, ast) });
  }
  function writeBack(raw, oldDef, newDef) {
    try {
      mark(oldDef, "$"); mark(newDef, "$");
      var ast = parse(raw); annotate(ast.root, oldDef, "$");
      var edits = []; diff(oldDef, newDef, ast.root, raw, ast, edits);
      edits.sort(function (a, b) { return b.start - a.start || b.end - a.end; });
      var out = raw, last = Infinity;
      edits.forEach(function (e) { if (e.end > last) throw new Error("写回区间重叠"); out = out.slice(0, e.start) + e.text + out.slice(e.end); last = e.start; });
      var checked = new Function("window", out + "\n;return window.画布页面;")({});
      if (!same(checked, newDef)) throw new Error("写回后页面数据与新定义不一致");
      parse(out);
      return { ok: true, 文本: out, 修改: edits.length };
    } catch (err) { return { ok: false, 错误: String(err && err.message || err) }; }
  }
  return { 写回: writeBack, 标记来源: mark, 解析页面结构: parse };
});
