import { AsyncLocalStorage } from 'node:async_hooks';
import type { Prisma, PrismaClient } from '@prisma/client';

export type TenantScope = {
  schoolId?: string;
  transaction?: Prisma.TransactionClient;
  runtimePrisma?: PrismaClient;
};

const tenantScope = new AsyncLocalStorage<TenantScope>();

/** Attach the verified active school to the current asynchronous request. */
export function setCurrentTenantScope(schoolId: string) {
  if (!schoolId) return;
  const current = tenantScope.getStore();
  if (current) current.schoolId = schoolId;
  else tenantScope.enterWith({ schoolId });
}

/** Create a fresh async tenant scope for one Fastify request lifecycle. */
export function runWithTenantRequestScope(callback: () => void) {
  tenantScope.run({ runtimePrisma: tenantScope.getStore()?.runtimePrisma }, callback);
}

/** Bind a Worker-scoped Prisma client to one request lifecycle. */
export function runWithRuntimePrisma<T>(client: PrismaClient, callback: () => T): T {
  return tenantScope.run({ runtimePrisma: client }, callback);
}

export function getCurrentTenantScope() {
  return tenantScope.getStore();
}

export function runWithTenantTransaction<T>(
  scope: TenantScope,
  transaction: Prisma.TransactionClient,
  callback: () => T
): T {
  return tenantScope.run({ ...scope, transaction }, callback);
}
