import { URL } from 'node:url';
import { isIP } from 'node:net';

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
function parseDatabaseUrl(name: string, value: string, expectedRole: string) {
  try {
    const parsed = new URL(value);
    if (!['postgres:', 'postgresql:'].includes(parsed.protocol)) {
      problems.push(`${name} must use PostgreSQL.`);
    }
    const username = decodeURIComponent(parsed.username);
    const roleMatches = username === expectedRole || new RegExp(`^${expectedRole}\\.[a-z0-9]{20}$`).test(username);
    if (!roleMatches) {
      problems.push(`${name} must use the ${expectedRole} role (with the Supabase project suffix when using its pooler).`);
    }
    const password = decodeURIComponent(parsed.password);
    if (password.length < 24 || /password|secret|postgres/i.test(password)) {
      problems.push(`${name} must use a unique database password (at least 24 characters).`);
    }
    if (!['require', 'verify-ca', 'verify-full'].includes(parsed.searchParams.get('sslmode')?.toLowerCase() || '')) {
      problems.push(`${name} must require TLS using sslmode=require, verify-ca, or verify-full.`);
    }
    return parsed;
  } catch {
    problems.push(`${name} must be a valid PostgreSQL URL.`);
    return null;
  }
}

const schemaUrl = parseDatabaseUrl('DATABASE_URL', schemaDatabase, 'saas_migrator');
const appUrl = parseDatabaseUrl('APP_DATABASE_URL', appDatabase, 'saas_app');
const migratorUrl = parseDatabaseUrl('MIGRATOR_DATABASE_URL', migratorDatabase, 'saas_migrator');
if (schemaUrl && appUrl && appUrl.pathname !== schemaUrl.pathname) {
  problems.push('APP_DATABASE_URL and DATABASE_URL must target the same database.');
}
if (schemaUrl && migratorUrl && migratorUrl.pathname !== schemaUrl.pathname) {
  problems.push('MIGRATOR_DATABASE_URL and DATABASE_URL must target the same database.');
}

const webOrigins = required('CORS_ORIGINS').split(',').map((origin) => origin.trim()).filter(Boolean);
if (webOrigins.length === 0) problems.push('CORS_ORIGINS must contain at least one web origin.');
for (const origin of webOrigins) {
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'https:' || isIP(parsed.hostname) || /(^|\.)localhost$|\.local$/i.test(parsed.hostname) || parsed.pathname !== '/' || parsed.search || parsed.hash) {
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

const webAppUrl = required('WEB_APP_URL');
let webOrigin = '';
try {
  const parsed = new URL(webAppUrl);
  if (parsed.protocol !== 'https:') problems.push('WEB_APP_URL must use HTTPS in production.');
  webOrigin = parsed.origin;
} catch { problems.push('WEB_APP_URL must be a valid HTTPS URL.'); }

const desktopAppUrl = required('VITE_APP_URL');
try {
  const parsed = new URL(desktopAppUrl);
  const hostname = parsed.hostname.replace(/^\[|\]$/g, '');
  if (
    parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.pathname !== '/' ||
    parsed.search || parsed.hash || isIP(hostname) || /(^|\.)localhost$|\.local$/i.test(hostname)
  ) {
    problems.push('VITE_APP_URL must be a bare public HTTPS origin for the school ERP website.');
  }
  if (webOrigin && parsed.origin !== webOrigin) {
    problems.push('VITE_APP_URL and WEB_APP_URL must use the same web application origin.');
  }
} catch { problems.push('VITE_APP_URL must be a valid HTTPS origin.'); }

for (const name of ['VITE_API_URL', 'EXPO_PUBLIC_API_URL']) {
  const value = process.env[name]?.trim();
  if (!value) continue; // These clients are optional and are not part of the first Windows/web release.
  try { if (new URL(value).protocol !== 'https:') problems.push(`${name} must use HTTPS in production when configured.`); }
  catch { problems.push(`${name} must be a valid HTTPS URL when configured.`); }
}

if (problems.length > 0) {
  process.stderr.write(`Production configuration is incomplete (${problems.length} issue(s)):\n${problems.map((problem) => `- ${problem}`).join('\n')}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write('Production configuration checks passed. Secret values were not displayed.\n');
}
