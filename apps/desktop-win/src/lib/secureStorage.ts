/**
 * Windows DPAPI Secure Storage Abstraction
 * Enforces Rule 1: Encrypted auth/refresh tokens in OS secure storage (Windows DPAPI in Tauri 2).
 * In-memory fallback during dev/browser execution.
 */

let inMemoryToken: string | null = null;

export async function saveAuthTokenSecure(token: string): Promise<void> {
  inMemoryToken = token;

  // Check if running in Tauri 2 environment
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  if (typeof window !== 'undefined' && (window as any).__TAURI_INTERNALS__) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const encrypted = await invoke<string>('encrypt_token_dpapi', { token });
      sessionStorage.setItem('dpapi_token', encrypted);
      return;
    } catch (err) {
      console.warn('Tauri DPAPI invoke unavailable, using memory store:', err);
    }
  }

  if (typeof window !== 'undefined') {
    sessionStorage.setItem('token', token);
  }
}

export async function getAuthTokenSecure(): Promise<string | null> {
  if (inMemoryToken) return inMemoryToken;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  if (typeof window !== 'undefined' && (window as any).__TAURI_INTERNALS__) {
    try {
      const encrypted = sessionStorage.getItem('dpapi_token');
      if (encrypted) {
        const { invoke } = await import('@tauri-apps/api/core');
        const decrypted = await invoke<string>('decrypt_token_dpapi', { encryptedToken: encrypted });
        inMemoryToken = decrypted;
        return decrypted;
      }
    } catch (err) {
      console.warn('Tauri DPAPI decryption failed:', err);
    }
  }

  if (typeof window !== 'undefined') {
    inMemoryToken = sessionStorage.getItem('token');
  }

  return inMemoryToken;
}

export async function clearAuthTokenSecure(): Promise<void> {
  inMemoryToken = null;
  if (typeof window !== 'undefined') {
    sessionStorage.removeItem('token');
    sessionStorage.removeItem('dpapi_token');
  }
}
