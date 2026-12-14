import {
  getGrahaTransitPosition,
  NAKSHATRAS,
  toCanonicalNakshatraName
} from '../data/transitEphemeris';
import {
  cleanNatalPlanetName,
  cleanNatalSignName,
  LifetimeNatalEvaluation,
  NatalDashaPromiseEvaluation,
  NatalMdOption,
  NatalPlacementRow,
  PlanetD1Summary
} from './natalDashaPromiseEngine';
import type { NatalDashaPromptResult } from './natalDashaPromptBuilder';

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

// Standard Vimshottari sequence & planetary years used in KP 249 Sub-Lord divisions
const VIMSHOTTARI_ORDER = [
  'Ketu',
  'Venus',
  'Sun',
  'Moon',
  'Mars',
  'Rahu',
  'Jupiter',
  'Saturn',
  'Mercury'
] as const;

const VIMSHOTTARI_YEARS: Record<string, number> = {
  Ketu: 7,
  Venus: 20,
  Sun: 6,
  Moon: 10,
  Mars: 7,
  Rahu: 18,
  Jupiter: 16,
  Saturn: 19,
  Mercury: 17
};

const ALL_GRAHAS = ['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn', 'Rahu', 'Ketu'] as const;

export interface KpStarSubInfo {
  siderealLon: number;
  signIndex: number;
  signName: string;
  degInSignStr: string;
  signLord: string;
  nakshatra: string;
  pada: number;
  starLord: string;
  subLord: string;
  subSubLord: string;
}

export interface KpCuspInfo extends KpStarSubInfo {
  cuspNumber: number;
  occupants: string[];
}

export interface KpPlanetSignification {
  planet: string;
  info: KpStarSubInfo;
  isRetro: boolean;
  occupiedBhava: number;
  ownedBhavas: number[];
  starLord: string;
  subLord: string;
  untenanted: boolean;
  planetsInItsStar: string[];
  // Standard KP 4-Step ABCD Hierarchy
  step1StarLordOccupies: number[];
  step2PlanetOccupies: number[];
  step3StarLordOwns: number[];
  step4PlanetOwns: number[];
  allSignifiedHouses: number[];
  strongSignifiedHouses: number[]; // Steps 1 & 2 (plus all own if untenanted)
  nodeAgentNote?: string;
}

export interface KpChartModel {
  lagnaInfo: KpStarSubInfo;
  cuspBasisNote: string;
  cusps: KpCuspInfo[];
  planets: Record<string, KpPlanetSignification>;
  careerPromiseNote: string;
  careerSwitchNote: string;
  lovePromiseNote: string;
  significatorsByHouse: Record<number, {
    strong: string[];
    all: string[];
  }>;
}

export function normalize360(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

export function parseDegreeSputaToFloat(degStr?: string): number | null {
  if (!degStr) return null;
  const clean = String(degStr).trim();
  const dms = clean.match(/(\d+)\D+(\d+)(?:\D+(\d+))?/);
  if (dms) {
    const d = parseFloat(dms[1]) || 0;
    const m = parseFloat(dms[2]) || 0;
    const s = parseFloat(dms[3] || '0') || 0;
    return d + m / 60 + s / 3600;
  }
  const num = parseFloat(clean);
  return Number.isFinite(num) ? num : null;
}

export function formatDegMin(degInSign: number): string {
  const safe = Math.max(0, Math.min(29.9999, degInSign));
  const d = Math.floor(safe);
  const mFloat = (safe - d) * 60;
  const m = Math.round(mFloat);
  if (m >= 60) {
    return `${String((d + 1) % 30).padStart(2, '0')}° 00'`;
  }
  return `${String(d).padStart(2, '0')}° ${String(m).padStart(2, '0')}'`;
}

/**
 * Exact continuous KP Sign / Star / Sub / Sub-Sub calculation for any sidereal longitude (0..360).
 */
export function computeKpStarSubFromLongitude(rawLon: number): KpStarSubInfo {
  const lon = normalize360(rawLon);
  const signIdx = Math.floor(lon / 30) + 1;
  const degInSign = lon - (signIdx - 1) * 30;
  const signName = SIGN_NAMES_EN[signIdx - 1] || 'Aries';
  const signLord = SIGN_PRIMARY_LORD[signIdx] || 'Mars';

  const NAK_SPAN = 40 / 3; // 13.333333°
  const PADA_SPAN = 10 / 3; // 3.333333°
  const nakIdx = Math.min(26, Math.floor(lon / NAK_SPAN));
  const nakshatra = NAKSHATRAS[nakIdx] || 'Ashwini';
  const offsetInNak = lon - nakIdx * NAK_SPAN;
  const pada = Math.min(4, Math.max(1, Math.floor(offsetInNak / PADA_SPAN) + 1));

  const starStartIdx = nakIdx % 9;
  const starLord = VIMSHOTTARI_ORDER[starStartIdx];

  // Divide Nakshatra (0..NAK_SPAN) proportionally by Vimshottari years starting from starLord
  let accSub = 0;
  let subLord: string = starLord;
  let subSpanDeg = (VIMSHOTTARI_YEARS[starLord] / 120) * NAK_SPAN;
  let subOffsetInSub = 0;

  for (let i = 0; i < 9; i++) {
    const candidate = VIMSHOTTARI_ORDER[(starStartIdx + i) % 9];
    const span = (VIMSHOTTARI_YEARS[candidate] / 120) * NAK_SPAN;
    if (offsetInNak <= accSub + span + 1e-9 || i === 8) {
      subLord = candidate;
      subSpanDeg = span;
      subOffsetInSub = Math.max(0, offsetInNak - accSub);
      break;
    }
    accSub += span;
  }

  // Divide Sub proportionally into Sub-Sub starting from subLord
  const subStartIdx = VIMSHOTTARI_ORDER.indexOf(subLord as (typeof VIMSHOTTARI_ORDER)[number]);
  let accSubSub = 0;
  let subSubLord: string = subLord;
  for (let i = 0; i < 9; i++) {
    const candidate = VIMSHOTTARI_ORDER[(subStartIdx + i) % 9];
    const span = (VIMSHOTTARI_YEARS[candidate] / 120) * subSpanDeg;
    if (subOffsetInSub <= accSubSub + span + 1e-9 || i === 8) {
      subSubLord = candidate;
      break;
    }
    accSubSub += span;
  }

  return {
    siderealLon: parseFloat(lon.toFixed(4)),
    signIndex: signIdx,
    signName,
    degInSignStr: formatDegMin(degInSign),
    signLord,
    nakshatra,
    pada,
    starLord,
    subLord,
    subSubLord
  };
}

function getAspectTargetsSigns(planetName: string, signIdx: number): number[] {
  const offsets =
    planetName === 'Saturn'
      ? [3, 7, 10]
      : planetName === 'Jupiter' || planetName === 'Rahu' || planetName === 'Ketu'
      ? [5, 7, 9]
      : planetName === 'Mars'
      ? [4, 7, 8]
      : [7];
  return offsets.map(o => ((signIdx + o - 2) % 12) + 1);
}

/**
 * Builds an authentic KP Astrology Model (Cuspal Sub-Lords 1..12, Planet Star/Sub/Sub-Sub,
 * Untenanted status, and 4-Step ABCD House Significators) from the natal chart evaluation.
 */
export function buildKpChartModel(
  evaluation: NatalDashaPromiseEvaluation,
  rawPlacements: NatalPlacementRow[]
): KpChartModel {
  const d1Rows = rawPlacements.filter(r => !r.chart_type || r.chart_type === 'D1');
  const lagnaRow = d1Rows.find(r => cleanNatalPlanetName(r.body_name) === 'Lagna');
  const lagnaSignIdx = evaluation.lagnaIdx;
  const lagnaDegFloat = parseDegreeSputaToFloat(lagnaRow?.degree_sputa) ?? 15.0;
  const lagnaLon = normalize360((lagnaSignIdx - 1) * 30 + lagnaDegFloat);
  const lagnaInfo = computeKpStarSubFromLongitude(lagnaLon);

  const cuspBasisNote = lagnaRow?.degree_sputa
    ? `KP Cusps (1..12) anchored to Lagna ${lagnaInfo.signName} ${lagnaInfo.degInSignStr} (${lagnaInfo.nakshatra} Star / ${lagnaInfo.subLord} Sub; Equal Bhava cusp progression).`
    : `KP Cusps (1..12) anchored to Lagna ${lagnaInfo.signName} midpoint 15°00' (exact birth time missing -> Equal Bhava fallback).`;

  // Compute cusp longitudes 1..12
  const cuspInfosRaw: KpStarSubInfo[] = [];
  for (let c = 1; c <= 12; c++) {
    const cuspLon = normalize360(lagnaLon + (c - 1) * 30);
    cuspInfosRaw.push(computeKpStarSubFromLongitude(cuspLon));
  }

  // Resolve exact sidereal longitudes for all 9 grahas
  const planetRawInfo: Record<string, KpStarSubInfo> = {};
  const planetBhava: Record<string, number> = {};
  const planetOwnedCusps: Record<string, number[]> = {};
  for (const g of ALL_GRAHAS) {
    planetOwnedCusps[g] = [];
  }

  cuspInfosRaw.forEach((ci, idx) => {
    const cuspNo = idx + 1;
    if (planetOwnedCusps[ci.signLord]) {
      planetOwnedCusps[ci.signLord].push(cuspNo);
    }
  });

  const determineBhavaForLon = (lon: number): number => {
    const rel = normalize360(lon - lagnaLon);
    return Math.min(12, Math.max(1, Math.floor(rel / 30) + 1));
  };

  for (const g of ALL_GRAHAS) {
    const sum = evaluation.planetsD1[g];
    const row = d1Rows.find(r => cleanNatalPlanetName(r.body_name) === g);
    const sName = sum?.signName || cleanNatalSignName(row?.rashi_name || '') || 'Aries';
    const sIdx = SIGN_NAMES_EN.indexOf(sName) + 1 || 1;
    const degFloat = parseDegreeSputaToFloat(row?.degree_sputa || sum?.degStr) ?? 15.0;
    const pLon = normalize360((sIdx - 1) * 30 + degFloat);
    const kpInfo = computeKpStarSubFromLongitude(pLon);
    planetRawInfo[g] = kpInfo;
    planetBhava[g] = determineBhavaForLon(pLon);
  }

  // Tenanted vs Untenanted: collect which planets occupy each planet's Nakshatra
  const starOccupants: Record<string, string[]> = {};
  for (const g of ALL_GRAHAS) starOccupants[g] = [];
  for (const g of ALL_GRAHAS) {
    const sl = planetRawInfo[g].starLord;
    if (starOccupants[sl]) starOccupants[sl].push(g);
  }

  // Build Cusp objects with occupants
  const cusps: KpCuspInfo[] = cuspInfosRaw.map((ci, idx) => {
    const cuspNo = idx + 1;
    const occ = ALL_GRAHAS.filter(g => planetBhava[g] === cuspNo);
    return {
      ...ci,
      cuspNumber: cuspNo,
      occupants: occ
    };
  });

  // Compute KP 4-Step ABCD House Significations per Graha
  const planets: Record<string, KpPlanetSignification> = {};
  const significatorsByHouse: Record<number, { strong: string[]; all: string[] }> = {};
  for (let h = 1; h <= 12; h++) {
    significatorsByHouse[h] = { strong: [], all: [] };
  }

  for (const g of ALL_GRAHAS) {
    const info = planetRawInfo[g];
    const pSum = evaluation.planetsD1[g];
    const isRetro = Boolean(pSum?.isRetro);
    const occBhava = planetBhava[g];
    const ownBhavas = planetOwnedCusps[g] || [];
    const sl = info.starLord;
    const slOcc = [planetBhava[sl]];
    const slOwn = planetOwnedCusps[sl] || [];
    const untenanted = (starOccupants[g] || []).length === 0;

    // Nodes (Rahu/Ketu) act as agents for Conjunct planets, Star Lord, Aspecting planets, & Sign Lord
    let nodeAgentNote: string | undefined;
    const extraNodeHouses = new Set<number>();
    if (g === 'Rahu' || g === 'Ketu') {
      const signIdx = info.signIndex;
      const conj = ALL_GRAHAS.filter(other => other !== g && planetRawInfo[other].signIndex === signIdx);
      const asp = ALL_GRAHAS.filter(
        other => other !== g && getAspectTargetsSigns(other, planetRawInfo[other].signIndex).includes(signIdx)
      );
      const dispositor = info.signLord;
      const agentParts: string[] = [];
      if (conj.length) {
        agentParts.push(`Conj(${conj.join(',')})`);
        conj.forEach(c => {
          extraNodeHouses.add(planetBhava[c]);
          (planetOwnedCusps[c] || []).forEach(h => extraNodeHouses.add(h));
        });
      }
      agentParts.push(`Star(${sl})`);
      if (asp.length) {
        agentParts.push(`Asp(${asp.join(',')})`);
      }
      agentParts.push(`SignLord(${dispositor})`);
      extraNodeHouses.add(planetBhava[dispositor]);
      (planetOwnedCusps[dispositor] || []).forEach(h => extraNodeHouses.add(h));
      nodeAgentNote = `Node Agent: ${agentParts.join(' -> ')}`;
    }

    const allSet = new Set<number>([...slOcc, occBhava, ...slOwn, ...ownBhavas, ...Array.from(extraNodeHouses)]);
    const strongSet = new Set<number>([...slOcc, occBhava]);
    if (untenanted) {
      ownBhavas.forEach(h => strongSet.add(h));
    }

    const allSignifiedHouses = Array.from(allSet).sort((a, b) => a - b);
    const strongSignifiedHouses = Array.from(strongSet).sort((a, b) => a - b);

    planets[g] = {
      planet: g,
      info,
      isRetro,
      occupiedBhava: occBhava,
      ownedBhavas: ownBhavas,
      starLord: sl,
      subLord: info.subLord,
      untenanted,
      planetsInItsStar: starOccupants[g] || [],
      step1StarLordOccupies: slOcc,
      step2PlanetOccupies: [occBhava],
      step3StarLordOwns: slOwn,
      step4PlanetOwns: ownBhavas,
      allSignifiedHouses,
      strongSignifiedHouses,
      nodeAgentNote
    };

    for (const h of allSignifiedHouses) significatorsByHouse[h].all.push(g);
    for (const h of strongSignifiedHouses) significatorsByHouse[h].strong.push(g);
  }

  // Helper to evaluate Cuspal Sub-Lord house group connections
  const summarizeCsl = (cuspNo: number, supportive: number[], adverse: number[]): string => {
    const cusp = cusps[cuspNo - 1];
    const subPlanet = planets[cusp.subLord];
    const sigs = subPlanet?.allSignifiedHouses || [];
    const posHits = supportive.filter(h => sigs.includes(h));
    const negHits = adverse.filter(h => sigs.includes(h));
    return `${cuspNo}th CSL=${cusp.subLord} (Star=${subPlanet?.starLord}, Sub=${subPlanet?.subLord}, Signifies [${sigs.join(',')}] -> +[${posHits.join(',') || '-'}] / Risk[${negHits.join(',') || '-'}])`;
  };

  const careerPromiseNote = [
    summarizeCsl(10, [2, 6, 10, 11], [5, 8, 12]),
    summarizeCsl(6, [2, 6, 10, 11], [5, 8, 12]),
    summarizeCsl(11, [2, 6, 10, 11], [8, 12])
  ].join(' | ');

  const careerSwitchNote = [
    summarizeCsl(3, [3, 5, 9, 10, 11, 12], [8]),
    summarizeCsl(9, [3, 9, 10, 11, 12], [8]),
    summarizeCsl(5, [2, 5, 6, 10, 11], [8, 12])
  ].join(' | ');

  const lovePromiseNote = [
    summarizeCsl(7, [2, 5, 7, 11], [1, 6, 10, 12]),
    summarizeCsl(5, [2, 5, 7, 11], [1, 4, 6, 10]),
    summarizeCsl(11, [2, 5, 7, 11], [6, 10, 12])
  ].join(' | ');

  return {
    lagnaInfo,
    cuspBasisNote,
    cusps,
    planets,
    careerPromiseNote,
    careerSwitchNote,
    lovePromiseNote,
    significatorsByHouse
  };
}

export function formatKpModelBlocks(kp: KpChartModel): string {
  const cuspLines = kp.cusps.map(c => {
    const occStr = c.occupants.length ? ` | Occ: ${c.occupants.join(',')}` : '';
    return `Cusp ${String(c.cuspNumber).padStart(2, '0')} | ${c.signName} ${c.degInSignStr} | SignL:${c.signLord} | StarL:${c.starLord} | SubL:${c.subLord} | SubSub:${c.subSubLord}${occStr}`;
  });

  const planetLines = ALL_GRAHAS.map(g => {
    const p = kp.planets[g];
    const s1 = p.step1StarLordOccupies.join(',');
    const s2 = p.step2PlanetOccupies.join(',');
    const s3 = p.step3StarLordOwns.join(',') || '-';
    const s4 = p.step4PlanetOwns.join(',') || '-';
    return `${g}${p.isRetro ? '(R)' : ''} | ${p.info.signName} ${p.info.degInSignStr} (Bhava ${p.occupiedBhava}) | StarL:${p.starLord} (${p.info.nakshatra} P${p.info.pada}) | SubL:${p.subLord} | ${p.untenanted ? 'UNTENANTED' : `TenantedBy:${p.planetsInItsStar.join(',')}`} | S1(SL Occ):[${s1}] S2(Pl Occ):[${s2}] S3(SL Own):[${s3}] S4(Pl Own):[${s4}] => All:[${p.allSignifiedHouses.join(',')}]${p.nodeAgentNote ? ` | ${p.nodeAgentNote}` : ''}`;
  });

  const houseGroupLines: string[] = [];
  for (let h = 1; h <= 12; h++) {
    const sg = kp.significatorsByHouse[h];
    houseGroupLines.push(`Bhava ${String(h).padStart(2, '0')}: Strong[${sg.strong.join(',') || '-'}] | All[${sg.all.join(',') || '-'}]`);
  }

  return [
    kp.cuspBasisNote,
    '',
    '1. KP 12 Bhava Cusps (Sign Lord / Star Lord / Sub-Lord / Sub-Sub Lord):',
    ...cuspLines,
    '',
    '2. KP Planetary Stellar & 4-Step ABCD House Signification Table:',
    ...planetLines,
    '',
    '3. KP House-Wise Significator Roster:',
    ...houseGroupLines
  ].join('\n');
}

// ============================================================================
// CELESTIAL NAKSHATRA + RETROGRADE GOCHARA ENGINE (CAREER & LOVE)
// Explicitly tracks Jupiter, Saturn, Rahu, Ketu, and Domain Lords at NAKSHATRA resolution!
// ============================================================================

export interface NakshatraTransitSegment {
  graha: string;
  signIndex: number;
  signName: string;
  houseL: number;
  houseM: number;
  nakshatra: string;
  nakshatraLord: string;
  subLordsTraversed: string[];
  isRetro: boolean;
  startIso: string;
  endIso: string;
  triggerTags: string[];
}

export function scanNakshatraLevelGochara(params: {
  todayIso: string;
  monthsHorizon: number;
  lagnaIdx: number;
  moonIdx: number;
  trackedGrahas: string[];
}): Array<{
  graha: string;
  signIndex: number;
  signName: string;
  houseL: number;
  houseM: number;
  nakshatra: string;
  nakshatraLord: string;
  subLordsSet: Set<string>;
  isRetro: boolean;
  startIso: string;
  endIso: string;
}> {
  const { todayIso, monthsHorizon, lagnaIdx, moonIdx, trackedGrahas } = params;
  const startDt = new Date(`${todayIso}T12:00:00Z`);
  const endDt = new Date(`${todayIso}T12:00:00Z`);
  endDt.setUTCMonth(endDt.getUTCMonth() + monthsHorizon);

  const DAY_MS = 24 * 60 * 60 * 1000;
  const STEP_MS = 3 * DAY_MS;

  const segments: Array<{
    graha: string;
    signIndex: number;
    signName: string;
    houseL: number;
    houseM: number;
    nakshatra: string;
    nakshatraLord: string;
    subLordsSet: Set<string>;
    isRetro: boolean;
    startIso: string;
    endIso: string;
  }> = [];

  for (const graha of trackedGrahas) {
    let active: {
      graha: string;
      signIndex: number;
      signName: string;
      houseL: number;
      houseM: number;
      nakshatra: string;
      nakshatraLord: string;
      subLordsSet: Set<string>;
      isRetro: boolean;
      startIso: string;
      endIso: string;
    } | null = null;

    for (let ms = startDt.getTime(); ms <= endDt.getTime(); ms += STEP_MS) {
      const dt = new Date(ms);
      const iso = dt.toISOString().slice(0, 10);
      const pos = getGrahaTransitPosition(graha, dt, lagnaIdx, moonIdx);
      const kpPt = computeKpStarSubFromLongitude(pos.sidereal_longitude);
      const star = toCanonicalNakshatraName(pos.graha_pada_chara.nakshatra_name);
      const starLord = kpPt.starLord;

      if (
        !active ||
        active.signIndex !== pos.transit_rashi_index ||
        active.nakshatra !== star ||
        active.isRetro !== pos.is_retrograde
      ) {
        if (active) segments.push(active);
        active = {
          graha,
          signIndex: pos.transit_rashi_index,
          signName: pos.transit_rashi_name.split(' ')[0],
          houseL: pos.relative_to_natal_lagna.house_number,
          houseM: pos.relative_to_natal_rashi.house_number,
          nakshatra: star,
          nakshatraLord: starLord,
          subLordsSet: new Set([kpPt.subLord]),
          isRetro: pos.is_retrograde,
          startIso: iso,
          endIso: iso
        };
      } else {
        active.endIso = iso;
        active.subLordsSet.add(kpPt.subLord);
      }
    }
    if (active) segments.push(active);
  }

  return segments;
}

export function buildCelestialCareerStarTransitLines(params: {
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
  kpModel?: KpChartModel;
}): {
  careerStarLines: string[];
  kpTransitAgreementLines: string[];
} {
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

  const lagnaLord = SIGN_PRIMARY_LORD[lagnaIdx];
  const tenthLordSummary = evaluation.planetsD1[tenthLord];
  const eleventhLordSummary = evaluation.planetsD1[eleventhLord];
  const sixthLordSummary = evaluation.planetsD1[sixthLord];
  const amkSummary = evaluation.planetsD1[amkPlanet];
  const saturnSummary = evaluation.planetsD1['Saturn'];
  const jupiterSummary = evaluation.planetsD1['Jupiter'];

  // Collect natal Nakshatras belonging to key career/income lords
  const natalStarOwners = new Map<string, string[]>();
  const addNatalStar = (label: string, s: PlanetD1Summary | undefined) => {
    if (!s?.nakshatra) return;
    const c = toCanonicalNakshatraName(s.nakshatra);
    if (!c) return;
    const arr = natalStarOwners.get(c) || [];
    arr.push(label);
    natalStarOwners.set(c, arr);
  };
  addNatalStar(`Natal 10L ${tenthLord}(L${tenthLordSummary?.hLagna})`, tenthLordSummary);
  addNatalStar(`Natal 11L ${eleventhLord}(L${eleventhLordSummary?.hLagna})`, eleventhLordSummary);
  addNatalStar(`Natal 6L ${sixthLord}(L${sixthLordSummary?.hLagna})`, sixthLordSummary);
  addNatalStar(`Natal AmK ${amkPlanet}(L${amkSummary?.hLagna})`, amkSummary);
  addNatalStar(`Natal Saturn(L${saturnSummary?.hLagna})`, saturnSummary);
  addNatalStar(`Natal Jupiter(L${jupiterSummary?.hLagna})`, jupiterSummary);

  const tracked = Array.from(new Set(['Jupiter', 'Saturn', 'Rahu', 'Ketu', tenthLord]));
  const rawSegs = scanNakshatraLevelGochara({
    todayIso,
    monthsHorizon: 36,
    lagnaIdx,
    moonIdx,
    trackedGrahas: tracked
  });

  const getPlanetRoleInChart = (g: string): string => {
    const roles: string[] = [];
    for (let h = 1; h <= 12; h++) {
      const s = ((lagnaIdx + h - 2) % 12) + 1;
      if (SIGN_PRIMARY_LORD[s] === g) roles.push(`L${h}`);
    }
    if (g === 'Jupiter') roles.push('Income/Expansion Karaka');
    if (g === 'Saturn') roles.push('Karma/Job-Change Karaka');
    return roles.join('/');
  };

  const careerStarLines: string[] = [];
  for (const seg of rawSegs) {
    const hits: string[] = [];

    if (seg.nakshatraLord === tenthLord) {
      hits.push(`SITS IN CAREER LORD (${tenthLord}) NAKSHATRA [${tenthLord} rules ${tenthLordRuledHouses.map(h => `L${h}`).join('&')}]`);
    }
    if (seg.nakshatraLord === eleventhLord || seg.nakshatraLord === secondLord) {
      hits.push(`Sits in Income/Wealth Lord (${seg.nakshatraLord}) Star`);
    }
    if (seg.nakshatraLord === sixthLord) {
      hits.push(`Sits in 6th Service/Job Lord (${sixthLord}) Star`);
    }
    if (seg.nakshatraLord === lagnaLord) {
      hits.push(`Sits in Lagna Lord (${lagnaLord}) Star`);
    }
    if (seg.nakshatraLord === amkPlanet && amkPlanet !== tenthLord) {
      hits.push(`Sits in AmK (${amkPlanet}) Star`);
    }
    const natalMatch = natalStarOwners.get(seg.nakshatra);
    if (natalMatch?.length) {
      hits.push(`TRANSITS OVER NATAL STAR OF: ${natalMatch.join(', ')}`);
    }

    const aspects = getAspectTargetsSigns(seg.graha, seg.signIndex).map(s => ((s - lagnaIdx + 12) % 12) + 1);
    const touchesPivot =
      [seg.houseL, ...aspects].some(
        h => h === 10 || h === 6 || h === 11 || tenthLordRuledHouses.includes(h) || h === tenthLordSummary?.hLagna
      );

    if (seg.isRetro && (hits.length > 0 || touchesPivot)) {
      hits.push('RETROGRADE (VAKRA) — Re-evaluates / Re-contracts / Pulls Job Switch or Back-Due Placement');
    }

    if (hits.length === 0 && !touchesPivot) continue;

    // Classify celestial career utility: New Job Placement vs Career Switch vs Revenue
    let utility = 'Revenue / Recognition';
    if (seg.graha === 'Saturn') {
      utility = seg.isRetro
        ? 'Job Change / Restructuring / Shift Back or Renegotiate'
        : 'Career Switch / New Role Commitment / Karmic Seat Shift';
    } else if (seg.graha === 'Jupiter') {
      utility =
        seg.nakshatraLord === tenthLord || seg.isRetro
          ? 'FAVORABLE JOB PLACEMENT (if seeking) + CAREER SWITCH + REVENUE OPENING'
          : 'Growth, Revenue & Promotion Blessing';
    } else if (seg.graha === tenthLord) {
      utility = seg.isRetro
        ? 'Direct 10L Contract/Offer Review & Career Switch Trigger'
        : 'Direct 10L Job-Move Execution Trigger';
    } else {
      utility = 'Unconventional Career Shift / Rapid Opportunity (Nodal)';
    }

    careerStarLines.push(
      `- ${seg.graha} [${getPlanetRoleInChart(seg.graha)}]${seg.isRetro ? ' (VAKRA/R)' : ''} | ${seg.startIso}..${seg.endIso} | ${seg.signName} L${seg.houseL}/M${seg.houseM} | Nakshatra: ${seg.nakshatra} (StarL: ${seg.nakshatraLord}) | Trigger: ${hits.join(' ; ') || `Touches L${seg.houseL}/Asp(${aspects.map(h => `L${h}`).join(',')})`} => Celestial Effect: ${utility}`
    );
  }

  // KP Transit Agreement lines if kpModel supplied
  const kpTransitAgreementLines: string[] = [];
  if (kpModel) {
    const careerSigs261011 = new Set(
      ALL_GRAHAS.filter(g => {
        const hs = kpModel.planets[g]?.allSignifiedHouses || [];
        return hs.includes(6) || hs.includes(10) || hs.includes(11) || hs.includes(2);
      })
    );
    const switchSigs359 = new Set(
      ALL_GRAHAS.filter(g => {
        const hs = kpModel.planets[g]?.allSignifiedHouses || [];
        return hs.includes(3) || hs.includes(5) || hs.includes(9);
      })
    );

    for (const seg of rawSegs) {
      if (seg.graha !== 'Jupiter' && seg.graha !== 'Saturn' && seg.graha !== 'Rahu' && seg.graha !== tenthLord) {
        continue;
      }
      const signL = SIGN_PRIMARY_LORD[seg.signIndex];
      const subHits = Array.from(seg.subLordsSet).filter(s => careerSigs261011.has(s as any));
      const starAgrees = careerSigs261011.has(seg.nakshatraLord as any);
      const signAgrees = careerSigs261011.has(signL as any);
      const isSwitch = switchSigs359.has(seg.nakshatraLord as any) || subHits.some(s => switchSigs359.has(s as any));

      if (starAgrees && subHits.length > 0) {
        kpTransitAgreementLines.push(
          `- KP TRANSIT LOCK (${seg.graha}${seg.isRetro ? ' R' : ''}): ${seg.startIso}..${seg.endIso} | ${seg.signName} (SignL:${signL}${signAgrees ? '*' : ''}) | StarL:${seg.nakshatraLord} (${seg.nakshatra}) | Career Subs Traversed:[${subHits.join(',')}] => ${isSwitch ? 'Career Switch [3,5,9] + Job/Income [2,6,10,11] Promise' : 'Job Placement & Earnings [2,6,10,11]'}`
        );
      }
    }
  }

  return { careerStarLines, kpTransitAgreementLines };
}

export function buildCelestialLoveStarTransitLines(params: {
  todayIso: string;
  lagnaIdx: number;
  moonIdx: number;
  evaluation: NatalDashaPromiseEvaluation;
  seventhLord: string;
  dkPlanet: string;
  ulLord: string;
  fifthLord: string;
  eleventhLord: string;
  kpModel?: KpChartModel;
}): {
  loveStarLines: string[];
  doubleTransitLoveLines: string[];
  kpLoveTransitLines: string[];
} {
  const {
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
  } = params;

  const seventhSummary = evaluation.planetsD1[seventhLord];
  const dkSummary = evaluation.planetsD1[dkPlanet];
  const ulSummary = evaluation.planetsD1[ulLord];
  const venusSummary = evaluation.planetsD1['Venus'];
  const jupSummary = evaluation.planetsD1['Jupiter'];
  const fifthSummary = evaluation.planetsD1[fifthLord];

  const natalLoveStars = new Map<string, string[]>();
  const addStar = (label: string, s: PlanetD1Summary | undefined) => {
    if (!s?.nakshatra) return;
    const c = toCanonicalNakshatraName(s.nakshatra);
    if (!c) return;
    const arr = natalLoveStars.get(c) || [];
    arr.push(label);
    natalLoveStars.set(c, arr);
  };
  addStar(`Natal 7L ${seventhLord}(L${seventhSummary?.hLagna})`, seventhSummary);
  addStar(`Natal DK ${dkPlanet}(L${dkSummary?.hLagna})`, dkSummary);
  addStar(`Natal UL-Lord ${ulLord}(L${ulSummary?.hLagna})`, ulSummary);
  addStar(`Natal Venus(L${venusSummary?.hLagna})`, venusSummary);
  addStar(`Natal Jupiter(L${jupSummary?.hLagna})`, jupSummary);
  addStar(`Natal 5L ${fifthLord}(L${fifthSummary?.hLagna})`, fifthSummary);

  const tracked = Array.from(new Set(['Jupiter', 'Saturn', 'Rahu', 'Ketu', seventhLord, 'Venus']));
  const rawSegs = scanNakshatraLevelGochara({
    todayIso,
    monthsHorizon: 36,
    lagnaIdx,
    moonIdx,
    trackedGrahas: tracked
  });

  const loveStarLines: string[] = [];
  for (const seg of rawSegs) {
    const hits: string[] = [];
    if (seg.nakshatraLord === seventhLord) hits.push(`SITS IN 7TH LORD (${seventhLord}) STAR`);
    if (seg.nakshatraLord === dkPlanet && dkPlanet !== seventhLord) hits.push(`Sits in DK (${dkPlanet}) Star`);
    if (seg.nakshatraLord === ulLord && ulLord !== seventhLord) hits.push(`Sits in UL Lord (${ulLord}) Star`);
    if (seg.nakshatraLord === 'Venus') hits.push('Sits in Venus (Romance Karaka) Star');
    if (seg.nakshatraLord === fifthLord) hits.push(`Sits in 5th Romance Lord (${fifthLord}) Star`);
    if (seg.nakshatraLord === eleventhLord) hits.push(`Sits in 11th Fulfillment Lord (${eleventhLord}) Star`);

    const natalHit = natalLoveStars.get(seg.nakshatra);
    if (natalHit?.length) {
      hits.push(`TRANSITS OVER NATAL STAR OF: ${natalHit.join(', ')}`);
    }

    const aspects = getAspectTargetsSigns(seg.graha, seg.signIndex).map(s => ((s - lagnaIdx + 12) % 12) + 1);
    const touchesLoveHouse = [seg.houseL, ...aspects].some(
      h => h === 7 || h === 5 || h === 11 || h === 2 || h === 1 || h === seventhSummary?.hLagna
    );

    if (seg.isRetro && (hits.length > 0 || touchesLoveHouse)) {
      hits.push('RETROGRADE (VAKRA) — Rekindling Past Bond / Relationship Re-Evaluation / Commitment Turning Point');
    }

    if (hits.length === 0 && !touchesLoveHouse) continue;

    let loveEffect = 'Meeting / Attraction Opening';
    if (seg.graha === 'Jupiter') {
      loveEffect =
        seg.nakshatraLord === seventhLord || seg.nakshatraLord === 'Venus' || seg.isRetro
          ? 'HIGHLY FAVORABLE MARRIAGE / PARTNER PLACEMENT & SERIOUS UNION OPENING'
          : 'Blessing, Growth & Long-Term Harmony Trigger';
    } else if (seg.graha === 'Saturn') {
      loveEffect = seg.isRetro
        ? 'Karmic Relationship Test / Status Re-Definition (Separates Short-Term vs Enduring)'
        : 'Structural Relationship Shift / Formal Marriage Commitment or Clean Separation';
    } else if (seg.graha === seventhLord || seg.graha === 'Venus') {
      loveEffect = 'Fast Romance / First Meeting / Active Date Pull';
    } else {
      loveEffect = 'Magnetism, Sudden Encounter, or Cross-Cultural Attraction';
    }

    loveStarLines.push(
      `- ${seg.graha}${seg.isRetro ? ' (VAKRA/R)' : ''} | ${seg.startIso}..${seg.endIso} | ${seg.signName} L${seg.houseL}/M${seg.houseM} | Nakshatra: ${seg.nakshatra} (StarL: ${seg.nakshatraLord}) | Trigger: ${hits.join(' ; ') || `Aspects ${aspects.map(h => `L${h}`).join(',')}`} => Celestial Love Effect: ${loveEffect}`
    );
  }

  // Double Transit (Jupiter + Saturn) on Love/Marriage pivot houses (7th, 5th, 11th, Natal 7L Seat, 1st)
  const ulArudha = evaluation.arudhas.find(a => a.label.startsWith('UL'));
  const doubleTargets = Array.from(
    new Set([7, 5, 11, seventhSummary?.hLagna || 7, 1, ulArudha?.hL || 7])
  ).filter(h => h >= 1 && h <= 12);

  const startMs = new Date(`${todayIso}T12:00:00Z`).getTime();
  const endDt = new Date(`${todayIso}T12:00:00Z`);
  endDt.setUTCMonth(endDt.getUTCMonth() + 36);
  const endMs = endDt.getTime();
  const STEP_MS = 5 * 24 * 60 * 60 * 1000;

  interface OpenDT {
    houseL: number;
    startIso: string;
    endIso: string;
    detail: string;
  }
  const openByH = new Map<number, OpenDT | null>();
  const finishedDT: OpenDT[] = [];
  for (const h of doubleTargets) openByH.set(h, null);

  for (let ms = startMs; ms <= endMs; ms += STEP_MS) {
    const dt = new Date(ms);
    const iso = dt.toISOString().slice(0, 10);
    const jPos = getGrahaTransitPosition('Jupiter', dt, lagnaIdx, moonIdx);
    const sPos = getGrahaTransitPosition('Saturn', dt, lagnaIdx, moonIdx);
    const jTouched = new Set([
      jPos.relative_to_natal_lagna.house_number,
      ...getAspectTargetsSigns('Jupiter', jPos.transit_rashi_index).map(s => ((s - lagnaIdx + 12) % 12) + 1)
    ]);
    const sTouched = new Set([
      sPos.relative_to_natal_lagna.house_number,
      ...getAspectTargetsSigns('Saturn', sPos.transit_rashi_index).map(s => ((s - lagnaIdx + 12) % 12) + 1)
    ]);

    for (const h of doubleTargets) {
      const hit = jTouched.has(h) && sTouched.has(h);
      const cur = openByH.get(h);
      if (hit) {
        const detail = `Jup(${jPos.transit_rashi_name.split(' ')[0]} L${jPos.relative_to_natal_lagna.house_number}) + Sat(${sPos.transit_rashi_name.split(' ')[0]} L${sPos.relative_to_natal_lagna.house_number})`;
        if (!cur) {
          openByH.set(h, { houseL: h, startIso: iso, endIso: iso, detail });
        } else {
          cur.endIso = iso;
          cur.detail = detail;
        }
      } else if (cur) {
        finishedDT.push(cur);
        openByH.set(h, null);
      }
    }
  }
  for (const h of doubleTargets) {
    const cur = openByH.get(h);
    if (cur) finishedDT.push(cur);
  }
  finishedDT.sort((a, b) => a.startIso.localeCompare(b.startIso) || a.houseL - b.houseL);
  const doubleTransitLoveLines = finishedDT.map(
    w => `- ${w.startIso}..${w.endIso} | MARRIAGE/LOVE DOUBLE TRANSIT on L${w.houseL} => ${w.detail}`
  );

  // KP Love Transit Agreement
  const kpLoveTransitLines: string[] = [];
  if (kpModel) {
    const marriageSigs25711 = new Set(
      ALL_GRAHAS.filter(g => {
        const hs = kpModel.planets[g]?.allSignifiedHouses || [];
        return hs.includes(7) || hs.includes(2) || hs.includes(11) || hs.includes(5);
      })
    );
    for (const seg of rawSegs) {
      if (seg.graha !== 'Jupiter' && seg.graha !== 'Saturn' && seg.graha !== 'Rahu' && seg.graha !== 'Venus') {
        continue;
      }
      const signL = SIGN_PRIMARY_LORD[seg.signIndex];
      const subHits = Array.from(seg.subLordsSet).filter(s => marriageSigs25711.has(s as any));
      const starAgrees = marriageSigs25711.has(seg.nakshatraLord as any);
      if (starAgrees && subHits.length > 0) {
        kpLoveTransitLines.push(
          `- KP LOVE/MARRIAGE TRANSIT LOCK (${seg.graha}${seg.isRetro ? ' R' : ''}): ${seg.startIso}..${seg.endIso} | ${seg.signName} (SignL:${signL}) | StarL:${seg.nakshatraLord} (${seg.nakshatra}) | Love Subs Traversed:[${subHits.join(',')}] => Joint Agreement for [2, 5, 7, 11]`
        );
      }
    }
  }

  return { loveStarLines, doubleTransitLoveLines, kpLoveTransitLines };
}

// ============================================================================
// KP-ONLY GENERAL LIFE PREDICTION ENGINE (MONEY CAPABILITY, EARNING, STATUS, HEALTH)
// Strict KP System ONLY: 12 Bhava Cuspal Sub-Lords, 4-Step ABCD (S1..S4),
// Untenanted Priority, Nodal Agents (Rahu/Ketu), DBA (MD > AD > PD).
// ============================================================================

export interface KpDbaWindowSummary {
  mdIndex: number;
  adIndex: number;
  mdLord: string;
  adLord: string;
  startDate: string;
  endDate: string;
  horizon: 'active' | 'upcoming' | 'past';
  isPast: boolean;
  kpScore: number;
  kpAgreementNote: string;
  topPdNote: string;
}

export interface KpGeneralDomainsEvaluation {
  moneyCapabilityBand: 'Strong' | 'Medium' | 'Weak';
  moneyCapabilityScore: number;
  moneyHeadline: string;
  moneyDetail: string;
  statusBand: 'Strong' | 'Medium' | 'Weak';
  statusHeadline: string;
  statusDetail: string;
  healthBand: 'Strong' | 'Medium' | 'Weak';
  healthHeadline: string;
  healthDetail: string;
  propertyHeadline: string;
  marriageHeadline: string;
  moneyTopPeriods: KpDbaWindowSummary[];
  statusTopPeriods: KpDbaWindowSummary[];
  healthWatchPeriods: KpDbaWindowSummary[];
  propertyTopPeriods: KpDbaWindowSummary[];
  marriageTopPeriods: KpDbaWindowSummary[];
}

function getKpCslSummary(kp: KpChartModel, cuspNum: number): {
  cusp: KpCuspInfo | undefined;
  subLord: string;
  starLord: string;
  subSubLord: string;
  allHouses: number[];
  strongHouses: number[];
  untenanted: boolean;
} {
  const cusp = kp.cusps.find(c => c.cuspNumber === cuspNum);
  const subLord = cusp?.subLord || 'Moon';
  const sig = kp.planets[subLord];
  return {
    cusp,
    subLord,
    starLord: sig?.starLord || cusp?.starLord || 'Moon',
    subSubLord: cusp?.subSubLord || subLord,
    allHouses: sig?.allSignifiedHouses || [],
    strongHouses: sig?.strongSignifiedHouses || [],
    untenanted: Boolean(sig?.untenanted)
  };
}

function scoreKpPlanetForDomain(
  kp: KpChartModel,
  planet: string,
  favorable: number[],
  adverse: number[]
): { score: number; favHits: number[]; advHits: number[]; isStrong: boolean } {
  const sig = kp.planets[planet];
  if (!sig) return { score: 45, favHits: [], advHits: [], isStrong: false };
  const strongSet = new Set(sig.strongSignifiedHouses);
  const favHits = favorable.filter(h => sig.allSignifiedHouses.includes(h));
  const advHits = adverse.filter(h => sig.allSignifiedHouses.includes(h));

  let s = 48;
  for (const h of favHits) {
    s += strongSet.has(h) ? 14 : 9;
  }
  for (const h of advHits) {
    s -= strongSet.has(h) ? 11 : 6;
  }
  if (sig.untenanted && favHits.length > 0) s += 6;
  return {
    score: Math.max(15, Math.min(96, Math.round(s))),
    favHits,
    advHits,
    isStrong: favHits.some(h => strongSet.has(h))
  };
}

function rankKpDomainWindows(params: {
  kp: KpChartModel;
  lifetimeEval: LifetimeNatalEvaluation;
  dashaTree: NatalMdOption[];
  favorable: number[];
  adverse: number[];
  referenceIso: string;
  limit?: number;
}): KpDbaWindowSummary[] {
  const { kp, lifetimeEval, dashaTree, favorable, adverse, referenceIso, limit = 6 } = params;

  const pdPool = new Map<string, Array<{ pdIndex: number; pdLord: string; startDate: string; endDate: string; kpScore: number }>>();
  for (const md of dashaTree) {
    for (const ad of md.antardashas) {
      const pds = (ad.pds || []).map(pd => {
        const sc = scoreKpPlanetForDomain(kp, pd.cleanPdLord, favorable, adverse);
        return {
          pdIndex: pd.index,
          pdLord: pd.cleanPdLord,
          startDate: pd.startDate,
          endDate: pd.endDate,
          kpScore: sc.score
        };
      });
      pds.sort((a, b) => b.kpScore - a.kpScore);
      pdPool.set(`${md.index}-${ad.index}`, pds.slice(0, 3));
    }
  }

  const allWindows: KpDbaWindowSummary[] = lifetimeEval.chronologicalAds.map(ad => {
    const mdRes = scoreKpPlanetForDomain(kp, ad.mdLord, favorable, adverse);
    const adRes = scoreKpPlanetForDomain(kp, ad.adLord, favorable, adverse);
    // KP DBA weight: AD carries strongest event delivery (50%), MD gives base promise (35%), joint synergy (15%)
    const jointFav = Array.from(new Set([...mdRes.favHits, ...adRes.favHits]));
    const jointAdv = Array.from(new Set([...mdRes.advHits, ...adRes.advHits]));
    const synergyBonus = mdRes.favHits.length > 0 && adRes.favHits.length > 0 ? 8 : 0;
    const kpScore = Math.max(
      18,
      Math.min(97, Math.round(mdRes.score * 0.38 + adRes.score * 0.54 + synergyBonus))
    );
    const horizon: 'active' | 'upcoming' | 'past' =
      ad.endDate < referenceIso ? 'past' : ad.startDate <= referenceIso ? 'active' : 'upcoming';

    const topPds = pdPool.get(`${ad.mdIndex}-${ad.adIndex}`) || [];
    const topPdNote = topPds.length
      ? topPds.map(p => `PD#${p.pdIndex} ${p.pdLord} (${p.startDate}..${p.endDate}, ${p.kpScore}%)`).join('; ')
      : 'See AD sub-tree';

    return {
      mdIndex: ad.mdIndex,
      adIndex: ad.adIndex,
      mdLord: ad.mdLord,
      adLord: ad.adLord,
      startDate: ad.startDate,
      endDate: ad.endDate,
      horizon,
      isPast: horizon === 'past',
      kpScore,
      kpAgreementNote: `MD(${ad.mdLord})->[${mdRes.favHits.join(',') || '-'}] | AD(${ad.adLord})->[${adRes.favHits.join(',') || '-'}]${
        jointAdv.length ? ` | Drain/Friction:[${jointAdv.join(',')}]` : ''
      } (Joint [${jointFav.join(',') || '-'}])`,
      topPdNote
    };
  });

  // Strict Upcoming / Active FIRST, Past LAST ordering (sorted by KP score within each bucket)
  const activeOrUpcoming = allWindows
    .filter(w => !w.isPast)
    .sort((a, b) => b.kpScore - a.kpScore || a.startDate.localeCompare(b.startDate));
  const past = allWindows
    .filter(w => w.isPast)
    .sort((a, b) => b.kpScore - a.kpScore || a.startDate.localeCompare(b.startDate));

  return [...activeOrUpcoming.slice(0, Math.max(4, limit - 2)), ...past.slice(0, 2)].slice(0, limit);
}

export function evaluateKpGeneralDomains(
  kp: KpChartModel,
  lifetimeEval: LifetimeNatalEvaluation,
  dashaTree: NatalMdOption[] = []
): KpGeneralDomainsEvaluation {
  const refIso = lifetimeEval.referenceDateIso || new Date().toISOString().slice(0, 10);

  // 1. MONEY CAPABILITY & EARNING ([2, 6, 10, 11] inflow vs [5, 8, 12] drain)
  const csl2 = getKpCslSummary(kp, 2);
  const csl11 = getKpCslSummary(kp, 11);
  const csl6 = getKpCslSummary(kp, 6);
  const csl10 = getKpCslSummary(kp, 10);

  const moneySubScores = [
    scoreKpPlanetForDomain(kp, csl2.subLord, [2, 6, 10, 11], [5, 8, 12]).score,
    scoreKpPlanetForDomain(kp, csl11.subLord, [2, 6, 10, 11], [5, 8, 12]).score,
    scoreKpPlanetForDomain(kp, csl6.subLord, [2, 6, 10, 11], [5, 8, 12]).score,
    scoreKpPlanetForDomain(kp, csl10.subLord, [2, 6, 10, 11], [5, 8, 12]).score
  ];
  const moneyCapabilityScore = Math.round(moneySubScores.reduce((a, b) => a + b, 0) / moneySubScores.length);
  const moneyCapabilityBand: 'Strong' | 'Medium' | 'Weak' =
    moneyCapabilityScore >= 68 ? 'Strong' : moneyCapabilityScore >= 48 ? 'Medium' : 'Weak';

  const moneyHeadline = `2nd CSL ${csl2.subLord} [${csl2.allHouses.join(',')}] · 11th CSL ${csl11.subLord} [${csl11.allHouses.join(',')}]`;
  const moneyDetail = `Wealth Capability ${moneyCapabilityScore}% (${moneyCapabilityBand}) — 2nd CSL ${csl2.subLord} (Star:${csl2.starLord}) -> [${csl2.allHouses.join(',') || '-'}]; 11th CSL ${csl11.subLord} (Star:${csl11.starLord}) -> [${csl11.allHouses.join(',') || '-'}]; 6th CSL ${csl6.subLord} -> [${csl6.allHouses.join(',') || '-'}].`;

  // 2. STATUS, RANK & RISE ([1, 9, 10, 11])
  const csl1 = getKpCslSummary(kp, 1);
  const csl9 = getKpCslSummary(kp, 9);
  const statusScore = Math.round(
    (scoreKpPlanetForDomain(kp, csl1.subLord, [1, 9, 10, 11], [6, 8, 12]).score +
      scoreKpPlanetForDomain(kp, csl9.subLord, [1, 9, 10, 11], [6, 8, 12]).score +
      scoreKpPlanetForDomain(kp, csl10.subLord, [1, 9, 10, 11], [8, 12]).score +
      scoreKpPlanetForDomain(kp, csl11.subLord, [1, 9, 10, 11], [8, 12]).score) /
      4
  );
  const statusBand: 'Strong' | 'Medium' | 'Weak' =
    statusScore >= 66 ? 'Strong' : statusScore >= 48 ? 'Medium' : 'Weak';
  const statusHeadline = `1st CSL ${csl1.subLord} · 9th CSL ${csl9.subLord} · 10th CSL ${csl10.subLord}`;
  const statusDetail = `Status & Authority ${statusScore}% (${statusBand}) — 1st CSL ${csl1.subLord} -> [${csl1.allHouses.join(',') || '-'}], 9th CSL ${csl9.subLord} -> [${csl9.allHouses.join(',') || '-'}], 10th CSL ${csl10.subLord} -> [${csl10.allHouses.join(',') || '-'}].`;

  // 3. HEALTH, VITALITY & VULNERABILITIES ([1, 5, 11] recovery vs [1, 6, 8, 12] + Maraka [2, 7] risk)
  const csl8 = getKpCslSummary(kp, 8);
  const csl12 = getKpCslSummary(kp, 12);
  const vitalityScore = scoreKpPlanetForDomain(kp, csl1.subLord, [1, 5, 11, 9], [6, 8, 12]).score;
  const riskOverlapCount = [csl1, csl6, csl8, csl12].filter(
    c => c.allHouses.includes(6) || c.allHouses.includes(8) || c.allHouses.includes(12)
  ).length;
  const healthBand: 'Strong' | 'Medium' | 'Weak' =
    vitalityScore >= 66 && riskOverlapCount <= 2 ? 'Strong' : vitalityScore >= 46 ? 'Medium' : 'Weak';
  const healthHeadline = `1st CSL ${csl1.subLord} [${csl1.allHouses.join(',')}] · 6th CSL ${csl6.subLord} · 8th CSL ${csl8.subLord}`;
  const healthDetail = `Vitality ${vitalityScore}% (${healthBand}) — 1st CSL ${csl1.subLord} -> [${csl1.allHouses.join(',') || '-'}]; 6th CSL ${csl6.subLord} -> [${csl6.allHouses.join(',') || '-'}]; 8th CSL ${csl8.subLord} -> [${csl8.allHouses.join(',') || '-'}]; 12th CSL ${csl12.subLord} -> [${csl12.allHouses.join(',') || '-'}].`;

  // 4. PROPERTY & MARRIAGE CSL SNAPSHOTS
  const csl4 = getKpCslSummary(kp, 4);
  const csl7 = getKpCslSummary(kp, 7);
  const propertyHeadline = `4th CSL ${csl4.subLord} -> [${csl4.allHouses.join(',') || '-'}] · 11th CSL ${csl11.subLord} -> [${csl11.allHouses.join(',') || '-'}]`;
  const marriageHeadline = `7th CSL ${csl7.subLord} -> [${csl7.allHouses.join(',') || '-'}] · 11th CSL ${csl11.subLord} -> [${csl11.allHouses.join(',') || '-'}]`;

  const moneyTopPeriods = rankKpDomainWindows({
    kp,
    lifetimeEval,
    dashaTree,
    favorable: [2, 6, 10, 11],
    adverse: [5, 8, 12],
    referenceIso: refIso,
    limit: 6
  });
  const statusTopPeriods = rankKpDomainWindows({
    kp,
    lifetimeEval,
    dashaTree,
    favorable: [1, 9, 10, 11],
    adverse: [8, 12],
    referenceIso: refIso,
    limit: 6
  });
  const healthWatchPeriods = rankKpDomainWindows({
    kp,
    lifetimeEval,
    dashaTree,
    favorable: [6, 8, 12, 2, 7],
    adverse: [5, 11],
    referenceIso: refIso,
    limit: 6
  });
  const propertyTopPeriods = rankKpDomainWindows({
    kp,
    lifetimeEval,
    dashaTree,
    favorable: [4, 11, 12, 2],
    adverse: [3, 8],
    referenceIso: refIso,
    limit: 6
  });
  const marriageTopPeriods = rankKpDomainWindows({
    kp,
    lifetimeEval,
    dashaTree,
    favorable: [2, 5, 7, 11],
    adverse: [1, 6, 10, 12],
    referenceIso: refIso,
    limit: 6
  });

  return {
    moneyCapabilityBand,
    moneyCapabilityScore,
    moneyHeadline,
    moneyDetail,
    statusBand,
    statusHeadline,
    statusDetail,
    healthBand,
    healthHeadline,
    healthDetail,
    propertyHeadline,
    marriageHeadline,
    moneyTopPeriods,
    statusTopPeriods,
    healthWatchPeriods,
    propertyTopPeriods,
    marriageTopPeriods
  };
}

export function buildKpGeneralTransitAgreementLines(params: {
  todayIso: string;
  lagnaIdx: number;
  moonIdx: number;
  kpModel: KpChartModel;
}): string[] {
  const { todayIso, lagnaIdx, moonIdx, kpModel } = params;
  const rawSegs = scanNakshatraLevelGochara({
    todayIso,
    monthsHorizon: 36,
    lagnaIdx,
    moonIdx,
    trackedGrahas: ['Jupiter', 'Saturn', 'Rahu', 'Ketu']
  });

  const moneySigs = new Set(
    ALL_GRAHAS.filter(g => {
      const hs = kpModel.planets[g]?.allSignifiedHouses || [];
      return hs.includes(2) || hs.includes(11) || hs.includes(10) || hs.includes(6);
    })
  );
  const statusSigs = new Set(
    ALL_GRAHAS.filter(g => {
      const hs = kpModel.planets[g]?.allSignifiedHouses || [];
      return hs.includes(10) || hs.includes(11) || hs.includes(9) || hs.includes(1);
    })
  );
  const healthSigs = new Set(
    ALL_GRAHAS.filter(g => {
      const hs = kpModel.planets[g]?.allSignifiedHouses || [];
      return hs.includes(6) || hs.includes(8) || hs.includes(12);
    })
  );

  const lines: string[] = [];
  for (const seg of rawSegs) {
    const signL = SIGN_PRIMARY_LORD[seg.signIndex];
    const subMoney = Array.from(seg.subLordsSet).filter(s => moneySigs.has(s as any));
    const subStatus = Array.from(seg.subLordsSet).filter(s => statusSigs.has(s as any));
    const subHealth = Array.from(seg.subLordsSet).filter(s => healthSigs.has(s as any));

    const tags: string[] = [];
    if (moneySigs.has(seg.nakshatraLord as any) && subMoney.length > 0) {
      tags.push(`MONEY[2,6,10,11] StarL:${seg.nakshatraLord} Subs:[${subMoney.join(',')}]`);
    }
    if (statusSigs.has(seg.nakshatraLord as any) && subStatus.length > 0) {
      tags.push(`STATUS[1,9,10,11] StarL:${seg.nakshatraLord} Subs:[${subStatus.join(',')}]`);
    }
    if (healthSigs.has(seg.nakshatraLord as any) && subHealth.length > 0 && (seg.graha === 'Saturn' || seg.graha === 'Rahu' || seg.graha === 'Ketu')) {
      tags.push(`HEALTH-CAUTION[6,8,12] StarL:${seg.nakshatraLord} Subs:[${subHealth.join(',')}]`);
    }

    if (tags.length > 0) {
      lines.push(
        `- KP TRANSIT (${seg.graha}${seg.isRetro ? ' R' : ''}): ${seg.startIso}..${seg.endIso} | ${seg.signName} (SignL:${signL}) | ${seg.nakshatra} (StarL:${seg.nakshatraLord}) | ${tags.join(' || ')}`
      );
    }
  }
  return lines.slice(0, 60);
}

export function buildKpGeneralLifetimePrompt(params: {
  evaluation: NatalDashaPromiseEvaluation;
  lifetimeEval: LifetimeNatalEvaluation;
  dashaTree: NatalMdOption[];
  kpModel: KpChartModel;
  kpDomains: KpGeneralDomainsEvaluation;
  includeKpTransits: boolean;
  focusQuestion?: string;
  todayIso?: string;
}): NatalDashaPromptResult {
  const {
    evaluation,
    lifetimeEval,
    dashaTree,
    kpModel,
    kpDomains,
    includeKpTransits,
    focusQuestion,
    todayIso = new Date().toISOString().slice(0, 10)
  } = params;

  const formatDbaBlock = (title: string, rows: KpDbaWindowSummary[], metricLabel: string) => {
    const lines = rows.map(
      (r, i) =>
        `  #${i + 1} [${r.horizon.toUpperCase()}] ${r.mdLord} MD > ${r.adLord} AD (${r.startDate}..${r.endDate}) | ${metricLabel}: ${r.kpScore}% | ${r.kpAgreementNote} | Top PDs: ${r.topPdNote}`
    );
    return `${title}:\n${lines.join('\n') || '  (None computed)'}`;
  };

  const fullTimelineLines: string[] = [];
  for (const ad of lifetimeEval.chronologicalAds) {
    const mdSig = kpModel.planets[ad.mdLord];
    const adSig = kpModel.planets[ad.adLord];
    const tag = ad.horizon === 'active' ? 'ACTIVE' : ad.horizon === 'upcoming' ? 'UPCOMING' : 'PAST';
    fullTimelineLines.push(
      `- [${tag}] ${ad.mdLord} MD > ${ad.adLord} AD (${ad.startDate}..${ad.endDate}) | MD->[${mdSig?.allSignifiedHouses.join(',') || '-'}] | AD->[${adSig?.allSignifiedHouses.join(',') || '-'}]`
    );
  }

  const systemInstruction =
    'You are a master Krishnamurti Paddhati (KP Astrology) astrologer. Produce an ultra-precise, deeply practical General Lifetime & Life Overview prediction strictly using the KP System ONLY (12 Bhava Cuspal Sub-Lords, Planet -> Star-Lord -> Sub-Lord -> Sub-Sub Lord, 4-Step ABCD House Significations S1..S4, Untenanted Planet Priority, Rahu/Ketu Nodal Agents, and Vimshottari MD > AD > PD DBA Hierarchy). STRICT RULE: Do NOT use Parashara Yogas, Ashtakavarga/SAV/BAV, Shadbala, Divisional Vargas (D9/D10), or Jaimini Karakas/Arudhas anywhere in this KP-only report. Always present Upcoming & Active periods FIRST and Past/Elapsed periods LAST. Mark every predictive claim explicitly with [Strong], [Medium], or [Weak]. Never fabricate any planetary longitudes, sub-lords, or dates outside the supplied data.';

  const transitLines = includeKpTransits
    ? buildKpGeneralTransitAgreementLines({
        todayIso,
        lagnaIdx: evaluation.lagnaIdx,
        moonIdx: evaluation.moonIdx,
        kpModel
      })
    : [];

  const blocks: string[] = [
    `[PERSON & BIRTH METADATA — KP SYSTEM ONLY]\nPerson ID: ${evaluation.personId} | Name: ${evaluation.profile?.person_name || evaluation.personId}\nReference Date (Today): ${todayIso}\nKP Lagna Anchor: ${kpModel.lagnaInfo.signName} ${kpModel.lagnaInfo.degInSignStr} (StarL: ${kpModel.lagnaInfo.starLord} | SubL: ${kpModel.lagnaInfo.subLord} | SubSub: ${kpModel.lagnaInfo.subSubLord})\nMoon Rashi / Star: ${evaluation.moonSign} / ${evaluation.janmaStar}\nTransit Inclusion Mode: ${includeKpTransits ? 'KP TRANSIT SIGN-STAR-SUB LOCKS INCLUDED (36-Month Gochara)' : 'ZERO TRANSITS (PURELY NATAL KP + DBA ONLY)'}`,

    `[KP 12 CUSPS, STAR/SUB-LORDS & 4-STEP ABCD SIGNIFICATORS]\n${formatKpModelBlocks(kpModel)}`,

    [
      '[KP GENERAL PREDICTION SCORECARD: MONEY CAPABILITY, EARNING, STATUS & HEALTH]',
      `1. MONEY CAPABILITY & WEALTH ACCUMULATION: ${kpDomains.moneyDetail}`,
      `2. STATUS, POSITION & AUTHORITY RISE: ${kpDomains.statusDetail}`,
      `3. HEALTH, VITALITY & DISEASE VULNERABILITY: ${kpDomains.healthDetail}`,
      `4. PROPERTY & FIXED ASSETS BASELINE: ${kpDomains.propertyHeadline}`,
      `5. MARRIAGE & PARTNERSHIP BASELINE: ${kpDomains.marriageHeadline}`,
      '',
      formatDbaBlock('A. KP MONEY & EARNING PERIODS ([2, 6, 10, 11] vs [5, 8, 12] Drain — Upcoming First, Past Last)', kpDomains.moneyTopPeriods, 'KP Earning %'),
      '',
      formatDbaBlock('B. KP STATUS, RANK & PEAK RISE PERIODS ([1, 9, 10, 11] — Upcoming First, Past Last)', kpDomains.statusTopPeriods, 'KP Status %'),
      '',
      formatDbaBlock('C. KP HEALTH WATCH-OUT & RECOVERY CORRIDORS ([1, 6, 8, 12] + Maraka [2, 7] — Upcoming First, Past Last)', kpDomains.healthWatchPeriods, 'KP Health Watch %'),
      '',
      formatDbaBlock('D. KP PROPERTY & MARRIAGE WINDOWS (Upcoming First, Past Last)', [...kpDomains.propertyTopPeriods.slice(0, 3), ...kpDomains.marriageTopPeriods.slice(0, 3)], 'KP Window %')
    ].join('\n'),

    `[KP VIMSHOTTARI DBA STREAM (${lifetimeEval.chronologicalAds.length} ADs Across ${dashaTree.length} Mahadashas)]\n${fullTimelineLines.join('\n')}`
  ];

  if (includeKpTransits) {
    blocks.push(
      `[KP TRANSIT SIGN-STAR-SUB AGREEMENT (NEXT 36 MONTHS FROM ${todayIso})]\n${
        transitLines.length > 0 ? transitLines.join('\n') : '(No high-agreement Jupiter/Saturn/Node locks triggered in window)'
      }`
    );
  }

  blocks.push(
    [
      '[KP-ONLY TASK & RULES]',
      '1. Apply pure Krishnamurti Paddhati (KP) judgement ONLY: evaluate each question via its primary Bhava Cuspal Sub-Lord (CSL) and what the CSL signifies via its Star-Lord (Steps 1 & 3 — primary source of results), itself (Steps 2 & 4), and its own Sub-Lord (confirming quality/delivery). Respect Untenanted Planet direct priority and Rahu/Ketu nodal agent chains.',
      '2. NO Parashara yogas, NO Ashtakavarga/SAV/Shadbala, NO D9/D10 divisional rules, and NO Jaimini Karakas/Arudhas.',
      includeKpTransits
        ? '3. Use the supplied [KP TRANSIT SIGN-STAR-SUB AGREEMENT] to lock exact Gochara delivery windows where Sign-Lord + Star-Lord + Sub-Lord agree with active DBA lords.'
        : '3. STRICTLY ZERO TRANSITS: base every timing call solely on KP Cuspal Sub-Lords + Vimshottari MD > AD > PD DBA windows.',
      '4. Order every ranked list Upcoming & Active FIRST, and Past/Elapsed LAST. Tag every predictive judgement [Strong], [Medium], or [Weak].'
    ].join('\n'),

    [
      '[OUTPUT STRUCTURE]',
      'Respond in clean, publication-grade Markdown prose and pipe tables (NO JSON fences, NO raw HTML tags like <br> or <b>). Leave blank lines before/after headings, lists, and tables. Deliver ALL 6 sections below thoroughly:',
      '',
      '### 1. Native\'s Capability to Earn & Accumulate Money (KP Wealth Promise)',
      '- Judge the **2nd CSL** (accumulated wealth & cash inflow), **11th CSL** (gains & liquid surplus), **6th CSL** (earning via service/effort/loans), **10th CSL** (professional income), and **5th/9th/12th CSL** links ([2, 6, 10, 11] inflow vs [5, 8, 12] drain/speculation/loss).',
      '- Explicitly answer: How capable is this native at earning and holding onto money? What kind of income/revenue streams work best under their KP Sub-Lords (salaried, business, consulting, assets, commissions)? Mark capability [Strong], [Medium], or [Weak].',
      '',
      '### 2. KP Money & Earning Periods (Exact MD > AD > PD Windows — Upcoming First, Past Last)',
      '- Provide a ranked table and breakdown of the **strongest Money & Earning Periods** across life (Upcoming/Active first, Past last), naming exact `MD > AD > PD` dates and explaining how each lord connects `[2, 6, 10, 11]` via its Star-Lord & Sub-Lord.',
      '- Also note any money-drain/expense watch periods (`[5, 8, 12]` without `[2, 11]`).',
      '',
      '### 3. Status, Position & Peak Rise (1st, 9th, 10th & 11th CSLs)',
      '- Judge social/professional status, authority, leadership standing, and recognition via **1st CSL**, **9th CSL**, **10th CSL**, and **11th CSL** connecting `[1, 9, 10, 11]`.',
      '- Detail the native\'s peak status ceiling and exact `MD > AD > PD` windows for rise, promotion, or reputation surge (Upcoming/Active first, Past last).',
      '',
      '### 4. Health, Vitality & Vulnerability Corridors (1st, 6th, 8th & 12th CSLs)',
      '- Judge constitutional immunity via **1st CSL** (`[1, 5, 11]` recovery/vitality vs `[6, 8, 12]` vulnerability) alongside **6th CSL** (acute/treatable issues), **8th CSL** (chronic/surgical/sudden strain), **12th CSL** (hospitalization/sleep/exhaustion), and Maraka `[2, 7]`.',
      '- Provide exact caution `MD > AD > PD` corridors (Upcoming/Active first, Past last) and KP healing/recovery windows (`[1, 5, 11]`).',
      '',
      '### 5. Overall Life Lifeline, Marriage & Property Snapshot (KP Only)',
      '- Summarize the chronological Early / Middle / Later Life lifeline across the Mahadashas, plus brief KP-only findings on **Marriage (`7th CSL -> [2, 5, 7, 11]`)** and **Property/Home (`4th CSL -> [4, 11, 12]`)**.',
      includeKpTransits
        ? '- Include a subsection highlighting exact **KP Transit Sign-Star-Sub Locks (Next 36 Months)** activating Money, Status, or Health.'
        : '',
      '',
      '### 6. KP Master Summary Matrix & DBA Schedule',
      '- Provide a clean Markdown pipe table (`| Life Domain | Primary KP CSLs | Signified Houses (4-Step) | Strength Tag | Best Upcoming MD > AD > PD Windows |`) covering Money Capability, Peak Earning, Status/Authority, Health/Recovery, Property, and Marriage.'
    ]
      .filter(Boolean)
      .join('\n'),

    `[FOCUS QUESTION]\n${
      focusQuestion?.trim()
        ? focusQuestion.trim()
        : 'Deliver a complete KP-Only General Prediction covering the native\'s capability to get & keep money, best Money & Earning Periods, Status & Rise, Health & Vulnerabilities, and Overall Life Lifeline (Upcoming/Active first, Past last).'
    }`
  );

  const prompt = blocks.join('\n\n');
  return {
    prompt,
    systemInstruction,
    scope: 'general_lifetime',
    scopeLabel: includeKpTransits
      ? 'KP System Only — General Overview (Money, Status, Health + KP Transits)'
      : 'KP System Only — Lifetime General Predictions (Zero Transits)',
    sectionSummary: blocks.map((blk, idx) => ({
      tag: `KP_${idx + 1}`,
      label: blk.split('\n')[0] || `KP Block ${idx + 1}`,
      lines: blk.split('\n').length
    })),
    charCount: prompt.length,
    approxTokens: Math.round(prompt.length / 4),
    zeroTransitsVerified: !includeKpTransits
  };
}

export function buildKpGeneralFollowUpPrompt(params: {
  basePrompt: string;
  baseSystemInstruction: string;
  priorReportMarkdown: string;
  priorFollowUps?: Array<{ question: string; answerMarkdown: string }>;
  followUpQuestion: string;
  includeKpTransits: boolean;
  providerLabel: string;
}): { prompt: string; systemInstruction: string } {
  const {
    basePrompt,
    baseSystemInstruction,
    priorReportMarkdown,
    priorFollowUps = [],
    followUpQuestion,
    includeKpTransits,
    providerLabel
  } = params;

  const outMarker = '\n\n[OUTPUT STRUCTURE]\n';
  const outIdx = basePrompt.indexOf(outMarker);
  const coreBasePrompt = outIdx >= 0 ? basePrompt.slice(0, outIdx) : basePrompt;

  const extraBlocks: string[] = [
    `[GENERATED KP-ONLY GENERAL REPORT — ${providerLabel.toUpperCase()}]\n${priorReportMarkdown.trim()}`
  ];

  if (priorFollowUps.length > 0) {
    extraBlocks.push(
      `[PRIOR KP FOLLOW-UP CLARIFICATIONS]\n${priorFollowUps
        .map((t, i) => `Follow-Up Q${i + 1}: ${t.question.trim()}\nFollow-Up A${i + 1}:\n${t.answerMarkdown.trim()}`)
        .join('\n\n---\n\n')}`
    );
  }

  extraBlocks.push(
    `[OUTPUT STRUCTURE]\nRespond in clean Markdown prose and pipe tables (NO JSON fences, NO raw HTML tags). Strictly use KP System ONLY (12 Bhava Cuspal Sub-Lords, Star-Lord -> Sub-Lord -> Sub-Sub Lord, 4-Step ABCD S1..S4, Untenanted rules, Vimshottari MD > AD > PD${
      includeKpTransits ? ', and supplied KP Transit locks' : ', and ZERO Gochara transits'
    }). DO NOT bring in Parashara Yogas, SAV/BAV, Shadbala, D9/D10, or Jaimini.\n### 1. Direct KP Clarification & Verdict ([Strong] / [Medium] / [Weak])\n### 2. KP Cuspal Sub-Lord, 4-Step ABCD & Exact MD > AD > PD Proof (Upcoming First, Past Last)\n### 3. Practical Takeaways`,
    `[FOLLOW-UP QUESTION]\n${followUpQuestion.trim()}`
  );

  return {
    prompt: [coreBasePrompt, ...extraBlocks].join('\n\n'),
    systemInstruction: baseSystemInstruction
  };
}

