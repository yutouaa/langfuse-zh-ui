# Langfuse 中文界面

离线汉化 Langfuse 网页的浏览器扩展，适用于 Langfuse 4.98.0，当前版本 0.3.0。不改动 Langfuse 服务、Docker 镜像或数据库。

独立社区项目，与 Langfuse 官方无隶属关系；**不是全站完整汉化**。

## 安装

使用桌面版 Chrome 或 Edge。下载 `langfuse-zh-ui-0.3.0-ai.zip`，把压缩包交给能操作电脑的 AI 助手，并发送：

```text
请阅读压缩包里的 AI_INSTALL.md，按里面的步骤在我常用的 Chrome 或 Edge 中安装并配置好 Langfuse 中文界面。需要我登录或确认权限时再提醒我；不要新建临时浏览器配置，也不要索取我的密码。
```

AI 无法操作桌面时，可手动安装：解压到长期保留的目录 → 打开 `chrome://extensions`（Edge 为 `edge://extensions`）并开启「开发者模式」→「加载已解压的扩展程序」→ 选择直接包含 `manifest.json` 的目录。完整步骤见 [AI_INSTALL.md](AI_INSTALL.md)。

## 使用

1. 打开常用的 Langfuse 网页，点击浏览器工具栏里的扩展图标。
2. 点击「切换为中文」。若浏览器询问，请允许它访问当前站点。
3. 弹窗显示「中文已启用，并已记住此站点默认中文。」后，刷新或重新进入该站点会自动保持中文。
4. 点击「恢复英文」可恢复当前页面，并取消该站点的默认中文。

默认只按当前站点的 `origin` 记住，不会记住其他 Langfuse 域名。若未允许站点权限，只能本次启用；刷新后需要再次点击启用。

## 说明

- 内置 3410 条静态词典，全部在本地离线匹配；不调用模型，不上传页面内容。
- 只翻译菜单、按钮、标签、表头、说明等界面文案。用户输入、名称、代码、Markdown、表格数据、模型输出和编辑器正文保持原文；未收录的文案仍显示英文。
- 建议使用桌面版 Chrome 或 Edge；Firefox、Safari 和应用内嵌浏览器未验证。
- 本项目 fork 自 [zleo-ai/langfuse-zh-ui](https://github.com/zleo-ai/langfuse-zh-ui)，由本人拉取后继续迭代，当前维护仓库为 [yutouaa/langfuse-zh-ui](https://github.com/yutouaa/langfuse-zh-ui)。
- MIT 许可，见 [LICENSE](LICENSE)。
