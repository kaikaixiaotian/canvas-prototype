/* JS 对象字面量解析（2.3）：把 `window.画布页面 = { … };` 这样的文件读成数据，不执行它。
   只认数据语法：字符串（单、双引号）、数字、true / false / null、对象、数组、尾逗号、两种注释。
   遇到别的写法（函数、模板字符串、表达式、变量）就报错——认不出的文件不转，也不拿它去执行。
   浏览器与 Node 共用，放在模板里：页面转换（scripts/lib/js-object.js 转到这里）、拼页面读 页面清单.js 都用它，
   两边都不靠 eval / new Function / vm 去执行文件内容。
   用法：const r = JS对象.读取(源码, "画布页面") → { ok: true, 值 } 或 { ok: false, 错误 } */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.JS对象 = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const RE_IDENT = /^[\u4e00-\u9fa5A-Za-z_$][\u4e00-\u9fa5\w$]*/;
  const RE_NUMBER = /^-?(?:0[xX][0-9a-fA-F]+|\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?)/;
  const RE_WS = /\s/;
  const 转义表 = { n: "\n", t: "\t", r: "\r", b: "\b", f: "\f", v: "\v", "0": "\0" };

  function 解析器(s) {
    let i = 0;
    const n = s.length;
    const 行 = () => s.slice(0, i).split("\n").length;
    const err = (msg) => { throw new Error(msg + "（第 " + 行() + " 行）"); };

    function 跳空白() {
      for (;;) {
        while (i < n && RE_WS.test(s[i])) i += 1;
        if (s.startsWith("//", i)) { const e = s.indexOf("\n", i); i = e === -1 ? n : e; continue; }
        if (s.startsWith("/*", i)) { const e = s.indexOf("*/", i + 2); if (e === -1) err("注释没有结束"); i = e + 2; continue; }
        break;
      }
    }

    function 十六进制(位数) {
      const m = s.slice(i, i + 位数).match(位数 === 2 ? /^[0-9a-fA-F]{2}/ : /^[0-9a-fA-F]{4}/);
      if (!m) err("转义后面不是 " + 位数 + " 位十六进制");
      i += 位数;
      return parseInt(m[0], 16);
    }

    function 字符串() {
      const q = s[i];
      i += 1;
      let out = "";
      for (;;) {
        if (i >= n) err("字符串没有结束");
        const c = s[i];
        i += 1;
        if (c === q) break;
        if (c !== "\\") { out += c; continue; }
        if (i >= n) err("字符串没有结束");
        const e = s[i];
        i += 1;
        if (e === "u") {
          if (s[i] === "{") { i += 1; out += String.fromCodePoint(十六进制(s.indexOf("}", i) - i)); i += 1; }
          else out += String.fromCharCode(十六进制(4));
        } else if (e === "x") {
          out += String.fromCharCode(十六进制(2));
        } else if (e === "\n") {
          /* 续行：换行不算内容 */
        } else if (e === "\r") {
          if (s[i] === "\n") i += 1;
        } else {
          out += 转义表[e] !== undefined ? 转义表[e] : e;
        }
      }
      return out;
    }

    function 值() {
      跳空白();
      if (i >= n) err("文件在这里结束了，缺一个值");
      const c = s[i];
      if (c === "{") return 对象();
      if (c === "[") return 数组();
      if (c === '"' || c === "'") return 字符串();
      if (c === "`") err("不认模板字符串：页面文件里只能写数据");
      const im = s.slice(i, i + 64).match(RE_IDENT);
      if (im) {
        i += im[0].length;
        if (im[0] === "true") return true;
        if (im[0] === "false") return false;
        if (im[0] === "null") return null;
        err("不认标识符 " + im[0] + "：页面文件里只能写数据");
      }
      const nm = s.slice(i, i + 64).match(RE_NUMBER);
      if (nm) { i += nm[0].length; return Number(nm[0]); }
      return err("认不出这里的写法：" + JSON.stringify(s.slice(i, i + 20)));
    }

    function 键() {
      const c = s[i];
      if (c === '"' || c === "'") return 字符串();
      const im = s.slice(i, i + 64).match(RE_IDENT);
      if (im) { i += im[0].length; return im[0]; }
      const nm = s.slice(i, i + 64).match(RE_NUMBER);
      if (nm) { i += nm[0].length; return nm[0]; }
      return err("认不出对象的键：" + JSON.stringify(s.slice(i, i + 20)));
    }

    function 序列(开, 闭, 收一项) {
      i += 1;
      for (;;) {
        跳空白();
        if (i >= n) err("字面量没有结束");
        if (s[i] === 闭) { i += 1; return; }
        收一项();
        跳空白();
        if (s[i] === ",") { i += 1; continue; }
        if (s[i] === 闭) { i += 1; return; }
        err("值后面缺逗号或 " + 闭);
      }
    }

    function 对象() {
      const out = {};
      序列("{", "}", () => {
        const k = 键();
        跳空白();
        if (s[i] !== ":") err("键 " + k + " 后面缺冒号");
        i += 1;
        out[k] = 值();
      });
      return out;
    }

    function 数组() {
      const out = [];
      序列("[", "]", () => { out.push(值()); });
      return out;
    }

    return {
      值,
      跳空白,
      跳到(pos) { i = pos; 跳空白(); },
      位置() { return i; },
    };
  }

  /* 读 `window.<键名> = { … };`。等号后面必须是对象或数组字面量；之后除了分号、空白、注释不能再有别的 */
  function 读取(src, 键名) {
    let s = String(src || "");
    if (s.charCodeAt(0) === 0xfeff) s = s.slice(1);
    /* 找第一处「window.键名 =」（键名是标识量，按文本找，不拼正则） */
    const key = "window." + String(键名);
    let at = s.indexOf(key), head = -1, headEnd = -1;
    while (at !== -1) {
      let j = at + key.length;
      while (j < s.length && RE_WS.test(s[j])) j += 1;
      if (s[j] === "=" && s[j + 1] !== "=") { head = at; headEnd = j + 1; break; }
      at = s.indexOf(key, at + 1);
    }
    if (head === -1) return { ok: false, 错误: "找不到 window." + 键名 + " =" };
    const p = 解析器(s);
    try {
      p.跳到(headEnd);
      const 值 = p.值();
      p.跳空白();
      if (s[p.位置()] === ";") p.跳到(p.位置() + 1);
      if (p.位置() !== s.length) throw new Error("赋值后面还有别的内容：" + JSON.stringify(s.slice(p.位置(), p.位置() + 20)));
      return { ok: true, 值 };
    } catch (err) {
      return { ok: false, 错误: err && err.message ? err.message : String(err) };
    }
  }

  return { 读取 };
});
