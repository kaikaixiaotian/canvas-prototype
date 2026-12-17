/* 页面补丁（2.3）：HTML 页的「建模 + 源码定位 + 补丁写回 + 改动核对」。浏览器与 Node 共用，放模板里。
   拼页面（资源/页面拼装台.js）、本地服务的保存接口（资源/本地服务.js）、体检里的改动核对（scripts/lint-2.js）
   都用这一份，三处对「第几个元素、哪个属性、哪一段文字」的判断才一致。
   原则和 资源/清单写回.js 相同：先定位到被改的那一处，只替换那一处——注释、缩进、引号写法、没动过的实体和空白
   全部原样保留；定位不到时才回退成重写这个元素的子树。
   用法（Node）：
     const 补丁 = require("./assets/template/资源/页面补丁.js");
     const { def } = 补丁.建模(源码, { 组件登记 });          // HTML → 节点树（拼页面改的就是它）
     const ops = 补丁.差异(原def, 改后的def);                 // 哪些地方变了
     const out = 补丁.应用(源码, ops);                        // out.文本：只换了目标片段的新源码；
                                                              // out.对应：有结构改动时「改前的元素序号 → 改后的序号」（没有结构改动是 null）
   模型（和原来声明页的节点同形状，拼页面的属性面板不用改）：
     元素  { 源: <元素序号>, 标签 | 组件, 类, 样式, 备注, 属性: { … }, 子级: [ … ] }
     文字  { 源: "<元素序号>.<段序号>", 文本: "…" }（一段去掉首尾空白的直接文字；只有空白的段不成节点）
     def   { 根（body 元素）, 名称（html[data-page-name]）, 尺寸（html[data-page-size]）, 状态表（html[data-page-states]）,
             数据块?（{ id: { 值 } }，2.4：<script type="application/json" id="…"> 数据块的 JSON；页面里有数据块才有这一项） }
     子级按源码顺序；slot 子元素也在子级里（属性里带 slot），不另做插槽树。
     拼页面新加的节点没有 源；加内容 / 删除 / 挪动这些结构改动，差异 记成 删除 / 拼装 两种改动，应用 时老块原文本整段搬、新块按 生成 写。
     数据块里的改动（2.4）记成 { 类型: "数据块", 块, 值, 细目, 对应 }，应用 时只换 <script> 和 </script> 之间的内容（见 数据差异 / 数据块一处）。
     拼页面新建的数据块（2.4 补）记成 { 类型: "数据块新增", 块, 值 }，应用 时整段 <script type="application/json"> 插进文件（见 数据块新增一处），
     体检规则不变——src 指向的块必须真的存在。
     def 是纯数据（JSON 来回不变），撤销 / 重做直接存它。 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./页面分词.js"));
  else root.页面补丁 = factory(root.页面分词);
})(typeof globalThis !== "undefined" ? globalThis : this, function (分词) {
  "use strict";

  /* 写了属性名就等于 true 的 HTML 属性（和 页面拼装台.js 的 布尔属性集 同一份） */
  const 布尔属性 = new Set("disabled readonly required checked selected multiple autofocus hidden open".split(" "));
  /* 不进节点树的标签：head 里的、脚本样式、模板。body 下的内联 script / style 原样留着不碰 */
  const 不进树 = new Set(["html", "head", "title", "script", "style", "link", "meta", "noscript", "template"]);
  const 不加标记 = new Set(["html", "head", "script", "style", "link", "meta"]);

  function 编码文本(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }
  /* 写进属性值：按外面用的引号转义；引号传空串表示原来没加引号，按双引号写 */
  function 编码属性值(s, 引号) {
    const out = 编码文本(s);
    return 引号 === "'" ? out.replace(/'/g, "&#39;") : out.replace(/"/g, "&quot;");
  }
  /* 一段源码文字的首尾空白区间：{ 起点, 终点, 核心 }（位置相对这段文字） */
  function 核心区间(raw) {
    let a = 0, b = raw.length;
    while (a < b && /\s/.test(raw[a])) a += 1;
    while (b > a && /\s/.test(raw[b - 1])) b -= 1;
    return { 起点: a, 终点: b, 核心: raw.slice(a, b) };
  }
  /* style 属性值 → 声明列表，带在这段值里的位置（终点含自己的分号）。只按 ; 和第一个 : 切，够用为准 */
  function 样式声明区间(raw) {
    const out = [];
    let p = 0;
    while (p < raw.length) {
      while (p < raw.length && /[\s;]/.test(raw[p])) p += 1;
      if (p >= raw.length) break;
      const s = p;
      let q = p;
      while (q < raw.length && raw[q] !== ":" && raw[q] !== ";") q += 1;
      if (q >= raw.length || raw[q] === ";") { p = q + 1; continue; }
      let e = q + 1;
      while (e < raw.length && raw[e] !== ";") e += 1;
      let vs = q + 1, ve = e;
      while (vs < ve && /\s/.test(raw[vs])) vs += 1;
      while (ve > vs && /\s/.test(raw[ve - 1])) ve -= 1;
      out.push({ 名: raw.slice(s, q).trim().toLowerCase(), 值: raw.slice(vs, ve), 起点: s, 终点: e < raw.length ? e + 1 : e, 值起点: vs, 值终点: ve });
      p = e + 1;
    }
    return out;
  }
  function 解析样式(s) {
    const out = {};
    样式声明区间(String(s || "")).forEach((d) => { if (!(d.名 in out)) out[d.名] = 分词.解码实体(d.值); });
    return out;
  }

  /* ——————————————— 建模：HTML → 节点树 ——————————————— */
  function 建模(源码, 选项) {
    选项 = 选项 || {};
    const 登记表 = 选项.组件登记 || {};
    let doc;
    try { doc = 分词.解析(源码); } catch (err) { return { ok: false, 错误: "页面读不出来：" + String(err && err.message || err), 结构问题: [], def: null, 状态: [] }; }
    if (doc.结构问题.length) {
      const p = doc.结构问题[0];
      return { ok: false, 错误: "页面的标签结构有问题（第 " + p.行 + " 行：" + p.信息 + "），先修好再打开", 结构问题: doc.结构问题, def: null, 状态: [] };
    }
    const 元素 = doc.元素;
    const html = 元素.find((e) => e.标签 === "html") || null;
    const body = 元素.find((e) => e.标签 === "body") || null;
    const title = 元素.find((e) => e.标签 === "title") || null;
    if (!body) return { ok: false, 错误: "页面里没有 <body>，不是完整的页面文件", 结构问题: [], def: null, 状态: [] };
    const 序号 = new Map();
    元素.forEach((e, i) => 序号.set(e, i));

    function 建子级(el) {
      const 项 = [];
      el.文本段.forEach((run, k) => {
        if (!/\S/.test(run.原文)) return;
        项.push({ 位: run.起点, 节点: { 源: 序号.get(el) + "." + k, 文本: 分词.解码实体(核心区间(run.原文).核心) } });
      });
      el.子.forEach((c) => {
        if (不进树.has(c.标签)) return;
        项.push({ 位: c.起点, 节点: 建节点(c) });
      });
      项.sort((a, b) => a.位 - b.位);
      return 项.map((x) => x.节点);
    }
    function 建节点(el) {
      const n = { 源: 序号.get(el) };
      if (登记表[el.标签]) n.组件 = el.标签; else n.标签 = el.标签;
      const a = el.属性;
      if (a.class) n.类 = a.class;
      if (a["data-note"]) n.备注 = a["data-note"];
      if (a.style) n.样式 = a.style;
      const 规则 = (登记表[el.标签] && 登记表[el.标签].属性规则) || {};
      const 属性 = {};
      Object.keys(a).forEach((k) => {
        if (k === "class" || k === "style" || k === "data-note") return;
        let v = a[k];
        /* 只写了属性名的布尔属性按 true 读，面板里才看得出它是开着的；HTML 布尔属性写了就是开了
           （hidden="false" 也等于隐藏），只有组件自己的布尔参数才认 "false" */
        if (v === "" && (布尔属性.has(k) || (规则[k] && 规则[k].类型 === "boolean"))) v = "true";
        else if (布尔属性.has(k) && v === "false") v = "true";
        属性[k] = v;
      });
      if (Object.keys(属性).length) n.属性 = 属性;
      const 子级 = 建子级(el);
      if (子级.length) n.子级 = 子级;
      return n;
    }

    const def = { 根: 建节点(body), 名称: "" };
    def.名称 = (html && html.属性["data-page-name"]) || (title ? 分词.解码实体(核心区间(title.原文).核心) : "") || "";
    /* 尺寸只在页面写了 data-page-size 时才有（没写 = 按默认 1440x900，和页面校验的口径一致） */
    if (html && html.属性["data-page-size"]) def.尺寸 = html.属性["data-page-size"];
    /* 状态表：html[data-page-states]="done=完成态,…"（状态名的中文标题）。拼页面新增 / 删除状态浮层时连它一起改 */
    if (html && html.属性["data-page-states"]) def.状态表 = html.属性["data-page-states"];
    /* 状态页 = 页面文件 + ?scene=；这里只是把写了 data-state 的元素列出来（名称取 html[data-page-states] 里的标题） */
    const 标题表 = {};
    String((html && html.属性["data-page-states"]) || "").split(",").forEach((s) => {
      const i = s.indexOf("=");
      if (i > 0) 标题表[s.slice(0, i).trim()] = s.slice(i + 1).trim();
    });
    const 状态 = [];
    元素.forEach((e, i) => {
      if (e.属性["data-state"] === undefined) return;
      状态.push({ 序号: i, 名称: e.属性["data-state"], 标题: 标题表[e.属性["data-state"]] || e.属性["data-state"] });
    });
    /* 数据块（2.4）：<script type="application/json" id="…">，套件里 x-table / x-steps / x-desc / x-tabs 的内容放在这里。
       script 不进节点树（原样留着），数据块单独记在 def.数据块：{ id: { 值: 解析出来的 JSON } }；
       解析不了的是 { 错误: 原因 }——拼页面照实显示，但不让改（改了也写不回去）。页面里没有数据块就不写这一项，def 和以前一字不差 */
    const 块 = {};
    let 有块 = false;
    doc.数据块.forEach((rec, id) => {
      有块 = true;
      块[id] = rec.ok ? { 值: rec.数据 } : { 错误: "不是合法 JSON：" + String(rec.错误 || "") };
    });
    if (有块) def.数据块 = 块;
    return { ok: true, 错误: "", 结构问题: [], def, 状态 };
  }

  /* 节点树里带 源 的节点都列出来：{ "12": 节点, "12.0": 文字 } */
  function 索引节点(根) {
    const 表 = {};
    (function 走(n) {
      if (!n || typeof n !== "object") return;
      if (n.源 !== undefined && n.源 !== null) 表[n.源] = n;
      (n.子级 || []).forEach(走);
    })(根);
    return 表;
  }
  /* 节点树里的元素节点按文档顺序的拼页面路径（[["子级", i], …]，根是 []）：第 k 项对应页面文本里第 k 个进树的元素
     （分词.元素 去掉 不进树 的那些，顺序一致），预览页按它回传点到了谁。不按 源 记：新加的节点没有 源，
     增删元素以后老节点的 源 也对不上文本里的序号 */
  function 路径表(def) {
    const 表 = [];
    (function 走(n, p) {
      if (!是元素节点(n)) return;
      表.push(p);
      (n.子级 || []).forEach((c, i) => 走(c, p.concat([["子级", i]])));
    })(def.根, []);
    return 表;
  }

  /* ——————————————— 差异：改前 / 改后的节点树 → 改动列表 ——————————————— */
  /* 一条改动 = { 类型: "属性" | "样式" | "文本" | "页面", 元素: <元素序号>, 名, 段, 值（null 表示去掉）, 原值, 子树 }
     子树 是这个元素改完后的整段 HTML：只在定位失败时才用（回退重写子树），可以不传。
     结构改动（拼装）另有两种：
       { 类型: "删除", 元素 }                 这个元素（连子树）删掉
       { 类型: "拼装", 父, 后, 前, 序, 节点?, 移? }
         在父元素的子级第 序 个位置放一块：节点 = 新加的子树（整段生成），移 = 要挪过来的老节点的 源（原文本整段搬）；
         后 / 前 = 新顺序里前后紧挨着的不动的兄弟的 源（元素是序号，文字是 "序号.段"），没有就 null——应用时按它们定位
     数据块里的改动（2.4）：{ 类型: "数据块", 块: id, 值, 原值, 细目, 对应 }，见 数据差异 */
  function 属性改动(n, 名, 原值, 新值) {
    let v = 新值 === undefined || 新值 === null || 新值 === "" ? null : String(新值);
    if (布尔属性.has(名) && v === "false") v = null;             /* HTML 布尔属性没有「写成 false」这回事 */
    return { 类型: "属性", 元素: n.源, 名, 原值: 原值 === undefined || 原值 === null ? null : String(原值), 值: v };
  }
  /* 节点的 源 统一成字符串当键（元素是数字、文字是 "数字.段"） */
  function 源键(n) { return n && n.源 !== undefined && n.源 !== null ? String(n.源) : null; }
  /* 最长上升子序列的下标（挪动的块最少：不在序列里的才要挪） */
  function 最长上升(arr) {
    const n = arr.length;
    if (n <= 1) return arr.map((x, i) => i);
    const 长 = arr.map(() => 1), 前 = arr.map(() => -1);
    for (let i = 1; i < n; i += 1) for (let j = 0; j < i; j += 1) if (arr[j] < arr[i] && 长[j] + 1 > 长[i]) { 长[i] = 长[j] + 1; 前[i] = j; }
    let 最好 = 0;
    for (let i = 1; i < n; i += 1) if (长[i] > 长[最好]) 最好 = i;
    const 出 = [];
    for (let k = 最好; k !== -1; k = 前[k]) 出.push(k);
    return 出.reverse();
  }
  /* 结构改动：老树里有、新树里没有的 → 删除（只记最外层）；每个还在的父元素看它现在的子级，新节点、换了父节点的老节点、
     同父但顺序要动的老节点 → 一条 拼装，夹在前后两个不动的兄弟之间。新节点里面的老节点不出现在这里：
     生成新子树时在它的位置留一个占位注释（见 生成），应用时再把原文本挪过去。
     textarea 这类原文元素里的文字不搬（搬动要在文字两边包注释标记，包不进去） */
  function 结构差异(原def, def) {
    const ops = [];
    if (!原def || !原def.根 || !def || !def.根) return ops;
    const 老表 = new Map();
    let 计数 = 0;
    (function 记(n, 父) {
      const k = 源键(n);
      if (k !== null) 老表.set(k, { 序: 计数++, 父 });
      (n.子级 || []).forEach((c) => 记(c, k));
    })(原def.根, null);
    const 新有 = new Set();
    (function 收(n) {
      if (源键(n) !== null) 新有.add(String(n.源));
      (n.子级 || []).forEach(收);
    })(def.根);
    老表.forEach((v, k) => {
      if (新有.has(k) || !(v.父 === null || 新有.has(v.父))) return;
      const parts = k.split(".");
      const op = { 类型: "删除", 元素: Number(parts[0]) };
      if (parts.length > 1) op.段 = Number(parts[1]);
      ops.push(op);
    });
    const 原文里 = (n) => !!(n && !n.组件 && n.标签 && 分词.RAW.has(n.标签));
    (function 走(n, path) {
      const 子 = n.子级 || [], 父键 = 源键(n);
      if (父键 !== null && !原文里(n)) {
        const 旧 = [];                                     /* 原来就在这个父节点下的老子节点，按新顺序 */
        子.forEach((c, i) => {
          const o = 老表.get(源键(c));
          if (o && o.父 === 父键) 旧.push({ i, 序: o.序 });
        });
        const 留 = new Set(最长上升(旧.map((x) => x.序)).map((k2) => 旧[k2].i));
        子.forEach((c, i) => {
          const k = 源键(c), o = k !== null ? 老表.get(k) : undefined;
          if (k !== null && !o) return;                    /* 源 对不上老树（不该发生）：当它不动，别乱搬 */
          if (o && o.父 === 父键 && 留.has(i)) return;     /* 同父、顺序没变：不动，给别的块当锚 */
          const op = { 类型: "拼装", 父: n.源, 序: i, 路径: path.concat([["子级", i]]), 后: null, 前: null };
          if (k === null) op.节点 = c; else op.移 = c.源;
          for (let a = i - 1; a >= 0 && op.后 === null; a -= 1) if (留.has(a)) op.后 = 源键(子[a]);
          for (let b = i + 1; b < 子.length && op.前 === null; b += 1) if (留.has(b)) op.前 = 源键(子[b]);
          ops.push(op);
        });
      }
      子.forEach((c, i) => 走(c, path.concat([["子级", i]])));
    })(def.根, []);
    return ops;
  }
  function 差异(原def, def) {
    const 原表 = 索引节点(原def && 原def.根);
    const ops = [];
    const 同 = (a, b) => (a === undefined || a === null ? "" : String(a)) === (b === undefined || b === null ? "" : String(b));
    (function 走(n) {
      if (源键(n) === null) return;                        /* 新加的节点整棵都是新的，走 结构差异 */
      const o = 原表[源键(n)];
      if (n.文本 !== undefined && !n.标签 && !n.组件) {
        if (!o || o.文本 !== n.文本) {
          const parts = String(n.源).split(".");
          ops.push({ 类型: "文本", 元素: Number(parts[0]), 段: Number(parts[1]), 原值: o ? o.文本 : "", 值: n.文本 });
        }
        return;
      }
      if (o) {
        if (!同(o.类, n.类)) ops.push(属性改动(n, "class", o.类, n.类));
        if (!同(o.备注, n.备注)) ops.push(属性改动(n, "data-note", o.备注, n.备注));
        const os = 解析样式(o.样式), ns = 解析样式(n.样式);
        Object.keys(os).concat(Object.keys(ns).filter((k) => !(k in os))).forEach((k) => {
          if (os[k] !== ns[k]) ops.push({ 类型: "样式", 元素: n.源, 名: k, 原值: k in os ? os[k] : null, 值: k in ns ? ns[k] : null });
        });
        const oa = o.属性 || {}, na = n.属性 || {};
        Object.keys(oa).concat(Object.keys(na).filter((k) => !(k in oa))).forEach((k) => {
          if (oa[k] !== na[k]) ops.push(属性改动(n, k, oa[k], k in na ? na[k] : null));
        });
      }
      (n.子级 || []).forEach(走);
    })(def.根);
    if (原def) {
      if (!同(原def.名称, def.名称)) ops.push({ 类型: "页面", 名: "名称", 原值: 原def.名称 || "", 值: def.名称 || "" });
      if (!同(原def.尺寸, def.尺寸)) ops.push({ 类型: "页面", 名: "尺寸", 原值: 原def.尺寸 || "", 值: def.尺寸 || "" });
      if (!同(原def.状态表, def.状态表)) ops.push({ 类型: "页面", 名: "状态表", 原值: 原def.状态表 || "", 值: def.状态表 || "" });
      结构差异(原def, def).forEach((op) => ops.push(op));
      数据差异(原def, def).forEach((op) => ops.push(op));
    }
    return ops;
  }

  /* ——————————————— 数据块的差异（2.4） ———————————————
     def.数据块 里每一块整体比（JSON 文本）；变了就出一条
       { 类型: "数据块", 块: id, 值: 改后的整个值, 原值, 细目, 对应 }
     细目 = 逐项的变化 [{ 路径: "rows.2.name", 原值, 新值 }]（原值 null = 原来没有这一项；新值 null = 删掉了），路径按改后的下标写，
       改动日志按它一条一格地记；对应 = 顺序或个数变了的数组「改前下标 → 改后下标」，日志里旧条目的下标按它换算（见 本地服务.js 的 记改动）。
     数组先按内容找最长公共子序列配对（没动的项），剩下的里面改过某几格的项按「相同字段过半」再配一次——挪了位置、改了一格都还认得出是同一项 */
  const 是普通对象 = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  const 路径拼 = (前, 段) => (前 === "" ? String(段) : 前 + "." + 段);
  function 数据差异(原def, def) {
    const 老 = (原def && 原def.数据块) || {}, 新 = (def && def.数据块) || {}, ops = [];
    new Set(Object.keys(老).concat(Object.keys(新))).forEach((id) => {
      const a = 老[id], b = 新[id];
      /* 拼页面新建的数据块（2.4 补）：打开时没有、现在有了 → 整块写进文件（一条 数据块新增，见 数据块新增一处） */
      if (!a && b && b.错误 === undefined && b.值 !== undefined) { ops.push({ 类型: "数据块新增", 块: id, 值: b.值 }); return; }
      if (!a || !b || a.错误 !== undefined || b.错误 !== undefined || a.值 === undefined) return;   /* 读不出来的块不比 */
      if (JSON.stringify(a.值) === JSON.stringify(b.值)) return;
      const 细目 = [], 对应 = {};
      比值(a.值, b.值, "", 细目, 对应);
      ops.push({ 类型: "数据块", 块: id, 值: b.值, 原值: a.值, 细目, 对应 });
    });
    return ops;
  }
  function 比值(老, 新, 路, 出, 对应) {
    if (JSON.stringify(老) === JSON.stringify(新)) return;
    if (是普通对象(老) && 是普通对象(新)) {
      new Set(Object.keys(老).concat(Object.keys(新))).forEach((k) => 比值(老[k], 新[k], 路径拼(路, k), 出, 对应));
      return;
    }
    if (Array.isArray(老) && Array.isArray(新)) {
      const 配 = 数组配对(老, 新);
      老.forEach((项, i) => {
        const j = 配.老到新.get(i);
        if (j !== undefined) 比值(项, 新[j], 路径拼(路, j), 出, 对应);
      });
      const 变了 = 老.length !== 新.length || 新.some((项, j) => 配.新到老.get(j) !== j);
      if (变了) {
        const 表 = {};
        配.老到新.forEach((j, i) => { 表[i] = j; });
        对应[路] = 表;
      }
      新.forEach((项, j) => { if (配.新到老.get(j) === undefined) 列叶子(项, 路径拼(路, j), null, 出); });
      return;
    }
    出.push({ 路径: 路, 原值: 老 === undefined ? null : 老, 新值: 新 === undefined ? null : 新 });
  }
  /* 新加的项：它里面的每个值各记一条（原值 null） */
  function 列叶子(值, 路, 原, 出) {
    if (是普通对象(值)) { Object.keys(值).forEach((k) => 列叶子(值[k], 路径拼(路, k), 原, 出)); return; }
    if (Array.isArray(值)) { 值.forEach((项, i) => 列叶子(项, 路径拼(路, i), 原, 出)); return; }
    出.push({ 路径: 路, 原值: 原, 新值: 值 === undefined ? null : 值 });
  }
  /* 两个字段的像不像：一样是 1；都是文字时看相邻两字的重叠（「李四」和「李四四」0.67，「李四」和「王五」0）；别的不像 */
  function 字段相似(a, b) {
    if (JSON.stringify(a) === JSON.stringify(b)) return 1;
    if (typeof a !== "string" || typeof b !== "string") return 0;
    const x = [], y = [], ca = Array.from(a), cb = Array.from(b);
    for (let i = 0; i + 1 < ca.length; i += 1) x.push(ca[i] + ca[i + 1]);
    for (let i = 0; i + 1 < cb.length; i += 1) y.push(cb[i] + cb[i + 1]);
    if (!x.length || !y.length) return 0;
    let 同 = 0;
    y.forEach((g) => { if (x.indexOf(g) >= 0) 同 += 1; });
    return 2 * 同 / (x.length + y.length);
  }
  /* 两项的像不像：各字段的相似度取平均。两边都是空（"" / null / 没写）的字段不算数——
     两行碰巧都有一格空着不算像，否则「删了一行、另加一行」会被当成「改了一行」 */
  function 相似度(a, b) {
    if (!是普通对象(a) || !是普通对象(b)) return 0;
    const 键 = new Set(Object.keys(a).concat(Object.keys(b)));
    let 和 = 0, 数 = 0;
    键.forEach((k) => {
      const 空 = (v) => v === "" || v === null || v === undefined;
      if (空(a[k]) && 空(b[k])) return;
      和 += 字段相似(a[k], b[k]);
      数 += 1;
    });
    return 数 ? 和 / 数 : 0;
  }
  function 数组配对(老, 新) {
    const a = 老.map((v) => JSON.stringify(v)), b = 新.map((v) => JSON.stringify(v)), n = a.length, m = b.length;
    /* 最长公共子序列（按项的内容比），表长 n+1 × m+1 */
    const L = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
    for (let i = n - 1; i >= 0; i -= 1) for (let j = m - 1; j >= 0; j -= 1) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    const 老到新 = new Map(), 新到老 = new Map();
    let i = 0, j = 0;
    while (i < n && j < m) {
      if (a[i] === b[j]) { 老到新.set(i, j); 新到老.set(j, i); i += 1; j += 1; }
      else if (L[i + 1][j] >= L[i][j + 1]) i += 1;
      else j += 1;
    }
    const 余老 = [], 余新 = [];
    for (let x = 0; x < n; x += 1) if (!老到新.has(x)) 余老.push(x);
    for (let y = 0; y < m; y += 1) if (!新到老.has(y)) 余新.push(y);
    const 候选 = [];
    余老.forEach((x) => 余新.forEach((y) => { const s = 相似度(老[x], 新[y]); if (s >= 0.5) 候选.push({ x, y, s }); }));
    候选.sort((p, q) => q.s - p.s || Math.abs(p.x - p.y) - Math.abs(q.x - q.y) || p.x - q.x || p.y - q.y);
    候选.forEach((c) => { if (!老到新.has(c.x) && !新到老.has(c.y)) { 老到新.set(c.x, c.y); 新到老.set(c.y, c.x); } });
    return { 老到新, 新到老 };
  }

  /* ——————————————— 应用：按改动列表打补丁 ——————————————— */
  /* 开始标签里新加属性的位置：最后一个属性之后（多行写的标签也就接在最后一个属性后面，不动后面的换行缩进）；
     没有属性就紧跟标签名 */
  function 插属性位置(源码, el) {
    let at = -1;
    Object.keys(el.属性范围).forEach((k) => { at = Math.max(at, el.属性范围[k].终点); });
    if (at === -1) at = el.起点 + 1 + el.标签.length;
    return at;
  }
  function 属性一处(ctx, el, 名, 值) {
    const 源码 = ctx.源码;
    const r = el.属性范围[名];
    const 去掉 = 值 === null || 值 === undefined || (布尔属性.has(名) && String(值) === "false");
    /* 新值是 true、而且这类属性本来就能只写名字 → 不写 ="true" */
    const 写裸 = !去掉 && String(值) === "true" && (布尔属性.has(名) || !!(r && !r.引号 && r.值起点 === r.值终点));
    if (去掉) {
      if (!r) return [];
      let s = r.名起点;
      while (s > el.起点 + 1 && /\s/.test(源码[s - 1])) s -= 1;       /* 连同前面的空白一起拿掉 */
      return [{ 起点: s, 终点: r.终点, 文本: "" }];
    }
    if (!r) return [{ 起点: 插属性位置(源码, el), 终点: 插属性位置(源码, el), 文本: 写裸 ? " " + 名 : " " + 名 + '="' + 编码属性值(值, '"') + '"' }];
    if (!r.引号 && r.值起点 === r.值终点) {                            /* 原来只写了属性名 */
      if (写裸) return [];
      return [{ 起点: r.名终点, 终点: r.名终点, 文本: '="' + 编码属性值(值, '"') + '"' }];
    }
    if (写裸) return [{ 起点: r.名终点, 终点: r.终点, 文本: "" }];       /* 去掉 ="…"，只留属性名 */
    if (!r.引号) return [{ 起点: r.值起点, 终点: r.值终点, 文本: '"' + 编码属性值(值, '"') + '"' }];   /* 原来没加引号 */
    return [{ 起点: r.值起点, 终点: r.值终点, 文本: 编码属性值(值, r.引号) }];
  }
  /* 同一个元素上的样式改动一起处理：在 style 的值上按顺序模拟每一条（改值 / 删一条 / 追加一条），最后只换 style 的值。
     没动过的声明用的是源码里的原文（空格、实体写法不变）；原来没有 style 属性就新增一个，删空了就整个去掉 */
  function 样式多处(ctx, el, ops) {
    const r = el.属性范围["style"];
    const 有属性 = !!(r && !(!r.引号 && r.值起点 === r.值终点));
    const 原 = 有属性 ? ctx.源码.slice(r.值起点, r.值终点) : "";
    const 引号 = 有属性 ? r.引号 : '"';
    const 编 = (s) => 编码属性值(s, 引号);
    let work = 原;
    for (const op of ops) {
      const ds = 样式声明区间(work);
      const d = ds.find((x) => x.名 === op.名);
      const 删 = op.值 === null || op.值 === undefined || op.值 === "";
      if (删) {
        if (!d) continue;
        const i = ds.indexOf(d);
        let s = d.起点, e = d.终点;
        /* 删的时候带上分隔符：不是第一条就连同前面的分号（它自己的分号留给下一条当分隔符，是最后一条就连它一起）；
           是第一条就连同后面的分号和空白 */
        if (i > 0) { s = ds[i - 1].值终点; e = i < ds.length - 1 ? d.值终点 : d.终点; }
        else if (i < ds.length - 1) e = ds[i + 1].起点;
        work = work.slice(0, s) + work.slice(e);
      } else if (d) {
        work = work.slice(0, d.值起点) + 编(String(op.值)) + work.slice(d.值终点);
      } else {
        /* 追加：分隔符跟着文件里原来的写法走（原来写 "; " 就 "; "，否则 ";"） */
        const 分隔 = /;\s/.test(原) ? "; " : ";";
        const 前 = /\S/.test(work) ? (/;\s*$/.test(work) ? "" : 分隔) : "";
        work = work + 前 + 编(op.名 + ":" + op.值);
      }
    }
    if (!/\S/.test(work)) return 有属性 ? 属性一处(ctx, el, "style", null) : [];
    if (work === 原) return [];
    if (!有属性) return 属性一处(ctx, el, "style", work);
    if (!r.引号) return [{ 起点: r.值起点, 终点: r.值终点, 文本: '"' + 编码属性值(work, '"') + '"' }];   /* 原来没加引号 */
    return [{ 起点: r.值起点, 终点: r.值终点, 文本: work }];
  }
  function 文本一处(ctx, el, 段, 值) {
    const 文 = String(值 === null || 值 === undefined ? "" : 值).trim();
    const run = el.文本段[段];
    if (!run) {
      if (段 === 0 && !el.文本段.length && 分词.RAW.has(el.标签)) return [{ 起点: el.头终点, 终点: el.头终点, 文本: 编码文本(文) }];
      throw new Error("第 " + (段 + 1) + " 段文字已经不在了");
    }
    const c = 核心区间(run.原文);
    if (!c.核心) return 文 ? [{ 起点: run.起点 + c.终点, 终点: run.起点 + c.终点, 文本: 编码文本(文) }] : [];
    return [{ 起点: run.起点 + c.起点, 终点: run.起点 + c.终点, 文本: 编码文本(文) }];
  }
  function 页面多处(ctx, ops) {
    const html = ctx.doc.元素.find((e) => e.标签 === "html");
    if (!html) throw new Error("页面里没有 <html> 标签");
    const 出 = [];
    for (const op of ops) {
      const 名 = op.名 === "尺寸" ? "data-page-size" : op.名 === "状态表" ? "data-page-states" : "data-page-name";
      const 值 = op.名 === "状态表" && !op.值 ? null : op.值;      /* 状态表清空了就把属性去掉 */
      出.push.apply(出, 属性一处(ctx, html, 名, 值));
      if (op.名 === "名称") {
        const title = ctx.doc.元素.find((e) => e.标签 === "title");
        if (title) 出.push.apply(出, 文本一处(ctx, title, 0, op.值));
      }
    }
    return 出;
  }
  /* 一个元素上的全部改动（文字 / 属性 / 样式）→ 这个元素上的替换区间。样式合并成一次（见 样式多处） */
  function 元素多处(ctx, el, ops) {
    const 出 = [], 样式 = [];
    for (const op of ops) {
      if (op.类型 === "子树") return [{ 起点: el.起点, 终点: el.终点, 文本: String(op.值) }];
      if (op.类型 === "文本") 出.push.apply(出, 文本一处(ctx, el, op.段 || 0, op.值));
      else if (op.类型 === "属性") 出.push.apply(出, 属性一处(ctx, el, op.名, op.值));
      else if (op.类型 === "样式") 样式.push(op);
      else throw new Error("不认识的改动类型：" + op.类型);
    }
    if (样式.length) 出.push.apply(出, 样式多处(ctx, el, 样式));
    return 出;
  }
  /* 把一组「起点, 终点, 文本」从后往前替换进去。被一个更大的替换区间整个包住的小改动丢掉（回退重写子树时）；
     贴在大区间终点上的零宽插入不算包住（它在大区间之后，不在里面） */
  function 替换(源码, 改) {
    const 排 = 改.slice().sort((a, b) => a.起点 - b.起点 || a.终点 - b.终点);
    const 留 = [];
    let 当前 = null, 丢弃 = 0;
    排.forEach((c) => {
      const 贴着终点 = c.起点 === c.终点 && !!当前 && c.起点 === 当前.终点;
      const 包住 = !!当前 && 当前.终点 > 当前.起点 && c.起点 >= 当前.起点 && c.终点 <= 当前.终点 && !贴着终点;
      if (包住) { 丢弃 += 1; return; }
      if (当前 && c.起点 < 当前.终点) throw new Error("两处改动交叉重叠（源码位置 " + c.起点 + "）");
      留.push(c);
      当前 = c;
    });
    let 出 = 源码;
    for (let i = 留.length - 1; i >= 0; i -= 1) {
      const c = 留[i];
      出 = 出.slice(0, c.起点) + c.文本 + 出.slice(c.终点);
    }
    return { 文本: 出, 丢弃 };
  }
  /* ——————————————— 结构改动怎么落到文本上（拼装：加内容 / 删除 / 挪动） ———————————————
     分两遍。第一遍在原文上改属性、改文字、删掉不要的文字段，并给要搬的块、当锚（不动、用来定位）的块打标记；
     第二遍在第一遍的结果上按标记把新块放进去、把老块整段搬过去，最后删该删的、把标记全部去掉。
     标记只在 应用 内部出现，不进文件：
       元素：属性 data-拼装源（每个元素都有：改前的序号）、data-拼装父 / data-拼装锚 / data-拼装移 / data-拼装删 / data-拼装位，值是节点的 源
       文字：包在文字两边的注释 <!--拼装锚:源-->…<!--/拼装锚-->、<!--拼装移:源-->…<!--/拼装移-->、<!--拼装位:…-->…<!--/拼装位-->
       新子树里老节点原本的位置先生成 <!--拼装挪:源-->，搬过去时替换掉
     老块搬动保留原文本（注释、引号、里面的缩进都原样），只按落点调整每一行的缩进；新块按文件自己的缩进写。
     搬完按 源 标记算出 对应（改前的元素序号 → 改后的序号），改动日志靠它给元素换标识、清掉被删块的旧条目 */
  const 标记名 = { 源: "data-拼装源", 父: "data-拼装父", 锚: "data-拼装锚", 移: "data-拼装移", 删: "data-拼装删", 位: "data-拼装位" };
  const 注释名 = { 锚: "拼装锚", 移: "拼装移" };
  const 是文字键 = (k) => String(k).indexOf(".") !== -1;
  /* pos 所在行的行首缩进（pos 前面到换行只有空白时才有）；pos 不在行首返回 null */
  function 行缩进(文本, pos) {
    let a = pos;
    while (a > 0 && 文本[a - 1] !== "\n" && 文本[a - 1] !== "\r") a -= 1;
    const 前 = 文本.slice(a, pos);
    return /^[ \t]*$/.test(前) ? 前 : null;
  }
  /* pos 之后（隔一段空白）遇到的第一个换行有多长：有就是块状排版（各占一行），没有就是行内 */
  function 后面换行(文本, pos) {
    const m = 文本.slice(pos).match(/^[ \t]*\r?\n/);
    return m ? m[0].length : 0;
  }
  function 换行符(文本) { return /\r\n/.test(文本) ? "\r\n" : "\n"; }
  /* 一块搬走 / 删掉时拿掉的范围：独占一行的连同行首缩进、行尾换行一起拿掉，不留空行；行内的只拿它自己 */
  function 块范围(文本, s, e) {
    const ind = 行缩进(文本, s), 后 = 后面换行(文本, e);
    if (ind !== null && 后) return { 起点: s - ind.length, 终点: e + 后 };
    return { 起点: s, 终点: e };
  }
  /* 文件的缩进单位：父元素和它结束标签（或第一个子元素）的缩进之差；看不出来按 2 个空格（用 Tab 缩进的按 1 个 Tab） */
  function 缩进单位(文本, el) {
    const 父 = 行缩进(文本, el.起点), 闭 = el.尾起点 > el.头终点 ? 行缩进(文本, el.尾起点) : null;
    const 深 = (a, b) => (a !== null && b !== null && b.length > a.length && b.slice(0, a.length) === a ? b.slice(a.length) : null);
    const 子 = (el.子 || []).find((c) => 行缩进(文本, c.起点) !== null);
    return 深(父, 闭) || (子 ? 深(父, 行缩进(文本, 子.起点)) : null) || (父 && 父.charAt(0) === "\t" ? "\t" : "  ");
  }
  /* 一段要搬的块里哪些地方不能动缩进：pre / textarea / script / style 的内容里、跨行的属性值里（这些里面的行首空白是有意义的）。
     按块自己的文本重新分词来看，返回相对块开头的区间 [起, 止)：行首落在区间里的行原样保留，其余的行跟着落点走 */
  function 敏感区间(块) {
    let doc;
    try { doc = 分词.解析(块); } catch (err) { return [[0, 块.length]]; }
    const 出 = [];
    for (const e of doc.元素) {
      if (e.标签 === "pre" || 分词.RAW.has(e.标签)) 出.push([e.头终点, e.尾起点]);
      for (const k of Object.keys(e.属性范围)) {
        const r = e.属性范围[k];
        if (r.值起点 < r.值终点 && 块.slice(r.值起点, r.值终点).indexOf("\n") !== -1) 出.push([r.值起点, r.值终点]);
      }
    }
    return 出;
  }
  /* 块里第二行起每行加 / 去 差 个空格（第一行的缩进由落点决定）；行首落在 区间 里的行不动 */
  function 重缩进(块, 差, 区间) {
    if (!差) return 块;
    const 行 = 块.split("\n");
    let 位 = 行[0].length + 1;
    for (let i = 1; i < 行.length; i += 1) {
      const 长 = 行[i].length;
      if (长 && !/^[\r]*$/.test(行[i]) && !(区间 || []).some((r) => r[0] < 位 && 位 < r[1])) {
        if (差 > 0) 行[i] = new Array(差 + 1).join(" ") + 行[i];
        else { let k = 0; while (k < -差 && 行[i].charAt(k) === " ") k += 1; 行[i] = 行[i].slice(k); }
      }
      位 += 长 + 1;
    }
    return 行.join("\n");
  }
  /* 锚（不动的兄弟）现在在哪：起 / 止 = 这一块内容的开头和结尾，缩进 = 它那一行的行首缩进（行内的是 null） */
  function 找锚(文本, doc, id) {
    if (!是文字键(id)) {
      const el = doc.元素.find((e) => e.属性[标记名.锚] === String(id));
      return el ? { 起: el.起点, 止: el.终点, 缩进: 行缩进(文本, el.起点) } : null;
    }
    const 开 = 文本.indexOf("<!--拼装锚:" + id + "-->");
    if (开 === -1) return null;
    const 起 = 开 + ("<!--拼装锚:" + id + "-->").length, 止 = 文本.indexOf("<!--/拼装锚-->", 起);
    return 止 === -1 ? null : { 起, 止, 缩进: 行缩进(文本, 起) };
  }
  /* 已经放好的前一块现在在哪（元素根标签上带 位 标记；文字是包着它的注释） */
  function 找位(文本, doc, 位) {
    const el = doc.元素.find((e) => e.属性[标记名.位] === 位);
    if (el) return { 起: el.起点, 止: el.终点 };
    const 开 = 文本.indexOf("<!--拼装位:" + 位 + "-->");
    if (开 === -1) return null;
    const 闭 = 文本.indexOf("<!--/拼装位-->", 开);
    return 闭 === -1 ? null : { 起: 开, 止: 闭 + "<!--/拼装位-->".length };
  }
  /* 要搬的老块：拿掉的范围、块文本、原来的缩进、能不能改缩进 */
  function 找移(文本, doc, id) {
    if (!是文字键(id)) {
      const el = doc.元素.find((e) => e.属性[标记名.移] === id);
      if (!el) return null;
      const r = 块范围(文本, el.起点, el.终点);
      return { 元素: true, id, 起点: r.起点, 终点: r.终点, 文本: 文本.slice(el.起点, el.终点), 旧缩进: 行缩进(文本, el.起点) || "" };
    }
    const 开 = 文本.indexOf("<!--拼装移:" + id + "-->");
    if (开 === -1) return null;
    const 闭 = 文本.indexOf("<!--/拼装移-->", 开);
    if (闭 === -1) return null;
    const 全 = 闭 + "<!--/拼装移-->".length, ind = 行缩进(文本, 开), 后 = 后面换行(文本, 全);
    const 整行 = ind !== null && 后;
    return { 文字: true, id, 起点: 整行 ? 开 - ind.length : 开, 终点: 整行 ? 全 + 后 : 全, 文本: 文本.slice(开, 全), 旧缩进: ind || "" };
  }
  /* 接在一块后面：块状排版时另起一行、缩进跟着那一块走；行内的紧接着放 */
  function 接在后(文本, 起, 止, 取块, 换) {
    const m = 文本.slice(止).match(/^[ \t]*(\r?\n)([ \t]*)/);
    if (m) {
      const 缩 = 行缩进(文本, 起), ind = 缩 !== null ? 缩 : m[2];
      return { 起点: 止, 文本: 换 + ind + 取块(ind) };
    }
    return { 起点: 止, 文本: 取块(null) };
  }
  /* 放在一块前面：那一块独占一行就也独占一行（缩进相同），行内的紧接着放 */
  function 放在前(文本, 起, 取块, 换) {
    const ind = 行缩进(文本, 起);
    if (ind !== null) return { 起点: 起, 文本: 取块(ind) + 换 + ind };
    return { 起点: 起, 文本: 取块(null) };
  }
  /* 父元素里没有不动的兄弟（新顺序里这几块就是全部子级）：从内容的最前面放 */
  function 放进父(文本, 父, 单位, 取块, 换) {
    const ind = 行缩进(文本, 父.起点), 内 = (ind !== null ? ind : "") + 单位;
    const 空 = 文本.slice(父.头终点, 父.尾起点);
    if (空 === "") return { 起点: 父.头终点, 文本: 换 + 内 + 取块(内) + 换 + (ind !== null ? ind : "") };
    if (/^[ \t]*\r?\n/.test(空)) return { 起点: 父.头终点, 文本: 换 + 内 + 取块(内) };
    return { 起点: 父.头终点, 文本: 取块(null) };
  }
  /* 搬过去以后这一块就算「放好」的了：把 搬 的标记换成 位 的标记（下一块要接在它后面），并按落点改缩进 */
  function 换标记(切, ind, 位) {
    let 块 = 切.文本;
    if (切.元素) {
      块 = 块.replace(" " + 标记名.移 + '="' + 切.id + '"', " " + 标记名.位 + '="' + 位 + '"');
      if (ind !== null) 块 = 重缩进(块, ind.length - 切.旧缩进.length, 敏感区间(块));
      return 块;
    }
    return 块.replace("<!--拼装移:" + 切.id + "-->", "<!--拼装位:" + 位 + "-->").replace("<!--/拼装移-->", "<!--/拼装位-->");
  }
  function 落点键(op) { return String(op.父) + "|" + op.后 + "|" + op.前; }
  /* 新子树里的占位：把带这个 源 的老块切下来放进去（块里的标记去掉；不用再接别的块） */
  function 填占位(文本, doc, m, 换) {
    const id = m[1], 起 = m.index, 止 = 起 + m[0].length, 切 = 找移(文本, doc, id);
    if (!切) throw new Error("要挪进新内容的第 " + id + " 块找不到了");
    let 块;
    if (切.元素) {
      块 = 切.文本.replace(" " + 标记名.移 + '="' + id + '"', "");
      const ind = 行缩进(文本, 起);
      if (ind !== null) 块 = 重缩进(块, ind.length - 切.旧缩进.length, 敏感区间(块));
    } else {
      块 = 切.文本.replace("<!--拼装移:" + id + "-->", "").replace("<!--/拼装移-->", "");
    }
    return [{ 起点: 切.起点, 终点: 切.终点, 文本: "" }, { 起点: 起, 终点: 止, 文本: 块.replace(/\n/g, 换) }];
  }
  /* 第二遍：放新块、搬老块（一次一块，每块都按当前文本重新定位），然后删该删的，最后去掉全部标记 */
  function 搬运(文本, 拼装, 删元素) {
    const 换 = 换行符(文本), 组 = new Map(), 全部 = [];
    拼装.forEach((op) => { const k = 落点键(op); if (!组.has(k)) 组.set(k, []); 组.get(k).push({ op, 放好: false }); });
    组.forEach((list) => { list.sort((a, b) => a.op.序 - b.op.序); list.forEach((it) => 全部.push(it)); });
    for (let 轮 = 0; 轮 < 5000; 轮 += 1) {
      const doc = 分词.解析(文本);
      const m = 文本.match(/<!--拼装挪:([\d.]+)-->/);
      if (m) { 文本 = 替换(文本, 填占位(文本, doc, m, 换)).文本; continue; }
      const it = 全部.find((x) => !x.放好);
      if (!it) break;
      const list = 组.get(落点键(it.op)), i = list.indexOf(it), op = it.op;
      const 父 = doc.元素.find((e) => e.属性[标记名.父] === String(op.父));
      if (!父) throw new Error("找不到要放内容的那一块（第 " + op.父 + " 个元素）");
      const 单位 = 缩进单位(文本, 父), 位 = op.父 + ":" + op.序;
      let 切 = null, 取块;
      if (op.节点) {
        取块 = (ind) => (ind !== null ? 生成(op.节点, ind, { 单位, 占位: true, 位 }) : 生成(op.节点, "", { 单行: true, 占位: true, 位 })).replace(/\n/g, 换);
      } else {
        切 = 找移(文本, doc, String(op.移));
        if (!切) throw new Error("要挪动的第 " + op.移 + " 块找不到了");
        取块 = (ind) => 换标记(切, ind, 位);
      }
      let 落 = null;
      if (i > 0) { const p = 找位(文本, doc, list[i - 1].op.父 + ":" + list[i - 1].op.序); if (p) 落 = 接在后(文本, p.起, p.止, 取块, 换); }
      if (!落 && op.后 !== null && op.后 !== undefined) { const a = 找锚(文本, doc, op.后); if (a) 落 = 接在后(文本, a.起, a.止, 取块, 换); }
      if (!落 && op.前 !== null && op.前 !== undefined) { const b = 找锚(文本, doc, op.前); if (b) 落 = 放在前(文本, b.起, 取块, 换); }
      if (!落) 落 = 放进父(文本, 父, 单位, 取块, 换);
      if (切 && 落.起点 > 切.起点 && 落.起点 < 切.终点) throw new Error("不能把一块内容挪进它自己里面");
      const 改 = [];
      if (切) 改.push({ 起点: 切.起点, 终点: 切.终点, 文本: "" });
      改.push({ 起点: 落.起点, 终点: 落.起点, 文本: 落.文本 });
      it.放好 = true;
      文本 = 替换(文本, 改).文本;
    }
    const doc = 分词.解析(文本), 删 = [];
    doc.元素.forEach((el) => {
      if (el.属性[标记名.删] === undefined) return;
      const r = 块范围(文本, el.起点, el.终点);
      删.push({ 起点: r.起点, 终点: r.终点, 文本: "" });
    });
    if (删.length) 文本 = 替换(文本, 删).文本;
    /* 改前的元素序号 → 改后的序号：新块没有 源 标记，被删的块已经不在了 */
    const 对应 = {};
    分词.解析(文本).元素.forEach((el, i) => { if (el.属性[标记名.源] !== undefined) 对应[el.属性[标记名.源]] = i; });
    return { 文本: 去标记(文本), 对应 };
  }
  /* 标记全部拿掉：元素上的标记属性（连同前面那一个空格）、文字两边的标记注释 */
  function 去标记(文本) {
    const doc = 分词.解析(文本), ctx = { 源码: 文本, doc }, 改 = [];
    const 名们 = [标记名.源, 标记名.父, 标记名.锚, 标记名.移, 标记名.删, 标记名.位];
    doc.元素.forEach((el) => 名们.forEach((名) => { if (el.属性[名] !== undefined) 改.push.apply(改, 属性一处(ctx, el, 名, null)); }));
    doc.注释.forEach((c) => { if (/^<!--\/?拼装/.test(文本.slice(c.起点, c.终点))) 改.push({ 起点: c.起点, 终点: c.终点, 文本: "" }); });
    return 改.length ? 替换(文本, 改).文本 : 文本;
  }
  /* 第一遍里给结构改动打标记：父元素、锚、要搬的块、要删的块各打各的属性；文字段包注释；删掉的文字段直接拿掉 */
  function 结构标记(ctx, 拼装, 删元素, 删文字) {
    const 改 = [];
    const 元素标 = (序号, 名) => {
      const el = ctx.doc.元素[Number(序号)];
      if (!el) throw new Error("第 " + 序号 + " 个元素不在页面里了");
      改.push.apply(改, 属性一处(ctx, el, 名, String(序号)));
    };
    const 文字段 = (键) => {
      const p = String(键).split("."), el = ctx.doc.元素[Number(p[0])], run = el && el.文本段[Number(p[1])];
      if (!run) throw new Error("第 " + p[0] + " 个元素的第 " + (Number(p[1]) + 1) + " 段文字已经不在了");
      return { run, c: 核心区间(run.原文) };
    };
    const 文字标 = (键, 名) => {
      const { run, c } = 文字段(键), s = run.起点 + c.起点, e = run.起点 + c.终点;
      改.push({ 起点: s, 终点: s, 文本: "<!--" + 名 + ":" + 键 + "-->" });
      改.push({ 起点: e, 终点: e, 文本: "<!--/" + 名 + "-->" });
    };
    const 锚集 = new Set(), 父集 = new Set(), 移集 = new Set();
    /* 新子树里带 源 的老节点只要最外层那个（它里面的跟着它整段搬） */
    const 收老 = (n) => { if (源键(n) !== null) { 移集.add(源键(n)); return; } (n.子级 || []).forEach(收老); };
    拼装.forEach((op) => {
      父集.add(String(op.父));
      [op.后, op.前].forEach((a) => { if (a !== null && a !== undefined) 锚集.add(String(a)); });
      if (op.移 !== undefined && op.移 !== null) 移集.add(String(op.移));
      if (op.节点) 收老(op.节点);
    });
    父集.forEach((k) => 元素标(k, 标记名.父));
    锚集.forEach((k) => 标(k, "锚"));
    移集.forEach((k) => 标(k, "移"));
    function 标(键, 种) { if (是文字键(键)) 文字标(键, 注释名[种]); else 元素标(键, 标记名[种]); }
    /* 每个元素都带上自己改前的序号：搬完以后按它算出「改前的第几个 → 改后的第几个」（只删文字段时元素序号不变，不用打） */
    if (拼装.length || 删元素.length) ctx.doc.元素.forEach((el, i) => 改.push.apply(改, 属性一处(ctx, el, 标记名.源, String(i))));
    删元素.forEach((op) => 元素标(op.元素, 标记名.删));
    删文字.forEach((op) => {
      const { run, c } = 文字段(op.元素 + "." + op.段);
      let s = run.起点 + c.起点, e = run.起点 + c.终点;
      const ind = 行缩进(ctx.源码, s), 后 = 后面换行(ctx.源码, e);
      if (ind !== null && 后) { s -= ind.length; e += 后; }
      改.push({ 起点: s, 终点: e, 文本: "" });
    });
    return 改;
  }
  /* 数据块的内容整个换掉：只动 <script …> 和 </script> 之间的内容，别处一个字节不碰。
     写法跟着原块走——原来多行（第一项另起一行、有缩进）就还多行，每行缩进 = 原来收尾行的缩进，缩进单位取第一项比收尾行多出来的那一段；
     原来压成一行的还写一行（紧凑写法）。换行符跟原文（CRLF / LF）。
     多行的排法按套件用法示例的习惯（写JSON）：短的数组（≤ 60 字符）写一行，别的一个元素一行；
     对象里都是字符串 / 数字这种值、整行不超过 160 字符的写一行（表格的一行、一个列定义），别的属性一个一行 */
  function 一行(v) {
    if (Array.isArray(v)) return "[" + v.map(一行).join(", ") + "]";
    if (是普通对象(v)) {
      const 键 = Object.keys(v);
      return 键.length ? "{ " + 键.map((k) => JSON.stringify(k) + ": " + 一行(v[k])).join(", ") + " }" : "{}";
    }
    return JSON.stringify(v);
  }
  function 写JSON(v, 单位, 缩进) {
    if (!是普通对象(v) && !Array.isArray(v)) return JSON.stringify(v);
    const 紧 = 一行(v);
    if (Array.isArray(v)) {
      if (紧.length <= 60) return 紧;
      const 内 = 缩进 + 单位;
      return "[\n" + 内 + v.map((x) => 写JSON(x, 单位, 内)).join(",\n" + 内) + "\n" + 缩进 + "]";
    }
    const 键 = Object.keys(v);
    const 都是值 = 键.every((k) => { const x = v[k]; return x === null || typeof x !== "object"; });
    if (紧.length <= 60 || (都是值 && 紧.length <= 160)) return 紧;
    const 内 = 缩进 + 单位;
    return "{\n" + 内 + 键.map((k) => JSON.stringify(k) + ": " + 写JSON(v[k], 单位, 内)).join(",\n" + 内) + "\n" + 缩进 + "}";
  }
  function 数据块一处(ctx, op) {
    const id = String(op.块), rec = ctx.doc.数据块.get(id);
    if (!rec) throw new Error("页面里没有 id 为「" + id + "」的数据块");
    const 原 = String(rec.内容), 换 = 换行符(原);
    /* 内容 = 前导空白 + 正文 + 尾随空白：前导、尾随原样留着（<script> 后面换不换行、</script> 前面缩进多少都跟着原块走） */
    const 前导 = (原.match(/^\s*/) || [""])[0], 尾随 = (原.match(/\s*$/) || [""])[0];
    const 核心 = 原.slice(前导.length, 原.length - 尾随.length);
    const 行 = 核心.split(/\r?\n/);
    let 文本 = 一行(op.值);
    if (行.length >= 2) {
      /* 多行写法：收尾那一行（} 或 ]）的缩进就是正文的基准缩进；缩进单位 = 第一项比它多出来的那一段，看不出来按 2 个空格（Tab 缩进按 1 个 Tab） */
      const 尾缩 = (行[行.length - 1].match(/^[ \t]*/) || [""])[0], 首缩 = (行[1].match(/^[ \t]*/) || [""])[0];
      const 单位 = 首缩.length > 尾缩.length && 首缩.slice(0, 尾缩.length) === 尾缩 ? 首缩.slice(尾缩.length) : (首缩.charAt(0) === "\t" ? "\t" : "  ");
      文本 = 写JSON(op.值, 单位, 尾缩).split("\n").join(换);
    }
    const el = rec.元素;
    return [{ 起点: el.头终点, 终点: el.尾起点, 文本: 前导 + 文本 + 尾随 }];
  }
  /* 拼页面新建的数据块（2.4 补）：整段 <script type="application/json" id="…"> 插进文件——只增，别处一个字节不动。
     落点：有现有数据块就紧挨着最后一个（同一层、同一缩进）；没有就放在 body 最后一个可见元素后面
     （脚本之前，和套件用法示例「组件后面跟着它的数据块」的习惯一致）；body 里没有可放的位置就从 body 内容开头放。
     内容的写法用 写JSON（短的一行、长的展开）：缩进单位跟现有块学，看不出来就 2 个空格（Tab 缩进的页面按 1 个 Tab）；
     基准缩进 = 落点那一行的行首缩进，换行符跟原文 */
  function 数据块缩进单位(rec) {
    const 行 = String((rec && rec.内容) || "").split(/\r?\n/);
    if (行.length < 2) return null;
    const 尾缩 = (行[行.length - 1].match(/^[ \t]*/) || [""])[0], 首缩 = (行[1].match(/^[ \t]*/) || [""])[0];
    return 首缩.length > 尾缩.length && 首缩.slice(0, 尾缩.length) === 尾缩 ? 首缩.slice(尾缩.length) : null;
  }
  function 数据块新增一处(ctx, op) {
    const id = String(op.块);
    /* id 同时是组件 src 的写法（#id），只能用中文、字母、数字、下划线、短横线和点；不合法的写出去整页体检都过不了，直接拒 */
    if (!/^[\w\-.\u4e00-\u9fa5]+$/.test(id)) throw new Error("数据块的 id 只能用中文、字母、数字、下划线、短横线和点，现在要写的是「" + id + "」");
    if (ctx.doc.数据块.has(id)) throw new Error("页面里已经有 id 为「" + id + "」的数据块");
    const 源码 = ctx.源码, 换 = 换行符(源码), body = ctx.doc.元素.find((e) => e.标签 === "body");
    if (!body) throw new Error("页面里没有 <body>，放不下数据块");
    let 单位 = null, 基缩 = "", 落 = null;
    const 块们 = Array.from(ctx.doc.数据块.values());
    for (const rec of 块们) { 单位 = 数据块缩进单位(rec); if (单位) break; }
    /* 接在锚的终点后面另起一行（锚自己的行尾换行不动，锚后面没有换行也照接）：
       基准缩进 = 锚那一行的行首缩进；锚是行内的就照下一行的缩进 */
    const 接在后面 = (el) => {
      const ind = 行缩进(源码, el.起点);
      if (ind !== null) 基缩 = ind;
      else { const m = 源码.slice(el.终点).match(/^[ \t]*(?:\r?\n)([ \t]*)/); 基缩 = m ? m[1] : ""; }
      return { 起点: el.终点, 文本: 换 + 基缩 };
    };
    if (块们.length) {
      落 = 接在后面(块们[块们.length - 1].元素);           /* 数据块 Map 按解析顺序 = 文档顺序，最后一个就是文件里最后那块 */
    } else {
      const 可见 = ctx.doc.元素.filter((e) => e.父 === body && e.标签 !== "script");
      if (可见.length) 落 = 接在后面(可见[可见.length - 1]);
      else {
        const ind = 行缩进(源码, body.起点);
        基缩 = (ind !== null ? ind : "") + "  ";
        落 = { 起点: body.头终点, 文本: 换 + 基缩 };
      }
    }
    if (!单位) 单位 = 基缩.charAt(0) === "\t" ? "\t" : "  ";
    const 块文本 = '<script type="application/json" id="' + 编码属性值(id, '"') + '">' + 换 + 基缩 +
      写JSON(op.值, 单位, 基缩).split("\n").join(换) + 换 + 基缩 + "</script>";
    return [{ 起点: 落.起点, 终点: 落.起点, 文本: 落.文本 + 块文本 }];
  }
  function 应用(源码, ops) {
    源码 = String(源码 || "");
    let doc;
    try { doc = 分词.解析(源码); } catch (err) { return { ok: false, 错误: String(err && err.message || err), 文本: 源码, 回退: [], 丢弃: 0 }; }
    const ctx = { 源码, doc };
    const 改 = [], 回退 = [], 错误 = [];
    /* 按元素归组：同一个元素的改动一起定位（样式合并成一次），回退重写子树时也是按元素 */
    const 组 = {}, 顺序 = [], 页面组 = [], 数据块组 = [], 数据块新增组 = [], 拼装 = [], 删元素 = [], 删文字 = [];
    (ops || []).forEach((op) => {
      if (!op || typeof op !== "object") return;
      if (op.类型 === "页面") { 页面组.push(op); return; }
      if (op.类型 === "数据块") { 数据块组.push(op); return; }
      if (op.类型 === "数据块新增") { 数据块新增组.push(op); return; }
      if (op.类型 === "拼装") { 拼装.push(op); return; }
      if (op.类型 === "删除") { (op.段 === undefined ? 删元素 : 删文字).push(op); return; }
      const k = String(op.元素);
      if (!组[k]) { 组[k] = []; 顺序.push(k); }
      组[k].push(op);
    });
    if (页面组.length) {
      try { 改.push.apply(改, 页面多处(ctx, 页面组)); } catch (err) { 错误.push("页面：" + String(err && err.message || err)); }
    }
    数据块组.forEach((op) => {
      try { 改.push.apply(改, 数据块一处(ctx, op)); } catch (err) { 错误.push("数据块：" + String(err && err.message || err)); }
    });
    数据块新增组.forEach((op) => {
      try { 改.push.apply(改, 数据块新增一处(ctx, op)); } catch (err) { 错误.push("数据块新增：" + String(err && err.message || err)); }
    });
    for (const k of 顺序) {
      const el = ctx.doc.元素[Number(k)], list = 组[k];
      try {
        if (!el) throw new Error("第 " + k + " 个元素不在页面里了");
        改.push.apply(改, 元素多处(ctx, el, list));
      } catch (err) {
        /* 定位失败：带着这个元素改完后的整段 HTML 才有得回退；没有就原样报错 */
        const 子树 = list.map((op) => op.子树).find((s) => s !== undefined && s !== null);
        if (!el || 子树 === undefined) { 错误.push((list[0].类型 ? list[0].类型 + "：" : "") + String(err && err.message || err)); continue; }
        回退.push({ 元素: Number(k), 名: list.map((op) => op.名 || op.类型).join("/"), 原因: String(err && err.message || err) });
        改.push({ 起点: el.起点, 终点: el.终点, 文本: String(子树) });
      }
    }
    if (!错误.length && (拼装.length || 删元素.length || 删文字.length)) {
      try { 改.push.apply(改, 结构标记(ctx, 拼装, 删元素, 删文字)); } catch (err) { 错误.push("拼装：" + String(err && err.message || err)); }
    }
    if (错误.length) return { ok: false, 错误: 错误.join("；"), 文本: 源码, 回退, 丢弃: 0 };
    let 出 = 源码, 丢弃 = 0, 对应 = null;
    try {
      const r = 替换(源码, 改);
      出 = r.文本; 丢弃 = r.丢弃;
      if (拼装.length || 删元素.length) { const b = 搬运(出, 拼装, 删元素); 出 = b.文本; 对应 = b.对应; }
      return { ok: true, 错误: "", 文本: 出, 回退, 丢弃, 对应 };
    } catch (err) {
      return { ok: false, 错误: String(err && err.message || err), 文本: 源码, 回退, 丢弃: 0 };
    }
  }

  /* 页面的标签结构问题（没闭合、自闭合…）：服务端保存前查，拼页面打开前查 */
  function 结构问题(文本) {
    try { return 分词.解析(String(文本 || "")).结构问题; } catch (err) { return [{ 规则: "html.parse", 信息: String(err && err.message || err), 行: 0, 列: 0 }]; }
  }

  /* ——————————————— 序列化：节点 → HTML（回退重写子树用；压成一行的写法） ——————————————— */
  function 序列化(n) {
    if (n === null || n === undefined) return "";
    if (typeof n === "string") return 编码文本(n);
    if (n.文本 !== undefined && !n.标签 && !n.组件) return 编码文本(n.文本);
    const tag = n.组件 || n.标签 || "div";
    let s = "<" + tag;
    if (n.类) s += ' class="' + 编码属性值(n.类, '"') + '"';
    if (n.样式) s += ' style="' + 编码属性值(n.样式, '"') + '"';
    if (n.备注) s += ' data-note="' + 编码属性值(n.备注, '"') + '"';
    Object.keys(n.属性 || {}).forEach((k) => {
      const v = n.属性[k];
      if (布尔属性.has(k) && (v === "true" || v === "")) s += " " + k;
      else s += " " + k + '="' + 编码属性值(v, '"') + '"';
    });
    s += ">";
    if (分词.VOID.has(tag)) return s;
    (n.子级 || []).forEach((c) => { s += 序列化(c); });
    return s + "</" + tag + ">";
  }

  /* ——————————————— 生成：拼页面新加的节点 → HTML（块状写法） ——————————————— */
  const 是元素节点 = (c) => !!(c && typeof c === "object" && (c.标签 || c.组件));
  /* 开始标签：slot 在最前，然后是参数（按节点里的顺序），再是 class、style、笔记标识——和示例页的习惯一致 */
  function 属性文本(n, 位) {
    const a = n.属性 || {};
    let s = "";
    if (a.slot !== undefined) s += ' slot="' + 编码属性值(a.slot, '"') + '"';
    Object.keys(a).forEach((k) => {
      const v = a[k];
      if (k === "slot" || v === undefined || v === null) return;
      if (布尔属性.has(k) && (v === "true" || v === "")) s += " " + k;
      else s += " " + k + '="' + 编码属性值(v, '"') + '"';
    });
    if (n.类) s += ' class="' + 编码属性值(n.类, '"') + '"';
    if (n.样式) s += ' style="' + 编码属性值(n.样式, '"') + '"';
    if (n.备注) s += ' data-note="' + 编码属性值(n.备注, '"') + '"';
    if (位 !== undefined) s += " " + 标记名.位 + '="' + 位 + '"';
    return s;
  }
  /* 有子元素时每个子元素一行、缩进跟着落点走（单位 = 文件自己的缩进单位）；只有一段文字就写一行。
     单行：压成一行（放在行内位置时）。带 源 的老节点（新子树里挪进来的）在它的位置写占位注释，应用时把原文本搬过来 */
  function 生成(n, 缩进, 选项) {
    选项 = 选项 || {};
    if (n === null || n === undefined) return "";
    if (typeof n === "string") return 编码文本(n);
    if (!是元素节点(n)) {
      if (!选项.占位 || 源键(n) === null) return 编码文本(n.文本 === undefined ? "" : n.文本);
      return "<!--拼装挪:" + n.源 + "-->";
    }
    if (选项.占位 && 源键(n) !== null) return "<!--拼装挪:" + n.源 + "-->";   /* 老节点：原文本整段搬过来，这里先留位 */
    const tag = n.组件 || n.标签 || "div";
    let s = "<" + tag + 属性文本(n, 选项.位) + ">";
    if (分词.VOID.has(tag)) return s;
    const 子 = [];
    if (n.文本 !== undefined && n.文本 !== "") 子.push({ 文本: n.文本 });
    (n.子级 || []).forEach((c) => 子.push(c));
    if (!子.length) return s + "</" + tag + ">";
    const 下 = (位) => { const o = { 单位: 选项.单位, 占位: 选项.占位 }; if (位 !== undefined) o.位 = 位; return o; };
    if (选项.单行 || !子.some(是元素节点)) return s + 子.map((c) => 生成(c, "", Object.assign({ 单行: true }, 下()))).join("") + "</" + tag + ">";
    const 内 = 缩进 + (选项.单位 || "  ");
    return s + "\n" + 子.map((c) => 内 + 生成(c, 内, 下())).join("\n") + "\n" + 缩进 + "</" + tag + ">";
  }

  /* ——————————————— 预览：给每个元素标上节点路径 ——————————————— */
  function 预览(文本, 路径表, 选项) {
    文本 = String(文本 || "");
    选项 = 选项 || {};
    const doc = 分词.解析(文本);
    const 改 = [];
    let k = 0;
    doc.元素.forEach((el) => {
      /* 祖先里有不进树的（noscript、template 这些）的元素也不在节点树里，不占序号；html 本身是整页的外壳，不算 */
      let 在树里 = !不进树.has(el.标签);
      for (let e = el.父; 在树里 && e && e.标签 !== "#文档"; e = e.父) if (e.标签 !== "html" && 不进树.has(e.标签)) 在树里 = false;
      if (!在树里) return;
      const p = 路径表 ? 路径表[k] : null;
      k += 1;
      if (!p || 不加标记.has(el.标签)) return;
      const at = 插属性位置(文本, el);
      改.push({ 起点: at, 终点: at, 文本: ' data-画布节点="' + JSON.stringify(p).replace(/&/g, "&amp;").replace(/"/g, "&quot;") + '"' });
    });
    const low = 文本.toLowerCase();
    let at = low.lastIndexOf("</body>");
    if (at === -1) at = low.lastIndexOf("</html>");
    if (at === -1) at = 文本.length;
    改.push({ 起点: at, 终点: at, 文本: '<script src="' + (选项.桥 || "../资源/预览桥.js") + '"></script>' });
    return 替换(文本, 改).文本;
  }

  /* ——————————————— 元素标识与改动核对 ——————————————— */
  function 路径(doc, el) {
    const steps = [];
    for (let e = el; e && e.父 && e.父.标签 !== "#文档"; e = e.父) {
      const sibs = e.父.子.filter((c) => c.标签 === e.标签);
      steps.unshift(e.标签 + ":nth-of-type(" + (sibs.indexOf(e) + 1) + ")");
    }
    return steps.join(">");
  }
  /* 标识优先用笔记标识，其次 id，都没有才用位置（位置在增删元素后会变，所以排最后）。
     第二个参数给元素或元素序号都行 */
  function 标识(doc, el) {
    if (typeof el === "number") el = doc.元素[el];
    if (!el) return null;
    const note = el.属性["data-note"], id = el.属性.id;
    return { 标识: note ? "data-note:" + note : id ? "id:" + id : "路径:" + 路径(doc, el), 标签: el.标签, 行: el.行 };
  }
  function 按路径(doc, p) {
    if (!p) return doc.元素.find((e) => e.标签 === "body") || null;
    /* 路径() 不记 html（它一定只有一个、在最外层），所以从 html 的下一层开始找 */
    let el = doc.元素.find((e) => e.标签 === "html" && e.父 === doc.根) || null;
    for (const step of String(p).split(">")) {
      const m = step.match(/^([a-z0-9-]+):nth-of-type\((\d+)\)$/);
      if (!m) return null;
      const 池 = m[1] === "html" && el && el.标签 === "html" ? doc.根.子 : (el ? el.子 : []);
      const sibs = 池.filter((c) => c.标签 === m[1]);
      el = sibs[Number(m[2]) - 1] || null;
      if (!el) return null;
    }
    return el;
  }
  function 找元素(doc, 标识串) {
    const s = String(标识串 || "");
    if (s.indexOf("data-note:") === 0) { const v = s.slice(10); return doc.元素.find((e) => e.属性["data-note"] === v) || null; }
    if (s.indexOf("id:") === 0) { const v = s.slice(3); return doc.元素.find((e) => e.属性.id === v) || null; }
    if (s.indexOf("路径:") === 0) return 按路径(doc, s.slice(3));
    return null;
  }
  /* 拼页面新加的节点在改完的文本里是第几个元素：按拼页面的节点路径（[["子级", i], …]，根是 body）在改完的节点树里找到它 */
  function 路径取序号(文本, 路径) {
    const got = 建模(文本, {});
    let n = got.def && got.def.根 ? got.def.根 : null;
    (路径 || []).forEach((step) => { n = n && n.子级 ? (n.子级[step[1]] || null) : null; });
    return n && typeof n.源 === "number" ? n.源 : null;
  }
  /* 核对一条改动日志：这个元素的这个字段现在是不是还是用户新改的值。
     返回 { 状态: "生效" | "被覆盖" | "找不到", 现值, 说明 } */
  function 核对(源码, 条目) {
    const doc = 分词.解析(源码);
    const 要 = 条目.新值 === undefined || 条目.新值 === null ? null : String(条目.新值);
    const 字段 = String(条目.字段 || "");
    /* 用户删掉的块：按笔记标识 / id 记的能核对（这样的元素不该再出现，又出现了就是删除被撤销）；
       按位置记的没法核对（位置在增删元素后会变），只当记录 */
    if (字段 === "删除") {
      const s0 = String(条目.标识 || "");
      if (s0.indexOf("data-note:") === 0 || s0.indexOf("id:") === 0) {
        const 回来 = 找元素(doc, s0);
        return 回来 ? { 状态: "被覆盖", 现值: 回来.标签, 说明: "用户删掉的块又出现了" } : { 状态: "生效", 现值: "" };
      }
      return { 状态: "生效", 现值: "", 说明: "按位置记的删除只做记录，核对不了" };
    }
    if (条目.标识 === "页面") {
      const html = doc.元素.find((e) => e.标签 === "html");
      const 现 = html ? html.属性[字段 === "页面尺寸" ? "data-page-size" : 字段 === "页面状态表" ? "data-page-states" : "data-page-name"] : undefined;
      return 现 === 要 ? { 状态: "生效", 现值: 现 || "" } : { 状态: "被覆盖", 现值: 现 || "" };
    }
    if (String(条目.标识 || "").indexOf("数据块:") === 0) return 核对数据(doc, 条目);
    const el = 找元素(doc, 条目.标识);
    if (!el) return { 状态: "找不到", 现值: "", 说明: "页面上找不到这个元素" };
    /* 用户加进来的块：还在页面上就算生效（里面的内容另有各字段的记录） */
    if (字段 === "新增") return { 状态: "生效", 现值: el.标签 };
    let 现;
    if (字段 === "文本") {
      const run = el.文本段[条目.段 || 0];
      现 = run ? 分词.解码实体(核心区间(run.原文).核心) : null;
    } else if (字段 === "样式类") {
      /* 样式类只要求用户加的类还在（agent 另外加类不算覆盖） */
      const want = String(要 || "").split(/\s+/).filter(Boolean);
      const have = String(el.属性.class || "").split(/\s+/);
      return want.every((t) => have.indexOf(t) !== -1) ? { 状态: "生效", 现值: el.属性.class || "" } : { 状态: "被覆盖", 现值: el.属性.class || "" };
    } else if (字段 === "笔记标识") {
      现 = el.属性["data-note"] !== undefined ? el.属性["data-note"] : null;
    } else if (字段.indexOf("样式:") === 0) {
      const r = el.属性范围["style"];
      const d = r ? 样式声明区间(源码.slice(r.值起点, r.值终点)).find((x) => x.名 === 字段.slice(3)) : null;
      现 = d ? 分词.解码实体(d.值) : null;
    } else if (字段.indexOf("属性:") === 0) {
      const 名 = 字段.slice(3);
      现 = 名 in el.属性 ? (布尔属性.has(名) ? "true" : el.属性[名]) : null;
    } else return { 状态: "找不到", 现值: "", 说明: "不认识的字段：" + 字段 };
    const a = 现 === null || 现 === undefined ? "" : String(现).trim();
    const b = 要 === null ? "" : String(要).trim();
    return a === b ? { 状态: "生效", 现值: 现 } : { 状态: "被覆盖", 现值: 现 };
  }

  /* 数据块里的改动（2.4）：标识 "数据块:<id>"，字段 "数据:<路径>"（路径按 . 分段，数组那一段是下标）。
     现值 = 这一块 JSON 里这个路径上的值。对不上、或下标已经越界时，在同个数组的其它下标里再找一遍（最多试两万处）：
     找到一样值的算生效——用户自己在拼页面里挪了行，旧条目的下标由服务端按 对应 换算过，这里是兜底（别处重排了数组）。
     返回 { 状态, 现值, 说明 } */
  const 未找到 = Symbol("未找到");
  function 取路径值(值, 段) {
    let v = 值;
    for (const s of 段) {
      if (v === null || v === undefined) return 未找到;
      if (Array.isArray(v)) { const k = Number(s); if (!Number.isInteger(k) || k < 0 || k >= v.length) return 未找到; v = v[k]; }
      else if (typeof v === "object") { if (!(s in v)) return 未找到; v = v[s]; }
      else return 未找到;
    }
    return v;
  }
  function 值文本(v) { return v === null || v === undefined ? "" : (typeof v === "string" ? v.trim() : JSON.stringify(v)); }
  function 核对数据(doc, 条目) {
    const id = String(条目.标识).slice(4), rec = doc.数据块.get(id);
    /* 拼页面新建的数据块（字段「新增」，2.4 补）：块还在、还是合法 JSON 就算生效——和加进来的元素的口径一致 */
    if (String(条目.字段 || "") === "新增") {
      return rec && rec.ok ? { 状态: "生效", 现值: "数据块" } : { 状态: "找不到", 现值: "", 说明: rec ? "数据块 " + id + " 现在不是合法 JSON" : "页面里没有 id 为 " + id + " 的数据块" };
    }
    if (!rec || !rec.ok) return { 状态: "找不到", 现值: "", 说明: rec ? "数据块 " + id + " 现在不是合法 JSON" : "页面里没有 id 为 " + id + " 的数据块" };
    const 段 = String(条目.字段).slice(3).split(".");
    const 要 = 值文本(条目.新值);
    const 现 = 取路径值(rec.数据, 段);
    if (现 !== 未找到 && 值文本(现) === 要) return { 状态: "生效", 现值: 现 };
    if (要 === "") return 现 === 未找到 ? { 状态: "找不到", 现值: "", 说明: "数据里的这一项不在了" } : { 状态: "被覆盖", 现值: 现 };   /* 空值不去别处找：空格子到处都是 */
    let 挪到 = null, 试 = 0;
    (function 找(容器, i, 前) {
      if (挪到 || 试 > 20000) return;
      if (i === 段.length) { 试 += 1; if (值文本(容器) === 要) 挪到 = 前; return; }
      const s = 段[i];
      if (Array.isArray(容器)) {
        const k = Number(s);
        if (Number.isInteger(k) && k >= 0 && k < 容器.length) 找(容器[k], i + 1, 前.concat([k]));
        for (let j = 0; j < 容器.length && !挪到; j += 1) { if (j === k) continue; 找(容器[j], i + 1, 前.concat([j])); }
      } else if (容器 && typeof 容器 === "object" && s in 容器) 找(容器[s], i + 1, 前.concat([s]));
    })(rec.数据, 0, []);
    if (挪到) return { 状态: "生效", 现值: 条目.新值, 说明: "挪到了 " + 挪到.join(".") };
    return 现 === 未找到
      ? { 状态: "找不到", 现值: "", 说明: "数据里的这一项不在了" }
      : { 状态: "被覆盖", 现值: 现 };
  }

  /* ——————————————— 改动日志文件（项目根 页面改动.js） ——————————————— */
  function 日志头() {
    return "/* 页面改动：拼页面每次保存自动记下来的（文件、元素、字段、原值、新值），verify 会核对这些改动还在不在，被覆盖就报错。\n" +
      "   agent 改页面时要保留这里的改动；确认某条不要了，用 node scripts/prototype-cli.js changes <项目根> --drop <编号> 标成已放弃。 */\n";
  }
  function 日志文本(obj) {
    const 条 = (obj && obj.改动) || [];
    const 行 = 条.map((e) => "    " + JSON.stringify(e));
    return 日志头() + "window.页面改动 = {\n  \"改动\": [\n" + 行.join(",\n") + (行.length ? "\n  " : "") + "]\n};\n";
  }
  /* 只取 { … } 里的 JSON，不用执行脚本 */
  function 读日志(文本) {
    const s = String(文本 || "");
    const a = s.indexOf("{"), b = s.lastIndexOf("}");
    if (a === -1 || b <= a) return null;
    try {
      const o = JSON.parse(s.slice(a, b + 1));
      return o && Array.isArray(o.改动) ? o : null;
    } catch (err) { return null; }
  }

  return { 布尔属性, 建模, 索引节点, 路径表, 差异, 应用, 结构问题, 序列化, 生成, 预览, 路径, 标识, 找元素, 路径取序号, 核对, 核对数据, 取路径值, 日志文本, 读日志, 样式声明区间, 解析样式, 编码文本, 编码属性值, 核心区间, 解码实体: 分词.解码实体 };
});
