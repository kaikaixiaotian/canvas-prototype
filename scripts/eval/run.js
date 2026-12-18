/* agent 级评测入口：按需求用例给成品打分，出一份报告（设计见 references/eval.md）。
   评测脚本不跑 agent：agent 按用例里的「需求」做一遍（或者拿仓库里存的基线成品），这里只看产物打分。
   一条用例在报告里出几条结果：
     带 --project                        只给命令行给的项目打分（agent 成品）；
     起点是存量项目（起点.基线）          先出一条「改动前核对」：起点那份成品直接打分。它还没按需求改，不该得满分，
                                         得了满分说明这条用例分辨不出这次改动，尺子有问题；
     有做好的成品（基线 字段）            再出一条成品得分：成品铺在当前模板上（new 出空项目再盖上），跑 verify，按「验收」打分。
                                         改需求的用例的成品 = 起点成品 + 基线目录（只存改过的文件）；
     没有成品（基线 字段）的用例          报「待跑」并打印需求，等 agent 做完带 --project 来打分。
                                         起点是存量项目的也一样待跑：先铺一个起点项目（带夹具）交给它做。
   用例带「夹具」（scripts/eval/fixtures/ 下的目录名）时，铺完成品、跑 verify 之前把夹具目录原样拷进项目根
   （夹具里的相对路径就是项目里的路径），拷完跑一次同步让 笔记/笔记清单.js 生成出来；每个文件的 sha256
   记进报告（夹具文件），「笔记不变」验收项按它逐字节比。带 --session 时报告的往返里多列一项
   「读笔记的命令」（命令行调 prototype-cli notes 的次数和命令文本，只列出不判分）。
   报告：out/eval/<时间戳>/报告.json，最近一次的另存一份 out/eval/最新报告.json。
   退出码：0 = 没有比基线低、没有低于 --min、尺子没失灵；1 = 有一样不满足。
   用法：
     node scripts/eval/run.js                                   全部用例
     node scripts/eval/run.js --case E1                         只跑一条（可逗号分隔、可重复）
     node scripts/eval/run.js --project <项目根> --case E3 --session sess_… [--turn turn_…]
     可选：--min <百分比>（出分的用例里任一条低于它，退出码 1）
   --project 的项目根要在仓库、当前目录或系统临时目录之下；别处的项目，到它所在的目录去跑这条命令（--project .）。
   打分会在这个项目上跑 verify（会更新它的页面索引、构建/布局.js、快照/），所以给的是做完的项目，不是做到一半的。 */
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const cli = require("../prototype-cli.js");
const upgradeLib = require("../lib/upgrade.js");
const scoreLib = require("./lib/score.js");
const transcript = require("./lib/transcript.js");
const jsObject = require("../lib/js-object.js");
const pageTemplate = require("../lib/page-template.js");
const 目标 = require("../../assets/template/资源/目标解析.js");

const HERE = __dirname;
const REPO = path.join(HERE, "..", "..");
const CASES = path.join(HERE, "cases");
const BASELINE = path.join(HERE, "baseline");
const FIXTURES = path.join(HERE, "fixtures");
const OUT_HOME = path.join(REPO, "out", "eval");
const LATEST = "最新报告.json";

/* 看不出来的交给人和 agent 看图判断（报告里每条用例都带） */
const 人工检查 = [
  "总览图：流程框的摆放、连线绕不绕、箭头文字有没有压住卡片",
  "每张页面卡的快照：排版、留白、对齐，有没有空白页",
  "标注：色带里写的是不是产品说明（交互、UI 需求、业务规则），不是模板机制",
  "把按钮点一遍：跳转、分支状态和需求说的一致",
];

/* root 下的一个文件：相对路径拼成绝对路径，并校验没跑出 root */
function under(root, rel) {
  const base = path.resolve(root);
  const abs = path.resolve(base, rel);
  if (abs !== base && !abs.startsWith(base + path.sep)) throw new Error("路径跑出目录之外：" + rel);
  return abs;
}
function stamp() {
  const d = new Date(), p = (n) => String(n).padStart(2, "0");
  return "" + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + "-" + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds()) + "-" + process.pid;
}

/* ---------- 命令行 ---------- */

/* 命令行参数里只有 --project 是路径（见 projectRoot）；--case 只用来从 cases/ 的文件清单里挑，不拿参数拼路径 */
function parseArgs(argv) {
  const o = { cases: [], project: "", session: "", turn: "", min: 0 };
  const val = (flag) => {
    if (o.i + 1 >= argv.length) throw new Error(flag + " 后面要跟一个值");
    return String(argv[++o.i]).trim();
  };
  for (o.i = 0; o.i < argv.length; o.i += 1) {
    const a = argv[o.i];
    if (a === "--case") val(a).split(/[,，\s]+/).filter(Boolean).forEach((c) => o.cases.push(c));
    else if (a === "--project") o.project = val(a);
    else if (a === "--session") o.session = val(a);
    else if (a === "--turn") o.turn = val(a);
    else if (a === "--min") o.min = Number(val(a));
    else throw new Error("不认识的参数：" + a + "（用法见文件头注释）");
  }
  if (!(o.min >= 0 && o.min <= 100)) throw new Error("--min 要是 0～100 之间的数字");
  if (o.project && !o.cases.length) throw new Error("带 --project 时要用 --case 指定按哪条用例打分");
  return o;
}

/* --project 的项目根只收这三个目录之下的：仓库本身（out/、corpus/ 里的项目）、当前目录（在哪个目录跑命令就是哪个）、
   系统临时目录（agent 的草稿项目常建在这里）。先规范化、对允许目录，再确认是画布项目根 */
const ALLOWED = [REPO, process.cwd(), os.tmpdir()];
function projectRoot(arg) {
  const raw = String(arg || "").trim();
  if (!raw) throw new Error("--project 不能为空");
  const root = under(raw, ".");                      /* under 对 "." 只做规范化：相对路径按当前目录补全 */
  const ok = ALLOWED.some((b) => root === path.resolve(b) || root.startsWith(path.resolve(b) + path.sep));
  if (!ok) throw new Error("--project 要在仓库、当前目录或系统临时目录之下：" + raw + "（别处的项目，到它所在的目录去跑，写 --project .）");
  return scoreLib.checkProjectRoot(root);            /* 要有 index.html 和 页面清单.js */
}

/* cases/ 里的用例文件：{ 名字: 文件 }，名字是不带 .json 的文件名（如 E1-采购申请） */
function listCaseFiles() {
  const files = {};
  fs.readdirSync(CASES).filter((f) => f.endsWith(".json")).sort().forEach((f) => { files[f.slice(0, -5)] = path.join(CASES, f); });
  return files;
}
/* --case 写 E1 或 E1-采购申请 都认 */
function pickCases(files, wanted) {
  const names = Object.keys(files);
  const hit = (n, w) => n === w || n.indexOf(w + "-") === 0;
  const chosen = wanted.length ? names.filter((n) => wanted.some((w) => hit(n, w))) : names;
  wanted.forEach((w) => { if (!chosen.some((n) => hit(n, w))) throw new Error("没有这条用例：" + w + "（有：" + names.join("、") + "）"); });
  return chosen.map((n) => {
    const c = JSON.parse(fs.readFileSync(files[n], "utf8"));
    c.用例文件 = path.relative(REPO, files[n]).split(path.sep).join("/");
    return c;
  });
}

/* ---------- 铺项目、跑 verify ---------- */

function copyTree(src, dst, skip) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    if (e.name.startsWith(".") || (skip && skip(e.name))) continue;
    const s = under(src, e.name), d = under(dst, e.name);
    if (e.isDirectory()) copyTree(s, d, skip);
    else if (e.isFile()) fs.copyFileSync(s, d);
  }
}
/* 把存的成品铺在当前模板上，和 agent 开工时一样：先用 CLI 的 new 建一个空项目（示例页、示例笔记、示例路由都清掉），
   再依次盖上 layers 里的成品目录（改需求的用例：起点成品在前，改动过的文件在后）。
   成品是 2.2 存的，页面还是 .page.js：盖完依次跑 2 号、3 号迁移，和存量项目 upgrade 之后一样是 HTML、跳转写目标页名
   （渲染结果不变，见 test-migrate；3 号迁移见 test-flow-rules）；opts.迁移 === false 时不跑（转换前后对比的测试要留着 .page.js）。
   new 带的占位首页没被成品登记就删掉，不留一张画布不显示的页；new 带的默认外壳菜单指着它，成品没带 菜单.js 的换成指到成品第一页的一条
   （同 plan 给新项目的默认；留着就是死目标，2.3 体检按 page.data-go 报错）。
   模板示例页留下的 快照/、构建/ 不留着，verify 按这个项目重新生成。
   dest 得是还没建的目录：每次跑评测进一个新建的工作目录，不删旧的东西 */
async function materialize(layers, dest, opts) {
  const made = await cliJson(["new", dest, "--no-sync"]);
  if (made.thrown || made.code !== 0) {
    throw new Error("new 没建出项目：" + (made.thrown ? made.thrown.message : (made.err || made.out).trim()));
  }
  ["快照", "构建"].forEach((d) => fs.rmSync(under(dest, d), { recursive: true, force: true }));
  /* 成品自带清单时，new 带的占位首页用不上：先删掉，不留一张画布不显示的页
     （成品自己有 原型/首页.html 的，随后盖回来） */
  const brings = (rel) => layers.some((stored) => fs.existsSync(under(stored, rel)));
  if (brings("页面清单.js")) fs.rmSync(under(dest, "原型/首页.html"), { force: true });
  layers.forEach((stored) => {
    copyTree(stored, dest, (n) => n === "删除.txt");
    /* 这一层删掉的文件列在它根下的 删除.txt 里（一行一个相对路径）：盖文件盖不出「删除」 */
    const list = under(stored, "删除.txt");
    if (fs.existsSync(list)) {
      fs.readFileSync(list, "utf8").split(/\r?\n/).map((s) => s.trim()).filter(Boolean)
        .forEach((rel) => fs.rmSync(under(dest, rel), { force: true }));
    }
  });
  if (!opts || opts.迁移 !== false) {
    for (const id of [2, 3]) {
      const mig = require("../lib/migrations.js").MIGRATIONS.find((m) => m.id === id);
      if (mig) mig.执行(dest);
    }
  }
  /* 占位首页删了、成品也没带自己的 首页.html：new 带的默认菜单（只有「首页」一项）成了死目标。
     成品没带 菜单.js 的换成一条指到成品第一页，标题还是 new 写的那个 */
  if (!brings("原型/组件/公共/菜单.js") && !fs.existsSync(under(dest, "原型/首页.html"))) {
    const 清单 = jsObject.读取(fs.readFileSync(under(dest, "页面清单.js"), "utf8"), "画布清单");
    const 第一页 = 清单.ok && 清单.值 && 目标.页面表(清单.值)[0];
    if (第一页) {
      const 菜单 = jsObject.读取(fs.readFileSync(under(dest, "原型/组件/公共/菜单.js"), "utf8"), "外壳");
      fs.writeFileSync(under(dest, "原型/组件/公共/菜单.js"),
        pageTemplate.菜单文件(菜单.ok && 菜单.值 ? 菜单.值.title : "", [{ icon: "home", title: 第一页.名称 || 第一页.文件名, go: 第一页.文件名 }]));
    }
  }
}

/* 把用例点名的夹具（scripts/eval/fixtures/ 下的目录）原样拷进项目根：夹具里的相对路径就是项目里的路径
   （评审笔记 夹具带的是 笔记/<页面名>/*.md，铺的时候盖完成品、跑 verify 之前做）。
   拷贝走 copyTree（fs.copyFileSync，字节不变）；每个文件的 sha256 记进 rec.夹具文件（相对路径 → 哈希），
   「笔记不变」验收项拿它对项目现状逐字节比。拷完跑一次同步，让 笔记/笔记清单.js 生成出来——
   清单是同步生成的文件，不在逐字节范围里，它由「笔记在清单」验收项管。 */
async function injectFixture(root, name, rec) {
  const src = under(FIXTURES, name);
  if (!fs.existsSync(src) || !fs.statSync(src).isDirectory()) {
    throw new Error("没有这个夹具：scripts/eval/fixtures/" + name + "（夹具目录名要和用例里的「夹具」一致）");
  }
  copyTree(src, root);
  rec.夹具 = name;
  rec.夹具文件 = scoreLib.noteHashes(src);
  const sync = require("../lib/sync-core.js").syncIndex(root, {});
  if (sync.code !== 0) throw new Error("夹具注入后的同步没跑成：" + (sync.行 || []).join(" / "));
}

/* 在本进程里跑一条 CLI 命令，收走它的输出（--json 的结果在 console.log 里） */
async function cliJson(args) {
  const keep = { log: console.log, error: console.error };
  const got = { out: "", err: "" };
  console.log = (...a) => { got.out += a.join(" ") + "\n"; };
  console.error = (...a) => { got.err += a.join(" ") + "\n"; };
  let code = -1, thrown = null;
  try { code = await cli.main(args); } catch (err) { thrown = err; } finally { console.log = keep.log; console.error = keep.error; }
  return { code, thrown, out: got.out, err: got.err };
}
/* 输出里最后一个以 { 开始、能解析成 JSON 的那段（--json 的汇总之前可能还有别的输出行） */
function lastJson(text) {
  const s = String(text || "");
  for (let i = s.length - 1; i >= 0; i -= 1) {
    if (s[i] !== "{") continue;
    try { return JSON.parse(s.slice(i)); } catch (err) { /* 不是从这儿开始的，往前找 */ }
  }
  return null;
}

/* 跑一遍 verify 和体检，合成一份和 verify --json 同形的汇总（体检那一步换成体检的结果）。
   分开跑而不是直接 verify --json：体检不过时 verify 在体检那步就停了，构建、快照都不跑，其余各项就没法看。
   这里 verify 用 --no-lint 先把产物做出来（同步索引也在里面），再对做完的项目体检，把结果填回那一步——
   体检放在后面，量的是 agent 交付时的状态：索引刚同步过，不会因为索引旧报一堆警告 */
async function measure(root) {
  const ver = await cliJson(["verify", root, "--no-lint", "--json"]);
  const summary = lastJson(ver.out);
  if (ver.thrown || !summary || !Array.isArray(summary.steps)) {
    throw new Error("verify 没跑出 --json 汇总：" + (ver.thrown ? ver.thrown.message : (ver.err || ver.out).trim().split(/\r?\n/).slice(-6).join(" / ")));
  }
  const lint = cli.lintReport(root);
  const step = { name: "体检", ok: lint.ok, skipped: false, 原因: "", 汇总: lint.汇总, 问题: lint.问题 };
  const i = summary.steps.findIndex((s) => s.name === "体检");
  if (i === -1) summary.steps.unshift(step); else summary.steps[i] = step;
  summary.ok = summary.ok === true && lint.ok;
  return { summary };
}

/* ---------- 一条用例 ---------- */

/* 一条用例涉及的成品。成品 = 用例.基线 那份；起点是存量项目的，成品 = 起点那份 + 用例.基线（只存改过的文件），依次盖上 */
function layersOf(c) {
  const start = c.起点 && c.起点.类型 === "存量项目" && c.起点.基线 ? c.起点.基线 : "";
  if (c.基线) return { start, product: start ? [start, c.基线] : [c.基线] };
  return { start, product: null };
}
const pct = (r) => (r.总分 ? Math.round((r.得分 / r.总分) * 100) : 0);

/* 铺好 layers 这几份成品。同一个组合（含同一种夹具）只铺一次、verify 只跑一遍
   （E1 的成品 E1 自己和 E3 / E5 的改动前核对共用；E6 的带夹具组合另铺一份） */
async function projectFor(ctx, layers, fixture) {
  const key = layers.join("+") + (fixture ? "+" + fixture : "");
  if (!ctx.projects[key]) {
    const root = under(ctx.work, key);
    await materialize(layers.map((n) => under(BASELINE, n)), root);
    const rec = { root, measured: null, 夹具: "", 夹具文件: null };
    if (fixture) await injectFixture(root, fixture, rec);
    ctx.projects[key] = rec;
  }
  return ctx.projects[key];
}

/* 一个项目按「验收」打分，结果写进 r。mode：agent 成品（命令行给的项目）/ 基线成品 / 起点成品（改动前核对）。
   shared 是铺出来的项目记录（改动前核对和成品共用一份度量）；--project 的项目没有记录，
   夹具哈希从夹具目录现算（注入是逐字节拷贝，两边一样） */
async function scoreIt(r, c, mode, proj, shared) {
  r.模式 = mode;
  r.项目 = proj;
  const 夹具哈希 = shared ? shared.夹具文件 : (c.夹具 ? scoreLib.noteHashes(under(FIXTURES, c.夹具)) : null);
  if (c.夹具) {
    if (!夹具哈希) throw new Error("没有这个夹具：scripts/eval/fixtures/" + c.夹具);
    r.夹具 = c.夹具;
    r.夹具文件 = 夹具哈希;
  }
  if (shared && shared.measured) r.度量 = shared.measured;
  else {
    r.度量 = await measure(proj);
    if (shared) shared.measured = r.度量;
  }
  const m = r.度量;
  const lint = m.summary.steps.find((s) => s.name === "体检");
  r.verify = {
    ok: m.summary.ok, ms: m.summary.ms,
    步骤: m.summary.steps.map((s) => ({ 步骤: s.name, 通过: s.ok === true, 跳过: !!s.skipped, 原因: s.原因 || "", ms: s.ms })),
    体检: lint ? lint.汇总 : null,
    出图: m.summary.render ? { 画布图: m.summary.render.画布图, 新截: m.summary.render.新截, 缺快照: m.summary.render.缺快照 } : null,
  };
  const sc = scoreLib.scoreProject(proj, m.summary, c.验收 || {}, 夹具哈希);
  r.得分 = sc.通过;
  r.总分 = sc.总数;
  r.百分比 = pct(r);
  r.明细 = sc.明细;
  const images = scoreLib.listImages(proj);
  r.待看图 = {
    总览图: images.总览图,
    疑似空白: images.疑似空白,
    缺快照: images.缺快照,
    快照: images.快照.map((s) => ({ 卡: s.卡, 文件: s.文件 })),
  };
  /* 用例在 参考.人工检查 里补的条目接在固定的四条后面（E7：对话里是否逐条汇报了笔记的要求和改法） */
  r.人工检查 = 人工检查.concat((c.参考 && c.参考.人工检查) || []);
  if (mode === "起点成品") {
    r.尺子 = r.得分 === r.总分 ? "失灵：还没按需求改就得了满分，这条用例分辨不出这次改动" : "分得出：改动前 " + r.得分 + "/" + r.总分;
  }
  const ref = c.参考 || {};
  if (mode !== "起点成品" && typeof ref.基线得分 === "number") {
    r.基线得分 = ref.基线得分;
    r.和基线比 = r.得分 < ref.基线得分 ? "比基线低 " + r.得分 + " < " + ref.基线得分 : (r.得分 === ref.基线得分 ? "和基线相同" : "比基线高 " + r.得分 + " > " + ref.基线得分);
  }
}

/* 一条用例 → 报告里的几条结果：
     带了 --project：只给这个项目打分；
     有做好的成品：起点是存量项目的先出一条「改动前核对」（起点成品直接打分，不该得满分），再出一条成品得分；
     没有成品（基线 字段）：报「待跑」——起点是存量项目的也是待跑（先铺起点项目带夹具交给它做） */
async function runCase(c, opts, ctx) {
  const base = { 名称: c.名称, 需求: c.需求, 用例文件: c.用例文件 };
  const L = layersOf(c);
  if (opts.project) {
    const r = Object.assign({ 编号: c.编号 }, base, { 来源: "命令行给的项目" });
    await scoreIt(r, c, "agent 成品", opts.project, null);
    return [r];
  }
  if (!L.product) {
    return [Object.assign({ 编号: c.编号 }, base, {
      模式: "待跑",
      跳过原因: (L.start
        ? "这条用例还没有成品。评测脚本不跑 agent：先铺一个起点项目（起点成品 " + L.start + (c.夹具 ? " + 夹具「" + c.夹具 + "」" : "") + "），"
          + "开一个新会话，把下面的需求连同项目根交给它按 SKILL.md 做一遍，再带 --project <项目根>（有会话编号再带 --session）跑一次。"
        : "这条用例还没有成品。评测脚本不跑 agent：开一个新会话，把下面的需求交给它按 SKILL.md 做一遍，再带 --project <项目根>（有会话编号再带 --session）跑一次。"),
    })];
  }
  const out = [];
  if (L.start) {
    const shared = await projectFor(ctx, [L.start], c.夹具);
    const r = Object.assign({ 编号: c.编号 }, base, { 来源: "起点成品（" + L.start + "，还没按需求改）铺在当前模板上" + (c.夹具 ? "，注入夹具（" + c.夹具 + "）" : "") });
    await scoreIt(r, c, "起点成品", shared.root, shared);
    out.push(r);
  }
  const shared = await projectFor(ctx, L.product, c.夹具);
  const r = Object.assign({ 编号: c.编号 }, base, { 来源: (L.product.length > 1
    ? "起点成品（" + L.product[0] + "）盖上改动过的文件（" + L.product[1] + "）"
    : "基线成品（" + L.product[0] + "）铺在当前模板上") + (c.夹具 ? "，注入夹具（" + c.夹具 + "）" : "") });
  await scoreIt(r, c, "基线成品", shared.root, shared);
  out.push(r);
  return out;
}

/* ---------- 报告 ---------- */

function printReport(rep) {
  const say = (s) => console.log(s);
  say("评测（技能 " + rep.技能版本 + "）  报告：" + rep.报告文件);
  rep.用例.forEach((r) => {
    const head = r.模式 === "待跑" || r.模式 === "出错" ? "—" : r.得分 + "/" + r.总分;
    say("");
    say((r.模式 === "起点成品" ? r.编号 + "（改动前核对）" : r.编号) + "  " + r.名称 + "  " + head + (r.和基线比 ? "  " + r.和基线比 : "") + (r.尺子 ? "  " + r.尺子 : ""));
    say("    来源：" + (r.跳过原因 || r.错误 || r.来源) + (r.项目 ? "\n    项目：" + r.项目 : ""));
    if (r.夹具) say("    夹具：" + r.夹具 + "，" + Object.keys(r.夹具文件 || {}).length + " 个文件（哈希见报告里的 夹具文件）");
    if (r.模式 === "待跑") { say("    需求：" + r.需求); return; }
    if (r.模式 === "出错") return;
    (r.明细 || []).forEach((d) => say("    " + (d.通过 ? "✔ " : "✘ ") + d.项 + (d.说明 && !d.通过 ? "  —— " + d.说明 : "")));
    const v = r.verify || {};
    say("    verify：" + (v.ok ? "通过" : "未通过") + "，" + v.ms + "ms；体检 " + (v.体检 ? "错误 " + v.体检.错误 + "、警告 " + v.体检.警告 : "没跑出结果"));
    const g = r.待看图 || {};
    say("    先看图：" + (g.总览图 || "没有总览图") + "；快照 " + (g.快照 || []).length + " 张" +
      (g.疑似空白 && g.疑似空白.length ? "，疑似空白：" + g.疑似空白.join("、") : "") + (g.缺快照 && g.缺快照.length ? "，缺快照：" + g.缺快照.join("、") : ""));
  });
  if (rep.往返) {
    const t = rep.往返;
    say("");
    if (t.错误) say("往返：会话记录读不了：" + t.错误);
    else {
      say("往返（" + t.会话 + (t.轮 ? " 的 " + t.轮 : "") + "）：模型调用 " + t.模型调用 + "，工具调用 " + t.工具调用 + "（" +
        Object.keys(t.按工具).map((k) => k + " " + t.按工具[k]).join("、") + "），读文件和查目录 " + t.读文件和查目录 +
        "；token 合计 " + t.token合计.toLocaleString("en-US") + "（输入 " + t.token.输入.toLocaleString("en-US") + "，其中缓存读 " +
        t.token.缓存读.toLocaleString("en-US") + "，输出 " + t.token.输出.toLocaleString("en-US") + "）");
      const notesCmd = t.读笔记的命令 || { 次数: 0, 命令: [] };
      say("    读笔记的命令 " + notesCmd.次数 + " 次（prototype-cli notes，只列出不判分）" +
        notesCmd.命令.map((cmd) => "\n      $ " + cmd).join(""));
      say("    口径：" + t.口径);
    }
  }
  say("");
  say(rep.结论);
}

async function main(argv) {
  const opts = parseArgs(argv || []);
  if (opts.project) opts.project = projectRoot(opts.project);
  const cases = pickCases(listCaseFiles(), opts.cases);
  /* 报告进一个按时间命名的新目录；铺出来的项目放它下面一个新建的工作目录里（不删旧的东西） */
  const dir = under(OUT_HOME, stamp());
  fs.mkdirSync(dir, { recursive: true });
  const ctx = { work: fs.mkdtempSync(under(dir, "项目-")), projects: {} };
  const results = [];
  /* 一条用例出错不拖垮整份报告：记下错误接着跑下一条 */
  for (const c of cases) {
    try { (await runCase(c, opts, ctx)).forEach((r) => results.push(r)); }
    catch (err) { results.push({ 编号: c.编号, 名称: c.名称, 需求: c.需求, 用例文件: c.用例文件, 模式: "出错", 错误: String((err && err.message) || err) }); }
  }
  const rep = { 时间: new Date().toISOString(), 技能版本: upgradeLib.skillVersion(), 报告目录: dir, 用例: results };
  if (opts.session) {
    try { rep.往返 = await transcript.metrics(opts.session, { 轮: opts.turn }); }
    catch (err) { rep.往返 = { 错误: String((err && err.message) || err) }; }
  }
  const bad = [];
  results.forEach((r) => {
    if (r.模式 === "出错") bad.push(r.编号 + " 跑出错：" + r.错误);
    if (r.和基线比 && r.和基线比.indexOf("比基线低") === 0) bad.push(r.编号 + " " + r.和基线比);
    if ((r.模式 === "agent 成品" || r.模式 === "基线成品") && r.百分比 < opts.min) bad.push(r.编号 + " " + r.百分比 + "% 低于 --min " + opts.min);
    if (r.尺子 && r.尺子.indexOf("失灵") === 0) bad.push(r.编号 + " 尺子" + r.尺子);
  });
  if (rep.往返 && rep.往返.错误) bad.push("会话记录读不了：" + rep.往返.错误);
  const scored = results.filter((r) => r.模式 === "agent 成品" || r.模式 === "基线成品").length;
  const pending = results.filter((r) => r.模式 === "待跑").length;
  rep.结论 = bad.length ? "不通过：" + bad.join("；") : "通过：" + scored + " 条出分，" +
    (results.length - scored - pending) + " 条改动前核对（尺子分得出）" + (pending ? "，" + pending + " 条待跑" : "") + "；没有比基线低的";
  const text = JSON.stringify(rep, null, 2) + "\n";
  const file = under(dir, "报告.json");
  fs.writeFileSync(file, text);
  fs.writeFileSync(under(OUT_HOME, LATEST), text);
  rep.报告文件 = path.relative(REPO, file).split(path.sep).join("/");
  printReport(rep);
  return bad.length ? 1 : 0;
}

module.exports = { main, measure, materialize, injectFixture, parseArgs, projectRoot };
if (require.main === module) main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (err) => { console.error("评测失败：" + (err && err.message || err)); process.exitCode = 1; });
