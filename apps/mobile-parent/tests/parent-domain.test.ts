import test from 'node:test';
import assert from 'node:assert/strict';
import { getParentStudentPaths } from '../src/lib/parent-domain.js';

test('parent API paths are scoped to the selected child and encode path data', () => {
  assert.deepEqual(getParentStudentPaths('student/id'), {
    fees: '/v1/parent/children/student%2Fid/fees',
    attendance: '/v1/parent/children/student%2Fid/attendance',
    reportCard: '/v1/academics/students/student%2Fid/report-card',
  });
});
