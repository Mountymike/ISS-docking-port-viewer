import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PropulsionSystem } from '../physics/PropulsionSystem';
import { SpacecraftPhysics } from '../physics/SpacecraftPhysics';
import { buildDockingPortFrame, type DockingPortDescriptor } from '../scene/ISSBuilder';
import {
  buildPresetScenario,
  IRS_PRESET_SCENARIOS
} from './PresetScenarios';

const TEST_PORTS: readonly DockingPortDescriptor[] = [
  {
    id: 3,
    shortLabel: 'ZVEZDA',
    name: 'Zvezda',
    vehicles: 'ATV / Progress / Soyuz',
    segment: 'russian',
    position: new THREE.Vector3(0, 0, 32.38),
    normal: new THREE.Vector3(0, 0, 1),
  },
  {
    id: 4,
    shortLabel: 'RASSVET',
    name: 'Rassvet',
    vehicles: 'Progress / Soyuz',
    segment: 'russian',
    position: new THREE.Vector3(0, -7.4, 7.0),
    normal: new THREE.Vector3(0, -1, 0),
  },
  {
    id: 5,
    shortLabel: 'PRICHAL (PIRS)',
    name: 'Nauka / Prichal (Pirs)',
    vehicles: 'Progress / Soyuz',
    segment: 'russian',
    position: new THREE.Vector3(0, -5.08, 19.96),
    normal: new THREE.Vector3(0, -1, 0),
  },
  {
    id: 6,
    shortLabel: 'POISK',
    name: 'Poisk',
    vehicles: 'Progress / Soyuz',
    segment: 'russian',
    position: new THREE.Vector3(0, 5.08, 19.96),
    normal: new THREE.Vector3(0, 1, 0),
  },
];

describe('IRS Preset Scenarios', () => {
  it('defines all 15 official IRS training scenarios from A001 to C006FT', () => {
    expect(IRS_PRESET_SCENARIOS).toHaveLength(15);
    const ids = IRS_PRESET_SCENARIOS.map((s) => s.id);
    expect(ids).toEqual([
      'A001',
      'A002',
      'A003',
      'A004FT',
      'B001',
      'B002',
      'B003',
      'B004FT',
      'B005FT',
      'C001',
      'C002',
      'C003',
      'C004FT',
      'C005FT',
      'C006FT',
    ]);
  });

  it('matches exact handbook range, closing rate, and subsystems state for every preset', () => {
    for (const def of IRS_PRESET_SCENARIOS) {
      const built = buildPresetScenario(def.id, TEST_PORTS);
      const refFrame =
        def.spawnPortId === null
          ? { position: new THREE.Vector3(0, 0, 0), orientation: built.initialOrientation, allowCapture: false }
          : buildDockingPortFrame(TEST_PORTS.find((p) => p.id === def.spawnPortId)!);

      const physics = new SpacecraftPhysics(refFrame);
      physics.setScenarioInitialPose({
        position: built.initialPosition,
        orientation: built.initialOrientation,
        velocity: built.initialVelocity,
        angularVelocity: built.initialAngularVelocity,
      });

      const tel = physics.getTelemetry();
      expect(tel.range).toBeCloseTo(def.distanceM, 2);
      expect(tel.closingRate).toBeCloseTo(def.closingRateMps, 4);

      const prop = new PropulsionSystem();
      prop.applyState(built.initialKdsState);
      expect(prop.getStatus().preflightComplete).toBe(def.subsystemsOn);
    }
  });

  it('configures special scenarios accurately (A003 CoG, B002 SMIS/night, B003 relocation, C003=B005FT, C006FT pitch)', () => {
    const a003 = buildPresetScenario('A003', TEST_PORTS);
    expect(a003.targetPort).toBeNull();
    expect(a003.initialPosition.z).toBeLessThan(-200);

    const b002 = buildPresetScenario('B002', TEST_PORTS);
    expect(b002.orbitalState.lightingMode).toBe('night');
    expect(b002.initialAuxState.smisEnabled).toBe(true);

    const b003 = buildPresetScenario('B003', TEST_PORTS);
    expect(b003.targetPort?.id).toBe(3);
    // Undocking at Port 4 (-Y outward) at -0.20 m/s closing -> moving -Y
    expect(b003.initialPosition.y).toBeLessThan(-7.4);
    expect(b003.initialVelocity.y).toBeCloseTo(-0.2, 4);

    const b005 = buildPresetScenario('B005FT', TEST_PORTS);
    const c003 = buildPresetScenario('C003', TEST_PORTS);
    expect(c003.initialPosition.distanceTo(b005.initialPosition)).toBeCloseTo(0, 6);
    expect(c003.targetPort?.id).toBe(6);

    const c002 = buildPresetScenario('C002', TEST_PORTS);
    expect(c002.orbitalState.lightingMode).toBe('terminator');

    const c006 = buildPresetScenario('C006FT', TEST_PORTS);
    expect(c006.issPitchRateDegps).toBeGreaterThan(0.15);
  });

  it('supports docking with a pitching ISS target when matching station angular velocity', () => {
    const zvezda = buildDockingPortFrame(TEST_PORTS[0]);
    const pitchRateRad = THREE.MathUtils.degToRad(0.22);
    // omega = (+pitchRateRad, 0, 0), r = (0, 0, +Z) -> v = omega x r = (0, -pitchRateRad * Z, 0)
    const tangentialVelY = -pitchRateRad * zvezda.position.z;
    const physics = new SpacecraftPhysics({
      ...zvezda,
      portVelocity: new THREE.Vector3(0, tangentialVelY, 0),
      portAngularVelocity: new THREE.Vector3(pitchRateRad, 0, 0),
    });

    // Place Soyuz 0.08 m from the pitching port, matching port tangential velocity and pitch rate
    physics.setScenarioInitialPose({
      position: new THREE.Vector3(0, 0, zvezda.position.z + 0.08),
      orientation: zvezda.orientation.clone(),
      velocity: new THREE.Vector3(0, tangentialVelY, -0.05),
      angularVelocity: new THREE.Vector3(pitchRateRad, 0, 0),
    });

    expect(physics.isSafeDockingApproach()).toBe(true);
    physics.step(
      { translateX: 0, translateY: 0, translateZ: 0, pitch: 0, yaw: 0, roll: 0, precision: false },
      0.05
    );
    expect(physics.getTelemetry().isDocked).toBe(true);
  });
});
