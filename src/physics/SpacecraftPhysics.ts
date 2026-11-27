import * as THREE from 'three';
import { SIMULATION_CONFIG, type SimulationConfig } from '../config/simulationConfig';
import type {
  ControlInputs,
  DockingPortFrame,
  DockingStatus,
  SpacecraftState,
  TelemetryData
} from './types';

/**
 * 6-DOF spacecraft kinematics solver.
 *
 * - Translation operates in the spacecraft's local reference frame with pure Newtonian
 *   momentum conservation (no drag or artificial damping).
 * - Rotation operates in rate-command / attitude-hold mode around local body axes:
 *   releasing a rotation command immediately damps that axis's angular velocity to zero.
 */
export class SpacecraftPhysics {
  private readonly dockingPort: DockingPortFrame;
  private readonly dockingPortInvQuat: THREE.Quaternion;
  private readonly config: SimulationConfig;
  private readonly state: SpacecraftState;

  // Scratch objects reused each step/telemetry call to avoid per-frame allocations.
  private readonly scratchLocalAccel = new THREE.Vector3();
  private readonly scratchWorldAccel = new THREE.Vector3();
  private readonly scratchAxis = new THREE.Vector3();
  private readonly scratchDeltaQuat = new THREE.Quaternion();
  private readonly scratchInvOrientation = new THREE.Quaternion();
  private readonly scratchRelPos = new THREE.Vector3();
  private readonly scratchLocalVel = new THREE.Vector3();
  private readonly scratchRelQuat = new THREE.Quaternion();
  private readonly scratchEuler = new THREE.Euler(0, 0, 0, 'YXZ');

  constructor(dockingPort: DockingPortFrame, config: SimulationConfig = SIMULATION_CONFIG) {
    this.dockingPort = {
      position: dockingPort.position.clone(),
      orientation: dockingPort.orientation.clone().normalize()
    };
    this.dockingPortInvQuat = this.dockingPort.orientation.clone().invert();
    this.config = config;

    this.state = {
      position: new THREE.Vector3(),
      velocity: new THREE.Vector3(),
      orientation: new THREE.Quaternion(),
      angularVelocity: new THREE.Vector3(),
      activeLinearAccelLocal: new THREE.Vector3()
    };

    this.reset();
  }

  /**
   * Resets the Soyuz to the initial approach corridor position with zero linear
   * and angular velocity, aligned squarely with the target docking port.
   */
  public reset(): void {
    const initialOffset = new THREE.Vector3(0, 0, this.config.initialApproachDistance).applyQuaternion(
      this.dockingPort.orientation
    );

    this.state.position.copy(this.dockingPort.position).add(initialOffset);
    this.state.orientation.copy(this.dockingPort.orientation);
    this.state.velocity.set(0, 0, 0);
    this.state.angularVelocity.set(0, 0, 0);
    this.state.activeLinearAccelLocal.set(0, 0, 0);
  }

  /**
   * Advances spacecraft translation and rotation by `rawDeltaTime` seconds.
   */
  public step(inputs: ControlInputs, rawDeltaTime: number): void {
    const dt = Math.min(Math.max(rawDeltaTime, 0), this.config.maxDeltaTime);
    if (dt <= 0) {
      return;
    }

    const scale = inputs.precision ? this.config.precisionScale : 1.0;

    // 1. Rate-command / attitude-hold rotation around local axes (+X right, +Y up, -Z forward).
    const rate = this.config.angularRate * scale;
    this.state.angularVelocity.set(
      inputs.pitch * rate,
      inputs.yaw * rate,
      inputs.roll * rate
    );

    const angSpeedSq = this.state.angularVelocity.lengthSq();
    if (angSpeedSq > 0) {
      const angSpeed = Math.sqrt(angSpeedSq);
      this.scratchAxis.copy(this.state.angularVelocity).divideScalar(angSpeed);
      this.scratchDeltaQuat.setFromAxisAngle(this.scratchAxis, angSpeed * dt);
      this.state.orientation.multiply(this.scratchDeltaQuat).normalize();
    }

    // 2. Momentum-conserving RCS linear acceleration in the spacecraft's local frame.
    // Forward thrust (+translateZ) accelerates along local -Z (camera look direction).
    const accel = this.config.linearAcceleration * scale;
    this.scratchLocalAccel.set(
      inputs.translateX * accel,
      inputs.translateY * accel,
      -inputs.translateZ * accel
    );
    this.state.activeLinearAccelLocal.copy(this.scratchLocalAccel);

    if (this.scratchLocalAccel.lengthSq() > 0) {
      this.scratchWorldAccel.copy(this.scratchLocalAccel).applyQuaternion(this.state.orientation);
      this.state.position
        .addScaledVector(this.state.velocity, dt)
        .addScaledVector(this.scratchWorldAccel, 0.5 * dt * dt);
      this.state.velocity.addScaledVector(this.scratchWorldAccel, dt);
    } else {
      this.state.position.addScaledVector(this.state.velocity, dt);
    }
  }

  /**
   * Returns a read-only view of the current world-space spacecraft state.
   */
  public getState(): Readonly<SpacecraftState> {
    return this.state;
  }

  /**
   * Computes relative position, velocity, and attitude telemetry for HUD presentation.
   */
  public getTelemetry(precisionMode = false): TelemetryData {
    this.scratchRelPos
      .copy(this.state.position)
      .sub(this.dockingPort.position)
      .applyQuaternion(this.dockingPortInvQuat);

    const range = this.scratchRelPos.length();

    this.scratchInvOrientation.copy(this.state.orientation).invert();
    this.scratchLocalVel.copy(this.state.velocity).applyQuaternion(this.scratchInvOrientation);

    this.scratchRelQuat.copy(this.dockingPortInvQuat).multiply(this.state.orientation);
    this.scratchEuler.setFromQuaternion(this.scratchRelQuat, 'YXZ');

    const pitchDeg = THREE.MathUtils.radToDeg(this.scratchEuler.x);
    const yawDeg = THREE.MathUtils.radToDeg(this.scratchEuler.y);
    const rollDeg = THREE.MathUtils.radToDeg(this.scratchEuler.z);

    const closingRate = -this.scratchLocalVel.z;
    const status = this.computeDockingStatus(range, pitchDeg, yawDeg, rollDeg, closingRate);

    return {
      range,
      axialDistance: this.scratchRelPos.z,
      lateralOffsetX: this.scratchRelPos.x,
      lateralOffsetY: this.scratchRelPos.y,
      closingRate,
      lateralVelocityX: this.scratchLocalVel.x,
      lateralVelocityY: this.scratchLocalVel.y,
      pitchDeg,
      yawDeg,
      rollDeg,
      pitchRateDeg: THREE.MathUtils.radToDeg(this.state.angularVelocity.x),
      yawRateDeg: THREE.MathUtils.radToDeg(this.state.angularVelocity.y),
      rollRateDeg: THREE.MathUtils.radToDeg(this.state.angularVelocity.z),
      isTranslating: this.state.activeLinearAccelLocal.lengthSq() > 0,
      isRotating: this.state.angularVelocity.lengthSq() > 0,
      precisionMode,
      status
    };
  }

  private computeDockingStatus(
    range: number,
    pitchDeg: number,
    yawDeg: number,
    rollDeg: number,
    closingRate: number
  ): DockingStatus {
    const attitudeAligned =
      Math.abs(pitchDeg) <= this.config.alignedAngleDeg &&
      Math.abs(yawDeg) <= this.config.alignedAngleDeg &&
      Math.abs(rollDeg) <= this.config.alignedAngleDeg;

    if (
      range <= this.config.alignedRangeM &&
      attitudeAligned &&
      Math.abs(closingRate) <= this.config.alignedSpeedMps
    ) {
      return 'DOCKING ALIGNED';
    }

    if (range <= this.config.proximityRangeM) {
      return 'CLOSE PROXIMITY';
    }

    return 'APPROACH';
  }
}
