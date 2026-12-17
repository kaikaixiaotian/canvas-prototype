/* canvas-prototype 体检：旧版体检全部规则 + 2.3 的 HTML 体检一起执行。
   用法：node scripts/lint-2.js <项目根> [--json]
   在旧版体检（死链/路由/超卡/颜色/重复片段/组件布局与稳定标记/清单/笔记等）之上追加：
     - HTML 页（原型/*.html）：分词器读源码，查套件词汇（未知的参数、插槽、数据块字段）、
       内联样式里的色值和字号、图标名、类名、状态标记、标签结构（scripts/lib/html-rules.js）；
     - 同名 HTML 与 .page.js 双形态冲突；项目里还剩的 .page.js 提示去 upgrade；
     - 用户改动核对（2.3）：项目根 页面改动.js 里拼页面记下的每条改动还在不在——被覆盖是错误（user.edit-lost），
       元素 / 文件找不到是警告（user.edit-missing）。
   - 图文一致（2.4）：清单的连线和页面的跳转逐条核对（flow.arrow-without-jump / flow.jump-without-arrow 警告），
       data-go 的目标存不存在（page.data-go：不存在是错误、清单外是警告）、分支目标、跳转脚本（scripts/lib/flow-rules.js）。
   2.2 给 .page.js 做的 JSON 校验（未知字段、data-go、data-icon）是一次性的，随 .page.js 轨道在这里删除，
   由 HTML 体检接管（2.2补足清单 第 3 条）。
   错误非 0 时退出码 1；--json 输出合并后的机器可读报告。
   问题对象统一为 { 级别, 类别, 规则, 文件, 行, 列, 信息 }（个别类别带附加字段，如重复片段的 页面）：
   verify --json 和以后新增的体检都按这个结构产出；行 / 列定位不到就是 null，不编造。 */
"use strict";
const path = require("path");
const fs = require("fs");
const { spawnSync } = require("child_process");
const kitLib = require("./lib/kit.js");
const htmlRules = require("./lib/html-rules.js");
const 补丁 = require("../assets/template/资源/页面补丁.js");

const args = process.argv.slice(2);
const AS_JSON = args.includes("--json");
const root = path.resolve(args.find((a) => !a.startsWith("--")) || ".");
const OLD_LINT = path.join(require("./lib/legacy-root.js").LEGACY_ROOT, "lint-prototype.js");

function main() {
  const issues = [];
  /* 规则缺省等于类别；行 / 列定位不到就是 null（以前声明页的问题一律写 :1，是编的） */
  const push = (级别, 类别, 文件, 信息, 行, 规则) => issues.push({ 级别, 类别, 规则: 规则 || 类别, 文件, 行: 行 || null, 列: null, 信息 });

  if (!fs.existsSync(path.join(root, "index.html"))) {
    push("错误", "项目", "index.html", "项目根缺 index.html：" + root, null);
  }

  /* ① 旧版体检（作为 2.0 的子集规则） */
  if (!fs.existsSync(OLD_LINT)) {
    push("错误", "2.0体检", "scripts/legacy/lint-prototype.js", "找不到旧版体检脚本：" + OLD_LINT, null);
  } else {
    const r = spawnSync(process.execPath, [OLD_LINT, root, "--json"], { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
    let old = null;
    try { old = JSON.parse(r.stdout || ""); } catch (err) { old = null; }
    if (!old || !Array.isArray(old.问题)) {
      push("错误", "2.0体检", "scripts/legacy/lint-prototype.js",
        "旧版体检未返回可解析 JSON（exit " + r.status + "）：" + String((r.stderr || r.stdout || "").trim()).slice(0, 240), null);
    } else {
      /* 旧版体检把 .page.js 当 HTML 页扫描，会误报「没有 data-page-size」；.page.js 的尺寸写在页面定义里，这条误报过滤掉 */
      old.问题.forEach((v) => {
        if (/\.page\.js$/i.test(v.文件 || "") && v.类别 === "页面写法" && /没有声明尺寸/.test(v.信息 || "")) return;
        /* 旧体检的问题原样并入（个别类别带附加字段，如重复片段的 页面），补上 规则 / 列 两个字段 */
        const item = { 级别: v.级别, 类别: v.类别, 规则: v.规则 || v.类别, 文件: v.文件, 行: v.行 || null, 列: v.列 || null, 信息: v.信息 };
        Object.keys(v).forEach((k) => { if (!(k in item)) item[k] = v[k]; });
        issues.push(item);
      });
    }
  }

  /* ② HTML 体检（2.3）：原型/ 下每个 HTML 页过一遍分词器规则（套件词汇、令牌、数据块、状态标记、标签结构） */
  const protoDir = path.join(root, "原型");
  const 原型文件 = fs.existsSync(protoDir)
    ? fs.readdirSync(protoDir, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name).sort()
    : [];
  const htmlPages = 原型文件.filter((n) => /\.html$/i.test(n));
  const pageJs = 原型文件.filter((n) => /\.page\.js$/i.test(n));
  pageJs.forEach((name) => {
    const stem = name.replace(/\.page\.js$/i, "");
    if (htmlPages.some((h) => h.replace(/\.html$/i, "") === stem)) {
      push("错误", "页面写法", "原型/" + name, "同名的 .html 与 .page.js 不能共存：" + stem, null, "page.dual-form");
    }
  });
  if (pageJs.length) {
    push("提示", "页面写法", "原型/" + pageJs[0],
      "项目里还有 " + pageJs.length + " 个 .page.js 页面（2.3 起页面是 HTML）：运行 upgrade 转成 HTML", null, "page.pagejs");
    /* 转不成 HTML 的 .page.js（upgrade 会跳过它）要点出来，判断和迁移用的是同一份计划：
       组件没登记 / 缺根节点 / 读不出来是错误（2.2 的 schema 校验就报错，功能对等）；
       认不出页面文件是警告（对存量是新规则，先按警告上线一个版本）。同名 .html 已存在的那种上面已按 page.dual-form 报过 */
    let plan = null;
    let planError = "";
    try { plan = require("./lib/migrations.js").页面迁移计划(root); } catch (err) { planError = err && err.message ? err.message : String(err); }
    if (!plan) {
      push("警告", "页面写法", "原型/" + pageJs[0], "算 .page.js 的转换计划失败：" + planError, null, "page.pagejs-broken");
    } else {
      plan.跳过.forEach((s) => {
        if (/^同名的/.test(s.原因)) return;
        const 致命 = /^(组件没登记|页面定义缺|读不出来)/.test(s.原因);
        push(致命 ? "错误" : "警告", "页面写法", s.文件, "这份 .page.js 转不成 HTML，upgrade 会跳过它：" + s.原因, null, "page.pagejs-broken");
      });
    }
  }
  let kitCtx = null;
  try {
    kitCtx = htmlRules.上下文(root, kitLib.loadKit(root));
  } catch (err) {
    push("错误", "组件", "资源/套件/套件.json", "套件元数据读不了：" + (err && err.message ? err.message : err), null, "kit.load");
  }
  if (kitCtx) {
    htmlPages.forEach((name) => {
      const rel = "原型/" + name;
      let text = "";
      try { text = fs.readFileSync(path.join(protoDir, name), "utf8"); } catch (err) {
        push("错误", "页面写法", rel, "页面读不了：" + (err && err.message ? err.message : err), null, "page.read");
        return;
      }
      htmlRules.检查页面(text, kitCtx, rel).forEach((p) => issues.push(p));
    });
  }

  /* ③ 用户改动核对（2.3）：项目根 页面改动.js 是拼页面保存时记下来的（每条 = 某页某元素某字段的原值 → 新值），
     agent 改页面时要保留。逐条核对这些改动还在不在：被覆盖是错误（用户在拼页面里做的修改被别处的改动冲掉了），
     元素 / 文件找不到是警告。判断和拼页面、服务端是同一份（资源/页面补丁.js 的 核对） */
  const 日志文件 = path.join(root, "页面改动.js");
  if (fs.existsSync(日志文件)) {
    const 摘要 = (条) => String(条.字段 || "") + "：" + String(条.原值 === undefined ? "" : 条.原值).slice(0, 30) + " → " + String(条.新值 === undefined ? "" : 条.新值).slice(0, 30);
    const 放弃 = (条) => "；确认这条不要了，用 node scripts/prototype-cli.js changes <项目根> --drop " + 条.编号;
    let 日志 = null, 日志错误 = "";
    try { 日志 = require("./lib/js-object.js").读取(fs.readFileSync(日志文件, "utf8"), "页面改动"); } catch (err) { 日志错误 = (err && err.message) || String(err); }
    if (!日志错误 && !日志.ok) 日志错误 = 日志.错误;
    if (日志错误) push("警告", "用户改动", "页面改动.js", "改动日志读不出来，没法核对用户改动有没有被覆盖：" + 日志错误, null, "user.edit-log");
    else {
      const 页文本 = {};
      (日志.值.改动 || []).forEach((条) => {
        if (!条 || 条.状态 === "已放弃") return;
        const rel = String(条.文件 || "");
        if (!(rel in 页文本)) {
          const p = path.resolve(root, rel);
          if (p === root || !p.startsWith(root + path.sep)) { push("警告", "用户改动", "页面改动.js", "改动日志里的文件跑出了项目根：" + rel, null, "user.edit-missing"); 页文本[rel] = null; }
          else 页文本[rel] = fs.existsSync(p) ? fs.readFileSync(p, "utf8") : null;
        }
        const text = 页文本[rel];
        if (text === null) { push("警告", "用户改动", rel, "改动日志第 " + 条.编号 + " 条（" + 摘要(条) + "）指向的文件不存在" + 放弃(条), 条.行 || null, "user.edit-missing"); return; }
        const r = 补丁.核对(text, 条);
        if (r.状态 === "被覆盖") {
          push("错误", "用户改动", rel, "用户在拼页面里改的「" + 摘要(条) + "」被覆盖了：现在是「" + (r.现值 === null || r.现值 === undefined ? "（没有）" : String(r.现值).slice(0, 30)) + "」。要保留用户的修改就把它改回来" + 放弃(条), 条.行 || null, "user.edit-lost");
        } else if (r.状态 === "找不到") {
          push("警告", "用户改动", rel, "改动日志第 " + 条.编号 + " 条（" + 摘要(条) + "）的" + (String(条.标识 || "").indexOf("数据块:") === 0 ? "数据项找不到了" + (r.说明 ? "：" + r.说明 : "") : "元素找不到了") + 放弃(条), 条.行 || null, "user.edit-missing");
        }
      });
    }
  }

  /* ④ 图文一致（2.4，D3）：清单的连线和页面的跳转是同一份数据——每条线在页面上有出处、每个跳转都画在图上；
     外壳菜单、x-tabs 这类导航的目标、分支 / 锚 的目标解析得到吗、页面有没有引入跳转脚本也在这里查。
     还在用路由表的项目（没迁移）这里不查，旧体检按路由表查（scripts/lib/flow-rules.js） */
  let flowError = "";
  let flow = null;
  try { flow = require("./lib/flow-rules.js").检查(root); } catch (err) { flowError = (err && err.message) || String(err); }
  if (flowError) push("警告", "图文一致", "页面清单.js", "图文一致核对失败：" + flowError, null, "flow.error");
  else flow.问题.forEach((p) => issues.push(p));

  const counts = { 错误: 0, 警告: 0, 提示: 0 };
  issues.forEach((v) => { if (counts[v.级别] !== undefined) counts[v.级别] += 1; });
  const report = { 项目: root, 版本: 4, 汇总: counts, 问题: issues };
  if (AS_JSON) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log("体检：" + root);
    issues.forEach((v) => {
      const mark = v.级别 === "错误" ? "✘" : v.级别 === "警告" ? "⚠" : "·";
      console.log(mark + " [" + v.类别 + "] " + v.文件 + (v.行 ? ":" + v.行 : "") + "  " + v.信息);
    });
    console.log("\n体检汇总：错误 " + counts.错误 + "、警告 " + counts.警告 + "、提示 " + counts.提示 +
      "（错误非 0 时退出码为 1）");
  }
  return counts.错误 === 0 ? 0 : 1;
}
try { process.exitCode = main(); } catch (err) {
  console.error("2.0 体检失败：" + (err && err.stack ? err.stack : err));
  process.exitCode = 1;
}
