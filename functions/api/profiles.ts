import {
  PROFILES_KEY,
  isValidProfileId,
  jsonResponse,
  kvMissingResponse,
  type PagesContext,
  type StoredCloudProfile,
} from './_shared';

export async function onRequestGet(ctx: PagesContext): Promise<Response> {
  const kv = ctx.env.FLIGHT_LOG_KV;
  if (!kv) return kvMissingResponse();

  const raw = await kv.get<StoredCloudProfile[]>(PROFILES_KEY, 'json');
  const profiles = Array.isArray(raw) ? raw : [];
  return jsonResponse({ profiles });
}

export async function onRequestPut(ctx: PagesContext): Promise<Response> {
  const kv = ctx.env.FLIGHT_LOG_KV;
  if (!kv) return kvMissingResponse();

  let body: unknown;
  try {
    body = await ctx.request.json();
  } catch {
    return jsonResponse({ error: 'Invalid JSON body' }, 400);
  }

  if (typeof body !== 'object' || body === null) {
    return jsonResponse({ error: 'Invalid profile payload' }, 400);
  }

  const obj = body as Record<string, unknown>;
  if (!isValidProfileId(obj.id)) {
    return jsonResponse({ error: 'Invalid profile id' }, 400);
  }
  if (
    typeof obj.avatarId !== 'string' ||
    !obj.avatarId.trim() ||
    typeof obj.settings !== 'object' ||
    obj.settings === null
  ) {
    return jsonResponse({ error: 'Missing avatarId or settings' }, 400);
  }

  const incoming: StoredCloudProfile = {
    id: obj.id,
    name: typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : obj.id,
    avatarId: obj.avatarId.trim(),
    settings: obj.settings as Record<string, unknown>,
    updatedAtMs:
      typeof obj.updatedAtMs === 'number' && Number.isFinite(obj.updatedAtMs)
        ? obj.updatedAtMs
        : Date.now(),
  };

  const existingRaw = await kv.get<StoredCloudProfile[]>(PROFILES_KEY, 'json');
  const existing = Array.isArray(existingRaw) ? [...existingRaw] : [];
  const idx = existing.findIndex((p) => p.id === incoming.id);
  let saved = incoming;

  if (idx >= 0) {
    if ((existing[idx].updatedAtMs ?? 0) > incoming.updatedAtMs) {
      saved = existing[idx];
    } else {
      existing[idx] = incoming;
    }
  } else {
    existing.push(incoming);
  }

  await kv.put(PROFILES_KEY, JSON.stringify(existing));
  return jsonResponse({ ok: true, profile: saved });
}
