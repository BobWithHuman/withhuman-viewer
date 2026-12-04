//! The personal app's language: Korean (the default) or English, picked in the 엔진 menu and
//! kept in the app's prefs. What the app writes into the record (a Call's name, the record's
//! labels) is said in it; tests stay in Korean.

use std::sync::atomic::{AtomicBool, Ordering};

static EN: AtomicBool = AtomicBool::new(false);

/// Whether the app speaks English.
pub fn en() -> bool {
    EN.load(Ordering::Relaxed)
}

/// Picks the language: `en` English, anything else Korean.
pub fn set(code: &str) {
    EN.store(code == "en", Ordering::Relaxed);
}

/// The language a first launch starts in, before one is picked: the system's (Korean when its
/// first preferred language is, else English).
#[cfg_attr(feature = "admin", allow(dead_code))]
pub fn from_system() -> &'static str {
    #[cfg(target_os = "macos")]
    {
        let out = std::process::Command::new("/usr/bin/defaults")
            .args(["read", "-g", "AppleLanguages"])
            .output();
        if let Ok(out) = out {
            let text = String::from_utf8_lossy(&out.stdout);
            let first = text
                .split(['"', ',', '(', '\n', ' '])
                .find(|w| !w.trim().is_empty());
            return if first.is_some_and(|w| w.starts_with("ko")) {
                "ko"
            } else {
                "en"
            };
        }
    }
    match std::env::var("LANG") {
        Ok(v) if !v.starts_with("ko") && !v.is_empty() => "en",
        _ => "ko",
    }
}

/// The language's code, as the page is told it.
#[cfg_attr(feature = "admin", allow(dead_code))]
pub fn code() -> &'static str {
    if en() { "en" } else { "ko" }
}

/// `ko` or `en`, by the language picked.
pub fn t<'a>(ko: &'a str, en: &'a str) -> &'a str {
    if self::en() { en } else { ko }
}
