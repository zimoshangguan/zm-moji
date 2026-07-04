# NoteMark - Markdown 记事本

跨平台 Markdown 笔记应用，支持 Windows 桌面安装包和 Android APK。

## 功能特性

- **记事本** - Markdown 笔记，支持实时预览
- **备忘录** - 快速记录灵感
- **代办事项** - 优先级、到期日期、完成状态
- **数据同步** - 保存到本地文件夹，可配合 Dropbox/Google Drive 同步
- **搜索** - 按标题、内容、标签搜索
- **分屏编辑** - 编辑/预览/分屏三种模式

## 构建说明

### 前置要求

- Node.js 18+
- npm

### 安装依赖

```bash
npm install
```

### 构建 Windows 安装包

```bash
npm run electron:build
```

输出：`release/NoteMark Setup 1.0.0.exe`

### 构建 Android APK

```bash
npm run cap:build
```

输出：`android/app/build/outputs/apk/release/app-release.apk`

### 开发模式

**桌面开发：**
```bash
npm run electron:dev
```

**Android 开发：**
```bash
npm run dev
npx cap sync android
cd android && ./gradlew assembleDebug
npx cap open android
```

## 数据存储

- **Windows**: `C:\Users\<用户名>\NoteMark\notes\`
- **Android**: 应用私有目录

**同步方法**：将 `NoteMark` 文件夹放入 Dropbox 或 Google Drive 等同步盘，即可实现多设备同步。

## 技术栈

- 前端：React + TypeScript + Vite
- 桌面端：Electron + electron-builder
- 移动端：Capacitor

## 安全与配置

- 不要把 API Key、WebDAV 密码、Token、Cookie 等凭证提交到仓库。
- 本地密钥请放在 `.env` 或系统环境变量中，`.env` 已被 `.gitignore` 忽略。
- 示例配置只使用 `.env.example`，不要填写真实密钥。

## 开源许可

本项目使用 MIT License，详见 `LICENSE`。

主要依赖包括 React、Vite、Electron、Capacitor、CodeMirror、react-markdown、remark-gfm、webdav 等，具体版本见 `package.json` 和 `package-lock.json`。

## 文件结构

```
├── electron/          # Electron 主进程
│   ├── main.js
│   └── preload.js
├── src/              # React 源代码
├── android/          # Android 项目（初始化后生成）
├── package.json
└── SPEC.md           # 规格文档
```
