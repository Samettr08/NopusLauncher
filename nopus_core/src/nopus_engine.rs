use once_cell::sync::Lazy;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use crate::depotkeys;
use crate::opensteamtool::{self, CustomDepotInput};
use crate::steam::{self, ActionResult};

static DB_LOCK: Lazy<Mutex<()>> = Lazy::new(|| Mutex::new(()));

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct NopusDepot {
    pub depot_id: String,
    pub key: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct NopusGame {
    pub app_id: String,
    pub name: String,
    #[serde(default)]
    pub header_image: String,
    #[serde(default)]
    pub install_dir: String,
    #[serde(default)]
    pub exe_path: String,
    #[serde(default)]
    pub depots: Vec<NopusDepot>,
    #[serde(default)]
    pub dlcs: Vec<String>,
    #[serde(default)]
    pub added_at: u64,
}

#[derive(Serialize, Deserialize, Default)]
struct LibraryDb {
    #[serde(default = "default_version")]
    version: String,
    #[serde(default)]
    games: HashMap<String, NopusGame>,
}

fn default_version() -> String {
    "4.0.0".to_string()
}

pub fn games_dir() -> PathBuf {
    let dir = depotkeys::cache_dir().join("Games");
    let _ = fs::create_dir_all(&dir);
    dir
}

pub fn library_db_path() -> PathBuf {
    depotkeys::cache_dir().join("library.json")
}

pub fn engine_config_path() -> PathBuf {
    depotkeys::cache_dir().join("engine_config.json")
}

fn now_unix() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn sanitize_folder_name(name: &str, app_id: &str) -> String {
    let clean: String = name
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == ' ' || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect();
    let trimmed = clean.trim().trim_matches('.').to_string();
    if trimmed.is_empty() {
        format!("App_{}", app_id)
    } else {
        trimmed
    }
}

fn load_db_unlocked() -> LibraryDb {
    let path = library_db_path();
    if let Ok(raw) = fs::read_to_string(&path) {
        if let Ok(db) = serde_json::from_str::<LibraryDb>(&raw) {
            return db;
        }
    }
    LibraryDb {
        version: default_version(),
        games: HashMap::new(),
    }
}

fn save_db_unlocked(db: &LibraryDb) -> Result<(), String> {
    let path = library_db_path();
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Klasör oluşturulamadı: {}", e))?;
    }
    let json = serde_json::to_string_pretty(db).map_err(|e| format!("JSON hatası: {}", e))?;
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, json.as_bytes()).map_err(|e| format!("Veritabanı yazılamadı: {}", e))?;
    if fs::rename(&tmp, &path).is_err() {
        fs::write(&path, json.as_bytes()).map_err(|e| format!("Veritabanı kaydedilemedi: {}", e))?;
        let _ = fs::remove_file(&tmp);
    }
    Ok(())
}

fn write_game_manifest(game: &NopusGame) {
    if game.install_dir.trim().is_empty() {
        return;
    }
    let dir = PathBuf::from(&game.install_dir);
    if fs::create_dir_all(&dir).is_ok() {
        let manifest_path = dir.join("nopus_manifest.json");
        if let Ok(json) = serde_json::to_string_pretty(game) {
            let _ = fs::write(manifest_path, json.as_bytes());
        }
    }
}

pub fn init_engine() -> Result<(), String> {
    let _guard = DB_LOCK.lock().map_err(|_| "Veritabanı kilidi alınamadı".to_string())?;
    let _ = games_dir();
    let cfg = engine_config_path();
    if !cfg.exists() {
        let _ = fs::write(
            &cfg,
            r#"{"engine":"NopusEngine","version":"4.0.0","mode":"standalone"}"#,
        );
    }
    let db_path = library_db_path();
    if !db_path.exists() {
        let db = LibraryDb {
            version: default_version(),
            games: HashMap::new(),
        };
        save_db_unlocked(&db)?;
    }
    Ok(())
}

pub fn list_games(installed_ids: &HashSet<String>, steam_root: Option<&Path>) -> Vec<steam::LuaGameEntry> {
    let _guard = DB_LOCK.lock().ok();
    let mut db = load_db_unlocked();

    // Migrate any existing Steam config/lua/*.lua files into Nopus library automatically
    if let Some(root) = steam_root {
        let lua_dir = root.join("config").join("lua");
        if let Ok(entries) = fs::read_dir(&lua_dir) {
            let mut changed = false;
            for entry in entries.flatten() {
                let p = entry.path();
                if p.extension().and_then(|s| s.to_str()) != Some("lua") {
                    continue;
                }
                let stem = p.file_stem().and_then(|s| s.to_str()).unwrap_or_default();
                if stem == "manifest" || stem.is_empty() || !stem.chars().all(|c| c.is_ascii_digit()) {
                    continue;
                }
                if !db.games.contains_key(stem) {
                    let active = steam::parse_lua_active_depots(&p);
                    let depots = active
                        .into_iter()
                        .map(|did| NopusDepot {
                            key: depotkeys::get_key(&did).unwrap_or_default(),
                            depot_id: did,
                        })
                        .collect();
                    let folder = games_dir().join(format!("App_{}", stem));
                    db.games.insert(
                        stem.to_string(),
                        NopusGame {
                            app_id: stem.to_string(),
                            name: format!("Steam App #{}", stem),
                            header_image: format!(
                                "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{}/header.jpg",
                                stem
                            ),
                            install_dir: folder.to_string_lossy().to_string(),
                            exe_path: String::new(),
                            depots,
                            dlcs: Vec::new(),
                            added_at: now_unix(),
                        },
                    );
                    changed = true;
                }
            }
            if changed {
                let _ = save_db_unlocked(&db);
            }
        }
    }

    let mut out: Vec<steam::LuaGameEntry> = db
        .games
        .values()
        .map(|g| {
            let active_depots: Vec<String> = g.depots.iter().map(|d| d.depot_id.clone()).collect();
            let has_local_exe = !g.exe_path.is_empty() && Path::new(&g.exe_path).exists();
            let in_depotkeys = !active_depots.is_empty()
                || depotkeys::get_key(&g.app_id).is_some()
                || g.app_id
                    .parse::<u64>()
                    .ok()
                    .is_some_and(|n| depotkeys::get_key(&(n + 1).to_string()).is_some());

            steam::LuaGameEntry {
                app_id: g.app_id.clone(),
                file_name: format!("{}.nopus", g.app_id),
                depot_count: active_depots.len().max(1),
                active_depots,
                installed_on_system: has_local_exe || installed_ids.contains(&g.app_id),
                in_depotkeys,
                name: if g.name.is_empty() {
                    None
                } else {
                    Some(g.name.clone())
                },
                exe_path: if g.exe_path.is_empty() {
                    None
                } else {
                    Some(g.exe_path.clone())
                },
                install_dir: if g.install_dir.is_empty() {
                    None
                } else {
                    Some(g.install_dir.clone())
                },
            }
        })
        .collect();

    out.sort_by(|a, b| a.app_id.cmp(&b.app_id));
    out
}

pub fn get_game(app_id: &str) -> Option<NopusGame> {
    let _guard = DB_LOCK.lock().ok()?;
    let db = load_db_unlocked();
    db.games.get(app_id.trim()).cloned()
}

pub fn add_game(
    steam_root: Option<&Path>,
    app_id: &str,
    name_hint: Option<&str>,
    extra_depots: &[CustomDepotInput],
) -> ActionResult {
    let clean_app = app_id.trim();
    if clean_app.is_empty() || !clean_app.chars().all(|c| c.is_ascii_digit()) {
        return ActionResult {
            ok: false,
            message: "Geçerli bir sayısal AppID girin.".into(),
        };
    }

    if depotkeys::current_count() == 0 {
        let _ = depotkeys::load_cached_depotkeys();
    }

    let mut depots = Vec::new();
    let mut seen = HashSet::new();

    for d in extra_depots {
        let did = d.depot_id.trim().to_string();
        if did.is_empty() || !seen.insert(did.clone()) {
            continue;
        }
        let key = d
            .key
            .as_ref()
            .map(|k| k.trim().to_string())
            .filter(|k| !k.is_empty())
            .or_else(|| depotkeys::get_key(&did))
            .unwrap_or_default();
        depots.push(NopusDepot { depot_id: did, key });
    }

    if let Ok(base_num) = clean_app.parse::<u64>() {
        for offset in 0..=20u64 {
            let candidate = (base_num + offset).to_string();
            if seen.contains(&candidate) {
                continue;
            }
            if let Some(key) = depotkeys::get_key(&candidate) {
                seen.insert(candidate.clone());
                depots.push(NopusDepot {
                    depot_id: candidate,
                    key,
                });
            }
        }
    }

    let resolved_name = name_hint
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| opensteamtool::fetch_steam_app_name_safe(clean_app));

    let folder_name = sanitize_folder_name(&resolved_name, clean_app);
    let install_dir = games_dir().join(&folder_name);

    {
        let Ok(_guard) = DB_LOCK.lock() else {
            return ActionResult {
                ok: false,
                message: "Veritabanı kilidi alınamadı.".into(),
            };
        };
        let mut db = load_db_unlocked();
        let existing = db.games.get(clean_app).cloned();

        let game = NopusGame {
            app_id: clean_app.to_string(),
            name: resolved_name.clone(),
            header_image: format!(
                "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{}/header.jpg",
                clean_app
            ),
            install_dir: existing
                .as_ref()
                .map(|g| g.install_dir.clone())
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| install_dir.to_string_lossy().to_string()),
            exe_path: existing.as_ref().map(|g| g.exe_path.clone()).unwrap_or_default(),
            depots: if depots.is_empty() {
                existing.as_ref().map(|g| g.depots.clone()).unwrap_or_default()
            } else {
                depots.clone()
            },
            dlcs: existing.as_ref().map(|g| g.dlcs.clone()).unwrap_or_default(),
            added_at: existing.map(|g| g.added_at).unwrap_or_else(now_unix),
        };

        write_game_manifest(&game);
        db.games.insert(clean_app.to_string(), game);
        if let Err(e) = save_db_unlocked(&db) {
            return ActionResult { ok: false, message: e };
        }
    }

    // Best-effort Steam sync if Steam is installed (never fails add_game)
    if let Some(root) = steam_root {
        let _ = opensteamtool::write_game_lua_best_effort(root, clean_app, extra_depots);
    }

    let key_count = depots.iter().filter(|d| !d.key.is_empty()).count();
    ActionResult {
        ok: true,
        message: format!(
            "{} ({}) Nopus kütüphanesine eklendi ({} depot, {} anahtar).",
            resolved_name,
            clean_app,
            depots.len(),
            key_count
        ),
    }
}

pub fn remove_game(steam_root: Option<&Path>, app_id: &str) -> ActionResult {
    let clean_app = app_id.trim();
    if clean_app.is_empty() {
        return ActionResult {
            ok: false,
            message: "Geçersiz AppID.".into(),
        };
    }

    let removed_from_db = {
        let Ok(_guard) = DB_LOCK.lock() else {
            return ActionResult {
                ok: false,
                message: "Veritabanı kilidi alınamadı.".into(),
            };
        };
        let mut db = load_db_unlocked();
        let existed = db.games.remove(clean_app).is_some();
        if existed {
            if let Err(e) = save_db_unlocked(&db) {
                return ActionResult { ok: false, message: e };
            }
        }
        existed
    };

    if let Some(root) = steam_root {
        let _ = opensteamtool::remove_game_lua(root, clean_app);
    }

    if removed_from_db {
        ActionResult {
            ok: true,
            message: format!("{} Nopus kütüphanesinden kaldırıldı.", clean_app),
        }
    } else {
        ActionResult {
            ok: false,
            message: format!("{} kütüphanede bulunamadı.", clean_app),
        }
    }
}

pub fn toggle_dlc(
    steam_root: Option<&Path>,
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

    {
        let Ok(_guard) = DB_LOCK.lock() else {
            return ActionResult {
                ok: false,
                message: "Veritabanı kilidi alınamadı.".into(),
            };
        };
        let mut db = load_db_unlocked();
        let game = db.games.entry(clean_app.to_string()).or_insert_with(|| NopusGame {
            app_id: clean_app.to_string(),
            name: format!("Steam App #{}", clean_app),
            header_image: format!(
                "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{}/header.jpg",
                clean_app
            ),
            install_dir: games_dir()
                .join(format!("App_{}", clean_app))
                .to_string_lossy()
                .to_string(),
            exe_path: String::new(),
            depots: Vec::new(),
            dlcs: Vec::new(),
            added_at: now_unix(),
        });

        if enable {
            if !game.dlcs.iter().any(|d| d == clean_dlc) {
                game.dlcs.push(clean_dlc.to_string());
            }
            if !game.depots.iter().any(|d| d.depot_id == clean_dlc) {
                let key = depotkeys::get_key(clean_dlc)
                    .or_else(|| {
                        clean_dlc
                            .parse::<u64>()
                            .ok()
                            .and_then(|n| depotkeys::get_key(&(n + 1).to_string()))
                    })
                    .unwrap_or_default();
                game.depots.push(NopusDepot {
                    depot_id: clean_dlc.to_string(),
                    key,
                });
            }
        } else {
            game.dlcs.retain(|d| d != clean_dlc);
            game.depots.retain(|d| d.depot_id != clean_dlc);
        }

        write_game_manifest(game);
        if let Err(e) = save_db_unlocked(&db) {
            return ActionResult { ok: false, message: e };
        }
    }

    if let Some(root) = steam_root {
        let _ = opensteamtool::toggle_dlc_in_lua(root, clean_app, clean_dlc, enable);
    }

    ActionResult {
        ok: true,
        message: if enable {
            format!("DLC {} etkinleştirildi.", clean_dlc)
        } else {
            format!("DLC {} devre dışı bırakıldı.", clean_dlc)
        },
    }
}

pub fn import_lua(steam_root: Option<&Path>, file_name: &str, content: &str) -> ActionResult {
    if content.trim().is_empty() {
        return ActionResult {
            ok: false,
            message: "Boş .lua dosyası içe aktarılamaz.".into(),
        };
    }

    let stem = Path::new(file_name)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .trim()
        .to_string();

    let mut main_app_id = if stem.chars().all(|c| c.is_ascii_digit()) && !stem.is_empty() {
        stem.clone()
    } else {
        String::new()
    };

    let mut depots = Vec::new();
    for line in content.lines() {
        let t = line.trim();
        if let Some(rest) = t.strip_prefix("addappid(") {
            let inner = rest.trim_end_matches(')').trim();
            let parts: Vec<&str> = inner.split(',').collect();
            let id: String = parts
                .first()
                .map(|s| s.trim().chars().take_while(|c| c.is_ascii_digit()).collect())
                .unwrap_or_default();
            if id.is_empty() {
                continue;
            }
            if main_app_id.is_empty() {
                main_app_id = id.clone();
            }
            let key = parts
                .get(2)
                .map(|s| s.trim().trim_matches('"').trim_matches('\'').to_string())
                .filter(|s| !s.is_empty());
            depots.push(CustomDepotInput { depot_id: id, key });
        }
    }

    if main_app_id.is_empty() {
        return ActionResult {
            ok: false,
            message: "Lua dosyasında geçerli bir AppID bulunamadı.".into(),
        };
    }

    if let Some(root) = steam_root {
        let _ = opensteamtool::import_lua_file(root, file_name, content);
    }

    add_game(steam_root, &main_app_id, None, &depots)
}

pub fn set_game_exe(app_id: &str, exe_path: &str) -> ActionResult {
    let clean_app = app_id.trim();
    let clean_exe = exe_path.trim().trim_matches('"');
    if clean_app.is_empty() || clean_exe.is_empty() {
        return ActionResult {
            ok: false,
            message: "Geçerli bir AppID ve çalıştırılabilir (.exe) dosya yolu girin.".into(),
        };
    }
    let p = Path::new(clean_exe);
    if !p.exists() {
        return ActionResult {
            ok: false,
            message: format!("Dosya bulunamadı: {}", clean_exe),
        };
    }

    let Ok(_guard) = DB_LOCK.lock() else {
        return ActionResult {
            ok: false,
            message: "Veritabanı kilidi alınamadı.".into(),
        };
    };
    let mut db = load_db_unlocked();
    let Some(game) = db.games.get_mut(clean_app) else {
        return ActionResult {
            ok: false,
            message: "Önce oyunu Nopus kütüphanesine ekleyin.".into(),
        };
    };

    game.exe_path = clean_exe.to_string();
    if let Some(parent) = p.parent() {
        game.install_dir = parent.to_string_lossy().to_string();
    }
    write_game_manifest(game);

    match save_db_unlocked(&db) {
        Ok(_) => ActionResult {
            ok: true,
            message: format!("Oyun dosyası bağlandı: {}", clean_exe),
        },
        Err(e) => ActionResult { ok: false, message: e },
    }
}

pub fn launch_game(app_id: &str, steam_root: Option<&Path>) -> ActionResult {
    let clean_app = app_id.trim();
    if clean_app.is_empty() {
        return ActionResult {
            ok: false,
            message: "Geçersiz AppID.".into(),
        };
    }

    if let Some(game) = get_game(clean_app) {
        if !game.exe_path.is_empty() {
            let exe = Path::new(&game.exe_path);
            if exe.exists() {
                let mut cmd = std::process::Command::new(exe);
                if let Some(parent) = exe.parent() {
                    cmd.current_dir(parent);
                }
                return match cmd.spawn() {
                    Ok(_) => ActionResult {
                        ok: true,
                        message: format!("{} başlatılıyor...", game.name),
                    },
                    Err(e) => ActionResult {
                        ok: false,
                        message: format!("Oyun başlatılamadı: {}", e),
                    },
                };
            }
        }
    }

    if let Some(root) = steam_root {
        let installed = steam::scan_installed_games(root);
        if installed.iter().any(|g| g.app_id == clean_app) {
            return steam::launch_steam_uri(&format!("steam://rungameid/{}", clean_app));
        }
    }

    ActionResult {
        ok: false,
        message: "Bu oyun için henüz yerel .exe dosyası bağlanmamış. Oyun detayından 'Oyun Dosyası Bağla' ile .exe yolunu seçin.".into(),
    }
}

pub fn open_folder(target: &str) -> ActionResult {
    let path = if target.trim().is_empty() {
        games_dir()
    } else {
        PathBuf::from(target.trim())
    };
    let _ = fs::create_dir_all(&path);

    #[cfg(windows)]
    {
        match std::process::Command::new("explorer").arg(&path).spawn() {
            Ok(_) => ActionResult {
                ok: true,
                message: format!("Klasör açıldı: {}", path.display()),
            },
            Err(e) => ActionResult {
                ok: false,
                message: format!("Klasör açılamadı: {}", e),
            },
        }
    }
    #[cfg(not(windows))]
    {
        let _ = std::process::Command::new("xdg-open").arg(&path).spawn();
        ActionResult {
            ok: true,
            message: format!("Klasör: {}", path.display()),
        }
    }
}
