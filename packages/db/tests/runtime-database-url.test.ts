import test from 'node:test';
import assert from 'node:assert/strict';
import { MISSING_APP_DATABASE_URL, resolveDatasourceUrl } from '../src/runtime-database-url.js';

test('production runtime uses the restricted app URL instead of the migration URL', () => {
  const appUrl = 'postgresql://saas_app:runtime-secret@db.example.test:5432/school';
  const migrationUrl = 'postgresql://saas_migrator:migration-secret@db.example.test:5432/school';

  assert.equal(resolveDatasourceUrl({
    NODE_ENV: 'production',
    APP_DATABASE_URL: appUrl,
    DATABASE_URL: migrationUrl,
  }), appUrl);
});

test('production runtime never falls back to DATABASE_URL when the app URL is missing', () => {
  const migrationUrl = 'postgresql://saas_migrator:migration-secret@db.example.test:5432/school';

  assert.equal(resolveDatasourceUrl({ NODE_ENV: 'production', DATABASE_URL: migrationUrl }), MISSING_APP_DATABASE_URL);
});

test('tests and local development retain their dedicated URL behavior', () => {
  assert.equal(resolveDatasourceUrl({
    NODE_ENV: 'test',
    TEST_DATABASE_URL: 'postgresql://test:test@localhost:5432/school',
    DATABASE_URL: 'postgresql://migration:migration@localhost:5432/school',
  }), 'postgresql://test:test@localhost:5432/school');
  assert.equal(resolveDatasourceUrl({
    NODE_ENV: 'development',
    DATABASE_URL: 'postgresql://local:local@localhost:5432/school',
  }), 'postgresql://local:local@localhost:5432/school');
});
