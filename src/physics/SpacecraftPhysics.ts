import * as THREE from 'three';
import { SIMULATION_CONFIG, type SimulationConfig } from '../config/simulationConfig';
import type {
  AxisInput,
  ControlInputs,
  DockingPortFrame,
  DockingStatus,
  FlightFeelMultipliers,
  SpacecraftState,
  TelemetryData
} from './types';

export interface SpacecraftInitialPose {
  position: THREE.Vector3;
  orientation: THREE.Quaternion;
  velocity: THREE.Vector3;
  angularVelocity: THREE.Vector3;
}

/**
 * 6-DOF spacecraft kinematics solver with realistic translational and rotational inertia.
 *
 * - Translation operates in the spacecraft's local reference frame with pure Newtonian
 *   momentum conservation (no drag or artificial damping).
 * - Rotation operates in inertial rate-command / attitude-hold mode around local body axes:
 *   thruster torque ramps angular velocity smoothly toward the commanded rate, and releasing
 *   a rotation key engages finite-torque attitude-hold damping back to zero.
 */
export class SpacecraftPhysics {
  private readonly initialDockingPort: DockingPortFrame;
  private targetDockingPort: DockingPortFrame;
  private targetDockingPortInvQuat: THREE.Quaternion;
  private readonly config: SimulationConfig;
  private readonly state: SpacecraftState;
  private customInitialPose: SpacecraftInitialPose | null = null;
  private docked = false;
  private crashed = false;
  private crashReason: string | null = null;
  private flightFeel: FlightFeelMultipliers = {
    translationThrust: 1,
    translationInertia: 1,
    rotationThrust: 1,
    rotationInertia: 1
  };

  // Scratch objects reused each step/telemetry call to avoid per-frame allocations.
  private readonly scratchPrevOmega = new THREE.Vector3();
  private readonly scratchMidOmega = new THREE.Vector3();
  private readonly scratchLocalAccel = new THREE.Vector3();
  private readonly scratchWorldAccel = new THREE.Vector3();
  private readonly scratchAxis = new THREE.Vector3();
  private readonly scratchDeltaQuat = new THREE.Quaternion();
  private readonly scratchRelPos = new THREE.Vector3();
  private readonly scratchRelVel = new THREE.Vector3();
  private readonly scratchPortVel = new THREE.Vector3();
  private readonly scratchRelOmega = new THREE.Vector3();
  private readonly scratchPortOmegaLocal = new THREE.Vector3();
  private readonly scratchRelQuat = new THREE.Quaternion();
  private readonly scratchEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly scratchInvShipQuat = new THREE.Quaternion();
  private readonly scratchPortInward = new THREE.Vector3();
  private readonly scratchPortUp = new THREE.Vector3();

  constructor(dockingPort: DockingPortFrame, config: SimulationConfig = SIMULATION_CONFIG) {
    this.initialDockingPort = {
      position: dockingPort.position.clone(),
      orientation: dockingPort.orientation.clone().normalize(),
      portVelocity: dockingPort.portVelocity?.clone(),
      portAngularVelocity: dockingPort.portAngularVelocity?.clone(),
      allowCapture: dockingPort.allowCapture ?? true
    };
    this.targetDockingPort = {
      position: this.initialDockingPort.position.clone(),
      orientation: this.initialDockingPort.orientation.clone(),
      portVelocity: this.initialDockingPort.portVelocity?.clone(),
      portAngularVelocity: this.initialDockingPort.portAngularVelocity?.clone(),
      allowCapture: this.initialDockingPort.allowCapture
    };
    this.targetDockingPortInvQuat = this.targetDockingPort.orientation.clone().invert();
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
   * Retargets KURS / docking telemetry onto another ISS port frame while keeping
   * the initial spawn/reset position unchanged.
   */
  public setTargetDockingPort(frame: DockingPortFrame): void {
    this.targetDockingPort = {
      position: frame.position.clone(),
      orientation: frame.orientation.clone().normalize(),
      portVelocity: frame.portVelocity?.clone(),
      portAngularVelocity: frame.portAngularVelocity?.clone(),
      allowCapture: frame.allowCapture ?? true
    };
    this.targetDockingPortInvQuat = this.targetDockingPort.orientation.clone().invert();
    if (this.docked) {
      this.state.position.copy(this.targetDockingPort.position);
      this.state.orientation.copy(this.targetDockingPort.orientation);
    }
  }

  /**
   * Stores and immediately applies a scenario initial position, attitude, and drift velocity.
   * Subsequent `reset()` calls return the Soyuz to this scenario start until cleared.
   */
  public setScenarioInitialPose(pose: SpacecraftInitialPose): void {
    this.customInitialPose = {
      position: pose.position.clone(),
      orientation: pose.orientation.clone().normalize(),
      velocity: pose.velocity.clone(),
      angularVelocity: pose.angularVelocity.clone()
    };
    this.reset();
  }

  /**
   * Clears any custom scenario starting condition and restores the default 100 m Zvezda pose.
   */
  public clearScenarioInitialPose(): void {
    this.customInitialPose = null;
    this.reset();
  }

  /**
   * Resets the Soyuz to the active scenario start (or default 100 m Zvezda approach).
   */
  public reset(): void {
    this.docked = false;
    this.crashed = false;
    this.crashReason = null;
    if (this.customInitialPose) {
      this.state.position.copy(this.customInitialPose.position);
      this.state.orientation.copy(this.customInitialPose.orientation);
      this.state.velocity.copy(this.customInitialPose.velocity);
      this.state.angularVelocity.copy(this.customInitialPose.angularVelocity);
      this.state.activeLinearAccelLocal.set(0, 0, 0);
      return;
    }

    const initialOffset = new THREE.Vector3(0, 0, this.config.initialApproachDistance).applyQuaternion(
      this.initialDockingPort.orientation
    );

    this.state.position.copy(this.initialDockingPort.position).add(initialOffset);
    this.state.orientation.copy(this.initialDockingPort.orientation);
    this.state.velocity.set(0, 0, 0);
    this.state.angularVelocity.set(0, 0, 0);
    this.state.activeLinearAccelLocal.set(0, 0, 0);
  }

  public setFlightFeelMultipliers(multipliers: FlightFeelMultipliers): void {
    this.flightFeel = { ...multipliers };
  }

  /**
   * Advances spacecraft translation and rotation by `rawDeltaTime` seconds.
   */
  public step(inputs: ControlInputs, rawDeltaTime: number, attitudeHoldActive = true): void {
    if (this.docked || this.crashed) {
      return;
    }

    const dt = Math.min(Math.max(rawDeltaTime, 0), this.config.maxDeltaTime);
    if (dt <= 0) {
      return;
    }

    const scale = inputs.precision ? this.config.precisionScale : 1.0;
    const rotationAccel =
      (this.flightFeel.rotationThrust / this.flightFeel.rotationInertia) * scale;
    const rotationDamping = attitudeHoldActive
      ? this.flightFeel.rotationThrust / this.flightFeel.rotationInertia
      : 0;

    // 1. Inertial rate-command / finite-torque attitude-hold rotation around local axes.
    this.scratchPrevOmega.copy(this.state.angularVelocity);

    const nextPitchRate = this.stepAngularAxis(
      this.state.angularVelocity.x,
      inputs.pitch,
      this.config.maxPitchYawRate * scale,
      this.config.pitchYawAngularAccel * rotationAccel,
      this.config.pitchYawDampingAccel * rotationDamping,
      dt
    );
    const nextYawRate = this.stepAngularAxis(
      this.state.angularVelocity.y,
      inputs.yaw,
      this.config.maxPitchYawRate * scale,
      this.config.pitchYawAngularAccel * rotationAccel,
      this.config.pitchYawDampingAccel * rotationDamping,
      dt
    );
    const nextRollRate = this.stepAngularAxis(
      this.state.angularVelocity.z,
      inputs.roll,
      this.config.maxRollRate * scale,
      this.config.rollAngularAccel * rotationAccel,
      this.config.rollDampingAccel * rotationDamping,
      dt
    );

    this.state.angularVelocity.set(nextPitchRate, nextYawRate, nextRollRate);

    // Midpoint angular velocity integration preserves smooth rotational inertia.
    this.scratchMidOmega
      .copy(this.scratchPrevOmega)
      .add(this.state.angularVelocity)
      .multiplyScalar(0.5);

    const angSpeedSq = this.scratchMidOmega.lengthSq();
    if (angSpeedSq > 0) {
      const angSpeed = Math.sqrt(angSpeedSq);
      this.scratchAxis.copy(this.scratchMidOmega).divideScalar(angSpeed);
      this.scratchDeltaQuat.setFromAxisAngle(this.scratchAxis, angSpeed * dt);
      this.state.orientation.multiply(this.scratchDeltaQuat).normalize();
    }

    // 2. Momentum-conserving RCS linear acceleration in the spacecraft's local frame.
    // Forward thrust (+translateZ) accelerates along local -Z (camera look direction).
    const accel =
      this.config.linearAcceleration *
      (this.flightFeel.translationThrust / this.flightFeel.translationInertia) *
      scale;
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

    this.checkDockingCapture();
  }

  /**
   * Captures and locks the spacecraft to the target port when within ~10 cm
   * of port contact and inside Lecture Slide 51 flight limits.
   */
  private checkDockingCapture(): void {
    if (this.targetDockingPort.allowCapture === false) {
      return;
    }

    this.scratchRelPos
      .copy(this.state.position)
      .sub(this.targetDockingPort.position)
      .applyQuaternion(this.targetDockingPortInvQuat);

    const axialDistance = this.scratchRelPos.z;
    if (axialDistance > 0.12 || axialDistance < -0.05) {
      return;
    }

    const lateralDistM = Math.hypot(this.scratchRelPos.x, this.scratchRelPos.y);
    if (lateralDistM > 0.15) {
      return;
    }

    const range = this.scratchRelPos.length();
    this.scratchRelVel.copy(this.state.velocity);
    if (this.targetDockingPort.portVelocity) {
      this.scratchRelVel.sub(this.targetDockingPort.portVelocity);
    }
    this.scratchPortVel.copy(this.scratchRelVel).applyQuaternion(this.targetDockingPortInvQuat);
    const closingRate =
      range > 1e-4 ? -this.scratchRelPos.dot(this.scratchPortVel) / range : -this.scratchPortVel.z;
    const lateralSpeed = Math.hypot(this.scratchPortVel.x, this.scratchPortVel.y);
    if (closingRate < -0.02 || closingRate > 0.18 || lateralSpeed > 0.12) {
      return;
    }

    this.scratchInvShipQuat.copy(this.state.orientation).invert();
    this.scratchPortInward
      .set(0, 0, -1)
      .applyQuaternion(this.targetDockingPort.orientation)
      .applyQuaternion(this.scratchInvShipQuat);
    const offAxisDeg = THREE.MathUtils.radToDeg(
      Math.acos(THREE.MathUtils.clamp(-this.scratchPortInward.z, -1, 1))
    );

    this.scratchPortUp
      .set(0, 1, 0)
      .applyQuaternion(this.targetDockingPort.orientation)
      .applyQuaternion(this.scratchInvShipQuat);
    const rollErrDeg =
      Math.hypot(this.scratchPortUp.x, this.scratchPortUp.y) > 1e-4
        ? THREE.MathUtils.radToDeg(Math.atan2(this.scratchPortUp.x, this.scratchPortUp.y))
        : 0;
    if (offAxisDeg > 4.0 || Math.abs(rollErrDeg) > 4.0) {
      return;
    }

    this.scratchRelOmega.copy(this.state.angularVelocity);
    if (this.targetDockingPort.portAngularVelocity) {
      this.scratchPortOmegaLocal
        .copy(this.targetDockingPort.portAngularVelocity)
        .applyQuaternion(this.scratchInvShipQuat);
      this.scratchRelOmega.sub(this.scratchPortOmegaLocal);
    }

    const pitchRateDeg = Math.abs(THREE.MathUtils.radToDeg(this.scratchRelOmega.x));
    const yawRateDeg = Math.abs(THREE.MathUtils.radToDeg(this.scratchRelOmega.y));
    const rollRateDeg = Math.abs(THREE.MathUtils.radToDeg(this.scratchRelOmega.z));
    if (pitchRateDeg > 0.5 || yawRateDeg > 0.5 || rollRateDeg > 0.5) {
      return;
    }

    this.docked = true;
    this.state.position.copy(this.targetDockingPort.position);
    this.state.orientation.copy(this.targetDockingPort.orientation);
    this.state.velocity.set(0, 0, 0);
    this.state.angularVelocity.set(0, 0, 0);
    this.state.activeLinearAccelLocal.set(0, 0, 0);
  }

  /**
   * Freezes spacecraft state and records a hull/docking collision crash.
   */
  public triggerCrash(reason: string): void {
    if (this.docked || this.crashed) {
      return;
    }
    this.crashed = true;
    this.crashReason = reason;
    this.state.velocity.set(0, 0, 0);
    this.state.angularVelocity.set(0, 0, 0);
    this.state.activeLinearAccelLocal.set(0, 0, 0);
  }

  /**
   * Returns true while the Soyuz is approaching the active target port within safe docking
   * collar tolerances so soft collar mating captures cleanly without triggering a crash.
   */
  public isSafeDockingApproach(): boolean {
    if (this.targetDockingPort.allowCapture === false) {
      return false;
    }

    this.scratchRelPos
      .copy(this.state.position)
      .sub(this.targetDockingPort.position)
      .applyQuaternion(this.targetDockingPortInvQuat);

    const axialDistance = this.scratchRelPos.z;
    if (axialDistance > 0.22 || axialDistance < -0.08) {
      return false;
    }

    const lateralDistM = Math.hypot(this.scratchRelPos.x, this.scratchRelPos.y);
    if (lateralDistM > 0.15) {
      return false;
    }

    const range = this.scratchRelPos.length();
    this.scratchRelVel.copy(this.state.velocity);
    if (this.targetDockingPort.portVelocity) {
      this.scratchRelVel.sub(this.targetDockingPort.portVelocity);
    }
    this.scratchPortVel.copy(this.scratchRelVel).applyQuaternion(this.targetDockingPortInvQuat);
    const closingRate =
      range > 1e-4 ? -this.scratchRelPos.dot(this.scratchPortVel) / range : -this.scratchPortVel.z;
    const lateralSpeed = Math.hypot(this.scratchPortVel.x, this.scratchPortVel.y);
    if (closingRate < -0.02 || closingRate > 0.18 || lateralSpeed > 0.12) {
      return false;
    }

    this.scratchInvShipQuat.copy(this.state.orientation).invert();
    this.scratchPortInward
      .set(0, 0, -1)
      .applyQuaternion(this.targetDockingPort.orientation)
      .applyQuaternion(this.scratchInvShipQuat);
    const offAxisDeg = THREE.MathUtils.radToDeg(
      Math.acos(THREE.MathUtils.clamp(-this.scratchPortInward.z, -1, 1))
    );

    this.scratchPortUp
      .set(0, 1, 0)
      .applyQuaternion(this.targetDockingPort.orientation)
      .applyQuaternion(this.scratchInvShipQuat);
    const rollErrDeg =
      Math.hypot(this.scratchPortUp.x, this.scratchPortUp.y) > 1e-4
        ? THREE.MathUtils.radToDeg(Math.atan2(this.scratchPortUp.x, this.scratchPortUp.y))
        : 0;
    if (offAxisDeg > 4.0 || Math.abs(rollErrDeg) > 4.0) {
      return false;
    }

    this.scratchRelOmega.copy(this.state.angularVelocity);
    if (this.targetDockingPort.portAngularVelocity) {
      this.scratchPortOmegaLocal
        .copy(this.targetDockingPort.portAngularVelocity)
        .applyQuaternion(this.scratchInvShipQuat);
      this.scratchRelOmega.sub(this.scratchPortOmegaLocal);
    }

    const pitchRateDeg = Math.abs(THREE.MathUtils.radToDeg(this.scratchRelOmega.x));
    const yawRateDeg = Math.abs(THREE.MathUtils.radToDeg(this.scratchRelOmega.y));
    const rollRateDeg = Math.abs(THREE.MathUtils.radToDeg(this.scratchRelOmega.z));
    return pitchRateDeg <= 0.5 && yawRateDeg <= 0.5 && rollRateDeg <= 0.5;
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
      .sub(this.targetDockingPort.position)
      .applyQuaternion(this.targetDockingPortInvQuat);

    const range = this.scratchRelPos.length();

    this.scratchRelVel.copy(this.state.velocity);
    if (this.targetDockingPort.portVelocity) {
      this.scratchRelVel.sub(this.targetDockingPort.portVelocity);
    }
    this.scratchPortVel.copy(this.scratchRelVel).applyQuaternion(this.targetDockingPortInvQuat);

    this.scratchRelQuat.copy(this.targetDockingPortInvQuat).multiply(this.state.orientation);
    this.scratchEuler.setFromQuaternion(this.scratchRelQuat, 'YXZ');

    const pitchDeg = THREE.MathUtils.radToDeg(this.scratchEuler.x);
    const yawDeg = THREE.MathUtils.radToDeg(this.scratchEuler.y);
    const rollDeg = THREE.MathUtils.radToDeg(this.scratchEuler.z);

    // Exact radial closing speed (-d(DST)/dt) so CVEL stays valid both on and off centerline
    const rawClosing =
      range > 1e-4 ? -this.scratchRelPos.dot(this.scratchPortVel) / range : -this.scratchPortVel.z;
    const closingRate = rawClosing === 0 ? 0 : rawClosing;
    const status: DockingStatus = this.docked
      ? 'DOCKED'
      : this.crashed
        ? 'CRASHED'
        : this.computeDockingStatus(range, pitchDeg, yawDeg, rollDeg, closingRate);

    // Gimbal-lock-free KURS guidance angles in the Soyuz local body frame
    this.scratchInvShipQuat.copy(this.state.orientation).invert();
    this.scratchPortInward
      .set(0, 0, -1)
      .applyQuaternion(this.targetDockingPort.orientation)
      .applyQuaternion(this.scratchInvShipQuat);
    const kursYawErrDeg = THREE.MathUtils.radToDeg(
      Math.atan2(this.scratchPortInward.x, -this.scratchPortInward.z)
    );
    const kursPitchErrDeg = THREE.MathUtils.radToDeg(
      Math.atan2(this.scratchPortInward.y, -this.scratchPortInward.z)
    );
    const kursOffAxisDeg = THREE.MathUtils.radToDeg(
      Math.acos(THREE.MathUtils.clamp(-this.scratchPortInward.z, -1, 1))
    );

    this.scratchPortUp
      .set(0, 1, 0)
      .applyQuaternion(this.targetDockingPort.orientation)
      .applyQuaternion(this.scratchInvShipQuat);
    const kursRollErrDeg =
      Math.hypot(this.scratchPortUp.x, this.scratchPortUp.y) > 1e-4
        ? THREE.MathUtils.radToDeg(Math.atan2(this.scratchPortUp.x, this.scratchPortUp.y))
        : 0;

    const pitchRateDeg = THREE.MathUtils.radToDeg(this.state.angularVelocity.x);
    const yawRateDeg = THREE.MathUtils.radToDeg(this.state.angularVelocity.y);
    const rollRateDeg = THREE.MathUtils.radToDeg(this.state.angularVelocity.z);
    if (this.targetDockingPort.portAngularVelocity) {
      this.scratchPortOmegaLocal
        .copy(this.targetDockingPort.portAngularVelocity)
        .applyQuaternion(this.scratchInvShipQuat);
    } else {
      this.scratchPortOmegaLocal.set(0, 0, 0);
    }

    return {
      range,
      axialDistance: this.scratchRelPos.z,
      lateralOffsetX: this.scratchRelPos.x,
      lateralOffsetY: this.scratchRelPos.y,
      closingRate,
      lateralVelocityX: this.scratchPortVel.x,
      lateralVelocityY: this.scratchPortVel.y,
      pitchDeg,
      yawDeg,
      rollDeg,
      pitchRateDeg: pitchRateDeg - THREE.MathUtils.radToDeg(this.scratchPortOmegaLocal.x),
      yawRateDeg: yawRateDeg - THREE.MathUtils.radToDeg(this.scratchPortOmegaLocal.y),
      rollRateDeg: rollRateDeg - THREE.MathUtils.radToDeg(this.scratchPortOmegaLocal.z),
      kursYawErrDeg,
      kursPitchErrDeg,
      kursOffAxisDeg,
      kursRollErrDeg,
      isTranslating: this.state.activeLinearAccelLocal.lengthSq() > 0,
      isRotating: this.state.angularVelocity.lengthSq() > 0,
      precisionMode,
      isDocked: this.docked,
      isCrashed: this.crashed,
      crashReason: this.crashReason,
      status
    };
  }

  private stepAngularAxis(
    current: number,
    cmd: AxisInput,
    maxRate: number,
    accel: number,
    damping: number,
    dt: number
  ): number {
    if (cmd === 0) {
      const decel = damping * dt;
      if (Math.abs(current) <= decel) {
        return 0;
      }
      return current - Math.sign(current) * decel;
    }

    const target = cmd * maxRate;
    const diff = target - current;
    if (diff === 0) {
      return target;
    }

    const effectiveAccel =
      current !== 0 && Math.sign(current) !== Math.sign(target)
        ? Math.max(accel, damping)
        : accel;
    const maxStep = effectiveAccel * dt;

    if (Math.abs(diff) <= maxStep) {
      return target;
    }
    return current + Math.sign(diff) * maxStep;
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
