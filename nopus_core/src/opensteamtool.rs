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

    let dwmapi_present = root.join("dwmapi.dll").exists();
    let xinput_present = root.join("xinput1_4.dll").exists();
    let core_dll_present = root.join("OpenSteamTool.dll").exists();
    let toml_present = root.join("opensteamtool.toml").exists();
    let lua_dir_present = root.join("config").join("lua").exists();

    InfraStatus {
        steam_found: true,
        steam_path: root.to_string_lossy().to_string(),
        dwmapi_present,
        xinput_present,
        core_dll_present,
        toml_present,
        lua_dir_present,
        ready: dwmapi_present && xinput_present && core_dll_present,
    }
}

fn is_pe_x64(path: &Path) -> Option<bool> {
    let bytes = fs::read(path).ok()?;
    if bytes.len() < 0x40 || &bytes[0..2] != b"MZ" {
        return None;
    }
    let pe_offset = u32::from_le_bytes(bytes[0x3C..0x40].try_into().ok()?) as usize;
    if bytes.len() < pe_offset + 6 || &bytes[pe_offset..pe_offset + 4] != b"PE\0\0" {
        return None;
    }
    let machine = u16::from_le_bytes(bytes[pe_offset + 4..pe_offset + 6].try_into().ok()?);
    match machine {
        0x8664 => Some(true),  // IMAGE_FILE_MACHINE_AMD64 (64-bit)
        0x014c => Some(false), // IMAGE_FILE_MACHINE_I386 (32-bit)
        _ => None,
    }
}

pub fn install_opensteamtool(steam_root: &Path) -> ActionResult {
    let steamui = steam_root.join("steamui.dll");
    let steamexe = steam_root.join("steam.exe");
    if is_pe_x64(&steamui) == Some(false) || is_pe_x64(&steamexe) == Some(false) {
        for dll in ["dwmapi.dll", "xinput1_4.dll", "OpenSteamTool.dll"] {
            let p = steam_root.join(dll);
            if p.exists() {
                if let Err(e) = fs::remove_file(&p) {
                    return ActionResult {
                        ok: false,
                        message: format!("Uyumsuz {} silinemedi (Yönetici izni gerekir): {}", dll, e),
                    };
                }
            }
        }
        return ActionResult {
            ok: false,
            message: "Steam istemciniz 32-bit (x86) olduğu için 64-bit altyapı DLL'leri 'Failed to load steamui.dll' hatasına yol açar. Uyumsuz DLL'ler temizlendi. Steam Ayarlar > Arayüz üzerinden 64-bit / Steam Beta istemcisine geçin."
                .into(),
        };
    }

    let resp = ureq::get(OPENSTEAMTOOL_RELEASE_URL)
        .set("User-Agent", "NopusLauncher/0.1")
        .call();

    let bytes = match resp {
        Ok(r) => {
            let mut buf = Vec::new();
            if let Err(e) = r.into_reader().read_to_end(&mut buf) {
                return ActionResult {
                    ok: false,
                    message: format!("OpenSteamTool arşivi okunamadı: {}", e),
                };
            }
            buf
        }
        Err(e) => {
            return ActionResult {
                ok: false,
                message: format!("OpenSteamTool indirilemedi: {}", e),
            };
        }
    };

    let reader = Cursor::new(bytes);
    let mut archive = match zip::ZipArchive::new(reader) {
        Ok(a) => a,
        Err(e) => {
            return ActionResult {
                ok: false,
                message: format!("ZIP açılamadı: {}", e),
            };
        }
    };

    let mut extracted = Vec::new();
    for i in 0..archive.len() {
        let Ok(mut file) = archive.by_index(i) else {
            continue;
        };
        let Some(name) = file.enclosed_name().and_then(|p| p.file_name().map(|n| n.to_os_string())) else {
            continue;
        };
        let fname = name.to_string_lossy().to_string();
        if matches!(
            fname.as_str(),
            "dwmapi.dll" | "xinput1_4.dll" | "OpenSteamTool.dll"
        ) {
            let mut content = Vec::new();
            if file.read_to_end(&mut content).is_ok() {
                let target = steam_root.join(&fname);
                if let Err(e) = fs::write(&target, &content) {
                    return ActionResult {
                        ok: false,
                        message: format!(
                            "{} yazılamadı (Steam açık olabilir, önce Steam'i kapatın): {}",
                            fname, e
                        ),
                    };
                }
                extracted.push(fname);
            }
        }
    }

    let lua_dir = steam_root.join("config").join("lua");
    let _ = fs::create_dir_all(&lua_dir);

    let toml_path = steam_root.join("opensteamtool.toml");
    if !toml_path.exists() {
        let _ = fs::write(&toml_path, DEFAULT_TOML);
    }

    if extracted.is_empty() {
        ActionResult {
            ok: false,
            message: "Arşiv içinde beklenen OpenSteamTool DLL dosyaları bulunamadı.".into(),
        }
    } else {
        ActionResult {
            ok: true,
            message: format!(
                "OpenSteamTool altyapısı kuruldu: {} -> {}",
                extracted.join(", "),
                steam_root.display()
            ),
        }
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
            }
        }
    }

    let target_file = lua_dir.join(format!("{}.lua", clean_app));
    let body = lines.join("\n") + "\n";

    match fs::write(&target_file, body.as_bytes()) {
        Ok(_) => ActionResult {
            ok: true,
            message: format!(
                "{}.lua otomatik yazıldı ({} depot/DLC kaydı) -> {}",
                clean_app,
                written_depots.len(),
                target_file.display()
            ),
        },
        Err(e) => ActionResult {
            ok: false,
            message: format!("Lua dosyası yazılamadı: {}", e),
        },
    }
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

