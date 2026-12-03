import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAttendancePayload, nextAttendanceStatus, summarizeAttendance } from '../src/lib/attendance-domain.js';

test('attendance status cycles through the four supported states', () => {
  assert.equal(nextAttendanceStatus('PRESENT'), 'ABSENT');
  assert.equal(nextAttendanceStatus('ABSENT'), 'LATE');
  assert.equal(nextAttendanceStatus('LATE'), 'HALF_DAY');
  assert.equal(nextAttendanceStatus('HALF_DAY'), 'PRESENT');
});

test('attendance summary counts every state', () => {
  assert.deepEqual(summarizeAttendance({ a: 'PRESENT', b: 'PRESENT', c: 'ABSENT', d: 'LATE', e: 'HALF_DAY' }), {
    PRESENT: 2, ABSENT: 1, LATE: 1, HALF_DAY: 1,
  });
});

test('bulk attendance payload includes only active roster ids and defaults unset rows to present', () => {
  const payload = buildAttendancePayload([{ id: 'student-a' }, { id: 'student-b' }], '2026-11-30', { 'student-a': 'ABSENT' }, 'mobile-run-1');
  assert.deepEqual(payload, {
    date: '2026-11-30',
    records: [{ studentId: 'student-a', status: 'ABSENT' }, { studentId: 'student-b', status: 'PRESENT' }],
    idempotencyKey: 'mobile-run-1',
  });
});
