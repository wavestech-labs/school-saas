import { PrismaClient } from '@prisma/client';
import { getCurrentTenantScope, runWithTenantTransaction } from './tenant-scope.js';
import { resolveDatasourceUrl } from './runtime-database-url.js';

declare global {
  // eslint-disable-next-line no-var
  var __prisma: PrismaClient | undefined;
}

const datasourceUrl = resolveDatasourceUrl();

const basePrisma =
  global.__prisma ||
  new PrismaClient({
    // Integration tests use their explicit test URL; deployed runtime must use
    // the restricted app role. In production, never let Prisma fall back to
    // DATABASE_URL, which is reserved for schema migration work. The invalid
    // sentinel keeps the API alive so liveness works and readiness fails closed.
    ...(datasourceUrl ? { datasources: { db: { url: datasourceUrl } } } : {}),
    log: process.env.NODE_ENV === 'development' ? ['query', 'error', 'warn'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') {
  global.__prisma = basePrisma;
}

const TENANT_MODELS = new Set([
  'academicYear', 'attendanceRecord', 'auditLog', 'classSection', 'classSubject',
  'examAssessment', 'examTerm', 'feeHead', 'feeInvoiceItem', 'feeInvoice',
  'feePayment', 'feeStructure', 'guardian', 'notification', 'role', 'schoolCampus',
  'schoolClass', 'studentEnrollment', 'studentGuardian', 'studentMark',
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
export const prisma = new Proxy(basePrisma, {
  get(target, property, receiver) {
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

    const delegate = Reflect.get(target, property, receiver);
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
