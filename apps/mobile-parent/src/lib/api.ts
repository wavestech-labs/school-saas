let inMemoryToken: string | null = null;
let activeSchoolId: string | null = null;

const API_BASE = 'http://10.0.2.2:4000'; // Android emulator localhost alias

export function setParentAuthToken(token: string | null) {
  inMemoryToken = token;
}

export function getParentAuthToken(): string | null {
  return inMemoryToken;
}

export function setParentSchoolId(id: string | null) {
  activeSchoolId = id;
}

export function getParentSchoolId(): string | null {
  return activeSchoolId;
}

export async function fetchParentApi<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getParentAuthToken();
  const schoolId = getParentSchoolId();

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
