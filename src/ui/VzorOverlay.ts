import * as THREE from 'three';
import type { DockingPortDescriptor } from '../scene/ISSBuilder';

/**
 * Renders the circular Vzor periscope reticle matching the dark etched optical glass
 * reference plus toggleable 3D-to-2D projected docking port labels (ports 1–8).
 */
export class VzorOverlay {
  private readonly container: HTMLElement;
  private readonly gridGroupEl: SVGGElement;
  private readonly loadingEl: HTMLElement;
  private readonly noticeEl: HTMLElement;
  private readonly webGlStatusEl: HTMLElement;
  private readonly portsLayerEl: HTMLElement;
  private readonly portTagMap = new Map<number, HTMLElement>();
  private readonly scratchProjected = new THREE.Vector3();

  private gridVisible = true;
  private portLabelsVisible = false;

  constructor(container: HTMLElement) {
    this.container = container;
    const gridLines = this.buildOpticalGrid();

    container.innerHTML = `
      <div class="vzor-lens-vignette" aria-hidden="true"></div>
      <div class="vzor-loading-badge" data-el="vzor-loading" hidden>LOADING ISS...</div>
      <div class="vzor-notice-badge" data-el="vzor-notice" hidden></div>
      <div class="vzor-webgl-badge" data-el="vzor-webgl-status" hidden></div>
      <div class="vzor-port-labels" data-el="vzor-ports" hidden></div>

      <svg class="vzor-reticle" viewBox="-200 -200 400 400" aria-hidden="true">
        <defs>
          <clipPath id="vzor-circle-clip">
            <circle cx="0" cy="0" r="200" />
          </clipPath>
        </defs>

        <g clip-path="url(#vzor-circle-clip)" fill="none">
          <!-- Uniform 10x10 square grid (toggleable via MFD GRID softkey) -->
          <g data-el="vzor-grid">
            <g stroke="rgba(235, 242, 248, 0.14)" stroke-width="1.25">
              ${gridLines}
            </g>
            <g stroke="#090c10" stroke-opacity="0.72" stroke-width="0.85">
              ${gridLines}
            </g>
          </g>

          <!-- Subtle pale glass edge underlay for dark-space readability -->
          <g stroke="rgba(235, 242, 248, 0.18)" stroke-width="2.0">
            <line x1="-200" y1="0" x2="200" y2="0" />
            <line x1="0" y1="-200" x2="0" y2="200" />
          </g>

          <!-- Primary dark etched continuous full-diameter crosshairs -->
          <g stroke="#070a0d" stroke-opacity="0.88" stroke-width="1.25">
            <line x1="-200" y1="0" x2="200" y2="0" />
            <line x1="0" y1="-200" x2="0" y2="200" />
          </g>
        </g>
      </svg>
    `;

    this.gridGroupEl = container.querySelector('[data-el="vzor-grid"]') as unknown as SVGGElement;
    this.loadingEl = container.querySelector('[data-el="vzor-loading"]')!;
    this.noticeEl = container.querySelector('[data-el="vzor-notice"]')!;
    this.webGlStatusEl = container.querySelector('[data-el="vzor-webgl-status"]')!;
    this.portsLayerEl = container.querySelector('[data-el="vzor-ports"]')!;
  }

  public setExternalViewMode(external: boolean): void {
    this.container.classList.toggle('is-external-view', external);
  }

  public setPropulsionNotice(
    notice: string | null,
    tone: 'warn' | 'danger' | 'ok' = 'warn'
  ): void {
    if (!notice) {
      this.noticeEl.hidden = true;
      return;
    }
    this.noticeEl.textContent = notice;
    this.noticeEl.className = `vzor-notice-badge ${tone}`;
    this.noticeEl.hidden = false;
  }

  public setWebGlStatus(message: string | null, tone: 'warn' | 'danger' = 'warn'): void {
    if (!message) {
      this.webGlStatusEl.hidden = true;
      return;
    }
    this.webGlStatusEl.textContent = message;
    this.webGlStatusEl.className = `vzor-webgl-badge ${tone}`;
    this.webGlStatusEl.hidden = false;
  }

  public setModelLoading(loading: boolean, errorMessage?: string): void {
    if (errorMessage) {
      this.loadingEl.textContent = errorMessage;
      this.loadingEl.hidden = false;
      return;
    }
    this.loadingEl.textContent = 'LOADING ISS...';
    this.loadingEl.hidden = !loading;
  }

  public toggleGrid(): boolean {
    this.gridVisible = !this.gridVisible;
    this.gridGroupEl.style.display = this.gridVisible ? '' : 'none';
    return this.gridVisible;
  }

  public togglePortLabels(): boolean {
    this.portLabelsVisible = !this.portLabelsVisible;
    this.portsLayerEl.hidden = !this.portLabelsVisible;
    return this.portLabelsVisible;
  }

  public isPortLabelsVisible(): boolean {
    return this.portLabelsVisible;
  }

  public updatePortLabels(
    camera: THREE.Camera,
    ports: readonly DockingPortDescriptor[],
    issQuaternion?: THREE.Quaternion
  ): void {
    if (!this.portLabelsVisible) {
      return;
    }

    for (const port of ports) {
      let tagEl = this.portTagMap.get(port.id);
      if (!tagEl) {
        tagEl = document.createElement('div');
        tagEl.className = `port-tag port-tag-${port.segment}`;
        tagEl.innerHTML = `
          <span class="port-dot"></span>
          <span class="port-badge">${port.id}</span>
          <span class="port-name">${port.shortLabel}</span>
        `;
        tagEl.title = `${port.id} - ${port.name}: ${port.vehicles}`;
        this.portsLayerEl.appendChild(tagEl);
        this.portTagMap.set(port.id, tagEl);
      }

      this.scratchProjected.copy(port.position);
      if (issQuaternion) {
        this.scratchProjected.applyQuaternion(issQuaternion);
      }
      this.scratchProjected.project(camera);
      const { x, y, z } = this.scratchProjected;

      const insideCircle = z >= -1 && z <= 1 && x * x + y * y <= 0.96 * 0.96;
      if (!insideCircle) {
        tagEl.style.display = 'none';
        continue;
      }

      const leftPct = (x * 0.5 + 0.5) * 100;
      const topPct = (-y * 0.5 + 0.5) * 100;
      tagEl.style.display = 'inline-flex';
      tagEl.style.left = `${leftPct.toFixed(2)}%`;
      tagEl.style.top = `${topPct.toFixed(2)}%`;
    }
  }

  private buildOpticalGrid(): string {
    const parts: string[] = [];
    for (let offset = 40; offset <= 160; offset += 40) {
      for (const c of [-offset, offset]) {
        parts.push(`<line x1="${c}" y1="-200" x2="${c}" y2="200" />`);
        parts.push(`<line x1="-200" y1="${c}" x2="200" y2="${c}" />`);
      }
    }
    return parts.join('');
  }
}
