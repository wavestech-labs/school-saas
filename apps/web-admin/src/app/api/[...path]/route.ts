export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type BuildApp = typeof import('@school-saas/api')['buildApp'];
let appPromise: ReturnType<BuildApp> | undefined;

function getApp() {
  appPromise ??= import('@school-saas/api').then(({ buildApp }) => buildApp());
  return appPromise;
}

async function forward(request: Request): Promise<Response> {
  const app = await getApp();
  const incoming = new URL(request.url);
  const path = incoming.pathname.replace(/^\/api(?=\/|$)/, '') || '/';
  const hasBody = !['GET', 'HEAD'].includes(request.method);
  const payload = hasBody ? Buffer.from(await request.arrayBuffer()) : undefined;
  const result = await app.inject({
    method: request.method as 'GET' | 'HEAD' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'OPTIONS',
    url: `${path}${incoming.search}`,
    headers: Object.fromEntries(request.headers.entries()),
    payload,
  });

  const headers = new Headers();
  for (const [name, value] of Object.entries(result.headers)) {
    if (['connection', 'content-length', 'transfer-encoding'].includes(name.toLowerCase())) continue;
    if (Array.isArray(value)) for (const item of value) headers.append(name, item);
    else if (value !== undefined) headers.set(name, String(value));
  }

  return new Response(request.method === 'HEAD' ? null : result.body, {
    status: result.statusCode,
    headers,
  });
}

export const GET = forward;
export const HEAD = forward;
export const POST = forward;
export const PUT = forward;
export const PATCH = forward;
export const DELETE = forward;
export const OPTIONS = forward;
