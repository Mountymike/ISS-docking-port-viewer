import type { ControlInputs } from './types';

export interface KdsState {
  pgs: {
    sideABar: number;
    sideBBar: number;
    epkn1: boolean;
    epkn2: boolean;
    pk1Armed: boolean;
    pk2Armed: boolean;
  };
  kdu: {
    sideAFuKg: number;
    sideAOxKg: number;
    sideBFuKg: number;
    sideBOxKg: number;
    ekg1: boolean;
    eko1: boolean;
    ekg2: boolean;
    eko2: boolean;
    ekg3: boolean;
    eko3: boolean;
  };
  dpo: {
    dpoM1: boolean;
    dpoM2: boolean;
    dpoB: boolean;
  };
  skd: {
    k1: boolean;
    k2: boolean;
    k3: boolean;
    k4: boolean;
    k5: boolean;
    k6: boolean;
    propellantA: boolean;
    propellantB: boolean;
    skdOn: boolean;
    backupMode: boolean;
  };
}

export interface PreflightChecklist {
  pgsReady: boolean;
  kduReady: boolean;
  dpoReady: boolean;
  skdSafe: boolean;
}

export interface KdsStatus {
  pgsSideAReady: boolean;
  pgsSideBReady: boolean;
  crossFeedOpen: boolean;
  manifold1Fed: boolean;
  manifold2Fed: boolean;
  m1ThrustersActive: boolean;
  m2ThrustersActive: boolean;
  bThrustersActive: boolean;
  canRotate: boolean;
  canTranslate: boolean;
  skdWarning: boolean;
  preflightSteps: PreflightChecklist;
  preflightComplete: boolean;
}

export type KdsCommand =
  | 'PGS_M1_OPEN'
  | 'PGS_M1_CLOSE'
  | 'PGS_M2_OPEN'
  | 'PGS_M2_CLOSE'
  | 'PGS_PK1_TOGGLE'
  | 'PGS_PK2_TOGGLE'
  | 'KDU_M1_OPEN'
  | 'KDU_M1_CLOSE'
  | 'KDU_M2_OPEN'
  | 'KDU_M2_CLOSE'
  | 'KDU_CROSS_OPEN'
  | 'KDU_CROSS_CLOSE'
  | 'DPO_M1_ON'
  | 'DPO_M1_OFF'
  | 'DPO_M2_ON'
  | 'DPO_M2_OFF'
  | 'DPO_B_ON'
  | 'DPO_B_OFF'
  | 'SKD_MA_OPEN'
  | 'SKD_MA_CLOSE'
  | 'SKD_MB_OPEN'
  | 'SKD_MB_CLOSE'
  | 'SKD_K5_TOGGLE'
  | 'SKD_K6_TOGGLE'
  | 'SKD_ON'
  | 'SKD_OFF'
  | 'SKD_BCK_TOGGLE';

export const KDS_NOMINAL_LEVELS = {
  sideABar: 314.0,
  sideBBar: 325.0,
  sideAKg: 423.2,
  sideBKg: 445.2,
  minHeliumBar: 5.0,
  minPropellantKg: 0.5,
} as const;

export function createInitialKdsState(): KdsState {
  return {
    pgs: {
      sideABar: KDS_NOMINAL_LEVELS.sideABar,
      sideBBar: KDS_NOMINAL_LEVELS.sideBBar,
      epkn1: false,
      epkn2: false,
      pk1Armed: false,
      pk2Armed: false,
    },
    kdu: {
      sideAFuKg: KDS_NOMINAL_LEVELS.sideAKg,
      sideAOxKg: KDS_NOMINAL_LEVELS.sideAKg,
      sideBFuKg: KDS_NOMINAL_LEVELS.sideBKg,
      sideBOxKg: KDS_NOMINAL_LEVELS.sideBKg,
      ekg1: false,
      eko1: false,
      ekg2: false,
      eko2: false,
      ekg3: false,
      eko3: false,
    },
    dpo: {
      dpoM1: false,
      dpoM2: false,
      dpoB: false,
    },
    skd: {
      k1: false,
      k2: false,
      k3: false,
      k4: false,
      k5: false,
      k6: false,
      propellantA: false,
      propellantB: false,
      skdOn: false,
      backupMode: false,
    },
  };
}

export function createReadyKdsState(): KdsState {
  const ready = createInitialKdsState();
  ready.pgs.epkn1 = true;
  ready.pgs.epkn2 = true;
  ready.pgs.pk1Armed = true;
  ready.pgs.pk2Armed = true;

  ready.kdu.ekg1 = true;
  ready.kdu.eko1 = true;
  ready.kdu.ekg2 = true;
  ready.kdu.eko2 = true;
  ready.kdu.ekg3 = true;
  ready.kdu.eko3 = true;

  ready.dpo.dpoM1 = true;
  ready.dpo.dpoM2 = false;
  ready.dpo.dpoB = true;
  return ready;
}

const ROTATION_FUEL_RATE_KG_PER_SEC = 0.09;
const TRANSLATION_FUEL_RATE_KG_PER_SEC = 0.24;
const HELIUM_BAR_PER_KG = 0.35;

/**
 * Models Soyuz KDS propulsion state (PGS helium, KDU propellant/cross-feed,
 * DPO thruster manifolds, and SKD main engine safety interlocks) plus preflight gating.
 */
export class PropulsionSystem {
  private state: KdsState;

  constructor() {
    this.state = createInitialKdsState();
  }

  public applyState(next: KdsState): void {
    this.state = {
      pgs: { ...next.pgs },
      kdu: { ...next.kdu },
      dpo: { ...next.dpo },
      skd: { ...next.skd },
    };
  }

  public getState(): KdsState {
    return {
      pgs: { ...this.state.pgs },
      kdu: { ...this.state.kdu },
      dpo: { ...this.state.dpo },
      skd: { ...this.state.skd },
    };
  }

  public getStatus(): KdsStatus {
    const { pgs, kdu, dpo, skd } = this.state;

    const pgsSideAReady = pgs.sideABar > KDS_NOMINAL_LEVELS.minHeliumBar && pgs.epkn1 && pgs.pk1Armed;
    const pgsSideBReady = pgs.sideBBar > KDS_NOMINAL_LEVELS.minHeliumBar && pgs.epkn2 && pgs.pk2Armed;

    const sideAPropReady =
      kdu.sideAFuKg > KDS_NOMINAL_LEVELS.minPropellantKg &&
      kdu.sideAOxKg > KDS_NOMINAL_LEVELS.minPropellantKg;
    const sideBPropReady =
      kdu.sideBFuKg > KDS_NOMINAL_LEVELS.minPropellantKg &&
      kdu.sideBOxKg > KDS_NOMINAL_LEVELS.minPropellantKg;

    const crossFeedOpen = kdu.ekg3 && kdu.eko3;
    const sideAFed = pgsSideAReady && sideAPropReady;
    const sideBFed = pgsSideBReady && sideBPropReady;

    const manifold1Fed = kdu.ekg1 && kdu.eko1 && (sideAFed || (crossFeedOpen && sideBFed));
    const manifold2Fed = kdu.ekg2 && kdu.eko2 && (sideBFed || (crossFeedOpen && sideAFed));
    const anyManifoldFed = manifold1Fed || manifold2Fed;

    const m1ThrustersActive = manifold1Fed && dpo.dpoM1;
    const m2ThrustersActive = manifold2Fed && dpo.dpoM2;
    const bThrustersActive = anyManifoldFed && dpo.dpoB;

    const canRotate = m1ThrustersActive || m2ThrustersActive || bThrustersActive;
    const canTranslate = bThrustersActive;

    const preflightSteps: PreflightChecklist = {
      pgsReady: pgsSideAReady || pgsSideBReady,
      kduReady: anyManifoldFed,
      dpoReady: canRotate && canTranslate,
      skdSafe: !skd.skdOn,
    };

    return {
      pgsSideAReady,
      pgsSideBReady,
      crossFeedOpen,
      manifold1Fed,
      manifold2Fed,
      m1ThrustersActive,
      m2ThrustersActive,
      bThrustersActive,
      canRotate,
      canTranslate,
      skdWarning: skd.skdOn,
      preflightSteps,
      preflightComplete:
        preflightSteps.pgsReady &&
        preflightSteps.kduReady &&
        preflightSteps.dpoReady &&
        preflightSteps.skdSafe,
    };
  }

  public execute(command: KdsCommand): void {
    const { pgs, kdu, dpo, skd } = this.state;

    switch (command) {
      case 'PGS_M1_OPEN':
        pgs.epkn1 = true;
        break;
      case 'PGS_M1_CLOSE':
        pgs.epkn1 = false;
        break;
      case 'PGS_M2_OPEN':
        pgs.epkn2 = true;
        break;
      case 'PGS_M2_CLOSE':
        pgs.epkn2 = false;
        break;
      case 'PGS_PK1_TOGGLE':
        pgs.pk1Armed = !pgs.pk1Armed;
        break;
      case 'PGS_PK2_TOGGLE':
        pgs.pk2Armed = !pgs.pk2Armed;
        break;

      case 'KDU_M1_OPEN':
        kdu.ekg1 = true;
        kdu.eko1 = true;
        break;
      case 'KDU_M1_CLOSE':
        kdu.ekg1 = false;
        kdu.eko1 = false;
        break;
      case 'KDU_M2_OPEN':
        kdu.ekg2 = true;
        kdu.eko2 = true;
        break;
      case 'KDU_M2_CLOSE':
        kdu.ekg2 = false;
        kdu.eko2 = false;
        break;
      case 'KDU_CROSS_OPEN':
        kdu.ekg3 = true;
        kdu.eko3 = true;
        break;
      case 'KDU_CROSS_CLOSE':
        kdu.ekg3 = false;
        kdu.eko3 = false;
        break;

      case 'DPO_M1_ON':
        dpo.dpoM1 = true;
        break;
      case 'DPO_M1_OFF':
        dpo.dpoM1 = false;
        break;
      case 'DPO_M2_ON':
        dpo.dpoM2 = true;
        break;
      case 'DPO_M2_OFF':
        dpo.dpoM2 = false;
        break;
      case 'DPO_B_ON':
        dpo.dpoB = true;
        break;
      case 'DPO_B_OFF':
        dpo.dpoB = false;
        break;

      case 'SKD_MA_OPEN':
        skd.k1 = true;
        skd.k2 = true;
        skd.propellantA = true;
        break;
      case 'SKD_MA_CLOSE':
        skd.k1 = false;
        skd.k2 = false;
        skd.propellantA = false;
        break;
      case 'SKD_MB_OPEN':
        skd.k3 = true;
        skd.k4 = true;
        skd.propellantB = true;
        break;
      case 'SKD_MB_CLOSE':
        skd.k3 = false;
        skd.k4 = false;
        skd.propellantB = false;
        break;
      case 'SKD_K5_TOGGLE':
        skd.k5 = !skd.k5;
        break;
      case 'SKD_K6_TOGGLE':
        skd.k6 = !skd.k6;
        break;
      case 'SKD_ON':
        skd.skdOn = true;
        skd.k5 = true;
        skd.k6 = true;
        break;
      case 'SKD_OFF':
        skd.skdOn = false;
        skd.k5 = false;
        skd.k6 = false;
        break;
      case 'SKD_BCK_TOGGLE':
        skd.backupMode = !skd.backupMode;
        break;
    }
  }

  /**
   * Configures the PRE-FLIGHT checklist configuration (PGS EPKN1/2 open & PK1/2 safe,
   * KDU EKG1-3 / EKO1-3 open, DPO-B & DPO-M1 active, DPO-M2 off, SKD K1-K6 off, BCK off).
   */
  public applyQuickReady(): void {
    this.state.pgs.epkn1 = true;
    this.state.pgs.epkn2 = true;
    this.state.pgs.pk1Armed = true;
    this.state.pgs.pk2Armed = true;

    this.state.kdu.ekg1 = true;
    this.state.kdu.eko1 = true;
    this.state.kdu.ekg2 = true;
    this.state.kdu.eko2 = true;
    this.state.kdu.ekg3 = true;
    this.state.kdu.eko3 = true;

    this.state.dpo.dpoM1 = true;
    this.state.dpo.dpoM2 = false;
    this.state.dpo.dpoB = true;

    this.state.skd.skdOn = false;
    this.state.skd.k1 = false;
    this.state.skd.k2 = false;
    this.state.skd.k3 = false;
    this.state.skd.k4 = false;
    this.state.skd.k5 = false;
    this.state.skd.k6 = false;
    this.state.skd.propellantA = false;
    this.state.skd.propellantB = false;
    this.state.skd.backupMode = false;
  }

  /**
   * Refills helium pressure and propellant tanks; optionally keeps valve/DPO switch positions
   * so pressing R to reset spacecraft pose does not wipe preflight setup.
   */
  public reset(preserveConfig = true): void {
    if (!preserveConfig) {
      this.state = createInitialKdsState();
      return;
    }

    this.state.pgs.sideABar = KDS_NOMINAL_LEVELS.sideABar;
    this.state.pgs.sideBBar = KDS_NOMINAL_LEVELS.sideBBar;
    this.state.kdu.sideAFuKg = KDS_NOMINAL_LEVELS.sideAKg;
    this.state.kdu.sideAOxKg = KDS_NOMINAL_LEVELS.sideAKg;
    this.state.kdu.sideBFuKg = KDS_NOMINAL_LEVELS.sideBKg;
    this.state.kdu.sideBOxKg = KDS_NOMINAL_LEVELS.sideBKg;
  }

  /**
   * Gates manual translational and rotational commands according to active KDS manifolds/DPO groups.
   */
  public filterControls(
    controls: ControlInputs,
    overrideChecklist = false
  ): {
    effective: ControlInputs;
    blockedInput: boolean;
  } {
    const status = this.getStatus();

    const rawTranslationActive =
      controls.translateX !== 0 || controls.translateY !== 0 || controls.translateZ !== 0;
    const rawRotationActive =
      controls.pitch !== 0 || controls.yaw !== 0 || controls.roll !== 0;

    const effective: ControlInputs = {
      translateX: status.canTranslate || overrideChecklist ? controls.translateX : 0,
      translateY: status.canTranslate || overrideChecklist ? controls.translateY : 0,
      translateZ: status.canTranslate || overrideChecklist ? controls.translateZ : 0,
      pitch: status.canRotate || overrideChecklist ? controls.pitch : 0,
      yaw: status.canRotate || overrideChecklist ? controls.yaw : 0,
      roll: status.canRotate || overrideChecklist ? controls.roll : 0,
      precision: controls.precision,
    };

    const blockedInput =
      !overrideChecklist &&
      ((rawTranslationActive && !status.canTranslate) ||
        (rawRotationActive && !status.canRotate));

    return { effective, blockedInput };
  }

  /**
   * Consumes fuel/oxidizer and helium pressure from active fed sides when thrusters fire.
   */
  public consumePropellant(
    effective: ControlInputs,
    deltaTime: number,
    overrideChecklist = false,
    translationThrust = 1,
    rotationThrust = 1
  ): void {
    if (deltaTime <= 0) {
      return;
    }

    const translationAxes =
      Math.abs(effective.translateX) +
      Math.abs(effective.translateY) +
      Math.abs(effective.translateZ);
    const rotationAxes =
      Math.abs(effective.pitch) +
      Math.abs(effective.yaw) +
      Math.abs(effective.roll);

    if (translationAxes === 0 && rotationAxes === 0) {
      return;
    }

    const status = this.getStatus();
    const scale = effective.precision ? 0.45 : 1.0;
    const massUsed =
      (translationAxes * TRANSLATION_FUEL_RATE_KG_PER_SEC * translationThrust +
        rotationAxes * ROTATION_FUEL_RATE_KG_PER_SEC * rotationThrust) *
      scale *
      deltaTime;

    if (overrideChecklist) {
      const sideAHasPropellant =
        this.state.kdu.sideAFuKg > 0 && this.state.kdu.sideAOxKg > 0;
      const sideBHasPropellant =
        this.state.kdu.sideBFuKg > 0 && this.state.kdu.sideBOxKg > 0;
      if (sideAHasPropellant && sideBHasPropellant) {
        this.depleteSide('A', massUsed * 0.5);
        this.depleteSide('B', massUsed * 0.5);
      } else if (sideAHasPropellant) {
        this.depleteSide('A', massUsed);
      } else if (sideBHasPropellant) {
        this.depleteSide('B', massUsed);
      }
      return;
    }

    const drawFromSideA = status.pgsSideAReady && status.manifold1Fed;
    const drawFromSideB = status.pgsSideBReady && status.manifold2Fed;

    if (drawFromSideA && drawFromSideB) {
      this.depleteSide('A', massUsed * 0.5);
      this.depleteSide('B', massUsed * 0.5);
    } else if (drawFromSideA || (status.pgsSideAReady && status.crossFeedOpen)) {
      this.depleteSide('A', massUsed);
    } else if (drawFromSideB || (status.pgsSideBReady && status.crossFeedOpen)) {
      this.depleteSide('B', massUsed);
    }
  }

  private depleteSide(side: 'A' | 'B', massKg: number): void {
    if (side === 'A') {
      this.state.kdu.sideAFuKg = Math.max(0, this.state.kdu.sideAFuKg - massKg * 0.45);
      this.state.kdu.sideAOxKg = Math.max(0, this.state.kdu.sideAOxKg - massKg * 0.55);
      this.state.pgs.sideABar = Math.max(0, this.state.pgs.sideABar - massKg * HELIUM_BAR_PER_KG);
    } else {
      this.state.kdu.sideBFuKg = Math.max(0, this.state.kdu.sideBFuKg - massKg * 0.45);
      this.state.kdu.sideBOxKg = Math.max(0, this.state.kdu.sideBOxKg - massKg * 0.55);
      this.state.pgs.sideBBar = Math.max(0, this.state.pgs.sideBBar - massKg * HELIUM_BAR_PER_KG);
    }
  }
}
