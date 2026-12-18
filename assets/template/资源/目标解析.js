/* 清单目标解析（浏览器 / Node 共用）：分支「到」与「锚」的页面目标解析、候选项搜索。
   规则与画布引擎一致：
     - 数字：本框内页面序数（从 0 起算）；
     - 字符串：画布编号（手写「编号」或自动「行-列[.叠放]」，如 1-2.2）、页面名称、文件名（不含扩展名）。
   自动编号与 画布-排版.js 的 flowGrid / seqByRow 保持同一算法：行号 = 行 + 1、列序号按行内实际列从左到右、
   同一列上下叠放多张时按 叠放 次序追加 .1 / .2。
   2.3（图即事实）：页面里的跳转 data-go 也写目标页名，由 跳转目标 按同一张清单解析——只认字符串键
   （页名 = 文件名去扩展名，或卡片名称），数字 / 画布编号不认。 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.画布目标 = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function 是对象(x) { return x && typeof x === "object"; }
  function 数字或(v, 默认) {
    var n = Number(v);
    return Number.isFinite(n) ? n : 默认;
  }
  function 文件基名(文件) {
    var s = String(文件 || "");
    s = s.slice(s.lastIndexOf("/") + 1).split("?")[0];
    return s.replace(/\.(html|page\.js)$/i, "");
  }
  /* 清单里 文件 带的 scene 参数：原型/审批.html?scene=done → "done"；没有 → "" */
  function 状态参数(文件) {
    var m = String(文件 || "").split("?")[1];
    if (!m) return "";
    var hit = m.split("&").filter(function (kv) { return kv.split("=")[0] === "scene"; })[0];
    return hit ? hit.split("=").slice(1).join("=") : "";
  }
  function 页面名称(p) {
    return (p && p.名称) || 文件基名(p && p.文件);
  }

  /* 计算每个流程框里每页的画布编号（与排版引擎一致）。返回 frames[框序][页序] = 编号字符串。 */
  function 计算自动编号(清单) {
    var frames = (清单 && 清单.流程框) || [];
    return frames.map(function (frame) {
      var steps = (frame && frame.页面) || [];
      var cells = [];
      var nextCol = 0;
      var lastRow = null;
      steps.forEach(function (step, i) {
        var s = 是对象(step) ? step : {};
        var stacked = s.叠放 !== undefined;
        var row = s.行 !== undefined ? 数字或(s.行, 0) : (lastRow === null ? 0 : lastRow);
        if (lastRow !== null && row !== lastRow) {
          var prev = steps[i - 1];
          nextCol = (是对象(prev) && prev.箭头) ? cells[cells.length - 1].col : 0;
        }
        lastRow = row;
        var col;
        if (s.列 !== undefined) col = 数字或(s.列, 0);
        else if (stacked && cells.length) col = cells[cells.length - 1].col;
        else col = nextCol++;
        cells.push({ row: row, col: col, stack: 数字或(s.叠放, 0) });
      });

      var rows = [];
      cells.forEach(function (c) { if (rows.indexOf(c.row) < 0) rows.push(c.row); });
      rows.sort(function (a, b) { return a - b; });
      var seqByRow = {};
      rows.forEach(function (row) {
        var cols = [];
        cells.forEach(function (c) { if (c.row === row && cols.indexOf(c.col) < 0) cols.push(c.col); });
        cols.sort(function (a, b) { return a - b; });
        var seq = {};
        cols.forEach(function (col, k) { seq[col] = k + 1; });
        seqByRow[row] = seq;
      });

      var nums = new Array(steps.length);
      var used = new Array(steps.length).fill(false);
      rows.forEach(function (row) {
        var cols = [];
        cells.forEach(function (c) { if (c.row === row && cols.indexOf(c.col) < 0) cols.push(c.col); });
        cols.sort(function (a, b) { return a - b; });
        cols.forEach(function (col) {
          var list = [];
          cells.forEach(function (c, i) { if (c.row === row && c.col === col) list.push(i); });
          list.sort(function (a, b) { return (cells[a].stack - cells[b].stack) || (a - b); });
          var stacked = list.length > 1;
          list.forEach(function (pageIdx, order) {
            var page = 是对象(steps[pageIdx]) ? steps[pageIdx] : {};
            if (typeof page.编号 === "string" && page.编号) nums[pageIdx] = page.编号;
            else nums[pageIdx] = (row + 1) + "-" + seqByRow[row][col] + (stacked ? "." + (order + 1) : "");
            used[pageIdx] = true;
          });
        });
      });
      /* 理论上全部分配完；异常数据兜底用页面序数，避免返回 undefined */
      steps.forEach(function (_, i) { if (!used[i]) nums[i] = String(i); });
      return nums;
    });
  }

  /* 扁平化全部页面，带解析所需键。 */
  function 页面表(清单) {
    var frames = (清单 && 清单.流程框) || [];
    var auto = 计算自动编号(清单);
    var list = [];
    frames.forEach(function (frame, fi) {
      var pages = (frame && frame.页面) || [];
      pages.forEach(function (p, pi) {
        var s = 是对象(p) ? p : {};
        var 编号 = (auto[fi] && auto[fi][pi]) || "";
        list.push({
          框序: fi, 页序: pi,
          框名: (frame && frame.名称) || ("流程框 " + (fi + 1)),
          名称: 页面名称(s),
          编号: 编号,
          手写编号: typeof s.编号 === "string" && s.编号 ? s.编号 : "",
          文件名: 文件基名(s.文件),
          文件: String(s.文件 || ""),
          状态: 状态参数(s.文件),
          条目: s,
          行: s.行, 列: s.列, 叠放: s.叠放,
        });
      });
    });
    return list;
  }

  function 匹配项(entry, key) {
    return entry.编号 === key || entry.手写编号 === key || entry.名称 === key || entry.文件名 === key;
  }

  /* 跳转目标（2.3）：data-go 写的键 → 清单里的页面。先按页名（文件名去扩展名）、都找不到再按卡片名称；
     都是从前往后的第一张——底页排在状态卡前面时，页名指到底页。数字、画布编号不认。
     返回 { 框序, 页序, 条目 } 或 null。 */
  function 跳转目标(清单, 键) {
    var key = String(键 === undefined || 键 === null ? "" : 键).trim();
    if (!key) return null;
    var all = 页面表(清单);
    var 按名称 = null;
    for (var i = 0; i < all.length; i += 1) {
      if (all[i].文件名 === key) return { 框序: all[i].框序, 页序: all[i].页序, 条目: all[i] };
      if (!按名称 && all[i].名称 === key) 按名称 = all[i];
    }
    return 按名称 ? { 框序: 按名称.框序, 页序: 按名称.页序, 条目: 按名称 } : null;
  }

  /* 解析目标：与画布一致，先本框、再从前往后找其他框（重名取第一张）。
     返回 { 框序, 页序, 条目, 方式 } 或 null。 */
  function 解析目标(清单, to, 当前框序) {
    var frames = (清单 && 清单.流程框) || [];
    if (typeof to === "number") {
      if (!Number.isInteger(to) || to < 0) return null;
      var frame = frames[当前框序];
      var pages = (frame && frame.页面) || [];
      if (to >= pages.length) return null;
      var entries = 页面表(清单);
      var hit = entries.find(function (e) { return e.框序 === 当前框序 && e.页序 === to; });
      return hit ? { 框序: 当前框序, 页序: to, 条目: hit, 方式: "序号" } : null;
    }
    var key = String(to === undefined || to === null ? "" : to).trim();
    if (!key) return null;
    var all = 页面表(清单);
    var order = [];
    if (当前框序 >= 0 && 当前框序 < frames.length) order.push(当前框序);
    for (var i = 0; i < frames.length; i += 1) if (i !== 当前框序) order.push(i);
    for (var k = 0; k < order.length; k += 1) {
      var fi = order[k];
      for (var j = 0; j < all.length; j += 1) {
        var e = all[j];
        if (e.框序 !== fi) continue;
        if (匹配项(e, key)) {
          var 方式 = e.编号 === key ? "画布编号" : e.手写编号 === key ? "手写编号" : e.名称 === key ? "页面名称" : "文件名";
          return { 框序: fi, 页序: e.页序, 条目: e, 方式: 方式 };
        }
      }
    }
    return null;
  }

  function 可解析(清单, to, 当前框序) { return !!解析目标(清单, to, 当前框序); }

  /* 输入提示 / 自动补全候选：支持输入编号、名称、文件名的片段；精确命中排最前，其次本框、前缀、包含。 */
  function 候选目标(清单, 输入, 当前框序, limit) {
    var all = 页面表(清单);
    var q = String(输入 === undefined || 输入 === null ? "" : 输入).trim().toLowerCase();
    var max = limit > 0 ? limit : 12;
    var scored = [];
    all.forEach(function (e) {
      var keys = [e.编号, e.手写编号, e.名称, e.文件名].filter(Boolean);
      if (!q) { scored.push({ 条目: e, 分数: e.框序 === 当前框序 ? 0 : 1 }); return; }
      var best = -1;
      keys.forEach(function (k) {
        var s = String(k).toLowerCase();
        var score;
        if (s === q) score = 0;
        else if (s.indexOf(q) === 0) score = 2;
        else if (s.indexOf(q) >= 0) score = 3;
        else return;
        if (e.框序 === 当前框序) score -= 0.5;
        if (best < 0 || score < best) best = score;
      });
      if (best >= 0) scored.push({ 条目: e, 分数: best });
    });
    scored.sort(function (a, b) { return (a.分数 - b.分数) || (a.条目.框序 - b.条目.框序) || (a.条目.页序 - b.条目.页序); });
    return scored.slice(0, max).map(function (x) { return x.条目; });
  }

  function 候选文本(e) {
    return "框" + (e.框序 + 1) + " · 第" + (e.页序 + 1) + "页 · " + e.名称 +
      (e.编号 ? "（编号 " + e.编号 + "）" : "") + (e.文件名 && e.文件名 !== e.名称 ? " · " + e.文件名 : "");
  }

  return {
    计算自动编号: 计算自动编号,
    页面表: 页面表,
    解析目标: 解析目标,
    跳转目标: 跳转目标,
    可解析: 可解析,
    候选目标: 候选目标,
    候选文本: 候选文本,
    文件基名: 文件基名,
    状态参数: 状态参数,
  };
});
