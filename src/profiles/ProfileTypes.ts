import { DEFAULT_USER_SETTINGS, isValidMultiplier, type TimeWarp, type UserSettings } from '../config/userSettings';
import type { FlightEvaluation, FlightMeta, FlightRecording } from '../recording/FlightRecorder';

export type ProfileId = 'mickey' | 'ruben' | 'meike' | 'guest';

export interface PilotProfile {
  id: ProfileId;
  name: string;
  avatarId: string;
  settings: UserSettings;
  updatedAtMs: number;
}

export interface StoredFlightSummary {
  id: string;
  profileId: ProfileId;
  startedAtIso: string;
  createdAtMs: number;
  meta: FlightMeta;
  evaluation: FlightEvaluation;
  sampleCount: number;
  source: 'local' | 'cloud' | 'archive';
  synced?: boolean;
  archiveFile?: string;
}

export interface FlightArchiveEntry {
  id: string;
  profileId: ProfileId;
  createdAtMs: number;
  recording: FlightRecording;
}

export interface FlightArchiveBundle {
  bundleVersion: 1;
  exportedAtIso: string;
  entries: FlightArchiveEntry[];
}

export const DEFAULT_PROFILES: readonly PilotProfile[] = [
  {
    id: 'mickey',
    name: 'Mickey',
    avatarId: 'astro-espresso',
    settings: { ...DEFAULT_USER_SETTINGS },
    updatedAtMs: 0,
  },
  {
    id: 'ruben',
    name: 'Ruben',
    avatarId: 'astro-octopus',
    settings: { ...DEFAULT_USER_SETTINGS },
    updatedAtMs: 0,
  },
  {
    id: 'meike',
    name: 'Meike',
    avatarId: 'astro-disco',
    settings: { ...DEFAULT_USER_SETTINGS },
    updatedAtMs: 0,
  },
  {
    id: 'guest',
    name: 'Guest',
    avatarId: 'astro-rubberduck',
    settings: { ...DEFAULT_USER_SETTINGS },
    updatedAtMs: 0,
  },
];

export function cloneDefaultProfiles(): PilotProfile[] {
  return DEFAULT_PROFILES.map((p) => ({
    ...p,
    settings: { ...p.settings },
  }));
}

export function isProfileId(value: unknown): value is ProfileId {
  return value === 'mickey' || value === 'ruben' || value === 'meike' || value === 'guest';
}

function isTimeWarp(value: unknown): value is TimeWarp {
  return value === 1 || value === 2 || value === 4;
}

/**
 * Normalizes partial or restored user settings safely against DEFAULT_USER_SETTINGS.
 */
export function sanitizeUserSettings(raw: unknown): UserSettings {
  if (typeof raw !== 'object' || raw === null) {
    return { ...DEFAULT_USER_SETTINGS };
  }
  const obj = raw as Record<string, unknown>;
  const mult = (val: unknown, fallback: number): number =>
    typeof val === 'number' && isValidMultiplier(val) ? val : fallback;
  const bool = (val: unknown, fallback: boolean): boolean =>
    typeof val === 'boolean' ? val : fallback;

  return {
    overrideChecklist: bool(obj.overrideChecklist, DEFAULT_USER_SETTINGS.overrideChecklist),
    timeWarp: isTimeWarp(obj.timeWarp) ? obj.timeWarp : DEFAULT_USER_SETTINGS.timeWarp,
    translationThrust: mult(obj.translationThrust, DEFAULT_USER_SETTINGS.translationThrust),
    translationInertia: mult(obj.translationInertia, DEFAULT_USER_SETTINGS.translationInertia),
    rotationThrust: mult(obj.rotationThrust, DEFAULT_USER_SETTINGS.rotationThrust),
    rotationInertia: mult(obj.rotationInertia, DEFAULT_USER_SETTINGS.rotationInertia),
    invertTranslation: bool(obj.invertTranslation, DEFAULT_USER_SETTINGS.invertTranslation),
    invertRotation: bool(obj.invertRotation, DEFAULT_USER_SETTINGS.invertRotation),
    invertPeriscope: bool(obj.invertPeriscope, DEFAULT_USER_SETTINGS.invertPeriscope),
    invertMfdTranslation: bool(obj.invertMfdTranslation, DEFAULT_USER_SETTINGS.invertMfdTranslation),
    invertMfdRotation: bool(obj.invertMfdRotation, DEFAULT_USER_SETTINGS.invertMfdRotation),
    blinkingPort: bool(obj.blinkingPort, DEFAULT_USER_SETTINGS.blinkingPort),
  };
}
