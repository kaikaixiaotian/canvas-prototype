/* 声明式页面渲染器（2.0 P2）：组件树 JSON → 真实 DOM。
   地址：资源/声明页.html?页=<../原型/xx.page.js>[&scene=…]&canvas=1]
   步骤：页面定义 → 组件登记表 → 组件 js/css → data-page-name/size → 渲染 → 图标 / 跳转 / 基础.js → 画布桥 → 上报尺寸。
   只用经典 script 动态加载（无 fetch、无 ES module），file:// 双击可用。

   三项扩展（2.0 收口）：
   1. 内嵌资源表：window.__画布内嵌资源 = { "<项目内路径>": { 类型: "js" | "css", 文本 } }。
      导出打包器把页面定义 / 登记表 / 组件 / 基础脚本 / 画布桥全部内嵌进单文件后，
      这里的 loadScript / loadCss 先查表再走网络，页面在离线单文件里照常渲染。
   2. 笔记标识兜底：组件节点没写「备注」时，引擎按节点在页面里的位置生成页面内唯一标识
      （auto-…），写进 data-note。笔记是按卡片隔离的（见 资源/笔记库.js），
      标识只要页面内唯一即可，跨页不共享。
   3. 预览点选协议（?预览=1）：每个渲染出来的元素带 data-画布节点（节点路径），
      点击 / 悬停 postMessage 给父窗口，父窗口可以反向高亮 —— 页面拼装台靠它做所见即所得。 */
(function () {
  "use strict";
  var Q = new URLSearchParams(location.search);
  var 页 = Q.get("页");
  var 预览 = Q.get("预览") === "1";
  function fail(text) {
    document.body.innerHTML = '<div style="margin:40px;padding:16px;background:#FFE1DC;color:#8A2A1D;' +
      'font:14px/1.8 sans-serif">声明式页面渲染失败：' + text + '</div>';
    if (window.console) console.error("[声明页] " + text);
  }
  if (!页) { fail("地址缺 页 参数"); return; }

  /* —— 内嵌资源表（导出单文件用）：先查表，查不到才走网络 —— */
  function 归一地址(地址) {
    var segs = [];
    String(地址 || "").split("/").forEach(function (seg) {
      if (!seg || seg === ".") return;
      /* 壳在 资源/ 下，「../原型/…」的 .. 回到项目根：segs 还空时直接丢掉这一段 */
      if (seg === "..") { if (segs.length && segs[segs.length - 1] !== "..") segs.pop(); return; }
      segs.push(seg);
    });
    return segs.join("/");
  }
  function 取内嵌(地址) {
    var 表 = window.__画布内嵌资源;
    if (!表) return null;
    return 表[地址] || 表[归一地址(地址)] || null;
  }
  function 执行内联脚本(文本) {
    var s = document.createElement("script");
    s.textContent = 文本;
    (document.head || document.documentElement).appendChild(s);
    s.remove();
  }
  function loadScript(src, optional) {
    var hit = 取内嵌(src);
    if (hit && hit.类型 === "js") {
      try { 执行内联脚本(hit.文本); } catch (err) { if (!optional) return Promise.reject(err); }
      return Promise.resolve(true);
    }
    return new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = src;
      s.onload = function () { resolve(true); };
      s.onerror = function () { if (optional) resolve(false); else reject(new Error("加载失败：" + src)); };
      document.head.appendChild(s);
    });
  }
  function loadCss(href) {
    var hit = 取内嵌(href);
    if (hit && hit.类型 === "css") {
      var st = document.createElement("style");
      st.textContent = hit.文本;
      (document.head || document.documentElement).appendChild(st);
      return;
    }
    var l = document.createElement("link");
    l.rel = "stylesheet";
    l.href = href;
    document.head.appendChild(l);
  }

  /* —— 节点路径：渲染时逐层记下「子级[i] / 插槽.名[i]」，预览点选和自动标识都用它 —— */
  function 子路径(path, 段) { return path.concat([段]); }
  function 路径文本(path) {
    return path.map(function (段) {
      if (段[0] === "子级") return "c" + 段[1];
      if (段[0] === "插槽") return "s-" + 段[1] + "-" + 段[2];
      return String(段[0]);
    }).join("-");
  }
  /* 显式备注集合：自动标识不能和页面上已有的备注撞名 */
  var 显式备注 = new Set();
  function 收集显式备注(node) {
    if (!node || typeof node !== "object") return;
    if (node.备注) 显式备注.add(String(node.备注));
    (node.子级 || []).forEach(收集显式备注);
    if (node.插槽) Object.keys(node.插槽).forEach(function (name) { (node.插槽[name] || []).forEach(收集显式备注); });
  }
  var 已用标识 = new Set();
  function 自动标识(path) {
    var base = "auto-" + (path.length ? 路径文本(path) : "root");
    var id = base, n = 2;
    while (显式备注.has(id) || 已用标识.has(id)) { id = base + "-" + n; n += 1; }
    已用标识.add(id);
    return id;
  }

  /* 组件树节点 → DOM（与 HTML 页同一套自定义元素生命周期） */
  function renderNode(node, path) {
    path = path || [];
    if (node === null || node === undefined) return document.createTextNode("");
    if (typeof node === "string") return document.createTextNode(node);
    if (node.文本 !== undefined && !node.标签 && !node.组件) return document.createTextNode(node.文本);
    var el = document.createElement(node.组件 || node.标签 || "div");
    if (node.类) el.className = node.类;
    if (node.样式) el.style.cssText = node.样式;
    /* 笔记标识：写了备注用备注；组件节点没写就由引擎生成页面内唯一标识（标签节点不生成，
       保持「没标记的普通标签不参与笔记」的旧行为） */
    var 备注 = node.备注;
    if (!备注 && node.组件) 备注 = 自动标识(path);
    if (备注) el.setAttribute("data-note", 备注);
    if (预览) el.setAttribute("data-画布节点", JSON.stringify(path));
    if (node.属性) Object.keys(node.属性).forEach(function (k) { el.setAttribute(k, String(node.属性[k])); });
    if (node.文本 !== undefined) el.textContent = node.文本;
    if (node.插槽) Object.keys(node.插槽).forEach(function (name) {
      (node.插槽[name] || []).forEach(function (child, i) {
        var cel = renderNode(child, 子路径(path, ["插槽", name, i]));
        if (cel.nodeType === 1) cel.setAttribute("slot", name);
        el.appendChild(cel);
      });
    });
    (node.子级 || []).forEach(function (child, i) { el.appendChild(renderNode(child, 子路径(path, ["子级", i]))); });
    return el;
  }
  /* 收集用到的组件标签名 */
  function collectComponents(node, set) {
    if (!node || typeof node !== "object") return;
    if (node.组件) set.add(node.组件);
    (node.子级 || []).forEach(function (c) { collectComponents(c, set); });
    if (node.插槽) Object.keys(node.插槽).forEach(function (k) {
      (node.插槽[k] || []).forEach(function (c) { collectComponents(c, set); });
    });
  }

  /* —— 预览点选协议：父窗口（页面拼装台）⇄ 本页 —— */
  function 装预览桥() {
    var style = document.createElement("style");
    style.textContent =
      '[data-画布节点]{cursor:pointer}' +
      '[data-画布节点].画布预览悬停{outline:2px dashed #315efb !important;outline-offset:2px}' +
      '[data-画布节点].画布预览选中{outline:2px solid #315efb !important;outline-offset:2px}';
    (document.head || document.documentElement).appendChild(style);
    var 当前选中 = null, 当前悬停 = null;
    function 清除(el, cls) { if (el && el.classList) el.classList.remove(cls); }
    function 标记(el, cls) { if (el && el.classList) el.classList.add(cls); }
    function 找节点(target) {
      if (!target || !target.closest) return null;
      var el = target.closest("[data-画布节点]");
      if (!el) return null;
      try { return { el: el, path: JSON.parse(el.getAttribute("data-画布节点") || "[]") }; } catch (err) { return null; }
    }
    function 发(类型, hit) {
      try { parent.postMessage({ type: 类型, 路径: hit ? hit.path : null }, "*"); } catch (err) { /* 不在父窗口里 */ }
    }
    window.addEventListener("click", function (e) {
      var hit = 找节点(e.target);
      e.preventDefault();
      e.stopPropagation();
      if (!hit) { 清除(当前选中, "画布预览选中"); 当前选中 = null; 发("画布预览选中", null); return; }
      清除(当前选中, "画布预览选中");
      当前选中 = hit.el;
      标记(当前选中, "画布预览选中");
      发("画布预览选中", hit);
    }, true);
    window.addEventListener("mouseover", function (e) {
      var hit = 找节点(e.target);
      if (!hit || (当前悬停 && 当前悬停 === hit.el)) return;
      清除(当前悬停, "画布预览悬停");
      当前悬停 = hit.el;
      标记(当前悬停, "画布预览悬停");
      发("画布预览悬停", hit);
    }, true);
    window.addEventListener("message", function (e) {
      if (e.source !== window.parent) return;
      var d = e.data;
      if (!d || typeof d.type !== "string") return;
      if (d.type === "画布预览高亮") {
        var el = null;
        try { el = document.querySelector('[data-画布节点="' + CSS.escape(JSON.stringify(d.路径 || [])) + '"]'); } catch (err) { el = null; }
        清除(当前选中, "画布预览选中");
        当前选中 = el;
        标记(el, "画布预览选中");
        if (el && el.scrollIntoView) el.scrollIntoView({ block: "nearest", inline: "nearest" });
      } else if (d.type === "画布预览清除") {
        清除(当前选中, "画布预览选中");
        清除(当前悬停, "画布预览悬停");
        当前选中 = null; 当前悬停 = null;
      }
    });
  }

  async function main() {
    var def;
    if (预览) {
      /* 拼装台即时预览：未保存的定义在 sessionStorage（同源、仅预览模式读取），不落盘。 */
      try { def = JSON.parse(sessionStorage.getItem("画布页面预览:" + 页) || "null"); } catch (err) { def = null; }
      if (!def) { fail("即时预览数据缺失，请回到页面拼装台重新编辑"); return; }
    } else {
      await loadScript(页);                                 /* window.画布页面 */
      def = window.画布页面;
    }
    if (!def || !def.根) { fail("页面定义缺失（" + 页 + "）"); return; }
    document.title = def.名称 || "声明式页面";
    document.documentElement.setAttribute("data-page-name", def.名称 || "");
    document.documentElement.setAttribute("data-page-size", def.尺寸 || "1440x900");
    /* 卡片身份：页面文件 + 参数（不含 canvas）。笔记按卡片隔离，页面侧据此核对收到的笔记数据 */
    document.documentElement.setAttribute("data-page-file", 归一地址(页));
    var 参数表 = [];
    Q.forEach(function (v, k) { if (k !== "canvas" && k !== "页" && k !== "预览") 参数表.push(k + "=" + v); });
    document.documentElement.setAttribute("data-page-params", 参数表.join("&"));

    await loadScript("../原型/组件/公共/登记表.js", true);    /* window.组件登记（可选） */
    var registry = window.组件登记 || {};

    /* 图标 / 跳转 / 路由 / 基础 要在组件脚本之前就位（和 HTML 页同一顺序）：
       组件脚本一加载就可能 customElements.define + 立刻构建，组件里调 window.基础.fillIcons
       时基础.js 必须已在；排在后面的话组件自己生成的图标（菜单、空状态……）只能靠事后兜底。
       跳转.js（2.4）按 页面清单.js 解析页名；路由.js 只有没有迁移的老项目才有，有就压在前者上面（声明页还写动作名） */
    await loadScript("../原型/组件/公共/图标.js", true);        /* 图标登记表：基础.js 填图标要用 */
    await loadScript("../原型/组件/公共/跳转.js", true);        /* 按清单把页名换成地址 */
    await loadScript("../原型/组件/公共/路由.js", true);        /* 老项目的动作名路由表（可选） */
    await loadScript("../原型/组件/公共/基础.js");            /* 图标、data-go / data-open / data-close 委托 */

    var used = new Set();
    collectComponents(def.根, used);
    if (def.状态) Object.keys(def.状态).forEach(function (k) { collectComponents(def.状态[k].浮层, used); });
    for (const tag of used) {
      var entry = registry[tag];
      if (!entry) { fail("未注册的组件：" + tag); return; }
      if (entry.样式) loadCss("../原型/组件/" + entry.目录 + "/" + tag + ".css");
      await loadScript("../原型/组件/" + entry.目录 + "/" + tag + ".js");
    }

    收集显式备注(def.根);
    if (def.状态) Object.keys(def.状态).forEach(function (k) { 收集显式备注(def.状态[k].浮层); });
    document.body.appendChild(renderNode(def.根, []));           /* 底页 */
    var scene = Q.get("scene");
    if (scene && def.状态 && def.状态[scene] && def.状态[scene].浮层) {
      document.body.appendChild(renderNode(def.状态[scene].浮层, [["状态", scene]]));   /* 状态页 = 底页 + 浮层 */
    }

    /* 渲染完再全页扫一遍：组件脚本里没调 fillIcons 的、延后生成的内容都在这里补上 */
    if (window.基础 && typeof window.基础.fillIcons === "function") window.基础.fillIcons(document);

    if (!预览) await loadScript("../资源/画布桥.js");           /* hover / 滚动 / 笔记（预览模式不装：点击要留给点选） */
    else 装预览桥();

    /* 上报尺寸：file 用页面文件名（与索引 / laidOut 匹配）。
       基础.js 自己那一条以 声明页.html 为名，画布找不到 laidOut 会忽略，无害 */
    var size = String(def.尺寸 || "1440x900").split("x");
    var fileName = decodeURIComponent(页.split("/").pop() || "");
    if (window.self !== window.top) {
      try {
        parent.postMessage({ type: "page-size", file: fileName, w: parseInt(size[0], 10) || 1440, h: parseInt(size[1], 10) || 900 }, "*");
      } catch (err) { /* 不在画布里 */ }
    }
  }
  main().catch(function (err) { fail(String(err && err.message || err)); });
})();
