/** Used only to prevent Prisma from implicitly reading DATABASE_URL in production. */
export const MISSING_APP_DATABASE_URL =
  'postgresql://missing-app-runtime-url:missing@127.0.0.1:1/missing?connect_timeout=1';

export function resolveDatasourceUrl(env: NodeJS.ProcessEnv = process.env): string | undefined {
  if (env.NODE_ENV === 'test') {
    return env.TEST_DATABASE_URL || env.SEED_DATABASE_URL || env.DATABASE_URL;
  }

  if (env.NODE_ENV === 'production') {
    return env.APP_DATABASE_URL || MISSING_APP_DATABASE_URL;
  }

  return env.APP_DATABASE_URL || env.DATABASE_URL;
}
