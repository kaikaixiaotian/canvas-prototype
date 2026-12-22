
/* ═══════════════════════════════════════════════════════════
   画布引擎 · 排版：按「页面清单.js」（清单对象）把全部流程框排出来。
   分组虚线框、画布大标题、按名称解析目标（分支/锚）、锚点挪卡、连线（画布-连线.js）。
   2.3（预设 D7，第 6 步）：本文件是纯函数，不碰 DOM——排的是数据（卡片、虚线框、大标题、名称占位、障碍、尺寸表、连线），
   建元素在 构建渲染.js。浏览器里当经典脚本加载（window.画布排版核心），Node 里 require（scripts/build-layout.js 构建布局）：
   两边同一份文件、同一套算法，所以「构建写的产物」和「画布里重算」逐字段一样。
   不再量文字：名称占位、大标题的宽度按固定公式估（见 画布-连线.js 的 文字宽），布局不跟着机器上的字体变。
   接口：
     画布排版核心.排版(manifest, env) → { cards, frames, arrows, links, mainTitle, marks, names, units, laidOut, annotH }
       cards   页卡、标注卡：{ x, y, w, h, label, labelColor, src, num, annot }（渲染器直接拿去建卡）
       frames  虚线框：{ left, top, width, height, labelSpace, title, titleColor, titleNote, titleNoteColor, cardIdx }
       arrows  箭头的画法（连线模块算的，按画的先后排好）
       links   全部连线的记录（画布上是 window.画布连线，自动检查、导出用）；marks / names / units 挂在结果上
       laidOut / annotH   这次排版用的页卡尺寸、标注高度（页面 / 标注报来的一样就不重排）
     env：{ pageSizeOf(page) → { w, h }, 页面表, 标注表, annotHeights: Map(标注文件名 → 高度), strings: { missing, noTarget, unsettled }, warn? }
     画布排版核心.页尺寸(page, 输入) / annotFileBase / indexEntryOf / parseSize   页卡尺寸的取法，画布-页面.js 和 Node 共用
     画布排版核心.MAIN_TITLE_SIZE / MAIN_TITLE_LINE / DEFAULT_PAGE_W / DEFAULT_PAGE_H   导出绘制、别处算尺寸时用
   ═══════════════════════════════════════════════════════════ */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.画布排版核心 = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const ORIGIN_X = 100;
  const ORIGIN_Y = 40;

  /* 标注与原型之间留出编号行的高度：编号会随缩放反向放大，避免被标注卡遮住 */
  const ANNOT_GAP = 200;
  /* 标注页没报高度（缺联动脚本）、索引里也没记时的兜底高度 */
  const ANNOT_H_FALLBACK = 240;
  const GROUP_PAD_X = 120;
  const GROUP_PAD_TOP = 210;
  const GROUP_PAD_BOTTOM = 200;
  const GROUP_LABEL_SPACE = 210;
  const GROUP_GAP = 400;
  /* 页卡的默认尺寸：页面没报尺寸、索引里没有、清单也没写「宽度」「高度」时使用 */
  const DEFAULT_PAGE_W = 1440;
  const DEFAULT_PAGE_H = 900;
  /* 画布大标题（清单「名称」）：默认字号、行高，以及与第一个虚线框框名的间距。
     间距要给足：大标题和框名都带反向缩放（缩小画布时两段文字在屏幕上不变小），
     屏幕间距 = 间距×缩放，按 12.5% 缩放留到不重叠反推，这里取 160 */
  const MAIN_TITLE_SIZE = 24;
  const MAIN_TITLE_LINE = 1.35;
  const MAIN_TITLE_GAP = 160;
  /* 卡元素比页卡多出的高度：卡片下方 40px 的编号留白 */
  const LABEL_STRIP = 40;

  /* ===== 文件路径、索引、页卡尺寸（画布-页面.js 的 E.annotFileBase / E.indexEntryOf / E.pageSizeOf 转到这里，Node 构建也用这一份） ===== */
  /* 文件路径 → 文件名（去掉 ? 后面的参数：清单里可以写 原型/xxx.html?scene=group 这样的地址） */
  const annotFileBase = (path) => path.slice(path.lastIndexOf('/') + 1).split('?')[0];
  /* 在一张索引表里查记录：路径去掉 ? 后面的参数再查，兼容被 URL 编码过一次的键 */
  function indexEntryOf(table, path) {
    if (!table) return null;
    const key = String(path).split('?')[0];
    let got = table[key];
    if (!got) {
      try { got = table[decodeURIComponent(key)]; } catch (err) { got = undefined; }
    }
    return got || null;
  }
  /* 索引里记的页面尺寸（没有就返回 null，让调用方退回清单与默认值） */
  function indexedSize(页面表, path) {
    const entry = indexEntryOf(页面表, path);
    if (!entry) return null;
    const w = Number(entry.宽);
    const h = Number(entry.高);
    return (isFinite(w) && w >= 40 && isFinite(h) && h >= 40) ? { w: Math.round(w), h: Math.round(h) } : null;
  }
  /* 清单里手写的尺寸：数字（带不带 px 都认），不像合理尺寸就当没写 */
  function parseSize(value) {
    const n = Number(String(value === undefined || value === null ? '' : value).replace(/[^\d.]/g, ''));
    return isFinite(n) && n >= 40 ? Math.min(20000, Math.round(n)) : null;
  }
  /* 一页页卡的宽高（清单「页面」里的一项）：
     页面自报的尺寸优先（输入.reported：Map 文件名 → { w, h }，Node 构建时没有，传 null）；
     页面还没报（或没加载）时用索引「宽」「高」（输入.页面表）；
     索引里没有的页面用清单「宽度」「高度」兜底；都没有按默认值 */
  function pageSizeOf(page, 输入) {
    const reported = 输入.reported ? 输入.reported.get(annotFileBase(page.文件)) : null;
    const indexed = indexedSize(输入.页面表, page.文件);
    return {
      w: (reported && reported.w) || (indexed && indexed.w) || parseSize(page.宽度) || DEFAULT_PAGE_W,
      h: (reported && reported.h) || (indexed && indexed.h) || parseSize(page.高度) || DEFAULT_PAGE_H,
    };
  }

  /* 连线模块（画布-连线.js，纯函数）：Node 里 require；浏览器里它排在本文件后面加载，调用时再取 window.画布连线核心 */
  const 连线模块 = () => (typeof module === 'object' && module.exports ? require('./画布-连线.js') : window.画布连线核心);
  const 文字宽 = (text, size) => 连线模块().文字宽(text, size);

  /* 原型页在画布卡里带 canvas=1 打开（画布静态展示）：页面据此不读不写演示记录，始终呈现初始状态。
     目录抽屉和浏览器直接打开不带这个参数，仍是交互模式；标注页本来就带 canvas=1。 */
  function staticSrc(file) {
    return file + (file.indexOf('?') === -1 ? '?canvas=1' : '&canvas=1');
  }

  /* 同一类提示只打一次（重排、多张卡先后触发时不去刷屏）。env.warn(key, 文字) 没给时打到控制台 */
  const warnedKeys = new Set();
  function warnOnce(env, key, text) {
    if (warnedKeys.has(key)) return;
    warnedKeys.add(key);
    if (env.warn) env.warn(key, text);
    else console.warn('[画布] ' + text);
  }

  /* 页卡 + 编号留白 + 标注，算一个整体 */
  const unitRect = (c) => ({ x: c.x, y: c.y, w: c.w, h: c.bottom - c.y });

  /* ===== 分组虚线框：框住一组原型，标题在左上角（标题可换色 标题色；可跟一段红字附注 标题附注/标题附注色） =====
     只算位置和大小：卡元素 = 页卡宽 ×（页高 + 40px 编号留白）。cards 是这一框的卡（frameCards），cardIdx 是它们在全部卡片里的起止下标 */
  function groupFrame(title, cards, titleColor, titleNote, titleNoteColor, cardIdx) {
    const minX = Math.min(...cards.map((c) => c.x));
    const minY = Math.min(...cards.map((c) => c.y));
    const maxX = Math.max(...cards.map((c) => c.x + c.w));
    const maxY = Math.max(...cards.map((c) => c.y + c.h + LABEL_STRIP));
    return {
      left: minX - GROUP_PAD_X,
      top: minY - GROUP_PAD_TOP - GROUP_LABEL_SPACE,
      width: maxX - minX + GROUP_PAD_X * 2,
      height: maxY - minY + GROUP_PAD_TOP + GROUP_PAD_BOTTOM + GROUP_LABEL_SPACE,
      labelSpace: GROUP_LABEL_SPACE,
      title: title, titleColor: titleColor || '', titleNote: titleNote || '', titleNoteColor: titleNoteColor || '',
      cardIdx: cardIdx,
    };
  }

  /* ===== 画布排版：按「页面清单.js」把全部流程框排出来 =====
     各虚线框纵向依次排列、左缘对齐成一列；框内编号 = 行-列（清单写了「编号」就用手写的）。
     每行从左到右排成一条流程，每两页之间一支「箭头 + 文字」；
     每页的宽高各不相同（见 pageSizeOf）：同一列按这一列里最宽的页卡定宽，列里的卡水平居中；
     分叉流程（分支）把两个结果上下叠放在同一列，同行其余卡片相对这叠卡纵向居中；
     标注卡跟在原型下方、与原型卡同宽，高度用标注页报来的，没有就用索引里按宽度记的；
     没有卡的框（空流程，或页面文件都不存在）按一张默认页卡占位，排在它自己的位置上（见下面「虚线框」一段）。 */
  function buildCanvas(manifest, env) {
    const FLOW_GAP = 360;          /* 同一行相邻两列之间至少留的间距，箭头画在其中 */
    const FLOW_ROW_GAP = 240;      /* 同一组里换行时，上一行（连同标注）与下一行的间距 */
    const FLOW_STACK_GAP = 240;    /* 同一列上下叠放的两张卡（分叉的两个结果）之间的间距 */
    const allCards = [];           /* 全部卡片（页卡、标注卡），和结果里的 cards 同形 */
    const frames = [];             /* 全部虚线框 */
    const arrowSpecs = [];         /* 全部箭头的画法（连线模块算的，按框的先后） */
    const links = [];              /* 全部连线的记录：自动检查、导出用（画布上是 window.画布连线） */
    const laidOut = new Map();     /* 原型文件名 → 这次排版用的 { w, h } */
    const annotHUsed = new Map();  /* 标注文件名 → 这次排版用的高度 */
    /* 清单（中文字段）→ 引擎字段；页卡尺寸取自索引（清单与默认值兜底） */
    const canvasFrames = manifest.流程框.map((frame) => ({
      title: frame.名称 || '未命名流程',
      titleColor: frame.标题色 || '',
      titleNote: frame.标题附注 || '',
      titleNoteColor: frame.标题附注色 || '',
      steps: (frame.页面 || []).map((page) => {
        const size = env.pageSizeOf(page);
        if (page.文件) laidOut.set(annotFileBase(page.文件), size);       /* 记下这次排版用的尺寸：之后页面报来不同的尺寸就重排 */
        /* 清单引用了、磁盘上却没有的页面（索引由扫描磁盘生成，索引里没有就是文件不存在；项目没有页面索引时不算缺）：
           不建卡，控制台提示一次；清单的行列、编号照旧占位，分支按序数指到它时照旧解析不到 */
        const missing = !!(page.文件 && env.页面表 && !indexEntryOf(env.页面表, page.文件));
        if (missing) warnOnce(env, 'missing:' + page.文件, env.strings.missing.split('{path}').join(page.文件));
        return {
          file: page.文件,
          fileBase: page.文件 ? annotFileBase(page.文件).replace(/\.(html|page\.js)$/i, '') : '',
          label: page.名称 || annotFileBase(page.文件).replace(/\.(html|page\.js)$/i, ''),
          labelColor: page.标题色 || '',
          num: typeof page.编号 === 'string' && page.编号 ? page.编号 : undefined,
          size: missing ? null : size,
          missing,
          arrow: page.箭头 || null,
          arrowColor: page.箭头文字色 || '',          /* 这一支箭头上文字的颜色；分支的文字颜色写在各支的 文字色 里 */
          auto: !!page.自动,                          /* 自动流转（2.3）：到下一页的箭头是系统自动的，画虚线，页面上不要求有对应的跳转 */
          row: page.行, col: page.列, stack: page.叠放, anchor: page.锚,
          branch: page.分支 ? [].concat(page.分支).filter((b) => b && typeof b === 'object').map((b) => ({ to: b.到, text: b.文字, color: b.文字色 || '', auto: !!b.自动 })) : [],   /* 单个对象或数组都认；到 可以写数字（页面序数）或字符串（画布编号/名称/文件名）；自动: true 画虚线 */
          annot: page.标注 ? {
            file: page.标注,
            label: page.标注名称 || ((page.名称 || annotFileBase(page.标注).replace(/\.(html|page\.js)$/i, '')).split(' · ')[0] + ' · 交互标注'),
            labelColor: page.标注名称色 || '',      /* 标注卡下方文字的颜色；不跟页卡的 标题色，要一样就两处都写 */
          } : null,
        };
      }),
    }));
    /* 每张卡的行列和叠放次序：默认排在第 1 行、依次占下一列；
       换行：在换行后的第一张卡上写 行: 1（第 2 行）。上一张卡用「箭头」连到这张卡（跨行连线）时，
       这张卡跟着上一张卡所在的列往下排，两张卡在同一条竖线上，行内空出来的列就空着；
       没有连线时回到最左边。后面的卡跟着这一行继续向右。也可以用 列: 手动指定列位。
       写了 stack 的叠放在上一张卡的同一列（从上到下次序，从 0 起） */
    const flowGrid = (frame) => {
      let nextCol = 0;
      let lastRow = null;
      const cells = [];
      frame.steps.forEach((step, i) => {
        const stacked = step.stack !== undefined;
        const row = step.row !== undefined ? step.row : (lastRow === null ? 0 : lastRow);
        if (lastRow !== null && row !== lastRow) {
          /* 跨行连线：跟着上一张卡的列；没有连线（上一张卡没写 箭头）回到最左边 */
          nextCol = (frame.steps[i - 1] && frame.steps[i - 1].arrow) ? cells[cells.length - 1].col : 0;
        }
        lastRow = row;
        const col = step.col !== undefined ? step.col : stacked && cells.length ? cells[cells.length - 1].col : nextCol++;
        cells.push({ row, col, stack: step.stack || 0 });
      });
      return cells;
    };
    /* 各组左缘对齐成一列：以列数最多的一组为准，让它的右缘与第一组（主框）保持组间距，
       列数少的组右侧留空；组与组上下留组间距 */
    const flowFirstX = ORIGIN_X;
    let flowTop = ORIGIN_Y;
    const laidUnits = [];           /* 已经排好的各个框里，每张卡连同标注的整体：后面几个框的连线不穿过 */
    const laidNames = [];           /* 已经排好的各个框里，卡片名称放大后（最多 8 倍）占的地方：连线也要避开 */
    /* ===== 跨框目标：「分支 到」和「锚」除了数字序数，还接受字符串（画布编号 / 卡片名称 / 文件名），
       本框找不到就到全画布找。排到某框时，前面各框都已排好（framePlaced 里有它们的卡片）；
       目标在后面的框时还不知道位置：分支连线登记到 deferredLinks、锚登记到 crossAnchorsLater，
       等全部框排完再统一画线、挪卡。解析不到的忽略并在控制台提示一次 */
    const framePlaced = [];          /* 第 j 框排完后的 placed（与 steps 对齐，文件不存在的页是空洞） */
    const frameCtxs = [];            /* 第 j 框的列位、卡片与元素：跨框连线、跨框锚最后统一处理时要用 */
    const deferredLinks = [];        /* 跨框的分支连线：全部框排完后统一画 */
    const pendingFrameArrows = new Map();   /* 框序号 → 该框全部连线：框里有指到后面框的锚时，等目标排好、卡挪定再画 */
    const crossAnchorsLater = [];    /* 指到后面框的锚：全部框排完后平移本卡（连同叠放与标注） */
    const findInPlaced = (placed, key) => placed.findIndex((p) => p && (p.num === key || p.label === key || p.fileBase === key));
    const resolveTarget = (value, cur) => {
      if (typeof value === 'number') {
        /* 数字只在本框内按页面序数算（从 0 起算，和以前的写法一致），越界忽略 */
        return (Number.isInteger(value) && value >= 0 && value < cur.steps.length) ? { kind: 'same', step: value } : null;
      }
      const key = String(value).trim();
      if (!key) return null;
      const k = findInPlaced(cur.placed, key);
      if (k >= 0) return { kind: 'same', step: k };
      for (let j = 0; j < framePlaced.length; j += 1) {
        if (j === cur.frameIdx) continue;
        const e = findInPlaced(framePlaced[j], key);
        if (e >= 0) return { kind: 'earlier', frame: j, step: e };
      }
      return { kind: 'later', key };
    };
    /* 后面框的目标此时都已排好：按 编号/名称/文件名 在全部框里找（重名取第一张） */
    const resolveLater = (t) => {
      if (!t || t.kind !== 'later') return t;
      for (let j = 0; j < framePlaced.length; j += 1) {
        const k = findInPlaced(framePlaced[j], t.key);
        if (k >= 0) return framePlaced[j][k];
      }
      return null;
    };
    /* 平移一张卡（连同它下方 40px 的编号留白、下方标注）：跨框锚用，没有同框锚那套整组避让 */
    const shiftCardSimple = (p, cards, delta) => {
      if (!p || !delta) return;
      p.y += delta;
      p.bottom += delta;
      const c = cards[p.specIdx];
      if (c) c.y += delta;
      const nxt = cards[p.specIdx + 1];
      if (nxt && nxt.annot) nxt.y += delta;
    };
    /* 跨框的锚：把本卡和它下面叠放的卡（同列、同一行，含下方标注）整体平移，
       让本卡的中心对齐目标卡的竖直中心；上面有别的卡时只让到不叠上为止 */
    const applyCrossAnchorShift = (placed, cards, grid, from, t) => {
      if (!from || !t) return;
      const members = [];
      grid.forEach((cell, idx) => {
        const p = placed[idx];
        if (p && cell.col === from.col && cell.row === from.row) members.push(idx);
      });
      members.sort((a, b) => placed[a].y - placed[b].y);
      const groupTop = placed[members[0]].y;
      let delta = (t.y + t.h / 2) - (from.y + from.h / 2);
      if (Math.abs(delta) < 0.5) return;
      let above = null;
      placed.forEach((p, idx) => {
        if (!p || p.col !== from.col || members.indexOf(idx) >= 0) return;
        if (p.bottom <= groupTop + 0.5 && (!above || p.bottom > above.bottom)) above = p;
      });
      if (above && groupTop + delta < above.bottom + FLOW_STACK_GAP - 0.5) delta = above.bottom + FLOW_STACK_GAP - groupTop;
      members.forEach((idx) => shiftCardSimple(placed[idx], cards, delta));
    };
    /* 连线不穿过的画布内容：已经排好的各个框名所在的留白（框顶上那一段）、画布大标题。
       以前是从 DOM 上量的（.group-frame / .canvas-maintitle 的 offsetWidth），现在是排出来的数据 */
    const frameObstacles = () => frames.map((f) => ({ x: f.left, y: f.top, w: f.width, h: GROUP_LABEL_SPACE }));
    let mainTitle = null;
    const titleObstacle = () => (mainTitle ? [{ x: mainTitle.left, y: mainTitle.top, w: mainTitle.w, h: mainTitle.h }] : []);
    /* 画布大标题：清单写了「名称」才显示。画在第一个虚线框的框名上方，左缘与各框名对齐；文字里的 \n 换行。
       先于各个框排出来：连线把它当作不能穿过的画布内容。
       宽不量，按最长的一行估（中日韩一字一个字号宽，其它半个）；高 = 行数 × 字号 × 行高 */
    if (manifest.名称 && String(manifest.名称).trim()) {
      const n = Number(String(manifest.名称字号 === undefined ? '' : manifest.名称字号).replace(/[^\d.]/g, ''));
      const size = isFinite(n) && n >= 8 ? Math.min(200, n) : MAIN_TITLE_SIZE;
      const lines = String(manifest.名称).trim().split('\n');
      const boxH = lines.length * size * MAIN_TITLE_LINE;
      /* 第一个虚线框的框名贴在框线上方 28px 处（行高 1.3，高约 21px），大标题再抬高一截 */
      const titleBottom = ORIGIN_Y - GROUP_LABEL_SPACE - 28 - 21 - MAIN_TITLE_GAP;
      mainTitle = {
        left: flowFirstX - GROUP_PAD_X,
        top: titleBottom - boxH,
        fontSize: size,
        text: lines.join('\n'),
        w: Math.max.apply(null, lines.map((line) => 文字宽(line, size))),
        h: boxH,
      };
    }
    canvasFrames.forEach((frame, frameIdx) => {
      const pages = frame.steps;
      if (!pages.every((p) => p && p.file)) return;
      const grid = flowGrid(frame);
      const cards = [];
      const annotated = new Set();
      const placed = new Array(grid.length);
      /* 每页的宽高；同一列的宽度取这一列里最宽的页卡（标注卡与页卡同宽），各行的同名列上下对齐。
         空列（手动跳过了列位）仍占一个默认页卡的宽度；文件不存在的页（size 为 null）不占宽高 */
      const colWidth = (col) => {
        let w = 0;
        grid.forEach((cell, i) => { if (cell.col === col && pages[i].size) w = Math.max(w, pages[i].size.w); });
        return w || DEFAULT_PAGE_W;
      };
      const colX = (col) => {
        let x = flowFirstX;
        for (let c = 0; c < col; c += 1) x += colWidth(c) + FLOW_GAP;
        return x;
      };
      /* 按行摆放：同一行里各列从左到右，同一列叠放的多张卡从上到下。
         行高按「只算卡片」的最高一列来定，各列的卡片相对它纵向居中；标注挂在卡片下方，不参与居中 */
      const stackHeight = (list) => {
        const live = list.filter((i) => pages[i].size);
        return live.reduce((s, i) => s + pages[i].size.h, 0) + Math.max(0, live.length - 1) * FLOW_STACK_GAP;
      };
      const rowIndices = Array.from(new Set(grid.map((cell) => cell.row))).sort((a, b) => a - b);
      /* 行内编号从左到右、按实际存在的卡依次编（叠放的一列算一个位置）；列位留空不占号 */
      const seqByRow = new Map();
      rowIndices.forEach((rowIndex) => {
        const cols = Array.from(new Set(grid.filter((cell) => cell.row === rowIndex).map((cell) => cell.col))).sort((a, b) => a - b);
        const seq = new Map(cols.map((col, k) => [col, k + 1]));
        seqByRow.set(rowIndex, seq);
      });
      const rowInfo = new Map();           /* 每一行的上下边界：跨多列的连线走两行之间的空隙时要用 */
      let rowTop = flowTop;
      rowIndices.forEach((rowIndex) => {
        const rowStart = rowTop;
        const columns = new Map();
        grid.forEach((cell, i) => {
          if (cell.row !== rowIndex) return;
          if (!columns.has(cell.col)) columns.set(cell.col, []);
          columns.get(cell.col).push(i);
        });
        const rowHeight = Math.max(...Array.from(columns.values()).map(stackHeight));
        let rowBottom = rowTop;
        columns.forEach((list, col) => {
          list.sort((a, b) => grid[a].stack - grid[b].stack);
          const stacked = list.length > 1;
          let y = rowTop + (rowHeight - stackHeight(list)) / 2;
          list.forEach((i, order) => {
            const page = pages[i];
            if (!page.size) return;                              /* 文件不存在的页：不建卡（清单里跳过并已提示过一次） */
            const w = page.size.w;
            const h = page.size.h;
            const x = colX(col) + (colWidth(col) - w) / 2;      /* 在这一列里水平居中 */
            /* 清单写了「编号」就用清单里的；标注卡自动加 -b */
            const num = page.num || (`${rowIndex + 1}-${seqByRow.get(rowIndex).get(col)}` + (stacked ? `.${order + 1}` : ''));
            const specIdx = cards.length;                        /* 本页卡在 cards 里的位置：锚点挪卡时连下方标注一起挪 */
            cards.push({ x, y, w, h, label: page.label, labelColor: page.labelColor, src: staticSrc(page.file), num, annot: false });
            let bottom = y + h + LABEL_STRIP;                    /* 页卡元素含卡片下方 40px 的编号留白 */
            let next = y + h + FLOW_STACK_GAP;                   /* 叠放的下一张卡默认从这里开始 */
            if (page.annot && !annotated.has(page.file)) {
              annotated.add(page.file);
              const annotName = annotFileBase(page.annot.file);
              /* 标注卡的高度：标注页自己报来的 → 索引按宽度记的 → 兜底 240 */
              const annotEntry = indexEntryOf(env.标注表, page.annot.file);
              const annotHMap = annotEntry && annotEntry.高度;
              const indexedAnnotH = annotHMap
                ? (Number(annotHMap[String(w)]) || (Object.keys(annotHMap).length === 1 ? Number(annotHMap[Object.keys(annotHMap)[0]]) : 0))
                : 0;
              const annotH = (env.annotHeights && env.annotHeights.get(annotName)) || (indexedAnnotH > 0 ? indexedAnnotH : 0) || ANNOT_H_FALLBACK;
              annotHUsed.set(annotName, annotH);                     /* 记下这次排版用的高度：之后报来不同的就重排 */
              cards.push({ x, y: y + h + ANNOT_GAP, w, h: annotH, label: page.annot.label, labelColor: page.annot.labelColor, src: page.annot.file + '?canvas=1', num: `${num}-b`, annot: true });
              bottom = y + h + ANNOT_GAP + annotH + LABEL_STRIP;
              next = bottom + FLOW_STACK_GAP;                   /* 有标注时，下一张叠放的卡让到标注下方 */
            }
            placed[i] = { x, y, bottom, w, h, row: rowIndex, col, colX: colX(col), colW: colWidth(col), num, label: page.label, fileBase: page.fileBase, specIdx };
            rowBottom = Math.max(rowBottom, bottom);
            y = next;
          });
        });
        rowTop = rowBottom + FLOW_ROW_GAP;
        rowInfo.set(rowIndex, { top: rowStart, bottom: rowBottom });
      });
      /* 锚点：清单写了「锚」的卡，把它和它下面叠放的卡（同列、同一行，含下方标注）整体平移，
         让这张卡自己的中心对齐目标卡的竖直中心；本列更上面的卡、别的行的卡不动。
         分组（v1.8）：同一列里前后紧挨着的几张卡锚向同一个目标（同一个原型的后续分支都写了锚）时，
         它们是一组：整组的中点对齐目标的竖直中心，目标在这一组里垂直居中。不是每张卡各自对齐目标——
         各自对齐会互相挤：第二张被第一张挡住就去推目标那一列，一张推一次，目标被越推越远、整框被拉得老长。
         组挪不上去（上面有卡）时，目标那一列一起往下让，组仍围着目标，相当于一个整体在避让。
         托举（v1.9）：写了锚的卡（组）要往下挪、而它下面同一列里还顶着一个整体（两张起的一组锚定卡，或者带着后续的单张）时，
         它其实是被下面那个整体托着的、落不下去：不把它连同下面整组拉下去，改成目标卡那一段上移过来对齐。
         例：1-3.1 锚向 1-2.1，1-3.1 下面是 1-2.2 那一组后续 → 1-2.1 提升到和 1-3.1 同一行。
         整体避让（v1.10）：一张卡和它挂了锚的后续是一个矩形整体，避让全按整体的矩形算，不按单张卡算——
         同一列里上下挨着的两个整体互不重叠，上一个的底边到下一个的顶边留固定间距（带着两张起的组时再多留一段，和虚线框之间一样宽）。
         例：1-3.1 在 1-3.2 那一组的上方时，1-3.2 的后续（1-4.1）往上冒出来的那一截也在 1-3.1 下方，两个矩形不交错。
         组内先排紧（v1.11）：排一个组之前，先把它自己组里上下挨着的两张排紧（下面那张落在上面那张的后续下方一个间距处）。
         层深的组先排，所以一条线往下分支多少层都是一两轮排完（以前每深一层要多排一轮，超过十层 12 轮就排不完）。
         被挡住的组不再偏下（v1.11）：一个组被上面的卡挡着、上不去时，把目标卡自己挪到这个组的中间——哪怕目标是自己那一组的第一张
         （以前这种目标不挪，排在后面的那一支会掉下去，层数越深掉得越多）。
         对齐不算标注（v1.12）：对中只看页卡——本卡（组）的页卡中心（中点）对目标页卡的中心，下方标注不参与。
         标注是附属件，只在避让里算（整体避让那一条）。以前对中也用含标注的矩形：锚定卡带标注时，卡心比目标卡心高「120 + 标注高 ÷ 2」，
         本卡上面压着卡挪不上去时，目标那一列被多往下推同样的距离。
         整体不往上撞（v1.12）：这一趟跟着一起挪的卡（本组、下面的叠放卡、各自的后续）里，只要有一张的上面压着不跟着挪的卡，
         整趟最多往上挪到不叠上它，差的由目标那一列挪过来（同下面「上面有卡时不能叠上去」的三种处理）。
         以前只看本卡自己上面那张：别的列里的后续被带着往上撞、被避让推回来、再把它那一组带回来，一来回撞满 12 轮，谁也对不上。
         12 轮还没排稳时提示一次（strings.unsettled）。
         逐行跟随：这张卡（组是最后一张）对上之后，它下面没写锚的叠放卡依次对齐目标卡下面的叠放卡——两列一行一行地对上。
         哪一列后来加了标注、页面高矮不一，下面的行也跟着对齐，不用每张卡各写一个锚。
         对齐不会把卡叠到上一张卡（或它的标注）上：上面让不出位置时这一行往下让，
         目标那一列没写锚的卡也跟着往下挪，两列仍在同一行；目标自己写了锚就只让本卡、不强行对齐。
         目标卡写法照搬「分支 到」的路数：写数字按页面序数（从 0 起算），写 '1-2.3' 按画布编号，
         写文字按卡片名称（重名取第一张）。目标卡自己也被锚点挪过时，反复迭代直到位置稳定 */
      const anchors = [];
      const hasAnchor = new Set();       /* 自己写了锚的卡 */
      let hasLaterAnchor = false;        /* 有指到后面框的锚：本框的连线要等目标排好再画 */
      frame.steps.forEach((step, i) => {
        if (step.anchor === undefined || !placed[i]) return;
        const target = resolveTarget(step.anchor, { placed, steps: frame.steps, frameIdx });
        if (!target || target.kind === 'same' && (target.step === i || !placed[target.step])) return;
        if (target.kind === 'same') {
          anchors.push({ i, to: target.step });
          hasAnchor.add(i);
        } else if (target.kind === 'earlier') {
          /* 目标在已排完的框里：现在就平移 */
          applyCrossAnchorShift(placed, cards, grid, placed[i], framePlaced[target.frame][target.step]);
        } else {
          crossAnchorsLater.push({ frameIdx, placed, cards, grid, fromIdx: i, target });
          hasLaterAnchor = true;
        }
      });
      if (anchors.length) {
        const colLists = new Map();
        grid.forEach((cell, idx) => {
          if (!colLists.has(cell.col)) colLists.set(cell.col, []);
          colLists.get(cell.col).push(idx);
        });
        /* 一列里从上到下的次序：先按画布行、再按叠放次序（跨了画布行的上下两张，也算「上一张」「下一张」） */
        colLists.forEach((list) => list.sort((a, b) => grid[a].row - grid[b].row || grid[a].stack - grid[b].stack || a - b));
        /* 一列里从某张卡起、和它同一画布行的卡（下方标注跟着挪）：挪动时的整体 */
        const tailOf = (idx) => {
          const list = colLists.get(placed[idx].col) || [];
          return list.slice(list.indexOf(idx)).filter((k) => grid[k].row === grid[idx].row);
        };
        const shift = (list, delta) => list.forEach((idx) => {
          const p = placed[idx];
          p.y += delta; p.bottom += delta;
          cards[p.specIdx].y += delta;
          const nxt = cards[p.specIdx + 1];
          if (nxt && nxt.annot) nxt.y += delta;
        });
        /* 分组：每个目标下，一列里前后紧挨着锚向它的几张卡是一组（中间隔着别的卡、或者跨了画布行，就另起一组）。
           记下每组的第一张、最后一张和组里的每一张；组里后面的卡跟着第一张走，不单独对齐。
           同一列里锚向同一个目标的第二组不排：它和第一组要的是同一个位置，排了会互相推 */
        const targetOf = new Map(anchors.map((a) => [a.i, a.to]));
        const blockLast = new Map();       /* 组的第一张卡 → 组的最后一张卡（只有一张的组：自己 → 自己） */
        const blockMembers = new Map();    /* 组的第一张卡 → 组里的每一张（从上到下） */
        const blockOf = new Map();         /* 组里的每一张卡 → 组的第一张卡 */
        const grouped = new Set();         /* 已经有组的「列｜目标」 */
        colLists.forEach((list, col) => {
          for (let k = 0; k < list.length;) {
            const to = targetOf.get(list[k]);
            if (to === undefined) { k += 1; continue; }
            let end = k;
            while (end + 1 < list.length && targetOf.get(list[end + 1]) === to && grid[list[end + 1]].row === grid[list[k]].row) end += 1;
            if (!grouped.has(col + '|' + to)) {
              grouped.add(col + '|' + to);
              blockLast.set(list[k], list[end]);
              blockMembers.set(list[k], list.slice(k, end + 1));
              for (let m = k; m <= end; m += 1) blockOf.set(list[m], list[k]);
            }
            k = end + 1;
          }
        });
        /* 整体（v1.10）：一张卡和它挂了锚的后续是一个矩形整体——以它为目标的那一组，再加组里每张卡各自的后续，一层层往下。
           避让全按整体的矩形算：同一列里上下挨着的两个整体互不重叠，上一个的底边到下一个的顶边留固定间距。
           例：1-2.1 + 1-3.1 是一个整体，1-2.2 连同 1-3.2 和它的后续分支是另一个整体，后者整个排在前者下方——
           1-3.2 的后续（1-4.1）往上冒出来的那一截也不会和 1-3.1 交错 */
        const childrenOf = new Map();      /* 目标卡 → 它那一组的每一张（没有后续的卡不在这张表里） */
        blockMembers.forEach((members, first) => childrenOf.set(targetOf.get(first), members));
        const unitCards = new Map();       /* 每张卡 → 它那个整体的每一张。只跟锚的写法有关，算一次就够 */
        const collect = (start) => {
          const out = [];
          const seen = new Set();
          const add = (idx) => {
            if (seen.has(idx)) return;          /* 锚互相指成环时也不会绕不出来 */
            seen.add(idx);
            out.push(idx);
            (childrenOf.get(idx) || []).forEach(add);
          };
          start.forEach(add);
          return out;
        };
        const unitOf = (idx) => {               /* 这张卡那个整体：是组里的一员就算整组，不然就是它自己这一支 */
          if (!unitCards.has(idx)) unitCards.set(idx, collect(blockOf.has(idx) ? blockMembers.get(blockOf.get(idx)) : [idx]));
          return unitCards.get(idx);
        };
        const branchOf = (idx) => {             /* 只算它自己这一支（不带同组的其它卡）：同一组里上下两张互相比的时候用 */
          const key = 'branch-' + idx;
          if (!unitCards.has(key)) unitCards.set(key, collect([idx]));
          return unitCards.get(key);
        };
        /* 这几张卡里有没有两张起的组（以组的第一张卡为准）：有的话，它和别的整体之间要多留一段组间距（和虚线框之间一样宽）。
           skip：同一个组里的上下两张互相比时，把所在的这个组本身跳过——组里上下两张之间还是普通的叠放间距 */
        const hasGroup = (list, skip) => list.some((idx) => idx !== skip && blockLast.has(idx) && blockMembers.get(idx).length >= 2);
        const cardBottom = (idx) => {           /* 卡的底边：有标注算到标注底边；没有标注去掉 40px 的编号留白 */
          const p = placed[idx];
          const annot = cards[p.specIdx + 1];
          return annot && annot.annot ? p.bottom : p.bottom - LABEL_STRIP;
        };
        /* 对中用的底边（v1.12）：只算页卡本身，不含下方标注。避让不用它——上下两个整体比的还是 cardBottom */
        const alignBottom = (idx) => placed[idx].y + placed[idx].h;
        /* 同一列里上下紧挨的两张 a、b，各算哪个整体：
           b 是一组的第一张 → 算整组；a、b 在同一组里 → 各算自己这一支（各自的后续互不重叠）；其余 a 也算它那个整体。
           间距 = 叠放间距，两个整体里有一个带着两张起的组时再加一段组间距 */
        const pairUnits = (a, b) => {
          const shared = blockOf.has(a) && blockOf.get(a) === blockOf.get(b) ? blockOf.get(a) : undefined;
          const below = blockLast.has(b) ? unitOf(b) : branchOf(b);
          const belowSet = new Set(below);
          const above = (shared !== undefined ? branchOf(a) : unitOf(a)).filter((idx) => !belowSet.has(idx));
          return { above, below, gap: FLOW_STACK_GAP + (hasGroup(above, shared) || hasGroup(below, shared) ? GROUP_GAP : 0) };
        };
        const restTop = (u) => (u.above.length ? Math.max.apply(null, u.above.map(cardBottom)) + u.gap : -Infinity);   /* 下面那个整体的顶边，最低要到这里 */
        const unitTop = (u) => Math.min.apply(null, u.below.map((idx) => placed[idx].y));
        /* b 这张卡最高能放到哪：下面那个整体的顶边要是比 b 自己还高（b 的后续往上冒），连那一截一起让开 */
        const restY = (a, b) => {
          const u = pairUnits(a, b);
          return restTop(u) + (placed[b].y - unitTop(u));
        };
        /* 这张卡挪动时要一起带走的后续：组的第一张卡带走整组（连各自的后续）；组里别的卡、不属于组的卡只带走自己这一支 */
        const movesWith = (idx) => (blockLast.has(idx) ? unitOf(idx) : branchOf(idx));
        /* 挪一个整体：这几张卡挪多少，它们各自挂了锚的后续也挪多少——后续是围着各自的目标摆的，跟着走才不会错位。
           keep：这次不该跟着动的卡（比如正对着它对齐的那一张） */
        const shiftBranch = (list, delta, keep) => {
          shift(list, delta);
          const own = new Set(list);
          const extra = new Set();
          list.forEach((idx) => movesWith(idx).forEach((k) => { if (!own.has(k) && !(keep && keep.has(k))) extra.add(k); }));
          shift(Array.from(extra), delta);
        };
        const unitCenter = (idx) => {
          const u = unitOf(idx);
          return (Math.min.apply(null, u.map((k) => placed[k].y)) + Math.max.apply(null, u.map(alignBottom))) / 2;
        };
        /* 把 b（连同它下面的卡和各自的后续）往下挪 s。b 是一组里的一员时，这一组的中间跟着往下移了多少，
           它的目标卡（连同目标下面的卡）也往下移多少——目标始终对着这一组的中间 */
        const pushDown = (b, s) => {
          const first = blockOf.get(b);
          const to = first !== undefined && blockLast.has(first) ? targetOf.get(first) : undefined;
          const track = to !== undefined && placed[to] && grid[to].col !== grid[b].col;
          const before = track ? unitCenter(first) : 0;
          shiftBranch(tailOf(b), s);
          if (track) {
            const d = unitCenter(first) - before;
            if (d > 0.5) shift(tailOf(to), d);
          }
        };
        /* 对齐关系：每个锚是一条「本组第一张 → 目标卡」，后面跟着逐行跟随的几条
           （组里最后一张下面没写锚的叠放卡 → 目标卡下面的叠放卡）。目标那一列下面没有卡了、或者到了另一个画布行，
           跟随就停，再下面的卡仍按原间距跟着走。
           目标和自己同在一列的锚不排：中心对上去就是叠在一张卡上，没有意义 */
        const links = [];
        anchors.forEach(({ i, to }) => {
          if (!blockLast.has(i) || grid[to].col === grid[i].col) return;
          const last = blockLast.get(i);
          links.push({ i, to, last });
          const li = colLists.get(grid[i].col) || [];
          const lt = colLists.get(grid[to].col) || [];
          for (let k = 1; li.indexOf(last) + k < li.length && lt.indexOf(to) + k < lt.length; k += 1) {
            const a = li[li.indexOf(last) + k];
            const b = lt[lt.indexOf(to) + k];
            if (grid[a].row !== grid[i].row || grid[b].row !== grid[to].row || hasAnchor.has(a)) break;
            links.push({ i: a, to: b, last: a });
          }
        });
        /* 先排层深的（后续分支），后排层浅的：上面那张卡要看自己后续摆在哪时，后续已经围着它摆好了 */
        const depthOf = (idx) => {
          let d = 0;
          const seen = new Set();
          for (let cur = idx; targetOf.has(cur) && !seen.has(cur); cur = targetOf.get(cur)) { seen.add(cur); d += 1; }
          return d;
        };
        links.sort((p, q) => depthOf(q.i) - depthOf(p.i));
        /* 位置由自己的对齐关系决定的卡（组的第一张、逐行跟随的卡）：别的卡对不上时不去推它。
           pushed：这次排版里被挡住的组往下推过的目标卡 */
        const selfAligned = new Set(links.map((l) => l.i));
        const pushed = new Set();
        let settled = false;                    /* 12 轮之内排稳了没：没稳的框在循环之后提示一次 */
        for (let round = 0; round < 12; round += 1) {
          let moved = false;
          links.forEach(({ i, to, last }) => {
            const card = placed[i];
            const target = placed[to];
            if (!card || !target) return;
            const list = colLists.get(card.col) || [];
            const pos = list.indexOf(i);
            if (pos < 0) return;
            const group = list.slice(pos).filter((idx) => grid[idx].row === grid[i].row);   /* 本卡（连同它这一组）和它下面叠放的卡（同列、同一行；下方标注跟着挪） */
            if (group.includes(to)) return;                  /* 目标在要挪的这段里：跳过，免得来回追 */
            /* 组内先排紧（v1.11）：组里上下挨着的两张，下面那张要落在上面那张的后续的下方一个间距处（见 restY），
               它下面的卡连同各自的后续一起往下挪。层深的组排在前面、已经排好，这一步做完这一组的整体就是个准矩形，
               接下来的居中、避让都按它算——不用等后面列扫描时再一张张往下推、推完目标又要重新居中（那样每深一层要多排一轮） */
            if (blockLast.has(i)) {
              const members = blockMembers.get(i);
              for (let m = 1; m < members.length; m += 1) {
                const lack = restY(members[m - 1], members[m]) - placed[members[m]].y;
                if (lack > 0.5) { moved = true; shiftBranch(tailOf(members[m]), lack); }
              }
            }
            const moving = new Set(group);            /* 这一趟跟着一起挪的卡：本组、下面的叠放卡、各自的后续（同 shiftBranch） */
            group.forEach((idx) => movesWith(idx).forEach((k) => moving.add(k)));
            /* 本组这个整体（组里的每一张，连同它们各自的后续）的中间对齐目标卡的中心：
               每一层都是原型对着它内部的内容（嵌套的小矩形 + 单张卡）整体垂直居中，不是只看第一张和最后一张卡 */
            const unit = blockLast.has(i) ? unitOf(i) : [i];
            const centerDelta = () => {
              const top = Math.min.apply(null, unit.map((idx) => placed[idx].y));
              const bottom = Math.max.apply(null, unit.map(alignBottom));   /* 对中只算页卡，不含标注（v1.12） */
              return (target.y + target.h / 2) - (top + bottom) / 2;
            };
            let delta = centerDelta();
            /* 本组要往下挪，而它下面（同列、同一画布行）还顶着一个整体——两张起的一组锚定卡，或者带着后续的单张锚定卡：
               本组是被下面那个整体托着的、落不下去——不把本组连同下面整个拉下去，改成目标卡那一段上移过来对齐（v1.9）。
               例：1-3.1 锚向 1-2.1，1-3.1 下面是 1-2.2 那一组后续 → 1-2.1 提升到和 1-3.1 同行。
               目标那一段 = 目标在它那一列里、同一画布行里挨着的上下几张（位置由自己的对齐关系定的卡不算，它是上限）。
               目标上面有卡、让不到位的差额，再由本组往下补；
               目标的位置由它自己的对齐关系定、或者正被别的组往下推时，不这么做（仍按老规矩本组下移） */
            const belowCards = group.slice(group.indexOf(last) + 1);
            if (delta > 0.5 && !selfAligned.has(to) && !pushed.has(to)
              && (belowCards.filter((idx) => hasAnchor.has(idx)).length >= 2
                || belowCards.some((idx) => hasAnchor.has(idx) && hasGroup(unitOf(idx), undefined)))) {
              const tList = colLists.get(target.col) || [];
              const tPos = tList.indexOf(to);
              /* 目标是一组里的一员：这一组从第一张起整个上移；不然从目标往上找挨着的、同一个画布行的卡，一起上移 */
              let head = blockOf.has(to) ? tList.indexOf(blockOf.get(to)) : tPos;
              while (!blockOf.has(to) && head > 0 && grid[tList[head - 1]].row === grid[to].row && !selfAligned.has(tList[head - 1])) head -= 1;
              const keep = new Set(unitOf(i));           /* 本卡和它的后续不动 */
              let rise = delta;                            /* 要上移的距离 */
              if (head > 0) {
                const u = pairUnits(tList[head - 1], tList[head]);
                rise = Math.min(rise, Math.max(0, unitTop(u) - restTop(u)));   /* 上面压着别的整体：只让到两个整体不重叠的位置 */
              }
              if (rise > 0.5) {
                moved = true;
                /* 目标那一段（从 head 往下、同一画布行的卡，连同各自的后续）上移；目标是一组里的一员时，
                   这一组往上各级的目标（它们是围着这一组摆的）连同各自下面的卡也一起上移，不然下一轮又被拉回来 */
                shiftBranch(tList.slice(head).filter((idx) => grid[idx].row === grid[to].row && !keep.has(idx)), -rise, keep);
                for (let cur = to, guard = 0; blockOf.has(cur) && guard < 24; guard += 1) {
                  const top = targetOf.get(blockOf.get(cur));
                  if (top === undefined || !placed[top] || grid[top].col === target.col) break;
                  shiftBranch(tailOf(top).filter((idx) => !keep.has(idx)), -rise, keep);
                  cur = top;
                }
              }
              delta = centerDelta();                        /* 让完还差的，由本组往下补 */
            }
            /* 上面有卡时不能叠上去：本组这个整体至少要落在上面那个整体的下方一个间距处（见 restY）。
               看的是这一趟跟着一起挪的每一张卡（v1.12）：每一列里跟着挪的最上面那张，它上面那张不跟着挪时才算压着，取最紧的一个。
               以前只看本卡自己上面那张：别的列里的后续被带着往上撞、被避让推回来、再把它那一组带回来，一来回撞满 12 轮，谁也对不上。
               压着的那张在另一个画布行时 sameRow 为 false，按下面「上面是上一个画布行的卡」处理 */
            let minY = -Infinity;
            let sameRow = true;
            moving.forEach((idx) => {
              const l = colLists.get(grid[idx].col) || [];
              const k = l.indexOf(idx);
              if (k <= 0 || moving.has(l[k - 1])) return;
              minY = Math.max(minY, restY(l[k - 1], idx) - (placed[idx].y - card.y));
              if (grid[l[k - 1]].row !== grid[idx].row) sameRow = false;
            });
            if (minY > -Infinity && card.y + delta < minY - 0.5) {
              if (blockLast.has(to) && selfAligned.has(to) && sameRow) {
                /* 目标是另一组的第一张（v1.11）：以前遇到这种目标只让本组、不挪目标，本组被上面挡住时就对着目标偏下——
                   排在后面的那一支会掉下去，层数越深掉得越多。现在只把目标卡自己往下挪到本组的中间；它那一组紧接着
                   （同一轮里，它那一层排在后面）对着它重新居中，连同各自的后续一起走，上面每一层也跟着对中。
                   只挪这一张卡、不挪它下面的组员：不然组里会被顶出多余的一段空白 */
                shift([to], minY - (card.y + delta));
                pushed.add(to);
                delta = minY - card.y;
                moved = true;
              } else if (selfAligned.has(to) || !sameRow) {
                delta = minY - card.y;                      /* 目标在逐行跟随（位置由自己的对齐关系定），或者上面是上一个画布行的卡：目标不挪，本组只让到不重叠的位置 */
              } else {
                shift(tailOf(to), minY - (card.y + delta));  /* 目标那一列一起往下让：目标仍在本组的中间 */
                pushed.add(to);
                delta = minY - card.y;
                moved = true;
              }
            }
            if (Math.abs(delta) < 0.5) return;
            moved = true;
            shiftBranch(group, delta);
          });
          /* 整体避让（v1.10）：每一列里上下紧挨的两张卡，各按它那个整体的矩形来比——
             上面那个整体的底边 + 间距 ≤ 下面那个整体的顶边。挨不上就往下载：下面这张（连同它下面的卡，还有它们各自的后续）；
             上面那个整体不动 */
          colLists.forEach((list) => {
            for (let k = 1; k < list.length; k += 1) {
              if (grid[list[k - 1]].row !== grid[list[k]].row) continue;
              const need = restY(list[k - 1], list[k]);
              if (placed[list[k]].y >= need - 0.5) continue;
              moved = true;
              pushDown(list[k], need - placed[list[k]].y);
            }
          });
          /* 同在一列、上下跨了画布行的两张卡也不能叠在一起：上面那张被挪下来压住了下面的卡时，
             下面的卡（连同它在那一行里下面的卡）往下让 */
          colLists.forEach((list) => {
            for (let k = 1; k < list.length; k += 1) {
              if (grid[list[k - 1]].row === grid[list[k]].row) continue;
              const above = placed[list[k - 1]];
              const card = placed[list[k]];
              const aboveAnnot = cards[above.specIdx + 1];
              const minY = (aboveAnnot && aboveAnnot.annot ? above.bottom : above.bottom - LABEL_STRIP) + FLOW_STACK_GAP;
              if (card.y >= minY - 0.5) continue;
              moved = true;
              shift(tailOf(list[k]), minY - card.y);
            }
          });
          if (!moved) { settled = true; break; }
        }
        /* 排了 12 轮还在挪：卡不会叠（每轮最后都过了一遍避让），但有的锚可能没对上——如实提示，不悄悄截断 */
        if (!settled && env.strings && env.strings.unsettled) {
          warnOnce(env, 'unsettled:' + frameIdx, env.strings.unsettled.split('{frame}').join(frame.title));
        }
      }
      /* 这个框的内容不越过本框该有的上沿：锚点把卡往上挪过了头（比如高页锚向矮页）时，全框的卡一起下移。
         这样各个虚线框之间始终保持原来的间距，不会和上一个虚线框叠到一起 */
      let contentTop = Infinity;
      placed.forEach((p) => { if (p) contentTop = Math.min(contentTop, p.y); });
      if (contentTop < flowTop - 0.5) {
        const lift = flowTop - contentTop;
        placed.forEach((p) => { if (p) { p.y += lift; p.bottom += lift; } });
        cards.forEach((c) => { c.y += lift; });
      }
      /* 挪完之后行的上下边界跟着重算（跨行连线的走廊要用） */
      rowIndices.forEach((rowIndex) => {
        let top = Infinity;
        let bottom = -Infinity;
        let any = false;
        grid.forEach((cell, i) => {
          if (cell.row !== rowIndex || !placed[i]) return;
          any = true;
          top = Math.min(top, placed[i].y);
          bottom = Math.max(bottom, placed[i].bottom);
        });
        if (any) rowInfo.set(rowIndex, { top, bottom });
      });
      /* 每张卡记下所在行的下边界和下一行的上边界（没有下一行为 null） */
      rowIndices.forEach((rowIndex, k) => {
        const info = rowInfo.get(rowIndex);
        const next = k + 1 < rowIndices.length ? rowInfo.get(rowIndices[k + 1]) : null;
        const prev = k > 0 ? rowInfo.get(rowIndices[k - 1]) : null;
        grid.forEach((cell, i) => {
          if (cell.row !== rowIndex || !placed[i]) return;    /* 文件不存在的页没有 placed：跳过 */
          placed[i].rowTop = info.top;
          placed[i].rowBottom = info.bottom;
          placed[i].prevRowBottom = prev ? prev.bottom : null;
          placed[i].nextRowTop = next ? next.top : null;
        });
      });
      /* 连线：arrow 指向流程里的下一张卡；branch 是从同一张卡再引出的箭头（to 是目标卡在 steps 里的序号）。
         目标不存在就不画这一支：流程框最后一页写的箭头（没有下一页）、分支的「到」超出范围。
         自动（auto，2.3）：清单里声明为系统自动的流转，画成虚线。
         走线、交汇点、文字都在 画布-连线.js（v1.13） */
      const arrows = [];
      placed.forEach((card, i) => {
        if (!card) return;
        const step = frame.steps[i];
        /* 目标不存在就不画这一支：流程框最后一页写的箭头（没有下一页）、分支的「到」超出范围 */
        if (step.arrow && placed[i + 1]) arrows.push({ from: card, to: placed[i + 1], text: step.arrow, color: step.arrowColor, main: true, auto: step.auto });
        /* 分支的「到」：数字按页面序数（本框内）；字符串按 画布编号/名称/文件名 先本框、再到全画布；
           跨框的目标登记到 deferredLinks，全部框排完后再画 */
        (step.branch || []).forEach((b) => {
          const target = resolveTarget(b.to, { placed, steps: frame.steps, frameIdx });
          if (!target) {
            if (typeof b.to !== 'number') warnOnce(env, 'branch:' + b.to, env.strings.noTarget.split('{to}').join(String(b.to)));
            return;
          }
          if (target.kind === 'same') {
            if (placed[target.step]) arrows.push({ from: card, to: placed[target.step], text: b.text, color: b.color, auto: b.auto });
          } else {
            /* 前面框的目标已经排好，直接用它的位置；后面框的（kind later）排完再解析 */
            deferredLinks.push({ from: card, fromFrame: frameIdx, text: b.text, color: b.color, auto: b.auto, target: target.kind === 'earlier' ? framePlaced[target.frame][target.step] : target });
          }
        });
      });
      /* 连线不穿过的画布内容：每张卡连同编号留白、标注算一个整体，中间不留通道；
         前面几个框已经排好的卡、它们的框名（在框顶部的留白里）和画布大标题也算 */
      const obstacles = laidUnits.slice().concat(frameObstacles(), titleObstacle());
      placed.forEach((p) => {
        if (!p) return;
        p.unit = unitRect(p);
        obstacles.push(p.unit);
        laidUnits.push(p.unit);
      });
      /* 名称占位（v1.13）：卡片下方那行名称，缩小看时按 --page-label-scale 放大（最多 8 倍），连线也要避开。
         占位按放大到 8 倍算：x 是卡左缘，y 从卡元素底边（页高 + 40px 编号留白）下方 32px（名称的 bottom）减去名称自身高度起，
         宽是名称宽 × 8、收到不超过卡宽，高是名称高 × 8。
         名称宽不量（2.3）：编号那一段字数 × 6（10px 等宽字体）+ 8px 间距 + 名称文字的宽度（11px：中日韩一字一个字号宽，其它半个）；高 15。
         以前量的是 DOM 上 .page-label 的 offsetWidth，跟着机器上的字体变 */
      const nameOfIdx = {};
      cards.forEach((spec, i) => {
        const lw = Array.from(String(spec.num || '')).length * 6 + 8 + 文字宽(spec.label || '', 11);
        const lh = 15;
        nameOfIdx[i] = { num: spec.num, x: spec.x, y: spec.y + spec.h + LABEL_STRIP + 32 - lh, w: Math.min(lw * 8, spec.w), h: lh * 8 };
        laidNames.push(nameOfIdx[i]);
      });
      placed.forEach((p) => { if (p && nameOfIdx[p.specIdx]) p.name = nameOfIdx[p.specIdx]; });
      /* 行与行之间的走廊：跨行连线走这里 */
      const corridors = [];
      for (let k = 0; k + 1 < rowIndices.length; k += 1) {
        const upper = rowInfo.get(rowIndices[k]);
        const lower = rowInfo.get(rowIndices[k + 1]);
        corridors.push({ r0: rowIndices[k], r1: rowIndices[k + 1], y0: upper.bottom, y1: lower.top, lane: new Map() });
      }
      /* 框里有指到后面框的锚时，连线先不画（目标还没排、卡还要挪）：登记到 pendingFrameArrows，
         全部框排完、跨框锚挪完卡再画；没有的话照旧当场画 */
      const colW = colWidth;
      const maxCol = Math.max.apply(null, grid.map((cell) => cell.col));
      if (hasLaterAnchor) {
        pendingFrameArrows.set(frameIdx, { arrows, colX, colW, maxCol, grid, placed, cards });
      } else {
        const got = 连线模块().画(arrows, { units: obstacles, names: laidNames, colX: colX, colW: colW, maxCol: maxCol, gap: FLOW_GAP, corridors: corridors }, links);
        Array.prototype.push.apply(arrowSpecs, got.arrows);
      }
      /* 虚线框：框住这一框的卡。本框的卡在全部卡片里的起止下标记在框上。
         没有卡的框（空流程，或页面文件都不存在）：按一张默认页卡在本框该在的位置（flowTop）占位。
         以前拿前面各框的卡来算：算出来的框和第一个框一样大、一样位置，整框叠在它上面；
         空框排在第一个时没有卡可拿，整张画布的坐标都成了 NaN。占位卡只用来算框，不进卡片列表 */
      const cardStart = allCards.length;
      Array.prototype.push.apply(allCards, cards);
      const boxCards = cards.length ? cards : [{ x: flowFirstX, y: flowTop, w: DEFAULT_PAGE_W, h: DEFAULT_PAGE_H }];
      const fr = groupFrame(frame.title, boxCards, frame.titleColor, frame.titleNote, frame.titleNoteColor, [cardStart, allCards.length]);
      frames.push(fr);
      flowTop = fr.top + fr.height + GROUP_GAP + GROUP_PAD_TOP + GROUP_LABEL_SPACE;
      /* 登记本框：后面的框解析跨框目标（编号/名称/文件名）时要到这里找卡片 */
      framePlaced.push(placed);
      frameCtxs.push({ colX, colW: colWidth, maxCol: maxCol });
    });
    /* ===== 跨框目标收尾：所有框都排完了，后面框的目标现在都能解析 ===== */
    /* 指到后面框的锚：平移本卡（连同叠放与标注） */
    crossAnchorsLater.forEach((ca) => {
      const t = resolveLater(ca.target);
      if (!t) return;
      applyCrossAnchorShift(ca.placed, ca.cards, ca.grid, ca.placed[ca.fromIdx], t);
    });
    /* 有指到后面框的锚的框：连线现在画（卡挪定了，障碍按整张画布算） */
    pendingFrameArrows.forEach((pending) => {
      const units = laidUnits.slice().concat(frameObstacles(), titleObstacle());
      const got = 连线模块().画(pending.arrows, {
        units: units,
        names: laidNames,
        colX: pending.colX,
        colW: pending.colW,
        maxCol: pending.maxCol,
        gap: FLOW_GAP,
        corridors: [],         /* 行间走廊只对框内跨行连线有意义；跨框连线走通用寻路 */
      }, links);
      Array.prototype.push.apply(arrowSpecs, got.arrows);
    });
    /* 跨框的分支连线：按出发的框分组画，走线用出发框的列位 */
    if (deferredLinks.length) {
      deferredLinks.forEach((l) => {
        l.to = resolveLater(l.target);
        if (!l.to) warnOnce(env, 'branch:' + l.target.key, env.strings.noTarget.split('{to}').join(String(l.target.key)));
      });
      const byFrame = new Map();
      deferredLinks.forEach((l) => {
        if (!l.to) return;
        if (!byFrame.has(l.fromFrame)) byFrame.set(l.fromFrame, []);
        byFrame.get(l.fromFrame).push({ from: l.from, to: l.to, text: l.text, color: l.color, auto: l.auto });
      });
      const units = laidUnits.slice().concat(frameObstacles(), titleObstacle());
      byFrame.forEach((flow, frameIdx) => {
        const ctx = frameCtxs[frameIdx];
        const got = 连线模块().画(flow, {
          units: units,
          names: laidNames,
          colX: ctx ? ctx.colX : ((c) => c * 0),
          colW: ctx ? ctx.colW : (() => DEFAULT_PAGE_W),
          maxCol: ctx ? ctx.maxCol : 0,
          gap: FLOW_GAP,
          corridors: [],
        }, links);
        Array.prototype.push.apply(arrowSpecs, got.arrows);
      });
    }
    const toObject = (m) => { const o = {}; m.forEach((v, k) => { o[k] = v; }); return o; };
    return {
      cards: allCards,
      frames: frames,
      arrows: arrowSpecs,
      links: links,
      mainTitle: mainTitle,
      marks: links.marks || [],
      names: laidNames,
      /* 连线不穿过的画布内容，给自动检查用：每张卡连同标注的整体、各个框名所在的留白、画布大标题 */
      units: laidUnits.concat(frameObstacles(), titleObstacle()),
      laidOut: toObject(laidOut),
      annotH: toObject(annotHUsed),
    };
  }

  return {
    排版: buildCanvas,
    页尺寸: pageSizeOf, annotFileBase: annotFileBase, indexEntryOf: indexEntryOf, parseSize: parseSize,
    MAIN_TITLE_SIZE: MAIN_TITLE_SIZE, MAIN_TITLE_LINE: MAIN_TITLE_LINE, MAIN_TITLE_GAP: MAIN_TITLE_GAP,
    DEFAULT_PAGE_W: DEFAULT_PAGE_W, DEFAULT_PAGE_H: DEFAULT_PAGE_H, GROUP_LABEL_SPACE: GROUP_LABEL_SPACE, LABEL_STRIP: LABEL_STRIP,
  };
});
