use serde::{Deserialize, Serialize};
use std::fs;
use std::io::{Cursor, Read};
use std::path::Path;

use crate::depotkeys;
use crate::steam::ActionResult;

pub const OPENSTEAMTOOL_RELEASE_URL: &str =
    "https://github.com/OpenSteam001/OpenSteamTool/releases/download/1.4.8/OpenSteamTool-1.4.8-Release.zip";

const DEFAULT_TOML: &str = r#"# OpenSteamTool configuration (managed by NopusLauncher)
[log]
level = "info"

[manifest]
url = "opensteamtool"
timeout_resolve_ms = 5000
timeout_connect_ms = 5000
timeout_send_ms = 10000
timeout_recv_ms = 10000

[stats]
enable_api = true

[lua]
paths = []

[inject]
enabled = false

[cloud]
enabled = false
"#;

#[derive(Serialize)]
pub struct InfraStatus {
    pub steam_found: bool,
    pub steam_path: String,
    pub dwmapi_present: bool,
    pub xinput_present: bool,
    pub core_dll_present: bool,
    pub toml_present: bool,
    pub lua_dir_present: bool,
    pub ready: bool,
}

#[derive(Deserialize)]
pub struct CustomDepotInput {
    pub depot_id: String,
    pub key: Option<String>,
}

const LEGACY_DLL_FILES: [&str; 9] = [
    "dwmapi.dll",
    "xinput1_4.dll",
    "OpenSteamTool.dll",
    "opensteamtool.toml",
    "dwmapi.exp",
    "dwmapi.lib",
    "xinput1_4.exp",
    "xinput1_4.lib",
    "lua_static.lib",
];

pub fn clean_legacy_steam_dlls(steam_root: &Path) -> Result<Vec<String>, String> {
    let mut removed = Vec::new();
    for dir in [steam_root.to_path_buf(), steam_root.join("bin")] {
        for fname in LEGACY_DLL_FILES {
            let p = dir.join(fname);
            if p.exists() {
                if let Err(e) = fs::remove_file(&p) {
                    return Err(format!(
                        "Eski {} silinemedi (Steam'i kapatıp yönetici olarak tekrar deneyin): {}",
                        p.display(),
                        e
                    ));
                }
                removed.push(p.to_string_lossy().to_string());
            }
        }
    }
    Ok(removed)
}

fn has_legacy_hijack_dll(steam_root: &Path) -> bool {
    for dir in [steam_root.to_path_buf(), steam_root.join("bin")] {
        for fname in ["dwmapi.dll", "xinput1_4.dll", "OpenSteamTool.dll"] {
            if dir.join(fname).exists() {
                return true;
            }
        }
    }
    false
}

fn is_pe_64bit(path: &Path) -> Option<bool> {
    let bytes = fs::read(path).ok()?;
    if bytes.len() < 0x40 || &bytes[0..2] != b"MZ" {
        return None;
    }
    let pe_off = u32::from_le_bytes(bytes[0x3C..0x40].try_into().ok()?) as usize;
    if bytes.len() < pe_off + 6 || &bytes[pe_off..pe_off + 4] != b"PE\0\0" {
        return None;
    }
    let machine = u16::from_le_bytes(bytes[pe_off + 4..pe_off + 6].try_into().ok()?);
    match machine {
        0x8664 => Some(true),  // IMAGE_FILE_MACHINE_AMD64
        0x014c => Some(false), // IMAGE_FILE_MACHINE_I386
        _ => None,
    }
}

pub fn is_steam_64bit(steam_root: &Path) -> bool {
    let exe_64 = is_pe_64bit(&steam_root.join("steam.exe")).unwrap_or(false);
    let ui_64 = is_pe_64bit(&steam_root.join("steamui.dll")).unwrap_or(false);
    exe_64 && ui_64
}

pub fn check_infra(steam_root: Option<&Path>) -> InfraStatus {
    let Some(root) = steam_root else {
        return InfraStatus {
            steam_found: false,
            steam_path: String::new(),
            dwmapi_present: false,
            xinput_present: false,
            core_dll_present: false,
            toml_present: false,
            lua_dir_present: false,
            ready: false,
        };
    };

    let nopus_marker = root.join("nopus_infra.json").exists();
    let lua_dir_present = root.join("config").join("lua").exists();
    let config_vdf = root.join("config").join("config.vdf").exists();
    let legacy_dirty = has_legacy_hijack_dll(root);

    if is_steam_64bit(root) {
        let dwmapi_present = root.join("dwmapi.dll").exists();
        let xinput_present = root.join("xinput1_4.dll").exists();
        let core_dll_present = root.join("OpenSteamTool.dll").exists();
        let toml_present = root.join("opensteamtool.toml").exists();
        return InfraStatus {
            steam_found: true,
            steam_path: root.to_string_lossy().to_string(),
            dwmapi_present,
            xinput_present,
            core_dll_present,
            toml_present,
            lua_dir_present,
            ready: dwmapi_present && core_dll_present && toml_present && lua_dir_present,
        };
    }

    InfraStatus {
        steam_found: true,
        steam_path: root.to_string_lossy().to_string(),
        dwmapi_present: !legacy_dirty,
        xinput_present: !legacy_dirty,
        core_dll_present: nopus_marker || config_vdf,
        toml_present: nopus_marker,
        lua_dir_present,
        ready: !legacy_dirty && lua_dir_present && (nopus_marker || config_vdf),
    }
}

pub fn install_opensteamtool(steam_root: &Path) -> ActionResult {
    // Stop Steam first so DLLs are not locked
    crate::steam::stop_steam();

    let lua_dir = steam_root.join("config").join("lua");
    if let Err(e) = fs::create_dir_all(&lua_dir) {
        return ActionResult {
            ok: false,
            message: format!("Kütüphane klasörü oluşturulamadı: {}", e),
        };
    }

    let depotcache = steam_root.join("depotcache");
    let _ = fs::create_dir_all(&depotcache);

    let vdf_path = steam_root.join("config").join("config.vdf");
    let vdf_bak = steam_root.join("config").join("config.vdf.nopus_bak");
    if vdf_path.exists() && !vdf_bak.exists() {
        let _ = fs::copy(&vdf_path, &vdf_bak);
    }

    if !steam_root.join("steamui.dll").exists() {
        let _ = clean_legacy_steam_dlls(steam_root);
        return ActionResult {
            ok: false,
            message: format!(
                "{} içinde steamui.dll bulunamadı. Steam kurulumunu doğrulayın.",
                steam_root.display()
            ),
        };
    }

    // Check if Steam client is 64-bit; OpenSteamTool 1.4.8 is x64-only
    if is_steam_64bit(steam_root) {
        let resp = match ureq::get(OPENSTEAMTOOL_RELEASE_URL).call() {
            Ok(r) => r,
            Err(e) => {
                return ActionResult {
                    ok: false,
                    message: format!("OpenSteamTool indirilemedi: {}", e),
                };
            }
        };
        let mut zip_bytes = Vec::new();
        if let Err(e) = resp.into_reader().read_to_end(&mut zip_bytes) {
            return ActionResult {
                ok: false,
                message: format!("OpenSteamTool arşivi okunamadı: {}", e),
            };
        }
        let mut archive = match zip::ZipArchive::new(Cursor::new(zip_bytes)) {
            Ok(a) => a,
            Err(e) => {
                return ActionResult {
                    ok: false,
                    message: format!("ZIP açılamadı: {}", e),
                };
            }
        };
        for i in 0..archive.len() {
            if let Ok(mut file) = archive.by_index(i) {
                let name = file.name().to_string();
                if matches!(
                    name.as_str(),
                    "dwmapi.dll" | "xinput1_4.dll" | "OpenSteamTool.dll"
                ) {
                    let mut buf = Vec::new();
                    if file.read_to_end(&mut buf).is_ok() {
                        if let Err(e) = fs::write(steam_root.join(&name), &buf) {
                            return ActionResult {
                                ok: false,
                                message: format!("{} yazılamadı: {}", name, e),
                            };
                        }
                    }
                }
            }
        }
        let lua_escaped = lua_dir.to_string_lossy().replace('\\', "/");
        let toml_body = DEFAULT_TOML.replace(
            "paths = []",
            &format!("paths = [\"{}\"]", lua_escaped),
        );
        let _ = fs::write(steam_root.join("opensteamtool.toml"), toml_body.as_bytes());
        let _ = fs::write(
            steam_root.join("nopus_infra.json"),
            r#"{"engine":"OpenSteamTool-x64","version":"3.2.1"}"#,
        );
        return ActionResult {
            ok: true,
            message: format!(
                "64-bit Steam algılandı! OpenSteamTool x64 kuruldu -> {}",
                steam_root.display()
            ),
        };
    }

    // 32-bit Steam: MUST remove x64 hijack DLLs to prevent 'Failed to load steamui.dll'
    let removed = match clean_legacy_steam_dlls(steam_root) {
        Ok(r) => r,
        Err(e) => {
            return ActionResult {
                ok: false,
                message: e,
            };
        }
    };

    let _ = fs::write(
        steam_root.join("nopus_infra.json"),
        r#"{"engine":"NopusNative-x86safe","version":"3.2.1"}"#,
    );

    let cleaned_note = if removed.is_empty() {
        "temiz".to_string()
    } else {
        format!("{} uyumsuz x64 DLL temizlendi", removed.len())
    };

    ActionResult {
        ok: true,
        message: format!(
            "Steam 32-bit (x86) algılandı ({}). Çökme önlendi; oyunların Steam kütüphanesinde görünmesi için Steam > Ayarlar > Arayüz/Hesap > Beta'dan 64-bit Steam'e geçip tekrar Fix'e basın.",
            cleaned_note
        ),
    }
}

pub fn write_game_lua(
    steam_root: &Path,
    app_id: &str,
    extra_depots: &[CustomDepotInput],
) -> ActionResult {
    let clean_app = app_id.trim();
    if clean_app.is_empty() || !clean_app.chars().all(|c| c.is_ascii_digit()) {
        return ActionResult {
            ok: false,
            message: "Geçersiz AppID.".into(),
        };
    }

    let lua_dir = steam_root.join("config").join("lua");
    if let Err(e) = fs::create_dir_all(&lua_dir) {
        return ActionResult {
            ok: false,
            message: format!("Lua klasörü oluşturulamadı: {}", e),
        };
    }

    let mut lines = Vec::new();
    lines.push(format!("-- Generated by NopusLauncher for AppID {}", clean_app));
    lines.push(format!("addappid({})", clean_app));

    let mut written_depots = std::collections::HashSet::new();
    let mut kv_pairs: Vec<(String, String)> = Vec::new();

    for d in extra_depots {
        let did = d.depot_id.trim();
        if did.is_empty() || !written_depots.insert(did.to_string()) {
            continue;
        }
        let resolved_key = d
            .key
            .as_ref()
            .filter(|k| !k.trim().is_empty())
            .cloned()
            .or_else(|| depotkeys::get_key(did));

        if let Some(k) = resolved_key {
            lines.push(format!("addappid({}, 0, \"{}\")", did, k));
            kv_pairs.push((did.to_string(), k));
        } else {
            lines.push(format!("addappid({})", did));
        }
    }

    // Also auto-match common nearby depot IDs from depotkeys.json if not already listed
    if let Ok(base_num) = clean_app.parse::<u64>() {
        for offset in 0..=20u64 {
            let candidate = (base_num + offset).to_string();
            if written_depots.contains(&candidate) {
                continue;
            }
            if let Some(k) = depotkeys::get_key(&candidate) {
                written_depots.insert(candidate.clone());
                lines.push(format!("addappid({}, 0, \"{}\")", candidate, k));
                kv_pairs.push((candidate, k));
            }
        }
    }

    let _ = inject_keys_into_config_vdf(steam_root, &kv_pairs);

    let target_file = lua_dir.join(format!("{}.lua", clean_app));
    let body = lines.join("\n") + "\n";

    match fs::write(&target_file, body.as_bytes()) {
        Ok(_) => ActionResult {
            ok: true,
            message: format!(
                "{} kütüphaneye eklendi ({} depot/DLC kaydı)",
                clean_app,
                written_depots.len()
            ),
        },
        Err(e) => ActionResult {
            ok: false,
            message: format!("Kayıt yazılamadı: {}", e),
        },
    }
}

fn inject_keys_into_config_vdf(steam_root: &Path, pairs: &[(String, String)]) -> std::io::Result<()> {
    if pairs.is_empty() {
        return Ok(());
    }
    let vdf_path = steam_root.join("config").join("config.vdf");
    if !vdf_path.exists() {
        return Ok(());
    }
    let content = fs::read_to_string(&vdf_path)?;
    let Some(depots_idx) = content.find("\"depots\"") else {
        return Ok(());
    };
    let Some(brace_rel) = content[depots_idx..].find('{') else {
        return Ok(());
    };
    let insert_pos = depots_idx + brace_rel + 1;

    let mut additions = String::new();
    for (did, key) in pairs {
        let needle = format!("\"{}\"", did);
        if !content[insert_pos..].contains(&needle) {
            additions.push_str(&format!(
                "\n\t\t\t\t\t\"{}\"\n\t\t\t\t\t{{\n\t\t\t\t\t\t\"DecryptionKey\"\t\t\"{}\"\n\t\t\t\t\t}}",
                did, key
            ));
        }
    }
    if additions.is_empty() {
        return Ok(());
    }

    let mut updated = String::with_capacity(content.len() + additions.len());
    updated.push_str(&content[..insert_pos]);
    updated.push_str(&additions);
    updated.push_str(&content[insert_pos..]);
    fs::write(&vdf_path, updated.as_bytes())
}

pub fn remove_game_lua(steam_root: &Path, app_id: &str) -> ActionResult {
    let clean_app = app_id.trim();
    let target_file = steam_root
        .join("config")
        .join("lua")
        .join(format!("{}.lua", clean_app));
    if !target_file.exists() {
        return ActionResult {
            ok: false,
            message: format!("{}.lua zaten mevcut değil.", clean_app),
        };
    }
    match fs::remove_file(&target_file) {
        Ok(_) => ActionResult {
            ok: true,
            message: format!("{}.lua kütüphaneden kaldırıldı.", clean_app),
        },
        Err(e) => ActionResult {
            ok: false,
            message: format!("Silme hatası: {}", e),
        },
    }
}

pub fn toggle_dlc_in_lua(
    steam_root: &Path,
    app_id: &str,
    dlc_id: &str,
    enable: bool,
) -> ActionResult {
    let clean_app = app_id.trim();
    let clean_dlc = dlc_id.trim();
    if clean_app.is_empty() || clean_dlc.is_empty() {
        return ActionResult {
            ok: false,
            message: "Geçersiz AppID veya DLC ID.".into(),
        };
    }

    let lua_dir = steam_root.join("config").join("lua");
    let _ = fs::create_dir_all(&lua_dir);
    let target_file = lua_dir.join(format!("{}.lua", clean_app));

    let existing = fs::read_to_string(&target_file).unwrap_or_else(|_| {
        format!(
            "-- Generated by NopusLauncher for AppID {}\naddappid({})\n",
            clean_app, clean_app
        )
    });

    let mut lines: Vec<String> = existing
        .lines()
        .filter(|l| {
            let t = l.trim();
            !t.starts_with(&format!("addappid({})", clean_dlc))
                && !t.starts_with(&format!("addappid({},", clean_dlc))
        })
        .map(String::from)
        .collect();

    if enable {
        let key = depotkeys::get_key(clean_dlc).or_else(|| {
            clean_dlc
                .parse::<u64>()
                .ok()
                .and_then(|n| depotkeys::get_key(&(n + 1).to_string()))
        });
        if let Some(k) = key {
            lines.push(format!("addappid({}, 0, \"{}\")", clean_dlc, k));
        } else {
            lines.push(format!("addappid({})", clean_dlc));
        }
    }

    let body = lines.join("\n") + "\n";
    match fs::write(&target_file, body.as_bytes()) {
        Ok(_) => ActionResult {
            ok: true,
            message: if enable {
                format!("DLC {} eklendi -> {}.lua", clean_dlc, clean_app)
            } else {
                format!("DLC {} çıkarıldı -> {}.lua", clean_dlc, clean_app)
            },
        },
        Err(e) => ActionResult {
            ok: false,
            message: format!("Lua güncellenemedi: {}", e),
        },
    }
}

pub fn import_lua_file(steam_root: &Path, file_name: &str, content: &str) -> ActionResult {
    let clean_name = Path::new(file_name)
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("imported.lua");
    let final_name = if clean_name.ends_with(".lua") {
        clean_name.to_string()
    } else {
        format!("{}.lua", clean_name)
    };
    if content.trim().is_empty() {
        return ActionResult {
            ok: false,
            message: "Boş .lua dosyası içe aktarılamaz.".into(),
        };
    }

    let lua_dir = steam_root.join("config").join("lua");
    if let Err(e) = fs::create_dir_all(&lua_dir) {
        return ActionResult {
            ok: false,
            message: format!("Klasör oluşturulamadı: {}", e),
        };
    }
    let target = lua_dir.join(&final_name);
    match fs::write(&target, content.as_bytes()) {
        Ok(_) => ActionResult {
            ok: true,
            message: format!("{} kütüphaneye eklendi.", final_name),
        },
        Err(e) => ActionResult {
            ok: false,
            message: format!("Dosya yazılamadı: {}", e),
        },
    }
}

