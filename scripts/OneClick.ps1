[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot 'install\Common.ps1')
Write-Host '[1/3] 检查当前用户的安装环境'
if (!$env:APPDATA -or !$env:LOCALAPPDATA) { throw '缺少 Windows 用户目录。' }
if (Get-Process -Name Photoshop -ErrorAction SilentlyContinue) { throw '请保存工作，完全退出 Photoshop 后重新双击 Install.cmd。' }
if ($env:PS_MCP_DATA_DIR -and [IO.Path]::GetFullPath($env:PS_MCP_DATA_DIR) -ne (Get-PsMcpInstallRoot)) {
    throw '检测到自定义 PS_MCP_DATA_DIR，请使用手动安装。'
}
if (!(Get-Command node -ErrorAction SilentlyContinue)) { throw '请先安装 Node.js 20 或更高版本。' }
$null = Assert-PsMcpNode20
if (!(Find-PsMcpCodex)) { throw '未找到 codex 命令，请先安装 Codex 并将它加入 PATH。' }
$built = Test-Path -LiteralPath (Join-Path $project 'payload\runtime\dist\src\index.js')
if (!$built) {
    Write-Host '[2/3] 从锁文件安装依赖并构建'
    if (!(Get-Command npm.cmd -ErrorAction SilentlyContinue)) { throw '源码安装需要 npm。' }
    # Do not replace the working copy's dependencies or build products.
    $work = Join-Path $project ('.release-staging\oneclick-' + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $work -Force | Out-Null
    foreach ($item in 'package.json','package-lock.json','tsconfig.json','src','packages','catalog','scripts','apps') {
        Copy-Item -LiteralPath (Join-Path $project $item) -Destination $work -Recurse
    }
    Invoke-PsMcpCommand 'npm.cmd' @('--prefix',$work,'ci','--ignore-scripts','--no-fund','--no-audit') '安装依赖失败'
    Invoke-PsMcpCommand 'npm.cmd' @('--prefix',$work,'run','build') '构建失败'
    $project = $work
} else {
    Write-Host '[2/3] 使用预构建的本地安装包'
}
Write-Host '[3/3] 部署用户级插件、配置自动连接并注册 Codex'
& (Join-Path $PSScriptRoot 'install\Install.ps1') -PackagePath $project -SkipBuild -DeployPlugin
Write-Host ''
Write-Host '安装完成。请重启 Codex，然后打开 Photoshop → 增效工具 → Photoshop Full MCP。' -ForegroundColor Green
Write-Host '首次使用请确认已在 Photoshop 首选项的增效工具中启用开发人员模式。无需输入配对码。'
