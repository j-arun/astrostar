import {
  AyanamsaMode,
  BhavaCuspV1,
  EphemerisBodyPosition,
  EphemerisSnapshotV1,
  NodeMode,
  ResolvedPlaceLocation
} from './types';

export const RASHI_NAMES_V1 = [
  'Mesham (Aries)',
  'Rishabam (Taurus)',
  'Mithunam (Gemini)',
  'Katakam (Cancer)',
  'Simham (Leo)',
  'Kanni (Virgo)',
  'Thulaam (Libra)',
  'Vrischigam (Scorpio)',
  'Dhanus (Sagittarius)',
  'Makaram (Capricorn)',
  'Kumbam (Aquarius)',
  'Meenam (Pisces)'
];

export const RASHI_SHORT_EN = [
  'Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo',
  'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces'
];

export const SIGN_LORD_V1: Record<number, string> = {
  1: 'Mars', 2: 'Venus', 3: 'Mercury', 4: 'Moon',
  5: 'Sun', 6: 'Mercury', 7: 'Venus', 8: 'Mars',
  9: 'Jupiter', 10: 'Saturn', 11: 'Saturn', 12: 'Jupiter'
};

export const NAKSHATRAS_V1 = [
  'Ashwini', 'Bharani', 'Krittika', 'Rohini', 'Mrigashira', 'Ardra',
  'Punarvasu', 'Pushya', 'Ashlesha', 'Magha', 'Purva Phalguni', 'Uttara Phalguni',
  'Hasta', 'Chitra', 'Swati', 'Vishakha', 'Anuradha', 'Jyeshtha',
  'Mula', 'Purva Ashadha', 'Uttara Ashadha', 'Shravana', 'Dhanishta', 'Shatabhisha',
  'Purva Bhadrapada', 'Uttara Bhadrapada', 'Revati'
];

export const NAKSHATRA_LORDS_V1 = [
  'Ketu', 'Venus', 'Sun', 'Moon', 'Mars', 'Rahu', 'Jupiter', 'Saturn', 'Mercury',
  'Ketu', 'Venus', 'Sun', 'Moon', 'Mars', 'Rahu', 'Jupiter', 'Saturn', 'Mercury',
  'Ketu', 'Venus', 'Sun', 'Moon', 'Mars', 'Rahu', 'Jupiter', 'Saturn', 'Mercury'
];

const VARA_LORDS = ['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn'];
const HORA_SEQUENCE = ['Sun', 'Venus', 'Mercury', 'Moon', 'Saturn', 'Jupiter', 'Mars'];

export function norm360(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function toDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

export function formatDms(deg: number): string {
  const n = Math.max(0, deg);
  let d = Math.floor(n);
  const mFloat = (n - d) * 60;
  let m = Math.floor(mFloat);
  let s = Math.round((mFloat - m) * 60);
  if (s >= 60) {
    s -= 60;
    m += 1;
  }
  if (m >= 60) {
    m -= 60;
    d += 1;
  }
  return `${String(d).padStart(2, '0')}° ${String(m).padStart(2, '0')}' ${String(s).padStart(2, '0')}"`;
}

export function formatDm(deg: number): string {
  const n = Math.max(0, deg);
  let d = Math.floor(n);
  let m = Math.round((n - d) * 60);
  if (m >= 60) {
    m -= 60;
    d += 1;
  }
  return `${String(d).padStart(2, '0')}° ${String(m).padStart(2, '0')}'`;
}

/**
 * Exact Julian Day (UT) from UTC components.
 */
export function utcComponentsToJd(
  year: number,
  month: number,
  day: number,
  hour: number,
  min: number,
  sec: number
): number {
  let y = year;
  let m = month;
  const d = day + (hour + min / 60 + sec / 3600) / 24;
  if (m <= 2) {
    y -= 1;
    m += 12;
  }
  const a = Math.floor(y / 100);
  const b = 2 - a + Math.floor(a / 4);
  return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + b - 1524.5;
}

export function localBirthToJdUt(dob: string, tob: string, utcOffsetMin: number): {
  jdUt: number;
  localDecimalHour: number;
  utcDate: Date;
} {
  const [y, m, d] = dob.split('-').map(Number);
  const [hh, mm = 0, ss = 0] = tob.split(':').map(Number);
  const localMs = Date.UTC(y, m - 1, d, hh, mm, ss);
  const utcMs = localMs - utcOffsetMin * 60000;
  const utcDate = new Date(utcMs);
  const jdUt = utcComponentsToJd(
    utcDate.getUTCFullYear(),
    utcDate.getUTCMonth() + 1,
    utcDate.getUTCDate(),
    utcDate.getUTCHours(),
    utcDate.getUTCMinutes(),
    utcDate.getUTCSeconds()
  );
  return {
    jdUt,
    localDecimalHour: hh + mm / 60 + ss / 3600,
    utcDate
  };
}

/**
 * Delta-T (TT - UT) in seconds (Espenak & Meeus polynomial for 1900-2050).
 */
function estimateDeltaTSeconds(yearFloat: number): number {
  if (yearFloat >= 2005 && yearFloat <= 2050) {
    const t = yearFloat - 2000;
    return 62.92 + 0.32217 * t + 0.005589 * t * t;
  }
  if (yearFloat >= 1986 && yearFloat < 2005) {
    const t = yearFloat - 2000;
    return 63.86 + 0.3345 * t - 0.060374 * t * t + 0.0017275 * t ** 3 + 0.000651814 * t ** 4;
  }
  if (yearFloat >= 1961 && yearFloat < 1986) {
    const t = yearFloat - 1975;
    return 45.45 + 1.067 * t - t * t / 260 - t ** 3 / 718;
  }
  if (yearFloat >= 1900 && yearFloat < 1961) {
    const t = (yearFloat - 1900) / 100;
    return -0.02 + 297.0 * t + 25.74 * t * t - 55.16 * t ** 3;
  }
  const t = (yearFloat - 2000) / 100;
  return 65 + 102 * t * t;
}

/**
 * Nutation in longitude (dPsi, arcsec) and obliquity (dEps, arcsec), plus mean & true obliquity (deg).
 */
function computeNutationAndObliquity(jdTt: number): {
  dPsiDeg: number;
  dEpsDeg: number;
  meanEpsDeg: number;
  trueEpsDeg: number;
} {
  const T = (jdTt - 2451545.0) / 36525.0;
  const omega = norm360(125.04452 - 1934.136261 * T + 0.0020708 * T * T + T ** 3 / 450000);
  const L = norm360(280.4665 + 36000.7698 * T);
  const Lp = norm360(218.3165 + 481267.8813 * T);

  const dPsiArcsec =
    -17.20 * Math.sin(toRad(omega)) -
    1.32 * Math.sin(toRad(2 * L)) -
    0.23 * Math.sin(toRad(2 * Lp)) +
    0.21 * Math.sin(toRad(2 * omega));

  const dEpsArcsec =
    9.20 * Math.cos(toRad(omega)) +
    0.57 * Math.cos(toRad(2 * L)) +
    0.10 * Math.cos(toRad(2 * Lp)) -
    0.09 * Math.cos(toRad(2 * omega));

  const U = T / 100;
  const meanEpsArcsec =
    84381.448 -
    4680.93 * U -
    1.55 * U * U +
    1999.25 * U ** 3 -
    51.38 * U ** 4 -
    249.67 * U ** 5 -
    39.05 * U ** 6 +
    7.12 * U ** 7 +
    27.87 * U ** 8 +
    5.79 * U ** 9 +
    2.45 * U ** 10;

  const meanEpsDeg = meanEpsArcsec / 3600.0;
  const dPsiDeg = dPsiArcsec / 3600.0;
  const dEpsDeg = dEpsArcsec / 3600.0;
  return {
    dPsiDeg,
    dEpsDeg,
    meanEpsDeg,
    trueEpsDeg: meanEpsDeg + dEpsDeg
  };
}

export function computeAyanamsaDeg(jdTt: number, mode: AyanamsaMode = 'lahiri'): number {
  const T = (jdTt - 2451545.0) / 36525.0;
  const { dPsiDeg } = computeNutationAndObliquity(jdTt);
  const precessionDeg = (5028.796195 * T + 1.1054348 * T * T) / 3600.0;
  if (mode === 'kp') {
    // KP (Krishnamurti) Ayanamsa: J2000 anchor 23° 45' 35" (~5' 51" less than Lahiri) + precession + nutation
    return 23.7597222 + precessionDeg + dPsiDeg;
  }
  if (mode === 'raman') {
    return 22.4166667 + precessionDeg;
  }
  // True Lahiri (Chitra Paksha): J2000 anchor 23° 51' 25.5324" + precession + nutation
  return 23.85709233 + precessionDeg + dPsiDeg;
}

function solveKepler(Mrad: number, e: number): number {
  let E = Mrad;
  for (let i = 0; i < 16; i++) {
    const dE = (E - e * Math.sin(E) - Mrad) / (1 - e * Math.cos(E));
    E -= dE;
    if (Math.abs(dE) < 1e-12) break;
  }
  return E;
}

/**
 * Apparent Tropical Longitude, Latitude, Radius Vector & Declination of the Sun (Meeus Ch.25).
 */
function computeSunApparent(jdTt: number): {
  tropicalLon: number;
  declinationDeg: number;
  radiusAu: number;
} {
  const T = (jdTt - 2451545.0) / 36525.0;
  const L0 = norm360(280.4664567 + 36000.76982779 * T + 0.0003032028 * T * T);
  const M = norm360(357.5291092 + 35999.0502909 * T - 0.0001536 * T * T + T ** 3 / 24490000);
  const e = 0.016708634 - 0.000042037 * T - 0.0000001267 * T * T;

  const Mrad = toRad(M);
  const C =
    (1.914602 - 0.004817 * T - 0.000014 * T * T) * Math.sin(Mrad) +
    (0.019993 - 0.000101 * T) * Math.sin(2 * Mrad) +
    0.000289 * Math.sin(3 * Mrad);

  const trueLon = norm360(L0 + C);
  const nu = M + C;
  const radiusAu = (1.000001018 * (1 - e * e)) / (1 + e * Math.cos(toRad(nu)));

  const omega = 125.04 - 1934.136 * T;
  const apparentLon = norm360(trueLon - 0.00569 - 0.00478 * Math.sin(toRad(omega)));

  const { trueEpsDeg } = computeNutationAndObliquity(jdTt);
  const decl = toDeg(Math.asin(Math.sin(toRad(trueEpsDeg)) * Math.sin(toRad(apparentLon))));

  return { tropicalLon: apparentLon, declinationDeg: decl, radiusAu };
}

// ELP2000-82B Principal Periodic Terms for Moon Longitude & Distance (Meeus Ch.47 Table 47.A)
// [D, M, Mp, F, sigma_l (0.000001 deg)]
const MOON_LON_TERMS: Array<[number, number, number, number, number]> = [
  [0, 0, 1, 0, 6288774],
  [2, 0, -1, 0, 1274027],
  [2, 0, 0, 0, 658314],
  [0, 0, 2, 0, 213618],
  [0, 1, 0, 0, -185116],
  [0, 0, 0, 2, -114332],
  [2, 0, -2, 0, 58793],
  [2, -1, -1, 0, 57066],
  [2, 0, 1, 0, 53322],
  [2, -1, 0, 0, 45758],
  [0, 1, -1, 0, -40923],
  [1, 0, 0, 0, -34720],
  [0, 1, 1, 0, -30383],
  [2, 0, 0, -2, 15327],
  [0, 0, 1, 2, -12528],
  [0, 0, 1, -2, 10980],
  [4, 0, -1, 0, 10675],
  [0, 0, 3, 0, 10034],
  [4, 0, -2, 0, 8548],
  [2, 1, -1, 0, -7888],
  [2, 1, 0, 0, -6766],
  [1, 0, -1, 0, -5163],
  [1, 1, 0, 0, 4987],
  [2, -1, 1, 0, 4036],
  [2, 0, 2, 0, 3994],
  [4, 0, 0, 0, 3861],
  [2, 0, -3, 0, 3665],
  [0, 1, -2, 0, -2689],
  [2, 0, -1, 2, -2602],
  [2, -1, -2, 0, 2390],
  [1, 0, 1, 0, -2348],
  [2, -2, 0, 0, 2236],
  [0, 1, 2, 0, -2120],
  [0, 2, 0, 0, -2069],
  [2, -2, -1, 0, 2048],
  [2, 0, 1, -2, -1773],
  [2, 0, 0, 2, -1595],
  [4, -1, -1, 0, 1215],
  [0, 0, 2, 2, -1110],
  [3, 0, -1, 0, -892],
  [2, 1, 1, 0, -810],
  [4, -1, -2, 0, 759],
  [0, 2, -1, 0, -713],
  [2, 2, -1, 0, -700],
  [2, 1, -2, 0, 691],
  [2, -1, 0, -2, 596],
  [4, 0, 1, 0, 549],
  [0, 0, 4, 0, 537],
  [4, -1, 0, 0, 520],
  [1, 0, -2, 0, -487],
  [2, 1, 0, -2, -399],
  [0, 0, 2, -2, -381],
  [1, 1, 1, 0, 351],
  [3, 0, -2, 0, -340],
  [4, 0, -3, 0, 330],
  [2, -1, 2, 0, 327],
  [0, 2, 1, 0, -323],
  [1, 1, -1, 0, 299],
  [2, 0, 3, 0, 294]
];

const MOON_LAT_TERMS: Array<[number, number, number, number, number]> = [
  [0, 0, 0, 1, 5128122],
  [0, 0, 1, 1, 280602],
  [0, 0, 1, -1, 277693],
  [2, 0, 0, -1, 173237],
  [2, 0, -1, 1, 55413],
  [2, 0, -1, -1, 46271],
  [2, 0, 0, 1, 32573],
  [0, 0, 2, 1, 17198],
  [2, 0, 1, -1, 9266],
  [0, 0, 2, -1, 8822],
  [2, -1, 0, -1, 8216],
  [2, 0, -2, -1, 4324],
  [2, 0, 1, 1, 4200],
  [2, 1, 0, -1, -3359],
  [2, -1, -1, 1, 2463]
];

/**
 * High-precision ELP2000-82B Apparent Tropical Longitude & Declination of Moon.
 */
function computeMoonApparent(jdTt: number): {
  tropicalLon: number;
  declinationDeg: number;
} {
  const T = (jdTt - 2451545.0) / 36525.0;
  const T2 = T * T;
  const T3 = T2 * T;
  const T4 = T3 * T;

  const Lp = norm360(218.3164477 + 481267.88123421 * T - 0.0015786 * T2 + T3 / 538841 - T4 / 65194000);
  const D = norm360(297.8501921 + 445267.1114034 * T - 0.0018819 * T2 + T3 / 545868 - T4 / 113065000);
  const M = norm360(357.5291092 + 35999.0502909 * T - 0.0001536 * T2 + T3 / 24490000);
  const Mp = norm360(134.9633964 + 477198.8675055 * T + 0.0087414 * T2 + T3 / 69699 - T4 / 14712000);
  const F = norm360(93.2720950 + 483202.0175233 * T - 0.0036539 * T2 - T3 / 3526000 + T4 / 863310000);

  const A1 = norm360(119.75 + 131.849 * T);
  const A2 = norm360(53.09 + 479264.290 * T);
  const A3 = norm360(313.45 + 481266.484 * T);

  const E = 1 - 0.002516 * T - 0.0000074 * T2;

  let sumL = 0;
  for (const [d, m, mp, f, coeff] of MOON_LON_TERMS) {
    let mult = 1;
    if (Math.abs(m) === 1) mult = E;
    else if (Math.abs(m) === 2) mult = E * E;
    const arg = toRad(d * D + m * M + mp * Mp + f * F);
    sumL += coeff * mult * Math.sin(arg);
  }
  sumL += 3958 * Math.sin(toRad(A1)) + 1962 * Math.sin(toRad(Lp - F)) + 318 * Math.sin(toRad(A2));

  let sumB = 0;
  for (const [d, m, mp, f, coeff] of MOON_LAT_TERMS) {
    let mult = 1;
    if (Math.abs(m) === 1) mult = E;
    const arg = toRad(d * D + m * M + mp * Mp + f * F);
    sumB += coeff * mult * Math.sin(arg);
  }
  sumB +=
    -2235 * Math.sin(toRad(Lp)) +
    382 * Math.sin(toRad(A3)) +
    175 * Math.sin(toRad(A1 - F)) +
    175 * Math.sin(toRad(A1 + F));

  const { dPsiDeg, trueEpsDeg } = computeNutationAndObliquity(jdTt);
  const tropicalLon = norm360(Lp + sumL / 1000000.0 + dPsiDeg);
  const latDeg = sumB / 1000000.0;

  const lamR = toRad(tropicalLon);
  const betR = toRad(latDeg);
  const epsR = toRad(trueEpsDeg);
  const sinDecl = Math.sin(betR) * Math.cos(epsR) + Math.cos(betR) * Math.sin(epsR) * Math.sin(lamR);

  return {
    tropicalLon,
    declinationDeg: toDeg(Math.asin(Math.max(-1, Math.min(1, sinDecl))))
  };
}

// Standish / JPL J2000 3D Orbital Elements (1800-2050 AD) [a0, da, e0, de, I0, dI, L0, dL, wbar0, dwbar, O0, dO]
const JPL_ELEMENTS_V1: Record<string, [number, number, number, number, number, number, number, number, number, number, number, number]> = {
  Earth:   [1.00000261,  0.00000562, 0.01671123, -0.00004392, -0.00001531, -0.01294668, 100.46457166,  35999.37244981, 102.93768193,  0.32327364,   0.0,         0.0],
  Mercury: [0.38709927,  0.00000037, 0.20563593,  0.00001906,  7.00497902, -0.00594749, 252.25032350, 149472.67411175,  77.45779628,  0.16047689,  48.33076593, -0.12534081],
  Venus:   [0.72333566,  0.00000390, 0.00677672, -0.00004107,  3.39467605, -0.00078890, 181.97909950,  58517.81538729, 131.60246718,  0.00268329,  76.67984255, -0.27769418],
  Mars:    [1.52371034,  0.00001847, 0.09339410,  0.00007882,  1.84969142, -0.00813131,  -4.55343205,  19140.30268499, -23.94362959,  0.44441088,  49.55953891, -0.29257343],
  Jupiter: [5.20288700, -0.00011607, 0.04838624, -0.00013253,  1.30439695, -0.00183714,  34.39644051,   3034.74612775,  14.72847983,  0.21252668, 100.47390909,  0.20469106],
  Saturn:  [9.53667594, -0.00125060, 0.05386179, -0.00050991,  2.48599187,  0.00193609,  49.95424423,   1222.49362201,  92.59887831, -0.41897216, 113.66242448, -0.28867794]
};

function getHeliocentricJ2000XYZ(planet: string, jdTt: number): { x: number; y: number; z: number } {
  const T = (jdTt - 2451545.0) / 36525.0;
  const el = JPL_ELEMENTS_V1[planet];
  const [a0, da, e0, de, I0, dI, L0, dL, w0, dw, O0, dO] = el;

  const a = a0 + da * T;
  const e = e0 + de * T;
  const I = toRad(I0 + dI * T);
  const L = L0 + dL * T;
  const wbar = w0 + dw * T;
  const O = toRad(O0 + dO * T);
  const w = toRad(wbar - (O0 + dO * T));

  let Mdeg = L - wbar;
  // JPL Standish 1800-2050 extra perturbation terms for outer gas giants
  if (planet === 'Jupiter') {
    Mdeg += -0.00012452 * T * T + 0.06064060 * Math.cos(toRad(38.35125 * T)) - 0.35635438 * Math.sin(toRad(38.35125 * T));
  } else if (planet === 'Saturn') {
    Mdeg += 0.00025899 * T * T - 0.13434469 * Math.cos(toRad(38.35125 * T)) + 0.87320147 * Math.sin(toRad(38.35125 * T));
  }
  const Mrad = toRad(norm360(Mdeg));
  const E = solveKepler(Mrad, e);

  const xp = a * (Math.cos(E) - e);
  const yp = a * Math.sqrt(Math.max(0, 1 - e * e)) * Math.sin(E);

  const cw = Math.cos(w), sw = Math.sin(w);
  const cO = Math.cos(O), sO = Math.sin(O);
  const cI = Math.cos(I), sI = Math.sin(I);

  return {
    x: (cw * cO - sw * sO * cI) * xp + (-sw * cO - cw * sO * cI) * yp,
    y: (cw * sO + sw * cO * cI) * xp + (-sw * sO + cw * cO * cI) * yp,
    z: sw * sI * xp + cw * sI * yp
  };
}

function computePlanetApparent(planet: string, jdTt: number): {
  tropicalLon: number;
  declinationDeg: number;
} {
  if (planet === 'Sun') {
    const s = computeSunApparent(jdTt);
    return { tropicalLon: s.tropicalLon, declinationDeg: s.declinationDeg };
  }
  if (planet === 'Moon') {
    return computeMoonApparent(jdTt);
  }
  if (planet === 'Rahu' || planet === 'Ketu') {
    const T = (jdTt - 2451545.0) / 36525.0;
    const meanNode = norm360(125.0445479 - 1934.1362891 * T + 0.0020754 * T * T + T ** 3 / 467441);
    const { dPsiDeg, trueEpsDeg } = computeNutationAndObliquity(jdTt);
    const rahuLon = norm360(meanNode + dPsiDeg);
    const nodeLon = planet === 'Rahu' ? rahuLon : norm360(rahuLon + 180);
    const decl = toDeg(Math.asin(Math.sin(toRad(trueEpsDeg)) * Math.sin(toRad(nodeLon))));
    return { tropicalLon: nodeLon, declinationDeg: decl };
  }

  // Heliocentric -> Geocentric with 1-step light-time correction
  const pe = getHeliocentricJ2000XYZ('Earth', jdTt);
  let pp = getHeliocentricJ2000XYZ(planet, jdTt);
  const dist0 = Math.hypot(pp.x - pe.x, pp.y - pe.y, pp.z - pe.z);
  const tauDays = 0.0057755183 * dist0;
  pp = getHeliocentricJ2000XYZ(planet, jdTt - tauDays);

  const xg = pp.x - pe.x;
  const yg = pp.y - pe.y;
  const zg = pp.z - pe.z;

  const lonJ2000 = norm360(toDeg(Math.atan2(yg, xg)));
  const latDeg = toDeg(Math.atan2(zg, Math.hypot(xg, yg)));

  const T = (jdTt - 2451545.0) / 36525.0;
  const { dPsiDeg, trueEpsDeg } = computeNutationAndObliquity(jdTt);
  const precessionDeg = (5028.796195 * T + 1.1054348 * T * T) / 3600.0;
  const tropicalLon = norm360(lonJ2000 + precessionDeg + dPsiDeg);

  const lamR = toRad(tropicalLon);
  const betR = toRad(latDeg);
  const epsR = toRad(trueEpsDeg);
  const sinDecl = Math.sin(betR) * Math.cos(epsR) + Math.cos(betR) * Math.sin(epsR) * Math.sin(lamR);
  return {
    tropicalLon,
    declinationDeg: toDeg(Math.asin(Math.max(-1, Math.min(1, sinDecl))))
  };
}

function computeTrueNodeTropical(jdTt: number, isKetu: boolean): { tropicalLon: number; declinationDeg: number } {
  const T = (jdTt - 2451545.0) / 36525.0;
  const D = norm360(297.8501921 + 445267.1114034 * T);
  const M = norm360(357.5291092 + 35999.0502909 * T);
  const Mp = norm360(134.9633964 + 477198.8675055 * T);
  const F = norm360(93.2720950 + 483202.0175233 * T);
  const meanNode = norm360(125.0445479 - 1934.1362891 * T + 0.0020754 * T * T);

  // Meeus Ch.47 main True Node correction terms (degrees)
  const corr =
    -1.4979 * Math.sin(toRad(2 * (D - F))) -
    0.1500 * Math.sin(toRad(M)) -
    0.1226 * Math.sin(toRad(2 * D)) +
    0.1176 * Math.sin(toRad(2 * F)) -
    0.0801 * Math.sin(toRad(2 * (Mp - F)));

  const { dPsiDeg, trueEpsDeg } = computeNutationAndObliquity(jdTt);
  const rahu = norm360(meanNode + corr + dPsiDeg);
  const lon = isKetu ? norm360(rahu + 180) : rahu;
  const decl = toDeg(Math.asin(Math.sin(toRad(trueEpsDeg)) * Math.sin(toRad(lon))));
  return { tropicalLon: lon, declinationDeg: decl };
}

/**
 * Apparent Greenwich Sidereal Time (degrees) + Local Sidereal Time + Tropical MC & Ascendant.
 */
function computeAnglesTropical(jdUt: number, jdTt: number, latDeg: number, lonDeg: number): {
  lstDeg: number;
  mcTropical: number;
  ascTropical: number;
} {
  const T = (jdUt - 2451545.0) / 36525.0;
  const gmstDeg = norm360(
    280.46061837 +
      360.98564736629 * (jdUt - 2451545.0) +
      0.000387933 * T * T -
      T ** 3 / 38710000.0
  );
  const { dPsiDeg, trueEpsDeg } = computeNutationAndObliquity(jdTt);
  const epsR = toRad(trueEpsDeg);
  const gastDeg = norm360(gmstDeg + dPsiDeg * Math.cos(epsR));
  const lstDeg = norm360(gastDeg + lonDeg);
  const ramc = toRad(lstDeg);
  const phi = toRad(latDeg);

  // Midheaven (MC)
  const mcTropical = norm360(toDeg(Math.atan2(Math.sin(ramc), Math.cos(ramc) * Math.cos(epsR))));

  // Ascendant (Lagna)
  const ascTropical = norm360(
    toDeg(Math.atan2(Math.cos(ramc), -(Math.sin(epsR) * Math.tan(phi) + Math.cos(epsR) * Math.sin(ramc))))
  );

  return { lstDeg, mcTropical, ascTropical };
}

/**
 * Sunrise and Sunset in local decimal hours for the birth date + coordinates (NOAA / Meeus solar transit).
 */
function computeSunriseSunsetLocal(
  dob: string,
  latDeg: number,
  lonDeg: number,
  utcOffsetMin: number
): { sunriseHour: number; sunsetHour: number } {
  const [y, m, d] = dob.split('-').map(Number);
  const approxNoonJdUt = utcComponentsToJd(y, m, d, 12, 0, 0) - utcOffsetMin / 1440.0;
  const sunNoon = computeSunApparent(approxNoonJdUt + 65 / 86400);

  // Equation of time approximation via apparent RA vs mean Sun L0
  const T = (approxNoonJdUt - 2451545.0) / 36525.0;
  const L0 = norm360(280.4664567 + 36000.76982779 * T);
  const { trueEpsDeg } = computeNutationAndObliquity(approxNoonJdUt);
  const raSun = norm360(
    toDeg(Math.atan2(Math.cos(toRad(trueEpsDeg)) * Math.sin(toRad(sunNoon.tropicalLon)), Math.cos(toRad(sunNoon.tropicalLon))))
  );
  let eotDeg = L0 - raSun;
  if (eotDeg > 180) eotDeg -= 360;
  if (eotDeg < -180) eotDeg += 360;
  const eotMin = 4 * eotDeg;

  const solarNoonMin = 720 - 4 * lonDeg - eotMin + utcOffsetMin;
  const zenithRad = toRad(90.833);
  const latR = toRad(latDeg);
  const declR = toRad(sunNoon.declinationDeg);
  const cosH = (Math.cos(zenithRad) / (Math.cos(latR) * Math.cos(declR))) - Math.tan(latR) * Math.tan(declR);
  const clampedCosH = Math.max(-0.999, Math.min(0.999, cosH));
  const haDeg = toDeg(Math.acos(clampedCosH));

  const sunriseMin = solarNoonMin - 4 * haDeg;
  const sunsetMin = solarNoonMin + 4 * haDeg;
  return {
    sunriseHour: ((sunriseMin / 60) % 24 + 24) % 24,
    sunsetHour: ((sunsetMin / 60) % 24 + 24) % 24
  };
}

function buildBodyPos(
  body: string,
  siderealLon: number,
  tropicalLon: number,
  speedDegPerDay: number,
  declinationDeg: number,
  forceRetrograde?: boolean
): EphemerisBodyPosition {
  const sLon = norm360(siderealLon);
  const signIndex = Math.floor(sLon / 30) + 1;
  const degInSign = sLon % 30;
  const nakSpan = 40 / 3;
  const nakIdx = Math.floor(sLon / nakSpan) % 27;
  const pada = Math.floor((sLon % nakSpan) / (10 / 3)) + 1;

  return {
    body,
    siderealLon: sLon,
    tropicalLon: norm360(tropicalLon),
    signIndex,
    signName: RASHI_NAMES_V1[signIndex - 1],
    degInSign,
    degStr: formatDms(degInSign),
    degShortStr: formatDm(degInSign),
    nakshatra: NAKSHATRAS_V1[nakIdx],
    nakshatraLord: NAKSHATRA_LORDS_V1[nakIdx],
    pada,
    speedDegPerDay,
    declinationDeg,
    isRetrograde: forceRetrograde !== undefined ? forceRetrograde : speedDegPerDay < 0
  };
}

function buildSripatiBhavaCusps(lagnaLon: number, mcLon: number): BhavaCuspV1[] {
  const asc = norm360(lagnaLon);
  const mc = norm360(mcLon);
  const desc = norm360(asc + 180);
  const ic = norm360(mc + 180);

  const arcFwd = (from: number, to: number) => norm360(to - from);
  const q1 = arcFwd(asc, ic) / 3;
  const q2 = arcFwd(ic, desc) / 3;
  const q3 = arcFwd(desc, mc) / 3;
  const q4 = arcFwd(mc, asc) / 3;

  // House cusps (Bhava Madhyas) 1..12
  const cusps = [
    asc,
    norm360(asc + q1),
    norm360(asc + 2 * q1),
    ic,
    norm360(ic + q2),
    norm360(ic + 2 * q2),
    desc,
    norm360(desc + q3),
    norm360(desc + 2 * q3),
    mc,
    norm360(mc + q4),
    norm360(mc + 2 * q4)
  ];

  const out: BhavaCuspV1[] = [];
  for (let i = 0; i < 12; i++) {
    const prev = cusps[(i + 11) % 12];
    const curr = cusps[i];
    const next = cusps[(i + 1) % 12];
    const sStart = norm360(prev + arcFwd(prev, curr) / 2);
    const sEnd = norm360(curr + arcFwd(curr, next) / 2);
    const signIndex = Math.floor(curr / 30) + 1;
    out.push({
      house: i + 1,
      cuspLon: curr,
      sandhiStartLon: sStart,
      sandhiEndLon: sEnd,
      signIndex,
      signName: RASHI_NAMES_V1[signIndex - 1],
      degStr: formatDms(curr % 30)
    });
  }
  return out;
}

export function isLonInArc(lon: number, start: number, end: number): boolean {
  const l = norm360(lon);
  const s = norm360(start);
  const e = norm360(end);
  if (s <= e) return l >= s && l < e;
  return l >= s || l < e;
}

export function computeEphemerisSnapshot(params: {
  dob: string;
  tob: string;
  location: ResolvedPlaceLocation;
  ayanamsaMode: AyanamsaMode;
  nodeMode: NodeMode;
}): EphemerisSnapshotV1 {
  const { dob, tob, location, ayanamsaMode, nodeMode } = params;
  const { jdUt, localDecimalHour } = localBirthToJdUt(dob, tob, location.utcOffsetMin);
  const [y] = dob.split('-').map(Number);
  const yearFloat = y + 0.5;
  const deltaT = estimateDeltaTSeconds(yearFloat);
  const jdTt = jdUt + deltaT / 86400.0;

  const ayanamsaDeg = computeAyanamsaDeg(jdTt, ayanamsaMode);
  const angles = computeAnglesTropical(jdUt, jdTt, location.lat, location.lon);
  const lagnaSidereal = norm360(angles.ascTropical - ayanamsaDeg);
  const mcSidereal = norm360(angles.mcTropical - ayanamsaDeg);

  // Planets + speeds via central difference
  const h = 0.02;
  const planets: Record<string, EphemerisBodyPosition> = {};
  const planetList = ['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn', 'Rahu', 'Ketu'];

  for (const p of planetList) {
    let curr: { tropicalLon: number; declinationDeg: number };
    let prev: { tropicalLon: number; declinationDeg: number };
    let next: { tropicalLon: number; declinationDeg: number };

    if ((p === 'Rahu' || p === 'Ketu') && nodeMode === 'true') {
      curr = computeTrueNodeTropical(jdTt, p === 'Ketu');
      prev = computeTrueNodeTropical(jdTt - h, p === 'Ketu');
      next = computeTrueNodeTropical(jdTt + h, p === 'Ketu');
    } else {
      curr = computePlanetApparent(p, jdTt);
      prev = computePlanetApparent(p, jdTt - h);
      next = computePlanetApparent(p, jdTt + h);
    }

    const sCurr = norm360(curr.tropicalLon - ayanamsaDeg);
    const sPrev = norm360(prev.tropicalLon - computeAyanamsaDeg(jdTt - h, ayanamsaMode));
    const sNext = norm360(next.tropicalLon - computeAyanamsaDeg(jdTt + h, ayanamsaMode));
    let diff = sNext - sPrev;
    if (diff > 180) diff -= 360;
    if (diff < -180) diff += 360;
    const speed = diff / (2 * h);

    const forceRetro = p === 'Rahu' || p === 'Ketu' ? true : p === 'Sun' || p === 'Moon' ? false : undefined;
    planets[p] = buildBodyPos(p, sCurr, curr.tropicalLon, speed, curr.declinationDeg, forceRetro);
  }

  // Sunrise, Sunset, Vara, Hora, Mandi (Gulika)
  const { sunriseHour, sunsetHour } = computeSunriseSunsetLocal(dob, location.lat, location.lon, location.utcOffsetMin);
  const isDayBirth = localDecimalHour >= sunriseHour && localDecimalHour < sunsetHour;

  // Vara (Vedic weekday runs Sunrise to next Sunrise)
  const [yy, mm, dd] = dob.split('-').map(Number);
  const dowCalendar = new Date(Date.UTC(yy, mm - 1, dd)).getUTCDay(); // 0=Sun..6=Sat
  const vedicVaraIdx = localDecimalHour < sunriseHour ? (dowCalendar + 6) % 7 : dowCalendar;
  const varaLord = VARA_LORDS[vedicVaraIdx];

  // Hora Lord (1..24 hours from Sunrise)
  const hoursSinceSunrise =
    localDecimalHour >= sunriseHour
      ? localDecimalHour - sunriseHour
      : localDecimalHour + 24 - sunriseHour;
  const horaIndex = Math.floor(hoursSinceSunrise);
  const varaStartInHora = HORA_SEQUENCE.indexOf(varaLord);
  const horaLord = HORA_SEQUENCE[(varaStartInHora + horaIndex) % 7];

  // Tribhaga Lord (Day divided into 3 parts, Night divided into 3 parts)
  const dayLenHours = sunsetHour > sunriseHour ? sunsetHour - sunriseHour : 12;
  const nightLenHours = 24 - dayLenHours;
  let tribhagaLord = 'Jupiter';
  if (isDayBirth) {
    const part = Math.min(2, Math.floor(((localDecimalHour - sunriseHour) / dayLenHours) * 3));
    tribhagaLord = part === 0 ? 'Mercury' : part === 1 ? 'Sun' : 'Saturn';
  } else {
    const sinceSunset = localDecimalHour >= sunsetHour ? localDecimalHour - sunsetHour : localDecimalHour + 24 - sunsetHour;
    const part = Math.min(2, Math.floor((sinceSunset / nightLenHours) * 3));
    tribhagaLord = part === 0 ? 'Moon' : part === 1 ? 'Venus' : 'Mars';
  }

  // Masa & Varsha Lords (Solar ingress approximation from Sun sidereal longitude & Ahargana)
  const sunSignIdx = planets['Sun'].signIndex;
  const masaApproxAnchor = Math.floor((jdUt - 2451545.0) / 30.436875);
  const masaLord = VARA_LORDS[((masaApproxAnchor % 7) + 7) % 7];
  const varshaApproxAnchor = Math.floor((jdUt - 2451545.0) / 365.25636);
  const varshaLord = VARA_LORDS[((varshaApproxAnchor + sunSignIdx) % 7 + 7) % 7];

  // Mandi / Gulika calculation (South Indian standard Saturn 8-part segment rising Ascendant)
  const saturnDaySegment = (7 - vedicVaraIdx) % 8; // Sun=7th(part index 6 -> 6/8? wait: Sun->7th part(idx6), Mon->6th(idx5)..Sat->1st(idx0))
  const saturnNightSegment = ((3 - vedicVaraIdx) % 7 + 7) % 7; // Sun night->3rd(idx2) etc., max 7 parts + 1 rulerless 8th
  const mandiOffsetHours = isDayBirth
    ? sunriseHour + ((saturnDaySegment) / 8) * dayLenHours
    : sunsetHour + ((saturnNightSegment) / 8) * nightLenHours;
  const mandiJdUt = jdUt + (mandiOffsetHours - localDecimalHour) / 24.0;
  const mandiJdTt = mandiJdUt + deltaT / 86400.0;
  const mandiAngles = computeAnglesTropical(mandiJdUt, mandiJdTt, location.lat, location.lon);
  const mandiSidereal = norm360(mandiAngles.ascTropical - computeAyanamsaDeg(mandiJdTt, ayanamsaMode));

  const lagna = buildBodyPos('Lagna', lagnaSidereal, angles.ascTropical, 360, 0, false);
  const mandi = buildBodyPos('Mandi', mandiSidereal, mandiAngles.ascTropical, 360, 0, false);
  const bhavaCusps = buildSripatiBhavaCusps(lagnaSidereal, mcSidereal);

  return {
    ayanamsaMode,
    ayanamsaDeg,
    ayanamsaStr: formatDms(ayanamsaDeg),
    nodeMode,
    jdUt,
    jdTt,
    lstDeg: angles.lstDeg,
    mcLon: mcSidereal,
    sunriseLocalHour: sunriseHour,
    sunsetLocalHour: sunsetHour,
    isDayBirth,
    varaLord,
    horaLord,
    masaLord,
    varshaLord,
    tribhagaLord,
    lagna,
    mandi,
    planets,
    bhavaCusps
  };
}

/**
 * Standard Placidus (semi-arc trisection) house cusps in tropical longitude (degrees 0..360),
 * returning [Cusp1, Cusp2, ..., Cusp12].
 */
export function computePlacidusCuspsTropical(
  ramcDeg: number,
  latDeg: number,
  epsDeg: number
): number[] {
  const ramc = norm360(ramcDeg);
  const epsR = toRad(epsDeg);
  const phiR = toRad(Math.max(-66.0, Math.min(66.0, latDeg)));
  const tanPhi = Math.tan(phiR);
  const sinEps = Math.sin(epsR);
  const cosEps = Math.cos(epsR);

  const mc = norm360(toDeg(Math.atan2(Math.sin(toRad(ramc)), Math.cos(toRad(ramc)) * cosEps)));
  const asc = norm360(
    toDeg(Math.atan2(Math.cos(toRad(ramc)), -(sinEps * tanPhi + cosEps * Math.sin(toRad(ramc)))))
  );

  const iterateSemiArcCusp = (baseOffsetDeg: number, adSignMultiplier: number): number => {
    let ra = norm360(ramc + baseOffsetDeg);
    let lam = norm360(toDeg(Math.atan2(Math.sin(toRad(ra)), Math.cos(toRad(ra)) * cosEps)));
    for (let iter = 0; iter < 16; iter++) {
      const sinDecl = Math.max(-0.999, Math.min(0.999, sinEps * Math.sin(toRad(lam))));
      const decl = Math.asin(sinDecl);
      const x = Math.max(-0.999, Math.min(0.999, tanPhi * Math.tan(decl)));
      const adDeg = toDeg(Math.asin(x));
      ra = norm360(ramc + baseOffsetDeg + adSignMultiplier * adDeg);
      const nextLam = norm360(toDeg(Math.atan2(Math.sin(toRad(ra)), Math.cos(toRad(ra)) * cosEps)));
      let diff = Math.abs(nextLam - lam);
      if (diff > 180) diff = 360 - diff;
      lam = nextLam;
      if (diff < 1e-7) break;
    }
    return lam;
  };

  // Cusp 11: 1/3 DSA East of MC => RA = RAMC + 30 + AD/3
  const cusp11 = iterateSemiArcCusp(30, 1 / 3);
  // Cusp 12: 2/3 DSA East of MC => RA = RAMC + 60 + 2*AD/3
  const cusp12 = iterateSemiArcCusp(60, 2 / 3);
  // Cusp 2: 2/3 NSA East of IC => RA = RAMC + 120 + 2*AD/3
  const cusp2 = iterateSemiArcCusp(120, 2 / 3);
  // Cusp 3: 1/3 NSA East of IC => RA = RAMC + 150 + AD/3
  const cusp3 = iterateSemiArcCusp(150, 1 / 3);

  const cusp4 = norm360(mc + 180);
  const cusp5 = norm360(cusp11 + 180);
  const cusp6 = norm360(cusp12 + 180);
  const cusp7 = norm360(asc + 180);
  const cusp8 = norm360(cusp2 + 180);
  const cusp9 = norm360(cusp3 + 180);

  return [asc, cusp2, cusp3, cusp4, cusp5, cusp6, cusp7, cusp8, cusp9, mc, cusp11, cusp12];
}

/**
 * Exact RAMC (deg 0..360) for a target Tropical Ascendant at latitude latDeg and obliquity epsDeg
 * (used for KP Horary 1..249 Placidus cusps).
 */
export function computeRamcForTropicalAscendant(
  ascTropicalDeg: number,
  latDeg: number,
  epsDeg: number
): number {
  const lamR = toRad(norm360(ascTropicalDeg));
  const epsR = toRad(epsDeg);
  const phiR = toRad(Math.max(-66.0, Math.min(66.0, latDeg)));
  const raDeg = norm360(toDeg(Math.atan2(Math.sin(lamR) * Math.cos(epsR), Math.cos(lamR))));
  const sinDecl = Math.max(-0.999, Math.min(0.999, Math.sin(epsR) * Math.sin(lamR)));
  const decl = Math.asin(sinDecl);
  const x = Math.max(-0.999, Math.min(0.999, Math.tan(phiR) * Math.tan(decl)));
  const adDeg = toDeg(Math.asin(x));
  // Ascendant has Oblique Ascension = RAMC + 90 = RA - AD  => RAMC = RA - AD - 90
  return norm360(raDeg - adDeg - 90);
}

/**
 * Computes a complete KP Snapshot (KP Krishnamurti New Ayanamsa + Placidus Cusps 1..12)
 * for any DOB, TOB, and resolved location.
 */
export function computeKpEphemerisSnapshotFromBirth(params: {
  dob: string;
  tob: string;
  location: ResolvedPlaceLocation;
  nodeMode?: NodeMode;
  overrideSiderealAscendantDeg?: number;
}): {
  ayanamsaMode: 'kp';
  ayanamsaDeg: number;
  ayanamsaStr: string;
  cuspSystem: 'placidus';
  nodeMode: NodeMode;
  varaLord: string;
  mcLon: number;
  lagnaLon: number;
  cuspsSiderealLon: number[];
  planets: Record<string, { siderealLon: number; isRetrograde: boolean }>;
} {
  const nodeMode: NodeMode = params.nodeMode || 'mean';
  const eph = computeEphemerisSnapshot({
    dob: params.dob,
    tob: params.tob,
    location: params.location,
    ayanamsaMode: 'kp',
    nodeMode
  });

  const { trueEpsDeg } = computeNutationAndObliquity(eph.jdTt);
  const ramc =
    typeof params.overrideSiderealAscendantDeg === 'number'
      ? computeRamcForTropicalAscendant(
          norm360(params.overrideSiderealAscendantDeg + eph.ayanamsaDeg),
          params.location.lat,
          trueEpsDeg
        )
      : eph.lstDeg;

  const tropicalCusps = computePlacidusCuspsTropical(ramc, params.location.lat, trueEpsDeg);
  const cuspsSiderealLon = tropicalCusps.map(c => norm360(c - eph.ayanamsaDeg));

  const planets: Record<string, { siderealLon: number; isRetrograde: boolean }> = {};
  for (const [k, v] of Object.entries(eph.planets)) {
    planets[k] = {
      siderealLon: v.siderealLon,
      isRetrograde: v.isRetrograde
    };
  }

  return {
    ayanamsaMode: 'kp',
    ayanamsaDeg: eph.ayanamsaDeg,
    ayanamsaStr: eph.ayanamsaStr,
    cuspSystem: 'placidus',
    nodeMode,
    varaLord: eph.varaLord,
    mcLon: cuspsSiderealLon[9],
    lagnaLon: cuspsSiderealLon[0],
    cuspsSiderealLon,
    planets
  };
}

