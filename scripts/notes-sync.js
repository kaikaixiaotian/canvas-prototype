/* 笔记同步命令行：拉取线上笔记并按「以本地为准」合并（pull），以及「先拉取合并 → 搭部署包 →
   部署到 ZCode Sites」（deploy）。合并引擎在 scripts/lib/notes-merge.js，部署包在
   scripts/lib/site-stage.js，笔记文件的解析和清单生成复用 scripts/lib/notes.js（和
   sync-index.js 同一份实现）。合并规则见 scripts/lib/notes-merge.js 文件头；笔记文件格式见模板 资源/笔记库.js 文件头。

   用法：
     node scripts/notes-sync.js pull <项目目录> --site <线上地址> [--yes]
       取线上包（GET <站点>/index.html 取注入的令牌 → GET /api/notes/export）
       → 三方合并（基线 = 笔记/_同步/基线/，上一次已知的线上状态）
       → 备份（笔记/_同步/备份/<YYYYMMDD-HHmmss>/本地\线上/，只备份会被盖掉或丢弃的版本）
       → 写回 笔记/ → 重新生成 笔记/笔记清单.js → 基线更新成这次拉到的线上状态。
       → 站点文件（页面清单 / 页面 / 页面改动.js）按部署基线比对拉回：本地没改才应用；两边都改了以本地为准、
         线上版备份到 备份/<戳>/站点/，应用了快进文件后自动重跑同步索引。页面改动.js 按条合并（两边各自记的改动并起来）。
       拉不到、令牌取不到、线上地址不对：明确报错、非零退出，本地一个字节都不动。
     node scripts/notes-sync.js deploy <项目目录> [--name <显示名>] [--prefix <域名前缀>]
                                       [--site <线上地址>] [--yes] [--skip-pull]
       项目已部署过（根目录有 .zcode-site.json）就先自动 pull（拉不到就中止，除非 --skip-pull，
       跳过时会打印醒目警告：线上还没拉回来的笔记会丢）→ 从零搭 .zcode-site/stage/
       → 上传前确认（没有 --yes 就在命令行问一句，回答不是明确的 yes 就中止）
       → 调 zcode-site.mjs deploy <stage>（子进程输出和退出码原样转出；第一次部署加
       --new --name --prefix）→ 成功后基线更新成这次部署出去的笔记与站点文件
       （页面清单.js、页面改动.js、原型/*.page.js、原型/*.html → 笔记/_同步/基线-站点/）。
       退出码 2 = ZCode Sites 未登录（凭据由 ZCode 会话注入环境变量，普通终端里没有）。

   2.3.3 的几处（都是实际部署里踩到的）：
     - DNS 解析按 Node 的版本调 lookup：Node 22 及以前（options 传 all 要报错）取第一个
       地址，Node 24 起（不传 all 只给一个随机地址）传 all: true 取全部再校验——以前在
       Node 24 上启动即报错。
     - pull 拉线上文件（index.html、页面清单、页面）时先 剥离注入：服务端往 index.html
       里注入的画布配置行（含令牌）、服务客户端脚本标签、平台的 og / twitter meta 都剥掉
       再和本地比——以前把注入结果烘进了本地文件（令牌写进仓库的 index.html，之后每次
       部署都当成「本地改过」）。
     - 线上不是画布站点（首页没有注入的配置，比如最初用插件默认的静态服务部署的）或
       没开导出接口（老版本服务）：没有可拉回的东西，deploy 自动跳过拉取并提示，不用人
       加 --skip-pull；别的拉取失败照旧中止。
     - zcode-site 插件 0.5.1 起部署 CLI 挪了目录：两处布局都找（见 找部署CLI）。
     - deploy 成功后做一次线上自检（首页有注入的配置、导出接口通、篇数对得上），新实例
       没起来时最多等 30 秒；没过不判部署失败，但醒目地说出来。
     - 令牌：线上 / 本地服务的令牌 2.3.3 起持久化在数据目录（.服务令牌），实例重启不换，
       页面里的请求遇到 403 会自己取新令牌重发（资源/服务客户端.js）。pull / 自检每次都
       从线上首页重新取令牌，不依赖本地存的那个。

   安全：
     - 线上地址只接受 http/https；主机名先解析 DNS，解析出的所有地址都不允许是
       localhost、环回、私有、链路本地、保留地址（含 IPv4 映射的 IPv6），不符就拒绝——
       防止把内网地址当「线上」拉。实际请求固定连校验过的那个 IP（http(s).request 的
       lookup 选项），Host 头仍用原主机名，DNS rebinding 绕不过去。DNS 解析可注入
       （测试不发真请求）。
     - 令牌只从线上首页的注入行取，只放进请求头；不打印、不落盘。
     - 部署只是调 zcode-site.mjs 的子进程，凭据由它从环境变量读，本脚本不碰。
     - 部署成功后把线上地址（子进程结果 JSON 里的 url）记进 .zcode-site/站点地址.json；
       CLI 自己写的 .zcode-site.json 只有 siteId 和 domainLabel、没有地址
       （zcode-site 0.5.1 源码 writeBinding，已核对），自动拉取时优先读这个自记文件。 */
"use strict";
const fs = require("fs");
const path = require("path");
const os = require("os");
const net = require("net");
const dns = require("dns");
const http = require("http");
const https = require("https");
const readline = require("readline");
const core = require("./lib/core.js");
const notesLib = require("./lib/notes.js");
const mergeLib = require("./lib/notes-merge.js");
const siteStage = require("./lib/site-stage.js");
const jsObject = require("./lib/js-object.js");
const 补丁 = require("../assets/template/资源/页面补丁.js");

/* ---------- 线上地址校验 ---------- */

/* IPv4 是否私有/保留/环回/链路本地；是则返回原因，不是返回 null */
function v4保留原因(ip) {
  const parts = ip.split(".");
  if (parts.length !== 4 || parts.some((p) => !/^\d+$/.test(p) || Number(p) > 255)) return "IPv4 格式不对";
  const a = Number(parts[0]), b = Number(parts[1]), c = Number(parts[2]);
  if (a === 0) return "0.0.0.0/8 保留地址";
  if (a === 10) return "10/8 私有地址";
  if (a === 100 && b >= 64 && b <= 127) return "100.64/10 运营商级 NAT 保留地址";
  if (a === 127) return "127/8 环回地址";
  if (a === 169 && b === 254) return "169.254/16 链路本地地址";
  if (a === 172 && b >= 16 && b <= 31) return "172.16/12 私有地址";
  if (a === 192 && b === 168) return "192.168/16 私有地址";
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return "192.0.0/24 或 192.0.2/24 保留地址";
  if (a === 192 && b === 88 && c === 99) return "192.88.99/24 保留地址";
  if (a === 198 && (b === 18 || b === 19)) return "198.18/15 保留地址";
  if (a === 198 && b === 51 && c === 100) return "198.51.100/24 保留地址";
  if (a === 203 && b === 0 && c === 113) return "203.0.113/24 保留地址";
  if (a >= 224) return "组播 / 保留地址";
  return null;
}

/* IPv6 是否环回/未指定/ULA/链路本地/组播/文档保留/IPv4 映射的保留地址；是则返回原因 */
function v6保留原因(原样) {
  let ip = 原样.toLowerCase().replace(/^\[|\]$/g, "");
  const m = ip.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/); /* IPv4 映射形式直接按 IPv4 查 */
  if (m) {
    const why = v4保留原因(m[1]);
    return why ? "IPv4 映射的 IPv6（" + why + "）" : null;
  }
  /* 展开成 8 组十六进制 */
  const halves = ip.split("::");
  if (halves.length > 2) return "IPv6 格式不对";
  const left = halves[0] ? halves[0].split(":") : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const fill = 8 - left.length - right.length;
  if (fill < 0 || (halves.length === 1 && fill !== 0)) return "IPv6 格式不对";
  const g = [...left, ...new Array(fill).fill("0"), ...right].map((x) => parseInt(x, 16));
  if (g.some((x) => !Number.isFinite(x))) return "IPv6 格式不对";
  if (g.every((x) => x === 0)) return ":: 未指定地址";
  if (g.slice(0, 7).every((x) => x === 0) && g[7] === 1) return "::1 环回地址";
  if ((g[0] & 0xfe00) === 0xfc00) return "fc00::/7 私有地址";
  if (g[0] >= 0xfe80 && g[0] <= 0xfebf) return "fe80::/10 链路本地地址";
  if ((g[0] & 0xff00) === 0xff00) return "组播地址";
  if (g[0] === 0x2001 && g[1] === 0x0db8) return "2001:db8::/32 文档保留地址";
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) {
    const v4 = [g[6] >> 8, g[6] & 255, g[7] >> 8, g[7] & 255].join(".");
    const why = v4保留原因(v4);
    if (why) return "IPv4 映射的 IPv6（" + why + "）";
  }
  return null;
}

function 保留地址原因(ip) {
  const kind = net.isIP(ip);
  if (kind === 4) return v4保留原因(ip);
  if (kind === 6) return v6保留原因(ip);
  return "不是合法的 IP 地址";
}

/* 校验线上地址，返回 { 协议, 主机, 基址 }（基址以 / 结尾，后拼 index.html / api/... 用）。
   依赖.解析域名 可注入（默认 dns.lookup all）；依赖不用网络时传一个返回 [{address}] 的函数。 */
async function 校验线上地址(地址, 依赖 = {}) {
  const 解析域名 = 依赖.解析域名 || ((host) => dns.promises.lookup(host, { all: true }));
  let u;
  try {
    u = new URL(地址);
  } catch (err) {
    throw new Error("线上地址不是合法的 URL：" + 地址);
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") {
    throw new Error("线上地址只允许 http/https，现在是「" + u.protocol.replace(":", "") + "」：" + 地址);
  }
  const host = u.hostname.toLowerCase().replace(/\.$/, "");
  if (!host) throw new Error("线上地址里没有主机名：" + 地址);
  if (host === "localhost" || host.endsWith(".localhost")) {
    throw new Error("线上地址不能指向本机（localhost）：" + 地址);
  }
  let ips;
  if (net.isIP(host)) {
    ips = [host];
  } else if (/^\[[0-9a-f:]+\]$/i.test(u.hostname)) {
    ips = [u.hostname.slice(1, -1)];
  } else {
    let resolved;
    try {
      resolved = await 解析域名(host);
    } catch (err) {
      throw new Error("线上地址的主机解析不了 DNS：" + host + "（" + (err && err.message ? err.message : err) + "）");
    }
    ips = (resolved || []).map((a) => a.address);
    if (!ips.length) throw new Error("线上地址的主机没有解析到任何地址：" + host);
  }
  for (const ip of ips) {
    const why = 保留地址原因(ip);
    if (why) throw new Error("线上地址解析到不允许的地址（" + why + "），已拒绝：" + host + " → " + ip);
  }
  const p = u.pathname;
  /* 路径前缀保留、以 / 结尾（后拼 index.html / api/... 用） */
  const 路径前缀 = p.slice(0, p.lastIndexOf("/") + 1);
  const 基址 = u.protocol + "//" + u.host + 路径前缀;
  return {
    协议: u.protocol.replace(":", ""),
    主机: host,
    端口: u.port ? Number(u.port) : (u.protocol === "https:" ? 443 : 80),
    主机头: u.host, /* Host 头原样：带端口的带上，IPv6 字面量带方括号 */
    地址: ips[0], /* 已校验的地址，实际请求固定连它（防 DNS rebinding） */
    地址族: net.isIP(ips[0]),
    路径前缀,
    基址,
  };
}

/* ---------- 线上取包（默认实现；测试可注入 取线上包 替掉） ---------- */

/* 从注入行取令牌：window.画布本地服务 = { 令牌: "…", 心跳毫秒: N };（线上模式后面还多一个 线上: true） */
function 取令牌从文本(html) {
  const m = String(html || "").match(/window\.画布本地服务\s*=\s*\{[^}]*?令牌\s*:\s*"((?:[^"\\]|\\.)*)"/);
  if (!m) return null;
  try {
    return JSON.parse('"' + m[1] + '"');
  } catch (err) {
    return null;
  }
}

/* 发一个 GET 并收回文本。地址必须先过 校验线上地址：请求固定连校验过的那个 IP
   （http(s).request 的 lookup 选项），Host 头仍用原主机名，DNS rebinding 绕不过去。
   3xx 按出错处理（部署站点 / 直接回 200，不该有重定向）。 */
function 取文本(base, 相对路径, 请求头 = {}) {
  return new Promise((resolve, reject) => {
    const mod = base.协议 === "https" ? https : http;
    let res = null;
    const req = mod.request({
      host: base.主机,
      port: base.端口,
      path: base.路径前缀 + 相对路径,
      headers: Object.assign({ host: base.主机头 }, 请求头),
      lookup: (主机名, 选项, 回调) => {
        /* Node ≥20 的 3 参 lookup 走多地址路径（options.all 为真，回调要收数组）；旧 Node 没有 all、
           仍按 (err, ip, family) 回调。按有没有 all 分流，两种契约都接住（v24 实测，无 all 会报 ERR_INVALID_IP_ADDRESS）。 */
        if (选项 && 选项.all) return 回调(null, [{ address: base.地址, family: base.地址族 }]);
        return 回调(null, base.地址, base.地址族);
      },
    }, (响应) => {
      res = 响应;
      const 状态 = res.statusCode;
      if (状态 >= 300 && 状态 < 400) {
        res.resume();
        reject(new Error("线上地址返回了重定向（" + 状态 + " → " + (res.headers.location || "?") + "），请直接给部署站点的地址。"));
        return;
      }
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve({ 状态, 地址: base.基址 + 相对路径, 文本: Buffer.concat(chunks).toString("utf8") }));
      res.on("error", reject);
    });
    req.setTimeout(30000, () => req.destroy(new Error("请求超时（30 秒）")));
    req.on("error", reject);
    req.end();
  });
}

/* 默认的取线上包：校验地址 → GET index.html 取令牌 → GET /api/notes/export。
   返回 { 令牌, 笔记: [{文件, 文本}], 附件: [{标识, 类型, 数据}] }。
   两类失败带标记，deploy 据此决定能不能自动跳过拉取：
     err.非画布站点   首页拿得到（200）但没有注入的配置——这个站点现在不是画布本地服务
                      （比如最初用插件默认的静态服务部署过），没有笔记接口，线上也就没有可拉回的东西；
     err.接口没开     有配置但 /api/notes/export 回 404 / 405——线上是老版本的服务、没有导出接口。
   403（令牌不对）不带标记：deploy 照旧中止，由人确认。 */
async function 取线上包(站点地址, 依赖 = {}) {
  const base = await 校验线上地址(站点地址, 依赖);
  const 取 = 依赖.取文本 || 取文本;            /* 测试注入假传输 */
  const 首页 = await 取(base, "index.html");
  if (首页.状态 !== 200) {
    throw new Error("拉取失败：GET index.html 返回 " + 首页.状态 + "（" + base.基址 + "）。确认这是部署好的画布站点地址。");
  }
  let 令牌 = 取令牌从文本(首页.文本);
  if (!令牌) {
    const err = new Error("线上首页（" + 首页.地址 + "）里没有注入的 window.画布本地服务 配置。");
    err.非画布站点 = true;
    throw err;
  }
  let 导出 = await 取(base, "api/notes/export", { "x-canvas-token": 令牌 });
  if (导出.状态 === 403) {
    /* 令牌对不上：重取一次首页再试（线上一时间有多个实例、各自令牌不同的时候会这样；2.3.3 起令牌持久，不会再有） */
    const 再取 = 取令牌从文本((await 取(base, "index.html")).文本);
    if (再取 && 再取 !== 令牌) {
      令牌 = 再取;
      导出 = await 取(base, "api/notes/export", { "x-canvas-token": 令牌 });
    }
  }
  if (导出.状态 !== 200) {
    const err = new Error("GET /api/notes/export 返回 " + 导出.状态 + "。");
    if (导出.状态 === 404 || 导出.状态 === 405) err.接口没开 = true;
    throw err;
  }
  let data;
  try {
    data = JSON.parse(导出.文本);
  } catch (err) {
    throw new Error("拉取失败：/api/notes/export 返回的不是 JSON。");
  }
  if (!data || data.ok !== true || !Array.isArray(data.笔记)) {
    throw new Error("拉取失败：/api/notes/export 的响应结构不对（要有 ok: true 和 笔记 数组）。");
  }
  return { 令牌, 笔记: data.笔记, 附件: Array.isArray(data.附件) ? data.附件 : [] };
}

/* ---------- 本地写入 ---------- */

/* 原子写：内容和磁盘上不一样才写；写就先写临时文件再改名（中途失败不会留下半截文件） */
function 原子写(file, content) {
  const old = core.readText(file);
  if (old !== null && old === content) return false;
  const 临时 = file + ".tmp-" + process.pid;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(临时, content, "utf8");
  try {
    fs.renameSync(临时, file);
  } catch (err) {
    try { fs.rmSync(临时, { force: true }); } catch (e2) { /* 清不掉就算了 */ }
    throw err;
  }
  return true;
}

/* ---------- 本地读取 ---------- */

/* 收集一个笔记根（笔记/ 或 笔记/_同步/基线/）下的笔记：只认 <页面文件夹>/<文件名>.md（两层）。
   返回 Map<正斜杠相对路径, 文本>；文本统一去 BOM、CRLF 归一成 LF。
   散在根下的、层级更深的、非 .md 的文件记进 提示 并忽略；. / _ 开头的名字静默跳过
   （_同步、_附件 都在这类，和 scripts/lib/notes.js 的扫描规则一致）。 */
function 读笔记集合(笔记目录, 提示) {
  const 集合 = new Map();
  const walk = (dir, rel前缀, depth) => {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (err) {
      return; /* 目录不存在：空集合 */
    }
    for (const e of entries) {
      if (e.name.startsWith(".") || e.name.startsWith("_")) continue;
      if (e.name === "笔记清单.js") continue; /* 同步生成的清单，不算笔记 */
      const rel = rel前缀 ? rel前缀 + "/" + e.name : e.name;
      if (e.isDirectory()) {
        walk(path.join(dir, e.name), rel, depth + 1);
      } else if (e.isFile()) {
        if (!/\.md$/i.test(e.name)) {
          if (提示) 提示.push("笔记根里不识别的文件，已忽略：" + rel);
          continue;
        }
        if (depth !== 2) {
          if (提示) 提示.push("笔记路径不合约定（只认 <页面文件夹>/<文件名>.md），已忽略：" + rel);
          continue;
        }
        const text = core.readText(path.join(dir, e.name));
        if (text === null) {
          if (提示) 提示.push("笔记文件读不到，已跳过：" + rel);
          continue;
        }
        集合.set(rel, text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n"));
      }
    }
  };
  walk(笔记目录, "", 1);
  return 集合;
}

/* 本地附件：笔记/_附件/<16位十六进制>.<类型>。返回 [{ 标识, 类型 }] */
function 读本地附件(项目根, 提示) {
  const out = [];
  const dir = path.join(项目根, "笔记", "_附件");
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (err) {
    return out;
  }
  for (const e of entries) {
    if (!e.isFile()) continue;
    const m = e.name.match(/^([0-9a-fA-F]{16})\.(png|jpg|jpeg|gif|webp|svg|html)$/);
    if (!m) {
      if (提示) 提示.push("_附件 里不合约定的文件，已忽略：" + e.name);
      continue;
    }
    out.push({ 标识: m[1].toLowerCase(), 类型: m[2].toLowerCase() });
  }
  return out;
}

/* ---------- 拉取合并 ---------- */

/* 重新生成 笔记/笔记清单.js：写法和 sync-index.js 的 syncNotes 一致——readNotes + buildNotesManifest，
   「内容没变，未重写」的比法也一致（从磁盘旧文件取生成时间重建全文比较）。 */
function 重新生成清单(项目根, 现在, 提示, 问题) {
  const scan = core.scanProject(项目根);
  const res = notesLib.readNotes(项目根, scan.pages);
  let 条数 = 0;
  const 页面名s = Object.keys(res.清单);
  for (const name of 页面名s) 条数 += res.清单[name].length;
  for (const p of res.问题) {
    const line = "笔记 " + p.文件 + (p.行 ? " 第 " + p.行 + " 行" : "") + "：" + p.信息 + (p.详情 ? "（" + p.详情 + "）" : "");
    if (p.级别 === "错误" && 问题) 问题.push(line);
    else if (提示) 提示.push((p.级别 === "警告" ? "警告：" : "") + line);
  }
  const target = path.join(项目根, "笔记", "笔记清单.js");
  const build = (ts) => notesLib.buildNotesManifest(res.清单, ts);
  const old = core.readText(target);
  let 写了 = true;
  if (old !== null) {
    const m = old.match(/生成时间: "([^"]+)"/);
    if (m && build(m[1]) === old) 写了 = false;
  }
  if (写了) 原子写(target, build(mergeLib.formatMinute(现在)));
  return { 条数, 写了 };
}

/* 基线更新成给定状态（拉取后 = 这次拉到的线上状态；部署成功后 = 这次部署出去的笔记）。
   先整体写进临时目录（. 开头，扫描时按惯例跳过），再删旧目录、把临时目录改名顶上——
   中途失败旧基线还在，不会留下残缺基线（残缺基线会让下一次拉取整篇按冲突处理）。 */
function 更新基线(笔记目录, 笔记Map) {
  const 同步目录 = path.join(笔记目录, "_同步");
  const 基线目录 = path.join(同步目录, "基线");
  const 临时目录 = path.join(同步目录, ".基线临时-" + process.pid);
  fs.rmSync(临时目录, { recursive: true, force: true });
  fs.mkdirSync(临时目录, { recursive: true });   /* 空集合也要有目录，rename 才不会 ENOENT */
  try {
    for (const [rel, text] of 笔记Map) {
      const file = path.join(临时目录, rel.split("/").join(path.sep));
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, text, "utf8");
    }
    fs.rmSync(基线目录, { recursive: true, force: true });
    fs.renameSync(临时目录, 基线目录);
  } catch (err) {
    try { fs.rmSync(临时目录, { recursive: true, force: true }); } catch (e2) { /* 清不掉就算了 */ }
    throw err;
  }
}

/* ---------- 站点文件（页面清单 / 页面 / 页面改动.js）的拉取同步（2.0 新增，2.3 页面换成 HTML） ----------
   线上拼清单 / 拼页面保存的内容落在服务端数据目录覆盖层（页面清单.js、页面索引.js、
   原型/*.page.js、原型/*.html、页面改动.js；服务端静态读取时覆盖层优先）。pull 按「部署基线 → 本地 / 线上」文件级三方：
     线上 == 基线 → 线上没改，保留本地；
     本地 == 基线（或本地还没有这个文件）→ 快进：写回线上版；
     两边都改且不一样 → 冲突：本地为准，线上版备份到 备份/<戳>/站点/（再用拼清单 / 拼页面手工对齐）；
     两边改得一样 → 不变。
   基线由 deploy 成功后记录（笔记/_同步/基线-站点/）；没部署过整段跳过，不影响笔记合并。 */

/* 纯函数：站点文件三方比对。三方都是 Map<正斜杠相对路径, 文本>（键 = 页面清单.js、原型/*.page.js、原型/*.html；页面改动.js 另按条合并）。
   返回 { 应用: Map, 备份线上: [{文件, 文本}], 动作: [{文件, 动作}], 统计 }。 */
function 站点三方(基线, 本地, 线上) {
  const 应用 = new Map();
  const 备份线上 = [];
  const 动作 = [];
  const 统计 = { 取线上: 0, 冲突: 0, 不变: 0, 线上缺失: 0 };
  const keys = new Set([...基线.keys(), ...线上.keys()]);
  for (const rel of [...keys].sort()) {
    const b = 基线.get(rel), l = 本地.get(rel), r = 线上.get(rel);
    if (r === undefined) { 统计.线上缺失 += 1; 动作.push({ 文件: rel, 动作: "线上缺失" }); continue; }
    if (b === undefined) {
      /* 线上新建（线上拼页面新建的页）：本地没有就取线上；本地同名就冲突（本地为准） */
      if (l === undefined || l === b) { 应用.set(rel, r); 统计.取线上 += 1; 动作.push({ 文件: rel, 动作: "取线上" }); }
      else if (l !== r) { 备份线上.push({ 文件: rel, 文本: r }); 统计.冲突 += 1; 动作.push({ 文件: rel, 动作: "冲突（本地为准）" }); }
      else { 统计.不变 += 1; 动作.push({ 文件: rel, 动作: "不变" }); }
      continue;
    }
    if (r === b) { 统计.不变 += 1; 动作.push({ 文件: rel, 动作: "不变" }); continue; }
    if (l === undefined || l === b) { 应用.set(rel, r); 统计.取线上 += 1; 动作.push({ 文件: rel, 动作: "取线上" }); }
    else if (l !== r) { 备份线上.push({ 文件: rel, 文本: r }); 统计.冲突 += 1; 动作.push({ 文件: rel, 动作: "冲突（本地为准）" }); }
    else { 统计.不变 += 1; 动作.push({ 文件: rel, 动作: "不变" }); }
  }
  return { 应用, 备份线上, 动作, 统计 };
}

/* 收集一份站点文件集合：页面清单.js、页面改动.js、原型/*.page.js、原型/*.html（目录不存在时集合里只有根下那几个） */
function 读站点集合(目录) {
  const 集合 = new Map();
  const add = (rel) => {
    const text = core.readText(path.join(目录, rel.split("/").join(path.sep)));
    if (text !== null) 集合.set(rel, text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n"));
  };
  add("页面清单.js");
  add("页面改动.js");
  let entries;
  try {
    entries = fs.readdirSync(path.join(目录, "原型"), { withFileTypes: true });
  } catch (err) {
    return 集合;
  }
  for (const e of entries) {
    if (!e.isFile() || e.name.startsWith(".") || e.name.startsWith("_")) continue;
    if (/\.(page\.js|html)$/.test(e.name)) add("原型/" + e.name);
  }
  return 集合;
}

/* 解析一份 页面索引.js 文本：不执行任何代码，按行正则取「页面」区里登记的 原型/*.page.js、原型/*.html 键
   （文件是同步脚本生成的受控格式，键形如  "原型/示例-首页.html": { 名称: … }）。 */
function 索引页面列表(索引文本) {
  const rels = [];
  const lines = String(索引文本 || "").split(/\r?\n/);
  let inPages = false;
  for (const line of lines) {
    const t = line.trim();
    if (t === "页面: {") { inPages = true; continue; }
    if (inPages && t === "},") { inPages = false; continue; }
    if (!inPages) continue;
    const m = t.match(/^"([^"]+)":/);
    if (m && /^原型\/[^\/]+\.(page\.js|html)$/.test(m[1])) rels.push(m[1]);
  }
  return rels;
}

/* 页面改动.js 的三方合并（按条，不按整份文件）：本地和线上的拼页面各往自己的日志里记。条的身份 = 文件 + 标识 + 字段（+ 段），
   编号只是各自日志里的序号、两边往下编会撞，所以不拿编号当身份。规则：
     - 只在一边有的并进来；
     - 两边都有、只有一边相对基线变过的，取变过的那边（值和「已放弃」状态一起）；
     - 两边都变了以本地为准（和笔记一样）；
     - 基线里有、一边把它删了（改回原值就是删条）而另一边没动 → 跟着删。
   合完按顺序重新编号（本地的条在前，线上新增的排后面）。有一边读不出来就返回 null，按整份文件的普通三方走。 */
function 合并改动日志(本地文本, 线上文本, 基线文本) {
  const 读 = (t) => {
    if (t === undefined || t === null) return null;
    const g = jsObject.读取(t, "页面改动");
    return g.ok && g.值 && Array.isArray(g.值.改动) ? g.值.改动.filter((e) => e && typeof e === "object") : null;
  };
  const L = 读(本地文本), R = 读(线上文本), B = 读(基线文本) || [];
  if (!L || !R) return null;
  const 键 = (e) => [e.文件, e.标识, e.字段, e.段 === undefined ? "" : e.段].join("\u0000");
  const 索引 = (list) => { const m = new Map(); list.forEach((e) => m.set(键(e), e)); return m; };
  const lm = 索引(L), rm = 索引(R), bm = 索引(B);
  /* 比一条变没变不看编号（两边各编各的，同一条内容一样只是序号不同不算变） */
  const 身 = (e) => { if (!e) return null; const c = Object.assign({}, e); delete c.编号; return c; };
  const 同 = (a, b) => JSON.stringify(身(a)) === JSON.stringify(身(b));
  const 出 = [];
  let 取线上 = 0, 本地为准 = 0;
  lm.forEach((e, k) => {
    const r = rm.get(k), b = bm.get(k);
    if (!r && b && 同(e, b)) return;                                             /* 线上把这条撤了，本地没动 */
    if (r && !同(r, b) && 同(e, b)) { 出.push(r); 取线上 += 1; return; }          /* 只有线上变了 */
    if (r && !同(r, e) && !同(r, b)) 本地为准 += 1;
    出.push(e);
  });
  rm.forEach((e, k) => { if (!lm.has(k) && !同(e, bm.get(k))) { 出.push(e); 取线上 += 1; } });
  const 条 = 出.map((e, i) => Object.assign({}, e, { 编号: i + 1 }));
  return { 文本: 补丁.日志文本({ 改动: 条 }), 统计: { 取线上, 本地为准, 合计: 条.length } };
}

/* 线上 GET 回来的页面 HTML 是「服务端注入后的样子」，不是文件原文：画布本地服务会在 </head> 前注入
   window.画布本地服务 配置行（index.html 只注入这一行；其它 HTML 还会补一个 服务客户端.js 脚本行）；
   ZCode Sites 平台还会随时给 html 响应补 og/twitter 预览 meta（带不带 sec-fetch-dest 都可能注入，
   逐 URL、逐时刻而变）。pull 拿它和基线比、写回本地，会把注入烙进本地文件、一轮滚一轮（2026-12-18 实测）。
   这里剥回原文。画布项目的页面不会自己写 window.画布本地服务 或 og/twitter meta，剥掉无害。 */
function 剥离注入(html) {
  return String(html || "")
    .replace(/<script>window\.画布本地服务\s*=\s*\{[^}]*\};<\/script>(<script src="\/资源\/服务客户端\.js"><\/script>)?/g, "")
    .replace(/<meta\s+(?:property\s*=\s*"og:[^"]*"|name\s*=\s*"twitter:[^"]*")[^>]*>/g, "");
}

/* 默认的取线上站点文件：校验地址 → GET 页面清单.js / 页面改动.js / 页面索引.js（枚举页面）→ 逐个 GET。
   404 当作线上没有这个文件。返回 Map<相对路径, 文本>。可被 依赖.取线上站点文件 替换（测试）。 */
async function 取线上站点文件(站点地址, 依赖 = {}) {
  const base = await 校验线上地址(站点地址, 依赖);
  const 取 = 依赖.取文本 || 取文本;            /* 测试注入假传输 */
  const 取一个 = async (rel) => {
    /* 带 sec-fetch-dest: empty（浏览器 fetch 的样子），并把服务端注入剥回原文：本地服务对
       document 请求注入画布配置行（empty 可避开），平台另给 html 响应补 og/twitter meta
       （empty 避不开）。不剥的话拉回来的就是注入后的字节，和基线比对就成「线上改了」，
       会把注入烙进本地文件（2026-12-18 实测过两轮污染）。 */
    try {
      const r = await 取(base, encodeURI(rel), { "sec-fetch-dest": "empty" });
      if (r.状态 !== 200) return null;
      /* 和 读站点集合 的读盘口径对齐（去 BOM、CRLF 归一成 LF）：基线 / 本地读盘时归一化、
         线上却拿原始字节，口径不一致会把行尾差异永远当「线上改了」，每轮 pull 幻影快进
         （2026-12-21 实测：38 个站点文件里 37 个被当成线上改过）。 */
      return (rel.endsWith(".html") ? 剥离注入(r.文本) : r.文本)
        .replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
    } catch (err) {
      return null;
    }
  };
  const 集合 = new Map();
  const 清单文本 = await 取一个("页面清单.js");
  if (清单文本 !== null) 集合.set("页面清单.js", 清单文本);
  const 日志文本 = await 取一个("页面改动.js");
  if (日志文本 !== null) 集合.set("页面改动.js", 日志文本);
  const 索引文本 = await 取一个("页面索引.js");
  if (索引文本 === null) return 集合;
  for (const rel of 索引页面列表(索引文本)) {
    const t = await 取一个(rel);
    if (t !== null) 集合.set(rel, t);
  }
  return 集合;
}

/* deploy 成功后记录站点基线（页面清单.js、页面改动.js、全部本地 原型/*.page.js 和 原型/*.html → 笔记/_同步/基线-站点/）。
   先写临时目录再整体改名，中途失败旧基线还在。返回记录的文件数。 */
function 更新站点基线(项目根) {
  const 同步目录 = path.join(项目根, "笔记", "_同步");
  const 基线目录 = path.join(同步目录, "基线-站点");
  const 临时目录 = path.join(同步目录, ".站点基线临时-" + process.pid);
  fs.rmSync(临时目录, { recursive: true, force: true });
  fs.mkdirSync(临时目录, { recursive: true });   /* 空集合也要有目录，rename 才不会 ENOENT */
  try {
    const 现场集合 = 读站点集合(项目根);
    for (const [rel, text] of 现场集合) {
      const file = path.join(临时目录, rel.split("/").join(path.sep));
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, text, "utf8");
    }
    fs.rmSync(基线目录, { recursive: true, force: true });
    fs.renameSync(临时目录, 基线目录);
    return 现场集合.size;
  } catch (err) {
    try { fs.rmSync(临时目录, { recursive: true, force: true }); } catch (e2) { /* 清不掉就算了 */ }
    throw err;
  }
}

/* 站点文件相对路径白名单：页面清单.js、页面改动.js、原型/<单段名>.page.js 或 原型/<单段名>.html。
   名字不能以 . _ 开头、不能以点或空格结尾、不能带冒号、不能是 Windows 保留名。 */
function 合法站点路径(rel) {
  if (rel === "页面清单.js" || rel === "页面改动.js") return true;
  const m = rel.match(/^原型\/[^\/\\]+\.(page\.js|html)$/);
  if (!m) return false;
  const name = rel.slice(3, -m[1].length - 1);
  return !name.startsWith(".") && !name.startsWith("_") && !/[. ]$/.test(name)
    && !name.includes(":") && !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(name);
}

/* 线上包里的路径做安全检查：只要 笔记/<页面>/<文件>.md 两层；每一段都不能是 ..
   或以 . _ 开头、不能带冒号、不能以点或空格结尾（Windows 会把 "页面A." 落成 "页面A"、
   把带空格的尾巴静默去掉，导致按「取线上」写回时盖掉本地另一篇）。
   不合格的记提示并忽略。 */
function 合法的线上路径(rel, 提示) {
  const s = String(rel || "");
  const 不合格 = (原因) => {
    if (提示) 提示.push("线上返回了不合约定的笔记路径（" + 原因 + "），已忽略：" + s);
    return false;
  };
  if (!/\.md$/i.test(s) || s.includes("\\") || s.includes("\0")) return 不合格("含反斜杠/空字符或不是 .md");
  const segs = s.split("/");
  if (segs.length !== 2) return 不合格("不是两层");
  for (const x of segs) {
    if (!x || x === "." || x === ".." || x.startsWith(".") || x.startsWith("_")) return 不合格("空段或 . _ 开头的段");
    if (x.includes(":")) return 不合格("段里带冒号");
    if (/[. ]$/.test(x)) return 不合格("段以点或空格结尾");
  }
  return true;
}

/* 执行拉取：取线上包 → 三方合并 → 备份 → 写回 → 清单 → 基线。
   依赖（都可注入，测试不发真网络请求、不依赖真实时间）：
     取线上包(站点地址, 依赖) → { 笔记, 附件 }（默认实现见上）
     现在: Date（备份目录名、清单生成时间、合并的「修改」都用它）
   拉不到在写盘之前就抛错，本地一个字节都不动。返回 { 统计, 明细, 备份目录, 清单条数, 清单写了, 提示, 问题 }。 */
async function 执行拉取(项目根, 线上地址, 依赖 = {}) {
  项目根 = path.resolve(项目根);
  if (!fs.existsSync(path.join(项目根, "index.html"))) {
    throw new Error("这个文件夹里没有 index.html，不是画布项目：" + 项目根);
  }
  const 提示 = [];
  const 问题 = [];
  const 取包 = 依赖.取线上包 || 取线上包;
  const 现在 = 依赖.现在 || new Date();

  /* —— 网络与合并（纯内存）阶段 —— */
  const 包 = await 取包(线上地址, 依赖);
  const 线上笔记 = new Map();
  for (const n of 包.笔记 || []) {
    if (!n || !合法的线上路径(n.文件, 提示)) continue;
    线上笔记.set(String(n.文件), String(n.文本 === undefined || n.文本 === null ? "" : n.文本).replace(/^\uFEFF/, "").replace(/\r\n/g, "\n"));
  }
  const 笔记目录 = path.join(项目根, "笔记");
  const 本地 = 读笔记集合(笔记目录, 提示);
  const 基线 = 读笔记集合(path.join(笔记目录, "_同步", "基线"), 提示);
  const 本地附件 = 读本地附件(项目根, 提示);
  const att = mergeLib.mergeAttachments([], [...本地附件], 包.附件 || []);
  for (const q of att.问题) 提示.push(q);
  const m = mergeLib.mergeNotes({ 基线, 本地, 线上: 线上笔记, 现在: mergeLib.formatMinute(现在) });

  /* —— 写盘阶段（走到这里才动本地） —— */
  /* 备份目录只到秒，同一秒已经用过就加序号（-2、-3…），不互相覆盖 */
  const 备份父 = path.join(笔记目录, "_同步", "备份");
  const 戳 = mergeLib.formatStamp(现在);
  let 备份根 = path.join(备份父, 戳);
  for (let 序号 = 2; fs.existsSync(备份根); 序号 += 1) 备份根 = path.join(备份父, 戳 + "-" + 序号);
  const 写备份 = (清单, 子目录) => {
    for (const item of 清单) {
      const file = path.join(备份根, 子目录, item.文件.split("/").join(path.sep));
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, item.文本, "utf8");
    }
  };
  if (m.备份本地.length) 写备份(m.备份本地, "本地");
  if (m.备份线上.length) 写备份(m.备份线上, "线上");

  for (const [rel, text] of m.结果) {
    原子写(path.join(笔记目录, rel.split("/").join(path.sep)), text);
  }
  for (const rel of 本地.keys()) {
    if (!m.结果.has(rel)) {
      try { fs.rmSync(path.join(笔记目录, rel.split("/").join(path.sep)), { force: true }); } catch (err) { /* 删不掉下次再试 */ }
    }
  }
  /* 附件取并集：本地缺的用线上数据补上（按标识存，天然不冲突；本地已有的不动） */
  for (const a of att.并集) {
    const file = path.join(笔记目录, "_附件", a.标识 + "." + a.类型);
    if (fs.existsSync(file)) continue;
    if (a.数据 === undefined) { 提示.push("附件本地没有、这次线上也没带内容，没法补：" + a.标识 + "." + a.类型); continue; }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, Buffer.from(String(a.数据), "base64"));
  }

  const 清单结果 = 重新生成清单(项目根, 现在, 提示, 问题);
  更新基线(笔记目录, 线上笔记);

  /* —— 站点文件（清单 / 声明页）回合同步：有部署基线才比对；失败不影响已完成的笔记合并 —— */
  let 站点统计 = null;
  const 取站点 = 依赖.取线上站点文件 || 取线上站点文件;
  try {
    const 线上站点 = await 取站点(线上地址, 依赖);
    const 基线站点 = 读站点集合(path.join(笔记目录, "_同步", "基线-站点"));
    if (基线站点.size) {
      const 本地站点 = 读站点集合(项目根);
      const t3 = 站点三方(基线站点, 本地站点, 线上站点);
      站点统计 = t3.统计;
      站点统计.动作 = t3.动作;
      /* 页面改动.js 两边都在往里记：不按整份文件比，按条合并（见 合并改动日志）；合得出来就替换整份文件的三方结果 */
      const 日志键 = "页面改动.js";
      if (本地站点.has(日志键) && 线上站点.has(日志键)) {
        const 合 = 合并改动日志(本地站点.get(日志键), 线上站点.get(日志键), 基线站点.get(日志键));
        if (合) {
          /* 整份文件的三方结果里这一份不算数：备份去掉、按文件数的统计退回去，动作记成按条合并 */
          t3.备份线上 = t3.备份线上.filter((x) => x.文件 !== 日志键);
          const i = t3.动作.findIndex((x) => x.文件 === 日志键);
          if (i !== -1) {
            const 按 = t3.动作[i].动作;
            if (按.indexOf("冲突") === 0) t3.统计.冲突 -= 1;
            else if (按 === "取线上") { t3.统计.取线上 -= 1; t3.应用.delete(日志键); }
            else if (按 === "不变") t3.统计.不变 -= 1;
            t3.动作[i] = { 文件: 日志键, 动作: "按条合并（取线上 " + 合.统计.取线上 + " 条、本地为准 " + 合.统计.本地为准 + " 条，共 " + 合.统计.合计 + " 条）" };
          }
          if (合.文本 !== 本地站点.get(日志键)) t3.应用.set(日志键, 合.文本); else t3.应用.delete(日志键);
          站点统计.改动日志 = 合.统计;
        }
      }
      if (t3.备份线上.length) {
        for (const item of t3.备份线上) {
          if (!合法站点路径(item.文件)) { 提示.push("线上返回了不合约定的站点路径，已忽略：" + item.文件); continue; }
          const 目录 = path.resolve(path.join(备份根, "站点"));
          const file = path.resolve(目录, item.文件.split("/").join(path.sep));
          if (目录 !== file && !file.startsWith(目录 + path.sep)) throw new Error("站点文件路径越界：" + item.文件);
          fs.mkdirSync(path.dirname(file), { recursive: true });
          fs.writeFileSync(file, item.文本, "utf8");
        }
      }
      for (const [rel, text] of t3.应用) {
        if (!合法站点路径(rel)) { 提示.push("线上返回了不合约定的站点路径，已忽略：" + rel); continue; }
        const 根 = path.resolve(项目根);
        const file = path.resolve(根, rel.split("/").join(path.sep));
        if (根 !== file && !file.startsWith(根 + path.sep)) throw new Error("站点文件路径越界：" + rel);
        原子写(file, text);
      }
      if (t3.应用.size && !依赖.跳过同步索引) {
        const r = await 运行子进程(process.execPath, [path.join(__dirname, "sync-index.js"), 项目根], 项目根);
        站点统计.同步索引 = r.退出码 === 0;
        if (r.退出码 !== 0) 提示.push("清单 / 声明页已拉回，但同步索引没跑成，请手工执行 node scripts/sync-index.js。");
      }
    } else {
      提示.push("站点文件基线还没有（先跑一次 deploy 才有），这次只合并了笔记。");
    }
  } catch (err) {
    提示.push("清单 / 声明页的线上同步失败（笔记合并已完成）：" + (err && err.message ? err.message : err));
  }

  return {
    统计: m.统计,
    明细: m.明细,
    备份目录: m.备份本地.length || m.备份线上.length ? 备份根 : null,
    清单条数: 清单结果.条数,
    清单写了: 清单结果.写了,
    站点统计,
    提示,
    问题,
  };
}

/* ---------- 部署 ---------- */

/* 找 zcode-site.mjs：环境变量 ZCODE_SITE_CLI 优先（设了但文件不存在就报错），
   否则在 %USERPROFILE%\.zcode\cli\plugins\cache\zcode-plugins-official\zcode-site\<版本>\
   里取版本最高的。每个版本目录里 CLI 的位置有两种：0.5.0 及以前在 <版本>/scripts/，
   0.5.1 起挪到 <版本>/skills/site-deploy/scripts/（插件把部署做成了子技能）——两处都认，
   否则装了 0.5.1 的机器上会悄悄用回 0.5.0 的旧 CLI，只装了 0.5.1 的机器上直接找不到。
   找不到返回 null。 */
const CLI_REL_PATHS = ["scripts/zcode-site.mjs", "skills/site-deploy/scripts/zcode-site.mjs"];
function 找部署CLI(环境 = process.env, 插件缓存根) {
  const custom = 环境.ZCODE_SITE_CLI;
  if (custom) {
    if (fs.existsSync(custom)) return custom;
    throw new Error("环境变量 ZCODE_SITE_CLI 指向的文件不存在：" + custom);
  }
  const 根 = 插件缓存根 || path.join(os.homedir(), ".zcode", "cli", "plugins", "cache", "zcode-plugins-official", "zcode-site");
  let versions;
  try {
    versions = fs.readdirSync(根, { withFileTypes: true })
      .filter((e) => e.isDirectory() && /^\d+(\.\d+)*$/.test(e.name))
      .map((e) => e.name);
  } catch (err) {
    return null;
  }
  versions.sort((a, b) => {
    const pa = a.split(".").map(Number), pb = b.split(".").map(Number);
    for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
      const x = pa[i] || 0, y = pb[i] || 0;
      if (x !== y) return y - x; /* 高版本在前 */
    }
    return 0;
  });
  for (const v of versions) {
    for (const rel of CLI_REL_PATHS) {
      const candidate = path.join(根, v, ...rel.split("/"));
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  return null;
}

/* 版本号字符串比较（给测试用，找部署CLI 内部也按同一规则） */
function 版本较新(a, b) {
  const pa = String(a).split(".").map(Number), pb = String(b).split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const x = pa[i] || 0, y = pb[i] || 0;
    if (x !== y) return x > y ? 1 : -1;
  }
  return 0;
}

/* 首次部署的域名前缀：项目文件夹名 → 小写、非 [a-z0-9] 换 -、掐到 30、 usable < 4 返回 null
   （让 zcode-site 自己兜底成 site 并给警告） */
function 派生前缀(文件夹名) {
  let p = String(文件夹名).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30).replace(/-+$/g, "");
  return p.length >= 4 ? p : null;
}

/* 组装 zcode-site.mjs deploy 的参数。首次部署（未关联）加 --new --name --prefix；
   显示名缺省用项目文件夹名，前缀缺省从文件夹名派生（派不出来就不传，由 zcode-site 兜底）。
   已关联的重部署不加这两个参数（CLI 对已关联站点会忽略它们）。 */
function 准备部署参数(输入) {
  const args = ["deploy", 输入.stage];
  if (!输入.已关联) {
    args.push("--new");
    args.push("--name", 输入.名称 || path.basename(输入.项目根));
    const prefix = 输入.前缀 || 派生前缀(path.basename(输入.项目根));
    if (prefix) args.push("--prefix", prefix);
  }
  return args;
}

/* 上传前确认。没有 --yes 时在命令行问一句；回答是 y / yes / 是 才继续。
   非交互环境（stdin 不是 TTY）直接算拒绝，提示用 --yes。依赖.询问 可注入（测试用）。 */
async function 确认上传(问题文本, 依赖 = {}) {
  const 是确认词 = (answer) => {
    const a = String(answer || "").trim().toLowerCase();
    return a === "y" || a === "yes" || a === "是";
  };
  if (依赖.询问) return 是确认词(await 依赖.询问(问题文本));
  if (!process.stdin.isTTY) {
    console.log("当前不是交互终端，没法确认上传。确认无误后加 --yes 再运行。");
    return false;
  }
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = await new Promise((resolve) => rl.question(问题文本, resolve));
  rl.close();
  return 是确认词(answer);
}

/* ---------- 部署地址的记录 ---------- */

/* CLI 部署成功后自己写的关联文件 .zcode-site.json 只有 siteId 和 domainLabel、没有地址
   （zcode-site 0.5.1 源码 writeBinding，已核对），所以线上地址由本脚本在部署成功后
   从部署结果（子进程标准输出最后一行 JSON 的 url 字段）取下来，记到自己的小文件里。
   域名后缀在 CLI 源码里没有拼接逻辑（url 一律来自服务端返回），不做 domainLabel 推地址。 */
function 地址文件路径(项目根) {
  return path.join(项目根, ".zcode-site", "站点地址.json");
}

function 读已记地址(项目根) {
  const raw = core.readText(地址文件路径(项目根));
  if (raw === null) return null;
  try {
    const cfg = JSON.parse(raw);
    return cfg && typeof cfg.站点 === "string" && cfg.站点 ? cfg.站点 : null;
  } catch (err) {
    return null;
  }
}

function 记录站点地址(项目根, url) {
  const file = 地址文件路径(项目根);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  原子写(file, JSON.stringify({ 站点: url, 记录时间: new Date().toISOString() }, null, 2) + "\n");
}

/* 运行子进程（node <cli> <args>）：标准输出先收进来再原样转发到本进程的标准输出
   （部署的结果在最后一行 JSON 里，要取 url），标准错误直通，退出码原样返回。
   返回 { 退出码, 地址 }（地址 = 结果 JSON 里的 url，没有则 null）。 */
function 运行子进程(cmd, args, cwd) {
  return new Promise((resolve) => {
    const { spawn } = require("child_process");
    const child = spawn(cmd, args, { stdio: ["inherit", "pipe", "inherit"], cwd });
    let 输出 = "";
    child.stdout.on("data", (chunk) => {
      输出 += chunk;
      process.stdout.write(chunk);
    });
    child.on("error", (err) => {
      console.error("子进程起不来：" + (err && err.message ? err.message : err));
      resolve({ 退出码: 127, 地址: null });
    });
    child.on("exit", (code) => {
      let 地址 = null;
      const lines = 输出.split(/\r?\n/);
      for (let i = lines.length - 1; i >= 0; i -= 1) {
        const t = lines[i].trim();
        if (!t) continue;
        try {
          const obj = JSON.parse(t);
          if (obj && typeof obj.url === "string" && obj.url) 地址 = obj.url;
        } catch (err) { /* 最后一行不是 JSON：没有地址 */ }
        break; /* 只看最后一行非空输出（命令的结果行） */
      }
      resolve({ 退出码: code === null || code === undefined ? 1 : code, 地址 });
    });
  });
}

/* 从 zcode-site status 拿已关联站点的线上地址（自动拉取用）。失败返回 null。
   status 的结果是一行 JSON（stdout 最后一个非空行），含 url 字段（0.5.1 源码已核对）。
   依赖.查状态 可注入（测试不发真请求）。 */
async function 查站点地址(cli, 项目根, 依赖 = {}) {
  if (依赖.查状态) return 依赖.查状态(cli, 项目根);
  const { spawnSync } = require("child_process");
  const r = spawnSync(process.execPath, [cli, "status"], { cwd: 项目根, encoding: "utf8" });
  if (r.status !== 0 || !r.stdout) return null;
  const lines = String(r.stdout).trim().split(/\r?\n/).filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    try {
      const obj = JSON.parse(lines[i]);
      if (obj && typeof obj.url === "string" && obj.url) return obj.url;
    } catch (err) { /* 不是 JSON 的行跳过 */ }
  }
  return null;
}

function 拉取汇总(结果, log) {
  const s = 结果.统计;
  log("拉取合并完成：取本地 " + s.取本地 + " 篇、取线上 " + s.取线上 + " 篇、自动合并 " + s.自动合并
    + " 篇（冲突 " + s.冲突段 + " 段、涉及 " + s.冲突篇 + " 篇）、不变 " + s.不变 + " 篇、删除 " + s.删除 + " 篇。");
  if (结果.备份目录) {
    log("备份（本地 " + s.备份本地 + " 份、线上 " + s.备份线上 + " 份）：" + 结果.备份目录);
  } else {
    log("没有需要备份的版本（本次合并没有盖掉任何一篇）。");
  }
  log("笔记/笔记清单.js：" + (结果.清单写了 ? "已重新生成（" + 结果.清单条数 + " 条）" : "内容没变，未重写（" + 结果.清单条数 + " 条）") + "。");
  if (结果.站点统计) {
    const t = 结果.站点统计;
    let line = "清单 / 页面：取线上 " + t.取线上 + " 个、冲突（本地为准，线上版已备份）" + t.冲突 + " 个、不变 " + t.不变 + " 个";
    if (t.线上缺失) line += "、线上缺失 " + t.线上缺失 + " 个";
    if (t.同步索引 !== undefined) line += "；同步索引 " + (t.同步索引 ? "已完成" : "失败（见提示）");
    log(line + "。");
    if (t.改动日志 && t.改动日志.取线上 + t.改动日志.本地为准 > 0) log("页面改动.js 按条合并：取线上 " + t.改动日志.取线上 + " 条、两边都改以本地为准 " + t.改动日志.本地为准 + " 条，共 " + t.改动日志.合计 + " 条。");
    for (const a of t.动作 || []) {
      if (a.动作 !== "不变" && a.动作 !== "线上缺失" && a.动作.indexOf("按条合并") !== 0) log("  - " + a.动作 + "：" + a.文件);
    }
  }
  log("基线已更新成这次拉到的线上状态。");
  for (const w of 结果.问题) log("错误：" + w);
  for (const w of 结果.提示) log("提示：" + w);
}

/* 执行部署：已关联就先自动 pull → 搭 stage → 确认 → 调 zcode-site.mjs deploy → 基线 := 部署出去的笔记。
   选项 = { 名称, 前缀, 站点, yes, skipPull }。
   依赖可注入：取线上包 / 现在 / 环境(找CLI用) / 确认 / 查状态 / 运行(cli, args)（测试注入，
   不真的跑部署子进程；可返回数字退出码，或 { 退出码, 地址 } 让地址记录逻辑也走到）。
   返回 { 退出码, stage?, 取消? }；失败抛错。 */
async function 执行部署(项目根, 选项 = {}, 依赖 = {}) {
  项目根 = path.resolve(项目根);
  if (!fs.existsSync(path.join(项目根, "index.html"))) {
    throw new Error("这个文件夹里没有 index.html，不是画布项目：" + 项目根);
  }
  const log = 依赖.输出 || ((m) => console.log(m));
  const 已关联 = fs.existsSync(path.join(项目根, ".zcode-site.json"));

  /* 1. 先拉取合并（更新部署前必须先拉，反了线上还没拉回来的笔记会永久丢失）。
     地址来源：--site → 部署成功后自记的 .zcode-site/站点地址.json → zcode-site status。 */
  if (已关联) {
    let 站点地址 = 选项.站点 || 读已记地址(项目根);
    if (!站点地址) {
      const cli = 找部署CLI(依赖.环境 || process.env);
      if (cli) 站点地址 = await 查站点地址(cli, 项目根, 依赖);
    }
    if (选项.skipPull) {
      log("");
      log("!! 警告：跳过拉取（--skip-pull）直接部署——线上还没拉回来的笔记会丢 !!");
      log("");
    } else {
      if (!站点地址) {
        throw new Error("这个项目已经部署过，但拿不到线上地址，自动拉取做不了。加 --site <线上地址> 指定站点，"
          + "或确认线上笔记不需要保留时用 --skip-pull（线上还没拉回来的笔记会丢）。");
      }
      log("先拉取线上笔记并合并（拉不到就中止，不会覆盖本地）…");
      let 拉取结果;
      try {
        拉取结果 = await 执行拉取(项目根, 站点地址, 依赖);
      } catch (err) {
        if (err && err.非画布站点) {
          /* 线上现在不是画布本地服务（比如最初用插件默认的静态服务部署的）：没有笔记接口，
             线上写不了东西，也就没有可拉回的笔记和改动——直接部署，不用人加 --skip-pull */
          log("提示：" + err.message);
          log("  → 线上站点现在不是画布本地服务，没有可拉回的笔记和改动：这次跳过拉取，直接部署。");
        } else if (err && err.接口没开) {
          log("提示：" + err.message);
          log("  → 线上是老版本的服务、没有笔记导出接口，拉不回来：这次跳过拉取，直接部署（部署完就是新服务了）。");
        } else {
          throw new Error("拉取线上笔记失败，已中止部署：" + (err && err.message ? err.message : err)
            + "\n如果确认线上没有要保留的笔记，加 --skip-pull 可以跳过拉取直接部署（线上还没拉回来的笔记会丢）。");
        }
      }
      if (拉取结果) 拉取汇总(拉取结果, log);
    }
  }

  /* 2. 搭部署包（从零重建 .zcode-site/stage/，超限会抛错） */
  log("搭建部署包…");
  const st = siteStage.buildStage(项目根);
  log("部署包就绪：" + st.stage);
  log("  文件 " + st.文件数 + " 个、" + (st.总字节 / 1024).toFixed(0) + " KB、最大单文件 " + (st.最大单文件字节 / 1024).toFixed(0)
    + " KB（" + st.最大单文件 + "）、最深 " + st.最大深度 + " 层。");

  /* 3. 上传前确认（人工确认不能省） */
  if (!选项.yes) {
    const ok = await 确认上传(
      "将把上面的部署包上传到 ZCode Sites 并发布：知道链接的人都能访问，也能在网页上编辑笔记。确认上传？[y/N] ",
      依赖,
    );
    if (!ok) {
      log("已取消：没有上传任何东西。部署包留在 " + st.stage + "，确认后加 --yes 再运行。");
      return { 取消: true, stage: st.stage };
    }
  }

  /* 4. 调 zcode-site.mjs deploy */
  const cli = 找部署CLI(依赖.环境 || process.env);
  if (!cli) {
    throw new Error("找不到 zcode-site.mjs：设环境变量 ZCODE_SITE_CLI 指到它，或确认 %USERPROFILE%\\.zcode\\cli\\plugins\\cache\\zcode-plugins-official\\zcode-site\\<版本>\\"
      + "scripts\\zcode-site.mjs（0.5.0 及以前）或 …\\<版本>\\skills\\site-deploy\\scripts\\zcode-site.mjs（0.5.1 起）存在。");
  }
  const args = 准备部署参数({ 已关联, 名称: 选项.名称, 前缀: 选项.前缀, 项目根, stage: st.stage });
  log("部署命令：node \"" + cli + "\" " + args.map((a) => (/[\s"]/.test(a) ? "\"" + a + "\"" : a)).join(" "));
  let code;
  let 部署地址 = null;
  if (依赖.运行) {
    const r = await 依赖.运行(cli, args);
    code = r && typeof r === "object" ? r.退出码 : r;
    部署地址 = r && typeof r === "object" ? (r.地址 || null) : null;
  } else {
    const r = await 运行子进程(process.execPath, [cli, ...args], 项目根);
    code = r.退出码;
    部署地址 = r.地址;
  }
  if (code === 2) {
    log("退出码 2：ZCode Sites 未登录或凭据失效。要在 ZCode 会话里运行这个命令（凭据由会话注入到环境变量），或重新登录后再试。");
  }
  if (code !== 0) return { 退出码: code, stage: st.stage };
  if (部署地址) {
    记录站点地址(项目根, 部署地址);
    log("线上地址已记到 " + 地址文件路径(项目根) + "（下次自动拉取优先读它）。");
  } else {
    log("没能从部署输出里取到线上地址；下次自动拉取会去问 zcode-site status。");
  }

  /* 5. 成功：基线 := 这次部署出去的笔记 + 站点文件（清单 / 页面），线上改动以后 pull 按它比对 */
  const 笔记目录 = path.join(项目根, "笔记");
  const 本地 = 读笔记集合(笔记目录, null);
  更新基线(笔记目录, 本地);
  log("基线已更新成这次部署出去的笔记。");
  try {
    const n = 更新站点基线(项目根);
    log("站点基线已记录（页面清单 + 页面 " + n + " 个文件）；线上改的清单 / 页面以后 pull 时按它比对拉回。");
  } catch (err) {
    log("站点基线记录失败（不影响本次部署，下次 pull 会按冲突处理）：" + (err && err.message ? err.message : err));
  }

  /* 6. 线上自检：新实例可能要几秒才起来，最多等半分钟。过 = 首页注入了配置（服务在跑）、
     笔记导出接口通、线上篇数和这次部署出去的对得上。没过不判部署失败（文件已经传上去了），
     但要醒目地说出来——以前要人手工打开站点、看源码里有没有注入那一行才算验过。
     测试注入了 依赖.运行（不真上传）就不做自检；要看自检逻辑的测试用 依赖.线上验证 替掉 */
  if (部署地址) {
    const 自检 = 依赖.线上验证 !== undefined ? 依赖.线上验证 : (依赖.运行 ? null : 验证线上);
    if (自检) {
      try {
        const v = await 自检(部署地址, 依赖);
        if (v.ok) {
          log("线上自检通过（约 " + v.秒 + " 秒）：服务在跑，线上笔记 " + v.篇数 + " 篇、附件 " + v.附件数 + " 个"
            + (v.篇数 === 本地.size ? "，和这次部署出去的一致" : "（这次部署出去 " + 本地.size + " 篇，对不上：线上的数据目录可能是别的版本留下的）") + "。");
        } else {
          log("!! 线上自检没通过（文件已经传上去了，服务可能还在启动）：" + v.问题);
          log("   过一会儿打开 " + 部署地址 + " 确认笔记能编辑；还是不行就重新部署一次。");
        }
      } catch (err) {
        log("!! 线上自检没跑成（不影响本次部署）：" + (err && err.message ? err.message : err));
      }
    }
  }
  log("线上是可编辑的：知道链接的人都能打开，能在网页上改笔记、拼清单、拼页面。线上的改动下次 deploy 前会自动拉回合并。");
  return { 退出码: 0, stage: st.stage };
}

/* 线上自检（2.3.3）：按 取线上包 的口径探一遍——首页有注入的配置、/api/notes/export 通。
   新实例刚起时可能 502 / 超时，每 2 秒再试，最多 30 秒。返回 { ok, 篇数, 附件数, 秒 } 或 { ok: false, 问题 } */
async function 验证线上(站点地址, 依赖 = {}) {
  const 起 = Date.now();
  let 问题 = "";
  for (;;) {
    try {
      const 包 = await 取线上包(站点地址, 依赖);
      return { ok: true, 篇数: 包.笔记.length, 附件数: 包.附件.length, 秒: Math.round((Date.now() - 起) / 1000) };
    } catch (err) {
      问题 = err && err.message ? err.message : String(err);
    }
    if (Date.now() - 起 > 30000) return { ok: false, 问题 };
    await new Promise((r) => setTimeout(r, 2000));
  }
}

/* ---------- 命令行入口 ---------- */

const 用法 = "用法：\n"
  + "  node scripts/notes-sync.js pull <项目目录> --site <线上地址> [--yes]\n"
  + "  node scripts/notes-sync.js deploy <项目目录> [--name <显示名>] [--prefix <域名前缀>] [--site <线上地址>] [--yes] [--skip-pull]\n"
  + "说明：pull 把线上笔记按「以本地为准」三方合并回本地（合并前备份），线上改过的页面清单 / 页面（原型/*.html）\n"
  + "也按部署基线比对拉回（本地没改才直接应用，两边都改了以本地为准并把线上版备份）；deploy 先自动拉取\n"
  + "合并，再搭 .zcode-site/stage/ 部署包（含 构建/ 布局产物），上传前要确认（--yes 跳过提问）。";

function 解析参数(argv) {
  const 布尔 = new Set(["--yes", "--skip-pull"]);
  const 带值 = new Set(["--site", "--name", "--prefix"]);
  const opts = { 位置: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (布尔.has(a)) opts[a.slice(2)] = true;
    else if (带值.has(a)) {
      const v = argv[i + 1];
      if (v === undefined) throw new Error("参数 " + a + " 后面要跟一个值。");
      opts[a.slice(2)] = v;
      i += 1;
    } else if (a.startsWith("--")) throw new Error("不认识的参数：" + a);
    else opts.位置.push(a);
  }
  return opts;
}

async function main(argv) {
  const 命令 = argv[0] || "help";
  if (命令 === "help" || 命令 === "--help" || 命令 === "-h") {
    console.log(用法);
    return 0;
  }
  const opts = 解析参数(argv.slice(1));
  const 项目目录 = opts.位置[0];
  if (!项目目录) throw new Error("缺少 <项目目录>。" + 用法);

  if (命令 === "pull") {
    if (!opts.site) throw new Error("pull 要用 --site <线上地址> 指定部署站点的地址。" + 用法);
    const r = await 执行拉取(项目目录, opts.site);
    拉取汇总(r, console.log);
    return 0;
  }
  if (命令 === "deploy") {
    const r = await 执行部署(项目目录, { 名称: opts.name, 前缀: opts.prefix, 站点: opts.site, yes: opts.yes, skipPull: opts["skip-pull"] });
    return r.取消 ? 0 : (r.退出码 || 0);
  }
  throw new Error("不认识的命令：" + 命令 + "。\n" + 用法);
}

if (require.main === module) {
  main(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  }, (err) => {
    console.error("错误：" + (err && err.message ? err.message : err));
    process.exitCode = 1;
  });
}

module.exports = {
  执行拉取,
  执行部署,
  校验线上地址,
  取令牌从文本,
  取线上包,
  取文本,
  读笔记集合,
  读本地附件,
  重新生成清单,
  更新基线,
  站点三方,
  读站点集合,
  索引页面列表,
  取线上站点文件,
  更新站点基线,
  合法站点路径,
  合并改动日志,
  剥离注入,
  验证线上,
  找部署CLI,
  版本较新,
  派生前缀,
  准备部署参数,
  确认上传,
  保留地址原因,
  合法的线上路径,
  原子写,
  读已记地址,
  记录站点地址,
  地址文件路径,
};
