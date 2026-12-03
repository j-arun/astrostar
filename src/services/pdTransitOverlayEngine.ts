import {
  calculateMultiYearMoonSpans,
  generateClientTransitTimeline,
  getGrahaTransitPosition,
  MultiYearMoonSpan,
  TransitEphemerisPayload
} from '../data/transitEphemeris';
import {
  cleanNatalPlanetName,
  cleanNatalSignName,
  NATAL_ASPECT_ORDER,
  NATAL_ASPECT_SPECS,
  NatalAspectId,
  NatalDashaPromiseEvaluation,
  NatalPlacementRow,
  PdWalkthroughItem
} from './natalDashaPromiseEngine';
import { analyzeVedicWindowEvents, VedicWindowAnalysis } from './vedicEventsEngine';

export interface PdSplitWindowSpec {
  windowIndex: 1 | 2;
  label: string;
  shortLabel: string;
  approxMonthsLabel: string;
  startDate: string;
  endDate: string;
  totalDays: number;
}

export interface PdSplitPlan {
  pdStartDate: string;
  pdOriginalEndDate: string;
  pdOriginalTotalDays: number;
  effectiveEndDate: string;
  effectiveTotalDays: number;
  wasCappedAtSixMonths: boolean;
  discardedDaysAfterSixMonths: number;
  windows: PdSplitWindowSpec[];
}

export interface PdTransitGrahaSnapshot {
  graha: string;
  startSign: string;
  startHouseL: number;
  startHouseM: number;
  endSign: string;
  endHouseL: number;
  endHouseM: number;
  signChanged: boolean;
  savAtMidSign: number;
  motionNote: string;
  isBeneficGocharaFromMoon: boolean;
  gocharaTag: string;
}

export interface PdAspectTransitOverlayScore {
  aspectId: NatalAspectId;
  label: string;
  natalScore: number;
  transitDelta: number;
  combinedScore: number;
  combinedTone: 'High' | 'Supportive' | 'Mixed' | 'Caution';
  transitDrivers: string[];
}

export interface PdWindowTransitOverlayEvaluation {
  split: PdSplitWindowSpec;
  plan: PdSplitPlan;
  ephemeris: TransitEphemerisPayload;
  vedicEvents: VedicWindowAnalysis;
  grahaSnapshots: PdTransitGrahaSnapshot[];
  doubleTransitHousesL: number[];
  chandrashtamaSpans: MultiYearMoonSpan[];
  auspiciousMoonSpans: MultiYearMoonSpan[];
  aspectOverlays: Record<NatalAspectId, PdAspectTransitOverlayScore>;
  overallNatalScore: number;
  overallCombinedScore: number;
  overallTransitDelta: number;
  overallVerdictLabel: string;
  summaryHeadline: string;
}

function diffDaysInclusiveUtc(startIso: string, endIso: string): number {
  const s = Date.parse(`${startIso.slice(0, 10)}T00:00:00Z`);
  const e = Date.parse(`${endIso.slice(0, 10)}T00:00:00Z`);
  if (isNaN(s) || isNaN(e)) return 1;
  return Math.max(1, Math.round((e - s) / 86400000) + 1);
}

function addDaysIsoUtc(startIso: string, addDays: number): string {
  const ms = Date.parse(`${startIso.slice(0, 10)}T12:00:00Z`);
  if (isNaN(ms)) return startIso;
  return new Date(ms + addDays * 86400000).toISOString().slice(0, 10);
}

function approxMonthsTag(days: number): string {
  if (days >= 76) return '3 Months';
  if (days >= 46) return '2 Months';
  if (days >= 22) return '1 Month';
  return `${days} Days`;
}

/**
 * Exact 30/60/90-day increment splitter for any Pratyantardasha (PD):
 * - Enforces hard 6-month (180-day) ceiling from pd.startDate; any days after 6 months are discarded.
 * - <= 35 days (~1m): 1 full window
 * - 36..70 days (~2m): balanced 2 windows (~1m + ~1m)
 * - 71..105 days (~3m): Window 1 = 30d (1 Month) + Window 2 = remainder (~2 Months)
 * - 106..135 days (~4m): Window 1 = 60d (2 Months) + Window 2 = remainder (~2 Months)
 * - 136..165 days (~5m): Window 1 = 90d (3 Months) + Window 2 = remainder (~2 Months)
 * - 166..180 days (6m / capped): Window 1 = 90d (3 Months) + Window 2 = 90d (3 Months)
 */
export function buildPdSplitPlan(pdStartDate: string, pdEndDate: string): PdSplitPlan {
  const cleanStart = pdStartDate.slice(0, 10);
  const cleanEnd = pdEndDate.slice(0, 10);
  const originalDays = diffDaysInclusiveUtc(cleanStart, cleanEnd);

  const MAX_PD_DAYS = 180;
  const wasCapped = originalDays > MAX_PD_DAYS;
  const effectiveDays = wasCapped ? MAX_PD_DAYS : originalDays;
  const effectiveEnd = wasCapped ? addDaysIsoUtc(cleanStart, MAX_PD_DAYS - 1) : cleanEnd;
  const discardedDays = wasCapped ? originalDays - MAX_PD_DAYS : 0;

  if (effectiveDays <= 35) {
    const mTag = approxMonthsTag(effectiveDays);
    return {
      pdStartDate: cleanStart,
      pdOriginalEndDate: cleanEnd,
      pdOriginalTotalDays: originalDays,
      effectiveEndDate: effectiveEnd,
      effectiveTotalDays: effectiveDays,
      wasCappedAtSixMonths: wasCapped,
      discardedDaysAfterSixMonths: discardedDays,
      windows: [
        {
          windowIndex: 1,
          label: `Window 1 (${mTag} · ${effectiveDays}d)`,
          shortLabel: `W1: ${effectiveDays}d (${mTag})`,
          approxMonthsLabel: mTag,
          startDate: cleanStart,
          endDate: effectiveEnd,
          totalDays: effectiveDays
        }
      ]
    };
  }

  let w1Days: number;
  if (effectiveDays <= 70) {
    w1Days = Math.ceil(effectiveDays / 2);
  } else if (effectiveDays <= 105) {
    w1Days = 30;
  } else if (effectiveDays <= 135) {
    w1Days = 60;
  } else {
    w1Days = 90;
  }

  const w1End = addDaysIsoUtc(cleanStart, w1Days - 1);
  const w2Start = addDaysIsoUtc(cleanStart, w1Days);
  const w2Days = diffDaysInclusiveUtc(w2Start, effectiveEnd);

  const w1MonthTag = approxMonthsTag(w1Days);
  const w2MonthTag = approxMonthsTag(w2Days);

  return {
    pdStartDate: cleanStart,
    pdOriginalEndDate: cleanEnd,
    pdOriginalTotalDays: originalDays,
    effectiveEndDate: effectiveEnd,
    effectiveTotalDays: effectiveDays,
    wasCappedAtSixMonths: wasCapped,
    discardedDaysAfterSixMonths: discardedDays,
    windows: [
      {
        windowIndex: 1,
        label: `Window 1 (First ${w1MonthTag} · ${w1Days}d)`,
        shortLabel: `W1: ${w1Days}d (${w1MonthTag})`,
        approxMonthsLabel: w1MonthTag,
        startDate: cleanStart,
        endDate: w1End,
        totalDays: w1Days
      },
      {
        windowIndex: 2,
        label: `Window 2 (Next ${w2MonthTag} · ${w2Days}d)`,
        shortLabel: `W2: ${w2Days}d (${w2MonthTag})`,
        approxMonthsLabel: w2MonthTag,
        startDate: w2Start,
        endDate: effectiveEnd,
        totalDays: w2Days
      }
    ]
  };
}

// Classical Gochara auspicious houses counted from Natal Moon (Janma Rashi)
const GOCHARA_FAVORABLE_FROM_MOON: Record<string, Set<number>> = {
  Sun: new Set([3, 6, 10, 11]),
  Moon: new Set([1, 3, 6, 7, 10, 11]),
  Mars: new Set([3, 6, 11]),
  Mercury: new Set([2, 4, 6, 8, 10, 11]),
  Jupiter: new Set([2, 5, 7, 9, 11]),
  Venus: new Set([1, 2, 3, 4, 5, 8, 9, 11, 12]),
  Saturn: new Set([3, 6, 11]),
  Rahu: new Set([3, 6, 11]),
  Ketu: new Set([3, 6, 11])
};

const JUPITER_SPECIAL_ASPECTS = [1, 5, 7, 9];
const SATURN_SPECIAL_ASPECTS = [1, 3, 7, 10];
const MARS_SPECIAL_ASPECTS = [1, 4, 7, 8];

function getGrahaAspectedHouses(graha: string, occupiedHouse: number): number[] {
  const offsets =
    graha === 'Jupiter'
      ? JUPITER_SPECIAL_ASPECTS
      : graha === 'Saturn'
      ? SATURN_SPECIAL_ASPECTS
      : graha === 'Mars'
      ? MARS_SPECIAL_ASPECTS
      : graha === 'Rahu' || graha === 'Ketu'
      ? [1, 5, 7, 9]
      : [1, 7];
  return offsets.map(off => ((occupiedHouse - 1 + off - 1) % 12) + 1);
}

function combinedToneForScore(score: number, aspectId: NatalAspectId): 'High' | 'Supportive' | 'Mixed' | 'Caution' {
  if (aspectId === 'litigations') {
    if (score >= 70) return 'High';
    if (score >= 54) return 'Supportive';
    if (score >= 38) return 'Mixed';
    return 'Caution';
  }
  if (score >= 75) return 'High';
  if (score >= 58) return 'Supportive';
  if (score >= 42) return 'Mixed';
  return 'Caution';
}

function clampScore(v: number): number {
  return Math.max(12, Math.min(96, Math.round(v)));
}

/**
 * Computes deterministic Gochara transit overlay for one specific 30/60/90-day split
 * inside a PD and combines it against the static natal PD 6-aspect baseline.
 */
export function evaluatePdSplitTransitOverlay(params: {
  evaluation: NatalDashaPromiseEvaluation;
  pdItem: PdWalkthroughItem;
  split: PdSplitWindowSpec;
  plan: PdSplitPlan;
  rawPlacements: NatalPlacementRow[];
}): PdWindowTransitOverlayEvaluation {
  const { evaluation, pdItem, split, plan, rawPlacements } = params;
  const lagnaIdx = evaluation.lagnaIdx;
  const moonIdx = evaluation.moonIdx;

  const ephemeris = generateClientTransitTimeline(split.startDate, split.endDate, lagnaIdx, moonIdx);
  const d1Bodies = rawPlacements
    .filter(p => !p.chart_type || p.chart_type === 'D1')
    .map(p => ({ body_name: p.body_name, rashi_name: p.rashi_name }));

  const vedicEvents = analyzeVedicWindowEvents({
    startDateStr: split.startDate,
    endDateStr: split.endDate,
    natalLagnaIdx: lagnaIdx,
    natalRashiIdx: moonIdx,
    flattenedNatalD1: d1Bodies,
    priorTailDays: 7
  });

  const moonSpans = calculateMultiYearMoonSpans(split.startDate, split.endDate, lagnaIdx, moonIdx);
  const chandrashtamaSpans = moonSpans.filter(s => s.isChandrashtama);
  const auspiciousMoonSpans = moonSpans.filter(s => [1, 5, 9, 10, 11].includes(s.houseFromMoon));

  // Midpoint date snapshot for SAV & steady slow/fast motion evaluation
  const sMs = Date.parse(`${split.startDate}T12:00:00Z`);
  const eMs = Date.parse(`${split.endDate}T12:00:00Z`);
  const midDate = new Date(Math.round((sMs + eMs) / 2));

  const grahaOrder = ['Jupiter', 'Saturn', 'Rahu', 'Ketu', 'Mars', 'Venus', 'Mercury', 'Sun', 'Moon'];
  const grahaSnapshots: PdTransitGrahaSnapshot[] = [];
  const midHouseByGraha: Record<string, { hL: number; hM: number; signIdx: number; sav: number; favM: boolean; isRetro: boolean }> = {};

  for (const graha of grahaOrder) {
    const startSnap = ephemeris.transit_snapshot_start.find(p => cleanNatalPlanetName(p.graha_name) === graha);
    const endSnap = ephemeris.transit_snapshot_end.find(p => cleanNatalPlanetName(p.graha_name) === graha);
    const midSnap = getGrahaTransitPosition(graha, midDate, lagnaIdx, moonIdx);

    const startSign = cleanNatalSignName(startSnap?.transit_rashi_name || midSnap.transit_rashi_name);
    const endSign = cleanNatalSignName(endSnap?.transit_rashi_name || midSnap.transit_rashi_name);
    const startHL = startSnap?.relative_to_natal_lagna?.house_number ?? midSnap.relative_to_natal_lagna.house_number;
    const startHM = startSnap?.relative_to_natal_rashi?.house_number ?? midSnap.relative_to_natal_rashi.house_number;
    const endHL = endSnap?.relative_to_natal_lagna?.house_number ?? midSnap.relative_to_natal_lagna.house_number;
    const endHM = endSnap?.relative_to_natal_rashi?.house_number ?? midSnap.relative_to_natal_rashi.house_number;
    const midSignIdx = midSnap.transit_rashi_index;
    const midHL = midSnap.relative_to_natal_lagna.house_number;
    const midHM = midSnap.relative_to_natal_rashi.house_number;

    const savMid = evaluation.ashtakavarga.savTotalPoints[midSignIdx] ?? 28;
    const favM = GOCHARA_FAVORABLE_FROM_MOON[graha]?.has(midHM) ?? false;
    const startRetro = startSnap?.is_retrograde ?? midSnap.is_retrograde;
    const endRetro = endSnap?.is_retrograde ?? midSnap.is_retrograde;
    const motionNote =
      startRetro !== endRetro
        ? `${startRetro ? 'Vakra->Direct' : 'Direct->Vakra'} station`
        : midSnap.motion_type === 'Vakra'
        ? 'Retrograde (Vakra)'
        : midSnap.motion_type === 'Adisara'
        ? 'Fast (Adisara)'
        : 'Direct';

    midHouseByGraha[graha] = {
      hL: midHL,
      hM: midHM,
      signIdx: midSignIdx,
      sav: savMid,
      favM,
      isRetro: midSnap.is_retrograde
    };

    grahaSnapshots.push({
      graha,
      startSign,
      startHouseL: startHL,
      startHouseM: startHM,
      endSign,
      endHouseL: endHL,
      endHouseM: endHM,
      signChanged: startSign !== endSign,
      savAtMidSign: savMid,
      motionNote,
      isBeneficGocharaFromMoon: favM,
      gocharaTag: favM ? `Gochara Good (M${midHM})` : `M${midHM} (Watch)`
    });
  }

  // Jupiter + Saturn Double Transit houses from Lagna
  const jupMid = midHouseByGraha['Jupiter'];
  const satMid = midHouseByGraha['Saturn'];
  const jupHits = jupMid ? new Set(getGrahaAspectedHouses('Jupiter', jupMid.hL)) : new Set<number>();
  const satHits = satMid ? new Set(getGrahaAspectedHouses('Saturn', satMid.hL)) : new Set<number>();
  const doubleTransitHousesL: number[] = [];
  for (let h = 1; h <= 12; h++) {
    if (jupHits.has(h) && satHits.has(h)) doubleTransitHousesL.push(h);
  }

  // Track where active MD / AD / PD lords sit in transit right now
  const mdClean = evaluation.selectedMd.cleanMdLord;
  const adClean = evaluation.selectedAd.cleanAdLord;
  const pdClean = pdItem.pdSummary.planet;

  const mdTr = midHouseByGraha[mdClean];
  const adTr = midHouseByGraha[adClean];
  const pdTr = midHouseByGraha[pdClean];

  // Aspect-wise deterministic transit modifier calculation
  const aspectOverlays = {} as Record<NatalAspectId, PdAspectTransitOverlayScore>;

  const hasTransitParivartana = vedicEvents.parivartanaYogas.length > 0;
  const hasDebilitation = vedicEvents.debilitationEvents.some(d => d.neechaBhangaStatus === 'DEBILITATION (NEECHA)');
  const hasNeechaBhanga = vedicEvents.debilitationEvents.some(d => d.neechaBhangaStatus !== 'DEBILITATION (NEECHA)');

  for (const aspectId of NATAL_ASPECT_ORDER) {
    const natalEval = pdItem.aspectEvaluations[aspectId];
    const spec = NATAL_ASPECT_SPECS[aspectId];
    let delta = 0;
    const drivers: string[] = [];

    // 1. Double Transit on target houses for this aspect
    const dtMatch = doubleTransitHousesL.filter(h => spec.houses.includes(h));
    if (dtMatch.length > 0) {
      delta += aspectId === 'litigations' ? -5 : 7;
      drivers.push(`Double Transit (Jup+Sat) activates L${dtMatch.join('/L')}`);
    }

    // 2. Jupiter transit support + SAV points
    if (jupMid) {
      if (spec.primaryHouses.includes(jupMid.hL) || jupHits.has(spec.primaryHouses[0])) {
        const boost = aspectId === 'litigations' ? -4 : 6;
        delta += boost;
        drivers.push(`Jupiter (L${jupMid.hL}/M${jupMid.hM}, SAV ${jupMid.sav}) supports focus houses`);
      } else if (jupMid.favM) {
        delta += aspectId === 'litigations' ? -2 : 4;
        drivers.push(`Jupiter Gochara favorable in M${jupMid.hM}`);
      } else if ([6, 8, 12].includes(jupMid.hL)) {
        delta += aspectId === 'litigations' ? 4 : -4;
        drivers.push(`Jupiter in dusthana L${jupMid.hL} requires measured pacing`);
      }
    }

    // 3. Saturn transit pressure or structure
    if (satMid) {
      if (aspectId === 'career' && [10, 11, 3, 6].includes(satMid.hL)) {
        delta += 5;
        drivers.push(`Saturn L${satMid.hL} builds disciplined career endurance`);
      } else if ([8, 12, 6].includes(satMid.hL) || [1, 4, 8, 12].includes(satMid.hM)) {
        delta += aspectId === 'litigations' ? 4 : -6;
        drivers.push(`Saturn transit L${satMid.hL}/M${satMid.hM} adds heavy karma/delay`);
      } else if (satMid.favM) {
        delta += 4;
        drivers.push(`Saturn Gochara auspicious in M${satMid.hM}`);
      }
    }

    // 4. Nodal axis (Rahu / Ketu) volatility vs upachaya gain
    const rahuMid = midHouseByGraha['Rahu'];
    if (rahuMid) {
      if (aspectId === 'career' || aspectId === 'finance') {
        if ([3, 6, 10, 11].includes(rahuMid.hL)) {
          delta += 4;
          drivers.push(`Rahu in Upachaya L${rahuMid.hL} drives ambition/gains`);
        } else if ([8, 12].includes(rahuMid.hL)) {
          delta -= 5;
          drivers.push(`Rahu in L${rahuMid.hL} creates hidden disruption`);
        }
      } else if (aspectId === 'love' || aspectId === 'family') {
        if ([4, 7, 8].includes(rahuMid.hL)) {
          delta -= 5;
          drivers.push(`Rahu transit L${rahuMid.hL} injects domestic/relationship restlessness`);
        }
      } else if (aspectId === 'health' || aspectId === 'litigations') {
        if ([1, 6, 8, 12].includes(rahuMid.hL)) {
          delta += aspectId === 'litigations' ? 5 : -6;
          drivers.push(`Rahu transit L${rahuMid.hL} flags inflammation/dispute sensitivity`);
        }
      }
    }

    // 5. PD Lord in Transit during this split (crucial 30/60/90d differentiator!)
    if (pdTr) {
      if (pdTr.favM || [1, 2, 4, 5, 7, 9, 10, 11].includes(pdTr.hL)) {
        delta += pdTr.sav >= 28 ? 5 : 3;
        drivers.push(`PD Lord ${pdClean} transits L${pdTr.hL}/M${pdTr.hM} (SAV ${pdTr.sav})${pdTr.isRetro ? ' [Vakra]' : ''}`);
      } else {
        delta += aspectId === 'litigations' ? 4 : -5;
        drivers.push(`PD Lord ${pdClean} transits testing L${pdTr.hL}/M${pdTr.hM} (SAV ${pdTr.sav})`);
      }
    }

    // 6. Fast planet & aspect-specific shifts across Split 1 vs Split 2
    const venusMid = midHouseByGraha['Venus'];
    const marsMid = midHouseByGraha['Mars'];
    const mercMid = midHouseByGraha['Mercury'];
    if ((aspectId === 'love' || aspectId === 'family' || aspectId === 'finance') && venusMid) {
      if (venusMid.favM && !venusMid.isRetro) {
        delta += 4;
        drivers.push(`Venus M${venusMid.hM} adds harmony/liquidity`);
      } else if (venusMid.isRetro || [6, 8, 12].includes(venusMid.hL)) {
        delta -= 3;
        drivers.push(`Venus in L${venusMid.hL}${venusMid.isRetro ? ' (Vakra)' : ''} tempers sweetness`);
      }
    }
    if ((aspectId === 'career' || aspectId === 'litigations' || aspectId === 'health') && marsMid) {
      if ([3, 6, 10, 11].includes(marsMid.hL) && aspectId === 'career') {
        delta += 4;
        drivers.push(`Mars L${marsMid.hL} energizes execution`);
      } else if ([6, 8, 12, 1, 7].includes(marsMid.hL) && (aspectId === 'health' || aspectId === 'litigations')) {
        delta += aspectId === 'litigations' ? 5 : -4;
        drivers.push(`Mars L${marsMid.hL} raises heat/conflict edge`);
      }
    }
    if ((aspectId === 'career' || aspectId === 'finance') && mercMid?.isRetro) {
      delta -= 2;
      drivers.push(`Mercury Vakra cautions contracts & re-checks`);
    }

    // 7. Major Special Events (Parivartana / Neecha Bhanga / Boundary Ingresses)
    if (hasTransitParivartana && aspectId !== 'litigations') {
      delta += 3;
      drivers.push('Transit Parivartana exchange strengthens mutual delivery');
    }
    if (hasNeechaBhanga && aspectId !== 'litigations') {
      delta += 2;
    } else if (hasDebilitation && aspectId !== 'litigations') {
      delta -= 3;
    }

    // Cap delta to realistic overlay range [-18, +18] so natal promise remains anchor
    const boundedDelta = Math.max(-18, Math.min(18, Math.round(delta)));
    const combinedScore = clampScore(natalEval.score + boundedDelta);

    if (drivers.length === 0) {
      drivers.push(
        `MD(${mdClean} L${mdTr?.hL ?? '-'}) / AD(${adClean} L${adTr?.hL ?? '-'}) / PD(${pdClean} L${pdTr?.hL ?? '-'}) steady transit carrier`
      );
    }

    aspectOverlays[aspectId] = {
      aspectId,
      label: natalEval.label,
      natalScore: natalEval.score,
      transitDelta: combinedScore - natalEval.score,
      combinedScore,
      combinedTone: combinedToneForScore(combinedScore, aspectId),
      transitDrivers: drivers.slice(0, 4)
    };
  }

  // Overall split index weighting growth aspects vs friction
  const avgConstructive = Math.round(
    (aspectOverlays.career.combinedScore +
      aspectOverlays.finance.combinedScore +
      aspectOverlays.love.combinedScore +
      aspectOverlays.family.combinedScore +
      aspectOverlays.health.combinedScore) /
      5
  );
  const overallCombinedScore = clampScore(
    avgConstructive - Math.max(0, Math.round((aspectOverlays.litigations.combinedScore - 50) * 0.25))
  );
  const overallTransitDelta = overallCombinedScore - pdItem.overallScore;

  const overallVerdictLabel =
    overallCombinedScore >= 74
      ? 'Strong Natal + Transit Alignment'
      : overallCombinedScore >= 60
      ? 'Constructive Delivery Window'
      : overallCombinedScore >= 46
      ? 'Mixed Signals — Selective Timing'
      : 'High Friction / Defensive Pacing';

  const summaryHeadline = `${split.label} (${split.startDate}..${split.endDate}): Combined ${overallCombinedScore}% vs Natal ${pdItem.overallScore}% (${overallTransitDelta >= 0 ? `+${overallTransitDelta}` : overallTransitDelta}%). PD Lord ${pdClean} in L${pdTr?.hL ?? '-'}/M${pdTr?.hM ?? '-'}; Jupiter L${jupMid?.hL ?? '-'}/M${jupMid?.hM ?? '-'}; Saturn L${satMid?.hL ?? '-'}/M${satMid?.hM ?? '-'}${doubleTransitHousesL.length ? `; Double Transit on L${doubleTransitHousesL.join(', L')}` : ''}.`;

  return {
    split,
    plan,
    ephemeris,
    vedicEvents,
    grahaSnapshots,
    doubleTransitHousesL,
    chandrashtamaSpans,
    auspiciousMoonSpans,
    aspectOverlays,
    overallNatalScore: pdItem.overallScore,
    overallCombinedScore,
    overallTransitDelta,
    overallVerdictLabel,
    summaryHeadline
  };
}
