/* 页面骨架（2.3）：new 建新项目、new-page 建新页面、拼页面新建页面时写进项目的 HTML 文本。纯函数，不碰磁盘。
   浏览器与 Node 共用，放在模板里——拼页面（资源/页面拼装台.js）新建的页面和 CLI new-page 写出来的是同一份骨架。
   页面是普通 HTML，结构用套件组件（资源/套件/，参数见 references/套件目录.md）：
   桌面页 = x-shell（菜单在 组件/公共/菜单.js）+ x-page-head + x-card；手机页（宽 < 600）不带外壳，用 x-nav 顶栏。 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.页面骨架 = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function esc(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  /* 页面骨架。opts = { 名称, 尺寸, 组件（可选：已登记的项目组件，当根元素）, 标题（可选）, 正文（可选：放进卡片的 HTML）, 附注（可选：写在页头下面的说明） } */
  function 占位页(opts) {
    opts = opts || {};
    const 名称 = String(opts.名称 || "");
    const 尺寸 = /^\d{2,5}x\d{2,5}$/.test(String(opts.尺寸 || "")) ? String(opts.尺寸) : "1440x900";
    const 手机 = Number(尺寸.split("x")[0]) < 600;
    const 组件 = opts.组件 ? String(opts.组件) : "";
    const 标题 = String(opts.标题 || 名称);
    const 正文 = opts.正文 || "<p>把页面内容写在这里：结构用套件组件搭，数据放数据块，跳转写目标页名（data-go=\"页面名\"）。</p>";
    const open = 组件 ? "<" + 组件 + ' title="' + esc(标题) + '" data-note="root">' : (手机 ? "<x-col>" : '<x-shell active="' + esc(名称) + '" data-note="shell">');
    const close = 组件 ? "</" + 组件 + ">" : (手机 ? "</x-col>" : "</x-shell>");
    const 顶栏 = 手机 && !组件 ? '<x-nav title="' + esc(标题) + '" data-note="nav"></x-nav>' : "";
    const 页头 = 手机 ? "" : '<x-page-head title="' + esc(标题) + '" data-note="page-head"' + (opts.附注 ? ' desc="' + esc(opts.附注) + '"' : "") + '></x-page-head>';
    const 说明 = opts.附注 && 手机 ? '<x-banner tone="info">' + esc(opts.附注) + '</x-banner>' : "";
    /* 提示条（x-banner）是固定顶部的浮层、不占页面布局：写在 body 层（外壳之后，和状态浮层同一层），不塞进外壳内容区 */
    return [
      "<!DOCTYPE html>",
      '<html lang="zh-CN" data-zcode-design data-page-name="' + esc(名称) + '" data-page-size="' + esc(尺寸) + '">',
      "<head>",
      '<meta charset="UTF-8">',
      '<meta name="viewport" content="width=device-width, initial-scale=1">',
      "<title>" + esc(名称) + "</title>",
      '<link rel="stylesheet" href="组件/公共/令牌.css">',
      '<link rel="stylesheet" href="组件/公共/基础.css">',
      '<link rel="stylesheet" href="../资源/套件/套件.css">',
      '<script src="组件/公共/菜单.js"></script>',
      "</head>",
      "<body>",
      open,
      顶栏,
      页头,
      '<x-card title="页面内容" data-note="content">',
      正文,
      "</x-card>",
      close,
      说明,
      '<script src="组件/公共/图标.js"></script>',
      '<script src="组件/公共/跳转.js"></script>',
      '<script src="组件/公共/基础.js"></script>',
      '<script src="../资源/套件/套件.js"></script>',
      "</body>",
      "</html>",
      "",
    ].filter((l) => l !== "").join("\n");
  }

  return { 占位页, esc };
});
