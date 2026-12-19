# Photoshop Full MCP · Windows 中文维护版

在 Codex 中读取 Photoshop 当前画布和图层，调整设计稿并导出资源。此仓库的 `stable` 分支基于 [Photoshop Full MCP](https://github.com/muhwagwa0112/photoshop-full-mcp) v2.0.1，提供中文面板、免输配对码的本地连接和 Windows 一键安装。

## 开始使用

需要 Windows、Photoshop、Node.js 20 或更高版本和 Codex。已在 Photoshop 2026（27.2）验证过插件连接。

1. 首次使用时，在 Photoshop 的「编辑 → 首选项 → 增效工具」启用开发人员模式，然后保存工作并退出 Photoshop。
2. 解压 **Windows Auto ZIP**，双击 [Install.cmd](Install.cmd)。已有 `stable` 源码也可直接双击，源码安装需要 npm 和网络。
3. 重启 Codex，打开 Photoshop → 增效工具 → Photoshop Full MCP。看到「已连接」后即可使用。无需 Creative Cloud 或手动输入配对码。

第一次可在 Codex 中试试这句只读请求：

> 请检查 Photoshop MCP 是否已连接，告诉我当前打开的文档和选中图层。不要修改或保存文件。

## 按需查阅

| 我想做什么 | 去哪里看 |
| --- | --- |
| 换电脑、重装、诊断断线、卸载 | [Windows 使用指南](INSTALL-zh.md) |
| 了解个人维护版改动、查找源码和测试 | [维护清单](docs/MAINTENANCE.md) |
| 查阅命令能力、开发接口和上游安装流程 | [英文技术参考](docs/REFERENCE.md) |

## 开发与打包

在源码根目录运行以下命令。已有安装包无需执行这些步骤。

```powershell
npm ci --ignore-scripts
npm run verify:stable
npm run package:windows
```

预构建 ZIP 位于 `artifacts/`，包含运行依赖、插件和中文说明。已有同名文件时，请用 [自定义输出路径](docs/MAINTENANCE.md#重新打包) 保留旧包。

**更新时使用同一维护分支的新包。** 上游安装器可能覆盖自动连接、中文面板和面板审批配置。安装后的插件目录可能含本机连接信息，请只分享打包生成的 ZIP。

[MIT 许可证](LICENSE) · [上游项目与作者支持入口](docs/REFERENCE.md)
