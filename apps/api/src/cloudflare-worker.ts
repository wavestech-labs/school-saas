import { buildApp } from './application.js';
import { createRuntimeDatabaseClient, withRuntimeDatabase } from '@school-saas/db';
import { handleAsNodeRequest } from 'cloudflare:node';

type HyperdriveBinding = { connectionString?: string };
type CloudflareEnv = { HYPERDRIVE?: HyperdriveBinding };

// This module is the Worker entrypoint, so Fastify compiles its route graph in
// Cloudflare's startup phase, where the startup-only eval compatibility flag applies.
const appPromise = buildApp();
let listenPromise: Promise<void> | undefined;

async function forward(request: Request, env: CloudflareEnv): Promise<Response> {
  const incoming = new URL(request.url);
  const path = incoming.pathname.replace(/^\/api(?=\/|$)/, '') || '/';
  if (path === '/health/live') {
    if (!['GET', 'HEAD'].includes(request.method)) {
      return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
    }
    return new Response(request.method === 'HEAD' ? null : JSON.stringify({ status: 'ok', timestamp: new Date().toISOString() }), {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }

  const connectionString = env.HYPERDRIVE?.connectionString;
  if (!connectionString) throw new Error('Cloudflare Hyperdrive binding is not configured.');
  const app = await appPromise;
  incoming.pathname = path;
  const headers = new Headers(request.headers);
  headers.delete('host');
  const bridgedRequest = new Request(incoming, {
    method: request.method,
    headers,
    body: ['GET', 'HEAD'].includes(request.method) ? undefined : await request.arrayBuffer(),
  });
  const runtimePrisma = createRuntimeDatabaseClient(connectionString);
  return withRuntimeDatabase(runtimePrisma, async () => {
    listenPromise ??= app.listen({ port: 3000 }).then(() => undefined);
    await listenPromise;
    return handleAsNodeRequest(3000, bridgedRequest);
  });
}

export default {
  async fetch(request: Request, env: CloudflareEnv): Promise<Response> {
    try {
      return await forward(request, env);
    } catch (error) {
      console.error('WavesEdu API request failed', error instanceof Error ? error.message : 'Unknown error');
      return new Response(JSON.stringify({ error: 'SERVICE_UNAVAILABLE', message: 'The WavesEdu service is temporarily unavailable.' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
      });
    }
  },
};
