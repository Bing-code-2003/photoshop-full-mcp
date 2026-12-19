# Photoshop Full MCP Windows 使用指南

## 选择入口

| 手头的文件 | 如何使用 |
| --- | --- |
| `photoshop-full-mcp-v…-windows-auto.zip` | 解压整个 ZIP，在 Photoshop-MCP 目录双击 Install.cmd。已包含运行依赖。 |
| `stable` 源码 | 在仓库根目录双击 Install.cmd。安装器用 npm 在独立目录构建，需要联网。 |
| 只有 CCX | CCX 只包含插件。需要完整自动安装时请使用 Windows Auto ZIP。 |

## 首次安装

需要 Windows、Photoshop、Node.js 20 或更高版本、Codex。安装脚本会查找 PATH 中的 `node` 和 `codex`，也可识别 Microsoft Store 版 Codex 内置命令行工具。

1. 在 Photoshop「编辑 → 首选项 → 增效工具」勾选「启用开发人员模式」，点「确定」。不用启用远程连接或生成器。
2. 保存文档，完全退出 Photoshop。用日常账户双击 `Install.cmd`，无需管理员权限、Creative Cloud 或 UXP Developer Tool。
3. 看到「安装完成」后，完全退出并重新打开 Codex。启动 Photoshop，打开「增效工具 → Photoshop Full MCP」，等面板显示「已连接」。

## 日常连接

打开 Codex 和 Photoshop，展开插件面板。两款软件的启动顺序不限。重启后插件会自动查找本机服务，端口可能在 38452 到 38462 之间变化。

**验证连接**　在 Codex 里说「请调用 photoshop_host_describe 和 photoshop_state_get 检查连接，只读」。返回 `connected: true` 且能读取状态即为成功。没有打开 PSD 时，文档数为 0 也正常。

**审批**　安装器为服务设置 `PS_MCP_APPROVAL_MODE=panel`。需要确认的命令会在面板显示风险和影响。核对后点击「同意」或「拒绝」。普通编辑可能不弹窗，重要文件请先保留副本。

## 遇到问题

| 现象 | 建议按顺序检查 |
| --- | --- |
| 提示缺少 Node.js 或 Codex | 在新终端运行 `node -v`、`codex --version`，检查安装和 PATH。 |
| 增效工具里没有面板 | 确认安装时已退出 Photoshop，开发人员模式已启用，使用了同一 Windows 账户。 |
| 一直显示连接中 | 完全重启 Codex，确认服务已启用，再打开面板点「重新连接」。 |
| 需要手输配对码 | 检查是否安装了旧版 CCX 或已解除授权。退出 Photoshop 后重新运行一键安装器。 |
| 已连接但无法执行命令 | 检查 Photoshop 是否有未关闭的对话框、待审批任务或未选中的目标文档。 |

在 PowerShell 里运行下面两条命令，分别检查服务注册和本地安装情况：

```powershell
codex mcp get photoshop_full_mcp
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$env:LOCALAPPDATA\PS_MCP\app\tools\Doctor.ps1" -Live
```

诊断发现监听端口只代表本地服务已启动。仍需通过上面的只读请求确认插件能回应。

## 更新、备份与卸载

更新时退出 Photoshop，用新版本的 `Install.cmd` 重装。安装器沿用已有身份，并在窗口中列出旧插件备份路径。避免使用上游自动更新脚本覆盖个人维护版。

| 内容 | 位置 |
| --- | --- |
| 服务和诊断工具 | `%LOCALAPPDATA%\PS_MCP\app` |
| 默认导出目录 | `%LOCALAPPDATA%\PS_MCP\exports` |
| 当前插件 | `%APPDATA%\Adobe\UXP\Plugins\External\com.codex.photoshop-full-mcp` |
| 旧插件备份 | `%APPDATA%\Adobe\UXP\Plugins\.backup-…` |

首次连接时，插件从当前用户专用的 `local-setup.json` 导入凭据，写入 UXP 安全存储。服务收到通过验证的首次轮询后会清除临时文件。请勿分享已安装的插件、备份或服务数据目录。

需要卸载时，先退出 Photoshop，运行以下命令移除 Codex 注册和服务。默认保留导出文件和用户数据。

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$env:LOCALAPPDATA\PS_MCP\app\tools\Uninstall.ps1"
```

该命令不会删除用户级插件。若也要停用面板，将上表中的「当前插件」文件夹移出 External 目录后再启动 Photoshop。
