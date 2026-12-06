#!/usr/bin/env bash
# Packages one of the two apps for Windows as an NSIS installer, with the Start menu entry and
# uninstaller Windows expects: `personal`, the developer's own (WithHuman), or `admin`, the security
# team's (WithHuman Viewer, as on macOS). Each has its own identifier, so both can be installed.
# Run from Git Bash on Windows (as CI and the release do). cargo-packager's settings in
# Cargo.toml are the macOS app's, so these are its own.
# usage: scripts/package-windows.sh personal|admin   → dist/WithHuman-{Personal,Viewer}_<version>_x64-setup.exe
#
# Code-signed, it is run twice, SignPath signing in between (the release's windows job):
# - SIGN_STAGE=inner builds the app and makes the installer once, only to take out the uninstaller
#   makensis writes; the app's executables and the uninstaller are left in dist/windows-sign/unsigned
#   (no installer) for one signing request.
# - SIGN_STAGE=installer makes the installer, without building again, around the signed ones it
#   finds in dist/windows-sign/signed; the installer itself is signed after, in a second request.
# Unset, nothing is signed, as before.
set -euo pipefail
cd "$(dirname "$0")/.."
app=${1:?usage: scripts/package-windows.sh personal|admin}
case "$app" in
  # Named WithHuman, as on macOS and Linux; it was WithHuman Dev before 1.0.4, an install its
  # installer takes away first (scripts/windows/replace-dev.nsh). The identifier stays the one
  # it was first released with. The download is named as on macOS.
  personal)
    product="WithHuman"; file="WithHuman-Personal"; identifier="dev.withhuman.dev"
    description="WithHuman"; features=""
    nsis=", \"preinstallSection\": $(jq -Rs . < scripts/windows/replace-dev.nsh)" ;;
  admin)
    product="WithHuman Viewer"; file="WithHuman-Viewer"; identifier="dev.withhuman.viewer"
    description="WithHuman 보안팀 앱"; features="--no-default-features --features admin"; nsis="" ;;
  *) echo "usage: scripts/package-windows.sh personal|admin" >&2; exit 2 ;;
esac
stage=${SIGN_STAGE:-}
case "$stage" in
  ""|inner|installer) ;;
  *) echo "SIGN_STAGE must be inner or installer" >&2; exit 2 ;;
esac
binaries='[{ "path": "withhuman-viewer", "main": true }]'
own=(withhuman-viewer.exe)
if [ "$app" = personal ]; then
  binaries='[{ "path": "withhuman-viewer", "main": true }, { "path": "withhuman-local" }]'
  own+=(withhuman-local.exe)
fi
build="\"beforePackagingCommand\": \"cargo build --release --locked $features\","
windows=""
if [ -n "$stage" ]; then
  # cargo-packager runs the command on the app's binary, the uninstaller and the installer; its
  # words are split at spaces, so the paths are given without any.
  sign=$(cygpath -m "$PWD/dist/windows-sign")
  hook=$(cygpath -m "$PWD/scripts/windows/sign-hook.ps1")
  case "$sign$hook" in *" "*) echo "the checkout's path has a space" >&2; exit 1 ;; esac
  mode=$([ "$stage" = inner ] && echo collect || echo swap)
  windows=", \"windows\": { \"signCommand\": \"pwsh -NoProfile -NonInteractive -File $hook $mode $sign %1\" }"
fi
if [ "$stage" = installer ]; then
  # Built already, and signed: put in place, and not built again.
  build=""
  for exe in "${own[@]}"; do
    test -f "dist/windows-sign/signed/$exe"
    cp "dist/windows-sign/signed/$exe" target/release/
  done
  test -f dist/windows-sign/signed/uninstall.exe
elif [ "$app" = personal ]; then
  # The personal app carries its own engine, built at engine.ref (scripts/engine-checkout.sh) with
  # PostgreSQL inside, beside the app's binary where src/own.rs looks for it.
  core=$(scripts/engine-checkout.sh)
  POSTGRESQL_VERSION="=16.16.0" cargo build --release --locked --manifest-path "$core/Cargo.toml" \
    -p withhuman-local --features bundled
  mkdir -p target/release
  cp "$core/target/release/withhuman-local.exe" target/release/
fi
if [ "$stage" = inner ]; then
  rm -rf dist/windows-sign
fi
version=$(sed -n 's/^version = "\(.*\)"$/\1/p' Cargo.toml | head -1)
# At the root: cargo-packager reads the paths in it from the file's own folder. The installer has
# the app's icon and its logo (icons/nsis-*.bmp, from scripts/nsis-images.ps1), and asks first
# for Korean or English.
config=packager-windows.json
trap 'rm -f "$config"' EXIT
cat > "$config" <<JSON
{
  "name": "withhuman-viewer",
  "productName": "$product",
  "version": "$version",
  "identifier": "$identifier",
  "description": "$description",
  "publisher": "BobWithHuman",
  "copyright": "Copyright (c) 2026 BobWithHuman",
  "category": "DeveloperTool",
  "outDir": "dist",
  "formats": ["nsis"],
  "binariesDir": "target/release",
  "binaries": $binaries,
  $build
  "icons": ["icons/icon.ico", "icons/32x32.png", "icons/128x128.png"],
  "nsis": {
    "installerIcon": "icons/icon.ico",
    "headerImage": "icons/nsis-header.bmp",
    "sidebarImage": "icons/nsis-sidebar.bmp",
    "languages": ["Korean", "English"],
    "displayLanguageSelector": true$nsis
  }$windows
}
JSON
cargo packager --release --config "$config"
if [ "$stage" = inner ]; then
  # Made only for its uninstaller (taken out by scripts/windows/sign-hook.ps1): the installer is
  # made again around the signed files.
  test -f dist/windows-sign/unsigned/uninstall.exe
  for exe in "${own[@]}"; do cp "target/release/$exe" dist/windows-sign/unsigned/; done
  rm -f "dist/withhuman-viewer_${version}_x64-setup.exe" "dist/withhuman-viewer_${version}_x64-setup.exe.sig"
  ls -l dist/windows-sign/unsigned
  exit 0
fi
# cargo-packager names the installer after the package; each app's own name, as the macOS
# files have.
mv "dist/withhuman-viewer_${version}_x64-setup.exe" "dist/${file}_${version}_x64-setup.exe"
# The updater's signature, written when CARGO_PACKAGER_SIGN_PRIVATE_KEY is set, follows it.
if [ -f "dist/withhuman-viewer_${version}_x64-setup.exe.sig" ]; then
  mv "dist/withhuman-viewer_${version}_x64-setup.exe.sig" "dist/${file}_${version}_x64-setup.exe.sig"
fi
ls -l "dist/${file}_${version}_x64-setup.exe"
