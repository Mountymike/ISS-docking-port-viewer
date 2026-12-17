import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  onRequestGet as getFlightById,
  onRequestDelete as deleteFlightById,
} from '../../functions/api/flights/[id]';
import {
  onRequestGet as listCloudFlights,
  onRequestPost as createCloudFlight,
} from '../../functions/api/flights';
import {
  onRequestGet as listCloudProfiles,
  onRequestPut as upsertCloudProfile,
} from '../../functions/api/profiles';
import type { Env, KVNamespace, PagesContext } from '../../functions/api/_shared';
import worker from '../../functions/worker';
import { DEFAULT_USER_SETTINGS } from '../config/userSettings';
import type { FlightRecording, FlightSample } from '../recording/FlightRecorder';
import { ProfileStore } from './ProfileStore';

function createMemoryKv(): KVNamespace {
  const store = new Map<string, string>();
  return {
    get: (async (key: string, type?: 'text' | 'json') => {
      const val = store.get(key) ?? null;
      if (val === null) return null;
      return type === 'json' ? JSON.parse(val) : val;
    }) as KVNamespace['get'],
    async put(key: string, value: string): Promise<void> {
      store.set(key, value);
    },
    async delete(key: string): Promise<void> {
      store.delete(key);
    },
  };
}

function makeSample(t: number, docked = false): FlightSample {
  return {
    t,
    pos: [0.25, -0.15, 30 - t],
    quat: [0, 0, 0, 1],
    vel: [0, 0, -0.4],
    dst: 30 - t,
    axial: 30 - t,
    cvel: 0.4,
    tofs: 0.2,
    tvel: 0.01,
    lateralDistM: 0.29,
    lateralOffsetX: 0.25,
    lateralOffsetY: -0.15,
    lateralVelocityX: 0,
    lateralVelocityY: 0,
    offAxisDeg: 0.6,
    yawErrDeg: 0.4,
    pitchErrDeg: -0.2,
    rollErrDeg: 0.1,
    maxAngRateDeg: 0.05,
    inCorridor: true,
    fuelTotalKg: 1190,
    isTranslating: false,
    isRotating: false,
    isDocked: docked,
    inputs: { tx: 0, ty: 0, tz: 1, pitch: 0, yaw: 0, roll: 0, precision: false },
  };
}

function makeRecording(): FlightRecording {
  return {
    startedAtIso: '2026-12-17T12:15:00.000Z',
    meta: { blockNr: 'FT3', callsign: 'Mickey', portId: 3, portLabel: '3 - Zvezda' },
    evaluation: {
      durationSec: 22.5,
      fuelUsedKg: 3.1,
      steeringInputCount: 4,
      steeringActiveSec: 2.0,
      corridorCompliancePct: 100,
      speedCompliancePct: 100,
      maxTofs: 0.25,
      finalLateralM: 0.03,
      finalCvelMps: 0.08,
      maxOffAxisUnder20Deg: 0.6,
      maxRollUnder20Deg: 0.1,
      maxAngRateUnder20Deg: 0.05,
      docked: true,
      crashed: false,
      score: 99,
      grade: 'EXCELLENT',
    },
    samples: [makeSample(0, false), makeSample(1, true)],
  };
}

function makeCtx<P = Record<string, string>>(
  url: string,
  kv: KVNamespace | undefined,
  init?: RequestInit,
  params: P = {} as P
): PagesContext<P> {
  return {
    request: new Request(url, init),
    env: kv ? { FLIGHT_LOG_KV: kv } : {},
    params,
  };
}

describe('Cloudflare Pages Functions & Cross-Device ProfileStore Sync', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns 503 when FLIGHT_LOG_KV is unbound', async () => {
    const res = await listCloudProfiles(makeCtx('https://app.test/api/profiles', undefined));
    expect(res.status).toBe(503);
  });

  it('stores/retrieves profiles, flights, and deletes cleanly in KV', async () => {
    const kv = createMemoryKv();

    // Put profile with newest-timestamp guard
    const newer = await upsertCloudProfile(
      makeCtx('https://app.test/api/profiles', kv, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'meike',
          name: 'Meike',
          avatarId: 'astro-cat',
          settings: { ...DEFAULT_USER_SETTINGS, timeWarp: 4 },
          updatedAtMs: 2000,
        }),
      })
    );
    expect(newer.status).toBe(200);

    const stale = await upsertCloudProfile(
      makeCtx('https://app.test/api/profiles', kv, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'meike',
          name: 'Meike',
          avatarId: 'astro-toast',
          settings: { ...DEFAULT_USER_SETTINGS, timeWarp: 1 },
          updatedAtMs: 1000,
        }),
      })
    );
    expect(stale.status).toBe(200);

    const listRes = await listCloudProfiles(makeCtx('https://app.test/api/profiles', kv));
    const listJson = (await listRes.json()) as { profiles: Array<{ avatarId: string }> };
    expect(listJson.profiles).toHaveLength(1);
    expect(listJson.profiles[0].avatarId).toBe('astro-cat');

    // Post + fetch + delete flight
    const postRes = await createCloudFlight(
      makeCtx('https://app.test/api/flights', kv, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'flight_abc_1',
          profileId: 'meike',
          startedAtIso: '2026-12-17T12:15:00.000Z',
          createdAtMs: 1700000000000,
          recording: makeRecording(),
        }),
      })
    );
    expect(postRes.status).toBe(201);

    const getRes = await getFlightById(
      makeCtx('https://app.test/api/flights/flight_abc_1', kv, undefined, { id: 'flight_abc_1' })
    );
    expect(getRes.status).toBe(200);
    const loadedRec = (await getRes.json()) as FlightRecording;
    expect(loadedRec.samples).toHaveLength(2);

    const delRes = await deleteFlightById(
      makeCtx('https://app.test/api/flights/flight_abc_1', kv, { method: 'DELETE' }, { id: 'flight_abc_1' })
    );
    expect(delRes.status).toBe(200);

    const afterFlightsRes = await listCloudFlights(makeCtx('https://app.test/api/flights', kv));
    const afterFlightsJson = (await afterFlightsRes.json()) as { flights: unknown[] };
    expect(afterFlightsJson.flights).toHaveLength(0);
  });

  it('syncs profiles, settings, combined flight history, and full replays between two browsers', async () => {
    const kv = createMemoryKv();

    vi.stubGlobal('fetch', async (input: string | URL, init?: RequestInit): Promise<Response> => {
      const url = typeof input === 'string' ? input : input.toString();
      const parsed = new URL(url);
      const method = (init?.method ?? 'GET').toUpperCase();

      if (parsed.pathname === '/api/profiles') {
        return method === 'PUT'
          ? upsertCloudProfile(makeCtx(url, kv, init))
          : listCloudProfiles(makeCtx(url, kv, init));
      }
      if (parsed.pathname === '/api/flights') {
        return method === 'POST'
          ? createCloudFlight(makeCtx(url, kv, init))
          : listCloudFlights(makeCtx(url, kv, init));
      }
      const match = parsed.pathname.match(/^\/api\/flights\/([^/]+)$/);
      if (match) {
        const id = decodeURIComponent(match[1]);
        return method === 'DELETE'
          ? deleteFlightById(makeCtx(url, kv, init, { id }))
          : getFlightById(makeCtx(url, kv, init, { id }));
      }
      return new Response('Not found', { status: 404 });
    });

    // Browser A (Computer 1)
    const browserA = new ProfileStore({ apiBaseUrl: 'https://iss-sim.pages.dev/api/' });
    await browserA.init();
    expect(browserA.isCloudEnabled()).toBe(true);

    await browserA.updateProfile('mickey', {
      avatarId: 'astro-cheese',
      settings: { ...DEFAULT_USER_SETTINGS, invertMfdRotation: true, timeWarp: 2 },
    });
    const saved = await browserA.saveFlight('mickey', makeRecording());
    expect(saved.synced).toBe(true);

    // Browser B (Fresh empty computer 2)
    const browserB = new ProfileStore({ apiBaseUrl: 'https://iss-sim.pages.dev/api/' });
    await browserB.init();
    expect(browserB.isCloudEnabled()).toBe(true);

    // Settings & avatar synced
    expect(browserB.getProfile('mickey').avatarId).toBe('astro-cheese');
    expect(browserB.getProfile('mickey').settings.invertMfdRotation).toBe(true);
    expect(browserB.getProfile('mickey').settings.timeWarp).toBe(2);

    // Combined flight history + full replay synced without any export/import
    const historyB = await browserB.listFlights('all');
    expect(historyB).toHaveLength(1);
    expect(historyB[0].id).toBe(saved.id);
    expect(historyB[0].source).toBe('cloud');

    const replayB = await browserB.loadFlightRecording(historyB[0]);
    expect(replayB).not.toBeNull();
    expect(replayB!.samples).toHaveLength(2);
    expect(replayB!.samples[0].inputs?.tz).toBe(1);
  });

  it('routes /api/* and delegates static asset requests through worker.fetch', async () => {
    const kv = createMemoryKv();
    const assetFetch = vi.fn(async () => new Response('<html>ok</html>', { status: 200 }));
    const env: Env = {
      FLIGHT_LOG_KV: kv,
      ASSETS: { fetch: assetFetch },
    };

    const putRes = await worker.fetch(
      new Request('https://iss-sim.workers.dev/api/profiles', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'ruben',
          name: 'Ruben',
          avatarId: 'astro-noodle',
          settings: { ...DEFAULT_USER_SETTINGS, timeWarp: 4 },
          updatedAtMs: 5000,
        }),
      }),
      env
    );
    expect(putRes.status).toBe(200);

    const getRes = await worker.fetch(new Request('https://iss-sim.workers.dev/api/profiles'), env);
    expect(getRes.status).toBe(200);
    const profilesBody = (await getRes.json()) as { profiles: Array<{ id: string; avatarId: string }> };
    expect(profilesBody.profiles[0]).toMatchObject({ id: 'ruben', avatarId: 'astro-noodle' });

    const methodNotAllowed = await worker.fetch(
      new Request('https://iss-sim.workers.dev/api/profiles', { method: 'DELETE' }),
      env
    );
    expect(methodNotAllowed.status).toBe(405);

    const staticRes = await worker.fetch(new Request('https://iss-sim.workers.dev/index.html'), env);
    expect(staticRes.status).toBe(200);
    expect(assetFetch).toHaveBeenCalledTimes(1);
  });
});
