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

export type RomanceCompatibilityProviderId = 'gemini_pro' | 'claude_fable';

export interface StoredRomanceCompatibilityReport extends NatalDashaAiSynthesisResult {
  savedAt?: string;
  promptUsed?: string;
  systemInstructionUsed?: string;
}

export type RomanceReportsByProvider = Partial<
  Record<RomanceCompatibilityProviderId, StoredRomanceCompatibilityReport>
>;

export interface RomanceBirthOverrideInput {
  date?: string;
  time?: string;
  place?: string;
  ayanamsa?: string;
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
  birthLine: string;
  missingBirthFields: string[];
}

export interface RomanceCompatibilityComputedContext {
  personId: string;
  profile: NatalPersonProfileInput;
  placements: NatalPlacement[];
  dashaTree: NatalMdOption[];
  evaluation: NatalDashaPromiseEvaluation;
  lifetimeEval: LifetimeNatalEvaluation;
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
    all[personId] = reports;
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
      const merged: RomanceReportsByProvider = { ...cached, ...serverReports };
      if (Object.keys(merged).length > 0) {
        writeCachedRomanceEntry(personId, merged);
      }
      return merged;
    }
  } catch {
    // Graceful local cache fallback
  }
  return cached;
}

export async function saveProfileRomanceReport(
  personId: string,
  providerId: RomanceCompatibilityProviderId,
  report: StoredRomanceCompatibilityReport
): Promise<RomanceReportsByProvider> {
  const cached = loadCachedRomanceReportsMap()[personId] || {};
  const enrichedReport: StoredRomanceCompatibilityReport = {
    ...report,
    savedAt: report.savedAt || new Date().toISOString()
  };
  const optimistic: RomanceReportsByProvider = {
    ...cached,
    [providerId]: enrichedReport
  };
  writeCachedRomanceEntry(personId, optimistic);

  try {
    const res = await fetch('/api/romance-compatibility', {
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
}): RomanceCompatibilityComputedContext {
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

  // [JAIMINI] & Key Romance Anchors (7th lord, DK, UL lord)
  const seventhSignIdx = ((lagnaIdx + 7 - 2) % 12) + 1;
  const seventhSign = SIGN_NAMES_EN[seventhSignIdx - 1];
  const seventhLord = SIGN_PRIMARY_LORD[seventhSignIdx];
  const seventhLordSummary = evaluation.planetsD1[seventhLord];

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

  // [VIMSHOTTARI DASHA SUPPORT — FOR BEST 3-YEAR WINDOW]
  const isPiiStripped = Boolean(evaluation.profile.is_pii_stripped || String(personId).startsWith('NV1-'));
  const redactBirthBoundary = isPiiStripped && evaluation.profile.redact_birth_boundary !== false;

  const mdOverviewLines = dashaTree.map(md => {
    const mStart = redactBirthBoundary && md.index === 1 ? '[BIRTH_ORIGIN]' : md.startDate;
    return `MD#${md.index} ${md.cleanMdLord} (${mStart} to ${md.endDate})`;
  });

  // Key relationship-trigger lords across the native's chart (7th lord, DK, UL lord, Venus, Jupiter, Moon, Nodes, plus L5/L7/L11 lords)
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

  // Birth metadata line built strictly from whatever profile details exist (+ optional session override)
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
    }
  ];

  const taskBlock = [
    `Task: Describe my likely partner profile: direction/region of origin (including possible Indian states and regions as probabilistic suggestions), appearance, temperament, cultural background, possible name syllables (from 7th lord, DK, UL lord), how we meet, ALL predicted life time-periods/timelines when I could meet her (exact MD > AD > PD windows), and the best 3-year window with dasha support.`,
    `Longevity Mandate (MANDATORY FOR EVERY PREDICTION): For EACH AND EVERY predicted meeting timeline and relationship connection across life, explicitly state: (a) when that meeting window occurs, (b) how long that connection is likely to go/last, and (c) whether it will be a Long-Term (enduring/permanent) or Short-Term (transitional/temporary) connection, citing exact planetary/Dasha longevity factors.`,
    `Rules: Cite the rule used for each claim. Mark each as strong, medium or weak. Don't state a name, age or place as fact.`
  ].join('\n');

  const outputContractBlock = [
    'Respond in clean, publication-grade Markdown prose and pipe tables (NO JSON code fences, NO raw HTML tags like <br> or <b>). Leave blank lines around headings, lists, and tables.',
    'Address EVERY item in the Task in order, strictly obeying the Rules for EVERY claim (exact classical Parashara/Jaimini/Varga/Ashtakavarga/Shadbala rule cited + confidence badge `[Strong]` / `[Medium]` / `[Weak]` + never stating a specific personal name, exact age, or specific city/place as guaranteed fact):',
    '',
    '### 1. Direction / Region of Origin & Possible Indian States / Regions',
    '- Evaluate directions & geographical/distance cues via 7th house sign direction, 7th lord D1 & D9 sign/Navamsa displacement, UL (A12) & UL lord placement (movable/fixed/dual, 9th/12th/foreign connections, D9, SAV).',
    '- Translate those directional vectors (East/South-East/South/South-West/West/North-West/North/North-East), distance/displacement cues (homeland vs neighboring vs distant), and sign element/terrain traits into **possible Indian states and cultural/geographic regions** as ranked probabilistic suggestions (for example, Southern/Deccan/Western/Coastal/Northern/Eastern belts relative to the native\'s birth region if disclosed, or pan-Indian cardinal regions when birth place is redacted). Frame all states/regions strictly as probabilistic candidates — never state a specific city or birthplace as fact.',
    '- Cite exact rule & data for each sub-claim and tag `[Strong]`, `[Medium]`, or `[Weak]`.',
    '',
    '### 2. Physical Appearance & Demeanour',
    '- Synthesize 7th house occupants/aspects, 7th lord (D1 & D9), Venus, DK, UL & UL lord, plus Shadbala & Vargottama reinforcement (stature, build tendencies, facial/expression traits, poise).',
    '- Cite exact rule & tag `[Strong]`, `[Medium]`, or `[Weak]`.',
    '',
    '### 3. Temperament & Emotional Style',
    '- Synthesize 7th lord nature/dignity, DK element & dignity, Moon/Venus harmony, D9 Navamsha condition, and D30 Trimsamsa temperament/shadow checks (what stabilizes or challenges harmony).',
    '- Cite exact rule & tag `[Strong]`, `[Medium]`, or `[Weak]`.',
    '',
    '### 4. Cultural, Family & Educational Background',
    '- Synthesize 9th house/lord links to 7th/UL, UL sign/lord & D1/D9/D7/D2 status (traditional vs cosmopolitan/cross-cultural, scholarly/professional/mercantile milieu, family values, financial/resource style via D2 & SAV).',
    '- Cite exact rule & tag `[Strong]`, `[Medium]`, or `[Weak]`.',
    '',
    '### 5. Possible Name Syllables (7th Lord, DK, and UL Lord)',
    '- Derive candidate Vedic phonetic Akshara/Pada sound syllables separately from: (a) 7th Lord\'s Nakshatra & Pada (`' +
      `${seventhLord} — ${seventhLordSummary?.nakshatra || '-'} P${seventhLordSummary?.pada || 1}` +
      '`), (b) Darakaraka DK\'s Nakshatra & Pada (`' +
      `${dkPlanet} — ${dkSummary?.nakshatra || '-'} P${dkSummary?.pada || 1}` +
      '`), and (c) Upapada Lagna (UL) Lord\'s Nakshatra & Pada (`' +
      `${ulLord} — ${ulLordSummary?.nakshatra || '-'} P${ulLordSummary?.pada || 1}` +
      '`), plus Rashi-linked vowel/consonant tendencies.',
    '- Present only phonetic syllable tendencies — strictly do NOT invent or state any specific person name as fact. Tag each group `[Strong]`, `[Medium]`, or `[Weak]`.',
    '',
    '### 6. How & Where You Meet',
    '- Evaluate 5th/7th/9th/11th/12th links, 7th lord house placement (`L#`), DK house (`L#`), UL & A7 placement, and D7/D9 activation (work/institutional, intellectual/spiritual, travel/distant network, family/community vs independent meeting).',
    '- Cite exact rule & tag `[Strong]`, `[Medium]`, or `[Weak]`.',
    '',
    '### 7. Complete Life Meeting Timelines & Connection Longevity (Long-Term vs. Short-Term for Every Prediction)',
    '- Walk chronologically across the entire Vimshottari timeline (Early/Past adult windows, Active 2026+ window, and Future/Upcoming windows from the supplied data, without stating an age as fact) and list ALL significant time periods (`MD > AD > PD` exact date ranges) when a romantic/partner meeting is astrologicaly triggered.',
    '- **Mandatory for EACH AND EVERY predicted meeting timeline:** explicitly provide:',
    '  1. **Exact Meeting Window** (`MD > AD > PD` dates + `[Past | Active | Upcoming]`)',
    '  2. **Meeting Context & Dynamic** (what triggers the meeting during those lords)',
    '  3. **Expected Connection Duration (How Long It Goes)** (e.g., spans only that PD/AD vs bridges into the next AD/MD — explain what strengthens or cuts off continuity when the next AD/PD shifts)',
    '  4. **Verdict: Long-Term vs. Short-Term** — explicitly classify EACH prediction as **Long-Term (Enduring / Marriage-Grade)**, **Medium-Term (Evolving / Conditional)**, or **Short-Term (Transitional / Karmic Phase)** based on UL stability, 7th lord/DK/Jupiter-Saturn support, 6/8 or 2/12 Sambandha breaks, D9, D30, and SAV.',
    '  5. **Rule Cited & Confidence (`[Strong]` / `[Medium]` / `[Weak]`)**.',
    '',
    '### 8. Best 3-Year Window with Dasha Support (Plus Longevity Verdict)',
    '- Identify the single strongest upcoming (or active+upcoming, relative to `' + todayIso + '`) 3-year window supported by the supplied Vimshottari Mahadasha > Antardasha > Pratyantardasha timeline, explaining how those Dasha lords activate 7th house/lord, DK, UL/UL lord, D9, D7, SAV, and Shadbala.',
    '- Give exact MD > AD > PD sub-periods inside that 3-year arc, explicitly state **how long the connection initiated in that 3-year window will go** and whether it is **Long-Term or Short-Term**, and tag `[Strong]`, `[Medium]`, or `[Weak]`.',
    '',
    '### 9. Meeting Timelines, Longevity & Evidence Summary Tables',
    '- First output a dedicated **Meeting Timeline & Connection Longevity Table**: `| Timeline Window (MD > AD > PD) | Horizon | How You Meet / Dynamic | How Long Connection Goes | Long-Term vs. Short-Term | Rule Cited | Confidence |` covering EVERY meeting timeline predicted above.',
    '- Second output the **Partner Profile Evidence Table**: `| Area | Core Insight (Probabilistic) | Rule & Chart Citation | Confidence |`'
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
    'Role: Classical Parashara & Jaimini Vedic Relationship Astrologer.',
    'Strict Accuracy & Epistemic Discipline:',
    '1. Ground EVERY claim strictly in the provided chart dump (D1, D9, D7, D30, D2, Vargottama, SAV, BAV, Shadbala, Jaimini, and Vimshottari Dashas). Do not fabricate planetary positions or unprovided data.',
    '2. Cite the exact classical rule AND exact chart placement behind every claim.',
    '3. Mark EVERY claim explicitly as Strong, Medium, or Weak.',
    '4. For EACH AND EVERY predicted meeting timeline, explicitly state how long the connection will last and whether it is a Long-Term or Short-Term connection with its exact astrological longevity proof.',
    '5. NEVER state a specific person name, exact age, or specific birthplace/city as guaranteed fact — provide probabilistic phonetic syllables, candidate Indian states/regions as suggestions, directional tendencies, and Dasha date ranges only.'
  ].join('\n');

  const promptResult: NatalDashaPromptResult = {
    prompt,
    systemInstruction,
    scope: 'general_lifetime',
    scopeLabel: 'Romance Compatibility & Partner Profile (D1, D9, D7, D30, D2, Vargottama, SAV/BAV, Shadbala, Jaimini)',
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
