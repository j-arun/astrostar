export type GatedSectionKey = 'love' | 'career' | 'asset';

export interface SectionRunGateState {
  love: boolean;
  career: boolean;
  asset: boolean;
  updatedAt?: string;
}

export const RUN_GATES_UPDATED_EVENT = 'astro-run-gates-updated';

const DEFAULT_GATE: SectionRunGateState = {
  love: false,
  career: false,
  asset: false
};

// Fail-closed in-memory cache: never defaults to enabled on missing/failed fetches.
let memoryGatesCache: Record<string, SectionRunGateState> = {};

function normalizePersonKey(personId: string): string {
  return String(personId || '').replace(/[^a-zA-Z0-9_-]/g, '').toUpperCase();
}

function normalizeGateEntry(entry: any): SectionRunGateState {
  return {
    love: entry?.love === true,
    career: entry?.career === true,
    asset: entry?.asset === true,
    updatedAt: typeof entry?.updatedAt === 'string' ? entry.updatedAt : undefined
  };
}

function normalizeGatesMap(raw: any): Record<string, SectionRunGateState> {
  if (!raw || typeof raw !== 'object') return {};
  const next: Record<string, SectionRunGateState> = {};
  for (const [k, v] of Object.entries(raw)) {
    const safeKey = normalizePersonKey(k);
    if (!safeKey) continue;
    next[safeKey] = normalizeGateEntry(v);
  }
  return next;
}

function dispatchGatesUpdated(gates: Record<string, SectionRunGateState>): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(RUN_GATES_UPDATED_EVENT, { detail: gates }));
  }
}

export function getCachedSectionRunGates(): Record<string, SectionRunGateState> {
  return { ...memoryGatesCache };
}

export function getRunGateForPerson(
  gates: Record<string, SectionRunGateState> | undefined,
  personId: string
): SectionRunGateState {
  const key = normalizePersonKey(personId);
  if (!key || !gates || !gates[key]) {
    return { ...DEFAULT_GATE };
  }
  return normalizeGateEntry(gates[key]);
}

export async function fetchSectionRunGates(): Promise<Record<string, SectionRunGateState>> {
  try {
    const res = await fetch('/api/natal/v1/run-gates');
    if (res.ok) {
      const data = await res.json();
      if (data?.success && data.gates && typeof data.gates === 'object') {
        memoryGatesCache = normalizeGatesMap(data.gates);
        return { ...memoryGatesCache };
      }
    }
  } catch {}
  return { ...memoryGatesCache };
}

export async function setSectionRunGate(
  personId: string,
  section: GatedSectionKey,
  enabled: boolean
): Promise<Record<string, SectionRunGateState>> {
  const key = normalizePersonKey(personId);
  if (!key) return { ...memoryGatesCache };

  try {
    const res = await fetch(`/api/natal/v1/run-gates/${encodeURIComponent(key)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ section, enabled: enabled === true })
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.success && data.gates && typeof data.gates === 'object') {
        memoryGatesCache = normalizeGatesMap(data.gates);
        dispatchGatesUpdated(memoryGatesCache);
        return { ...memoryGatesCache };
      }
    }
  } catch {}

  // Fail closed when disabling even if network request fails
  if (!enabled) {
    const prev = memoryGatesCache[key] || { ...DEFAULT_GATE };
    memoryGatesCache = {
      ...memoryGatesCache,
      [key]: { ...prev, [section]: false }
    };
    dispatchGatesUpdated(memoryGatesCache);
  }
  return { ...memoryGatesCache };
}

export async function setAllSectionRunGates(
  personId: string,
  enabled: boolean
): Promise<Record<string, SectionRunGateState>> {
  const key = normalizePersonKey(personId);
  if (!key) return { ...memoryGatesCache };

  try {
    const res = await fetch(`/api/natal/v1/run-gates/${encodeURIComponent(key)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ love: enabled, career: enabled, asset: enabled })
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.success && data.gates && typeof data.gates === 'object') {
        memoryGatesCache = normalizeGatesMap(data.gates);
        dispatchGatesUpdated(memoryGatesCache);
        return { ...memoryGatesCache };
      }
    }
  } catch {}

  if (!enabled) {
    memoryGatesCache = {
      ...memoryGatesCache,
      [key]: { love: false, career: false, asset: false }
    };
    dispatchGatesUpdated(memoryGatesCache);
  }
  return { ...memoryGatesCache };
}

export async function consumeSectionRunGate(
  personId: string,
  section: GatedSectionKey
): Promise<Record<string, SectionRunGateState>> {
  return setSectionRunGate(personId, section, false);
}
