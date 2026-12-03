#!/usr/bin/env bash
# Packages the personal app for macOS with its own engine inside (src/own.rs): the viewer,
# withhuman-core's `withhuman-local` and the first launch's window (native/setup), for one
# architecture, side by side in Contents/MacOS where the app looks for them. One app per
# architecture rather than one universal app: each Mac downloads only its own half. PostgreSQL
# is not inside (the engine's `bundled` feature would add ~85 MB): the engine fetches it on its
# first start (postgresql_embedded, from theseus-rs/postgresql-binaries on GitHub; a few seconds)
# into its own folder. The binaries are built without their symbol tables. The app has its own name and identifier (dev.withhuman.personal), so it installs beside
# the security team's. cargo-packager's settings in Cargo.toml stay the security team's app's.
#
# The engine is built at the version `engine.ref` names (a withhuman-core tag or commit), from a
# clean checkout of it in target/, so a release carries the engine it was tested with.
# WITHHUMAN_CORE instead builds a checkout as it is, for trying an engine change.
# SIGNING_IDENTITY, when set, signs the app as the release does; with the APPLE_* variables of
# the release set too, cargo-packager has Apple notarize it, and with CARGO_PACKAGER_SIGN_PRIVATE_KEY
# it archives and signs it for the updater.
# usage: scripts/package-personal-mac.sh [aarch64|x86_64]   (default: this Mac's)
#        → dist/WithHuman Personal.app and its disk image
set -euo pipefail
cd "$(dirname "$0")/.."

arch=${1:-$(uname -m | sed 's/arm64/aarch64/')}
case "$arch" in
  aarch64) swift_arch=arm64 ;;
  x86_64) swift_arch=x86_64 ;;
  *) echo "arch is aarch64 or x86_64, not $arch" >&2; exit 1 ;;
esac
target="$arch-apple-darwin"
export CARGO_PROFILE_RELEASE_STRIP=symbols

core=$(scripts/engine-checkout.sh)

rustup target add "$target" >/dev/null
cargo build --release --locked --manifest-path "$core/Cargo.toml" --target "$target" -p withhuman-local
out=target/$target/release
mkdir -p "$out"
cp "$core/target/$target/release/withhuman-local" "$out/withhuman-local"

# The first launch's native window (native/setup, SwiftUI): beside the app, where it looks for
# it (src/ui/onboard.rs `native_setup`). It needs macOS 26; on an older Mac it fails to start
# and the app shows its web setup instead.
swift build -c release --arch "$swift_arch" --package-path native/setup
cp "$(swift build -c release --arch "$swift_arch" --package-path native/setup --show-bin-path)/WithHumanSetup" "$out/WithHumanSetup"
strip -x "$out/WithHumanSetup"

# cargo-packager signs everything in Contents/MacOS in no set order, and signing the app's own
# executable first fails while a file beside it is not signed at all: an ad-hoc signature for
# each, which cargo-packager replaces with the Developer ID's.
codesign --force --sign - "$out/withhuman-local" "$out/WithHumanSetup"
lipo -info "$out/withhuman-local" "$out/WithHumanSetup"

version=$(sed -n 's/^version = "\(.*\)"$/\1/p' Cargo.toml | head -1)
signing=""
if [ -n "${SIGNING_IDENTITY:-}" ]; then
  signing="\"signingIdentity\": \"$SIGNING_IDENTITY\","
fi
# At the root: cargo-packager reads the paths in it from the file's own folder.
config=packager-personal-mac.json
trap 'rm -f "$config"' EXIT
cat > "$config" <<JSON
{
  "name": "withhuman-viewer",
  "productName": "WithHuman Personal",
  "version": "$version",
  "identifier": "dev.withhuman.personal",
  "description": "WithHuman 개인 앱",
  "homepage": "https://github.com/BobWithHuman/withhuman-viewer",
  "publisher": "BobWithHuman",
  "copyright": "Copyright (c) 2026 BobWithHuman",
  "category": "DeveloperTool",
  "outDir": "dist",
  "formats": ["app", "dmg"],
  "binariesDir": "$out",
  "binaries": [
    { "path": "withhuman-viewer", "main": true },
    { "path": "withhuman-local" },
    { "path": "WithHumanSetup" }
  ],
  "beforePackagingCommand": "cargo build --release --locked --target $target",
  "icons": ["icons/32x32.png", "icons/128x128.png", "icons/128x128@2x.png", "icons/icon.icns"],
  "macos": { $signing "minimumSystemVersion": "11.0" }
}
JSON
cargo packager --release --target "$target" --config "$config"
ls "dist/WithHuman Personal.app/Contents/MacOS"
