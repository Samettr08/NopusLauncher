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
    // Stop Steam first so dwmapi.dll / OpenSteamTool.dll are not locked
    crate::steam::stop_steam();

    let removed = match clean_legacy_steam_dlls(steam_root) {
        Ok(r) => r,
        Err(e) => {
            return ActionResult {
                ok: false,
                message: e,
            };
        }
    };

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

    let marker = steam_root.join("nopus_infra.json");
    let _ = fs::write(
        &marker,
        r#"{"engine":"NopusNative","version":"3.2.0"}"#,
    );

    if !steam_root.join("steamui.dll").exists() {
        return ActionResult {
            ok: false,
            message: format!(
                "Eski DLL'ler temizlendi ancak {} içinde steamui.dll bulunamadı. Steam kurulumunu doğrulayın.",
                steam_root.display()
            ),
        };
    }

    let cleaned_note = if removed.is_empty() {
        "temiz".to_string()
    } else {
        format!("{} eski dosya silindi", removed.len())
    };

    ActionResult {
        ok: true,
        message: format!(
            "Nopus yerel altyapısı kuruldu ({}) -> {}",
            cleaned_note,
            steam_root.display()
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

