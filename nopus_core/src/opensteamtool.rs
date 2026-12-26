use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;

use crate::depotkeys;
use crate::steam::ActionResult;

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
    let _ = crate::nopus_engine::init_engine();
    let db_present = crate::nopus_engine::library_db_path().exists();
    let games_dir_present = crate::nopus_engine::games_dir().exists();
    let cfg_present = crate::nopus_engine::engine_config_path().exists();

    let Some(root) = steam_root else {
        return InfraStatus {
            steam_found: false,
            steam_path: String::new(),
            dwmapi_present: true,
            xinput_present: true,
            core_dll_present: db_present,
            toml_present: cfg_present,
            lua_dir_present: games_dir_present,
            ready: db_present && games_dir_present,
        };
    };

    let legacy_dirty = has_legacy_hijack_dll(root);

    InfraStatus {
        steam_found: true,
        steam_path: root.to_string_lossy().to_string(),
        dwmapi_present: !legacy_dirty,
        xinput_present: !legacy_dirty,
        core_dll_present: db_present,
        toml_present: cfg_present,
        lua_dir_present: games_dir_present,
        ready: !legacy_dirty && db_present && games_dir_present,
    }
}

pub fn install_opensteamtool_opt(steam_root: Option<&Path>) -> ActionResult {
    if let Err(e) = crate::nopus_engine::init_engine() {
        return ActionResult {
            ok: false,
            message: format!("NopusEngine başlatılamadı: {}", e),
        };
    }

    let mut removed = Vec::new();
    if let Some(root) = steam_root {
        crate::steam::stop_steam();
        match clean_legacy_steam_dlls(root) {
            Ok(r) => removed = r,
            Err(e) => {
                return ActionResult {
                    ok: false,
                    message: e,
                };
            }
        }
        let _ = fs::create_dir_all(root.join("config").join("lua"));
        let _ = fs::create_dir_all(root.join("depotcache"));
        let _ = fs::create_dir_all(root.join("steamapps").join("common"));

        let vdf_path = root.join("config").join("config.vdf");
        let vdf_bak = root.join("config").join("config.vdf.nopus_bak");
        if vdf_path.exists() && !vdf_bak.exists() {
            let _ = fs::copy(&vdf_path, &vdf_bak);
        }

        let _ = fs::write(
            root.join("nopus_infra.json"),
            r#"{"engine":"NopusEngine","version":"4.0.0"}"#,
        );
    }

    let cleaned_note = if removed.is_empty() {
        "temiz".to_string()
    } else {
        format!("{} eski DLL temizlendi", removed.len())
    };

    ActionResult {
        ok: true,
        message: format!(
            "NopusEngine v4.0.0 hazır ({}) -> {}",
            cleaned_note,
            crate::nopus_engine::games_dir().display()
        ),
    }
}

pub fn install_opensteamtool(steam_root: &Path) -> ActionResult {
    install_opensteamtool_opt(Some(steam_root))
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

    if depotkeys::current_count() == 0 {
        let loaded = depotkeys::load_cached_depotkeys();
        if loaded == 0 {
            let sync_res = depotkeys::sync_depotkeys();
            if !sync_res.ok && depotkeys::current_count() == 0 {
                return ActionResult {
                    ok: false,
                    message: format!("Depot anahtarları indirilemedi: {}", sync_res.message),
                };
            }
        }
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

    let vdf_added = match inject_keys_into_config_vdf(steam_root, &kv_pairs) {
        Ok(n) => n,
        Err(e) => {
            return ActionResult {
                ok: false,
                message: format!("config.vdf güncellenemedi: {}", e),
            };
        }
    };

    if let Err(e) = ensure_appmanifest_acf(steam_root, clean_app) {
        return ActionResult {
            ok: false,
            message: format!("appmanifest_{}.acf oluşturulamadı: {}", clean_app, e),
        };
    }

    let target_file = lua_dir.join(format!("{}.lua", clean_app));
    let body = lines.join("\n") + "\n";

    match fs::write(&target_file, body.as_bytes()) {
        Ok(_) => ActionResult {
            ok: true,
            message: format!(
                "{} kütüphaneye eklendi ({} depot/DLC, {} key config.vdf'ye yazıldı + appmanifest)",
                clean_app,
                written_depots.len(),
                vdf_added
            ),
        },
        Err(e) => ActionResult {
            ok: false,
            message: format!("Kayıt yazılamadı: {}", e),
        },
    }
}

pub fn write_game_lua_best_effort(
    steam_root: &Path,
    app_id: &str,
    extra_depots: &[CustomDepotInput],
) -> ActionResult {
    write_game_lua(steam_root, app_id, extra_depots)
}

pub fn fetch_steam_app_name_safe(app_id: &str) -> String {
    fetch_steam_app_name(app_id)
}

fn fetch_steam_app_name(app_id: &str) -> String {
    let url = format!(
        "https://store.steampowered.com/api/appdetails?appids={}&filters=basic&l=english",
        app_id
    );
    let agent = ureq::AgentBuilder::new()
        .timeout(std::time::Duration::from_secs(3))
        .build();
    if let Ok(resp) = agent.get(&url).call() {
        if let Ok(val) = resp.into_json::<serde_json::Value>() {
            if let Some(name) = val
                .get(app_id)
                .and_then(|x| x.get("data"))
                .and_then(|d| d.get("name"))
                .and_then(|n| n.as_str())
            {
                let trimmed = name.trim();
                if !trimmed.is_empty() {
                    return trimmed.replace('"', "");
                }
            }
        }
    }
    format!("Nopus App {}", app_id)
}

fn ensure_appmanifest_acf(steam_root: &Path, app_id: &str) -> std::io::Result<()> {
    let steamapps = steam_root.join("steamapps");
    fs::create_dir_all(steamapps.join("common"))?;
    let acf_path = steamapps.join(format!("appmanifest_{}.acf", app_id));
    if acf_path.exists() {
        return Ok(());
    }

    let app_name = fetch_steam_app_name(app_id);
    let safe_dir: String = app_name
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == ' ' || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect();
    let install_dir = if safe_dir.trim().is_empty() {
        format!("App_{}", app_id)
    } else {
        safe_dir.trim().to_string()
    };
    let _ = fs::create_dir_all(steamapps.join("common").join(&install_dir));

    let acf = format!(
        "\"AppState\"\n{{\n\t\"appid\"\t\t\"{}\"\n\t\"Universe\"\t\t\"1\"\n\t\"name\"\t\t\"{}\"\n\t\"StateFlags\"\t\t\"4\"\n\t\"installdir\"\t\t\"{}\"\n\t\"LastUpdated\"\t\t\"0\"\n\t\"SizeOnDisk\"\t\t\"0\"\n\t\"NopusManaged\"\t\t\"1\"\n}}\n",
        app_id, app_name, install_dir
    );
    fs::write(&acf_path, acf.as_bytes())
}

fn find_matching_brace(s: &str, open_pos: usize) -> Option<usize> {
    let mut depth = 0usize;
    let mut in_quotes = false;
    let mut escaped = false;
    for (idx, ch) in s[open_pos..].char_indices() {
        if escaped {
            escaped = false;
            continue;
        }
        match ch {
            '\\' if in_quotes => escaped = true,
            '"' => in_quotes = !in_quotes,
            '{' if !in_quotes => depth += 1,
            '}' if !in_quotes => {
                depth = depth.saturating_sub(1);
                if depth == 0 {
                    return Some(open_pos + idx);
                }
            }
            _ => {}
        }
    }
    None
}

fn inject_keys_into_config_vdf(
    steam_root: &Path,
    pairs: &[(String, String)],
) -> std::io::Result<usize> {
    if pairs.is_empty() {
        return Ok(0);
    }
    let vdf_path = steam_root.join("config").join("config.vdf");
    if !vdf_path.exists() {
        return Ok(0);
    }
    let mut content = fs::read_to_string(&vdf_path)?;

    let (insert_pos, block_end) = if let Some(depots_idx) = content.find("\"depots\"") {
        let Some(brace_rel) = content[depots_idx..].find('{') else {
            return Ok(0);
        };
        let open_pos = depots_idx + brace_rel;
        let end_pos = find_matching_brace(&content, open_pos).unwrap_or(content.len());
        (open_pos + 1, end_pos)
    } else if let Some(steam_idx) = content.find("\"Steam\"") {
        let Some(brace_rel) = content[steam_idx..].find('{') else {
            return Ok(0);
        };
        let open_pos = steam_idx + brace_rel + 1;
        let depots_stub = "\n\t\t\t\t\"depots\"\n\t\t\t\t{\n\t\t\t\t}";
        content.insert_str(open_pos, depots_stub);
        let new_depots_idx = open_pos + depots_stub.find("\"depots\"").unwrap_or(0);
        let new_brace_rel = content[new_depots_idx..].find('{').unwrap_or(0);
        let new_open = new_depots_idx + new_brace_rel;
        let new_end = find_matching_brace(&content, new_open).unwrap_or(content.len());
        (new_open + 1, new_end)
    } else {
        return Ok(0);
    };

    let depots_slice = &content[insert_pos..block_end];
    let mut additions = String::new();
    let mut added = 0usize;
    for (did, key) in pairs {
        let needle = format!("\"{}\"", did);
        if !depots_slice.contains(&needle) {
            additions.push_str(&format!(
                "\n\t\t\t\t\t\"{}\"\n\t\t\t\t\t{{\n\t\t\t\t\t\t\"DecryptionKey\"\t\t\"{}\"\n\t\t\t\t\t}}",
                did, key
            ));
            added += 1;
        }
    }
    if additions.is_empty() {
        return Ok(0);
    }

    let mut updated = String::with_capacity(content.len() + additions.len());
    updated.push_str(&content[..insert_pos]);
    updated.push_str(&additions);
    updated.push_str(&content[insert_pos..]);
    fs::write(&vdf_path, updated.as_bytes())?;
    Ok(added)
}

pub fn remove_game_lua(steam_root: &Path, app_id: &str) -> ActionResult {
    let clean_app = app_id.trim();
    let target_file = steam_root
        .join("config")
        .join("lua")
        .join(format!("{}.lua", clean_app));
    let acf_path = steam_root
        .join("steamapps")
        .join(format!("appmanifest_{}.acf", clean_app));
    if acf_path.exists() {
        if let Ok(body) = fs::read_to_string(&acf_path) {
            if body.contains("\"NopusManaged\"") {
                let _ = fs::remove_file(&acf_path);
            }
        }
    }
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

