import test from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../src/application.js';

test('health endpoints separate liveness and dependency readiness', async () => {
  const app = await buildApp();
  try {
    const liveness = await app.inject({ method: 'GET', url: '/health/live' });
    assert.equal(liveness.statusCode, 200);
    assert.equal(liveness.json().status, 'ok');

    const readiness = await app.inject({ method: 'GET', url: '/health/ready' });
    assert.equal(readiness.statusCode, 200);
    assert.equal(readiness.json().status, 'ready');
    assert.deepEqual(readiness.json().checks, { database: 'ok' });
  } finally {
    await app.close();
  }
});

test('production startup fails closed without a strong JWT secret and explicit CORS allowlist', async () => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalJwt = process.env.JWT_SECRET;
  const originalCors = process.env.CORS_ORIGINS;
  try {
    process.env.NODE_ENV = 'production';
    delete process.env.JWT_SECRET;
    delete process.env.CORS_ORIGINS;
    await assert.rejects(buildApp(), /JWT_SECRET must contain at least 32 characters/);

    process.env.JWT_SECRET = 'production-test-secret-not-used-for-real-signing-32chars';
    await assert.rejects(buildApp(), /CORS_ORIGINS must list allowed production web origins/);
  } finally {
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
    if (originalJwt === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalJwt;
    if (originalCors === undefined) delete process.env.CORS_ORIGINS;
    else process.env.CORS_ORIGINS = originalCors;
  }
});
