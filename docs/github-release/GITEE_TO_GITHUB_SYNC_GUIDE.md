# 先发布到 Gitee，再同步到 GitHub 操作指南

本文档适用于 ZM墨记 1.1.0。推荐流程是：本地代码先推送到 Gitee，再同步到 GitHub；安装包作为发行版附件上传，不提交进源码仓库。

## 1. 推荐发布结构

### Gitee 仓库

用于国内访问和主要源码托管。

建议仓库名：

```text
zm-moji
```

建议仓库简介：

```text
ZM墨记：Markdown 记事本、备忘录、待办事项与智能文档助手，支持 Windows 桌面端、WebDAV/文件夹同步和 OpenAI 兼容模型配置。
```

建议标签：

```text
Markdown, Electron, React, TypeScript, 笔记, 备忘录, 待办事项, WebDAV, AI, 桌面应用
```

### GitHub 仓库

用于国际访问、开源展示和 Release 下载镜像。

建议仓库名同 Gitee：

```text
zm-moji
```

### Release 附件

安装包不要提交进源码仓库。上传到发行版附件：

```text
<项目目录>\release\ZM墨记 Setup 1.1.0.exe
```

可选上传 blockmap：

```text
<项目目录>\release\ZM墨记 Setup 1.1.0.exe.blockmap
```

## 2. 发布前本地检查

在 PowerShell 中进入项目目录：

```powershell
cd "<项目目录>"
```

确认不要上传这些目录和文件：

```text
node_modules/
dist/
release/
.env
debug_electron.ps1
capture_errors.ps1
electron-stdout.txt
electron-stderr.txt
out.txt
err.txt
```

项目已经提供 `.gitignore`，正常 `git add` 不会包含这些文件。

检查敏感信息：

```powershell
rg -n --hidden -S "(api[_-]?key|secret|token|password|private[_-]?key|BEGIN (RSA|OPENSSH|PRIVATE) KEY|github_pat_|ghp_|sk-[A-Za-z0-9]{20,})" -g "!node_modules/**" -g "!dist/**" -g "!release/**" -g "!.git/**" .
```

如果命中真实密钥，先删除并吊销密钥，不要提交。

## 3. 在 Gitee 创建仓库

1. 登录 Gitee。
2. 点击右上角 `+`。
3. 选择新建仓库。
4. 仓库名称填写：

```text
zm-moji
```

5. 仓库介绍填写：

```text
ZM墨记：Markdown 记事本、备忘录、待办事项与智能文档助手。
```

6. 是否开源按你的需求选择。
7. 不要勾选自动初始化 README、.gitignore、License。项目本地已有这些文件。
8. 创建仓库。

## 4. 初始化本地 Git 并推送到 Gitee

如果当前目录还不是有效 git 仓库，运行：

```powershell
git init
git branch -M main
```

添加文件：

```powershell
git add .gitignore .env.example LICENSE README.md DEPLOYMENT_GUIDE.md SPEC.md package.json package-lock.json electron-builder.json index.html tsconfig.json tsconfig.node.json vite.config.ts capacitor.config.ts electron public scripts src src-tauri docs
```

提交：

```powershell
git commit -m "Release ZM墨记 1.1.0"
```

绑定 Gitee 远程仓库。把 `你的Gitee用户名` 替换为实际值：

```powershell
git remote add origin https://gitee.com/你的Gitee用户名/zm-moji.git
```

如果已经存在 origin：

```powershell
git remote set-url origin https://gitee.com/你的Gitee用户名/zm-moji.git
```

推送到 Gitee：

```powershell
git push -u origin main
```

## 5. 创建版本标签并推送到 Gitee

```powershell
git tag v1.1.0
git push origin v1.1.0
```

如果标签已存在，不要直接覆盖。先确认当前标签是否对应本次发布。

## 6. 在 Gitee 创建发行版

1. 打开 Gitee 仓库页面。
2. 进入 `发行版` 或 `Releases`。
3. 新建发行版。
4. 标签选择：

```text
v1.1.0
```

5. 标题填写：

```text
ZM墨记 1.1.0
```

6. 发行说明复制：

```text
docs/github-release/RELEASE_NOTES_v1.1.0.md
```

7. 上传安装包附件：

```text
<项目目录>\release\ZM墨记 Setup 1.1.0.exe
```

8. 发布。

## 7. 同步到 GitHub：推荐方案 A，本地双远程推送

这是最稳定、最可控的方案。Gitee 作为主仓库，GitHub 作为同步仓库。

### 7.1 在 GitHub 创建空仓库

1. 登录 GitHub。
2. 点击右上角 `+`。
3. 选择 `New repository`。
4. 仓库名填写：

```text
zm-moji
```

5. 不要勾选 README、.gitignore、License。
6. 创建仓库。

### 7.2 添加 GitHub 远程地址

```powershell
git remote add github https://github.com/你的GitHub用户名/zm-moji.git
```

如果已经存在：

```powershell
git remote set-url github https://github.com/你的GitHub用户名/zm-moji.git
```

确认远程：

```powershell
git remote -v
```

### 7.3 推送代码和标签到 GitHub

```powershell
git push github main
git push github v1.1.0
```

以后每次发布可以这样推送：

```powershell
git push origin main
git push github main
git push origin --tags
git push github --tags
```

## 8. 同步到 GitHub：可选方案 B，Gitee 仓库镜像

如果你的 Gitee 账号/仓库页面提供 `仓库镜像管理`，可以配置 Gitee Push 到 GitHub。

大致步骤：

1. 在 GitHub 创建空仓库 `zm-moji`。
2. 在 GitHub 生成 Personal Access Token。
3. Token 权限至少需要能写入目标仓库。私有仓库通常需要 `repo` 权限。
4. 打开 Gitee 仓库。
5. 进入 `管理`。
6. 找到 `仓库镜像管理`。
7. 添加镜像。
8. 镜像方向选择 `Push`，表示 Gitee 推送到 GitHub。
9. 选择或填写 GitHub 目标仓库。
10. 填写 GitHub Token。
11. 保存后测试同步。

注意：

- Token 不要写进代码、README、Issue 或提交记录。
- 如果 Gitee 当前账号没有镜像功能，就使用方案 A 的本地双远程推送。
- 镜像通常同步 Git 提交、分支和标签，不等于同步 Release 附件。

## 9. 在 GitHub 创建 Release

代码和标签同步到 GitHub 后，还需要在 GitHub 创建 Release。

1. 打开 GitHub 仓库。
2. 进入 `Releases`。
3. 点击 `Draft a new release`。
4. Tag 选择：

```text
v1.1.0
```

5. Release title：

```text
ZM墨记 1.1.0
```

6. Release description 复制：

```text
docs/github-release/RELEASE_NOTES_v1.1.0.md
```

7. 上传附件：

```text
<项目目录>\release\ZM墨记 Setup 1.1.0.exe
```

8. 点击 `Publish release`。

## 10. 上传内容清单

### 提交到 Gitee/GitHub 源码仓库

```text
.gitignore
.env.example
LICENSE
README.md
DEPLOYMENT_GUIDE.md
SPEC.md
package.json
package-lock.json
electron-builder.json
index.html
tsconfig.json
tsconfig.node.json
vite.config.ts
capacitor.config.ts
electron/
public/
scripts/
src/
src-tauri/
docs/
```

### 不提交到源码仓库

```text
node_modules/
dist/
build/
release/
asar-extracted/
.env
*.log
debug_electron.ps1
capture_errors.ps1
electron-stdout.txt
electron-stderr.txt
out.txt
err.txt
```

### 上传到发行版附件

```text
ZM墨记 Setup 1.1.0.exe
```

可选：

```text
ZM墨记 Setup 1.1.0.exe.blockmap
```

## 11. 发布后验证

- Gitee 仓库首页 README 正常显示。
- GitHub 仓库首页 README 正常显示。
- 两边都有 tag `v1.1.0`。
- Gitee 发行版能下载 Windows 安装包。
- GitHub Release 能下载 Windows 安装包。
- 下载后安装测试通过。
- 打开应用，进入 `文档智能体 -> 模型配置`，填写测试配置并点击 `测试连接`。

## 12. 常见问题

### Gitee 同步到 GitHub 后，GitHub 没有安装包

这是正常的。Git 镜像同步通常同步源码、分支、提交和标签，不同步 Release 附件。需要在 GitHub Release 页面单独上传安装包。

### GitHub 拦截提交

通常是命中了 secret scanning 或大文件限制。检查是否误提交：

- `.env`
- Token
- API Key
- 安装包 exe
- node_modules

### 安装包超过 100MB

不要提交进源码仓库。安装包应上传到 Release 附件。

### 忘记推标签

运行：

```powershell
git push origin v1.1.0
git push github v1.1.0
```

## 13. 官方参考

- Gitee 仓库镜像管理：https://help.gitee.com/repository/settings/sync-between-gitee-github
- GitHub Importer：https://docs.github.com/en/migrations/importing-source-code
- GitHub Release 管理：https://docs.github.com/en/repositories/releasing-projects-on-github/managing-releases-in-a-repository
