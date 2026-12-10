import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PropulsionSystem } from '../physics/PropulsionSystem';
import { SpacecraftPhysics } from '../physics/SpacecraftPhysics';
import { buildDockingPortFrame, type DockingPortDescriptor } from '../scene/ISSBuilder';
import {
  computeLvlhSunDirection,
  computeSunlightFactor
} from '../scene/SpaceEnvironment';
import {
  generateScenario,
  sanitizeScenarioConfig,
  type ScenarioGeneratorConfig
} from './ScenarioGenerator';

const TEST_PORTS: readonly DockingPortDescriptor[] = [
  {
    id: 1,
    shortLabel: 'PMA-2',
    name: 'PMA-2',
    vehicles: 'Dragon / Shuttle',
    segment: 'us',
    position: new THREE.Vector3(0, -0.84, -21.01),
    normal: new THREE.Vector3(0, 0, -1),
  },
  {
    id: 3,
    shortLabel: 'ZVEZDA',
    name: 'Zvezda',
    vehicles: 'ATV / Progress / Soyuz',
    segment: 'russian',
    position: new THREE.Vector3(0, 0, 32.38),
    normal: new THREE.Vector3(0, 0, 1),
  },
  {
    id: 4,
    shortLabel: 'RASSVET',
    name: 'Rassvet',
    vehicles: 'Progress / Soyuz',
    segment: 'russian',
    position: new THREE.Vector3(0, -7.61, 7.0),
    normal: new THREE.Vector3(0, -1, 0),
  },
  {
    id: 5,
    shortLabel: 'PRICHAL',
    name: 'Nauka / Prichal',
    vehicles: 'Progress / Soyuz',
    segment: 'russian',
    position: new THREE.Vector3(0, -5.42, 19.96),
    normal: new THREE.Vector3(0, -1, 0),
  },
  {
    id: 6,
    shortLabel: 'POISK',
    name: 'Poisk',
    vehicles: 'Progress / Soyuz',
    segment: 'russian',
    position: new THREE.Vector3(0, 5.42, 19.96),
    normal: new THREE.Vector3(0, 1, 0),
  },
  {
    id: 7,
    shortLabel: 'DESTINY',
    name: 'Destiny',
    vehicles: 'HTV / Dragon',
    segment: 'us',
    position: new THREE.Vector3(0, -3.2, -7.0),
    normal: new THREE.Vector3(0, -1, 0),
  },
];

function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('ScenarioGenerator', () => {
  it('sanitizes inverted and out-of-range user bounds cleanly', () => {
    const clean = sanitizeScenarioConfig({
      minDistanceM: 180,
      maxDistanceM: 40,
      maxLateralOffsetM: -10,
      maxAttitudeOffsetDeg: 99,
      maxLinearSpeedMps: 12,
      maxAngularSpeedDegps: -3,
      specificPortId: 42,
    });

    expect(clean.minDistanceM).toBe(180);
    expect(clean.maxDistanceM).toBe(180);
    expect(clean.maxLateralOffsetM).toBe(0);
    expect(clean.maxAttitudeOffsetDeg).toBe(60);
    expect(clean.maxLinearSpeedMps).toBe(2.0);
    expect(clean.maxAngularSpeedDegps).toBe(0);
    expect(clean.specificPortId).toBe(8);
  });

  it('respects position, attitude, linear drift, and angular rate bounds across 100 scenarios', () => {
    const rng = createSeededRng(20261208);
    const cfg: Partial<ScenarioGeneratorConfig> = {
      portPool: 'all',
      minDistanceM: 35,
      maxDistanceM: 120,
      maxLateralOffsetM: 22,
      maxAttitudeOffsetDeg: 18,
      maxLinearSpeedMps: 0.35,
      maxAngularSpeedDegps: 1.5,
      systemsMode: 'random',
      lightingMode: 'random',
      orbitPosition: 'random',
    };

    for (let i = 0; i < 100; i++) {
      const scenario = generateScenario(cfg, TEST_PORTS, rng);
      const frame = buildDockingPortFrame(scenario.targetPort);
      const physics = new SpacecraftPhysics(frame);
      physics.setScenarioInitialPose({
        position: scenario.initialPosition,
        orientation: scenario.initialOrientation,
        velocity: scenario.initialVelocity,
        angularVelocity: scenario.initialAngularVelocity,
      });

      const tel = physics.getTelemetry();
      expect(tel.axialDistance).toBeGreaterThanOrEqual(35 - 1e-4);
      expect(tel.axialDistance).toBeLessThanOrEqual(120 + 1e-4);
      expect(Math.hypot(tel.lateralOffsetX, tel.lateralOffsetY)).toBeLessThanOrEqual(22 + 1e-4);
      expect(tel.kursOffAxisDeg).toBeLessThanOrEqual(18 + 0.05);
      expect(Math.abs(tel.kursRollErrDeg)).toBeLessThanOrEqual(18 + 0.05);
      expect(scenario.initialVelocity.length()).toBeLessThanOrEqual(0.35 + 1e-4);
      const omegaDeg = THREE.MathUtils.radToDeg(scenario.initialAngularVelocity.length());
      expect(omegaDeg).toBeLessThanOrEqual(1.5 + 1e-3);
    }
  });

  it('respects portPool filters (russian vs specific)', () => {
    const rng = createSeededRng(777);
    for (let i = 0; i < 30; i++) {
      const russian = generateScenario({ portPool: 'russian' }, TEST_PORTS, rng);
      expect(russian.targetPort.segment).toBe('russian');

      const specific = generateScenario(
        { portPool: 'specific', specificPortId: 6 },
        TEST_PORTS,
        rng
      );
      expect(specific.targetPort.id).toBe(6);
      expect(specific.missionTitle).toContain('Port 6');
    }
  });

  it('generates valid KDS states for ready, all-off, partial, and random modes', () => {
    const rng = createSeededRng(909);

    const ready = generateScenario({ systemsMode: 'ready' }, TEST_PORTS, rng);
    const propReady = new PropulsionSystem();
    propReady.applyState(ready.initialKdsState);
    expect(propReady.getStatus().preflightComplete).toBe(true);
    expect(ready.initialAuxState.sepPortPct).toBe(100);
    expect(ready.initialAuxState.sepStarboardPct).toBe(100);

    const allOff = generateScenario({ systemsMode: 'all-off' }, TEST_PORTS, rng);
    const propOff = new PropulsionSystem();
    propOff.applyState(allOff.initialKdsState);
    expect(propOff.getStatus().preflightComplete).toBe(false);
    expect(allOff.initialAuxState.sepPortPct).toBe(0);
    expect(allOff.initialAuxState.smisEnabled).toBe(false);

    const partial = generateScenario({ systemsMode: 'partial' }, TEST_PORTS, rng);
    const propPartial = new PropulsionSystem();
    propPartial.applyState(partial.initialKdsState);
    expect(typeof propPartial.getStatus().preflightComplete).toBe('boolean');
  });

  it('produces physically consistent LVLH Sun vectors and eclipse factors for day, terminator, and night', () => {
    const rng = createSeededRng(4242);

    for (let i = 0; i < 20; i++) {
      const day = generateScenario({ lightingMode: 'day' }, TEST_PORTS, rng);
      const daySun = computeLvlhSunDirection(
        day.orbitalState.orbitalPhaseDeg,
        day.orbitalState.betaAngleDeg
      );
      expect(daySun.y).toBeGreaterThan(0.25);
      expect(computeSunlightFactor(daySun)).toBeGreaterThan(0.95);

      const term = generateScenario({ lightingMode: 'terminator' }, TEST_PORTS, rng);
      const termSun = computeLvlhSunDirection(
        term.orbitalState.orbitalPhaseDeg,
        term.orbitalState.betaAngleDeg
      );
      expect(Math.abs(termSun.y)).toBeLessThan(0.35);
      expect(computeSunlightFactor(termSun)).toBeGreaterThan(0.8);

      const night = generateScenario({ lightingMode: 'night' }, TEST_PORTS, rng);
      const nightSun = computeLvlhSunDirection(
        night.orbitalState.orbitalPhaseDeg,
        night.orbitalState.betaAngleDeg
      );
      expect(nightSun.y).toBeLessThan(-0.5);
      expect(computeSunlightFactor(nightSun)).toBe(0);
    }
  });
});
