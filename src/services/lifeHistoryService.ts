import { DashaIntervalItem } from '../data/apiService';
import { NatalPlacement, PersonMaster } from '../data/horoscopeData';
import {
  evaluateLifetimeNatalWindows,
  evaluateNatalDashaPromise,
  LifetimeNatalEvaluation,
  NatalDashaPromiseEvaluation,
  NatalMdOption,
  NatalPersonProfileInput,
  NatalPlacementRow,
  NatalV1EnrichmentInput
} from './natalDashaPromiseEngine';
import {
  buildNatalLifetimeGeneralPrompt,
  NatalDashaAiSynthesisResult,
  NatalDashaPromptResult,
  runNatalDashaAISynthesis
} from './natalDashaPromptBuilder';
import {
  buildKpChartModel,
  buildKpGeneralFollowUpPrompt,
  buildKpGeneralLifetimePrompt,
  buildKpHoraryChart,
  computeKpRulingPlanets,
  evaluateKpGeneralDomains,
  formatKpHoraryBlock,
  formatKpRulingPlanetsBlock,
  KpChartModel,
  KpGeneralDomainsEvaluation,
  KpHoraryResult,
  KpRulingPlanets
} from './kpAstrologyEngine';

export type LifeHistoryProviderId = 'gemini_pro' | 'claude_fable';
export type LifeHistorySystemId = 'parashara_jaimini' | 'kp_system';
export type LifeHistoryStorageSlotId = 'gemini_pro' | 'claude_fable' | 'kp_gemini_pro' | 'kp_claude_fable';

export function resolveLifeHistoryStorageSlot(
  systemId: LifeHistorySystemId,
  providerId: LifeHistoryProviderId
): LifeHistoryStorageSlotId {
  if (systemId === 'kp_system') {
    return providerId === 'gemini_pro' ? 'kp_gemini_pro' : 'kp_claude_fable';
  }
  return providerId;
}

export interface LifeHistoryFollowUpTurn {
  id: string;
  question: string;
  answerMarkdown: string;
  modelUsed: string;
  executionTimeMs: number;
  createdAt: string;
  promptUsed?: string;
  systemInstructionUsed?: string;
  tokenTelemetry?: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
  };
}

export interface StoredLifeHistoryReport extends NatalDashaAiSynthesisResult {
  savedAt?: string;
  promptUsed?: string;
  systemInstructionUsed?: string;
  followUps?: LifeHistoryFollowUpTurn[];
}

export type LifeHistoryReportsByProvider = Partial<Record<LifeHistoryStorageSlotId, StoredLifeHistoryReport>>;

export interface LifeHistoryBirthOverrideInput {
  date?: string;
  time?: string;
  place?: string;
  ayanamsa?: string;
  horaryNumber?: number;
  queryPlace?: string;
}

export interface LifeHistoryComputedContext {
  personId: string;
  systemId: LifeHistorySystemId;
  profile: NatalPersonProfileInput;
  placements: NatalPlacement[];
  dashaTree: NatalMdOption[];
  evaluation: NatalDashaPromiseEvaluation;
  lifetimeEval: LifetimeNatalEvaluation;
  kpModel: KpChartModel;
  kpDomains: KpGeneralDomainsEvaluation;
  rulingPlanets?: KpRulingPlanets;
  horaryResult?: KpHoraryResult | null;
  promptResult: NatalDashaPromptResult;
}

const LIFE_HISTORY_STORAGE_KEY = 'astro_life_history_reports_v1';

export function formatLifeHistoryPromptForCopy(systemInstruction: string, prompt: string): string {
  const sys = (systemInstruction || '').trim();
  const usr = (prompt || '').trim();
  if (!sys) return usr;
  return `[SYSTEM INSTRUCTION]\n${sys}\n\n[USER PROMPT]\n${usr}`;
}

export function loadCachedLifeHistoriesMap(): Record<string, LifeHistoryReportsByProvider> {
  try {
    if (typeof window === 'undefined') return {};
    const raw = localStorage.getItem(LIFE_HISTORY_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeCachedLifeHistoryEntry(personId: string, reports: LifeHistoryReportsByProvider): void {
  try {
    if (typeof window === 'undefined') return;
    const all = loadCachedLifeHistoriesMap();
    if (Object.keys(reports).length === 0) {
      delete all[personId];
    } else {
      all[personId] = reports;
    }
    localStorage.setItem(LIFE_HISTORY_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // Ignore storage quota errors
  }
}

export async function loadProfileLifeHistories(personId: string): Promise<LifeHistoryReportsByProvider> {
  const cached = loadCachedLifeHistoriesMap()[personId] || {};
  try {
    const res = await fetch(`/api/life-history?person_id=${encodeURIComponent(personId)}`);
    if (res.ok) {
      const data = await res.json();
      const serverReports: LifeHistoryReportsByProvider =
        data?.reports && typeof data.reports === 'object' ? data.reports : {};
      const resolved: LifeHistoryReportsByProvider =
        data?.updatedAt !== null && data?.updatedAt !== undefined
          ? serverReports
          : { ...cached, ...serverReports };
      writeCachedLifeHistoryEntry(personId, resolved);
      return resolved;
    }
  } catch {
    // Fallback to browser cache if backend is temporarily unreachable
  }
  return cached;
}

export async function deleteProfileLifeHistory(
  personId: string,
  slotId: LifeHistoryStorageSlotId
): Promise<LifeHistoryReportsByProvider> {
  const cached = loadCachedLifeHistoriesMap()[personId] || {};
  const optimistic: LifeHistoryReportsByProvider = { ...cached };
  delete optimistic[slotId];
  writeCachedLifeHistoryEntry(personId, optimistic);

  try {
    const res = await fetch(
      `/api/life-history?person_id=${encodeURIComponent(personId)}&provider_id=${encodeURIComponent(slotId)}`,
      { method: 'DELETE' }
    );
    if (res.ok) {
      const data = await res.json();
      if (data?.reports && typeof data.reports === 'object') {
        writeCachedLifeHistoryEntry(personId, data.reports);
        return data.reports;
      }
    }
  } catch {
    // Local cache remains updated
  }
  return optimistic;
}

export async function saveProfileLifeHistory(
  personId: string,
  slotId: LifeHistoryStorageSlotId,
  report: StoredLifeHistoryReport
): Promise<LifeHistoryReportsByProvider> {
  const cached = loadCachedLifeHistoriesMap()[personId] || {};
  const enrichedReport: StoredLifeHistoryReport = {
    ...report,
    savedAt: report.savedAt || new Date().toISOString()
  };
  const optimistic: LifeHistoryReportsByProvider = {
    ...cached,
    [slotId]: enrichedReport
  };
  writeCachedLifeHistoryEntry(personId, optimistic);

  try {
    const res = await fetch('/api/life-history', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        person_id: personId,
        provider_id: slotId,
        report: enrichedReport
      })
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.reports && typeof data.reports === 'object') {
        writeCachedLifeHistoryEntry(personId, data.reports);
        return data.reports;
      }
    }
  } catch {
    // Local cache remains intact
  }
  return optimistic;
}

export async function deleteProfileLifeHistoryReport(
  personId: string,
  slotId: LifeHistoryStorageSlotId
): Promise<LifeHistoryReportsByProvider> {
  const cached = { ...(loadCachedLifeHistoriesMap()[personId] || {}) };
  delete cached[slotId];
  writeCachedLifeHistoryEntry(personId, cached);

  try {
    const res = await fetch(
      `/api/life-history?person_id=${encodeURIComponent(personId)}&provider_id=${encodeURIComponent(slotId)}`,
      { method: 'DELETE' }
    );
    if (res.ok) {
      const data = await res.json();
      if (data?.reports && typeof data.reports === 'object') {
        const synced = { ...data.reports };
        delete synced[slotId];
        writeCachedLifeHistoryEntry(personId, synced);
        return synced;
      }
    }
  } catch {
    // Local cache deletion remains intact
  }
  return cached;
}

export async function saveProfileLifeHistoryFollowUp(
  personId: string,
  slotId: LifeHistoryStorageSlotId,
  followUpTurn: LifeHistoryFollowUpTurn
): Promise<LifeHistoryReportsByProvider> {
  const cached = loadCachedLifeHistoriesMap()[personId] || {};
  const currentReport = cached[slotId];
  const existingFollowUps = Array.isArray(currentReport?.followUps) ? currentReport.followUps : [];
  const nextFollowUps = [...existingFollowUps, followUpTurn];

  const optimistic: LifeHistoryReportsByProvider = currentReport
    ? {
        ...cached,
        [slotId]: {
          ...currentReport,
          followUps: nextFollowUps
        }
      }
    : cached;

  if (currentReport) {
    writeCachedLifeHistoryEntry(personId, optimistic);
  }

  try {
    const res = await fetch('/api/life-history', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        person_id: personId,
        provider_id: slotId,
        action: 'append_follow_up',
        follow_up: followUpTurn
      })
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.reports && typeof data.reports === 'object') {
        writeCachedLifeHistoryEntry(personId, data.reports);
        return data.reports;
      }
    }
  } catch {
    // Local cache remains intact
  }
  return optimistic;
}

const COMPLETE_LIFE_HISTORY_QUESTION =
  'Prepare an exhaustive Complete Life History & Life Overview from this natal chart (D1, D9, Divisional Vargas D2..D60, Shadbala, SAV/BAV, Yogas, Doshas, Jaimini, and the entire Vimshottari Mahadasha/Antardasha/Pratyantardasha lifeline). Cover in complete detail: (1) How the entire life plays out chronologically from early life through the middle part of life and later years (the complete life lifeline); (2) Family life, parents, home, children, and lineage; (3) Career trajectory, authority, work style, transitions, and peak professional periods; (4) Health, vitality, constitutional vulnerabilities, and caution corridors; (5) Love, romance, whether marriage is promised, likely marriage windows, spouse nature, and what married life will look like; (6) Income, finance, exact revenue streams (where income comes from, what the stream looks like across stages), and concrete revenue opportunities across life.';

const COMPLETE_LIFE_HISTORY_OUTPUT_STRUCTURE = [
  'Respond in clean, well-structured, publication-grade Markdown prose and pipe tables (NO JSON fences, NO raw HTML tags like <br> or <b>). Always leave a blank line before and after headings, bullet/numbered lists, and Markdown tables. Strictly DO NOT invent Gochara transits; ground every statement in the supplied Natal Charts (D1, D9, Vargas D2..D30), SAV/BAV, Shadbala, Yogas/Doshas, Jaimini, and Vimshottari MD > AD > PD dates.',
  'Deliver complete depth across ALL 7 sections below using consistent `###` / `####` subheadings, concise bold-lead bullets, and clean narrative paragraphs — do not skip any topic:',
  '',
  '### 1. Executive Life Overview & Complete Life Lifeline (Early, Middle & Later Life)',
  '- Paint the overarching life trajectory and soul-karma arc from D1 Lagna, Moon, Sun, Atmakaraka, and D9 Navamsa.',
  '- Walk chronologically under `####` stage subheadings through Early Life, the **Middle Part of Life** (prime productive/transformative decades), and Mature/Later Life along the Vimshottari Mahadasha spine, naming exact MD > AD date ranges and key turning points.',
  '',
  '### 2. Career Trajectory & Professional Evolution',
  '- Explain how the career will look across life stages: suitable industries, leadership/authority vs specialist/advisory roles, employment vs independent consulting/business, stability vs transitions.',
  '- Cite D1 (L10, L6, L11, Sun/Saturn/Mercury), D10 (Dasamsa), Shadbala, and peak career MD > AD > PD windows.',
  '',
  '### 3. Income, Finance, Revenue Streams & Revenue Opportunities',
  '- Explicitly detail **where the revenue streams will come from** and **what the income stream will look like** (steady primary earnings, side/parallel streams, asset/property income, investments, advisory/partnerships, lumpy vs steady cashflow).',
  '- Detail concrete **revenue opportunities** across the middle part of life and later life, plus expenditure/debt caution periods, citing D1 (L2, L11, L5, L9, L4), D2 (Hora), D11 (Ekadasamsa), D4, and SAV/BAV bindus.',
  '',
  '### 4. Love, Romance, Marriage Promise & Married Life',
  '- Address directly whether marriage/long-term partnership is promised, likely timing windows (MD > AD > PD), love & romance dynamics, and partner/spouse temperament.',
  '- Describe in realistic detail **what married life will look like** (day-to-day harmony, communication, responsibilities, friction/watch-out corridors, and long-term bonding), citing D1 (L7, L5, L11, L12, Venus/Jupiter), D9 (Navamsha), D7, and D30.',
  '',
  '### 5. Family Life, Home, Children & Domestic Stability',
  '- Detail family background, bond with mother/father/siblings, children/progeny indicators, domestic environment, and property/real-estate acquisition windows across life stages (D1 L4/L2/L5/L9, D4, D12, D7, D16).',
  '',
  '### 6. Health, Vitality & Life-Wide Watch-Out Corridors',
  '- Detail constitutional strengths, vulnerable bodily systems, stress/recovery cycles, and the top caution/watch-out MD > AD > PD windows across the entire life with practical preventative guidance (D1 L1/L6/L8/L12, D6, D8, D27, D30).',
  '',
  '### 7. Complete Life Lifeline Summary Table (Early, Middle & Later Life Milestones)',
  '- Provide a clean Markdown pipe table (`| Period & Dates | Life Stage | Career & Revenue Stream | Love / Marriage & Family | Health & Watch-Outs |`) covering each major Mahadasha / Life Chapter.',
  '- Close with a brief 2-line note confirming that this Life History reflects pure Natal Chart + Vimshottari promise (external delivery timing is modulated by Gochara transits).'
].join('\n');

export function buildCompleteLifeHistoryContext(params: {
  personId: string;
  profile: Partial<PersonMaster> & { person_id: string };
  placements: NatalPlacement[];
  apiIntervals?: DashaIntervalItem[];
  enrichment?: NatalV1EnrichmentInput;
  customFocusNote?: string;
  systemId?: LifeHistorySystemId;
  birthOverride?: LifeHistoryBirthOverrideInput;
  horaryNumber?: number;
  queryPlace?: string;
  queryDateIso?: string;
  queryTime24?: string;
}): LifeHistoryComputedContext {
  const {
    personId,
    profile,
    placements,
    apiIntervals,
    enrichment,
    customFocusNote,
    systemId = 'parashara_jaimini',
    birthOverride,
    horaryNumber,
    queryPlace,
    queryDateIso,
    queryTime24
  } = params;

  const { dashaTree, evaluation } = evaluateNatalDashaPromise({
    personId,
    profile: profile as NatalPersonProfileInput,
    placements: placements as NatalPlacementRow[],
    apiIntervals,
    enrichment
  });

  const todayIso = new Date().toISOString().slice(0, 10);
  const lifetimeEval = evaluateLifetimeNatalWindows(evaluation, dashaTree, todayIso);
  const kpModel = buildKpChartModel(evaluation, placements as NatalPlacementRow[], {
    kpSnapshot: enrichment?.kpSnapshot,
    birthOverride,
    profile: profile as any
  });
  const kpDomains = evaluateKpGeneralDomains(kpModel, lifetimeEval, dashaTree);

  const effectivePlace = (queryPlace || birthOverride?.queryPlace || birthOverride?.place || profile.place_of_birth || '').trim();
  const effectiveHoraryNum = horaryNumber ?? birthOverride?.horaryNumber;
  const rulingPlanets = computeKpRulingPlanets({
    timestampIso: queryDateIso || todayIso,
    queryTime24,
    queryPlace: effectivePlace || undefined
  });
  const horaryResult = effectiveHoraryNum
    ? buildKpHoraryChart({
        horaryNumber: effectiveHoraryNum,
        queryDateIso: queryDateIso || todayIso,
        queryTime24,
        queryPlace: effectivePlace || undefined
      })
    : null;

  const cleanNote = (customFocusNote || '').trim();

  if (systemId === 'kp_system') {
    const kpPromptResult = buildKpGeneralLifetimePrompt({
      evaluation,
      lifetimeEval,
      dashaTree,
      kpModel,
      kpDomains,
      includeKpTransits: true,
      focusQuestion: cleanNote || undefined,
      todayIso,
      rulingPlanets,
      horaryResult
    });

    return {
      personId,
      systemId: 'kp_system',
      profile: profile as NatalPersonProfileInput,
      placements,
      dashaTree,
      evaluation,
      lifetimeEval,
      kpModel,
      kpDomains,
      rulingPlanets,
      horaryResult,
      promptResult: kpPromptResult
    };
  }

  const focusQ = cleanNote
    ? `${COMPLETE_LIFE_HISTORY_QUESTION} Additional native focus note: ${cleanNote}`
    : COMPLETE_LIFE_HISTORY_QUESTION;

  const basePromptResult = buildNatalLifetimeGeneralPrompt({
    evaluation,
    rawPlacements: placements as NatalPlacementRow[],
    dashaTree,
    lifetimeEval,
    focusQuestion: focusQ
  });

  // Replace [OUTPUT STRUCTURE] with the dedicated 7-section Complete Life History structure
  const outMarker = '\n\n[OUTPUT STRUCTURE]\n';
  const fqMarker = '\n\n[FOCUS QUESTION]\n';
  const outIdx = basePromptResult.prompt.indexOf(outMarker);
  const fqIdx = basePromptResult.prompt.indexOf(fqMarker);

  let finalPrompt = basePromptResult.prompt;
  if (outIdx >= 0 && fqIdx > outIdx) {
    const prefix = basePromptResult.prompt.slice(0, outIdx);
    const suffix = basePromptResult.prompt.slice(fqIdx);
    finalPrompt = `${prefix}${outMarker}${COMPLETE_LIFE_HISTORY_OUTPUT_STRUCTURE}${suffix}`;
  }

  const promptResult: NatalDashaPromptResult = {
    ...basePromptResult,
    prompt: finalPrompt,
    scopeLabel: 'Complete Life History & Overview (D1, D9, Vargas, Life Lifeline — Purely Natal)',
    charCount: finalPrompt.length,
    approxTokens: Math.round(finalPrompt.length / 4)
  };

  return {
    personId,
    systemId: 'parashara_jaimini',
    profile: profile as NatalPersonProfileInput,
    placements,
    dashaTree,
    evaluation,
    lifetimeEval,
    kpModel,
    kpDomains,
    rulingPlanets,
    horaryResult,
    promptResult
  };
}

export async function fetchPersonFullLifelineBundle(
  personId: string,
  fallbackProfile: Partial<PersonMaster> & { person_id: string },
  fallbackPlacements: NatalPlacement[]
): Promise<{
  profile: Partial<PersonMaster> & { person_id: string };
  placements: NatalPlacement[];
  apiIntervals?: DashaIntervalItem[];
  enrichment?: NatalV1EnrichmentInput;
}> {
  let profile = fallbackProfile;
  let placements = fallbackPlacements;
  let apiIntervals: DashaIntervalItem[] | undefined;
  let enrichment: NatalV1EnrichmentInput | undefined;

  try {
    const hasDob = Boolean(profile?.date_of_birth && /^\d{4}-\d{2}-\d{2}$/.test(profile.date_of_birth));
    const dobYear = hasDob ? (parseInt(profile.date_of_birth!.slice(0, 4), 10) || 1976) : 1900;
    const startIso = hasDob ? profile.date_of_birth! : '1900-01-01';
    const endIso = hasDob ? `${dobYear + 112}-12-31` : '2150-12-31';

    const queryRes = await fetch('/api/horoscope/query', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        person_id: personId,
        start_date: startIso,
        end_date: endIso,
        format: 'full'
      })
    });

    if (queryRes.ok) {
      const json = await queryRes.json();
      if (json?.person_profile) profile = json.person_profile;
      const d1 = json?.natal_placements?.D1_rashi_chart?.bodies || [];
      const d9 = json?.natal_placements?.D9_navamsha_chart?.bodies || [];
      if (d1.length > 0 || d9.length > 0) {
        placements = [
          ...d1.map((b: any) => ({ ...b, chart_type: 'D1' })),
          ...d9.map((b: any) => ({ ...b, chart_type: 'D9' }))
        ];
      }
      if (Array.isArray(json?.vimshottari_dasha_intervals?.intervals)) {
        apiIntervals = json.vimshottari_dasha_intervals.intervals;
      }
      if (json?.natal_v1_enrichment) {
        enrichment = json.natal_v1_enrichment;
      }
    }
  } catch {
    // Graceful local fallback
  }

  return { profile, placements, apiIntervals, enrichment };
}

export async function runSingleProviderLifeHistory(params: {
  providerId: LifeHistoryProviderId;
  context: LifeHistoryComputedContext;
  abortSignal?: AbortSignal;
}): Promise<StoredLifeHistoryReport> {
  const res = await runNatalDashaAISynthesis({
    providerId: params.providerId,
    prompt: params.context.promptResult.prompt,
    systemInstruction: params.context.promptResult.systemInstruction,
    abortSignal: params.abortSignal
  });
  return {
    ...res,
    savedAt: res.success ? new Date().toISOString() : undefined,
    promptUsed: params.context.promptResult.prompt,
    systemInstructionUsed: params.context.promptResult.systemInstruction
  };
}

export function buildLifeHistoryFollowUpPrompt(params: {
  providerId: LifeHistoryProviderId;
  context: LifeHistoryComputedContext;
  priorReport: StoredLifeHistoryReport;
  followUpQuestion: string;
}): { prompt: string; systemInstruction: string } {
  const { providerId, context, priorReport, followUpQuestion } = params;
  const providerLabel = providerId === 'gemini_pro' ? 'Gemini' : 'Fable';

  const basePrompt =
    priorReport.promptUsed && priorReport.promptUsed.trim()
      ? priorReport.promptUsed
      : context.promptResult.prompt;
  const systemInstruction =
    priorReport.systemInstructionUsed && priorReport.systemInstructionUsed.trim()
      ? priorReport.systemInstructionUsed
      : context.promptResult.systemInstruction;

  if (context.systemId === 'kp_system') {
    const priorFollowUps = (Array.isArray(priorReport.followUps) ? priorReport.followUps : []).map(t => ({
      question: t.question,
      answerMarkdown: t.answerMarkdown
    }));
    const liveExtras: string[] = [];
    if (context.rulingPlanets) liveExtras.push(formatKpRulingPlanetsBlock(context.rulingPlanets));
    if (context.horaryResult) liveExtras.push(formatKpHoraryBlock(context.horaryResult));
    const qWithLiveContext = liveExtras.length
      ? `${followUpQuestion.trim()}\n\n[LIVE QUERY RULING PLANETS / HORARY SNAPSHOT]\n${liveExtras.join('\n\n')}`
      : followUpQuestion;

    return buildKpGeneralFollowUpPrompt({
      basePrompt,
      baseSystemInstruction: systemInstruction,
      priorReportMarkdown: priorReport.answerMarkdown || '',
      priorFollowUps,
      followUpQuestion: qWithLiveContext,
      includeKpTransits: true,
      providerLabel
    });
  }

  const outMarker = '\n\n[OUTPUT STRUCTURE]\n';
  const outIdx = basePrompt.indexOf(outMarker);
  const coreBasePrompt = outIdx >= 0 ? basePrompt.slice(0, outIdx) : basePrompt;

  const extraBlocks: string[] = [
    `[GENERATED LIFE HISTORY REPORT — ${providerLabel.toUpperCase()}]\n${(priorReport.answerMarkdown || '').trim()}`
  ];

  const priorFollowUps = Array.isArray(priorReport.followUps) ? priorReport.followUps : [];
  if (priorFollowUps.length > 0) {
    const historyBody = priorFollowUps
      .map(
        (turn, idx) =>
          `Follow-Up Q${idx + 1}: ${turn.question.trim()}\nFollow-Up A${idx + 1}:\n${turn.answerMarkdown.trim()}`
      )
      .join('\n\n---\n\n');
    extraBlocks.push(`[PRIOR FOLLOW-UP CLARIFICATIONS]\n${historyBody}`);
  }

  const followUpOutputStructure = [
    'Respond in clean, publication-grade Markdown prose and pipe tables (NO JSON fences, NO raw HTML tags like <br> or <b>). Strictly DO NOT invent or assume Gochara transits.',
    `The user is asking a specific follow-up question to clarify what was stated in the [GENERATED LIFE HISTORY REPORT — ${providerLabel.toUpperCase()}] above.`,
    '### 1. Direct Clarification & Answer',
    '- Answer the specific [FOLLOW-UP QUESTION] directly up front, explicitly referencing the relevant statements, life stages, or MD > AD > PD date windows from your Generated Life History Report above.',
    '### 2. Chart Evidence & Exact Reasoning (D1, D9, Vargas, Strengths & Dasha Spine)',
    '- Support your clarification with exact planetary seats, lordships (L#/M#), D9/Divisional Vargas (H#), Shadbala, SAV/BAV, Yogas/Doshas, and Vimshottari MD > AD > PD windows from the chart data above.',
    '### 3. Practical Summary & Timing Takeaways',
    '- Conclude with concise, concrete takeaways (noting briefly that external trigger timing depends on Gochara transits).'
  ].join('\n');

  extraBlocks.push(
    `[OUTPUT STRUCTURE]\n${followUpOutputStructure}`,
    `[FOLLOW-UP QUESTION]\n${followUpQuestion.trim()}`
  );

  return {
    prompt: [coreBasePrompt, ...extraBlocks].join('\n\n'),
    systemInstruction
  };
}

export async function runLifeHistoryFollowUpQuestion(params: {
  providerId: LifeHistoryProviderId;
  context: LifeHistoryComputedContext;
  priorReport: StoredLifeHistoryReport;
  followUpQuestion: string;
  abortSignal?: AbortSignal;
}): Promise<{
  success: boolean;
  cancelled?: boolean;
  error?: string;
  turn?: LifeHistoryFollowUpTurn;
  promptSent: string;
  systemInstruction: string;
}> {
  const cleanQuestion = params.followUpQuestion.trim();
  const { prompt, systemInstruction } = buildLifeHistoryFollowUpPrompt({
    providerId: params.providerId,
    context: params.context,
    priorReport: params.priorReport,
    followUpQuestion: cleanQuestion
  });

  const res = await runNatalDashaAISynthesis({
    providerId: params.providerId,
    prompt,
    systemInstruction,
    abortSignal: params.abortSignal
  });

  if (!res.success) {
    return {
      success: false,
      cancelled: res.cancelled,
      error: res.error || 'Follow-up synthesis failed.',
      promptSent: prompt,
      systemInstruction
    };
  }

  const turn: LifeHistoryFollowUpTurn = {
    id: `lhf-${Date.now()}-${params.providerId}-${Math.random().toString(36).slice(2, 6)}`,
    question: cleanQuestion,
    answerMarkdown: res.answerMarkdown,
    modelUsed: res.modelUsed,
    executionTimeMs: res.executionTimeMs,
    createdAt: new Date().toISOString(),
    promptUsed: prompt,
    systemInstructionUsed: systemInstruction,
    tokenTelemetry: res.tokenTelemetry
  };

  return {
    success: true,
    turn,
    promptSent: prompt,
    systemInstruction
  };
}
