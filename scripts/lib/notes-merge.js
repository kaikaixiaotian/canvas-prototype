/* 笔记三方合并引擎：把「基线 / 本地 / 线上」三份笔记合成一份（scripts/notes-sync.js 拉取时用）。
   纯函数：不碰文件、不发网络请求；只用 Node 内置模块和 scripts/legacy/lib/notes.js 的 parseNote。
   规则（以本地为准；本文件头就是规则的出处）：
   - 文件级（相对路径 = 笔记/<页面名>/<文件名>.md，正斜杠）：
     · 只有一边有或只有一边改过 → 用改过的那边；
     · 两边都改 → 进文件内合并；
     · 本地删了文件而线上没改 → 保持删除；本地删了而线上改了 → 用线上的（重新拉回）；
     · 同一篇两边文本完全一样 → 原样保留，不算改动。
   - 文件内按段落三方合并：段 = 空行分开的块；围栏代码块（``` 或 ~~~）、
     表格（| 开头的连续行）各算一块。合并按「改动块」做：先各自算出相对基线的改动块，
     两边的块在基线里不重叠就各自合入（相邻但不重叠的两边改动也能合到一起，
     例：两段笔记、本地改第一段、线上改第二段 → 两段都进结果、不算冲突）；
     块在基线里重叠才算冲突 → 用本地的，线上那一版整篇进备份；
     一边清空、另一边修改 → 用本地的（清空的那边是本地就保持清空），被丢弃的那一版进备份；
     两边在同一处各插入了自己的段（基线这里是空的）→ 两段都留，本地的在前，不算冲突。
     基线里没有这篇、或基线文本为空/解析失败 → 整篇按冲突处理：结果 = 本地，线上整篇进备份。
     任一边的段数超过 段数上限（4000）→ 同样整篇按冲突处理（LCS 是 O(n·m)，防大文件吃内存）。
   - 头部：名称 / 路径 / 位置 / 状态 本地没改（和基线一样）而线上改了 → 用线上的，否则用本地的；
     页面 / 组件 / 创建 用本地的；合并结果和本地版有出入 → 修订 = max(两边修订) + 1、
     修改 = 「现在」（由调用方传入，同一输入配同一「现在」结果可重复）。
     状态（2.4 笔记即任务）多一条：已处理的一篇，合并后正文和本地不一样（线上又改了）→ 重新打开（状态清掉）。
   - 附件按标识取并集（mergeAttachments），内容不冲突。
   - 幂等：同一份线上状态重复合并，第二次结果 = 第一次结果，不产生新的备份
     （第二次调用时基线已是线上状态，全部落到「取本地 / 不变」两条路）。
   解析头部复用 scripts/legacy/lib/notes.js 的 parseNote；生成头部用本文件的 序列化笔记，
   格式严格按约定第 1 节：头部行序 页面、组件、卡片、名称、路径、位置、创建、修改、修订、状态（其余键跟在后面），
   头部结束 --- 后空一行接正文，正文去首尾空白，文件以一个换行结尾。 */
"use strict";
const { parseNote } = require("../legacy/lib/notes.js");

/* ---------- 小工具 ---------- */

/* 任何输入（Map / 普通对象 / null）→ Map；文本统一去 BOM、CRLF 归一成 LF（和 parseNote 一致） */
function asMap(集合) {
  const out = new Map();
  if (!集合) return out;
  const entries = 集合 instanceof Map ? 集合.entries() : Object.entries(集合);
  for (const [k, v] of entries) out.set(String(k), String(v).replace(/^\uFEFF/, "").replace(/\r\n/g, "\n"));
  return out;
}

function 数组相等(a, b) {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

/* Date → "YYYY-MM-DD HH:mm"（本地时间，和 sync-index.js 的 timestamp() 同一格式） */
function formatMinute(d) {
  const x = d instanceof Date ? d : new Date(d);
  const p = (n) => String(n).padStart(2, "0");
  return x.getFullYear() + "-" + p(x.getMonth() + 1) + "-" + p(x.getDate()) + " " + p(x.getHours()) + ":" + p(x.getMinutes());
}

/* Date → "YYYYMMDD-HHmmss"（备份目录名用） */
function formatStamp(d) {
  const x = d instanceof Date ? d : new Date(d);
  const p = (n) => String(n).padStart(2, "0");
  return String(x.getFullYear()) + p(x.getMonth() + 1) + p(x.getDate()) + "-" + p(x.getHours()) + p(x.getMinutes()) + p(x.getSeconds());
}

/* ---------- 分段 ---------- */

/* 把正文切成段：空行分开的块；围栏代码块（``` 或 ~~~，含围栏行）、表格（| 开头的连续行）
   各算一块。返回段数组（每段是若干行 join("\n")，不含段前后的空行）。 */
function 分段(正文) {
  const lines = String(正文).replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").split("\n");
  const 段 = [];
  let cur = [];
  let fence = null; /* { 字符: "`"|"~", 长度 } —— 围栏打开后到闭合行之前的所有行（含空行）都算一段 */
  let 表格 = false;
  const 收段 = () => {
    if (cur.length) 段.push(cur.join("\n"));
    cur = [];
    表格 = false;
  };
  for (const raw of lines) {
    const t = raw.trim();
    const fm = t.match(/^(`{3,}|~{3,})/);
    if (fence) {
      cur.push(raw);
      /* 闭合围栏：同一字符、不短于开头、后面不带信息串 */
      if (fm && fm[1][0] === fence.字符 && fm[1].length >= fence.长度 && t === fm[1]) {
        fence = null;
        收段();
      }
      continue;
    }
    if (fm) {
      /* 围栏开头（裸的 ``` / ~~~ 也算开头；CommonMark 里开头行不会同时是闭合行） */
      收段();
      cur.push(raw);
      fence = { 字符: fm[1][0], 长度: fm[1].length };
      continue;
    }
    if (!t) { 收段(); continue; } /* 空行分段 */
    const 是表格 = t.startsWith("|");
    if (表格 && !是表格) 收段();
    if (是表格) 表格 = true;
    cur.push(raw);
  }
  收段(); /* 没闭合的围栏也在这里收尾 */
  return 段;
}

/* ---------- 三方段合并 ---------- */

/* 最长公共子序列匹配：返回数组 match，match[i] = a[i] 在 b 里的配对下标（没有则 -1）。
   只在段数不大时调用（超过上限的整篇按冲突处理，见 合并一篇）。 */
function lcs匹配(a, b) {
  const n = a.length, m = b.length;
  const dp = [];
  for (let i = 0; i <= n; i += 1) dp.push(new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const match = new Array(n).fill(-1);
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { match[i] = j; i += 1; j += 1; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) i += 1;
    else j += 1;
  }
  return match;
}

/* 从 LCS 配对算一边的「改动块」：基线里被改动的连续区间 [基起,基止)，
   以及它在另一边替换成的内容区间 [他起,他止)（纯插入时基线区间宽度为 0）。
   各块之间隔着两边都原样保留的锚点段，天然互不重叠、按基线位置有序。 */
function 分块(基, 其他, match) {
  const 块 = [];
  let 锚基 = -1, 锚他 = -1;
  for (let i = 0; i <= 基.length; i += 1) {
    const j = i < 基.length ? match[i] : 其他.length; /* 末尾哨兵锚点 */
    if (i < 基.length && j === -1) continue; /* 这段基线被改掉了，归入块内 */
    if (i > 锚基 + 1 || j > 锚他 + 1) 块.push({ 基起: 锚基 + 1, 基止: i, 他起: 锚他 + 1, 他止: j });
    锚基 = i; 锚他 = j;
  }
  return 块;
}

/* 三方合并段数组：基（基线切段）、本（本地切段）、线（线上切段）。
   两边的改动块在基线里不重叠就各自合入（相邻不重叠也算不重叠）；
   重叠的块（含连环重叠）合成一个冲突区，取本地内容，冲突段计一块。
   返回 { 段, 冲突段 }。 */
function diff3段(基, 本, 线) {
  const 块本 = 分块(基, 本, lcs匹配(基, 本));
  const 块线 = 分块(基, 线, lcs匹配(基, 线));
  const 段 = [];
  let 冲突段 = 0;
  let bi = 0, a = 0, b = 0; /* bi: 基线已输出的位置；a/b: 两份块列表的游标 */
  while (a < 块本.length || b < 块线.length) {
    const 取本 = b >= 块线.length || (a < 块本.length && 块本[a].基起 <= 块线[b].基起);
    const 本块 = 取本 ? 块本[a] : (a < 块本.length ? 块本[a] : null);
    const 线块 = 取本 ? (b < 块线.length ? 块线[b] : null) : 块线[b];
    const A = 取本 ? 本块 : 线块;
    if (本块 && 线块 && 本块.基止 > 线块.基起 && 线块.基止 > 本块.基起) {
      /* 冲突区：吸收所有与当前区间重叠（含连环）的块 */
      let 基起 = Math.min(本块.基起, 线块.基起);
      let 基止 = Math.max(本块.基止, 线块.基止);
      let 本起 = 本块.他起, 本止 = 本块.他止;
      if (取本) a += 1; else b += 1;
      while ((a < 块本.length && 块本[a].基起 < 基止) || (b < 块线.length && 块线[b].基起 < 基止)) {
        if (a < 块本.length && 块本[a].基起 < 基止) {
          本起 = Math.min(本起, 块本[a].他起);
          本止 = Math.max(本止, 块本[a].他止);
          基止 = Math.max(基止, 块本[a].基止);
          a += 1;
        }
        if (b < 块线.length && 块线[b].基起 < 基止) {
          基止 = Math.max(基止, 块线[b].基止);
          b += 1;
        }
      }
      for (; bi < 基起; bi += 1) 段.push(基[bi]);
      for (let k = 本起; k < 本止; k += 1) 段.push(本[k]);
      冲突段 += 1;
      bi = 基止;
    } else {
      for (; bi < A.基起; bi += 1) 段.push(基[bi]);
      const 列表 = 取本 ? 本 : 线;
      for (let k = A.他起; k < A.他止; k += 1) 段.push(列表[k]);
      bi = A.基止;
      if (取本) a += 1; else b += 1;
    }
  }
  for (; bi < 基.length; bi += 1) 段.push(基[bi]);
  return { 段, 冲突段 };
}

/* ---------- 头部 ---------- */

/* 头部键的书写顺序（约定第 1 节）；序列化时其余未知键按原顺序跟在后面 */
const 头部键序 = ["页面", "组件", "卡片", "名称", "路径", "位置", "创建", "修改", "修订", "状态"];

/* 生成一篇笔记的全文。头 = 键值对象（值都按字符串写，空值跳过）；正文去首尾空白。 */
function 序列化笔记(头, 正文) {
  const lines = ["---"];
  const 写过 = new Set();
  const 写键 = (k) => {
    const v = 头[k];
    if (v === undefined || v === null || String(v) === "") return;
    lines.push(k + ": " + String(v));
    写过.add(k);
  };
  for (const k of 头部键序) 写键(k);
  for (const k of Object.keys(头)) if (!写过.has(k)) 写键(k);
  lines.push("---");
  const body = String(正文 || "").trim();
  return lines.join("\n") + "\n\n" + (body ? body + "\n" : "");
}

/* 头部单个字段的取舍：本地没改（和基线一样，含基线里没有的情况按「本地改过」算）而线上改了
   → 用线上的；否则用本地的。两边都改且改得不一样算一次头部冲突（本地为准）。
   返回 { 值, 冲突 }。 */
function 取头部字段(基头, 本头, 线头, 字段) {
  const 基值 = (基头 && 基头[字段]) || "";
  const 本值 = (本头 && 本头[字段]) || "";
  const 线值 = (线头 && 线头[字段]) || "";
  const 本没改 = 本值 === 基值;
  const 线没改 = 线值 === 基值;
  if (本没改 && !线没改) return { 值: 线值, 冲突: false };
  if (!本没改 && !线没改 && 本值 !== 线值) return { 值: 本值, 冲突: true };
  return { 值: 本值, 冲突: false };
}

function 修订号(头) {
  const v = 头 && 头.修订;
  return /^\d+$/.test(String(v || "")) ? Number(v) : 1;
}

/* ---------- 主入口 ---------- */

/* mergeNotes({ 基线, 本地, 线上, 现在 }) →
   {
     结果: Map<文件, 文本>,               合并后应该存在的全部笔记（本地为准，缺的按上面规则补）
     备份本地: [{ 文件, 文本 }],          本地这一版会被合并结果盖掉 / 删掉的（写盘前先存走）
     备份线上: [{ 文件, 文本 }],          因冲突被丢弃的线上整篇
     明细: [{ 文件, 动作, 冲突段 }],      动作 ∈ 不变/取本地/取线上/自动合并/冲突合并/删除/本地已删
     统计: { 不变, 取本地, 取线上, 自动合并, 冲突篇, 冲突段, 删除, 备份本地, 备份线上 }
   }
   现在 = Date 或 "YYYY-MM-DD HH:mm"；三个集合 = Map 或普通对象（路径 → 文本）。 */
function mergeNotes(输入) {
  const 基线 = asMap(输入.基线);
  const 本地 = asMap(输入.本地);
  const 线上 = asMap(输入.线上);
  const 现在 = typeof 输入.现在 === "string" ? 输入.现在 : formatMinute(输入.现在 || new Date());

  const 结果 = new Map();
  const 备份本地 = [];
  const 备份线上 = [];
  const 明细 = [];
  const 统计 = { 不变: 0, 取本地: 0, 取线上: 0, 自动合并: 0, 冲突篇: 0, 冲突段: 0, 删除: 0, 备份本地: 0, 备份线上: 0 };

  const keys = new Set([...基线.keys(), ...本地.keys(), ...线上.keys()]);
  const sorted = [...keys].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  for (const k of sorted) {
    const inB = 基线.has(k), inL = 本地.has(k), inR = 线上.has(k);
    const b = 基线.get(k), l = 本地.get(k), r = 线上.get(k);
    const 记 = (动作, extra) => 明细.push(Object.assign({ 文件: k, 动作 }, extra || {}));

    if (!inL && !inR) continue; /* 两边都没有：基线残留，忽略 */

    if (inL && !inR) {
      if (!inB || l !== b) { 结果.set(k, l); 统计.取本地 += 1; 记("取本地"); }
      else { 统计.删除 += 1; 记("删除"); } /* 本地没改、线上删了 → 跟着删 */
      continue;
    }
    if (!inL && inR) {
      if (!inB) { 结果.set(k, r); 统计.取线上 += 1; 记("取线上"); }
      else if (r !== b) { 结果.set(k, r); 统计.取线上 += 1; 记("取线上"); } /* 本地删了、线上改了 → 拉回 */
      else { 记("本地已删"); } /* 本地删了、线上没改 → 保持删除，本地没事要做 */
      continue;
    }

    /* 两边都有 */
    if (l === r) { 结果.set(k, l); 统计.不变 += 1; 记("不变"); continue; }
    if (inB && r === b) { 结果.set(k, l); 统计.取本地 += 1; 记("取本地"); continue; }
    if (inB && l === b) { 结果.set(k, r); 统计.取线上 += 1; 记("取线上"); continue; }

    /* 两边都改：进文件内合并 */
    const 合 = 合并一篇(k, inB ? b : null, l, r, 现在);
    结果.set(k, 合.文本);
    统计.自动合并 += 1;
    统计.冲突段 += 合.冲突段;
    if (合.冲突段 > 0) {
      统计.冲突篇 += 1;
      if (r !== 合.文本) { 备份线上.push({ 文件: k, 文本: r }); 统计.备份线上 += 1; }
    }
    记(合.冲突段 > 0 ? "冲突合并" : "自动合并", { 冲突段: 合.冲突段 });
  }

  /* 备份本地：合并结果和本地这一版有出入（被盖掉或被删掉）的，写盘前先存走 */
  const 本地keys = [...本地.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  for (const k of 本地keys) {
    if (!结果.has(k) || 结果.get(k) !== 本地.get(k)) {
      备份本地.push({ 文件: k, 文本: 本地.get(k) });
      统计.备份本地 += 1;
    }
  }

  return { 结果, 备份本地, 备份线上, 明细, 统计 };
}

/* 一篇笔记的文件内合并。任一版本解析不出来、基线里没有这篇（基线文本为空或解析失败）、
   或任一边段数超过 段数上限 → 整篇按冲突处理：结果 = 本地文本，线上整篇进备份（冲突段记 1）。
   返回 { 文本, 冲突段 }。 */
const 段数上限 = 4000; /* LCS 是 O(n·m) 的表，正文上限 1 MB 时几万段会把内存吃穿，直接按冲突兜底 */

function 合并一篇(文件, 基文本, 本文本, 线文本, 现在) {
  const 本 = parseNote(本文本);
  const 线 = parseNote(线文本);
  if (本.错误 || 线.错误) {
    return { 文本: 本文本, 冲突段: 1, 解析失败: Boolean(本.错误 || 线.错误) };
  }
  const 基 = 基文本 ? parseNote(基文本) : null; /* 基文本为空串/null 都算没有基线 */
  if (!基 || 基.错误) {
    /* 没有可用的基线（首次拉取、基线目录缺失/残损）：无法定位线上的改动，
       拼接会把两版正文首尾接在一起，所以整篇按冲突处理 */
    return { 文本: 本文本, 冲突段: 1, 基线缺失: true };
  }
  const 基头 = 基.头部;

  /* 正文段落三方合并 */
  const 基段 = 分段(基.正文);
  const 本段 = 分段(本.正文);
  const 线段 = 分段(线.正文);
  if (Math.max(基段.length, 本段.length, 线段.length) > 段数上限) {
    return { 文本: 本文本, 冲突段: 1, 段数超限: true };
  }
  const d3 = diff3段(基段, 本段, 线段);
  const 正文 = d3.段.join("\n\n");

  /* 头部：身份键（页面/组件）和 创建 用本地的；名称/路径/位置 按字段取舍 */
  const 头 = {};
  头.页面 = 本.头部.页面 || 线.头部.页面 || "";
  头.组件 = 本.头部.组件 || 线.头部.组件 || "";
  头.卡片 = 本.头部.卡片 || 线.头部.卡片 || "";
  let 冲突段 = d3.冲突段;
  for (const f of ["名称", "路径", "位置"]) {
    const t = 取头部字段(基头, 本.头部, 线.头部, f);
    头[f] = t.值;
    if (t.冲突) 冲突段 += 1;
  }
  /* 状态（2.4 笔记即任务）同样按字段取舍 */
  const 状 = 取头部字段(基头, 本.头部, 线.头部, "状态");
  头.状态 = 状.值;
  if (状.冲突) 冲突段 += 1;
  头.创建 = 本.头部.创建 || 线.头部.创建 || "";
  /* 其余未知键：本地有就用本地的，本地没有用线上的 */
  for (const k of Object.keys(线.头部)) {
    if (!(k in 头) && 头部键序.indexOf(k) === -1 && 本.头部[k] === undefined) 头[k] = 线.头部[k];
  }
  for (const k of Object.keys(本.头部)) {
    if (!(k in 头) && 头部键序.indexOf(k) === -1) 头[k] = 本.头部[k];
  }

  /* 合并结果和本地版有出入 → 修订取两边最大 +1、修改 = 现在；没出入就保持本地的 */
  const 有出入 = 正文 !== 本.正文
    || 头.名称 !== (本.头部.名称 || "")
    || 头.路径 !== (本.头部.路径 || "")
    || 头.位置 !== (本.头部.位置 || "")
    || 头.状态 !== (本.头部.状态 || "");
  /* 已处理的一篇，合并后正文和本地不一样（线上又改了）：重新打开。agent 是照着本地这一版
     处理的，线上补的意见还没看过——同 笔记库.saveNote 的「正文变了就清掉状态」 */
  if (有出入 && 头.状态 === "已处理" && 正文 !== 本.正文) 头.状态 = "";
  if (有出入) {
    头.修订 = Math.max(修订号(本.头部), 修订号(线.头部)) + 1;
    头.修改 = 现在;
  } else {
    头.修订 = 本.头部.修订 || "";
    头.修改 = 本.头部.修改 || "";
  }
  return { 文本: 序列化笔记(头, 正文), 冲突段 };
}

/* ---------- 附件 ---------- */

/* 附件类型和扩展名（约定第 1 节）：标识 = 内容 SHA-256 前 16 位十六进制 */
const 附件类型 = new Set(["png", "jpg", "jpeg", "gif", "webp", "svg", "html"]);

/* mergeAttachments(基线, 本地, 线上) → { 并集: [{ 标识, 类型, 数据? }], 问题: [字符串] }
   三份都是数组（元素 { 标识, 类型, 数据? }，数据只在要写盘的来源上才有，base64）。
   按标识去重取并集；类型取 线上 > 本地 > 基线 里第一个合法的；数据跟着类型走。
   标识 / 类型 不合法的记进问题并跳过。返回的并集按标识排序。 */
function mergeAttachments(基线, 本地, 线上) {
  const 问题 = [];
  const byId = new Map(); /* 标识 → { 标识, 类型, 数据? } */
  const 优先级 = [["基线", 基线], ["本地", 本地], ["线上", 线上]]; /* 后到的来源优先级更高（线上最高） */
  for (const [来源, list] of 优先级) {
    for (const a of list || []) {
      const 标识 = String((a && a.标识) || "").toLowerCase();
      const 类型 = String((a && a.类型) || "").toLowerCase();
      if (!/^[0-9a-f]{16}$/.test(标识)) { 问题.push("附件标识不合法（应为 16 位十六进制），来源 " + 来源 + "：" + 标识); continue; }
      if (!附件类型.has(类型)) { 问题.push("附件类型不合法（" + [...附件类型].join("/") + "），来源 " + 来源 + "：" + 标识 + " 类型 " + 类型); continue; }
      const prev = byId.get(标识);
      const next = { 标识, 类型 };
      /* 数据：新的来源带了的用新的，没带就沿用先前的（写盘时用） */
      const 数据 = a && a.数据 !== undefined ? a.数据 : (prev && prev.数据);
      if (数据 !== undefined) next.数据 = 数据;
      byId.set(标识, next);
    }
  }
  const 并集 = [...byId.values()].sort((a, b) => (a.标识 < b.标识 ? -1 : a.标识 > b.标识 ? 1 : 0));
  return { 并集, 问题 };
}

module.exports = {
  mergeNotes,
  mergeAttachments,
  附件类型,
  分段,
  diff3段,
  序列化笔记,
  formatMinute,
  formatStamp,
};
