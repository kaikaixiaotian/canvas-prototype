/* 套件验收（2.3）：资源/套件/ 的组件在浏览器里逐个跑通。
   查：页面无脚本报错；19 个组件都搭出内层结构；插槽内容挪到了对应位置；数据块驱动的组件按数据出行 / 出步骤；
   参数写错时回退到默认值、不白屏；数据块写错时原位显示提示带；状态浮层按 ?scene= 显示；
   弹窗用 data-open / data-close 开关；图标都填成 svg；手机档外壳收起侧栏；外壳内容区的块之间默认留间距。
   用法：node scripts/test-kit.js   （截图留在 out/test-kit-<pid>/） */
"use strict";
const fs = require("fs");
const path = require("path");
const { createStaticServer, listenSafePort } = require("./serve.js");
const { chromium } = require("playwright");
const cli = require("./prototype-cli.js");

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok });
  console.log((ok ? "通过 " : "失败 ") + name + (detail !== undefined && !ok ? "  （" + String(detail).slice(0, 300) + "）" : ""));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const MENU = [
  "/* 套件测试用的菜单（go 写目标页名：首页 在 页面清单.js 里；套件冒烟 是这一页自己） */",
  "window.外壳 = {",
  '  title: "套件测试系统",',
  "  menu: [",
  '    { icon: "home", title: "首页", go: "首页" },',
  '    { icon: "user", title: "成员管理", go: "套件冒烟" },',
  "  ],",
  "};",
  "",
].join("\n");

const PAGE = `<!DOCTYPE html>
<html lang="zh-CN" data-page-name="套件冒烟" data-page-size="1440x900">
<head>
<meta charset="utf-8">
<title>套件冒烟</title>
<link rel="stylesheet" href="组件/公共/令牌.css">
<link rel="stylesheet" href="组件/公共/基础.css">
<link rel="stylesheet" href="../资源/套件/套件.css">
<script src="组件/公共/菜单.js"></script>
</head>
<body>
<x-shell active="成员管理" data-note="shell">
  <span slot="top"><i data-icon="user"></i></span>
  <x-col gap="4">
    <x-page-head id="head" title="套件冒烟" desc="19 个组件都在这一页">
      <button slot="actions" class="btn btn--primary" data-go="首页" id="head-btn">新建</button>
    </x-page-head>
    <x-grid id="stats" cols="4" gap="4">
      <x-stat id="stat" label="待审批" value="12" tone="warning" data-note="待审批"></x-stat>
      <x-stat label="本月已批" value="86" hint="比上月多 9" tone="success"></x-stat>
      <x-stat label="金额" value="32,000" tone="danger"></x-stat>
      <x-stat label="超时" value="3"></x-stat>
    </x-grid>
    <x-row id="row" gap="3" align="center" justify="between">
      <x-tabs id="tabs" src="#tab-data" active="b"></x-tabs>
      <x-pager id="pager" total="128" page="3" size="20"></x-pager>
    </x-row>
    <x-toolbar id="toolbar">
      <input class="input" id="kw" placeholder="搜索" />
      <button slot="actions" class="btn btn--secondary" id="export-btn">导出</button>
    </x-toolbar>
    <x-card id="card" title="申请列表" compact>
      <x-table id="table" src="#table-data"></x-table>
      <button slot="actions" class="btn btn--ghost btn--sm" id="card-more">更多</button>
    </x-card>
    <x-card title="新建申请">
      <x-form id="form" cols="2">
        <x-field id="field" label="申请人" hint="写真实姓名" required><input class="input" id="name-input" value="张明" /></x-field>
        <x-field label="金额"><input class="input" value="3200" /></x-field>
        <x-field label="备注" span="2"><textarea class="textarea"></textarea></x-field>
        <div slot="foot" id="form-foot"><button class="btn btn--primary" id="submit-btn">提交</button></div>
      </x-form>
    </x-card>
    <x-row id="steps-row" gap="4" align="start">
      <x-col span="1"><x-card title="审批进度"><x-steps id="steps" src="#step-data"></x-steps></x-card></x-col>
      <x-col><x-card title="横排"><x-steps id="steps-h" src="#step-data" direction="horizontal"></x-steps></x-card></x-col>
    </x-row>
    <x-row gap="4" align="start">
      <x-col><x-card title="详情（数据块）"><x-desc id="desc" src="#desc-data" cols="1"></x-desc></x-card></x-col>
      <x-col><x-card title="详情（子元素）"><x-desc id="desc-kids"><p data-label="申请人">张明</p><p data-label="金额">3,200 元</p><p data-label="状态"><span class="tag tag--warning">待审批</span></p></x-desc></x-card></x-col>
    </x-row>
    <x-empty id="empty" icon="plus" title="还没有申请" desc="新建一张采购申请">
      <button class="btn btn--primary" id="empty-btn">新建申请</button>
    </x-empty>
    <x-card title="手机顶栏"><x-nav id="nav" title="购物车" data-note="nav"><button slot="right" class="btn btn--ghost btn--sm" id="edit">编辑</button></x-nav></x-card>
    <x-card title="参数与数据写错时"><x-table id="bad-table" src="#bad-data"></x-table><x-table id="no-table" src="#nope"></x-table></x-card>
    <x-row id="gap7" gap="7" align="middle" justify="zzz"><span>a</span><span>b</span></x-row>
  </x-col>
</x-shell>
<x-dialog id="dlg" title="普通弹窗" close hidden width="600">
  <p id="dlg-body">弹窗内容</p>
  <div slot="foot"><button class="btn btn--ghost" id="dlg-cancel" data-close="dlg">取消</button></div>
</x-dialog>
<button class="btn" id="opener" data-open="dlg" style="position:fixed;right:8px;bottom:8px">打开弹窗</button>
<x-dialog data-state="rejected" id="state-dlg" title="已驳回" width="600"><p id="state-body">驳回原因：预算不足</p></x-dialog>
<!-- 提示条是固定顶部的浮层：写在 body 层（外壳之后，和状态浮层同一层），不再靠内联样式凑固定 -->
<x-banner id="banner" tone="warning">金额超过 5,000 元需要总监审批</x-banner>
<x-banner id="banner-bottom" tone="info" placement="bottom">这一条贴着窗口底部</x-banner>
<x-banner id="banner-close" tone="success" closable>这一条可以关掉</x-banner>
<x-banner data-state="warn" id="state-banner" tone="danger">状态：被驳回</x-banner>
<script type="application/json" id="table-data">
{
  "columns": [
    { "title": "申请人", "key": "name" },
    { "title": "金额", "key": "amount", "align": "right", "width": 120 },
    { "title": "状态", "key": "state" }
  ],
  "rows": [
    { "name": "张明", "amount": "3,200", "state": "<span class=\\"tag tag--warning\\">待审批</span>" },
    { "name": "李红", "amount": "860", "state": "<span class=\\"tag tag--success\\">已通过</span>" },
    { "name": "王芳", "amount": "12,000", "state": "<span class=\\"tag tag--danger\\">已驳回</span>" }
  ]
}
</script>
<script type="application/json" id="step-data">
[
  { "title": "提交申请", "desc": "张明 · 12-15", "state": "done" },
  { "title": "部门审批", "desc": "进行中", "state": "current" },
  { "title": "财务审批", "state": "todo" }
]
</script>
<script type="application/json" id="desc-data">
[
  { "label": "申请人", "value": "张明" },
  { "label": "金额", "value": "3,200.00 元" },
  { "label": "状态", "value": "<span class=\\"tag tag--warning\\">待审批</span>" }
]
</script>
<script type="application/json" id="tab-data">
[
  { "title": "全部" },
  { "title": "待审批", "value": "a", "go": "首页" },
  { "title": "已通过", "value": "b", "go": "套件冒烟" }
]
</script>
<script type="application/json" id="bad-data">
{ "columns": [], "rows": [] }
</script>
<script src="组件/公共/图标.js"></script>
<script src="组件/公共/跳转.js"></script>
<script src="组件/公共/基础.js"></script>
<script src="../资源/套件/套件.js"></script>
</body>
</html>
`;

/* 页面里的度量：一次 evaluate 全取回来 */
function 探针() {
  const $ = (s) => document.querySelector(s);
  const txt = (s) => (($(s) || {}).textContent || "").replace(/\s+/g, " ").trim();
  const vis = (s) => { const el = $(s); if (!el) return false; const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return cs.display !== "none" && r.width > 0 && r.height > 0; };
  const rect = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { l: Math.round(r.left * 10) / 10, r: Math.round(r.right * 10) / 10, t: Math.round(r.top * 10) / 10, b: Math.round(r.bottom * 10) / 10, w: Math.round(r.width * 10) / 10 }; };
  const icons = Array.from(document.querySelectorAll("i[data-icon]"));
  const r7 = $("#gap7");
  return {
    kinds: Array.from(new Set(Array.from(document.querySelectorAll("body *")).filter((e) => /^X-/.test(e.tagName)).map((e) => e.tagName.toLowerCase()))).sort(),
    navTitle: txt("#nav .x-nav__title"),
    navBack: !!$("#nav .x-nav__side i[data-icon] svg"),
    navRight: $("#nav .x-nav__side:last-child #edit") !== null,
    tags: Array.from(document.querySelectorAll("x-row,x-col,x-grid,x-page-head,x-toolbar,x-card,x-form,x-field,x-desc,x-stat,x-steps,x-table,x-empty,x-pager,x-nav,x-dialog,x-banner,x-tabs,x-shell")).length,
    shellActive: txt(".x-shell__item.is-active .x-shell__label"),
    shellTitle: txt(".x-shell__brand .x-shell__label"),
    shellItems: document.querySelectorAll(".x-shell__item").length,
    shellTopIcon: !!$(".x-shell__topextra i[data-icon] svg"),
    headTitle: txt("#head .x-page-head__title"),
    headBtnInActions: $("#head .x-page-head__actions #head-btn") !== null,
    statValue: txt("#stat .x-stat__value"),
    statTone: $("#stat").getAttribute("data-tone"),
    statsCols: getComputedStyle($("#stats")).gridTemplateColumns.split(" ").length,
    rowGap: getComputedStyle($("#row")).gap,
    rowJustify: getComputedStyle($("#row")).justifyContent,
    tabsActive: txt("#tabs .tab.is-active"),
    tabsCount: document.querySelectorAll("#tabs .tab").length,
    tabsGo: Array.from(document.querySelectorAll("#tabs .tab[data-go]")).map((b) => b.getAttribute("data-go")),
    pager: txt("#pager .x-pager__page"),
    pagerInfo: txt("#pager .x-pager__info"),
    pagerDisabled: Array.from(document.querySelectorAll("#pager button")).map((b) => b.disabled),
    toolbarInput: $("#toolbar .x-toolbar__main #kw") !== null,
    toolbarBtn: $("#toolbar .x-toolbar__actions #export-btn") !== null,
    cardCompact: $("#card").hasAttribute("data-compact"),
    cardHead: txt("#card .card__head"),
    cardMore: $("#card .card__head #card-more") !== null,
    tableRows: document.querySelectorAll("#table tbody tr").length,
    tableHead: txt("#table thead tr"),
    tableCellTag: !!$("#table tbody td .tag.tag--warning"),
    formCols: getComputedStyle($("#form .x-form__fields")).gridTemplateColumns.split(" ").length,
    formFoot: $("#form .x-form__foot #form-foot #submit-btn") !== null,
    fieldLabel: txt("#field .x-field__label"),
    fieldReq: $("#field .x-field__req") !== null,
    fieldHint: txt("#field .x-field__hint"),
    fieldInput: $("#field .x-field__control #name-input") !== null,
    fieldSpan2: getComputedStyle(document.querySelectorAll("#form x-field")[2]).gridColumnStart,
    steps: document.querySelectorAll("#steps .x-steps__item").length,
    stepsStates: Array.from(document.querySelectorAll("#steps .x-steps__item")).map((li) => li.className.replace("x-steps__item ", "")),
    stepsDir: $("#steps .x-steps").getAttribute("data-direction"),
    stepsHDir: $("#steps-h .x-steps").getAttribute("data-direction"),
    stepsDirCss: getComputedStyle($("#steps .x-steps")).flexDirection,
    stepsHDirCss: getComputedStyle($("#steps-h .x-steps")).flexDirection,
    stepsDoneIcon: !!$("#steps .x-steps__item.is-done i[data-icon] svg"),
    descRows: document.querySelectorAll("#desc .x-desc__row").length,
    descLabel: txt("#desc .x-desc__row dt"),
    descValue: txt("#desc .x-desc__row dd"),
    descValueHtml: !!$("#desc .x-desc__row dd .tag"),
    descKids: Array.from(document.querySelectorAll("#desc-kids .x-desc__row")).map((r) => txt0(r)),
    emptyTitle: txt("#empty .x-empty__title"),
    emptyBtn: $("#empty .x-empty__actions #empty-btn") !== null,
    emptyIcon: !!$("#empty .x-empty__icon svg"),
    banner: txt("#banner.x-banner") || txt("#banner .x-banner"),
    bannerClass: ($("#banner .alert") || {}).className || "",
    /* 提示条浮层量测：宿主标签自己是 fixed 浮层（和 x-dialog 同一个做法），量它的实际渲染位置 */
    bannerPos: getComputedStyle($("#banner")).position,
    bannerOffFlow: $("#banner").offsetParent === null,
    bannerRect: rect($("#banner")),
    bannerInShell: !!$("#banner").closest("x-shell"),
    bannerTextIn: txt("#banner .x-banner"),
    bannerCloseIn: !!$("#banner .x-banner"),
    bottomPos: getComputedStyle($("#banner-bottom")).position,
    bottomRect: rect($("#banner-bottom")),
    closeBtn: !!$("#banner-close .x-banner__close svg"),
    vw: innerWidth,
    vh: innerHeight,
    badBand: txt("#bad-table .x-error"),
    nopeBand: txt("#no-table .x-error"),
    gap7: r7 ? getComputedStyle(r7).gap : null,
    gap7Align: r7 ? getComputedStyle(r7).alignItems : null,
    gap7Justify: r7 ? getComputedStyle(r7).justifyContent : null,
    iconsTotal: icons.length,
    iconsEmpty: icons.filter((i) => !i.querySelector("svg")).map((i) => i.getAttribute("data-icon")),
    dlgHidden: !vis("#dlg"),
    dlgTitle: txt("#dlg .x-dialog__title"),
    dlgCloseBtn: $("#dlg .x-dialog__close svg") !== null,
    dlgFoot: $("#dlg .modal__foot #dlg-cancel") !== null,
    dlgBoxWidth: ($("#dlg .x-dialog__box") || {}).style ? $("#dlg .x-dialog__box").style.width : "",
    stateDlgHidden: !vis("#state-dlg"),
    stateBannerHidden: !vis("#state-banner"),
    openerVisible: vis("#opener"),
    bodyScrollW: document.documentElement.scrollWidth,
    bodyClientW: document.documentElement.clientWidth,
  };
  function txt0(el) { return Array.from(el.children).map((c) => c.textContent.replace(/\s+/g, " ").trim()).join("="); }
}

async function main() {
  const out = path.resolve(__dirname, "../out", "test-kit-" + process.pid);
  const project = path.join(out, "项目");
  fs.mkdirSync(out, { recursive: true });
  cli.main(["new", project, "--title", "套件测试", "--no-sync"]);
  fs.writeFileSync(path.join(project, "原型/组件/公共/菜单.js"), MENU, "utf8");
  fs.writeFileSync(path.join(project, "原型/套件冒烟.html"), PAGE, "utf8");

  const server = createStaticServer(project);
  const port = await listenSafePort(server);
  const origin = "http://127.0.0.1:" + port;
  const browser = await chromium.launch({ headless: true });
  const errors = [];
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => errors.push(String(e).slice(0, 200)));
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 200)); });

    await page.goto(origin + "/原型/套件冒烟.html", { waitUntil: "load" });
    await sleep(600);
    const r = await page.evaluate(探针);

    /* 这页故意放了两块写错的数据（#bad-data、#nope），组件会 console.error 一条 [套件] 提示；除这两块外不该有别的报错 */
    const unexpected = errors.filter((e) => !/^\[套件\] <x-table>/.test(e));
    check("页面没有脚本报错", unexpected.length === 0, unexpected.join(" | "));
    check("19 种组件都在页面里", r.kinds.length === 19, r.kinds.join(","));
    check("x-shell：菜单来自 菜单.js，active 的高亮", r.shellItems === 2 && r.shellActive === "成员管理" && r.shellTitle === "套件测试系统" && r.shellTopIcon, JSON.stringify([r.shellItems, r.shellActive, r.shellTitle, r.shellTopIcon]));
    check("x-page-head：标题，actions 插槽里的按钮挪到了右侧", r.headTitle === "套件冒烟" && r.headBtnInActions);
    check("x-stat：数值、强调色", r.statValue === "12" && r.statTone === "warning");
    check("x-grid：cols=4 出 4 列", r.statsCols === 4, r.statsCols);
    check("x-row：gap=3 → var(--space-3)，justify=between", r.rowGap === "12px" && r.rowJustify === "space-between", JSON.stringify([r.rowGap, r.rowJustify]));
    check("x-tabs：按数据出 3 项，active=b 高亮，go 写成 data-go", r.tabsCount === 3 && r.tabsActive === "已通过" && r.tabsGo.join() === "首页,套件冒烟", JSON.stringify([r.tabsCount, r.tabsActive, r.tabsGo]));
    check("x-pager：128 条 / 每页 20 → 第 3 / 7 页", r.pager === "第 3 / 7 页" && r.pagerInfo === "共 128 条" && r.pagerDisabled.join() === "false,false", JSON.stringify([r.pager, r.pagerInfo, r.pagerDisabled]));
    check("x-toolbar：默认插槽在左、actions 在右", r.toolbarInput && r.toolbarBtn);
    check("x-card：compact 生效，actions 在标题栏", r.cardCompact && r.cardMore, JSON.stringify([r.cardCompact, r.cardMore, r.cardHead]));
    check("x-table：3 行、表头、单元格里的 HTML", r.tableRows === 3 && r.tableHead === "申请人金额状态" && r.tableCellTag, JSON.stringify([r.tableRows, r.tableHead, r.tableCellTag]));
    check("x-form：2 列，foot 插槽里的按钮在底部", r.formCols === 2 && r.formFoot);
    check("x-field：标签、必填星号、说明、控件在内容位", r.fieldLabel === "申请人*" && r.fieldReq && r.fieldHint === "写真实姓名" && r.fieldInput, JSON.stringify([r.fieldLabel, r.fieldHint]));
    check("x-field span=2：占两列", r.fieldSpan2 === "span 2", r.fieldSpan2);
    check("x-steps：按数据出 3 步，状态类名正确，默认竖排", r.steps === 3 && r.stepsStates.join() === "is-done,is-current,is-todo" && r.stepsDir === "vertical" && r.stepsDoneIcon, JSON.stringify([r.steps, r.stepsStates, r.stepsDir]));
    check("x-steps direction=horizontal：横排", r.stepsHDir === "horizontal" && r.stepsHDirCss === "row" && r.stepsDirCss === "column", JSON.stringify([r.stepsHDir, r.stepsHDirCss, r.stepsDirCss]));
    check("x-desc 数据块：3 行，标签和值对上，值里的 HTML 生效", r.descRows === 3 && r.descLabel === "申请人" && r.descValueHtml, JSON.stringify([r.descRows, r.descLabel]));
    check("x-desc 子元素：data-label 变成标签", r.descKids.join("|") === "申请人=张明|金额=3,200 元|状态=待审批", r.descKids.join("|"));
    check("x-empty：图标、标题、插槽里的按钮", r.emptyTitle === "还没有申请" && r.emptyBtn && r.emptyIcon);
    check("x-banner：按 tone 出 alert--warning", r.bannerClass.indexOf("alert--warning") !== -1 && r.banner.indexOf("总监审批") !== -1, r.bannerClass + " / " + r.banner);
    /* 提示条是固定顶部的浮层：fixed、水平居中（左右留白相等 ≤1px）、贴顶 ≤20px、宽度不满页（< 100vw − 40px）、不在外壳里、不占页面布局 */
    const 居中差 = Math.abs(r.bannerRect.l - (r.vw - r.bannerRect.r));
    check("x-banner：固定顶部浮层（fixed、水平居中 ≤1px、贴顶 ≤20px、宽度不满页、不在外壳里、不占布局）",
      r.bannerPos === "fixed" && r.bannerOffFlow && !r.bannerInShell && r.bannerTextIn.indexOf("总监审批") !== -1 &&
      居中差 <= 1 && r.bannerRect.t <= 20 && r.bannerRect.w < r.vw - 40 && r.bannerRect.w >= 280,
      JSON.stringify([r.bannerPos, r.bannerOffFlow, r.bannerInShell, 居中差, r.bannerRect]));
    check("x-banner placement=bottom：贴底居中", r.bottomPos === "fixed" && Math.abs(r.bottomRect.l - (r.vw - r.bottomRect.r)) <= 1 && r.bottomRect.b >= r.vh - 20 && r.bottomRect.t > r.vh / 2,
      JSON.stringify([r.bottomPos, r.bottomRect, r.vh]));
    check("x-banner closable：右侧关闭钮填成了 svg", r.closeBtn);
    check("数据块没有列：原位显示提示带，不白屏", r.badBand.indexOf("columns") !== -1, r.badBand);
    check("数据块不存在：提示带", r.nopeBand.indexOf("nope") !== -1, r.nopeBand);
    check("参数写了没有的档位和对齐：回退默认（gap 7 → space-3，align middle → center，justify zzz → 起点对齐）", r.gap7 === "12px" && r.gap7Align === "center" && ["flex-start", "flow-start", "start", "normal"].indexOf(r.gap7Justify) !== -1, JSON.stringify([r.gap7, r.gap7Align, r.gap7Justify]));
    check("图标全部填成 svg", r.iconsTotal > 0 && r.iconsEmpty.length === 0, JSON.stringify(r.iconsEmpty));
    check("x-dialog：hidden 时不显示；标题、关闭按钮、foot 插槽、宽度参数", r.dlgHidden && r.dlgTitle === "普通弹窗" && r.dlgCloseBtn && r.dlgFoot && r.dlgBoxWidth === "600px", JSON.stringify([r.dlgHidden, r.dlgTitle, r.dlgCloseBtn, r.dlgFoot, r.dlgBoxWidth]));
    check("不带 scene：状态浮层都不显示", r.stateDlgHidden && r.stateBannerHidden);
    check("x-nav：标题、返回图标、right 插槽", r.navTitle === "购物车" && r.navBack && r.navRight, JSON.stringify([r.navTitle, r.navBack, r.navRight]));

    /* 弹窗开关：data-open 显示，x-dialog 的关闭按钮和 data-close 都能关 */
    await page.click("#opener");
    await sleep(200);
    check("data-open 打开弹窗；标签自己就是遮罩（fixed、盖满视口）", await page.evaluate(() => { const el = document.querySelector("#dlg"); const cs = getComputedStyle(el); const rc = el.getBoundingClientRect(); return !el.hidden && cs.display !== "none" && cs.position === "fixed" && rc.width === innerWidth && rc.height === innerHeight; }));
    await page.click("#dlg .x-dialog__close");
    await sleep(200);
    check("右上角关闭按钮关掉弹窗", await page.evaluate(() => document.querySelector("#dlg").hidden === true));
    await page.click("#opener");
    await sleep(100);
    await page.click("#dlg-cancel");
    await sleep(200);
    check("data-close 关掉弹窗", await page.evaluate(() => document.querySelector("#dlg").hidden === true));

    /* 截图时把视口拉高，一屏看全（外壳内容区随视口伸展） */
    await page.setViewportSize({ width: 1440, height: 1700 });
    await sleep(200);
    await page.screenshot({ path: path.join(out, "套件冒烟.png"), fullPage: false });
    await page.evaluate(() => { const b = document.querySelector(".x-shell__body"); b.scrollTop = b.scrollHeight; });
    await sleep(200);
    await page.screenshot({ path: path.join(out, "套件冒烟-底部.png"), fullPage: false });
    await page.setViewportSize({ width: 1440, height: 900 });

    /* 状态浮层：?scene=rejected 只显示同名的 */
    errors.length = 0;
    await page.goto(origin + "/原型/套件冒烟.html?scene=rejected", { waitUntil: "load" });
    await sleep(500);
    const s = await page.evaluate(() => {
      const vis = (sel) => { const el = document.querySelector(sel); const cs = getComputedStyle(el); const rc = el.getBoundingClientRect(); return cs.display !== "none" && rc.width > 0 && rc.height > 0; };
      return {
        on: Array.from(document.querySelectorAll("[data-state-on]")).map((e) => e.id),
        dlg: vis("#state-dlg"),
        dlgText: (document.querySelector("#state-dlg") || {}).textContent || "",
        banner: vis("#state-banner"),
        baseStill: vis(".x-shell__root") && document.querySelectorAll("#table tbody tr").length === 3,
        dlgTop: document.elementFromPoint(720, 450) ? document.elementFromPoint(720, 450).closest("x-dialog") !== null : false,
      };
    });
    check("?scene=rejected：同名的浮层加了 data-state-on 并显示，别的状态浮层不显示", s.on.join() === "state-dlg" && s.dlg && !s.banner, JSON.stringify(s));
    check("状态浮层盖在底页内容上（底页照常渲染，点中央落在弹窗上）", s.baseStill && s.dlgTop && s.dlgText.indexOf("已驳回") !== -1, JSON.stringify([s.baseStill, s.dlgTop]));
    await page.screenshot({ path: path.join(out, "套件冒烟-rejected.png"), fullPage: false });

    /* 状态提示条：?scene=warn 时它按新样式（固定顶部浮层）显示，弹窗不显示 */
    await page.goto(origin + "/原型/套件冒烟.html?scene=warn", { waitUntil: "load" });
    await sleep(500);
    const w = await page.evaluate(() => {
      const el = document.querySelector("#state-banner");
      const cs = getComputedStyle(el);
      const rc = el.getBoundingClientRect();
      const dlg = document.querySelector("#state-dlg");
      return {
        on: Array.from(document.querySelectorAll("[data-state-on]")).map((e) => e.id),
        pos: cs.position, disp: cs.display,
        rect: { l: rc.left, r: rc.right, t: rc.top, w: rc.width },
        vw: innerWidth, dlgShown: getComputedStyle(dlg).display !== "none",
      };
    });
    check("?scene=warn：状态提示条显示（固定顶部居中的浮层），弹窗不显示",
      w.on.join() === "state-banner" && w.pos === "fixed" && w.disp !== "none" &&
      Math.abs(w.rect.l - (w.vw - w.rect.r)) <= 1 && w.rect.t <= 20 && w.rect.w < w.vw - 40 && !w.dlgShown,
      JSON.stringify(w));
    await page.screenshot({ path: path.join(out, "套件冒烟-warn.png"), fullPage: false });

    /* 页面里没有的状态名：什么都不显示 */
    await page.goto(origin + "/原型/套件冒烟.html?scene=nope", { waitUntil: "load" });
    await sleep(300);
    check("?scene=页面里没有的名字：浮层都不显示", await page.evaluate(() => !document.querySelector("[data-state-on]")));

    /* closable：点了关闭钮整条隐藏（状态浮层的隐藏机制不碰它：它没写 data-state） */
    await page.click("#banner-close .x-banner__close");
    await sleep(200);
    check("x-banner closable：点关闭钮整条隐藏", await page.evaluate(() => { const el = document.querySelector("#banner-close"); return el.hidden === true && getComputedStyle(el).display === "none"; }));

    /* 手机档外壳 + x-nav */
    const mobilePage = `<!DOCTYPE html><html data-page-name="手机" data-page-size="390x844"><head><meta charset="utf-8"><link rel="stylesheet" href="组件/公共/令牌.css"><link rel="stylesheet" href="组件/公共/基础.css"><link rel="stylesheet" href="../资源/套件/套件.css"><script src="组件/公共/菜单.js"></script></head><body><x-shell size="mobile" active="首页"><x-nav title="购物车" data-note="nav"><button slot="right" class="btn btn--ghost btn--sm" id="edit">编辑</button></x-nav><x-card title="商品"><p>内容</p></x-card></x-shell><script src="组件/公共/图标.js"></script><script src="组件/公共/跳转.js"></script><script src="组件/公共/基础.js"></script><script src="../资源/套件/套件.js"></script></body></html>`;
    fs.writeFileSync(path.join(project, "原型/套件手机.html"), mobilePage, "utf8");
    await page.setViewportSize({ width: 390, height: 844 });
    errors.length = 0;
    await page.goto(origin + "/原型/套件手机.html", { waitUntil: "load" });
    await sleep(500);
    const m = await page.evaluate(() => {
      const side = document.querySelector(".x-shell__side");
      const back = document.querySelector(".x-nav i[data-icon]");
      return {
        sideHidden: getComputedStyle(side).display === "none",
        bodyPad: getComputedStyle(document.querySelector(".x-shell__body")).padding,
        bodyGap: getComputedStyle(document.querySelector(".x-shell__body")).gap,
        navCardGap: Math.round((document.querySelector("x-card").getBoundingClientRect().top - document.querySelector("x-nav").getBoundingClientRect().bottom) * 10) / 10,
        navTitle: (document.querySelector(".x-nav__title") || {}).textContent,
        backIcon: !!back && !!back.querySelector("svg"),
        rightBtn: document.querySelector(".x-nav__side:last-child #edit") !== null,
        overflow: document.documentElement.scrollWidth > 390,
      };
    });
    check("手机档外壳收起侧栏、内容区留白变小", m.sideHidden && m.bodyPad === "16px", JSON.stringify([m.sideHidden, m.bodyPad]));
    check("手机档外壳：内容区的块之间留 16px", m.bodyGap === "16px" && m.navCardGap === 16, JSON.stringify([m.bodyGap, m.navCardGap]));
    check("x-nav：标题、返回图标、right 插槽", m.navTitle === "购物车" && m.backIcon && m.rightBtn, JSON.stringify(m));
    check("手机页没有横向溢出，没有脚本报错", !m.overflow && errors.length === 0, JSON.stringify([m.overflow, errors]));
    await page.screenshot({ path: path.join(out, "套件手机.png"), fullPage: false });

    /* 外壳内容区的纵向节奏（试用反馈：页头、栅格、卡片直接叠放时贴在一起，没有间距）：
       直接放进内容区的块之间默认留 24px，不用再拿 x-col 包一层；开头的 hidden 提示条和数据块 <script>
       不算块——顶上不多出空白、第一块贴着内容区的留白；内容比内容区高时块不收缩，由内容区自己滚 */
    const rhythmPage = `<!DOCTYPE html><html data-page-name="间距" data-page-size="1440x420"><head><meta charset="utf-8"><link rel="stylesheet" href="组件/公共/令牌.css"><link rel="stylesheet" href="组件/公共/基础.css"><link rel="stylesheet" href="../资源/套件/套件.css"><script src="组件/公共/菜单.js"></script></head><body><x-shell active="首页"><script type="application/json" id="间距数据">{ "columns": [{ "title": "名称", "key": "name" }], "rows": [{ "name": "甲" }, { "name": "乙" }, { "name": "丙" }] }</script><x-banner id="rhythm-banner" hidden>提示</x-banner><x-page-head id="rhythm-head" title="间距"></x-page-head><x-grid id="rhythm-grid" cols="2" gap="4"><x-stat label="一" value="1"></x-stat><x-stat label="二" value="2"></x-stat></x-grid><x-card id="rhythm-card" title="卡片"><x-table src="#间距数据"></x-table></x-card></x-shell><script src="组件/公共/图标.js"></script><script src="组件/公共/跳转.js"></script><script src="组件/公共/基础.js"></script><script src="../资源/套件/套件.js"></script></body></html>`;
    fs.writeFileSync(path.join(project, "原型/套件间距.html"), rhythmPage, "utf8");
    await page.setViewportSize({ width: 1440, height: 420 });
    errors.length = 0;
    await page.goto(origin + "/原型/套件间距.html", { waitUntil: "load" });
    await sleep(500);
    const g = await page.evaluate(() => {
      const body = document.querySelector(".x-shell__body");
      const bs = getComputedStyle(body);
      /* 真正参与排版的块：默认插槽的内容留在 <slot> 里（display:contents），要穿透它数；
         display:none 的（hidden 提示条、数据块 script）和脱离文档流的浮层不算 */
      const rendered = (el) => { const cs = getComputedStyle(el); if (cs.display === "none") return []; if (cs.display === "contents") return Array.from(el.children).flatMap(rendered); return cs.position === "fixed" || cs.position === "absolute" ? [] : [el]; };
      const shown = Array.from(body.children).flatMap(rendered);
      const gaps = [];
      for (let i = 1; i < shown.length; i += 1) gaps.push(Math.round((shown[i].getBoundingClientRect().top - shown[i - 1].getBoundingClientRect().bottom) * 10) / 10);
      const bb = body.getBoundingClientRect(), head = document.querySelector("#rhythm-head").getBoundingClientRect(), card = document.querySelector("#rhythm-card").getBoundingClientRect();
      return { display: bs.display, gap: bs.gap, gaps, topGap: Math.round((head.top - bb.top - parseFloat(bs.paddingTop)) * 10) / 10,
        scrolls: body.scrollHeight > body.clientHeight, cardNotShrunk: card.bottom > bb.bottom - parseFloat(bs.paddingBottom) + 1,
        rows: document.querySelectorAll("#rhythm-card tbody tr").length, order: shown.map((el) => el.tagName.toLowerCase()) };
    });
    check("x-shell：内容区的块之间默认留 24px（页头 → 栅格 → 卡片，不用再拿 x-col 包）", g.display === "flex" && g.gap === "24px" && g.gaps.length === 2 && g.gaps.every((x) => x === 24), JSON.stringify(g));
    check("x-shell：开头的 hidden 提示条和数据块不算块——顶上不多出空白，中间的 hidden 块不多留一段", g.topGap === 0 && g.order[0] === "x-page-head" && g.gaps.every((x) => x === 24), JSON.stringify(g));
    check("x-shell：内容比内容区高时块不收缩——内容区自己滚，卡片里的表格照常出行", g.scrolls && g.cardNotShrunk && g.rows === 3, JSON.stringify(g));
    check("间距页没有脚本报错", errors.length === 0, errors.join(" | "));
    await page.screenshot({ path: path.join(out, "套件间距.png"), fullPage: false });
  } finally {
    await browser.close();
    server.close();
  }

  const failed = results.filter((x) => !x.ok);
  console.log("\n套件验收：" + results.length + " 项，失败 " + failed.length + "；截图在 " + out);
  process.exit(failed.length ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
