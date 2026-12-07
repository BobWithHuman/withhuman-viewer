//! The menu bar and its shortcuts. Each item's id names the action the app takes for it.
//!
//! The menus are written once (`menus`): a Mac and Linux get them as the system's menu bar
//! (`build`), Windows as the app's own top bar (`ui::winbar`), the window having no title bar
//! there.

use std::str::FromStr;

use dioxus::desktop::muda::accelerator::Accelerator;
use dioxus::desktop::muda::{AboutMetadata, Menu, MenuItem, PredefinedMenuItem, Submenu};

pub const SETTINGS: &str = "settings";
pub const RELOAD: &str = "reload";
pub const SEARCH: &str = "search";
pub const FIT: &str = "fit";
pub const DEMO: &str = "demo";
pub const CHECK_UPDATES: &str = "check-updates";

/// What the system does for an item rather than the app: the edits, the window, the app's own.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Builtin {
    About,
    Hide,
    HideOthers,
    ShowAll,
    Quit,
    Undo,
    Redo,
    Cut,
    Copy,
    Paste,
    SelectAll,
    FullScreen,
    Minimize,
    Maximize,
    CloseWindow,
}

impl Builtin {
    /// Whether the system does it on Linux, where muda has no minimize, maximize, close, quit,
    /// full screen, undo or redo: there the app does them, as Windows's top bar does. A Window
    /// menu of the system's own lines alone was empty there, and did not open (#132).
    pub fn native_on_linux(self) -> bool {
        matches!(
            self,
            Builtin::About | Builtin::Cut | Builtin::Copy | Builtin::Paste | Builtin::SelectAll
        )
    }

    /// The id it has as one of the app's own items (Linux).
    pub fn id(self) -> &'static str {
        match self {
            Builtin::About => "builtin-about",
            Builtin::Hide => "builtin-hide",
            Builtin::HideOthers => "builtin-hide-others",
            Builtin::ShowAll => "builtin-show-all",
            Builtin::Quit => "builtin-quit",
            Builtin::Undo => "builtin-undo",
            Builtin::Redo => "builtin-redo",
            Builtin::Cut => "builtin-cut",
            Builtin::Copy => "builtin-copy",
            Builtin::Paste => "builtin-paste",
            Builtin::SelectAll => "builtin-select-all",
            Builtin::FullScreen => "builtin-full-screen",
            Builtin::Minimize => "builtin-minimize",
            Builtin::Maximize => "builtin-maximize",
            Builtin::CloseWindow => "builtin-close-window",
        }
    }

    pub fn from_id(id: &str) -> Option<Builtin> {
        use Builtin::*;
        [
            About,
            Hide,
            HideOthers,
            ShowAll,
            Quit,
            Undo,
            Redo,
            Cut,
            Copy,
            Paste,
            SelectAll,
            FullScreen,
            Minimize,
            Maximize,
            CloseWindow,
        ]
        .into_iter()
        .find(|b| b.id() == id)
    }
}

/// One line of a menu.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Entry {
    /// The app's own action: its id, its name and its shortcut.
    Item(&'static str, &'static str, Option<&'static str>),
    /// The system's, with its name.
    Builtin(Builtin, &'static str),
    Separator,
}

/// A menu of the bar: its name and its lines.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Group {
    pub title: &'static str,
    pub entries: Vec<Entry>,
}

fn t(ko: &'static str, en: &'static str) -> &'static str {
    crate::lang::t(ko, en)
}

/// The menus, as this system names and orders them: a Mac's app menu (hide, quit) and window
/// menu (zoom); elsewhere 파일 and 창, the window maximized rather than zoomed, and 도움말.
pub fn menus() -> Vec<Group> {
    use Builtin::*;
    use Entry::{Item, Separator};
    let b = Entry::Builtin;
    let mac = cfg!(target_os = "macos");
    let settings = Item(SETTINGS, t("설정…", "Settings…"), Some("CmdOrCtrl+Comma"));
    let updates = Item(
        CHECK_UPDATES,
        t("업데이트 확인…", "Check for Updates…"),
        None,
    );
    let about = b(About, t("WithHuman Viewer에 관하여", "About WithHuman"));
    let first = if mac {
        Group {
            title: crate::ui::APP_NAME,
            entries: vec![
                about,
                Separator,
                updates,
                settings,
                Separator,
                b(Hide, t("WithHuman Viewer 가리기", "Hide WithHuman")),
                b(HideOthers, t("기타 가리기", "Hide Others")),
                b(ShowAll, t("모두 보기", "Show All")),
                Separator,
                b(Quit, t("WithHuman Viewer 종료", "Quit WithHuman")),
            ],
        }
    } else {
        Group {
            title: t("파일", "File"),
            // The Microsoft Store's package has no 업데이트 확인: the Store updates it.
            entries: [settings]
                .into_iter()
                .chain((!crate::updater::from_store()).then_some(updates))
                .chain([Separator, b(Quit, t("종료", "Exit"))])
                .collect(),
        }
    };
    let search = Item(
        SEARCH,
        t("세션 검색", "Search Sessions"),
        Some("CmdOrCtrl+F"),
    );
    // A Mac's page takes ⌘C, ⌘V, ⌘A and ⌘Z only through an Edit menu, and Linux keeps the menu
    // bar's usual one. Windows's page does them with no menu: there 편집 held nothing of the
    // app's own but 세션 검색, which goes to 보기 (#166).
    let edit = (!cfg!(windows)).then(|| Group {
        title: t("편집", "Edit"),
        entries: vec![
            b(Undo, t("실행 취소", "Undo")),
            b(Redo, t("실행 복귀", "Redo")),
            Separator,
            b(Cut, t("오려두기", "Cut")),
            b(Copy, t("복사하기", "Copy")),
            b(Paste, t("붙여넣기", "Paste")),
            b(SelectAll, t("모두 선택", "Select All")),
            Separator,
            search,
        ],
    });
    let mut view = Group {
        title: t("보기", "View"),
        entries: vec![
            Item(FIT, t("전체 보기", "Fit All"), Some("CmdOrCtrl+0")),
            Item(RELOAD, t("새로고침", "Reload"), Some("CmdOrCtrl+R")),
            Separator,
            Item(DEMO, t("데모 데이터 보기/끄기", "Demo Data On/Off"), None),
            Separator,
            b(FullScreen, t("전체 화면", "Full Screen")),
        ],
    };
    if edit.is_none() {
        view.entries.splice(0..0, [search, Separator]);
    }
    // A Mac's 확대/축소 (Zoom) is its own word for this; elsewhere it is 최대화.
    let window = Group {
        title: if mac {
            t("윈도우", "Window")
        } else {
            t("창", "Window")
        },
        entries: vec![
            b(Minimize, t("최소화", "Minimize")),
            if mac {
                b(Maximize, t("확대/축소", "Zoom"))
            } else {
                b(Maximize, t("최대화", "Maximize"))
            },
            Separator,
            b(CloseWindow, t("닫기", "Close")),
        ],
    };
    let mut out: Vec<Group> = [Some(first), edit, Some(view), Some(window)]
        .into_iter()
        .flatten()
        .collect();
    if !mac {
        out.push(Group {
            title: t("도움말", "Help"),
            entries: vec![about],
        });
    }
    out
}

/// The system's menu bar: a Mac's and Linux's.
pub fn build() -> Menu {
    let menu = Menu::new();
    for group in menus() {
        let sub = Submenu::new(group.title, true);
        for entry in group.entries {
            let added = match entry {
                Entry::Item(id, text, shortcut) => {
                    let accelerator =
                        shortcut.map(|s| Accelerator::from_str(s).expect("valid shortcut"));
                    sub.append(&MenuItem::with_id(id, text, true, accelerator))
                }
                Entry::Builtin(builtin, text)
                    if cfg!(target_os = "linux") && !builtin.native_on_linux() =>
                {
                    sub.append(&MenuItem::with_id(builtin.id(), text, true, None))
                }
                Entry::Builtin(builtin, text) => sub.append(&native(builtin, text)),
                Entry::Separator => sub.append(&PredefinedMenuItem::separator()),
            };
            added.expect("menu item");
        }
        menu.append(&sub).expect("menu bar");
    }
    menu
}

/// The app's icon for Linux's About window, which shows GTK's missing-image mark without one
/// (#154). A Mac's takes the bundle's icon itself.
fn about_icon() -> Option<dioxus::desktop::muda::Icon> {
    if !cfg!(target_os = "linux") {
        return None;
    }
    let png = image::load_from_memory(include_bytes!("../icons/128x128.png")).ok()?;
    let rgba = png.into_rgba8();
    let (width, height) = rgba.dimensions();
    dioxus::desktop::muda::Icon::from_rgba(rgba.into_raw(), width, height).ok()
}

fn native(builtin: Builtin, text: &str) -> PredefinedMenuItem {
    let text = Some(text);
    match builtin {
        Builtin::About => PredefinedMenuItem::about(
            text,
            Some(AboutMetadata {
                name: Some(crate::ui::APP_NAME.into()),
                version: Some(env!("CARGO_PKG_VERSION").into()),
                icon: about_icon(),
                ..Default::default()
            }),
        ),
        Builtin::Hide => PredefinedMenuItem::hide(text),
        Builtin::HideOthers => PredefinedMenuItem::hide_others(text),
        Builtin::ShowAll => PredefinedMenuItem::show_all(text),
        Builtin::Quit => PredefinedMenuItem::quit(text),
        Builtin::Undo => PredefinedMenuItem::undo(text),
        Builtin::Redo => PredefinedMenuItem::redo(text),
        Builtin::Cut => PredefinedMenuItem::cut(text),
        Builtin::Copy => PredefinedMenuItem::copy(text),
        Builtin::Paste => PredefinedMenuItem::paste(text),
        Builtin::SelectAll => PredefinedMenuItem::select_all(text),
        Builtin::FullScreen => PredefinedMenuItem::fullscreen(text),
        Builtin::Minimize => PredefinedMenuItem::minimize(text),
        Builtin::Maximize => PredefinedMenuItem::maximize(text),
        Builtin::CloseWindow => PredefinedMenuItem::close_window(text),
    }
}

/// A shortcut as a page's key event names it (`KeyboardEvent.code`, the key's place, so a
/// Korean keyboard's mode does not change it) and whether it takes Shift, for an app that
/// takes its shortcuts in the page (Windows).
#[cfg(any(windows, test))]
pub fn key_code(shortcut: &str) -> Option<(String, bool)> {
    let mut shift = false;
    let mut ctrl = false;
    let mut key = None;
    for part in shortcut.split('+') {
        match part {
            "CmdOrCtrl" | "CommandOrControl" | "Ctrl" | "Control" => ctrl = true,
            "Shift" => shift = true,
            "Comma" => key = Some("Comma".to_owned()),
            "Period" => key = Some("Period".to_owned()),
            k if k.len() == 1 && k.chars().all(|c| c.is_ascii_digit()) => {
                key = Some(format!("Digit{k}"));
            }
            k if k.len() == 1 && k.chars().all(|c| c.is_ascii_alphabetic()) => {
                key = Some(format!("Key{}", k.to_ascii_uppercase()));
            }
            _ => return None,
        }
    }
    if !ctrl {
        return None;
    }
    Some((key?, shift))
}

/// A shortcut as a Windows menu shows it: `Ctrl+,`.
#[cfg(any(windows, test))]
pub fn key_label(shortcut: &str) -> String {
    shortcut
        .split('+')
        .map(|p| match p {
            "CmdOrCtrl" | "CommandOrControl" | "Control" => "Ctrl",
            "Comma" => ",",
            "Period" => ".",
            p => p,
        })
        .collect::<Vec<_>>()
        .join("+")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn shortcuts() -> Vec<&'static str> {
        menus()
            .into_iter()
            .flat_map(|g| g.entries)
            .filter_map(|e| match e {
                Entry::Item(_, _, shortcut) => shortcut,
                _ => None,
            })
            .collect()
    }

    #[test]
    fn shortcuts_parse() {
        let all = shortcuts();
        assert!(!all.is_empty());
        for s in all {
            assert!(Accelerator::from_str(s).is_ok(), "{s}");
            assert!(key_code(s).is_some(), "{s}");
        }
    }

    #[test]
    fn shortcuts_for_the_page() {
        assert_eq!(key_code("CmdOrCtrl+Comma"), Some(("Comma".into(), false)));
        assert_eq!(key_code("CmdOrCtrl+F"), Some(("KeyF".into(), false)));
        assert_eq!(key_code("CmdOrCtrl+0"), Some(("Digit0".into(), false)));
        assert_eq!(key_code("CmdOrCtrl+Shift+R"), Some(("KeyR".into(), true)));
        assert_eq!(key_code("F"), None);
        assert_eq!(key_label("CmdOrCtrl+Comma"), "Ctrl+,");
        assert_eq!(key_label("CmdOrCtrl+R"), "Ctrl+R");
    }

    #[test]
    fn a_builtin_is_found_by_its_id() {
        use super::Builtin;
        for b in [
            Builtin::Minimize,
            Builtin::Maximize,
            Builtin::CloseWindow,
            Builtin::Quit,
        ] {
            assert_eq!(Builtin::from_id(b.id()), Some(b));
            assert!(!b.native_on_linux());
        }
        assert_eq!(Builtin::from_id("settings"), None);
    }

    #[test]
    fn windows_maximizes_a_mac_zooms() {
        let menus = menus();
        let window = menus
            .iter()
            .find(|g| g.title == "창" || g.title == "윈도우" || g.title == "Window")
            .unwrap();
        let maximize = window
            .entries
            .iter()
            .find_map(|e| match e {
                Entry::Builtin(Builtin::Maximize, text) => Some(*text),
                _ => None,
            })
            .unwrap();
        if cfg!(target_os = "macos") {
            assert!(maximize == "확대/축소" || maximize == "Zoom");
        } else {
            assert!(maximize == "최대화" || maximize == "Maximize");
        }
    }

    #[test]
    fn search_has_one_place_and_windows_has_no_edit_menu() {
        let menus = menus();
        let holders: Vec<&str> = menus
            .iter()
            .filter(|g| {
                g.entries
                    .iter()
                    .any(|e| matches!(e, Entry::Item(id, _, Some("CmdOrCtrl+F")) if *id == SEARCH))
            })
            .map(|g| g.title)
            .collect();
        assert_eq!(holders.len(), 1);
        let edit = menus.iter().any(|g| g.title == "편집" || g.title == "Edit");
        if cfg!(windows) {
            assert!(!edit);
            assert!(holders[0] == "보기" || holders[0] == "View");
        } else {
            assert!(edit);
            assert!(holders[0] == "편집" || holders[0] == "Edit");
        }
    }

    #[test]
    fn updates_are_checked_from_the_menu_outside_the_store() {
        // A test is no Store package: the line is there, in the first menu.
        assert!(!crate::updater::from_store());
        assert!(
            menus()[0]
                .entries
                .iter()
                .any(|e| matches!(e, Entry::Item(id, _, None) if *id == CHECK_UPDATES))
        );
    }
}
