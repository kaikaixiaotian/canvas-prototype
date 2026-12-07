
(() => {
  /* ═══════════════════════════════════════════════════════════
     导出 HTML 画布：window.画布导出HTML.build(scene, options) → 完整的 HTML 文档字符串。
     由 资源/画布.js 在「导出 → HTML 画布」时调用，本文件不改页面上的任何东西。
     生成的是一个单文件、离线可用的画布查看器：样式与脚本全部内联、页卡内容是内嵌的快照图片，
     不引任何外部资源，双击（file://）能打开，放到网站上也能打开。
     文档里的界面文字全部来自 options.strings，用 textContent / 属性赋值写入 DOM——
     清单里的文字不拼进 HTML，XSS 进不来；场景数据（含文字）放在
     type="application/json" 的 script 标签里，查看器读它再建 DOM。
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
     窄屏（手机）上左上角只有竖排的顶部控件，左边留 16px 就够，不然画布会被挤出屏幕右边 */
  function fitView() {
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
    var cx = viewport.clientWidth / 2, cy = viewport.clientHeight / 2;
    var wx = (cx - panX) / zoom, wy = (cy - panY) / zoom;
    zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom * factor));
    panX = cx - wx * zoom;
    panY = cy - wy * zoom;
    apply();
  }
  document.getElementById('zoomIn').addEventListener('click', function () { zoomAt(1.25); });
  document.getElementById('zoomOut').addEventListener('click', function () { zoomAt(0.8); });
  document.getElementById('zoomReset').addEventListener('click', function () { fitView(); });
  /* 双击空白处回到整图（页卡上的双击在页卡里处理，不会到这里） */
  viewport.addEventListener('dblclick', function (e) {
    if (performance.now() < suppressDbl) return;
    if (e.target instanceof Element && e.target.closest('.canvas-el[id^="page-"]')) return;
    fitView();
  });

  /* ===== 建画布 DOM：虚线框 → 箭头 → 页卡 → 大标题（和导出图的绘制次序一致） ===== */
  (scene.titles || []).forEach(function (t) {
    var el = make('div', 'canvas-el canvas-maintitle', world);
    setBox(el, t);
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
      /* 流程箭头的折线（带圆角、跨线弧、断口）是一条路径；走不通的兜底连线是虚线 */
      var line = { d: a.path, stroke: a.pathStroke, 'stroke-width': 2, fill: 'none',
        'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
      if (a.dashed) line['stroke-dasharray'] = '6 6';
      svg('path', line, box);
    }
    return { a: a, el: el, box: box };
  });
  arrows.forEach(function (item) {
    /* 标记：出口圆点、分叉圆点（实心）；多线相连的圆环（画布底色填充、描边） */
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
    /* 快照按键取自 scene.snapshots：同一快照在文件里只有一份，多张卡共用 */
    var shot = c.snapshot ? (scene.snapshots || {})[c.snapshot] : '';
    if (shot) {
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
