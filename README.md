# Langfuse 中文界面

给官方 Langfuse 加一层离线简体中文界面。无需重建 Docker 镜像，也无需迁移数据库。

这是独立社区浏览器扩展，与 Langfuse 官方无隶属关系。当前 **0.2.0** 面向 **Langfuse 4.98.0** 的常用界面，基于 v4.98.0 前端源码（commit `9daae4bb`）与离线浏览器回归测试适配，**不是全站完整汉化**。0.1.0 的 4.70.0 基线仍保留在 git 历史与上游仓库中。

> 0.2.0 适配说明：覆盖范围、已知限制见下文；交接时的执行计划与验收基线保留在 [AI_TRANSLATION_PLAN.md](AI_TRANSLATION_PLAN.md)，只读前端参考源码见 [langfuse-web/](langfuse-web/)。

![Langfuse 4.98.0 登录页中文界面实测（真实实例，2026-12-26；`No account yet?` 等非控件文本仍为英文）](docs/login-zh-4.98.png)

## 安装

适用于 Chrome、Edge 等支持 Manifest V3 扩展的桌面浏览器。

1. 从 [Releases](https://github.com/zleo-ai/langfuse-zh-ui/releases) 或本 fork 的构建产物获取 ZIP，解压到一个长期保留的目录。
2. 打开 `chrome://extensions`（Edge 为 `edge://extensions`），启用「开发者模式」。
3. 点击「加载已解压的扩展程序」，选择含 `manifest.json` 的目录。
4. 打开你的 Langfuse 网页，点击浏览器工具栏的扩展按钮，再点「切换为中文」。

点击「恢复英文」即可撤销本页翻译。客户端内跳转后继续生效；**整页刷新、重新打开网页后，需要再次点击启用**。本版本有意使用按次授权的 `activeTab`，不申请所有网站的常驻访问权限。

Codex 等应用内嵌浏览器未验证扩展安装能力，请用 Chrome 或 Edge。Firefox 与 Safari 未测试。

## 覆盖范围（0.2.0 / Langfuse 4.98.0）

- 登录、注册、重置密码、组织与项目入口。
- 侧栏分组与导航：Observability / Context management / Evaluation / Infrastructure / AI Gateway 分组，以及 Tracing、Sessions、Users、Topics、Skills、Prompts、Playground、Scores、Evaluators、Human annotation、Datasets、Experiments、Dashboards、Alerts、AI Gateway（Gateway keys / Connections & Models / Budgets / Guardrails）、设置等导航与账户/版本菜单。
- 常用页面：Home、Dashboards / Widgets、Tracing 与 Observations 表格（工具栏、时间范围、视图、表头、筛选标签、分页）、API Keys、Model Definitions、LLM Connections、Evaluators、Datasets、Experiments、Prompts、Playground、Skills 等页面的静态标题、表头、按钮、标签、占位文字与部分弹窗/对话框标题。
- 设置：项目设置（General、API Keys、MCP & CLI、LLM Connections、Model Definitions、Protected Labels、Scores Configs、Members、Groups、Integrations、Exports、Batch Actions、Audit Logs、Notifications、V4 migration 等）、组织设置、成员与邀请。
- 识别动态插入的界面元素；支持恢复原文。
- 词典 3057 条，全部为 v4.98.0 生产源码中的静态 UI 字面量（另含官方 v4.98.0 `@langfuse/shared` 提供的时间范围、角色显示名与系统视图预设名称）；采用精确词典匹配，没有模型调用或自动翻译服务。

保持原文：输入框的值、代码区、编辑器、Markdown 展示区、数据表格单元格内容与表格内普通文字（仅对纯图标行操作按钮的 `aria-label`/`title` 做了受限例外）、详情页/实体页的用户命名标题、实体链接。

仍可能显示英文：

- 长说明与引导段落、校验错误/提示消息、toast、图表内部文案、多数 `<select>` 选项（`role="option"`）以及非控件的普通文本；
- 含动态计数/插值的文案（如 `Columns 34/66`、`Page 1 of 3`、人数、金额等）；
- 实体详情页上的标题、小节标题与弹窗标题（为避免误翻用户命名而整体保护，按钮、tab 等控件仍可翻）；
- 部分复杂筛选器/条件编辑器中的选项值，以及尚未收录的新文案或错误页；`h4`–`h5` 标题不翻译；
- 某些情况下，用户自定义名称恰好等于白名单标题词并出现在非详情页的标题位置时仍可能被误翻；可点「恢复英文」核对。

服务端日志、API、SDK、用户提交的数据不会被修改。

## 权限与数据

只有 `activeTab` 和 `scripting` 权限：用户点击扩展后，在当前网页注入本地词典与翻译代码。通过应用路径配合页面标题或 Langfuse 官网链接识别目标页面。不读取密码值、不发送网络请求、不保存页面正文、不上传遥测、不调用外部翻译接口。

此识别用于避免误用，不是身份认证机制。请在自己的 Langfuse 页面上使用。

## 开发

当前本地工作副本位于桌面：`%USERPROFILE%\Desktop\langfuse-zh-ui`（Windows，2026-12-26 从默认工作区迁移）。需要 Node.js 22+；构建优先调用系统 `zip`，缺失时会回退到内置 ZIP 写入（Windows 本地无需额外装 `zip`）。

```sh
npm ci
npx playwright install chromium
npm test
npm run build
```

也可以用已有 Chrome 运行测试：`CHROME_PATH=/path/to/chrome npm test`。

输出目录为 `dist/langfuse-zh-ui/`，安装包为 `dist/langfuse-zh-ui-0.2.0.zip`。包中只有扩展文件、README 和许可证。版本号统一取自 `package.json`，构建脚本会校验 `extension/manifest.json` 与之一致。

当前 `npm test` 包含 80 条 Playwright 离线浏览器回归（合成 fixtures，不连真实 Langfuse 服务）：原有 26 条输入/保护/恢复/无关站点测试保持通过，新增覆盖 4.98 路由与详情保护、侧栏分组标题、API Keys / Model Definitions 页面、日期范围与表格控件、词典语义回归等。

补译请编辑 `extension/dictionary.js`；只添加生产源码中真实界面文案。静态 h1–h3 标题还需同时加入 `extension/translate.js` 的 `headings` 白名单。避免添加用户提示词或回复样例。修改元素选择范围时，应补充「同样的英文出现在用户数据中仍保持原文」的测试。

### 验证状态

- 2026-12-26：`npm test` 80/80 通过，`npm run build` 生成 `dist/langfuse-zh-ui-0.2.0.zip`（8 个文件，ZIP 完整性校验通过）。
- 适配依据为 v4.98.0 前端源码（commit `9daae4bb`）、官方 v4.98.0 tag 的 `@langfuse/shared` 显示常量，以及合成 DOM fixture 的离线浏览器回归。
- **真实实例实测（2026-12-26，Langfuse 4.98.0）**：把构建产物 `dist/langfuse-zh-ui/` 作为未打包扩展加载进 Chromium，扩展弹窗页面可正常打开（显示「切换为中文」「恢复英文」）；在目标实例的登录页上启用同一份构建脚本后，登录标题、邮箱、密码、忘记密码、登录按钮与注册链接译为中文（见 [docs/login-zh-4.98.png](docs/login-zh-4.98.png)），恢复英文后与原页面一致。
- 随后在同一个可见浏览器窗口登录进入该项目首页（`Home | Langfuse`）：侧栏分组与导航（首页、仪表盘、可观测性、调用追踪、会话、用户、主题、告警、上下文管理、技能、提示词、评估、试验场、评分、评估器、人工标注、数据集、实验、基础设施、AI 网关）、筛选入口与时间范围（`筛选条件`、`过去 1 天`）、统计卡片标题（观测记录、调用链）等已显示中文；`Traffic`、`Observations by level`、`Trace names`、`Cost and usage` 等图表标题、说明段落、图例与数据名称保持英文，符合“常用控件 + 静态标题，非全站”的当前覆盖口径。项目首页截图含内部数据，仅保留在本地 `.work/`，未提交到仓库。
- **未验证范围**：登录后的其余页面（Tracing、Settings、AI Gateway 等）尚未在真实实例逐页实测，仅由源码核对与离线 fixture 回归覆盖；工具栏按钮点击授权流程与刷新后重新启用也未纳入自动化验证（真实页面验证使用构建包中的同一份脚本在页面内启用）。
- `docs/login-zh.png` 为 0.1.0 时期 4.70.0 登录页的实测截图，保留作历史参考。

## 社区方案调研

核查日期：2026-10-29。

| 方案 | 核查结果 |
| --- | --- |
| [leon30083/langfuse-zh](https://github.com/leon30083/langfuse-zh) | 浏览器汉化插件。最后代码推送为 2025-11-28；manifest 有乱码，默认地址规则未覆盖通用登录页，无发布包。 |
| [yaxzh/langfuse-zh](https://github.com/yaxzh/langfuse-zh) | 原生简体中文社区分支，README 标明基于 4.30.0，提供社区 Docker 镜像。不能把它当作官方 4.70.0 的同版本替换。 |
| [Micdiane 的导航汉化分支](https://github.com/Micdiane/langfuse/tree/feat/i18n-navigation-zh-cn) | 2026-10-26 增加导航层中文和语言选择；提交说明明确不覆盖导航之外的界面。 |

本项目从零实现，只参考上述方案的公开说明来比较交付形式，不复制其代码或词典。Langfuse 名称与商标属于原权利人。

## License

MIT，见 [LICENSE](LICENSE)。
