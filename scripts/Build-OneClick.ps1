[CmdletBinding()]
param([string]$OutputPath)
$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot 'install\Common.ps1')
$version = Get-PsMcpPackageVersion (Join-Path $project 'package.json')
if (!$OutputPath) { $OutputPath = Join-Path $project "artifacts\photoshop-full-mcp-v$version-windows-auto.zip" }
$OutputPath = [IO.Path]::GetFullPath($OutputPath)
if (Test-Path -LiteralPath $OutputPath) { throw "Choose a new ZIP path: $OutputPath" }
$stage = Join-Path $project ('.release-staging\auto-' + [guid]::NewGuid().ToString('N'))
$bundle = Join-Path $stage 'Photoshop-MCP'
$runtime = Join-Path $bundle 'payload\runtime'
$plugin = Join-Path $bundle 'payload\uxp-plugin'
foreach ($dir in $runtime,$plugin,(Join-Path $bundle 'scripts'),(Split-Path -Parent $OutputPath)) {
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
}
foreach ($f in 'Install.cmd','LICENSE','INSTALL-zh.md') { Copy-Item -LiteralPath (Join-Path $project $f) -Destination $bundle }
foreach ($f in 'OneClick.ps1','install') { Copy-Item -LiteralPath (Join-Path $PSScriptRoot $f) -Destination (Join-Path $bundle 'scripts') -Recurse }
# Build into the new bundle so stale output from another branch is never shipped.
$tsc = Join-Path $project 'node_modules\typescript\bin\tsc'
Invoke-PsMcpCommand 'node' @($tsc,'-p',(Join-Path $project 'tsconfig.json'),'--outDir',(Join-Path $runtime 'dist')) 'Clean build failed'
$catalog = New-Item -ItemType Directory -Path (Join-Path $runtime 'dist\catalog')
foreach ($f in 'commands.json','features.json') { Copy-Item -LiteralPath (Join-Path $project "catalog\$f") -Destination $catalog.FullName }
foreach ($f in 'package.json','package-lock.json') { Copy-Item -LiteralPath (Join-Path $project $f) -Destination $runtime -Recurse }
Invoke-PsMcpCommand 'npm.cmd' @('--prefix',$runtime,'ci','--omit=dev','--ignore-scripts','--no-audit','--no-fund') 'Production install failed'
Copy-PsMcpPlugin -Source (Join-Path $project 'apps\uxp-plugin') -Destination $plugin
if (Get-ChildItem -LiteralPath $bundle -File -Recurse -Force | Where-Object { $_.Name -in 'local-setup.json','bridge-secret.json','bridge-endpoint.json','.env' }) {
    throw 'Refusing to package per-user data.'
}
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::CreateFromDirectory($bundle,$OutputPath,[IO.Compression.CompressionLevel]::Optimal,$true)
Write-Host "Created $OutputPath"
