// The first launch's window, as the Mac's own setup windows are made: the steps in a sidebar,
// each step a grouped form of the system's own controls, 뒤로 / 계속 at the foot. No pictures of
// its own: an agent shows its app's icon when the app is on this Mac.

import AppKit
import SwiftUI

struct SetupView: View {
    @Environment(Setup.self) var s

    var body: some View {
        NavigationSplitView {
            Sidebar()
                .navigationSplitViewColumnWidth(min: 170, ideal: 170, max: 170)
                .toolbar(removing: .sidebarToggle)
        } detail: {
            VStack(spacing: 0) {
                Group {
                    switch s.step {
                    case .welcome, .jev: JevStep()
                    case .agents: AgentsStep()
                    case .mode: ModeStep()
                    case .install: InstallStep()
                    }
                }
                .formStyle(.grouped)
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
                Divider()
                Foot()
            }
            .navigationTitle(s.step.title)
        }
        .frame(width: 720, height: 500)
    }
}

extension Step {
    var title: String {
        switch self {
        case .welcome, .jev: "Jev"
        case .agents: T("에이전트", "Agents")
        case .mode: T("동작", "Mode")
        case .install: T("설치", "Install")
        }
    }
    var symbol: String {
        switch self {
        case .welcome, .jev: "key"
        case .agents: "person.2"
        case .mode: "slider.horizontal.3"
        case .install: "arrow.down.circle"
        }
    }
}

struct Sidebar: View {
    @Environment(Setup.self) var s
    var body: some View {
        List {
            ForEach([Step.jev, .agents, .mode, .install], id: \.self) { step in
                let past = step < s.step && !s.started
                HStack {
                    Label(step.title, systemImage: step.symbol)
                    Spacer()
                    if step < s.step || (step == .install && s.done) {
                        Image(systemName: "checkmark").font(.system(size: 11, weight: .semibold)).foregroundStyle(.secondary)
                    }
                }
                .foregroundStyle(step > s.step ? .tertiary : .primary)
                .listRowBackground(step == s.step ? RoundedRectangle(cornerRadius: 6).fill(.quaternary) : nil)
                .contentShape(.rect)
                .onTapGesture { if past { s.go(step) } }
            }
        }
        .listStyle(.sidebar)
    }
}

/// A part's or a hook's state as the Installer shows one: waiting, a spinner, done, failed.
struct StateMark: View {
    let phase: Phase
    var text: String? = nil
    var body: some View {
        switch phase {
        case .idle: Text(T("대기", "Waiting")).foregroundStyle(.tertiary)
        case .busy: ProgressView().controlSize(.small)
        case .ok: Image(systemName: "checkmark.circle.fill").foregroundStyle(.green)
        case .err:
            HStack(spacing: 6) {
                if let text { Text(text).font(.system(.caption, design: .monospaced)).foregroundStyle(.secondary).lineLimit(1) }
                Image(systemName: "xmark.octagon.fill").foregroundStyle(.red)
            }
        }
    }
}

// --- Jev ---

struct JevStep: View {
    @Environment(Setup.self) var s
    @FocusState private var focused: Bool
    var body: some View {
        @Bindable var s = s
        // The answer shown is the last check's, for what is in the field now.
        let shown = s.jevReady || s.jev != .ok
        Form {
            Section {
                Picker(T("연결", "Connection"), selection: $s.source) {
                    ForEach(JevSource.allCases) { Text($0.label).tag($0) }
                }
                .pickerStyle(.segmented)
                .disabled(s.jev == .busy)
                if s.source == .local {
                    LabeledContent(T("주소", "Address")) {
                        HStack(spacing: 8) {
                            TextField("", text: $s.url, prompt: Text("http://127.0.0.1:8000"))
                                .textFieldStyle(.roundedBorder)
                                .font(.system(.body, design: .monospaced))
                                .focused($focused)
                                .onSubmit { s.checkKey() }
                                .frame(width: 250)
                            Button(T("확인", "Check")) { s.checkKey() }
                                .disabled(!localJevOk(s.url) || s.jev == .busy)
                        }
                    }
                } else {
                    LabeledContent(T("API 키", "API key")) {
                        HStack(spacing: 8) {
                            SecureField("", text: $s.key, prompt: Text(s.keptKey ? T("저장된 키", "Saved key") : "jev_…"))
                                .textFieldStyle(.roundedBorder)
                                .font(.system(.body, design: .monospaced))
                                .focused($focused)
                                .onSubmit { s.checkKey() }
                                .onChange(of: s.key) { if s.jev != .busy { s.jev = .idle } }
                                .frame(width: 250)
                            Button(T("확인", "Check")) { s.checkKey() }
                                .disabled(s.key.isEmpty || s.jev == .busy)
                        }
                    }
                }
                LabeledContent(T("상태", "Status")) {
                    switch s.jev {
                    case .busy: ProgressView().controlSize(.small)
                    case .ok where shown: Label(s.jevText ?? T("확인됨", "Checked"), systemImage: "checkmark.circle.fill").foregroundStyle(.green)
                    case .err: Label(s.jevText ?? T("실패", "Failed"), systemImage: "xmark.octagon.fill").foregroundStyle(.red).lineLimit(1)
                    default: Text(s.keptKey && s.source == .api ? T("저장됨", "Saved") : "–").foregroundStyle(.secondary)
                    }
                }
                if s.source == .api {
                    Picker(T("모델", "Model"), selection: Binding(get: { s.model }, set: { s.pickModel($0) })) {
                        ForEach(s.models.isEmpty ? [s.model] : s.models, id: \.self) { Text($0).tag($0) }
                    }
                    .disabled(s.models.count < 2)
                }
            } footer: {
                if s.source == .api {
                    HStack(spacing: 4) {
                        Text(T("키 발급:", "Get a key:"))
                        if s.service == "jevstyle" {
                            Link("api.jevstyle.com", destination: URL(string: "https://api.jevstyle.com")!)
                        } else {
                            Link("api.typesafe.ai", destination: URL(string: "https://api.typesafe.ai")!)
                        }
                    }
                    .font(.caption)
                    .foregroundStyle(.secondary)
                }
            }
        }
        .onChange(of: s.url) { if s.jev != .busy { s.jev = .idle } }
        .onAppear { focused = true }
    }
}

// --- agents ---

struct AgentsStep: View {
    @Environment(Setup.self) var s
    @State private var showMissing = ProcessInfo.processInfo.environment["WH_MISSING"] != nil
    var body: some View {
        let found = s.agents.filter(\.found)
        let missing = s.agents.filter { !$0.found }
        Form {
            Section(T("이 Mac", "This Mac")) {
                if found.isEmpty { Text(T("없음", "None")).foregroundStyle(.secondary) }
                ForEach(found) { a in AgentRow(a: a) }
            }
            if !missing.isEmpty {
                Section {
                    DisclosureGroup(T("설치되지 않음 \(missing.count)", "Not installed \(missing.count)"), isExpanded: $showMissing) {
                        ForEach(missing) { a in
                            HStack(spacing: 10) {
                                AgentMark(kind: a.kind, found: false)
                                Text(a.name).foregroundStyle(.secondary)
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                        }
                    }
                }
            }
            if s.python == nil && !s.chosen.isEmpty {
                Section {
                    LabeledContent {
                        Button(T("설치…", "Install…")) { s.send(["do": "python"]) }
                    } label: {
                        Label(T("Python 3.8 이상", "Python 3.8 or later"), systemImage: "exclamationmark.triangle.fill").foregroundStyle(.orange)
                    }
                }
            }
        }
    }
}

struct AgentRow: View {
    @Environment(Setup.self) var s
    let a: Agent
    var body: some View {
        HStack(spacing: 10) {
            AgentMark(kind: a.kind, found: true)
            VStack(alignment: .leading, spacing: 1) {
                Text(a.name)
                Text(a.folder ?? (a.perProfile ? T("프로필", "Profile") : T("모든 폴더", "All folders")))
                    .font(.system(.caption, design: a.folder != nil ? .monospaced : .default))
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
                    .truncationMode(.head)
            }
            Spacer()
            // Every folder, or one folder picked for it (Claude Code and the per-folder agents).
            if a.eitherWay {
                Button(a.folder == nil ? T("폴더 지정…", "One folder…") : T("모든 폴더", "All folders")) {
                    if a.folder == nil { s.pickFolder(a.kind) } else { s.clearFolder(a.kind) }
                }
                .controlSize(.small)
                .disabled(s.started)
            }
            Toggle("", isOn: Binding(
                get: { a.usable && s.picked.contains(a.kind) },
                set: { on in if on { s.picked.insert(a.kind) } else { s.picked.remove(a.kind) } }
            ))
            .toggleStyle(.switch)
            .labelsHidden()
            .controlSize(.small)
            .disabled(!a.usable || s.started)
        }
        .padding(.vertical, 2)
    }
}

struct AgentMark: View {
    let kind: String
    let found: Bool
    var body: some View {
        if let img = appIcon(kind) {
            // The agent's app on this Mac: its own icon, as Finder shows it.
            Image(nsImage: img).resizable().interpolation(.high).frame(width: 26, height: 26)
        } else if let (png, glyph) = AGENT_ICONS[kind], let data = Data(base64Encoded: png), let img = NSImage(data: data) {
            // The maker's icon, as a tile the size an app icon's body is in the 26 pt frame.
            let tile = RoundedRectangle(cornerRadius: 5, style: .continuous)
            Image(nsImage: img).resizable().interpolation(.high).scaledToFit()
                .padding(glyph ? 3 : 0)
                .frame(width: 22, height: 22)
                .background(glyph ? Color.white : .clear, in: tile)
                .clipShape(tile)
                .overlay(tile.strokeBorder(.black.opacity(0.1), lineWidth: 0.5))
                .opacity(found ? 1 : 0.55)
                .frame(width: 26, height: 26)
        } else {
            Image(systemName: "app.dashed")
                .font(.system(size: 15))
                .foregroundStyle(.secondary)
                .frame(width: 26, height: 26)
        }
    }
}

// --- mode ---

struct ModeStep: View {
    @Environment(Setup.self) var s
    var body: some View {
        @Bindable var s = s
        Form {
            Section {
                Picker("", selection: $s.mode) {
                    ForEach(Mode.allCases) { m in
                        VStack(alignment: .leading, spacing: 2) {
                            Text(m.label)
                            Text(m.sub).font(.caption).foregroundStyle(.secondary)
                        }
                        .padding(.vertical, 3)
                        .tag(m)
                    }
                }
                .pickerStyle(.radioGroup)
                .labelsHidden()
                .disabled(s.started)
            } footer: {
                Text(T("설정에서 바꿀 수 있음", "Can be changed in Settings")).font(.caption).foregroundStyle(.secondary)
            }
        }
    }
}

// --- install ---

struct InstallStep: View {
    @Environment(Setup.self) var s
    var body: some View {
        Form {
            Section {
                LabeledContent(T("엔진", "Engine")) {
                    StateMark(phase: s.run == .err ? .err : s.run == .idle ? .idle : s.parts.allSatisfy(\.up) && s.run == .ok ? .ok : .busy, text: s.runText)
                }
            }
            Section(T("훅", "Hooks")) {
                ForEach(s.chosen) { a in
                    LabeledContent {
                        StateMark(phase: a.phase, text: a.text)
                    } label: {
                        HStack(spacing: 10) {
                            AgentMark(kind: a.kind, found: true)
                            Text(a.name)
                        }
                    }
                }
            }
            Section {
                LabeledContent(T("동작", "Mode"), value: s.mode.label)
                LabeledContent(T("Jev 모델", "Jev model"), value: s.model)
            }
        }
    }
}

// --- the foot ---

struct Foot: View {
    @Environment(Setup.self) var s
    var body: some View {
        HStack {
            if s.step == .install && s.done {
                Button(T("체험 실행", "Try it")) { s.open(trying: true) }
            } else if s.step > .jev && !(s.step == .install && !s.failed) {
                Button(T("뒤로", "Back")) { s.go(Step(rawValue: s.step.rawValue - 1)!) }
                    .keyboardShortcut(.cancelAction)
            }
            Spacer()
            primary
                .buttonStyle(.borderedProminent)
                .keyboardShortcut(.defaultAction)
        }
        .controlSize(.large)
        .padding(.horizontal, 20)
        .padding(.vertical, 14)
    }

    @ViewBuilder var primary: some View {
        switch s.step {
        case .welcome, .jev:
            Button(T("계속", "Continue")) { s.go(.agents) }.disabled(!s.jevReady)
        case .agents:
            Button(T("계속", "Continue")) { s.go(.mode) }.disabled(s.chosen.isEmpty || s.python == nil)
        case .mode:
            Button(T("설치", "Install")) { s.go(.install); s.start() }
        case .install:
            if s.done { Button(T("기록 열기", "Open the record")) { s.open(trying: false) } }
            else if s.failed { Button(T("다시 시도", "Try again")) { s.start() } }
            else { Button(T("설치 중…", "Installing…")) {}.disabled(true) }
        }
    }
}
