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

/// The language's code, as the page is told it.
#[cfg_attr(feature = "admin", allow(dead_code))]
pub fn code() -> &'static str {
    if en() { "en" } else { "ko" }
}

/// `ko` or `en`, by the language picked.
pub fn t<'a>(ko: &'a str, en: &'a str) -> &'a str {
    if self::en() { en } else { ko }
}
