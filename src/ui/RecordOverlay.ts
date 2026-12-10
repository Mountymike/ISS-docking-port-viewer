import {
  computeMaxAllowedSpeedMps,
  type FlightEvaluation,
  type FlightRecording,
  type FlightSample,
} from '../recording/FlightRecorder';

export type ReplayCameraMode = 'chase' | 'port' | 'orbit' | 'periscope';

export interface RecordOverlayCallbacks {
  onOpen?: () => void;
  onToggleRecord: (meta: { blockNr: string; callsign: string }) => void;
  onEnterReplay: (cameraMode: ReplayCameraMode, showPath: boolean, showCones: boolean) => void;
  onExitReplay: () => void;
  onReplayControl: (action: {
    playing?: boolean;
    timeSec?: number;
    speed?: number;
    cameraMode?: ReplayCameraMode;
    showPath?: boolean;
    showCones?: boolean;
  }) => void;
  onExportCsv: () => void;
  onExportJson: () => void;
}

const RECORDER_META_STORAGE_KEY = 'iss-docking-recorder-meta';
const SPEED_STEPS = [0.5, 1, 2, 4, 8] as const;

function formatTime(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Manages the top-right REC & LOG ▾ buttons on the periscope, the post-flight
 * evaluation / replay / export submenu card, and the floating replay playback bar.
 */
export class RecordOverlay {
  private readonly callbacks: RecordOverlayCallbacks;
  private readonly recBtn: HTMLButtonElement;
  private readonly recLabelEl: HTMLElement;
  private readonly menuBtn: HTMLButtonElement;
  private readonly wrapEl: HTMLElement;
  private readonly blockSelectEl: HTMLSelectElement;
  private readonly callsignInputEl: HTMLInputElement;
  private readonly sheetToggleBtn: HTMLButtonElement;
  private readonly statusTextEl: HTMLElement;
  private readonly evalSectionEl: HTMLElement;
  private readonly replaySectionEl: HTMLElement;
  private readonly gradePillEl: HTMLElement;
  private readonly evalGridEl: HTMLElement;
  private readonly camSelectEl: HTMLSelectElement;
  private readonly showPathCheckEl: HTMLInputElement;
  private readonly showConesCheckEl: HTMLInputElement;

  private readonly replayDockEl: HTMLElement;
  private readonly replayHudPanelEl: HTMLElement;
  private readonly replayPlayBtn: HTMLButtonElement;
  private readonly replayScrubEl: HTMLInputElement;
  private readonly replayTimeEl: HTMLElement;
  private readonly replaySpeedBtn: HTMLButtonElement;
  private readonly replayCamEl: HTMLSelectElement;
  private readonly replayConesBtn: HTMLButtonElement;
  private readonly replayHudBtn: HTMLButtonElement;

  private readonly statDstEl: HTMLElement;
  private readonly statCorridorEl: HTMLElement;
  private readonly statTofsEl: HTMLElement;
  private readonly statCvelEl: HTMLElement;
  private readonly statMaxEl: HTMLElement;
  private readonly statTvelEl: HTMLElement;
  private readonly statLatVelEl: HTMLElement;
  private readonly graphScaleEl: HTMLElement;
  private readonly graphSvgEl: SVGSVGElement;
  private readonly graphStaticEl: SVGGElement;
  private readonly playheadLineEl: SVGLineElement;
  private readonly pillEls = new Map<string, HTMLElement>();

  private open = false;
  private isScrubbing = false;
  private isGraphDragging = false;
  private currentSpeed = 1;
  private currentDuration = 0;
  private hudVisible = true;
  private conesVisible = true;

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (this.open && event.code === 'Escape') {
      this.setOpen(false);
    }
  };

  constructor(host: HTMLElement, callbacks: RecordOverlayCallbacks) {
    this.callbacks = callbacks;

    const saved = this.loadSavedMeta();

    const layer = document.createElement('div');
    layer.className = 'record-layer';
    layer.innerHTML = `
      <div class="record-corner-controls">
        <button type="button" class="checklist-tab record-rec-btn" data-el="rec-btn" title="Start or stop flight telemetry recording">
          <span class="rec-dot" aria-hidden="true"></span>
          <span data-el="rec-label">REC</span>
        </button>
        <button type="button" class="checklist-tab record-menu-btn" data-el="rec-menu-btn" aria-expanded="false" title="Open flight logger, evaluation &amp; replay menu (Esc closes)">
          LOG ▾
        </button>
      </div>

      <div class="checklist-wrap record-wrap" hidden>
        <article class="checklist-sheet record-sheet" role="dialog" aria-label="Flight Recorder and Post-Flight Evaluation">
          <button type="button" class="cl-close record-close" aria-label="Close record menu">✕</button>
          <header class="cl-header settings-header">
            <div class="cl-header-top"><span>FLIGHT LOGGER</span><span>CH. 4 EVALUATION</span></div>
            <h2 class="cl-title">Telemetry &amp; 3D Replay</h2>
            <div class="cl-subtitle">IRS APPROACH RECORDER · EXTERNAL PLAYBACK</div>
          </header>

          <div class="record-body">
            <section class="settings-section">
              <h3 class="cl-section-title">FLIGHT LOGGER SETUP</h3>
              <div class="record-meta-grid">
                <label class="settings-field">
                  <span>Block</span>
                  <select data-el="rec-block">
                    <option value="FT1">FT1</option>
                    <option value="FT2">FT2</option>
                    <option value="FT3">FT3</option>
                    <option value="FT4">FT4</option>
                    <option value="FT5">FT5</option>
                    <option value="FT6">FT6</option>
                    <option value="FT7">FT7</option>
                    <option value="FT8">FT8</option>
                  </select>
                </label>
                <label class="settings-field">
                  <span>Callsign</span>
                  <input type="text" data-el="rec-callsign" maxlength="32" placeholder="LastName_FirstName" />
                </label>
              </div>
              <div class="record-control-row">
                <button type="button" class="record-primary-btn" data-el="rec-sheet-toggle">Start Recording</button>
                <span class="record-status-pill" data-el="rec-status-pill">IDLE</span>
              </div>
            </section>

            <section class="settings-section record-post-section" data-el="rec-eval-sec" hidden>
              <div class="record-eval-header">
                <h3 class="cl-section-title">POST-FLIGHT EVALUATION</h3>
                <span class="record-score-badge" data-el="rec-grade-pill">0 / 100</span>
              </div>
              <div class="record-eval-grid" data-el="rec-eval-grid"></div>
            </section>

            <section class="settings-section record-post-section" data-el="rec-replay-sec" hidden>
              <h3 class="cl-section-title">EXTERNAL REPLAY &amp; EXPORT</h3>
              <div class="record-replay-options">
                <label class="settings-field">
                  <span>Camera view</span>
                  <select data-el="rec-cam-select">
                    <option value="chase">Chase (3rd Person)</option>
                    <option value="port">ISS Port Cam</option>
                    <option value="orbit">Free Orbit (Drag / Zoom)</option>
                    <option value="periscope">Periscope (1st Person)</option>
                  </select>
                </label>
                <label class="settings-check">
                  <input type="checkbox" data-el="rec-show-path" checked />
                  <span>Show 3D flight path</span>
                </label>
                <label class="settings-check">
                  <input type="checkbox" data-el="rec-show-cones" checked />
                  <span>Show alignment cones</span>
                </label>
              </div>
              <div class="settings-actions record-actions">
                <button type="button" data-action="watch-replay">Watch Replay</button>
                <button type="button" data-action="export-csv">Export CSV</button>
                <button type="button" data-action="export-json">Export JSON</button>
              </div>
            </section>
          </div>
        </article>
      </div>

      <div class="replay-dock" data-el="replay-dock" hidden>
        <section class="replay-telemetry-panel" data-el="replay-hud-panel" aria-label="Replay Telemetry and Inputs">
          <div class="replay-stats-row">
            <div class="replay-stat-card">
              <div class="replay-stat-label">
                <span>DIST</span>
                <span class="replay-badge ok" data-el="rep-corridor">IN CORRIDOR</span>
              </div>
              <div class="replay-stat-value" data-el="rep-dst">-- m</div>
              <div class="replay-stat-sub" data-el="rep-tofs">TOFS --</div>
            </div>
            <div class="replay-stat-card">
              <div class="replay-stat-label">
                <span>CLOSING SPD</span>
              </div>
              <div class="replay-stat-value" data-el="rep-cvel">-- m/s</div>
              <div class="replay-stat-sub" data-el="rep-max">MAX -- m/s</div>
            </div>
            <div class="replay-stat-card">
              <div class="replay-stat-label">
                <span>TRANS SPD</span>
              </div>
              <div class="replay-stat-value" data-el="rep-tvel">-- m/s</div>
              <div class="replay-stat-sub" data-el="rep-lat-v">H -- · V --</div>
            </div>
          </div>

          <div class="replay-inputs-row">
            <div class="replay-input-group">
              <span class="replay-input-group-label">THC</span>
              <span class="replay-key-pill" data-pill="tx-neg">←</span>
              <span class="replay-key-pill" data-pill="tx-pos">→</span>
              <span class="replay-key-pill" data-pill="ty-pos">↑</span>
              <span class="replay-key-pill" data-pill="ty-neg">↓</span>
              <span class="replay-key-pill" data-pill="tz-pos">FWD</span>
              <span class="replay-key-pill" data-pill="tz-neg">BWD</span>
            </div>
            <div class="replay-input-group">
              <span class="replay-input-group-label">RHC</span>
              <span class="replay-key-pill" data-pill="p-pos">P↑</span>
              <span class="replay-key-pill" data-pill="p-neg">P↓</span>
              <span class="replay-key-pill" data-pill="y-pos">Y←</span>
              <span class="replay-key-pill" data-pill="y-neg">Y→</span>
              <span class="replay-key-pill" data-pill="r-pos">R↺</span>
              <span class="replay-key-pill" data-pill="r-neg">R↻</span>
              <span class="replay-key-pill" data-pill="prec">PREC</span>
            </div>
          </div>

          <div class="replay-graph-wrap">
            <div class="replay-graph-legend">
              <div class="replay-graph-legend-items">
                <span style="color:#ff6b6b">--- Max Spd</span>
                <span style="color:#ffd166">— CVEL</span>
                <span style="color:#56ccf2">— Trans</span>
                <span style="color:#4be37a">— Dist</span>
              </div>
              <span data-el="rep-graph-scale">SPD 0–1.0 m/s · DST 0–100 m</span>
            </div>
            <svg class="replay-graph-svg" data-el="rep-graph-svg" viewBox="0 0 500 82" preserveAspectRatio="none">
              <g data-el="rep-graph-static"></g>
              <line data-el="rep-graph-playhead" x1="0" y1="0" x2="0" y2="82" stroke="#ffffff" stroke-width="1.5" stroke-opacity="0.9" />
            </svg>
          </div>
        </section>

        <div class="replay-bar" data-el="replay-bar">
          <button type="button" class="replay-btn" data-el="replay-play" title="Play or Pause replay">❚❚</button>
          <input type="range" class="replay-scrub" data-el="replay-scrub" min="0" max="1" step="0.05" value="0" aria-label="Replay timeline" />
          <span class="replay-time" data-el="replay-time">00:00 / 00:00</span>
          <button type="button" class="replay-btn" data-el="replay-speed" title="Playback speed">1×</button>
          <select class="replay-cam" data-el="replay-cam" aria-label="Replay camera angle">
            <option value="chase">Chase</option>
            <option value="port">Port Cam</option>
            <option value="orbit">Free Orbit</option>
            <option value="periscope">Periscope</option>
          </select>
          <button type="button" class="replay-btn active" data-el="replay-cones" title="Toggle 3D docking alignment cones">Cones</button>
          <button type="button" class="replay-btn active" data-el="replay-hud-btn" title="Toggle replay telemetry HUD and graph">HUD</button>
          <button type="button" class="replay-btn" data-el="replay-menu" title="Open flight evaluation &amp; export options">Menu</button>
          <button type="button" class="replay-btn is-exit" data-el="replay-exit" title="Exit replay and return to live flight">Exit</button>
        </div>
      </div>
    `;
    host.appendChild(layer);

    this.recBtn = layer.querySelector<HTMLButtonElement>('[data-el="rec-btn"]')!;
    this.recLabelEl = layer.querySelector('[data-el="rec-label"]')!;
    this.menuBtn = layer.querySelector<HTMLButtonElement>('[data-el="rec-menu-btn"]')!;
    this.wrapEl = layer.querySelector('.record-wrap')!;
    this.blockSelectEl = layer.querySelector<HTMLSelectElement>('[data-el="rec-block"]')!;
    this.callsignInputEl = layer.querySelector<HTMLInputElement>('[data-el="rec-callsign"]')!;
    this.sheetToggleBtn = layer.querySelector<HTMLButtonElement>('[data-el="rec-sheet-toggle"]')!;
    this.statusTextEl = layer.querySelector('[data-el="rec-status-pill"]')!;
    this.evalSectionEl = layer.querySelector('[data-el="rec-eval-sec"]')!;
    this.replaySectionEl = layer.querySelector('[data-el="rec-replay-sec"]')!;
    this.gradePillEl = layer.querySelector('[data-el="rec-grade-pill"]')!;
    this.evalGridEl = layer.querySelector('[data-el="rec-eval-grid"]')!;
    this.camSelectEl = layer.querySelector<HTMLSelectElement>('[data-el="rec-cam-select"]')!;
    this.showPathCheckEl = layer.querySelector<HTMLInputElement>('[data-el="rec-show-path"]')!;
    this.showConesCheckEl = layer.querySelector<HTMLInputElement>('[data-el="rec-show-cones"]')!;

    this.replayDockEl = layer.querySelector('[data-el="replay-dock"]')!;
    this.replayHudPanelEl = layer.querySelector('[data-el="replay-hud-panel"]')!;
    this.replayPlayBtn = layer.querySelector<HTMLButtonElement>('[data-el="replay-play"]')!;
    this.replayScrubEl = layer.querySelector<HTMLInputElement>('[data-el="replay-scrub"]')!;
    this.replayTimeEl = layer.querySelector('[data-el="replay-time"]')!;
    this.replaySpeedBtn = layer.querySelector<HTMLButtonElement>('[data-el="replay-speed"]')!;
    this.replayCamEl = layer.querySelector<HTMLSelectElement>('[data-el="replay-cam"]')!;
    this.replayConesBtn = layer.querySelector<HTMLButtonElement>('[data-el="replay-cones"]')!;
    this.replayHudBtn = layer.querySelector<HTMLButtonElement>('[data-el="replay-hud-btn"]')!;

    this.statDstEl = layer.querySelector('[data-el="rep-dst"]')!;
    this.statCorridorEl = layer.querySelector('[data-el="rep-corridor"]')!;
    this.statTofsEl = layer.querySelector('[data-el="rep-tofs"]')!;
    this.statCvelEl = layer.querySelector('[data-el="rep-cvel"]')!;
    this.statMaxEl = layer.querySelector('[data-el="rep-max"]')!;
    this.statTvelEl = layer.querySelector('[data-el="rep-tvel"]')!;
    this.statLatVelEl = layer.querySelector('[data-el="rep-lat-v"]')!;
    this.graphScaleEl = layer.querySelector('[data-el="rep-graph-scale"]')!;
    this.graphSvgEl = layer.querySelector<SVGSVGElement>('[data-el="rep-graph-svg"]')!;
    this.graphStaticEl = layer.querySelector<SVGGElement>('[data-el="rep-graph-static"]')!;
    this.playheadLineEl = layer.querySelector<SVGLineElement>('[data-el="rep-graph-playhead"]')!;

    layer.querySelectorAll<HTMLElement>('[data-pill]').forEach((el) => {
      const key = el.dataset.pill;
      if (key) {
        this.pillEls.set(key, el);
      }
    });

    this.blockSelectEl.value = saved.blockNr;
    this.callsignInputEl.value = saved.callsign;

    const persistMeta = (): void => this.saveMeta();
    this.blockSelectEl.addEventListener('change', persistMeta);
    this.callsignInputEl.addEventListener('change', persistMeta);

    const triggerRecordToggle = (): void => {
      this.saveMeta();
      this.callbacks.onToggleRecord({
        blockNr: this.blockSelectEl.value,
        callsign: this.callsignInputEl.value.trim() || 'Pilot',
      });
    };

    this.recBtn.addEventListener('click', () => {
      triggerRecordToggle();
      this.recBtn.blur();
    });

    this.menuBtn.addEventListener('click', () => {
      this.setOpen(!this.open);
      this.menuBtn.blur();
    });

    this.sheetToggleBtn.addEventListener('click', triggerRecordToggle);
    layer.querySelector('.record-close')!.addEventListener('click', () => this.setOpen(false));

    layer.querySelector('[data-action="watch-replay"]')!.addEventListener('click', () => {
      this.conesVisible = this.showConesCheckEl.checked;
      this.replayConesBtn.classList.toggle('active', this.conesVisible);
      this.callbacks.onEnterReplay(
        this.camSelectEl.value as ReplayCameraMode,
        this.showPathCheckEl.checked,
        this.showConesCheckEl.checked
      );
    });
    layer.querySelector('[data-action="export-csv"]')!.addEventListener('click', () => {
      this.callbacks.onExportCsv();
    });
    layer.querySelector('[data-action="export-json"]')!.addEventListener('click', () => {
      this.callbacks.onExportJson();
    });

    this.camSelectEl.addEventListener('change', () => {
      const mode = this.camSelectEl.value as ReplayCameraMode;
      this.replayCamEl.value = mode;
      this.callbacks.onReplayControl({ cameraMode: mode });
    });

    this.showPathCheckEl.addEventListener('change', () => {
      this.callbacks.onReplayControl({ showPath: this.showPathCheckEl.checked });
    });

    const syncCones = (visible: boolean): void => {
      this.conesVisible = visible;
      this.showConesCheckEl.checked = visible;
      this.replayConesBtn.classList.toggle('active', visible);
      this.callbacks.onReplayControl({ showCones: visible });
    };

    this.showConesCheckEl.addEventListener('change', () => {
      syncCones(this.showConesCheckEl.checked);
    });

    this.replayConesBtn.addEventListener('click', () => {
      syncCones(!this.conesVisible);
      this.replayConesBtn.blur();
    });

    this.replayHudBtn.addEventListener('click', () => {
      this.hudVisible = !this.hudVisible;
      this.replayHudPanelEl.hidden = !this.hudVisible;
      this.replayHudBtn.classList.toggle('active', this.hudVisible);
      this.replayHudBtn.blur();
    });

    const scrubGraphFromClientX = (clientX: number): void => {
      if (this.currentDuration <= 0) return;
      const rect = this.graphSvgEl.getBoundingClientRect();
      if (rect.width <= 0) return;
      const frac = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const t = frac * this.currentDuration;
      this.replayTimeEl.textContent = `${formatTime(t)} / ${formatTime(this.currentDuration)}`;
      this.callbacks.onReplayControl({ timeSec: t });
    };

    this.graphSvgEl.addEventListener('pointerdown', (e) => {
      this.isGraphDragging = true;
      this.graphSvgEl.setPointerCapture(e.pointerId);
      scrubGraphFromClientX(e.clientX);
    });
    this.graphSvgEl.addEventListener('pointermove', (e) => {
      if (this.isGraphDragging) {
        scrubGraphFromClientX(e.clientX);
      }
    });
    const endGraphDrag = (e: PointerEvent): void => {
      if (this.isGraphDragging) {
        this.isGraphDragging = false;
        if (this.graphSvgEl.hasPointerCapture(e.pointerId)) {
          this.graphSvgEl.releasePointerCapture(e.pointerId);
        }
      }
    };
    this.graphSvgEl.addEventListener('pointerup', endGraphDrag);
    this.graphSvgEl.addEventListener('pointercancel', endGraphDrag);

    this.replayPlayBtn.addEventListener('click', () => {
      const currentlyPlaying = this.replayPlayBtn.dataset.playing === 'true';
      this.callbacks.onReplayControl({ playing: !currentlyPlaying });
      this.replayPlayBtn.blur();
    });

    this.replayScrubEl.addEventListener('pointerdown', () => {
      this.isScrubbing = true;
    });
    this.replayScrubEl.addEventListener('input', () => {
      const t = Number(this.replayScrubEl.value);
      this.replayTimeEl.textContent = `${formatTime(t)} / ${formatTime(this.currentDuration)}`;
      this.callbacks.onReplayControl({ timeSec: t });
    });
    const finishScrub = (): void => {
      this.isScrubbing = false;
    };
    this.replayScrubEl.addEventListener('pointerup', finishScrub);
    this.replayScrubEl.addEventListener('change', finishScrub);

    this.replaySpeedBtn.addEventListener('click', () => {
      const idx = SPEED_STEPS.indexOf(this.currentSpeed as (typeof SPEED_STEPS)[number]);
      const next = SPEED_STEPS[(idx + 1) % SPEED_STEPS.length];
      this.callbacks.onReplayControl({ speed: next });
      this.replaySpeedBtn.blur();
    });

    this.replayCamEl.addEventListener('change', () => {
      const mode = this.replayCamEl.value as ReplayCameraMode;
      this.camSelectEl.value = mode;
      this.callbacks.onReplayControl({ cameraMode: mode });
      this.replayCamEl.blur();
    });

    layer.querySelector('[data-el="replay-menu"]')!.addEventListener('click', () => {
      this.setOpen(true);
    });

    layer.querySelector('[data-el="replay-exit"]')!.addEventListener('click', () => {
      this.callbacks.onExitReplay();
    });

    window.addEventListener('keydown', this.handleKeyDown);
  }

  public setOpen(open: boolean): void {
    this.open = open;
    this.wrapEl.hidden = !open;
    this.menuBtn.classList.toggle('is-open', open);
    this.menuBtn.setAttribute('aria-expanded', String(open));
    if (open) {
      this.callbacks.onOpen?.();
    }
  }

  public setRecordingState(recording: boolean, elapsedSec: number, sampleCount: number): void {
    this.recBtn.classList.toggle('is-recording', recording);
    this.recLabelEl.textContent = recording ? `REC ${formatTime(elapsedSec)}` : 'REC';
    this.sheetToggleBtn.textContent = recording ? 'Stop Recording' : 'Start Recording';
    this.sheetToggleBtn.classList.toggle('is-recording', recording);
    this.blockSelectEl.disabled = recording;
    this.callsignInputEl.disabled = recording;

    if (recording) {
      this.statusTextEl.textContent = `REC · ${formatTime(elapsedSec)} (${sampleCount} pts)`;
      this.statusTextEl.className = 'record-status-pill is-rec';
    }
  }

  public setCompletedRecording(recording: FlightRecording | null): void {
    if (!recording) {
      this.evalSectionEl.hidden = true;
      this.replaySectionEl.hidden = true;
      this.statusTextEl.textContent = 'IDLE';
      this.statusTextEl.className = 'record-status-pill';
      return;
    }

    const ev = recording.evaluation;
    this.statusTextEl.textContent = ev.crashed
      ? `SAVED · CRASHED (${recording.samples.length} pts)`
      : ev.docked
        ? `SAVED · DOCKED (${recording.samples.length} pts)`
        : `SAVED · ${formatTime(ev.durationSec)} (${recording.samples.length} pts)`;
    this.statusTextEl.className = `record-status-pill ${ev.crashed ? 'is-crash' : ev.docked ? 'is-ok' : ''}`;

    const gradeClass =
      ev.grade === 'EXCELLENT'
        ? 'excellent'
        : ev.grade === 'PASS'
          ? 'pass'
          : 'needs-work';
    this.gradePillEl.textContent = `${ev.score}/100 · ${ev.grade}`;
    this.gradePillEl.className = `record-score-badge ${gradeClass}`;

    this.evalGridEl.innerHTML = this.renderEvalItems(recording, ev);
    this.evalSectionEl.hidden = false;
    this.replaySectionEl.hidden = recording.samples.length === 0;
  }

  public setReplayState(
    active: boolean,
    playing: boolean,
    currentTime: number,
    duration: number,
    speed: number,
    cameraMode: ReplayCameraMode,
    showCones?: boolean
  ): void {
    this.replayDockEl.hidden = !active;
    if (showCones !== undefined) {
      this.conesVisible = showCones;
      this.showConesCheckEl.checked = showCones;
      this.replayConesBtn.classList.toggle('active', showCones);
    }
    if (!active) {
      return;
    }

    this.currentSpeed = speed;
    this.currentDuration = duration;

    this.replayPlayBtn.dataset.playing = String(playing);
    this.replayPlayBtn.textContent = playing ? '❚❚' : '▶';
    this.replaySpeedBtn.textContent = `${speed}×`;
    if (this.replayCamEl.value !== cameraMode) {
      this.replayCamEl.value = cameraMode;
    }
    if (this.camSelectEl.value !== cameraMode) {
      this.camSelectEl.value = cameraMode;
    }

    this.replayScrubEl.max = Math.max(0.1, duration).toFixed(2);
    if (!this.isScrubbing) {
      this.replayScrubEl.value = currentTime.toFixed(2);
    }
    this.replayTimeEl.textContent = `${formatTime(currentTime)} / ${formatTime(duration)}`;
  }

  /**
   * Pre-renders static speed, distance, max-allowed-speed, and pilot input curves for a flight recording.
   */
  public setReplayRecording(recording: FlightRecording | null): void {
    if (!recording || recording.samples.length === 0) {
      this.graphStaticEl.innerHTML = '';
      this.playheadLineEl.setAttribute('x1', '0');
      this.playheadLineEl.setAttribute('x2', '0');
      this.graphScaleEl.textContent = 'NO TELEMETRY';
      return;
    }

    const samples = recording.samples;
    const width = 500;
    const plotTop = 4;
    const plotBottom = 70;
    const plotH = plotBottom - plotTop;
    const duration = Math.max(0.1, samples[samples.length - 1].t);

    let maxDst = 10;
    let maxSpd = 0.5;
    for (const s of samples) {
      if (s.dst > maxDst) maxDst = s.dst;
      const limit = computeMaxAllowedSpeedMps(s.dst);
      maxSpd = Math.max(maxSpd, Math.abs(s.cvel), s.tvel, limit);
    }
    maxDst = Math.ceil(maxDst / 10) * 10;
    maxSpd = Math.ceil(maxSpd * 5) / 5;
    this.graphScaleEl.textContent = `SPD 0–${maxSpd.toFixed(1)} m/s · DST 0–${maxDst.toFixed(0)} m`;

    const toX = (t: number) => ((t / duration) * width).toFixed(1);
    const toSpdY = (v: number) =>
      (plotBottom - Math.max(0, Math.min(1, v / maxSpd)) * plotH).toFixed(1);
    const toDstY = (d: number) =>
      (plotBottom - Math.max(0, Math.min(1, d / maxDst)) * plotH).toFixed(1);

    const maxPts: string[] = [];
    const cvelPts: string[] = [];
    const tvelPts: string[] = [];
    const dstPts: string[] = [];
    const inputTicks: string[] = [];

    for (const s of samples) {
      const x = toX(s.t);
      maxPts.push(`${x},${toSpdY(computeMaxAllowedSpeedMps(s.dst))}`);
      cvelPts.push(`${x},${toSpdY(Math.abs(s.cvel))}`);
      tvelPts.push(`${x},${toSpdY(s.tvel)}`);
      dstPts.push(`${x},${toDstY(s.dst)}`);

      const inp = s.inputs;
      const hasThc = inp ? inp.tx !== 0 || inp.ty !== 0 || inp.tz !== 0 : s.isTranslating;
      const hasRhc = inp ? inp.pitch !== 0 || inp.yaw !== 0 || inp.roll !== 0 : s.isRotating;
      if (hasThc) {
        inputTicks.push(`<line x1="${x}" y1="73" x2="${x}" y2="77" stroke="#56ccf2" stroke-width="2" />`);
      }
      if (hasRhc) {
        inputTicks.push(`<line x1="${x}" y1="77" x2="${x}" y2="81" stroke="#ffd166" stroke-width="2" />`);
      }
    }

    const gridYs = [0.25, 0.5, 0.75].map((f) =>
      `<line x1="0" y1="${(plotTop + plotH * f).toFixed(1)}" x2="${width}" y2="${(plotTop + plotH * f).toFixed(1)}" stroke="rgba(255,255,255,0.07)" stroke-width="1" />`
    );

    this.graphStaticEl.innerHTML = [
      ...gridYs,
      `<polyline fill="none" stroke="#4be37a" stroke-opacity="0.6" stroke-width="1.3" points="${dstPts.join(' ')}" />`,
      `<polyline fill="none" stroke="#ff6b6b" stroke-opacity="0.85" stroke-width="1.3" stroke-dasharray="4 3" points="${maxPts.join(' ')}" />`,
      `<polyline fill="none" stroke="#56ccf2" stroke-opacity="0.9" stroke-width="1.5" points="${tvelPts.join(' ')}" />`,
      `<polyline fill="none" stroke="#ffd166" stroke-opacity="0.95" stroke-width="1.6" points="${cvelPts.join(' ')}" />`,
      ...inputTicks,
    ].join('');
  }

  /**
   * Updates live telemetry numbers, active THC/RHC/PREC input pills, and the SVG playhead position.
   */
  public updateReplayTelemetry(sample: FlightSample, timeSec: number, durationSec: number): void {
    const maxAllowed = computeMaxAllowedSpeedMps(sample.dst);
    const isOverspeed = Math.abs(sample.cvel) > maxAllowed;
    const insideCorridor = sample.tofs < 1.0 && sample.inCorridor;

    this.statDstEl.textContent = `${sample.dst.toFixed(1)} m`;
    this.statTofsEl.textContent = `TOFS ${sample.tofs.toFixed(2)}`;
    this.statCorridorEl.textContent = insideCorridor ? 'IN CORRIDOR' : 'OUTSIDE';
    this.statCorridorEl.className = `replay-badge ${insideCorridor ? 'ok' : 'warn'}`;

    this.statCvelEl.textContent = `${sample.cvel.toFixed(2)} m/s`;
    this.statMaxEl.textContent = `MAX ${maxAllowed.toFixed(2)} m/s${isOverspeed ? ' (!)' : ''}`;
    this.statMaxEl.classList.toggle('overspeed', isOverspeed);

    this.statTvelEl.textContent = `${sample.tvel.toFixed(3)} m/s`;
    this.statLatVelEl.textContent = `H ${sample.lateralVelocityX.toFixed(2)} · V ${sample.lateralVelocityY.toFixed(2)}`;

    const inp = sample.inputs;
    const setPill = (id: string, active: boolean, cls: string): void => {
      const el = this.pillEls.get(id);
      if (el) {
        el.classList.toggle(cls, active);
      }
    };
    setPill('tx-neg', Boolean(inp && inp.tx < 0), 'active-thc');
    setPill('tx-pos', Boolean(inp && inp.tx > 0), 'active-thc');
    setPill('ty-pos', Boolean(inp && inp.ty > 0), 'active-thc');
    setPill('ty-neg', Boolean(inp && inp.ty < 0), 'active-thc');
    setPill('tz-pos', Boolean(inp && inp.tz > 0), 'active-thc');
    setPill('tz-neg', Boolean(inp && inp.tz < 0), 'active-thc');

    setPill('p-pos', Boolean(inp && inp.pitch > 0), 'active-rhc');
    setPill('p-neg', Boolean(inp && inp.pitch < 0), 'active-rhc');
    setPill('y-pos', Boolean(inp && inp.yaw > 0), 'active-rhc');
    setPill('y-neg', Boolean(inp && inp.yaw < 0), 'active-rhc');
    setPill('r-pos', Boolean(inp && inp.roll > 0), 'active-rhc');
    setPill('r-neg', Boolean(inp && inp.roll < 0), 'active-rhc');
    setPill('prec', Boolean(inp?.precision), 'active-prec');

    const x = durationSec > 0 ? Math.max(0, Math.min(500, (timeSec / durationSec) * 500)) : 0;
    const xStr = x.toFixed(1);
    this.playheadLineEl.setAttribute('x1', xStr);
    this.playheadLineEl.setAttribute('x2', xStr);
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
  }

  private renderEvalItems(recording: FlightRecording, ev: FlightEvaluation): string {
    const attStr =
      ev.maxOffAxisUnder20Deg === null
        ? 'N/A (>20 m)'
        : `${ev.maxOffAxisUnder20Deg.toFixed(1)}° / ${(ev.maxRollUnder20Deg ?? 0).toFixed(1)}°`;
    const rateStr =
      ev.maxAngRateUnder20Deg === null ? 'N/A (>20 m)' : `${ev.maxAngRateUnder20Deg.toFixed(2)} °/s`;

    const outcomeLabel = ev.crashed
      ? `CRASH (${recording.meta.portLabel})`
      : ev.docked
        ? `DOCKED (${recording.meta.portLabel})`
        : `ENDED (${recording.meta.portLabel})`;

    const rows: Array<[string, string]> = [
      ['Outcome', outcomeLabel],
      ['Duration', `${ev.durationSec.toFixed(1)} s`],
      ['Fuel Used', `${ev.fuelUsedKg.toFixed(2)} kg`],
      ['Steering Inputs', `${ev.steeringInputCount} bursts (${ev.steeringActiveSec.toFixed(1)} s)`],
      ['Corridor', `${ev.corridorCompliancePct.toFixed(0)}% (max TOFS ${ev.maxTofs.toFixed(2)})`],
      ['Speed Compliance', `${ev.speedCompliancePct.toFixed(0)}% (final ${ev.finalCvelMps.toFixed(2)} m/s)`],
      ['Attitude (<20 m)', attStr],
      ['Ang. Rate (<20 m)', rateStr],
    ];

    return rows
      .map(
        ([k, v]) => `
        <div class="record-eval-cell">
          <span class="record-eval-k">${k}</span>
          <strong class="record-eval-v">${v}</strong>
        </div>`
      )
      .join('');
  }

  private loadSavedMeta(): { blockNr: string; callsign: string } {
    try {
      const raw = window.localStorage.getItem(RECORDER_META_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { blockNr?: unknown; callsign?: unknown };
        if (typeof parsed.blockNr === 'string' && typeof parsed.callsign === 'string') {
          return { blockNr: parsed.blockNr, callsign: parsed.callsign };
        }
      }
    } catch {
      // Ignore storage read errors
    }
    return { blockNr: 'FT1', callsign: 'Musterfrau_Martina' };
  }

  private saveMeta(): void {
    try {
      window.localStorage.setItem(
        RECORDER_META_STORAGE_KEY,
        JSON.stringify({
          blockNr: this.blockSelectEl.value,
          callsign: this.callsignInputEl.value,
        })
      );
    } catch {
      // Ignore storage write errors
    }
  }
}
