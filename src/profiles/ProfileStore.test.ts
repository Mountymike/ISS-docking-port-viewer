import { describe, expect, it } from 'vitest';
import { DEFAULT_USER_SETTINGS } from '../config/userSettings';
import type { FlightRecording, FlightSample } from '../recording/FlightRecorder';
import { ASTRONAUT_AVATARS, getAvatarById } from './avatars';
import { ProfileStore } from './ProfileStore';

function makeSample(t: number, docked = false): FlightSample {
  return {
    t,
    pos: [0.5, -0.3, 40 - t * 0.5],
    quat: [0, 0, 0, 1],
    vel: [0, 0, -0.5],
    dst: 40 - t * 0.5,
    axial: 40 - t * 0.5,
    cvel: 0.5,
    tofs: 0.3,
    tvel: 0.01,
    lateralDistM: 0.58,
    lateralOffsetX: 0.5,
    lateralOffsetY: -0.3,
    lateralVelocityX: 0,
    lateralVelocityY: 0,
    offAxisDeg: 0.8,
    yawErrDeg: 0.5,
    pitchErrDeg: -0.4,
    rollErrDeg: 0.2,
    maxAngRateDeg: 0.1,
    inCorridor: true,
    fuelTotalKg: 1180,
    isTranslating: false,
    isRotating: false,
    isDocked: docked,
  };
}

function makeRecording(callsign: string, startedAtIso: string, score = 95): FlightRecording {
  return {
    startedAtIso,
    meta: { blockNr: 'FT2', callsign, portId: 3, portLabel: '3 - Zvezda' },
    evaluation: {
      durationSec: 15,
      fuelUsedKg: 2.5,
      steeringInputCount: 3,
      steeringActiveSec: 1.5,
      corridorCompliancePct: 100,
      speedCompliancePct: 100,
      maxTofs: 0.3,
      finalLateralM: 0.05,
      finalCvelMps: 0.08,
      maxOffAxisUnder20Deg: 0.8,
      maxRollUnder20Deg: 0.2,
      maxAngRateUnder20Deg: 0.1,
      docked: true,
      crashed: false,
      score,
      grade: 'EXCELLENT',
    },
    samples: [makeSample(0, false), makeSample(1, true)],
  };
}

describe('Astronaut Avatars', () => {
  it('provides 10 unique SVG astronaut avatars with fallback', () => {
    expect(ASTRONAUT_AVATARS).toHaveLength(10);
    const ids = new Set(ASTRONAUT_AVATARS.map((a) => a.id));
    expect(ids.size).toBe(10);
    for (const avatar of ASTRONAUT_AVATARS) {
      expect(avatar.svg).toContain('<svg');
      expect(avatar.label.length).toBeGreaterThan(2);
    }
    expect(getAvatarById('unknown-avatar').id).toBe(ASTRONAUT_AVATARS[0].id);
  });
});

describe('ProfileStore (Mickey, Ruben, Meike, Guest & Combined Logbook)', () => {
  it('initializes the 4 crew profiles and isolates per-profile settings', async () => {
    const store = new ProfileStore();
    const profiles = await store.init();
    expect(profiles.map((p) => p.name)).toEqual(['Mickey', 'Ruben', 'Meike', 'Guest']);

    await store.updateProfile('meike', {
      avatarId: 'astro-cat',
      settings: { ...DEFAULT_USER_SETTINGS, invertMfdTranslation: true, timeWarp: 2 },
    });
    await store.updateProfile('guest', {
      settings: { ...DEFAULT_USER_SETTINGS, invertPeriscope: true },
    });

    expect(store.getProfile('meike').avatarId).toBe('astro-cat');
    expect(store.getProfile('meike').settings.invertMfdTranslation).toBe(true);
    expect(store.getProfile('meike').settings.invertPeriscope).toBe(false);
    expect(store.getProfile('guest').settings.invertPeriscope).toBe(true);
    expect(store.getProfile('mickey').settings.invertMfdTranslation).toBe(false);
  });

  it('maintains combined crew history, per-pilot filters, and deduplicated bundle export/import', async () => {
    const store = new ProfileStore();
    await store.init();

    const f1 = await store.saveFlight('mickey', makeRecording('Mickey', '2026-12-17T10:00:00.000Z', 92));
    const f2 = await store.saveFlight('meike', makeRecording('Meike', '2026-12-17T10:15:00.000Z', 99));

    const all = await store.listFlights('all');
    expect(all.map((f) => f.id)).toEqual([f2.id, f1.id]);

    const meikeOnly = await store.listFlights('meike');
    expect(meikeOnly).toHaveLength(1);
    expect(meikeOnly[0].profileId).toBe('meike');

    const bundle = await store.exportAllFlightsBundle();
    expect(bundle.bundleVersion).toBe(1);
    expect(bundle.entries).toHaveLength(2);

    // Import into a fresh store preserves both pilots and deduplicates repeat imports
    const store2 = new ProfileStore();
    await store2.init();
    const firstImport = await store2.importJsonPayload(JSON.stringify(bundle), 'guest');
    expect(firstImport.importedCount).toBe(2);
    expect(await store2.listFlights('all')).toHaveLength(2);
    expect(await store2.listFlights('mickey')).toHaveLength(1);
    expect(await store2.listFlights('meike')).toHaveLength(1);

    const dupImport = await store2.importJsonPayload(JSON.stringify(bundle), 'guest');
    expect(dupImport.importedCount).toBe(0);

    // Single FlightRecording JSON imports under active/default profileId
    const single = makeRecording('Ruben', '2026-12-17T11:00:00.000Z', 88);
    const singleImport = await store2.importJsonPayload(JSON.stringify(single), 'ruben');
    expect(singleImport.importedCount).toBe(1);
    expect(await store2.listFlights('ruben')).toHaveLength(1);
    expect(await store2.listFlights('all')).toHaveLength(3);

    await store2.deleteFlight(f1);
    expect(await store2.listFlights('all')).toHaveLength(2);
  });
});
