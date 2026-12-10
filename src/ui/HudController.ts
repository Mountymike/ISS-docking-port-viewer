import type { KdsCommand, KdsState, KdsStatus } from '../physics/PropulsionSystem';
import type { ControlInputs, TelemetryData } from '../physics/types';
import type { DockingPortDescriptor } from '../scene/ISSBuilder';

export type MfdPage =
  | 'ORBIT'
  | 'MODE_SELECT'
  | 'SOYUZ_SYSTEMS'
  | 'PGS'
  | 'KDU'
  | 'DPO'
  | 'SKD'
  | 'SEP'
  | 'OVP'
  | 'MENU'
  | 'IDS'
  | 'DOCK'
  | 'KEYS';

interface SoftkeyConfig {
  label: string;
  active?: boolean;
  tone?: 'green' | 'warn' | 'dim';
  disabled?: boolean;
  unassigned?: boolean;
  onClick?: () => void;
}

export interface HudCallbacks {
  onReset: () => void;
  onToggleGrid: () => boolean;
  onTogglePortLabels: () => boolean;
  onTogglePrecision: () => boolean;
  onKdsCommand: (command: KdsCommand) => void;
  onQuickReady: () => void;
  onToggleSmis: (enabled: boolean) => void;
  dockingPorts: readonly DockingPortDescriptor[];
  onSelectDockingPort: (portId: number | null) => void;
}

export interface SoyuzAuxState {
  sepPortPct: number;
  sepStarboardPct: number;
  smisEnabled: boolean;
}

const PAGE_CYCLE: MfdPage[] = ['ORBIT', 'PGS', 'KDU', 'DPO', 'SKD', 'IDS', 'DOCK', 'KEYS', 'MENU'];
const KDS_SUBPAGES: readonly MfdPage[] = ['PGS', 'KDU', 'DPO', 'SKD'];

const PAGE_TITLES: Record<MfdPage, string> = {
  ORBIT: 'Orbit: Earth',
  MODE_SELECT: 'MODE SELECT',
  SOYUZ_SYSTEMS: 'Soyuz-1-CM',
  PGS: 'Soyuz-1-CM | OM | SM',
  KDU: 'Soyuz-1-CM | OM | SM',
  DPO: 'Soyuz-1-CM | OM | SM',
  SKD: 'Soyuz-1-CM | OM | SM',
  SEP: 'Soyuz-1-CM | OM | SM',
  OVP: 'Soyuz-1-CM | OM | SM',
  MENU: 'IRS-MFD // SYSTEM DIRECTORY',
  IDS: 'ISS DOCKING STATUS (IDS)',
  DOCK: 'APPR/DOCK 1',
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

  private activePage: MfdPage = 'ORBIT';
  private lastNonMenuPage: MfdPage = 'ORBIT';
  private lastActiveMode: MfdPage = 'ORBIT';
  private gridEnabled = true;
  private portLabelsEnabled = false;
  private invertMfdTranslation = false;
  private invertMfdRotation = false;
  private precisionEnabled = false;
  private sepPortPct = 100;
  private sepStarboardPct = 100;
  private smisEnabled = false;
  private selectedDockPortId: number | null = null;
  private dockTargetMenuOpen = false;

  private orbitStartMs = performance.now();
  private readonly orbitRef: 'Earth' | 'ISS' = 'Earth';
  private readonly orbitFrame: 'ECL' | 'EQU' = 'ECL';
  private readonly orbitProj: 'ECL' | 'SHP' | 'EQU' = 'ECL';
  private readonly orbitDistMode: 'RAD' | 'ALT' = 'RAD';
  private readonly orbitDisplayMode: 'BOTH' | 'EL' | 'GRF' = 'BOTH';
  private readonly orbitNodesVisible = true;

  private lastKdsState: KdsState | null = null;
  private lastKdsStatus: KdsStatus | null = null;
  private lastTelemetry: TelemetryData | null = null;

  private leftSoftkeys: HTMLButtonElement[] = [];
  private rightSoftkeys: HTMLButtonElement[] = [];
  private leftHandlers: Array<(() => void) | null> = Array(6).fill(null);
  private rightHandlers: Array<(() => void) | null> = Array(6).fill(null);

  private topBarEl!: HTMLElement;
  private tabStripEl!: HTMLElement;
  private topTitleEl!: HTMLElement;
  private kdsBadgeEl!: HTMLElement;
  private pageContainers!: Record<MfdPage, HTMLElement>;
  private bottomTabButtons: HTMLButtonElement[] = [];

  // ORBIT page elements
  private orbitRefEl!: HTMLElement;
  private orbitFrmPrjEl!: HTMLElement;
  private orbitElementsEl!: HTMLElement;
  private orbitSvgEl!: SVGSVGElement;
  private orbitEllipseEl!: SVGEllipseElement;
  private orbitNodesLineEl!: SVGLineElement;
  private orbitNodeTopEl!: SVGCircleElement;
  private orbitNodeBotEl!: SVGCircleElement;
  private orbitRadiusLineEl!: SVGLineElement;

  // PGS elements
  private pgsBarA!: SVGRectElement;
  private pgsBarB!: SVGRectElement;
  private pgsValA!: SVGTextElement;
  private pgsValB!: SVGTextElement;
  private pgsEpkn1X!: SVGGElement;
  private pgsEpkn2X!: SVGGElement;
  private pgsPk1X!: SVGGElement;
  private pgsPk2X!: SVGGElement;

  // KDU elements
  private kduBarAFu!: SVGRectElement;
  private kduBarAOx!: SVGRectElement;
  private kduBarBFu!: SVGRectElement;
  private kduBarBOx!: SVGRectElement;
  private kduValA!: SVGTextElement;
  private kduValB!: SVGTextElement;
  private kduEkg1X!: SVGGElement;
  private kduEko1X!: SVGGElement;
  private kduEkg2X!: SVGGElement;
  private kduEko2X!: SVGGElement;
  private kduEkg3X!: SVGGElement;
  private kduEko3X!: SVGGElement;

  // DPO elements
  private dpoM1MasterX!: SVGGElement;
  private dpoM2MasterX!: SVGGElement;
  private dpoBMasterX!: SVGGElement;
  private dpoM1Xs: SVGGElement[] = [];
  private dpoM2Xs: SVGGElement[] = [];
  private dpoBXs: SVGGElement[] = [];

  // SKD elements
  private skdBarA!: SVGRectElement;
  private skdBarB!: SVGRectElement;
  private skdK1X!: SVGGElement;
  private skdK2X!: SVGGElement;
  private skdK3X!: SVGGElement;
  private skdK4X!: SVGGElement;
  private skdK5X!: SVGGElement;
  private skdK6X!: SVGGElement;
  private skdStateText!: SVGTextElement;
  private skdBackupText!: SVGTextElement;

  // SEP / OVP elements
  private sepPortBar!: SVGRectElement;
  private sepStarboardBar!: SVGRectElement;
  private sepPortVal!: SVGTextElement;
  private sepStarboardVal!: SVGTextElement;
  private ovpSmisX!: SVGGElement;

  // MENU checklist elements
  private menuCheckPgs!: HTMLElement;
  private menuCheckKdu!: HTMLElement;
  private menuCheckDpo!: HTMLElement;
  private menuCheckSkd!: HTMLElement;
  private menuOverallBadge!: HTMLElement;

  // DOCK TGT dropdown & unified KURS IDS instrumentation elements
  private dockNosigGroupEl!: SVGGElement;
  private dockIdsGroupEl!: SVGGElement;
  private dockIdsBadgeBgEl!: SVGRectElement;
  private dockIdsBadgeTextEl!: SVGTextElement;
  private dockDockedBannerEl!: SVGGElement;
  private dockIdsTgtEl!: SVGTextElement;
  private dockTofsValEl!: SVGTSpanElement;
  private dockTvelValEl!: SVGTSpanElement;
  private dockCorridorEl!: SVGCircleElement;
  private dockTofsCrossEl!: SVGGElement;
  private dockAttXEl!: SVGGElement;
  private dockAttOobEl!: SVGPolygonElement;
  private dockTvelArrowEl!: SVGGElement;
  private dockTvelShaftEl!: SVGLineElement;
  private dockTvelHeadEl!: SVGPolygonElement;
  private dockRollTriEl!: SVGPolygonElement;
  private dockDstValEl!: SVGTextElement;
  private dockDstBarEl!: SVGRectElement;
  private dockCvelValEl!: SVGTextElement;
  private dockCvelBarEl!: SVGRectElement;
  private dockTargetMenuEl!: HTMLElement;
  private dockTargetOptionEls: HTMLButtonElement[] = [];

  private readonly handleGlobalKeyDown = (event: KeyboardEvent): void => {
    if (this.dockTargetMenuOpen && event.code === 'Escape') {
      this.setDockTargetMenuOpen(false);
    }
  };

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

  constructor(container: HTMLElement, callbacks: HudCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.renderShell();
    this.bindStaticInteractions();
    this.setPage('ORBIT');
    this.updateOrbitPage();
  }

  private renderShell(): void {
    const leftButtonsHtml = Array.from({ length: 6 }, (_, i) =>
      `<button type="button" class="mfd-softkey" data-side="L" data-slot="${i}"></button>`
    ).join('');

    const rightButtonsHtml = Array.from({ length: 6 }, (_, i) =>
      `<button type="button" class="mfd-softkey" data-side="R" data-slot="${i}"></button>`
    ).join('');

    this.container.innerHTML = `
      <div class="mfd-bezel" role="region" aria-label="Soyuz IRS Multi-Function Display">
        <div class="mfd-screen-frame">
          <div class="mfd-lcd">
            <div class="mfd-softkey-col left" data-el="softkeys-left">
              ${leftButtonsHtml}
            </div>

            <div class="mfd-center">
              <div class="mfd-top-bar" data-el="mfd-top-bar">
                <span class="mfd-top-title" data-el="top-title">Orbit: Earth</span>
                <span class="mfd-kds-pill warn" data-el="kds-pill">CHECK REQ</span>
              </div>

              <div class="mfd-page-host">
                ${this.buildOrbitPageHtml()}
                ${this.buildModeSelectPageHtml()}
                ${this.buildSoyuzSystemsPageHtml()}
                ${this.buildPgsPageHtml()}
                ${this.buildKduPageHtml()}
                ${this.buildDpoPageHtml()}
                ${this.buildSkdPageHtml()}
                ${this.buildSepPageHtml()}
                ${this.buildOvpPageHtml()}
                ${this.buildMenuPageHtml()}
                ${this.buildIdsPageHtml()}
                ${this.buildDockPageHtml()}
                ${this.buildKeysPageHtml()}
              </div>

              <div class="mfd-tab-strip" data-el="tab-strip">
                <button type="button" class="mfd-tab" data-tab="ORBIT">ORB</button>
                <span class="mfd-tab-sep">|</span>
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

          <div class="mfd-bottom-bar">
            <div class="mfd-bottom-spacer"></div>
            <button type="button" class="mfd-hw-green-btn" data-hw="SEL" title="Select MFD Mode">SEL</button>
            <div class="mfd-bottom-spacer"></div>
            <button type="button" class="mfd-hw-green-btn unassigned" data-hw="MNU" disabled>MNU</button>
            <div class="mfd-bottom-spacer"></div>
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

    this.topBarEl = this.container.querySelector('[data-el="mfd-top-bar"]')!;
    this.tabStripEl = this.container.querySelector('[data-el="tab-strip"]')!;
    this.topTitleEl = this.container.querySelector('[data-el="top-title"]')!;
    this.kdsBadgeEl = this.container.querySelector('[data-el="kds-pill"]')!;
    this.bottomTabButtons = Array.from(
      this.container.querySelectorAll<HTMLButtonElement>('[data-tab]')
    );

    this.pageContainers = {
      ORBIT: this.container.querySelector('[data-page="ORBIT"]')!,
      MODE_SELECT: this.container.querySelector('[data-page="MODE_SELECT"]')!,
      SOYUZ_SYSTEMS: this.container.querySelector('[data-page="SOYUZ_SYSTEMS"]')!,
      PGS: this.container.querySelector('[data-page="PGS"]')!,
      KDU: this.container.querySelector('[data-page="KDU"]')!,
      DPO: this.container.querySelector('[data-page="DPO"]')!,
      SKD: this.container.querySelector('[data-page="SKD"]')!,
      SEP: this.container.querySelector('[data-page="SEP"]')!,
      OVP: this.container.querySelector('[data-page="OVP"]')!,
      MENU: this.container.querySelector('[data-page="MENU"]')!,
      IDS: this.container.querySelector('[data-page="IDS"]')!,
      DOCK: this.container.querySelector('[data-page="DOCK"]')!,
      KEYS: this.container.querySelector('[data-page="KEYS"]')!,
    };

    this.cachePageElements();
  }

  private buildOrbitPageHtml(): string {
    return `
      <section class="mfd-page" data-page="ORBIT">
        <div class="orbit-wrap">
          <div class="orbit-header">
            <span data-el="orbit-ref">Orbit: Earth</span>
            <span data-el="orbit-frm-prj">Frm ECL  Prj ECL</span>
          </div>

          <div class="orbit-body">
            <svg class="orbit-svg" data-el="orbit-svg" viewBox="0 0 320 300" aria-hidden="true">
              <circle cx="166" cy="150" r="134" fill="none" stroke="#e4e8f2" stroke-width="1.5" />
              <g data-el="orbit-plane-group" transform="rotate(8 166 150)">
                <ellipse
                  data-el="orbit-ellipse"
                  cx="166"
                  cy="150"
                  rx="105"
                  ry="142"
                  fill="none"
                  stroke="#65f275"
                  stroke-width="1.5"
                />
                <line
                  data-el="orbit-nodes-line"
                  x1="166"
                  y1="8"
                  x2="166"
                  y2="292"
                  stroke="#c8f5ce"
                  stroke-dasharray="3 2.5"
                  stroke-width="1.1"
                />
                <circle
                  data-el="orbit-node-top"
                  cx="166"
                  cy="8"
                  r="3.4"
                  fill="#050a07"
                  stroke="#65f275"
                  stroke-width="1.2"
                />
                <circle
                  data-el="orbit-node-bot"
                  cx="166"
                  cy="292"
                  r="3.4"
                  fill="#65f275"
                />
                <line
                  data-el="orbit-radius-line"
                  x1="166"
                  y1="150"
                  x2="227"
                  y2="265"
                  stroke="#d6f8da"
                  stroke-width="1.3"
                />
              </g>
            </svg>

            <pre class="orbit-elements" data-el="orbit-elements"></pre>
          </div>

          <div class="orbit-grav">G 1.00</div>
        </div>
      </section>
    `;
  }

  private buildModeSelectPageHtml(): string {
    const rows: Array<[string, string]> = [
      ['Orbit', 'Align Planes'],
      ['Surface', 'Sync Orbit'],
      ['Map', 'Transfer'],
      ['HSI', 'COM/NAV'],
      ['VOR/VTOL', 'Soyuz Systems'],
      ['Docking', 'Radio/Radar/Mp3'],
    ];

    const rowsHtml = rows
      .map(
        ([left, right]) => `
          <div class="mode-select-row">
            <span class="mode-select-left">${left}</span>
            <span class="mode-select-right">${right}</span>
          </div>`
      )
      .join('');

    return `
      <section class="mfd-page" data-page="MODE_SELECT" hidden>
        <div class="mode-select-wrap">
          <div class="mode-select-title">MODE SELECT</div>
          <div class="mode-select-grid">
            ${rowsHtml}
          </div>
        </div>
      </section>
    `;
  }

  private buildSoyuzSystemsPageHtml(): string {
    return `
      <section class="mfd-page" data-page="SOYUZ_SYSTEMS" hidden>
        <div class="soyuz-sys-wrap">
          <div class="soyuz-sys-header">
            <div class="soyuz-sys-craft">Soyuz-1-CM</div>
            <div class="soyuz-sys-mod">OM</div>
            <div class="soyuz-sys-mod">SM</div>
          </div>
          <div class="soyuz-sys-row">KDS (Propulsion)</div>
          <div class="soyuz-sys-row">SEP (Power)</div>
          <div class="soyuz-sys-row">OVP (Optics)</div>
          <div class="soyuz-sys-row">SUD (Guidance)</div>
          <div class="soyuz-sys-row">KURS</div>
        </div>
      </section>
    `;
  }

  private buildPgsPageHtml(): string {
    return `
      <section class="mfd-page" data-page="PGS" hidden>
        <div class="pgs-screen">
          <div class="soyuz-sys-header">
            <div class="soyuz-sys-craft">Soyuz-1-CM</div>
            <div class="soyuz-sys-mod">OM</div>
            <div class="soyuz-sys-mod">SM</div>
          </div>

          <div class="pgs-stage">
            <svg class="pgs-svg" viewBox="0 0 460 320" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
              <!-- Subtle full-width horizontal guide rules -->
              <line x1="0" y1="128" x2="460" y2="128" class="pgs-guide-line" />
              <line x1="0" y1="206" x2="460" y2="206" class="pgs-guide-line" />

              <!-- Side A helium gauge -->
              <text x="10" y="42" class="pgs-svg-text">Side A</text>
              <rect x="10" y="54" width="302" height="36" class="pgs-bar-outer" />
              <rect x="15" y="59" width="258" height="26" class="pgs-bar-rect" data-el="pgs-bar-a" />
              <text x="10" y="116" class="pgs-svg-text" data-el="pgs-val-a">314.0 bar</text>

              <!-- Side B helium gauge -->
              <text x="10" y="229" class="pgs-svg-text">Side B</text>
              <rect x="10" y="241" width="302" height="36" class="pgs-bar-outer" />
              <rect x="15" y="246" width="267" height="26" class="pgs-bar-rect" data-el="pgs-bar-b" />
              <text x="10" y="303" class="pgs-svg-text" data-el="pgs-val-b">325.0 bar</text>

              <!-- Green H-manifold piping aligned with Side A (y=72) & Side B (y=259) -->
              <line x1="320" y1="72" x2="372" y2="72" class="pgs-pipe" />
              <line x1="404" y1="72" x2="452" y2="72" class="pgs-pipe" />
              <line x1="320" y1="259" x2="372" y2="259" class="pgs-pipe" />
              <line x1="404" y1="259" x2="452" y2="259" class="pgs-pipe" />
              <line x1="346" y1="72" x2="346" y2="259" class="pgs-pipe" />
              <line x1="428" y1="72" x2="428" y2="259" class="pgs-pipe" />

              <!-- EPKN1 valve box & green X -->
              <text x="388" y="40" text-anchor="middle" class="pgs-svg-label">EPKN1</text>
              <rect x="372" y="56" width="32" height="32" class="pgs-box" />
              <g class="pgs-x-mark" data-el="pgs-epkn1-x" visibility="hidden" opacity="0">
                <line x1="376" y1="60" x2="400" y2="84" />
                <line x1="400" y1="60" x2="376" y2="84" />
              </g>

              <!-- PK1 valve box & green X -->
              <text x="322" y="138" text-anchor="end" dominant-baseline="central" class="pgs-svg-label">PK1</text>
              <rect x="330" y="122" width="32" height="32" class="pgs-box" />
              <g class="pgs-x-mark" data-el="pgs-pk1-x" visibility="hidden" opacity="0">
                <line x1="334" y1="126" x2="358" y2="150" />
                <line x1="358" y1="126" x2="334" y2="150" />
              </g>

              <!-- PK2 valve box & green X -->
              <text x="404" y="190" text-anchor="end" dominant-baseline="central" class="pgs-svg-label">PK2</text>
              <rect x="412" y="174" width="32" height="32" class="pgs-box" />
              <g class="pgs-x-mark" data-el="pgs-pk2-x" visibility="hidden" opacity="0">
                <line x1="416" y1="178" x2="440" y2="202" />
                <line x1="440" y1="178" x2="416" y2="202" />
              </g>

              <!-- EPKN2 valve box & green X -->
              <rect x="372" y="243" width="32" height="32" class="pgs-box" />
              <g class="pgs-x-mark" data-el="pgs-epkn2-x" visibility="hidden" opacity="0">
                <line x1="376" y1="247" x2="400" y2="271" />
                <line x1="400" y1="247" x2="376" y2="271" />
              </g>
              <text x="388" y="300" text-anchor="middle" class="pgs-svg-label">EPKN2</text>
            </svg>
          </div>

          <div class="kds-subtabs">
            <span class="kds-subtab active">PGS</span>
            <span class="kds-subtab">KDU</span>
            <span class="kds-subtab">DPO</span>
            <span class="kds-subtab">SKD</span>
          </div>
        </div>
      </section>
    `;
  }

  private buildSvgXBox(x: number, y: number, size: number, attrs: string): string {
    const pad = 4;
    return `
      <rect x="${x}" y="${y}" width="${size}" height="${size}" class="pgs-box" />
      <g class="pgs-x-mark" ${attrs} visibility="hidden" opacity="0">
        <line x1="${x + pad}" y1="${y + pad}" x2="${x + size - pad}" y2="${y + size - pad}" />
        <line x1="${x + size - pad}" y1="${y + pad}" x2="${x + pad}" y2="${y + size - pad}" />
      </g>`;
  }

  private buildKduPageHtml(): string {
    return `
      <section class="mfd-page" data-page="KDU" hidden>
        <div class="pgs-screen">
          <div class="soyuz-sys-header">
            <div class="soyuz-sys-craft">Soyuz-1-CM</div>
            <div class="soyuz-sys-mod">OM</div>
            <div class="soyuz-sys-mod">SM</div>
          </div>

          <div class="pgs-stage">
            <svg class="pgs-svg" viewBox="0 0 460 320" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
              <!-- Subtle full-width horizontal guide rules -->
              <line x1="0" y1="138" x2="460" y2="138" class="pgs-guide-line" />
              <line x1="0" y1="202" x2="460" y2="202" class="pgs-guide-line" />

              <!-- Side A Propellant Bars -->
              <text x="10" y="24" class="pgs-svg-text">Side A</text>
              <text x="10" y="55" class="pgs-svg-label">Fu</text>
              <rect x="44" y="34" width="242" height="26" class="pgs-bar-outer" />
              <rect x="48" y="38" width="212" height="18" class="pgs-bar-rect" data-el="kdu-bar-a-fu" />

              <text x="10" y="89" class="pgs-svg-label">Ox</text>
              <rect x="44" y="68" width="242" height="26" class="pgs-bar-outer" />
              <rect x="48" y="72" width="212" height="18" class="pgs-bar-rect" data-el="kdu-bar-a-ox" />

              <text x="44" y="122" class="pgs-svg-text" data-el="kdu-val-a">423.2 kg</text>

              <!-- Side B Propellant Bars -->
              <text x="10" y="224" class="pgs-svg-text">Side B</text>
              <text x="10" y="254" class="pgs-svg-label">Fu</text>
              <rect x="44" y="233" width="242" height="26" class="pgs-bar-outer" />
              <rect x="48" y="237" width="222" height="18" class="pgs-bar-rect" data-el="kdu-bar-b-fu" />

              <text x="10" y="288" class="pgs-svg-label">Ox</text>
              <rect x="44" y="267" width="242" height="26" class="pgs-bar-outer" />
              <rect x="48" y="271" width="222" height="18" class="pgs-bar-rect" data-el="kdu-bar-b-ox" />

              <text x="44" y="316" class="pgs-svg-text" data-el="kdu-val-b">445.2 kg</text>

              <!-- Propellant Manifold Piping (Blue = Fuel, Pink = Oxidizer) -->
              <line x1="292" y1="47" x2="452" y2="47" class="kds-pipe-fuel" />
              <line x1="292" y1="81" x2="452" y2="81" class="kds-pipe-ox" />
              <line x1="292" y1="246" x2="452" y2="246" class="kds-pipe-fuel" />
              <line x1="292" y1="280" x2="452" y2="280" class="kds-pipe-ox" />
              <line x1="398" y1="47" x2="398" y2="246" class="kds-pipe-fuel" />
              <line x1="430" y1="81" x2="430" y2="280" class="kds-pipe-ox" />

              <!-- Side A Manifold 1 Valves -->
              <text x="360" y="22" text-anchor="middle" class="pgs-svg-label">EKG1</text>
              ${this.buildSvgXBox(346, 33, 28, 'data-el="kdu-ekg1-x"')}
              ${this.buildSvgXBox(346, 67, 28, 'data-el="kdu-eko1-x"')}
              <text x="360" y="114" text-anchor="middle" class="pgs-svg-label">EKO1</text>

              <!-- Cross-Feed Valves EKG3 / EKO3 -->
              <text x="378" y="156" text-anchor="end" dominant-baseline="central" class="pgs-svg-label">EKG3</text>
              ${this.buildSvgXBox(384, 142, 28, 'data-el="kdu-ekg3-x"')}
              <text x="410" y="188" text-anchor="end" dominant-baseline="central" class="pgs-svg-label">EKO3</text>
              ${this.buildSvgXBox(416, 174, 28, 'data-el="kdu-eko3-x"')}

              <!-- Side B Manifold 2 Valves -->
              <text x="360" y="222" text-anchor="middle" class="pgs-svg-label">EKG2</text>
              ${this.buildSvgXBox(346, 232, 28, 'data-el="kdu-ekg2-x"')}
              ${this.buildSvgXBox(346, 266, 28, 'data-el="kdu-eko2-x"')}
              <text x="360" y="314" text-anchor="middle" class="pgs-svg-label">EKO2</text>
            </svg>
          </div>

          <div class="kds-subtabs">
            <span class="kds-subtab">PGS</span>
            <span class="kds-subtab active">KDU</span>
            <span class="kds-subtab">DPO</span>
            <span class="kds-subtab">SKD</span>
          </div>
        </div>
      </section>
    `;
  }

  private buildDpoPageHtml(): string {
    const renderDpoRow = (nums: number[], yNum: number, yBox: number, group: string): string =>
      nums
        .map((n, i) => {
          const xCenter = 200 + i * 38;
          return `
            <text x="${xCenter}" y="${yNum}" text-anchor="middle" class="dpo-num-label">${n}</text>
            ${this.buildSvgXBox(xCenter - 15, yBox, 30, `data-dpo-x="${group}"`)}`;
        })
        .join('');

    return `
      <section class="mfd-page" data-page="DPO" hidden>
        <div class="pgs-screen">
          <div class="soyuz-sys-header">
            <div class="soyuz-sys-craft">Soyuz-1-CM</div>
            <div class="soyuz-sys-mod">OM</div>
            <div class="soyuz-sys-mod">SM</div>
          </div>

          <div class="pgs-stage">
            <svg class="pgs-svg" viewBox="0 0 460 320" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
              <line x1="0" y1="96" x2="460" y2="96" class="pgs-guide-line" />
              <line x1="0" y1="188" x2="460" y2="188" class="pgs-guide-line" />

              <!-- DPO-M1 -->
              <text x="82" y="28" text-anchor="middle" class="pgs-svg-text">DPO-M1</text>
              ${this.buildSvgXBox(67, 42, 30, 'data-el="dpo-m1-master-x"')}
              ${renderDpoRow(DPO_M1_NUMS, 28, 42, 'M1')}

              <!-- DPO-M2 -->
              <text x="82" y="122" text-anchor="middle" class="pgs-svg-text">DPO-M2</text>
              ${this.buildSvgXBox(67, 136, 30, 'data-el="dpo-m2-master-x"')}
              ${renderDpoRow(DPO_M2_NUMS, 122, 136, 'M2')}

              <!-- DPO-B -->
              <text x="82" y="232" text-anchor="middle" class="pgs-svg-text">DPO-B</text>
              ${this.buildSvgXBox(67, 246, 30, 'data-el="dpo-b-master-x"')}
              ${renderDpoRow(DPO_B_ROW1, 212, 224, 'B')}
              ${renderDpoRow(DPO_B_ROW2, 272, 284, 'B')}
            </svg>
          </div>

          <div class="kds-subtabs">
            <span class="kds-subtab">PGS</span>
            <span class="kds-subtab">KDU</span>
            <span class="kds-subtab active">DPO</span>
            <span class="kds-subtab">SKD</span>
          </div>
        </div>
      </section>
    `;
  }

  private buildSkdPageHtml(): string {
    return `
      <section class="mfd-page" data-page="SKD" hidden>
        <div class="pgs-screen">
          <div class="soyuz-sys-header">
            <div class="soyuz-sys-craft">Soyuz-1-CM</div>
            <div class="soyuz-sys-mod">OM</div>
            <div class="soyuz-sys-mod">SM</div>
          </div>

          <div class="pgs-stage">
            <svg class="pgs-svg" viewBox="0 0 460 320" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
              <!-- Dividers -->
              <line x1="184" y1="0" x2="184" y2="320" class="pgs-guide-line" />
              <line x1="184" y1="112" x2="460" y2="112" class="pgs-guide-line" />
              <line x1="184" y1="214" x2="460" y2="214" class="pgs-guide-line" />

              <!-- Left Valve Schematic -->
              <text x="6" y="22" class="pgs-svg-text">A</text>
              <text x="6" y="310" class="pgs-svg-text">B</text>

              <!-- Blue Fuel Lines & Red/Pink Oxidizer Lines -->
              <line x1="10" y1="54" x2="128" y2="54" class="kds-pipe-fuel" />
              <line x1="128" y1="54" x2="128" y2="246" class="kds-pipe-fuel" />
              <line x1="10" y1="246" x2="128" y2="246" class="kds-pipe-fuel" />

              <line x1="10" y1="90" x2="160" y2="90" class="kds-pipe-ox" />
              <line x1="160" y1="90" x2="160" y2="282" class="kds-pipe-ox" />
              <line x1="10" y1="282" x2="160" y2="282" class="kds-pipe-ox" />

              <!-- K1 / K2 Valves -->
              <text x="86" y="26" text-anchor="middle" class="pgs-svg-label">K1</text>
              ${this.buildSvgXBox(72, 40, 28, 'data-el="skd-k1-x"')}
              ${this.buildSvgXBox(72, 76, 28, 'data-el="skd-k2-x"')}
              <text x="86" y="126" text-anchor="middle" class="pgs-svg-label">K2</text>

              <!-- K5 / K6 Valves -->
              <text x="108" y="162" text-anchor="end" dominant-baseline="central" class="pgs-svg-label">K5</text>
              ${this.buildSvgXBox(114, 148, 28, 'data-el="skd-k5-x"')}
              <text x="140" y="196" text-anchor="end" dominant-baseline="central" class="pgs-svg-label">K6</text>
              ${this.buildSvgXBox(146, 182, 28, 'data-el="skd-k6-x"')}

              <!-- K3 / K4 Valves -->
              <text x="86" y="220" text-anchor="middle" class="pgs-svg-label">K3</text>
              ${this.buildSvgXBox(72, 232, 28, 'data-el="skd-k3-x"')}
              ${this.buildSvgXBox(72, 268, 28, 'data-el="skd-k4-x"')}
              <text x="86" y="314" text-anchor="middle" class="pgs-svg-label">K4</text>

              <!-- Right Top: Propellant A & B Gauges -->
              <text x="192" y="26" class="pgs-svg-text">Propellant:</text>
              <text x="192" y="60" class="pgs-svg-text">A</text>
              <rect x="216" y="39" width="234" height="28" class="pgs-bar-outer" />
              <rect x="220" y="43" width="204" height="20" class="pgs-bar-rect" data-el="skd-bar-a" />

              <text x="192" y="96" class="pgs-svg-text">B</text>
              <rect x="216" y="75" width="234" height="28" class="pgs-bar-outer" />
              <rect x="220" y="79" width="214" height="20" class="pgs-bar-rect" data-el="skd-bar-b" />

              <!-- Right Middle: SKD off / on -->
              <text x="322" y="164" text-anchor="middle" dominant-baseline="central" class="skd-status-text" data-el="skd-state-text">SKD off</text>

              <!-- Right Bottom: backup mode -->
              <text x="322" y="268" text-anchor="middle" dominant-baseline="central" class="skd-status-text" data-el="skd-backup-text">(backup mode off)</text>
            </svg>
          </div>

          <div class="kds-subtabs">
            <span class="kds-subtab">PGS</span>
            <span class="kds-subtab">KDU</span>
            <span class="kds-subtab">DPO</span>
            <span class="kds-subtab active">SKD</span>
          </div>
        </div>
      </section>
    `;
  }

  private buildSepPageHtml(): string {
    return `
      <section class="mfd-page" data-page="SEP" hidden>
        <div class="soyuz-sub-screen">
          <div class="soyuz-sys-header">
            <div class="soyuz-sys-craft">Soyuz-1-CM</div>
            <div class="soyuz-sys-mod">OM</div>
            <div class="soyuz-sys-mod">SM</div>
          </div>

          <div class="pgs-stage">
            <svg class="pgs-svg" viewBox="0 0 460 360" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
              <text x="8" y="54" class="pgs-svg-text">Solar Generators</text>

              <text x="12" y="84" dominant-baseline="central" class="pgs-svg-text">Portside:</text>
              <rect x="150" y="71" width="216" height="25" class="sep-bar-outer" />
              <rect x="154" y="75" width="208" height="17" class="sep-bar-fill" data-el="sep-port-bar" />
              <text x="382" y="84" dominant-baseline="central" class="pgs-svg-text" data-el="sep-port-val">100%</text>

              <text x="12" y="116" dominant-baseline="central" class="pgs-svg-text">Starboard:</text>
              <rect x="150" y="103" width="216" height="25" class="sep-bar-outer" />
              <rect x="154" y="107" width="208" height="17" class="sep-bar-fill" data-el="sep-starboard-bar" />
              <text x="382" y="116" dominant-baseline="central" class="pgs-svg-text" data-el="sep-starboard-val">100%</text>
            </svg>
          </div>
        </div>
      </section>
    `;
  }

  private buildOvpPageHtml(): string {
    return `
      <section class="mfd-page" data-page="OVP" hidden>
        <div class="soyuz-sub-screen">
          <div class="soyuz-sys-header">
            <div class="soyuz-sys-craft">Soyuz-1-CM</div>
            <div class="soyuz-sys-mod">OM</div>
            <div class="soyuz-sys-mod">SM</div>
          </div>

          <div class="pgs-stage">
            <svg class="pgs-svg" viewBox="0 0 460 360" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
              ${this.buildSvgXBox(8, 18, 30, 'data-el="ovp-smis-x"')}
              <text x="46" y="33" dominant-baseline="central" class="pgs-svg-text">SMIS</text>
            </svg>
          </div>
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
    const portButtonsHtml = this.callbacks.dockingPorts
      .map(
        (port) =>
          `<button type="button" class="dock-tgt-option" data-port-id="${port.id}">${port.id} - ${port.name}</button>`
      )
      .join('');

    return `
      <section class="mfd-page" data-page="DOCK" hidden>
        <div class="dock-screen">
          <div class="dock-tgt-menu" data-el="dock-tgt-menu" role="listbox" aria-label="Select Target Docking Port" hidden>
            <div class="dock-tgt-menu-title">TARGET DOCKING PORT</div>
            <button type="button" class="dock-tgt-option is-selected" data-port-id="">NONE (NO SIGNAL)</button>
            <button type="button" class="dock-tgt-option" data-port-id="0">0 - ISS (CoG)</button>
            ${portButtonsHtml}
          </div>

          <svg class="dock-svg" viewBox="0 0 380 360" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
            <defs>
              <clipPath id="dock-bullseye-clip">
                <circle cx="122" cy="212" r="108" />
              </clipPath>
              <clipPath id="dock-cross-clip">
                <circle cx="122" cy="212" r="114" />
              </clipPath>
            </defs>

            <!-- Top-left title -->
            <text x="6" y="21" class="dock-svg-title">APPR/DOCK 1</text>

            <!-- NO SIGNAL state header & badge -->
            <g data-el="dock-nosig-group">
              <text x="374" y="21" text-anchor="end" class="dock-svg-nav">NAV1 108.00MHz</text>
              <rect x="6" y="34" width="108" height="22" class="dock-svg-badge-bg" />
              <text x="60" y="50" text-anchor="middle" class="dock-svg-badge-text">NO SIGNAL</text>
            </g>

            <!-- Static polar bullseye rings & axes -->
            <circle cx="122" cy="212" r="27" class="dock-svg-ring" />
            <circle cx="122" cy="212" r="54" class="dock-svg-ring" />
            <circle cx="122" cy="212" r="81" class="dock-svg-ring" />
            <circle cx="122" cy="212" r="108" class="dock-svg-ring" />
            <line x1="14" y1="212" x2="230" y2="212" class="dock-svg-axis" />
            <line x1="122" y1="104" x2="122" y2="320" class="dock-svg-axis" />

            <!-- Bullseye scale exponents -->
            <text x="126" y="181" class="dock-svg-num">0</text>
            <text x="126" y="154" class="dock-svg-num">1</text>
            <text x="126" y="127" class="dock-svg-num">2</text>
            <text x="126" y="99" class="dock-svg-num">3</text>
            <text x="126" y="253" class="dock-svg-num">-1</text>
            <text x="126" y="280" class="dock-svg-num">0</text>
            <text x="126" y="307" class="dock-svg-num">1</text>
            <text x="126" y="336" class="dock-svg-num">2</text>

            <!-- Horizontal degree markers -->
            <text x="151" y="229" class="dock-svg-deg">10°</text>
            <text x="206" y="229" class="dock-svg-deg">20°</text>

            <!-- Vertical bottom-to-top unit labels -->
            <text x="113" y="158" text-anchor="middle" transform="rotate(-90 113 158)" class="dock-svg-unit">10^x m</text>
            <text x="113" y="266" text-anchor="middle" transform="rotate(-90 113 266)" class="dock-svg-unit">10^x m/s</text>
            <text x="247" y="216" text-anchor="middle" transform="rotate(-90 247 216)" class="dock-svg-unit">10^x m</text>
            <text x="313" y="216" text-anchor="middle" transform="rotate(-90 313 216)" class="dock-svg-unit">10^x m/s</text>

            <!-- Active KURS IDS telemetry overlays (visible once a TGT port is selected) -->
            <g data-el="dock-ids-group" visibility="hidden">
              <!-- Yellow IDS badge (switches to green DOCKED on capture) -->
              <rect x="136" y="4" width="66" height="22" class="dock-svg-badge-bg" data-el="dock-ids-badge-bg" />
              <text x="169" y="20" text-anchor="middle" class="dock-svg-badge-text" data-el="dock-ids-badge-text">IDS</text>

              <!-- Top-left numeric readouts -->
              <text x="6" y="42" class="dock-svg-readout" data-el="dock-ids-tgt">IDS ISS</text>
              <text x="6" y="61" class="dock-svg-readout">TOFS <tspan data-el="dock-tofs-val">0.00</tspan></text>
              <text x="6" y="80" class="dock-svg-readout is-tvel">TVEL <tspan data-el="dock-tvel-val">0.00</tspan></text>

              <!-- Approach corridor & lateral offset crosshair -->
              <g clip-path="url(#dock-cross-clip)">
                <circle cx="122" cy="212" r="40" class="dock-corridor-ring" data-el="dock-corridor" />
                <g class="dock-tofs-cross" data-el="dock-tofs-cross" transform="translate(122 212)">
                  <line x1="-56" y1="0" x2="56" y2="0" />
                  <line x1="0" y1="-56" x2="0" y2="56" />
                </g>
              </g>

              <!-- Pitch / Yaw attitude X cross -->
              <g clip-path="url(#dock-bullseye-clip)">
                <g class="dock-att-x" data-el="dock-att-x" transform="translate(122 212)">
                  <line x1="-24" y1="-24" x2="24" y2="24" />
                  <line x1="24" y1="-24" x2="-24" y2="24" />
                </g>
              </g>

              <!-- Out-of-bounds direction chevron (>20 deg off-axis) -->
              <polygon class="dock-att-oob" data-el="dock-att-oob" points="122,94 117,103 127,103" visibility="hidden" />

              <!-- Side velocity vector arrow (TVEL) -->
              <g class="dock-tvel-arrow" data-el="dock-tvel-arrow" visibility="hidden">
                <line x1="122" y1="212" x2="122" y2="212" data-el="dock-tvel-shaft" />
                <polygon points="0,0 -11,-4.5 -11,4.5" data-el="dock-tvel-head" />
              </g>

              <!-- Roll deviation triangle on rim -->
              <polygon class="dock-roll-tri" data-el="dock-roll-tri" points="122,105 115,120 129,120" />

              <!-- DOCKED capture banner centered over bullseye -->
              <g class="dock-docked-banner" data-el="dock-docked-banner" visibility="hidden">
                <rect x="44" y="191" width="156" height="42" />
                <text x="122" y="219" text-anchor="middle">DOCKED</text>
              </g>

              <!-- DST logarithmic bar (10^-1 to 10^3 m) -->
              <text x="264" y="65" text-anchor="middle" class="dock-bar-title">DST</text>
              <text x="264" y="84" text-anchor="middle" class="dock-bar-val" data-el="dock-dst-val">0.00</text>
              <rect x="257" y="336" width="14" height="0" class="dock-bar-fill-dst" data-el="dock-dst-bar" />
              <line x1="256" y1="156" x2="277" y2="156" class="dock-bar-tick" />
              <line x1="256" y1="216" x2="277" y2="216" class="dock-bar-tick" />
              <line x1="256" y1="276" x2="277" y2="276" class="dock-bar-tick" />
              <line x1="272" y1="96" x2="277" y2="96" class="dock-bar-tick" />
              <line x1="272" y1="336" x2="277" y2="336" class="dock-bar-tick" />
              <rect x="256" y="96" width="16" height="240" class="dock-bar-frame" />
              <text x="280" y="101" class="dock-svg-num">3</text>
              <text x="280" y="161" class="dock-svg-num">2</text>
              <text x="280" y="221" class="dock-svg-num">1</text>
              <text x="280" y="281" class="dock-svg-num">0</text>
              <text x="280" y="341" class="dock-svg-num">-1</text>

              <!-- CVEL logarithmic bar (10^-1 to 10^3 m/s) -->
              <text x="330" y="65" text-anchor="middle" class="dock-bar-title">CVEL</text>
              <text x="330" y="84" text-anchor="middle" class="dock-bar-val" data-el="dock-cvel-val">0.00</text>
              <rect x="323" y="336" width="14" height="0" class="dock-bar-fill-cvel" data-el="dock-cvel-bar" />
              <line x1="322" y1="156" x2="343" y2="156" class="dock-bar-tick" />
              <line x1="322" y1="216" x2="343" y2="216" class="dock-bar-tick" />
              <line x1="322" y1="276" x2="343" y2="276" class="dock-bar-tick" />
              <line x1="338" y1="96" x2="343" y2="96" class="dock-bar-tick" />
              <line x1="338" y1="336" x2="343" y2="336" class="dock-bar-tick" />
              <rect x="322" y="96" width="16" height="240" class="dock-bar-frame" />
              <text x="346" y="101" class="dock-svg-num">3</text>
              <text x="346" y="161" class="dock-svg-num">2</text>
              <text x="346" y="221" class="dock-svg-num">1</text>
              <text x="346" y="281" class="dock-svg-num">0</text>
              <text x="346" y="341" class="dock-svg-num">-1</text>
            </g>
          </svg>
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

    this.orbitRefEl = q('[data-el="orbit-ref"]');
    this.orbitFrmPrjEl = q('[data-el="orbit-frm-prj"]');
    this.orbitElementsEl = q('[data-el="orbit-elements"]');
    this.orbitSvgEl = q('[data-el="orbit-svg"]') as unknown as SVGSVGElement;
    this.orbitEllipseEl = q('[data-el="orbit-ellipse"]') as unknown as SVGEllipseElement;
    this.orbitNodesLineEl = q('[data-el="orbit-nodes-line"]') as unknown as SVGLineElement;
    this.orbitNodeTopEl = q('[data-el="orbit-node-top"]') as unknown as SVGCircleElement;
    this.orbitNodeBotEl = q('[data-el="orbit-node-bot"]') as unknown as SVGCircleElement;
    this.orbitRadiusLineEl = q('[data-el="orbit-radius-line"]') as unknown as SVGLineElement;

    this.pgsBarA = q('[data-el="pgs-bar-a"]') as unknown as SVGRectElement;
    this.pgsBarB = q('[data-el="pgs-bar-b"]') as unknown as SVGRectElement;
    this.pgsValA = q('[data-el="pgs-val-a"]') as unknown as SVGTextElement;
    this.pgsValB = q('[data-el="pgs-val-b"]') as unknown as SVGTextElement;
    this.pgsEpkn1X = q('[data-el="pgs-epkn1-x"]') as unknown as SVGGElement;
    this.pgsEpkn2X = q('[data-el="pgs-epkn2-x"]') as unknown as SVGGElement;
    this.pgsPk1X = q('[data-el="pgs-pk1-x"]') as unknown as SVGGElement;
    this.pgsPk2X = q('[data-el="pgs-pk2-x"]') as unknown as SVGGElement;

    this.kduBarAFu = q('[data-el="kdu-bar-a-fu"]') as unknown as SVGRectElement;
    this.kduBarAOx = q('[data-el="kdu-bar-a-ox"]') as unknown as SVGRectElement;
    this.kduBarBFu = q('[data-el="kdu-bar-b-fu"]') as unknown as SVGRectElement;
    this.kduBarBOx = q('[data-el="kdu-bar-b-ox"]') as unknown as SVGRectElement;
    this.kduValA = q('[data-el="kdu-val-a"]') as unknown as SVGTextElement;
    this.kduValB = q('[data-el="kdu-val-b"]') as unknown as SVGTextElement;
    this.kduEkg1X = q('[data-el="kdu-ekg1-x"]') as unknown as SVGGElement;
    this.kduEko1X = q('[data-el="kdu-eko1-x"]') as unknown as SVGGElement;
    this.kduEkg2X = q('[data-el="kdu-ekg2-x"]') as unknown as SVGGElement;
    this.kduEko2X = q('[data-el="kdu-eko2-x"]') as unknown as SVGGElement;
    this.kduEkg3X = q('[data-el="kdu-ekg3-x"]') as unknown as SVGGElement;
    this.kduEko3X = q('[data-el="kdu-eko3-x"]') as unknown as SVGGElement;

    this.dpoM1MasterX = q('[data-el="dpo-m1-master-x"]') as unknown as SVGGElement;
    this.dpoM2MasterX = q('[data-el="dpo-m2-master-x"]') as unknown as SVGGElement;
    this.dpoBMasterX = q('[data-el="dpo-b-master-x"]') as unknown as SVGGElement;
    this.dpoM1Xs = Array.from(this.container.querySelectorAll('[data-dpo-x="M1"]')) as unknown as SVGGElement[];
    this.dpoM2Xs = Array.from(this.container.querySelectorAll('[data-dpo-x="M2"]')) as unknown as SVGGElement[];
    this.dpoBXs = Array.from(this.container.querySelectorAll('[data-dpo-x="B"]')) as unknown as SVGGElement[];

    this.skdBarA = q('[data-el="skd-bar-a"]') as unknown as SVGRectElement;
    this.skdBarB = q('[data-el="skd-bar-b"]') as unknown as SVGRectElement;
    this.skdK1X = q('[data-el="skd-k1-x"]') as unknown as SVGGElement;
    this.skdK2X = q('[data-el="skd-k2-x"]') as unknown as SVGGElement;
    this.skdK3X = q('[data-el="skd-k3-x"]') as unknown as SVGGElement;
    this.skdK4X = q('[data-el="skd-k4-x"]') as unknown as SVGGElement;
    this.skdK5X = q('[data-el="skd-k5-x"]') as unknown as SVGGElement;
    this.skdK6X = q('[data-el="skd-k6-x"]') as unknown as SVGGElement;
    this.skdStateText = q('[data-el="skd-state-text"]') as unknown as SVGTextElement;
    this.skdBackupText = q('[data-el="skd-backup-text"]') as unknown as SVGTextElement;

    this.sepPortBar = q('[data-el="sep-port-bar"]') as unknown as SVGRectElement;
    this.sepStarboardBar = q('[data-el="sep-starboard-bar"]') as unknown as SVGRectElement;
    this.sepPortVal = q('[data-el="sep-port-val"]') as unknown as SVGTextElement;
    this.sepStarboardVal = q('[data-el="sep-starboard-val"]') as unknown as SVGTextElement;
    this.ovpSmisX = q('[data-el="ovp-smis-x"]') as unknown as SVGGElement;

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

    this.dockNosigGroupEl = q('[data-el="dock-nosig-group"]') as unknown as SVGGElement;
    this.dockIdsGroupEl = q('[data-el="dock-ids-group"]') as unknown as SVGGElement;
    this.dockIdsBadgeBgEl = q('[data-el="dock-ids-badge-bg"]') as unknown as SVGRectElement;
    this.dockIdsBadgeTextEl = q('[data-el="dock-ids-badge-text"]') as unknown as SVGTextElement;
    this.dockDockedBannerEl = q('[data-el="dock-docked-banner"]') as unknown as SVGGElement;
    this.dockIdsTgtEl = q('[data-el="dock-ids-tgt"]') as unknown as SVGTextElement;
    this.dockTofsValEl = q('[data-el="dock-tofs-val"]') as unknown as SVGTSpanElement;
    this.dockTvelValEl = q('[data-el="dock-tvel-val"]') as unknown as SVGTSpanElement;
    this.dockCorridorEl = q('[data-el="dock-corridor"]') as unknown as SVGCircleElement;
    this.dockTofsCrossEl = q('[data-el="dock-tofs-cross"]') as unknown as SVGGElement;
    this.dockAttXEl = q('[data-el="dock-att-x"]') as unknown as SVGGElement;
    this.dockAttOobEl = q('[data-el="dock-att-oob"]') as unknown as SVGPolygonElement;
    this.dockTvelArrowEl = q('[data-el="dock-tvel-arrow"]') as unknown as SVGGElement;
    this.dockTvelShaftEl = q('[data-el="dock-tvel-shaft"]') as unknown as SVGLineElement;
    this.dockTvelHeadEl = q('[data-el="dock-tvel-head"]') as unknown as SVGPolygonElement;
    this.dockRollTriEl = q('[data-el="dock-roll-tri"]') as unknown as SVGPolygonElement;
    this.dockDstValEl = q('[data-el="dock-dst-val"]') as unknown as SVGTextElement;
    this.dockDstBarEl = q('[data-el="dock-dst-bar"]') as unknown as SVGRectElement;
    this.dockCvelValEl = q('[data-el="dock-cvel-val"]') as unknown as SVGTextElement;
    this.dockCvelBarEl = q('[data-el="dock-cvel-bar"]') as unknown as SVGRectElement;
    this.dockTargetMenuEl = q('[data-el="dock-tgt-menu"]');
    this.dockTargetOptionEls = Array.from(
      this.container.querySelectorAll<HTMLButtonElement>('.dock-tgt-option')
    );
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
      if (this.activePage === 'MODE_SELECT') {
        this.setPage(this.lastActiveMode);
      } else {
        this.setPage('MODE_SELECT');
      }
    });

    this.dockTargetOptionEls.forEach((btn) => {
      btn.addEventListener('click', () => {
        const rawId = btn.dataset.portId ?? '';
        const portId = rawId === '' ? null : Number(rawId);
        this.selectDockingPort(Number.isFinite(portId) ? portId : null);
      });
    });

    window.addEventListener('keydown', this.handleGlobalKeyDown);
  }

  public setPage(page: MfdPage): void {
    if (page !== 'MENU') {
      this.lastNonMenuPage = page;
    }
    if (page !== 'MODE_SELECT' && page !== 'MENU') {
      this.lastActiveMode = page;
    }
    this.activePage = page;
    this.topTitleEl.textContent = PAGE_TITLES[page];

    const hideChrome =
      page === 'ORBIT' ||
      page === 'MODE_SELECT' ||
      page === 'SOYUZ_SYSTEMS' ||
      page === 'SEP' ||
      page === 'OVP' ||
      page === 'DOCK' ||
      KDS_SUBPAGES.includes(page);
    this.topBarEl.hidden = hideChrome;
    this.tabStripEl.hidden = hideChrome;

    (Object.keys(this.pageContainers) as MfdPage[]).forEach((key) => {
      this.pageContainers[key].hidden = key !== page;
    });

    this.bottomTabButtons.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === page);
    });

    if (page !== 'DOCK') {
      this.setDockTargetMenuOpen(false);
    }

    if (KDS_SUBPAGES.includes(page) && this.lastKdsState && this.lastKdsStatus) {
      this.syncKds(this.lastKdsState, this.lastKdsStatus);
    } else if (page === 'SEP') {
      this.updateSepPage();
    } else if (page === 'OVP') {
      this.updateOvpPage();
    }

    this.refreshSoftkeys();
  }

  private stepKdsPage(delta: number): void {
    const idx = KDS_SUBPAGES.indexOf(this.activePage);
    if (idx === -1) {
      this.setPage('PGS');
      return;
    }
    const nextIdx = (idx + delta + KDS_SUBPAGES.length) % KDS_SUBPAGES.length;
    this.setPage(KDS_SUBPAGES[nextIdx]);
  }

  public toggleLegend(): void {
    if (this.activePage === 'MENU') {
      this.setPage(this.lastNonMenuPage);
    } else {
      this.setPage('MENU');
    }
  }

  private setDockTargetMenuOpen(open: boolean): void {
    this.dockTargetMenuOpen = open;
    this.dockTargetMenuEl.hidden = !open;
  }

  private toggleDockTargetMenu(): void {
    this.setDockTargetMenuOpen(!this.dockTargetMenuOpen);
  }

  private selectDockingPort(portId: number | null): void {
    if (this.selectedDockPortId === portId) {
      this.setDockTargetMenuOpen(false);
      return;
    }

    this.selectedDockPortId = portId;
    const rawTarget = portId === null ? '' : String(portId);
    this.dockTargetOptionEls.forEach((btn) => {
      btn.classList.toggle('is-selected', (btn.dataset.portId ?? '') === rawTarget);
    });

    const isCogTarget = portId === 0;
    const port =
      portId === null || isCogTarget
        ? null
        : this.callbacks.dockingPorts.find((p) => p.id === portId) ?? null;

    if (isCogTarget) {
      this.dockNosigGroupEl.setAttribute('visibility', 'hidden');
      this.dockIdsGroupEl.setAttribute('visibility', 'visible');
      this.dockIdsTgtEl.textContent = 'IDS ISS CoG';
    } else if (port) {
      this.dockNosigGroupEl.setAttribute('visibility', 'hidden');
      this.dockIdsGroupEl.setAttribute('visibility', 'visible');
      this.dockIdsTgtEl.textContent = `IDS ISS ${port.id}`;
    } else {
      this.dockNosigGroupEl.setAttribute('visibility', 'visible');
      this.dockIdsGroupEl.setAttribute('visibility', 'hidden');
    }

    this.setDockTargetMenuOpen(false);
    const activeTargetId = isCogTarget ? 0 : port ? port.id : null;
    this.callbacks.onSelectDockingPort(activeTargetId);
    if (activeTargetId !== null && this.lastTelemetry) {
      this.updateDockPage(this.lastTelemetry);
    }
  }

  public setSelectedDockingPort(portId: number | null): void {
    this.selectDockingPort(portId);
  }

  public syncPortLabelsButton(visible: boolean): void {
    this.portLabelsEnabled = visible;
    this.refreshSoftkeys();
  }

  public setMfdInversion(invertTranslation: boolean, invertRotation: boolean): void {
    this.invertMfdTranslation = invertTranslation;
    this.invertMfdRotation = invertRotation;
    if (this.lastTelemetry) {
      if (this.lastKdsStatus) {
        this.updateIdsPage(this.lastTelemetry, this.lastKdsStatus);
      }
      this.updateDockPage(this.lastTelemetry);
    }
  }

  public resetPropellant(): void {
    this.orbitStartMs = performance.now();
  }

  public syncKds(kdsState: KdsState, kdsStatus: KdsStatus): void {
    this.lastKdsState = kdsState;
    this.lastKdsStatus = kdsStatus;

    this.updateTopBadge(kdsStatus);
    this.updatePgsPage(kdsState);
    this.updateKduPage(kdsState);
    this.updateDpoPage(kdsState);
    this.updateSkdPage(kdsState);
    this.updateMenuPage(kdsStatus);
  }

  public update(
    telemetry: TelemetryData,
    controls: ControlInputs,
    kdsState: KdsState,
    kdsStatus: KdsStatus
  ): void {
    this.precisionEnabled = controls.precision;
    this.lastTelemetry = telemetry;

    this.syncKds(kdsState, kdsStatus);
    this.updateOrbitPage();
    this.updateIdsPage(telemetry, kdsStatus);
    this.updateDockPage(telemetry);
  }

  private updateDockPage(telemetry: TelemetryData): void {
    if (this.selectedDockPortId === null) {
      return;
    }

    const CX = 122;
    const CY = 212;
    const R = 108;
    const BAR_BOTTOM = 336;
    const BAR_HEIGHT = 240;

    // Approach corridor funnel radius in meters
    const corridorRadiusM = Math.max(0.15, Math.max(0, telemetry.axialDistance) * 0.05);
    const lateralDistM = Math.hypot(telemetry.lateralOffsetX, telemetry.lateralOffsetY);
    const tofs = lateralDistM / corridorRadiusM;
    const tvel = Math.hypot(telemetry.lateralVelocityX, telemetry.lateralVelocityY);
    const dst = telemetry.range;
    const cvel = Math.abs(telemetry.closingRate) < 0.005 ? 0 : telemetry.closingRate;

    this.dockTofsValEl.textContent = tofs < 100 ? tofs.toFixed(2) : tofs.toFixed(1);
    this.dockTvelValEl.textContent = tvel < 100 ? tvel.toFixed(2) : tvel.toFixed(1);
    this.dockDstValEl.textContent = dst < 100 ? dst.toFixed(2) : dst.toFixed(1);
    this.dockCvelValEl.textContent = Math.abs(cvel) < 100 ? cvel.toFixed(2) : cvel.toFixed(1);

    // Vertical logarithmic bars spanning 10^-1 to 10^3
    const logBarFrac = (val: number): number =>
      val <= 0.1 ? 0 : Math.max(0, Math.min(1, (Math.log10(val) + 1) / 4));

    const dstH = logBarFrac(dst) * BAR_HEIGHT;
    this.dockDstBarEl.setAttribute('y', (BAR_BOTTOM - dstH).toFixed(1));
    this.dockDstBarEl.setAttribute('height', dstH.toFixed(1));

    // CVEL bar: visible sub-0.1 m/s tick for final approach + log decade steps 0.1..1000 m/s
    const cvelBarHeight = (absSpeed: number): number => {
      if (absSpeed < 0.005) return 0;
      if (absSpeed <= 0.1) return 2 + ((absSpeed - 0.005) / 0.095) * 6;
      return Math.max(8, Math.min(BAR_HEIGHT, ((Math.log10(absSpeed) + 1) / 4) * BAR_HEIGHT));
    };

    const cvelH = cvelBarHeight(Math.abs(telemetry.closingRate));
    this.dockCvelBarEl.setAttribute('y', (BAR_BOTTOM - cvelH).toFixed(1));
    this.dockCvelBarEl.setAttribute('height', cvelH.toFixed(1));

    const isReceding = telemetry.closingRate < -0.005;
    this.dockCvelBarEl.classList.toggle('is-receding', isReceding);

    // DOCKED / CRASHED state banner and header badge
    const showBanner = telemetry.isDocked || telemetry.isCrashed;
    this.dockDockedBannerEl.setAttribute('visibility', showBanner ? 'visible' : 'hidden');
    this.dockDockedBannerEl.classList.toggle('is-crashed', telemetry.isCrashed);
    const bannerTextEl = this.dockDockedBannerEl.querySelector('text');
    if (bannerTextEl) {
      bannerTextEl.textContent = telemetry.isCrashed ? 'CRASH' : 'DOCKED';
    }
    this.dockIdsBadgeBgEl.classList.toggle('is-docked', telemetry.isDocked && !telemetry.isCrashed);
    this.dockIdsBadgeBgEl.classList.toggle('is-crashed', telemetry.isCrashed);
    this.dockIdsBadgeTextEl.textContent = telemetry.isCrashed
      ? 'CRASH'
      : telemetry.isDocked
        ? 'DOCKED'
        : 'IDS';

    // Exact decade mapping on 10^x m polar plot (1m=0.25R, 10m=0.50R, 100m=0.75R, 1000m=1.00R)
    const metersToSvgR = (m: number): number => {
      if (m <= 0) return 0;
      if (m <= 0.1) return (m / 0.1) * 2.5;
      return Math.max(2.5, R * Math.min(1, (Math.log10(m) + 1) / 4));
    };

    const corridorR = metersToSvgR(corridorRadiusM);
    this.dockCorridorEl.setAttribute('r', corridorR.toFixed(1));
    const inCorridor = telemetry.axialDistance > 0 && tofs < 1.0;
    this.dockCorridorEl.classList.toggle('is-out', !inCorridor);

    // Rotate lateral offset & velocity into Soyuz roll frame
    const rollRad = (telemetry.kursRollErrDeg * Math.PI) / 180;
    const cosR = Math.cos(rollRad);
    const sinR = Math.sin(rollRad);

    const transSign = this.invertMfdTranslation ? -1 : 1;
    const rotSign = this.invertMfdRotation ? -1 : 1;

    // Target port position relative to Soyuz (+ = crosshairs right/up)
    const tx = -telemetry.lateralOffsetX * transSign;
    const ty = -telemetry.lateralOffsetY * transSign;
    const rx = tx * cosR + ty * sinR;
    const ry = -tx * sinR + ty * cosR;

    const tofsR = metersToSvgR(lateralDistM);
    const crossX = lateralDistM > 1e-4 ? CX + (rx / lateralDistM) * tofsR : CX;
    const crossY = lateralDistM > 1e-4 ? CY - (ry / lateralDistM) * tofsR : CY;
    this.dockTofsCrossEl.setAttribute(
      'transform',
      `translate(${crossX.toFixed(1)} ${crossY.toFixed(1)})`
    );

    const radialDot =
      telemetry.lateralOffsetX * telemetry.lateralVelocityX +
      telemetry.lateralOffsetY * telemetry.lateralVelocityY;
    this.dockTofsCrossEl.classList.toggle(
      'is-warn',
      !inCorridor || (radialDot > 0.002 && tvel >= 0.01)
    );

    // Side velocity vector arrow (10^-1 m/s at 0.25R .. 10^2 m/s at 1.00R)
    const vx = (telemetry.lateralVelocityX * cosR + telemetry.lateralVelocityY * sinR) * transSign;
    const vy = (-telemetry.lateralVelocityX * sinR + telemetry.lateralVelocityY * cosR) * transSign;
    const tvelR =
      tvel <= 0.01 ? 0 : R * Math.max(0, Math.min(1, (Math.log10(tvel) + 2) / 4));

    if (tvelR < 3 || tvel <= 1e-5) {
      this.dockTvelArrowEl.setAttribute('visibility', 'hidden');
    } else {
      const ux = vx / tvel;
      const uy = -vy / tvel;
      const tipX = CX + ux * tvelR;
      const tipY = CY + uy * tvelR;
      const shaftLen = Math.max(0, tvelR - 10);
      const shaftEndX = CX + ux * shaftLen;
      const shaftEndY = CY + uy * shaftLen;
      const angleDeg = Math.atan2(uy, ux) * (180 / Math.PI);

      this.dockTvelArrowEl.setAttribute('visibility', 'visible');
      this.dockTvelShaftEl.setAttribute('x2', shaftEndX.toFixed(1));
      this.dockTvelShaftEl.setAttribute('y2', shaftEndY.toFixed(1));
      this.dockTvelHeadEl.setAttribute(
        'transform',
        `translate(${tipX.toFixed(1)} ${tipY.toFixed(1)}) rotate(${angleDeg.toFixed(1)})`
      );
    }

    // Gimbal-lock-free Pitch / Yaw attitude deviation X (linear: 20 deg = outer ring R)
    const dirAx = telemetry.kursYawErrDeg * rotSign;
    const dirAy = -telemetry.kursPitchErrDeg * rotSign;
    const dirMag = Math.hypot(dirAx, dirAy);
    const attR = R * Math.min(1, telemetry.kursOffAxisDeg / 20);
    const attX = dirMag > 1e-4 ? (dirAx / dirMag) * attR : 0;
    const attY = dirMag > 1e-4 ? (dirAy / dirMag) * attR : 0;

    this.dockAttXEl.setAttribute(
      'transform',
      `translate(${(CX + attX).toFixed(1)} ${(CY + attY).toFixed(1)})`
    );
    this.dockAttXEl.classList.toggle('is-aligned', telemetry.kursOffAxisDeg <= 1.5);

    if (telemetry.kursOffAxisDeg > 20 && dirMag > 1e-4) {
      const oobAngleDeg = (Math.atan2(dirAx, -dirAy) * 180) / Math.PI;
      this.dockAttOobEl.setAttribute('visibility', 'visible');
      this.dockAttOobEl.setAttribute('transform', `rotate(${oobAngleDeg.toFixed(1)} ${CX} ${CY})`);
    } else {
      this.dockAttOobEl.setAttribute('visibility', 'hidden');
    }

    // Roll indicator triangle on outer rim
    this.dockRollTriEl.setAttribute(
      'transform',
      `rotate(${(telemetry.kursRollErrDeg * rotSign).toFixed(2)} ${CX} ${CY})`
    );
    this.dockRollTriEl.classList.toggle('is-aligned', Math.abs(telemetry.kursRollErrDeg) <= 1.5);
  }

  private updateOrbitPage(): void {
    const elapsedSec = Math.max(0, (performance.now() - this.orbitStartMs) / 1000);
    const periodSec = 5501.0;
    const degRate = 360.0 / periodSec;
    const agpDeg = 164.95;
    const baseTrADeg = 230.67;

    const wrapDeg = (d: number): number => ((d % 360) + 360) % 360;
    const trADeg = wrapDeg(baseTrADeg + elapsedSec * degRate);
    const trLDeg = wrapDeg(297.61 + elapsedSec * degRate);
    const mnADeg = wrapDeg(230.76 + elapsedSec * degRate);
    const mnLDeg = wrapDeg(297.69 + elapsedSec * degRate);

    const wrapTime = (t: number): number => ((t % periodSec) + periodSec) % periodSec;
    const peT = wrapTime(1975 - elapsedSec);
    const apT = wrapTime(4726 - elapsedSec);

    const ecc = 0.001;
    const smaKm = 6736;
    const trARad = (trADeg * Math.PI) / 180;
    const radKm = (smaKm * (1 - ecc * ecc)) / (1 + ecc * Math.cos(trARad));

    const incDeg = this.orbitFrame === 'ECL' ? 42.49 : 51.64;
    const lanDeg = this.orbitFrame === 'ECL' ? 261.99 : 194.28;
    const lpeDeg = 66.94;

    this.orbitRefEl.textContent = `Orbit: ${this.orbitRef}`;
    this.orbitFrmPrjEl.textContent = `Frm ${this.orbitFrame}  Prj ${this.orbitProj}`;

    const padVal = (v: number, digits: number, width: number): string =>
      v.toFixed(digits).padStart(width, ' ');

    if (this.orbitDistMode === 'RAD') {
      const smaM = (smaKm / 1000).toFixed(3);
      const smiM = (smaKm / 1000).toFixed(3);
      const peRM = (6.729).toFixed(3);
      const apRM = (6.742).toFixed(3);
      const radM = (radKm / 1000).toFixed(3);

      this.orbitElementsEl.textContent = [
        '--OSC.EL.--',
        `SMa ${smaM}M`,
        `SMi ${smiM}M`,
        `PeR ${peRM}M`,
        `ApR ${apRM}M`,
        `Rad ${radM}M`,
        `Ecc ${ecc.toFixed(4)}`,
        `T   ${(periodSec / 1000).toFixed(3)}k`,
        `PeT ${(peT / 1000).toFixed(3)}k`,
        `ApT ${(apT / 1000).toFixed(3)}k`,
        `Vel ${(7.688).toFixed(3)}k`,
        `Inc ${padVal(incDeg, 2, 6)}°`,
        `LAN ${padVal(lanDeg, 2, 6)}°`,
        `LPe ${padVal(lpeDeg, 2, 6)}°`,
        `AgP ${padVal(agpDeg, 2, 6)}°`,
        `TrA ${padVal(trADeg, 2, 6)}°`,
        `TrL ${padVal(trLDeg, 2, 6)}°`,
        `MnA ${padVal(mnADeg, 2, 6)}°`,
        `MnL ${padVal(mnLDeg, 2, 6)}°`,
      ].join('\n');
    } else {
      const earthRadKm = 6371;
      const altK = Math.max(0, radKm - earthRadKm).toFixed(1);
      this.orbitElementsEl.textContent = [
        '--OSC.ALT.--',
        `SMa ${(smaKm / 1000).toFixed(3)}M`,
        `SMi ${(smaKm / 1000).toFixed(3)}M`,
        'PeA  358.0k',
        'ApA  371.0k',
        `Alt  ${altK.padStart(5, ' ')}k`,
        `Ecc ${ecc.toFixed(4)}`,
        `T   ${(periodSec / 1000).toFixed(3)}k`,
        `PeT ${(peT / 1000).toFixed(3)}k`,
        `ApT ${(apT / 1000).toFixed(3)}k`,
        `Vel ${(7.688).toFixed(3)}k`,
        `Inc ${padVal(incDeg, 2, 6)}°`,
        `LAN ${padVal(lanDeg, 2, 6)}°`,
        `LPe ${padVal(lpeDeg, 2, 6)}°`,
        `AgP ${padVal(agpDeg, 2, 6)}°`,
        `TrA ${padVal(trADeg, 2, 6)}°`,
        `TrL ${padVal(trLDeg, 2, 6)}°`,
        `MnA ${padVal(mnADeg, 2, 6)}°`,
        `MnL ${padVal(mnLDeg, 2, 6)}°`,
      ].join('\n');
    }

    this.orbitElementsEl.style.display = this.orbitDisplayMode === 'GRF' ? 'none' : '';
    this.orbitSvgEl.style.display = this.orbitDisplayMode === 'EL' ? 'none' : '';

    const rx = this.orbitProj === 'SHP' ? 142 : this.orbitProj === 'EQU' ? 94 : 105;
    const ry = 142;
    this.orbitEllipseEl.setAttribute('rx', String(rx));
    this.orbitEllipseEl.setAttribute('ry', String(ry));

    const nodesDisp = this.orbitNodesVisible ? '' : 'none';
    this.orbitNodesLineEl.style.display = nodesDisp;
    this.orbitNodeTopEl.style.display = nodesDisp;
    this.orbitNodeBotEl.style.display = nodesDisp;

    // Angle in unrotated ellipse frame: top node = -90deg, bottom node = +90deg, increasing TrA moves CCW
    const svgAlphaRad = ((90 - (agpDeg + trADeg)) * Math.PI) / 180;
    const tipX = 166 + rx * Math.cos(svgAlphaRad);
    const tipY = 150 + ry * Math.sin(svgAlphaRad);
    this.orbitRadiusLineEl.setAttribute('x2', tipX.toFixed(1));
    this.orbitRadiusLineEl.setAttribute('y2', tipY.toFixed(1));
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

  private setSvgXVisible(el: SVGGElement, visible: boolean): void {
    el.classList.toggle('is-on', visible);
    el.setAttribute('visibility', visible ? 'visible' : 'hidden');
    el.setAttribute('opacity', visible ? '1' : '0');
  }

  private updatePgsPage(state: KdsState): void {
    const wA = Math.max(0, Math.min(292, (state.pgs.sideABar / 355.0) * 292));
    const wB = Math.max(0, Math.min(292, (state.pgs.sideBBar / 355.0) * 292));

    this.pgsBarA.setAttribute('width', wA.toFixed(1));
    this.pgsBarB.setAttribute('width', wB.toFixed(1));
    this.pgsValA.textContent = `${state.pgs.sideABar.toFixed(1)} bar`;
    this.pgsValB.textContent = `${state.pgs.sideBBar.toFixed(1)} bar`;

    this.setSvgXVisible(this.pgsEpkn1X, state.pgs.epkn1);
    this.setSvgXVisible(this.pgsEpkn2X, state.pgs.epkn2);
    this.setSvgXVisible(this.pgsPk1X, state.pgs.pk1Armed);
    this.setSvgXVisible(this.pgsPk2X, state.pgs.pk2Armed);
  }

  private updateKduPage(state: KdsState): void {
    const wFuA = Math.max(0, Math.min(234, (state.kdu.sideAFuKg / 475.0) * 234));
    const wOxA = Math.max(0, Math.min(234, (state.kdu.sideAOxKg / 475.0) * 234));
    const wFuB = Math.max(0, Math.min(234, (state.kdu.sideBFuKg / 475.0) * 234));
    const wOxB = Math.max(0, Math.min(234, (state.kdu.sideBOxKg / 475.0) * 234));

    this.kduBarAFu.setAttribute('width', wFuA.toFixed(1));
    this.kduBarAOx.setAttribute('width', wOxA.toFixed(1));
    this.kduBarBFu.setAttribute('width', wFuB.toFixed(1));
    this.kduBarBOx.setAttribute('width', wOxB.toFixed(1));

    this.kduValA.textContent = `${state.kdu.sideAFuKg.toFixed(1)} kg`;
    this.kduValB.textContent = `${state.kdu.sideBFuKg.toFixed(1)} kg`;

    this.setSvgXVisible(this.kduEkg1X, state.kdu.ekg1);
    this.setSvgXVisible(this.kduEko1X, state.kdu.eko1);
    this.setSvgXVisible(this.kduEkg2X, state.kdu.ekg2);
    this.setSvgXVisible(this.kduEko2X, state.kdu.eko2);
    this.setSvgXVisible(this.kduEkg3X, state.kdu.ekg3);
    this.setSvgXVisible(this.kduEko3X, state.kdu.eko3);
  }

  private updateDpoPage(state: KdsState): void {
    this.setSvgXVisible(this.dpoM1MasterX, state.dpo.dpoM1);
    this.setSvgXVisible(this.dpoM2MasterX, state.dpo.dpoM2);
    this.setSvgXVisible(this.dpoBMasterX, state.dpo.dpoB);

    this.dpoM1Xs.forEach((el) => this.setSvgXVisible(el, state.dpo.dpoM1));
    this.dpoM2Xs.forEach((el) => this.setSvgXVisible(el, state.dpo.dpoM2));
    this.dpoBXs.forEach((el) => this.setSvgXVisible(el, state.dpo.dpoB));
  }

  private updateSkdPage(state: KdsState): void {
    const { skd, kdu } = state;

    const wA = Math.max(0, Math.min(226, (kdu.sideAFuKg / 475.0) * 226));
    const wB = Math.max(0, Math.min(226, (kdu.sideBFuKg / 475.0) * 226));
    this.skdBarA.setAttribute('width', wA.toFixed(1));
    this.skdBarB.setAttribute('width', wB.toFixed(1));

    this.setSvgXVisible(this.skdK1X, skd.k1);
    this.setSvgXVisible(this.skdK2X, skd.k2);
    this.setSvgXVisible(this.skdK3X, skd.k3);
    this.setSvgXVisible(this.skdK4X, skd.k4);
    this.setSvgXVisible(this.skdK5X, skd.k5);
    this.setSvgXVisible(this.skdK6X, skd.k6);

    this.skdStateText.textContent = skd.skdOn ? 'SKD on' : 'SKD off';
    this.skdStateText.classList.toggle('on', skd.skdOn);
    this.skdBackupText.textContent = skd.backupMode ? '(backup mode on)' : '(backup mode off)';
    this.skdBackupText.classList.toggle('on', skd.backupMode);
  }

  private updateSepPage(): void {
    const portW = Math.max(0, Math.min(208, (this.sepPortPct / 100) * 208));
    const stbdW = Math.max(0, Math.min(208, (this.sepStarboardPct / 100) * 208));
    this.sepPortBar.setAttribute('width', portW.toFixed(1));
    this.sepStarboardBar.setAttribute('width', stbdW.toFixed(1));
    this.sepPortVal.textContent = `${this.sepPortPct}%`;
    this.sepStarboardVal.textContent = `${this.sepStarboardPct}%`;
  }

  private updateOvpPage(): void {
    this.setSvgXVisible(this.ovpSmisX, this.smisEnabled);
  }

  /** Current SEP solar array / OVP SMIS switch positions (used by the pre-flight checklist). */
  public getSoyuzAuxState(): SoyuzAuxState {
    return {
      sepPortPct: this.sepPortPct,
      sepStarboardPct: this.sepStarboardPct,
      smisEnabled: this.smisEnabled,
    };
  }

  /** Applies initial SEP solar array / OVP SMIS state (used by scenario presets). */
  public setSoyuzAuxState(aux: SoyuzAuxState): void {
    this.sepPortPct = Math.max(0, Math.min(100, aux.sepPortPct));
    this.sepStarboardPct = Math.max(0, Math.min(100, aux.sepStarboardPct));
    this.smisEnabled = Boolean(aux.smisEnabled);
    this.updateSepPage();
    this.updateOvpPage();
    this.callbacks.onToggleSmis(this.smisEnabled);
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
    const effLatX = this.invertMfdTranslation ? -telemetry.lateralOffsetX : telemetry.lateralOffsetX;
    const effLatY = this.invertMfdTranslation ? -telemetry.lateralOffsetY : telemetry.lateralOffsetY;
    this.idsElements.arrowRight.classList.toggle('active', effLatX < -deadband);
    this.idsElements.arrowLeft.classList.toggle('active', effLatX > deadband);
    this.idsElements.arrowUp.classList.toggle('active', effLatY < -deadband);
    this.idsElements.arrowDown.classList.toggle('active', effLatY > deadband);
  }

  private stepPage(delta: number): void {
    const idx = PAGE_CYCLE.indexOf(this.activePage);
    const nextIdx = (idx + delta + PAGE_CYCLE.length) % PAGE_CYCLE.length;
    this.setPage(PAGE_CYCLE[nextIdx]);
  }

  private refreshSoftkeys(): void {
    const status = this.lastKdsStatus;

    let left: SoftkeyConfig[];
    let right: SoftkeyConfig[];

    const prevKey: SoftkeyConfig = { label: '<<', onClick: () => this.stepPage(-1) };
    const nextKey: SoftkeyConfig = { label: '>>', onClick: () => this.stepPage(1) };
    const backMenuKey: SoftkeyConfig = { label: '<--', onClick: () => this.setPage('MENU') };
    const kdsPrevKey: SoftkeyConfig = { label: '<<', onClick: () => this.stepKdsPage(-1) };
    const kdsNextKey: SoftkeyConfig = { label: '>>', onClick: () => this.stepKdsPage(1) };
    const kdsBackKey: SoftkeyConfig = { label: '<-', onClick: () => this.setPage('SOYUZ_SYSTEMS') };
    const blank: SoftkeyConfig = { label: '', disabled: true };

    switch (this.activePage) {
      case 'ORBIT':
        left = [
          { label: 'REF', unassigned: true },
          { label: 'AR', unassigned: true },
          { label: 'TGT', unassigned: true },
          { label: 'NT', unassigned: true },
          { label: 'MOD', unassigned: true },
          { label: 'FRM', unassigned: true },
        ];
        right = [
          { label: 'PRJ', unassigned: true },
          { label: 'DST', unassigned: true },
          { label: 'HUD', unassigned: true },
          blank,
          blank,
          blank,
        ];
        break;

      case 'MODE_SELECT':
        left = [
          { label: '>', onClick: () => this.setPage('ORBIT') },
          { label: '>', unassigned: true },
          { label: '>', unassigned: true },
          { label: '>', unassigned: true },
          { label: '>', unassigned: true },
          { label: '>', onClick: () => this.setPage('DOCK') },
        ];
        right = [
          { label: '<', unassigned: true },
          { label: '<', unassigned: true },
          { label: '<', unassigned: true },
          { label: '<', unassigned: true },
          { label: '<', onClick: () => this.setPage('SOYUZ_SYSTEMS') },
          { label: '<', unassigned: true },
        ];
        break;

      case 'SOYUZ_SYSTEMS':
        left = [
          blank,
          { label: 'KDU', onClick: () => this.setPage('PGS') },
          { label: 'SEP', onClick: () => this.setPage('SEP') },
          { label: 'OVP', onClick: () => this.setPage('OVP') },
          { label: 'SUD', unassigned: true },
          { label: 'KRS', unassigned: true },
        ];
        right = [
          { label: '<-', onClick: () => this.setPage('MODE_SELECT') },
          blank,
          blank,
          blank,
          blank,
          blank,
        ];
        break;

      case 'PGS':
        left = [
          blank,
          { label: 'M1+', onClick: () => this.callbacks.onKdsCommand('PGS_M1_OPEN') },
          { label: 'ARM', onClick: () => this.callbacks.onKdsCommand('PGS_PK1_TOGGLE') },
          blank,
          { label: 'M2+', onClick: () => this.callbacks.onKdsCommand('PGS_M2_OPEN') },
          kdsPrevKey,
        ];
        right = [
          kdsBackKey,
          { label: 'M1-', onClick: () => this.callbacks.onKdsCommand('PGS_M1_CLOSE') },
          { label: 'ARM', onClick: () => this.callbacks.onKdsCommand('PGS_PK2_TOGGLE') },
          blank,
          { label: 'M2-', onClick: () => this.callbacks.onKdsCommand('PGS_M2_CLOSE') },
          kdsNextKey,
        ];
        break;

      case 'KDU':
        left = [
          blank,
          { label: 'M1+', onClick: () => this.callbacks.onKdsCommand('KDU_M1_OPEN') },
          blank,
          blank,
          { label: 'M2+', onClick: () => this.callbacks.onKdsCommand('KDU_M2_OPEN') },
          kdsPrevKey,
        ];
        right = [
          kdsBackKey,
          { label: 'M1-', onClick: () => this.callbacks.onKdsCommand('KDU_M1_CLOSE') },
          { label: 'X+', onClick: () => this.callbacks.onKdsCommand('KDU_CROSS_OPEN') },
          { label: 'X-', onClick: () => this.callbacks.onKdsCommand('KDU_CROSS_CLOSE') },
          { label: 'M2-', onClick: () => this.callbacks.onKdsCommand('KDU_M2_CLOSE') },
          kdsNextKey,
        ];
        break;

      case 'DPO':
        left = [
          blank,
          { label: 'M1+', onClick: () => this.callbacks.onKdsCommand('DPO_M1_ON') },
          { label: 'M2+', onClick: () => this.callbacks.onKdsCommand('DPO_M2_ON') },
          blank,
          { label: 'B+', onClick: () => this.callbacks.onKdsCommand('DPO_B_ON') },
          kdsPrevKey,
        ];
        right = [
          kdsBackKey,
          { label: 'M1-', onClick: () => this.callbacks.onKdsCommand('DPO_M1_OFF') },
          { label: 'M2-', onClick: () => this.callbacks.onKdsCommand('DPO_M2_OFF') },
          blank,
          { label: 'B-', onClick: () => this.callbacks.onKdsCommand('DPO_B_OFF') },
          kdsNextKey,
        ];
        break;

      case 'SKD':
        left = [
          blank,
          { label: 'MA+', onClick: () => this.callbacks.onKdsCommand('SKD_MA_OPEN') },
          { label: 'MA-', onClick: () => this.callbacks.onKdsCommand('SKD_MA_CLOSE') },
          { label: 'MB+', onClick: () => this.callbacks.onKdsCommand('SKD_MB_OPEN') },
          { label: 'MB-', onClick: () => this.callbacks.onKdsCommand('SKD_MB_CLOSE') },
          kdsPrevKey,
        ];
        right = [
          kdsBackKey,
          blank,
          { label: 'On', onClick: () => this.callbacks.onKdsCommand('SKD_ON') },
          { label: 'Off', onClick: () => this.callbacks.onKdsCommand('SKD_OFF') },
          { label: 'BCK', onClick: () => this.callbacks.onKdsCommand('SKD_BCK_TOGGLE') },
          kdsNextKey,
        ];
        break;

      case 'SEP':
        left = [
          blank,
          {
            label: 'DPo',
            onClick: () => {
              this.sepPortPct = 100;
              this.updateSepPage();
            },
          },
          {
            label: 'DSt',
            onClick: () => {
              this.sepStarboardPct = 100;
              this.updateSepPage();
            },
          },
          blank,
          blank,
          blank,
        ];
        right = [
          kdsBackKey,
          {
            label: 'RPO',
            onClick: () => {
              this.sepPortPct = 0;
              this.updateSepPage();
            },
          },
          {
            label: 'RSt',
            onClick: () => {
              this.sepStarboardPct = 0;
              this.updateSepPage();
            },
          },
          blank,
          blank,
          blank,
        ];
        break;

      case 'OVP':
        left = [
          blank,
          {
            label: 'C17',
            onClick: () => {
              this.smisEnabled = !this.smisEnabled;
              this.updateOvpPage();
              this.callbacks.onToggleSmis(this.smisEnabled);
            },
          },
          blank,
          blank,
          blank,
          blank,
        ];
        right = [
          kdsBackKey,
          { label: 'C18', unassigned: true },
          blank,
          blank,
          blank,
          blank,
        ];
        break;

      case 'DOCK':
        left = [
          { label: 'DCK', unassigned: true },
          { label: 'NAV', unassigned: true },
          { label: 'VIS', unassigned: true },
          { label: 'TGT', onClick: () => this.toggleDockTargetMenu() },
          { label: 'HUD', unassigned: true },
          blank,
        ];
        right = [blank, blank, blank, blank, blank, blank];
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
          { label: 'DOCK', onClick: () => this.setPage('DOCK') },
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
      const cfg = configs[idx] ?? { label: '', disabled: true, unassigned: true };
      const isEmpty = !cfg.label;
      const isUnassigned = Boolean(cfg.unassigned) || !cfg.onClick;

      if (btn.textContent !== cfg.label) {
        btn.textContent = cfg.label;
      }
      btn.disabled = Boolean(cfg.disabled) || isEmpty || isUnassigned;
      btn.classList.toggle('empty', isEmpty);
      btn.classList.toggle('unassigned', isUnassigned);
      btn.classList.toggle('warn', cfg.tone === 'warn');
      handlers[idx] = !isUnassigned ? (cfg.onClick ?? null) : null;
    });
  }
}
