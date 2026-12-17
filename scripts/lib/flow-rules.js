/* 图文一致（2.4，D3 图即事实）：清单的连线和页面的跳转是同一份数据的两面，这里逐条核对。
   连线（页面清单.js）：箭头 = 这一页到同框下一页；分支 = 到（序数 / 画布编号 / 卡片名称 / 页名）。
   跳转（页面源码）：data-go="页名"，可带 data-params="scene=…"；页名 = 页面文件名去扩展名，也认卡片名称。
   外壳菜单、x-tabs 这类导航（菜单.js、数据块里的 go）只查目标存不存在，不要求画成线。
   规则（问题对象和别的体检同一种 { 级别, 类别, 规则, 文件, 行, 列, 信息 }）：
     flow.arrow-without-jump  警告  这条线在出发页的文件里没有对应的跳转（自动: true 的线不查）
     flow.jump-without-arrow  警告  页面上这个跳转图上没有线
     flow.state-mismatch      提示  跳转指到状态、线只指到底页（或反过来）
     flow.branch-target       警告  分支 / 锚 的目标解析不到，这条线画不出来
     page.data-go             错误  目标页面不存在（清单里没有、原型/ 下也没有）——接替旧体检的死路由
                             警告  目标页面在清单之外（文件在，画布上看不到）
     page.go-script           错误  页面用了 data-go 却没有引入 组件/公共/跳转.js
   级别：两条图文一致对存量是新规则，先按警告上线一个版本（预设 1.2）；目标不存在原本就是错误（旧体检的死路由），口径不变。
   项目还在用路由表（有 路由.js、没有 跳转.js，也就是没迁移）时这里不查，由旧体检按路由表查——两边不重复报。
   用法：const r = flowRules.检查(项目根) → { 问题: […], 按页名: true|false } */
"use strict";
const fs = require("fs");
const path = require("path");
const tokens = require("./html-tokens.js");
const jsObject = require("./js-object.js");
const 目标 = require("../../assets/template/资源/目标解析.js");

function 读(root, rel) {
  try { return fs.readFileSync(path.join(root, rel), "utf8"); } catch (err) { return null; }
}

/* 清单里的连线：每条 { from: 卡, to: 卡, 文字, 自动, 类型 }；解析不到的分支 / 锚 单独列出。
   卡 = 目标解析.页面表 的一项（框序、页序、文件名 = 页名、状态、名称、条目） */
function 连线表(清单) {
  const 页 = 目标.页面表(清单);
  const 线 = [], 坏目标 = [];
  const 找 = (框序, 页序) => 页.find((x) => x.框序 === 框序 && x.页序 === 页序);
  页.forEach((c) => {
    const p = c.条目 || {};
    if (p.箭头) {
      const next = 找(c.框序, c.页序 + 1);
      if (next) 线.push({ from: c, to: next, 文字: String(p.箭头), 自动: !!p.自动, 类型: "箭头" });
    }
    (p.分支 === undefined ? [] : [].concat(p.分支)).forEach((b) => {
      if (!b || typeof b !== "object") return;
      const hit = 目标.解析目标(清单, b.到, c.框序);
      if (!hit) { 坏目标.push({ 卡: c, 字段: "分支", 目标: b.到 }); return; }
      线.push({ from: c, to: 找(hit.框序, hit.页序), 文字: String(b.文字 || ""), 自动: !!b.自动, 类型: "分支" });
    });
    if (p.锚 !== undefined && String(p.锚) !== "" && !目标.解析目标(清单, p.锚, c.框序)) 坏目标.push({ 卡: c, 字段: "锚", 目标: p.锚 });
  });
  return { 线, 坏目标 };
}

/* 一页源码里的跳转。跳转：元素上的 data-go（带行号、data-params 里的 scene、所在的状态浮层）和数据块 JSON 字符串里
   转义写法的 data-go=\"页名\"（表格行这类由组件渲染的按钮）；导航：x-tabs 数据里的 go、x-shell menu 参数里的 go */
function 页面跳转(text) {
  const doc = tokens.解析(text);
  const 跳转 = [], 导航 = [];
  const 状态of = (el) => {
    for (let e = el; e; e = e.父) {
      if (e.属性 && "data-state" in e.属性) return String(e.属性["data-state"]).trim();
    }
    return "";
  };
  const scene = (params) => {
    const m = String(params || "").match(/(?:^|&)scene=([^&]*)/);
    return m ? m[1] : "";
  };
  doc.元素.forEach((el) => {
    const A = el.属性 || {};
    if (el.标签 === "x-shell" && A.menu) {
      try { (JSON.parse(A.menu) || []).forEach((m) => { if (m && typeof m.go === "string" && m.go.trim()) 导航.push({ 目标: m.go.trim() }); }); } catch (err) { /* menu 不是合法 JSON：HTML 体检已报 */ }
    }
    if (!("data-go" in A)) return;
    const t = String(A["data-go"]).trim();
    if (!t) return;
    const pos = el.属性位置["data-go"] || { 行: el.行, 列: el.列 };
    跳转.push({ 目标: t, 状态: scene(A["data-params"]), 行: pos.行, 在状态: 状态of(el) });
  });
  const 块行 = (block, s) => {
    const 起点 = block.内容位置 ? block.内容位置.行 : block.行;
    const i = block.内容.indexOf(s);
    return (起点 || block.行 || 1) + (i >= 0 ? block.内容.slice(0, i).split("\n").length - 1 : 0);
  };
  for (const [, block] of doc.数据块) {
    if (!block.ok) continue;
    const 走 = (v) => {
      if (typeof v === "string") {
        /* 数据块里的字符串是解析后的 JSON 值：转义已经解开，所以这里是 data-go="页名" */
        for (const m of v.matchAll(/data-go\s*=\s*(["'])([^"'<>]*?)\1/g)) {
          const 标签 = v.slice(m.index, v.indexOf(">", m.index) + 1);
          const pm = 标签.match(/\bdata-params\s*=\s*(["'])([^"'<>]*)\1/);
          跳转.push({ 目标: m[2].trim(), 状态: scene(pm ? pm[2] : ""), 行: 块行(block, v), 在状态: "" });
        }
        return;
      }
      if (Array.isArray(v)) { v.forEach(走); return; }
      if (v && typeof v === "object") {
        if (typeof v.go === "string" && v.go.trim()) 导航.push({ 目标: v.go.trim() });
        Object.keys(v).forEach((k) => 走(v[k]));
      }
    };
    走(block.数据);
  }
  /* 页面脚本里的直接调用：跳转("页名"（注释里的不算：注释内容抹成空格、行数不变，行号才对得上） */
  const 源 = text.replace(/<!--[\s\S]*?-->|\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
  for (const m of 源.matchAll(/跳转\(\s*(["'])([^"'\\\n]+)\1/g)) {
    跳转.push({ 目标: m[2].trim(), 状态: scene(""), 行: 源.slice(0, m.index).split("\n").length, 在状态: "" });
  }
  const 引入跳转脚本 = doc.元素.some((el) => el.标签 === "script" && /组件\/公共\/跳转\.js/.test(String(el.属性.src || "")));
  return { 跳转, 导航, 引入跳转脚本 };
}

function 检查(root) {
  const 问题 = [];
  const 报 = (级别, 类别, 规则, 文件, 行, 信息) => { 问题.push({ 级别, 类别, 规则, 文件, 行: 行 || null, 列: null, 信息 }); };
  const 按页名 = fs.existsSync(path.join(root, "原型/组件/公共/跳转.js")) || !fs.existsSync(path.join(root, "原型/组件/公共/路由.js"));
  if (!按页名) return { 问题, 按页名: false };

  const got = jsObject.读取(读(root, "页面清单.js") || "", "画布清单");
  if (!got.ok || !got.值 || !Array.isArray(got.值.流程框)) {
    报("警告", "清单", "flow.manifest", "页面清单.js", null, "页面清单.js 读不出来，图文一致没法核对：" + (got.错误 || "缺 流程框"));
    return { 问题, 按页名: true };
  }
  const 清单 = got.值;
  const 页 = 目标.页面表(清单);
  const { 线, 坏目标 } = 连线表(清单);
  const 卡名 = (c) => c.名称 + "（" + c.文件名 + (c.状态 ? "?scene=" + c.状态 : "") + "）";
  坏目标.forEach((b) => 报("警告", "图文一致", "flow.branch-target", "页面清单.js", null,
    "「" + 卡名(b.卡) + "」的" + b.字段 + "目标「" + b.目标 + "」解析不到，这条线画不出来（到 可以写页名、卡片名称或画布编号）"));

  let htmls = [];
  try { htmls = fs.readdirSync(path.join(root, "原型")).filter((n) => /\.html$/i.test(n)).sort(); } catch (err) { htmls = []; }
  const 页面 = htmls.map((n) => {
    const rel = "原型/" + n;
    const text = 读(root, rel);
    return Object.assign({ rel, 页名: n.replace(/\.html$/i, "") }, text === null ? { 跳转: [], 导航: [], 引入跳转脚本: false } : 页面跳转(text));
  });
  const 文件在 = (页名) => 页面.some((x) => x.页名 === 页名);
  const 清单里有 = (键) => 页.filter((c) => c.文件名 === 键 || c.名称 === 键);

  /* 目标存不存在：不在清单里但文件在 → 警告（画布上看不到）；都没有 → 错误（点了没反应） */
  const 查目标 = (目标, rel, 行, 什么) => {
    if (清单里有(目标).length) return;
    if (文件在(目标)) 报("警告", "死链与死路由", "page.data-go", rel, 行, 什么 + "「" + 目标 + "」指向的页面在 页面清单.js 之外：文件在，但画布上看不到这一页。把它登记进清单，或改跳转目标");
    else 报("错误", "死链与死路由", "page.data-go", rel, 行, 什么 + "「" + 目标 + "」指向的页面不存在：清单里没有，原型/" + 目标 + ".html 也没有（点击后跳转没反应）");
  };
  页面.forEach((pg) => {
    pg.跳转.forEach((j) => 查目标(j.目标, pg.rel, j.行, "data-go"));
    pg.导航.forEach((j) => 查目标(j.目标, pg.rel, null, "导航的 go"));
    if (pg.跳转.length && !pg.引入跳转脚本) {
      报("错误", "死链与死路由", "page.go-script", pg.rel, pg.跳转[0].行, "页面用了 data-go，但没有引入 组件/公共/跳转.js（放在 基础.js 之前）：点击后跳转没反应");
    }
  });
  /* 外壳菜单（原型/组件/公共/菜单.js）里的 go：只查目标存不存在——菜单是全局导航，不要求画成连线。
     注释里也有 go: "…" 的写法示例（模板菜单的文件头就写着）：把注释换成等量的空白再扫，行号不变 */
  const 菜单源 = 读(root, "原型/组件/公共/菜单.js");
  if (菜单源 !== null) {
    const 菜单 = 菜单源
      .replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "))
      .replace(/(^|[^:\\])\/\/[^\n]*/gm, (m, 前) => 前 + " ".repeat(m.length - 前.length));
    for (const m of 菜单.matchAll(/\bgo["']?\s*:\s*["']([^"']*)["']/g)) {
      查目标(m[1], "原型/组件/公共/菜单.js", 菜单.slice(0, m.index).split("\n").length, "外壳菜单的 go");
    }
  }

  /* ② 页面上每个跳转都画在图上 */
  页面.forEach((pg) => {
    if (!页.some((c) => c.文件名 === pg.页名)) return;      /* 清单外的页面：本身就不在图上，不逐个跳转报 */
    pg.跳转.forEach((j) => {
      const 目标卡们 = 清单里有(j.目标);
      if (!目标卡们.length) return;
      const 目标页名 = 目标卡们[0].文件名;
      const 候选 = 线.filter((e) => e.from.文件名 === pg.页名 && e.to.文件名 === 目标页名);
      if (!候选.length) {
        报("警告", "图文一致", "flow.jump-without-arrow", pg.rel, j.行, "data-go=\"" + j.目标 + "\"：图上没有从「" + pg.页名 + "」到「" + 目标页名 + "」的连线（页面上点得到、图上看不到）。" +
          "在清单里给「" + pg.页名 + "」加 箭头 或 分支: { 到: \"" + 目标页名 + "\", 文字: \"…\" }，或删掉这个跳转");
        return;
      }
      const 到得准 = 候选.some((e) => (j.状态 ? e.to.状态 === j.状态 : !e.to.状态));
      if (!到得准) {
        报("提示", "图文一致", "flow.state-mismatch", pg.rel, j.行, "data-go=\"" + j.目标 + "\"" + (j.状态 ? " 指到状态 " + j.状态 : " 不指定状态") + "，图上的连线指到的是" +
          (候选[0].to.状态 ? "状态 " + 候选[0].to.状态 : "底页") + "：把连线的目标改成对应的那张卡，或改 data-params");
      } else if (j.在状态 && 页.some((c) => c.文件名 === pg.页名 && c.状态 === j.在状态) && !候选.some((e) => e.from.状态 === j.在状态)) {
        报("提示", "图文一致", "flow.state-mismatch", pg.rel, j.行, "这个跳转在状态 " + j.在状态 + " 的浮层里，图上的连线却是从底页「" + pg.页名 + "」出发的：把连线的出发卡改成状态卡（清单里 " + pg.页名 + "?scene=" + j.在状态 + " 那一张）");
      }
    });
  });

  /* ① 每条连线在页面上有出处（自动的线不查；声明页查不了源码，跳过） */
  线.forEach((e) => {
    if (e.自动) return;
    const pg = 页面.find((x) => x.页名 === e.from.文件名);
    if (!pg) return;
    const 有 = pg.跳转.some((j) => 清单里有(j.目标).some((c) => c.文件名 === e.to.文件名));
    if (有) return;
    报("警告", "图文一致", "flow.arrow-without-jump", pg.rel, null, "图上有连线「" + (e.文字 || "无文字") + "」：" + e.from.文件名 + " → " + e.to.文件名 +
      (e.to.状态 ? "（状态 " + e.to.状态 + "）" : "") + "，但页面上没有跳到那里的 data-go（图上有线、页面上点不到）。" +
      "给按钮加 data-go=\"" + e.to.文件名 + "\"" + (e.to.状态 ? " data-params=\"scene=" + e.to.状态 + "\"" : "") + "，或把这条线标成 自动: true（系统自动的流转）");
  });
  return { 问题, 按页名: true };
}

module.exports = { 检查, 连线表, 页面跳转 };
