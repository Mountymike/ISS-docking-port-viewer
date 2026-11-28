import type { KdsCommand, KdsState, KdsStatus } from '../physics/PropulsionSystem';
import type { ControlInputs, TelemetryData } from '../physics/types';

export type MfdPage = 'PGS' | 'KDU' | 'DPO' | 'SKD' | 'MENU' | 'IDS' | 'DOCK' | 'KEYS';

interface SoftkeyConfig {
  label: string;
  active?: boolean;
  tone?: 'green' | 'warn' | 'dim';
  disabled?: boolean;
  onClick?: () => void;
}

export interface HudCallbacks {
  onReset: () => void;
  onToggleGrid: () => boolean;
  onTogglePortLabels: () => boolean;
  onTogglePrecision: () => boolean;
  onKdsCommand: (command: KdsCommand) => void;
  onQuickReady: () => void;
}

const PAGE_CYCLE: MfdPage[] = ['PGS', 'KDU', 'DPO', 'SKD', 'IDS', 'DOCK', 'KEYS', 'MENU'];

const PAGE_TITLES: Record<MfdPage, string> = {
  PGS: 'Soyuz-1-CM | OM | SM',
  KDU: 'Soyuz-1-CM | OM | SM',
  DPO: 'Soyuz-1-CM | OM | SM',
  SKD: 'Soyuz-1-CM | OM | SM',
  MENU: 'IRS-MFD // SYSTEM DIRECTORY',
  IDS: 'ISS DOCKING STATUS (IDS)',
  DOCK: 'DOCKING GUIDANCE // 6-DOF',
  KEYS: 'FLIGHT & KDS CONTROLS',
};

const DPO_M1_NUMS = [1, 3, 5, 7, 9, 11];
const DPO_M2_NUMS = [2, 4, 6, 8, 10, 12];
const DPO_B_ROW1 = [13, 14, 15, 16, 17, 18, 19];
const DPO_B_ROW2 = [20, 21, 22, 23, 24, 25, 26];

/**
 * Manages the authentic Soyuz/IRS black-screen MFD hardware bezel, 6+6 dynamic softkeys,
 * PGS/KDU/DPO/SKD preflight propulsion pages, and IDS/DOCK/KEYS operational views.
 */
export class HudController {
  private readonly container: HTMLElement;
  private readonly callbacks: HudCallbacks;

  private activePage: MfdPage = 'PGS';
  private lastNonMenuPage: MfdPage = 'PGS';
  private gridEnabled = true;
  private portLabelsEnabled = false;
  private precisionEnabled = false;

  private lastKdsState: KdsState | null = null;
  private lastKdsStatus: KdsStatus | null = null;

  private leftSoftkeys: HTMLButtonElement[] = [];
  private rightSoftkeys: HTMLButtonElement[] = [];
  private leftHandlers: Array<(() => void) | null> = Array(6).fill(null);
  private rightHandlers: Array<(() => void) | null> = Array(6).fill(null);

  private topTitleEl!: HTMLElement;
  private kdsBadgeEl!: HTMLElement;
  private pageContainers!: Record<MfdPage, HTMLElement>;
  private bottomTabButtons: HTMLButtonElement[] = [];

  // PGS elements
  private pgsBarA!: HTMLElement;
  private pgsBarB!: HTMLElement;
  private pgsValA!: HTMLElement;
  private pgsValB!: HTMLElement;
  private pgsEpkn1!: HTMLElement;
  private pgsEpkn2!: HTMLElement;
  private pgsPk1!: HTMLElement;
  private pgsPk2!: HTMLElement;
  private pgsPipe1!: SVGLineElement;
  private pgsPipe2!: SVGLineElement;

  // KDU elements
  private kduBarAFu!: HTMLElement;
  private kduBarAOx!: HTMLElement;
  private kduBarBFu!: HTMLElement;
  private kduBarBOx!: HTMLElement;
  private kduValA!: HTMLElement;
  private kduValB!: HTMLElement;
  private kduEkg1!: HTMLElement;
  private kduEko1!: HTMLElement;
  private kduEkg2!: HTMLElement;
  private kduEko2!: HTMLElement;
  private kduEkg3!: HTMLElement;
  private kduEko3!: HTMLElement;
  private kduSvgPaths!: {
    m1Fu: SVGElement;
    m1Ox: SVGElement;
    m2Fu: SVGElement;
    m2Ox: SVGElement;
    xFu: SVGElement;
    xOx: SVGElement;
  };

  // DPO elements
  private dpoM1Cells: HTMLElement[] = [];
  private dpoM2Cells: HTMLElement[] = [];
  private dpoBCells: HTMLElement[] = [];
  private dpoM1Master!: HTMLElement;
  private dpoM2Master!: HTMLElement;
  private dpoBMaster!: HTMLElement;
  private dpoAuthSummary!: HTMLElement;

  // SKD elements
  private skdK1!: HTMLElement;
  private skdK2!: HTMLElement;
  private skdK3!: HTMLElement;
  private skdK4!: HTMLElement;
  private skdK5!: HTMLElement;
  private skdK6!: HTMLElement;
  private skdPropA!: HTMLElement;
  private skdPropB!: HTMLElement;
  private skdStateBox!: HTMLElement;
  private skdBackupText!: HTMLElement;
  private skdPipeA!: SVGElement;
  private skdPipeB!: SVGElement;

  // MENU checklist elements
  private menuCheckPgs!: HTMLElement;
  private menuCheckKdu!: HTMLElement;
  private menuCheckDpo!: HTMLElement;
  private menuCheckSkd!: HTMLElement;
  private menuOverallBadge!: HTMLElement;

  // IDS / DOCK elements
  private idsElements!: {
    statusPill: HTMLElement;
    range: HTMLElement;
    closing: HTMLElement;
    xPos: HTMLElement;
    yPos: HTMLElement;
    zPos: HTMLElement;
    pitchErr: HTMLElement;
    yawErr: HTMLElement;
    rollErr: HTMLElement;
    pitchRate: HTMLElement;
    yawRate: HTMLElement;
    rollRate: HTMLElement;
    arrowUp: HTMLElement;
    arrowDown: HTMLElement;
    arrowLeft: HTMLElement;
    arrowRight: HTMLElement;
    kdsAuth: HTMLElement;
  };

  private dockElements!: {
    status: HTMLElement;
    range: HTMLElement;
    axial: HTMLElement;
    closing: HTMLElement;
    latX: HTMLElement;
    latY: HTMLElement;
    velX: HTMLElement;
    velY: HTMLElement;
    pitch: HTMLElement;
    yaw: HTMLElement;
    roll: HTMLElement;
    rates: HTMLElement;
    crosshairDot: HTMLElement;
    kdsLockBanner: HTMLElement;
  };

  constructor(container: HTMLElement, callbacks: HudCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.renderShell();
    this.bindStaticInteractions();
    this.setPage('PGS');
  }

  private renderShell(): void {
    const leftButtonsHtml = Array.from({ length: 6 }, (_, i) =>
      `<button type="button" class="mfd-softkey" data-side="L" data-slot="${i}"></button>`
    ).join('');

    const rightButtonsHtml = Array.from({ length: 6 }, (_, i) =>
      `<button type="button" class="mfd-softkey" data-side="R" data-slot="${i}"></button>`
    ).join('');

    this.container.innerHTML = `
      <div class="mfd-bezel" role="region" aria-label="Soyuz KDS Multi-Function Display">
        <div class="mfd-screen-frame">
          <div class="mfd-lcd">
            <div class="mfd-softkey-col left" data-el="softkeys-left">
              ${leftButtonsHtml}
            </div>

            <div class="mfd-center">
              <div class="mfd-top-bar">
                <span class="mfd-top-title" data-el="top-title">Soyuz-1-CM | OM | SM</span>
                <span class="mfd-kds-pill warn" data-el="kds-pill">KDS LOCK</span>
              </div>

              <div class="mfd-page-host">
                ${this.buildPgsPageHtml()}
                ${this.buildKduPageHtml()}
                ${this.buildDpoPageHtml()}
                ${this.buildSkdPageHtml()}
                ${this.buildMenuPageHtml()}
                ${this.buildIdsPageHtml()}
                ${this.buildDockPageHtml()}
                ${this.buildKeysPageHtml()}
              </div>

              <div class="mfd-tab-strip" data-el="tab-strip">
                <button type="button" class="mfd-tab" data-tab="PGS">PGS</button>
                <span class="mfd-tab-sep">|</span>
                <button type="button" class="mfd-tab" data-tab="KDU">KDU</button>
                <span class="mfd-tab-sep">|</span>
                <button type="button" class="mfd-tab" data-tab="DPO">DPO</button>
                <span class="mfd-tab-sep">|</span>
                <button type="button" class="mfd-tab" data-tab="SKD">SKD</button>
                <span class="mfd-tab-sep">|</span>
                <button type="button" class="mfd-tab" data-tab="IDS">IDS</button>
                <span class="mfd-tab-sep">|</span>
                <button type="button" class="mfd-tab" data-tab="DOCK">DOCK</button>
              </div>
            </div>

            <div class="mfd-softkey-col right" data-el="softkeys-right">
              ${rightButtonsHtml}
            </div>
          </div>
        </div>

        <div class="mfd-bottom-bezel">
          <div class="mfd-hw-controls">
            <button type="button" class="mfd-hw-green-btn" data-hw="SEL" title="Cycle MFD Page">SEL</button>
            <button type="button" class="mfd-hw-green-btn" data-hw="MNU" title="System Directory & Preflight Checklist (H)">MNU</button>
          </div>
          <div class="mfd-hw-meta">
            <span class="mfd-hw-led" aria-hidden="true"></span>
            <span class="mfd-hw-model">KDS / IRS-MFD</span>
          </div>
        </div>
      </div>
    `;

    this.leftSoftkeys = Array.from(
      this.container.querySelectorAll<HTMLButtonElement>('[data-side="L"]')
    );
    this.rightSoftkeys = Array.from(
      this.container.querySelectorAll<HTMLButtonElement>('[data-side="R"]')
    );

    this.topTitleEl = this.container.querySelector('[data-el="top-title"]')!;
    this.kdsBadgeEl = this.container.querySelector('[data-el="kds-pill"]')!;
    this.bottomTabButtons = Array.from(
      this.container.querySelectorAll<HTMLButtonElement>('[data-tab]')
    );

    this.pageContainers = {
      PGS: this.container.querySelector('[data-page="PGS"]')!,
      KDU: this.container.querySelector('[data-page="KDU"]')!,
      DPO: this.container.querySelector('[data-page="DPO"]')!,
      SKD: this.container.querySelector('[data-page="SKD"]')!,
      MENU: this.container.querySelector('[data-page="MENU"]')!,
      IDS: this.container.querySelector('[data-page="IDS"]')!,
      DOCK: this.container.querySelector('[data-page="DOCK"]')!,
      KEYS: this.container.querySelector('[data-page="KEYS"]')!,
    };

    this.cachePageElements();
  }

  private buildPgsPageHtml(): string {
    return `
      <section class="mfd-page" data-page="PGS">
        <div class="kds-pgs-wrap">
          <div class="kds-pgs-row">
            <div class="kds-pgs-side">
              <div class="kds-side-label">Side A</div>
              <div class="kds-bar-track green-track">
                <div class="kds-bar-fill green-fill" data-el="pgs-bar-a"></div>
              </div>
              <div class="kds-bar-value" data-el="pgs-val-a">314.0 bar</div>
            </div>

            <div class="kds-pgs-manifold">
              <svg class="kds-pgs-svg" viewBox="0 0 120 42" aria-hidden="true">
                <line x1="6" y1="21" x2="114" y2="21" class="kds-pipe green" data-el="pgs-pipe-1" />
                <text x="108" y="13" class="kds-svg-label">M1</text>
              </svg>
              <button type="button" class="kds-valve-box" data-el="pgs-epkn1" data-cmd="PGS_EPKN1_TOGGLE">
                <span class="kds-valve-name">EPKN1</span>
                <span class="kds-valve-ind">[ ]</span>
              </button>
              <button type="button" class="kds-valve-box arm-box" data-el="pgs-pk1" data-cmd="PGS_PK1_TOGGLE">
                <span class="kds-valve-name">PK1</span>
                <span class="kds-valve-ind">SAFE</span>
              </button>
            </div>
          </div>

          <div class="kds-pgs-divider"></div>

          <div class="kds-pgs-row">
            <div class="kds-pgs-side">
              <div class="kds-side-label">Side B</div>
              <div class="kds-bar-track green-track">
                <div class="kds-bar-fill green-fill" data-el="pgs-bar-b"></div>
              </div>
              <div class="kds-bar-value" data-el="pgs-val-b">325.0 bar</div>
            </div>

            <div class="kds-pgs-manifold">
              <svg class="kds-pgs-svg" viewBox="0 0 120 42" aria-hidden="true">
                <line x1="6" y1="21" x2="114" y2="21" class="kds-pipe green" data-el="pgs-pipe-2" />
                <text x="108" y="13" class="kds-svg-label">M2</text>
              </svg>
              <button type="button" class="kds-valve-box" data-el="pgs-epkn2" data-cmd="PGS_EPKN2_TOGGLE">
                <span class="kds-valve-name">EPKN2</span>
                <span class="kds-valve-ind">[ ]</span>
              </button>
              <button type="button" class="kds-valve-box arm-box" data-el="pgs-pk2" data-cmd="PGS_PK2_TOGGLE">
                <span class="kds-valve-name">PK2</span>
                <span class="kds-valve-ind">SAFE</span>
              </button>
            </div>
          </div>
        </div>
      </section>
    `;
  }

  private buildKduPageHtml(): string {
    return `
      <section class="mfd-page" data-page="KDU" hidden>
        <div class="kds-kdu-wrap">
          <div class="kds-kdu-tanks">
            <div class="kds-kdu-side">
              <div class="kds-kdu-title">Side A <span data-el="kdu-val-a">423.2 kg</span></div>
              <div class="kds-dual-bar">
                <span class="kds-fu-tag">Fu</span>
                <div class="kds-bar-track fuel-track"><div class="kds-bar-fill fuel-fill" data-el="kdu-bar-a-fu"></div></div>
              </div>
              <div class="kds-dual-bar">
                <span class="kds-ox-tag">Ox</span>
                <div class="kds-bar-track ox-track"><div class="kds-bar-fill ox-fill" data-el="kdu-bar-a-ox"></div></div>
              </div>
            </div>

            <div class="kds-kdu-side">
              <div class="kds-kdu-title">Side B <span data-el="kdu-val-b">445.2 kg</span></div>
              <div class="kds-dual-bar">
                <span class="kds-fu-tag">Fu</span>
                <div class="kds-bar-track fuel-track"><div class="kds-bar-fill fuel-fill" data-el="kdu-bar-b-fu"></div></div>
              </div>
              <div class="kds-dual-bar">
                <span class="kds-ox-tag">Ox</span>
                <div class="kds-bar-track ox-track"><div class="kds-bar-fill ox-fill" data-el="kdu-bar-b-ox"></div></div>
              </div>
            </div>
          </div>

          <div class="kds-kdu-manifold">
            <svg class="kds-kdu-svg" viewBox="0 0 260 110" aria-hidden="true">
              <line x1="12" y1="24" x2="248" y2="24" class="kds-pipe fuel" data-el="kdu-pipe-m1-fu" />
              <line x1="12" y1="36" x2="248" y2="36" class="kds-pipe ox" data-el="kdu-pipe-m1-ox" />
              <line x1="12" y1="74" x2="248" y2="74" class="kds-pipe fuel" data-el="kdu-pipe-m2-fu" />
              <line x1="12" y1="86" x2="248" y2="86" class="kds-pipe ox" data-el="kdu-pipe-m2-ox" />
              <line x1="122" y1="24" x2="122" y2="74" class="kds-pipe fuel" data-el="kdu-pipe-x-fu" />
              <line x1="142" y1="36" x2="142" y2="86" class="kds-pipe ox" data-el="kdu-pipe-x-ox" />
            </svg>

            <div class="kds-kdu-valves">
              <div class="kds-kdu-valve-row">
                <span class="kds-manifold-tag">M1</span>
                <span class="kds-valve-chip" data-el="kdu-ekg1">EKG1</span>
                <span class="kds-valve-chip" data-el="kdu-eko1">EKO1</span>
              </div>
              <div class="kds-kdu-valve-row center-cross">
                <span class="kds-valve-chip cross" data-el="kdu-ekg3">EKG3</span>
                <span class="kds-valve-chip cross" data-el="kdu-eko3">EKO3</span>
              </div>
              <div class="kds-kdu-valve-row">
                <span class="kds-manifold-tag">M2</span>
                <span class="kds-valve-chip" data-el="kdu-ekg2">EKG2</span>
                <span class="kds-valve-chip" data-el="kdu-eko2">EKO2</span>
              </div>
            </div>
          </div>
        </div>
      </section>
    `;
  }

  private buildDpoPageHtml(): string {
    const renderCells = (nums: number[], group: string): string =>
      nums
        .map(
          (n) => `
          <div class="dpo-cell-wrap">
            <div class="dpo-cell-box" data-dpo-group="${group}"></div>
            <span class="dpo-cell-num">${n}</span>
          </div>`
        )
        .join('');

    return `
      <section class="mfd-page" data-page="DPO" hidden>
        <div class="kds-dpo-wrap">
          <div class="dpo-group-row">
            <div class="dpo-group-head">
              <span class="dpo-group-title">DPO-M1</span>
              <span class="dpo-master-box" data-el="dpo-m1-master">[ ]</span>
            </div>
            <div class="dpo-cell-grid cols-6">${renderCells(DPO_M1_NUMS, 'M1')}</div>
          </div>

          <div class="dpo-group-row">
            <div class="dpo-group-head">
              <span class="dpo-group-title">DPO-M2</span>
              <span class="dpo-master-box" data-el="dpo-m2-master">[ ]</span>
            </div>
            <div class="dpo-cell-grid cols-6">${renderCells(DPO_M2_NUMS, 'M2')}</div>
          </div>

          <div class="dpo-group-row">
            <div class="dpo-group-head">
              <span class="dpo-group-title">DPO-B</span>
              <span class="dpo-master-box" data-el="dpo-b-master">[ ]</span>
            </div>
            <div class="dpo-cell-grid cols-7">${renderCells(DPO_B_ROW1, 'B')}</div>
            <div class="dpo-cell-grid cols-7">${renderCells(DPO_B_ROW2, 'B')}</div>
          </div>

          <div class="dpo-auth-footer" data-el="dpo-auth-summary">ATT: LOCKED | TRANS: LOCKED</div>
        </div>
      </section>
    `;
  }

  private buildSkdPageHtml(): string {
    return `
      <section class="mfd-page" data-page="SKD" hidden>
        <div class="kds-skd-wrap">
          <div class="kds-skd-schematic">
            <svg class="kds-skd-svg" viewBox="0 0 260 94" aria-hidden="true">
              <line x1="16" y1="24" x2="210" y2="24" class="kds-pipe green" data-el="skd-pipe-a" />
              <line x1="16" y1="70" x2="210" y2="70" class="kds-pipe green" data-el="skd-pipe-b" />
              <line x1="210" y1="24" x2="210" y2="70" class="kds-pipe green" />
              <line x1="210" y1="47" x2="246" y2="47" class="kds-pipe green" />
              <polygon points="246,40 256,47 246,54" fill="none" stroke="#39e663" stroke-width="1.5" />
            </svg>
            <div class="skd-valve-row top">
              <span class="skd-line-tag">A</span>
              <span class="kds-valve-chip" data-el="skd-k1">K1</span>
              <span class="kds-valve-chip" data-el="skd-k2">K2</span>
            </div>
            <div class="skd-valve-row mid">
              <button type="button" class="kds-valve-chip clickable" data-el="skd-k5" data-cmd="SKD_K5_TOGGLE">K5</button>
              <button type="button" class="kds-valve-chip clickable" data-el="skd-k6" data-cmd="SKD_K6_TOGGLE">K6</button>
            </div>
            <div class="skd-valve-row bot">
              <span class="skd-line-tag">B</span>
              <span class="kds-valve-chip" data-el="skd-k3">K3</span>
              <span class="kds-valve-chip" data-el="skd-k4">K4</span>
            </div>
          </div>

          <div class="kds-skd-status-row">
            <div class="kds-skd-prop">
              <span>Propellant:</span>
              <span class="skd-prop-badge" data-el="skd-prop-a">A</span>
              <span class="skd-prop-badge" data-el="skd-prop-b">B</span>
            </div>
            <div class="kds-skd-box" data-el="skd-state-box">SKD off</div>
          </div>

          <div class="kds-skd-backup" data-el="skd-backup-text">(backup mode off)</div>
          <div class="kds-skd-note">Note: Main Engine should not be used for docking operations!</div>
        </div>
      </section>
    `;
  }

  private buildMenuPageHtml(): string {
    return `
      <section class="mfd-page" data-page="MENU" hidden>
        <div class="mfd-menu-wrap">
          <div class="mfd-menu-header">
            <span>PREFLIGHT SYSTEM CHECK (SEC 5.3)</span>
            <span class="mfd-menu-overall" data-el="menu-overall">INCOMPLETE</span>
          </div>

          <div class="mfd-checklist">
            <div class="mfd-check-item" data-el="check-pgs">
              <span class="mfd-check-mark">[ ]</span>
              <span>1. PGS Helium Supply (EPKN + PK ARM)</span>
            </div>
            <div class="mfd-check-item" data-el="check-kdu">
              <span class="mfd-check-mark">[ ]</span>
              <span>2. KDU Propellant Valves (EKG / EKO)</span>
            </div>
            <div class="mfd-check-item" data-el="check-dpo">
              <span class="mfd-check-mark">[ ]</span>
              <span>3. DPO Thruster Groups (DPO-B + M1/M2)</span>
            </div>
            <div class="mfd-check-item" data-el="check-skd">
              <span class="mfd-check-mark">[OK]</span>
              <span>4. SKD Main Engine Safe (SKD OFF)</span>
            </div>
          </div>

          <div class="mfd-menu-hint">
            Use side softkeys for PGS / KDU / DPO / SKD / IDS / DOCK, or press <strong>AUTO</strong> for quick docking setup.
          </div>
        </div>
      </section>
    `;
  }

  private buildIdsPageHtml(): string {
    return `
      <section class="mfd-page" data-page="IDS" hidden>
        <div class="ids-wrap">
          <div class="ids-header-strip">
            <span data-el="ids-status-pill" class="ids-pill">FREE FLIGHT</span>
            <span data-el="ids-kds-auth" class="ids-auth">KDS LOCKED</span>
          </div>

          <div class="ids-grid-cards">
            <div class="ids-card">
              <div class="ids-card-title">APPROACH</div>
              <div class="ids-kv"><span>RNG</span><strong data-el="ids-range">0.0 m</strong></div>
              <div class="ids-kv"><span>V_Z</span><strong data-el="ids-closing">0.00 m/s</strong></div>
              <div class="ids-kv"><span>dX / dY</span><strong><span data-el="ids-x">0.0</span> / <span data-el="ids-y">0.0</span></strong></div>
              <div class="ids-kv"><span>AXIAL</span><strong data-el="ids-z">0.0 m</strong></div>
            </div>

            <div class="ids-card ids-vector-card">
              <div class="ids-card-title">LATERAL GUIDE</div>
              <div class="ids-arrows">
                <span class="ids-arrow up" data-el="ids-arrow-up">▲</span>
                <div class="ids-arrow-mid">
                  <span class="ids-arrow left" data-el="ids-arrow-left">◀</span>
                  <span class="ids-arrow-center">+</span>
                  <span class="ids-arrow right" data-el="ids-arrow-right">▶</span>
                </div>
                <span class="ids-arrow down" data-el="ids-arrow-down">▼</span>
              </div>
            </div>

            <div class="ids-card ids-att-card">
              <div class="ids-card-title">ATTITUDE &amp; RATES</div>
              <div class="ids-att-row">
                <span>PITCH</span><strong data-el="ids-pitch-err">+0.0°</strong><em data-el="ids-pitch-rate">+0.0°/s</em>
              </div>
              <div class="ids-att-row">
                <span>YAW</span><strong data-el="ids-yaw-err">+0.0°</strong><em data-el="ids-yaw-rate">+0.0°/s</em>
              </div>
              <div class="ids-att-row">
                <span>ROLL</span><strong data-el="ids-roll-err">+0.0°</strong><em data-el="ids-roll-rate">+0.0°/s</em>
              </div>
            </div>
          </div>
        </div>
      </section>
    `;
  }

  private buildDockPageHtml(): string {
    return `
      <section class="mfd-page" data-page="DOCK" hidden>
        <div class="dock-wrap">
          <div class="dock-lock-banner" data-el="dock-lock-banner" hidden>
            PROPULSION LOCKED — COMPLETE PGS / KDU / DPO CHECK
          </div>

          <div class="dock-main-grid">
            <div class="dock-col">
              <div class="dock-row"><span>STATUS</span><strong data-el="dock-status">APPROACH</strong></div>
              <div class="dock-row"><span>RANGE</span><strong data-el="dock-range">0.0 m</strong></div>
              <div class="dock-row"><span>AXIAL Z</span><strong data-el="dock-axial">0.0 m</strong></div>
              <div class="dock-row"><span>CLOSING</span><strong data-el="dock-closing">0.00 m/s</strong></div>
              <div class="dock-row"><span>LAT X/Y</span><strong><span data-el="dock-lat-x">0.0</span> / <span data-el="dock-lat-y">0.0</span> m</strong></div>
              <div class="dock-row"><span>VEL X/Y</span><strong><span data-el="dock-vel-x">0.0</span> / <span data-el="dock-vel-y">0.0</span></strong></div>
            </div>

            <div class="dock-col">
              <div class="dock-crosshair-box">
                <div class="dock-crosshair-h"></div>
                <div class="dock-crosshair-v"></div>
                <div class="dock-crosshair-dot" data-el="dock-crosshair-dot"></div>
              </div>
              <div class="dock-row"><span>PITCH</span><strong data-el="dock-pitch">+0.0°</strong></div>
              <div class="dock-row"><span>YAW</span><strong data-el="dock-yaw">+0.0°</strong></div>
              <div class="dock-row"><span>ROLL</span><strong data-el="dock-roll">+0.0°</strong></div>
              <div class="dock-row"><span>RATES</span><strong data-el="dock-rates">0.0 / 0.0 / 0.0</strong></div>
            </div>
          </div>
        </div>
      </section>
    `;
  }

  private buildKeysPageHtml(): string {
    return `
      <section class="mfd-page" data-page="KEYS" hidden>
        <div class="keys-wrap">
          <div class="keys-grid">
            <div class="keys-card">
              <div class="keys-title">TRANSLATION (DPO-B)</div>
              <div><b>W / S</b> Forward / Aft</div>
              <div><b>A / D</b> Left / Right</div>
              <div><b>E / Q</b> Up / Down</div>
              <div><b>SHIFT</b> Precision Rate</div>
            </div>
            <div class="keys-card">
              <div class="keys-title">PERISCOPE ATTITUDE</div>
              <div><b>O / L</b> Pitch Up / Down</div>
              <div><b>K / Ö</b> Yaw Left / Right</div>
              <div><b>I / P</b> Roll CCW / CW</div>
              <div><b>V / R / H</b> Ports / Reset / Menu</div>
            </div>
          </div>
          <div class="keys-footer">
            Preflight: 1) PGS (M1+/M2+ &amp; ARM) → 2) KDU (M1+/M2+) → 3) DPO (M1+/M2+/B+) → 4) Keep SKD OFF.
          </div>
        </div>
      </section>
    `;
  }

  private cachePageElements(): void {
    const q = (sel: string): HTMLElement => this.container.querySelector(sel)!;

    this.pgsBarA = q('[data-el="pgs-bar-a"]');
    this.pgsBarB = q('[data-el="pgs-bar-b"]');
    this.pgsValA = q('[data-el="pgs-val-a"]');
    this.pgsValB = q('[data-el="pgs-val-b"]');
    this.pgsEpkn1 = q('[data-el="pgs-epkn1"]');
    this.pgsEpkn2 = q('[data-el="pgs-epkn2"]');
    this.pgsPk1 = q('[data-el="pgs-pk1"]');
    this.pgsPk2 = q('[data-el="pgs-pk2"]');
    this.pgsPipe1 = q('[data-el="pgs-pipe-1"]') as unknown as SVGLineElement;
    this.pgsPipe2 = q('[data-el="pgs-pipe-2"]') as unknown as SVGLineElement;

    this.kduBarAFu = q('[data-el="kdu-bar-a-fu"]');
    this.kduBarAOx = q('[data-el="kdu-bar-a-ox"]');
    this.kduBarBFu = q('[data-el="kdu-bar-b-fu"]');
    this.kduBarBOx = q('[data-el="kdu-bar-b-ox"]');
    this.kduValA = q('[data-el="kdu-val-a"]');
    this.kduValB = q('[data-el="kdu-val-b"]');
    this.kduEkg1 = q('[data-el="kdu-ekg1"]');
    this.kduEko1 = q('[data-el="kdu-eko1"]');
    this.kduEkg2 = q('[data-el="kdu-ekg2"]');
    this.kduEko2 = q('[data-el="kdu-eko2"]');
    this.kduEkg3 = q('[data-el="kdu-ekg3"]');
    this.kduEko3 = q('[data-el="kdu-eko3"]');
    this.kduSvgPaths = {
      m1Fu: q('[data-el="kdu-pipe-m1-fu"]') as unknown as SVGElement,
      m1Ox: q('[data-el="kdu-pipe-m1-ox"]') as unknown as SVGElement,
      m2Fu: q('[data-el="kdu-pipe-m2-fu"]') as unknown as SVGElement,
      m2Ox: q('[data-el="kdu-pipe-m2-ox"]') as unknown as SVGElement,
      xFu: q('[data-el="kdu-pipe-x-fu"]') as unknown as SVGElement,
      xOx: q('[data-el="kdu-pipe-x-ox"]') as unknown as SVGElement,
    };

    this.dpoM1Cells = Array.from(this.container.querySelectorAll('[data-dpo-group="M1"]'));
    this.dpoM2Cells = Array.from(this.container.querySelectorAll('[data-dpo-group="M2"]'));
    this.dpoBCells = Array.from(this.container.querySelectorAll('[data-dpo-group="B"]'));
    this.dpoM1Master = q('[data-el="dpo-m1-master"]');
    this.dpoM2Master = q('[data-el="dpo-m2-master"]');
    this.dpoBMaster = q('[data-el="dpo-b-master"]');
    this.dpoAuthSummary = q('[data-el="dpo-auth-summary"]');

    this.skdK1 = q('[data-el="skd-k1"]');
    this.skdK2 = q('[data-el="skd-k2"]');
    this.skdK3 = q('[data-el="skd-k3"]');
    this.skdK4 = q('[data-el="skd-k4"]');
    this.skdK5 = q('[data-el="skd-k5"]');
    this.skdK6 = q('[data-el="skd-k6"]');
    this.skdPropA = q('[data-el="skd-prop-a"]');
    this.skdPropB = q('[data-el="skd-prop-b"]');
    this.skdStateBox = q('[data-el="skd-state-box"]');
    this.skdBackupText = q('[data-el="skd-backup-text"]');
    this.skdPipeA = q('[data-el="skd-pipe-a"]') as unknown as SVGElement;
    this.skdPipeB = q('[data-el="skd-pipe-b"]') as unknown as SVGElement;

    this.menuCheckPgs = q('[data-el="check-pgs"]');
    this.menuCheckKdu = q('[data-el="check-kdu"]');
    this.menuCheckDpo = q('[data-el="check-dpo"]');
    this.menuCheckSkd = q('[data-el="check-skd"]');
    this.menuOverallBadge = q('[data-el="menu-overall"]');

    this.idsElements = {
      statusPill: q('[data-el="ids-status-pill"]'),
      range: q('[data-el="ids-range"]'),
      closing: q('[data-el="ids-closing"]'),
      xPos: q('[data-el="ids-x"]'),
      yPos: q('[data-el="ids-y"]'),
      zPos: q('[data-el="ids-z"]'),
      pitchErr: q('[data-el="ids-pitch-err"]'),
      yawErr: q('[data-el="ids-yaw-err"]'),
      rollErr: q('[data-el="ids-roll-err"]'),
      pitchRate: q('[data-el="ids-pitch-rate"]'),
      yawRate: q('[data-el="ids-yaw-rate"]'),
      rollRate: q('[data-el="ids-roll-rate"]'),
      arrowUp: q('[data-el="ids-arrow-up"]'),
      arrowDown: q('[data-el="ids-arrow-down"]'),
      arrowLeft: q('[data-el="ids-arrow-left"]'),
      arrowRight: q('[data-el="ids-arrow-right"]'),
      kdsAuth: q('[data-el="ids-kds-auth"]'),
    };

    this.dockElements = {
      status: q('[data-el="dock-status"]'),
      range: q('[data-el="dock-range"]'),
      axial: q('[data-el="dock-axial"]'),
      closing: q('[data-el="dock-closing"]'),
      latX: q('[data-el="dock-lat-x"]'),
      latY: q('[data-el="dock-lat-y"]'),
      velX: q('[data-el="dock-vel-x"]'),
      velY: q('[data-el="dock-vel-y"]'),
      pitch: q('[data-el="dock-pitch"]'),
      yaw: q('[data-el="dock-yaw"]'),
      roll: q('[data-el="dock-roll"]'),
      rates: q('[data-el="dock-rates"]'),
      crosshairDot: q('[data-el="dock-crosshair-dot"]'),
      kdsLockBanner: q('[data-el="dock-lock-banner"]'),
    };
  }

  private bindStaticInteractions(): void {
    this.leftSoftkeys.forEach((btn, idx) => {
      btn.addEventListener('click', () => {
        this.leftHandlers[idx]?.();
      });
    });

    this.rightSoftkeys.forEach((btn, idx) => {
      btn.addEventListener('click', () => {
        this.rightHandlers[idx]?.();
      });
    });

    this.bottomTabButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.tab as MfdPage | undefined;
        if (target) {
          this.setPage(target);
        }
      });
    });

    this.container.querySelector('[data-hw="SEL"]')?.addEventListener('click', () => {
      const idx = PAGE_CYCLE.indexOf(this.activePage);
      const next = PAGE_CYCLE[(idx + 1) % PAGE_CYCLE.length];
      this.setPage(next);
    });

    this.container.querySelector('[data-hw="MNU"]')?.addEventListener('click', () => {
      this.toggleLegend();
    });

    // Direct schematic element clicks for tactile convenience
    this.pgsEpkn1.addEventListener('click', () => {
      const open = Boolean(this.lastKdsState?.pgs.epkn1);
      this.callbacks.onKdsCommand(open ? 'PGS_M1_CLOSE' : 'PGS_M1_OPEN');
    });
    this.pgsEpkn2.addEventListener('click', () => {
      const open = Boolean(this.lastKdsState?.pgs.epkn2);
      this.callbacks.onKdsCommand(open ? 'PGS_M2_CLOSE' : 'PGS_M2_OPEN');
    });
    this.pgsPk1.addEventListener('click', () => this.callbacks.onKdsCommand('PGS_PK1_TOGGLE'));
    this.pgsPk2.addEventListener('click', () => this.callbacks.onKdsCommand('PGS_PK2_TOGGLE'));
    this.skdK5.addEventListener('click', () => this.callbacks.onKdsCommand('SKD_K5_TOGGLE'));
    this.skdK6.addEventListener('click', () => this.callbacks.onKdsCommand('SKD_K6_TOGGLE'));
  }

  public setPage(page: MfdPage): void {
    if (page !== 'MENU') {
      this.lastNonMenuPage = page;
    }
    this.activePage = page;
    this.topTitleEl.textContent = PAGE_TITLES[page];

    (Object.keys(this.pageContainers) as MfdPage[]).forEach((key) => {
      this.pageContainers[key].hidden = key !== page;
    });

    this.bottomTabButtons.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === page);
    });

    this.refreshSoftkeys();
  }

  public toggleLegend(): void {
    if (this.activePage === 'MENU') {
      this.setPage(this.lastNonMenuPage);
    } else {
      this.setPage('MENU');
    }
  }

  public syncPortLabelsButton(visible: boolean): void {
    this.portLabelsEnabled = visible;
    this.refreshSoftkeys();
  }

  public resetPropellant(): void {
    // Handled via PropulsionSystem state; kept for InputController compatibility.
  }

  public update(
    telemetry: TelemetryData,
    controls: ControlInputs,
    kdsState: KdsState,
    kdsStatus: KdsStatus
  ): void {
    this.lastKdsState = kdsState;
    this.lastKdsStatus = kdsStatus;
    this.precisionEnabled = controls.precision;

    this.updateTopBadge(kdsStatus);
    this.updatePgsPage(kdsState, kdsStatus);
    this.updateKduPage(kdsState, kdsStatus);
    this.updateDpoPage(kdsState, kdsStatus);
    this.updateSkdPage(kdsState);
    this.updateMenuPage(kdsStatus);
    this.updateIdsPage(telemetry, kdsStatus);
    this.updateDockPage(telemetry, kdsStatus);
    this.refreshSoftkeys();
  }

  private updateTopBadge(status: KdsStatus): void {
    if (status.skdWarning) {
      this.kdsBadgeEl.textContent = 'SKD CAUTION';
      this.kdsBadgeEl.className = 'mfd-kds-pill danger';
    } else if (status.preflightComplete) {
      this.kdsBadgeEl.textContent = 'DPO READY';
      this.kdsBadgeEl.className = 'mfd-kds-pill ok';
    } else {
      this.kdsBadgeEl.textContent = 'CHECK REQ';
      this.kdsBadgeEl.className = 'mfd-kds-pill warn';
    }
  }

  private updatePgsPage(state: KdsState, status: KdsStatus): void {
    const pctA = Math.max(0, Math.min(100, (state.pgs.sideABar / 314.0) * 100));
    const pctB = Math.max(0, Math.min(100, (state.pgs.sideBBar / 325.0) * 100));

    this.pgsBarA.style.width = `${pctA.toFixed(1)}%`;
    this.pgsBarB.style.width = `${pctB.toFixed(1)}%`;
    this.pgsValA.textContent = `${state.pgs.sideABar.toFixed(1)} bar`;
    this.pgsValB.textContent = `${state.pgs.sideBBar.toFixed(1)} bar`;

    this.pgsEpkn1.classList.toggle('open', state.pgs.epkn1);
    this.pgsEpkn1.querySelector('.kds-valve-ind')!.textContent = state.pgs.epkn1 ? '[O]' : '[ ]';

    this.pgsEpkn2.classList.toggle('open', state.pgs.epkn2);
    this.pgsEpkn2.querySelector('.kds-valve-ind')!.textContent = state.pgs.epkn2 ? '[O]' : '[ ]';

    this.pgsPk1.classList.toggle('open', state.pgs.pk1Armed);
    this.pgsPk1.querySelector('.kds-valve-ind')!.textContent = state.pgs.pk1Armed ? 'ARM' : 'SAFE';

    this.pgsPk2.classList.toggle('open', state.pgs.pk2Armed);
    this.pgsPk2.querySelector('.kds-valve-ind')!.textContent = state.pgs.pk2Armed ? 'ARM' : 'SAFE';

    this.pgsPipe1.classList.toggle('live', status.pgsSideAReady);
    this.pgsPipe2.classList.toggle('live', status.pgsSideBReady);
  }

  private updateKduPage(state: KdsState, status: KdsStatus): void {
    const fuA = Math.max(0, Math.min(100, (state.kdu.sideAFuKg / 423.2) * 100));
    const oxA = Math.max(0, Math.min(100, (state.kdu.sideAOxKg / 423.2) * 100));
    const fuB = Math.max(0, Math.min(100, (state.kdu.sideBFuKg / 445.2) * 100));
    const oxB = Math.max(0, Math.min(100, (state.kdu.sideBOxKg / 445.2) * 100));

    this.kduBarAFu.style.width = `${fuA.toFixed(1)}%`;
    this.kduBarAOx.style.width = `${oxA.toFixed(1)}%`;
    this.kduBarBFu.style.width = `${fuB.toFixed(1)}%`;
    this.kduBarBOx.style.width = `${oxB.toFixed(1)}%`;

    this.kduValA.textContent = `${state.kdu.sideAFuKg.toFixed(1)} kg`;
    this.kduValB.textContent = `${state.kdu.sideBFuKg.toFixed(1)} kg`;

    this.kduEkg1.classList.toggle('open', state.kdu.ekg1);
    this.kduEko1.classList.toggle('open', state.kdu.eko1);
    this.kduEkg2.classList.toggle('open', state.kdu.ekg2);
    this.kduEko2.classList.toggle('open', state.kdu.eko2);
    this.kduEkg3.classList.toggle('open', state.kdu.ekg3);
    this.kduEko3.classList.toggle('open', state.kdu.eko3);

    this.kduSvgPaths.m1Fu.classList.toggle('live', status.manifold1Fed);
    this.kduSvgPaths.m1Ox.classList.toggle('live', status.manifold1Fed);
    this.kduSvgPaths.m2Fu.classList.toggle('live', status.manifold2Fed);
    this.kduSvgPaths.m2Ox.classList.toggle('live', status.manifold2Fed);
    this.kduSvgPaths.xFu.classList.toggle('live', status.crossFeedOpen);
    this.kduSvgPaths.xOx.classList.toggle('live', status.crossFeedOpen);
  }

  private updateDpoPage(state: KdsState, status: KdsStatus): void {
    const renderCellGroup = (cells: HTMLElement[], switchOn: boolean, fed: boolean): void => {
      cells.forEach((cell) => {
        cell.classList.toggle('active', switchOn && fed);
        cell.classList.toggle('standby', switchOn && !fed);
        cell.textContent = switchOn ? (fed ? 'A' : '!') : '';
      });
    };

    renderCellGroup(this.dpoM1Cells, state.dpo.dpoM1, status.manifold1Fed);
    renderCellGroup(this.dpoM2Cells, state.dpo.dpoM2, status.manifold2Fed);
    renderCellGroup(this.dpoBCells, state.dpo.dpoB, status.manifold1Fed || status.manifold2Fed);

    this.dpoM1Master.textContent = state.dpo.dpoM1 ? '[X]' : '[ ]';
    this.dpoM1Master.classList.toggle('active', state.dpo.dpoM1);
    this.dpoM2Master.textContent = state.dpo.dpoM2 ? '[X]' : '[ ]';
    this.dpoM2Master.classList.toggle('active', state.dpo.dpoM2);
    this.dpoBMaster.textContent = state.dpo.dpoB ? '[X]' : '[ ]';
    this.dpoBMaster.classList.toggle('active', state.dpo.dpoB);

    const attStr = status.canRotate ? 'ACTIVE' : 'LOCKED';
    const transStr = status.canTranslate ? 'ACTIVE' : 'LOCKED';
    this.dpoAuthSummary.textContent = `ATT: ${attStr} | TRANS: ${transStr}`;
    this.dpoAuthSummary.classList.toggle('ok', status.canRotate && status.canTranslate);
  }

  private updateSkdPage(state: KdsState): void {
    const { skd } = state;
    this.skdK1.classList.toggle('open', skd.k1);
    this.skdK2.classList.toggle('open', skd.k2);
    this.skdK3.classList.toggle('open', skd.k3);
    this.skdK4.classList.toggle('open', skd.k4);
    this.skdK5.classList.toggle('open', skd.k5);
    this.skdK6.classList.toggle('open', skd.k6);

    this.skdPipeA.classList.toggle('live', skd.k1 && skd.k2);
    this.skdPipeB.classList.toggle('live', skd.k3 && skd.k4);

    this.skdPropA.classList.toggle('open', skd.propellantA);
    this.skdPropB.classList.toggle('open', skd.propellantB);

    this.skdStateBox.textContent = skd.skdOn ? 'SKD ON' : 'SKD off';
    this.skdStateBox.classList.toggle('danger', skd.skdOn);
    this.skdBackupText.textContent = skd.backupMode ? '(backup mode ON)' : '(backup mode off)';
    this.skdBackupText.classList.toggle('warn', skd.backupMode);
  }

  private updateMenuPage(status: KdsStatus): void {
    const setItem = (el: HTMLElement, ok: boolean, warn = false): void => {
      el.classList.toggle('ok', ok);
      el.classList.toggle('warn', warn);
      el.querySelector('.mfd-check-mark')!.textContent = ok ? '[OK]' : warn ? '[!]' : '[ ]';
    };

    setItem(this.menuCheckPgs, status.preflightSteps.pgsReady);
    setItem(this.menuCheckKdu, status.preflightSteps.kduReady);
    setItem(this.menuCheckDpo, status.preflightSteps.dpoReady);
    setItem(this.menuCheckSkd, status.preflightSteps.skdSafe, !status.preflightSteps.skdSafe);

    this.menuOverallBadge.textContent = status.preflightComplete ? 'PREFLIGHT OK' : 'CHECK REQ';
    this.menuOverallBadge.classList.toggle('ok', status.preflightComplete);
  }

  private updateIdsPage(telemetry: TelemetryData, status: KdsStatus): void {
    const sgn = (val: number, digits = 1): string => `${val >= 0 ? '+' : ''}${val.toFixed(digits)}`;

    this.idsElements.statusPill.textContent = telemetry.status.toUpperCase();
    this.idsElements.statusPill.className = `ids-pill state-${telemetry.status.toLowerCase().replace(/\s+/g, '-')}`;

    this.idsElements.kdsAuth.textContent = status.preflightComplete ? 'DPO READY' : 'KDS LOCK';
    this.idsElements.kdsAuth.classList.toggle('ok', status.preflightComplete);

    this.idsElements.range.textContent = `${telemetry.range.toFixed(1)} m`;
    this.idsElements.closing.textContent = `${sgn(telemetry.closingRate, 2)} m/s`;
    this.idsElements.xPos.textContent = telemetry.lateralOffsetX.toFixed(1);
    this.idsElements.yPos.textContent = telemetry.lateralOffsetY.toFixed(1);
    this.idsElements.zPos.textContent = `${telemetry.axialDistance.toFixed(1)} m`;

    this.idsElements.pitchErr.textContent = `${sgn(telemetry.pitchDeg)}°`;
    this.idsElements.yawErr.textContent = `${sgn(telemetry.yawDeg)}°`;
    this.idsElements.rollErr.textContent = `${sgn(telemetry.rollDeg)}°`;
    this.idsElements.pitchRate.textContent = `${sgn(telemetry.pitchRateDeg)}°/s`;
    this.idsElements.yawRate.textContent = `${sgn(telemetry.yawRateDeg)}°/s`;
    this.idsElements.rollRate.textContent = `${sgn(telemetry.rollRateDeg)}°/s`;

    const deadband = 0.25;
    this.idsElements.arrowRight.classList.toggle('active', telemetry.lateralOffsetX < -deadband);
    this.idsElements.arrowLeft.classList.toggle('active', telemetry.lateralOffsetX > deadband);
    this.idsElements.arrowUp.classList.toggle('active', telemetry.lateralOffsetY < -deadband);
    this.idsElements.arrowDown.classList.toggle('active', telemetry.lateralOffsetY > deadband);
  }

  private updateDockPage(telemetry: TelemetryData, status: KdsStatus): void {
    const sgn = (val: number, digits = 1): string => `${val >= 0 ? '+' : ''}${val.toFixed(digits)}`;

    this.dockElements.kdsLockBanner.hidden = status.canRotate && status.canTranslate;
    this.dockElements.status.textContent = telemetry.status.toUpperCase();
    this.dockElements.range.textContent = `${telemetry.range.toFixed(2)} m`;
    this.dockElements.axial.textContent = `${telemetry.axialDistance.toFixed(2)} m`;
    this.dockElements.closing.textContent = `${sgn(telemetry.closingRate, 2)} m/s`;
    this.dockElements.latX.textContent = sgn(telemetry.lateralOffsetX, 2);
    this.dockElements.latY.textContent = sgn(telemetry.lateralOffsetY, 2);
    this.dockElements.velX.textContent = sgn(telemetry.lateralVelocityX, 2);
    this.dockElements.velY.textContent = sgn(telemetry.lateralVelocityY, 2);
    this.dockElements.pitch.textContent = `${sgn(telemetry.pitchDeg)}°`;
    this.dockElements.yaw.textContent = `${sgn(telemetry.yawDeg)}°`;
    this.dockElements.roll.textContent = `${sgn(telemetry.rollDeg)}°`;
    this.dockElements.rates.textContent =
      `${telemetry.pitchRateDeg.toFixed(1)} / ${telemetry.yawRateDeg.toFixed(1)} / ${telemetry.rollRateDeg.toFixed(1)}`;

    const px = Math.max(-44, Math.min(44, telemetry.lateralOffsetX * 4.5));
    const py = Math.max(-44, Math.min(44, -telemetry.lateralOffsetY * 4.5));
    this.dockElements.crosshairDot.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px)`;
  }

  private stepPage(delta: number): void {
    const idx = PAGE_CYCLE.indexOf(this.activePage);
    const nextIdx = (idx + delta + PAGE_CYCLE.length) % PAGE_CYCLE.length;
    this.setPage(PAGE_CYCLE[nextIdx]);
  }

  private refreshSoftkeys(): void {
    const kds = this.lastKdsState;
    const status = this.lastKdsStatus;

    let left: SoftkeyConfig[];
    let right: SoftkeyConfig[];

    const prevKey: SoftkeyConfig = { label: '<<', onClick: () => this.stepPage(-1) };
    const nextKey: SoftkeyConfig = { label: '>>', onClick: () => this.stepPage(1) };
    const backMenuKey: SoftkeyConfig = { label: '<--', onClick: () => this.setPage('MENU') };
    const blank: SoftkeyConfig = { label: '', disabled: true };

    switch (this.activePage) {
      case 'PGS':
        left = [
          blank,
          { label: 'M1+', active: kds?.pgs.epkn1, onClick: () => this.callbacks.onKdsCommand('PGS_M1_OPEN') },
          { label: 'ARM', active: kds?.pgs.pk1Armed, onClick: () => this.callbacks.onKdsCommand('PGS_PK1_TOGGLE') },
          blank,
          { label: 'M2+', active: kds?.pgs.epkn2, onClick: () => this.callbacks.onKdsCommand('PGS_M2_OPEN') },
          prevKey,
        ];
        right = [
          backMenuKey,
          { label: 'M1-', active: kds ? !kds.pgs.epkn1 : false, onClick: () => this.callbacks.onKdsCommand('PGS_M1_CLOSE') },
          { label: 'ARM', active: kds?.pgs.pk2Armed, onClick: () => this.callbacks.onKdsCommand('PGS_PK2_TOGGLE') },
          blank,
          { label: 'M2-', active: kds ? !kds.pgs.epkn2 : false, onClick: () => this.callbacks.onKdsCommand('PGS_M2_CLOSE') },
          nextKey,
        ];
        break;

      case 'KDU':
        left = [
          blank,
          { label: 'M1+', active: kds ? kds.kdu.ekg1 && kds.kdu.eko1 : false, onClick: () => this.callbacks.onKdsCommand('KDU_M1_OPEN') },
          blank,
          blank,
          { label: 'M2+', active: kds ? kds.kdu.ekg2 && kds.kdu.eko2 : false, onClick: () => this.callbacks.onKdsCommand('KDU_M2_OPEN') },
          prevKey,
        ];
        right = [
          backMenuKey,
          { label: 'M1-', active: kds ? !kds.kdu.ekg1 && !kds.kdu.eko1 : false, onClick: () => this.callbacks.onKdsCommand('KDU_M1_CLOSE') },
          { label: 'X+', active: kds ? kds.kdu.ekg3 && kds.kdu.eko3 : false, onClick: () => this.callbacks.onKdsCommand('KDU_CROSS_OPEN') },
          { label: 'X-', active: kds ? !kds.kdu.ekg3 && !kds.kdu.eko3 : false, onClick: () => this.callbacks.onKdsCommand('KDU_CROSS_CLOSE') },
          { label: 'M2-', active: kds ? !kds.kdu.ekg2 && !kds.kdu.eko2 : false, onClick: () => this.callbacks.onKdsCommand('KDU_M2_CLOSE') },
          nextKey,
        ];
        break;

      case 'DPO':
        left = [
          blank,
          { label: 'M1+', active: kds?.dpo.dpoM1, onClick: () => this.callbacks.onKdsCommand('DPO_M1_ON') },
          { label: 'M2+', active: kds?.dpo.dpoM2, onClick: () => this.callbacks.onKdsCommand('DPO_M2_ON') },
          blank,
          { label: 'B+', active: kds?.dpo.dpoB, onClick: () => this.callbacks.onKdsCommand('DPO_B_ON') },
          prevKey,
        ];
        right = [
          backMenuKey,
          { label: 'M1-', active: kds ? !kds.dpo.dpoM1 : false, onClick: () => this.callbacks.onKdsCommand('DPO_M1_OFF') },
          { label: 'M2-', active: kds ? !kds.dpo.dpoM2 : false, onClick: () => this.callbacks.onKdsCommand('DPO_M2_OFF') },
          blank,
          { label: 'B-', active: kds ? !kds.dpo.dpoB : false, onClick: () => this.callbacks.onKdsCommand('DPO_B_OFF') },
          nextKey,
        ];
        break;

      case 'SKD':
        left = [
          blank,
          { label: 'MA+', active: kds ? kds.skd.k1 && kds.skd.k2 : false, onClick: () => this.callbacks.onKdsCommand('SKD_MA_OPEN') },
          { label: 'MA-', active: kds ? !kds.skd.k1 && !kds.skd.k2 : false, onClick: () => this.callbacks.onKdsCommand('SKD_MA_CLOSE') },
          { label: 'MB+', active: kds ? kds.skd.k3 && kds.skd.k4 : false, onClick: () => this.callbacks.onKdsCommand('SKD_MB_OPEN') },
          { label: 'MB-', active: kds ? !kds.skd.k3 && !kds.skd.k4 : false, onClick: () => this.callbacks.onKdsCommand('SKD_MB_CLOSE') },
          prevKey,
        ];
        right = [
          backMenuKey,
          blank,
          { label: 'On', active: kds?.skd.skdOn, tone: 'warn', onClick: () => this.callbacks.onKdsCommand('SKD_ON') },
          { label: 'Off', active: kds ? !kds.skd.skdOn : true, onClick: () => this.callbacks.onKdsCommand('SKD_OFF') },
          { label: 'BCK', active: kds?.skd.backupMode, onClick: () => this.callbacks.onKdsCommand('SKD_BCK_TOGGLE') },
          nextKey,
        ];
        break;

      case 'MENU':
        left = [
          { label: 'PGS', active: status?.preflightSteps.pgsReady, onClick: () => this.setPage('PGS') },
          { label: 'KDU', active: status?.preflightSteps.kduReady, onClick: () => this.setPage('KDU') },
          { label: 'DPO', active: status?.preflightSteps.dpoReady, onClick: () => this.setPage('DPO') },
          { label: 'SKD', tone: status?.skdWarning ? 'warn' : 'green', onClick: () => this.setPage('SKD') },
          { label: 'AUTO', active: status?.preflightComplete, onClick: () => this.callbacks.onQuickReady() },
          prevKey,
        ];
        right = [
          { label: 'IDS', onClick: () => this.setPage('IDS') },
          { label: 'DOCK', onClick: () => this.setPage('DOCK') },
          { label: 'KEYS', onClick: () => this.setPage('KEYS') },
          { label: 'PORT', active: this.portLabelsEnabled, onClick: () => { this.portLabelsEnabled = this.callbacks.onTogglePortLabels(); this.refreshSoftkeys(); } },
          { label: 'GRID', active: this.gridEnabled, onClick: () => { this.gridEnabled = this.callbacks.onToggleGrid(); this.refreshSoftkeys(); } },
          nextKey,
        ];
        break;

      default:
        left = [
          { label: 'PGS', onClick: () => this.setPage('PGS') },
          { label: 'DPO', onClick: () => this.setPage('DPO') },
          { label: 'PORT', active: this.portLabelsEnabled, onClick: () => { this.portLabelsEnabled = this.callbacks.onTogglePortLabels(); this.refreshSoftkeys(); } },
          { label: 'PREC', active: this.precisionEnabled, onClick: () => { this.precisionEnabled = this.callbacks.onTogglePrecision(); this.refreshSoftkeys(); } },
          { label: 'GRID', active: this.gridEnabled, onClick: () => { this.gridEnabled = this.callbacks.onToggleGrid(); this.refreshSoftkeys(); } },
          prevKey,
        ];
        right = [
          backMenuKey,
          { label: 'IDS', active: this.activePage === 'IDS', onClick: () => this.setPage('IDS') },
          { label: 'DOCK', active: this.activePage === 'DOCK', onClick: () => this.setPage('DOCK') },
          { label: 'KEYS', active: this.activePage === 'KEYS', onClick: () => this.setPage('KEYS') },
          { label: 'RST', onClick: () => this.callbacks.onReset() },
          nextKey,
        ];
        break;
    }

    this.applySoftkeyColumn(this.leftSoftkeys, this.leftHandlers, left);
    this.applySoftkeyColumn(this.rightSoftkeys, this.rightHandlers, right);
  }

  private applySoftkeyColumn(
    buttons: HTMLButtonElement[],
    handlers: Array<(() => void) | null>,
    configs: SoftkeyConfig[]
  ): void {
    buttons.forEach((btn, idx) => {
      const cfg = configs[idx] ?? { label: '', disabled: true };
      btn.textContent = cfg.label;
      btn.disabled = Boolean(cfg.disabled);
      btn.classList.toggle('empty', !cfg.label);
      btn.classList.toggle('active', Boolean(cfg.active));
      btn.classList.toggle('warn', cfg.tone === 'warn');
      handlers[idx] = cfg.onClick ?? null;
    });
  }
}
