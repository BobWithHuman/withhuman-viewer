#!/usr/bin/env bash
# Builds the engine for `cargo personal`: withhuman-core at the version engine.ref names (or
# WITHHUMAN_CORE as it is), into target/withhuman-core/target/release, where a debug build of
# the app looks for withhuman-local (src/own.rs). Run it once, and again after engine.ref moves.
set -euo pipefail
cd "$(dirname "$0")/.."
core=$(scripts/engine-checkout.sh)
cargo build --release --locked --manifest-path "$core/Cargo.toml" -p withhuman-local
if [ "$core" != target/withhuman-core ]; then
  mkdir -p target/withhuman-core/target/release
  cp "$core/target/release/withhuman-local" target/withhuman-core/target/release/
fi
# Which version it is, so scripts/dev-run.sh builds again after engine.ref moves.
if [ -z "${WITHHUMAN_CORE:-}" ]; then
  tr -d '[:space:]' < engine.ref > target/withhuman-core/target/release/.engine-ref
fi
echo "engine: target/withhuman-core/target/release/withhuman-local"
