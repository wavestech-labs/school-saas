import Fastify, { FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import rateLimit from '@fastify/rate-limit';
import dotenv from 'dotenv';
import { authRoutes } from './routes/auth.js';
import { sessionRoutes } from './routes/session.js';
import { adminRoutes } from './routes/admin.js';
import { attendanceRoutes } from './routes/attendance.js';
import { parentRoutes } from './routes/parent.js';
import { academicRoutes } from './routes/academics.js';
import { schoolRoutes } from './routes/school.js';
import { profileRoutes } from './routes/profile.js';
import { closeNotificationServices } from './services/notifications.js';

dotenv.config();

// Enable clean JSON serialization for BigInt values across all routes
// eslint-disable-next-line @typescript-eslint/no-explicit-any
(BigInt.prototype as any).toJSON = function () {
  return this.toString();
};

export async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({
    logger: process.env.NODE_ENV === 'test' ? false : true,
  });

  // CORS
  await app.register(cors, {
    origin: true,
    credentials: true,
  });

  // Rate Limiting (100 req / min default)
  await app.register(rateLimit, {
    max: 1000,
    timeWindow: '1 minute',
  });

  // JWT
  await app.register(jwt, {
    secret: process.env.JWT_SECRET || 'fallback_secret_key_change_in_production',
  });

  // Health check
  app.get('/health', async () => {
    return { status: 'ok', timestamp: new Date().toISOString() };
  });

  // Register Routes
  await app.register(authRoutes, { prefix: '/v1/auth' });
  await app.register(sessionRoutes, { prefix: '/v1/session' });
  await app.register(adminRoutes, { prefix: '/v1/admin' });
  await app.register(attendanceRoutes, { prefix: '/v1/attendance' });
  await app.register(parentRoutes, { prefix: '/v1/parent' });
  await app.register(academicRoutes, { prefix: '/v1/academics' });
  await app.register(schoolRoutes, { prefix: '/v1/school' });
  await app.register(profileRoutes, { prefix: '/v1/profile' });

  app.addHook('onClose', async () => {
    await closeNotificationServices();
  });

  return app;
}

async function start() {
  const app = await buildApp();
  const port = parseInt(process.env.PORT || '4000', 10);
  const host = process.env.HOST || '0.0.0.0';

  try {
    await app.listen({ port, host });
    console.log(`Server listening at http://${host}:${port}`);
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

if (process.argv[1] && process.argv[1].includes('server.ts')) {
  start();
}
