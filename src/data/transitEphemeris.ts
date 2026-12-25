/**
 * Client-Side Vedic Astronomical Ephemeris & Gochara (Transit) Engine.
 * Exact analytical formulas mirroring scripts/vedic_ephemeris.py for 9 Grahas.
 */

export interface GrahaTransitPosition {
  graha_key: string;
  graha_name: string;
  graha_tamil: string;
  sidereal_longitude: number;
  transit_rashi_index: number;
  transit_rashi_name: string;
  transit_rashi_tamil: string;
  rashi_lord: string;
  degree_in_sign_float: number;
  degree_sputa: string;
  relative_to_natal_lagna: {
    house_number: number;
    house_title: string;
    description: string;
  };
  relative_to_natal_rashi: {
    house_number: number;
    house_title: string;
    description: string;
  };
  graha_pada_chara: {
    nakshatra_name: string;
    nakshatra_lord: string;
    pada: number;
    chara_summary: string;
  };
  is_retrograde: boolean;
  motion_state: string;
  motion_type: 'Normal' | 'Vakra' | 'Adisara';
  motion_description: string;
}

export interface TransitTimelineEvent {
  graha_name: string;
  graha_tamil: string;
  transit_rashi_name: string;
  transit_rashi_tamil: string;
  house_from_natal_lagna: number;
  house_from_natal_lagna_title: string;
  house_from_natal_rashi: number;
  house_from_natal_rashi_title: string;
  nakshatra_name: string;
  pada: number;
  start_date: string;
  end_date: string;
  is_retrograde: boolean;
  summary_text: string;
}

export interface TransitEphemerisPayload {
  requested_timeline: {
    start_date: string;
    end_date: string;
    span_days: number;
    span_years: number;
  };
  natal_reference: {
    natal_lagna_sign: string;
    natal_lagna_index: number;
    natal_rashi_sign: string;
    natal_rashi_index: number;
  };
  transit_snapshot_start: GrahaTransitPosition[];
  transit_snapshot_end: GrahaTransitPosition[];
  major_transits_timeline_count: number;
  major_transits_timeline: TransitTimelineEvent[];
}

export const RASHI_LIST_META = [
  { index: 1, tamil: "மேஷம்", eng: "Mesham (Aries)", lord: "Mars (Sevvai)" },
  { index: 2, tamil: "ரிஷபம்", eng: "Rishabam (Taurus)", lord: "Venus (Sukra)" },
  { index: 3, tamil: "மிதுனம்", eng: "Mithunam (Gemini)", lord: "Mercury (Budha)" },
  { index: 4, tamil: "கடகம்", eng: "Katakam (Cancer)", lord: "Moon (Chandra)" },
  { index: 5, tamil: "சிம்மம்", eng: "Simham (Leo)", lord: "Sun (Surya)" },
  { index: 6, tamil: "கன்னி", eng: "Kanni (Virgo)", lord: "Mercury (Budha)" },
  { index: 7, tamil: "துலாம்", eng: "Thulaam (Libra)", lord: "Venus (Sukra)" },
  { index: 8, tamil: "விருச்சிகம்", eng: "Vrischigam (Scorpio)", lord: "Mars (Sevvai)" },
  { index: 9, tamil: "தனுசு", eng: "Dhanus (Sagittarius)", lord: "Jupiter (Guru)" },
  { index: 10, tamil: "மகரம்", eng: "Makaram (Capricorn)", lord: "Saturn (Sani)" },
  { index: 11, tamil: "கும்பம்", eng: "Kumbam (Aquarius)", lord: "Saturn (Sani)" },
  { index: 12, tamil: "மீனம்", eng: "Meenam (Pisces)", lord: "Jupiter (Guru)" },
];

export const NAKSHATRAS = [
  "Ashwini", "Bharani", "Krittika", "Rohini", "Mrigashira", "Ardra",
  "Punarvasu", "Pushya", "Ashlesha", "Magha", "Purva Phalguni", "Uttara Phalguni",
  "Hasta", "Chitra", "Swati", "Vishakha", "Anuradha", "Jyeshtha",
  "Mula", "Purva Ashadha", "Uttara Ashadha", "Shravana", "Dhanishta", "Shatabhisha",
  "Purva Bhadrapada", "Uttara Bhadrapada", "Revati"
];

export const NAKSHATRA_LORDS = [
  "Ketu", "Venus (Sukra)", "Sun (Surya)", "Moon (Chandra)", "Mars (Sevvai)", "Rahu",
  "Jupiter (Guru)", "Saturn (Sani)", "Mercury (Budha)",
  "Ketu", "Venus (Sukra)", "Sun (Surya)", "Moon (Chandra)", "Mars (Sevvai)", "Rahu",
  "Jupiter (Guru)", "Saturn (Sani)", "Mercury (Budha)",
  "Ketu", "Venus (Sukra)", "Sun (Surya)", "Moon (Chandra)", "Mars (Sevvai)", "Rahu",
  "Jupiter (Guru)", "Saturn (Sani)", "Mercury (Budha)"
];

export function getNakshatraAndPadaFromLongitude(totalSiderealLongitude: number) {
  const norm = normalize360(totalSiderealLongitude);
  const nakSpan = 40.0 / 3.0; // 13° 20' = 13.3333°
  const nakIdx = Math.floor(norm / nakSpan) % 27;
  const nakName = NAKSHATRAS[nakIdx];
  const nakLord = NAKSHATRA_LORDS[nakIdx];
  const padaSpan = 10.0 / 3.0; // 3° 20' = 3.3333°
  const pada = Math.floor((norm % nakSpan) / padaSpan) + 1;
  return {
    nakshatra_name: nakName,
    nakshatra_lord: nakLord,
    pada,
    chara_summary: `${nakName} (Pada ${pada})`
  };
}

const NAKSHATRA_ALIASES: Record<string, string> = {
  aswini: 'Ashwini',
  ashwini: 'Ashwini',
  bharani: 'Bharani',
  krittika: 'Krittika',
  karthigai: 'Krittika',
  rohini: 'Rohini',
  mrigashira: 'Mrigashira',
  mrigasira: 'Mrigashira',
  mrigashirsha: 'Mrigashira',
  ardra: 'Ardra',
  thiruvathirai: 'Ardra',
  punarvasu: 'Punarvasu',
  punarpusam: 'Punarvasu',
  pushya: 'Pushya',
  poosam: 'Pushya',
  ashlesha: 'Ashlesha',
  ayilyam: 'Ashlesha',
  magha: 'Magha',
  makam: 'Magha',
  purvaphalguni: 'Purva Phalguni',
  pooram: 'Purva Phalguni',
  uttaraphalguni: 'Uttara Phalguni',
  uthiram: 'Uttara Phalguni',
  hasta: 'Hasta',
  hastham: 'Hasta',
  chitra: 'Chitra',
  chithirai: 'Chitra',
  swati: 'Swati',
  swathi: 'Swati',
  vishakha: 'Vishakha',
  visakham: 'Vishakha',
  anuradha: 'Anuradha',
  anusham: 'Anuradha',
  jyeshtha: 'Jyeshtha',
  jyeshta: 'Jyeshtha',
  kettai: 'Jyeshtha',
  mula: 'Mula',
  moola: 'Mula',
  moolam: 'Mula',
  purvaashadha: 'Purva Ashadha',
  pooradam: 'Purva Ashadha',
  uttaraashadha: 'Uttara Ashadha',
  uthiradam: 'Uttara Ashadha',
  shravana: 'Shravana',
  thiruvonam: 'Shravana',
  dhanishta: 'Dhanishta',
  dhanishtha: 'Dhanishta',
  avittam: 'Dhanishta',
  shatabhisha: 'Shatabhisha',
  sadayam: 'Shatabhisha',
  purvabhadrapada: 'Purva Bhadrapada',
  poorattadhi: 'Purva Bhadrapada',
  uttarabhadrapada: 'Uttara Bhadrapada',
  uthirattadhi: 'Uttara Bhadrapada',
  revati: 'Revati',
  revathi: 'Revati'
};

/**
 * Normalizes English/Tamil/variant Nakshatra strings into the canonical NAKSHATRAS entry.
 */
export function toCanonicalNakshatraName(rawName?: string): string {
  if (!rawName) return '';
  const cleaned = rawName.toLowerCase();
  // Check exact canonical name substring first (longest first avoids Purva/Uttara or Ashadha ambiguity)
  const ordered = [...NAKSHATRAS].sort((a, b) => b.length - a.length);
  for (const canonical of ordered) {
    if (cleaned.includes(canonical.toLowerCase())) {
      return canonical;
    }
  }
  const stripped = cleaned.replace(/\(.*?\)/g, '').replace(/[^a-z]/g, '');
  if (NAKSHATRA_ALIASES[stripped]) return NAKSHATRA_ALIASES[stripped];
  const allAlpha = cleaned.replace(/[^a-z]/g, '');
  for (const [alias, canonical] of Object.entries(NAKSHATRA_ALIASES)) {
    if (allAlpha.includes(alias)) return canonical;
  }
  return rawName.split(' (')[0].trim();
}

/**
 * Returns the ruling Graha (e.g. "Mars (Sevvai)") for any Nakshatra name or alias.
 */
export function getNakshatraLordByName(rawName?: string): string {
  const canonical = toCanonicalNakshatraName(rawName);
  const idx = NAKSHATRAS.indexOf(canonical);
  return idx >= 0 ? NAKSHATRA_LORDS[idx] : '';
}

const HOUSE_TITLES: Record<number, string> = {
  1: "1st - Tanu (Self)",
  2: "2nd - Dhana (Wealth)",
  3: "3rd - Sahaja (Courage)",
  4: "4th - Sukha (Mother)",
  5: "5th - Putra (Wisdom)",
  6: "6th - Roga / Ari (Enemies)",
  7: "7th - Kalatra (Spouse)",
  8: "8th - Ashtama (Longevity)",
  9: "9th - Bhagya (Fortune)",
  10: "10th - Karma (Career)",
  11: "11th - Labha (Gains)",
  12: "12th - Vyaya (Moksha)"
};

function dateToJD(date: Date): number {
  let year = date.getUTCFullYear();
  let month = date.getUTCMonth() + 1;
  const day = date.getUTCDate() + (date.getUTCHours() + (date.getUTCMinutes() + date.getUTCSeconds() / 60) / 60) / 24;

  if (month <= 2) {
    year -= 1;
    month += 12;
  }
  const a = Math.floor(year / 100);
  const b = 2 - a + Math.floor(a / 4);
  return Math.floor(365.25 * (year + 4716)) + Math.floor(30.6001 * (month + 1)) + day + b - 1524.5;
}

function calculateLahiriAyanamsha(jd: number): number {
  const t = (jd - 2451545.0) / 36525.0;
  return 23.85709167 + (5029.0966 * t + 1.1116 * t * t) / 3600.0;
}

function normalize360(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function toDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

function formatSputa(degInSign: number): string {
  const d = Math.floor(degInSign);
  const mFloat = (degInSign - d) * 60;
  const m = Math.floor(mFloat);
  const s = Math.floor((mFloat - m) * 60);
  return `${String(d).padStart(2, '0')}° ${String(m).padStart(2, '0')}' ${String(s).padStart(2, '0')}"`;
}

function solveKepler(M_rad: number, e: number): number {
  let E = M_rad;
  for (let i = 0; i < 15; i++) {
    const delta = (E - e * Math.sin(E) - M_rad) / (1.0 - e * Math.cos(E));
    E -= delta;
    if (Math.abs(delta) < 1e-10) break;
  }
  return E;
}

// NASA JPL J2000 Keplerian Elements & Centennial Rates (1800-2050 AD)
// [a0, da, e0, de, I0, dI, L0, dL, wbar0, dwbar, O0, dO]
const JPL_3D_ELEMENTS: Record<string, [number, number, number, number, number, number, number, number, number, number, number, number]> = {
  Earth:   [1.00000261,  0.00000562, 0.01671123, -0.00004392, -0.00001531, -0.01294668, 100.46457166,  35999.37244981, 102.93768193,  0.32327364,   0.0,         0.0],
  Mercury: [0.38709927,  0.00000037, 0.20563593,  0.00001906,  7.00497902, -0.00594749, 252.25032350, 149472.67411175,  77.45779628,  0.16047689,  48.33076593, -0.12534081],
  Venus:   [0.72333566,  0.00000390, 0.00677672, -0.00004107,  3.39467605, -0.00078890, 181.97909950,  58517.81538729, 131.60246718,  0.00268329,  76.67984255, -0.27769418],
  Mars:    [1.52371034,  0.00001847, 0.09339410,  0.00007882,  1.84969142, -0.00813131,  -4.55343205,  19140.30268499, -23.94362959,  0.44441088,  49.55953891, -0.29257343],
  Jupiter: [5.20288700, -0.00011607, 0.04838624, -0.00013253,  1.30439695, -0.00183714,  34.39644051,   3034.74612775,  14.72847983,  0.21252668, 100.47390909,  0.20469106],
  Saturn:  [9.53667594, -0.00125060, 0.05386179, -0.00050991,  2.48599187,  0.00193609,  49.95424423,   1222.49362201,  92.59887831, -0.41897216, 113.66242448, -0.28867794]
};

function getHeliocentricEclipticXY(planet: string, T: number): { x: number; y: number } {
  const el = JPL_3D_ELEMENTS[planet];
  const [a0, da, e0, de, I0, dI, L0, dL, w0, dw, O0, dO] = el;
  const a = a0 + da * T;
  const e = e0 + de * T;
  const I = toRad(I0 + dI * T);
  const L = L0 + dL * T;
  const wbar = w0 + dw * T;
  const O = toRad(O0 + dO * T);
  const w = toRad(wbar - (O0 + dO * T));
  const M_rad = toRad(normalize360(L - wbar));
  const E = solveKepler(M_rad, e);
  const xp = a * (Math.cos(E) - e);
  const yp = a * Math.sqrt(Math.max(0, 1.0 - e * e)) * Math.sin(E);

  const cw = Math.cos(w), sw = Math.sin(w);
  const cO = Math.cos(O), sO = Math.sin(O);
  const cI = Math.cos(I);

  return {
    x: (cw * cO - sw * sO * cI) * xp + (-sw * cO - cw * sO * cI) * yp,
    y: (cw * sO + sw * cO * cI) * xp + (-sw * sO + cw * cO * cI) * yp
  };
}

function getPlanetTropicalLongitude(planet: string, jd: number): number {
  const T = (jd - 2451545.0) / 36525.0;

  if (planet === "Sun") {
    const L0 = normalize360(280.46646 + 36000.76983 * T);
    const M = normalize360(357.52911 + 35999.05029 * T);
    const C = (1.914602 - 0.004817 * T) * Math.sin(toRad(M)) + 0.019993 * Math.sin(toRad(2 * M));
    return normalize360(L0 + C);
  }

  if (planet === "Moon") {
    const L_prime = normalize360(218.3164477 + 481267.88123421 * T);
    const D = normalize360(297.8501921 + 445267.1114034 * T);
    const M = normalize360(357.5291092 + 35999.0502909 * T);
    const M_prime = normalize360(134.9633964 + 477198.8675055 * T);
    const d_lambda = 6.288774 * Math.sin(toRad(M_prime)) + 1.274027 * Math.sin(toRad(2 * D - M_prime)) + 0.658314 * Math.sin(toRad(2 * D)) - 0.185116 * Math.sin(toRad(M));
    return normalize360(L_prime + d_lambda);
  }

  if (planet === "Rahu") {
    return normalize360(125.04452 - 1934.136261 * T);
  }

  if (planet === "Ketu") {
    const rahu = getPlanetTropicalLongitude("Rahu", jd);
    return normalize360(rahu + 180.0);
  }

  if (JPL_3D_ELEMENTS[planet]) {
    const pe = getHeliocentricEclipticXY("Earth", T);
    const pp = getHeliocentricEclipticXY(planet, T);
    const Xg = pp.x - pe.x;
    const Yg = pp.y - pe.y;
    const j2000Lon = normalize360(toDeg(Math.atan2(Yg, Xg)));
    // Precess from J2000 ecliptic frame to mean equinox of date (so subtracting Lahiri(jd) yields true sidereal longitude)
    const precessionDeg = (5029.0966 * T + 1.1116 * T * T) / 3600.0;
    return normalize360(j2000Lon + precessionDeg);
  }

  return 0.0;
}

export function getGrahaTransitPosition(
  planetKey: string,
  date: Date,
  natalLagnaIdx: number = 9,
  natalRashiIdx: number = 8
): GrahaTransitPosition {
  const jd = dateToJD(date);
  const ayanamsha = calculateLahiriAyanamsha(jd);

  const trop = getPlanetTropicalLongitude(planetKey, jd);
  const sidereal = normalize360(trop - ayanamsha);

  // Instantaneous daily speed via symmetric central difference (eliminates forward-step station phase lag)
  const hDays = 0.01;
  const sidPrev = normalize360(getPlanetTropicalLongitude(planetKey, jd - hDays) - calculateLahiriAyanamsha(jd - hDays));
  const sidNext = normalize360(getPlanetTropicalLongitude(planetKey, jd + hDays) - calculateLahiriAyanamsha(jd + hDays));
  let diff = sidNext - sidPrev;
  if (diff > 180) diff -= 360;
  if (diff < -180) diff += 360;
  const diffPerDay = diff / (2 * hDays);

  const isRetrograde = planetKey === "Rahu" || planetKey === "Ketu" ? true : diffPerDay < 0;

  const signIndex = Math.floor(sidereal / 30.0) + 1;
  const degInSign = sidereal % 30.0;
  const rashiMeta = RASHI_LIST_META[signIndex - 1];

  const houseFromLagna = (((signIndex - natalLagnaIdx) % 12) + 12) % 12 + 1;
  const houseFromRashi = (((signIndex - natalRashiIdx) % 12) + 12) % 12 + 1;

  const nakSpan = 40.0 / 3.0;
  const nakIdx = Math.floor(sidereal / nakSpan) % 27;
  const nakName = NAKSHATRAS[nakIdx];
  const nakLord = NAKSHATRA_LORDS[nakIdx];

  const padaSpan = 10.0 / 3.0;
  const pada = Math.floor((sidereal % nakSpan) / padaSpan) + 1;

  const names: Record<string, string> = {
    Sun: "Sun (Surya)", Moon: "Moon (Chandra)", Mars: "Mars (Sevvai)",
    Mercury: "Mercury (Budha)", Jupiter: "Jupiter (Guru)", Venus: "Venus (Sukra)",
    Saturn: "Saturn (Sani)", Rahu: "Rahu", Ketu: "Ketu"
  };

  const tamils: Record<string, string> = {
    Sun: "சூரியன்", Moon: "சந்திரன்", Mars: "செவ்வாய்",
    Mercury: "புதன்", Jupiter: "குரு", Venus: "சுக்கிரன்",
    Saturn: "சனி", Rahu: "ராகு", Ketu: "கேது"
  };

  let motionType: 'Normal' | 'Vakra' | 'Adisara' = 'Normal';
  let motionDescription = 'Normal Direct Motion — Steady, organic unfolding.';

  if (isRetrograde) {
    motionType = 'Vakra';
    if (planetKey === 'Saturn') {
      motionDescription = 'Vakra (Retrograde) — Behaving abnormal to the normal; taking a contrarian direction against the standard flow/expectations; unconventional karmic settlement.';
    } else if (planetKey === 'Jupiter') {
      motionDescription = 'Vakra (Retrograde) — Introspective reassessment of dharma, wisdom, and beliefs; inner recalibration before external fruition.';
    } else {
      motionDescription = 'Vakra (Retrograde) — Non-linear, introspective transit motion.';
    }
  } else if (planetKey === 'Jupiter' && diffPerDay > 0.12) {
    motionType = 'Adisara';
    motionDescription = 'Adisara (Accelerated / Fast Ingress) — Guru ceases gentle advising and forcefully pushes native to execute; impatient forward momentum to get the job done.';
  } else if (planetKey === 'Saturn' && diffPerDay > 0.055) {
    motionType = 'Adisara';
    motionDescription = 'Adisara (Accelerated Motion) — Rapid sign transit forcing urgent structural adjustments.';
  }

  return {
    graha_key: planetKey,
    graha_name: names[planetKey] || planetKey,
    graha_tamil: tamils[planetKey] || planetKey,
    sidereal_longitude: parseFloat(sidereal.toFixed(4)),
    transit_rashi_index: signIndex,
    transit_rashi_name: rashiMeta.eng,
    transit_rashi_tamil: rashiMeta.tamil,
    rashi_lord: rashiMeta.lord,
    degree_in_sign_float: parseFloat(degInSign.toFixed(4)),
    degree_sputa: formatSputa(degInSign),
    relative_to_natal_lagna: {
      house_number: houseFromLagna,
      house_title: HOUSE_TITLES[houseFromLagna] || `House ${houseFromLagna}`,
      description: `${houseFromLagna}th house from Natal Lagna (${RASHI_LIST_META[natalLagnaIdx - 1]?.eng || 'Lagna'})`
    },
    relative_to_natal_rashi: {
      house_number: houseFromRashi,
      house_title: HOUSE_TITLES[houseFromRashi] || `House ${houseFromRashi}`,
      description: `${houseFromRashi}th house from Janma Rashi (${RASHI_LIST_META[natalRashiIdx - 1]?.eng || 'Rashi'})`
    },
    graha_pada_chara: {
      nakshatra_name: nakName,
      nakshatra_lord: nakLord,
      pada: pada,
      chara_summary: `${nakName} (Pada ${pada})`
    },
    is_retrograde: isRetrograde,
    motion_state: isRetrograde ? "Retrograde (வக்ரம்)" : (motionType === 'Adisara' ? "Accelerated (அதிசாரம்)" : "Direct (நேர்கதி)"),
    motion_type: motionType,
    motion_description: motionDescription
  };
}

export function generateClientTransitTimeline(
  startDateStr: string,
  endDateStr: string,
  natalLagnaIdx: number = 9,
  natalRashiIdx: number = 8
): TransitEphemerisPayload {
  const parseMiddayUtc = (ds: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(ds.trim()) ? new Date(`${ds.trim()}T12:00:00Z`) : new Date(ds);
  const dStart = parseMiddayUtc(startDateStr);
  const dEnd = parseMiddayUtc(endDateStr);

  if (isNaN(dStart.getTime()) || isNaN(dEnd.getTime()) || dStart >= dEnd) {
    return {
      requested_timeline: {
        start_date: startDateStr || '2026-01-01',
        end_date: endDateStr || '2028-01-01',
        span_days: 0,
        span_years: 0
      },
      natal_reference: {
        natal_lagna_sign: RASHI_LIST_META[natalLagnaIdx - 1]?.eng || "Dhanus (Sagittarius)",
        natal_lagna_index: natalLagnaIdx,
        natal_rashi_sign: RASHI_LIST_META[natalRashiIdx - 1]?.eng || "Vrischigam (Scorpio)",
        natal_rashi_index: natalRashiIdx
      },
      transit_snapshot_start: [],
      transit_snapshot_end: [],
      major_transits_timeline_count: 0,
      major_transits_timeline: []
    };
  }

  const totalDays = Math.max(1, Math.round((dEnd.getTime() - dStart.getTime()) / (1000 * 60 * 60 * 24)));

  const planets = ["Jupiter", "Saturn", "Mars", "Rahu", "Ketu", "Venus", "Mercury", "Sun", "Moon"];
  const snapshotStart = planets.map(p => getGrahaTransitPosition(p, dStart, natalLagnaIdx, natalRashiIdx));
  const snapshotEnd = planets.map(p => getGrahaTransitPosition(p, dEnd, natalLagnaIdx, natalRashiIdx));

  const DAY_MS = 24 * 60 * 60 * 1000;
  const stepDays = totalDays > 3650 ? 5 : (totalDays > 365 ? 2 : 1);
  const tracked = ["Jupiter", "Saturn", "Rahu", "Ketu", "Mars", "Sun", "Venus", "Mercury", ...(totalDays <= 365 ? ["Moon"] : [])];
  const timelineEvents: TransitTimelineEvent[] = [];

  for (const p of tracked) {
    let curr = new Date(dStart);
    let prevPos = getGrahaTransitPosition(p, curr, natalLagnaIdx, natalRashiIdx);
    let intervalStartStr = curr.toISOString().slice(0, 10);

    const pushSegment = (pos: GrahaTransitPosition, startStr: string, endStr: string) => {
      timelineEvents.push({
        graha_name: pos.graha_name,
        graha_tamil: pos.graha_tamil,
        transit_rashi_name: pos.transit_rashi_name,
        transit_rashi_tamil: pos.transit_rashi_tamil,
        house_from_natal_lagna: pos.relative_to_natal_lagna.house_number,
        house_from_natal_lagna_title: pos.relative_to_natal_lagna.house_title,
        house_from_natal_rashi: pos.relative_to_natal_rashi.house_number,
        house_from_natal_rashi_title: pos.relative_to_natal_rashi.house_title,
        nakshatra_name: pos.graha_pada_chara.nakshatra_name,
        pada: pos.graha_pada_chara.pada,
        start_date: startStr,
        end_date: endStr,
        is_retrograde: pos.is_retrograde,
        summary_text: `${pos.graha_name} in ${pos.transit_rashi_name} (${pos.relative_to_natal_lagna.house_number}th from Lagna, ${pos.relative_to_natal_rashi.house_number}th from Moon)${pos.is_retrograde ? ' [Retrograde / வக்ரம்]' : ' [Direct / நேர்கதி]'}`
      });
    };

    while (curr.getTime() < dEnd.getTime()) {
      const nextTime = Math.min(dEnd.getTime(), curr.getTime() + stepDays * DAY_MS);
      const nextDate = new Date(nextTime);
      const currPos = getGrahaTransitPosition(p, nextDate, natalLagnaIdx, natalRashiIdx);

      const stateChanged =
        currPos.transit_rashi_index !== prevPos.transit_rashi_index ||
        currPos.is_retrograde !== prevPos.is_retrograde;

      if (stateChanged) {
        // Pinpoint the exact day of sign ingress or retrograde/direct station
        let transitionTime = nextTime;
        let transitionPos = currPos;
        if (stepDays > 1) {
          for (let probeTime = curr.getTime() + DAY_MS; probeTime <= nextTime; probeTime += DAY_MS) {
            const probePos = getGrahaTransitPosition(p, new Date(probeTime), natalLagnaIdx, natalRashiIdx);
            if (
              probePos.transit_rashi_index !== prevPos.transit_rashi_index ||
              probePos.is_retrograde !== prevPos.is_retrograde
            ) {
              transitionTime = probeTime;
              transitionPos = probePos;
              break;
            }
          }
        }

        const transitionDateStr = new Date(transitionTime).toISOString().slice(0, 10);
        const dayBeforeMs = transitionTime - DAY_MS;
        const dayBeforeStr = new Date(dayBeforeMs).toISOString().slice(0, 10);
        const segmentEndStr = dayBeforeStr >= intervalStartStr ? dayBeforeStr : transitionDateStr;

        pushSegment(prevPos, intervalStartStr, segmentEndStr);

        intervalStartStr = transitionDateStr;
        prevPos = transitionPos;
        curr = new Date(transitionTime);

        if (transitionTime >= dEnd.getTime()) {
          pushSegment(prevPos, intervalStartStr, dEnd.toISOString().slice(0, 10));
        }
      } else if (nextTime === dEnd.getTime()) {
        pushSegment(prevPos, intervalStartStr, nextDate.toISOString().slice(0, 10));
        curr = nextDate;
      } else {
        curr = nextDate;
      }
    }
  }

  timelineEvents.sort((a, b) => a.start_date.localeCompare(b.start_date) || a.end_date.localeCompare(b.end_date));

  return {
    requested_timeline: {
      start_date: startDateStr,
      end_date: endDateStr,
      span_days: totalDays,
      span_years: parseFloat((totalDays / 365.25).toFixed(2))
    },
    natal_reference: {
      natal_lagna_sign: RASHI_LIST_META[natalLagnaIdx - 1]?.eng || "Dhanus (Sagittarius)",
      natal_lagna_index: natalLagnaIdx,
      natal_rashi_sign: RASHI_LIST_META[natalRashiIdx - 1]?.eng || "Vrischigam (Scorpio)",
      natal_rashi_index: natalRashiIdx
    },
    transit_snapshot_start: snapshotStart,
    transit_snapshot_end: snapshotEnd,
    major_transits_timeline_count: timelineEvents.length,
    major_transits_timeline: timelineEvents
  };
}

export const buildTransitEphemerisTimeline = generateClientTransitTimeline;


export interface MoonPhaseInfo {
  phase: 'Waxing' | 'Waning';
  paksha: 'Shukla Paksha' | 'Krishna Paksha';
  elongationDeg: number;
  illuminationPct: number;
  tithiNumber: number;
  phaseLabel: string;
}

/**
 * Computes lunar phase (Waxing / Shukla Paksha vs Waning / Krishna Paksha) from sidereal Moon-Sun elongation.
 */
export function getMoonPhaseForDate(date: Date): MoonPhaseInfo {
  const jd = dateToJD(date);
  const ayanamsha = calculateLahiriAyanamsha(jd);
  const sunLon = normalize360(getPlanetTropicalLongitude('Sun', jd) - ayanamsha);
  const moonLon = normalize360(getPlanetTropicalLongitude('Moon', jd) - ayanamsha);
  const elongationDeg = normalize360(moonLon - sunLon);
  const isWaxing = elongationDeg < 180;
  const illuminationPct = Math.round(((1 - Math.cos((elongationDeg * Math.PI) / 180)) / 2) * 100);
  const paksha: 'Shukla Paksha' | 'Krishna Paksha' = isWaxing ? 'Shukla Paksha' : 'Krishna Paksha';
  const tithiOffset = isWaxing ? elongationDeg : elongationDeg - 180;
  const tithiNumber = Math.min(15, Math.max(1, Math.floor(tithiOffset / 12) + 1));

  let phaseLabel = isWaxing ? 'Waxing Moon' : 'Waning Moon';
  if (elongationDeg < 12 || elongationDeg >= 348) {
    phaseLabel = isWaxing ? 'Waxing (New Moon / Amavasya)' : 'Waning (Dark Moon / Amavasya)';
  } else if (Math.abs(elongationDeg - 180) <= 12) {
    phaseLabel = isWaxing ? 'Waxing (Full Moon / Pournami)' : 'Waning (Full Moon / Pournami)';
  } else if (isWaxing) {
    phaseLabel = elongationDeg < 90 ? 'Waxing Crescent (Shukla)' : 'Waxing Gibbous (Shukla)';
  } else {
    phaseLabel = elongationDeg < 270 ? 'Waning Gibbous (Krishna)' : 'Waning Crescent (Krishna)';
  }

  return {
    phase: isWaxing ? 'Waxing' : 'Waning',
    paksha,
    elongationDeg: parseFloat(elongationDeg.toFixed(2)),
    illuminationPct,
    tithiNumber,
    phaseLabel
  };
}

export interface MonthlyMoonSpan {
  startDay: number;
  endDay: number;
  signIndex: number;
  signName: string;
  signTamil: string;
  houseNumber: number;
  label: string;
  moonPhase: 'Waxing' | 'Waning';
  paksha: 'Shukla Paksha' | 'Krishna Paksha';
  illuminationStartPct: number;
  illuminationEndPct: number;
  phaseTransitionNote?: string;
  nakshatras: string[];
}

/**
 * Calculates Moon's (Chandra's) ~2.25-day sign progression across the selected month.
 * Chandra is the mental trigger and immediate day-to-day fruition manifestor.
 */
export function calculateMonthlyMoonSpans(
  year: number,
  month: number, // 0..11
  natalLagnaIdx: number = 9
): MonthlyMoonSpan[] {
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const dailyPositions: Array<{
    day: number;
    signIndex: number;
    nakshatra: string;
    phaseInfo: MoonPhaseInfo;
  }> = [];

  for (let d = 1; d <= daysInMonth; d++) {
    const dt = new Date(Date.UTC(year, month, d, 12, 0, 0));
    const pos = getGrahaTransitPosition('Moon', dt, natalLagnaIdx);
    const phaseInfo = getMoonPhaseForDate(dt);
    dailyPositions.push({
      day: d,
      signIndex: pos.transit_rashi_index,
      nakshatra: pos.graha_pada_chara.nakshatra_name,
      phaseInfo
    });
  }

  const spans: MonthlyMoonSpan[] = [];
  let currentEntries: typeof dailyPositions = [];

  const finalizeSpan = (entries: typeof dailyPositions) => {
    if (entries.length === 0) return;
    const first = entries[0];
    const last = entries[entries.length - 1];
    const mid = entries[Math.floor(entries.length / 2)];
    const meta = RASHI_LIST_META.find(r => r.index === first.signIndex) || RASHI_LIST_META[0];
    const hNum = ((first.signIndex - natalLagnaIdx + 12) % 12) + 1;
    const uniqueStars = Array.from(new Set(entries.map(e => e.nakshatra)));
    let phaseTransitionNote: string | undefined;
    if (first.phaseInfo.phase !== last.phaseInfo.phase) {
      phaseTransitionNote =
        first.phaseInfo.phase === 'Waxing'
          ? 'Waxing → Waning (Full Moon)'
          : 'Waning → Waxing (New Moon)';
    }

    spans.push({
      startDay: first.day,
      endDay: last.day,
      signIndex: first.signIndex,
      signName: meta.eng,
      signTamil: meta.tamil,
      houseNumber: hNum,
      moonPhase: mid.phaseInfo.phase,
      paksha: mid.phaseInfo.paksha,
      illuminationStartPct: first.phaseInfo.illuminationPct,
      illuminationEndPct: last.phaseInfo.illuminationPct,
      phaseTransitionNote,
      nakshatras: uniqueStars,
      label: `Day ${first.day}–${last.day}: ${mid.phaseInfo.phase} Moon in ${meta.eng.split(' ')[0]} (${meta.tamil}) [House ${hNum}]`
    });
  };

  for (const dp of dailyPositions) {
    if (currentEntries.length === 0) {
      currentEntries = [dp];
    } else if (currentEntries[0].signIndex === dp.signIndex) {
      currentEntries.push(dp);
    } else {
      finalizeSpan(currentEntries);
      currentEntries = [dp];
    }
  }

  finalizeSpan(currentEntries);

  return spans;
}

export interface MultiYearMoonSpan {
  startDate: string;
  endDate: string;
  signIndex: number;
  signName: string;
  signTamil: string;
  houseFromLagna: number;
  houseFromMoon: number;
  isChandrashtama: boolean;
  nakshatraName?: string;
  pada?: number;
}

/**
 * Calculates Moon's (Chandra's) continuous ~2.25-day sign progression across any 1 to 2 year window.
 * For a 2-year window (730 days), this computes approximately 312 high-precision Moon sign ingresses.
 * This precision payload is packed into the LLM prompt for acute micro-timing of life events.
 */
export function calculateMultiYearMoonSpans(
  startDateStr: string,
  endDateStr: string,
  natalLagnaIdx: number = 9,
  natalRashiIdx: number = 8
): MultiYearMoonSpan[] {
  const start = new Date(startDateStr);
  const end = new Date(endDateStr);
  const spans: MultiYearMoonSpan[] = [];

  if (isNaN(start.getTime()) || isNaN(end.getTime()) || start >= end) {
    return spans;
  }

  let currentSpan: {
    startDate: string;
    endDate: string;
    signIndex: number;
    nakshatraName?: string;
    pada?: number;
  } | null = null;

  // Step through by 12 hours (0.5 day) to accurately detect ingress boundaries across the 730 days
  const stepMs = 12 * 60 * 60 * 1000;
  for (let t = start.getTime(); t <= end.getTime(); t += stepMs) {
    const dt = new Date(t);
    const dateStr = dt.toISOString().slice(0, 10);
    const pos = getGrahaTransitPosition('Moon', dt, natalLagnaIdx, natalRashiIdx);
    const sIdx = pos.transit_rashi_index;

    if (!currentSpan) {
      currentSpan = {
        startDate: dateStr,
        endDate: dateStr,
        signIndex: sIdx,
        nakshatraName: pos.graha_pada_chara?.nakshatra_name,
        pada: pos.graha_pada_chara?.pada
      };
    } else if (currentSpan.signIndex === sIdx) {
      currentSpan.endDate = dateStr;
    } else {
      const meta = RASHI_LIST_META.find(r => r.index === currentSpan!.signIndex) || RASHI_LIST_META[0];
      const hFromLagna = ((currentSpan!.signIndex - natalLagnaIdx + 12) % 12) + 1;
      const hFromMoon = ((currentSpan!.signIndex - natalRashiIdx + 12) % 12) + 1;
      spans.push({
        startDate: currentSpan!.startDate,
        endDate: currentSpan!.endDate,
        signIndex: currentSpan!.signIndex,
        signName: meta.eng.split(' ')[0],
        signTamil: meta.tamil,
        houseFromLagna: hFromLagna,
        houseFromMoon: hFromMoon,
        isChandrashtama: hFromMoon === 8,
        nakshatraName: currentSpan!.nakshatraName,
        pada: currentSpan!.pada
      });
      currentSpan = {
        startDate: dateStr,
        endDate: dateStr,
        signIndex: sIdx,
        nakshatraName: pos.graha_pada_chara?.nakshatra_name,
        pada: pos.graha_pada_chara?.pada
      };
    }
  }

  if (currentSpan) {
    const meta = RASHI_LIST_META.find(r => r.index === currentSpan.signIndex) || RASHI_LIST_META[0];
    const hFromLagna = ((currentSpan.signIndex - natalLagnaIdx + 12) % 12) + 1;
    const hFromMoon = ((currentSpan.signIndex - natalRashiIdx + 12) % 12) + 1;
    spans.push({
      startDate: currentSpan.startDate,
      endDate: currentSpan.endDate,
      signIndex: currentSpan.signIndex,
      signName: meta.eng.split(' ')[0],
      signTamil: meta.tamil,
      houseFromLagna: hFromLagna,
      houseFromMoon: hFromMoon,
      isChandrashtama: hFromMoon === 8,
      nakshatraName: currentSpan.nakshatraName,
      pada: currentSpan.pada
    });
  }

  return spans;
}

export interface HouseNatalStarTarget {
  bodyName: string;
  canonicalStar: string;
  rawStar: string;
  pada?: number;
  degreeSputa?: string;
}

export interface HouseGrahaStarCrossing {
  natalBody: string;
  natalStar: string;
  startDateStr: string;
  endDateStr: string;
  isActiveOnSelectedDay: boolean;
  moonPhase?: 'Waxing' | 'Waning';
}

export interface HouseGrahaVisitWindow {
  visitNumber: number;
  startDateStr: string;
  endDateStr: string;
  isActiveOnSelectedDay: boolean;
  isInSelectedMonth: boolean;
  motionSummary: string;
  moonPhase?: 'Waxing' | 'Waning';
  moonPhaseNote?: string;
  starCrossings: HouseGrahaStarCrossing[];
}

export interface HouseGrahaTimelineSummary {
  grahaKey: 'Sun' | 'Moon' | 'Mercury' | 'Venus' | 'Mars';
  isCurrentlyInHouse: boolean;
  currentHouseFromLagna: number;
  currentSignName: string;
  currentStar: string;
  currentPada: number;
  totalVisitsInPeriod: number;
  visits: HouseGrahaVisitWindow[];
  periodLabel: string;
}

/**
 * Computes exact visit windows & natal-star crossings for the 5 key grahas
 * (Sun, Moon, Mercury, Venus, Mars) in a specific house over the selected month
 * and rolling 12-month period from activeDate.
 */
export function calculateHouseFiveGrahaTimeline(
  signIndex: number,
  activeDate: Date,
  natalLagnaIdx: number,
  natalRashiIdx: number,
  natalTargets: HouseNatalStarTarget[],
  lookaheadDays: number = 365
): HouseGrahaTimelineSummary[] {
  const focusGrahas: Array<'Sun' | 'Moon' | 'Mercury' | 'Venus' | 'Mars'> = [
    'Sun',
    'Moon',
    'Mercury',
    'Venus',
    'Mars'
  ];
  const DAY_MS = 24 * 60 * 60 * 1000;
  const activeIso = activeDate.toISOString().slice(0, 10);
  const selYear = activeDate.getUTCFullYear();
  const selMonth = activeDate.getUTCMonth();
  const daysInSelMonth = new Date(Date.UTC(selYear, selMonth + 1, 0)).getUTCDate();
  const selMonthStartIso = `${selYear}-${String(selMonth + 1).padStart(2, '0')}-01`;
  const selMonthEndIso = `${selYear}-${String(selMonth + 1).padStart(2, '0')}-${String(daysInSelMonth).padStart(2, '0')}`;

  const monthDay1Ms = Date.UTC(selYear, selMonth, 1, 12, 0, 0);
  const scanStartMs = Math.min(monthDay1Ms, activeDate.getTime());
  const scanEndMs = activeDate.getTime() + lookaheadDays * DAY_MS;

  const periodLabel = `${selMonthStartIso} to ${new Date(scanEndMs).toISOString().slice(0, 10)}`;

  // Precompute active-day natal star matches for exact Day check
  const normalizedTargets = natalTargets
    .filter(nt => nt.canonicalStar)
    .map(nt => ({
      ...nt,
      canonical: toCanonicalNakshatraName(nt.canonicalStar)
    }));

  return focusGrahas.map(grahaKey => {
    const activePos = getGrahaTransitPosition(grahaKey, activeDate, natalLagnaIdx, natalRashiIdx);
    const activeStarCanonical = toCanonicalNakshatraName(activePos.graha_pada_chara.nakshatra_name);

    interface DaySample {
      dateStr: string;
      ms: number;
      isRetro: boolean;
      starsOnDay: string[];
      moonPhase?: 'Waxing' | 'Waning';
    }

    const visitsRaw: DaySample[][] = [];
    let currentVisit: DaySample[] = [];

    for (let ms = scanStartMs; ms <= scanEndMs; ms += DAY_MS) {
      const dt = new Date(ms);
      const pos = getGrahaTransitPosition(grahaKey, dt, natalLagnaIdx, natalRashiIdx);
      const dateStr = dt.toISOString().slice(0, 10);

      if (pos.transit_rashi_index === signIndex) {
        let starsOnDay = [toCanonicalNakshatraName(pos.graha_pada_chara.nakshatra_name)];
        let moonPhase: 'Waxing' | 'Waning' | undefined;

        if (grahaKey === 'Moon') {
          moonPhase = getMoonPhaseForDate(dt).phase;
          // Sub-day check (04:00Z, 12:00Z, 20:00Z) so ~24h lunar star crossings are never missed
          const morningPos = getGrahaTransitPosition('Moon', new Date(ms - 8 * 3600 * 1000), natalLagnaIdx, natalRashiIdx);
          const eveningPos = getGrahaTransitPosition('Moon', new Date(ms + 8 * 3600 * 1000), natalLagnaIdx, natalRashiIdx);
          const subStars: string[] = [];
          if (morningPos.transit_rashi_index === signIndex) {
            subStars.push(toCanonicalNakshatraName(morningPos.graha_pada_chara.nakshatra_name));
          }
          subStars.push(toCanonicalNakshatraName(pos.graha_pada_chara.nakshatra_name));
          if (eveningPos.transit_rashi_index === signIndex) {
            subStars.push(toCanonicalNakshatraName(eveningPos.graha_pada_chara.nakshatra_name));
          }
          starsOnDay = Array.from(new Set(subStars));
        }

        currentVisit.push({
          dateStr,
          ms,
          isRetro: pos.is_retrograde,
          starsOnDay,
          moonPhase
        });
      } else if (currentVisit.length > 0) {
        visitsRaw.push(currentVisit);
        currentVisit = [];
      }
    }
    if (currentVisit.length > 0) {
      visitsRaw.push(currentVisit);
    }

    const visits: HouseGrahaVisitWindow[] = visitsRaw.map((samples, idx) => {
      const startDateStr = samples[0].dateStr;
      const endDateStr = samples[samples.length - 1].dateStr;
      const isActiveOnSelectedDay = activeIso >= startDateStr && activeIso <= endDateStr;
      const isInSelectedMonth = startDateStr <= selMonthEndIso && endDateStr >= selMonthStartIso;

      const hasRetro = samples.some(s => s.isRetro);
      const hasDirect = samples.some(s => !s.isRetro);
      const motionSummary =
        hasRetro && hasDirect ? 'Direct + Retro' : hasRetro ? 'Retro (R)' : 'Direct';

      let moonPhase: 'Waxing' | 'Waning' | undefined;
      let moonPhaseNote: string | undefined;
      if (grahaKey === 'Moon') {
        const firstP = samples[0].moonPhase;
        const midP = samples[Math.floor(samples.length / 2)].moonPhase;
        const lastP = samples[samples.length - 1].moonPhase;
        moonPhase = midP;
        if (firstP && lastP && firstP !== lastP) {
          moonPhaseNote = firstP === 'Waxing' ? 'Waxing → Waning' : 'Waning → Waxing';
        }
      }

      // Compute natal star crossing intervals inside this visit
      const starCrossings: HouseGrahaStarCrossing[] = [];
      for (const target of normalizedTargets) {
        let spanStart: string | null = null;
        let spanEnd: string | null = null;
        let spanPhase: 'Waxing' | 'Waning' | undefined;

        for (const s of samples) {
          const hitsToday = s.starsOnDay.includes(target.canonical);
          if (hitsToday) {
            if (!spanStart) {
              spanStart = s.dateStr;
              spanPhase = s.moonPhase;
            }
            spanEnd = s.dateStr;
          } else if (spanStart && spanEnd) {
            const activeMatchNow =
              isActiveOnSelectedDay &&
              activePos.transit_rashi_index === signIndex &&
              activeStarCanonical === target.canonical &&
              activeIso >= spanStart &&
              activeIso <= spanEnd;
            starCrossings.push({
              natalBody: target.bodyName,
              natalStar: target.canonical,
              startDateStr: spanStart,
              endDateStr: spanEnd,
              isActiveOnSelectedDay: activeMatchNow,
              moonPhase: spanPhase
            });
            spanStart = null;
            spanEnd = null;
          }
        }
        if (spanStart && spanEnd) {
          const activeMatchNow =
            isActiveOnSelectedDay &&
            activePos.transit_rashi_index === signIndex &&
            activeStarCanonical === target.canonical &&
            activeIso >= spanStart &&
            activeIso <= spanEnd;
          starCrossings.push({
            natalBody: target.bodyName,
            natalStar: target.canonical,
            startDateStr: spanStart,
            endDateStr: spanEnd,
            isActiveOnSelectedDay: activeMatchNow,
            moonPhase: spanPhase
          });
        }
      }

      return {
        visitNumber: idx + 1,
        startDateStr,
        endDateStr,
        isActiveOnSelectedDay,
        isInSelectedMonth,
        motionSummary,
        moonPhase,
        moonPhaseNote,
        starCrossings
      };
    });

    return {
      grahaKey,
      isCurrentlyInHouse: activePos.transit_rashi_index === signIndex,
      currentHouseFromLagna: activePos.relative_to_natal_lagna.house_number,
      currentSignName: activePos.transit_rashi_name.split(' ')[0],
      currentStar: activeStarCanonical,
      currentPada: activePos.graha_pada_chara.pada,
      totalVisitsInPeriod: visits.length,
      visits,
      periodLabel
    };
  });
}

export interface HouseSittingStarSegment {
  star: string;
  starLord: string;
  startDateStr: string;
  endDateStr: string;
  isCurrent: boolean;
  moonPhase?: 'Waxing' | 'Waning';
  matchedNatalBodies: string[];
}

export interface HouseSittingGrahaTimeline {
  grahaKey: string;
  isCustomMoved: boolean;
  isRetrograde: boolean;
  motionType: 'Normal' | 'Vakra' | 'Adisara';
  degreeSputa: string;
  currentStar: string;
  currentPada: number;
  currentStarLord: string;
  currentMatchedNatalBodies: string[];
  moonPhase?: 'Waxing' | 'Waning';
  moonIlluminationPct?: number;
  stayStartDateStr: string;
  stayEndDateStr: string;
  stayDurationDays: number;
  starSegments: HouseSittingStarSegment[];
}

/**
 * For every transit planet currently sitting in `signIndex` on `activeDate`,
 * computes how long it stays in that house (entry date -> exit date),
 * its current star & star lord, and all stars it passes through during that stay
 * (flagging any overlap with natal planets' stars in that house).
 */
export function calculateSittingGrahasInHouseTimeline(
  signIndex: number,
  activeDate: Date,
  natalLagnaIdx: number,
  natalRashiIdx: number,
  natalTargets: HouseNatalStarTarget[],
  sittingGrahaKeys?: string[],
  customMovedGrahas?: Set<string>
): HouseSittingGrahaTimeline[] {
  const ALL_GRAHAS = ['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn', 'Rahu', 'Ketu'];
  const DAY_MS = 24 * 60 * 60 * 1000;
  const activeMs = activeDate.getTime();
  const activeIso = activeDate.toISOString().slice(0, 10);

  const normalizedTargets = natalTargets
    .filter(nt => nt.canonicalStar)
    .map(nt => ({
      ...nt,
      canonical: toCanonicalNakshatraName(nt.canonicalStar)
    }));

  const targetKeys =
    sittingGrahaKeys && sittingGrahaKeys.length > 0
      ? sittingGrahaKeys
      : ALL_GRAHAS.filter(
          g => getGrahaTransitPosition(g, activeDate, natalLagnaIdx, natalRashiIdx).transit_rashi_index === signIndex
        );

  return targetKeys.map(grahaKey => {
    const isCustomMoved = Boolean(customMovedGrahas?.has(grahaKey));
    const activePos = getGrahaTransitPosition(grahaKey, activeDate, natalLagnaIdx, natalRashiIdx);
    const currentStar = toCanonicalNakshatraName(activePos.graha_pada_chara.nakshatra_name);
    const currentStarLord = activePos.graha_pada_chara.nakshatra_lord || getNakshatraLordByName(currentStar);
    const currentMatchedNatalBodies = normalizedTargets
      .filter(nt => nt.canonical === currentStar)
      .map(nt => nt.bodyName);

    let moonPhase: 'Waxing' | 'Waning' | undefined;
    let moonIlluminationPct: number | undefined;
    if (grahaKey === 'Moon') {
      const mp = getMoonPhaseForDate(activeDate);
      moonPhase = mp.phase;
      moonIlluminationPct = mp.illuminationPct;
    }

    // If user manually dragged/moved this planet into a custom sign, ephemeris boundaries don't apply
    if (isCustomMoved || activePos.transit_rashi_index !== signIndex) {
      return {
        grahaKey,
        isCustomMoved: true,
        isRetrograde: activePos.is_retrograde,
        motionType: activePos.motion_type,
        degreeSputa: activePos.degree_sputa,
        currentStar,
        currentPada: activePos.graha_pada_chara.pada,
        currentStarLord,
        currentMatchedNatalBodies,
        moonPhase,
        moonIlluminationPct,
        stayStartDateStr: activeIso,
        stayEndDateStr: activeIso,
        stayDurationDays: 1,
        starSegments: []
      };
    }

    const isSlow = grahaKey === 'Saturn' || grahaKey === 'Rahu' || grahaKey === 'Ketu' || grahaKey === 'Jupiter';
    const stepMs = grahaKey === 'Moon' ? 6 * 60 * 60 * 1000 : DAY_MS;
    const maxSpanMs = (grahaKey === 'Moon' ? 6 : isSlow ? 1300 : 420) * DAY_MS;

    // Scan backward to exact sign entry
    let stayStartMs = activeMs;
    while (activeMs - stayStartMs < maxSpanMs) {
      const prevMs = stayStartMs - stepMs;
      const prevPos = getGrahaTransitPosition(grahaKey, new Date(prevMs), natalLagnaIdx, natalRashiIdx);
      if (prevPos.transit_rashi_index !== signIndex) break;
      stayStartMs = prevMs;
    }

    // Scan forward to exact sign exit
    let stayEndMs = activeMs;
    while (stayEndMs - activeMs < maxSpanMs) {
      const nextMs = stayEndMs + stepMs;
      const nextPos = getGrahaTransitPosition(grahaKey, new Date(nextMs), natalLagnaIdx, natalRashiIdx);
      if (nextPos.transit_rashi_index !== signIndex) break;
      stayEndMs = nextMs;
    }

    const stayStartDateStr = new Date(stayStartMs).toISOString().slice(0, 10);
    const stayEndDateStr = new Date(stayEndMs).toISOString().slice(0, 10);
    const stayDurationDays = Math.max(
      1,
      Math.round((new Date(stayEndDateStr).getTime() - new Date(stayStartDateStr).getTime()) / DAY_MS) + 1
    );

    // Collect chronological star segments across the entire stay in this sign
    const rawSegments: Array<{
      star: string;
      starLord: string;
      startDateStr: string;
      endDateStr: string;
      moonPhase?: 'Waxing' | 'Waning';
      containsActiveSample: boolean;
    }> = [];

    for (let ms = stayStartMs; ms <= stayEndMs; ms += stepMs) {
      const dt = new Date(ms);
      const pos = getGrahaTransitPosition(grahaKey, dt, natalLagnaIdx, natalRashiIdx);
      const star = toCanonicalNakshatraName(pos.graha_pada_chara.nakshatra_name);
      const starLord = pos.graha_pada_chara.nakshatra_lord || getNakshatraLordByName(star);
      const dStr = dt.toISOString().slice(0, 10);
      const isSampleActive = Math.abs(ms - activeMs) < stepMs / 2;
      const segMoonPhase = grahaKey === 'Moon' ? getMoonPhaseForDate(dt).phase : undefined;

      const last = rawSegments[rawSegments.length - 1];
      if (!last || last.star !== star) {
        rawSegments.push({
          star,
          starLord,
          startDateStr: dStr,
          endDateStr: dStr,
          moonPhase: segMoonPhase,
          containsActiveSample: isSampleActive
        });
      } else {
        last.endDateStr = dStr;
        if (isSampleActive) last.containsActiveSample = true;
      }
    }

    const hasExplicitActive = rawSegments.some(s => s.containsActiveSample);
    const starSegments: HouseSittingStarSegment[] = rawSegments.map(seg => {
      const matchedNatalBodies = normalizedTargets
        .filter(nt => nt.canonical === seg.star)
        .map(nt => nt.bodyName);
      return {
        star: seg.star,
        starLord: seg.starLord,
        startDateStr: seg.startDateStr,
        endDateStr: seg.endDateStr,
        isCurrent: hasExplicitActive
          ? seg.containsActiveSample
          : seg.star === currentStar && activeIso >= seg.startDateStr && activeIso <= seg.endDateStr,
        moonPhase: seg.moonPhase,
        matchedNatalBodies
      };
    });

    return {
      grahaKey,
      isCustomMoved: false,
      isRetrograde: activePos.is_retrograde,
      motionType: activePos.motion_type,
      degreeSputa: activePos.degree_sputa,
      currentStar,
      currentPada: activePos.graha_pada_chara.pada,
      currentStarLord,
      currentMatchedNatalBodies,
      moonPhase,
      moonIlluminationPct,
      stayStartDateStr,
      stayEndDateStr,
      stayDurationDays,
      starSegments
    };
  });
}

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const SHORT_MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatUtcMsToIst(utcMs: number): {
  dateLabel: string;
  timeLabel: string;
  fullLabel: string;
  istYear: number;
  istMonth: number;
  istDay: number;
} {
  const ist = new Date(utcMs + IST_OFFSET_MS);
  const istYear = ist.getUTCFullYear();
  const istMonth = ist.getUTCMonth();
  const istDay = ist.getUTCDate();
  const hh24 = ist.getUTCHours();
  const mm = ist.getUTCMinutes();
  const ampm = hh24 >= 12 ? 'PM' : 'AM';
  const hh12 = hh24 % 12 === 0 ? 12 : hh24 % 12;
  const dateLabel = `${SHORT_MONTH_LABELS[istMonth]} ${istDay}`;
  const timeLabel = `${String(hh12).padStart(2, '0')}:${String(mm).padStart(2, '0')} ${ampm}`;
  return {
    dateLabel,
    timeLabel,
    fullLabel: `${dateLabel}, ${timeLabel}`,
    istYear,
    istMonth,
    istDay
  };
}

function getMoonNakDataAtMs(utcMs: number): { nakIdx: number; pada: number; sidereal: number } {
  const jd = dateToJD(new Date(utcMs));
  const ayanamsha = calculateLahiriAyanamsha(jd);
  const sidereal = normalize360(getPlanetTropicalLongitude('Moon', jd) - ayanamsha);
  const nakSpan = 40.0 / 3.0;
  const nakIdx = Math.floor(sidereal / nakSpan) % 27;
  const padaSpan = 10.0 / 3.0;
  const pada = Math.floor((sidereal % nakSpan) / padaSpan) + 1;
  return { nakIdx, pada, sidereal };
}

export interface MoonNakshatraSpanIST {
  nakshatraIndex: number;
  nakshatraName: string;
  nakshatraLord: string;
  padaAtRef: number;
  startUtcMs: number;
  endUtcMs: number;
  fromIstDate: string;
  fromIstTime: string;
  fromIstFull: string;
  toIstDate: string;
  toIstTime: string;
  toIstFull: string;
  isActiveAtRef: boolean;
}

/**
 * Finds the exact start and end timestamps (rounded to nearest minute) of the Moon's Nakshatra
 * containing `refUtcMs`, formatted in IST (UTC+05:30).
 */
export function getMoonNakshatraSpanAtUtcMs(
  refUtcMs: number,
  chartRefUtcMs?: number
): MoonNakshatraSpanIST {
  const STEP_MS = 3600 * 1000;
  const initial = getMoonNakDataAtMs(refUtcMs);
  const targetIdx = initial.nakIdx;

  // Find start boundary
  let probeBack = refUtcMs;
  for (let i = 0; i < 48; i++) {
    if (getMoonNakDataAtMs(probeBack - STEP_MS).nakIdx !== targetIdx) break;
    probeBack -= STEP_MS;
  }
  let loStart = probeBack - STEP_MS;
  let hiStart = probeBack;
  for (let i = 0; i < 18; i++) {
    const mid = (loStart + hiStart) / 2;
    if (getMoonNakDataAtMs(mid).nakIdx === targetIdx) {
      hiStart = mid;
    } else {
      loStart = mid;
    }
  }
  const startUtcMs = Math.round(hiStart / 60000) * 60000;

  // Find end boundary
  let probeFwd = refUtcMs;
  for (let i = 0; i < 48; i++) {
    if (getMoonNakDataAtMs(probeFwd + STEP_MS).nakIdx !== targetIdx) break;
    probeFwd += STEP_MS;
  }
  let loEnd = probeFwd;
  let hiEnd = probeFwd + STEP_MS;
  for (let i = 0; i < 18; i++) {
    const mid = (loEnd + hiEnd) / 2;
    if (getMoonNakDataAtMs(mid).nakIdx === targetIdx) {
      loEnd = mid;
    } else {
      hiEnd = mid;
    }
  }
  const endUtcMs = Math.round(hiEnd / 60000) * 60000;

  const isActiveAtRef =
    typeof chartRefUtcMs === 'number' &&
    chartRefUtcMs >= startUtcMs &&
    chartRefUtcMs < endUtcMs;
  const padaSampleMs = isActiveAtRef && typeof chartRefUtcMs === 'number' ? chartRefUtcMs : refUtcMs;
  const padaAtRef = getMoonNakDataAtMs(padaSampleMs).pada;

  const fromIst = formatUtcMsToIst(startUtcMs);
  const toIst = formatUtcMsToIst(endUtcMs);

  return {
    nakshatraIndex: targetIdx,
    nakshatraName: NAKSHATRAS[targetIdx],
    nakshatraLord: NAKSHATRA_LORDS[targetIdx],
    padaAtRef,
    startUtcMs,
    endUtcMs,
    fromIstDate: fromIst.dateLabel,
    fromIstTime: fromIst.timeLabel,
    fromIstFull: fromIst.fullLabel,
    toIstDate: toIst.dateLabel,
    toIstTime: toIst.timeLabel,
    toIstFull: toIst.fullLabel,
    isActiveAtRef
  };
}

/**
 * Returns every Moon Nakshatra active during the specified IST calendar date (00:00 to 23:59 IST),
 * each with its full From -> To IST window.
 */
export function getMoonNakshatrasForIstDay(
  year: number,
  month: number, // 0..11
  day: number,
  chartRefUtcMs?: number
): MoonNakshatraSpanIST[] {
  const dayStartUtcMs = Date.UTC(year, month, day, 0, 0, 0) - IST_OFFSET_MS;
  const dayEndUtcMs = dayStartUtcMs + 24 * 3600 * 1000;

  const results: MoonNakshatraSpanIST[] = [];
  let cursorMs = dayStartUtcMs + 60000; // 00:01 AM IST

  for (let guard = 0; guard < 4; guard++) {
    const span = getMoonNakshatraSpanAtUtcMs(cursorMs, chartRefUtcMs);
    results.push(span);
    const nextCursor = span.endUtcMs + 60000;
    if (nextCursor >= dayEndUtcMs) break;
    cursorMs = nextCursor;
  }

  return results;
}

function getMoonGlobalPadaDataAtMs(utcMs: number): {
  globalPadaIdx: number;
  nakIdx: number;
  pada: number;
  signIdx: number;
  sidereal: number;
} {
  const jd = dateToJD(new Date(utcMs));
  const ayanamsha = calculateLahiriAyanamsha(jd);
  const sidereal = normalize360(getPlanetTropicalLongitude('Moon', jd) - ayanamsha);
  const padaSpan = 10.0 / 3.0; // 3° 20'
  const globalPadaIdx = Math.floor(sidereal / padaSpan) % 108;
  const nakIdx = Math.floor(globalPadaIdx / 4);
  const pada = (globalPadaIdx % 4) + 1;
  const signIdx = Math.floor(sidereal / 30.0) + 1;
  return { globalPadaIdx, nakIdx, pada, signIdx, sidereal };
}

export interface MoonPadaSpanIST {
  globalPadaIndex: number;
  nakshatraIndex: number;
  nakshatraName: string;
  nakshatraLord: string;
  pada: number;
  signIndex: number;
  startUtcMs: number;
  endUtcMs: number;
  fromIstDate: string;
  fromIstTime: string;
  fromIstFull: string;
  toIstDate: string;
  toIstTime: string;
  toIstFull: string;
  rangeIstCompact: string;
  isLiveNow: boolean;
  isActiveAtChartRef: boolean;
}

function formatPadaRangeIst(
  fromIst: ReturnType<typeof formatUtcMsToIst>,
  toIst: ReturnType<typeof formatUtcMsToIst>
): string {
  if (fromIst.dateLabel === toIst.dateLabel) {
    return `${fromIst.dateLabel}, ${fromIst.timeLabel} → ${toIst.timeLabel} IST`;
  }
  return `${fromIst.fullLabel} → ${toIst.fullLabel} IST`;
}

/**
 * Finds the exact start and end timestamps (rounded to nearest minute) of the Moon's Pada (1..4)
 * containing `refUtcMs`, formatted in IST (UTC+05:30).
 */
export function getMoonPadaSpanAtUtcMs(
  refUtcMs: number,
  liveNowUtcMs?: number,
  chartRefUtcMs?: number
): MoonPadaSpanIST {
  const STEP_MS = 1800 * 1000; // 30 minutes
  const initial = getMoonGlobalPadaDataAtMs(refUtcMs);
  const targetGlobal = initial.globalPadaIdx;

  // Find start boundary
  let probeBack = refUtcMs;
  for (let i = 0; i < 36; i++) {
    if (getMoonGlobalPadaDataAtMs(probeBack - STEP_MS).globalPadaIdx !== targetGlobal) break;
    probeBack -= STEP_MS;
  }
  let loStart = probeBack - STEP_MS;
  let hiStart = probeBack;
  for (let i = 0; i < 17; i++) {
    const mid = (loStart + hiStart) / 2;
    if (getMoonGlobalPadaDataAtMs(mid).globalPadaIdx === targetGlobal) {
      hiStart = mid;
    } else {
      loStart = mid;
    }
  }
  const startUtcMs = Math.round(hiStart / 60000) * 60000;

  // Find end boundary
  let probeFwd = refUtcMs;
  for (let i = 0; i < 36; i++) {
    if (getMoonGlobalPadaDataAtMs(probeFwd + STEP_MS).globalPadaIdx !== targetGlobal) break;
    probeFwd += STEP_MS;
  }
  let loEnd = probeFwd;
  let hiEnd = probeFwd + STEP_MS;
  for (let i = 0; i < 17; i++) {
    const mid = (loEnd + hiEnd) / 2;
    if (getMoonGlobalPadaDataAtMs(mid).globalPadaIdx === targetGlobal) {
      loEnd = mid;
    } else {
      hiEnd = mid;
    }
  }
  const endUtcMs = Math.round(hiEnd / 60000) * 60000;

  const midData = getMoonGlobalPadaDataAtMs((startUtcMs + endUtcMs) / 2);
  const fromIst = formatUtcMsToIst(startUtcMs);
  const toIst = formatUtcMsToIst(endUtcMs);

  return {
    globalPadaIndex: targetGlobal,
    nakshatraIndex: initial.nakIdx,
    nakshatraName: NAKSHATRAS[initial.nakIdx],
    nakshatraLord: NAKSHATRA_LORDS[initial.nakIdx],
    pada: initial.pada,
    signIndex: midData.signIdx,
    startUtcMs,
    endUtcMs,
    fromIstDate: fromIst.dateLabel,
    fromIstTime: fromIst.timeLabel,
    fromIstFull: fromIst.fullLabel,
    toIstDate: toIst.dateLabel,
    toIstTime: toIst.timeLabel,
    toIstFull: toIst.fullLabel,
    rangeIstCompact: formatPadaRangeIst(fromIst, toIst),
    isLiveNow:
      typeof liveNowUtcMs === 'number' &&
      liveNowUtcMs >= startUtcMs &&
      liveNowUtcMs < endUtcMs,
    isActiveAtChartRef:
      typeof chartRefUtcMs === 'number' &&
      chartRefUtcMs >= startUtcMs &&
      chartRefUtcMs < endUtcMs
  };
}

/**
 * Returns all 4 Padas (P1..P4) with exact From/To IST timings for the Nakshatra containing `refUtcMs`.
 */
export function getMoonNakshatraFourPadasAtUtcMs(
  refUtcMs: number,
  liveNowUtcMs?: number,
  chartRefUtcMs?: number
): MoonPadaSpanIST[] {
  const nakSpan = getMoonNakshatraSpanAtUtcMs(refUtcMs, chartRefUtcMs);
  const padas: MoonPadaSpanIST[] = [];
  let cursorMs = nakSpan.startUtcMs + 60000;
  for (let i = 0; i < 4; i++) {
    const pSpan = getMoonPadaSpanAtUtcMs(cursorMs, liveNowUtcMs, chartRefUtcMs);
    padas.push(pSpan);
    cursorMs = pSpan.endUtcMs + 60000;
    if (cursorMs >= nakSpan.endUtcMs) break;
  }
  return padas;
}

/**
 * Returns every Moon Pada (P1..P4) active during the specified IST calendar date (00:00 to 23:59 IST),
 * each with its exact From -> To IST window.
 */
export function getMoonPadasForIstDay(
  year: number,
  month: number, // 0..11
  day: number,
  liveNowUtcMs?: number,
  chartRefUtcMs?: number
): MoonPadaSpanIST[] {
  const dayStartUtcMs = Date.UTC(year, month, day, 0, 0, 0) - IST_OFFSET_MS;
  const dayEndUtcMs = dayStartUtcMs + 24 * 3600 * 1000;

  const padas: MoonPadaSpanIST[] = [];
  let cursorMs = dayStartUtcMs + 60000;

  for (let guard = 0; guard < 8; guard++) {
    const pSpan = getMoonPadaSpanAtUtcMs(cursorMs, liveNowUtcMs, chartRefUtcMs);
    padas.push(pSpan);
    const nextCursor = pSpan.endUtcMs + 60000;
    if (nextCursor >= dayEndUtcMs) break;
    cursorMs = nextCursor;
  }

  return padas;
}

export interface GrahaStarHitWindow {
  startUtcMs: number;
  endUtcMs: number;
  startDay: number;
  endDay: number;
  fromIstFull: string;
  toIstFull: string;
  compactRange: string;
  clippedStart: boolean;
  clippedEnd: boolean;
  isFullMonth: boolean;
}

function getGrahaNakPadaAtMs(planetKey: string, utcMs: number): { nakIdx: number; pada: number } {
  const jd = dateToJD(new Date(utcMs));
  const ayanamsha = calculateLahiriAyanamsha(jd);
  const sidereal = normalize360(getPlanetTropicalLongitude(planetKey, jd) - ayanamsha);
  const nakSpan = 40.0 / 3.0;
  const nakIdx = Math.floor(sidereal / nakSpan) % 27;
  const padaSpan = 10.0 / 3.0;
  const pada = Math.floor((sidereal % nakSpan) / padaSpan) + 1;
  return { nakIdx, pada };
}

function binaryRefineCrossing(
  loOutside: number,
  hiInside: number,
  predicate: (ms: number) => boolean
): number {
  let lo = loOutside;
  let hi = hiInside;
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2;
    if (predicate(mid)) {
      hi = mid;
    } else {
      lo = mid;
    }
  }
  return Math.round(hi / 60000) * 60000;
}

function collectMatchWindows(
  monthStartUtcMs: number,
  monthEndUtcMs: number,
  stepMs: number,
  predicate: (ms: number) => boolean
): GrahaStarHitWindow[] {
  const windows: GrahaStarHitWindow[] = [];
  let inMatch = predicate(monthStartUtcMs);
  let activeStartMs = inMatch ? monthStartUtcMs : 0;
  let clippedStart = inMatch;
  let prevMs = monthStartUtcMs;

  for (let ms = monthStartUtcMs + stepMs; ms <= monthEndUtcMs; ms += stepMs) {
    const curMatch = predicate(ms);
    if (!inMatch && curMatch) {
      activeStartMs = binaryRefineCrossing(prevMs, ms, predicate);
      clippedStart = false;
      inMatch = true;
    } else if (inMatch && !curMatch) {
      const endMs = binaryRefineCrossing(ms, prevMs, predicate);
      const fromIst = formatUtcMsToIst(activeStartMs);
      const toIst = formatUtcMsToIst(Math.max(activeStartMs, endMs));
      windows.push({
        startUtcMs: activeStartMs,
        endUtcMs: endMs,
        startDay: fromIst.istDay,
        endDay: toIst.istDay,
        fromIstFull: fromIst.fullLabel,
        toIstFull: toIst.fullLabel,
        compactRange:
          fromIst.dateLabel === toIst.dateLabel
            ? `${fromIst.dateLabel}, ${fromIst.timeLabel} – ${toIst.timeLabel}`
            : `${fromIst.fullLabel} → ${toIst.fullLabel}`,
        clippedStart,
        clippedEnd: false,
        isFullMonth: false
      });
      inMatch = false;
    }
    prevMs = ms;
  }

  if (inMatch) {
    const fromIst = formatUtcMsToIst(activeStartMs);
    const toIst = formatUtcMsToIst(monthEndUtcMs - 60000);
    windows.push({
      startUtcMs: activeStartMs,
      endUtcMs: monthEndUtcMs - 60000,
      startDay: fromIst.istDay,
      endDay: toIst.istDay,
      fromIstFull: fromIst.fullLabel,
      toIstFull: toIst.fullLabel,
      compactRange:
        fromIst.dateLabel === toIst.dateLabel
          ? `${fromIst.dateLabel}, ${fromIst.timeLabel} – ${toIst.timeLabel}`
          : `${fromIst.fullLabel} → ${toIst.fullLabel}`,
      clippedStart,
      clippedEnd: true,
      isFullMonth: clippedStart
    });
  }

  return windows;
}

/**
 * Finds exact IST entry/exit windows in the selected calendar month when a transiting graha
 * passes directly over a natal Nakshatra (and optionally exact natal Pada).
 */
export function findGrahaNatalStarHitsInMonth(
  planetKey: string,
  year: number,
  month: number, // 0..11
  targetNakshatraName?: string,
  targetPada?: number
): { nakshatraHits: GrahaStarHitWindow[]; padaHits: GrahaStarHitWindow[] } {
  if (!targetNakshatraName) return { nakshatraHits: [], padaHits: [] };
  const canonical = toCanonicalNakshatraName(targetNakshatraName);
  const targetNakIdx = NAKSHATRAS.findIndex(
    n => n.toLowerCase() === canonical.toLowerCase() || toCanonicalNakshatraName(n).toLowerCase() === canonical.toLowerCase()
  );
  if (targetNakIdx === -1) return { nakshatraHits: [], padaHits: [] };

  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const monthStartUtcMs = Date.UTC(year, month, 1, 0, 0, 0) - IST_OFFSET_MS;
  const monthEndUtcMs = monthStartUtcMs + daysInMonth * 24 * 3600 * 1000;
  const STEP_MS = 2 * 3600 * 1000; // 2-hour sampling + binary refinement to nearest minute

  const nakshatraHits = collectMatchWindows(
    monthStartUtcMs,
    monthEndUtcMs,
    STEP_MS,
    ms => getGrahaNakPadaAtMs(planetKey, ms).nakIdx === targetNakIdx
  );

  const validPada = targetPada && targetPada >= 1 && targetPada <= 4 ? targetPada : undefined;
  const padaHits =
    validPada && nakshatraHits.length > 0
      ? collectMatchWindows(
          monthStartUtcMs,
          monthEndUtcMs,
          STEP_MS,
          ms => {
            const d = getGrahaNakPadaAtMs(planetKey, ms);
            return d.nakIdx === targetNakIdx && d.pada === validPada;
          }
        )
      : [];

  return { nakshatraHits, padaHits };
}

export interface MoonAssociationWindow {
  type: 'conjunction' | 'aspect_7th';
  label: string;
  moonSignIndex: number;
  moonSignName: string;
  phase: 'Waxing' | 'Waning';
  nakshatras: string[];
  startUtcMs: number;
  endUtcMs: number;
  compactRange: string;
  overlapsExactPada: boolean;
}

function getMoonSignAndNakAtMs(utcMs: number): { signIdx: number; nakIdx: number } {
  const jd = dateToJD(new Date(utcMs));
  const ayanamsha = calculateLahiriAyanamsha(jd);
  const sidereal = normalize360(getPlanetTropicalLongitude('Moon', jd) - ayanamsha);
  const signIdx = Math.floor(sidereal / 30.0) + 1;
  const nakIdx = Math.floor(sidereal / (40.0 / 3.0)) % 27;
  return { signIdx, nakIdx };
}

/**
 * Checks a specific transit window [windowStartUtcMs, windowEndUtcMs] for transiting Moon
 * sitting in (conjunction) or casting its full 7th aspect onto `targetSignIndex`.
 */
export function findMoonAssociationsInWindow(
  windowStartUtcMs: number,
  windowEndUtcMs: number,
  targetSignIndex: number,
  exactPadaWindows: Array<{ startUtcMs: number; endUtcMs: number }> = []
): MoonAssociationWindow[] {
  if (!windowEndUtcMs || windowEndUtcMs <= windowStartUtcMs) return [];

  const oppositeSignIdx = ((targetSignIndex + 5) % 12) + 1;
  const STEP_MS = 3600 * 1000; // 1 hour
  const results: MoonAssociationWindow[] = [];

  const classify = (utcMs: number): 'conjunction' | 'aspect_7th' | null => {
    const { signIdx } = getMoonSignAndNakAtMs(utcMs);
    if (signIdx === targetSignIndex) return 'conjunction';
    if (signIdx === oppositeSignIdx) return 'aspect_7th';
    return null;
  };

  let curType = classify(windowStartUtcMs);
  let activeStart = curType ? windowStartUtcMs : 0;
  let prevMs = windowStartUtcMs;

  const pushSegment = (type: 'conjunction' | 'aspect_7th', startMs: number, endMs: number) => {
    const safeEnd = Math.max(startMs, endMs);
    const midMs = (startMs + safeEnd) / 2;
    const moonSignIndex = type === 'conjunction' ? targetSignIndex : oppositeSignIdx;
    const moonSignName = (RASHI_LIST_META[moonSignIndex - 1]?.eng || `Sign ${moonSignIndex}`).split(' ')[0];
    const phase = getMoonPhaseForDate(new Date(midMs)).phase;

    // Collect distinct Nakshatras the Moon touches inside [startMs, safeEnd]
    const nakSet: string[] = [];
    const nakStep = Math.max(60 * 60 * 1000, (safeEnd - startMs) / 24);
    for (let t = startMs; t <= safeEnd; t += nakStep) {
      const name = NAKSHATRAS[getMoonSignAndNakAtMs(t).nakIdx];
      if (name && !nakSet.includes(name)) nakSet.push(name);
    }
    const endName = NAKSHATRAS[getMoonSignAndNakAtMs(safeEnd).nakIdx];
    if (endName && !nakSet.includes(endName)) nakSet.push(endName);

    const fromIst = formatUtcMsToIst(startMs);
    const toIst = formatUtcMsToIst(safeEnd);
    const compactRange =
      fromIst.dateLabel === toIst.dateLabel
        ? `${fromIst.dateLabel}, ${fromIst.timeLabel} – ${toIst.timeLabel}`
        : `${fromIst.fullLabel} → ${toIst.fullLabel}`;

    const overlapsExactPada = exactPadaWindows.some(
      pw => startMs < pw.endUtcMs && safeEnd > pw.startUtcMs
    );

    results.push({
      type,
      label: type === 'conjunction' ? 'Moon Sit / Conj' : 'Moon 7th Aspect',
      moonSignIndex,
      moonSignName,
      phase,
      nakshatras: nakSet,
      startUtcMs: startMs,
      endUtcMs: safeEnd,
      compactRange,
      overlapsExactPada
    });
  };

  for (let ms = windowStartUtcMs + STEP_MS; ms <= windowEndUtcMs; ms += STEP_MS) {
    const nextType = classify(ms);
    if (nextType !== curType) {
      if (curType !== null) {
        const endMs = binaryRefineCrossing(ms, prevMs, t => classify(t) === curType);
        pushSegment(curType, activeStart, Math.min(windowEndUtcMs, endMs));
      }
      if (nextType !== null) {
        const startMs = binaryRefineCrossing(prevMs, ms, t => classify(t) === nextType);
        activeStart = Math.max(windowStartUtcMs, startMs);
      }
      curType = nextType;
    }
    prevMs = ms;
  }

  if (curType !== null) {
    pushSegment(curType, activeStart, windowEndUtcMs);
  }

  return results;
}

export interface SameStarTrioWindow {
  nakshatraName: string;
  phase: 'Waxing' | 'Waning';
  startUtcMs: number;
  endUtcMs: number;
  startDay: number;
  compactRange: string;
}

/**
 * Inside a transiting graha's natal Nakshatra crossing window [windowStartUtcMs, windowEndUtcMs],
 * finds exact IST sub-windows where transiting Moon ALSO sits in that exact same Nakshatra —
 * forming a triple combo: Transit Graha + Transit Moon + Natal Lord in the same star.
 */
export function findSameStarTrioWindows(
  windowStartUtcMs: number,
  windowEndUtcMs: number,
  targetNakshatraName?: string
): SameStarTrioWindow[] {
  if (!targetNakshatraName || !windowEndUtcMs || windowEndUtcMs <= windowStartUtcMs) return [];
  const canonical = toCanonicalNakshatraName(targetNakshatraName);
  const targetNakIdx = NAKSHATRAS.findIndex(
    n => n.toLowerCase() === canonical.toLowerCase() || toCanonicalNakshatraName(n).toLowerCase() === canonical.toLowerCase()
  );
  if (targetNakIdx === -1) return [];

  const STEP_MS = 3600 * 1000; // 1 hour
  const matches = (t: number) => getMoonSignAndNakAtMs(t).nakIdx === targetNakIdx;
  const results: SameStarTrioWindow[] = [];

  let inMatch = matches(windowStartUtcMs);
  let activeStart = inMatch ? windowStartUtcMs : 0;
  let prevMs = windowStartUtcMs;

  const pushWindow = (startMs: number, endMs: number) => {
    const safeEnd = Math.max(startMs, endMs);
    const midMs = (startMs + safeEnd) / 2;
    const phase = getMoonPhaseForDate(new Date(midMs)).phase;
    const fromIst = formatUtcMsToIst(startMs);
    const toIst = formatUtcMsToIst(safeEnd);
    results.push({
      nakshatraName: NAKSHATRAS[targetNakIdx],
      phase,
      startUtcMs: startMs,
      endUtcMs: safeEnd,
      startDay: fromIst.istDay,
      compactRange:
        fromIst.dateLabel === toIst.dateLabel
          ? `${fromIst.dateLabel}, ${fromIst.timeLabel} – ${toIst.timeLabel}`
          : `${fromIst.fullLabel} → ${toIst.fullLabel}`
    });
  };

  for (let ms = windowStartUtcMs + STEP_MS; ms <= windowEndUtcMs; ms += STEP_MS) {
    const cur = matches(ms);
    if (!inMatch && cur) {
      activeStart = Math.max(windowStartUtcMs, binaryRefineCrossing(prevMs, ms, matches));
      inMatch = true;
    } else if (inMatch && !cur) {
      const endMs = Math.min(windowEndUtcMs, binaryRefineCrossing(ms, prevMs, matches));
      pushWindow(activeStart, endMs);
      inMatch = false;
    }
    prevMs = ms;
  }

  if (inMatch) {
    pushWindow(activeStart, windowEndUtcMs);
  }

  return results;
}
