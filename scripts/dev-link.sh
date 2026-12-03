#!/bin/sh
# Cargo's linker on macOS (see .cargo/config.toml): links as usual, then signs the app the way
# scripts/dev-run.sh does, so a build started any way (`cargo build`, then the binary run by
# itself) keeps the keychain's "always allow" too. Only the app is signed; tests and build
# scripts are left alone.
cc "$@" || exit $?
out=
prev=
for a in "$@"; do
  [ "$prev" = -o ] && out="$a"
  prev="$a"
done
case "$(basename "$out")" in
  withhuman_viewer-*|withhuman-viewer) ;;
  *) exit 0 ;;
esac
id="${VIEWER_SIGN_IDENTITY:-$(security find-identity -v -p codesigning 2>/dev/null |
  sed -n 's/.*"\(Developer ID Application:[^"]*\)".*/\1/p' | head -n 1)}"
[ -n "$id" ] || exit 0
codesign --force --timestamp=none --identifier dev.withhuman.personal --sign "$id" "$out" 2>/dev/null ||
  echo "dev-link: could not sign $out with \"$id\"; it stays unsigned" >&2
exit 0
