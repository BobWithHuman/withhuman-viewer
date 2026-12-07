# native/setup

The personal app's first launch as a native macOS window (SwiftUI, macOS 26+): the steps in a
sidebar (Jev, 에이전트, 동작, 설치), each a grouped form of the system's own controls,
뒤로 / 계속 at the foot.

- Started by the app (`src/ui/onboard.rs`, `native_setup`) on its first launch; the app's own
  window stays hidden until it is done. The app writes `views.onboard` (the same JSON the web
  setup gets) as one line on stdin each time it changes; this window writes what is pressed as
  JSON lines on stdout: `check_jev {key}` or `check_jev {url}` (a local Jev), `model {model}`, `folder {agent, path}`, `python`,
  `start {jev, key, url, model, mode, agents}` (`url` empty: Jev API with the key), `open {try}`. Closed by hand, the app quits; failed to
  start (an older macOS), the app shows its web setup instead.
- `swift build` → `.build/debug/WithHumanSetup --demo` runs it alone with made-up answers (any key
  starting `jev_` passes). For screenshots: `WH_STEP=agents|mode|install`, `WH_KEY=jev_…`, `WH_URL=http://127.0.0.1:8000` (로컬 Jev),
  `WH_THEME=light|dark` in the environment; `WH_AUTO=1` presses each 계속 itself once it can, for running the whole setup through the app untouched.
- Packaged universal beside the app by `scripts/package-personal-mac.sh`.
- No pictures of its own. An agent shows its app's icon when the app is on this Mac, else its maker's icon (`AgentIcons.swift`, 128 px PNGs from each maker's site, inline so no resource bundle ships). `WH_MISSING=1` opens 설치되지 않음 for screenshots.
