//! Codex runs a hooks file's hooks only once each is trusted, by its hash, in the user's config
//! (`hooks.state`), and again after the file changes; a project folder's only once Codex trusts
//! the folder too. Installing WithHuman's hooks from the app is the user's yes to them, so the
//! app trusts them as Codex's own `/hooks` does: Codex works the hashes out (`codex app-server`,
//! `hooks/list`) and writes them (`config/batchWrite`), the app never hashing them itself.

use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Stdio};
use std::sync::mpsc::{Receiver, channel};
use std::time::{Duration, Instant};

use serde_json::{Value, json};

/// Whether Codex runs WithHuman's hooks in a hooks file.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Trust {
    /// Every one trusted and on.
    Runs,
    /// Some not trusted, changed since they were, or turned off.
    Needed,
    /// In a folder Codex does not trust yet: it asks when the folder is first opened in it, and
    /// the hooks, trusted already, run from then on.
    Folder,
    /// No Codex here to ask, or it did not answer.
    Unknown,
}

impl Trust {
    /// The name the hooks page knows it by.
    pub fn key(self) -> &'static str {
        match self {
            Trust::Runs => "runs",
            Trust::Needed => "needed",
            Trust::Folder => "folder",
            Trust::Unknown => "unknown",
        }
    }

    /// What an install ended with, when the hooks went in but do not run yet: whether that is
    /// all right (Codex asks for the folder itself) and its label.
    pub fn after_install(self) -> Option<(bool, &'static str)> {
        let t = crate::lang::t;
        match self {
            Trust::Runs => None,
            Trust::Folder => Some((
                true,
                t(
                    "설치됨 · Codex 폴더 신뢰 대기",
                    "Installed · awaiting folder trust in Codex",
                ),
            )),
            Trust::Needed => Some((false, t("Codex 훅 신뢰 필요", "Trust needed in Codex"))),
            Trust::Unknown => Some((false, t("Codex 신뢰 확인 안 됨", "Codex trust not checked"))),
        }
    }
}

/// How long Codex is given to answer.
const WAIT: Duration = Duration::from_secs(20);

/// Codex's command: on `PATH` (the CLI), else where its installers put it, else inside its
/// desktop app (a Store app on Windows), which is all some have.
fn program() -> Option<PathBuf> {
    let names: &[&str] = if cfg!(windows) {
        &["codex.exe", "codex.cmd"]
    } else {
        &["codex"]
    };
    let mut places: Vec<PathBuf> = std::env::split_paths(&crate::hooks::agent_path())
        .flat_map(|d| names.iter().map(move |n| d.join(n)))
        .collect();
    if cfg!(windows) {
        if let Some(local) = dirs::data_local_dir() {
            places.push(local.join("Programs/OpenAI/Codex/bin/codex.exe"));
        }
        let apps = std::env::var_os("ProgramFiles")
            .map(PathBuf::from)
            .unwrap_or_else(|| PathBuf::from("C:\\Program Files"))
            .join("WindowsApps");
        let mut store: Vec<PathBuf> = std::fs::read_dir(apps)
            .into_iter()
            .flatten()
            .flatten()
            .filter(|e| e.file_name().to_string_lossy().starts_with("OpenAI.Codex_"))
            .map(|e| e.path().join("app/resources/codex.exe"))
            .collect();
        // The newest version last, by its name (`OpenAI.Codex_26.1201...`).
        store.sort();
        places.extend(store.into_iter().rev());
    }
    if cfg!(target_os = "macos") {
        places.push(PathBuf::from(
            "/Applications/Codex.app/Contents/Resources/codex",
        ));
        if let Some(home) = dirs::home_dir() {
            places.push(home.join("Applications/Codex.app/Contents/Resources/codex"));
        }
    }
    places.into_iter().find(|p| p.is_file())
}

/// The user's Codex home, `$CODEX_HOME` else `~/.codex`, where its hooks file for every folder is.
pub fn home() -> Option<PathBuf> {
    std::env::var_os("CODEX_HOME")
        .filter(|h| !h.is_empty())
        .map(PathBuf::from)
        .or_else(|| Some(dirs::home_dir()?.join(".codex")))
}

/// A running `codex app-server`, spoken to a line of JSON at a time; stopped when dropped.
struct Server {
    child: Child,
    stdin: ChildStdin,
    lines: Receiver<String>,
    next: u64,
}

impl Server {
    /// Starts one, with `home` as its Codex home when given.
    fn start(program: &Path, home: Option<&Path>) -> Result<Server, String> {
        let mut command = crate::hooks::command(program);
        command
            .arg("app-server")
            .env("PATH", crate::hooks::agent_path())
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null());
        if let Some(home) = home {
            command.env("CODEX_HOME", home);
        }
        let mut child = command.spawn().map_err(|e| e.to_string())?;
        let (Some(stdin), Some(stdout)) = (child.stdin.take(), child.stdout.take()) else {
            let _ = child.kill();
            return Err("no pipe".into());
        };
        let (tx, lines) = channel();
        std::thread::spawn(move || {
            for line in BufReader::new(stdout).lines() {
                let Ok(line) = line else { break };
                if tx.send(line).is_err() {
                    break;
                }
            }
        });
        let mut server = Server {
            child,
            stdin,
            lines,
            next: 0,
        };
        server.call(
            "initialize",
            json!({
                "clientInfo": {
                    "name": "withhuman_viewer",
                    "title": "WithHuman",
                    "version": env!("CARGO_PKG_VERSION"),
                },
                "capabilities": null,
            }),
        )?;
        server.send(&json!({ "method": "initialized" }))?;
        Ok(server)
    }

    fn send(&mut self, message: &Value) -> Result<(), String> {
        writeln!(self.stdin, "{message}")
            .and_then(|()| self.stdin.flush())
            .map_err(|e| e.to_string())
    }

    /// Asks it `method`; its answer, or what it said went wrong.
    fn call(&mut self, method: &str, params: Value) -> Result<Value, String> {
        self.next += 1;
        let id = self.next;
        self.send(&json!({ "id": id, "method": method, "params": params }))?;
        let until = Instant::now() + WAIT;
        loop {
            let left = until
                .checked_duration_since(Instant::now())
                .ok_or("no answer")?;
            let line = self.lines.recv_timeout(left).map_err(|e| e.to_string())?;
            let Ok(message) = serde_json::from_str::<Value>(&line) else {
                continue;
            };
            // Its own requests and notices carry a method; an answer does not.
            if message.get("method").is_some() || message["id"] != json!(id) {
                continue;
            }
            if let Some(error) = message.get("error") {
                return Err(error["message"].as_str().unwrap_or("error").to_owned());
            }
            return Ok(message["result"].clone());
        }
    }

    /// The WithHuman hooks Codex finds in `file`, working in `cwd`.
    fn ours(&mut self, cwd: &Path, file: &Path) -> Result<Vec<Value>, String> {
        let listed = self.call("hooks/list", json!({ "cwds": [cwd] }))?;
        Ok(ours_in(&listed, file))
    }
}

impl Drop for Server {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

fn same_file(a: &Path, b: &Path) -> bool {
    match (std::fs::canonicalize(a), std::fs::canonicalize(b)) {
        (Ok(a), Ok(b)) => a == b,
        _ => a == b,
    }
}

/// The hooks of `hooks/list`'s answer that are WithHuman's, in `file`.
fn ours_in(listed: &Value, file: &Path) -> Vec<Value> {
    listed["data"]
        .as_array()
        .into_iter()
        .flatten()
        .flat_map(|entry| entry["hooks"].as_array().into_iter().flatten())
        .filter(|h| {
            h["sourcePath"]
                .as_str()
                .is_some_and(|p| same_file(Path::new(p), file))
                && h["command"]
                    .as_str()
                    .is_some_and(|c| c.to_lowercase().contains("withhuman"))
        })
        .cloned()
        .collect()
}

/// Whether Codex runs a hook as it is: trusted (or set by an administrator) and on.
fn runs(hook: &Value) -> bool {
    matches!(hook["trustStatus"].as_str(), Some("trusted" | "managed"))
        && hook["enabled"].as_bool() != Some(false)
}

/// What Codex makes of WithHuman's hooks it found: none found means a folder it does not read
/// yet (`folder` given) or nothing it knows of.
fn verdict(hooks: &[Value], folder: bool) -> Trust {
    if hooks.is_empty() {
        if folder {
            Trust::Folder
        } else {
            Trust::Unknown
        }
    } else if hooks.iter().all(runs) {
        Trust::Runs
    } else {
        Trust::Needed
    }
}

/// The `hooks.state` lines that trust `hooks` as they are now and turn them on.
fn trusted_state(hooks: &[Value]) -> serde_json::Map<String, Value> {
    hooks
        .iter()
        .filter(|h| !runs(h))
        .filter_map(|h| {
            let key = h["key"].as_str()?;
            let hash = h["currentHash"].as_str()?;
            Some((
                key.to_owned(),
                json!({ "trusted_hash": hash, "enabled": true }),
            ))
        })
        .collect()
}

/// A TOML string, quoted.
fn toml_string(text: &str) -> String {
    let mut out = String::from("\"");
    for c in text.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            c if c.is_control() => out.push_str(&format!("\\u{:04X}", c as u32)),
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

/// WithHuman's hooks in a folder Codex does not trust yet, which it leaves out of its list: as
/// a Codex home of their own, one that trusts the folder, finds them. A hook's hash is of the
/// hook alone, so they are the same there as in the user's.
fn ours_apart(program: &Path, folder: &Path, file: &Path) -> Result<Vec<Value>, String> {
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or_default();
    let home = std::env::temp_dir().join(format!("withhuman-codex-{}-{nanos}", std::process::id()));
    std::fs::create_dir_all(&home).map_err(|e| e.to_string())?;
    let found = std::fs::write(
        home.join("config.toml"),
        format!(
            "[projects.{}]\ntrust_level = \"trusted\"\n",
            toml_string(&folder.display().to_string())
        ),
    )
    .map_err(|e| e.to_string())
    .and_then(|()| {
        let mut server = Server::start(program, Some(&home))?;
        server.ours(folder, file)
    });
    // Codex's files there may be let go of a moment after it stops.
    for _ in 0..10 {
        if std::fs::remove_dir_all(&home).is_ok() || !home.exists() {
            break;
        }
        std::thread::sleep(Duration::from_millis(100));
    }
    found
}

fn cwd_of(folder: Option<&Path>) -> Option<PathBuf> {
    folder.map(Path::to_path_buf).or_else(dirs::home_dir)
}

/// Whether Codex runs WithHuman's hooks in `file`: a project's (`folder` given) or the user's.
/// Blocks while Codex is asked.
pub fn status(file: &Path, folder: Option<&Path>) -> Trust {
    let (Some(program), Some(cwd)) = (program(), cwd_of(folder)) else {
        return Trust::Unknown;
    };
    Server::start(&program, None)
        .and_then(|mut s| s.ours(&cwd, file))
        .map(|hooks| verdict(&hooks, folder.is_some()))
        .unwrap_or(Trust::Unknown)
}

/// Trusts WithHuman's hooks in `file` (a project's, `folder` given, or the user's) and turns
/// them on, in a folder Codex does not trust yet too, so they run once it does; what Codex
/// makes of them after. Blocks while Codex is asked.
pub fn trust(file: &Path, folder: Option<&Path>) -> Trust {
    let (Some(program), Some(cwd)) = (program(), cwd_of(folder)) else {
        return Trust::Unknown;
    };
    let Ok(mut server) = Server::start(&program, None) else {
        return Trust::Unknown;
    };
    let Ok(listed) = server.ours(&cwd, file) else {
        return Trust::Unknown;
    };
    let hooks = match folder {
        Some(folder) if listed.is_empty() => ours_apart(&program, folder, file).unwrap_or_default(),
        _ => listed,
    };
    let state = trusted_state(&hooks);
    if !state.is_empty() {
        let wrote = server.call(
            "config/batchWrite",
            json!({
                "edits": [{
                    "keyPath": "hooks.state",
                    "value": state,
                    "mergeStrategy": "upsert",
                }],
                "reloadUserConfig": true,
            }),
        );
        if wrote.is_err() {
            return Trust::Unknown;
        }
    }
    match server.ours(&cwd, file) {
        Ok(after) if after.is_empty() && hooks.is_empty() => Trust::Unknown,
        Ok(after) => verdict(&after, folder.is_some()),
        Err(_) => Trust::Unknown,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn hook(file: &str, status: &str, enabled: bool) -> Value {
        json!({
            "key": format!("{file}:stop:0:0"),
            "sourcePath": file,
            "command": "python3 \"x/.codex/withhuman/withhuman-hook.py\"",
            "trustStatus": status,
            "enabled": enabled,
            "currentHash": "sha256:ab",
        })
    }

    #[test]
    fn only_withhuman_hooks_of_the_file() {
        let file = std::env::temp_dir().join("withhuman-codex-test-hooks.json");
        let path = file.display().to_string();
        let mut other = hook(&path, "untrusted", true);
        other["command"] = json!("echo hi");
        let listed = json!({ "data": [{ "hooks": [
            hook(&path, "untrusted", true),
            other,
            hook("C:/elsewhere/hooks.json", "untrusted", true),
        ] }] });
        assert_eq!(ours_in(&listed, &file).len(), 1);
    }

    #[test]
    fn runs_once_trusted_and_on() {
        let f = "C:/p/.codex/hooks.json";
        assert_eq!(verdict(&[hook(f, "trusted", true)], true), Trust::Runs);
        assert_eq!(verdict(&[hook(f, "managed", true)], false), Trust::Runs);
        assert_eq!(
            verdict(&[hook(f, "trusted", true), hook(f, "modified", true)], true),
            Trust::Needed
        );
        assert_eq!(verdict(&[hook(f, "trusted", false)], true), Trust::Needed);
        assert_eq!(verdict(&[], true), Trust::Folder);
        assert_eq!(verdict(&[], false), Trust::Unknown);
    }

    #[test]
    fn trusts_what_does_not_run() {
        let f = "C:/p/.codex/hooks.json";
        let state = trusted_state(&[hook(f, "trusted", true), hook(f, "untrusted", true)]);
        assert_eq!(state.len(), 1);
        assert_eq!(
            state[&format!("{f}:stop:0:0")],
            json!({ "trusted_hash": "sha256:ab", "enabled": true })
        );
    }

    #[test]
    fn quotes_a_windows_folder() {
        assert_eq!(
            toml_string("C:\\Users\\a \"b\""),
            "\"C:\\\\Users\\\\a \\\"b\\\"\""
        );
    }
}
