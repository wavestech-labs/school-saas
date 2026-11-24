const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

let inMemoryToken: string | null = null;
let activeSchoolId: string | null = null;
let activeRole: string | null = null;
let currentUser: Record<string, unknown> | null = null;

export function setAuthToken(token: string | null) {
  inMemoryToken = token;
  if (typeof window !== 'undefined') {
    if (token) {
      sessionStorage.setItem('token', token);
    } else {
      sessionStorage.removeItem('token');
    }
  }
}

export function getAuthToken(): string | null {
  if (inMemoryToken) return inMemoryToken;
  if (typeof window !== 'undefined') {
    inMemoryToken = sessionStorage.getItem('token');
  }
  return inMemoryToken;
}

export function setActiveSchoolId(id: string | null) {
  activeSchoolId = id;
}

export function getActiveSchoolId(): string | null {
  return activeSchoolId;
}

export function setActiveRole(role: string | null) {
  activeRole = role;
}

export function getActiveRole(): string | null {
  return activeRole;
}

export function setCurrentUser(user: Record<string, unknown> | null) {
  currentUser = user;
}

export function getCurrentUser(): Record<string, unknown> | null {
  return currentUser;
}

export function clearClientSession() {
  inMemoryToken = null;
  activeSchoolId = null;
  activeRole = null;
  currentUser = null;
  if (typeof window !== 'undefined') {
    sessionStorage.clear();
  }
}

export async function fetchWithAuth<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getAuthToken();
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
    throw new Error(errorData.message || errorData.error || `Request failed with status ${res.status}`);
  }

  return res.json();
}
