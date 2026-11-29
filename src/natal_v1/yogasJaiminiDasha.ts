import {
  AshtakavargaResultV1,
  D1BodyEnrichedV1,
  DashaAdV1,
  DashaBalanceV1,
  DashaMdV1,
  DashaPdV1,
  EphemerisSnapshotV1,
  ShadbalaEntryV1,
  VargaChartV1
} from './types';
import { RASHI_NAMES_V1, SIGN_LORD_V1, formatDms, isLonInArc, norm360 } from './ephemerisEngine';

const PLANETS_7 = ['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn'];
const ALL_9_GRAHAS = ['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn', 'Rahu', 'Ketu'];

const VIMSHOTTARI_CYCLE = [
  { name: 'Ketu', years: 7 },
  { name: 'Venus', years: 20 },
  { name: 'Sun', years: 6 },
  { name: 'Moon', years: 10 },
  { name: 'Mars', years: 7 },
  { name: 'Rahu', years: 18 },
  { name: 'Jupiter', years: 16 },
  { name: 'Saturn', years: 19 },
  { name: 'Mercury', years: 17 }
];

const EXALT_SIGN: Record<string, number> = { Sun: 1, Moon: 2, Mars: 10, Mercury: 6, Jupiter: 4, Venus: 12, Saturn: 7, Rahu: 2, Ketu: 8 };
const DEBIL_SIGN: Record<string, number> = { Sun: 7, Moon: 8, Mars: 4, Mercury: 12, Jupiter: 10, Venus: 6, Saturn: 1, Rahu: 8, Ketu: 2 };
const OWN_SIGNS: Record<string, number[]> = {
  Sun: [5], Moon: [4], Mars: [1, 8], Mercury: [3, 6],
  Jupiter: [9, 12], Venus: [2, 7], Saturn: [10, 11],
  Rahu: [11], Ketu: [8]
};
const MOOLATRIKONA: Record<string, number> = { Sun: 5, Moon: 2, Mars: 1, Mercury: 6, Jupiter: 9, Venus: 7, Saturn: 11 };

const FRIENDS: Record<string, string[]> = {
  Sun: ['Moon', 'Mars', 'Jupiter'],
  Moon: ['Sun', 'Mercury'],
  Mars: ['Sun', 'Moon', 'Jupiter'],
  Mercury: ['Sun', 'Venus'],
  Jupiter: ['Sun', 'Moon', 'Mars'],
  Venus: ['Mercury', 'Saturn'],
  Saturn: ['Mercury', 'Venus'],
  Rahu: ['Mercury', 'Venus', 'Saturn'],
  Ketu: ['Mars', 'Jupiter']
};
const ENEMIES: Record<string, string[]> = {
  Sun: ['Venus', 'Saturn'],
  Moon: [],
  Mars: ['Mercury'],
  Mercury: ['Moon'],
  Jupiter: ['Mercury', 'Venus'],
  Venus: ['Sun', 'Moon'],
  Saturn: ['Sun', 'Moon', 'Mars'],
  Rahu: ['Sun', 'Moon', 'Mars'],
  Ketu: ['Moon', 'Venus']
};

function getSignDignity(planet: string, signIdx: number): string {
  if (EXALT_SIGN[planet] === signIdx) return 'Exalted';
  if (DEBIL_SIGN[planet] === signIdx) return 'Debilitated';
  if (MOOLATRIKONA[planet] === signIdx) return 'Moolatrikona';
  if (OWN_SIGNS[planet]?.includes(signIdx)) return 'Own';
  const lord = SIGN_LORD_V1[signIdx];
  if (FRIENDS[planet]?.includes(lord)) return 'Friend';
  if (ENEMIES[planet]?.includes(lord)) return 'Enemy';
  return 'Neutral';
}

function getFunctionalNature(planet: string, ownedL: number[]): string {
  if (planet === 'Rahu' || planet === 'Ketu') return 'Shadow Node';
  const ownsKendra = ownedL.some(h => [1, 4, 7, 10].includes(h));
  const ownsTrikona = ownedL.some(h => [1, 5, 9].includes(h));
  const ownsDusthana = ownedL.some(h => [6, 8, 12].includes(h));
  if (ownsKendra && ownsTrikona && ownedL.some(h => [4, 7, 10].includes(h)) && ownedL.some(h => [5, 9].includes(h))) {
    return 'Yogakaraka';
  }
  if (ownsTrikona && !ownsDusthana) return 'Functional Benefic';
  if (ownsDusthana && !ownsTrikona) return 'Functional Malefic';
  return 'Mixed / Neutral';
}

function getAspectOffsets(planet: string): number[] {
  if (planet === 'Mars') return [4, 7, 8];
  if (planet === 'Jupiter') return [5, 7, 9];
  if (planet === 'Saturn') return [3, 7, 10];
  if (planet === 'Rahu' || planet === 'Ketu') return [5, 7, 9];
  return [7];
}

function computeBaladiAvastha(degInSign: number, isEvenSign: boolean): string {
  const seg = Math.min(4, Math.floor(degInSign / 6)); // 0..4
  const oddLabels = ['Bala (Infant)', 'Kumara (Adolescent)', 'Yuva (Youth/Full)', 'Vriddha (Old)', 'Mrita (Dead)'];
  const evenLabels = [...oddLabels].reverse();
  return isEvenSign ? evenLabels[seg] : oddLabels[seg];
}

function addDaysIso(isoDate: string, daysFloat: number): string {
  const ms = Date.parse(`${isoDate}T00:00:00Z`) + daysFloat * 86400000;
  return new Date(ms).toISOString().slice(0, 10);
}

function diffDaysInclusive(s: string, e: string): number {
  return Math.max(1, Math.round((Date.parse(`${e}T00:00:00Z`) - Date.parse(`${s}T00:00:00Z`)) / 86400000));
}

export function computeVimshottariFromMoon(
  dob: string,
  moonLon: number,
  moonNak: string,
  moonNakLord: string,
  moonPada: number
): { dashaBalance: DashaBalanceV1; dashaTimeline: DashaMdV1[] } {
  const nakSpan = 40 / 3; // 13.333333 deg
  const nakIdx = Math.floor(norm360(moonLon) / nakSpan) % 27;
  const elapsedInNak = norm360(moonLon) - nakIdx * nakSpan;
  const remainingFrac = Math.max(0.0001, Math.min(1, 1 - elapsedInNak / nakSpan));

  const lordIdx = VIMSHOTTARI_CYCLE.findIndex(l => l.name === moonNakLord);
  const startIdx = lordIdx === -1 ? 0 : lordIdx;
  const startingLord = VIMSHOTTARI_CYCLE[startIdx];

  const remYearsFloat = startingLord.years * remainingFrac;
  const balYears = Math.floor(remYearsFloat);
  const remMonthsFloat = (remYearsFloat - balYears) * 12;
  const balMonths = Math.floor(remMonthsFloat);
  const balDays = Math.round((remMonthsFloat - balMonths) * 30.436875);

  // Use 365.2425 days/year for exact calendar alignment across 120 years
  const YEAR_DAYS = 365.2425;
  const timeline: DashaMdV1[] = [];
  let cursorDate = dob;

  // Build 10 Mahadashas (~115+ years) covering full lifetime
  for (let mOffset = 0; mOffset < 10; mOffset++) {
    const mdSpec = VIMSHOTTARI_CYCLE[(startIdx + mOffset) % 9];
    const fullMdDays = mdSpec.years * YEAR_DAYS;
    const activeMdDays = mOffset === 0 ? fullMdDays * remainingFrac : fullMdDays;
    const mdStart = cursorDate;
    const mdEnd = addDaysIso(mdStart, activeMdDays);

    // Reconstruct full MD start for proportional AD/PD cutoff if first MD
    const virtualFullStartMs = Date.parse(`${mdEnd}T00:00:00Z`) - fullMdDays * 86400000;
    const mdLordIdx = VIMSHOTTARI_CYCLE.findIndex(l => l.name === mdSpec.name);
    const antardashas: DashaAdV1[] = [];

    let adCursorMs = virtualFullStartMs;
    let adNumber = 0;
    let pdGlobalCounter = 0;

    for (let a = 0; a < 9; a++) {
      const adSpec = VIMSHOTTARI_CYCLE[(mdLordIdx + a) % 9];
      const adDurMs = (fullMdDays * (adSpec.years / 120)) * 86400000;
      const adEndMs = a === 8 ? Date.parse(`${mdEnd}T00:00:00Z`) : adCursorMs + adDurMs;

      const birthMs = Date.parse(`${dob}T00:00:00Z`);
      if (adEndMs > birthMs + 43200000) {
        adNumber += 1;
        const clampedAdStartIso = new Date(Math.max(adCursorMs, birthMs)).toISOString().slice(0, 10);
        const adEndIso = new Date(adEndMs).toISOString().slice(0, 10);
        const adLordIdx = VIMSHOTTARI_CYCLE.findIndex(l => l.name === adSpec.name);

        const pds: DashaPdV1[] = [];
        let pdCursorMs = adCursorMs;
        for (let p = 0; p < 9; p++) {
          const pdSpec = VIMSHOTTARI_CYCLE[(adLordIdx + p) % 9];
          const pdDurMs = adDurMs * (pdSpec.years / 120);
          const pdEndMs = p === 8 ? adEndMs : pdCursorMs + pdDurMs;
          if (pdEndMs > birthMs + 43200000) {
            pdGlobalCounter += 1;
            const pdStartIso = new Date(Math.max(pdCursorMs, birthMs)).toISOString().slice(0, 10);
            const pdEndIso = new Date(pdEndMs).toISOString().slice(0, 10);
            pds.push({
              index: pdGlobalCounter,
              mdLord: mdSpec.name,
              adLord: adSpec.name,
              pdLord: pdSpec.name,
              startDate: pdStartIso,
              endDate: pdEndIso,
              totalDays: diffDaysInclusive(pdStartIso, pdEndIso)
            });
          }
          pdCursorMs = pdEndMs;
        }

        antardashas.push({
          index: adNumber,
          mdLord: mdSpec.name,
          adLord: adSpec.name,
          startDate: clampedAdStartIso,
          endDate: adEndIso,
          totalDays: diffDaysInclusive(clampedAdStartIso, adEndIso),
          pds
        });
      }
      adCursorMs = adEndMs;
    }

    timeline.push({
      index: mOffset + 1,
      mdLord: mdSpec.name,
      startDate: mdStart,
      endDate: mdEnd,
      totalDays: diffDaysInclusive(mdStart, mdEnd),
      antardashas
    });

    cursorDate = mdEnd;
  }

  return {
    dashaBalance: {
      startingMdLord: startingLord.name,
      balanceYears: balYears,
      balanceMonths: balMonths,
      balanceDays: balDays,
      balanceFractionRemaining: remainingFrac,
      nakshatraName: moonNak,
      nakshatraLord: moonNakLord,
      pada: moonPada
    },
    dashaTimeline: timeline
  };
}

export function computeYogasJaiminiAndEnrichment(params: {
  dob: string;
  ephemeris: EphemerisSnapshotV1;
  vargas: Record<string, VargaChartV1>;
  ashtakavarga: AshtakavargaResultV1;
  shadbala: ShadbalaEntryV1[];
}) {
  const { dob, ephemeris, vargas, ashtakavarga, shadbala } = params;
  const lagnaIdx = ephemeris.lagna.signIndex;
  const moonIdx = ephemeris.planets['Moon'].signIndex;

  // Houses owned from Lagna & Moon
  const ownedLMap: Record<string, number[]> = {};
  const ownedMMap: Record<string, number[]> = {};
  for (const g of ALL_9_GRAHAS) {
    ownedLMap[g] = [];
    ownedMMap[g] = [];
  }
  for (let h = 1; h <= 12; h++) {
    const sL = ((lagnaIdx + h - 2) % 12) + 1;
    const lordL = SIGN_LORD_V1[sL];
    if (ownedLMap[lordL]) ownedLMap[lordL].push(h);

    const sM = ((moonIdx + h - 2) % 12) + 1;
    const lordM = SIGN_LORD_V1[sM];
    if (ownedMMap[lordM]) ownedMMap[lordM].push(h);
  }

  // Combustion limits (BPHS)
  const combustThresholds: Record<string, number> = {
    Moon: 12, Mars: 17, Mercury: 14, Jupiter: 11, Venus: 10, Saturn: 15
  };
  const sunLon = ephemeris.planets['Sun'].siderealLon;

  const d1Bodies: Record<string, D1BodyEnrichedV1> = {};
  const incomingAspectsMap: Record<string, string[]> = {};
  for (const g of ALL_9_GRAHAS) incomingAspectsMap[g] = [];

  for (const g of ALL_9_GRAHAS) {
    const pos = ephemeris.planets[g];
    const hLagna = ((pos.signIndex - lagnaIdx + 12) % 12) + 1;
    const hMoon = ((pos.signIndex - moonIdx + 12) % 12) + 1;

    let bhavaHouse = hLagna;
    for (const c of ephemeris.bhavaCusps) {
      if (isLonInArc(pos.siderealLon, c.sandhiStartLon, c.sandhiEndLon)) {
        bhavaHouse = c.house;
        break;
      }
    }

    const dignity = getSignDignity(g, pos.signIndex);
    const d9SignIdx = vargas['D9']?.placements[g]?.signIndex ?? pos.signIndex;
    const d9Dignity = getSignDignity(g, d9SignIdx);
    const isVargottama = pos.signIndex === d9SignIdx;

    // Combustion
    let isCombust = false;
    let combustGapStr: string | null = null;
    if (g !== 'Sun' && g !== 'Rahu' && g !== 'Ketu') {
      let sep = Math.abs(norm360(pos.siderealLon) - norm360(sunLon));
      if (sep > 180) sep = 360 - sep;
      const limit = g === 'Mercury' && pos.isRetrograde ? 12 : g === 'Venus' && pos.isRetrograde ? 8 : combustThresholds[g];
      if (sep <= limit) {
        isCombust = true;
        const d = Math.floor(sep);
        const m = Math.round((sep - d) * 60);
        combustGapStr = `${d}° ${String(m).padStart(2, '0')}'`;
      }
    }

    const conjunctWith = ALL_9_GRAHAS.filter(
      o => o !== g && ephemeris.planets[o].signIndex === pos.signIndex
    );

    const aspectTargetsL = getAspectOffsets(g).map(off => ((hLagna + off - 2) % 12) + 1);
    for (const o of ALL_9_GRAHAS) {
      if (o === g) continue;
      const ohL = ((ephemeris.planets[o].signIndex - lagnaIdx + 12) % 12) + 1;
      if (aspectTargetsL.includes(ohL)) {
        incomingAspectsMap[o].push(g);
      }
    }

    const baladiAvastha = computeBaladiAvastha(pos.degInSign, pos.signIndex % 2 === 0);
    const jagradadiAvastha =
      dignity === 'Exalted' || dignity === 'Own' || dignity === 'Moolatrikona'
        ? 'Jagrat (Awake)'
        : dignity === 'Friend' || dignity === 'Neutral'
        ? 'Swapna (Dreaming)'
        : 'Sushupti (Asleep)';

    d1Bodies[g] = {
      body: g,
      signIndex: pos.signIndex,
      signName: pos.signName,
      hLagna,
      hMoon,
      bhavaChalitHouse: bhavaHouse,
      degStr: pos.degStr,
      nakshatra: pos.nakshatra,
      pada: pos.pada,
      ownedHousesL: ownedLMap[g],
      ownedHousesM: ownedMMap[g],
      functionalNature: getFunctionalNature(g, ownedLMap[g]),
      dignity,
      d9Dignity,
      isVargottama,
      isRetrograde: pos.isRetrograde,
      isCombust,
      combustGapStr,
      hasNeechaBhanga: false,
      neechaBhangaReasons: [],
      savAtSeat: ashtakavarga.savBySign[pos.signIndex] ?? 0,
      bavAtSeat: PLANETS_7.includes(g) ? ashtakavarga.bavByPlanet[g]?.[pos.signIndex] ?? null : null,
      conjunctWith,
      aspectTargetsL,
      incomingAspectors: [],
      baladiAvastha,
      jagradadiAvastha
    };
  }

  for (const g of ALL_9_GRAHAS) {
    d1Bodies[g].incomingAspectors = incomingAspectsMap[g];
  }

  // Neecha Bhanga checks
  for (const g of PLANETS_7) {
    const b = d1Bodies[g];
    if (b.dignity !== 'Debilitated') continue;
    const reasons: string[] = [];
    const debSignLord = SIGN_LORD_V1[b.signIndex];
    const exaltLord = Object.keys(EXALT_SIGN).find(k => EXALT_SIGN[k] === b.signIndex);
    if (debSignLord && [1, 4, 7, 10].includes(d1Bodies[debSignLord].hLagna)) {
      reasons.push(`Debilitation lord ${debSignLord} in Kendra L${d1Bodies[debSignLord].hLagna}`);
    }
    if (debSignLord && [1, 4, 7, 10].includes(d1Bodies[debSignLord].hMoon)) {
      reasons.push(`Debilitation lord ${debSignLord} in Moon-Kendra M${d1Bodies[debSignLord].hMoon}`);
    }
    if (exaltLord && [1, 4, 7, 10].includes(d1Bodies[exaltLord].hLagna)) {
      reasons.push(`Exaltation lord ${exaltLord} in Kendra L${d1Bodies[exaltLord].hLagna}`);
    }
    if (b.conjunctWith.some(c => c === debSignLord || c === exaltLord)) {
      reasons.push('Conjunct cancellation lord in same sign');
    }
    if (d1Bodies[g].d9Dignity === 'Exalted' || d1Bodies[g].d9Dignity === 'Own') {
      reasons.push(`Elevated (${d1Bodies[g].d9Dignity}) in D9 Navamsa`);
    }
    if (reasons.length > 0) {
      b.hasNeechaBhanga = true;
      b.neechaBhangaReasons = reasons;
    }
  }

  // Yogas & Doshas
  const rajaYogas: Array<{ name: string; participants: string[]; condition: string }> = [];
  const generalYogas: Array<{ name: string; condition: string }> = [];
  const doshas: Array<{ name: string; status: string; reasons: string[] }> = [];

  // Dharma Karmadhipati Raja Yoga (9th & 10th lords connected)
  const l9 = SIGN_LORD_V1[((lagnaIdx + 8 - 1) % 12) + 1];
  const l10 = SIGN_LORD_V1[((lagnaIdx + 9 - 1) % 12) + 1];
  if (l9 === l10) {
    rajaYogas.push({ name: 'Yogakaraka Raja Yoga', participants: [l9], condition: `${l9} rules both L9 & L10` });
  } else {
    const b9 = d1Bodies[l9], b10 = d1Bodies[l10];
    if (b9.signIndex === b10.signIndex || b9.aspectTargetsL.includes(b10.hLagna) || b10.aspectTargetsL.includes(b9.hLagna)) {
      rajaYogas.push({ name: 'Dharma-Karmadhipati Raja Yoga', participants: [l9, l10], condition: `L9 (${l9}) & L10 (${l10}) connected in D1` });
    }
  }

  // Neecha Bhanga Raja Yoga
  for (const g of PLANETS_7) {
    if (d1Bodies[g].hasNeechaBhanga) {
      rajaYogas.push({
        name: `Neecha Bhanga Raja Yoga (${g})`,
        participants: [g],
        condition: d1Bodies[g].neechaBhangaReasons.join('; ')
      });
    }
  }

  // Panchamahapurusha & General Yogas
  for (const g of ['Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn']) {
    const b = d1Bodies[g];
    if ([1, 4, 7, 10].includes(b.hLagna) && (b.dignity === 'Exalted' || b.dignity === 'Own' || b.dignity === 'Moolatrikona')) {
      const names: Record<string, string> = {
        Mars: 'Ruchaka Yoga', Mercury: 'Bhadra Yoga', Jupiter: 'Hamsa Yoga', Venus: 'Malavya Yoga', Saturn: 'Sasha Yoga'
      };
      generalYogas.push({ name: names[g], condition: `${g} in ${b.dignity} in Kendra L${b.hLagna}` });
    }
  }

  // Gaja Kesari Yoga
  const jupMoonDiff = ((d1Bodies['Jupiter'].signIndex - d1Bodies['Moon'].signIndex + 12) % 12) + 1;
  if ([1, 4, 7, 10].includes(jupMoonDiff)) {
    generalYogas.push({ name: 'Gaja Kesari Yoga', condition: `Jupiter in Kendra (${jupMoonDiff}th) from Natal Moon` });
  }

  // Budhaditya Yoga
  if (d1Bodies['Sun'].signIndex === d1Bodies['Mercury'].signIndex) {
    generalYogas.push({
      name: 'Budhaditya Yoga',
      condition: `Sun + Mercury conjunct in L${d1Bodies['Sun'].hLagna} (${d1Bodies['Sun'].signName})`
    });
  }

  // Vipareetha Raja Yoga (6/8/12 lords in 6/8/12)
  for (const dh of [6, 8, 12]) {
    const dLord = SIGN_LORD_V1[((lagnaIdx + dh - 1) % 12) + 1];
    const seat = d1Bodies[dLord].hLagna;
    if ([6, 8, 12].includes(seat)) {
      rajaYogas.push({
        name: `Vipareetha Raja Yoga (L${dh} in L${seat})`,
        participants: [dLord],
        condition: `Dusthana lord ${dLord} (L${dh}) placed in Dusthana L${seat}`
      });
    }
  }

  // Kuja / Manglik Dosha
  const marsH = d1Bodies['Mars'].hLagna;
  const marsMoonH = d1Bodies['Mars'].hMoon;
  const manglikHouses = [1, 2, 4, 7, 8, 12];
  if (manglikHouses.includes(marsH) || manglikHouses.includes(marsMoonH)) {
    const mitigated = d1Bodies['Mars'].dignity === 'Own' || d1Bodies['Mars'].dignity === 'Exalted' || d1Bodies['Mars'].incomingAspectors.includes('Jupiter');
    doshas.push({
      name: 'Kuja (Manglik) Check',
      status: mitigated ? 'Mitigated' : 'Active',
      reasons: [
        `Mars at L${marsH} / M${marsMoonH}`,
        ...(mitigated ? ['Strength / Jupiter aspect provides mitigation'] : [])
      ]
    });
  }

  // Pitru Dosha Check
  const sunAfflicted = d1Bodies['Sun'].conjunctWith.some(c => ['Rahu', 'Ketu', 'Saturn'].includes(c)) || d1Bodies['Sun'].hLagna === 9 && d1Bodies['Sun'].dignity === 'Debilitated';
  if (sunAfflicted) {
    doshas.push({
      name: 'Pitru Karaka Affliction',
      status: 'Present',
      reasons: [`Sun conjunct ${d1Bodies['Sun'].conjunctWith.filter(c => ['Rahu', 'Ketu', 'Saturn'].includes(c)).join(', ')} in L${d1Bodies['Sun'].hLagna}`]
    });
  }

  // Jaimini 7-Karaka Scheme
  const karakaRanks = ['AK', 'AmK', 'BK', 'MK', 'PK', 'GK', 'DK'];
  const sortedByDeg = [...PLANETS_7]
    .map(p => ({ p, deg: ephemeris.planets[p].degInSign }))
    .sort((a, b) => b.deg - a.deg);

  const jaiminiKarakas = sortedByDeg.map((item, idx) => ({
    rank: karakaRanks[idx],
    planet: item.p,
    degStr: ephemeris.planets[item.p].degStr,
    hL: d1Bodies[item.p].hLagna,
    hM: d1Bodies[item.p].hMoon
  }));

  const akPlanet = jaiminiKarakas[0].planet;
  const kkSignIdx = vargas['D9']?.placements[akPlanet]?.signIndex ?? d1Bodies[akPlanet].signIndex;
  const d9LagnaIdx = vargas['D9']?.lagnaSignIndex ?? 1;
  const karakamsa = {
    signIndex: kkSignIdx,
    signName: RASHI_NAMES_V1[kkSignIdx - 1],
    hL: ((kkSignIdx - lagnaIdx + 12) % 12) + 1,
    hM: ((kkSignIdx - moonIdx + 12) % 12) + 1,
    hD9: ((kkSignIdx - d9LagnaIdx + 12) % 12) + 1
  };

  // Arudha Padas (AL, A5, A7, A10, A11, UL)
  const calcArudha = (houseNum: number, label: string) => {
    const houseSign = ((lagnaIdx + houseNum - 2) % 12) + 1;
    const lord = SIGN_LORD_V1[houseSign];
    const lordSign = d1Bodies[lord].signIndex;
    const steps = ((lordSign - houseSign + 12) % 12);
    let targetSign = ((lordSign - 1 + steps) % 12) + 1;
    // BPHS exception: if Pada falls in 1st or 7th from the house, shift by 10 signs (10th from it)
    const rel = ((targetSign - houseSign + 12) % 12) + 1;
    if (rel === 1 || rel === 7) {
      targetSign = ((targetSign - 1 + 9) % 12) + 1;
    }
    return {
      label,
      signIndex: targetSign,
      signName: RASHI_NAMES_V1[targetSign - 1],
      hL: ((targetSign - lagnaIdx + 12) % 12) + 1,
      hM: ((targetSign - moonIdx + 12) % 12) + 1
    };
  };

  const arudhas = [
    calcArudha(1, 'AL'),
    calcArudha(5, 'A5'),
    calcArudha(7, 'A7'),
    calcArudha(10, 'A10'),
    calcArudha(11, 'A11'),
    calcArudha(12, 'UL')
  ];

  // Special Lagnas (Hora Lagna, Ghatika Lagna, Bhava Lagna, Indu Lagna, Sree Lagna)
  const birthLocalHour = (() => {
    // compute from sunrise & day/night offset
    return ephemeris.sunriseLocalHour + (((ephemeris.jdUt - Math.floor(ephemeris.jdUt) + 0.5) * 24) % 24);
  })();
  void birthLocalHour;
  // Hours after sunrise using ephemeris LST difference vs Sun
  const ishtaGhatis = (() => {
    // Sun moves ~15 deg/hour from horizon -> approximate hours elapsed since sunrise cleanly from Sunrise local hour
    const sunRiseDeg = (ephemeris.sunriseLocalHour / 24) * 360;
    const currDeg = ((ephemeris.lstDeg - (ephemeris.bhavaCusps[9]?.cuspLon ?? 0) + 720) % 360);
    void sunRiseDeg;
    void currDeg;
    // Exact Ishta Ghati from Sun's hour angle relative to sunrise:
    const sunSid = ephemeris.planets['Sun'].siderealLon;
    const ascSid = ephemeris.lagna.siderealLon;
    const arcFromSun = norm360(ascSid - sunSid);
    return (arcFromSun / 6); // 1 ghati = 6 deg (~24 min)
  })();

  const sunLonAtSunrise = ephemeris.planets['Sun'].siderealLon;
  const bhavaLagnaLon = norm360(sunLonAtSunrise + ishtaGhatis * 6);
  const horaLagnaLon = norm360(sunLonAtSunrise + ishtaGhatis * 15);
  const ghatikaLagnaLon = norm360(sunLonAtSunrise + ishtaGhatis * 30);

  // Indu Lagna (Kala sums from Lagna 9th & Moon 9th)
  const INDU_KALA: Record<string, number> = { Sun: 30, Moon: 16, Mars: 6, Mercury: 8, Jupiter: 10, Venus: 12, Saturn: 1 };
  const l9Lord = SIGN_LORD_V1[((lagnaIdx + 8 - 1) % 12) + 1];
  const m9Lord = SIGN_LORD_V1[((moonIdx + 8 - 1) % 12) + 1];
  const induRem = ((INDU_KALA[l9Lord] || 10) + (INDU_KALA[m9Lord] || 10)) % 12 || 12;
  const induSignIdx = ((moonIdx + induRem - 2) % 12) + 1;

  // Sree Lagna (Moon nakshatra progress * 12 signs + Lagna)
  const moonNakSpan = 40 / 3;
  const moonElapsedFrac = (norm360(ephemeris.planets['Moon'].siderealLon) % moonNakSpan) / moonNakSpan;
  const sreeLon = norm360(ephemeris.lagna.siderealLon + moonElapsedFrac * 360);

  const mkSpecial = (label: string, lon: number) => {
    const sIdx = Math.floor(norm360(lon) / 30) + 1;
    return {
      label,
      signIndex: sIdx,
      signName: RASHI_NAMES_V1[sIdx - 1],
      degStr: formatDms(norm360(lon) % 30),
      hL: ((sIdx - lagnaIdx + 12) % 12) + 1
    };
  };

  const specialLagnas = [
    mkSpecial('Bhava Lagna (BL)', bhavaLagnaLon),
    mkSpecial('Hora Lagna (HL)', horaLagnaLon),
    mkSpecial('Ghatika Lagna (GL)', ghatikaLagnaLon),
    {
      label: 'Indu Lagna (IL)',
      signIndex: induSignIdx,
      signName: RASHI_NAMES_V1[induSignIdx - 1],
      degStr: ephemeris.planets['Moon'].degStr,
      hL: ((induSignIdx - lagnaIdx + 12) % 12) + 1
    },
    mkSpecial('Sree Lagna (SL)', sreeLon)
  ];

  // 6-Aspect Natal Promise Baseline
  const shadbalaMap = Object.fromEntries(shadbala.map(s => [s.planet, s]));
  const scoreHouses = (houses: number[], karakas: string[]) => {
    let savAvg = 0;
    let lordScore = 0;
    for (const h of houses) {
      const sIdx = ((lagnaIdx + h - 2) % 12) + 1;
      savAvg += ashtakavarga.savBySign[sIdx] ?? 28;
      const lord = SIGN_LORD_V1[sIdx];
      const sb = shadbalaMap[lord];
      lordScore += sb ? Math.min(1.4, sb.ratio) * 55 : 55;
    }
    savAvg /= houses.length;
    lordScore /= houses.length;

    let karakaScore = 0;
    for (const k of karakas) {
      const sb = shadbalaMap[k];
      const d1 = d1Bodies[k];
      let kVal = sb ? Math.min(1.4, sb.ratio) * 60 : 60;
      if (d1?.dignity === 'Exalted' || d1?.dignity === 'Own' || d1?.dignity === 'Moolatrikona') kVal += 10;
      if (d1?.isCombust) kVal -= 8;
      karakaScore += kVal;
    }
    karakaScore /= karakas.length;

    const raw = Math.round(Math.max(30, Math.min(95, savAvg * 1.15 + lordScore * 0.45 + karakaScore * 0.45 - 10)));
    const band = raw >= 75 ? 'High Promise' : raw >= 60 ? 'Moderate-High Promise' : raw >= 48 ? 'Balanced / Mixed' : 'Friction / Effort Required';
    return { score: raw, band };
  };

  const aspectDefs = [
    { id: 'career', label: 'Career & Authority', houses: [10, 6, 11, 1], vargas: ['D1', 'D9', 'D10'], karakas: ['Sun', 'Saturn', 'Mercury'] },
    { id: 'finance', label: 'Finance & Wealth', houses: [2, 11, 5, 9], vargas: ['D1', 'D2', 'D11'], karakas: ['Jupiter', 'Venus', 'Mercury'] },
    { id: 'love', label: 'Love & Marriage', houses: [7, 5, 11, 12], vargas: ['D1', 'D9', 'D7'], karakas: ['Venus', 'Jupiter', 'Moon'] },
    { id: 'family', label: 'Family, Home & Lineage', houses: [4, 2, 9, 5], vargas: ['D1', 'D4', 'D12'], karakas: ['Moon', 'Jupiter', 'Sun'] },
    { id: 'health', label: 'Health & Vitality', houses: [1, 6, 8, 12], vargas: ['D1', 'D6', 'D27', 'D30'], karakas: ['Sun', 'Moon', 'Saturn'] },
    { id: 'litigation', label: 'Litigation & Protection', houses: [6, 8, 12, 9], vargas: ['D1', 'D6', 'D8', 'D30'], karakas: ['Mars', 'Saturn', 'Jupiter'] }
  ];

  const natalPromiseAspects = aspectDefs.map(sp => {
    const res = scoreHouses(sp.houses, sp.karakas);
    const focusSummary = sp.houses
      .map(h => {
        const sIdx = ((lagnaIdx + h - 2) % 12) + 1;
        const lord = SIGN_LORD_V1[sIdx];
        const sav = ashtakavarga.savBySign[sIdx] ?? 0;
        return `L${h}(SAV ${sav}, Lord ${lord}->L${d1Bodies[lord].hLagna})`;
      })
      .join(', ');
    return {
      id: sp.id,
      label: sp.label,
      score: res.score,
      band: res.band,
      verdict: `${res.band} (${res.score}%) across ${sp.vargas.join('/')}`,
      houses: sp.houses,
      vargas: sp.vargas,
      karakas: sp.karakas,
      detail: focusSummary
    };
  });

  // Vimshottari Balance & Timeline from Moon
  const moonPos = ephemeris.planets['Moon'];
  const { dashaBalance, dashaTimeline } = computeVimshottariFromMoon(
    dob,
    moonPos.siderealLon,
    moonPos.nakshatra,
    moonPos.nakshatraLord,
    moonPos.pada
  );

  return {
    d1Bodies,
    rajaYogas,
    generalYogas,
    doshas,
    jaiminiKarakas,
    karakamsa,
    arudhas,
    specialLagnas,
    natalPromiseAspects,
    dashaBalance,
    dashaTimeline
  };
}
