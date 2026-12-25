[CmdletBinding(SupportsShouldProcess=$true)]
param(
    [Parameter(Mandatory=$true)]
    [string]$PiPackageRoot
)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath $PiPackageRoot).Path
$pkg = Get-Content -Raw -LiteralPath (Join-Path $root 'package.json') | ConvertFrom-Json
if ($pkg.name -ne '@earendil-works/pi-roam') { throw 'Target is not the Pi Roam npm package.' }
$target = Join-Path $root 'plugins\sessions'
$repo = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..\..')).Path
$source = Join-Path $repo 'apps\roam\plugins\sessions'
$base = @{
    'location-page.tsx' = '5141f46429cd0ee12f5bf66a379be16a6afb8968'
    'server.ts' = '5a3e87ad2d324898e037ed8e916a24845c98118f'
}
$added = @('native-folder-contract.ts','native-folder-server.ts')
$files = @('location-page.tsx','server.ts') + $added
$allSame = $true
foreach ($name in $files) {
    $from = Join-Path $source $name
    $to = Join-Path $target $name
    if (!(Test-Path -LiteralPath $from -PathType Leaf)) { throw "Missing fork file: $name" }
    if (!(Test-Path -LiteralPath $to -PathType Leaf) -or
        (Get-FileHash -LiteralPath $to).Hash -ne (Get-FileHash -LiteralPath $from).Hash) { $allSame = $false }
}
if ($allSame) { Write-Output 'All four files already match the fork.'; return }
foreach ($name in $base.Keys) {
    $to = Join-Path $target $name
    if (!(Test-Path -LiteralPath $to -PathType Leaf)) { throw "Missing installed source: $name" }
    $actual = (& git hash-object --no-filters $to).Trim()
    if ($LASTEXITCODE -ne 0 -or $actual -ne $base[$name]) {
        throw "Upstream source changed: $name. Rebase and test the patch; do not overwrite."
    }
}
foreach ($name in $added) {
    if (Test-Path -LiteralPath (Join-Path $target $name)) { throw "Unexpected preexisting file: $name" }
}
# Dry run with -WhatIf. No service restart; run pi-roam apply only after confirming workers are idle.
if ($PSCmdlet.ShouldProcess($target, 'Back up original source and copy four verified folder-picker files')) {
    $backup = Join-Path $root ('native-folder-backup-' + (Get-Date -Format 'yyyyMMdd-HHmmssfff'))
    New-Item -ItemType Directory -Path $backup | Out-Null
    foreach ($name in $base.Keys) { Copy-Item -LiteralPath (Join-Path $target $name) -Destination (Join-Path $backup $name) }
    try {
        foreach ($name in $files) {
            $from = Join-Path $source $name
            $to = Join-Path $target $name
            Copy-Item -LiteralPath $from -Destination $to -Force
            if ((Get-FileHash -LiteralPath $from).Hash -ne (Get-FileHash -LiteralPath $to).Hash) { throw "Copy failed: $name" }
        }
        Write-Output "Original files backed up to: $backup"
        Write-Output 'Four files copied and verified. Check workers, then run pi-roam apply.'
    } catch {
        foreach ($name in $base.Keys) { Copy-Item -LiteralPath (Join-Path $backup $name) -Destination (Join-Path $target $name) -Force }
        foreach ($name in $added) {
            $to = Join-Path $target $name
            if (Test-Path -LiteralPath $to -PathType Leaf) { Remove-Item -LiteralPath $to -Force }
        }
        throw
    }
}
