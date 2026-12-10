import { describe, expect, it } from 'vitest';
import { KDS_NOMINAL_LEVELS, PropulsionSystem } from './PropulsionSystem';
import type { ControlInputs } from './types';

const IDLE_CONTROLS: ControlInputs = {
  translateX: 0,
  translateY: 0,
  translateZ: 0,
  pitch: 0,
  yaw: 0,
  roll: 0,
  precision: false,
};

describe('PropulsionSystem', () => {
  it('starts locked with closed valves and full PGS/KDU reserves', () => {
    const kds = new PropulsionSystem();
    const state = kds.getState();
    const status = kds.getStatus();

    expect(state.pgs.sideABar).toBeCloseTo(KDS_NOMINAL_LEVELS.sideABar, 1);
    expect(state.pgs.sideBBar).toBeCloseTo(KDS_NOMINAL_LEVELS.sideBBar, 1);
    expect(state.kdu.sideAFuKg).toBeCloseTo(KDS_NOMINAL_LEVELS.sideAKg, 1);
    expect(state.kdu.sideBFuKg).toBeCloseTo(KDS_NOMINAL_LEVELS.sideBKg, 1);
    expect(status.canRotate).toBe(false);
    expect(status.canTranslate).toBe(false);
    expect(status.preflightComplete).toBe(false);

    const gated = kds.filterControls({
      ...IDLE_CONTROLS,
      translateZ: 1,
      pitch: 1,
    });
    expect(gated.blockedInput).toBe(true);
    expect(gated.effective.translateZ).toBe(0);
    expect(gated.effective.pitch).toBe(0);
  });

  it('completes preflight through PGS -> KDU -> DPO-B and unlocks full 6-DOF control', () => {
    const kds = new PropulsionSystem();

    kds.execute('PGS_M1_OPEN');
    kds.execute('PGS_PK1_TOGGLE');
    expect(kds.getStatus().preflightSteps.pgsReady).toBe(true);
    expect(kds.getStatus().preflightSteps.kduReady).toBe(false);

    kds.execute('KDU_M1_OPEN');
    expect(kds.getStatus().manifold1Fed).toBe(true);
    expect(kds.getStatus().preflightSteps.kduReady).toBe(true);
    expect(kds.getStatus().canTranslate).toBe(false);

    kds.execute('DPO_B_ON');
    const status = kds.getStatus();
    expect(status.bThrustersActive).toBe(true);
    expect(status.canRotate).toBe(true);
    expect(status.canTranslate).toBe(true);
    expect(status.preflightComplete).toBe(true);
  });

  it('gates rotation-only DPO-M1 separately from translation DPO-B', () => {
    const kds = new PropulsionSystem();
    kds.execute('PGS_M1_OPEN');
    kds.execute('PGS_PK1_TOGGLE');
    kds.execute('KDU_M1_OPEN');
    kds.execute('DPO_M1_ON');

    const status = kds.getStatus();
    expect(status.canRotate).toBe(true);
    expect(status.canTranslate).toBe(false);
    expect(status.preflightComplete).toBe(false);

    const gated = kds.filterControls({
      ...IDLE_CONTROLS,
      translateZ: 1,
      yaw: 1,
    });
    expect(gated.blockedInput).toBe(true);
    expect(gated.effective.yaw).toBe(1);
    expect(gated.effective.translateZ).toBe(0);
  });

  it('lets the checklist override bypass control gating and still consume available propellant', () => {
    const kds = new PropulsionSystem();
    const requestedControls: ControlInputs = { ...IDLE_CONTROLS, translateZ: 1, yaw: 1 };
    const overridden = kds.filterControls(requestedControls, true);

    expect(overridden.blockedInput).toBe(false);
    expect(overridden.effective.translateZ).toBe(1);
    expect(overridden.effective.yaw).toBe(1);

    const before = kds.getState();
    kds.consumePropellant(overridden.effective, 1, true);
    const after = kds.getState();
    expect(after.kdu.sideAFuKg).toBeLessThan(before.kdu.sideAFuKg);
    expect(after.kdu.sideBFuKg).toBeLessThan(before.kdu.sideBFuKg);
  });

  it('allows EK3 cross-feed to pressurize Manifold 2 from Side A helium/propellant', () => {
    const kds = new PropulsionSystem();
    kds.execute('PGS_M1_OPEN');
    kds.execute('PGS_PK1_TOGGLE');
    kds.execute('KDU_M2_OPEN');
    kds.execute('DPO_M2_ON');

    expect(kds.getStatus().manifold2Fed).toBe(false);
    expect(kds.getStatus().m2ThrustersActive).toBe(false);

    kds.execute('KDU_CROSS_OPEN');
    expect(kds.getStatus().crossFeedOpen).toBe(true);
    expect(kds.getStatus().manifold2Fed).toBe(true);
    expect(kds.getStatus().m2ThrustersActive).toBe(true);
  });

  it('flags SKD caution warning and engages K5/K6 when Main Engine is switched ON/OFF', () => {
    const kds = new PropulsionSystem();
    kds.applyQuickReady();
    expect(kds.getStatus().preflightComplete).toBe(true);
    expect(kds.getStatus().skdWarning).toBe(false);

    kds.execute('SKD_ON');
    const statusOn = kds.getStatus();
    const stateOn = kds.getState();
    expect(statusOn.skdWarning).toBe(true);
    expect(statusOn.preflightSteps.skdSafe).toBe(false);
    expect(statusOn.preflightComplete).toBe(false);
    expect(stateOn.skd.k5).toBe(true);
    expect(stateOn.skd.k6).toBe(true);

    kds.execute('SKD_OFF');
    const statusOff = kds.getStatus();
    const stateOff = kds.getState();
    expect(statusOff.skdWarning).toBe(false);
    expect(statusOff.preflightSteps.skdSafe).toBe(true);
    expect(stateOff.skd.k5).toBe(false);
    expect(stateOff.skd.k6).toBe(false);
  });

  it('consumes propellant and helium pressure while thrusters fire and refills on reset', () => {
    const kds = new PropulsionSystem();
    kds.applyQuickReady();

    const before = kds.getState();
    kds.consumePropellant({ ...IDLE_CONTROLS, translateZ: 1, roll: 1 }, 10);
    const after = kds.getState();

    expect(after.kdu.sideAFuKg).toBeLessThan(before.kdu.sideAFuKg);
    expect(after.kdu.sideBFuKg).toBeLessThan(before.kdu.sideBFuKg);
    expect(after.pgs.sideABar).toBeLessThan(before.pgs.sideABar);
    expect(after.pgs.sideBBar).toBeLessThan(before.pgs.sideBBar);

    kds.reset(true);
    const refilled = kds.getState();
    expect(refilled.kdu.sideAFuKg).toBeCloseTo(KDS_NOMINAL_LEVELS.sideAKg, 1);
    expect(refilled.pgs.sideABar).toBeCloseTo(KDS_NOMINAL_LEVELS.sideABar, 1);
    expect(refilled.dpo.dpoB).toBe(true);
  });
});
