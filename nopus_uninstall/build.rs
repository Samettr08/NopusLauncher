fn main() {
    #[cfg(windows)]
    {
        let mut res = winresource::WindowsResource::new();
        res.set_toolkit_path("/usr/bin")
            .set_windres_path("/usr/bin/x86_64-w64-mingw32-windres")
            .set_ar_path("/usr/bin/x86_64-w64-mingw32-ar")
            .set_icon("../assets/nopus_logo.ico");
        let _ = res.compile();
    }
}
