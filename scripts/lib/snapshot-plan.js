/* 不开浏览器判断「这一轮要不要截图」（2.2）：从 页面清单.js 静态读出画布上的卡（不执行它），
   对上 快照/快照记录.json 里的指纹、密度、画质和图片文件。全都对得上就不用开浏览器。
   只在能完全确定时才说可以跳过：清单里有认不出写法的地址、没有页面索引、记录缺指纹，都按「要截」处理——
   判断错的两个方向里，多开一次浏览器只是慢，漏截才是错。
   verify 的 --json 和 render 也从这里取「画布上有哪些卡、各自的快照文件在哪」。
   用法（被 capture-snapshots.js、prototype-cli.js、render.js 调用）：
     const plan = require("./lib/snapshot-plan.js");
     plan.plan(root, index, { 密度: 2, 画质: 0.85, ext: ".webp" })   → { 可跳过, 卡片数, 待截, 认不出 }
     plan.snapshotFiles(root)                                          → { "原型/X.html": "快照/_webp/原型/X.webp", … }（只列文件还在的） */
"use strict";
const fs = require("fs");
const path = require("path");
const core = require("../legacy/lib/core.js");

/* 画布上的卡只有两种：原型页（文件:）和挂在页下面的标注（标注:），地址可带 ?参数 */
const RE_SRC = /^(原型\/[^\/\\:*?"<>|]+\.(?:html|page\.js)|标注\/[^\/\\:*?"<>|]+\.html)(?:\?[^#]*)?$/i;

function readJson(file) {
  try {
    if (!fs.existsSync(file)) return null;
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (err) { return null; }
}

/* 从 页面清单.js 里静态读出 文件: / 标注: 的值（先去掉注释，不执行脚本）。和旧版体检读清单引用是同一个正则，
   但这里保留 ?参数（状态卡「原型/X.page.js?scene=done」是独立的一张卡、独立的一份快照） */
function manifestCards(root) {
  const file = path.join(root, "页面清单.js");
  if (!fs.existsSync(file)) return { 存在: false, 卡: [], 认不出: [] };
  const blanked = core.stripJsComments(fs.readFileSync(file, "utf8"));
  const 卡 = [], 认不出 = [], seen = new Set();
  for (const hit of blanked.match(/(?:文件|标注)\s*:\s*(['"])([^'"\n]+)\1/g) || []) {
    const m = hit.match(/(文件|标注)\s*:\s*(['"])([^'"\n]+)\2/);
    const src = m[3].trim();
    if (!RE_SRC.test(src)) { 认不出.push(src); continue; }
    if (seen.has(src)) continue;
    seen.add(src);
    卡.push({ src, annot: m[1] === "标注" });
  }
  return { 存在: true, 卡, 认不出 };
}

/* 页面地址 → 快照文件（相对项目根）。规则和 capture-snapshots.js 的 snapshotPath 一致：
   只认 原型/、标注/ 两个一级目录；带参数的每套参数一张，文件名「页面名@参数」 */
function snapshotRel(src, ext) {
  if (!RE_SRC.test(src)) return null;
  const q = src.indexOf("?");
  const file = q === -1 ? src : src.slice(0, q);
  const params = q === -1 ? "" : src.slice(q + 1);
  const parts = file.split("/");
  const base = parts[1].replace(/\.(html|page\.js)$/i, "");
  if (base.indexOf("@") !== -1) return null;
  return "快照/_webp/" + parts[0] + "/" + base + (params ? "@" + params : "") + ext;
}

/* 索引里某一张卡的指纹：原型取「页面」，标注取「标注」；取不到返回 null（这一张就不跳过） */
function fingerprintOf(index, src, annot) {
  if (!index) return null;
  const filePath = src.split("?")[0];
  const section = annot ? index.标注 : index.页面;
  const item = section && section[filePath];
  return item && typeof item.指纹 === "string" && item.指纹 ? item.指纹 : null;
}

/* 这一轮要不要开浏览器。opts：{ 密度, 画质, ext }，和截图脚本当前的参数一致 */
function plan(root, index, opts) {
  const o = opts || {};
  const ext = o.ext || ".webp";
  const m = manifestCards(root);
  const records = readJson(path.join(root, "快照", "快照记录.json")) || {};
  const 待截 = [];
  if (!m.存在) return { 可跳过: false, 卡片数: 0, 待截, 认不出: [], 原因: "没有 页面清单.js" };
  for (const card of m.卡) {
    const rel = snapshotRel(card.src, ext);
    const rec = records[card.src];
    const ok = rel && rec && rec.文件 === rel && fs.existsSync(path.join(root, rel)) &&
      rec.密度 === o.密度 && (ext === ".png" || rec.画质 === o.画质) &&
      fingerprintOf(index, card.src, card.annot) && rec.指纹 === fingerprintOf(index, card.src, card.annot);
    if (!ok) 待截.push(card.src);
  }
  const 可跳过 = m.卡.length > 0 && m.认不出.length === 0 && 待截.length === 0 && !!index;
  let 原因 = "";
  if (!可跳过) {
    原因 = !index ? "没有页面索引，没法比对指纹"
      : m.认不出.length ? "清单里有认不出写法的地址：" + m.认不出.slice(0, 3).join("、")
      : !m.卡.length ? "清单里没有页面"
      : 待截.length + " 张卡的快照记录已过期或缺失";
  }
  return { 可跳过, 卡片数: m.卡.length, 待截, 认不出: m.认不出, 原因 };
}

/* 画布上的卡 → 现有的快照文件（只列文件还在的）；没有快照的卡放进 缺快照 */
function snapshotFiles(root) {
  const m = manifestCards(root);
  const records = readJson(path.join(root, "快照", "快照记录.json")) || {};
  const 文件 = {}, 缺快照 = [];
  for (const card of m.卡) {
    const rec = records[card.src];
    if (rec && rec.文件 && fs.existsSync(path.join(root, rec.文件))) 文件[card.src] = rec.文件;
    else 缺快照.push(card.src);
  }
  return { 卡片: m.卡, 文件, 缺快照, 认不出: m.认不出 };
}

module.exports = { manifestCards, snapshotRel, plan, snapshotFiles };
