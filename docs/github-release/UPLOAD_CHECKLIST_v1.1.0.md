# ZM墨记 1.1.0 发布检查清单

## 发布前

- [ ] 已运行打包命令：

```powershell
npm run electron:build
```

- [ ] 安装包存在：

```text
<项目目录>\release\ZM墨记 Setup 1.1.0.exe
```

- [ ] 安装包时间正确：

```text
2026-06-30 21:33:56
```

- [ ] 没有把 `node_modules/` 提交到 git。
- [ ] 没有把 `dist/` 提交到 git。
- [ ] 没有把 `release/` 提交到 git。
- [ ] 没有把 API Key、`.env`、个人账号密码提交到 git。

## GitHub 仓库

- [ ] 已创建 GitHub 仓库。
- [ ] 已推送 `main` 分支。
- [ ] README 能正常显示中文。
- [ ] `docs/github-release/` 已上传。
- [ ] `.gitignore` 已上传。

## GitHub Release

- [ ] Release Tag 是：

```text
v1.1.0
```

- [ ] Release Title 是：

```text
ZM墨记 1.1.0
```

- [ ] Release 描述已复制：

```text
docs/github-release/RELEASE_NOTES_v1.1.0.md
```

- [ ] Assets 已上传：

```text
ZM墨记 Setup 1.1.0.exe
```

- [ ] 可选上传：

```text
ZM墨记 Setup 1.1.0.exe.blockmap
```

## 发布后

- [ ] 在 Release 页面点击安装包，确认可以下载。
- [ ] 在另一台电脑下载并安装测试。
- [ ] 打开应用后进入“文档智能体 → 模型配置”。
- [ ] 填写模型配置并点击“测试连接”。
- [ ] 测试成功后发送一条智能体消息。
- [ ] 如需同步，测试文件夹同步或 WebDAV 同步。
