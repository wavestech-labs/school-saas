import test from 'node:test';
import assert from 'node:assert/strict';
import { clearAuthTokenSecure, getAuthTokenSecure, getAuthTokensSecure, saveAuthTokenSecure } from '../src/lib/secureStorage.js';

test('desktop development fallback keeps credentials in memory and carries both token types', async () => {
  await clearAuthTokenSecure();
  await saveAuthTokenSecure('access-token', 'refresh-token');
  assert.equal(await getAuthTokenSecure(), 'access-token');
  assert.deepEqual(await getAuthTokensSecure(), { accessToken: 'access-token', refreshToken: 'refresh-token' });
  await clearAuthTokenSecure();
  assert.equal(await getAuthTokenSecure(), null);
});

test('desktop storage rejects an empty access token', async () => {
  await assert.rejects(saveAuthTokenSecure(''), /empty access token/);
});
