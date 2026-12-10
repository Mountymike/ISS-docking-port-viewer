import * as THREE from 'three';
import type { KdsState } from '../physics/PropulsionSystem';
import type { AxisInput, ControlInputs, SpacecraftState, TelemetryData } from '../physics/types';

export interface FlightSampleInputs {
  tx: AxisInput;
  ty: AxisInput;
  tz: AxisInput;
  pitch: AxisInput;
  yaw: AxisInput;
  roll: AxisInput;
  precision: boolean;
}

/**
 * Maximum allowed closing velocity (m/s) along the approach corridor as a function of distance (m).
 */
export function computeMaxAllowedSpeedMps(dst: number): number {
  return dst > 20 ? (dst / 100) / 2 : 0.1;
}

export interface FlightMeta {
  blockNr: string;
  callsign: string;
  portId: number;
  portLabel: string;
}

export interface FlightSample {
  t: number;
  pos: [number, number, number];
  quat: [number, number, number, number];
  vel: [number, number, number];
  dst: number;
  axial: number;
  cvel: number;
  tofs: number;
  tvel: number;
  lateralDistM: number;
  lateralOffsetX: number;
  lateralOffsetY: number;
  lateralVelocityX: number;
  lateralVelocityY: number;
  offAxisDeg: number;
  yawErrDeg: number;
  pitchErrDeg: number;
  rollErrDeg: number;
  maxAngRateDeg: number;
  inCorridor: boolean;
  fuelTotalKg: number;
  isTranslating: boolean;
  isRotating: boolean;
  isDocked: boolean;
  isCrashed?: boolean;
  issPitchRad?: number;
  inputs?: FlightSampleInputs;
}

export interface FlightEvaluation {
  durationSec: number;
  fuelUsedKg: number;
  steeringInputCount: number;
  steeringActiveSec: number;
  corridorCompliancePct: number;
  speedCompliancePct: number;
  maxTofs: number;
  finalLateralM: number;
  finalCvelMps: number;
  maxOffAxisUnder20Deg: number | null;
  maxRollUnder20Deg: number | null;
  maxAngRateUnder20Deg: number | null;
  docked: boolean;
  crashed: boolean;
  score: number;
  grade: 'EXCELLENT' | 'PASS' | 'NEEDS WORK';
}

export interface FlightRecording {
  meta: FlightMeta;
  startedAtIso: string;
  samples: FlightSample[];
  evaluation: FlightEvaluation;
}

const SAMPLE_INTERVAL_SEC = 0.1;

function totalPropellantKg(kds: KdsState): number {
  return (
    kds.kdu.sideAFuKg +
    kds.kdu.sideAOxKg +
    kds.kdu.sideBFuKg +
    kds.kdu.sideBOxKg
  );
}

/**
 * Records 6-DOF spacecraft telemetry at ~10 Hz, tracks steering input metrics
 * per IRS Lecture Chapter 4, computes post-flight compliance & score, and
 * provides smooth pose interpolation and CSV/JSON export.
 */
export class FlightRecorder {
  private recording = false;
  private meta: FlightMeta = {
    blockNr: 'FT1',
    callsign: 'Pilot',
    portId: 3,
    portLabel: '3 - Zvezda',
  };
  private startedAtIso = '';
  private elapsedSec = 0;
  private nextSampleSec = 0;
  private initialFuelKg: number | null = null;
  private steeringInputCount = 0;
  private steeringActiveSec = 0;
  private prevInputActive = false;
  private pendingInputs: FlightSampleInputs = {
    tx: 0,
    ty: 0,
    tz: 0,
    pitch: 0,
    yaw: 0,
    roll: 0,
    precision: false,
  };
  private samples: FlightSample[] = [];
  private lastRecording: FlightRecording | null = null;

  public isRecording(): boolean {
    return this.recording;
  }

  public getElapsedSec(): number {
    return this.elapsedSec;
  }

  public getSampleCount(): number {
    return this.samples.length;
  }

  public getLastRecording(): FlightRecording | null {
    return this.lastRecording;
  }

  public start(meta: FlightMeta): void {
    this.meta = {
      blockNr: meta.blockNr.trim() || 'FT1',
      callsign: meta.callsign.trim() || 'Pilot',
      portId: meta.portId,
      portLabel: meta.portLabel,
    };
    this.startedAtIso = new Date().toISOString();
    this.elapsedSec = 0;
    this.nextSampleSec = 0;
    this.initialFuelKg = null;
    this.steeringInputCount = 0;
    this.steeringActiveSec = 0;
    this.prevInputActive = false;
    this.pendingInputs = { tx: 0, ty: 0, tz: 0, pitch: 0, yaw: 0, roll: 0, precision: false };
    this.samples = [];
    this.recording = true;
  }

  public recordFrame(
    dt: number,
    state: Readonly<SpacecraftState>,
    telemetry: TelemetryData,
    kdsState: KdsState,
    controls: ControlInputs,
    issPitchRad = 0
  ): FlightRecording | null {
    if (!this.recording) {
      return null;
    }

    const safeDt = Math.max(0, dt);
    this.elapsedSec += safeDt;

    const inputActive =
      controls.translateX !== 0 ||
      controls.translateY !== 0 ||
      controls.translateZ !== 0 ||
      controls.pitch !== 0 ||
      controls.yaw !== 0 ||
      controls.roll !== 0;

    if (inputActive && !this.prevInputActive) {
      this.steeringInputCount += 1;
    }
    if (inputActive) {
      this.steeringActiveSec += safeDt;
    }
    this.prevInputActive = inputActive;

    const fuelTotalKg = totalPropellantKg(kdsState);
    if (this.initialFuelKg === null) {
      this.initialFuelKg = fuelTotalKg;
    }

    if (controls.translateX !== 0) this.pendingInputs.tx = controls.translateX;
    if (controls.translateY !== 0) this.pendingInputs.ty = controls.translateY;
    if (controls.translateZ !== 0) this.pendingInputs.tz = controls.translateZ;
    if (controls.pitch !== 0) this.pendingInputs.pitch = controls.pitch;
    if (controls.yaw !== 0) this.pendingInputs.yaw = controls.yaw;
    if (controls.roll !== 0) this.pendingInputs.roll = controls.roll;
    if (controls.precision) this.pendingInputs.precision = true;

    const isFirst = this.samples.length === 0;
    if (isFirst || this.elapsedSec >= this.nextSampleSec || telemetry.isDocked || telemetry.isCrashed) {
      const corridorRadiusM = Math.max(0.15, Math.max(0, telemetry.axialDistance) * 0.05);
      const lateralDistM = Math.hypot(telemetry.lateralOffsetX, telemetry.lateralOffsetY);
      const tofs = lateralDistM / corridorRadiusM;
      const tvel = Math.hypot(telemetry.lateralVelocityX, telemetry.lateralVelocityY);
      const inCorridor = (telemetry.isDocked || telemetry.axialDistance > 0) && tofs < 1.0;
      const maxAngRateDeg = Math.max(
        Math.abs(telemetry.pitchRateDeg),
        Math.abs(telemetry.yawRateDeg),
        Math.abs(telemetry.rollRateDeg)
      );

      this.samples.push({
        t: this.elapsedSec,
        pos: [state.position.x, state.position.y, state.position.z],
        quat: [
          state.orientation.x,
          state.orientation.y,
          state.orientation.z,
          state.orientation.w,
        ],
        vel: [state.velocity.x, state.velocity.y, state.velocity.z],
        dst: telemetry.range,
        axial: telemetry.axialDistance,
        cvel: telemetry.closingRate,
        tofs,
        tvel,
        lateralDistM,
        lateralOffsetX: telemetry.lateralOffsetX,
        lateralOffsetY: telemetry.lateralOffsetY,
        lateralVelocityX: telemetry.lateralVelocityX,
        lateralVelocityY: telemetry.lateralVelocityY,
        offAxisDeg: telemetry.kursOffAxisDeg,
        yawErrDeg: telemetry.kursYawErrDeg,
        pitchErrDeg: telemetry.kursPitchErrDeg,
        rollErrDeg: telemetry.kursRollErrDeg,
        maxAngRateDeg,
        inCorridor,
        fuelTotalKg,
        isTranslating: telemetry.isTranslating,
        isRotating: telemetry.isRotating,
        isDocked: telemetry.isDocked,
        isCrashed: telemetry.isCrashed,
        issPitchRad,
        inputs: { ...this.pendingInputs },
      });
      this.pendingInputs = { tx: 0, ty: 0, tz: 0, pitch: 0, yaw: 0, roll: 0, precision: false };

      this.nextSampleSec = this.elapsedSec + SAMPLE_INTERVAL_SEC;
    }

    if (telemetry.isDocked || telemetry.isCrashed) {
      return this.stop();
    }

    return null;
  }

  public stop(): FlightRecording | null {
    if (!this.recording) {
      return this.lastRecording;
    }

    this.recording = false;
    const evaluation = this.computeEvaluation();
    this.lastRecording = {
      meta: { ...this.meta },
      startedAtIso: this.startedAtIso,
      samples: this.samples.slice(),
      evaluation,
    };
    return this.lastRecording;
  }

  private computeEvaluation(): FlightEvaluation {
    const samples = this.samples;
    const n = samples.length;
    if (n === 0) {
      return {
        durationSec: this.elapsedSec,
        fuelUsedKg: 0,
        steeringInputCount: this.steeringInputCount,
        steeringActiveSec: this.steeringActiveSec,
        corridorCompliancePct: 100,
        speedCompliancePct: 100,
        maxTofs: 0,
        finalLateralM: 0,
        finalCvelMps: 0,
        maxOffAxisUnder20Deg: null,
        maxRollUnder20Deg: null,
        maxAngRateUnder20Deg: null,
        docked: false,
        crashed: false,
        score: 0,
        grade: 'NEEDS WORK',
      };
    }

    const last = samples[n - 1];
    const fuelStart = this.initialFuelKg ?? samples[0].fuelTotalKg;
    const fuelUsedKg = Math.max(0, fuelStart - last.fuelTotalKg);

    let corridorOk = 0;
    let speedOk = 0;
    let maxTofs = 0;
    let maxOffAxisUnder20: number | null = null;
    let maxRollUnder20: number | null = null;
    let maxAngRateUnder20: number | null = null;

    for (const s of samples) {
      if (s.inCorridor) {
        corridorOk += 1;
      }
      if (s.tofs > maxTofs) {
        maxTofs = s.tofs;
      }

      const speedLimit = computeMaxAllowedSpeedMps(s.dst);
      if (Math.abs(s.cvel) <= speedLimit) {
        speedOk += 1;
      }

      if (s.dst < 20) {
        const absRoll = Math.abs(s.rollErrDeg);
        maxOffAxisUnder20 =
          maxOffAxisUnder20 === null ? s.offAxisDeg : Math.max(maxOffAxisUnder20, s.offAxisDeg);
        maxRollUnder20 =
          maxRollUnder20 === null ? absRoll : Math.max(maxRollUnder20, absRoll);
        maxAngRateUnder20 =
          maxAngRateUnder20 === null ? s.maxAngRateDeg : Math.max(maxAngRateUnder20, s.maxAngRateDeg);
      }
    }

    const corridorCompliancePct = (corridorOk / n) * 100;
    const speedCompliancePct = (speedOk / n) * 100;
    const crashed = samples.some((s) => Boolean(s.isCrashed));
    const docked = !crashed && last.isDocked;

    // Scoring rubric based on Lecture Chapter 4 (Slide 49–51 limits)
    let score = crashed ? 0 : 100;
    if (!crashed) {
      score -= (100 - corridorCompliancePct) * 0.35;
      score -= (100 - speedCompliancePct) * 0.25;
      if (maxOffAxisUnder20 !== null && maxOffAxisUnder20 > 1.5) {
        score -= Math.min(15, (maxOffAxisUnder20 - 1.5) * 3);
      }
      if (maxRollUnder20 !== null && maxRollUnder20 > 1.5) {
        score -= Math.min(10, (maxRollUnder20 - 1.5) * 2.5);
      }
      if (maxAngRateUnder20 !== null && maxAngRateUnder20 > 0.15) {
        score -= Math.min(10, (maxAngRateUnder20 - 0.15) * 15);
      }
      if (!docked) {
        score -= 20;
      }
    }

    const clampedScore = Math.max(0, Math.min(100, Math.round(score)));
    const grade: FlightEvaluation['grade'] =
      docked && clampedScore >= 85
        ? 'EXCELLENT'
        : docked && clampedScore >= 65
          ? 'PASS'
          : 'NEEDS WORK';

    return {
      durationSec: last.t,
      fuelUsedKg,
      steeringInputCount: this.steeringInputCount,
      steeringActiveSec: this.steeringActiveSec,
      corridorCompliancePct,
      speedCompliancePct,
      maxTofs,
      finalLateralM: last.lateralDistM,
      finalCvelMps: last.cvel,
      maxOffAxisUnder20Deg: maxOffAxisUnder20,
      maxRollUnder20Deg: maxRollUnder20,
      maxAngRateUnder20Deg: maxAngRateUnder20,
      docked,
      crashed,
      score: clampedScore,
      grade,
    };
  }

  public static interpolateSample(
    samples: readonly FlightSample[],
    t: number
  ): { position: THREE.Vector3; quaternion: THREE.Quaternion; sample: FlightSample; issPitchRad: number } {
    if (samples.length === 0) {
      throw new Error('Cannot interpolate an empty flight recording.');
    }

    if (t <= samples[0].t || samples.length === 1) {
      const s = samples[0];
      return {
        position: new THREE.Vector3(...s.pos),
        quaternion: new THREE.Quaternion(...s.quat),
        sample: s,
        issPitchRad: s.issPitchRad ?? 0,
      };
    }

    const last = samples[samples.length - 1];
    if (t >= last.t) {
      return {
        position: new THREE.Vector3(...last.pos),
        quaternion: new THREE.Quaternion(...last.quat),
        sample: last,
        issPitchRad: last.issPitchRad ?? 0,
      };
    }

    let lo = 0;
    let hi = samples.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (samples[mid].t <= t) {
        lo = mid;
      } else {
        hi = mid;
      }
    }

    const a = samples[lo];
    const b = samples[hi];
    const span = b.t - a.t;
    const alpha = span > 1e-6 ? Math.max(0, Math.min(1, (t - a.t) / span)) : 0;

    const position = new THREE.Vector3(...a.pos).lerp(new THREE.Vector3(...b.pos), alpha);
    const quaternion = new THREE.Quaternion(...a.quat).slerp(
      new THREE.Quaternion(...b.quat),
      alpha
    );
    const issPitchRad = (a.issPitchRad ?? 0) + ((b.issPitchRad ?? 0) - (a.issPitchRad ?? 0)) * alpha;

    return {
      position,
      quaternion,
      sample: alpha < 0.5 ? a : b,
      issPitchRad,
    };
  }

  public static toCsv(recording: FlightRecording): string {
    const { meta, evaluation, samples } = recording;
    const headerComments = [
      `# Block: ${meta.blockNr} | Callsign: ${meta.callsign} | TargetPort: ${meta.portLabel}`,
      `# StartedAt: ${recording.startedAtIso} | DurationSec: ${evaluation.durationSec.toFixed(2)} | Docked: ${evaluation.docked} | Crashed: ${evaluation.crashed} | Score: ${evaluation.score} (${evaluation.grade})`,
      `# FuelUsedKg: ${evaluation.fuelUsedKg.toFixed(3)} | SteeringInputs: ${evaluation.steeringInputCount} | SteeringActiveSec: ${evaluation.steeringActiveSec.toFixed(2)}`,
    ];

    const columns =
      't_sec,pos_x,pos_y,pos_z,dst_m,axial_m,cvel_mps,tofs,tvel_mps,lateral_m,off_axis_deg,yaw_err_deg,pitch_err_deg,roll_err_deg,max_ang_rate_dps,in_corridor,fuel_total_kg,is_docked,is_crashed,iss_pitch_deg,tx,ty,tz,pitch,yaw,roll,precision';

    const rows = samples.map((s) => {
      const inp = s.inputs;
      return [
        s.t.toFixed(3),
        s.pos[0].toFixed(4),
        s.pos[1].toFixed(4),
        s.pos[2].toFixed(4),
        s.dst.toFixed(3),
        s.axial.toFixed(3),
        s.cvel.toFixed(4),
        s.tofs.toFixed(4),
        s.tvel.toFixed(4),
        s.lateralDistM.toFixed(4),
        s.offAxisDeg.toFixed(3),
        s.yawErrDeg.toFixed(3),
        s.pitchErrDeg.toFixed(3),
        s.rollErrDeg.toFixed(3),
        s.maxAngRateDeg.toFixed(4),
        s.inCorridor ? '1' : '0',
        s.fuelTotalKg.toFixed(3),
        s.isDocked ? '1' : '0',
        s.isCrashed ? '1' : '0',
        THREE.MathUtils.radToDeg(s.issPitchRad ?? 0).toFixed(3),
        inp ? String(inp.tx) : '0',
        inp ? String(inp.ty) : '0',
        inp ? String(inp.tz) : '0',
        inp ? String(inp.pitch) : '0',
        inp ? String(inp.yaw) : '0',
        inp ? String(inp.roll) : '0',
        inp?.precision ? '1' : '0',
      ].join(',');
    });

    return [...headerComments, columns, ...rows].join('\n');
  }

  public static toJson(recording: FlightRecording): string {
    return JSON.stringify(recording, null, 2);
  }
}
