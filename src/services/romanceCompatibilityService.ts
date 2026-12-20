import { DashaIntervalItem } from '../data/apiService';
import { NatalPlacement, PersonMaster } from '../data/horoscopeData';
import {
  getGrahaTransitPosition,
  toCanonicalNakshatraName
} from '../data/transitEphemeris';
import { CALIBRATED_ASHTAKAVARGA_001ME, SHADBALA_STRENGTHS_001ME, isChartSignature001ME } from '../data/vargaAndStrengthData';
import {
  cleanNatalPlanetName,
  cleanNatalSignName,
  evaluateLifetimeNatalWindows,
  evaluateNatalDashaPromise,
  LifetimeNatalEvaluation,
  NatalDashaPromiseEvaluation,
  NatalMdOption,
  NatalPersonProfileInput,
  NatalPlacementRow,
  NatalV1EnrichmentInput,
  PlanetD1Summary
} from './natalDashaPromiseEngine';
import {
  NatalDashaAiSynthesisResult,
  NatalDashaPromptResult,
  runNatalDashaAISynthesis
} from './natalDashaPromptBuilder';
import {
  buildCelestialLoveStarTransitLines,
  buildKpChartModel,
  buildKpChronologicalDbaSections,
  buildKpHoraryChart,
  computeKpRulingPlanets,
  formatKpHoraryBlock,
  formatKpModelBlocks,
  formatKpRulingPlanetsBlock,
  getKpConfidenceAndMissingRulesBlock,
  getKpFollowUpDomainRoutingRules,
  KpChartModel,
  KpHoraryResult,
  KpRulingPlanets,
  selectFilteredKpSignificators
} from './kpAstrologyEngine';

export type RomanceCompatibilityProviderId = 'gemini_pro' | 'claude_fable';
export type RomanceSystemId = 'parashara_jaimini' | 'kp_system';
export type RomanceStorageSlotId = 'gemini_pro' | 'claude_fable' | 'kp_gemini_pro' | 'kp_claude_fable';

export function resolveRomanceStorageSlot(
  systemId: RomanceSystemId,
  providerId: RomanceCompatibilityProviderId
): RomanceStorageSlotId {
  if (systemId === 'kp_system') {
    return providerId === 'claude_fable' ? 'kp_claude_fable' : 'kp_gemini_pro';
  }
  return providerId;
}

export interface RomanceFollowUpTurn {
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

export interface StoredRomanceCompatibilityReport extends NatalDashaAiSynthesisResult {
  savedAt?: string;
  promptUsed?: string;
  systemInstructionUsed?: string;
  followUps?: RomanceFollowUpTurn[];
}

export type RomanceReportsByProvider = Partial<
  Record<RomanceStorageSlotId, StoredRomanceCompatibilityReport>
>;

export interface RomanceBirthOverrideInput {
  date?: string;
  time?: string;
  place?: string;
  ayanamsa?: string;
  horaryNumber?: number;
  queryPlace?: string;
}

export interface RomanceKeyAnchors {
  seventhSign: string;
  seventhLord: string;
  seventhLordSummary: PlanetD1Summary | undefined;
  dkPlanet: string;
  dkSummary: PlanetD1Summary | undefined;
  ulSign: string;
  ulHouseL: number;
  ulHouseM: number;
  ulLord: string;
  ulLordSummary: PlanetD1Summary | undefined;
  vargottamaPlanets: string[];
  upcomingLoveGocharaHeadline: string;
  kp7Csl: string;
  kp5Csl: string;
  kp11Csl: string;
  kpLovePromiseHeadline: string;
  rulingPlanetsSummary?: string;
  birthLine: string;
  missingBirthFields: string[];
}

export interface RomanceCompatibilityComputedContext {
  personId: string;
  systemId: RomanceSystemId;
  profile: NatalPersonProfileInput;
  placements: NatalPlacement[];
  dashaTree: NatalMdOption[];
  evaluation: NatalDashaPromiseEvaluation;
  lifetimeEval: LifetimeNatalEvaluation;
  kpModel: KpChartModel;
  rulingPlanets?: KpRulingPlanets;
  horaryResult?: KpHoraryResult | null;
  anchors: RomanceKeyAnchors;
  promptResult: NatalDashaPromptResult;
}

const ROMANCE_STORAGE_KEY = 'astro_romance_compatibility_reports_v1';

const SIGN_NAMES_EN = [
  'Aries',
  'Taurus',
  'Gemini',
  'Cancer',
  'Leo',
  'Virgo',
  'Libra',
  'Scorpio',
  'Sagittarius',
  'Capricorn',
  'Aquarius',
  'Pisces'
];

const SIGN_PRIMARY_LORD: Record<number, string> = {
  1: 'Mars',
  2: 'Venus',
  3: 'Mercury',
  4: 'Moon',
  5: 'Sun',
  6: 'Mercury',
  7: 'Venus',
  8: 'Mars',
  9: 'Jupiter',
  10: 'Saturn',
  11: 'Saturn',
  12: 'Jupiter'
};

export function formatRomancePromptForCopy(systemInstruction: string, prompt: string): string {
  const sys = (systemInstruction || '').trim();
  const usr = (prompt || '').trim();
  if (!sys) return usr;
  return `[SYSTEM INSTRUCTION]\n${sys}\n\n[USER PROMPT]\n${usr}`;
}

export function loadCachedRomanceReportsMap(): Record<string, RomanceReportsByProvider> {
  try {
    if (typeof window === 'undefined') return {};
    const raw = localStorage.getItem(ROMANCE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeCachedRomanceEntry(personId: string, reports: RomanceReportsByProvider): void {
  try {
    if (typeof window === 'undefined') return;
    const all = loadCachedRomanceReportsMap();
    if (Object.keys(reports).length === 0) {
      delete all[personId];
    } else {
      all[personId] = reports;
    }
    localStorage.setItem(ROMANCE_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // Ignore storage quota errors
  }
}

export async function loadProfileRomanceReports(personId: string): Promise<RomanceReportsByProvider> {
  const cached = loadCachedRomanceReportsMap()[personId] || {};
  try {
    const res = await fetch(`/api/romance-compatibility?person_id=${encodeURIComponent(personId)}`);
    if (res.ok) {
      const data = await res.json();
      const serverReports: RomanceReportsByProvider =
        data?.reports && typeof data.reports === 'object' ? data.reports : {};
      const resolved: RomanceReportsByProvider =
        data?.updatedAt !== null && data?.updatedAt !== undefined
          ? serverReports
          : { ...cached, ...serverReports };
      writeCachedRomanceEntry(personId, resolved);
      return resolved;
    }
  } catch {
    // Graceful local cache fallback
  }
  return cached;
}

export async function saveProfileRomanceReport(
  personId: string,
  slotId: RomanceStorageSlotId,
  report: StoredRomanceCompatibilityReport
): Promise<RomanceReportsByProvider> {
  const cached = loadCachedRomanceReportsMap()[personId] || {};
  const enrichedReport: StoredRomanceCompatibilityReport = {
    ...report,
    savedAt: report.savedAt || new Date().toISOString()
  };
  const optimistic: RomanceReportsByProvider = {
    ...cached,
    [slotId]: enrichedReport
  };
  writeCachedRomanceEntry(personId, optimistic);

  try {
    const res = await fetch('/api/romance-compatibility', {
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
        writeCachedRomanceEntry(personId, data.reports);
        return data.reports;
      }
    }
  } catch {
    // Keep browser cache intact
  }
  return optimistic;
}

export async function deleteProfileRomanceReport(
  personId: string,
  slotId: RomanceStorageSlotId
): Promise<RomanceReportsByProvider> {
  const cached = { ...(loadCachedRomanceReportsMap()[personId] || {}) };
  delete cached[slotId];
  writeCachedRomanceEntry(personId, cached);

  try {
    const res = await fetch(
      `/api/romance-compatibility?person_id=${encodeURIComponent(personId)}&provider_id=${encodeURIComponent(slotId)}`,
      { method: 'DELETE' }
    );
    if (res.ok) {
      const data = await res.json();
      if (data?.reports && typeof data.reports === 'object') {
        const synced = { ...data.reports };
        delete synced[slotId];
        writeCachedRomanceEntry(personId, synced);
        return synced;
      }
    }
  } catch {
    // Keep browser cache removal intact
  }
  return cached;
}

export async function saveProfileRomanceFollowUp(
  personId: string,
  slotId: RomanceStorageSlotId,
  followUpTurn: RomanceFollowUpTurn
): Promise<RomanceReportsByProvider> {
  const cached = loadCachedRomanceReportsMap()[personId] || {};
  const existing = cached[slotId];
  const optimistic: RomanceReportsByProvider = existing
    ? {
        ...cached,
        [slotId]: {
          ...existing,
          followUps: [...(Array.isArray(existing.followUps) ? existing.followUps : []), followUpTurn]
        }
      }
    : cached;
  if (existing) {
    writeCachedRomanceEntry(personId, optimistic);
  }

  try {
    const res = await fetch('/api/romance-compatibility', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'append_follow_up',
        person_id: personId,
        provider_id: slotId,
        follow_up: followUpTurn
      })
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.reports && typeof data.reports === 'object') {
        writeCachedRomanceEntry(personId, data.reports);
        return data.reports;
      }
    }
  } catch {
    // Keep browser cache intact
  }
  return optimistic;
}

function extractAyanamsaFromProfile(profile: NatalPersonProfileInput): string {
  const raw = String(profile.dasha_balance_text || '');
  const m = raw.match(/Ayanamsa:\s*([^\n|]+)/i);
  if (m && m[1]?.trim()) return m[1].trim();
  return 'Lahiri (Chitrapaksha)';
}

function formatPlanetAnchor(label: string, summary: PlanetD1Summary | undefined): string {
  if (!summary) return `${label}: Unavailable`;
  const flags: string[] = [];
  if (summary.isRetro) flags.push('R');
  if (summary.dignity) flags.push(summary.dignity);
  if (summary.hasNeechaBhanga) flags.push('NB');
  if (summary.isCombust) flags.push('Comb');
  if (summary.isVargottama) flags.push('Vargottama');
  return `${label}: ${summary.planet} | D1 ${summary.signName} L${summary.hLagna}/M${summary.hMoon} ${summary.degStr} | ${summary.nakshatra} P${summary.pada} | D9 ${summary.d9Sign} H${summary.d9House}${flags.length ? ` | ${flags.join(', ')}` : ''}`;
}

export function buildRomanceCompatibilityContext(params: {
  personId: string;
  profile: Partial<PersonMaster> & { person_id: string };
  placements: NatalPlacement[];
  apiIntervals?: DashaIntervalItem[];
  enrichment?: NatalV1EnrichmentInput;
  birthOverride?: RomanceBirthOverrideInput;
  systemId?: RomanceSystemId;
  customQuestion?: string;
  horaryNumber?: number;
  queryPlace?: string;
  queryDateIso?: string;
  queryTime24?: string;
}): RomanceCompatibilityComputedContext {
  const {
    personId,
    profile,
    placements,
    apiIntervals,
    enrichment,
    birthOverride,
    systemId = 'parashara_jaimini',
    customQuestion,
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

  const lagnaIdx = evaluation.lagnaIdx;
  const moonIdx = evaluation.moonIdx;
  const rawPlacements = placements as NatalPlacementRow[];
  const is001 = personId === '001ME' || isChartSignature001ME(lagnaIdx, moonIdx, rawPlacements);

  // Build deterministic KP Placidus Cuspal Sub-Lord + 4-Step ABCD Model (or explicit fallback warning if TOB/city absent)
  const kpModel = buildKpChartModel(evaluation, rawPlacements, {
    kpSnapshot: enrichment?.kpSnapshot,
    birthOverride,
    profile: profile as any
  });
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

  // [D1]
  const d1RowsFiltered = rawPlacements.filter(r => !r.chart_type || r.chart_type === 'D1');
  const d1Lines = d1RowsFiltered.map(r => {
    const pName = cleanNatalPlanetName(r.body_name);
    const sName = cleanNatalSignName(r.rashi_name);
    if (pName === 'Lagna' || pName === 'Mandi') {
      const sIdx = SIGN_NAMES_EN.findIndex(x => x === sName) + 1 || lagnaIdx;
      const hL = r.house_number || (((sIdx - lagnaIdx + 12) % 12) + 1);
      const hM = ((sIdx - moonIdx + 12) % 12) + 1;
      return `${pName} | ${sName} | L${hL}/M${hM} | ${r.degree_sputa || '-'} | ${r.nakshatra_name || '-'} P${r.pada || 1}`;
    }
    const p = evaluation.planetsD1[pName];
    if (!p) return `${pName} | ${sName}`;
    const flags: string[] = [];
    if (p.isRetro) flags.push('R');
    if (p.dignity) flags.push(p.dignity);
    if (p.hasNeechaBhanga) flags.push(`NB(${p.neechaBhangaReasons.join('; ')})`);
    if (p.isCombust) flags.push(`Comb(${p.combustGapStr})`);
    if (p.conjunctWith.length) flags.push(`Conj:${p.conjunctWith.join(',')}`);
    if (p.aspectTargetsL.length) flags.push(`AspL:${p.aspectTargetsL.map(h => `L${h}`).join(',')}`);
    return `${p.planet} | ${p.signName} | L${p.hLagna}/M${p.hMoon} | ${p.degStr} | ${p.nakshatra} P${p.pada} | Nat:${p.functionalNature}${flags.length ? ` | ${flags.join(', ')}` : ''}`;
  });

  // [D9] & Vargottama
  const d9Rows = rawPlacements.filter(r => r.chart_type === 'D9');
  const d9LagnaRow = d9Rows.find(r => cleanNatalPlanetName(r.body_name) === 'Lagna');
  const d9Varga = evaluation.vargas['D9'];
  const d9LagnaSignDisplay = d9LagnaRow ? cleanNatalSignName(d9LagnaRow.rashi_name) : (d9Varga?.lagnaSign || 'N/A');
  const d9LagnaDegDisplay = d9LagnaRow?.degree_sputa || d9Varga?.lagnaDeg || '';

  const d9Lines = ['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn', 'Rahu', 'Ketu'].map(g => {
    const p = evaluation.planetsD1[g];
    const flags: string[] = [];
    if (p.d9Dignity) flags.push(p.d9Dignity);
    if (p.isVargottama) flags.push('Vargottama');
    if (p.isRetro) flags.push('R');
    return `${g} | ${p.d9Sign} | H${p.d9House}${flags.length ? ` | ${flags.join(', ')}` : ''}`;
  });

  const lagnaD1Row = d1RowsFiltered.find(r => cleanNatalPlanetName(r.body_name) === 'Lagna');
  const vargottamaPlanets = ['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn', 'Rahu', 'Ketu']
    .filter(g => evaluation.planetsD1[g]?.isVargottama);
  if (d9LagnaSignDisplay !== 'N/A' && d9LagnaSignDisplay === evaluation.lagnaSign) {
    vargottamaPlanets.unshift('Lagna');
  }
  const vargottamaLine =
    vargottamaPlanets.length > 0
      ? `Vargottama Bodies (identical sign in D1 & D9): ${vargottamaPlanets.map(g => `${g} (${g === 'Lagna' ? evaluation.lagnaSign : evaluation.planetsD1[g]?.signName})`).join(', ')}`
      : 'Vargottama Bodies (identical sign in D1 & D9): None (0 bodies share identical D1 & D9 Rashi)';

  // Focused Divisional Charts requested: D7, D30, D2
  const romanceVargas: Array<{ code: string; fallbackTitle: string }> = [
    { code: 'D7', fallbackTitle: 'SAPTAMSA (PROGENY / CREATIVE UNION)' },
    { code: 'D30', fallbackTitle: 'TRIMSAMSA (KARMA / TEMPERAMENT & RISKS)' },
    { code: 'D2', fallbackTitle: 'HORA (WEALTH & SUSTENANCE)' }
  ];
  const vargaBlocks: string[] = [];
  for (const spec of romanceVargas) {
    const vc = evaluation.vargas[spec.code];
    if (!vc) {
      vargaBlocks.push(`[VARGA ${spec.code} ${spec.fallbackTitle}]\nNot supplied in chart payload.`);
      continue;
    }
    const occupiedRows = vc.houses
      .filter(h => h.planets.length > 0)
      .map(h => `H${h.house} ${h.sign}:${h.planets.map(p => cleanNatalPlanetName(p)).join(',')}`)
      .join(' | ');
    vargaBlocks.push(`[VARGA ${vc.code} ${vc.name.toUpperCase()}]\nLagna: ${vc.lagnaSign} ${vc.lagnaDeg} | ${occupiedRows}`);
  }

  // [SAV] & [BAV]
  const savOverview = [...evaluation.ashtakavarga.allHousesOverview].sort((a, b) => a.houseNumber - b.houseNumber);
  const savLine = `${savOverview.map(s => `L${s.houseNumber}:${s.points}`).join(', ')} | Sum:${evaluation.ashtakavarga.savTotalSum}`;

  const bavRows: string[] = [];
  if (evaluation.ashtakavarga.bavByPlanet) {
    for (const pl of ['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn']) {
      const pMap = evaluation.ashtakavarga.bavByPlanet[pl];
      if (!pMap) continue;
      let total = 0;
      const cols: string[] = [];
      for (let h = 1; h <= 12; h++) {
        const sIdx = ((lagnaIdx + h - 2) % 12) + 1;
        const pts = pMap[sIdx] ?? 0;
        total += pts;
        cols.push(`L${h}:${pts}`);
      }
      bavRows.push(`${pl}(${total}): ${cols.join(', ')}`);
    }
  }
  const activeSodhyaPindas = is001 ? CALIBRATED_ASHTAKAVARGA_001ME.sodhyaPindas : evaluation.sodhyaPindas || [];
  const pindasLine =
    activeSodhyaPindas.length > 0
      ? activeSodhyaPindas.map(p => `${p.planet}: R${p.rasiPinda}+G${p.grahaPinda}=${p.sodhyaPinda}(${p.pct}%)`).join(' | ')
      : '';

  // [SHADBALA]
  const activeShadbala = is001 ? SHADBALA_STRENGTHS_001ME : evaluation.shadbalaEntries || [];
  const shadbalaLines =
    activeShadbala.length > 0
      ? activeShadbala.map(
          s =>
            `${s.planet} ${s.ratio.toFixed(2)} (${s.total.toFixed(1)}/${s.required}, ${s.percent.toFixed(1)}% ${s.status}) | Sth:${s.sthana.toFixed(1)}, Dig:${s.dig.toFixed(1)}, Kaa:${s.kaala.toFixed(1)}, Che:${s.cheshta.toFixed(1)}, Nai:${s.naisargika.toFixed(1)}, Dri:${s.drik.toFixed(1)}`
        )
      : ['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn'].map(g => {
          const p = evaluation.planetsD1[g];
          return `${g} | D1:${p.dignity}${p.hasNeechaBhanga ? '+NB' : ''}${p.isCombust ? '+Comb' : ''}${p.isRetro ? '+Vakra' : ''} | D9:H${p.d9House}${p.isVargottama ? '(Vargottama)' : p.d9Dignity ? `(${p.d9Dignity})` : ''} | Nat:${p.functionalNature}`;
        });

  // [JAIMINI] & Key Romance Anchors (7th lord, 5th lord, 11th lord, DK, UL lord)
  const fifthSignIdx = ((lagnaIdx + 5 - 2) % 12) + 1;
  const fifthLord = SIGN_PRIMARY_LORD[fifthSignIdx];
  const seventhSignIdx = ((lagnaIdx + 7 - 2) % 12) + 1;
  const seventhSign = SIGN_NAMES_EN[seventhSignIdx - 1];
  const seventhLord = SIGN_PRIMARY_LORD[seventhSignIdx];
  const seventhLordSummary = evaluation.planetsD1[seventhLord];
  const eleventhSignIdx = ((lagnaIdx + 11 - 2) % 12) + 1;
  const eleventhLord = SIGN_PRIMARY_LORD[eleventhSignIdx];

  const dkEntry = evaluation.jaiminiKarakas.find(k => k.rank === 'DK');
  const dkPlanet = dkEntry?.planet || 'Unknown';
  const dkSummary = evaluation.planetsD1[dkPlanet];

  const ulArudha = evaluation.arudhas.find(a => a.label.startsWith('UL'));
  const ulSign = ulArudha?.signName || 'Unavailable';
  const ulSignIdx = SIGN_NAMES_EN.findIndex(s => s === ulSign) + 1 || ((lagnaIdx + 10) % 12) + 1;
  const ulLord = SIGN_PRIMARY_LORD[ulSignIdx];
  const ulLordSummary = evaluation.planetsD1[ulLord];

  const jaiminiLines = [
    `7-Karaka: ${evaluation.jaiminiKarakas.map(k => `${k.rank}:${k.planet}(${k.degStr} L${k.hL}/M${k.hM})`).join(' | ')}`,
    `${evaluation.karakamsa ? `KK:${evaluation.karakamsa.signName}(D1 L${evaluation.karakamsa.hL}/M${evaluation.karakamsa.hM}, D9 H${evaluation.karakamsa.hD9})` : 'KK:N/A'} | ${evaluation.arudhas.map(a => `${a.label}:${a.signName}(L${a.hL}/M${a.hM})`).join(', ')}`,
    '',
    'Key Partner, Appearance & Name-Syllable Anchors:',
    `- 7th House Sign: ${seventhSign} (L7) | ${formatPlanetAnchor('7th Lord', seventhLordSummary)}`,
    `- Darakaraka (DK): ${formatPlanetAnchor('DK Planet', dkSummary)}`,
    `- Upapada Lagna (UL/A12): ${ulSign} (L${ulArudha?.hL ?? '?'}/M${ulArudha?.hM ?? '?'}) | ${formatPlanetAnchor('UL Lord', ulLordSummary)}`,
    `- Kalatrakaraka (Significator of Union): ${formatPlanetAnchor('Kalatrakaraka', evaluation.planetsD1['Venus'])}`,
    `- Husband/Blessing Karaka: ${formatPlanetAnchor('Blessing Karaka', evaluation.planetsD1['Jupiter'])}`
  ];

  // [VIMSHOTTARI DASHA SUPPORT — FOR LIFE-WIDE MEETING TIMELINES & BEST 3-YEAR WINDOW]
  const isPiiStripped = Boolean(evaluation.profile.is_pii_stripped || String(personId).startsWith('NV1-'));
  const redactBirthBoundary = isPiiStripped && evaluation.profile.redact_birth_boundary !== false;

  const mdOverviewLines = dashaTree.map(md => {
    const mStart = redactBirthBoundary && md.index === 1 ? '[BIRTH_ORIGIN]' : md.startDate;
    return `MD#${md.index} ${md.cleanMdLord} (${mStart} to ${md.endDate})`;
  });

  // Key relationship-trigger lords across the native's chart
  const relTriggerLords = new Set<string>([seventhLord, dkPlanet, ulLord, 'Venus', 'Jupiter', 'Rahu']);
  for (const hNum of [5, 7, 11]) {
    const hSign = ((lagnaIdx + hNum - 2) % 12) + 1;
    relTriggerLords.add(SIGN_PRIMARY_LORD[hSign]);
  }

  const upcomingLoveWindows = lifetimeEval.rankedByCategory.marriage
    .filter(c => !c.isPast)
    .slice(0, 8)
    .map(c => {
      const pdList = c.topPds.map(p => `${p.pdLord} (${p.startDate}..${p.endDate}, ${p.score}%)`).join(' ; ');
      return `- [${c.horizon.toUpperCase()}] ${c.mdLord} MD > ${c.adLord} AD (${c.startDate} to ${c.endDate}) | Love Score ${c.score}% | ${c.sambandhaLabel} | ${c.vargaNote} | Top PDs: ${pdList}`;
    });

  const nearTermLoveWindows = lifetimeEval.chronologicalAds
    .filter(c => !c.isPast)
    .slice(0, 10)
    .map(c => {
      const pdList = c.topMarriagePds.map(p => `${p.pdLord} (${p.startDate}..${p.endDate}, ${p.score}%)`).join(' ; ');
      return `- [${c.horizon.toUpperCase()}] ${c.mdLord} MD > ${c.adLord} AD (${c.startDate} to ${c.endDate}) | Love Score ${c.marriageScore}% | ${c.sambandhaLabel} | Top Marriage PDs: ${pdList}`;
    });

  const fullTimelineMeetingCandidates = lifetimeEval.chronologicalAds
    .filter(c => c.marriageScore >= 58 || relTriggerLords.has(c.adLord) || c.horizon === 'active')
    .map(c => {
      const pdList = c.topMarriagePds.map(p => `${p.pdLord} (${p.startDate}..${p.endDate}, ${p.score}%)`).join(' ; ');
      return `- [${c.horizon.toUpperCase()}] ${c.mdLord} MD > ${c.adLord} AD (${c.startDate} to ${c.endDate}) | Love Score ${c.marriageScore}% | ${c.sambandhaLabel} | Top Marriage PDs: ${pdList}`;
    });

  // [CELESTIAL LOVE & MARRIAGE GOCHARA ENGINE (36 MONTHS + JUPITER/SATURN STAR & RETROGRADE)]
  const todayDate = new Date(`${todayIso}T12:00:00Z`);
  const liveSnapshotGrahas = Array.from(new Set(['Jupiter', 'Saturn', 'Rahu', 'Ketu', seventhLord, 'Venus']));
  const liveTransitSnapshotLines = liveSnapshotGrahas.map(g => {
    const pos = getGrahaTransitPosition(g, todayDate, lagnaIdx, moonIdx);
    const canonStar = toCanonicalNakshatraName(pos.graha_pada_chara.nakshatra_name);
    const matchesNatalStarOf = ['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn', 'Rahu', 'Ketu']
      .filter(ng => toCanonicalNakshatraName(evaluation.planetsD1[ng]?.nakshatra || '') === canonStar)
      .map(ng => `${ng}(L${evaluation.planetsD1[ng]?.hLagna})`);
    return `- ${g} NOW (${todayIso}): ${pos.transit_rashi_name} L${pos.relative_to_natal_lagna.house_number}/M${pos.relative_to_natal_rashi.house_number} | ${pos.graha_pada_chara.nakshatra_name} P${pos.graha_pada_chara.pada} (StarL: ${pos.graha_pada_chara.nakshatra_lord}) | ${pos.is_retrograde ? 'Retrograde (Vakra)' : 'Direct'}${matchesNatalStarOf.length ? ` | OVER NATAL STAR OF: ${matchesNatalStarOf.join(', ')}` : ''}`;
  });

  const celestialLoveScan = buildCelestialLoveStarTransitLines({
    todayIso,
    lagnaIdx,
    moonIdx,
    evaluation,
    seventhLord,
    dkPlanet,
    ulLord,
    fifthLord,
    eleventhLord,
    kpModel
  });

  const upcomingLoveGocharaHeadline =
    celestialLoveScan.doubleTransitLoveLines[0]?.replace(/^- /, '').slice(0, 72) ||
    celestialLoveScan.loveStarLines[0]?.replace(/^- /, '').slice(0, 72) ||
    `7L ${seventhLord} & Jup/Sat Love Triggers (${todayIso})`;

  // Birth metadata line
  const missingBirthFields: string[] = [];
  const resolvedDate =
    (birthOverride?.date || '').trim() ||
    (profile.date_of_birth && String(profile.date_of_birth).trim()
      ? String(profile.date_of_birth).trim()
      : isPiiStripped
      ? 'Not disclosed in PII-Free NV1 profile'
      : 'Not stored in profile');
  if (!birthOverride?.date && (!profile.date_of_birth || !String(profile.date_of_birth).trim())) {
    missingBirthFields.push('date');
  }

  const profileAny = profile as Record<string, any>;
  const rawTime = (birthOverride?.time || profileAny.time_of_birth || profileAny.tob || '').trim();
  const lagnaCue = lagnaD1Row?.degree_sputa
    ? `Lagna ${evaluation.lagnaSign} ${lagnaD1Row.degree_sputa}${lagnaD1Row.nakshatra_name ? ` (${lagnaD1Row.nakshatra_name} P${lagnaD1Row.pada || 1})` : ''}`
    : `Lagna ${evaluation.lagnaSign}`;
  const resolvedTime = rawTime ? rawTime : `Not stored in profile (${lagnaCue})`;
  if (!rawTime) {
    missingBirthFields.push('exact time');
  }

  const resolvedPlace =
    (birthOverride?.place || '').trim() ||
    (profile.place_of_birth && String(profile.place_of_birth).trim()
      ? String(profile.place_of_birth).trim()
      : isPiiStripped
      ? 'Not disclosed in PII-Free NV1 profile'
      : 'Not stored in profile');
  if (!birthOverride?.place && (!profile.place_of_birth || !String(profile.place_of_birth).trim())) {
    missingBirthFields.push('place');
  }

  const resolvedAyanamsa = (birthOverride?.ayanamsa || '').trim() || extractAyanamsaFromProfile(profile as NatalPersonProfileInput);
  const birthLine = `Birth: Date: ${resolvedDate} | Exact time: ${resolvedTime} | Place: ${resolvedPlace} | Ayanamsa: ${resolvedAyanamsa}.`;
  const cleanCustomQ = (customQuestion || '').trim();

  // =========================================================================
  // BRANCH 1: PARASHARA & JAIMINI (+ CELESTIAL GOCHARA) BLOCKS
  // =========================================================================
  const parasharaBlocks = [
    {
      tag: '[PERSON & BIRTH METADATA]',
      label: 'Birth & Lagna Anchors',
      body: [
        birthLine,
        `Lagna: ${evaluation.lagnaSign} (L1) | Janma Rashi: ${evaluation.moonSign} (M1) | Janma Star: ${evaluation.janmaStar} | Starting Dasha: ${evaluation.profile.starting_dasha_lord || 'N/A'}`
      ].join('\n')
    },
    {
      tag: '[D1]',
      label: 'D1 Rashi Chart',
      body: d1Lines.join('\n')
    },
    {
      tag: '[D9]',
      label: 'D9 Navamsha Chart',
      body: `D9 Lagna: ${d9LagnaSignDisplay}${d9LagnaDegDisplay ? ` ${d9LagnaDegDisplay}` : ''}\n${d9Lines.join('\n')}`
    },
    {
      tag: '[VARGOTTAMA]',
      label: 'Vargottama Status',
      body: vargottamaLine
    },
    {
      tag: '[DIVISIONAL CHARTS: D7, D30, D2]',
      label: 'D7, D30 & D2 Vargas',
      body: vargaBlocks.join('\n\n')
    },
    {
      tag: '[SAV]',
      label: 'Sarvashtakavarga (SAV)',
      body: savLine
    },
    {
      tag: '[BAV]',
      label: 'Bhinnashtakavarga (BAV)',
      body: [
        bavRows.length > 0 ? bavRows.join('\n') : 'BAV table not supplied in chart payload.',
        pindasLine ? `Sodhya Pindas: ${pindasLine}` : ''
      ]
        .filter(Boolean)
        .join('\n')
    },
    {
      tag: '[SHADBALA]',
      label: 'Shadbala Planetary Strength',
      body: shadbalaLines.join('\n')
    },
    {
      tag: '[JAIMINI]',
      label: 'Jaimini Karakas, UL & Syllable Anchors',
      body: jaiminiLines.join('\n')
    },
    {
      tag: '[VIMSHOTTARI DASHA SUPPORT & LIFE-WIDE MEETING TIMELINES]',
      label: 'Vimshottari Dasha Timelines',
      body: [
        `Reference Date (Current Anchor): ${todayIso}`,
        `Full Mahadasha Timeline: ${mdOverviewLines.join(' | ')}`,
        '',
        'Life-Wide Relationship & Meeting Timeline Candidates (Chronological Past, Active & Upcoming MD > AD + Top PDs):',
        ...(fullTimelineMeetingCandidates.length > 0 ? fullTimelineMeetingCandidates : ['- Evaluate chronological MD > AD periods from timeline above.']),
        '',
        'Nearest Active & Upcoming Chronological AD Periods (for Near-Term 3-Year Window Evaluation):',
        ...(nearTermLoveWindows.length > 0 ? nearTermLoveWindows : ['- See Mahadasha timeline above.']),
        '',
        'Highest-Scoring Upcoming Relationship Dasha Windows (Ranked Across Future Timeline):',
        ...(upcomingLoveWindows.length > 0 ? upcomingLoveWindows : ['- Evaluate upcoming MD > AD periods from full timeline above.'])
      ].join('\n')
    },
    {
      tag: '[CELESTIAL LOVE & MARRIAGE TRANSIT TRIGGERS (NATAL × TRANSIT + NAKSHATRA/RETROGRADE)]',
      label: 'Celestial Love Gochara (36M)',
      body: [
        `Current Celestial Snapshot (${todayIso}):`,
        ...liveTransitSnapshotLines,
        '',
        'Guru-Shani Double Transit Marriage & Serious Love Convergence Windows (36 Months):',
        ...(celestialLoveScan.doubleTransitLoveLines.length > 0
          ? celestialLoveScan.doubleTransitLoveLines
          : ['- Check direct single-planet star & sign triggers below across 36M.']),
        '',
        `Jupiter / Saturn / Rahu / Ketu / 7th-Lord (${seventhLord}) / Venus Nakshatra-Level & Retrograde Relationship Transits (36M):`,
        ...celestialLoveScan.loveStarLines.slice(0, 65)
      ].join('\n')
    }
  ];

  if (cleanCustomQ) {
    parasharaBlocks.push({
      tag: "[USER'S SPECIFIC LOVE / MARRIAGE QUESTION]",
      label: 'Specific Love Question',
      body: cleanCustomQ
    });
  }

  const parasharaTaskBlock = [
    `Task: Describe my likely partner profile: direction/region of origin (including possible Indian states and regions as probabilistic suggestions), appearance, temperament, cultural background, possible name syllables (from 7th lord, DK, UL lord), how we meet, ALL predicted life time-periods/timelines when I could meet her (exact MD > AD > PD windows), celestial Gochara triggers for partner placement/marriage commitment vs relationship shifts (specifically Jupiter transiting 7th-lord/Venus/DK Nakshatras or going Retrograde/Vakra, AND Saturn Gochara shifts over 7th/UL/DK + Guru-Shani Double Transit), and the best 3-year window with dasha support.`,
    `Longevity Mandate (MANDATORY FOR EVERY PREDICTION): For EACH AND EVERY predicted meeting timeline and relationship connection across life, explicitly state: (a) when that meeting window occurs, (b) how long that connection is likely to go/last, and (c) whether it will be a Long-Term (enduring/permanent) or Short-Term (transitional/temporary) connection, citing exact planetary/Dasha longevity factors.`,
    `Rules: Cite the rule used for each claim. Mark each as [Strong], [Medium], or [Weak]. Don't state a name, age or place as fact.`
  ].join('\n');

  const parasharaOutputContractBlock = [
    'Respond in clean, publication-grade Markdown prose and pipe tables (NO JSON code fences, NO raw HTML tags like <br> or <b>). Leave blank lines around headings, lists, and tables.',
    'Address EVERY item in the Task in order, strictly obeying the Rules for EVERY claim (exact classical Parashara/Jaimini/Varga/Ashtakavarga/Shadbala/Gochara rule cited + confidence badge `[Strong]` / `[Medium]` / `[Weak]` + never stating a specific personal name, exact age, or specific city/place as guaranteed fact):',
    '',
    ...(cleanCustomQ
      ? [
          '### 0. Direct Answer to Your Specific Love / Marriage Question',
          `- Answer "${cleanCustomQ}" first directly with exact chart placements, Dasha MD > AD > PD windows, and Celestial Gochara triggers.`,
          ''
        ]
      : []),
    '### 1. Direction / Region of Origin & Possible Indian States / Regions',
    '- Evaluate directions & geographical/distance cues via 7th house sign direction, 7th lord D1 & D9 sign/Navamsa displacement, UL (A12) & UL lord placement (movable/fixed/dual, 9th/12th/foreign connections, D9, SAV).',
    '- Translate those directional vectors and terrain/element traits into **possible Indian states and cultural/geographic regions** as ranked probabilistic suggestions. Never state a specific city or birthplace as fact. Tag `[Strong]`, `[Medium]`, or `[Weak]`.',
    '',
    '### 2. Physical Appearance & Demeanour',
    '- Synthesize 7th house occupants/aspects, 7th lord (D1 & D9), Venus, DK, UL & UL lord, plus Shadbala & Vargottama reinforcement. Tag `[Strong]`, `[Medium]`, or `[Weak]`.',
    '',
    '### 3. Temperament & Emotional Style',
    '- Synthesize 7th lord nature/dignity, DK element & dignity, Moon/Venus harmony, D9 Navamsha condition, and D30 Trimsamsa temperament/shadow checks. Tag `[Strong]`, `[Medium]`, or `[Weak]`.',
    '',
    '### 4. Cultural, Family & Educational Background',
    '- Synthesize 9th house/lord links to 7th/UL, UL sign/lord & D1/D9/D7/D2 status. Tag `[Strong]`, `[Medium]`, or `[Weak]`.',
    '',
    '### 5. Possible Name Syllables (7th Lord, DK, and UL Lord)',
    '- Derive candidate Vedic phonetic Akshara/Pada sound syllables separately from: (a) 7th Lord\'s Nakshatra & Pada (`' +
      `${seventhLord} — ${seventhLordSummary?.nakshatra || '-'} P${seventhLordSummary?.pada || 1}` +
      '`), (b) Darakaraka DK\'s Nakshatra & Pada (`' +
      `${dkPlanet} — ${dkSummary?.nakshatra || '-'} P${dkSummary?.pada || 1}` +
      '`), and (c) Upapada Lagna (UL) Lord\'s Nakshatra & Pada (`' +
      `${ulLord} — ${ulLordSummary?.nakshatra || '-'} P${ulLordSummary?.pada || 1}` +
      '`), plus Rashi-linked vowel/consonant tendencies. Strictly do NOT invent a specific full name. Tag `[Strong]`, `[Medium]`, or `[Weak]`.',
    '',
    '### 6. How & Where You Meet',
    '- Evaluate 5th/7th/9th/11th/12th links, 7th lord house placement, DK house, UL & A7 placement, and D7/D9 activation. Tag `[Strong]`, `[Medium]`, or `[Weak]`.',
    '',
    '### 7. Complete Life Meeting Timelines & Connection Longevity (Long-Term vs. Short-Term for Every Prediction)',
    '- Walk chronologically across the entire Vimshottari timeline (Early/Past adult windows, Active 2026+ window, and Future/Upcoming windows from supplied data, without stating an age as fact) and list ALL significant `MD > AD > PD` windows.',
    '- **Mandatory for EACH AND EVERY predicted meeting timeline:** explicitly provide:',
    '  1. **Exact Meeting Window** (`MD > AD > PD` dates + `[Past | Active | Upcoming]`)',
    '  2. **Meeting Context & Dynamic**',
    '  3. **Expected Connection Duration (How Long It Goes)**',
    '  4. **Verdict: Long-Term vs. Short-Term** (**Long-Term (Enduring / Marriage-Grade)**, **Medium-Term (Evolving / Conditional)**, or **Short-Term (Transitional / Karmic Phase)**)',
    '  5. **Rule Cited & Confidence (`[Strong]` / `[Medium]` / `[Weak]`)**.',
    '',
    '### 8. Celestial Gochara Triggers for Marriage/Partner Placement vs. Relationship Shifts (' + todayIso + ' → +36 Months)',
    '- Using strictly `[CELESTIAL LOVE & MARRIAGE TRANSIT TRIGGERS]`, analyze two explicit celestial scenarios:',
    '  - **(A) If Single / Seeking Partner or Marriage Placement:** Identify the exact dates when **Jupiter** transits the **7th-lord/Venus/DK/UL-lord Nakshatra**, hits natal love stars, or enters **Retrograde (Vakra)** across relationship signs — explaining which signs/stars catalyze meeting a serious partner or formalizing marriage.',
    '  - **(B) Relationship Commitment Shift / Testing Separation Windows (Saturn Gochara Shifts & Double Transit):** Identify exact **Saturn** Gochara shifts (sign/Nakshatra/Vakra over natal 7th/UL/DK) and **Guru-Shani Double Transit** windows over `L7, L5, L11, L1, UL` that force commitment, formalization, or test short-term bonds into closure.',
    '',
    '### 9. Best 3-Year Window with Dasha & Gochara Support (Plus Longevity Verdict)',
    '- Identify the single strongest upcoming/active 3-year window (`MD > AD > PD` + overlapping Gochara locks relative to `' + todayIso + '`), how long the connection initiated there goes, whether it is **Long-Term or Short-Term**, and tag `[Strong]`, `[Medium]`, or `[Weak]`.',
    '',
    '### 10. Meeting Timelines, Celestial Gochara & Partner Evidence Summary Tables',
    '- **Table 1 — Meeting Timeline & Connection Longevity Table**: `| Timeline Window (MD > AD > PD) | Horizon | How You Meet / Dynamic | How Long Connection Goes | Long-Term vs. Short-Term | Rule Cited | Confidence |`',
    '- **Table 2 — Celestial Love Gochara Switch/Placement Table**: `| Transit Window | Graha & Motion (Direct/Vakra) | Sign & Nakshatra (Star Lord) | Trigger Over Natal | Single Placement vs. Shift Effect | Confidence |`',
    '- **Table 3 — Partner Profile Evidence Table**: `| Area | Core Insight (Probabilistic) | Rule & Chart Citation | Confidence |`'
  ].join('\n');

  const parasharaFullBlocks = [
    ...parasharaBlocks,
    {
      tag: '[TASK & RULES]',
      label: 'Task & Verification Rules',
      body: parasharaTaskBlock
    },
    {
      tag: '[OUTPUT STRUCTURE]',
      label: 'Report Format Contract',
      body: parasharaOutputContractBlock
    }
  ];

  // =========================================================================
  // BRANCH 2: STRICT KRISHNAMURTI PADDHATI (KP SYSTEM) LOVE & MARRIAGE PROMPT
  // Zero Parashara/Jaimini leakage (No Love Score, DK, UL, D7/D30, Syllables, or Regions)
  // =========================================================================
  const kpFormattedBlocks = formatKpModelBlocks(kpModel);
  const kp7Cusp = kpModel.cusps.find(c => c.cuspNumber === 7);
  const kp5Cusp = kpModel.cusps.find(c => c.cuspNumber === 5);
  const kp11Cusp = kpModel.cusps.find(c => c.cuspNumber === 11);
  const kp2Cusp = kpModel.cusps.find(c => c.cuspNumber === 2);
  const kp4Cusp = kpModel.cusps.find(c => c.cuspNumber === 4);
  const kp7Csl = kp7Cusp?.subLord || 'N/A';
  const kp5Csl = kp5Cusp?.subLord || 'N/A';
  const kp11Csl = kp11Cusp?.subLord || 'N/A';
  const kp2Csl = kp2Cusp?.subLord || 'N/A';
  const kp4Csl = kp4Cusp?.subLord || 'N/A';

  const filteredMarriageSigs = selectFilteredKpSignificators({
    kpModel,
    primaryHouses: [2, 7],
    supportiveHouses: [11, 5],
    dominantAdverseHouses: [1, 6, 10, 12]
  });

  const filteredPropertySigs = selectFilteredKpSignificators({
    kpModel,
    primaryHouses: [4, 11],
    supportiveHouses: [12, 2],
    dominantAdverseHouses: [3, 8, 10]
  });

  const kpChronoDba = buildKpChronologicalDbaSections({
    kpModel,
    lifetimeEval,
    dashaTree,
    todayIso,
    nearTermMonths: 24
  });

  const primaryLoveSet = new Set(filteredMarriageSigs.primaryStrong);
  const kpSlowSnapshotLines = ['Jupiter', 'Saturn', 'Rahu', 'Ketu', 'Venus'].map(g => {
    const pos = getGrahaTransitPosition(g, todayDate, lagnaIdx, moonIdx);
    const kpSub = kpModel.planets[pos.graha_pada_chara.nakshatra_lord]?.subLord || '-';
    return `- ${g} NOW (${todayIso}): ${pos.transit_rashi_name.split(' ')[0]} | ${pos.graha_pada_chara.nakshatra_name} P${pos.graha_pada_chara.pada} (StarL: ${pos.graha_pada_chara.nakshatra_lord}, NatalKP-Sub:${kpSub}) | ${pos.is_retrograde ? 'Retrograde' : 'Direct'}`;
  });

  const kpFilteredSlowStarLines = celestialLoveScan.loveStarLines.filter(line =>
    Array.from(primaryLoveSet).some(g => line.includes(`StarL: ${g}`))
  );

  const kpBlocks: Array<{ tag: string; label: string; body: string }> = [
    {
      tag: '[PERSON & KP EPHEMERIS BASIS]',
      label: 'Birth, Cusp System & KP Ayanamsa Basis',
      body: [
        birthLine,
        `Cusp Calculation Mode: ${kpModel.hasExactPlacidus ? 'Placidus Semi-Arc Cusps (1..12)' : 'Equal-House Fallback (Exact Birth Time/Place Missing)'}`,
        `Ayanamsa: ${kpModel.ayanamsaLabel}`,
        `KP Lagna: ${kpModel.lagnaInfo.signName} ${kpModel.lagnaInfo.degInSignStr} (StarL:${kpModel.lagnaInfo.starLord} / SubL:${kpModel.lagnaInfo.subLord}) | Janma Rashi: ${evaluation.moonSign} | Janma Star: ${evaluation.janmaStar} | Reference Date: ${todayIso}`
      ].join('\n')
    },
    {
      tag: '[KP CONFIDENCE CALIBRATION & MISSING-DATA RULE]',
      label: 'KP Calibration & Missing-Data Guardrail',
      body: getKpConfidenceAndMissingRulesBlock(kpModel)
    },
    {
      tag: '[KP CUSPS, STAR/SUB-LORDS & 4-STEP ABCD SIGNIFICATORS]',
      label: 'KP 12 Cusps, Planet Star-Sub & Significator Hierarchy',
      body: kpFormattedBlocks
    },
    {
      tag: '[KP MARRIAGE & PROPERTY PROMISE SUMMARY (CALIBRATED CSLs & FILTERED SIGNIFICATORS)]',
      label: 'KP Calibrated Marriage [2,7,11] & Property [4,11,12] Verdict',
      body: [
        `Marriage Calibration Verdict: ${kpModel.lovePromiseNote}`,
        `- Primary Strong [2, 7] Significators (S1/S2/Untenanted): ${filteredMarriageSigs.primaryStrong.join(', ') || 'None strictly clean'}`,
        `- Secondary Supportive [5, 11] Significators: ${filteredMarriageSigs.secondaryAll.join(', ') || 'None'}`,
        `- Excluded from Primary Marriage Filter (Dominant [1, 6, 10, 12] Negation): ${filteredMarriageSigs.excludedAsAdverse.join(', ') || 'None'}`,
        `- 7th CSL (${kp7Csl}): Strong[${kpModel.planets[kp7Csl]?.strongSignifiedHouses.join(',') || '-'}] | All[${kpModel.planets[kp7Csl]?.allSignifiedHouses.join(',') || '-'}] | Rating: [${kpModel.lovePromiseVerdict.rating}]`,
        `- 5th CSL (${kp5Csl}, Romance): Strong[${kpModel.planets[kp5Csl]?.strongSignifiedHouses.join(',') || '-'}] | All[${kpModel.planets[kp5Csl]?.allSignifiedHouses.join(',') || '-'}]`,
        `- 2nd CSL (${kp2Csl}, Family): Strong[${kpModel.planets[kp2Csl]?.strongSignifiedHouses.join(',') || '-'}] | All[${kpModel.planets[kp2Csl]?.allSignifiedHouses.join(',') || '-'}]`,
        `- 11th CSL (${kp11Csl}, Fulfillment): Strong[${kpModel.planets[kp11Csl]?.strongSignifiedHouses.join(',') || '-'}] | All[${kpModel.planets[kp11Csl]?.allSignifiedHouses.join(',') || '-'}]`,
        '',
        `Property Purchase Calibration (If Asked): ${kpModel.propertyPromiseNote}`,
        `- Primary Strong [4, 11] Property Significators (+12 capital outlay): ${filteredPropertySigs.primaryStrong.join(', ') || 'None'} | 4th CSL (${kp4Csl}) -> All[${kpModel.planets[kp4Csl]?.allSignifiedHouses.join(',') || '-'}]`
      ].join('\n')
    },
    {
      tag: '[KP RULING PLANETS (RP)]',
      label: 'KP Ruling Planets at Query Moment',
      body: formatKpRulingPlanetsBlock(rulingPlanets)
    },
    ...(horaryResult
      ? [
          {
            tag: `[KP HORARY #${horaryResult.horaryNumber} PRASNA CHART]`,
            label: `KP Horary #${horaryResult.horaryNumber} Prasna Chart`,
            body: formatKpHoraryBlock(horaryResult)
          }
        ]
      : []),
    {
      tag: '[VIMSHOTTARI DBA TIMELINE — CURRENT/NEXT 24M PDs + COMPLETE CHRONOLOGICAL AD STREAM]',
      label: 'Complete Chronological ADs & Active/Upcoming PDs',
      body: [
        `Reference Date (Current Anchor): ${todayIso}`,
        `Full Mahadasha Timeline: ${mdOverviewLines.join(' | ')}`,
        '',
        'ACTIVE & NEXT-24-MONTH CHRONOLOGICAL PRATYANTARAS (MD > AD > PD — DO NOT OMIT ANY RUNNING OR NEXT CHRONOLOGICAL PD):',
        ...(kpChronoDba.activeAndNearTermPdLines.length > 0
          ? kpChronoDba.activeAndNearTermPdLines
          : ['- See complete AD timeline below.']),
        '',
        `COMPLETE CHRONOLOGICAL AD STREAM (${kpChronoDba.fullChronologicalAdLines.length} ADs — NOTHING SKIPPED; Match against Primary [${filteredMarriageSigs.primaryStrong.join(',')}] vs Negation [1,6,10,12]):`,
        ...kpChronoDba.fullChronologicalAdLines
      ].join('\n')
    },
    {
      tag: '[SELECTIVE KP TRANSIT CONFLUENCE (SIGN-STAR-SUB LOCKS — 36 MONTHS)]',
      label: 'Filtered KP Marriage Transits',
      body: [
        `Current Slow-Planet Snapshot (${todayIso}):`,
        ...kpSlowSnapshotLines,
        '',
        `High-Confluence KP Marriage Transit Locks (Primary [${filteredMarriageSigs.primaryStrong.join(',')}] StarL + SubL Agreement):`,
        ...(celestialLoveScan.kpLoveTransitLines.length > 0
          ? celestialLoveScan.kpLoveTransitLines
          : ['- No strict Primary Sign+Star+Sub [2,7] lock found in next 36M; judge primarily by DBA + Ruling Planets.']),
        '',
        'Filtered Jupiter/Saturn/Venus Star-Level Windows Matching Primary [2,7] Significators:',
        ...(kpFilteredSlowStarLines.length > 0
          ? kpFilteredSlowStarLines.slice(0, 18)
          : ['- Refer to strict KP locks above.'])
      ].join('\n')
    }
  ];

  if (cleanCustomQ) {
    kpBlocks.push({
      tag: "[USER'S SPECIFIC KP QUESTION]",
      label: 'Specific KP Question',
      body: cleanCustomQ
    });
  }

  const kpTaskBlock = [
    'Task: Using STRICT Krishnamurti Paddhati (KP System) astrology ONLY — Cuspal Sub-Lords, 4-Step ABCD Significations (S1 Star Lord Occ > S2 Planet Occ > S3 Star Lord Own > S4 Planet Own), Untenanted planet priority, Nodal agents (Rahu/Ketu), KP Ruling Planets (RP), Optional KP Horary #1..249, DBA (MD > AD > PD), and Filtered KP Transit Sign-Star-Sub Locks — deliver a disciplined KP Love & Relationship Timing report (and answer any multi-part user question such as Property Purchase `[4, 11, 12]` separately if asked).',
    'STRICT KP PURITY & TIMELINE RULES:',
    '1. ZERO MIXING OF SYSTEMS: Do NOT mention or rely on Parashara Love Score %, Shadashtaka, Darakaraka (DK), Upapada Lagna (UL), D7/D30/D2, name syllables, or Indian states/regions.',
    '2. CONFIDENCE & MISSING-DATA RULE: Follow [KP CONFIDENCE CALIBRATION & MISSING-DATA RULE] strictly. If exact TOB/City is missing (Equal-House Fallback), state so explicitly upfront instead of pretending Placidus accuracy, and cap cusp verdicts at [Medium]/[Weak]. When 7th CSL shows [5, 6, 11, 12] without direct 2 or 7, classify promise as [Mixed], NEVER [Strong].',
    '3. LONGEVITY & DBA PRECISION: Cite exact active and upcoming chronological PDs from [ACTIVE & NEXT-24-MONTH CHRONOLOGICAL PRATYANTARAS] and evaluate adult/active/upcoming DBA windows without wasting prose on childhood decades or speculative 2100s periods (yet remain faithful to the complete chronological AD stream without skipping any relevant AD if asked). For each key marriage/partnership window, explain duration/stability via DBA link to [2, 7, 11] vs [1, 6, 10, 12].',
    '4. TOPIC SEPARATION: If [USER\'S SPECIFIC KP QUESTION] asks about multiple distinct matters (e.g., marriage AND buying a house, or an immediate Yes/No Horary timing question), answer each topic in its own separate subsection using its true KP houses (`4th CSL + [4,11,12]` for property purchase; RP + Horary for yes/no).',
    '- Tag EVERY claim [Strong], [Mixed], or [Weak]. Never state a personal name, exact age, or specific city as fact.'
  ].join('\n');

  const kpOutputContractBlock = [
    'Respond in clean, publication-grade Markdown prose and pipe tables (NO JSON code fences, NO raw HTML tags like <br> or <b>). Leave blank lines around headings, lists, and tables.',
    '',
    ...(cleanCustomQ
      ? [
          '### 0. Direct KP Answer to Your Specific Question (Separate Subsection per Topic)',
          `- Directly answer "${cleanCustomQ}". If multiple topics appear (such as marriage + house purchase, or immediate call/action via Horary & Ruling Planets), answer each topic under its own clear subheading.`,
          ''
        ]
      : []),
    '### 1. Ephemeris Basis, Missing-Data Check & KP Marriage Promise Verdict (7th, 5th, 2nd & 11th CSLs)',
    `- State clearly whether this chart uses true **Placidus + KP New Ayanamsa** or **Equal-House Fallback (missing TOB/place)**, then define \`[Strong] / [Mixed] / [Weak]\` upfront.`,
    `- Evaluate \`7th CSL (${kp7Csl})\`, \`5th CSL (${kp5Csl})\`, \`2nd CSL (${kp2Csl})\`, and \`11th CSL (${kp11Csl})\` via 4-Step ABCD, prioritizing Untenanted significators and Rahu/Ketu nodal agents.`,
    '',
    '### 2. Filtered Primary vs. Excluded Marriage Significators & Relationship Nature (Strict KP)',
    `- Contrast **Primary Strong [2, 7] Significators** (\`${filteredMarriageSigs.primaryStrong.join(', ') || 'None'}\`) against **Excluded Negation-Heavy Planets [1, 6, 10, 12]** (\`${filteredMarriageSigs.excludedAsAdverse.join(', ') || 'None'}\`) — never treat all 9 planets equally.`,
    '- Infer partner traits & meeting context strictly from KP 7th/5th CSLs, their Star Lords, and Bhava linkages (`3/9/12` travel, `6/10` workplace, `5/11` social circles).',
    '',
    '### 3. Active & Near-Term Chronological DBA + Relevant Adult Marriage Windows (MD > AD > PD)',
    '- Present the current running `MD > AD > PD` and next chronological PDs from `' + todayIso + '` (2026–2028) first, followed by key adult/upcoming marriage/partnership `MD > AD > PD` windows — giving stability/longevity verdict (`Enduring [2,7,11]` vs `Break-Prone [1,6,10,12]`). Omit childhood periods and speculative 2100s timelines.',
    '',
    '### 4. Ruling Planets (RP), Optional Horary & Filtered KP Transit Locks (' + todayIso + ' → +36 Months)',
    '- Apply **[KP RULING PLANETS (RP)]**' +
      (horaryResult ? ` and **[KP HORARY #${horaryResult.horaryNumber}]**` : '') +
      ' alongside the filtered **High-Confluence KP Marriage Transit Locks** to pinpoint genuine agreement windows.',
    '',
    '### 5. KP Evidence & DBA Timing Tables',
    '- **Table 1 — KP Cuspal Sub-Lord Matrix**: `| Cusp | Sign/Star/Sub-Lord | Strong (S1/S2/Unten) | All Signified Houses | Rating ([Strong]/[Mixed]/[Weak]) |`',
    '- **Table 2 — Active & Upcoming KP DBA Relationship Schedule**: `| DBA Window (MD > AD > PD) | Houses Signified | Stability / Longevity Verdict | Confidence |`',
    '- **Table 3 — Selective KP Marriage Transit Locks**: `| Transit Window | Graha & Motion | SignL / StarL / SubL Lock | Agreement with Active DBA & RP | Confidence |`'
  ].join('\n');

  const kpFullBlocks = [
    ...kpBlocks,
    {
      tag: '[TASK & RULES]',
      label: 'KP Task & Rules',
      body: kpTaskBlock
    },
    {
      tag: '[OUTPUT STRUCTURE]',
      label: 'KP Report Format Contract',
      body: kpOutputContractBlock
    }
  ];

  const isKp = systemId === 'kp_system';
  const selectedBlocks = isKp ? kpFullBlocks : parasharaFullBlocks;
  const prompt = selectedBlocks.map(b => `${b.tag}\n${b.body}`).join('\n\n');

  const systemInstruction = isKp
    ? [
        'Role: Strict Krishnamurti Paddhati (KP System) Relationship, Horary & Event-Timing Astrologer.',
        'Strict KP Discipline:',
        '1. Use PURE KP methodology ONLY: Placidus Cuspal Sub-Lords, KP New Ayanamsa, 4-Step ABCD Significations (S1..S4), Untenanted priority, Rahu/Ketu nodal agents, Ruling Planets (RP), Optional KP Horary (1-249), Vimshottari DBA (MD > AD > PD), and Filtered KP Transit Agreement. ZERO Parashara/Jaimini rules (no Love Score, no DK, no UL, no D7/D30, no name syllables, no state/region guessing).',
        '2. Follow exact confidence calibration ([Strong]/[Mixed]/[Weak]) and the Missing-Data Rule (state missing TOB/city clearly if Equal-House Fallback is active; never overstate Mixed promises like [5,6,11,12] without 2/7 as Strong).',
        '3. If a question spans multiple domains (e.g., marriage AND property purchase 4th CSL [4,11,12]), answer each topic separately. Focus on adult/active/upcoming DBA windows without repeating earlier answers.'
      ].join('\n')
    : [
        'Role: Classical Parashara, Jaimini & Gochara Vedic Relationship Astrologer.',
        'Strict Accuracy & Epistemic Discipline:',
        '1. Ground EVERY claim strictly in the provided chart dump (D1, D9, D7, D30, D2, Vargottama, SAV, BAV, Shadbala, Jaimini, Vimshottari Dashas, and [CELESTIAL LOVE & MARRIAGE TRANSIT TRIGGERS]). Do not fabricate planetary positions or unprovided data.',
        '2. Cite the exact classical rule AND exact chart/Gochara placement behind every claim.',
        '3. Mark EVERY claim explicitly as [Strong], [Medium], or [Weak].',
        '4. For EACH AND EVERY predicted meeting timeline, explicitly state how long the connection will last and whether it is a Long-Term or Short-Term connection with its exact astrological longevity proof.',
        '5. Explicitly cover Celestial Gochara triggers: Jupiter in 7th-lord/Venus/DK Nakshatras & Retrograde (Vakra) for partner/marriage placement, plus Saturn Gochara shifts & Guru-Shani Double Transit.',
        '6. NEVER state a specific person name, exact age, or specific birthplace/city as guaranteed fact — provide probabilistic phonetic syllables, candidate Indian states/regions as suggestions, directional tendencies, and Dasha/Gochara date ranges only.'
      ].join('\n');

  const promptResult: NatalDashaPromptResult = {
    prompt,
    systemInstruction,
    scope: 'general_lifetime',
    scopeLabel: isKp
      ? 'Strict KP System Love & Marriage (Placidus/RP/Horary, Filtered Significators & DBA)'
      : 'Parashara & Jaimini Romance Compatibility, Partner Profile, Longevity & Celestial Gochara',
    sectionSummary: selectedBlocks.map(b => ({
      tag: b.tag,
      label: b.label,
      lines: b.body.split('\n').length
    })),
    charCount: prompt.length,
    approxTokens: Math.round(prompt.length / 4),
    zeroTransitsVerified: false
  };

  return {
    personId,
    systemId,
    profile: profile as NatalPersonProfileInput,
    placements,
    dashaTree,
    evaluation,
    lifetimeEval,
    kpModel,
    rulingPlanets,
    horaryResult,
    anchors: {
      seventhSign,
      seventhLord,
      seventhLordSummary,
      dkPlanet,
      dkSummary,
      ulSign,
      ulHouseL: ulArudha?.hL ?? 0,
      ulHouseM: ulArudha?.hM ?? 0,
      ulLord,
      ulLordSummary,
      vargottamaPlanets,
      upcomingLoveGocharaHeadline,
      kp7Csl,
      kp5Csl,
      kp11Csl,
      kpLovePromiseHeadline: kpModel.lovePromiseNote,
      rulingPlanetsSummary: rulingPlanets.summaryLine,
      birthLine,
      missingBirthFields
    },
    promptResult
  };
}

export async function runRomanceCompatibilityAnalysis(params: {
  providerId: RomanceCompatibilityProviderId;
  context: RomanceCompatibilityComputedContext;
  abortSignal?: AbortSignal;
}): Promise<StoredRomanceCompatibilityReport> {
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

export function buildRomanceFollowUpPrompt(params: {
  providerId: RomanceCompatibilityProviderId;
  context: RomanceCompatibilityComputedContext;
  priorReport: StoredRomanceCompatibilityReport;
  followUpQuestion: string;
}): { prompt: string; systemInstruction: string } {
  const { providerId, context, priorReport, followUpQuestion } = params;
  const providerLabel = providerId === 'gemini_pro' ? 'Gemini' : 'Fable';
  const systemLabel = context.systemId === 'kp_system' ? 'KP SYSTEM' : 'PARASHARA & JAIMINI';

  const basePrompt =
    priorReport.promptUsed && priorReport.promptUsed.trim()
      ? priorReport.promptUsed
      : context.promptResult.prompt;
  const systemInstruction =
    priorReport.systemInstructionUsed && priorReport.systemInstructionUsed.trim()
      ? priorReport.systemInstructionUsed
      : context.promptResult.systemInstruction;

  const outMarker = '\n\n[OUTPUT STRUCTURE]\n';
  const outIdx = basePrompt.indexOf(outMarker);
  const coreBasePrompt = outIdx >= 0 ? basePrompt.slice(0, outIdx) : basePrompt;

  const extraBlocks: string[] = [
    `[PRIOR ${systemLabel} LOVE REPORT — DO NOT REPEAT VERBATIM (${providerLabel.toUpperCase()})]\n${(priorReport.answerMarkdown || '').trim()}`
  ];

  if (context.systemId === 'kp_system') {
    if (context.rulingPlanets) {
      extraBlocks.push(formatKpRulingPlanetsBlock(context.rulingPlanets));
    }
    if (context.horaryResult) {
      extraBlocks.push(formatKpHoraryBlock(context.horaryResult));
    }
  }

  const priorFollowUps = Array.isArray(priorReport.followUps) ? priorReport.followUps : [];
  if (priorFollowUps.length > 0) {
    const historyBody = priorFollowUps
      .map(
        (turn, idx) =>
          `Love Q${idx + 1}: ${turn.question.trim()}\nLove A${idx + 1}:\n${turn.answerMarkdown.trim()}`
      )
      .join('\n\n---\n\n');
    extraBlocks.push(`[PRIOR LOVE FOLLOW-UP QUESTIONS]\n${historyBody}`);
  }

  const followUpOutputStructure =
    context.systemId === 'kp_system'
      ? [
          'Respond in clean, publication-grade Markdown prose and pipe tables (NO JSON fences, NO raw HTML tags like <br> or <b>). Cite exact KP Cuspal Sub-Lords, 4-Step ABCD Significators, DBA (MD > AD > PD) dates, KP Ruling Planets, Horary # (if present), and Filtered KP Transit Locks; tag claims `[Strong]`, `[Mixed]`, or `[Weak]`. ZERO Parashara/Jaimini rules.',
          getKpFollowUpDomainRoutingRules(),
          '### 1. Direct Answer to Each Question (Separate Subsection per Topic, [Strong]/[Mixed]/[Weak])',
          '- Answer `[KP FOLLOW-UP QUESTION]` directly and concisely without repeating earlier reports. Split distinct subjects (e.g., marriage vs house purchase vs immediate Horary yes/no) into separate clear subheadings.',
          '### 2. KP Cuspal Sub-Lords, 4-Step ABCD & Active DBA / RP / Horary Proof',
          '- Support with exact CSLs, Star-Lord S1/S3 chains, Untenanted strength, and current/upcoming `MD > AD > PD` dates.',
          '### 3. Filtered KP Transit Confluence & Action Summary'
        ].join('\n')
      : [
          'Respond in clean, publication-grade Markdown prose and pipe tables (NO JSON fences, NO raw HTML tags like <br> or <b>). Cite exact classical rules, natal chart placements, Dasha MD > AD > PD windows, and Celestial Gochara triggers from the data above; tag claims `[Strong]`, `[Medium]`, or `[Weak]`. Never invent a specific personal name, exact age, or specific city as fact.',
          `The user is asking a targeted Love/Marriage follow-up question building on the [GENERATED PARASHARA & JAIMINI LOVE REPORT — ${providerLabel.toUpperCase()}] above.`,
          '### 1. Direct Answer to Love / Marriage Question',
          '- Answer `[LOVE FOLLOW-UP QUESTION]` directly upfront with exact Dasha dates, expected connection duration / Long-Term vs Short-Term verdict, or probabilistic partner cues.',
          '### 2. Relationship Significators & Dasha Mechanics',
          '- Cite `7th house/lord`, `DK`, `UL/UL lord`, `Venus`, `Jupiter`, `D9/D7/D30`, SAV/Shadbala, and exact `MD > AD > PD` dates.',
          '### 3. Celestial Gochara (Jupiter Star/Vakra & Saturn Shifts) Action Window',
          '- Connect the answer to concrete Jupiter/Saturn/7L Gochara triggers from `[CELESTIAL LOVE & MARRIAGE TRANSIT TRIGGERS]` above.'
        ].join('\n');

  extraBlocks.push(
    `[OUTPUT STRUCTURE]\n${followUpOutputStructure}`,
    `[KP FOLLOW-UP QUESTION]\n${followUpQuestion.trim()}`
  );

  return {
    prompt: [coreBasePrompt, ...extraBlocks].join('\n\n'),
    systemInstruction
  };
}

export async function runRomanceFollowUpQuestion(params: {
  providerId: RomanceCompatibilityProviderId;
  context: RomanceCompatibilityComputedContext;
  priorReport: StoredRomanceCompatibilityReport;
  followUpQuestion: string;
  abortSignal?: AbortSignal;
}): Promise<{
  success: boolean;
  cancelled?: boolean;
  error?: string;
  turn?: RomanceFollowUpTurn;
  promptSent: string;
  systemInstruction: string;
}> {
  const cleanQuestion = params.followUpQuestion.trim();
  const { prompt, systemInstruction } = buildRomanceFollowUpPrompt({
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
      error: res.error || 'Love/Romance follow-up synthesis failed.',
      promptSent: prompt,
      systemInstruction
    };
  }

  const turn: RomanceFollowUpTurn = {
    id: `romq-${Date.now()}-${params.providerId}-${Math.random().toString(36).slice(2, 6)}`,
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
