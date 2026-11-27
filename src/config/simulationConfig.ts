/**
 * Central configuration constants for the Soyuz-ISS 6-DOF docking simulator.
 * Units are SI-like: meters (m), seconds (s), radians (rad), degrees (deg).
 */
export interface SimulationConfig {
  /** Initial distance along the docking port outward normal (+Z) in meters. */
  initialApproachDistance: number;
  /** RCS linear acceleration in m/s^2 when firing translation thrusters. */
  linearAcceleration: number;
  /** Rate-command angular velocity in rad/s when rotating. */
  angularRate: number;
  /** Multiplier applied to thrust and rotation rate while holding Shift. */
  precisionScale: number;
  /** Maximum frame delta time in seconds to prevent integration spikes on tab switches. */
  maxDeltaTime: number;
  /** Soyuz Vzor periscope vertical field of view in degrees. */
  cameraFov: number;
  /** Camera near clipping plane in meters. */
  cameraNear: number;
  /** Camera far clipping plane in meters. */
  cameraFar: number;
  /** Range threshold (m) for DOCKING ALIGNED indicator. */
  alignedRangeM: number;
  /** Range threshold (m) for CLOSE PROXIMITY indicator. */
  proximityRangeM: number;
  /** Maximum per-axis attitude error (deg) for DOCKING ALIGNED indicator. */
  alignedAngleDeg: number;
  /** Maximum closing speed (m/s) for DOCKING ALIGNED indicator. */
  alignedSpeedMps: number;
}

export const SIMULATION_CONFIG: SimulationConfig = {
  initialApproachDistance: 100,
  linearAcceleration: 0.6,
  angularRate: 0.45,
  precisionScale: 0.25,
  maxDeltaTime: 0.05,
  cameraFov: 52,
  cameraNear: 0.1,
  cameraFar: 8000,
  alignedRangeM: 2.0,
  proximityRangeM: 15.0,
  alignedAngleDeg: 3.0,
  alignedSpeedMps: 0.25
};
