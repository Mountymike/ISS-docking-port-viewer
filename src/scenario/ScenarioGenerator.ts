import * as THREE from 'three';
import {
  createInitialKdsState,
  createReadyKdsState,
  PropulsionSystem,
  type KdsState
} from '../physics/PropulsionSystem';
import {
  buildDockingPortFrame,
  type DockingPortDescriptor
} from '../scene/ISSBuilder';
import type {
  OrbitalEnvironmentState,
  OrbitalLightingMode,
  OrbitPositionPreset
} from '../scene/SpaceEnvironment';
import type { SoyuzAuxState } from '../ui/HudController';

export type ScenarioPortPool = 'russian' | 'all' | 'specific';
export type ScenarioSystemsMode = 'random' | 'partial' | 'all-off' | 'ready';
export type ScenarioLightingSelection = 'random' | OrbitalLightingMode;
export type ScenarioOrbitSelection = 'random' | OrbitPositionPreset;

export interface ScenarioGeneratorConfig {
  portPool: ScenarioPortPool;
  specificPortId: number;
  minDistanceM: number;
  maxDistanceM: number;
  maxLateralOffsetM: number;
  maxAttitudeOffsetDeg: number;
  maxLinearSpeedMps: number;
  maxAngularSpeedDegps: number;
  systemsMode: ScenarioSystemsMode;
  lightingMode: ScenarioLightingSelection;
  orbitPosition: ScenarioOrbitSelection;
  autoSelectTarget: boolean;
}

export const DEFAULT_SCENARIO_CONFIG: ScenarioGeneratorConfig = {
  portPool: 'russian',
  specificPortId: 3,
  minDistanceM: 45,
  maxDistanceM: 130,
  maxLateralOffsetM: 18,
  maxAttitudeOffsetDeg: 15,
  maxLinearSpeedMps: 0.25,
  maxAngularSpeedDegps: 1.2,
  systemsMode: 'random',
  lightingMode: 'random',
  orbitPosition: 'random',
  autoSelectTarget: false,
};

export interface GeneratedScenario {
  config: ScenarioGeneratorConfig;
  targetPort: DockingPortDescriptor;
  missionTitle: string;
  initialPosition: THREE.Vector3;
  initialOrientation: THREE.Quaternion;
  initialVelocity: THREE.Vector3;
  initialAngularVelocity: THREE.Vector3;
  initialKdsState: KdsState;
  initialAuxState: SoyuzAuxState;
  orbitalState: OrbitalEnvironmentState;
  autoSelectTarget: boolean;
  summary: {
    distanceM: number;
    axialDistanceM: number;
    lateralOffsetM: number;
    attitudeErrorDeg: number;
    rollErrorDeg: number;
    linearSpeedMps: number;
    angularSpeedDegps: number;
    lightingLabel: string;
    orbitLabel: string;
    systemsSummary: string;
  };
}

const ORBIT_PRESETS: readonly OrbitPositionPreset[] = [
  'ascending-eq',
  'northern-apex',
  'descending-eq',
  'southern-apex',
];

const LIGHTING_MODES: readonly OrbitalLightingMode[] = ['day', 'terminator', 'night'];

const LIGHTING_LABELS: Record<OrbitalLightingMode, string> = {
  day: 'Orbital Day',
  terminator: 'Dawn / Dusk Terminator',
  night: 'Orbital Night (Eclipse)',
};

const ORBIT_LABELS: Record<OrbitPositionPreset, string> = {
  'ascending-eq': 'Ascending Node (0° Eq)',
  'northern-apex': 'Northern Apex (51.6° N)',
  'descending-eq': 'Descending Node (0° Eq)',
  'southern-apex': 'Southern Apex (51.6° S)',
};

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return v < min ? min : v > max ? max : v;
}

function randRange(rng: () => number, min: number, max: number): number {
  return min + (max - min) * rng();
}

function wrapDeg(deg: number): number {
  const m = deg % 360;
  return m < 0 ? m + 360 : m;
}

/**
 * Clamps and normalizes user-entered scenario limits so min <= max and all bounds stay safe.
 */
export function sanitizeScenarioConfig(
  raw: Partial<ScenarioGeneratorConfig>
): ScenarioGeneratorConfig {
  const minDistanceM = clamp(raw.minDistanceM ?? DEFAULT_SCENARIO_CONFIG.minDistanceM, 10, 400);
  const maxDistanceM = clamp(
    raw.maxDistanceM ?? DEFAULT_SCENARIO_CONFIG.maxDistanceM,
    minDistanceM,
    500
  );
  const specificPortId = Math.round(
    clamp(raw.specificPortId ?? DEFAULT_SCENARIO_CONFIG.specificPortId, 1, 8)
  );

  return {
    portPool: raw.portPool ?? DEFAULT_SCENARIO_CONFIG.portPool,
    specificPortId,
    minDistanceM,
    maxDistanceM,
    maxLateralOffsetM: clamp(
      raw.maxLateralOffsetM ?? DEFAULT_SCENARIO_CONFIG.maxLateralOffsetM,
      0,
      150
    ),
    maxAttitudeOffsetDeg: clamp(
      raw.maxAttitudeOffsetDeg ?? DEFAULT_SCENARIO_CONFIG.maxAttitudeOffsetDeg,
      0,
      60
    ),
    maxLinearSpeedMps: clamp(
      raw.maxLinearSpeedMps ?? DEFAULT_SCENARIO_CONFIG.maxLinearSpeedMps,
      0,
      2.0
    ),
    maxAngularSpeedDegps: clamp(
      raw.maxAngularSpeedDegps ?? DEFAULT_SCENARIO_CONFIG.maxAngularSpeedDegps,
      0,
      5.0
    ),
    systemsMode: raw.systemsMode ?? DEFAULT_SCENARIO_CONFIG.systemsMode,
    lightingMode: raw.lightingMode ?? DEFAULT_SCENARIO_CONFIG.lightingMode,
    orbitPosition: raw.orbitPosition ?? DEFAULT_SCENARIO_CONFIG.orbitPosition,
    autoSelectTarget:
      raw.autoSelectTarget ?? DEFAULT_SCENARIO_CONFIG.autoSelectTarget,
  };
}

function pickTargetPort(
  config: ScenarioGeneratorConfig,
  ports: readonly DockingPortDescriptor[],
  rng: () => number
): DockingPortDescriptor {
  if (ports.length === 0) {
    throw new Error('Cannot generate scenario: no ISS docking ports provided.');
  }

  let candidates: readonly DockingPortDescriptor[] = ports;
  if (config.portPool === 'specific') {
    const exact = ports.find((p) => p.id === config.specificPortId);
    if (exact) {
      return exact;
    }
  } else if (config.portPool === 'russian') {
    const russian = ports.filter((p) => p.segment === 'russian');
    if (russian.length > 0) {
      candidates = russian;
    }
  }

  const idx = Math.min(candidates.length - 1, Math.floor(rng() * candidates.length));
  return candidates[idx];
}

function generateSystemsState(
  mode: ScenarioSystemsMode,
  lighting: OrbitalLightingMode,
  rng: () => number
): { kds: KdsState; aux: SoyuzAuxState; summary: string } {
  const describe = (kds: KdsState, aux: SoyuzAuxState): string => {
    const sim = new PropulsionSystem();
    sim.applyState(kds);
    const st = sim.getStatus();
    if (
      st.preflightComplete &&
      aux.sepPortPct >= 100 &&
      aux.sepStarboardPct >= 100 &&
      aux.smisEnabled
    ) {
      return 'Checklist complete (ready to fly)';
    }
    const gaps: string[] = [];
    if (!st.preflightSteps.pgsReady) gaps.push('PGS');
    if (!st.preflightSteps.kduReady) gaps.push('KDU');
    if (!st.preflightSteps.dpoReady) gaps.push('DPO');
    if (!st.preflightSteps.skdSafe) gaps.push('SKD!');
    if (aux.sepPortPct < 100 || aux.sepStarboardPct < 100) gaps.push('SEP');
    if (!aux.smisEnabled) gaps.push('SMIS');
    return gaps.length > 0 ? `Check: ${gaps.join(', ')}` : 'Preflight ready';
  };

  if (mode === 'ready') {
    const kds = createReadyKdsState();
    const aux: SoyuzAuxState = {
      sepPortPct: 100,
      sepStarboardPct: 100,
      smisEnabled: lighting === 'night' || lighting === 'terminator' || rng() > 0.4,
    };
    return { kds, aux, summary: describe(kds, aux) };
  }

  if (mode === 'all-off') {
    const kds = createInitialKdsState();
    const aux: SoyuzAuxState = {
      sepPortPct: 0,
      sepStarboardPct: 0,
      smisEnabled: false,
    };
    return { kds, aux, summary: describe(kds, aux) };
  }

  if (mode === 'partial') {
    const kds = createReadyKdsState();
    const aux: SoyuzAuxState = {
      sepPortPct: 100,
      sepStarboardPct: 100,
      smisEnabled: true,
    };
    const faults = [
      () => {
        kds.pgs.epkn1 = false;
        kds.pgs.epkn2 = false;
      },
      () => {
        kds.pgs.pk1Armed = false;
      },
      () => {
        kds.kdu.ekg1 = false;
        kds.kdu.eko1 = false;
        kds.kdu.ekg3 = false;
        kds.kdu.eko3 = false;
      },
      () => {
        kds.dpo.dpoB = false;
      },
      () => {
        kds.dpo.dpoM1 = false;
      },
      () => {
        aux.sepPortPct = 0;
      },
      () => {
        aux.smisEnabled = false;
      },
    ];
    const toggleCount = 2 + Math.floor(rng() * 3); // 2..4 faults
    for (let i = 0; i < toggleCount; i++) {
      faults[Math.floor(rng() * faults.length)]();
    }
    return { kds, aux, summary: describe(kds, aux) };
  }

  // 'random' mode: independently randomize valves, manifolds, DPO, SEP, and SMIS
  const kds = createInitialKdsState();
  kds.pgs.epkn1 = rng() > 0.4;
  kds.pgs.epkn2 = rng() > 0.45;
  kds.pgs.pk1Armed = rng() > 0.35;
  kds.pgs.pk2Armed = rng() > 0.45;

  const m1Open = rng() > 0.35;
  const m2Open = rng() > 0.5;
  const crossOpen = rng() > 0.5;
  kds.kdu.ekg1 = m1Open;
  kds.kdu.eko1 = m1Open;
  kds.kdu.ekg2 = m2Open;
  kds.kdu.eko2 = m2Open;
  kds.kdu.ekg3 = crossOpen;
  kds.kdu.eko3 = crossOpen;

  kds.dpo.dpoM1 = rng() > 0.4;
  kds.dpo.dpoM2 = rng() > 0.65;
  kds.dpo.dpoB = rng() > 0.4;

  // Occasional SKD valve or interlock needing safing (~18%)
  if (rng() < 0.18) {
    kds.skd.k1 = true;
    kds.skd.k2 = true;
    kds.skd.propellantA = true;
  }
  if (rng() < 0.12) {
    kds.skd.skdOn = true;
    kds.skd.k5 = true;
    kds.skd.k6 = true;
  }

  const aux: SoyuzAuxState = {
    sepPortPct: rng() > 0.35 ? 100 : 0,
    sepStarboardPct: rng() > 0.35 ? 100 : 0,
    smisEnabled: rng() > 0.5,
  };
  return { kds, aux, summary: describe(kds, aux) };
}

function generateOrbitalState(
  config: ScenarioGeneratorConfig,
  rng: () => number
): OrbitalEnvironmentState {
  const lightingMode: OrbitalLightingMode =
    config.lightingMode === 'random'
      ? LIGHTING_MODES[Math.floor(rng() * LIGHTING_MODES.length)]
      : config.lightingMode;

  const orbitPosition: OrbitPositionPreset =
    config.orbitPosition === 'random'
      ? ORBIT_PRESETS[Math.floor(rng() * ORBIT_PRESETS.length)]
      : config.orbitPosition;

  let orbitalPhaseDeg = 32;
  let betaAngleDeg = 28;

  if (lightingMode === 'day') {
    orbitalPhaseDeg = wrapDeg(randRange(rng, -58, 58));
    betaAngleDeg = randRange(rng, -46, 46);
  } else if (lightingMode === 'terminator') {
    const sunriseSide = rng() > 0.5;
    orbitalPhaseDeg = sunriseSide
      ? randRange(rng, 86, 102)
      : randRange(rng, 258, 274);
    betaAngleDeg = randRange(rng, -26, 26);
  } else {
    orbitalPhaseDeg = randRange(rng, 148, 212);
    betaAngleDeg = randRange(rng, -22, 22);
  }

  const sign = rng() > 0.5 ? 1 : -1;
  return {
    lightingMode,
    orbitPosition,
    orbitalPhaseDeg,
    betaAngleDeg,
    earthLongitudeDeg: randRange(rng, 0, 360),
    moonPhaseOffsetDeg: sign * randRange(rng, 28, 145),
  };
}

/**
 * Generates a randomized Soyuz rendezvous/docking scenario within user-defined limits.
 */
export function generateScenario(
  rawConfig: Partial<ScenarioGeneratorConfig>,
  ports: readonly DockingPortDescriptor[],
  rng: () => number = Math.random
): GeneratedScenario {
  const config = sanitizeScenarioConfig(rawConfig);
  const targetPort = pickTargetPort(config, ports, rng);
  const portFrame = buildDockingPortFrame(targetPort);

  // 1. Position inside port corridor frustum: axial Z in [minDistance, maxDistance], lateral disk <= maxLateral
  const axialDistanceM = randRange(rng, config.minDistanceM, config.maxDistanceM);
  const latRadius = Math.sqrt(rng()) * config.maxLateralOffsetM;
  const latAngle = randRange(rng, 0, Math.PI * 2);
  const latX = Math.cos(latAngle) * latRadius;
  const latY = Math.sin(latAngle) * latRadius;

  const localPosOffset = new THREE.Vector3(latX, latY, axialDistanceM);
  const initialPosition = portFrame.position
    .clone()
    .add(localPosOffset.applyQuaternion(portFrame.orientation));

  // 2. Attitude offset relative to port frame (off-axis cone <= maxAttitudeOffsetDeg, roll <= maxAttitudeOffsetDeg)
  const offAxisDeg =
    config.maxAttitudeOffsetDeg > 0 ? rng() * config.maxAttitudeOffsetDeg : 0;
  const attAzimuth = randRange(rng, 0, Math.PI * 2);
  const rollErrorDeg =
    config.maxAttitudeOffsetDeg > 0
      ? randRange(rng, -config.maxAttitudeOffsetDeg, config.maxAttitudeOffsetDeg)
      : 0;

  // Tilt ship nose away from port axis using pitch (X) + yaw (Y), then apply roll (Z)
  const tiltAxisLocal = new THREE.Vector3(
    Math.cos(attAzimuth),
    Math.sin(attAzimuth),
    0
  ).normalize();
  const tiltQuat = new THREE.Quaternion().setFromAxisAngle(
    tiltAxisLocal,
    THREE.MathUtils.degToRad(offAxisDeg)
  );
  // Compensate geometric tilt-roll coupling so measured KURS roll stays strictly within bounds
  const u0 = new THREE.Vector3(0, 1, 0).applyQuaternion(tiltQuat.clone().invert());
  const tiltInducedRollRad = Math.hypot(u0.x, u0.y) > 1e-4 ? Math.atan2(u0.x, u0.y) : 0;
  const rollQuat = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(0, 0, 1),
    THREE.MathUtils.degToRad(rollErrorDeg) - tiltInducedRollRad
  );
  const initialOrientation = portFrame.orientation
    .clone()
    .multiply(tiltQuat)
    .multiply(rollQuat)
    .normalize();

  // 3. Initial translational velocity in world space with speed in [0, maxLinearSpeedMps]
  const linSpeed =
    config.maxLinearSpeedMps > 0 ? rng() * config.maxLinearSpeedMps : 0;
  const linU = randRange(rng, -1, 1);
  const linPhi = randRange(rng, 0, Math.PI * 2);
  const linSin = Math.sqrt(Math.max(0, 1 - linU * linU));
  const initialVelocity = new THREE.Vector3(
    linSin * Math.cos(linPhi),
    linU,
    linSin * Math.sin(linPhi)
  ).multiplyScalar(linSpeed);

  // Guard against spawning close to port with rapid inward closing drift
  if (axialDistanceM < 25) {
    const portOutward = new THREE.Vector3(0, 0, 1).applyQuaternion(portFrame.orientation);
    const inwardSpeed = -initialVelocity.dot(portOutward);
    if (inwardSpeed > 0.15) {
      initialVelocity.addScaledVector(portOutward, inwardSpeed - 0.15);
    }
  }

  // 4. Initial angular body rates (rad/s) with magnitude <= maxAngularSpeedDegps
  const angSpeedDeg =
    config.maxAngularSpeedDegps > 0 ? rng() * config.maxAngularSpeedDegps : 0;
  const angU = randRange(rng, -1, 1);
  const angPhi = randRange(rng, 0, Math.PI * 2);
  const angSin = Math.sqrt(Math.max(0, 1 - angU * angU));
  const initialAngularVelocity = new THREE.Vector3(
    angSin * Math.cos(angPhi),
    angU,
    angSin * Math.sin(angPhi)
  ).multiplyScalar(THREE.MathUtils.degToRad(angSpeedDeg));

  // 5. Orbital lighting & Earth orientation + Soyuz subsystem setup
  const orbitalState = generateOrbitalState(config, rng);
  const { kds, aux, summary: systemsSummary } = generateSystemsState(
    config.systemsMode,
    orbitalState.lightingMode,
    rng
  );

  const actualLinearSpeed = initialVelocity.length();
  const actualDistance = initialPosition.distanceTo(portFrame.position);

  return {
    config,
    targetPort,
    missionTitle: `Fly to Port ${targetPort.id} — ${targetPort.name}`,
    initialPosition,
    initialOrientation,
    initialVelocity,
    initialAngularVelocity,
    initialKdsState: kds,
    initialAuxState: aux,
    orbitalState,
    autoSelectTarget: config.autoSelectTarget,
    summary: {
      distanceM: actualDistance,
      axialDistanceM,
      lateralOffsetM: latRadius,
      attitudeErrorDeg: offAxisDeg,
      rollErrorDeg,
      linearSpeedMps: actualLinearSpeed,
      angularSpeedDegps: angSpeedDeg,
      lightingLabel: LIGHTING_LABELS[orbitalState.lightingMode],
      orbitLabel: ORBIT_LABELS[orbitalState.orbitPosition],
      systemsSummary,
    },
  };
}
