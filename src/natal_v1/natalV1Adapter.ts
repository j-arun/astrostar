import {
  DashaMdV1,
  KpEphemerisSnapshotV1,
  NatalV1PrivateLinkRecord,
  SodhyaPindaEntryV1
} from './types';
import { computeKpEphemerisSnapshotFromBirth, RASHI_NAMES_V1, RASHI_SHORT_EN } from './ephemerisEngine';
import { runNatalV1LocalCpuPipeline } from './natalV1Pipeline';
import {
  listNatalV1PrivateLinks,
  readNatalV1DumpFile,
  readPrivateLinkRegistry,
  sanitizeProfileCode
} from './storageStore';
import type {
  ShadbalaEntry,
  VargaChartDef,
  YogaDoshaData
} from '../data/vargaAndStrengthData';
import type { OriginalSourceDomain } from '../services/llm/types';

const BODY_DISPLAY_MAP: Record<string, string> = {
  Lagna: 'Lagna',
  Mandi: 'Mandi (Gulika)',
  Sun: 'Sun (Surya)',
  Moon: 'Moon (Chandra)',
  Mars: 'Mars (Sevvai)',
  Mercury: 'Mercury (Budha)',
  Jupiter: 'Jupiter (Guru)',
  Venus: 'Venus (Sukra)',
  Saturn: 'Saturn (Sani)',
  Rahu: 'Rahu',
  Ketu: 'Ketu'
};

export interface NatalV1EnrichmentPayload {
  vargas: Record<string, VargaChartDef>;
  vargaOrder: string[];
  shadbala: ShadbalaEntry[];
  ashtakavarga: {
    savTotalPoints: Record<number, number>;
    savTotalSum: number;
    bavByPlanet: Record<string, Record<number, number>>;
    lagnaBav: Record<number, number>;
    sodhyaPindas: SodhyaPindaEntryV1[];
    allHousesOverview: Array<{
      signIndex: number;
      houseNumber: number;
      signName: string;
      points: number;
      status: string;
    }>;
  };
  yogasAndDoshas: YogaDoshaData;
  kpSnapshot?: KpEphemerisSnapshotV1;
}

export interface NatalV1AdaptedPersonBundle {
  profile: {
    person_id: string;
    person_name: string;
    age: number | null;
    date_of_birth: string;
    place_of_birth: string;
    is_pii_stripped: true;
    redact_birth_boundary: boolean;
    birth_lagna: string;
    birth_rashi: string;
    birth_star: string;
    birth_star_pada: number;
    starting_dasha_lord: string;
    dasha_balance_years: number;
    dasha_balance_months: number;
    dasha_balance_days: number;
    dasha_balance_text: string;
  };
  placements: Array<{
    person_id: string;
    chart_type: 'D1' | 'D9';
    body_name: string;
    rashi_name: string;
    house_number: number;
    nakshatra_name?: string;
    pada?: number;
    degree_sputa?: string;
    is_retrograde: boolean;
  }>;
  dashaRecords: [string, string, string, string, string][];
  enrichment: NatalV1EnrichmentPayload;
  dumpText: string;
}

/**
 * Legacy test/sample IDs removed per user request (keeping only 001ME + NV1-* generated IDs).
 */
export function isLegacyRemovedPersonId(personId?: string | null): boolean {
  const clean = String(personId || '').trim().toUpperCase();
  if (!clean) return false;
  return clean === '002KUMAR' || clean === '401BAB' || clean.startsWith('0034');
}

export function isNatalV1Code(personId?: string | null): boolean {
  return /^NV1-[A-Z0-9_-]+$/i.test(String(personId || '').trim());
}

function inferDomainsForText(text: string, participants: string[] = []): OriginalSourceDomain[] {
  const hay = `${text} ${participants.join(' ')}`.toLowerCase();
  const domains = new Set<OriginalSourceDomain>();

  if (/(career|karma|authority|d10|l10|sun|mercury|saturn|raja|dhana|dharma|karmadhipati)/.test(hay)) {
    domains.add('career');
  }
  if (/(wealth|finance|dhana|labha|money|prosperity|d2|l2|l11|jupiter|venus|lakshmi)/.test(hay)) {
    domains.add('finance');
  }
  if (/(love|marriage|spouse|kalatra|kuja|manglik|d9|l7|venus|partnership)/.test(hay)) {
    domains.add('love');
  }
  if (/(family|home|mother|father|pitru|matru|bandhu|lineage|d4|d12|l4|moon)/.test(hay)) {
    domains.add('family');
  }
  if (/(health|vitality|roga|ayush|kemadruma|vipareetha|dusthana|l6|l8|l12|saturn|mars)/.test(hay)) {
    domains.add('health');
  }
  if (/(litigation|dispute|enemy|debt|court|shatru|vipareetha|mars|rahu|l6)/.test(hay)) {
    domains.add('litigation');
  }

  if (domains.size === 0) {
    domains.add('career');
    domains.add('finance');
  }
  return Array.from(domains);
}

function toDisplayLord(lord: string): string {
  return BODY_DISPLAY_MAP[lord] || lord;
}

function formatDashaTuples(timeline: DashaMdV1[]): [string, string, string, string, string][] {
  const out: [string, string, string, string, string][] = [];
  for (const md of timeline) {
    const mdName = toDisplayLord(md.mdLord);
    for (const ad of md.antardashas) {
      const adName = toDisplayLord(ad.adLord);
      for (const pd of ad.pds) {
        out.push([mdName, adName, toDisplayLord(pd.pdLord), pd.startDate, pd.endDate]);
      }
    }
  }
  return out;
}

function mapPrivateLinkToListSummary(link: NatalV1PrivateLinkRecord) {
  return {
    person_id: link.profileCode,
    // Strictly NEVER expose referenceLabel, dob, tob, place, lat/lon, or age
    person_name: `${link.profileCode} (Natal v1 · PII-Free)`,
    age: null,
    date_of_birth: '',
    place_of_birth: '',
    is_pii_stripped: true as const,
    redact_birth_boundary: link.redactBirthBoundary !== false,
    birth_lagna: link.birthLagnaSign,
    birth_rashi: link.birthRashiSign,
    birth_star: link.birthStar,
    birth_star_pada: link.birthStarPada,
    starting_dasha_lord: toDisplayLord(link.startingMdLord),
    dasha_balance_years: 0,
    dasha_balance_months: 0,
    dasha_balance_days: 0,
    dasha_balance_text: `Ayanamsa: ${String(link.ayanamsa || 'lahiri').toUpperCase()} (${String(link.nodeMode || 'mean').toUpperCase()})`
  };
}

export function listAdaptedNatalV1Profiles(rootDir: string) {
  const links = listNatalV1PrivateLinks(rootDir);
  return links.map(mapPrivateLinkToListSummary);
}

export function loadNatalV1AdaptedPerson(
  rootDir: string,
  rawCode: string
): NatalV1AdaptedPersonBundle | null {
  let code = '';
  try {
    code = sanitizeProfileCode(rawCode);
  } catch {
    return null;
  }

  const reg = readPrivateLinkRegistry(rootDir);
  const link = reg[code];
  if (!link) return null;

  const computed = runNatalV1LocalCpuPipeline(
    {
      dob: link.dob,
      tob: link.tob,
      place: link.place,
      lat: link.lat,
      lon: link.lon,
      timezoneOffsetMin: link.utcOffsetMin,
      ianaTimezone: link.ianaTimezone,
      ayanamsa: link.ayanamsa,
      nodeMode: link.nodeMode,
      referenceLabel: link.referenceLabel === code ? '' : link.referenceLabel,
      redactBirthBoundary: link.redactBirthBoundary
    },
    code
  );

  const chart = computed.chart;
  const eph = chart.ephemeris;
  const lagnaIdx = eph.lagna.signIndex;
  const moonIdx = eph.planets['Moon'].signIndex;

  const dumpText = readNatalV1DumpFile(rootDir, code) || computed.dumpText;

  // 1. Build strictly PII-free profile
  const profile: NatalV1AdaptedPersonBundle['profile'] = {
    person_id: code,
    person_name: `${code} (Natal v1 · PII-Free)`,
    age: null,
    date_of_birth: '',
    place_of_birth: '',
    is_pii_stripped: true,
    redact_birth_boundary: link.redactBirthBoundary !== false,
    birth_lagna: RASHI_NAMES_V1[lagnaIdx - 1] || eph.lagna.signName,
    birth_rashi: RASHI_NAMES_V1[moonIdx - 1] || eph.planets['Moon'].signName,
    birth_star: eph.planets['Moon'].nakshatra,
    birth_star_pada: eph.planets['Moon'].pada,
    starting_dasha_lord: toDisplayLord(chart.dashaBalance.startingMdLord),
    dasha_balance_years: chart.dashaBalance.balanceYears,
    dasha_balance_months: chart.dashaBalance.balanceMonths,
    dasha_balance_days: chart.dashaBalance.balanceDays,
    dasha_balance_text: `${chart.dashaBalance.balanceYears}y ${chart.dashaBalance.balanceMonths}m ${chart.dashaBalance.balanceDays}d (Remaining at birth)`
  };

  // 2. Build D1 + D9 placements matching stored_persons.json conventions
  const placements: NatalV1AdaptedPersonBundle['placements'] = [];
  const orderedBodies = [
    'Lagna',
    'Sun',
    'Moon',
    'Mars',
    'Mercury',
    'Jupiter',
    'Venus',
    'Saturn',
    'Rahu',
    'Ketu',
    'Mandi'
  ];

  for (const body of orderedBodies) {
    const pos =
      body === 'Lagna'
        ? eph.lagna
        : body === 'Mandi'
        ? eph.mandi
        : eph.planets[body];
    if (!pos) continue;

    const houseNum = ((pos.signIndex - lagnaIdx + 12) % 12) + 1;
    placements.push({
      person_id: code,
      chart_type: 'D1',
      body_name: BODY_DISPLAY_MAP[body] || body,
      rashi_name: RASHI_NAMES_V1[pos.signIndex - 1] || pos.signName,
      house_number: houseNum,
      nakshatra_name: pos.nakshatra,
      pada: pos.pada,
      degree_sputa: pos.degShortStr,
      is_retrograde: pos.isRetrograde
    });
  }

  const d9 = chart.vargas['D9'];
  if (d9) {
    placements.push({
      person_id: code,
      chart_type: 'D9',
      body_name: 'Lagna',
      rashi_name: RASHI_NAMES_V1[d9.lagnaSignIndex - 1] || d9.lagnaSign,
      house_number: 1,
      is_retrograde: false
    });
    for (const body of orderedBodies) {
      if (body === 'Lagna') continue;
      const pl = d9.placements[body];
      if (!pl) continue;
      const d1Pos = body === 'Mandi' ? eph.mandi : eph.planets[body];
      placements.push({
        person_id: code,
        chart_type: 'D9',
        body_name: BODY_DISPLAY_MAP[body] || body,
        rashi_name: RASHI_NAMES_V1[pl.signIndex - 1] || pl.signName,
        house_number: pl.houseFromVargaLagna,
        degree_sputa: pl.vargaDegStr,
        is_retrograde: Boolean(d1Pos?.isRetrograde)
      });
    }
  }

  // 3. Flatten MD -> AD -> PD tuples for /api/horoscope/query, /api/transit/dump, & NatalDashaPromiseView
  const dashaRecords = formatDashaTuples(chart.dashaTimeline);

  // 4. Transform NatalV1ComputedChart enrichments into VargaChartDef / ShadbalaEntry / Ashtakavarga / YogaDoshaData
  const vargas: Record<string, VargaChartDef> = {};
  for (const vCode of chart.vargaOrder) {
    const vc = chart.vargas[vCode];
    if (!vc) continue;
    vargas[vCode] = {
      code: vc.code,
      name: vc.name,
      lagnaSign: RASHI_SHORT_EN[vc.lagnaSignIndex - 1] || vc.lagnaSign,
      lagnaDeg: vc.lagnaDegStr,
      houses: vc.houses.map(h => ({
        house: h.house,
        sign: RASHI_SHORT_EN[h.signIndex - 1] || h.signName,
        planets: h.bodies.map(b => `${b.body} ${b.degStr}${b.isRetrograde ? ' (R)' : ''}`)
      }))
    };
  }

  const shadbala: ShadbalaEntry[] = chart.shadbala.map(s => ({
    planet: s.planet,
    ratio: s.ratio,
    total: s.total,
    required: s.required,
    percent: s.percent,
    status: s.status,
    sthana: s.sthana,
    dig: s.dig,
    kaala: s.kaala,
    cheshta: s.cheshta,
    naisargika: s.naisargika,
    drik: s.drik,
    harsha: s.harsha,
    ishtaPhala: s.ishtaPhala,
    kashtaPhala: s.kashtaPhala,
    shadvargaAmsa: s.shadvargaAmsa,
    shadvargaVimsopaka: s.shadvargaVimsopaka,
    dashavargaAmsa: s.dashavargaAmsa,
    dashavargaVimsopaka: s.dashavargaVimsopaka,
    shodashavargaAmsa: s.shodashavargaAmsa,
    shodashavargaVimsopaka: s.shodashavargaVimsopaka,
    shodashavargaCharts: []
  }));

  const allHousesOverview = Array.from({ length: 12 }, (_, i) => {
    const hNum = i + 1;
    const sIdx = ((lagnaIdx + hNum - 2) % 12) + 1;
    const pts = chart.ashtakavarga.savBySign[sIdx] ?? 28;
    return {
      signIndex: sIdx,
      houseNumber: hNum,
      signName: RASHI_NAMES_V1[sIdx - 1] || RASHI_SHORT_EN[sIdx - 1],
      points: pts,
      status: pts >= 28 ? 'Strong (>=28)' : pts >= 25 ? 'Neutral (25-27)' : 'Friction (<25)'
    };
  });

  const yogasAndDoshas: YogaDoshaData = {
    rajaYogas: chart.rajaYogas.map(ry => ({
      name: ry.name,
      participants: ry.participants,
      condition: ry.condition,
      domains: inferDomainsForText(`${ry.name} ${ry.condition}`, ry.participants)
    })),
    generalYogas: chart.generalYogas.map(gy => ({
      name: gy.name,
      condition: gy.condition,
      domains: inferDomainsForText(`${gy.name} ${gy.condition}`)
    })),
    doshas: chart.doshas.map(d => ({
      name: d.name,
      status: d.status,
      reasons: d.reasons,
      domains: inferDomainsForText(`${d.name} ${d.reasons.join(' ')}`)
    }))
  };

  // 5. Compute PII-free KP Snapshot (KP New Ayanamsa + Placidus Cusps 1..12) from link coordinates
  const kpSnapshot: KpEphemerisSnapshotV1 = computeKpEphemerisSnapshotFromBirth({
    dob: link.dob,
    tob: link.tob,
    location: computed.resolvedPlace,
    nodeMode: link.nodeMode || 'mean'
  });

  return {
    profile,
    placements,
    dashaRecords,
    enrichment: {
      vargas,
      vargaOrder: chart.vargaOrder,
      shadbala,
      ashtakavarga: {
        savTotalPoints: chart.ashtakavarga.savBySign,
        savTotalSum: chart.ashtakavarga.savTotal,
        bavByPlanet: chart.ashtakavarga.bavByPlanet,
        lagnaBav: chart.ashtakavarga.lagnaBavBySign,
        sodhyaPindas: chart.ashtakavarga.sodhyaPindas,
        allHousesOverview
      },
      yogasAndDoshas,
      kpSnapshot
    },
    dumpText
  };
}
