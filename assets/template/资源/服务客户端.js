/* 画布页对本地服务的报活客户端：关掉最后一个画布标签后，本地服务靠它知道
   「浏览器都关了」并自动退出（见 资源/本地服务.js 的「关标签自动退出」）。
   只在页面被本地服务注入了 window.画布本地服务（令牌 + 心跳毫秒）时工作：
   - 生成一个随机客户端 id；
   - 立即并且每 心跳毫秒 POST /api/ping（请求头带令牌和客户端 id）；
   - 页面从隐藏变回显示（visibilitychange）、或从 bfcache 恢复（pageshow 且
     event.persisted 为真）时立即补报一次；
   - 页面关闭（pagehide 且不是 bfcache 回存）用 navigator.sendBeacon 发
     POST /api/bye（请求体 JSON：令牌、客户端 id——sendBeacon 发不了自定义请求头）；
   - 页面可见时**连续两次**报活失败（fetch 被拒绝——本地服务没在跑了）才在页面顶部
     显示一条不挡操作的提示，之后的报活成功了就收起（一次失败可能是网络切换、
     扩展拦截、浏览器离线模式，不提示以免误报）；页面不可见时不显示。线上模式
     （配置里带 线上: true）提示文字不一样：没有「双击启动器」这一说。
   - 所有失败都静默（不往控制台留报错）。
   window.画布本地服务 不存在时（file:// 双击打开、用 scripts/serve.js 预览、测试）：
   什么都不做，不发任何请求。不往 window 上挂任何东西。

   ▍令牌续期（2.3.3，window.画布服务）
   令牌是服务进程启动时定的。服务重启过（本地：重新双击启动器；线上：实例闲置被回收后
   重新拉起、重新部署）之后，页面里注入的令牌就作废了，写接口一律 403——以前的表现在
   用户那里就是「之前能保存，过一会儿提示保存失败：本地服务已停止，内容留在草稿里」，
   刷新页面才恢复。现在：
   - 心跳回 403 = 令牌作废 → GET /api/canvas-token 取当前令牌，写回
     window.画布本地服务.令牌（各处都是用的时候才读这个字段，改这一处全跟上）；
   - 画布服务.请求(url, opts)：带令牌发请求，403 时刷新一次令牌、原样重发一遍再返回；
     笔记保存 / 附件上传、拼清单、拼页面、导出取笔记都走它。
   并发的刷新共用一次请求。取不到新令牌（服务真的停了）就照旧失败，由调用方提示。 */
(function () {
  "use strict";
  /* 提示文案集中在顶部常量里，实例化（多语言）时翻译——和 NOTES_STRINGS 同样的约定 */
  var SERVICE_DOWN_TEXT = "本地服务已停止，卡片和页面链接会打不开：请重新双击项目里的启动器。";
  var SERVICE_DOWN_TEXT_ONLINE = "和服务器的连接中断了，正在重试：卡片和页面链接可能暂时打不开，笔记先留在草稿里。";

  var cfg = window.画布本地服务;
  if (!cfg || typeof cfg.令牌 !== "string" || !cfg.令牌) return;

  var clientId = "";
  try {
    var buf = new Uint8Array(16);
    (window.crypto || {}).getRandomValues(buf);
    for (var i = 0; i < buf.length; i += 1) clientId += buf[i].toString(16).padStart(2, "0");
  } catch (err) {
    clientId = String(Date.now()) + "-" + Math.floor(Math.random() * 1e9);
  }

  var ms = Number(cfg.心跳毫秒) > 0 ? Number(cfg.心跳毫秒) : 5000;
  var closed = false;
  var failureStreak = 0;        /* 连续报活失败次数：连续两次才显示提示条 */
  var banner = null;

  var showBanner = function () {
    if (document.hidden || banner) return;
    banner = document.createElement("div");
    banner.style.cssText = "position:fixed;top:0;left:50%;transform:translateX(-50%);" +
      "max-width:70vw;z-index:2147483647;background:#fff7e6;color:#873800;" +
      "border:1px solid #ffd591;border-radius:8px;box-shadow:0 4px 12px rgba(0,0,0,.15);" +
      "padding:8px 20px;font:13px/1.6 system-ui,-apple-system,'Segoe UI',sans-serif;" +
      "text-align:center;pointer-events:none;";
    banner.textContent = cfg.线上 ? SERVICE_DOWN_TEXT_ONLINE : SERVICE_DOWN_TEXT;
    (document.body || document.documentElement).appendChild(banner);
  };
  var hideBanner = function () {
    if (banner && banner.parentNode) { banner.parentNode.removeChild(banner); }
    banner = null;
  };

  /* ===== 令牌续期 ===== */
  var 刷新中 = null;
  var 刷新令牌 = function () {
    if (刷新中) return 刷新中;
    var p = fetch("/api/canvas-token", { method: "GET", cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        if (j && j.ok === true && typeof j.令牌 === "string" && j.令牌) { cfg.令牌 = j.令牌; return true; }
        return false;
      })
      .catch(function () { return false; });
    刷新中 = p;
    var 收尾 = function () { if (刷新中 === p) 刷新中 = null; };
    p.then(收尾, 收尾);
    return p;
  };
  /* 带令牌的请求：403（令牌作废）就刷新一次令牌、原样重发一遍再返回；其余照常返回响应。
     opts 同 fetch；调用方自己带的 x-canvas-token 会被换成当前令牌。
     请求体必须是能重发的（字符串 / FormData / Blob）——项目里的调用都是字符串 */
  var 请求 = function (url, opts) {
    var base = opts || {};
    var 发 = function () {
      var o = {};
      for (var k in base) o[k] = base[k];
      o.headers = Object.assign({}, base.headers || {}, { "x-canvas-token": cfg.令牌 });
      if (o.cache === undefined) o.cache = "no-store";
      return fetch(url, o);
    };
    return 发().then(function (r) {
      if (r.status !== 403) return r;
      return 刷新令牌().then(function (ok) { return ok ? 发() : r; });
    });
  };
  window.画布服务 = { 令牌: function () { return cfg.令牌; }, 刷新令牌: 刷新令牌, 请求: 请求 };

  var ping = function () {
    if (closed) return;
    try {
      fetch("/api/ping", {
        method: "POST",
        headers: { "x-canvas-token": cfg.令牌, "x-canvas-client": clientId },
        body: "",
        keepalive: true,
      }).then(function (r) {
        /* 403 = 令牌作废（服务重启过）：取新令牌，下一次报活就用新的；服务本身还在 */
        if (r.status === 403) 刷新令牌();
        /* 服务还在（404/403 之类也算「在」）：连续失败清零、收起提示条 */
        failureStreak = 0;
        hideBanner();
      }).catch(function () {
        /* fetch 被拒绝 = 本地服务不在了。连续两次失败才显示；页面不可见时先记着，
           转可见时若已连续失败两次再显示 */
        failureStreak += 1;
        if (failureStreak >= 2 && !document.hidden) showBanner();
      });
    } catch (err) { /* 静默 */ }
  };

  var bye = function () {
    if (closed) return;
    closed = true;
    clearInterval(timer);
    try {
      var body = JSON.stringify({ 令牌: cfg.令牌, 客户端: clientId });
      if (navigator.sendBeacon) {
        navigator.sendBeacon("/api/bye", new Blob([body], { type: "application/json" }));
      } else {
        fetch("/api/bye", { method: "POST", body: body, keepalive: true }).catch(function () {});
      }
    } catch (err) { /* 静默 */ }
  };

  ping();
  var timer = setInterval(ping, ms);
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) return;
    if (failureStreak >= 2) showBanner();   /* 唤醒后：已连续失败过两次就先立起来，报活成功再收 */
    ping();
  });
  window.addEventListener("pageshow", function (event) {
    /* 从 bfcache 恢复（persisted = true）：这期间报活早就停了，立即补一次 */
    if (event && event.persisted) ping();
  });
  window.addEventListener("pagehide", function (event) {
    /* persisted = bfcache 回存：页面还会回来，不发告别 */
    if (event && event.persisted) return;
    bye();
  });
})();
