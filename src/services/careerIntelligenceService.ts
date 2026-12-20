import { DashaIntervalItem } from '../data/apiService';
import { NatalPlacement, PersonMaster } from '../data/horoscopeData';
import {
  generateClientTransitTimeline,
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
  buildCelestialCareerStarTransitLines,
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

export type CareerProviderId = 'gemini_pro' | 'claude_fable';
export type CareerSystemId = 'parashara_jaimini' | 'kp_system';
export type CareerStorageSlotId = 'gemini_pro' | 'claude_fable' | 'kp_gemini_pro' | 'kp_claude_fable';

export function resolveCareerStorageSlot(
  systemId: CareerSystemId,
  providerId: CareerProviderId
): CareerStorageSlotId {
  if (systemId === 'kp_system') {
    return providerId === 'claude_fable' ? 'kp_claude_fable' : 'kp_gemini_pro';
  }
  return providerId;
}

export interface CareerFollowUpTurn {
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

export interface StoredCareerIntelligenceReport extends NatalDashaAiSynthesisResult {
  savedAt?: string;
  promptUsed?: string;
  systemInstructionUsed?: string;
  followUps?: CareerFollowUpTurn[];
}

export type CareerReportsByProvider = Partial<
  Record<CareerStorageSlotId, StoredCareerIntelligenceReport>
>;

export interface CareerBirthOverrideInput {
  date?: string;
  time?: string;
  place?: string;
  ayanamsa?: string;
  horaryNumber?: number;
  queryPlace?: string;
}

export interface CareerKeyAnchors {
  tenthSign: string;
  tenthLord: string;
  tenthLordRuledHouses: number[];
  tenthLordSummary: PlanetD1Summary | undefined;
  sixthLord: string;
  sixthLordRuledHouses: number[];
  eleventhSign: string;
  eleventhLord: string;
  eleventhLordRuledHouses: number[];
  eleventhLordSummary: PlanetD1Summary | undefined;
  secondSign: string;
  secondLord: string;
  secondLordSummary: PlanetD1Summary | undefined;
  amkPlanet: string;
  amkSummary: PlanetD1Summary | undefined;
  a10Sign: string;
  a10HouseL: number;
  a11Sign: string;
  a11HouseL: number;
  d10LagnaSign: string;
  d10TenthLord: string;
  vargottamaPlanets: string[];
  careerSignificatorsLine: string;
  upcomingGocharaHeadline: string;
  kp10Csl: string;
  kp6Csl: string;
  kp11Csl: string;
  kpPromiseHeadline: string;
  rulingPlanetsSummary?: string;
  birthLine: string;
  missingBirthFields: string[];
}

export interface CareerIntelligenceComputedContext {
  personId: string;
  systemId: CareerSystemId;
  profile: NatalPersonProfileInput;
  placements: NatalPlacement[];
  dashaTree: NatalMdOption[];
  evaluation: NatalDashaPromiseEvaluation;
  lifetimeEval: LifetimeNatalEvaluation;
  kpModel: KpChartModel;
  rulingPlanets?: KpRulingPlanets;
  horaryResult?: KpHoraryResult | null;
  anchors: CareerKeyAnchors;
  promptResult: NatalDashaPromptResult;
}

const CAREER_STORAGE_KEY = 'astro_career_intelligence_reports_v1';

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

export function formatCareerPromptForCopy(systemInstruction: string, prompt: string): string {
  const sys = (systemInstruction || '').trim();
  const usr = (prompt || '').trim();
  if (!sys) return usr;
  return `[SYSTEM INSTRUCTION]\n${sys}\n\n[USER PROMPT]\n${usr}`;
}

export function loadCachedCareerReportsMap(): Record<string, CareerReportsByProvider> {
  try {
    if (typeof window === 'undefined') return {};
    const raw = localStorage.getItem(CAREER_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeCachedCareerEntry(personId: string, reports: CareerReportsByProvider): void {
  try {
    if (typeof window === 'undefined') return;
    const all = loadCachedCareerReportsMap();
    if (Object.keys(reports).length === 0) {
      delete all[personId];
    } else {
      all[personId] = reports;
    }
    localStorage.setItem(CAREER_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // Ignore storage quota errors
  }
}

export async function loadProfileCareerReports(personId: string): Promise<CareerReportsByProvider> {
  const cached = loadCachedCareerReportsMap()[personId] || {};
  try {
    const res = await fetch(`/api/career-intelligence?person_id=${encodeURIComponent(personId)}`);
    if (res.ok) {
      const data = await res.json();
      const serverReports: CareerReportsByProvider =
        data?.reports && typeof data.reports === 'object' ? data.reports : {};
      const resolved: CareerReportsByProvider =
        data?.updatedAt !== null && data?.updatedAt !== undefined
          ? serverReports
          : { ...cached, ...serverReports };
      writeCachedCareerEntry(personId, resolved);
      return resolved;
    }
  } catch {
    // Graceful local cache fallback
  }
  return cached;
}

export async function saveProfileCareerReport(
  personId: string,
  slotId: CareerStorageSlotId,
  report: StoredCareerIntelligenceReport
): Promise<CareerReportsByProvider> {
  const cached = loadCachedCareerReportsMap()[personId] || {};
  const existingFollowUps = Array.isArray(cached[slotId]?.followUps) ? cached[slotId]!.followUps : [];
  const enrichedReport: StoredCareerIntelligenceReport = {
    ...report,
    savedAt: report.savedAt || new Date().toISOString(),
    followUps: Array.isArray(report.followUps) ? report.followUps : existingFollowUps
  };
  const optimistic: CareerReportsByProvider = {
    ...cached,
    [slotId]: enrichedReport
  };
  writeCachedCareerEntry(personId, optimistic);

  try {
    const res = await fetch('/api/career-intelligence', {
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
        writeCachedCareerEntry(personId, data.reports);
        return data.reports;
      }
    }
  } catch {
    // Keep browser cache intact
  }
  return optimistic;
}

export async function deleteProfileCareerReport(
  personId: string,
  slotId: CareerStorageSlotId
): Promise<CareerReportsByProvider> {
  const cached = { ...(loadCachedCareerReportsMap()[personId] || {}) };
  delete cached[slotId];
  writeCachedCareerEntry(personId, cached);

  try {
    const res = await fetch(
      `/api/career-intelligence?person_id=${encodeURIComponent(personId)}&provider_id=${encodeURIComponent(slotId)}`,
      { method: 'DELETE' }
    );
    if (res.ok) {
      const data = await res.json();
      if (data?.reports && typeof data.reports === 'object') {
        const synced = { ...data.reports };
        delete synced[slotId];
        writeCachedCareerEntry(personId, synced);
        return synced;
      }
    }
  } catch {
    // Keep browser cache removal intact
  }
  return cached;
}

export async function saveProfileCareerFollowUp(
  personId: string,
  slotId: CareerStorageSlotId,
  followUpTurn: CareerFollowUpTurn
): Promise<CareerReportsByProvider> {
  const cached = loadCachedCareerReportsMap()[personId] || {};
  const currentReport = cached[slotId];
  const existingFollowUps = Array.isArray(currentReport?.followUps) ? currentReport.followUps : [];
  const nextFollowUps = [...existingFollowUps, followUpTurn];

  const optimistic: CareerReportsByProvider = currentReport
    ? {
        ...cached,
        [slotId]: {
          ...currentReport,
          followUps: nextFollowUps
        }
      }
    : cached;

  if (currentReport) {
    writeCachedCareerEntry(personId, optimistic);
  }

  try {
    const res = await fetch('/api/career-intelligence', {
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
        writeCachedCareerEntry(personId, data.reports);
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
  if (summary.shadbalaRatio !== null) flags.push(`SB:${summary.shadbalaRatio.toFixed(2)}`);
  return `${label}: ${summary.planet} | D1 ${summary.signName} L${summary.hLagna}/M${summary.hMoon} ${summary.degStr} | ${summary.nakshatra} P${summary.pada} | D9 ${summary.d9Sign} H${summary.d9House}${flags.length ? ` | ${flags.join(', ')}` : ''}`;
}

function getHousesRuledByPlanet(lagnaIdx: number, planetName: string): number[] {
  const ruled: number[] = [];
  for (let h = 1; h <= 12; h++) {
    const signIdx = ((lagnaIdx + h - 2) % 12) + 1;
    if (SIGN_PRIMARY_LORD[signIdx] === planetName) {
      ruled.push(h);
    }
  }
  return ruled;
}

function getParasharaAspectOffsets(planetName: string): number[] {
  switch (planetName) {
    case 'Saturn':
      return [3, 7, 10];
    case 'Jupiter':
    case 'Rahu':
    case 'Ketu':
      return [5, 7, 9];
    case 'Mars':
      return [4, 7, 8];
    default:
      return [7];
  }
}

function getTouchedHousesFromSign(planetName: string, transitSignIdx: number, lagnaIdx: number): {
  occupiedHouseL: number;
  aspectedHousesL: number[];
  allTouchedHousesL: number[];
} {
  const occupiedHouseL = ((transitSignIdx - lagnaIdx + 12) % 12) + 1;
  const aspectedHousesL = getParasharaAspectOffsets(planetName).map(
    offset => ((occupiedHouseL + offset - 2) % 12) + 1
  );
  const allTouchedHousesL = Array.from(new Set([occupiedHouseL, ...aspectedHousesL]));
  return { occupiedHouseL, aspectedHousesL, allTouchedHousesL };
}

function addMonthsIso(baseIso: string, months: number): string {
  const d = new Date(`${baseIso}T12:00:00Z`);
  if (isNaN(d.getTime())) return baseIso;
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}

interface GocharaCareerAnalysisResult {
  blockBody: string;
  headline: string;
}

function buildGocharaCareerTriggersBlock(params: {
  todayIso: string;
  lagnaIdx: number;
  moonIdx: number;
  evaluation: NatalDashaPromiseEvaluation;
  tenthLord: string;
  tenthLordRuledHouses: number[];
  sixthLord: string;
  eleventhLord: string;
  secondLord: string;
  amkPlanet: string;
  kpModel: KpChartModel;
}): GocharaCareerAnalysisResult {
  const {
    todayIso,
    lagnaIdx,
    moonIdx,
    evaluation,
    tenthLord,
    tenthLordRuledHouses,
    sixthLord,
    eleventhLord,
    secondLord,
    amkPlanet,
    kpModel
  } = params;

  const tenthLordSummary = evaluation.planetsD1[tenthLord];
  const sixthLordSummary = evaluation.planetsD1[sixthLord];
  const eleventhLordSummary = evaluation.planetsD1[eleventhLord];
  const amkSummary = evaluation.planetsD1[amkPlanet];
  const saturnSummary = evaluation.planetsD1['Saturn'];
  const sunSummary = evaluation.planetsD1['Sun'];
  const lagnaLord = SIGN_PRIMARY_LORD[lagnaIdx];
  const lagnaLordSummary = evaluation.planetsD1[lagnaLord];

  // Key sensitivity houses from Natal Lagna for Career Moves
  const corePivotHouses = new Set<number>([10, 6, 11]);
  for (const rh of tenthLordRuledHouses) corePivotHouses.add(rh); // e.g., L7 & L10 if Mercury!
  if (tenthLordSummary?.hLagna) corePivotHouses.add(tenthLordSummary.hLagna);
  if (amkSummary?.hLagna) corePivotHouses.add(amkSummary.hLagna);

  const labelPivotHouse = (h: number): string => {
    const tags: string[] = [];
    if (h === 10) tags.push('10th Karma');
    if (h === 6) tags.push('6th Service/Switch');
    if (h === 11) tags.push('11th Gains/Promotion');
    if (tenthLordRuledHouses.includes(h) && h !== 10) {
      tags.push(`${h}th (${tenthLord} Dual-Lordship)`);
    }
    if (tenthLordSummary?.hLagna === h) tags.push(`Natal 10L (${tenthLord}) Seat`);
    if (amkSummary?.hLagna === h) tags.push(`Natal AmK (${amkPlanet}) Seat`);
    if (h === 1) tags.push('Lagna/Self');
    if (h === 4) tags.push('4th Seat/Relocation');
    if (h === 9) tags.push('9th Fortune/Relocation');
    if (h === 12) tags.push('12th Exit/Foreign');
    return `L${h}${tags.length ? ` [${tags.join(' + ')}]` : ''}`;
  };

  // Natal Nakshatras tied to career
  const natalCareerNakshatras = new Map<string, string[]>();
  const addStarAnchor = (planetName: string, s: PlanetD1Summary | undefined) => {
    if (!s?.nakshatra) return;
    const canon = toCanonicalNakshatraName(s.nakshatra);
    if (!canon) return;
    const list = natalCareerNakshatras.get(canon) || [];
    list.push(`${planetName}(L${s.hLagna})`);
    natalCareerNakshatras.set(canon, list);
  };
  addStarAnchor(`10L ${tenthLord}`, tenthLordSummary);
  if (amkSummary && amkPlanet !== tenthLord) addStarAnchor(`AmK ${amkPlanet}`, amkSummary);
  if (sixthLordSummary && sixthLord !== tenthLord) addStarAnchor(`6L ${sixthLord}`, sixthLordSummary);
  if (eleventhLordSummary && eleventhLord !== tenthLord) addStarAnchor(`11L ${eleventhLord}`, eleventhLordSummary);
  if (lagnaLordSummary && lagnaLord !== tenthLord) addStarAnchor(`L1 ${lagnaLord}`, lagnaLordSummary);
  if (saturnSummary && saturnSummary.planet !== tenthLord) addStarAnchor('KarmaKaraka Saturn', saturnSummary);
  if (sunSummary && sunSummary.planet !== tenthLord) addStarAnchor('Authority Sun', sunSummary);

  const horizon36Iso = addMonthsIso(todayIso, 36);
  const horizon18Iso = addMonthsIso(todayIso, 18);
  const timelinePayload = generateClientTransitTimeline(todayIso, horizon36Iso, lagnaIdx, moonIdx);

  // 1. Current snapshot lines
  const todayDate = new Date(`${todayIso}T12:00:00Z`);
  const focusGrahas = Array.from(new Set(['Jupiter', 'Saturn', 'Rahu', 'Ketu', tenthLord, 'Sun', 'Mars', 'Venus']));
  const snapshotLines: string[] = [];
  for (const g of focusGrahas) {
    const pos = getGrahaTransitPosition(g, todayDate, lagnaIdx, moonIdx);
    const { occupiedHouseL, aspectedHousesL } = getTouchedHousesFromSign(g, pos.transit_rashi_index, lagnaIdx);
    const touchedPivot = [occupiedHouseL, ...aspectedHousesL].filter(h => corePivotHouses.has(h));
    const starCanon = toCanonicalNakshatraName(pos.graha_pada_chara.nakshatra_name);
    const starMatches = natalCareerNakshatras.get(starCanon);
    const notes: string[] = [];
    if (g === tenthLord) {
      notes.push(`TRANSITING 10th LORD (rules ${tenthLordRuledHouses.map(h => `L${h}`).join(' & ')})`);
    }
    if (touchedPivot.length > 0) {
      notes.push(`Triggers ${touchedPivot.map(h => `L${h}`).join('/')}`);
    }
    if (starMatches?.length) {
      notes.push(`Transiting Natal Star of ${starMatches.join(', ')} (${starCanon})`);
    }
    snapshotLines.push(
      `- ${g}: ${pos.transit_rashi_name.split(' ')[0]} (L${occupiedHouseL}/M${pos.relative_to_natal_rashi.house_number}) ${pos.degree_sputa} | ${pos.graha_pada_chara.nakshatra_name} P${pos.graha_pada_chara.pada} | ${pos.motion_type}${pos.is_retrograde ? '(R)' : ''} | Aspects: ${aspectedHousesL.map(h => `L${h}`).join(',')}${notes.length ? ` => ${notes.join(' ; ')}` : ''}`
    );
  }

  // 2. Slow planet (Jupiter, Saturn, Rahu, Ketu) career-pivot timeline windows over next 36 months
  const slowSet = new Set(['Jupiter', 'Saturn', 'Rahu', 'Ketu']);
  const slowCareerEvents: string[] = [];
  for (const ev of timelinePayload.major_transits_timeline) {
    const gKey = cleanNatalPlanetName(ev.graha_name);
    if (!slowSet.has(gKey)) continue;
    const signIdx = SIGN_NAMES_EN.findIndex(s => ev.transit_rashi_name.toLowerCase().includes(s.toLowerCase())) + 1;
    if (signIdx < 1) continue;
    const { occupiedHouseL, allTouchedHousesL } = getTouchedHousesFromSign(gKey, signIdx, lagnaIdx);
    const touchedCore = allTouchedHousesL.filter(h => corePivotHouses.has(h) || h === 1 || h === 4 || h === 9 || h === 12);
    if (touchedCore.length === 0) continue;

    const directHit = corePivotHouses.has(occupiedHouseL)
      ? `IN ${labelPivotHouse(occupiedHouseL)}`
      : `In L${occupiedHouseL}`;
    const aspCore = touchedCore.filter(h => h !== occupiedHouseL && corePivotHouses.has(h));
    slowCareerEvents.push(
      `- ${gKey}${ev.is_retrograde ? ' (Vakra/R)' : ''} | ${ev.start_date}..${ev.end_date} | ${ev.transit_rashi_name.split(' ')[0]} (${directHit}, M${ev.house_from_natal_rashi})${aspCore.length ? ` | Aspects ${aspCore.map(h => `L${h}`).join(', ')}` : ''}`
    );
  }

  // 3. Double Transit (Jupiter + Saturn) convergence scan across next 36 months (5-day resolution)
  interface DoubleTransitWindow {
    houseL: number;
    startIso: string;
    endIso: string;
    jupState: string;
    satState: string;
  }
  const trackedDoubleHouses = Array.from(new Set([10, ...tenthLordRuledHouses, tenthLordSummary?.hLagna || 10, 11, 6, 1]))
    .filter(h => h >= 1 && h <= 12);

  const activeByHouse = new Map<number, DoubleTransitWindow | null>();
  for (const h of trackedDoubleHouses) activeByHouse.set(h, null);
  const completedDoubleWindows: DoubleTransitWindow[] = [];

  const startMs = todayDate.getTime();
  const endMs = new Date(`${horizon36Iso}T12:00:00Z`).getTime();
  const STEP_MS = 5 * 24 * 60 * 60 * 1000;

  for (let ms = startMs; ms <= endMs; ms += STEP_MS) {
    const dt = new Date(ms);
    const dIso = dt.toISOString().slice(0, 10);
    const jPos = getGrahaTransitPosition('Jupiter', dt, lagnaIdx, moonIdx);
    const sPos = getGrahaTransitPosition('Saturn', dt, lagnaIdx, moonIdx);
    const jTouch = getTouchedHousesFromSign('Jupiter', jPos.transit_rashi_index, lagnaIdx);
    const sTouch = getTouchedHousesFromSign('Saturn', sPos.transit_rashi_index, lagnaIdx);

    for (const h of trackedDoubleHouses) {
      const jHits = jTouch.allTouchedHousesL.includes(h);
      const sHits = sTouch.allTouchedHousesL.includes(h);
      const open = activeByHouse.get(h);
      if (jHits && sHits) {
        const jHow = jTouch.occupiedHouseL === h ? `in L${h}` : `from L${jTouch.occupiedHouseL} aspects L${h}`;
        const sHow = sTouch.occupiedHouseL === h ? `in L${h}` : `from L${sTouch.occupiedHouseL} aspects L${h}`;
        if (!open) {
          activeByHouse.set(h, {
            houseL: h,
            startIso: dIso,
            endIso: dIso,
            jupState: `Jup(${jPos.transit_rashi_name.split(' ')[0]} ${jHow})`,
            satState: `Sat(${sPos.transit_rashi_name.split(' ')[0]} ${sHow})`
          });
        } else {
          open.endIso = dIso;
          open.jupState = `Jup(${jPos.transit_rashi_name.split(' ')[0]} ${jHow})`;
          open.satState = `Sat(${sPos.transit_rashi_name.split(' ')[0]} ${sHow})`;
        }
      } else if (open) {
        completedDoubleWindows.push(open);
        activeByHouse.set(h, null);
      }
    }
  }
  for (const h of trackedDoubleHouses) {
    const open = activeByHouse.get(h);
    if (open) completedDoubleWindows.push(open);
  }

  completedDoubleWindows.sort((a, b) => a.startIso.localeCompare(b.startIso) || a.houseL - b.houseL);
  const doubleTransitLines = completedDoubleWindows.map(
    w => `- ${w.startIso}..${w.endIso} | DOUBLE TRANSIT on ${labelPivotHouse(w.houseL)} => ${w.jupState} + ${w.satState}`
  );

  // 4. Transiting 10th-Lord (e.g. Mercury ruling 7th & 10th) + Sun/Mars Fast Career Triggers (next 18 months)
  const fastCareerTriggers: string[] = [];
  for (const ev of timelinePayload.major_transits_timeline) {
    if (ev.start_date > horizon18Iso) continue;
    const gKey = cleanNatalPlanetName(ev.graha_name);
    const isTenthLordTransit = gKey === tenthLord;
    const isSunOrMars = gKey === 'Sun' || gKey === 'Mars';
    if (!isTenthLordTransit && !isSunOrMars) continue;

    const signIdx = SIGN_NAMES_EN.findIndex(s => ev.transit_rashi_name.toLowerCase().includes(s.toLowerCase())) + 1;
    if (signIdx < 1) continue;
    const { occupiedHouseL, aspectedHousesL } = getTouchedHousesFromSign(gKey, signIdx, lagnaIdx);

    const hitsPivotHouse =
      corePivotHouses.has(occupiedHouseL) ||
      occupiedHouseL === 1 ||
      occupiedHouseL === 9 ||
      occupiedHouseL === 12 ||
      aspectedHousesL.includes(10) ||
      (tenthLordSummary?.hLagna ? aspectedHousesL.includes(tenthLordSummary.hLagna) : false);

    if (isTenthLordTransit && (hitsPivotHouse || ev.is_retrograde)) {
      const dualNote =
        tenthLordRuledHouses.length > 1
          ? ` [10L+Dual ${tenthLordRuledHouses.map(h => `L${h}`).join('/')}]`
          : ' [10L]';
      fastCareerTriggers.push(
        `- ${gKey}${dualNote}${ev.is_retrograde ? ' [VAKRA/RETROGRADE RE-NEGOTIATION]' : ''} | ${ev.start_date}..${ev.end_date} | ${ev.transit_rashi_name.split(' ')[0]} (${labelPivotHouse(occupiedHouseL)}, M${ev.house_from_natal_rashi})`
      );
    } else if (isSunOrMars && (occupiedHouseL === 10 || occupiedHouseL === tenthLordSummary?.hLagna || occupiedHouseL === 11 || occupiedHouseL === 6)) {
      fastCareerTriggers.push(
        `- ${gKey} Transit${ev.is_retrograde ? ' (R)' : ''} | ${ev.start_date}..${ev.end_date} | ${ev.transit_rashi_name.split(' ')[0]} (${labelPivotHouse(occupiedHouseL)})`
      );
    }
  }

  // Headline for UI anchor card
  const firstDouble = completedDoubleWindows[0];
  const jNow = getGrahaTransitPosition('Jupiter', todayDate, lagnaIdx, moonIdx);
  const sNow = getGrahaTransitPosition('Saturn', todayDate, lagnaIdx, moonIdx);
  const headline = firstDouble
    ? `Double Transit L${firstDouble.houseL} (${firstDouble.startIso.slice(0, 7)}..${firstDouble.endIso.slice(0, 7)}) · Jup L${jNow.relative_to_natal_lagna.house_number} / Sat L${sNow.relative_to_natal_lagna.house_number}`
    : `Jup L${jNow.relative_to_natal_lagna.house_number} (${jNow.transit_rashi_name.split(' ')[0]}) · Sat L${sNow.relative_to_natal_lagna.house_number} (${sNow.transit_rashi_name.split(' ')[0]})`;

  const d10HouseForPlanet = (pl: string): string | null => {
    const h = evaluation.vargas['D10']?.houses.find(hr =>
      hr.planets.some(p => cleanNatalPlanetName(p) === pl)
    );
    return h ? `${h.sign} (H${h.house})` : null;
  };
  const tenthLordD10 = d10HouseForPlanet(tenthLord);

  const natalTriggerLines = [
    `Natal Career-Move Sensitivity Points (Houses & Stars that Transits Must Strike to Pull a Move):`,
    `- 10th House (Karma): ${SIGN_NAMES_EN[((lagnaIdx + 9 - 1) % 12)]} (L10) | SAV:${evaluation.ashtakavarga.allHousesOverview.find(h => h.houseNumber === 10)?.points ?? '?'}`,
    `- 10th Lord (${tenthLord} — rules ${tenthLordRuledHouses.map(h => `L${h}`).join(' & ')}): Seated in ${tenthLordSummary?.signName || '-'} L${tenthLordSummary?.hLagna ?? '?'} (${tenthLordSummary?.degStr || '-'}) in ${tenthLordSummary?.nakshatra || '-'} P${tenthLordSummary?.pada || 1}${tenthLordD10 ? ` | D10 ${tenthLordD10}` : ''}`,
    `- 6th House (Service/Change, L6 lord ${sixthLord}) & 11th House (Gains/Promotion, L11 lord ${eleventhLord})`,
    `- Amatyakaraka (${amkPlanet}): Seated in ${amkSummary?.signName || '-'} L${amkSummary?.hLagna ?? '?'} in ${amkSummary?.nakshatra || '-'} P${amkSummary?.pada || 1}`,
    `- Career Natal Nakshatras (Transits over these stars trigger immediate career events): ${Array.from(natalCareerNakshatras.entries()).map(([star, owners]) => `${star} [${owners.join(', ')}]`).join(' ; ')}`
  ];

  const starCelestial = buildCelestialCareerStarTransitLines({
    todayIso,
    lagnaIdx,
    moonIdx,
    evaluation,
    tenthLord,
    tenthLordRuledHouses,
    sixthLord,
    eleventhLord,
    secondLord,
    amkPlanet,
    kpModel
  });

  const blockBody = [
    `Gochara Horizon Analyzed: ${todayIso} to ${horizon36Iso} (36 months; fast 10th-lord & Sun/Mars triggers across next 18 months to ${horizon18Iso}).`,
    '',
    ...natalTriggerLines,
    '',
    `Current Gochara Snapshot (${todayIso}):`,
    ...snapshotLines,
    '',
    'Celestial Career-Switch & Job-Placement Star/Retrograde Windows (Jupiter in 10L/11L Star & Vakra -> Job Placement & Revenue; Saturn Sign/Star/Vakra Shifts -> Job Change):',
    ...(starCelestial.careerStarLines.length > 0
      ? starCelestial.careerStarLines.slice(0, 34)
      : ['- Evaluate from Slow-Planet and Fast triggers below.']),
    '',
    'Double Transit (Guru-Shani) Career-Move Convergence Windows (Next 36 Months):',
    ...(doubleTransitLines.length > 0
      ? doubleTransitLines.slice(0, 24)
      : ['- No exact Guru-Shani convergence on L10/10L/L6/L11 in this 36m span; check slow transit windows below.']),
    '',
    'Slow-Planet Gochara Drivers (Jupiter, Saturn, Rahu, Ketu touching L10 / 10L Seat / Dual-Lordship / L6 / L11 — Next 36 Months):',
    ...(slowCareerEvents.length > 0 ? slowCareerEvents.slice(0, 28) : ['- Evaluate from snapshot above.']),
    '',
    `Fast Execution Triggers — Transiting 10th Lord (${tenthLord}, rules ${tenthLordRuledHouses.map(h => `L${h}`).join(' & ')}) & Sun/Mars (Next 18 Months):`,
    ...(fastCareerTriggers.length > 0 ? fastCareerTriggers.slice(0, 32) : ['- Evaluate from snapshot above.'])
  ].join('\n');

  return { blockBody, headline };
}

export function buildCareerIntelligenceContext(params: {
  personId: string;
  systemId?: CareerSystemId;
  profile: Partial<PersonMaster> & { person_id: string };
  placements: NatalPlacement[];
  apiIntervals?: DashaIntervalItem[];
  enrichment?: NatalV1EnrichmentInput;
  birthOverride?: CareerBirthOverrideInput;
  customQuestion?: string;
  horaryNumber?: number;
  queryPlace?: string;
  queryDateIso?: string;
  queryTime24?: string;
}): CareerIntelligenceComputedContext {
  const {
    personId,
    systemId = 'parashara_jaimini',
    profile,
    placements,
    apiIntervals,
    enrichment,
    birthOverride,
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

  // Career, Wealth, Network, Travel & Friction Divisional Charts
  const careerVargas: Array<{ code: string; fallbackTitle: string }> = [
    { code: 'D10', fallbackTitle: 'DASAMSA (CAREER, AUTHORITY, RISE & STATUS)' },
    { code: 'D2', fallbackTitle: 'HORA (WEALTH, EARNINGS & FINANCIAL SUSTENANCE)' },
    { code: 'D11', fallbackTitle: 'EKADASAMSA / RUDRAMSA (GAINS, NETWORKS & INCOME)' },
    { code: 'D4', fallbackTitle: 'CHATURTHAMSA (RESIDENCE, RELOCATION & FIXED BASE)' },
    { code: 'D6', fallbackTitle: 'SHASHTHAMSA (DAILY SERVICE, WORKPLACE RIVALS & STRAIN)' },
    { code: 'D30', fallbackTitle: 'TRIMSAMSA (CAREER RISKS, BURNOUT & CRITICAL VULNERABILITIES)' }
  ];
  const vargaBlocks: string[] = [];
  for (const spec of careerVargas) {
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

  // [CAREER SIGNIFICATORS, DUAL-LORDSHIP ARCHITECTURE & JAIMINI ANCHORS]
  const signAtHouse = (hNum: number) => ((lagnaIdx + hNum - 2) % 12) + 1;
  const planetsInHouseL = (hNum: number) =>
    ['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn', 'Rahu', 'Ketu'].filter(
      g => evaluation.planetsD1[g]?.hLagna === hNum
    );

  const tenthSignIdx = signAtHouse(10);
  const tenthSign = SIGN_NAMES_EN[tenthSignIdx - 1];
  const tenthLord = SIGN_PRIMARY_LORD[tenthSignIdx];
  const tenthLordRuledHouses = getHousesRuledByPlanet(lagnaIdx, tenthLord);
  const tenthLordSummary = evaluation.planetsD1[tenthLord];

  const eleventhSignIdx = signAtHouse(11);
  const eleventhSign = SIGN_NAMES_EN[eleventhSignIdx - 1];
  const eleventhLord = SIGN_PRIMARY_LORD[eleventhSignIdx];
  const eleventhLordRuledHouses = getHousesRuledByPlanet(lagnaIdx, eleventhLord);
  const eleventhLordSummary = evaluation.planetsD1[eleventhLord];

  const secondSignIdx = signAtHouse(2);
  const secondSign = SIGN_NAMES_EN[secondSignIdx - 1];
  const secondLord = SIGN_PRIMARY_LORD[secondSignIdx];
  const secondLordRuledHouses = getHousesRuledByPlanet(lagnaIdx, secondLord);
  const secondLordSummary = evaluation.planetsD1[secondLord];

  const sixthSignIdx = signAtHouse(6);
  const sixthSign = SIGN_NAMES_EN[sixthSignIdx - 1];
  const sixthLord = SIGN_PRIMARY_LORD[sixthSignIdx];
  const sixthLordRuledHouses = getHousesRuledByPlanet(lagnaIdx, sixthLord);

  const seventhSignIdx = signAtHouse(7);
  const seventhSign = SIGN_NAMES_EN[seventhSignIdx - 1];
  const seventhLord = SIGN_PRIMARY_LORD[seventhSignIdx];

  const ninthSignIdx = signAtHouse(9);
  const ninthLord = SIGN_PRIMARY_LORD[ninthSignIdx];
  const twelfthSignIdx = signAtHouse(12);
  const twelfthLord = SIGN_PRIMARY_LORD[twelfthSignIdx];
  const lagnaLord = SIGN_PRIMARY_LORD[lagnaIdx];

  // 10th from Moon (Dasama from Chandra)
  const moonTenthSignIdx = ((moonIdx + 10 - 2) % 12) + 1;
  const moonTenthSign = SIGN_NAMES_EN[moonTenthSignIdx - 1];
  const moonTenthLord = SIGN_PRIMARY_LORD[moonTenthSignIdx];

  const amkEntry = evaluation.jaiminiKarakas.find(k => k.rank === 'AmK');
  const amkPlanet = amkEntry?.planet || 'Unknown';
  const amkSummary = evaluation.planetsD1[amkPlanet];
  const akEntry = evaluation.jaiminiKarakas.find(k => k.rank === 'AK');

  const a10Arudha = evaluation.arudhas.find(a => a.label.startsWith('A10'));
  const a11Arudha = evaluation.arudhas.find(a => a.label.startsWith('A11'));
  const alArudha = evaluation.arudhas.find(a => a.label.startsWith('AL'));
  const d10Varga = evaluation.vargas['D10'];
  const d10LagnaSignIdx = d10Varga ? SIGN_NAMES_EN.findIndex(s => d10Varga.lagnaSign.includes(s)) + 1 : 0;
  const d10TenthSignIdx = d10LagnaSignIdx > 0 ? ((d10LagnaSignIdx + 10 - 2) % 12) + 1 : 0;
  const d10TenthLord = d10TenthSignIdx > 0 ? SIGN_PRIMARY_LORD[d10TenthSignIdx] : 'N/A';

  const lordshipOverviewLines = ['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn'].map(g => {
    const hs = getHousesRuledByPlanet(lagnaIdx, g);
    const p = evaluation.planetsD1[g];
    const d10H = d10Varga?.houses.find(hr => hr.planets.some(pl => cleanNatalPlanetName(pl) === g));
    return `${g} rules ${hs.map(h => `L${h}`).join(' & ')} -> Seated D1 ${p?.signName || '-'} L${p?.hLagna ?? '?'}/M${p?.hMoon ?? '?'} (${p?.nakshatra || '-'}) | D9 ${p?.d9Sign || '-'}${d10H ? ` | D10 ${d10H.sign} H${d10H.house}` : ''}`;
  });

  const tenthOccupants = planetsInHouseL(10);
  const sixthOccupants = planetsInHouseL(6);
  const eleventhOccupants = planetsInHouseL(11);

  const careerSignificatorsLine = `L10 ${tenthLord}(${tenthLordRuledHouses.map(h => `H${h}`).join('/')}) · L6 ${sixthLord}(${sixthLordRuledHouses.map(h => `H${h}`).join('/')}) · L11 ${eleventhLord}(${eleventhLordRuledHouses.map(h => `H${h}`).join('/')}) · AmK ${amkPlanet} · D10-10L ${d10TenthLord} · Karakas Sat/Sun/Mer`;

  const jaiminiAndSignificatorsLines = [
    `7-Karaka: ${evaluation.jaiminiKarakas.map(k => `${k.rank}:${k.planet}(${k.degStr} L${k.hL}/M${k.hM})`).join(' | ')}`,
    `${evaluation.karakamsa ? `KK:${evaluation.karakamsa.signName}(D1 L${evaluation.karakamsa.hL}/M${evaluation.karakamsa.hM}, D9 H${evaluation.karakamsa.hD9})` : 'KK:N/A'} | ${evaluation.arudhas.map(a => `${a.label}:${a.signName}(L${a.hL}/M${a.hM})`).join(', ')}`,
    '',
    'Complete Functional Lordship & Dual-Lordship Map (Notice dual-ruled pivots such as 7th+10th or 6th+11th):',
    ...lordshipOverviewLines.map(l => `- ${l}`),
    '',
    'Explicit Natal Career Significators Roster:',
    `- Primary 10th House (Karma): ${tenthSign} (L10) | Occupants: ${tenthOccupants.length ? tenthOccupants.join(', ') : 'None (Empty)'} | ${formatPlanetAnchor(`10th Lord (rules ${tenthLordRuledHouses.map(h => `L${h}`).join(' & ')})`, tenthLordSummary)}`,
    `- 10th from Moon (M10): ${moonTenthSign} | Lord: ${moonTenthLord} -> ${formatPlanetAnchor('M10 Lord', evaluation.planetsD1[moonTenthLord])}`,
    `- Secondary House of 10th Lord (Dual-Lordship Bridge): ${tenthLordRuledHouses.length > 1 ? `${tenthLord} rules ${tenthLordRuledHouses.map(h => `L${h}`).join(' & ')} (e.g., 7th=${seventhSign}/contracts/partnerships/client transitions directly wired into 10th=${tenthSign}/career status)` : `Single Lagna lordship of L10 (${seventhLord} rules L7 ${seventhSign})`}`,
    `- 6th House (Daily Service, Job Switches & Competition): ${sixthSign} (L6) | Occupants: ${sixthOccupants.length ? sixthOccupants.join(', ') : 'None'} | ${formatPlanetAnchor(`6th Lord (rules ${sixthLordRuledHouses.map(h => `L${h}`).join(' & ')})`, evaluation.planetsD1[sixthLord])}`,
    `- 11th House (Income, Promotions & Networks): ${eleventhSign} (L11) | Occupants: ${eleventhOccupants.length ? eleventhOccupants.join(', ') : 'None'} | ${formatPlanetAnchor(`11th Lord (rules ${eleventhLordRuledHouses.map(h => `L${h}`).join(' & ')})`, eleventhLordSummary)}`,
    `- 2nd House (Earned Savings): ${secondSign} (L2) | ${formatPlanetAnchor(`2nd Lord (rules ${secondLordRuledHouses.map(h => `L${h}`).join(' & ')})`, secondLordSummary)}`,
    `- Lagna (Self-Agency & Execution): ${evaluation.lagnaSign} (L1) | ${formatPlanetAnchor('Lagna Lord', evaluation.planetsD1[lagnaLord])}`,
    `- Amatyakaraka (AmK / Jaimini Career Minister): ${formatPlanetAnchor('AmK Planet', amkSummary)}`,
    `- Atmakaraka (AK / Core Capability & Purpose): ${formatPlanetAnchor('AK Planet', akEntry ? evaluation.planetsD1[akEntry.planet] : undefined)}`,
    `- 9th & 12th Houses (Dharma / Bosses / Foreign / Travel): ${formatPlanetAnchor('9th Lord', evaluation.planetsD1[ninthLord])} || ${formatPlanetAnchor('12th Lord', evaluation.planetsD1[twelfthLord])}`,
    `- D10 Dasamsa Key Anchors: D10 Lagna=${d10Varga ? `${d10Varga.lagnaSign} ${d10Varga.lagnaDeg}` : 'N/A'} | D10 10th Sign=${d10TenthSignIdx > 0 ? SIGN_NAMES_EN[d10TenthSignIdx - 1] : 'N/A'} | D10 10th Lord=${d10TenthLord}`,
    `- Arudha Career Anchors: AL=${alArudha?.signName || 'N/A'}(L${alArudha?.hL ?? '?'}), A10(Rajyapada)=${a10Arudha?.signName || 'N/A'}(L${a10Arudha?.hL ?? '?'}), A11(Labhapada)=${a11Arudha?.signName || 'N/A'}(L${a11Arudha?.hL ?? '?'})`,
    `- Natural Career Karakas: Saturn (Karma/Service)=${evaluation.planetsD1['Saturn']?.signName} L${evaluation.planetsD1['Saturn']?.hLagna} | Sun (Authority)=${evaluation.planetsD1['Sun']?.signName} L${evaluation.planetsD1['Sun']?.hLagna} | Mercury (Commerce/Systems)=${evaluation.planetsD1['Mercury']?.signName} L${evaluation.planetsD1['Mercury']?.hLagna} | Jupiter (Advisory/Scale)=${evaluation.planetsD1['Jupiter']?.signName} L${evaluation.planetsD1['Jupiter']?.hLagna}`
  ];

  // [YOGAS & DOSHAS]
  const yd = evaluation.yogasAndDoshas;
  const yogaLines = [
    ...(yd?.rajaYogas || []).map(y => `- [RAJA YOGA] ${y.name} (${y.participants.join(' + ')}): ${y.condition}`),
    ...(yd?.generalYogas || []).map(y => `- [YOGA] ${y.name}: ${y.condition}`),
    ...(yd?.doshas || []).map(d => `- [DOSHA: ${d.status}] ${d.name}: ${(d.reasons || []).join('; ')}`)
  ];

  // [VIMSHOTTARI DASHA PROMISE — CAREER, EARNING PEAK, JOB CHANGE & WATCH-OUT WINDOWS]
  const isPiiStripped = Boolean(evaluation.profile.is_pii_stripped || String(personId).startsWith('NV1-'));
  const redactBirthBoundary = isPiiStripped && evaluation.profile.redact_birth_boundary !== false;

  const mdOverviewLines = dashaTree.map(md => {
    const mStart = redactBirthBoundary && md.index === 1 ? '[BIRTH_ORIGIN]' : md.startDate;
    return `MD#${md.index} ${md.cleanMdLord} (${mStart} to ${md.endDate})`;
  });

  const bestCareerWindows = lifetimeEval.rankedByCategory.career
    .slice(0, 10)
    .map(c => {
      const pdList = c.topPds.map(p => `${p.pdLord} (${p.startDate}..${p.endDate}, ${p.score}%)`).join(' ; ');
      return `- [${c.horizon.toUpperCase()}] ${c.mdLord} MD > ${c.adLord} AD (${c.startDate} to ${c.endDate}) | Career Score ${c.score}% | ${c.sambandhaLabel} | ${c.vargaNote} | Top PDs: ${pdList}`;
    });

  const bestEarningWindows = lifetimeEval.rankedByCategory.finance
    .slice(0, 10)
    .map(c => {
      const pdList = c.topPds.map(p => `${p.pdLord} (${p.startDate}..${p.endDate}, ${p.score}%)`).join(' ; ');
      return `- [${c.horizon.toUpperCase()}] ${c.mdLord} MD > ${c.adLord} AD (${c.startDate} to ${c.endDate}) | Finance/Earning Score ${c.score}% | ${c.sambandhaLabel} | ${c.vargaNote} | Top PDs: ${pdList}`;
    });

  const careerPdsByAdKey = new Map<string, string>();
  for (const c of lifetimeEval.rankedByCategory.career) {
    careerPdsByAdKey.set(
      `${c.mdIndex}-${c.adIndex}`,
      c.topPds.slice(0, 3).map(p => `${p.pdLord}(${p.startDate}..${p.endDate}:${p.score}%)`).join(', ')
    );
  }

  // Career-Change / Job-Switch Candidate Periods (MD/AD involving L10, L6, L3, L4, L8, L12, Rahu/Ketu, AmK, or dual-lordships)
  const careerSwitchLords = new Set<string>([tenthLord, sixthLord, eleventhLord, seventhLord, twelfthLord, 'Rahu', 'Ketu', amkPlanet]);
  const careerChangeCandidateLines = lifetimeEval.chronologicalAds
    .filter((c, idx, arr) => {
      const involvesSwitchLord = careerSwitchLords.has(c.mdLord) || careerSwitchLords.has(c.adLord);
      const isMdTransition = idx > 0 && arr[idx - 1].mdLord !== c.mdLord;
      const highDelta = idx > 0 && Math.abs(c.careerScore - arr[idx - 1].careerScore) >= 12;
      return involvesSwitchLord || isMdTransition || highDelta;
    })
    .map(c => {
      const reasons: string[] = [];
      if (c.mdLord === tenthLord || c.adLord === tenthLord) reasons.push(`10L ${tenthLord}(${tenthLordRuledHouses.map(h => `L${h}`).join('/')})`);
      if (c.mdLord === sixthLord || c.adLord === sixthLord) reasons.push(`6L ${sixthLord}`);
      if (c.mdLord === eleventhLord || c.adLord === eleventhLord) reasons.push(`11L ${eleventhLord}`);
      if (c.mdLord === twelfthLord || c.adLord === twelfthLord) reasons.push(`12L ${twelfthLord}`);
      if (c.mdLord === 'Rahu' || c.adLord === 'Rahu' || c.mdLord === 'Ketu' || c.adLord === 'Ketu') reasons.push('Nodal Pivot');
      if (c.mdLord === amkPlanet || c.adLord === amkPlanet) reasons.push(`AmK ${amkPlanet}`);
      const topCarPds = careerPdsByAdKey.get(`${c.mdIndex}-${c.adIndex}`) || '-';
      return `- [${c.horizon.toUpperCase()}] ${c.mdLord} > ${c.adLord} (${c.startDate}..${c.endDate}) | Switch Drivers: ${reasons.join(' + ') || 'Lordship Transition'} | Car:${c.careerScore}% Risk:${c.watchOutScore}% | ${c.sambandhaLabel} | Key PDs: ${topCarPds}`;
    });

  const watchOutCareerWindows = [...lifetimeEval.rankedByCategory.watchout]
    .sort((a, b) => b.score - a.score)
    .slice(0, 10)
    .map(c => {
      const riskPds = c.topPds
        .slice(0, 3)
        .map(p => `${p.pdLord} (${p.startDate}..${p.endDate}, Risk ${p.score}% — ${p.headline})`)
        .join(' ; ');
      return `- [${c.horizon.toUpperCase()}] ${c.mdLord} MD > ${c.adLord} AD (${c.startDate} to ${c.endDate}) | Risk ${c.score}% | Career ${c.aspectScores.career}% / Finance ${c.aspectScores.finance}% | ${c.sambandhaLabel} | ${c.rationale} | Watch PDs: ${riskPds || 'See AD'}`;
    });

  const chronologicalTimelineLines = lifetimeEval.chronologicalAds.map(c => {
    const topCarPds = careerPdsByAdKey.get(`${c.mdIndex}-${c.adIndex}`) || '-';
    const riskPds = (c.topWatchOutPds || []).map(p => `${p.pdLord}(${p.startDate}..${p.endDate}:Risk ${p.score}%)`).join(', ');
    return `- [${c.horizon.toUpperCase()}] ${c.mdLord} > ${c.adLord} (${c.startDate}..${c.endDate}) | Car:${c.careerScore}% Fin:${c.financeScore}% Risk:${c.watchOutScore}% | ${c.sambandhaLabel} | TopCarPDs:${topCarPds}${riskPds ? ` | WatchPDs:${riskPds}` : ''}`;
  });

  // KP Chart Model (Placidus Cusps + KP New Ayanamsa when TOB/place or kpSnapshot present)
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

  // Gochara Career-Move Triggers Block (Natal x Transit + Celestial Nakshatra/Retrograde)
  const gocharaCareerResult = buildGocharaCareerTriggersBlock({
    todayIso,
    lagnaIdx,
    moonIdx,
    evaluation,
    tenthLord,
    tenthLordRuledHouses,
    sixthLord,
    eleventhLord,
    secondLord,
    amkPlanet,
    kpModel
  });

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

  const blocks = [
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
      tag: '[DIVISIONAL CHARTS: D10, D2, D11, D4, D6, D30]',
      label: 'Career & Wealth Vargas',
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
      tag: '[CAREER SIGNIFICATORS, DUAL-LORDSHIPS & JAIMINI ANCHORS]',
      label: 'Complete Career Significators & Dual-Lordship Map',
      body: jaiminiAndSignificatorsLines.join('\n')
    },
    {
      tag: '[YOGAS & DOSHAS]',
      label: 'Natal Yogas & Doshas',
      body: yogaLines.length > 0 ? yogaLines.join('\n') : 'Standard planetary combinations evaluated directly from D1/D9/D10 above.'
    },
    {
      tag: '[VIMSHOTTARI DASHA PROMISE — CAREER, CAREER-CHANGE, EARNING PEAK & WATCH-OUT WINDOWS]',
      label: 'Vimshottari Career, Switch & Earning Timelines',
      body: [
        `Reference Date (Current Anchor): ${todayIso}`,
        `Full Mahadasha Timeline: ${mdOverviewLines.join(' | ')}`,
        '',
        'Top Career Advancement & Authority Windows (Ranked Across Life):',
        ...(bestCareerWindows.length > 0 ? bestCareerWindows : ['- Evaluate from MD > AD timeline.']),
        '',
        'Chronological Career-Change & Job-Switch Dasha Windows (MD > AD involving 10L / Dual-Lordship / 6L / 11L / 12L / Rahu-Ketu / AmK):',
        ...(careerChangeCandidateLines.length > 0 ? careerChangeCandidateLines : ['- Evaluate from chronological MD > AD timeline.']),
        '',
        'Top Earning & Wealth-Accumulation Windows (Ranked Across Life):',
        ...(bestEarningWindows.length > 0 ? bestEarningWindows : ['- Evaluate from MD > AD timeline.']),
        '',
        'Lowest-Scoring / Highest-Friction Watch-Out & Risk Periods:',
        ...(watchOutCareerWindows.length > 0 ? watchOutCareerWindows : ['- Evaluate 6/8 & 2/12 periods from timeline.']),
        '',
        'Complete Chronological MD > AD Career & Finance Sequence:',
        ...(chronologicalTimelineLines.length > 0 ? chronologicalTimelineLines : ['- See Mahadasha timeline above.'])
      ].join('\n')
    },
    {
      tag: '[GOCHARA TRANSIT TRIGGERS FOR CAREER MOVE (NATAL × TRANSIT)]',
      label: 'Gochara Indications & Natal × Transit Career-Move Trigger Points',
      body: gocharaCareerResult.blockBody
    }
  ];

  const cleanCustomQ = (customQuestion || '').trim();
  if (cleanCustomQ) {
    blocks.push({
      tag: '[USER CAREER QUESTION]',
      label: 'User Specific Career Question',
      body: cleanCustomQ
    });
  }

  const dualLordshipHighlight =
    tenthLordRuledHouses.length > 1
      ? `Notice explicitly that ${tenthLord} rules BOTH ${tenthLordRuledHouses.map(h => `${h}th house`).join(' AND ')} — explain how transits over natal ${tenthLord} and ${tenthLord}'s own Gochara trigger career moves across BOTH houses simultaneously!`
      : `Trace ${tenthLord} (L10) and its natal seat & Nakshatra in Gochara.`;

  const taskBlock = [
    `Task: Using the complete natal chart promise (D1, D9, D10, D2, D11, D4, D6, D30, SAV/BAV, Shadbala, Career Significators & Dual-Lordships, Jaimini AmK/AK/KK/AL/A10/A11, Yogas/Doshas), Vimshottari MD > AD > PD windows, AND the computed [GOCHARA TRANSIT TRIGGERS FOR CAREER MOVE] block (${todayIso} onward), deliver an authoritative Career, Career-Change & Gochara Intelligence reading answering EVERY item below:`,
    ...(cleanCustomQ
      ? [`0. PRIORITY — DIRECTLY ANSWER [USER CAREER QUESTION]: "${cleanCustomQ}" right at the very top with exact rules, MD > AD > PD dates, and Gochara dates before presenting the structured sections.`]
      : []),
    `1. Complete Career Significators & Dual-Lordship Architecture: Enumerate EVERY natal career significator (10th house/lord + all ruled houses like ${tenthLord} ruling ${tenthLordRuledHouses.map(h => `L${h}`).join(' & ')}, 6th house/lord, 11th house/lord, 2nd & 9th lords, Lagna lord, AmK, AK, D10 Lagna & D10 10th lord, A10/A11/AL, and natural karakas Saturn/Sun/Mercury/Jupiter). ${dualLordshipHighlight}`,
    `2. What kind of job / profession the native is built to serve (service vs authority vs entrepreneurship/consulting, exact domains, industries, and role archetypes).`,
    `3. Core professional capabilities, strengths, and how career reinforces wealth, stature, skills, and growth.`,
    `4. How earnings will come (salary, bonuses, equity, consulting, multi-stream, distant/foreign, assets) and the BEST PERIODS OF EARNING (exact MD > AD > PD windows).`,
    `5. Periods When Career Change / Job Switch Will Happen (Past, Active & Upcoming MD > AD > PD exact windows), classifying Promotion/Upgrade vs Company/Domain Switch vs Location Shift vs Forced Exit.`,
    `6. Celestial / Gochara Indications & Natal × Transit Triggering Points (${todayIso} → next 36 months): Split clearly into: (a) **If Unemployed / Seeking New Job:** Exact Gochara periods when a job placement & revenue surge manifests through relationship with ${tenthLord} (10th lord) and ${eleventhLord} (income lord) — e.g., when **Jupiter** transits career/income-lord Nakshatras or turns **Retrograde (Vakra)** in those Nakshatras/signs, providing job placement & earnings; (b) **If Already Employed (Career Switch):** Exact Gochara periods when **Saturn's sign/star/Vakra shifts** over natal career placements + Double Transit + ${tenthLord} transits trigger a job switch, role change, or employer move.`,
    `7. The network side of career (11th house/lord, A11, allies, mentors, institutional peers vs unreliable contacts).`,
    `8. Travel connected to the job (explicit verdict whether job-related travel/relocation is indicated or not) AND career side effects / trade-offs.`,
    `9. The single PEAK of career in life (exact MD > AD > PD window, title/ceiling, and astrological proof).`,
    `10. Watch-out periods in career AND the WORST POSSIBLE TIME in career (exact MD > AD > PD dates, risk drivers, and how to navigate them).`,
    `Rules: Cite the exact classical rule, natal chart placement, Dasha period, AND Gochara Nakshatra/Retrograde window used for EVERY claim. Mark EVERY claim explicitly as [Strong], [Medium], or [Weak]. Strictly use ONLY the supplied natal data, Vimshottari Dashas, and computed Gochara windows — never invent unprovided degrees or dates.`
  ].join('\n');

  const outputContractBlock = [
    'Respond in clean, publication-grade Markdown prose and pipe tables (NO JSON code fences, NO raw HTML tags like <br> or <b>). Leave blank lines around headings, lists, and tables.',
    'Address EVERY numbered section below in order, citing the exact Parashara/Jaimini/Gochara/Varga/SAV/Shadbala rule + chart placement and tagging `[Strong]`, `[Medium]`, or `[Weak]` on every claim:',
    '',
    ...(cleanCustomQ
      ? [
          '### 0. Direct Answer to Your Specific Career Question',
          `- Directly answer: "${cleanCustomQ}" with exact natal rules, MD > AD > PD dates, and Gochara dates.`,
          ''
        ]
      : []),
    '### 1. Complete Career Significators & Dual-Lordship Architecture',
    '- Enumerate every career significator cleanly: `L10` (`' +
      `${tenthSign} — ${tenthLord}` +
      '`, ruling houses `' +
      `${tenthLordRuledHouses.map(h => `${h}th`).join(' & ')}` +
      '`), `L6`, `L11`, `L2`, `L9`, `L1`, `M10`, `AmK` (`' +
      amkPlanet +
      '`), `AK`, `D10 Lagna & D10 10th Lord` (`' +
      d10TenthLord +
      '`), `AL/A10/A11`, and natural karakas (`Saturn`, `Sun`, `Mercury`, `Jupiter`).',
    `- Explain specifically how dual-lordship (for example, ${tenthLord} ruling ${tenthLordRuledHouses.map(h => `L${h}`).join(' & ')}) binds career moves directly to contracts/client partnerships/agreements or secondary house themes.`,
    '',
    '### 2. Recommended Job, Profession & Role Fit (What the Native Will Serve)',
    '- Synthesize D1, D10, `AmK`, `M10`, and key Nakshatras (`' +
      `${tenthLord} — ${tenthLordSummary?.nakshatra || '-'} P${tenthLordSummary?.pada || 1}` +
      '`, AmK `' +
      `${amkPlanet} — ${amkSummary?.nakshatra || '-'} P${amkSummary?.pada || 1}` +
      '`). List concrete domains and role archetypes.',
    '',
    '### 3. Core Capabilities, Strengths & Career Self-Reinforcement',
    '- Detail execution capabilities (`AK`, `AmK`, Lagna lord, Shadbala, Digbala, Vargottama) and house reinforcement across 10th/11th/2nd/9th/5th.',
    '',
    '### 4. How Earnings Will Come & Best Periods of Earning',
    '- Explain wealth mechanics (D2, D11, L2/L11, Dhana Yogas, SAV/BAV) and list the **Best Periods of Earning** chronologically with exact `MD > AD > PD` dates (`[Past | Active | Upcoming]` relative to `' + todayIso + '`).',
    '',
    '### 5. Periods When Career Change & Job Switches Will Happen',
    '- Chronologically detail **Career Change / Job Switch Periods** (`MD > AD > PD` exact dates across Past, Active, and Upcoming life), classifying each as `Promotion / Role Upgrade`, `Company / Domain Switch`, `Location / Relocation Shift`, or `Forced Restructuring / Exit`.',
    '',
    '### 6. Celestial / Gochara Timing: Unemployed Job-Placement vs. Career-Switch Triggers (' + todayIso + ' → +36 Months)',
    '- Present a crystal-clear **Celestial Career Timing Blueprint**:',
    `  1. **If Without a Job / Seeking Placement (10L ${tenthLord} × Jupiter Star & Retrograde Openings):** Specify exact date windows where **Jupiter** transits the Nakshatras or signs linked to Career Lord **${tenthLord}** / Income Lord **${eleventhLord}** or turns **Retrograde (\`Vakra\`)** in them, activating job placement and revenue flow.`,
    '  2. **If Currently Employed (Saturn Gochara Shifts & Career-Switch Locks):** Specify exact date windows where **Saturn\'s Gochara sign/Nakshatra/Vakra changes** strike the native\'s career placements (`10L`, `10th house`, `6th/11th`), locked with **Guru-Shani Double Transit** and transiting **`' + tenthLord + '`** to actually pull a job switch or promotion.',
    '  3. **Natal Sensitivity Anchor Map:** Clarify exact signs, houses, and Nakshatras that receive these transits (`' + tenthLord + '` in `' + (tenthLordSummary?.signName || '-') + '` / `' + (tenthLordSummary?.nakshatra || '-') + '`, `AmK`, `L6`, `L11`).',
    '',
    '### 7. Network Side of Career (Allies, Mentors & Ecosystem)',
    '- Analyze 11th house/lord, `A11`, 3rd/7th/9th houses, allies, institutional patrons, and unreliable network risks.',
    '',
    '### 8. Work-Related Travel / Relocation & Career Side Effects',
    '- Start with an explicit verdict: **Is Travel for Job Indicated? (`Yes — Regular/Occasional` / `Conditional — Dasha-Triggered` / `Low / Mostly Stationary`)**, then detail Career Side Effects (stress, sleep, domestic balance, workplace politics via D6/D30).',
    '',
    '### 9. Peak of Career (Highest Rise & Pinnacle Window)',
    '- Pinpoint the **single highest Career Peak** (`MD > AD > PD` exact dates), explaining what elevates status/authority (`AL`, `A10`, `D10`, Raja Yogas, Shadbala, SAV).',
    '',
    '### 10. Watch-Out Periods & Worst Possible Time in Career',
    '- List **Watch-Out Career Periods** (`MD > AD > PD`) and explicitly highlight the **Worst Possible Time for Career** (`MD > AD > PD` exact dates), root classical triggers, and defensive strategy.',
    '',
    '### 11. Career, Career-Change & Gochara Trigger Summary Tables',
    '- Output **Table 1 — Career Change, Earning Peak & Watch-Out Dasha Matrix**: `| Window (MD > AD > PD) | Horizon | Career Move / Impact | Travel & Network Effect | Risk / Side Effect | Rule Cited | Confidence |`',
    '- Output **Table 2 — Celestial Job-Placement & Career-Switch Transit Schedule (`' + todayIso + '` Onward)**: `| Transit Window | Celestial Driver (Jupiter Star/Vakra / Saturn Shift / ' + tenthLord + ') | Natal Relationship Triggered | Placement vs. Switch Impact | Active Dasha Lock | Confidence |`',
    '- Output **Table 3 — Career Significators & Promise Evidence Summary**: `| Significator / Area | Placement & Strength | Functional Role & Dual-Lordship | Confidence |`'
  ].join('\n');

  const parasharaFullBlocks = [
    ...blocks,
    {
      tag: '[TASK & RULES]',
      label: 'Task & Verification Rules',
      body: taskBlock
    },
    {
      tag: '[OUTPUT STRUCTURE]',
      label: 'Report Format Contract',
      body: outputContractBlock
    }
  ];

  // =========================================================================
  // KP SYSTEM (KRISHNAMURTI PADDHATI) ALTERNATE CAREER PROMPT BUILDER
  // Strict Pure KP: Placidus CSLs, 4-Step ABCD, Filtered Significators, RP/Horary, Chronological AD/PDs
  // ZERO Parashara/D10/Shadbala/SAV/Jaimini leakage
  // =========================================================================
  const kp10Csl = kpModel.cusps[9]?.subLord || 'Unknown';
  const kp6Csl = kpModel.cusps[5]?.subLord || 'Unknown';
  const kp11Csl = kpModel.cusps[10]?.subLord || 'Unknown';
  const kp2Csl = kpModel.cusps[1]?.subLord || 'Unknown';
  const kpPromiseHeadline = `10th CSL=${kp10Csl} (${kpModel.careerPromiseVerdict.rating}) · 6th CSL=${kp6Csl} · 11th CSL=${kp11Csl}`;

  const filteredCareerSigs = selectFilteredKpSignificators({
    kpModel,
    primaryHouses: [10, 6],
    supportiveHouses: [2, 11],
    dominantAdverseHouses: [5, 8, 12]
  });
  const filteredSwitchSigs = selectFilteredKpSignificators({
    kpModel,
    primaryHouses: [3, 9, 10],
    supportiveHouses: [5, 11, 12],
    dominantAdverseHouses: [8]
  });

  const kpChronoDba = buildKpChronologicalDbaSections({
    kpModel,
    lifetimeEval,
    dashaTree,
    todayIso,
    nearTermMonths: 24
  });

  const kpCelestial = buildCelestialCareerStarTransitLines({
    todayIso,
    lagnaIdx,
    moonIdx,
    evaluation,
    tenthLord,
    tenthLordRuledHouses,
    sixthLord,
    eleventhLord,
    secondLord,
    amkPlanet,
    kpModel
  });

  const primaryCareerSet = new Set([...filteredCareerSigs.primaryStrong, ...filteredSwitchSigs.primaryStrong]);
  const kpFilteredCareerStarLines = kpCelestial.careerStarLines.filter(line =>
    Array.from(primaryCareerSet).some(g => line.includes(`StarL: ${g}`))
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
      body: [
        formatKpModelBlocks(kpModel),
        '',
        'KP Calibrated Career & Switch Promise:',
        `- Career & Service [2, 6, 10, 11] vs [5, 8, 12]: ${kpModel.careerPromiseNote}`,
        `- Career Switch / Transfer [3, 5, 9, 10, 12]: ${kpModel.careerSwitchNote}`,
        `- Primary Strong Career [10, 6] Significators: ${filteredCareerSigs.primaryStrong.join(', ') || 'None'} | Secondary: ${filteredCareerSigs.secondaryAll.join(', ') || 'None'} | Excluded Risk-Heavy: ${filteredCareerSigs.excludedAsAdverse.join(', ') || 'None'}`,
        `- Primary Strong Switch/Transfer [3, 9, 10] Significators: ${filteredSwitchSigs.primaryStrong.join(', ') || 'None'}`,
        `- 2nd CSL (${kp2Csl}) Wealth Houses: [${kpModel.planets[kp2Csl]?.allSignifiedHouses.join(',') || '-'}]`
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
      tag: '[KP VIMSHOTTARI DBA TIMELINE — CURRENT/NEXT 24M PDs + COMPLETE CHRONOLOGICAL AD STREAM]',
      label: 'Chronological ADs & Active/Upcoming PDs',
      body: [
        `Reference Date (Current Anchor): ${todayIso}`,
        `Full Mahadasha Timeline: ${mdOverviewLines.join(' | ')}`,
        '',
        'ACTIVE & NEXT-24-MONTH CHRONOLOGICAL PRATYANTARAS (MD > AD > PD — DO NOT OMIT RUNNING OR NEXT CHRONOLOGICAL PDs):',
        ...(kpChronoDba.activeAndNearTermPdLines.length > 0
          ? kpChronoDba.activeAndNearTermPdLines
          : ['- Evaluate chronological ADs below.']),
        '',
        `COMPLETE CHRONOLOGICAL AD STREAM (${kpChronoDba.fullChronologicalAdLines.length} ADs — NOTHING SKIPPED; Match against Career [2,6,10,11], Switch [3,5,9,10,12] vs Strain [5,8,12]):`,
        ...kpChronoDba.fullChronologicalAdLines
      ].join('\n')
    },
    {
      tag: '[SELECTIVE KP TRANSIT CONFLUENCE (SIGN-STAR-SUB LOCKS — 36 MONTHS)]',
      label: 'Filtered KP Gochara Sign-Star-Sub Locks',
      body: [
        `Horizon: ${todayIso} to +36 months.`,
        '',
        'High-Confluence KP Career Transit Locks (Primary Sign+Star+Sub Agreement Only):',
        ...(kpCelestial.kpTransitAgreementLines.length > 0
          ? kpCelestial.kpTransitAgreementLines
          : ['- No strict Primary Sign+Star+Sub career lock in next 36M; judge primarily by DBA + Ruling Planets.']),
        '',
        'Filtered Jupiter/Saturn Star-Level Career Triggers:',
        ...(kpFilteredCareerStarLines.length > 0
          ? kpFilteredCareerStarLines.slice(0, 18)
          : ['- See strict KP locks above.'])
      ].join('\n')
    }
  ];

  if (cleanCustomQ) {
    kpBlocks.push({
      tag: '[USER CAREER QUESTION]',
      label: 'User Specific Career Question',
      body: cleanCustomQ
    });
  }

  const kpTaskBlock = [
    `Task (STRICT KRISHNAMURTI PADDHATI — KP SYSTEM ONLY): Using strictly KP Cuspal Sub-Lords (6th, 10th, 11th, 2nd, 3rd, 5th, 9th, 12th CSLs), 4-Step ABCD House Significations (S1 Star Lord Occupancy > S2 Planet Occupancy > S3 Star Lord Ownership > S4 Planet Ownership, prioritizing Untenanted Significators & Rahu/Ketu Node Agents), KP Ruling Planets (RP), Optional KP Horary #1..249, Vimshottari DBA (MD > AD > PD), and Filtered KP Transit Sign-Star-Sub Locks (${todayIso} → +36 months), deliver a pure KP Career Intelligence report covering:`,
    ...(cleanCustomQ
      ? [`0. PRIORITY — DIRECTLY ANSWER [USER CAREER QUESTION]: "${cleanCustomQ}" using KP CSL, DBA, RP/Horary, and Filtered Transit rules (split multi-topic questions into separate subheadings).`]
      : []),
    `1. KP Ephemeris Basis & Calibrated Career Promise (10th CSL=${kp10Csl}, 6th CSL=${kp6Csl}, 11th CSL=${kp11Csl}, 2nd CSL=${kp2Csl}): Service [6-10-11], Business/Partnership [7-10-11], or Independent Consultancy [2-6-10-11]. ZERO Parashara/Jaimini/D10 mixing.`,
    `2. Roles, Income Mechanics & Best Earning DBA Windows (MD > AD > PD): Active/upcoming chronological PDs first, omit childhood/2100s narrative filler.`,
    `3. Career Change & Job-Switch DBA Periods: Exact MD > AD > PD windows connecting [3, 5, 9, 10, 11, 12] (Upward Job Switch/Transfer) vs [5, 8, 12] (Job Loss/Break Risk).`,
    `4. Ruling Planets (RP), Horary (if supplied) & Filtered KP Transit Locks (${todayIso} → +36 months) for Unemployed Placement vs Employed Switch.`,
    `5. Networks ([11th CSL]), Work Travel ([3, 9, 12]), Career Peak & Watch-Out Corridors ([5, 8, 12]).`,
    `Rules: Follow [KP CONFIDENCE CALIBRATION & MISSING-DATA RULE] strictly. Mark every claim [Strong], [Mixed], or [Weak].`
  ].join('\n');

  const kpOutputContractBlock = [
    'Respond in clean, publication-grade Markdown prose and pipe tables (NO JSON code fences, NO raw HTML tags like <br> or <b>). Leave blank lines around headings, lists, and tables.',
    'Follow strictly pure KP (Krishnamurti Paddhati) methodology and address ALL sections below:',
    '',
    ...(cleanCustomQ
      ? [
          '### 0. KP Direct Answer to Your Specific Question',
          `- Answer "${cleanCustomQ}" directly up front with KP CSLs, DBA dates, Ruling Planets/Horary, and Filtered KP Transit locks.`,
          ''
        ]
      : []),
    '### 1. KP Ephemeris Basis, Missing-Data Check & Career Promise Verdict',
    '- State whether this uses **Placidus + KP New Ayanamsa** or **Equal-House Fallback (missing TOB/place)** and define `[Strong] / [Mixed] / [Weak]`.',
    `- Evaluate \`10th CSL (${kp10Csl})\`, \`6th CSL (${kp6Csl})\`, \`11th CSL (${kp11Csl})\`, and \`2nd CSL (${kp2Csl})\` via 4-Step ABCD, prioritizing Untenanted planets and Rahu/Ketu nodal agents.`,
    '',
    '### 2. Recommended Work Mode, Income Mechanics & Active/Upcoming Earning PDs',
    '- Distinguish salaried (`6-10-11`), client/business (`7-10-11`), or foreign (`9-12-11`), starting with active & next-24M chronological PDs.',
    '',
    '### 3. Career Change & Job Switches (Filtered Significators & DBA Windows)',
    '- List key adult/active/upcoming `MD > AD > PD` switch windows (`[3, 5, 9, 10, 11, 12]` vs `[5, 8, 12]`), avoiding irrelevant childhood or 2100s timelines.',
    '',
    '### 4. Ruling Planets (RP), Optional Horary & Filtered KP Transit Locks (' + todayIso + ' → +36 Months)',
    '- Use Ruling Planets' +
      (horaryResult ? ` + Horary #${horaryResult.horaryNumber}` : '') +
      ' and **Filtered KP Career Transit Locks** to distinguish job placement vs employed switch windows.',
    '',
    '### 5. Network Ecosystem, Work Travel Verdict, Career Peak & Watch-Out Corridors (KP)',
    '- Judge 11th CSL networks, `3-9-12` work travel, Career Peak DBA, and Worst Watch-Out DBA (`[5, 8, 12]`).',
    '',
    '### 6. KP Career Evidence & Timing Tables',
    '- **Table 1 — KP Cuspal Sub-Lord Matrix**: `| Cusp | Sign/Star/Sub-Lord | Strong (S1/S2/Unten) | All Signified Houses | Verdict ([Strong]/[Mixed]/[Weak]) |`',
    '- **Table 2 — KP Active & Upcoming DBA Career Schedule**: `| DBA Window (MD > AD > PD) | Houses Signified | Impact (Switch / Peak / Watch-Out) | Confidence |`',
    '- **Table 3 — Filtered KP Career Transit Locks**: `| Transit Window | Graha & Motion | SignL / StarL / SubL Lock | Placement vs. Switch Effect | Confidence |`'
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
        'Role: Strict Krishnamurti Paddhati (KP System) Career, Horary & Event-Timing Astrologer.',
        'Strict KP Discipline:',
        '1. Use PURE KP rules ONLY: Placidus Cuspal Sub-Lords, KP New Ayanamsa, 4-Step ABCD Significations (S1..S4), Untenanted priority, Rahu/Ketu nodal agents, Ruling Planets (RP), Optional KP Horary (1-249), DBA (MD > AD > PD), and Filtered KP Transit Locks. ZERO Parashara/Jaimini/D10/Shadbala/SAV mixing.',
        '2. Follow exact confidence calibration ([Strong]/[Mixed]/[Weak]) and the Missing-Data Rule (flag Equal-House fallback if TOB/place missing).',
        '3. Route multi-topic questions by their exact KP Bhavas without repeating prior reports.'
      ].join('\n')
    : [
        'Role: Classical Parashara, Jaimini & Gochara Vedic Career Strategist.',
        'Strict Accuracy & Epistemic Discipline:',
        '1. Ground EVERY claim strictly in the provided natal chart dump (D1, D9, D10, D2, D11, D4, D6, D30, SAV, BAV, Shadbala, Career Significators/Dual-Lordships, Jaimini, Yogas/Doshas), Vimshottari Dashas, and computed [GOCHARA TRANSIT TRIGGERS FOR CAREER MOVE]. Do not fabricate planetary positions or unprovided dates.',
        '2. Cite the exact classical rule AND exact natal/Gochara placement behind every claim.',
        '3. Mark EVERY claim explicitly as [Strong], [Medium], or [Weak].',
        '4. Explicitly answer BOTH Unemployed Job-Placement Gochara windows (e.g., Jupiter in 10L/11L Star & Retrograde giving placement/revenue) AND Employed Career-Switch windows (Saturn Gochara shifts + 10L triggers).'
      ].join('\n');

  const promptResult: NatalDashaPromptResult = {
    prompt,
    systemInstruction,
    scope: 'general_lifetime',
    scopeLabel: isKp
      ? 'Strict KP System Career Intelligence (Placidus/RP/Horary, Filtered Significators & DBA)'
      : 'Parashara & Jaimini Career Intelligence (D1..D30, Significators, Switch Periods & Celestial Gochara)',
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
      tenthSign,
      tenthLord,
      tenthLordRuledHouses,
      tenthLordSummary,
      sixthLord,
      sixthLordRuledHouses,
      eleventhSign,
      eleventhLord,
      eleventhLordRuledHouses,
      eleventhLordSummary,
      secondSign,
      secondLord,
      secondLordSummary,
      amkPlanet,
      amkSummary,
      a10Sign: a10Arudha?.signName || 'Unavailable',
      a10HouseL: a10Arudha?.hL ?? 0,
      a11Sign: a11Arudha?.signName || 'Unavailable',
      a11HouseL: a11Arudha?.hL ?? 0,
      d10LagnaSign: d10Varga?.lagnaSign || 'N/A',
      d10TenthLord,
      vargottamaPlanets,
      careerSignificatorsLine,
      upcomingGocharaHeadline: gocharaCareerResult.headline,
      kp10Csl,
      kp6Csl,
      kp11Csl,
      kpPromiseHeadline,
      rulingPlanetsSummary: rulingPlanets.summaryLine,
      birthLine,
      missingBirthFields
    },
    promptResult
  };
}

export async function runCareerIntelligenceAnalysis(params: {
  providerId: CareerProviderId;
  context: CareerIntelligenceComputedContext;
  abortSignal?: AbortSignal;
}): Promise<StoredCareerIntelligenceReport> {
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

export function buildCareerFollowUpPrompt(params: {
  providerId: CareerProviderId;
  context: CareerIntelligenceComputedContext;
  priorReport: StoredCareerIntelligenceReport;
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
    `[PRIOR ${systemLabel} CAREER REPORT — DO NOT REPEAT VERBATIM (${providerLabel.toUpperCase()})]\n${(priorReport.answerMarkdown || '').trim()}`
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
          `Career Q${idx + 1}: ${turn.question.trim()}\nCareer A${idx + 1}:\n${turn.answerMarkdown.trim()}`
      )
      .join('\n\n---\n\n');
    extraBlocks.push(`[PRIOR CAREER FOLLOW-UP QUESTIONS]\n${historyBody}`);
  }

  const followUpOutputStructure =
    context.systemId === 'kp_system'
      ? [
          'Respond in clean, publication-grade Markdown prose and pipe tables (NO JSON fences, NO raw HTML tags like <br> or <b>). Cite exact KP Cuspal Sub-Lords, 4-Step ABCD Significators, DBA (MD > AD > PD) dates, KP Ruling Planets, Horary # (if present), and Filtered KP Transit Locks; tag claims `[Strong]`, `[Mixed]`, or `[Weak]`. ZERO Parashara/D10/Jaimini rules.',
          getKpFollowUpDomainRoutingRules(),
          '### 1. Direct Answer to Each Question (Separate Subsection per Topic, [Strong]/[Mixed]/[Weak])',
          '- Answer `[KP FOLLOW-UP QUESTION]` directly upfront without repeating prior reports.',
          '### 2. KP Cuspal Sub-Lords, 4-Step ABCD & Active DBA / RP / Horary Proof',
          '- Cite exact signified houses, Untenanted strong significators, Rahu/Ketu nodal agents, and active/upcoming `MD > AD > PD` dates.',
          '### 3. Filtered KP Transit Confluence & Action Plan'
        ].join('\n')
      : [
          'Respond in clean, publication-grade Markdown prose and pipe tables (NO JSON fences, NO raw HTML tags like <br> or <b>). Cite exact classical rules, natal chart placements, Dasha MD > AD > PD windows, and Gochara windows from the data above; tag claims `[Strong]`, `[Medium]`, or `[Weak]`.',
          `The user is asking a targeted Career follow-up question building on the [GENERATED PARASHARA & JAIMINI CAREER REPORT — ${providerLabel.toUpperCase()}] above.`,
          '### 1. Direct Answer to Career Question',
          '- Answer the specific `[CAREER FOLLOW-UP QUESTION]` directly and practically upfront with exact date windows, career roles/decisions, or triggering points.',
          '### 2. Career Significators, Dual-Lordships & Dasha Mechanics',
          '- Cite all relevant natal career significators (`10th house/lord`, any dual-lordship such as `7th+10th` or `6th+11th`, `6th/11th/2nd/9th`, `AmK`, `D10`, `A10/A11`, Shadbala/SAV) and exact `MD > AD > PD` dates.',
          '### 3. Celestial Gochara (Unemployed Placement vs. Employed Career Switch) & Action Plan',
          '- Explicitly distinguish Jupiter transiting 10L/11L Nakshatra / Retrograde (placement & revenue if without job) vs Saturn Gochara shifts & Guru-Shani Double Transit (job change / career switch) from `[GOCHARA TRANSIT TRIGGERS FOR CAREER MOVE]` above.'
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

export async function runCareerFollowUpQuestion(params: {
  providerId: CareerProviderId;
  context: CareerIntelligenceComputedContext;
  priorReport: StoredCareerIntelligenceReport;
  followUpQuestion: string;
  abortSignal?: AbortSignal;
}): Promise<{
  success: boolean;
  cancelled?: boolean;
  error?: string;
  turn?: CareerFollowUpTurn;
  promptSent: string;
  systemInstruction: string;
}> {
  const cleanQuestion = params.followUpQuestion.trim();
  const { prompt, systemInstruction } = buildCareerFollowUpPrompt({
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
      error: res.error || 'Career follow-up synthesis failed.',
      promptSent: prompt,
      systemInstruction
    };
  }

  const turn: CareerFollowUpTurn = {
    id: `carq-${Date.now()}-${params.providerId}-${Math.random().toString(36).slice(2, 6)}`,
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
