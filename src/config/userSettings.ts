export type TimeWarp = 1 | 2 | 4;

export interface UserSettings {
  overrideChecklist: boolean;
  timeWarp: TimeWarp;
  translationThrust: number;
  translationInertia: number;
  rotationThrust: number;
  rotationInertia: number;
  invertTranslation: boolean;
  invertRotation: boolean;
  invertPeriscope: boolean;
  invertMfdTranslation: boolean;
  invertMfdRotation: boolean;
  blinkingPort: boolean;
}

export const DEFAULT_USER_SETTINGS: UserSettings = {
  overrideChecklist: false,
  timeWarp: 1,
  translationThrust: 1,
  translationInertia: 1,
  rotationThrust: 1,
  rotationInertia: 1,
  invertTranslation: false,
  invertRotation: false,
  invertPeriscope: false,
  invertMfdTranslation: false,
  invertMfdRotation: false,
  blinkingPort: false,
};

const USER_SETTINGS_STORAGE_KEY = 'iss-docking-port-viewer-settings';
const MIN_MULTIPLIER = 0.1;
const MAX_MULTIPLIER = 5;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function isValidMultiplier(value: number): boolean {
  return Number.isFinite(value) && value >= MIN_MULTIPLIER && value <= MAX_MULTIPLIER;
}

function isMultiplier(value: unknown): value is number {
  return typeof value === 'number' && isValidMultiplier(value);
}

function isTimeWarp(value: unknown): value is TimeWarp {
  return value === 1 || value === 2 || value === 4;
}

export function readDefaultUserSettings(): UserSettings {
  try {
    const saved = window.localStorage.getItem(USER_SETTINGS_STORAGE_KEY);
    if (saved === null) {
      return { ...DEFAULT_USER_SETTINGS };
    }

    const parsed: unknown = JSON.parse(saved);
    if (
      !isRecord(parsed) ||
      typeof parsed.overrideChecklist !== 'boolean' ||
      !isTimeWarp(parsed.timeWarp) ||
      !isMultiplier(parsed.translationThrust) ||
      !isMultiplier(parsed.translationInertia) ||
      !isMultiplier(parsed.rotationThrust) ||
      !isMultiplier(parsed.rotationInertia) ||
      typeof parsed.invertTranslation !== 'boolean' ||
      typeof parsed.invertRotation !== 'boolean' ||
      typeof parsed.invertPeriscope !== 'boolean' ||
      (parsed.invertMfdTranslation !== undefined && typeof parsed.invertMfdTranslation !== 'boolean') ||
      (parsed.invertMfdRotation !== undefined && typeof parsed.invertMfdRotation !== 'boolean') ||
      (parsed.blinkingPort !== undefined && typeof parsed.blinkingPort !== 'boolean')
    ) {
      throw new Error('Saved settings have an invalid format.');
    }

    return {
      overrideChecklist: parsed.overrideChecklist,
      timeWarp: parsed.timeWarp,
      translationThrust: parsed.translationThrust,
      translationInertia: parsed.translationInertia,
      rotationThrust: parsed.rotationThrust,
      rotationInertia: parsed.rotationInertia,
      invertTranslation: parsed.invertTranslation,
      invertRotation: parsed.invertRotation,
      invertPeriscope: parsed.invertPeriscope,
      invertMfdTranslation: parsed.invertMfdTranslation ?? DEFAULT_USER_SETTINGS.invertMfdTranslation,
      invertMfdRotation: parsed.invertMfdRotation ?? DEFAULT_USER_SETTINGS.invertMfdRotation,
      blinkingPort: parsed.blinkingPort ?? DEFAULT_USER_SETTINGS.blinkingPort,
    };
  } catch (error) {
    console.error('Could not load saved simulator settings; using built-in defaults.', error);
    return { ...DEFAULT_USER_SETTINGS };
  }
}

export function saveDefaultUserSettings(settings: UserSettings): void {
  window.localStorage.setItem(USER_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
}
