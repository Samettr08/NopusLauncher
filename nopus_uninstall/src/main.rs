#![cfg_attr(target_os = "windows", windows_subsystem = "windows")]

use std::fs;
use std::path::PathBuf;

#[cfg(windows)]
fn show_msg(title: &str, text: &str, flags: u32) -> i32 {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;

    extern "system" {
        fn MessageBoxW(
            hwnd: *mut core::ffi::c_void,
            text: *const u16,
            caption: *const u16,
            utype: u32,
        ) -> i32;
    }

    let t: Vec<u16> = OsStr::new(text).encode_wide().chain(Some(0)).collect();
    let c: Vec<u16> = OsStr::new(title).encode_wide().chain(Some(0)).collect();
    unsafe { MessageBoxW(std::ptr::null_mut(), t.as_ptr(), c.as_ptr(), flags) }
}

#[cfg(windows)]
fn detect_steam_path() -> Option<PathBuf> {
    use winreg::enums::*;
    use winreg::RegKey;

    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    if let Ok(key) = hkcu.open_subkey("Software\\Valve\\Steam") {
        if let Ok(path) = key.get_value::<String, _>("SteamPath") {
            let pb = PathBuf::from(path.replace('/', "\\"));
            if pb.exists() {
                return Some(pb);
            }
        }
    }
    let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);
    for sub in ["SOFTWARE\\WOW6432Node\\Valve\\Steam", "SOFTWARE\\Valve\\Steam"] {
        if let Ok(key) = hklm.open_subkey(sub) {
            if let Ok(path) = key.get_value::<String, _>("InstallPath") {
                let pb = PathBuf::from(path);
                if pb.exists() {
                    return Some(pb);
                }
            }
        }
    }
    for candidate in [
        r"C:\Program Files (x86)\Steam",
        r"C:\Program Files\Steam",
        r"D:\Steam",
        r"E:\Steam",
    ] {
        let pb = PathBuf::from(candidate);
        if pb.exists() {
            return Some(pb);
        }
    }
    None
}

fn main() {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        use std::process::Command;

        const CREATE_NO_WINDOW: u32 = 0x08000000;
        const MB_YESNO: u32 = 0x00000004;
        const MB_ICONQUESTION: u32 = 0x00000020;
        const MB_ICONINFORMATION: u32 = 0x00000040;
        const IDYES: i32 = 6;

        let ans = show_msg(
            "NopusLauncher Kökten Kaldırıcı",
            "NopusLauncher, arka plandaki süreçleri, kısayolları, önbelleği, Steam içindeki tüm DLL ve .lua dosyalarını kökten silecek.\nDevam etmek istiyor musunuz?",
            MB_YESNO | MB_ICONQUESTION,
        );
        if ans != IDYES {
            return;
        }

        // 1. Kill running processes
        for proc in [
            "Nopus.exe",
            "steam.exe",
            "steamwebhelper.exe",
            "steamerrorreporter.exe",
            "GameOverlayUI.exe",
        ] {
            let _ = Command::new("taskkill")
                .args(["/F", "/IM", proc, "/T"])
                .creation_flags(CREATE_NO_WINDOW)
                .output();
        }
        std::thread::sleep(std::time::Duration::from_millis(800));

        let mut removed = Vec::new();

        // 2. Clean Steam DLLs, TOML, and Lua files (root and bin/)
        if let Some(steam_root) = detect_steam_path() {
            for dir in [steam_root.clone(), steam_root.join("bin")] {
                for dll in [
                    "dwmapi.dll",
                    "xinput1_4.dll",
                    "OpenSteamTool.dll",
                    "opensteamtool.toml",
                    "dwmapi.exp",
                    "dwmapi.lib",
                    "xinput1_4.exp",
                    "xinput1_4.lib",
                    "lua_static.lib",
                    "nopus_infra.json",
                ] {
                    let p = dir.join(dll);
                    if p.exists() && fs::remove_file(&p).is_ok() {
                        removed.push(p.to_string_lossy().to_string());
                    }
                }
            }

            let lua_dir = steam_root.join("config").join("lua");
            if lua_dir.exists() && fs::remove_dir_all(&lua_dir).is_ok() {
                removed.push("Steam\\config\\lua".to_string());
            }

            if let Ok(entries) = fs::read_dir(steam_root.join("steamapps")) {
                for entry in entries.flatten() {
                    let p = entry.path();
                    if let Some(name) = p.file_name().and_then(|n| n.to_str()) {
                        if name.starts_with("appmanifest_") && name.ends_with(".acf") {
                            if let Ok(body) = fs::read_to_string(&p) {
                                if body.contains("\"NopusManaged\"") && fs::remove_file(&p).is_ok() {
                                    removed.push(name.to_string());
                                }
                            }
                        }
                    }
                }
            }
        }

        // 3. Remove Desktop and Start Menu shortcuts
        for env_key in ["PUBLIC", "USERPROFILE"] {
            if let Ok(base) = std::env::var(env_key) {
                let lnk = PathBuf::from(&base).join("Desktop").join("NopusLauncher.lnk");
                if lnk.exists() && fs::remove_file(&lnk).is_ok() {
                    removed.push("Masaüstü Kısayolu".to_string());
                }
            }
        }
        if let Ok(pd) = std::env::var("ProgramData") {
            let sm = PathBuf::from(pd)
                .join("Microsoft")
                .join("Windows")
                .join("Start Menu")
                .join("Programs")
                .join("NopusLauncher");
            if sm.exists() && fs::remove_dir_all(&sm).is_ok() {
                removed.push("Başlat Menüsü Kısayolları".to_string());
            }
        }
        if let Ok(ad) = std::env::var("APPDATA") {
            let sm = PathBuf::from(ad)
                .join("Microsoft")
                .join("Windows")
                .join("Start Menu")
                .join("Programs")
                .join("NopusLauncher");
            if sm.exists() && fs::remove_dir_all(&sm).is_ok() {
                removed.push("Kullanıcı Başlat Menüsü".to_string());
            }
        }

        // 4. Remove %LOCALAPPDATA%\NopusLauncher (cache + WebView2)
        if let Some(local_data) = dirs::data_local_dir() {
            let cache = local_data.join("NopusLauncher");
            if cache.exists() && fs::remove_dir_all(&cache).is_ok() {
                removed.push("Yerel Önbellek & WebView2".to_string());
            }
        }

        // 5. Uninstall MSI registration silently if present
        let _ = Command::new("msiexec")
            .args(["/x", "{8F4C9E12-7B3A-4D21-9A66-4E91C2B011A7}", "/qn"])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn();

        // 6. Self-delete install directory (Nopus.exe, nopus.dll, WebView2Loader.dll, nopusunistall.exe)
        if let Ok(exe_path) = std::env::current_exe() {
            if let Some(install_dir) = exe_path.parent() {
                let dir_str = install_dir.to_string_lossy().to_string();
                removed.push(format!("Kurulum Klasörü ({})", dir_str));
                let cmd_str = format!(
                    "ping 127.0.0.1 -n 3 > nul & rmdir /s /q \"{}\"",
                    dir_str
                );
                let _ = Command::new("cmd")
                    .args(["/C", &cmd_str])
                    .creation_flags(CREATE_NO_WINDOW)
                    .spawn();
            }
        }

        let summary = if removed.is_empty() {
            "Kaldırılacak NopusLauncher dosyası bulunamadı.".to_string()
        } else {
            format!("Kökten kaldırıldı:\n- {}", removed.join("\n- "))
        };
        show_msg("NopusLauncher Kökten Kaldırıcı", &summary, MB_ICONINFORMATION);
    }

    #[cfg(not(windows))]
    {
        println!("nopusunistall.exe Windows içindir.");
    }
}
