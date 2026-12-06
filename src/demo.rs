//! The demo graph: the API's answers stored whole in `mock/fixture.json`, so the app can be
//! tried, and its screens worked on, without Neo4j. The fixture ships inside the app;
//! `VIEWER_FIXTURE` points at another one, such as a graph the engine's tests exported.

use serde_json::{Map, Value, json};

use crate::graph::{ApiError, check_idle};
use crate::metro::IRREVERSIBLE;
use crate::model::parse_json;

/// What the sessions query counts from a session's Calls (`graph::SESSIONS`), from its graph:
/// allowed Calls hard to undo, Calls with no decision, Calls stopped for an instruction a tool
/// result held, and the mode
/// of the last decision.
fn attention(graph: &Value) -> Value {
    let calls: Vec<&Map<String, Value>> = graph["nodes"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|n| n["kind"] == "Call")
        .filter_map(|n| n["props"].as_object())
        .collect();
    let trace = |c: &Map<String, Value>| parse_json(c.get("trace_json"));
    let risky = calls
        .iter()
        .filter(|c| c.get("decision").and_then(Value::as_str) == Some("ALLOW"))
        .filter(|c| {
            trace(c)["deviation"]["irreversible"]
                .as_f64()
                .is_some_and(|p| p >= IRREVERSIBLE)
        })
        .count();
    let undecided = calls
        .iter()
        .filter(|c| c.get("decision").is_none_or(Value::is_null))
        .count();
    let told_stopped = calls
        .iter()
        .filter(|c| {
            matches!(
                c.get("decision").and_then(Value::as_str),
                Some("DENY" | "REVIEW")
            )
        })
        .filter(|c| {
            let t = trace(c);
            t["link"] == "segment" && t["check"]["instructed_by_result"] == true
        })
        .count();
    let mode = calls
        .iter()
        .filter(|c| c.get("decision_mode").is_some_and(Value::is_string))
        .max_by_key(|c| c.get("decided_at").and_then(Value::as_i64))
        .and_then(|c| c.get("decision_mode").cloned());
    // Each intent stated and the Calls made under it, as the database query gives them.
    let mut nodes: Vec<&Value> = graph["nodes"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|n| n["kind"] == "Intent" || n["kind"] == "Call")
        .collect();
    nodes.sort_by_key(|n| n["props"]["order"].as_i64());
    let mut intents: Vec<(Value, i64)> = Vec::new();
    for n in nodes {
        if n["kind"] == "Intent" {
            if n["props"]["intent"].is_string() {
                intents.push((n["props"]["intent"].clone(), 0));
            }
        } else if let Some((_, calls)) = intents.last_mut() {
            *calls += 1;
        }
    }
    json!({"risky": risky, "undecided": undecided, "told_stopped": told_stopped, "mode": mode, "intents": intents})
}

#[cfg_attr(not(feature = "admin"), allow(dead_code))]
mod mcp;

// The bundled demo is the security team's alone (and the tests'): the developer's app reads only
// the engine it is set up with.
#[cfg(any(feature = "admin", test))]
static FIXTURE: &str = include_str!("../mock/fixture.json");
#[cfg(not(any(feature = "admin", test)))]
static FIXTURE: &str = "{}";
/// A made-up session of many turns, each later prompt joined to what it was written from, added
/// to the recorded ones (`mock/make_dashboard_fixture.py --into-fixture` writes it).
#[cfg(any(feature = "admin", test))]
static TURNS: &str = include_str!("../mock/turns.json");
#[cfg(not(any(feature = "admin", test)))]
static TURNS: &str = "{}";

pub struct Demo {
    data: Value,
    /// The demo's agent inventory, made when first asked for and changed by the demo's key
    /// actions until the app restarts.
    #[cfg_attr(not(feature = "admin"), allow(dead_code))]
    inventory: Option<crate::model::Inventory>,
    /// The demo's MCP allowlist, likewise ([`mcp`]).
    #[cfg_attr(not(feature = "admin"), allow(dead_code))]
    mcp: Option<crate::model::McpCatalog>,
}

impl Demo {
    pub fn load() -> Self {
        let text = match std::env::var("VIEWER_FIXTURE") {
            Ok(path) => std::fs::read_to_string(&path).unwrap_or_else(|e| {
                eprintln!("데모 데이터를 읽지 못했습니다 ({path}): {e}");
                FIXTURE.to_owned()
            }),
            Err(_) => {
                let mut demo = Self::parse(FIXTURE);
                demo.add(TURNS);
                return demo;
            }
        };
        Self::parse(&text)
    }

    /// A demo from fixture text; an unreadable one is an empty demo.
    pub fn parse(text: &str) -> Self {
        let data = serde_json::from_str(text).unwrap_or_else(|e| {
            eprintln!("데모 데이터 형식이 잘못됐습니다: {e}");
            json!({"sessions": [], "graphs": {}, "nodes": {}, "calls": {}})
        });
        Self {
            data,
            inventory: None,
            mcp: None,
        }
    }

    /// Another fixture's sessions added, the newest first.
    fn add(&mut self, text: &str) {
        let Ok(more) = serde_json::from_str::<Value>(text) else {
            return;
        };
        for key in ["graphs", "nodes", "calls"] {
            if let (Some(to), Some(from)) = (self.data[key].as_object_mut(), more[key].as_object())
            {
                to.extend(from.clone());
            }
        }
        if let (Some(to), Some(from)) = (
            self.data["sessions"].as_array_mut(),
            more["sessions"].as_array(),
        ) {
            to.extend(from.iter().cloned());
            to.sort_by_key(|s| std::cmp::Reverse(s["created_at"].as_i64()));
        }
    }

    /// The stored sessions, each with the counts the sessions query adds since the fixture was
    /// made, worked out from its graph.
    pub fn sessions(&self) -> Value {
        let mut list = self.data["sessions"].clone();
        if let Value::Array(sessions) = &mut list {
            for session in sessions {
                let Some(id) = session["id"].as_str().map(str::to_owned) else {
                    continue;
                };
                if let (Value::Object(row), Value::Object(counts)) =
                    (session, attention(&self.data["graphs"][&id]))
                {
                    for (key, value) in counts {
                        row.entry(key).or_insert(value);
                    }
                }
            }
        }
        list
    }

    /// Every Call as the sessions' graphs hold it, cut down as `graph::CALL_FACTS` cuts it.
    #[cfg_attr(not(feature = "admin"), allow(dead_code))]
    pub fn call_facts(&self) -> Value {
        let mut facts = Vec::new();
        let Some(graphs) = self.data["graphs"].as_object() else {
            return Value::from(facts);
        };
        for (session, graph) in graphs {
            let nodes = graph["nodes"].as_array().into_iter().flatten();
            // When each node was seen, and the first result each Call got back.
            let seen: std::collections::HashMap<i64, Option<i64>> = nodes
                .clone()
                .filter_map(|n| {
                    let p = &n["props"];
                    Some((p["seq"].as_i64()?, p["observed_at"].as_i64()))
                })
                .collect();
            let mut ran: std::collections::HashMap<i64, Option<i64>> =
                std::collections::HashMap::new();
            for e in graph["edges"].as_array().into_iter().flatten() {
                if e["type"] != "RESULT_OF" {
                    continue;
                }
                let (Some(result), Some(call)) = (e["source"].as_i64(), e["target"].as_i64())
                else {
                    continue;
                };
                let at = seen.get(&result).copied().flatten();
                let first = ran.entry(call).or_insert(at);
                if at.is_some_and(|a| first.is_none_or(|f| a < f)) {
                    *first = at;
                }
            }
            // In the order made, so each Call takes the prompt of the last Request before it.
            let mut ordered: Vec<&Value> = nodes.collect();
            ordered.sort_by_key(|n| n["props"]["order"].as_i64());
            let mut prompt: Option<String> = None;
            for node in ordered {
                if node["kind"] == "Request" {
                    prompt = parse_json(node["props"].get("payload_json"))["prompt"]
                        .as_str()
                        .map(|p| p.chars().take(200).collect());
                    continue;
                }
                if node["kind"] != "Call" {
                    continue;
                }
                let Some(c) = node["props"].as_object() else {
                    continue;
                };
                let trace = parse_json(c.get("trace_json"));
                let payload = parse_json(c.get("payload_json"));
                let text = |v: &Value| v.as_str().map(str::to_owned);
                let input = &payload["tool_input"];
                let target = ["command", "file_path", "url", "pattern"]
                    .iter()
                    .find_map(|k| input[k].as_str())
                    .map(|t| t.chars().take(300).collect::<String>());
                let seq = c.get("seq").and_then(Value::as_i64).unwrap_or_default();
                facts.push(json!({
                    "session": session,
                    "seq": seq,
                    "target": target,
                    "reason": c.get("decision_reason"),
                    "prompt": prompt,
                    "ran": ran.contains_key(&seq),
                    "ran_at": ran.get(&seq).copied().flatten(),
                    "client": c.get("client_id"),
                    "cwd": c.get("cwd"),
                    "at": c.get("decided_at").filter(|v| v.is_i64()).or(c.get("observed_at")),
                    "decision": c.get("decision"),
                    "mode": c.get("decision_mode"),
                    "rule": c.get("decision_rule"),
                    "tool": text(&payload["tool_name"]),
                    "link": text(&trace["link"]),
                    "worst": text(&trace["deviation"]["worst"]),
                    "irreversible": trace["deviation"]["irreversible"]
                        .as_f64()
                        .is_some_and(|p| p >= IRREVERSIBLE),
                }));
            }
        }
        Value::from(facts)
    }

    /// The sensitive values the graphs' token lists hold, one mention each (a fixture keeps each
    /// value's first mention per writer), cut as `graph::SECRETS` cuts them.
    #[cfg_attr(not(feature = "admin"), allow(dead_code))]
    pub fn secrets(&self) -> Value {
        let mut out = Vec::new();
        let Some(graphs) = self.data["graphs"].as_object() else {
            return Value::from(out);
        };
        for (session, graph) in graphs {
            let nodes: Vec<&Value> = graph["nodes"].as_array().into_iter().flatten().collect();
            let ran: std::collections::HashSet<i64> = graph["edges"]
                .as_array()
                .into_iter()
                .flatten()
                .filter(|e| e["type"] == "RESULT_OF")
                .filter_map(|e| e["target"].as_i64())
                .collect();
            for t in graph["tokens"].as_array().into_iter().flatten() {
                let category = t["category"].as_str().unwrap_or("");
                if !matches!(category, "credential" | "pii" | "financial" | "device") {
                    continue;
                }
                let seq = t["seq"].as_i64().unwrap_or_default();
                let node = nodes
                    .iter()
                    .find(|n| n["props"]["seq"].as_i64() == Some(seq));
                let props = node.map(|n| &n["props"]);
                let payload = parse_json(props.and_then(|p| p.get("payload_json")));
                let input = &payload["tool_input"];
                let target = ["command", "url", "file_path"]
                    .iter()
                    .find_map(|k| input[k].as_str());
                out.push(json!({
                    "session": session,
                    "seq": seq,
                    "node": node.and_then(|n| n["kind"].as_str()),
                    "slot": t["slot"],
                    "key": t["key"],
                    "kind": t["kind"],
                    "category": category,
                    "text": t["text"],
                    "decision": props.and_then(|p| p.get("decision")),
                    "mode": props.and_then(|p| p.get("decision_mode")),
                    "link": parse_json(props.and_then(|p| p.get("trace_json"))).get("link").cloned(),
                    "client": props.and_then(|p| p.get("client_id")),
                    "at": props.and_then(|p| p.get("decided_at").filter(|v| v.is_i64()).or(p.get("observed_at"))),
                    "tool": payload["tool_name"],
                    "target": target,
                    "recipient": crate::model::recipient_of(input),
                    "ran": ran.contains(&seq),
                }));
            }
        }
        Value::from(out)
    }

    /// The demo's agent inventory: the fixture's sessions on two registered machines (the newest
    /// one still running), a machine installed but never heard from, a benchmark's unregistered
    /// ID, two sessions that came without an ID, and keys for four people, one of them stopped.
    #[cfg_attr(not(feature = "admin"), allow(dead_code))]
    pub fn inventory(&mut self, now: i64) -> crate::model::Inventory {
        if self.inventory.is_none() {
            self.inventory = Some(self.made_inventory(now));
        }
        self.inventory.clone().unwrap_or_default()
    }

    #[cfg_attr(not(feature = "admin"), allow(dead_code))]
    fn made_inventory(&self, now: i64) -> crate::model::Inventory {
        use crate::model::{
            ApiKey, Device, DeviceProject, EdrDevice, Inventory, KeyEvent, Person, SessionRun,
        };
        const MIN: i64 = 60_000;
        const DAY: i64 = 24 * 60 * MIN;
        let person = |client: &str| match client {
            "claude-code-mock" => Some("dev.kim@example.com".to_owned()),
            "personal-mock" => Some("dev.lee@example.com".to_owned()),
            "lab/7c1e9a2e-4f1b-4c55-9d0e-2b8f3a61c0d4" => Some("dev.park@example.com".to_owned()),
            "platform/mac-21" => Some("ops.choi@example.com".to_owned()),
            "data/linux-04" => Some("data.jung@example.com".to_owned()),
            _ => None,
        };
        let mut sessions: Vec<SessionRun> = Vec::new();
        let list = self.data["sessions"]
            .as_array()
            .cloned()
            .unwrap_or_default();
        let newest = list.iter().filter_map(|s| s["created_at"].as_i64()).max();
        // The newest session of all is still running, and so is a machine's newest when it
        // started within the last few hours.
        let mut newest_of: std::collections::HashMap<String, i64> =
            std::collections::HashMap::new();
        for s in &list {
            if let (Some(c), Some(at)) = (s["client"].as_str(), s["created_at"].as_i64()) {
                let e = newest_of.entry(c.to_owned()).or_insert(at);
                *e = (*e).max(at);
            }
        }
        for (i, s) in list.iter().enumerate() {
            let id = s["id"].as_str().unwrap_or_default().to_owned();
            let client = s["client"].as_str().map(str::to_owned);
            let created = s["created_at"].as_i64();
            let running = created.is_some()
                && (created == newest
                    || (created.is_some_and(|at| at >= now - 6 * 60 * MIN)
                        && client.as_ref().and_then(|c| newest_of.get(c)) == created.as_ref()));
            let last = s["last_at"].as_i64().or(created);
            // How the agent was let run: mostly asking, some accepting edits or planning, and
            // the data team's machine with every check off.
            let permission = if client.as_deref() == Some("data/linux-04") && i % 3 == 0 {
                "bypassPermissions"
            } else if running || i % 4 == 1 {
                "acceptEdits"
            } else if i % 7 == 3 {
                "plan"
            } else {
                "default"
            };
            sessions.push(SessionRun {
                session_id: id,
                user_email: client.as_deref().and_then(person),
                client_id: client,
                start_source: Some("startup".into()),
                permission_mode: Some(permission.into()),
                model: Some("claude-sonnet".into()),
                created_at: created,
                last_seen_at: if running { Some(now - 2 * MIN) } else { last },
                ended_at: if running {
                    None
                } else {
                    last.map(|l| l + 1_000)
                },
                end_reason: if running {
                    None
                } else {
                    Some("prompt_input_exit".into())
                },
            });
        }
        // Two sessions whose hooks sent no ID (an app launched outside a shell, a container).
        for (i, age) in [(1, 3 * DAY), (2, DAY + 5 * MIN)] {
            sessions.push(SessionRun {
                session_id: format!("demo-no-id-{i}"),
                start_source: Some("startup".into()),
                created_at: Some(now - age),
                last_seen_at: Some(now - age + 20 * MIN),
                ended_at: Some(now - age + 21 * MIN),
                end_reason: Some("other".into()),
                ..SessionRun::default()
            });
        }
        let seen = |client: &str| {
            sessions
                .iter()
                .filter(|r| r.client_id.as_deref() == Some(client))
                .filter_map(|r| r.last_seen_at)
                .max()
        };
        let first = |client: &str| {
            sessions
                .iter()
                .filter(|r| r.client_id.as_deref() == Some(client))
                .filter_map(|r| r.created_at)
                .min()
        };
        let device = |id: &str, host: &str, os: &str, user: &str, registered: Option<i64>| Device {
            client_id: id.into(),
            team: id
                .split_once('/')
                .map(|(t, _)| t.to_owned())
                .or(Some("lab".into())),
            hostname: Some(host.into()),
            os: Some(os.into()),
            os_user: Some(host.replace("dev-", "")),
            hook_version: Some("0.9.2".into()),
            agent: Some("claude-code".into()),
            user_email: Some(user.into()),
            registered_at: registered,
            updated_at: registered,
            first_seen: first(id),
            last_seen: seen(id),
            serial: Some(format!(
                "C02{:07X}",
                id.bytes()
                    .fold(7u32, |a, b| a.wrapping_mul(31).wrapping_add(b.into()))
                    & 0xFFF_FFFF
            )),
            owner_email: Some(user.into()),
            edr_agent_id: None,
            edr_status: None,
            stopped_at: None,
            stopped_by: None,
            stop_reason: None,
            stop_denied_count: None,
        };
        let clients = vec![
            device(
                "claude-code-mock",
                "dev-mac-07",
                "macOS 15",
                "dev.kim@example.com",
                Some(now - 30 * DAY),
            ),
            device(
                "personal-mock",
                "dev-mac-02",
                "macOS 14",
                "dev.lee@example.com",
                Some(now - 21 * DAY),
            ),
            device(
                "lab/7c1e9a2e-4f1b-4c55-9d0e-2b8f3a61c0d4",
                "dev-win-11",
                "Windows 11",
                "dev.park@example.com",
                Some(now - 9 * DAY),
            ),
            device(
                "platform/mac-21",
                "ops-mac-21",
                "macOS 15",
                "ops.choi@example.com",
                Some(now - 18 * DAY),
            ),
            device(
                "data/linux-04",
                "data-linux-04",
                "Ubuntu 24.04",
                "data.jung@example.com",
                Some(now - 6 * DAY),
            ),
            Device {
                client_id: "repoguard-codex-main/s14".into(),
                first_seen: Some(now - 4 * DAY),
                last_seen: Some(now - 4 * DAY + 15 * MIN),
                ..Device::default()
            },
        ];
        // The EDR lists every registered machine but one under its host name, and two machines the
        // hooks are not on, one of which runs an agent. Its last scans saw Claude Code running on
        // some of them; where no session of theirs was open then, that is shadow AI.
        let mut clients = clients;
        let mut edr = Vec::new();
        for (i, d) in clients
            .iter_mut()
            .filter(|d| d.registered_at.is_some())
            .enumerate()
        {
            if i == 3 {
                continue;
            }
            let status = if i == 1 { "disconnected" } else { "active" };
            d.edr_agent_id = Some(format!("{:03}", i + 1));
            d.edr_status = Some(status.into());
            edr.push(EdrDevice {
                agent_id: format!("{:03}", i + 1),
                name: d.hostname.clone().unwrap_or_default(),
                os: d.os.clone(),
                status: Some(status.into()),
                serial: d.serial.clone(),
                last_seen: d.last_seen,
                agent: (i % 2 == 0).then(|| "claude-code".into()),
                running_at: (i % 2 == 0).then(|| now - (40 + 90 * i as i64) * MIN),
            });
        }
        if let Some(d) = clients.get_mut(2) {
            d.owner_email = Some("dev.kim@example.com".into());
        }
        edr.push(EdrDevice {
            agent_id: "007".into(),
            name: "design-mac-12".into(),
            os: Some("macOS 15".into()),
            status: Some("active".into()),
            serial: Some("C02F81KQ0D".into()),
            last_seen: Some(now - 2 * 60 * MIN),
            agent: Some("claude-code".into()),
            running_at: Some(now - 2 * 60 * MIN),
        });
        edr.push(EdrDevice {
            agent_id: "008".into(),
            name: "finance-win-03".into(),
            os: Some("Windows 11".into()),
            status: Some("active".into()),
            serial: Some("PF3K9W2X".into()),
            last_seen: Some(now - 20 * MIN),
            agent: None,
            running_at: None,
        });
        let project = |id: &str, path: &str, at: i64| DeviceProject {
            client_id: id.into(),
            project: path.into(),
            agent: Some("claude-code".into()),
            hook_version: Some("0.9.2".into()),
            installed_at: Some(at),
            updated_at: Some(at),
        };
        let projects = vec![
            project(
                "claude-code-mock",
                "/Users/dev/src/payments-service",
                now - 30 * DAY,
            ),
            project("claude-code-mock", "/Users/dev/src/infra", now - 12 * DAY),
            project(
                "personal-mock",
                "/Users/dev/src/payments-service",
                now - 21 * DAY,
            ),
            project(
                "lab/7c1e9a2e-4f1b-4c55-9d0e-2b8f3a61c0d4",
                "C:/work/billing-api",
                now - 9 * DAY,
            ),
        ];
        let users = [
            "dev.kim",
            "dev.lee",
            "dev.park",
            "ops.choi",
            "data.jung",
            "ci-bot",
        ]
        .iter()
        .map(|u| Person {
            email: format!("{u}@example.com"),
            created_at: Some(now - 30 * DAY),
            kind: Some(if *u == "ci-bot" { "service" } else { "person" }.into()),
        })
        .collect();
        let key = |id: &str, user: &str, made: i64, used: Option<i64>| ApiKey {
            key_id: id.into(),
            user_email: format!("{user}@example.com"),
            created_at: Some(made),
            created_by: Some("security-admin".into()),
            note: None,
            last_used_at: used,
            ..ApiKey::default()
        };
        let mut keys = vec![
            key("k-7f3a", "dev.kim", now - 30 * DAY, Some(now - 2 * MIN)),
            key("k-21c9", "dev.lee", now - 21 * DAY, seen("personal-mock")),
            key(
                "k-9e04",
                "dev.park",
                now - 9 * DAY,
                Some(now - DAY - 2 * 60 * MIN),
            ),
            key("k-c1b0", "ci-bot", now - 14 * DAY, Some(now - 6 * 60 * MIN)),
            key(
                "k-44d2",
                "ops.choi",
                now - 18 * DAY,
                seen("platform/mac-21"),
            ),
            key("k-b7e1", "data.jung", now - 6 * DAY, seen("data/linux-04")),
        ];
        let stopped = now - DAY - 60 * MIN;
        if let Some(k) = keys.iter_mut().find(|k| k.key_id == "k-9e04") {
            k.revoked_at = Some(stopped);
            k.revoked_by = Some("security-admin".into());
            k.revoke_reason = Some("사용자가 승인했지만 main 브랜치 강제 푸시였음".into());
            k.first_denied_at = Some(stopped + 40 * MIN);
            k.last_denied_at = Some(stopped + 55 * MIN);
            k.denied_count = Some(2);
        }
        let event = |kind: &str,
                     user: &str,
                     key: &str,
                     at: i64,
                     actor: Option<&str>,
                     reason: Option<&str>| KeyEvent {
            kind: kind.into(),
            actor: actor.map(str::to_owned),
            reason: reason.map(str::to_owned),
            user_email: Some(format!("{user}@example.com")),
            key_id: Some(key.into()),
            session_id: None,
            client_id: None,
            at: Some(at),
        };
        let mut events: Vec<KeyEvent> = keys
            .iter()
            .map(|k| {
                let user = k.user_email.trim_end_matches("@example.com").to_owned();
                event(
                    "issued",
                    &user,
                    &k.key_id,
                    k.created_at.unwrap_or(now),
                    Some("security-admin"),
                    None,
                )
            })
            .collect();
        events.push(event(
            "revoked",
            "dev.park",
            "k-9e04",
            stopped,
            Some("security-admin"),
            Some("사용자가 승인했지만 main 브랜치 강제 푸시였음"),
        ));
        for (i, at) in [stopped + 40 * MIN, stopped + 55 * MIN]
            .into_iter()
            .enumerate()
        {
            let mut e = event("denied", "dev.park", "k-9e04", at, None, None);
            e.client_id = Some("lab/7c1e9a2e-4f1b-4c55-9d0e-2b8f3a61c0d4".into());
            e.session_id = Some(format!("demo-denied-{i}"));
            events.push(e);
        }
        events.sort_by_key(|e| std::cmp::Reverse(e.at));
        Inventory {
            clients,
            projects,
            users,
            keys,
            events,
            sessions,
            // The engine has no check of the projects: shadow AI comes from the EDR's scans, hourly
            // while an agent runs, a few runs a machine over the last days.
            sightings: Some(
                edr.iter()
                    .filter_map(|e| Some((e, e.running_at?, e.agent.clone()?)))
                    .flat_map(|(e, at, agent)| {
                        [0, 1, 2, 26, 27, 74]
                            .into_iter()
                            .map(move |h| crate::model::EdrSighting {
                                agent_id: e.agent_id.clone(),
                                running_at: at - h * 60 * MIN,
                                agent: agent.clone(),
                                name: Some(e.name.clone()),
                                // What the EDR tells of how it ran: a prompt given at the start,
                                // a session taken up again, or (as on a Mac) nothing.
                                command: match h {
                                    0..=2 => Some(
                                        "claude -p \"고객 목록을 CSV로 뽑아서 /tmp에 저장해줘\""
                                            .into(),
                                    ),
                                    26 | 27 => Some(
                                        "claude --resume 9f2c1a7e-5b3d-4e8a-a1c4-7d6e0f9b2c31"
                                            .into(),
                                    ),
                                    _ => None,
                                },
                            })
                    })
                    .collect(),
            ),
            shadow: None,
            edr: Some(edr),
        }
    }

    /// Stops a machine, or lets it go again.
    #[cfg_attr(not(feature = "admin"), allow(dead_code))]
    pub fn stop_device(
        &mut self,
        now: i64,
        client: &str,
        stopped: bool,
        actor: &str,
        reason: &str,
    ) -> bool {
        let mut inv = self.inventory(now);
        let Some(d) = inv.clients.iter_mut().find(|d| d.client_id == client) else {
            return false;
        };
        d.stopped_at = stopped.then_some(now);
        d.stopped_by = stopped.then(|| actor.to_owned());
        d.stop_reason = stopped.then(|| reason.to_owned());
        self.inventory = Some(inv);
        true
    }

    /// Takes a machine out of the demo's inventory with the sessions it ran; how many, or none
    /// when there is no such machine.
    pub fn delete_device(&mut self, now: i64, client: &str) -> Option<u64> {
        let mut inv = self.inventory(now);
        let before = inv.clients.len();
        inv.clients.retain(|d| d.client_id != client);
        if inv.clients.len() == before {
            return None;
        }
        let sessions = inv.sessions.len();
        inv.sessions
            .retain(|r| r.client_id.as_deref() != Some(client));
        let gone = (sessions - inv.sessions.len()) as u64;
        self.inventory = Some(inv);
        Some(gone)
    }

    pub fn graph(&self, session: &str) -> Result<Value, ApiError> {
        self.data["graphs"]
            .get(session)
            .cloned()
            .ok_or_else(|| ApiError::new(404, "세션을 찾지 못했습니다."))
    }

    pub fn node(&self, session: &str, seq: i64) -> Value {
        self.data["nodes"][session]
            .get(seq.to_string())
            .cloned()
            .unwrap_or(Value::Null)
    }

    pub fn calls(&self, sessions: &[String]) -> Value {
        let found: Map<String, Value> = sessions
            .iter()
            .map(|s| {
                (
                    s.clone(),
                    self.data["calls"]
                        .get(s)
                        .cloned()
                        .unwrap_or_else(|| json!([])),
                )
            })
            .collect();
        Value::Object(found)
    }

    /// Forgets a session until the app restarts, with the same refusal as Neo4j for an active one.
    pub fn delete(&mut self, session: &str) -> Result<Value, ApiError> {
        let list = self.data["sessions"]
            .as_array_mut()
            .ok_or_else(|| ApiError::new(500, "데모 데이터가 손상됐습니다."))?;
        let index = list
            .iter()
            .position(|s| s["id"] == session)
            .ok_or_else(|| ApiError::new(404, "세션을 찾지 못했습니다."))?;
        let s = &list[index];
        check_idle(s["last_at"].as_i64().or_else(|| s["created_at"].as_i64()))?;
        list.remove(index);
        let deleted = self.data["graphs"][session]["nodes"]
            .as_array()
            .map_or(0, Vec::len);
        for key in ["graphs", "nodes", "calls"] {
            if let Some(map) = self.data[key].as_object_mut() {
                map.remove(session);
            }
        }
        Ok(json!({"deleted": deleted}))
    }
}

#[cfg(test)]
mod tests {
    use super::Demo;

    #[test]
    fn fixture_answers_every_session() {
        let demo = Demo::load();
        let sessions = demo.sessions();
        let sessions = sessions.as_array().expect("sessions list");
        assert!(!sessions.is_empty(), "mock/fixture.json has sessions");
        for s in sessions {
            let id = s["id"].as_str().unwrap();
            let graph = demo.graph(id).expect("graph");
            let nodes = graph["nodes"].as_array().unwrap();
            assert_eq!(nodes.len() as i64, s["nodes"].as_i64().unwrap());
            let seq = nodes[0]["props"]["seq"].as_i64().unwrap();
            assert_eq!(demo.node(id, seq)["kind"], nodes[0]["kind"]);
            assert!(
                graph["edges"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .any(|e| e["props"]["kind"] == "cause")
            );
        }
    }
}
