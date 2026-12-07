//! The personal app's first launch: one page of Langflow's settings drawn in 기록's frame
//! (`web/langflow`, withhuman/onboard): the Jev key, the agents' hooks, the engine; then the
//! engine and the hooks coming up. This side does what is pressed there and hands back how each
//! step went (`__whRecordView('onboard', ..)`).
//!
//! On a Mac with the native setup window (`native/setup`, [`native_setup`]) the first launch is
//! that window instead: the app's own window stays hidden, the same data goes to it as a JSON
//! line on its stdin each time it changes, and what it asks comes back as JSON lines on its
//! stdout, handled as the page's asks are.

use std::collections::HashMap;
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{ChildStdin, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use dioxus::prelude::*;
use serde_json::{Value, json};

use super::setup::grow_full;

use super::{AppState, Screen, Selection};
use crate::api::Backend;
use crate::hooks::{self, Agent, Scope};
use crate::own::Part;
use crate::settings::Change;

#[derive(Clone, PartialEq)]
enum Status {
    Idle,
    Busy,
    Ok(String),
    Err(String),
}

impl Status {
    fn json(&self) -> Value {
        match self {
            Status::Idle => json!({"state": "idle", "text": null}),
            Status::Busy => json!({"state": "busy", "text": null}),
            Status::Ok(t) => json!({"state": "ok", "text": t}),
            Status::Err(t) => json!({"state": "err", "text": t}),
        }
    }

    fn settled(&self) -> bool {
        matches!(self, Status::Ok(_) | Status::Err(_))
    }

    /// Set up and ready: every one settled and none failed. One that failed keeps the setup on
    /// its last step, its reason shown and 시작 to press again, not 준비 완료 over it (#141).
    fn all_ready<'a>(all: impl IntoIterator<Item = &'a Status> + Clone) -> bool {
        all.clone().into_iter().all(Status::settled)
            && !all.into_iter().any(|s| matches!(s, Status::Err(_)))
    }
}

/// The store a server's engine serves the viewer, as the setup form sends it.
fn store(m: &Value) -> Change {
    let text = |k: &str| m[k].as_str().unwrap_or_default().trim().to_owned();
    Change {
        neo4j_url: text("url"),
        database: text("database"),
        user: text("user"),
        password: Some(m["password"].as_str().unwrap_or_default().to_owned())
            .filter(|p| !p.is_empty()),
        demo: false,
    }
}

/// The native setup window's program: `WITHHUMAN_SETUP_BIN`, else `WithHumanSetup` beside the
/// app's own, else this checkout's build (`native/setup`). None off a Mac and in the admin app.
pub fn native_setup() -> Option<PathBuf> {
    if !cfg!(target_os = "macos")
        || cfg!(feature = "admin")
        || std::env::var_os("WITHHUMAN_WEB_SETUP").is_some()
    {
        return None;
    }
    if let Some(p) = std::env::var_os("WITHHUMAN_SETUP_BIN") {
        return Some(PathBuf::from(p)).filter(|p| p.is_file());
    }
    let beside = std::env::current_exe()
        .ok()
        .and_then(|e| e.parent().map(|d| d.join("WithHumanSetup")));
    let built = |kind: &str| {
        Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("native/setup/.build")
            .join(kind)
            .join("WithHumanSetup")
    };
    [beside, Some(built("release")), Some(built("debug"))]
        .into_iter()
        .flatten()
        .find(|p| p.is_file())
}

/// While the native window is up the app's own window, hidden, draws nothing: a hidden web view
/// takes no edits, and the app would wait on it. Cleared when the window fails and the page's
/// setup is shown instead.
pub static NATIVE_UP: GlobalSignal<bool> = Signal::global(|| native_setup().is_some());

/// Starts the native setup window: its stdin for the data, its stdout read into `asks` line by
/// line; when it ends, `{"do": "__exit", "ok": <exited cleanly>}`.
fn start_native(
    bin: &Path,
    asks: tokio::sync::mpsc::UnboundedSender<Value>,
) -> Option<Arc<Mutex<ChildStdin>>> {
    let mut child = Command::new(bin)
        // The window says what the app says: Korean or English.
        .env("WH_LANG", crate::lang::code())
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .ok()?;
    let stdin = child.stdin.take()?;
    let stdout = child.stdout.take()?;
    std::thread::spawn(move || {
        for line in BufReader::new(stdout).lines().map_while(Result::ok) {
            if let Ok(v) = serde_json::from_str::<Value>(&line) {
                let _ = asks.send(v);
            }
        }
        let ok = child.wait().map(|s| s.success()).unwrap_or(false);
        let _ = asks.send(json!({"do": "__exit", "ok": ok}));
    });
    Some(Arc::new(Mutex::new(stdin)))
}

/// Opens the app's main window on 기록.
fn open(mut state: AppState) {
    let window = dioxus::desktop::window();
    window.set_visible(true);
    window.set_focus();
    state.current.set(None);
    state.selected.set(Selection::None);
    state.reload += 1;
    // Most of the screen once set up, whatever window was kept before.
    grow_full();
    state.setup_ended.set(
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map_or(0, |d| d.as_millis() as i64),
    );
    state.screen.set(Screen::Work);
}

/// `inline`: drawn by 기록's frame (`web/langflow`, its `onboard` page), handed its data there.
#[component]
pub fn OnboardPage(#[props(default)] inline: bool) -> Element {
    let backend = use_context::<Arc<Backend>>();
    let mut state = use_context::<AppState>();
    let mut jev = use_signal(|| Status::Idle);
    let mut models = use_signal(Vec::<String>::new);
    let mut model = use_signal(|| crate::own::Config::load().shown_model());
    // The service the checked key is for; none checked: the one kept.
    let mut service = use_signal(|| None::<crate::own::Service>);
    let mut parts = use_signal(Vec::<(Part, bool)>::new);
    let mut python = use_signal(|| None::<PathBuf>);
    let mut hook = use_signal(HashMap::<Agent, Status>::new);
    let mut folders = use_signal(HashMap::<Agent, PathBuf>::new);
    let mut run = use_signal(|| Status::Idle);
    let mut server = use_signal(|| Status::Idle);
    let mut sessions = use_signal(|| None::<i64>);
    let mut done = use_signal(|| false);
    let kept_key = use_hook(|| crate::settings::jev_key().is_some());
    let found = use_hook(|| {
        Agent::ALL
            .into_iter()
            .map(|a| (a, a == Agent::Claude || a.found()))
            .collect::<Vec<_>>()
    });
    // What is asked, from the page or from the native window, handled in one place below.
    let (asks, inbox) = use_hook(|| {
        let (tx, rx) = tokio::sync::mpsc::unbounded_channel::<Value>();
        (tx, std::rc::Rc::new(std::cell::RefCell::new(Some(rx))))
    });
    let mut native = use_signal({
        let asks = asks.clone();
        move || {
            let stdin = native_setup()
                .filter(|_| inline)
                .and_then(|bin| start_native(&bin, asks));
            let window = dioxus::desktop::window();
            if stdin.is_some() {
                window.set_visible(false);
            } else if *NATIVE_UP.peek() {
                // It was meant to be up and could not start: the page's setup, in view.
                *NATIVE_UP.write() = false;
                window.set_visible(true);
            }
            stdin
        }
    });
    // The engine's parts every second, Python every few: it may be installed meanwhile.
    use_future(move || async move {
        let mut tick = 0u32;
        loop {
            parts.set(crate::own::health().await);
            if tick.is_multiple_of(3) && python.peek().is_none() {
                let at = tokio::task::spawn_blocking(hooks::python_found)
                    .await
                    .ok()
                    .flatten();
                python.set(at);
            }
            tick += 1;
            tokio::time::sleep(Duration::from_secs(1)).await;
        }
    });

    // The data both ways of drawing get: built from the signals, read wherever it is needed.
    let build = move || {
        let agents: Vec<Value> = found
            .iter()
            .map(|(a, here)| {
                let mut row = json!({
                    "kind": a.kind(), "name": a.name(), "found": here,
                    "per_folder": a.per_folder(), "per_profile": a.per_profile(),
                    "folder": folders().get(a).map(|f| f.display().to_string()),
                });
                let status = hook().get(a).cloned().unwrap_or(Status::Idle).json();
                if let (Some(row), Some(status)) = (row.as_object_mut(), status.as_object()) {
                    row.extend(status.clone());
                }
                row
            })
            .collect();
        let mut jev_json = jev().json();
        jev_json["models"] = json!(models());
        jev_json["service"] = json!(
            service()
                .unwrap_or_else(|| crate::own::Config::load().service)
                .as_str()
        );
        let mut server_json = server().json();
        server_json["sessions"] = json!(sessions());
        json!({
            // A developer's machine starts on the company's engine.
            "role": if crate::api::launch().developer { "developer" } else { "personal" },
            "python": python().map(|p| p.display().to_string()),
            "kept_key": kept_key,
            "jev": jev_json,
            "model": model(),
            "mode": crate::own::Config::load().mode.as_str(),
            // The local Jev's address kept before, if one is.
            "jev_url": crate::own::Config::load().jev_url,
            "parts": parts().iter().map(|(p, up)| json!({"name": p.name(), "up": up})).collect::<Vec<_>>(),
            "agents": agents,
            "run": run().json(),
            "server": server_json,
            "done": done(),
        })
        .to_string()
    };
    let data = use_memo(build.clone());
    use_effect(move || {
        let d = data();
        if native.peek().is_some() {
            return;
        }
        // In 기록's frame (`web/langflow`, withhuman/onboard), else the console page's.
        let set = if inline {
            "__whRecordView"
        } else {
            "__whConsoleSet"
        };
        document::eval(&format!(
            "requestAnimationFrame(() => window.{set} && window.{set}('onboard', {d}))"
        ));
    });

    // The native window's data, sent whenever it changed: not on the page's render, which a
    // hidden window's web view stops doing.
    use_future(move || {
        let build = build.clone();
        async move {
            let mut last = String::new();
            loop {
                if let Some(stdin) = native.peek().clone() {
                    let d = build();
                    if d != last {
                        if let Ok(mut w) = stdin.lock() {
                            let _ = writeln!(w, "{d}");
                            let _ = w.flush();
                        }
                        last = d;
                    }
                }
                tokio::time::sleep(Duration::from_millis(250)).await;
            }
        }
    });
    // The page's asks, into the same inbox.
    use_future(move || {
        let asks = asks.clone();
        async move {
            let mut eval = document::eval(
                "window.__whConsoleOn['onboard'] = (m) => dioxus.send(m); await new Promise(() => {});",
            );
            while let Ok(m) = eval.recv::<Value>().await {
                let _ = asks.send(m);
            }
        }
    });
    use_future(move || {
        let backend = backend.clone();
        let inbox = inbox.clone();
        async move {
            let Some(mut inbox) = inbox.borrow_mut().take() else {
                return;
            };
            while let Some(m) = inbox.recv().await {
                match m["do"].as_str() {
                    // The native window ended. Closed by hand before the end: the app quits
                    // with it. Failed: the page's own setup instead, in the app's window.
                    Some("__exit") => {
                        if *done.peek() {
                            continue;
                        }
                        if m["ok"].as_bool().unwrap_or(false) {
                            std::process::exit(0);
                        }
                        native.set(None);
                        *NATIVE_UP.write() = false;
                        dioxus::desktop::window().set_visible(true);
                    }
                    // A folder the native window picked for an agent.
                    Some("folder") => {
                        if let (Some(agent), Some(path)) = (
                            m["agent"].as_str().and_then(Agent::from_kind),
                            m["path"].as_str(),
                        ) {
                            // An empty path takes the folder away (Claude Code back to every folder).
                            if path.is_empty() {
                                folders.write().remove(&agent);
                            } else {
                                folders.write().insert(agent, PathBuf::from(path));
                            }
                        }
                    }
                    // The page fills the window: its bare top moves the window and zooms it.
                    Some("drag") => dioxus::desktop::window().drag(),
                    Some("zoom") => {
                        let window = dioxus::desktop::window();
                        window.set_maximized(!window.is_maximized());
                    }
                    Some("check_jev") => {
                        let key = m["key"].as_str().unwrap_or_default().to_owned();
                        // A local Jev's address: it answers is enough; the model stays.
                        let url = m["url"]
                            .as_str()
                            .filter(|u| !u.trim().is_empty())
                            .map(str::to_owned);
                        let backend = backend.clone();
                        jev.set(Status::Busy);
                        spawn(async move {
                            if let Some(url) = url {
                                if let Err(e) = backend.check_jev("", Some(&url)).await {
                                    jev.set(Status::Err(e));
                                    return;
                                }
                                // Its own models, so one it serves is asked (none listed: the
                                // model stays).
                                let found =
                                    backend.local_jev_models(&url).await.unwrap_or_default();
                                if !found.is_empty() && !found.contains(&model.peek()) {
                                    model.set(found[0].clone());
                                }
                                jev.set(Status::Ok(if found.is_empty() {
                                    "연결됨".into()
                                } else {
                                    format!("모델 {}", found.len())
                                }));
                                service.set(Some(crate::own::Service::Jev));
                                models.set(found);
                                return;
                            }
                            match backend.check_jev(&key, None).await {
                                Ok(found_service) => {
                                    let found = backend.jev_models(found_service).await;
                                    if !found.contains(&model.peek()) {
                                        model.set(found[0].clone());
                                    }
                                    jev.set(Status::Ok(
                                        if found_service == crate::own::Service::JevStyle {
                                            "JevStyle".into()
                                        } else {
                                            format!("모델 {}", found.len())
                                        },
                                    ));
                                    service.set(Some(found_service));
                                    models.set(found);
                                }
                                Err(e) => jev.set(Status::Err(e)),
                            }
                        });
                    }
                    Some("model") => {
                        if let Some(m) = m["model"].as_str() {
                            model.set(m.to_owned());
                        }
                    }
                    Some("pick") => {
                        let Some(agent) = m["agent"].as_str().and_then(Agent::from_kind) else {
                            continue;
                        };
                        spawn(async move {
                            if let Some(f) = rfd::AsyncFileDialog::new().pick_folder().await {
                                folders.write().insert(agent, f.path().to_path_buf());
                            }
                        });
                    }
                    Some("python") => hooks::get_python(),
                    Some("start") => {
                        let on = m["jev"].as_bool().unwrap_or(false);
                        let key = m["key"].as_str().unwrap_or_default().to_owned();
                        // Empty: Jev's own service, with the key.
                        let url = m["url"].as_str().unwrap_or_default().trim().to_owned();
                        let mode = crate::own::Mode::named(m["mode"].as_str().unwrap_or_default());
                        let chosen: Vec<Agent> = m["agents"]
                            .as_array()
                            .into_iter()
                            .flatten()
                            .filter_map(|k| k.as_str().and_then(Agent::from_kind))
                            .collect();
                        let backend = backend.clone();
                        run.set(Status::Busy);
                        hook.set(chosen.iter().map(|a| (*a, Status::Idle)).collect());
                        done.set(false);
                        spawn(async move {
                            // The engine starts for real even in a rehearsal: it is the app's
                            // own, touches no agent's settings, and the record and the try need
                            // it. Only the hooks below are rehearsed (`hooks::rehearsal`).
                            let change = match backend
                                .start_own(
                                    &key,
                                    &model.peek(),
                                    on,
                                    mode,
                                    Some(&url),
                                    service.peek().filter(|_| !key.trim().is_empty()),
                                )
                                .await
                            {
                                Ok(c) => Some(c),
                                Err(e) => {
                                    run.set(Status::Err(e));
                                    return;
                                }
                            };
                            run.set(Status::Ok("실행 중".into()));
                            let server = crate::own::collector_url();
                            let mut installed = Vec::new();
                            for agent in chosen {
                                hook.write().insert(agent, Status::Busy);
                                let at = server.clone();
                                let folder = folders.peek().get(&agent).cloned();
                                let into = folder.clone();
                                let result = tokio::task::spawn_blocking(move || {
                                    if agent == Agent::Claude {
                                        // Every folder, or the one folder picked for it.
                                        match into.as_deref() {
                                            Some(f) => hooks::run(
                                                Scope::Folder,
                                                Some(f),
                                                &at,
                                                None,
                                                false,
                                                true,
                                            ),
                                            None => hooks::run(
                                                Scope::Everywhere,
                                                None,
                                                &at,
                                                None,
                                                false,
                                                true,
                                            ),
                                        }
                                    } else {
                                        hooks::run_agent(agent, into.as_deref(), &at, None, false)
                                    }
                                })
                                .await
                                .map_err(|e| e.to_string())
                                .and_then(|r| r);
                                let status = match result {
                                    Ok(done) => {
                                        if let Some(f) = folder.filter(|_| {
                                            agent.per_folder() || agent == Agent::Claude
                                        }) {
                                            installed.push(f.display().to_string());
                                        }
                                        // Codex's hooks in but not run yet say so.
                                        match done
                                            .trust
                                            .and_then(crate::codex::Trust::after_install)
                                        {
                                            Some((true, text)) => Status::Ok(text.into()),
                                            Some((false, text)) => Status::Err(text.into()),
                                            None => Status::Ok("설치됨".into()),
                                        }
                                    }
                                    Err(e) => Status::Err(e),
                                };
                                hook.write().insert(agent, status);
                            }
                            {
                                let mut prefs = state.prefs.write();
                                for f in installed {
                                    if !prefs.hook_folders.contains(&f) {
                                        prefs.hook_folders.push(f);
                                    }
                                }
                            }
                            match change.map(|c| backend.finish_own(c)) {
                                None => done.set(Status::all_ready(hook.peek().values())),
                                Some(Ok(next)) => {
                                    state.public.set(next);
                                    done.set(Status::all_ready(hook.peek().values()));
                                }
                                Some(Err(e)) => run.set(Status::Err(e)),
                            }
                        });
                    }
                    // The engine's logs, when a part of the setup failed.
                    Some("logs") => {
                        let _ = std::process::Command::new(if cfg!(windows) {
                            "explorer"
                        } else {
                            "open"
                        })
                        .arg(crate::own::logs())
                        .spawn();
                    }
                    Some("open") => {
                        let try_it = m["try"].as_bool().unwrap_or(false);
                        open(state);
                        if try_it {
                            spawn(async move {
                                let _ = crate::trial::run(&crate::own::collector_url()).await;
                                state.reload += 1;
                            });
                        }
                    }
                    Some("server_test") => {
                        let change = store(&m);
                        let backend = backend.clone();
                        server.set(Status::Busy);
                        spawn(async move {
                            match backend.test(change).await {
                                Ok(probe) => {
                                    sessions.set(Some(probe.sessions));
                                    server.set(Status::Ok(format!("세션 {}", probe.sessions)));
                                }
                                Err(e) => server.set(Status::Err(e)),
                            }
                        });
                    }
                    Some("server_save") => {
                        let change = store(&m);
                        let engine = m["engine"].as_str().unwrap_or_default().trim().to_owned();
                        let key = m["key"].as_str().unwrap_or_default().trim().to_owned();
                        let backend = backend.clone();
                        server.set(Status::Busy);
                        spawn(async move {
                            if !engine.is_empty() {
                                if let Ok(next) = backend.save_admin(&engine, None) {
                                    state.public.set(next);
                                }
                                let at = engine.clone();
                                let installed = tokio::task::spawn_blocking(move || {
                                    hooks::run(
                                        Scope::Everywhere,
                                        None,
                                        &at,
                                        Some(&key),
                                        false,
                                        false,
                                    )
                                })
                                .await
                                .map_err(|e| e.to_string())
                                .and_then(|r| r);
                                if let Err(e) = installed {
                                    server.set(Status::Err(e));
                                    return;
                                }
                            }
                            match backend.save_server(change) {
                                Ok(next) => {
                                    state.public.set(next);
                                    open(state);
                                }
                                Err(e) => server.set(Status::Err(e)),
                            }
                        });
                    }
                    _ => {}
                }
            }
        }
    });

    // In 기록's frame: the frame draws it, nothing here.
    if inline {
        return rsx! {};
    }
    rsx! {
        div { class: "onboard",
            super::TitleBar { overlay: true }
            div { id: "wh-console-onboard", class: "wh-console" }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::Status;

    #[test]
    fn a_failed_agent_keeps_the_setup_from_being_ready() {
        let ok = Status::Ok("설치됨".into());
        let err = Status::Err("the openclaw command is not on PATH".into());
        assert!(Status::all_ready([&ok, &ok]));
        assert!(!Status::all_ready([&ok, &err]));
        assert!(!Status::all_ready([&err]));
        assert!(!Status::all_ready([&ok, &Status::Busy]));
    }
}
