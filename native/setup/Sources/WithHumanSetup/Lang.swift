// The window's language: what the app says (`WH_LANG`, `ko` or `en`), else the system's (Korean
// when its first preferred language is, English otherwise).

import Foundation

let english: Bool = {
    if let code = ProcessInfo.processInfo.environment["WH_LANG"], !code.isEmpty { return code == "en" }
    return !(Locale.preferredLanguages.first ?? "ko").hasPrefix("ko")
}()

/// `ko` or `en`, by the window's language.
func T(_ ko: String, _ en: String) -> String { english ? en : ko }
