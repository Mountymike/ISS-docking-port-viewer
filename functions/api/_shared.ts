export type CrewProfileId = 'mickey' | 'ruben' | 'meike' | 'guest';

export interface KVNamespace {
  get(key: string, type?: 'text'): Promise<string | null>;
  get<T = unknown>(key: string, type: 'json'): Promise<T | null>;
  put(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

export interface Env {
  FLIGHT_LOG_KV?: KVNamespace;
  ASSETS?: { fetch(request: Request): Promise<Response> };
}

export interface PagesContext<Params = Record<string, string>> {
  request: Request;
  env: Env;
  params: Params;
}

export interface StoredCloudProfile {
  id: CrewProfileId;
  name: string;
  avatarId: string;
  settings: Record<string, unknown>;
  updatedAtMs: number;
}

export interface StoredCloudFlightSummary {
  id: string;
  profileId: CrewProfileId;
  startedAtIso: string;
  createdAtMs: number;
  meta: Record<string, unknown>;
  evaluation: Record<string, unknown>;
  sampleCount: number;
  source: 'cloud';
}

export const PROFILES_KEY = 'profiles:v1';
export const FLIGHTS_INDEX_KEY = 'flights:index:v1';
export const MAX_STORED_FLIGHTS = 500;

export function flightDataKey(id: string): string {
  return `flight:${id}`;
}

export function isValidProfileId(value: unknown): value is CrewProfileId {
  return value === 'mickey' || value === 'ruben' || value === 'meike' || value === 'guest';
}

export function isValidFlightId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{3,80}$/.test(value);
}

export function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

export function kvMissingResponse(): Response {
  return jsonResponse({ error: 'FLIGHT_LOG_KV binding not configured' }, 503);
}
