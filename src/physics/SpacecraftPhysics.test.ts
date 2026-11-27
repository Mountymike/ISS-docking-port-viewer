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

    // Move and rotate away from initial state
    for (let i = 0; i < 20; i++) {
      physics.step(
        neutralInputs({ translateX: 1, translateZ: 1, pitch: 1, yaw: -1 }),
        0.05
      );
    }
    expect(physics.getState().velocity.length()).toBeGreaterThan(0);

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

    // Thrust forward (E) and up (W) and right (D) for 1 second (20 steps)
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

    // Coast for 2 seconds with zero input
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
    const dt = 0.02;
    const targetYawRad = Math.PI / 2;
    const totalYawTime = targetYawRad / SIMULATION_CONFIG.angularRate;
    const steps = Math.round(totalYawTime / dt);
    const exactDt = totalYawTime / steps;

    for (let i = 0; i < steps; i++) {
      physics.step(neutralInputs({ yaw: 1 }), exactDt);
    }

    // Forward (-Z local) after +90 deg yaw left should point toward world -X.
    for (let i = 0; i < 10; i++) {
      physics.step(neutralInputs({ translateZ: 1 }), 0.05);
    }

    const vel = physics.getState().velocity;
    expect(vel.x).toBeLessThan(-0.25);
    expect(Math.abs(vel.z)).toBeLessThan(1e-4);
    expect(Math.abs(vel.y)).toBeLessThan(1e-6);
  });

  it('respects local pitch (I), yaw (J), and roll (U) sign conventions', () => {
    // Pitch up (I): forward (0,0,-1) tilts toward +Y
    const pitchPhys = new SpacecraftPhysics(createPortFrame());
    pitchPhys.step(neutralInputs({ pitch: 1 }), 0.05);
    const forwardAfterPitch = new THREE.Vector3(0, 0, -1).applyQuaternion(
      pitchPhys.getState().orientation
    );
    expect(forwardAfterPitch.y).toBeGreaterThan(0);
    expect(forwardAfterPitch.x).toBeCloseTo(0, 6);

    // Yaw left (J): forward (0,0,-1) turns toward -X
    const yawPhys = new SpacecraftPhysics(createPortFrame());
    yawPhys.step(neutralInputs({ yaw: 1 }), 0.05);
    const forwardAfterYaw = new THREE.Vector3(0, 0, -1).applyQuaternion(
      yawPhys.getState().orientation
    );
    expect(forwardAfterYaw.x).toBeLessThan(0);
    expect(forwardAfterYaw.y).toBeCloseTo(0, 6);

    // Roll CCW (U): up (0,1,0) tilts toward -X
    const rollPhys = new SpacecraftPhysics(createPortFrame());
    rollPhys.step(neutralInputs({ roll: 1 }), 0.05);
    const upAfterRoll = new THREE.Vector3(0, 1, 0).applyQuaternion(
      rollPhys.getState().orientation
    );
    expect(upAfterRoll.x).toBeLessThan(0);
    expect(upAfterRoll.z).toBeCloseTo(0, 6);
  });

  it('immediately damps angular velocity to zero when rotation keys are released', () => {
    const physics = new SpacecraftPhysics(createPortFrame());

    physics.step(neutralInputs({ pitch: 1, yaw: -1, roll: 1 }), 0.05);
    expect(physics.getState().angularVelocity.length()).toBeGreaterThan(0);
    const heldOrientation = physics.getState().orientation.clone();

    // Release rotation keys
    physics.step(neutralInputs(), 0.05);
    expect(physics.getState().angularVelocity.length()).toBe(0);
    expect(physics.getState().orientation.equals(heldOrientation)).toBe(true);

    physics.step(neutralInputs(), 0.05);
    expect(physics.getState().orientation.equals(heldOrientation)).toBe(true);
  });

  it('computes accurate range, closing rate, lateral velocity, and docking alignment telemetry', () => {
    const port = createPortFrame();
    const physics = new SpacecraftPhysics(port);

    // Initial telemetry
    const t0 = physics.getTelemetry();
    expect(t0.range).toBeCloseTo(100, 5);
    expect(t0.closingRate).toBe(0);
    expect(t0.status).toBe('APPROACH');

    // Accelerate forward and slightly right
    physics.step(neutralInputs({ translateZ: 1, translateX: 1 }), 0.05);
    const t1 = physics.getTelemetry(true);
    expect(t1.closingRate).toBeCloseTo(SIMULATION_CONFIG.linearAcceleration * 0.05, 5);
    expect(t1.lateralVelocityX).toBeCloseTo(SIMULATION_CONFIG.linearAcceleration * 0.05, 5);
    expect(t1.precisionMode).toBe(true);
    expect(t1.isTranslating).toBe(true);
  });
});
