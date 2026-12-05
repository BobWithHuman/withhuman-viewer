#!/usr/bin/env bash
# Packages the personal app for macOS with its own engine inside (src/own.rs): the viewer,
# withhuman-core's `withhuman-local` and the first launch's window (native/setup), for one
# architecture, side by side in Contents/MacOS where the app looks for them. One app per
# architecture rather than one universal app: each Mac downloads only its own half. PostgreSQL
# is inside the app (Contents/Resources/postgresql), its server's own files alone: the release
# theseus-rs/postgresql-binaries publishes, checked against its SHA-256, without LLVM (JIT),
# Python (PL/Python), headers and the tools the engine does not run - about 70 MB of its 258.
# The app puts it in the engine's folder before the engine's first start (src/own.rs
# `provide_postgresql`), so nothing is fetched: the person installs the app and uses it, offline
# too. The binaries are built without their symbol tables. The app has its own name and identifier (dev.withhuman.personal), so it installs beside
# the security team's. cargo-packager's settings in Cargo.toml stay the security team's app's.
#
# The engine is built at the version `engine.ref` names (a withhuman-core tag or commit), from a
# clean checkout of it in target/, so a release carries the engine it was tested with.
# WITHHUMAN_CORE instead builds a checkout as it is, for trying an engine change.
# SIGNING_IDENTITY, when set, signs the app as the release does; with the APPLE_* variables of
# the release set too, cargo-packager has Apple notarize it, and with CARGO_PACKAGER_SIGN_PRIVATE_KEY
# it archives and signs it for the updater.
# usage: scripts/package-personal-mac.sh [aarch64|x86_64]   (default: this Mac's)
#        → dist/WithHuman.app and its disk image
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

# PostgreSQL, the version the engine asks for (src/own.rs PG_VERSION), trimmed to what it runs.
pg_version=16.16.0
pg=target/$target/postgresql
rm -rf "$pg" && mkdir -p "$pg"
archive="postgresql-$pg_version-$target.tar.gz"
from="https://github.com/theseus-rs/postgresql-binaries/releases/download/$pg_version/$archive"
curl -fsSL --retry 3 -o "$pg/$archive" "$from"
curl -fsSL --retry 3 -o "$pg/$archive.sha256" "$from.sha256"
(cd "$pg" && [ "$(shasum -a 256 "$archive" | cut -d' ' -f1)" = "$(cut -d' ' -f1 < "$archive.sha256")" ]) || {
  echo "$archive does not match its SHA-256" >&2; exit 1; }
tar xzf "$pg/$archive" -C "$pg"
mv "$pg/postgresql-$pg_version-$target" "$pg/$pg_version"
rm -f "$pg/$archive" "$pg/$archive.sha256"
(
  cd "$pg/$pg_version"
  rm -rf include dependency-notices lib/bitcode lib/pgxs share/doc
  rm -f lib/libLLVM*.dylib lib/llvmjit* lib/*plpython* lib/*.a
  rm -rf lib/python3* lib/Python
  # initdb, pg_ctl and postgres are what the engine runs; psql, pg_isready, pg_dump and
  # pg_restore stay for looking into it or taking it elsewhere.
  find bin -type f ! -name postgres ! -name initdb ! -name pg_ctl ! -name psql ! -name pg_isready \
    ! -name pg_dump ! -name pg_restore -delete
)
# Every program and library in it signed as the app is (Developer ID, hardened runtime, a
# timestamp: notarization asks it of each), else ad hoc for a local package. On the release
# runner the certificate is in no keychain yet (cargo-packager imports it later, from
# APPLE_CERTIFICATE): it goes in a keychain of its own for this, taken away again after, so
# cargo-packager does not find the same identity twice.
sign_keychain=""
if [ -n "${SIGNING_IDENTITY:-}" ] && [ -n "${APPLE_CERTIFICATE:-}" ] &&
   ! security find-identity -v -p codesigning | grep -qF "$SIGNING_IDENTITY"; then
  sign_keychain="${RUNNER_TEMP:-/tmp}/withhuman-pg-sign.keychain-db"
  sign_password=$(openssl rand -hex 16)
  searched=$(security list-keychains -d user | tr -d '"')
  security create-keychain -p "$sign_password" "$sign_keychain"
  security set-keychain-settings -lut 3600 "$sign_keychain"
  security unlock-keychain -p "$sign_password" "$sign_keychain"
  printf '%s' "$APPLE_CERTIFICATE" | base64 --decode > "${RUNNER_TEMP:-/tmp}/withhuman-pg-sign.p12"
  security import "${RUNNER_TEMP:-/tmp}/withhuman-pg-sign.p12" -k "$sign_keychain" \
    -P "${APPLE_CERTIFICATE_PASSWORD:-}" -T /usr/bin/codesign >/dev/null
  rm -f "${RUNNER_TEMP:-/tmp}/withhuman-pg-sign.p12"
  security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$sign_password" "$sign_keychain" >/dev/null
  # shellcheck disable=SC2086
  security list-keychains -d user -s "$sign_keychain" $searched
fi
find "$pg/$pg_version" -type f | while read -r f; do
  file -b "$f" | grep -q Mach-O || continue
  if [ -n "${SIGNING_IDENTITY:-}" ]; then
    codesign --force --options runtime --timestamp --sign "$SIGNING_IDENTITY" \
      ${sign_keychain:+--keychain "$sign_keychain"} "$f"
  else
    codesign --force --sign - "$f"
  fi
done
if [ -n "$sign_keychain" ]; then
  # shellcheck disable=SC2086
  security list-keychains -d user -s $searched
  security delete-keychain "$sign_keychain"
fi
du -sh "$pg/$pg_version"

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
  "productName": "WithHuman",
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
  "resources": [{ "src": "$pg/$pg_version", "target": "postgresql/$pg_version" }],
  "beforePackagingCommand": "cargo build --release --locked --target $target",
  "icons": ["icons/32x32.png", "icons/128x128.png", "icons/128x128@2x.png", "icons/icon.icns"],
  "macos": { $signing "minimumSystemVersion": "11.0" },
  "dmg": {
    "windowSize": { "width": 600, "height": 400 },
    "appPosition": { "x": 180, "y": 170 },
    "appFolderPosition": { "x": 420, "y": 170 }
  }
}
JSON
# Without CI: cargo-packager then skips Finder laying out the disk image's window (create-dmg's
# --skip-jenkins), and the image opened as Finder's default view, Applications first and the
# window wide (withhuman-core#261).
env -u CI cargo packager --release --target "$target" --config "$config"
ls "dist/WithHuman.app/Contents/MacOS"
test -x "dist/WithHuman.app/Contents/Resources/postgresql/$pg_version/bin/postgres"
