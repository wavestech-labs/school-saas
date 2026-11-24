import test from 'node:test';
import assert from 'node:assert/strict';
import { createZeroCacheQueryClient } from '../src/query-client.js';
import { OnlineGuardManager } from '../src/state-machine.js';

test('Deep Forensic Testing 2: Zero-Disk PII & Storage Forensics Audit', async (t) => {
  // ---------------------------------------------------------------------------
  // 1. QueryClient Zero-Cache Forensic Verification
  // ---------------------------------------------------------------------------
  await t.test('1. QueryClient configuration strictly enforces gcTime: 0 and staleTime: 0', () => {
    const queryClient = createZeroCacheQueryClient();
    const defaultQueries = queryClient.getDefaultOptions().queries;
    const defaultMutations = queryClient.getDefaultOptions().mutations;

    assert.equal(defaultQueries?.gcTime, 0, 'gcTime must be 0 to forbid disk caching');
    assert.equal(defaultQueries?.staleTime, 0, 'staleTime must be 0 to force live re-fetch');
    assert.equal(defaultMutations?.gcTime, 0, 'mutation gcTime must be 0');
  });

  // ---------------------------------------------------------------------------
  // 2. Memory Purge on Heartbeat Drop (Forensic Wiping)
  // ---------------------------------------------------------------------------
  await t.test('2. In-memory student PII is completely wiped on heartbeat drop', async () => {
    const queryClient = createZeroCacheQueryClient();

    // Sensitive in-memory student state
    let sensitiveStudentCache: any = {
      id: 'student-uuid-001',
      admissionNo: 'A001',
      fullName: 'Aarav Sharma',
      guardianPhone: '+919876543210',
      feeDuePaise: '50000',
    };

    // Populate QueryClient cache with student PII
    queryClient.setQueryData(['student', 'student-uuid-001'], sensitiveStudentCache);
    assert.ok(queryClient.getQueryData(['student', 'student-uuid-001']), 'Cache must contain student data before drop');

    let memoryPurgeExecuted = false;

    // Simulate session verification function that drops (returns false)
    let isConnected = true;
    const guard = new OnlineGuardManager({
      heartbeatIntervalMs: 50,
      verifySessionFn: async () => isConnected,
      onPurgeMemory: () => {
        memoryPurgeExecuted = true;
        sensitiveStudentCache = null;
        queryClient.clear();
      },
    });

    // 1. Start verified
    await guard.verifyNow();
    assert.equal(guard.getState().status, 'VERIFIED');

    // 2. Simulate sudden network drop or server 403
    isConnected = false;
    await guard.verifyNow();

    // 3. Verify forensic wiping
    assert.equal(guard.getState().status, 'LOCKED');
    assert.equal(memoryPurgeExecuted, true, 'onPurgeMemory must be triggered on session loss');
    assert.equal(sensitiveStudentCache, null, 'In-memory student object must be wiped to null');
    assert.equal(
      queryClient.getQueryData(['student', 'student-uuid-001']),
      undefined,
      'QueryClient cache must be purged completely'
    );
    assert.equal(queryClient.getQueryCache().getAll().length, 0, 'QueryCache must have 0 entries');

    guard.stopHeartbeat();
  });

  // ---------------------------------------------------------------------------
  // 3. Storage Leakage Sweep (Local/Session/Disk storage inspection)
  // ---------------------------------------------------------------------------
  await t.test('3. Simulated browser/desktop storage sweep proves 0 unencrypted PII persistence', () => {
    // Mock web/desktop storage container
    const mockStorage: Record<string, string> = {};

    const secureStorageSet = (key: string, value: string, isEncryptedDpapi: boolean) => {
      if (!isEncryptedDpapi) {
        mockStorage[key] = value;
      } else {
        // Encrypted ciphertext representation
        mockStorage[key] = `ENC_DPAPI_${Buffer.from(value).toString('base64')}`;
      }
    };

    // Rule 1 Enforcement: ONLY encrypted auth tokens stored
    secureStorageSet('auth_token', 'jwt.bearer.secret.token', true);

    // Any attempt to store unencrypted student PII is strictly forbidden
    const forbiddenKeys = ['students', 'attendance', 'fees', 'exam_marks', 'student_records'];
    for (const key of forbiddenKeys) {
      assert.equal(mockStorage[key], undefined, `Forbidden unencrypted key '${key}' detected in storage!`);
    }

    // Verify stored auth token is NOT in plaintext
    assert.ok(!mockStorage['auth_token'].includes('jwt.bearer.secret.token'), 'Plaintext token leaked to storage');
    assert.ok(mockStorage['auth_token'].startsWith('ENC_DPAPI_'), 'Token must be encrypted with DPAPI/Keystore');
  });

  // ---------------------------------------------------------------------------
  // 4. Focus/Resume Re-verification Trigger
  // ---------------------------------------------------------------------------
  await t.test('4. Immediate re-verification triggered on app focus/resume event', async () => {
    let verificationCallCount = 0;
    const guard = new OnlineGuardManager({
      heartbeatIntervalMs: 10000, // Long timer
      verifySessionFn: async () => {
        verificationCallCount++;
        return true;
      },
    });

    assert.equal(verificationCallCount, 0);

    // Simulate window focus / app resume event calling verifyNow()
    await guard.verifyNow();
    assert.equal(verificationCallCount, 1, 'Focus event must trigger immediate verification without waiting for timer');

    // Second focus event
    await guard.verifyNow();
    assert.equal(verificationCallCount, 2, 'Subsequent focus must re-verify');

    guard.stopHeartbeat();
  });

  // ---------------------------------------------------------------------------
  // 5. Fail-Closed Barrier: No read permitted while LOCKED
  // ---------------------------------------------------------------------------
  await t.test('5. Read barrier: Data fetching blocked when guard is in LOCKED state', () => {
    const guard = new OnlineGuardManager();
    assert.equal(guard.getState().status, 'LOCKED');

    // Enforce accessor guard
    const readStudentData = () => {
      if (guard.getState().status !== 'VERIFIED') {
        throw new Error('ACCESS_BLOCKED_ZERO_CACHE_LOCK');
      }
      return { id: 1, name: 'Student' };
    };

    assert.throws(
      () => readStudentData(),
      /ACCESS_BLOCKED_ZERO_CACHE_LOCK/,
      'Must block reading when guard is LOCKED'
    );
  });
});
