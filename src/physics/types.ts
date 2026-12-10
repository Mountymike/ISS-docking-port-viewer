import type * as THREE from 'three';

export type AxisInput = -1 | 0 | 1;

export interface FlightFeelMultipliers {
  translationThrust: number;
  translationInertia: number;
  rotationThrust: number;
  rotationInertia: number;
}

/**
 * Instantaneous pilot control inputs sampled from the keyboard/input controller.
 */
export interface ControlInputs {
  /** +1 = Right (+X), -1 = Left (-X) in spacecraft local frame. */
  translateX: AxisInput;
  /** +1 = Up (+Y), -1 = Down (-Y) in spacecraft local frame. */
  translateY: AxisInput;
  /** +1 = Forward (-Z), -1 = Backward (+Z) in spacecraft local frame. */
  translateZ: AxisInput;
  /** +1 = Pitch Up (+X rot), -1 = Pitch Down (-X rot). */
  pitch: AxisInput;
  /** +1 = Yaw Left (+Y rot), -1 = Yaw Right (-Y rot). */
  yaw: AxisInput;
  /** +1 = Roll CCW (+Z rot), -1 = Roll CW (-Z rot). */
  roll: AxisInput;
  /** Scales thrust and angular rate down for fine close-range alignment. */
  precision: boolean;
}

/**
 * Target docking port reference frame in world space.
 * Convention: +Z points outward along the approach corridor, +Y is 12 o'clock roll up, +X is right.
 */
export interface DockingPortFrame {
  position: THREE.Vector3;
  orientation: THREE.Quaternion;
  /** Optional world-space linear velocity of a rotating ISS docking port (m/s). */
  portVelocity?: THREE.Vector3;
  /** Optional world-space angular velocity of a rotating ISS (rad/s). */
  portAngularVelocity?: THREE.Vector3;
  /** Whether docking capture is permitted on this target (false for ISS CoG fly-around). */
  allowCapture?: boolean;
}

/**
 * Instantaneous 6-DOF state of the Soyuz spacecraft in world coordinates.
 */
export interface SpacecraftState {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  orientation: THREE.Quaternion;
  angularVelocity: THREE.Vector3;
  activeLinearAccelLocal: THREE.Vector3;
}

export type DockingStatus = 'APPROACH' | 'CLOSE PROXIMITY' | 'DOCKING ALIGNED' | 'DOCKED' | 'CRASHED';

/**
 * Derived telemetry displayed in the HUD and used by alignment indicators.
 */
export interface TelemetryData {
  range: number;
  axialDistance: number;
  lateralOffsetX: number;
  lateralOffsetY: number;
  closingRate: number;
  lateralVelocityX: number;
  lateralVelocityY: number;
  pitchDeg: number;
  yawDeg: number;
  rollDeg: number;
  pitchRateDeg: number;
  yawRateDeg: number;
  rollRateDeg: number;
  kursYawErrDeg: number;
  kursPitchErrDeg: number;
  kursOffAxisDeg: number;
  kursRollErrDeg: number;
  isTranslating: boolean;
  isRotating: boolean;
  precisionMode: boolean;
  isDocked: boolean;
  isCrashed: boolean;
  crashReason: string | null;
  status: DockingStatus;
}
