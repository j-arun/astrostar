const LOCAL_LABELS_CACHE_KEY = 'astro_natal_v1_symbolic_labels_v1';

let memoryLabelsCache: Record<string, string> | null = null;

function readLocalCache(): Record<string, string> {
  if (memoryLabelsCache) return { ...memoryLabelsCache };
  try {
    const raw = typeof window !== 'undefined' ? window.localStorage.getItem(LOCAL_LABELS_CACHE_KEY) : null;
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        memoryLabelsCache = parsed;
        return { ...parsed };
      }
    }
  } catch {}
  return {};
}

function writeLocalCache(labels: Record<string, string>): void {
  memoryLabelsCache = { ...labels };
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(LOCAL_LABELS_CACHE_KEY, JSON.stringify(memoryLabelsCache));
    }
  } catch {}
}

export function getCachedSymbolicLabels(): Record<string, string> {
  return readLocalCache();
}

export async function fetchSymbolicLabels(): Promise<Record<string, string>> {
  try {
    const res = await fetch('/api/natal/v1/labels');
    if (res.ok) {
      const data = await res.json();
      if (data?.success && data.labels && typeof data.labels === 'object') {
        writeLocalCache(data.labels);
        return { ...data.labels };
      }
    }
  } catch {}
  return readLocalCache();
}

export async function saveSymbolicLabel(
  personId: string,
  label: string
): Promise<Record<string, string>> {
  const cleanId = String(personId || '').trim();
  const cleanLabel = String(label || '').trim();
  if (!cleanId) return readLocalCache();

  // Optimistic local update
  const nextLocal = readLocalCache();
  if (cleanLabel) {
    nextLocal[cleanId] = cleanLabel;
  } else {
    delete nextLocal[cleanId];
  }
  writeLocalCache(nextLocal);

  try {
    const res = await fetch(`/api/natal/v1/labels/${encodeURIComponent(cleanId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ label: cleanLabel })
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.success && data.labels && typeof data.labels === 'object') {
        writeLocalCache(data.labels);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('astro-labels-updated', { detail: data.labels }));
          window.dispatchEvent(new CustomEvent('astro-persons-updated'));
        }
        return { ...data.labels };
      }
    }
  } catch {}

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('astro-labels-updated', { detail: nextLocal }));
  }
  return nextLocal;
}

export function removeCachedSymbolicLabel(personId: string): Record<string, string> {
  const cleanId = String(personId || '').trim();
  const nextLocal = readLocalCache();
  if (cleanId) {
    delete nextLocal[cleanId];
    delete nextLocal[cleanId.toUpperCase()];
    writeLocalCache(nextLocal);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('astro-labels-updated', { detail: nextLocal }));
    }
  }
  return nextLocal;
}
