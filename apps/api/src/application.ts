import Fastify, { FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import rateLimit from '@fastify/rate-limit';
import { isRuntimeDatabaseConfigured, prisma, runWithTenantRequestScope } from '@school-saas/db';
import dotenv from 'dotenv';
import { authRoutes } from './routes/auth.js';
import { sessionRoutes } from './routes/session.js';
import { adminRoutes } from './routes/admin.js';
import { attendanceRoutes } from './routes/attendance.js';
import { parentRoutes } from './routes/parent.js';
import { academicRoutes } from './routes/academics.js';
import { schoolRoutes } from './routes/school.js';
import { profileRoutes } from './routes/profile.js';
import { communityRoutes } from './routes/community.js';

dotenv.config();

// Enable clean JSON serialization for BigInt values across all routes
// eslint-disable-next-line @typescript-eslint/no-explicit-any
(BigInt.prototype as any).toJSON = function () {
  return this.toString();
};

export async function buildApp(app = Fastify({
  logger: process.env.NODE_ENV === 'test' || process.env.WAVESEDU_RUNTIME === 'cloudflare-workers'
    ? false
    : { redact: ['req.headers.authorization', 'req.headers.cookie'] },
  // Fastify's router compiles route matchers while the Worker starts. Cloudflare
  // permits that compilation only during startup and disallows timer setup there.
  // The configured production plugins are static and awaited by buildApp below.
  pluginTimeout: process.env.WAVESEDU_RUNTIME === 'cloudflare-workers' ? 0 : 10_000,
})): Promise<FastifyInstance> {
  const isProduction = process.env.NODE_ENV === 'production';
  const jwtSecret = process.env.JWT_SECRET || (isProduction ? '' : 'local_test_jwt_secret_change_before_production_32chars');
  if (jwtSecret.length < 32) {
    throw new Error('JWT_SECRET must contain at least 32 characters.');
  }

  const configuredOrigins = (process.env.CORS_ORIGINS || 'http://localhost:3000,http://127.0.0.1:3000,http://localhost:1420,http://127.0.0.1:1420')
    .split(',').map((origin) => origin.trim()).filter(Boolean);
  if (isProduction && !process.env.CORS_ORIGINS?.trim()) {
    throw new Error('CORS_ORIGINS must list allowed production web origins.');
  }
  const allowedOrigins = new Set(configuredOrigins);

  // Fastify's onRequest callback establishes a per-request async context. Auth
  // hooks then attach the verified tenant, which the Prisma client applies to
  // every protected-table query for the rest of this request only.
  app.addHook('onRequest', (_request, _reply, done) => {
    runWithTenantRequestScope(done);
  });

  // CORS
  app.register(cors, {
    origin: (origin, callback) => callback(null, !origin || allowedOrigins.has(origin)),
    credentials: true,
  });

  // Rate Limiting (100 req / min default)
  app.register(rateLimit, {
    max: 1000,
    timeWindow: '1 minute',
  });

  // JWT
  app.register(jwt, {
    secret: jwtSecret,
  });

  app.setErrorHandler((error, request, reply) => {
    const normalizedError = error instanceof Error ? error : new Error(String(error));
    const errorCode = typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : undefined;
    const candidateStatus = typeof error === 'object' && error !== null && 'statusCode' in error
      ? Number((error as { statusCode?: unknown }).statusCode)
      : 500;
    let statusCode = candidateStatus >= 400 && candidateStatus < 600 ? candidateStatus : 500;
    let errorType = statusCode >= 500 ? 'INTERNAL_SERVER_ERROR' : 'REQUEST_FAILED';
    let message = statusCode >= 500 ? 'An unexpected server error occurred.' : normalizedError.message;

    if (statusCode >= 500) {
      const lowerMessage = normalizedError.message.toLowerCase();
      if (
        errorCode === 'P1001'
        || errorCode === 'P1002'
        || errorCode === 'ENOTFOUND'
        || errorCode === 'ECONNREFUSED'
        || lowerMessage.includes("can't reach database server")
        || lowerMessage.includes('databasenotreachable')
      ) {
        statusCode = 503;
        errorType = 'DATABASE_UNAVAILABLE';
        message = 'The database is temporarily unreachable. Please try again shortly.';
      } else if (
        errorCode === '42501'
        || lowerMessage.includes('permission denied')
      ) {
        statusCode = 503;
        errorType = 'DATABASE_CONFIGURATION_ERROR';
        message = 'Database access is misconfigured on the server. Please contact support.';
      } else if (errorCode === '28P01' || lowerMessage.includes('password authentication failed')) {
        statusCode = 503;
        errorType = 'DATABASE_CONFIGURATION_ERROR';
        message = 'Database authentication failed on the server. Please contact support.';
      } else if (errorCode === 'P2021' || errorCode === 'P2022') {
        statusCode = 500;
        errorType = 'DATABASE_SCHEMA_ERROR';
        message = 'The database schema is out of sync with the application. Please contact support.';
      }
    }

    if (process.env.WAVESEDU_RUNTIME === 'cloudflare-workers') {
      console.error('WavesEdu API request failed', {
        errorName: normalizedError.name,
        errorCode,
        route: request.routeOptions.url,
        method: request.method,
        statusCode,
      });
    } else {
      request.log.error(
        { err: normalizedError, errorCode, route: request.routeOptions.url, method: request.method, statusCode },
        'Request failed',
      );
    }
    return reply.status(statusCode).send({
      error: errorType,
      message,
    });
  });

  // Liveness is intentionally independent of database and queue availability.
  app.get('/health', async () => {
    return { status: 'ok', timestamp: new Date().toISOString() };
  });
  app.get('/health/live', async () => ({ status: 'ok', timestamp: new Date().toISOString() }));
  app.get('/health/ready', async (request, reply) => {
    const checks = { database: 'ok' };
    const databaseUrlConfigured = isRuntimeDatabaseConfigured();
    try {
      if (!databaseUrlConfigured) throw new Error('Restricted app database URL is not configured.');
      await prisma.$queryRaw`SELECT 1`;
    } catch (error) {
      request.log.error({
        errorName: error instanceof Error ? error.name : 'UnknownError',
        errorCode: typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: unknown }).code)
          : undefined,
        databaseUrlConfigured,
      }, 'Database readiness check failed');
      checks.database = 'unavailable';
    }

    if (checks.database !== 'ok') {
      return reply.status(503).send({ status: 'not_ready', checks });
    }
    return reply.send({
      status: 'ready',
      product: 'WavesEdu',
      serverId: process.env.WAVESEDU_SERVER_ID || 'local-development',
      checks,
      timestamp: new Date().toISOString(),
    });
  });

  // Register Routes
  app.register(authRoutes, { prefix: '/v1/auth' });
  app.register(sessionRoutes, { prefix: '/v1/session' });
  app.register(adminRoutes, { prefix: '/v1/admin' });
  app.register(attendanceRoutes, { prefix: '/v1/attendance' });
  app.register(parentRoutes, { prefix: '/v1/parent' });
  app.register(academicRoutes, { prefix: '/v1/academics' });
  app.register(schoolRoutes, { prefix: '/v1/school' });
  app.register(communityRoutes, { prefix: '/v1/school' });
  app.register(profileRoutes, { prefix: '/v1/profile' });

  // Await the full registration graph once. Registering and awaiting every
  // plugin separately boots partial graphs, which stalls inside Workers.
  await app.ready();

  return app;
}
