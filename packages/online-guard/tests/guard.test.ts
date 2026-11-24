import test from 'node:test';
import assert from 'node:assert/strict';
import { createZeroCacheQueryClient, OnlineGuardManager } from '../src/index.js';

test('Online Guard & Zero-Cache Tests', async (t) => {
  await t.test('createZeroCacheQueryClient enforces gcTime 0 and staleTime 0', () => {
    const client = createZeroCacheQueryClient();
    const defaults = client.getDefaultOptions();

    assert.equal(defaults.queries?.gcTime, 0, 'gcTime must be 0 for zero-disk caching');
    assert.equal(defaults.queries?.staleTime, 0, 'staleTime must be 0 for always fresh fetches');
    assert.equal(defaults.queries?.refetchOnWindowFocus, true);
    assert.equal(defaults.queries?.refetchOnReconnect, true);
    assert.equal(defaults.mutations?.gcTime, 0);
  });

  await t.test('OnlineGuardManager starts LOCKED and transitions on unlock', () => {
    const guard = new OnlineGuardManager();
    assert.equal(guard.getState().status, 'LOCKED');

    guard.unlock();
    assert.equal(guard.getState().status, 'VERIFIED');
    assert.equal(guard.getState().reason, null);
    assert.ok(guard.getState().lastVerifiedAt);
  });

  await t.test('OnlineGuardManager purges in-memory data on lock', () => {
    let purged = false;
    const guard = new OnlineGuardManager({
      onPurgeMemory: () => {
        purged = true;
      },
    });

    guard.unlock();
    assert.equal(guard.getState().status, 'VERIFIED');

    guard.lock('Network connection lost');
    assert.equal(guard.getState().status, 'LOCKED');
    assert.equal(guard.getState().reason, 'Network connection lost');
    assert.equal(purged, true, 'Purge memory callback must be invoked on lock');
  });

  await t.test('OnlineGuardManager verifyNow handles success and network errors', async () => {
    let mockResult = true;
    const guard = new OnlineGuardManager({
      verifySessionFn: async () => {
        if (!mockResult) throw new Error('Network timeout');
        return true;
      },
    });

    const success = await guard.verifyNow();
    assert.equal(success, true);
    assert.equal(guard.getState().status, 'VERIFIED');

    mockResult = false;
    const failure = await guard.verifyNow();
    assert.equal(failure, false);
    assert.equal(guard.getState().status, 'LOCKED');
  });
});
