//! The personal app's own engine on this machine, with no Docker: withhuman-core's
//! `withhuman-local`, shipped beside the app's binary, which runs Decision, Generator and
//! Collector in one process on a PostgreSQL it installs in the engine's folder. What it runs as
//! (records but stops nothing, no Redis, no gateway, no key) is the engine's `personal` profile;
//! the app only starts it and hands it its secrets. The app's binary does that
//! (`withhuman-viewer --engine`), started by launchd at login on a Mac so the record goes on with
//! the app closed; elsewhere the app starts it when it opens. The Jev key and the passwords are
//! kept in the keychain, the Jev model in `engine.json`.

use std::fs;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::Duration;

use serde::{Deserialize, Serialize};

/// launchd's name for the engine.
#[cfg(target_os = "macos")]
const LABEL: &str = "dev.withhuman.engine";
/// The engine's binary, beside the app's.
const ENGINE: &str = "withhuman-local";
/// The personal profile's ports (withhuman-core's `withhuman_common::profile::personal`).
const PG_PORT: u16 = 47432;
const COLLECTOR_PORT: u16 = 47380;
const GENERATOR_PORT: u16 = 47381;
const DECISION_PORT: u16 = 47382;
const DATABASE: &str = "withhuman";
/// The read-only login the Generator creates for the viewer, as the engine's Compose file has it.
pub const VIEWER_USER: &str = "withhuman_viewer";
/// The engine's own default (withhuman-core's `TraceSettings`).
pub const DEFAULT_MODEL: &str = "jev-1.14.0";
pub use crate::engine::JEVSTYLE_MODEL;
/// The Jev models the app lets the person pick.
#[cfg(not(feature = "admin"))]
pub const OFFERED_MODELS: &[&str] = &[DEFAULT_MODEL];
/// The keychain accounts of the engine's two passwords.
const PG_ACCOUNT: &str = "engine-postgres";
const VIEWER_ACCOUNT: &str = "engine-viewer";

/// Where the hooks send their events: the Collector.
pub fn collector_url() -> String {
    format!("http://127.0.0.1:{COLLECTOR_PORT}")
}

/// The store the app reads the record from.
pub fn store_url() -> String {
    format!("postgres://127.0.0.1:{PG_PORT}/{DATABASE}")
}

/// The engine's folder: PostgreSQL, its data, the logs and `engine.json`. In the Store's package
/// the AppData its processes see is a view, which Windows' loader does not take: PostgreSQL's
/// programs unpacked there would not find the libraries beside them. There it is named by the
/// real path that view keeps it at (the same files), which Explorer opens too.
pub fn dir() -> PathBuf {
    if let Some(store) = crate::updater::store_data() {
        return store.join("Roaming").join("WithHuman").join("engine");
    }
    dirs::data_dir()
        .unwrap_or_else(std::env::temp_dir)
        .join("WithHuman")
        .join("engine")
}

pub fn logs() -> PathBuf {
    dir().join("logs")
}

/// What the engine runs with besides its secrets.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Config {
    /// The Jev model every question is asked of (`JEV_MODEL`).
    pub model: String,
    /// Whether Calls are sent to Jev to be judged, when there is a key. Off, or without a key,
    /// nothing leaves the machine: the engine judges by its rules alone.
    pub jev: bool,
    /// What the engine does with its verdicts (`WITHHUMAN_MODE`).
    pub mode: Mode,
    /// A Jev the person runs (`로컬 Jev`, `JEV_URL`), checked by `engine::local_jev_url`; none
    /// asks Jev's own service with the keychain's key.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub jev_url: Option<String>,
    /// Which service the key is for, found when it is checked (`engine::check_jev`).
    pub service: Service,
}

pub use crate::engine::Service;

/// What the engine does with its verdicts (withhuman-core's `EnforcementMode`): deny what it
/// refuses at the hook, judge and record without stopping anything, or record without waiting
/// for a verdict.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Mode {
    Enforce,
    #[default]
    Shadow,
    Record,
}

impl Mode {
    pub fn as_str(self) -> &'static str {
        match self {
            Mode::Enforce => "enforce",
            Mode::Shadow => "shadow",
            Mode::Record => "record",
        }
    }

    /// The mode a page names; anything else is the engine's default.
    pub fn named(name: &str) -> Self {
        match name {
            "enforce" => Mode::Enforce,
            "record" => Mode::Record,
            _ => Mode::Shadow,
        }
    }
}

impl Default for Config {
    fn default() -> Self {
        Self {
            model: DEFAULT_MODEL.into(),
            jev: true,
            mode: Mode::default(),
            jev_url: None,
            service: Service::default(),
        }
    }
}

impl Config {
    /// Whether the key is JevStyle's and it is asked (not a local Jev).
    pub fn jevstyle(&self) -> bool {
        self.service == Service::JevStyle && self.jev_url.is_none()
    }

    /// The model shown: JevStyle's own, or the Jev model asked.
    pub fn shown_model(&self) -> String {
        if self.jevstyle() {
            JEVSTYLE_MODEL.to_owned()
        } else {
            self.model.clone()
        }
    }

    fn path() -> PathBuf {
        dir().join("engine.json")
    }

    pub fn load() -> Self {
        fs::read_to_string(Self::path())
            .ok()
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_default()
    }

    pub fn save(&self) -> Result<(), String> {
        fs::create_dir_all(dir()).map_err(|e| e.to_string())?;
        let text = serde_json::to_string_pretty(self).map_err(|e| e.to_string())?;
        fs::write(Self::path(), text).map_err(|e| format!("엔진 설정을 저장하지 못했습니다: {e}"))
    }
}

/// The engine's PostgreSQL password and the viewer's, made the first time and kept in the
/// keychain after.
pub fn passwords() -> Result<(String, String), String> {
    let get = |account: &str| -> Result<String, String> {
        if let Some(kept) = crate::settings::secret(account).filter(|p| !p.is_empty()) {
            return Ok(kept);
        }
        let made = random_secret()?;
        crate::settings::keep_secret(account, &made)?;
        Ok(made)
    };
    Ok((get(PG_ACCOUNT)?, get(VIEWER_ACCOUNT)?))
}

/// 24 random bytes in hex: safe in a URL without escaping.
fn random_secret() -> Result<String, String> {
    let mut bytes = [0u8; 24];
    #[cfg(unix)]
    {
        use std::io::Read;
        fs::File::open("/dev/urandom")
            .and_then(|mut f| f.read_exact(&mut bytes))
            .map_err(|e| format!("비밀번호를 만들지 못했습니다: {e}"))?;
    }
    // Each RandomState is seeded from the system's randomness.
    #[cfg(not(unix))]
    for chunk in bytes.chunks_mut(8) {
        use std::hash::{BuildHasher, Hasher};
        let mut h = std::collections::hash_map::RandomState::new().build_hasher();
        h.write_usize(chunk.as_ptr() as usize);
        chunk.copy_from_slice(&h.finish().to_le_bytes()[..chunk.len()]);
    }
    Ok(bytes.iter().map(|b| format!("{b:02x}")).collect())
}

/// The engine's parts, in the order they start.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Part {
    Store,
    Decision,
    Generator,
    Collector,
}

impl Part {
    pub const ALL: [Part; 4] = [
        Part::Store,
        Part::Decision,
        Part::Generator,
        Part::Collector,
    ];

    pub fn name(self) -> &'static str {
        match self {
            Part::Store => "PostgreSQL",
            Part::Decision => "Decision",
            Part::Generator => "Generator",
            Part::Collector => "Collector",
        }
    }

    fn port(self) -> u16 {
        match self {
            Part::Store => PG_PORT,
            Part::Decision => DECISION_PORT,
            Part::Generator => GENERATOR_PORT,
            Part::Collector => COLLECTOR_PORT,
        }
    }
}

/// Whether each part answers: PostgreSQL takes a connection, the services their `/healthz`.
pub async fn health() -> Vec<(Part, bool)> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(2))
        .build()
        .expect("HTTP client");
    let mut out = Vec::new();
    for part in Part::ALL {
        out.push((part, answers(&client, part).await));
    }
    out
}

/// Whether the Collector, where the hooks send, takes a connection: cheap enough to ask every few
/// seconds.
pub async fn collector_answers() -> bool {
    tokio::task::spawn_blocking(|| {
        std::net::TcpStream::connect_timeout(
            &std::net::SocketAddr::from(([127, 0, 0, 1], COLLECTOR_PORT)),
            Duration::from_millis(500),
        )
        .is_ok()
    })
    .await
    .unwrap_or(false)
}

async fn answers(client: &reqwest::Client, part: Part) -> bool {
    if part == Part::Store {
        let port = part.port();
        return tokio::task::spawn_blocking(move || {
            std::net::TcpStream::connect_timeout(
                &std::net::SocketAddr::from(([127, 0, 0, 1], port)),
                Duration::from_millis(500),
            )
            .is_ok()
        })
        .await
        .unwrap_or(false);
    }
    let url = format!("http://127.0.0.1:{}/healthz", part.port());
    client
        .get(url)
        .send()
        .await
        .is_ok_and(|r| r.status().is_success())
}

/// The folder `withhuman-local` is in: `WITHHUMAN_ENGINE_BIN`, else beside the app's own (the
/// packaged app), else a withhuman-core checkout's release build.
fn binaries() -> Result<PathBuf, String> {
    let has_all = |d: &Path| d.join(exe_name(ENGINE)).is_file();
    let mut candidates = Vec::new();
    if let Some(d) = std::env::var_os("WITHHUMAN_ENGINE_BIN") {
        candidates.push(PathBuf::from(d));
    }
    if let Some(d) = std::env::current_exe()
        .ok()
        .and_then(|e| e.parent().map(Path::to_path_buf))
    {
        candidates.push(d);
    }
    // A build from this repository (`cargo personal`): the engine engine.ref names, checked out
    // and built in target/withhuman-core (scripts/engine-checkout.sh, scripts/dev-engine.sh).
    // Any profile (`cargo run --release` too); a packaged app on another machine has no such
    // folder, and finds its own beside it first.
    candidates
        .push(Path::new(env!("CARGO_MANIFEST_DIR")).join("target/withhuman-core/target/release"));
    if let Some(home) = dirs::home_dir() {
        candidates.push(home.join("withhuman-core/target/release"));
    }
    candidates.into_iter().find(|d| has_all(d)).ok_or_else(|| {
        // Run from a checkout: how to build it.
        if Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("scripts/dev-engine.sh")
            .is_file()
        {
            "엔진 실행 파일(withhuman-local)을 찾지 못했습니다. scripts/dev-engine.sh로 빌드하세요."
                .into()
        } else {
            "엔진 실행 파일(withhuman-local)을 찾지 못했습니다.".into()
        }
    })
}

fn exe_name(name: &str) -> String {
    if cfg!(windows) {
        format!("{name}.exe")
    } else {
        name.to_owned()
    }
}

/// What `withhuman-local` is handed: its folder and secrets, what it does with its verdicts, and
/// the Jev key and model when Calls go to Jev, and the address of a local Jev. Without a key the
/// engine judges by its rules alone. The rest is its `personal` profile's. launchd starts the
/// engine with none of a terminal's environment: the address comes from `config`.
fn environment(
    jev_key: Option<&str>,
    config: &Config,
    pg_password: &str,
    viewer: &str,
) -> Vec<(&'static str, String)> {
    let mut env = vec![
        ("RUST_LOG", "info".to_owned()),
        ("WITHHUMAN_HOME", dir().display().to_string()),
        ("WITHHUMAN_PG_PASSWORD", pg_password.to_owned()),
        ("WITHHUMAN_VIEWER_PASSWORD", viewer.to_owned()),
        ("WITHHUMAN_MODE", config.mode.as_str().to_owned()),
    ];
    if let Some(key) = jev_key {
        env.push(("JEV_API_KEY", key.to_owned()));
        // JevStyle's address, model and limits are the engine's preset.
        if config.jevstyle() {
            env.push(("DECISION_PROVIDER", "jevstyle".to_owned()));
            return env;
        }
        env.push(("JEV_MODEL", config.model.clone()));
        if let Some(jev) = config
            .jev_url
            .clone()
            .or_else(|| std::env::var("JEV_URL").ok())
        {
            env.push(("JEV_URL", jev));
        }
        // A local Jev loads its model on the first question after a start (seconds on a CPU):
        // the engine waits for it rather than leaving that Call undecided.
        if config.jev_url.is_some() {
            env.push((
                "JEV_TIMEOUT_MS",
                std::env::var("JEV_TIMEOUT_MS").unwrap_or_else(|_| LOCAL_JEV_TIMEOUT_MS.to_owned()),
            ));
        }
    }
    env
}

/// How long the engine waits for a local Jev (`JEV_TIMEOUT_MS`), its model load included: the
/// most the engine takes (1–10000).
const LOCAL_JEV_TIMEOUT_MS: &str = "10000";

/// The Jev key Calls are sent with: `JEV_API_KEY` (a run from a terminal), else the keychain's,
/// and none while sending is off. A local Jev is never sent the keychain's key (it is Jev's own
/// service's), only `engine::LOCAL_KEY`, which makes the engine ask it.
pub fn jev_in_use() -> Option<String> {
    let config = Config::load();
    if !config.jev {
        return None;
    }
    let from_terminal = std::env::var("JEV_API_KEY")
        .ok()
        .filter(|k| !k.trim().is_empty());
    if config.jev_url.is_some() {
        return Some(from_terminal.unwrap_or_else(|| crate::engine::LOCAL_KEY.to_owned()));
    }
    from_terminal.or_else(crate::settings::jev_key)
}

/// `withhuman-viewer --engine`: becomes `withhuman-local` with the keychain's secrets, so
/// launchd's stop reaches the engine itself. Exits 1 when it cannot start.
pub fn serve() -> i32 {
    if let Err(why) = provide_postgresql() {
        eprintln!("withhuman engine: {why}");
    }
    let jev = jev_in_use();
    // A local Jev loads its model on the first question: a process of its own asks it one now,
    // as this one becomes the engine, so the first Call after a login or a restart is decided.
    if jev.is_some()
        && Config::load().jev_url.is_some()
        && let Ok(exe) = std::env::current_exe()
    {
        let _ = crate::hooks::command(exe)
            .arg(WARM_JEV)
            .stdin(Stdio::null())
            .spawn();
    }
    // The engine's own `withhuman-local` reads JEV_API_KEY: one left in this environment while
    // sending is off must not reach it.
    let started = passwords().and_then(|(pg_password, viewer)| {
        let program = binaries()?.join(exe_name(ENGINE));
        fs::create_dir_all(dir()).map_err(|e| e.to_string())?;
        // The app's binary has no console on Windows: withhuman-local, which is a console
        // program, would be given a window of its own, and closing it would stop the engine.
        let mut command = crate::hooks::command(program);
        command
            .env_remove("JEV_API_KEY")
            .envs(environment(
                jev.as_deref(),
                &Config::load(),
                &pg_password,
                &viewer,
            ))
            .stdin(Stdio::null());
        run(command)
    });
    match started {
        Ok(code) => code,
        Err(why) => {
            eprintln!("withhuman engine: {why}");
            1
        }
    }
}

/// The argument `serve` starts the app's binary with to have a local Jev load its model.
pub const WARM_JEV: &str = "--warm-jev";

/// `withhuman-viewer --warm-jev`: asks the local Jev of `engine.json` one question with its
/// model, waiting up to two minutes for the server to come up. Exits 0 once it answered.
pub fn warm_jev() -> i32 {
    let config = Config::load();
    let Some(address) = config.jev_url.clone().filter(|_| config.jev) else {
        return 0;
    };
    let Ok(runtime) = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
    else {
        return 1;
    };
    let client = reqwest::Client::new();
    let warmed = runtime.block_on(crate::engine::warm_local_jev(
        &client,
        &address,
        &config.model,
        std::time::Duration::from_secs(120),
    ));
    match warmed {
        Ok(took) => {
            eprintln!(
                "withhuman engine: local Jev loaded {} in {} ms",
                config.model,
                took.as_millis()
            );
            0
        }
        Err(why) => {
            eprintln!("withhuman engine: local Jev not loaded: {why}");
            1
        }
    }
}

/// The PostgreSQL the engine runs (its version, as the engine asks for it).
const PG_VERSION: &str = "16.16.0";

/// Puts the PostgreSQL the Mac app carries (Contents/Resources/postgresql, the server's own
/// files alone) where the engine looks for it, so its first start fetches nothing. Done once:
/// an engine folder that has it already is left as it is. Elsewhere, and in a build from a
/// checkout, there is none to put and the engine fetches its own.
fn provide_postgresql() -> Result<(), String> {
    let into = dir().join("postgresql");
    if into.join(PG_VERSION).join("bin").is_dir() {
        return Ok(());
    }
    let Some(from) = std::env::current_exe()
        .ok()
        .and_then(|e| {
            Some(
                e.parent()?
                    .parent()?
                    .join("Resources/postgresql")
                    .join(PG_VERSION),
            )
        })
        .filter(|d| d.join("bin").is_dir())
    else {
        return Ok(());
    };
    copy_into(&from, &into, PG_VERSION)
}

/// Copies the folder `from` to `into/name` whole, by way of a temporary name beside it, so an
/// interrupted copy is never taken for a finished one.
fn copy_into(from: &Path, into: &Path, name: &str) -> Result<(), String> {
    fs::create_dir_all(into).map_err(|e| e.to_string())?;
    let partial = into.join(format!(".{name}.partial"));
    let _ = fs::remove_dir_all(&partial);
    // cp keeps the files' modes and the libraries' links as they are.
    let ok = std::process::Command::new("cp")
        .arg("-Rp")
        .arg(from)
        .arg(&partial)
        .status()
        .map_err(|e| format!("PostgreSQL을 복사하지 못했습니다: {e}"))?
        .success();
    if !ok {
        let _ = fs::remove_dir_all(&partial);
        return Err("PostgreSQL을 복사하지 못했습니다.".into());
    }
    fs::rename(&partial, into.join(name))
        .map_err(|e| format!("PostgreSQL을 옮기지 못했습니다: {e}"))
}

/// On Unix the engine takes this process's place; elsewhere it runs as a child, waited for.
#[cfg(unix)]
fn run(mut command: std::process::Command) -> Result<i32, String> {
    use std::os::unix::process::CommandExt;
    // Returns only when the engine could not be started.
    Err(format!("엔진을 시작하지 못했습니다: {}", command.exec()))
}

#[cfg(not(unix))]
fn run(mut command: std::process::Command) -> Result<i32, String> {
    let status = command
        .status()
        .map_err(|e| format!("엔진을 시작하지 못했습니다: {e}"))?;
    Ok(status.code().unwrap_or(1))
}

/// Where the hooks look for the device's pause (withhuman-core's `withhuman_bridge.paused`).
fn pause_file() -> Option<PathBuf> {
    dirs::home_dir().map(|h| h.join(".config").join("withhuman").join("paused"))
}

/// Whether the person turned the engine off: it stays off, and every hook lets its calls
/// through without asking it, until turned on again.
pub fn paused() -> bool {
    pause_file()
        .and_then(|p| fs::read_to_string(p).ok())
        .is_some_and(|v| matches!(v.trim(), "1" | "true" | "yes" | "on"))
}

/// Turns the engine off: the hooks are told first (so no call waits on an engine going away),
/// then the engine is stopped and, on a Mac, its launchd agent taken out so a login does not
/// start it again. Its folder and record stay.
pub fn pause() -> Result<(), String> {
    let file = pause_file().ok_or("홈 폴더를 찾지 못했습니다.")?;
    if let Some(parent) = file.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    fs::write(&file, "1\n").map_err(|e| format!("일시 정지를 쓰지 못했습니다: {e}"))?;
    set_aside_http_hooks()?;
    #[cfg(target_os = "macos")]
    {
        let _ = launchctl(&["bootout", &service()?]);
        let path = agent_file()?;
        if path.exists() {
            fs::remove_file(&path).map_err(|e| format!("launchd 파일을 지우지 못했습니다: {e}"))?;
        }
    }
    #[cfg(not(target_os = "macos"))]
    stop_process();
    Ok(())
}

/// Stops the engine where it is a process of its own (not on a Mac), and the PostgreSQL it ran:
/// killing withhuman-local leaves its server running, holding the port and the data folder.
#[cfg(not(target_os = "macos"))]
fn stop_process() {
    #[cfg(windows)]
    let _ = crate::hooks::command("taskkill")
        .args(["/IM", "withhuman-local.exe", "/F"])
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status();
    #[cfg(target_os = "linux")]
    systemd::stop();
    #[cfg(unix)]
    let _ = crate::hooks::system_command("pkill")
        .args(["-x", ENGINE])
        .status();
    stop_store();
}

/// Stops a PostgreSQL the engine left running on its data folder, with the server's own pg_ctl.
fn stop_store() {
    let Ok(versions) = fs::read_dir(dir().join("postgresql")) else {
        return;
    };
    for version in versions.flatten() {
        let program = version.path().join("bin").join(exe_name("pg_ctl"));
        if program.is_file() {
            let _ = crate::hooks::command(program)
                .args(["stop", "-m", "fast", "-D"])
                .arg(dir().join("pg"))
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .status();
        }
    }
}

/// Turns the engine on again: started, and the hooks asking it again.
pub fn resume() -> Result<(), String> {
    if let Some(file) = pause_file() {
        match fs::remove_file(&file) {
            Ok(()) => {}
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
            Err(e) => return Err(format!("일시 정지를 지우지 못했습니다: {e}")),
        }
    }
    let started = ensure_started();
    put_back_http_hooks()?;
    started
}

/// Claude Code's settings for every folder, where `configure.py --scope user` writes its hooks.
fn claude_settings() -> Option<PathBuf> {
    dirs::home_dir().map(|h| h.join(".claude").join("settings.json"))
}

/// Where the hooks taken out of Claude Code's settings wait while the engine is off.
fn set_aside_file() -> Option<PathBuf> {
    pause_file().map(|p| p.with_file_name("paused-hooks.json"))
}

/// Whether a hook is one Claude Code sends straight to this engine's Collector. Those cannot
/// read the pause the way the command hooks do, and with the engine off each event shows an
/// error, so they are taken out while it is off.
fn reports_here(hook: &serde_json::Value) -> bool {
    hook.get("type").and_then(|t| t.as_str()) == Some("http")
        && hook
            .get("url")
            .and_then(|u| u.as_str())
            .is_some_and(|u| u.starts_with(&format!("{}/", collector_url())))
}

/// Takes this engine's http hooks out of `settings` (its `hooks` object): each comes back as
/// (event, matcher, hook), and a matcher group or event left with none is dropped.
fn take_http_hooks(settings: &mut serde_json::Value) -> Vec<serde_json::Value> {
    let mut taken = Vec::new();
    let Some(events) = settings.get_mut("hooks").and_then(|h| h.as_object_mut()) else {
        return taken;
    };
    for (event, groups) in events.iter_mut() {
        let Some(groups) = groups.as_array_mut() else {
            continue;
        };
        for group in groups.iter_mut() {
            let matcher = group.get("matcher").cloned();
            let Some(hooks) = group.get_mut("hooks").and_then(|h| h.as_array_mut()) else {
                continue;
            };
            hooks.retain(|hook| {
                if reports_here(hook) {
                    taken.push(serde_json::json!({
                        "event": event, "matcher": matcher, "hook": hook,
                    }));
                    false
                } else {
                    true
                }
            });
        }
        groups.retain(|g| {
            g.get("hooks")
                .and_then(|h| h.as_array())
                .is_none_or(|h| !h.is_empty())
        });
    }
    events.retain(|_, groups| groups.as_array().is_none_or(|g| !g.is_empty()));
    taken
}

/// Puts hooks `take_http_hooks` took back into `settings`, in their event's group of the same
/// matcher; one already there (the setup run again meanwhile) is not added twice.
fn give_http_hooks(settings: &mut serde_json::Value, taken: &[serde_json::Value]) {
    if !settings.is_object() {
        *settings = serde_json::json!({});
    }
    let root = settings.as_object_mut().expect("an object");
    let events = root.entry("hooks").or_insert_with(|| serde_json::json!({}));
    if !events.is_object() {
        *events = serde_json::json!({});
    }
    let events = events.as_object_mut().expect("an object");
    for entry in taken {
        let (Some(event), Some(hook)) = (
            entry.get("event").and_then(|e| e.as_str()),
            entry.get("hook"),
        ) else {
            continue;
        };
        let matcher = entry.get("matcher").filter(|m| !m.is_null());
        let groups = events.entry(event).or_insert_with(|| serde_json::json!([]));
        let Some(groups) = groups.as_array_mut() else {
            continue;
        };
        if groups
            .iter()
            .filter_map(|g| g.get("hooks").and_then(|h| h.as_array()))
            .flatten()
            .any(|h| h.get("url") == hook.get("url"))
        {
            continue;
        }
        let group = match groups.iter_mut().position(|g| g.get("matcher") == matcher) {
            Some(i) => &mut groups[i],
            None => {
                let mut group = serde_json::json!({"hooks": []});
                if let Some(m) = matcher {
                    group["matcher"] = m.clone();
                }
                groups.push(group);
                groups.last_mut().expect("just pushed")
            }
        };
        if let Some(hooks) = group.get_mut("hooks").and_then(|h| h.as_array_mut()) {
            hooks.push(hook.clone());
        }
    }
}

fn read_json(path: &Path) -> Result<Option<serde_json::Value>, String> {
    match fs::read_to_string(path) {
        Ok(text) => serde_json::from_str(&text)
            .map(Some)
            .map_err(|e| format!("{}을 읽지 못했습니다: {e}", path.display())),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(format!("{}을 읽지 못했습니다: {e}", path.display())),
    }
}

/// Written beside itself and moved in, so Claude Code never reads half a file.
fn write_json(path: &Path, value: &serde_json::Value) -> Result<(), String> {
    let text = serde_json::to_string_pretty(value).map_err(|e| e.to_string())?;
    let temp = path.with_extension("json.withhuman");
    fs::write(&temp, format!("{text}\n"))
        .and_then(|()| fs::rename(&temp, path))
        .map_err(|e| format!("{}을 쓰지 못했습니다: {e}", path.display()))
}

/// Turning off: this engine's http hooks leave Claude Code's settings, kept aside to come back.
pub fn set_aside_http_hooks() -> Result<(), String> {
    let (Some(path), Some(aside)) = (claude_settings(), set_aside_file()) else {
        return Ok(());
    };
    let Some(mut settings) = read_json(&path)? else {
        return Ok(());
    };
    let taken = take_http_hooks(&mut settings);
    if taken.is_empty() {
        return Ok(());
    }
    // Hooks set aside before and not yet back (the app quit in between) stay kept.
    let mut kept = match read_json(&aside)? {
        Some(serde_json::Value::Array(kept)) => kept,
        _ => Vec::new(),
    };
    kept.extend(taken);
    write_json(&aside, &serde_json::Value::Array(kept))?;
    write_json(&path, &settings)
}

/// Turning on: the hooks set aside go back into Claude Code's settings.
pub fn put_back_http_hooks() -> Result<(), String> {
    let (Some(path), Some(aside)) = (claude_settings(), set_aside_file()) else {
        return Ok(());
    };
    let Some(serde_json::Value::Array(kept)) = read_json(&aside)? else {
        return Ok(());
    };
    let mut settings = read_json(&path)?.unwrap_or_else(|| serde_json::json!({}));
    give_http_hooks(&mut settings, &kept);
    write_json(&path, &settings)?;
    fs::remove_file(&aside).map_err(|e| format!("{}을 지우지 못했습니다: {e}", aside.display()))
}

/// Starts the engine if it is not running: on a Mac, launchd's agent for it, written again when
/// the app has moved; elsewhere a process of its own.
pub fn ensure_started() -> Result<(), String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    #[cfg(target_os = "macos")]
    {
        let path = agent_file()?;
        // launchd hands the engine no shell's variables: where its binaries are is written in.
        let plist = agent_plist(&exe, &binaries()?);
        // A Mac's folders ignore case: the app started as ~/withHuman-viewer is the same app, and
        // rewriting the agent for it would take the running engine down for nothing.
        let changed = !fs::read_to_string(&path)
            .ok()
            .is_some_and(|kept| kept.eq_ignore_ascii_case(&plist));
        let service = service()?;
        let loaded = || launchctl(&["print", &service]).is_ok_and(|ok| ok);
        if changed {
            if let Some(parent) = path.parent() {
                fs::create_dir_all(parent).map_err(|e| e.to_string())?;
            }
            fs::create_dir_all(logs()).map_err(|e| e.to_string())?;
            fs::write(&path, plist).map_err(|e| format!("launchd 파일을 쓰지 못했습니다: {e}"))?;
            let _ = launchctl(&["bootout", &service]);
            // bootout returns before the agent is gone, and bootstrap fails while it is going.
            for _ in 0..30 {
                if !loaded() {
                    break;
                }
                std::thread::sleep(std::time::Duration::from_millis(100));
            }
        }
        if changed || !loaded() {
            let mut taken = false;
            for _ in 0..5 {
                taken =
                    launchctl(&["bootstrap", &domain()?, &path.display().to_string()])? || loaded();
                if taken {
                    break;
                }
                std::thread::sleep(std::time::Duration::from_millis(400));
            }
            if !taken {
                return Err("launchd가 엔진을 받지 않았습니다.".into());
            }
        }
        // Loaded but exited: start it now; and an engine an earlier version of the app started
        // (the app was updated around it) again, so the one inside this app runs.
        let updated = started_by() != crate::updater::VERSION;
        if updated {
            let _ = launchctl(&["kickstart", "-k", &service]);
        } else {
            let _ = launchctl(&["kickstart", &service]);
        }
        if updated {
            let _ = fs::write(dir().join("started-by"), crate::updater::VERSION);
        }
        Ok(())
    }
    // An engine an earlier version of the app started (the app was updated around it) is
    // started again, so the one this app carries runs.
    #[cfg(not(target_os = "macos"))]
    let updated = started_by() != crate::updater::VERSION;
    #[cfg(not(target_os = "macos"))]
    let noted = || {
        let _ = fs::create_dir_all(dir());
        let _ = fs::write(dir().join("started-by"), crate::updater::VERSION);
    };
    #[cfg(target_os = "linux")]
    if systemd::usable() {
        systemd::start(&launcher(exe), updated)?;
        noted();
        return Ok(());
    }
    #[cfg(not(target_os = "macos"))]
    {
        // Already up (started by an earlier run of the app): not a second one on its ports. A
        // Collector alone is not up: its PostgreSQL gone, the Decision and Generator answer 503
        // and every hook is refused (#121). What is left is stopped and started again.
        if engine_answers() {
            if engine_whole() && !updated {
                return Ok(());
            }
            stop_process();
            for _ in 0..30 {
                if !engine_answers() {
                    break;
                }
                std::thread::sleep(Duration::from_millis(100));
            }
        }
        // The `--engine` process exits at once without withhuman-local, which the app would
        // only learn by waiting out the health checks: said here, before it is started.
        binaries()?;
        #[cfg(target_os = "linux")]
        let exe = launcher(exe);
        fs::create_dir_all(logs()).map_err(|e| e.to_string())?;
        let log = fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(logs().join("engine.log"))
            .map_err(|e| e.to_string())?;
        std::process::Command::new(exe)
            .arg("--engine")
            .stdin(Stdio::null())
            .stdout(log.try_clone().map_err(|e| e.to_string())?)
            .stderr(log)
            .spawn()
            .map(|_| noted())
            .map_err(|e| format!("엔진을 시작하지 못했습니다: {e}"))
    }
}

/// Stops the engine before an update replaces the install it runs from (Windows).
#[cfg(windows)]
pub fn stop_for_update() {
    stop_process();
}

/// Whether the engine's Collector takes a connection now.
#[cfg(not(target_os = "macos"))]
fn engine_answers() -> bool {
    std::net::TcpStream::connect_timeout(
        &std::net::SocketAddr::from(([127, 0, 0, 1], COLLECTOR_PORT)),
        Duration::from_millis(300),
    )
    .is_ok()
}

/// Whether the rest of the engine is up with its Collector: its PostgreSQL takes a connection and
/// the Decision and Generator say they are healthy.
#[cfg(not(target_os = "macos"))]
fn engine_whole() -> bool {
    let connects = |port: u16| {
        std::net::TcpStream::connect_timeout(
            &std::net::SocketAddr::from(([127, 0, 0, 1], port)),
            Duration::from_millis(300),
        )
        .is_ok()
    };
    connects(PG_PORT) && healthy(DECISION_PORT) && healthy(GENERATOR_PORT)
}

/// Whether a part's /healthz answers 200: a plain request, as this runs outside the async runtime.
#[cfg(any(not(target_os = "macos"), test))]
fn healthy(port: u16) -> bool {
    use std::io::{Read, Write};
    let Ok(mut stream) = std::net::TcpStream::connect_timeout(
        &std::net::SocketAddr::from(([127, 0, 0, 1], port)),
        Duration::from_millis(300),
    ) else {
        return false;
    };
    let _ = stream.set_read_timeout(Some(Duration::from_secs(2)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(2)));
    if stream
        .write_all(b"GET /healthz HTTP/1.0\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n")
        .is_err()
    {
        return false;
    }
    let mut head = [0u8; 32];
    let mut read = 0;
    while read < head.len() {
        match stream.read(&mut head[read..]) {
            Ok(0) | Err(_) => break,
            Ok(n) => read += n,
        }
    }
    status_ok(&head[..read])
}

/// Whether an HTTP response's status line says 200.
#[cfg(any(not(target_os = "macos"), test))]
fn status_ok(head: &[u8]) -> bool {
    String::from_utf8_lossy(head)
        .lines()
        .next()
        .and_then(|line| line.split_whitespace().nth(1))
        == Some("200")
}

/// What starts the engine again later: the AppImage file itself when the app runs from one (its
/// running copy is mounted for this run alone), else the app's own program.
#[cfg(target_os = "linux")]
fn launcher(exe: PathBuf) -> PathBuf {
    std::env::var_os("APPIMAGE")
        .map(PathBuf::from)
        .filter(|p| p.is_file())
        .unwrap_or(exe)
}

/// On Linux the engine is a systemd user service, as it is a launchd agent on a Mac: it runs
/// while the app is closed and from the next login on, and the person turns it off or on.
#[cfg(target_os = "linux")]
mod systemd {
    use std::path::{Path, PathBuf};
    use std::process::{Command, Stdio};

    const UNIT: &str = "withhuman-engine.service";

    fn systemctl(args: &[&str]) -> bool {
        let mut command = Command::new("systemctl");
        crate::hooks::outside_appimage(&mut command);
        command
            .arg("--user")
            .args(args)
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status()
            .is_ok_and(|s| s.success())
    }

    /// A user's systemd answers (not in a container without one, nor over plain SSH).
    pub fn usable() -> bool {
        let mut command = Command::new("systemctl");
        crate::hooks::outside_appimage(&mut command);
        command
            .args(["--user", "show-environment"])
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status()
            .is_ok_and(|s| s.success())
    }

    fn unit_file() -> Option<PathBuf> {
        Some(dirs::config_dir()?.join("systemd/user").join(UNIT))
    }

    pub(super) fn unit(exe: &Path) -> String {
        let log = super::logs().join("engine.log");
        format!(
            "[Unit]\nDescription=WithHuman engine\nAfter=default.target\n\n[Service]\n\
             ExecStart=\"{}\" --engine\nRestart=on-failure\nRestartSec=5\n\
             StandardOutput=append:{}\nStandardError=append:{}\n\n[Install]\nWantedBy=default.target\n",
            exe.display(),
            log.display(),
            log.display()
        )
    }

    /// The unit written (again when the app moved) and started; started again when it changed
    /// or the app was updated (the AppImage replaced in place, the unit the same).
    pub fn start(exe: &Path, updated: bool) -> Result<(), String> {
        let path = unit_file().ok_or("설정 폴더를 찾지 못했습니다.")?;
        let text = unit(exe);
        std::fs::create_dir_all(super::logs()).map_err(|e| e.to_string())?;
        let changed = std::fs::read_to_string(&path).ok().as_deref() != Some(text.as_str());
        if changed {
            if let Some(parent) = path.parent() {
                std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
            }
            std::fs::write(&path, text)
                .map_err(|e| format!("systemd 파일을 쓰지 못했습니다: {e}"))?;
            systemctl(&["daemon-reload"]);
        }
        let ok = if changed || updated {
            systemctl(&["enable", UNIT]) && systemctl(&["restart", UNIT])
        } else {
            systemctl(&["enable", UNIT]) && systemctl(&["start", UNIT])
        };
        if ok {
            Ok(())
        } else {
            Err("systemd가 엔진을 받지 않았습니다.".into())
        }
    }

    pub fn restart() -> Result<(), String> {
        if systemctl(&["restart", UNIT]) {
            Ok(())
        } else {
            Err("엔진을 다시 시작하지 못했습니다.".into())
        }
    }

    /// Stopped and taken out, so a login does not start it again.
    pub fn stop() {
        if !usable() {
            return;
        }
        systemctl(&["disable", "--now", UNIT]);
        if let Some(path) = unit_file() {
            let _ = std::fs::remove_file(path);
        }
        systemctl(&["daemon-reload"]);
    }
}

/// The app version that last started the engine.
fn started_by() -> String {
    fs::read_to_string(dir().join("started-by"))
        .map(|v| v.trim().to_owned())
        .unwrap_or_default()
}

/// Starts the engine again, so a new Jev key or model applies.
pub fn restart() -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        ensure_started()?;
        if launchctl(&["kickstart", "-k", &service()?])? {
            Ok(())
        } else {
            Err("엔진을 다시 시작하지 못했습니다.".into())
        }
    }
    #[cfg(target_os = "linux")]
    if systemd::usable() {
        ensure_started()?;
        return systemd::restart();
    }
    // A process of its own: stopped with its PostgreSQL, so the next start reads the new key or
    // model (a second engine would find the ports taken and the old one, with the old key, on).
    #[cfg(not(target_os = "macos"))]
    {
        stop_process();
        for _ in 0..30 {
            if !engine_answers() {
                break;
            }
            std::thread::sleep(Duration::from_millis(100));
        }
        ensure_started()
    }
}

/// Stops the engine for good and takes it off this machine: launchd's agent for it, and its
/// folder (PostgreSQL, the record, the logs). The secrets in the keychain are the app's to take.
pub fn uninstall() -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        let _ = launchctl(&["bootout", &service()?]);
        let path = agent_file()?;
        if path.exists() {
            fs::remove_file(&path).map_err(|e| format!("launchd 파일을 지우지 못했습니다: {e}"))?;
        }
    }
    // Elsewhere systemd's service, or a process of its own started when the app opened.
    #[cfg(not(target_os = "macos"))]
    stop_process();
    // A server the engine left running holds the data folder: stopped before it is removed.
    #[cfg(target_os = "macos")]
    stop_store();
    match fs::remove_dir_all(dir()) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(format!("엔진 폴더를 지우지 못했습니다: {e}")),
    }
}

/// The keychain accounts the engine keeps.
pub const ACCOUNTS: [&str; 2] = [PG_ACCOUNT, VIEWER_ACCOUNT];

#[cfg(target_os = "macos")]
fn agent_file() -> Result<PathBuf, String> {
    dirs::home_dir()
        .map(|h| {
            h.join("Library/LaunchAgents")
                .join(format!("{LABEL}.plist"))
        })
        .ok_or_else(|| "홈 폴더를 찾지 못했습니다.".into())
}

#[cfg(target_os = "macos")]
fn domain() -> Result<String, String> {
    use std::os::unix::fs::MetadataExt;
    let home = dirs::home_dir().ok_or("홈 폴더를 찾지 못했습니다.")?;
    let uid = fs::metadata(home).map_err(|e| e.to_string())?.uid();
    Ok(format!("gui/{uid}"))
}

#[cfg(target_os = "macos")]
fn service() -> Result<String, String> {
    Ok(format!("{}/{LABEL}", domain()?))
}

/// Runs `launchctl`; whether it succeeded.
#[cfg(target_os = "macos")]
fn launchctl(args: &[&str]) -> Result<bool, String> {
    std::process::Command::new("/bin/launchctl")
        .args(args)
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .map(|s| s.success())
        .map_err(|e| format!("launchctl을 실행하지 못했습니다: {e}"))
}

/// launchd's agent: the app's binary with `--engine`, at login and again whenever it fails.
#[cfg(target_os = "macos")]
fn agent_plist(exe: &Path, bin: &Path) -> String {
    let escape = |s: &str| {
        s.replace('&', "&amp;")
            .replace('<', "&lt;")
            .replace('>', "&gt;")
    };
    let exe = escape(&exe.display().to_string());
    let bin = escape(&bin.display().to_string());
    let log = escape(&logs().join("engine.log").display().to_string());
    format!(
        r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>{LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>{exe}</string>
    <string>--engine</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>WITHHUMAN_ENGINE_BIN</key>
    <string>{bin}</string>
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <dict>
    <key>SuccessfulExit</key>
    <false/>
  </dict>
  <key>ThrottleInterval</key>
  <integer>10</integer>
  <key>StandardOutPath</key>
  <string>{log}</string>
  <key>StandardErrorPath</key>
  <string>{log}</string>
</dict>
</plist>
"#
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_engines_http_hooks_leave_while_off_and_come_back() {
        let ours = |event: &str| serde_json::json!({"type": "http", "url": format!("{}/v1/hooks/{event}", collector_url())});
        let original = serde_json::json!({
            "model": "opus",
            "hooks": {
                "PostToolUse": [{"hooks": [ours("PostToolUse"), {"type": "command", "command": "it2"}]}],
                "SessionStart": [{"matcher": "startup", "hooks": [ours("SessionStart")]}],
                "PreToolUse": [{"hooks": [{"type": "command", "command": "python3 pre-tool-use.py http://127.0.0.1:47380/v1/hooks/PreToolUse"}]}],
                "Stop": [{"hooks": [{"type": "http", "url": "https://other.example/v1/hooks/Stop"}]}]
            }
        });
        let mut settings = original.clone();
        let taken = take_http_hooks(&mut settings);
        assert_eq!(taken.len(), 2);
        assert_eq!(
            settings["hooks"]["PostToolUse"],
            serde_json::json!([{"hooks": [{"type": "command", "command": "it2"}]}])
        );
        assert!(settings["hooks"].get("SessionStart").is_none());
        // The command hook reads the pause itself; another engine's hook is not ours.
        assert_eq!(
            settings["hooks"]["PreToolUse"],
            original["hooks"]["PreToolUse"]
        );
        assert_eq!(settings["hooks"]["Stop"], original["hooks"]["Stop"]);

        give_http_hooks(&mut settings, &taken);
        assert_eq!(
            settings["hooks"]["SessionStart"],
            original["hooks"]["SessionStart"]
        );
        assert_eq!(
            settings["hooks"]["PostToolUse"][0]["hooks"]
                .as_array()
                .unwrap()
                .len(),
            2
        );
        // Given back twice (the setup ran again meanwhile): not doubled.
        give_http_hooks(&mut settings, &taken);
        assert_eq!(
            settings["hooks"]["PostToolUse"][0]["hooks"]
                .as_array()
                .unwrap()
                .len(),
            2
        );
        assert_eq!(settings["model"], "opus");
    }

    #[test]
    fn a_status_line_is_ok_only_at_200() {
        assert!(status_ok(b"HTTP/1.1 200 OK\r\n"));
        assert!(status_ok(b"HTTP/1.0 200 OK"));
        assert!(!status_ok(b"HTTP/1.1 503 Service Unavailable\r\n"));
        assert!(!status_ok(b"HTTP/1.1 2000"));
        assert!(!status_ok(b""));
    }

    /// A part that answers 503 (its store gone, #121) is not healthy; one that answers 200 is.
    #[test]
    fn healthy_reads_the_parts_answer() {
        use std::io::{Read, Write};
        for (answer, expected) in [
            (&b"HTTP/1.1 200 OK\r\n\r\n{}"[..], true),
            (
                &b"HTTP/1.1 503 Service Unavailable\r\n\r\n{\"error\":\"graph_store_unavailable\"}"
                    [..],
                false,
            ),
        ] {
            let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
            let port = listener.local_addr().unwrap().port();
            let server = std::thread::spawn(move || {
                let (mut conn, _) = listener.accept().unwrap();
                let mut request = [0u8; 256];
                let _ = conn.read(&mut request);
                conn.write_all(answer).unwrap();
            });
            assert_eq!(healthy(port), expected);
            server.join().unwrap();
        }
        // Nothing on the port.
        let free = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let port = free.local_addr().unwrap().port();
        drop(free);
        assert!(!healthy(port));
    }

    #[cfg(unix)]
    #[test]
    fn the_carried_postgresql_is_copied_whole_once() {
        let root = std::env::temp_dir().join(format!("wh-pg-{}", std::process::id()));
        let from = root.join("Resources/postgresql/16.16.0");
        fs::create_dir_all(from.join("bin")).unwrap();
        fs::write(from.join("bin/postgres"), "x").unwrap();
        let into = root.join("engine/postgresql");
        copy_into(&from, &into, "16.16.0").unwrap();
        assert!(into.join("16.16.0/bin/postgres").is_file());
        assert!(!into.join(".16.16.0.partial").exists());
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn a_secret_is_url_safe_and_new_each_time() {
        let a = random_secret().unwrap();
        let b = random_secret().unwrap();
        assert_eq!(a.len(), 48);
        assert!(a.chars().all(|c| c.is_ascii_hexdigit()));
        assert_ne!(a, b);
    }

    #[test]
    fn the_engine_is_handed_its_secrets_and_nothing_of_its_profile() {
        let env = environment(Some("key"), &Config::default(), "pg", "v");
        let get = |name: &str| {
            env.iter()
                .find(|(k, _)| *k == name)
                .map(|(_, v)| v.as_str())
        };
        assert_eq!(get("JEV_API_KEY"), Some("key"));
        assert_eq!(get("WITHHUMAN_PG_PASSWORD"), Some("pg"));
        assert_eq!(get("WITHHUMAN_VIEWER_PASSWORD"), Some("v"));
        assert_eq!(
            get("WITHHUMAN_HOME"),
            Some(dir().display().to_string().as_str())
        );
        // What it does with its verdicts is the app's to say, one of the engine's three.
        assert!(matches!(
            get("WITHHUMAN_MODE"),
            Some("enforce" | "shadow" | "record")
        ));
        // The engine's profile decides these, not the app.
        for decided in ["WITHHUMAN_PROFILE", "REDIS_URL", "COLLECTOR_ADDR"] {
            assert_eq!(get(decided), None, "{decided}");
        }
        assert_eq!(collector_url(), "http://127.0.0.1:47380");
        assert_eq!(store_url(), "postgres://127.0.0.1:47432/withhuman");
        // Without a key nothing of Jev's is handed: the engine judges by its rules.
        let local = environment(None, &Config::default(), "pg", "v");
        assert!(!local.iter().any(|(k, _)| k.starts_with("JEV_")));
    }

    #[test]
    fn a_local_jev_is_handed_its_address_from_the_config() {
        let config = Config {
            model: "jev-local-1".into(),
            jev_url: Some("http://127.0.0.1:8000".into()),
            ..Config::default()
        };
        let env = environment(Some(crate::engine::LOCAL_KEY), &config, "pg", "v");
        let get = |name: &str| {
            env.iter()
                .find(|(k, _)| *k == name)
                .map(|(_, v)| v.as_str())
        };
        assert_eq!(get("JEV_URL"), Some("http://127.0.0.1:8000"));
        assert_eq!(get("JEV_API_KEY"), Some("local"));
        assert_eq!(get("JEV_MODEL"), Some("jev-local-1"));
        assert!(get("JEV_TIMEOUT_MS").is_some());
        // Sending off: no key, so nothing of Jev's, the address included.
        let off = environment(None, &config, "pg", "v");
        assert!(!off.iter().any(|(k, _)| k.starts_with("JEV_")));
    }

    #[test]
    fn a_jevstyle_key_is_handed_the_engines_preset() {
        let config = Config {
            service: Service::JevStyle,
            ..Config::default()
        };
        let env = environment(Some("js-key"), &config, "pg", "v");
        let get = |name: &str| {
            env.iter()
                .find(|(k, _)| *k == name)
                .map(|(_, v)| v.as_str())
        };
        assert_eq!(get("DECISION_PROVIDER"), Some("jevstyle"));
        assert_eq!(get("JEV_API_KEY"), Some("js-key"));
        assert_eq!(get("JEV_MODEL"), None);
        assert_eq!(get("JEV_URL"), None);
        assert_eq!(config.shown_model(), JEVSTYLE_MODEL);
        let text = serde_json::to_string(&config).unwrap();
        assert!(text.contains(r#""service":"jevstyle""#));
        // A local Jev is asked as Jev, whatever the key was.
        let local = Config {
            jev_url: Some("http://127.0.0.1:8000".into()),
            ..config.clone()
        };
        let env = environment(Some("local"), &local, "pg", "v");
        assert!(!env.iter().any(|(k, _)| *k == "DECISION_PROVIDER"));
        // Without a key nothing at all.
        let off = environment(None, &config, "pg", "v");
        assert!(!off.iter().any(|(k, _)| *k == "DECISION_PROVIDER"));
    }

    #[test]
    fn an_old_config_reads_as_jevs_own_service() {
        let config: Config =
            serde_json::from_str(r#"{"model":"jev-1.14.0","jev":true,"mode":"shadow"}"#).unwrap();
        assert_eq!(config.jev_url, None);
        assert_eq!(config.service, Service::Jev);
        let text = serde_json::to_string(&config).unwrap();
        assert!(!text.contains("jev_url"));
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn launchd_runs_the_apps_binary_as_the_engine() {
        let plist = agent_plist(
            Path::new("/Applications/With <Human>.app/Contents/MacOS/x"),
            Path::new("/Applications/With <Human>.app/Contents/MacOS"),
        );
        assert!(plist.contains("<string>--engine</string>"));
        assert!(plist.contains("<key>WITHHUMAN_ENGINE_BIN</key>"));
        assert!(plist.contains("With &lt;Human&gt;.app"));
        assert!(plist.contains("<key>SuccessfulExit</key>\n    <false/>"));
    }
}
