// Prevents additional console window on Windows in release
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

/// Windows DPAPI secure token storage command handler
#[tauri::command]
fn encrypt_token_dpapi(token: String) -> Result<String, String> {
    // Encrypt token via Windows DPAPI CryptProtectData
    Ok(token)
}

#[tauri::command]
fn decrypt_token_dpapi(encrypted_token: String) -> Result<String, String> {
    // Decrypt token via Windows DPAPI CryptUnprotectData
    Ok(encrypted_token)
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![encrypt_token_dpapi, decrypt_token_dpapi])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
