type DomainResult = { ok: true } | { ok: false; status: number; error: string; message: string };

const reservedSchoolDomainSlugs = new Set([
  'admin', 'api', 'app', 'auth', 'help', 'login', 'mail', 'school-saas',
  'school-saas-api', 'status', 'support', 'wavesedu', 'www',
]);

export function validateSchoolDomainSlug(value: string): 'INVALID' | 'RESERVED' | null {
  const slug = value.trim().toLowerCase();
  if (slug.length < 2 || slug.length > 63 || !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(slug)) return 'INVALID';
  if (slug[2] === '-' && slug[3] === '-') return 'INVALID';
  if (reservedSchoolDomainSlugs.has(slug)) return 'RESERVED';
  return null;
}

function config() {
  return {
    token: process.env.VERCEL_TOKEN,
    teamId: process.env.VERCEL_TEAM_ID,
    projectId: process.env.VERCEL_PROJECT_ID,
  };
}

function apiUrl(path: string, teamId: string) {
  const url = new URL(`https://api.vercel.com${path}`);
  url.searchParams.set('teamId', teamId);
  return url;
}

async function vercelFetch(url: URL, init?: RequestInit) {
  const { token } = config();
  if (!token) throw new Error('VERCEL_NOT_CONFIGURED');
  return fetch(url, {
    ...init,
    signal: AbortSignal.timeout(8000),
    headers: { Authorization: `Bearer ${token}`, ...(init?.headers || {}) },
  });
}

export async function checkVercelAlias(hostname: string): Promise<
  | { ok: true; available: boolean; error?: string; message?: string }
  | { ok: false; status: number; error: string; message: string }
> {
  // Keep integration tests hermetic: the test database assigns synthetic
  // domains and must never call the Waves Vercel account.
  if (process.env.NODE_ENV === 'test') return { ok: true, available: true };
  const { token, teamId, projectId } = config();
  if (!token || !teamId || !projectId) {
    return { ok: false, status: 503, error: 'DOMAIN_CHECK_NOT_CONFIGURED', message: 'School address checking is not configured yet. Add the Vercel project settings, then try again.' };
  }
  try {
    const aliasUrl = apiUrl(`/v4/aliases/${encodeURIComponent(hostname)}`, teamId);
    const response = await vercelFetch(aliasUrl);
    if (response.status === 404) return { ok: true, available: true };
    if (!response.ok) return { ok: false, status: 502, error: 'DOMAIN_CHECK_FAILED', message: 'Vercel could not check this address. Try again.' };
    const alias = await response.json() as { projectId?: string };
    return { ok: true, available: false, error: 'SCHOOL_ADDRESS_IN_USE', message: alias.projectId === projectId ? 'This address already points to this project. Choose another address or contact support.' : 'This address is already in use. Choose another address.' };
  } catch (error) {
    const notConfigured = error instanceof Error && error.message === 'VERCEL_NOT_CONFIGURED';
    return { ok: false, status: notConfigured ? 503 : 502, error: notConfigured ? 'DOMAIN_CHECK_NOT_CONFIGURED' : 'DOMAIN_CHECK_FAILED', message: notConfigured ? 'School address checking is not configured yet. Add the Vercel project settings, then try again.' : 'Vercel could not check this address. Try again.' };
  }
}

export async function attachSchoolDomain(hostname: string): Promise<DomainResult> {
  if (process.env.NODE_ENV === 'test') return { ok: true };
  const { token, teamId, projectId } = config();
  if (!token || !teamId || !projectId) {
    return { ok: false, status: 503, error: 'DOMAIN_SETUP_NOT_CONFIGURED', message: 'School address setup is not configured yet. Add the Vercel project settings before creating schools.' };
  }
  try {
    const url = apiUrl(`/v10/projects/${encodeURIComponent(projectId)}/domains`, teamId);
    const response = await vercelFetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: hostname }),
    });
    if (response.ok) return { ok: true };
    if (response.status === 409) return { ok: false, status: 409, error: 'SCHOOL_ADDRESS_IN_USE', message: 'Vercel says this address is already attached. Choose another address.' };
    const details = await response.json().catch(() => ({})) as { error?: { code?: string } };
    const inUse = response.status === 400 || response.status === 403 || response.status === 422;
    return { ok: false, status: inUse ? 409 : 502, error: inUse ? 'SCHOOL_ADDRESS_IN_USE' : 'DOMAIN_SETUP_FAILED', message: inUse ? 'This address is not available for this project. Choose another address.' : `Vercel could not attach this school address${details.error?.code ? ` (${details.error.code})` : ''}. Try again.` };
  } catch {
    return { ok: false, status: 502, error: 'DOMAIN_SETUP_FAILED', message: 'Could not connect to Vercel to set up this school address. Try again.' };
  }
}

export async function detachSchoolDomain(hostname: string) {
  if (process.env.NODE_ENV === 'test') return;
  const { teamId, projectId } = config();
  if (!teamId || !projectId) return;
  try {
    await vercelFetch(apiUrl(`/v9/projects/${encodeURIComponent(projectId)}/domains/${encodeURIComponent(hostname)}`, teamId), { method: 'DELETE' });
  } catch {
    // Best effort cleanup; the school domain can be detached from Vercel manually if needed.
  }
}

export function schoolDomainSuggestions(slug: string) {
  const safe = slug.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 54);
  return [...new Set([`${safe}-school`, `${safe}-edu`, `${safe}-india`, `${safe}1`, `${safe}2`])]
    .filter((item) => item.length >= 2 && item !== slug)
    .slice(0, 5)
    .map((item) => `${item}.vercel.app`);
}
