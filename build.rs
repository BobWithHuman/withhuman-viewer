// On Windows the executable carries WithHuman's icon (icons/icon.ico) as a resource, so Explorer,
// the Start menu's shortcut and the installer's entries show it.

fn main() {
    println!("cargo:rerun-if-changed=icons/icon.ico");
    #[cfg(windows)]
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        let mut res = winresource::WindowsResource::new();
        res.set_icon("icons/icon.ico");
        res.compile().expect("embed icons/icon.ico");
    }
}
