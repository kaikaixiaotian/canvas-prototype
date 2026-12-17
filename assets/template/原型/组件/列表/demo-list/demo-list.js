/** 组件：demo-list
 *  用途：示例业务列表（标题栏 + 行插槽 + 空状态）。演示组件的三件事：
 *        内容走插槽（行直接写在标签里）、参数只传状态和身份、状态变体（空状态）不复制底页。
 *  参数：title="列表标题"
 *        state="ok|empty；empty 显示空状态（图标 + 文案），不写按 ok"
 *  变体：empty（空状态：state="empty"）
 *  依赖：组件/公共/令牌.css、组件/公共/基础.css、组件/公共/图标.js、组件/公共/基础.js
 *  用法：<demo-list title="成员列表">
 *          <span slot="actions"><button class="btn btn--secondary btn--sm">导出</button></span>
 *          …行写在这里，直接用 .list-row…
 *        </demo-list>
 *        空状态：<demo-list title="成员列表" state="empty">（行不用删，组件只显示空状态）
 */
(function () {
  "use strict";

  class DemoList extends HTMLElement {
    connectedCallback() {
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
      var title = this.getAttribute("title") || "";
      var state = this.getAttribute("state") || "ok";

      /* 先把页面写在标签里的内容摘下来，再搭组件（innerHTML 会清掉原有子节点） */
      var incoming = Array.prototype.slice.call(this.childNodes);

      this.innerHTML =
        '<section class="demo-list">' +
          '<header class="demo-list__head">' +
            '<h2 class="demo-list__title ellipsis" data-x-路径="@title">' + title + '</h2>' +
            '<span class="demo-list__actions"><slot name="actions"></slot></span>' +
          '</header>' +
          '<div class="demo-list__body">' +
            (state === "empty"
              ? '<div class="demo-list__empty"><i data-icon="search"></i><p>没有找到相关内容</p></div>'
              : '<slot></slot>') +
          '</div>' +
        '</section>';

      /* 不启用 Shadow DOM：slot 只是内容挂载点，把摘下来的内容挪回去：
         带 slot="actions" 的进标题栏，其余进列表体 */
      var actionsSlot = this.querySelector('slot[name="actions"]');
      var bodySlot = this.querySelector('slot:not([name])');
      incoming.forEach(function (node) {
        var name = node.getAttribute && node.getAttribute("slot");
        if (name === "actions") { if (actionsSlot) actionsSlot.appendChild(node); }
        else if (bodySlot) bodySlot.appendChild(node);
        /* 空状态时没有默认插槽：普通内容不挂载、不报错，切回正常状态会随组件重建再放回来 */
      });

      if (window.基础) window.基础.fillIcons(this);
    }
  }

  customElements.define("demo-list", DemoList);
})();
