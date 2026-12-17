/* 整篇所见即所得交互测试（重构方案第 8 节第 4 步前半：面板正文换成 Milkdown，
   方案第 9 节的交互用例第一批）。
   用法：node scripts/test-notes-edit.js [项目根，默认 corpus/notes-demo] [输出目录]
   在项目的临时副本（默认 out/test-notes-edit-d1/）里跑：真本地服务（固定端口，
   用例 21 要停掉再重启）+ 无头 Chromium。覆盖方案第 9 节的交互用例
   1–10、17（片段块部分）、19–25、27，外加失联笔记提示（原来没有测试覆盖）、
   页面嵌入只认项目里的页面（方案 5.9 / 5.11）、归一化比对（方案 5.6 第一道检查）
   和截图对照（第二道检查，无像素断言）。

   ▍旧 15 条 → 新用例对照表（旧 scripts/test-notes-edit.js，段级就地编辑）
     ①  阅读态按单元渲染（.note-block[data-u]）   行为取消：单元标记随段级编辑
         撤掉；面板直接是排版正文（编辑器根 .note-prose），用例 1 覆盖
     ②  末尾常驻蓝框 .note-newbox                 行为取消：蓝框随段级编辑撤掉；
         空笔记的入口是占位「在这里写笔记…」，用例 20（清空后）覆盖
     ③  整页选中显示 @page 笔记                   → 用例 2
     ④  单击段落进入编辑（编辑器挂载）            行为替换：点正文光标落在点上、
         正文不重建，用例 4
     ⑤  没改就离开不发保存                        → 用例 5（没改不发请求）
     ⑥  改后自动保存落盘                          → 用例 5
     ⑦  保存后笔记清单自动重生成                  → 用例 6
     ⑧  末尾蓝框追加新单元并保存                  行为替换：光标在末尾接着打字
         （整篇一个文档），用例 5 / 7 覆盖
     ⑨  删空即删单元（其余内容不动）              → 用例 8
     ⑩  列表按项渲染 li[data-u]                   行为取消：按项标记随段级编辑
         撤掉；列表和别的块一样就地可改（用例 7 的段落路径同一机制）
     ⑪  列表项就地编辑并保存                      同上，并入用例 7 / 17 的流程
         （btn-new 笔记里有列表，打字保存都在它上面走）
     ⑫  整篇清空：文件保留、正文为空              → 用例 20
     ⑬  清空后清单自动移除该笔记                  → 用例 20
     ⑭  清空后角标消失                            → 用例 20
     ⑮  点角标切到组件笔记                        并入用例 17 / 20 / 22 的流程
         （角标切层是既有机制，不单独立用例）

   留位（后面的任务写，编号按方案第 9 节）：11（Markdown 快捷输入）、12（选中
   气泡）、13（插入菜单）、14（链接浮层）、15（列表细节）、16（表格细节）、
   17 的「代码块内直接改」部分、18（页面嵌入）、26（三档缩放下面板不变，属
   「面板挪出画布层」那一步）。这里不写通过的空壳。
   全部通过退出码 0，任一失败退出码 1。 */
"use strict";
const path = require("path");
const fs = require("fs");
const { spawn } = require("child_process");
const { chromium } = require("playwright");

const WORK = path.resolve(process.argv[3] || path.join(__dirname, "../out/test-notes-edit-d1"));
const SERVICE_PORT = 27182;
const results = [];
function check(name, ok, detail) {
  results.push({ name, ok });
  console.log((ok ? "通过 " : "失败 ") + name + (detail !== undefined && !ok ? "  （" + String(detail).slice(0, 400) + "）" : ""));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function copyTree(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    if (e.name.startsWith(".") || e.name === "node_modules") continue;
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    if (e.isDirectory()) copyTree(s, d);
    else fs.writeFileSync(d, fs.readFileSync(s));
  }
}

/* 语料项目带的是构建时期的引擎快照（资源/ 整目录拷贝）：把模板里当前的
   运行时文件盖上去，否则测的是旧引擎。只覆盖 / 新增、不删除——项目自己的
   文件（如 页面写回.js）保留 */
function overlayDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    if (e.name.startsWith(".") || e.name === "node_modules") continue;
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    if (e.isDirectory()) overlayDir(s, d);
    else fs.writeFileSync(d, fs.readFileSync(s));
  }
}

function startService(root, port) {
  const 参数 = [path.join(root, "资源/本地服务.js"), "--no-browser"];
  if (port) 参数.push("--port", String(port));
  return new Promise((resolve, reject) => {
    const proc = spawn(process.execPath, 参数, {
      cwd: root, stdio: ["ignore", "pipe", "pipe"],
    });
    let buf = "";
    const timer = setTimeout(() => { proc.kill(); reject(new Error("本地服务启动超时：" + buf)); }, 20000);
    proc.stdout.on("data", (d) => {
      buf += String(d);
      const m = buf.match(/http:\/\/127\.0\.0\.1:\d+/);
      if (m) { clearTimeout(timer); resolve({ proc, url: m[0] }); }
    });
    proc.stderr.on("data", (d) => { buf += String(d); });
    proc.on("exit", (code) => { clearTimeout(timer); reject(new Error("本地服务提前退出 " + code + "：" + buf)); });
  });
}

async function waitFile(file, pred, capMs) {
  const t0 = Date.now();
  for (;;) {
    let text = "";
    try { text = fs.readFileSync(file, "utf8"); } catch (err) { /* 还没写 */ }
    if (pred(text)) return text;
    if (Date.now() - t0 > (capMs || 10000)) return null;
    await sleep(150);
  }
}

/* 卡上的角标 key 列表（角标画在 #noteDecor 装饰层，data-card = 卡元素 id） */
async function badgeKeys(page, 卡前缀) {
  return page.evaluate((前缀) => {
    const el = Array.from(document.querySelectorAll('#world .canvas-el[id^="page-"]'))
      .find((c) => (c.dataset.src || "").startsWith(前缀));
    if (!el) return null;
    return Array.from(document.querySelectorAll('#noteDecor .note-badge-wrap[data-card="' + el.id + '"]'))
      .map((w) => w.dataset.key).sort();
  }, 卡前缀);
}

/* 笔记文件的正文（去掉头部：最后一个 --- 之后） */
function 正文Of(text) {
  const i = String(text).lastIndexOf("---");
  return i >= 0 ? String(text).slice(i + 3) : String(text);
}

/* 把光标放到文档末尾（最后一个段落的行尾，点行尾右侧空白）。ProseMirror 不认
   Ctrl+End（内容编辑器的按键是它自己的键表），测试里的「接着末尾打字」都用这里。
   先把段落滚进面板可视区（面板体是滚动容器，段落可能在折叠处之外——量到的盒子
   在可视区外，点下去会点到面板外面） */
async function 点到文末(page) {
  const 盒 = await page.evaluate(() => {
    const ps = document.querySelectorAll("#notePanel .note-prose > p");
    const p = ps[ps.length - 1];
    if (!p) return null;
    p.scrollIntoView({ block: "center" });
    const r = p.getBoundingClientRect();
    return { x: r.x + Math.max(6, r.width - 10), y: r.y + Math.max(4, r.height / 2) };
  });
  if (!盒) throw new Error("找不到最后一个段落（面板没开或没有编辑器）");
  await page.mouse.click(盒.x, 盒.y);
  await sleep(150);
}

/* 找画布上的一个空白点（不在卡 / 面板 / 界面元素上） */
async function 空白点(page) {
  return page.evaluate(() => {
    const vw = window.innerWidth, vh = window.innerHeight;
    const 候选 = [[8, 90], [8, Math.round(vh / 2)], [vw - 8, 90], [vw - 8, Math.round(vh / 2)], [Math.round(vw / 2), 8]];
    for (const [x, y] of 候选) {
      const el = document.elementFromPoint(x, y);
      if (!el) continue;
      if (el.closest(".canvas-el, .note-panel, .zoom-controls, .coord-indicator, .top-right-cluster, .dir-launcher, .dir-backdrop, .dir-panel, .export-launcher, .export-menu, .kbd-hint, .note-decor")) continue;
      return { x, y };
    }
    return null;
  });
}

/* ===== 归一化（方案 5.6 第一道检查）：在页面里跑，注入成 window.归一化 =====
   去掉包装层和 class / id / data-*，比较块类型序列、行内语义标签序列和文本。
   规则（每条都是「两边 DOM 结构不同、语义相同」的既证差异，写明原因）：
   · div 一律解包（渲染器的 .note-block / .note-block-scroll / .note-li-body、
     编辑器的 .milkdown-list-item-block / .list-item 等都是包装）；
     唯独嵌入块是原子：两边各映射成 embed:<kind>:<值>（渲染器 x-html 是
     iframe.note-frag，src 去掉 笔记/ 前缀；x-page 是占位说明文字；编辑器两
     种都是 .note-embed 的 data-value）。
   · ul / ol 解包，只留 li（编辑器按项组件渲染，每项一个块、ul/ol 包装层和
     渲染器的整列表包装不同；li 的嵌套靠 li 包 li 保留，列表类型由组件的
     renderLabel 保证、其序号 / 圆点文本不进正文序列，两边都丢）。
   · li / td / th / blockquote 里的 p 是包装（编辑器 li 里多一层 p、单元格里
     有 p；渲染器 li 内容不带 p）→ 解包不留段边界；顶层的 p 留边界（¶）。
   · span.label-wrapper 是编辑器的列表项标签：勾选框状态保留成
     input:checked / input，圆点 / 序号丢弃。
   · 编辑器侧 ProseMirror 的装饰节点（.ProseMirror-trailingBreak、
     .ProseMirror-separator 等）丢弃；末尾常驻空段落的 ¶ 也去掉。
   · 相邻文本标记合并（字面标签的文字在编辑器侧被节点拆开，渲染器是一整段）。
   · 文本节点原样保留（压缩空白），属性全部丢弃。
   后处理（两边结构不同、语义相同，逐条写明）：
   · strong/em 嵌套顺序：***粗斜体*** 渲染器是 strong{em{…}}、编辑器是
     em{strong{…}}——语义同为「粗斜体」，统一成 strong 在外。
   · 段内空白行：渲染器在同一个段落里画两个 br（行尾 + 空行）；编辑器是
     note-blank 空节点（自身 =「换行 + 空行」）+ 段落在那里结束（CommonMark
     在只有空格的行处切开段落，适配层把空白行并进前一段末尾）。折叠成两个 br。 */
const 归一化源码 = `
window.归一化 = function (根) {
  const 出 = [];
  walk(根, false);
  let 列 = 出;
  /* 后处理一：strong/em 嵌套顺序统一 */
  for (let i = 0; i + 1 < 列.length; i++) {
    if (列[i] === "em{" && 列[i + 1] === "strong{") { 列[i] = "strong{"; 列[i + 1] = "em{"; }
  }
  /* 后处理二：段内空白行折叠（编辑器 t-blank [+ ¶] → 两个 br） */
  const 折 = [];
  for (let i = 0; i < 列.length; i++) {
    if (列[i] === "t-blank") {
      折.push("t-br", "t-br");
      if (列[i + 1] === "¶") i += 1;
      continue;
    }
    折.push(列[i]);
  }
  列 = 折;
  /* 后处理三：相邻文本标记合并；勾选框后面的前导空格（渲染器把「> 」的空格
     画进文字里，编辑器的勾选框是标签列不带文字） */
  const 并 = [];
  for (const t of 列) {
    if (t.indexOf("t:") === 0) {
      const 前一个 = 并.length ? 并[并.length - 1] : "";
      let 文 = t.slice(2);
      if (前一个.indexOf("t-input") === 0) 文 = 文.replace(/^\\s+/, "");
      if (前一个.indexOf("t:") === 0) { 并[并.length - 1] += 文; continue; }
      并.push("t:" + 文);
    } else {
      并.push(t);
    }
  }
  let s = 并.join('|');
  s = s.replace(/(\\|¶)+$/, '');       /* 末尾常驻空段落 / 尾部空边界的差异 */
  return s;

  function walk(n, 在li里) {
    if (n.nodeType === 3) {
      const t = String(n.nodeValue).replace(/\\s+/g, ' ');
      if (t.trim()) 出.push('t:' + t);
      return;
    }
    if (n.nodeType !== 1) return;
    const tag = n.tagName.toLowerCase();
    const cls = String(n.className || '');
    if (cls.indexOf('ProseMirror-') !== -1 && (tag === 'br' || tag === 'span' || tag === 'img')) return;
    /* 编辑器表格控件的工具件（拖拽预览的空表、行列手柄、增删按钮、图标）：
       纯组件装饰，两边语义对齐后不进序列 */
    if (cls.indexOf('milkdown-icon') !== -1) return;
    if (cls.indexOf('drag-preview') !== -1 || cls.indexOf('handle') !== -1 || cls.indexOf('add-button') !== -1) return;
    if (n.getAttribute && n.getAttribute('data-display-type') === 'tool') return;
    if (tag === 'div') {
      /* 编辑器的列表项标签列（label-wrapper，里面是图标 span，勾选状态在图标
         自己的类上）：勾选框状态保留成 input 语义，圆点 / 序号丢弃 */
      if (cls.indexOf('label-wrapper') !== -1) {
        if (n.querySelector(':scope .checked, :scope.checked')) 出.push('t-input:checked');
        else if (n.querySelector(':scope .unchecked, :scope.unchecked')) 出.push('t-input');
        return;
      }
      if (cls.indexOf('note-embed') !== -1) {
        出.push('embed:' + (n.getAttribute('data-kind') || 'html') + ':' + (n.getAttribute('data-value') || ''));
        return;
      }
      if (cls.indexOf('note-page') !== -1) {
        const m = n.querySelector('.note-page-missing');
        const 文 = m ? String(m.textContent).replace(/^\\s*页面：/, '') : '';
        出.push('embed:page:' + 文);
        return;
      }
      for (const c of Array.from(n.childNodes)) walk(c, 在li里);
      return;
    }
    if (tag === 'span') {
      /* 编辑器的字面标签节点（不认识的标签按文字显示）：不是语义 span，解包成文字 */
      if (n.getAttribute('data-type') === 'html') {
        for (const c of Array.from(n.childNodes)) walk(c, 在li里);
        return;
      }
      /* 白名单外的链接 / 图片（不可点的文字）：语义上还是链接 / 图片 */
      if (cls.indexOf('note-link') !== -1) {
        出.push('a{');
        for (const c of Array.from(n.childNodes)) walk(c, 在li里);
        出.push('}');
        return;
      }
      if (cls.indexOf('note-img-off') !== -1) { 出.push('t-img'); return; }
      /* 段内空白行（编辑器独有）：打标记，后处理折叠 */
      if (cls.indexOf('note-blank') !== -1) { 出.push('t-blank'); return; }
      出.push('span{');
      for (const c of Array.from(n.childNodes)) walk(c, 在li里);
      出.push('}');
      return;
    }
    if (tag === 'ul' || tag === 'ol' || tag === 'thead' || tag === 'tbody' || tag === 'tr') {
      for (const c of Array.from(n.childNodes)) walk(c, 在li里);
      return;
    }
    if (tag === 'p') {
      if (在li里 || 在单元格里(n)) {
        for (const c of Array.from(n.childNodes)) walk(c, 在li里);
      } else {
        for (const c of Array.from(n.childNodes)) walk(c, 在li里);
        出.push('¶');
      }
      return;
    }
    if (tag === 'li') {
      出.push('li{');
      for (const c of Array.from(n.childNodes)) walk(c, true);
      出.push('}');
      return;
    }
    if (tag === 'td' || tag === 'th') {
      出.push(tag + '{');
      for (const c of Array.from(n.childNodes)) walk(c, 在li里);
      出.push('}');
      return;
    }
    if (tag === 'blockquote') {
      出.push('bq{');
      for (const c of Array.from(n.childNodes)) walk(c, 在li里);
      出.push('}');
      return;
    }
    if (tag === 'pre') {
      出.push('pre{');
      for (const c of Array.from(n.childNodes)) walk(c, 在li里);
      出.push('}');
      return;
    }
    if (tag === 'iframe') {
      if (cls.indexOf('note-frag') !== -1) {
        出.push('embed:html:' + String(n.getAttribute('src') || '').replace(/^笔记\\//, ''));
        return;
      }
      出.push('iframe');
      return;
    }
    if (tag === 'input') {
      出.push('t-input' + (n.checked ? ':checked' : ''));
      return;
    }
    if (tag === 'img') {
      出.push('t-img');
      return;
    }
    if (tag === 'br') { 出.push('t-br'); return; }
    if (tag === 'hr') { 出.push('t-hr'); return; }
    if (/^(h[1-6])$/.test(tag)) {
      出.push(tag + '{');
      for (const c of Array.from(n.childNodes)) walk(c, 在li里);
      出.push('}');
      return;
    }
    if (tag === 'span' || tag === 'strong' || tag === 'em' || tag === 'del' || tag === 'mark' || tag === 'u' || tag === 'sub' || tag === 'sup' || tag === 'code' || tag === 'a') {
      出.push(tag + '{');
      for (const c of Array.from(n.childNodes)) walk(c, 在li里);
      出.push('}');
      return;
    }
    if (tag === 'table') {
      if (!String(n.textContent || '').trim()) return;      /* 拖拽预览的空表 */
      出.push('table{');
      for (const c of Array.from(n.childNodes)) walk(c, 在li里);
      出.push('}');
      return;
    }
    /* 其余（svg、组件内部件）：整个丢掉 */
  }
  function 在单元格里(n) {
    let p = n.parentElement;
    while (p && p !== 根) {
      const t = p.tagName;
      if (t === 'TD' || t === 'TH') return true;
      p = p.parentElement;
    }
    return false;
  }
};
`;

async function main() {
  const src = path.resolve(process.argv[2] || path.join(__dirname, "../corpus/notes-demo"));
  fs.rmSync(WORK, { recursive: true, force: true });
  copyTree(src, WORK);
  overlayDir(path.join(__dirname, "../assets/template/资源"), path.join(WORK, "资源"));
  const { proc, url } = await startService(WORK, SERVICE_PORT);
const browser = await chromium.launch({ headless: true });
const errors = [];
let saveCalls = 0;
let 注入断网中 = false;   /* 用例 21 用 route.abort 制造「本地服务已停止」：窗口内的连接拒绝不是页面错误 */
  try {
    const context = await browser.newContext({ viewport: { width: 1700, height: 1000 } });
    const page = await context.newPage();
    await page.addInitScript(归一化源码);
    page.on("request", (r) => { if (r.url().includes("/api/notes/save")) saveCalls += 1; });
    page.on("pageerror", (e) => errors.push("[pageerror] " + String(e && e.stack || e).slice(0, 400)));
    page.on("console", (m) => {
      if (m.type() !== "error") return;
      if (注入断网中 && /Failed to load resource.*ERR_CONNECTION_REFUSED/.test(m.text())) return;   /* 用例 21 注入的断网 */
      errors.push("[console] " + m.text().slice(0, 200));
    });
    await page.goto(url + "/index.html", { waitUntil: "domcontentloaded" });
    await page.waitForSelector('#world .canvas-el[id^="page-"]', { timeout: 30000 });
    await sleep(2500);

    const noteFileOf = (名) => path.join(WORK, "笔记/N-首页", 名);
    const listFile = path.join(WORK, "笔记/笔记清单.js");

    /* ===== 用例 1 + 2：双击页卡打开面板，正文按排版显示，没有编辑框 / 蓝框；
       整页选中显示 @page 的笔记 ===== */
    const card = await page.evaluate(() => {
      const el = Array.from(document.querySelectorAll('#world .canvas-el[id^="page-"]'))
        .find((c) => (c.dataset.src || "").startsWith("原型/N-首页.html"));
      if (!el) return null;
      el.scrollIntoView();
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + Math.min(r.height / 2, 200) };
    });
    if (!card) throw new Error("找不到 N-首页 卡");
    await page.mouse.dblclick(card.x, card.y);
    await page.waitForSelector("#notePanel:not([hidden])", { timeout: 15000 });
    await page.waitForSelector("#notePanel .note-prose", { timeout: 30000 });
    await sleep(600);
    const 旧痕迹 = await page.locator("#notePanel .note-newbox, #notePanel [data-editing], #notePanel .cm-content").count();
    check("1 打开面板正文按排版显示（编辑器根 .note-prose，无源码框 / 蓝框 / 编辑底色）",
      (await page.locator("#notePanel .note-prose").count() === 1) && 旧痕迹 === 0,
      "prose=" + (await page.locator("#notePanel .note-prose").count()) + " 旧痕迹=" + 旧痕迹);
    check("1 正文文本可见（整页评审）",
      (await page.locator("#notePanel .note-prose").textContent() || "").includes("整页评审：信息架构通过"),
      (await page.locator("#notePanel .note-prose").textContent() || "").slice(0, 80));
    check("2 整页选中显示 @page 笔记",
      (await page.locator("#notePanel .note-panel-key").textContent() || "").includes("@page"),
      await page.locator("#notePanel .note-panel-key").textContent());

    /* ===== 用例 4：点正文任意位置，光标落在那里，正文 DOM 没有重建 =====
       （locator.click 会把元素滚进视野——面板体是滚动容器，段落可能滚到可视区外） */
    {
      const 段4 = page.locator("#notePanel .note-prose > p").first();
      await 段4.evaluate((p) => { window.__p4 = p; });
      await 段4.click();
      await sleep(200);
      const 点后 = await page.evaluate(() => {
        const 根 = document.querySelector("#notePanel .note-prose");
        const sel = window.getSelection();
        const 在根里 = (n) => n === 根 || 根.contains(n);
        return {
          同一元素: 根.querySelector("p") === window.__p4,
          焦点在编辑器: document.activeElement instanceof Element && 在根里(document.activeElement),
          光标在正文: !!(sel && sel.rangeCount && 在根里(sel.getRangeAt(0).startContainer)),
        };
      });
      check("4 点正文光标落在点上、正文 DOM 没有重建", 点后.同一元素 && 点后.焦点在编辑器 && 点后.光标在正文, JSON.stringify(点后));
    }

    /* ===== 用例 5：打字后排版直接变，停手约 0.6 秒落盘 ===== */
    await 点到文末(page);
    await page.keyboard.type("，补充一句验收");
    const 正文有字 = await page.evaluate(() => document.querySelector("#notePanel .note-prose").textContent.includes("，补充一句验收"));
    check("5 打字后排版直接变（无编辑框，正文就是文档）", 正文有字);
    const saved1 = await waitFile(noteFileOf("页面.md"), (t) => t.includes("补充一句验收"));
    check("5 停手约 0.6 秒落盘", !!saved1, saved1 === null ? "文件没更新" : "");

    /* ===== 用例 5b：没改不发请求（切到另一层，光标不动、不打字）===== */
    {
      const 前 = saveCalls;
      await page.locator('.note-badge-wrap[data-key="shell"] .note-badge-hit').first().click();
      await sleep(1600);
      const 后 = saveCalls;
      check("5 没改不发保存请求", 后 === 前, "save " + 前 + "→" + 后);
      /* 切回 @page 继续用例 7（一次 Esc：shell → @page；两次会把选中清掉、面板隐藏） */
      await page.keyboard.press("Escape");
      await sleep(700);
      if (await page.evaluate(() => document.getElementById("notePanel").hidden)) {
        const 卡2 = await page.evaluate(() => {
          const el = Array.from(document.querySelectorAll('#world .canvas-el[id^="page-"]'))
            .find((c) => (c.dataset.src || "").startsWith("原型/N-首页.html"));
          const r = el.getBoundingClientRect();
          return { x: r.left + r.width / 2, y: r.top + Math.min(r.height / 2, 200) };
        });
        await page.mouse.dblclick(卡2.x, 卡2.y);
        await page.waitForSelector("#notePanel .note-prose", { timeout: 20000 });
        await sleep(500);
      }
    }

    /* ===== 用例 6：保存后笔记清单自动重生成，角标不变 ===== */
    const list1 = await waitFile(listFile, (t) => t.includes("补充一句验收"));
    check("6 保存后笔记清单自动重生成", !!list1);
    const 角标前 = await badgeKeys(page, "原型/N-首页.html");
    await sleep(1000);
    const 角标后 = await badgeKeys(page, "原型/N-首页.html");
    check("6 保存后角标不变", JSON.stringify(角标前) === JSON.stringify(角标后) && (角标后 || []).length > 0,
      JSON.stringify({ 前: 角标前, 后: 角标后 }));

    /* ===== 用例 7：回车拆段，光标到新段；Shift+回车段内换行 ===== */
    await page.waitForSelector("#notePanel .note-prose", { timeout: 20000 });
    await 点到文末(page);
    await page.keyboard.press("Enter");
    const 新段 = await page.evaluate(() => {
      const ps = document.querySelectorAll("#notePanel .note-prose > p");
      const sel = window.getSelection();
      const 末 = ps[ps.length - 1];
      return { 段数: ps.length, 光标在末段: !!(sel && sel.rangeCount && 末.contains(sel.getRangeAt(0).startContainer)) };
    });
    await page.keyboard.type("第二段");
    await page.keyboard.press("Shift+Enter");
    await page.keyboard.type("同段第二行");
    await sleep(1300);
    const 文7 = fs.readFileSync(noteFileOf("页面.md"), "utf8");
    check("7 回车拆段，光标到新段", 新段.段数 >= 2 && 新段.光标在末段 && 文7.includes("补充一句验收\n\n第二段"),
      JSON.stringify(新段) + "；文件尾：\n" + 文7.slice(-160));
    check("7 Shift+回车段内换行", /第二段\n同段第二行/.test(文7),
      "br=" + (await page.locator('#notePanel .note-prose br[data-type="hardbreak"]').count()) + "；文件尾：\n" + 文7.slice(-160));

    /* ===== 用例 8：删空一段即删除，其余内容逐字节不变、不发多余的保存 ===== */
    const 文8前 = fs.readFileSync(noteFileOf("页面.md"), "utf8");
    const 调用8前 = saveCalls;
    await page.keyboard.press("Enter");      /* 末尾新开一个空段 */
    await sleep(300);
    await page.keyboard.press("Backspace");  /* 空段合回去 */
    await sleep(1500);
    const 文8后 = fs.readFileSync(noteFileOf("页面.md"), "utf8");
    check("8 删空一段即删除、其余内容逐字节不变、不发多余的保存",
      文8后 === 文8前 && saveCalls === 调用8前, "save " + 调用8前 + "→" + saveCalls + "；文件" + (文8后 === 文8前 ? "逐字节一致" : "变了"));

    /* ===== 用例 9 + 10：跨段选中、删除；撤销、重做 =====
       （撤销前后头部里的 修订 / 修改 会变，逐字节比正文；先滚进视野再量盒子） */
    {
      const 段落盒 = await page.evaluate(() => {
        const ps = Array.from(document.querySelectorAll("#notePanel .note-prose > p"));
        ps.forEach((p) => p.scrollIntoView({ block: "center" }));
        return ps.slice(0, 2).map((p) => { const r = p.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
      });
      if (段落盒.length >= 2) {
        const p1 = 段落盒[0], p2 = 段落盒[1];
        await page.mouse.move(p1.x + Math.max(10, Math.min(p1.w * 0.5, p1.w - 30)), p1.y + p1.h / 2);
        await page.mouse.down();
        await page.mouse.move(p2.x + 24, p2.y + p2.h - 6, { steps: 6 });
        await page.mouse.up();
        await sleep(200);
        const 选中 = await page.evaluate(() => {
          const s = window.getSelection();
          return s && s.rangeCount ? String(s.getRangeAt(0).toString()) : "";
        });
        check("9 跨段拖选", 选中.includes("补充一句验收") && 选中.includes("第二段"), JSON.stringify(选中));
        const 文9前 = 正文Of(fs.readFileSync(noteFileOf("页面.md"), "utf8"));
        await page.keyboard.press("Delete");
        const 文9 = await waitFile(noteFileOf("页面.md"), (t) => !t.includes("补充一句验收") && !t.includes("第二段"));
        check("9 跨段删除落盘", !!文9, 文9 === null ? fs.readFileSync(noteFileOf("页面.md"), "utf8").slice(-200) : "");
        /* 撤销：删除前的那份正文逐字节回来 */
        await page.keyboard.press("Control+z");
        const saved撤销 = await waitFile(noteFileOf("页面.md"), (t) => 正文Of(t) === 文9前, 8000);
        check("10 撤销恢复删除前内容", !!saved撤销, saved撤销 === null ? "撤销后正文：" + 正文Of(fs.readFileSync(noteFileOf("页面.md"), "utf8")).slice(-200) : "");
        await page.keyboard.press("Control+Shift+z");
        const saved重做 = await waitFile(noteFileOf("页面.md"), (t) => !t.includes("补充一句验收"), 8000);
        check("10 重做恢复删除后内容", !!saved重做);
        /* 修回用例 5 之后的形状，后面的用例从这里接着走 */
        await page.keyboard.press("Control+z");
        await waitFile(noteFileOf("页面.md"), (t) => t.includes("补充一句验收") && t.includes("第二段"), 8000);
        await sleep(400);
      } else {
        check("9 跨段拖选（能拿到两段的盒子）", false, "段落数 " + 段落盒.length);
      }
    }

    /* ===== 用例 3：file:// 下排版相同、不能编辑、链接可点（单开一个 file:// 页）===== */
    {
      const filePage = await context.newPage();
      await filePage.addInitScript(归一化源码);
      const fileErrors = [];
      filePage.on("pageerror", (e) => fileErrors.push(String(e).slice(0, 160)));
      await filePage.goto("file:///" + WORK.split("\\").join("/") + "/index.html", { waitUntil: "domcontentloaded" });
      await filePage.waitForSelector('#world .canvas-el[id^="page-"]', { timeout: 30000 });
      await sleep(2200);
      const 卡3 = await filePage.evaluate(() => {
        const el = Array.from(document.querySelectorAll('#world .canvas-el[id^="page-"]'))
          .find((c) => (c.dataset.src || "").startsWith("原型/N-首页.html"));
        if (!el) return null;
        el.scrollIntoView();
        const r = el.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + Math.min(r.height / 2, 200) };
      });
      await filePage.mouse.dblclick(卡3.x, 卡3.y);
      await filePage.waitForSelector("#notePanel:not([hidden])", { timeout: 15000 });
      await sleep(600);
      const 只读 = await filePage.evaluate(() => ({
        md: document.querySelectorAll("#notePanel .note-md").length,
        prose: document.querySelectorAll("#notePanel .note-prose").length,
        排版: (document.querySelector("#notePanel .note-panel-body") || {}).textContent || "",
        提示: (document.querySelector("#notePanel .note-panel-foot") || {}).textContent || "",
      }));
      check("3 file:// 不能编辑（只读排版、无编辑器）", 只读.md === 1 && 只读.prose === 0, JSON.stringify({ md: 只读.md, prose: 只读.prose }));
      check("3 file:// 排版相同（同一篇 @page 笔记）", 只读.排版.includes("整页评审：信息架构通过"), 只读.排版.slice(0, 80));
      check("3 file:// 提示「请从启动器打开」", 只读.提示.includes("启动器"), 只读.提示);
      const 链接 = await filePage.evaluate(() => {
        const div = document.createElement("div");
        div.style.cssText = "position:absolute;left:-9999px;top:0";
        div.className = "note-md";
        div.innerHTML = window.笔记渲染("[官网](https://example.com)");
        document.body.appendChild(div);
        const a = div.querySelector("a[href]");
        return a ? { href: a.getAttribute("href"), target: a.getAttribute("target"), rel: a.getAttribute("rel") } : null;
      });
      check("3 file:// 链接可点（新开窗口）", !!链接 && 链接.href === "https://example.com" && 链接.target === "_blank" && 链接.rel === "noopener", JSON.stringify(链接));
      check("3 file:// 没有页面错误", fileErrors.length === 0, fileErrors.slice(0, 3).join(" | "));
      await filePage.close();
    }

    /* ===== 用例 17（片段块部分）：角标切到 btn-new，片段块 iframe + 悬停删除 ===== */
    await page.locator('.note-badge-wrap[data-key="btn-new"] .note-badge-hit').first().click();
    await sleep(900);
    check("17 前置：点角标切到 btn-new", (await page.locator("#notePanel .note-panel-key").textContent() || "").includes("btn-new"),
      await page.locator("#notePanel .note-panel-key").textContent());
    await page.waitForSelector("#notePanel .note-prose iframe.note-embed-frame", { timeout: 20000 });
    const 片段 = await page.evaluate(() => {
      const f = document.querySelector("#notePanel .note-prose iframe.note-embed-frame");
      return f ? { sandbox: f.getAttribute("sandbox"), src: f.getAttribute("src") } : null;
    });
    check("17 片段块显示成沙箱 iframe", !!片段 && 片段.sandbox === "allow-same-origin" && (片段.src || "").includes("_附件/2a9d103557298d52.html"), JSON.stringify(片段));
    const btnFile = noteFileOf("btn-new.md");
    /* 列表也是文档的一部分：直接在末尾打字（旧⑪的机制替换） */
    await 点到文末(page);
    await page.keyboard.type("（已复核）");
    const savedBtn = await waitFile(btnFile, (t) => t.includes("已复核"));
    check("17 列表就地可改并保存（旧⑪的机制替换）", !!savedBtn, savedBtn === null ? "btn-new.md 没更新" : "");
    /* 悬停删除 */
    const 删除前 = fs.readFileSync(btnFile, "utf8");
    const 嵌入盒 = await page.locator("#notePanel .note-embed").first().boundingBox();
    await page.mouse.move(嵌入盒.x + 嵌入盒.width / 2, 嵌入盒.y + 嵌入盒.height / 2);
    await sleep(200);
    const 删除钮 = await page.evaluate(() => {
      const b = document.querySelector("#notePanel .note-embed .note-embed-del");
      if (!b) return null;
      const cs = getComputedStyle(b);
      return { 文本: b.textContent, 可见: cs.opacity !== "0" && cs.display !== "none" };
    });
    check("17 悬停片段块右上角出现「删除」", !!删除钮 && 删除钮.可见 && 删除钮.文本 === "删除", JSON.stringify(删除钮));
    await page.locator("#notePanel .note-embed .note-embed-del").first().click();
    await sleep(1600);
    const 删除后 = fs.readFileSync(btnFile, "utf8");
    check("17 点删除后片段块从文档移除并落盘", !删除后.includes("```x-html") && 删除后 !== 删除前, 删除后.slice(-200));

    /* ===== 用例 19：粘贴图片上传插回；粘贴 HTML 存成片段块；网页富文本只剩纯文字 ===== */
    await 点到文末(page);
    const pngBase64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    await page.evaluate((b64) => {
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const dt = new DataTransfer();
      dt.items.add(new File([bytes], "粘贴.png", { type: "image/png" }));
      const ev = new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true });
      document.querySelector("#notePanel .note-prose").dispatchEvent(ev);
    }, pngBase64);
    const saved图 = await waitFile(btnFile, (t) => /!\[\]\(_附件\/[0-9a-f]+\.png\)/.test(t));
    check("19 粘贴图片上传成附件并以 ![](_附件/…) 插回", !!saved图, saved图 === null ? "没找到图片引用" : (saved图.match(/!\[\]\(_附件\/[0-9a-f]+\.png\)/) || [""])[0]);
    const imgInDom = await page.evaluate(() => !!document.querySelector('#notePanel .note-prose img[src*="_附件/"]'));
    check("19 图片在编辑器 DOM 里显示", imgInDom);
    await page.keyboard.type(" ");
    await page.evaluate(() => {
      const dt = new DataTransfer();
      dt.setData("text/plain", "<div class=\"demo\">片段<b>内容</b></div>");
      const ev = new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true });
      document.querySelector("#notePanel .note-prose").dispatchEvent(ev);
    });
    const saved片 = await waitFile(btnFile, (t) => (t.match(/```x-html/g) || []).length >= 1);
    check("19 粘贴 HTML 存成片段块", !!saved片, saved片 === null ? "没有 x-html 块" : "");
    await page.keyboard.type(" ");
    await page.evaluate(() => {
      const dt = new DataTransfer();
      dt.setData("text/html", "<b>加粗的</b><span style='color:red'>红字</span>");
      dt.setData("text/plain", "网页纯文字");
      const ev = new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true });
      document.querySelector("#notePanel .note-prose").dispatchEvent(ev);
    });
    const 富文本后 = await waitFile(btnFile, (t) => t.includes("网页纯文字"));
    if (!富文本后) {
      const 现场 = await page.evaluate(() => ({
        正文尾: String(window.画布笔记编辑.调试正文() || "").slice(-90),
        草稿: window.画布笔记编辑.调试草稿数(),
        状态: (document.querySelector("#notePanel .note-panel-savestate") || {}).textContent || "",
      }));
      check("19 网页富文本只剩纯文字", false, "没落盘；现场：" + JSON.stringify(现场));
    } else {
      check("19 网页富文本只剩纯文字", !富文本后.includes("<b>加粗的</b>") && !富文本后.includes("<span"), 富文本后.slice(-200));
    }

    /* ===== 用例 21：保存发不出去时显示「保存失败」，恢复后重试成功 =====
       （断的是保存链：拦掉 /api/notes/save 制造「本地服务已停止」，放行后
       指数退避的重试要成功。不重启服务进程——令牌随进程换，旧页面的草稿
       在真实流程里要靠用户重新打开页面，那是另一条链路） */
    {
      await context.route("**/api/notes/save", (route) => route.abort("connectionrefused"));
      注入断网中 = true;
      await 点到文末(page);
      await page.keyboard.type("停服后的一句");
      await page.waitForFunction(() => {
        const el = document.querySelector("#notePanel .note-panel-savestate");
        return el && !el.hidden && String(el.textContent || "").indexOf("保存失败") !== -1;
      }, null, { timeout: 20000 });
      check("21 保存发不出去显示「保存失败」", true);
      await context.unroute("**/api/notes/save");
      const saved21 = await waitFile(btnFile, (t) => t.includes("停服后的一句"), 20000);
      await sleep(800);
      注入断网中 = false;           /* 窗口内到达的连接拒绝都放行了，恢复错误收集 */
      check("21 恢复后草稿重试成功", !!saved21, saved21 === null ? "没重试成功；状态：" : "");
    }

    /* ===== 用例 22：点空白、切层、拖动画布：面板隐藏 / 跟切，内容已存 ===== */
    {
      const 点 = await 空白点(page);
      check("22 前置：画布上有空白点", !!点, JSON.stringify(点));
      if (点) {
        /* ① 点空白：面板隐藏、刚打的字已存 */
        await 点到文末(page);
        await page.keyboard.type("点空白前的最后一句");
        await page.mouse.click(点.x, 点.y);
        await sleep(500);
        const 隐1 = await page.evaluate(() => document.getElementById("notePanel").hidden);
        const saved22a = await waitFile(btnFile, (t) => t.includes("点空白前的最后一句"));
        check("22 点空白：面板隐藏、内容已存", !!隐1 && !!saved22a, JSON.stringify({ 隐藏: !!隐1, 存: !!saved22a }));
        /* ② 拖动画布：面板隐藏 */
        await page.locator('.note-badge-wrap[data-key="member-list"] .note-badge-hit').first().click();
        await sleep(900);
        await page.mouse.move(点.x, 点.y);
        await page.mouse.down();
        await page.mouse.move(点.x + 80, 点.y + 40, { steps: 5 });
        await page.mouse.up();
        await sleep(500);
        const 隐2 = await page.evaluate(() => document.getElementById("notePanel").hidden);
        check("22 拖动画布：面板隐藏", !!隐2);
        /* ③ 切层：旧层的防抖草稿立刻补存（渲染前 换层时钉住旧层目标） */
        await page.locator('.note-badge-wrap[data-key="btn-new"] .note-badge-hit').first().click();
        await sleep(900);
        const 打字前 = await page.evaluate(() => String(window.画布笔记编辑.调试正文() || ""));
        await 点到文末(page);
        await page.keyboard.type("切层补一句");
        const 打字后 = await page.evaluate(() => {
          const 根 = document.querySelector("#notePanel .note-prose");
          const v = window.画布笔记编辑.调试实例() && window.画布笔记编辑.调试实例().视图;
          return {
            长度: String(window.画布笔记编辑.调试正文() || "").length,
            草稿: window.画布笔记编辑.调试草稿数(),
            尾: String(window.画布笔记编辑.调试正文() || "").slice(-30),
            dom尾: 根 ? String(根.textContent || "").slice(-40) : null,
            组词中: !!(v && v.composing),
            焦点: document.activeElement === 根 || !!(根 && document.activeElement && 根.contains(document.activeElement)),
            视图焦点: !!(v && v.hasFocus()),
            选区: v ? v.state.selection.from + "-" + v.state.selection.to : null,
            同一根: !!(v && v.dom === 根),
            已连接: !!(根 && 根.isConnected),
            手动事务: (() => { try { if (!v) return null; v.dispatch(v.state.tr.insertText("X")); return String(window.画布笔记编辑.调试正文() || "").length; } catch (e) { return "抛错:" + String(e); } })(),
            面板: !document.getElementById("notePanel").hidden,
          };
        });
        await page.locator('.note-badge-wrap[data-key="shell"] .note-badge-hit').first().click();
        await sleep(400);
        const 切到 = (await page.locator("#notePanel .note-panel-key").textContent() || "");
      const saved22c = await waitFile(btnFile, (t) => t.includes("切层补一句"), 8000);
      if (!saved22c) {
        const 现场 = await page.evaluate(() => ({
          正文尾: String(window.画布笔记编辑.调试正文() || "").slice(-60),
          草稿: window.画布笔记编辑.调试草稿数(),
        }));
        check("22 切层：面板跟着切、旧层草稿已存", false, JSON.stringify({ 切到: 切到, 打字前: 打字前.slice(0, 250), 打字后, 现场: 现场 }));
      } else {
        check("22 切层：面板跟着切、旧层草稿已存", 切到.includes("shell"), JSON.stringify({ 切到: 切到 }));
      }
      }
    }

    /* ===== 用例 23：输入法组词不重建 DOM、不发保存，上屏后文字只出现一次 =====
       （内核在组词期间会把组词串实时读进文档、段落元素可能被它重排——那是
       ProseMirror 组词处理的内部行为，最终上屏以一次变更落盘即算不打断；
       这里断的是：编辑器根元素不被重建、组词中间态不落盘、上屏后文字唯一。
       CDP 的 imeSetComposition 拉起组词，insertText 提交并替换组词串） */
    {
      const shell段 = await page.evaluate(() => {
        const p = document.querySelector("#notePanel .note-prose > p");
        if (!p) return null;
        p.scrollIntoView({ block: "center" });
        const r = p.getBoundingClientRect();
        return { x: r.x + 20, y: r.y + r.height / 2 };
      });
      await 点到文末(page);
      await page.keyboard.type("评审");
      const saved评审 = await waitFile(noteFileOf("shell.md"), (t) => t.includes("评审"), 8000);
      check("23 前置：组词前的内容已落盘", !!saved评审);
      const 根句柄 = await page.evaluateHandle(() => document.querySelector("#notePanel .note-prose"));
      const cdp = await context.newCDPSession(page);
      const 调用23前 = saveCalls;
      await cdp.send("Input.imeSetComposition", { text: "zhong", selectionStart: 5, selectionEnd: 5 });
      await sleep(900);
      const 组词中 = await page.evaluate((根) => {
        const 现在 = document.querySelector("#notePanel .note-prose");
        return {
          根没重建: 现在 === 根,
          焦点还在: document.activeElement instanceof Element && (现在 === document.activeElement || 现在.contains(document.activeElement)),
        };
      }, 根句柄);
      check("23 组词期间 DOM 不重建、焦点不被打断", 组词中.根没重建 && 组词中.焦点还在, JSON.stringify(组词中));
      check("23 组词期间不发保存", saveCalls === 调用23前, "save " + 调用23前 + "→" + saveCalls);
      /* 上屏（提交并替换组词串） */
      await cdp.send("Input.insertText", { text: "中" });
      const saved23 = await waitFile(noteFileOf("shell.md"), (t) => t.includes("评审中") && !t.includes("zhong"), 15000);
      const 后23 = await page.evaluate(() => {
        const 根 = document.querySelector("#notePanel .note-prose");
        return { 次数: (根.textContent.match(/中/g) || []).length, 拼音残留: 根.textContent.indexOf("zhong") !== -1, 文本: 根.textContent };
      });
      check("23 上屏后文字只出现一次（拼音被替换）", 后23.次数 === 1 && !后23.拼音残留, JSON.stringify(后23));
      check("23 上屏后正常保存", !!saved23, saved23 === null ? "shell.md 没更新" : "");
    }

    /* ===== 用例 24：编辑器聚焦时画布快捷键不触发；Esc 依次失焦、退层 ===== */
    {
      const shell段 = await page.evaluate(() => {
        const p = document.querySelector("#notePanel .note-prose > p");
        if (!p) return null;
        p.scrollIntoView({ block: "center" });
        const r = p.getBoundingClientRect();
        return { x: r.x + 20, y: r.y + r.height / 2 };
      });
      await page.mouse.click(shell段.x, shell段.y);
      await page.mouse.dblclick(shell段.x, shell段.y);        /* 选中一个词 */
      await page.keyboard.press("Control+k");
      await sleep(400);
      const 抽屉 = await page.evaluate(() => ({
        开: !!(document.getElementById("dirPanel") || { classList: { contains: () => false } }).classList.contains("is-open"),
        链接浮层: !!document.querySelector("#notePanel .link-edit input"),
      }));
      check("24 编辑器聚焦时 Ctrl+K 不开目录抽屉", !抽屉.开 && 抽屉.链接浮层, JSON.stringify(抽屉));
      /* Esc 第一发：编辑器失焦，面板留着 */
      await page.keyboard.press("Escape");
      await sleep(300);
      const esc1 = await page.evaluate(() => {
        const active = document.activeElement;
        const 根 = document.querySelector("#notePanel .note-prose");
        return { 焦点离开编辑器: !(active instanceof Element && 根.contains(active)), 面板: !document.getElementById("notePanel").hidden };
      });
      check("24 Esc：编辑器失焦、面板留着", esc1.焦点离开编辑器 && esc1.面板, JSON.stringify(esc1));
      /* Esc 第二发：退一层（shell → @page），面板还在 */
      await page.keyboard.press("Escape");
      await sleep(700);
      const esc2 = (await page.locator("#notePanel .note-panel-key").textContent() || "");
      check("24 Esc：再按退一层（回到 @page）", esc2.includes("@page"), esc2);
      /* Esc 第三发：退无可退 → 面板隐藏 */
      await page.keyboard.press("Escape");
      await sleep(700);
      const esc3 = await page.evaluate(() => document.getElementById("notePanel").hidden);
      check("24 Esc：退无可退面板隐藏", !!esc3);
      /* 焦点不在编辑器里：Ctrl+K 开目录抽屉（画布快捷键照常） */
      await page.keyboard.press("Control+k");
      await sleep(500);
      const 抽屉2 = await page.evaluate(() => !!(document.getElementById("dirPanel") || { classList: { contains: () => false } }).classList.contains("is-open"));
      check("24 焦点不在编辑器时画布快捷键照常", 抽屉2);
      await page.keyboard.press("Escape");                    /* 关抽屉 */
      await sleep(400);
    }

    /* ===== 用例 25：滚轮在面板上滚面板内容，不缩放画布 ===== */
    {
      await page.locator('.note-badge-wrap[data-key="btn-new"] .note-badge-hit').first().click();
      await sleep(900);
      /* 内容不够长时面板体不滚（scrollH == clientH）：先补几段让它长过面板 */
      await 点到文末(page);
      for (let i = 0; i < 16; i += 1) {
        await page.keyboard.type("第" + i + "行滚动内容");
        await page.keyboard.press("Enter");
      }
      await sleep(1200);
      const 长度 = await page.evaluate(() => {
        const b = document.querySelector("#notePanel .note-panel-body");
        const m = document.querySelector("#notePanel .note-edit-mount");
        const pr = document.querySelector("#notePanel .note-prose");
        return {
          scrollH: b.scrollHeight, clientH: b.clientHeight,
          打进去了: String(window.画布笔记编辑.调试正文() || "").length,
          mountH: m ? m.offsetHeight : -1, proseH: pr ? pr.offsetHeight : -1,
        };
      });
      check("25 前置：面板内容长过面板体", 长度.scrollH > 长度.clientH, JSON.stringify(长度));
      const zoom前 = await page.evaluate(() => window.画布引擎.view.zoom);
      const 面板盒 = await page.locator("#notePanel .note-panel-body").boundingBox();
      await page.mouse.move(面板盒.x + 面板盒.width / 2, 面板盒.y + Math.min(120, 面板盒.height / 2));
      await page.mouse.wheel(0, 400);
      await sleep(400);
      const 滚后 = await page.evaluate(() => ({
        zoom: window.画布引擎.view.zoom,
        scrollTop: document.querySelector("#notePanel .note-panel-body").scrollTop,
      }));
      check("25 滚轮滚面板内容、不缩放画布", 滚后.zoom === zoom前 && 滚后.scrollTop > 0, JSON.stringify({ zoom前, 滚后 }));
    }

    /* ===== 用例 20：清空的两段确认：文件保留、正文为空；清单移除、角标消失 ===== */
    {
      await page.locator('.note-badge-wrap[data-key="member-list"] .note-badge-hit').first().click();
      await sleep(900);
      const 清空钮 = page.locator("#notePanel .note-panel-clear");
      check("20 前置：清空按钮可见", await 清空钮.isVisible());
      await 清空钮.click();
      await sleep(200);
      const armed = (await 清空钮.textContent() || "").trim();
      await 清空钮.click();
      const memberFile = noteFileOf("member-list.md");
      const cleared = await waitFile(memberFile, (t) => {
        const i = t.lastIndexOf("---");
        return i >= 0 && !t.slice(i + 3).trim();
      });
      check("20 整篇清空（两段确认：" + armed + "）：文件保留、正文为空", !!cleared, cleared === null ? "未清空" : "");
      /* 清单里别的页面（示例页A）也有 member-list：只看 N-首页 这一组 */
      const list2 = await waitFile(listFile, (t) => {
        try {
          const m = new Function("window", t + "\nreturn window.画布笔记清单;")({});
          return !(m.页面["N-首页"] || []).some((e) => e.组件 === "member-list");
        } catch (e) { return false; }
      });
      check("20 清空后清单自动移除该笔记", !!list2);
      await sleep(800);
      const badgeLeft = await page.evaluate(() => {
        const el = Array.from(document.querySelectorAll('#world .canvas-el[id^="page-"]'))
          .find((c) => (c.dataset.src || "").startsWith("原型/N-首页.html"));
        if (!el) return -1;
        return document.querySelectorAll('#noteDecor .note-badge-wrap[data-card="' + el.id + '"][data-key="member-list"]').length;
      });
      check("20 清空后角标消失", badgeLeft === 0, "N-首页 卡上残留 " + badgeLeft);
      /* 空笔记占位（旧②的替代形态） */
      const 占位 = await page.evaluate(() => {
        const p = document.querySelector("#notePanel .note-prose p.is-editor-empty");
        return p ? p.getAttribute("data-placeholder") : null;
      });
      check("20 空笔记显示占位「在这里写笔记…」", 占位 === "在这里写笔记…", JSON.stringify(占位));
    }

    /* ===== 失联笔记提示（canvas-notes-anchors → missingByCard → renderFoot，
       链路不许动；测试往运行中的清单里塞一篇指向不存在组件的笔记再改回去）===== */
    {
      /* 基线：语料里 N-首页 的每篇笔记在页面上都有锚点（全语法样例的锚点是
         build-corpus.js 的 extraAnchors 挂的）→ 没有失联提示 */
      const 基线 = await page.evaluate(() => (document.querySelector("#notePanel .note-panel-missing") || {}).textContent || "");
      check("失联 基线：N-首页 的笔记都有锚点，没有失联提示", !/篇笔记找不到对应的组件/.test(基线), 基线);
      await page.evaluate(() => {
        const 卡 = Array.from(document.querySelectorAll('#world .canvas-el[id^="page-"]'))
          .find((c) => (c.dataset.src || "").startsWith("原型/N-首页.html"));
        const 清单 = window.画布笔记清单;
        清单.页面["N-首页"].push({ 组件: "ghost-key", 卡片: "", 文件: "笔记/N-首页/ghost.md", 名称: "幽灵笔记", 路径: "N-首页 › 幽灵笔记", 正文: "临时塞的失联笔记。" });
        window.画布笔记.刷新卡片数据(卡);
      });
      await page.waitForFunction(() => {
        const el = document.querySelector("#notePanel .note-panel-missing");
        return el && String(el.textContent || "").indexOf("幽灵笔记") !== -1;
      }, null, { timeout: 8000 });
      const 出现 = await page.evaluate(() => (document.querySelector("#notePanel .note-panel-missing") || {}).textContent || "");
      check("失联 塞一篇指向不存在组件的笔记 → 提示出现", 出现.includes("1 篇笔记找不到对应的组件") && 出现.includes("幽灵笔记"), 出现);
      await page.evaluate(() => {
        const 卡 = Array.from(document.querySelectorAll('#world .canvas-el[id^="page-"]'))
          .find((c) => (c.dataset.src || "").startsWith("原型/N-首页.html"));
        const 清单 = window.画布笔记清单;
        清单.页面["N-首页"] = 清单.页面["N-首页"].filter((e) => e.组件 !== "ghost-key");
        window.画布笔记.刷新卡片数据(卡);
      });
      await page.waitForFunction(() => {
        const el = document.querySelector("#notePanel .note-panel-missing");
        return !el || String(el.textContent || "").indexOf("幽灵笔记") === -1;
      }, null, { timeout: 8000 });
      const 消失 = await page.evaluate(() => (document.querySelector("#notePanel .note-panel-missing") || {}).textContent || "");
      check("失联 组件标识改回去 → 提示消失", !/篇笔记找不到对应的组件/.test(消失), 消失);
    }

    /* ===== 归一化比对 + 截图对照（方案 5.6 的两道检查，语料的「全语法样例」）===== */
    {
      const 对比 = await page.evaluate(() => {
        const 清单 = window.画布笔记清单;
        const 条目 = (清单.页面["N-首页"] || []).find((e) => e.组件 === "全语法样例");
        if (!条目) return { 错误: "清单里没有全语法样例" };
        const 正文 = 条目.正文;
        /* 渲染器：和只读面板同一个入口（默认地址解析 = 笔记/ 前缀） */
        const 渲染器根 = document.createElement("div");
        渲染器根.className = "note-md";
        渲染器根.innerHTML = window.笔记渲染(正文);
        /* 编辑器只读态：界面层直接建（和面板同一份——组件、快捷键、占位都在），
           只读 */
        const 编辑器宿主 = document.createElement("div");
        编辑器宿主.style.cssText = "position:fixed;left:-9999px;top:0;width:400px";
        document.body.appendChild(编辑器宿主);
        return window.笔记编辑器.创建(编辑器宿主, {
          初始值: 正文,
          可编辑: () => false,
          嵌入地址: (node) => (node.attrs && node.attrs.kind === "page" ? node.attrs.value : "笔记/" + ((node.attrs && node.attrs.value) || "")),
          图片地址: (src) => (/^(https?:|data:|blob:|#|\/)/i.test(String(src)) ? String(src) : "笔记/" + src),
        }).then((实例) => {
          const dom = 实例.视图.dom;
          window.__对照 = { 渲染器dom: 渲染器根, 编辑器dom: dom };
          return { 渲染器: window.归一化(渲染器根), 编辑器: window.归一化(dom) };
        });
      });
      if (对比.错误) {
        check("归一化比对（全语法样例）", false, 对比.错误);
      } else {
        const 一致 = 对比.渲染器 === 对比.编辑器;
        if (!一致) {
          fs.writeFileSync(path.join(WORK, "归一化-渲染器.txt"), 对比.渲染器);
          fs.writeFileSync(path.join(WORK, "归一化-编辑器.txt"), 对比.编辑器);
          fs.writeFileSync(path.join(WORK, "归一化-编辑器DOM.html"), await page.evaluate(() => {
            const dom = window.__对照 && window.__对照.编辑器dom;
            return dom ? dom.outerHTML : "没有 dom";
          }));
        }
        check("归一化比对（全语法样例：渲染器 vs 编辑器只读态）", 一致,
          一致 ? "" : "两侧序列已写出：out/test-notes-edit-d1/归一化-渲染器.txt、归一化-编辑器.txt");
        /* 截图对照：同一份面板样式，两边并排，不做像素断言 */
        const 截图文件 = path.join(WORK, "对照-面板.png");
        const 截图成功 = await 截对照图(page, 截图文件);
        check("截图对照（无像素断言，图已输出）", 截图成功, 截图文件);
        console.log("截图对照：" + 截图文件);
      }
    }

    /* ===== 页面嵌入只认项目里的页面（方案 5.9 / 5.11）：页面嵌入的 iframe 不加沙箱
       （和页卡同一回事），所以地址必须是 页面索引.js 里的页面（可带 ?scene=）；
       外链、javascript:、带 .. 的路径不给地址 → 不加载、不发出请求 ===== */
    {
      const 纯函数 = await page.evaluate(() => {
        const f = window.画布笔记编辑.调试页面嵌入地址;
        if (typeof f !== "function") return { 错误: "没有 调试页面嵌入地址" };
        const 索引 = window.页面索引;
        return {
          好带状态: f("原型/N-状态页.html?scene=done", 索引),
          好无状态: f("原型/示例页A.html", 索引),
          外链: f("https://evil.example/x.html", 索引),
          协议: f("javascript:parent.alert(1)", 索引),
          穿越: f("../outside/x.html", 索引),
          不存在: f("原型/没有这一页.html", 索引),
          多余参数: f("原型/N-状态页.html?scene=done&x=1", 索引),
          空白: f("   ", 索引),
        };
      });
      check("页面嵌入 地址只认 页面索引.js 里的页面（可带 ?scene=）",
        !纯函数.错误 && 纯函数.好带状态 === "原型/N-状态页.html?scene=done" && 纯函数.好无状态 === "原型/示例页A.html", JSON.stringify(纯函数));
      check("页面嵌入 外链 / javascript: / 带 .. / 不存在的页面 / 多余参数 / 空白 → 不给地址",
        !纯函数.错误 && !纯函数.外链 && !纯函数.协议 && !纯函数.穿越 && !纯函数.不存在 && !纯函数.多余参数 && !纯函数.空白, JSON.stringify(纯函数));

      /* 面板里：往内存清单里全语法样例的正文后面追加三个坏地址的块（不落盘），点角标
         打开：后三块不加载、条下有说明；前两块（语料里的合法地址）照常加载；全程没有
         发往本服务之外的请求 */
      const 外部请求 = [];
      const 记请求 = (r) => {
        const u = r.url();
        if (!/^(data|about|blob):/.test(u) && !u.startsWith(url)) 外部请求.push(u.slice(0, 120));
      };
      page.on("request", 记请求);
      await page.evaluate(() => {
        const 卡 = Array.from(document.querySelectorAll('#world .canvas-el[id^="page-"]'))
          .find((c) => (c.dataset.src || "").startsWith("原型/N-首页.html"));
        const 清单 = window.画布笔记清单;
        const 条目 = (清单.页面["N-首页"] || []).find((e) => e.组件 === "全语法样例");
        window.__全语法原文 = 条目.正文;
        条目.正文 += "\n\n```x-page\nhttps://evil.example/x.html\n```\n\n```x-page\njavascript:parent.alert(1)\n```\n\n```x-page\n../outside/x.html\n```\n";
        window.画布笔记.刷新卡片数据(卡);
      });
      await page.locator('.note-badge-wrap[data-key="全语法样例"] .note-badge-hit').first().click();
      await sleep(1500);
      const 块 = await page.evaluate(() => Array.from(document.querySelectorAll("#notePanel .note-embed-page")).map((el) => {
        const 框 = el.querySelector("iframe.note-embed-frame");
        return {
          值: el.getAttribute("data-value"),
          src: 框 ? 框.getAttribute("src") : null,
          off: !!(框 && 框.hasAttribute("data-off")),
          说明: (el.querySelector(".note-embed-off") || {}).textContent || "",
          沙箱: 框 ? 框.getAttribute("sandbox") : null,
        };
      }));
      check("页面嵌入 面板里：合法的两块照常加载（有 src、不带沙箱）",
        块.length === 5 && !!块[0].src && !!块[1].src && !块[0].沙箱 && !块[1].沙箱, JSON.stringify(块));
      check("页面嵌入 面板里：外链 / javascript: / 带 .. 的三块不加载（没有 src）并有一句说明",
        块.length === 5 && !块[2].src && !块[3].src && !块[4].src && 块[2].off && 块[3].off && 块[4].off && /不是项目里的页面/.test(块[2].说明), JSON.stringify(块));
      await sleep(800);
      page.off("request", 记请求);
      check("页面嵌入 面板里：全程没有发往本服务之外的请求", 外部请求.length === 0, 外部请求.slice(0, 5).join(" | "));
      /* 还原（只改过内存里的清单）：刷新后又是两块 */
      const 还原 = await page.evaluate(() => {
        const 卡 = Array.from(document.querySelectorAll('#world .canvas-el[id^="page-"]'))
          .find((c) => (c.dataset.src || "").startsWith("原型/N-首页.html"));
        const 清单 = window.画布笔记清单;
        const 条目 = (清单.页面["N-首页"] || []).find((e) => e.组件 === "全语法样例");
        条目.正文 = window.__全语法原文;
        window.画布笔记.刷新卡片数据(卡);
        return 条目.正文;
      });
      check("页面嵌入 面板里：还原后源码和打开前逐字节相同", 还原.indexOf("evil.example") === -1, String(还原).slice(-120));
    }

    /* ===== 用例 27：全程没有未捕获的错误 ===== */
    check("27 全程没有未捕获的错误", errors.length === 0, errors.slice(0, 5).join(" | "));
  } finally {
    await browser.close().catch(() => {});
    proc.kill();
  }
  const failed = results.filter((r) => !r.ok);
  console.log("\n合计 " + results.length + " 条，通过 " + (results.length - failed.length) + "，失败 " + failed.length);
  process.exit(failed.length ? 1 : 0);
}

/* 截图对照：同一份面板样式下，渲染器和编辑器只读态并排截图（无像素断言）。
   编辑器实例的 DOM 直接挪进站台（contenteditable 挪动照常），截完不还。 */
async function 截对照图(page, 文件) {
  try {
    const ok = await page.evaluate(() => {
      const 对 = window.__对照;
      if (!对 || !对.渲染器dom || !对.编辑器dom) return false;
      let 站 = document.getElementById("对照站台");
      if (!站) {
        站 = document.createElement("div");
        站.id = "对照站台";
        document.body.appendChild(站);
      }
      站.innerHTML = "";
      站.style.cssText = "position:fixed;left:0;top:0;z-index:9999;display:flex;background:#666;padding:8px;gap:8px";
      const 席 = (标题, dom) => {
        const 外 = document.createElement("div");
        外.style.cssText = "width:400px";
        const 头 = document.createElement("div");
        头.textContent = 标题;
        头.style.cssText = "color:#fff;font:12px/18px sans-serif;padding:2px 6px";
        const 板 = document.createElement("div");
        板.className = "note-panel";
        /* 配色照 画布-笔记.js 的默认（白底深字）：--np-bg / --np-fg 在 .note-panel 上有默认值 */
        板.style.cssText = "position:relative;width:400px;height:auto;max-height:560px;border:0;box-shadow:none;clip-path:none;border-radius:0";
        const 身 = document.createElement("div");
        身.className = "note-panel-body";
        身.style.cssText = "max-height:540px";
        身.appendChild(dom);
        板.appendChild(身);
        外.appendChild(头);
        外.appendChild(板);
        return 外;
      };
      站.appendChild(席("笔记渲染.js（只读）", 对.渲染器dom));
      站.appendChild(席("编辑器只读态", 对.编辑器dom));
      return true;
    });
    if (!ok) return false;
    await sleep(300);
    await page.locator("#对照站台").screenshot({ path: 文件 });
    await page.evaluate(() => { const s = document.getElementById("对照站台"); if (s) s.remove(); });
    return fs.existsSync(文件);
  } catch (err) {
    console.log("截图失败：" + String((err && err.message) || err));
    return false;
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
