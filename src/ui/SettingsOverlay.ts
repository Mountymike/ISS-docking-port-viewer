import { isValidMultiplier, saveDefaultUserSettings, type UserSettings } from '../config/userSettings';
import {
  IRS_PRESET_SCENARIOS,
  type BuiltPresetScenario,
  type PresetScenarioBlock
} from '../scenario/PresetScenarios';
import {
  DEFAULT_SCENARIO_CONFIG,
  sanitizeScenarioConfig,
  type GeneratedScenario,
  type ScenarioGeneratorConfig,
  type ScenarioLightingSelection,
  type ScenarioOrbitSelection,
  type ScenarioSystemsMode
} from '../scenario/ScenarioGenerator';
import type { DockingPortDescriptor } from '../scene/ISSBuilder';

export interface SettingsOverlayCallbacks {
  onOpen?: () => void;
  onSaveForSession: (settings: UserSettings) => void;
  onSaveProfileSettings?: (settings: UserSettings) => void;
  onLaunchPresetScenario: (presetId: string) => BuiltPresetScenario;
  onGenerateScenario: (config: ScenarioGeneratorConfig) => GeneratedScenario;
  onResetStandardScenario: () => void;
}

type SettingsTab = 'config' | 'presets' | 'scenario';

const BLOCK_GROUP_LABELS: Record<PresetScenarioBlock, string> = {
  A: 'Block A — Basics & Fly-Around (A001–A004FT)',
  B: 'Block B — Instrument & Relocation (B001–B005FT)',
  C: 'Block C — Visual & ISS Pitch (C001–C006FT)',
};

export class SettingsOverlay {
  private readonly wrapper: HTMLElement;
  private readonly toggleBtn: HTMLButtonElement;
  private readonly wrapEl: HTMLElement;
  private readonly form: HTMLFormElement;
  private readonly scenarioForm: HTMLFormElement;
  private readonly statusEl: HTMLElement;
  private readonly presetSelectEl: HTMLSelectElement;
  private readonly presetCardEl: HTMLElement;
  private readonly presetStatusEl: HTMLElement;
  private readonly scenarioStatusEl: HTMLElement;
  private readonly briefTitleEl: HTMLElement;
  private readonly briefMetaEl: HTMLElement;
  private readonly tabButtons: HTMLButtonElement[];
  private readonly panelEls: HTMLElement[];
  private readonly headerTopLeftEl: HTMLElement;
  private readonly headerTopRightEl: HTMLElement;
  private readonly headerTitleEl: HTMLElement;
  private open = false;
  private activeTab: SettingsTab = 'config';

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (this.open && event.code === 'Escape') {
      this.setOpen(false);
    }
  };

  constructor(
    host: HTMLElement,
    initialSettings: UserSettings,
    dockingPorts: readonly DockingPortDescriptor[],
    private readonly callbacks: SettingsOverlayCallbacks
  ) {
    const portOptionsHtml = dockingPorts
      .map((port) => `<option value="port:${port.id}">Port ${port.id} — ${port.name}</option>`)
      .join('');

    const presetOptionsHtml = (['A', 'B', 'C'] as const)
      .map((block) => {
        const items = IRS_PRESET_SCENARIOS.filter((s) => s.block === block)
          .map(
            (s) =>
              `<option value="${s.id}">${s.section} ${s.code} — ${s.title}</option>`
          )
          .join('');
        return `<optgroup label="${BLOCK_GROUP_LABELS[block]}">${items}</optgroup>`;
      })
      .join('');

    this.wrapper = document.createElement('div');
    this.wrapper.className = 'settings-layer';
    this.wrapper.innerHTML = `
      <button type="button" class="checklist-tab settings-tab" aria-expanded="false" title="Open simulator settings & scenarios (Esc closes)">
        SETTINGS
      </button>
      <div class="checklist-wrap settings-wrap" hidden>
        <article class="checklist-sheet settings-sheet" role="dialog" aria-label="Simulator settings and scenarios">
          <button type="button" class="cl-close" aria-label="Close settings">✕</button>
          <header class="cl-header settings-header">
            <div class="cl-header-top">
              <span data-el="hdr-left">SOYUZ SYSTEMS</span>
              <span data-el="hdr-right">CONFIGURATION</span>
            </div>
            <h2 class="cl-title" data-el="hdr-title">Simulator Settings</h2>
            <div class="settings-tabs" role="tablist">
              <button type="button" role="tab" class="settings-tab-btn is-active" data-tab="config" aria-selected="true">
                SETTINGS
              </button>
              <button type="button" role="tab" class="settings-tab-btn" data-tab="presets" aria-selected="false">
                IRS SCENARIOS
              </button>
              <button type="button" role="tab" class="settings-tab-btn" data-tab="scenario" aria-selected="false">
                RANDOMIZER
              </button>
            </div>
          </header>

          <div class="settings-panel-body" data-panel="config">
            <form class="settings-form">
              <section class="settings-section">
                <h3 class="cl-section-title">FLIGHT OPTIONS</h3>
                <label class="settings-check">
                  <input type="checkbox" name="overrideChecklist">
                  <span>Override pre-flight checklist</span>
                </label>
                <p class="settings-note">Allows controls with incomplete KDS setup; fuel is still consumed from available tanks.</p>

                <label class="settings-check">
                  <input type="checkbox" name="blinkingPort">
                  <span>Blinking port</span>
                </label>
                <p class="settings-note">Flashes the selected docking port (via MFD TGT) in red on the ISS for training.</p>

                <label class="settings-field">
                  <span>Time warp</span>
                  <select name="timeWarp">
                    <option value="1">1× — Real time</option>
                    <option value="2">2×</option>
                    <option value="4">4×</option>
                  </select>
                </label>
              </section>

              <section class="settings-section">
                <h3 class="cl-section-title">FLIGHT FEEL MULTIPLIERS</h3>
                <p class="settings-note">Acceleration uses thrust ÷ inertia. Values range from 0.1× to 5×.</p>
                <div class="settings-multiplier-grid">
                  <label class="settings-field">
                    <span>Translation thrust</span>
                    <span class="settings-number"><input type="number" name="translationThrust" min="0.1" max="5" step="0.1" required>×</span>
                  </label>
                  <label class="settings-field">
                    <span>Translation inertia</span>
                    <span class="settings-number"><input type="number" name="translationInertia" min="0.1" max="5" step="0.1" required>×</span>
                  </label>
                  <label class="settings-field">
                    <span>Rotation thrust</span>
                    <span class="settings-number"><input type="number" name="rotationThrust" min="0.1" max="5" step="0.1" required>×</span>
                  </label>
                  <label class="settings-field">
                    <span>Rotation inertia</span>
                    <span class="settings-number"><input type="number" name="rotationInertia" min="0.1" max="5" step="0.1" required>×</span>
                  </label>
                </div>
              </section>

              <section class="settings-section">
                <h3 class="cl-section-title">INVERSION</h3>
                <div class="settings-check-grid">
                  <label class="settings-check">
                    <input type="checkbox" name="invertTranslation">
                    <span>Invert translation controls</span>
                  </label>
                  <label class="settings-check">
                    <input type="checkbox" name="invertRotation">
                    <span>Invert rotation controls</span>
                  </label>
                  <label class="settings-check">
                    <input type="checkbox" name="invertPeriscope">
                    <span>Invert periscope display</span>
                  </label>
                  <label class="settings-check">
                    <input type="checkbox" name="invertMfdTranslation">
                    <span>Invert MFD translation (+ cross)</span>
                  </label>
                  <label class="settings-check">
                    <input type="checkbox" name="invertMfdRotation">
                    <span>Invert MFD rotation (X cross)</span>
                  </label>
                </div>
                <p class="settings-note">MFD translation/rotation inversion flips the Docking MFD guidance crosses (+ / velocity arrow and X / roll) independently of the periscope. Periscope display inversion rotates the periscope view 180°.</p>
              </section>

              <div class="settings-actions">
                <button type="button" data-action="session">Save for session</button>
                <button type="button" data-action="default">Save to profile</button>
              </div>
              <p class="settings-status" data-el="settings-status" role="status" aria-live="polite"></p>
            </form>
          </div>

          <div class="settings-panel-body" data-panel="presets" hidden>
            <div class="settings-form preset-form">
              <section class="settings-section">
                <h3 class="cl-section-title">SELECT HANDBOOK SCENARIO (A001–C006FT)</h3>
                <label class="settings-field preset-select-field">
                  <span>Training Scenario</span>
                  <select data-el="preset-select">${presetOptionsHtml}</select>
                </label>
              </section>

              <section class="preset-card" data-el="preset-card"></section>

              <div class="settings-actions">
                <button type="button" class="primary" data-action="launch-preset">Launch Scenario</button>
                <button type="button" data-action="reset-preset">Reset Standard</button>
              </div>
              <p class="settings-status" data-el="preset-status" role="status" aria-live="polite"></p>
            </div>
          </div>

          <div class="settings-panel-body" data-panel="scenario" hidden>
            <form class="settings-form scenario-form">
              <section class="settings-section">
                <h3 class="cl-section-title">MISSION &amp; ORBITAL CONDITIONS</h3>
                <div class="scenario-select-grid">
                  <label class="settings-field">
                    <span>Target Port</span>
                    <select name="portTarget">
                      <option value="russian">Random Russian (3–6)</option>
                      <option value="all">Random Any ISS (1–8)</option>
                      ${portOptionsHtml}
                    </select>
                  </label>
                  <label class="settings-field">
                    <span>Lighting</span>
                    <select name="lightingMode">
                      <option value="random">Random (Day / Term / Night)</option>
                      <option value="day">Orbital Day</option>
                      <option value="terminator">Dawn / Dusk (Terminator)</option>
                      <option value="night">Orbital Night (Eclipse)</option>
                    </select>
                  </label>
                  <label class="settings-field">
                    <span>Orbit Position</span>
                    <select name="orbitPosition">
                      <option value="random">Random Orbit Position</option>
                      <option value="ascending-eq">Ascending Node (0° Eq)</option>
                      <option value="northern-apex">Northern Apex (51.6° N)</option>
                      <option value="descending-eq">Descending Node (0° Eq)</option>
                      <option value="southern-apex">Southern Apex (51.6° S)</option>
                    </select>
                  </label>
                  <label class="settings-field">
                    <span>Soyuz Systems</span>
                    <select name="systemsMode">
                      <option value="random">Random Mixed</option>
                      <option value="partial">Partial (Few Off)</option>
                      <option value="all-off">All Systems Off</option>
                      <option value="ready">Pre-Flight Ready</option>
                    </select>
                  </label>
                </div>
              </section>

              <section class="settings-section">
                <h3 class="cl-section-title">INITIAL STATE LIMITS</h3>
                <div class="settings-multiplier-grid">
                  <label class="settings-field">
                    <span>Min Dist</span>
                    <span class="settings-number"><input type="number" name="minDistanceM" min="10" max="400" step="5" required>m</span>
                  </label>
                  <label class="settings-field">
                    <span>Max Dist</span>
                    <span class="settings-number"><input type="number" name="maxDistanceM" min="10" max="500" step="5" required>m</span>
                  </label>
                  <label class="settings-field">
                    <span>Max Lateral</span>
                    <span class="settings-number"><input type="number" name="maxLateralOffsetM" min="0" max="150" step="1" required>m</span>
                  </label>
                  <label class="settings-field">
                    <span>Max Attitude</span>
                    <span class="settings-number"><input type="number" name="maxAttitudeOffsetDeg" min="0" max="60" step="1" required>°</span>
                  </label>
                  <label class="settings-field">
                    <span>Max Drift</span>
                    <span class="settings-number"><input type="number" name="maxLinearSpeedMps" min="0" max="2" step="0.05" required>m/s</span>
                  </label>
                  <label class="settings-field">
                    <span>Max Rot Rate</span>
                    <span class="settings-number"><input type="number" name="maxAngularSpeedDegps" min="0" max="5" step="0.1" required>°/s</span>
                  </label>
                </div>
                <label class="settings-check">
                  <input type="checkbox" name="autoSelectTarget">
                  <span>Pre-select mission port in KURS (TGT)</span>
                </label>
              </section>

              <section class="scenario-brief" aria-live="polite">
                <div class="scenario-brief-title" data-el="brief-title">Standard Training Start — Port 3 (Zvezda)</div>
                <div class="scenario-brief-meta" data-el="brief-meta">
                  DST 100.0 m · LAT 0.0 m · ATT 0.0° · DRIFT 0.00 m/s · Orbital Day
                </div>
              </section>

              <div class="settings-actions">
                <button type="button" class="primary" data-action="generate-scenario">Generate &amp; Launch</button>
                <button type="button" data-action="reset-scenario">Reset Standard</button>
              </div>
              <p class="settings-status" data-el="scenario-status" role="status" aria-live="polite"></p>
            </form>
          </div>
        </article>
      </div>
    `;
    host.appendChild(this.wrapper);

    this.toggleBtn = this.wrapper.querySelector<HTMLButtonElement>('.settings-tab')!;
    this.wrapEl = this.wrapper.querySelector<HTMLElement>('.settings-wrap')!;
    this.form = this.wrapper.querySelector<HTMLFormElement>('[data-panel="config"] .settings-form')!;
    this.scenarioForm = this.wrapper.querySelector<HTMLFormElement>('.scenario-form')!;
    this.statusEl = this.wrapper.querySelector<HTMLElement>('[data-el="settings-status"]')!;
    this.presetSelectEl = this.wrapper.querySelector<HTMLSelectElement>('[data-el="preset-select"]')!;
    this.presetCardEl = this.wrapper.querySelector<HTMLElement>('[data-el="preset-card"]')!;
    this.presetStatusEl = this.wrapper.querySelector<HTMLElement>('[data-el="preset-status"]')!;
    this.scenarioStatusEl = this.wrapper.querySelector<HTMLElement>('[data-el="scenario-status"]')!;
    this.briefTitleEl = this.wrapper.querySelector<HTMLElement>('[data-el="brief-title"]')!;
    this.briefMetaEl = this.wrapper.querySelector<HTMLElement>('[data-el="brief-meta"]')!;
    this.tabButtons = Array.from(this.wrapper.querySelectorAll<HTMLButtonElement>('.settings-tab-btn'));
    this.panelEls = Array.from(this.wrapper.querySelectorAll<HTMLElement>('.settings-panel-body'));
    this.headerTopLeftEl = this.wrapper.querySelector<HTMLElement>('[data-el="hdr-left"]')!;
    this.headerTopRightEl = this.wrapper.querySelector<HTMLElement>('[data-el="hdr-right"]')!;
    this.headerTitleEl = this.wrapper.querySelector<HTMLElement>('[data-el="hdr-title"]')!;

    this.writeForm(initialSettings);
    this.writeScenarioForm(DEFAULT_SCENARIO_CONFIG);
    this.renderPresetCard(this.presetSelectEl.value);

    this.toggleBtn.addEventListener('click', () => {
      this.setOpen(!this.open);
      this.toggleBtn.blur();
    });
    this.wrapper.querySelector('.cl-close')!.addEventListener('click', () => this.setOpen(false));

    for (const btn of this.tabButtons) {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.tab as SettingsTab | undefined;
        if (tab) this.setTab(tab);
      });
    }

    this.presetSelectEl.addEventListener('change', () => {
      this.renderPresetCard(this.presetSelectEl.value);
      this.presetStatusEl.textContent = '';
    });

    this.wrapper.querySelector('[data-action="session"]')!.addEventListener('click', () => {
      const settings = this.readForm();
      if (!settings) return;
      this.callbacks.onSaveForSession(settings);
      this.showStatus('Settings saved for this session.');
    });

    this.wrapper.querySelector('[data-action="default"]')!.addEventListener('click', () => {
      const settings = this.readForm();
      if (!settings) return;
      try {
        if (this.callbacks.onSaveProfileSettings) {
          this.callbacks.onSaveProfileSettings(settings);
        } else {
          saveDefaultUserSettings(settings);
        }
        this.callbacks.onSaveForSession(settings);
        this.showStatus('Settings applied and saved to profile.');
      } catch (error) {
        console.error('Could not save profile settings.', error);
        this.showStatus('Could not save profile settings.');
      }
    });

    this.wrapper.querySelector('[data-action="launch-preset"]')!.addEventListener('click', () => {
      const built = this.callbacks.onLaunchPresetScenario(this.presetSelectEl.value);
      this.presetStatusEl.textContent = `Loaded ${built.preset.code} — "${built.preset.title}".`;
      this.briefTitleEl.textContent = `IRS ${built.preset.code}: ${built.preset.title}`;
      this.briefMetaEl.textContent =
        `DST ${built.preset.initialStateSummary.distanceLabel} · ` +
        `CVEL ${built.preset.initialStateSummary.closingLabel} · ` +
        `SYS ${built.preset.initialStateSummary.subsystemsLabel}`;
    });

    this.wrapper.querySelector('[data-action="reset-preset"]')!.addEventListener('click', () => {
      this.resetToStandardUi();
      this.presetStatusEl.textContent = 'Restored standard 100 m Zvezda daylight start.';
    });

    this.wrapper
      .querySelector('[data-action="generate-scenario"]')!
      .addEventListener('click', () => {
        const cfg = this.readScenarioForm();
        if (!cfg) return;
        this.writeScenarioForm(cfg);
        const generated = this.callbacks.onGenerateScenario(cfg);
        this.showGeneratedScenario(generated);
        this.scenarioStatusEl.textContent = `Mission launched: ${generated.missionTitle}`;
      });

    this.wrapper
      .querySelector('[data-action="reset-scenario"]')!
      .addEventListener('click', () => {
        this.resetToStandardUi();
        this.scenarioStatusEl.textContent = 'Restored standard 100 m Zvezda daylight start.';
      });

    window.addEventListener('keydown', this.handleKeyDown);
  }

  private resetToStandardUi(): void {
    this.callbacks.onResetStandardScenario();
    this.briefTitleEl.textContent = 'Standard Training Start — Port 3 (Zvezda)';
    this.briefMetaEl.textContent =
      'DST 100.0 m · LAT 0.0 m · ATT 0.0° · DRIFT 0.00 m/s · Orbital Day';
  }

  private renderPresetCard(presetId: string): void {
    const p = IRS_PRESET_SCENARIOS.find((s) => s.id === presetId) ?? IRS_PRESET_SCENARIOS[0];
    const s = p.initialStateSummary;
    const taskList = p.taskBullets.map((line) => `<li>${line}</li>`).join('');
    const stratList = p.strategyBullets.map((line) => `<li>${line}</li>`).join('');
    const extraHtml = s.extraNote
      ? `<div class="preset-extra-note"><strong>Note:</strong> ${s.extraNote}</div>`
      : '';

    this.presetCardEl.innerHTML = `
      <div class="preset-card-title">${p.section} ${p.code} — "${p.title}"</div>
      <div class="preset-meta-grid">
        <div><span>Distance:</span> <strong>${s.distanceLabel}</strong></div>
        <div><span>Closing Vel:</span> <strong>${s.closingLabel}</strong></div>
        <div><span>Subsystems:</span> <strong>${s.subsystemsLabel}</strong></div>
        <div><span>Rotation:</span> <strong>${s.rotationLabel}</strong></div>
        <div class="preset-meta-wide"><span>Translation:</span> <strong>${s.translationLabel}</strong></div>
      </div>
      ${extraHtml}
      <div class="preset-cols">
        <div>
          <h4 class="cl-section-title">TASK DESCRIPTION</h4>
          <ul class="preset-list">${taskList}</ul>
        </div>
        <div>
          <h4 class="cl-section-title">STRATEGY / CHECKLIST</h4>
          <ul class="preset-list">${stratList}</ul>
        </div>
      </div>
    `;
  }

  public setSettings(settings: UserSettings): void {
    this.writeForm(settings);
    this.showStatus('');
  }

  public setTab(tab: SettingsTab): void {
    this.activeTab = tab;
    for (const panel of this.panelEls) {
      panel.hidden = panel.dataset.panel !== tab;
    }
    for (const btn of this.tabButtons) {
      const active = btn.dataset.tab === tab;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    }

    if (tab === 'presets') {
      this.headerTopLeftEl.textContent = 'IRS HANDBOOK';
      this.headerTopRightEl.textContent = 'SCENARIOS';
      this.headerTitleEl.textContent = 'Training Scenarios';
    } else if (tab === 'scenario') {
      this.headerTopLeftEl.textContent = 'MISSION OPS';
      this.headerTopRightEl.textContent = 'RANDOMIZER';
      this.headerTitleEl.textContent = 'Scenario Generator';
    } else {
      this.headerTopLeftEl.textContent = 'SOYUZ SYSTEMS';
      this.headerTopRightEl.textContent = 'CONFIGURATION';
      this.headerTitleEl.textContent = 'Simulator Settings';
    }
  }

  public showGeneratedScenario(scenario: GeneratedScenario): void {
    const s = scenario.summary;
    this.briefTitleEl.textContent = `MISSION: ${scenario.missionTitle}`;
    this.briefMetaEl.textContent =
      `DST ${s.distanceM.toFixed(1)} m · LAT ${s.lateralOffsetM.toFixed(1)} m · ` +
      `ATT ${s.attitudeErrorDeg.toFixed(1)}° · DRIFT ${s.linearSpeedMps.toFixed(2)} m/s · ` +
      `ROT ${s.angularSpeedDegps.toFixed(1)}°/s · ${s.lightingLabel} · ${s.orbitLabel} · ${s.systemsSummary}`;
  }

  public setOpen(open: boolean): void {
    this.open = open;
    this.wrapEl.hidden = !open;
    this.toggleBtn.classList.toggle('is-open', open);
    this.toggleBtn.setAttribute('aria-expanded', String(open));
    if (open) {
      this.callbacks.onOpen?.();
      this.setTab(this.activeTab);
    }
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
  }

  private readScenarioForm(): ScenarioGeneratorConfig | null {
    if (!this.scenarioForm.reportValidity()) {
      return null;
    }

    const num = (name: string): number =>
      Number(this.scenarioForm.querySelector<HTMLInputElement>(`[name="${name}"]`)!.value);
    const sel = (name: string): string =>
      this.scenarioForm.querySelector<HTMLSelectElement>(`[name="${name}"]`)!.value;

    const portRaw = sel('portTarget');
    let portPool: ScenarioGeneratorConfig['portPool'] = 'russian';
    let specificPortId = 3;
    if (portRaw === 'all') {
      portPool = 'all';
    } else if (portRaw.startsWith('port:')) {
      portPool = 'specific';
      specificPortId = Number(portRaw.slice(5)) || 3;
    }

    return sanitizeScenarioConfig({
      portPool,
      specificPortId,
      minDistanceM: num('minDistanceM'),
      maxDistanceM: num('maxDistanceM'),
      maxLateralOffsetM: num('maxLateralOffsetM'),
      maxAttitudeOffsetDeg: num('maxAttitudeOffsetDeg'),
      maxLinearSpeedMps: num('maxLinearSpeedMps'),
      maxAngularSpeedDegps: num('maxAngularSpeedDegps'),
      systemsMode: sel('systemsMode') as ScenarioSystemsMode,
      lightingMode: sel('lightingMode') as ScenarioLightingSelection,
      orbitPosition: sel('orbitPosition') as ScenarioOrbitSelection,
      autoSelectTarget:
        this.scenarioForm.querySelector<HTMLInputElement>('[name="autoSelectTarget"]')!.checked,
    });
  }

  private writeScenarioForm(cfg: ScenarioGeneratorConfig): void {
    const portValue =
      cfg.portPool === 'specific' ? `port:${cfg.specificPortId}` : cfg.portPool;
    this.scenarioForm.querySelector<HTMLSelectElement>('[name="portTarget"]')!.value = portValue;
    this.scenarioForm.querySelector<HTMLSelectElement>('[name="lightingMode"]')!.value =
      cfg.lightingMode;
    this.scenarioForm.querySelector<HTMLSelectElement>('[name="orbitPosition"]')!.value =
      cfg.orbitPosition;
    this.scenarioForm.querySelector<HTMLSelectElement>('[name="systemsMode"]')!.value =
      cfg.systemsMode;
    this.scenarioForm.querySelector<HTMLInputElement>('[name="minDistanceM"]')!.value = String(
      cfg.minDistanceM
    );
    this.scenarioForm.querySelector<HTMLInputElement>('[name="maxDistanceM"]')!.value = String(
      cfg.maxDistanceM
    );
    this.scenarioForm.querySelector<HTMLInputElement>('[name="maxLateralOffsetM"]')!.value =
      String(cfg.maxLateralOffsetM);
    this.scenarioForm.querySelector<HTMLInputElement>('[name="maxAttitudeOffsetDeg"]')!.value =
      String(cfg.maxAttitudeOffsetDeg);
    this.scenarioForm.querySelector<HTMLInputElement>('[name="maxLinearSpeedMps"]')!.value =
      String(cfg.maxLinearSpeedMps);
    this.scenarioForm.querySelector<HTMLInputElement>('[name="maxAngularSpeedDegps"]')!.value =
      String(cfg.maxAngularSpeedDegps);
    this.scenarioForm.querySelector<HTMLInputElement>('[name="autoSelectTarget"]')!.checked =
      cfg.autoSelectTarget;
  }

  private readForm(): UserSettings | null {
    if (!this.form.reportValidity()) {
      return null;
    }

    const numberField = (name: string): number =>
      Number(this.form.querySelector<HTMLInputElement>(`[name="${name}"]`)!.value);
    const checkboxValue = (name: string): boolean =>
      this.form.querySelector<HTMLInputElement>(`[name="${name}"]`)!.checked;
    const timeWarp = Number(this.form.querySelector<HTMLSelectElement>('[name="timeWarp"]')!.value);
    const translationThrust = numberField('translationThrust');
    const translationInertia = numberField('translationInertia');
    const rotationThrust = numberField('rotationThrust');
    const rotationInertia = numberField('rotationInertia');

    if (
      (timeWarp !== 1 && timeWarp !== 2 && timeWarp !== 4) ||
      !isValidMultiplier(translationThrust) ||
      !isValidMultiplier(translationInertia) ||
      !isValidMultiplier(rotationThrust) ||
      !isValidMultiplier(rotationInertia)
    ) {
      this.showStatus('Check the values: multipliers must be 0.1×–5× and time warp 1×, 2×, or 4×.');
      return null;
    }

    return {
      overrideChecklist: checkboxValue('overrideChecklist'),
      timeWarp,
      translationThrust,
      translationInertia,
      rotationThrust,
      rotationInertia,
      invertTranslation: checkboxValue('invertTranslation'),
      invertRotation: checkboxValue('invertRotation'),
      invertPeriscope: checkboxValue('invertPeriscope'),
      invertMfdTranslation: checkboxValue('invertMfdTranslation'),
      invertMfdRotation: checkboxValue('invertMfdRotation'),
      blinkingPort: checkboxValue('blinkingPort'),
    };
  }

  private writeForm(settings: UserSettings): void {
    const checkboxes: Array<[string, boolean]> = [
      ['overrideChecklist', settings.overrideChecklist],
      ['invertTranslation', settings.invertTranslation],
      ['invertRotation', settings.invertRotation],
      ['invertPeriscope', settings.invertPeriscope],
      ['invertMfdTranslation', settings.invertMfdTranslation],
      ['invertMfdRotation', settings.invertMfdRotation],
      ['blinkingPort', settings.blinkingPort],
    ];
    for (const [name, checked] of checkboxes) {
      this.form.querySelector<HTMLInputElement>(`[name="${name}"]`)!.checked = checked;
    }
    this.form.querySelector<HTMLSelectElement>('[name="timeWarp"]')!.value = String(settings.timeWarp);
    this.form.querySelector<HTMLInputElement>('[name="translationThrust"]')!.value = String(settings.translationThrust);
    this.form.querySelector<HTMLInputElement>('[name="translationInertia"]')!.value = String(settings.translationInertia);
    this.form.querySelector<HTMLInputElement>('[name="rotationThrust"]')!.value = String(settings.rotationThrust);
    this.form.querySelector<HTMLInputElement>('[name="rotationInertia"]')!.value = String(settings.rotationInertia);
  }

  private showStatus(message: string): void {
    this.statusEl.textContent = message;
  }
}
