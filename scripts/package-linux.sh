#!/usr/bin/env bash
# Packages the personal app for Linux, for the machine's own architecture (x86_64 or aarch64): an
# AppImage, which runs on any recent distribution as it is, and a .deb for Debian and Ubuntu.
# Its own engine is inside, built at engine.ref (scripts/engine-checkout.sh) with PostgreSQL in
# it (its `bundled` feature), beside the app's binary where src/own.rs looks for it, so nothing
# is fetched on the first start. The app runs the engine as a systemd user service (src/own.rs
# `systemd`), and keeps its secrets in a file only the user reads (src/settings.rs `keychain`).
# The first launch is the page's own setup (the native window is the Mac's alone).
# Needs WebKitGTK and GTK: libwebkit2gtk-4.1-dev libgtk-3-dev libxdo-dev libayatana-appindicator3-dev.
# usage: scripts/package-linux.sh   → dist/WithHuman-Personal_<version>_<arch>.{AppImage,deb}
set -euo pipefail
cd "$(dirname "$0")/.."
arch=$(uname -m)
case "$arch" in
  x86_64) deb_arch=amd64 ;;
  aarch64 | arm64) arch=aarch64; deb_arch=arm64 ;;
  *) echo "arch is x86_64 or aarch64, not $arch" >&2; exit 1 ;;
esac
export CARGO_PROFILE_RELEASE_STRIP=symbols

core=$(scripts/engine-checkout.sh)
POSTGRESQL_VERSION="=16.16.0" cargo build --release --locked --manifest-path "$core/Cargo.toml" \
  -p withhuman-local --features bundled
mkdir -p target/release
cp "$core/target/release/withhuman-local" target/release/withhuman-local

version=$(sed -n 's/^version = "\(.*\)"$/\1/p' Cargo.toml | head -1)
# At the root: cargo-packager reads the paths in it from the file's own folder.
config=packager-linux.json
trap 'rm -f "$config"' EXIT
# Use the host Wayland client with the host EGL driver. A bundled copy can
# cause WebKitWebProcess to abort with EGL_BAD_PARAMETER on Ubuntu Wayland.
cat > "$config" <<JSON
{
  "name": "withhuman-viewer",
  "productName": "WithHuman",
  "version": "$version",
  "identifier": "dev.withhuman.personal",
  "description": "WithHuman personal app",
  "homepage": "https://github.com/BobWithHuman/withhuman-viewer",
  "publisher": "BobWithHuman",
  "copyright": "Copyright (c) 2026 BobWithHuman",
  "category": "DeveloperTool",
  "outDir": "dist",
  "formats": ["appimage", "deb"],
  "binariesDir": "target/release",
  "binaries": [
    { "path": "withhuman-viewer", "main": true },
    { "path": "withhuman-local" }
  ],
  "beforePackagingCommand": "cargo build --release --locked",
  "icons": ["icons/32x32.png", "icons/128x128.png", "icons/128x128@2x.png"],
  "appimage": { "excludedLibs": ["libwayland-client.so*"] },
  "deb": { "depends": ["libwebkit2gtk-4.1-0", "libgtk-3-0", "python3"] }
}
JSON
# cargo-packager fetches AppRun with mode 0764 and copies it into the AppDir as it is (0744 after
# the umask); appimagetool then refuses an AppRun the people who run the AppImage cannot execute.
# Fetched here first at 0755: cargo-packager uses a file already in its cache.
tools="${XDG_CACHE_HOME:-$HOME/.cache}/.cargo-packager/AppImage"
mkdir -p "$tools"
if [ ! -s "$tools/AppRun-$arch" ]; then
  curl -fsSL --retry 5 -o "$tools/AppRun-$arch" \
    "https://github.com/tauri-apps/binary-releases/releases/download/apprun-old/AppRun-$arch"
fi
chmod 755 "$tools/AppRun-$arch"
cargo packager --release --config "$config"
# The packages under the personal app's own name, as the Mac's and Windows' files are.
appimage=$(ls dist/*.AppImage | head -1)
deb=$(ls dist/*.deb | head -1)
mv "$appimage" "dist/WithHuman-Personal_${version}_${arch}.AppImage"
mv "$deb" "dist/WithHuman-Personal_${version}_${deb_arch}.deb"
ls -l dist/WithHuman-Personal_"${version}"_*
