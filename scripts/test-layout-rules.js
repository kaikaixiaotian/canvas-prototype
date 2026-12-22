/* §4.2 排版 / 连线 / 箭头文字规则测试（2.0 P0）：把 1.x 的隐性规则逐条变成断言，在旧引擎上必须全绿。
   用法：node scripts/test-layout-rules.js [--only rules,large-84,deep-tree,notes-demo] [--gpu]
   数据源：export-layout.js 的 openAndCollect（卡片 / 流程框 / 连线明细，全部世界坐标）。
   每条断言前的说明就是规则本身（规则原先写在 2.0 的 P0 规格文档里，那份文档已归档、不再路由）。任何一条失败退出码 1。 */
"use strict";
const path = require("path");
const { openAndCollect } = require("./export-layout.js");

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok });
  console.log((ok ? "通过 " : "失败 ") + name + (detail !== undefined && !ok ? "  （" + detail + "）" : ""));
}
const near = (a, b, eps) => Math.abs(a - b) <= (eps === undefined ? 2 : eps);
const cx = (c) => c.x + c.w / 2;
const cy = (c) => c.y + c.h / 2;
const bottom = (c) => c.y + c.h;

/* 线段与矩形（严格内部，四边各收 shrink px）是否相交；Liang-Barsky */
function segHitsRect(p, q, r, shrink) {
  const s = shrink === undefined ? 1 : shrink;
  const x0 = r.x + s, x1 = r.x + r.w - s, y0 = r.y + s, y1 = r.y + r.h - s;
  if (x1 <= x0 || y1 <= y0) return false;
  let t0 = 0, t1 = 1;
  const dx = q[0] - p[0], dy = q[1] - p[1];
  const clip = (num, den) => {
    if (den === 0) return num <= 0;
    const t = num / den;
    if (den > 0) { if (t > t1) return false; if (t > t0) t0 = t; }
    else { if (t < t0) return false; if (t < t1) t1 = t; }
    return true;
  };
  if (!clip(x0 - p[0], dx) || !clip(p[0] - x1, -dx)) return false;
  if (!clip(y0 - p[1], dy) || !clip(p[1] - y1, -dy)) return false;
  return t1 > t0;
}

/* 通用检查：无 fallback、无 nameHits、连线不穿过起终卡以外的卡、卡不重叠、框不重叠 */
function commonChecks(tag, data) {
  const { cards, frames, links } = data;
  const badFallback = links.filter((l) => l.fallback).map((l) => l.text);
  check(tag + " · 连线无虚线兜底", badFallback.length === 0, badFallback.join(","));
  const badNames = links.filter((l) => l.nameHits && l.nameHits.length).map((l) => l.text);
  check(tag + " · 连线不穿过卡片名称（无 nameHits）", badNames.length === 0, badNames.join(","));

  /* 找出每支线的起终卡：出口 / 入口点贴在卡的哪条边上 */
  const cardAt = (p) => cards.find((c) =>
    p[0] >= c.x - 3 && p[0] <= c.x + c.w + 3 && p[1] >= c.y - 3 && p[1] <= c.y + c.h + 3);
  let crossBad = [];
  for (const l of links) {
    if (!l.pts || l.pts.length < 2) continue;
    const own = new Set([cardAt(l.exit.p), cardAt(l.entry.p)].filter(Boolean).map((c) => c.id));
    for (let i = 0; i + 1 < l.pts.length; i += 1) {
      for (const c of cards) {
        if (own.has(c.id)) continue;
        if (segHitsRect(l.pts[i], l.pts[i + 1], c, 1)) {
          crossBad.push(l.text + " 穿 " + (c.label || c.file));
          i = l.pts.length;
          break;
        }
      }
    }
  }
  check(tag + " · 连线不穿过卡片 / 标注", crossBad.length === 0, crossBad.slice(0, 4).join("；"));

  let overlap = [];
  for (let i = 0; i < cards.length; i += 1) {
    for (let j = i + 1; j < cards.length; j += 1) {
      const a = cards[i], b = cards[j];
      /* 高度含 40px 编号留白：重叠判定更严格 */
      if (a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h + 40 && a.y + a.h + 40 > b.y) {
        overlap.push((a.num || a.file) + " × " + (b.num || b.file));
      }
    }
  }
  check(tag + " · 卡片两两不重叠", overlap.length === 0, overlap.slice(0, 4).join("；"));

  let frameBad = [];
  for (let i = 0; i < frames.length; i += 1) {
    for (let j = i + 1; j < frames.length; j += 1) {
      const a = frames[i], b = frames[j];
      if (a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y) {
        frameBad.push(a.name + " × " + b.name);
      }
    }
  }
  check(tag + " · 流程框两两不重叠", frameBad.length === 0, frameBad.slice(0, 4).join("；"));
}

/* rules 项目的专项断言 */
function ruleChecks(data) {
  const { cards, arrows, links } = data;
  const C = (f) => cards.find((c) => c.file === "原型/" + f + ".html");
  const A = (f) => cards.find((c) => c.file === "标注/" + f + ".html");
  const L = (t) => links.find((l) => l.text === t);
  const arrowOf = (t) => arrows.find((a) => a.text === t);
  const nums = (...fs) => fs.map((f) => C(f).num).join(" ");

  /* R01 顺序、编号、同行中线对齐、箭头 */
  check("R01 编号 1-1/1-2/1-3", nums("R01-A", "R01-B", "R01-C") === "1-1 1-2 1-3", nums("R01-A", "R01-B", "R01-C"));
  check("R01 从左到右", C("R01-A").x < C("R01-B").x && C("R01-B").x < C("R01-C").x);
  check("R01 同行垂直中线对齐", near(cy(C("R01-A")), cy(C("R01-B"))) && near(cy(C("R01-B")), cy(C("R01-C"))));
  check("R01 箭头指向下一页", L("R01到B") && L("R01到B").from === "1-1" && L("R01到B").to === "1-2" && L("R01到B").main);

  /* R02 换色 */
  check("R02 页卡标题色", C("R02-A").color === "rgb(245, 34, 45)", C("R02-A").color);
  check("R02 标注名称色（不跟页卡默认）", A("R02-A-标注").color === "rgb(245, 34, 45)", A("R02-A-标注").color);
  check("R02 箭头文字色", arrowOf("R02提交") && arrowOf("R02提交").labelColor === "rgb(82, 196, 26)",
    arrowOf("R02提交") && arrowOf("R02提交").labelColor);
  check("R02 分支文字色", arrowOf("R02失败") && arrowOf("R02失败").labelColor === "rgb(0, 0, 255)",
    arrowOf("R02失败") && arrowOf("R02失败").labelColor);

  /* R03 换行无连线：回最左、编号 2-1、行间距 240 */
  check("R03 换行回最左", C("R03-C").x === C("R03-A").x && C("R03-C").num === "2-1");
  check("R03 行间距 240", near(C("R03-C").y - (bottom(C("R03-A")) + 40), 240), C("R03-C").y - bottom(C("R03-A")) - 40);
  check("R03 无连线到换行卡", links.filter((l) => l.from === "1-2" && l.to === "2-1" && (l.text || "").startsWith("R03")).length === 0);

  /* R04 换行有连线：跟上一张卡的列、垂直居中、编号不占号 */
  check("R04 换行跟列且水平居中", near(cx(C("R04-C")), cx(C("R04-B"))));
  check("R04 换行编号 2-1/2-2（列位留空不占号）", nums("R04-C", "R04-D") === "2-1 2-2", nums("R04-C", "R04-D"));
  check("R04 跨行连线 1-2→2-1", L("R04下一行") && L("R04下一行").from === "1-2" && L("R04下一行").to === "2-1");

  /* R05 分支多目标写法 */
  /* 叠放列的编号：整列都带次序，第一张也是 .1（B=1-2.1 … F=1-2.5） */
  const r05 = [["R05到B", "1-2.1"], ["R05序号到C", "1-2.2"], ["R05名称到D", "1-2.3"], ["R05编号到E", "1-2.4"], ["R05文件名到F", "1-2.5"]];
  check("R05 序号/名称/编号/文件名四种目标写法", r05.every(([t, to]) => L(t) && L(t).from === "1-1" && L(t).to === to),
    r05.map(([t, to]) => t + "→" + (L(t) ? L(t).to : "缺")).join(" "));

  /* R06 逐行跟随（详情挂标注撑高，下面的行仍对齐） */
  check("R06 锚卡对齐目标", near(cy(C("R06-通过")), cy(C("R06-详情"))));
  check("R06 逐行跟随（标注撑高仍逐行对齐）", near(cy(C("R06-重试")), cy(C("R06-结果"))));

  /* R07 分组居中：整组中间对齐目标卡 */
  const groupMid = (a, b) => (C(a).y + bottom(C(b))) / 2;
  check("R07 分组居中（v1.8）", near(cy(C("R07-分支B")), groupMid("R07-B1", "R07-B3")),
    cy(C("R07-分支B")) + " vs " + groupMid("R07-B1", "R07-B3"));
  check("R07 未写锚的 A1 不居中（对照）", !near(cy(C("R07-A1")), cy(C("R07-分支A"))));

  /* R08 目标卡提升：目标提升到与锚卡同一行，组居中保持 */
  check("R08 目标卡提升（v1.9）", near(cy(C("R08-分支A")), cy(C("R08-A1"))),
    cy(C("R08-分支A")) + " vs " + cy(C("R08-A1")));
  check("R08 分组居中保持", near(cy(C("R08-分支B")), groupMid("R08-B1", "R08-B3")));

  /* R09 矩形整体：小矩形居中、大矩形嵌套居中、互不交错 */
  check("R09 小矩形居中（B1 对 C 组）", near(cy(C("R09-B1")), groupMid("R09-C1", "R09-C2")),
    cy(C("R09-B1")) + " vs " + groupMid("R09-C1", "R09-C2"));
  const bigMid = (Math.min(C("R09-B1").y, C("R09-C1").y, C("R09-C2").y) +
    Math.max(bottom(C("R09-B3")), bottom(C("R09-C2")))) / 2;
  check("R09 大矩形嵌套居中（v1.10）", near(cy(C("R09-分支B")), bigMid), cy(C("R09-分支B")) + " vs " + bigMid);
  check("R09 矩形互不交错", C("R09-C1").y > bottom(C("R09-A1")));
  check("R09 目标卡提升保持", near(cy(C("R09-分支A")), cy(C("R09-A1"))));

  /* R10 跨行到行中间：列位留空不占号 */
  check("R10 跨行回行首 + 列位钉住", C("R10-驳回").x === C("R10-列表").x && C("R10-重提").x === C("R10-结果").x);
  check("R10 行内编号按实际存在的卡", nums("R10-驳回", "R10-重提") === "2-1 2-2");
  check("R10 跨行分支 1-3→2-2", L("R10情况B") && L("R10情况B").from === "1-3" && L("R10情况B").to === "2-2");

  /* R11 尺寸取值顺序 */
  const r11 = [["R11-声明", 800, 600], ["R11-兜底", 1024, 768], ["R11-默认", 1440, 900]];
  check("R11 页面声明 > 清单兜底 > 默认", r11.every(([f, w, h]) => C(f).w === w && C(f).h === h),
    r11.map(([f]) => f + " " + C(f).w + "x" + C(f).h).join(" "));

  /* R12 列宽取最宽、列内居中、标注同宽 */
  check("R12 同列不同宽水平居中", near(cx(C("R12-窄")), cx(C("R12-中"))) && near(cx(C("R12-中")), cx(C("R12-宽"))));
  check("R12 标注卡与页卡同宽", A("R12-中-标注").w === C("R12-中").w);

  /* R13 参数状态页各成一张卡 */
  const r13a = cards.find((c) => c.src === "原型/R13-状态页.html?canvas=1");
  const r13b = cards.find((c) => c.src === "原型/R13-状态页.html?scene=done&canvas=1" ||
    c.src === "原型/R13-状态页.html?canvas=1&scene=done");
  check("R13 参数状态各成卡", !!r13a && !!r13b && r13a.id !== r13b.id,
    cards.filter((c) => c.file.includes("R13")).map((c) => c.src).join(" | "));

  /* R14 回环：任意方向七支全部走通 */
  const r14 = [["R14查看", "1-1", "1-2"], ["R14通过", "1-2", "1-3"], ["R14查看详情", "1-3", "2-2"],
    ["R14返回修改", "1-3", "1-2"], ["R14回列表", "2-2", "1-1"], ["R14去驳回", "2-2", "2-1"], ["R14收起", "2-2", "1-3"]];
  check("R14 回环七支（任意方向）", r14.every(([t, f, to]) => L(t) && L(t).from === f && L(t).to === to),
    r14.map(([t]) => t + (L(t) ? "" : "缺")).join(" "));
  check("R14 回环无兜底", r14.every(([t]) => L(t) && !L(t).fallback));

  /* R15 标注挂接 */
  check("R15 标注挂在页卡下方 200", near(A("R15-A-标注").y - bottom(C("R15-A")), 200),
    A("R15-A-标注").y - bottom(C("R15-A")));
  check("R15 标注同宽 + -b 编号", A("R15-A-标注").w === C("R15-A").w && A("R15-A-标注").num === "1-1-b");
  check("R15 默认标注名称", A("R15-A-标注").label === "R15-A · 交互标注", A("R15-A-标注").label);
  check("R15 自定义标注名称", A("R15-B-标注").label === "R15自定义标注名");

  /* R16 手写编号（跨框连续） */
  check("R16 手写编号与标注 -b", C("R16-A").num === "3-1" && C("R16-B").num === "3-2" && A("R16-A-标注").num === "3-1-b");

  /* R17 锚卡带标注（2.3.4）：对齐只算页卡——锚定卡、跟着它的卡、两张的组都按页卡中心（中点）对，标注不参与；避让按整体 */
  check("R17 带标注的锚卡按页卡中心对齐", near(cy(C("R17-D")), cy(C("R17-B"))),
    cy(C("R17-D")) + " vs " + cy(C("R17-B")));
  check("R17 逐行跟随也只算页卡", near(cy(C("R17-E")), cy(C("R17-C"))), cy(C("R17-E")) + " vs " + cy(C("R17-C")));
  check("R17 标注下方的卡让到标注底边以下（整体避让）", C("R17-E").y >= bottom(A("R17-D-标注")) + 240 - 2,
    C("R17-E").y - bottom(A("R17-D-标注")));
  check("R17 两张带标注的组：目标对页卡中点", near(cy(C("R17-T")), groupMid("R17-G1", "R17-G2")),
    cy(C("R17-T")) + " vs " + groupMid("R17-G1", "R17-G2"));

  /* R18 后续被压住（2.3.4）：整组不再被后续带着往上撞——目标挪到组的中间、排得稳
     （以前来回撞满 12 轮，目标离组中点一千多像素） */
  check("R18 目标对组的页卡中点", near(cy(C("R18-Q")), groupMid("R18-B1", "R18-B2")),
    cy(C("R18-Q")) + " vs " + groupMid("R18-B1", "R18-B2"));
  check("R18 被压住的后续仍对着它的目标", near(cy(C("R18-D")), cy(C("R18-B1"))), cy(C("R18-D")) + " vs " + cy(C("R18-B1")));
  check("R18 后续不叠到上面那张卡上", C("R18-D").y >= bottom(C("R18-X")) + 240 - 2, C("R18-D").y - bottom(C("R18-X")));

  /* R19 空流程框（2.3.5）：没有卡的框（空流程 / 页面文件都不存在）按一张默认页卡在自己的位置上占位，
     后面的框照旧排在它下方（以前它和第一个框完全重叠；「流程框两两不重叠」那条同时管着） */
  const emptyF = data.frames.find((f) => f.name === "R19 空流程框");
  const prevF = data.frames.find((f) => f.name === "R18 后续被压住");
  const nextF = data.frames.find((f) => f.name === "L01 同右直线");
  check("R19 空框排在上一框下方（组间距 400）", !!emptyF && near(emptyF.y, prevF.y + prevF.h + 400), emptyF && (emptyF.y - prevF.y - prevF.h));
  check("R19 空框占一张默认页卡的位置", !!emptyF && emptyF.w === 1440 + 240 && emptyF.h === 900 + 40 + 210 + 200 + 210, emptyF && (emptyF.w + " × " + emptyF.h));
  check("R19 空框后面的框排在空框下方", !!emptyF && near(nextF.y, emptyF.y + emptyF.h + 400), emptyF && (nextF.y - emptyF.y - emptyF.h));

  /* 每框自动编号都从 1-1 起（R16 手写框除外） */
  const firstNums = {};
  for (const c of cards) {
    if (c.annot) continue;
    const f = c.file.replace("原型/", "").slice(0, 3);
    if (!firstNums[f]) firstNums[f] = c.num;
  }
  const badFirst = Object.entries(firstNums).filter(([k, n]) => k !== "R16" && n !== "1-1" && n !== "1-1.1");
  check("编号每框从 1-1 重数", badFirst.length === 0, JSON.stringify(badFirst));

  /* L01 同右直线：右正中出、左正中进、零拐弯、水平 */
  const l01 = L("L01提交");
  check("L01 同右直线走法", l01 && l01.exit.side === "r" && l01.entry.side === "l" && l01.bends === 0 &&
    near(l01.pts[0][1], l01.pts[1][1]) && near(l01.pts[0][1], cy(C("L01-A"))));
  check("L01 横线文字在线上方", l01 && l01.label && !l01.label.vertical && l01.label.side === -1 &&
    l01.label.y + l01.label.h <= l01.pts[0][1] + 1);
  check("L01 文字靠箭头尖一端", l01 && l01.label &&
    Math.abs(l01.label.x + l01.label.w / 2 - l01.entry.p[0]) < Math.abs(l01.label.x + l01.label.w / 2 - l01.exit.p[0]));

  /* L02 同左返回：两边都走靠下 80 口、水平直线 */
  const l02 = L("L02返回");
  check("L02 同左返回靠下 80 口", l02 && l02.exit.side === "l" && l02.entry.side === "r" && l02.bends === 0 &&
    near(l02.exit.p[1], cy(C("L02-B")) + 80) && near(l02.entry.p[1], cy(C("L02-A")) + 80));

  /* L03 同列正下：竖直直线正中（名称框唯一例外）、竖排文字贴右 */
  const l03 = L("L03筛选");
  check("L03 同列正下竖直正中", l03 && l03.exit.side === "b" && l03.entry.side === "t" && l03.bends === 0 &&
    near(l03.pts[0][0], cx(C("L03-A"))) && near(l03.pts[1][0], cx(C("L03-B"))));
  check("L03 竖线文字竖排贴右", l03 && l03.label && l03.label.vertical && l03.label.side === 1 &&
    l03.label.x >= l03.pts[0][0]);

  /* L04 同列正上：顶出底进、偏右半区 80 */
  const l04 = L("L04收起");
  check("L04 同列正上", l04 && l04.exit.side === "t" && l04.entry.side === "b" && l04.bends === 0 &&
    near(l04.exit.p[0], cx(C("L04-B")) + 80) && near(l04.entry.p[0], cx(C("L04-A")) + 80));

  /* L05 同行上下错开：朝向边正中出、上半区口进 */
  const l05 = L("L05驳回");
  check("L05 同行错开进上半区偏 80 口", l05 && l05.exit.side === "r" && l05.entry.side === "l" &&
    near(l05.entry.p[1], cy(C("L05-C")) - 80) && l05.bends >= 2);

  /* L06 跨行又跨列隔两列及以上：从朝向目标行的边出 */
  const l06 = L("L06情况B");
  check("L06 跨行远列底边出", l06 && l06.exit.side === "b" && !l06.fallback);

  /* L07/L08 同源并线：两支圆点、三支圆环 */
  check("L07 同源两支并线画实心圆点", L("L07到B") && L("L07到B").marks.some((m) => m.kind === "dot") &&
    links.filter((l) => (l.text || "").startsWith("L07")).every((l) => l.exit.side === "r"));
  check("L08 同源三支并线画空心圆环", L("L08到B") && L("L08到B").marks.some((m) => m.kind === "ring"));

  /* L09 汇入同一入口尽早并线：后走支 merge 到先走支 */
  const l09x = L("L09-X到Z"), l09y = L("L09-Y到Z");
  check("L09 同口汇入", l09x && l09y && near(l09x.entry.p[0], l09y.entry.p[0]) && near(l09x.entry.p[1], l09y.entry.p[1]),
    JSON.stringify([l09x && l09x.entry.p, l09y && l09y.entry.p]));
  check("L09 后走支并到先走支（merge）", !!(l09y && l09y.merge && l09y.merge.into === 0),
    JSON.stringify(l09y && l09y.merge));
}

/* deep-tree 专项：矩形整体嵌套居中（v1.10/v1.11）。
   语义（按实测校准）：有锚组指向的卡 T，其中心 = 矩形 R(T) 的垂直中点；
   R(T) = 锚向 T 的那一组卡的区间 ∪ 组里有自己锚组的卡的 R(子)（递归，不含 T 自己）。
   锚关系从语料清单读（vm 执行 页面清单.js），卡片几何来自画布实测。 */
function deepChecks(data, root) {
  const { cards } = data;
  const vm = require("vm");
  const manifestSrc = require("fs").readFileSync(path.join(root, "页面清单.js"), "utf8");
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(manifestSrc, sandbox);
  const frames = sandbox.window.画布清单.流程框;

  for (const frame of frames) {
    /* 列划分：无叠放字段的卡起一列，后续 叠放 卡归同列；同列同锚的连续卡是一组（语料里整列同锚） */
    const cols = [];
    for (const p of frame.页面) {
      if (p.叠放 === undefined) cols.push([]);
      cols[cols.length - 1].push(p);
    }
    const byName = new Map(frame.页面.map((p) => [p.名称, p]));
    const C = (name) => cards.find((c) => c.file === "原型/" + byName.get(name).文件.replace("原型/", ""));
    /* 组划分：同列里上下紧挨、锚相同的连续卡是一组（满树同列会有多个组）；无锚卡不属于任何组 */
    const groups = [];
    for (const col of cols) {
      let cur = null;
      for (const p of col) {
        if (p.锚 === undefined) { cur = null; continue; }
        if (!cur || cur.anchor !== p.锚) { cur = { names: [], anchor: p.锚 }; groups.push(cur); }
        cur.names.push(p.名称);
      }
    }
    const anchorGroups = new Map();   /* 目标卡名 → 锚向它的组 */
    groups.forEach((g, i) => anchorGroups.set(g.anchor, i));

    const rectOf = (gi) => {
      const g = groups[gi];
      let top = Infinity, bot = -Infinity;
      for (const n of g.names) {
        const c = C(n);
        if (!c) return null;
        top = Math.min(top, c.y);
        bot = Math.max(bot, bottom(c));
        const sub = anchorGroups.get(n);
        if (sub !== undefined) {
          const r = rectOf(sub);
          if (r) { top = Math.min(top, r[0]); bot = Math.max(bot, r[1]); }
        }
      }
      return [top, bot];
    };

    let bad = [];
    groups.forEach((g, gi) => {
      const target = C(g.anchor);
      const r = rectOf(gi);
      if (!target || !r) { bad.push("缺卡 " + g.anchor); return; }
      const mid = (r[0] + r[1]) / 2;
      if (!near(cy(target), mid)) bad.push(g.anchor + " 中心 " + cy(target) + " ≠ 矩形中 " + mid);
    });
    check("深树 · " + frame.名称 + " 矩形整体嵌套居中", bad.length === 0, bad.slice(0, 3).join("；"));
  }
}

async function main() {
  const argv = process.argv.slice(2);
  const oi = argv.indexOf("--only");
  const only = oi >= 0 && argv[oi + 1] ? argv[oi + 1].split(",") : null;
  const jobs = [
    ["rules", (data) => { commonChecks("rules", data); ruleChecks(data); }],
    ["deep-tree", (data, root) => { commonChecks("deep-tree", data); deepChecks(data, root); }],
    ["large-84", (data) => commonChecks("large-84", data)],
    ["notes-demo", (data) => commonChecks("notes-demo", data)],
  ];
  for (const [name, fn] of jobs) {
    if (only && !only.includes(name)) continue;
    const root = path.resolve(__dirname, "../corpus/" + name);
    console.log("—— 语料 " + name + " ——");
    const { data, errors, close } = await openAndCollect(root, { argv });
    try {
      check(name + " · 控制台无错误", errors.length === 0, errors.slice(0, 2).join("；"));
      fn(data, root);
    } finally {
      await close();
    }
  }
  const failed = results.filter((r) => !r.ok);
  console.log("\n合计 " + results.length + " 条，通过 " + (results.length - failed.length) + "，失败 " + failed.length);
  process.exit(failed.length ? 1 : 0);
}
main().catch((err) => { console.error(err); process.exit(1); });