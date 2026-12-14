import {
  getGrahaTransitPosition,
  NAKSHATRAS,
  toCanonicalNakshatraName
} from '../data/transitEphemeris';
import {
  computeKpEphemerisSnapshotFromBirth,
  RASHI_NAMES_V1
} from '../natal_v1/ephemerisEngine';
import {
  matchOfflineCity,
  resolvePlaceOffline
} from '../natal_v1/citiesTzData';
import type { KpEphemerisSnapshotV1, ResolvedPlaceLocation } from '../natal_v1/types';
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

export interface KpCslPromiseVerdict {
  cuspNumber: number;
  subLord: string;
  starLord: string;
  subSubLord: string;
  allHouses: number[];
  strongHouses: number[];
  untenanted: boolean;
  rating: 'Strong' | 'Mixed' | 'Weak';
  reason: string;
}

export interface KpChartModel {
  lagnaInfo: KpStarSubInfo;
  cuspSystem: 'placidus' | 'equal_fallback_missing_tob';
  ayanamsaLabel: string;
  hasExactPlacidus: boolean;
  missingBirthDataWarning?: string;
  cuspBasisNote: string;
  cusps: KpCuspInfo[];
  planets: Record<string, KpPlanetSignification>;
  careerPromiseVerdict: KpCslPromiseVerdict;
  lovePromiseVerdict: KpCslPromiseVerdict;
  propertyPromiseVerdict: KpCslPromiseVerdict;
  careerPromiseNote: string;
  careerSwitchNote: string;
  lovePromiseNote: string;
  propertyPromiseNote: string;
  significatorsByHouse: Record<number, {
    strong: string[];
    all: string[];
  }>;
}

export interface KpBuildOptions {
  kpSnapshot?: KpEphemerisSnapshotV1;
  birthOverride?: {
    date?: string;
    time?: string;
    place?: string;
    ayanamsa?: string;
  };
  profile?: {
    date_of_birth?: string;
    place_of_birth?: string;
    time_of_birth?: string;
    tob?: string;
  };
}

export interface KpRulingPlanets {
  timestampIso: string;
  localTimeDisplay: string;
  placeLabel: string;
  hasExactPlace: boolean;
  lagnaSignLord: string;
  lagnaStarLord: string;
  lagnaSubLord: string;
  moonSignLord: string;
  moonStarLord: string;
  moonSubLord: string;
  dayLord: string;
  lagnaLonStr: string;
  moonLonStr: string;
  combinedUniqueOrdered: string[];
  summaryLine: string;
}

export interface KpHorarySlot {
  number: number;
  signIndex: number;
  signName: string;
  startLon: number;
  endLon: number;
  startDegStr: string;
  signLord: string;
  starLord: string;
  subLord: string;
}

export interface KpHoraryResult {
  horaryNumber: number;
  slot: KpHorarySlot;
  queryTimestampIso: string;
  queryPlaceLabel: string;
  hasExactQueryPlace: boolean;
  horaryModel: KpChartModel;
  horaryDashaBalanceText: string;
  horaryCurrentDba: {
    mdLord: string;
    adLord: string;
    pdLord: string;
    mdEndIso: string;
    adEndIso: string;
    pdEndIso: string;
  };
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

function parseFlexibleDateIso(raw?: string): string | null {
  const s = String(raw || '').trim();
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    const y = Number(m[3]);
    // Treat >12 first token as DD/MM/YYYY, otherwise MM/DD/YYYY or DD/MM/YYYY
    const month = a > 12 ? b : a;
    const day = a > 12 ? a : b;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }
  return null;
}

function parseFlexibleTime24(raw?: string): string | null {
  const s = String(raw || '').trim();
  if (!s) return null;
  const m = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/i);
  if (!m) return null;
  let hh = Number(m[1]);
  const mm = Number(m[2]);
  const ss = Number(m[3] || '0');
  const ap = (m[4] || '').toUpperCase();
  if (ap === 'PM' && hh < 12) hh += 12;
  if (ap === 'AM' && hh === 12) hh = 0;
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59 || ss < 0 || ss > 59) return null;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

function isLonInArcKp(lon: number, cuspStart: number, nextCuspStart: number): boolean {
  const l = normalize360(lon);
  const s = normalize360(cuspStart);
  const e = normalize360(nextCuspStart);
  if (s <= e) return l >= s && l < e;
  return l >= s || l < e;
}

function resolveBirthLocationSafe(placeStr: string, dob: string, tob: string): ResolvedPlaceLocation | null {
  const clean = String(placeStr || '').trim();
  if (!clean) return null;
  try {
    return resolvePlaceOffline({ place: clean, dob, tob });
  } catch {
    const matched = matchOfflineCity(clean);
    if (matched) {
      try {
        return resolvePlaceOffline({ place: matched.city, dob, tob });
      } catch {
        return null;
      }
    }
    return null;
  }
}

export function evaluateKpCslPromise(params: {
  cusps: KpCuspInfo[];
  planets: Record<string, KpPlanetSignification>;
  cuspNumber: number;
  requiredPrimary: number[];
  supportive: number[];
  adverse: number[];
  domainLabel: string;
}): KpCslPromiseVerdict {
  const { cusps, planets, cuspNumber, requiredPrimary, supportive, adverse, domainLabel } = params;
  const cusp = cusps[cuspNumber - 1];
  const subLord = cusp?.subLord || 'Moon';
  const subPlanet = planets[subLord];
  const allHouses = subPlanet?.allSignifiedHouses || [];
  const strongHouses = subPlanet?.strongSignifiedHouses || [];
  const starLord = subPlanet?.starLord || cusp?.starLord || 'Moon';
  const starOcc = subPlanet?.step1StarLordOccupies || [];
  const starOwn = subPlanet?.step3StarLordOwns || [];
  const slHouses = new Set([...starOcc, ...starOwn]);

  const primaryAll = requiredPrimary.filter(h => allHouses.includes(h));
  const primaryStrong = requiredPrimary.filter(h => strongHouses.includes(h) || slHouses.has(h));
  const suppHits = supportive.filter(h => allHouses.includes(h));
  const advStrong = adverse.filter(h => strongHouses.includes(h) || slHouses.has(h));
  const advAll = adverse.filter(h => allHouses.includes(h));

  let rating: 'Strong' | 'Mixed' | 'Weak' = 'Mixed';
  let reason = '';

  if (primaryAll.length === 0 && suppHits.length === 0) {
    rating = 'Weak';
    reason = `${cuspNumber}th CSL ${subLord} shows zero primary [${requiredPrimary.join(',')}] or supportive [${supportive.join(',')}] links; dominated by [${advAll.join(',') || allHouses.join(',') || '-'}]`;
  } else if (primaryAll.length === 0) {
    rating = 'Mixed';
    reason = `${cuspNumber}th CSL ${subLord} shows [${allHouses.join(',')}] with NO direct primary [${requiredPrimary.join(',')}] link (only secondary [${suppHits.join(',')}] mixed with [${advAll.join(',') || '-'}]) -> Mixed/Conditional, NOT Strong`;
  } else if (primaryStrong.length > 0 && advStrong.length === 0 && suppHits.includes(11)) {
    rating = 'Strong';
    reason = `${cuspNumber}th CSL ${subLord} (Star ${starLord}) strongly delivers primary [${primaryStrong.join(',')}] + fulfillment [11] without strong [${adverse.join(',')}] negation`;
  } else if (advStrong.length > primaryStrong.length || advAll.length > primaryAll.length + 1) {
    rating = 'Mixed';
    reason = `${cuspNumber}th CSL ${subLord} links primary [${primaryAll.join(',')}] alongside heavy opposition [${advAll.join(',')}] -> Mixed (${domainLabel} possible with effort/delay)`;
  } else {
    rating = primaryStrong.length > 0 ? 'Strong' : 'Mixed';
    reason = `${cuspNumber}th CSL ${subLord} links [${allHouses.join(',')}] (Primary [${primaryAll.join(',')}] / Risk [${advAll.join(',') || '-'}])`;
  }

  return {
    cuspNumber,
    subLord,
    starLord,
    subSubLord: cusp?.subSubLord || subLord,
    allHouses,
    strongHouses,
    untenanted: Boolean(subPlanet?.untenanted),
    rating,
    reason
  };
}

/**
 * Builds a KP Model from raw Placidus (or fallback) cusp longitudes & sidereal planet longitudes.
 */
function assembleKpChartModel(params: {
  cuspsSiderealLon: number[];
  planetLongitudes: Record<string, { siderealLon: number; isRetro: boolean }>;
  cuspSystem: 'placidus' | 'equal_fallback_missing_tob';
  ayanamsaLabel: string;
  hasExactPlacidus: boolean;
  missingBirthDataWarning?: string;
  cuspBasisNote: string;
}): KpChartModel {
  const {
    cuspsSiderealLon,
    planetLongitudes,
    cuspSystem,
    ayanamsaLabel,
    hasExactPlacidus,
    missingBirthDataWarning,
    cuspBasisNote
  } = params;

  const cuspInfosRaw: KpStarSubInfo[] = cuspsSiderealLon.map(lon => computeKpStarSubFromLongitude(lon));
  const lagnaInfo = cuspInfosRaw[0];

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
    for (let i = 0; i < 12; i++) {
      const curr = cuspsSiderealLon[i];
      const next = cuspsSiderealLon[(i + 1) % 12];
      if (isLonInArcKp(lon, curr, next)) {
        return i + 1;
      }
    }
    const rel = normalize360(lon - cuspsSiderealLon[0]);
    return Math.min(12, Math.max(1, Math.floor(rel / 30) + 1));
  };

  for (const g of ALL_GRAHAS) {
    const pData = planetLongitudes[g];
    const pLon = normalize360(pData?.siderealLon ?? 0);
    const kpInfo = computeKpStarSubFromLongitude(pLon);
    planetRawInfo[g] = kpInfo;
    planetBhava[g] = determineBhavaForLon(pLon);
  }

  const starOccupants: Record<string, string[]> = {};
  for (const g of ALL_GRAHAS) starOccupants[g] = [];
  for (const g of ALL_GRAHAS) {
    const sl = planetRawInfo[g].starLord;
    if (starOccupants[sl]) starOccupants[sl].push(g);
  }

  const cusps: KpCuspInfo[] = cuspInfosRaw.map((ci, idx) => {
    const cuspNo = idx + 1;
    const occ = ALL_GRAHAS.filter(g => planetBhava[g] === cuspNo);
    return {
      ...ci,
      cuspNumber: cuspNo,
      occupants: occ
    };
  });

  const planets: Record<string, KpPlanetSignification> = {};
  const significatorsByHouse: Record<number, { strong: string[]; all: string[] }> = {};
  for (let h = 1; h <= 12; h++) {
    significatorsByHouse[h] = { strong: [], all: [] };
  }

  for (const g of ALL_GRAHAS) {
    const info = planetRawInfo[g];
    const isRetro = Boolean(planetLongitudes[g]?.isRetro);
    const occBhava = planetBhava[g];
    const ownBhavas = planetOwnedCusps[g] || [];
    const sl = info.starLord;
    const slOcc = [planetBhava[sl]];
    const slOwn = planetOwnedCusps[sl] || [];
    const untenanted = (starOccupants[g] || []).length === 0;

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

  const summarizeCsl = (cuspNo: number, supportive: number[], adverse: number[]): string => {
    const cusp = cusps[cuspNo - 1];
    const subPlanet = planets[cusp.subLord];
    const sigs = subPlanet?.allSignifiedHouses || [];
    const posHits = supportive.filter(h => sigs.includes(h));
    const negHits = adverse.filter(h => sigs.includes(h));
    return `${cuspNo}th CSL=${cusp.subLord} (Star=${subPlanet?.starLord}, Sub=${subPlanet?.subLord}, Strong[${subPlanet?.strongSignifiedHouses.join(',') || '-'}] / All[${sigs.join(',')}] -> +[${posHits.join(',') || '-'}] / Risk[${negHits.join(',') || '-'}])`;
  };

  const careerPromiseVerdict = evaluateKpCslPromise({
    cusps,
    planets,
    cuspNumber: 10,
    requiredPrimary: [10, 6],
    supportive: [2, 11],
    adverse: [5, 8, 12],
    domainLabel: 'Career'
  });
  const lovePromiseVerdict = evaluateKpCslPromise({
    cusps,
    planets,
    cuspNumber: 7,
    requiredPrimary: [2, 7],
    supportive: [5, 11],
    adverse: [1, 6, 10, 12],
    domainLabel: 'Marriage'
  });
  const propertyPromiseVerdict = evaluateKpCslPromise({
    cusps,
    planets,
    cuspNumber: 4,
    requiredPrimary: [4, 11],
    supportive: [12, 2],
    adverse: [3, 8, 10],
    domainLabel: 'Property Purchase'
  });

  const careerPromiseNote = [
    `10th CSL Verdict [${careerPromiseVerdict.rating}]: ${careerPromiseVerdict.reason}`,
    summarizeCsl(6, [2, 6, 10, 11], [5, 8, 12]),
    summarizeCsl(11, [2, 6, 10, 11], [8, 12])
  ].join(' | ');

  const careerSwitchNote = [
    summarizeCsl(3, [3, 5, 9, 10, 11, 12], [8]),
    summarizeCsl(9, [3, 9, 10, 11, 12], [8]),
    summarizeCsl(5, [2, 5, 6, 10, 11], [8, 12])
  ].join(' | ');

  const lovePromiseNote = [
    `7th CSL Verdict [${lovePromiseVerdict.rating}]: ${lovePromiseVerdict.reason}`,
    summarizeCsl(5, [2, 5, 7, 11], [1, 4, 6, 10]),
    summarizeCsl(11, [2, 5, 7, 11], [6, 10, 12])
  ].join(' | ');

  const propertyPromiseNote = [
    `4th CSL Verdict [${propertyPromiseVerdict.rating}]: ${propertyPromiseVerdict.reason}`,
    summarizeCsl(11, [4, 11, 12], [3, 8, 10]),
    summarizeCsl(12, [4, 11, 12], [3, 8])
  ].join(' | ');

  return {
    lagnaInfo,
    cuspSystem,
    ayanamsaLabel,
    hasExactPlacidus,
    missingBirthDataWarning,
    cuspBasisNote,
    cusps,
    planets,
    careerPromiseVerdict,
    lovePromiseVerdict,
    propertyPromiseVerdict,
    careerPromiseNote,
    careerSwitchNote,
    lovePromiseNote,
    propertyPromiseNote,
    significatorsByHouse
  };
}

/**
 * Builds an authentic KP Astrology Model (Placidus Cuspal Sub-Lords 1..12 + KP New Ayanamsa
 * whenever birth coords/TOB or PII-free kpSnapshot exist; otherwise flags Equal-House fallback transparently).
 */
export function buildKpChartModel(
  evaluation: NatalDashaPromiseEvaluation,
  rawPlacements: NatalPlacementRow[],
  options?: KpBuildOptions
): KpChartModel {
  // 1. Check if caller supplied explicit Birth Override (or stored profile DOB/TOB/Place) with valid time & place
  const birthDate = parseFlexibleDateIso(options?.birthOverride?.date || options?.profile?.date_of_birth || evaluation.profile?.date_of_birth);
  const birthTime = parseFlexibleTime24(
    options?.birthOverride?.time || options?.profile?.time_of_birth || options?.profile?.tob || (evaluation.profile as any)?.time_of_birth || (evaluation.profile as any)?.tob
  );
  const birthPlaceRaw = (options?.birthOverride?.place || options?.profile?.place_of_birth || evaluation.profile?.place_of_birth || '').trim();

  if (birthDate && birthTime && birthPlaceRaw) {
    const resolvedLoc = resolveBirthLocationSafe(birthPlaceRaw, birthDate, birthTime);
    if (resolvedLoc) {
      const snap = computeKpEphemerisSnapshotFromBirth({
        dob: birthDate,
        tob: birthTime,
        location: resolvedLoc,
        nodeMode: 'mean'
      });
      const planetLongitudes: Record<string, { siderealLon: number; isRetro: boolean }> = {};
      for (const g of ALL_GRAHAS) {
        planetLongitudes[g] = {
          siderealLon: snap.planets[g]?.siderealLon ?? 0,
          isRetro: Boolean(snap.planets[g]?.isRetrograde)
        };
      }
      const ascInfo = computeKpStarSubFromLongitude(snap.lagnaLon);
      return assembleKpChartModel({
        cuspsSiderealLon: snap.cuspsSiderealLon,
        planetLongitudes,
        cuspSystem: 'placidus',
        ayanamsaLabel: `KP (Krishnamurti New) ${snap.ayanamsaStr}`,
        hasExactPlacidus: true,
        cuspBasisNote: `Authentic Placidus Cusps (1..12) with KP New Ayanamsa (${snap.ayanamsaStr}) computed for ${resolvedLoc.matchedCity} (${resolvedLoc.lat.toFixed(2)}, ${resolvedLoc.lon.toFixed(2)}) — Lagna ${ascInfo.signName} ${ascInfo.degInSignStr} (${ascInfo.nakshatra} / ${ascInfo.subLord} Sub).`
      });
    }
  }

  // 2. Next, use server-computed PII-free KP Snapshot (e.g., NV1-* profiles via natalV1Adapter)
  if (options?.kpSnapshot && Array.isArray(options.kpSnapshot.cuspsSiderealLon) && options.kpSnapshot.cuspsSiderealLon.length === 12) {
    const snap = options.kpSnapshot;
    const planetLongitudes: Record<string, { siderealLon: number; isRetro: boolean }> = {};
    for (const g of ALL_GRAHAS) {
      planetLongitudes[g] = {
        siderealLon: snap.planets[g]?.siderealLon ?? 0,
        isRetro: Boolean(snap.planets[g]?.isRetrograde)
      };
    }
    const ascInfo = computeKpStarSubFromLongitude(snap.cuspsSiderealLon[0]);
    return assembleKpChartModel({
      cuspsSiderealLon: snap.cuspsSiderealLon,
      planetLongitudes,
      cuspSystem: 'placidus',
      ayanamsaLabel: `KP (Krishnamurti New) ${snap.ayanamsaStr}`,
      hasExactPlacidus: true,
      cuspBasisNote: `Authentic Placidus Cusps (1..12) with KP New Ayanamsa (${snap.ayanamsaStr}, PII-Free Profile Engine) — Lagna ${ascInfo.signName} ${ascInfo.degInSignStr} (${ascInfo.nakshatra} / ${ascInfo.subLord} Sub).`
    });
  }

  // 3. Fallback when exact TOB/City coordinates are missing (e.g., 001ME without TOB override)
  const d1Rows = rawPlacements.filter(r => !r.chart_type || r.chart_type === 'D1');
  const lagnaRow = d1Rows.find(r => cleanNatalPlanetName(r.body_name) === 'Lagna');
  const lagnaSignIdx = evaluation.lagnaIdx;
  const lagnaDegFloat = parseDegreeSputaToFloat(lagnaRow?.degree_sputa) ?? 15.0;
  const lagnaLon = normalize360((lagnaSignIdx - 1) * 30 + lagnaDegFloat);
  const cuspsSiderealLon: number[] = [];
  for (let c = 1; c <= 12; c++) {
    cuspsSiderealLon.push(normalize360(lagnaLon + (c - 1) * 30));
  }

  const planetLongitudes: Record<string, { siderealLon: number; isRetro: boolean }> = {};
  for (const g of ALL_GRAHAS) {
    const sum = evaluation.planetsD1[g];
    const row = d1Rows.find(r => cleanNatalPlanetName(r.body_name) === g);
    const sName = sum?.signName || cleanNatalSignName(row?.rashi_name || '') || 'Aries';
    const sIdx = SIGN_NAMES_EN.indexOf(sName) + 1 || 1;
    const degFloat = parseDegreeSputaToFloat(row?.degree_sputa || sum?.degStr) ?? 15.0;
    planetLongitudes[g] = {
      siderealLon: normalize360((sIdx - 1) * 30 + degFloat),
      isRetro: Boolean(sum?.isRetro)
    };
  }

  const lagnaInfo = computeKpStarSubFromLongitude(lagnaLon);
  const missingMsg =
    'Exact Birth Time & City coordinates were NOT supplied for this profile — falling back to Equal Bhava cusps on stored Lahiri coordinates. Enter Exact Time & Birth City (or use an NV1 profile) for true KP Placidus Cusps + KP New Ayanamsa.';

  return assembleKpChartModel({
    cuspsSiderealLon,
    planetLongitudes,
    cuspSystem: 'equal_fallback_missing_tob',
    ayanamsaLabel: 'Lahiri (Stored Chart Fallback — KP New Ayanamsa needs TOB & City)',
    hasExactPlacidus: false,
    missingBirthDataWarning: missingMsg,
    cuspBasisNote: `WARNING [Equal-House Fallback]: Lagna ${lagnaInfo.signName} ${lagnaInfo.degInSignStr}. ${missingMsg}`
  });
}

// ============================================================================
// KP HORARY (1-249) TABLE, HORARY CHART ENGINE & RULING PLANETS (RP)
// ============================================================================

export const KP_HORARY_249_TABLE: KpHorarySlot[] = (() => {
  const slots: KpHorarySlot[] = [];
  const NAK_SPAN = 40 / 3;
  let num = 1;
  for (let nakIdx = 0; nakIdx < 27; nakIdx++) {
    const nakStart = nakIdx * NAK_SPAN;
    const starStartIdx = nakIdx % 9;
    const starLord = VIMSHOTTARI_ORDER[starStartIdx];
    let acc = 0;
    for (let s = 0; s < 9; s++) {
      const subLord = VIMSHOTTARI_ORDER[(starStartIdx + s) % 9];
      const span = (VIMSHOTTARI_YEARS[subLord] / 120) * NAK_SPAN;
      const segStart = nakStart + acc;
      const segEnd = nakStart + acc + span;
      acc += span;

      const startSign = Math.floor((segStart + 1e-9) / 30) + 1;
      const endSign = Math.floor((segEnd - 1e-9) / 30) + 1;
      if (startSign !== endSign) {
        const boundary = startSign * 30;
        slots.push({
          number: num++,
          signIndex: startSign,
          signName: SIGN_NAMES_EN[startSign - 1],
          startLon: parseFloat(segStart.toFixed(6)),
          endLon: parseFloat(boundary.toFixed(6)),
          startDegStr: formatDegMin(segStart - (startSign - 1) * 30),
          signLord: SIGN_PRIMARY_LORD[startSign],
          starLord,
          subLord
        });
        slots.push({
          number: num++,
          signIndex: endSign,
          signName: SIGN_NAMES_EN[endSign - 1],
          startLon: parseFloat(boundary.toFixed(6)),
          endLon: parseFloat(segEnd.toFixed(6)),
          startDegStr: formatDegMin(boundary - (endSign - 1) * 30),
          signLord: SIGN_PRIMARY_LORD[endSign],
          starLord,
          subLord
        });
      } else {
        slots.push({
          number: num++,
          signIndex: startSign,
          signName: SIGN_NAMES_EN[startSign - 1],
          startLon: parseFloat(segStart.toFixed(6)),
          endLon: parseFloat(segEnd.toFixed(6)),
          startDegStr: formatDegMin(segStart - (startSign - 1) * 30),
          signLord: SIGN_PRIMARY_LORD[startSign],
          starLord,
          subLord
        });
      }
    }
  }
  return slots;
})();

export function computeKpRulingPlanets(params?: {
  timestampIso?: string;
  queryTime24?: string;
  queryPlace?: string;
}): KpRulingPlanets {
  const now = new Date();
  const cleanDate = parseFlexibleDateIso(params?.timestampIso?.slice(0, 10)) || now.toISOString().slice(0, 10);
  const cleanPlace = (params?.queryPlace || '').trim();
  const hasExactPlace = Boolean(cleanPlace);
  const resolvedPlaceInput = cleanPlace || 'Chennai';

  let cleanTime = parseFlexibleTime24(params?.queryTime24);
  if (!cleanTime) {
    // Derive local clock time in resolved city timezone if possible
    const locProbe = resolveBirthLocationSafe(resolvedPlaceInput, cleanDate, '12:00:00');
    const offsetMin = locProbe?.utcOffsetMin ?? 330;
    const localMs = now.getTime() + offsetMin * 60000;
    const localDt = new Date(localMs);
    const localDateStr = localDt.toISOString().slice(0, 10);
    const localTimeStr = localDt.toISOString().slice(11, 19);
    const loc = resolveBirthLocationSafe(resolvedPlaceInput, localDateStr, localTimeStr)!;
    const snap = computeKpEphemerisSnapshotFromBirth({
      dob: localDateStr,
      tob: localTimeStr,
      location: loc,
      nodeMode: 'mean'
    });
    const lagnaKp = computeKpStarSubFromLongitude(snap.lagnaLon);
    const moonKp = computeKpStarSubFromLongitude(snap.planets['Moon'].siderealLon);
    const ordered = Array.from(
      new Set([
        lagnaKp.subLord,
        lagnaKp.starLord,
        lagnaKp.signLord,
        moonKp.subLord,
        moonKp.starLord,
        moonKp.signLord,
        snap.varaLord
      ])
    );
    return {
      timestampIso: `${localDateStr} ${localTimeStr}`,
      localTimeDisplay: `${localDateStr} ${localTimeStr} (${loc.utcOffsetLabel})`,
      placeLabel: hasExactPlace ? `${loc.matchedCity}, ${loc.country}` : `${loc.matchedCity} (Default Query City — Moon & Day Lord are global; supply Query City for local Lagna RP)`,
      hasExactPlace,
      lagnaSignLord: lagnaKp.signLord,
      lagnaStarLord: lagnaKp.starLord,
      lagnaSubLord: lagnaKp.subLord,
      moonSignLord: moonKp.signLord,
      moonStarLord: moonKp.starLord,
      moonSubLord: moonKp.subLord,
      dayLord: snap.varaLord,
      lagnaLonStr: `${lagnaKp.signName} ${lagnaKp.degInSignStr}`,
      moonLonStr: `${moonKp.signName} ${moonKp.degInSignStr}`,
      combinedUniqueOrdered: ordered,
      summaryLine: `RP [${ordered.join(', ')}] | Lagna(${lagnaKp.signLord}/${lagnaKp.starLord}/${lagnaKp.subLord}) · Moon(${moonKp.signLord}/${moonKp.starLord}/${moonKp.subLord}) · Day(${snap.varaLord})`
    };
  }

  const loc = resolveBirthLocationSafe(resolvedPlaceInput, cleanDate, cleanTime) ||
    resolvePlaceOffline({ place: 'Chennai', dob: cleanDate, tob: cleanTime });
  const snap = computeKpEphemerisSnapshotFromBirth({
    dob: cleanDate,
    tob: cleanTime,
    location: loc,
    nodeMode: 'mean'
  });
  const lagnaKp = computeKpStarSubFromLongitude(snap.lagnaLon);
  const moonKp = computeKpStarSubFromLongitude(snap.planets['Moon'].siderealLon);
  const ordered = Array.from(
    new Set([
      lagnaKp.subLord,
      lagnaKp.starLord,
      lagnaKp.signLord,
      moonKp.subLord,
      moonKp.starLord,
      moonKp.signLord,
      snap.varaLord
    ])
  );
  return {
    timestampIso: `${cleanDate} ${cleanTime}`,
    localTimeDisplay: `${cleanDate} ${cleanTime} (${loc.utcOffsetLabel})`,
    placeLabel: hasExactPlace ? `${loc.matchedCity}, ${loc.country}` : `${loc.matchedCity} (Default Query City — Moon & Day Lord global)`,
    hasExactPlace,
    lagnaSignLord: lagnaKp.signLord,
    lagnaStarLord: lagnaKp.starLord,
    lagnaSubLord: lagnaKp.subLord,
    moonSignLord: moonKp.signLord,
    moonStarLord: moonKp.starLord,
    moonSubLord: moonKp.subLord,
    dayLord: snap.varaLord,
    lagnaLonStr: `${lagnaKp.signName} ${lagnaKp.degInSignStr}`,
    moonLonStr: `${moonKp.signName} ${moonKp.degInSignStr}`,
    combinedUniqueOrdered: ordered,
    summaryLine: `RP [${ordered.join(', ')}] | Lagna(${lagnaKp.signLord}/${lagnaKp.starLord}/${lagnaKp.subLord}) · Moon(${moonKp.signLord}/${moonKp.starLord}/${moonKp.subLord}) · Day(${snap.varaLord})`
  };
}

export function buildKpHoraryChart(params: {
  horaryNumber: number;
  queryDateIso?: string;
  queryTime24?: string;
  queryPlace?: string;
}): KpHoraryResult | null {
  const n = Math.floor(Number(params.horaryNumber));
  if (!Number.isFinite(n) || n < 1 || n > 249) return null;
  const slot = KP_HORARY_249_TABLE[n - 1];
  if (!slot) return null;

  const cleanPlace = (params.queryPlace || '').trim();
  const hasExactQueryPlace = Boolean(cleanPlace);
  const placeToUse = cleanPlace || 'Chennai';

  const now = new Date();
  const dateSeed = parseFlexibleDateIso(params.queryDateIso) || now.toISOString().slice(0, 10);
  const explicitTime = parseFlexibleTime24(params.queryTime24);
  const locProbe = resolveBirthLocationSafe(placeToUse, dateSeed, explicitTime || '12:00:00') ||
    resolvePlaceOffline({ place: 'Chennai', dob: dateSeed, tob: '12:00:00' });

  let qDate = dateSeed;
  let qTime = explicitTime;
  if (!qTime) {
    const localDt = new Date(now.getTime() + locProbe.utcOffsetMin * 60000);
    qDate = localDt.toISOString().slice(0, 10);
    qTime = localDt.toISOString().slice(11, 19);
  }
  const loc = resolveBirthLocationSafe(placeToUse, qDate, qTime) || locProbe;

  const snap = computeKpEphemerisSnapshotFromBirth({
    dob: qDate,
    tob: qTime,
    location: loc,
    nodeMode: 'mean',
    overrideSiderealAscendantDeg: slot.startLon
  });

  const planetLongitudes: Record<string, { siderealLon: number; isRetro: boolean }> = {};
  for (const g of ALL_GRAHAS) {
    planetLongitudes[g] = {
      siderealLon: snap.planets[g]?.siderealLon ?? 0,
      isRetro: Boolean(snap.planets[g]?.isRetrograde)
    };
  }

  const horaryModel = assembleKpChartModel({
    cuspsSiderealLon: snap.cuspsSiderealLon,
    planetLongitudes,
    cuspSystem: 'placidus',
    ayanamsaLabel: `KP (Krishnamurti New) ${snap.ayanamsaStr}`,
    hasExactPlacidus: true,
    cuspBasisNote: `KP Horary #${n} (${slot.signName} ${slot.startDegStr} | SignL:${slot.signLord} StarL:${slot.starLord} SubL:${slot.subLord}) with Placidus Cusps at ${loc.matchedCity} (${qDate} ${qTime}).`
  });

  // Compute Horary Moon Vimshottari Dasha Balance & Current MD/AD/PD at query date
  const moonLon = snap.planets['Moon'].siderealLon;
  const NAK_SPAN = 40 / 3;
  const nakIdx = Math.min(26, Math.floor(moonLon / NAK_SPAN));
  const offsetInNak = moonLon - nakIdx * NAK_SPAN;
  const remFrac = Math.max(0.0001, 1 - offsetInNak / NAK_SPAN);
  const startIdx = nakIdx % 9;
  const mdLord = VIMSHOTTARI_ORDER[startIdx];
  const mdYears = VIMSHOTTARI_YEARS[mdLord];
  const remYearsFloat = remFrac * mdYears;
  const balY = Math.floor(remYearsFloat);
  const remMFloat = (remYearsFloat - balY) * 12;
  const balM = Math.floor(remMFloat);
  const balD = Math.round((remMFloat - balM) * 30.4375);

  const elapsedMs = (1 - remFrac) * mdYears * 365.25 * 86400000;
  const mdOriginMs = Date.parse(`${qDate}T12:00:00Z`) - elapsedMs;
  const mdTotalMs = mdYears * 365.25 * 86400000;
  const mdEndIso = new Date(mdOriginMs + mdTotalMs).toISOString().slice(0, 10);

  let adCursorMs = mdOriginMs;
  let currentAd = mdLord;
  let adEndIso = mdEndIso;
  let currentPd = mdLord;
  let pdEndIso = mdEndIso;
  const nowMs = Date.parse(`${qDate}T12:00:00Z`);

  for (let i = 0; i < 9; i++) {
    const adLord = VIMSHOTTARI_ORDER[(startIdx + i) % 9];
    const adDur = mdTotalMs * (VIMSHOTTARI_YEARS[adLord] / 120);
    const adEnd = adCursorMs + adDur;
    if (nowMs <= adEnd || i === 8) {
      currentAd = adLord;
      adEndIso = new Date(adEnd).toISOString().slice(0, 10);
      const adStartIdx = VIMSHOTTARI_ORDER.indexOf(adLord);
      let pdCursorMs = adCursorMs;
      for (let j = 0; j < 9; j++) {
        const pdLord = VIMSHOTTARI_ORDER[(adStartIdx + j) % 9];
        const pdDur = adDur * (VIMSHOTTARI_YEARS[pdLord] / 120);
        const pdEnd = pdCursorMs + pdDur;
        if (nowMs <= pdEnd || j === 8) {
          currentPd = pdLord;
          pdEndIso = new Date(pdEnd).toISOString().slice(0, 10);
          break;
        }
        pdCursorMs = pdEnd;
      }
      break;
    }
    adCursorMs = adEnd;
  }

  return {
    horaryNumber: n,
    slot,
    queryTimestampIso: `${qDate} ${qTime} (${loc.utcOffsetLabel})`,
    queryPlaceLabel: hasExactQueryPlace ? `${loc.matchedCity}, ${loc.country}` : `${loc.matchedCity} (Default Query City)`,
    hasExactQueryPlace,
    horaryModel,
    horaryDashaBalanceText: `${mdLord} Balance: ${balY}y ${balM}m ${balD}d`,
    horaryCurrentDba: {
      mdLord,
      adLord: currentAd,
      pdLord: currentPd,
      mdEndIso,
      adEndIso,
      pdEndIso
    }
  };
}

export function formatKpHoraryBlock(horary: KpHoraryResult): string {
  return [
    `[KP HORARY #${horary.horaryNumber} PRASNA CHART — PLACIDUS + KP NEW AYANAMSA]`,
    `Horary #${horary.horaryNumber} Seed Lagna: ${horary.slot.signName} ${horary.slot.startDegStr} (SignL:${horary.slot.signLord} / StarL:${horary.slot.starLord} / SubL:${horary.slot.subLord})`,
    `Query Moment & Place: ${horary.queryTimestampIso} | ${horary.queryPlaceLabel}`,
    `Horary Moon Vimshottari DBA at Query: ${horary.horaryDashaBalanceText} | Running: ${horary.horaryCurrentDba.mdLord} MD (ends ${horary.horaryCurrentDba.mdEndIso}) > ${horary.horaryCurrentDba.adLord} AD (ends ${horary.horaryCurrentDba.adEndIso}) > ${horary.horaryCurrentDba.pdLord} PD (ends ${horary.horaryCurrentDba.pdEndIso})`,
    '',
    formatKpModelBlocks(horary.horaryModel)
  ].join('\n');
}

export function formatKpRulingPlanetsBlock(rp: KpRulingPlanets): string {
  return [
    `[KP RULING PLANETS (RP) AT QUERY MOMENT]`,
    `Reference Moment: ${rp.localTimeDisplay} | Place: ${rp.placeLabel}`,
    `- Ascendant (Lagna ${rp.lagnaLonStr}): SignL=${rp.lagnaSignLord} | StarL=${rp.lagnaStarLord} | SubL=${rp.lagnaSubLord}`,
    `- Moon (${rp.moonLonStr}): SignL=${rp.moonSignLord} | StarL=${rp.moonStarLord} | SubL=${rp.moonSubLord}`,
    `- Day Lord (Vara): ${rp.dayLord}`,
    `- Ordered Unique Ruling Planets (Strongest First): ${rp.combinedUniqueOrdered.join(' > ')}`
  ].join('\n');
}

/**
 * Returns Primary (Strong S1/S2/Untenanted) and Secondary KP significators for target houses,
 * preventing all 9 planets from flooding marriage/career/transit filters.
 */
export function selectFilteredKpSignificators(params: {
  kpModel: KpChartModel;
  primaryHouses: number[];
  supportiveHouses?: number[];
  dominantAdverseHouses?: number[];
}): {
  primaryStrong: string[];
  secondaryAll: string[];
  excludedAsAdverse: string[];
} {
  const { kpModel, primaryHouses, supportiveHouses = [], dominantAdverseHouses = [] } = params;
  const primaryStrong: string[] = [];
  const secondaryAll: string[] = [];
  const excludedAsAdverse: string[] = [];

  for (const g of ALL_GRAHAS) {
    const p = kpModel.planets[g];
    if (!p) continue;
    const strongHitPrimary = primaryHouses.some(h => p.strongSignifiedHouses.includes(h) || p.step1StarLordOccupies.includes(h));
    const strongHitSupp = supportiveHouses.some(h => p.strongSignifiedHouses.includes(h));
    const anyHitTarget = [...primaryHouses, ...supportiveHouses].some(h => p.allSignifiedHouses.includes(h));
    const strongAdvCount = dominantAdverseHouses.filter(h => p.strongSignifiedHouses.includes(h)).length;
    const hasPrimaryAny = primaryHouses.some(h => p.allSignifiedHouses.includes(h));

    if (!anyHitTarget) continue;

    if (!hasPrimaryAny && strongAdvCount >= 2 && !p.untenanted) {
      excludedAsAdverse.push(g);
      continue;
    }

    if (strongHitPrimary || (p.untenanted && hasPrimaryAny)) {
      primaryStrong.push(g);
    } else if (strongHitSupp || hasPrimaryAny) {
      secondaryAll.push(g);
    }
  }

  return { primaryStrong, secondaryAll, excludedAsAdverse };
}

/**
 * Builds both:
 * 1) Full chronological MD > AD stream (NEVER dropping historical ADs like Ketu MD > Moon AD)
 * 2) Active & next-24-month chronological MD > AD > PD stream (NEVER hiding running/upcoming PDs like Mercury PD -> Ketu PD)
 */
export function buildKpChronologicalDbaSections(params: {
  kpModel: KpChartModel;
  lifetimeEval: LifetimeNatalEvaluation;
  dashaTree: NatalMdOption[];
  todayIso: string;
  nearTermMonths?: number;
}): {
  activeAndNearTermPdLines: string[];
  fullChronologicalAdLines: string[];
  activeAdLords: Set<string>;
} {
  const { kpModel, lifetimeEval, dashaTree, todayIso, nearTermMonths = 24 } = params;
  const endDt = new Date(`${todayIso}T12:00:00Z`);
  endDt.setUTCMonth(endDt.getUTCMonth() + nearTermMonths);
  const horizonEndIso = endDt.toISOString().slice(0, 10);

  const activeAndNearTermPdLines: string[] = [];
  const activeAdLords = new Set<string>();

  for (const md of dashaTree) {
    for (const ad of md.antardashas) {
      if (ad.endDate < todayIso || ad.startDate > horizonEndIso) continue;
      activeAdLords.add(md.cleanMdLord);
      activeAdLords.add(ad.cleanAdLord);

      for (const pd of ad.pds || []) {
        if (pd.endDate < todayIso || pd.startDate > horizonEndIso) continue;
        const tag = pd.startDate <= todayIso && pd.endDate >= todayIso ? 'ACTIVE NOW' : 'UPCOMING';
        const mdSig = kpModel.planets[md.cleanMdLord];
        const adSig = kpModel.planets[ad.cleanAdLord];
        const pdSig = kpModel.planets[pd.cleanPdLord];
        activeAndNearTermPdLines.push(
          `- [${tag}] ${md.cleanMdLord} MD > ${ad.cleanAdLord} AD > ${pd.cleanPdLord} PD (${pd.startDate}..${pd.endDate}) | Strong: MD[${mdSig?.strongSignifiedHouses.join(',') || '-'}] AD[${adSig?.strongSignifiedHouses.join(',') || '-'}] PD[${pdSig?.strongSignifiedHouses.join(',') || '-'}] | All: PD[${pdSig?.allSignifiedHouses.join(',') || '-'}]`
        );
      }
    }
  }

  const fullChronologicalAdLines: string[] = [];
  for (const ad of lifetimeEval.chronologicalAds) {
    const mdSig = kpModel.planets[ad.mdLord];
    const adSig = kpModel.planets[ad.adLord];
    const tag = ad.horizon === 'active' ? 'ACTIVE' : ad.horizon === 'upcoming' ? 'UPCOMING' : 'PAST';
    fullChronologicalAdLines.push(
      `- [${tag}] ${ad.mdLord} MD > ${ad.adLord} AD (${ad.startDate}..${ad.endDate}) | Strong: MD[${mdSig?.strongSignifiedHouses.join(',') || '-'}] AD[${adSig?.strongSignifiedHouses.join(',') || '-'}] | All: MD[${mdSig?.allSignifiedHouses.join(',') || '-'}] AD[${adSig?.allSignifiedHouses.join(',') || '-'}]`
    );
  }

  return { activeAndNearTermPdLines, fullChronologicalAdLines, activeAdLords };
}

export function getKpConfidenceAndMissingRulesBlock(kpModel: KpChartModel): string {
  return [
    '[KP CONFIDENCE CALIBRATION & MISSING-DATA RULE]',
    '- [Strong]: Primary Cuspal Sub-Lord (via Star-Lord S1/S3 or untenanted self) directly signifies the core primary houses of the question (e.g., [2, 7] + 11 for Marriage; [10, 6] + 11 for Career; [4, 11, 12] for Property Purchase) WITHOUT overriding negation houses ([1, 6, 10, 12] for marriage; [5, 8, 12] for wealth).',
    '- [Mixed] / [Medium]: Primary CSL connects only secondary/supportive houses without the direct primary house (e.g., 7th CSL showing [5, 11] + [6, 12] with NO 2 or 7 is strictly [Mixed], NEVER [Strong]), OR strong primary promise coexists with strong negation.',
    '- [Weak]: Primary CSL signifies negation/denial houses without primary or [11] fulfillment.',
    kpModel.hasExactPlacidus
      ? '- Ephemeris Basis Verified: Placidus Cusps (1..12) + KP New Ayanamsa active.'
      : `- MISSING BIRTH DATA RULE (MANDATORY): ${kpModel.missingBirthDataWarning} State clearly upfront that Equal-House fallback on stored Lahiri data limits sub-lord certainty, and cap cusp-sensitive verdicts at [Medium] or [Weak] until exact birth time & place are supplied.`
  ].join('\n');
}

export function getKpFollowUpDomainRoutingRules(): string {
  return [
    '[KP QUESTION-SPECIFIC CUSP & HOUSE ROUTING RULES]',
    '- Identify the exact domain of the user\'s follow-up question FIRST and switch to its matching KP Bhava CSLs (do NOT force marriage houses onto non-marriage questions):',
    '  * House / Property / Vehicle Purchase: Judge **4th CSL** + **[4, 11, 12]** (4=property, 11=acquisition/gain, 12=capital outflow/investment from buyer) vs **[3, 8, 10]** denial/loss.',
    '  * Yes/No Immediate Action ("will she call?", "will I hear back today?", "should I accept?"): Use **KP Horary #1..249** (if supplied above) + **KP Ruling Planets (RP)** + **Active MD > AD > PD** + question cusp (**3rd/11th CSL** for communication/call, **7th CSL** for partner response, **6th/10th/11th CSL** for job offer).',
    '  * Love / Marriage / Partnership: Judge **7th CSL** -> **[2, 7, 11]** (+ 5th love) vs **[1, 6, 10, 12]**.',
    '  * Career / Job Switch: Judge **10th/6th/11th CSL** -> **[2, 6, 10, 11]** vs **[3, 5, 9, 12]** switch vs **[5, 8, 12]** break.',
    '  * Money / Finance / Debt: Judge **2nd/11th/6th CSL** -> **[2, 6, 10, 11]** vs **[5, 8, 12]** drain.',
    '  * Health / Recovery / Litigation: Judge **1st/6th/8th/12th CSL** (`[1, 5, 11]` recovery vs `[6, 8, 12]` illness/dispute).',
    '- Answer ONLY the new question concisely and directly. Do NOT repeat the prior full report.'
  ].join('\n');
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
    return `${g}${p.isRetro ? '(R)' : ''} | ${p.info.signName} ${p.info.degInSignStr} (Bhava ${p.occupiedBhava}) | StarL:${p.starLord} (${p.info.nakshatra} P${p.info.pada}) | SubL:${p.subLord} | ${p.untenanted ? 'UNTENANTED' : `TenantedBy:${p.planetsInItsStar.join(',')}`} | Strong(S1/S2${p.untenanted ? '/Unten' : ''}):[${p.strongSignifiedHouses.join(',')}] | S1(SL Occ):[${s1}] S2(Pl Occ):[${s2}] S3(SL Own):[${s3}] S4(Pl Own):[${s4}] => All:[${p.allSignifiedHouses.join(',')}]${p.nodeAgentNote ? ` | ${p.nodeAgentNote}` : ''}`;
  });

  const houseGroupLines: string[] = [];
  for (let h = 1; h <= 12; h++) {
    const sg = kp.significatorsByHouse[h];
    houseGroupLines.push(`Bhava ${String(h).padStart(2, '0')}: Strong[${sg.strong.join(',') || '-'}] | All[${sg.all.join(',') || '-'}]`);
  }

  return [
    kp.cuspBasisNote,
    `System & Ayanamsa: ${kp.cuspSystem === 'placidus' ? 'Placidus Semi-Arc Cusps' : 'Equal Bhava Fallback'} | ${kp.ayanamsaLabel}`,
    '',
    '1. KP 12 Bhava Cusps (Sign Lord / Star Lord / Sub-Lord / Sub-Sub Lord):',
    ...cuspLines,
    '',
    '2. KP Planetary Stellar & 4-Step ABCD House Signification Table:',
    ...planetLines,
    '',
    '3. KP House-Wise Significator Roster (Strong = S1/S2/Untenanted):',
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

  // Selective KP Transit Agreement lines (Primary Strong Significators ONLY, capped to highest-confluence windows)
  const kpTransitAgreementLines: string[] = [];
  if (kpModel) {
    const filteredCareer = selectFilteredKpSignificators({
      kpModel,
      primaryHouses: [10, 6],
      supportiveHouses: [2, 11],
      dominantAdverseHouses: [5, 8, 12]
    });
    const strongCareerSet = new Set(filteredCareer.primaryStrong);
    const filteredSwitch = selectFilteredKpSignificators({
      kpModel,
      primaryHouses: [3, 9, 10],
      supportiveHouses: [5, 11, 12],
      dominantAdverseHouses: [8]
    });
    const strongSwitchSet = new Set(filteredSwitch.primaryStrong);

    for (const seg of rawSegs) {
      if (seg.graha !== 'Jupiter' && seg.graha !== 'Saturn' && seg.graha !== 'Rahu' && seg.graha !== tenthLord) {
        continue;
      }
      const signL = SIGN_PRIMARY_LORD[seg.signIndex];
      const starAgrees = strongCareerSet.has(seg.nakshatraLord);
      const subHits = Array.from(seg.subLordsSet).filter(s => strongCareerSet.has(s));
      const signAgrees = strongCareerSet.has(signL);
      if (starAgrees && subHits.length > 0 && (signAgrees || seg.graha === 'Jupiter' || seg.graha === 'Saturn')) {
        const isSwitch = strongSwitchSet.has(seg.nakshatraLord) || subHits.some(s => strongSwitchSet.has(s));
        kpTransitAgreementLines.push(
          `- KP TRANSIT LOCK (${seg.graha}${seg.isRetro ? ' R' : ''}): ${seg.startIso}..${seg.endIso} | ${seg.signName} (SignL:${signL}${signAgrees ? '*' : ''}) | StarL:${seg.nakshatraLord} (${seg.nakshatra}) | Primary Subs:[${subHits.join(',')}] => ${isSwitch ? 'Career Switch [3,5,9,10] + Job/Income [2,6,10,11]' : 'Strong Career/Income [6,10,11]'}`
        );
      }
    }
  }

  return { careerStarLines, kpTransitAgreementLines: kpTransitAgreementLines.slice(0, 18) };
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

  // Selective KP Love Transit Agreement (Primary Strong [2,7] Significators + Dual Sign/Star/Sub Confluence ONLY)
  const kpLoveTransitLines: string[] = [];
  if (kpModel) {
    const filteredLove = selectFilteredKpSignificators({
      kpModel,
      primaryHouses: [7, 2],
      supportiveHouses: [11, 5],
      dominantAdverseHouses: [1, 6, 10, 12]
    });
    const strongLoveSet = new Set(filteredLove.primaryStrong);
    const supportLoveSet = new Set([...filteredLove.primaryStrong, ...filteredLove.secondaryAll]);

    for (const seg of rawSegs) {
      if (seg.graha !== 'Jupiter' && seg.graha !== 'Saturn' && seg.graha !== 'Rahu' && seg.graha !== 'Venus') {
        continue;
      }
      const signL = SIGN_PRIMARY_LORD[seg.signIndex];
      const starIsStrong = strongLoveSet.has(seg.nakshatraLord);
      const subHits = Array.from(seg.subLordsSet).filter(s => strongLoveSet.has(s));
      const signAgrees = supportLoveSet.has(signL);
      // Strict filter: require Star Lord in PRIMARY strong [2,7] set AND at least one Primary Sub-Lord AND (Sign agrees or slow Jupiter/Saturn)
      if (starIsStrong && subHits.length > 0 && (signAgrees || seg.graha === 'Jupiter' || seg.graha === 'Saturn')) {
        kpLoveTransitLines.push(
          `- KP MARRIAGE TRANSIT LOCK (${seg.graha}${seg.isRetro ? ' R' : ''}): ${seg.startIso}..${seg.endIso} | ${seg.signName} (SignL:${signL}${signAgrees ? '*' : ''}) | StarL:${seg.nakshatraLord} (${seg.nakshatra}) | Primary Subs:[${subHits.join(',')}] => Filtered [2,7,11] Strong Confluence`
        );
      }
    }
  }

  return { loveStarLines, doubleTransitLoveLines, kpLoveTransitLines: kpLoveTransitLines.slice(0, 16) };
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
    selectFilteredKpSignificators({
      kpModel,
      primaryHouses: [2, 11],
      supportiveHouses: [6, 10],
      dominantAdverseHouses: [5, 8, 12]
    }).primaryStrong
  );
  const statusSigs = new Set(
    selectFilteredKpSignificators({
      kpModel,
      primaryHouses: [10, 11],
      supportiveHouses: [1, 9],
      dominantAdverseHouses: [6, 8, 12]
    }).primaryStrong
  );
  const healthSigs = new Set(
    selectFilteredKpSignificators({
      kpModel,
      primaryHouses: [6, 8, 12],
      supportiveHouses: [],
      dominantAdverseHouses: []
    }).primaryStrong
  );

  const lines: string[] = [];
  for (const seg of rawSegs) {
    const signL = SIGN_PRIMARY_LORD[seg.signIndex];
    const subMoney = Array.from(seg.subLordsSet).filter(s => moneySigs.has(s));
    const subStatus = Array.from(seg.subLordsSet).filter(s => statusSigs.has(s));
    const subHealth = Array.from(seg.subLordsSet).filter(s => healthSigs.has(s));

    const tags: string[] = [];
    if (moneySigs.has(seg.nakshatraLord) && subMoney.length > 0 && moneySigs.has(signL)) {
      tags.push(`MONEY[2,11] SignL+StarL:${seg.nakshatraLord} Subs:[${subMoney.join(',')}]`);
    }
    if (statusSigs.has(seg.nakshatraLord) && subStatus.length > 0 && statusSigs.has(signL)) {
      tags.push(`STATUS[10,11] SignL+StarL:${seg.nakshatraLord} Subs:[${subStatus.join(',')}]`);
    }
    if (healthSigs.has(seg.nakshatraLord) && subHealth.length > 0 && (seg.graha === 'Saturn' || seg.graha === 'Rahu' || seg.graha === 'Ketu')) {
      tags.push(`HEALTH-CAUTION[6,8,12] StarL:${seg.nakshatraLord} Subs:[${subHealth.join(',')}]`);
    }

    if (tags.length > 0) {
      lines.push(
        `- KP TRANSIT (${seg.graha}${seg.isRetro ? ' R' : ''}): ${seg.startIso}..${seg.endIso} | ${seg.signName} (SignL:${signL}) | ${seg.nakshatra} (StarL:${seg.nakshatraLord}) | ${tags.join(' || ')}`
      );
    }
  }
  return lines.slice(0, 18);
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
  rulingPlanets?: KpRulingPlanets;
  horaryResult?: KpHoraryResult | null;
}): NatalDashaPromptResult {
  const {
    evaluation,
    lifetimeEval,
    dashaTree,
    kpModel,
    kpDomains,
    includeKpTransits,
    focusQuestion,
    todayIso = new Date().toISOString().slice(0, 10),
    rulingPlanets,
    horaryResult
  } = params;

  const formatDbaBlock = (title: string, rows: KpDbaWindowSummary[], metricLabel: string) => {
    const lines = rows.map(
      (r, i) =>
        `  #${i + 1} [${r.horizon.toUpperCase()}] ${r.mdLord} MD > ${r.adLord} AD (${r.startDate}..${r.endDate}) | ${metricLabel}: ${r.kpScore}% | ${r.kpAgreementNote} | Top PDs: ${r.topPdNote}`
    );
    return `${title}:\n${lines.join('\n') || '  (None computed)'}`;
  };

  const { activeAndNearTermPdLines, fullChronologicalAdLines } = buildKpChronologicalDbaSections({
    kpModel,
    lifetimeEval,
    dashaTree,
    todayIso,
    nearTermMonths: 24
  });

  const systemInstruction =
    'You are a master Krishnamurti Paddhati (KP Astrology) astrologer. Produce an ultra-precise, deeply practical General Lifetime & Life Overview prediction strictly using the KP System ONLY (12 Placidus Bhava Cuspal Sub-Lords, KP New Ayanamsa, Planet -> Star-Lord -> Sub-Lord -> Sub-Sub Lord, 4-Step ABCD House Significations S1..S4, Untenanted Planet Priority, Rahu/Ketu Nodal Agents, Ruling Planets, Optional KP Horary 1-249, and Vimshottari MD > AD > PD DBA Hierarchy). STRICT RULE: Do NOT use Parashara Yogas, Ashtakavarga/SAV/BAV, Shadbala, Divisional Vargas (D9/D10), or Jaimini Karakas/Arudhas anywhere in this KP-only report. Always present Upcoming & Active periods FIRST and Past/Elapsed periods LAST. Apply the exact [Strong] / [Mixed] / [Weak] definitions and Missing-Data rules supplied in the prompt. Never fabricate planetary longitudes, sub-lords, or dates outside the supplied data.';

  const transitLines = includeKpTransits
    ? buildKpGeneralTransitAgreementLines({
        todayIso,
        lagnaIdx: evaluation.lagnaIdx,
        moonIdx: evaluation.moonIdx,
        kpModel
      })
    : [];

  const blocks: string[] = [
    `[PERSON & BIRTH METADATA — KP SYSTEM ONLY]\nPerson ID: ${evaluation.personId} | Name: ${evaluation.profile?.person_name || evaluation.personId}\nReference Date (Today): ${todayIso}\nKP Lagna Anchor: ${kpModel.lagnaInfo.signName} ${kpModel.lagnaInfo.degInSignStr} (StarL: ${kpModel.lagnaInfo.starLord} | SubL: ${kpModel.lagnaInfo.subLord} | SubSub: ${kpModel.lagnaInfo.subSubLord})\nCusp System: ${kpModel.hasExactPlacidus ? 'Placidus Semi-Arc Cusps (1..12)' : 'Equal-House Fallback (Exact Birth Time/Place Missing)'} | Ayanamsa: ${kpModel.ayanamsaLabel}\nMoon Rashi / Star: ${evaluation.moonSign} / ${evaluation.janmaStar}\nTransit Inclusion Mode: ${includeKpTransits ? 'STRICTLY FILTERED KP TRANSIT SIGN-STAR-SUB LOCKS (36M)' : 'ZERO TRANSITS (PURELY NATAL KP + DBA ONLY)'}`,

    `[KP 12 CUSPS, STAR/SUB-LORDS & 4-STEP ABCD SIGNIFICATORS]\n${formatKpModelBlocks(kpModel)}`,

    getKpConfidenceAndMissingRulesBlock(kpModel),

    [
      '[KP GENERAL PREDICTION SCORECARD: MONEY, STATUS, HEALTH, PROPERTY & MARRIAGE]',
      `1. MONEY CAPABILITY & WEALTH ACCUMULATION: ${kpDomains.moneyDetail}`,
      `2. STATUS, POSITION & AUTHORITY RISE: ${kpDomains.statusDetail}`,
      `3. HEALTH, VITALITY & DISEASE VULNERABILITY: ${kpDomains.healthDetail}`,
      `4. PROPERTY & HOME PURCHASE (4th CSL -> [4,11,12]): ${kpModel.propertyPromiseNote}`,
      `5. MARRIAGE & PARTNERSHIP (7th CSL -> [2,7,11]): ${kpModel.lovePromiseNote}`,
      '',
      formatDbaBlock('A. KP MONEY & EARNING PERIODS ([2, 6, 10, 11] vs [5, 8, 12] Drain — Upcoming First, Past Last)', kpDomains.moneyTopPeriods, 'KP Earning %'),
      '',
      formatDbaBlock('B. KP STATUS, RANK & PEAK RISE PERIODS ([1, 9, 10, 11] — Upcoming First, Past Last)', kpDomains.statusTopPeriods, 'KP Status %'),
      '',
      formatDbaBlock('C. KP HEALTH WATCH-OUT & RECOVERY CORRIDORS ([1, 6, 8, 12] + Maraka [2, 7] — Upcoming First, Past Last)', kpDomains.healthWatchPeriods, 'KP Health Watch %'),
      '',
      formatDbaBlock('D. KP PROPERTY PURCHASE WINDOWS ([4, 11, 12] — Upcoming First, Past Last)', kpDomains.propertyTopPeriods, 'KP Property %'),
      '',
      formatDbaBlock('E. KP MARRIAGE WINDOWS ([2, 7, 11] — Upcoming First, Past Last)', kpDomains.marriageTopPeriods, 'KP Marriage %')
    ].join('\n'),

    [
      `[ACTIVE & NEAR-TERM CHRONOLOGICAL DBA — EXACT CURRENT & NEXT 24M PRATYANTARAS (MD > AD > PD)]`,
      ...(activeAndNearTermPdLines.length > 0 ? activeAndNearTermPdLines : ['(No PD intervals overlapping next 24M)'])
    ].join('\n'),

    `[COMPLETE LIFETIME KP VIMSHOTTARI AD STREAM (${fullChronologicalAdLines.length} ADs Across ${dashaTree.length} Mahadashas — Complete Chronological Record)]\n${fullChronologicalAdLines.join('\n')}`
  ];

  if (rulingPlanets) {
    blocks.push(formatKpRulingPlanetsBlock(rulingPlanets));
  }

  if (horaryResult) {
    blocks.push(formatKpHoraryBlock(horaryResult));
  }

  if (includeKpTransits) {
    blocks.push(
      `[FILTERED KP TRANSIT SIGN-STAR-SUB CONFLUENCE (NEXT 36 MONTHS FROM ${todayIso})]\n${
        transitLines.length > 0 ? transitLines.join('\n') : '(No high-selectivity Primary Sign+Star+Sub confluence triggered in 36M)'
      }`
    );
  }

  blocks.push(
    [
      '[KP-ONLY TASK & RULES]',
      '1. Apply pure Krishnamurti Paddhati (KP) judgement ONLY: evaluate each question via its primary Bhava Cuspal Sub-Lord (CSL) and what the CSL signifies via its Star-Lord (Steps 1 & 3 — primary source of results), itself (Steps 2 & 4), and its own Sub-Lord (confirming quality/delivery). Respect Untenanted Planet direct priority and Rahu/Ketu nodal agent chains.',
      '2. NO Parashara yogas, NO Ashtakavarga/SAV/Shadbala, NO D9/D10 divisional rules, and NO Jaimini Karakas/Arudhas.',
      includeKpTransits
        ? '3. Use the supplied [FILTERED KP TRANSIT SIGN-STAR-SUB CONFLUENCE] + [KP RULING PLANETS] to lock exact Gochara delivery windows only where they agree with active MD > AD > PD lords.'
        : '3. STRICTLY ZERO TRANSITS: base every timing call solely on KP Cuspal Sub-Lords + Vimshottari MD > AD > PD DBA windows (plus Ruling Planets / Horary if supplied).',
      '4. Order every ranked list Upcoming & Active FIRST, and Past/Elapsed LAST. Apply exact [Strong], [Mixed], or [Weak] promise ratings strictly per [KP CONFIDENCE CALIBRATION & MISSING-DATA RULE]. Never omit the currently running PD or next chronological PDs from [ACTIVE & NEAR-TERM CHRONOLOGICAL DBA].',
      getKpFollowUpDomainRoutingRules()
    ].join('\n'),

    [
      '[OUTPUT STRUCTURE]',
      'Respond in clean, publication-grade Markdown prose and pipe tables (NO JSON fences, NO raw HTML tags like <br> or <b>). Leave blank lines before/after headings, lists, and tables. Deliver ALL 6 sections below thoroughly:',
      '',
      '### 1. Native\'s Capability to Earn & Accumulate Money (KP Wealth Promise)',
      '- First note the Ephemeris/Cusp Basis (`Placidus + KP Ayanamsa` vs `Equal-House Fallback` if TOB/place is missing).',
      '- Judge the **2nd CSL**, **11th CSL**, **6th CSL**, and **10th CSL** (`[2, 6, 10, 11]` inflow vs `[5, 8, 12]` drain). Mark capability `[Strong]`, `[Mixed]`, or `[Weak]`.',
      '',
      '### 2. KP Money & Earning Periods (Exact MD > AD > PD Windows — Upcoming First, Past Last)',
      '- Provide a ranked table and breakdown of the **strongest Money & Earning Periods** across life (Upcoming/Active first, Past last), explicitly starting with the current active `MD > AD > PD` and next chronological PDs.',
      '',
      '### 3. Status, Position & Peak Rise (1st, 9th, 10th & 11th CSLs)',
      '- Judge social/professional status and peak rise via **1st, 9th, 10th, and 11th CSLs** connecting `[1, 9, 10, 11]` with exact `MD > AD > PD` dates.',
      '',
      '### 4. Health, Vitality & Vulnerability Corridors (1st, 6th, 8th & 12th CSLs)',
      '- Judge constitutional immunity via **1st CSL** (`[1, 5, 11]` recovery vs `[6, 8, 12]` vulnerability) alongside **6th, 8th, and 12th CSLs** + Maraka `[2, 7]`.',
      '',
      '### 5. Overall Life Lifeline, Marriage, Property & Ruling Planets / Horary Snapshot (KP Only)',
      '- Summarize the chronological Mahadasha lifeline, calibrated **Marriage (`7th CSL -> [2, 7, 11]`)**, **Property Purchase (`4th CSL -> [4, 11, 12]`)**, and **Ruling Planets (RP)**' +
        (horaryResult ? ` + **KP Horary #${horaryResult.horaryNumber}**` : '') +
        '.',
      includeKpTransits
        ? '- Highlight the selective **Filtered KP Transit Confluence (Next 36 Months)** agreeing with active DBA lords.'
        : '',
      '',
      '### 6. KP Master Summary Matrix & DBA Schedule',
      '- Provide a clean Markdown pipe table (`| Life Domain | Primary KP CSLs | Signified Houses (4-Step) | Rating | Best Upcoming MD > AD > PD Windows |`) covering Money Capability, Peak Earning, Status/Authority, Health/Recovery, Property Purchase (`4,11,12`), and Marriage (`2,7,11`).'
    ]
      .filter(Boolean)
      .join('\n'),

    `[FOCUS QUESTION]\n${
      focusQuestion?.trim()
        ? focusQuestion.trim()
        : 'Deliver a complete KP-Only General Prediction covering KP chart precision/basis, Money Capability, best Money & Earning Periods, Status & Rise, Health & Vulnerabilities, Property [4,11,12], Marriage [2,7,11], and Overall Life Lifeline (Upcoming/Active first, Past last).'
    }`
  );

  const prompt = blocks.join('\n\n');
  return {
    prompt,
    systemInstruction,
    scope: 'general_lifetime',
    scopeLabel: includeKpTransits
      ? 'Strict KP System Only — General Overview (Placidus/RP + KP Transits)'
      : 'Strict KP System Only — Lifetime General Predictions (Zero Transits)',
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
    `[PRIOR KP GENERAL REPORT SUMMARY — DO NOT REPEAT VERBATIM (${providerLabel.toUpperCase()})]\n${priorReportMarkdown.trim()}`
  ];

  if (priorFollowUps.length > 0) {
    extraBlocks.push(
      `[PRIOR KP FOLLOW-UP CLARIFICATIONS]\n${priorFollowUps
        .map((t, i) => `Follow-Up Q${i + 1}: ${t.question.trim()}\nFollow-Up A${i + 1}:\n${t.answerMarkdown.trim()}`)
        .join('\n\n---\n\n')}`
    );
  }

  extraBlocks.push(
    [
      '[OUTPUT STRUCTURE]',
      `Respond in clean Markdown prose and pipe tables (NO JSON fences, NO raw HTML tags). Strictly use KP System ONLY (12 Bhava Cuspal Sub-Lords, Star-Lord -> Sub-Lord -> Sub-Sub Lord, 4-Step ABCD, Untenanted rules, Ruling Planets, Horary if present, Vimshottari MD > AD > PD${
        includeKpTransits ? ', and filtered KP Transit locks' : ', and ZERO Gochara transits'
      }). DO NOT bring in Parashara Yogas, SAV/BAV, Shadbala, D9/D10, or Jaimini.`,
      getKpFollowUpDomainRoutingRules(),
      '### 1. Direct KP Answer & Calibrated Verdict ([Strong] / [Mixed] / [Weak])',
      '### 2. Primary KP Cuspal Sub-Lord, 4-Step ABCD & Exact MD > AD > PD / RP / Horary Proof',
      '### 3. Practical Next-Step Summary'
    ].join('\n'),
    `[FOLLOW-UP QUESTION]\n${followUpQuestion.trim()}`
  );

  return {
    prompt: [coreBasePrompt, ...extraBlocks].join('\n\n'),
    systemInstruction: baseSystemInstruction
  };
}


