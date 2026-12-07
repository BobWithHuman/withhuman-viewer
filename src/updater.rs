//! Updates from GitHub Releases. Each release carries `latest.json`, naming the version and the
//! signed app archive; the archive is installed only when its signature matches the public key
//! below, whose private half lives in the repository's release secrets.

use std::path::PathBuf;

use cargo_packager_updater::semver::Version;
use cargo_packager_updater::url::Url;
use cargo_packager_updater::{Config, Update};

/// The minisign public key the update archives are signed with.
const PUBKEY: &str = "dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6IDQyOTJFMkU0OUE0RUM2RUUKUldUdXhrNmE1T0tTUWpzcmVNbDMvQmRGTDc0S0hOUXNqSGMrZUxVS1VMbmtyTWoyUkdJT0xGMG4K";

/// The newest published release's manifest; drafts and pre-releases are not "latest". Each app
/// has its own: the personal app updating from the security team's would become that app.
#[cfg(feature = "admin")]
const ENDPOINT: &str =
    "https://github.com/BobWithHuman/withhuman-viewer/releases/latest/download/latest.json";
#[cfg(not(feature = "admin"))]
const ENDPOINT: &str = "https://github.com/BobWithHuman/withhuman-viewer/releases/latest/download/latest-personal.json";

pub const VERSION: &str = env!("CARGO_PKG_VERSION");

/// Whether this copy runs from its MSIX package, the Microsoft Store's: the Store updates it, and
/// the app never puts an installer of its own over it. The package's manifest is beside the
/// binary there (scripts/package-msix.ps1), and nowhere else the app runs from.
pub fn from_store() -> bool {
    #[cfg(windows)]
    {
        std::env::current_exe()
            .ok()
            .is_some_and(|exe| exe.with_file_name("AppxManifest.xml").is_file())
    }
    #[cfg(not(windows))]
    {
        false
    }
}

/// The Store package's own data folder, `%LOCALAPPDATA%\Packages\<family>\LocalCache`, by its
/// real path: where Windows keeps what the package writes under AppData. None outside the package.
#[cfg_attr(feature = "admin", allow(dead_code))]
pub fn store_data() -> Option<PathBuf> {
    if !from_store() {
        return None;
    }
    let exe = std::env::current_exe().ok()?;
    let family = family_of(exe.parent()?.file_name()?.to_str()?)?;
    Some(
        dirs::data_local_dir()?
            .join("Packages")
            .join(family)
            .join("LocalCache"),
    )
}

/// A package's family name (`<name>_<publisher ID>`) from the folder it is installed in,
/// `<name>_<version>_<architecture>_<resource ID>_<publisher ID>`: neither the name nor the
/// publisher ID has an underscore in it.
#[cfg_attr(feature = "admin", allow(dead_code))]
fn family_of(folder: &str) -> Option<String> {
    let parts: Vec<&str> = folder.split('_').collect();
    match (parts.first(), parts.last()) {
        (Some(name), Some(publisher))
            if parts.len() >= 5 && !name.is_empty() && !publisher.is_empty() =>
        {
            Some(format!("{name}_{publisher}"))
        }
        _ => None,
    }
}

/// What an update replaces: a Mac's `.app`, Windows's install (an `uninstall.exe` beside the
/// binary: the NSIS installer put it there) or Linux's AppImage. `None` when it runs from
/// elsewhere (`cargo run`, the Linux .deb, the Store's package), where there is nothing an update
/// can put in place.
pub fn installed() -> Option<PathBuf> {
    #[cfg(target_os = "macos")]
    {
        let exe = std::env::current_exe().ok()?;
        let bundle = exe.parent()?.parent()?.parent()?;
        let is_bundle = exe.parent()?.ends_with("Contents/MacOS")
            && bundle.extension().is_some_and(|e| e == "app");
        is_bundle.then(|| bundle.to_path_buf())
    }
    #[cfg(windows)]
    {
        std::env::current_exe()
            .ok()
            .filter(|exe| exe.with_file_name("uninstall.exe").is_file() && !from_store())
    }
    #[cfg(target_os = "linux")]
    {
        std::env::var_os("APPIMAGE")
            .map(PathBuf::from)
            .filter(|p| p.is_file())
    }
}

/// Whether this copy can update itself: an installed app, not turned off by `VIEWER_NO_UPDATE=1`.
pub fn enabled() -> bool {
    installed().is_some() && std::env::var("VIEWER_NO_UPDATE").map_or(true, |v| v != "1")
}

/// Asks GitHub for a newer version.
pub async fn check() -> Result<Option<Update>, String> {
    tokio::task::spawn_blocking(|| {
        let config = Config {
            endpoints: vec![Url::parse(ENDPOINT).expect("valid endpoint")],
            pubkey: PUBKEY.to_owned(),
            ..Config::default()
        };
        let current = Version::parse(VERSION).expect("the package version is semver");
        cargo_packager_updater::check_update(current, config)
    })
    .await
    .map_err(|e| e.to_string())?
    .map_err(|e| format!("업데이트를 확인하지 못했습니다: {e}"))
}

/// Downloads the update, checks its signature, and puts it in place of the running app. On
/// Windows the installer does that once this app has ended (it ends here), and opens the new one;
/// the engine, which runs from the install's folder there, is stopped first so its files can be
/// replaced (the hooks let calls through while it is down, and the new app starts it).
pub async fn install(update: Update) -> Result<(), String> {
    if from_store() {
        return Err("Microsoft Store에서 업데이트하세요.".into());
    }
    tokio::task::spawn_blocking(move || {
        let bytes = update.download()?;
        #[cfg(windows)]
        crate::own::stop_for_update();
        update.install(bytes)
    })
    .await
    .map_err(|e| e.to_string())?
    .map_err(|e| format!("업데이트를 설치하지 못했습니다: {e}"))
}

/// Opens this app again and ends this one: a Mac's `.app`, Linux's AppImage, Windows's program,
/// or the binary itself when it runs from elsewhere (`cargo run`). After everything is removed,
/// the new launch finds no settings and opens on the first launch's setup.
#[cfg(not(feature = "admin"))]
pub fn start_over() {
    #[cfg(unix)]
    crate::single::release();
    #[cfg(target_os = "macos")]
    let spawned = installed().map(|bundle| {
        std::process::Command::new("open")
            .arg("-n")
            .arg(&bundle)
            .spawn()
    });
    #[cfg(not(target_os = "macos"))]
    let spawned: Option<std::io::Result<std::process::Child>> = None;
    if !spawned.is_some_and(|r| r.is_ok()) {
        let program = {
            #[cfg(target_os = "linux")]
            {
                installed().or_else(|| std::env::current_exe().ok())
            }
            #[cfg(not(target_os = "linux"))]
            {
                std::env::current_exe().ok()
            }
        };
        if let Some(program) = program {
            let mut command = std::process::Command::new(program);
            #[cfg(target_os = "linux")]
            crate::hooks::outside_appimage(&mut command);
            let _ = command.spawn();
        }
    }
    std::process::exit(0);
}

/// Opens the freshly installed app and ends this one: a Mac's `.app` again, Linux's AppImage (the
/// file was replaced in place). Windows's installer opens it itself.
pub fn relaunch() {
    #[cfg(all(unix, not(feature = "admin")))]
    crate::single::release();
    #[cfg(target_os = "macos")]
    if let Some(bundle) = installed() {
        let _ = std::process::Command::new("open")
            .arg("-n")
            .arg(&bundle)
            .spawn();
    }
    #[cfg(target_os = "linux")]
    if let Some(appimage) = installed() {
        let mut command = std::process::Command::new(appimage);
        crate::hooks::outside_appimage(&mut command);
        let _ = command.spawn();
    }
    std::process::exit(0);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_key_and_endpoint_read() {
        assert!(Url::parse(ENDPOINT).is_ok());
        assert!(Version::parse(VERSION).is_ok());
        // The key is base64 of a minisign public key file.
        let decoded = base64::Engine::decode(&base64::engine::general_purpose::STANDARD, PUBKEY)
            .expect("base64");
        assert!(String::from_utf8_lossy(&decoded).contains("minisign public key"));
    }

    #[test]
    fn a_package_family_is_read_from_its_install_folder() {
        assert_eq!(
            family_of("BobWithHuman.WithHumanTest_1.0.7.0_x64__eftpda8em0z0j").as_deref(),
            Some("BobWithHuman.WithHumanTest_eftpda8em0z0j")
        );
        assert_eq!(
            family_of("12345BobWithHuman.WithHuman_1.0.7.0_neutral_split.scale-200_8wekyb3d8bbwe")
                .as_deref(),
            Some("12345BobWithHuman.WithHuman_8wekyb3d8bbwe")
        );
        assert_eq!(family_of("WithHuman"), None);
        assert_eq!(family_of("a_b_c"), None);
    }

    #[test]
    fn tests_do_not_run_inside_an_app() {
        assert!(installed().is_none());
        assert!(!from_store());
        assert!(store_data().is_none());
    }
}
