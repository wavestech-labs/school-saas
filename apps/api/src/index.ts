import type { IncomingMessage, ServerResponse } from 'node:http';
import { buildApp } from './application.js';

const appPromise = buildApp();

export default async function handler(request: IncomingMessage, response: ServerResponse) {
  const app = await appPromise;
  await app.ready();
  if (request.url?.startsWith('/api/')) request.url = request.url.slice(4);
  app.server.emit('request', request, response);
}
