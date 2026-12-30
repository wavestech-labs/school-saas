export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type BuildApp = typeof import('@school-saas/api')['buildApp'];
let appPromise: ReturnType<BuildApp> | undefined;

function getApp() {
  appPromise ??= import('@school-saas/api').then(({ buildApp }) => buildApp());
  return appPromise;
}

async function forwardToExternalOrigin(request: Request, incoming: URL, origin: URL): Promise<Response> {
  const target = new URL(`${incoming.pathname}${incoming.search}`, origin);
  const headers = new Headers(request.headers);
  headers.delete('host');
  return fetch(new Request(target, {
    method: request.method,
    headers,
    body: ['GET', 'HEAD'].includes(request.method) ? undefined : request.body,
    redirect: 'manual',
  }));
}

async function forward(request: Request): Promise<Response> {
  const incoming = new URL(request.url);
  const path = incoming.pathname.replace(/^\/api(?=\/|$)/, '') || '/';

  // Liveness belongs to this web process and must remain available when the
  // API/DB is still starting or its production configuration is incomplete.
  if (path === '/health/live') {
    if (!['GET', 'HEAD'].includes(request.method)) {
      return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
    }
    return new Response(
      request.method === 'HEAD' ? null : JSON.stringify({ status: 'ok', timestamp: new Date().toISOString() }),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
      },
    );
  }

  // If API_ORIGIN is configured (e.g. Cloudflare Workers web proxy -> API Worker),
  // forward over HTTPS. Otherwise (e.g. Vercel same-site Node.js serverless),
  // execute Fastify directly in-process with zero extra network hop.
  const configuredApiOrigin = process.env.API_ORIGIN?.trim();
  if (configuredApiOrigin) {
    let origin: URL | undefined;
    try {
      origin = new URL(configuredApiOrigin);
    } catch {
      origin = undefined;
    }
    if (!origin || origin.protocol !== 'https:') {
      const readiness = path === '/health/ready';
      return new Response(
        JSON.stringify(readiness
          ? { status: 'not_ready', checks: { application: 'unavailable' } }
          : { error: 'API_UNAVAILABLE', message: 'The WavesEdu API address is not configured.' }),
        {
          status: 503,
          headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
        },
      );
    }
    return forwardToExternalOrigin(request, incoming, origin);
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
      if (Array.isArray(value)) {
        for (const item of value) headers.append(name, item);
      } else if (value !== undefined) {
        headers.set(name, String(value));
      }
    }

    return new Response(request.method === 'HEAD' ? null : result.body, {
      status: result.statusCode,
      headers,
    });
  } catch (error) {
    console.error('WavesEdu API handler error', error instanceof Error ? error.name : 'UnknownError');
    if (!isReadinessProbe) {
      return new Response(
        JSON.stringify({ error: 'SERVICE_UNAVAILABLE', message: 'The WavesEdu service is temporarily unavailable.' }),
        {
          status: 503,
          headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
        },
      );
    }
    return new Response(
      JSON.stringify({ status: 'not_ready', checks: { application: 'unavailable' } }),
      {
        status: 503,
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
      },
    );
  }
}

export const GET = forward;
export const HEAD = forward;
export const POST = forward;
export const PUT = forward;
export const PATCH = forward;
export const DELETE = forward;
export const OPTIONS = forward;
