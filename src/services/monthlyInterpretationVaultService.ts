import { ManufacturedEventItem } from '../components/EventManufacturingEngine';

export type MonthlyInterpretationMode = 'standard' | 'classic';

export interface MonthlyInterpretationRecordMeta {
  id: string;
  year: number;
  month: number; // 0..11
  monthLabel: string;
  mode: MonthlyInterpretationMode;
  isProtected: boolean;
  model: string | null;
  executionTimeMs: number | null;
  eventCount: number;
  inferredCount: number;
  hasNarrative: boolean;
  scenarioCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface MonthlyInterpretationRecord extends MonthlyInterpretationRecordMeta {
  dashaLabel?: string;
  events?: ManufacturedEventItem[];
  inferredEvents?: ManufacturedEventItem[];
  scenarioNarrative?: string;
  scenarios?: string[];
}

export function buildMonthlyInterpretationId(
  year: number,
  month: number,
  mode: MonthlyInterpretationMode
): string {
  return `${Number(year)}-${String(Number(month)).padStart(2, '0')}:${mode}`;
}

export async function loadProfileMonthlyInterpretations(personId: string): Promise<{
  success: boolean;
  vaultEnabled: boolean;
  items: MonthlyInterpretationRecord[];
  error?: string;
}> {
  const res = await fetch(`/api/monthly-interpretations?person_id=${encodeURIComponent(personId)}`);
  const data = await res.json();
  if (!res.ok || !data?.success) {
    return {
      success: false,
      vaultEnabled: false,
      items: [],
      error: data?.error || 'Failed to load saved monthly interpretations.'
    };
  }
  return {
    success: true,
    vaultEnabled: Boolean(data.vaultEnabled),
    items: Array.isArray(data.items) ? data.items : []
  };
}

export async function saveProfileMonthlyInterpretation(params: {
  personId: string;
  year: number;
  month: number;
  monthLabel: string;
  mode: MonthlyInterpretationMode;
  model: string | null;
  executionTimeMs: number | null;
  dashaLabel: string;
  events: ManufacturedEventItem[];
  inferredEvents?: ManufacturedEventItem[];
  scenarioNarrative?: string;
  scenarios?: string[];
}): Promise<{
  success: boolean;
  vaultEnabled?: boolean;
  savedRecord?: MonthlyInterpretationRecord;
  items?: MonthlyInterpretationRecord[];
  unlockToken?: string;
  expiresAt?: number;
  error?: string;
}> {
  const res = await fetch('/api/monthly-interpretations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      person_id: params.personId,
      year: params.year,
      month: params.month,
      month_label: params.monthLabel,
      mode: params.mode,
      model: params.model,
      execution_time_ms: params.executionTimeMs,
      dasha_label: params.dashaLabel,
      events: params.events,
      inferred_events: params.mode === 'classic' ? params.inferredEvents || [] : [],
      scenario_narrative: params.mode === 'classic' ? params.scenarioNarrative || '' : '',
      scenarios: params.mode === 'classic' ? params.scenarios || [] : []
    })
  });
  return res.json();
}

export async function unlockMonthlyInterpretation(params: {
  personId: string;
  recordId: string;
  method: 'totp' | 'passphrase';
  credential: string;
}): Promise<{
  success: boolean;
  unlockToken?: string;
  expiresAt?: number;
  method?: 'totp' | 'passphrase';
  item?: MonthlyInterpretationRecord;
  error?: string;
}> {
  const res = await fetch('/api/monthly-interpretations/unlock', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      person_id: params.personId,
      record_id: params.recordId,
      method: params.method,
      credential: params.credential
    })
  });
  return res.json();
}

export async function lockMonthlyInterpretation(unlockToken: string): Promise<void> {
  if (!unlockToken) return;
  try {
    await fetch('/api/monthly-interpretations/lock', {
      method: 'POST',
      headers: { Authorization: `Bearer ${unlockToken}` }
    });
  } catch {}
}

export async function protectMonthlyInterpretation(
  personId: string,
  recordId: string
): Promise<{
  success: boolean;
  items?: MonthlyInterpretationRecord[];
  error?: string;
}> {
  const res = await fetch('/api/monthly-interpretations/protect', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      person_id: personId,
      record_id: recordId
    })
  });
  return res.json();
}

export async function deleteMonthlyInterpretation(params: {
  personId: string;
  recordId: string;
  method?: 'totp' | 'passphrase';
  credential?: string;
  unlockToken?: string;
}): Promise<{
  success: boolean;
  requiresAuth?: boolean;
  items?: MonthlyInterpretationRecord[];
  error?: string;
}> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (params.unlockToken) {
    headers['Authorization'] = `Bearer ${params.unlockToken}`;
  }
  const res = await fetch('/api/monthly-interpretations', {
    method: 'DELETE',
    headers,
    body: JSON.stringify({
      person_id: params.personId,
      record_id: params.recordId,
      method: params.method || 'totp',
      credential: params.credential || ''
    })
  });
  return res.json();
}
