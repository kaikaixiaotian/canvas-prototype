/** 组件：demo-shell
 *  用途：示例外壳（左侧导航 + 顶栏 + 内容区）。菜单数据只在本文件里改：
 *        菜单要增删、换名字、换跳转，改下面的「菜单」一处，所有用到外壳的页面同时生效。
 *  参数：active="当前激活的菜单名称（和「菜单」里的 名称 对上就高亮）"
 *        title="品牌位显示的系统名"
 *        size="desktop|wide|mobile 预设档位（宽屏加宽侧栏；手机档收起侧栏），不写按 desktop"
 *  变体：无
 *  依赖：组件/公共/令牌.css、组件/公共/基础.css、组件/公共/图标.js、组件/公共/基础.js、组件/公共/路由.js
 *  用法：<demo-shell active="首页" title="示例系统">
 *          …页面内容直接写在这里，会被挪进内容区…
 *          <span slot="top">…顶栏右侧的少量控件（搜索框、头像）…</span>
 *        </demo-shell>
 *        弹窗、抽屉这类浮层不要写在外壳里面，写在外壳标签外面。
 */
(function () {
  "use strict";

  /* —— 菜单数据：只改这里。动作名到 组件/公共/路由.js 里换算成页面 —— */
  var 菜单 = [
    { 图标: "home",    名称: "首页",     动作: "home" },
    { 图标: "user",    名称: "成员管理", 动作: "member.list" },
    { 图标: "setting", 名称: "系统设置", 动作: "settings" },
  ];

  class DemoShell extends HTMLElement {
    connectedCallback() {
      /* 脚本在 </body> 前加载：内容已解析完，直接搭；万一在 <head> 里提前定义，
         页面内容还没解析，等 DOMContentLoaded 再搭 */
      if (this._built) return;
      if (document.readyState === "loading" && !this.childNodes.length) {
        document.addEventListener("DOMContentLoaded", () => this._build(), { once: true });
      } else {
        this._build();
      }
    }

    _build() {
      if (this._built) return;
      this._built = true;
      var active = this.getAttribute("active") || "";
      var title = this.getAttribute("title") || "";
      var size = this.getAttribute("size") || "desktop";

      /* 先把页面写在标签里的内容摘下来，再搭外壳（innerHTML 会清掉原有子节点）。
         带 slot="top" 的进顶栏，其余进内容区 */
      var incoming = Array.prototype.slice.call(this.childNodes);

      var items = 菜单.map(function (m) {
        return '<button type="button" class="demo-shell__item' + (m.名称 === active ? ' is-active' : '') + '" data-go="' + m.动作 + '"' + (m.名称 === active ? ' aria-current="page"' : '') + '>' +
          '<i data-icon="' + m.图标 + '"></i><span class="demo-shell__label ellipsis">' + m.名称 + '</span></button>';
      }).join("");

      this.innerHTML =
        '<div class="demo-shell__root" data-size="' + size + '">' +
          '<aside class="demo-shell__side">' +
            '<div class="demo-shell__brand"><span class="demo-shell__logo"></span><span class="demo-shell__label ellipsis">' + title + '</span></div>' +
            '<nav class="demo-shell__nav" aria-label="' + title + '菜单">' + items + '</nav>' +
          '</aside>' +
          '<div class="demo-shell__main">' +
            '<header class="demo-shell__top">' +
              '<span class="demo-shell__topextra"><slot name="top"></slot></span>' +
            '</header>' +
            '<div class="demo-shell__body"><slot></slot></div>' +
          '</div>' +
        '</div>';

      /* 不启用 Shadow DOM：slot 只是内容挂载点，把摘下来的内容挪回去 */
      var topSlot = this.querySelector('slot[name="top"]');
      var bodySlot = this.querySelector('slot:not([name])');
      incoming.forEach(function (node) {
        var name = node.getAttribute && node.getAttribute("slot");
        (name === "top" ? topSlot : bodySlot).appendChild(node);
      });

      if (window.基础) window.基础.fillIcons(this);
    }
  }

  customElements.define("demo-shell", DemoShell);
})();
