#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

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
            return Err("Encrypted token payload is invalid".to_string());
        }
        encoded.as_bytes().chunks_exact(2).map(|pair| {
            let high = (pair[0] as char).to_digit(16).ok_or_else(|| "Encrypted token payload is invalid".to_string())?;
            let low = (pair[1] as char).to_digit(16).ok_or_else(|| "Encrypted token payload is invalid".to_string())?;
            Ok(((high << 4) | low) as u8)
        }).collect()
    }

    pub fn protect(token: &str) -> Result<String, String> {
        if token.is_empty() || token.len() > 16_384 {
            return Err("Token payload is empty or too large".to_string());
        }
        let input = CRYPT_INTEGER_BLOB { cbData: token.len() as u32, pbData: token.as_ptr() as *mut u8 };
        let mut output = CRYPT_INTEGER_BLOB { cbData: 0, pbData: null_mut() };
        let success = unsafe {
            CryptProtectData(&input, null(), null(), null(), null(), CRYPTPROTECT_UI_FORBIDDEN, &mut output)
        };
        if success == 0 {
            return Err("Windows could not protect the authentication token".to_string());
        }
        let encrypted = unsafe { std::slice::from_raw_parts(output.pbData, output.cbData as usize) };
        let encoded = to_hex(encrypted);
        unsafe { LocalFree(output.pbData as *mut c_void); }
        Ok(encoded)
    }

    pub fn unprotect(encoded: &str) -> Result<String, String> {
        let ciphertext = from_hex(encoded)?;
        if ciphertext.is_empty() || ciphertext.len() > 32_768 {
            return Err("Encrypted token payload is empty or too large".to_string());
        }
        let input = CRYPT_INTEGER_BLOB { cbData: ciphertext.len() as u32, pbData: ciphertext.as_ptr() as *mut u8 };
        let mut output = CRYPT_INTEGER_BLOB { cbData: 0, pbData: null_mut() };
        let success = unsafe {
            CryptUnprotectData(&input, null_mut(), null(), null(), null(), CRYPTPROTECT_UI_FORBIDDEN, &mut output)
        };
        if success == 0 {
            return Err("Windows could not unlock the authentication token for this user".to_string());
        }
        let bytes = unsafe { std::slice::from_raw_parts(output.pbData, output.cbData as usize) };
        let token = String::from_utf8(bytes.to_vec()).map_err(|_| "Decrypted token is not valid text".to_string());
        unsafe { LocalFree(output.pbData as *mut c_void); }
        token
    }
}

#[tauri::command]
fn encrypt_token_dpapi(token: String) -> Result<String, String> {
    #[cfg(windows)]
    { return dpapi::protect(&token); }
    #[cfg(not(windows))]
    { let _ = token; Err("Windows DPAPI token storage is available only on Windows".to_string()) }
}

#[tauri::command]
fn decrypt_token_dpapi(encrypted_token: String) -> Result<String, String> {
    #[cfg(windows)]
    { return dpapi::unprotect(&encrypted_token); }
    #[cfg(not(windows))]
    { let _ = encrypted_token; Err("Windows DPAPI token storage is available only on Windows".to_string()) }
}

#[tauri::command]
async fn check_hosted_erp() -> Result<(), String> {
    use reqwest::{redirect::Policy, Client, Url};
    use std::time::Duration;

    let configured_url = option_env!("VITE_APP_URL").ok_or_else(|| "NOT_CONFIGURED".to_string())?;
    let origin = Url::parse(configured_url).map_err(|_| "NOT_CONFIGURED".to_string())?;
    if origin.scheme() != "https:"
        || origin.host_str().is_none()
        || origin.username() != ""
        || origin.password().is_some()
        || origin.path() != "/"
        || origin.query().is_some()
        || origin.fragment().is_some()
    {
        return Err("NOT_CONFIGURED".to_string());
    }

    let health_url = origin.join("/api/health/ready").map_err(|_| "NOT_CONFIGURED".to_string())?;
    let client = Client::builder()
        .connect_timeout(Duration::from_secs(5))
        .timeout(Duration::from_secs(10))
        .redirect(Policy::none())
        .build()
        .map_err(|_| "CONNECTION_FAILED".to_string())?;
    let response = client.get(health_url).send().await.map_err(|_| "CONNECTION_FAILED".to_string())?;
    if !response.status().is_success() {
        return Err("SERVICE_NOT_READY".to_string());
    }

    let payload = response.json::<serde_json::Value>().await.map_err(|_| "SERVICE_NOT_READY".to_string())?;
    if payload.get("status").and_then(serde_json::Value::as_str) != Some("ready") {
        return Err("SERVICE_NOT_READY".to_string());
    }

    Ok(())
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![encrypt_token_dpapi, decrypt_token_dpapi, check_hosted_erp])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
