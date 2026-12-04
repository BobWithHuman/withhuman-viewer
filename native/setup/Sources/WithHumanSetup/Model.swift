// What the first launch knows and asks, as the app's onboarding page has it (src/ui/onboard.rs,
// `views.onboard`): the Jev key and its check, the agents found on this Mac, the engine's parts
// coming up, each hook going in. In `--demo` the answers are played out here; otherwise they
// come from the app as JSON lines on stdin and the asks go out as JSON lines on stdout.

import AppKit
import Foundation
import Observation

enum Phase: String, Codable { case idle, busy, ok, err }

struct Agent: Identifiable, Equatable {
    let kind: String
    let name: String
    var found: Bool
    var perFolder: Bool
    var perProfile = false
    var folder: String?
    var phase: Phase = .idle
    var text: String?
    var id: String { kind }
    /// Every folder until one is picked (Claude Code and the agents set up per folder).
    var usable: Bool { found }
    /// It can go in one folder or in every folder.
    var eitherWay: Bool { kind == "claude" || perFolder }
}

enum Mode: String, CaseIterable, Identifiable {
    case enforce, shadow, record
    var id: String { rawValue }
    var label: String { ["enforce": T("막기", "Block"), "shadow": T("지켜보기", "Watch"), "record": T("기록만", "Record only")][rawValue]! }
    var sub: String { ["enforce": T("시키지 않은 호출 차단", "Stop calls you didn't ask for"), "shadow": T("판정해서 기록, 차단 없음", "Judge and record, never block"), "record": T("판정 없이 기록", "Record without judging")][rawValue]! }
    var symbol: String { ["enforce": "hand.raised.fill", "shadow": "eye.fill", "record": "tray.full.fill"][rawValue]! }
}

enum Step: Int, CaseIterable, Comparable {
    case welcome, jev, agents, mode, install
    static func < (a: Step, b: Step) -> Bool { a.rawValue < b.rawValue }
}

@MainActor @Observable
final class Setup {
    var step: Step = .jev
    var forward = true

    var key = ""
    var keptKey = false
    var jev: Phase = .idle
    var jevText: String?
    var models: [String] = []
    var model = "jev-1.14.0"

    var agents: [Agent] = []
    var picked: Set<String> = []
    var python: String? = "/opt/homebrew/bin/python3"
    var mode: Mode = .shadow

    var parts: [(name: String, up: Bool)] = ["PostgreSQL", "Decision", "Generator", "Collector"].map { ($0, false) }
    var run: Phase = .idle
    var runText: String?
    var done = false

    let demo: Bool
    init(demo: Bool) {
        self.demo = demo
        if demo {
            agents = [
                Agent(kind: "claude", name: "Claude Code", found: true, perFolder: false),
                Agent(kind: "codex", name: "Codex", found: true, perFolder: true, folder: "~/work/shop"),
                Agent(kind: "cursor", name: "Cursor", found: true, perFolder: true),
                Agent(kind: "openclaw", name: "OpenClaw", found: true, perFolder: false, perProfile: true),
                Agent(kind: "copilot", name: "Copilot", found: false, perFolder: true),
                Agent(kind: "antigravity", name: "Antigravity", found: false, perFolder: true),
                Agent(kind: "gemini", name: "Gemini CLI", found: false, perFolder: false),
                Agent(kind: "hermes", name: "Hermes", found: false, perFolder: false, perProfile: true),
            ]
            picked = Set(agents.filter(\.usable).map(\.kind))
        }
    }

    var jevReady: Bool { jev == .ok || (keptKey && key.isEmpty) }
    var chosen: [Agent] { agents.filter { $0.usable && picked.contains($0.kind) } }
    var started: Bool { run != .idle || done }
    var failed: Bool { run == .err || agents.contains { $0.phase == .err } }

    func go(_ to: Step) {
        forward = to > step
        step = to
    }

    // --- asks ---

    func send(_ m: [String: Any]) {
        guard !demo else { return play(m) }
        if let d = try? JSONSerialization.data(withJSONObject: m), let s = String(data: d, encoding: .utf8) {
            print(s)
            fflush(stdout)
        }
    }

    func checkKey() {
        guard !key.isEmpty, jev != .busy else { return }
        jev = .busy
        send(["do": "check_jev", "key": key])
    }

    /// The folder an agent's hook goes in, picked here; the app is told the full path.
    func pickFolder(_ kind: String) {
        let panel = NSOpenPanel()
        panel.canChooseDirectories = true
        panel.canChooseFiles = false
        panel.prompt = T("선택", "Choose")
        guard panel.runModal() == .OK, let url = panel.url else { return }
        set(kind) { $0.folder = url.path.replacingOccurrences(of: NSHomeDirectory(), with: "~") }
        picked.insert(kind)
        send(["do": "folder", "agent": kind, "path": url.path])
    }

    /// Back to every folder: the folder picked for an agent taken away (Claude Code).
    func clearFolder(_ kind: String) {
        set(kind) { $0.folder = nil }
        send(["do": "folder", "agent": kind, "path": ""])
    }

    func pickModel(_ m: String) {
        model = m
        send(["do": "model", "model": m])
    }

    func toggle(_ a: Agent) {
        guard a.usable else { return pickFolder(a.kind) }
        if picked.contains(a.kind) { picked.remove(a.kind) } else { picked.insert(a.kind) }
    }

    func start() {
        run = .busy
        send(["do": "start", "jev": true, "key": key, "model": model, "mode": mode.rawValue, "agents": chosen.map(\.kind)])
    }

    /// Into the app: it opens its window; this one is done.
    func open(trying: Bool) {
        send(["do": "open", "try": trying])
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { NSApp.terminate(nil) }
    }

    // --- the app's data (`views.onboard`), a JSON line each time it changes ---

    private var seeded = false

    func listen() {
        guard !demo else { return }
        if ProcessInfo.processInfo.environment["WH_AUTO"] == "1" {
            Task { @MainActor in
                while true {
                    try? await Task.sleep(for: .milliseconds(500))
                    self.auto()
                }
            }
        }
        Thread.detachNewThread {
            while let line = readLine() {
                Task { @MainActor in
                    guard let d = line.data(using: .utf8), let v = try? JSONSerialization.jsonObject(with: d) as? [String: Any] else { return }
                    self.apply(v)
                }
            }
            Task { @MainActor in NSApp.terminate(nil) }
        }
    }

    /// `WH_AUTO=1` (trying the whole setup without pressing): each step goes on by itself once it
    /// can, the way its 계속 would, and the end opens the app. A second apart, for screenshots.
    private var autoAt = Date.distantPast
    func auto() {
        guard ProcessInfo.processInfo.environment["WH_AUTO"] == "1", Date().timeIntervalSince(autoAt) > 1.5 else { return }
        switch step {
        case .welcome, .jev where jevReady: autoAt = Date(); go(.agents)
        case .agents where !chosen.isEmpty && python != nil: autoAt = Date(); go(.mode)
        case .mode: autoAt = Date(); go(.install); start()
        case .install where done: autoAt = Date(); open(trying: false)
        default: break
        }
    }

    func apply(_ v: [String: Any]) {
        defer { auto() }
        func status(_ any: Any?) -> (Phase, String?) {
            let o = any as? [String: Any]
            return (Phase(rawValue: o?["state"] as? String ?? "idle") ?? .idle, o?["text"] as? String)
        }
        python = v["python"] as? String
        keptKey = v["kept_key"] as? Bool ?? false
        let (j, jt) = status(v["jev"])
        jev = j
        jevText = jt
        models = (v["jev"] as? [String: Any])?["models"] as? [String] ?? []
        if let m = v["model"] as? String { model = m }
        if let p = v["parts"] as? [[String: Any]] { parts = p.map { ($0["name"] as? String ?? "", $0["up"] as? Bool ?? false) } }
        (run, runText) = status(v["run"])
        done = v["done"] as? Bool ?? false
        let rows = (v["agents"] as? [[String: Any]] ?? []).map { o -> Agent in
            let (ph, tx) = status(o)
            var a = Agent(kind: o["kind"] as? String ?? "", name: o["name"] as? String ?? "", found: o["found"] as? Bool ?? false,
                          perFolder: o["per_folder"] as? Bool ?? false, perProfile: o["per_profile"] as? Bool ?? false)
            a.folder = (o["folder"] as? String)?.replacingOccurrences(of: NSHomeDirectory(), with: "~")
            a.phase = ph
            a.text = tx
            return a
        }
        if !rows.isEmpty {
            agents = rows
            if !seeded {
                seeded = true
                picked = Set(rows.filter(\.usable).map(\.kind))
                if let m = v["mode"] as? String, let mode = Mode(rawValue: m) { self.mode = mode }
            }
        }
    }

    func set(_ kind: String, _ f: (inout Agent) -> Void) {
        if let i = agents.firstIndex(where: { $0.kind == kind }) { f(&agents[i]) }
    }

    // --- the demo's answers, as the app gives them ---

    private func play(_ m: [String: Any]) {
        Task { @MainActor in
            switch m["do"] as? String {
            case "check_jev":
                try? await Task.sleep(for: .milliseconds(1100))
                if key.hasPrefix("jev_") {
                    models = ["jev-1.14.0", "jev-1.13.2", "jev-latest"]
                    jev = .ok
                    jevText = T("모델 \(models.count)", "\(models.count) models")
                } else {
                    jev = .err
                    jevText = "401 Unauthorized"
                }
            case "start":
                for i in parts.indices {
                    try? await Task.sleep(for: .milliseconds(600))
                    parts[i].up = true
                }
                run = .ok
                for a in chosen {
                    set(a.kind) { $0.phase = .busy }
                    try? await Task.sleep(for: .milliseconds(750))
                    set(a.kind) { $0.phase = .ok }
                }
                try? await Task.sleep(for: .milliseconds(300))
                done = true
            default: break
            }
        }
    }
}

/// An agent's own app icon, when its app is on this Mac.
@MainActor
func appIcon(_ kind: String) -> NSImage? {
    let apps = ["claude": ["Claude"], "codex": ["Codex", "ChatGPT"], "cursor": ["Cursor"], "copilot": ["Visual Studio Code"], "openclaw": ["OpenClaw"], "antigravity": ["Antigravity"]]
    for name in apps[kind] ?? [] {
        let path = "/Applications/\(name).app"
        if FileManager.default.fileExists(atPath: path) { return NSWorkspace.shared.icon(forFile: path) }
    }
    return nil
}
