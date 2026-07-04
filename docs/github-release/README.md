# GitHub 发布资料包

这个目录里的文件用于把 ZM墨记 1.1.0 发布到 GitHub。

## 文件说明

- `GITHUB_PUBLISH_GUIDE.md`：从新建仓库到发布安装包的完整步骤。
- `GITEE_TO_GITHUB_SYNC_GUIDE.md`：先推送到 Gitee，再同步到 GitHub 的完整步骤。
- `GITEE_PROJECT_COPY.md`：Gitee/GitHub 仓库介绍、README 顶部、发行版文案模板。
- `RELEASE_NOTES_v1.1.0.md`：GitHub Release 页面可直接粘贴的版本说明。
- `USER_GUIDE_v1.1.0.md`：给用户看的安装和使用说明。
- `UPLOAD_CHECKLIST_v1.1.0.md`：发布前检查清单。

## 需要上传到 GitHub Release 的安装包

本机安装包路径示例：

```text
<项目目录>\release\ZM墨记 Setup 1.1.0.exe
```

说明：安装包不要提交到 git 仓库源码里，应该上传到 GitHub Release 的 Assets 区域。
