import type { KdsState, KdsStatus } from '../physics/PropulsionSystem';
import type { SoyuzAuxState } from './HudController';

interface ChecklistContext {
  kds: KdsState;
  status: KdsStatus;
  aux: SoyuzAuxState;
  overrideChecklist: boolean;
}

interface ChecklistItem {
  id: string;
  label: string;
  value: string | ((ctx: ChecklistContext) => string);
  number?: string;
  /** MFD softkey hint shown as tooltip. */
  hint: string;
  check: (ctx: ChecklistContext) => boolean;
  /** Optional items do not block GO for flight. */
  optional?: boolean;
  /** Override how the printed line is ticked; defaults to check(). */
  tick?: (ctx: ChecklistContext) => boolean;
}

interface ChecklistGroup {
  title?: string;
  number?: string;
  path?: string;
  items: ChecklistItem[];
}

interface ChecklistBox {
  title: string;
  groups: ChecklistGroup[];
}

/** Thresholds printed on the PRE-FLIGHT card. */
const MIN_HELIUM_BAR = 20;
const MIN_PROPELLANT_KG = 50;

const KDS_BOX: ChecklistBox = {
  title: 'KDS',
  groups: [
    {
      title: 'PGS — Helium pressurization',
      number: '1',
      path: 'Soyuz Systems → KDS → PGS',
      items: [
        { id: 'pgs-a', label: 'Side A', value: 'ABOVE 20bar', hint: 'PGS page — Side A gauge', check: (c) => c.kds.pgs.sideABar > MIN_HELIUM_BAR },
        { id: 'pgs-a-valves', label: 'EPKN1 / PK1', value: (c) => `${c.kds.pgs.epkn1 ? 'OPEN' : 'CLOSED'} / ${c.kds.pgs.pk1Armed ? 'SAFE' : 'NOT ARMED'}`, hint: 'PGS: M1+ (L2) and ARM (L3)', check: (c) => c.kds.pgs.epkn1 && c.kds.pgs.pk1Armed },
        { id: 'pgs-b', label: 'Side B', value: 'ABOVE 20bar', hint: 'PGS page — Side B gauge', check: (c) => c.kds.pgs.sideBBar > MIN_HELIUM_BAR },
        { id: 'pgs-b-valves', label: 'EPKN2 / PK2', value: (c) => `${c.kds.pgs.epkn2 ? 'OPEN' : 'CLOSED'} / ${c.kds.pgs.pk2Armed ? 'SAFE' : 'NOT ARMED'}`, hint: 'PGS: M2+ (L5) and ARM (R3)', check: (c) => c.kds.pgs.epkn2 && c.kds.pgs.pk2Armed },
      ],
    },
    {
      title: 'KDU — Propellant valves',
      number: '2',
      path: 'Soyuz Systems → KDS → KDU',
      items: [
        { id: 'kdu-m1', label: 'Side A / EKG1·EKO1 · Manifold 1', value: (c) => `${c.kds.kdu.sideAFuKg > MIN_PROPELLANT_KG && c.kds.kdu.sideAOxKg > MIN_PROPELLANT_KG ? 'ABOVE 50kg' : 'LOW FUEL'} / ${c.kds.kdu.ekg1 && c.kds.kdu.eko1 ? 'OPEN' : c.kds.kdu.ekg1 || c.kds.kdu.eko1 ? 'PARTIAL' : 'CLOSED'}`, hint: 'KDU: M1+ (L2); Side A fuel/oxygen and manifold status', check: (c) => c.status.manifold1Fed },
        { id: 'kdu-m2', label: 'Side B / EKG2·EKO2 · Manifold 2', value: (c) => `${c.kds.kdu.sideBFuKg > MIN_PROPELLANT_KG && c.kds.kdu.sideBOxKg > MIN_PROPELLANT_KG ? 'ABOVE 50kg' : 'LOW FUEL'} / ${c.kds.kdu.ekg2 && c.kds.kdu.eko2 ? 'OPEN' : c.kds.kdu.ekg2 || c.kds.kdu.eko2 ? 'PARTIAL' : 'CLOSED'}`, hint: 'KDU: M2+ (L5); Side B fuel/oxygen and manifold status', check: (c) => c.status.manifold2Fed },
        { id: 'kdu-cross', label: 'EKG3 / EKO3 · Cross-feed', value: (c) => c.kds.kdu.ekg3 && c.kds.kdu.eko3 ? 'OPEN' : c.kds.kdu.ekg3 || c.kds.kdu.eko3 ? 'PARTIAL' : 'CLOSED', hint: 'KDU: X+ (R3) opens cross-feed; X- (R4) closes it', check: (c) => !c.kds.kdu.ekg3 && !c.kds.kdu.eko3, tick: (c) => c.kds.kdu.ekg3 && c.kds.kdu.eko3, optional: true },
      ],
    },
    {
      title: 'DPO — Thruster groups',
      number: '3',
      path: 'Soyuz Systems → KDS → DPO',
      items: [
        { id: 'dpo-m1', label: 'DPO-M1 · Thrusters 1–11 odd', value: (c) => c.kds.dpo.dpoM1 ? 'ACTIVE' : 'OFF', hint: 'DPO: M1+ (L2) → X', check: (c) => c.kds.dpo.dpoM1 },
        { id: 'dpo-m2', label: 'DPO-M2 · Thrusters 2–12 even', value: (c) => c.kds.dpo.dpoM2 ? 'ACTIVE' : 'OFF', hint: 'DPO: M2+ (L3) → X; OFF is also valid', check: () => true, tick: (c) => c.kds.dpo.dpoM2 },
        { id: 'dpo-b', label: 'DPO-B · Thrusters 13–26', value: (c) => c.kds.dpo.dpoB ? 'ACTIVE' : 'OFF', hint: 'DPO: B+ (L5) → X', check: (c) => c.kds.dpo.dpoB },
      ],
    },
  ],
};

const SKD_BOX: ChecklistBox = {
  title: 'SKD',
  groups: [
    {
      title: 'SKD — Main engine safe',
      number: '4',
      path: 'Soyuz Systems → KDS → SKD',
      items: [
        { id: 'skd', label: 'SKD main engine', value: (c) => c.kds.skd.skdOn ? 'ON' : 'OFF', hint: 'SKD: Off (R4) → "SKD off"', check: (c) => !c.kds.skd.skdOn, tick: () => false },
        { id: 'skd-valves', label: 'K1–K6 / BCK', value: (c) => [c.kds.skd.k1, c.kds.skd.k2, c.kds.skd.k3, c.kds.skd.k4, c.kds.skd.k5, c.kds.skd.k6, c.kds.skd.backupMode].some(Boolean) ? 'CHECK ON' : 'CLOSED', hint: 'SKD: MA- (L3), MB- (L5), BCK (R5) → empty/off', check: (c) => !c.kds.skd.k1 && !c.kds.skd.k2 && !c.kds.skd.k3 && !c.kds.skd.k4 && !c.kds.skd.k5 && !c.kds.skd.k6 && !c.kds.skd.backupMode, tick: () => false },
      ],
    },
  ],
};

const SEP_BOX: ChecklistBox = {
  title: 'OPTIONAL — POWER & OPTICS',
  groups: [
    {
      title: 'Solar arrays and docking floodlight',
      number: '5',
      path: 'Soyuz Systems → SEP / OVP',
      items: [
        { id: 'sep-arrays', label: 'Solar arrays · Port / Starboard', value: (c) => `${c.aux.sepPortPct}% / ${c.aux.sepStarboardPct}%`, hint: 'SEP: DPo (L2) / DSt (L3) deploy; RPO (R2) / RSt (R3) retract', check: (c) => c.aux.sepPortPct >= 100 && c.aux.sepStarboardPct >= 100, optional: true },
        { id: 'smis', label: 'SMIS floodlight', value: (c) => c.aux.smisEnabled ? 'ON' : 'OFF', hint: 'OVP: C17 (L2) toggles SMIS', check: (c) => c.aux.smisEnabled, optional: true },
      ],
    },
  ],
};

const FINAL_BOX: ChecklistBox = {
  title: 'FINAL VERIFICATION',
  groups: [
    {
      title: 'Periscope control checks',
      number: '6',
      path: 'Verify control availability and caution banner',
      items: [
        { id: 'final-rotation', number: '6.1', label: 'Attitude control', value: (c) => c.status.canRotate ? 'AVAILABLE' : 'LOCKED', hint: 'Rotate using O/L/K/Ö/I/P', check: (c) => c.status.canRotate },
        { id: 'final-translation', number: '6.2', label: 'Translation control', value: (c) => c.status.canTranslate ? 'AVAILABLE' : 'LOCKED', hint: 'Translate using W/A/S/D/E/Q', check: (c) => c.status.canTranslate },
        { id: 'final-caution', number: '6.3', label: 'Caution banner', value: (c) => c.status.skdWarning ? 'CAUTION' : 'CLEAR', hint: 'Periscope warning banner', check: (c) => !c.status.skdWarning },
      ],
    },
  ],
};

const ALL_BOXES = [KDS_BOX, SKD_BOX, SEP_BOX, FINAL_BOX];
const CHECKLIST_STEP_COUNT = ALL_BOXES.reduce(
  (count, box) => count + box.groups.reduce((groupCount, group) => groupCount + group.items.length, 0),
  0,
);

/**
 * Photorealistic printed PRE-FLIGHT checklist card that slides over the Vzor periscope.
 * Live blue-pen ticks mark each line satisfied by the current MFD configuration.
 */
export class ChecklistOverlay {
  private readonly toggleBtn: HTMLButtonElement;
  private readonly wrapEl: HTMLElement;
  private readonly stampEl: HTMLElement;
  private readonly missingEl: HTMLElement;
  private readonly itemEls = new Map<string, HTMLElement>();
  private readonly valueEls = new Map<string, HTMLElement>();
  private open = false;
  private lastCtx: ChecklistContext | null = null;

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (this.open && event.code === 'Escape') {
      this.setOpen(false);
    }
  };

  constructor(host: HTMLElement) {
    const wrapper = document.createElement('div');
    wrapper.className = 'checklist-layer';
    wrapper.innerHTML = `
      <button type="button" class="checklist-tab" aria-expanded="false" title="Open PRE-FLIGHT checklist (Esc closes)">
        CHECKLIST
      </button>
      <div class="checklist-wrap" hidden>
        <article class="checklist-sheet" role="dialog" aria-label="Soyuz PRE-FLIGHT checklist">
          <button type="button" class="cl-close" aria-label="Close checklist">✕</button>
          <div class="cl-logo" aria-hidden="true">${this.buildLogoSvg()}</div>

          <header class="cl-header">
            <div class="cl-header-top"><span>SOYUZ SYSTEMS</span></div>
            <h2 class="cl-title">PRE-FLIGHT Checklist</h2>
            <div class="cl-subtitle">KDS · SEP · OVP</div>
          </header>

          <div class="cl-page">
            ${ALL_BOXES.map((box) => this.buildBox(box)).join('')}
            <div class="cl-page-count">PAGE 1 / 1 · ${CHECKLIST_STEP_COUNT} STEPS</div>
          </div>

          <footer class="cl-footer">
            <div class="cl-legend">OPEN · SAFE · ACTIVE · ON = <b>X</b> in MFD box &nbsp;|&nbsp; OFF = empty box</div>
            <div class="cl-missing" data-el="cl-missing"></div>
            <div class="cl-stamp nogo" data-el="cl-stamp">NO-GO</div>
          </footer>
        </article>
      </div>
    `;
    host.appendChild(wrapper);

    this.toggleBtn = wrapper.querySelector('.checklist-tab')!;
    this.wrapEl = wrapper.querySelector('.checklist-wrap')!;
    this.stampEl = wrapper.querySelector('[data-el="cl-stamp"]')!;
    this.missingEl = wrapper.querySelector('[data-el="cl-missing"]')!;
    wrapper.querySelectorAll<HTMLElement>('[data-cl]').forEach((el) => {
      this.itemEls.set(el.dataset.cl!, el);
    });
    wrapper.querySelectorAll<HTMLElement>('[data-cl-value]').forEach((el) => {
      this.valueEls.set(el.dataset.clValue!, el);
    });

    this.toggleBtn.addEventListener('click', () => {
      this.setOpen(!this.open);
      this.toggleBtn.blur();
    });
    wrapper.querySelector('.cl-close')!.addEventListener('click', () => this.setOpen(false));
    window.addEventListener('keydown', this.handleKeyDown);
  }

  public setOpen(open: boolean): void {
    this.open = open;
    this.wrapEl.hidden = !open;
    this.toggleBtn.classList.toggle('is-open', open);
    this.toggleBtn.setAttribute('aria-expanded', String(open));
    this.render();
  }

  /** Stores the latest configuration; only touches the DOM while the card is visible. */
  public update(
    kds: KdsState,
    status: KdsStatus,
    aux: SoyuzAuxState,
    overrideChecklist = false
  ): void {
    this.lastCtx = { kds, status, aux, overrideChecklist };
    if (this.open) {
      this.render();
    }
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
  }

  private buildBox(box: ChecklistBox): string {
    const groups = box.groups
      .map((g) => {
        const title = `<h3 class="cl-section-title">${g.number ? `${g.number}. ` : ''}${g.title ?? box.title}</h3>`;
        const path = g.path ? `<div class="cl-path">${g.path}</div>` : '';
        const rows = g.items
          .map((it, index) => {
            const number = it.number ?? `${g.number}.${index + 1}`;
            return `
              <li class="cl-item" data-cl="${it.id}" title="${it.hint}">
                <span class="cl-num">${number}</span>
                <span class="cl-text">${it.label}</span>
                <span class="cl-leader"></span>
                <span class="cl-action" data-cl-value="${it.id}">${typeof it.value === 'function' ? '...' : it.value}</span>
                <span class="cl-box"><span class="cl-tick" aria-hidden="true">X</span></span>
              </li>`;
          })
          .join('');
        return `<section class="cl-section">${title}${path}<ol class="cl-items">${rows}</ol></section>`;
      })
      .join('');
    return groups;
  }

  private buildLogoSvg(): string {
    return `
      <svg viewBox="0 0 100 100">
        <defs>
          <path id="cl-logo-arc" d="M 50 50 m -36 0 a 36 36 0 1 1 72 0 a 36 36 0 1 1 -72 0" />
        </defs>
        <circle cx="50" cy="50" r="48" fill="#0f1c33" stroke="#c9d3e3" stroke-width="2" />
        <circle cx="50" cy="50" r="27" fill="#1f3966" stroke="#c9d3e3" stroke-width="1.2" />
        <text font-size="9.5" font-family="Arial, sans-serif" font-weight="700" fill="#e8eef8" letter-spacing="1.5">
          <textPath href="#cl-logo-arc">SOYUZ · ISS DOCKING SIM ·</textPath>
        </text>
        <ellipse cx="50" cy="52" rx="20" ry="7" fill="none" stroke="#f0b43a" stroke-width="1.4" transform="rotate(-18 50 52)" />
        <rect x="44" y="40" width="12" height="20" rx="5" fill="#e8eef8" transform="rotate(30 50 50)" />
        <rect x="30" y="47" width="11" height="6" fill="#7fa8e8" transform="rotate(30 50 50)" />
        <rect x="59" y="47" width="11" height="6" fill="#7fa8e8" transform="rotate(30 50 50)" />
      </svg>`;
  }

  private render(): void {
    const ctx = this.lastCtx;
    if (!this.open || !ctx) {
      return;
    }

    const open: string[] = [];
    for (const box of ALL_BOXES) {
      for (const group of box.groups) {
        for (const it of group.items) {
          const ok = it.tick ? it.tick(ctx) : it.check(ctx);
          const valueText = typeof it.value === 'function' ? it.value(ctx) : it.value;
          const valueEl = this.valueEls.get(it.id);
          if (valueEl && valueEl.textContent !== valueText) {
            valueEl.textContent = valueText;
          }
          const el = this.itemEls.get(it.id);
          if (el && el.classList.contains('is-checked') !== ok) {
            el.classList.toggle('is-checked', ok);
          }
          if (!it.optional && !it.check(ctx)) {
            const prefix = group.title && (it.label === 'Status' || it.label === 'Battery' || it.label.startsWith('Side'))
              ? `${box === KDS_BOX ? group.title : group.title} `
              : '';
            open.push(`${prefix}${it.label}`);
          }
        }
      }
    }

    const go = open.length === 0;
    const stampText = ctx.overrideChecklist ? 'OVERRIDE' : go ? 'GO FOR FLIGHT' : 'NO-GO';
    if (this.stampEl.textContent !== stampText) {
      this.stampEl.textContent = stampText;
      this.stampEl.className = `cl-stamp ${ctx.overrideChecklist ? 'override' : go ? 'go' : 'nogo'}`;
    }

    let missingText = 'All items verified.';
    if (ctx.overrideChecklist) {
      missingText = 'Override active. Checklist checks are bypassed.';
    } else if (!go) {
      missingText = `Open: ${open.length} required checks remain.`;
    }
    if (this.missingEl.textContent !== missingText) {
      this.missingEl.textContent = missingText;
    }
  }
}
