import { PrismaClient, Prisma } from '@prisma/client';
import { prisma as defaultPrisma } from './client.js';

export type TenantPrismaClient = Omit<
  PrismaClient,
  '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'
>;

/**
 * Executes database operations within an isolated tenant context.
 * Uses transaction-local `set_config('app.current_school_id', schoolId, true)`
 * so connection pooling never leaks tenant state across queries.
 *
 * @param schoolId - UUID of the target school tenant
 * @param fn - Callback receiving the transaction client
 * @param client - Optional custom PrismaClient instance
 */
export async function withTenantContext<T>(
  schoolId: string,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
  client: PrismaClient = defaultPrisma
): Promise<T> {
  if (!schoolId) {
    throw new Error('Tenant context requires a non-empty schoolId');
  }

  return client.$transaction(async (tx) => {
    // Set transaction-local tenant context (third argument `true` scopes it strictly to the current transaction)
    await tx.$executeRaw`SELECT set_config('app.current_school_id', ${schoolId}, true)`;
    return fn(tx);
  });
}
