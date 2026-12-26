mod depotkeys;
mod nopus_engine;
mod opensteamtool;
mod steam;

use serde::Serialize;
use std::collections::HashSet;
use std::ffi::{CStr, CString};
use std::os::raw::c_char;

#[derive(Serialize)]
struct InitPayload {
    cache_dir: String,
    games_dir: String,
    depotkeys_count: usize,
    infra: opensteamtool::InfraStatus,
    installed_games: Vec<steam::InstalledGame>,
    lua_games: Vec<steam::LuaGameEntry>,
}

fn cstr_to_string(ptr: *const c_char) -> String {
    if ptr.is_null() {
        return String::new();
    }
    unsafe { CStr::from_ptr(ptr) }
        .to_string_lossy()
        .into_owned()
}

fn to_c_json<T: Serialize>(val: &T) -> *mut c_char {
    let json = serde_json::to_string(val).unwrap_or_else(|_| "{}".to_string());
    CString::new(json)
        .unwrap_or_else(|_| CString::new("{}").unwrap())
        .into_raw()
}

#[no_mangle]
pub extern "C" fn nopus_init(custom_steam_path: *const c_char) -> *mut c_char {
    let custom = cstr_to_string(custom_steam_path);
    let _ = nopus_engine::init_engine();

    let count = if depotkeys::current_count() == 0 {
        let loaded = depotkeys::load_cached_depotkeys();
        if loaded == 0 {
            std::thread::spawn(|| {
                let _ = depotkeys::sync_depotkeys();
            });
        }
        loaded
    } else {
        depotkeys::current_count()
    };

    let steam_root = steam::detect_steam_path(if custom.is_empty() {
        None
    } else {
        Some(custom.as_str())
    });

    let infra = opensteamtool::check_infra(steam_root.as_deref());
    let installed_games = steam_root
        .as_deref()
        .map(steam::scan_installed_games)
        .unwrap_or_default();

    let installed_ids: HashSet<String> =
        installed_games.iter().map(|g| g.app_id.clone()).collect();
    let lua_games = nopus_engine::list_games(&installed_ids, steam_root.as_deref());

    let payload = InitPayload {
        cache_dir: depotkeys::cache_dir().to_string_lossy().to_string(),
        games_dir: nopus_engine::games_dir().to_string_lossy().to_string(),
        depotkeys_count: count,
        infra,
        installed_games,
        lua_games,
    };

    to_c_json(&payload)
}

#[no_mangle]
pub extern "C" fn nopus_sync_depotkeys() -> *mut c_char {
    let res = depotkeys::sync_depotkeys();
    to_c_json(&res)
}

#[no_mangle]
pub extern "C" fn nopus_search_depotkeys(query: *const c_char, limit: usize) -> *mut c_char {
    let q = cstr_to_string(query);
    let matches = depotkeys::search_keys(&q, limit);
    to_c_json(&matches)
}

#[no_mangle]
pub extern "C" fn nopus_install_opensteamtool(custom_steam_path: *const c_char) -> *mut c_char {
    let custom = cstr_to_string(custom_steam_path);
    let root = steam::detect_steam_path(if custom.is_empty() {
        None
    } else {
        Some(custom.as_str())
    });

    let res = opensteamtool::install_opensteamtool_opt(root.as_deref());
    to_c_json(&res)
}

#[no_mangle]
pub extern "C" fn nopus_add_game_to_library(
    custom_steam_path: *const c_char,
    app_id: *const c_char,
    depots_json: *const c_char,
) -> *mut c_char {
    let custom = cstr_to_string(custom_steam_path);
    let app = cstr_to_string(app_id);
    let depots_raw = cstr_to_string(depots_json);

    let root = steam::detect_steam_path(if custom.is_empty() {
        None
    } else {
        Some(custom.as_str())
    });

    let extra_depots: Vec<opensteamtool::CustomDepotInput> =
        serde_json::from_str(&depots_raw).unwrap_or_default();

    let res = nopus_engine::add_game(root.as_deref(), &app, None, &extra_depots);
    to_c_json(&res)
}

#[no_mangle]
pub extern "C" fn nopus_remove_game_lua(
    custom_steam_path: *const c_char,
    app_id: *const c_char,
) -> *mut c_char {
    let custom = cstr_to_string(custom_steam_path);
    let app = cstr_to_string(app_id);

    let root = steam::detect_steam_path(if custom.is_empty() {
        None
    } else {
        Some(custom.as_str())
    });

    let res = nopus_engine::remove_game(root.as_deref(), &app);
    to_c_json(&res)
}

#[no_mangle]
pub extern "C" fn nopus_restart_steam(custom_steam_path: *const c_char) -> *mut c_char {
    let custom = cstr_to_string(custom_steam_path);
    let root = steam::detect_steam_path(if custom.is_empty() {
        None
    } else {
        Some(custom.as_str())
    });
    let res = steam::restart_steam(root.as_deref());
    to_c_json(&res)
}

#[no_mangle]
pub extern "C" fn nopus_lookup_steam_app(
    custom_steam_path: *const c_char,
    app_id: *const c_char,
) -> *mut c_char {
    let custom = cstr_to_string(custom_steam_path);
    let app = cstr_to_string(app_id);
    let root = steam::detect_steam_path(if custom.is_empty() {
        None
    } else {
        Some(custom.as_str())
    });
    let res = steam::lookup_steam_app(&app, root.as_deref());
    to_c_json(&res)
}

#[no_mangle]
pub extern "C" fn nopus_get_store_featured() -> *mut c_char {
    let res = steam::get_store_featured();
    to_c_json(&res)
}

#[no_mangle]
pub extern "C" fn nopus_toggle_dlc_in_lua(
    custom_steam_path: *const c_char,
    app_id: *const c_char,
    dlc_id: *const c_char,
    enable: bool,
) -> *mut c_char {
    let custom = cstr_to_string(custom_steam_path);
    let app = cstr_to_string(app_id);
    let dlc = cstr_to_string(dlc_id);

    let root = steam::detect_steam_path(if custom.is_empty() {
        None
    } else {
        Some(custom.as_str())
    });

    let res = nopus_engine::toggle_dlc(root.as_deref(), &app, &dlc, enable);
    to_c_json(&res)
}

#[no_mangle]
pub extern "C" fn nopus_launch_steam_uri(uri: *const c_char) -> *mut c_char {
    let u = cstr_to_string(uri);
    let res = steam::launch_steam_uri(&u);
    to_c_json(&res)
}

#[no_mangle]
pub extern "C" fn nopus_search_store(query: *const c_char) -> *mut c_char {
    let q = cstr_to_string(query);
    let res = steam::search_steam_store(&q);
    to_c_json(&res)
}

#[no_mangle]
pub extern "C" fn nopus_import_lua_file(
    custom_steam_path: *const c_char,
    file_name: *const c_char,
    content: *const c_char,
) -> *mut c_char {
    let custom = cstr_to_string(custom_steam_path);
    let fname = cstr_to_string(file_name);
    let body = cstr_to_string(content);
    let root = steam::detect_steam_path(if custom.is_empty() {
        None
    } else {
        Some(custom.as_str())
    });
    let res = nopus_engine::import_lua(root.as_deref(), &fname, &body);
    to_c_json(&res)
}

#[no_mangle]
pub extern "C" fn nopus_fix_all(custom_steam_path: *const c_char) -> *mut c_char {
    let custom = cstr_to_string(custom_steam_path);
    let root = steam::detect_steam_path(if custom.is_empty() {
        None
    } else {
        Some(custom.as_str())
    });
    let install_res = opensteamtool::install_opensteamtool_opt(root.as_deref());
    if !install_res.ok {
        return to_c_json(&install_res);
    }
    if let Some(ref r) = root {
        let restart_res = steam::restart_steam(Some(r));
        return to_c_json(&steam::ActionResult {
            ok: true,
            message: if restart_res.ok {
                "NopusEngine v4.0 onarıldı ve Steam yenilendi.".into()
            } else {
                format!("NopusEngine v4.0 onarıldı. ({})", restart_res.message)
            },
        });
    }
    to_c_json(&install_res)
}

#[no_mangle]
pub extern "C" fn nopus_set_game_exe(
    app_id: *const c_char,
    exe_path: *const c_char,
) -> *mut c_char {
    let app = cstr_to_string(app_id);
    let exe = cstr_to_string(exe_path);
    let res = nopus_engine::set_game_exe(&app, &exe);
    to_c_json(&res)
}

#[no_mangle]
pub extern "C" fn nopus_launch_game(
    custom_steam_path: *const c_char,
    app_id: *const c_char,
) -> *mut c_char {
    let custom = cstr_to_string(custom_steam_path);
    let app = cstr_to_string(app_id);
    let root = steam::detect_steam_path(if custom.is_empty() {
        None
    } else {
        Some(custom.as_str())
    });
    let res = nopus_engine::launch_game(&app, root.as_deref());
    to_c_json(&res)
}

#[no_mangle]
pub extern "C" fn nopus_open_folder(folder_path: *const c_char) -> *mut c_char {
    let path = cstr_to_string(folder_path);
    let res = nopus_engine::open_folder(&path);
    to_c_json(&res)
}

#[no_mangle]
pub extern "C" fn nopus_get_steam_profile(custom_steam_path: *const c_char) -> *mut c_char {
    let custom = cstr_to_string(custom_steam_path);
    let root = steam::detect_steam_path(if custom.is_empty() {
        None
    } else {
        Some(custom.as_str())
    });
    let res = steam::get_steam_profile(root.as_deref());
    to_c_json(&res)
}

#[no_mangle]
pub extern "C" fn nopus_free_string(ptr: *mut c_char) {
    if !ptr.is_null() {
        unsafe {
            let _ = CString::from_raw(ptr);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn test_sync_and_search_depotkeys() {
        let res = depotkeys::sync_depotkeys();
        assert!(res.ok, "sync failed: {}", res.message);
        assert!(res.count > 200_000, "unexpected count: {}", res.count);

        let hits = depotkeys::search_keys("78548", 10);
        assert!(!hits.is_empty(), "expected depotkey matches for 78548");
    }

    #[test]
    fn test_write_and_remove_lua() {
        let temp = std::env::temp_dir().join("nopus_test_steam");
        let _ = fs::remove_dir_all(&temp);
        fs::create_dir_all(&temp).unwrap();

        let add_res = opensteamtool::write_game_lua(&temp, "785480", &[]);
        assert!(add_res.ok, "{}", add_res.message);

        let lua_path = temp.join("config").join("lua").join("785480.lua");
        let content = fs::read_to_string(&lua_path).unwrap();
        assert!(content.contains("addappid(785480)"));

        let rm_res = opensteamtool::remove_game_lua(&temp, "785480");
        assert!(rm_res.ok);
        assert!(!lua_path.exists());
        let _ = fs::remove_dir_all(&temp);
    }

    #[test]
    fn test_nopus_engine_standalone_flow() {
        nopus_engine::init_engine().unwrap();
        let add = nopus_engine::add_game(
            None,
            "1091500",
            Some("Cyberpunk 2077"),
            &[opensteamtool::CustomDepotInput {
                depot_id: "1091501".into(),
                key: Some("deadbeef".into()),
            }],
        );
        assert!(add.ok, "add failed: {}", add.message);

        let game = nopus_engine::get_game("1091500").expect("game should exist in library.json");
        assert_eq!(game.name, "Cyberpunk 2077");
        assert!(game.depots.iter().any(|d| d.depot_id == "1091501" && d.key == "deadbeef"));

        let dlc_on = nopus_engine::toggle_dlc(None, "1091500", "2138330", true);
        assert!(dlc_on.ok);
        let game_after_dlc = nopus_engine::get_game("1091500").unwrap();
        assert!(game_after_dlc.dlcs.contains(&"2138330".to_string()));

        let rm = nopus_engine::remove_game(None, "1091500");
        assert!(rm.ok);
        assert!(nopus_engine::get_game("1091500").is_none());
    }
}

