import { URL } from 'node:url';

const problems: string[] = [];
const required = (name: string) => {
  const value = process.env[name]?.trim();
  if (!value) problems.push(`${name} is required.`);
  return value || '';
};

if (process.env.NODE_ENV !== 'production') problems.push('Set NODE_ENV=production before running this release gate.');

const jwtSecret = required('JWT_SECRET');
if (jwtSecret.length < 32 || /change.?me|fallback|example|test.?secret|default|replace|local|development/i.test(jwtSecret)) {
  problems.push('JWT_SECRET must be a unique secret with at least 32 characters.');
}

const schemaDatabase = required('DATABASE_URL');
const appDatabase = required('APP_DATABASE_URL');
const migratorDatabase = required('MIGRATOR_DATABASE_URL');
let appDbName = '';
let migratorDbName = '';
try {
  const schemaUrl = new URL(schemaDatabase);
  if (decodeURIComponent(schemaUrl.username) !== 'saas_migrator') problems.push('DATABASE_URL must use the saas_migrator role for schema operations.');
  if (decodeURIComponent(schemaUrl.password).length < 24 || /password|secret|postgres/i.test(decodeURIComponent(schemaUrl.password))) problems.push('DATABASE_URL must use a unique database password (at least 24 characters).');
  appDbName = schemaUrl.pathname;
} catch { problems.push('DATABASE_URL must be a valid PostgreSQL URL.'); }
try {
  const appUrl = new URL(appDatabase);
  if (decodeURIComponent(appUrl.username) !== 'saas_app') problems.push('APP_DATABASE_URL must use the restricted saas_app database role.');
  if (decodeURIComponent(appUrl.password).length < 24 || /password|secret|postgres/i.test(decodeURIComponent(appUrl.password))) problems.push('APP_DATABASE_URL must use a unique database password (at least 24 characters).');
  if (appDbName && appUrl.pathname !== appDbName) problems.push('APP_DATABASE_URL and DATABASE_URL must target the same database.');
} catch { problems.push('APP_DATABASE_URL must be a valid PostgreSQL URL.'); }
try {
  const migratorUrl = new URL(migratorDatabase);
  if (decodeURIComponent(migratorUrl.username) !== 'saas_migrator') problems.push('MIGRATOR_DATABASE_URL must use the saas_migrator role.');
  if (decodeURIComponent(migratorUrl.password).length < 24 || /password|secret|postgres/i.test(decodeURIComponent(migratorUrl.password))) problems.push('MIGRATOR_DATABASE_URL must use a unique database password (at least 24 characters).');
  if (appDbName && migratorUrl.pathname !== appDbName) problems.push('MIGRATOR_DATABASE_URL and DATABASE_URL must target the same database.');
} catch { problems.push('MIGRATOR_DATABASE_URL must be a valid PostgreSQL URL.'); }

const webOrigins = required('CORS_ORIGINS').split(',').map((origin) => origin.trim()).filter(Boolean);
if (webOrigins.length === 0) problems.push('CORS_ORIGINS must contain at least one web origin.');
for (const origin of webOrigins) {
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'https:' || parsed.pathname !== '/' || parsed.search || parsed.hash || /localhost|127\.0\.0\.1|0\.0\.0\.0/i.test(parsed.hostname)) {
      problems.push(`CORS origin must be a production HTTPS origin: ${origin}`);
    }
  } catch { problems.push(`Invalid CORS origin: ${origin}`); }
}

const smtpHost = required('SMTP_HOST');
const smtpUser = required('SMTP_USER');
const smtpPass = required('SMTP_PASS');
const smtpPort = Number(required('SMTP_PORT'));
if (!smtpHost || !smtpUser || !smtpPass || ![465, 587].includes(smtpPort)) {
  problems.push('SMTP_HOST, SMTP_USER, SMTP_PASS, and SMTP_PORT (465 or 587) are required for account recovery.');
}
if (required('BACKUP_PASSPHRASE').length < 20) problems.push('BACKUP_PASSPHRASE must contain at least 20 characters.');

const apiUrl = required('NEXT_PUBLIC_API_URL');
if (apiUrl === '/api') {
  // Same-origin API calls inherit the page's HTTPS origin in the web deployment.
} else {
  try { if (new URL(apiUrl).protocol !== 'https:') problems.push('NEXT_PUBLIC_API_URL must use HTTPS in production.'); }
  catch { problems.push('NEXT_PUBLIC_API_URL must be /api or a valid HTTPS URL.'); }
}
for (const name of ['VITE_API_URL', 'EXPO_PUBLIC_API_URL', 'WEB_APP_URL']) {
  const value = required(name);
  try { if (new URL(value).protocol !== 'https:') problems.push(`${name} must use HTTPS in production.`); }
  catch { problems.push(`${name} must be a valid HTTPS URL.`); }
}

if (problems.length > 0) {
  process.stderr.write(`Production configuration is incomplete (${problems.length} issue(s)):\n${problems.map((problem) => `- ${problem}`).join('\n')}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write('Production configuration checks passed. Secret values were not displayed.\n');
}
