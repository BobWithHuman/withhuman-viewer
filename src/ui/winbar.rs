//! Windows's top bar. The window has no title bar there (`main.rs`): the bar stands in for it
//! over every screen, as a Windows app of its own look keeps one, with the menus (`menu::menus`)
//! as words at its left and the window's buttons at its right. Its bare space is the screen's own
//! top strip, which moves the window and maximizes it on a double press. The system keeps the
//! window's shadow and its side and bottom edges; the top edge is a thin strip here.
//!
//! The menus' shortcuts and Alt are taken in the page, the app's own and its frame's: with no
//! menu bar of the system's, nothing else hears them. Everything is done through tao's and the
//! page's own calls (no Win32 of the app's own). The bar's maximize button does not show Windows
//! 11's snap layouts; Win+Z and dragging to the screen's edges still do.

use std::sync::Arc;

use dioxus::desktop::tao::event::{Event, WindowEvent};
use dioxus::desktop::tao::window::ResizeDirection;
use dioxus::prelude::*;
use serde_json::{Value, json};

use super::AppState;
use crate::api::Backend;
use crate::menu::{self, Builtin, Entry, Group};

/// The head's part for the bar: its look, and the keys taken in the app's page and its frames'.
/// `__whBarInto` is called for each frame as it loads (`record::head_script`); `__whBar`, the way
/// to the app, is set once the bar is up.
pub const HEAD: &str = r#"<style>
:root { --wb-h: 48px; --wb-right: 138px; }
.tb-lights { width: var(--wb-left, 240px); }
.topbar { min-height: var(--wb-h); padding-right: calc(var(--wb-right) + 8px); }
.titlebar, .titlebar.overlay { height: var(--wb-h); }
.winbar { --wb-fg: var(--text); --wb-pop: var(--raised); --wb-line: var(--line);
          --wb-hover: color-mix(in srgb, var(--text) 9%, transparent);
          position: fixed; top: 0; left: 0; right: 0; height: var(--wb-h); z-index: 1000;
          display: flex; align-items: center; pointer-events: none; color: var(--wb-fg);
          font-size: 13px; }
/* The personal app's 기록 is its frame: the bar takes the frame's light or dark. */
:root[data-frame="dark"] body:not(:has(.topbar, .titlebar)) .winbar {
  --wb-fg: #e4e7ec; --wb-pop: #23272e; --wb-line: #363c46; --wb-hover: rgba(255,255,255,.09); }
:root[data-frame="light"] body:not(:has(.topbar, .titlebar)) .winbar {
  --wb-fg: #1d2330; --wb-pop: #ffffff; --wb-line: #dfe3e9; --wb-hover: rgba(0,0,0,.06); }
.winbar > * { pointer-events: auto; }
.winbar button { background: transparent; border: 0; border-radius: 5px; color: inherit;
                 font: inherit; padding: 0; cursor: default; }
.wb-menus { display: flex; align-items: center; gap: 1px; padding-left: 8px; height: 100%; }
.wb-menu { position: relative; }
.wb-title { height: 30px; padding: 0 9px !important; }
.wb-title:hover, .wb-title.on { background: var(--wb-hover) !important; }
.wb-drop { position: absolute; top: 34px; left: 0; min-width: 230px; padding: 4px;
           background: var(--wb-pop); border: 1px solid var(--wb-line); border-radius: 8px;
           box-shadow: 0 8px 24px rgba(0,0,0,.18); display: flex; flex-direction: column; }
.wb-item { display: flex; justify-content: space-between; gap: 24px; text-align: left;
           padding: 6px 10px !important; border-radius: 4px; white-space: nowrap; }
.wb-item.hot { background: var(--wb-hover) !important; }
.wb-key { opacity: .55; }
.wb-sep { height: 1px; margin: 4px 6px; background: var(--wb-line); }
.wb-buttons { margin-left: auto; display: flex; height: 100%; align-self: flex-start; }
.wb-btn { width: 46px; height: 100%; display: grid; place-items: center; border-radius: 0 !important; }
.wb-btn:hover { background: var(--wb-hover) !important; }
.wb-btn.close:hover { background: #c42b1c !important; color: #fff; }
.wb-btn svg { width: 10px; height: 10px; }
.wb-edge { position: fixed; top: 0; z-index: 1001; }
.wb-edge.n { left: 8px; right: 8px; height: 5px; cursor: n-resize; }
.wb-edge.nw { left: 0; width: 8px; height: 8px; cursor: nw-resize; }
.wb-edge.ne { right: 0; width: 8px; height: 8px; cursor: ne-resize; }
.wb-backdrop { position: fixed; inset: 0; z-index: -1; }
.wb-about { position: fixed; inset: 0; display: grid; place-items: center; background: rgba(0,0,0,.25); }
.wb-about > div { background: var(--wb-pop); border: 1px solid var(--wb-line); border-radius: 12px;
                  padding: 22px 28px; display: flex; flex-direction: column; align-items: center; gap: 6px;
                  min-width: 240px; box-shadow: 0 12px 32px rgba(0,0,0,.25); }
.wb-about b { font-size: 16px; }
.wb-about span { opacity: .6; }
.wb-about button { margin-top: 10px; padding: 5px 16px !important; border: 1px solid var(--wb-line) !important; }
</style>
<script>(function () {
  // The frame's header keeps the bar's room: the menus at its left, the buttons at its right.
  const FRAME_CSS = ':root { --wb-right: 138px; }\n' +
    '[data-testid="app-header"] { padding-left: calc(var(--wb-left, 240px) + 8px) !important;' +
    ' padding-right: calc(var(--wb-right) + 20px) !important; }';
  window.__whBarKeys = [];
  window.__whBarActive = false;
  let alt = false;
  const NAV = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter', 'Escape', ' '];
  const send = (m) => window.__whBar && window.__whBar(m);
  window.__whBarKey = function (e) {
    if (e.type === 'mousedown') {
      alt = false;
      const inBar = e.target && e.target.closest && e.target.closest('.winbar');
      if (window.__whBarActive && !inBar) send({ nav: 'Escape' });
      return;
    }
    if (e.type === 'keyup') {
      if ((e.key === 'Alt' || e.key === 'F10') && alt) { e.preventDefault(); send({ alt: true }); }
      alt = false;
      return;
    }
    if (e.key === 'Alt' || (e.key === 'F10' && !e.ctrlKey && !e.shiftKey)) {
      alt = !e.repeat;
      if (e.key === 'F10') e.preventDefault();
      return;
    }
    alt = false;
    if (window.__whBarActive && NAV.includes(e.key)) {
      e.preventDefault(); e.stopPropagation(); send({ nav: e.key }); return;
    }
    if (e.ctrlKey && !e.altKey && !e.metaKey) {
      const hit = window.__whBarKeys.find((k) => k.code === e.code && k.shift === e.shiftKey);
      if (hit) { e.preventDefault(); e.stopPropagation(); send({ menu: hit.id }); }
    }
  };
  window.__whBarInto = function (w, frame) {
    ['keydown', 'keyup', 'mousedown'].forEach((t) => w.addEventListener(t, (e) => window.__whBarKey(e), true));
    if (frame) {
      const s = w.document.createElement('style');
      s.textContent = FRAME_CSS;
      w.document.head.appendChild(s);
      if (window.__whBarLeft) w.document.documentElement.style.setProperty('--wb-left', window.__whBarLeft + 'px');
    }
  };
  window.__whBarInto(window, false);
})();</script>"#;

/// Where the menus end: the room the screens' top strips keep at their left, in the app's page
/// and in its frame.
const MEASURE: &str = "requestAnimationFrame(() => {\
   const n = document.querySelector('.wb-menus'); if (!n) return;\
   const w = Math.ceil(n.getBoundingClientRect().right);\
   window.__whBarLeft = w;\
   document.documentElement.style.setProperty('--wb-left', w + 'px');\
   document.querySelectorAll('iframe').forEach((f) => {\
     try { f.contentDocument.documentElement.style.setProperty('--wb-left', w + 'px'); } catch (e) {}\
   });\
 });";

/// An edit done where the person is: the focused page, or the frame inside it that has the focus.
fn edit(command: &str) {
    document::eval(&format!(
        "(function () {{ let d = document;\
           while (d.activeElement && d.activeElement.tagName === 'IFRAME' && d.activeElement.contentDocument)\
             d = d.activeElement.contentDocument;\
           d.execCommand('{command}'); }})();"
    ));
}

/// A line's name and shortcut as the menu shows them; none for a separator.
fn line(entry: Entry) -> Option<(&'static str, Option<String>)> {
    match entry {
        Entry::Item(_, text, shortcut) => Some((text, shortcut.map(menu::key_label))),
        Entry::Builtin(_, text) => Some((text, None)),
        Entry::Separator => None,
    }
}

/// The lines of a menu one can choose: all but the separators.
fn choosable(group: &Group) -> Vec<usize> {
    group
        .entries
        .iter()
        .enumerate()
        .filter(|(_, e)| !matches!(e, Entry::Separator))
        .map(|(i, _)| i)
        .collect()
}

/// The next line one can choose from `from`, a step up (`-1`) or down (`1`), round the menu.
fn step(group: &Group, from: Option<usize>, by: i32) -> Option<usize> {
    let lines = choosable(group);
    let n = lines.len() as i32;
    if n == 0 {
        return None;
    }
    let at = from.and_then(|f| lines.iter().position(|&l| l == f));
    let next = match at {
        Some(i) => (i as i32 + by).rem_euclid(n),
        None if by < 0 => n - 1,
        None => 0,
    };
    Some(lines[next as usize])
}

#[component]
pub fn WinBar() -> Element {
    let backend = use_context::<Arc<Backend>>();
    let state = use_context::<AppState>();
    let groups = use_hook(menu::menus);
    // The menu open, the menu whose name has the keys (after Alt), the line pointed at.
    let mut open = use_signal(|| None::<usize>);
    let mut sel = use_signal(|| None::<usize>);
    let mut hot = use_signal(|| None::<usize>);
    let mut about = use_signal(|| false);
    let win = dioxus::desktop::window();
    let mut maxed = use_signal(|| win.is_maximized());
    let mut full = use_signal(|| win.fullscreen().is_some());
    {
        let win = win.clone();
        dioxus::desktop::use_wry_event_handler(move |event, _| {
            if let Event::WindowEvent {
                event: WindowEvent::Resized(_),
                ..
            } = event
            {
                maxed.set(win.is_maximized());
                full.set(win.fullscreen().is_some());
            }
        });
    }

    let mut close = move || {
        open.set(None);
        sel.set(None);
        hot.set(None);
    };
    let run = {
        let win = win.clone();
        let backend = backend.clone();
        use_callback(move |entry: Entry| match entry {
            Entry::Item(id, ..) => super::menu_action(&backend, state, id),
            Entry::Builtin(builtin, _) => match builtin {
                Builtin::Undo => edit("undo"),
                Builtin::Redo => edit("redo"),
                Builtin::Cut => edit("cut"),
                Builtin::Copy => edit("copy"),
                Builtin::Paste => edit("paste"),
                Builtin::SelectAll => edit("selectAll"),
                Builtin::FullScreen => win.set_fullscreen(win.fullscreen().is_none()),
                Builtin::Minimize => win.set_minimized(true),
                Builtin::Maximize => win.set_maximized(!win.is_maximized()),
                Builtin::CloseWindow | Builtin::Quit => win.close(),
                Builtin::About => about.set(true),
                // A Mac's own.
                Builtin::Hide | Builtin::HideOthers | Builtin::ShowAll => {}
            },
            Entry::Separator => {}
        })
    };
    let nav = {
        let groups = groups.clone();
        use_callback(move |key: String| {
            let n = groups.len();
            match (open(), sel(), key.as_str()) {
                (None, None, _) => {}
                (None, Some(i), "ArrowLeft") => sel.set(Some((i + n - 1) % n)),
                (None, Some(i), "ArrowRight") => sel.set(Some((i + 1) % n)),
                (None, Some(i), "ArrowDown" | "Enter" | " ") => {
                    open.set(Some(i));
                    hot.set(step(&groups[i], None, 1));
                }
                (None, Some(_), "Escape") => sel.set(None),
                (Some(i), _, "ArrowLeft" | "ArrowRight") => {
                    let j = if key == "ArrowLeft" {
                        (i + n - 1) % n
                    } else {
                        (i + 1) % n
                    };
                    open.set(Some(j));
                    sel.set(Some(j));
                    hot.set(step(&groups[j], None, 1));
                }
                (Some(i), _, "ArrowDown") => hot.set(step(&groups[i], hot(), 1)),
                (Some(i), _, "ArrowUp") => hot.set(step(&groups[i], hot(), -1)),
                (Some(i), _, "Enter" | " ") => {
                    if let Some(entry) = hot().and_then(|j| groups[i].entries.get(j).copied()) {
                        close();
                        run(entry);
                    }
                }
                (Some(_), _, "Escape") => {
                    open.set(None);
                    hot.set(None);
                }
                _ => {}
            }
        })
    };

    // The page's keys come here: the menus' shortcuts, Alt, and the keys moving through the menus.
    {
        let groups = groups.clone();
        let backend = backend.clone();
        use_hook(move || {
            let keys: Vec<Value> = groups
                .iter()
                .flat_map(|g| g.entries.iter())
                .filter_map(|e| match e {
                    Entry::Item(id, _, Some(shortcut)) => {
                        let (code, shift) = menu::key_code(shortcut)?;
                        Some(json!({ "id": id, "code": code, "shift": shift }))
                    }
                    _ => None,
                })
                .collect();
            spawn(async move {
                let mut page = document::eval(&format!(
                    "window.__whBarKeys = {}; window.__whBar = (m) => dioxus.send(m);",
                    Value::Array(keys)
                ));
                while let Ok(m) = page.recv::<Value>().await {
                    if let Some(id) = m["menu"].as_str() {
                        close();
                        super::menu_action(&backend, state, id);
                    } else if m["alt"].as_bool() == Some(true) {
                        if open().is_some() || sel().is_some() {
                            close();
                        } else {
                            sel.set(Some(0));
                        }
                    } else if let Some(key) = m["nav"].as_str() {
                        nav(key.to_owned());
                    }
                }
            });
        });
    }
    // The page hears the arrows and Enter only while the menus have the keys.
    use_effect(move || {
        let active = open().is_some() || sel().is_some();
        document::eval(&format!("window.__whBarActive = {active};"));
    });
    use_effect(|| {
        document::eval(MEASURE);
    });

    let resize = {
        let win = win.clone();
        move |direction: ResizeDirection| {
            let _ = win.drag_resize_window(direction);
        }
    };
    let (minimize, toggle, quit) = (win.clone(), win.clone(), win);
    let edges = !maxed() && !full();
    rsx! {
        div { class: "winbar",
            if edges {
                div { class: "wb-edge n", onmousedown: {
                    let resize = resize.clone();
                    move |_| resize(ResizeDirection::North)
                } }
                div { class: "wb-edge nw", onmousedown: {
                    let resize = resize.clone();
                    move |_| resize(ResizeDirection::NorthWest)
                } }
                div { class: "wb-edge ne", onmousedown: move |_| resize(ResizeDirection::NorthEast) }
            }
            if open().is_some() {
                div { class: "wb-backdrop", onmousedown: move |_| close() }
            }
            nav { class: "wb-menus",
                for (i, group) in groups.iter().cloned().enumerate() {
                    div { class: "wb-menu", key: "{i}",
                        button {
                            class: if open() == Some(i) || sel() == Some(i) { "wb-title on" } else { "wb-title" },
                            // The page keeps its focus: an edit acts where the person was.
                            onmousedown: move |e| e.prevent_default(),
                            onmouseenter: move |_| {
                                if open().is_some() && open() != Some(i) {
                                    open.set(Some(i));
                                    sel.set(Some(i));
                                    hot.set(None);
                                }
                            },
                            onclick: move |_| {
                                if open() == Some(i) {
                                    close();
                                } else {
                                    open.set(Some(i));
                                    sel.set(Some(i));
                                    hot.set(None);
                                }
                            },
                            "{group.title}"
                        }
                        if open() == Some(i) {
                            div { class: "wb-drop",
                                for (j, entry) in group.entries.iter().copied().enumerate() {
                                    if let Some((text, shortcut)) = line(entry) {
                                        button {
                                            key: "{j}",
                                            class: if hot() == Some(j) { "wb-item hot" } else { "wb-item" },
                                            onmousedown: move |e| e.prevent_default(),
                                            onmouseenter: move |_| hot.set(Some(j)),
                                            onclick: move |_| {
                                                close();
                                                run(entry);
                                            },
                                            span { "{text}" }
                                            if let Some(k) = shortcut {
                                                span { class: "wb-key", "{k}" }
                                            }
                                        }
                                    } else {
                                        div { class: "wb-sep", key: "{j}" }
                                    }
                                }
                            }
                        }
                    }
                }
            }
            div { class: "wb-buttons",
                button {
                    class: "wb-btn",
                    title: crate::lang::t("최소화", "Minimize"),
                    onmousedown: move |e| e.prevent_default(),
                    onclick: move |_| minimize.set_minimized(true),
                    svg { view_box: "0 0 10 10", path { d: "M0 5.5h10", stroke: "currentColor", fill: "none" } }
                }
                button {
                    class: "wb-btn",
                    title: if maxed() { crate::lang::t("이전 크기로 복원", "Restore Down") } else { crate::lang::t("최대화", "Maximize") },
                    onmousedown: move |e| e.prevent_default(),
                    onclick: move |_| toggle.set_maximized(!toggle.is_maximized()),
                    if maxed() {
                        svg { view_box: "0 0 10 10",
                            path { d: "M2.5 2.5V.5h7v7h-2M.5 2.5h7v7h-7z", stroke: "currentColor", fill: "none" }
                        }
                    } else {
                        svg { view_box: "0 0 10 10", path { d: "M.5.5h9v9h-9z", stroke: "currentColor", fill: "none" } }
                    }
                }
                button {
                    class: "wb-btn close",
                    title: crate::lang::t("닫기", "Close"),
                    onmousedown: move |e| e.prevent_default(),
                    onclick: move |_| quit.close(),
                    svg { view_box: "0 0 10 10", path { d: "M.5.5l9 9M9.5.5l-9 9", stroke: "currentColor", fill: "none" } }
                }
            }
            if about() {
                div { class: "wb-about", onmousedown: move |_| about.set(false),
                    div { onmousedown: move |e| e.stop_propagation(),
                        b { "{super::APP_NAME}" }
                        span { "{env!(\"CARGO_PKG_VERSION\")}" }
                        button { onclick: move |_| about.set(false), {crate::lang::t("닫기", "Close")} }
                    }
                }
            }
        }
    }
}
