/* ═══════════════════════════════════════════════════════════
   笔记编辑器：笔记区富编辑的第三方编辑器界面层（重构方案第 8 节第 4 步）。
   内核是 Milkdown kit 7.25.0（MIT，预编译产物在 资源\编辑器\milkdown\，版本
   来源见那里的 版本与来源.txt）；格式适配在 资源\笔记适配.js（解析、显示、
   写回——窗口只认 Markdown 写法，不管界面）。画布侧（画布-笔记编辑.js）只认
   本文件的接口，不知道底下是哪个编辑器：

   window.笔记编辑器 = {
     名称: 'milkdown-kit',
     加载(): Promise<void>              —— 按需注入 milkdown-kit.js 和
                                            milkdown-components.css（地址相对
                                            本脚本自身解析），幂等；失败 reject
                                            （可重试）
     创建(容器, 选项): Promise<编辑器实例>
   }
   选项 = {
     初始值                              —— 整篇 Markdown 源码（正文是唯一的事实）
     变更(源码, 之前)                    —— 正文更新（0.6 秒防抖的保存链由调用方接）
     可编辑()                            —— 返回 false 时只读（不传默认可编辑）
     嵌入地址(node)                      —— 片段块 / 页面嵌入的 iframe 地址
                                            （node.attrs 有 kind 和 value）；页面嵌入
                                            返回空串 = 不加载（地址不是项目里的页面）
     图片地址(src)                       —— 白名单内图片的显示地址（只管显示）
     提示(文本)                          —— 界面层的一句提示（链接地址没过白名单
                                            被拒绝时）
     粘贴(载荷, 实例)                    —— 粘贴里认出的图片 / HTML 片段交出去
                                            （上传成附件再插回来，见调用方）
   }
   载荷 = { 片段: "<HTML 或 null>", 图片: [File, …] }
   编辑器实例 = {
     取值()                              —— 当前正文（整篇 Markdown）
     设值(源码)                          —— 整篇替换
     聚焦() / 失焦() / 只读(flag) / 销毁()
     弹层开着() / 关弹层()               —— Esc 两段式用；本步先返回 false / 空操作，
                                            选中气泡、插入菜单、链接浮层的界面在
                                            下一步做的时候填
     插入图片(地址)                      —— 光标处插一篇 ![](地址)（粘贴上传用）
     插入片段(标识)                      —— 光标处插一段 ```x-html 片段块（粘贴上传用）
     光标在末尾()                        —— 光标是否停在文档末尾（末尾常驻空段落里也算）
     编辑器 / 视图                       —— Milkdown Editor / ProseMirror EditorView
                                            （测试取 ctx、dispatch 用）
   }
   不再有 读物度量 / 编辑度量 / 光标落在 / 光标置于 / 设色 / 插入文本——
   这些是段级就地编辑（约定第 12 节）的服务，整篇所见即所得不再需要。

   ▍形态
   整篇一个文档：面板打开就是排好版的笔记，点哪里光标就在哪里，直接打字。
   没有编辑框、没有蓝框、没有「提交后重绘」。空文档显示占位「在这里写笔记…」
   （文案走 window.画布笔记.NOTES_STRINGS，LOCALIZE 同一张表）。文档末尾常驻
   一个空段落方便接着写（kit 的 trailing 插件）；空段落不进文件——保存链在
   变更回调里去掉末尾空行（见 画布-笔记编辑.js 的 去尾空行）。

   ▍界面组件（Crepe 的，MIT；样式表 milkdown-components.css 随 加载() 注入）
   列表标签（无序圆点 / 有序序号 / 任务勾选框）、表格行列控件（拖动手柄、对齐、
   增删行列）、链接浮层（预览 + 编辑）。图标是 Crepe 的 SVG，配色从面板的
   --np-fg / --np-bg 派生（画布.css 的 .note-prose 一节）。选中气泡、插入菜单
   的界面在下一步做（插件骨架 plugin-tooltip / plugin-slash 已在产物里）。

   ▍快捷键（Milkdown 已有的不用重绑：粗体斜体、撤销重做、列表引用这些）
   —— Ctrl+Shift+X 删除线：kit 内置的删除线键位不是它，这里另绑（内核自己的
      键位照旧，不摘）。
   —— Ctrl+K 链接：内核没有默认键位。有选区时给选区加空链接并进入链接浮层的
      编辑态（界面在下一步完善）。
   —— Ctrl+S 归调用方（画布-笔记编辑.js 按编辑焦点拦）。
   ▍链接地址在界面层的校验：内核的 SetLink 命令放行 tel / ftp（显示层已收窄成
   不可点），但界面不该让用户存一个点不了的链接。链接浮层确认时走 commandsCtx
   的 SetLink 命令，这里包一层：地址不在白名单内（http / https / mailto / #锚点 /
   _附件/）就不提交并经 选项.提示 说一句。文档模型不受影响——白名单外的地址
   照旧按适配层的规则画成不可点的文字。
   ▍粘贴（对等原 Cherry 封装，约定第 4 节）：图片文件 → 选项.粘贴 交调用方上传
   成附件并以 ![](_附件/…) 插回；.html 文件、以 < 开头的纯文本 → 片段块；
   网页 / Word 的富文本只剩纯文字（编辑器自己复制的内容除外——ProseMirror
   在自己的剪贴板 HTML 里带 data-pm-slice 标记，照常解析，笔记内复制粘贴
   保留格式）。拦截经 editorViewOptionsCtx 的 handlePaste 做（ProseMirror 的
   视图属性，比 DOM 监听可靠——DOM 捕获拦不住 ProseMirror 自己的 paste 处理）。
   ▍在被缩放的容器里（约定 11.3 已随面板尺寸方案作废）：本层不再做任何缩放
   补偿——字号是固定的（画布.css 的 .note-prose），气泡定位在下一步的界面里做。

   加载顺序：index.html 里在 画布-笔记.js、画布-笔记编辑.js 之后（画布侧只在
   能编辑时才调 加载()/创建()；加载失败调用方退回只读渲染）。内核和适配层
   （资源/笔记适配.js）都由 加载() 按需注入，index.html 不引它们——适配层在
   加载时要读 window.MilkdownKit，必须等内核就位（顺序在 加载() 里保证）。
   ═══════════════════════════════════════════════════════════ */
(() => {
  /* ===== 库地址：相对本脚本自身解析 ===== */
  const 脚本地址 = (document.currentScript && document.currentScript.src) ||
    (() => { const s = document.querySelector('script[src$="笔记编辑器.js"]'); return s ? s.src : ''; })();
  if (!脚本地址) console.warn('[笔记编辑器] 找不到自身脚本地址，第三方库可能加载不出来');
  const 库基址 = new URL('编辑器/milkdown/', 脚本地址 || 'file:///');

  /* ===== 文案（和现有文案集中在 画布-笔记.js 的 NOTES_STRINGS，LOCALIZE 同一张表；
     独立测试页里没有 画布笔记，落到兜底文案只影响占位和提示） ===== */
  const NOTES = (window.画布笔记 && window.画布笔记.NOTES_STRINGS) || {};

  let 加载任务 = null;               /* 加载() 的幂等 Promise；失败时置回 null 以便重试 */

  /* ===== 按需加载：组件样式 → 内核脚本 → 适配层，都只注一次 =====
     适配层（资源/笔记适配.js）在加载时要读 window.MilkdownKit 的命名空间，
     所以必须等内核 onload 之后再注；顺序由这里的回调链保证。index.html 不引
     适配层——它和内核一样按需加载（file:// 的只读场景一个字节都不下载） */
  function 注样式(文件名) {
    const href = new URL(文件名, 库基址).href;
    if (document.querySelector('link[data-note-editor-lib="' + 文件名 + '"]')) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.dataset.noteEditorLib = 文件名;
    document.head.appendChild(link);
  }
  function 加载() {
    if (加载任务) return 加载任务;
    加载任务 = new Promise((resolve, reject) => {
      /* 失败就把 加载任务 置回 null：下次 加载() 重新尝试，不用刷新页面 */
      const 失败 = (err) => { 加载任务 = null; reject(err); };
      try {
        注样式('milkdown-components.css');
      } catch (err) {
        失败(new Error('[笔记编辑器] 样式注入失败：' + (err && err.message)));
        return;
      }
      if (window.MilkdownKit && window.笔记适配) { resolve(); return; }
      const js地址 = new URL('milkdown-kit.js', 库基址).href;
      const 脚本 = document.createElement('script');
      脚本.src = js地址;
      脚本.async = false;
      脚本.onload = () => {
        if (!window.MilkdownKit) { 失败(new Error('[笔记编辑器] ' + js地址 + ' 载入后没有 window.MilkdownKit')); return; }
        if (window.笔记适配) { resolve(); return; }
        const 适配地址 = new URL('笔记适配.js', 脚本地址 || 'file:///').href;
        const 适配脚本 = document.createElement('script');
        适配脚本.src = 适配地址;
        适配脚本.async = false;
        适配脚本.onload = () => {
          if (window.笔记适配) resolve();
          else 失败(new Error('[笔记编辑器] ' + 适配地址 + ' 载入后没有 window.笔记适配'));
        };
        适配脚本.onerror = () => 失败(new Error('[笔记编辑器] 适配层加载失败：' + 适配地址));
        document.head.appendChild(适配脚本);
      };
      脚本.onerror = () => 失败(new Error('[笔记编辑器] 第三方库加载失败：' + js地址));
      document.head.appendChild(脚本);
    });
    return 加载任务;
  }

  /* ===== 界面组件的图标（Crepe 的，MIT） ===== */
  const 图标 = {
    bulletIcon: "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"24\" height=\"24\" viewBox=\"0 0 24 24\" > <circle cx=\"12\" cy=\"12\" r=\"3\" /> </svg>",
    checkBoxCheckedIcon: "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"24\" height=\"24\" viewBox=\"0 0 24 24\" > <path d=\"M19 3H5C3.9 3 3 3.9 3 5V19C3 20.1 3.9 21 5 21H19C20.1 21 21 20.1 21 19V5C21 3.9 20.1 3 19 3ZM10.71 16.29C10.32 16.68 9.69 16.68 9.3 16.29L5.71 12.7C5.32 12.31 5.32 11.68 5.71 11.29C6.1 10.9 6.73 10.9 7.12 11.29L10 14.17L16.88 7.29C17.27 6.9 17.9 6.9 18.29 7.29C18.68 7.68 18.68 8.31 18.29 8.7L10.71 16.29Z\" /> </svg>",
    checkBoxUncheckedIcon: "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"24\" height=\"24\" viewBox=\"0 0 24 24\" > <path d=\"M18 19H6C5.45 19 5 18.55 5 18V6C5 5.45 5.45 5 6 5H18C18.55 5 19 5.45 19 6V18C19 18.55 18.55 19 18 19ZM19 3H5C3.9 3 3 3.9 3 5V19C3 20.1 3.9 21 5 21H19C20.1 21 21 20.1 21 19V5C21 3.9 20.1 3 19 3Z\" /> </svg>",
    plusIcon: "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"24\" height=\"24\" viewBox=\"0 0 24 24\" > <path d=\"M18 13H13V18C13 18.55 12.55 19 12 19C11.45 19 11 18.55 11 18V13H6C5.45 13 5 12.55 5 12C5 11.45 5.45 11 6 11H11V6C11 5.45 11.45 5 12 5C12.55 5 13 5.45 13 6V11H18C18.55 11 19 11.45 19 12C19 12.55 18.55 13 18 13Z\" /> </svg>",
    removeIcon: "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"24\" height=\"24\" viewBox=\"0 0 24 24\" > <path d=\"M7.30775 20.4997C6.81058 20.4997 6.385 20.3227 6.031 19.9687C5.677 19.6147 5.5 19.1892 5.5 18.692V5.99973H5.25C5.0375 5.99973 4.85942 5.92782 4.71575 5.78398C4.57192 5.64015 4.5 5.46198 4.5 5.24948C4.5 5.03682 4.57192 4.85873 4.71575 4.71523C4.85942 4.57157 5.0375 4.49973 5.25 4.49973H9C9 4.2549 9.08625 4.04624 9.25875 3.87374C9.43108 3.7014 9.63967 3.61523 9.8845 3.61523H14.1155C14.3603 3.61523 14.5689 3.7014 14.7413 3.87374C14.9138 4.04624 15 4.2549 15 4.49973H18.75C18.9625 4.49973 19.1406 4.57165 19.2843 4.71548C19.4281 4.85932 19.5 5.03748 19.5 5.24998C19.5 5.46265 19.4281 5.64073 19.2843 5.78423C19.1406 5.9279 18.9625 5.99973 18.75 5.99973H18.5V18.692C18.5 19.1892 18.323 19.6147 17.969 19.9687C17.615 20.3227 17.1894 20.4997 16.6923 20.4997H7.30775ZM17 5.99973H7V18.692C7 18.7818 7.02883 18.8556 7.0865 18.9132C7.14417 18.9709 7.21792 18.9997 7.30775 18.9997H16.6923C16.7821 18.9997 16.8558 18.9709 16.9135 18.9132C16.9712 18.8556 17 18.7818 17 18.692V5.99973ZM10.1543 16.9997C10.3668 16.9997 10.5448 16.9279 10.6885 16.7842C10.832 16.6404 10.9037 16.4622 10.9037 16.2497V8.74973C10.9037 8.53723 10.8318 8.35907 10.688 8.21523C10.5443 8.07157 10.3662 7.99973 10.1535 7.99973C9.941 7.99973 9.76292 8.07157 9.61925 8.21523C9.47575 8.35907 9.404 8.53723 9.404 8.74973V16.2497C9.404 16.4622 9.47583 16.6404 9.6195 16.7842C9.76333 16.9279 9.94158 16.9997 10.1543 16.9997ZM13.8465 16.9997C14.059 16.9997 14.2371 16.9279 14.3807 16.7842C14.5243 16.6404 14.596 16.4622 14.596 16.2497V8.74973C14.596 8.53723 14.5242 8.35907 14.3805 8.21523C14.2367 8.07157 14.0584 7.99973 13.8458 7.99973C13.6333 7.99973 13.4552 8.07157 13.3115 8.21523C13.168 8.35907 13.0962 8.53723 13.0962 8.74973V16.2497C13.0962 16.4622 13.1682 16.6404 13.312 16.7842C13.4557 16.9279 13.6338 16.9997 13.8465 16.9997Z\" /> </svg>",
    alignLeftIcon: "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"24\" height=\"24\" viewBox=\"0 0 24 24\" > <path d=\"M4.25 20.5C4.0375 20.5 3.85942 20.4281 3.71575 20.2843C3.57192 20.1404 3.5 19.9622 3.5 19.7498C3.5 19.5371 3.57192 19.359 3.71575 19.2155C3.85942 19.0718 4.0375 19 4.25 19H19.75C19.9625 19 20.1406 19.0719 20.2843 19.2158C20.4281 19.3596 20.5 19.5378 20.5 19.7502C20.5 19.9629 20.4281 20.141 20.2843 20.2845C20.1406 20.4282 19.9625 20.5 19.75 20.5H4.25ZM4.25 16.625C4.0375 16.625 3.85942 16.5531 3.71575 16.4093C3.57192 16.2654 3.5 16.0872 3.5 15.8748C3.5 15.6621 3.57192 15.484 3.71575 15.3405C3.85942 15.1968 4.0375 15.125 4.25 15.125H13.75C13.9625 15.125 14.1406 15.1969 14.2843 15.3408C14.4281 15.4846 14.5 15.6628 14.5 15.8753C14.5 16.0879 14.4281 16.266 14.2843 16.4095C14.1406 16.5532 13.9625 16.625 13.75 16.625H4.25ZM4.25 12.75C4.0375 12.75 3.85942 12.6781 3.71575 12.5343C3.57192 12.3904 3.5 12.2122 3.5 11.9998C3.5 11.7871 3.57192 11.609 3.71575 11.4655C3.85942 11.3218 4.0375 11.25 4.25 11.25H19.75C19.9625 11.25 20.1406 11.3219 20.2843 11.4658C20.4281 11.6096 20.5 11.7878 20.5 12.0003C20.5 12.2129 20.4281 12.391 20.2843 12.5345C20.1406 12.6782 19.9625 12.75 19.75 12.75H4.25ZM4.25 8.875C4.0375 8.875 3.85942 8.80308 3.71575 8.65925C3.57192 8.51542 3.5 8.33725 3.5 8.12475C3.5 7.91208 3.57192 7.734 3.71575 7.5905C3.85942 7.44683 4.0375 7.375 4.25 7.375H13.75C13.9625 7.375 14.1406 7.44692 14.2843 7.59075C14.4281 7.73458 14.5 7.91275 14.5 8.12525C14.5 8.33792 14.4281 8.516 14.2843 8.6595C14.1406 8.80317 13.9625 8.875 13.75 8.875H4.25ZM4.25 5C4.0375 5 3.85942 4.92808 3.71575 4.78425C3.57192 4.64042 3.5 4.46225 3.5 4.24975C3.5 4.03708 3.57192 3.859 3.71575 3.7155C3.85942 3.57183 4.0375 3.5 4.25 3.5H19.75C19.9625 3.5 20.1406 3.57192 20.2843 3.71575C20.4281 3.85958 20.5 4.03775 20.5 4.25025C20.5 4.46292 20.4281 4.641 20.2843 4.7845C20.1406 4.92817 19.9625 5 19.75 5H4.25Z\" /> </svg>",
    alignCenterIcon: "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"24\" height=\"24\" viewBox=\"0 0 24 24\" > <path d=\"M4.25 20.5C4.0375 20.5 3.85942 20.4281 3.71575 20.2843C3.57192 20.1404 3.5 19.9622 3.5 19.7498C3.5 19.5371 3.57192 19.359 3.71575 19.2155C3.85942 19.0718 4.0375 19 4.25 19H19.75C19.9625 19 20.1406 19.0719 20.2843 19.2158C20.4281 19.3596 20.5 19.5378 20.5 19.7502C20.5 19.9629 20.4281 20.141 20.2843 20.2845C20.1406 20.4282 19.9625 20.5 19.75 20.5H4.25ZM8.25 16.625C8.0375 16.625 7.85942 16.5531 7.71575 16.4093C7.57192 16.2654 7.5 16.0872 7.5 15.8748C7.5 15.6621 7.57192 15.484 7.71575 15.3405C7.85942 15.1968 8.0375 15.125 8.25 15.125H15.75C15.9625 15.125 16.1406 15.1969 16.2843 15.3408C16.4281 15.4846 16.5 15.6628 16.5 15.8753C16.5 16.0879 16.4281 16.266 16.2843 16.4095C16.1406 16.5532 15.9625 16.625 15.75 16.625H8.25ZM4.25 12.75C4.0375 12.75 3.85942 12.6781 3.71575 12.5343C3.57192 12.3904 3.5 12.2122 3.5 11.9998C3.5 11.7871 3.57192 11.609 3.71575 11.4655C3.85942 11.3218 4.0375 11.25 4.25 11.25H19.75C19.9625 11.25 20.1406 11.3219 20.2843 11.4658C20.4281 11.6096 20.5 11.7878 20.5 12.0003C20.5 12.2129 20.4281 12.391 20.2843 12.5345C20.1406 12.6782 19.9625 12.75 19.75 12.75H4.25ZM8.25 8.875C8.0375 8.875 7.85942 8.80308 7.71575 8.65925C7.57192 8.51542 7.5 8.33725 7.5 8.12475C7.5 7.91208 7.57192 7.734 7.71575 7.5905C7.85942 7.44683 8.0375 7.375 8.25 7.375H15.75C15.9625 7.375 16.1406 7.44692 16.2843 7.59075C16.4281 7.73458 16.5 7.91275 16.5 8.12525C16.5 8.33792 16.4281 8.516 16.2843 8.6595C16.1406 8.80317 15.9625 8.875 15.75 8.875H8.25ZM4.25 5C4.0375 5 3.85942 4.92808 3.71575 4.78425C3.57192 4.64042 3.5 4.46225 3.5 4.24975C3.5 4.03708 3.57192 3.859 3.71575 3.7155C3.85942 3.57183 4.0375 3.5 4.25 3.5H19.75C19.9625 3.5 20.1406 3.57192 20.2843 3.71575C20.4281 3.85958 20.5 4.03775 20.5 4.25025C20.5 4.46292 20.4281 4.641 20.2843 4.7845C20.1406 4.92817 19.9625 5 19.75 5H4.25Z\" /> </svg>",
    alignRightIcon: "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"24\" height=\"24\" viewBox=\"0 0 24 24\" > <path d=\"M4.25 5C4.0375 5 3.85942 4.92808 3.71575 4.78425C3.57192 4.64042 3.5 4.46225 3.5 4.24975C3.5 4.03708 3.57192 3.859 3.71575 3.7155C3.85942 3.57183 4.0375 3.5 4.25 3.5H19.75C19.9625 3.5 20.1406 3.57192 20.2843 3.71575C20.4281 3.85958 20.5 4.03775 20.5 4.25025C20.5 4.46292 20.4281 4.641 20.2843 4.7845C20.1406 4.92817 19.9625 5 19.75 5H4.25ZM10.25 8.875C10.0375 8.875 9.85942 8.80308 9.71575 8.65925C9.57192 8.51542 9.5 8.33725 9.5 8.12475C9.5 7.91208 9.57192 7.734 9.71575 7.5905C9.85942 7.44683 10.0375 7.375 10.25 7.375H19.75C19.9625 7.375 20.1406 7.44692 20.2843 7.59075C20.4281 7.73458 20.5 7.91275 20.5 8.12525C20.5 8.33792 20.4281 8.516 20.2843 8.6595C20.1406 8.80317 19.9625 8.875 19.75 8.875H10.25ZM4.25 12.75C4.0375 12.75 3.85942 12.6781 3.71575 12.5343C3.57192 12.3904 3.5 12.2122 3.5 11.9998C3.5 11.7871 3.57192 11.609 3.71575 11.4655C3.85942 11.3218 4.0375 11.25 4.25 11.25H19.75C19.9625 11.25 20.1406 11.3219 20.2843 11.4658C20.4281 11.6096 20.5 11.7878 20.5 12.0003C20.5 12.2129 20.4281 12.391 20.2843 12.5345C20.1406 12.6782 19.9625 12.75 19.75 12.75H4.25ZM10.25 16.625C10.0375 16.625 9.85942 16.5531 9.71575 16.4093C9.57192 16.2654 9.5 16.0872 9.5 15.8748C9.5 15.6621 9.57192 15.484 9.71575 15.3405C9.85942 15.1968 10.0375 15.125 10.25 15.125H19.75C19.9625 15.125 20.1406 15.1969 20.2843 15.3408C20.4281 15.4846 20.5 15.6628 20.5 15.8753C20.5 16.0879 20.4281 16.266 20.2843 16.4095C20.1406 16.5532 19.9625 16.625 19.75 16.625H10.25ZM4.25 20.5C4.0375 20.5 3.85942 20.4281 3.71575 20.2843C3.57192 20.1404 3.5 19.9622 3.5 19.7498C3.5 19.5371 3.57192 19.359 3.71575 19.2155C3.85942 19.0718 4.0375 19 4.25 19H19.75C19.9625 19 20.1406 19.0719 20.2843 19.2158C20.4281 19.3596 20.5 19.5378 20.5 19.7502C20.5 19.9629 20.4281 20.141 20.2843 20.2845C20.1406 20.4282 19.9625 20.5 19.75 20.5H4.25Z\" /> </svg>",
    dragHandleIcon: "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 16 16\" > <path d=\"M3.5 9.83366C3.35833 9.83366 3.23961 9.78571 3.14383 9.68983C3.04794 9.59394 3 9.47516 3 9.33349C3 9.19171 3.04794 9.07299 3.14383 8.97733C3.23961 8.88155 3.35833 8.83366 3.5 8.83366H12.5C12.6417 8.83366 12.7604 8.8816 12.8562 8.97749C12.9521 9.07338 13 9.19216 13 9.33383C13 9.4756 12.9521 9.59433 12.8562 9.68999C12.7604 9.78577 12.6417 9.83366 12.5 9.83366H3.5ZM3.5 7.16699C3.35833 7.16699 3.23961 7.11905 3.14383 7.02316C3.04794 6.92727 3 6.80849 3 6.66683C3 6.52505 3.04794 6.40633 3.14383 6.31066C3.23961 6.21488 3.35833 6.16699 3.5 6.16699H12.5C12.6417 6.16699 12.7604 6.21494 12.8562 6.31083C12.9521 6.40671 13 6.52549 13 6.66716C13 6.80894 12.9521 6.92766 12.8562 7.02333C12.7604 7.1191 12.6417 7.16699 12.5 7.16699H3.5Z\" /> </svg>",
    copyIcon: "<svg xmlns=\"http://www.w3.org/2000/svg\" height=\"24px\" viewBox=\"0 -960 960 960\" width=\"24px\" fill=\"none\" > <path d=\"M360-240q-33 0-56.5-23.5T280-320v-480q0-33 23.5-56.5T360-880h360q33 0 56.5 23.5T800-800v480q0 33-23.5 56.5T720-240H360Zm0-80h360v-480H360v480ZM200-80q-33 0-56.5-23.5T120-160v-560h80v560h440v80H200Zm160-240v-480 480Z\" /> </svg>",
    editIcon: "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"24\" height=\"24\" viewBox=\"0 0 24 24\" > <path d=\"M14.06 9.02L14.98 9.94L5.92 19H5V18.08L14.06 9.02ZM17.66 3C17.41 3 17.15 3.1 16.96 3.29L15.13 5.12L18.88 8.87L20.71 7.04C21.1 6.65 21.1 6.02 20.71 5.63L18.37 3.29C18.17 3.09 17.92 3 17.66 3ZM14.06 6.19L3 17.25V21H6.75L17.81 9.94L14.06 6.19Z\" /> </svg>",
    confirmIcon: "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"24\" height=\"24\" viewBox=\"0 0 24 24\" fill=\"none\" > <path d=\"M9.00012 16.1998L5.50012 12.6998C5.11012 12.3098 4.49012 12.3098 4.10012 12.6998C3.71012 13.0898 3.71012 13.7098 4.10012 14.0998L8.29012 18.2898C8.68012 18.6798 9.31012 18.6798 9.70012 18.2898L20.3001 7.69982C20.6901 7.30982 20.6901 6.68982 20.3001 6.29982C19.9101 5.90982 19.2901 5.90982 18.9001 6.29982L9.00012 16.1998Z\" fill=\"#817567\" /> </svg>",
    linkIcon: "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"24\" height=\"24\" viewBox=\"0 0 24 24\" > <path d=\"M17.0385 19.5003V16.5388H14.0769V15.0388H17.0385V12.0773H18.5384V15.0388H21.5V16.5388H18.5384V19.5003H17.0385ZM10.8077 16.5388H7.03845C5.78282 16.5388 4.7125 16.0963 3.8275 15.2114C2.9425 14.3266 2.5 13.2564 2.5 12.0009C2.5 10.7454 2.9425 9.67504 3.8275 8.78979C4.7125 7.90454 5.78282 7.46191 7.03845 7.46191H10.8077V8.96186H7.03845C6.1987 8.96186 5.48235 9.25834 4.8894 9.85129C4.29645 10.4442 3.99998 11.1606 3.99998 12.0003C3.99998 12.8401 4.29645 13.5564 4.8894 14.1494C5.48235 14.7423 6.1987 15.0388 7.03845 15.0388H10.8077V16.5388ZM8.25 12.7503V11.2504H15.75V12.7503H8.25ZM21.5 12.0003H20C20 11.1606 19.7035 10.4442 19.1106 9.85129C18.5176 9.25834 17.8013 8.96186 16.9615 8.96186H13.1923V7.46191H16.9615C18.2171 7.46191 19.2875 7.90441 20.1725 8.78939C21.0575 9.67439 21.5 10.7447 21.5 12.0003Z\" /> </svg>",
    h1Icon: "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"24\" height=\"24\" viewBox=\"0 0 24 24\" > <path d=\"M19 3H5C3.9 3 3 3.9 3 5V19C3 20.1 3.9 21 5 21H19C20.1 21 21 20.1 21 19V5C21 3.9 20.1 3 19 3ZM19 19H5V5H19V19ZM12 17H14V7H10V9H12V17Z\" /> </svg>",
    h2Icon: "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"24\" height=\"24\" viewBox=\"0 0 24 24\" > <path d=\"M19 3H5C3.9 3 3 3.9 3 5V19C3 20.1 3.9 21 5 21H19C20.1 21 21 20.1 21 19V5C21 3.9 20.1 3 19 3ZM19 19H5V5H19V19ZM15 15H11V13H13C14.1 13 15 12.11 15 11V9C15 7.89 14.1 7 13 7H9V9H13V11H11C9.9 11 9 11.89 9 13V17H15V15Z\" /> </svg>",
    h3Icon: "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"24\" height=\"24\" viewBox=\"0 0 24 24\" > <path d=\"M19 3H5C3.9 3 3 3.9 3 5V19C3 20.1 3.9 21 5 21H19C20.1 21 21 20.1 21 19V5C21 3.9 20.1 3 19 3ZM19 19H5V5H19V19ZM15 15V13.5C15 12.67 14.33 12 13.5 12C14.33 12 15 11.33 15 10.5V9C15 7.89 14.1 7 13 7H9V9H13V11H11V13H13V15H9V17H13C14.1 17 15 16.11 15 15Z\" /> </svg>",
    dividerIcon: "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"24\" height=\"24\" viewBox=\"0 0 24 24\" > <path fill-rule=\"evenodd\" clip-rule=\"evenodd\" d=\"M19 13H5C4.45 13 4 12.55 4 12C4 11.45 4.45 11 5 11H19C19.55 11 20 11.45 20 12C20 12.55 19.55 13 19 13Z\" /> </svg>",
    orderedListIcon: "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"24\" height=\"24\" viewBox=\"0 0 24 24\" > <path d=\"M8 7H20C20.55 7 21 6.55 21 6C21 5.45 20.55 5 20 5H8C7.45 5 7 5.45 7 6C7 6.55 7.45 7 8 7ZM20 17H8C7.45 17 7 17.45 7 18C7 18.55 7.45 19 8 19H20C20.55 19 21 18.55 21 18C21 17.45 20.55 17 20 17ZM20 11H8C7.45 11 7 11.45 7 12C7 12.55 7.45 13 8 13H20C20.55 13 21 12.55 21 12C21 11.45 20.55 11 20 11ZM4.5 16H2.5C2.22 16 2 16.22 2 16.5C2 16.78 2.22 17 2.5 17H4V17.5H3.5C3.22 17.5 3 17.72 3 18C3 18.28 3.22 18.5 3.5 18.5H4V19H2.5C2.22 19 2 19.22 2 19.5C2 19.78 2.22 20 2.5 20H4.5C4.78 20 5 19.78 5 19.5V16.5C5 16.22 4.78 16 4.5 16ZM2.5 5H3V7.5C3 7.78 3.22 8 3.5 8C3.78 8 4 7.78 4 7.5V4.5C4 4.22 3.78 4 3.5 4H2.5C2.22 4 2 4.22 2 4.5C2 4.78 2.22 5 2.5 5ZM4.5 10H2.5C2.22 10 2 10.22 2 10.5C2 10.78 2.22 11 2.5 11H3.8L2.12 12.96C2.04 13.05 2 13.17 2 13.28V13.5C2 13.78 2.22 14 2.5 14H4.5C4.78 14 5 13.78 5 13.5C5 13.22 4.78 13 4.5 13H3.2L4.88 11.04C4.96 10.95 5 10.83 5 10.72V10.5C5 10.22 4.78 10 4.5 10Z\" /> </svg>",
    codeBlockIcon: "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"24\" height=\"24\" viewBox=\"0 0 24 24\" > <path d=\"M3 3h18a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zm1 2v14h16V5H4zm8 10h6v2h-6v-2zm-3.333-3L5.838 9.172l1.415-1.415L11.495 12l-4.242 4.243-1.415-1.415L8.667 12z\" /> </svg>",
    quoteIcon: "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"24\" height=\"24\" viewBox=\"0 0 24 24\" > <path d=\"M7.17 17C7.68 17 8.15 16.71 8.37 16.26L9.79 13.42C9.93 13.14 10 12.84 10 12.53V8C10 7.45 9.55 7 9 7H5C4.45 7 4 7.45 4 8V12C4 12.55 4.45 13 5 13H7L5.97 15.06C5.52 15.95 6.17 17 7.17 17ZM17.17 17C17.68 17 18.15 16.71 18.37 16.26L19.79 13.42C19.93 13.14 20 12.84 20 12.53V8C20 7.45 19.55 7 19 7H15C14.45 7 14 7.45 14 8V12C14 12.55 14.45 13 15 13H17L15.97 15.06C15.52 15.95 16.17 17 17.17 17Z\" /> </svg>",
    imageIcon: "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"24\" height=\"24\" viewBox=\"0 0 24 24\" > <path d=\"M19 5V19H5V5H19ZM19 3H5C3.9 3 3 3.9 3 5V19C3 20.1 3.9 21 5 21H19C20.1 21 21 20.1 21 19V5C21 3.9 20.1 3 19 3ZM14.14 11.86L11.14 15.73L9 13.14L6 17H18L14.14 11.86Z\" /> </svg>",
    tableIcon: "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"24\" height=\"24\" viewBox=\"0 0 24 24\" > <path d=\"M20 3H5C3.9 3 3 3.9 3 5V19C3 20.1 3.9 21 5 21H20C21.1 21 22 20.1 22 19V5C22 3.9 21.1 3 20 3ZM20 5V8H5V5H20ZM15 19H10V10H15V19ZM5 10H8V19H5V10ZM17 19V10H20V19H17Z\" /> </svg>",
    todoListIcon: "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"24\" height=\"24\" viewBox=\"0 0 24 24\" > <path d=\"M5.66936 16.3389L9.39244 12.6158C9.54115 12.4671 9.71679 12.3937 9.91936 12.3957C10.1219 12.3976 10.2975 12.4761 10.4463 12.6312C10.5847 12.7823 10.654 12.9585 10.654 13.1599C10.654 13.3613 10.5847 13.5363 10.4463 13.6851L6.32704 17.8197C6.14627 18.0004 5.93538 18.0908 5.69436 18.0908C5.45333 18.0908 5.24243 18.0004 5.06166 17.8197L3.01744 15.7754C2.87899 15.637 2.81136 15.4629 2.81456 15.2533C2.81776 15.0437 2.88859 14.8697 3.02706 14.7312C3.16551 14.5928 3.34008 14.5235 3.55076 14.5235C3.76144 14.5235 3.93494 14.5928 4.07126 14.7312L5.66936 16.3389ZM5.66936 8.72359L9.39244 5.00049C9.54115 4.85177 9.71679 4.77838 9.91936 4.78031C10.1219 4.78223 10.2975 4.86075 10.4463 5.01586C10.5847 5.16691 10.654 5.34314 10.654 5.54454C10.654 5.74592 10.5847 5.92097 10.4463 6.06969L6.32704 10.2043C6.14627 10.3851 5.93538 10.4755 5.69436 10.4755C5.45333 10.4755 5.24243 10.3851 5.06166 10.2043L3.01744 8.16009C2.87899 8.02162 2.81136 7.84759 2.81456 7.63799C2.81776 7.42837 2.88859 7.25433 3.02706 7.11586C3.16551 6.97741 3.34008 6.90819 3.55076 6.90819C3.76144 6.90819 3.93494 6.97741 4.07126 7.11586L5.66936 8.72359ZM13.7597 16.5581C13.5472 16.5581 13.3691 16.4862 13.2253 16.3424C13.0816 16.1986 13.0097 16.0204 13.0097 15.8078C13.0097 15.5952 13.0816 15.4171 13.2253 15.2735C13.3691 15.13 13.5472 15.0582 13.7597 15.0582H20.7597C20.9722 15.0582 21.1503 15.1301 21.2941 15.2739C21.4378 15.4177 21.5097 15.5959 21.5097 15.8085C21.5097 16.0211 21.4378 16.1992 21.2941 16.3427C21.1503 16.4863 20.9722 16.5581 20.7597 16.5581H13.7597ZM13.7597 8.94276C13.5472 8.94276 13.3691 8.87085 13.2253 8.72704C13.0816 8.58324 13.0097 8.40504 13.0097 8.19244C13.0097 7.97985 13.0816 7.80177 13.2253 7.65819C13.3691 7.5146 13.5472 7.44281 13.7597 7.44281H20.7597C20.9722 7.44281 21.1503 7.51471 21.2941 7.65851C21.4378 7.80233 21.5097 7.98053 21.5097 8.19311C21.5097 8.40571 21.4378 8.5838 21.2941 8.72739C21.1503 8.87097 20.9722 8.94276 20.7597 8.94276H13.7597Z\" /> </svg>",
    chevronDownIcon: "<svg xmlns=\"http://www.w3.org/2000/svg\" fill=\"none\" viewBox=\"0 0 24 24\" stroke-width=\"1.5\" stroke=\"currentColor\" class=\"w-6 h-6\" > <path stroke-linecap=\"round\" stroke-linejoin=\"round\" d=\"M19.5 8.25l-7.5 7.5-7.5-7.5\" /> </svg>",
    clearIcon: "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"24\" height=\"24\" viewBox=\"0 0 24 24\" > <path d=\"M18.3007 5.70973C17.9107 5.31973 17.2807 5.31973 16.8907 5.70973L12.0007 10.5897L7.1107 5.69973C6.7207 5.30973 6.0907 5.30973 5.7007 5.69973C5.3107 6.08973 5.3107 6.71973 5.7007 7.10973L10.5907 11.9997L5.7007 16.8897C5.3107 17.2797 5.3107 17.9097 5.7007 18.2997C6.0907 18.6897 6.7207 18.6897 7.1107 18.2997L12.0007 13.4097L16.8907 18.2997C17.2807 18.6897 17.9107 18.6897 18.3007 18.2997C18.6907 17.9097 18.6907 17.2797 18.3007 16.8897L13.4107 11.9997L18.3007 7.10973C18.6807 6.72973 18.6807 6.08973 18.3007 5.70973Z\" /> </svg>",
  };
  /* 表格行列控件用哪枚图标（Crepe 的对应关系） */
  const 表格按钮 = {
    add_row: "plusIcon", add_col: "plusIcon", delete_row: "removeIcon", delete_col: "removeIcon",
    align_col_left: "alignLeftIcon", align_col_center: "alignCenterIcon", align_col_right: "alignRightIcon",
    col_drag_handle: "dragHandleIcon", row_drag_handle: "dragHandleIcon",
  };

  /* ===== 链接地址在界面层的白名单（http / https / mailto / #锚点 / _附件/） =====
     显示层的收窄在 笔记适配.js（tel / ftp 画成不可点）；这里是确认入口的校验：
     界面不该让用户存一个点不了的链接 */
  const 外链白名单 = /^(https?:\/\/|mailto:)/i;
  const 附件地址 = /^_附件\/[^/]+$/i;
  function 链接地址放行(地址) {
    const s = String(地址 === undefined || 地址 === null ? "" : 地址).trim();
    return s.charAt(0) === "#" || 外链白名单.test(s) || 附件地址.test(s);
  }

  /* ===== 创建（容器, 选项）→ Promise<实例> ===== */
  function 创建(容器, 选项) {
    选项 = 选项 || {};
    const MK = window.MilkdownKit;
    const 适配 = window.笔记适配;
    if (!MK || !适配 || typeof 适配.创建 !== 'function') {
      return Promise.reject(new Error('[笔记编辑器] window.MilkdownKit / window.笔记适配 没有就位，先 加载()'));
    }
    if (!容器 || !容器.appendChild) return Promise.reject(new Error('[笔记编辑器] 创建() 的容器不合法'));

    const 实例盒 = { 当前: null };            /* 异步粘贴回调里用（上传完成时实例可能已销毁） */
    const 视图盒 = { v: null };               /* 嵌入块删除回调里用（创建期间视图还没有） */
    const 占位文本 = String(NOTES.editorPlaceholder || '在这里写笔记…');

    /* ---- 粘贴判定（对等原 Cherry 封装，见文件头）----
       走 editorViewOptionsCtx 的 handlePaste（ProseMirror 视图属性）。返回 true =
       已接管（ProseMirror 不再走默认解析）；返回 false = 交给内核默认 */
    function 分发(载荷) {
      if (typeof 选项.粘贴 !== 'function') return false;
      const 结果 = 选项.粘贴(载荷, 实例盒.当前);
      /* 调用方的 粘贴 可以是 async（画布-笔记编辑.js 上传附件）：
         拿到 Promise 就认为已接管 */
      return 结果 === true || Boolean(结果 && typeof 结果.then === 'function');
    }
    function 粘贴接管(view, event) {
      const dt = event && event.clipboardData;
      if (!dt) return false;
      const 图片 = [], html文件 = [];
      const 文件们 = Array.prototype.slice.call(dt.files || []);
      for (const f of 文件们) {
        if (/^image\//i.test(f.type)) { 图片.push(f); continue; }
        if (/\.html?$/i.test(f.name) || String(f.type).toLowerCase() === 'text/html') html文件.push(f);
      }
      if (图片.length) {
        event.preventDefault();
        分发({ 片段: null, 图片: 图片 });
        return true;
      }
      if (html文件.length) {
        event.preventDefault();
        /* 文件粘贴读内容是异步的：先拦下（内核不处理），读完再交给调用方 */
        Promise.all(html文件.map((f) => f.text().catch(() => '')))
          .then((内容) => { 分发({ 片段: 内容.join('\n'), 图片: [] }); });
        return true;
      }
      const 纯文本 = String(dt.getData('text/plain') || '');
      const 修剪 = 纯文本.replace(/^\s+|\s+$/g, '');
      if (修剪.charAt(0) === '<' && 修剪.indexOf('</') !== -1) {
        event.preventDefault();
        分发({ 片段: 修剪, 图片: [] });
        return true;
      }
      /* 网页 / Word 的富文本只剩纯文字。编辑器自己复制的内容带 data-pm-slice
         标记（ProseMirror 写进自己剪贴板 HTML 的），照常解析——笔记内复制粘贴
         保留格式 */
      const html = String(dt.getData('text/html') || '');
      if (html && html.indexOf('data-pm-slice') === -1) {
        event.preventDefault();
        插入纯文本(view, 纯文本);
        return true;
      }
      return false;
    }
    /* 多行纯文本按段落插（内核的 insertText 不拆 \n，会变成节点里的一串空格）。
       Slice / Fragment 在 prosemirror-model（从 kit 的 prose 子命名空间取） */
    function 插入纯文本(view, 文本) {
      const s = String(文本 === undefined || 文本 === null ? '' : 文本).replace(/\r\n?/g, '\n');
      if (!s) return;
      规范落点(view);
      const M = MK.pm.model;
      const schema = view.state.schema;
      const 段落们 = s.split('\n').map((行) => schema.nodes.paragraph.create(null, 行 ? schema.text(行) : null));
      view.dispatch(view.state.tr.replaceSelection(new M.Slice(M.Fragment.fromArray(段落们), 1, 1)).scrollIntoView());
    }
    /* 粘贴上传是异步的，插回时光标可能已经不在能放内容的地方（落在代码块 / 片段块
       的围栏里，或块插入后停在文档末尾的块边界上）——段落和行内节点塞不进去，
       dispatch 会把不该动的内容一起换掉。挪到文档末尾最近的文字段落（末尾常驻
       空段落兜底），挪不了就按原样试 */
    function 规范落点(view) {
      try {
        const { $from } = view.state.selection;
        if ($from.parent.isTextblock && $from.parent.type.name !== 'code_block') return;
        const TS = MK.pm.state.TextSelection;
        const 末 = view.state.doc.resolve(view.state.doc.content.size);
        const sel = TS.near(末, -1);
        if (sel && sel.$from.parent.isTextblock && sel.$from.parent.type.name !== 'code_block') {
          view.dispatch(view.state.tr.setSelection(sel));
        }
      } catch (err) { /* 挪不了就算了 */ }
    }

    return Promise.resolve(适配.创建(容器, typeof 选项.初始值 === 'string' ? 选项.初始值 : '', {
      变更: 选项.变更,
      可编辑: 选项.可编辑,
      嵌入地址: 选项.嵌入地址,
      嵌入不可用文本: function () { return String(NOTES.embedOff || ''); },
      图片地址: 选项.图片地址,
      /* x-html 片段块悬停右上角的「删除」：适配层的节点视图出按钮，dispatch 在这
         （视图未就位前先记在盒子里，就位后填） */
      嵌入删除: function (getPos) {
        const v = 视图盒.v;
        if (!v) return;
        try {
          const pos = typeof getPos === 'function' ? getPos() : null;
          if (typeof pos !== 'number' || pos < 0 || pos >= v.state.doc.content.size) return;
          const node = v.state.doc.nodeAt(pos);
          if (!node) return;
          v.dispatch(v.state.tr.delete(pos, pos + node.nodeSize).scrollIntoView());
        } catch (err) { /* 节点已经不在了：忽略 */ }
      },
      装配: (editor) => 装配界面(editor),
    })).then((适配实例) => {
      const editor = 适配实例.编辑器;
      const view = 适配实例.视图;
      视图盒.v = view;
      const 实例 = {
        取值() {
          return MK.utils.getMarkdown()(editor.ctx);
        },
        设值(源码) {
          MK.utils.setMarkdown(String(源码 === undefined || 源码 === null ? '' : 源码))(editor.ctx);
        },
        聚焦() { view.focus(); },
        /* 组词中不让失焦（把组词中的文字弄丢），返回 false = 没有失焦。失焦的是
           真正拿着焦点的元素——编辑器自己的弹层（链接浮层的输入框这类，挂在容器
           里但不在 ProseMirror 视图里）拿着焦点时只 blur 视图是没用的 */
        失焦() {
          if (view.composing) return false;
          try {
            const active = document.activeElement;
            if (active instanceof Element && 容器.contains(active)) active.blur();
            else view.dom.blur();
          } catch (err) { return false; }
          return true;
        },
        只读(flag) {
          view.setProps({ editable: () => !flag });
          view.updateState(view.state);
        },
        销毁() {
          实例盒.当前 = null;
          return editor.destroy();
        },
        /* Esc 两段式（本步占位，见文件头）：弹层开着 = false、关弹层 = 空操作 */
        弹层开着() { return false; },
        关弹层() { /* 下一步：选中气泡 / 插入菜单 / 链接浮层 */ },
        /* 在光标处插一篇图片（粘贴上传后插回引用）。原子节点走 replaceSelectionWith */
        插入图片(地址) {
          const s = String(地址 === undefined || 地址 === null ? '' : 地址);
          if (!s) return false;
          规范落点(view);
          const 类型 = view.state.schema.nodes.image;
          if (!类型) return false;
          view.dispatch(view.state.tr.replaceSelectionWith(类型.create({ src: s, alt: '', title: '' }), false).scrollIntoView());
          return true;
        },
        /* 在光标处插一段 x-html 片段块（粘贴 HTML 存成附件后插回引用）。
           带着一个空段落一起插（openEnd=1，和后面的内容接上）：块插在文档末尾时
           ProseMirror 的落点会停在块边界上（不是文字位置），下一次插入会把块
           一起换掉 */
        插入片段(标识) {
          const s = String(标识 === undefined || 标识 === null ? '' : 标识);
          if (!s) return false;
          规范落点(view);
          const 解析 = editor.ctx.get(MK.core.parserCtx)('```x-html\n' + s + '\n```');
          const 块 = 解析 && 解析.firstChild;
          if (!块) return false;
          const M = MK.pm.model;
          const 空段 = view.state.schema.nodes.paragraph.create(null, null);
          view.dispatch(view.state.tr.replaceSelection(new M.Slice(M.Fragment.fromArray([块, 空段]), 0, 1)).scrollIntoView());
          return true;
        },
        /* 光标停在文档末尾（末尾常驻空段落里也算：段落内部的位置 = 全文长度 − 1） */
        光标在末尾() {
          const s = view.state;
          return s.selection.empty && s.selection.head >= s.doc.content.size - 1;
        },
        编辑器: editor,
        视图: view,
      };
      实例盒.当前 = 实例;
      return 实例;
    });

    /* ---- 界面装配：组件配置、图标、快捷键、占位、链接校验 ----
       （写在 return 之后是函数声明提升：装配界面 在 适配.创建 的异步流程里被调；
       用的 选项 是 创建() 的参数） */
    function 装配界面(editor) {
      editor.config(function (ctx) {
        /* 组件配置（原来在 适配层，第 4 步搬到这里）：列表标签、表格行列控件、
           链接浮层的文案和图标 */
        ctx.set(MK.listItemBlock.listItemBlockConfig.key, {
          renderLabel: function (props) {
            if (props.checked == null) return props.listType === 'bullet' ? (图标.bulletIcon || '') : props.label;
            return props.checked ? (图标.checkBoxCheckedIcon || '') : (图标.checkBoxUncheckedIcon || '');
          },
        });
        ctx.set(MK.tableBlock.tableBlockConfig.key, {
          renderButton: function (type) { return 图标[表格按钮[type]] || ''; },
        });
        ctx.update(MK.linkTooltip.linkTooltipConfig.key, function (prev) {
          return Object.assign({}, prev, {
            linkIcon: 图标.copyIcon, editButton: 图标.editIcon, confirmButton: 图标.confirmIcon, removeButton: 图标.removeIcon,
            inputPlaceholder: '粘贴链接…',
          });
        });
        /* 链接浮层确认时走 SetLink 命令：包一层界面层的白名单校验（tel / ftp
           内核放行、显示层已收窄，但界面上不存点不了的链接） */
        ctx.update(MK.core.commandsCtx, function (cmds) {
          if (!cmds.__noteLinkGuard) {
            const 原call = cmds.call;
            cmds.call = function (name, attrs) {
              if (name === 'SetLink') {
                const href = String((attrs && attrs.href) || '');
                if (!链接地址放行(href)) {
                  if (typeof 选项.提示 === 'function') {
                    选项.提示(String(NOTES.linkBadHint || '链接地址只能是 http(s)、mailto、#锚点 或 _附件/…，这次没有改。'));
                  }
                  return false;
                }
              }
              return 原call.call(this, name, attrs);
            };
            cmds.__noteLinkGuard = true;
          }
          return cmds;
        });
        /* 网页 / Word 富文本只剩纯文字、图片 / 片段的接管：handlePaste（见文件头） */
        ctx.update(MK.core.editorViewOptionsCtx, function (opts) {
          return Object.assign({}, opts, { handlePaste: 粘贴接管 });
        });
      })
        .use(MK.listItemBlock.listItemBlockComponent)
        .use(MK.tableBlock.tableBlock)
        .config(MK.linkTooltip.configureLinkTooltip)
        .use(MK.linkTooltip.linkTooltipPlugin)
        .use(占位插件())
        .use(快捷键插件());
    }

    /* ---- 占位：空文档（单个空段落）时第一个段落显示「在这里写笔记…」----
       不能编辑时不画（只读的场景由 笔记渲染.js 渲染，根本不建实例） */
    function 占位插件() {
      return MK.utils.$prose(function () {
        /* Plugin / PluginKey 在 prosemirror-state，Decoration / DecorationSet 在
           prosemirror-view（都从 kit 的 prose 子命名空间取，不另外装包） */
        const Plugin = MK.pm.state.Plugin;
        const PluginKey = MK.pm.state.PluginKey;
        const P = MK.pm.view;
        return new Plugin({
          key: new PluginKey('note-placeholder'),
          props: {
            decorations: (state) => {
              if (typeof 选项.可编辑 === 'function' && !选项.可编辑()) return P.DecorationSet.empty;
              const doc = state.doc;
              if (doc.childCount !== 1 || !doc.firstChild.isTextblock || doc.firstChild.content.size) return P.DecorationSet.empty;
              return P.DecorationSet.create(doc, [
                P.Decoration.node(0, doc.firstChild.nodeSize, { class: 'is-editor-empty', 'data-placeholder': 占位文本 }),
              ]);
            },
          },
        });
      });
    }

    /* ---- 快捷键（见文件头）：Ctrl+Shift+X 删除线、Ctrl+K 链接 ----
       $shortcut 的键表 = { 键位串: 命令 }；命令取 ctx 是装配期闭包，运行期
       只碰 ProseMirror 的 state / dispatch */
    function 快捷键插件() {
      return MK.utils.$shortcut(function (ctx) {
        const commandsCtx = ctx.get(MK.core.commandsCtx);
        const 删除线命令 = MK.gfm.toggleStrikethroughCommand.key;
        return {
          'Mod-Shift-x': function (state, dispatch, view) {
            return commandsCtx.call(删除线命令);
          },
          'Mod-k': function (state, dispatch, view) {
            const sel = state.selection;
            if (sel.empty) return false;
            const api = ctx.get(MK.linkTooltip.linkTooltipAPI.key);
            if (!api || typeof api.addLink !== 'function') return false;
            api.addLink(sel.from, sel.to);
            return true;
          },
        };
      });
    }
  }

  window.笔记编辑器 = { 名称: 'milkdown-kit', 加载: 加载, 创建: 创建 };
})();
