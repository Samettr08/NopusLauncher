mod depotkeys;
mod opensteamtool;
mod steam;

use serde::Serialize;
use std::collections::HashSet;
use std::ffi::{CStr, CString};
use std::os::raw::c_char;

#[derive(Serialize)]
struct InitPayload {
    cache_dir: String,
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
    let count = if depotkeys::current_count() == 0 {
        depotkeys::load_cached_depotkeys()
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
    let lua_games = steam_root
        .as_deref()
        .map(|r| steam::scan_lua_games(r, &installed_ids))
        .unwrap_or_default();

    let payload = InitPayload {
        cache_dir: depotkeys::cache_dir().to_string_lossy().to_string(),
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
    let Some(root) = steam::detect_steam_path(if custom.is_empty() {
        None
    } else {
        Some(custom.as_str())
    }) else {
        return to_c_json(&steam::ActionResult {
            ok: false,
            message: "Steam kurulum klasörü bulunamadı. Ayarlardan yolu belirtin.".into(),
        });
    };

    let res = opensteamtool::install_opensteamtool(&root);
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

    let Some(root) = steam::detect_steam_path(if custom.is_empty() {
        None
    } else {
        Some(custom.as_str())
    }) else {
        return to_c_json(&steam::ActionResult {
            ok: false,
            message: "Steam kurulum klasörü bulunamadı.".into(),
        });
    };

    let extra_depots: Vec<opensteamtool::CustomDepotInput> =
        serde_json::from_str(&depots_raw).unwrap_or_default();

    let res = opensteamtool::write_game_lua(&root, &app, &extra_depots);
    to_c_json(&res)
}

#[no_mangle]
pub extern "C" fn nopus_remove_game_lua(
    custom_steam_path: *const c_char,
    app_id: *const c_char,
) -> *mut c_char {
    let custom = cstr_to_string(custom_steam_path);
    let app = cstr_to_string(app_id);

    let Some(root) = steam::detect_steam_path(if custom.is_empty() {
        None
    } else {
        Some(custom.as_str())
    }) else {
        return to_c_json(&steam::ActionResult {
            ok: false,
            message: "Steam kurulum klasörü bulunamadı.".into(),
        });
    };

    let res = opensteamtool::remove_game_lua(&root, &app);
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

    let Some(root) = steam::detect_steam_path(if custom.is_empty() {
        None
    } else {
        Some(custom.as_str())
    }) else {
        return to_c_json(&steam::ActionResult {
            ok: false,
            message: "Steam kurulum klasörü bulunamadı.".into(),
        });
    };

    let res = opensteamtool::toggle_dlc_in_lua(&root, &app, &dlc, enable);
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
    let Some(root) = steam::detect_steam_path(if custom.is_empty() {
        None
    } else {
        Some(custom.as_str())
    }) else {
        return to_c_json(&steam::ActionResult {
            ok: false,
            message: "Steam kurulum klasörü bulunamadı.".into(),
        });
    };
    let res = opensteamtool::import_lua_file(&root, &fname, &body);
    to_c_json(&res)
}

#[no_mangle]
pub extern "C" fn nopus_fix_all(custom_steam_path: *const c_char) -> *mut c_char {
    let custom = cstr_to_string(custom_steam_path);
    let Some(root) = steam::detect_steam_path(if custom.is_empty() {
        None
    } else {
        Some(custom.as_str())
    }) else {
        return to_c_json(&steam::ActionResult {
            ok: false,
            message: "Steam kurulum klasörü bulunamadı.".into(),
        });
    };
    steam::stop_steam();
    let install_res = opensteamtool::install_opensteamtool(&root);
    if !install_res.ok {
        return to_c_json(&install_res);
    }
    let restart_res = steam::restart_steam(Some(&root));
    to_c_json(&steam::ActionResult {
        ok: restart_res.ok,
        message: if restart_res.ok {
            "Altyapı onarıldı ve Steam yeniden başlatıldı.".into()
        } else {
            format!("Altyapı kuruldu. {}", restart_res.message)
        },
    })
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
}

