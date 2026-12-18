/* notes-merge / notes-sync / site-stage 的自包含测试：node scripts/test-notes-merge.js
   不跑大回归（test-canvas / test-bridge / test-notes / test-export 都不碰）；不发真网络请求
   （地址校验的 DNS、线上取包都可注入）；临时文件放会话目录 p2-n2/tmp 下，跑完清理。
   覆盖：约定第 7 节合并表里每一种情况各至少一条、幂等、头部字段取舍、修订/修改、附件并集、
   清空后不进清单、线上地址校验（localhost/环回/私有/链路本地/保留 都拒，公网域名过）、
   端到端 pull（注入取线上包 + 夹具目录）、搭部署包（结构、排除、LF、两次一致、超限报错）、
   线上模式本地验证（模板的本地服务.js 支持 CANVAS_DATA_DIR 时用 bash 跑 start.sh，
   不支持就标「未验证」——该支持由另一块工作 N1 负责，这里不等、不改）。 */
"use strict";
const fs = require("fs");
const path = require("path");
const os = require("os");
const assert = require("assert");
const net = require("net");
const http = require("http");
const { spawn, spawnSync } = require("child_process");

const mergeLib = require("./lib/notes-merge.js");
const siteStage = require("./lib/site-stage.js");
const 补丁 = require("../assets/template/资源/页面补丁.js");
const syncCli = require("./notes-sync.js");
const notesLib = require("./lib/notes.js");
const core = require("./lib/core.js");

const 模板 = path.resolve(__dirname, "..", "assets", "template");
/* 临时目录放系统临时目录（这个脚本会随技能发到别的机器上，不写死任何人的目录） */
const TMP = path.join(os.tmpdir(), "canvas-notes-merge-test-" + process.pid);

fs.rmSync(TMP, { recursive: true, force: true });
fs.mkdirSync(TMP, { recursive: true });

/* ---------- 小工具 ---------- */

let 通过 = 0;
const 失败 = [];
const 跳过 = [];
async function 跑(名称, fn) {
  try {
    await fn();
    通过 += 1;
    console.log("通过：" + 名称);
  } catch (err) {
    失败.push(名称);
    console.log("失败：" + 名称 + "\n    " + (err && err.stack ? err.stack.split("\n").join("\n    ") : err));
  }
}
function 暂不验证(名称, 原因) {
  跳过.push(名称);
  console.log("未验证：" + 名称 + "（" + 原因 + "）");
}
function 新临时目录(名称) {
  const dir = path.join(TMP, 名称);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}
/* 结束一个子进程和它的子孙（bash start.sh 起的服务：Git Bash 里 exec node 实际是 bash 等着 node 子进程，
   只杀 bash 杀不到服务，端口和数据目录都被占着）。pid 校验成正整数才传给 taskkill——参数里只会有数字 */
function 结束进程树(proc) {
  const pid = Number(proc && proc.pid);
  if (!Number.isInteger(pid) || pid <= 0) return;
  spawnSync("taskkill", ["/pid", String(pid), "/T", "/F"], { stdio: "ignore" });
}
function 写文件(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content, "utf8");
  return file;
}
function 读文件(file) {
  return fs.readFileSync(file, "utf8");
}
/* 复制模板到临时项目：排除 out、.mimosa、.zcode-site、node_modules、启动器（*.vbs/*.bat）、点文件，
   以及模板根上自己的 页面改动.js（有人在模板上用过拼页面时才有；它的条目指向模板的示例页，不是项目的一部分） */
function 复制模板(dest) {
  fs.mkdirSync(dest, { recursive: true });
  const 排除目录 = new Set(["out", ".mimosa", ".zcode-site", "node_modules", "_同步"]);
  const walk = (src, d) => {
    for (const e of fs.readdirSync(src, { withFileTypes: true })) {
      if (e.name.startsWith(".")) continue;
      if (e.isDirectory()) {
        if (排除目录.has(e.name)) continue;
        const sub = path.join(d, e.name);
        fs.mkdirSync(sub, { recursive: true });
        walk(path.join(src, e.name), sub);
      } else if (/\.(vbs|bat)$/i.test(e.name) || (src === 模板 && e.name === "页面改动.js")) {
        continue;
      } else {
        fs.copyFileSync(path.join(src, e.name), path.join(d, e.name));
      }
    }
  };
  walk(模板, dest);
}

/* 造一篇笔记文本（默认头 + 覆盖 + 正文） */
function 笔记文本(覆盖, 正文) {
  const 头 = Object.assign({
    页面: "示例-首页", 组件: "btn-new", 名称: "示例-首页 › 新建成员按钮",
    路径: "示例-首页 › page-head › 新建成员", 位置: "1258, 96 · 134×36",
    创建: "2026-12-11 10:20", 修改: "2026-12-11 10:20", 修订: "1",
  }, 覆盖 || {});
  return mergeLib.序列化笔记(头, 正文 || "");
}
function 合并(基线, 本地, 线上, 现在) {
  return mergeLib.mergeNotes({ 基线, 本地, 线上, 现在: 现在 || "2026-12-13 12:00" });
}
function 读集合(dir) {
  const out = {};
  const walk = (d, 前) => {
    let entries;
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch (err) { return; }
    for (const e of entries) {
      if (e.name.startsWith(".") || e.name.startsWith("_")) continue;
      const rel = 前 ? 前 + "/" + e.name : e.name;
      if (e.isDirectory()) walk(path.join(d, e.name), rel);
      else out[rel] = 读文件(path.join(d, e.name));
    }
  };
  walk(dir, "");
  return out;
}

(async () => {

  /* ---------- 1. 合并引擎：约定第 7 节表里的每一种情况 ---------- */

  await 跑("表1：只有本地改过 → 用本地（不备份）", () => {
    const B = 笔记文本({}, "第一段\n\n第二段");
    const L = 笔记文本({ 修改: "2026-12-12 09:00", 修订: "2" }, "第一段-本地\n\n第二段");
    const r = 合并({ "示例-首页/btn-detail.md": B }, { "示例-首页/btn-detail.md": L }, { "示例-首页/btn-detail.md": B });
    assert.strictEqual(r.结果.get("示例-首页/btn-detail.md"), L, "应该整篇用本地");
    assert.strictEqual(r.统计.取本地, 1);
    assert.strictEqual(r.备份本地.length, 0, "结果就是本地，不需要备份");
    assert.strictEqual(r.备份线上.length, 0);
  });

  await 跑("表2：只有线上改过 → 用线上；线上新增一篇 → 拉回", () => {
    const B = 笔记文本({}, "第一段");
    const R = 笔记文本({ 修改: "2026-12-13 09:00", 修订: "2" }, "第一段-线上");
    const r1 = 合并({ "示例-首页/btn-detail.md": B }, { "示例-首页/btn-detail.md": B }, { "示例-首页/btn-detail.md": R });
    assert.strictEqual(r1.结果.get("示例-首页/btn-detail.md"), R, "本地没改，用线上");
    assert.strictEqual(r1.统计.取线上, 1);
    assert.strictEqual(r1.备份本地.length, 1, "本地旧版被线上盖掉，先备份");
    assert.strictEqual(r1.备份本地[0].文本, B);
    assert.strictEqual(r1.备份线上.length, 0, "线上没被丢弃，不进线上备份");

    const 新 = 笔记文本({ 页面: "示例-详情", 组件: "remote-new", 名称: "线上新篇" }, "线上新建的笔记");
    const r2 = 合并({}, { "示例-首页/btn-detail.md": B }, { "示例-详情/remote-new.md": 新 });
    assert.ok(r2.结果.has("示例-详情/remote-new.md"), "线上新增的要拉回本地");
    assert.strictEqual(r2.统计.取线上, 1);
  });

  await 跑("表3：两边改了不同的笔记 → 都要", () => {
    const B1 = 笔记文本({ 组件: "btn-new" }, "按钮意见");
    const B2 = 笔记文本({ 组件: "member-list", 名称: "成员列表" }, "列表意见");
    const L1 = 笔记文本({ 组件: "btn-new" }, "按钮意见-本地补");
    const R2 = 笔记文本({ 组件: "member-list", 名称: "成员列表" }, "列表意见-线上补");
    const r = 合并(
      { "示例-首页/btn-detail.md": B1, "示例-首页/member-list.md": B2 },
      { "示例-首页/btn-detail.md": L1, "示例-首页/member-list.md": B2 },
      { "示例-首页/btn-detail.md": B1, "示例-首页/member-list.md": R2 },
    );
    assert.strictEqual(r.结果.get("示例-首页/btn-detail.md"), L1, "本地改的那篇要");
    assert.strictEqual(r.结果.get("示例-首页/member-list.md"), R2, "线上改的那篇也要");
    assert.strictEqual(r.统计.取本地, 1);
    assert.strictEqual(r.统计.取线上, 1);
  });

  await 跑("表4：同一篇两边改不同段落 → 自动合到一起（修订=max+1、修改=现在）", () => {
    const B = 笔记文本({}, "第一段\n\n第二段\n\n第三段");
    const L = 笔记文本({ 修订: "2" }, "第一段-本地改\n\n第二段\n\n第三段");
    const R = 笔记文本({ 修订: "3", 修改: "2026-12-13 08:00" }, "第一段\n\n第二段\n\n第三段-线上改");
    const r = 合并({ "示例-首页/btn-detail.md": B }, { "示例-首页/btn-detail.md": L }, { "示例-首页/btn-detail.md": R });
    const body = r.结果.get("示例-首页/btn-detail.md");
    assert.ok(body.includes("第一段-本地改"), "本地的段落要留");
    assert.ok(body.includes("第三段-线上改"), "线上的段落也要");
    assert.ok(body.includes("第二段"), "没改的段落原样");
    assert.strictEqual(r.统计.自动合并, 1);
    assert.strictEqual(r.统计.冲突段, 0);
    const parsed = notesLib.parseNote(body);
    assert.strictEqual(parsed.头部.修订, "4", "修订 = max(本地2, 线上3) + 1");
    assert.strictEqual(parsed.头部.修改, "2026-12-13 12:00", "修改 = 现在（调用方传入）");
    assert.ok(r.备份本地.some((x) => x.文件 === "示例-首页/btn-detail.md"), "本地旧版进备份");
    assert.strictEqual(r.备份线上.length, 0, "自动合并没丢线上的改动，不进线上备份");
  });

  await 跑("表5：同一段两边改得不一样 → 本地为准，线上整篇进备份", () => {
    const B = 笔记文本({}, "评审结论A\n\n附注");
    const L = 笔记文本({ 修订: "2" }, "评审结论-本地版\n\n附注");
    const R = 笔记文本({ 修订: "2", 修改: "2026-12-13 08:00" }, "评审结论-线上版\n\n附注");
    const r = 合并({ "示例-首页/btn-detail.md": B }, { "示例-首页/btn-detail.md": L }, { "示例-首页/btn-detail.md": R });
    const text = r.结果.get("示例-首页/btn-detail.md");
    assert.ok(text.includes("评审结论-本地版"), "冲突段用本地");
    assert.ok(!text.includes("评审结论-线上版"), "线上版本不进结果");
    assert.strictEqual(r.统计.冲突段, 1);
    assert.strictEqual(r.统计.冲突篇, 1);
    assert.strictEqual(r.备份线上.length, 1, "线上那一版整篇进备份");
    assert.strictEqual(r.备份线上[0].文本, R, "备份的是线上原始整篇");
    assert.strictEqual(r.备份线上[0].文件, "示例-首页/btn-detail.md");
    assert.strictEqual(text, L, "结果和本地逐字一致（冲突用本地、无其他出入时不加修订）");
  });

  await 跑("表6：本地清空 + 线上修改 → 保持清空，线上版进备份", () => {
    const B = 笔记文本({}, "有内容");
    const L = 笔记文本({}, ""); /* 本地清空（正文为空 = 没有笔记，文件留着） */
    const R = 笔记文本({ 修订: "5", 修改: "2026-12-13 08:00" }, "线上还在修改");
    const r = 合并({ "示例-首页/btn-detail.md": B }, { "示例-首页/btn-detail.md": L }, { "示例-首页/btn-detail.md": R });
    const parsed = notesLib.parseNote(r.结果.get("示例-首页/btn-detail.md"));
    assert.strictEqual(parsed.正文, "", "清空的那边是本地就保持清空");
    assert.strictEqual(r.统计.冲突段, 1);
    assert.strictEqual(r.备份线上.length, 1, "被丢弃的线上修改进备份");
    assert.strictEqual(r.备份线上[0].文本, R);
  });

  await 跑("表7：本地修改 + 线上清空 → 用本地，线上清空版进备份", () => {
    const B = 笔记文本({}, "有内容");
    const L = 笔记文本({ 修订: "3" }, "本地继续修改");
    const R = 笔记文本({ 修订: "3" }, ""); /* 线上清空 */
    const r = 合并({ "示例-首页/btn-detail.md": B }, { "示例-首页/btn-detail.md": L }, { "示例-首页/btn-detail.md": R });
    const parsed = notesLib.parseNote(r.结果.get("示例-首页/btn-detail.md"));
    assert.strictEqual(parsed.正文, "本地继续修改", "以本地为准");
    assert.strictEqual(r.统计.冲突段, 1);
    assert.strictEqual(r.备份线上.length, 1, "被丢弃的线上清空版进备份");
    assert.strictEqual(r.备份线上[0].文本, R);
  });

  await 跑("两边都没改 → 不变、无备份；本地删了线上没改 → 保持删除", () => {
    const T = 笔记文本({}, "内容");
    const r = 合并({ "示例-首页/btn-detail.md": T }, { "示例-首页/btn-detail.md": T }, { "示例-首页/btn-detail.md": T });
    assert.strictEqual(r.统计.不变, 1);
    assert.strictEqual(r.备份本地.length, 0);
    assert.strictEqual(r.备份线上.length, 0);
    assert.strictEqual(r.结果.get("示例-首页/btn-detail.md"), T);

    const r2 = 合并({ "示例-首页/btn-detail.md": T }, {}, { "示例-首页/btn-detail.md": T });
    assert.ok(!r2.结果.has("示例-首页/btn-detail.md"), "本地删了、线上没改：保持删除");
    assert.strictEqual(r2.统计.备份线上, 0);

    const R改 = 笔记文本({ 修订: "2" }, "线上改了");
    const r3 = 合并({ "示例-首页/btn-detail.md": T }, {}, { "示例-首页/btn-detail.md": R改 });
    assert.strictEqual(r3.结果.get("示例-首页/btn-detail.md"), R改, "本地删了、线上改了：拉回");

    const r4 = 合并({ "示例-首页/只有基线.md": T }, {}, {});
    assert.ok(!r4.结果.has("示例-首页/只有基线.md"), "基线残留不进结果");
  });

  await 跑("同一份线上状态重复合并幂等：结果一致、不产生新备份", () => {
    const cases = [];
    cases.push([
      { "示例-首页/btn-detail.md": 笔记文本({}, "P\n\nQ") },
      { "示例-首页/btn-detail.md": 笔记文本({}, "P改-本地\n\nQ") },
      { "示例-首页/btn-detail.md": 笔记文本({}, "P改-线上\n\nQ") },
    ]);
    cases.push([
      { "示例-首页/btn-detail.md": 笔记文本({}, "第一段\n\n第二段") },
      { "示例-首页/btn-detail.md": 笔记文本({}, "第一段-本地\n\n第二段") },
      { "示例-首页/btn-detail.md": 笔记文本({}, "第一段\n\n第二段-线上") },
    ]);
    cases.push([
      {},
      { "示例-详情/local-new.md": 笔记文本({ 页面: "示例-详情", 组件: "local-new" }, "本地新增") },
      { "示例-详情/remote-new.md": 笔记文本({ 页面: "示例-详情", 组件: "remote-new" }, "线上新增") },
    ]);
    for (const [B, L, R] of cases) {
      const first = 合并(B, L, R);
      const second = 合并(R, first.结果, R);
      assert.strictEqual(second.结果.size, first.结果.size, "结果篇数一致");
      for (const [k, v] of first.结果) {
        assert.ok(second.结果.has(k), "第二次合并结果还有 " + k);
        assert.strictEqual(second.结果.get(k), v, "第二次合并的 " + k + " 和第一次逐字一致");
      }
      assert.strictEqual(second.备份本地.length, 0, "重复合并不产生本地备份");
      assert.strictEqual(second.备份线上.length, 0, "重复合并不产生线上备份");
    }
  });

  await 跑("相邻两段各改一边 → 两段都进结果、冲突段为 0（复核返修用例）", () => {
    const B = 笔记文本({}, "第一段原样\n\n第二段原样");
    const L = 笔记文本({ 修订: "2" }, "第一段本地改\n\n第二段原样");
    const R = 笔记文本({ 修订: "2", 修改: "2026-12-13 08:00" }, "第一段原样\n\n第二段线上改");
    const r = 合并({ "示例-首页/btn-detail.md": B }, { "示例-首页/btn-detail.md": L }, { "示例-首页/btn-detail.md": R });
    const parsed = notesLib.parseNote(r.结果.get("示例-首页/btn-detail.md"));
    assert.ok(parsed.正文.includes("第一段本地改"), "本地改的第一段要留");
    assert.ok(parsed.正文.includes("第二段线上改"), "线上改的第二段也要");
    assert.strictEqual(r.统计.冲突段, 0, "相邻不重叠的改动不算冲突");
    assert.strictEqual(r.备份线上.length, 0, "线上的改动合进来了，不进备份");
    assert.strictEqual(parsed.头部.修订, "3", "修订 = max(2, 2) + 1");
  });

  await 跑("内容相同的重复段让 LCS 错位 → 也必须合对，不静默丢线上改动", () => {
    const B = 笔记文本({}, "第一段\n\n第二段");
    const L = 笔记文本({}, "第一段\n\n第二段\n\n本地加的段");
    const R = 笔记文本({}, "第二段\n\n第二段"); /* 线上把第一段改成了和第二段一样 */
    const r = 合并({ "示例-首页/btn-detail.md": B }, { "示例-首页/btn-detail.md": L }, { "示例-首页/btn-detail.md": R });
    const parsed = notesLib.parseNote(r.结果.get("示例-首页/btn-detail.md"));
    assert.ok(!parsed.正文.includes("第一段"), "线上删掉的第一段不该回来");
    assert.ok(parsed.正文.includes("本地加的段"), "本地加的段要留");
    assert.strictEqual((parsed.正文.match(/第二段/g) || []).length, 2, "线上的两段第二段都在（改动合对了）");
    assert.strictEqual(r.统计.冲突段, 0);
    /* 幂等：同样这组（基线=线上）再来一次，结果不变、无新备份 */
    const r2 = 合并({ "示例-首页/btn-detail.md": R }, r.结果, { "示例-首页/btn-detail.md": R });
    assert.strictEqual(r2.结果.get("示例-首页/btn-detail.md"), r.结果.get("示例-首页/btn-detail.md"));
    assert.strictEqual(r2.备份本地.length, 0);
    assert.strictEqual(r2.备份线上.length, 0);
  });

  await 跑("基线里没有这篇 / 基线损坏 → 整篇冲突：本地为准、线上进备份", () => {
    const L = 笔记文本({}, "本地版本");
    const R = 笔记文本({ 修订: "2" }, "线上版本");
    const r1 = 合并({}, { "示例-首页/btn-detail.md": L }, { "示例-首页/btn-detail.md": R });
    assert.strictEqual(r1.结果.get("示例-首页/btn-detail.md"), L, "没有基线时结果 = 本地，不拼接");
    assert.strictEqual(r1.统计.冲突段, 1);
    assert.strictEqual(r1.备份线上.length, 1, "线上整篇进备份，不静默丢");
    assert.strictEqual(r1.备份线上[0].文本, R);
    assert.ok(!r1.结果.get("示例-首页/btn-detail.md").includes("线上版本"), "线上正文不得被接在本地正文后面");
    const r2 = 合并({ "示例-首页/btn-detail.md": "没有头部 --- 的损坏基线" }, { "示例-首页/btn-detail.md": L }, { "示例-首页/btn-detail.md": R });
    assert.strictEqual(r2.结果.get("示例-首页/btn-detail.md"), L, "基线解析失败也整篇按冲突处理");
    assert.strictEqual(r2.统计.冲突段, 1);
    assert.strictEqual(r2.备份线上.length, 1);
  });

  await 跑("段数超上限（4000）→ 整篇按冲突兜底，不去做大 LCS", () => {
    const 段s = Array.from({ length: 4001 }, (_, i) => "段" + i);
    const L段 = 段s.slice(); L段[5] = "段5-本地改";
    const R段 = 段s.slice(); R段[3000] = "段3000-线上改";
    const L = 笔记文本({}, L段.join("\n\n"));
    const R = 笔记文本({}, R段.join("\n\n"));
    const r = 合并({ "示例-首页/btn-detail.md": 笔记文本({}, 段s.join("\n\n")) }, { "示例-首页/btn-detail.md": L }, { "示例-首页/btn-detail.md": R });
    assert.strictEqual(r.结果.get("示例-首页/btn-detail.md"), L, "超限整篇用本地");
    assert.strictEqual(r.统计.冲突段, 1);
    assert.strictEqual(r.备份线上.length, 1, "线上整篇进备份");
  });

  await 跑("头部字段取舍：本地没改线上改 → 线上；本地改了 → 本地（头部冲突也计数）", () => {
    const B = 笔记文本({ 名称: "旧名", 路径: "旧路径", 位置: "1, 2 · 3×4" }, "正文");
    /* 名称/路径/位置：本地没改、线上改了 → 用线上；正文两边没动 → 无冲突 */
    const L1 = 笔记文本({ 名称: "旧名", 路径: "旧路径", 位置: "1, 2 · 3×4", 修订: "2" }, "正文");
    const R1 = 笔记文本({ 名称: "线上新名", 路径: "线上路径", 位置: "9, 9 · 9×9", 修订: "2" }, "正文");
    const r = 合并({ "示例-首页/btn-detail.md": B }, { "示例-首页/btn-detail.md": L1 }, { "示例-首页/btn-detail.md": R1 });
    const parsed = notesLib.parseNote(r.结果.get("示例-首页/btn-detail.md"));
    assert.strictEqual(parsed.头部.名称, "线上新名", "本地没改而线上改了 → 用线上的");
    assert.strictEqual(parsed.头部.路径, "线上路径");
    assert.strictEqual(parsed.头部.位置, "9, 9 · 9×9");
    assert.strictEqual(parsed.正文, "正文", "正文两边没动，原样");
    assert.strictEqual(r.统计.冲突段, 0);

    /* 位置：两边都改得不一样 → 本地为准，算一次头部冲突，线上整篇进备份 */
    const L2 = 笔记文本({ 名称: "旧名", 路径: "旧路径", 位置: "5, 6 · 7×8", 修订: "2" }, "正文");
    const R2 = 笔记文本({ 名称: "旧名", 路径: "旧路径", 位置: "10, 20 · 30×40", 修订: "2" }, "正文");
    const r2 = 合并({ "示例-首页/btn-detail.md": B }, { "示例-首页/btn-detail.md": L2 }, { "示例-首页/btn-detail.md": R2 });
    const parsed2 = notesLib.parseNote(r2.结果.get("示例-首页/btn-detail.md"));
    assert.strictEqual(parsed2.头部.位置, "5, 6 · 7×8", "头部冲突以本地为准");
    assert.strictEqual(parsed2.正文, "正文");
    assert.strictEqual(r2.统计.冲突段, 1, "头部冲突计一段");
    assert.strictEqual(r2.统计.冲突篇, 1);
    assert.strictEqual(r2.备份线上.length, 1, "线上整篇进备份");
  });

  await 跑("修订和修改：没出入就不动，有出入取 max+1 与现在", () => {
    const B = 笔记文本({}, "P\n\nQ");
    const L = 笔记文本({ 修订: "2" }, "P\n\nQ"); /* 本地只有头部变了（和基线不同 → 算改过） */
    const R = 笔记文本({ 修订: "7" }, "P\n\nQ-线上段");
    const r = 合并({ "示例-首页/btn-detail.md": B }, { "示例-首页/btn-detail.md": L }, { "示例-首页/btn-detail.md": R });
    const parsed = notesLib.parseNote(r.结果.get("示例-首页/btn-detail.md"));
    assert.strictEqual(parsed.头部.修订, "8", "修订 = max(2, 7) + 1");
    assert.strictEqual(parsed.头部.修改, "2026-12-13 12:00");

    /* 两边文本完全一样 → 不变，保持本地的修订/修改 */
    const T = 笔记文本({ 修订: "2", 修改: "2026-12-12 08:00" }, "两边改成一样\n\nQ");
    const r2 = 合并({ "示例-首页/btn-detail.md": B }, { "示例-首页/btn-detail.md": T }, { "示例-首页/btn-detail.md": T });
    assert.strictEqual(r2.统计.不变, 1);
    const parsed2 = notesLib.parseNote(r2.结果.get("示例-首页/btn-detail.md"));
    assert.strictEqual(parsed2.头部.修订, "2");
    assert.strictEqual(parsed2.头部.修改, "2026-12-12 08:00");
  });

  await 跑("附件取并集（按标识），非法条目记问题", () => {
    const 本地 = [{ 标识: "aaaaaaaaaaaaaaaa", 类型: "png" }];
    const 线上 = [
      { 标识: "aaaaaaaaaaaaaaaa", 类型: "png", 数据: "cmVtb3Rl" },
      { 标识: "BBBBBBBBBBBBBBBB", 类型: "html", 数据: "<p>片段</p>" },
      { 标识: "zzz", 类型: "png" }, /* 标识不合法 */
      { 标识: "cccccccccccccccc", 类型: "exe" }, /* 类型不合法 */
    ];
    const r = mergeLib.mergeAttachments([], 本地, 线上);
    assert.strictEqual(r.并集.length, 2, "并集按标识去重");
    assert.deepStrictEqual(r.并集.map((a) => a.标识), ["aaaaaaaaaaaaaaaa", "bbbbbbbbbbbbbbbb"]);
    assert.strictEqual(r.并集[0].数据, "cmVtb3Rl", "写盘用的数据跟着来");
    assert.strictEqual(r.问题.length, 2, "两个非法条目各记一条");
    /* 同一标识类型冲突时后到者优先（线上） */
    const r2 = mergeLib.mergeAttachments([], [{ 标识: "dddddddddddddddd", 类型: "png" }], [{ 标识: "dddddddddddddddd", 类型: "jpg" }]);
    assert.strictEqual(r2.并集[0].类型, "jpg");
  });

  await 跑("分段：空行分块、围栏代码块和表格各算一块", () => {
    const src = "第一段\n\n```js\nx = 1\n\ny = 2\n```\n\n| h1 | h2 |\n|---|---|\n| a | b |\n\n结尾段";
    assert.deepStrictEqual(mergeLib.分段(src), [
      "第一段",
      "```js\nx = 1\n\ny = 2\n```",
      "| h1 | h2 |\n|---|---|\n| a | b |",
      "结尾段",
    ]);
    /* 围栏里的空行不分段；波浪线围栏也认 */
    assert.deepStrictEqual(mergeLib.分段("~~~\na\n\nb\n~~~\n\n后"), ["~~~\na\n\nb\n~~~", "后"]);
    assert.deepStrictEqual(mergeLib.分段(""), []);
  });

  await 跑("序列化笔记：格式严格按约定第 1 节", () => {
    const t = mergeLib.序列化笔记({
      页面: "示例-首页", 组件: "btn-new", 名称: "n", 路径: "p", 位置: "1, 2 · 3×4",
      创建: "2026-12-11 10:20", 修改: "2026-12-13 11:20", 修订: "1",
    }, "正文（Markdown）");
    assert.strictEqual(t, "---\n页面: 示例-首页\n组件: btn-new\n名称: n\n路径: p\n位置: 1, 2 · 3×4\n创建: 2026-12-11 10:20\n修改: 2026-12-13 11:20\n修订: 1\n---\n\n正文（Markdown）\n");
    const empty = mergeLib.序列化笔记({ 页面: "A", 组件: "b" }, "");
    assert.strictEqual(empty, "---\n页面: A\n组件: b\n---\n\n", "正文为空 = 没有笔记，文件留着");
  });

  /* ---------- 2. 线上地址校验（DNS 可注入，不发真请求） ---------- */

  const 域名表 = {
    "example.com": "93.184.216.34",
    "path.example.com": "93.184.216.34",
    "canvas-demo.example.com": "93.184.216.34",
    "to-private.example.com": "192.168.1.5",
    "to-loopback.example.com": "127.0.0.1",
  };
  const 注入解析 = async (host) => {
    const ip = 域名表[host];
    if (!ip) throw new Error("测试里没有预备这个域名的解析：" + host);
    return [{ address: ip, family: 4 }];
  };

  await 跑("地址校验：localhost / 环回 / 私有 / 链路本地 / 保留 全拒", async () => {
    const 拒 = async (地址, 含义) => {
      await assert.rejects(
        () => syncCli.校验线上地址(地址, { 解析域名: 注入解析 }),
        (err) => { assert.ok(new RegExp(含义).test(err.message), "报错要提到「" + 含义 + "」，实际：" + err.message); return true; },
        地址 + " 应该被拒绝",
      );
    };
    await 拒("http://127.0.0.1:3000/", "环回");
    await 拒("http://localhost:8642/index.html", "本机");
    await 拒("http://192.168.1.1/", "私有");
    await 拒("http://10.0.0.1/", "私有");
    await 拒("http://172.16.0.9/", "私有");
    await 拒("http://169.254.10.10/", "链路本地");
    await 拒("http://100.64.0.1/", "保留");
    await 拒("http://0.0.0.0/", "保留");
    await 拒("ftp://example.com/", "http/https");
    await 拒("file:///D:/x/index.html", "http/https");
    await 拒("http://[::1]/", "环回");
    await 拒("http://[fd00::1]/", "私有");
    await 拒("http://[::ffff:10.0.0.1]/", "私有");
    await 拒("https://to-private.example.com/", "私有");
    await 拒("https://to-loopback.example.com/", "环回");
    await 拒("http://no-such-host.example.com/", "DNS");
  });

  await 跑("地址校验：公网域名（注入 DNS）能过，基址归一化", async () => {
    const a = await syncCli.校验线上地址("https://example.com", { 解析域名: 注入解析 });
    assert.strictEqual(a.基址, "https://example.com/");
    const b = await syncCli.校验线上地址("https://path.example.com/sub/page.html", { 解析域名: 注入解析 });
    assert.strictEqual(b.基址, "https://path.example.com/sub/", "带路径的地址保留路径前缀");
  });

  await 跑("取令牌：从注入行取，本地/线上两种注入都认，取不到返回 null", () => {
    const 本地 = "<html><head><script>window.画布本地服务 = { 令牌: \"abc123\", 心跳毫秒: 5000 };</script></head></html>";
    const 线上 = "<html><head><script>window.画布本地服务 = { 令牌: \"deadbeef01\", 心跳毫秒: 5000, 线上: true };</script></head></html>";
    assert.strictEqual(syncCli.取令牌从文本(本地), "abc123");
    assert.strictEqual(syncCli.取令牌从文本(线上), "deadbeef01");
    assert.strictEqual(syncCli.取令牌从文本("<html>没有注入</html>"), null);
  });

  await 跑("线上路径安全检查：冒号、尾点、尾空格的段都拒（Windows 特殊形式）", () => {
    const 提示 = [];
    assert.strictEqual(syncCli.合法的线上路径("示例-首页/btn-detail.md", 提示), true, "正常路径放行");
    assert.strictEqual(syncCli.合法的线上路径("示例-首页./x.md", 提示), false, "段尾带点会落成 示例-首页，要拒");
    assert.strictEqual(syncCli.合法的线上路径("示例-首页 /x.md", 提示), false, "段尾带空格要拒");
    assert.strictEqual(syncCli.合法的线上路径("示例-首页:/x.md", 提示), false, "段里带冒号要拒");
    assert.strictEqual(syncCli.合法的线上路径("示例-首页/x.md ", 提示), false, "文件名尾带空格要拒");
    assert.strictEqual(syncCli.合法的线上路径("../x.md", 提示), false, ".. 要拒");
    assert.strictEqual(syncCli.合法的线上路径("_同步/x.md", 提示), false, "_ 开头要拒");
    assert.strictEqual(提示.length, 6, "每条拒绝都记了提示");
  });

  await 跑("取文本：固定连校验过的 IP 发请求（本机回环上起真服务验证请求路径）", async () => {
    const seen = [];
    const srv = http.createServer((req, res) => {
      seen.push({ url: req.url, host: req.headers.host });
      res.end("回环服务内容");
    });
    await new Promise((resolve) => srv.listen(0, "127.0.0.1", resolve));
    try {
      const port = srv.address().port;
      const base = {
        协议: "http", 主机: "127.0.0.1", 端口: port, 主机头: "127.0.0.1:" + port,
        地址: "127.0.0.1", 地址族: 4, 路径前缀: "/", 基址: "http://127.0.0.1:" + port + "/",
      };
      const r = await syncCli.取文本(base, "x.txt");
      assert.strictEqual(r.状态, 200);
      assert.strictEqual(r.文本, "回环服务内容");
      const sub = await syncCli.取文本(Object.assign({}, base, { 路径前缀: "/sub/", 基址: base.基址 + "sub/" }), "api/notes/export");
      assert.strictEqual(sub.状态, 200);
      assert.deepStrictEqual(seen, [
        { url: "/x.txt", host: "127.0.0.1:" + port },
        { url: "/sub/api/notes/export", host: "127.0.0.1:" + port },
      ], "请求路径带路径前缀、Host 头用原主机名");
    } finally {
      await new Promise((resolve) => srv.close(resolve));
    }
  });

  await 跑("剥离注入：把服务端烙进页面响应的画布配置行、服务客户端脚本行和 og/twitter 预览 meta 剥回原文", () => {
    const 原文 = "<!DOCTYPE html>\n<html><head><title>页</title></head><body><p>正文</p></body></html>";
    const 注入后 = "<!DOCTYPE html>\n<html><head><script>window.画布本地服务 = { 令牌: \"ab12cd34\", 心跳毫秒: 5000, 线上: true };</script>"
      + "<script src=\"/资源/服务客户端.js\"></script>"
      + "<meta property=\"og:type\" content=\"website\"><meta property=\"og:url\" content=\"https://x.zai.site/原型/页.html\">"
      + "<meta name=\"twitter:card\" content=\"summary_large_image\">"
      + "<title>页</title></head><body><p>正文</p></body></html>";
    assert.strictEqual(syncCli.剥离注入(注入后), 原文);
    /* 平台的 og meta 单独出现也剥（带 sec-fetch-dest: empty 也拦不住的那类） */
    assert.strictEqual(syncCli.剥离注入(原文 + "<meta property=\"og:title\" content=\"页\">"), 原文);
    /* 自写内容不动：普通 meta、普通脚本 */
    assert.strictEqual(
      syncCli.剥离注入("<meta name=\"description\" content=\"自写描述\"><script>var a = 1;</script>" + 原文),
      "<meta name=\"description\" content=\"自写描述\"><script>var a = 1;</script>" + 原文,
    );
  });

  await 跑("取线上站点文件：每个请求带 sec-fetch-dest: empty；HTML 剥掉服务端注入再进合并", async () => {
    const 看到 = [];
    const 注入后 = "<html><head><script>window.画布本地服务 = { 令牌: \"ab12cd34\", 心跳毫秒: 5000, 线上: true };</script>"
      + "<script src=\"/资源/服务客户端.js\"></script><meta property=\"og:title\" content=\"页\"><title>页</title></head><body></body></html>";
    const 取文本注入 = async (base, rel, 头) => {
      const 名 = decodeURI(rel);                 /* 取文本 收到的是 encodeURI 过的相对路径 */
      看到.push([名, 头 && 头["sec-fetch-dest"]]);
      if (名 === "页面清单.js") return { 状态: 200, 文本: "清单原文" };
      if (名 === "页面改动.js") return { 状态: 404, 文本: "" };
      if (名 === "页面索引.js") return { 状态: 200, 文本: "window.页面索引 = {\n  页面: {\n    \"原型/页.html\": {\n      名称: \"页\",\n    },\n  },\n};\n" };
      if (名 === "原型/页.html") return { 状态: 200, 文本: 注入后 };
      return { 状态: 404, 文本: "" };
    };
    const m = await syncCli.取线上站点文件("https://canvas-demo.example.com/", { 解析域名: 注入解析, 取文本: 取文本注入 });
    assert.strictEqual(m.get("原型/页.html"), "<html><head><title>页</title></head><body></body></html>", "HTML 剥回原文");
    assert.strictEqual(m.get("页面清单.js"), "清单原文");
    assert.strictEqual(m.has("页面改动.js"), false, "404 当线上没有");
    assert.ok(看到.length === 4 && 看到.every(([, d]) => d === "empty"), "四个请求都带 sec-fetch-dest: empty：" + JSON.stringify(看到));
  });

  await 跑("取线上包：首页没有注入 = 非画布站点、导出接口 404 = 接口没开（都带标记，deploy 据此跳过拉取）；令牌对不上时重取一次首页", async () => {
    const 站 = "https://canvas-demo.example.com/";
    const 首页带 = (t) => "<html><head><script>window.画布本地服务 = { 令牌: \"" + t + "\", 心跳毫秒: 5000, 线上: true };</script></head></html>";
    const 包 = { ok: true, 笔记: [{ 文件: "a/b.md", 文本: "x" }], 附件: [] };
    const 抓错 = (p) => p.then(() => null, (e) => e);
    const 无注入 = await 抓错(syncCli.取线上包(站, { 解析域名: 注入解析, 取文本: async () => ({ 状态: 200, 文本: "<html><head></head></html>" }) }));
    assert.ok(无注入 && 无注入.非画布站点 === true && !无注入.接口没开, "首页拿得到但没有注入 → 非画布站点");
    const 没开 = await 抓错(syncCli.取线上包(站, {
      解析域名: 注入解析,
      取文本: async (b, rel) => (rel === "index.html" ? { 状态: 200, 文本: 首页带("a".repeat(32)) } : { 状态: 404, 文本: "" }),
    }));
    assert.ok(没开 && 没开.接口没开 === true && !没开.非画布站点, "有注入、导出 404 → 接口没开");
    const 对不上 = await 抓错(syncCli.取线上包(站, {
      解析域名: 注入解析,
      取文本: async (b, rel) => (rel === "index.html" ? { 状态: 200, 文本: 首页带("a".repeat(32)) } : { 状态: 403, 文本: "" }),
    }));
    assert.ok(对不上 && !对不上.非画布站点 && !对不上.接口没开 && /403/.test(对不上.message), "令牌一直对不上：不带标记（deploy 要中止，由人确认）");
    /* 首页每次给不同令牌（线上一时间多个实例）：第一次导出 403，重取首页换令牌后成功 */
    let 首页次数 = 0;
    const 甲 = "a".repeat(32), 乙 = "b".repeat(32);
    const 多实例 = await syncCli.取线上包(站, {
      解析域名: 注入解析,
      取文本: async (b, rel, 头) => {
        if (rel === "index.html") { 首页次数 += 1; return { 状态: 200, 文本: 首页带(首页次数 === 1 ? 甲 : 乙) }; }
        return 头["x-canvas-token"] === 乙 ? { 状态: 200, 文本: JSON.stringify(包) } : { 状态: 403, 文本: "" };
      },
    });
    assert.deepStrictEqual([多实例.令牌, 多实例.笔记.length, 首页次数], [乙, 1, 2], "重取一次、用新令牌拿到包");
  });

  /* ---------- 3. 部署参数与确认（不跑真的部署子进程） ---------- */

  await 跑("准备部署参数：首次加 --new --name --prefix，重部署不加", () => {
    const args1 = syncCli.准备部署参数({ 已关联: false, 项目根: "D:\\xmgl\\demo-app", stage: "D:\\xmgl\\demo-app\\.zcode-site\\stage" });
    assert.deepStrictEqual(args1, ["deploy", "D:\\xmgl\\demo-app\\.zcode-site\\stage", "--new", "--name", "demo-app", "--prefix", "demo-app"]);
    const args2 = syncCli.准备部署参数({ 已关联: true, 项目根: "D:\\xmgl\\demo-app", stage: "S" });
    assert.deepStrictEqual(args2, ["deploy", "S"], "已关联的重部署不传 --new/--name/--prefix");
    const args3 = syncCli.准备部署参数({ 已关联: false, 项目根: "D:\\xmgl\\我的 原型！！", stage: "S", 名称: "画布原型", 前缀: "canvas-demo" });
    assert.deepStrictEqual(args3, ["deploy", "S", "--new", "--name", "画布原型", "--prefix", "canvas-demo"]);
  });

  await 跑("派生前缀：小写、非法字符换 -、掐 30、太短不给", () => {
    assert.strictEqual(syncCli.派生前缀("demo-app"), "demo-app");
    assert.strictEqual(syncCli.派生前缀("Demo App!!"), "demo-app");
    assert.strictEqual(syncCli.派生前缀("我的原型"), null, "中文全被换掉，派不出来");
    assert.strictEqual(syncCli.派生前缀("ab"), null);
    assert.strictEqual(syncCli.派生前缀("abcdefghijklmnopqrstuvwxyz0123456789"), "abcdefghijklmnopqrstuvwxyz0123", "掐到 30");
  });

  await 跑("找部署CLI：ZCODE_SITE_CLI 优先（缺失报错）；版本比较正确", () => {
    const dummy = 写文件(path.join(新临时目录("cli"), "zcode-site.mjs"), "// 假的 CLI，测试用");
    assert.strictEqual(syncCli.找部署CLI({ ZCODE_SITE_CLI: dummy }), dummy);
    assert.throws(() => syncCli.找部署CLI({ ZCODE_SITE_CLI: path.join(TMP, "不存在的", "zcode-site.mjs") }), /不存在/);
    const found = syncCli.找部署CLI({});
    assert.ok(found === null || fs.existsSync(found), "无环境变量时要么 null、要么指向真实存在的文件");
    assert.strictEqual(syncCli.版本较新("0.5.10", "0.5.9"), 1);
    assert.strictEqual(syncCli.版本较新("0.4.2", "0.5.0"), -1);
    assert.strictEqual(syncCli.版本较新("1.0", "1.0.0"), 0);
    /* 0.5.1 起插件把 CLI 挪到 skills/site-deploy/scripts/：两处都认、版本高的优先，不能悄悄用回旧版 */
    const 根 = 新临时目录("zcode-site-cache");
    const 旧 = 写文件(path.join(根, "0.5.0", "scripts", "zcode-site.mjs"), "// 0.5.0");
    const 新 = 写文件(path.join(根, "0.5.1", "skills", "site-deploy", "scripts", "zcode-site.mjs"), "// 0.5.1");
    assert.strictEqual(syncCli.找部署CLI({}, 根), 新, "两个版本都装了：用 0.5.1 的（新位置）");
    fs.rmSync(path.join(根, "0.5.1"), { recursive: true, force: true });
    assert.strictEqual(syncCli.找部署CLI({}, 根), 旧, "只装了旧版：旧位置");
    assert.strictEqual(syncCli.找部署CLI({}, path.join(根, "没有这个目录")), null, "插件没装：null");
  });

  await 跑("部署：线上不是画布服务（首页没有注入）或导出接口没开 → 说明原因、自动跳过拉取继续部署；别的拉取失败照旧中止", async () => {
    const 项目 = 新临时目录("deploy-nopull");
    复制模板(项目);
    const 假CLI = 写文件(path.join(新临时目录("deploy-cli2"), "zcode-site.mjs"), "// 假 CLI");
    写文件(path.join(项目, ".zcode-site.json"), JSON.stringify({ siteId: "123" }, null, 2) + "\n");
    写文件(syncCli.地址文件路径(项目), JSON.stringify({ 站点: "https://canvas-demo.example.com/" }) + "\n");
    let 上传次数 = 0;
    const 基本依赖 = {
      取线上站点文件: async () => new Map(),
      环境: { ZCODE_SITE_CLI: 假CLI },
      现在: new Date(2026, 11, 13, 12, 0, 0),
      解析域名: 注入解析,
      确认: async () => true,
      运行: async () => { 上传次数 += 1; return { 退出码: 0, 地址: "https://canvas-demo.example.com/" }; },
    };
    const 日志 = [];
    const 带 = (原因) => Object.assign({}, 基本依赖, { 取线上包: async () => { const e = new Error("线上首页里没有注入的配置。"); e[原因] = true; throw e; }, 输出: (m) => 日志.push(m) });
    const r1 = await syncCli.执行部署(项目, { yes: true }, 带("非画布站点"));
    assert.strictEqual(r1.退出码, 0, "非画布站点：跳过拉取、照常部署");
    assert.strictEqual(上传次数, 1);
    assert.ok(日志.some((l) => l.indexOf("跳过拉取") !== -1), "日志说明了为什么跳过：" + 日志.join(" / "));
    日志.length = 0;
    const r2 = await syncCli.执行部署(项目, { yes: true }, 带("接口没开"));
    assert.strictEqual(r2.退出码, 0, "导出接口没开：跳过拉取、照常部署");
    assert.strictEqual(上传次数, 2);
    const 中止 = await syncCli.执行部署(项目, { yes: true }, Object.assign({}, 基本依赖, { 取线上包: async () => { throw new Error("GET index.html 返回 502"); } }))
      .then(() => null, (e) => e);
    assert.ok(中止 && /已中止部署/.test(中止.message), "别的拉取失败：中止，提示怎么办");
    assert.strictEqual(上传次数, 2, "中止的那次没有走到上传");
    /* 注入了 依赖.运行（不真上传）时不做线上自检——不然测试会去解析假域名、白等 30 秒 */
    assert.ok(!日志.some((l) => l.indexOf("线上自检") !== -1), "测试注入运行时不做自检");
  });

  await 跑("线上自检：新实例没起来（502）时每 2 秒再试，通了报篇数和附件数", async () => {
    let 次 = 0;
    const 包 = { ok: true, 笔记: [{ 文件: "a/b.md", 文本: "x" }, { 文件: "a/c.md", 文本: "y" }], 附件: [{ 标识: "ab", 类型: "png" }] };
    const 取文本注入 = async (b, rel) => {
      if (rel === "index.html") {
        次 += 1;
        if (次 <= 2) return { 状态: 502, 文本: "" };
        return { 状态: 200, 文本: "<script>window.画布本地服务 = { 令牌: \"abc\", 心跳毫秒: 5000, 线上: true };</script>" };
      }
      return { 状态: 200, 文本: JSON.stringify(包) };
    };
    const v = await syncCli.验证线上("https://canvas-demo.example.com/", { 解析域名: 注入解析, 取文本: 取文本注入 });
    assert.deepStrictEqual([v.ok, v.篇数, v.附件数, 次], [true, 2, 1, 3], "两次 502 之后第三次通");
    assert.ok(v.秒 >= 3, "等了两轮（约 4 秒）：" + v.秒);
  });

  await 跑("令牌：线上模式落在数据目录的 .服务令牌 里、再取不变；指定 CANVAS_TOKEN 用指定的；本地模式每次随机、不落盘；写不进去退回临时令牌", () => {
    const svc = require("../assets/template/资源/本地服务.js");
    const 目录 = 新临时目录("token");
    const a = svc.取或建令牌(目录, {});
    const b = svc.取或建令牌(目录, {});            /* 相当于服务重启后再取一次 */
    assert.deepStrictEqual(
      [a.已持久, /^[0-9a-f]{32}$/.test(a.令牌), a.令牌 === b.令牌, b.已持久, fs.readFileSync(path.join(目录, ".服务令牌"), "utf8").trim() === a.令牌],
      [true, true, true, true, true],
      "线上：第一次生成并写进数据目录，之后每次取到同一个",
    );
    assert.strictEqual(svc.取或建令牌(目录, { CANVAS_TOKEN: "AB12CD34EF567890AB12CD34EF567890" }).令牌, "ab12cd34ef567890ab12cd34ef567890", "环境变量指定了就用指定的");
    assert.strictEqual(svc.取或建令牌(目录, { CANVAS_TOKEN: "太短" }).令牌, a.令牌, "指定的不合格（不是 32–128 位十六进制）当没指定");
    const 坏 = 写文件(path.join(目录, ".坏令牌"), "不是令牌");
    assert.strictEqual(svc.读令牌文件(目录), a.令牌, "读令牌文件只认 .服务令牌");
    const c = svc.取或建令牌("", {});
    const d = svc.取或建令牌("", {});
    assert.deepStrictEqual([c.已持久, c.令牌 !== d.令牌], [false, true], "本地模式：每次随机、不落盘");
    const 堵 = 写文件(path.join(新临时目录("token-block"), "是个文件"), "x");   /* 数据目录位置被一个文件占着：建不出目录 */
    const e = svc.取或建令牌(堵, {});
    assert.deepStrictEqual([e.已持久, /^[0-9a-f]{32}$/.test(e.令牌)], [false, true], "写不进去：临时令牌，不抛错");
    void 坏;
  });

  await 跑("确认上传：注入的回答 y/yes/是 才算确认", async () => {
    assert.strictEqual(await syncCli.确认上传("确认？", { 询问: async () => "y" }), true);
    assert.strictEqual(await syncCli.确认上传("确认？", { 询问: async () => "YES" }), true);
    assert.strictEqual(await syncCli.确认上传("确认？", { 询问: async () => "是" }), true);
    assert.strictEqual(await syncCli.确认上传("确认？", { 询问: async () => "n" }), false);
    assert.strictEqual(await syncCli.确认上传("确认？", { 询问: async () => "" }), false);
  });

  /* ---------- 4. 端到端 pull：临时项目 + 夹具线上包（网络层注入） ---------- */

  await 跑("端到端 pull：合并、备份、写回、清单、基线；再拉一次幂等", async () => {
    const 项目 = 新临时目录("e2e-pull");
    复制模板(项目);

    /* 本地状态：btn-new 本地追加一段；shell 本地改第一段；页面 本地改列表里一句；
       done-dialog 本地清空；extra-note 本地改；新增 local-new（本地新增） */
    const 原文 = 读集合(path.join(项目, "笔记"));
    写文件(path.join(项目, "笔记", "示例-首页", "btn-detail.md"), 原文["示例-首页/btn-detail.md"].replace(/\n$/, "") + "\n- 本地新增意见：按钮文案再确认一遍。\n");
    写文件(path.join(项目, "笔记", "示例-首页", "shell.md"), 原文["示例-首页/shell.md"].replace("外壳（x-shell）评审意见：", "外壳（x-shell）评审意见（本地版）："));
    写文件(path.join(项目, "笔记", "示例-首页", "页面.md"), 原文["示例-首页/页面.md"].replace("共用卡片、笔记", "共用卡片、笔记（本地复核过）"));
    const done头 = notesLib.parseNote(原文["示例-详情/页面.md"]).头部;
    写文件(path.join(项目, "笔记", "示例-详情", "页面.md"), mergeLib.序列化笔记(done头, ""));
    写文件(path.join(项目, "笔记", "示例-详情", "extra-note.md"), 笔记文本({ 页面: "示例-详情", 组件: "extra-note", 名称: "示例-详情 › 附加", 修订: "2", 修改: "2026-12-12 09:00" }, "附加意见-本地改"));
    写文件(path.join(项目, "笔记", "示例-详情", "local-new.md"), 笔记文本({ 页面: "示例-详情", 组件: "local-new", 名称: "本地新篇" }, "本地新建的笔记"));
    /* 本地已有的附件（线上重传也不覆盖） */
    写文件(path.join(项目, "笔记", "_附件", "aaaaaaaaaaaaaaaa.png"), "本地PNG字节");

    /* 基线 = 模板原始的 6 篇（上一次已知的线上状态；local-new 无基线） */
    for (const rel of ["示例-首页/btn-detail.md", "示例-首页/member-list.md", "示例-首页/shell.md", "示例-首页/页面.md", "示例-详情/页面.md"]) {
      写文件(path.join(项目, "笔记", "_同步", "基线", rel.split("/").join(path.sep)), 原文[rel]);
    }
    写文件(path.join(项目, "笔记", "_同步", "基线", "示例-详情", "extra-note.md"), 笔记文本({ 页面: "示例-详情", 组件: "extra-note", 名称: "示例-详情 › 附加" }, "附加意见第一版"));

    /* 夹具线上包：夹具目录里放 index.html（注入令牌）和 export.json，注入的取线上包从那里读 */
    const 夹具 = 新临时目录("e2e-fixture");
    写文件(path.join(夹具, "index.html"), "<!doctype html><head><title>夹具</title><script>window.画布本地服务 = { 令牌: \"fixture-token-not-real\", 心跳毫秒: 5000, 线上: true };</script></head><body></body>");
    const 线上改文本 = (rel, 改) => {
      const parsed = notesLib.parseNote(原文[rel]);
      return mergeLib.序列化笔记(Object.assign({}, parsed.头部, 改.头 || {}), 改.正文(parsed.正文));
    };
    const member线上 = 线上改文本("示例-首页/member-list.md", { 正文: (t) => t.replace(/\n$/, "") + "\n\n- 线上新增意见：列表空态加一句说明。\n" });
    const shell线上 = 线上改文本("示例-首页/shell.md", { 正文: (t) => t.replace("外壳（x-shell）评审意见：", "外壳（x-shell）评审意见（线上版）：") });
    const 页面线上 = 线上改文本("示例-首页/页面.md", { 头: { 修订: "3" }, 正文: (t) => t.replace(/\n$/, "") + "\n\n- 线上补充：缩放到 25% 也点得到角标。\n" });
    const done线上 = 线上改文本("示例-详情/页面.md", { 头: { 修订: "3", 修改: "2026-12-13 08:00" }, 正文: () => "线上还在改这篇" });
    const export包 = {
      ok: true,
      笔记: [
        { 文件: "示例-首页/btn-detail.md", 文本: 原文["示例-首页/btn-detail.md"] }, /* 线上没动这篇 */
        { 文件: "示例-首页/member-list.md", 文本: member线上 },
        { 文件: "示例-首页/shell.md", 文本: shell线上 },
        { 文件: "示例-首页/页面.md", 文本: 页面线上 },
        { 文件: "示例-详情/页面.md", 文本: done线上 },
        { 文件: "示例-详情/extra-note.md", 文本: 笔记文本({ 页面: "示例-详情", 组件: "extra-note", 名称: "示例-详情 › 附加", 修订: "3", 修改: "2026-12-13 08:00" }, "") }, /* 线上清空（头部字段完整保留） */
        { 文件: "示例-详情/remote-new.md", 文本: 笔记文本({ 页面: "示例-详情", 组件: "remote-new", 名称: "线上新篇", 修订: "1" }, "线上新建的笔记") },
      ],
      附件: [
        { 标识: "aaaaaaaaaaaaaaaa", 类型: "png", 数据: Buffer.from("线上PNG新字节").toString("base64") },
        { 标识: "bbbbbbbbbbbbbbbb", 类型: "html", 数据: Buffer.from("<p>片段</p>").toString("base64") },
      ],
    };
    写文件(path.join(夹具, "export.json"), JSON.stringify(export包, null, 2));

    const 取线上包依赖 = {
      解析域名: async () => [{ address: "93.184.216.34", family: 4 }], /* 测试不发真 DNS 请求 */
    };
    const 取线上包注入 = async (站点地址, 依赖) => {
      /* 模拟默认实现的流程：校验地址 → 首页取令牌 → 取导出包（全从夹具目录读，不发请求） */
      const base = await syncCli.校验线上地址(站点地址, 依赖);
      assert.strictEqual(base.基址, "https://canvas-demo.example.com/", "站点地址先过校验");
      const html = 读文件(path.join(夹具, "index.html"));
      const token = syncCli.取令牌从文本(html);
      assert.ok(token, "夹具首页里要有注入行");
      const 包 = JSON.parse(读文件(path.join(夹具, "export.json")));
      assert.ok(包.ok, "导出包拿到了（令牌只用来判断，不打印）");
      return 包;
    };
    const 现在1 = new Date(2026, 11, 13, 12, 0, 0);
    const r1 = await syncCli.执行拉取(项目, "https://canvas-demo.example.com/", { 取线上包: 取线上包注入, 取线上站点文件: async () => new Map(), 现在: 现在1, 解析域名: 取线上包依赖.解析域名 });

    /* —— 合并结果 —— */
    const 读笔记 = (rel) => 读文件(path.join(项目, "笔记", rel.split("/").join(path.sep)));
    assert.ok(读笔记("示例-首页/btn-detail.md").includes("本地新增意见"), "只有本地改 → 保留本地");
    assert.strictEqual(读笔记("示例-首页/member-list.md"), member线上, "只有线上改 → 用线上");
    const shell后 = 读笔记("示例-首页/shell.md");
    assert.ok(shell后.includes("（本地版）："), "冲突篇以本地为准");
    assert.ok(!shell后.includes("（线上版）"), "线上冲突版不进结果");
    const 页面后 = notesLib.parseNote(读笔记("示例-首页/页面.md"));
    assert.ok(页面后.正文.includes("本地复核过"), "本地改的段在");
    assert.ok(页面后.正文.includes("线上补充"), "不同段落自动合并：线上的段进来了");
    assert.strictEqual(页面后.头部.修订, "4", "合并有出入 → 修订 = max(2,3)+1");
    assert.strictEqual(页面后.头部.修改, "2026-12-13 12:00");
    assert.strictEqual(notesLib.parseNote(读笔记("示例-详情/页面.md")).正文, "", "本地清空 + 线上修改 → 保持清空");
    assert.strictEqual(notesLib.parseNote(读笔记("示例-详情/extra-note.md")).正文, "附加意见-本地改", "本地修改 + 线上清空 → 用本地");
    assert.ok(fs.existsSync(path.join(项目, "笔记", "示例-详情", "remote-new.md")), "线上新增一篇 → 拉回");
    assert.ok(fs.existsSync(path.join(项目, "笔记", "示例-详情", "local-new.md")), "本地新增一篇 → 保留");
    assert.strictEqual(r1.统计.冲突段, 3, "shell / done-dialog / extra-note 各冲突一段");
    assert.strictEqual(r1.统计.冲突篇, 3);

    /* —— 备份 —— */
    assert.ok(r1.备份目录, "有要备份的版本");
    const 备份根 = r1.备份目录;
    assert.ok(fs.existsSync(path.join(备份根, "线上", "示例-首页", "shell.md")), "线上冲突版进备份/线上");
    assert.strictEqual(读文件(path.join(备份根, "线上", "示例-首页", "shell.md")), shell线上, "备份的是线上原始整篇");
    assert.ok(fs.existsSync(path.join(备份根, "线上", "示例-详情", "页面.md")), "被丢弃的线上修改进备份");
    assert.ok(fs.existsSync(path.join(备份根, "线上", "示例-详情", "extra-note.md")), "被丢弃的线上清空版进备份");
    const 本地备份 = 读集合(path.join(备份根, "本地"));
    assert.ok("示例-首页/member-list.md" in 本地备份, "被线上盖掉的本地版进备份/本地");
    assert.ok("示例-首页/页面.md" in 本地备份, "被合并盖掉的本地版进备份/本地");
    assert.ok(!("示例-首页/btn-detail.md" in 本地备份), "结果=本地的篇不备份");
    assert.strictEqual(Object.keys(本地备份).length, 2, "备份/本地 恰好两篇（member-list、页面）");

    /* —— 附件并集 —— */
    assert.strictEqual(读文件(path.join(项目, "笔记", "_附件", "aaaaaaaaaaaaaaaa.png")), "本地PNG字节", "本地已有的附件不覆盖");
    assert.strictEqual(读文件(path.join(项目, "笔记", "_附件", "bbbbbbbbbbbbbbbb.html")), "<p>片段</p>", "本地缺的附件用线上数据补");

    /* —— 清单 —— */
    const 清单源 = 读文件(path.join(项目, "笔记", "笔记清单.js"));
    const window对象 = {};
    new Function("window", 清单源 + "\nreturn window.画布笔记清单;")(window对象);
    const 清单对象 = window对象.画布笔记清单;
    const B页 = 清单对象.页面["示例-详情"] || [];
    const 文件s = B页.map((e) => e.文件);
    assert.ok(文件s.includes("笔记/示例-详情/remote-new.md"), "清单里有线上新增的篇");
    assert.ok(文件s.includes("笔记/示例-详情/local-new.md"), "清单里有本地新增的篇");
    assert.ok(!文件s.includes("笔记/示例-详情/页面.md"), "正文清空后不进清单");
    assert.ok(!/\r/.test(清单源), "清单是 LF");

    /* —— 基线 = 这次拉到的线上状态 —— */
    assert.strictEqual(读文件(path.join(项目, "笔记", "_同步", "基线", "示例-首页", "member-list.md")), member线上);
    assert.ok(fs.existsSync(path.join(项目, "笔记", "_同步", "基线", "示例-详情", "remote-new.md")), "基线含线上新增");

    /* —— 再拉一次：幂等 —— */
    const 快照1 = 读集合(path.join(项目, "笔记"));
    const 现在2 = new Date(2026, 11, 13, 12, 1, 0);
    const r2 = await syncCli.执行拉取(项目, "https://canvas-demo.example.com/", { 取线上包: 取线上包注入, 取线上站点文件: async () => new Map(), 现在: 现在2, 解析域名: 取线上包依赖.解析域名 });
    assert.strictEqual(r2.统计.备份线上, 0, "重复合并不产生线上备份");
    assert.strictEqual(r2.统计.备份本地, 0, "重复合并不产生本地备份");
    assert.strictEqual(r2.备份目录, null, "没有备份就不建目录");
    const 备份dirs = fs.readdirSync(path.join(项目, "笔记", "_同步", "备份"));
    assert.strictEqual(备份dirs.length, 1, "备份目录只有一个（重复合并不新建）");
    const 快照2 = 读集合(path.join(项目, "笔记"));
    assert.deepStrictEqual(快照2, 快照1, "第二次拉取后所有笔记逐字不变");
    assert.strictEqual(r2.清单写了, false, "清单内容没变，未重写");
  });

  /* ---------- 5. 搭部署包 ---------- */

  await 跑("部署包：结构正确、排除生效、start.sh 是 LF、两次构建一致", () => {
    const 项目 = 新临时目录("stage-build");
    复制模板(项目);
    /* 造该排除的东西 */
    写文件(path.join(项目, "笔记", "_同步", "基线", "示例-首页", "btn-detail.md"), "基线内容");
    写文件(path.join(项目, "笔记", "_同步", "备份", "20260101-000000", "本地", "x.md"), "备份内容");
    写文件(path.join(项目, "原型", "junk.vbs"), "x");
    写文件(path.join(项目, "junk.bat"), "x");
    写文件(path.join(项目, ".mimosa", "m.js"), "x");
    写文件(path.join(项目, ".zcode-site", "old.txt"), "旧产物");
    写文件(path.join(项目, "笔记", "_附件", "cccccccccccccccc.png"), "附件要带上");
    写文件(path.join(项目, "原型", ".git", "config"), "[core]");
    写文件(path.join(项目, "资源", ".vscode", "settings.json"), "{}");

    const st = siteStage.buildStage(项目);
    const stage = st.stage;
    assert.ok(fs.existsSync(path.join(stage, "start.sh")), "根下有 start.sh");
    const startSh = 读文件(path.join(stage, "start.sh"));
    assert.ok(!startSh.includes("\r"), "start.sh 是 LF 行尾");
    for (const must of ["cd \"$(dirname \"${BASH_SOURCE[0]}\")\"", "export PORT=", "export DATA_DIR=", "CANVAS_DATA_DIR=\"$DATA_DIR/canvas\"", "mkdir -p \"$DATA_DIR\"", "exec node \"site/资源/本地服务.js\""]) {
      assert.ok(startSh.includes(must), "start.sh 里要有：" + must);
    }
    for (const f of ["site/index.html", "site/页面索引.js", "site/页面清单.js", "site/原型", "site/标注", "site/资源", "site/快照", "site/资源/本地服务.js", "site/笔记/示例-首页/btn-detail.md", "site/笔记/_附件/cccccccccccccccc.png"]) {
      assert.ok(fs.existsSync(path.join(stage, ...f.split("/"))), "stage 里要有 " + f);
    }
    const all = st.清单.join("\n");
    assert.ok(!all.includes("_同步"), "不带 _同步/");
    assert.ok(!all.includes("out/"), "不带 out/");
    assert.ok(!/\.vbs$/i.test(all) && !/\.bat$/i.test(all), "不带启动器（*.vbs、*.bat）");
    assert.ok(!all.includes(".mimosa"), "不带 .mimosa/");
    assert.ok(!all.includes(".zcode-site"), "stage 里不带 .zcode-site");
    assert.ok(!fs.existsSync(path.join(stage, "site", "原型", ".git")), "点目录（原型\\.git）不进 stage");
    assert.ok(!fs.existsSync(path.join(stage, "site", "资源", ".vscode")), "点目录（资源\\.vscode）不进 stage");
    assert.ok(!all.split("\n").some((s) => s.split("/").some((seg) => seg.startsWith("."))), "不带点文件/点目录");

    /* 两次构建结果一致 */
    const 清单1 = st.清单.slice();
    const 内容1 = {};
    for (const rel of 清单1) 内容1[rel] = fs.readFileSync(path.join(stage, rel.split("/").join(path.sep)));
    const st2 = siteStage.buildStage(项目);
    assert.deepStrictEqual(st2.清单, 清单1, "两次构建文件清单一致");
    for (const rel of 清单1) {
      assert.ok(内容1[rel].equals(fs.readFileSync(path.join(stage, rel.split("/").join(path.sep)))), "两次构建内容一致：" + rel);
    }
    assert.ok(st.文件数 > 10 && st.最大深度 <= 32 && st.总字节 > 0, "统计合理：文件 " + st.文件数 + "、深度 " + st.最大深度);
  });

  await 跑("部署包：超限要报错并说明是哪一项、超了多少", () => {
    const 项目1 = 新临时目录("stage-limit-size");
    复制模板(项目1);
    fs.writeFileSync(path.join(项目1, "原型", "big.bin"), Buffer.alloc(25 * 1024 * 1024 + 1, 7));
    assert.throws(() => siteStage.buildStage(项目1), (err) => /单文件/.test(err.message) && /25 MB/.test(err.message), "超单文件 25 MB 要报错");
    const 项目2 = 新临时目录("stage-limit-depth");
    复制模板(项目2);
    let deep = path.join(项目2, "原型");
    for (let i = 0; i < 34; i += 1) deep = path.join(deep, "层" + i);
    fs.mkdirSync(deep, { recursive: true });
    写文件(path.join(deep, "x.md"), "深");
    assert.throws(() => siteStage.buildStage(项目2), (err) => /深度/.test(err.message), "超深度 32 要报错");
  });

  await 跑("备份目录：同一秒的第二次拉取用带序号的新目录，不互相覆盖", async () => {
    const 项目 = 新临时目录("backup-suffix");
    复制模板(项目);
    const 原文 = 读集合(path.join(项目, "笔记"));
    for (const rel of ["示例-首页/btn-detail.md", "示例-首页/member-list.md"]) {
      写文件(path.join(项目, "笔记", "_同步", "基线", rel.split("/").join(path.sep)), 原文[rel]);
    }
    const 改 = (rel, 追加) => {
      const parsed = notesLib.parseNote(原文[rel]);
      return mergeLib.序列化笔记(parsed.头部, parsed.正文.replace(/\n$/, "") + "\n\n" + 追加 + "\n");
    };
    const 当前导出 = { ok: true, 笔记: [{ 文件: "示例-首页/member-list.md", 文本: 改("示例-首页/member-list.md", "线上第一轮意见") }], 附件: [] };
    const 取线上包注入 = async () => 当前导出;
    const 同一刻 = new Date(2026, 11, 13, 12, 0, 0);
    const 戳 = mergeLib.formatStamp(同一刻);
    const r1 = await syncCli.执行拉取(项目, "https://canvas-demo.example.com/", { 取线上包: 取线上包注入, 现在: 同一刻, 解析域名: async () => [{ address: "93.184.216.34", family: 4 }], 取线上站点文件: async () => new Map() });
    assert.ok(r1.备份目录 && path.basename(r1.备份目录) === 戳, "第一次备份用时间戳目录");
    /* 同一秒再拉一轮（线上内容又变了 → 本地旧版又要备份） */
    当前导出.笔记 = [{ 文件: "示例-首页/member-list.md", 文本: 改("示例-首页/member-list.md", "线上第二轮意见") }];
    const r2 = await syncCli.执行拉取(项目, "https://canvas-demo.example.com/", { 取线上包: 取线上包注入, 现在: 同一刻, 解析域名: async () => [{ address: "93.184.216.34", family: 4 }], 取线上站点文件: async () => new Map() });
    assert.strictEqual(path.basename(r2.备份目录), 戳 + "-2", "同秒第二次备份加序号 -2");
    assert.deepStrictEqual(fs.readdirSync(path.join(项目, "笔记", "_同步", "备份")).sort(), [戳, 戳 + "-2"].sort());
    assert.ok(读文件(path.join(r1.备份目录, "本地", "示例-首页", "member-list.md")).includes("线上第一轮意见") === false, "第一轮备份的是第一轮线上版盖掉前的本地");
    assert.ok(读文件(path.join(r2.备份目录, "本地", "示例-首页", "member-list.md")).includes("线上第一轮意见"), "第二轮备份的是第一轮线上版（被第二轮盖掉）");
  });

  /* ---------- 4.5 站点文件（清单 / 声明页）的三方与白名单（2.0 新增） ---------- */

  await 跑("站点三方：线上没改保留本地；本地没改快进；两边都改冲突备份；线上新建拉回", () => {
    const M = (o) => new Map(Object.entries(o));
    const 基 = M({ "页面清单.js": "C0", "原型/页A.page.js": "A0", "原型/页B.page.js": "B0" });
    const 本 = M({ "页面清单.js": "C0", "原型/页A.page.js": "A1", "原型/页B.page.js": "B1" });
    const 线 = M({ "页面清单.js": "C1", "原型/页A.page.js": "A0", "原型/页B.page.js": "B2" });
    const r = syncCli.站点三方(基, 本, 线);
    assert.strictEqual(r.统计.取线上, 1, "清单本地没改 → 快进取线上");
    assert.strictEqual(r.统计.冲突, 1, "页B 两边都改 → 冲突");
    assert.deepStrictEqual([...r.应用.keys()], ["页面清单.js"], "快进的文件进应用集");
    assert.deepStrictEqual(r.备份线上.map((x) => x.文件), ["原型/页B.page.js"], "冲突的线上版进备份列表");
    const r2 = syncCli.站点三方(M({ "页面清单.js": "A" }), M({}), M({ "页面清单.js": "B", "原型/线上新.page.js": "新页" }));
    assert.strictEqual(r2.统计.取线上, 2, "本地清单没了 + 线上新建页 → 都取线上");
    const r3 = syncCli.站点三方(M({ "页面清单.js": "A" }), M({ "页面清单.js": "A" }), M({}));
    assert.strictEqual(r3.统计.线上缺失, 1, "线上拿不到的文件记缺失");
    const r4 = syncCli.站点三方(M({ "原型/首页.page.js": "基" }), M({ "原型/首页.page.js": "本地改" }), M({ "原型/首页.page.js": "基" }));
    assert.strictEqual(r4.统计.不变, 1, "线上没改、只有本地改 → 不变（保留本地）");
  });

  await 跑("合法站点路径：白名单、逃逸、Windows 保留名与危险段", () => {
    assert.strictEqual(syncCli.合法站点路径("页面清单.js"), true);
    assert.strictEqual(syncCli.合法站点路径("页面改动.js"), true, "改动日志是站点文件");
    assert.strictEqual(syncCli.合法站点路径("原型/示例-首页.page.js"), true);
    assert.strictEqual(syncCli.合法站点路径("原型/示例-首页.html"), true, "2.3 起页面是 HTML，也进站点文件");
    assert.strictEqual(syncCli.合法站点路径("原型/../x.html"), false, "HTML 的 .. 也要拒");
    assert.strictEqual(syncCli.合法站点路径("页面索引.js"), false, "索引是生成物，不进站点文件");
    assert.strictEqual(syncCli.合法站点路径("原型/../x.page.js"), false, ".. 要拒");
    assert.strictEqual(syncCli.合法站点路径("原型/_同步.page.js"), false, "_ 开头要拒");
    assert.strictEqual(syncCli.合法站点路径("原型/.hidden.page.js"), false, ". 开头要拒");
    assert.strictEqual(syncCli.合法站点路径("原型/名字.page.js.txt"), false, "后缀不对要拒");
    assert.strictEqual(syncCli.合法站点路径("原型/带:号.page.js"), false, "冒号要拒");
    assert.strictEqual(syncCli.合法站点路径("原型/x.page.js "), false, "尾空格要拒");
    assert.strictEqual(syncCli.合法站点路径("原型/con.page.js"), false, "保留名要拒");
    assert.strictEqual(syncCli.合法站点路径("标注/x.html"), false, "标注页不进站点文件");
    assert.strictEqual(syncCli.合法站点路径("资源/x.html"), false, "资源里的 HTML 不进站点文件");
  });

  await 跑("索引页面列表：取「页面」区里登记的 HTML 页和声明页键（不执行任何代码）", () => {
    const 文本 = 'window.页面索引 = {\n  生成时间: "T",\n  页面: {\n    "原型/示例-详情.html": { 名称: "示例-详情", 宽: 1, 高: 1 },\n    "原型/示例-首页.page.js": { 名称: "示例-首页", 宽: 1440, 高: 900 },\n  },\n  标注: {\n    "标注/示例-首页-标注.html": { 指纹: "x" },\n  },\n};';
    assert.deepStrictEqual(syncCli.索引页面列表(文本), ["原型/示例-详情.html", "原型/示例-首页.page.js"], "HTML 页和声明页都进站点同步，标注不进");
    assert.deepStrictEqual(syncCli.索引页面列表("这不是索引"), [], "解析失败返回空");
  });

  await 跑("页面改动日志三方合并：按条合（文件 + 标识 + 字段 + 段 是身份，编号不算），完事重新编号", () => {
    const 条 = (编号, 标识, 字段, 新值, 状态) => ({ 编号, 文件: "原型/首页.html", 标识, 标签: "x-card", 行: 14, 字段, 原值: "", 新值, 时间: "2026-12-17 10:00", 次数: 1, 状态: 状态 || "生效" });
    const 日志 = (list) => 补丁.日志文本({ 改动: list });
    const 基线 = 日志([
      条(1, "data-note:a", "属性:title", "基线"),        /* 本地改了、线上没动 */
      条(2, "data-note:b", "属性:title", "基线"),        /* 线上放弃了、本地没动 */
      条(3, "data-note:c", "属性:title", "基线"),        /* 两边都改了 */
      条(4, "data-note:d", "属性:title", "基线"),        /* 本地改回原值 = 删条、线上没动 */
      条(5, "data-note:e", "属性:title", "基线"),        /* 线上改回原值 = 删条、本地没动 */
    ]);
    const 本地 = 日志([
      条(1, "data-note:a", "属性:title", "本地改"),
      条(2, "data-note:b", "属性:title", "基线"),
      条(3, "data-note:c", "属性:title", "两边都改·本地"),
      条(7, "data-note:新", "样式类", "本地新加"),
    ]);
    const 线上 = 日志([
      条(1, "data-note:a", "属性:title", "基线"),
      条(2, "data-note:b", "属性:title", "基线", "已放弃"),
      条(3, "data-note:c", "属性:title", "两边都改·线上"),
      条(5, "data-note:e", "属性:title", "基线"),
      条(6, "data-note:线上", "文本", "线上新加"),
    ]);
    const r = syncCli.合并改动日志(本地, 线上, 基线);
    assert.deepStrictEqual(r.统计, { 取线上: 2, 本地为准: 1, 合计: 5 }, "线上放弃 1 条 + 线上新增 1 条取线上；两边都改 1 条以本地为准；共 5 条");
    const 合 = 补丁.读日志(r.文本).改动;
    assert.deepStrictEqual(合.map((e) => [e.标识, e.新值, e.状态]), [
      ["data-note:a", "本地改", "生效"],
      ["data-note:b", "基线", "已放弃"],
      ["data-note:c", "两边都改·本地", "生效"],
      ["data-note:新", "本地新加", "生效"],
      ["data-note:线上", "线上新加", "生效"],
    ], "本地的条在前、线上新增的排后面；删掉的条（本地改回原值 / 线上改回原值）两边都没了");
    assert.deepStrictEqual(合.map((e) => e.编号), [1, 2, 3, 4, 5], "合完按顺序重新编号");
    assert.ok(r.文本.indexOf("--drop") !== -1 && r.文本.indexOf("window.页面改动 = {") !== -1, "合出来还是日志文件的格式（带文件头注释）");
    const 同 = syncCli.合并改动日志(日志([条(1, "data-note:a", "属性:title", "x")]), 日志([条(9, "data-note:a", "属性:title", "x")]), undefined);
    assert.deepStrictEqual(同.统计, { 取线上: 0, 本地为准: 0, 合计: 1 }, "没有基线、两边内容一样：什么都不算变");
    assert.strictEqual(syncCli.合并改动日志(本地, "不是日志", 基线), null, "有一边读不出来就返回 null（按整份文件走普通三方）");
    const 段不同 = syncCli.合并改动日志(日志([条(1, "data-note:a", "文本", "甲")]), 日志([条(1, "data-note:a", "文本", "甲")].map((e) => Object.assign(e, { 段: 1 }))), undefined);
    assert.strictEqual(段不同.统计.合计, 2, "同一个元素的同名字段、不同文本段是两条");
  });

  await 跑("端到端 pull（站点文件）：冲突以本地为准并备份、线上新建快进落盘、改动日志按条合、基线记录、跑同步索引", async () => {
    const 项目 = 新临时目录("site-sync-e2e");
    复制模板(项目);
    /* 2.3 起模板的页面是 HTML（HTML 页和存量的 .page.js 都进站点文件）：补一页存量的 .page.js 并登记，两种都在 */
    写文件(path.join(项目, "原型", "旧声明页.page.js"), '/* 存量项目的声明页 */\nwindow.画布页面 = { 名称: "旧声明页", 尺寸: "800x600", 根: { 标签: "div", 文本: "存量声明页" } };\n');
    写文件(path.join(项目, "页面清单.js"), 读文件(path.join(项目, "页面清单.js"))
      .replace("{ 文件: '原型/示例-详情.html', 名称: '示例 · 详情（自定义组件）' },", "{ 文件: '原型/示例-详情.html', 名称: '示例 · 详情（自定义组件）' },\n        { 文件: '原型/旧声明页.page.js', 名称: '旧声明页' },"));
    /* 改动日志：部署时的基线里两条；之后本地把 #2 又改了一次，线上把 #1 放弃了、还多了一条线上的 */
    const 条 = (编号, 标识, 新值, 状态) => ({ 编号, 文件: "原型/示例-首页.html", 标识, 标签: "x-card", 行: 14, 字段: "样式类", 原值: "", 新值, 时间: "2026-12-17 10:00", 次数: 1, 状态: 状态 || "生效" });
    const 日志基线 = 补丁.日志文本({ 改动: [条(1, "data-note:shell", "a"), 条(2, "data-note:content", "b")] });
    写文件(path.join(项目, "页面改动.js"), 日志基线);
    const 本地站点集合 = syncCli.读站点集合(项目);
    assert.ok(本地站点集合.has("页面清单.js") && 本地站点集合.has("原型/旧声明页.page.js"), "读站点集合：清单 + 声明页都收到");
    assert.ok(本地站点集合.has("原型/示例-首页.html") && 本地站点集合.has("页面改动.js"), "读站点集合：HTML 页和改动日志也收到");
    assert.ok(!本地站点集合.has("页面索引.js") && !本地站点集合.has("标注/示例-首页-标注.html"), "索引、标注不进站点文件");
    const 基线目录 = path.join(项目, "笔记", "_同步", "基线-站点");
    for (const [rel, text] of 本地站点集合) 写文件(path.join(基线目录, rel.split("/").join(path.sep)), text);
    const 首页基线 = 本地站点集合.get("原型/示例-首页.html");
    const 清单文本 = 读文件(path.join(项目, "页面清单.js"));
    const 本地清单 = 清单文本.replace("'2.0 原型画布'", "'本地改名'");
    写文件(path.join(项目, "页面清单.js"), 本地清单);
    const 日志本地 = 补丁.日志文本({ 改动: [条(1, "data-note:shell", "a"), Object.assign(条(2, "data-note:content", "b2"), { 次数: 2 })] });
    写文件(path.join(项目, "页面改动.js"), 日志本地);
    const 清单线上 = 清单文本.replace("'2.0 原型画布'", "'线上改名'");
    const 线上新页文本 = "/* 线上拼页面新建的页 */\nwindow.画布页面 = { 名称: \"线上新页\", 尺寸: \"800x600\", 根: { 标签: \"div\", 文本: \"线上拼出来的\" } };";
    const 线上HTML文本 = "<!DOCTYPE html>\n<html data-zcode-design data-page-name=\"线上页\" data-page-size=\"1440x900\">\n<body>\n<p data-note=\"p\">线上拼出来的 HTML 页</p>\n</body>\n</html>\n";
    const 日志线上 = 补丁.日志文本({ 改动: [条(1, "data-note:shell", "a", "已放弃"), 条(2, "data-note:content", "b"),
      { 编号: 3, 文件: "原型/线上页.html", 标识: "data-note:p", 标签: "p", 行: 4, 字段: "文本", 段: 0, 原值: "", 新值: "线上改的字", 时间: "2026-12-17 10:05", 次数: 1, 状态: "生效" }] });
    const 线上站点包 = new Map([
      ["页面清单.js", 清单线上],
      ["原型/线上新页.page.js", 线上新页文本],
      ["原型/线上页.html", 线上HTML文本],
      ["页面改动.js", 日志线上],
    ]);
    const 现在 = new Date(2026, 11, 13, 12, 0, 0);
    const r1 = await syncCli.执行拉取(项目, "https://canvas-demo.example.com/", {
      取线上包: async () => ({ ok: true, 笔记: [], 附件: [] }),
      取线上站点文件: async () => 线上站点包,
      现在,
    });
    assert.ok(r1.站点统计, "有站点统计");
    assert.strictEqual(r1.站点统计.取线上, 2, "线上新建页（声明页 + HTML 页）快进落盘");
    assert.strictEqual(r1.站点统计.冲突, 1, "清单两边都改 → 冲突（本地为准）");
    assert.strictEqual(r1.站点统计.线上缺失, 3, "线上没有的两个 HTML 示例页和旧声明页记缺失，本地的不动");
    assert.ok(fs.existsSync(path.join(项目, "原型", "线上新页.page.js")), "线上新建的声明页写进项目");
    assert.strictEqual(读文件(path.join(项目, "原型", "线上页.html")), 线上HTML文本, "线上新建的 HTML 页写进项目");
    assert.strictEqual(读文件(path.join(项目, "原型", "示例-首页.html")), 首页基线, "线上缺失的 HTML 页保持本地版");
    assert.strictEqual(读文件(path.join(项目, "页面清单.js")), 本地清单, "冲突时本地清单保持本地版");
    const 戳 = mergeLib.formatStamp(现在);
    assert.ok(fs.existsSync(path.join(项目, "笔记", "_同步", "备份", 戳, "站点", "页面清单.js")), "冲突的线上清单备份到 备份/<戳>/站点/");
    assert.ok(!fs.existsSync(path.join(项目, "笔记", "_同步", "备份", 戳, "站点", "页面改动.js")), "改动日志是按条合的，不算冲突、不备份");
    const 合 = 补丁.读日志(读文件(path.join(项目, "页面改动.js"))).改动;
    assert.deepStrictEqual(合.map((e) => [e.编号, e.标识, e.文件, e.新值, e.状态]), [
      [1, "data-note:shell", "原型/示例-首页.html", "a", "已放弃"],
      [2, "data-note:content", "原型/示例-首页.html", "b2", "生效"],
      [3, "data-note:p", "原型/线上页.html", "线上改的字", "生效"],
    ], "改动日志落盘的是按条合并的结果：线上放弃的那条跟着放弃、本地改的那条保留、线上新增的排在后面，重新编号");
    assert.deepStrictEqual(r1.站点统计.改动日志, { 取线上: 2, 本地为准: 0, 合计: 3 }, "站点统计里带改动日志的合并统计");
    assert.strictEqual(r1.站点统计.同步索引, true, "快进后自动重跑同步索引");
    assert.ok(fs.existsSync(path.join(项目, "页面索引.js")), "同步索引没把索引弄丢");
    /* 基线记录回环：更新站点基线 → 读站点集合(基线-站点) 与现场一致 */
    const n = syncCli.更新站点基线(项目);
    assert.ok(n >= 2, "基线记录了清单 + 页面");
    const 基线复读 = syncCli.读站点集合(path.join(项目, "笔记", "_同步", "基线-站点"));
    assert.strictEqual(基线复读.get("页面清单.js"), 本地清单, "基线里的清单 = 现场版本");
    assert.strictEqual(基线复读.get("页面改动.js"), 读文件(path.join(项目, "页面改动.js")), "基线里的改动日志 = 合并后的版本");
  });

  await 跑("部署：成功后把线上地址记进 .zcode-site/站点地址.json，自动拉取优先读它", async () => {
    const 项目 = 新临时目录("deploy-record");
    复制模板(项目);
    /* 假 CLI（不真的跑）+ 已关联标记 */
    const 假CLI = 写文件(path.join(新临时目录("deploy-cli"), "zcode-site.mjs"), "// 假 CLI");
    写文件(path.join(项目, ".zcode-site.json"), JSON.stringify({ siteId: "123", domainLabel: "demo-abcd" }, null, 2) + "\n");
    /* 夹具线上包 = 本地全部笔记（拉取无变化，不产生备份） */
    const 本地笔记 = 读集合(path.join(项目, "笔记"));
    const 夹具包 = {
      ok: true,
      笔记: Object.entries(本地笔记).filter(([rel]) => rel.endsWith(".md")).map(([rel, 文本]) => ({ 文件: rel, 文本 })),
      附件: [],
    };
    let 收到的地址 = null;
    const 取线上包注入 = async (站点地址) => { 收到的地址 = 站点地址; return 夹具包; };
    const 依赖 = {
      取线上站点文件: async () => new Map(),
      环境: { ZCODE_SITE_CLI: 假CLI },
      取线上包: 取线上包注入,
      现在: new Date(2026, 11, 13, 12, 0, 0),
      解析域名: async () => [{ address: "93.184.216.34", family: 4 }],
      确认: async () => true,
      运行: async () => ({ 退出码: 0, 地址: "https://canvas-demo.example.com/" }),
    };
    /* 第一轮：--skip-pull 直接部署，成功后记录地址 */
    const r1 = await syncCli.执行部署(项目, { yes: true, skipPull: true }, 依赖);
    assert.strictEqual(r1.退出码, 0);
    assert.strictEqual(syncCli.读已记地址(项目), "https://canvas-demo.example.com/", "部署成功后地址记进自记文件");
    assert.ok(fs.existsSync(syncCli.地址文件路径(项目)));
    /* 第二轮：不带 --skip-pull，自动拉取应优先读自记文件里记录的地址 */
    收到的地址 = null;
    const r2 = await syncCli.执行部署(项目, { yes: true }, 依赖);
    assert.strictEqual(r2.退出码, 0);
    assert.strictEqual(收到的地址, "https://canvas-demo.example.com/", "自动拉取用的是自记文件里的地址");
    /* 记录文件的健壮性：内容坏了读不出地址（返回 null，不抛错） */
    写文件(syncCli.地址文件路径(项目), "不是 JSON");
    assert.strictEqual(syncCli.读已记地址(项目), null);
  });

  /* ---------- 6. 线上模式本地验证（模板的本地服务支持 CANVAS_DATA_DIR 才做） ---------- */

  const 服务源 = core.readText(path.join(模板, "资源", "本地服务.js")) || "";
  const 支持线上模式 = 服务源.includes("CANVAS_DATA_DIR") && 服务源.includes("process.env.PORT");
  const 名称6 = "线上模式本地验证：bash start.sh 起服务，GET / 回 200";

  if (!支持线上模式) {
    暂不验证(名称6, "assets/template/资源/本地服务.js 还不支持 CANVAS_DATA_DIR / $PORT（由另一块工作 N1 负责加），不等、不改服务");
  } else {
    const 项目 = 新临时目录("stage-run");
    复制模板(项目);
    const st = siteStage.buildStage(项目);
    const server = net.createServer();
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = server.address().port;
    server.close();
    const dataDir = path.join(项目, ".zcode-site", "data-test");
    const child = spawn("bash", ["start.sh"], {
      cwd: st.stage,
      env: Object.assign({}, process.env, { PORT: String(port), DATA_DIR: dataDir, CANVAS_HOST: "127.0.0.1" }),
      stdio: ["ignore", "pipe", "pipe"],
    });
    let 输出 = "";
    child.stdout.on("data", (d) => { 输出 += d; });
    child.stderr.on("data", (d) => { 输出 += d; });
    const 起 = Date.now();
    let 状态 = 0;
    while (Date.now() - 起 < 20000) {
      try {
        const res = await fetch("http://127.0.0.1:" + port + "/", { signal: AbortSignal.timeout(2000) });
        状态 = res.status;
        if (res.status < 500) break;
      } catch (err) { /* 还没起来，接着等 */ }
      await new Promise((resolve) => setTimeout(resolve, 400));
    }
    try {
      if (状态 === 200) {
        通过 += 1;
        console.log("通过：" + 名称6 + "（GET / → 200，约 " + Math.round((Date.now() - 起) / 100) / 10 + " 秒起来）");
        /* 2.3：线上拼页面保存 → 页面、改动日志、页面索引（带改动数）都落在数据目录覆盖层，站点里的原件不动；
           改回原值 → 日志清空、索引里的「改动」段去掉。取页面要带 sec-fetch-dest: empty（浏览器 fetch 的样子），否则按顶层文档注入脚本 */
        const 名称6b = "线上模式：拼页面保存落覆盖层（页面 / 改动日志 / 索引改动数），改回原值清掉，站点原件不动";
        try {
          const 线上 = "http://127.0.0.1:" + port;
          const 页 = "原型/示例-首页.html";
          const 首页 = await (await fetch(线上 + "/index.html")).text();
          const 令牌 = (首页.match(/令牌: "([0-9a-f]+)"/) || [])[1];
          const 原文 = await (await fetch(线上 + "/" + encodeURI(页), { headers: { "sec-fetch-dest": "empty" } })).text();
          const 覆盖 = path.join(dataDir, "canvas");   /* start.sh：CANVAS_DATA_DIR=$DATA_DIR/canvas */
          const 原件 = path.join(st.stage, "site", 页.split("/").join(path.sep));
          const 找头 = (n) => { if (!n) return null; if (n.标签 === "x-page-head") return n; for (const c of n.子级 || []) { const r = 找头(c); if (r) return r; } return null; };
          const 头 = 找头(补丁.建模(原文, {}).def.根);
          const 存 = async (文, 原值, 值) => {
            const r = await fetch(线上 + "/api/canvas/save-page", {
              method: "POST", headers: { "Content-Type": "application/json", "x-canvas-token": 令牌 },
              body: JSON.stringify({ 文件: 页, 原文: 文, 改动: [{ 类型: "属性", 元素: 头.源, 名: "title", 原值, 值 }] }),
            });
            return { 状态: r.status, 体: await r.json() };
          };
          const s1 = await 存(原文, 头.属性.title, "线上改的标题");
          const 页1 = fs.readFileSync(path.join(覆盖, "原型", "示例-首页.html"), "utf8");
          const 日志1文本 = fs.readFileSync(path.join(覆盖, "页面改动.js"), "utf8");
          const 日志1 = 补丁.读日志(日志1文本);
          const 索引1 = fs.readFileSync(path.join(覆盖, "页面索引.js"), "utf8");
          const 线上日志 = await (await fetch(线上 + "/" + encodeURI("页面改动.js"))).text();
          const s2 = await 存(页1, "线上改的标题", 头.属性.title);
          const 日志2 = 补丁.读日志(fs.readFileSync(path.join(覆盖, "页面改动.js"), "utf8"));
          const 索引2 = fs.readFileSync(path.join(覆盖, "页面索引.js"), "utf8");
          const 分项 = {
            令牌: !!令牌, 头: !!头, s1: s1.状态, s1ok: !!(s1.体 && s1.体.ok), 页1: 页1.includes('title="线上改的标题"'),
            日志1: 日志1 && 日志1.改动.length, 字段: 日志1 && 日志1.改动[0] && 日志1.改动[0].字段, 段: 索引1.indexOf("\n  改动: {\n"), 行: 索引1.indexOf('    "' + 页 + '": 1,'),
            线上日志: 线上日志 === 日志1文本, s2: s2.状态, s2ok: !!(s2.体 && s2.体.ok),
            日志2: 日志2 && 日志2.改动.length, 段2: 索引2.indexOf("改动: {"), 页还原: fs.readFileSync(path.join(覆盖, "原型", "示例-首页.html"), "utf8") === 原文,
            原件: fs.existsSync(原件) && fs.readFileSync(原件, "utf8") === 原文,
          };
          const 好 = Object.keys(分项).every((k) => 分项[k] === true || 分项[k] === 200 || (k === "字段" && 分项[k] === "属性:title") ||
            (k === "日志1" && 分项[k] === 1) || (k === "日志2" && 分项[k] === 0) || ((k === "段" || k === "行") && 分项[k] !== -1) || k === "段2" && 分项[k] === -1);
          if (好) {
            通过 += 1;
            console.log("通过：" + 名称6b);
          } else {
            失败.push(名称6b);
            console.log("失败：" + 名称6b + "\n    " + JSON.stringify(分项) + "\n    索引1 末尾：" + JSON.stringify(索引1.slice(-120)) + "\n    线上日志开头：" + JSON.stringify(线上日志.slice(0, 60)));
          }
        } catch (err) {
          失败.push(名称6b);
          console.log("失败：" + 名称6b + "\n    " + (err && err.stack ? err.stack : err));
        }
        /* 2.3.3：令牌续期的接口（取用规则——落在数据目录、重启不变——在上面「令牌」那条里进程内测过，
           这里在真服务上验）。令牌是服务进程启动时定的，以前每次启动随机生成：云端实例被回收后重新拉起、
           重新部署都会换令牌，重启前打开的页面里注入的令牌就作废了，保存一律 403、页面显示「保存失败」。
           现在：注入的令牌就是数据目录里那一份；GET /api/canvas-token 给当前令牌；别的实例重写过令牌
           文件时跟上（带新文件令牌的请求放行） */
        const 名称6c = "线上模式：注入的令牌 = 数据目录里的 .服务令牌；GET /api/canvas-token 给当前令牌；令牌文件被重写后跟上";
        try {
          const 线上 = "http://127.0.0.1:" + port;
          const 覆盖 = path.join(dataDir, "canvas");
          const 文件 = path.join(覆盖, ".服务令牌");
          const 首页 = await (await fetch(线上 + "/index.html")).text();
          const 第一 = (首页.match(/令牌: "([0-9a-f]+)"/) || [])[1];
          const 接口 = await (await fetch(线上 + "/api/canvas-token")).json();
          const 文件第一 = fs.existsSync(文件) ? fs.readFileSync(文件, "utf8").trim() : "";
          const 带令牌 = await fetch(线上 + "/api/notes/export", { headers: { "x-canvas-token": String(第一) } });
          const 错令牌 = await fetch(线上 + "/api/notes/export", { headers: { "x-canvas-token": "0".repeat(32) } });
          const 方法不对 = await fetch(线上 + "/api/canvas-token", { method: "POST", body: "" });
          /* 模拟另一个实例重写了令牌文件：带新文件令牌的请求要放行、接口给新的 */
          const 手改 = "ab12cd34ef567890ab12cd34ef567890";
          fs.writeFileSync(文件, 手改 + "\n");
          const 跟上 = await fetch(线上 + "/api/notes/export", { headers: { "x-canvas-token": 手改 } });
          const 接口2 = await (await fetch(线上 + "/api/canvas-token")).json();
          const 分项 = {
            第一: /^[0-9a-f]{32}$/.test(String(第一)), 文件: 文件第一 === 第一,
            接口: !!(接口 && 接口.ok === true && 接口.令牌 === 第一), 带令牌: 带令牌.status,
            错令牌: 错令牌.status, 方法: 方法不对.status, 跟上: 跟上.status, 接口2: !!(接口2 && 接口2.令牌 === 手改),
          };
          const 好 = Object.keys(分项).every((k) => 分项[k] === true || ((k === "带令牌" || k === "跟上") && 分项[k] === 200)
            || (k === "错令牌" && 分项[k] === 403) || (k === "方法" && 分项[k] === 405));
          if (好) {
            通过 += 1;
            console.log("通过：" + 名称6c);
          } else {
            失败.push(名称6c);
            let 目录 = "读不到";
            try { 目录 = fs.readdirSync(覆盖).join(", "); } catch (err) { /* 没建出来 */ }
            console.log("失败：" + 名称6c + "\n    " + JSON.stringify(分项) + "\n    数据目录里的文件：" + 目录 + "\n    服务输出末尾：" + JSON.stringify(输出.slice(-400)));
          }
        } catch (err) {
          失败.push(名称6c);
          console.log("失败：" + 名称6c + "\n    " + (err && err.stack ? err.stack : err));
        }
      } else {
        失败.push(名称6);
        console.log("失败：" + 名称6 + "\n    GET / 状态码 " + 状态 + "；服务输出：\n" + 输出.split("\n").map((l) => "    " + l).join("\n"));
      }
    } finally {
      结束进程树(child);
    }
  }

  /* ---------- 汇总 ---------- */

  console.log("\n共 " + (通过 + 失败.length + 跳过.length) + " 项：通过 " + 通过 + "、失败 " + 失败.length + (跳过.length ? "、未验证 " + 跳过.length + "（" + 跳过.join("；") + "）" : ""));
  fs.rmSync(TMP, { recursive: true, force: true });
  process.exitCode = 失败.length ? 1 : 0;

})().catch((err) => {
  console.error("测试框架自身出错：" + (err && err.stack ? err.stack : err));
  fs.rmSync(TMP, { recursive: true, force: true });
  process.exitCode = 1;
});
