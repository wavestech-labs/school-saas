export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type BuildApp = typeof import('@school-saas/api')['buildApp'];
let appPromise: ReturnType<BuildApp> | undefined;

function getApp() {
  appPromise ??= import('@school-saas/api').then(({ buildApp }) => buildApp());
  return appPromise;
}

async function forward(request: Request): Promise<Response> {
  const incoming = new URL(request.url);
  const path = incoming.pathname.replace(/^\/api(?=\/|$)/, '') || '/';

  // A liveness check must not need database credentials or a configured app.
  // Vercel uses it to tell whether this function can answer requests at all.
  if (path === '/health/live') {
    if (!['GET', 'HEAD'].includes(request.method)) {
      return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
    }
    return new Response(request.method === 'HEAD' ? null : JSON.stringify({ status: 'ok', timestamp: new Date().toISOString() }), {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }

  const hasBody = !['GET', 'HEAD'].includes(request.method);
  const payload = hasBody ? Buffer.from(await request.arrayBuffer()) : undefined;
  const isReadinessProbe = path === '/health/ready';
  try {
    const app = await getApp();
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
  } catch (error) {
    if (!isReadinessProbe) throw error;
    return new Response(JSON.stringify({ status: 'not_ready', checks: { application: 'unavailable' } }), {
      status: 503,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }
}

export const GET = forward;
export const HEAD = forward;
export const POST = forward;
export const PUT = forward;
export const PATCH = forward;
export const DELETE = forward;
export const OPTIONS = forward;
