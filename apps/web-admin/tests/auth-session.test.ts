import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchWithAuth, getAuthToken, setActiveRole, setActiveSchoolId, setAuthToken } from '../src/lib/api.js';

class MemoryStorage {
  private values = new Map<string, string>();
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, value); }
  removeItem(key: string) { this.values.delete(key); }
  clear() { this.values.clear(); }
}

const sessionStore = new MemoryStorage();
const localStore = new MemoryStorage();
Object.assign(globalThis, {
  window: { location: { pathname: '/login' } },
  sessionStorage: sessionStore,
  localStorage: localStore,
});

test('web session stores access and refresh tokens in tab memory storage only', () => {
  setAuthToken('access-one', 'refresh-one');
  setActiveSchoolId('school-one');
  setActiveRole('TEACHER');
  assert.equal(getAuthToken(), 'access-one');
  assert.equal(sessionStore.getItem('refreshToken'), 'refresh-one');
  assert.equal(sessionStore.getItem('activeSchoolId'), 'school-one');
  assert.equal(sessionStore.getItem('activeRole'), 'TEACHER');
  assert.equal(localStore.getItem('token'), null);
  setAuthToken(null);
});

test('web API refreshes an expired access token once and retries the request', async () => {
  setAuthToken('expired-access', 'valid-refresh');
  setActiveSchoolId('school-one');
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; authorization?: string }> = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const authorization = new Headers(init?.headers).get('Authorization') || undefined;
    calls.push({ url, authorization });
    if (url.endsWith('/v1/auth/refresh')) {
      return new Response(JSON.stringify({ accessToken: 'fresh-access' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (authorization === 'Bearer expired-access') return new Response(JSON.stringify({ message: 'expired' }), { status: 401 });
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch;

  try {
    const response = await fetchWithAuth<{ ok: boolean }>('/v1/private');
    assert.deepEqual(response, { ok: true });
    assert.equal(calls.length, 3);
    assert.equal(calls[0].authorization, 'Bearer expired-access');
    assert.equal(calls[1].url.endsWith('/v1/auth/refresh'), true);
    assert.equal(calls[2].authorization, 'Bearer fresh-access');
    assert.equal(sessionStore.getItem('refreshToken'), 'valid-refresh');
  } finally {
    globalThis.fetch = originalFetch;
    setAuthToken(null);
  }
});
