import { jsonResponse, type Env, type PagesContext } from './api/_shared';
import { onRequestGet as getFlights, onRequestPost as postFlight } from './api/flights';
import { onRequestDelete as deleteFlightById, onRequestGet as getFlightById } from './api/flights/[id]';
import { onRequestGet as getProfiles, onRequestPut as putProfile } from './api/profiles';

function makeCtx<P = Record<string, string>>(
  request: Request,
  env: Env,
  params: P = {} as P
): PagesContext<P> {
  return { request, env, params };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method.toUpperCase();

    if (path === '/api/profiles') {
      if (method === 'GET') return getProfiles(makeCtx(request, env));
      if (method === 'PUT') return putProfile(makeCtx(request, env));
      return jsonResponse({ error: 'Method not allowed' }, 405);
    }

    if (path === '/api/flights') {
      if (method === 'GET') return getFlights(makeCtx(request, env));
      if (method === 'POST') return postFlight(makeCtx(request, env));
      return jsonResponse({ error: 'Method not allowed' }, 405);
    }

    const flightMatch = path.match(/^\/api\/flights\/([^/]+)$/);
    if (flightMatch) {
      const id = decodeURIComponent(flightMatch[1]);
      if (method === 'GET') return getFlightById(makeCtx(request, env, { id }));
      if (method === 'DELETE') return deleteFlightById(makeCtx(request, env, { id }));
      return jsonResponse({ error: 'Method not allowed' }, 405);
    }

    if (path.startsWith('/api/')) {
      return jsonResponse({ error: 'API route not found' }, 404);
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }
    return new Response('Not found', { status: 404 });
  },
};
