/* 笔记即任务（2.4，预设 D6）：评审写在画布上的笔记就是 agent 的工作队列。
   笔记头部带 状态：已处理 / 不写（= 待处理），格式见 资源/笔记库.js 的文件头。
   - 列出(root) → { 任务, 问题 }：任务按 待处理在前、编号顺序 排，每条带编号和页面 / 组件锚点；
   - 处理(root, 编号, 回复) → 回复追加在正文末尾（一条「处理回复」）、状态写成已处理、修订 +1；
   - 重开(root, 编号, 原因?) → 去掉状态（正文不动；给了原因也追加一段）。
   编号 = 「页面/文件名」：页面 = 页面名（笔记文件夹名），文件名不带 .md——卡片上的笔记是
   「页面/组件@参数」（如 示例-首页/页面@scene-done）。
   条目一律从清单里找（readNotes 的结果），改写时写回清单登记的那个文件：文件名和组件标识不一致的
   旧笔记不会被另存成第二篇。写完调用方要再生成 笔记/笔记清单.js（prototype-cli 的 notes 命令
   先 regenManifest，再按 --no-sync 决定要不要整项目同步）。
   谁在用：scripts/prototype-cli.js 的 notes 命令。 */
"use strict";
const fs = require("fs");
const path = require("path");
const notesLib = require("../../assets/template/资源/笔记库.js");

const 已处理 = "已处理";
const 待处理 = "待处理";

/* 项目根下的文件（相对路径 → 绝对路径），跑出项目根的拒绝 */
function 项目内文件(root, rel) {
  const base = path.resolve(root) + path.sep;
  const abs = path.resolve(root, rel);
  if (!abs.startsWith(base)) throw new Error("路径跑出项目根：" + rel);
  return abs;
}

/* 清单条目 → 任务条目（多 编号 / 状态 / 已处理 / 页面；正文原样带上，agent 不用再去读文件） */
function 任务条目(页面, e) {
  const done = e.状态 === 已处理;
  return {
    编号: 页面 + "/" + e.文件.split("/").pop().replace(/\.md$/i, ""),
    状态: done ? 已处理 : 待处理,
    已处理: done,
    页面,
    卡片: e.卡片 || "",
    /* 锚点 = 组件标识：@page = 整页；/1/0/2 这类 = 自动路径；其余 = 页面里 data-note 或 id 等于它的元素 */
    组件: e.组件,
    路径: e.路径,
    名称: e.名称,
    修订: e.修订,
    修改: e.修改,
    文件: e.文件,
    正文: e.正文,
  };
}

/* 列出整个项目的笔记：待处理在前（agent 从上往下干），同组按编号排。
   问题 = readNotes 报的（头部坏掉、指向不存在的页面、重复…）：这些不在队列里，体检会报 */
function 列出(root) {
  const res = notesLib.readNotes(root, notesLib.scanPages(root));
  const 任务 = [];
  Object.keys(res.清单).sort().forEach((页面) => {
    for (const e of res.清单[页面]) 任务.push(任务条目(页面, e));
  });
  任务.sort((a, b) => {
    if (a.已处理 !== b.已处理) return a.已处理 ? 1 : -1;
    return a.编号 < b.编号 ? -1 : a.编号 > b.编号 ? 1 : 0;
  });
  return { 任务, 问题: res.问题 };
}

/* 按编号找一条：末尾的 .md 容错；找不到时报错并列出现有编号（先不带参数列出来看） */
function 找(root, 编号_) {
  const 编号 = String(编号_ === undefined || 编号_ === null ? "" : 编号_).trim().replace(/\.md$/i, "");
  if (!编号) throw new Error("缺笔记编号（页面/文件名，如 示例-首页/btn-detail）");
  const { 任务 } = 列出(root);
  const hit = 任务.find((t) => t.编号 === 编号);
  if (!hit) {
    const 现有 = 任务.slice(0, 8).map((t) => t.编号).join("、") + (任务.length > 8 ? "…" : "");
    throw new Error("没有编号为「" + 编号 + "」的笔记" + (现有 ? "（先不带参数列出来看编号，现有：" + 现有 + "）" : "（这个项目还没有笔记）"));
  }
  return hit;
}

/* 改写一篇笔记（写回清单登记的那个文件）：头部按约定键重建（未知键原样跟在后面），修订 +1、修改 = 现在。
   改(头部, 正文, 时间) → { 头部, 正文 }。头部坏掉时不改（一覆盖旧正文就找不回来） */
function 改写(root, t, 改) {
  const file = 项目内文件(root, t.文件);
  const parsed = notesLib.parseNote(fs.readFileSync(file, "utf8"));
  if (parsed.错误) throw new Error("这篇笔记的头部解析失败，为免覆盖原有内容，没有改：" + parsed.错误 + "。文件：" + t.文件);
  const 头 = parsed.头部;
  const 行号 = parsed.头部行号 || {};
  const 额外键 = Object.keys(行号)
    .filter((k) => !notesLib.KNOWN_KEYS.has(k))
    .sort((a, b) => 行号[a] - 行号[b])
    .map((k) => [k, 头[k]]);
  const now = notesLib.nowStamp();
  const 名称 = 头.名称 || t.组件;
  const 头部 = {
    页面: t.页面,
    组件: t.组件,
    卡片: t.卡片,
    名称,
    路径: 头.路径 || 名称,
    位置: 头.位置 || "",
    创建: /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(头.创建 || "") ? 头.创建 : now,
    修改: now,
    修订: (/^\d+$/.test(头.修订 || "") ? Number(头.修订) : 0) + 1,
    状态: 头.状态 === 已处理 ? 已处理 : "",
  };
  const out = 改(头部, parsed.正文, now);
  notesLib.writeAtomic(file, notesLib.noteFileText(out.头部, out.正文, 额外键), "utf8");
  return out.头部;
}

/* 处理一条：状态写成已处理，回复追加在正文末尾——
     ---

     **处理回复（2026-12-17 15:02）**：改了什么、怎么看
   回复去首尾空白后不能为空：办了什么总要写一句，评审的人回来看的就是它。
   同一条处理两次 = 再追加一段（第二次处理就是又办了一回），不做去重 */
function 处理(root, 编号, 回复_) {
  const t = 找(root, 编号);
  const 回复 = String(回复_ === undefined || 回复_ === null ? "" : 回复_).trim();
  if (!回复) throw new Error("缺 --reply：处理经过要回写给评审的人（至少一句话，如 --reply \"按钮文字已改成「查看详情」\")");
  const 头部 = 改写(root, t, (h, 正文, 时间) => ({
    头部: Object.assign({}, h, { 状态: 已处理 }),
    正文: 正文 + "\n\n---\n\n**处理回复（" + 时间 + "）**：" + 回复,
  }));
  return { 编号: t.编号, 文件: t.文件, 修订: 头部.修订, 修改: 头部.修改 };
}

/* 重开一条已处理的：去掉状态，正文不动（给了原因就在末尾追加一段「重新打开」） */
function 重开(root, 编号, 原因_) {
  const t = 找(root, 编号);
  if (!t.已处理) throw new Error("这条笔记本来就是待处理，不用重开：" + t.编号);
  const 原因 = String(原因_ === undefined || 原因_ === null ? "" : 原因_).trim();
  const 头部 = 改写(root, t, (h, 正文, 时间) => ({
    头部: Object.assign({}, h, { 状态: "" }),
    正文: 原因 ? 正文 + "\n\n---\n\n**重新打开（" + 时间 + "）**：" + 原因 : 正文,
  }));
  return { 编号: t.编号, 文件: t.文件, 修订: 头部.修订, 修改: 头部.修改 };
}

module.exports = { 列出, 处理, 重开, 已处理, 待处理 };
