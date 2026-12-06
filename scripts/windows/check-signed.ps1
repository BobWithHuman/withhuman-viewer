# Installs the signed installer here, silently and without shortcuts, and checks that it and every
# executable it put in place (the app's, the engine's, the uninstaller) have a valid signature.
# NSIS's own plugins, unpacked to a temporary folder while it runs, are not among them (README's
# code signing policy).
# usage: check-signed.ps1 <installer> <product name>
param(
  [Parameter(Mandatory)][string]$Installer,
  [Parameter(Mandatory)][string]$Product
)
$ErrorActionPreference = 'Stop'

$dir = Join-Path $env:LOCALAPPDATA $Product
$process = Start-Process -FilePath $Installer -ArgumentList '/S', '/NS' -Wait -PassThru
if ($process.ExitCode -ne 0) { throw "the installer ended with $($process.ExitCode)" }

$files = @(Get-Item -LiteralPath $Installer) + @(Get-ChildItem -LiteralPath $dir -Recurse -Include *.exe, *.dll)
if (-not ($files | Where-Object Name -eq 'uninstall.exe')) { throw "no uninstaller in $dir" }
$unsigned = 0
foreach ($file in $files) {
  $signature = Get-AuthenticodeSignature -LiteralPath $file.FullName
  Write-Output ("{0,-14} {1}  {2}" -f $signature.Status, $file.Name, $signature.SignerCertificate.Subject)
  if ($signature.Status -ne 'Valid') { $unsigned++ }
}
if ($unsigned) { throw "$unsigned of $($files.Count) not validly signed" }
