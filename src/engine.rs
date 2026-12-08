//! What the first launch sets up: the Jev key, checked against Jev before it is kept, and the
//! engine, either started on this Mac from its folder (withhuman-core) or reached on a server.

use std::collections::HashMap;
use std::fs;
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::{Arc, Mutex};

use serde::{Deserialize, Serialize};
use serde_json::json;

/// Where the engine asks Jev, as withhuman-core's decision service does (`JEV_URL`).
fn jev_url() -> String {
    std::env::var("JEV_URL").unwrap_or_else(|_| "https://api.typesafe.ai".into())
}

/// The address of a Jev the person runs themselves (`로컬 Jev`), as the engine takes it: any
/// `https://` address, or `http://` only to this machine (127.x, `::1`, `localhost`), which is
/// all withhuman-core accepts unencrypted. Given without its trailing `/`.
pub fn local_jev_url(text: &str) -> Result<String, String> {
    let text = text.trim().trim_end_matches('/');
    if text.is_empty() {
        return Err("로컬 Jev 주소를 넣어 주세요.".into());
    }
    let url = reqwest::Url::parse(text).map_err(|_| format!("주소 형식이 아닙니다: {text}"))?;
    let host = url.host_str().unwrap_or_default();
    let loopback = host.eq_ignore_ascii_case("localhost")
        || host
            .trim_start_matches('[')
            .trim_end_matches(']')
            .parse::<std::net::IpAddr>()
            .is_ok_and(|ip| ip.is_loopback());
    match url.scheme() {
        _ if host.is_empty() => Err(format!("주소 형식이 아닙니다: {text}")),
        "https" => Ok(text.to_owned()),
        "http" if loopback => Ok(text.to_owned()),
        "http" => Err(
            "http 주소는 이 기기(127.0.0.1, localhost)만 됩니다. 다른 곳은 https로 넣어 주세요."
                .into(),
        ),
        _ => Err(format!("주소 형식이 아닙니다: {text}")),
    }
}

/// Where JevStyle answers (withhuman-core's `JevPreset::JEVSTYLE`).
const JEVSTYLE_URL: &str = "https://api.jevstyle.com";
/// The model JevStyle answers with (the same preset's): shown, never sent to the engine.
pub const JEVSTYLE_MODEL: &str = "jev-style-2b-decision-v4";
/// The model the key is checked with at Jev (the engine's default, `own::DEFAULT_MODEL`).
const JEV_MODEL: &str = "jev-1.14.0";

/// The service a Jev API key belongs to: Jev's own (`api.typesafe.ai`), or JevStyle
/// (`api.jevstyle.com`), whose preset withhuman-core applies (`DECISION_PROVIDER=jevstyle`).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Service {
    #[default]
    Jev,
    JevStyle,
}

#[cfg_attr(feature = "admin", allow(dead_code))]
impl Service {
    pub fn as_str(self) -> &'static str {
        match self {
            Service::Jev => "jev",
            Service::JevStyle => "jevstyle",
        }
    }
}

/// Whether Jev takes the key, and whose it is. A request with no questions costs nothing: Jev
/// answers 401 for a key it does not know and 422 (no questions) for one it does, the key being
/// checked first. A key Jev refuses is asked of JevStyle the same way: the one that takes it is
/// the key's service.
///
/// With `local`, the address of a Jev the person runs, the same request goes there with the
/// placeholder key the engine sends it (`own::LOCAL_KEY`): it answers is enough, unless it
/// refuses that key or has no `/v1/systemone`.
pub async fn check_jev(
    client: &reqwest::Client,
    key: &str,
    local: Option<&str>,
) -> Result<Service, String> {
    if let Some(local) = local {
        return check_local_jev(client, local).await.map(|()| Service::Jev);
    }
    check_key(client, key, &jev_url(), JEVSTYLE_URL).await
}

/// `check_jev` for a key, Jev at `jev` and JevStyle at `jevstyle`.
async fn check_key(
    client: &reqwest::Client,
    key: &str,
    jev: &str,
    jevstyle: &str,
) -> Result<Service, String> {
    let key = key.trim();
    if key.is_empty() {
        return Err("Jev API 키를 넣어 주세요.".into());
    }
    match ask_key(client, key, jev, JEV_MODEL).await? {
        401 | 403 => {}
        status => return key_answer(status).map(|()| Service::Jev),
    }
    key_answer(ask_key(client, key, jevstyle, JEVSTYLE_MODEL).await?).map(|()| Service::JevStyle)
}

/// The empty request to the service at `base`, answered with its status.
async fn ask_key(
    client: &reqwest::Client,
    key: &str,
    base: &str,
    model: &str,
) -> Result<u16, String> {
    let url = format!("{}/v1/systemone", base.trim_end_matches('/'));
    let response = client
        .post(&url)
        .bearer_auth(key)
        .json(&json!({"model": model, "state": {}, "questions": {}}))
        .send()
        .await
        .map_err(|e| format!("Jev({url})에 닿지 못했습니다. 인터넷 연결을 확인해 주세요. ({e})"))?;
    Ok(response.status().as_u16())
}

/// What a service's answer to the empty request says of the key.
fn key_answer(status: u16) -> Result<(), String> {
    match status {
        200..=299 | 400 | 422 => Ok(()),
        401 | 403 => Err("Jev가 이 키를 받지 않았습니다. 키를 다시 확인해 주세요.".into()),
        429 => Err("Jev에 요청이 너무 많습니다. 잠시 뒤 다시 확인해 주세요.".into()),
        status => Err(format!(
            "Jev가 예상하지 못한 응답을 보냈습니다 (HTTP {status})."
        )),
    }
}

/// A Jev the person runs: its address checked, then asked as the engine will ask it.
async fn check_local_jev(client: &reqwest::Client, address: &str) -> Result<(), String> {
    let base = local_jev_url(address)?;
    let url = format!("{base}/v1/systemone");
    let response = client
        .post(&url)
        .bearer_auth(LOCAL_KEY)
        .json(&json!({"model": "jev-1.14.0", "state": {}, "questions": {}}))
        .timeout(std::time::Duration::from_secs(5))
        .send()
        .await
        .map_err(|e| format!("로컬 Jev({base})에 닿지 못했습니다. ({e})"))?;
    local_answer(response.status().as_u16())
}

/// The models a Jev the person runs serves (`GET /v1/models`), by name, asked with the key the
/// engine sends it: its own, rather than Jev's, so a local server (Ollaya's `laya`, say) can be
/// picked.
#[cfg_attr(feature = "admin", allow(dead_code))]
pub async fn local_jev_models(
    client: &reqwest::Client,
    address: &str,
) -> Result<Vec<String>, String> {
    let base = local_jev_url(address)?;
    let url = format!("{base}/v1/models");
    let response = client
        .get(&url)
        .bearer_auth(LOCAL_KEY)
        .timeout(std::time::Duration::from_secs(5))
        .send()
        .await
        .map_err(|e| format!("로컬 Jev({base})에 닿지 못했습니다. ({e})"))?;
    if !response.status().is_success() {
        return Err(format!(
            "로컬 Jev 모델 목록 HTTP {}",
            response.status().as_u16()
        ));
    }
    let body: serde_json::Value = response.json().await.map_err(|e| e.to_string())?;
    Ok(model_names(&body))
}

/// The names in a `/v1/models` answer (`{"models": [{"name": …}]}`).
fn model_names(body: &serde_json::Value) -> Vec<String> {
    body["models"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|m| m["name"].as_str().map(str::to_owned))
        .collect()
}

/// What a local Jev's answer to the empty request says.
fn local_answer(status: u16) -> Result<(), String> {
    match status {
        200..=299 | 400 | 422 => Ok(()),
        401 | 403 => Err(format!("로컬 Jev가 키를 요구합니다 (HTTP {status}).")),
        404 | 405 => Err(format!(
            "이 주소에 /v1/systemone이 없습니다 (HTTP {status})."
        )),
        status => Err(format!(
            "로컬 Jev가 예상하지 못한 응답을 보냈습니다 (HTTP {status})."
        )),
    }
}

/// The key the engine sends a local Jev that asks for none: withhuman-core asks Jev only with a
/// key, and a local Jev is given this one.
pub const LOCAL_KEY: &str = "local";

/// Has a local Jev load `model` by asking it one question, so the engine's first Call does not
/// wait for the load (seconds to half a minute for a model of a few GB, past the engine's 10 s).
/// A server not up yet (a login, a restart) is asked again until `patience` has gone by.
#[cfg_attr(feature = "admin", allow(dead_code))]
pub async fn warm_local_jev(
    client: &reqwest::Client,
    address: &str,
    model: &str,
    patience: std::time::Duration,
) -> Result<std::time::Duration, String> {
    let base = local_jev_url(address)?;
    let url = format!("{base}/v1/systemone");
    let body = json!({
        "model": model,
        "state": {"action": "ls"},
        "questions": {"warm": {
            "type": "noul",
            "instructions": "Does `action` only read?",
            "criteria": {"true": "It only reads.", "false": "It changes something."},
        }},
    });
    let began = std::time::Instant::now();
    loop {
        let asked = std::time::Instant::now();
        let response = client
            .post(&url)
            .bearer_auth(LOCAL_KEY)
            .json(&body)
            .timeout(std::time::Duration::from_secs(180))
            .send()
            .await;
        match response {
            Ok(r) if r.status().is_success() => return Ok(asked.elapsed()),
            Ok(r) => return Err(format!("로컬 Jev({base}) HTTP {}", r.status().as_u16())),
            Err(e) if began.elapsed() >= patience => {
                return Err(format!("로컬 Jev({base})에 닿지 못했습니다. ({e})"));
            }
            Err(_) => tokio::time::sleep(std::time::Duration::from_secs(5)).await,
        }
    }
}

/// The models Jev serves the key (`GET /v1/models`), by name.
#[cfg_attr(feature = "admin", allow(dead_code))]
pub async fn jev_models(client: &reqwest::Client, key: &str) -> Result<Vec<String>, String> {
    let url = format!("{}/v1/models", jev_url().trim_end_matches('/'));
    let response = client
        .get(&url)
        .bearer_auth(key.trim())
        .send()
        .await
        .map_err(|e| format!("Jev({url})에 닿지 못했습니다. ({e})"))?;
    if !response.status().is_success() {
        return Err(format!("Jev 모델 목록 HTTP {}", response.status().as_u16()));
    }
    let body: serde_json::Value = response.json().await.map_err(|e| e.to_string())?;
    Ok(model_names(&body))
}

/// The engine's folder on this Mac: `WITHHUMAN_CORE`, else `~/withhuman-core`, if it holds the
/// engine's compose file.
pub fn find_dir() -> Option<PathBuf> {
    let home = dirs::home_dir();
    std::env::var_os("WITHHUMAN_CORE")
        .map(PathBuf::from)
        .into_iter()
        .chain(home.map(|h| h.join("withhuman-core")))
        .find(|d| is_engine_dir(d))
}

/// A folder with withhuman-core's compose file for a personal Docker host.
pub fn is_engine_dir(dir: &Path) -> bool {
    fs::read_to_string(dir.join("compose.yaml"))
        .is_ok_and(|t| t.contains("decision:") && t.contains("generator:"))
}

/// `KEY=VALUE` lines of the folder's `.env`, without comments or quotes.
pub fn read_env(dir: &Path) -> HashMap<String, String> {
    let text = fs::read_to_string(dir.join(".env")).unwrap_or_default();
    parse_env(&text)
}

fn parse_env(text: &str) -> HashMap<String, String> {
    text.lines()
        .map(str::trim)
        .filter(|l| !l.is_empty() && !l.starts_with('#'))
        .filter_map(|l| l.strip_prefix("export ").unwrap_or(l).split_once('='))
        .map(|(k, v)| {
            let v = v.trim();
            let v = v
                .strip_prefix('"')
                .and_then(|v| v.strip_suffix('"'))
                .or_else(|| v.strip_prefix('\'').and_then(|v| v.strip_suffix('\'')))
                .unwrap_or(v);
            (k.trim().to_owned(), v.to_owned())
        })
        .collect()
}

/// The port Neo4j's HTTP is published on, on loopback, by the folder's own override file.
fn published_port(dir: &Path) -> Option<u16> {
    let text = fs::read_to_string(dir.join("compose.override.yaml")).ok()?;
    text.lines().find_map(|l| {
        let l = l.trim().trim_start_matches('-').trim().trim_matches('"');
        let rest = l.strip_prefix("127.0.0.1:")?;
        let (port, target) = rest.split_once(':')?;
        (target == "7474").then(|| port.parse().ok()).flatten()
    })
}

/// The port the viewer reads Neo4j on when it starts the engine itself: the folder's override
/// file's, else the viewer's own override (7476).
pub fn neo4j_port(dir: &Path) -> u16 {
    published_port(dir).unwrap_or(VIEWER_PORT)
}

const VIEWER_PORT: u16 = 7476;

/// Docker's command line: a Mac app started from Finder does not get the shell's PATH.
fn docker() -> Option<PathBuf> {
    let found = std::env::var_os("PATH")
        .map(|p| {
            std::env::split_paths(&p)
                .map(|d| d.join("docker"))
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();
    found
        .into_iter()
        .chain(
            [
                "/usr/local/bin/docker",
                "/opt/homebrew/bin/docker",
                "/Applications/Docker.app/Contents/Resources/bin/docker",
            ]
            .map(PathBuf::from),
        )
        .find(|p| p.is_file())
}

/// What starting the engine needs besides the Jev key, read from the folder: its `.env`'s
/// image tag and Neo4j password, with withhuman-core's defaults when it has none.
pub struct Local {
    pub dir: PathBuf,
    pub password: String,
    pub port: u16,
    image_tag: String,
}

impl Local {
    pub fn read(dir: &Path) -> Result<Self, String> {
        if !is_engine_dir(dir) {
            return Err(format!(
                "{}에서 엔진(withhuman-core)의 compose.yaml을 찾지 못했습니다.",
                dir.display()
            ));
        }
        let env = read_env(dir);
        let get = |k: &str, d: &str| {
            env.get(k)
                .filter(|v| !v.is_empty())
                .cloned()
                .unwrap_or_else(|| d.to_owned())
        };
        Ok(Self {
            dir: dir.to_owned(),
            password: get("NEO4J_PASSWORD", "withhuman-e2e"),
            port: neo4j_port(dir),
            image_tag: get("IMAGE_TAG", "edge"),
        })
    }

    /// `docker compose up -d` in the folder, the Jev key given to the decision service. Each
    /// line Docker prints goes to `log`. Blocks until Docker is done.
    pub fn up(&self, jev_key: &str, log: &Arc<Mutex<Vec<String>>>) -> Result<(), String> {
        let docker = docker().ok_or(
            "Docker를 찾지 못했습니다. Docker Desktop을 설치하고 켠 다음 다시 시도해 주세요.",
        )?;
        let mut files = vec!["compose.yaml".to_owned()];
        if self.dir.join("compose.override.yaml").is_file() {
            files.push("compose.override.yaml".into());
        }
        if published_port(&self.dir).is_none() {
            files.push(viewer_override()?.display().to_string());
        }
        let mut args = vec!["compose".to_owned()];
        for f in &files {
            args.push("-f".into());
            args.push(f.clone());
        }
        args.extend(["up", "-d"].map(String::from));
        push(log, format!("$ docker {}", args.join(" ")));
        let mut child = Command::new(&docker)
            .args(&args)
            .current_dir(&self.dir)
            .env("JEV_API_KEY", jev_key.trim())
            .env("NEO4J_PASSWORD", &self.password)
            .env("IMAGE_TAG", &self.image_tag)
            // Docker's helpers (credentials, compose) sit beside it.
            .env("PATH", path_with(&docker))
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|e| format!("Docker를 실행하지 못했습니다: {e}"))?;
        // Compose reports progress on stderr; read both so neither pipe fills up.
        let out = child.stdout.take().map(|s| {
            let log = log.clone();
            std::thread::spawn(move || {
                BufReader::new(s)
                    .lines()
                    .map_while(Result::ok)
                    .for_each(|l| push(&log, l))
            })
        });
        if let Some(err) = child.stderr.take() {
            BufReader::new(err)
                .lines()
                .map_while(Result::ok)
                .for_each(|l| push(log, l));
        }
        if let Some(t) = out {
            let _ = t.join();
        }
        let status = child.wait().map_err(|e| e.to_string())?;
        if status.success() {
            Ok(())
        } else {
            let last = log
                .lock()
                .map(|l| l.last().cloned().unwrap_or_default())
                .unwrap_or_default();
            Err(format!(
                "엔진을 띄우지 못했습니다. Docker Desktop이 켜져 있는지 확인해 주세요. ({last})"
            ))
        }
    }
}

fn push(log: &Arc<Mutex<Vec<String>>>, line: String) {
    let line = line.trim().to_owned();
    if !line.is_empty()
        && let Ok(mut l) = log.lock()
    {
        l.push(line);
    }
}

/// PATH with Docker's own folder and the usual tool folders in front.
fn path_with(docker: &Path) -> String {
    let mut dirs: Vec<PathBuf> = docker.parent().map(Path::to_path_buf).into_iter().collect();
    dirs.extend(["/usr/local/bin", "/opt/homebrew/bin", "/usr/bin", "/bin"].map(PathBuf::from));
    if let Some(p) = std::env::var_os("PATH") {
        dirs.extend(std::env::split_paths(&p));
    }
    std::env::join_paths(dirs)
        .map(|p| p.to_string_lossy().into_owned())
        .unwrap_or_default()
}

/// The viewer's own override for a folder without one: Neo4j's HTTP on loopback, for the viewer.
fn viewer_override() -> Result<PathBuf, String> {
    let path = crate::api::config_dir().join("engine.override.yaml");
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    let text = format!(
        "# Written by WithHuman Viewer: Neo4j's HTTP port on loopback, for the viewer.\nservices:\n  neo4j:\n    ports:\n      - \"127.0.0.1:{VIEWER_PORT}:7474\"\n"
    );
    fs::write(&path, text).map_err(|e| e.to_string())?;
    Ok(path)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_env_file_is_read_without_comments_or_quotes() {
        let env = parse_env(
            "# c\nIMAGE_TAG=edge\nNEO4J_PASSWORD=\"p w\"\nexport JEV_API_KEY='k'\n\nBAD\n",
        );
        assert_eq!(env["IMAGE_TAG"], "edge");
        assert_eq!(env["NEO4J_PASSWORD"], "p w");
        assert_eq!(env["JEV_API_KEY"], "k");
        assert!(!env.contains_key("BAD"));
    }

    #[test]
    fn the_published_port_comes_from_the_override() {
        let dir = std::env::temp_dir().join(format!("wh-engine-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        fs::write(
            dir.join("compose.override.yaml"),
            "services:\n  neo4j:\n    ports:\n      - \"127.0.0.1:7476:7474\"\n",
        )
        .unwrap();
        assert_eq!(published_port(&dir), Some(7476));
        fs::remove_dir_all(&dir).unwrap();
        assert_eq!(published_port(&dir), None);
    }

    #[test]
    fn a_local_jev_is_https_anywhere_or_http_on_this_machine() {
        for ok in [
            "http://127.0.0.1:8000",
            "http://127.0.0.1:8000/",
            "http://localhost:8000",
            "http://[::1]:8000",
            "http://127.1.2.3",
            "https://jev.example.com",
        ] {
            assert!(local_jev_url(ok).is_ok(), "{ok}");
        }
        assert_eq!(
            local_jev_url(" http://127.0.0.1:8000/ ").unwrap(),
            "http://127.0.0.1:8000"
        );
        for bad in [
            "",
            "127.0.0.1:8000",
            "http://192.168.0.5:8000",
            "http://jev.example.com",
            "ftp://127.0.0.1",
            "http://localhost.evil.com",
        ] {
            assert!(local_jev_url(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn a_local_jev_answers_unless_it_refuses_or_is_not_there() {
        for ok in [200, 400, 422] {
            assert!(local_answer(ok).is_ok());
        }
        for bad in [401, 403, 404, 405, 500] {
            assert!(local_answer(bad).is_err());
        }
    }

    /// A server on this machine answering every request with `status`, once per request.
    fn answering(status: &'static str) -> String {
        use std::io::{Read, Write};
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let at = format!("http://{}", listener.local_addr().unwrap());
        std::thread::spawn(move || {
            for mut stream in listener.incoming().flatten() {
                let mut buf = [0u8; 4096];
                let _ = stream.read(&mut buf);
                let _ = write!(
                    stream,
                    "HTTP/1.1 {status}\r\ncontent-length: 0\r\nconnection: close\r\n\r\n"
                );
            }
        });
        at
    }

    #[tokio::test]
    async fn a_local_jev_is_checked_by_asking_it() {
        let client = reqwest::Client::new();
        let up = answering("422 Unprocessable Entity");
        assert!(check_jev(&client, "", Some(&up)).await.is_ok());
        let wrong = answering("404 Not Found");
        assert!(check_jev(&client, "", Some(&wrong)).await.is_err());
        // Nothing listening there.
        let closed = {
            let l = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
            format!("http://{}", l.local_addr().unwrap())
        };
        assert!(check_jev(&client, "", Some(&closed)).await.is_err());
        assert!(
            check_jev(&client, "", Some("http://10.0.0.1:8000"))
                .await
                .is_err()
        );
    }

    #[tokio::test]
    async fn a_key_jev_refuses_is_asked_of_jevstyle() {
        let client = reqwest::Client::new();
        let refuses = answering("401 Unauthorized");
        let takes = answering("422 Unprocessable Entity");
        assert_eq!(
            check_key(&client, "k", &takes, &refuses).await,
            Ok(Service::Jev)
        );
        assert_eq!(
            check_key(&client, "k", &refuses, &takes).await,
            Ok(Service::JevStyle)
        );
        assert!(check_key(&client, "k", &refuses, &refuses).await.is_err());
        // Jev down is not a refusal: JevStyle is not asked.
        let broken = answering("500 Internal Server Error");
        assert!(check_key(&client, "k", &broken, &takes).await.is_err());
        assert!(check_key(&client, " ", &takes, &takes).await.is_err());
    }
}
