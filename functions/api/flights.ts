import {
  FLIGHTS_INDEX_KEY,
  MAX_STORED_FLIGHTS,
  flightDataKey,
  isValidFlightId,
  isValidProfileId,
  jsonResponse,
  kvMissingResponse,
  type PagesContext,
  type StoredCloudFlightSummary,
} from './_shared';

export async function onRequestGet(ctx: PagesContext): Promise<Response> {
  const kv = ctx.env.FLIGHT_LOG_KV;
  if (!kv) return kvMissingResponse();

  const raw = await kv.get<StoredCloudFlightSummary[]>(FLIGHTS_INDEX_KEY, 'json');
  const all = Array.isArray(raw) ? raw : [];

  const profileParam = new URL(ctx.request.url).searchParams.get('profile');
  const filtered =
    profileParam && isValidProfileId(profileParam)
      ? all.filter((f) => f.profileId === profileParam)
      : all;

  return jsonResponse({ flights: filtered });
}

export async function onRequestPost(ctx: PagesContext): Promise<Response> {
  const kv = ctx.env.FLIGHT_LOG_KV;
  if (!kv) return kvMissingResponse();

  let body: unknown;
  try {
    body = await ctx.request.json();
  } catch {
    return jsonResponse({ error: 'Invalid JSON body' }, 400);
  }

  if (typeof body !== 'object' || body === null) {
    return jsonResponse({ error: 'Invalid flight payload' }, 400);
  }

  const obj = body as Record<string, unknown>;
  if (!isValidFlightId(obj.id) || !isValidProfileId(obj.profileId)) {
    return jsonResponse({ error: 'Invalid flight id or profileId' }, 400);
  }

  const rec = obj.recording as Record<string, unknown> | undefined;
  if (
    typeof rec !== 'object' ||
    rec === null ||
    typeof rec.meta !== 'object' ||
    rec.meta === null ||
    typeof rec.evaluation !== 'object' ||
    rec.evaluation === null ||
    !Array.isArray(rec.samples)
  ) {
    return jsonResponse({ error: 'Invalid recording payload' }, 400);
  }

  const createdAtMs =
    typeof obj.createdAtMs === 'number' && Number.isFinite(obj.createdAtMs)
      ? obj.createdAtMs
      : Date.now();
  const startedAtIso =
    typeof obj.startedAtIso === 'string' && obj.startedAtIso
      ? obj.startedAtIso
      : new Date(createdAtMs).toISOString();

  await kv.put(flightDataKey(obj.id), JSON.stringify(rec));

  const summary: StoredCloudFlightSummary = {
    id: obj.id,
    profileId: obj.profileId,
    startedAtIso,
    createdAtMs,
    meta: rec.meta as Record<string, unknown>,
    evaluation: rec.evaluation as Record<string, unknown>,
    sampleCount: rec.samples.length,
    source: 'cloud',
  };

  const existingRaw = await kv.get<StoredCloudFlightSummary[]>(FLIGHTS_INDEX_KEY, 'json');
  const existing = Array.isArray(existingRaw)
    ? existingRaw.filter((item) => item.id !== summary.id)
    : [];
  const nextIndex = [summary, ...existing]
    .sort((a, b) => b.createdAtMs - a.createdAtMs)
    .slice(0, MAX_STORED_FLIGHTS);

  await kv.put(FLIGHTS_INDEX_KEY, JSON.stringify(nextIndex));
  return jsonResponse({ ok: true, summary }, 201);
}
