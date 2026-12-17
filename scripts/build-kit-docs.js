/* 套件目录生成（2.3）：从 资源/套件/套件.json 和每个组件的 <标签名>.json 生成 references/套件目录.md。
   文档由代码生成、过期了 CI 就红（预设 D8）：改组件参数只改元数据，再跑一次本脚本。
   用法：node scripts/build-kit-docs.js           生成（内容没变就不写）
        node scripts/build-kit-docs.js --check    只比对，仓库里那份和生成结果不一致时退出码 1 */
"use strict";
const fs = require("fs");
const path = require("path");
const kitLib = require("./lib/kit.js");

const REPO = path.resolve(__dirname, "..");
const TARGET = path.join(REPO, "references", "套件目录.md");

function cell(s) {
  return String(s === undefined || s === null ? "" : s).replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}
function 取值文字(r) {
  if (r.类型 === "enum") return (r.选项 || []).join(" / ") || "—";
  if (r.类型 === "number") {
    const lo = r.最小值 !== undefined ? String(r.最小值) : "…";
    const hi = r.最大值 !== undefined ? String(r.最大值) : "…";
    return (lo === "…" && hi === "…") ? "数字" : "数字（" + lo + "～" + hi + "）";
  }
  if (r.类型 === "boolean") return "true / false（只写属性名算 true）";
  if (r.类型 === "json") return "JSON 文本";
  return "文字";
}
/* 数据块的字段清单（数组、对象字段递归一层缩进） */
function 数据文字(规格, 级) {
  const pad = "  ".repeat(级);
  const 字段 = 规格 && 规格.字段;
  if (!字段) return "";
  return Object.keys(字段).map((k) => {
    const f = 字段[k];
    let line = pad + "- `" + k + "`：" + (f.说明 || "") + (f.必填 ? "（必填）" : "") + (f.类型 === "enum" ? "；可选：" + (f.选项 || []).join(" / ") : "");
    if (f.字段) line += "\n" + 数据文字({ 字段: f.字段 }, 级 + 1);
    return line;
  }).join("\n");
}

function 组件段(tag, m) {
  const out = [];
  out.push("### " + tag);
  out.push("");
  out.push(m.描述 || "");
  out.push("");
  const 规则 = m.属性规则 || {};
  const names = Object.keys(规则);
  if (names.length) {
    out.push("| 参数 | 取值 | 说明 | 默认 |");
    out.push("| --- | --- | --- | --- |");
    names.forEach((k) => {
      const dft = 规则[k].默认;
      out.push("| " + [cell(k) + (规则[k].必填 ? "（必填）" : ""), cell(取值文字(规则[k])), cell(规则[k].说明), cell(dft === "" ? "—" : dft)].join(" | ") + " |");
    });
    out.push("");
  } else {
    out.push("没有参数。");
    out.push("");
  }
  if (m.插槽 && m.插槽.length) {
    out.push("插槽：" + m.插槽.map((s) => (s.名称 ? "`" + s.名称 + "`" : "`（默认）`") + " " + s.说明).join("；"));
  } else {
    out.push("不放内容（没有插槽）。");
  }
  out.push("");
  if (m.数据) {
    out.push("数据块（`src=\"#数据块的 id\"`）的内容：" + (m.数据.类型 === "数组" ? "一个数组，每一项：" : "一个对象："));
    out.push("");
    const d = 数据文字({ 字段: m.数据.字段 }, 0);
    if (d) { out.push(d); out.push(""); }
  }
  if (m.用法) {
    out.push("```html");
    out.push(m.用法);
    out.push("```");
    out.push("");
  }
  return out.join("\n");
}

function 生成(kit) {
  const L = [];
  L.push("<!-- 由 scripts/build-kit-docs.js 从 资源/套件/*.json 生成，请勿手改；改了元数据重新生成（node scripts/build-kit-docs.js）。 -->");
  L.push("");
  L.push("# 套件目录");
  L.push("");
  L.push("页面是普通 HTML，结构用套件组件搭，基本不写内联样式。套件是引擎的一部分（项目里的 `资源/套件/`，随 `upgrade` 更新），不要在项目里改它；套件里没有的东西才做成项目组件（`原型/组件/<分类>/<标签名>/`）。");
  L.push("");
  L.push("## 怎么用");
  L.push("");
  L.push("- 引入：`<link rel=\"stylesheet\" href=\"../资源/套件/套件.css\">` 放在 `基础.css` 之后；`<script src=\"../资源/套件/套件.js\"></script>` 放在 `基础.js` 之后、页面脚本之前。");
  L.push("- 内容走插槽，参数走属性；重复的数据（表格的行、步骤、选项卡）放数据块 `<script type=\"application/json\" id=\"…\">`，组件写 `src=\"#…\"` 引用。");
  L.push("- 间距只用档位（4px 一档）：" + (kit.索引.间距档位 || []).join("、") + "。颜色、字号用 `令牌.css` 的变量。");
  L.push("- 笔记标识写在组件标签上（`data-note=\"名字\"`，页面内唯一）；布局组件和小部件（" + kit.索引.组件.filter((t) => kit.组件[t].免标识).join("、") + "）不用写。");
  L.push("- 状态浮层：给浮层元素写 `data-state=\"名称\"`，地址带 `?scene=名称` 时显示；清单里登记 `文件: '原型/xx.html?scene=名称'`。");
  L.push("- 弹窗、抽屉这类浮层写在外壳标签的外面。数据块里写 HTML 的地方，引号要转义（`\\\"`）。");
  L.push("- 数据块里的内容在拼页面里能直接改：点画面里的哪一格，右侧就对到哪一格（表格、步骤条、选项卡、描述列表）。项目自己的组件如果内容也来自参数或数据块，给生成的那段文字的元素标上 `data-x-路径`（显示的是哪个参数写 `@参数名`，是数据块里的哪一项写 `rows.2.name` 这样的路径），拼页面就一样能点进去改；不标也能用，只是只能选到组件本身。");
  L.push("");
  L.push("所有套件标签都能写的属性：");
  L.push("");
  L.push("| 属性 | 说明 |");
  L.push("| --- | --- |");
  Object.keys(kit.索引.通用属性 || {}).forEach((k) => L.push("| `" + k + "` | " + cell(kit.索引.通用属性[k]) + " |"));
  (kit.无障碍 || []).forEach((k) => L.push("| `" + k + "` | 无障碍属性，原样写 |"));
  L.push("");
  const 分类顺序 = ["布局", "模式", "外壳"];
  const byCat = {};
  kit.索引.组件.forEach((tag) => { const c = kit.组件[tag].分类 || "其他"; (byCat[c] = byCat[c] || []).push(tag); });
  分类顺序.concat(Object.keys(byCat).filter((c) => 分类顺序.indexOf(c) === -1)).forEach((cat) => {
    if (!byCat[cat]) return;
    L.push("## " + cat);
    L.push("");
    byCat[cat].forEach((tag) => { L.push(组件段(tag, kit.组件[tag])); });
  });
  return L.join("\n").replace(/\n{3,}/g, "\n\n");
}

function main() {
  const kit = kitLib.loadKit(null);
  const text = 生成(kit);
  const cur = fs.existsSync(TARGET) ? fs.readFileSync(TARGET, "utf8") : "";
  if (process.argv.includes("--check")) {
    if (cur !== text) { console.log("references/套件目录.md 过期：运行 node scripts/build-kit-docs.js 重新生成"); return 1; }
    console.log("references/套件目录.md 是新的（组件 " + kit.索引.组件.length + " 个）");
    return 0;
  }
  if (cur === text) { console.log("references/套件目录.md 内容没变（组件 " + kit.索引.组件.length + " 个）"); return 0; }
  fs.writeFileSync(TARGET, text);
  console.log("已生成 references/套件目录.md（组件 " + kit.索引.组件.length + " 个）");
  return 0;
}
process.exitCode = main();
