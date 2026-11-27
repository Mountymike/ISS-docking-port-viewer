import type { TelemetryData } from '../physics/types';

export interface HudCallbacks {
  onReset: () => void;
}

/**
 * Manages the minimal telemetry corner HUD, reset/legend action buttons,
 * and toggleable keybind reference card.
 */
export class HudController {
  private readonly statusBadgeEl: HTMLElement;
  private readonly precisionBadgeEl: HTMLElement;
  private readonly rangeEl: HTMLElement;
  private readonly offsetEl: HTMLElement;
  private readonly closingEl: HTMLElement;
  private readonly lateralVelEl: HTMLElement;
  private readonly attitudeEl: HTMLElement;
  private readonly angRateEl: HTMLElement;
  private readonly legendEl: HTMLElement;
  private readonly toggleLegendBtn: HTMLButtonElement;

  private legendVisible = true;

  constructor(container: HTMLElement, callbacks: HudCallbacks) {
    container.innerHTML = `
      <div class="hud-panel hud-telemetry">
        <div class="hud-header">
          <span class="hud-title">VZOR TELEMETRY</span>
          <div class="hud-badges">
            <span class="badge badge-precision" data-el="precision" hidden>FINE 25%</span>
            <span class="badge badge-status" data-el="status">APPROACH</span>
          </div>
        </div>
        <div class="telemetry-grid">
          <span class="label">RANGE</span>
          <span class="value" data-el="range">100.0 m</span>

          <span class="label">OFFSET (X / Y)</span>
          <span class="value" data-el="offset">+0.00 / +0.00 m</span>

          <span class="label">CLOSING (Z)</span>
          <span class="value" data-el="closing">+0.00 m/s</span>

          <span class="label">LATERAL (X / Y)</span>
          <span class="value" data-el="lateralVel">+0.00 / +0.00 m/s</span>

          <span class="label">ATTITUDE (P/Y/R)</span>
          <span class="value" data-el="attitude">+0.0° / +0.0° / +0.0°</span>

          <span class="label">ANG RATE</span>
          <span class="value" data-el="angRate">+0.0 / +0.0 / +0.0 °/s</span>
        </div>
      </div>

      <div class="hud-actions">
        <button type="button" class="hud-btn" data-el="resetBtn">Reset Position (R)</button>
        <button type="button" class="hud-btn" data-el="legendBtn">Hide Keybinds (H)</button>
      </div>

      <div class="hud-panel hud-legend" data-el="legend">
        <div class="hud-header">
          <span class="hud-title">6-DOF FLIGHT CONTROLS</span>
        </div>
        <div class="legend-section">
          <div class="legend-subtitle">TRANSLATION (MOMENTUM / RCS)</div>
          <div class="legend-row"><kbd>W</kbd>/<kbd>S</kbd><span>Translate Up / Down (Y)</span></div>
          <div class="legend-row"><kbd>A</kbd>/<kbd>D</kbd><span>Translate Left / Right (X)</span></div>
          <div class="legend-row"><kbd>E</kbd>/<kbd>Q</kbd><span>Accel Forward / Back (Z)</span></div>
        </div>
        <div class="legend-section">
          <div class="legend-subtitle">ROTATION (ATTITUDE HOLD)</div>
          <div class="legend-row"><kbd>I</kbd>/<kbd>K</kbd><span>Pitch Up / Down</span></div>
          <div class="legend-row"><kbd>J</kbd>/<kbd>L</kbd><span>Yaw Left / Right</span></div>
          <div class="legend-row"><kbd>U</kbd>/<kbd>O</kbd><span>Roll CCW / CW</span></div>
        </div>
        <div class="legend-section">
          <div class="legend-subtitle">UTILITY</div>
          <div class="legend-row"><kbd>Shift</kbd><span>Precision Thrust (25%)</span></div>
          <div class="legend-row"><kbd>R</kbd><span>Reset Approach (100 m)</span></div>
          <div class="legend-row"><kbd>H</kbd><span>Toggle Keybind Legend</span></div>
        </div>
      </div>
    `;

    this.statusBadgeEl = container.querySelector('[data-el="status"]')!;
    this.precisionBadgeEl = container.querySelector('[data-el="precision"]')!;
    this.rangeEl = container.querySelector('[data-el="range"]')!;
    this.offsetEl = container.querySelector('[data-el="offset"]')!;
    this.closingEl = container.querySelector('[data-el="closing"]')!;
    this.lateralVelEl = container.querySelector('[data-el="lateralVel"]')!;
    this.attitudeEl = container.querySelector('[data-el="attitude"]')!;
    this.angRateEl = container.querySelector('[data-el="angRate"]')!;
    this.legendEl = container.querySelector('[data-el="legend"]')!;
    this.toggleLegendBtn = container.querySelector('[data-el="legendBtn"]')!;

    const resetBtn = container.querySelector('[data-el="resetBtn"]') as HTMLButtonElement;
    resetBtn.addEventListener('click', () => {
      resetBtn.blur();
      callbacks.onReset();
    });

    this.toggleLegendBtn.addEventListener('click', () => {
      this.toggleLegendBtn.blur();
      this.toggleLegend();
    });
  }

  public toggleLegend(): void {
    this.legendVisible = !this.legendVisible;
    this.legendEl.hidden = !this.legendVisible;
    this.toggleLegendBtn.textContent = this.legendVisible
      ? 'Hide Keybinds (H)'
      : 'Show Keybinds (H)';
  }

  public update(t: TelemetryData): void {
    this.rangeEl.textContent = `${t.range.toFixed(1)} m`;
    this.offsetEl.textContent = `${this.signed(t.lateralOffsetX, 2)} / ${this.signed(t.lateralOffsetY, 2)} m`;
    this.closingEl.textContent = `${this.signed(t.closingRate, 2)} m/s`;
    this.lateralVelEl.textContent = `${this.signed(t.lateralVelocityX, 2)} / ${this.signed(t.lateralVelocityY, 2)} m/s`;
    this.attitudeEl.textContent = `${this.signed(t.pitchDeg, 1)}° / ${this.signed(t.yawDeg, 1)}° / ${this.signed(t.rollDeg, 1)}°`;
    this.angRateEl.textContent = `${this.signed(t.pitchRateDeg, 1)} / ${this.signed(t.yawRateDeg, 1)} / ${this.signed(t.rollRateDeg, 1)} °/s`;

    this.precisionBadgeEl.hidden = !t.precisionMode;

    this.statusBadgeEl.textContent = t.status;
    this.statusBadgeEl.dataset.status = t.status;
  }

  private signed(value: number, decimals: number): string {
    const clean = Math.abs(value) < Math.pow(10, -(decimals + 1)) ? 0 : value;
    const prefix = clean >= 0 ? '+' : '';
    return `${prefix}${clean.toFixed(decimals)}`;
  }
}
