import { calculateGrahaDrishti } from '../components/MonthlyTransitView';
import {
  getGrahaTransitPosition,
  getNakshatraLordByName,
  RASHI_LIST_META,
  toCanonicalNakshatraName
} from '../data/transitEphemeris';
import {
  cleanNatalPlanetName,
  evaluateNatalDashaPromise,
  NatalAspectId,
  NatalDashaPromiseEvaluation,
  NatalMdOption,
  NatalPersonProfileInput,
  NatalPlacementRow,
  scorePlanetGeneralStrength,
  SIGN_LORD_EN
} from '../services/natalDashaPromiseEngine';
import type { DashaIntervalItem } from '../data/apiService';
import { getFullVimshottariTimeline } from '../data/dashaCalculator';
import { runNatalDashaAISynthesis } from '../services/natalDashaPromptBuilder';
import type { OverlayPredictionProvider } from './overlaySpeakerService';

export type TrafficLight = 'green' | 'yellow' | 'red';

export const NON_MOON_TRANSIT_GRAHAS = [
  'Jupiter',
  'Saturn',
  'Rahu',
  'Ketu',
  'Mars',
  'Sun',
  'Venus',
  'Mercury'
] as const;

export type NonMoonGraha = (typeof NON_MOON_TRANSIT_GRAHAS)[number];

const NATURAL_BENEFICS = new Set(['Jupiter', 'Venus', 'Mercury']);
const NATURAL_MALEFICS = new Set(['Saturn', 'Mars', 'Rahu', 'Ketu', 'Sun']);

const EXALT_SIGN: Record<string, number> = {
  Sun: 1, Mars: 10, Mercury: 6, Jupiter: 4, Venus: 12, Saturn: 7
};
const DEBIL_SIGN: Record<string, number> = {
  Sun: 7, Mars: 4, Mercury: 12, Jupiter: 10, Venus: 6, Saturn: 1
};
const OWN_SIGNS: Record<string, number[]> = {
  Sun: [5],
  Mars: [1, 8],
  Mercury: [3, 6],
  Jupiter: [9, 12],
  Venus: [2, 7],
  Saturn: [10, 11],
  Rahu: [11],
  Ketu: [8]
};

export interface TrafficLightMeta {
  id: TrafficLight;
  label: string;
  shortLabel: string;
  meaning: string;
  badgeCls: string;
  dotCls: string;
  borderCls: string;
  glowCls: string;
}

export const TRAFFIC_LIGHT_META: Record<TrafficLight, TrafficLightMeta> = {
  green: {
    id: 'green',
    label: 'Green · Happy Period',
    shortLabel: 'GREEN',
    meaning: 'Supportive, flowing & favorable conditions',
    badgeCls: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50',
    dotCls: 'bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.9)]',
    borderCls: 'border-emerald-400/50',
    glowCls: 'shadow-[0_0_26px_rgba(16,185,129,0.22)]'
  },
  yellow: {
    id: 'yellow',
    label: 'Yellow · In-Between',
    shortLabel: 'YELLOW',
    meaning: 'Mixed signals — steady effort & selective moves',
    badgeCls: 'bg-amber-400/20 text-amber-100 border-amber-300/50',
    dotCls: 'bg-amber-300 shadow-[0_0_10px_rgba(252,211,77,0.9)]',
    borderCls: 'border-amber-300/50',
    glowCls: 'shadow-[0_0_26px_rgba(251,191,36,0.2)]'
  },
  red: {
    id: 'red',
    label: 'Red · Very Careful',
    shortLabel: 'RED',
    meaning: 'Heightened friction — patience & protection needed',
    badgeCls: 'bg-rose-500/22 text-rose-100 border-rose-400/55',
    dotCls: 'bg-rose-400 shadow-[0_0_10px_rgba(251,113,133,0.9)]',
    borderCls: 'border-rose-400/55',
    glowCls: 'shadow-[0_0_26px_rgba(244,63,94,0.24)]'
  }
};

export function scoreToTrafficLight(score: number): TrafficLight {
  if (score >= 68) return 'green';
  if (score >= 45) return 'yellow';
  return 'red';
}

export interface ComboThemeVerdict {
  dasaLight: TrafficLight;
  transitLight: TrafficLight;
  code: string; // e.g. "GREEN + GREEN"
  headline: string;
  summary: string;
  toneCls: string;
}

export const COMBO_THEMES: Record<`${TrafficLight}_${TrafficLight}`, Omit<ComboThemeVerdict, 'dasaLight' | 'transitLight' | 'code'>> = {
  green_green: {
    headline: 'Reaping Period — Transit Aligns With Dasa Promise',
    summary:
      'Both your Dasa-Bhukti promise and transits are green. Expect real-world traction, supportive openings, and tangible rewards from aligned effort.',
    toneCls: 'from-emerald-500/30 via-[#1f3b5c]/90 to-emerald-500/25 border-emerald-300/65 text-emerald-100'
  },
  green_yellow: {
    headline: 'Steady Progress — Good Promise With Moderate Pacing',
    summary:
      'Your Dasa promise stays positive while transits move at an average pace. Results arrive steadily with disciplined timing around Nakshatra-Pada shifts.',
    toneCls: 'from-emerald-500/22 via-[#23325b]/90 to-amber-400/22 border-emerald-300/45 text-emerald-50'
  },
  green_red: {
    headline: 'Protected Test — Strong Promise Faces Transit Friction',
    summary:
      'The underlying Dasa promise is strong, but transits create temporary drag or delays. Stay patient and protect commitments—the promise survives the squeeze.',
    toneCls: 'from-emerald-500/18 via-[#262a56]/90 to-rose-500/26 border-amber-300/50 text-amber-50'
  },
  yellow_green: {
    headline: 'Upward Lift — Helpful Transits Boost a Mixed Dasa',
    summary:
      'Even though Dasa promise is in-between, supportive transits push doors open. Use this lift strategically to lock in practical gains.',
    toneCls: 'from-amber-400/22 via-[#1f385c]/90 to-emerald-500/25 border-emerald-300/50 text-emerald-50'
  },
  yellow_yellow: {
    headline: 'Balanced / In-Between — Results Match Consistent Effort',
    summary:
      'Both Dasa promise and transits sit in the middle zone. Avoid extremes, keep routines crisp, and ride the favorable Nakshatra-Pada spans inside this period.',
    toneCls: 'from-amber-400/24 via-[#253159]/90 to-amber-400/18 border-amber-300/55 text-amber-100'
  },
  yellow_red: {
    headline: 'Cautious Stretch — Mixed Promise Meets Heavy Transit Drag',
    summary:
      'With an average Dasa promise under testing transits, avoid over-extending. Simplify decisions, verify details, and keep reserves intact.',
    toneCls: 'from-amber-400/20 via-[#2a274d]/90 to-rose-500/28 border-rose-300/50 text-rose-100'
  },
  red_green: {
    headline: 'Relief in a Difficult Period — Strong Transits Soften the Blow',
    summary:
      'Even though the Dasa-Bhukti promise is challenging, green transits bring real relief, breathing room, and timely help when you need it most.',
    toneCls: 'from-rose-500/24 via-[#203659]/90 to-emerald-500/28 border-sky-300/60 text-sky-50'
  },
  red_yellow: {
    headline: 'Partial Cushion — Careful Dasa With Mixed Transit Support',
    summary:
      'A demanding Dasa period receives occasional relief from mixed transits. Stay alert, keep expectations realistic, and use calm pockets to stabilize.',
    toneCls: 'from-rose-500/24 via-[#282850]/90 to-amber-400/22 border-amber-300/45 text-amber-100'
  },
  red_red: {
    headline: 'Very Careful Period — Both Dasa & Transit Signal High Pressure',
    summary:
      'Both the Dasa-Bhukti promise and transits align on the cautious side. Prioritize safety, patience, health, and steady defense over risky leaps.',
    toneCls: 'from-rose-600/32 via-[#2b1f44]/95 to-rose-500/28 border-rose-400/75 text-rose-100'
  }
};

export function getComboThemeVerdict(
  dasaLight: TrafficLight,
  transitLight: TrafficLight
): ComboThemeVerdict {
  const entry = COMBO_THEMES[`${dasaLight}_${transitLight}`];
  return {
    dasaLight,
    transitLight,
    code: `${dasaLight.toUpperCase()} + ${transitLight.toUpperCase()}`,
    ...entry
  };
}

export interface DasaPromiseAssessment {
  score: number;
  light: TrafficLight;
  mdScore: number;
  adScore: number;
  sambandhaBonus: number;
  chartBaselineAvg: number;
  headline: string;
  keyReasons: string[];
  aspectScores: Array<{
    id: NatalAspectId;
    label: string;
    score: number;
    light: TrafficLight;
    tone: string;
    verdict: string;
  }>;
}

export function computeDasaPromiseAssessment(
  evaluation: NatalDashaPromiseEvaluation
): DasaPromiseAssessment {
  const mdScore = scorePlanetGeneralStrength(evaluation.mdSummary);
  const adScore = scorePlanetGeneralStrength(evaluation.adSummary);

  const samb = evaluation.mdAdSambandha;
  let sambandhaBonus = 0;
  if (samb.patternTone === 'Harmonious') sambandhaBonus += 8;
  else if (samb.patternTone === 'Action-Kendra') sambandhaBonus += 4;
  else if (samb.patternTone === 'Growth-Upachaya') sambandhaBonus += 2;
  else if (samb.patternTone === 'Friction-2/12') sambandhaBonus -= 6;
  else if (samb.patternTone === 'Testing-6/8') sambandhaBonus -= 11;

  if (samb.friendshipLabel === 'Mutual Friend') sambandhaBonus += 5;
  else if (samb.friendshipLabel === 'One-Sided Friend') sambandhaBonus += 2;
  else if (samb.friendshipLabel === 'Tense / Enemy') sambandhaBonus -= 5;

  const coreAspects: NatalAspectId[] = ['career', 'finance', 'love', 'family', 'health', 'litigations'];
  const aspectScores = coreAspects.map(id => {
    const adAsp = evaluation.adAspects[id];
    const mdAsp = evaluation.mdAspects[id];
    const combined = Math.round(adAsp.score * 0.6 + mdAsp.score * 0.4);
    return {
      id,
      label: adAsp.label,
      score: combined,
      light: scoreToTrafficLight(combined),
      tone: adAsp.tone,
      verdict: adAsp.verdict
    };
  });

  const nonLit = aspectScores.filter(a => a.id !== 'litigations');
  const chartBaselineAvg = Math.round(
    nonLit.reduce((sum, a) => sum + a.score, 0) / Math.max(1, nonLit.length)
  );

  const rawScore = mdScore * 0.34 + adScore * 0.42 + chartBaselineAvg * 0.24 + sambandhaBonus;
  const score = Math.max(12, Math.min(96, Math.round(rawScore)));
  const light = scoreToTrafficLight(score);

  const keyReasons: string[] = [
    `MD ${evaluation.mdSummary.planet} (${evaluation.mdSummary.dignity}, H${evaluation.mdSummary.hLagna}, D9 ${evaluation.mdSummary.d9Dignity}) scores ${mdScore}/100.`,
    `AD ${evaluation.adSummary.planet} (${evaluation.adSummary.dignity}, H${evaluation.adSummary.hLagna}, D9 ${evaluation.adSummary.d9Dignity}) scores ${adScore}/100.`,
    `MD–AD Sambandha: ${samb.patternLabel} (${samb.friendshipLabel}, ${samb.houseDistanceD1} houses apart${sambandhaBonus >= 0 ? `, +${sambandhaBonus}` : `, ${sambandhaBonus}`}).`
  ];
  if (evaluation.mdSummary.isVargottama || evaluation.adSummary.isVargottama) {
    const vList = [
      evaluation.mdSummary.isVargottama ? evaluation.mdSummary.planet : '',
      evaluation.adSummary.isVargottama ? evaluation.adSummary.planet : ''
    ].filter(Boolean);
    keyReasons.push(`Vargottama strength on ${vList.join(' & ')} locks promise solidly.`);
  }
  if (evaluation.mdSummary.isCombust || evaluation.adSummary.isCombust) {
    const cList = [
      evaluation.mdSummary.isCombust ? evaluation.mdSummary.planet : '',
      evaluation.adSummary.isCombust ? evaluation.adSummary.planet : ''
    ].filter(Boolean);
    keyReasons.push(`Combustion caution on ${cList.join(' & ')} can mute easy delivery.`);
  }

  const headline =
    light === 'green'
      ? `Supportive & happy Dasa-Bhukti (${evaluation.mdSummary.planet}–${evaluation.adSummary.planet})`
      : light === 'yellow'
      ? `In-between / mixed Dasa-Bhukti (${evaluation.mdSummary.planet}–${evaluation.adSummary.planet})`
      : `Careful / demanding Dasa-Bhukti (${evaluation.mdSummary.planet}–${evaluation.adSummary.planet})`;

  return {
    score,
    light,
    mdScore,
    adScore,
    sambandhaBonus,
    chartBaselineAvg,
    headline,
    keyReasons,
    aspectScores
  };
}

export interface NakshatraPadaShiftSpan {
  graha: NonMoonGraha;
  signName: string;
  houseFromLagna: number;
  nakshatra: string;
  nakshatraLord: string;
  pada: number;
  startDate: string;
  endDate: string;
  isRetrograde: boolean;
  matchesNatalLord?: string; // e.g. "Natal MD Venus P2"
}

export interface NakshatraPadaExchangeEvent {
  kind: 'transit_transit' | 'transit_natal';
  planetA: string;
  planetAStar: string;
  planetAPada: number;
  planetB: string;
  planetBStar: string;
  planetBPada: number;
  samePada: boolean;
  startDate: string;
  endDate: string;
  tone: TrafficLight;
  summary: string;
}

export interface GrahaTransitCapabilityRow {
  graha: NonMoonGraha;
  signsVisited: string[];
  housesVisited: number[];
  dominantDignity: 'Exalted' | 'Own' | 'Friendly' | 'Neutral' | 'Debilitated';
  hasRetrograde: boolean;
  mdSeatRelations: string[]; // e.g. ["Conj", "5th Drishti"]
  adSeatRelations: string[];
  natalStarHits: string[]; // e.g. ["MD Venus (Bharani P2)"]
  padaShiftCount: number;
  scoreDelta: number;
  verdict: TrafficLight;
  note: string;
}

export interface TransitCapabilityAssessment {
  score: number;
  light: TrafficLight;
  startDate: string;
  endDate: string;
  sampleCount: number;
  excludesMoon: true;
  headline: string;
  grahaRows: GrahaTransitCapabilityRow[];
  padaExchanges: NakshatraPadaExchangeEvent[];
  keyPadaShifts: NakshatraPadaShiftSpan[];
  supportHighlights: string[];
  frictionHighlights: string[];
  combo: ComboThemeVerdict;
}

function shortSign(idx: number): string {
  return (RASHI_LIST_META[idx - 1]?.eng || `Sign ${idx}`).split(' ')[0];
}

function getTransitDignity(graha: NonMoonGraha, signIdx: number): GrahaTransitCapabilityRow['dominantDignity'] {
  if (EXALT_SIGN[graha] === signIdx) return 'Exalted';
  if (OWN_SIGNS[graha]?.includes(signIdx)) return 'Own';
  if (DEBIL_SIGN[graha] === signIdx) return 'Debilitated';
  const lord = SIGN_LORD_EN[signIdx];
  const friends: Record<string, string[]> = {
    Sun: ['Moon', 'Mars', 'Jupiter'],
    Mars: ['Sun', 'Moon', 'Jupiter'],
    Mercury: ['Sun', 'Venus'],
    Jupiter: ['Sun', 'Moon', 'Mars'],
    Venus: ['Mercury', 'Saturn'],
    Saturn: ['Mercury', 'Venus'],
    Rahu: ['Mercury', 'Venus', 'Saturn'],
    Ketu: ['Mars', 'Jupiter']
  };
  if (friends[graha]?.includes(lord)) return 'Friendly';
  return 'Neutral';
}

function formatIso(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/**
 * Computes complete Moon-free Transit Capability across the selected Dasa-Bhukti (MD-AD)
 * period, tracking all 8 non-Moon grahas, their Nakshatra-Pada moves, exact hits on
 * MD/AD/natal stars & padas, and mutual Nakshatra-Pada exchanges.
 */
export function computeDasaBhuktiTransitCapability(params: {
  evaluation: NatalDashaPromiseEvaluation;
  dasaPromise: DasaPromiseAssessment;
}): TransitCapabilityAssessment {
  const { evaluation, dasaPromise } = params;
  const startMs = Date.parse(evaluation.selectedAd.startDate + 'T12:00:00Z');
  const endMs = Date.parse(evaluation.selectedAd.endDate + 'T12:00:00Z');
  const safeStart = Number.isFinite(startMs) ? startMs : Date.now();
  const safeEnd = Number.isFinite(endMs) && endMs > safeStart ? endMs : safeStart + 90 * 86400000;

  const totalDays = Math.max(1, Math.round((safeEnd - safeStart) / 86400000));
  const targetSamples = Math.min(54, Math.max(16, Math.round(totalDays / 10)));
  const stepMs = (safeEnd - safeStart) / targetSamples;

  const sampleDates: Array<{ ms: number; iso: string }> = [];
  for (let i = 0; i <= targetSamples; i++) {
    const ms = i === targetSamples ? safeEnd : safeStart + stepMs * i;
    sampleDates.push({ ms, iso: formatIso(ms) });
  }

  const lagnaIdx = evaluation.lagnaIdx;
  const moonIdx = evaluation.moonIdx; // Only required as signature param for getGrahaTransitPosition; never weighted
  const mdPlanet = evaluation.mdSummary.planet;
  const adPlanet = evaluation.adSummary.planet;
  const mdSignIdx = evaluation.mdSummary.signIdx;
  const adSignIdx = evaluation.adSummary.signIdx;

  // Map non-Moon natal planets for Nakshatra/Pada crossings and exchanges
  const natalTargets = Object.values(evaluation.planetsD1)
    .filter(p => p.planet !== 'Moon' && p.planet !== 'Lagna')
    .map(p => ({
      planet: p.planet,
      signIdx: p.signIdx,
      nakshatra: toCanonicalNakshatraName(p.nakshatra),
      nakshatraLord: getNakshatraLordByName(toCanonicalNakshatraName(p.nakshatra)),
      pada: p.pada || 1,
      roleTag:
        p.planet === mdPlanet
          ? `MD ${p.planet}`
          : p.planet === adPlanet
          ? `AD ${p.planet}`
          : `Natal ${p.planet}`
    }));

  // Per-graha accumulators
  const signSets: Record<string, Set<string>> = {};
  const houseSets: Record<string, Set<number>> = {};
  const dignityScores: Record<string, number[]> = {};
  const retroFlags: Record<string, boolean> = {};
  const mdRelSets: Record<string, Set<string>> = {};
  const adRelSets: Record<string, Set<string>> = {};
  const starHitSets: Record<string, Set<string>> = {};
  const padaSpans: Record<string, NakshatraPadaShiftSpan[]> = {};
  const lastPadaKey: Record<string, string> = {};

  for (const g of NON_MOON_TRANSIT_GRAHAS) {
    signSets[g] = new Set();
    houseSets[g] = new Set();
    dignityScores[g] = [];
    retroFlags[g] = false;
    mdRelSets[g] = new Set();
    adRelSets[g] = new Set();
    starHitSets[g] = new Set();
    padaSpans[g] = [];
    lastPadaKey[g] = '';
  }

  // Track active exchanges across samples (deduplicated & merged by date range)
  const exchangeMap = new Map<string, NakshatraPadaExchangeEvent>();

  for (const sample of sampleDates) {
    const dt = new Date(sample.ms);
    const snap: Record<
      string,
      {
        signIdx: number;
        signName: string;
        houseL: number;
        nak: string;
        nakLord: string;
        pada: number;
        retro: boolean;
      }
    > = {};

    for (const g of NON_MOON_TRANSIT_GRAHAS) {
      const pos = getGrahaTransitPosition(g, dt, lagnaIdx, moonIdx);
      const nak = toCanonicalNakshatraName(pos.graha_pada_chara.nakshatra_name);
      const nakLord = cleanNatalPlanetName(pos.graha_pada_chara.nakshatra_lord || getNakshatraLordByName(nak));
      const pada = pos.graha_pada_chara.pada || 1;
      const signName = shortSign(pos.transit_rashi_index);
      const houseL = pos.relative_to_natal_lagna.house_number;
      const retro = Boolean(pos.is_retrograde && g !== 'Rahu' && g !== 'Ketu');

      snap[g] = { signIdx: pos.transit_rashi_index, signName, houseL, nak, nakLord, pada, retro };
      signSets[g].add(signName);
      houseSets[g].add(houseL);
      if (retro) retroFlags[g] = true;

      const dig = getTransitDignity(g, pos.transit_rashi_index);
      dignityScores[g].push(
        dig === 'Exalted' ? 2 : dig === 'Own' ? 1.5 : dig === 'Friendly' ? 0.7 : dig === 'Debilitated' ? -1.8 : 0
      );

      // MD/AD natal seat conjunction or Drishti
      const drishti = calculateGrahaDrishti(pos.transit_rashi_index, g);
      if (pos.transit_rashi_index === mdSignIdx) mdRelSets[g].add('Conj');
      else {
        const hit = drishti.find(d => d.targetSignIndex === mdSignIdx);
        if (hit) mdRelSets[g].add(hit.aspectType.replace(/aspect/i, '').trim());
      }

      if (pos.transit_rashi_index === adSignIdx) adRelSets[g].add('Conj');
      else {
        const hit = drishti.find(d => d.targetSignIndex === adSignIdx);
        if (hit) adRelSets[g].add(hit.aspectType.replace(/aspect/i, '').trim());
      }

      // Check matching natal star / exact pada
      const matchingTargets = natalTargets.filter(t => t.nakshatra.toLowerCase() === nak.toLowerCase());
      let matchedLabel: string | undefined;
      for (const nt of matchingTargets) {
        const exactPada = nt.pada === pada;
        const lbl = `${nt.roleTag} (${nt.nakshatra}${exactPada ? ` Exact P${pada}` : ` P${pada}`})`;
        starHitSets[g].add(lbl);
        if (exactPada || nt.planet === mdPlanet || nt.planet === adPlanet) {
          matchedLabel = lbl;
        }
      }

      // Record Nakshatra-Pada transition span
      const pKey = `${signName}|${nak}|${pada}|${retro}`;
      if (lastPadaKey[g] !== pKey) {
        lastPadaKey[g] = pKey;
        padaSpans[g].push({
          graha: g,
          signName,
          houseFromLagna: houseL,
          nakshatra: nak,
          nakshatraLord: nakLord,
          pada,
          startDate: sample.iso,
          endDate: sample.iso,
          isRetrograde: retro,
          matchesNatalLord: matchedLabel
        });
      } else if (padaSpans[g].length > 0) {
        padaSpans[g][padaSpans[g].length - 1].endDate = sample.iso;
      }

      // Check Transit <-> Natal Mutual Nakshatra Exchange (non-Moon)
      for (const nt of natalTargets) {
        if (nt.planet === g) continue;
        if (
          nakLord.toLowerCase() === nt.planet.toLowerCase() &&
          nt.nakshatraLord.toLowerCase() === g.toLowerCase()
        ) {
          const samePada = pada === nt.pada;
          const pairKey = `TN|${g}|${nt.planet}|${nak}|${pada}|${nt.pada}`;
          const existing = exchangeMap.get(pairKey);
          if (existing) {
            existing.endDate = sample.iso;
          } else {
            const involvesDasha =
              g === mdPlanet || g === adPlanet || nt.planet === mdPlanet || nt.planet === adPlanet;
            const tone: TrafficLight =
              NATURAL_BENEFICS.has(g) && NATURAL_BENEFICS.has(nt.planet)
                ? 'green'
                : NATURAL_MALEFICS.has(g) && NATURAL_MALEFICS.has(nt.planet)
                ? 'red'
                : 'yellow';
            exchangeMap.set(pairKey, {
              kind: 'transit_natal',
              planetA: `T-${g}`,
              planetAStar: nak,
              planetAPada: pada,
              planetB: nt.roleTag,
              planetBStar: nt.nakshatra,
              planetBPada: nt.pada,
              samePada,
              startDate: sample.iso,
              endDate: sample.iso,
              tone,
              summary: samePada
                ? `Exact Pada exchange between T-${g} (${nak} P${pada}) and ${nt.roleTag} (${nt.nakshatra} P${nt.pada})${involvesDasha ? ' — activates Dasa-Bhukti directly' : ''}.`
                : `Mutual star exchange between T-${g} (${nak} P${pada}) and ${nt.roleTag} (${nt.nakshatra} P${nt.pada}).`
            });
          }
        }
      }
    }

    // Check Transit <-> Transit Mutual Nakshatra Exchange (non-Moon)
    for (let i = 0; i < NON_MOON_TRANSIT_GRAHAS.length; i++) {
      for (let j = i + 1; j < NON_MOON_TRANSIT_GRAHAS.length; j++) {
        const gA = NON_MOON_TRANSIT_GRAHAS[i];
        const gB = NON_MOON_TRANSIT_GRAHAS[j];
        const sA = snap[gA];
        const sB = snap[gB];
        if (!sA || !sB) continue;
        if (
          sA.nakLord.toLowerCase() === gB.toLowerCase() &&
          sB.nakLord.toLowerCase() === gA.toLowerCase()
        ) {
          const samePada = sA.pada === sB.pada;
          const pairKey = `TT|${gA}|${gB}|${sA.nak}|${sB.nak}|${sA.pada}|${sB.pada}`;
          const existing = exchangeMap.get(pairKey);
          if (existing) {
            existing.endDate = sample.iso;
          } else {
            const tone: TrafficLight =
              NATURAL_BENEFICS.has(gA) && NATURAL_BENEFICS.has(gB)
                ? 'green'
                : NATURAL_MALEFICS.has(gA) && NATURAL_MALEFICS.has(gB)
                ? 'red'
                : 'yellow';
            exchangeMap.set(pairKey, {
              kind: 'transit_transit',
              planetA: `T-${gA}`,
              planetAStar: sA.nak,
              planetAPada: sA.pada,
              planetB: `T-${gB}`,
              planetBStar: sB.nak,
              planetBPada: sB.pada,
              samePada,
              startDate: sample.iso,
              endDate: sample.iso,
              tone,
              summary: samePada
                ? `Exact Pada Parivartana: T-${gA} (${sA.nak} P${sA.pada}) ⇄ T-${gB} (${sB.nak} P${sB.pada}) lock together.`
                : `Mutual star exchange: T-${gA} (${sA.nak} P${sA.pada}) ⇄ T-${gB} (${sB.nak} P${sB.pada}) trade results.`
            });
          }
        }
      }
    }
  }

  // Score each of the 8 non-Moon grahas & aggregate Transit Capability Score
  const WEIGHTS: Record<NonMoonGraha, number> = {
    Jupiter: 2.2,
    Saturn: 2.0,
    Rahu: 1.5,
    Ketu: 1.4,
    Mars: 1.1,
    Sun: 0.9,
    Venus: 1.0,
    Mercury: 0.9
  };

  let weightedDeltaSum = 0;
  const grahaRows: GrahaTransitCapabilityRow[] = [];
  const supportHighlights: string[] = [];
  const frictionHighlights: string[] = [];

  for (const g of NON_MOON_TRANSIT_GRAHAS) {
    const avgDig =
      dignityScores[g].reduce((sum, v) => sum + v, 0) / Math.max(1, dignityScores[g].length);
    const dominantDignity: GrahaTransitCapabilityRow['dominantDignity'] =
      avgDig >= 1.5
        ? 'Exalted'
        : avgDig >= 1.0
        ? 'Own'
        : avgDig >= 0.4
        ? 'Friendly'
        : avgDig <= -1.0
        ? 'Debilitated'
        : 'Neutral';

    const housesVisited = Array.from(houseSets[g]).sort((a, b) => a - b);
    const signsVisited = Array.from(signSets[g]);
    const mdRels = Array.from(mdRelSets[g]);
    const adRels = Array.from(adRelSets[g]);
    const starHits = Array.from(starHitSets[g]);

    let gDelta = avgDig * 4;
    const isBenefic = NATURAL_BENEFICS.has(g);

    // House favorability from Lagna (Moon strictly excluded!)
    const goodHouses = isBenefic ? new Set([1, 2, 4, 5, 7, 9, 10, 11]) : new Set([3, 6, 10, 11]);
    const toughHouses = isBenefic ? new Set([6, 8, 12]) : new Set([1, 4, 8, 12]);
    const goodRatio = housesVisited.filter(h => goodHouses.has(h)).length / Math.max(1, housesVisited.length);
    const toughRatio = housesVisited.filter(h => toughHouses.has(h)).length / Math.max(1, housesVisited.length);
    gDelta += (goodRatio - toughRatio) * 7;

    // Influence onto MD / AD natal seats
    if (mdRels.length > 0 || adRels.length > 0) {
      if (g === 'Jupiter' || g === 'Venus') {
        gDelta += 6.5;
        supportHighlights.push(
          `T-${g} supports ${[
            mdRels.length > 0 ? `MD ${mdPlanet} (${mdRels.join('/')})` : '',
            adRels.length > 0 ? `AD ${adPlanet} (${adRels.join('/')})` : ''
          ]
            .filter(Boolean)
            .join(' & ')}.`
        );
      } else if (g === 'Saturn' || g === 'Rahu' || g === 'Ketu' || g === 'Mars') {
        gDelta -= g === 'Saturn' || g === 'Rahu' ? 5.5 : 3.5;
        frictionHighlights.push(
          `T-${g} puts pressure on ${[
            mdRels.length > 0 ? `MD ${mdPlanet} (${mdRels.join('/')})` : '',
            adRels.length > 0 ? `AD ${adPlanet} (${adRels.join('/')})` : ''
          ]
            .filter(Boolean)
            .join(' & ')}.`
        );
      }
    }

    if (dominantDignity === 'Exalted' || dominantDignity === 'Own') {
      if (isBenefic) {
        supportHighlights.push(`T-${g} runs strong (${dominantDignity}) in ${signsVisited.join(' → ')}.`);
      }
    } else if (dominantDignity === 'Debilitated') {
      frictionHighlights.push(`T-${g} moves through debilitation (${signsVisited.join(' → ')}).`);
    }

    if (retroFlags[g] && (g === 'Saturn' || g === 'Jupiter' || g === 'Mars')) {
      gDelta += isBenefic ? -1.5 : -2;
    }

    const roundedDelta = Math.round(gDelta * 10) / 10;
    weightedDeltaSum += roundedDelta * WEIGHTS[g];

    const verdict: TrafficLight = roundedDelta >= 3 ? 'green' : roundedDelta <= -2.5 ? 'red' : 'yellow';
    const noteParts: string[] = [];
    if (mdRels.length > 0) noteParts.push(`MD ${mdPlanet}: ${mdRels.join(', ')}`);
    if (adRels.length > 0) noteParts.push(`AD ${adPlanet}: ${adRels.join(', ')}`);
    if (starHits.length > 0) noteParts.push(`★ ${starHits[0]}`);
    if (noteParts.length === 0) {
      noteParts.push(
        `${isBenefic ? 'Benefic' : 'Malefic'} transit through H${housesVisited.join(', H')} (${dominantDignity})`
      );
    }

    grahaRows.push({
      graha: g,
      signsVisited,
      housesVisited,
      dominantDignity,
      hasRetrograde: retroFlags[g],
      mdSeatRelations: mdRels,
      adSeatRelations: adRels,
      natalStarHits: starHits,
      padaShiftCount: padaSpans[g].length,
      scoreDelta: roundedDelta,
      verdict,
      note: noteParts.join(' · ')
    });
  }

  // Factor Nakshatra-Pada exchanges into score (modest, meaningful tilt)
  const padaExchanges = Array.from(exchangeMap.values()).sort((a, b) => {
    if (a.samePada !== b.samePada) return a.samePada ? -1 : 1;
    return a.startDate.localeCompare(b.startDate);
  });
  let exchangeBonus = 0;
  for (const ex of padaExchanges) {
    if (ex.tone === 'green') exchangeBonus += ex.samePada ? 3.5 : 2;
    else if (ex.tone === 'red') exchangeBonus += ex.samePada ? -3.5 : -2;
  }
  exchangeBonus = Math.max(-8, Math.min(8, exchangeBonus));

  const score = Math.max(12, Math.min(96, Math.round(52 + weightedDeltaSum * 0.65 + exchangeBonus)));
  const light = scoreToTrafficLight(score);
  const combo = getComboThemeVerdict(dasaPromise.light, light);

  // Key Nakshatra-Pada shifts: prioritize shifts matching MD/AD/natal lords or slow grahas
  const allSpans = NON_MOON_TRANSIT_GRAHAS.flatMap(g => padaSpans[g]);
  const keyPadaShifts = allSpans
    .filter(sp => Boolean(sp.matchesNatalLord) || sp.graha === 'Jupiter' || sp.graha === 'Saturn' || sp.graha === 'Rahu' || sp.graha === 'Ketu')
    .sort((a, b) => {
      const aMatch = a.matchesNatalLord ? 0 : 1;
      const bMatch = b.matchesNatalLord ? 0 : 1;
      if (aMatch !== bMatch) return aMatch - bMatch;
      return a.startDate.localeCompare(b.startDate);
    })
    .slice(0, 28);

  const headline =
    light === 'green'
      ? `Supportive 8-graha transit environment (Moon excluded)`
      : light === 'yellow'
      ? `Mixed 8-graha transit environment (Moon excluded)`
      : `Testing / pressured 8-graha transit environment (Moon excluded)`;

  return {
    score,
    light,
    startDate: evaluation.selectedAd.startDate,
    endDate: evaluation.selectedAd.endDate,
    sampleCount: sampleDates.length,
    excludesMoon: true,
    headline,
    grahaRows,
    padaExchanges,
    keyPadaShifts,
    supportHighlights: supportHighlights.slice(0, 6),
    frictionHighlights: frictionHighlights.slice(0, 6),
    combo
  };
}

function tupleToIntervalItem(
  tuple: [string, string, string, string, string],
  idx: number
): DashaIntervalItem {
  const [md, ad, pd, start, end] = tuple;
  const s = String(start || '').slice(0, 10);
  const e = String(end || '').slice(0, 10);
  const days = Math.max(1, Math.round((Date.parse(e) - Date.parse(s)) / 86400000));
  return {
    sequence_index: idx + 1,
    mahadasha_lord_md: String(md),
    antardasha_lord_ad: String(ad),
    pratyantardasha_lord_pd: String(pd),
    full_lord_hierarchy: `MD: ${md} > AD: ${ad} > PD: ${pd}`,
    start_date: s,
    end_date: e,
    duration_days: Number.isFinite(days) ? days : 1,
    notes: null,
    evaluation_rating: null
  };
}

/**
 * Normalizes `activeRecord.dashaRecords` (which may be 5-element tuples `[md, ad, pd, start, end]`,
 * partial DB row objects, or already-shaped `DashaIntervalItem` objects) into clean
 * `DashaIntervalItem[]` records expected by `buildDashaHierarchyTree`.
 * Falls back to `getFullVimshottariTimeline()` for 001ME (authoritative birth balance),
 * or `undefined` so `evaluateNatalDashaPromise` calculates the full Vimshottari timeline.
 */
export function normalizeDashaApiIntervals(
  personId: string,
  apiIntervals?: any[]
): DashaIntervalItem[] | undefined {
  if (Array.isArray(apiIntervals) && apiIntervals.length > 0) {
    const normalized: DashaIntervalItem[] = [];
    for (let i = 0; i < apiIntervals.length; i++) {
      const it = apiIntervals[i];
      if (Array.isArray(it) && it.length >= 5) {
        const [md, ad, pd, start, end] = it;
        if (!md || !ad || !pd || !start || !end) continue;
        normalized.push(
          tupleToIntervalItem([String(md), String(ad), String(pd), String(start), String(end)], normalized.length)
        );
      } else if (it && typeof it === 'object') {
        const md = it.mahadasha_lord_md ?? it.mahadasha_lord ?? it.md;
        const ad = it.antardasha_lord_ad ?? it.antardasha_lord ?? it.ad;
        const pd = it.pratyantardasha_lord_pd ?? it.pratyantardasha_lord ?? it.pd;
        const start = it.start_date ?? it.startDate;
        const end = it.end_date ?? it.endDate;
        if (!md || !ad || !pd || !start || !end) continue;
        const s = String(start).slice(0, 10);
        const e = String(end).slice(0, 10);
        const rawDays = it.duration_days ?? Math.round((Date.parse(e) - Date.parse(s)) / 86400000);
        normalized.push({
          sequence_index: it.sequence_index ?? normalized.length + 1,
          mahadasha_lord_md: String(md),
          antardasha_lord_ad: String(ad),
          pratyantardasha_lord_pd: String(pd),
          full_lord_hierarchy: it.full_lord_hierarchy ?? `MD: ${md} > AD: ${ad} > PD: ${pd}`,
          start_date: s,
          end_date: e,
          duration_days: Number.isFinite(rawDays) ? Math.max(1, rawDays) : 1,
          notes: it.notes ?? null,
          evaluation_rating: it.evaluation_rating ?? null
        });
      }
    }
    if (normalized.length > 0) return normalized;
  }

  if (personId === '001ME') {
    return getFullVimshottariTimeline().map((tuple, idx) => tupleToIntervalItem(tuple, idx));
  }

  return undefined;
}

export function computeDasaBhuktiBundle(params: {
  personId: string;
  profile: NatalPersonProfileInput;
  placements: NatalPlacementRow[];
  apiIntervals?: any[];
  selectedMdIndex?: number;
  selectedAdIndex?: number;
}): {
  dashaTree: NatalMdOption[];
  evaluation: NatalDashaPromiseEvaluation;
  dasaPromise: DasaPromiseAssessment;
} {
  const normalizedIntervals = normalizeDashaApiIntervals(params.personId, params.apiIntervals);
  const { dashaTree, evaluation } = evaluateNatalDashaPromise({
    personId: params.personId,
    profile: params.profile,
    placements: params.placements,
    apiIntervals: normalizedIntervals,
    selectedMdIndex: params.selectedMdIndex,
    selectedAdIndex: params.selectedAdIndex
  });
  const dasaPromise = computeDasaPromiseAssessment(evaluation);
  return { dashaTree, evaluation, dasaPromise };
}

export function buildDasaPromisePromptPayload(
  evaluation: NatalDashaPromiseEvaluation,
  dasaPromise: DasaPromiseAssessment
): { systemInstruction: string; prompt: string; formatted: string } {
  const systemInstruction = [
    'You are a Classical Parashara Vedic astrologer delivering a clear overview of a selected Dasa-Bhukti’s pure Natal Promise (before checking transits).',
    'Explain the Traffic-Light rating (Green = happy/supportive, Yellow = in-between/mixed, Red = very careful) using D1/D9 dignity, Sambandha, and the 6-domain chart baseline.',
    'Do NOT include transits or Moon Gochara in this baseline overview.'
  ].join(' ');

  const prompt = [
    `DASA-BHUKTI NATAL PROMISE OVERVIEW (NO TRANSITS)`,
    `Native Lagna: ${evaluation.lagnaSign} | Natal MD: ${evaluation.mdSummary.planet} | Natal AD: ${evaluation.adSummary.planet}`,
    `Period Window: ${evaluation.selectedAd.startDate} to ${evaluation.selectedAd.endDate} (${evaluation.selectedAd.totalDays} days)`,
    '',
    `DASA PROMISE SCORE: ${dasaPromise.score}/100 [${dasaPromise.light.toUpperCase()}]`,
    `- MD ${evaluation.mdSummary.planet}: ${evaluation.mdSummary.dignity} in ${evaluation.mdSummary.signName} (H${evaluation.mdSummary.hLagna}, ★ ${evaluation.mdSummary.nakshatra} P${evaluation.mdSummary.pada}, D9 ${evaluation.mdSummary.d9Sign} ${evaluation.mdSummary.d9Dignity}, score ${dasaPromise.mdScore}/100)`,
    `- AD ${evaluation.adSummary.planet}: ${evaluation.adSummary.dignity} in ${evaluation.adSummary.signName} (H${evaluation.adSummary.hLagna}, ★ ${evaluation.adSummary.nakshatra} P${evaluation.adSummary.pada}, D9 ${evaluation.adSummary.d9Sign} ${evaluation.adSummary.d9Dignity}, score ${dasaPromise.adScore}/100)`,
    `- MD–AD Sambandha: ${evaluation.mdAdSambandha.patternLabel} (${evaluation.mdAdSambandha.friendshipLabel}, ${evaluation.mdAdSambandha.houseDistanceD1} houses apart, adjustment ${dasaPromise.sambandhaBonus >= 0 ? `+${dasaPromise.sambandhaBonus}` : dasaPromise.sambandhaBonus})`,
    `- Chart Promise Baseline Avg: ${dasaPromise.chartBaselineAvg}%`,
    `- Domain Scores: ${dasaPromise.aspectScores.map(a => `${a.label} ${a.score}% [${a.light.toUpperCase()}]`).join(' | ')}`,
    '',
    'Key Factors:',
    ...dasaPromise.keyReasons.map(r => `- ${r}`),
    '',
    'Give a concise, plain-English overview covering:',
    '1. Why this Dasa-Bhukti earns its Green/Yellow/Red natal promise rating.',
    '2. Which life domains look strongest vs most sensitive.',
    '3. What core theme the native carries into this period before transits are layered on.'
  ].join('\n');

  return {
    systemInstruction,
    prompt,
    formatted: `=== SYSTEM INSTRUCTION ===\n${systemInstruction}\n\n=== PROMPT ===\n${prompt}`
  };
}

export function buildDasaBhuktiCompletePromptPayload(
  evaluation: NatalDashaPromiseEvaluation,
  dasaPromise: DasaPromiseAssessment,
  transitCap: TransitCapabilityAssessment
): { systemInstruction: string; prompt: string; formatted: string } {
  const systemInstruction = [
    'You are a Classical Parashara Vedic astrologer delivering a clear, structured Dasa-Bhukti Prediction combining Natal Promise with real-sky Transit Capability.',
    'STRICT RULE: Do NOT consider, mention, or weight transiting Moon (Chandra) at all. Focus strictly on the 8 non-Moon transiting grahas (Jupiter, Saturn, Rahu, Ketu, Mars, Sun, Venus, Mercury), their houses from Lagna, aspects onto MD/AD natal seats, Nakshatra-Pada shifts, and mutual Nakshatra-Pada exchanges.',
    'Always clearly explain the Traffic-Light combination (Dasa Promise color + Transit Capability color) — e.g., if Red + Green explain how strong transits bring relief inside a hard Dasa; if Red + Red warn clearly to be very careful; if Green + Green highlight the reaping period.',
    'Write in crisp Markdown with short sections and plain, direct language.'
  ].join(' ');

  const grahaLines = transitCap.grahaRows
    .map(
      r =>
        `- ${r.graha} [${r.verdict.toUpperCase()} ${r.scoreDelta >= 0 ? `+${r.scoreDelta}` : r.scoreDelta}]: ${r.signsVisited.join('→')} (H${r.housesVisited.join(',H')}) | ${r.dominantDignity}${r.hasRetrograde ? ' (R)' : ''} | ${r.note}`
    )
    .join('\n');

  const exchangeLines =
    transitCap.padaExchanges.length > 0
      ? transitCap.padaExchanges
          .slice(0, 10)
          .map(
            ex =>
              `- [${ex.tone.toUpperCase()}${ex.samePada ? ' · EXACT PADA' : ''}] ${ex.startDate} to ${ex.endDate}: ${ex.summary}`
          )
          .join('\n')
      : '- None detected in this period.';

  const shiftLines =
    transitCap.keyPadaShifts.length > 0
      ? transitCap.keyPadaShifts
          .slice(0, 14)
          .map(
            s =>
              `- ${s.graha} in ${s.nakshatra} P${s.pada} (${s.nakshatraLord}) H${s.houseFromLagna} [${s.startDate} → ${s.endDate}]${s.matchesNatalLord ? ` ★ ${s.matchesNatalLord}` : ''}`
          )
          .join('\n')
      : '- No major Nakshatra-Pada crossings.';

  const prompt = [
    `DASA-BHUKTI COMPLETE PREDICTION (NO MOON IN TRANSIT)`,
    `Native Lagna: ${evaluation.lagnaSign} | Natal MD: ${evaluation.mdSummary.planet} | Natal AD: ${evaluation.adSummary.planet}`,
    `Period Window: ${evaluation.selectedAd.startDate} to ${evaluation.selectedAd.endDate} (${evaluation.selectedAd.totalDays} days)`,
    '',
    `1. DASA-BHUKTI NATAL PROMISE: ${dasaPromise.score}/100 [${dasaPromise.light.toUpperCase()}]`,
    `- MD ${evaluation.mdSummary.planet}: ${evaluation.mdSummary.dignity} in ${evaluation.mdSummary.signName} (H${evaluation.mdSummary.hLagna}, D9 ${evaluation.mdSummary.d9Sign} ${evaluation.mdSummary.d9Dignity}, score ${dasaPromise.mdScore}/100)`,
    `- AD ${evaluation.adSummary.planet}: ${evaluation.adSummary.dignity} in ${evaluation.adSummary.signName} (H${evaluation.adSummary.hLagna}, D9 ${evaluation.adSummary.d9Sign} ${evaluation.adSummary.d9Dignity}, score ${dasaPromise.adScore}/100)`,
    `- Sambandha: ${evaluation.mdAdSambandha.patternLabel} (${evaluation.mdAdSambandha.friendshipLabel}, ${evaluation.mdAdSambandha.houseDistanceD1} houses apart)`,
    `- Domain Scores: ${dasaPromise.aspectScores.map(a => `${a.label} ${a.score}% [${a.light.toUpperCase()}]`).join(' | ')}`,
    '',
    `2. TRANSIT CAPABILITY (8 GRAHAS, NO MOON): ${transitCap.score}/100 [${transitCap.light.toUpperCase()}]`,
    grahaLines,
    '',
    `3. NAKSHATRA-PADA EXCHANGES (PARIVARTANA / MUTUAL STAR LINKS):`,
    exchangeLines,
    '',
    `4. KEY NAKSHATRA-PADA SHIFTS:`,
    shiftLines,
    '',
    `5. COMBINATION THEME: ${transitCap.combo.code} — ${transitCap.combo.headline}`,
    '',
    'Deliver these 4 short Markdown sections:',
    '### 1. Dasa-Bhukti Promise Overview',
    '### 2. Transit Capability Verdict (How Sky Serves or Disturbs the Promise — No Moon)',
    '### 3. Nakshatra-Pada Shifts & Exchanges That Trigger Timing',
    '### 4. Practical Guidance for This Combination'
  ].join('\n');

  return {
    systemInstruction,
    prompt,
    formatted: `=== SYSTEM INSTRUCTION ===\n${systemInstruction}\n\n=== PROMPT ===\n${prompt}`
  };
}

export async function runDasaBhuktiCompletePrediction(params: {
  evaluation: NatalDashaPromiseEvaluation;
  dasaPromise: DasaPromiseAssessment;
  transitCap: TransitCapabilityAssessment;
  providerId: OverlayPredictionProvider;
  abortSignal?: AbortSignal;
}): Promise<{
  success: boolean;
  answerMarkdown: string;
  modelUsed: string;
  executionTimeMs: number;
  error?: string;
}> {
  const { evaluation, dasaPromise, transitCap, providerId, abortSignal } = params;
  const { systemInstruction, prompt } = buildDasaBhuktiCompletePromptPayload(
    evaluation,
    dasaPromise,
    transitCap
  );

  const res = await runNatalDashaAISynthesis({
    providerId,
    prompt,
    systemInstruction,
    abortSignal
  });

  return {
    success: res.success,
    answerMarkdown: res.answerMarkdown,
    modelUsed: res.modelUsed,
    executionTimeMs: res.executionTimeMs,
    error: res.error
  };
}

// ============================================================================
// PRATYANTARDASHA (PD / BHUKTI-SUBPERIOD) — EXACT SAME STEP 1 + STEP 2 ENGINE
// ============================================================================

export interface PdPromiseAssessment {
  score: number;
  light: TrafficLight;
  mdScore: number;
  adScore: number;
  pdScore: number;
  sambandhaBonus: number;
  chartBaselineAvg: number;
  headline: string;
  keyReasons: string[];
  aspectScores: Array<{
    id: NatalAspectId;
    label: string;
    score: number;
    light: TrafficLight;
    tone: string;
    verdict: string;
  }>;
}

export interface PdTransitCapabilityAssessment extends TransitCapabilityAssessment {
  pdLord: string;
  pdSeatRelationsByGraha: Record<string, string[]>;
}

function sambandhaToneBonus(patternTone: string, friendshipLabel: string): number {
  let b = 0;
  if (patternTone === 'Harmonious') b += 7;
  else if (patternTone === 'Action-Kendra') b += 3;
  else if (patternTone === 'Growth-Upachaya') b += 2;
  else if (patternTone === 'Friction-2/12') b -= 5;
  else if (patternTone === 'Testing-6/8') b -= 9;

  if (friendshipLabel === 'Mutual Friend') b += 4;
  else if (friendshipLabel === 'One-Sided Friend') b += 1;
  else if (friendshipLabel === 'Tense / Enemy') b -= 4;
  return b;
}

export function computePdPromiseAssessment(
  evaluation: NatalDashaPromiseEvaluation,
  selectedPdIndex?: number
) {
  const walkthrough = evaluation.pdWalkthrough;
  const fallback = walkthrough[0];
  const pdItem =
    (selectedPdIndex !== undefined
      ? walkthrough.find(w => w.pdOption.index === selectedPdIndex)
      : undefined) || fallback;

  const mdScore = scorePlanetGeneralStrength(evaluation.mdSummary);
  const adScore = scorePlanetGeneralStrength(evaluation.adSummary);
  const pdScore = scorePlanetGeneralStrength(pdItem.pdSummary);

  const mdPdBonus = sambandhaToneBonus(pdItem.linkToMd.patternTone, pdItem.linkToMd.friendshipLabel);
  const adPdBonus = sambandhaToneBonus(pdItem.linkToAd.patternTone, pdItem.linkToAd.friendshipLabel);
  const sambandhaBonus = Math.round((mdPdBonus + adPdBonus) / 2);

  const coreAspects: NatalAspectId[] = ['career', 'finance', 'love', 'family', 'health', 'litigations'];
  const aspectScores = coreAspects.map(id => {
    const pdAsp = pdItem.aspectEvaluations[id];
    const adAsp = evaluation.adAspects[id];
    const combined = Math.round(pdAsp.score * 0.65 + adAsp.score * 0.35);
    return {
      id,
      label: pdAsp.label,
      score: combined,
      light: scoreToTrafficLight(combined),
      tone: pdAsp.tone,
      verdict: pdAsp.verdict
    };
  });

  const nonLit = aspectScores.filter(a => a.id !== 'litigations');
  const chartBaselineAvg = Math.round(
    nonLit.reduce((sum, a) => sum + a.score, 0) / Math.max(1, nonLit.length)
  );

  const rawScore = pdItem.overallScore * 0.45 + pdScore * 0.25 + adScore * 0.15 + mdScore * 0.15;
  const score = Math.max(12, Math.min(96, Math.round(rawScore)));
  const light = scoreToTrafficLight(score);

  const keyReasons: string[] = [
    `PD ${pdItem.pdSummary.planet} (${pdItem.pdSummary.dignity}, H${pdItem.pdSummary.hLagna}, D9 ${pdItem.pdSummary.d9Dignity}) scores ${pdScore}/100.`,
    `AD–PD link: ${pdItem.linkToAd.patternLabel} (${pdItem.linkToAd.friendshipLabel}, ${pdItem.linkToAd.houseDistanceD1} houses apart).`,
    `MD–PD link: ${pdItem.linkToMd.patternLabel} (${pdItem.linkToMd.friendshipLabel}, ${pdItem.linkToMd.houseDistanceD1} houses apart).`,
    ...(pdItem.vargaHighlights.length > 0 ? [`Highlights: ${pdItem.vargaHighlights.slice(0, 2).join('; ')}.`] : [])
  ];

  const headline =
    light === 'green'
      ? `Supportive & happy PD (${evaluation.mdSummary.planet}–${evaluation.adSummary.planet}–${pdItem.pdSummary.planet})`
      : light === 'yellow'
      ? `In-between / mixed PD (${evaluation.mdSummary.planet}–${evaluation.adSummary.planet}–${pdItem.pdSummary.planet})`
      : `Careful / demanding PD (${evaluation.mdSummary.planet}–${evaluation.adSummary.planet}–${pdItem.pdSummary.planet})`;

  return {
    pdItem,
    pdPromise: {
      score,
      light,
      mdScore,
      adScore,
      pdScore,
      sambandhaBonus,
      chartBaselineAvg,
      headline,
      keyReasons,
      aspectScores
    } as PdPromiseAssessment
  };
}

/**
 * Computes complete Moon-free Transit Capability across a specific PD sub-period,
 * checking all 8 non-Moon grahas, MD/AD/PD natal seats, Nakshatra-Pada shifts, and
 * mutual Nakshatra-Pada exchanges.
 */
export function computePdTransitCapability(params: {
  evaluation: NatalDashaPromiseEvaluation;
  pdItem: NatalDashaPromiseEvaluation['pdWalkthrough'][number];
  pdPromise: PdPromiseAssessment;
}): PdTransitCapabilityAssessment {
  const { evaluation, pdItem, pdPromise } = params;
  const startMs = Date.parse(pdItem.pdOption.startDate + 'T12:00:00Z');
  const endMs = Date.parse(pdItem.pdOption.endDate + 'T12:00:00Z');
  const safeStart = Number.isFinite(startMs) ? startMs : Date.now();
  const safeEnd = Number.isFinite(endMs) && endMs > safeStart ? endMs : safeStart + 30 * 86400000;

  const totalDays = Math.max(1, Math.round((safeEnd - safeStart) / 86400000));
  const targetSamples = Math.min(40, Math.max(12, Math.round(totalDays / 3)));
  const stepMs = (safeEnd - safeStart) / targetSamples;

  const sampleDates: Array<{ ms: number; iso: string }> = [];
  for (let i = 0; i <= targetSamples; i++) {
    const ms = i === targetSamples ? safeEnd : safeStart + stepMs * i;
    sampleDates.push({ ms, iso: formatIso(ms) });
  }

  const lagnaIdx = evaluation.lagnaIdx;
  const moonIdx = evaluation.moonIdx;
  const mdPlanet = evaluation.mdSummary.planet;
  const adPlanet = evaluation.adSummary.planet;
  const pdPlanet = pdItem.pdSummary.planet;
  const mdSignIdx = evaluation.mdSummary.signIdx;
  const adSignIdx = evaluation.adSummary.signIdx;
  const pdSignIdx = pdItem.pdSummary.signIdx;

  const natalTargets = Object.values(evaluation.planetsD1)
    .filter(p => p.planet !== 'Moon' && p.planet !== 'Lagna')
    .map(p => ({
      planet: p.planet,
      signIdx: p.signIdx,
      nakshatra: toCanonicalNakshatraName(p.nakshatra),
      nakshatraLord: getNakshatraLordByName(toCanonicalNakshatraName(p.nakshatra)),
      pada: p.pada || 1,
      roleTag:
        p.planet === pdPlanet
          ? `PD ${p.planet}`
          : p.planet === adPlanet
          ? `AD ${p.planet}`
          : p.planet === mdPlanet
          ? `MD ${p.planet}`
          : `Natal ${p.planet}`
    }));

  const signSets: Record<string, Set<string>> = {};
  const houseSets: Record<string, Set<number>> = {};
  const dignityScores: Record<string, number[]> = {};
  const retroFlags: Record<string, boolean> = {};
  const mdRelSets: Record<string, Set<string>> = {};
  const adRelSets: Record<string, Set<string>> = {};
  const pdRelSets: Record<string, Set<string>> = {};
  const starHitSets: Record<string, Set<string>> = {};
  const padaSpans: Record<string, NakshatraPadaShiftSpan[]> = {};
  const lastPadaKey: Record<string, string> = {};

  for (const g of NON_MOON_TRANSIT_GRAHAS) {
    signSets[g] = new Set();
    houseSets[g] = new Set();
    dignityScores[g] = [];
    retroFlags[g] = false;
    mdRelSets[g] = new Set();
    adRelSets[g] = new Set();
    pdRelSets[g] = new Set();
    starHitSets[g] = new Set();
    padaSpans[g] = [];
    lastPadaKey[g] = '';
  }

  const exchangeMap = new Map<string, NakshatraPadaExchangeEvent>();

  for (const sample of sampleDates) {
    const dt = new Date(sample.ms);
    const snap: Record<
      string,
      {
        signIdx: number;
        signName: string;
        houseL: number;
        nak: string;
        nakLord: string;
        pada: number;
        retro: boolean;
      }
    > = {};

    for (const g of NON_MOON_TRANSIT_GRAHAS) {
      const pos = getGrahaTransitPosition(g, dt, lagnaIdx, moonIdx);
      const nak = toCanonicalNakshatraName(pos.graha_pada_chara.nakshatra_name);
      const nakLord = cleanNatalPlanetName(pos.graha_pada_chara.nakshatra_lord || getNakshatraLordByName(nak));
      const pada = pos.graha_pada_chara.pada || 1;
      const signName = shortSign(pos.transit_rashi_index);
      const houseL = pos.relative_to_natal_lagna.house_number;
      const retro = Boolean(pos.is_retrograde && g !== 'Rahu' && g !== 'Ketu');

      snap[g] = { signIdx: pos.transit_rashi_index, signName, houseL, nak, nakLord, pada, retro };
      signSets[g].add(signName);
      houseSets[g].add(houseL);
      if (retro) retroFlags[g] = true;

      const dig = getTransitDignity(g, pos.transit_rashi_index);
      dignityScores[g].push(
        dig === 'Exalted' ? 2 : dig === 'Own' ? 1.5 : dig === 'Friendly' ? 0.7 : dig === 'Debilitated' ? -1.8 : 0
      );

      const drishti = calculateGrahaDrishti(pos.transit_rashi_index, g);
      if (pos.transit_rashi_index === mdSignIdx) mdRelSets[g].add('Conj');
      else {
        const hit = drishti.find(d => d.targetSignIndex === mdSignIdx);
        if (hit) mdRelSets[g].add(hit.aspectType.replace(/aspect/i, '').trim());
      }
      if (pos.transit_rashi_index === adSignIdx) adRelSets[g].add('Conj');
      else {
        const hit = drishti.find(d => d.targetSignIndex === adSignIdx);
        if (hit) adRelSets[g].add(hit.aspectType.replace(/aspect/i, '').trim());
      }
      if (pos.transit_rashi_index === pdSignIdx) pdRelSets[g].add('Conj');
      else {
        const hit = drishti.find(d => d.targetSignIndex === pdSignIdx);
        if (hit) pdRelSets[g].add(hit.aspectType.replace(/aspect/i, '').trim());
      }

      const matchingTargets = natalTargets.filter(t => t.nakshatra.toLowerCase() === nak.toLowerCase());
      let matchedLabel: string | undefined;
      for (const nt of matchingTargets) {
        const exactPada = nt.pada === pada;
        const lbl = `${nt.roleTag} (${nt.nakshatra}${exactPada ? ` Exact P${pada}` : ` P${pada}`})`;
        starHitSets[g].add(lbl);
        if (exactPada || nt.planet === pdPlanet || nt.planet === adPlanet || nt.planet === mdPlanet) {
          matchedLabel = lbl;
        }
      }

      const pKey = `${signName}|${nak}|${pada}|${retro}`;
      if (lastPadaKey[g] !== pKey) {
        lastPadaKey[g] = pKey;
        padaSpans[g].push({
          graha: g,
          signName,
          houseFromLagna: houseL,
          nakshatra: nak,
          nakshatraLord: nakLord,
          pada,
          startDate: sample.iso,
          endDate: sample.iso,
          isRetrograde: retro,
          matchesNatalLord: matchedLabel
        });
      } else if (padaSpans[g].length > 0) {
        padaSpans[g][padaSpans[g].length - 1].endDate = sample.iso;
      }

      // Transit <-> Natal Mutual Nakshatra Exchange
      for (const nt of natalTargets) {
        if (nt.planet === g) continue;
        if (
          nakLord.toLowerCase() === nt.planet.toLowerCase() &&
          nt.nakshatraLord.toLowerCase() === g.toLowerCase()
        ) {
          const samePada = pada === nt.pada;
          const pairKey = `TN|${g}|${nt.planet}|${nak}|${pada}|${nt.pada}`;
          const existing = exchangeMap.get(pairKey);
          if (existing) {
            existing.endDate = sample.iso;
          } else {
            const involvesPd = g === pdPlanet || nt.planet === pdPlanet;
            const tone: TrafficLight =
              NATURAL_BENEFICS.has(g) && NATURAL_BENEFICS.has(nt.planet)
                ? 'green'
                : NATURAL_MALEFICS.has(g) && NATURAL_MALEFICS.has(nt.planet)
                ? 'red'
                : 'yellow';
            exchangeMap.set(pairKey, {
              kind: 'transit_natal',
              planetA: `T-${g}`,
              planetAStar: nak,
              planetAPada: pada,
              planetB: nt.roleTag,
              planetBStar: nt.nakshatra,
              planetBPada: nt.pada,
              samePada,
              startDate: sample.iso,
              endDate: sample.iso,
              tone,
              summary: samePada
                ? `Exact Pada exchange between T-${g} (${nak} P${pada}) and ${nt.roleTag} (${nt.nakshatra} P${nt.pada})${involvesPd ? ' — directly triggers this PD' : ''}.`
                : `Mutual star exchange between T-${g} (${nak} P${pada}) and ${nt.roleTag} (${nt.nakshatra} P${nt.pada}).`
            });
          }
        }
      }
    }

    // Transit <-> Transit Mutual Nakshatra Exchange
    for (let i = 0; i < NON_MOON_TRANSIT_GRAHAS.length; i++) {
      for (let j = i + 1; j < NON_MOON_TRANSIT_GRAHAS.length; j++) {
        const gA = NON_MOON_TRANSIT_GRAHAS[i];
        const gB = NON_MOON_TRANSIT_GRAHAS[j];
        const sA = snap[gA];
        const sB = snap[gB];
        if (!sA || !sB) continue;
        if (
          sA.nakLord.toLowerCase() === gB.toLowerCase() &&
          sB.nakLord.toLowerCase() === gA.toLowerCase()
        ) {
          const samePada = sA.pada === sB.pada;
          const pairKey = `TT|${gA}|${gB}|${sA.nak}|${sB.nak}|${sA.pada}|${sB.pada}`;
          const existing = exchangeMap.get(pairKey);
          if (existing) {
            existing.endDate = sample.iso;
          } else {
            const tone: TrafficLight =
              NATURAL_BENEFICS.has(gA) && NATURAL_BENEFICS.has(gB)
                ? 'green'
                : NATURAL_MALEFICS.has(gA) && NATURAL_MALEFICS.has(gB)
                ? 'red'
                : 'yellow';
            exchangeMap.set(pairKey, {
              kind: 'transit_transit',
              planetA: `T-${gA}`,
              planetAStar: sA.nak,
              planetAPada: sA.pada,
              planetB: `T-${gB}`,
              planetBStar: sB.nak,
              planetBPada: sB.pada,
              samePada,
              startDate: sample.iso,
              endDate: sample.iso,
              tone,
              summary: samePada
                ? `Exact Pada Parivartana: T-${gA} (${sA.nak} P${sA.pada}) ⇄ T-${gB} (${sB.nak} P${sB.pada}) lock together.`
                : `Mutual star exchange: T-${gA} (${sA.nak} P${sA.pada}) ⇄ T-${gB} (${sB.nak} P${sB.pada}) trade results.`
            });
          }
        }
      }
    }
  }

  const WEIGHTS: Record<NonMoonGraha, number> = {
    Jupiter: 2.1,
    Saturn: 1.9,
    Rahu: 1.4,
    Ketu: 1.3,
    Mars: 1.2,
    Sun: 1.0,
    Venus: 1.1,
    Mercury: 1.0
  };

  let weightedDeltaSum = 0;
  const grahaRows: GrahaTransitCapabilityRow[] = [];
  const supportHighlights: string[] = [];
  const frictionHighlights: string[] = [];
  const pdSeatRelationsByGraha: Record<string, string[]> = {};

  for (const g of NON_MOON_TRANSIT_GRAHAS) {
    const avgDig =
      dignityScores[g].reduce((sum, v) => sum + v, 0) / Math.max(1, dignityScores[g].length);
    const dominantDignity: GrahaTransitCapabilityRow['dominantDignity'] =
      avgDig >= 1.5
        ? 'Exalted'
        : avgDig >= 1.0
        ? 'Own'
        : avgDig >= 0.4
        ? 'Friendly'
        : avgDig <= -1.0
        ? 'Debilitated'
        : 'Neutral';

    const housesVisited = Array.from(houseSets[g]).sort((a, b) => a - b);
    const signsVisited = Array.from(signSets[g]);
    const mdRels = Array.from(mdRelSets[g]);
    const adRels = Array.from(adRelSets[g]);
    const pdRels = Array.from(pdRelSets[g]);
    pdSeatRelationsByGraha[g] = pdRels;
    const starHits = Array.from(starHitSets[g]);

    let gDelta = avgDig * 4;
    const isBenefic = NATURAL_BENEFICS.has(g);

    const goodHouses = isBenefic ? new Set([1, 2, 4, 5, 7, 9, 10, 11]) : new Set([3, 6, 10, 11]);
    const toughHouses = isBenefic ? new Set([6, 8, 12]) : new Set([1, 4, 8, 12]);
    const goodRatio = housesVisited.filter(h => goodHouses.has(h)).length / Math.max(1, housesVisited.length);
    const toughRatio = housesVisited.filter(h => toughHouses.has(h)).length / Math.max(1, housesVisited.length);
    gDelta += (goodRatio - toughRatio) * 7;

    if (pdRels.length > 0 || adRels.length > 0 || mdRels.length > 0) {
      const pdBoost = pdRels.length > 0 ? 1.3 : 1.0;
      if (g === 'Jupiter' || g === 'Venus') {
        gDelta += 6.5 * pdBoost;
        supportHighlights.push(
          `T-${g} supports ${[
            pdRels.length > 0 ? `PD ${pdPlanet} (${pdRels.join('/')})` : '',
            adRels.length > 0 ? `AD ${adPlanet} (${adRels.join('/')})` : '',
            mdRels.length > 0 ? `MD ${mdPlanet} (${mdRels.join('/')})` : ''
          ]
            .filter(Boolean)
            .join(' & ')}.`
        );
      } else if (g === 'Saturn' || g === 'Rahu' || g === 'Ketu' || g === 'Mars') {
        gDelta -= (g === 'Saturn' || g === 'Rahu' ? 5.5 : 3.5) * pdBoost;
        frictionHighlights.push(
          `T-${g} pressures ${[
            pdRels.length > 0 ? `PD ${pdPlanet} (${pdRels.join('/')})` : '',
            adRels.length > 0 ? `AD ${adPlanet} (${adRels.join('/')})` : '',
            mdRels.length > 0 ? `MD ${mdPlanet} (${mdRels.join('/')})` : ''
          ]
            .filter(Boolean)
            .join(' & ')}.`
        );
      }
    }

    if (retroFlags[g] && (g === 'Saturn' || g === 'Jupiter' || g === 'Mars')) {
      gDelta += isBenefic ? -1.5 : -2;
    }

    const roundedDelta = Math.round(gDelta * 10) / 10;
    weightedDeltaSum += roundedDelta * WEIGHTS[g];
    const verdict: TrafficLight = roundedDelta >= 3 ? 'green' : roundedDelta <= -2.5 ? 'red' : 'yellow';

    const noteParts: string[] = [];
    if (pdRels.length > 0) noteParts.push(`PD ${pdPlanet}: ${pdRels.join(', ')}`);
    if (adRels.length > 0) noteParts.push(`AD ${adPlanet}: ${adRels.join(', ')}`);
    if (mdRels.length > 0) noteParts.push(`MD ${mdPlanet}: ${mdRels.join(', ')}`);
    if (starHits.length > 0) noteParts.push(`★ ${starHits[0]}`);
    if (noteParts.length === 0) {
      noteParts.push(
        `${isBenefic ? 'Benefic' : 'Malefic'} transit through H${housesVisited.join(', H')} (${dominantDignity})`
      );
    }

    grahaRows.push({
      graha: g,
      signsVisited,
      housesVisited,
      dominantDignity,
      hasRetrograde: retroFlags[g],
      mdSeatRelations: mdRels,
      adSeatRelations: adRels,
      natalStarHits: starHits,
      padaShiftCount: padaSpans[g].length,
      scoreDelta: roundedDelta,
      verdict,
      note: noteParts.join(' · ')
    });
  }

  const padaExchanges = Array.from(exchangeMap.values()).sort((a, b) => {
    if (a.samePada !== b.samePada) return a.samePada ? -1 : 1;
    return a.startDate.localeCompare(b.startDate);
  });
  let exchangeBonus = 0;
  for (const ex of padaExchanges) {
    if (ex.tone === 'green') exchangeBonus += ex.samePada ? 3.5 : 2;
    else if (ex.tone === 'red') exchangeBonus += ex.samePada ? -3.5 : -2;
  }
  exchangeBonus = Math.max(-8, Math.min(8, exchangeBonus));

  const score = Math.max(12, Math.min(96, Math.round(52 + weightedDeltaSum * 0.65 + exchangeBonus)));
  const light = scoreToTrafficLight(score);
  const combo = getComboThemeVerdict(pdPromise.light, light);

  const allSpans = NON_MOON_TRANSIT_GRAHAS.flatMap(g => padaSpans[g]);
  const keyPadaShifts = allSpans
    .filter(
      sp =>
        Boolean(sp.matchesNatalLord) ||
        sp.graha === 'Jupiter' ||
        sp.graha === 'Saturn' ||
        sp.graha === 'Rahu' ||
        sp.graha === 'Ketu'
    )
    .sort((a, b) => {
      const aMatch = a.matchesNatalLord ? 0 : 1;
      const bMatch = b.matchesNatalLord ? 0 : 1;
      if (aMatch !== bMatch) return aMatch - bMatch;
      return a.startDate.localeCompare(b.startDate);
    })
    .slice(0, 28);

  const headline =
    light === 'green'
      ? `Supportive 8-graha transit environment for ${pdPlanet} PD (Moon excluded)`
      : light === 'yellow'
      ? `Mixed 8-graha transit environment for ${pdPlanet} PD (Moon excluded)`
      : `Testing / pressured 8-graha transit environment for ${pdPlanet} PD (Moon excluded)`;

  return {
    score,
    light,
    startDate: pdItem.pdOption.startDate,
    endDate: pdItem.pdOption.endDate,
    sampleCount: sampleDates.length,
    excludesMoon: true,
    headline,
    grahaRows,
    padaExchanges,
    keyPadaShifts,
    supportHighlights: supportHighlights.slice(0, 6),
    frictionHighlights: frictionHighlights.slice(0, 6),
    combo,
    pdLord: pdPlanet,
    pdSeatRelationsByGraha
  };
}

export function buildPdPromisePromptPayload(
  evaluation: NatalDashaPromiseEvaluation,
  pdItem: NatalDashaPromiseEvaluation['pdWalkthrough'][number],
  pdPromise: PdPromiseAssessment
): { systemInstruction: string; prompt: string; formatted: string } {
  const systemInstruction = [
    'You are a Classical Parashara Vedic astrologer delivering a clear overview of a selected Pratyantardasha (PD) sub-period’s pure Natal Promise (before checking transits).',
    'Explain the Traffic-Light rating (Green = happy/supportive, Yellow = in-between/mixed, Red = very careful) using MD–AD–PD Sambandha, D1/D9 dignity, and the 6-domain chart baseline.',
    'Do NOT include transits or Moon Gochara in this baseline overview.'
  ].join(' ');

  const prompt = [
    `PRATYANTARDASHA (PD) NATAL PROMISE OVERVIEW (NO TRANSITS)`,
    `Native Lagna: ${evaluation.lagnaSign} | MD: ${evaluation.mdSummary.planet} | AD (Bhukti): ${evaluation.adSummary.planet} | PD: ${pdItem.pdSummary.planet}`,
    `PD Window: ${pdItem.pdOption.startDate} to ${pdItem.pdOption.endDate} (${pdItem.pdOption.totalDays} days)`,
    '',
    `PD PROMISE SCORE: ${pdPromise.score}/100 [${pdPromise.light.toUpperCase()}]`,
    `- MD ${evaluation.mdSummary.planet}: ${evaluation.mdSummary.dignity} in ${evaluation.mdSummary.signName} (H${evaluation.mdSummary.hLagna}, score ${pdPromise.mdScore}/100)`,
    `- AD ${evaluation.adSummary.planet}: ${evaluation.adSummary.dignity} in ${evaluation.adSummary.signName} (H${evaluation.adSummary.hLagna}, score ${pdPromise.adScore}/100)`,
    `- PD ${pdItem.pdSummary.planet}: ${pdItem.pdSummary.dignity} in ${pdItem.pdSummary.signName} (H${pdItem.pdSummary.hLagna}, ★ ${pdItem.pdSummary.nakshatra} P${pdItem.pdSummary.pada}, D9 ${pdItem.pdSummary.d9Sign} ${pdItem.pdSummary.d9Dignity}, score ${pdPromise.pdScore}/100)`,
    `- AD–PD Sambandha: ${pdItem.linkToAd.patternLabel} (${pdItem.linkToAd.friendshipLabel}, ${pdItem.linkToAd.houseDistanceD1} houses apart)`,
    `- MD–PD Sambandha: ${pdItem.linkToMd.patternLabel} (${pdItem.linkToMd.friendshipLabel}, ${pdItem.linkToMd.houseDistanceD1} houses apart)`,
    `- Chart Promise Baseline Avg: ${pdPromise.chartBaselineAvg}%`,
    `- Domain Scores: ${pdPromise.aspectScores.map(a => `${a.label} ${a.score}% [${a.light.toUpperCase()}]`).join(' | ')}`,
    '',
    'Key Factors:',
    ...pdPromise.keyReasons.map(r => `- ${r}`),
    '',
    'Give a concise, plain-English overview covering:',
    '1. Why this PD sub-period earns its Green/Yellow/Red natal promise rating.',
    '2. How the PD activates or softens the running MD–AD promise.',
    '3. Which life domains peak vs require care inside this PD.'
  ].join('\n');

  return {
    systemInstruction,
    prompt,
    formatted: `=== SYSTEM INSTRUCTION ===\n${systemInstruction}\n\n=== PROMPT ===\n${prompt}`
  };
}

export function buildPdCompletePromptPayload(
  evaluation: NatalDashaPromiseEvaluation,
  pdItem: NatalDashaPromiseEvaluation['pdWalkthrough'][number],
  pdPromise: PdPromiseAssessment,
  transitCap: PdTransitCapabilityAssessment
): { systemInstruction: string; prompt: string; formatted: string } {
  const systemInstruction = [
    'You are a Classical Parashara Vedic astrologer delivering a clear, structured Pratyantardasha (PD) Prediction combining Natal Promise with real-sky Transit Capability.',
    'STRICT RULE: Do NOT consider, mention, or weight transiting Moon (Chandra) at all. Focus strictly on the 8 non-Moon transiting grahas (Jupiter, Saturn, Rahu, Ketu, Mars, Sun, Venus, Mercury), their houses from Lagna, aspects onto MD/AD/PD natal seats, Nakshatra-Pada shifts, and mutual Nakshatra-Pada exchanges.',
    'Always clearly explain the Traffic-Light combination (PD Promise color + Transit Capability color) — e.g., Red + Green brings relief inside a hard PD; Red + Red signals high caution; Green + Green is a reaping PD.',
    'Write in crisp Markdown with short sections and plain, direct language.'
  ].join(' ');

  const grahaLines = transitCap.grahaRows
    .map(
      r =>
        `- ${r.graha} [${r.verdict.toUpperCase()} ${r.scoreDelta >= 0 ? `+${r.scoreDelta}` : r.scoreDelta}]: ${r.signsVisited.join('→')} (H${r.housesVisited.join(',H')}) | ${r.dominantDignity}${r.hasRetrograde ? ' (R)' : ''} | ${r.note}`
    )
    .join('\n');

  const exchangeLines =
    transitCap.padaExchanges.length > 0
      ? transitCap.padaExchanges
          .slice(0, 10)
          .map(
            ex =>
              `- [${ex.tone.toUpperCase()}${ex.samePada ? ' · EXACT PADA' : ''}] ${ex.startDate} to ${ex.endDate}: ${ex.summary}`
          )
          .join('\n')
      : '- None detected in this PD window.';

  const shiftLines =
    transitCap.keyPadaShifts.length > 0
      ? transitCap.keyPadaShifts
          .slice(0, 14)
          .map(
            s =>
              `- ${s.graha} in ${s.nakshatra} P${s.pada} (${s.nakshatraLord}) H${s.houseFromLagna} [${s.startDate} → ${s.endDate}]${s.matchesNatalLord ? ` ★ ${s.matchesNatalLord}` : ''}`
          )
          .join('\n')
      : '- No major Nakshatra-Pada crossings.';

  const prompt = [
    `PRATYANTARDASHA (PD) COMPLETE PREDICTION (NO MOON IN TRANSIT)`,
    `Native Lagna: ${evaluation.lagnaSign} | MD: ${evaluation.mdSummary.planet} | AD (Bhukti): ${evaluation.adSummary.planet} | PD: ${pdItem.pdSummary.planet}`,
    `PD Window: ${pdItem.pdOption.startDate} to ${pdItem.pdOption.endDate} (${pdItem.pdOption.totalDays} days)`,
    '',
    `1. PD NATAL PROMISE: ${pdPromise.score}/100 [${pdPromise.light.toUpperCase()}]`,
    `- MD ${evaluation.mdSummary.planet}: ${evaluation.mdSummary.dignity} (H${evaluation.mdSummary.hLagna}, score ${pdPromise.mdScore}/100)`,
    `- AD ${evaluation.adSummary.planet}: ${evaluation.adSummary.dignity} (H${evaluation.adSummary.hLagna}, score ${pdPromise.adScore}/100)`,
    `- PD ${pdItem.pdSummary.planet}: ${pdItem.pdSummary.dignity} in ${pdItem.pdSummary.signName} (H${pdItem.pdSummary.hLagna}, D9 ${pdItem.pdSummary.d9Sign} ${pdItem.pdSummary.d9Dignity}, score ${pdPromise.pdScore}/100)`,
    `- AD–PD Sambandha: ${pdItem.linkToAd.patternLabel} (${pdItem.linkToAd.friendshipLabel}) | MD–PD: ${pdItem.linkToMd.patternLabel} (${pdItem.linkToMd.friendshipLabel})`,
    `- Domain Scores: ${pdPromise.aspectScores.map(a => `${a.label} ${a.score}% [${a.light.toUpperCase()}]`).join(' | ')}`,
    '',
    `2. PD TRANSIT CAPABILITY (8 GRAHAS, NO MOON): ${transitCap.score}/100 [${transitCap.light.toUpperCase()}]`,
    grahaLines,
    '',
    `3. NAKSHATRA-PADA EXCHANGES (PARIVARTANA / MUTUAL STAR LINKS):`,
    exchangeLines,
    '',
    `4. KEY NAKSHATRA-PADA SHIFTS:`,
    shiftLines,
    '',
    `5. COMBINATION THEME: ${transitCap.combo.code} — ${transitCap.combo.headline}`,
    '',
    'Deliver these 4 short Markdown sections:',
    '### 1. PD Promise Overview (Within MD–AD)',
    '### 2. Transit Capability Verdict (No Moon)',
    '### 3. Nakshatra-Pada Shifts & Exchanges That Trigger Timing',
    '### 4. Practical Guidance for This PD Sub-Period'
  ].join('\n');

  return {
    systemInstruction,
    prompt,
    formatted: `=== SYSTEM INSTRUCTION ===\n${systemInstruction}\n\n=== PROMPT ===\n${prompt}`
  };
}

export async function runPdCompletePrediction(params: {
  evaluation: NatalDashaPromiseEvaluation;
  pdItem: NatalDashaPromiseEvaluation['pdWalkthrough'][number];
  pdPromise: PdPromiseAssessment;
  transitCap: PdTransitCapabilityAssessment;
  providerId: OverlayPredictionProvider;
  abortSignal?: AbortSignal;
}): Promise<{
  success: boolean;
  answerMarkdown: string;
  modelUsed: string;
  executionTimeMs: number;
  error?: string;
}> {
  const { evaluation, pdItem, pdPromise, transitCap, providerId, abortSignal } = params;
  const { systemInstruction, prompt } = buildPdCompletePromptPayload(
    evaluation,
    pdItem,
    pdPromise,
    transitCap
  );

  const res = await runNatalDashaAISynthesis({
    providerId,
    prompt,
    systemInstruction,
    abortSignal
  });

  return {
    success: res.success,
    answerMarkdown: res.answerMarkdown,
    modelUsed: res.modelUsed,
    executionTimeMs: res.executionTimeMs,
    error: res.error
  };
}
