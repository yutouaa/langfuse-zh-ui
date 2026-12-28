# Langfuse 中文界面

给官方 Langfuse 加一层离线简体中文界面。无需重建 Docker 镜像，也无需迁移数据库。

这是独立社区浏览器扩展，与 Langfuse 官方无隶属关系。当前 **0.3.0** 面向 **Langfuse 4.98.0**，基于 v4.98.0 前端源码（commit `9daae4bb`）、生产源码静态文案核对与离线浏览器回归测试适配，**不是全站完整汉化**。0.1.0 的 4.70.0 基线仍保留在 git 历史与上游仓库中。

> 0.3.0 主要变化：首次启用后记住当前 Langfuse 站点为默认中文，后续刷新/重新进入自动生效；恢复英文时取消默认；补齐仪表盘、入门空态、设置、Playground、分页/搜索占位等漏翻。执行计划与验收基线见 [AI_TRANSLATION_PLAN.md](AI_TRANSLATION_PLAN.md)。

![Langfuse 4.98.0 登录页中文界面实测（真实实例，2026-12-26）](docs/login-zh-4.98.png)

## 安装

适用于 Chrome、Edge 等支持 Manifest V3 扩展的桌面浏览器。

1. 从 [Releases](https://github.com/zleo-ai/langfuse-zh-ui/releases) 或本 fork 的构建产物获取 ZIP（`langfuse-zh-ui-0.3.0.zip`），解压到一个长期保留的目录。
2. 打开 `chrome://extensions`（Edge 为 `edge://extensions`），启用「开发者模式」。
3. 点击「加载已解压的扩展程序」，选择含 `manifest.json` 的目录。
4. 打开你的 Langfuse 网页，点击浏览器工具栏的扩展按钮，再点「切换为中文」。若浏览器询问，请允许扩展访问当前站点——只申请当前 Langfuse 站点的权限，不会申请所有网站。

启用成功后弹窗显示「中文已启用，并已记住此站点默认中文。」；之后**刷新或重新进入该站点会自动显示中文，无需再点扩展按钮**。默认只按站点（origin）记忆；其他 Langfuse 域名首次仍需点击启用。

点击「恢复英文」会立即恢复当前页并取消该站点的默认中文（同时撤销该站点权限）。若未允许站点权限，则只能本次启用，弹窗会明确提示。Codex 等应用内嵌浏览器未验证扩展安装能力，请用 Chrome 或 Edge；Firefox 与 Safari 未测试。

**让 AI 助手直接帮同事安装**：把 `langfuse-zh-ui-0.3.0-ai.zip` 发给同事，让同事对能操作电脑的 AI 助手说「请阅读压缩包里的 `AI_INSTALL.md`，按说明安装并配置好」。该 AI 包与普通包扩展文件完全相同，另含给 AI 的分步安装/权限处理/验收/排错说明 `AI_INSTALL.md` 和文件校验清单 `SHA256SUMS.txt`（11 个文件）。说明源文件见 [AI_INSTALL.md](AI_INSTALL.md)。

## 覆盖范围（0.3.0 / Langfuse 4.98.0）

- 登录、注册、重置密码、组织与项目入口；侧栏分组/导航，以及账户、版本、文档菜单。
- Home 与四个 Langfuse 官方仪表盘（Home、Cost、Latency、Usage、Agent）的静态区块说明、图表标题/描述，Home 仪表盘选择器（搜索占位、分组标题、内置仪表盘名称、`default` 标记、空状态）。
- 表格：表头、分页（含 React 拆分节点的 `Page N of M`）、Env 前缀、筛选入口/空结果、动态搜索占位（`Search — e.g. …` 只翻固定前缀，查询示例原样保留）、行操作菜单/图标 aria-label、表格空状态。
- 时间范围预设及日历选项、tooltip、下拉空状态、版本状态提示、标题属性等。
- 入门/空状态：Sessions、Users、Alerts、Skills、Prompts、Scores、Evaluation、Annotation、Datasets、Experiments、Evaluators 等的 SplashScreen/引导卖点文案，Topics 空状态，Evaluators 推荐模板卡片。
- Playground：未配置模型提示、工具栏标签与弹出说明、消息区占位、输出标签、工具/Schema 对话框说明文案等。
- 设置与 AI Gateway：账号设置侧栏、组织/项目/AI Features/Public sharing/Danger Zone 的静态标题与说明、Gateway 自托管说明与文档链接、常见对话框文案。
- 词典 **3410** 条，全部来自 v4.98.0 生产源码或官方内置数据中的静态 UI 文案；保留原文及恢复机制。采用精确词典匹配，没有模型调用或自动翻译服务。

**保持原文 / 受保护的用户数据**：输入框的值、文本域、代码区/编辑器内容、Markdown 展示区、JSON 查看器、数据表格单元格与表格内普通用户文字（仅纯图标行操作按钮的 `aria-label`/`title` 例外）、实体详情页的用户命名标题与实体链接、图表系列名等用户数据。Playground 工具弹层里的用户工具名/描述、其他下拉中的用户选项也保持原文（只有 Langfuse 官方 Home 仪表盘选择器被单独放行）。

**仍可能显示英文（边界）**：

- 用户自建/简称的仪表盘名称、项目/组织/用户/模型/提示词/数据集等实体名称；Markdown 笔记、模型输出与查询结果。
- 含动态插值且尚无专门模板的句子（如带组织/项目名称的重命名说明、Topics 分步向导与模板构建状态、批量选择提示、视图保存预览、图表内部文案等）；`No experiments started…` 等个别新提示。
- 多数通用 `<select>`/命令面板中未收录的选项、复杂筛选器条件编辑器、校验错误、toast、文档悬浮卡片细节，以及尚未收录的新页面文案。
- 详情页用户标题保护优先；某些用户名称恰好等于白名单静态词时可能被翻译，可点「恢复英文」核对。0.3.0 仅按明确规则放行 `h4`/`h5`（Banner/弹窗/设置行等），不全局翻译标题。

服务端日志、API、SDK、用户提交的数据不会被修改。

## 权限与数据

- 必需权限只有 `activeTab`、`scripting`：点击扩展后在当前网页执行随包脚本。
- `optional_host_permissions` 为 `https://*/*`、`http://*/*`，但**不会自动注入任意网站**：没有静态 `content_scripts`。只有在已识别的 Langfuse 页面点击「切换为中文」并获授权后，才为当前站点（如 `https://你的实例/*`）注册持久动态脚本 `dictionary.js` + `translate.js` + `autostart.js`（`persistAcrossSessions: true`）。
- 「恢复英文」会注销该站点的动态脚本并移除权限；非 Langfuse 页面不会注册。
- 所有词典与代码都在扩展包内；不读取输入值/密码，不发送网络请求，不保存页面正文，不上传遥测，不调用外部翻译接口。通过应用路径配合页面标题或官网链接识别目标页面；这是避免误用的识别，不是身份认证。

## 开发

当前本地工作副本位于桌面：`%USERPROFILE%\Desktop\langfuse-zh-ui`（Windows）。需要 Node.js 22+；构建优先调用系统 `zip`，缺失时回退到内置 ZIP 写入。

```sh
npm ci
npx playwright install chromium
npm test
npm run build
```

也可以用已有 Chrome 运行测试：`CHROME_PATH=/path/to/chrome npm test`。输出目录为 `dist/langfuse-zh-ui/`，普通安装包为 `dist/langfuse-zh-ui-0.3.0.zip`（9 个文件：扩展脚本/弹窗/词典、`autostart.js`、README、LICENSE）。同时生成 AI 分发包 `dist/langfuse-zh-ui-0.3.0-ai.zip`（11 个文件：以上 9 个 + `AI_INSTALL.md` + `SHA256SUMS.txt`）。版本号统一取自 `package.json`，构建脚本校验 `extension/manifest.json` 与之一致。

当前 `npm test` 包含 **88** 条 Playwright 离线浏览器回归（合成 fixtures，不连真实 Langfuse 服务）。覆盖：输入/保护/恢复/无关站点、4.98 路由与详情保护、侧栏分组、API Keys/Model Definitions、日期范围/表格/分页、合并词典语义、官方仪表盘静态文案、真实 data-table 的筛选/Env/搜索占位/分页、SplashScreen 入门空态与 Topics、主页选择器/时间预设/动态搜索与筛选空态/tooltip/表格空态、Playground/Settings/用户工具名保护等。

补译请编辑 `extension/dictionary.js`（只添加生产源码真实界面文案）；静态 h1–h3 标题需同时加入 `extension/translate.js` 的 `headings`。修改元素范围必须补充「同一英文出现在用户数据/其他下拉选项中仍保持原文」的负向测试。

### 验证状态

- 2026-12-26：`npm test` **88/88** 通过；`npm run build` 生成 `dist/langfuse-zh-ui-0.3.0.zip`（9 个文件，ZIP 完整性校验通过）。
- 2026-12-28：新增 AI 分发包 `dist/langfuse-zh-ui-0.3.0-ai.zip`（11 个文件）及 [AI_INSTALL.md](AI_INSTALL.md)；ZIP 完整性和解压后 SHA-256 清单校验通过。
- 源码审计：v4.98.0 官方评测模板/仪表盘目录、SplashScreen/空状态、Design System 弹层/对话框、Settings、AI Gateway、Playground、Experiments 等逐组件核对。审计报告保留在本地 `.work/audit-*.json`（不提交，含内部页面路径但不含用户数据）。
- **真实实例实测（2026-12-26，目标登录实例 `idc-langfuse.changdu.vip`，已登录的真实 Chrome，v4.98.0）**：
  - 在真实 Chrome 中加载构建后的 `dist/langfuse-zh-ui/`，点击扩展弹窗「切换为中文」，弹窗确认「中文已启用，并已记住此站点默认中文。」；首页由英文变为中文（侧栏、分组、导航、环境/全部环境、筛选条件、过去 1 天、仪表盘默认/设为默认等）。
  - **刷新页面后未再点击扩展，页面自动恢复中文**，验证记住默认生效；此前扩展重新加载前后也已核对动态注册/权限保留与弹窗状态。
  - 已在真实页面查看并核对过登录页、Home、Tracing、Dashboards、Sessions、Users、Topics、Alerts、Skills、Prompts、Playground、Scores、Evaluators、Annotation、Datasets、Experiments、AI Gateway、Settings 等；对当时仍未汉化的项（如 Home Cost 仪表盘模板、空状态引导、Env/搜索占位/分页）已回填词典或窄作用域并由离线回归覆盖。
  - 最终一轮新增文案（Cost/Latency/Usage/Agent 其余 36 个内置 widget、Playground/设置弹层等）已通过源码对照核查与 88 条离线回归；最后一轮打包重载后弹窗再次确认已记住默认，但受桌面窗口切到后台影响，未在真实页面逐项重新截图复核全部新增文案，需用户刷新页面确认。
- **真实 Chrome 当场看到仍需刷新后确认的项**：最终构建重载时窗口未在前台，无法继续可靠截图；此前用户反馈的 Home Cost 仪表盘模板英文已按官方目录补入词典，刷新/重进后应显示中文。旧版 `docs/login-zh-4.98.png` 保留为登录页实测参考。

## 已知范围外

- 不会修改服务端、数据库、SDK、CLI 或 API 响应；只影响浏览器当前页面显示。
- 不提供语言切换持久化到服务端的能力；默认中文仅保存在当前浏览器 profile 内（Chrome 动态内容脚本与站点权限）。
- 其他 Langfuse 版本或自建定制页面的新文案可能仍为英文，欢迎按上面的词典/负向测试方式补充。

## 社区方案调研

核查日期：2026-10-29。

| 方案 | 核查结果 |
| --- | --- |
| [leon30083/langfuse-zh](https://github.com/leon30083/langfuse-zh) | 浏览器汉化插件。最后代码推送为 2025-11-28；manifest 有乱码，默认地址规则未覆盖通用登录页，无发布包。 |
| [yaxzh/langfuse-zh](https://github.com/yaxzh/langfuse-zh) | 原生简体中文社区分支，README 标明基于 4.30.0，提供社区 Docker 镜像。不能当作官方 4.70.0 的同版本替换。 |
| [Micdiane 的导航汉化分支](https://github.com/Micdiane/langfuse/tree/feat/i18n-navigation-zh-cn) | 2026-10-26 增加导航层中文和语言选择；提交说明明确不覆盖导航之外的界面。 |

本项目从零实现，只参考上述方案的公开说明来比较交付形式，不复制其代码或词典。Langfuse 名称与商标属于原权利人。

## License

MIT，见 [LICENSE](LICENSE)。
