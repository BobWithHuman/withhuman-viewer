#!/usr/bin/env bash
# Prints the withhuman-core checkout the personal app's engine is built from: WITHHUMAN_CORE as it
# is, else a clean checkout in target/withhuman-core of the version engine.ref names (a tag or a
# commit), so a release carries the engine it was tested with. Sourced by the package scripts.
set -euo pipefail
cd "$(dirname "$0")/.."
if [ -n "${WITHHUMAN_CORE:-}" ]; then
  core=$WITHHUMAN_CORE
  echo "engine: $core as it is ($(git -C "$core" describe --always --dirty 2>/dev/null || echo '?'))" >&2
else
  if [ ! -s engine.ref ]; then
    echo "engine.ref names no withhuman-core version; write a tag or commit in it, or set WITHHUMAN_CORE" >&2
    exit 1
  fi
  ref=$(tr -d '[:space:]' < engine.ref)
  core=target/withhuman-core
  # git stops at target/: a checkout a cache brought back with a broken .git is otherwise taken
  # for this repository, whose tag of the same name it then checks out and cleans (v1.0.5).
  export GIT_CEILING_DIRECTORIES="$PWD/target"
  mkdir -p target
  if [ ! -d "$core/.git" ]; then
    git clone --quiet https://github.com/BobWithHuman/withhuman-core.git "$core"
  fi
  # A checkout left from an earlier run (a cache) that cannot give this version is made again.
  if ! { git -C "$core" fetch --quiet --tags origin && git -C "$core" fetch --quiet origin "$ref" 2>/dev/null; \
         git -C "$core" checkout --quiet --force --detach "$ref"; }; then
    rm -rf "$core"
    git clone --quiet https://github.com/BobWithHuman/withhuman-core.git "$core"
    git -C "$core" checkout --quiet --force --detach "$ref"
  fi
  git -C "$core" clean --quiet -fdx -e target
  echo "engine: withhuman-core $ref ($(git -C "$core" rev-parse --short HEAD))" >&2
fi
if [ ! -f "$core/services/local/Cargo.toml" ]; then
  echo "$core has no services/local: withhuman-local is in withhuman-core from its personal profile on" >&2
  exit 1
fi
echo "$core"
