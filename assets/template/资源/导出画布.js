
(() => {
  /* ═══════════════════════════════════════════════════════════
     导出 HTML 画布：window.画布导出HTML.build(scene, options) → 完整的 HTML 文档字符串。
     由 资源/画布.js 在「导出 → HTML 画布」时调用，本文件不改页面上的任何东西。
     生成的是一个单文件、离线可用的画布查看器：样式与脚本全部内联、页卡内容是内嵌的快照图片，
     不引任何外部资源，双击（file://）能打开，放到网站上也能打开。
     文档里的界面文字全部来自 options.strings，用 textContent / 属性赋值写入 DOM——
     清单里的文字不拼进 HTML，XSS 进不来；场景数据（含文字）放在
     type="application/json" 的 script 标签里，查看器读它再建 DOM。
     笔记（第二期）：scene.notes 里是导出时渲染好的正文 HTML（图片 data 地址、
     sandbox="allow-same-origin" 的 srcdoc 片段，没有 allow-scripts），查看器按头部
     位置在卡片上画角标、点角标开只读笔记区（enote- 前缀类名，隐藏规则和画布一致）；
     正文里的 x-page 页面嵌入块（iframe.note-page-frame）src 是内部记号
     canvas-page:页路径[?scene=状态]，按记号从页面池挂 srcdoc，和页卡同一套垫片；
     旧格式没有 scene.notes，查看器照常工作。
     约定：下面的查看器脚本字符串里不用反引号和插值（为了能放进本文件的模板字符串），
     也不出现字面的脚本收尾标签（文档里的收尾标签都拆成字符串拼接）。
     ═══════════════════════════════════════════════════════════ */

  /* JSON 进 script 标签前的转义：< 转成 \u003c，防止文字里出现「收尾标签」把文档截断；
     U+2028/U+2029 转成同级的 unicode 转义（它们在 JS 字符串里是合法换行，在 JSON 里会出问题） */
  const safeJson = (text) => text
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');

  /* 文档 <title> 里的画布标题是唯一一处把清单文字写进静态 HTML 的地方（标签页标题必须有），按 HTML 转义 */
  const escHtml = (text) => String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  /* ═══ 导出文件的样式 ═══
     类名与实时画布的 画布.css 保持一致，视觉上就是同一张画布。三处刻意的不同：
     1) 页卡标签比实时画布略亮、略大（实时 11px / 三级灰 → 导出 12px / 二级灰、编号透明度 0.8），离线文件常被放大投影，按可读性优先；
     2) 查看器自己的界面文字（抽屉、缩放控件、提示）一律用二级灰，不到三级灰——单文件交付要过对比度检查；
     3) 左上角目录按钮与标题块、各控件距屏幕边 24px 起（实时画布是 20px）。
     主题变量先用模板默认值，随后引擎注入的 :root 块原样覆盖 */
  const DOC_CSS = `*, *::before, *::after { margin: 0; padding: 0; box-sizing: border-box; }
:root {
  --bg: #111110;
  --bg-subtle: #191918;
  --surface: #1e1e1d;
  --surface-raised: #252524;
  --border: rgba(255,255,255,0.06);
  --border-hover: rgba(255,255,255,0.12);
  --accent: #c89b6c;
  --accent-dim: rgba(200,155,108,0.15);
  --text: #e8e6e3;
  --text-secondary: rgba(232,230,227,0.6);
  --text-tertiary: rgba(232,230,227,0.32);
  --shadow-sm: 0 1px 3px rgba(0,0,0,0.3), 0 1px 2px rgba(0,0,0,0.2);
  --shadow-md: 0 4px 16px rgba(0,0,0,0.35), 0 2px 6px rgba(0,0,0,0.25);
  --shadow-lg: 0 12px 40px rgba(0,0,0,0.45), 0 4px 12px rgba(0,0,0,0.3);
  --radius-sm: 6px;
  --radius-md: 10px;
  --radius-lg: 14px;
  --font-sans: "SF Pro Display", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
  --font-mono: "SF Mono", "Fira Code", "JetBrains Mono", "Cascadia Code", monospace;
  --transition-fast: 120ms cubic-bezier(0.25, 0.1, 0.25, 1);
  --transition-normal: 200ms cubic-bezier(0.25, 0.1, 0.25, 1);
  /* 查看器自己的可调样式：间距、圆角、按钮高度、动效时长都在变量里 */
  --hud-height: 38px;
  --hud-gap: 10px;
  --grid-color: rgba(255,255,255,0.04);
  --fit-safe-left: 140px;
  --fit-safe-top: 84px;
  --fit-margin: 40px;
  --card-fly-margin: 120px;
  --fly-duration: 350ms;
  --drawer-width: 360px;
}
html, body {
  width: 100%; height: 100%;
  overflow: hidden;
  background: var(--bg);
  font-family: var(--font-sans);
  color: var(--text);
  user-select: none;
  -webkit-user-select: none;
  -webkit-font-smoothing: antialiased;
}
/* ===== 画布区 ===== */
.canvas-viewport {
  position: fixed;
  inset: 0;
  overflow: hidden;
  cursor: grab;
}
.canvas-viewport.panning { cursor: grabbing; }
/* 拖动平移时整页都握拳（含页卡），照实时画布的做法 */
body.is-panning, body.is-panning * { cursor: grabbing !important; user-select: none !important; }
.canvas-world {
  position: absolute;
  left: 0; top: 0;
  transform-origin: 0 0;
}
.canvas-el {
  position: absolute;
}
/* ===== 页卡：圆角白底 + 阴影 + 下方「编号 名称」，与实时画布同一套类名 ===== */
.design-page {
  background: #fff;
  border-radius: var(--radius-md);
  overflow: hidden;
  box-shadow: var(--shadow-lg);
}
.design-page img {
  display: block;
  width: 100%;
  height: 100%;
}
/* 交互版：卡里的真实页面（srcdoc iframe）。默认不接鼠标（画布上平移缩放不受影响），
   页面里的画布桥报 hello（canvas-bridge）后放开；不带桥的页卡直接放开。
   高度必须撑满卡片（和实时画布一致），否则 iframe 默认只有 150px、页面内容被裁掉 */
.design-page iframe {
  display: block;
  width: 100%;
  height: 100%;
  border: 0;
  background: #fff;
  pointer-events: none;
}
.design-page iframe.interactive { pointer-events: auto; }
/* 没有快照的卡：卡片中间一行说明文字（白底上的深灰，保对比度） */
.page-missing {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  text-align: center;
  font-size: 14px;
  line-height: 22px;
  color: #595959;
}
/* 页卡标签：比实时画布略亮（名称用二级灰、编号用主题色 0.8 透明度）；清单写了标题色的卡仍用它自己的颜色 */
.page-label {
  position: absolute;
  bottom: -32px;
  left: 0;
  font-size: 12px;
  font-weight: 500;
  letter-spacing: 0.02em;
  line-height: 18px;
  color: var(--text-secondary);
  white-space: nowrap;
  display: flex;
  align-items: center;
  gap: 8px;
  transform: scale(var(--page-label-scale, 1));
  transform-origin: left top;
}
.page-label .label-num {
  font-family: var(--font-mono);
  font-size: 12px;
  color: var(--accent);
  opacity: 0.8;
}
.canvas-el[id^="page-"] { cursor: grab; }
.canvas-el[id^="page-"]:focus-visible { outline: 2px solid var(--accent); outline-offset: 4px; }
/* ===== 分组虚线框：标题色、红色附注，与实时画布同款 ===== */
.group-frame { pointer-events: none; }
.group-frame-border {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  border: calc(2px / var(--zoom, 1)) dashed rgba(200,155,108,0.45);
  border-radius: calc(18px / var(--zoom, 1));
}
.group-frame .group-frame-title {
  position: absolute;
  left: 0;
  bottom: calc(100% - var(--group-label-space, 0px) + 28px);
  transform: scale(var(--page-label-scale, 1));
  transform-origin: left bottom;
  font-size: 16px;
  font-weight: 600;
  line-height: 1.3;
  letter-spacing: 0.02em;
  color: var(--accent);
  white-space: nowrap;
}
.group-frame .group-frame-note { color: #F5222D; }
/* ===== 画布大标题：清单「名称」，画在第一个虚线框的框名上方，与实时画布同款 ===== */
.canvas-maintitle {
  position: absolute;
  pointer-events: none;
  transform: scale(var(--page-label-scale, 1));
  transform-origin: left bottom;
  font-size: 24px;
  font-weight: 600;
  line-height: 1.35;
  letter-spacing: 0.02em;
  color: var(--accent);
  white-space: pre-line;
  /* 宽随文字（最长的一行），只在 \n 处换行。查看器的 world 没有宽度（实时画布是 20000px），不写这条、
     绝对定位的可用宽度就是 0；也绝不把导出时量的 offsetWidth 写回盒宽——它取整，比文字窄零点几像素时
     最后一个字就被挤到下一行，压到下面的框名上 */
  width: max-content;
}
/* ===== 流程箭头：折线 + 标记 + 三角 + 文字，与实时画布同款。文字贴着靠箭头尖的一头，横线先上方、竖线先右侧 ===== */
.canvas-arrow { pointer-events: none; }
.arrow-label {
  position: absolute;
  padding: 0 6px;
  border-radius: 6px;
  color: var(--text-secondary);
  font-family: var(--font-sans);
  font-size: 22px;
  line-height: 30px;
  text-align: center;
  white-space: nowrap;
}
.arrow-label.is-on-line { background: var(--bg); }
.arrow-label.is-legacy { font-size: 12px; line-height: 16px; }
/* 竖线的文字竖排：一列一列排，一个字一格（行高同横排），列宽 34px，第一列贴着线、多出来的列向外排 */
.arrow-label.is-vertical { padding: 0; }
.arrow-col {
  position: absolute;
  top: 0;
  width: 34px;
}
/* ===== 右下角缩放控件 ===== */
.zoom-controls {
  position: fixed;
  bottom: 24px; right: 24px;
  display: flex;
  align-items: center;
  gap: 1px;
  z-index: 100;
  background: var(--bg-subtle);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  overflow: hidden;
  box-shadow: var(--shadow-md);
}
.zoom-btn {
  width: 36px; height: 36px;
  background: transparent;
  border: none;
  color: var(--text-secondary);
  font-size: 15px;
  font-family: var(--font-sans);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background var(--transition-fast), color var(--transition-fast);
}
.zoom-btn:hover { background: rgba(255,255,255,0.06); color: var(--text); }
.zoom-btn:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
/* 「显示整个画布」是文字按钮 */
.zoom-btn.is-text {
  width: auto;
  padding: 0 12px;
  font-size: 12px;
  font-weight: 600;
  border-left: 1px solid var(--border);
  white-space: nowrap;
}
.zoom-label {
  min-width: 52px; height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: var(--font-mono);
  font-size: 12px;
  color: var(--text-secondary);
  border-left: 1px solid var(--border);
  border-right: 1px solid var(--border);
}
/* ===== 左上角：目录按钮 + 画布标题块（标题块不交互） ===== */
.canvas-hud {
  position: fixed;
  top: 24px; left: 24px;
  z-index: 1200;
  display: flex;
  align-items: center;
  gap: var(--hud-gap);
  max-width: calc(100vw - 300px);
}
.dir-launcher {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: var(--hud-height);
  padding: 0 12px 0 11px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: rgba(30,30,29,0.92);
  color: var(--text);
  font-family: var(--font-sans);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.02em;
  white-space: nowrap;
  box-shadow: var(--shadow-sm);
  cursor: pointer;
  transition: background var(--transition-fast), border-color var(--transition-fast);
}
.dir-launcher:hover { background: var(--surface-raised); border-color: var(--border-hover); }
.dir-launcher:active { transform: translateY(1px); }
.dir-launcher:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.dir-launcher svg { flex: 0 0 auto; color: var(--accent); }
.dir-launcher-count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 5px;
  background: var(--accent-dim);
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 12px;
  font-weight: 600;
  line-height: 1;
}
.canvas-chip {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: var(--hud-height);
  padding: 0 12px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: rgba(30,30,29,0.92);
  box-shadow: var(--shadow-sm);
  font-size: 12px;
  min-width: 0;
  pointer-events: none;
}
.canvas-chip-title {
  font-weight: 600;
  letter-spacing: 0.02em;
  color: var(--text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
}
.canvas-chip-time {
  font-family: var(--font-mono);
  font-size: 12px;
  color: var(--text-secondary);
  white-space: nowrap;
}
/* ===== 右上角操作提示：鼠标移入画布时出现（和实时画布同一个位置；
   放左下角会在放大页卡时压在卡上，窄屏干脆藏掉） ===== */
.kbd-hint {
  position: fixed;
  top: 66px; right: 24px;
  z-index: 100;
  font-size: 12px;
  color: var(--text-secondary);
  display: flex;
  gap: 12px;
  opacity: 0;
  transition: opacity 0.4s ease;
  pointer-events: none;
}
.canvas-viewport:hover ~ .kbd-hint { opacity: 1; }
.kbd-hint kbd {
  font-family: var(--font-mono);
  padding: 2px 6px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 4px;
  font-size: 12px;
}
/* ===== 目录抽屉：样式照实时画布的 .dir-* ===== */
.dir-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1300;
  background: rgba(0,0,0,0.46);
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  transition: opacity var(--transition-normal), visibility 0s linear 0.2s;
}
.dir-backdrop.is-open {
  opacity: 1;
  visibility: visible;
  pointer-events: auto;
  transition: opacity var(--transition-normal), visibility 0s linear 0s;
}
.dir-panel {
  position: fixed;
  left: 0; top: 0; bottom: 0;
  z-index: 1400;
  width: var(--drawer-width);
  max-width: calc(100vw - 24px);
  display: flex;
  flex-direction: column;
  background: linear-gradient(180deg, #1a1a19 0%, #151514 100%);
  border-right: 1px solid var(--border);
  box-shadow: var(--shadow-lg);
  transform: translateX(-102%);
  visibility: hidden;
  pointer-events: none;
  transition: transform 280ms cubic-bezier(0.2,0.7,0.2,1), visibility 0s linear 280ms;
  font-family: var(--font-sans);
  color: var(--text);
  user-select: text;
  -webkit-user-select: text;
}
.dir-panel.is-open {
  transform: none;
  visibility: visible;
  pointer-events: auto;
  transition: transform 280ms cubic-bezier(0.2,0.7,0.2,1), visibility 0s linear 0s;
}
.dir-head {
  flex: 0 0 auto;
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 22px 20px 14px;
  border-bottom: 1px solid var(--border);
}
.dir-head-text { flex: 1 1 auto; min-width: 0; }
.dir-title {
  font-size: 18px;
  line-height: 27px;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: var(--text);
  word-break: break-word;
}
.dir-sub {
  margin-top: 5px;
  font-size: 12px;
  line-height: 18px;
  color: var(--text-secondary);
}
.dir-close {
  flex: 0 0 auto;
  width: 30px; height: 30px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px solid transparent;
  border-radius: 7px;
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
  transition: background var(--transition-fast), color var(--transition-fast), border-color var(--transition-fast);
}
.dir-close:hover { background: var(--surface); color: var(--text); border-color: var(--border); }
.dir-close:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.dir-search {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 8px;
  height: 38px;
  margin: 14px 20px 8px;
  padding: 0 8px 0 11px;
  border: 1px solid var(--border);
  border-radius: 9px;
  background: var(--surface);
  color: var(--text-secondary);
  transition: border-color var(--transition-fast), box-shadow var(--transition-fast), background var(--transition-fast);
}
.dir-search:focus-within {
  border-color: rgba(200,155,108,0.55);
  box-shadow: 0 0 0 3px var(--accent-dim);
  background: var(--surface-raised);
}
.dir-search svg { flex: 0 0 auto; }
.dir-search input {
  flex: 1 1 auto;
  min-width: 0;
  border: none;
  outline: none;
  background: transparent;
  color: var(--text);
  font-family: var(--font-sans);
  font-size: 12.5px;
  line-height: 18px;
}
.dir-search input::placeholder { color: var(--text-secondary); }
.dir-search input::-webkit-search-cancel-button { display: none; }
.dir-search kbd {
  flex: 0 0 auto;
  padding: 2px 5px;
  border: 1px solid var(--border);
  border-radius: 4px;
  background: var(--bg-subtle);
  color: var(--text-secondary);
  font-family: var(--font-mono);
  font-size: 12px;
  line-height: 1.4;
  white-space: nowrap;
}
.dir-search:focus-within kbd { display: none; }
.dir-search-clear {
  flex: 0 0 auto;
  width: 24px; height: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
}
.dir-search-clear:hover { background: var(--surface-raised); color: var(--text); }
.dir-search-clear:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.dir-search-clear[hidden] { display: none; }
.dir-scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding: 4px 12px 10px;
  scrollbar-width: thin;
  scrollbar-color: rgba(255,255,255,0.14) transparent;
}
.dir-scroll::-webkit-scrollbar { width: 8px; }
.dir-scroll::-webkit-scrollbar-thumb {
  border: 2px solid transparent;
  border-radius: 8px;
  background: rgba(255,255,255,0.14);
  background-clip: padding-box;
}
.dir-group { margin-top: 8px; }
.dir-group[hidden] { display: none !important; }
/* 框名是个按钮：点一下飞到这个框 */
.dir-group-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 8px 8px 6px;
  border: none;
  border-radius: 6px;
  background: transparent;
  font-family: var(--font-sans);
  font-size: 12px;
  line-height: 17px;
  font-weight: 600;
  letter-spacing: 0.08em;
  color: var(--text-secondary);
  text-align: left;
  cursor: pointer;
  transition: background var(--transition-fast), color var(--transition-fast);
}
.dir-group-head:hover { background: var(--surface); color: var(--text); }
.dir-group-head:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.dir-group-count {
  padding: 1px 5px;
  border: 1px solid var(--border);
  border-radius: 4px;
  background: var(--surface);
  color: var(--text-secondary);
  font-family: var(--font-mono);
  font-size: 12px;
  letter-spacing: 0;
}
.dir-item {
  display: flex;
  align-items: center;
  gap: 9px;
  width: 100%;
  padding: 8px 9px;
  border: 1px solid transparent;
  border-radius: 8px;
  background: transparent;
  color: var(--text-secondary);
  font-family: var(--font-sans);
  font-size: 12.5px;
  line-height: 19px;
  text-align: left;
  cursor: pointer;
  user-select: none;
  -webkit-user-select: none;
  transition: background var(--transition-fast), color var(--transition-fast);
}
.dir-item + .dir-item { margin-top: 1px; }
.dir-item:hover { background: var(--surface); color: var(--text); }
.dir-item:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.dir-item[hidden] { display: none !important; }
.dir-ic {
  flex: 0 0 16px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-secondary);
}
.dir-item:hover .dir-ic { color: var(--accent); }
.dir-name {
  flex: 1 1 auto;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.dir-badge {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 6px;
  border: 1px solid rgba(200,155,108,0.25);
  border-radius: 4px;
  background: var(--accent-dim);
  color: var(--accent);
  font-size: 12px;
  line-height: 16px;
  font-weight: 600;
  letter-spacing: 0.02em;
}
.dir-empty {
  padding: 26px 12px;
  text-align: center;
  font-size: 12px;
  line-height: 18px;
  color: var(--text-secondary);
}
.dir-empty[hidden] { display: none; }
.dir-foot {
  flex: 0 0 auto;
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 12px 20px 16px;
  border-top: 1px solid var(--border);
  background: rgba(0,0,0,0.08);
  font-size: 12px;
  line-height: 18px;
  color: var(--text-secondary);
}
.dir-foot p { flex: 1 1 auto; margin: 0; }
.dir-foot-dot {
  flex: 0 0 auto;
  width: 5px; height: 5px;
  margin-top: 6px;
  border-radius: 50%;
  background: var(--accent);
}
.dir-foot kbd {
  flex: 0 0 auto;
  padding: 2px 5px;
  border: 1px solid var(--border);
  border-radius: 4px;
  background: var(--surface);
  color: var(--text-secondary);
  font-family: var(--font-mono);
  font-size: 12px;
  line-height: 1.4;
}
@media (max-width: 520px) {
  .dir-panel { width: calc(100vw - 16px); }
  .canvas-hud { top: 16px; left: 16px; max-width: calc(100vw - 220px); }
  /* 窄屏上标题块放不下「标题 + 时间」：藏起时间，把位置让给画布标题 */
  .canvas-chip-time { display: none; }
  /* 操作提示在窄屏上也藏掉：触屏用不上滚轮/双指的说法，还压画布 */
  .kbd-hint { display: none; }
}
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation: none !important; transition: none !important; }
}
/* ===== 笔记（第二期）：角标 + 只读笔记区。类名用 enote- 前缀，不和上面的类名混用 =====
   外观对齐实时画布的 .note-panel / .note-badge（画布.css 那份样式表不在导出文件里，
   这里按默认浅色重写一份）：白底深字、贴卡右缘一条 2px 深灰竖线、透明底红色线条的
   「圆圈 + 数字」角标（和实时画布同一个红，改配色两边一起改）；面板 z-index 30、角标 40，
   和实时画布一样「角标在笔记区之上」 */
.enote-badge-wrap {
  position: absolute;
  z-index: 40;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  margin: -10px 0 0 -10px;
  box-sizing: border-box;
  padding: 0;
  border: 1px solid #F5222D;
  border-radius: 50%;
  background: transparent;
  color: #F5222D;
  font-family: var(--font-sans);
  font-size: 12px;
  font-weight: 600;
  line-height: 1;
  text-align: center;
  cursor: pointer;
}
.enote-badge-wrap:hover { border-color: #CF1322; color: #CF1322; }
.enote-badge-wrap:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.enote-panel {
  position: absolute;
  z-index: 30;
  display: flex;
  flex-direction: column;
  background: #ffffff;
  border: 1px solid rgba(0,0,0,0.12);
  border-left: 2px solid #4b4b4b;
  border-radius: 0 var(--radius-md) var(--radius-md) 0;
  box-shadow: 10px 0 26px rgba(0,0,0,0.18), 3px 0 10px rgba(0,0,0,0.14);
  overflow: hidden;
  color: #1f1f1f;
  user-select: text;
  -webkit-user-select: text;
  cursor: auto;
}
.enote-panel[hidden] { display: none; }
.enote-head {
  flex: 0 0 auto;
  padding: 14px 16px 12px;
  border-bottom: 1px solid rgba(31,31,31,0.14);
}
.enote-crumb {
  font-size: 11px;
  line-height: 16px;
  color: rgba(31,31,31,0.62);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.enote-name {
  margin-top: 3px;
  font-size: 16px;
  line-height: 22px;
  font-weight: 600;
  color: #1f1f1f;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.enote-key {
  margin-top: 5px;
  font-family: var(--font-mono);
  font-size: 10.5px;
  line-height: 15px;
  color: rgba(31,31,31,0.55);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.enote-body {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overflow-x: auto;
  overscroll-behavior: contain;
  padding: 14px 16px;
  scrollbar-width: thin;
  scrollbar-color: rgba(31,31,31,0.2) transparent;
}
.enote-body::-webkit-scrollbar { width: 8px; }
.enote-body::-webkit-scrollbar-thumb {
  border: 2px solid transparent;
  border-radius: 8px;
  background: rgba(31,31,31,0.2);
  background-clip: padding-box;
}
/* 笔记正文：导出时渲染好的 HTML（渲染器只放行安全子集），排版同实时画布的 .note-md，
   颜色按默认浅色（白底深字）固定 */
.enote-body .note-md { font-size: 16px; line-height: 1.7; color: #1f1f1f; word-break: break-word; }
.enote-body .note-md > :first-child { margin-top: 0; }
.enote-body .note-md > :last-child { margin-bottom: 0; }
/* ===== 块级结构：渲染结果给每个块级单元套一层
   <div class="note-block" data-u="序号" data-type="p|h|quote|table|code|frag|hr|list">，
   列表项里内容套 <div class="note-li-body">。两种结构都要成立：
   · 无滚动的块（p / h / quote / hr / frag）：.note-block 自身无边距、无内边距，
     内层元素的外边距照常塌穿到块外——块与块之间、首尾的间距和旧结构完全一样；
   · 横滚的块（list / table / code）：overflow-x:auto 形成 BFC、内外边距不再塌穿，
     所以内层 ul / ol / table / pre 的外边距清零，间距写在 .note-block 上
     （数值 = 旧结构里这三种块的 10px 0）；文字照常换行，放不下时这一块自己
     横向滚动，面板正文区不横向滚（旧结构没有 .note-block 包裹，宽内容由上面
     .enote-body 的 overflow-x:auto 兜底）；
   · .note-li-body 是无样式包裹层（div 本身就块级、无外边距），不改变列表项排版。 */
.enote-body .note-md > .note-block { margin: 0; }
.enote-body .note-md > .note-block[data-type="list"],
.enote-body .note-md > .note-block[data-type="table"],
.enote-body .note-md > .note-block[data-type="code"] {
  margin: 10px 0;
  overflow-x: auto;
  /* 不断词：长网址 / 长词保持完整，放不下时这一块横向滚动（两个字段都可继承，
     列表项、单元格、代码里的文字一并生效）；中文按字换行不受影响 */
  word-break: normal;
  overflow-wrap: normal;
}
.enote-body .note-md > .note-block[data-type="list"] > ul,
.enote-body .note-md > .note-block[data-type="list"] > ol,
.enote-body .note-md > .note-block[data-type="table"] > table,
.enote-body .note-md > .note-block[data-type="code"] > pre { margin: 0; }
.enote-body .note-md > .note-block:first-child,
.enote-body .note-md > .note-block:first-child > :first-child { margin-top: 0; }
.enote-body .note-md > .note-block:last-child,
.enote-body .note-md > .note-block:last-child > :last-child { margin-bottom: 0; }
/* 标题按层级缩进（同实时画布）：一级和正文齐，之后每深一级往右 16px；层级来自
   渲染器给标题块写的 data-level */
.enote-body .note-md > .note-block[data-type="h"][data-level="2"] { margin-left: 16px; }
.enote-body .note-md > .note-block[data-type="h"][data-level="3"] { margin-left: 32px; }
.enote-body .note-md > .note-block[data-type="h"][data-level="4"] { margin-left: 48px; }
.enote-body .note-md > .note-block[data-type="h"][data-level="5"] { margin-left: 64px; }
.enote-body .note-md > .note-block[data-type="h"][data-level="6"] { margin-left: 80px; }
.enote-body .note-md h1,
.enote-body .note-md h2,
.enote-body .note-md h3,
.enote-body .note-md h4,
.enote-body .note-md h5,
.enote-body .note-md h6 { margin: 16px 0 10px; font-weight: 600; line-height: 1.45; color: #1f1f1f; }
.enote-body .note-md h1 { font-size: 26px; }
.enote-body .note-md h2 { font-size: 22px; }
.enote-body .note-md h3 { font-size: 19px; }
.enote-body .note-md h4 { font-size: 17px; }
.enote-body .note-md h5 { font-size: 16px; }
.enote-body .note-md h6 { font-size: 16px; color: rgba(31,31,31,0.78); }
.enote-body .note-md p { margin: 10px 0; }
.enote-body .note-md ul,
.enote-body .note-md ol { margin: 10px 0; padding-left: 26px; }
.enote-body .note-md li { margin: 3px 0; }
.enote-body .note-md blockquote {
  margin: 8px 0;
  padding: 6px 12px;
  border-left: 3px solid rgba(31,31,31,0.45);
  background: rgba(31,31,31,0.05);
  color: rgba(31,31,31,0.82);
}
.enote-body .note-md blockquote p { margin: 2px 0; }
.enote-body .note-md pre {
  margin: 10px 0;
  padding: 10px 12px;
  background: rgba(31,31,31,0.07);
  border: 1px solid rgba(31,31,31,0.14);
  border-radius: var(--radius-sm);
  overflow-x: auto;
}
.enote-body .note-md code { font-family: var(--font-mono); font-size: 13.5px; }
.enote-body .note-md pre code { padding: 0; background: none; border: 0; }
.enote-body .note-md p code,
.enote-body .note-md li code,
.enote-body .note-md td code,
.enote-body .note-md th code { padding: 1px 5px; background: rgba(31,31,31,0.08); border: 1px solid rgba(31,31,31,0.14); border-radius: 4px; }
.enote-body .note-md table { border-collapse: collapse; margin: 10px 0; max-width: 100%; font-size: 15px; display: block; overflow-x: auto; }
.enote-body .note-md th,
.enote-body .note-md td { border: 1px solid rgba(31,31,31,0.18); padding: 5px 9px; text-align: left; }
.enote-body .note-md th { background: rgba(31,31,31,0.06); font-weight: 600; }
.enote-body .note-md hr { margin: 12px 0; border: 0; border-top: 1px solid rgba(31,31,31,0.2); }
.enote-body .note-md a { color: #6b5742; }
.enote-body .note-md img { max-width: 100%; }
.enote-body .note-md del { color: rgba(31,31,31,0.55); }
.enote-body .note-md mark { background: rgba(200,155,108,0.35); color: inherit; }
.enote-body .note-md sub,
.enote-body .note-md sup { font-size: 75%; line-height: 0; }
/* x-html 片段：sandbox="allow-same-origin" 的 srcdoc iframe（没有 allow-scripts，
   片段里的脚本不会执行、样式也出不来）；宽度撑满，高度由查看器脚本在 load 后
   按内容调，读不到就用 260px、框内滚动 */
.enote-body .note-md iframe.enote-frag {
  display: block;
  width: 100%;
  height: 260px;
  border: 1px solid rgba(31,31,31,0.14);
  border-radius: var(--radius-sm);
  background: #fff;
}
/* x-page 页面嵌入：导出时渲染好的只读块（标题条 + 按页面比例缩放的 iframe）。
   iframe 的 src 是内部记号（canvas-page:页路径[?scene=状态]），查看器按记号从页面池
   挂 srcdoc，和页卡同一套（参数垫片 + canvas=1）；嵌入块静置只读、不接鼠标，
   要体验交互去画布上那张卡。页面没拼进文件时占位说明替代 iframe */
.enote-body .note-md .note-page {
  margin: 10px 0;
  border: 1px solid rgba(31,31,31,0.14);
  border-radius: var(--radius-sm);
  background: #fff;
  overflow: hidden;
}
.enote-body .note-md .note-page-head {
  padding: 6px 10px;
  font-size: 13px;
  line-height: 18px;
  font-weight: 600;
  color: rgba(31,31,31,0.72);
  background: rgba(31,31,31,0.05);
  border-bottom: 1px solid rgba(31,31,31,0.1);
}
.enote-body .note-md .note-page-body { position: relative; overflow: hidden; }
.enote-body .note-md .note-page-frame {
  display: block;
  border: 0;
  background: #fff;
  pointer-events: none;
}
.enote-body .note-md .note-page-missing {
  padding: 12px 10px;
  font-size: 13px;
  line-height: 20px;
  color: #595959;
}`;

  /* ═══ 查看器脚本（原样进导出文件）═══
   读 #canvasData 里的场景数据建 DOM、接管缩放平移与目录抽屉。
   注意：这段字符串里不用反引号和插值（为了能放进本文件的模板字符串），
   也不出现字面的脚本收尾标签（文档里的收尾标签都拆成字符串拼接） */
  const VIEWER_JS = `(function () {
  'use strict';
  var dataNode = document.getElementById('canvasData');
  var data = JSON.parse(dataNode.textContent);
  var scene = data.scene;
  var T = data.strings || {};
  /* 文字模板里的 {xx} 占位 */
  var fill = function (text, values) {
    return Object.keys(values).reduce(function (t, k) { return t.split('{' + k + '}').join(String(values[k])); }, String(text === undefined || text === null ? '' : text));
  };
  var viewport = document.getElementById('viewport');
  var world = document.getElementById('world');
  var zoomLabel = document.getElementById('zoomLabel');
  var MIN_ZOOM = 0.02, MAX_ZOOM = 2;      /* 快照是 2 倍密度，放到 2 倍就是原始清晰度 */
  var panX = 0, panY = 0, zoom = 1;
  var reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var SVG_NS = 'http://www.w3.org/2000/svg';
  var cardEls = [];

  function make(tag, cls, parent) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (parent) parent.appendChild(n);
    return n;
  }
  function svg(tag, attrs, parent) {
    var n = document.createElementNS(SVG_NS, tag);
    for (var k in attrs) { if (attrs[k] !== undefined && attrs[k] !== null) n.setAttribute(k, attrs[k]); }
    if (parent) parent.appendChild(n);
    return n;
  }
  function setBox(el, b) {
    el.style.left = b.x + 'px';
    el.style.top = b.y + 'px';
    el.style.width = b.w + 'px';
    el.style.height = b.h + 'px';
  }

  /* ===== 视图变换：与实时画布一致，页卡编号与框线虚线宽随缩放反向缩放 ===== */
  function apply() {
    world.style.transform = 'translate(' + panX + 'px,' + panY + 'px) scale(' + zoom + ')';
    world.style.setProperty('--page-label-scale', Math.min(8, 1 / zoom));
    world.style.setProperty('--zoom', zoom);
    zoomLabel.textContent = Math.round(zoom * 100) + '%';
    grid();
  }
  function grid() {
    /* 缩得很小时点阵淡出（间距 6px 以下不画，9px 以下用一半强度），
       整图取景时满屏细点会连成明显的编织纹 */
    var g = 40 * zoom;
    if (g < 6) {
      viewport.style.backgroundImage = 'none';
      return;
    }
    var dim = g < 9 ? 'rgba(255,255,255,0.02)' : 'var(--grid-color)';
    viewport.style.backgroundImage = 'radial-gradient(circle, ' + dim + ' 0.8px, transparent 0.8px)';
    viewport.style.backgroundSize = g + 'px ' + g + 'px';
    viewport.style.backgroundPosition = (panX % g) + 'px ' + (panY % g) + 'px';
  }
  function fly(tz, tx, ty) {
    /* prefers-reduced-motion：状态直接到位，不飞 */
    if (reduceMotion) { zoom = tz; panX = tx; panY = ty; apply(); return; }
    var sz = zoom, sx = panX, sy = panY, t0 = performance.now(), D = 350;
    var step = function (t) {
      var k = Math.min(1, (t - t0) / D);
      var e = 1 - Math.pow(1 - k, 3);
      zoom = sz + (tz - sz) * e;
      panX = sx + (tx - sx) * e;
      panY = sy + (ty - sy) * e;
      apply();
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  function flyToBox(b, margin) {
    if (!b || !(b.w > 0) || !(b.h > 0)) return;
    var vw = viewport.clientWidth, vh = viewport.clientHeight;
    var fit = Math.min((vw - margin * 2) / b.w, (vh - margin * 2) / b.h);
    var tz = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, fit));
    fly(tz, vw / 2 - (b.x + b.w / 2) * tz, vh / 2 - (b.y + b.h / 2) * tz);
  }
  /* 首屏取景：整张画布居中，左上角给目录按钮和标题块留安全区；
     窄屏（手机）上左上角只有竖排的顶部控件，左边留 16px 就够，不然画布会被挤出屏幕右边。
     「显示整个画布」（zoomReset）和双击空白都走这里：整图取景也是缩放，收起笔记区
     （隐藏规则和 zoomAt 一致；首屏调用时笔记区还没开，等于空操作） */
  function fitView() {
    closeNotePanel();
    var b = scene.bounds;
    if (!b || !(b.w > 0) || !(b.h > 0)) { apply(); return; }
    var narrow = viewport.clientWidth < 700;
    var safeLeft = narrow ? 16 : 140;
    var safeTop = 84;
    var availW = Math.max(320, viewport.clientWidth - safeLeft - 40);
    var availH = Math.max(240, viewport.clientHeight - safeTop - 40);
    zoom = Math.min(1, Math.max(MIN_ZOOM, Math.min(availW / b.w, availH / b.h)));
    panX = safeLeft + (availW - b.w * zoom) / 2 - b.x * zoom;
    panY = safeTop + (availH - b.h * zoom) / 2 - b.y * zoom;
    apply();
  }
  function focusCard(el) {
    flyToBox({ x: parseFloat(el.style.left), y: parseFloat(el.style.top), w: el.offsetWidth, h: el.offsetHeight }, 120);
  }

  /* ===== 拖动平移 ===== */
  var isPanning = false, panPending = false, panPointerId = null;
  var panSX = 0, panSY = 0, panStartX = 0, panStartY = 0, suppressDbl = 0;
  function interactive(target) {
    return target instanceof Element &&
      !!target.closest('button, a, input, textarea, select, [contenteditable], .zoom-controls, .canvas-hud, .dir-panel');
  }
  function endPan(pointerId) {
    if (pointerId !== undefined && panPointerId !== null && pointerId !== panPointerId) return;
    panPending = false;
    isPanning = false;
    panPointerId = null;
    viewport.classList.remove('panning');
    document.body.classList.remove('is-panning');
  }
  viewport.addEventListener('pointerdown', function (e) {
    if (e.button !== 0 || !e.isPrimary) return;
    if (interactive(e.target)) return;
    if (noteOpen && notePanel.contains(e.target)) return;   /* 笔记区里按下：留给面板（选字 / 滚动），不平移 */
    panPending = true;
    panPointerId = e.pointerId;
    panStartX = e.clientX;
    panStartY = e.clientY;
  });
  window.addEventListener('pointermove', function (e) {
    if (!panPending || e.pointerId !== panPointerId) return;
    if (!isPanning) {
      if (Math.hypot(e.clientX - panStartX, e.clientY - panStartY) < 4) return;
      isPanning = true;
      closeNotePanel();                     /* 开始拖动平移：收起笔记区（隐藏规则和画布一致） */
      suppressDbl = performance.now() + 300;
      viewport.classList.add('panning');
      document.body.classList.add('is-panning');
      panSX = panStartX - panX;
      panSY = panStartY - panY;
    }
    panX = e.clientX - panSX;
    panY = e.clientY - panSY;
    apply();
  });
  window.addEventListener('pointerup', function (e) { endPan(e.pointerId); });
  window.addEventListener('pointercancel', function (e) { endPan(e.pointerId); });
  window.addEventListener('blur', function () { endPan(); });

  /* ===== 滚轮：双指平移；Ctrl/⌘+滚轮与普通滚轮缩放（以指针为中心） ===== */
  viewport.addEventListener('wheel', function (e) {
    /* 笔记区开着时落在面板上的滚轮留给面板自己滚内容，不缩放不平移 */
    if (noteOpen && e.target instanceof Element && notePanel.contains(e.target)) return;
    closeNotePanel();                       /* 滚轮就是缩放 / 平移意图：收起笔记区 */
    e.preventDefault();
    var rect = viewport.getBoundingClientRect();
    if (e.ctrlKey || e.metaKey) {
      var mx = e.clientX - rect.left, my = e.clientY - rect.top;
      var wx = (mx - panX) / zoom, wy = (my - panY) / zoom;
      var factor = e.deltaY > 0 ? 0.95 : 1.05;
      zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom * factor));
      panX = mx - wx * zoom;
      panY = my - wy * zoom;
    } else {
      var hasX = Math.abs(e.deltaX) > 0.5;
      if (hasX || Math.abs(e.deltaX) > Math.abs(e.deltaY) * 0.3) {
        panX -= e.deltaX;
        panY -= e.deltaY;
      } else {
        var mx2 = e.clientX - rect.left, my2 = e.clientY - rect.top;
        var wx2 = (mx2 - panX) / zoom, wy2 = (my2 - panY) / zoom;
        var factor2 = e.deltaY > 0 ? 0.95 : 1.05;
        zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom * factor2));
        panX = mx2 - wx2 * zoom;
        panY = my2 - wy2 * zoom;
      }
    }
    apply();
  }, { passive: false });

  /* ===== 触屏双指缩放 + 平移 ===== */
  var lastPinchDist = null, lastPinchCenter = null;
  viewport.addEventListener('touchstart', function (e) {
    if (e.touches.length === 2) {
      var t0 = e.touches[0], t1 = e.touches[1];
      lastPinchDist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
      lastPinchCenter = { x: (t0.clientX + t1.clientX) / 2, y: (t0.clientY + t1.clientY) / 2 };
      e.preventDefault();
    }
  }, { passive: false });
  viewport.addEventListener('touchmove', function (e) {
    if (e.touches.length !== 2) return;
    e.preventDefault();
    /* 两根手指落在笔记区上：交给浏览器滚面板，不参与捏合也不收起 */
    if (noteOpen && e.target instanceof Element && notePanel.contains(e.target)) return;
    closeNotePanel();                       /* 开始捏合 / 双指平移：收起笔记区 */
    var t0 = e.touches[0], t1 = e.touches[1];
    var dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
    var center = { x: (t0.clientX + t1.clientX) / 2, y: (t0.clientY + t1.clientY) / 2 };
    if (lastPinchDist > 0) {
      var r = viewport.getBoundingClientRect();
      var mx = center.x - r.left, my = center.y - r.top;
      var wx = (mx - panX) / zoom, wy = (my - panY) / zoom;
      zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom * Math.pow(dist / lastPinchDist, 0.6)));
      panX = mx - wx * zoom;
      panY = my - wy * zoom;
    }
    if (lastPinchCenter) {
      panX += center.x - lastPinchCenter.x;
      panY += center.y - lastPinchCenter.y;
    }
    lastPinchDist = dist;
    lastPinchCenter = center;
    apply();
  }, { passive: false });
  viewport.addEventListener('touchend', function (e) {
    if (e.touches.length < 2) { lastPinchDist = null; lastPinchCenter = null; }
  });

  /* ===== 缩放按钮与双击 ===== */
  function zoomAt(factor) {
    closeNotePanel();                       /* 缩放：收起笔记区（隐藏规则和画布一致） */
    var cx = viewport.clientWidth / 2, cy = viewport.clientHeight / 2;
    var wx = (cx - panX) / zoom, wy = (cy - panY) / zoom;
    zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom * factor));
    panX = cx - wx * zoom;
    panY = cy - wy * zoom;
    apply();
  }
  document.getElementById('zoomIn').addEventListener('click', function () { zoomAt(1.25); });
  document.getElementById('zoomOut').addEventListener('click', function () { zoomAt(0.8); });
  /* 「显示整个画布」也是缩放：fitView 里收起笔记区（和 zoomAt 同一规则） */
  document.getElementById('zoomReset').addEventListener('click', function () { fitView(); });
  /* 双击空白处回到整图（页卡上的双击在页卡里处理，不会到这里；角标上的双击也不动视图） */
  viewport.addEventListener('dblclick', function (e) {
    if (performance.now() < suppressDbl) return;
    if (e.target instanceof Element && e.target.closest('.enote-badge-wrap')) return;
    /* 只读笔记区里双击是选字，不是视图操作：不动视图 */
    if (noteOpen && notePanel.contains(e.target)) return;
    if (e.target instanceof Element && e.target.closest('.canvas-el[id^="page-"]')) return;
    fitView();
  });

  /* ===== 建画布 DOM：虚线框 → 箭头 → 页卡 → 大标题（和导出图的绘制次序一致） ===== */
  (scene.titles || []).forEach(function (t) {
    var el = make('div', 'canvas-el canvas-maintitle', world);
    /* 只摆位置，不写宽高：宽高随文字（样式表 width: max-content），和实时画布一样；
       t.w / t.h 是导出时取整量出来的，只给导出算范围用 */
    el.style.left = t.x + 'px';
    el.style.top = t.y + 'px';
    el.style.fontSize = ((t.size || 24)) + 'px';
    if (t.color) el.style.color = t.color;
    el.textContent = t.text || '';
  });
  (scene.frames || []).forEach(function (f) {
    var el = make('div', 'canvas-el group-frame', world);
    setBox(el, f);
    var labelSpace = f.labelSpace || 0;
    el.style.setProperty('--group-label-space', labelSpace + 'px');
    make('div', 'group-frame-border', el).style.top = labelSpace + 'px';
    var title = make('div', 'group-frame-title', el);
    if (f.titleColor) title.style.color = f.titleColor;
    title.appendChild(document.createTextNode(f.title || ''));
    if (f.note) {
      var note = make('span', 'group-frame-note', title);
      if (f.noteColor) note.style.color = f.noteColor;
      note.textContent = f.note;
    }
  });
  /* 连线分四层建：线 → 标记 → 箭头尖 → 文字（和导出图的绘制次序一致）。标记（尤其是空心圆环）要盖在所有线的上面 */
  var arrows = (scene.arrows || []).map(function (a) {
    var el = make('div', 'canvas-el canvas-arrow', world);
    setBox(el, a);
    var box = svg('svg', {
      width: a.w, height: a.h, viewBox: '0 0 ' + a.w + ' ' + a.h, fill: 'none',
      'aria-hidden': 'true', style: 'position:absolute;inset:0;overflow:visible;'
    }, el);
    (a.lines || []).forEach(function (line) {
      svg('line', {
        x1: line.x1, y1: line.y1, x2: line.x2, y2: line.y2,
        stroke: line.stroke, 'stroke-width': 2, 'stroke-linecap': 'round'
      }, box);
    });
    if (a.path) {
      /* 流程箭头的折线（带圆角、跨线弧、断口）是一条路径；走不通的兜底连线、自动流转的线是虚线 */
      var line = { d: a.path, stroke: a.pathStroke, 'stroke-width': 2, fill: 'none',
        'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
      if (a.dashed || a.auto) line['stroke-dasharray'] = '6 6';
      svg('path', line, box);
    }
    return { a: a, el: el, box: box };
  });
  arrows.forEach(function (item) {
    /* 标记：分叉圆点（实心）；多线相连的圆环（画布底色填充、描边） */
    (item.a.dots || []).forEach(function (dot) {
      var attrs = { cx: dot.x, cy: dot.y, r: dot.r, fill: dot.fill };
      if (dot.kind === 'ring') { attrs.stroke = dot.stroke; attrs['stroke-width'] = 2.5; }
      svg('circle', attrs, item.box);
    });
  });
  arrows.forEach(function (item) {
    (item.a.heads || []).forEach(function (head) {
      if (!head.points || head.points.length < 6) return;
      var p = head.points;
      svg('path', {
        d: 'M' + p[0] + ' ' + p[1] + ' L' + p[2] + ' ' + p[3] + ' L' + p[4] + ' ' + p[5] + ' Z',
        fill: head.fill
      }, item.box);
    });
  });
  arrows.forEach(function (item) {
    var a = item.a;
    var el = item.el;
    var rows = (a.rows && a.rows.length) ? a.rows : [];
    if (!(rows.length && a.label)) return;
    var labelEl;
    if (a.label.legacy) {
      /* 旧式连线：一行小字，居中、贴顶 */
      labelEl = make('div', 'arrow-label is-legacy' + (a.label.onLine ? ' is-on-line' : ''), el);
      labelEl.style.left = a.label.x + 'px';
      labelEl.style.top = a.label.y + 'px';
      labelEl.style.transform = 'translateX(-50%)';
      labelEl.textContent = rows.join(' ');
    } else if (a.label.vertical) {
      /* 竖线的文字竖排（v1.12）：rows 是一列一列的文字，一列一个 div、一个字一格；第一列贴着线，多出来的列向外排 */
      labelEl = make('div', 'arrow-label is-vertical' + (a.label.onLine ? ' is-on-line' : ''), el);
      labelEl.style.left = a.label.x + 'px';
      labelEl.style.top = a.label.y + 'px';
      labelEl.style.width = a.label.w + 'px';
      labelEl.style.height = a.label.h + 'px';
      var cols = rows.length;
      rows.forEach(function (col, c) {
        var colEl = make('div', 'arrow-col', labelEl);
        colEl.style.left = ((a.label.side < 0 ? cols - 1 - c : c) * 34) + 'px';
        Array.prototype.forEach.call(col, function (ch) {
          make('div', null, colEl).textContent = ch;
        });
      });
    } else {
      /* 流程箭头：文字框的位置、大小由引擎量好记在场景里（元素内坐标），一折行一个 div */
      labelEl = make('div', 'arrow-label' + (a.label.onLine ? ' is-on-line' : ''), el);
      labelEl.style.left = a.label.x + 'px';
      labelEl.style.top = a.label.y + 'px';
      labelEl.style.width = a.label.w + 'px';
      labelEl.style.height = a.label.h + 'px';
      rows.forEach(function (row) {
        var rowEl = make('div', null, labelEl);
        rowEl.textContent = row;
      });
    }
    /* 文字颜色（清单的 箭头文字色、分支里的 文字色）：没写沿用样式表。用属性赋值，写错的值被样式表忽略 */
    if (a.labelColor) labelEl.style.color = a.labelColor;
  });
  (scene.cards || []).forEach(function (c, i) {
    var el = make('div', 'canvas-el', world);
    el.id = 'page-' + (i + 1);
    setBox(el, c);
    el.setAttribute('data-file', c.file || '');
    el.setAttribute('data-src', c.src || '');
    if (c.annot) el.setAttribute('data-annot', '1');
    var name = c.text || c.file || '';
    var actionText = (T.cardAction || '') + '：' + (c.num || '') + ' ' + name;
    el.setAttribute('tabindex', '0');
    el.setAttribute('role', 'button');
    el.setAttribute('aria-label', actionText);
    el.title = actionText;
    var page = make('div', 'design-page', el);
    page.style.width = c.w + 'px';
    page.style.height = c.pageH + 'px';
    /* 交互卡（页面拼进了文件）与快照卡（打包失败 / 标注卡）二选一。
       交互卡先留白底，进视野才挂 srcdoc（见下面的懒挂载）：
       84 张卡的真页面不会在打开文件的那一刻全部跑起来 */
    var liveEntry = (c.page && scene.pages && scene.pages[c.page] && scene.pages[c.page].html) ? scene.pages[c.page] : null;
    if (liveEntry) {
      el._live = true;
      el._liveBridge = !!liveEntry.bridge;
      el.setAttribute('data-page', c.page);
      el.setAttribute('data-params', String(c.src || '').indexOf('?') >= 0 ? String(c.src).slice(String(c.src).indexOf('?') + 1) : '');
      el._pageName = name;
    }
    /* 快照按键取自 scene.snapshots：同一快照在文件里只有一份，多张卡共用 */
    var shot = c.snapshot ? (scene.snapshots || {})[c.snapshot] : '';
    if (liveEntry) {
      /* 交互卡：不嵌快照 */
    } else if (shot) {
      var img = document.createElement('img');
      img.src = shot;
      img.alt = name;
      img.setAttribute('decoding', 'async');
      img.draggable = false;
      page.appendChild(img);
    } else {
      var miss = make('div', 'page-missing', page);
      miss.textContent = (T.noSnapshot || '') + '：' + (c.file || '');
    }
    var label = make('div', 'page-label', el);
    if (c.labelColor) label.style.color = c.labelColor;
    var num = make('span', 'label-num', label);
    num.textContent = c.num || '';
    label.appendChild(document.createTextNode(name));
    /* 双击 / 回车 / 空格：动画放大并居中到这张卡 */
    el.addEventListener('dblclick', function (e) { e.stopPropagation(); focusCard(el); });
    el.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); focusCard(el); }
    });
    cardEls.push(el);
  });

  /* ===== 交互版：真页面卡（scene.pages 有模板的卡） =====
     srcdoc 模板里埋着参数占位符（@@CANVAS_PARAMS@@，与 资源/导出打包.js 一致），
     挂载时换成 "?canvas=1[&卡片的参数]"——画布桥靠 canvas=1 激活，
     页面靠它读到自己的参数状态。进视野才挂（IntersectionObserver），
     双击聚焦的卡立即挂；卡内跳转（canvas-nav 消息）换 srcdoc 换卡。
     页面桥的 hello（canvas-bridge）后放开 iframe 鼠标；不带桥的页卡直接放开。
     Ctrl/⌘+滚轮缩放、拖动/捏合的指针转发、双击放大：消息处理见下面的路由。 */
  var PARAM_TOKEN = '@@CANVAS_PARAMS@@';
  function srcdocFor(el) {
    var pagePath = el.getAttribute('data-page') || '';
    var entry = (scene.pages || {})[pagePath];
    if (!entry || !entry.html) return '';
    var params = el.getAttribute('data-params') || '';
    var q = params ? ('?canvas=1&' + params) : '?canvas=1';
    var qEsc = JSON.stringify(q).slice(1, -1);
    return entry.html.replace(PARAM_TOKEN, function () { return qEsc; });
  }
  function mountFrame(el) {
    var page = el.querySelector('.design-page');
    if (!page) return;
    if (el._iframe && el._iframe.parentNode) el._iframe.parentNode.removeChild(el._iframe);
    var f = document.createElement('iframe');
    f.setAttribute('title', el._pageName || '');
    f.srcdoc = srcdocFor(el);
    page.appendChild(f);
    el._iframe = f;
    if (!el._liveBridge) f.classList.add('interactive');
  }
  /* 懒挂载：进视野（rootMargin 120%）才挂 srcdoc；没有 IntersectionObserver 的
     浏览器一次性全挂（兜底路径，现代浏览器都走 IO） */
  if ('IntersectionObserver' in window) {
    var liveIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        var el = en.target;
        liveIO.unobserve(el);
        if (el._liveMounted) return;
        el._liveMounted = true;
        mountFrame(el);
      });
    }, { root: viewport, rootMargin: '120% 120%' });
    cardEls.forEach(function (el) { if (el._live) liveIO.observe(el); });
  } else {
    cardEls.forEach(function (el) { if (el._live) mountFrame(el); });
  }
  /* 双击聚焦的立即挂载（双击监听在卡元素上，放大前先挂） */
  document.addEventListener('dblclick', function (cda) {
    var t = cda.target;
    var cardEl = t && t.closest ? t.closest('.canvas-el[id^="page-"]') : null;
    if (!cardEl || !cardEl._live || cardEl._liveMounted) return;
    cardEl._liveMounted = true;
    mountFrame(cardEl);
  }, true);

  /* ===== 交互版：页面桥消息路由 =====
     e.source 找回卡片（iframe 的 contentWindow 在导航间保持同一对象）。
     canvas-bridge      放开 iframe 鼠标（interactive 类）
     canvas-wheel       Ctrl/⌘ 滚轮：以光标为中心缩放（与实时画布同规则）
     canvas-dblclick    聚焦那张卡
     canvas-nav         页面里的跳转（垫片转来的）：换卡（换 srcdoc + 重建角标）
     canvas-pointer*    触屏 / Ctrl 拖动的指针转发（见下一段） */
  /* 指针转发辅助（与实时画布 画布-交互.js 同款） */
  var fwdDrags = new Map();
  function buttonsOf(button) {
    return button === 0 ? 1 : button === 1 ? 4 : button === 2 ? 2 : button === 3 ? 8 : button === 4 ? 16 : 0;
  }
  function dispatchOn(target, type, at, opts) {
    target.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, composed: true,
      clientX: at.x, clientY: at.y, screenX: at.x, screenY: at.y,
      button: opts.button, buttons: opts.buttons,
      pointerId: opts.pointerId, pointerType: opts.pointerType || 'mouse', isPrimary: true,
      ctrlKey: !!opts.ctrl, metaKey: !!opts.meta, altKey: !!opts.alt, shiftKey: !!opts.shift,
    }));
  }

  function cardBySource(src) {
    for (var i = 0; i < cardEls.length; i++) {
      var f = cardEls[i]._iframe;
      if (f && f.contentWindow === src) return { el: cardEls[i], c: scene.cards[i], ci: i };
      var f2 = cardEls[i]._iframeOld;
      if (f2 && f2.contentWindow === src) return { el: cardEls[i], c: scene.cards[i], ci: i };
    }
    return null;
  }
  function 换卡(hit, file, params) {
    /* 垫片转来的 file 是路由表里的「到」（页面名，不带 原型/ 目录）；
       页面池的键是项目内路径。按文件名对上 */
    var pool = scene.pages || {};
    var target = file;
    if (!pool[target]) {
      var base = String(file).split('/').pop();
      var names = Object.keys(pool);
      for (var k = 0; k < names.length; k++) {
        if (names[k].split('/').pop() === base) { target = names[k]; break; }
      }
    }
    var entry = pool[target];
    if (!entry || !entry.html) {
      if (window.console && console.warn) console.warn(String(T.navMiss || '换卡目标不在文件里') + '：' + file);
      return;
    }
    closeNotePanel();
    var el = hit.el;
    el.setAttribute('data-page', target);
    el.setAttribute('data-params', String(params || ''));
    el._liveBridge = !!entry.bridge;
    if (el._iframe && el._iframe.parentNode) {
      el._iframeOld = el._iframe;   /* 消息从旧文档来时也认得出这张卡 */
      el._iframe.remove();
    }
    mountFrame(el);
    /* 角标跟着新卡片走（卡地址 = 池键 + 参数） */
    var olds = world.querySelectorAll('.enote-badge-wrap[data-card-index="' + hit.ci + '"]');
    Array.prototype.forEach.call(olds, function (w) { if (w.remove) w.remove(); });
    建卡角标(hit.c, hit.ci, target + (params ? '?' + params : ''));
  }
  window.addEventListener('message', function (e) {
    var d = e.data;
    if (!d || typeof d.type !== 'string' || d.type.indexOf('canvas-') !== 0) return;
    var hit = cardBySource(e.source);
    if (!hit) return;
    var el = hit.el;
    if (d.type === 'canvas-bridge') {
      if (el._iframe) el._iframe.classList.add('interactive');
      return;
    }
    if (d.type === 'canvas-wheel') {
      if (!(d.ctrl || d.meta) || d.alt) return;
      var f = el._iframe;
      if (!f) return;
      var fr = f.getBoundingClientRect();
      var vr = viewport.getBoundingClientRect();
      var mx = fr.left + (Number(d.x) || 0) * zoom - vr.left;
      var my = fr.top + (Number(d.y) || 0) * zoom - vr.top;
      var factor = (Number(d.dy) > 0) ? 0.95 : 1.05;
      closeNotePanel();
      var wx = (mx - panX) / zoom, wy = (my - panY) / zoom;
      zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom * factor));
      panX = mx - wx * zoom;
      panY = my - wy * zoom;
      apply();
      return;
    }
    if (d.type === 'canvas-dblclick') {
      if (!el._liveMounted) { el._liveMounted = true; mountFrame(el); }
      focusCard(el);
      return;
    }
    if (d.type === 'canvas-nav') {
      换卡(hit, String(d.file || ''), String(d.params || ''));
      return;
    }
    /* —— 触屏 / Ctrl 拖动的指针转发（移植自实时画布的 画布-交互.js）——
       按下派发到卡元素（冒泡进视口的平移/捏合判定），移动/松开派发到 window；
       位移用页面报来的屏幕位移逐条累加成「虚拟屏幕位置」，反馈回路不存在 */
    if (d.type === 'canvas-pointerdown') {
      var x = Number(d.x), y = Number(d.y), pid = Number(d.pointerId);
      if (!isFinite(x) || !isFinite(y) || !isFinite(pid)) return;
      if (fwdDrags.has(pid)) return;
      var f = el._iframe;
      if (!f) return;
      var fr = f.getBoundingClientRect();
      var ptr = (typeof d.pointerType === 'string' && d.pointerType) || 'mouse';
      var s = {
        el: el, frame: f,
        virt: { x: fr.left + x * zoom, y: fr.top + y * zoom },
        pointerId: pid, button: Number(d.button) || 0,
        buttons: buttonsOf(Number(d.button) || 0),
        pointerType: ptr,
      };
      fwdDrags.set(pid, s);
      dispatchOn(el, 'pointerdown', s.virt, {
        button: s.button, buttons: s.buttons, pointerId: pid, pointerType: ptr,
        ctrl: !!d.ctrl, meta: !!d.meta, alt: !!d.alt, shift: !!d.shift,
      });
      return;
    }
    if (d.type === 'canvas-pointermove') {
      var pid2 = Number(d.pointerId);
      var s2 = fwdDrags.get(pid2);
      if (!s2) return;
      s2.virt.x += Number(d.dx) || 0;
      s2.virt.y += Number(d.dy) || 0;
      dispatchOn(window, 'pointermove', s2.virt, { button: -1, buttons: s2.buttons, pointerId: pid2, pointerType: s2.pointerType });
      return;
    }
    if (d.type === 'canvas-pointerup') {
      var pid3 = Number(d.pointerId);
      var s3 = fwdDrags.get(pid3);
      if (!s3) return;
      fwdDrags.delete(pid3);
      dispatchOn(window, 'pointerup', s3.virt, { button: s3.button, buttons: 0, pointerId: pid3, pointerType: s3.pointerType });
      return;
    }
  });

  /* ===== 笔记（第二期）：角标 + 只读笔记区 =====
     scene.notes 由导出时渲染好（正文已是 HTML：图片内嵌 data 地址、x-html 片段是
     sandbox="allow-same-origin" 的 srcdoc iframe，没有 allow-scripts）。旧格式没有
     scene.notes，这里照常工作、一个角标都不画。导出文件里没有真实页面，只有
     「点角标」一个入口；同一时间只开一个。位置 / 尺寸 / 外观对齐实时画布的笔记区：
     贴在卡片右侧（left = 卡左 + 卡宽、top = 卡顶）、宽 400、高 = 页面高，放在
     #world 里跟画布一起缩放平移，深浅配色用默认的浅色（白底深字）。
     角标位置：头部 位置 是组件在页面里的矩形（页面 CSS 像素、文档坐标）。导出画布
     的卡片单位就是页面 CSS 像素（引擎按页面自身尺寸排卡：卡宽 = 页面宽、pageH =
     页面高；卡元素多出的 40px 是下方编号留白，collectScene 里已拆成 pageH），换算
     按「卡片在导出画布里的尺寸 ÷ 页面尺寸」写，页面尺寸取自卡片（w / pageH），
     当前恒为 1:1。位置超出页面时夹回页面范围（笔记过期不把角标画飞）。
     整页笔记（@page）和没有 位置 的笔记退到卡片右上角。
     隐藏规则与画布一致：点别处（面板自己、角标、缩放按钮不算）、开始拖动或缩放
     （平移起手、滚轮、捏合、缩放按钮）、按 Esc 都收起；目录抽屉开着时 Esc 先关抽屉 */
  /* 笔记按画布卡片分组（scene.notes.cards，键 = 卡片的「文件」原样，可带 ?参数）；
     旧格式按页面名分组，兜底兼容 */
  var notesByCard = (scene.notes && scene.notes.cards) ? scene.notes.cards : null;
  var notesByPage = (scene.notes && scene.notes.pages) ? scene.notes.pages : null;
  /* 卡片地址 = 清单里的「文件」原样：去掉引擎自己加的 canvas=1 */
  function 归一卡地址(src) {
    var s = String(src || '');
    var q = s.indexOf('?');
    if (q < 0) return s;
    var base = s.slice(0, q);
    var params = s.slice(q + 1).split('&').filter(function (kv) { return kv && kv.split('=')[0] !== 'canvas'; });
    return params.length ? base + '?' + params.join('&') : base;
  }
  function cardSrcOf(c) { return 归一卡地址(c.src || c.file || ''); }
  var notePanel = null, notePanelCrumb = null, notePanelName = null, notePanelKey = null, notePanelBody = null;
  var noteOpen = null;                    /* 当前打开：{ entry, card, cardIndex } 或 null */
  function pageNameOfCard(c) {
    var f = String(c.file || '');
    var i = f.lastIndexOf('/');
    return (i >= 0 ? f.slice(i + 1) : f).replace(/\.(html|page\.js)$/i, '');
  }
  function buildNotePanel() {
    notePanel = make('div', 'enote-panel', world);
    notePanel.hidden = true;
    var head = make('div', 'enote-head', notePanel);
    notePanelCrumb = make('div', 'enote-crumb', head);
    notePanelName = make('div', 'enote-name', head);
    notePanelKey = make('div', 'enote-key', head);
    notePanelBody = make('div', 'enote-body', notePanel);
  }
  function closeNotePanel() {
    if (!noteOpen) return;
    noteOpen = null;
    notePanel.hidden = true;
    notePanelBody.innerHTML = '';
  }
  /* srcdoc iframe 高度自适应：load 后读内容高度（allow-same-origin 下读得到，
     读不到就用 260px、框内滚动）。iframe 没有 allow-scripts，片段里的脚本不会执行。
     x-page 页面嵌入块（note-page-frame）不在此列：它的高度按页面比例算，见 mountNotePages */
  function syncNoteFrames() {
    var list = notePanelBody.querySelectorAll('iframe');
    Array.prototype.forEach.call(list, function (f) {
      if (f.classList.contains('note-page-frame')) return;
      var fit = function () {
        var h = 0;
        try {
          var d = f.contentDocument;
          if (d) h = Math.max(d.documentElement ? d.documentElement.scrollHeight : 0, d.body ? d.body.scrollHeight : 0);
        } catch (err) { h = 0; }
        f.style.height = (h > 0 ? h : 260) + 'px';
      };
      try {
        if (f.contentDocument && f.contentDocument.readyState === 'complete') fit();
        else f.addEventListener('load', fit);
      } catch (err) { f.addEventListener('load', fit); }
    });
  }
  /* ===== x-page 页面嵌入：笔记区里的 iframe.note-page-frame =====
     src 是导出时写好的内部记号 canvas-page:页路径[?scene=状态]（资源/画布-导出.js 渲染
     笔记正文时生成；只有清单里的页面才有尺寸、才会走到 iframe 这一步）。按记号里的
     页路径从页面池（scene.pages）取打包好的模板挂 srcdoc——和页卡 iframe 完全同一套：
     @@CANVAS_PARAMS@@ 占位符换成 "?canvas=1[&参数]"（参数垫片让页面读到 scene，
     canvas=1 激活画布桥；这里没有页卡可换，页面里的跳转消息会被忽略）。
     页面不在页面池（没打进文件）时不加载任何地址，占位说明替代 iframe。
     挂上后按 data-w / data-h（页面尺寸）把 iframe 等比缩到笔记区宽度、撑出外框高度 */
  var NOTE_PAGE_MARK = 'canvas-page:';
  function mountNotePages() {
    var list = notePanelBody.querySelectorAll('iframe.note-page-frame');
    Array.prototype.forEach.call(list, function (f) {
      if (f._npMounted) return;
      var src = f.getAttribute('data-np-src') || f.getAttribute('src') || '';
      if (src.indexOf(NOTE_PAGE_MARK) !== 0) return;
      f._npMounted = true;
      var rest = src.slice(NOTE_PAGE_MARK.length);
      var q = rest.indexOf('?');
      var pagePath = q >= 0 ? rest.slice(0, q) : rest;
      var query = q >= 0 ? rest.slice(q + 1) : '';
      var entry = (scene.pages || {})[pagePath];
      if (!entry || !entry.html) {
        var miss = document.createElement('div');
        miss.className = 'note-page-missing';
        miss.textContent = String(T.notePageMiss || '这个页面没有拼进导出文件') + '：' + rest;
        if (f.parentNode) f.parentNode.replaceChild(miss, f);
        return;
      }
      f.removeAttribute('src');
      var qstr = query ? ('?canvas=1&' + query) : '?canvas=1';
      var qEsc = JSON.stringify(qstr).slice(1, -1);
      f.srcdoc = entry.html.replace(PARAM_TOKEN, function () { return qEsc; });
      var w = Number(f.getAttribute('data-w'));
      var h = Number(f.getAttribute('data-h'));
      var box = f.parentElement;
      if (box && w > 0 && h > 0) {
        f.style.width = w + 'px';
        f.style.height = h + 'px';
        var avail = box.clientWidth || 0;
        var scale = avail > 0 ? avail / w : 1;
        f.style.transform = 'scale(' + scale + ')';
        box.style.height = Math.round(h * scale) + 'px';
      }
    });
  }
  /* 「卡片 + 笔记区」带进视野（参照实时画布 画布-笔记.js 的 ensurePanelVisible）：
     缩得很小时点角标，笔记区可能整块落在视口外。整体 = 卡片左缘到笔记区右缘
     （宽 = 卡宽 + 400）、上到页面底（高 = pageH）。量出来已在视口内（四周留
     ENSURE_MARGIN）就不动；放得下（缩放不变时整体 ≤ 视口 − 2×边距）只平移、
     把整体夹进视口（最少动）；放不下按整体取景（flyToBox 会连缩放一起调）。
     这里的 fly / flyToBox 不派发指针事件，不会触发「开始拖动 / 缩放」的收起 */
  var NOTE_PANEL_W = 400;
  var ENSURE_MARGIN = 24;
  function ensureNoteVisible(item) {
    var c = item.card;
    var vw = viewport.clientWidth, vh = viewport.clientHeight;
    if (!vw || !vh) return;
    var pageH = c.pageH > 0 ? c.pageH : (c.h > 40 ? c.h - 40 : c.h);
    var box = { x: c.x, y: c.y, w: c.w + NOTE_PANEL_W, h: pageH };
    var z = zoom > 0 ? zoom : 1;
    var sx0 = box.x * z + panX, sy0 = box.y * z + panY;
    var sx1 = (box.x + box.w) * z + panX, sy1 = (box.y + box.h) * z + panY;
    /* 整体已在视口内（含边距）：不动 */
    if (sx0 >= ENSURE_MARGIN && sy0 >= ENSURE_MARGIN &&
        sx1 <= vw - ENSURE_MARGIN && sy1 <= vh - ENSURE_MARGIN) return;
    if (box.w * z <= vw - ENSURE_MARGIN * 2 && box.h * z <= vh - ENSURE_MARGIN * 2) {
      /* 放得下：只平移，最少动地夹回视口（区间可能倒挂，clamp 时兜住） */
      var loX = ENSURE_MARGIN - box.x * z;
      var hiX = vw - ENSURE_MARGIN - (box.x + box.w) * z;
      var loY = ENSURE_MARGIN - box.y * z;
      var hiY = vh - ENSURE_MARGIN - (box.y + box.h) * z;
      var nx = Math.min(Math.max(panX, Math.min(loX, hiX)), Math.max(loX, hiX));
      var ny = Math.min(Math.max(panY, Math.min(loY, hiY)), Math.max(loY, hiY));
      if (nx !== panX || ny !== panY) fly(zoom, nx, ny);
      return;
    }
    flyToBox(box, 60);
  }
  function openNote(item) {
    var c = item.card;
    noteOpen = item;
    /* 头部文字用 textContent 写（清单文字不拼进 HTML）；正文是导出时渲染好的
       HTML 字符串（渲染器已把白名单之外的 HTML 全部转义）。x-page 嵌入块的内部记号
       先从 src 挪到 data-np-src 再 innerHTML：浏览器不给 src="canvas-page:…" 起一次
       徒劳的导航，挂 srcdoc 由 mountNotePages 统一做 */
    notePanelCrumb.textContent = item.entry.path || item.entry.name || '';
    notePanelName.textContent = item.entry.name || '';
    notePanelKey.textContent = String(T.noteKeyLine || '组件标识：{key}').split('{key}').join(String(item.entry.key || ''));
    var bodyHtml = String(item.entry.html || '').split('src="' + NOTE_PAGE_MARK).join('data-np-src="' + NOTE_PAGE_MARK);
    notePanelBody.innerHTML = '<div class="note-md">' + bodyHtml + '</div>';
    notePanel.style.left = (c.x + c.w) + 'px';
    notePanel.style.top = c.y + 'px';
    notePanel.style.width = NOTE_PANEL_W + 'px';
    notePanel.style.height = (c.pageH > 0 ? c.pageH : c.h) + 'px';
    notePanel.hidden = false;
    notePanelBody.scrollTop = 0;
    syncNoteFrames();
    mountNotePages();
    ensureNoteVisible(item);
  }
  buildNotePanel();
  /* 建一张卡的角标（页面名可指定——换卡后角标要跟着新页面走）。
     wrap 带 data-card-index，换卡时按它摘掉旧角标、按新页面重建 */
  function 建卡角标(c, ci, 卡地址) {
    if (!notesByCard && !notesByPage) return;
    var src = 卡地址 || cardSrcOf(c);
    var list = notesByCard ? notesByCard[src] : null;
    if (!list && notesByPage) list = notesByPage[pageNameOfCard(c)];   /* 旧格式兜底 */
    if (!list || !list.length) return;
    var pw = c.w > 0 ? c.w : 1;           /* 页面宽 = 卡片宽（画布单位 = 页面 CSS 像素） */
    var ph = c.pageH > 0 ? c.pageH : 1;   /* 页面高 = 卡片高 − 编号留白（collectScene 已拆开） */
    list.forEach(function (entry, ei) {
      if (!entry) return;
      var ex = pw, ey = 0;                /* 默认 / 整页笔记（@page）：卡片右上角 */
      var r = entry.rect;
      if (r && r.w >= 0 && r.h >= 0) {
        var rx = Math.min(Math.max(r.x, 0), pw);
        var ry = Math.min(Math.max(r.y, 0), ph);
        var rw = Math.min(Math.max(r.w, 0), pw - rx);
        var rh = Math.min(Math.max(r.h, 0), ph - ry);
        ex = rx + rw;                     /* 组件矩形的右上角（角标圆心，同实时画布） */
        ey = ry;
      }
      var wrap = make('button', 'enote-badge-wrap', world);
      wrap.type = 'button';
      wrap.setAttribute('data-note-key', String(entry.key || ''));
      wrap.setAttribute('data-note-card', src);
      wrap.setAttribute('data-card-index', String(ci));
      wrap.setAttribute('aria-label', String(T.noteBadgeLabel || '打开笔记') + ' ' + (entry.n || ei + 1) + '：' + (entry.name || ''));
      wrap.title = String(entry.name || '');
      wrap.textContent = String(entry.n || ei + 1);
      wrap.style.left = (c.x + ex * (c.w / pw)) + 'px';
      wrap.style.top = (c.y + ey * (c.pageH / ph)) + 'px';
      wrap.addEventListener('click', function () { openNote({ entry: entry, card: c, cardIndex: ci }); });
      wrap.addEventListener('dblclick', function (e) { e.stopPropagation(); });
    });
  }
  (scene.cards || []).forEach(function (c, ci) { 建卡角标(c, ci); });
  /* 点别处收起（捕获阶段，先于平移判定）：面板自己、角标、缩放按钮不算点到外面 */
  document.addEventListener('pointerdown', function (e) {
    if (!noteOpen) return;
    var t = e.target;
    if (!(t instanceof Element)) return;
    if (notePanel.contains(t)) return;
    if (t.closest('.enote-badge-wrap')) return;
    if (t.closest('.zoom-controls')) return;      /* 缩放按钮由 zoomAt 收起 */
    closeNotePanel();
  }, true);
  /* Esc 收起（目录抽屉开着时先让给抽屉） */
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape' || !noteOpen) return;
    var dirPanelEl = document.getElementById('dirPanel');
    if (dirPanelEl && dirPanelEl.classList.contains('is-open')) return;
    e.preventDefault();
    closeNotePanel();
  });

  /* ===== 顶部界面文字 ===== */
  document.title = (scene.title || '') + ' · ' + (T.titleSuffix || '');
  document.getElementById('zoomIn').setAttribute('aria-label', T.zoomIn || '');
  document.getElementById('zoomOut').setAttribute('aria-label', T.zoomOut || '');
  var resetBtn = document.getElementById('zoomReset');
  resetBtn.textContent = T.fit || '';
  resetBtn.title = T.fit || '';
  resetBtn.setAttribute('aria-label', T.fit || '');
  var chipTitle = document.getElementById('chipTitle');
  chipTitle.textContent = scene.title || '';
  chipTitle.title = scene.title || '';
  /* 快照时间按 MM-DD HH:mm 显示（generatedAt 是 YYYY-MM-DD HH:mm） */
  document.getElementById('chipTime').textContent = fill(T.snapshotAt, { time: String(scene.generatedAt || '').slice(5, 16) });
  var hint = document.getElementById('kbdHint');
  (T.hints || []).forEach(function (pair) {
    var span = make('span', null, hint);
    var k = make('kbd', null, span);
    k.textContent = pair[0];
    span.appendChild(document.createTextNode(' ' + pair[1]));
  });

  /* ===== 目录抽屉 ===== */
  var launcher = document.getElementById('dirLauncher');
  var panel = document.getElementById('dirPanel');
  var backdrop = document.getElementById('dirBackdrop');
  var closeBtn = document.getElementById('dirClose');
  var search = document.getElementById('dirSearch');
  var clearBtn = document.getElementById('dirSearchClear');
  var empty = document.getElementById('dirEmpty');
  var countEl = document.getElementById('dirLauncherCount');
  var groupsHost = document.getElementById('dirGroups');
  var drawerOpen = false;
  var lastFocus = null;
  var items = [];          /* { el, card, group, hay } */
  var groups = [];         /* { el, head, cards 数据 } */
  launcher.setAttribute('aria-label', T.directory || '');
  launcher.title = T.directory || '';
  document.getElementById('dirLauncherText').textContent = T.directory || '';
  countEl.textContent = String((scene.cards || []).length);
  document.getElementById('dirTitle').textContent = scene.title || '';
  document.getElementById('dirSub').textContent = T.drawerSub || '';
  document.getElementById('dirFoot').textContent = T.footNote || '';
  document.getElementById('dirEmpty').textContent = T.empty || '';
  panel.setAttribute('aria-label', T.drawerTitle || '');
  closeBtn.setAttribute('aria-label', T.close || '');
  search.setAttribute('aria-label', T.search || '');
  search.placeholder = T.search || '';
  clearBtn.setAttribute('aria-label', T.clearSearch || '');
  var ICONS = { page: 'dirIcPage', note: 'dirIcNote' };
  (function buildDrawer() {
    /* 按虚线框分组；目录按框在画布上的位置自上而下、从左到右排
       （引擎排版时把新框插在最前面，场景数据里的框顺序是自下而上的）。
       个别不在任何框里的卡放最后一组（正常排版不会出现） */
    var list = [];
    (scene.frames || []).map(function (f, fi) { return fi; })
      .sort(function (a, b) {
        var fa = scene.frames[a], fb = scene.frames[b];
        return fa.y - fb.y || fa.x - fb.x;
      })
      .forEach(function (fi) {
        var f = scene.frames[fi];
        var cards = (scene.cards || []).filter(function (c) { return c.frame === fi; });
        if (cards.length) list.push({ title: f.title || '', frame: f, cards: cards });
      });
    var loose = (scene.cards || []).filter(function (c) { return c.frame == null || c.frame < 0 || c.frame >= (scene.frames || []).length; });
    if (loose.length) list.push({ title: '', frame: null, cards: loose });
    list.forEach(function (groupData) {
      var section = make('section', 'dir-group', groupsHost);
      section.setAttribute('data-dir-group', '');
      var head = make('button', 'dir-group-head', section);
      head.type = 'button';
      head.setAttribute('data-dir-frame', '');
      var titleSpan = make('span', null, head);
      titleSpan.textContent = groupData.title;
      var count = make('span', 'dir-group-count', head);
      count.textContent = String(groupData.cards.length);
      if (groupData.frame) {
        head.title = groupData.title;
        head.addEventListener('click', function () {
          /* 点框名：关抽屉、飞到这个框（包围盒外扩 40px）——和点页卡一致，免得框被抽屉挡住 */
          setOpen(false);
          var f = groupData.frame;
          flyToBox({ x: f.x - 40, y: f.y - 40, w: f.w + 80, h: f.h + 80 }, 60);
        });
      } else {
        head.disabled = true;
      }
      var group = { el: section, cards: [] };
      groupData.cards.forEach(function (c) {
        var idx = (scene.cards || []).indexOf(c);
        var name = c.text || c.file || '';
        var full = (c.num ? c.num + ' ' : '') + name;
        var item = make('button', 'dir-item', section);
        item.type = 'button';
        item.setAttribute('data-dir-item', '');
        item.title = full;
        var ic = make('span', 'dir-ic', item);
        svg('svg', { width: 16, height: 16, 'aria-hidden': 'true' }, ic).appendChild(
          document.createElementNS(SVG_NS, 'use')
        ).setAttribute('href', '#' + (c.annot ? ICONS.note : ICONS.page));
        var nameEl = make('span', 'dir-name', item);
        nameEl.textContent = full;
        if (c.annot) {
          var badge = make('span', 'dir-badge', item);
          badge.textContent = T.annotBadge || '';
        }
        var entry = {
          el: item,
          card: c,
          group: group,
          hay: (full + ' ' + (c.num || '') + ' ' + name + ' ' + groupData.title).toLowerCase(),
        };
        items.push(entry);
        group.cards.push(entry);
        item.addEventListener('click', function () {
          setOpen(false);
          var el = cardEls[idx];
          if (el) focusCard(el);
        });
      });
      groups.push(group);
    });
  })();

  function focusables() {
    return Array.from(panel.querySelectorAll('button:not([disabled]), input:not([disabled])'))
      .filter(function (el) { return !el.hidden && el.offsetParent !== null; });
  }
  function setOpen(next) {
    if (next === drawerOpen) return;
    drawerOpen = next;
    panel.classList.toggle('is-open', drawerOpen);
    backdrop.classList.toggle('is-open', drawerOpen);
    launcher.setAttribute('aria-expanded', drawerOpen ? 'true' : 'false');
    panel.setAttribute('aria-hidden', drawerOpen ? 'false' : 'true');
    if (drawerOpen) {
      lastFocus = document.activeElement;
      search.value = '';
      filter();
      window.setTimeout(function () { search.focus(); }, 70);
    } else if (lastFocus && lastFocus.focus && document.contains(lastFocus)) {
      lastFocus.focus();
    }
  }
  /* 搜索按编号、名称、框名过滤（条目的 hay 里带着框名，框名命中时该组的卡都能查到） */
  function filter() {
    var q = search.value.trim().toLowerCase();
    var visible = 0;
    groups.forEach(function (group) {
      var any = false;
      group.cards.forEach(function (entry) {
        var hit = !q || entry.hay.indexOf(q) !== -1;
        entry.el.hidden = !hit;
        if (hit) { any = true; visible += 1; }
      });
      group.el.hidden = q ? !any : false;
    });
    empty.hidden = visible > 0;
    clearBtn.hidden = !q;
  }
  launcher.addEventListener('click', function () { setOpen(!drawerOpen); });
  closeBtn.addEventListener('click', function () { setOpen(false); });
  backdrop.addEventListener('click', function () { setOpen(false); });
  search.addEventListener('input', filter);
  clearBtn.addEventListener('click', function () {
    search.value = '';
    filter();
    search.focus();
  });
  /* 焦点圈在抽屉里；Esc 关闭；Ctrl/⌘+K 打开 */
  panel.addEventListener('keydown', function (e) {
    if (e.key !== 'Tab' || !drawerOpen) return;
    var list = focusables();
    if (!list.length) return;
    var first = list[0], last = list[list.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  });
  document.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && String(e.key).toLowerCase() === 'k') {
      e.preventDefault();
      if (!drawerOpen) setOpen(true);
      else { search.focus(); search.select(); }
      return;
    }
    if (e.key === 'Escape' && drawerOpen) {
      e.preventDefault();
      setOpen(false);
    }
  });

  fitView();
})();`;

  /* ═══ 组装文档 ═══
     options = { theme, strings, version }：theme 是实时画布 :root 上全部 --* 的计算值（引擎传），
     注入到第二个 :root 块覆盖上面的默认值；strings 是导出文件里的界面文字；version 只进数据留档 */
  function build(scene, options) {
    const opts = options || {};
    const strings = opts.strings || {};
    const theme = opts.theme || {};
    const payload = { scene, strings, version: opts.version || '' };
    const themeCss = Object.keys(theme)
      .map((name) => name + ': ' + theme[name])
      .join(';\n');
    const title = (scene && scene.title) || '画布';
    const doc = [
      '<!DOCTYPE html>',
      '<html lang="zh-CN" data-zcode-design>',
      '<head>',
      '<meta charset="UTF-8">',
      '<meta name="viewport" content="width=device-width, initial-scale=1.0">',
      '<title>' + escHtml(title) + ' · ' + escHtml(strings.titleSuffix || '画布') + '</title>',
      '<style>',
      DOC_CSS,
      '</style>',
      '<style>/* 主题变量：导出时从实时画布的 :root 原样取来，覆盖上面的默认值 */\n:root {\n' + themeCss + ';\n}</style>',
      '</head>',
      '<body>',
      '<div class="canvas-viewport" id="viewport">',
      '  <div class="canvas-world" id="world"></div>',
      '</div>',
      '',
      '<div class="canvas-hud">',
      '  <button class="dir-launcher" id="dirLauncher" type="button" aria-haspopup="dialog" aria-expanded="false" aria-controls="dirPanel">',
      '    <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">',
      '      <circle cx="4" cy="5" r="1" fill="currentColor"/>',
      '      <circle cx="4" cy="10" r="1" fill="currentColor"/>',
      '      <circle cx="4" cy="15" r="1" fill="currentColor"/>',
      '      <path d="M7.5 5 H17 M7.5 10 H17 M7.5 15 H13.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
      '    </svg>',
      '    <span id="dirLauncherText"></span>',
      '    <span class="dir-launcher-count" id="dirLauncherCount"></span>',
      '  </button>',
      '  <div class="canvas-chip">',
      '    <span class="canvas-chip-title" id="chipTitle"></span>',
      '    <span class="canvas-chip-time" id="chipTime"></span>',
      '  </div>',
      '</div>',
      '',
      '<div class="zoom-controls">',
      '  <button class="zoom-btn" id="zoomOut" type="button" aria-label="">&#8722;</button>',
      '  <div class="zoom-label" id="zoomLabel">100%</div>',
      '  <button class="zoom-btn" id="zoomIn" type="button" aria-label="">+</button>',
      '  <button class="zoom-btn is-text" id="zoomReset" type="button"></button>',
      '</div>',
      '',
      '<div class="kbd-hint" id="kbdHint"></div>',
      '',
      '<svg width="0" height="0" style="position:absolute;overflow:hidden" aria-hidden="true" focusable="false">',
      '  <defs>',
      '    <symbol id="dirIcPage" viewBox="0 0 20 20" fill="none">',
      '      <rect x="2.8" y="3.2" width="14.4" height="13.6" rx="2.2" stroke="currentColor" stroke-width="1.4"/>',
      '      <path d="M3 7.2 H17" stroke="currentColor" stroke-width="1.4"/>',
      '      <circle cx="5.4" cy="5.2" r=".8" fill="currentColor"/>',
      '      <circle cx="7.8" cy="5.2" r=".8" fill="currentColor"/>',
      '      <path d="M6 10.6 H14 M6 13.4 H11.4" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
      '    </symbol>',
      '    <symbol id="dirIcNote" viewBox="0 0 20 20" fill="none">',
      '      <path d="M4.2 3.4 h8.4 l3.2 3.2 v10 a1.6 1.6 0 0 1 -1.6 1.6 H4.2 a1.6 1.6 0 0 1 -1.6-1.6 V5 a1.6 1.6 0 0 1 1.6-1.6Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>',
      '      <path d="M12.4 3.6 v3.2 h3.2" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>',
      '      <path d="M5.8 9.8 h7.4 M5.8 12.6 h7.4 M5.8 15.4 h4.6" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
      '    </symbol>',
      '  </defs>',
      '</svg>',
      '',
      '<div class="dir-backdrop" id="dirBackdrop" aria-hidden="true"></div>',
      '',
      '<aside class="dir-panel" id="dirPanel" role="dialog" aria-modal="true" aria-hidden="true">',
      '  <header class="dir-head">',
      '    <div class="dir-head-text">',
      '      <h2 class="dir-title" id="dirTitle"></h2>',
      '      <p class="dir-sub" id="dirSub"></p>',
      '    </div>',
      '    <button class="dir-close" id="dirClose" type="button" aria-label="">',
      '      <svg width="15" height="15" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M5 5 L15 15 M15 5 L5 15" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
      '    </button>',
      '  </header>',
      '',
      '  <div class="dir-search">',
      '    <svg width="15" height="15" viewBox="0 0 20 20" fill="none" aria-hidden="true"><circle cx="9" cy="9" r="5.4" stroke="currentColor" stroke-width="1.5"/><path d="M13.2 13.2 L17 17" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
      '    <input id="dirSearch" type="search" autocomplete="off" aria-label="">',
      '    <button class="dir-search-clear" id="dirSearchClear" type="button" aria-label="" hidden>',
      '      <svg width="11" height="11" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M5 5 L15 15 M15 5 L5 15" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
      '    </button>',
      '    <kbd>Ctrl K</kbd>',
      '  </div>',
      '',
      '  <div class="dir-scroll" id="dirScroll">',
      '    <div id="dirGroups"></div>',
      '    <div class="dir-empty" id="dirEmpty" hidden></div>',
      '  </div>',
      '',
      '  <footer class="dir-foot">',
      '    <span class="dir-foot-dot" aria-hidden="true"></span>',
      '    <p id="dirFoot"></p>',
      '    <kbd>Esc</kbd>',
      '  </footer>',
      '</aside>',
      '',
      '<script type="application/json" id="canvasData">' + safeJson(JSON.stringify(payload)) + '<' + '/script>',
      '<script>' + VIEWER_JS + '<' + '/script>',
      '</body>',
      '</html>',
    ];
    return doc.join('\n');
  }

  window.画布导出HTML = { build };
})();
