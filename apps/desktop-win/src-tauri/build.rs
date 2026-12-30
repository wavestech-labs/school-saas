fn main() {
    if let Ok(server_url) = std::env::var("VITE_APP_URL") {
        println!("cargo:rustc-env=WAVESEDU_APP_URL={server_url}");
    }
    tauri_build::build();
}
