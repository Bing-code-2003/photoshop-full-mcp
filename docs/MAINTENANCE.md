# stable 维护清单

[日常安装和连接](../INSTALL-zh.md) · [上游工作流与接口参考](REFERENCE.md)

## 版本基线

个人版从上游 v2.0.1 的 `caeebb6` 分出，服务与插件都使用桥接协议 3。此前的 `main` 提交 `4b08733` 已切换到协议 4，但包版本号仍为 2.0.1。排查时请同时核对分支、提交和协议。升级协议时应一起构建并验证两端。

## 本仓库维护了什么

| 改动 | 从哪里看 | 如何确认 |
| --- | --- | --- |
| 服务依赖修复 | [package.json](../package.json)、[锁文件](../package-lock.json) | 还原依赖后运行 `npm audit`，以当次结果为准 |
| Photoshop 27.2 兼容 | [桥接客户端](../apps/uxp-plugin/lib/bridge.js)、[兼容库](../apps/uxp-plugin/lib/hmac-sha256.js) | 检查原生和兼容路径均校验签名，错误签名会被拒绝 |
| 中文面板与审批 | [面板](../apps/uxp-plugin/index.html)、[交互](../apps/uxp-plugin/main.js)、[命令翻译](../apps/uxp-plugin/lib/zh-cn.js)、[手动操作指引](../apps/uxp-plugin/lib/commands.js) | 新增命令时同步名称、风险和操作说明，保留原始命令 ID、审批摘要及自定义原因 |
| 一键安装和升级 | [入口](../Install.cmd) → [环境检查](../scripts/OneClick.ps1) → [安装与回滚](../scripts/install/Install.ps1) | 检查中文路径、首次安装、覆盖安装、旧插件备份和注册失败回滚 |
| 免输配对码 | [安装初始化](../src/provision.ts)、[本机配置](../src/config.ts)、[插件存储](../apps/uxp-plugin/lib/storage.js)、[桥接服务](../src/bridge.ts) | [自动连接测试](../tests/one-click.test.ts) 覆盖凭据导入、未授权请求拒绝、临时文件清理及重连 |
| 面板确认与诊断 | [公共安装函数](../scripts/install/Common.ps1)、[诊断脚本](../scripts/install/Doctor.ps1) | 核对注册参数和运行中的 `approvalMode`。只启动服务端时请显式设置 `PS_MCP_APPROVAL_MODE=panel` |
| Windows 打包 | [一键 ZIP](../scripts/Build-OneClick.ps1)、[CCX](../scripts/Build-Ccx.ps1)、[上游发行脚本](../scripts/Build-Release.ps1) | 三种包与用户目录部署共用 `Copy-PsMcpPlugin`。新增插件根文件时只维护该函数中的清单 |

查看相对基线的完整差异时，同时检查新文件。未跟踪的文件不在普通 diff 中。

```powershell
git log --oneline caeebb6..HEAD
git diff --stat caeebb6
git status --short
```

## 开发和验证

在仓库根目录运行。第一次还原依赖或锁文件改变时执行第一行。

```powershell
npm ci --ignore-scripts
npm run verify:stable
```

验证按顺序执行类型和目录检查、UXP 静态与模拟测试、服务构建、MCP 接口测试和自动化测试。只改面板时可先运行 `npm --prefix apps/uxp-plugin run check`。自动测试不代替 Photoshop 实机验收。

| 变更 | 建议实机验收 |
| --- | --- |
| 安装与连接 | 在独立测试账户安装，打开面板，确认无需输入配对码。分别重启 Codex 和 Photoshop，再读取文档状态。 |
| 中文文案 | 缩窄面板检查换行。用测试文档检查「同意」「拒绝」和「完成」「取消」两组按钮。 |
| 审批或文件操作 | 核实面板确认模式，拒绝一次请求并确认测试文档未变。勿用业务文件做破坏性测试。 |

## 重新打包

```powershell
npm run package:windows
```

默认输出为 `artifacts/photoshop-full-mcp-v<版本>-windows-auto.zip`。同名包存在时不会覆盖。可用带时间戳的名称区分每次构建：

```powershell
$stamp = Get-Date -Format yyyyMMdd-HHmmss
npm run package:windows -- -OutputPath "artifacts/photoshop-full-mcp-windows-auto-$stamp.zip"
```

需要单独测试 CCX 时运行 `npm run uxp:package`。常规分发使用 Windows Auto ZIP。打包前请确认已包含当前维护版源码，解压后应有 `Photoshop-MCP/Install.cmd` 和中文说明。

## 哪些文件保留在本地

- `artifacts/` 存放成品，`.release-staging/` 存放独立构建和测试目录，`dist/` 与 `node_modules/` 是生成物。它们都不随源码提交。
- 服务安装目录、External 插件目录及旧插件备份不能当作发布包。不要提交或分享配对凭据、用户配置或测试账户数据。
- 人工检查新版本时先确认 [英文参考](REFERENCE.md) 中的上游安装及更新命令是否适用于当前分支。个人版重装使用同一维护分支的 `Install.cmd`。
