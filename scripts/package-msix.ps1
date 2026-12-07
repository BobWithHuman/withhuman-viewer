# Packages the personal app (WithHuman) as an MSIX for the Microsoft Store, from the binaries a
# release build left in target/release: withhuman-viewer.exe and the engine beside it,
# withhuman-local.exe (built from withhuman-core at engine.ref with PostgreSQL inside, as
# scripts/package-windows.sh builds it). The package is unsigned: the Store signs what it is sent;
# a sideloaded copy is signed by whoever installs it (.github/workflows/msix.yml's test).
#
# The identity is Partner Center's (the app's Product identity page): its package name, its
# publisher (CN=...) and the publisher's display name. Until the app is reserved there, the test
# values below stand in. The logos are packaging/msix/Assets (scripts/msix-assets.py).
#
# usage: pwsh scripts/package-msix.ps1 [-IdentityName ...] [-Publisher 'CN=...'] [-PublisherDisplayName ...]
#        → dist/WithHuman-Personal_<version>_x64.msix
[CmdletBinding()]
param(
  [string]$IdentityName = $(if ($env:MSIX_IDENTITY_NAME) { $env:MSIX_IDENTITY_NAME } else { 'BobWithHuman.WithHumanTest' }),
  [string]$Publisher = $(if ($env:MSIX_PUBLISHER) { $env:MSIX_PUBLISHER } else { 'CN=WithHuman Test' }),
  [string]$PublisherDisplayName = $(if ($env:MSIX_PUBLISHER_DISPLAY_NAME) { $env:MSIX_PUBLISHER_DISPLAY_NAME } else { 'BobWithHuman' }),
  [string]$BinDir = 'target/release',
  [string]$OutDir = 'dist'
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

# The newest Windows SDK's tools for x64.
function Find-SdkTool([string]$name) {
  $kits = Join-Path ${env:ProgramFiles(x86)} 'Windows Kits\10\bin'
  $found = Get-ChildItem $kits -Directory -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -match '^\d+\.\d+\.\d+\.\d+$' } |
    Sort-Object { [version]$_.Name } -Descending |
    ForEach-Object { Join-Path $_.FullName "x64\$name" } |
    Where-Object { Test-Path $_ } |
    Select-Object -First 1
  if (-not $found) { throw "$name not found under ${kits}: install the Windows 10/11 SDK" }
  $found
}
$makeappx = Find-SdkTool 'makeappx.exe'
$makepri = Find-SdkTool 'makepri.exe'
Write-Host "makeappx: $makeappx"

# Cargo.toml's version, as the four numbers a package's version is (the last one the Store's).
$version = (Select-String -Path Cargo.toml -Pattern '^version = "(\d+)\.(\d+)\.(\d+)"' |
  Select-Object -First 1).Matches[0]
if (-not $version) { throw 'no a.b.c version in Cargo.toml' }
$packageVersion = '{0}.{1}.{2}.0' -f $version.Groups[1].Value, $version.Groups[2].Value, $version.Groups[3].Value

# Partner Center's values, checked as the manifest's schema checks them, so a mistyped one fails
# here and not in the Store's ingestion.
if ($IdentityName -notmatch '^[A-Za-z0-9.\-]{3,50}$') { throw "IdentityName '$IdentityName' is not a package name" }
if ($Publisher -notmatch '^CN=') { throw "Publisher '$Publisher' must be a distinguished name starting with CN=" }
if (-not $PublisherDisplayName.Trim()) { throw 'PublisherDisplayName is empty' }

foreach ($exe in 'withhuman-viewer.exe', 'withhuman-local.exe') {
  if (-not (Test-Path (Join-Path $BinDir $exe))) { throw "$BinDir/$exe is missing: build the app and its engine first" }
}

# What the package holds: the two binaries, the manifest beside them (where the app finds it and
# knows it is the Store's copy, src/updater.rs), the logos and the resource index. No
# uninstall.exe: that is the NSIS installer's, and the app's own updater looks for it.
$stage = Join-Path $root 'target/msix/stage'
if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
New-Item -ItemType Directory -Force -Path $stage | Out-Null
Copy-Item (Join-Path $BinDir 'withhuman-viewer.exe') $stage
Copy-Item (Join-Path $BinDir 'withhuman-local.exe') $stage
Copy-Item 'packaging/msix/Assets' (Join-Path $stage 'Assets') -Recurse
Copy-Item 'LICENSE', 'THIRD_PARTY_NOTICES.md' $stage

$escape = { param($v) [System.Security.SecurityElement]::Escape($v) }
$manifest = (Get-Content 'packaging/msix/AppxManifest.xml.in' -Raw -Encoding UTF8).
  Replace('@IDENTITY_NAME@', (& $escape $IdentityName)).
  Replace('@PUBLISHER@', (& $escape $Publisher)).
  Replace('@PUBLISHER_DISPLAY_NAME@', (& $escape $PublisherDisplayName)).
  Replace('@VERSION@', $packageVersion)
if ($manifest -match '@[A-Z_]+@') { throw "a value was left unfilled in the manifest: $($Matches[0])" }
[System.IO.File]::WriteAllText((Join-Path $stage 'AppxManifest.xml'), $manifest, (New-Object System.Text.UTF8Encoding $false))

# The resource index: which logo answers which scale and size, and the two languages. One file
# for the one package, not split by language (the config's <packaging> would split it).
$work = Join-Path $root 'target/msix'
$priconfig = Join-Path $work 'priconfig.xml'
& $makepri createconfig /cf $priconfig /dq 'ko-KR_en-US' /pv 10.0.0 /o | Out-Host
if ($LASTEXITCODE) { throw "makepri createconfig failed ($LASTEXITCODE)" }
[xml]$config = Get-Content $priconfig
$packaging = $config.SelectSingleNode('//packaging')
if ($packaging) { [void]$packaging.ParentNode.RemoveChild($packaging) }
$config.Save($priconfig)
& $makepri new /pr $stage /cf $priconfig /mn (Join-Path $stage 'AppxManifest.xml') /of (Join-Path $stage 'resources.pri') /o | Out-Host
if ($LASTEXITCODE) { throw "makepri new failed ($LASTEXITCODE)" }

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$msix = Join-Path $OutDir "WithHuman-Personal_$($version.Groups[1].Value).$($version.Groups[2].Value).$($version.Groups[3].Value)_x64.msix"
& $makeappx pack /d $stage /p $msix /o | Out-Host
if ($LASTEXITCODE) { throw "makeappx pack failed ($LASTEXITCODE)" }
Get-Item $msix | Format-List FullName, Length | Out-Host
"MSIX=$msix"
