export const API_BASE = process.env.NEXT_PUBLIC_API_URL || (process.env.NODE_ENV === 'production' ? '/api' : 'http://localhost:4000');

let inMemoryToken: string | null = null;
let inMemoryRefreshToken: string | null = null;
let activeSchoolId: string | null = null;
let activeRole: string | null = null;
let currentUser: Record<string, unknown> | null = null;

export function setAuthToken(token: string | null, refreshToken?: string | null) {
  inMemoryToken = token;
  if (refreshToken !== undefined) inMemoryRefreshToken = refreshToken;
  if (typeof window !== 'undefined') {
    if (token) {
      sessionStorage.setItem('token', token);
      if (inMemoryRefreshToken) sessionStorage.setItem('refreshToken', inMemoryRefreshToken);
    } else {
      sessionStorage.removeItem('token');
      sessionStorage.removeItem('refreshToken');
      inMemoryRefreshToken = null;
      // Remove credentials persisted by older builds.
      localStorage.removeItem('token');
    }
  }
}

export function getAuthToken(): string | null {
  if (inMemoryToken) return inMemoryToken;
  if (typeof window !== 'undefined') {
    inMemoryToken = sessionStorage.getItem('token');
    inMemoryRefreshToken = sessionStorage.getItem('refreshToken');
    localStorage.removeItem('token');
  }
  return inMemoryToken;
}

export function setActiveSchoolId(id: string | null) {
  activeSchoolId = id;
  if (typeof window !== 'undefined') {
    if (id) {
      sessionStorage.setItem('activeSchoolId', id);
    } else {
      sessionStorage.removeItem('activeSchoolId');
    }
  }
}

export function getActiveSchoolId(): string | null {
  if (activeSchoolId) return activeSchoolId;
  if (typeof window !== 'undefined') {
    activeSchoolId = sessionStorage.getItem('activeSchoolId');
    localStorage.removeItem('activeSchoolId');
  }
  return activeSchoolId;
}

export function setActiveRole(role: string | null) {
  activeRole = role;
  if (typeof window !== 'undefined') {
    if (role) {
      sessionStorage.setItem('activeRole', role);
    } else {
      sessionStorage.removeItem('activeRole');
    }
  }
}

export function getActiveRole(): string | null {
  if (activeRole) return activeRole;
  if (typeof window !== 'undefined') {
    activeRole = sessionStorage.getItem('activeRole');
    localStorage.removeItem('activeRole');
  }
  return activeRole;
}

export function setCurrentUser(user: Record<string, unknown> | null) {
  currentUser = user;
}

export function getCurrentUser(): Record<string, unknown> | null {
  return currentUser;
}

export function clearClientSession() {
  const token = getAuthToken();
  if (token && typeof window !== 'undefined') {
    void fetch(`${API_BASE}/v1/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      keepalive: true,
    }).catch(() => {});
  }
  inMemoryToken = null;
  inMemoryRefreshToken = null;
  activeSchoolId = null;
  activeRole = null;
  currentUser = null;
  if (typeof window !== 'undefined') {
    sessionStorage.clear();
    localStorage.removeItem('token');
    localStorage.removeItem('activeSchoolId');
    localStorage.removeItem('activeRole');
  }
}

async function refreshAccessToken(): Promise<boolean> {
  const refreshToken = inMemoryRefreshToken || (typeof window !== 'undefined' ? sessionStorage.getItem('refreshToken') : null);
  if (!refreshToken) return false;
  try {
    const response = await fetch(`${API_BASE}/v1/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
    if (!response.ok) return false;
    const result = await response.json() as { accessToken: string };
    setAuthToken(result.accessToken, refreshToken);
    return true;
  } catch {
    return false;
  }
}

function friendlyHttpError(status: number): string {
  switch (status) {
    case 400:
      return 'Some details appear invalid. Please review your entries and try again.';
    case 401:
      return 'Your session has expired. Please sign in again.';
    case 403:
      return 'You do not have permission to perform this action.';
    case 404:
      return 'The requested record could not be found.';
    case 409:
      return 'This action conflicts with an existing record. Please refresh and try again.';
    case 423:
      return 'This account is temporarily locked. Please try again later.';
    case 429:
      return 'Too many requests in a short time. Please wait a moment and try again.';
    case 502:
    case 503:
    case 504:
      return 'The WavesEdu service is temporarily unavailable. Please wait a few seconds and try again.';
    default:
      return status >= 500
        ? 'An unexpected server error occurred. Please try again in a moment.'
        : `Unable to complete the request (HTTP ${status}).`;
  }
}

export async function fetchWithAuth<T>(path: string, options: RequestInit = {}, mayRefresh = true): Promise<T> {
  const token = getAuthToken();
  const schoolId = getActiveSchoolId();

  // If unauthenticated on a protected endpoint, redirect to /login
  if (!token && !path.startsWith('/v1/auth/')) {
    if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
      window.location.href = '/login';
    }
    throw new Error('Authentication required. Redirecting to login...');
  }

  const headers: Record<string, string> = {
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...(options.headers as Record<string, string>),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  if (schoolId) {
    headers['x-school-id'] = schoolId;
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers,
    });
  } catch {
    throw new Error('Unable to reach the WavesEdu server. Check your internet connection and try again.');
  }

  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/v1/auth/')) {
      if (mayRefresh && await refreshAccessToken()) return fetchWithAuth<T>(path, options, false);
      clearClientSession();
      if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
        window.location.href = '/login';
      }
    }
    const errorData = await res.json().catch(() => ({})) as { message?: string; error?: string };
    throw new Error(errorData.message || friendlyHttpError(res.status));
  }

  return res.json();
}
