# 参与词匣开发

从 main 创建功能或修复分支。安装 Node.js 18 或更新版本，在独立目录运行 `node server.mjs`，打开 <http://127.0.0.1:5178>。用示例词库复现问题，保留真实数据的离线备份。

1. 修改前说明要解决的具体问题。修改后运行 `python tools/release.py`，检查版本一致性、JavaScript 语法与电脑包。
2. 测试查词、复习和导入导出。修改安卓端时，按 README 使用独立测试密钥构建，记录设备、系统版本和验签结果。测试签名不能覆盖官方安装包。
3. 在 Pull Request 中列出改动、验证步骤和未测试的平台。截图请遮盖密钥、地址及私人词库。新增数据需标注来源和使用许可。
4. 请勿在公开 Issue 贴出密钥、备份或敏感日志。发现凭据泄露时先撤销凭据，再联系维护者。

## 维护者发布

在干净的工作区核对版本号，递增安卓 versionCode，准备更新说明，用正式密钥构建并验签。把本次发布对应的提交和小写 v 标签推送至公开仓库。使用 Python 3.10+、Node.js 和已登录的 GitHub CLI 执行以下命令。将文件名替换为本次发布说明。

```sh
python tools/release.py --draft --notes path/to/release-notes.md
```

脚本只创建草稿。核对版本、附件和 SHA-256，确认后再手动公开。已有版本不会自动覆盖。发布后把校验记录归档到 releases 目录。

## Contributing

Branch from main and use a test library. Run `python tools/release.py` with Python 3.10+ and Node.js 18+. Include reproduction steps and test results in your pull request. Keep credentials, personal data and signing files out of commits and screenshots. Document the origin and license of new datasets.
