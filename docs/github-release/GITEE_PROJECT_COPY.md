# Gitee / GitHub 仓库介绍与发布文案

下面内容可直接复制到 Gitee、GitHub 仓库介绍、README 或发行版页面。

## 1. 仓库名称

```text
zm-moji
```

## 2. 仓库简介，一句话版本

```text
ZM墨记：Markdown 记事本、备忘录、待办事项与智能文档助手。
```

## 3. 仓库简介，详细版本

```text
ZM墨记是一款基于 React、TypeScript 和 Electron 构建的 Markdown 桌面工具，支持笔记、备忘录、待办事项、实时预览、分屏编辑、全文搜索、文件夹同步、WebDAV 同步，以及 OpenAI 兼容模型的文档智能体能力。
```

## 4. 推荐标签

```text
Markdown
Electron
React
TypeScript
笔记
备忘录
待办事项
WebDAV
AI
桌面应用
OpenAI
Chat Completions
```

## 5. README 顶部推荐内容

````markdown
# ZM墨记

ZM墨记是一款 Markdown 记事本、备忘录、待办事项与智能文档助手。它支持实时预览、分屏编辑、全文搜索、文件夹同步、WebDAV 同步，并可配置 OpenAI 兼容模型，对当前文档进行总结、润色、续写和问答。

## 下载

Windows 安装包请到仓库的 Releases / 发行版 页面下载：

- 当前版本：ZM墨记 1.1.0
- 安装包：ZM墨记 Setup 1.1.0.exe

## 主要功能

- Markdown 笔记编辑与实时预览
- 备忘录与待办事项管理
- 标题、内容、标签搜索
- 编辑、预览、分屏三种视图
- 本地 Markdown、文本、代码文件打开与编辑
- 文件夹同步，适配 OneDrive、坚果云、百度网盘、iCloud 等同步盘
- WebDAV 同步，适配坚果云、NextCloud 等服务
- 文档智能体，支持总结、润色、续写和问答
- 模型连接测试，便于检查接口地址、API Key 和模型名称

## 安全说明

- 不要把 API Key、WebDAV 密码、Token、Cookie 等凭证提交到仓库。
- 本地密钥请放在 `.env` 或系统环境变量中。
- `.env` 已加入 `.gitignore`。
- `.env.example` 仅提供空占位，不包含真实密钥。

## 开源许可

本项目使用 MIT License。
````

## 6. Gitee 发行版标题

```text
ZM墨记 1.1.0
```

## 7. Gitee 发行版说明

````markdown
# ZM墨记 1.1.0

这是 ZM墨记 1.1.0 的 Windows 桌面版发布。

## 下载

请在本发行版附件中下载：

```text
ZM墨记 Setup 1.1.0.exe
```

下载后双击安装，按安装向导完成即可。

## 本版更新

- 新增文档智能体能力，可基于当前 Markdown 文档进行总结、润色、续写和问答。
- 新增模型配置面板，支持 OpenAI 兼容的 Chat Completions 接口。
- 新增“测试连接”功能，可在使用智能体前确认接口地址、API Key 和模型名称是否可用。
- 优化模型请求错误提示，方便排查网络、代理/VPN、防火墙、接口地址和模型返回格式问题。
- 支持打开和编辑本地 Markdown、文本、代码类文件。
- 保留 Markdown 编辑、预览、分屏、搜索、标签、备忘录、待办事项和同步能力。

## 智能体使用方法

1. 打开 ZM墨记。
2. 选择或打开一个 Markdown 文档。
3. 点击右下角“文档智能体”。
4. 点击“模型配置”。
5. 填写接口地址、API Key、模型名称。
6. 点击“测试连接”。
7. 显示连接成功后，即可使用智能体。

说明：智能体配置只保存在当前电脑，换电脑后需要重新填写。

## 同步说明

ZM墨记支持文件夹同步和 WebDAV 同步。详细说明见仓库文档：

```text
DEPLOYMENT_GUIDE.md
docs/github-release/USER_GUIDE_v1.1.0.md
```

## 已知提示

- Windows 可能提示未知发布者，这是未签名安装包的常见现象。
- 如果模型连接失败，请先在模型配置中点击“测试连接”。
- 如果使用第三方 OpenAI 兼容服务，请确认它支持 `/v1/chat/completions` 且支持非流式响应。
````

## 8. GitHub Release 标题

```text
ZM墨记 1.1.0
```

## 9. GitHub Release 说明

GitHub Release 可以直接使用：

```text
docs/github-release/RELEASE_NOTES_v1.1.0.md
```

## 10. 提交信息建议

首次发布：

```text
Release ZM墨记 1.1.0
```

后续修复：

```text
Fix model connection test
```

文档更新：

```text
Docs: add Gitee and GitHub publish guide
```
