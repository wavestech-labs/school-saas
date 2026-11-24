import { buildApp } from '../apps/api/src/server.js';
import { prisma } from '@school-saas/db';
import { closeNotificationServices } from '../apps/api/src/services/notifications.js';

interface LatencyStats {
  totalRequests: number;
  totalRecordsSaved: number;
  totalDurationMs: number;
  rps: number;
  recordsPerSec: number;
  minMs: number;
  maxMs: number;
  avgMs: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  errors: number;
}

async function runLoadBenchmark() {
  console.log('================================================================');
  console.log(' Starting Deep Load & Stress Benchmark (Morning Attendance Rush)');
  console.log('================================================================');

  await prisma.$connect();
  const app = await buildApp();
  await app.ready();

  const schoolA = await prisma.school.findUniqueOrThrow({ where: { code: 'school-a' } });

  // 1. Authenticate Teacher
  const loginRes = await app.inject({
    method: 'POST',
    url: '/v1/auth/login',
    payload: { email: 'teacher@school-a.com', password: 'Password@123', schoolId: schoolA.id },
  });

  const teacherToken = loginRes.json().accessToken;
  const students = await prisma.student.findMany({ where: { schoolId: schoolA.id } });
  const studentIds = students.map((s) => s.id);

  console.log(`[Setup] Teacher authenticated. Testing across ${studentIds.length} seeded student accounts.`);

  // Configuration
  const TOTAL_REQUESTS = 200;
  const CONCURRENCY = 20; // 20 concurrent virtual teachers
  const BATCH_SIZE = 10;   // 10 students per roll-call request -> 2,000 student attendance operations
  const latencies: number[] = [];
  let errorCount = 0;
  let successCount = 0;

  const startTime = Date.now();
  const baseDate = '2026-11-28';

  // Worker task
  let requestIndex = 0;
  async function worker(workerId: number) {
    while (true) {
      const currentReq = requestIndex++;
      if (currentReq >= TOTAL_REQUESTS) break;

      const records = studentIds.map((id) => ({
        studentId: id,
        status: Math.random() > 0.1 ? 'PRESENT' : 'ABSENT',
      }));

      const idempotencyKey = `bench-load-${workerId}-${currentReq}-${Date.now()}`;
      const reqStart = performance.now();

      try {
        const res = await app.inject({
          method: 'POST',
          url: '/v1/attendance/bulk',
          headers: {
            authorization: `Bearer ${teacherToken}`,
            'x-school-id': schoolA.id,
          },
          payload: {
            date: baseDate,
            records,
            idempotencyKey,
          },
        });

        const reqDuration = performance.now() - reqStart;
        latencies.push(reqDuration);

        if (res.statusCode === 200 && res.json().success) {
          successCount++;
        } else {
          errorCount++;
        }
      } catch (err) {
        errorCount++;
      }
    }
  }

  console.log(`[Execution] Firing ${TOTAL_REQUESTS} bulk batches with concurrency = ${CONCURRENCY}...`);
  const workers = Array.from({ length: CONCURRENCY }, (_, i) => worker(i));
  await Promise.all(workers);

  const totalDurationMs = Date.now() - startTime;
  latencies.sort((a, b) => a - b);

  const p50 = latencies[Math.floor(latencies.length * 0.5)];
  const p95 = latencies[Math.floor(latencies.length * 0.95)];
  const p99 = latencies[Math.floor(latencies.length * 0.99)];
  const sum = latencies.reduce((acc, v) => acc + v, 0);
  const avg = sum / latencies.length;
  const min = latencies[0];
  const max = latencies[latencies.length - 1];
  const rps = Math.round((TOTAL_REQUESTS / (totalDurationMs / 1000)) * 10) / 10;
  const recordsSaved = successCount * studentIds.length;
  const recordsPerSec = Math.round((recordsSaved / (totalDurationMs / 1000)) * 10) / 10;

  console.log('\n================================================================');
  console.log(' Stress & Load Benchmark Results:');
  console.log('================================================================');
  console.log(`  Total Batches Submitted : ${TOTAL_REQUESTS}`);
  console.log(`  Student Records Saved   : ${recordsSaved}`);
  console.log(`  Total Test Duration     : ${(totalDurationMs / 1000).toFixed(2)}s`);
  console.log(`  Throughput (Batches)    : ${rps} req/sec`);
  console.log(`  Throughput (Records)    : ${recordsPerSec} records/sec`);
  console.log(`  Latency Min             : ${min.toFixed(2)}ms`);
  console.log(`  Latency Avg             : ${avg.toFixed(2)}ms`);
  console.log(`  Latency p50 (Median)    : ${p50.toFixed(2)}ms`);
  console.log(`  Latency p95 (SLA)       : ${p95.toFixed(2)}ms`);
  console.log(`  Latency p99             : ${max.toFixed(2)}ms`);
  console.log(`  Error Count             : ${errorCount} (Error Rate: ${((errorCount / TOTAL_REQUESTS) * 100).toFixed(2)}%)`);
  console.log('================================================================');

  // Assertions against production SLAs
  if (p95 > 750) {
    throw new Error(`SLA BREACH: p95 latency ${p95.toFixed(2)}ms exceeded 750ms threshold!`);
  }
  if (errorCount > 0) {
    throw new Error(`ERROR BREACH: ${errorCount} requests failed during stress test!`);
  }

  console.log('ALL LOAD & STRESS SLA THRESHOLDS VERIFIED AND PASSED!\n');

  await closeNotificationServices();
  await app.close();
}

runLoadBenchmark().catch((err) => {
  console.error('Benchmark failed:', err);
  process.exit(1);
});
