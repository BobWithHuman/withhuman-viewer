// WithHuman's first launch as a Mac window of its own. `--demo` plays the app's answers here.
// For screenshots, from the environment: WH_STEP=jev|agents|mode|install opens on a step,
// WH_KEY=jev_… fills a checked key, WH_THEME=light|dark sets the appearance.

import AppKit
import SwiftUI

@main
struct WithHumanSetupApp: App {
    @NSApplicationDelegateAdaptor(Delegate.self) var delegate
    @State private var setup: Setup = {
        let env = ProcessInfo.processInfo.environment
        func arg(_ name: String) -> String? { env[name] }
        let s = Setup(demo: CommandLine.arguments.contains("--demo"))
        if let k = arg("WH_KEY") {
            s.key = k
            s.jev = .ok
            s.jevText = "모델 3"
            s.models = ["jev-1.14.0", "jev-1.13.2", "jev-latest"]
        }
        s.listen()
        if let name = arg("WH_STEP"), let step = ["jev": Step.jev, "agents": .agents, "mode": .mode, "install": .install][name] {
            s.step = step
            if step == .install { s.start() }
        }
        return s
    }()

    var body: some Scene {
        Window("WithHuman", id: "setup") {
            SetupView()
                .environment(setup)
        }
        .windowResizability(.contentSize)
        .windowToolbarStyle(.unified)
        .defaultPosition(.center)
    }
}

final class Delegate: NSObject, NSApplicationDelegate {
    func applicationDidFinishLaunching(_ n: Notification) {
        // From the app: no Dock icon of its own (the app's is there); on its own: a regular app.
        NSApp.setActivationPolicy(CommandLine.arguments.contains("--demo") ? .regular : .accessory)
        NSApp.activate(ignoringOtherApps: true)
        if let t = ProcessInfo.processInfo.environment["WH_THEME"] {
            NSApp.appearance = NSAppearance(named: t == "dark" ? .darkAqua : .aqua)
        }
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ app: NSApplication) -> Bool { true }
}
