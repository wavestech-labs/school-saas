import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GET, HEAD } from '../src/app/api/[...path]/route.js';

const requiredSettings = ['JWT_SECRET', 'CORS_ORIGINS', 'DATABASE_URL', 'APP_DATABASE_URL'];

function withoutProductionSettings<T>(run: () => Promise<T>): Promise<T> {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalValues = new Map(requiredSettings.map((name) => [name, process.env[name]]));
  process.env.NODE_ENV = 'production';
  for (const name of requiredSettings) delete process.env[name];
  return run().finally(() => {
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
    for (const [name, value] of originalValues) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });
}

test('liveness responds while production secrets are missing', async () => {
  await withoutProductionSettings(async () => {
    const response = await GET(new Request('https://school.example/api/health/live'));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json().then(({ status }) => ({ status })), { status: 'ok' });
  });
});

test('readiness fails closed with 503 when production setup is incomplete', async () => {
  await withoutProductionSettings(async () => {
    const response = await GET(new Request('https://school.example/api/health/ready'));
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), {
      status: 'not_ready',
      checks: { application: 'unavailable' },
    });
  });
});

test('HEAD liveness has no response body', async () => {
  const response = await HEAD(new Request('https://school.example/api/health/live', { method: 'HEAD' }));
  assert.equal(response.status, 200);
  assert.equal(await response.text(), '');
});
