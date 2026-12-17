import {
  FLIGHTS_INDEX_KEY,
  flightDataKey,
  isValidFlightId,
  jsonResponse,
  kvMissingResponse,
  type PagesContext,
  type StoredCloudFlightSummary,
} from '../_shared';

export async function onRequestGet(ctx: PagesContext<{ id: string }>): Promise<Response> {
  const kv = ctx.env.FLIGHT_LOG_KV;
  if (!kv) return kvMissingResponse();

  const id = ctx.params?.id;
  if (!isValidFlightId(id)) {
    return jsonResponse({ error: 'Invalid flight id' }, 400);
  }

  const rawJson = await kv.get(flightDataKey(id), 'text');
  if (!rawJson) {
    return jsonResponse({ error: 'Flight not found' }, 404);
  }

  return new Response(rawJson, {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

export async function onRequestDelete(ctx: PagesContext<{ id: string }>): Promise<Response> {
  const kv = ctx.env.FLIGHT_LOG_KV;
  if (!kv) return kvMissingResponse();

  const id = ctx.params?.id;
  if (!isValidFlightId(id)) {
    return jsonResponse({ error: 'Invalid flight id' }, 400);
  }

  await kv.delete(flightDataKey(id));
  const existingRaw = await kv.get<StoredCloudFlightSummary[]>(FLIGHTS_INDEX_KEY, 'json');
  if (Array.isArray(existingRaw)) {
    const filtered = existingRaw.filter((item) => item.id !== id);
    await kv.put(FLIGHTS_INDEX_KEY, JSON.stringify(filtered));
  }

  return jsonResponse({ ok: true });
}
