/**
 * Renders the Soyuz Vzor periscope optical overlay: a circular vignette bezel
 * paired with a centered SVG reticle featuring alignment rings, crosshairs,
 * graduation ticks, and a 12 o'clock roll marker.
 */
export class VzorOverlay {
  constructor(container: HTMLElement) {
    container.innerHTML = `
      <div class="vzor-vignette" aria-hidden="true"></div>
      <svg class="vzor-reticle" viewBox="-200 -200 400 400" aria-hidden="true">
        <defs>
          <filter id="vzor-shadow" x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="0" stdDeviation="1.4" flood-color="#04100a" flood-opacity="0.9" />
          </filter>
        </defs>
        <g filter="url(#vzor-shadow)" stroke="#a8f0c6" fill="none" stroke-linecap="round">
          <!-- Outer periscope ring & capture circles -->
          <circle cx="0" cy="0" r="176" stroke-width="1.3" stroke-opacity="0.45" />
          <circle cx="0" cy="0" r="108" stroke-width="1.1" stroke-opacity="0.55" stroke-dasharray="6 5" />
          <circle cx="0" cy="0" r="36" stroke-width="1.2" stroke-opacity="0.7" />
          <circle cx="0" cy="0" r="2.2" fill="#a8f0c6" fill-opacity="0.75" stroke="none" />

          <!-- Open-gap main crosshairs -->
          <line x1="-176" y1="0" x2="-16" y2="0" stroke-width="1.2" stroke-opacity="0.65" />
          <line x1="16" y1="0" x2="176" y2="0" stroke-width="1.2" stroke-opacity="0.65" />
          <line x1="0" y1="-176" x2="0" y2="-16" stroke-width="1.2" stroke-opacity="0.65" />
          <line x1="0" y1="16" x2="0" y2="176" stroke-width="1.2" stroke-opacity="0.65" />

          <!-- Graduation ticks along horizontal and vertical axes -->
          ${this.buildAxisTicks()}

          <!-- Radial roll ticks every 30 degrees -->
          ${this.buildRollTicks()}

          <!-- Prominent 12 o'clock roll alignment index triangle -->
          <polygon points="0,-174 -6,-162 6,-162" fill="#a8f0c6" fill-opacity="0.78" stroke="none" />
        </g>
      </svg>
    `;
  }

  private buildAxisTicks(): string {
    const offsets = [-144, -108, -72, -36, 36, 72, 108, 144];
    const parts: string[] = [];

    for (const d of offsets) {
      const len = Math.abs(d) % 72 === 0 ? 7 : 4.5;
      parts.push(`<line x1="${d}" y1="${-len}" x2="${d}" y2="${len}" stroke-width="1.1" stroke-opacity="0.6" />`);
      parts.push(`<line x1="${-len}" y1="${d}" x2="${len}" y2="${d}" stroke-width="1.1" stroke-opacity="0.6" />`);
    }

    return parts.join('');
  }

  private buildRollTicks(): string {
    const parts: string[] = [];
    for (let deg = 0; deg < 360; deg += 30) {
      if (deg % 90 === 0) continue;
      const rad = (deg * Math.PI) / 180;
      const rIn = 166;
      const rOut = 176;
      const x1 = (Math.sin(rad) * rIn).toFixed(2);
      const y1 = (-Math.cos(rad) * rIn).toFixed(2);
      const x2 = (Math.sin(rad) * rOut).toFixed(2);
      const y2 = (-Math.cos(rad) * rOut).toFixed(2);
      parts.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke-width="1.1" stroke-opacity="0.5" />`);
    }
    return parts.join('');
  }
}
