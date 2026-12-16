---
name: canvas-prototype
version: 2.2.1
description: 用无限画布搭建与维护原型（2.0：声明式 .page.js 默认轨道 + HTML 逃生页、构建期布局只读渲染、画布拼装台、agent CLI）。用户提到画布原型 / 画布模板 / 页面清单 / 流程框 / 交互标注 / 标注模板 / 原型快照 / 笔记区 / 拼装台，或要求新建/修改原型项目时使用。
---

# canvas-prototype 2.0（按需路由，别整篇读文档）

本仓库是 2.0 工具链。**先看路由表，按任务读对应入口；不要一次加载全部文档。**

## 任务路由

| 用户要什么 | 先跑 / 先看 |
| --- | --- |
| 新建原型项目 | `node scripts/prototype-cli.js new <目录> --title <标题>`；模板在 `assets/template/` |
| 加页面 / 新建声明页 | `node scripts/prototype-cli.js new-page <根> --name <页名> [--frame <框> --arrow <文字>]` |
| 把已有 HTML 页登记进清单 | `node scripts/prototype-cli.js add-page <根> --name <名> --file 原型/x.html [--frame <框>]` |
| 改箭头 / 颜色 / 标注 / 分支 / 行列叠放 | `node scripts/prototype-cli.js edit-page <根> --page <页名> ...` |
| 建组件骨架 | `node scripts/prototype-cli.js new-component <根> --tag <标签> --props a,b` |
| 一次完成同步 + 体检 + 构建 + 增量快照 | `node scripts/prototype-cli.js verify <根> --json` |
| 部署到 ZCode Sites / 拉回线上改动 | `node scripts/notes-sync.js deploy <根>`；`pull <根> --site <线上地址>`（三方合并 + 基线拉回） |
| 单独体检 / 快照 | `node scripts/prototype-cli.js lint <根>`；`node scripts/prototype-cli.js snapshot <根> --only <页名>` |
| 画布可视化改清单 / 拼声明页 | 从本地服务打开 `资源/拼装台.html`、`资源/页面拼装台.html` |
| 改拼装台本身 | `资源/拼装台.js`、`资源/页面拼装台.js`（公共逻辑在 `资源/工作台公共.js`）；改完跑对应端到端 |
| 页面 schema / 节点字段 / 组件契约 | `docs/页面schema.md` |
| 阶段范围、缺口与架构边界 | `docs/2.0进度总览.md` 与 `docs/P3-画布拼装.md`、`docs/P4-agent工具链.md` |
| 规则测试 / 回归 | `node scripts/ci.js --skip-build --skip-legacy`；单跑端到端见 README「验证」 |
| 标准任务指标 | `node scripts/benchmark-tasks.js --json`；说明见 `docs/标准任务集.md` |

所有命令的完整参数：`node scripts/prototype-cli.js help`。

## 核心约定

1. **清单是事实源**：`页面清单.js` 决定画布上有哪些页、流程框、箭头、标注、颜色与排布。改动一律通过 `资源/清单写回.js` 或 CLI / 拼装台写回，**保注释、保格式、一行一页**。
2. **页面双轨**：
   - 默认：`原型/<名称>.page.js`（组件树 JSON，`window.画布页面`）；schema 见 `docs/页面schema.md`；
   - 平权逃生页：薄 HTML + `资源/画布桥.js`，存量页面不强制迁移。
3. **截图 / 体检 / 导出**：`.page.js` 的访问地址统一经 `资源/声明页.html?页=…`；快照存 `快照/_webp/`，体检优先用 `lint-2.js`（1.x 规则 + schema / 登记 / 同名冲突）。
4. **启动方式**：
   - 直接双击 `index.html` 可查看（`file://`，经典脚本，无 fetch / ES module）；
   - 写笔记、拼装台保存、带笔记导出：双击项目根 `<项目名>.vbs`（模板内是 `template.vbs`）起本地服务。
5. **写路径安全**：本地服务只监听本机；写接口校验 Origin + `x-canvas-token` + 路径白名单 + 拒绝符号链接/逃逸 + 原子写。线上模式（`CANVAS_DATA_DIR`）笔记与拼装台保存写数据目录覆盖层，清单/声明页静态读取覆盖层优先；`notes-sync.js pull` 按部署基线拉回。
6. **引擎边界**：构建产物只读渲染 + 1.x 现算回退，不是排版/连线算法的从零重写；没有 `构建/布局.js` 或指纹过期会回退现算。`scripts/legacy/` 是 2.0 复用的 1.x 同步 / 体检内核。
7. **拼清单目标写法**：分支「到」与「锚」在清单里仍支持页面名称、画布编号（含自动编号如 `1-2.2`）、文件名或页面序号；拼清单里目标一律下拉选择（只列当前流程虚线框里的页面，选项显示画布卡片上的「编号 名字」，本框重名时写画布编号兜底），保存才写盘。
8. **导出**：只有一个 HTML 入口「HTML 画布（单文件）」：真页面内嵌 + 快照兜底；`file://` 导出要选一次快照文件夹。
9. **笔记按卡片隔离**：笔记头部除 `页面` / `组件` 外还有 `卡片`（清单「文件」原样，可带参数）；同一页面的底页卡与状态卡各记各的。组件没写 `备注` 时引擎自动生成页面内唯一标识。
10. **图标**：页面里写 `<i data-icon="名称"></i>`，由 `组件/公共/基础.js` 按 `组件/公共/图标.js` 填成 svg；名称对应 `原型/图标/<名称>.svg`。组件脚本要在基础.js 之后加载；基础.js 自动填动态插入与 Shadow DOM 里的图标，登记表缺名控制台提示一次。

## 最小工作流（做一页）

1. 确认项目根（同时含 `index.html`、`页面清单.js`、`资源/`）。
2. 新建/编辑页面：优先 `new-page` / `new-component`；复杂页面用页面拼装台或直接按 `docs/页面schema.md` 写 `.page.js`。
3. 登记与连线：`new-page` / `add-page` / `edit-page`（或拼装台）。
4. 运行 `node scripts/prototype-cli.js verify <项目根> --json`，按体检输出修复。
5. 需要标注/笔记时，遵循冻结契约：标注只改顶部 `window.标注数据` 数据区；笔记在 `笔记/<页面名>/`，头部含 `页面:`、`组件:`。

## 硬规则

- 不引入运行时框架、ES module、`fetch` 依赖；保持 `file://` 可用与离线可用。
- 不破坏冻结契约：清单中文字段语义、标注数据区写法、笔记头部与目录约定、页面尺寸声明与 `data-note`。
- 不手改生成文件：`页面索引.js`、`笔记清单.js`、`登记表.js`、`构建/布局.js`、`快照/` 由脚本生成。
- 失败的命令不留下半份文件；报错返回非 0。
- 不夸大架构：文档与汇报必须区分“阶段出口达成”与“算法重写 / 发布切换完成”。
