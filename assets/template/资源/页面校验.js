/* 声明式页面 schema 校验器（2.0 P2/P3，浏览器与 Node 共用；规则见 docs/页面schema.md）。
   导出：校验页面(def, 选项) → { 错误: [], 警告: [] }；解析尺寸(def) → { w, h }。
   选项.组件登记：{ 标签名: true }（缺省时组件节点只警告不报错）。 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.页面校验 = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const SIZE_RE = /^(\d{2,5})x(\d{2,5})$/i;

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
    const 错误 = [], 警告 = [];
    const 备注集 = new Set();
    if (!def || typeof def !== "object") return { 错误: ["页面定义不是对象"], 警告 };
    if (!def.名称 || typeof def.名称 !== "string") 错误.push("缺 名称（字符串）");
    if (def.尺寸 === undefined) 警告.push("没写 尺寸，按默认 1440x900");
    else if (!SIZE_RE.test(String(def.尺寸).trim())) 错误.push("尺寸 格式应为 '1440x900'：" + def.尺寸);
    if (!def.根 || typeof def.根 !== "object") 错误.push("缺 根节点");

    function 节点(node, path) {
      if (!node || typeof node !== "object") { 错误.push(path + " 不是节点对象"); return; }
      if (node.组件 && node.标签) 错误.push(path + " 组件 与 标签 只能写一个");
      if (!node.组件 && !node.标签 && node.文本 === undefined) 错误.push(path + " 缺 组件 / 标签 / 文本");
      if (node.组件 && opts.组件登记 && !opts.组件登记[node.组件]) 错误.push(path + " 未注册的组件：" + node.组件);
      if (node.属性 !== undefined && (!node.属性 || typeof node.属性 !== "object" || Array.isArray(node.属性))) 错误.push(path + " 属性 应为对象");
      /* 组件元数据中的 属性规则 提供 props 级校验。DOM attribute 统一以字符串传输，
         number / boolean / json 在这里检查其字符串表达，enum 同时限制可选值。 */
      if (node.组件 && opts.组件登记 && opts.组件登记[node.组件] && typeof opts.组件登记[node.组件] === "object") {
        const rules = opts.组件登记[node.组件].属性规则 || {};
        const attrs = node.属性 && typeof node.属性 === "object" && !Array.isArray(node.属性) ? node.属性 : {};
        Object.entries(rules).forEach(([key, rule]) => {
          rule = rule && typeof rule === "object" ? rule : {};
          const type = 规则类型(rule);
          const required = rule.必填 !== undefined ? rule.必填 : rule.required;
          const present = Object.prototype.hasOwnProperty.call(attrs, key) && attrs[key] !== "";
          if (required && !present) 错误.push(path + " 缺少必填参数 " + key);
          if (!present) return;
          const value = String(attrs[key]);
          if (type === "enum") {
            const vals = 规则选项(rule);
            if (!vals.includes(value)) 错误.push(path + " 参数 " + key + " 只能是：" + vals.join(" / "));
          } else if (type === "number" && !Number.isFinite(Number(value))) 错误.push(path + " 参数 " + key + " 应为数字");
          else if (type === "boolean" && value !== "true" && value !== "false") 错误.push(path + " 参数 " + key + " 应为 true 或 false");
          else if (type === "json") { try { JSON.parse(value); } catch (e) { 错误.push(path + " 参数 " + key + " 应为合法 JSON"); } }
        });
      }
      if (node.文本 !== undefined && node.子级 !== undefined) 错误.push(path + " 文本 与 子级 互斥");
      if (node.文本 !== undefined && typeof node.文本 !== "string") 错误.push(path + " 文本 应为字符串");
      if (node.备注 !== undefined) {
        if (typeof node.备注 !== "string" || !node.备注) 错误.push(path + " 备注 应为非空字符串");
        else if (备注集.has(node.备注)) 错误.push(path + " 备注 全页唯一，重复：" + node.备注);
        else 备注集.add(node.备注);
      }
      if (node.子级 !== undefined) {
        if (!Array.isArray(node.子级)) 错误.push(path + " 子级 应为数组");
        else node.子级.forEach((子, i) => 节点(子, path + ".子级[" + i + "]"));
      }
      if (node.插槽 !== undefined) {
        if (!node.插槽 || typeof node.插槽 !== "object") 错误.push(path + " 插槽 应为对象");
        else Object.entries(node.插槽).forEach(([名, 列表]) => {
          if (!Array.isArray(列表)) 错误.push(path + ".插槽." + 名 + " 应为节点数组");
          else 列表.forEach((子, i) => 节点(子, path + ".插槽." + 名 + "[" + i + "]"));
        });
      }
    }
    if (def.根) 节点(def.根, "根");
    if (def.状态 !== undefined) {
      if (!def.状态 || typeof def.状态 !== "object") 错误.push("状态 应为对象");
      else Object.entries(def.状态).forEach(([scene, st]) => {
        if (!st || typeof st !== "object" || !st.浮层) 错误.push("状态." + scene + " 缺 浮层节点");
        else 节点(st.浮层, "状态." + scene + ".浮层");
      });
    }
    return { 错误, 警告 };
  }

  return { 校验页面, 解析尺寸 };
});
