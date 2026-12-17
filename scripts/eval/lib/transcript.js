/* 会话记录的往返数和 token（评测用）。
   ZCode 每次调模型都往 ~/.zcode/cli/rollout/model-io-<会话编号>.jsonl 追加一行：带这一轮调了哪些工具、
   这次调用输入 / 输出了多少 token。这里按会话编号读那个文件，不接收任意路径。
   口径（报告里原样写明）：
     模型调用   这一会话轮里调了几次模型（一次模型调用可以带 0～几个工具调用）
     工具调用   工具一共调了几次，按工具名分开数；其中 Read / Bash 里带 cat、ls、grep 的算「读文件和查目录」
     token      各次调用相加：输入（日志里的 inputTokens，含缓存命中）、其中缓存读、缓存写、输出。
                token 只能在 agent 的运行环境里记，所以评测脚本是「给一份会话记录、算一遍」，不自己去跑 agent。
     读笔记的命令  工具调用的命令行里调 prototype-cli 的 notes（只读列出）的次数，命令文本原样列出（截前 200 个字符）。
                只列出来给人看，不做自动判分——agent 有没有在对话里逐条汇报，脚本看不出来。
   用法：const t = require("./lib/transcript.js");
         t.metrics("sess_xxxxxxxx-…", { 轮: "turn_xxxxxxxx" })   // → 见 metrics 的返回
         t.firstPrompt("sess_xxxxxxxx-…", "turn_…")               // 这一轮用户说的第一句话（需求原文）
         t.slim / t.pick / t.promptOf / t.readNoteCommands        一行记录、挑轮、取需求原文、数读笔记的命令：test.js 拿它们钉口径 */
"use strict";
const os = require("os");
const path = require("path");
const fs = require("fs");
const readline = require("readline");

const DIR = path.join(os.homedir(), ".zcode", "cli", "rollout");
const SESSION_RE = /^(sess_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|session_[0-9a-f]{32})$/i;
const READISH = /\b(cat|ls|grep|find|head|tail|wc|type|dir|sed -n)\b/i;
/* 「读笔记的命令」：工具调用的命令行里调 prototype-cli 的 notes（只读列出）。路径带引号（prototype-cli.js" notes）、
   省扩展名（prototype-cli notes）都算同一件事；后面的子命令必须是 notes，别的（verify、lint…）不算 */
const NOTES_READ_RE = /prototype-cli(\.js)?"?\s+notes\b/;
const COMMAND_CLIP = 200;   /* 列出的命令文本截到前 200 个字符，报告里够看就行 */

function logFile(sessionId) {
  const id = String(sessionId || "").trim();
  if (!SESSION_RE.test(id)) throw new Error("会话编号格式不对（应形如 sess_xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx）：" + id);
  const file = path.join(DIR, "model-io-" + id + ".jsonl");
  if (!fs.existsSync(file)) throw new Error("找不到这个会话的 model-io 日志：" + file);
  return file;
}

/* 一行日志 → 一条精简记录（只留评测要用的字段）。promptOf 定义在下面，调用时已经存在（函数声明会提升） */
function slim(o) {
  const r = (o && o.response) || {};
  const u = r.usage || {};
  return {
    startedAt: o.startedAt || "",
    turn: o.turnId || "",
    source: o.querySource || "",
    tools: (r.toolCalls || []).map((c) => {
      let a = c.args || c.input || c.arguments || {};
      if (typeof a === "string") { try { a = JSON.parse(a); } catch (err) { a = {}; } }
      return { 名: c.toolName || c.name || "?", 命令: typeof a.command === "string" ? a.command : "" };
    }),
    usage: {
      输入: u.inputTokens || 0,
      缓存读: u.cacheReadTokens || 0,
      缓存写: u.cacheWriteTokens || 0,
      输出: u.outputTokens || 0,
    },
    /* 第一条有正文的用户消息（运行环境会先塞一条只含 <system-reminder> 的「用户」消息，跳过它） */
    firstMessage: o.request && o.request.messages && o.request.messages.find((m) => m && m.role === "user" && promptOf(m)) || null,
  };
}

/* 逐行读日志（文件十几 MB，不整份读进内存再拆） */
async function readCalls(sessionId) {
  const out = [];
  const rl = readline.createInterface({ input: fs.createReadStream(logFile(sessionId)), crlfDelay: Infinity });
  for await (const line of rl) {
    const s = line.trim();
    if (!s) continue;
    let o;
    try { o = JSON.parse(s); } catch (err) { continue; }
    out.push(slim(o));
  }
  return out;
}

/* 用户消息 → 纯文本（消息内容可能是字符串，也可能是 [{ type: "text", text }] 这样的块） */
function messageText(m) {
  if (!m) return "";
  const c = m.content;
  if (typeof c === "string") return c;
  if (Array.isArray(c)) return c.map((b) => (b && typeof b.text === "string" ? b.text : "")).join("\n");
  return "";
}

/* 需求原文：用户这条消息里去掉运行环境塞进来的 <system-reminder>…</system-reminder>（git 状态之类）以后的部分 */
function promptOf(m) {
  return messageText(m).replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, "").trim();
}

/* 挑出要统计的那些调用：默认只算对话主轮（source 是 main_turn），可用 轮 限定到某一轮 */
function pick(calls, opts) {
  const o = opts || {};
  return calls.filter((c) => c.source === "main_turn" &&
    (!o.轮 || c.turn === o.轮) && (!o.起 || c.startedAt >= o.起) && (!o.止 || c.startedAt <= o.止));
}

/* 「读笔记的命令」：命令行里调 prototype-cli notes 的命令文本，按调用顺序，截前 200 个字符。
   只列出来给人看：次数和写法说明 agent 是怎么读笔记的，不判对错 */
function readNoteCommands(calls) {
  const out = [];
  (calls || []).forEach((c) => (c.tools || []).forEach((t) => {
    if (NOTES_READ_RE.test(t.命令 || "")) out.push(String(t.命令).slice(0, COMMAND_CLIP));
  }));
  return out;
}

async function metrics(sessionId, opts) {
  const calls = pick(await readCalls(sessionId), opts);
  const byTool = {};
  let 工具调用 = 0, 读文件和查目录 = 0;
  const token = { 输入: 0, 缓存读: 0, 缓存写: 0, 输出: 0 };
  calls.forEach((c) => {
    c.tools.forEach((t) => {
      工具调用 += 1;
      byTool[t.名] = (byTool[t.名] || 0) + 1;
      if (t.名 === "Read" || (t.名 === "Bash" && READISH.test(t.命令))) 读文件和查目录 += 1;
    });
    Object.keys(token).forEach((k) => { token[k] += c.usage[k]; });
  });
  const 读笔记的命令 = readNoteCommands(calls);
  const 轮 = Array.from(new Set(calls.map((c) => c.turn).filter(Boolean)));
  return {
    会话: String(sessionId).trim(),
    轮: 轮.join(","),
    模型调用: calls.length,
    工具调用,
    按工具: byTool,
    读文件和查目录,
    读笔记的命令: { 次数: 读笔记的命令.length, 命令: 读笔记的命令 },
    token,
    token合计: token.输入 + token.缓存写 + token.输出,
    起: calls.length ? calls[0].startedAt : "",
    止: calls.length ? calls[calls.length - 1].startedAt : "",
    口径: "模型调用 = 调模型的次数；工具调用按工具名分；token 为各次调用相加，输入含缓存命中的部分；" +
      "读笔记的命令 = 命令行里调 prototype-cli notes 的次数，命令文本截前 200 个字符，只列出不判分",
  };
}

async function firstPrompt(sessionId, turn) {
  const hit = pick(await readCalls(sessionId), { 轮: turn }).find((c) => c.firstMessage && promptOf(c.firstMessage));
  return hit ? promptOf(hit.firstMessage) : "";
}

/* 这个会话有哪些对话主轮（挑轮用）：[{ 轮, 调用, 起, 止, 第一句话 }] */
async function listTurns(sessionId) {
  const calls = pick(await readCalls(sessionId));
  const map = new Map();
  calls.forEach((c) => {
    if (!c.turn) return;
    const t = map.get(c.turn) || { 轮: c.turn, 调用: 0, 起: c.startedAt, 止: c.startedAt, 第一句话: "" };
    t.调用 += 1;
    t.止 = c.startedAt;
    if (!t.第一句话 && c.firstMessage) t.第一句话 = promptOf(c.firstMessage).slice(0, 80);
    map.set(c.turn, t);
  });
  return Array.from(map.values());
}

module.exports = { metrics, firstPrompt, listTurns, slim, pick, promptOf, readNoteCommands };
