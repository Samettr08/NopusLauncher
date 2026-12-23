use once_cell::sync::Lazy;
use serde::Serialize;
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::sync::RwLock;

pub const DEPOTKEYS_URL: &str =
    "https://raw.githubusercontent.com/Samettr08/Depo/refs/heads/main/depotkeys.json";

static DEPOT_MAP: Lazy<RwLock<HashMap<String, String>>> =
    Lazy::new(|| RwLock::new(HashMap::new()));

#[derive(Serialize)]
pub struct DepotMatch {
    pub depot_id: String,
    pub key: String,
}

#[derive(Serialize)]
pub struct SyncResult {
    pub ok: bool,
    pub count: usize,
    pub message: String,
}

pub fn cache_dir() -> PathBuf {
    let base = dirs::data_local_dir()
        .or_else(dirs::home_dir)
        .unwrap_or_else(|| PathBuf::from("."));
    let dir = base.join("NopusLauncher");
    let _ = fs::create_dir_all(&dir);
    dir
}

pub fn depotkeys_cache_path() -> PathBuf {
    cache_dir().join("depotkeys.json")
}

pub fn load_cached_depotkeys() -> usize {
    let path = depotkeys_cache_path();
    if !path.exists() {
        return 0;
    }
    match fs::read_to_string(&path) {
        Ok(content) => parse_and_store(&content),
        Err(_) => 0,
    }
}

fn parse_and_store(json_str: &str) -> usize {
    match serde_json::from_str::<HashMap<String, String>>(json_str) {
        Ok(map) => {
            let len = map.len();
            if let Ok(mut guard) = DEPOT_MAP.write() {
                *guard = map;
            }
            len
        }
        Err(_) => 0,
    }
}

pub fn sync_depotkeys() -> SyncResult {
    use std::io::Read;

    let resp = ureq::get(DEPOTKEYS_URL)
        .set("User-Agent", "NopusLauncher/0.1")
        .call();

    match resp {
        Ok(r) => {
            let mut body = String::new();
            match r.into_reader().take(128 * 1024 * 1024).read_to_string(&mut body) {
                Ok(_) => {
                    let count = parse_and_store(&body);
                    if count == 0 {
                        return SyncResult {
                            ok: false,
                            count: 0,
                            message: "depotkeys.json indirildi ancak JSON ayrıştırılamadı.".into(),
                        };
                    }
                    let path = depotkeys_cache_path();
                    if let Err(e) = fs::write(&path, body.as_bytes()) {
                        return SyncResult {
                            ok: true,
                            count,
                            message: format!(
                                "{} anahtar belleğe alındı (önbelleğe yazılamadı: {}).",
                                count, e
                            ),
                        };
                    }
                    SyncResult {
                        ok: true,
                        count,
                        message: format!("{} depot anahtarı başarıyla senkronize edildi.", count),
                    }
                }
                Err(e) => SyncResult {
                    ok: false,
                    count: current_count(),
                    message: format!("Yanıt okunamadı: {}", e),
                },
            }
        }
        Err(e) => SyncResult {
            ok: false,
            count: current_count(),
            message: format!("İndirme hatası: {}", e),
        },
    }
}

pub fn current_count() -> usize {
    DEPOT_MAP.read().map(|m| m.len()).unwrap_or(0)
}

pub fn get_key(depot_id: &str) -> Option<String> {
    DEPOT_MAP.read().ok().and_then(|m| m.get(depot_id).cloned())
}

pub fn search_keys(query: &str, limit: usize) -> Vec<DepotMatch> {
    let q = query.trim();
    let max_items = limit.clamp(1, 200);
    let Ok(guard) = DEPOT_MAP.read() else {
        return Vec::new();
    };

    let mut results = Vec::with_capacity(max_items);
    if q.is_empty() {
        for (k, v) in guard.iter().take(max_items) {
            results.push(DepotMatch {
                depot_id: k.clone(),
                key: v.clone(),
            });
        }
        return results;
    }

    for (k, v) in guard.iter() {
        if k.starts_with(q) {
            results.push(DepotMatch {
                depot_id: k.clone(),
                key: v.clone(),
            });
            if results.len() >= max_items {
                return results;
            }
        }
    }

    for (k, v) in guard.iter() {
        if !k.starts_with(q) && k.contains(q) {
            results.push(DepotMatch {
                depot_id: k.clone(),
                key: v.clone(),
            });
            if results.len() >= max_items {
                break;
            }
        }
    }
    results
}
