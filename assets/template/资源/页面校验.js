/* 页面模型校验器（2.0 P2/P3 起给声明式页面用；2.3 起拼页面、存量声明页共用），浏览器与 Node 共用。
   导出：校验页面(def, 选项) → { 错误: [], 警告: [], 问题: [] }；解析尺寸(def) → { w, h }。
   错误 / 警告 是给人和拼页面界面看的文字；问题 是给体检用的机器可读结构
   （{ 级别, 规则, 路径, 信息 }），verify --json 里的问题对象和它同一套字段含义。
   选项.组件登记：{ 标签名: true }（不传就不查组件登记）。
   选项.页面名 / 选项.图标名：两个 Set，传了才查 data-go 的目标（页名 = 页面文件名去扩展名，或清单里卡片的名称）和 data-icon 的名字。
   查的是：节点结构、未知字段、组件登记与参数、备注唯一、跳转目标、图标名。
   2.3：拼页面打开 HTML 页时用 资源/页面补丁.js 的 建模 得到同一形状的 def（节点多一个 源），保存前用它查一遍。
   2.4（图即事实）：跳转写目标页名，由 页面清单.js 解析，路由表取消——data-go 的目标按清单查，不再按路由表。 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.页面校验 = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const SIZE_RE = /^(\d{2,5})x(\d{2,5})$/i;
  /* 节点的合法键。不在里面的键渲染器不认、会静默忽略（风格、class 这类笔误），所以报错。
     源 是 2.3 拼页面给节点记的源码位置（元素序号 / "元素序号.段序号"），补丁写回按它定位，不参与渲染 */
  const 节点键 = ["组件", "标签", "文本", "类", "样式", "属性", "备注", "插槽", "子级", "源"];

  function 解析尺寸(def) {
    const m = SIZE_RE.exec(String((def && def.尺寸) || "").trim());
    return m ? { w: Number(m[1]), h: Number(m[2]) } : { w: 1440, h: 900 };
  }
  /* 属性规则：兼容中文键（模板默认）和英文键；枚举选项支持字符串或 { 值, 中文 } 对象 */
  function 规则类型(rule) {
    const raw = rule && (rule.类型 !== undefined ? rule.类型 : rule.type);
    const t = String(raw === undefined || raw === null ? "" : raw).trim();
    const tl = t.toLowerCase();
    const map = { string: "string", text: "string", "文本": "string", "文字": "string", enum: "enum", select: "enum", "单选": "enum", "枚举": "enum", boolean: "boolean", bool: "boolean", switch: "boolean", "开关": "boolean", "布尔": "boolean", number: "number", int: "number", float: "number", "数字": "number", "数值": "number", color: "color", "颜色": "color", json: "json", object: "json", array: "json", "对象": "json" };
    if (map[tl] || map[t]) return map[tl] || map[t];
    const opts = rule && (rule.选项 !== undefined ? rule.选项 : rule.options);
    const def = rule && (rule.默认 !== undefined ? rule.默认 : rule.default);
    if (Array.isArray(opts)) return "enum";
    if (typeof def === "boolean") return "boolean";
    if (typeof def === "number") return "number";
    return "string";
  }
  function 规则选项(rule) {
    const raw = rule && (rule.选项 !== undefined ? rule.选项 : rule.options);
    if (!Array.isArray(raw)) return [];
    return raw.map((o) => {
      if (o && typeof o === "object") {
        const v = o.值 !== undefined ? o.值 : (o.value !== undefined ? o.value : (o.代码 !== undefined ? o.代码 : o.code));
        return String(v === undefined || v === null ? "" : v);
      }
      return String(o);
    });
  }

  function 校验页面(def, 选项) {
    const opts = 选项 || {};
    const 错误 = [], 警告 = [], 问题 = [];
    const 备注集 = new Set();
    /* 可选的查表：页面名 = 页面清单.js 里每一页的页名和卡片名称；图标名 = 原型/图标/ 下有的 svg 名 */
    const 页面名 = opts.页面名 instanceof Set ? opts.页面名 : null;
    const 图标名 = opts.图标名 instanceof Set ? opts.图标名 : null;
    /* 文字列表和机器可读列表一起记：路径只在有的时候拼在前面（页面级的错误没有路径） */
    const 报 = (级别, 规则, 路径, 信息) => {
      const msg = (路径 ? 路径 + " " : "") + 信息;
      (级别 === "错误" ? 错误 : 警告).push(msg);
      问题.push({ 级别, 规则, 路径: 路径 || "", 信息: msg });
    };
    const 错 = (规则, 路径, 信息) => 报("错误", 规则, 路径, 信息);
    const 警 = (规则, 路径, 信息) => 报("警告", 规则, 路径, 信息);

    if (!def || typeof def !== "object") { 错("page.def", "", "页面定义不是对象"); return { 错误, 警告, 问题 }; }
    if (!def.名称 || typeof def.名称 !== "string") 错("page.name", "", "缺 名称（字符串）");
    if (def.尺寸 === undefined) 警("page.size", "", "没写 尺寸，按默认 1440x900");
    else if (!SIZE_RE.test(String(def.尺寸).trim())) 错("page.size", "", "尺寸 格式应为 '1440x900'：" + def.尺寸);
    if (!def.根 || typeof def.根 !== "object") 错("page.root", "", "缺 根节点");

    function 节点(node, path) {
      if (!node || typeof node !== "object") { 错("page.node", path, "不是节点对象"); return; }
      Object.keys(node).forEach((k) => {
        if (!节点键.includes(k)) 错("page.unknown-field", path, "未知字段「" + k + "」（节点只能写 " + 节点键.join(" / ") + "）");
      });
      if (node.组件 && node.标签) 错("page.node", path, "组件 与 标签 只能写一个");
      if (!node.组件 && !node.标签 && node.文本 === undefined) 错("page.node", path, "缺 组件 / 标签 / 文本");
      if (node.组件 && opts.组件登记 && !opts.组件登记[node.组件]) 错("page.component", path, "未注册的组件：" + node.组件);
      const 有属性 = node.属性 !== undefined && node.属性 && typeof node.属性 === "object" && !Array.isArray(node.属性);
      if (node.属性 !== undefined && !有属性) 错("page.attrs", path, "属性 应为对象");
      /* 组件元数据中的 属性规则 提供 props 级校验。DOM attribute 统一以字符串传输，
         number / boolean / json 在这里检查其字符串表达，enum 同时限制可选值。 */
      if (node.组件 && opts.组件登记 && opts.组件登记[node.组件] && typeof opts.组件登记[node.组件] === "object") {
        const rules = opts.组件登记[node.组件].属性规则 || {};
        const attrs = 有属性 ? node.属性 : {};
        Object.entries(rules).forEach(([key, rule]) => {
          rule = rule && typeof rule === "object" ? rule : {};
          const type = 规则类型(rule);
          const required = rule.必填 !== undefined ? rule.必填 : rule.required;
          const present = Object.prototype.hasOwnProperty.call(attrs, key) && attrs[key] !== "";
          if (required && !present) { 错("page.prop", path, "缺少必填参数 " + key); return; }
          if (!present) return;
          const value = String(attrs[key]);
          if (type === "enum") {
            const vals = 规则选项(rule);
            if (!vals.includes(value)) 错("page.prop", path, "参数 " + key + " 只能是：" + vals.join(" / "));
          } else if (type === "number" && !Number.isFinite(Number(value))) 错("page.prop", path, "参数 " + key + " 应为数字");
          else if (type === "boolean" && value !== "true" && value !== "false") 错("page.prop", path, "参数 " + key + " 应为 true 或 false");
          else if (type === "json") { try { JSON.parse(value); } catch (e) { 错("page.prop", path, "参数 " + key + " 应为合法 JSON"); } }
        });
      }
      if (有属性) {
        /* data-go 的目标必须是 页面清单.js 里的页面，否则点了没反应；
           data-icon 写了原型/图标/ 下没有的名字，页面上这个图标不显示 */
        const go = node.属性["data-go"];
        if (页面名 && typeof go === "string" && go.trim() && !页面名.has(go.trim())) {
          错("page.data-go", path, "data-go「" + go + "」不是 页面清单.js 里的页面（点击后跳转没反应）");
        }
        const icon = node.属性["data-icon"];
        if (图标名 && typeof icon === "string" && icon.trim() && !图标名.has(icon.trim())) {
          警("page.data-icon", path, "data-icon「" + icon + "」在 原型/图标/ 下没有对应的 svg（图标不显示）");
        }
      }
      if (node.文本 !== undefined && node.子级 !== undefined) 错("page.node", path, "文本 与 子级 互斥");
      if (node.文本 !== undefined && typeof node.文本 !== "string") 错("page.node", path, "文本 应为字符串");
      if (node.备注 !== undefined) {
        if (typeof node.备注 !== "string" || !node.备注) 错("page.note", path, "备注 应为非空字符串");
        else if (备注集.has(node.备注)) 错("page.note-dup", path, "备注 全页唯一，重复：" + node.备注);
        else 备注集.add(node.备注);
      }
      if (node.子级 !== undefined) {
        if (!Array.isArray(node.子级)) 错("page.node", path, "子级 应为数组");
        else node.子级.forEach((子, i) => 节点(子, path + ".子级[" + i + "]"));
      }
      if (node.插槽 !== undefined) {
        if (!node.插槽 || typeof node.插槽 !== "object") 错("page.node", path, "插槽 应为对象");
        else Object.entries(node.插槽).forEach(([名, 列表]) => {
          if (!Array.isArray(列表)) 错("page.node", path, ".插槽." + 名 + " 应为节点数组");
          else 列表.forEach((子, i) => 节点(子, path + ".插槽." + 名 + "[" + i + "]"));
        });
      }
    }
    if (def.根) 节点(def.根, "根");
    if (def.状态 !== undefined) {
      if (!def.状态 || typeof def.状态 !== "object") 错("page.state", "", "状态 应为对象");
      else Object.entries(def.状态).forEach(([scene, st]) => {
        if (!st || typeof st !== "object" || !st.浮层) 错("page.state", "", "状态." + scene + " 缺 浮层节点");
        else 节点(st.浮层, "状态." + scene + ".浮层");
      });
    }
    return { 错误, 警告, 问题 };
  }

  return { 校验页面, 解析尺寸 };
});
