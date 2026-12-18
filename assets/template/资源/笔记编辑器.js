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
     弹层开着() / 关弹层()               —— Esc 两段式用（方案 3.2）：弹层栈非空 =
                                            开着；关弹层关掉最上面那层。弹层 =
                                            选中气泡（含它的字色面板、链接输入框，
                                            栈里各占一层）、插入菜单、链接浮层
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

   ▍界面组件（本文件 + 三个界面件；Crepe 的组件与图标，MIT；样式表
     milkdown-components.css 随 加载() 注入）
   列表标签（无序圆点 / 有序序号 / 任务勾选框）、表格行列控件（拖动手柄、对齐、
   增删行列）是 Crepe 的，图标配置在 装配界面；链接浮层 Crepe 也有一份（悬停预览
   + 单地址输入框），但方案要的是「点击出浮层：打开 / 编辑 / 移除，编辑态两个
   输入框」——自己写了小的（资源\笔记链接浮层.js），Crepe 的那份不再装配。
   三个界面件（经典脚本，全局变量，index.html 里按依赖顺序引入、都在本文件
   之前——它们加载时不依赖 MilkdownKit，只在实例创建时被装配）：
     资源\笔记气泡.js       选中文字的气泡：粗体、斜体、删除线、字色（8 色）、
                            清除颜色、链接（地址输入框）；Ctrl+K 也走它的输入框
     资源\笔记插入菜单.js   空行的「+」和「/」两个入口；项目清单可追加（下一
                            任务加「嵌入页面」直接 push）
     资源\笔记链接浮层.js   点已有的链接：打开 / 编辑 / 移除
   配色从面板的 --np-fg / --np-bg 派生（画布.css 的 .note-prose 一节）；弹层根
   在显示前把面板的这对变量抄过来（弹层挂 body，继承不到面板）。

   ▍弹层栈（Esc 两段式的底层）
   本文件维护每实例一个栈：界面件开一层 栈.开(名, 关闭函数)，关掉 栈.关(名)；
   实例.弹层开着() = 栈非空；实例.关弹层() = 关掉栈顶（链接框开着先收输入框、
   字色面板开着先收面板、然后才是气泡 / 菜单 / 链接浮层本体——逐层退）。
   面板滚动、窗口 resize、面板收起、点编辑器和弹层以外的地方：整栈收掉
   （挂滚动关闭 里统一挂监听）。

   ▍快捷键（Milkdown 已有的不用重绑：粗体斜体、撤销重做、列表引用这些）
   —— Ctrl+Shift+X 删除线：kit 内置的删除线键位不是它，这里另绑（内核自己的
      键位照旧，不摘）。
   —— Ctrl+K 链接：内核没有默认键位。有选区 → 打开气泡的链接输入框（已有链接
      时预填原地址）；没选区 → 插一段空链接文字「链接文字」并选中，再开输入框，
      取消时撤掉这段。地址的校验在输入框提交时做（见下），不再拦内核命令。
   —— Ctrl+S 归调用方（画布-笔记编辑.js 按编辑焦点拦）。
   ▍链接地址在界面层的校验：内核的 SetLink 命令放行 tel / ftp（显示层已收窄成
      不可点），但界面不该让用户存一个点不了的链接。校验在提交入口做——气泡的
      地址输入框和链接浮层的编辑态都在调命令之前走 链接地址放行()（http /
      https / mailto / #锚点 / _附件/），不过就不调命令、经 选项.提示 说一句。
      文档模型不受影响——白名单外的地址照旧按适配层的规则画成不可点的文字。
   ▍粘贴（对等原 Cherry 封装，约定第 4 节）：图片文件 → 选项.粘贴 交调用方上传
   成附件并以 ![](_附件/…) 插回；.html 文件、以 < 开头的纯文本 → 片段块；整段正好是一个 ```x-page / ```x-html 围栏块的纯文本 → 嵌入块；
   网页 / Word 的富文本只剩纯文字（编辑器自己复制的内容除外——ProseMirror
   在自己的剪贴板 HTML 里带 data-pm-slice 标记，照常解析，笔记内复制粘贴
   保留格式）。拦截经 editorViewOptionsCtx 的 handlePaste 做（ProseMirror 的
   视图属性，比 DOM 监听可靠——DOM 捕获拦不住 ProseMirror 自己的 paste 处理）。
   「/」的拦截和链接点击接管走同一组视图属性：handleTextInput（只在空块里认
   「/」，组词输入不触发它——输入法组词期间不响应）、handleClick（点链接出
   浮层，返回 true 拦下默认跳转）。
   ▍在被缩放的容器里（约定 11.3 已随面板尺寸方案作废）：本层不再做任何缩放
   补偿——字号是固定的（画布.css 的 .note-prose），气泡 / 菜单 / 浮层按屏幕
   坐标定位（面板挪出画布层后没有缩放因子，见重构方案 5.8）。

   加载顺序：index.html 里在 画布-笔记.js、画布-笔记编辑.js 之后，且在三个
   界面件（笔记气泡 / 笔记插入菜单 / 笔记链接浮层）之后（本文件创建实例时
   才用它们）。画布侧只在能编辑时才调 加载()/创建()；加载失败调用方退回只读
   渲染。内核和适配层（资源/笔记适配.js）都由 加载() 按需注入，index.html 不引
   它们——适配层在加载时要读 window.MilkdownKit，必须等内核就位（顺序在
   加载() 里保证）。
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
     显示层的收窄在 笔记适配.js（tel / ftp 画成不可点）；这里是提交入口的校验：
     界面不该让用户存一个点不了的链接（气泡的地址输入框、链接浮层的编辑态都在
     调命令之前走这里） */
  const 外链白名单 = /^(https?:\/\/|mailto:)/i;
  const 附件地址 = /^_附件\/[^/]+$/i;
  function 链接地址放行(地址) {
    const s = String(地址 === undefined || 地址 === null ? "" : 地址).trim();
    return s.charAt(0) === "#" || 外链白名单.test(s) || 附件地址.test(s);
  }

  /* ===== 弹层栈：Esc 两段式的底层（本文件的 实例.弹层开着()/关弹层() 就是它） =====
     开(名, 关闭函数) 登记一层；同层重复登记先关旧的；关顶 弹出最上面那层并关掉
     它（界面件的 关 都是可重入的：没开就返回，不会连环触发） */
  function 弹层栈() {
    const 列表 = [];
    return {
      开(名, 关闭) { this.关(名); 列表.push({ 名: 名, 关闭: 关闭 }); },
      关(名) {
        const i = 列表.findIndex((e) => e.名 === 名);
        if (i >= 0) { const 条 = 列表.splice(i, 1)[0]; 条.关闭(); }
      },
      开着() { return 列表.length > 0; },
      顶名() { return 列表.length ? 列表[列表.length - 1].名 : null; },
      关顶() { const 条 = 列表.pop(); if (条) { 条.关闭(); return true; } return false; },
      全关() { while (列表.length) { const 条 = 列表.pop(); 条.关闭(); } },
    };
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
    const 界面盒 = { 气泡: null, 菜单: null, 浮层: null };   /* 界面件控件（装配期还没有，桥里判空） */
    const 弹层根 = document.createElement('div');
    弹层根.className = 'note-popup-root';
    弹层根.setAttribute('data-note-editor-popup', '');   /* 画布侧的遮挡 / Esc / 滚轮判定认它 */
    弹层根.hidden = false;
    document.body.appendChild(弹层根);
    const 栈 = 弹层栈();
    const 占位文本 = String(NOTES.editorPlaceholder || '在这里写笔记…');

    /* ---- 弹层的公共事务：配色、定位、滚动 / 外点 / 面板收起时整栈收掉 ----
       弹层挂在 body 下（面板在画布层里跟着画布缩放，弹层按屏幕坐标摆、不跟着缩放，
       继承不到面板的 --np-* 配色——显示前从面板抄一遍。收弹层的监听挂在面板体
       （滚动）、面板元素（hidden 属性）、window（resize）、document
       （pointerdown 捕获：点在编辑器和弹层以外就收） */
    function 得视图() { return 视图盒.v; }
    function 配色() {
      const v = 视图盒.v;
      const 面板 = v && v.dom ? v.dom.closest('.note-panel') : null;
      let bg = '', fg = '', line = '', accent = '', divider = '';
      if (面板) {
        const cs = getComputedStyle(面板);
        bg = cs.getPropertyValue('--np-bg').trim();
        fg = cs.getPropertyValue('--np-fg').trim();
        line = cs.getPropertyValue('--np-line').trim();
        accent = cs.getPropertyValue('--np-accent').trim();
        divider = cs.getPropertyValue('--np-divider').trim();
      }
      弹层根.style.setProperty('--np-bg', bg || '#ffffff');
      弹层根.style.setProperty('--np-fg', fg || '#1f1f1f');
      弹层根.style.setProperty('--np-line', line || 'color-mix(in srgb, var(--np-fg) 14%, transparent)');
      弹层根.style.setProperty('--np-accent', accent || 'color-mix(in srgb, var(--accent, #c89b6c) 45%, var(--np-fg))');
      弹层根.style.setProperty('--np-divider', divider || '#4b4b4b');
    }
    /* 弹层摆位：锚矩形（屏幕坐标）+ 元素；上方优先放不下翻下方，左右夹进视口 */
    function 摆层(元素, 锚, 上方优先) {
      const 宽 = 元素.offsetWidth, 高 = 元素.offsetHeight;
      const vw = window.innerWidth, vh = window.innerHeight;
      let left = Math.round(锚.left + 锚.width / 2 - 宽 / 2);
      left = Math.max(8, Math.min(left, Math.max(8, vw - 宽 - 8)));
      let top;
      if (上方优先) {
        top = Math.round(锚.top - 高 - 8);
        if (top < 8) top = Math.round(锚.bottom + 8);
      } else {
        top = Math.round(锚.bottom + 8);
        if (top + 高 > vh - 8) top = Math.round(锚.top - 高 - 8);
      }
      top = Math.max(8, Math.min(top, Math.max(8, vh - 高 - 8)));
      元素.style.left = left + 'px';
      元素.style.top = top + 'px';
    }
    /* 任意两个文档位置的屏幕矩形（链接浮层的兜底锚） */
    function 选区矩形(view, from, to) {
      const a = view.coordsAtPos(from);
      const b = view.coordsAtPos(to);
      const left = Math.min(a.left, b.left);
      return { left: left, width: Math.max(a.right, b.right) - left, top: Math.min(a.top, b.top), bottom: Math.max(a.bottom, b.bottom) };
    }
    let 弹层监听已挂 = false;
    let 面板观察器 = null;
    let 视图观察器 = null;
    /* 面板滚动 / 面板收起 / 点外面：弹层栈整栈收掉。「+」不收——它锚的是光标
       所在的空块，光标没动它就还在，重摆到新位置即可 */
    function 收弹层() {
      栈.全关();
      if (界面盒.菜单) 界面盒.菜单.重摆();
    }
    /* 画布视图变了（拖动 / 捏合 / 缩放按钮 / 程序性取景都会走 updateTransform
       写 #world 的 style）：面板跟画布一起挪，fixed 的弹层和锚点脱节——全部
       关掉，「+」也收（下一轮编辑器状态更新会按新位置重新决定显隐）。
       observer 常驻但回调先看有没有弹层开着，没有弹层时每帧的 style 写入只是
       空转；canvas:gesturestart 是手势的显式信号，一并监听 */
    function 视图变了() {
      if (!栈.开着() && !(界面盒.菜单 && 界面盒.菜单.加号开着 && 界面盒.菜单.加号开着())) return;
      栈.全关();
      if (界面盒.菜单) 界面盒.菜单.收加号();
    }
    function 挂滚动关闭() {
      if (弹层监听已挂) return;
      弹层监听已挂 = true;
      const v = 视图盒.v;
      const 面板体 = v && v.dom ? v.dom.closest('.note-panel-body') : null;
      if (面板体) 面板体.addEventListener('scroll', 收弹层, { passive: true });
      const 面板 = v && v.dom ? v.dom.closest('.note-panel') : null;
      if (面板 && typeof MutationObserver === 'function') {
        /* 面板收起（自动隐藏 / 切层 / 手势）但没经过指针事件时（页面里按 Esc
           退层）也要把弹层收掉——盯着 hidden 属性 */
        面板观察器 = new MutationObserver(() => { if (面板.hidden) 收弹层(); });
        面板观察器.observe(面板, { attributes: true, attributeFilter: ['hidden'] });
      }
      window.addEventListener('canvas:gesturestart', 视图变了);
      const 世界 = (window.画布引擎 && window.画布引擎.dom && window.画布引擎.dom.world) || document.getElementById('world');
      if (世界 && typeof MutationObserver === 'function' && !视图观察器) {
        视图观察器 = new MutationObserver(视图变了);
        视图观察器.observe(世界, { attributes: true, attributeFilter: ['style'] });
      }
      window.addEventListener('resize', 收弹层);
      document.addEventListener('pointerdown', 弹层外点, true);
    }
    function 弹层外点(e) {
      const t = e.target;
      if (!(t instanceof Element)) return;
      if (弹层根.contains(t)) return;
      const v = 视图盒.v;
      if (v && (v.dom === t || v.dom.contains(t))) return;
      收弹层();
    }
    function 收监听() {
      if (!弹层监听已挂) return;
      弹层监听已挂 = false;
      const v = 视图盒.v;
      const 面板体 = v && v.dom ? v.dom.closest('.note-panel-body') : null;
      if (面板体) 面板体.removeEventListener('scroll', 收弹层);
      if (面板观察器) { 面板观察器.disconnect(); 面板观察器 = null; }
      if (视图观察器) { 视图观察器.disconnect(); 视图观察器 = null; }
      window.removeEventListener('canvas:gesturestart', 视图变了);
      window.removeEventListener('resize', 收弹层);
      document.removeEventListener('pointerdown', 弹层外点, true);
    }

    /* ---- 界面层的格式动作（三个界面件经 环境 用；直接在文档模型上 dispatch，
       不拦内核命令——地址校验在各自的提交入口做过了才走到这里） ---- */
    function 夹范围(范围) {
      const v = 视图盒.v;
      const size = v.state.doc.content.size;
      return { from: Math.max(0, Math.min(范围.from, size)), to: Math.max(0, Math.min(范围.to, size)) };
    }
    /* 范围里第一个链接标记（气泡地址框的预填 / 设链接时保留标题用） */
    function 取链接标记(范围) {
      const v = 视图盒.v;
      let 找到 = null;
      const { from, to } = 夹范围(范围);
      if (to <= from) return null;
      v.state.doc.nodesBetween(from, to, (n) => {
        if (找到) return false;
        const m = (n.marks || []).find((mk) => mk.type.name === 'link');
        if (m) { 找到 = m; return false; }
        return true;
      });
      return 找到;
    }
    function 取链接(范围) {
      const m = 取链接标记(范围);
      return m ? String(m.attrs.href || '') : '';
    }
    function 链接类型() {
      const v = 视图盒.v;
      return v ? v.state.schema.marks['link'] : null;
    }
    /* 给范围设链接（换地址）：先摘旧链接再上新（标题沿用旧的），光标回到范围 */
    function 设链接(范围, 地址) {
      const v = 视图盒.v;
      const 类型 = 链接类型();
      if (!v || !类型) return false;
      const { from, to } = 夹范围(范围);
      if (to <= from) return false;
      const 旧 = 取链接标记(范围);
      const TS = MK.pm.state.TextSelection;
      const tr = v.state.tr.removeMark(from, to, 类型)
        .addMark(from, to, 类型.create({ href: 地址, title: 旧 ? 旧.attrs.title : null }));
      tr.setSelection(TS.create(tr.doc, from, to));
      v.dispatch(tr.scrollIntoView());
      return true;
    }
    /* 链接浮层编辑态的提交：文字、地址一起写回（[文字](地址) 的整段替换） */
    function 设链接文字(范围, 文字, 地址) {
      const v = 视图盒.v;
      const 类型 = 链接类型();
      if (!v || !类型) return false;
      const { from, to } = 夹范围(范围);
      if (to <= from) return false;
      const 旧 = 取链接标记(范围);
      const 标题 = 旧 && 旧.attrs.title ? 旧.attrs.title : null;
      const 文本 = v.state.schema.text(String(文字), [类型.create({ href: 地址, title: 标题 })]);
      const TS = MK.pm.state.TextSelection;
      const tr = v.state.tr.replaceWith(from, to, 文本);
      tr.setSelection(TS.create(tr.doc, from + String(文字).length));
      v.dispatch(tr.scrollIntoView());
      return true;
    }
    function 去链接(范围) {
      const v = 视图盒.v;
      const 类型 = 链接类型();
      if (!v || !类型) return false;
      const { from, to } = 夹范围(范围);
      if (to <= from) return false;
      v.dispatch(v.state.tr.removeMark(from, to, 类型));
      return true;
    }
    /* 字色：存成 <span style="color: #rrggbb">文字</span>（适配层的配对标签标记，
       写回用原标签文字）；颜色 = null 是清除：剥掉范围里的颜色标签，文字留着 */
    function 设色(颜色) {
      const v = 视图盒.v;
      const 类型 = v ? v.state.schema.marks['note_tag'] : null;
      if (!v || !类型) return false;
      const { from, to } = 夹范围(v.state.selection);
      if (to <= from) return false;
      const tr = v.state.tr;
      if (颜色 == null || 颜色 === '') {
        /* 只剥颜色标签（span + style 带 color），下划线 / 上下标这些标签留着 */
        const 剥 = new Set();
        v.state.doc.nodesBetween(from, to, (n) => {
          for (const m of n.marks || []) {
            if (m.type === 类型 && m.attrs.tag === 'span' && /color/i.test(String(m.attrs.style || ''))) 剥.add(m);
          }
          return true;
        });
        剥.forEach((m) => tr.removeMark(from, to, m));
        if (!剥.size) return false;
      } else {
        const 值 = String(颜色).trim();
        tr.addMark(from, to, 类型.create({
          open: '<span style="color: ' + 值 + '">',
          close: '</span>',
          tag: 'span',
          style: 'color: ' + 值,
        }));
      }
      v.dispatch(tr);
      return true;
    }
    /* Ctrl+K 没选区：插一段空链接文字「链接文字」并选中（取消时 撤脚手架 撤掉） */
    function 开空链接文字() {
      const v = 视图盒.v;
      const 类型 = 链接类型();
      if (!v || !类型) return null;
      规范落点(v);
      const 起 = v.state.selection.from;
      const 文本 = v.state.schema.text('链接文字', [类型.create({ href: '', title: null })]);
      v.dispatch(v.state.tr.replaceSelectionWith(文本, false).scrollIntoView());
      const TS = MK.pm.state.TextSelection;
      v.dispatch(v.state.tr.setSelection(TS.create(v.state.doc, 起, 起 + 4)));
      return { from: 起, to: 起 + 4 };
    }
    function 撤脚手架(范围) {
      const v = 视图盒.v;
      const 类型 = 链接类型();
      if (!v || !类型) return;
      const { from, to } = 夹范围(范围);
      if (to <= from) return;
      const n = v.state.doc.nodeAt(from);
      const 还是脚手架 = n && n.isText && n.textContent === '链接文字' &&
        (n.marks || []).some((m) => m.type === 类型 && !String(m.attrs.href || ''));
      if (还是脚手架) v.dispatch(v.state.tr.delete(from, to));
      else v.dispatch(v.state.tr.removeMark(from, to, 类型));
    }
    /* 浮层「打开」：相对地址按渲染器的口径解析（_附件/… 加 笔记/ 前缀），
       新标签页 + noopener；白名单外的地址根本不给「打开」按钮 */
    function 打开地址(地址) {
      const s = String(地址 || '').trim();
      if (!链接地址放行(s)) return;
      const 目标 = /^_附件\//i.test(s) ? '笔记/' + s : s;
      window.open(目标, '_blank', 'noopener');
    }
    /* 插入菜单的「清单」：任务列表写回 - [ ]（方案 3.3）。kit 的 toggleTaskList
       默认给新清单 * 符号、且空项会被序列化成 <br /> 占位（空段落进 remark 的
       缺陷，和表格空格子同源）——切换之后把符号改成 -、给空项补一个空格并选中
       它（第一个字符直接替换空格），文件里不进 <br /> */
    function 插清单() {
      const v = 视图盒.v;
      if (!v) return false;
      const 零宽清单 = '​';
      const 命令s = 编辑器ctx.get(MK.core.commandsCtx);
      命令s.call(MK.gfm.toggleTaskListCommand.key);
      const tr = v.state.tr;
      let 选中 = null;
      v.state.doc.descendants(function (n, pos) {
        if (n.type.name === 'bullet_list' && !n.attrs.marker) {
          tr.setNodeMarkup(pos, null, Object.assign({}, n.attrs, { marker: '-' }));
        }
        if (n.type.name === 'list_item' && n.attrs.checked != null && n.childCount === 1 &&
            n.firstChild.type.name === 'paragraph' && n.firstChild.content.size === 0) {
          const 起 = pos + 2;                       /* 项开 1 + 段落开 1 = 段落内容起点 */
          tr.insertText(零宽清单, 起, 起);
          if (选中 == null) 选中 = 起;
        }
        return true;
      });
      v.dispatch(tr);
      if (选中 != null) {
        const TS = MK.pm.state.TextSelection;
        v.dispatch(v.state.tr.setSelection(TS.create(v.state.doc, 选中, 选中 + 1)));
      }
      return true;
    }
    /* 插入菜单的「标题 N」：空块变标题。空标题和空表格格子同一类缺陷（mdast
       里 children 缺失，序列化必崩）——补一个零宽空格并选中它，用户打的第一个
       字直接替换掉；没打就存成含零宽空格的标题，往返稳定也不可见 */
    function 插标题(级别) {
      const v = 视图盒.v;
      if (!v) return false;
      const 命令s = 编辑器ctx.get(MK.core.commandsCtx);
      命令s.call(MK.commonmark.wrapInHeadingCommand.key, 级别);
      const tr = v.state.tr;
      let 选中 = null;
      v.state.doc.descendants(function (n, pos) {
        if (n.type.name === 'heading' && n.childCount === 0) {
          const 起 = pos + 1;
          tr.insertText('​', 起, 起);
          if (选中 == null) 选中 = 起;
        }
        return true;
      });
      v.dispatch(tr);
      if (选中 != null) {
        const TS = MK.pm.state.TextSelection;
        v.dispatch(v.state.tr.setSelection(TS.create(v.state.doc, 选中, 选中 + 1)));
      }
      return true;
    }
    /* 插入菜单的「附件图片」：弹文件选择框，选中的文件走 选项.粘贴 的上传路径
       （和粘贴图片同一条路，见 画布-笔记编辑.js 的 粘贴） */
    function 选图片() {
      if (typeof 选项.粘贴 !== 'function') return;
      const 输入 = document.createElement('input');
      输入.type = 'file';
      输入.accept = 'image/png,image/jpeg,image/gif,image/webp,image/svg+xml';
      输入.style.display = 'none';
      输入.addEventListener('change', () => {
        const 文件们 = Array.prototype.slice.call(输入.files || []);
        if (文件们.length) 选项.粘贴({ 片段: null, 图片: 文件们 }, 实例盒.当前);
        输入.remove();
      });
      document.body.appendChild(输入);
      输入.click();
      /* 兜底：一直没选也清掉，不在 body 里堆垃圾 */
      setTimeout(() => { if (输入.parentNode) 输入.remove(); }, 60000);
    }

    /* ---- 界面环境（三个界面件只认这里的接口，不碰内核对象）---- */
    const 环境 = {
      MK: MK,
      容器: 弹层根,
      栈: 栈,
      图标: 图标,
      文案: NOTES,
      选项: 选项,
      得视图: 得视图,
      配色: 配色,
      摆层: 摆层,
      选区矩形: 选区矩形,
      挂滚动关闭: 挂滚动关闭,
      命令: (名, 载荷) => { 编辑器ctx.get(MK.core.commandsCtx).call(名, 载荷); },
      地址放行: 链接地址放行,
      提示: (文本) => { if (typeof 选项.提示 === 'function') 选项.提示(String(文本 || '')); },
      取链接: 取链接,
      设链接: 设链接,
      设链接文字: 设链接文字,
      去链接: 去链接,
      设色: 设色,
      开空链接文字: 开空链接文字,
      撤脚手架: 撤脚手架,
      打开地址: 打开地址,
      选图片: 选图片,
      插清单: 插清单,
      插标题: 插标题,
    };
    let 编辑器ctx = null;         /* 装配界面 里赋值（环境.命令 用） */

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
      /* 整段正好是一个 ```x-page / ```x-html 围栏块（从别处复制来的正确写法）：解析成
         嵌入块原样插进文档，不当普通文字插。页面嵌入没有插入菜单项，粘贴和手写源码
         是它的入口（方案 5.9，2026-12-18 收窄）。只认「整段就是一个块」——混在长文里
         的围栏照常走下面的纯文字路径 */
      if (/^```x-(page|html)[ \t]*\n[\s\S]*\n?```$/.test(修剪) && 编辑器ctx) {
        const 解析 = 编辑器ctx.get(MK.core.parserCtx)(修剪);
        const 块 = 解析 && 解析.firstChild;
        if (块) {
          event.preventDefault();
          规范落点(view);
          const M = MK.pm.model;
          const 空段 = view.state.schema.nodes.paragraph.create(null, null);
          view.dispatch(view.state.tr.replaceSelection(new M.Slice(M.Fragment.fromArray([块, 空段]), 0, 1)).scrollIntoView());
          return true;
        }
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
      /* 装配三个界面件（气泡 / 插入菜单 / 链接浮层）。哪个没加载出来就跳过哪个
         （只影响那一个入口，不连坐） */
      try {
        if (window.笔记气泡 && typeof window.笔记气泡.创建 === 'function') 界面盒.气泡 = window.笔记气泡.创建(环境);
        if (window.笔记插入菜单 && typeof window.笔记插入菜单.创建 === 'function') 界面盒.菜单 = window.笔记插入菜单.创建(环境);
        if (window.笔记链接浮层 && typeof window.笔记链接浮层.创建 === 'function') 界面盒.浮层 = window.笔记链接浮层.创建(环境);
      } catch (err) {
        console.error('[笔记编辑器] 界面件装配失败：', err && (err.stack || err.message || err));
      }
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
          栈.全关();
          收监听();
          ['气泡', '菜单', '浮层'].forEach((名) => { if (界面盒[名]) { try { 界面盒[名].销毁(); } catch (err) { /* 已坏就跳过 */ } } });
          界面盒.气泡 = 界面盒.菜单 = 界面盒.浮层 = null;
          弹层根.remove();
          return editor.destroy();
        },
        /* Esc 两段式（画布-笔记编辑.js 在捕获阶段调）：栈非空 = 弹层开着，
           关弹层关掉最上面那层（链接框 → 字色面板 → 气泡 / 菜单 / 链接浮层） */
        弹层开着() { return 栈.开着(); },
        关弹层() { return 栈.关顶(); },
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

    /* ---- 界面装配：组件配置、图标、视图属性、界面件桥、快捷键、占位 ----
       （写在 return 之后是函数声明提升：装配界面 在 适配.创建 的异步流程里被调；
       用的 选项 / 界面盒 / 环境 是 创建() 的参数和闭包） */
    function 装配界面(editor) {
      编辑器ctx = editor.ctx;
      editor.config(function (ctx) {
        /* 组件配置（原来在 适配层，第 4 步搬到这里）：列表标签、表格行列控件的
           图标。链接浮层是自己的（资源\笔记链接浮层.js），不配 Crepe 那份 */
        ctx.set(MK.listItemBlock.listItemBlockConfig.key, {
          renderLabel: function (props) {
            if (props.checked == null) return props.listType === 'bullet' ? (图标.bulletIcon || '') : props.label;
            return props.checked ? (图标.checkBoxCheckedIcon || '') : (图标.checkBoxUncheckedIcon || '');
          },
        });
        ctx.set(MK.tableBlock.tableBlockConfig.key, {
          renderButton: function (type) { return 图标[表格按钮[type]] || ''; },
        });
        /* 视图属性：粘贴接管、「/」拦截、链接点击接管（都走 ProseMirror 的视图
           属性，比 DOM 监听可靠）。「/」和点击经 界面盒 转给界面件——装配期它们
           还没创建，判空 */
        ctx.update(MK.core.editorViewOptionsCtx, function (opts) {
          return Object.assign({}, opts, {
            handlePaste: 粘贴接管,
            handleTextInput: function (view, from, to, text) {
              const 菜 = 界面盒.菜单;
              return 菜 ? Boolean(菜.输入(view, from, to, text)) : false;
            },
            handleClick: function (view, pos, event) {
              const 浮 = 界面盒.浮层;
              return 浮 ? Boolean(浮.点击(view, pos, event)) : false;
            },
          });
        });
      })
        .use(MK.listItemBlock.listItemBlockComponent)
        .use(MK.tableBlock.tableBlock)
        .use(表格占位插件())
        .use(界面桥插件())
        .use(菜单键桥插件())
        .use(占位插件())
        .use(快捷键插件());
    }

    /* ---- 表格空单元格占位：空段落进 mdast 序列化器会崩（containerPhrasing 读
       undefined.length——kit 的 gfm 表格写出对空格子的这条缺陷，插入表格、行列
       控件加行加列、用户清空格子都会踩中）。这里在每个事务之后把空格子补一个
       空格：格子看着是空的、存的是空格，序列化永远过。倒序插入免去位置映射。
       撤销 / 重做的事务不做（history 插件给它们打了 history$ 开头的 meta，同名
       PluginKey 会因计数器错位，所以直接扫 meta 表）：撤销把空格撤掉再补回去，
       等于把撤销整个抵消掉 ---- */
    function 表格占位插件() {
      return MK.utils.$prose(function () {
        const Plugin = MK.pm.state.Plugin;
        const PluginKey = MK.pm.state.PluginKey;
        const 是撤销或重做 = (t) => t.meta && Object.keys(t.meta).some((k) => k.indexOf('history$') === 0);
        return new Plugin({
          key: new PluginKey('note-table-fill'),
          appendTransaction: function (trs, 旧状态, 新状态) {
            if (!trs.some((t) => t.docChanged)) return null;
            if (trs.some(是撤销或重做)) return null;
            const 零宽 = '​';   /* 普通空格会被表格 / 标题裁剪，回读又是空节点，零宽空格往返稳定 */
        const 空们 = [];
            新状态.doc.descendants(function (n, pos) {
              if ((n.type.name === 'table_cell' || n.type.name === 'table_header') &&
                  n.childCount === 1 && n.firstChild.type.name === 'paragraph' && n.firstChild.content.size === 0) {
                /* 格子 [pos, …] → 段落 [pos+1, …] → 段落内容起点 pos+2（cellContent
                   固定是一个段落，子数 1 时就是这个结构）。插在格子开边界上文本
                   没有落点，会弄出坏结构 */
                空们.push(pos + 2);
              }
              return true;
            });
            if (!空们.length) return null;
            空们.sort((a, b) => b - a);
            const tr = 新状态.tr;
            for (const 起 of 空们) tr.insertText(零宽, 起, 起);
            return tr;
          },
        });
      });
    }

    /* ---- 界面桥：把编辑器状态变化的每一轮转给三个界面件 ----
       气泡 / 加号跟着选区走（出现、隐藏、重摆），菜单跟着锚块内容走（过滤词），
       链接浮层盯着文档变化（记录的链接范围失效就关）。装配期界面件还没有，
       判空；桥对象把插件生命周期和控件生命周期分开 */
    function 界面桥插件() {
      return MK.utils.$prose(function () {
        const Plugin = MK.pm.state.Plugin;
        const PluginKey = MK.pm.state.PluginKey;
        return new Plugin({
          key: new PluginKey('note-ui-bridge'),
          view: function (view) {
            return {
              update: function (v, prev) {
                if (界面盒.气泡) { try { 界面盒.气泡.更新(v, prev); } catch (err) { /* 界面件不连坐内核 */ } }
                if (界面盒.菜单) { try { 界面盒.菜单.更新(v, prev); } catch (err) { /* 同上 */ } }
                if (界面盒.浮层) { try { 界面盒.浮层.更新(v, prev); } catch (err) { /* 同上 */ } }
              },
              destroy: function () {
                ['气泡', '菜单', '浮层'].forEach((名) => { if (界面盒[名] && 界面盒[名].销毁) { try { 界面盒[名].销毁(); } catch (err) { /* 同上 */ } } });
                界面盒.气泡 = 界面盒.菜单 = 界面盒.浮层 = null;
              },
            };
          },
        });
      });
    }

    /* ---- 菜单键桥：菜单开着时上下键 / 回车 / 空块退格归菜单 ----
       Esc 不在这里拦——它由 画布-笔记编辑.js 的捕获监听走 弹层开着()/关弹层() */
    function 菜单键桥插件() {
      return MK.utils.$prose(function () {
        const Plugin = MK.pm.state.Plugin;
        const PluginKey = MK.pm.state.PluginKey;
        return new Plugin({
          key: new PluginKey('note-menu-keys'),
          props: {
            handleKeyDown: function (view, event) {
              const 菜 = 界面盒.菜单;
              if (!菜 || !菜.开着()) return false;
              return Boolean(菜.按键(event));
            },
          },
        });
      });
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
       $shortcut 的键表 = { 键位串: 命令 }；Ctrl+K 的实际动作在气泡的链接输入框
       （有选区 → 预填原地址；没选区 → 插空链接文字并选中），地址校验在提交时做 */
    function 快捷键插件() {
      return MK.utils.$shortcut(function (ctx) {
        const commandsCtx = ctx.get(MK.core.commandsCtx);
        const 删除线命令 = MK.gfm.toggleStrikethroughCommand.key;
        return {
          'Mod-Shift-x': function (state, dispatch, view) {
            return commandsCtx.call(删除线命令);
          },
          'Mod-k': function (state, dispatch, view) {
            if (view.composing || !view.editable) return false;
            const 气 = 界面盒.气泡;
            if (!气) return false;
            if (state.selection.empty) return Boolean(气.开空链接());
            return Boolean(气.打开链接框());
          },
        };
      });
    }
  }

  window.笔记编辑器 = { 名称: 'milkdown-kit', 加载: 加载, 创建: 创建 };
})();
