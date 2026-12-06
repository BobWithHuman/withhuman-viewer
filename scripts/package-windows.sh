#!/usr/bin/env bash
# Packages one of the two apps for Windows as an NSIS installer, with the Start menu entry and
# uninstaller Windows expects: `personal`, the developer's own (WithHuman), or `admin`, the security
# team's (WithHuman Viewer, as on macOS). Each has its own identifier, so both can be installed.
# Run from Git Bash on Windows (as CI and the release do). cargo-packager's settings in
# Cargo.toml are the macOS app's, so these are its own.
# usage: scripts/package-windows.sh personal|admin [--build-only|--package-only]
#   → dist/WithHuman-{Personal,Viewer}_<version>_x64-setup.exe
set -euo pipefail
cd "$(dirname "$0")/.."
app=${1:?usage: scripts/package-windows.sh personal|admin [--build-only|--package-only]}
mode=${2:-all}
case "$mode" in
  all|--build-only|--package-only) ;;
  *) echo "usage: scripts/package-windows.sh personal|admin [--build-only|--package-only]" >&2; exit 2 ;;
esac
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
  *) echo "usage: scripts/package-windows.sh personal|admin [--build-only|--package-only]" >&2; exit 2 ;;
esac
binaries='[{ "path": "withhuman-viewer", "main": true }]'
if [ "$app" = personal ]; then
  binaries='[{ "path": "withhuman-viewer", "main": true }, { "path": "withhuman-local" }]'
fi

if [ "$mode" != "--package-only" ]; then
  cargo build --release --locked $features
  # The personal app carries its own engine, built at engine.ref (scripts/engine-checkout.sh) with
  # PostgreSQL inside, beside the app's binary where src/own.rs looks for it.
  if [ "$app" = personal ]; then
    core=$(scripts/engine-checkout.sh)
    POSTGRESQL_VERSION="=16.16.0" cargo build --release --locked --manifest-path "$core/Cargo.toml" \
      -p withhuman-local --features bundled
    mkdir -p target/release
    cp "$core/target/release/withhuman-local.exe" target/release/
  fi
fi

if [ "$mode" = "--build-only" ]; then
  ls -l target/release/withhuman-*.exe
  exit 0
fi

test -f target/release/withhuman-viewer.exe
if [ "$app" = personal ]; then
  test -f target/release/withhuman-local.exe
fi

version=$(sed -n 's/^version = "\(.*\)"$/\1/p' Cargo.toml | head -1)
# At the root: cargo-packager reads the paths in it from the file's own folder. The installer has
# the app's icon and its logo (icons/nsis-*.bmp, from scripts/nsis-images.ps1), and asks first
# for Korean or English. No `beforePackagingCommand`: the binaries were built (and in CI, code-
# signed) before packaging, so cargo-packager bundles them untouched.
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
  "icons": ["icons/icon.ico", "icons/32x32.png", "icons/128x128.png"],
  "nsis": {
    "installerIcon": "icons/icon.ico",
    "headerImage": "icons/nsis-header.bmp",
    "sidebarImage": "icons/nsis-sidebar.bmp",
    "languages": ["Korean", "English"],
    "displayLanguageSelector": true$nsis
  }
}
JSON
cargo packager --release --config "$config"
# cargo-packager names the installer after the package; each app's own name, as the macOS
# files have.
mv "dist/withhuman-viewer_${version}_x64-setup.exe" "dist/${file}_${version}_x64-setup.exe"
# The updater's signature, written when CARGO_PACKAGER_SIGN_PRIVATE_KEY is set, follows it.
if [ -f "dist/withhuman-viewer_${version}_x64-setup.exe.sig" ]; then
  mv "dist/withhuman-viewer_${version}_x64-setup.exe.sig" "dist/${file}_${version}_x64-setup.exe.sig"
fi
ls -l "dist/${file}_${version}_x64-setup.exe"
