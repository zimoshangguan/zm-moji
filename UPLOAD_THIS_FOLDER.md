# 上传说明

这个目录是整理后的安全上传目录，可以用于提交到 Gitee / GitHub 源码仓库。

## 已排除内容

- `node_modules/`
- `dist/`
- `build/`
- `release/`
- `.git/`
- `.env`
- 本地日志文件
- 本地调试脚本
- Windows 安装包 `.exe`
- Electron unpacked / asar 打包产物

## 已包含内容

- 源码：`src/`、`electron/`、`src-tauri/`
- 静态资源：`public/`
- 构建配置：`package.json`、`package-lock.json`、`vite.config.ts`、`electron-builder.json`、`tsconfig*.json`
- 文档：`README.md`、`DEPLOYMENT_GUIDE.md`、`docs/`
- 安全与许可：`.gitignore`、`.env.example`、`LICENSE`

## 安装包上传位置

安装包不要提交到源码仓库。

请在 Gitee 发行版 / GitHub Release 页面单独上传：

```text
<原项目目录>\release\ZM墨记 Setup 1.1.0.exe
```

可选上传：

```text
<原项目目录>\release\ZM墨记 Setup 1.1.0.exe.blockmap
```

## 提交前建议

在这个目录中运行：

```powershell
git init
git branch -M main
git add .
git status
git commit -m "Release ZM墨记 1.1.0"
```

确认 `git status` 中没有 `.env`、`release/`、`node_modules/`、安装包或个人隐私文件。
