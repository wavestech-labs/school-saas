import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { getCurrentTenantScope, runWithRuntimePrisma, runWithTenantTransaction } from './tenant-scope.js';
import { resolveDatasourceUrl } from './runtime-database-url.js';

declare global {
  // eslint-disable-next-line no-var
  var __prisma: PrismaClient | undefined;
}

let basePrisma: PrismaClient | undefined = global.__prisma;
let runtimeBindingConfigured = false;

function createPrisma(connectionString: string, maxConnections = 20): PrismaClient {
  const pool = new Pool({ connectionString, max: maxConnections });
  return new PrismaClient({
    adapter: new PrismaPg(pool),
    log: process.env.NODE_ENV === 'development' ? ['query', 'error', 'warn'] : ['error'],
  });
}

function getBasePrisma(): PrismaClient {
  const requestPrisma = getCurrentTenantScope()?.runtimePrisma;
  if (requestPrisma) return requestPrisma;
  if (!basePrisma) {
    // Integration tests use their explicit test URL; deployed runtime must use
    // the restricted app role. Production Workers call configureRuntimeDatabase
    // with the Hyperdrive binding before the first database operation.
    const datasourceUrl = resolveDatasourceUrl();
    basePrisma = createPrisma(datasourceUrl || 'postgresql://missing-app-runtime-url:missing@127.0.0.1:1/missing?connect_timeout=1');
    if (process.env.NODE_ENV !== 'production') global.__prisma = basePrisma;
  }
  return basePrisma;
}

/** True when the local app URL or a runtime-provided Hyperdrive adapter is ready. */
export function isRuntimeDatabaseConfigured(): boolean {
  const datasourceUrl = resolveDatasourceUrl();
  return Boolean(
    getCurrentTenantScope()?.runtimePrisma
    || runtimeBindingConfigured
    || (datasourceUrl && datasourceUrl !== 'postgresql://missing-app-runtime-url:missing@127.0.0.1:1/missing?connect_timeout=1'),
  );
}

/** Create an isolated Prisma pool for one Cloudflare Worker request. */
export function createRuntimeDatabaseClient(connectionString: string): PrismaClient {
  if (!connectionString.startsWith('postgres://') && !connectionString.startsWith('postgresql://')) {
    throw new Error('A PostgreSQL connection string is required.');
  }
  return createPrisma(connectionString, 1);
}

/** Run an operation with a request-scoped Prisma client and always close its pool. */
export async function withRuntimeDatabase<T>(client: PrismaClient, callback: () => Promise<T>): Promise<T> {
  try {
    return await runWithRuntimePrisma(client, callback);
  } finally {
    await client.$disconnect();
  }
}

/** Configure the isolate's Prisma adapter from the Cloudflare Hyperdrive binding. */
export function configureRuntimeDatabase(connectionString: string) {
  if (!connectionString.startsWith('postgres://') && !connectionString.startsWith('postgresql://')) {
    throw new Error('A PostgreSQL connection string is required.');
  }
  if (basePrisma) {
    throw new Error('The runtime database was initialized before its Hyperdrive binding was configured.');
  }
  // Keep the Worker isolate's Hyperdrive pool deliberately small; the larger
  // default applies to local/node API servers and their concurrent school use.
  basePrisma = createPrisma(connectionString, 5);
  runtimeBindingConfigured = true;
}

const TENANT_MODELS = new Set([
  'academicYear', 'attendanceRecord', 'auditLog', 'classSection', 'classSubject',
  'examAssessment', 'examTerm', 'feeHead', 'feeInvoiceItem', 'feeInvoice',
  'feePayment', 'feeStructure', 'guardian', 'homework', 'notification', 'role', 'schoolCampus',
  'schoolClass', 'schoolNotice', 'studentEnrollment', 'studentGuardian', 'studentMark',
  'studentPromotion', 'student', 'subject', 'transferCertificate', 'userRole',
]);

async function setTransactionTenant(tx: any, schoolId: string) {
  await tx.$executeRaw`SELECT set_config('app.current_school_id', ${schoolId}, true)`;
}

/**
 * Tenant table delegates inherit the verified request school and set RLS context
 * in the same transaction as the query. Explicit withTenantContext calls remain
 * supported and reuse their transaction client directly.
 */
export const prisma = new Proxy({} as PrismaClient, {
  get(_proxyTarget, property) {
    const target = getBasePrisma();
    if (property === '$transaction') {
      return (async (arg: any, options?: any) => {
        const scope = getCurrentTenantScope();
        const schoolId = scope?.schoolId;
        if (process.env.NODE_ENV === 'test' || !scope || !schoolId || typeof arg !== 'function') {
          return (target.$transaction as any).call(target, arg, options);
        }
        return (target.$transaction as any).call(target, async (tx: any) => {
          await setTransactionTenant(tx, schoolId);
          return runWithTenantTransaction(scope, tx, () => arg(tx));
        }, options);
      }) as typeof target.$transaction;
    }

    const delegate = Reflect.get(target, property, target);
    if (typeof property !== 'string' || !TENANT_MODELS.has(property) || !delegate || typeof delegate !== 'object') {
      return typeof delegate === 'function' ? delegate.bind(target) : delegate;
    }

    return new Proxy(delegate, {
      get(delegateTarget, operation, delegateReceiver) {
        const method = Reflect.get(delegateTarget, operation, delegateReceiver);
        if (typeof method !== 'function') return method;
        return (...args: any[]) => {
          const scope = getCurrentTenantScope();
          const schoolId = scope?.schoolId;
          // Unit/integration fixtures use TEST_DATABASE_URL (a privileged test
          // role); production and local runtime requests use APP_DATABASE_URL.
          if (process.env.NODE_ENV === 'test' || !scope || !schoolId) {
            return Reflect.apply(method, delegateTarget, args);
          }

          if (scope.transaction) {
            const transactionDelegate = Reflect.get(scope.transaction, property as string);
            return Reflect.apply(Reflect.get(transactionDelegate, operation), transactionDelegate, args);
          }

          return (target.$transaction as any).call(target, async (tx: any) => {
            await setTransactionTenant(tx, schoolId);
            return runWithTenantTransaction(scope, tx, () => {
              const transactionDelegate = Reflect.get(tx, property as string);
              return Reflect.apply(Reflect.get(transactionDelegate, operation), transactionDelegate, args);
            });
          });
        };
      },
    });
  },
});

export * from '@prisma/client';
