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
     扩展拦截、浏览器离线模式，不提示以免误报）；页面不可见时不显示。
   - 所有失败都静默（不往控制台留报错）。
   window.画布本地服务 不存在时（file:// 双击打开、用 scripts/serve.js 预览、测试）：
   什么都不做，不发任何请求。不往 window 上挂任何东西。 */
(function () {
  "use strict";
  /* 提示文案集中在顶部常量里，实例化（多语言）时翻译——和 NOTES_STRINGS 同样的约定 */
  var SERVICE_DOWN_TEXT = "本地服务已停止，卡片和页面链接会打不开：请重新双击项目里的启动器。";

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
    banner.textContent = SERVICE_DOWN_TEXT;
    (document.body || document.documentElement).appendChild(banner);
  };
  var hideBanner = function () {
    if (banner && banner.parentNode) { banner.parentNode.removeChild(banner); }
    banner = null;
  };

  var ping = function () {
    if (closed) return;
    try {
      fetch("/api/ping", {
        method: "POST",
        headers: { "x-canvas-token": cfg.令牌, "x-canvas-client": clientId },
        body: "",
        keepalive: true,
      }).then(function () {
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
