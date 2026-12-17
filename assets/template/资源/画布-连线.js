
/* ═══════════════════════════════════════════════════════════
   画布引擎 · 流程连线（v1.13）：定端口 → 排次序、选车道 → 避开画布内容 → 标交汇点 → 放文字 → 画出来。
   挂到 window.画布引擎（E）上的跨模块接口：
     E.drawFlowArrows(links, info)            排版模块排完一个框（或跨框连线）后调用
     E.ARROW_LABEL_SIZE / E.ARROW_LABEL_LINE / E.LABEL_COL   导出绘制箭头文字时用
   window.画布连线 是全部连线的数据（自动检查用），排版模块负责清空、本模块负责追加。
   ═══════════════════════════════════════════════════════════ */
(() => {
  const E = window.画布引擎;
  const world = E.dom.world;

  /* 箭头文字：字号、行高、文字底边离连线的间隙。和 画布.css、导出画布.js 里 .arrow-label 的写法保持一致 */
  const ARROW_LABEL_SIZE = 22;
  const ARROW_LABEL_LINE = 30;
  const ARROW_LABEL_GAP = 8;
  /* 箭头转角的圆角半径；分叉点（竖干上有分支拐出去的地方）圆点的半径 */
  const ARROW_CORNER = 18;
  const ARROW_DOT = 5;
  /* 连线端口与走线（v1.12）：入口离中线的距离；第二个出口再让开的距离；箭头尖离目标卡边缘、出线点离本卡边缘；
     线离画布内容的最小距离；通道里竖干离列边缘的距离和彼此的间距；跨线弧的半径、断口的半长 */
  const PORT_OFF = 80;
  const PORT_OFF2 = 160;
  const TIP_GAP = 9;
  const EXIT_GAP = 6;
  const ARROW_CLEAR = 24;
  const LANE_EDGE = 40;
  const LANE_GAP = 22;
  /* 出口出来只要要拐弯，第一段至少这么长（v1.13）；空间不够时才放宽。不直接改 LANE_EDGE——它在别处还有别的含义 */
  const EXIT_RUN = 160;
  /* 进目标卡只要要拐弯，最后一段至少这么长（v1.13，和 EXIT_RUN 对称）；空间不够时才放宽 */
  const ENTRY_RUN = 160;
  const HOP_R = 8;
  const GAP_HALF = 6;
  /* 挑走法时的评分，一律折成「多走多少像素」：一处交叉、和不相连的线重合一段、多拐一个弯、端口方案每往后排一位各记多少 */
  const CROSS_COST = 1500;
  const OVERLAP_COST = 12000;
  const BEND_COST = 300;
  const PLAN_COST = 600;
  /* 连线文字：每一小段线周围「空间」的半宽（文字只待在自己的空间里，和别的线的空间重叠处是禁区）；
     竖排一列的宽度；文字离箭头尖、离线段另一头的距离 */
  const LABEL_HALF = 80;
  const LABEL_COL = 34;
  const LABEL_ANCHOR = 16;
  E.ARROW_LABEL_SIZE = ARROW_LABEL_SIZE;
  E.ARROW_LABEL_LINE = ARROW_LABEL_LINE;
  E.LABEL_COL = LABEL_COL;

  /* ===== 流程连线（v1.13）：定端口 → 排次序、选车道 → 避开画布内容 → 标交汇点 → 放文字 =====
     from / to 是两张页面卡在画布上的位置（placed[i]：x、y、w、h 是页卡；bottom 含编号留白和标注）。
     端口：出口在一条边的正中，没有圆点，方向只靠箭头尖；同一条边的出线共用，逆向的回线从下半区出（上下两条边是右半区）。
     出口方向：目标跨行又跨列的，隔两列及以上从朝向目标那一行的边出（在下底边、在上顶边），走两行之间的走廊，只隔一列从左、右缘出一拐下去；同行从左、右缘出，同列从上、下边出。
     入口不变：正中一个、偏上偏下 80px 各一个，同半区进来的线共用；对齐的顺向直线落在对方的正中（卡片的「尾巴」）。
     每条边最多两个出口。第二个出口只在一种情况下开：从正中出去必然和进本卡这一侧半区的线交叉，这时在那条线的外侧另开一个。
     底边上的出口、入口避开本卡的名称占位（按放大 8 倍的占位算），挪到占位右边 24px 处，放不下就不从底边出、进（尾巴除外）。
     走法：直线 → 一次拐 → 经通道的折线 → 跨行走廊（含从侧面进）→ 绕开中间的卡；出口出来、进目标之前只要要拐弯，
     第一段至少 160px（EXIT_RUN）、最后一段至少 160px（ENTRY_RUN），
     空间不够、免不了交叉时才放宽，放宽取拐弯最少那一档里「第一段、最后一段、到旁边并行线的间距三者里最小」大的；免不了交叉时按代价挑（拐弯、交叉重合、长短折在代价里，
     同样拐弯同样交叉里短的那段长的优先），比严格那遍挑中的便宜才用；都走不通时用通用正交寻路，仍不通画虚线并在控制台提示。
     障碍：只走卡片之间的空隙，名称占位也是障碍；所有走法都得穿名称时才穿过去并提示，实在不通画虚线，不静默穿过卡片。
     同列上下正对着的竖直直线（尾巴）保持正中，允许经过起点卡、终点卡（连同标注卡）自己的名称。
     合并：同一张卡引出的几支先并成一条再分头拐；汇到同一张卡同一个入口、但不同卡的几支尽早并成一条干线，既不同源也不同目标的不并。
     交汇点：相连（共用出口、入口或一段线）的两线画实心圆点，三线及以上画空心圆环；不相连的线交叉时后让先、分支让主线，
     让的那支画跨线弧，密集处改断口。文字见 placeArrowLabel。 */
  const SIDE_OUT = { r: [1, 0], l: [-1, 0], t: [0, -1], b: [0, 1] };        /* 一条边朝外的方向 */
  const MIN_STUB = 14;        /* 出来、进去那两小段至少这么长 */
  const MIN_SEG = 8;          /* 折线里每一段至少这么长 */
  const RING_R = 7.5;         /* 多线相连的空心圆环的半径 */
  const isHoriz = (v) => v[1] === 0;
  const nearPt = (p, q, d) => Math.abs(p[0] - q[0]) <= d && Math.abs(p[1] - q[1]) <= d;
  const round2 = (v) => Math.round(v * 100) / 100;
  const rectsHit = (a, b, gap) => a.x < b.x + b.w + gap && a.x + a.w > b.x - gap && a.y < b.y + b.h + gap && a.y + a.h > b.y - gap;
  /* 画布上全部连线的数据，自动检查用：每支线从哪出、进哪、拐点、交叉数、是不是兜底的虚线 */
  window.画布连线 = [];

  /* 卡片某条边上离中线 off 的位置（左右两条边往下为正，上下两条边往右为正）。卡太矮、太窄时收进来，不出边 */
  function clampOff(c, side, off) {
    const half = Math.max(0, (side === 'l' || side === 'r' ? c.h : c.w) / 2 - ARROW_CLEAR);
    return Math.max(-half, Math.min(half, off));
  }
  /* 卡片某条边上的一个点，gap 是离边缘的距离：出线那一头是线的起点，进线那一头是箭头尖 */
  function sidePoint(c, side, off, gap) {
    const o = clampOff(c, side, off);
    if (side === 'r') return [c.x + c.w + gap, c.y + c.h / 2 + o];
    if (side === 'l') return [c.x - gap, c.y + c.h / 2 + o];
    if (side === 't') return [c.x + c.w / 2 + o, c.y - gap];
    return [c.x + c.w / 2 + o, c.bottom + gap];
  }
  /* 底边上的口避开本卡的名称占位（v1.13）：离原来的位置最近、又在线的安全距离（ARROW_CLEAR）之外的点，
     就是挪到占位右边、恰好让出安全距离的地方（取整后仍要不碰到，必要时向上取整）；原来就碰不到的不动。
     挪过去超出 clampOff 的范围时返回 null：这条边对这个口不可用 */
  function dodgeName(c, side, off) {
    if (side !== 'b' || !c.name) return off;
    const r = c.name;
    const mid = c.x + c.w / 2;
    const x = mid + off;
    if (x + ARROW_CLEAR <= r.x || x - ARROW_CLEAR >= r.x + r.w) return off;      /* 碰不到占位，不用挪 */
    /* 先取整再比：拿没取整的值比会差出不到 1px，取整后被 clampOff 夹回去又碰到占位 */
    const moved = Math.ceil(r.x + r.w + ARROW_CLEAR - mid);
    return moved <= Math.max(0, c.w / 2 - ARROW_CLEAR) ? moved : null;
  }
  /* 一个口（[边, 离中线]）过 dodgeName：放不下返回 null，挪了返回新的口 */
  const dodgePort = (c, port) => {
    const off = dodgeName(c, port[0], port[1]);
    return off === null ? null : (off === port[1] ? port : [port[0], off]);
  };

  /* ===== 定端口：这支线从 from 的哪条边、哪个口出，进 to 的哪条边、哪个口。按优先级列出几套 ===== */
  function portPlans(link, units) {
    const f = link.from;
    const t = link.to;
    const dx = t.x + t.w / 2 - (f.x + f.w / 2);
    const dy = t.y + t.h / 2 - (f.y + f.h / 2);
    const plans = [];
    if (Math.abs(dy) < PORT_OFF) {
      /* 横向对齐：顺向的直线落在对方的正中；逆向的回线走两边的下半区，也是直线 */
      const out = dx > 0 ? 'r' : 'l';
      const off = dx > 0 ? 0 : PORT_OFF;
      plans.push(dx > 0
        ? { exit: ['r', 0], entry: ['l', 0], pair: 'fwd', straightOnly: true }
        : { exit: ['l', PORT_OFF], entry: ['r', PORT_OFF], pair: 'back', straightOnly: true });
      /* 中间隔着卡、直线走不通时（隔一列回指这类）：还从这个口出，在两列之间的通道里拐上去或拐下来，绕过中间的卡 */
      plans.push({ exit: [out, off], entry: [dx > 0 ? 'l' : 'r', -PORT_OFF], pair: 'fan' });
      plans.push({ exit: [out, off], entry: [out, -PORT_OFF], pair: 'fan' });
    } else if (Math.abs(dx) < PORT_OFF) {
      /* 同列上下：顺向的竖直线落在正中；逆向的回线走右半区 */
      plans.push(dy > 0
        ? { exit: ['b', 0], entry: ['t', 0], pair: 'fwd', straightOnly: true }
        : { exit: ['t', PORT_OFF], entry: ['b', PORT_OFF], pair: 'back', straightOnly: true });
      /* 中间隔着叠放的卡（连同标注）时：从朝向目标的那条边出来，沿列旁的通道绕。
         往下的走右侧的通道、进目标卡的右半边；往上的走左侧的通道、进左半边——一上一下的两支各走一边，不会交叉 */
      plans.push(dy > 0
        ? { exit: ['b', 0], entry: ['r', -PORT_OFF], pair: 'detour' }
        : { exit: ['t', 0], entry: ['l', PORT_OFF], pair: 'detour' });
      plans.push(dy > 0
        ? { exit: ['b', 0], entry: ['l', -PORT_OFF], pair: 'detour' }
        : { exit: ['t', 0], entry: ['r', PORT_OFF], pair: 'detour' });
    } else if (f.row === t.row) {
      /* 同一行、上下错开：从朝向目标的那条边出来，在两列之间的通道里拐上去或拐下来，进目标正对的那条边 */
      const out = dx > 0 ? 'r' : 'l';
      const half = dy > 0 ? -PORT_OFF : PORT_OFF;             /* 从上面来进上半区，从下面来进下半区 */
      plans.push({ exit: [out, 0], entry: [dx > 0 ? 'l' : 'r', half], pair: 'fan' });
      plans.push({ exit: [out, 0], entry: [out, half], pair: 'fan' });   /* 正对的那条边进不去时，从同一侧绕 */
    } else {
      /* 不同行又不同列：隔两列及以上从朝向目标那一行的边出（目标在下从底边出、在上从顶边出），走两行之间的走廊；
         左右缘出线的两套排在后面并记 late 罚分（tryPlan 里按 (pi + late) × PLAN_COST 加价）——
         罚分取 600 × 2：隔两列及以上时，底边 / 顶边那套 2～3 个拐弯的走廊走法压得过左右缘那套 1 拐弯的
         （1 拐要先多付 1800 排位分，2 拐只多花 600 的拐弯钱），但底边 / 顶边那套要 4 个拐弯以上才能不交叉时
         （4 拐的 1200 加上绕远的长度压不过 1800），就让左右缘那套赢；
         只隔一列照 v1.12 的次序：左右缘两套在前（出一拐直接下去更自然，硬走走廊会挤成三拐），底边 / 顶边那套在后。
         入口沿用原来的选择——目标卡这一侧紧挨着叠放卡时不往两张卡中间插、先从侧面进，否则从上、下边缘进 */
      const out = dx > 0 ? 'r' : 'l';
      const down = t.row > f.row;
      const edge = { exit: [out, 0], entry: [down ? 't' : 'b', dx > 0 ? -PORT_OFF : PORT_OFF], pair: 'cross' };
      const side = { exit: [out, 0], entry: [dx > 0 ? 'l' : 'r', down ? -PORT_OFF : PORT_OFF], pair: 'cross' };
      const crowded = stackedBeside(t, down ? 't' : 'b', units, [f.unit, t.unit]);
      const through = { exit: [down ? 'b' : 't', 0], entry: (crowded ? side : edge).entry, pair: 'cross' };
      if (Math.abs(t.col - f.col) >= 2) {
        plans.push(through);
        plans.push(Object.assign({ late: 2 }, crowded ? side : edge));
        plans.push(Object.assign({ late: 2 }, crowded ? edge : side));
      } else {
        plans.push(crowded ? side : edge);
        plans.push(crowded ? edge : side);
        plans.push(through);
      }
    }
    /* 口都保持原始位置（v1.13）：底边上的口避不避开名称占位，等走线时按「名称算不算障碍」再定（tryPlan 里做），
       这样名称不算障碍的那一遍还能用回原始的口 */
    return plans;
  }
  /* 一张卡的某一侧是不是紧挨着叠放的卡（上、下 420px 之内有压着它 x 范围的整体） */
  const stackedBeside = (t, side, units, skip) => units.some((u) => u !== skip[0] && u !== skip[1]
    && u.x < t.x + t.w && u.x + u.w > t.x
    && (side === 't' ? u.y + u.h <= t.y && u.y + u.h > t.y - 420 : u.y >= t.bottom - 40 && u.y < t.bottom + 420));
  /* 走廊：紧挨着 toRow 那一行、朝向 fromRow 那一侧的行间空隙 */
  const corridorNear = (info, toRow, fromRow) => info.corridors.find((c) => (toRow > fromRow ? c.r1 === toRow : c.r0 === toRow)) || null;
  /* 通道：列与列之间的空隙（-1 是第一列左边，maxCol 是最后一列右边）。竖干从靠左那一列的边缘 LANE_EDGE 起、每根隔 LANE_GAP；
     最左边的通道没有左列，从右往左数 */
  function laneX(info, ch, k) {
    const lx = ch >= 0 ? info.colX(ch) + info.colW(ch) : info.colX(0) - info.gap;
    return (ch < 0 ? lx + info.gap - LANE_EDGE : lx + LANE_EDGE) + (ch < 0 ? -LANE_GAP : LANE_GAP) * k;
  }

  /* ===== 几何：相碰、相交、共线重叠 ===== */
  /* 一段横平竖直的线（四周留 clear）是否碰到矩形 */
  function lineHitsRect(p, q, r, clear) {
    return Math.min(p[0], q[0]) - clear < r.x + r.w && Math.max(p[0], q[0]) + clear > r.x
      && Math.min(p[1], q[1]) - clear < r.y + r.h && Math.max(p[1], q[1]) + clear > r.y;
  }
  /* 整条折线是否避开画布内容。出发那一小段可以伸进本卡的安全边（从出线点往里数，只让得到边的这一截），
     到达那一小段可以伸进目标卡的安全边（只让得到箭头尖的这一截）：线就是贴着它的边出来、进去的。
     伸进去更长的不要——那是从背面穿过卡片再拐进端口，或者贴着卡的边缘滑行 */
  function pathClear(pts, units, own, names, exempt) {
    for (let i = 0; i + 1 < pts.length; i += 1) {
      const a = pts[i];
      const b = pts[i + 1];
      const last = i + 2 === pts.length;
      const k = a[1] === b[1] ? 0 : 1;                 /* 横线量 x，竖线量 y */
      const s = Math.min(a[k], b[k]);
      const e = Math.max(a[k], b[k]);
      for (let n = 0; n < units.length; n += 1) {
        const u = units[n];
        if (!lineHitsRect(a, b, u, ARROW_CLEAR)) continue;
        const fromOwn = i === 0 && u === own[0];       /* 出发那一小段贴着本卡 */
        const toOwn = last && u === own[1];            /* 到达那一小段贴着目标卡 */
        if (!fromOwn && !toOwn) return false;
        let allow = 0;
        if (fromOwn) allow = ARROW_CLEAR - EXIT_GAP + 1;
        if (toOwn) allow = Math.max(allow, ARROW_CLEAR - TIP_GAP + 1);
        const lo = (k ? u.y : u.x) - ARROW_CLEAR;
        const hi = k ? u.y + u.h : u.x + u.w;
        if (Math.min(e, hi + ARROW_CLEAR) - Math.max(s, lo) > allow) return false;
      }
      /* 名称占位也是障碍（v1.13），exempt 里的豁免（同列直线两端卡自己的名称）不算 */
      if (names) {
        for (let n = 0; n < names.length; n += 1) {
          const r = names[n];
          if (!r || (exempt && exempt.indexOf(r) >= 0)) continue;
          if (lineHitsRect(a, b, r, ARROW_CLEAR)) return false;
        }
      }
    }
    return true;
  }
  /* 同列上下正对的竖直直线（straightOnly）是卡片的「尾巴」：允许穿过起点卡、终点卡自己的名称占位，
     连同挂在两张卡整体底边下面的全部名称占位（标注卡的，v1.13）。names 是 ctx.names，拿它来挑底边下的占位 */
  const tailNames = (link, plan, names) => {
    if (!(plan.straightOnly && !isHoriz(SIDE_OUT[plan.exit[0]]))) return null;
    const ends = [link.from.unit, link.to.unit];
    const out = [link.from.name, link.to.name];
    (names || []).forEach((r) => {
      if (!r || out.indexOf(r) >= 0) return;
      /* 顶边不高于整体底边、左缘落在整体的横向范围里：挂在整体底边下面的（标注卡的名称） */
      if (ends.some((u) => r.y >= u.y + u.h - 1 && r.x >= u.x && r.x < u.x + u.w)) out.push(r);
    });
    return out;
  };
  /* 这条折线穿过了哪些名称占位，返回卡的编号列表（尾巴豁免的不算） */
  function namesHitBy(pts, names, exempt) {
    const out = [];
    (names || []).forEach((r) => {
      if (!r || (exempt && exempt.indexOf(r) >= 0)) return;
      for (let i = 0; i + 1 < pts.length; i += 1) {
        if (lineHitsRect(pts[i], pts[i + 1], r, ARROW_CLEAR)) { out.push(r.num); break; }
      }
    });
    return out;
  }
  /* 两段横平竖直的线段的交点。共线的不算，返回 null */
  function segCross(a, b, c, d) {
    const aH = a[1] === b[1];
    if (aH === (c[1] === d[1])) return null;
    const h = aH ? [a, b] : [c, d];
    const v = aH ? [c, d] : [a, b];
    const x = v[0][0];
    const y = h[0][1];
    if (x < Math.min(h[0][0], h[1][0]) || x > Math.max(h[0][0], h[1][0])) return null;
    if (y < Math.min(v[0][1], v[1][1]) || y > Math.max(v[0][1], v[1][1])) return null;
    return [x, y];
  }
  /* 交点是不是落在这段线的中间（离两头至少 1px） */
  const segInside = (p, a, b) => (a[1] === b[1]
    ? p[0] > Math.min(a[0], b[0]) + 1 && p[0] < Math.max(a[0], b[0]) - 1
    : p[1] > Math.min(a[1], b[1]) + 1 && p[1] < Math.max(a[1], b[1]) - 1);
  /* 两根折线的外接矩形不搭界：既不会有交点也共不了线。量外接矩形便宜，先把远处的线挡掉
     （结果和逐段算完全一样，少扫很多段；性能修复） */
  const bboxApart = (pts, line) => {
    let ax0 = pts[0][0], ax1 = ax0, ay0 = pts[0][1], ay1 = ay0;
    for (let i = 1; i < pts.length; i += 1) {
      if (pts[i][0] < ax0) ax0 = pts[i][0]; else if (pts[i][0] > ax1) ax1 = pts[i][0];
      if (pts[i][1] < ay0) ay0 = pts[i][1]; else if (pts[i][1] > ay1) ay1 = pts[i][1];
    }
    let bx0 = line[0][0], bx1 = bx0, by0 = line[0][1], by1 = by0;
    for (let j = 1; j < line.length; j += 1) {
      if (line[j][0] < bx0) bx0 = line[j][0]; else if (line[j][0] > bx1) bx1 = line[j][0];
      if (line[j][1] < by0) by0 = line[j][1]; else if (line[j][1] > by1) by1 = line[j][1];
    }
    return ax1 < bx0 || bx1 < ax0 || ay1 < by0 || by1 < ay0;
  };
  /* 两条折线共线重叠的部分：每一项 { h, at, lo, hi }（h：是不是横线；at：另一个坐标；lo～hi：重叠范围） */
  function sharedRuns(pts, line) {
    const out = [];
    if (bboxApart(pts, line)) return out;
    for (let i = 0; i + 1 < pts.length; i += 1) {
      for (let j = 0; j + 1 < line.length; j += 1) {
        const a = pts[i];
        const b = pts[i + 1];
        const c = line[j];
        const d = line[j + 1];
        const h = a[1] === b[1];
        if (h !== (c[1] === d[1])) continue;
        const k = h ? 1 : 0;
        const m = h ? 0 : 1;
        if (Math.abs(a[k] - c[k]) > 0.5) continue;
        const lo = Math.max(Math.min(a[m], b[m]), Math.min(c[m], d[m]));
        const hi = Math.min(Math.max(a[m], b[m]), Math.max(c[m], d[m]));
        if (hi - lo > 1) out.push({ h: h, at: a[k], lo: lo, hi: hi });
      }
    }
    return out;
  }
  const onRun = (p, run) => Math.abs(p[run.h ? 1 : 0] - run.at) <= 0.5 && p[run.h ? 0 : 1] >= run.lo - 3 && p[run.h ? 0 : 1] <= run.hi + 3;
  /* 这条折线和一条已经走好的线的交叉数：交点至少落在其中一段的中间，并且不在两条线共线重叠的部分（那是在汇合）。
     skip 是相连点（圆点、圆环）的位置：落在它 3px 以内的交点不算，那是相接不是交叉（markMeetings 同一口径，v1.13） */
  function crossingsWith(pts, other, skip) {
    const line = other.pts || other.route.pts;
    if (bboxApart(pts, line)) return 0;              /* 外接矩形不搭界就没有交叉（性能修复） */
    const runs = sharedRuns(pts, line);
    let n = 0;
    for (let i = 0; i + 1 < pts.length; i += 1) {
      for (let j = 0; j + 1 < line.length; j += 1) {
        const p = segCross(pts[i], pts[i + 1], line[j], line[j + 1]);
        if (!p || (!segInside(p, pts[i], pts[i + 1]) && !segInside(p, line[j], line[j + 1]))) continue;
        if (skip && skip.some((q) => nearPt(p, q, 3))) continue;
        if (!runs.some((run) => onRun(p, run))) n += 1;
      }
    }
    return n;
  }
  /* 去掉重复、共线的点，算出拐弯数和长度 */
  function tidy(pts) {
    const out = [pts[0]];
    for (let i = 1; i < pts.length; i += 1) {
      const p = pts[i];
      const q = out[out.length - 1];
      if (p[0] === q[0] && p[1] === q[1]) continue;
      if (out.length > 1) {
        const o = out[out.length - 2];
        if ((o[0] === q[0] && q[0] === p[0]) || (o[1] === q[1] && q[1] === p[1])) out.pop();
      }
      out.push(p);
    }
    let len = 0;
    for (let i = 1; i < out.length; i += 1) len += Math.abs(out[i][0] - out[i - 1][0]) + Math.abs(out[i][1] - out[i - 1][1]);
    return { pts: out, bends: out.length - 2, len: len };
  }

  /* ===== 列出候选走法 =====
     xs、ys 是可以走竖线、横线的位置（v 是坐标，pen 越小越优先）。从少拐到多拐：
     直线 → 一次拐 → 两次拐（经通道）→ 三次拐（经走廊）→ 四次拐（绕开中间的卡）。
     P0 是出线点、nE 是出来那一小段的方向；P1 是箭头尖、aN 是进去那一小段的方向 */
  function shapeCandidates(P0, nE, P1, aN, xs, ys) {
    const out = [[], [], [], [], []];                       /* 按拐弯数分开放 */
    const add = (pts, pen) => {
      const t = tidy(pts);
      if (out[t.bends]) out[t.bends].push({ pts: t.pts, bends: t.bends, len: t.len, pen: pen || 0 });
    };
    const hE = isHoriz(nE);
    const hN = isHoriz(aN);
    const far = (delta, dir) => delta * dir >= MIN_STUB;    /* 朝着 dir 至少走 MIN_STUB */
    if (hE === hN) {
      if (hE ? Math.abs(P1[1] - P0[1]) < 0.5 && far(P1[0] - P0[0], nE[0])
        : Math.abs(P1[0] - P0[0]) < 0.5 && far(P1[1] - P0[1], nE[1])) add([P0, P1]);
    } else if (hE ? far(P1[0] - P0[0], nE[0]) && far(P1[1] - P0[1], aN[1])
      : far(P1[1] - P0[1], nE[1]) && far(P1[0] - P0[0], aN[0])) {
      add(hE ? [P0, [P1[0], P0[1]], P1] : [P0, [P0[0], P1[1]], P1]);
    }
    if (hE && hN) {
      /* 横—竖—横：进通道拐上去或拐下来 */
      xs.forEach((x) => {
        if (far(x.v - P0[0], nE[0]) && far(P1[0] - x.v, aN[0]) && Math.abs(P1[1] - P0[1]) >= MIN_SEG) add([P0, [x.v, P0[1]], [x.v, P1[1]], P1], x.pen);
      });
      /* 横—竖—横—竖—横：经走廊，或者绕开中间的卡 */
      xs.forEach((x1) => {
        if (!far(x1.v - P0[0], nE[0])) return;
        xs.forEach((x2) => {
          if (!far(P1[0] - x2.v, aN[0]) || Math.abs(x2.v - x1.v) < MIN_SEG) return;
          ys.forEach((y) => {
            if (Math.abs(y.v - P0[1]) < MIN_SEG || Math.abs(y.v - P1[1]) < MIN_SEG) return;
            add([P0, [x1.v, P0[1]], [x1.v, y.v], [x2.v, y.v], [x2.v, P1[1]], P1], x1.pen + x2.pen + y.pen);
          });
        });
      });
    } else if (!hE && !hN) {
      /* 竖—横—竖 */
      ys.forEach((y) => {
        if (far(y.v - P0[1], nE[1]) && far(P1[1] - y.v, aN[1]) && Math.abs(P1[0] - P0[0]) >= MIN_SEG) add([P0, [P0[0], y.v], [P1[0], y.v], P1], y.pen);
      });
      /* 竖—横—竖—横—竖 */
      ys.forEach((y1) => {
        if (!far(y1.v - P0[1], nE[1])) return;
        ys.forEach((y2) => {
          if (!far(P1[1] - y2.v, aN[1]) || Math.abs(y2.v - y1.v) < MIN_SEG) return;
          xs.forEach((x) => {
            if (Math.abs(x.v - P0[0]) < MIN_SEG || Math.abs(x.v - P1[0]) < MIN_SEG) return;
            add([P0, [P0[0], y1.v], [x.v, y1.v], [x.v, y2.v], [P1[0], y2.v], P1], x.pen + y1.pen + y2.pen);
          });
        });
      });
    } else {
      /* 横—竖—横—竖：走走廊，从上边缘或下边缘进；竖—横—竖—横：沿列旁的通道绕，从侧面进 */
      xs.forEach((x) => {
        ys.forEach((y) => {
          if (hE) {
            if (!far(x.v - P0[0], nE[0]) || !far(P1[1] - y.v, aN[1]) || Math.abs(y.v - P0[1]) < MIN_SEG || Math.abs(P1[0] - x.v) < MIN_SEG) return;
            add([P0, [x.v, P0[1]], [x.v, y.v], [P1[0], y.v], P1], x.pen + y.pen);
          } else {
            if (!far(y.v - P0[1], nE[1]) || !far(P1[0] - x.v, aN[0]) || Math.abs(x.v - P0[0]) < MIN_SEG || Math.abs(P1[1] - y.v) < MIN_SEG) return;
            add([P0, [P0[0], y.v], [x.v, y.v], [x.v, P1[1]], P1], x.pen + y.pen);
          }
        });
      });
    }
    return out;
  }

  /* 可以走竖线、横线的位置：出线后进的那条通道里的车道（排好的那根不加分）、目标那一列旁边的通道、
     两行之间的走廊、卡片上下的空隙 */
  function guideLines(link, plan, ctx) {
    const info = ctx.info;
    const f = link.from;
    const t = link.to;
    const xs = [];
    const ys = [];
    const push = (list, v, pen) => {
      if (!isFinite(v)) return;
      const got = list.find((l) => Math.abs(l.v - v) < 0.5);
      if (got) got.pen = Math.min(got.pen, pen);
      else list.push({ v: v, pen: pen });
    };
    const lanes = (ch, own, pen) => {
      const k = own ? (ctx.laneOf.get(own.owner + '|' + ch) || 0) : -1;      /* 这张卡在这条通道里排到的车道 */
      const base = pen === undefined ? 300 : pen;   /* 从上、下边出线的（没有自己的竖干车道），目标那一侧的通道给低些的加分（v1.13） */
      /* 排到较高车道号时也要把那根（和它旁边一根）列进候选（v1.13）：不够 8 根就按需要多列几根，
         超出通道范围的候选本来就会被 pathClear 挡掉 */
      const n = Math.max(8, k + 2);
      for (let i = 0; i < n; i += 1) push(xs, laneX(info, ch, i), k < 0 ? base : (i === k ? 0 : base + 40 * Math.abs(i - k)));
    };
    const es = plan.exit[0];
    const ns = plan.entry[0];
    if (plan.pair === 'detour') {
      /* 同列绕行：沿进线这一侧的通道（排到的车道不加分），对面的通道留作退路 */
      lanes(ns === 'r' ? f.col : f.col - 1, link.trunk);
      for (let i = 0; i < 3; i += 1) push(xs, laneX(info, ns === 'r' ? f.col - 1 : f.col, i), 400);
    } else {
      const chE = es === 'r' ? f.col : (es === 'l' ? f.col - 1 : null);
      const chN = ns === 'l' ? t.col - 1 : (ns === 'r' ? t.col : null);
      if (chE !== null) lanes(chE, link.trunk);
      /* 从上、下边出的跨行线没有竖干车道，最后拐进端口的那根竖线全靠这条通道：加分给低些（不高于 100），
         别让它比左右缘出线的走法多付上千分；其余照旧（v1.13） */
      if (chN !== null && chN !== chE) lanes(chN, null, chE === null ? 100 : undefined);
      if (es === 't' || es === 'b' || ns === 't' || ns === 'b') {
        /* 从上、下出线或进线：列两侧的通道 */
        [f, t].forEach((c) => {
          push(xs, info.colX(c.col) - LANE_EDGE, 200);
          push(xs, info.colX(c.col) + info.colW(c.col) + LANE_EDGE, 200);
        });
      }
    }
    /* 两行之间的走廊：紧挨目标那一行的优先 */
    const near = corridorNear(info, t.row, f.row);
    const mine = ctx.corridorOf.get(link);
    info.corridors.forEach((c) => {
      if (c.r0 < Math.min(f.row, t.row) || c.r1 > Math.max(f.row, t.row)) return;
      const mid = (c.y0 + c.y1) / 2;
      for (let q = -2; q <= 2; q += 1) {
        const v = round2(mid + q * LANE_GAP);
        push(ys, v, (mine !== undefined && Math.abs(mine - v) < 0.5 ? 0 : 300) + (c === near ? 0 : 200));
      }
      if (mine !== undefined) push(ys, mine, c === near ? 0 : 200);       /* 排给自己的车道不在上面几个里时也列上 */
    });
    /* 卡片上下的空隙；同一行里的线还可以从这一行的上方、下方绕过去（虚线框内侧的留白）。
       卡片底下有名称占位时（v1.13），贴着卡底的那条横线导引挪到占位下方安全距离处，不从占位里穿过，加分不变 */
    push(ys, f.name ? f.name.y + f.name.h + ARROW_CLEAR : f.bottom + LANE_EDGE, es === 'b' ? 0 : 200);
    push(ys, f.y - LANE_EDGE, es === 't' ? 0 : 200);
    push(ys, t.name ? t.name.y + t.name.h + ARROW_CLEAR : t.bottom + LANE_EDGE, 200);
    push(ys, t.y - LANE_EDGE, 200);
    if (f.row === t.row) {
      push(ys, f.rowTop - LANE_EDGE, 200);
      push(ys, f.rowBottom + LANE_EDGE, 200);
    }
    return { xs: xs, ys: ys };
  }

  /* 这支线在通道里有竖干时按哪套走法算：同列的直线被中间的卡挡住时，按「沿列旁的通道绕」那套算；对齐的直线没有竖干 */
  function trunkPlan(link, ctx) {
    const plan = link.plans[0];
    const es = plan.exit[0];
    if ((es === 'r' || es === 'l') && plan.pair !== 'fwd' && plan.pair !== 'back') return plan;
    const alt = link.plans.find((p) => p.pair === 'detour');
    if (!alt) return null;
    return pathClear(
      [sidePoint(link.from, plan.exit[0], plan.exit[1], EXIT_GAP), sidePoint(link.to, plan.entry[0], plan.entry[1], TIP_GAP)],
      ctx.units, [link.from.unit, link.to.unit], ctx.names, tailNames(link, plan, ctx.names)) ? null : alt;
  }

  /* ===== 排次序：通道里竖干的先后 =====
     同一个通道里、上下范围有重叠的两根竖干（不同卡的）：谁的横线经过另一根竖干所在的位置，另一根就得让开——
     从左边缘到竖干的横线，对方的竖干要在它右边；从竖干到右边缘的横线，对方的竖干要在它左边。
     两条横线在同一高度朝同一边走的是汇合，不算。有环（怎么排都要交叉）时去掉排在后面的线的约束，保证排得出来 */
  function orderLanes(links, ctx) {
    const channels = new Map();
    links.forEach((link, idx) => {
      const plan = trunkPlan(link, ctx);
      if (!plan) return;
      const f = link.from;
      const t = link.to;
      const es = plan.exit[0];
      const detour = plan.pair === 'detour';
      const rightward = detour ? plan.entry[0] === 'r' : es === 'r';   /* 这张卡在通道的左边：出来的那小段从卡的边缘走到竖干 */
      const ch = rightward ? f.col : f.col - 1;
      /* 从右缘出的竖干（v1.13）：卡边到竖干的这一小段要留够 EXIT_RUN，车道号有下限——按卡的实际边缘算
         （卡可能比列窄），取落在「卡右缘 + EXIT_GAP + EXIT_RUN」及更右的最小车道号。
         同列绕行的竖干是第二段（第一段是竖的），不受这个限制。
         进线同在这条通道里、从目标右缘进的（v1.13，和出口的下限对称；含同列绕行从右半区进的）：
         竖干到目标右缘的最后一段要留够 ENTRY_RUN，下限取落在「目标右缘 + TIP_GAP + ENTRY_RUN」及更右的最小车道号。
         从左缘进的（目标在通道右边）合这一条的车道在目标那侧的反方向，下限表达不了，
         由走线时严、宽两遍的滤选去保证（tryPlan） */
      const exitFloor = rightward && !detour
        ? Math.max(0, Math.ceil((f.x + f.w + EXIT_GAP + EXIT_RUN - laneX(ctx.info, f.col, 0)) / LANE_GAP))
        : 0;
      const entryFloor = plan.entry[0] === 'r' && ch === t.col
        ? Math.max(0, Math.ceil((t.x + t.w + TIP_GAP + ENTRY_RUN - laneX(ctx.info, t.col, 0)) / LANE_GAP))
        : 0;
      const laneFloor = Math.max(exitFloor, entryFloor);
      let y0;
      let y1;
      if (detour) {
        /* 同列隔着卡：出来、进去那两小段都在列和自己之间，经过的都是排在自己这一侧的竖干 */
        y0 = es === 'b' ? f.bottom + LANE_EDGE : f.y - LANE_EDGE;
        y1 = t.y + t.h / 2 + clampOff(t, plan.entry[0], plan.entry[1]);
      } else {
        y0 = f.y + f.h / 2 + clampOff(f, es, link.exit2 && link.exit2.side === es ? link.exit2.off : plan.exit[1]);
        y1 = t.y + t.h / 2 + clampOff(t, plan.entry[0], plan.entry[1]);
        if (plan.pair === 'cross') {
          const cor = corridorNear(ctx.info, t.row, f.row);
          if (cor) y1 = (cor.y0 + cor.y1) / 2;
        }
      }
      link.trunk = {
        owner: f.specIdx + '|' + (detour ? 'd' + plan.entry[0] : es),
        ch: ch,
        idx: idx,
        kMin: laneFloor,
        lo: Math.min(y0, y1),
        hi: Math.max(y0, y1),
        hor: detour
          ? [{ y: y0, side: rightward ? 'L' : 'R' }, { y: y1, side: rightward ? 'L' : 'R' }]
          : [{ y: y0, side: rightward ? 'L' : 'R' }, { y: y1, side: rightward ? 'R' : 'L' }],
      };
      if (!channels.has(link.trunk.ch)) channels.set(link.trunk.ch, []);
      channels.get(link.trunk.ch).push(link.trunk);
    });
    channels.forEach((list, ch) => {
      const owners = Array.from(new Set(list.map((it) => it.owner)));
      const cons = [];
      const add = (lo, hi) => {
        if (lo !== hi && !cons.some((c) => c.lo === lo && c.hi === hi)) cons.push({ lo: lo, hi: hi });
      };
      list.forEach((a) => {
        list.forEach((b) => {
          if (a.owner === b.owner) return;
          if (Math.min(a.hi, b.hi) - Math.max(a.lo, b.lo) < 6) return;        /* 上下不挨着：各走各的 */
          a.hor.forEach((h) => {
            if (h.y < b.lo + 6 || h.y > b.hi - 6) return;                     /* 这条横线没经过对方的竖干 */
            if (b.hor.some((g) => Math.abs(g.y - h.y) < 1 && g.side === h.side)) return;   /* 两条横线在这里汇合 */
            if (h.side === 'L') add(a.owner, b.owner);                        /* 对方的竖干要在它右边 */
            else add(b.owner, a.owner);                                        /* 对方的竖干要在它左边 */
          });
        });
      });
      const rankOf = (owner) => Math.min.apply(null, list.filter((it) => it.owner === owner).map((it) => it.idx));
      const sorted = topologicOrder(owners, cons, rankOf);
      const lane = new Map();
      sorted.order.forEach((owner) => {
        let need = 0;
        sorted.keep.forEach((c) => { if (c.hi === owner && lane.has(c.lo)) need = Math.max(need, lane.get(c.lo) + 1); });
        /* rightward 的竖干车道号不能低于下限（v1.13）：受约束时取「前一根 + 1」和下限里较大的 */
        list.forEach((it) => { if (it.owner === owner) need = Math.max(need, it.kMin); });
        lane.set(owner, need);
      });
      lane.forEach((k, owner) => ctx.laneOf.set(owner + '|' + ch, k));
    });
  }
  /* 按约束排次序：cons 里每一项 { lo, hi } 表示 lo 要排在 hi 的左边。有环时去掉排在后面的那条线发出的约束 */
  function topologicOrder(items, cons, rankOf) {
    let keep = cons.slice();
    for (;;) {
      const wait = new Map(items.map((it) => [it, 0]));
      const next = new Map(items.map((it) => [it, []]));
      keep.forEach((c) => { wait.set(c.hi, wait.get(c.hi) + 1); next.get(c.lo).push(c.hi); });
      const order = [];
      const ready = items.filter((it) => !wait.get(it));
      while (ready.length) {
        let best = 0;                                   /* 没有前置的里面先取排在前面（主线、先写的）的 */
        ready.forEach((it, i) => { if (rankOf(it) < rankOf(ready[best])) best = i; });
        const it = ready.splice(best, 1)[0];
        order.push(it);
        next.get(it).forEach((n) => { wait.set(n, wait.get(n) - 1); if (!wait.get(n)) ready.push(n); });
      }
      if (order.length === items.length || !keep.length) return { order: order, keep: keep };
      const drop = keep.slice().sort((p, q) => rankOf(q.lo) - rankOf(p.lo) || rankOf(q.hi) - rankOf(p.hi))[0];
      keep = keep.filter((c) => c !== drop);
    }
  }
  /* 选车道：走廊里横线的先后。同一方向走的几支里，竖干在前面（顺着走的方向）的那支：本卡在走廊上方就走上面，
     本卡在走廊下方就走下面；一上一下的两支，卡在上面的那支走上面。这样每根竖干都不会穿过别人的横线。
     排成先后次序：顺着走的方向量位置，卡在上面的按位置从大到小、卡在下面的从小到大，排在前的走上面 */
  function orderCorridors(links, ctx) {
    links.forEach((link) => {
      const plan = link.plans[0];
      const own = link.trunk;
      const es = plan.exit[0];
      /* 跨行线在走廊里都有份：左右缘出线的按竖干的车道量位置；从上、下边出的没有竖干，
         顺着走的方向量出口的 x（出口挪开名称占位后按挪过的算）（v1.13） */
      if (!own && !(plan.pair === 'cross' && (es === 'b' || es === 't'))) return;
      if (own && plan.pair !== 'cross') return;
      const cor = corridorNear(ctx.info, link.to.row, link.from.row);
      if (!cor) return;
      const dir = link.to.x > link.from.x ? 1 : -1;
      let pos;
      if (own) pos = dir * laneX(ctx.info, own.ch, ctx.laneOf.get(own.owner + '|' + own.ch) || 0);   /* 顺着走的方向量：越大越靠前 */
      else {
        const rawOff = link.exit2 && link.exit2.side === es ? link.exit2.off : plan.exit[1];
        const off = dodgeName(link.from, es, rawOff);
        pos = dir * sidePoint(link.from, es, off === null ? rawOff : off, EXIT_GAP)[0];
      }
      cor.lane.set(link, {
        pos: pos,
        dir: dir,
        above: link.from.row < link.to.row,
        rank: link.idx,
      });
    });
    ctx.info.corridors.forEach((cor) => {
      const list = Array.from(cor.lane.keys());
      list.sort((p, q) => {
        const a = cor.lane.get(p);
        const b = cor.lane.get(q);
        if (a.dir !== b.dir) return a.dir - b.dir;
        /* 同方向的里面，位置从 0 起算：上面的卡取负，下面的卡取正，小的走上面 */
        const base = Math.min.apply(null, list.filter((l) => cor.lane.get(l).dir === a.dir).map((l) => cor.lane.get(l).pos));
        return (a.above ? base - a.pos : a.pos - base) - (b.above ? base - b.pos : b.pos - base) || a.rank - b.rank;
      });
      const mid = (cor.y0 + cor.y1) / 2;
      list.forEach((link, m) => ctx.corridorOf.set(link, round2(mid + (m - (list.length - 1) / 2) * LANE_GAP)));
    });
  }

  /* ===== 走一支线 =====
     几套端口方案都试，按评分挑：交叉少 → 不重合 → 方案的先后（排在前面的方案优先，少一处交叉才值得换后面一套）→ 车道靠前 → 线短。
     每套方案里从少拐到多拐：拐弯少的那一档里有走得通的，就在这一档里挑。几套都走不通用通用正交寻路；
     仍然不通画虚线并在控制台提示 */
  function routeLink(link, ctx) {
    const own = [link.from.unit, link.to.unit];
    /* 先把名称占位当障碍走（v1.13）；全都走不通，按名称不算障碍再走一遍，穿过了名称记进 nameHits 并在控制台提示；
       仍然不通才画虚线兜底。
       网格寻路挪到最后关头（性能修复）：先把名称算不算障碍 × 首末段严不严格这四种组合的非网格走法都试完，
       只要有一支过得了避障的候选（带交叉、重合的也算，和 v1.12 一样：带交叉的非网格走法优先于网格寻路）就不上网格；
       四种组合下连一个候选都没有，才调通用正交寻路——先按名称算障碍，再按不算 */
    let best = walkPlans(link, ctx, own, true);
    if (!best) {
      best = walkPlans(link, ctx, own, false) || gridPlans(link, ctx, own, true) || gridPlans(link, ctx, own, false);
      const hits = best ? namesHitBy(best.pts, ctx.names, tailNames(link, best.plan, ctx.names)) : [];
      /* 一处都没穿过就不用记 nameHits；控制台提示挪到画出来的时候打（addFlowArrow），routeLink 两轮各走一遍会打两遍（v1.13） */
      if (best && hits.length) best.nameHits = hits;
    }
    if (!best) {
      /* 还是不通：不画成穿过卡片的样子，画虚线 */
      const plan = link.plans[0];
      const P0 = sidePoint(link.from, plan.exit[0], plan.exit[1], EXIT_GAP);
      const P1 = sidePoint(link.to, plan.entry[0], plan.entry[1], TIP_GAP);
      const nE = SIDE_OUT[plan.exit[0]];
      best = {
        pts: tidy(isHoriz(nE) ? [P0, [P1[0], P0[1]], P1] : [P0, [P0[0], P1[1]], P1]).pts,
        plan: plan, P0: P0, P1: P1, cross: 0, cost: 0, fallback: true,
      };
      console.warn('[画布] 连线走不通，已画成虚线：' + (link.from.num || '') + ' → ' + (link.to.num || '') + ' ' + (link.text || ''));
    }
    return best;
  }
  /* 把几套端口方案的非网格走法都试一遍。withNames：名称占位算不算障碍。
     先按「第一段 ≥ EXIT_RUN、最后一段 ≥ ENTRY_RUN」走（v1.13）：所有方案里都找不到不交叉、不重合的走法时才放宽，
     改成「原来那一档的干净走法里第一段、最后一段、到旁边并行线的间距三者里最小的那条」。段加长不能以多绕远为代价：
     严格那遍挑中的走法干净、又是排最前的那套方案、拐弯不超过 2 个时，放宽那遍翻不了盘，不跑这一遍（省时间）；
     挑中的走法拐了 3 个以上的弯、或干净走法排在有罚分的后面几套时，跑一遍放宽的比代价
     （拐弯、排位罚分 (pi + late) × PLAN_COST、长短都折在代价里，排位靠后的要先多付排位分，
     跨行线「底边 / 顶边那套 2～3 拐压过左右缘那套 1 拐」靠的就是它），放宽那遍更便宜才换，一样便宜用严格那条；
     严格那遍挑中的走法带交叉、重合时（不管它有没有干净走法），放宽那遍也要跑、也按代价比：
     放宽那遍有更便宜的干净走法换干净的，没有就更便宜才换它挑出的兜底（兜底的挑法见 tryPlan）；
     严格那遍连干净走法都没有时，放宽那遍有干净的就直接用（照旧不比代价），
     两边都没有干净走法，兜底比严格挑中的便宜才换，一样便宜用严格那条。
     网格寻路不在这里调（性能修复）：带交叉的非网格走法也优先于网格寻路，
     四种组合（见 routeLink）的非网格候选全都没有时才上网格 */
  function walkPlans(link, ctx, own, withNames) {
    const strict = walkOnce(link, ctx, own, withNames, false);
    if (!strict.best) return walkOnce(link, ctx, own, withNames, true).best;
    if (strict.clean) {
      /* 严格那遍挑中的走法本身就是干净的：排最前的那套方案、拐弯又不超过 2 个时，放宽那遍的干净走法
         得从靠后的方案里翻盘（先多付排位分），拐弯上占不到这么大的便宜，一般不会更便宜，不用比（省时间）；
         其余情形（拐了 3 个以上的弯、或干净走法排在后面几套）跑一遍放宽的比一比 */
      if (!strict.best.cross && !strict.best.overlap) {
        if (strict.best.pts.length - 2 <= 2 && strict.best.plan === link.plans[0]) return strict.best;
        const relaxed = walkOnce(link, ctx, own, withNames, true);
        if (relaxed.clean && relaxed.best.cost < strict.best.cost) return relaxed.best;
        return strict.best;
      }
      /* 严格那遍有干净走法、但挑中的是更便宜的带交叉、重合走法：放宽那遍照跑，
         更便宜的干净走法、更便宜的兜底都换，一样便宜（或更贵）用严格挑中的这条 */
      const relaxed = walkOnce(link, ctx, own, withNames, true);
      if (relaxed.best && relaxed.best.cost < strict.best.cost) return relaxed.best;
      if (relaxed.alt && relaxed.alt.cost < strict.best.cost) return relaxed.alt;
      return strict.best;
    }
    /* 严格那遍连一个干净走法都没有：放宽那遍有干净的就直接用；两边都没有，
       兜底比严格挑中的便宜才换（兜底的挑法见 walkOnce、tryPlan），一样便宜用严格这条 */
    const relaxed = walkOnce(link, ctx, own, withNames, true);
    if (relaxed.best) return relaxed.best;
    return relaxed.alt && relaxed.alt.cost < strict.best.cost ? relaxed.alt : strict.best;
  }
  /* 一遍：各套方案的非网格候选都试。relax：第一段、最后一段分别不到 EXIT_RUN / ENTRY_RUN 的收不收进来；
     saw 是这一遍的记账：clean 记「见没见到过干净的走法」，alt 记放宽那遍挑不出干净走法时的兜底
     （挑选规则见 tryPlan：同类候选里第一段、最后一段、到旁边并行线段的间距三者里最小的大者优先，跨类比代价），放宽与否按整个一遍算，不看最后挑中的那条。
     通用正交寻路不在这遍里兜底（性能修复）：见 routeLink、gridPlans */
  function walkOnce(link, ctx, own, withNames, relax) {
    let best = null;
    const saw = { clean: false, alt: null };
    for (let p = 0; p < link.plans.length; p += 1) {
      const got = tryPlan(link, link.plans[p], p, ctx, own, false, withNames, relax, saw);
      if (got && (!best || got.cost < best.cost)) best = got;
    }
    if (best) saw.clean = saw.clean || (!best.cross && !best.overlap);
    return { best: best, alt: saw.alt, clean: saw.clean };
  }
  /* 最后关头的通用正交寻路：四种组合的非网格走法连一个过得了避障的候选都没有时才到这里（性能修复）。
     几套端口方案按先后试，寻到一套就算数（和原来 walkOnce 里的网格兜底一样）。withNames：名称占位算不算障碍 */
  function gridPlans(link, ctx, own, withNames) {
    for (let p = 0; p < link.plans.length; p += 1) {
      const got = tryPlan(link, link.plans[p], p, ctx, own, true, withNames, false, null);
      if (got) return got;
    }
    return null;
  }
  /* pi 是这套方案排在第几位：越靠后加分越多。relax、saw 见 walkOnce */
  function tryPlan(link, plan, pi, ctx, own, useGrid, withNames, relax, saw) {
    const es = plan.exit[0];
    const rawOff = link.exit2 && es === link.exit2.side && plan.pair !== 'back' ? link.exit2.off : plan.exit[1];
    /* 名称占位算障碍的这一遍：出口、入口避开本卡的名称占位（第二个出口同样），放不下这套方案不可用；
       不算障碍的那一遍用原始的口（v1.13）——portPlans 里避不开而「删掉」的方案，这一遍还能找回来。
       同列上下正对的直线（straightOnly）是卡片的尾巴，口保持原位，允许穿过两端卡自己的名称占位 */
    const dodge = withNames && !plan.straightOnly;
    const exitOff = dodge ? dodgeName(link.from, es, rawOff) : rawOff;
    if (exitOff === null) return null;
    const entry = dodge ? dodgePort(link.to, plan.entry) : plan.entry;
    if (entry === null) return null;
    const P0 = sidePoint(link.from, es, exitOff, EXIT_GAP);
    const P1 = sidePoint(link.to, entry[0], entry[1], TIP_GAP);
    const nE = SIDE_OUT[es];
    /* 对着的两个口差着不到一小段（锚点挪过、两张卡宽高不同）：两个口取中间的位置，线仍是直的 */
    if (plan.pair === 'fwd' || plan.pair === 'back') {
      if (isHoriz(nE) && Math.abs(P1[1] - P0[1]) < MIN_SEG) P0[1] = P1[1] = (P0[1] + P1[1]) / 2;
      if (!isHoriz(nE) && Math.abs(P1[0] - P0[0]) < MIN_SEG) P0[0] = P1[0] = (P0[0] + P1[0]) / 2;
    }
    const aN = [-SIDE_OUT[plan.entry[0]][0], -SIDE_OUT[plan.entry[0]][1]];
    const guide = guideLines(link, plan, ctx);
    const names = withNames ? ctx.names : null;            /* 名称占位和画布内容一样是障碍；豁免的是同列直线的「尾巴」 */
    const exempt = tailNames(link, plan, ctx.names);
    let best = null;
    if (useGrid) {
      const pts = gridRoute(P0, nE, P1, aN, guide, own, link, ctx, names, exempt);
      if (pts) best = { pts: pts, plan: plan, P0: P0, P1: P1, cross: 0, cost: 0 };
    } else {
      /* 拐弯少的那一档里有不交叉、不重合的走法就只在这一档里挑；这一档非要交叉（或重合）不可时，多拐几档但不交叉的走法也拿出来比。
         出口出来、进目标之前只要要拐弯，第一段至少 EXIT_RUN、最后一段至少 ENTRY_RUN（v1.13；直线不受影响）：不到的候选先不要，
         严、宽两遍什么时候各跑一遍由 walkPlans 定，放宽的这一档里按「第一段、最后一段、到旁边并行线段的间距三者里最小」大的优先 */
      const groups = shapeCandidates(P0, nE, P1, aN, guide.xs, guide.ys);
      const firstRun = (c) => Math.abs(c.pts[1][0] - c.pts[0][0]) + Math.abs(c.pts[1][1] - c.pts[0][1]);
      const lastRun = (c) => {
        const p = c.pts[c.pts.length - 1];
        const q = c.pts[c.pts.length - 2];
        return Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]);
      };
      const others = relax ? parallelOthers(P0, P1, link, ctx) : null;      /* 放宽才需要：一套方案把「旁边线」挑一遍 */
      groups.slice(0, plan.straightOnly ? 1 : groups.length).some((group) => {
        group.forEach((c) => {
          if (!relax && c.bends > 0 && (firstRun(c) < EXIT_RUN - 0.5 || lastRun(c) < ENTRY_RUN - 0.5)) return;
          if (!pathClear(c.pts, ctx.units, own, names, exempt)) return;
          const cross = countCross(c.pts, link, ctx);
          const overlap = countOverlap(c.pts, P0, P1, link, ctx);
          const clean = !cross && !overlap;
          const cost = cross * CROSS_COST + overlap * OVERLAP_COST + c.bends * BEND_COST + (pi + (plan.late || 0)) * PLAN_COST + c.pen + c.len;
          if (clean && saw) saw.clean = true;
          if (relax) {
            const run = Math.min(firstRun(c), lastRun(c), nearParallelGap(c.pts, others));
            /* 放宽：有干净的走法只挑干净的，第一段、最后一段、到旁边并行线段的间距三者里最小的大者优先（一样按原来的代价）；
               没有干净走法时记一条兜底（saw.alt，见 walkPlans）：同一套方案、同样拐弯、
               同样交叉数、同样重合数的候选算同一类，同类的三者里最小的大者优先（一样按代价）；
               不同类的按代价比——一次重合的代价是一次交叉的八倍（OVERLAP_COST 对 CROSS_COST），
               交叉、重合的总数少不代表代价低（一处重合比两处交叉贵） */
            if (clean) {
              if (!best || run > best.run + 0.5 || (Math.abs(run - best.run) <= 0.5 && cost < best.cost)) {
                best = { pts: c.pts, plan: plan, P0: P0, P1: P1, cross: cross, overlap: overlap, cost: cost, run: run };
              }
            } else if (saw && (!saw.alt
              || (saw.alt.plan !== plan || saw.alt.cross !== cross
                || saw.alt.overlap !== overlap || saw.alt.bends !== c.bends
                ? cost < saw.alt.cost
                : run > saw.alt.run + 0.5 || (Math.abs(run - saw.alt.run) <= 0.5 && cost < saw.alt.cost)))) {
              saw.alt = { pts: c.pts, plan: plan, P0: P0, P1: P1, cross: cross, overlap: overlap, cost: cost, run: run, bends: c.bends };
            }
          } else if (!best || cost < best.cost) {
            best = { pts: c.pts, plan: plan, P0: P0, P1: P1, cross: cross, overlap: overlap, cost: cost };
          }
        });
        return !!best && !best.cross && !best.overlap;
      });
    }
    return best;
  }
  /* 这条折线和已经走好的线一共有几处交叉 */
  function countCross(pts, link, ctx) {
    let n = 0;
    ctx.done.forEach((other) => { if (other !== link && other.route) n += crossingsWith(pts, other.route); });
    return n;
  }
  /* 这条折线和已经走好的、不相连的线（不共用出口、入口）重合了几段：重合比交叉更糟，读不出是哪条线 */
  function countOverlap(pts, P0, P1, link, ctx) {
    let n = 0;
    ctx.done.forEach((other) => {
      if (other === link || !other.route) return;
      if (nearPt(P0, other.route.P0, 2) || nearPt(P1, other.route.P1, 2)) return;    /* 相连的线（共用出口或入口）可以汇合 */
      n += sharedRuns(pts, other.route.pts).filter((run) => run.hi - run.lo > 1).length;
    });
    return n;
  }
  /* 放宽遍用：把「不算画在一起」的已走好的线挑出来（起点、终点都相同的不算——判定和 placeArrowLabel 里的 strokes 一致，
     那几支会并成干线，文字挨着排），每条的外接盒和描好的段（{ h, at, lo, hi }）缓存在 route 上，一套方案只挑一遍 */
  const gapSegs = new WeakMap();
  function parallelOthers(P0, P1, link, ctx) {
    const out = [];
    const done = ctx.done;
    for (let s = 0; s < done.length; s += 1) {
      const other = done[s];
      if (other === link || !other.route) continue;
      if (nearPt(other.route.P0, P0, 2) && nearPt(other.route.P1, P1, 2)) continue;    /* 画在一起的线（共用两口）不算 */
      let got = gapSegs.get(other.route);
      if (!got) {
        const line = other.route.pts;
        let x0 = line[0][0], x1 = x0, y0 = line[0][1], y1 = y0;
        for (let j = 1; j < line.length; j += 1) {
          if (line[j][0] < x0) x0 = line[j][0]; else if (line[j][0] > x1) x1 = line[j][0];
          if (line[j][1] < y0) y0 = line[j][1]; else if (line[j][1] > y1) y1 = line[j][1];
        }
        const segs = [];
        for (let j = 0; j + 1 < line.length; j += 1) {
          const c = line[j];
          const d = line[j + 1];
          const h = c[1] === d[1];
          segs.push({ h: h, at: h ? c[1] : c[0], lo: h ? Math.min(c[0], d[0]) : Math.min(c[1], d[1]), hi: h ? Math.max(c[0], d[0]) : Math.max(c[1], d[1]) });
        }
        got = { x0: x0, x1: x1, y0: y0, y1: y1, segs: segs };
        gapSegs.set(other.route, got);
      }
      out.push(got);
    }
    return out;
  }
  /* 放宽遍用：这条候选折线到「旁边并行线段」的最近距离。others 是 parallelOthers 挑好的已走好的线；
     只和方向相同的段（都是竖的或都是横的）比，取垂直方向上的间距；只统计两者在延伸方向上有重叠、并且间距小于 EXIT_RUN 的；
     外接盒不搭界的线先挡掉（和 bboxApart 一个口径）。几乎重合（间距 3px 内）的不算——那是共线共用的干线，另有规则。
     没有这样的并行线段时按 EXIT_RUN 算，等于不起作用 */
  function nearParallelGap(pts, others) {
    let best = EXIT_RUN;
    let ax0 = pts[0][0], ax1 = ax0, ay0 = pts[0][1], ay1 = ay0;
    for (let i = 1; i < pts.length; i += 1) {
      if (pts[i][0] < ax0) ax0 = pts[i][0]; else if (pts[i][0] > ax1) ax1 = pts[i][0];
      if (pts[i][1] < ay0) ay0 = pts[i][1]; else if (pts[i][1] > ay1) ay1 = pts[i][1];
    }
    for (let s = 0; s < others.length; s += 1) {
      const o = others[s];
      if (ax1 < o.x0 || o.x1 < ax0 || ay1 < o.y0 || o.y1 < ay0) continue;
      const segs = o.segs;
      for (let i = 0; i + 1 < pts.length; i += 1) {
        const a = pts[i];
        const b = pts[i + 1];
        const h = a[1] === b[1];
        const at = h ? a[1] : a[0];
        const lo = h ? Math.min(a[0], b[0]) : Math.min(a[1], b[1]);
        const hi = h ? Math.max(a[0], b[0]) : Math.max(a[1], b[1]);
        for (let j = 0; j < segs.length; j += 1) {
          const t = segs[j];
          if (t.h !== h) continue;
          const gap = Math.abs(at - t.at);
          if (gap >= best || gap >= EXIT_RUN || gap <= 3) continue;
          if (Math.min(hi, t.hi) - Math.max(lo, t.lo) > 0) best = gap;
        }
      }
    }
    return best;
  }

  /* 全部线的交叉数，加上和不相连的线重合的段数（重合按 OVERLAP_COST 折成交叉数） */
  function totalTrouble(links) {
    let n = 0;
    for (let i = 0; i < links.length; i += 1) {
      for (let j = i + 1; j < links.length; j += 1) {
        const a = links[i].route;
        const b = links[j].route;
        n += crossingsWith(a.pts, b);
        if (!nearPt(a.P0, b.P0, 2) && !nearPt(a.P1, b.P1, 2)) n += sharedRuns(a.pts, b.pts).filter((run) => run.hi - run.lo > 1).length * OVERLAP_COST / CROSS_COST;
      }
    }
    return n;
  }

  /* 第二个出口：从正中出来、头一下就拐向某个半区的那几支线，如果和进这个半区的线交叉了，或者一出门口就压在进正中的直线上，
     就改从那条线的外侧（再让开 80px）出来；改过以后全部线的交叉、重合确实少了才采用。每条边最多两个出口，所以只在这种情况下开 */
  function secondExits(links, ctx) {
    const groups = new Map();                  /* 卡｜边｜半区 → 从正中出、拐向这个半区的线 */
    const inbound = new Map();                 /* 卡｜边｜半区 → 进这个半区的线 */
    const addIn = (key, link) => {
      if (!inbound.has(key)) inbound.set(key, []);
      inbound.get(key).push(link);
    };
    links.forEach((link) => {
      const r = link.route;
      if (!r) return;
      const inHalf = Math.sign(r.plan.entry[1]);
      /* 进正中的是对齐的直线：正中是两个半区的分界，哪半区的线从正中出来都会先压在它上面 */
      (inHalf ? [inHalf] : [-1, 1]).forEach((h) => addIn(link.to.specIdx + '|' + r.plan.entry[0] + '|' + h, link));
      if (r.plan.pair === 'back' || r.pts.length < 3) return;
      const a = r.pts[1];
      const b = r.pts[2];
      const half = a[1] === b[1] ? (b[0] > a[0] ? 1 : -1) : (b[1] > a[1] ? 1 : -1);   /* 头一下拐向哪半区 */
      const key = link.from.specIdx + '|' + r.plan.exit[0] + '|' + half;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(link);
    });
    groups.forEach((members, key) => {
      const incoming = inbound.get(key) || [];
      const parts = key.split('|');
      members.forEach((link) => {
        const clashes = (inc) => inc !== link && (crossingsWith(link.route.pts, inc.route) > 0
          || sharedRuns(link.route.pts, inc.route.pts).some((run) => run.hi - run.lo > 1));
        if (!incoming.some(clashes)) return;
        const before = link.route;
        const n0 = totalTrouble(links);
        link.exit2 = { side: parts[1], off: Number(parts[2]) * PORT_OFF2 };
        const after = routeLink(link, ctx);
        link.route = after;
        if (after.fallback || totalTrouble(links) >= n0) {
          link.route = before;
          link.exit2 = null;
        }
      });
    });
  }

  /* 在其余线都不动的前提下把这一支重走一遍：全部线的交叉、重合（见 totalTrouble）确实少了，或者原来走不通现在走通了，才换 */
  function reroute(link, ctx) {
    const before = link.route;
    const n0 = totalTrouble(ctx.done);
    link.route = routeLink(link, Object.assign({}, ctx, { done: ctx.done.filter((other) => other !== link) }));
    if (!before.fallback && (link.route.fallback || totalTrouble(ctx.done) >= n0)) link.route = before;
  }

  /* 通用正交寻路：网格线取卡片四周留好安全距离的位置，加上通道、走廊里的车道。拐一次弯按 300px 计，
     压到一条已经走好的线按 1500px 计。只在四种组合的非网格走法都走不通时才用（见 gridPlans）。
     出来那一小段先按 EXIT_RUN 试（v1.13），寻不到路再按原来的 40；进去的那一小段不变 */
  function gridRoute(P0, nE, P1, aN, guide, own, link, ctx, names, exempt) {
    return gridSearch(P0, nE, P1, aN, guide, own, link, ctx, names, exempt, EXIT_RUN + EXIT_GAP)
      || gridSearch(P0, nE, P1, aN, guide, own, link, ctx, names, exempt, 40);
  }
  function gridSearch(P0, nE, P1, aN, guide, own, link, ctx, names, exempt, stub) {
    const S = [P0[0] + nE[0] * stub, P0[1] + nE[1] * stub];      /* 出来的那一小段先走完 */
    const G = [P1[0] + aN[0] * 40, P1[1] + aN[1] * 40];          /* 找到这儿，再走进去那一小段 */
    const gx = [S[0], G[0]];
    const gy = [S[1], G[1]];
    ctx.units.forEach((u) => {
      gx.push(u.x - ARROW_CLEAR - 6, u.x + u.w + ARROW_CLEAR + 6);
      gy.push(u.y - ARROW_CLEAR - 6, u.y + u.h + ARROW_CLEAR + 6);
    });
    (names || []).forEach((r) => {                               /* 名称占位的边也进网格（豁免的「尾巴」不列） */
      if (!r || (exempt && exempt.indexOf(r) >= 0)) return;
      gx.push(r.x - ARROW_CLEAR - 6, r.x + r.w + ARROW_CLEAR + 6);
      gy.push(r.y - ARROW_CLEAR - 6, r.y + r.h + ARROW_CLEAR + 6);
    });
    guide.xs.forEach((l) => gx.push(l.v));
    guide.ys.forEach((l) => gy.push(l.v));
    const span = Math.max(Math.abs(S[0] - G[0]), Math.abs(S[1] - G[1]), 400) / 2 + LANE_EDGE * 4;
    const uniq = (arr, lo, hi) => arr.filter((v, i) => v >= lo && v <= hi && arr.indexOf(v) === i).sort((p, q) => p - q);
    const X = uniq(gx, Math.min(S[0], G[0]) - span, Math.max(S[0], G[0]) + span);
    const Y = uniq(gy, Math.min(S[1], G[1]) - span, Math.max(S[1], G[1]) + span);
    const si = X.indexOf(S[0]);
    const sj = Y.indexOf(S[1]);
    const gi = X.indexOf(G[0]);
    const gj = Y.indexOf(G[1]);
    if (si < 0 || sj < 0 || gi < 0 || gj < 0) return null;
    const NX = X.length;
    const key = (x, y, d) => (y * NX + x) * 5 + d + 1;
    const passMemo = new Map();
    const passable = (x, y, dx, dy) => {           /* 相邻两条网格线之间这一段走不走得通 */
      const k = x + ',' + y + ',' + dx + ',' + dy;
      if (passMemo.has(k)) return passMemo.get(k);
      const a = [X[x], Y[y]];
      const b = [X[x + dx], Y[y + dy]];
      let ok = true;
      for (let i = 0; i < ctx.units.length && ok; i += 1) ok = !lineHitsRect(a, b, ctx.units[i], ARROW_CLEAR);
      for (let i = 0; names && i < names.length && ok; i += 1) {
        const r = names[i];
        if (r && !(exempt && exempt.indexOf(r) >= 0)) ok = !lineHitsRect(a, b, r, ARROW_CLEAR);
      }
      passMemo.set(k, ok);
      return ok;
    };
    const heap = [];
    const push = (item) => {                       /* 小顶堆：按「已走 + 估计还剩」排序 */
      heap.push(item);
      let i = heap.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heap[p][0] <= heap[i][0]) break;
        [heap[p], heap[i]] = [heap[i], heap[p]];
        i = p;
      }
    };
    const pop = () => {
      const top = heap[0];
      const last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        let i = 0;
        for (;;) {
          const l = i * 2 + 1;
          const r = l + 1;
          let m = i;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
          if (m === i) break;
          [heap[m], heap[i]] = [heap[i], heap[m]];
          i = m;
        }
      }
      return top;
    };
    const h = (x, y) => Math.abs(X[x] - G[0]) + Math.abs(Y[y] - G[1]);
    const best = new Map();
    const from = new Map();
    const posOf = new Map();
    const start = key(si, sj, -1);
    posOf.set(start, [si, sj]);
    push([h(si, sj), start, si, sj, -1, 0]);
    let goal = null;
    const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    while (heap.length) {
      const top = pop();
      const k = top[1];
      const x = top[2];
      const y = top[3];
      const g = top[5];
      if ((best.has(k) ? best.get(k) : Infinity) < g) continue;
      if (x === gi && y === gj) { goal = k; break; }
      DIRS.forEach(([dx, dy], d) => {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= X.length || ny >= Y.length || !passable(x, y, dx, dy)) return;
        const nk = key(nx, ny, d);
        let cross = 0;
        ctx.done.forEach((other) => {
          if (other !== link && other.route) cross += crossingsWith([[X[x], Y[y]], [X[nx], Y[ny]]], other.route);
        });
        const ng = g + Math.abs(X[nx] - X[x]) + Math.abs(Y[ny] - Y[y]) + (top[4] === -1 || top[4] === d ? 0 : 300) + cross * 1500;
        if (ng >= (best.has(nk) ? best.get(nk) : Infinity)) return;
        best.set(nk, ng);
        from.set(nk, k);
        posOf.set(nk, [nx, ny]);
        push([ng + h(nx, ny), nk, nx, ny, d, ng]);
      });
    }
    if (!goal) return null;
    const path = [];
    for (let k = goal; k !== undefined; k = from.get(k)) path.unshift(posOf.get(k).slice());
    const pts = tidy([P0].concat(path, [P1])).pts;
    return pathClear(pts, ctx.units, own, names, exempt) && !countOverlap(pts, P0, P1, link, ctx) ? pts : null;
  }

  /* ===== 归并：汇到同一个入口的线尽早并成一条干线（v1.13）=====
     几支线汇到同一张卡的同一个人口时，各自在走廊里占一条车道、并排走到入口前才叠到一起：这里把后走的支线
     贴到先走的线上——两支之间有同方向、共线平行的段（横对横、竖对竖），沿线重叠够长（≥ MERGE_RUN）就并：
     贴的那段挪到对方的车道上（前一段顺着原来的方向伸长或缩短，缩短后剩下的长度要够），
     从重叠开始的地方起逐点改成对方的点，一直到箭头尖。
     并出来的折线要过 tidy、每段 ≥ MIN_SEG、避得开画布内容和名称占位、不新增交叉、不和不相连的线重合，
     和对方共线 ≥ MERGE_RUN 才算并上；可行的配对里选共用最长的（并列取横向偏移最小的）。
     出口也相同的（同一张卡引出的）不并、虚线兜底的不并、既不同源也不同目标的不并。
     只改 pts（记进 route.merge），不再重走线；交汇处的圆点、圆环由 markMeetings 照常标 */
  function mergeSameEntry(lines, ctx) {
    const MERGE_RUN = 160;                     /* 并线要满足：沿线方向重叠（并好后共线）至少这么长 */
    const groups = [];                         /* 按入口分组：P1 相距 2px 以内算同一个口 */
    lines.forEach((link) => {
      if (link.route.fallback) return;
      const g = groups.find((grp) => nearPt(grp.p1, link.route.P1, 2));
      if (g) g.links.push(link);
      else groups.push({ p1: link.route.P1.slice(), links: [link] });
    });
    groups.forEach((grp) => {
      if (grp.links.length < 2) return;
      const members = grp.links.slice().sort((p, q) => p.rank - q.rank || p.idx - q.idx);
      const done = [members[0]];               /* 先走的是干线；后面的每支不管并没并成，都算「已经处理过的」 */
      members.slice(1).forEach((link) => {
        const mine = link.route.pts;
        const tipL = mine[mine.length - 1];
        let best = null;
        done.forEach((trunk) => {
          if (nearPt(link.route.P0, trunk.route.P0, 2)) return;            /* 出口也相同：同一张卡引出的，不并 */
          if (link.from !== trunk.from && link.to !== trunk.to) return;    /* 既不同源也不同目标的永远不并 */
          const theirs = trunk.route.pts;
          const tipT = theirs[theirs.length - 1];
          /* 试这支的第 s 段（s ≥ 1，前一段还在）贴到对方第 t 段的车道上 */
          for (let s = 1; s + 1 < mine.length; s += 1) {
            const a = mine[s];
            const b = mine[s + 1];
            const h = a[1] === b[1];
            const k = h ? 0 : 1;               /* 沿线方向的坐标 */
            const m = h ? 1 : 0;               /* 车道所在的坐标 */
            const dL = Math.sign(b[k] - a[k]);
            if (!dL) continue;
            for (let t = 0; t + 1 < theirs.length; t += 1) {
              const c = theirs[t];
              const d = theirs[t + 1];
              if ((c[1] === d[1]) !== h) continue;                         /* 横对横、竖对竖 */
              const dT = Math.sign(d[k] - c[k]);
              if (dT !== dL) continue;                                     /* 同方向走 */
              if ((tipL[k] - a[k]) * dL <= 0 || (tipT[k] - c[k]) * dT <= 0) continue;    /* 都朝着箭头尖走 */
              const lo = Math.max(Math.min(a[k], b[k]), Math.min(c[k], d[k]));
              const hi = Math.min(Math.max(a[k], b[k]), Math.max(c[k], d[k]));
              if (hi - lo < MERGE_RUN) continue;                           /* 沿线重叠不够长 */
              const prev = mine[s - 1];
              if (prev[k] !== a[k]) continue;                              /* 前一段得和这段垂直 */
              const dPrev = Math.sign(a[m] - prev[m]);
              const prevLen = (c[m] - prev[m]) * dPrev;                    /* 挪到对方车道后前一段的长度 */
              /* 挪过去的点要在前一段的前方（只能顺着原来的方向伸到对方的车道上）；
                 出口出来的第一段要保持 EXIT_RUN，其余段缩短后剩下的至少 MIN_SEG */
              if (!dPrev || prevLen < (s === 1 ? EXIT_RUN : MIN_SEG)) continue;
              /* 交汇点：顺着走的方向刚进入重叠的地方。从这儿起逐点改成对方的点，一直到箭头尖 */
              const at = dL > 0 ? lo : hi;
              const moved = h ? [a[0], c[1]] : [c[0], a[1]];
              const joint = h ? [at, c[1]] : [c[0], at];
              const joined = tidy(mine.slice(0, s).concat([moved], [joint], theirs.slice(t + 1))).pts;
              /* 并出来的折线要过得了这些检查，有一项不行就不并这一对 */
              let ok = true;
              for (let i = 0; ok && i + 1 < joined.length; i += 1) {
                ok = Math.abs(joined[i + 1][0] - joined[i][0]) + Math.abs(joined[i + 1][1] - joined[i][1]) >= MIN_SEG;
              }
              if (ok) ok = pathClear(joined, ctx.units, [link.from.unit, link.to.unit], ctx.names, tailNames(link, link.route.plan, ctx.names));
              if (ok) ok = countCross(joined, link, ctx) <= countCross(mine, link, ctx);    /* 不新增交叉 */
              if (ok) ok = !countOverlap(joined, link.route.P0, link.route.P1, link, ctx);  /* 不和不相连的线重合 */
              const shared = ok ? sharedRuns(joined, theirs).reduce((mx, r) => Math.max(mx, r.hi - r.lo), 0) : 0;
              if (ok && shared < MERGE_RUN) ok = false;                    /* 和对方共线要够长 */
              if (!ok) continue;
              /* 可行的配对里选共用最长的（并列取横向偏移最小的） */
              const off = Math.abs(c[m] - a[m]);
              if (!best || shared > best.shared + 0.5 || (Math.abs(shared - best.shared) <= 0.5 && off < best.off)) {
                best = { pts: joined, into: trunk.idx, at: joint, shared: shared, off: off };
              }
            }
          }
        });
        if (best) {
          link.route.pts = best.pts;
          link.route.merge = { into: best.into, at: [round2(best.at[0]), round2(best.at[1])] };
        }
        done.push(link);
      });
    });
  }

  /* ===== 标交汇点 =====
     相连：两条线共线重叠（共用出口、入口或一段线）。重叠段的一头，一支拐走或到头、另一支接着直走，
     或者两支从这里拐向不同的方向，就是一个相连点：两线画实心圆点，三线及以上画空心圆环，画在排在最前面的那条线上。
     交叉：不相连的线相交。每一处交叉里排在最前面的那条线直走，其余的线在这里让路——画跨线弧；
     三线以上交叉、同一条线上挨着的交叉、压在转角或紧挨出口的改成断口。排在前面 = 主线在前、先写的在前 */
  function markMeetings(lines) {
    const joints = [];
    const addJoint = (p, a, b) => {
      const got = joints.find((j) => nearPt(j.p, p, 3));
      if (got) [a, b].forEach((l) => { if (!got.lines.includes(l)) got.lines.push(l); });
      else joints.push({ p: [round2(p[0]), round2(p[1])], lines: [a, b] });
    };
    const turnAt = (pts, p, run) => {              /* 经过 p 的、不在这条重叠线上的那一段朝哪边走 */
      for (let i = 0; i + 1 < pts.length; i += 1) {
        const a = pts[i];
        const b = pts[i + 1];
        if (!nearPt(a, p, 0.5) && !nearPt(b, p, 0.5)) continue;
        if ((a[1] === b[1]) === run.h && Math.abs(a[run.h ? 1 : 0] - run.at) <= 0.5) continue;
        return b[0] !== a[0] ? (b[0] > a[0] ? 'r' : 'l') : (b[1] > a[1] ? 'd' : 'u');
      }
      return '';
    };
    for (let i = 0; i < lines.length; i += 1) {
      for (let j = i + 1; j < lines.length; j += 1) {
        const a = lines[i];
        const b = lines[j];
        sharedRuns(a.route.pts, b.route.pts).forEach((run) => {
          [run.lo, run.hi].forEach((end) => {
            const p = run.h ? [end, run.at] : [run.at, end];
            const straightA = extendsBeyond(a.route.pts, run, end);
            const straightB = extendsBeyond(b.route.pts, run, end);
            const ta = turnAt(a.route.pts, p, run);
            const tb = turnAt(b.route.pts, p, run);
            /* 一支直走、一支拐走：分叉或汇合。两支都在这里拐、拐向不同的方向：从这里分开 */
            if (straightA !== straightB || (!straightA && ta && tb && ta !== tb)) addJoint(p, a, b);
          });
        });
      }
    }
    const marks = [];
    joints.forEach((j) => {
      const many = j.lines.length >= 3;
      marks.push({ p: j.p, kind: many ? 'ring' : 'dot', r: many ? RING_R : ARROW_DOT, owner: j.lines.slice().sort((p, q) => p.rank - q.rank)[0] });
      /* 相连点上的转角保持直角，两条线才分得开 */
      j.lines.forEach((l) => {
        l.route.pts.forEach((v, i) => { if (i > 0 && i + 1 < l.route.pts.length && nearPt(v, j.p, 0.5)) l.sharp[i] = true; });
      });
    });
    const meets = [];
    for (let i = 0; i < lines.length; i += 1) {
      for (let j = i + 1; j < lines.length; j += 1) {
        const pa = lines[i].route.pts;
        const pb = lines[j].route.pts;
        const runs = sharedRuns(pa, pb);
        for (let s = 0; s + 1 < pa.length; s += 1) {
          for (let u = 0; u + 1 < pb.length; u += 1) {
            const p = segCross(pa[s], pa[s + 1], pb[u], pb[u + 1]);
            if (!p || (!segInside(p, pa[s], pa[s + 1]) && !segInside(p, pb[u], pb[u + 1]))) continue;
            if (runs.some((run) => onRun(p, run)) || joints.some((jn) => nearPt(jn.p, p, 3))) continue;
            const got = meets.find((m) => nearPt(m.p, p, 2));
            if (got) [lines[i], lines[j]].forEach((l) => { if (!got.lines.includes(l)) got.lines.push(l); });
            else meets.push({ p: [round2(p[0]), round2(p[1])], lines: [lines[i], lines[j]] });
          }
        }
      }
    }
    meets.forEach((m) => {
      marks.push({ p: m.p, kind: 'cross', r: HOP_R });          /* 文字要躲开的地方，不另画标记 */
      m.lines.slice().sort((p, q) => p.rank - q.rank).slice(1).forEach((l) => {
        const ev = eventAt(l, m.p);
        if (ev) { ev.many = m.lines.length >= 3; l.events.push(ev); }
      });
    });
    lines.forEach((l) => {
      l.events.forEach((ev) => {
        ev.hop = !ev.many;
        if (l.events.some((other) => other !== ev && nearPt(other.p, ev.p, HOP_R * 3))) ev.hop = false;              /* 挨着的交叉 */
        l.route.pts.forEach((v, i) => {
          if (i === 0 && nearPt(v, ev.p, ARROW_CORNER + 6)) ev.hop = false;                                    /* 紧挨着出口的那一小段 */
          if (i > 0 && i + 1 < l.route.pts.length && nearPt(v, ev.p, ARROW_CORNER + HOP_R)) ev.hop = false;      /* 转角上 */
        });
      });
    });
    return marks;
  }
  /* 重叠段的这一头是不是落在某一段的中间：这条线在这里接着直走 */
  function extendsBeyond(pts, run, end) {
    const k = run.h ? 1 : 0;
    const m = run.h ? 0 : 1;
    for (let i = 0; i + 1 < pts.length; i += 1) {
      const a = pts[i];
      const b = pts[i + 1];
      if ((a[1] === b[1]) !== run.h || Math.abs(a[k] - run.at) > 0.5) continue;
      if (end > Math.min(a[m], b[m]) + 1 && end < Math.max(a[m], b[m]) - 1) return true;
    }
    return false;
  }
  /* 交叉点 p 落在这支线的第几段、离这段起点多远。紧挨着箭头尖的不用标（箭头尖盖在上面），返回 null */
  function eventAt(link, p) {
    const pts = link.route.pts;
    if (nearPt(p, pts[pts.length - 1], 16)) return null;
    for (let i = 0; i + 1 < pts.length; i += 1) {
      const a = pts[i];
      const b = pts[i + 1];
      const on = a[1] === b[1]
        ? Math.abs(p[1] - a[1]) <= 0.5 && p[0] >= Math.min(a[0], b[0]) - 0.5 && p[0] <= Math.max(a[0], b[0]) + 0.5
        : Math.abs(p[0] - a[0]) <= 0.5 && p[1] >= Math.min(a[1], b[1]) - 0.5 && p[1] <= Math.max(a[1], b[1]) + 0.5;
      if (on) return { i: i, t: Math.abs(p[0] - a[0]) + Math.abs(p[1] - a[1]), p: p, hop: true, many: false };
    }
    return null;
  }
  /* 折线 → 路径（实时画布、导出图片、导出 HTML 画布画的是同一条）。普通转角用圆弧，半径不超过相邻两段的一半，
     紧挨着交叉标记的转角把半径收小，给跨线弧、断口让出位置；相连点上的转角保持直角，两条线才分得开。
     events 按段分好，是这条线让路的交叉：画跨线弧（从行进方向的左侧跨过去）或断口 */
  function arrowPath(pts, sharp, events) {
    const segLen = (i) => Math.abs(pts[i + 1][0] - pts[i][0]) + Math.abs(pts[i + 1][1] - pts[i][1]);
    const room = (ev) => (ev.hop ? HOP_R : GAP_HALF) + 2;       /* 一个标记连头带尾要占的长度的一半 */
    const rad = pts.map((p, i) => (i === 0 || i + 1 === pts.length || sharp[i]) ? 0 : Math.min(ARROW_CORNER, segLen(i - 1) / 2, segLen(i) / 2));
    for (let i = 0; i + 1 < pts.length; i += 1) {
      const list = (events[i] || []).slice().sort((p, q) => p.t - q.t);
      events[i] = list;
      if (!list.length) continue;
      rad[i] = Math.max(0, Math.min(rad[i], list[0].t - room(list[0])));
      rad[i + 1] = Math.max(0, Math.min(rad[i + 1], segLen(i) - list[list.length - 1].t - room(list[list.length - 1])));
    }
    const P = (q) => round2(q[0]) + ' ' + round2(q[1]);
    let d = '';
    let pen = false;                           /* 当前有没有落笔：断口之后要重新 M */
    for (let i = 0; i + 1 < pts.length; i += 1) {
      const a = pts[i];
      const b = pts[i + 1];
      const len = segLen(i);
      if (len < 0.01) continue;
      const u = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      const at = (t) => [a[0] + u[0] * t, a[1] + u[1] * t];
      let t = rad[i];                                        /* 这一段从哪儿开始画：开头是上一个转角的圆弧 */
      const stop = len - rad[i + 1];                         /* 画到哪儿：结尾是下一个转角的圆弧 */
      const resume = () => { if (!pen) { d += ' M' + P(at(t)); pen = true; } };   /* 没落笔就从这儿起笔 */
      const lineTo = (q) => { resume(); d += ' L' + P(q); };
      resume();
      events[i].forEach((ev) => {
        const before = ev.t - t;                 /* 这个标记前面还有多长 */
        const after = stop - ev.t;               /* 后面还有多长 */
        if (ev.hop && before >= HOP_R + 2 && after >= HOP_R + 2) {           /* 跨线弧：从行进方向的左侧跨过去 */
          lineTo(at(ev.t - HOP_R));
          d += ` A${HOP_R} ${HOP_R} 0 0 1 ${P(at(ev.t + HOP_R))}`;
          t = ev.t + HOP_R;
        } else if (before >= GAP_HALF + 2 && after >= GAP_HALF + 2) {        /* 断口 */
          lineTo(at(ev.t - GAP_HALF));
          pen = false;
          t = ev.t + GAP_HALF;
        }
        /* 两个标记挨得太近、摆不下的那个不标 */
      });
      lineTo(at(stop));
      if (i + 2 < pts.length) {
        const c = pts[i + 1];
        const e = pts[i + 2];
        const r = rad[i + 1];
        if (r) {
          const l2 = segLen(i + 1);
          d += ` Q${P(c)} ${P([c[0] + (e[0] - c[0]) / l2 * r, c[1] + (e[1] - c[1]) / l2 * r])}`;
        } else d += ' L' + P(c);
      }
    }
    return d;
  }

  /* ===== 文字 ===== */
  /* 每一小段线周围的空间：半宽 LABEL_HALF 的长条。文字只能待在自己的空间里 */
  function labelBands(pts) {
    return pts.slice(0, -1).map((p, i) => {
      const q = pts[i + 1];
      return { x: Math.min(p[0], q[0]) - LABEL_HALF, y: Math.min(p[1], q[1]) - LABEL_HALF, w: Math.abs(q[0] - p[0]) + LABEL_HALF * 2, h: Math.abs(q[1] - p[1]) + LABEL_HALF * 2 };
    });
  }
  /* 文字的禁区一：这支线的空间和别的线的空间重叠的部分。两条线离得近的地方都在这里，文字放进去分不清属于哪条 */
  function labelForbidden(link, lines) {
    const mine = labelBands(link.route.pts);
    const out = [];
    lines.forEach((other) => {
      if (other === link) return;
      /* 和这支线从同一个口出、进同一个口的（一对卡之间同方向的两支）：画在一起，文字挨着排，互不算禁区 */
      if (nearPt(other.route.P0, link.route.P0, 2) && nearPt(other.route.P1, link.route.P1, 2)) return;
      if (!other.bands) other.bands = labelBands(other.route.pts);
      other.bands.forEach((b) => {
        mine.forEach((a) => {
          const hit = { x: Math.max(a.x, b.x), y: Math.max(a.y, b.y) };
          hit.w = Math.min(a.x + a.w, b.x + b.w) - hit.x;
          hit.h = Math.min(a.y + a.h, b.y + b.h) - hit.y;
          if (hit.w > 0.5 && hit.h > 0.5) out.push(hit);
        });
      });
    });
    return out;
  }
  /* 竖排折成几列：每列不超过 maxH 高，各列的字数尽量齐 */
  function splitColumns(text, maxH) {
    const chars = Array.from(text);
    const per = Math.floor(maxH / ARROW_LABEL_LINE);
    if (per < 1) return null;
    const cols = Math.ceil(chars.length / per);
    const base = Math.floor(chars.length / cols);
    const extra = chars.length % cols;
    const out = [];
    let i = 0;
    for (let c = 0; c < cols; c += 1) {
      const n = base + (c < extra ? 1 : 0);
      out.push(chars.slice(i, i + n).join(''));
      i += n;
    }
    return out;
  }
  /* 放文字。从箭头尖往回逐段找，贴着靠箭头尖的那一头，离箭头尖（或线段另一头）LABEL_ANCHOR；
     先上方（竖线先右侧），是禁区再下方（左侧）；一行放得下就不折，两头都碰到禁区或线段两头才开始折行（竖排折成几列）；
     箭头尖那一头两侧都不行时沿这段线往回挪。禁区：画布内容、和别的线的空间重叠处、别的线的线身、交汇点、已放好的文字。
     都不行时退回箭头尖那一头、垫画布底色压在自己的线上 */
  function placeArrowLabel(link, ctx) {
    const text = link.text === undefined || link.text === null ? '' : String(link.text);
    const pts = link.route.pts;
    if (!text || pts.length < 2) return null;
    const chars = Array.from(text);
    const oneW = labelTextWidth(text) + 12;
    /* 别的线的线身也不能压（v1.13）：文字放上去会被别人的线穿过。禁区带（link.bad）只盖
       和别的线空间交叠的地方，文字挪出带子以后还可能正好停在别人的线上。
       和这支线同一对出入口的线除外（画在一起，文字挨着排，见 labelForbidden）。
       先把每条线的包盒和段矩形算好，挑位时先看包盒（多数候选一步就排掉） */
    const strokes = (ctx.done || []).filter((o) => o !== link && o.route
      && !(nearPt(o.route.P0, link.route.P0, 2) && nearPt(o.route.P1, link.route.P1, 2)))
      .map((o) => {
        const ps = o.route.pts;
        const bb = { x: Math.min.apply(null, ps.map((p) => p[0])), y: Math.min.apply(null, ps.map((p) => p[1])), w: 0, h: 0 };
        bb.w = Math.max.apply(null, ps.map((p) => p[0])) - bb.x;
        bb.h = Math.max.apply(null, ps.map((p) => p[1])) - bb.y;
        return {
          bb: bb,
          segs: ps.slice(0, -1).map((p, i) => ({ x: Math.min(p[0], ps[i + 1][0]), y: Math.min(p[1], ps[i + 1][1]), w: Math.abs(ps[i + 1][0] - p[0]), h: Math.abs(ps[i + 1][1] - p[1]) })),
        };
      });
    const clear = (b) => !ctx.units.some((u) => rectsHit(b, u, ARROW_LABEL_GAP))
      && !(ctx.names || []).some((u) => rectsHit(b, u, ARROW_LABEL_GAP))      /* 文字也不压名称占位（v1.13） */
      && !link.bad.some((r) => rectsHit(b, r, 2))
      && !strokes.some((st) => rectsHit(b, st.bb, 4) && st.segs.some((r) => rectsHit(b, r, 3)))   /* 不压别的线的线身（外扩 3px） */
      && !ctx.placed.some((p) => rectsHit(b, p, 8))
      && ctx.marks.every((m) => {
        const cx = Math.max(b.x, Math.min(m.p[0], b.x + b.w));
        const cy = Math.max(b.y, Math.min(m.p[1], b.y + b.h));
        return Math.hypot(m.p[0] - cx, m.p[1] - cy) >= m.r + 10;
      });
    let fallback = null;
    /* 贴着线的那一排在每一段、两侧都放不下时，向外再退一排（隔开一排的高度），最多退两排：
       从同一个口引出、画在一起的几支线，文字就这样挨着排 */
    for (let lvl = 0; lvl < 3; lvl += 1) {
      for (let i = pts.length - 2; i >= 0; i -= 1) {
        const p = pts[i];
        const q = pts[i + 1];
        const horizontal = p[1] === q[1];
        const toward = horizontal ? (q[0] > p[0] ? 1 : -1) : (q[1] > p[1] ? 1 : -1);       /* 指向箭头尖的方向 */
        const len = horizontal ? Math.abs(q[0] - p[0]) : Math.abs(q[1] - p[1]);
        const sides = horizontal ? [-1, 1] : [1, -1];                                       /* 横线先上方，竖线先右侧 */
        const slim = horizontal ? ARROW_LABEL_LINE : LABEL_COL;                             /* 一行的高度、一列的宽度 */
        const gap = ARROW_LABEL_GAP + lvl * (slim + 8);                                     /* 文字框离线多远 */
        for (let d = 0; d <= len - LABEL_ANCHOR * 2; d += 12) {
          const maxLen = len - LABEL_ANCHOR - d - LABEL_ANCHOR;                             /* 这一头到线段另一头之间能用多长 */
          for (let s = 0; s < 2; s += 1) {
            /* 文字框贴着靠箭头尖的那一头：along 是沿线的长度，thick 是垂直于线的厚度 */
            const boxOf = (along, thick) => (horizontal
              ? { x: toward > 0 ? q[0] - LABEL_ANCHOR - d - along : q[0] + LABEL_ANCHOR + d, y: sides[s] < 0 ? p[1] - gap - thick : p[1] + gap, w: along, h: thick }
              : { x: sides[s] > 0 ? p[0] + gap : p[0] - gap - thick, y: toward > 0 ? q[1] - LABEL_ANCHOR - d - along : q[1] + LABEL_ANCHOR + d, w: thick, h: along });
            const made = (box, rows, ok) => ({ x: box.x, y: box.y, w: box.w, h: box.h, rows: rows, vertical: !horizontal, side: sides[s], onLine: !ok });
            const one = horizontal ? oneW : chars.length * ARROW_LABEL_LINE;
            if (one <= maxLen) {
              const box = boxOf(one, slim);
              if (clear(box)) return made(box, [text], true);
            }
            /* 量出这一侧到这里为止的可用长度，再折行 */
            let avail = 0;
            for (let L = 12; L <= maxLen; L += 6) {
              if (!clear(boxOf(L, slim))) break;
              avail = L;
            }
            const rows = avail ? (horizontal ? wrapLabel(text, avail - 12) : splitColumns(text, avail)) : null;
            /* 折了以后每行（每列）至少两个字：只剩一个字一行的太碎，不如换前一段线放 */
            if (rows && rows.length > 1 && rows.length <= 3 && rows.every((row) => Array.from(row).length >= 2)) {
              const box = boxOf(horizontal
                ? Math.max.apply(null, rows.map((row) => labelTextWidth(row))) + 12
                : Math.max.apply(null, rows.map((col) => col.length)) * ARROW_LABEL_LINE, slim * rows.length);
              if (clear(box)) return made(box, rows, true);
            }
            if (!fallback) {
              /* 兜底：贴着箭头尖、一侧各让 16px 的长度内放得下就一行（一列）；放不下才折 */
              const full = Math.max(ARROW_LABEL_SIZE, avail, Math.min(one, len - LABEL_ANCHOR * 2));
              const many = full < one ? (horizontal ? wrapLabel(text, Math.max(full - 12, ARROW_LABEL_SIZE)) : (splitColumns(text, full) || [text])) : [text];
              fallback = made(boxOf(horizontal
                ? Math.max.apply(null, many.map((row) => labelTextWidth(row))) + 12
                : Math.max.apply(null, many.map((col) => col.length)) * ARROW_LABEL_LINE, slim * many.length), many, false);
            }
          }
        }
      }
    }
    return fallback;
  }

  /* ===== 画出来 ===== */
  /* 画一支线：路径、标记（分叉圆点、圆环）、箭头尖、文字。画法记在 el._arrow 上，导出图片、导出 HTML 画布据此重绘 */
  function addFlowArrow(link, ctx) {
    const pad = 12;                            /* 箭头和文字四周留的余量 */
    const route = link.route;
    const pts = route.pts;
    const lab = link.label;
    const marks = ctx.marks.filter((m) => m.owner === link);
    const xs = pts.map((p) => p[0]).concat(marks.map((m) => m.p[0]), lab ? [lab.x, lab.x + lab.w] : []);
    const ys = pts.map((p) => p[1]).concat(marks.map((m) => m.p[1]), lab ? [lab.y, lab.y + lab.h] : []);
    const left = Math.floor(Math.min.apply(null, xs) - pad);
    const top = Math.floor(Math.min.apply(null, ys) - pad);
    const w = Math.ceil(Math.max.apply(null, xs) + pad) - left;
    const h = Math.ceil(Math.max.apply(null, ys) + pad) - top;
    const local = pts.map((p) => [round2(p[0] - left), round2(p[1] - top)]);
    const events = [];
    link.events.forEach((ev) => { if (!events[ev.i]) events[ev.i] = []; events[ev.i].push(ev); });
    const path = arrowPath(local, link.sharp, events);
    /* 箭头尖是折线最后一点；三角形的底边在它后面 13px、宽 16px */
    const tip = local[local.length - 1];
    const back = local[local.length - 2];
    const l = Math.hypot(tip[0] - back[0], tip[1] - back[1]);
    const u = [(tip[0] - back[0]) / l, (tip[1] - back[1]) / l];
    const bx = tip[0] - u[0] * 13;
    const by = tip[1] - u[1] * 13;
    const head = [round2(bx - u[1] * 8), round2(by + u[0] * 8), round2(tip[0]), round2(tip[1]), round2(bx + u[1] * 8), round2(by - u[0] * 8)];
    const localMarks = marks.map((m) => ({ x: round2(m.p[0] - left), y: round2(m.p[1] - top), r: m.r, kind: m.kind }));
    const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    let labelHtml = '';
    if (lab) {
      /* 横排一折行一个 div；竖排一列一个 div，第一列贴着线，多出来的列向外排 */
      labelHtml = `<div class="arrow-label${lab.onLine ? ' is-on-line' : ''}${lab.vertical ? ' is-vertical' : ''}" style="left:${round2(lab.x - left)}px;top:${round2(lab.y - top)}px;width:${round2(lab.w)}px;height:${lab.h}px;">`
        + (lab.vertical
          ? lab.rows.map((col, c) => `<div class="arrow-col" style="left:${(lab.side > 0 ? c : lab.rows.length - 1 - c) * LABEL_COL}px;">${Array.from(col).map((ch) => `<div>${esc(ch)}</div>`).join('')}</div>`).join('')
          : lab.rows.map((row) => `<div>${esc(row)}</div>`).join(''))
        + '</div>';
    }
    const el = document.createElement('div');
    el.className = 'canvas-el canvas-arrow';
    el.id = E.uid('flowArrow');
    el.style.left = left + 'px';
    el.style.top = top + 'px';
    el.style.width = w + 'px';
    el.style.height = h + 'px';
    /* 先画线和标记，文字在最后：垫了底色的文字才盖在线的上面 */
    el.innerHTML = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" fill="none" style="position:absolute;inset:0;overflow:visible;">
        <path class="arrow-line${route.fallback ? ' is-fallback' : ''}${link.auto ? ' is-auto' : ''}" d="${path}" stroke="var(--accent)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
        ${localMarks.map((m) => (m.kind === 'ring'
          ? `<circle class="arrow-mark" data-kind="ring" cx="${m.x}" cy="${m.y}" r="${m.r}" fill="var(--bg)" stroke="var(--accent)" stroke-width="2.5"/>`
          : `<circle class="arrow-mark" data-kind="${m.kind}" cx="${m.x}" cy="${m.y}" r="${m.r}" fill="var(--accent)"/>`)).join('')}
        <path class="arrow-head" d="M${head[0]} ${head[1]} L${head[2]} ${head[3]} L${head[4]} ${head[5]} Z" fill="var(--accent)"/>
      </svg>${labelHtml}`;
    /* 文字颜色用属性赋值：写错的值被样式表忽略，仍按默认色显示 */
    if (link.color && lab) el.querySelector('.arrow-label').style.color = String(link.color);
    world.appendChild(el);
    link.el = el;
    el._arrow = {
      path: path,
      dashed: !!route.fallback,
      /* 自动流转（2.4）：清单里写了 自动 的线，导出图片 / HTML 画布时照样画成虚线 */
      auto: !!link.auto,
      marks: localMarks,
      head: head,
      label: lab ? { x: round2(lab.x - left), y: round2(lab.y - top), w: round2(lab.w), h: lab.h, rows: lab.rows, vertical: lab.vertical, side: lab.side, onLine: lab.onLine } : null,
    };
    /* 记录里的交叉数和 markMeetings 一个口径：落在相连点（圆点、圆环）3px 以内的交点不算（v1.13）。
       走线时算代价用的 countCross 保持原样——那时相连点还没标出来，口径变了会改走线结果 */
    const joints = ctx.marks.filter((m) => m.kind === 'dot' || m.kind === 'ring').map((m) => m.p);
    const cross = ctx.done.reduce((n, other) => (other !== link && other.route ? n + crossingsWith(pts, other.route, joints) : n), 0);
    const rec = {
      from: link.from.num, to: link.to.num, text: link.text, main: !!link.main,
      exit: { side: route.plan.exit[0], p: route.P0.slice() }, entry: { side: route.plan.entry[0], p: route.P1.slice() },
      fromUnit: link.from.unit, toUnit: link.to.unit,
      pts: pts.map((p) => [round2(p[0]), round2(p[1])]), bends: pts.length - 2,
      cross: cross, fallback: !!route.fallback, auto: !!link.auto,
      marks: marks.map((m) => ({ kind: m.kind, p: m.p.slice() })),
      events: link.events.map((ev) => ({ p: ev.p.slice(), hop: ev.hop })),
      label: lab,
    };
    /* 名称不算障碍的第二遍才走通的线，记下穿过了哪些卡的名称占位，并在控制台提示一遍
       （提示原来在 routeLink 里，第一轮、第二轮重走各打一遍会重复，挪到这里 v1.13） */
    if (route.nameHits) {
      rec.nameHits = route.nameHits;
      console.warn('[画布] 连线穿过了卡片名称：' + (link.from.num || '') + ' → ' + (link.to.num || '') + ' ' + (link.text || ''));
    }
    /* 并线信息（v1.13）：这支线贴到了哪支干线上、从哪里开始共线 */
    if (route.merge) rec.merge = route.merge;
    window.画布连线.push(rec);
  }

  /* 画一个流程框里的全部连线。
     links：{ from, to, text, color, main, auto }（main 是清单里的「箭头」，其余是「分支」；auto 是清单里声明为自动的流转）；
     info：{ units 不穿过的画布内容, names 卡片名称占位（也不穿过）, colX, colW 列的位置和宽度, maxCol 最后一列, gap 列间距, corridors 行与行之间的走廊 } */
  function drawFlowArrows(links, info) {
    links = links.filter((link) => link.from !== link.to);
    if (!links.length) return;
    const ctx = { info: info, units: info.units, names: info.names || [], done: [], laneOf: new Map(), corridorOf: new Map(), marks: [], placed: [] };
    links.forEach((link, i) => {
      link.idx = i;
      link.plans = portPlans(link, ctx.units);
      link.exit2 = null;
      link.events = [];
      link.sharp = [];
      link.bands = null;
    });
    orderLanes(links, ctx);
    orderCorridors(links, ctx);
    /* 先走主线、后走分支：先走的线不让后写的 */
    const order = links.map((link, i) => i).sort((p, q) => (links[p].main ? 0 : 1) - (links[q].main ? 0 : 1) || p - q);
    order.forEach((i, rank) => { links[i].rank = rank; });
    /* 第一轮：先走主线、后走分支，先走的线不让后写的 */
    order.forEach((i) => {
      links[i].route = routeLink(links[i], ctx);
      ctx.done.push(links[i]);
    });
    secondExits(links, ctx);
    /* 有的线改从第二个出口出，出来的位置变了：通道里竖干的次序按新位置重排 */
    orderLanes(links, ctx);
    orderCorridors(links, ctx);
    /* 第二轮：每支线在其余线都不动的前提下重走一遍，全部线的交叉、重合确实少了才换
       （第一轮先走的线当时还看不见后走的线，可能占了让后面非交叉不可的位置） */
    order.forEach((i) => reroute(links[i], ctx));
    const lines = links.filter((link) => link.route);
    mergeSameEntry(lines, ctx);              /* 汇到同一个入口的线尽早并成一条干线（v1.13） */
    ctx.marks = markMeetings(lines);
    window.画布连线.marks = (window.画布连线.marks || []).concat(ctx.marks.map((m) => ({ kind: m.kind, p: m.p.slice(), r: m.r })));
    lines.forEach((link) => { link.bad = labelForbidden(link, lines); });
    lines.slice().sort((p, q) => p.rank - q.rank).forEach((link) => {     /* 文字：主线先放，后放的让先放的 */
      link.label = placeArrowLabel(link, ctx);
      if (link.label && !link.label.onLine) ctx.placed.push(link.label);
    });
    lines.forEach((link) => addFlowArrow(link, ctx));
    /* 带圆环的连线元素挪到最上面：后画的线不能从圆环里面穿过去 */
    lines.filter((link) => link.el._arrow.marks.some((m) => m.kind === 'ring')).forEach((link) => world.appendChild(link.el));
  }
  E.drawFlowArrows = drawFlowArrows;

  /* ===== 箭头文字：量宽、折行、找位置（字号、行高和页面上显示的一致） ===== */
  let labelRuler = null;
  function labelTextWidth(text) {
    if (!labelRuler) labelRuler = document.createElement('canvas');
    const ctx = labelRuler.getContext('2d');
    if (!ctx || !ctx.measureText) return Array.from(text).reduce((w, ch) => w + (ch.charCodeAt(0) > 255 ? ARROW_LABEL_SIZE : ARROW_LABEL_SIZE / 2), 0);
    ctx.font = ARROW_LABEL_SIZE + 'px ' + (E.FONT_SANS || 'sans-serif');
    return ctx.measureText(text).width;
  }
  /* 按最大宽度折行：先按 maxW 贪心折；末行太短就把上一行末尾的几个字挪下来，
     避免「……（普通版」/「本）」这样只剩一两个字的孤行 */
  function wrapLabel(text, maxW) {
    const rows = [];
    let cur = '';
    Array.from(text).forEach((ch) => {
      if (cur && labelTextWidth(cur + ch) > maxW) {
        rows.push(cur);
        cur = ch;
      } else {
        cur += ch;
      }
    });
    if (cur) rows.push(cur);
    if (rows.length > 1) {
      const prev = Array.from(rows[rows.length - 2]);
      const last = Array.from(rows[rows.length - 1]);
      while (prev.length > 1 && labelTextWidth(last.join('')) < maxW * 0.5) {
        const ch = prev[prev.length - 1];
        if (labelTextWidth(ch + last.join('')) > maxW) break;
        prev.pop();
        last.unshift(ch);
      }
      rows[rows.length - 2] = prev.join('');
      rows[rows.length - 1] = last.join('');
    }
    return rows.length ? rows : [''];
  }
})();
