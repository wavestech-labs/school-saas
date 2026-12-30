#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::path::PathBuf;
use tauri::{AppHandle, Manager};

#[cfg(windows)]
mod dpapi {
    use std::ffi::c_void;
    use std::ptr::{null, null_mut};
    use windows_sys::Win32::Foundation::LocalFree;
    use windows_sys::Win32::Security::Cryptography::{
        CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };

    fn to_hex(bytes: &[u8]) -> String {
        const HEX: &[u8; 16] = b"0123456789abcdef";
        let mut encoded = String::with_capacity(bytes.len() * 2);
        for byte in bytes {
            encoded.push(HEX[(byte >> 4) as usize] as char);
            encoded.push(HEX[(byte & 0x0f) as usize] as char);
        }
        encoded
    }

    fn from_hex(encoded: &str) -> Result<Vec<u8>, String> {
        if encoded.len() % 2 != 0 {
            return Err("Stored WavesEdu configuration is invalid".to_string());
        }
        encoded.as_bytes().chunks_exact(2).map(|pair| {
            let high = (pair[0] as char).to_digit(16).ok_or_else(|| "Stored WavesEdu configuration is invalid".to_string())?;
            let low = (pair[1] as char).to_digit(16).ok_or_else(|| "Stored WavesEdu configuration is invalid".to_string())?;
            Ok(((high << 4) | low) as u8)
        }).collect()
    }

    pub fn protect(value: &str) -> Result<String, String> {
        if value.is_empty() || value.len() > 16_384 {
            return Err("WavesEdu server configuration is empty or too large".to_string());
        }
        let input = CRYPT_INTEGER_BLOB { cbData: value.len() as u32, pbData: value.as_ptr() as *mut u8 };
        let mut output = CRYPT_INTEGER_BLOB { cbData: 0, pbData: null_mut() };
        let success = unsafe {
            CryptProtectData(&input, null(), null(), null(), null(), CRYPTPROTECT_UI_FORBIDDEN, &mut output)
        };
        if success == 0 {
            return Err("Windows could not protect the WavesEdu server configuration".to_string());
        }
        let encrypted = unsafe { std::slice::from_raw_parts(output.pbData, output.cbData as usize) };
        let encoded = to_hex(encrypted);
        unsafe { LocalFree(output.pbData as *mut c_void); }
        Ok(encoded)
    }

    pub fn unprotect(encoded: &str) -> Result<String, String> {
        let ciphertext = from_hex(encoded)?;
        if ciphertext.is_empty() || ciphertext.len() > 32_768 {
            return Err("Stored WavesEdu configuration is empty or too large".to_string());
        }
        let input = CRYPT_INTEGER_BLOB { cbData: ciphertext.len() as u32, pbData: ciphertext.as_ptr() as *mut u8 };
        let mut output = CRYPT_INTEGER_BLOB { cbData: 0, pbData: null_mut() };
        let success = unsafe {
            CryptUnprotectData(&input, null_mut(), null(), null(), null(), CRYPTPROTECT_UI_FORBIDDEN, &mut output)
        };
        if success == 0 {
            return Err("Windows could not unlock the WavesEdu server configuration for this user".to_string());
        }
        let bytes = unsafe { std::slice::from_raw_parts(output.pbData, output.cbData as usize) };
        let value = String::from_utf8(bytes.to_vec()).map_err(|_| "Stored WavesEdu configuration is invalid".to_string());
        unsafe { LocalFree(output.pbData as *mut c_void); }
        value
    }
}

fn config_path(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_local_data_dir()
        .map(|directory| directory.join("server-url.dpapi"))
        .map_err(|_| "Could not locate secure WavesEdu configuration storage".to_string())
}

fn protect(value: &str) -> Result<String, String> {
    #[cfg(windows)]
    { dpapi::protect(value) }
    #[cfg(not(windows))]
    { let _ = value; Err("Secure server configuration is available only on Windows".to_string()) }
}

fn unprotect(value: &str) -> Result<String, String> {
    #[cfg(windows)]
    { dpapi::unprotect(value) }
    #[cfg(not(windows))]
    { let _ = value; Err("Secure server configuration is available only on Windows".to_string()) }
}

fn current_user_is_administrator() -> bool {
    #[cfg(windows)]
    { unsafe { windows_sys::Win32::UI::Shell::IsUserAnAdmin() != 0 } }
    #[cfg(not(windows))]
    { false }
}

fn validate_server_origin(value: &str) -> Result<reqwest::Url, String> {
    let origin = reqwest::Url::parse(value.trim()).map_err(|_| "Enter a valid server origin, such as https://school.example.edu".to_string())?;
    let host = origin.host_str().unwrap_or_default().trim_matches(['[', ']']).to_ascii_lowercase();
    let local_http = origin.scheme() == "http" && matches!(host.as_str(), "localhost" | "127.0.0.1" | "::1");
    if (origin.scheme() != "https" && !local_http)
        || host.is_empty()
        || !origin.username().is_empty()
        || origin.password().is_some()
        || origin.path() != "/"
        || origin.query().is_some()
        || origin.fragment().is_some()
    {
        return Err("Use HTTPS for a school LAN or cloud server. HTTP is permitted only for localhost.".to_string());
    }
    Ok(origin)
}

async fn verify_origin(origin: &reqwest::Url) -> Result<(), String> {
    use reqwest::redirect::Policy;
    use std::time::Duration;

    // This anonymous request sends no cookies, authorization headers, or school data.
    // Redirects are disabled so verification cannot be delegated to a different host.
    let client = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(5))
        .timeout(Duration::from_secs(10))
        .redirect(Policy::none())
        .build()
        .map_err(|_| "Could not initialize the server verification check".to_string())?;
    let health_url = origin.join("/api/health/ready").map_err(|_| "Invalid WavesEdu server address".to_string())?;
    let response = client.get(health_url).send().await.map_err(|_| "CONNECTION_FAILED: Cannot reach this server, or its HTTPS certificate is not trusted".to_string())?;
    if !response.status().is_success() {
        return Err(format!("SERVICE_NOT_READY: Server returned HTTP {}", response.status().as_u16()));
    }
    let payload = response.json::<serde_json::Value>().await
        .map_err(|_| "UNVERIFIED_SERVER: The server did not return a valid WavesEdu readiness response".to_string())?;
    let product_ok = payload.get("product").and_then(serde_json::Value::as_str) == Some("WavesEdu");
    let status_ok = payload.get("status").and_then(serde_json::Value::as_str) == Some("ready");
    let server_id_ok = payload.get("serverId").and_then(serde_json::Value::as_str).is_some_and(|id| !id.trim().is_empty());
    if !product_ok || !status_ok || !server_id_ok {
        return Err("UNVERIFIED_SERVER: This endpoint did not identify itself as a ready WavesEdu server".to_string());
    }
    Ok(())
}

#[tauri::command]
fn load_server_url(app: AppHandle) -> Result<Option<String>, String> {
    let path = config_path(&app)?;
    if !path.exists() { return Ok(None); }
    let encrypted = std::fs::read_to_string(path).map_err(|_| "Could not read the protected server configuration".to_string())?;
    let url = unprotect(encrypted.trim())?;
    validate_server_origin(&url)?;
    Ok(Some(url))
}

#[tauri::command]
async fn verify_server_url(server_url: String) -> Result<String, String> {
    let origin = validate_server_origin(&server_url)?;
    verify_origin(&origin).await?;
    Ok(origin.origin().ascii_serialization())
}

#[tauri::command]
async fn save_server_url(app: AppHandle, server_url: String) -> Result<String, String> {
    if !current_user_is_administrator() {
        return Err("ADMIN_REQUIRED: Close WavesEdu and relaunch it with Run as administrator to change the server.".to_string());
    }
    let origin = validate_server_origin(&server_url)?;
    verify_origin(&origin).await?;
    let protected = protect(origin.origin().ascii_serialization().as_str())?;
    let path = config_path(&app)?;
    let directory = path.parent().ok_or_else(|| "Could not locate secure configuration storage".to_string())?;
    std::fs::create_dir_all(directory).map_err(|_| "Could not create secure WavesEdu configuration storage".to_string())?;
    let temporary = path.with_extension("dpapi.tmp");
    std::fs::write(&temporary, protected).map_err(|_| "Could not save the protected server configuration".to_string())?;
    std::fs::rename(&temporary, &path).map_err(|_| "Could not activate the protected server configuration".to_string())?;
    Ok(origin.origin().ascii_serialization())
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![load_server_url, verify_server_url, save_server_url])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    use super::validate_server_origin;

    #[test]
    fn permits_localhost_http_and_https_origins() {
        assert!(validate_server_origin("http://localhost:3000").is_ok());
        assert!(validate_server_origin("http://127.0.0.1:3000").is_ok());
        assert!(validate_server_origin("https://school.example.edu").is_ok());
        assert!(validate_server_origin("https://192.168.1.20").is_ok());
    }

    #[test]
    fn rejects_unverified_or_ambiguous_origins() {
        assert!(validate_server_origin("http://192.168.1.20").is_err());
        assert!(validate_server_origin("http://example.edu").is_err());
        assert!(validate_server_origin("https://user:password@example.edu").is_err());
        assert!(validate_server_origin("https://example.edu/path").is_err());
        assert!(validate_server_origin("https://example.edu?next=other").is_err());
    }
}
