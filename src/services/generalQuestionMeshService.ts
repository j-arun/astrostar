import { DashaIntervalItem } from '../data/apiService';
import { NatalPlacement, PersonMaster } from '../data/horoscopeData';
import { getGrahaTransitPosition } from '../data/transitEphemeris';
import { CALIBRATED_ASHTAKAVARGA_001ME, SHADBALA_STRENGTHS_001ME, isChartSignature001ME } from '../data/vargaAndStrengthData';
import {
  evaluateLifetimeNatalWindows,
  evaluateNatalDashaPromise,
  getSignDignity,
  LifetimeNatalEvaluation,
  NatalDashaPromiseEvaluation,
  NatalMdOption,
  NatalPersonProfileInput,
  NatalPlacementRow,
  NatalV1EnrichmentInput,
  scorePlanetGeneralStrength,
  SIGN_LORD_EN
} from './natalDashaPromiseEngine';
import {
  NatalDashaAiSynthesisResult,
  runNatalDashaAISynthesis
} from './natalDashaPromptBuilder';
import {
  buildKpChartModel,
  buildKpChronologicalDbaSections,
  formatKpModelBlocks,
  getKpConfidenceAndMissingRulesBlock,
  KpChartModel
} from './kpAstrologyEngine';

export type GeneralQuestionProviderId = 'gemini_pro' | 'claude_fable';
export type GeneralQuestionSystemId = 'parashara_jaimini' | 'kp_system';
export type GeneralQuestionSlotId = 'gemini_pro' | 'claude_fable' | 'kp_gemini_pro' | 'kp_claude_fable';
export type QuestioningMode = 'general' | 'contextual';

export interface ContextualWeightageFactor {
  label: string;
  category: string;
  maxWeight: number;
  earnedWeight: number;
  satisfied: boolean;
  note: string;
}

export type ContextualDeliveryBand = 'CLEAR' | 'FLUCTUATING' | 'NO_GUARANTEE';

export interface ContextualRevisitEntry {
  revisitedAt: string;
  previousPct: number;
  previousDecision: 'YES' | 'NO';
  newPct: number;
  newDecision: 'YES' | 'NO';
  modelVersion?: string;
}

export interface ContextualStage1Summary {
  natalPromisePct: number;
  natalPassed: boolean;
  dashaBhuktiPct: number;
  dashaPassed: boolean;
  gatePassed: boolean;
  failedReason?: string;
  activeMdLord?: string;
  activeAdLord?: string;
  activePdLord?: string;
  mdStrengthPct?: number;
  adStrengthPct?: number;
  pdStrengthPct?: number;
  weightedLordPct?: number;
  mdDrishtiSummary?: string;
  adDrishtiSummary?: string;
  pdDrishtiSummary?: string;
  drishtiAuditSummary?: string;
  aspectedByJupiterOnActive?: boolean;
  aspectedByLagnaLordOnActive?: boolean;
}

export interface ContextualStage2Summary {
  slowGrahasPct: number;
  innerGrahasPct: number;
  baseTransitPct: number;
  doubleLockActive: boolean;
  doubleLockBonusPts: number;
  doubleLockReason?: string;
  transitDeliveryPct: number;
  deliveryBand: ContextualDeliveryBand;
  deliveryLabel: string;
  jupiterGocharaScorePct?: number;
  jupiterGocharaStrong?: boolean;
  jupiterGocharaSummary?: string;
}

export interface ContextualVerdictSummary {
  askedDate: string;
  horizonEndDate: string;
  currentDashaLabel: string;
  decision: 'YES' | 'NO';
  probabilityPct: number;
  totalWeightageMax: number;
  earnedWeightage: number;
  satisfiedHalfWeightage: boolean;
  weightageStatusLabel: string;
  peakTriggerWindow?: string;
  summaryLine?: string;
  factors: ContextualWeightageFactor[];
  modelVersion?: 'v2_two_stage';
  stage1?: ContextualStage1Summary;
  stage2?: ContextualStage2Summary;
  revisitedAt?: string;
  revisitedFromPct?: number;
  revisitedFromDecision?: 'YES' | 'NO';
  revisitHistory?: ContextualRevisitEntry[];
}

export function resolveGeneralQuestionSlot(
  systemId: GeneralQuestionSystemId,
  providerId: GeneralQuestionProviderId
): GeneralQuestionSlotId {
  if (systemId === 'kp_system') {
    return providerId === 'claude_fable' ? 'kp_claude_fable' : 'kp_gemini_pro';
  }
  return providerId;
}

export interface Stage1BlueprintWindow {
  id: string;
  rank: number;
  mdLord: string;
  adLord: string;
  startDate: string;
  endDate: string;
  idealPct: number;
  headline: string;
  recipeSummary: string;
  requiredSlowPlanets: string;
  retroVsDirectNote: string;
  starLordCondition: string;
  fastTriggers: string;
  dealBreaker: string;
}

export interface Stage2WindowValidation {
  windowId: string;
  mdLord: string;
  adLord: string;
  startDate: string;
  endDate: string;
  idealPct: number;
  adjustedPct: number | null;
  verdict: string;
  peakSubWindow: string;
  answerMarkdown: string;
  realSkySummaryText: string;
  modelUsed: string;
  executionTimeMs: number;
  validatedAt: string;
  promptUsed?: string;
  systemInstructionUsed?: string;
  tokenTelemetry?: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
  };
}

export type VerdictChatIntent = 'more_info' | 'what_if' | 'clarify';
export type VerdictShiftStatus = 'STAYS' | 'REFINED' | 'SHIFTED';

export interface VerdictChatTurn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  intentTag?: VerdictChatIntent;
  createdAt: string;
  modelUsed?: string;
  executionTimeMs?: number;
  verdictShift?: VerdictShiftStatus | null;
  updatedPct?: number | null;
  promptUsed?: string;
  systemInstructionUsed?: string;
  tokenTelemetry?: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
  };
}

export interface GeneralQuestionSlotResult extends NatalDashaAiSynthesisResult {
  savedAt?: string;
  promptUsed?: string;
  systemInstructionUsed?: string;
  zeroTransitsVerified: boolean;
  displayMarkdown: string;
  finalVerdict?: string;
  parsedWindows: Stage1BlueprintWindow[];
  validationsByWindowId: Record<string, Stage2WindowValidation>;
  contextualSummary?: ContextualVerdictSummary;
  contextualSkySummary?: string;
  chatThread?: VerdictChatTurn[];
}

export interface SavedGeneralQuestionItem {
  id: string;
  question: string;
  questionMode?: QuestioningMode;
  askedDate?: string;
  horizonEndDate?: string;
  createdAt: string;
  updatedAt: string;
  slots: Partial<Record<GeneralQuestionSlotId, GeneralQuestionSlotResult>>;
  isProtected?: boolean;
  resolvedSlots?: GeneralQuestionSlotId[];
  auditedCount?: number;
}

export interface ProfileVaultStatus {
  personId: string;
  enabled: boolean;
  hasPendingSetup: boolean;
  updatedAt: string | null;
  protectedProfiles: string[];
}

export interface GeneralQuestionComputedContext {
  personId: string;
  systemId: GeneralQuestionSystemId;
  question: string;
  profile: NatalPersonProfileInput;
  placements: NatalPlacement[];
  dashaTree: NatalMdOption[];
  evaluation: NatalDashaPromiseEvaluation;
  lifetimeEval: LifetimeNatalEvaluation;
  kpModel: KpChartModel;
  prompt: string;
  systemInstruction: string;
  zeroTransitsVerified: boolean;
  approxTokens: number;
}

const GENERAL_Q_STORAGE_KEY = 'astro_general_questions_v1';

export function formatGeneralPromptForCopy(systemInstruction: string, prompt: string): string {
  const sys = (systemInstruction || '').trim();
  const usr = (prompt || '').trim();
  if (!sys) return usr;
  return `[SYSTEM INSTRUCTION]\n${sys}\n\n[USER PROMPT]\n${usr}`;
}

export function loadCachedGeneralQuestionsMap(): Record<string, SavedGeneralQuestionItem[]> {
  try {
    if (typeof window === 'undefined') return {};
    const raw = localStorage.getItem(GENERAL_Q_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeCachedGeneralQuestions(personId: string, items: SavedGeneralQuestionItem[]): void {
  try {
    if (typeof window === 'undefined') return;
    // CRITICAL: Never cache protected questions in localStorage.
    const openOnly = items.filter(q => !q.isProtected);
    const all = loadCachedGeneralQuestionsMap();
    if (openOnly.length === 0) {
      delete all[personId];
    } else {
      all[personId] = openOnly;
    }
    if (Object.keys(all).length === 0) {
      localStorage.removeItem(GENERAL_Q_STORAGE_KEY);
    } else {
      localStorage.setItem(GENERAL_Q_STORAGE_KEY, JSON.stringify(all));
    }
  } catch {}
}

export async function loadProfileGeneralQuestions(personId: string): Promise<SavedGeneralQuestionItem[]> {
  const cached = (loadCachedGeneralQuestionsMap()[personId] || []).filter(q => !q.isProtected);
  try {
    const res = await fetch(`/api/general-questions?person_id=${encodeURIComponent(personId)}`);
    if (res.ok) {
      const data = await res.json();
      const serverList: SavedGeneralQuestionItem[] = Array.isArray(data?.questions) ? data.questions : [];
      writeCachedGeneralQuestions(personId, serverList);
      return serverList;
    }
  } catch {}
  return cached;
}

export interface SaveGeneralQuestionResult {
  questions: SavedGeneralQuestionItem[];
  unlockToken?: string;
  expiresAt?: number;
  error?: string;
}

export async function saveProfileGeneralQuestion(
  personId: string,
  item: SavedGeneralQuestionItem,
  options?: { unlockToken?: string; protect?: boolean }
): Promise<SaveGeneralQuestionResult> {
  const shouldProtect = Boolean(options?.protect || item.isProtected);
  if (!shouldProtect) {
    const cached = (loadCachedGeneralQuestionsMap()[personId] || []).filter(q => !q.isProtected);
    const idx = cached.findIndex(q => q.id === item.id);
    const optimistic = idx >= 0 ? cached.map((q, i) => (i === idx ? item : q)) : [item, ...cached];
    writeCachedGeneralQuestions(personId, optimistic);
  }

  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (options?.unlockToken) {
      headers['Authorization'] = `Bearer ${options.unlockToken}`;
    }
    const res = await fetch('/api/general-questions', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        person_id: personId,
        question_item: { ...item, isProtected: shouldProtect },
        protect: shouldProtect
      })
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && Array.isArray(data?.questions)) {
      writeCachedGeneralQuestions(personId, data.questions);
      return {
        questions: data.questions,
        unlockToken: data.unlockToken,
        expiresAt: data.expiresAt
      };
    }
    return {
      questions: shouldProtect ? [] : (loadCachedGeneralQuestionsMap()[personId] || []),
      error: data?.error || 'Could not save question.'
    };
  } catch (err: any) {
    return {
      questions: shouldProtect ? [] : (loadCachedGeneralQuestionsMap()[personId] || []),
      error: err?.message || 'Network error while saving question.'
    };
  }
}

export async function deleteProfileGeneralQuestion(
  personId: string,
  questionId: string,
  unlockToken?: string
): Promise<SavedGeneralQuestionItem[]> {
  const cached = (loadCachedGeneralQuestionsMap()[personId] || []).filter(q => !q.isProtected);
  const optimistic = cached.filter(q => q.id !== questionId);
  writeCachedGeneralQuestions(personId, optimistic);

  try {
    const headers: Record<string, string> = {};
    if (unlockToken) headers['Authorization'] = `Bearer ${unlockToken}`;
    const res = await fetch(
      `/api/general-questions?person_id=${encodeURIComponent(personId)}&question_id=${encodeURIComponent(questionId)}`,
      { method: 'DELETE', headers }
    );
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data?.questions)) {
        writeCachedGeneralQuestions(personId, data.questions);
        return data.questions;
      }
    }
  } catch {}
  return optimistic;
}

export async function deleteAllProfileGeneralQuestions(personId: string): Promise<SavedGeneralQuestionItem[]> {
  writeCachedGeneralQuestions(personId, []);
  try {
    await fetch(
      `/api/general-questions?person_id=${encodeURIComponent(personId)}&all=1`,
      { method: 'DELETE' }
    );
  } catch {}
  return [];
}

// -----------------------------------------------------------------------------
// PER-PROFILE AUTHENTICATOR & RECOVERY PASSPHRASE API HELPERS
// -----------------------------------------------------------------------------

export async function getProfileVaultStatus(personId: string): Promise<ProfileVaultStatus> {
  const res = await fetch(`/api/profile-security?person_id=${encodeURIComponent(personId)}`);
  if (!res.ok) {
    return { personId, enabled: false, hasPendingSetup: false, updatedAt: null, protectedProfiles: [] };
  }
  const data = await res.json();
  return {
    personId: data.personId || personId,
    enabled: Boolean(data.enabled),
    hasPendingSetup: Boolean(data.hasPendingSetup),
    updatedAt: data.updatedAt || null,
    protectedProfiles: Array.isArray(data.protectedProfiles) ? data.protectedProfiles : []
  };
}

export async function beginProfileVaultEnrollment(params: {
  personId: string;
  passphrase: string;
  label?: string;
  existingPassphrase?: string;
}): Promise<{
  success: boolean;
  qrDataUrl?: string;
  secretBase32?: string;
  isRePair?: boolean;
  error?: string;
}> {
  const res = await fetch('/api/profile-security/setup-begin', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      person_id: params.personId,
      passphrase: params.passphrase,
      label: params.label,
      existing_passphrase: params.existingPassphrase
    })
  });
  return res.json();
}

export async function confirmProfileVaultEnrollment(
  personId: string,
  totpCode: string
): Promise<{ success: boolean; enabled?: boolean; protectedProfiles?: string[]; error?: string }> {
  const res = await fetch('/api/profile-security/setup-confirm', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ person_id: personId, totp_code: totpCode })
  });
  return res.json();
}

export async function unlockProtectedGeneralQuestion(params: {
  personId: string;
  questionId: string;
  method: 'totp' | 'passphrase';
  credential: string;
}): Promise<{
  success: boolean;
  unlockToken?: string;
  expiresAt?: number;
  method?: 'totp' | 'passphrase';
  questionItem?: SavedGeneralQuestionItem;
  error?: string;
}> {
  const res = await fetch('/api/general-questions/unlock', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      person_id: params.personId,
      question_id: params.questionId,
      method: params.method,
      credential: params.credential
    })
  });
  return res.json();
}

export async function lockProtectedGeneralQuestion(unlockToken: string): Promise<void> {
  if (!unlockToken) return;
  try {
    await fetch('/api/general-questions/lock', {
      method: 'POST',
      headers: { Authorization: `Bearer ${unlockToken}` }
    });
  } catch {}
}

export async function protectExistingGeneralQuestion(
  personId: string,
  questionId: string
): Promise<{ success: boolean; questions?: SavedGeneralQuestionItem[]; error?: string }> {
  const res = await fetch('/api/general-questions/protect', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ person_id: personId, question_id: questionId })
  });
  const data = await res.json();
  if (res.ok && Array.isArray(data?.questions)) {
    writeCachedGeneralQuestions(personId, data.questions);
  }
  return data;
}

export async function unprotectGeneralQuestion(params: {
  personId: string;
  questionId: string;
  unlockToken?: string;
  method?: 'totp' | 'passphrase';
  credential?: string;
}): Promise<{ success: boolean; questions?: SavedGeneralQuestionItem[]; error?: string }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (params.unlockToken) headers['Authorization'] = `Bearer ${params.unlockToken}`;
  const res = await fetch('/api/general-questions/unprotect', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      person_id: params.personId,
      question_id: params.questionId,
      method: params.method,
      credential: params.credential
    })
  });
  const data = await res.json();
  if (res.ok && Array.isArray(data?.questions)) {
    writeCachedGeneralQuestions(params.personId, data.questions);
  }
  return data;
}

/**
 * Extracts the structured candidate windows block from Stage 1 LLM output
 * while stripping the raw JSON fence from the editorial display Markdown.
 */
export function extractFinalVerdict(markdown: string, jsonVerdict?: string): string {
  const cleanJson = String(jsonVerdict || '').trim();
  if (cleanJson) {
    return cleanJson
      .split(/\r?\n/)
      .map(l => l.trim())
      .filter(Boolean)
      .slice(0, 5)
      .join('\n');
  }
  const text = String(markdown || '').trim();
  if (!text) return '';

  // Try explicit Final Verdict heading first
  const verdictMatch = text.match(/#{1,3}\s*(?:\d+\.\s*)?Final\s+Verdict[^\n]*\n+([\s\S]*?)(?=\n#{1,3}\s|\n```|$)/i);
  if (verdictMatch && verdictMatch[1]) {
    const lines = verdictMatch[1]
      .split(/\r?\n/)
      .map(l => l.replace(/^[-*•]\s*/, '').replace(/\*\*/g, '').trim())
      .filter(Boolean)
      .slice(0, 5);
    if (lines.length > 0) return lines.join('\n');
  }

  // Fallback for previously saved reports: grab the opening Natal Promise Gate lines
  const gateMatch = text.match(/#{1,3}\s*(?:\d+\.\s*)?(?:Natal\s+Promise|Executive\s+Summary|Verdict)[^\n]*\n+([\s\S]*?)(?=\n#{1,3}\s|\n```|$)/i);
  if (gateMatch && gateMatch[1]) {
    const lines = gateMatch[1]
      .split(/\r?\n/)
      .map(l => l.replace(/^[-*•]\s*/, '').replace(/\*\*/g, '').trim())
      .filter(Boolean)
      .slice(0, 5);
    if (lines.length > 0) return lines.join('\n');
  }

  return '';
}

export function parseStage1WindowsFromMarkdown(rawMarkdown: string): {
  displayMarkdown: string;
  finalVerdict: string;
  parsedWindows: Stage1BlueprintWindow[];
} {
  let clean = (rawMarkdown || '').trim();
  let parsedWindows: Stage1BlueprintWindow[] = [];
  let jsonVerdict = '';

  const jsonBlockRegex = /```(?:json|windows_json)\s*\n([\s\S]*?)```/gi;
  let match: RegExpExecArray | null = null;
  let lastMatchFull = '';
  let lastMatchJson = '';

  while ((match = jsonBlockRegex.exec(clean)) !== null) {
    const body = (match[1] || '').trim();
    if (body.includes('"mdLord"') || body.includes('"startDate"') || body.includes('"idealPct"')) {
      lastMatchFull = match[0];
      lastMatchJson = body;
    }
  }

  if (lastMatchJson) {
    try {
      const rawParsed = JSON.parse(lastMatchJson);
      if (typeof rawParsed?.finalVerdict === 'string') {
        jsonVerdict = rawParsed.finalVerdict;
      }
      const arr = Array.isArray(rawParsed)
        ? rawParsed
        : Array.isArray(rawParsed?.windows)
        ? rawParsed.windows
        : [];
      parsedWindows = arr
        .slice(0, 6)
        .map((w: any, i: number): Stage1BlueprintWindow => ({
          id: String(w.id || `w-${i + 1}-${String(w.mdLord || '').toLowerCase()}-${String(w.adLord || '').toLowerCase()}`).replace(/[^a-zA-Z0-9_-]/g, ''),
          rank: Number(w.rank) || i + 1,
          mdLord: String(w.mdLord || '').trim() || 'Unknown',
          adLord: String(w.adLord || '').trim() || 'Unknown',
          startDate: String(w.startDate || '').slice(0, 10),
          endDate: String(w.endDate || '').slice(0, 10),
          idealPct: Math.min(100, Math.max(0, Number(w.idealPct) || 75)),
          headline: String(w.headline || `${w.mdLord} – ${w.adLord} Trigger Window`).trim(),
          recipeSummary: String(w.recipeSummary || '').trim(),
          requiredSlowPlanets: String(w.requiredSlowPlanets || '').trim(),
          retroVsDirectNote: String(w.retroVsDirectNote || '').trim(),
          starLordCondition: String(w.starLordCondition || '').trim(),
          fastTriggers: String(w.fastTriggers || '').trim(),
          dealBreaker: String(w.dealBreaker || '').trim()
        }))
        .filter((w: Stage1BlueprintWindow) => /^\d{4}-\d{2}-\d{2}$/.test(w.startDate) && /^\d{4}-\d{2}-\d{2}$/.test(w.endDate));

      if (parsedWindows.length > 0 && lastMatchFull) {
        clean = clean.replace(lastMatchFull, '').replace(/\n*###?\s*(?:Machine|Structured|JSON)[\s\S]*$/i, '').trim();
      }
    } catch {
      // Fallback below if LLM emitted slightly malformed JSON
    }
  }

  const finalVerdict = extractFinalVerdict(clean, jsonVerdict);
  return { displayMarkdown: clean, finalVerdict, parsedWindows };
}

/**
 * Extracts adjustedPct, verdict, and peakSubWindow from Stage 2 Real-Sky Validation response.
 */
function parseStage2SummaryFromMarkdown(rawMarkdown: string): {
  displayMarkdown: string;
  adjustedPct: number | null;
  verdict: string;
  peakSubWindow: string;
} {
  let clean = (rawMarkdown || '').trim();
  let adjustedPct: number | null = null;
  let verdict = 'Validated';
  let peakSubWindow = '';

  const blockRegex = /```(?:json|validation_json)\s*\n([\s\S]*?)```/gi;
  let match: RegExpExecArray | null = null;
  let foundBlock = '';
  let foundJson = '';
  while ((match = blockRegex.exec(clean)) !== null) {
    const body = (match[1] || '').trim();
    if (body.includes('"adjustedPct"') || body.includes('"verdict"')) {
      foundBlock = match[0];
      foundJson = body;
    }
  }

  if (foundJson) {
    try {
      const obj = JSON.parse(foundJson);
      if (typeof obj.adjustedPct === 'number' && Number.isFinite(obj.adjustedPct)) {
        adjustedPct = Math.min(100, Math.max(0, Math.round(obj.adjustedPct)));
      }
      if (obj.verdict) verdict = String(obj.verdict).trim();
      if (obj.peakSubWindow) peakSubWindow = String(obj.peakSubWindow).trim();
      clean = clean.replace(foundBlock, '').trim();
    } catch {}
  }

  if (adjustedPct === null) {
    const pctMatch = clean.match(/Adjusted(?:\s+Reality)?\s*(?:Score|Probability|%)[:\s*]+(\d{1,3})\s*%/i);
    if (pctMatch) {
      adjustedPct = Math.min(100, Math.max(0, parseInt(pctMatch[1], 10)));
    }
  }

  return { displayMarkdown: clean, adjustedPct, verdict, peakSubWindow };
}

/**
 * STAGE 1: Build a STRICTLY TRANSIT-FREE (Zero Ephemeris / Zero Gochara) Blueprint Prompt.
 * Orders nearest active/upcoming windows with highest possibility FIRST (max 6).
 * Explicitly demands Direct vs. Retrograde vs. Adisara permutations + Nakshatra/Star-Lord rules.
 */
export function buildGeneralQuestionStage1Context(params: {
  personId: string;
  systemId: GeneralQuestionSystemId;
  question: string;
  profile: Partial<PersonMaster> & { person_id: string };
  placements: NatalPlacement[];
  apiIntervals?: DashaIntervalItem[];
  enrichment?: NatalV1EnrichmentInput;
}): GeneralQuestionComputedContext {
  const { personId, systemId, question, profile, placements, apiIntervals, enrichment } = params;
  const cleanQuestion = question.trim();

  const { dashaTree, evaluation } = evaluateNatalDashaPromise({
    personId,
    profile: profile as NatalPersonProfileInput,
    placements: placements as NatalPlacementRow[],
    apiIntervals,
    enrichment
  });

  const todayIso = new Date().toISOString().slice(0, 10);
  const lifetimeEval = evaluateLifetimeNatalWindows(evaluation, dashaTree, todayIso);
  const rawPlacements = placements as NatalPlacementRow[];
  const lagnaIdx = evaluation.lagnaIdx;
  const moonIdx = evaluation.moonIdx;
  const is001 = personId === '001ME' || isChartSignature001ME(lagnaIdx, moonIdx, rawPlacements);

  const kpModel = buildKpChartModel(evaluation, rawPlacements, {
    kpSnapshot: enrichment?.kpSnapshot,
    profile: profile as any
  });

  // Collect ACTIVE & UPCOMING Dasha-Bhukti windows ordered chronologically (nearest first)
  // Cap at next ~32 AD windows (~30–40 years) so LLM clearly sees nearest-to-future timeline
  const upcomingAds = lifetimeEval.chronologicalAds
    .filter(ad => ad.endDate >= todayIso)
    .slice(0, 32);

  const upcomingSpineLines = upcomingAds.map(ad => {
    const tag = ad.startDate <= todayIso ? 'ACTIVE' : 'UPCOMING';
    return `- [${tag}] ${ad.mdLord} MD > ${ad.adLord} AD (${ad.startDate} to ${ad.endDate}) | ${ad.sambandhaLabel} | Car:${ad.careerScore}% Fin:${ad.financeScore}% Mar:${ad.marriageScore}% House:${ad.houseScore}% Risk:${ad.watchOutScore}%`;
  });

  const d1Lines = Object.values(evaluation.planetsD1).map(p => {
    const flags: string[] = [];
    if (p.isRetro) flags.push('R');
    if (p.dignity) flags.push(p.dignity);
    if (p.hasNeechaBhanga) flags.push('NB');
    if (p.isCombust) flags.push('Comb');
    return `${p.planet} | ${p.signName} | L${p.hLagna}/M${p.hMoon} | ${p.degStr} | ${p.nakshatra} P${p.pada}${flags.length ? ` | ${flags.join(',')}` : ''}`;
  });

  const vargaSummaries = ['D2', 'D4', 'D7', 'D9', 'D10', 'D11', 'D12', 'D30']
    .map(k => {
      const v = evaluation.vargas[k];
      if (!v) return null;
      const occ = (v.houses || [])
        .filter(h => Array.isArray(h.planets) && h.planets.length > 0)
        .map(h => `H${h.house}(${h.sign}):${h.planets.join(',')}`)
        .join(' | ');
      return `${k} (Lagna ${v.lagnaSign}): ${occ || 'Empty'}`;
    })
    .filter(Boolean) as string[];

  const savMap = is001 ? CALIBRATED_ASHTAKAVARGA_001ME?.savTotalPoints : evaluation.ashtakavarga?.savTotalPoints;
  const savLine = savMap
    ? Object.entries(savMap)
        .map(([idx, pts]) => `S${idx}:${pts}`)
        .join(' | ')
    : '';

  const shadbalaRows = is001 && SHADBALA_STRENGTHS_001ME
    ? Object.entries(SHADBALA_STRENGTHS_001ME).map(([pl, val]: [string, any]) => `${pl}:${val.rupas ?? val.totalRupas ?? val}`)
    : (evaluation.shadbalaEntries || []).map(s => `${s.planet}:${s.total} (${s.ratio},${s.status})`);

  const stage1OutputLaw = [
    'STAGE 1 BLIND-BLUEPRINT LAW (ZERO REAL TRANSIT DATA PROVIDED):',
    'You are intentionally NOT given live ephemeris/transit sky data in Stage 1.',
    'Think like a master classical astrologer from first principles:',
    '0. **MANDATORY OPENING — `## Final Verdict` (STRICTLY 4 to 5 LINES MAXIMUM)**: Start your response with a `## Final Verdict` section containing a direct, plain-English bottom-line answer to the user\'s question in **4 to 5 short lines maximum** (direct Yes / Conditional / Delayed / No stance, core natal reason, strongest nearest window, and key condition/caveat). No filler.',
    '1. Next, deliver a crisp, honest **Natal Promise Gate** answering the question (Strong / Conditional / Delayed / Weak + exact structural proof).',
    '2. Select **up to 6 (maximum 6) candidate Dasha-Bhukti (MD > AD) windows** from the ACTIVE/UPCOMING spine, **STRICTLY ordered with the NEAREST HIGHEST-POSSIBILITY windows FIRST**.',
    '3. For EACH of the up to 6 windows, construct the complete **Conditional Transit "Mesh" Permutation & Combination Recipe** — explicitly explaining:',
    '   - **Ideal Guru (Jupiter) + Shani (Saturn) Double-Transit**: exact signs/houses/aspects required.',
    '   - **Rahu / Ketu nodal trigger** houses & roles (accelerator vs complication).',
    '   - **Motion Permutations (CRITICAL)**: Clearly contrast **Direct (Normal) motion vs. Retrograde (Vakra) motion vs. Adisara (fast)** — e.g., what changes if Jupiter/Saturn/Mars is Retrograde vs Direct inside this window (does Retrograde amplify, revisit/delay, unlock, or weaken the result?).',
    '   - **Nakshatra / Star-Lord & Sub-Lord Condition**: ideal transit stars/star-lords that ignite the window.',
    '   - **Fast-Planet Ignition Triggers**: Mars, Venus, Mercury, Sun signing/manifestation houses.',
    '   - **Deal-Breaker / Conflict Sky**: exact planetary placement or motion that collapses the % down.',
    '   - **Theoretical Ceiling %** (e.g., 85–95% if the full mesh locks in).',
    '4. Explain **what happens in Stage 2** (which single factor we must verify against the real sky first for each window).',
    '5. At the VERY END of your response, append ONE clean fenced `json` block listing the `finalVerdict` (4–5 concise lines max) and those exact up to 6 windows so our app can build individual **Stage 2: Delivery Capability** cards:',
    '```json',
    '{"finalVerdict":"4 to 5 concise lines giving the direct verdict on the question.","windows":[{"id":"w1","rank":1,"mdLord":"Venus","adLord":"Saturn","startDate":"YYYY-MM-DD","endDate":"YYYY-MM-DD","idealPct":90,"headline":"Short crisp title","recipeSummary":"2-line summary of the ideal sky mesh","requiredSlowPlanets":"Exact signs/houses for Jupiter, Saturn, Rahu, Ketu","retroVsDirectNote":"Explicit contrast: Normal/Direct vs Retrograde(Vakra) vs Adisara impact","starLordCondition":"Ideal transit Nakshatra/Star-Lord triggers","fastTriggers":"Mars/Venus/Mercury/Sun trigger houses","dealBreaker":"What kills or lowers the %"}]}',
    '```',
    'CRITICAL: Use EXACT `startDate` and `endDate` copied verbatim from `[ACTIVE & UPCOMING DASHA-BHUKTI SPINE]`. Do NOT claim you already checked real-time transits.'
  ].join('\n');

  let systemInstruction = '';
  let prompt = '';

  if (systemId === 'kp_system') {
    const kpChrono = buildKpChronologicalDbaSections({
      kpModel,
      lifetimeEval,
      dashaTree,
      todayIso,
      nearTermMonths: 36
    });
    systemInstruction =
      'You are an Expert Krishnamurti Paddhati (KP) Master Astrologer designing a Blind Two-Stage Hypothesis Blueprint. You receive ZERO real transit/ephemeris data. Reason strictly from KP 12 Placidus Cusps, Cuspal Sub-Lords, 4-Step ABCD Significators, and the upcoming Vimshottari DBA spine. Output a crystal-clear theoretical conditional transit mesh (including Star-Lord, Sub-Lord, Direct vs Retrograde vs Adisara permutations) for up to 6 nearest high-possibility Dasha-Bhukti windows, plus the final JSON window index.';

    prompt = [
      `[STAGE 1 — BLIND KP BLUEPRINT · ZERO TRANSITS SUPPLIED]`,
      `Reference Today: ${todayIso}`,
      `KP Lagna: ${kpModel.lagnaInfo.signName} ${kpModel.lagnaInfo.degInSignStr} (StarL:${kpModel.lagnaInfo.starLord} / SubL:${kpModel.lagnaInfo.subLord}) | Janma Rashi: ${evaluation.moonSign} | Janma Star: ${evaluation.janmaStar}`,
      `Ayanamsa: ${kpModel.ayanamsaLabel} | Basis: ${kpModel.hasExactPlacidus ? 'Exact Placidus Cusps' : 'Equal-House Fallback'}`,
      `[KP CONFIDENCE & GUARDRAIL]\n${getKpConfidenceAndMissingRulesBlock(kpModel)}`,
      `[KP CUSPS & 4-STEP ABCD SIGNIFICATORS]\n${formatKpModelBlocks(kpModel)}`,
      `[ACTIVE & UPCOMING DASHA-BHUKTI SPINE (SELECT UP TO 6 EXACT WINDOWS)]\n${upcomingSpineLines.join('\n')}`,
      `[KP DBA NOTES]\n${kpChrono.activeAndNearTermPdLines.join('\n')}`,
      `[OUTPUT INSTRUCTIONS]\n${stage1OutputLaw}`,
      `[USER GENERAL QUESTION]\n${cleanQuestion}`
    ].join('\n\n');
  } else {
    systemInstruction =
      'You are a Master Classical Parashara & Jaimini Vedic Astrologer designing a Blind Two-Stage Hypothesis Blueprint. You receive ZERO real transit/ephemeris data. Reason strictly from D1, D9, Divisional Vargas, SAV/BAV, Shadbala, Yogas/Doshas, Jaimini Karakas, and the upcoming Vimshottari MD-AD spine. Output a crystal-clear theoretical conditional transit mesh (explicitly contrasting Direct vs Retrograde vs Adisara motion & Nakshatra star-lord triggers) for up to 6 nearest high-possibility Dasha-Bhukti windows, plus the final JSON window index.';

    prompt = [
      `[STAGE 1 — BLIND PARASHARA & JAIMINI BLUEPRINT · ZERO TRANSITS SUPPLIED]`,
      `Reference Today: ${todayIso} | Lagna: ${evaluation.lagnaSign} (L1) | Janma Rashi: ${evaluation.moonSign} (M1) | Janma Star: ${evaluation.janmaStar}`,
      `[D1 PLACEMENTS]\n${d1Lines.join('\n')}`,
      `[DIVISIONAL CHARTS (D2..D30)]\n${vargaSummaries.join('\n')}`,
      savLine ? `[SARVASHTAKAVARGA (SAV)]\n${savLine}` : '',
      shadbalaRows.length ? `[SHADBALA]\n${shadbalaRows.join(' | ')}` : '',
      `[JAIMINI KARAKAS & ARUDHAS]\n${evaluation.jaiminiKarakas.map(k => `${k.rank}:${k.planet}(L${k.hL})`).join(' | ')} | ${evaluation.arudhas.slice(0, 8).map(a => `${a.label}:${a.signName}(L${a.hL})`).join(', ')}`,
      `[YOGAS & DOSHAS]\n${[...(evaluation.yogasAndDoshas?.rajaYogas || []).map(y => `- [RAJA] ${y.name}: ${y.condition}`), ...(evaluation.yogasAndDoshas?.generalYogas || []).map(y => `- [YOGA] ${y.name}: ${y.condition}`), ...(evaluation.yogasAndDoshas?.doshas || []).map(d => `- [DOSHA:${d.status}] ${d.name}`)].join('\n') || 'None'}`,
      `[ACTIVE & UPCOMING DASHA-BHUKTI SPINE (SELECT UP TO 6 EXACT WINDOWS)]\n${upcomingSpineLines.join('\n')}`,
      `[OUTPUT INSTRUCTIONS]\n${stage1OutputLaw}`,
      `[USER GENERAL QUESTION]\n${cleanQuestion}`
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  return {
    personId,
    systemId,
    question: cleanQuestion,
    profile: profile as NatalPersonProfileInput,
    placements,
    dashaTree,
    evaluation,
    lifetimeEval,
    kpModel,
    prompt,
    systemInstruction,
    zeroTransitsVerified: true,
    approxTokens: Math.round(prompt.length / 4)
  };
}

export async function runGeneralQuestionStage1(params: {
  providerId: GeneralQuestionProviderId;
  context: GeneralQuestionComputedContext;
  abortSignal?: AbortSignal;
}): Promise<GeneralQuestionSlotResult> {
  const res = await runNatalDashaAISynthesis({
    providerId: params.providerId,
    prompt: params.context.prompt,
    systemInstruction: params.context.systemInstruction,
    abortSignal: params.abortSignal
  });

  if (!res.success) {
    return {
      ...res,
      zeroTransitsVerified: true,
      displayMarkdown: '',
      parsedWindows: [],
      validationsByWindowId: {}
    };
  }

  const { displayMarkdown, finalVerdict, parsedWindows } = parseStage1WindowsFromMarkdown(res.answerMarkdown);
  return {
    ...res,
    savedAt: new Date().toISOString(),
    promptUsed: params.context.prompt,
    systemInstructionUsed: params.context.systemInstruction,
    zeroTransitsVerified: true,
    displayMarkdown,
    finalVerdict,
    parsedWindows,
    validationsByWindowId: {}
  };
}

/**
 * Computes REAL ephemeris transit spans across ONE specific Dasha-Bhukti window (`startDate` .. `endDate`).
 * Captures exact sign, house from Lagna & Moon, Nakshatra & Star-Lord, and motion (Normal / Vakra / Adisara)
 * for Jupiter, Saturn, Rahu, Ketu, and summarizes Mars/Sun/Venus/Mercury ingress highlights.
 */
export function buildRealSkyTimelineForWindow(params: {
  startDate: string;
  endDate: string;
  natalLagnaIdx: number;
  natalRashiIdx: number;
}): string {
  const { startDate, endDate, natalLagnaIdx, natalRashiIdx } = params;
  const startMs = Date.parse(`${startDate}T12:00:00Z`);
  const endMs = Date.parse(`${endDate}T12:00:00Z`);
  if (isNaN(startMs) || isNaN(endMs) || endMs < startMs) {
    return `Unable to scan ephemeris for invalid window ${startDate} to ${endDate}.`;
  }

  const totalDays = Math.max(1, Math.round((endMs - startMs) / 86400000));
  // Adaptive step so even a 3-year AD stays crisp & fast (~40-65 samples max)
  const stepDays = totalDays <= 180 ? 7 : totalDays <= 540 ? 14 : 21;
  const slowGrahas = ['Jupiter', 'Saturn', 'Rahu', 'Ketu', 'Mars'];

  const lines: string[] = [
    `REAL EPHEMERIS SKY SCAN: ${startDate} to ${endDate} (${totalDays} days, sampled every ${stepDays}d)`
  ];

  for (const graha of slowGrahas) {
    interface Span {
      signName: string;
      hL: number;
      hM: number;
      motion: string;
      nakshatra: string;
      starLord: string;
      start: string;
      end: string;
    }
    const spans: Span[] = [];

    for (let d = 0; d <= totalDays; d += stepDays) {
      const dt = new Date(startMs + Math.min(d, totalDays) * 86400000);
      const iso = dt.toISOString().slice(0, 10);
      const pos = getGrahaTransitPosition(graha, dt, natalLagnaIdx, natalRashiIdx);
      const signName = pos.transit_rashi_name.split(' ')[0];
      const hL = pos.relative_to_natal_lagna.house_number;
      const hM = pos.relative_to_natal_rashi.house_number;
      const motion =
        pos.motion_type === 'Adisara'
          ? 'Adisara'
          : pos.is_retrograde
          ? 'Retrograde(Vakra)'
          : 'Direct';
      const nakshatra = pos.graha_pada_chara.nakshatra_name;
      const starLord = pos.graha_pada_chara.nakshatra_lord.split(' ')[0];

      const prev = spans[spans.length - 1];
      if (!prev || prev.signName !== signName || prev.motion !== motion || (graha !== 'Mars' && prev.nakshatra !== nakshatra)) {
        spans.push({ signName, hL, hM, motion, nakshatra, starLord, start: iso, end: iso });
      } else {
        prev.end = iso;
      }
    }

    lines.push(`\n${graha}:`);
    // Cap Mars segments if very long so prompt stays super crisp
    const maxSegs = graha === 'Mars' ? 14 : 20;
    for (const s of spans.slice(0, maxSegs)) {
      lines.push(
        `  - ${s.start}..${s.end}: ${s.signName} (L${s.hL}/M${s.hM}) | Motion: ${s.motion} | Star: ${s.nakshatra} (StarL: ${s.starLord})`
      );
    }
    if (spans.length > maxSegs) {
      lines.push(`  ... (${spans.length - maxSegs} additional fast Mars segments inside window)`);
    }
  }

  return lines.join('\n');
}

/**
 * STAGE 2: Validate ONE SINGLE candidate Dasha-Bhukti window against the REAL ephemeris sky.
 * Designed strictly for single-window precision (Validate All runs these sequentially, one by one).
 */
export async function runStage2ValidateWindow(params: {
  providerId: GeneralQuestionProviderId;
  systemId: GeneralQuestionSystemId;
  question: string;
  window: Stage1BlueprintWindow;
  context: GeneralQuestionComputedContext;
  abortSignal?: AbortSignal;
}): Promise<{ validation?: Stage2WindowValidation; cancelled?: boolean; error?: string }> {
  const { providerId, systemId, question, window: targetWindow, context, abortSignal } = params;

  const realSkySummaryText = buildRealSkyTimelineForWindow({
    startDate: targetWindow.startDate,
    endDate: targetWindow.endDate,
    natalLagnaIdx: context.evaluation.lagnaIdx,
    natalRashiIdx: context.evaluation.moonIdx
  });

  const systemLabel = systemId === 'kp_system' ? 'KP System' : 'Parashara & Jaimini';
  const systemInstruction =
    `You are a razor-sharp ${systemLabel} Reality-Validation Auditor. In Stage 1, you hypothesized an ideal conditional transit "mesh" for ONE Dasha-Bhukti window without seeing the sky. NOW you are given the REAL ephemeris sky for that EXACT window. Be brutally honest and precise: audit EVERY match, EVERY partial hit, and EVERY conflict (especially Direct vs Retrograde(Vakra) vs Adisara motion and Nakshatra/Star-Lord hits), and recalculate the honest Reality-Adjusted % down or up from Stage 1's Ideal Ceiling %.`;

  const prompt = [
    `[STAGE 2 — SINGLE-WINDOW REAL-SKY VALIDATION AUDIT (${systemLabel.toUpperCase()})]`,
    `Original Question: ${question}`,
    `Chart Basis: Lagna ${context.evaluation.lagnaSign} (L1) | Janma Rashi ${context.evaluation.moonSign} (M1) | Janma Star ${context.evaluation.janmaStar}`,
    systemId === 'kp_system'
      ? `KP Reference: Lagna SubL=${context.kpModel.lagnaInfo.subLord} | 4th CSL=${context.kpModel.cusps[3]?.subLord} | 7th CSL=${context.kpModel.cusps[6]?.subLord} | 10th CSL=${context.kpModel.cusps[9]?.subLord} | 11th CSL=${context.kpModel.cusps[10]?.subLord}`
      : '',
    `[STAGE 1 HYPOTHESIS (BLIND IDEAL RECIPE FOR THIS ONE WINDOW)]\n- Rank #${targetWindow.rank}: ${targetWindow.mdLord} MD > ${targetWindow.adLord} AD (${targetWindow.startDate} to ${targetWindow.endDate})\n- Stage 1 Ideal Ceiling Probability: ${targetWindow.idealPct}%\n- Summary: ${targetWindow.recipeSummary || targetWindow.headline}\n- Required Slow Planets (Guru/Shani/Rahu/Ketu): ${targetWindow.requiredSlowPlanets || 'See recipe'}\n- Direct vs Retrograde/Adisara Permutation Rule: ${targetWindow.retroVsDirectNote || 'Check motion nuance'}\n- Ideal Star-Lord / Nakshatra Triggers: ${targetWindow.starLordCondition || 'Check star lords'}\n- Fast Trigger Requirements: ${targetWindow.fastTriggers || 'Mars/Venus/Sun/Mercury'}\n- Deal-Breaker Condition: ${targetWindow.dealBreaker || 'Adverse obstruction'}`,
    `[REAL EPHEMERIS SKY DURING ${targetWindow.startDate} TO ${targetWindow.endDate}]\n${realSkySummaryText}`,
    `[OUTPUT STRUCTURE — LASER-FOCUSED SINGLE-WINDOW AUDIT]\nRespond in crisp, well-aligned Markdown (no raw HTML):\n1. **Headline Score Reconciliation**: Clearly state **Ideal Ceiling ${targetWindow.idealPct}% → Reality-Adjusted XX%** and a 1-line verdict (*Strong Manifestation*, *Partial / Compromised*, *Delayed*, or *Blocked*).\n2. **Planet-by-Planet Ideal vs. Real Sky Table** (\`| Factor / Planet | Stage 1 Ideal Requirement | Real Sky in Window | Motion & Star Match | Status (MATCH / PARTIAL / CONFLICT) |\`).\n3. **Where the Conflict Drops (or Boosts) the %**: Explain exactly why the score moved from ${targetWindow.idealPct}% to XX% (e.g., which Direct/Retrograde/Adisara permutation actually occurs in the real sky!).\n4. **Peak Sub-Window Inside ${targetWindow.startDate}..${targetWindow.endDate}**: Pinpoint the exact date range / months where the real sky comes *closest* to forming the ideal mesh.\n5. Append ONE tiny final fenced JSON block:\n\`\`\`json\n{"adjustedPct":58,"verdict":"Partial Manifestation","peakSubWindow":"YYYY-MM to YYYY-MM"}\n\`\`\``
  ]
    .filter(Boolean)
    .join('\n\n');

  const res = await runNatalDashaAISynthesis({
    providerId,
    prompt,
    systemInstruction,
    abortSignal
  });

  if (!res.success) {
    return { cancelled: res.cancelled, error: res.error || 'Real-sky validation failed.' };
  }

  const parsed = parseStage2SummaryFromMarkdown(res.answerMarkdown);
  return {
    validation: {
      windowId: targetWindow.id,
      mdLord: targetWindow.mdLord,
      adLord: targetWindow.adLord,
      startDate: targetWindow.startDate,
      endDate: targetWindow.endDate,
      idealPct: targetWindow.idealPct,
      adjustedPct: parsed.adjustedPct,
      verdict: parsed.verdict,
      peakSubWindow: parsed.peakSubWindow,
      answerMarkdown: parsed.displayMarkdown,
      realSkySummaryText,
      modelUsed: res.modelUsed,
      executionTimeMs: res.executionTimeMs,
      validatedAt: new Date().toISOString(),
      promptUsed: prompt,
      systemInstructionUsed: systemInstruction,
      tokenTelemetry: res.tokenTelemetry
    }
  };
}

// =============================================================================
// CONTEXTUAL QUESTIONING ENGINE (TODAY + 2 YEARS · ACTIVE DASHA + 8 GRAHAS, NO MOON)
// =============================================================================

export interface JupiterGocharaEvaluation {
  isStrong: boolean;
  scorePct: number;
  summary: string;
}

export interface ActiveDashaDrishtiAudit {
  activeMdLord: string;
  activeAdLord: string;
  activePdLord: string;
  mdStrengthPct: number;
  adStrengthPct: number;
  pdStrengthPct: number;
  weightedLordPct: number;
  mdDrishtiSummary: string;
  adDrishtiSummary: string;
  pdDrishtiSummary: string;
  aspectedByJupiterOnActive: boolean;
  aspectedByLagnaLordOnActive: boolean;
  doubleLockActive: boolean;
  doubleLockBonusPts: number;
  doubleLockReason: string;
  summary: string;
  promptBlock: string;
}

export interface ContextualComputedContext {
  personId: string;
  systemId: GeneralQuestionSystemId;
  question: string;
  askedDate: string;
  horizonEndDate: string;
  currentDashaLabel: string;
  profile: NatalPersonProfileInput;
  placements: NatalPlacement[];
  dashaTree: NatalMdOption[];
  evaluation: NatalDashaPromiseEvaluation;
  lifetimeEval: LifetimeNatalEvaluation;
  kpModel: KpChartModel;
  realSkyTwoYearSummary: string;
  jupiterGochara: JupiterGocharaEvaluation;
  drishtiAudit: ActiveDashaDrishtiAudit;
  prompt: string;
  systemInstruction: string;
  approxTokens: number;
}

function addTwoYearsIso(startIso: string): string {
  const dt = new Date(`${startIso}T12:00:00Z`);
  if (Number.isNaN(dt.getTime())) return startIso;
  dt.setUTCFullYear(dt.getUTCFullYear() + 2);
  return dt.toISOString().slice(0, 10);
}

/**
 * Scans the EXACT 2-year window from `askedDate` .. `horizonEndDate` across:
 *   - Slow / Nodal Grahas: Saturn, Jupiter, Rahu, Ketu
 *   - Main Inner Grahas: Mars, Mercury, Venus, Sun
 * Moon is intentionally EXCLUDED for Contextual 2-year probability evaluation.
 */
export function buildRealSkyTwoYearContextualStack(params: {
  startDate: string;
  endDate: string;
  natalLagnaIdx: number;
  natalRashiIdx: number;
}): string {
  const { startDate, endDate, natalLagnaIdx, natalRashiIdx } = params;
  const startMs = Date.parse(`${startDate}T12:00:00Z`);
  const endMs = Date.parse(`${endDate}T12:00:00Z`);
  if (isNaN(startMs) || isNaN(endMs) || endMs < startMs) {
    return `Unable to compute 2-year contextual transit stack for ${startDate} to ${endDate}.`;
  }

  const totalDays = Math.max(1, Math.round((endMs - startMs) / 86400000));
  const slowGrahas = ['Saturn', 'Jupiter', 'Rahu', 'Ketu'];
  const mainInnerGrahas = ['Mars', 'Mercury', 'Venus', 'Sun'];
  const allContextualGrahas = [...slowGrahas, ...mainInnerGrahas];

  const lines: string[] = [
    `2-YEAR CONTEXTUAL TRANSIT STACK: ${startDate} to ${endDate} (${totalDays} days)`,
    `Included Grahas (8): Saturn, Jupiter, Rahu, Ketu (slow/nodal) + Mars, Mercury, Venus, Sun (main inner).`,
    `Excluded Graha: Moon (intentionally excluded — day-level lunar pinpointing not part of 2-year stack).`
  ];

  for (const graha of allContextualGrahas) {
    const isSlow = slowGrahas.includes(graha);
    const stepDays = isSlow ? 7 : 6;
    interface Span {
      signName: string;
      hL: number;
      hM: number;
      motion: string;
      nakshatra: string;
      starLord: string;
      start: string;
      end: string;
    }
    const spans: Span[] = [];

    for (let d = 0; d <= totalDays; d += stepDays) {
      const dt = new Date(startMs + Math.min(d, totalDays) * 86400000);
      const iso = dt.toISOString().slice(0, 10);
      const pos = getGrahaTransitPosition(graha, dt, natalLagnaIdx, natalRashiIdx);
      const signName = pos.transit_rashi_name.split(' ')[0];
      const hL = pos.relative_to_natal_lagna.house_number;
      const hM = pos.relative_to_natal_rashi.house_number;
      const motion =
        pos.motion_type === 'Adisara'
          ? 'Adisara'
          : pos.is_retrograde
          ? 'Retrograde(Vakra)'
          : 'Direct';
      const nakshatra = pos.graha_pada_chara.nakshatra_name;
      const starLord = pos.graha_pada_chara.nakshatra_lord.split(' ')[0];

      const prev = spans[spans.length - 1];
      if (!prev || prev.signName !== signName || prev.motion !== motion || (isSlow && prev.nakshatra !== nakshatra)) {
        spans.push({ signName, hL, hM, motion, nakshatra, starLord, start: iso, end: iso });
      } else {
        prev.end = iso;
      }
    }

    lines.push(`\n${graha}${isSlow ? ' [Slow/Nodal]' : ' [Main Inner]'}:`);
    const maxSegs = isSlow ? 24 : 32;
    for (const s of spans.slice(0, maxSegs)) {
      lines.push(
        `  - ${s.start}..${s.end}: ${s.signName} (L${s.hL}/M${s.hM}) | Motion: ${s.motion} | Star: ${s.nakshatra} (StarL: ${s.starLord})`
      );
    }
    if (spans.length > maxSegs) {
      lines.push(`  ... (+${spans.length - maxSegs} remaining sign/motion segments inside 2-year horizon)`);
    }
  }

  return lines.join('\n');
}

function buildTwoYearDashaStack(params: {
  dashaTree: NatalMdOption[];
  lifetimeEval: LifetimeNatalEvaluation;
  askedDate: string;
  horizonEndDate: string;
}): {
  currentDashaLabel: string;
  adLines: string[];
  pdLines: string[];
} {
  const { dashaTree, lifetimeEval, askedDate, horizonEndDate } = params;
  let currentDashaLabel = 'Active Dasha Unavailable';

  const adLines: string[] = [];
  for (const ad of lifetimeEval.chronologicalAds) {
    if (ad.endDate < askedDate || ad.startDate > horizonEndDate) continue;
    const tag = ad.startDate <= askedDate && ad.endDate >= askedDate ? 'ACTIVE TODAY' : 'NEXT IN 2-YR';
    adLines.push(
      `- [${tag}] ${ad.mdLord} MD > ${ad.adLord} AD (${ad.startDate} to ${ad.endDate}) | ${ad.sambandhaLabel} | Car:${ad.careerScore}% Fin:${ad.financeScore}% Mar:${ad.marriageScore}% House:${ad.houseScore}% Risk:${ad.watchOutScore}%`
    );
  }

  const pdLines: string[] = [];
  for (const md of dashaTree) {
    if (md.endDate < askedDate || md.startDate > horizonEndDate) continue;
    for (const ad of md.antardashas) {
      if (ad.endDate < askedDate || ad.startDate > horizonEndDate) continue;
      if (ad.startDate <= askedDate && ad.endDate >= askedDate && currentDashaLabel === 'Active Dasha Unavailable') {
        currentDashaLabel = `${md.cleanMdLord} MD > ${ad.cleanAdLord} AD`;
      }
      for (const pd of ad.pds || []) {
        if (pd.endDate < askedDate || pd.startDate > horizonEndDate) continue;
        const isToday = pd.startDate <= askedDate && pd.endDate >= askedDate;
        if (isToday) {
          currentDashaLabel = `${md.cleanMdLord} MD > ${ad.cleanAdLord} AD > ${pd.cleanPdLord} PD`;
        }
        pdLines.push(
          `- [${isToday ? 'ACTIVE RIGHT NOW' : 'UPCOMING 2-YR'}] ${md.cleanMdLord} MD > ${ad.cleanAdLord} AD > ${pd.cleanPdLord} PD (${pd.startDate}..${pd.endDate})`
        );
      }
    }
  }

  return { currentDashaLabel, adLines, pdLines };
}

export function evaluateJupiterGocharaStrength(params: {
  startDate: string;
  endDate: string;
  natalLagnaIdx: number;
  natalRashiIdx: number;
  savMap?: Record<number, number>;
}): JupiterGocharaEvaluation {
  const { startDate, endDate, natalLagnaIdx, natalRashiIdx, savMap } = params;
  const startMs = Date.parse(`${startDate}T12:00:00Z`);
  const endMs = Date.parse(`${endDate}T12:00:00Z`);
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) {
    return { isStrong: false, scorePct: 50, summary: 'Jupiter Gochara window unavailable' };
  }

  const totalDays = Math.max(1, Math.round((endMs - startMs) / 86400000));
  const stepDays = 14;
  let scoreSum = 0;
  let count = 0;
  let bestScore = -1;
  let bestDesc = '';
  const signCounts = new Map<string, number>();

  for (let d = 0; d <= totalDays; d += stepDays) {
    const dt = new Date(startMs + Math.min(d, totalDays) * 86400000);
    const pos = getGrahaTransitPosition('Jupiter', dt, natalLagnaIdx, natalRashiIdx);
    const sIdx = pos.transit_rashi_index;
    const signName = pos.transit_rashi_name.split(' ')[0];
    const hL = pos.relative_to_natal_lagna.house_number;
    const hM = pos.relative_to_natal_rashi.house_number;
    const isRetro = Boolean(pos.is_retrograde);
    const dignity = getSignDignity('Jupiter', sIdx, isRetro);
    const sav = savMap?.[sIdx] ?? 28;

    let sample = 50;
    if (dignity === 'Exalted') sample += 24;
    else if (dignity === 'Own') sample += 20;
    else if (dignity === 'Friend') sample += 10;
    else if (dignity === 'Enemy') sample -= 10;
    else if (dignity === 'Debil-Vakra') sample -= 8;
    else if (dignity === 'Debilitated') sample -= 20;

    if ([2, 5, 7, 9, 11].includes(hM)) sample += 16;
    else if ([1, 4, 10].includes(hM)) sample += 4;
    else if ([6, 8, 12].includes(hM)) sample -= 14;
    else sample -= 6;

    if ([1, 2, 4, 5, 7, 9, 10, 11].includes(hL)) sample += 8;
    else if ([6, 8, 12].includes(hL)) sample -= 8;

    if (sav >= 30) sample += 8;
    else if (sav >= 26) sample += 2;
    else if (sav < 25) sample -= 8;

    if (pos.motion_type === 'Adisara') sample += 0;
    else if (isRetro) sample -= 3;
    else sample += 4;

    const clamped = Math.max(5, Math.min(98, sample));
    scoreSum += clamped;
    count += 1;
    signCounts.set(signName, (signCounts.get(signName) || 0) + 1);

    if (clamped > bestScore) {
      bestScore = clamped;
      bestDesc = `${signName} (L${hL}/M${hM}, ${dignity || 'Neutral'}, SAV ${sav}${isRetro ? ', R' : ''})`;
    }
  }

  const scorePct = count > 0 ? Math.round(scoreSum / count) : 50;
  const isStrong = scorePct >= 62;
  const visitedSigns = Array.from(signCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([s]) => s)
    .join(' → ');

  return {
    isStrong,
    scorePct,
    summary: `Jupiter Gochara ${scorePct}% (${isStrong ? 'STRONG' : scorePct >= 48 ? 'Moderate' : 'Subdued'}) across ${visitedSigns}; peak ${bestDesc}`
  };
}

function buildActiveDashaDrishtiAudit(params: {
  evaluation: NatalDashaPromiseEvaluation;
  dashaTree: NatalMdOption[];
  askedDate: string;
  lagnaIdx: number;
  jupiterGochara: JupiterGocharaEvaluation;
}): ActiveDashaDrishtiAudit {
  const { evaluation, dashaTree, askedDate, lagnaIdx, jupiterGochara } = params;
  const lagnaLordName = SIGN_LORD_EN[lagnaIdx] || '';

  let activeMdLord = '';
  let activeAdLord = '';
  let activePdLord = '';

  for (const md of dashaTree) {
    if (md.startDate <= askedDate && md.endDate >= askedDate) {
      activeMdLord = md.cleanMdLord;
      for (const ad of md.antardashas || []) {
        if (ad.startDate <= askedDate && ad.endDate >= askedDate) {
          activeAdLord = ad.cleanAdLord;
          for (const pd of ad.pds || []) {
            if (pd.startDate <= askedDate && pd.endDate >= askedDate) {
              activePdLord = pd.cleanPdLord;
              break;
            }
          }
          break;
        }
      }
      break;
    }
  }

  const mdP = activeMdLord ? evaluation.planetsD1[activeMdLord] : undefined;
  const adP = activeAdLord ? evaluation.planetsD1[activeAdLord] : undefined;
  const pdP = activePdLord ? evaluation.planetsD1[activePdLord] : undefined;

  const mdStrengthPct = mdP ? scorePlanetGeneralStrength(mdP) : 50;
  const adStrengthPct = adP ? scorePlanetGeneralStrength(adP) : 50;
  const pdStrengthPct = pdP ? scorePlanetGeneralStrength(pdP) : adStrengthPct;

  // Bhukti (AD) lord is the primary executor: 50% AD / 35% MD / 15% PD
  const weightedLordPct = mdP && adP
    ? Math.round(adStrengthPct * 0.5 + mdStrengthPct * 0.35 + pdStrengthPct * 0.15)
    : 50;

  const mdIsJup = activeMdLord === 'Jupiter';
  const adIsJup = activeAdLord === 'Jupiter';
  const mdAspJup = Boolean(mdP?.aspectedByJupiter) || mdIsJup;
  const adAspJup = Boolean(adP?.aspectedByJupiter) || adIsJup;
  const aspectedByJupiterOnActive = mdAspJup || adAspJup;

  const mdIsLL = activeMdLord === lagnaLordName;
  const adIsLL = activeAdLord === lagnaLordName;
  const aspectedByLagnaLordOnActive = Boolean(mdP?.aspectedByLagnaLord) || Boolean(adP?.aspectedByLagnaLord) || mdIsLL || adIsLL;

  const doubleLockActive = aspectedByJupiterOnActive && jupiterGochara.isStrong;
  const doubleLockBonusPts = doubleLockActive ? 8 : 0;
  const doubleLockReason = doubleLockActive
    ? `Active ${mdAspJup ? `${activeMdLord} MD` : ''}${mdAspJup && adAspJup ? ' & ' : ''}${adAspJup ? `${activeAdLord} AD` : ''} has natal Jupiter link/aspect AND Jupiter Gochara is strong (${jupiterGochara.scorePct}%) → +8 Transit Delivery bonus.`
    : aspectedByJupiterOnActive
    ? `Natal Jupiter protects active ${mdAspJup ? `${activeMdLord} MD` : `${activeAdLord} AD`}, but Jupiter Gochara is ${jupiterGochara.scorePct}% (< 62% strong threshold), so no double-lock bonus yet.`
    : `No natal Jupiter aspect/link on active ${activeMdLord || 'MD'} / ${activeAdLord || 'AD'} lord (Jupiter Gochara ${jupiterGochara.scorePct}%).`;

  const mdDrishtiSummary = mdP?.drishtiSummary || 'No major Drishti';
  const adDrishtiSummary = adP?.drishtiSummary || 'No major Drishti';
  const pdDrishtiSummary = pdP?.drishtiSummary || 'No major Drishti';

  const summaryBits: string[] = [];
  if (activeAdLord) summaryBits.push(`AD ${activeAdLord} (${adStrengthPct}%, 50% wt): ${adDrishtiSummary}`);
  if (activeMdLord) summaryBits.push(`MD ${activeMdLord} (${mdStrengthPct}%, 35% wt): ${mdDrishtiSummary}`);
  if (activePdLord) summaryBits.push(`PD ${activePdLord} (${pdStrengthPct}%, 15% wt): ${pdDrishtiSummary}`);
  if (aspectedByJupiterOnActive) summaryBits.push('Guru-Drishti/Link active');
  if (aspectedByLagnaLordOnActive) summaryBits.push(`Lagnesha (${lagnaLordName}) link active`);

  const promptBlock = [
    `Active MD: ${activeMdLord || 'N/A'} | Strength ${mdStrengthPct}/100 (weight 35%) | Drishti Delta: ${mdP?.drishtiDelta ?? 0} | ${mdDrishtiSummary}`,
    `Active AD (Bhukti — Primary Executor): ${activeAdLord || 'N/A'} | Strength ${adStrengthPct}/100 (weight 50%) | Drishti Delta: ${adP?.drishtiDelta ?? 0} | ${adDrishtiSummary}`,
    `Active PD: ${activePdLord || 'N/A'} | Strength ${pdStrengthPct}/100 (weight 15%) | Drishti Delta: ${pdP?.drishtiDelta ?? 0} | ${pdDrishtiSummary}`,
    `Deterministic Weighted Lord Deliverable Score (50% AD / 35% MD / 15% PD): ${weightedLordPct}%`,
    `Lagna Lord (${lagnaLordName}) Aspect/Link on Active MD/AD: ${aspectedByLagnaLordOnActive ? 'YES' : 'NO'}`,
    `Jupiter Aspect/Link on Active MD/AD: ${aspectedByJupiterOnActive ? 'YES' : 'NO'}`,
    `Jupiter Gochara Evaluation (2-Yr Window): ${jupiterGochara.summary}`,
    `Jupiter Double-Lock Transit Bonus: ${doubleLockActive ? '+8 pts ACTIVE' : '0 pts'} — ${doubleLockReason}`
  ].join('\n');

  return {
    activeMdLord,
    activeAdLord,
    activePdLord,
    mdStrengthPct,
    adStrengthPct,
    pdStrengthPct,
    weightedLordPct,
    mdDrishtiSummary,
    adDrishtiSummary,
    pdDrishtiSummary,
    aspectedByJupiterOnActive,
    aspectedByLagnaLordOnActive,
    doubleLockActive,
    doubleLockBonusPts,
    doubleLockReason,
    summary: summaryBits.join(' | '),
    promptBlock
  };
}

export function buildContextualTwoYearContext(params: {
  personId: string;
  systemId: GeneralQuestionSystemId;
  question: string;
  askedDate?: string;
  profile: Partial<PersonMaster> & { person_id: string };
  placements: NatalPlacement[];
  apiIntervals?: DashaIntervalItem[];
  enrichment?: NatalV1EnrichmentInput;
}): ContextualComputedContext {
  const { personId, systemId, question, profile, placements, apiIntervals, enrichment } = params;
  const cleanQuestion = question.trim();
  const askedDate = params.askedDate || new Date().toISOString().slice(0, 10);
  const horizonEndDate = addTwoYearsIso(askedDate);

  const { dashaTree, evaluation } = evaluateNatalDashaPromise({
    personId,
    profile: profile as NatalPersonProfileInput,
    placements: placements as NatalPlacementRow[],
    apiIntervals,
    enrichment
  });

  const lifetimeEval = evaluateLifetimeNatalWindows(evaluation, dashaTree, askedDate);
  const rawPlacements = placements as NatalPlacementRow[];
  const lagnaIdx = evaluation.lagnaIdx;
  const moonIdx = evaluation.moonIdx;
  const is001 = personId === '001ME' || isChartSignature001ME(lagnaIdx, moonIdx, rawPlacements);

  const kpModel = buildKpChartModel(evaluation, rawPlacements, {
    kpSnapshot: enrichment?.kpSnapshot,
    profile: profile as any
  });

  const { currentDashaLabel, adLines, pdLines } = buildTwoYearDashaStack({
    dashaTree,
    lifetimeEval,
    askedDate,
    horizonEndDate
  });

  const savMap = is001 ? CALIBRATED_ASHTAKAVARGA_001ME?.savTotalPoints : evaluation.ashtakavarga?.savTotalPoints;

  const jupiterGochara = evaluateJupiterGocharaStrength({
    startDate: askedDate,
    endDate: horizonEndDate,
    natalLagnaIdx: lagnaIdx,
    natalRashiIdx: moonIdx,
    savMap
  });

  const drishtiAudit = buildActiveDashaDrishtiAudit({
    evaluation,
    dashaTree,
    askedDate,
    lagnaIdx,
    jupiterGochara
  });

  const realSkyTwoYearSummary = buildRealSkyTwoYearContextualStack({
    startDate: askedDate,
    endDate: horizonEndDate,
    natalLagnaIdx: lagnaIdx,
    natalRashiIdx: moonIdx
  });

  const d1Lines = Object.values(evaluation.planetsD1).map(p => {
    const flags: string[] = [];
    if (p.isRetro) flags.push('R');
    if (p.dignity) flags.push(p.dignity);
    if (p.hasNeechaBhanga) flags.push('NB');
    if (p.isCombust) flags.push('Comb');
    const dDelta = typeof p.drishtiDelta === 'number' ? ` | Drishti:${p.drishtiDelta >= 0 ? '+' : ''}${p.drishtiDelta}` : '';
    const dNote = p.drishtiSummary ? ` (${p.drishtiSummary})` : '';
    return `${p.planet} | ${p.signName} | L${p.hLagna}/M${p.hMoon} | ${p.degStr} | ${p.nakshatra} P${p.pada}${flags.length ? ` | ${flags.join(',')}` : ''}${dDelta}${dNote}`;
  });

  const vargaSummaries = ['D2', 'D4', 'D7', 'D9', 'D10', 'D11', 'D12', 'D30']
    .map(k => {
      const v = evaluation.vargas[k];
      if (!v) return null;
      const occ = (v.houses || [])
        .filter(h => Array.isArray(h.planets) && h.planets.length > 0)
        .map(h => `H${h.house}(${h.sign}):${h.planets.join(',')}`)
        .join(' | ');
      return `${k} (Lagna ${v.lagnaSign}): ${occ || 'Empty'}`;
    })
    .filter(Boolean) as string[];

  const savLine = savMap
    ? Object.entries(savMap)
        .map(([idx, pts]) => `S${idx}:${pts}`)
        .join(' | ')
    : '';

  const shadbalaRows = is001 && SHADBALA_STRENGTHS_001ME
    ? Object.entries(SHADBALA_STRENGTHS_001ME).map(([pl, val]: [string, any]) => `${pl}:${val.rupas ?? val.totalRupas ?? val}`)
    : (evaluation.shadbalaEntries || []).map(s => `${s.planet}:${s.total} (${s.ratio},${s.status})`);

  const contextualLaw = [
    `TWO-STAGE CONTEXTUAL EVALUATION LAW (FROM ${askedDate} TO ${horizonEndDate}):`,
    `You are evaluating the immediate probability of the user's question materializing in the active Dasha-Bhukti (${currentDashaLabel}) and across the 2-YEAR STACK from ${askedDate} through ${horizonEndDate}.`,
    'STRICT GRAHA SCOPE: Evaluate BOTH Slow/Nodal Grahas (Saturn, Jupiter, Rahu, Ketu) AND Main Inner Grahas (Mars, Mercury, Venus, Sun). Do NOT use Moon transits.',
    '',
    'STAGE 1 — CORE POSSIBILITY GATE (BOTH MUST BE >= 50% TO PASS; 50 EXACT = PASS):',
    '  1. `natalPromisePct` (0–100): Natal Promise & Structural Strength for this specific question.',
    '  2. `dashaBhuktiPct` (0–100): Active Dasha-Bhukti & 2-Year PD Stack Deliverable Capability.',
    '     - Treat **Bhukti (AD) Lord as primary executor (~50%)**, **Mahadasha (MD) Lord (~35%)**, **Pratyantardasha (PD) (~15%)**.',
    '     - Explicitly incorporate **incoming Drishti / conjunctions** from the Deterministic Drishti Audit below: boost for **Jupiter (Guru-Drishti)**, **Lagna Lord (Lagnesha-Drishti)**, Yogakaraka, and functional benefics; penalize for unafflicted functional malefics / 6-8-12 lords / marakas.',
    '     - Include MD–AD axis (5/9, 1/7, 3/11 supportive vs 6/8, 2/12 friction).',
    '  - If EITHER `natalPromisePct < 50` OR `dashaBhuktiPct < 50`, Stage 1 is **FAIL** — state clearly why the window cannot pass even if transits look pleasant.',
    '',
    'STAGE 2 — TRANSIT DELIVERY WEATHER (HOW IT HAPPENS · 8 GRAHAS, NO MOON):',
    '  3. `slowGrahasPct` (0–100, **65% weight** — dominates delivery): Saturn, Jupiter, Rahu, Ketu.',
    '  4. `innerGrahasPct` (0–100, **35% weight** — short-term triggers): Mars, Mercury, Venus, Sun.',
    `  - **Jupiter Double-Lock Bonus (computed deterministically by app, DO NOT manually double-add):** ${drishtiAudit.doubleLockActive ? '+8 pts WILL BE ADDED automatically on top of weighted transit score because natal Jupiter links/aspects active MD/AD lord AND Jupiter Gochara is strong.' : 'Not active (0 bonus pts).'}`,
    '  - **Delivery Weather Bands (50+ = Clear / Visible Results, 40–49 = Fluctuating / Moderate, <40 = No Guarantee / Unlikely):**',
    '    - `>= 50%`: Clear / Visible Results (PASS — fluent delivery)',
    '    - `40%–49%`: Fluctuating / Moderate (friction / mixed weather, not a clean pass)',
    '    - `< 40%`: No Guarantee / Unlikely (possibilities exist, no guarantee)',
    '  - **Headline YES/NO Rule:** `YES` ONLY if Stage 1 Gate PASSED (`natalPromisePct >= 50` AND `dashaBhuktiPct >= 50`) AND Stage 2 Transit Delivery `>= 50%`. Otherwise `NO`.',
    '',
    'OUTPUT STRUCTURE:',
    '1. Start with `## Two-Stage Contextual Verdict (2-Year Window)` — state Stage 1 Gate (`PASS`/`FAIL`: Natal % & Dasha-Bhukti % with Drishti highlights), Stage 2 Transit Weather (`Clear` / `Fluctuating` / `No Guarantee`: Slow % & Inner % + Double-Lock note if active), final YES/NO, active Dasha-Bhukti, and peak 2-year trigger window.',
    '2. Render the **Two-Stage Weightage Breakdown Table** (`| Pillar | Stage / Weight | Score % | Status | Astrological Basis |`).',
    '3. Render the **Active MD/AD/PD Drishti Audit** (explicitly mentioning Guru-Drishti, Lagna Lord aspect, and malefic/benefic Drishti) followed by the **2-Year Slow & Inner Graha Transit Weather** (direct vs retrograde/adisara & star-lord).',
    '4. Append ONE clean fenced `json` block at the very end using EXACTLY these numeric 0–100 percentages (the app computes final totals, bands, and double-lock bonus deterministically):',
    '```json',
    '{"natalPromisePct":72,"dashaBhuktiPct":64,"slowGrahasPct":58,"innerGrahasPct":62,"peakTriggerWindow":"YYYY-MM to YYYY-MM","summaryLine":"Concise 1-2 line verdict.","factors":[{"label":"Natal Promise & Structural Strength","category":"Stage 1 · Gate >=50%","maxWeight":100,"earnedWeight":72,"satisfied":true,"note":"Reason"},{"label":"Active Dasha-Bhukti & Drishti (AD 50% / MD 35% / PD 15%)","category":"Stage 1 · Gate >=50%","maxWeight":100,"earnedWeight":64,"satisfied":true,"note":"Reason incl. Guru/Lagnesha/malefic aspects"},{"label":"Slow Grahas: Saturn, Jupiter, Rahu, Ketu","category":"Stage 2 · 65% Wt","maxWeight":100,"earnedWeight":58,"satisfied":true,"note":"Reason"},{"label":"Main Inner Grahas: Mars, Mercury, Venus, Sun","category":"Stage 2 · 35% Wt","maxWeight":100,"earnedWeight":62,"satisfied":true,"note":"Reason"}]}',
    '```'
  ].join('\n');

  let systemInstruction = '';
  let prompt = '';

  if (systemId === 'kp_system') {
    const kpChrono = buildKpChronologicalDbaSections({
      kpModel,
      lifetimeEval,
      dashaTree,
      todayIso: askedDate,
      nearTermMonths: 24
    });
    systemInstruction =
      'You are an Expert Krishnamurti Paddhati (KP) Master Astrologer executing a Two-Stage Contextual 2-Year Audit. Stage 1 evaluates Natal Promise (>=50% PASS) AND Active Dasha-Bhukti deliverable capability (>=50% PASS, weighing Bhukti/AD lord highest and factoring incoming Jupiter/Lagna Lord/benefic vs malefic Drishti). Stage 2 evaluates Transit Delivery Weather (65% Slow Grahas Saturn/Jupiter/Rahu/Ketu + 35% Inner Grahas Mars/Mercury/Venus/Sun — excluding Moon), using >=50 Clear, 40-49 Fluctuating, <40 No Guarantee.';

    prompt = [
      `[CONTEXTUAL QUESTIONING (KP SYSTEM) · TWO-STAGE 2-YEAR AUDIT (${askedDate} TO ${horizonEndDate})]`,
      `Question Date Anchor: ${askedDate} | 2-Year Horizon End: ${horizonEndDate} | Running Today: ${currentDashaLabel}`,
      `KP Lagna: ${kpModel.lagnaInfo.signName} ${kpModel.lagnaInfo.degInSignStr} (StarL:${kpModel.lagnaInfo.starLord} / SubL:${kpModel.lagnaInfo.subLord}) | Janma Rashi: ${evaluation.moonSign} | Janma Star: ${evaluation.janmaStar}`,
      `Ayanamsa: ${kpModel.ayanamsaLabel} | Basis: ${kpModel.hasExactPlacidus ? 'Exact Placidus Cusps' : 'Equal-House Fallback'}`,
      `[KP CONFIDENCE & GUARDRAIL]\n${getKpConfidenceAndMissingRulesBlock(kpModel)}`,
      `[KP CUSPS & 4-STEP ABCD SIGNIFICATORS]\n${formatKpModelBlocks(kpModel)}`,
      `[DETERMINISTIC ACTIVE MD/AD/PD DRISHTI & JUPITER GOCHARA AUDIT]\n${drishtiAudit.promptBlock}`,
      `[2-YEAR ACTIVE & UPCOMING DASHA-BHUKTI-PRATYANTARDASHA STACK (${askedDate}..${horizonEndDate})]\n${kpChrono.activeAndNearTermPdLines.join('\n') || pdLines.join('\n')}`,
      `[2-YEAR REAL EPHEMERIS TRANSIT STACK (8 GRAHAS · NO MOON)]\n${realSkyTwoYearSummary}`,
      `[OUTPUT INSTRUCTIONS]\n${contextualLaw}`,
      `[USER CONTEXTUAL QUESTION]\n${cleanQuestion}`
    ].join('\n\n');
  } else {
    systemInstruction =
      'You are a Master Classical Parashara & Jaimini Vedic Astrologer executing a Two-Stage Contextual 2-Year Audit. Stage 1 evaluates Natal Promise (>=50% PASS) AND Active Dasha-Bhukti deliverable capability (>=50% PASS, weighing Bhukti/AD lord highest as executor and factoring incoming Drishti from Jupiter, Lagna Lord, benefics vs malefics). Stage 2 evaluates Transit Delivery Weather (65% Slow Grahas Saturn/Jupiter/Rahu/Ketu + 35% Inner Grahas Mars/Mercury/Venus/Sun — excluding Moon), using >=50 Clear, 40-49 Fluctuating, <40 No Guarantee.';

    prompt = [
      `[CONTEXTUAL QUESTIONING (PARASHARA & JAIMINI) · TWO-STAGE 2-YEAR AUDIT (${askedDate} TO ${horizonEndDate})]`,
      `Question Date Anchor: ${askedDate} | 2-Year Horizon End: ${horizonEndDate} | Running Today: ${currentDashaLabel}`,
      `Lagna: ${evaluation.lagnaSign} (L1) | Janma Rashi: ${evaluation.moonSign} (M1) | Janma Star: ${evaluation.janmaStar}`,
      `[D1 PLACEMENTS & INCOMING DRISHTI]\n${d1Lines.join('\n')}`,
      `[DETERMINISTIC ACTIVE MD/AD/PD DRISHTI & JUPITER GOCHARA AUDIT]\n${drishtiAudit.promptBlock}`,
      `[DIVISIONAL CHARTS (D2..D30)]\n${vargaSummaries.join('\n')}`,
      savLine ? `[SARVASHTAKAVARGA (SAV)]\n${savLine}` : '',
      shadbalaRows.length ? `[SHADBALA]\n${shadbalaRows.join(' | ')}` : '',
      `[JAIMINI KARAKAS & ARUDHAS]\n${evaluation.jaiminiKarakas.map(k => `${k.rank}:${k.planet}(L${k.hL})`).join(' | ')} | ${evaluation.arudhas.slice(0, 8).map(a => `${a.label}:${a.signName}(L${a.hL})`).join(', ')}`,
      `[YOGAS & DOSHAS]\n${[...(evaluation.yogasAndDoshas?.rajaYogas || []).map(y => `- [RAJA] ${y.name}: ${y.condition}`), ...(evaluation.yogasAndDoshas?.generalYogas || []).map(y => `- [YOGA] ${y.name}: ${y.condition}`), ...(evaluation.yogasAndDoshas?.doshas || []).map(d => `- [DOSHA:${d.status}] ${d.name}`)].join('\n') || 'None'}`,
      `[2-YEAR ACTIVE & UPCOMING MD > AD OVERVIEW (${askedDate}..${horizonEndDate})]\n${adLines.join('\n') || 'None'}`,
      `[2-YEAR ACTIVE & UPCOMING PRATYANTARDASHA STACK (${askedDate}..${horizonEndDate})]\n${pdLines.join('\n') || 'None'}`,
      `[2-YEAR REAL EPHEMERIS TRANSIT STACK (8 GRAHAS · NO MOON)]\n${realSkyTwoYearSummary}`,
      `[OUTPUT INSTRUCTIONS]\n${contextualLaw}`,
      `[USER CONTEXTUAL QUESTION]\n${cleanQuestion}`
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  return {
    personId,
    systemId,
    question: cleanQuestion,
    askedDate,
    horizonEndDate,
    currentDashaLabel,
    profile: profile as NatalPersonProfileInput,
    placements,
    dashaTree,
    evaluation,
    lifetimeEval,
    kpModel,
    realSkyTwoYearSummary,
    jupiterGochara,
    drishtiAudit,
    prompt,
    systemInstruction,
    approxTokens: Math.round(prompt.length / 4)
  };
}

function clampPct(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.min(100, Math.max(0, Math.round(n)));
}

export function getTransitDeliveryBand(pct: number): {
  band: ContextualDeliveryBand;
  label: string;
} {
  if (pct >= 50) return { band: 'CLEAR', label: 'Clear / Visible Results' };
  if (pct >= 40) return { band: 'FLUCTUATING', label: 'Fluctuating / Moderate' };
  return { band: 'NO_GUARANTEE', label: 'No Guarantee / Unlikely' };
}

export function parseContextualSummaryFromMarkdown(
  rawMarkdown: string,
  meta: {
    askedDate: string;
    horizonEndDate: string;
    currentDashaLabel: string;
    drishtiAudit?: ActiveDashaDrishtiAudit;
    jupiterGochara?: JupiterGocharaEvaluation;
  }
): {
  displayMarkdown: string;
  finalVerdict: string;
  contextualSummary: ContextualVerdictSummary;
} {
  let clean = (rawMarkdown || '').trim();
  const blockRegex = /```(?:json|contextual_json)\s*\n([\s\S]*?)```/gi;
  let match: RegExpExecArray | null = null;
  let foundBlock = '';
  let foundJson = '';

  while ((match = blockRegex.exec(clean)) !== null) {
    const body = (match[1] || '').trim();
    if (
      body.includes('"natalPromisePct"') ||
      body.includes('"dashaBhuktiPct"') ||
      body.includes('"probabilityPct"') ||
      body.includes('"decision"') ||
      body.includes('"factors"')
    ) {
      foundBlock = match[0];
      foundJson = body;
    }
  }

  let natalPromisePct: number | null = null;
  let dashaBhuktiPct: number | null = null;
  let slowGrahasPct: number | null = null;
  let innerGrahasPct: number | null = null;
  let parsedPct: number | null = null;
  let peakTriggerWindow = '';
  let summaryLine = '';
  let rawFactors: ContextualWeightageFactor[] = [];

  if (foundJson) {
    try {
      const obj = JSON.parse(foundJson);
      if (typeof obj.natalPromisePct === 'number' && Number.isFinite(obj.natalPromisePct)) {
        natalPromisePct = clampPct(obj.natalPromisePct);
      }
      if (typeof obj.dashaBhuktiPct === 'number' && Number.isFinite(obj.dashaBhuktiPct)) {
        dashaBhuktiPct = clampPct(obj.dashaBhuktiPct);
      }
      if (typeof obj.slowGrahasPct === 'number' && Number.isFinite(obj.slowGrahasPct)) {
        slowGrahasPct = clampPct(obj.slowGrahasPct);
      }
      if (typeof obj.innerGrahasPct === 'number' && Number.isFinite(obj.innerGrahasPct)) {
        innerGrahasPct = clampPct(obj.innerGrahasPct);
      }
      if (typeof obj.probabilityPct === 'number' && Number.isFinite(obj.probabilityPct)) {
        parsedPct = clampPct(obj.probabilityPct);
      }
      if (typeof obj.peakTriggerWindow === 'string') {
        peakTriggerWindow = obj.peakTriggerWindow.trim();
      }
      if (typeof obj.summaryLine === 'string') {
        summaryLine = obj.summaryLine.trim();
      }
      if (Array.isArray(obj.factors)) {
        rawFactors = obj.factors.map((f: any) => {
          const maxW = Math.max(1, Math.round(Number(f.maxWeight) || 100));
          const earnedW = Math.min(maxW, Math.max(0, Math.round(Number(f.earnedWeight) || 0)));
          const satisfied = typeof f.satisfied === 'boolean' ? f.satisfied : earnedW >= maxW * 0.5;
          return {
            label: String(f.label || 'Weightage Factor').trim(),
            category: String(f.category || 'Astrology').trim(),
            maxWeight: maxW,
            earnedWeight: earnedW,
            satisfied,
            note: String(f.note || '').trim()
          };
        });
      }
      if (foundBlock) {
        clean = clean.replace(foundBlock, '').trim();
      }
    } catch {}
  }

  // Fallback extraction from factors if model emitted factor array without top-level pillar percentages
  const factorPctByMatch = (rx: RegExp): { pct: number | null; note: string } => {
    const f = rawFactors.find(item => rx.test(`${item.label} ${item.category}`));
    if (!f || f.maxWeight <= 0) return { pct: null, note: '' };
    return { pct: clampPct((f.earnedWeight / f.maxWeight) * 100), note: f.note };
  };

  const fNatal = factorPctByMatch(/natal|promise|structural/i);
  const fDasha = factorPctByMatch(/dasha|bhukti|pratyantar|drishti/i);
  const fSlow = factorPctByMatch(/slow|saturn|jupiter|rahu|ketu/i);
  const fInner = factorPctByMatch(/inner|main graha|mars|mercury|venus|sun/i);

  if (natalPromisePct === null) natalPromisePct = fNatal.pct;
  if (dashaBhuktiPct === null) dashaBhuktiPct = fDasha.pct;
  if (slowGrahasPct === null) slowGrahasPct = fSlow.pct;
  if (innerGrahasPct === null) innerGrahasPct = fInner.pct;

  if (parsedPct === null) {
    const pctMatch =
      clean.match(/(\d{1,3})\s*%\s*(?:Possibility|Probability|Chance)/i) ||
      clean.match(/(?:Possibility|Probability)[:\s*]+(\d{1,3})\s*%/i);
    if (pctMatch) {
      parsedPct = clampPct(parseInt(pctMatch[1], 10));
    }
  }

  const fallbackBaseline = parsedPct ?? 0;
  const resolvedNatal = natalPromisePct ?? fallbackBaseline;
  // Blend model's dasha-bhukti read softly with deterministic lord Drishti score only if model gave no number
  const resolvedDasha = dashaBhuktiPct ?? meta.drishtiAudit?.weightedLordPct ?? fallbackBaseline;
  const resolvedSlow = slowGrahasPct ?? fallbackBaseline;
  const resolvedInner = innerGrahasPct ?? fallbackBaseline;

  // Stage 1: Core Possibility Gate (>= 50 exact = PASS)
  const natalPassed = resolvedNatal >= 50;
  const dashaPassed = resolvedDasha >= 50;
  const gatePassed = natalPassed && dashaPassed;
  const failedReason = gatePassed
    ? undefined
    : !natalPassed && !dashaPassed
    ? 'Both Natal Promise (<50%) and Active Dasha-Bhukti (<50%) failed the Stage 1 gate.'
    : !natalPassed
    ? 'Natal Promise is below 50% — structural blueprint does not clear Stage 1.'
    : 'Active 2-year Dasha-Bhukti stack is below 50% — timing window does not clear Stage 1.';

  // Stage 2: Transit Delivery Weather (65% Slow + 35% Inner + Jupiter Double-Lock Bonus)
  const baseTransitPct = clampPct(resolvedSlow * 0.65 + resolvedInner * 0.35);
  const doubleLockActive = Boolean(meta.drishtiAudit?.doubleLockActive);
  const doubleLockBonusPts = doubleLockActive ? (meta.drishtiAudit?.doubleLockBonusPts ?? 8) : 0;
  const transitDeliveryPct = clampPct(baseTransitPct + doubleLockBonusPts);
  const { band: deliveryBand, label: deliveryLabel } = getTransitDeliveryBand(transitDeliveryPct);

  // Authoritative YES/NO + composite percentage (strictly honoring >= 50 = PASS)
  const decision: 'YES' | 'NO' = gatePassed && transitDeliveryPct >= 50 ? 'YES' : 'NO';
  const probabilityPct = gatePassed
    ? transitDeliveryPct >= 50
      ? transitDeliveryPct
      : Math.min(49, transitDeliveryPct)
    : Math.min(49, clampPct(resolvedNatal * 0.4 + resolvedDasha * 0.6));

  // Build crisp normalized breakdown rows
  const factors: ContextualWeightageFactor[] = [
    {
      label: 'Natal Promise & Structural Strength',
      category: 'Stage 1 · Gate ≥50%',
      maxWeight: 100,
      earnedWeight: resolvedNatal,
      satisfied: natalPassed,
      note: fNatal.note || (natalPassed ? 'Clears Stage 1 natal threshold.' : 'Below 50% Stage 1 natal gate.')
    },
    {
      label: 'Active Dasha-Bhukti & Drishti (AD 50% / MD 35% / PD 15%)',
      category: 'Stage 1 · Gate ≥50%',
      maxWeight: 100,
      earnedWeight: resolvedDasha,
      satisfied: dashaPassed,
      note:
        fDasha.note ||
        meta.drishtiAudit?.summary ||
        (dashaPassed ? 'Active Dasha-Bhukti clears 50%.' : 'Below 50% Stage 1 timing gate.')
    },
    {
      label: 'Slow Grahas: Saturn, Jupiter, Rahu, Ketu',
      category: 'Stage 2 · 65% Wt',
      maxWeight: 100,
      earnedWeight: resolvedSlow,
      satisfied: resolvedSlow >= 50,
      note: fSlow.note || 'Primary slow-moving transit weather.'
    },
    {
      label: 'Main Inner Grahas: Mars, Mercury, Venus, Sun',
      category: 'Stage 2 · 35% Wt',
      maxWeight: 100,
      earnedWeight: resolvedInner,
      satisfied: resolvedInner >= 50,
      note: fInner.note || 'Secondary inner-graha trigger support (Moon excluded).'
    }
  ];

  if (doubleLockActive && doubleLockBonusPts > 0) {
    factors.push({
      label: 'Jupiter Aspect + Strong Gochara Double-Lock',
      category: 'Stage 2 · Bonus',
      maxWeight: 8,
      earnedWeight: doubleLockBonusPts,
      satisfied: true,
      note: meta.drishtiAudit?.doubleLockReason || 'Active Jupiter double-lock bonus applied.'
    });
  }

  const weightageStatusLabel = gatePassed
    ? `Gate PASS · ${deliveryLabel} (${transitDeliveryPct}%)`
    : `Gate FAIL · ${failedReason ? (!natalPassed && !dashaPassed ? 'Natal & Dasha <50%' : !natalPassed ? 'Natal <50%' : 'Dasha <50%') : 'Below 50%'}`;

  const extractedVerdict =
    summaryLine ||
    extractFinalVerdict(clean) ||
    `${decision} (${probabilityPct}% · Stage 1 ${gatePassed ? 'PASS' : 'FAIL'} [Natal ${resolvedNatal}%, Dasha ${resolvedDasha}%] · Transit ${transitDeliveryPct}% ${deliveryLabel}) over ${meta.askedDate} to ${meta.horizonEndDate}.`;

  const stage1: ContextualStage1Summary = {
    natalPromisePct: resolvedNatal,
    natalPassed,
    dashaBhuktiPct: resolvedDasha,
    dashaPassed,
    gatePassed,
    ...(failedReason ? { failedReason } : {}),
    ...(meta.drishtiAudit
      ? {
          activeMdLord: meta.drishtiAudit.activeMdLord,
          activeAdLord: meta.drishtiAudit.activeAdLord,
          activePdLord: meta.drishtiAudit.activePdLord,
          mdStrengthPct: meta.drishtiAudit.mdStrengthPct,
          adStrengthPct: meta.drishtiAudit.adStrengthPct,
          pdStrengthPct: meta.drishtiAudit.pdStrengthPct,
          weightedLordPct: meta.drishtiAudit.weightedLordPct,
          mdDrishtiSummary: meta.drishtiAudit.mdDrishtiSummary,
          adDrishtiSummary: meta.drishtiAudit.adDrishtiSummary,
          pdDrishtiSummary: meta.drishtiAudit.pdDrishtiSummary,
          drishtiAuditSummary: meta.drishtiAudit.summary,
          aspectedByJupiterOnActive: meta.drishtiAudit.aspectedByJupiterOnActive,
          aspectedByLagnaLordOnActive: meta.drishtiAudit.aspectedByLagnaLordOnActive
        }
      : {})
  };

  const stage2: ContextualStage2Summary = {
    slowGrahasPct: resolvedSlow,
    innerGrahasPct: resolvedInner,
    baseTransitPct,
    doubleLockActive,
    doubleLockBonusPts,
    ...(meta.drishtiAudit?.doubleLockReason ? { doubleLockReason: meta.drishtiAudit.doubleLockReason } : {}),
    transitDeliveryPct,
    deliveryBand,
    deliveryLabel,
    ...(meta.jupiterGochara
      ? {
          jupiterGocharaScorePct: meta.jupiterGochara.scorePct,
          jupiterGocharaStrong: meta.jupiterGochara.isStrong,
          jupiterGocharaSummary: meta.jupiterGochara.summary
        }
      : {})
  };

  return {
    displayMarkdown: clean,
    finalVerdict: extractedVerdict,
    contextualSummary: {
      askedDate: meta.askedDate,
      horizonEndDate: meta.horizonEndDate,
      currentDashaLabel: meta.currentDashaLabel,
      decision,
      probabilityPct,
      totalWeightageMax: 100,
      earnedWeightage: probabilityPct,
      satisfiedHalfWeightage: decision === 'YES',
      weightageStatusLabel,
      ...(peakTriggerWindow ? { peakTriggerWindow } : {}),
      ...(summaryLine ? { summaryLine } : {}),
      factors,
      modelVersion: 'v2_two_stage',
      stage1,
      stage2
    }
  };
}

export async function runContextualQuestionAnalysis(params: {
  providerId: GeneralQuestionProviderId;
  context: ContextualComputedContext;
  abortSignal?: AbortSignal;
}): Promise<GeneralQuestionSlotResult> {
  const res = await runNatalDashaAISynthesis({
    providerId: params.providerId,
    prompt: params.context.prompt,
    systemInstruction: params.context.systemInstruction,
    abortSignal: params.abortSignal
  });

  if (!res.success) {
    return {
      ...res,
      zeroTransitsVerified: false,
      displayMarkdown: '',
      parsedWindows: [],
      validationsByWindowId: {}
    };
  }

  const parsed = parseContextualSummaryFromMarkdown(res.answerMarkdown, {
    askedDate: params.context.askedDate,
    horizonEndDate: params.context.horizonEndDate,
    currentDashaLabel: params.context.currentDashaLabel,
    drishtiAudit: params.context.drishtiAudit,
    jupiterGochara: params.context.jupiterGochara
  });

  return {
    ...res,
    savedAt: new Date().toISOString(),
    promptUsed: params.context.prompt,
    systemInstructionUsed: params.context.systemInstruction,
    zeroTransitsVerified: false,
    displayMarkdown: parsed.displayMarkdown,
    finalVerdict: parsed.finalVerdict,
    parsedWindows: [],
    validationsByWindowId: {},
    contextualSummary: parsed.contextualSummary,
    contextualSkySummary: params.context.realSkyTwoYearSummary
  };
}

// =============================================================================
// INTERACTIVE VERDICT CHAT (CONTINUING THREAD FOR BOTH GENERAL & CONTEXTUAL)
// =============================================================================

function parseVerdictChatResponse(rawMarkdown: string): {
  displayMarkdown: string;
  verdictShift: VerdictShiftStatus | null;
  updatedPct: number | null;
} {
  let clean = (rawMarkdown || '').trim();
  let verdictShift: VerdictShiftStatus | null = null;
  let updatedPct: number | null = null;

  const blockRegex = /```(?:json|chat_verdict_json)\s*\n([\s\S]*?)```/gi;
  let match: RegExpExecArray | null = null;
  let foundBlock = '';
  let foundJson = '';

  while ((match = blockRegex.exec(clean)) !== null) {
    const body = (match[1] || '').trim();
    if (body.includes('"verdictShift"') || body.includes('"updatedPct"')) {
      foundBlock = match[0];
      foundJson = body;
    }
  }

  if (foundJson) {
    try {
      const obj = JSON.parse(foundJson);
      const rawShift = String(obj.verdictShift || '').toUpperCase().trim();
      if (rawShift === 'STAYS' || rawShift === 'REFINED' || rawShift === 'SHIFTED') {
        verdictShift = rawShift;
      }
      if (typeof obj.updatedPct === 'number' && Number.isFinite(obj.updatedPct)) {
        updatedPct = Math.min(100, Math.max(0, Math.round(obj.updatedPct)));
      }
      if (foundBlock) {
        clean = clean.replace(foundBlock, '').trim();
      }
    } catch {}
  }

  return { displayMarkdown: clean, verdictShift, updatedPct };
}

function condenseText(raw: string, maxChars: number): string {
  const clean = String(raw || '').trim();
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, maxChars)}\n\n[...report condensed for chat context...]`;
}

function formatIntentHint(intent?: VerdictChatIntent): string {
  if (intent === 'more_info') return 'Providing Additional Background / Real-World Context (check if the verdict still holds)';
  if (intent === 'what_if') return 'Testing a "What-If" Scenario / Alternative Action (weigh how outcomes or odds shift)';
  if (intent === 'clarify') return 'Seeking Clarity on the Verdict & Astrological Reasoning';
  return 'General Continuing Follow-Up (background context, clarity, or what-if)';
}

export function buildVerdictChatPrompt(params: {
  personId: string;
  systemId: GeneralQuestionSystemId;
  questionItem: SavedGeneralQuestionItem;
  slotData: GeneralQuestionSlotResult;
  chatHistory: VerdictChatTurn[];
  userMessage: string;
  intentTag?: VerdictChatIntent;
  profile: Partial<PersonMaster> & { person_id: string };
  placements: NatalPlacement[];
  apiIntervals?: DashaIntervalItem[];
  enrichment?: NatalV1EnrichmentInput;
}): {
  systemInstruction: string;
  prompt: string;
  approxTokens: number;
} {
  const {
    personId,
    systemId,
    questionItem,
    slotData,
    chatHistory,
    userMessage,
    intentTag,
    profile,
    placements,
    apiIntervals,
    enrichment
  } = params;

  const isContextual = questionItem.questionMode === 'contextual';
  const systemLabel = systemId === 'kp_system' ? 'Krishnamurti Paddhati (KP)' : 'Classical Parashara & Jaimini';

  const { evaluation } = evaluateNatalDashaPromise({
    personId,
    profile: profile as NatalPersonProfileInput,
    placements: placements as NatalPlacementRow[],
    apiIntervals,
    enrichment
  });

  const d1Lines = Object.values(evaluation.planetsD1).map(p => {
    const flags: string[] = [];
    if (p.isRetro) flags.push('R');
    if (p.dignity) flags.push(p.dignity);
    if (p.hasNeechaBhanga) flags.push('NB');
    if (p.isCombust) flags.push('Comb');
    return `${p.planet} | ${p.signName} | L${p.hLagna}/M${p.hMoon} | ${p.degStr} | ${p.nakshatra} P${p.pada}${flags.length ? ` | ${flags.join(',')}` : ''}`;
  });

  let systemContextBlock = '';
  if (systemId === 'kp_system') {
    const kpModel = buildKpChartModel(evaluation, placements as NatalPlacementRow[], {
      kpSnapshot: enrichment?.kpSnapshot,
      profile: profile as any
    });
    systemContextBlock = [
      `KP Lagna: ${kpModel.lagnaInfo.signName} ${kpModel.lagnaInfo.degInSignStr} (StarL:${kpModel.lagnaInfo.starLord} / SubL:${kpModel.lagnaInfo.subLord}) | Basis: ${kpModel.hasExactPlacidus ? 'Exact Placidus Cusps' : 'Equal-House Fallback'}`,
      formatKpModelBlocks(kpModel)
    ].join('\n');
  } else {
    const vargaSummaries = ['D2', 'D4', 'D7', 'D9', 'D10', 'D11', 'D12', 'D30']
      .map(k => {
        const v = evaluation.vargas[k];
        if (!v) return null;
        const occ = (v.houses || [])
          .filter(h => Array.isArray(h.planets) && h.planets.length > 0)
          .map(h => `H${h.house}(${h.sign}):${h.planets.join(',')}`)
          .join(' | ');
        return `${k} (Lagna ${v.lagnaSign}): ${occ || 'Empty'}`;
      })
      .filter(Boolean) as string[];
    systemContextBlock = [
      `Lagna: ${evaluation.lagnaSign} (L1) | Janma Rashi: ${evaluation.moonSign} (M1) | Janma Star: ${evaluation.janmaStar}`,
      `[D1 PLACEMENTS]\n${d1Lines.join('\n')}`,
      `[KEY VARGAS]\n${vargaSummaries.join('\n')}`
    ].join('\n\n');
  }

  let verdictAnchorBlock = '';
  if (isContextual && slotData.contextualSummary) {
    const cs = slotData.contextualSummary;
    const factorLines = (cs.factors || []).map(
      f => `- ${f.label} (${f.category}): ${f.earnedWeight}/${f.maxWeight} [${f.satisfied ? 'MET' : 'BELOW HALF'}] — ${f.note}`
    );
    const stage1Lines = cs.stage1
      ? [
          `Stage 1 Core Gate: ${cs.stage1.gatePassed ? 'PASS' : 'FAIL'} (Natal ${cs.stage1.natalPromisePct}% ${cs.stage1.natalPassed ? 'PASS' : 'FAIL'} | Active Dasha-Bhukti ${cs.stage1.dashaBhuktiPct}% ${cs.stage1.dashaPassed ? 'PASS' : 'FAIL'})`,
          cs.stage1.drishtiAuditSummary ? `Active Drishti Audit: ${cs.stage1.drishtiAuditSummary}` : '',
          cs.stage1.failedReason ? `Stage 1 Failed Reason: ${cs.stage1.failedReason}` : ''
        ].filter(Boolean)
      : [];
    const stage2Lines = cs.stage2
      ? [
          `Stage 2 Transit Delivery: ${cs.stage2.transitDeliveryPct}% [${cs.stage2.deliveryLabel}] (Slow 65%: ${cs.stage2.slowGrahasPct}%, Inner 35%: ${cs.stage2.innerGrahasPct}%, Base: ${cs.stage2.baseTransitPct}%, Double-Lock Bonus: +${cs.stage2.doubleLockBonusPts})`,
          cs.stage2.jupiterGocharaSummary ? `Jupiter Gochara: ${cs.stage2.jupiterGocharaSummary}` : '',
          cs.stage2.doubleLockReason ? `Double-Lock Status: ${cs.stage2.doubleLockReason}` : ''
        ].filter(Boolean)
      : [];
    verdictAnchorBlock = [
      `[RELEASED 2-YEAR CONTEXTUAL VERDICT${cs.modelVersion === 'v2_two_stage' ? ' · TWO-STAGE v2' : ' · LEGACY v1'}]`,
      `Decision: ${cs.decision} | Probability: ${cs.probabilityPct}% | Status: ${cs.weightageStatusLabel}`,
      `Horizon: ${cs.askedDate} to ${cs.horizonEndDate} | Active Dasha-Bhukti: ${cs.currentDashaLabel}${cs.peakTriggerWindow ? ` | Peak Window: ${cs.peakTriggerWindow}` : ''}`,
      ...stage1Lines,
      ...stage2Lines,
      cs.summaryLine ? `Bottom Line: ${cs.summaryLine}` : '',
      factorLines.length ? `Pillars:\n${factorLines.join('\n')}` : '',
      slotData.contextualSkySummary ? `\n[2-YEAR 8-GRAHA TRANSIT STACK (NO MOON)]\n${condenseText(slotData.contextualSkySummary, 4500)}` : ''
    ]
      .filter(Boolean)
      .join('\n');
  } else {
    const windowLines = (slotData.parsedWindows || []).map(w => {
      const val = slotData.validationsByWindowId?.[w.id];
      const auditTxt = val
        ? ` | STAGE 2 REAL-SKY AUDIT: ${val.adjustedPct ?? '?'}% (${val.verdict})${val.peakSubWindow ? `, Peak ${val.peakSubWindow}` : ''}`
        : ' | Stage 2: Not audited yet';
      return `- W${w.rank}: ${w.mdLord} MD > ${w.adLord} AD (${w.startDate}..${w.endDate}) | Promise: ${w.idealPct}%${auditTxt}\n  Mesh: ${w.requiredSlowPlanets || w.recipeSummary}`;
    });
    verdictAnchorBlock = [
      `[RELEASED GENERAL LIFETIME VERDICT]`,
      slotData.finalVerdict ? `Final Verdict:\n${slotData.finalVerdict}` : '',
      windowLines.length ? `Candidate Windows:\n${windowLines.join('\n')}` : ''
    ]
      .filter(Boolean)
      .join('\n');
  }

  const recentHistory = chatHistory.slice(-14);
  const transcriptText =
    recentHistory.length === 0
      ? '(This is the first message in this continuing chat thread.)'
      : recentHistory
          .map((turn, idx) => {
            const roleLabel = turn.role === 'user' ? 'USER' : 'ASTROLOGER';
            const tag = turn.role === 'user' && turn.intentTag ? ` [${turn.intentTag}]` : '';
            const shift =
              turn.role === 'assistant' && turn.verdictShift
                ? ` [Verdict: ${turn.verdictShift}${turn.updatedPct != null ? ` ${turn.updatedPct}%` : ''}]`
                : '';
            return `Turn ${idx + 1} — ${roleLabel}${tag}${shift}:\n${condenseText(turn.content, 2400)}`;
          })
          .join('\n\n---\n\n');

  const systemInstruction = [
    `You are a seasoned, perceptive ${systemLabel} astrologer continuing a live interactive consultation after releasing a verdict on the user's ${isContextual ? '2-year Contextual (Two-Stage Gate + Transit Weather, 8 Grahas without Moon)' : 'General Lifetime (Natal Promise & Delivery Capability)'} question.`,
    `Tone & Style: Respond conversationally and thoughtfully — think aloud naturally about how the user's new background information, clarifying question, or "what-if" scenario interacts with the chart, Dasha-Bhukti, and released verdict. Stay grounded in actual astrological mechanics; never invent placements or flatter the user.`,
    `Continuity & Verdict Integrity: Remember everything said earlier in this continuing chat thread. Explicitly tell the user whether the original verdict **STAYS** (holds firm), is **REFINED** (timing/nuance/strategy adjusts), or **SHIFTS** (materially changes based on new real-world facts or a different what-if path).`,
    isContextual
      ? `For this Contextual 2-Year question, strictly apply the Two-Stage rule: Stage 1 requires Natal Promise >=50% AND Active Dasha-Bhukti >=50% (50 exact = PASS; Bhukti/AD lord weighed highest as executor, including incoming Drishti from Jupiter, Lagna Lord, functional benefics vs malefics). Stage 2 Transit Delivery (65% Slow Grahas + 35% Inner Grahas, NO Moon, +8 bonus if Jupiter aspects active MD/AD lord AND Jupiter Gochara is strong): >=50% Clear / Visible Results, 40-49% Fluctuating / Moderate, <40% No Guarantee / Unlikely.`
      : `For this General Lifetime question, keep clear distinction between Natal Promise (Stage 1) and Real-Sky Delivery (Stage 2). If the user supplies real-world facts or tests a what-if action, evaluate which candidate window or outcome path becomes more or less likely.`,
    `At the very end of your reply, append ONE tiny fenced JSON status tag so the UI can mark your reply cleanly:`,
    '```json',
    '{"verdictShift":"STAYS","updatedPct":null}',
    '```',
    'Use "STAYS", "REFINED", or "SHIFTED" for `verdictShift`. Put an integer 0-100 in `updatedPct` ONLY when your percentage judgment actually changes or is explicitly discussed; otherwise use `null`.'
  ].join('\n');

  const prompt = [
    `[ORIGINAL ${isContextual ? 'CONTEXTUAL (2-YEAR)' : 'GENERAL (LIFETIME)'} QUESTION]`,
    questionItem.question,
    `[ASTROLOGICAL CHART BASIS — ${systemLabel.toUpperCase()}]\n${systemContextBlock}`,
    verdictAnchorBlock,
    `[RELEASED REPORT EXCERPT]\n${condenseText(slotData.displayMarkdown || slotData.answerMarkdown, 8500)}`,
    `[CONTINUING CHAT HISTORY SO FAR]\n${transcriptText}`,
    `[USER'S NEW MESSAGE]\nIntent Focus: ${formatIntentHint(intentTag)}\nMessage:\n${userMessage.trim()}`,
    `Respond directly to the user's message as the next turn in this ongoing conversation. Explain your reasoning out loud clearly, address every background detail or "what-if" subclass they raised, state whether the verdict STAYS, is REFINED, or SHIFTS, and end with the tiny JSON tag.`
  ]
    .filter(Boolean)
    .join('\n\n');

  return {
    systemInstruction,
    prompt,
    approxTokens: Math.round(prompt.length / 4)
  };
}

export async function runVerdictChatTurn(params: {
  providerId: GeneralQuestionProviderId;
  personId: string;
  systemId: GeneralQuestionSystemId;
  questionItem: SavedGeneralQuestionItem;
  slotData: GeneralQuestionSlotResult;
  chatHistory: VerdictChatTurn[];
  userMessage: string;
  intentTag?: VerdictChatIntent;
  profile: Partial<PersonMaster> & { person_id: string };
  placements: NatalPlacement[];
  apiIntervals?: DashaIntervalItem[];
  enrichment?: NatalV1EnrichmentInput;
  abortSignal?: AbortSignal;
}): Promise<{
  userTurn?: VerdictChatTurn;
  assistantTurn?: VerdictChatTurn;
  cancelled?: boolean;
  error?: string;
}> {
  const cleanMsg = params.userMessage.trim();
  if (!cleanMsg) {
    return { error: 'Please enter a message before sending.' };
  }

  const built = buildVerdictChatPrompt({
    personId: params.personId,
    systemId: params.systemId,
    questionItem: params.questionItem,
    slotData: params.slotData,
    chatHistory: params.chatHistory,
    userMessage: cleanMsg,
    intentTag: params.intentTag,
    profile: params.profile,
    placements: params.placements,
    apiIntervals: params.apiIntervals,
    enrichment: params.enrichment
  });

  const userTurn: VerdictChatTurn = {
    id: `u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    role: 'user',
    content: cleanMsg,
    intentTag: params.intentTag,
    createdAt: new Date().toISOString()
  };

  const res = await runNatalDashaAISynthesis({
    providerId: params.providerId,
    prompt: built.prompt,
    systemInstruction: built.systemInstruction,
    abortSignal: params.abortSignal
  });

  if (!res.success) {
    return {
      cancelled: res.cancelled,
      error: res.error || 'Could not generate chat response.'
    };
  }

  const parsed = parseVerdictChatResponse(res.answerMarkdown);
  const assistantTurn: VerdictChatTurn = {
    id: `a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    role: 'assistant',
    content: parsed.displayMarkdown || res.answerMarkdown,
    createdAt: new Date().toISOString(),
    modelUsed: res.modelUsed,
    executionTimeMs: res.executionTimeMs,
    verdictShift: parsed.verdictShift,
    updatedPct: parsed.updatedPct,
    promptUsed: built.prompt,
    systemInstructionUsed: built.systemInstruction,
    tokenTelemetry: res.tokenTelemetry
  };

  return { userTurn, assistantTurn };
}


