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
    // Windows sets no LANG: its display language.
    #[cfg(windows)]
    if let Some(tag) = sys_locale::get_locale() {
        return of_tag(&tag);
    }
    match std::env::var("LANG") {
        Ok(v) if !v.starts_with("ko") && !v.is_empty() => "en",
        _ => "ko",
    }
}

/// The language picked as the prefs keep it, else the system's: what the app starts in, and what
/// the engine, a process of its own, is started with.
#[cfg_attr(feature = "admin", allow(dead_code))]
pub fn chosen(picked: &str) -> &'static str {
    match picked {
        "" => from_system(),
        "en" => "en",
        _ => "ko",
    }
}

/// The app's language for a Windows display language's name (`ko-KR`).
#[cfg(any(windows, test))]
fn of_tag(tag: &str) -> &'static str {
    if tag.split('-').next() == Some("ko") {
        "ko"
    } else {
        "en"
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_language_picked_comes_before_the_systems() {
        assert_eq!(chosen("en"), "en");
        assert_eq!(chosen("ko"), "ko");
        assert_eq!(chosen(""), from_system());
        // Never handed on as it is: the engine does not start with a language it does not know.
        assert_eq!(chosen("fr"), "ko");
    }

    #[test]
    fn a_display_language_is_korean_or_else_english() {
        assert_eq!(of_tag("ko-KR"), "ko");
        assert_eq!(of_tag("ko"), "ko");
        assert_eq!(of_tag("en-US"), "en");
        assert_eq!(of_tag("ja-JP"), "en");
        // Konkani, not Korean.
        assert_eq!(of_tag("kok-IN"), "en");
    }
}
