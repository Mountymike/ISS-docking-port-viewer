import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { SIMULATION_CONFIG } from '../config/simulationConfig';
import { SpacecraftPhysics } from './SpacecraftPhysics';
import type { ControlInputs, DockingPortFrame } from './types';

function neutralInputs(overrides: Partial<ControlInputs> = {}): ControlInputs {
  return {
    translateX: 0,
    translateY: 0,
    translateZ: 0,
    pitch: 0,
    yaw: 0,
    roll: 0,
    precision: false,
    ...overrides
  };
}

function createPortFrame(): DockingPortFrame {
  return {
    position: new THREE.Vector3(0, 0, 22.4),
    orientation: new THREE.Quaternion()
  };
}

describe('SpacecraftPhysics', () => {
  it('places spacecraft 100 m out on +Z corridor with zero velocity on init and reset', () => {
    const port = createPortFrame();
    const physics = new SpacecraftPhysics(port);

    const initial = physics.getState();
    expect(initial.position.x).toBeCloseTo(0, 6);
    expect(initial.position.y).toBeCloseTo(0, 6);
    expect(initial.position.z).toBeCloseTo(122.4, 6);
    expect(initial.velocity.length()).toBe(0);
    expect(initial.angularVelocity.length()).toBe(0);

    for (let i = 0; i < 20; i++) {
      physics.step(
        neutralInputs({ translateX: 1, translateZ: 1, pitch: 1, yaw: -1 }),
        0.05
      );
    }
    expect(physics.getState().velocity.length()).toBeGreaterThan(0);
    expect(physics.getState().angularVelocity.length()).toBeGreaterThan(0);

    physics.reset();
    const afterReset = physics.getState();
    expect(afterReset.position.x).toBeCloseTo(0, 6);
    expect(afterReset.position.y).toBeCloseTo(0, 6);
    expect(afterReset.position.z).toBeCloseTo(122.4, 6);
    expect(afterReset.velocity.length()).toBe(0);
    expect(afterReset.angularVelocity.length()).toBe(0);
    expect(afterReset.orientation.equals(port.orientation)).toBe(true);
  });

  it('conserves linear momentum with zero drag when thrusters are released', () => {
    const physics = new SpacecraftPhysics(createPortFrame());
    const dt = 0.05;

    for (let i = 0; i < 20; i++) {
      physics.step(neutralInputs({ translateX: 1, translateY: 1, translateZ: 1 }), dt);
    }

    const expectedSpeedPerAxis = SIMULATION_CONFIG.linearAcceleration * 1.0;
    const stateAfterBurn = physics.getState();
    expect(stateAfterBurn.velocity.x).toBeCloseTo(expectedSpeedPerAxis, 5);
    expect(stateAfterBurn.velocity.y).toBeCloseTo(expectedSpeedPerAxis, 5);
    expect(stateAfterBurn.velocity.z).toBeCloseTo(-expectedSpeedPerAxis, 5);

    const savedVel = stateAfterBurn.velocity.clone();
    const savedPos = stateAfterBurn.position.clone();

    for (let i = 0; i < 40; i++) {
      physics.step(neutralInputs(), dt);
    }

    const stateAfterCoast = physics.getState();
    expect(stateAfterCoast.velocity.x).toBeCloseTo(savedVel.x, 6);
    expect(stateAfterCoast.velocity.y).toBeCloseTo(savedVel.y, 6);
    expect(stateAfterCoast.velocity.z).toBeCloseTo(savedVel.z, 6);
    expect(stateAfterCoast.position.x).toBeCloseTo(savedPos.x + savedVel.x * 2.0, 5);
    expect(stateAfterCoast.position.y).toBeCloseTo(savedPos.y + savedVel.y * 2.0, 5);
    expect(stateAfterCoast.position.z).toBeCloseTo(savedPos.z + savedVel.z * 2.0, 5);
  });

  it('applies linear thrust in the spacecraft local frame after yaw rotation', () => {
    const physics = new SpacecraftPhysics(createPortFrame());
    const dt = 0.05;

    // Spin up yaw left and coast to zero angular velocity
    for (let i = 0; i < 80; i++) {
      physics.step(neutralInputs({ yaw: 1 }), dt);
    }
    for (let i = 0; i < 40; i++) {
      physics.step(neutralInputs(), dt);
    }
    expect(physics.getState().angularVelocity.length()).toBe(0);

    const expectedForward = new THREE.Vector3(0, 0, -1).applyQuaternion(
      physics.getState().orientation
    );
    expect(expectedForward.x).toBeLessThan(-0.1);

    for (let i = 0; i < 10; i++) {
      physics.step(neutralInputs({ translateZ: 1 }), dt);
    }

    const velDir = physics.getState().velocity.clone().normalize();
    expect(velDir.dot(expectedForward)).toBeCloseTo(1.0, 5);
  });

  it('respects local pitch, yaw, and roll sign conventions and caps roll slower than pitch/yaw', () => {
    // Pitch up (O): forward (0,0,-1) tilts toward +Y
    const pitchPhys = new SpacecraftPhysics(createPortFrame());
    pitchPhys.step(neutralInputs({ pitch: 1 }), 0.05);
    const forwardAfterPitch = new THREE.Vector3(0, 0, -1).applyQuaternion(
      pitchPhys.getState().orientation
    );
    expect(forwardAfterPitch.y).toBeGreaterThan(0);
    expect(forwardAfterPitch.x).toBeCloseTo(0, 6);

    // Yaw left (K): forward (0,0,-1) turns toward -X
    const yawPhys = new SpacecraftPhysics(createPortFrame());
    yawPhys.step(neutralInputs({ yaw: 1 }), 0.05);
    const forwardAfterYaw = new THREE.Vector3(0, 0, -1).applyQuaternion(
      yawPhys.getState().orientation
    );
    expect(forwardAfterYaw.x).toBeLessThan(0);
    expect(forwardAfterYaw.y).toBeCloseTo(0, 6);

    // Roll CCW (I -> roll = +1): up (0,1,0) tilts toward -X
    const rollCcwPhys = new SpacecraftPhysics(createPortFrame());
    rollCcwPhys.step(neutralInputs({ roll: 1 }), 0.05);
    const upAfterRollCcw = new THREE.Vector3(0, 1, 0).applyQuaternion(
      rollCcwPhys.getState().orientation
    );
    expect(upAfterRollCcw.x).toBeLessThan(0);
    expect(upAfterRollCcw.z).toBeCloseTo(0, 6);

    // Roll spins up more slowly and caps at a lower max rate than pitch/yaw
    const comparePhys = new SpacecraftPhysics(createPortFrame());
    for (let i = 0; i < 80; i++) {
      comparePhys.step(neutralInputs({ pitch: 1, roll: 1 }), 0.05);
    }
    const rates = comparePhys.getState().angularVelocity;
    expect(rates.x).toBeCloseTo(SIMULATION_CONFIG.maxPitchYawRate, 5);
    expect(rates.z).toBeCloseTo(SIMULATION_CONFIG.maxRollRate, 5);
    expect(rates.z).toBeLessThan(rates.x);
  });

  it('models rotational inertia on spin-up and finite-torque attitude-hold arrest on release', () => {
    const physics = new SpacecraftPhysics(createPortFrame());
    const dt = 0.05;

    // One step of roll accelerates gradually rather than jumping straight to max rate
    physics.step(neutralInputs({ roll: 1 }), dt);
    const afterFirstStep = physics.getState().angularVelocity.z;
    expect(afterFirstStep).toBeCloseTo(SIMULATION_CONFIG.rollAngularAccel * dt, 6);
    expect(afterFirstStep).toBeLessThan(SIMULATION_CONFIG.maxRollRate);

    // Build full roll rate
    for (let i = 0; i < 70; i++) {
      physics.step(neutralInputs({ roll: 1 }), dt);
    }
    expect(physics.getState().angularVelocity.z).toBeCloseTo(SIMULATION_CONFIG.maxRollRate, 5);

    // Releasing roll key preserves partial inertia immediately, then damps smoothly to exact 0
    physics.step(neutralInputs(), dt);
    const afterOneDamp = physics.getState().angularVelocity.z;
    expect(afterOneDamp).toBeGreaterThan(0);
    expect(afterOneDamp).toBeLessThan(SIMULATION_CONFIG.maxRollRate);

    for (let i = 0; i < 50; i++) {
      physics.step(neutralInputs(), dt);
    }
    expect(physics.getState().angularVelocity.length()).toBe(0);

    const settledOrientation = physics.getState().orientation.clone();
    physics.step(neutralInputs(), dt);
    expect(physics.getState().orientation.equals(settledOrientation)).toBe(true);
  });

  it('computes accurate range, closing rate, lateral velocity, and docking alignment telemetry', () => {
    const port = createPortFrame();
    const physics = new SpacecraftPhysics(port);

    const t0 = physics.getTelemetry();
    expect(t0.range).toBeCloseTo(100, 5);
    expect(t0.closingRate).toBe(0);
    expect(t0.status).toBe('APPROACH');

    physics.step(neutralInputs({ translateZ: 1, translateX: 1, precision: true }), 0.05);
    const t1 = physics.getTelemetry(true);
    expect(t1.closingRate).toBeCloseTo(
      SIMULATION_CONFIG.linearAcceleration * SIMULATION_CONFIG.precisionScale * 0.05,
      5
    );
    expect(t1.lateralVelocityX).toBeCloseTo(
      SIMULATION_CONFIG.linearAcceleration * SIMULATION_CONFIG.precisionScale * 0.05,
      5
    );
    expect(t1.precisionMode).toBe(true);
    expect(t1.isTranslating).toBe(true);
  });
});
