//! What the viewer remembers between launches: pinned sessions, the last one opened, the layout.

use std::fs;
use std::path::PathBuf;

use serde::{Deserialize, Serialize};

use crate::api::config_dir;

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Prefs {
    pub pinned: Vec<String>,
    pub last_session: Option<String>,
    pub inspector_width: Option<f64>,
    pub window: Option<WindowPlace>,
    /// The comparison: the case search, the conditions seen and chosen, and the names given
    /// to condition folders.
    pub compare_case: String,
    pub compare_known: Vec<String>,
    pub compare_chosen: Option<Vec<String>>,
    pub condition_names: std::collections::BTreeMap<String, String>,
    /// The folders the developer's app installed hooks in, to list and take them out again.
    pub hook_folders: Vec<String>,
    /// The personal app's notifications of refused and held Calls are turned off (on unless
    /// turned off).
    #[cfg_attr(feature = "admin", allow(dead_code))]
    pub notify_off: bool,
    /// What the person said of a Call in the personal app's record, by what it did (the record's
    /// `mark_key`): `ok` (the engine was wrong to stop it; no notification for it again) or `bad`.
    #[cfg_attr(feature = "admin", allow(dead_code))]
    pub marks: std::collections::BTreeMap<String, String>,
    /// The app's language: `ko` (the default, also when empty) or `en`.
    pub lang: String,
}

/// Where the window was, in logical points.
#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct WindowPlace {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

fn path() -> PathBuf {
    config_dir().join("prefs.json")
}

impl Prefs {
    pub fn load() -> Self {
        fs::read_to_string(path())
            .ok()
            .and_then(|t| serde_json::from_str(&t).ok())
            .unwrap_or_default()
    }

    /// Best effort: losing a pin is not worth interrupting the user.
    pub fn save(&self) {
        let path = path();
        if let Some(dir) = path.parent() {
            let _ = fs::create_dir_all(dir);
        }
        if let Ok(text) = serde_json::to_string_pretty(self) {
            let _ = fs::write(path, text);
        }
    }

    pub fn is_pinned(&self, id: &str) -> bool {
        self.pinned.iter().any(|p| p == id)
    }

    pub fn toggle_pin(&mut self, id: &str) {
        if self.is_pinned(id) {
            self.pinned.retain(|p| p != id);
        } else {
            self.pinned.push(id.to_owned());
        }
    }
}
