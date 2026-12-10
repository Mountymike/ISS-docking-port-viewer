import * as THREE from 'three';
import {
  createInitialKdsState,
  createReadyKdsState,
  type KdsState
} from '../physics/PropulsionSystem';
import {
  buildDockingPortFrame,
  type DockingPortDescriptor
} from '../scene/ISSBuilder';
import {
  DEFAULT_ORBITAL_ENVIRONMENT,
  type OrbitalEnvironmentState,
  type OrbitalLightingMode
} from '../scene/SpaceEnvironment';
import type { SoyuzAuxState } from '../ui/HudController';

export type PresetScenarioBlock = 'A' | 'B' | 'C';

export interface PresetScenarioDefinition {
  id: string;
  section: string;
  code: string;
  title: string;
  block: PresetScenarioBlock;
  /** Port used for initial relative spawn pose (null = front ISS CoG). */
  spawnPortId: number | null;
  /** Primary target port (0 = ISS CoG, 1..8 = ISS port). */
  targetPortId: number;
  distanceM: number;
  closingRateMps: number;
  subsystemsOn: boolean;
  smisPreEnabled?: boolean;
  lateralX: number;
  lateralY: number;
  pitchDeg: number;
  yawDeg: number;
  rollDeg: number;
  lightingMode: OrbitalLightingMode;
  issPitchRateDegps?: number;
  initialStateSummary: {
    distanceLabel: string;
    closingLabel: string;
    subsystemsLabel: string;
    rotationLabel: string;
    translationLabel: string;
    extraNote?: string;
  };
  taskBullets: readonly string[];
  strategyBullets: readonly string[];
}

export interface BuiltPresetScenario {
  preset: PresetScenarioDefinition;
  targetPort: DockingPortDescriptor | null;
  initialPosition: THREE.Vector3;
  initialOrientation: THREE.Quaternion;
  initialVelocity: THREE.Vector3;
  initialAngularVelocity: THREE.Vector3;
  initialKdsState: KdsState;
  initialAuxState: SoyuzAuxState;
  orbitalState: OrbitalEnvironmentState;
  issPitchRateDegps: number;
}

export const IRS_PRESET_SCENARIOS: readonly PresetScenarioDefinition[] = [
  {
    id: 'A001',
    section: '1.2',
    code: 'A001',
    title: 'A Walk in the park',
    block: 'A',
    spawnPortId: 3,
    targetPortId: 3,
    distanceM: 22.5,
    closingRateMps: 0.0,
    subsystemsOn: true,
    lateralX: 2.0,
    lateralY: -1.5,
    pitchDeg: 0,
    yawDeg: 0,
    rollDeg: 0,
    lightingMode: 'day',
    initialStateSummary: {
      distanceLabel: '22.5 m',
      closingLabel: '0.0 m/s',
      subsystemsLabel: 'ON',
      rotationLabel: 'OK',
      translationLabel: 'Slightly off to the right & below',
    },
    taskBullets: [
      'Fly around using the THC and get a feeling for translational motion',
      'Try out the RHC separately to get a feeling for rotational motion',
      'All s/c systems are already running',
    ],
    strategyBullets: [
      'Try out individual axes of the THC (fly a box: up - left - down - right)',
      'Align the black periscope target cross with the white VDM and halt',
      'Try out RHC axes: pitch up/down, roll left/right, yaw left/right',
    ],
  },
  {
    id: 'A002',
    section: '1.3',
    code: 'A002',
    title: 'Instrument Docking (Simple)',
    block: 'A',
    spawnPortId: 3,
    targetPortId: 3,
    distanceM: 70.4,
    closingRateMps: -0.01,
    subsystemsOn: true,
    lateralX: 6.5,
    lateralY: -2.5,
    pitchDeg: 0,
    yawDeg: 0,
    rollDeg: 0,
    lightingMode: 'day',
    initialStateSummary: {
      distanceLabel: '70.4 m',
      closingLabel: '-0.01 m/s',
      subsystemsLabel: 'ON',
      rotationLabel: 'OK',
      translationLabel: 'S/C is off to the right & slightly below',
    },
    taskBullets: [
      'Perform instrument approach and docking using the Docking MFD',
      'Dock to Port 3 (Zvezda) of the ISS using only the THC',
      'Stay on the approach line and keep to the required closing speed',
      'All s/c systems are already running',
    ],
    strategyBullets: [
      'Select ISS Port 3 on Docking MFD (Docking -> TGT -> 3 - Zvezda)',
      'Align spacecraft with approach line using THC',
      'Accelerate toward station, reduce speed near port, stay on course & dock',
    ],
  },
  {
    id: 'A003',
    section: '1.4',
    code: 'A003',
    title: 'Fly-Around',
    block: 'A',
    spawnPortId: null,
    targetPortId: 0,
    distanceM: 225.5,
    closingRateMps: -0.01,
    subsystemsOn: true,
    lateralX: 0,
    lateralY: 0,
    pitchDeg: 0,
    yawDeg: 0,
    rollDeg: 0,
    lightingMode: 'day',
    initialStateSummary: {
      distanceLabel: '225.5 m (to station)',
      closingLabel: '-0.01 m/s',
      subsystemsLabel: 'ON',
      rotationLabel: 'OK',
      translationLabel: 'In front of ISS',
    },
    taskBullets: [
      'Perform fly-around around ISS CoG, from position forward of ISS to position behind ISS (arrive on approach line of Zvezda Docking Port)',
      'All s/c systems are already running',
    ],
    strategyBullets: [
      'Select 0 - ISS (CoG) on Docking MFD (Docking -> TGT)',
      'Accelerate to the right using THC; yaw left to keep nose pointed on CoG',
      'Maintain constant ~225 m distance using forward/backward on THC',
    ],
  },
  {
    id: 'A004FT',
    section: '1.5',
    code: 'A004FT',
    title: 'Instrument Docking (Simple) - Rassvet',
    block: 'A',
    spawnPortId: 4,
    targetPortId: 4,
    distanceM: 70.0,
    closingRateMps: 0.01,
    subsystemsOn: true,
    lateralX: -5.5,
    lateralY: 5.0,
    pitchDeg: 0,
    yawDeg: 0,
    rollDeg: 0,
    lightingMode: 'day',
    initialStateSummary: {
      distanceLabel: '70.0 m (to station)',
      closingLabel: '0.01 m/s',
      subsystemsLabel: 'ON',
      rotationLabel: 'OK',
      translationLabel: 'S/C is off to the top and left',
    },
    taskBullets: [
      'Perform instrument approach and docking using the Docking MFD',
      'Dock to Port 4 (Rassvet) of the ISS using only the THC',
      'All s/c systems are already running',
    ],
    strategyBullets: [
      'Select ISS Port 4 (Rassvet) on Docking MFD (Docking -> TGT)',
      'Align spacecraft with approach line using THC',
      'Accelerate toward port, decelerate smoothly before contact & dock',
    ],
  },
  {
    id: 'B001',
    section: '1.6',
    code: 'B001',
    title: 'Instrument Docking (Advanced)',
    block: 'B',
    spawnPortId: 3,
    targetPortId: 3,
    distanceM: 69.4,
    closingRateMps: 0.04,
    subsystemsOn: false,
    lateralX: 7.5,
    lateralY: 6.0,
    pitchDeg: -8,
    yawDeg: 10,
    rollDeg: -14,
    lightingMode: 'day',
    initialStateSummary: {
      distanceLabel: '69.4 m',
      closingLabel: '0.04 m/s',
      subsystemsLabel: 'OFF (inactive)',
      rotationLabel: 'Rolled right, pitched down, yawed left',
      translationLabel: 'Above and to the right of the approach line',
    },
    taskBullets: [
      'Perform instrument approach and docking using the Docking MFD',
      'Dock to Port 3 (Zvezda) using both THC and RHC',
      'Propulsion system is inactive — complete KDS preflight first',
    ],
    strategyBullets: [
      'Perform system check (see CHECKLIST) & select Port 3 (Zvezda) on MFD',
      'Roughly align rotation, then translation; fine-tune both',
      'Accelerate toward station, reduce speed near port & dock',
    ],
  },
  {
    id: 'B002',
    section: '1.7',
    code: 'B002',
    title: 'Night Time Docking',
    block: 'B',
    spawnPortId: 3,
    targetPortId: 3,
    distanceM: 64.7,
    closingRateMps: -0.01,
    subsystemsOn: false,
    smisPreEnabled: true,
    lateralX: 6.5,
    lateralY: 5.5,
    pitchDeg: -7,
    yawDeg: 9,
    rollDeg: -12,
    lightingMode: 'night',
    initialStateSummary: {
      distanceLabel: '64.7 m',
      closingLabel: '-0.01 m/s',
      subsystemsLabel: 'OFF (SMIS headlight already ON)',
      rotationLabel: 'Rolled right, pitched down, yawed left',
      translationLabel: 'Above and to the right of the approach line',
      extraNote: 'Orbital Night (Eclipse) — rely on instrument feedback',
    },
    taskBullets: [
      'Perform instrument approach and docking using the Docking MFD',
      'Dock to Port 3 (Zvezda) in orbital night using THC & RHC',
      'No/limited visual reference — rely on KURS instrument feedback',
    ],
    strategyBullets: [
      'Perform system check (Note: OVP -> SMIS headlight is already ON)',
      'Select Port 3 (Zvezda) on Docking MFD (Docking -> TGT)',
      'Roughly align rotation -> translation -> fine-tune -> dock',
    ],
  },
  {
    id: 'B003',
    section: '1.8',
    code: 'B003',
    title: 'Port Relocation',
    block: 'B',
    spawnPortId: 4,
    targetPortId: 3,
    distanceM: 0.6,
    closingRateMps: -0.2,
    subsystemsOn: false,
    lateralX: 0,
    lateralY: 0,
    pitchDeg: 0,
    yawDeg: 0,
    rollDeg: 0,
    lightingMode: 'day',
    initialStateSummary: {
      distanceLabel: '00.0 m (undocking Port 4 Rassvet)',
      closingLabel: '-0.20 m/s',
      subsystemsLabel: 'OFF (inactive)',
      rotationLabel: 'OK',
      translationLabel: 'OK (receding from Port 4)',
      extraNote: 'Relocate from Port 4 (Rassvet) -> Port 3 (Zvezda)',
    },
    taskBullets: [
      'Starts with Soyuz undocking from ISS Port 4 and moving away (-0.20 m/s)',
      'Back away ~50 m, fly-around to Zvezda aft corridor, and re-dock to Port 3',
      'Propulsion system is inactive',
    ],
    strategyBullets: [
      'Perform system check quickly while backing away from Port 4',
      'Stop at ~50 m from Port 4, then fly-around parallel/aft to Port 3 axis',
      'Select Port 3 on MFD, align, close smoothly, and dock',
    ],
  },
  {
    id: 'B004FT',
    section: '1.9',
    code: 'B004FT',
    title: 'Instrument Docking (Advanced)',
    block: 'B',
    spawnPortId: 3,
    targetPortId: 3,
    distanceM: 70.7,
    closingRateMps: -0.01,
    subsystemsOn: false,
    lateralX: -7.0,
    lateralY: -6.0,
    pitchDeg: 8,
    yawDeg: -9,
    rollDeg: -14,
    lightingMode: 'day',
    initialStateSummary: {
      distanceLabel: '70.7 m',
      closingLabel: '-0.01 m/s',
      subsystemsLabel: 'OFF (inactive)',
      rotationLabel: 'Rolled right, pitched up, yawed right',
      translationLabel: 'Below and to the left of the approach line',
    },
    taskBullets: [
      'Perform instrument approach and docking using the Docking MFD',
      'Dock to Port 3 (Zvezda) using both THC and RHC',
      'Propulsion system is inactive',
    ],
    strategyBullets: [
      'Perform system check & select Port 3 (Zvezda) on Docking MFD',
      'Roughly align rotation, then translation; fine-tune & close',
      'Stay inside corridor, reduce speed near port & dock',
    ],
  },
  {
    id: 'B005FT',
    section: '1.10',
    code: 'B005FT',
    title: 'Instrument Docking (Advanced) - Poisk',
    block: 'B',
    spawnPortId: 6,
    targetPortId: 6,
    distanceM: 70.8,
    closingRateMps: 0.0,
    subsystemsOn: false,
    lateralX: -3.5,
    lateralY: 6.5,
    pitchDeg: -8,
    yawDeg: 5,
    rollDeg: 14,
    lightingMode: 'day',
    initialStateSummary: {
      distanceLabel: '70.8 m',
      closingLabel: '0.0 m/s',
      subsystemsLabel: 'OFF (inactive)',
      rotationLabel: 'Rolled left, pitched down, slightly yawed left',
      translationLabel: 'Above and slightly left of approach line',
    },
    taskBullets: [
      'Perform instrument approach and docking using the Docking MFD',
      'Dock to Poisk module (ISS Port 6) using both THC and RHC',
      'Propulsion system is inactive',
    ],
    strategyBullets: [
      'Perform system check & select Port 6 (Poisk) on Docking MFD',
      'Roughly align rotation, then translation; fine-tune both',
      'Accelerate toward Poisk, brake smoothly near collar & dock',
    ],
  },
  {
    id: 'C001',
    section: '1.11',
    code: 'C001',
    title: 'Visual Docking (Simple)',
    block: 'C',
    spawnPortId: 3,
    targetPortId: 3,
    distanceM: 70.0,
    closingRateMps: 0.0,
    subsystemsOn: false,
    lateralX: -6.5,
    lateralY: -5.5,
    pitchDeg: 0,
    yawDeg: 0,
    rollDeg: 0,
    lightingMode: 'day',
    initialStateSummary: {
      distanceLabel: '70.0 m',
      closingLabel: '0.0 m/s',
      subsystemsLabel: 'OFF (inactive)',
      rotationLabel: 'OK',
      translationLabel: 'S/C is off to the left & below approach path',
    },
    taskBullets: [
      'Dock to Port 3 (Zvezda) of the ISS using only the THC',
      'Use only Visual Docking Marker as reference, no instrument',
      'Propulsion system is inactive',
    ],
    strategyBullets: [
      'Perform system check (KDS / SEP / OVP)',
      'Judge position and speed solely from VDM and ISS module geometry',
      'Align with approach line using THC, accelerate & brake to dock',
    ],
  },
  {
    id: 'C002',
    section: '1.12',
    code: 'C002',
    title: 'Visual Docking (Advanced)',
    block: 'C',
    spawnPortId: 3,
    targetPortId: 3,
    distanceM: 75.4,
    closingRateMps: -0.01,
    subsystemsOn: false,
    lateralX: -7.5,
    lateralY: -1.0,
    pitchDeg: 5,
    yawDeg: -9,
    rollDeg: -16,
    lightingMode: 'terminator',
    initialStateSummary: {
      distanceLabel: '75.4 m',
      closingLabel: '-0.01 m/s',
      subsystemsLabel: 'OFF (inactive)',
      rotationLabel: 'Rolled right, slightly pitched up, yawed right',
      translationLabel: 'Off to the left relative to the approach path',
      extraNote: 'Sun sets in ~20 min (Dawn / Dusk Terminator)',
    },
    taskBullets: [
      'Perform visual approach and docking using the Visual Docking Marker (VDM)',
      'Dock to Port 3 (Zvezda) using both THC and RHC before/during sunset',
      'Propulsion system is inactive',
    ],
    strategyBullets: [
      'Perform system check (turn on SMIS before light fades)',
      'Roughly align rotation, then translation using ISS silhouette/VDM',
      'Fine-tune alignment & close steadily onto Port 3 to dock',
    ],
  },
  {
    id: 'C003',
    section: '1.13',
    code: 'C003',
    title: 'Visual Docking (Advanced) - Poisk',
    block: 'C',
    spawnPortId: 6,
    targetPortId: 6,
    distanceM: 70.8,
    closingRateMps: 0.0,
    subsystemsOn: false,
    lateralX: -3.5,
    lateralY: 6.5,
    pitchDeg: -8,
    yawDeg: 5,
    rollDeg: 14,
    lightingMode: 'day',
    initialStateSummary: {
      distanceLabel: '70.8 m',
      closingLabel: '0.0 m/s',
      subsystemsLabel: 'OFF (inactive)',
      rotationLabel: 'Rolled left, pitched down, slightly yawed left',
      translationLabel: 'Above and slightly left of approach line (identical to B005FT)',
    },
    taskBullets: [
      'Perform visual approach and docking using the VDM (Port 6 Poisk)',
      'Use only visual cues from VDM and module geometry',
      'Propulsion system is inactive',
    ],
    strategyBullets: [
      'Perform system check',
      'Align rotation using Poisk module orientation, then translate onto centerline',
      'Fine-tune off the VDM standoff cross & red parallax bars to dock',
    ],
  },
  {
    id: 'C004FT',
    section: '1.14',
    code: 'C004FT',
    title: 'Visual Docking (Advanced)',
    block: 'C',
    spawnPortId: 3,
    targetPortId: 3,
    distanceM: 71.0,
    closingRateMps: 0.0,
    subsystemsOn: false,
    lateralX: -7.0,
    lateralY: -6.0,
    pitchDeg: -9,
    yawDeg: 0,
    rollDeg: 15,
    lightingMode: 'day',
    initialStateSummary: {
      distanceLabel: '71.0 m',
      closingLabel: '0.00 m/s',
      subsystemsLabel: 'OFF (inactive)',
      rotationLabel: 'Rolled to the left. Pitched down.',
      translationLabel: 'Off to the left and below the approach path',
    },
    taskBullets: [
      'Perform visual approach and docking to Port 3 (Zvezda) via VDM',
      'Use both THC and RHC; propulsion system is inactive',
    ],
    strategyBullets: [
      'Perform system check',
      'Judge orientation from ISS truss/modules and close to VDM parallax range',
      'Stay centered on Zvezda VDM cross & brake smoothly to dock',
    ],
  },
  {
    id: 'C005FT',
    section: '1.15',
    code: 'C005FT',
    title: 'Visual Docking (Advanced) - Pirs',
    block: 'C',
    spawnPortId: 5,
    targetPortId: 5,
    distanceM: 60.3,
    closingRateMps: -0.01,
    subsystemsOn: false,
    lateralX: 6.5,
    lateralY: 5.5,
    pitchDeg: -9,
    yawDeg: 9,
    rollDeg: -8,
    lightingMode: 'day',
    initialStateSummary: {
      distanceLabel: '60.3 m',
      closingLabel: '-0.01 m/s',
      subsystemsLabel: 'OFF (inactive)',
      rotationLabel: 'Slightly rolled right. Pitched down, yawed left.',
      translationLabel: 'Off to the right and above the approach path',
    },
    taskBullets: [
      'Perform visual approach and docking to Port 5 (Pirs / Prichal) via VDM',
      'Use both THC and RHC; propulsion system is inactive',
    ],
    strategyBullets: [
      'Perform system check',
      'Align rotation from Pirs/Nauka geometry, then translate onto approach axis',
      'Fine-tune using the VDM cross & brake before contact to dock',
    ],
  },
  {
    id: 'C006FT',
    section: '1.16',
    code: 'C006FT',
    title: 'Visual Docking - ISS pitch',
    block: 'C',
    spawnPortId: 3,
    targetPortId: 3,
    distanceM: 83.4,
    closingRateMps: -0.02,
    subsystemsOn: false,
    lateralX: -3.5,
    lateralY: -8.0,
    pitchDeg: 10,
    yawDeg: 0,
    rollDeg: 0,
    lightingMode: 'day',
    issPitchRateDegps: 0.22,
    initialStateSummary: {
      distanceLabel: '83.4 m',
      closingLabel: '-0.02 m/s',
      subsystemsLabel: 'OFF (inactive)',
      rotationLabel: 'Pitched up',
      translationLabel: 'Below the approach path, slightly to the left',
      extraNote: 'ISS rotates continuously around pitch axis (+0.22 °/s)',
    },
    taskBullets: [
      'Perform docking with a rotating ISS: station pitches around pitch axis',
      'Dock to Port 3 (Zvezda) combining visual & instrument strategies',
      'Propulsion system is inactive',
    ],
    strategyBullets: [
      'Perform system check quickly',
      'Align rotation & translation early while matching the pitching Port 3 arc',
      'Close decisively before Port 3 rotates away; match pitch rate at capture',
    ],
  },
];

function orbitalStateForMode(mode: OrbitalLightingMode): OrbitalEnvironmentState {
  if (mode === 'night') {
    return {
      ...DEFAULT_ORBITAL_ENVIRONMENT,
      lightingMode: 'night',
      orbitalPhaseDeg: 178,
      betaAngleDeg: 12,
    };
  }
  if (mode === 'terminator') {
    return {
      ...DEFAULT_ORBITAL_ENVIRONMENT,
      lightingMode: 'terminator',
      orbitalPhaseDeg: 264,
      betaAngleDeg: 18,
    };
  }
  return { ...DEFAULT_ORBITAL_ENVIRONMENT };
}

/**
 * Instantiates any official IRS handbook preset scenario into ready-to-apply simulation state.
 */
export function buildPresetScenario(
  presetId: string,
  ports: readonly DockingPortDescriptor[]
): BuiltPresetScenario {
  const preset =
    IRS_PRESET_SCENARIOS.find((item) => item.id === presetId) ?? IRS_PRESET_SCENARIOS[0];

  const targetPort =
    preset.targetPortId === 0
      ? null
      : ports.find((p) => p.id === preset.targetPortId) ?? ports[2] ?? ports[0];

  let initialPosition: THREE.Vector3;
  let initialOrientation: THREE.Quaternion;
  let initialVelocity: THREE.Vector3;

  if (preset.spawnPortId === null) {
    // A003 Fly-Around: spawn forward of ISS along -Z, facing +Z toward ISS CoG (0, 0, 0)
    const axial = Math.sqrt(
      Math.max(1, preset.distanceM * preset.distanceM - preset.lateralX * preset.lateralX - preset.lateralY * preset.lateralY)
    );
    initialPosition = new THREE.Vector3(preset.lateralX, preset.lateralY, -axial);
    // Soyuz -Z camera facing +Z ISS CoG -> 180° yaw around Y
    initialOrientation = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      Math.PI
    );
    // Radial velocity relative to CoG (0, 0, 0)
    const radialDir = initialPosition.clone().normalize();
    initialVelocity = radialDir.multiplyScalar(-preset.closingRateMps);
  } else {
    const spawnPort = ports.find((p) => p.id === preset.spawnPortId) ?? ports[2] ?? ports[0];
    const spawnFrame = buildDockingPortFrame(spawnPort);

    const latSq = preset.lateralX * preset.lateralX + preset.lateralY * preset.lateralY;
    const axial = Math.sqrt(Math.max(0.04, preset.distanceM * preset.distanceM - latSq));

    const localOffset = new THREE.Vector3(preset.lateralX, preset.lateralY, axial);
    initialPosition = spawnFrame.position
      .clone()
      .add(localOffset.clone().applyQuaternion(spawnFrame.orientation));

    const attEuler = new THREE.Euler(
      THREE.MathUtils.degToRad(preset.pitchDeg),
      THREE.MathUtils.degToRad(preset.yawDeg),
      THREE.MathUtils.degToRad(preset.rollDeg),
      'YXZ'
    );
    const attQuat = new THREE.Quaternion().setFromEuler(attEuler);
    initialOrientation = spawnFrame.orientation.clone().multiply(attQuat).normalize();

    const worldRadialDir = localOffset.clone().normalize().applyQuaternion(spawnFrame.orientation);
    initialVelocity = worldRadialDir.multiplyScalar(-preset.closingRateMps);
  }

  const initialKdsState = preset.subsystemsOn
    ? createReadyKdsState()
    : createInitialKdsState();
  const initialAuxState: SoyuzAuxState = {
    sepPortPct: preset.subsystemsOn ? 100 : 0,
    sepStarboardPct: preset.subsystemsOn ? 100 : 0,
    smisEnabled: Boolean(preset.smisPreEnabled || preset.subsystemsOn),
  };

  return {
    preset,
    targetPort,
    initialPosition,
    initialOrientation,
    initialVelocity,
    initialAngularVelocity: new THREE.Vector3(0, 0, 0),
    initialKdsState,
    initialAuxState,
    orbitalState: orbitalStateForMode(preset.lightingMode),
    issPitchRateDegps: preset.issPitchRateDegps ?? 0,
  };
}
