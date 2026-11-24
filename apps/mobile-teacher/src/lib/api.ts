let inMemoryToken: string | null = null;
let activeSchoolId: string | null = null;

const API_BASE = 'http://10.0.2.2:4000'; // Android emulator localhost alias or host IP

export function setTeacherAuthToken(token: string | null) {
  inMemoryToken = token;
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

export async function fetchTeacherApi<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getTeacherAuthToken();
  const schoolId = getTeacherSchoolId();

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
