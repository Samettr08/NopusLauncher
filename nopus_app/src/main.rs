#![cfg_attr(target_os = "windows", windows_subsystem = "windows")]

use libloading::{Library, Symbol};
use serde::Deserialize;
use std::ffi::{CStr, CString};
use std::os::raw::c_char;
use std::path::PathBuf;
use std::sync::Arc;
use tao::{
    dpi::LogicalSize,
    event::{Event, WindowEvent},
    event_loop::{ControlFlow, EventLoopBuilder},
    window::WindowBuilder,
};
use wry::WebViewBuilder;

const INDEX_HTML: &str = include_str!("../../ui/dist/index.html");

#[derive(Debug)]
enum UserEvent {
    IpcResponse { id: String, payload: String },
    DragWindow,
    MinimizeWindow,
    ToggleMaximizeWindow,
    CloseWindow,
    OpenUrl(String),
}

#[derive(Deserialize)]
struct IpcRequest {
    id: String,
    cmd: String,
    #[serde(default)]
    args: serde_json::Value,
}

struct NopusDll {
    _lib: Library,
}

impl NopusDll {
    fn load() -> Result<Self, String> {
        let exe_dir = std::env::current_exe()
            .ok()
            .and_then(|p| p.parent().map(|d| d.to_path_buf()))
            .unwrap_or_else(|| PathBuf::from("."));

        #[cfg(windows)]
        let dll_name = "nopus.dll";
        #[cfg(not(windows))]
        let dll_name = "libnopus.so";

        let mut candidates = vec![exe_dir.join(dll_name)];
        if let Ok(cwd) = std::env::current_dir() {
            let p = cwd.join(dll_name);
            if !candidates.contains(&p) {
                candidates.push(p);
            }
        }
        if let Some(parent) = exe_dir.parent() {
            let p = parent.join(dll_name);
            if !candidates.contains(&p) {
                candidates.push(p);
            }
        }

        let mut last_err = String::new();
        for path in &candidates {
            if path.exists() {
                match unsafe { Library::new(path) } {
                    Ok(lib) => return Ok(Self { _lib: lib }),
                    Err(e) => last_err = format!("{} ({})", e, path.display()),
                }
            }
        }

        let lib = unsafe { Library::new(dll_name) }.map_err(|e| {
            let tried: Vec<String> = candidates.iter().map(|p| p.display().to_string()).collect();
            format!(
                "{} yüklenemedi: {}\nAranan konumlar: {}\nSon detay: {}",
                dll_name,
                e,
                tried.join(", "),
                last_err
            )
        })?;

        Ok(Self { _lib: lib })
    }

    fn call_free(&self, ptr: *mut c_char) -> String {
        if ptr.is_null() {
            return "{}".to_string();
        }
        let s = unsafe { CStr::from_ptr(ptr) }
            .to_string_lossy()
            .into_owned();
        if let Ok(free_fn) =
            unsafe { self._lib.get::<Symbol<unsafe extern "C" fn(*mut c_char)>>(b"nopus_free_string") }
        {
            unsafe { free_fn(ptr) };
        }
        s
    }

    fn init(&self, steam_path: &str) -> String {
        let c_path = CString::new(steam_path).unwrap_or_default();
        let Ok(f) = (unsafe {
            self._lib
                .get::<Symbol<unsafe extern "C" fn(*const c_char) -> *mut c_char>>(b"nopus_init")
        }) else {
            return r#"{"error":"nopus_init bulunamadı"}"#.to_string();
        };
        let ptr = unsafe { f(c_path.as_ptr()) };
        self.call_free(ptr)
    }

    fn sync_depotkeys(&self) -> String {
        let Ok(f) = (unsafe {
            self._lib
                .get::<Symbol<unsafe extern "C" fn() -> *mut c_char>>(b"nopus_sync_depotkeys")
        }) else {
            return r#"{"ok":false,"message":"nopus_sync_depotkeys bulunamadı"}"#.to_string();
        };
        let ptr = unsafe { f() };
        self.call_free(ptr)
    }

    fn search_depotkeys(&self, query: &str, limit: usize) -> String {
        let c_q = CString::new(query).unwrap_or_default();
        let Ok(f) = (unsafe {
            self._lib
                .get::<Symbol<unsafe extern "C" fn(*const c_char, usize) -> *mut c_char>>(
                    b"nopus_search_depotkeys",
                )
        }) else {
            return "[]".to_string();
        };
        let ptr = unsafe { f(c_q.as_ptr(), limit) };
        self.call_free(ptr)
    }

    fn install_opensteamtool(&self, steam_path: &str) -> String {
        let c_path = CString::new(steam_path).unwrap_or_default();
        let Ok(f) = (unsafe {
            self._lib
                .get::<Symbol<unsafe extern "C" fn(*const c_char) -> *mut c_char>>(
                    b"nopus_install_opensteamtool",
                )
        }) else {
            return r#"{"ok":false,"message":"nopus_install_opensteamtool bulunamadı"}"#.to_string();
        };
        let ptr = unsafe { f(c_path.as_ptr()) };
        self.call_free(ptr)
    }

    fn add_game_to_library(&self, steam_path: &str, app_id: &str, depots_json: &str) -> String {
        let c_path = CString::new(steam_path).unwrap_or_default();
        let c_app = CString::new(app_id).unwrap_or_default();
        let c_dep = CString::new(depots_json).unwrap_or_default();
        let Ok(f) = (unsafe {
            self._lib
                .get::<Symbol<unsafe extern "C" fn(*const c_char, *const c_char, *const c_char) -> *mut c_char>>(
                    b"nopus_add_game_to_library",
                )
        }) else {
            return r#"{"ok":false,"message":"nopus_add_game_to_library bulunamadı"}"#.to_string();
        };
        let ptr = unsafe { f(c_path.as_ptr(), c_app.as_ptr(), c_dep.as_ptr()) };
        self.call_free(ptr)
    }

    fn remove_game_lua(&self, steam_path: &str, app_id: &str) -> String {
        let c_path = CString::new(steam_path).unwrap_or_default();
        let c_app = CString::new(app_id).unwrap_or_default();
        let Ok(f) = (unsafe {
            self._lib
                .get::<Symbol<unsafe extern "C" fn(*const c_char, *const c_char) -> *mut c_char>>(
                    b"nopus_remove_game_lua",
                )
        }) else {
            return r#"{"ok":false,"message":"nopus_remove_game_lua bulunamadı"}"#.to_string();
        };
        let ptr = unsafe { f(c_path.as_ptr(), c_app.as_ptr()) };
        self.call_free(ptr)
    }

    fn restart_steam(&self, steam_path: &str) -> String {
        let c_path = CString::new(steam_path).unwrap_or_default();
        let Ok(f) = (unsafe {
            self._lib
                .get::<Symbol<unsafe extern "C" fn(*const c_char) -> *mut c_char>>(
                    b"nopus_restart_steam",
                )
        }) else {
            return r#"{"ok":false,"message":"nopus_restart_steam bulunamadı"}"#.to_string();
        };
        let ptr = unsafe { f(c_path.as_ptr()) };
        self.call_free(ptr)
    }

    fn lookup_steam_app(&self, steam_path: &str, app_id: &str) -> String {
        let c_path = CString::new(steam_path).unwrap_or_default();
        let c_app = CString::new(app_id).unwrap_or_default();
        let Ok(f) = (unsafe {
            self._lib
                .get::<Symbol<unsafe extern "C" fn(*const c_char, *const c_char) -> *mut c_char>>(
                    b"nopus_lookup_steam_app",
                )
        }) else {
            return r#"{"ok":false,"message":"nopus_lookup_steam_app bulunamadı"}"#.to_string();
        };
        let ptr = unsafe { f(c_path.as_ptr(), c_app.as_ptr()) };
        self.call_free(ptr)
    }

    fn get_store_featured(&self) -> String {
        let Ok(f) = (unsafe {
            self._lib
                .get::<Symbol<unsafe extern "C" fn() -> *mut c_char>>(b"nopus_get_store_featured")
        }) else {
            return r#"{"ok":false,"featured":[],"new_releases":[],"top_sellers":[]}"#.to_string();
        };
        let ptr = unsafe { f() };
        self.call_free(ptr)
    }

    fn toggle_dlc_in_lua(&self, steam_path: &str, app_id: &str, dlc_id: &str, enable: bool) -> String {
        let c_path = CString::new(steam_path).unwrap_or_default();
        let c_app = CString::new(app_id).unwrap_or_default();
        let c_dlc = CString::new(dlc_id).unwrap_or_default();
        let Ok(f) = (unsafe {
            self._lib.get::<Symbol<
                unsafe extern "C" fn(*const c_char, *const c_char, *const c_char, bool) -> *mut c_char,
            >>(b"nopus_toggle_dlc_in_lua")
        }) else {
            return r#"{"ok":false,"message":"nopus_toggle_dlc_in_lua bulunamadı"}"#.to_string();
        };
        let ptr = unsafe { f(c_path.as_ptr(), c_app.as_ptr(), c_dlc.as_ptr(), enable) };
        self.call_free(ptr)
    }

    fn launch_steam_uri(&self, uri: &str) -> String {
        let c_uri = CString::new(uri).unwrap_or_default();
        let Ok(f) = (unsafe {
            self._lib
                .get::<Symbol<unsafe extern "C" fn(*const c_char) -> *mut c_char>>(
                    b"nopus_launch_steam_uri",
                )
        }) else {
            return r#"{"ok":false,"message":"nopus_launch_steam_uri bulunamadı"}"#.to_string();
        };
        let ptr = unsafe { f(c_uri.as_ptr()) };
        self.call_free(ptr)
    }

    fn search_store(&self, query: &str) -> String {
        let c_q = CString::new(query).unwrap_or_default();
        let Ok(f) = (unsafe {
            self._lib
                .get::<Symbol<unsafe extern "C" fn(*const c_char) -> *mut c_char>>(
                    b"nopus_search_store",
                )
        }) else {
            return "[]".to_string();
        };
        let ptr = unsafe { f(c_q.as_ptr()) };
        self.call_free(ptr)
    }

    fn import_lua_file(&self, steam_path: &str, file_name: &str, content: &str) -> String {
        let c_path = CString::new(steam_path).unwrap_or_default();
        let c_name = CString::new(file_name).unwrap_or_default();
        let c_body = CString::new(content).unwrap_or_default();
        let Ok(f) = (unsafe {
            self._lib.get::<Symbol<
                unsafe extern "C" fn(*const c_char, *const c_char, *const c_char) -> *mut c_char,
            >>(b"nopus_import_lua_file")
        }) else {
            return r#"{"ok":false,"message":"nopus_import_lua_file bulunamadı"}"#.to_string();
        };
        let ptr = unsafe { f(c_path.as_ptr(), c_name.as_ptr(), c_body.as_ptr()) };
        self.call_free(ptr)
    }

    fn fix_all(&self, steam_path: &str) -> String {
        let c_path = CString::new(steam_path).unwrap_or_default();
        let Ok(f) = (unsafe {
            self._lib
                .get::<Symbol<unsafe extern "C" fn(*const c_char) -> *mut c_char>>(b"nopus_fix_all")
        }) else {
            return r#"{"ok":false,"message":"nopus_fix_all bulunamadı"}"#.to_string();
        };
        let ptr = unsafe { f(c_path.as_ptr()) };
        self.call_free(ptr)
    }

    fn set_game_exe(&self, app_id: &str, exe_path: &str) -> String {
        let c_app = CString::new(app_id).unwrap_or_default();
        let c_exe = CString::new(exe_path).unwrap_or_default();
        let Ok(f) = (unsafe {
            self._lib
                .get::<Symbol<unsafe extern "C" fn(*const c_char, *const c_char) -> *mut c_char>>(
                    b"nopus_set_game_exe",
                )
        }) else {
            return r#"{"ok":false,"message":"nopus_set_game_exe bulunamadı (nopus.dll güncel değil)"}"#
                .to_string();
        };
        let ptr = unsafe { f(c_app.as_ptr(), c_exe.as_ptr()) };
        self.call_free(ptr)
    }

    fn launch_game(&self, steam_path: &str, app_id: &str) -> String {
        let c_path = CString::new(steam_path).unwrap_or_default();
        let c_app = CString::new(app_id).unwrap_or_default();
        let Ok(f) = (unsafe {
            self._lib
                .get::<Symbol<unsafe extern "C" fn(*const c_char, *const c_char) -> *mut c_char>>(
                    b"nopus_launch_game",
                )
        }) else {
            return r#"{"ok":false,"message":"nopus_launch_game bulunamadı (nopus.dll güncel değil)"}"#
                .to_string();
        };
        let ptr = unsafe { f(c_path.as_ptr(), c_app.as_ptr()) };
        self.call_free(ptr)
    }

    fn open_folder(&self, folder_path: &str) -> String {
        let c_path = CString::new(folder_path).unwrap_or_default();
        let Ok(f) = (unsafe {
            self._lib
                .get::<Symbol<unsafe extern "C" fn(*const c_char) -> *mut c_char>>(
                    b"nopus_open_folder",
                )
        }) else {
            return r#"{"ok":false,"message":"nopus_open_folder bulunamadı (nopus.dll güncel değil)"}"#
                .to_string();
        };
        let ptr = unsafe { f(c_path.as_ptr()) };
        self.call_free(ptr)
    }

    fn get_steam_profile(&self, steam_path: &str) -> String {
        let c_path = CString::new(steam_path).unwrap_or_default();
        let Ok(f) = (unsafe {
            self._lib
                .get::<Symbol<unsafe extern "C" fn(*const c_char) -> *mut c_char>>(
                    b"nopus_get_steam_profile",
                )
        }) else {
            return r#"{"ok":false,"persona_name":"Guestiyy","member_since":"Bilinmiyor","friends":[]}"#
                .to_string();
        };
        let ptr = unsafe { f(c_path.as_ptr()) };
        self.call_free(ptr)
    }
}

fn show_error_box(title: &str, msg: &str) {
    #[cfg(windows)]
    {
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
        let t: Vec<u16> = OsStr::new(msg).encode_wide().chain(Some(0)).collect();
        let c: Vec<u16> = OsStr::new(title).encode_wide().chain(Some(0)).collect();
        unsafe { MessageBoxW(std::ptr::null_mut(), t.as_ptr(), c.as_ptr(), 0x10) };
    }
    eprintln!("{}: {}", title, msg);
}

fn main() {
    let dll = Arc::new(match NopusDll::load() {
        Ok(d) => d,
        Err(e) => {
            show_error_box("NopusLauncher Hatası", &e);
            return;
        }
    });

    let event_loop = EventLoopBuilder::<UserEvent>::with_user_event().build();
    let proxy = event_loop.create_proxy();

    let window = match WindowBuilder::new()
        .with_title("NopusLauncher")
        .with_inner_size(LogicalSize::new(1180.0, 760.0))
        .with_min_inner_size(LogicalSize::new(920.0, 600.0))
        .with_decorations(false)
        .with_transparent(false)
        .build(&event_loop)
    {
        Ok(w) => w,
        Err(e) => {
            show_error_box("Pencere Hatası", &format!("Pencere oluşturulamadı: {}", e));
            return;
        }
    };

    let web_data_dir = dirs::data_local_dir()
        .or_else(dirs::home_dir)
        .unwrap_or_else(|| PathBuf::from("."))
        .join("NopusLauncher")
        .join("WebView2");
    let _ = std::fs::create_dir_all(&web_data_dir);
    let mut web_context = wry::WebContext::new(Some(web_data_dir));

    let dll_ipc = Arc::clone(&dll);
    let proxy_ipc = proxy.clone();

    let webview = match WebViewBuilder::with_web_context(&mut web_context)
        .with_background_color((23, 29, 37, 255))
        .with_custom_protocol("nopus".into(), |_webview_id, _request| {
            wry::http::Response::builder()
                .header("Content-Type", "text/html; charset=utf-8")
                .body(std::borrow::Cow::Borrowed(INDEX_HTML.as_bytes()))
                .unwrap()
        })
        .with_url("http://nopus.localhost/")
        .with_ipc_handler(move |req| {
            let body = req.body();
            let Ok(parsed) = serde_json::from_str::<IpcRequest>(body) else {
                return;
            };

            match parsed.cmd.as_str() {
                "window_drag" => {
                    let _ = proxy_ipc.send_event(UserEvent::DragWindow);
                    return;
                }
                "window_minimize" => {
                    let _ = proxy_ipc.send_event(UserEvent::MinimizeWindow);
                    return;
                }
                "window_maximize" => {
                    let _ = proxy_ipc.send_event(UserEvent::ToggleMaximizeWindow);
                    return;
                }
                "window_close" => {
                    let _ = proxy_ipc.send_event(UserEvent::CloseWindow);
                    return;
                }
                "open_url" => {
                    if let Some(url) = parsed.args["url"].as_str() {
                        let _ = proxy_ipc.send_event(UserEvent::OpenUrl(url.to_string()));
                    }
                    return;
                }
                _ => {}
            }

            let dll_bg = Arc::clone(&dll_ipc);
            let proxy_bg = proxy_ipc.clone();
            let id = parsed.id.clone();
            let cmd = parsed.cmd.clone();
            let args = parsed.args.clone();

            std::thread::spawn(move || {
                let steam_path = args["steam_path"].as_str().unwrap_or("");
                let payload = match cmd.as_str() {
                    "init" => dll_bg.init(steam_path),
                    "sync_depotkeys" => dll_bg.sync_depotkeys(),
                    "search_depotkeys" => {
                        let q = args["query"].as_str().unwrap_or("");
                        let limit = args["limit"].as_u64().unwrap_or(60) as usize;
                        dll_bg.search_depotkeys(q, limit)
                    }
                    "install_opensteamtool" => dll_bg.install_opensteamtool(steam_path),
                    "add_game" => {
                        let app_id = args["app_id"].as_str().unwrap_or("");
                        let depots = args["depots"].to_string();
                        dll_bg.add_game_to_library(steam_path, app_id, &depots)
                    }
                    "remove_game" => {
                        let app_id = args["app_id"].as_str().unwrap_or("");
                        dll_bg.remove_game_lua(steam_path, app_id)
                    }
                    "restart_steam" => dll_bg.restart_steam(steam_path),
                    "lookup_app" => {
                        let app_id = args["app_id"].as_str().unwrap_or("");
                        dll_bg.lookup_steam_app(steam_path, app_id)
                    }
                    "get_store_featured" => dll_bg.get_store_featured(),
                    "toggle_dlc" => {
                        let app_id = args["app_id"].as_str().unwrap_or("");
                        let dlc_id = args["dlc_id"].as_str().unwrap_or("");
                        let enable = args["enable"].as_bool().unwrap_or(true);
                        dll_bg.toggle_dlc_in_lua(steam_path, app_id, dlc_id, enable)
                    }
                    "launch_steam_uri" => {
                        let uri = args["uri"].as_str().unwrap_or("");
                        dll_bg.launch_steam_uri(uri)
                    }
                    "search_store" => {
                        let q = args["query"].as_str().unwrap_or("");
                        dll_bg.search_store(q)
                    }
                    "import_lua" => {
                        let fname = args["file_name"].as_str().unwrap_or("game.lua");
                        let body = args["content"].as_str().unwrap_or("");
                        dll_bg.import_lua_file(steam_path, fname, body)
                    }
                    "fix_all" => dll_bg.fix_all(steam_path),
                    "set_game_exe" => {
                        let app_id = args["app_id"].as_str().unwrap_or("");
                        let exe_path = args["exe_path"].as_str().unwrap_or("");
                        dll_bg.set_game_exe(app_id, exe_path)
                    }
                    "launch_game" => {
                        let app_id = args["app_id"].as_str().unwrap_or("");
                        dll_bg.launch_game(steam_path, app_id)
                    }
                    "open_folder" => {
                        let folder_path = args["folder_path"].as_str().unwrap_or("");
                        dll_bg.open_folder(folder_path)
                    }
                    "get_steam_profile" => dll_bg.get_steam_profile(steam_path),
                    _ => r#"{"ok":false,"message":"Bilinmeyen komut"}"#.to_string(),
                };
                let _ = proxy_bg.send_event(UserEvent::IpcResponse { id, payload });
            });
        })
        .build(&window)
    {
        Ok(wv) => wv,
        Err(e) => {
            show_error_box(
                "WebView2 Hatası",
                &format!("WebView2 başlatılamadı (Microsoft Edge WebView2 Runtime kurulu olduğundan emin olun): {}", e),
            );
            return;
        }
    };

    event_loop.run(move |event, _, control_flow| {
        *control_flow = ControlFlow::Wait;
        match event {
            Event::WindowEvent {
                event: WindowEvent::CloseRequested,
                ..
            } => *control_flow = ControlFlow::Exit,
            Event::UserEvent(ue) => match ue {
                UserEvent::DragWindow => {
                    let _ = window.drag_window();
                }
                UserEvent::MinimizeWindow => {
                    window.set_minimized(true);
                }
                UserEvent::ToggleMaximizeWindow => {
                    window.set_maximized(!window.is_maximized());
                }
                UserEvent::CloseWindow => {
                    *control_flow = ControlFlow::Exit;
                }
                UserEvent::OpenUrl(url) => {
                    #[cfg(windows)]
                    {
                        let _ = std::process::Command::new("cmd")
                            .args(["/C", "start", "", &url])
                            .spawn();
                    }
                    #[cfg(not(windows))]
                    {
                        let _ = std::process::Command::new("xdg-open").arg(&url).spawn();
                    }
                }
                UserEvent::IpcResponse { id, payload } => {
                    let id_json = serde_json::to_string(&id).unwrap_or_else(|_| "\"\"".into());
                    let payload_json =
                        serde_json::to_string(&payload).unwrap_or_else(|_| "\"{}\"".into());
                    let script = format!("window.__nopusResolve({}, {});", id_json, payload_json);
                    let _ = webview.evaluate_script(&script);
                }
            },
            _ => {}
        }
    });
}
