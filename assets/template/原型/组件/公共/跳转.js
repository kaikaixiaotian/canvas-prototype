/* ============================================================
   跳转：页面和组件里的跳转只写目标页名（<button data-go="示例-详情">），
   由 组件/公共/基础.js 委托到 window.跳转，在这里按 页面清单.js 换成地址。所以：
   - 页面里不出现 .html 路径，页面改名 / 挪位置只改清单；
   - 页名 = 页面文件名去掉扩展名（原型/示例-详情.html → 示例-详情）；清单里那张卡的「名称」也认；
   - 要进某个状态：再加 data-params="scene=状态名"（清单里登记 原型/审批.html?scene=done 的那张卡）；
   - 清单里没有、但 原型/<页名>.html 存在的页面也打得开（画布上看不到这次跳转，体检会提醒）；
     都没有时在控制台提示，体检报 data-go 的目标不存在。
   画布上导出的单文件 HTML 自己接管跳转（不读这里的清单），不用改本文件。
   ============================================================ */
(function () {
  "use strict";

  /* 页面清单.js 在项目根：本文件在 原型/组件/公共/ 下，往上三级才是（公共 → 组件 → 原型 → 根）。
     按本文件的地址算，页面放在哪一层都找得到；拿不到本文件地址时按页面在 原型/ 下的相对路径 */
  var me = document.currentScript;
  var 清单地址 = me && me.src ? new URL("../../../页面清单.js", me.src).href : "../页面清单.js";

  /* 清单还没加载（页面没有另外引入）就补一个 script：页面的脚本在 body 末尾，点击发生在加载之后 */
  function 载清单() {
    if (window.画布清单 || window.__画布导出) return;
    var s = document.createElement("script");
    s.src = 清单地址;
    s.async = false;
    document.head.appendChild(s);
  }

  /* 原型/示例-首页.html?scene=done → 示例-首页 */
  function 页名(文件) {
    var s = String(文件 || "").split("?")[0];
    return s.slice(s.lastIndexOf("/") + 1).replace(/\.(html|page\.js)$/i, "");
  }

  /* 清单里的文件路径相对项目根（原型/xx.html）；页面在 原型/ 下，所以加 ../ */
  function 地址(文件) {
    var f = String(文件 || "");
    return "../" + f;
  }

  /* 页名（或卡片名称）→ 清单里的页面条目；从前往后找第一张：底页排在状态卡前面时，页名指到底页 */
  function 查找(键) {
    var 框们 = (window.画布清单 && window.画布清单.流程框) || [];
    var 按名称 = null;
    for (var i = 0; i < 框们.length; i += 1) {
      var 页们 = (框们[i] && 框们[i].页面) || [];
      for (var j = 0; j < 页们.length; j += 1) {
        var p = 页们[j];
        if (!p || typeof p !== "object") continue;
        if (页名(p.文件) === 键) return { 文件: p.文件, 名称: p.名称 };
        if (!按名称 && String(p.名称 || "").trim() === 键) 按名称 = { 文件: p.文件, 名称: p.名称 };
      }
    }
    return 按名称;
  }

  /* 跳转(页名, 参数)：参数可选，如 跳转('审批', 'scene=done')。
     页面里一般不用调它——写 <button data-go="审批" data-params="scene=done"> */
  window.跳转 = function (页名_, 参数) {
    var 键 = String(页名_ === undefined || 页名_ === null ? "" : 页名_).trim();
    if (!键) return;
    var p = 查找(键);
    var 到 = p ? 地址(p.文件) : "";
    if (!p) {
      /* 清单外的页面：同目录下有这个文件也打开（体检会提醒把它登记进清单） */
      到 = 键 + ".html";
      console.warn("[跳转] 页面清单里没有「" + 键 + "」：按同目录的 " + 到 + " 打开；画布上看不到这次跳转");
    }
    /* 「到」可能自带查询串（?scene=…），带参数时要接 & 而不是再拼一个 ? */
    location.href = 到 + (参数 ? (到.indexOf("?") >= 0 ? "&" : "?") + 参数 : "");
  };

  载清单();
})();
