import { calculateVimshottariTimelineForProfile } from '../data/dashaCalculator';
import type { DashaIntervalItem } from '../data/apiService';
import { getGrahaTransitPosition, RASHI_LIST_META } from '../data/transitEphemeris';
import {
  cleanNatalPlanetName,
  cleanNatalSignName,
  getSignIdxFromAny,
  NatalPersonProfileInput,
  NatalPlacementRow
} from './natalDashaPromiseEngine';

/**
 * Traditional Vedic Bhava names (1–12).
 * Used identically for counting houses from Moon (Chandra Lagna) and from Lagna (Ascendant).
 */
export const VEDIC_BHAVA_NAMES: Record<number, { sanskrit: string; short: string; meaning: string }> = {
  1: { sanskrit: 'Tanu Bhava', short: 'Tanu', meaning: 'Self & Body' },
  2: { sanskrit: 'Dhana Bhava', short: 'Dhana', meaning: 'Wealth & Family' },
  3: { sanskrit: 'Sahaja Bhava', short: 'Sahaja', meaning: 'Effort & Siblings' },
  4: { sanskrit: 'Sukha Bhava', short: 'Sukha', meaning: 'Home & Peace' },
  5: { sanskrit: 'Putra Bhava', short: 'Putra', meaning: 'Intellect & Children' },
  6: { sanskrit: 'Ari / Roga Bhava', short: 'Ari / Roga', meaning: 'Service, Debt & Health' },
  7: { sanskrit: 'Kalatra Bhava', short: 'Kalatra', meaning: 'Spouse & Partnership' },
  8: { sanskrit: 'Randhra Bhava', short: 'Randhra', meaning: 'Change & Longevity' },
  9: { sanskrit: 'Bhagya Bhava', short: 'Bhagya', meaning: 'Fortune & Dharma' },
  10: { sanskrit: 'Karma Bhava', short: 'Karma', meaning: 'Career & Status' },
  11: { sanskrit: 'Labha Bhava', short: 'Labha', meaning: 'Gains & Network' },
  12: { sanskrit: 'Vyaya Bhava', short: 'Vyaya', meaning: 'Expenses & Retreat' }
};

/**
 * All 8 tracked grahas (explicitly excluding Moon as requested).
 * Ordered slow-to-fast so single-house residents sit at the top and multi-house movers follow.
 */
export const TRANSIT_REPORT_GRAHAS = [
  'Saturn',
  'Jupiter',
  'Rahu',
  'Ketu',
  'Mars',
  'Sun',
  'Venus',
  'Mercury'
] as const;

export type TransitReportGraha = (typeof TRANSIT_REPORT_GRAHAS)[number];

export interface FlatPdPeriod {
  flatIndex: number;
  mdIndex: number;
  adIndex: number;
  pdIndex: number;
  mdLord: string;
  adLord: string;
  pdLord: string;
  startDate: string;
  endDate: string;
  totalDays: number;
  label: string;
}

export interface DashaMdGroup {
  mdIndex: number;
  mdLord: string;
  startDate: string;
  endDate: string;
  ads: Array<{
    adIndex: number;
    adLord: string;
    startDate: string;
    endDate: string;
    pds: FlatPdPeriod[];
  }>;
}

export interface OverDashaLordMatch {
  role: 'MD' | 'AD' | 'PD';
  lord: string;
}

export interface GrahaSignStay {
  signIndex: number;
  signName: string;
  houseFromMoon: number;
  houseFromMoonName: string;
  houseFromMoonMeaning: string;
  houseFromLagna: number;
  houseFromLagnaName: string;
  houseFromLagnaMeaning: string;
  startDate: string;
  endDate: string;
  days: number;
  hasRetrograde: boolean;
  isFullRetrograde: boolean;
  isFullPeriod: boolean;
  overDashaLords: OverDashaLordMatch[];
}

export interface GrahaPdTransitEntry {
  graha: TransitReportGraha;
  houseCount: number;
  stays: GrahaSignStay[];
  compactLine: string;
}

export interface PdTransitHouseReport {
  pd: FlatPdPeriod;
  lagnaSignIndex: number;
  lagnaSignName: string;
  moonSignIndex: number;
  moonSignName: string;
  mdLordNatalSignIndex: number | null;
  mdLordNatalSignName: string | null;
  adLordNatalSignIndex: number | null;
  adLordNatalSignName: string | null;
  pdLordNatalSignIndex: number | null;
  pdLordNatalSignName: string | null;
  entries: GrahaPdTransitEntry[];
  plainTextReport: string;
}

function diffDaysInclusiveUtc(startIso: string, endIso: string): number {
  const s = Date.parse(`${startIso.slice(0, 10)}T00:00:00Z`);
  const e = Date.parse(`${endIso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(s) || Number.isNaN(e)) return 1;
  return Math.max(1, Math.round((e - s) / 86400000) + 1);
}

export function formatShortDate(iso: string): string {
  const clean = iso.slice(0, 10);
  const dt = new Date(`${clean}T12:00:00Z`);
  if (Number.isNaN(dt.getTime())) return clean;
  return dt.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC'
  });
}

export function formatShortDateNoYear(iso: string): string {
  const clean = iso.slice(0, 10);
  const dt = new Date(`${clean}T12:00:00Z`);
  if (Number.isNaN(dt.getTime())) return clean;
  return dt.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    timeZone: 'UTC'
  });
}

export function ordinalHouse(n: number): string {
  if (n === 1) return '1st';
  if (n === 2) return '2nd';
  if (n === 3) return '3rd';
  return `${n}th`;
}

/**
 * Resolves natal Lagna & Moon sign indices (1–12) from D1 placements or profile metadata.
 */
export function resolveNatalReferenceSigns(
  profile?: NatalPersonProfileInput,
  placements?: NatalPlacementRow[]
): {
  lagnaSignIndex: number;
  lagnaSignName: string;
  moonSignIndex: number;
  moonSignName: string;
  planetSignIndices: Record<string, number>;
} {
  const d1 = (placements || []).filter(p => !p.chart_type || p.chart_type === 'D1');
  const lagnaRow = d1.find(p => cleanNatalPlanetName(p.body_name) === 'Lagna');
  const moonRow = d1.find(p => cleanNatalPlanetName(p.body_name) === 'Moon');

  const lagnaRaw = lagnaRow?.rashi_name || profile?.birth_lagna || 'Sagittarius';
  const moonRaw = moonRow?.rashi_name || profile?.birth_rashi || 'Scorpio';

  const lagnaSignIndex = getSignIdxFromAny(lagnaRaw, 9);
  const moonSignIndex = getSignIdxFromAny(moonRaw, 8);

  const planetSignIndices: Record<string, number> = {
    Moon: moonSignIndex
  };
  for (const row of d1) {
    const cleanBody = cleanNatalPlanetName(row.body_name);
    if (cleanBody && cleanBody !== 'Lagna' && row.rashi_name) {
      planetSignIndices[cleanBody] = getSignIdxFromAny(row.rashi_name, 1);
    }
  }

  return {
    lagnaSignIndex,
    lagnaSignName: cleanNatalSignName(RASHI_LIST_META[lagnaSignIndex - 1]?.eng || lagnaRaw),
    moonSignIndex,
    moonSignName: cleanNatalSignName(RASHI_LIST_META[moonSignIndex - 1]?.eng || moonRaw),
    planetSignIndices
  };
}

/**
 * Builds the complete MD -> AD -> PD hierarchy plus a flat ordered PD list for instant jumping.
 */
export function buildDashaHierarchyForTransit(
  profile?: NatalPersonProfileInput,
  apiIntervals?: DashaIntervalItem[]
): { mdGroups: DashaMdGroup[]; flatPds: FlatPdPeriod[] } {
  const rawRows: Array<{ md: string; ad: string; pd: string; start: string; end: string }> =
    apiIntervals && apiIntervals.length > 0
      ? apiIntervals.map(it => ({
          md: it.mahadasha_lord_md,
          ad: it.antardasha_lord_ad,
          pd: it.pratyantardasha_lord_pd,
          start: it.start_date.slice(0, 10),
          end: it.end_date.slice(0, 10)
        }))
      : calculateVimshottariTimelineForProfile(profile).map(([md, ad, pd, s, e]) => ({
          md,
          ad,
          pd,
          start: s.slice(0, 10),
          end: e.slice(0, 10)
        }));

  const mdGroups: DashaMdGroup[] = [];
  const flatPds: FlatPdPeriod[] = [];

  for (const row of rawRows) {
    const cleanMd = cleanNatalPlanetName(row.md) || row.md;
    const cleanAd = cleanNatalPlanetName(row.ad) || row.ad;
    const cleanPd = cleanNatalPlanetName(row.pd) || row.pd;

    let lastMd = mdGroups[mdGroups.length - 1];
    if (!lastMd || lastMd.mdLord !== cleanMd) {
      lastMd = {
        mdIndex: mdGroups.length,
        mdLord: cleanMd,
        startDate: row.start,
        endDate: row.end,
        ads: []
      };
      mdGroups.push(lastMd);
    } else {
      lastMd.endDate = row.end;
    }

    let lastAd = lastMd.ads[lastMd.ads.length - 1];
    if (!lastAd || lastAd.adLord !== cleanAd) {
      lastAd = {
        adIndex: lastMd.ads.length,
        adLord: cleanAd,
        startDate: row.start,
        endDate: row.end,
        pds: []
      };
      lastMd.ads.push(lastAd);
    } else {
      lastAd.endDate = row.end;
    }

    const totalDays = diffDaysInclusiveUtc(row.start, row.end);
    const pdItem: FlatPdPeriod = {
      flatIndex: flatPds.length,
      mdIndex: lastMd.mdIndex,
      adIndex: lastAd.adIndex,
      pdIndex: lastAd.pds.length,
      mdLord: cleanMd,
      adLord: cleanAd,
      pdLord: cleanPd,
      startDate: row.start,
      endDate: row.end,
      totalDays,
      label: `${cleanMd} > ${cleanAd} > ${cleanPd}`
    };

    lastAd.pds.push(pdItem);
    flatPds.push(pdItem);
  }

  return { mdGroups, flatPds };
}

/**
 * Finds the PD active on a target ISO date (default: today UTC).
 */
export function findActivePdFlatIndex(flatPds: FlatPdPeriod[], targetIso?: string): number {
  if (flatPds.length === 0) return 0;
  const iso = (targetIso || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const hit = flatPds.findIndex(p => p.startDate <= iso && iso <= p.endDate);
  if (hit >= 0) return hit;
  if (iso < flatPds[0].startDate) return 0;
  return flatPds.length - 1;
}

/**
 * Day-by-day sign transit scan across the exact PD window for all 8 grahas (excluding Moon).
 * Merges consecutive days within the same sign so each distinct house stay appears once cleanly
 * (while preserving exact date boundaries and retrograde notes).
 */
export function computePdTransitHouseReport(params: {
  pd: FlatPdPeriod;
  lagnaSignIndex: number;
  lagnaSignName: string;
  moonSignIndex: number;
  moonSignName: string;
  planetSignIndices?: Record<string, number>;
}): PdTransitHouseReport {
  const { pd, lagnaSignIndex, lagnaSignName, moonSignIndex, moonSignName, planetSignIndices } = params;
  const mdLordNatalSignIndex = planetSignIndices?.[pd.mdLord] ?? null;
  const mdLordNatalSignName = mdLordNatalSignIndex
    ? cleanNatalSignName(RASHI_LIST_META[mdLordNatalSignIndex - 1]?.eng || '')
    : null;
  const adLordNatalSignIndex = planetSignIndices?.[pd.adLord] ?? null;
  const adLordNatalSignName = adLordNatalSignIndex
    ? cleanNatalSignName(RASHI_LIST_META[adLordNatalSignIndex - 1]?.eng || '')
    : null;
  const pdLordNatalSignIndex = planetSignIndices?.[pd.pdLord] ?? null;
  const pdLordNatalSignName = pdLordNatalSignIndex
    ? cleanNatalSignName(RASHI_LIST_META[pdLordNatalSignIndex - 1]?.eng || '')
    : null;
  const DAY_MS = 86400000;
  const startMs = Date.parse(`${pd.startDate.slice(0, 10)}T12:00:00Z`);
  const endMs = Date.parse(`${pd.endDate.slice(0, 10)}T12:00:00Z`);
  const safeEndMs = Number.isNaN(endMs) || endMs < startMs ? startMs : endMs;
  const sameYear = pd.startDate.slice(0, 4) === pd.endDate.slice(0, 4);

  const fmtSpan = (s: string, e: string) =>
    sameYear
      ? `${formatShortDateNoYear(s)} – ${formatShortDateNoYear(e)}`
      : `${formatShortDate(s)} – ${formatShortDate(e)}`;

  const entries: GrahaPdTransitEntry[] = TRANSIT_REPORT_GRAHAS.map(graha => {
    interface RawStayAcc {
      signIndex: number;
      signName: string;
      houseFromMoon: number;
      houseFromLagna: number;
      startDate: string;
      endDate: string;
      days: number;
      retroDays: number;
    }

    const rawStays: RawStayAcc[] = [];

    for (let ms = startMs; ms <= safeEndMs; ms += DAY_MS) {
      const dt = new Date(ms);
      const iso = dt.toISOString().slice(0, 10);
      const pos = getGrahaTransitPosition(graha, dt, lagnaSignIndex, moonSignIndex);
      const signIndex = pos.transit_rashi_index;
      const signName = cleanNatalSignName(pos.transit_rashi_name);
      const hMoon = pos.relative_to_natal_rashi.house_number;
      const hLagna = pos.relative_to_natal_lagna.house_number;

      const last = rawStays[rawStays.length - 1];
      if (last && last.signIndex === signIndex) {
        last.endDate = iso;
        last.days += 1;
        if (pos.is_retrograde) last.retroDays += 1;
      } else {
        rawStays.push({
          signIndex,
          signName,
          houseFromMoon: hMoon,
          houseFromLagna: hLagna,
          startDate: iso,
          endDate: iso,
          days: 1,
          retroDays: pos.is_retrograde ? 1 : 0
        });
      }
    }

    const stays: GrahaSignStay[] = rawStays.map(st => {
      const moonBhava = VEDIC_BHAVA_NAMES[st.houseFromMoon] || {
        sanskrit: `House ${st.houseFromMoon}`,
        short: `H${st.houseFromMoon}`,
        meaning: ''
      };
      const lagnaBhava = VEDIC_BHAVA_NAMES[st.houseFromLagna] || {
        sanskrit: `House ${st.houseFromLagna}`,
        short: `H${st.houseFromLagna}`,
        meaning: ''
      };

      const overDashaLords: OverDashaLordMatch[] = [];
      if (mdLordNatalSignIndex !== null && st.signIndex === mdLordNatalSignIndex) {
        overDashaLords.push({ role: 'MD', lord: pd.mdLord });
      }
      if (adLordNatalSignIndex !== null && st.signIndex === adLordNatalSignIndex) {
        overDashaLords.push({ role: 'AD', lord: pd.adLord });
      }
      if (pdLordNatalSignIndex !== null && st.signIndex === pdLordNatalSignIndex) {
        overDashaLords.push({ role: 'PD', lord: pd.pdLord });
      }

      return {
        signIndex: st.signIndex,
        signName: st.signName,
        houseFromMoon: st.houseFromMoon,
        houseFromMoonName: moonBhava.sanskrit,
        houseFromMoonMeaning: moonBhava.meaning,
        houseFromLagna: st.houseFromLagna,
        houseFromLagnaName: lagnaBhava.sanskrit,
        houseFromLagnaMeaning: lagnaBhava.meaning,
        startDate: st.startDate,
        endDate: st.endDate,
        days: st.days,
        hasRetrograde: st.retroDays > 0,
        isFullRetrograde: st.retroDays === st.days,
        isFullPeriod: rawStays.length === 1,
        overDashaLords
      };
    });

    const houseWord = stays.length === 1 ? '1 house' : `${stays.length} houses`;
    const stayText = stays
      .map(st => {
        const retroTag = st.hasRetrograde ? (st.isFullRetrograde ? ' [Retro]' : ' [Part-Retro]') : '';
        const dayWord = st.days === 1 ? '1 day' : `${st.days} days`;
        const overTag = st.overDashaLords.length > 0
          ? ` [${st.overDashaLords.map(m => `${m.role} overlay: ${dayWord}`).join(', ')}]`
          : '';
        const spanText = st.isFullPeriod ? 'full PD' : `${fmtSpan(st.startDate, st.endDate)}, ${st.days}d`;
        return `${st.signName} (Moon H${st.houseFromMoon} ${st.houseFromMoonName} / Lagna H${st.houseFromLagna} ${st.houseFromLagnaName}; ${spanText})${retroTag}${overTag}`;
      })
      .join(' → ');

    return {
      graha,
      houseCount: stays.length,
      stays,
      compactLine: `${graha} (${houseWord}): ${stayText}`
    };
  });

  const plainTextReport = [
    `Ask About Transit — PD Report`,
    `Period: ${pd.mdLord} MD > ${pd.adLord} AD > ${pd.pdLord} PD (${formatShortDate(pd.startDate)} to ${formatShortDate(pd.endDate)} · ${pd.totalDays} days)`,
    `Natal Reference: Lagna ${lagnaSignName} · Moon ${moonSignName}`,
    `Grahas (excluding Moon):`,
    ...entries.map(e => `- ${e.compactLine}`)
  ].join('\n');

  return {
    pd,
    lagnaSignIndex,
    lagnaSignName,
    moonSignIndex,
    moonSignName,
    mdLordNatalSignIndex,
    mdLordNatalSignName,
    adLordNatalSignIndex,
    adLordNatalSignName,
    pdLordNatalSignIndex,
    pdLordNatalSignName,
    entries,
    plainTextReport
  };
}

export const CORE_BEHAVIORAL_GRAHAS: ReadonlyArray<TransitReportGraha> = [
  'Saturn',
  'Jupiter',
  'Rahu',
  'Ketu',
  'Mars'
];

/**
 * Builds a compact, chart-grounded prompt asking for a short behavioral write-up
 * for the selected MD > AD > PD driven by Saturn, Jupiter, Rahu, Ketu, and Mars
 * (plus any active MD / AD / PD Lord overlays).
 */
export function buildPdBehavioralSummaryPrompt(params: {
  report: PdTransitHouseReport;
  placements?: NatalPlacementRow[];
}): { systemInstruction: string; prompt: string } {
  const { report, placements } = params;
  const { pd, lagnaSignName, moonSignName } = report;

  const d1 = (placements || []).filter(p => !p.chart_type || p.chart_type === 'D1');
  const natalLines = d1
    .filter(p => {
      const n = cleanNatalPlanetName(p.body_name);
      return n && n !== 'Lagna';
    })
    .map(p => {
      const n = cleanNatalPlanetName(p.body_name);
      const s = cleanNatalSignName(p.rashi_name);
      const sIdx = getSignIdxFromAny(s, 1);
      const hL = ((sIdx - report.lagnaSignIndex + 12) % 12) + 1;
      const hM = ((sIdx - report.moonSignIndex + 12) % 12) + 1;
      return `- ${n}: ${s} (H${hL} Lagna / H${hM} Moon)${p.is_retrograde ? ' [Retro]' : ''}`;
    });

  const coreTransitLines = report.entries
    .filter(e => CORE_BEHAVIORAL_GRAHAS.includes(e.graha))
    .map(e => `- ${e.compactLine}`);

  const overlayLines: string[] = [];
  for (const e of report.entries) {
    if (!CORE_BEHAVIORAL_GRAHAS.includes(e.graha)) continue;
    for (const st of e.stays) {
      for (const m of st.overDashaLords) {
        overlayLines.push(
          `- ${e.graha} over natal ${m.role} Lord ${m.lord} in ${st.signName} (H${st.houseFromMoon} Moon / H${st.houseFromLagna} Lagna) — ${m.role} overlay: ${st.days === 1 ? '1 day' : `${st.days} days`}`
        );
      }
    }
  }

  const systemInstruction =
    'You are a concise Vedic astrology analyst. Write strictly factual, practical, clinically restrained behavioral summaries tied directly to the given chart, active Dasha-Bhukti-PD, and transits. Never write dramatic fluff, long essays, or generic disclaimers.';

  const prompt = [
    `Write a SHORT behavioral summary (120–170 words max) explaining what kind of behavior, mindset, reactions, and decision patterns this native may exhibit during the selected PD window.`,
    ``,
    `CHART ANCHOR:`,
    `- Lagna: ${lagnaSignName} | Moon Rashi: ${moonSignName}`,
    `- Active Period: ${pd.mdLord} MD > ${pd.adLord} AD > ${pd.pdLord} PD (${formatShortDate(pd.startDate)} – ${formatShortDate(pd.endDate)}, ${pd.totalDays} days)`,
    `- Natal Dasha Lords: MD ${pd.mdLord} (${report.mdLordNatalSignName || '—'}), AD ${pd.adLord} (${report.adLordNatalSignName || '—'}), PD ${pd.pdLord} (${report.pdLordNatalSignName || '—'})`,
    natalLines.length > 0 ? `\nNATAL D1 PLACEMENTS:\n${natalLines.join('\n')}` : '',
    ``,
    `5 CORE TRANSITING PLANETS IN THIS PD (Saturn, Jupiter, Rahu, Ketu, Mars):`,
    ...coreTransitLines,
    ``,
    overlayLines.length > 0
      ? `ACTIVE OVERLAYS (Planet crossing natal MD/AD/PD Lord):\n${overlayLines.join('\n')}`
      : `ACTIVE OVERLAYS: None among Saturn, Jupiter, Rahu, Ketu, or Mars.`,
    ``,
    `OUTPUT FORMAT (strictly concise, plain language):`,
    `- Start with a 2-sentence overview of the dominant behavioral tone for this PD.`,
    `- Add 3 short bullet points covering: (1) Work / Focus & Drive (Saturn + Mars), (2) Judgment / Outlook & Guidance (Jupiter), and (3) Restlessness / Detachment / Triggers (Rahu + Ketu + any MD/AD/PD overlay).`,
    `- End with 1 single-line practical watch-out.`,
    `- Do NOT repeat the full transit table verbatim.`
  ]
    .filter(line => line !== '')
    .join('\n');

  return { systemInstruction, prompt };
}

