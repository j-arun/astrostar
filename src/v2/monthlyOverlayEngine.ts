import { getVimshottariDashaForDate } from '../data/dashaCalculator';
import {
  findGrahaNatalStarHitsInMonth,
  findMoonAssociationsInWindow,
  findSameStarTrioWindows,
  getGrahaTransitPosition,
  getNakshatraLordByName,
  RASHI_LIST_META,
  toCanonicalNakshatraName,
  type GrahaStarHitWindow,
  type MoonAssociationWindow,
  type SameStarTrioWindow
} from '../data/transitEphemeris';
import {
  cleanNatalPlanetName,
  cleanNatalSignName,
  type NatalPersonProfileInput,
  type NatalPlacementRow
} from '../services/natalDashaPromiseEngine';
import {
  resolveNatalReferenceSigns,
  TRANSIT_REPORT_GRAHAS,
  VEDIC_BHAVA_NAMES
} from '../services/pdTransitHouseReport';

export type OverlayRole = 'MD' | 'AD' | 'PD';

export interface MonthlyDashaSpan {
  role: OverlayRole;
  lord: string;
  natalSignIndex: number | null;
  natalSignName: string | null;
  houseFromLagna: number | null;
  houseFromMoon: number | null;
  startDay: number;
  endDay: number;
  days: number;
  fullStartDate?: string;
  fullEndDate?: string;
}

export interface MonthlyOverlayCardItem {
  id: string;
  role: OverlayRole;
  graha: string;
  lord: string;
  natalSignIndex: number;
  natalSignName: string;
  houseFromLagna: number;
  houseFromMoon: number;
  houseFromLagnaName: string;
  houseFromMoonName: string;
  startDay: number;
  endDay: number;
  days: number;
  isFullMonth: boolean;
  hasRetrograde: boolean;
  natalNakshatra?: string;
  natalPada?: number;
  natalNakshatraLord?: string;
  starHits: GrahaStarHitWindow[];
  padaHits: GrahaStarHitWindow[];
  moonAssociations: MoonAssociationWindow[];
  trioHits: SameStarTrioWindow[];
}

export interface MonthlyOverlayBundle {
  year: number;
  month: number;
  daysInMonth: number;
  lagnaSignIndex: number;
  lagnaSignName: string;
  moonSignIndex: number;
  moonSignName: string;
  planetSignIndices: Record<string, number>;
  mdSpans: MonthlyDashaSpan[];
  adSpans: MonthlyDashaSpan[];
  pdSpans: MonthlyDashaSpan[];
  mdOverlays: MonthlyOverlayCardItem[];
  adOverlays: MonthlyOverlayCardItem[];
  pdOverlays: MonthlyOverlayCardItem[];
}

const GRAHA_SORT_ORDER: Record<string, number> = {
  Saturn: 0,
  Jupiter: 1,
  Rahu: 2,
  Ketu: 3,
  Mars: 4,
  Sun: 5,
  Venus: 6,
  Mercury: 7
};

function shortSignName(signIndex: number): string {
  return cleanNatalSignName(RASHI_LIST_META[signIndex - 1]?.eng || '') || `Sign ${signIndex}`;
}

/**
 * Pure deterministic monthly Dasha + MD/AD/PD overlay calculator (zero LLM calls).
 * Walks every day of the selected month so mid-month AD/PD transitions and short
 * planet overlays are all captured cleanly.
 */
export function computeMonthlyOverlaysBundle(params: {
  year: number;
  month: number; // 0..11
  profile?: NatalPersonProfileInput;
  placements?: NatalPlacementRow[];
  dashaRecords?: any[];
}): MonthlyOverlayBundle {
  const { year, month, profile, placements, dashaRecords } = params;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const refs = resolveNatalReferenceSigns(profile, placements);

  // Map clean natal planet name -> { nakshatra, pada, starLord }
  const natalStarByPlanet: Record<string, { nakshatra: string; pada?: number; starLord: string }> = {};
  for (const p of placements || []) {
    const bodyName = cleanNatalPlanetName((p as any).body_name || '');
    const rawStar = String((p as any).nakshatra_name || (p as any).star_name || '').trim();
    if (!bodyName || !rawStar) continue;
    const canonical = toCanonicalNakshatraName(rawStar);
    const padaNum = Number((p as any).pada);
    natalStarByPlanet[bodyName] = {
      nakshatra: canonical,
      pada: padaNum >= 1 && padaNum <= 4 ? padaNum : undefined,
      starLord: getNakshatraLordByName(canonical)
    };
  }

  const mdSpans: MonthlyDashaSpan[] = [];
  const adSpans: MonthlyDashaSpan[] = [];
  const pdSpans: MonthlyDashaSpan[] = [];

  const pushDashaSpan = (
    list: MonthlyDashaSpan[],
    role: OverlayRole,
    rawLord: string,
    day: number,
    fullStartDate?: string,
    fullEndDate?: string
  ) => {
    const lord = cleanNatalPlanetName(rawLord) || rawLord;
    const prev = list[list.length - 1];
    if (prev && prev.lord === lord && prev.endDay === day - 1) {
      prev.endDay = day;
      prev.days += 1;
      return;
    }
    const natalSignIndex = refs.planetSignIndices[lord] ?? null;
    list.push({
      role,
      lord,
      natalSignIndex,
      natalSignName: natalSignIndex ? shortSignName(natalSignIndex) : null,
      houseFromLagna: natalSignIndex ? ((natalSignIndex - refs.lagnaSignIndex + 12) % 12) + 1 : null,
      houseFromMoon: natalSignIndex ? ((natalSignIndex - refs.moonSignIndex + 12) % 12) + 1 : null,
      startDay: day,
      endDay: day,
      days: 1,
      fullStartDate,
      fullEndDate
    });
  };

  const overlayBuckets: Record<OverlayRole, MonthlyOverlayCardItem[]> = {
    MD: [],
    AD: [],
    PD: []
  };

  const recordOverlayHit = (
    role: OverlayRole,
    graha: string,
    lord: string,
    natalSignIndex: number,
    day: number,
    isRetrograde: boolean
  ) => {
    const list = overlayBuckets[role];
    const match = list.find(
      item =>
        item.graha === graha &&
        item.lord === lord &&
        item.natalSignIndex === natalSignIndex &&
        item.endDay === day - 1
    );
    if (match) {
      match.endDay = day;
      match.days += 1;
      if (isRetrograde) match.hasRetrograde = true;
      match.isFullMonth = match.days === daysInMonth;
      return;
    }

    const houseFromLagna = ((natalSignIndex - refs.lagnaSignIndex + 12) % 12) + 1;
    const houseFromMoon = ((natalSignIndex - refs.moonSignIndex + 12) % 12) + 1;
    const natalStar = natalStarByPlanet[lord];
    list.push({
      id: `${role}-${graha}-${lord}-${natalSignIndex}-${day}`,
      role,
      graha,
      lord,
      natalSignIndex,
      natalSignName: shortSignName(natalSignIndex),
      houseFromLagna,
      houseFromMoon,
      houseFromLagnaName: VEDIC_BHAVA_NAMES[houseFromLagna]?.short || `H${houseFromLagna}`,
      houseFromMoonName: VEDIC_BHAVA_NAMES[houseFromMoon]?.short || `M${houseFromMoon}`,
      startDay: day,
      endDay: day,
      days: 1,
      isFullMonth: daysInMonth === 1,
      hasRetrograde: isRetrograde,
      natalNakshatra: natalStar?.nakshatra,
      natalPada: natalStar?.pada,
      natalNakshatraLord: natalStar?.starLord,
      starHits: [],
      padaHits: [],
      moonAssociations: [],
      trioHits: []
    });
  };

  for (let d = 1; d <= daysInMonth; d++) {
    const dt = new Date(Date.UTC(year, month, d, 12, 0, 0));
    const iso = dt.toISOString().slice(0, 10);
    const hierarchy = getVimshottariDashaForDate(iso, dashaRecords, profile);

    const mdLord = cleanNatalPlanetName(hierarchy.mahadasha) || hierarchy.mahadasha;
    const adLord = cleanNatalPlanetName(hierarchy.antardasha) || hierarchy.antardasha;
    const pdLord = cleanNatalPlanetName(hierarchy.pratyantardasha) || hierarchy.pratyantardasha;

    pushDashaSpan(mdSpans, 'MD', mdLord, d, hierarchy.mdStartDate, hierarchy.mdEndDate);
    pushDashaSpan(adSpans, 'AD', adLord, d, hierarchy.adStartDate, hierarchy.adEndDate);
    pushDashaSpan(pdSpans, 'PD', pdLord, d, hierarchy.startDate, hierarchy.endDate);

    const mdSign = refs.planetSignIndices[mdLord] ?? null;
    const adSign = refs.planetSignIndices[adLord] ?? null;
    const pdSign = refs.planetSignIndices[pdLord] ?? null;

    for (const graha of TRANSIT_REPORT_GRAHAS) {
      const pos = getGrahaTransitPosition(graha, dt, refs.lagnaSignIndex, refs.moonSignIndex);
      const tSign = pos.transit_rashi_index;
      if (mdSign !== null && tSign === mdSign) {
        recordOverlayHit('MD', graha, mdLord, mdSign, d, !!pos.is_retrograde);
      }
      if (adSign !== null && tSign === adSign) {
        recordOverlayHit('AD', graha, adLord, adSign, d, !!pos.is_retrograde);
      }
      if (pdSign !== null && tSign === pdSign) {
        recordOverlayHit('PD', graha, pdLord, pdSign, d, !!pos.is_retrograde);
      }
    }
  }

  // Compute exact natal Nakshatra & Pada hit windows (cached per graha + lord pair)
  const hitCache = new Map<string, { nakshatraHits: GrahaStarHitWindow[]; padaHits: GrahaStarHitWindow[] }>();
  const attachStarHits = (list: MonthlyOverlayCardItem[]) => {
    for (const item of list) {
      if (!item.natalNakshatra) continue;
      const cacheKey = `${item.graha}|${item.natalNakshatra}|${item.natalPada ?? ''}`;
      let cached = hitCache.get(cacheKey);
      if (!cached) {
        cached = findGrahaNatalStarHitsInMonth(item.graha, year, month, item.natalNakshatra, item.natalPada);
        hitCache.set(cacheKey, cached);
      }
      item.starHits = cached.nakshatraHits;
      item.padaHits = cached.padaHits;

      // Compute Moon conjunction / 7th-aspect associations & same-star Trio windows overlapping the star crossing window(s)
      const moonAssoc: MoonAssociationWindow[] = [];
      const trioWins: SameStarTrioWindow[] = [];
      for (const hit of cached.nakshatraHits) {
        const segs = findMoonAssociationsInWindow(
          hit.startUtcMs,
          hit.endUtcMs,
          item.natalSignIndex,
          cached.padaHits
        );
        for (const s of segs) moonAssoc.push(s);

        const trios = findSameStarTrioWindows(
          hit.startUtcMs,
          hit.endUtcMs,
          item.natalNakshatra
        );
        for (const tw of trios) trioWins.push(tw);
      }
      item.moonAssociations = moonAssoc;
      item.trioHits = trioWins;
    }
  };

  attachStarHits(overlayBuckets.MD);
  attachStarHits(overlayBuckets.AD);
  attachStarHits(overlayBuckets.PD);

  const sortOverlays = (list: MonthlyOverlayCardItem[]) =>
    list.sort((a, b) => {
      const orderDiff = (GRAHA_SORT_ORDER[a.graha] ?? 99) - (GRAHA_SORT_ORDER[b.graha] ?? 99);
      if (orderDiff !== 0) return orderDiff;
      return a.startDay - b.startDay;
    });

  return {
    year,
    month,
    daysInMonth,
    lagnaSignIndex: refs.lagnaSignIndex,
    lagnaSignName: refs.lagnaSignName,
    moonSignIndex: refs.moonSignIndex,
    moonSignName: refs.moonSignName,
    planetSignIndices: refs.planetSignIndices,
    mdSpans,
    adSpans,
    pdSpans,
    mdOverlays: sortOverlays(overlayBuckets.MD),
    adOverlays: sortOverlays(overlayBuckets.AD),
    pdOverlays: sortOverlays(overlayBuckets.PD)
  };
}
