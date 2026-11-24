import { FastifyInstance } from 'fastify';
import { prisma } from '@school-saas/db';
import { authenticateToken, requireSaasAdmin } from '../plugins/auth.js';

export async function adminRoutes(fastify: FastifyInstance) {
  // Enforce SaaS Admin authentication on all routes in this plugin
  fastify.addHook('preHandler', authenticateToken);
  fastify.addHook('preHandler', requireSaasAdmin);

  // GET /v1/admin/schools
  fastify.get('/schools', async (request, reply) => {
    const schools = await prisma.school.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        _count: {
          select: { students: true, memberships: true },
        },
      },
    });
    return reply.send({ schools });
  });

  // POST /v1/admin/schools
  fastify.post('/schools', async (request, reply) => {
    const body = request.body as {
      code: string;
      name: string;
      plan?: string;
      minAppVersion?: string;
    };

    if (!body.code || !body.name) {
      return reply.status(400).send({ error: 'VALIDATION_ERROR', message: 'code and name are required' });
    }

    const school = await prisma.school.create({
      data: {
        code: body.code.toLowerCase(),
        name: body.name,
        plan: body.plan || 'STANDARD',
        minAppVersion: body.minAppVersion || '1.0.0',
        status: 'ACTIVE',
      },
    });

    return reply.status(201).send({ school });
  });

  // PATCH /v1/admin/schools/:id/status
  fastify.patch('/schools/:id/status', async (request, reply) => {
    const { id } = request.params as { id: string };
    const { status } = request.body as { status: 'ACTIVE' | 'SUSPENDED' };

    if (!['ACTIVE', 'SUSPENDED'].includes(status)) {
      return reply.status(400).send({ error: 'INVALID_STATUS', message: 'Status must be ACTIVE or SUSPENDED' });
    }

    const school = await prisma.school.update({
      where: { id },
      data: { status },
    });

    return reply.send({ school });
  });

  // PATCH /v1/admin/schools/:id/version
  fastify.patch('/schools/:id/version', async (request, reply) => {
    const { id } = request.params as { id: string };
    const { minAppVersion } = request.body as { minAppVersion: string };

    if (!minAppVersion) {
      return reply.status(400).send({ error: 'MISSING_VERSION', message: 'minAppVersion is required' });
    }

    const school = await prisma.school.update({
      where: { id },
      data: { minAppVersion },
    });

    return reply.send({ school });
  });
}
