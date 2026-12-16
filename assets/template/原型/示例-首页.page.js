/* 声明式页面示例（2.0 默认轨道）：页面 = 组件树 JSON，由 资源/声明页.js 统一渲染，
   与 HTML 逃生页共用卡片 / 笔记 / 快照 / 导出 / 体检管线。
   可在 资源/页面拼装台.html 中可视化编辑；节点字段见 docs/页面schema.md。 */
window.画布页面 = {
  名称: '示例-首页',
  尺寸: '1440x900',
  根: {
    组件: 'demo-shell',
    属性: { active: '首页', title: '2.0 示例系统' },
    备注: 'shell',
    插槽: {
      top: [
        { 标签: 'span', 类: 'tag tag--brand', 文本: '声明式页面' },
      ],
    },
    子级: [
      {
        标签: 'div',
        样式: 'display:flex;align-items:flex-start;justify-content:space-between;gap:var(--space-4);margin-bottom:var(--space-5)',
        子级: [
          {
            标签: 'div',
            子级: [
              {
                标签: 'h1',
                文本: '示例首页',
                样式: 'margin:0;font-size:var(--font-3xl);line-height:1.3;font-weight:600',
              },
              {
                标签: 'p',
                文本: '这是声明式页面：组件树 JSON 由统一渲染器渲染。选中卡片后可在页面拼装台里改属性、加组件、挂笔记。',
                样式: 'margin:var(--space-2) 0 0;font-size:var(--font-sm);color:var(--ink-600)',
              },
            ],
          },
          {
            标签: 'button',
            类: 'btn btn--primary',
            备注: 'btn-detail',
            属性: { 'data-go': 'member.detail' },
            子级: [
              { 标签: 'i', 属性: { 'data-icon': 'arrow-right' } },
              { 文本: '查看详情' },
            ],
          },
        ],
      },
      {
        标签: 'div',
        样式: 'display:grid;grid-template-columns:repeat(3,1fr);gap:var(--space-4);margin-bottom:var(--space-5)',
        子级: [
          {
            标签: 'div',
            类: 'card',
            样式: 'padding:var(--space-4) var(--space-5)',
            子级: [
              { 标签: 'div', 文本: '待办事项', 样式: 'font-size:var(--font-xs);color:var(--ink-600)' },
              { 标签: 'div', 文本: '12', 样式: 'margin-top:var(--space-2);font-size:var(--font-4xl);font-weight:600;line-height:1.2' },
              { 标签: 'div', 文本: '今天到期 3 件', 样式: 'margin-top:var(--space-1);font-size:var(--font-xs);color:var(--ink-400)' },
            ],
          },
          {
            标签: 'div',
            类: 'card',
            样式: 'padding:var(--space-4) var(--space-5)',
            子级: [
              { 标签: 'div', 文本: '成员总数', 样式: 'font-size:var(--font-xs);color:var(--ink-600)' },
              { 标签: 'div', 文本: '46', 样式: 'margin-top:var(--space-2);font-size:var(--font-4xl);font-weight:600;line-height:1.2' },
              { 标签: 'div', 文本: '本周新增 2 人', 样式: 'margin-top:var(--space-1);font-size:var(--font-xs);color:var(--ink-400)' },
            ],
          },
          {
            标签: 'div',
            类: 'card',
            样式: 'padding:var(--space-4) var(--space-5)',
            子级: [
              { 标签: 'div', 文本: '本周活跃', 样式: 'font-size:var(--font-xs);color:var(--ink-600)' },
              { 标签: 'div', 文本: '86%', 样式: 'margin-top:var(--space-2);font-size:var(--font-4xl);font-weight:600;line-height:1.2' },
              { 标签: 'div', 文本: '比上周 +5%', 样式: 'margin-top:var(--space-1);font-size:var(--font-xs);color:var(--ink-400)' },
            ],
          },
        ],
      },
      {
        组件: 'demo-list',
        属性: { title: '成员列表' },
        备注: 'member-list',
        插槽: {
          actions: [
            {
              标签: 'button',
              类: 'btn btn--secondary btn--sm',
              子级: [
                { 标签: 'i', 属性: { 'data-icon': 'search' } },
                { 文本: '筛选' },
              ],
            },
            { 标签: 'button', 类: 'btn btn--secondary btn--sm', 文本: '导出' },
          ],
        },
        子级: [
          {
            标签: 'div',
            类: 'list-row',
            子级: [
              { 标签: 'span', 类: 'avatar', 文本: '林' },
              {
                标签: 'div',
                类: 'list-row__main',
                子级: [
                  { 标签: 'div', 类: 'list-row__title', 文本: '林晓' },
                  { 标签: 'div', 类: 'list-row__desc', 文本: '产品设计部 · 产品经理' },
                ],
              },
              { 标签: 'span', 类: 'tag tag--success', 文本: '在职' },
              {
                标签: 'button',
                类: 'btn btn--ghost btn--sm',
                属性: { 'data-go': 'member.detail' },
                子级: [
                  { 文本: '查看详情' },
                  { 标签: 'i', 属性: { 'data-icon': 'arrow-right' } },
                ],
              },
            ],
          },
          {
            标签: 'div',
            类: 'list-row',
            子级: [
              { 标签: 'span', 类: 'avatar', 文本: '周' },
              {
                标签: 'div',
                类: 'list-row__main',
                子级: [
                  { 标签: 'div', 类: 'list-row__title', 文本: '周远' },
                  { 标签: 'div', 类: 'list-row__desc', 文本: '研发部 · 后端工程师' },
                ],
              },
              { 标签: 'span', 类: 'tag tag--success', 文本: '在职' },
              {
                标签: 'button',
                类: 'btn btn--ghost btn--sm',
                属性: { 'data-go': 'member.detail' },
                子级: [
                  { 文本: '查看详情' },
                  { 标签: 'i', 属性: { 'data-icon': 'arrow-right' } },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
  状态: {
    done: {
      浮层: {
        标签: 'div',
        类: 'modal-mask',
        属性: { id: 'done-dialog', role: 'dialog', 'aria-label': '提交完成' },
        子级: [
          {
            标签: 'div',
            类: 'modal',
            样式: 'min-width:380px',
            子级: [
              {
                标签: 'div',
                类: 'modal__body',
                样式: 'text-align:center',
                子级: [
                  { 标签: 'h2', 文本: '提交完成', 样式: 'margin:0 0 var(--space-2);font-size:var(--font-xl)' },
                  {
                    标签: 'p',
                    文本: '这是 ?scene=done 状态浮层：同一份声明页定义，按参数追加在底页之上。',
                    样式: 'margin:0 0 var(--space-4);color:var(--ink-600);font-size:var(--font-sm)',
                  },
                  { 标签: 'button', 类: 'btn btn--primary', 属性: { 'data-go': 'home' }, 文本: '返回首页' },
                ],
              },
            ],
          },
        ],
      },
    },
  },
};
