import { AsyncLocalStorage } from 'node:async_hooks';
import type { Prisma } from '@prisma/client';

export type TenantScope = {
  schoolId?: string;
  transaction?: Prisma.TransactionClient;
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
  tenantScope.run({}, callback);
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
