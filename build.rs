//! On Windows, puts the app's icon (icons/icon.ico) in its binary, where Explorer, the Start
//! menu's shortcut the installer makes and the taskbar read it. Elsewhere it does nothing: a Mac
//! app's icon is in its bundle.

fn main() {
    println!("cargo:rerun-if-changed=build.rs");
    println!("cargo:rerun-if-changed=icons/icon.ico");
    #[cfg(windows)]
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        let mut resource = winresource::WindowsResource::new();
        // Under IDI_APPLICATION (32512), where Dioxus looks for the window's icon: without it the
        // window and the taskbar show Dioxus' own.
        resource.set_icon_with_id("icons/icon.ico", "32512");
        resource.compile().expect("the Windows icon resource");
    }
}
