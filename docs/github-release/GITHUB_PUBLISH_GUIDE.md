# ZM墨记 1.1.0 GitHub 发布操作指南

本文档用于把项目源码、使用说明和 Windows 安装包发布到 GitHub。

## 1. 发布内容

本次发布建议包含两部分：

1. GitHub 仓库：项目源码、README、使用说明、发布文档。
2. GitHub Release：Windows 安装包 `ZM墨记 Setup 1.1.0.exe` 和版本说明。

安装包路径示例：

```text
<项目目录>\release\ZM墨记 Setup 1.1.0.exe
```

安装包大小约 104 MB。不要把它直接提交进 git 仓库，应上传到 GitHub Release 的 Assets。

## 2. 在 GitHub 新建仓库

1. 打开 GitHub。
2. 点击右上角 `+`，选择 `New repository`。
3. Repository name 建议填写：

```text
zm-moji
```

4. Description 可填写：

```text
ZM墨记：Markdown 记事本、备忘录、待办事项与智能文档助手
```

5. 仓库可选 `Public` 或 `Private`。
6. 不要勾选自动生成 README、.gitignore、License。当前项目里会自己提供这些文件。
7. 点击 `Create repository`。

## 3. 本地初始化并推送源码

在 PowerShell 中进入项目目录：

```powershell
cd "<项目目录>"
```

如果当前目录已经有 `.git`，可以跳过 `git init`。如果没有，运行：

```powershell
git init
git branch -M main
```

检查将要提交的文件：

```powershell
git status
```

添加源码和文档：

```powershell
git add .gitignore README.md DEPLOYMENT_GUIDE.md SPEC.md package.json package-lock.json electron-builder.json index.html tsconfig.json tsconfig.node.json vite.config.ts capacitor.config.ts electron public scripts src src-tauri docs
```

提交：

```powershell
git commit -m "Release ZM墨记 1.1.0"
```

绑定远程仓库。把 `你的用户名` 和 `仓库名` 替换成实际值：

```powershell
git remote add origin https://github.com/你的用户名/zm-moji.git
```

如果之前已经添加过 origin，使用：

```powershell
git remote set-url origin https://github.com/你的用户名/zm-moji.git
```

推送：

```powershell
git push -u origin main
```

## 4. 创建版本标签

```powershell
git tag v1.1.0
git push origin v1.1.0
```

如果标签已经存在，需要先确认是否要覆盖。正常情况下不要重复创建同名标签。

## 5. 在 GitHub 创建 Release

1. 打开 GitHub 仓库页面。
2. 点击右侧或顶部的 `Releases`。
3. 点击 `Draft a new release`。
4. Tag 选择或填写：

```text
v1.1.0
```

5. Release title 填写：

```text
ZM墨记 1.1.0
```

6. Release description 复制本目录中的内容：

```text
docs/github-release/RELEASE_NOTES_v1.1.0.md
```

7. 在 Assets 区域上传安装包：

```text
<项目目录>\release\ZM墨记 Setup 1.1.0.exe
```

8. 如需给自动更新或校验使用，也可以同时上传：

```text
<项目目录>\release\ZM墨记 Setup 1.1.0.exe.blockmap
```

9. 点击 `Publish release`。

## 6. 发布后检查

发布完成后，打开 Release 页面确认：

- 页面标题是 `ZM墨记 1.1.0`。
- Tag 是 `v1.1.0`。
- Assets 中有 `ZM墨记 Setup 1.1.0.exe`。
- 下载链接可正常点击。
- README 能正常显示中文。
- 使用说明中模型配置、测试连接、同步说明都能读懂。

## 7. 推荐的仓库 README 入口

可以在仓库 `README.md` 顶部增加一段下载入口：

```markdown
## 下载

Windows 安装包请到 [Releases](../../releases) 下载最新版。

当前版本：ZM墨记 1.1.0
```

## 8. 注意事项

- 不要提交 `node_modules/`。
- 不要提交 `dist/` 和 `release/`。
- 不要提交 `.env` 或任何 API Key。
- 安装包放 GitHub Release，不放源码仓库。
- 如果 GitHub 上传安装包很慢，先确认网络代理或浏览器是否稳定。

## 9. 官方参考

- GitHub Releases 文档：https://docs.github.com/en/repositories/releasing-projects-on-github/managing-releases-in-a-repository
- GitHub Release 说明：https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases
