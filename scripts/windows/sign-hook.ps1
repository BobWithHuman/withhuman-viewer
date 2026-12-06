# cargo-packager's Windows `signCommand` while the release is code-signed (scripts/package-windows.sh
# with SIGN_STAGE set). cargo-packager runs it on the app's binary, on the uninstaller as makensis
# writes it (!uninstfinalize) and on the installer. SignPath signs only from GitHub Actions, two
# requests in all, so nothing is signed here: the uninstaller is taken out to be signed with the
# app's binaries (collect), then the signed one is put back in its place when the installer is made
# again around them (swap). The app's binary is already signed by then, and the installer is signed
# after.
# usage: sign-hook.ps1 collect|swap <dir> <file>
param(
  [Parameter(Mandatory)][ValidateSet('collect', 'swap')][string]$Stage,
  [Parameter(Mandatory)][string]$Dir,
  [Parameter(Mandatory)][string]$Path
)
$ErrorActionPreference = 'Stop'

$name = Split-Path -Leaf $Path
if ($name -like '*-setup.exe' -or $name -eq 'withhuman-viewer.exe') { exit 0 }

# The uninstaller, under a temporary name.
$hashFile = Join-Path $Dir 'uninstall.sha256'
$hash = (Get-FileHash -Algorithm SHA256 -LiteralPath $Path).Hash
if ($Stage -eq 'collect') {
  New-Item -ItemType Directory -Force -Path (Join-Path $Dir 'unsigned') | Out-Null
  Copy-Item -LiteralPath $Path -Destination (Join-Path $Dir 'unsigned/uninstall.exe') -Force
  Set-Content -LiteralPath $hashFile -Value $hash -NoNewline
  Write-Output "uninstaller taken out to sign ($hash)"
  exit 0
}

# Put back only over the same uninstaller it was signed as: the installer made again must write
# the very one that was signed.
$want = (Get-Content -LiteralPath $hashFile -Raw).Trim()
if ($hash -ne $want) {
  Write-Error "the uninstaller is not the one signed: $hash, signed $want"
  exit 1
}
$signed = Join-Path $Dir 'signed/uninstall.exe'
if (-not (Get-AuthenticodeSignature -LiteralPath $signed).SignerCertificate) {
  Write-Error "$signed is not signed"
  exit 1
}
Copy-Item -LiteralPath $signed -Destination $Path -Force
Write-Output "signed uninstaller put in place"
