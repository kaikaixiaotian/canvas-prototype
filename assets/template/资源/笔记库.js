/* 笔记库：笔记文件格式的唯一实现。头部解析、按头部生成文件文本、组件标识 → 文件名、
   笔记清单的扫描与生成、保存一篇笔记（新建 / 更新）、存附件（按内容编号）、导出整个笔记根。
   谁在用：
   - scripts/legacy/lib/notes.js 委托到这里（同步脚本、体检脚本的解析、校验、清单
     生成都是这一份，不再有第二份实现）；
   - 资源/本地服务.js 的笔记接口（/api/notes/save、/api/notes/attachment、/api/notes/export、
     清单再生成）直接调本文件的保存、附件、导出、清单函数；
   - scripts/notes-sync.js（线上拉取合并）也按这份格式读写笔记文件。
   本文件在 资源/ 里，随模板一起复制进项目，必须自包含：只用 Node 内置模块，
   不 require 项目外的任何文件。约定（本文件头是笔记文件格式的唯一出处）：
   - 笔记文件是 笔记/<页面名>/<文件名>.md，UTF-8 无 BOM、LF；页面名 = 页面文件名去扩展名。
   - 第一行必须是单独成行的 ---，到下一个单独成行的 --- 之间是头部；头部每行「键: 值」，
     值取到行尾（不套引号、去前后空白），空行和以 # 开头的行忽略；头部之后是正文（Markdown）。
   - 头部必填 页面（页面名）、组件（组件标识）；选填 卡片、名称、路径、位置、创建、修改、修订、状态。
   - 状态（2.4，笔记即任务）：已处理 = 这条评审意见办完了（notes resolve --reply 回写时写上，回复追加在正文末尾）；
     不写 = 待处理。正文在画布上又被改动（评审的人补了意见）时状态自动清掉，重新变成待处理；
     只改名 / 改位置、正文没变的不动状态。清单条目里只有已处理的才带 状态 这一项（待处理的笔记清单逐字节不变）。
   - 组件标识：@page = 整页；/1/0/2 这类 / 开头 = 自动路径；普通字符串 = 页面里 data-note
     或 id 等于它的元素。匹配以头部为准，不以文件名为准；文件名由组件标识生成（keyToFileName）。
   - 卡片（2.0）：笔记按**画布卡片**隔离——同一份页面文件的不同卡片（底页 / ?scene= 状态卡）
     各记各的。卡片值 = 清单里的「文件」原样（可带 ?参数，如 原型/X.page.js?scene=done）；
     不写 = 底页卡（不带参数的那张）。同一页面同一组件在不同卡片上的笔记文件名用
     「组件文件名@参数」区分（卡片文件名）。旧笔记没有这一行，按底页卡处理。
   - 正文去首尾空白后为空 = 没有笔记：文件保留，但不进清单、不显示角标。
   - 条目多一项 状态：已处理 才是 "已处理"，否则 ""（待处理）。
   - 附件按内容编号：<笔记根>/_附件/<标识>.<扩展名>，标识 = 内容 SHA-256 前 16 个十六进制
     字符（小写）；类型 / 扩展名白名单：png、jpg、jpeg、gif、webp、svg、html；内容相同复用。
   - 同步基线和备份放 <笔记根>/_同步/，以 _ 开头，清单扫描和导出都静默跳过。
   对外函数（module.exports，按用途分组）：
     格式   KNOWN_KEYS、ENTRY_KEYS、parseNote(text)、noteFileText(头部, 正文)、
            keyToFileName(组件标识)、formatPosition({x,y,w,h})
     清单   scanPages(项目根)、readNotes(项目根, 页面, 笔记根?)、buildNotesManifest(清单, 生成时间)、
            regenManifest(项目根, 笔记根) → { 清单, 写了 }
     读写   saveNote(笔记根, {页面, 组件, 正文, 名称?, 路径?, 位置?, 状态?}) → {页面, 文件名, 修订, 修改, 创建, 状态}、
            saveAttachment(笔记根, 类型, 内容Buffer) → { 标识, 文件 }、exportNotes(笔记根) → { 笔记, 附件 }
     附件   ATTACH_TYPES、attachmentMatchesType(类型, Buffer) */
"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

/* 头部约定里认识的键。不认识的键不报错，只进 parseNote 的警告（sync/lint 不展示） */
const KNOWN_KEYS = new Set(["页面", "组件", "卡片", "名称", "路径", "位置", "创建", "修改", "修订", "状态"]);
/* 清单条目里带的键（顺序就是清单里的书写顺序；位置/创建 留在文件头部，不进清单）。
   状态 只有已处理才写（entryLine 里空值跳过）：待处理的笔记写出来的清单和 2.4 之前逐字节相同 */
const ENTRY_KEYS = ["组件", "卡片", "文件", "名称", "路径", "修订", "修改", "正文", "状态"];
const 已处理 = "已处理";
/* 附件的类型 / 扩展名白名单（键 = 接口里的「类型」，也是存盘扩展名） */
const ATTACH_TYPES = new Set(["png", "jpg", "jpeg", "gif", "webp", "svg", "html"]);

/* ---------- 小工具 ---------- */

/* 读文本文件（自动去掉 BOM）；读不到返回 null */
function readText(file) {
  try {
    return fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "");
  } catch (err) {
    return null;
  }
}

/* 本地时间 "YYYY-MM-DD HH:mm"（分钟精度，清单和头部都用这个格式） */
function nowStamp(date) {
  const d = date || new Date();
  const p = (x) => String(x).padStart(2, "0");
  return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes());
}

/* 文件的修改时间，同样的 "YYYY-MM-DD HH:mm"；读不到返回 ""（readNotes 缺省用） */
function mtimeText(abs) {
  try {
    return nowStamp(fs.statSync(abs).mtime);
  } catch (err) {
    return "";
  }
}

/* 改名遇占用的退避重试：Windows 上杀毒 / 同步盘会抓着刚写完的文件扫一会儿，
   紧跟着的改名会 EPERM / EBUSY（第一发保存尤其容易撞上）。每 40ms 重试一次、
   总共不超过 3 秒；重试发生过就记进日志（开始一次、结束一次），排障看得见。
   writeAtomic 是同步接口（保存和清单生成都是同步落盘），等待用同步忙等，
   最坏 3 秒——本地单人服务可以接受。 */
const WRITE_RETRY_DELAY_MS = 40;
const WRITE_RETRY_MAX_MS = 3000;

/* 先写同目录临时文件再改名：读者（静态服务、脚本）看到的要么是旧内容要么是新内容，
   不会出现写了一半的文件。改名遇 EPERM / EBUSY 退避重试（见上）；重试到底还不行
   （比如编辑器一直锁着目标文件）把临时文件清掉后原样抛出，由调用方决定怎么回错误。 */
function writeAtomic(file, data, encoding) {
  const dir = path.dirname(file);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(dir, "." + path.basename(file) + ".tmp-" + process.pid + "-" + Math.random().toString(36).slice(2, 8));
  fs.writeFileSync(tmp, data, encoding || undefined);
  const startedAt = Date.now();
  let attempts = 0;
  let logged = false;
  for (;;) {
    try {
      fs.renameSync(tmp, file);
      if (attempts > 0) {
        console.log("笔记库：文件改名重试 " + attempts + " 次后成功（等了 " + (Date.now() - startedAt) + " 毫秒，Windows 文件占用）：" + file);
      }
      return;
    } catch (err) {
      if ((err.code === "EPERM" || err.code === "EBUSY") && Date.now() - startedAt < WRITE_RETRY_MAX_MS) {
        attempts += 1;
        if (!logged) {
          logged = true;
          console.log("笔记库：文件改名被占用（" + err.code + "），每 " + WRITE_RETRY_DELAY_MS + "ms 重试一次、最多 " + WRITE_RETRY_MAX_MS + "ms：" + file);
        }
        const until = Date.now() + WRITE_RETRY_DELAY_MS;
        while (Date.now() < until) { /* 同步忙等，见函数上方说明 */ }
        continue;
      }
      try { fs.unlinkSync(tmp); } catch (err2) { /* 清理失败就算了 */ }
      throw err;
    }
  }
}

/* 确认 file 落在 dir 里面（防御：路径一律 resolve 后按前缀核对，跑出根的拒绝） */
function insideDir(dir, file) {
  const d = path.resolve(dir);
  const f = path.resolve(file);
  return f === d || f.startsWith(d + path.sep);
}

/* ---------- 解析一篇笔记 ----------

   parseNote(text) →
     { 头部: {键: 值}, 头部行号: {键: 行}, 正文: "…", 警告: [{行, 信息}] }
     或 { 错误: "…", 行: n }（结构坏掉：头部缺失 / 头部没有闭合）。
   行号从 1 起算，按去 BOM、CRLF 归一成 LF 之后的文本算（行号和原文一致）。
   值里的冒号、中文、空白都原样保留（第一个冒号/中文冒号前是键，后面整段是值）。 */
function parseNote(text) {
  const src = String(text).replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  const lines = src.split("\n");
  if ((lines[0] || "").trim() !== "---") {
    return { 错误: "笔记头部缺失：第一行必须是单独成行的 ---", 行: 1 };
  }
  let end = -1;
  for (let i = 1; i < lines.length; i += 1) {
    if (lines[i].trim() === "---") { end = i; break; }
  }
  if (end === -1) {
    return { 错误: "笔记头部没有闭合：第一个 --- 之后到文件结尾都没有第二个单独成行的 ---", 行: lines.length };
  }
  const 头部 = {};
  const 头部行号 = {};
  const 警告 = [];
  for (let i = 1; i < end; i += 1) {
    const t = lines[i].trim();
    if (!t || t.startsWith("#")) continue;
    const m = t.match(/^([^:：]+?)\s*[:：]\s*(.*)$/);
    if (!m) {
      警告.push({ 行: i + 1, 信息: "头部第 " + (i + 1) + " 行不是「键: 值」的写法，已忽略：" + t.slice(0, 40) });
      continue;
    }
    const key = m[1].trim();
    const value = m[2].trim();
    if (!key) continue;
    if (key in 头部) {
      警告.push({ 行: i + 1, 信息: "头部键「" + key + "」出现多次，取第一次的值" });
      continue;
    }
    头部[key] = value;
    头部行号[key] = i + 1;
    if (!KNOWN_KEYS.has(key)) {
      警告.push({ 行: i + 1, 信息: "头部键「" + key + "」不是约定的键（约定：页面、组件、卡片、名称、路径、位置、创建、修改、修订、状态）" });
    }
  }
  const 正文 = lines.slice(end + 1).join("\n").trim();
  return { 头部, 头部行号, 正文, 警告 };
}

/* ---------- 组件标识 → 安全文件名（不带 .md） ----------

   @page → 页面；/1/0/2 → 1-0-2；普通字符串把 \ / : * ? " < > | 和空白换成 -，
   超过 80 个字符截断。 */
function keyToFileName(key) {
  const k = String(key);
  if (k === "@page") return "页面";
  let name;
  if (k.startsWith("/")) name = k.replace(/^\/+/, "").replace(/\//g, "-");
  else name = k.replace(/[\s\\/:*?"<>|]/g, "-");
  if (name.length > 80) name = name.slice(0, 80);
  return name;
}

/* ---------- 卡片标识（2.0：笔记按画布卡片隔离） ----------

   卡片值 = 清单里的「文件」原样（可带 ?参数）。空 / 未给 = 底页卡（不带参数的那张）。
   归一卡片：去首尾空白；卡片文件名 = 组件文件名 +（有参数时）「@参数」，
   参数里的 & 换成 _、其余不安全字符换成 -。 */
function 归一卡片(卡片) {
  const s = String(卡片 === undefined || 卡片 === null ? "" : 卡片).trim();
  return s;
}
function 卡片参数(卡片) {
  const s = 归一卡片(卡片);
  const q = s.indexOf("?");
  return q < 0 ? "" : s.slice(q + 1);
}
function 卡片文件名(组件, 卡片) {
  const base = keyToFileName(组件);
  const 参数 = 卡片参数(卡片);
  if (!参数) return base;
  const slug = 参数.replace(/&/g, "_").replace(/[^0-9A-Za-z_.\-=]/g, "-").slice(0, 60);
  return base + "@" + (slug || "参数");
}

/* 位置对象 → 头部写法 "x, y · w×h"（四个数都取整） */
function formatPosition(pos) {
  const r = (n) => Math.round(Number(n));
  return r(pos.x) + ", " + r(pos.y) + " · " + r(pos.w) + "×" + r(pos.h);
}

/* 正文写进文件前的归一：CRLF / CR 换成 LF、去首尾空白（文件里统一存 LF；比较正文有没有变也按这个算） */
function 归一正文(正文) {
  return String(正文 === undefined || 正文 === null ? "" : 正文).replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
}

/* ---------- 按头部生成文件文本 ----------

   noteFileText(头部, 正文, 额外键?) → 整篇 .md 文本（UTF-8 无 BOM、LF、末尾一个换行）。
   头部 = { 页面, 组件, 名称, 路径, 位置?, 创建, 修改, 修订, 状态? }；位置是头部写法
   （formatPosition 的产物或旧文件里保留下来的原串），空 / falsy 就不写这一行；状态同（已处理 才写）。
   额外键 = [[键, 值], …]（可选）：用户手加的未知键，按原顺序跟在修订后面——
   一保存就丢会吃掉用户写在头部的自定义信息。
   正文先把 CRLF / CR 归一成 LF（画布发来的换行不统一，文件里统一存 LF），
   再去首尾空白；空正文 = 没有笔记，文件照写（头部后只留一个空行）。 */
function noteFileText(头部, 正文, 额外键) {
  const lines = ["---"];
  lines.push("页面: " + 头部.页面);
  lines.push("组件: " + 头部.组件);
  if (头部.卡片) lines.push("卡片: " + 头部.卡片);
  lines.push("名称: " + 头部.名称);
  lines.push("路径: " + 头部.路径);
  if (头部.位置) lines.push("位置: " + 头部.位置);
  lines.push("创建: " + 头部.创建);
  lines.push("修改: " + 头部.修改);
  lines.push("修订: " + 头部.修订);
  if (头部.状态) lines.push("状态: " + 头部.状态);
  for (const pair of 额外键 || []) {
    const k = pair && pair[0];
    if (!k || KNOWN_KEYS.has(k)) continue;
    const v = pair[1] === undefined || pair[1] === null ? "" : pair[1];
    lines.push(String(k).replace(/\r?\n/g, " ") + ": " + String(v).replace(/\r?\n/g, " "));
  }
  lines.push("---");
  lines.push("");
  const body = 归一正文(正文);
  if (body) lines.push(body);
  return lines.join("\n") + "\n";
}

/* ---------- 扫描 原型/ 目录直接子级的页面 ----------

   scanPages(项目根) → [{ 文件: "原型/X.html", 绝对路径 }]，和技能里 scripts/legacy/lib/core.js 的
   scanProject().pages 一致（只认 原型\ 下一级的 .html，_ / . 开头跳过，按路径排序）。
   服务里再生成清单时用它代替 core.scanProject（这里不能 require 项目外的文件）。 */
function scanPages(root) {
  const out = [];
  let entries;
  try {
    entries = fs.readdirSync(path.join(root, "原型"), { withFileTypes: true });
  } catch (err) {
    return out;
  }
  for (const item of entries) {
    if (item.name.startsWith("_") || item.name.startsWith(".")) continue;
    if (item.isFile() && /\.(html|page\.js)$/i.test(item.name)) {
      out.push({ 文件: "原型/" + item.name, 绝对路径: path.join(root, "原型", item.name) });
    }
  }
  out.sort((a, b) => (a.文件 < b.文件 ? -1 : a.文件 > b.文件 ? 1 : 0));
  return out;
}

/* ---------- 扫描笔记目录，解析、校验、排序 ----------

   readNotes(项目根, 页面, 笔记根?) → { 清单: { "<页面名>": [条目…] }, 问题: [{级别, 文件, 行, 信息, 详情}] }
   - 页面 是 scanPages(项目根)（[{文件: "原型/X.html", …}]）；页面名 = 文件名去扩展名。
   - 笔记根 缺省是 <项目根>/笔记；线上模式传数据目录里的笔记根。
   - 只认 <笔记根>/<页面名>/*.md；笔记根下的文件、页面文件夹里更深层级的文件、非 .md 文件
     都报「提示」并忽略；以 . 或 _ 开头的名字按仓库惯例静默跳过（_附件、_同步 在这一层）。
   - 条目 = { 组件, 文件, 名称, 路径, 修订, 修改, 正文 }（键顺序即 ENTRY_KEYS）；
     名称缺省取组件标识、路径缺省同名称、修订缺省 1、修改缺省取文件修改时间。
   - 每页条目按文件名排序（先比文件名，再比整条相对路径，逐字符比较，跨机器一致）。
   - 问题.级别：错误（结构/必填/页面不存在/重复）/ 警告（文件名不一致）/ 提示（不识别、正文为空）。
     同一页同一组件标识重复（正文为空的不算、不占标识）、同文件夹大小写不同的重名文件：
     排在前面的保留，其余报错误、不进清单。 */
function readNotes(root, pages, notesDir) {
  const 问题 = [];
  const 清单 = {};
  const dir = notesDir || path.join(root, "笔记");

  /* 页面名 → 存在（校验 头部.页面 用） */
  const pageNames = new Set();
  for (const p of pages || []) {
    pageNames.add(p.文件.replace(/^.*\//, "").replace(/\.(html|page\.js)$/i, ""));
  }

  let top;
  try {
    top = fs.readdirSync(dir, { withFileTypes: true });
  } catch (err) {
    return { 清单, 问题 }; /* 没有笔记目录：空清单，没有问题（同步会生成一份空清单） */
  }

  /* 收集候选：{ folder（页面文件夹名）, depth（folder 下第几层，1 = 正好）, name, rel, abs } */
  const candidates = [];
  for (const e of top) {
    if (e.name.startsWith(".") || e.name.startsWith("_")) continue;
    if (e.isDirectory()) {
      walkPageDir(e.name, 1);
    } else if (e.isFile()) {
      if (e.name === "笔记清单.js") continue; /* 同步生成的清单放这里，不算笔记 */
      const rel = "笔记/" + e.name;
      问题.push({
        级别: "提示", 文件: rel, 行: null,
        信息: /\.md$/i.test(e.name)
          ? "这个 .md 直接放在 笔记/ 根下：笔记要放在页面文件夹里（笔记/<页面名>/<文件名>.md），已忽略"
          : "笔记/ 里不识别的文件，已忽略（只认 笔记/<页面名>/*.md）",
      });
    }
  }
  function walkPageDir(folder, depth) {
    let subs;
    try {
      subs = fs.readdirSync(path.join(dir, folder), { withFileTypes: true });
    } catch (err) {
      return;
    }
    for (const e of subs) {
      if (e.name.startsWith(".") || e.name.startsWith("_")) continue;
      const rel = "笔记/" + folder + "/" + e.name;
      if (e.isDirectory()) {
        walkPageDir(folder + "/" + e.name, depth + 1);
      } else if (e.isFile()) {
        if (!/\.md$/i.test(e.name)) {
          问题.push({ 级别: "提示", 文件: rel, 行: null, 信息: "笔记/ 里不识别的文件，已忽略（只认 .md）" });
          continue;
        }
        if (depth > 1) {
          问题.push({ 级别: "提示", 文件: rel, 行: null, 信息: "笔记层级太深：只认 笔记/<页面名>/<文件名>.md，已忽略" });
          continue;
        }
        candidates.push({ folder, name: e.name, rel, abs: path.join(dir, folder, e.name) });
      }
    }
  }

  /* 同一页面文件夹里大小写不同的重名文件（Windows 不区分大小写，挪到 Windows 上会互相覆盖）：
     按文件名排序后保留第一个，其余报错误 */
  candidates.sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0));
  const seenLowerName = new Map(); /* folder + "/" + 小写文件名 → rel */
  const parsedList = [];
  for (const c of candidates) {
    const lowerKey = c.folder.toLowerCase() + "/" + c.name.toLowerCase();
    const first = seenLowerName.get(lowerKey);
    if (first !== undefined) {
      问题.push({
        级别: "错误", 文件: c.rel, 行: null, 详情: "和 " + first + " 只差大小写",
        信息: "重复的文件名：同一个页面文件夹里有两个只差大小写的 .md，Windows 上会互相覆盖；保留 " + first + "，这个文件不进清单",
      });
      continue;
    }
    seenLowerName.set(lowerKey, c.rel);

    const text = readText(c.abs);
    if (text === null) continue; /* 读不到（竞态删除）：静默跳过 */
    const parsed = parseNote(text);
    if (parsed.错误) {
      问题.push({ 级别: "错误", 文件: c.rel, 行: parsed.行, 信息: parsed.错误 });
      continue;
    }
    parsedList.push({ entry: c, parsed });
  }

  /* 解析、校验；同一页同一卡片同一组件标识只保留第一篇**正文非空**的（按文件名序），其余报错误。
     正文为空的在登记 key 之前就跳过：空笔记不算有笔记，不占组件标识——先遇到一篇空笔记、
     后面同标识的另一篇真笔记不该被当成重复。 */
  const seenKey = new Map(); /* 页面名 + "\u0000" + 卡片 + "\u0000" + 组件标识 → 首条的 rel */
  for (const { entry, parsed } of parsedList) {
    const 头 = parsed.头部;
    const 行号 = parsed.头部行号 || {};
    const missing = [];
    if (!头.页面) missing.push("页面");
    if (!头.组件) missing.push("组件");
    if (missing.length) {
      问题.push({
        级别: "错误", 文件: entry.rel, 行: 行号.页面 || 行号.组件 || 1, 详情: "缺 " + missing.join("、"),
        信息: "头部缺少必填项「" + missing.join("」「") + "」（要写「页面: <页面名>」和「组件: <组件标识>」，各占一行）",
      });
      continue;
    }
    const 页面 = 头.页面;
    const 组件 = 头.组件;
    const 卡片 = 归一卡片(头.卡片);   /* 没写 = 底页卡 */
    if (!pageNames.has(页面)) {
      问题.push({
        级别: "错误", 文件: entry.rel, 行: 行号.页面, 详情: "头部 页面: " + 页面,
        信息: "笔记指向不存在的页面：「" + 页面 + "」（原型/ 里的页面文件夹名和它对不上）",
      });
      continue;
    }
    if (!parsed.正文) {
      问题.push({
        级别: "提示", 文件: entry.rel, 行: null, 详情: "不算有笔记，角标不会显示",
        信息: "正文为空：清单里不出现这条、画布上没有角标；文件保留，想删就整篇删掉",
      });
      continue;
    }
    const dupKey = 页面 + "\u0000" + 卡片 + "\u0000" + 组件;
    const first = seenKey.get(dupKey);
    if (first !== undefined) {
      问题.push({
        级别: "错误", 文件: entry.rel, 行: 行号.组件, 详情: "和 " + first + " 的「页面 + 卡片 + 组件」相同",
        信息: "同一页同一张卡片同一个组件标识重复：「" + 组件 + "」" + (卡片 ? "（卡片 " + 卡片 + "）" : "") + "；保留 " + first + "，这篇不进清单",
      });
      continue;
    }
    seenKey.set(dupKey, entry.rel);

    /* 文件夹名 ≠ 头部页面名：以头部为准，提示一句 */
    if (entry.folder !== 页面) {
      问题.push({
        级别: "提示", 文件: entry.rel, 行: 行号.页面, 详情: "文件夹是 " + entry.folder + "，头部是 " + 页面,
        信息: "文件所在文件夹名和头部的「页面」不一致：以头部为准，记到「" + 页面 + "」名下（文件夹只是存放位置）",
      });
    }
    /* 文件名 ≠ 由组件标识（+ 卡片参数）生成的文件名：警告（匹配以头部为准） */
    const expect = 卡片文件名(组件, 卡片) + ".md";
    if (entry.name !== expect) {
      问题.push({
        级别: "警告", 文件: entry.rel, 行: null, 详情: "组件标识 " + 组件 + " 对应 " + expect,
        信息: "文件名和组件标识不一致：按约定应叫 " + expect + "；匹配以头部为准，功能不受影响",
      });
    }

    const 名称 = 头.名称 || 组件;
    const 条目 = {
      组件,
      卡片,
      文件: entry.rel,
      名称,
      路径: 头.路径 || 名称,
      修订: /^\d+$/.test(头.修订 || "") ? Number(头.修订) : 1,
      修改: 头.修改 || mtimeText(entry.abs),
      正文: parsed.正文,
      状态: 头.状态 === 已处理 ? 已处理 : "",
    };
    if (!清单[页面]) 清单[页面] = [];
    清单[页面].push(条目);
  }

  /* 每页按文件名排序：先比文件名（页面文件夹内唯一），再比整条相对路径兜底 */
  const baseName = (f) => f.split("/").pop();
  for (const name of Object.keys(清单)) {
    清单[name].sort((a, b) => {
      const an = baseName(a.文件), bn = baseName(b.文件);
      if (an !== bn) return an < bn ? -1 : 1;
      return a.文件 < b.文件 ? -1 : a.文件 > b.文件 ? 1 : 0;
    });
  }
  return { 清单, 问题 };
}

/* ---------- 清单文件内容 ----------

   buildNotesManifest(清单, 生成时间) → 笔记清单.js 全文（LF、末尾一个换行）。
   给定同样的 清单 和 生成时间，输出逐字节一致——sync-index.js 和本地服务都靠这个做
   「内容没变，未重写」：从磁盘上的旧文件里取生成时间，用旧时间重建全文，和磁盘内容全等比较。
   所有键和字符串值都用 JSON.stringify 生成（双引号；正文里的换行、引号、反斜杠自动转义成合法 JS）。 */
function entryLine(e) {
  const parts = [];
  for (const key of ENTRY_KEYS) {
    const v = e[key];
    if (key === "状态" && !v) continue;   /* 待处理不写这一项：清单和 2.4 之前逐字节相同 */
    parts.push(JSON.stringify(key) + ": " + (key === "修订" ? String(v) : JSON.stringify(v)));
  }
  return "      { " + parts.join(", ") + " },";
}

function buildNotesManifest(清单, ts) {
  const lines = [];
  lines.push("/* 笔记清单：自动生成，请勿手改。由「scripts/sync-index.js」生成于 " + ts + "。 */");
  lines.push("window.画布笔记清单 = {");
  lines.push("  生成时间: " + JSON.stringify(ts) + ",");
  const names = Object.keys(清单 || {}).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  if (!names.length) {
    lines.push("  页面: {}");
  } else {
    const filled = names.filter((name) => 清单[name] && 清单[name].length);
    if (!filled.length) {
      lines.push("  页面: {}");
    } else {
      lines.push("  页面: {");
      filled.forEach((name, i) => {
        lines.push("    " + JSON.stringify(name) + ": [");
        for (const e of 清单[name]) lines.push(entryLine(e));
        lines.push("    ]" + (i < filled.length - 1 ? "," : ""));
      });
      lines.push("  }");
    }
  }
  lines.push("};");
  return lines.join("\n") + "\n";
}

/* ---------- 再生成清单文件 ----------

   regenManifest(项目根, 笔记根) → { 清单: { 生成时间, 页面 }, 写了 }
   扫描页面 + 笔记 → 重建全文；和磁盘上的旧文件全等（用旧文件里的生成时间重建）就不重写，
   否则原子写入新时间版本。返回的 清单 就是注入页面的 window.画布笔记清单 那个对象
   （保存接口的响应里原样带回，画布用它整个替换内存里的清单）。 */
function regenManifest(root, notesDir) {
  const pages = scanPages(root);
  const res = readNotes(root, pages, notesDir);
  const target = path.join(notesDir, "笔记清单.js");
  const build = (ts) => buildNotesManifest(res.清单, ts);
  const old = readText(target);
  let ts = nowStamp();
  let wrote = true;
  if (old !== null) {
    const m = old.match(/生成时间: "([^"]+)"/);
    if (m && build(m[1]) === old) {
      wrote = false;
      ts = m[1];
    }
  }
  if (wrote) writeAtomic(target, build(ts), "utf8");
  return { 清单: { 生成时间: ts, 页面: res.清单 }, 写了: wrote };
}

/* ---------- 保存一篇笔记 ----------

   saveNote(笔记根, f) → { 页面, 文件名（不带 .md）, 修订, 修改, 创建, 状态 }
   f = { 页面, 组件, 正文, 名称?, 路径?, 位置?, 状态? }，字段由调用方按接口约定校验过
   （页面 / 组件必填；名称 / 路径 / 位置 undefined = 没给，保留旧值或缺省）。
   - 新文件：创建 = 现在、修订 = 1；已有文件：创建保留、修订 = 旧值 + 1、修改 = 现在。
   - 名称 / 路径 / 位置：给了就更新；没给保留旧文件里的（旧文件也没有时：
     名称缺省取组件标识、路径缺省同名称；位置缺省不写这一行）。
   - 状态（2.4）：给了就按给的写（"已处理" 以外的值一律当待处理、不写这一行）；没给时沿用旧文件里的——
     但正文变了（评审的人在画布上又补了意见）就清掉，重新变成待处理。
   - 用户手加的未知键按原顺序保留在修订后面，一保存就丢会吃掉用户的自定义信息。
   - 正文 CRLF / CR 归一成 LF 后写入；空正文也照样写文件（文件保留 = 有这个挂点，
     只是没有笔记）。
   - 旧文件存在但头部解析失败时抛错、拒绝覆盖：这篇不在清单里（画布上是空笔记区），
     一覆盖旧正文就找不回来了——调用方把错误回给客户端，提示先修好头部。
   - 写入是原子的（先临时文件再改名）；文件一定落在笔记根里（防御性核对，跑出去就抛错）。 */
function saveNote(notesRoot, f) {
  const rootAbs = path.resolve(notesRoot);
  const 页面 = String(f.页面);
  const 组件 = String(f.组件);
  /* 卡片（2.0）：没给 = 底页卡；给了就按卡片隔离，文件名带上参数 */
  const 卡片 = f.卡片 === undefined || f.卡片 === null ? "" : 归一卡片(f.卡片);
  const fileName = 卡片文件名(组件, 卡片);
  const file = path.join(rootAbs, 页面, fileName + ".md");
  if (!insideDir(rootAbs, file)) {
    throw new Error("保存路径跑出了笔记根：页面「" + 页面 + "」组件「" + 组件 + "」");
  }
  const now = nowStamp();
  let 创建 = now;
  let 修订 = 1;
  let 名称 = f.名称 === undefined ? null : String(f.名称);
  let 路径 = f.路径 === undefined ? null : String(f.路径);
  let 位置 = f.位置 === undefined ? null : formatPosition(f.位置);
  let 状态 = f.状态 === undefined ? null : (String(f.状态).trim() === 已处理 ? 已处理 : "");
  let 额外键;
  const oldText = readText(file);
  if (oldText !== null) {
    const parsed = parseNote(oldText);
    if (parsed.错误) {
      throw new Error("这篇笔记的头部解析失败，为免覆盖原有内容，保存被拒绝：" + parsed.错误 +
        "。请先手工修好这篇笔记的头部（补上单独成行的 --- 和必填的「页面 / 组件」行）再保存。文件：笔记/" + 页面 + "/" + fileName + ".md");
    }
    const 头 = parsed.头部;
    创建 = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(头.创建 || "") ? 头.创建 : now;
    修订 = (/^\d+$/.test(头.修订 || "") ? Number(头.修订) : 0) + 1;
    if (名称 === null) 名称 = 头.名称 || 组件;
    if (路径 === null) 路径 = 头.路径 || 名称;
    if (位置 === null) 位置 = 头.位置 || "";
    /* 状态没给：正文没变就沿用旧的；正文变了重新变成待处理 */
    if (状态 === null) 状态 = 归一正文(f.正文) === parsed.正文 && 头.状态 === 已处理 ? 已处理 : "";
    /* 未知键按头部里的出现顺序跟在约定键后面（行号是各键第一次出现的行） */
    const 行号 = parsed.头部行号 || {};
    额外键 = Object.keys(行号)
      .filter((k) => !KNOWN_KEYS.has(k))
      .sort((a, b) => 行号[a] - 行号[b])
      .map((k) => [k, 头[k]]);
  }
  if (名称 === null) 名称 = 组件;
  if (路径 === null) 路径 = 名称;
  if (状态 === null) 状态 = "";
  const text = noteFileText({ 页面, 组件, 卡片, 名称, 路径, 位置, 创建, 修改: now, 修订, 状态 }, f.正文, 额外键);
  writeAtomic(file, text, "utf8");
  return { 页面, 卡片, 文件名: fileName, 修订, 修改: now, 创建, 状态 };
}

/* ---------- 附件 ---------- */

/* 类型声明和内容对不对得上：png / jpg / jpeg / gif / webp 按魔数认，svg / html 要是
   不含 NUL、也不带任何已知位图魔数的文本（svg 还得看得见 <svg）。
   对不上返回 false（调用方回 400）。 */
function attachmentMatchesType(type, buf) {
  switch (type) {
    case "png":
      return binaryMagic(buf) === "png";
    case "jpg":
    case "jpeg":
      return binaryMagic(buf) === "jpg";
    case "gif":
      return binaryMagic(buf) === "gif";
    case "webp":
      return binaryMagic(buf) === "webp";
    case "svg":
    case "html": {
      if (binaryMagic(buf) !== null || buf.includes(0)) return false;
      const text = buf.toString("utf8");
      if (type === "html") return true;
      return text.includes("<svg");
    }
    default:
      return false;
  }
}

/* 内容开头认得出的位图魔数：png / jpg / gif / webp，认不出返回 null */
function binaryMagic(buf) {
  const startsWith = (b) => buf.slice(0, b.length).equals(Buffer.from(b));
  if (startsWith(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  if (startsWith("GIF87a") || startsWith("GIF89a")) return "gif";
  if (startsWith("RIFF") && buf.length >= 12 && buf.slice(8, 12).toString("latin1") === "WEBP") return "webp";
  return null;
}

/* 存附件：标识 = 内容 SHA-256 前 16 个十六进制字符（小写）；内容相同复用已有文件
   （同标识任何扩展名的文件都算已有）；新内容先写临时文件再改名。
   saveAttachment(笔记根, 类型, 内容Buffer) → { 标识, 文件: "_附件/<标识>.<扩展名>" }。
   类型必须在 ATTACH_TYPES 里、内容要和类型对得上（调用方校验不过就别进来）。 */
function saveAttachment(notesRoot, type, buf) {
  if (!ATTACH_TYPES.has(type)) throw new Error("不支持的附件类型：" + type);
  if (!attachmentMatchesType(type, buf)) throw new Error("附件内容和类型对不上：" + type);
  const rootAbs = path.resolve(notesRoot);
  const dir = path.join(rootAbs, "_附件");
  if (!insideDir(rootAbs, dir)) throw new Error("附件目录跑出了笔记根");
  fs.mkdirSync(dir, { recursive: true });
  const 标识 = crypto.createHash("sha256").update(buf).digest("hex").slice(0, 16);
  /* 复用：同标识（同内容）任何扩展名已存在就直接用，不重写 */
  let existing = null;
  let names = [];
  try {
    names = fs.readdirSync(dir);
  } catch (err) { /* 目录刚建好，为空 */ }
  for (const n of names) {
    if (n.startsWith(标识 + ".")) { existing = n; break; }
  }
  let fileName;
  if (existing) {
    fileName = existing;
  } else {
    fileName = 标识 + "." + type;
    writeAtomic(path.join(dir, fileName), buf);
  }
  return { 标识, 文件: "_附件/" + fileName };
}

/* ---------- 导出整个笔记根 ----------

   exportNotes(笔记根) → { 笔记: [{ 文件: "示例页A/btn-new.md", 文本 }], 附件: [{ 标识, 类型, 数据: base64 }] }
   - 笔记：笔记根下所有 .md（含正文为空的），路径相对笔记根、正斜杠；任何一段以 . 或 _
     开头的目录都跳过（_同步、_附件 不进来），笔记清单.js 不是 .md 天然不在。
   - 附件：只收 _附件/ 里「16 位十六进制.扩展名」的文件；数据是内容的 base64。
   两边都按路径 / 标识排序，同一份磁盘状态导出的包逐字节一致。 */
function exportNotes(notesRoot) {
  const 笔记 = [];
  const walk = (dir, rel) => {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (err) {
      return;
    }
    for (const e of entries) {
      if (e.name.startsWith(".") || e.name.startsWith("_")) continue;
      const r = rel ? rel + "/" + e.name : e.name;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full, r);
      else if (e.isFile() && /\.md$/i.test(e.name)) {
        const text = readText(full);
        if (text !== null) 笔记.push({ 文件: r, 文本: text });
      }
    }
  };
  walk(path.resolve(notesRoot), "");
  笔记.sort((a, b) => (a.文件 < b.文件 ? -1 : a.文件 > b.文件 ? 1 : 0));
  const 附件 = [];
  let names = [];
  try {
    names = fs.readdirSync(path.join(notesRoot, "_附件"));
  } catch (err) { /* 没有 _附件：空 */ }
  for (const n of names.sort()) {
    const m = n.match(/^([0-9a-f]{16})\.([A-Za-z0-9]+)$/);
    if (!m) continue;
    let buf;
    try {
      buf = fs.readFileSync(path.join(notesRoot, "_附件", n));
    } catch (err) {
      continue;
    }
    附件.push({ 标识: m[1], 类型: m[2].toLowerCase(), 数据: buf.toString("base64") });
  }
  return { 笔记, 附件 };
}

module.exports = {
  KNOWN_KEYS,
  ENTRY_KEYS,
  ATTACH_TYPES,
  parseNote,
  noteFileText,
  keyToFileName,
  归一卡片,
  卡片参数,
  卡片文件名,
  formatPosition,
  scanPages,
  readNotes,
  buildNotesManifest,
  regenManifest,
  saveNote,
  saveAttachment,
  attachmentMatchesType,
  exportNotes,
  nowStamp,
  writeAtomic,   /* 2.0 P3：清单写接口等共用（原子写） */
};
