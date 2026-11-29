import { EphemerisSnapshotV1, ShadbalaEntryV1, VargaChartV1 } from './types';
import { SIGN_LORD_V1, norm360 } from './ephemerisEngine';

const PLANETS_7 = ['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn'];

// Deepest Exaltation & Debilitation longitudes (sidereal deg)
const EXALT_LON: Record<string, number> = {
  Sun: 10,     // 10° Aries
  Moon: 33,    // 3° Taurus
  Mars: 298,   // 28° Capricorn
  Mercury: 165,// 15° Virgo
  Jupiter: 95, // 5° Cancer
  Venus: 357,  // 27° Pisces
  Saturn: 200  // 20° Libra
};

const DEBIL_LON: Record<string, number> = {
  Sun: 190,
  Moon: 213,
  Mars: 118,
  Mercury: 345,
  Jupiter: 275,
  Venus: 177,
  Saturn: 20
};

// Required Virupas (Shadbala Minimum Thresholds in BPHS)
const REQUIRED_VIRUPAS: Record<string, number> = {
  Sun: 390,
  Moon: 360,
  Mars: 300,
  Mercury: 420,
  Jupiter: 390,
  Venus: 330,
  Saturn: 300
};

// Fixed Naisargika Bala (Virupas)
const NAISARGIKA_BALA: Record<string, number> = {
  Sun: 60.0,
  Moon: 51.43,
  Mars: 17.14,
  Mercury: 25.71,
  Jupiter: 34.29,
  Venus: 42.86,
  Saturn: 8.57
};

// Own signs and Moolatrikona sign for Saptavargaja / Vimsopaka dignity scoring
const OWN_SIGNS: Record<string, number[]> = {
  Sun: [5],
  Moon: [4],
  Mars: [1, 8],
  Mercury: [3, 6],
  Jupiter: [9, 12],
  Venus: [2, 7],
  Saturn: [10, 11]
};

const MOOLATRIKONA_SIGN: Record<string, number> = {
  Sun: 5,
  Moon: 2,
  Mars: 1,
  Mercury: 6,
  Jupiter: 9,
  Venus: 7,
  Saturn: 11
};

// Natural planetary friendships (Naisargika Maitri)
const NATURAL_FRIENDS: Record<string, string[]> = {
  Sun: ['Moon', 'Mars', 'Jupiter'],
  Moon: ['Sun', 'Mercury'],
  Mars: ['Sun', 'Moon', 'Jupiter'],
  Mercury: ['Sun', 'Venus'],
  Jupiter: ['Sun', 'Moon', 'Mars'],
  Venus: ['Mercury', 'Saturn'],
  Saturn: ['Mercury', 'Venus']
};

const NATURAL_ENEMIES: Record<string, string[]> = {
  Sun: ['Venus', 'Saturn'],
  Moon: [],
  Mars: ['Mercury'],
  Mercury: ['Moon'],
  Jupiter: ['Mercury', 'Venus'],
  Venus: ['Sun', 'Moon'],
  Saturn: ['Sun', 'Moon', 'Mars']
};

function getNaturalRelation(p: string, signLord: string): 'Friend' | 'Neutral' | 'Enemy' {
  if (p === signLord) return 'Friend';
  if (NATURAL_FRIENDS[p]?.includes(signLord)) return 'Friend';
  if (NATURAL_ENEMIES[p]?.includes(signLord)) return 'Enemy';
  return 'Neutral';
}

function getTemporaryRelation(pSign: number, lordSign: number): 'Friend' | 'Enemy' {
  const diff = ((lordSign - pSign + 12) % 12) + 1;
  return [2, 3, 4, 10, 11, 12].includes(diff) ? 'Friend' : 'Enemy';
}

function getCompoundRelationScore(
  planet: string,
  targetSign: number,
  d1Signs: Record<string, number>,
  isD1: boolean
): { saptavargaVirupas: number; vimsopakaScore20: number } {
  const signLord = SIGN_LORD_V1[targetSign];
  if (isD1 && MOOLATRIKONA_SIGN[planet] === targetSign) {
    return { saptavargaVirupas: 45, vimsopakaScore20: 20 };
  }
  if (OWN_SIGNS[planet]?.includes(targetSign)) {
    return { saptavargaVirupas: 30, vimsopakaScore20: 20 };
  }
  const nat = getNaturalRelation(planet, signLord);
  const tmp = getTemporaryRelation(d1Signs[planet], d1Signs[signLord]);

  if (nat === 'Friend' && tmp === 'Friend') {
    return { saptavargaVirupas: 22.5, vimsopakaScore20: 18 }; // Adhi Mitra
  }
  if ((nat === 'Friend' && tmp === 'Enemy') || (nat === 'Enemy' && tmp === 'Friend')) {
    return { saptavargaVirupas: 10, vimsopakaScore20: 10 }; // Sama
  }
  if (nat === 'Neutral' && tmp === 'Friend') {
    return { saptavargaVirupas: 15, vimsopakaScore20: 15 }; // Mitra
  }
  if (nat === 'Neutral' && tmp === 'Enemy') {
    return { saptavargaVirupas: 4, vimsopakaScore20: 7 }; // Satru
  }
  if (nat === 'Enemy' && tmp === 'Enemy') {
    return { saptavargaVirupas: 2, vimsopakaScore20: 5 }; // Adhi Satru
  }
  return { saptavargaVirupas: 10, vimsopakaScore20: 10 };
}

function getVimsopakaAmsaName(score: number, kind: 'shadvarga' | 'dashavarga' | 'shodashavarga'): string {
  if (kind === 'shadvarga') {
    if (score >= 18) return 'Kimsukaamsa';
    if (score >= 15) return 'Vyanjanaamsa';
    if (score >= 12) return 'Chaamaraamsa';
    if (score >= 10) return 'Chatraamsa';
    return 'No Amsa';
  }
  if (kind === 'dashavarga') {
    if (score >= 18) return 'Devalokaamsa';
    if (score >= 16) return 'Paaraavataamsa';
    if (score >= 14) return 'Uttamaamsa';
    if (score >= 12) return 'Gopuraamsa';
    if (score >= 10) return 'Paarijaataamsa';
    return 'No Amsa';
  }
  // shodashavarga
  if (score >= 18) return 'Bhedakaamsa';
  if (score >= 16) return 'Kusumaamsa';
  if (score >= 14) return 'Nagapurushaamsa';
  if (score >= 12) return 'Kandukaamsa';
  if (score >= 10) return 'Keralaamsa';
  return 'No Amsa';
}

function angularSeparationDeg(a: number, b: number): number {
  let d = Math.abs(norm360(a) - norm360(b));
  if (d > 180) d = 360 - d;
  return d;
}

/**
 * BPHS Drishti (Aspect Strength out of 60 Virupas) cast by aspector -> target.
 */
function computeParasharaAspectVirupas(aspector: string, fromLon: number, toLon: number): number {
  const diff = norm360(toLon - fromLon); // 0..360
  if (diff < 30) return 0;

  let base = 0;
  if (diff >= 30 && diff < 60) base = (diff - 30) / 2; // 0..15
  else if (diff >= 60 && diff < 90) base = 15 + (diff - 60); // 15..45
  else if (diff >= 90 && diff < 120) base = 45 - (diff - 90) / 2; // 45..30
  else if (diff >= 120 && diff < 150) base = 30 - (diff - 120); // 30..0
  else if (diff >= 150 && diff < 180) base = (diff - 150) * 2; // 0..60
  else if (diff >= 180 && diff <= 300) base = 60 - (diff - 180) * 0.5; // 60..0

  // Special full aspects (60 Virupas)
  if (aspector === 'Saturn') {
    if (diff >= 60 && diff < 90) base = Math.max(base, 45);
    if (diff >= 270 && diff < 300) base = Math.max(base, 45);
  } else if (aspector === 'Jupiter') {
    if (diff >= 120 && diff < 150) base = Math.max(base, 45);
    if (diff >= 240 && diff < 270) base = Math.max(base, 45);
  } else if (aspector === 'Mars') {
    if (diff >= 90 && diff < 120) base = Math.max(base, 45);
    if (diff >= 210 && diff < 240) base = Math.max(base, 45);
  }
  return base;
}

export function computeFullShadbala(
  ephemeris: EphemerisSnapshotV1,
  vargas: Record<string, VargaChartV1>
): ShadbalaEntryV1[] {
  const d1Signs: Record<string, number> = {};
  for (const p of PLANETS_7) {
    d1Signs[p] = ephemeris.planets[p].signIndex;
  }

  // Cuspal reference longitudes for Dig Bala powerless points:
  // Sun & Mars powerless at 4th (IC); Jupiter & Mercury powerless at 7th (Desc); Moon & Venus powerless at 10th (MC); Saturn powerless at 1st (Asc)
  const asc = ephemeris.bhavaCusps[0]?.cuspLon ?? ephemeris.lagna.siderealLon;
  const ic = ephemeris.bhavaCusps[3]?.cuspLon ?? norm360(ephemeris.mcLon + 180);
  const desc = ephemeris.bhavaCusps[6]?.cuspLon ?? norm360(asc + 180);
  const mc = ephemeris.bhavaCusps[9]?.cuspLon ?? ephemeris.mcLon;

  const digPowerlessLon: Record<string, number> = {
    Sun: ic, Mars: ic,
    Jupiter: desc, Mercury: desc,
    Moon: mc, Venus: mc,
    Saturn: asc
  };

  // Mean sun-moon elongation for Paksha Bala
  const sunLon = ephemeris.planets['Sun'].siderealLon;
  const moonLon = ephemeris.planets['Moon'].siderealLon;
  const sunMoonSep = angularSeparationDeg(moonLon, sunLon); // 0..180
  const isShukla = norm360(moonLon - sunLon) < 180;
  const naturalBenefics = new Set(['Jupiter', 'Venus', 'Mercury']);
  if (isShukla) naturalBenefics.add('Moon');

  // Nathonnatha Bala based on local distance from Midnight (0h/24h) vs Noon (12h)
  const [, mmStr, ssStr] = ['0', '0', '0'];
  void mmStr;
  void ssStr;
  const approxLocalHour = ((ephemeris.sunriseLocalHour + (ephemeris.isDayBirth ? 4 : 16)) % 24);
  // Better: compute from solar hour relative to solar noon (midway sunrise..sunset)
  const solarNoonHour = (ephemeris.sunriseLocalHour + ephemeris.sunsetLocalHour) / 2;
  const sunAngleFromNoon = Math.min(12, Math.abs(approxLocalHour - solarNoonHour));
  const diurnaBase = 60 * (1 - sunAngleFromNoon / 12);
  const nocturnaBase = 60 - diurnaBase;

  const out: ShadbalaEntryV1[] = [];

  const shadvargaWeights: Array<[string, number]> = [
    ['D1', 6], ['D2', 2], ['D3', 4], ['D9', 5], ['D12', 2], ['D30', 1]
  ];
  const dashavargaWeights: Array<[string, number]> = [
    ['D1', 3], ['D2', 1.5], ['D3', 1.5], ['D7', 1.5], ['D9', 1.5],
    ['D10', 1.5], ['D12', 1.5], ['D16', 1.5], ['D30', 1.5], ['D60', 5]
  ];
  const shodashaWeights: Array<[string, number]> = [
    ['D1', 3.5], ['D2', 1], ['D3', 1], ['D4', 0.5], ['D7', 0.5], ['D9', 3],
    ['D10', 0.5], ['D12', 0.5], ['D16', 2], ['D20', 0.5], ['D24', 0.5],
    ['D27', 0.5], ['D30', 1], ['D40', 0.5], ['D45', 0.5], ['D60', 4]
  ];

  // Yuddha Bala check (planets within 1° excluding Sun/Moon)
  const warBonus: Record<string, number> = { Mars: 0, Mercury: 0, Jupiter: 0, Venus: 0, Saturn: 0 };
  const warPlanets = ['Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn'];
  for (let i = 0; i < warPlanets.length; i++) {
    for (let j = i + 1; j < warPlanets.length; j++) {
      const a = warPlanets[i], b = warPlanets[j];
      const sep = angularSeparationDeg(ephemeris.planets[a].siderealLon, ephemeris.planets[b].siderealLon);
      if (sep <= 1.0) {
        const diff = 15;
        if (ephemeris.planets[a].siderealLon < ephemeris.planets[b].siderealLon) {
          warBonus[a] += diff;
          warBonus[b] -= diff;
        } else {
          warBonus[b] += diff;
          warBonus[a] -= diff;
        }
      }
    }
  }

  for (const p of PLANETS_7) {
    const body = ephemeris.planets[p];
    const lon = body.siderealLon;

    // 1. Sthana Bala
    const degFromDebil = angularSeparationDeg(lon, DEBIL_LON[p]);
    const uchcha = (degFromDebil / 180) * 60;

    let saptavargaja = 0;
    for (const vCode of ['D1', 'D2', 'D3', 'D7', 'D9', 'D12', 'D30']) {
      const vSign = vargas[vCode]?.placements[p]?.signIndex ?? body.signIndex;
      saptavargaja += getCompoundRelationScore(p, vSign, d1Signs, vCode === 'D1').saptavargaVirupas;
    }

    const d1Even = body.signIndex % 2 === 0;
    const d9Sign = vargas['D9']?.placements[p]?.signIndex ?? body.signIndex;
    const d9Even = d9Sign % 2 === 0;
    const prefersEven = p === 'Moon' || p === 'Venus';
    let ojhayugma = 0;
    if ((prefersEven && d1Even) || (!prefersEven && !d1Even)) ojhayugma += 15;
    if ((prefersEven && d9Even) || (!prefersEven && !d9Even)) ojhayugma += 15;

    const hLagna = ((body.signIndex - ephemeris.lagna.signIndex + 12) % 12) + 1;
    let kendradi = 15;
    if ([1, 4, 7, 10].includes(hLagna)) kendradi = 60;
    else if ([2, 5, 8, 11].includes(hLagna)) kendradi = 30;

    const degInSign = body.degInSign;
    const decan = degInSign < 10 ? 1 : degInSign < 20 ? 2 : 3;
    let drekkana = 0;
    if (decan === 1 && ['Sun', 'Mars', 'Jupiter'].includes(p)) drekkana = 15;
    if (decan === 2 && ['Mercury', 'Saturn'].includes(p)) drekkana = 15;
    if (decan === 3 && ['Moon', 'Venus'].includes(p)) drekkana = 15;

    const sthana = uchcha + saptavargaja + ojhayugma + kendradi + drekkana;

    // 2. Dig Bala
    const dig = (angularSeparationDeg(lon, digPowerlessLon[p]) / 180) * 60;

    // 3. Kaala Bala
    let nathonnatha = 30;
    if (p === 'Mercury') nathonnatha = 60;
    else if (['Sun', 'Jupiter', 'Venus'].includes(p)) nathonnatha = diurnaBase;
    else nathonnatha = nocturnaBase;

    const isBeneficNow = naturalBenefics.has(p);
    let paksha = isBeneficNow ? (sunMoonSep / 180) * 60 : ((180 - sunMoonSep) / 180) * 60;
    if (p === 'Moon') paksha *= 2; // Classical Moon Paksha Bala is doubled (max 120 Virupas)

    const tribhaga = ephemeris.tribhagaLord === p || p === 'Jupiter' ? 60 : 0;

    let varshaMasaDinaHora = 0;
    if (ephemeris.varshaLord === p) varshaMasaDinaHora += 15;
    if (ephemeris.masaLord === p) varshaMasaDinaHora += 30;
    if (ephemeris.varaLord === p) varshaMasaDinaHora += 45;
    if (ephemeris.horaLord === p) varshaMasaDinaHora += 60;

    // Ayana Bala from Declination (-24..+24)
    const decl = Math.max(-24, Math.min(24, body.declinationDeg));
    let ayana = 30;
    if (p === 'Mercury') ayana = ((24 + Math.abs(decl)) / 48) * 60;
    else if (['Sun', 'Mars', 'Jupiter', 'Venus'].includes(p)) ayana = ((24 + decl) / 48) * 60;
    else ayana = ((24 - decl) / 48) * 60; // Moon & Saturn gain when South

    const yuddha = warBonus[p] || 0;
    const kaala = Math.max(0, nathonnatha + paksha + tribhaga + varshaMasaDinaHora + ayana + yuddha);

    // 4. Cheshta Bala (Motional strength)
    let cheshta = 0;
    if (p === 'Sun') {
      cheshta = ayana; // BPHS equates Sun Cheshta to Ayana or excludes; Sun=Ayana in standard calculators when Sun cheshta != 0, or 0..60
      cheshta = Math.min(60, Math.max(0, ((24 + decl) / 48) * 60));
    } else if (p === 'Moon') {
      cheshta = Math.min(60, (sunMoonSep / 180) * 60);
    } else {
      const avgSpeeds: Record<string, number> = {
        Mars: 0.524, Mercury: 1.0, Venus: 1.0, Jupiter: 0.083, Saturn: 0.033
      };
      const avg = avgSpeeds[p] || 0.5;
      if (body.isRetrograde) {
        cheshta = 60;
      } else {
        const ratio = Math.min(2, Math.max(0, body.speedDegPerDay / avg));
        cheshta = Math.min(60, 15 + (1 - Math.abs(ratio - 1)) * 30);
      }
    }

    // 5. Naisargika Bala
    const naisargika = NAISARGIKA_BALA[p];

    // 6. Drik Bala
    let drikSum = 0;
    for (const other of PLANETS_7) {
      if (other === p) continue;
      const asp = computeParasharaAspectVirupas(other, ephemeris.planets[other].siderealLon, lon);
      if (asp <= 0) continue;
      const isAspBenefic = naturalBenefics.has(other);
      drikSum += isAspBenefic ? asp * 0.25 : -asp * 0.25;
    }
    const drik = drikSum;

    const total = sthana + dig + kaala + cheshta + naisargika + drik;
    const required = REQUIRED_VIRUPAS[p];
    const ratio = total / required;
    const percent = (total / required) * 100;

    // Ishta & Kashta Phala
    const ishtaPhala = Math.sqrt(Math.max(0, uchcha * cheshta));
    const kashtaPhala = Math.sqrt(Math.max(0, (60 - uchcha) * (60 - cheshta)));

    // Harsha (Sthana/Dig/etc. simplified classical 0..20)
    const harsha = [1, 4, 7, 10].includes(hLagna) ? 10 : 5;

    // Vimsopaka scores
    const calcVimsopaka = (weights: Array<[string, number]>) => {
      let sum = 0;
      for (const [vc, w] of weights) {
        const sIdx = vargas[vc]?.placements[p]?.signIndex ?? body.signIndex;
        const sc20 = getCompoundRelationScore(p, sIdx, d1Signs, vc === 'D1').vimsopakaScore20;
        sum += (sc20 / 20) * w;
      }
      return Math.round(sum * 10) / 10;
    };

    const shadvargaVimsopaka = calcVimsopaka(shadvargaWeights);
    const dashavargaVimsopaka = calcVimsopaka(dashavargaWeights);
    const shodashavargaVimsopaka = calcVimsopaka(shodashaWeights);

    out.push({
      planet: p,
      total: Math.round(total * 100) / 100,
      required,
      ratio: Math.round(ratio * 100) / 100,
      percent: Math.round(percent * 10) / 10,
      status: ratio >= 1.0 ? 'Strong' : 'Weak',
      sthana: Math.round(sthana * 100) / 100,
      sthanaBreakdown: {
        uchcha: Math.round(uchcha * 100) / 100,
        saptavargaja: Math.round(saptavargaja * 100) / 100,
        ojhayugma: Math.round(ojhayugma * 100) / 100,
        kendradi: Math.round(kendradi * 100) / 100,
        drekkana: Math.round(drekkana * 100) / 100
      },
      dig: Math.round(dig * 100) / 100,
      kaala: Math.round(kaala * 100) / 100,
      kaalaBreakdown: {
        nathonnatha: Math.round(nathonnatha * 100) / 100,
        paksha: Math.round(paksha * 100) / 100,
        tribhaga: Math.round(tribhaga * 100) / 100,
        varshaMasaDinaHora: Math.round(varshaMasaDinaHora * 100) / 100,
        ayana: Math.round(ayana * 100) / 100,
        yuddha: Math.round(yuddha * 100) / 100
      },
      cheshta: Math.round(cheshta * 100) / 100,
      naisargika,
      drik: Math.round(drik * 100) / 100,
      harsha,
      ishtaPhala: Math.round(ishtaPhala * 100) / 100,
      kashtaPhala: Math.round(kashtaPhala * 100) / 100,
      shadvargaVimsopaka,
      shadvargaAmsa: getVimsopakaAmsaName(shadvargaVimsopaka, 'shadvarga'),
      dashavargaVimsopaka,
      dashavargaAmsa: getVimsopakaAmsaName(dashavargaVimsopaka, 'dashavarga'),
      shodashavargaVimsopaka,
      shodashavargaAmsa: getVimsopakaAmsaName(shodashavargaVimsopaka, 'shodashavarga')
    });
  }

  return out.sort((a, b) => b.ratio - a.ratio);
}
