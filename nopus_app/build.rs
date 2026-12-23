fn main() {
    #[cfg(windows)]
    {
        let mut res = winresource::WindowsResource::new();
        res.set_toolkit_path("/usr/bin")
            .set_windres_path("/usr/bin/x86_64-w64-mingw32-windres")
            .set_ar_path("/usr/bin/x86_64-w64-mingw32-ar")
            .set_icon("../assets/nopus_logo.ico")
            .set_manifest(
                r#"<assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0">
  <trustInfo xmlns="urn:schemas-microsoft-com:asm.v3">
    <security>
      <requestedPrivileges>
        <requestedExecutionLevel level="requireAdministrator" uiAccess="false" />
      </requestedPrivileges>
    </security>
  </trustInfo>
</assembly>"#,
            );
        let _ = res.compile();
    }
}
