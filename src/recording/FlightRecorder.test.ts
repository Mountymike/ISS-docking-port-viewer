import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PropulsionSystem } from '../physics/PropulsionSystem';
import type { ControlInputs, SpacecraftState, TelemetryData } from '../physics/types';
import {
  FlightRecorder,
  computeMaxAllowedSpeedMps,
  type FlightSample,
} from './FlightRecorder';

function makeInputs(overrides: Partial<ControlInputs> = {}): ControlInputs {
  return {
    translateX: 0,
    translateY: 0,
    translateZ: 0,
    pitch: 0,
    yaw: 0,
    roll: 0,
    precision: false,
    ...overrides,
  };
}

function makeState(z = 50): SpacecraftState {
  return {
    position: new THREE.Vector3(0, 0, z),
    velocity: new THREE.Vector3(0, 0, -0.1),
    orientation: new THREE.Quaternion(),
    angularVelocity: new THREE.Vector3(),
    activeLinearAccelLocal: new THREE.Vector3(),
  };
}

function makeTelemetry(overrides: Partial<TelemetryData> = {}): TelemetryData {
  return {
    range: 50,
    axialDistance: 50,
    lateralOffsetX: 0,
    lateralOffsetY: 0,
    closingRate: 0.1,
    lateralVelocityX: 0,
    lateralVelocityY: 0,
    pitchDeg: 0,
    yawDeg: 0,
    rollDeg: 0,
    pitchRateDeg: 0,
    yawRateDeg: 0,
    rollRateDeg: 0,
    kursYawErrDeg: 0,
    kursPitchErrDeg: 0,
    kursOffAxisDeg: 0,
    kursRollErrDeg: 0,
    isTranslating: false,
    isRotating: false,
    precisionMode: false,
    isDocked: false,
    isCrashed: false,
    crashReason: null,
    status: 'APPROACH',
    ...overrides,
  };
}

describe('FlightRecorder', () => {
  it('tracks duration, steering input bursts, fuel consumption, and manual stop', () => {
    const kds = new PropulsionSystem();
    kds.applyQuickReady();
    const recorder = new FlightRecorder();

    recorder.start({
      blockNr: 'FT2',
      callsign: 'Musterfrau_Martina',
      portId: 3,
      portLabel: '3 - Zvezda',
    });
    expect(recorder.isRecording()).toBe(true);

    // Rising edge burst 1
    recorder.recordFrame(0.05, makeState(80), makeTelemetry({ range: 80, axialDistance: 80 }), kds.getState(), makeInputs({ translateZ: 1 }));
    recorder.recordFrame(0.05, makeState(79.9), makeTelemetry({ range: 79.9, axialDistance: 79.9 }), kds.getState(), makeInputs({ translateZ: 1 }));
    // Coast
    recorder.recordFrame(0.1, makeState(79.8), makeTelemetry({ range: 79.8, axialDistance: 79.8 }), kds.getState(), makeInputs());

    // Simulate fuel burn + rising edge burst 2
    kds.consumePropellant(makeInputs({ translateZ: 1 }), 5);
    recorder.recordFrame(0.1, makeState(75), makeTelemetry({ range: 75, axialDistance: 75 }), kds.getState(), makeInputs({ yaw: 1 }));

    const rec = recorder.stop();
    expect(recorder.isRecording()).toBe(false);
    expect(rec).not.toBeNull();
    expect(rec!.samples.length).toBeGreaterThanOrEqual(2);
    expect(rec!.evaluation.steeringInputCount).toBe(2);
    expect(rec!.evaluation.steeringActiveSec).toBeCloseTo(0.2, 5);
    expect(rec!.evaluation.fuelUsedKg).toBeGreaterThan(0.5);
    expect(rec!.evaluation.docked).toBe(false);
    expect(rec!.evaluation.grade).toBe('NEEDS WORK');
  });

  it('auto-completes when docked and rewards nominal corridor/speed flight over penalized flight', () => {
    const kds = new PropulsionSystem();
    kds.applyQuickReady();

    // Nominal clean approach finishing docked
    const cleanRec = new FlightRecorder();
    cleanRec.start({ blockNr: 'FT1', callsign: 'Good_Pilot', portId: 3, portLabel: '3 - Zvezda' });
    cleanRec.recordFrame(0.1, makeState(15), makeTelemetry({ range: 15, axialDistance: 15, closingRate: 0.1 }), kds.getState(), makeInputs());
    const finished = cleanRec.recordFrame(
      0.1,
      makeState(0),
      makeTelemetry({ range: 0, axialDistance: 0, closingRate: 0, isDocked: true, status: 'DOCKED' }),
      kds.getState(),
      makeInputs()
    );

    expect(finished).not.toBeNull();
    expect(cleanRec.isRecording()).toBe(false);
    expect(finished!.evaluation.docked).toBe(true);
    expect(finished!.evaluation.score).toBe(100);
    expect(finished!.evaluation.grade).toBe('EXCELLENT');

    // Overspeed + outside corridor approach
    const sloppyRec = new FlightRecorder();
    sloppyRec.start({ blockNr: 'FT1', callsign: 'Sloppy_Pilot', portId: 3, portLabel: '3 - Zvezda' });
    sloppyRec.recordFrame(
      0.1,
      makeState(15),
      makeTelemetry({
        range: 15,
        axialDistance: 15,
        lateralOffsetX: 5.0,
        closingRate: 1.2,
        kursOffAxisDeg: 6.0,
      }),
      kds.getState(),
      makeInputs()
    );
    const sloppyFinished = sloppyRec.stop();
    expect(sloppyFinished!.evaluation.corridorCompliancePct).toBe(0);
    expect(sloppyFinished!.evaluation.speedCompliancePct).toBe(0);
    expect(sloppyFinished!.evaluation.score).toBeLessThan(35);

    // Crash auto-completes with score 0 and crashed=true
    const crashRec = new FlightRecorder();
    crashRec.start({ blockNr: 'FT1', callsign: 'Crash_Test', portId: 3, portLabel: '3 - Zvezda' });
    const crashed = crashRec.recordFrame(
      0.1,
      makeState(0.5),
      makeTelemetry({
        range: 0.5,
        axialDistance: 0.5,
        isCrashed: true,
        crashReason: 'Orbital Module HIT Zvezda (0.45 m/s)',
        status: 'CRASHED',
      }),
      kds.getState(),
      makeInputs()
    );
    expect(crashed).not.toBeNull();
    expect(crashRec.isRecording()).toBe(false);
    expect(crashed!.evaluation.crashed).toBe(true);
    expect(crashed!.evaluation.docked).toBe(false);
    expect(crashed!.evaluation.score).toBe(0);
    expect(crashed!.evaluation.grade).toBe('NEEDS WORK');
  });

  it('interpolates midpoint position and quaternion smoothly and exports valid CSV/JSON', () => {
    const q0 = new THREE.Quaternion();
    const q1 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);

    const makeSample = (t: number, x: number, q: THREE.Quaternion): FlightSample => ({
      t,
      pos: [x, 0, 10],
      quat: [q.x, q.y, q.z, q.w],
      vel: [0, 0, 0],
      dst: 10,
      axial: 10,
      cvel: 0,
      tofs: 0,
      tvel: 0,
      lateralDistM: 0,
      lateralOffsetX: 0,
      lateralOffsetY: 0,
      lateralVelocityX: 0,
      lateralVelocityY: 0,
      offAxisDeg: 0,
      yawErrDeg: 0,
      pitchErrDeg: 0,
      rollErrDeg: 0,
      maxAngRateDeg: 0,
      inCorridor: true,
      fuelTotalKg: 1000,
      isTranslating: false,
      isRotating: false,
      isDocked: false,
    });

    const samples = [makeSample(0, 0, q0), makeSample(2, 10, q1)];
    const mid = FlightRecorder.interpolateSample(samples, 1);

    expect(mid.position.x).toBeCloseTo(5, 5);
    expect(mid.position.z).toBeCloseTo(10, 5);
    const expectedMidQ = q0.clone().slerp(q1, 0.5);
    expect(mid.quaternion.angleTo(expectedMidQ)).toBeCloseTo(0, 5);
    expect(mid.issPitchRad).toBe(0);

    const kds = new PropulsionSystem();
    const recorder = new FlightRecorder();
    recorder.start({ blockNr: 'FT3', callsign: 'Test_User', portId: 4, portLabel: '4 - Rasswet' });
    recorder.recordFrame(0.1, makeState(40), makeTelemetry({ range: 40, axialDistance: 40 }), kds.getState(), makeInputs());
    const rec = recorder.stop()!;

    const csv = FlightRecorder.toCsv(rec);
    expect(csv).toContain('# Block: FT3 | Callsign: Test_User | TargetPort: 4 - Rasswet');
    expect(csv).toContain('t_sec,pos_x,pos_y,pos_z');

    const parsed = JSON.parse(FlightRecorder.toJson(rec));
    expect(parsed.meta.blockNr).toBe('FT3');
    expect(parsed.samples).toHaveLength(1);
  });

  it('computes max allowed closing speed and latches sub-interval pilot inputs into CSV', () => {
    expect(computeMaxAllowedSpeedMps(10)).toBeCloseTo(0.1, 5);
    expect(computeMaxAllowedSpeedMps(20)).toBeCloseTo(0.1, 5);
    expect(computeMaxAllowedSpeedMps(100)).toBeCloseTo(0.5, 5);
    expect(computeMaxAllowedSpeedMps(200)).toBeCloseTo(1.0, 5);

    const kds = new PropulsionSystem();
    const recorder = new FlightRecorder();
    recorder.start({ blockNr: 'FT4', callsign: 'Input_Test', portId: 3, portLabel: '3 - Zvezda' });

    const state = makeState(50);
    const telemetry = makeTelemetry({ range: 50, axialDistance: 50 });

    // t = 0: initial sample with zero inputs
    recorder.recordFrame(0, state, telemetry, kds.getState(), makeInputs());
    // t = 0.04: sub-interval tap on translateX, yaw, precision
    recorder.recordFrame(
      0.04,
      state,
      telemetry,
      kds.getState(),
      makeInputs({ translateX: 1, yaw: -1, precision: true })
    );
    // t = 0.10: released on current frame, latched inputs should be captured in sample[1]
    recorder.recordFrame(0.06, state, telemetry, kds.getState(), makeInputs());

    const rec = recorder.stop()!;
    expect(rec.samples).toHaveLength(2);
    expect(rec.samples[0].inputs).toEqual({
      tx: 0,
      ty: 0,
      tz: 0,
      pitch: 0,
      yaw: 0,
      roll: 0,
      precision: false,
    });
    expect(rec.samples[1].inputs).toEqual({
      tx: 1,
      ty: 0,
      tz: 0,
      pitch: 0,
      yaw: -1,
      roll: 0,
      precision: true,
    });

    const csv = FlightRecorder.toCsv(rec);
    expect(csv).toContain(',iss_pitch_deg,tx,ty,tz,pitch,yaw,roll,precision');
    expect(csv).toContain(',1,0,0,0,-1,0,1');
  });

  it('records and interpolates ISS pitch rotation across samples and exports iss_pitch_deg', () => {
    const kds = new PropulsionSystem();
    const recorder = new FlightRecorder();
    recorder.start({ blockNr: 'C006FT', callsign: 'Pitch_Test', portId: 3, portLabel: '3 - Zvezda' });

    const state = makeState(50);
    const telemetry = makeTelemetry({ range: 50, axialDistance: 50 });

    recorder.recordFrame(0, state, telemetry, kds.getState(), makeInputs(), 0.2);
    recorder.recordFrame(0.15, state, telemetry, kds.getState(), makeInputs(), 0.5);
    const rec = recorder.stop()!;

    expect(rec.samples).toHaveLength(2);
    expect(rec.samples[0].issPitchRad).toBeCloseTo(0.2, 5);
    expect(rec.samples[1].issPitchRad).toBeCloseTo(0.5, 5);

    const mid = FlightRecorder.interpolateSample(rec.samples, 0.075);
    expect(mid.issPitchRad).toBeCloseTo(0.35, 5);

    const csv = FlightRecorder.toCsv(rec);
    expect(csv).toContain(',iss_pitch_deg,');
    expect(csv).toContain(THREE.MathUtils.radToDeg(0.5).toFixed(3));
  });
});
