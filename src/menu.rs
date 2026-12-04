//! The menu bar and its shortcuts. Each item's id names the action the app takes for it.

use std::str::FromStr;

use dioxus::desktop::muda::accelerator::Accelerator;
use dioxus::desktop::muda::{AboutMetadata, Menu, MenuItem, PredefinedMenuItem, Submenu};

pub const SETTINGS: &str = "settings";
pub const RELOAD: &str = "reload";
pub const SEARCH: &str = "search";
pub const FIT: &str = "fit";
pub const DEMO: &str = "demo";
pub const CHECK_UPDATES: &str = "check-updates";

fn item(id: &str, text: &str, shortcut: Option<&str>) -> MenuItem {
    let accelerator = shortcut.map(|s| Accelerator::from_str(s).expect("valid shortcut"));
    MenuItem::with_id(id, text, true, accelerator)
}

pub fn build() -> Menu {
    let menu = Menu::new();
    let about = AboutMetadata {
        name: Some(crate::ui::APP_NAME.into()),
        version: Some(env!("CARGO_PKG_VERSION").into()),
        ..Default::default()
    };
    let app = Submenu::with_items(
        crate::ui::APP_NAME,
        true,
        &[
            &PredefinedMenuItem::about(
                Some(crate::lang::t(
                    "WithHuman Viewer에 관하여",
                    "About WithHuman",
                )),
                Some(about),
            ),
            &PredefinedMenuItem::separator(),
            &item(
                CHECK_UPDATES,
                crate::lang::t("업데이트 확인…", "Check for Updates…"),
                None,
            ),
            &item(
                SETTINGS,
                crate::lang::t("설정…", "Settings…"),
                Some("CmdOrCtrl+Comma"),
            ),
            &PredefinedMenuItem::separator(),
            &PredefinedMenuItem::hide(Some(crate::lang::t(
                "WithHuman Viewer 가리기",
                "Hide WithHuman",
            ))),
            &PredefinedMenuItem::hide_others(Some(crate::lang::t("기타 가리기", "Hide Others"))),
            &PredefinedMenuItem::show_all(Some(crate::lang::t("모두 보기", "Show All"))),
            &PredefinedMenuItem::separator(),
            &PredefinedMenuItem::quit(Some(crate::lang::t(
                "WithHuman Viewer 종료",
                "Quit WithHuman",
            ))),
        ],
    )
    .expect("app menu");
    let edit = Submenu::with_items(
        crate::lang::t("편집", "Edit"),
        true,
        &[
            &PredefinedMenuItem::undo(Some(crate::lang::t("실행 취소", "Undo"))),
            &PredefinedMenuItem::redo(Some(crate::lang::t("실행 복귀", "Redo"))),
            &PredefinedMenuItem::separator(),
            &PredefinedMenuItem::cut(Some(crate::lang::t("오려두기", "Cut"))),
            &PredefinedMenuItem::copy(Some(crate::lang::t("복사하기", "Copy"))),
            &PredefinedMenuItem::paste(Some(crate::lang::t("붙여넣기", "Paste"))),
            &PredefinedMenuItem::select_all(Some(crate::lang::t("모두 선택", "Select All"))),
            &PredefinedMenuItem::separator(),
            &item(
                SEARCH,
                crate::lang::t("세션 검색", "Search Sessions"),
                Some("CmdOrCtrl+F"),
            ),
        ],
    )
    .expect("edit menu");
    let view = Submenu::with_items(
        crate::lang::t("보기", "View"),
        true,
        &[
            &PredefinedMenuItem::separator(),
            &item(
                FIT,
                crate::lang::t("전체 보기", "Fit All"),
                Some("CmdOrCtrl+0"),
            ),
            &item(
                RELOAD,
                crate::lang::t("새로고침", "Reload"),
                Some("CmdOrCtrl+R"),
            ),
            &PredefinedMenuItem::separator(),
            &item(
                DEMO,
                crate::lang::t("데모 데이터 보기/끄기", "Demo Data On/Off"),
                None,
            ),
            &PredefinedMenuItem::separator(),
            &PredefinedMenuItem::fullscreen(Some(crate::lang::t("전체 화면", "Full Screen"))),
        ],
    )
    .expect("view menu");
    let window = Submenu::with_items(
        crate::lang::t("윈도우", "Window"),
        true,
        &[
            &PredefinedMenuItem::minimize(Some(crate::lang::t("최소화", "Minimize"))),
            &PredefinedMenuItem::maximize(Some(crate::lang::t("확대/축소", "Zoom"))),
            &PredefinedMenuItem::separator(),
            &PredefinedMenuItem::close_window(Some(crate::lang::t("닫기", "Close"))),
        ],
    )
    .expect("window menu");
    menu.append_items(&[&app, &edit, &view, &window])
        .expect("menu bar");
    menu
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shortcuts_parse() {
        for s in [
            "CmdOrCtrl+Comma",
            "CmdOrCtrl+F",
            "CmdOrCtrl+1",
            "CmdOrCtrl+2",
            "CmdOrCtrl+0",
            "CmdOrCtrl+R",
        ] {
            assert!(Accelerator::from_str(s).is_ok(), "{s}");
        }
    }
}
