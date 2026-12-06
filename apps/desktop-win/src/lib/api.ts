import { clearAuthTokenSecure, getAuthTokenSecure, getRefreshTokenSecure, saveAuthTokenSecure } from './secureStorage.js';

export const API_BASE = (import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://localhost:4000' : ''))
  .trim()
  .replace(/\/+$/, '');
let activeSchoolId: string | null = null;

export function getApiBase(): string {
  if (!API_BASE) {
    throw new Error('School server address is not configured. Install a correctly configured desktop build.');
  }
  return API_BASE;
}

export function setActiveSchoolId(id: string | null) {
  activeSchoolId = id;
}

export function getActiveSchoolId(): string | null {
  return activeSchoolId;
}

async function refreshAccessToken(): Promise<boolean> {
  const refreshToken = await getRefreshTokenSecure();
  if (!refreshToken) return false;
  try {
  const response = await fetch(`${getApiBase()}/v1/auth/refresh`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken }),
    });
    if (!response.ok) return false;
    const result = await response.json() as { accessToken: string };
    await saveAuthTokenSecure(result.accessToken, refreshToken);
    return true;
  } catch {
    return false;
  }
}

export async function fetchWithDesktopAuth<T>(path: string, options: RequestInit = {}, mayRefresh = true): Promise<T> {
  const token = await getAuthTokenSecure();
  const schoolId = getActiveSchoolId();

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  if (schoolId) {
    headers['x-school-id'] = schoolId;
  }

  const res = await fetch(`${getApiBase()}${path}`, {
    ...options,
    headers,
  });

  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    if (res.status === 401 && !path.startsWith('/v1/auth/')) {
      if (mayRefresh && await refreshAccessToken()) return fetchWithDesktopAuth<T>(path, options, false);
      await clearAuthTokenSecure();
      setActiveSchoolId(null);
    }
    throw new Error(errorData.message || errorData.error || `HTTP ${res.status}`);
  }

  return res.json();
}
