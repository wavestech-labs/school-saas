import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { hashPassword, verifyPassword } from '../src/lib/password.js';

test('hashPassword creates unique PBKDF2-SHA256 hashes that verify cleanly', async () => {
  const password = 'CorrectHorse!BatteryStaple9';
  const hashA = await hashPassword(password);
  const hashB = await hashPassword(password);

  assert.match(hashA, /^pbkdf2-sha256\$100000\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+$/);
  assert.notEqual(hashA, hashB, 'salts must be unique per hash');

  const ok = await verifyPassword(password, hashA);
  assert.deepEqual(ok, { valid: true, needsRehash: false });

  const bad = await verifyPassword('WrongPassword!1234', hashA);
  assert.deepEqual(bad, { valid: false, needsRehash: false });
});

test('verifyPassword supports legacy bcrypt hashes and flags needsRehash on success', async () => {
  const password = 'LegacyPassword!2026';
  const legacyHash = await bcrypt.hash(password, 10);

  const ok = await verifyPassword(password, legacyHash);
  assert.deepEqual(ok, { valid: true, needsRehash: true });

  const bad = await verifyPassword('WrongPassword!2026', legacyHash);
  assert.deepEqual(bad, { valid: false, needsRehash: false });
});

test('verifyPassword safely rejects malformed or tampered hashes', async () => {
  assert.deepEqual(await verifyPassword('Secret!123456', ''), { valid: false, needsRehash: false });
  assert.deepEqual(await verifyPassword('Secret!123456', 'plaintext'), { valid: false, needsRehash: false });
  assert.deepEqual(await verifyPassword('Secret!123456', 'pbkdf2-sha256$100$abc$def'), { valid: false, needsRehash: false });
  assert.deepEqual(await verifyPassword('Secret!123456', 'pbkdf2-sha256$999999999$abc$def'), { valid: false, needsRehash: false });
  assert.deepEqual(await verifyPassword('Secret!123456', 'pbkdf2-sha256$100000$onlythree'), { valid: false, needsRehash: false });

  const validHash = await hashPassword('Secret!123456');
  const parts = validHash.split('$');
  const tamperedChar = parts[3][0] === 'A' ? 'B' : 'A';
  parts[3] = tamperedChar + parts[3].slice(1);
  assert.deepEqual(await verifyPassword('Secret!123456', parts.join('$')), { valid: false, needsRehash: false });
});
