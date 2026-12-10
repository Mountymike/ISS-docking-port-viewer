interface PortLegendItem {
  id: number;
  text: string;
}

const LEFT_LEGEND: readonly PortLegendItem[] = [
  { id: 3, text: '<b>3 - Zvezda:</b> ATV, Progress, Soyuz' },
  { id: 4, text: '<b>4 - Rasswet:</b> Progress, Soyuz' },
  { id: 5, text: '<b>5 - Nauka / Prichal :</b> Progress, Soyuz' },
  { id: 6, text: '<b>6 - Poisk:</b> Progress, Soyuz' },
];

const RIGHT_LEGEND: readonly PortLegendItem[] = [
  { id: 1, text: '<b>1 - PMA-2/3:</b> Dragon, (Space Shuttle)' },
  { id: 2, text: '<b>2 - Node 2 – Zenith:</b> HTV, Dragon, Cygnus' },
  { id: 7, text: '<b>7 - Destiny:</b> HTV, Dragon, Cygnus' },
  { id: 8, text: '<b>8 - Node 2 – Nadir:</b> HTV, Dragon, Cygnus' },
];

/**
 * Laminated reference card showing the ISS docking ports 1–8 diagram over the Vzor periscope.
 * Opened via the bottom-right PORTS button and highlights the active MFD TGT port if selected.
 */
export class PortsOverlay {
  private readonly toggleBtn: HTMLButtonElement;
  private readonly wrapEl: HTMLElement;
  private readonly portNumEls = new Map<number, Element>();
  private readonly portRowEls = new Map<number, HTMLElement>();
  private readonly onOpen?: () => void;
  private open = false;
  private selectedPortId: number | null = null;

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (this.open && event.code === 'Escape') {
      this.setOpen(false);
    }
  };

  constructor(host: HTMLElement, onOpen?: () => void) {
    this.onOpen = onOpen;

    const renderLegendCol = (items: readonly PortLegendItem[]): string =>
      items
        .map(
          (item) =>
            `<div class="ports-legend-row" data-port-row="${item.id}">${item.text}</div>`
        )
        .join('');

    const wrapper = document.createElement('div');
    wrapper.className = 'ports-layer';
    wrapper.innerHTML = `
      <button type="button" class="checklist-tab ports-tab" aria-expanded="false" title="Open ISS docking ports diagram (Esc closes)">
        PORTS
      </button>
      <div class="checklist-wrap ports-wrap" hidden>
        <article class="ports-sheet" role="dialog" aria-label="International Space Station Docking Ports">
          <div class="ports-rings" aria-hidden="true"><i></i><i></i></div>
          <button type="button" class="cl-close ports-close" aria-label="Close ports diagram">✕</button>

          <header class="ports-header">
            <h2 class="ports-title">International Space Station – Docking Ports</h2>
            <div class="ports-emblem" aria-hidden="true">${this.buildEmblemSvg()}</div>
          </header>

          <div class="ports-diagram-wrap">
            ${this.buildStationSketchSvg()}
          </div>

          <div class="ports-legend">
            <div class="ports-legend-col">${renderLegendCol(LEFT_LEGEND)}</div>
            <div class="ports-legend-col">${renderLegendCol(RIGHT_LEGEND)}</div>
          </div>

          <div class="ports-bottom-decor" aria-hidden="true">
            <div class="ports-earth-arc"></div>
            <div class="ports-rule"></div>
          </div>
        </article>
      </div>
    `;
    host.appendChild(wrapper);

    this.toggleBtn = wrapper.querySelector('.ports-tab')!;
    this.wrapEl = wrapper.querySelector('.ports-wrap')!;

    wrapper.querySelectorAll('[data-port-num]').forEach((el) => {
      const id = Number(el.getAttribute('data-port-num'));
      if (Number.isFinite(id)) {
        this.portNumEls.set(id, el);
      }
    });
    wrapper.querySelectorAll<HTMLElement>('[data-port-row]').forEach((el) => {
      const id = Number(el.dataset.portRow);
      if (Number.isFinite(id)) {
        this.portRowEls.set(id, el);
      }
    });

    this.toggleBtn.addEventListener('click', () => {
      this.setOpen(!this.open);
      this.toggleBtn.blur();
    });
    wrapper.querySelector('.ports-close')!.addEventListener('click', () => this.setOpen(false));
    window.addEventListener('keydown', this.handleKeyDown);
  }

  public setOpen(open: boolean): void {
    this.open = open;
    this.wrapEl.hidden = !open;
    this.toggleBtn.classList.toggle('is-open', open);
    this.toggleBtn.setAttribute('aria-expanded', String(open));
    if (open) {
      this.onOpen?.();
    }
  }

  public setSelectedPort(portId: number | null): void {
    if (this.selectedPortId === portId) {
      return;
    }
    this.selectedPortId = portId;

    this.portNumEls.forEach((el, id) => {
      el.classList.toggle('is-selected', id === portId);
    });
    this.portRowEls.forEach((el, id) => {
      el.classList.toggle('is-selected', id === portId);
    });
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
  }

  private buildPortNumSvg(id: number, x: number, y: number): string {
    return `
      <g class="ports-num-group" data-port-num="${id}">
        <circle class="ports-num-ring" cx="${x}" cy="${y - 5}" r="11" />
        <text class="ports-num-text" x="${x}" y="${y}" text-anchor="middle">${id}</text>
      </g>`;
  }

  private buildSoyuzVertSvg(cx: number, yStart: number, dir: 1 | -1): string {
    const k = dir;
    return `
      <g class="ports-craft">
        <line x1="${cx}" y1="${yStart}" x2="${cx}" y2="${yStart + k * 7}" stroke="#6c7480" stroke-width="2" />
        <ellipse cx="${cx}" cy="${yStart + k * 14}" rx="7.5" ry="7.5" fill="#707884" stroke="#454c56" stroke-width="0.9" />
        <path d="M ${cx - 8} ${yStart + k * 21} L ${cx + 8} ${yStart + k * 21} L ${cx + 6.5} ${yStart + k * 33} L ${cx - 6.5} ${yStart + k * 33} Z" fill="#5b636e" stroke="#394049" stroke-width="0.9" />
        <rect x="${cx - 6.5}" y="${yStart + k * (dir === 1 ? 33 : 43)}" width="13" height="10" fill="#4f5661" stroke="#363c45" stroke-width="0.9" />
        <rect x="${cx - 32}" y="${yStart + k * (dir === 1 ? 35 : 41)}" width="25" height="6" fill="#324a6b" stroke="#22324a" stroke-width="0.8" />
        <rect x="${cx + 7}" y="${yStart + k * (dir === 1 ? 35 : 41)}" width="25" height="6" fill="#324a6b" stroke="#22324a" stroke-width="0.8" />
      </g>`;
  }

  private buildEmblemSvg(): string {
    return `
      <svg viewBox="0 0 100 100">
        <circle cx="50" cy="50" r="46" fill="#13223b" stroke="#bcc6d6" stroke-width="3" />
        <circle cx="50" cy="50" r="28" fill="#213b66" stroke="#dce4f0" stroke-width="1.5" />
        <ellipse cx="50" cy="52" rx="22" ry="8" fill="none" stroke="#eef3fa" stroke-width="2" transform="rotate(-24 50 52)" />
        <circle cx="58" cy="40" r="7" fill="#eef3fa" />
      </svg>`;
  }

  private buildStationSketchSvg(): string {
    return `
      <svg class="ports-svg" viewBox="0 0 640 265" preserveAspectRatio="xMidYMid meet" aria-label="ISS side profile with docking ports 1 to 8">
        <!-- Vertical divider between Russian & US segments -->
        <line x1="348" y1="14" x2="348" y2="255" stroke="#7b838d" stroke-width="1" stroke-dasharray="4 3" />

        <!-- Subtle truss / radiator / antenna background silhouettes (Russian & US) -->
        <g fill="#d5d9df" stroke="#bec4cd" stroke-width="0.9">
          <!-- Russian solar masts behind Zvezda / Zarya -->
          <rect x="192" y="102" width="4" height="58" />
          <rect x="266" y="102" width="4" height="58" />
          <!-- US Truss / Radiators / Mast background -->
          <rect x="385" y="42" width="6" height="82" />
          <rect x="378" y="46" width="20" height="40" opacity="0.55" />
          <rect x="424" y="54" width="18" height="44" opacity="0.55" />
          <rect x="362" y="104" width="48" height="14" opacity="0.65" />
          <path d="M 358 46 L 366 56 L 358 64 Z" opacity="0.6" />
        </g>

        <!-- Main ISS Pressurized Modules Silhouette -->
        <g fill="#c9ced6" stroke="#b0b7c2" stroke-width="1.1">
          <!-- Zvezda Aft Collar & Service Module -->
          <rect x="128" y="122" width="10" height="18" />
          <rect x="138" y="114" width="54" height="34" rx="4" />
          <!-- Zvezda Transfer Sphere & Poisk (6 Zenith) / Nauka-Prichal (5 Nadir) -->
          <rect x="192" y="119" width="28" height="24" />
          <rect x="200" y="95" width="13" height="24" />
          <rect x="200" y="143" width="13" height="26" />
          <!-- Zarya FGB -->
          <rect x="220" y="114" width="62" height="34" rx="4" />
          <!-- PMA-1 & Unity Node 1 -->
          <rect x="282" y="122" width="14" height="18" />
          <rect x="296" y="115" width="38" height="32" rx="3" />
          <!-- Rasswet (4 Nadir) -->
          <rect x="309" y="147" width="15" height="30" />
          <path d="M 303 160 L 330 160 L 325 174 L 308 174 Z" fill="#c1c6cf" />
          <!-- Corridor across divider into Destiny -->
          <rect x="334" y="120" width="26" height="22" />
          <!-- Destiny US Lab -->
          <rect x="360" y="113" width="68" height="36" rx="3" />
          <!-- Destiny Nadir Port (7) -->
          <rect x="411" y="149" width="13" height="7" />
          <!-- Corridor to Harmony Node 2 -->
          <rect x="428" y="121" width="26" height="20" />
          <!-- Harmony Node 2 & Zenith (2) / Nadir (8) collars -->
          <rect x="454" y="114" width="42" height="34" rx="3" />
          <rect x="468" y="106" width="14" height="8" />
          <rect x="468" y="148" width="14" height="8" />
          <!-- PMA-2/3 Forward Port (1) -->
          <polygon points="496,120 518,125 518,137 496,142" />
        </g>

        <!-- Forward direction arrow next to Port 1 -->
        <path d="M 526 128 L 542 128 L 542 124 L 551 131 L 542 138 L 542 134 L 526 134 Z" fill="#dce3ed" stroke="#425878" stroke-width="1.2" />

        <!-- Visiting Vehicles matching reference sketch -->
        <!-- Port 3: Soyuz horizontal (aft of Zvezda) -->
        <g class="ports-craft">
          <line x1="128" y1="131" x2="121" y2="131" stroke="#6c7480" stroke-width="2" />
          <circle cx="114" cy="131" r="7.5" fill="#707884" stroke="#454c56" stroke-width="0.9" />
          <path d="M 106 123 L 106 139 L 94 137.5 L 94 124.5 Z" fill="#5b636e" stroke="#394049" stroke-width="0.9" />
          <rect x="84" y="124.5" width="10" height="13" fill="#4f5661" stroke="#363c45" stroke-width="0.9" />
          <rect x="86" y="99" width="6" height="25" fill="#324a6b" stroke="#22324a" stroke-width="0.8" />
          <rect x="86" y="138" width="6" height="25" fill="#324a6b" stroke="#22324a" stroke-width="0.8" />
        </g>

        <!-- Faint ATV silhouette bottom-left below Port 3 -->
        <g opacity="0.55" fill="#d9dde3" stroke="#7d8591" stroke-width="0.9">
          <rect x="84" y="182" width="28" height="22" rx="2" />
          <polygon points="112,186 121,190 121,196 112,200" />
          <line x1="94" y1="172" x2="94" y2="214" />
        </g>

        <!-- Port 6: Soyuz vertical (zenith above Poisk) -->
        ${this.buildSoyuzVertSvg(206.5, 95, -1)}

        <!-- Port 5: Soyuz vertical (nadir below Nauka / Prichal) -->
        ${this.buildSoyuzVertSvg(206.5, 169, 1)}

        <!-- Port 4: Soyuz vertical (nadir below Rasswet) -->
        ${this.buildSoyuzVertSvg(316.5, 177, 1)}

        <!-- Port 7: HTV Cargo (nadir below Destiny) -->
        <g class="ports-craft">
          <rect x="405" y="162" width="25" height="44" rx="2" fill="#8b4d2b" stroke="#452717" stroke-width="0.9" />
          <rect x="405" y="168" width="25" height="32" fill="#c9893d" opacity="0.72" />
          <rect x="409" y="168" width="6" height="32" fill="#2c3e5a" />
          <rect x="419" y="168" width="6" height="32" fill="#2c3e5a" />
          <rect x="408" y="206" width="19" height="5" fill="#d4d8df" stroke="#6c737d" stroke-width="0.8" />
        </g>

        <!-- Port 2: Cygnus / HTV (zenith above Node 2) -->
        <g class="ports-craft">
          <rect x="464" y="64" width="22" height="34" rx="2" fill="#eceff4" stroke="#6d7580" stroke-width="0.9" />
          <rect x="464" y="59" width="22" height="5" fill="#d39c52" />
          <rect x="444" y="61" width="62" height="3" fill="#4f5761" />
        </g>

        <!-- Port 8: Crew Dragon (nadir below Node 2) -->
        <g class="ports-craft">
          <polygon points="469,158 481,158 486,176 464,176" fill="#eef1f6" stroke="#68707a" stroke-width="0.9" />
          <rect x="464" y="176" width="22" height="17" fill="#d8dde5" stroke="#68707a" stroke-width="0.9" />
          <rect x="436" y="177" width="27" height="14" fill="#2c415e" stroke="#1e2d42" stroke-width="0.8" />
          <rect x="487" y="177" width="27" height="14" fill="#2c415e" stroke="#1e2d42" stroke-width="0.8" />
        </g>

        <!-- Red Port Numbers 1–8 -->
        ${this.buildPortNumSvg(1, 513, 136)}
        ${this.buildPortNumSvg(2, 475, 121)}
        ${this.buildPortNumSvg(3, 148, 136)}
        ${this.buildPortNumSvg(4, 316, 179)}
        ${this.buildPortNumSvg(5, 206, 163)}
        ${this.buildPortNumSvg(6, 206, 113)}
        ${this.buildPortNumSvg(7, 417, 159)}
        ${this.buildPortNumSvg(8, 475, 141)}
      </svg>`;
  }
}
