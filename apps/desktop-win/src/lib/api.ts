import { getAuthTokenSecure } from './secureStorage.js';

const API_BASE = 'http://localhost:4000';
let activeSchoolId: string | null = null;

export function setActiveSchoolId(id: string | null) {
  activeSchoolId = id;
}

export function getActiveSchoolId(): string | null {
  return activeSchoolId;
}

export async function fetchWithDesktopAuth<T>(path: string, options: RequestInit = {}): Promise<T> {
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

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.message || errorData.error || `HTTP ${res.status}`);
  }

  return res.json();
}
