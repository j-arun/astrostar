import { DashaIntervalItem } from '../data/apiService';
import { NatalPlacement, PersonMaster } from '../data/horoscopeData';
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

export type CareerProviderId = 'gemini_pro' | 'claude_fable';

export interface StoredCareerIntelligenceReport extends NatalDashaAiSynthesisResult {
  savedAt?: string;
  promptUsed?: string;
  systemInstructionUsed?: string;
}

export type CareerReportsByProvider = Partial<
  Record<CareerProviderId, StoredCareerIntelligenceReport>
>;

export interface CareerBirthOverrideInput {
  date?: string;
  time?: string;
  place?: string;
  ayanamsa?: string;
}

export interface CareerKeyAnchors {
  tenthSign: string;
  tenthLord: string;
  tenthLordSummary: PlanetD1Summary | undefined;
  eleventhSign: string;
  eleventhLord: string;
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
  vargottamaPlanets: string[];
  birthLine: string;
  missingBirthFields: string[];
}

export interface CareerIntelligenceComputedContext {
  personId: string;
  profile: NatalPersonProfileInput;
  placements: NatalPlacement[];
  dashaTree: NatalMdOption[];
  evaluation: NatalDashaPromiseEvaluation;
  lifetimeEval: LifetimeNatalEvaluation;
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
    all[personId] = reports;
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
      const merged: CareerReportsByProvider = { ...cached, ...serverReports };
      if (Object.keys(merged).length > 0) {
        writeCachedCareerEntry(personId, merged);
      }
      return merged;
    }
  } catch {
    // Graceful local cache fallback
  }
  return cached;
}

export async function saveProfileCareerReport(
  personId: string,
  providerId: CareerProviderId,
  report: StoredCareerIntelligenceReport
): Promise<CareerReportsByProvider> {
  const cached = loadCachedCareerReportsMap()[personId] || {};
  const enrichedReport: StoredCareerIntelligenceReport = {
    ...report,
    savedAt: report.savedAt || new Date().toISOString()
  };
  const optimistic: CareerReportsByProvider = {
    ...cached,
    [providerId]: enrichedReport
  };
  writeCachedCareerEntry(personId, optimistic);

  try {
    const res = await fetch('/api/career-intelligence', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        person_id: personId,
        provider_id: providerId,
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

export function buildCareerIntelligenceContext(params: {
  personId: string;
  profile: Partial<PersonMaster> & { person_id: string };
  placements: NatalPlacement[];
  apiIntervals?: DashaIntervalItem[];
  enrichment?: NatalV1EnrichmentInput;
  birthOverride?: CareerBirthOverrideInput;
}): CareerIntelligenceComputedContext {
  const { personId, profile, placements, apiIntervals, enrichment, birthOverride } = params;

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

  // [JAIMINI] & Key Career / Network / Wealth Anchors
  const signAtHouse = (hNum: number) => ((lagnaIdx + hNum - 2) % 12) + 1;
  const tenthSignIdx = signAtHouse(10);
  const tenthSign = SIGN_NAMES_EN[tenthSignIdx - 1];
  const tenthLord = SIGN_PRIMARY_LORD[tenthSignIdx];
  const tenthLordSummary = evaluation.planetsD1[tenthLord];

  const eleventhSignIdx = signAtHouse(11);
  const eleventhSign = SIGN_NAMES_EN[eleventhSignIdx - 1];
  const eleventhLord = SIGN_PRIMARY_LORD[eleventhSignIdx];
  const eleventhLordSummary = evaluation.planetsD1[eleventhLord];

  const secondSignIdx = signAtHouse(2);
  const secondSign = SIGN_NAMES_EN[secondSignIdx - 1];
  const secondLord = SIGN_PRIMARY_LORD[secondSignIdx];
  const secondLordSummary = evaluation.planetsD1[secondLord];

  const sixthSignIdx = signAtHouse(6);
  const sixthLord = SIGN_PRIMARY_LORD[sixthSignIdx];
  const ninthSignIdx = signAtHouse(9);
  const ninthLord = SIGN_PRIMARY_LORD[ninthSignIdx];
  const twelfthSignIdx = signAtHouse(12);
  const twelfthLord = SIGN_PRIMARY_LORD[twelfthSignIdx];

  const amkEntry = evaluation.jaiminiKarakas.find(k => k.rank === 'AmK');
  const amkPlanet = amkEntry?.planet || 'Unknown';
  const amkSummary = evaluation.planetsD1[amkPlanet];
  const akEntry = evaluation.jaiminiKarakas.find(k => k.rank === 'AK');

  const a10Arudha = evaluation.arudhas.find(a => a.label.startsWith('A10'));
  const a11Arudha = evaluation.arudhas.find(a => a.label.startsWith('A11'));
  const alArudha = evaluation.arudhas.find(a => a.label.startsWith('AL'));
  const d10Varga = evaluation.vargas['D10'];

  const jaiminiLines = [
    `7-Karaka: ${evaluation.jaiminiKarakas.map(k => `${k.rank}:${k.planet}(${k.degStr} L${k.hL}/M${k.hM})`).join(' | ')}`,
    `${evaluation.karakamsa ? `KK:${evaluation.karakamsa.signName}(D1 L${evaluation.karakamsa.hL}/M${evaluation.karakamsa.hM}, D9 H${evaluation.karakamsa.hD9})` : 'KK:N/A'} | ${evaluation.arudhas.map(a => `${a.label}:${a.signName}(L${a.hL}/M${a.hM})`).join(', ')}`,
    '',
    'Key Career, Earning, Network & Travel Anchors:',
    `- 10th House (Karma/Vocation): ${tenthSign} (L10) | ${formatPlanetAnchor('10th Lord', tenthLordSummary)}`,
    `- Amatyakaraka (AmK / Career Driver): ${formatPlanetAnchor('AmK Planet', amkSummary)}`,
    `- Atmakaraka (AK / Core Capability & Purpose): ${formatPlanetAnchor('AK Planet', akEntry ? evaluation.planetsD1[akEntry.planet] : undefined)}`,
    `- 11th House (Gains & Networks): ${eleventhSign} (L11) | ${formatPlanetAnchor('11th Lord', eleventhLordSummary)}`,
    `- 2nd House (Wealth & Earned Assets): ${secondSign} (L2) | ${formatPlanetAnchor('2nd Lord', secondLordSummary)}`,
    `- 6th House (Service & Daily Grit): ${SIGN_NAMES_EN[sixthSignIdx - 1]} (L6) | ${formatPlanetAnchor('6th Lord', evaluation.planetsD1[sixthLord])}`,
    `- 9th & 12th Houses (Dharma / Foreign / Travel): ${formatPlanetAnchor('9th Lord', evaluation.planetsD1[ninthLord])} || ${formatPlanetAnchor('12th Lord', evaluation.planetsD1[twelfthLord])}`,
    `- D10 Lagna: ${d10Varga ? `${d10Varga.lagnaSign} ${d10Varga.lagnaDeg}` : 'N/A'} | Arudhas: AL=${alArudha?.signName || 'N/A'}(L${alArudha?.hL ?? '?'}), A10=${a10Arudha?.signName || 'N/A'}(L${a10Arudha?.hL ?? '?'}), A11=${a11Arudha?.signName || 'N/A'}(L${a11Arudha?.hL ?? '?'})`
  ];

  // [YOGAS & DOSHAS]
  const yd = evaluation.yogasAndDoshas;
  const yogaLines = [
    ...(yd?.rajaYogas || []).map(y => `- [RAJA YOGA] ${y.name} (${y.participants.join(' + ')}): ${y.condition}`),
    ...(yd?.generalYogas || []).map(y => `- [YOGA] ${y.name}: ${y.condition}`),
    ...(yd?.doshas || []).map(d => `- [DOSHA: ${d.status}] ${d.name}: ${(d.reasons || []).join('; ')}`)
  ];

  // [VIMSHOTTARI DASHA PROMISE — CAREER, EARNING PEAK & WATCH-OUT WINDOWS]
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
      tag: '[JAIMINI]',
      label: 'Jaimini Karakas & Career Arudhas',
      body: jaiminiLines.join('\n')
    },
    {
      tag: '[YOGAS & DOSHAS]',
      label: 'Natal Yogas & Doshas',
      body: yogaLines.length > 0 ? yogaLines.join('\n') : 'Standard planetary combinations evaluated directly from D1/D9/D10 above.'
    },
    {
      tag: '[VIMSHOTTARI DASHA PROMISE — CAREER, EARNING PEAK & WATCH-OUT WINDOWS]',
      label: 'Vimshottari Career & Earning Timelines',
      body: [
        `Reference Date (Current Anchor): ${todayIso}`,
        `Full Mahadasha Timeline: ${mdOverviewLines.join(' | ')}`,
        '',
        'Top Career Advancement & Authority Windows (Ranked Across Life):',
        ...(bestCareerWindows.length > 0 ? bestCareerWindows : ['- Evaluate from MD > AD timeline.']),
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
    }
  ];

  const taskBlock = [
    `Task: Using strictly the natal chart promise (D1, D9, D10, D2, D11, D4, D6, D30, SAV/BAV, Shadbala, Jaimini AmK/AK/KK/AL/A10/A11, Yogas/Doshas, and Vimshottari MD > AD > PD timelines), deliver a complete Career, Earning & Network Intelligence reading answering EVERY question below:`,
    `1. What kind of job / profession the native is built to serve (service vs authority vs entrepreneurship/consulting, exact domains, industries, and role archetypes).`,
    `2. Core professional capabilities, strengths, and how the career reinforces wealth, stature, skills, and growth.`,
    `3. How earnings will come (salary, bonuses, equity, consulting, multi-stream, distant/foreign, assets) and the BEST PERIODS OF EARNING (exact MD > AD > PD windows).`,
    `4. The network side of career (11th house/lord, A11, allies, mentors, institutional peers vs unreliable contacts).`,
    `5. Travel connected to the job (explicit verdict whether job-related travel/relocation is indicated or not) AND career side effects / trade-offs (stress, health, burnout, family balance, workplace friction).`,
    `6. The single PEAK of career in life (exact MD > AD > PD window, title/ceiling, and astrological proof).`,
    `7. Watch-out periods in career AND the WORST POSSIBLE TIME in career (exact MD > AD > PD dates, risk drivers, and how to navigate them).`,
    `Rules: Cite the exact classical rule and chart placement used for EVERY claim. Mark EVERY claim explicitly as [Strong], [Medium], or [Weak]. Zero external transits; evaluate strictly natal promise & Dasha-Bhukti delivery.`
  ].join('\n');

  const outputContractBlock = [
    'Respond in clean, publication-grade Markdown prose and pipe tables (NO JSON code fences, NO raw HTML tags like <br> or <b>). Leave blank lines around headings, lists, and tables.',
    'Address EVERY numbered section below in order, citing the exact Parashara/Jaimini/Varga/SAV/Shadbala rule + chart placement and tagging `[Strong]`, `[Medium]`, or `[Weak]` on every claim:',
    '',
    '### 1. Recommended Job, Profession & Role Fit (What the Native Will Serve)',
    '- Synthesize 10th house/lord (D1 & D10), Amatyakaraka (`AmK`), 10th from Moon & Karakamsa, Saturn/Mercury/Sun/Mars/Jupiter links, and Nakshatras (`' +
      `${tenthLord} — ${tenthLordSummary?.nakshatra || '-'} P${tenthLordSummary?.pada || 1}` +
      '`, AmK `' +
      `${amkPlanet} — ${amkSummary?.nakshatra || '-'} P${amkSummary?.pada || 1}` +
      '`).',
    '- State clearly whether salaried institutional service, technical/analytical specialist leadership, advisory/mentoring, or independent enterprise fits best, and list top concrete career domains/roles.',
    '',
    '### 2. Core Capabilities, Strengths & Career Self-Reinforcement',
    '- Detail innate execution capabilities (`AK`, `AmK`, Lagna lord, Shadbala strengths/Digbala, Vargottama) and explain how the 10th, 11th, 2nd, 9th, and 5th houses reinforce one another.',
    '',
    '### 3. How Earnings Will Come & Best Periods of Earning',
    '- Explain the native\'s wealth mechanics (D2 Hora, D11, 2nd & 11th houses/lords, Dhana Yogas, SAV/BAV of L2 & L11 — e.g., primary salary vs variable/commission, secondary income, asset/property gains, foreign currency).',
    '- List the **Best Periods of Earning** chronologically with exact `MD > AD > PD` dates (`[Past | Active | Upcoming]` relative to `' + todayIso + '`), why money flows then, and confidence ratings.',
    '',
    '### 4. Network Side of Career (Allies, Mentors & Ecosystem)',
    '- Analyze 11th house/lord, `A11` (Labhapada), 3rd/7th/9th houses, and Jupiter/Mercury/Rahu influence on professional networks, peer leverage, institutional patrons, and where caution is needed in alliances.',
    '',
    '### 5. Work-Related Travel / Relocation & Career Side Effects',
    '- Start with an explicit verdict: **Is Travel for Job Indicated? (`Yes — Regular/Occasional` / `Conditional — Dasha-Triggered` / `Low / Mostly Stationary`)**, distinguishing short trips (`3rd`), client/partnership travel (`7th`), long-distance/international (`9th/12th`), and relocation (`4th/D4`).',
    '- Detail **Career Side Effects & Trade-offs**: health/sleep/nervous strain, domestic-life balance, boss/authority clashes, workplace politics, or hidden rivals (`D6`, `D30`, 6th/8th/12th links).',
    '',
    '### 6. Peak of Career (Highest Rise & Pinnacle Window)',
    '- Pinpoint the **single highest Career Peak** (`MD > AD > PD` exact dates), explaining what elevates status/authority (`AL`, `A10`, `D10`, Raja Yogas, Shadbala, SAV) and what the native achieves at that peak.',
    '',
    '### 7. Watch-Out Periods & Worst Possible Time in Career',
    '- Chronologically list **Watch-Out Career Periods** (`MD > AD > PD` dates) where workplace politics, stagnation, restructuring, authority friction, or income dips occur.',
    '- Explicitly highlight the **Worst Possible Time for Career** (`MD > AD > PD` exact dates), explain the exact classical trigger (e.g., 6/8 Shadashtaka or 2/12 Dwirdwadasha Sambandha, debilitated/low-Shadbala/low-SAV lord, D6/D10/D30 affliction), and provide concrete defensive strategy.',
    '',
    '### 8. Career Timelines & Evidence Summary Tables',
    '- Output **Table 1 — Career, Earning & Watch-Out Timeline Matrix**: `| Window (MD > AD > PD) | Horizon | Impact (Earning / Peak / Watch-Out) | Travel & Network Effect | Risk / Side Effect | Rule Cited | Confidence |`',
    '- Output **Table 2 — Career Promise Evidence Summary**: `| Area | Key Insight | Rule & Chart Citation | Confidence |`'
  ].join('\n');

  const fullBlocks = [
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

  const prompt = fullBlocks.map(b => `${b.tag}\n${b.body}`).join('\n\n');

  const systemInstruction = [
    'Role: Classical Parashara & Jaimini Vedic Career, Artha & Dasha Strategist.',
    'Strict Accuracy & Epistemic Discipline:',
    '1. Ground EVERY claim strictly in the provided natal chart dump (D1, D9, D10, D2, D11, D4, D6, D30, Vargottama, SAV, BAV, Shadbala, Jaimini, Yogas/Doshas, and Vimshottari Dashas). Do not fabricate planetary positions or unprovided data.',
    '2. Cite the exact classical rule AND exact chart placement behind every claim.',
    '3. Mark EVERY claim explicitly as [Strong], [Medium], or [Weak].',
    '4. Answer all 7 areas thoroughly: best job/role fit, capabilities & reinforcement, how earnings come + best earning periods, network side, travel-to-job verdict + career side effects, single career peak, and watch-out periods + worst possible career time.'
  ].join('\n');

  const promptResult: NatalDashaPromptResult = {
    prompt,
    systemInstruction,
    scope: 'general_lifetime',
    scopeLabel: 'Career, Earning Peak & Network Intelligence (D1, D9, D10, D2, D11, D4, D6, D30, SAV/BAV, Shadbala, Jaimini)',
    sectionSummary: fullBlocks.map(b => ({
      tag: b.tag,
      label: b.label,
      lines: b.body.split('\n').length
    })),
    charCount: prompt.length,
    approxTokens: Math.round(prompt.length / 4),
    zeroTransitsVerified: true
  };

  return {
    personId,
    profile: profile as NatalPersonProfileInput,
    placements,
    dashaTree,
    evaluation,
    lifetimeEval,
    anchors: {
      tenthSign,
      tenthLord,
      tenthLordSummary,
      eleventhSign,
      eleventhLord,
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
      vargottamaPlanets,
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
