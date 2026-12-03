/** Windows DPAPI-protected access-token storage with memory-only browser fallback. */

let inMemoryToken: string | null = null;
let inMemoryRefreshToken: string | null = null;
const STORAGE_KEY = 'school_saas_dpapi_access_token';
const LEGACY_STORAGE_KEY = 'dpapi_token';

function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && Boolean((window as Window & { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__);
}

export async function saveAuthTokenSecure(token: string, refreshToken?: string | null): Promise<void> {
  if (!token) throw new Error('Cannot persist an empty access token.');
  const tokenPair = JSON.stringify({ accessToken: token, refreshToken: refreshToken ?? inMemoryRefreshToken });
  if (isTauriRuntime()) {
    const { invoke } = await import('@tauri-apps/api/core');
    const encrypted = await invoke<string>('encrypt_token_dpapi', { token: tokenPair });
    sessionStorage.setItem(STORAGE_KEY, encrypted);
    sessionStorage.removeItem(LEGACY_STORAGE_KEY);
  }
  inMemoryToken = token;
  if (refreshToken !== undefined) inMemoryRefreshToken = refreshToken;
}

export async function getAuthTokensSecure(): Promise<{ accessToken: string; refreshToken: string | null } | null> {
  if (inMemoryToken) return { accessToken: inMemoryToken, refreshToken: inMemoryRefreshToken };
  if (!isTauriRuntime()) return null;

  let encrypted = sessionStorage.getItem(STORAGE_KEY);
  const legacy = !encrypted ? sessionStorage.getItem(LEGACY_STORAGE_KEY) : null;
  encrypted ||= legacy;
  if (!encrypted) return null;
  const { invoke } = await import('@tauri-apps/api/core');
  const token = await invoke<string>('decrypt_token_dpapi', { encryptedToken: encrypted });
  let pair: { accessToken: string; refreshToken?: string | null };
  try {
    pair = JSON.parse(token) as { accessToken: string; refreshToken?: string | null };
  } catch {
    // One-time migration from the old DPAPI encrypted access-token value.
    pair = { accessToken: token, refreshToken: null };
  }
  if (!pair.accessToken) throw new Error('Stored authentication data is invalid.');
  inMemoryToken = pair.accessToken;
  inMemoryRefreshToken = pair.refreshToken || null;
  if (legacy) await saveAuthTokenSecure(pair.accessToken, pair.refreshToken || null);
  return { accessToken: pair.accessToken, refreshToken: pair.refreshToken || null };
}

export async function getAuthTokenSecure(): Promise<string | null> {
  return (await getAuthTokensSecure())?.accessToken || null;
}

export async function getRefreshTokenSecure(): Promise<string | null> {
  return (await getAuthTokensSecure())?.refreshToken || null;
}

export async function clearAuthTokenSecure(): Promise<void> {
  inMemoryToken = null;
  inMemoryRefreshToken = null;
  if (typeof window !== 'undefined') {
    sessionStorage.removeItem(STORAGE_KEY);
    sessionStorage.removeItem(LEGACY_STORAGE_KEY);
  }
}
