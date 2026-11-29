import { AshtakavargaResultV1, EphemerisSnapshotV1, SodhyaPindaEntryV1 } from './types';

// Exact BPHS Ashtakavarga benefic house offsets (1-based from each contributor's sign)
const BAV_TABLES: Record<string, Record<string, number[]>> = {
  Sun: {
    Sun: [1, 2, 4, 7, 8, 9, 10, 11],
    Moon: [3, 6, 10, 11],
    Mars: [1, 2, 4, 7, 8, 9, 10, 11],
    Mercury: [3, 5, 6, 9, 10, 11, 12],
    Jupiter: [5, 6, 9, 11],
    Venus: [6, 7, 12],
    Saturn: [1, 2, 4, 7, 8, 9, 10, 11],
    Lagna: [3, 4, 6, 10, 11, 12]
  },
  Moon: {
    Sun: [3, 6, 7, 8, 10, 11],
    Moon: [1, 3, 6, 7, 10, 11],
    Mars: [2, 3, 5, 6, 9, 10, 11],
    Mercury: [1, 3, 4, 5, 7, 8, 10, 11],
    Jupiter: [1, 4, 7, 8, 10, 11, 12],
    Venus: [3, 4, 5, 7, 9, 10, 11],
    Saturn: [3, 5, 6, 11],
    Lagna: [3, 6, 10, 11]
  },
  Mars: {
    Sun: [3, 5, 6, 10, 11],
    Moon: [3, 6, 11],
    Mars: [1, 2, 4, 7, 8, 10, 11],
    Mercury: [3, 5, 6, 11],
    Jupiter: [6, 10, 11, 12],
    Venus: [6, 8, 11, 12],
    Saturn: [1, 4, 7, 8, 9, 10, 11],
    Lagna: [1, 3, 6, 10, 11]
  },
  Mercury: {
    Sun: [5, 6, 9, 11, 12],
    Moon: [2, 4, 6, 8, 10, 11],
    Mars: [1, 2, 4, 7, 8, 9, 10, 11],
    Mercury: [1, 3, 5, 6, 9, 10, 11, 12],
    Jupiter: [6, 8, 11, 12],
    Venus: [1, 2, 3, 4, 5, 8, 9, 11],
    Saturn: [1, 2, 4, 7, 8, 9, 10, 11],
    Lagna: [1, 2, 4, 6, 8, 10, 11]
  },
  Jupiter: {
    Sun: [1, 2, 3, 4, 7, 8, 9, 10, 11],
    Moon: [2, 5, 7, 9, 11],
    Mars: [1, 2, 4, 7, 8, 10, 11],
    Mercury: [1, 2, 4, 5, 6, 9, 10, 11],
    Jupiter: [1, 2, 3, 4, 7, 8, 10, 11],
    Venus: [2, 5, 6, 9, 10, 11],
    Saturn: [3, 5, 6, 12],
    Lagna: [1, 2, 4, 5, 6, 7, 9, 10, 11]
  },
  Venus: {
    Sun: [8, 11, 12],
    Moon: [1, 2, 3, 4, 5, 8, 9, 11, 12],
    Mars: [3, 5, 6, 9, 11, 12],
    Mercury: [3, 5, 6, 9, 11],
    Jupiter: [5, 8, 9, 10, 11],
    Venus: [1, 2, 3, 4, 5, 8, 9, 10, 11],
    Saturn: [3, 4, 5, 8, 9, 10, 11],
    Lagna: [1, 2, 3, 4, 5, 8, 9, 11]
  },
  Saturn: {
    Sun: [1, 2, 4, 7, 8, 10, 11],
    Moon: [3, 6, 11],
    Mars: [3, 5, 6, 10, 11, 12],
    Mercury: [6, 8, 9, 10, 11, 12],
    Jupiter: [5, 6, 11, 12],
    Venus: [6, 11, 12],
    Saturn: [3, 5, 6, 11],
    Lagna: [1, 3, 4, 6, 10, 11]
  },
  Lagna: {
    Sun: [3, 4, 6, 10, 11, 12],
    Moon: [3, 6, 10, 11, 12],
    Mars: [1, 3, 6, 10, 11],
    Mercury: [1, 2, 4, 6, 8, 10, 11],
    Jupiter: [1, 2, 4, 5, 6, 7, 9, 10, 11],
    Venus: [1, 2, 3, 4, 5, 8, 9],
    Saturn: [1, 3, 4, 6, 10, 11],
    Lagna: [3, 6, 10, 11]
  }
};

// Rasi Gunakara (Sign multipliers for Rasi Pinda, 1..12: Aries..Pisces)
const RASI_MULTIPLIERS: Record<number, number> = {
  1: 7, 2: 10, 3: 8, 4: 4, 5: 10, 6: 5,
  7: 7, 8: 8, 9: 9, 10: 5, 11: 11, 12: 12
};

// Graha Gunakara (Planetary multipliers for Graha Pinda)
const GRAHA_MULTIPLIERS: Record<string, number> = {
  Sun: 5, Moon: 5, Mars: 8, Mercury: 5, Jupiter: 10, Venus: 7, Saturn: 5
};

// Dual-ruled sign pairs for Ekadhipatya Shodhana (Sun=Leo & Moon=Cancer have single signs so excluded)
const DUAL_SIGN_PAIRS: Array<[number, number]> = [
  [1, 8],   // Mars: Aries & Scorpio
  [2, 7],   // Venus: Taurus & Libra
  [3, 6],   // Mercury: Gemini & Virgo
  [9, 12],  // Jupiter: Sagittarius & Pisces
  [10, 11]  // Saturn: Capricorn & Aquarius
];

const PLANETS_7 = ['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn'];

function computeBavMap(
  targetKey: string,
  contributorSigns: Record<string, number>
): Record<number, number> {
  const table = BAV_TABLES[targetKey];
  const out: Record<number, number> = {};
  for (let s = 1; s <= 12; s++) out[s] = 0;

  for (const [contrib, offsets] of Object.entries(table)) {
    const baseSign = contributorSigns[contrib];
    if (!baseSign) continue;
    for (const off of offsets) {
      const targetSign = ((baseSign - 1 + off - 1) % 12) + 1;
      out[targetSign] += 1;
    }
  }
  return out;
}

/**
 * Step 1: Trikona Shodhana (Trinal reduction in 4 triads: [1,5,9], [2,6,10], [3,7,11], [4,8,12])
 */
function applyTrikonaShodhana(bav: Record<number, number>): Record<number, number> {
  const out: Record<number, number> = { ...bav };
  const triads = [
    [1, 5, 9],
    [2, 6, 10],
    [3, 7, 11],
    [4, 8, 12]
  ];
  for (const [a, b, c] of triads) {
    const minVal = Math.min(out[a], out[b], out[c]);
    if (minVal > 0) {
      out[a] -= minVal;
      out[b] -= minVal;
      out[c] -= minVal;
    }
  }
  return out;
}

/**
 * Step 2: Ekadhipatya Shodhana (Dual-lordship reduction after Trikona Shodhana)
 */
function applyEkadhipatyaShodhana(
  trikona: Record<number, number>,
  occupiedBy7Planets: Set<number>
): Record<number, number> {
  const out: Record<number, number> = { ...trikona };
  for (const [s1, s2] of DUAL_SIGN_PAIRS) {
    const v1 = out[s1];
    const v2 = out[s2];
    if (v1 === 0 && v2 === 0) continue;

    const occ1 = occupiedBy7Planets.has(s1);
    const occ2 = occupiedBy7Planets.has(s2);

    if (occ1 && occ2) {
      // Both occupied: no reduction
      continue;
    } else if (!occ1 && !occ2) {
      // Both empty
      if (v1 === v2) {
        out[s1] = 0;
        out[s2] = 0;
      } else {
        const smaller = Math.min(v1, v2);
        out[s1] = smaller;
        out[s2] = smaller;
      }
    } else {
      // One occupied, one empty: empty sign reduced if <= occupied, or reduced to 0 if smaller
      if (!occ1 && occ2) {
        if (v1 < v2) out[s1] = 0;
        else if (v1 > v2) out[s1] = v2;
      } else if (occ1 && !occ2) {
        if (v2 < v1) out[s2] = 0;
        else if (v2 > v1) out[s2] = v1;
      }
    }
  }
  return out;
}

export function computeAshtakavargaAndSodhya(ephemeris: EphemerisSnapshotV1): AshtakavargaResultV1 {
  const contributorSigns: Record<string, number> = {
    Lagna: ephemeris.lagna.signIndex
  };
  const occupiedSigns7 = new Set<number>();
  for (const p of PLANETS_7) {
    const s = ephemeris.planets[p].signIndex;
    contributorSigns[p] = s;
    occupiedSigns7.add(s);
  }

  const bavByPlanet: Record<string, Record<number, number>> = {};
  const bavTotals: Record<string, number> = {};
  const savBySign: Record<number, number> = {};
  for (let s = 1; s <= 12; s++) savBySign[s] = 0;

  for (const p of PLANETS_7) {
    const bav = computeBavMap(p, contributorSigns);
    bavByPlanet[p] = bav;
    let sum = 0;
    for (let s = 1; s <= 12; s++) {
      sum += bav[s];
      savBySign[s] += bav[s];
    }
    bavTotals[p] = sum;
  }

  const savTotal = Object.values(savBySign).reduce((a, b) => a + b, 0);
  const lagnaBavBySign = computeBavMap('Lagna', contributorSigns);
  const lagnaBavTotal = Object.values(lagnaBavBySign).reduce((a, b) => a + b, 0);

  const trikonaReducedByPlanet: Record<string, Record<number, number>> = {};
  const ekadhipatyaReducedByPlanet: Record<string, Record<number, number>> = {};
  const sodhyaPindas: SodhyaPindaEntryV1[] = [];

  for (const p of PLANETS_7) {
    const tri = applyTrikonaShodhana(bavByPlanet[p]);
    const eka = applyEkadhipatyaShodhana(tri, occupiedSigns7);
    trikonaReducedByPlanet[p] = tri;
    ekadhipatyaReducedByPlanet[p] = eka;

    let rasiPinda = 0;
    for (let s = 1; s <= 12; s++) {
      rasiPinda += eka[s] * RASI_MULTIPLIERS[s];
    }

    let grahaPinda = 0;
    for (const g of PLANETS_7) {
      const gSign = ephemeris.planets[g].signIndex;
      grahaPinda += eka[gSign] * GRAHA_MULTIPLIERS[g];
    }

    const sodhyaPinda = rasiPinda + grahaPinda;
    const maxRef = p === 'Jupiter' ? 350 : 300;
    sodhyaPindas.push({
      planet: p,
      rasiPinda,
      grahaPinda,
      sodhyaPinda,
      maxReference: maxRef,
      pct: Math.round((sodhyaPinda / maxRef) * 1000) / 10
    });
  }

  return {
    savBySign,
    savTotal,
    bavByPlanet,
    bavTotals,
    lagnaBavBySign,
    lagnaBavTotal,
    trikonaReducedByPlanet,
    ekadhipatyaReducedByPlanet,
    sodhyaPindas
  };
}
