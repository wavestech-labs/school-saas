import * as SecureStore from 'expo-secure-store';

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'http://10.0.2.2:4000';
const TOKEN_KEY = 'school-saas-teacher-access-token';
const REFRESH_TOKEN_KEY = 'school-saas-teacher-refresh-token';
let inMemoryToken: string | null = null;
let activeSchoolId: string | null = null;

export function setTeacherAuthToken(token: string | null) {
  inMemoryToken = token;
}

export async function persistTeacherAuthToken(token: string | null, refreshToken?: string | null) {
  setTeacherAuthToken(token);
  if (token) {
    await SecureStore.setItemAsync(TOKEN_KEY, token);
    if (refreshToken) await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, refreshToken);
  } else {
    await SecureStore.deleteItemAsync(TOKEN_KEY);
    await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);
  }
}

export async function restoreTeacherAuthToken(): Promise<string | null> {
  const token = await SecureStore.getItemAsync(TOKEN_KEY);
  setTeacherAuthToken(token);
  return token;
}

export function getTeacherAuthToken(): string | null {
  return inMemoryToken;
}

export function setTeacherSchoolId(id: string | null) {
  activeSchoolId = id;
}

export function getTeacherSchoolId(): string | null {
  return activeSchoolId;
}

export async function checkTeacherApiHealth(): Promise<boolean> {
  try {
    const response = await fetch(`${API_BASE}/health/ready`);
    return response.ok;
  } catch {
    return false;
  }
}

export async function fetchTeacherApi<T>(path: string, options: RequestInit = {}): Promise<T> {
  return requestTeacherApi<T>(path, options, true);
}

async function refreshTeacherToken(): Promise<boolean> {
  const refreshToken = await SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
  if (!refreshToken) return false;
  try {
    const response = await fetch(`${API_BASE}/v1/auth/refresh`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken }),
    });
    if (!response.ok) return false;
    const result = await response.json() as { accessToken: string };
    await persistTeacherAuthToken(result.accessToken, refreshToken);
    return true;
  } catch {
    return false;
  }
}

async function requestTeacherApi<T>(path: string, options: RequestInit, mayRefresh: boolean): Promise<T> {
  const token = getTeacherAuthToken();
  const schoolId = getTeacherSchoolId();

  const headers: Record<string, string> = {
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...(options.headers as Record<string, string>),
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (schoolId) headers['x-school-id'] = schoolId;

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    if (res.status === 401 && !path.startsWith('/v1/auth/')) {
      if (mayRefresh && await refreshTeacherToken()) return requestTeacherApi<T>(path, options, false);
      await persistTeacherAuthToken(null);
      setTeacherSchoolId(null);
    }
    throw new Error(errorData.message || errorData.error || `HTTP ${res.status}`);
  }
  return res.json();
}
