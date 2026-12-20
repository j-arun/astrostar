export type GatedSectionKey = 'love' | 'career' | 'asset';

export interface SectionRunGateState {
  love: boolean;
  career: boolean;
  asset: boolean;
  updatedAt?: string;
}

export interface SectionReportLockState {
  love: boolean;
  career: boolean;
  asset: boolean;
}

export interface RunGateSnapshot {
  gates: Record<string, SectionRunGateState>;
  locks: Record<string, SectionReportLockState>;
}

export const RUN_GATES_UPDATED_EVENT = 'astro-run-gates-updated';
export const RUN_GATE_LOCKS_UPDATED_EVENT = 'astro-run-gate-locks-updated';

const DEFAULT_GATE: SectionRunGateState = {
  love: false,
  career: false,
  asset: false
};

const DEFAULT_LOCK: SectionReportLockState = {
  love: false,
  career: false,
  asset: false
};

// Fail-closed in-memory caches: never defaults to enabled on missing/failed fetches.
let memoryGatesCache: Record<string, SectionRunGateState> = {};
let memoryLocksCache: Record<string, SectionReportLockState> = {};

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

function normalizeLockEntry(entry: any): SectionReportLockState {
  return {
    love: entry?.love === true,
    career: entry?.career === true,
    asset: entry?.asset === true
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

function normalizeLocksMap(raw: any): Record<string, SectionReportLockState> {
  if (!raw || typeof raw !== 'object') return {};
  const next: Record<string, SectionReportLockState> = {};
  for (const [k, v] of Object.entries(raw)) {
    const safeKey = normalizePersonKey(k);
    if (!safeKey) continue;
    next[safeKey] = normalizeLockEntry(v);
  }
  return next;
}

function dispatchSnapshot(
  gates: Record<string, SectionRunGateState>,
  locks: Record<string, SectionReportLockState>
): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(RUN_GATES_UPDATED_EVENT, { detail: gates }));
    window.dispatchEvent(new CustomEvent(RUN_GATE_LOCKS_UPDATED_EVENT, { detail: locks }));
  }
}

export function getCachedSectionRunGates(): Record<string, SectionRunGateState> {
  return { ...memoryGatesCache };
}

export function getCachedSectionReportLocks(): Record<string, SectionReportLockState> {
  return { ...memoryLocksCache };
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

export function getReportLockForPerson(
  locks: Record<string, SectionReportLockState> | undefined,
  personId: string
): SectionReportLockState {
  const key = normalizePersonKey(personId);
  if (!key || !locks || !locks[key]) {
    return { ...DEFAULT_LOCK };
  }
  return normalizeLockEntry(locks[key]);
}

export async function fetchSectionRunGateSnapshot(): Promise<RunGateSnapshot> {
  try {
    const res = await fetch('/api/natal/v1/run-gates');
    if (res.ok) {
      const data = await res.json();
      if (data?.success) {
        if (data.gates && typeof data.gates === 'object') {
          memoryGatesCache = normalizeGatesMap(data.gates);
        }
        if (data.locks && typeof data.locks === 'object') {
          memoryLocksCache = normalizeLocksMap(data.locks);
        }
        dispatchSnapshot(memoryGatesCache, memoryLocksCache);
      }
    }
  } catch {}
  return {
    gates: { ...memoryGatesCache },
    locks: { ...memoryLocksCache }
  };
}

export async function fetchSectionRunGates(): Promise<Record<string, SectionRunGateState>> {
  const snap = await fetchSectionRunGateSnapshot();
  return snap.gates;
}

export async function updateSectionRunGate(
  personId: string,
  section: GatedSectionKey,
  enabled: boolean
): Promise<{
  ok: boolean;
  gates: Record<string, SectionRunGateState>;
  locks: Record<string, SectionReportLockState>;
  error?: string;
}> {
  const key = normalizePersonKey(personId);
  if (!key) {
    return { ok: false, gates: { ...memoryGatesCache }, locks: { ...memoryLocksCache } };
  }

  try {
    const res = await fetch(`/api/natal/v1/run-gates/${encodeURIComponent(key)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ section, enabled: enabled === true })
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.success) {
      if (data.gates && typeof data.gates === 'object') {
        memoryGatesCache = normalizeGatesMap(data.gates);
      }
      if (data.locks && typeof data.locks === 'object') {
        memoryLocksCache = normalizeLocksMap(data.locks);
      }
      dispatchSnapshot(memoryGatesCache, memoryLocksCache);
      return {
        ok: true,
        gates: { ...memoryGatesCache },
        locks: { ...memoryLocksCache }
      };
    }

    if (res.status === 409) {
      // Sync authoritative lock state back from server
      const fresh = await fetchSectionRunGateSnapshot();
      return {
        ok: false,
        gates: fresh.gates,
        locks: fresh.locks,
        error: data?.error || 'This section already has a saved report. Delete it first to re-enable generation.'
      };
    }

    return {
      ok: false,
      gates: { ...memoryGatesCache },
      locks: { ...memoryLocksCache },
      error: data?.error || 'Failed to update run gate.'
    };
  } catch {
    // Fail closed when disabling even if network request fails
    if (!enabled) {
      const prev = memoryGatesCache[key] || { ...DEFAULT_GATE };
      memoryGatesCache = {
        ...memoryGatesCache,
        [key]: { ...prev, [section]: false }
      };
      dispatchSnapshot(memoryGatesCache, memoryLocksCache);
    }
    return {
      ok: false,
      gates: { ...memoryGatesCache },
      locks: { ...memoryLocksCache },
      error: 'Could not reach server to update run gate.'
    };
  }
}

export async function setSectionRunGate(
  personId: string,
  section: GatedSectionKey,
  enabled: boolean
): Promise<Record<string, SectionRunGateState>> {
  const res = await updateSectionRunGate(personId, section, enabled);
  return res.gates;
}

export async function setAllSectionRunGates(
  personId: string,
  enabled: boolean
): Promise<RunGateSnapshot> {
  const key = normalizePersonKey(personId);
  if (!key) return { gates: { ...memoryGatesCache }, locks: { ...memoryLocksCache } };

  try {
    const res = await fetch(`/api/natal/v1/run-gates/${encodeURIComponent(key)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ love: enabled, career: enabled, asset: enabled })
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.success) {
        if (data.gates && typeof data.gates === 'object') {
          memoryGatesCache = normalizeGatesMap(data.gates);
        }
        if (data.locks && typeof data.locks === 'object') {
          memoryLocksCache = normalizeLocksMap(data.locks);
        }
        dispatchSnapshot(memoryGatesCache, memoryLocksCache);
        return { gates: { ...memoryGatesCache }, locks: { ...memoryLocksCache } };
      }
    }
  } catch {}

  if (!enabled) {
    memoryGatesCache = {
      ...memoryGatesCache,
      [key]: { love: false, career: false, asset: false }
    };
    dispatchSnapshot(memoryGatesCache, memoryLocksCache);
  }
  return { gates: { ...memoryGatesCache }, locks: { ...memoryLocksCache } };
}

export async function consumeSectionRunGate(
  personId: string,
  section: GatedSectionKey
): Promise<RunGateSnapshot> {
  const res = await updateSectionRunGate(personId, section, false);
  return { gates: res.gates, locks: res.locks };
}
