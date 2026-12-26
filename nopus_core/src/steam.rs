use serde::Serialize;
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

use crate::depotkeys;

#[derive(Serialize, Clone)]
pub struct InstalledGame {
    pub app_id: String,
    pub name: String,
    pub install_dir: String,
    pub size_on_disk: u64,
}

#[derive(Serialize, Clone)]
pub struct LuaGameEntry {
    pub app_id: String,
    pub file_name: String,
    pub depot_count: usize,
    pub active_depots: Vec<String>,
    pub installed_on_system: bool,
    pub in_depotkeys: bool,
    pub name: Option<String>,
    pub exe_path: Option<String>,
    pub install_dir: Option<String>,
}

#[derive(Serialize)]
pub struct DlcInfo {
    pub app_id: String,
    pub name: String,
    pub header_image: String,
    pub has_key: bool,
    pub enabled_in_lua: bool,
}

#[derive(Serialize)]
pub struct TrailerMovie {
    pub name: String,
    pub thumbnail: String,
    pub mp4_url: String,
    pub webm_url: String,
}

#[derive(Serialize)]
pub struct PcRequirements {
    pub minimum: String,
    pub recommended: String,
}

#[derive(Serialize)]
pub struct SteamAppLookup {
    pub ok: bool,
    pub app_id: String,
    pub name: String,
    pub short_description: String,
    pub header_image: String,
    pub background: String,
    pub developers: Vec<String>,
    pub publishers: Vec<String>,
    pub release_date: String,
    pub price_text: String,
    pub metacritic: Option<u64>,
    pub genres: Vec<String>,
    pub screenshots: Vec<String>,
    pub movies: Vec<TrailerMovie>,
    pub pc_requirements: PcRequirements,
    pub dlc_ids: Vec<DlcInfo>,
    pub matched_depots: Vec<depotkeys::DepotMatch>,
    pub installed_on_system: bool,
    pub in_lua: bool,
    pub exe_path: String,
    pub install_dir: String,
    pub message: String,
}

#[derive(Serialize)]
pub struct StoreCapsule {
    pub id: String,
    pub name: String,
    pub header_image: String,
    pub large_capsule_image: String,
    pub screenshots: Vec<String>,
    pub genres: Vec<String>,
    pub price_text: String,
    pub discount_percent: u64,
    pub in_depotkeys: bool,
}

#[derive(Serialize)]
pub struct StoreFeaturedPayload {
    pub ok: bool,
    pub featured: Vec<StoreCapsule>,
    pub new_releases: Vec<StoreCapsule>,
    pub top_sellers: Vec<StoreCapsule>,
    pub message: String,
}

#[derive(Serialize)]
pub struct ActionResult {
    pub ok: bool,
    pub message: String,
}

pub fn detect_steam_path(custom_path: Option<&str>) -> Option<PathBuf> {
    if let Some(p) = custom_path {
        let trimmed = p.trim();
        if !trimmed.is_empty() {
            let pb = PathBuf::from(trimmed);
            if pb.exists() {
                return Some(pb);
            }
        }
    }

    #[cfg(windows)]
    {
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
        for sub in [
            "SOFTWARE\\WOW6432Node\\Valve\\Steam",
            "SOFTWARE\\Valve\\Steam",
        ] {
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
    }

    #[cfg(not(windows))]
    {
        if let Some(home) = dirs::home_dir() {
            for rel in [".steam/steam", ".local/share/Steam"] {
                let pb = home.join(rel);
                if pb.exists() {
                    return Some(pb);
                }
            }
        }
    }

    None
}

fn collect_library_folders(steam_root: &Path) -> Vec<PathBuf> {
    let mut folders = vec![steam_root.join("steamapps")];
    let vdf_path = steam_root.join("steamapps").join("libraryfolders.vdf");
    if let Ok(content) = fs::read_to_string(&vdf_path) {
        for line in content.lines() {
            let trimmed = line.trim();
            if trimmed.starts_with("\"path\"") {
                if let Some(val) = extract_vdf_value(trimmed) {
                    let p = PathBuf::from(val.replace("\\\\", "\\")).join("steamapps");
                    if p.exists() && !folders.contains(&p) {
                        folders.push(p);
                    }
                }
            }
        }
    }
    folders
}

fn extract_vdf_value(line: &str) -> Option<String> {
    let parts: Vec<&str> = line.split('"').collect();
    if parts.len() >= 4 {
        Some(parts[3].to_string())
    } else {
        None
    }
}

pub fn scan_installed_games(steam_root: &Path) -> Vec<InstalledGame> {
    let mut games = Vec::new();
    let mut seen = HashSet::new();

    for steamapps in collect_library_folders(steam_root) {
        let Ok(entries) = fs::read_dir(&steamapps) else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            let Some(fname) = path.file_name().and_then(|s| s.to_str()) else {
                continue;
            };
            if fname.starts_with("appmanifest_") && fname.ends_with(".acf") {
                if let Ok(content) = fs::read_to_string(&path) {
                    let mut app_id = String::new();
                    let mut name = String::new();
                    let mut install_dir = String::new();
                    let mut size_on_disk = 0u64;

                    for line in content.lines() {
                        let t = line.trim();
                        if t.starts_with("\"appid\"") {
                            app_id = extract_vdf_value(t).unwrap_or_default();
                        } else if t.starts_with("\"name\"") {
                            name = extract_vdf_value(t).unwrap_or_default();
                        } else if t.starts_with("\"installdir\"") {
                            install_dir = extract_vdf_value(t).unwrap_or_default();
                        } else if t.starts_with("\"SizeOnDisk\"") {
                            size_on_disk = extract_vdf_value(t)
                                .and_then(|s| s.parse::<u64>().ok())
                                .unwrap_or(0);
                        }
                    }

                    if !app_id.is_empty() && seen.insert(app_id.clone()) {
                        games.push(InstalledGame {
                            app_id,
                            name,
                            install_dir,
                            size_on_disk,
                        });
                    }
                }
            }
        }
    }
    games
}

pub fn parse_lua_active_depots(lua_path: &Path) -> Vec<String> {
    let Ok(content) = fs::read_to_string(lua_path) else {
        return Vec::new();
    };
    let mut ids = Vec::new();
    for line in content.lines() {
        let t = line.trim();
        if let Some(rest) = t.strip_prefix("addappid(") {
            let num: String = rest.chars().take_while(|c| c.is_ascii_digit()).collect();
            if !num.is_empty() && !ids.contains(&num) {
                ids.push(num);
            }
        }
    }
    ids
}

pub fn scan_lua_games(steam_root: &Path, installed_ids: &HashSet<String>) -> Vec<LuaGameEntry> {
    let lua_dir = steam_root.join("config").join("lua");
    let Ok(entries) = fs::read_dir(&lua_dir) else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if path.extension().and_then(|s| s.to_str()) != Some("lua") {
            continue;
        }
        let file_name = path
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or_default()
            .to_string();
        let stem = path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or_default()
            .to_string();
        if stem == "manifest" {
            continue;
        }
        let active_depots = parse_lua_active_depots(&path);
        let in_depotkeys = !active_depots.is_empty()
            || depotkeys::get_key(&stem).is_some()
            || stem
                .parse::<u64>()
                .ok()
                .is_some_and(|n| depotkeys::get_key(&(n + 1).to_string()).is_some());

        out.push(LuaGameEntry {
            installed_on_system: installed_ids.contains(&stem),
            in_depotkeys,
            app_id: stem,
            file_name,
            depot_count: active_depots.len(),
            active_depots,
            name: None,
            exe_path: None,
            install_dir: None,
        });
    }
    out
}

pub fn stop_steam() {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        use std::process::Command;
        const CREATE_NO_WINDOW: u32 = 0x08000000;

        for proc_name in [
            "steam.exe",
            "steamwebhelper.exe",
            "steamerrorreporter.exe",
            "GameOverlayUI.exe",
        ] {
            let _ = Command::new("taskkill")
                .args(["/F", "/IM", proc_name, "/T"])
                .creation_flags(CREATE_NO_WINDOW)
                .output();
        }
        std::thread::sleep(std::time::Duration::from_millis(1200));
    }
}

pub fn restart_steam(steam_root: Option<&Path>) -> ActionResult {
    #[cfg(windows)]
    {
        use std::process::Command;

        stop_steam();

        let steam_dir = steam_root
            .map(|p| p.to_path_buf())
            .filter(|p| p.join("steam.exe").exists())
            .unwrap_or_else(|| PathBuf::from(r"C:\Program Files (x86)\Steam"));
        let steam_exe = steam_dir.join("steam.exe");

        if !steam_exe.exists() {
            return ActionResult {
                ok: false,
                message: format!("steam.exe bulunamadı: {}", steam_exe.display()),
            };
        }

        if let Err(e) = crate::opensteamtool::clean_legacy_steam_dlls(&steam_dir) {
            return ActionResult {
                ok: false,
                message: e,
            };
        }

        if !steam_dir.join("steamui.dll").exists() {
            return ActionResult {
                ok: false,
                message: format!(
                    "Steam klasöründe steamui.dll eksik: {}. Steam kurulumunu onarın.",
                    steam_dir.display()
                ),
            };
        }

        match Command::new(&steam_exe).current_dir(&steam_dir).spawn() {
            Ok(_) => ActionResult {
                ok: true,
                message: "Steam temizlenip yeniden başlatıldı.".into(),
            },
            Err(e) => ActionResult {
                ok: false,
                message: format!("Steam başlatılamadı: {}", e),
            },
        }
    }

    #[cfg(not(windows))]
    {
        let _ = steam_root;
        ActionResult {
            ok: false,
            message: "Steam yeniden başlatma yalnızca Windows üzerinde çalışır.".into(),
        }
    }
}

pub fn launch_steam_uri(uri: &str) -> ActionResult {
    let clean = uri.trim();
    if !clean.starts_with("steam://") {
        return ActionResult {
            ok: false,
            message: "Geçersiz Steam URI.".into(),
        };
    }

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        use std::process::Command;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        match Command::new("cmd")
            .args(["/C", "start", "", clean])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
        {
            Ok(_) => ActionResult {
                ok: true,
                message: format!("Steam komutu gönderildi: {}", clean),
            },
            Err(e) => ActionResult {
                ok: false,
                message: format!("Steam başlatılamadı: {}", e),
            },
        }
    }

    #[cfg(not(windows))]
    {
        ActionResult {
            ok: true,
            message: format!("Önizleme: {}", clean),
        }
    }
}

fn strip_html_tags(html: &str) -> String {
    let mut out = String::with_capacity(html.len());
    let mut in_tag = false;
    let normalized = html
        .replace("<br>", "\n")
        .replace("<br/>", "\n")
        .replace("<br />", "\n")
        .replace("</li>", "\n")
        .replace("<li>", "• ");
    for ch in normalized.chars() {
        match ch {
            '<' => in_tag = true,
            '>' => in_tag = false,
            _ if !in_tag => out.push(ch),
            _ => {}
        }
    }
    out.replace("&amp;", "&")
        .replace("&reg;", "®")
        .replace("&trade;", "™")
        .trim()
        .to_string()
}

pub fn lookup_steam_app(app_id: &str, steam_root: Option<&Path>) -> SteamAppLookup {
    let clean_id = app_id.trim().to_string();
    let installed_set: HashSet<String> = steam_root
        .map(scan_installed_games)
        .unwrap_or_default()
        .into_iter()
        .map(|g| g.app_id)
        .collect();
    let nopus_game = crate::nopus_engine::get_game(&clean_id);
    let nopus_exe = nopus_game.as_ref().map(|g| g.exe_path.clone()).unwrap_or_default();
    let nopus_dir = nopus_game.as_ref().map(|g| g.install_dir.clone()).unwrap_or_default();
    let installed_on_system = installed_set.contains(&clean_id)
        || (!nopus_exe.is_empty() && Path::new(&nopus_exe).exists());

    let lua_path = steam_root.map(|r| r.join("config").join("lua").join(format!("{}.lua", clean_id)));
    let in_lua = nopus_game.is_some() || lua_path.as_ref().is_some_and(|p| p.exists());
    let mut active_lua_ids: HashSet<String> = lua_path
        .as_deref()
        .map(parse_lua_active_depots)
        .unwrap_or_default()
        .into_iter()
        .collect();
    if let Some(ref ng) = nopus_game {
        for d in &ng.dlcs {
            active_lua_ids.insert(d.clone());
        }
        for d in &ng.depots {
            active_lua_ids.insert(d.depot_id.clone());
        }
    }

    if clean_id.is_empty() || !clean_id.chars().all(|c| c.is_ascii_digit()) {
        return SteamAppLookup {
            ok: false,
            app_id: clean_id,
            name: String::new(),
            short_description: String::new(),
            header_image: String::new(),
            background: String::new(),
            developers: Vec::new(),
            publishers: Vec::new(),
            release_date: String::new(),
            price_text: String::new(),
            metacritic: None,
            genres: Vec::new(),
            screenshots: Vec::new(),
            movies: Vec::new(),
            pc_requirements: PcRequirements {
                minimum: String::new(),
                recommended: String::new(),
            },
            dlc_ids: Vec::new(),
            matched_depots: Vec::new(),
            installed_on_system,
            in_lua,
            exe_path: nopus_exe,
            install_dir: nopus_dir,
            message: "Geçerli bir sayısal Steam AppID girin.".into(),
        };
    }

    let mut matched_depots = Vec::new();
    if let Some(k) = depotkeys::get_key(&clean_id) {
        matched_depots.push(depotkeys::DepotMatch {
            depot_id: clean_id.clone(),
            key: k,
        });
    }
    if let Ok(base_num) = clean_id.parse::<u64>() {
        for offset in 1..=25u64 {
            let candidate = (base_num + offset).to_string();
            if let Some(k) = depotkeys::get_key(&candidate) {
                matched_depots.push(depotkeys::DepotMatch {
                    depot_id: candidate,
                    key: k,
                });
            }
        }
    }

    let url = format!(
        "https://store.steampowered.com/api/appdetails?appids={}&l=turkish",
        clean_id
    );
    let resp = ureq::get(&url)
        .set("User-Agent", "NopusLauncher/0.3")
        .call();

    match resp {
        Ok(r) => match r.into_json::<serde_json::Value>() {
            Ok(json) => {
                let entry = &json[&clean_id];
                let success = entry["success"].as_bool().unwrap_or(false);
                if !success {
                    return SteamAppLookup {
                        ok: true,
                        app_id: clean_id.clone(),
                        name: format!("App {}", clean_id),
                        short_description: String::new(),
                        header_image: format!(
                            "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{}/header.jpg",
                            clean_id
                        ),
                        background: String::new(),
                        developers: Vec::new(),
                        publishers: Vec::new(),
                        release_date: String::new(),
                        price_text: String::new(),
                        metacritic: None,
                        genres: Vec::new(),
                        screenshots: Vec::new(),
                        movies: Vec::new(),
                        pc_requirements: PcRequirements {
                            minimum: String::new(),
                            recommended: String::new(),
                        },
                        dlc_ids: Vec::new(),
                        matched_depots,
                        installed_on_system,
                        in_lua,
                        exe_path: nopus_exe,
                        install_dir: nopus_dir,
                        message: "Steam Store detayı bulunamadı, AppID ile eklenebilir.".into(),
                    };
                }
                let data = &entry["data"];
                let name = data["name"]
                    .as_str()
                    .unwrap_or(&format!("App {}", clean_id))
                    .to_string();
                let short_description = data["short_description"].as_str().unwrap_or("").to_string();
                let header_image = data["header_image"].as_str().unwrap_or("").to_string();
                let background = data["background_raw"]
                    .as_str()
                    .or_else(|| data["background"].as_str())
                    .unwrap_or("")
                    .to_string();

                let developers = data["developers"]
                    .as_array()
                    .map(|a| a.iter().filter_map(|v| v.as_str().map(String::from)).collect())
                    .unwrap_or_default();
                let publishers = data["publishers"]
                    .as_array()
                    .map(|a| a.iter().filter_map(|v| v.as_str().map(String::from)).collect())
                    .unwrap_or_default();
                let release_date = data["release_date"]["date"].as_str().unwrap_or("").to_string();
                let metacritic = data["metacritic"]["score"].as_u64();

                let price_text = if data["is_free"].as_bool().unwrap_or(false) {
                    "Ücretsiz".to_string()
                } else {
                    data["price_overview"]["final_formatted"]
                        .as_str()
                        .unwrap_or("")
                        .to_string()
                };

                let genres = data["genres"]
                    .as_array()
                    .map(|a| {
                        a.iter()
                            .filter_map(|v| v["description"].as_str().map(String::from))
                            .collect()
                    })
                    .unwrap_or_default();

                let screenshots = data["screenshots"]
                    .as_array()
                    .map(|a| {
                        a.iter()
                            .take(6)
                            .filter_map(|v| v["path_thumbnail"].as_str().map(String::from))
                            .collect()
                    })
                    .unwrap_or_default();

                let movies = data["movies"]
                    .as_array()
                    .map(|a| {
                        a.iter()
                            .take(3)
                            .map(|m| TrailerMovie {
                                name: m["name"].as_str().unwrap_or("Fragman").to_string(),
                                thumbnail: m["thumbnail"].as_str().unwrap_or("").to_string(),
                                mp4_url: m["mp4"]["480"]
                                    .as_str()
                                    .or_else(|| m["mp4"]["max"].as_str())
                                    .unwrap_or("")
                                    .to_string(),
                                webm_url: m["webm"]["480"]
                                    .as_str()
                                    .or_else(|| m["webm"]["max"].as_str())
                                    .unwrap_or("")
                                    .to_string(),
                            })
                            .collect()
                    })
                    .unwrap_or_default();

                let pc_requirements = PcRequirements {
                    minimum: strip_html_tags(
                        data["pc_requirements"]["minimum"].as_str().unwrap_or(""),
                    ),
                    recommended: strip_html_tags(
                        data["pc_requirements"]["recommended"].as_str().unwrap_or(""),
                    ),
                };

                let mut dlc_raw_ids = Vec::new();
                if let Some(arr) = data["dlc"].as_array() {
                    for d in arr.iter().take(24) {
                        if let Some(did) = d.as_u64() {
                            dlc_raw_ids.push(did);
                        }
                    }
                }

                let dlc_names = fetch_dlc_names(&dlc_raw_ids);
                let mut dlc_ids = Vec::new();
                for did in dlc_raw_ids {
                    let d_str = did.to_string();
                    let has_key = depotkeys::get_key(&d_str).is_some()
                        || depotkeys::get_key(&(did + 1).to_string()).is_some();
                    let enabled_in_lua = active_lua_ids.contains(&d_str)
                        || active_lua_ids.contains(&(did + 1).to_string());
                    let dlc_name = dlc_names
                        .get(&d_str)
                        .cloned()
                        .unwrap_or_else(|| format!("DLC #{}", d_str));
                    dlc_ids.push(DlcInfo {
                        app_id: d_str.clone(),
                        name: dlc_name,
                        header_image: format!(
                            "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{}/header.jpg",
                            d_str
                        ),
                        has_key,
                        enabled_in_lua,
                    });
                }

                SteamAppLookup {
                    ok: true,
                    app_id: clean_id,
                    name,
                    short_description,
                    header_image,
                    background,
                    developers,
                    publishers,
                    release_date,
                    price_text,
                    metacritic,
                    genres,
                    screenshots,
                    movies,
                    pc_requirements,
                    dlc_ids,
                    matched_depots,
                    installed_on_system,
                    in_lua,
                    exe_path: nopus_exe,
                    install_dir: nopus_dir,
                    message: "Steam bilgisi alındı.".into(),
                }
            }
            Err(e) => SteamAppLookup {
                ok: false,
                app_id: clean_id,
                name: String::new(),
                short_description: String::new(),
                header_image: String::new(),
                background: String::new(),
                developers: Vec::new(),
                publishers: Vec::new(),
                release_date: String::new(),
                price_text: String::new(),
                metacritic: None,
                genres: Vec::new(),
                screenshots: Vec::new(),
                movies: Vec::new(),
                pc_requirements: PcRequirements {
                    minimum: String::new(),
                    recommended: String::new(),
                },
                dlc_ids: Vec::new(),
                matched_depots,
                installed_on_system,
                in_lua,
                exe_path: nopus_exe,
                install_dir: nopus_dir,
                message: format!("JSON hatası: {}", e),
            },
        },
        Err(e) => SteamAppLookup {
            ok: false,
            app_id: clean_id,
            name: String::new(),
            short_description: String::new(),
            header_image: String::new(),
            background: String::new(),
            developers: Vec::new(),
            publishers: Vec::new(),
            release_date: String::new(),
            price_text: String::new(),
            metacritic: None,
            genres: Vec::new(),
            screenshots: Vec::new(),
            movies: Vec::new(),
            pc_requirements: PcRequirements {
                minimum: String::new(),
                recommended: String::new(),
            },
            dlc_ids: Vec::new(),
            matched_depots,
            installed_on_system,
            in_lua,
            exe_path: nopus_exe,
            install_dir: nopus_dir,
            message: format!("Steam API erişim hatası: {}", e),
        },
    }
}

fn parse_capsules(arr: Option<&Vec<serde_json::Value>>, max_items: usize) -> Vec<StoreCapsule> {
    let Some(items) = arr else {
        return Vec::new();
    };
    let mut out = Vec::new();
    let mut seen = HashSet::new();
    for item in items {
        let Some(id_num) = item["id"].as_u64() else {
            continue;
        };
        let id = id_num.to_string();
        if !seen.insert(id.clone()) {
            continue;
        }
        let name = item["name"].as_str().unwrap_or("").to_string();
        if name.is_empty() {
            continue;
        }
        let header_image = item["header_image"]
            .as_str()
            .unwrap_or("")
            .to_string();
        let large_capsule_image = item["large_capsule_image"]
            .as_str()
            .unwrap_or(&header_image)
            .to_string();
        let discount_percent = item["discount_percent"].as_u64().unwrap_or(0);
        let final_price = item["final_price"].as_u64().unwrap_or(0);
        let price_text = if final_price == 0 {
            "Ücretsiz".to_string()
        } else {
            format!("${:.2}", final_price as f64 / 100.0)
        };
        let in_depotkeys = depotkeys::get_key(&id).is_some()
            || depotkeys::get_key(&(id_num + 1).to_string()).is_some();

        let screenshots = vec![
            format!("https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{}/capsule_616x353.jpg", id),
            format!("https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{}/library_hero.jpg", id),
            format!("https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{}/header.jpg", id),
            format!("https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{}/page_bg_generated_v6b.jpg", id),
        ];

        out.push(StoreCapsule {
            id,
            name,
            header_image,
            large_capsule_image,
            screenshots,
            genres: Vec::new(),
            price_text,
            discount_percent,
            in_depotkeys,
        });
        if out.len() >= max_items {
            break;
        }
    }
    out
}

pub fn get_store_featured() -> StoreFeaturedPayload {
    let resp = ureq::get("https://store.steampowered.com/api/featuredcategories/?cc=tr&l=turkish")
        .set("User-Agent", "NopusLauncher/2.0")
        .call();

    match resp {
        Ok(r) => match r.into_json::<serde_json::Value>() {
            Ok(json) => {
                let featured = parse_capsules(json["specials"]["items"].as_array(), 10);
                let new_releases = parse_capsules(json["new_releases"]["items"].as_array(), 12);
                let top_sellers = parse_capsules(json["top_sellers"]["items"].as_array(), 12);

                StoreFeaturedPayload {
                    ok: true,
                    featured,
                    new_releases,
                    top_sellers,
                    message: "Steam Mağaza vitrini yüklendi.".into(),
                }
            }
            Err(e) => StoreFeaturedPayload {
                ok: false,
                featured: Vec::new(),
                new_releases: Vec::new(),
                top_sellers: Vec::new(),
                message: format!("Mağaza JSON hatası: {}", e),
            },
        },
        Err(e) => StoreFeaturedPayload {
            ok: false,
            featured: Vec::new(),
            new_releases: Vec::new(),
            top_sellers: Vec::new(),
            message: format!("Steam Mağaza erişim hatası: {}", e),
        },
    }
}

fn fetch_dlc_names(ids: &[u64]) -> std::collections::HashMap<String, String> {
    let mut map = std::collections::HashMap::new();
    if ids.is_empty() {
        return map;
    }
    let joined: Vec<String> = ids.iter().take(20).map(|id| id.to_string()).collect();
    let url = format!(
        "https://store.steampowered.com/api/appdetails?appids={}&filters=basic",
        joined.join(",")
    );
    if let Ok(r) = ureq::get(&url).set("User-Agent", "NopusLauncher/2.0").call() {
        if let Ok(json) = r.into_json::<serde_json::Value>() {
            for id_str in joined {
                if let Some(name) = json[&id_str]["data"]["name"].as_str() {
                    map.insert(id_str, name.to_string());
                }
            }
        }
    }
    map
}

pub fn search_steam_store(query: &str) -> Vec<StoreCapsule> {
    let q = query.trim();
    if q.is_empty() {
        return Vec::new();
    }
    let encoded: String = q
        .bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' => (b as char).to_string(),
            b' ' => "+".to_string(),
            _ => format!("%{:02X}", b),
        })
        .collect();

    let url = format!(
        "https://store.steampowered.com/api/storesearch/?term={}&l=turkish&cc=tr",
        encoded
    );
    let Ok(r) = ureq::get(&url).set("User-Agent", "NopusLauncher/2.0").call() else {
        return Vec::new();
    };
    let Ok(json) = r.into_json::<serde_json::Value>() else {
        return Vec::new();
    };
    let Some(items) = json["items"].as_array() else {
        return Vec::new();
    };

    let mut out = Vec::new();
    for item in items.iter().take(24) {
        let Some(id_num) = item["id"].as_u64() else {
            continue;
        };
        let id = id_num.to_string();
        let name = item["name"].as_str().unwrap_or("").to_string();
        if name.is_empty() {
            continue;
        }
        let header_image = format!(
            "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{}/header.jpg",
            id
        );
        let tiny = item["tiny_image"].as_str().unwrap_or(&header_image).to_string();
        let final_cents = item["price"]["final"].as_u64().unwrap_or(0);
        let discount_percent = item["price"]["discount_percent"].as_u64().unwrap_or(0);
        let price_text = if final_cents == 0 {
            "Ücretsiz".to_string()
        } else {
            format!("${:.2}", final_cents as f64 / 100.0)
        };
        let in_depotkeys = depotkeys::get_key(&id).is_some()
            || depotkeys::get_key(&(id_num + 1).to_string()).is_some();

        let screenshots = vec![
            format!("https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{}/capsule_616x353.jpg", id),
            format!("https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{}/library_hero.jpg", id),
            format!("https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{}/header.jpg", id),
            format!("https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{}/page_bg_generated_v6b.jpg", id),
        ];

        out.push(StoreCapsule {
            id,
            name,
            header_image,
            large_capsule_image: tiny,
            screenshots,
            genres: Vec::new(),
            price_text,
            discount_percent,
            in_depotkeys,
        });
    }
    out
}

#[derive(Serialize)]
pub struct FriendEntry {
    pub name: String,
    pub status: String,
    pub in_game: Option<String>,
}

#[derive(Serialize)]
pub struct SteamProfile {
    pub ok: bool,
    pub steam_id: String,
    pub account_name: String,
    pub persona_name: String,
    pub member_since: String,
    pub avatar_url: String,
    pub level: u32,
    pub friends: Vec<FriendEntry>,
}

pub fn get_steam_profile(steam_root: Option<&Path>) -> SteamProfile {
    let mut steam_id = String::new();
    let mut account_name = String::new();
    let mut persona_name = String::new();

    if let Some(root) = steam_root {
        let vdf = root.join("config").join("loginusers.vdf");
        if let Ok(content) = fs::read_to_string(&vdf) {
            let mut current_id = String::new();
            let mut cur_acc = String::new();
            let mut cur_persona = String::new();
            let mut most_recent = false;

            for line in content.lines() {
                let t = line.trim();
                if t.starts_with('"') && t.ends_with('"') && !t.contains('\t') && t.len() > 15 {
                    let inner = t.trim_matches('"');
                    if inner.chars().all(|c| c.is_ascii_digit()) && inner.starts_with("7656") {
                        current_id = inner.to_string();
                        cur_acc.clear();
                        cur_persona.clear();
                        most_recent = false;
                    }
                } else if t.starts_with("\"AccountName\"") {
                    cur_acc = extract_vdf_value(t).unwrap_or_default();
                } else if t.starts_with("\"PersonaName\"") {
                    cur_persona = extract_vdf_value(t).unwrap_or_default();
                } else if t.starts_with("\"MostRecent\"") && extract_vdf_value(t).as_deref() == Some("1") {
                    most_recent = true;
                } else if t == "}" && !current_id.is_empty() {
                    if most_recent || steam_id.is_empty() {
                        steam_id = current_id.clone();
                        account_name = cur_acc.clone();
                        persona_name = cur_persona.clone();
                    }
                    if most_recent {
                        break;
                    }
                }
            }
        }
    }

    let mut member_since = String::new();
    let mut avatar_url = String::new();
    let mut friends = Vec::new();

    if !steam_id.is_empty() {
        let url = format!("https://steamcommunity.com/profiles/{}/?xml=1", steam_id);
        if let Ok(r) = ureq::get(&url).set("User-Agent", "NopusLauncher/3.0").call() {
            if let Ok(xml) = r.into_string() {
                if let Some(ms) = extract_xml_tag(&xml, "memberSince") {
                    member_since = ms;
                }
                if let Some(av) = extract_xml_tag(&xml, "avatarFull") {
                    avatar_url = av;
                }
            }
        }

        let friends_url = format!("https://steamcommunity.com/profiles/{}/friends/?xml=1", steam_id);
        if let Ok(r) = ureq::get(&friends_url).set("User-Agent", "NopusLauncher/3.0").call() {
            if let Ok(xml) = r.into_string() {
                for chunk in xml.split("<friend>").skip(1).take(12) {
                    let fid = chunk.split("</friend>").next().unwrap_or("").trim();
                    if fid.is_empty() {
                        continue;
                    }
                    let mut fname = fid.to_string();
                    let mut fstatus = "Çevrimdışı".to_string();
                    let mut fin_game: Option<String> = None;

                    let f_url = format!("https://steamcommunity.com/profiles/{}/?xml=1", fid);
                    if let Ok(fr) = ureq::get(&f_url).set("User-Agent", "NopusLauncher/3.0").call() {
                        if let Ok(fxml) = fr.into_string() {
                            if let Some(nick) = extract_xml_tag(&fxml, "steamID") {
                                fname = nick;
                            }
                            if let Some(st) = extract_xml_tag(&fxml, "onlineState") {
                                fstatus = match st.as_str() {
                                    "online" => "Çevrimiçi".to_string(),
                                    "in-game" => "Oyunda".to_string(),
                                    _ => "Çevrimdışı".to_string(),
                                };
                            }
                            if let Some(gm) = extract_xml_tag(&fxml, "inGameInfo").and_then(|s| extract_xml_tag(&s, "gameName")) {
                                fin_game = Some(gm);
                            }
                        }
                    }

                    friends.push(FriendEntry {
                        name: fname,
                        status: fstatus,
                        in_game: fin_game,
                    });
                }
            }
        }
    }

    SteamProfile {
        ok: !steam_id.is_empty(),
        steam_id,
        account_name,
        persona_name,
        member_since,
        avatar_url,
        level: 0,
        friends,
    }
}

fn extract_xml_tag(xml: &str, tag: &str) -> Option<String> {
    let open = format!("<{}>", tag);
    let close = format!("</{}>", tag);
    let start = xml.find(&open)? + open.len();
    let end = xml[start..].find(&close)? + start;
    let raw = xml[start..end].trim();
    let cleaned = raw
        .trim_start_matches("<![CDATA[")
        .trim_end_matches("]]>")
        .trim()
        .to_string();
    if cleaned.is_empty() {
        None
    } else {
        Some(cleaned)
    }
}
