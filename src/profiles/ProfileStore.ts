import type { UserSettings } from '../config/userSettings';
import type { FlightEvaluation, FlightMeta, FlightRecording } from '../recording/FlightRecorder';
import {
  cloneDefaultProfiles,
  isProfileId,
  sanitizeUserSettings,
  type FlightArchiveBundle,
  type PilotProfile,
  type ProfileId,
  type StoredFlightSummary,
} from './ProfileTypes';

interface LocalFlightRecord {
  id: string;
  profileId: ProfileId;
  summary: StoredFlightSummary;
  recording: FlightRecording;
}

interface ArchiveIndexEntry {
  id?: unknown;
  profileId?: unknown;
  startedAtIso?: unknown;
  createdAtMs?: unknown;
  meta?: unknown;
  evaluation?: unknown;
  sampleCount?: unknown;
  file?: unknown;
}

export interface ProfileStoreOptions {
  apiBaseUrl?: string;
}

const DB_NAME = 'iss-docking-profiles-v2';
const DB_VERSION = 1;
const STORE_PROFILES = 'profiles';
const STORE_FLIGHTS = 'flights';

function idbReq<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}

function idbTxDone(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

function isFlightRecordingShape(raw: unknown): raw is FlightRecording {
  if (typeof raw !== 'object' || raw === null) return false;
  const obj = raw as Record<string, unknown>;
  return (
    typeof obj.meta === 'object' &&
    obj.meta !== null &&
    typeof obj.evaluation === 'object' &&
    obj.evaluation !== null &&
    Array.isArray(obj.samples)
  );
}

/**
 * Local IndexedDB + optional Cloudflare Pages Functions (/api/*) + static repo archive store
 * for the 4 crew profiles (Mickey, Ruben, Meike, Guest), per-profile settings, and combined flight history.
 */
export class ProfileStore {
  private readonly apiBaseUrl: string;
  private cloudEnabled = false;
  private profiles: PilotProfile[] = cloneDefaultProfiles();
  private archiveSummaries: StoredFlightSummary[] = [];
  private dbPromise: Promise<IDBDatabase | null> | null = null;
  private readonly memoryProfiles = new Map<ProfileId, PilotProfile>();
  private readonly memoryFlights = new Map<string, LocalFlightRecord>();

  constructor(options?: ProfileStoreOptions) {
    if (options?.apiBaseUrl !== undefined) {
      this.apiBaseUrl = options.apiBaseUrl;
    } else if (typeof document !== 'undefined') {
      this.apiBaseUrl = new URL('api/', document.baseURI).href;
    } else {
      this.apiBaseUrl = '';
    }
  }

  public isCloudEnabled(): boolean {
    return this.cloudEnabled;
  }

  private buildApiUrl(relPath: string): string {
    const cleanRel = relPath.replace(/^\/+/, '');
    return this.apiBaseUrl.endsWith('/')
      ? `${this.apiBaseUrl}${cleanRel}`
      : `${this.apiBaseUrl}/${cleanRel}`;
  }

  private async fetchApiJson<T>(relPath: string, init?: RequestInit): Promise<T | null> {
    if (!this.apiBaseUrl || typeof fetch === 'undefined') {
      return null;
    }
    try {
      const resp = await fetch(this.buildApiUrl(relPath), init);
      const ct = (resp.headers.get('content-type') ?? '').toLowerCase();
      if (!resp.ok || !ct.includes('application/json')) {
        return null;
      }
      return (await resp.json()) as T;
    } catch {
      return null;
    }
  }

  private openDb(): Promise<IDBDatabase | null> {
    if (this.dbPromise) {
      return this.dbPromise;
    }
    if (typeof indexedDB === 'undefined') {
      this.dbPromise = Promise.resolve(null);
      return this.dbPromise;
    }

    this.dbPromise = new Promise<IDBDatabase | null>((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_PROFILES)) {
            db.createObjectStore(STORE_PROFILES, { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains(STORE_FLIGHTS)) {
            const store = db.createObjectStore(STORE_FLIGHTS, { keyPath: 'id' });
            store.createIndex('byProfile', 'profileId', { unique: false });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    return this.dbPromise;
  }

  private async readAllLocalProfiles(): Promise<PilotProfile[]> {
    const db = await this.openDb();
    if (!db) {
      return Array.from(this.memoryProfiles.values());
    }
    const tx = db.transaction(STORE_PROFILES, 'readonly');
    const all = await idbReq<PilotProfile[]>(tx.objectStore(STORE_PROFILES).getAll());
    await idbTxDone(tx);
    return Array.isArray(all) ? all : [];
  }

  private async writeLocalProfile(profile: PilotProfile): Promise<void> {
    this.memoryProfiles.set(profile.id, profile);
    const db = await this.openDb();
    if (!db) return;
    const tx = db.transaction(STORE_PROFILES, 'readwrite');
    tx.objectStore(STORE_PROFILES).put(profile);
    await idbTxDone(tx);
  }

  private async readAllLocalFlights(): Promise<LocalFlightRecord[]> {
    const db = await this.openDb();
    if (!db) {
      return Array.from(this.memoryFlights.values());
    }
    const tx = db.transaction(STORE_FLIGHTS, 'readonly');
    const all = await idbReq<LocalFlightRecord[]>(tx.objectStore(STORE_FLIGHTS).getAll());
    await idbTxDone(tx);
    return Array.isArray(all) ? all : [];
  }

  private async readLocalFlightById(id: string): Promise<LocalFlightRecord | null> {
    const mem = this.memoryFlights.get(id);
    if (mem) return mem;
    const db = await this.openDb();
    if (!db) return null;
    const tx = db.transaction(STORE_FLIGHTS, 'readonly');
    const found = await idbReq<LocalFlightRecord | undefined>(tx.objectStore(STORE_FLIGHTS).get(id));
    await idbTxDone(tx);
    return found ?? null;
  }

  private async writeLocalFlight(record: LocalFlightRecord): Promise<void> {
    this.memoryFlights.set(record.id, record);
    const db = await this.openDb();
    if (!db) return;
    const tx = db.transaction(STORE_FLIGHTS, 'readwrite');
    tx.objectStore(STORE_FLIGHTS).put(record);
    await idbTxDone(tx);
  }

  private async deleteLocalFlight(id: string): Promise<void> {
    this.memoryFlights.delete(id);
    const db = await this.openDb();
    if (!db) return;
    const tx = db.transaction(STORE_FLIGHTS, 'readwrite');
    tx.objectStore(STORE_FLIGHTS).delete(id);
    await idbTxDone(tx);
  }

  private async loadStaticArchiveIndex(): Promise<StoredFlightSummary[]> {
    if (typeof window === 'undefined' || typeof document === 'undefined' || typeof fetch === 'undefined') {
      return [];
    }
    try {
      const indexUrl = new URL('flights/index.json', document.baseURI).href;
      const resp = await fetch(indexUrl, { cache: 'no-cache' });
      if (!resp.ok) return [];
      const raw: unknown = await resp.json();
      if (!Array.isArray(raw)) return [];
      const parsed: StoredFlightSummary[] = [];
      for (const item of raw as ArchiveIndexEntry[]) {
        if (
          typeof item !== 'object' ||
          item === null ||
          typeof item.id !== 'string' ||
          !isProfileId(item.profileId) ||
          typeof item.file !== 'string' ||
          !item.file.trim() ||
          typeof item.meta !== 'object' ||
          item.meta === null ||
          typeof item.evaluation !== 'object' ||
          item.evaluation === null
        ) {
          continue;
        }
        const createdAtMs =
          typeof item.createdAtMs === 'number'
            ? item.createdAtMs
            : Date.parse(typeof item.startedAtIso === 'string' ? item.startedAtIso : '') || 0;
        parsed.push({
          id: item.id,
          profileId: item.profileId,
          startedAtIso:
            typeof item.startedAtIso === 'string'
              ? item.startedAtIso
              : new Date(createdAtMs).toISOString(),
          createdAtMs,
          meta: item.meta as FlightMeta,
          evaluation: item.evaluation as FlightEvaluation,
          sampleCount: typeof item.sampleCount === 'number' ? item.sampleCount : 0,
          source: 'archive',
          archiveFile: item.file.trim(),
        });
      }
      return parsed;
    } catch {
      return [];
    }
  }

  private async pushCloudProfile(profile: PilotProfile): Promise<void> {
    if (!this.cloudEnabled) return;
    await this.fetchApiJson('profiles', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(profile),
    });
  }

  private async pushCloudFlight(
    summary: StoredFlightSummary,
    recording: FlightRecording
  ): Promise<boolean> {
    if (!this.cloudEnabled) return false;
    const res = await this.fetchApiJson<{ ok?: boolean }>('flights', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: summary.id,
        profileId: summary.profileId,
        startedAtIso: summary.startedAtIso,
        createdAtMs: summary.createdAtMs,
        recording,
      }),
    });
    return Boolean(res?.ok);
  }

  public getProfiles(): PilotProfile[] {
    return this.profiles.map((p) => ({
      ...p,
      settings: { ...p.settings },
    }));
  }

  public getProfile(id: ProfileId): PilotProfile {
    const found = this.profiles.find((p) => p.id === id) ?? this.profiles[0];
    return {
      ...found,
      settings: { ...found.settings },
    };
  }

  public async init(): Promise<PilotProfile[]> {
    const defaults = cloneDefaultProfiles();
    const localRows = await this.readAllLocalProfiles();
    const merged = defaults.map((def) => {
      const local = localRows.find((r) => r.id === def.id);
      if (!local) return def;
      return {
        id: def.id,
        name: def.name,
        avatarId: local.avatarId || def.avatarId,
        settings: sanitizeUserSettings(local.settings),
        updatedAtMs: typeof local.updatedAtMs === 'number' ? local.updatedAtMs : 0,
      };
    });
    this.profiles = merged;
    await Promise.all(merged.map((p) => this.writeLocalProfile(p)));
    this.archiveSummaries = await this.loadStaticArchiveIndex();

    const cloudData = await this.fetchApiJson<{ profiles?: Array<Partial<PilotProfile>> }>('profiles');
    if (cloudData && Array.isArray(cloudData.profiles)) {
      this.cloudEnabled = true;
      const remoteRows = cloudData.profiles;
      this.profiles = await Promise.all(
        this.profiles.map(async (local) => {
          const remote = remoteRows.find((r) => r.id === local.id);
          const remoteUpdated = typeof remote?.updatedAtMs === 'number' ? remote.updatedAtMs : 0;
          if (remote && remoteUpdated > local.updatedAtMs) {
            const next: PilotProfile = {
              id: local.id,
              name: local.name,
              avatarId:
                typeof remote.avatarId === 'string' && remote.avatarId.trim()
                  ? remote.avatarId
                  : local.avatarId,
              settings: sanitizeUserSettings(remote.settings),
              updatedAtMs: remoteUpdated,
            };
            await this.writeLocalProfile(next);
            return next;
          }
          if (local.updatedAtMs > 0 && (!remote || local.updatedAtMs > remoteUpdated)) {
            await this.pushCloudProfile(local);
          }
          return local;
        })
      );
    }

    return this.getProfiles();
  }

  public async updateProfile(
    id: ProfileId,
    patch: { avatarId?: string; settings?: UserSettings }
  ): Promise<PilotProfile> {
    const current = this.getProfile(id);
    const next: PilotProfile = {
      id: current.id,
      name: current.name,
      avatarId: patch.avatarId ?? current.avatarId,
      settings: patch.settings ? sanitizeUserSettings(patch.settings) : { ...current.settings },
      updatedAtMs: Date.now(),
    };
    this.profiles = this.profiles.map((p) => (p.id === id ? next : p));
    await this.writeLocalProfile(next);
    await this.pushCloudProfile(next);
    return this.getProfile(id);
  }

  /**
   * Lists combined local, Cloudflare KV cloud, and static repo archive flights,
   * filtered by 'all' or a specific profileId.
   */
  public async listFlights(profileId: ProfileId | 'all' = 'all'): Promise<StoredFlightSummary[]> {
    const localRecords = await this.readAllLocalFlights();
    const byId = new Map<string, StoredFlightSummary>();

    for (const arch of this.archiveSummaries) {
      if (profileId === 'all' || arch.profileId === profileId) {
        byId.set(arch.id, arch);
      }
    }

    for (const rec of localRecords) {
      if (profileId === 'all' || rec.profileId === profileId) {
        byId.set(rec.id, rec.summary);
      }
    }

    if (this.cloudEnabled) {
      for (const rec of localRecords) {
        if (!rec.summary.synced) {
          const uploaded = await this.pushCloudFlight(rec.summary, rec.recording);
          if (uploaded) {
            const updatedSummary: StoredFlightSummary = {
              ...rec.summary,
              source: 'cloud',
              synced: true,
            };
            await this.writeLocalFlight({ ...rec, summary: updatedSummary });
            if (profileId === 'all' || updatedSummary.profileId === profileId) {
              byId.set(updatedSummary.id, updatedSummary);
            }
          }
        }
      }

      const cloudData = await this.fetchApiJson<{ flights?: StoredFlightSummary[] }>('flights');
      if (cloudData && Array.isArray(cloudData.flights)) {
        for (const item of cloudData.flights) {
          if (!isProfileId(item.profileId) || typeof item.id !== 'string') continue;
          if (profileId === 'all' || item.profileId === profileId) {
            if (!byId.has(item.id)) {
              byId.set(item.id, { ...item, source: 'cloud', synced: true });
            }
          }
        }
      }
    }

    return Array.from(byId.values()).sort((a, b) => b.createdAtMs - a.createdAtMs);
  }

  public async saveFlight(
    profileId: ProfileId,
    recording: FlightRecording,
    fixedId?: string,
    fixedCreatedAtMs?: number
  ): Promise<StoredFlightSummary> {
    const createdAtMs = fixedCreatedAtMs ?? (Date.parse(recording.startedAtIso) || Date.now());
    const id = fixedId ?? `${createdAtMs}_${Math.random().toString(36).slice(2, 8)}`;
    const initialSummary: StoredFlightSummary = {
      id,
      profileId,
      startedAtIso: recording.startedAtIso || new Date(createdAtMs).toISOString(),
      createdAtMs,
      meta: recording.meta,
      evaluation: recording.evaluation,
      sampleCount: recording.samples.length,
      source: 'local',
      synced: false,
    };

    await this.writeLocalFlight({
      id,
      profileId,
      summary: initialSummary,
      recording,
    });

    if (this.cloudEnabled) {
      const uploaded = await this.pushCloudFlight(initialSummary, recording);
      if (uploaded) {
        const syncedSummary: StoredFlightSummary = {
          ...initialSummary,
          source: 'cloud',
          synced: true,
        };
        await this.writeLocalFlight({
          id,
          profileId,
          summary: syncedSummary,
          recording,
        });
        return syncedSummary;
      }
    }

    return initialSummary;
  }

  public async loadFlightRecording(summary: StoredFlightSummary): Promise<FlightRecording | null> {
    const local = await this.readLocalFlightById(summary.id);
    if (local?.recording && local.recording.samples.length > 0) {
      return local.recording;
    }

    if ((summary.source === 'cloud' || this.cloudEnabled) && summary.source !== 'archive') {
      const cloudRecording = await this.fetchApiJson<unknown>(
        `flights/${encodeURIComponent(summary.id)}`
      );
      if (isFlightRecordingShape(cloudRecording)) {
        await this.writeLocalFlight({
          id: summary.id,
          profileId: summary.profileId,
          summary: { ...summary, source: 'cloud', synced: true },
          recording: cloudRecording,
        });
        return cloudRecording;
      }
    }

    if (
      summary.source === 'archive' &&
      summary.archiveFile &&
      typeof document !== 'undefined' &&
      typeof fetch !== 'undefined'
    ) {
      try {
        const cleanFile = summary.archiveFile.replace(/^\/+/, '');
        const url = new URL(`flights/${cleanFile}`, document.baseURI).href;
        const resp = await fetch(url);
        if (!resp.ok) return null;
        const parsed: unknown = await resp.json();
        return isFlightRecordingShape(parsed) ? parsed : null;
      } catch {
        return null;
      }
    }

    return null;
  }

  public async deleteFlight(summary: StoredFlightSummary): Promise<void> {
    if (summary.source === 'archive') {
      return;
    }
    await this.deleteLocalFlight(summary.id);
    if (this.cloudEnabled) {
      await this.fetchApiJson(`flights/${encodeURIComponent(summary.id)}`, {
        method: 'DELETE',
      });
    }
  }

  public async exportAllFlightsBundle(): Promise<FlightArchiveBundle> {
    const localRecords = await this.readAllLocalFlights();
    const sorted = [...localRecords].sort((a, b) => b.summary.createdAtMs - a.summary.createdAtMs);
    return {
      bundleVersion: 1,
      exportedAtIso: new Date().toISOString(),
      entries: sorted.map((r) => ({
        id: r.id,
        profileId: r.profileId,
        createdAtMs: r.summary.createdAtMs,
        recording: r.recording,
      })),
    };
  }

  /**
   * Imports either a single FlightRecording JSON (under defaultProfileId)
   * or a combined FlightArchiveBundle JSON (preserving original pilot attribution & deduplicating by id).
   */
  public async importJsonPayload(
    jsonText: string,
    defaultProfileId: ProfileId
  ): Promise<{ importedCount: number; latestRecording: FlightRecording | null }> {
    const parsed: unknown = JSON.parse(jsonText);
    if (typeof parsed !== 'object' || parsed === null) {
      throw new Error('Invalid JSON payload.');
    }

    const obj = parsed as Record<string, unknown>;
    if (obj.bundleVersion === 1 && Array.isArray(obj.entries)) {
      let importedCount = 0;
      let latestRecording: FlightRecording | null = null;
      const existing = await this.readAllLocalFlights();
      const existingIds = new Set(existing.map((e) => e.id));

      for (const entry of obj.entries) {
        if (typeof entry !== 'object' || entry === null) continue;
        const recObj = entry as Record<string, unknown>;
        const targetId = isProfileId(recObj.profileId) ? recObj.profileId : defaultProfileId;
        const fixedId = typeof recObj.id === 'string' && recObj.id ? recObj.id : undefined;
        const createdAtMs = typeof recObj.createdAtMs === 'number' ? recObj.createdAtMs : undefined;
        if (!isFlightRecordingShape(recObj.recording)) continue;
        if (fixedId && existingIds.has(fixedId)) continue;

        await this.saveFlight(targetId, recObj.recording, fixedId, createdAtMs);
        if (fixedId) existingIds.add(fixedId);
        importedCount += 1;
        latestRecording = latestRecording ?? recObj.recording;
      }

      return { importedCount, latestRecording };
    }

    if (isFlightRecordingShape(parsed)) {
      const recording: FlightRecording = {
        startedAtIso:
          typeof parsed.startedAtIso === 'string' ? parsed.startedAtIso : new Date().toISOString(),
        meta: parsed.meta,
        evaluation: parsed.evaluation,
        samples: parsed.samples,
      };
      await this.saveFlight(defaultProfileId, recording);
      return { importedCount: 1, latestRecording: recording };
    }

    throw new Error('Unrecognized flight recording or crew bundle format.');
  }
}
