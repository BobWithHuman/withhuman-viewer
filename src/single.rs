//! One app at a time: a second launch brings the running one to the front and ends, and a launch
//! that asks for the first launch's setup again (`--onboard`) ends the running one first, so
//! its setup is not left behind the earlier window. The running one is known by the process ID
//! it writes in the app's folder, checked to be this same program before it is acted on.

use std::path::PathBuf;
#[cfg(target_os = "macos")]
use std::process::Command;
use std::time::Duration;

fn file() -> PathBuf {
    crate::api::config_dir().join("app.pid")
}

/// The program's file name, as `ps` names a running process of it.
fn own_name() -> Option<String> {
    let exe = std::env::current_exe().ok()?;
    Some(exe.file_name()?.to_string_lossy().into_owned())
}

/// Whether `pid` is a running copy of this program.
fn same_program(pid: u32) -> bool {
    let Some(name) = own_name() else {
        return false;
    };
    crate::hooks::system_command("ps")
        .args(["-p", &pid.to_string(), "-o", "comm="])
        .output()
        .ok()
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_owned())
        .is_some_and(|comm| !comm.is_empty() && comm.rsplit('/').next() == Some(name.as_str()))
}

/// Called first thing: ends this launch (the running app brought forward) or the running app
/// (`replace`), then records this one.
pub fn take(replace: bool) {
    let me = std::process::id();
    let running = std::fs::read_to_string(file())
        .ok()
        .and_then(|t| t.trim().parse::<u32>().ok())
        .filter(|&pid| pid != me && same_program(pid));
    if let Some(pid) = running {
        if replace {
            let _ = crate::hooks::system_command("kill")
                .arg(pid.to_string())
                .status();
            for _ in 0..30 {
                if !same_program(pid) {
                    break;
                }
                std::thread::sleep(Duration::from_millis(100));
            }
        } else {
            #[cfg(target_os = "macos")]
            let _ = Command::new("osascript")
                .args([
                    "-e",
                    &format!(
                        "tell application \"System Events\" to set frontmost of \
                         (first process whose unix id is {pid}) to true"
                    ),
                ])
                .status();
            std::process::exit(0);
        }
    }
    let _ = std::fs::create_dir_all(crate::api::config_dir());
    let _ = std::fs::write(file(), me.to_string());
}

/// This app is about to end for another to take its place (an update's relaunch): the next
/// launch is not to find it still running and end itself.
pub fn release() {
    let _ = std::fs::remove_file(file());
}
