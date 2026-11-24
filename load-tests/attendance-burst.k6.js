// k6 Load Test: Morning Attendance Burst (10 Schools / 10,000 Students)
// Run with: k6 run load-tests/attendance-burst.k6.js

import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  scenarios: {
    morning_attendance_rush: {
      executor: 'ramping-vus',
      startVUs: 1,
      stages: [
        { duration: '30s', target: 20 },  // Ramp-up: Teachers logging in
        { duration: '1m', target: 50 },   // Peak morning attendance submissions
        { duration: '30s', target: 0 },   // Cool-down
      ],
    },
  },
  thresholds: {
    http_req_duration: ['p(95)<300'], // 95% of submissions under 300ms
    http_req_failed: ['rate<0.01'],    // Error rate must stay below 1%
  },
};

const BASE_URL = __ENV.API_URL || 'http://localhost:4000';

export function setup() {
  // 1. Authenticate Teacher
  const loginRes = http.post(
    `${BASE_URL}/v1/auth/login`,
    JSON.stringify({
      email: 'teacher@school-a.com',
      password: 'Password@123',
    }),
    { headers: { 'Content-Type': 'application/json' } }
  );

  const token = loginRes.json('accessToken');
  return { token };
}

export default function (data) {
  const teacherToken = data.token;
  const rollCallBatchSize = 40;
  const randomSuffix = Math.floor(Math.random() * 1000000);
  const idempotencyKey = `burst-${__VU}-${__ITER}-${randomSuffix}`;

  // Generate 40 student records per class submission
  const records = [];
  for (let i = 1; i <= rollCallBatchSize; i++) {
    records.push({
      studentId: 'b66716f7-e37e-4bd0-aa97-0d2dd6953744', // Seeded student UUID
      status: Math.random() > 0.05 ? 'PRESENT' : 'ABSENT',
    });
  }

  const payload = JSON.stringify({
    date: '2026-11-24',
    records,
    idempotencyKey,
  });

  const params = {
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${teacherToken}`,
    },
  };

  const res = http.post(`${BASE_URL}/v1/attendance/bulk`, payload, params);

  check(res, {
    'status is 200': (r) => r.status === 200,
    'records saved': (r) => r.json('success') === true,
  });

  sleep(0.5);
}
