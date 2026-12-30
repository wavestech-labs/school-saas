const reservedSchoolRouteSlugs = new Set([
  'admin', 'api', 'app', 'auth', 'help', 'login', 'mail', 'school-saas',
  'school-saas-api', 'status', 'support', 'wavesedu', 'www',
]);

export function validateSchoolDomainSlug(value: string): 'INVALID' | 'RESERVED' | null {
  const slug = value.trim().toLowerCase();
  if (slug.length < 2 || slug.length > 63 || !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(slug)) return 'INVALID';
  if (slug[2] === '-' && slug[3] === '-') return 'INVALID';
  if (reservedSchoolRouteSlugs.has(slug)) return 'RESERVED';
  return null;
}

export function schoolRouteForSlug(slug: string): string {
  return `/school/${encodeURIComponent(slug.trim().toLowerCase())}`;
}

export function schoolDomainSuggestions(slug: string) {
  const safe = slug.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 54);
  return [...new Set([`${safe}-school`, `${safe}-edu`, `${safe}-india`, `${safe}1`, `${safe}2`])]
    .filter((item) => item.length >= 2 && item !== slug)
    .slice(0, 5);
}
