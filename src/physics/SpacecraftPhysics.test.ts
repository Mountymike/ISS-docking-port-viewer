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

  it('applies separate translation and rotation thrust-to-inertia multipliers', () => {
    const baseline = new SpacecraftPhysics(createPortFrame());
    const tuned = new SpacecraftPhysics(createPortFrame());
    tuned.setFlightFeelMultipliers({
      translationThrust: 2,
      translationInertia: 1,
      rotationThrust: 1,
      rotationInertia: 2,
    });

    baseline.step(neutralInputs({ translateX: 1, pitch: 1 }), 0.05);
    tuned.step(neutralInputs({ translateX: 1, pitch: 1 }), 0.05);

    expect(tuned.getState().velocity.x).toBeCloseTo(baseline.getState().velocity.x * 2, 6);
    expect(tuned.getState().angularVelocity.x).toBeCloseTo(
      baseline.getState().angularVelocity.x * 0.5,
      6
    );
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

  it('retargets KURS telemetry to another port frame while reset preserves initial spawn', () => {
    const initialPort = createPortFrame();
    const physics = new SpacecraftPhysics(initialPort);

    // Retarget to a nadir port (+Z outward = -Y world, +Y up = -Z world)
    const basis = new THREE.Matrix4().makeBasis(
      new THREE.Vector3(-1, 0, 0),
      new THREE.Vector3(0, 0, -1),
      new THREE.Vector3(0, -1, 0)
    );
    physics.setTargetDockingPort({
      position: new THREE.Vector3(0, -5.0, 20.0),
      orientation: new THREE.Quaternion().setFromRotationMatrix(basis)
    });

    physics.step(neutralInputs({ translateZ: 1 }), 0.1);
    const telem = physics.getTelemetry();

    // Moving forward (-Z world) decreases distance toward nadir port (0, -5, 20), giving +radial CVEL and +Y port drift
    expect(telem.lateralVelocityY).toBeGreaterThan(0);
    expect(telem.closingRate).toBeGreaterThan(0);
    expect(telem.range).toBeGreaterThan(100);

    physics.reset();
    const afterReset = physics.getState();
    expect(afterReset.position.z).toBeCloseTo(22.4 + SIMULATION_CONFIG.initialApproachDistance, 5);
  });

  it('computes gimbal-lock-free KURS pitch, yaw, roll, and nadir retarget errors', () => {
    const dt = 0.05;

    // Pitch down (L): target port axis is above nose (+kursPitchErrDeg)
    const pitchDown = new SpacecraftPhysics(createPortFrame());
    for (let i = 0; i < 20; i++) {
      pitchDown.step(neutralInputs({ pitch: -1 }), dt);
    }
    expect(pitchDown.getTelemetry().kursPitchErrDeg).toBeGreaterThan(0.5);

    // Yaw left (K): target port axis is to the right (+kursYawErrDeg)
    const yawLeft = new SpacecraftPhysics(createPortFrame());
    for (let i = 0; i < 20; i++) {
      yawLeft.step(neutralInputs({ yaw: 1 }), dt);
    }
    expect(yawLeft.getTelemetry().kursYawErrDeg).toBeGreaterThan(0.5);

    // Roll CW (P -> roll = -1): target up tilts CCW relative to cockpit (-kursRollErrDeg)
    const rollCw = new SpacecraftPhysics(createPortFrame());
    for (let i = 0; i < 30; i++) {
      rollCw.step(neutralInputs({ roll: -1 }), dt);
    }
    expect(rollCw.getTelemetry().kursRollErrDeg).toBeLessThan(-0.5);

    // Retarget to nadir port (+Z outward = -Y world, +Y up = -Z world) from level Zvezda attitude
    const nadirPhys = new SpacecraftPhysics(createPortFrame());
    const basis = new THREE.Matrix4().makeBasis(
      new THREE.Vector3(-1, 0, 0),
      new THREE.Vector3(0, 0, -1),
      new THREE.Vector3(0, -1, 0)
    );
    nadirPhys.setTargetDockingPort({
      position: new THREE.Vector3(0, -5.0, 20.0),
      orientation: new THREE.Quaternion().setFromRotationMatrix(basis)
    });
    const nadirTelem = nadirPhys.getTelemetry();
    expect(nadirTelem.kursPitchErrDeg).toBeCloseTo(90, 2);
    expect(nadirTelem.kursOffAxisDeg).toBeCloseTo(90, 2);
  });

  it('captures and reports DOCKED when closing within 10 cm and Slide 51 parameters', () => {
    const port = createPortFrame();
    const physics = new SpacecraftPhysics(port, {
      ...SIMULATION_CONFIG,
      initialApproachDistance: 0.14
    });

    // Gentle forward burn to reach ~0.08 m closing speed and enter <= 0.12 m capture zone
    for (let i = 0; i < 36; i++) {
      physics.step(neutralInputs({ translateZ: 1 }), 0.05);
    }
    for (let i = 0; i < 10; i++) {
      physics.step(neutralInputs(), 0.05);
    }

    const telem = physics.getTelemetry();
    expect(telem.isDocked).toBe(true);
    expect(telem.status).toBe('DOCKED');
    expect(telem.range).toBeCloseTo(0, 5);
    expect(telem.closingRate).toBe(0);

    // Further thruster commands stay locked once docked until reset()
    physics.step(neutralInputs({ translateZ: -1, pitch: 1 }), 0.05);
    expect(physics.getTelemetry().isDocked).toBe(true);

    physics.reset();
    expect(physics.getTelemetry().isDocked).toBe(false);
  });

  it('does not capture when closing speed exceeds docking limits at 10 cm', () => {
    const port = createPortFrame();
    const physics = new SpacecraftPhysics(port, {
      ...SIMULATION_CONFIG,
      initialApproachDistance: 2.0
    });

    // Heavy continuous burn exceeds 0.18 m/s capture limit before passing 0.12 m
    for (let i = 0; i < 200; i++) {
      physics.step(neutralInputs({ translateZ: 1 }), 0.05);
    }
    expect(physics.getTelemetry().isDocked).toBe(false);
  });

  it('tracks crash state, freezes kinematics on crash, and validates safe docking corridor contact', () => {
    const port = createPortFrame();
    const physics = new SpacecraftPhysics(port, {
      ...SIMULATION_CONFIG,
      initialApproachDistance: 0.18
    });

    // Stationary and aligned within safe collar zone -> safe docking contact allowed
    expect(physics.isSafeDockingApproach()).toBe(true);

    // Excessive roll rate (> 0.5 deg/s) or closing speed -> collar contact is unsafe
    for (let i = 0; i < 20; i++) {
      physics.step(neutralInputs({ roll: 1 }), 0.05);
    }
    expect(physics.isSafeDockingApproach()).toBe(false);

    physics.triggerCrash('Docking Collar HIT Zvezda (0.45 m/s)');
    const crashedTelem = physics.getTelemetry();
    expect(crashedTelem.isCrashed).toBe(true);
    expect(crashedTelem.status).toBe('CRASHED');
    expect(crashedTelem.crashReason).toContain('Zvezda');
    expect(physics.getState().velocity.length()).toBe(0);

    const frozenPos = physics.getState().position.clone();
    physics.step(neutralInputs({ translateZ: -1, pitch: 1 }), 0.05);
    expect(physics.getState().position.distanceTo(frozenPos)).toBe(0);

    physics.reset();
    expect(physics.getTelemetry().isCrashed).toBe(false);
    expect(physics.getTelemetry().crashReason).toBeNull();
    expect(physics.getTelemetry().status).toBe('DOCKING ALIGNED');
  });
});
