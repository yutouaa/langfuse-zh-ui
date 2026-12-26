# Langfuse 4.98.0 中文界面适配计划（AI 交接）

- 交接日期：2026-12-26
- 目标仓库：https://github.com/yutouaa/langfuse-zh-ui （fork 自 zleo-ai/langfuse-zh-ui）
- 上游原仓库：https://github.com/zleo-ai/langfuse-zh-ui
- 本地工作副本：%USERPROFILE%\Desktop\langfuse-zh-ui（Windows；2026-12-26 从默认工作区迁移至桌面）
- 适配目标：Langfuse v4.98.0 的 Web 常用界面
- 参考前端源码：仓库内 langfuse-web/ （Langfuse v4.98.0，commit 9daae4bb4893b22f439e56bfd6fcc8858b2c077c）
- 交接时状态（历史）：上游原版 0.1.0 面向 Langfuse 4.70.0，4.98.0 适配尚未开始；基线 26/26 测试通过。
- 完成状态（2026-12-26）：**0.2.0 已完成 4.98.0 适配**——词典 3057 条（原 270 条 + 2787 条新增，另修正 5 条既有译文），`npm test` 80/80 通过（原 26 条 + 新增 54 条），`npm run build` 生成 `dist/langfuse-zh-ui-0.2.0.zip`。下文 §3–§7 为交接时的执行计划与验收基线，完成情况与已知限制以 README.md 为准。真实 4.98.0 实例实测（2026-12-26）：登录页与登录后的项目首页已确认中文生效；其余内页尚未逐页实测，详见 README「验证状态」。

本文件写给接手开发的 AI。请先完整阅读本文件、README.md、extension/ 三个核心文件和 tests/browser.test.cjs，再开始修改。langfuse-web/ 是只读参考快照，不是要修改或打包进扩展的代码。

## 1. 目标与边界

这是一个 Chrome / Edge 的 Manifest V3 离线中文界面扩展：用户点击扩展后，注入共享词典和翻译逻辑，把 Langfuse 常用界面英语替换为简体中文，可随时恢复英文。

本次目标是把原版 4.70.0 的适配升级到 **Langfuse v4.98.0**，不是给 Langfuse 服务端加 i18n，也不是全站逐句汉化：

- 只翻译受控界面元素：按钮、标签、表头、菜单项、导航链接、受信任的页面标题和控件属性。
- 保持精确词典匹配；不接入任何机器翻译/在线翻译服务。
- 长说明、动态错误、图表文案、部分复杂筛选器和新版新增文案可以暂时保留英文，但要在交付说明中列清楚。
- 永远不翻译用户数据、提示词内容、模型输出、表格单元格、用户创建的实体名称/标题、代码、JSON、Markdown 和编辑器内容。

## 2. 不可破坏的约束

1. 只保留 manifest_version 3、permissions: ["activeTab", "scripting"]；不添加 content_scripts、host_permissions、后台常驻、网络请求或外部依赖。保持点击才注入。
2. 翻译必须是纯本地、同步的词典精确匹配（text.trim().replace(/\s+/g, " ") 后查表）。不要加模糊替换或全文子串替换。
3. 不读取 input / textarea / select 的 value；只允许读 placeholder。不得修改表单值、contenteditable、代码、Markdown、表格内容等受保护区域。保护规则见 extension/translate.js 的 protectedContent / excluded 及现有测试。
4. 恢复英文必须恢复原文和原始空白；应用自己的更新不能被过时恢复覆盖。保持 MutationObserver 只在 pending 时批量 flush，避免变更循环。
5. 导航链接翻译必须有白名单约束：只翻译已知应用路由或外部文档链接；实体详情链接和用户命名内容保持英文。不要通过放宽正则把任意 /project/... 深层路径放进来。
6. 保持原有的标题白名单与详情页保护，并针对 4.98 的新详情路由补防护测试。标题不是全局可翻译，只有已知页面标题才允许。
7. langfuse-web/ 仅作只读参考，禁止修改，也不加入扩展构建 zip。快照不含 langfuse-web/src/ee（该目录另行适用 Enterprise License），不要从上游补进公开 fork；如确需查 EE 源码，从官方指定 tag 阅读即可。
8. 不提交 node_modules、dist、测试报告、密钥、内部 URL、真实业务数据。测试只能用合成 fixtures，不联网。
9. 保留 MIT LICENSE、原项目归属和 fork 关系；README 更新时继续说明本项目是社区扩展、与 Langfuse 官方无隶属关系。

## 3. 已初步确认的 4.98 差异（请用源码逐项核对）

以下是 read-only 阅读 v4.98.0 源码后发现的真实适配点，不是凭猜测补词：

### 3.1 路由与设置页 slug

参考：langfuse-web/src/components/layouts/routes.tsx、langfuse-web/src/features/projects/ProjectSettingsPage.tsx、langfuse-web/src/components/PagedSettingsContainer.tsx。

- 现有 extension/translate.js 的 routes 正则和白名单还停留在 4.70 的项目页面和少量 settings 子页，必须按 4.98 ROUTES 更新。
- 4.98 项目侧栏包含 Observability / Context management / Evaluation / Infrastructure 分组，菜单有 Home、Dashboards、Tracing、Sessions、Users、Topics、Alerts、Skills、Prompts、Playground、Scores、Evaluators、Human annotation、Datasets、Experiments、AI Gateway 等。
- 组织级新路由包含 /organization/[organizationId]/ai-gateway 及子页；项目设置页已变成设置列表，新增 slug 包括 developer-tools、protected-prompt-labels、scores、groups、exports、batch-actions、audit-logs、notifications 等，模型定义是 /settings/models。
- 项目设置页也会渲染指向 /v4-migration 的链接；若保留该菜单项翻译，recognized 的应用路由判断与 routes 白名单都要同步检查。
- 详情页/实体页（例如 /traces/:id、/skills/:name、/evals/:id、/settings/models/:id）不得因为放宽路由而翻译实体标题或实体链接。建议为路由白名单保留“只允许已知静态页和设置首层 slug”的原则，并用测试锁住。

### 3.2 侧栏分组标题的 DOM 已变化

参考：langfuse-web/src/features/app-shell/components/SidebarNavigation.tsx。

旧版扩展把 [data-sidebar="group-label"] 放进 controls 选择器。v4.98 的 NavigationGroup 现在大致是：

~~~tsx
<div role="group" aria-labelledby={headingId}>
  <div id={headingId}><span>{title}</span></div>
  <ul>...</ul>
</div>
~~~

分组标题变成普通 span，不再有 data-sidebar="group-label"。如果只往 dictionary 加“Context management”等词，侧栏分组标题仍然不会翻。请根据新的组件结构添加范围明确、不会吞用户内容的 controls 或 allowed 规则，并补 DOM fixture 测试（例如 role="group" 下的标题翻译，而用户正文中的同名 span 保持原文）。

### 3.3 新的页面标题与详情保护

- 更新 extension/translate.js 的 headings 白名单，加入新页面实际标题（例如 Model definitions / Model Definitions、Project API Keys、Project Members、Personal Notifications、Project Settings 等；以源码中 Header/ContainerPage 的 title 为准）。
- 更新详情页标题保护正则，覆盖 4.98 的新实体路由，至少检查 skills、evals、annotation-queues、dashboards、alerts、users、settings/models 等；任何用户命名标题与通用 UI 词相同（例如 Settings、Save）时都必须保持英文。
- 现有测试已经验证旧详情路由，新增测试不要削弱旧保护。

### 3.4 词典

extension/dictionary.js 目前约 270 条，面向 4.70。4.98 需要继续按页面补词，但只补真实产品 UI 文案；不要从故事/测试 fixture 或用户数据里抄文案。

重点优先项（表示例，不是完整词表）：

- 导航与侧栏：Context management、Infrastructure、AI Gateway、Topics、Skills、Human annotation、Collapse sidebar、Expand sidebar、Active incident、V4 preview、Book a call、Upgrade plan 等。
- 项目设置：MCP & CLI、Model Definitions、Protected Labels、Scores Configs、Groups、Exports、Batch Actions、Audit Logs、Notifications、V4 migration、Project Members、Membership Invites、Personal Notifications 等。
- API Keys：Project API Keys、Create new API keys、Created By、Created、Last used、Expires、Delete API key、Search by name、Open actions menu 等。
- Model Definitions：Model definitions、Add Model Definition、Test Model Match、Edit model、Delete model、Model configuration、Pricing、Prices、Pricing Tiers、Conditions、Usage Type、Price per unit、Model observations 等。
- 表格/筛选/时间：Past 1 hour、Past 3 hours、Past 6 hours、Past 1 day、Past 3 days、Past 7 days、Past 14 days、Past 30 days、Past 90 days、Past 1 year、My Views、Quality、Row height、Search filters、Expand all、Collapse all、Select all、Deselect All 等。

翻译风格沿用现有词典：

- Langfuse、API、MCP、CLI、SDK、JSON、CSV、LLM 等专名/缩写保留原文；通用词翻译为简体中文。
- 术语保持一致：Tracing=调用追踪、Traces=调用链、Observations=观测记录、Sessions=会话、Prompts=提示词、Datasets=数据集、Evaluators=评估器、Playground=试验场、Dashboards=仪表盘、Alerts=告警、Scores=评分。
- 大小写变体和标点会命中不同 key，例如 Model Definitions 与 Model definitions 要分别处理，但不要给几乎一样的通用词无依据地堆叠。
- 动态数字文本（如 Columns 34/66、Page 1、Filters 1）默认不在精确词典里；如果确需翻译，必须单独设计受限的 pattern 规则并做“用户文本不被误翻”的测试，不要为了多翻几条而引入全局正则替换。

## 4. 建议执行顺序（逐页、可验证）

1. 建工作分支（项目策略是 fork 到自有 GitHub，当前仓库 origin 即自有 fork；不要直接改上游）。
2. 先通读现有 extension/translate.js、extension/dictionary.js、tests/browser.test.cjs，运行一次 npm ci / npm test 记录基线。
3. P0：按 routes.tsx、SidebarNavigation.tsx、PagedSettingsContainer.tsx、ProjectSettingsPage.tsx 更新路由、标题白名单、侧栏分组 DOM 支持；补对应 fixture 测试。
4. P1 高频页：
   - 侧栏、项目/组织切换、账户菜单、设置菜单
   - Home / Dashboards
   - Tracing / Observations 表格页（含日期筛选、分页、表头、空状态、工具栏）
   - API Keys
   - Model Definitions（列表、详情、编辑弹窗）
   - LLM Connections、Members、Integrations、Exports
5. P2 其余页面：Sessions、Users、Topics、Alerts、Skills、Prompts、Playground、Scores、Evaluators、Human annotation、Datasets、Experiments、Notifications、V4 migration 等。
6. 每完成一页：只从生产 tsx 源码确认文案 → 补词典/白名单/保护 → 加测试 → 跑全量 npm test。不要一次性大改全部，避免保护规则回归。
7. 最后统一改版本号、README 和构建产物，自检后再提交到自有 fork（未经用户要求不要向上游发 PR）。

建议维护一份工作记录，按页面记录：页面/路由、已核对源码文件、新增词条、DOM/路由逻辑改动、对应测试、剩余英文（未覆盖原因）。

## 5. 测试要求

- 现有 26 个浏览器测试必须全部通过，原有“表单值不读写、受保护代码/ Markdown、用户表格单元格、详情页标题保护、无关站点不变、DOM 更新与恢复、无网络请求”等断言不能删弱。
- 新增 tests/browser.test.cjs 用例至少覆盖：
  1) 4.98 侧栏 role="group" 下的分组标题能翻译；同类文本出现在普通用户内容/详情标题时保持英文。
  2) 4.98 新增的顶层路由和 settings slug 链接能翻译（如 /topics、/skills、/annotation-queues、/settings/models、/settings/developer-tools、/settings/audit-logs、/organization/.../ai-gateway 等）。
  3) 新详情路由（/skills/xxx、/evals/xxx、/settings/models/xxx 等）的用户标题、面包屑/实体链接不被翻译。
  4) 新增 API Keys / Model Definitions 页面文案、表头、按钮和 placeholder 能翻译。
  5) 恢复英文精确还原；受保护内容和表单值不受影响；仍无意外网络请求。
- 运行：
~~~sh
npm ci
npx playwright install chromium
npm test
npm run build
~~~
- 需要浏览器路径时沿用 CHROME_PATH 方式。所有测试只能使用合成 fixture，不连真实 Langfuse 服务。
- 若新增/修改了 controls 或动态规则，必须自行证明用户数据不被误翻，并在测试里加入反例。

## 6. 版本、文档与构建

- 当前版本 0.1.0。适配完成后统一升为 0.2.0：package.json、package-lock.json、extension/manifest.json、scripts/build.cjs、.github/workflows/ci.yml 中硬编码的 0.1.0/zip 名都要同步；最好让 build.cjs 从 package.json 读取版本，避免下次漂移。
- README.md 当前仍写“面向 Langfuse 4.70.0”和旧截图说明，需要改为 4.98.0 的目标、覆盖范围、限制和测试状态；不要伪造未实测的截图或全覆盖声明。保留原项目归属、MIT LICENSE、社区扩展声明。
- 保留现有构建方式；npm run build 生成 dist/langfuse-zh-ui-0.2.0.zip（dist/ 已忽略，不提交）。确认 zip 仍只含扩展必要文件、LICENSE 和 README，不包含 langfuse-web/、node_modules、测试或源码快照。
- 代码与文档改动提交到 yutouaa/langfuse-zh-ui 的自有 fork；源仓库 zleo-ai/langfuse-zh-ui 目前只保留为 upstream，不向其推送。

## 7. 交付定义（Definition of Done）

- P0/P1 计划页面已按 4.98 源码更新并验证；P2 若未完成，在交付说明列出未覆盖页面和原因。
- dictionary.js 只增加真实 UI 文案；路由、DOM、标题保护逻辑有明确改动和源码依据。
- npm test 全部通过（含新增回归），npm run build 成功。
- README/版本号已更新，未修改 langfuse-web/，未引入网络、权限或数据泄露问题。
- 最终交付说明写清楚：修改文件、覆盖页面、测试数量和命令、构建 zip 路径、已知仍为英文的范围。

## 8. 关键参考文件

- 扩展入口与隐私模型：extension/manifest.json、extension/popup.js、extension/translate.js
- 词典：extension/dictionary.js
- 测试：tests/browser.test.cjs
- 构建：scripts/build.cjs、package.json、.github/workflows/ci.yml
- 4.98 导航/路由：langfuse-web/src/components/layouts/routes.tsx
- 4.98 侧栏 DOM：langfuse-web/src/features/app-shell/components/SidebarNavigation.tsx、AppShellSidebarPanel.tsx、SidebarNavItem.tsx
- 4.98 设置页：langfuse-web/src/features/projects/ProjectSettingsPage.tsx、langfuse-web/src/components/PagedSettingsContainer.tsx
- 4.98 模型定义：langfuse-web/src/features/models/（ModelsSettings、ModelDefinitionsTable、ModelDetailPage、UpsertModelFormDialog 等）
- 4.98 其余页面文案：langfuse-web/src/features/ 对应 feature 目录下的生产 tsx（排除 .stories.tsx、.clienttest.tsx、__tests__）

以上快照只包含 Langfuse v4.98.0 的 web/src 核心 MIT 部分。若某些常量来自未包含的 workspace 包（如 @langfuse/shared），请以该 tag 的官方仓库为准，不要凭记忆补造原文。

## 9. 0.3.0 交付记录（2026-12-26）

### 9.1 本轮新增能力

- **记住站点默认中文**：首点启用时只请求当前站点 origin 的 optional host permission，并用 `chrome.scripting.registerContentScripts` 注册按 origin 隔离、`persistAcrossSessions: true` 的动态脚本（`dictionary.js` + `translate.js` + `autostart.js`）；后续刷新/重新进入由 `autostart.js` 自动调用 `setEnabled(true)`。恢复英文注销动态脚本并移除权限。manifest 仍无静态 `content_scripts`，必需权限仅 `activeTab`、`scripting`；拒绝授权时降级为单次启用并提示。
- **补漏翻（词典 3057 → 3410）**：全部 36 个官方内置 widget 标题/描述（72 字段）、4 个官方 curated dashboards 名称/描述、Home 仪表盘选择器、分页拆分节点、Env 前缀、搜索动态占位前缀、过滤空结果、tooltip/状态空态、表格空态、日期范围预设、入门空态/SplashScreen、Topics 空态、Evaluators 推荐卡片、Playground/设置/Gateway 静态说明等。
- **窄作用域与负向保护**：保留 td/code/pre/输入值/用户选项等保护；仅精确字典命中时翻译。官方 Home 选择器按 combobox `aria-controls` + `aria-label` 限定；dialog 仅标题与说明段落，popover 仅 h4/h5/p（工具名/描述 div 不翻）；表格空态仅绝对定位空结果盒；Playground 只放行特定标签及 `.cm-placeholder`；设置只放行结构明确的设置行/说明 span。新增负向测试覆盖其他下拉选项、用户工具名/描述、用户编辑器文本、普通 td 等。

### 9.2 自动化与真实浏览器验收

- `npm test`：88/88 通过（原 26 条基线 + 新增/扩展 62 条），`node --check` 全部通过。
- `npm run build`：生成 `dist/langfuse-zh-ui-0.3.0.zip`，9 个文件，ZIP 完整性校验通过。版本号 package/lock/manifest/ci.yml 统一 0.3.0。
- 真实 Chrome（用户已登录实例 idc-langfuse.changdu.vip，4.98.0）：未打包扩展 reload 后，在弹窗点击「切换为中文」，页面侧栏/筛选/时间范围/官方 Home 仪表盘部分文案变为中文；**整页刷新后未再点击扩展，页面仍自动中文**，确认记住默认生效。最后一轮构建重载后重新点击启用，弹窗显示「中文已启用，并已记住此站点默认中文。」。
- 真实页面历史走查：Home、Tracing、Dashboards、Sessions、Users、Topics、Alerts、Skills、Prompts、Playground、Scores、Evaluators、Annotation、Datasets、Experiments、AI Gateway、Settings 等的侧栏、表头、筛选/分页/Env/搜索占位已中文；空状态与 Cost 仪表盘模板当时仍英文，已在本轮按源码补齐。最终一轮新增词典的实时逐项截图复核因 Chrome 窗口被切到后台未能完成，报告中明确标为待用户刷新确认。

### 9.3 子代理审计产物（仅本地 `.work/`，不提交）

- `.work/audit-home-dashboard.json`：计入最终词典 3385 条的快照下，166 条官方仪表盘/选择器文案全部已有键；指出 TimeRange 预设 span、` (Langfuse Maintained)` 拼接标题、Home dashboard aria-label 与 popover 放宽风险。
- `.work/audit-onboarding.json`：120 条 findings；发现 `Track skill usage` 译文与既有词典不一致（已统一为「跟踪技能使用情况」）、`Open in Cursor` 为不可达复合节点、EvaluatorsEmptyState/FeatureEmptyState 需窄 scope；相关遗漏词条已补。
- `.work/audit-nav-controls.json`：87 条；外链 allowlist、tooltip/role=status/role=img、表格空态、动态搜索占位、日期菜单、批量选择/视图预览等；高价值项已实现，批量选择与视图预览仍属边界。
- `.work/audit-playground-settings.json`：63 条；已实现按钮内 p、Model/Output、MetricStripMessage、Dataset ID、No options found、CodeMirror placeholder、Settings 侧栏/设置行/Public sharing、Gateway 自托管文案；并据其风险提示收紧 dialog/popover（工具名/描述等用户数据不翻）。

### 9.4 仍未完成/保留边界

- 含动态名称插值的重命名说明、Topics 分步向导、批量选择提示、保存视图预览、`No experiments started…` 等未做逐条模板；多数通用 select/筛选复杂编辑器、toast/错误及自定义实体名称按设计保留英文。
- 详情页 `name + " (Langfuse Maintained)"` 拼接标题、Sonner 错误通知等未单独处理。
- 克隆项目仪表盘沿用 `langfuse-chart-*` placement 前缀，理论上可能命中官方模板词条；如需只限官方 dashboard 需按 owner/id allowlist 进一步收紧（未在本轮改动）。

### 9.5 复现命令

```sh
cd C:/Users/yuqingxiang/Desktop/langfuse-zh-ui
npm test
npm run build
```

真实 Chrome 重载：`chrome://extensions` → Langfuse 中文界面「重新加载」→ 回到 Langfuse 刷新（已记住默认时无需再点击；本轮开发重载后若丢失注册，点一次「切换为中文」即可重新记住）。
