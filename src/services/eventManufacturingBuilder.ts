import { RASHI_LIST_META } from '../data/transitEphemeris';
import { computeADChamberDynamics, ADChamberDynamics } from './dashaChamberEngine';
import { analyzeVedicWindowEvents, VedicWindowAnalysis } from './vedicEventsEngine';
import type {
  CorrelatedManufacturedEvent,
  EventManufacturingSupersetPayload,
  GatePerspective,
  HouseLordshipToGateLink,
  SupersetGateGrahaDetail,
  SupersetNakshatraGateSummary
} from './llm/types';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

export type { GatePerspective };

export interface ActiveTransitGrahaDetail extends SupersetGateGrahaDetail {}

export interface NakshatraGateInfo {
  nakshatraName: string;
  rashiIndex: number; // 1..12
  rashiName: string;
  houseFromLagna: number;
  houseFromRashi: number;
  anatomicalSeat: string;
  significations: string;
  activeGrahasInGate: ActiveTransitGrahaDetail[];
  moonIngressWindow?: string;
}

export type EventThreadProvider = 'gemini_pro' | 'claude_fable';

export interface EventClarificationTurn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  provider: EventThreadProvider;
  modelUsed?: string;
  createdAt: string;
  executionTimeMs?: number;
}

export interface ManufacturedEventItem {
  id: string;
  title: string;
  narrative: string;
  probabilityScore: number;
  isHighProbability: boolean;
  portfolio?: string;
  gateTrigger?: string;
  hasMoonSupport?: boolean;
  moonWindowDates?: string;
  latencyStatus?: 'acute_moon_triggered' | 'dormant_latent';
  matchedScenario?: string;
  initiatedByProvider?: EventThreadProvider;
  clarificationThread?: EventClarificationTurn[];
}

export const LORD_NAKSHATRA_GATES: Record<
  string,
  { nakshatras: string[]; rashis: number[]; anatomies: string[]; signs: string[] }
> = {
  Ketu: {
    nakshatras: ['Ashwini', 'Magha', 'Mula'],
    rashis: [1, 5, 9],
    anatomies: ['Head & Cranium', 'Heart & Spine', 'Hips, Sciatic Nerve & Sacrum'],
    signs: [
      'Swift initiations, impulsive breaks, healing & nervous tension in head',
      'Lineage weight, authority detachment, status tests & heart/spine pacing',
      'Root karmic upheaval, sudden structural pivots & deep subconscious clearing'
    ]
  },
  'Venus (Sukra)': {
    nakshatras: ['Bharani', 'Purva Phalguni', 'Purva Ashadha'],
    rashis: [1, 5, 9],
    anatomies: ['Face, Eyes & Reproductive Fluids', 'Spine & Vital Circulation', 'Pelvic & Thigh Musculature'],
    signs: [
      'Desire vs restraint, resource tradeoffs, personal stamina & eye/face fatigue',
      'Creative pleasure, luxury outlays, romance warmth & circulation pacing',
      'Diplomatic victory, advisory charisma, travel comforts & pelvic strain watch'
    ]
  },
  'Sun (Surya)': {
    nakshatras: ['Krittika', 'Uttara Phalguni', 'Uttara Ashadha'],
    rashis: [2, 6, 10],
    anatomies: ['Neck & Vocal Chords', 'Upper Abdomen & Gut Flora', 'Knees & Skeletal Structure'],
    signs: [
      'Cutting clarity, direct speech, vitality & neck/throat heat',
      'Patronage, formal agreements, workplace duty & digestive sensitivity',
      'Enduring authority, institutional standing, disciplined goals & joint/bone load'
    ]
  },
  'Moon (Chandra)': {
    nakshatras: ['Rohini', 'Hasta', 'Shravana'],
    rashis: [2, 6, 10],
    anatomies: ['Throat & Thyroid', 'Digestive Organs & Bowels', 'Lymphatic Fluid & Knees'],
    signs: [
      'Emotional security, domestic comforts, liquid assets & vocal/thyroid calm',
      'Tactile skill, daily routines, detailed execution & gut equilibrium',
      'Receptive listening, counseling, travel momentum & lymphatic/knee rest'
    ]
  },
  'Mars (Sevvai)': {
    nakshatras: ['Mrigashira', 'Chitra', 'Dhanishta'],
    rashis: [3, 7, 11],
    anatomies: ['Shoulders & Upper Arms', 'Lower Abdomen & Kidneys', 'Shin Bones & Circulatory Heat'],
    signs: [
      'Restless searching, curiosity, short travel & shoulder/arm exertion',
      'Technical precision, structural design, assertive negotiation & renal heat',
      'Asset acquisition, rhythmic enterprise, wealth push & circulatory recovery'
    ]
  },
  Rahu: {
    nakshatras: ['Ardra', 'Swati', 'Shatabhisha'],
    rashis: [3, 7, 11],
    anatomies: ['Respiratory Bronchials & Arms', 'Pelvic Organs & Bladder', 'Calves, Ankles & Nervous Signals'],
    signs: [
      'Sudden intellectual shifts, storm-before-clarity, tech breakthroughs & bronchial care',
      'Independent deals, foreign leverage, diplomatic agility & urinary/pelvic hydration',
      'Network disruption, unconventional gains, deep research & ankle/nerve rest'
    ]
  },
  'Jupiter (Guru)': {
    nakshatras: ['Punarvasu', 'Vishakha', 'Purva Bhadrapada'],
    rashis: [4, 8, 12],
    anatomies: ['Chest & Lungs', 'Reproductive Tissues & Excretory', 'Feet & Toes'],
    signs: [
      'Renewal of wealth/shelter, safe harbor, expansion & respiratory restoration',
      'Goal-driven ambition, financial/alliance milestones & metabolic balance',
      'High idealism, philosophical resolve, behind-the-scenes sacrifice & foot care'
    ]
  },
  'Saturn (Sani)': {
    nakshatras: ['Pushya', 'Anuradha', 'Uttara Bhadrapada'],
    rashis: [4, 8, 12],
    anatomies: ['Stomach, Ribcage & Lungs', 'Bladder, Groin & Chronic Tissues', 'Feet & Nervous Terminals'],
    signs: [
      'Duty, steady nurturing under load, structural stamina & gastric discipline',
      'Loyal alliances under pressure, hidden resilience & chronic tension release',
      'Karmic settling, solitary contemplation, foundational endurance & sleep/feet rest'
    ]
  },
  'Mercury (Budha)': {
    nakshatras: ['Ashlesha', 'Jyeshtha', 'Revati'],
    rashis: [4, 8, 12],
    anatomies: ['Stomach Lining, Gut Flora & Sleep', 'Secret Parts, Colon & Sensory Nerves', 'Feet, Lymph & Peripheral Nerves'],
    signs: [
      'Shrewd strategy, protective contracts, guarded dialogue & gastric calm',
      'Senior responsibility, crisis troubleshooting, sharp analysis & nerve cooling',
      'Final closure, creative synthesis, foreign clearances & restorative sleep'
    ]
  }
};

const HOUSE_PORTFOLIO_LABELS: Record<number, { portfolio: string; label: string }> = {
  1: { portfolio: 'Health', label: '1st Lagna (Vitality, Physical Body, Self)' },
  2: { portfolio: 'Money', label: '2nd Dhana (Liquid Cash, Family, Speech)' },
  3: { portfolio: 'Trip', label: '3rd Sahaja (Short Trips, Friends/Peers, Documentation)' },
  4: { portfolio: 'Life', label: '4th Sukha (Home, Mother, Fixed Property)' },
  5: { portfolio: 'Love', label: '5th Putra (Romance, Speculation, Intellect)' },
  6: { portfolio: 'Health', label: '6th Ari (Service Work, Health Obstacles, Debts)' },
  7: { portfolio: 'Love', label: '7th Kalatra (Partnership, Marriage, Public Deals)' },
  8: { portfolio: 'Money', label: '8th Randhra (Joint Finance, Unexpected Shifts, Stress)' },
  9: { portfolio: 'Trip', label: '9th Bhagya (Long Travel, Visas, Fortune/Mentors)' },
  10: { portfolio: 'Work', label: '10th Karma (Career Elevation, Authority, Role)' },
  11: { portfolio: 'Friends', label: '11th Labha (Income Gains, Network Circles, Wishes)' },
  12: { portfolio: 'Trip', label: '12th Vyaya (Foreign Relocation, Expenses, Sleep)' }
};

export function cleanEnglishPlanetName(raw: string): string {
  if (!raw) return 'Mercury';
  const low = raw.toLowerCase();
  if (low.includes('ketu') || low.includes('கேது')) return 'Ketu';
  if (low.includes('rahu') || low.includes('ராகு')) return 'Rahu';
  if (low.includes('venus') || low.includes('sukra') || low.includes('சுக்கிரன்')) return 'Venus';
  if (low.includes('sun') || low.includes('surya') || low.includes('சூரியன்')) return 'Sun';
  if (low.includes('moon') || low.includes('chandra') || low.includes('சந்திரன்')) return 'Moon';
  if (low.includes('mars') || low.includes('sevvai') || low.includes('செவ்வாய்') || low.includes('kuja')) return 'Mars';
  if (low.includes('jupiter') || low.includes('guru') || low.includes('வியாழன்') || low.includes('குரு')) return 'Jupiter';
  if (low.includes('saturn') || low.includes('sani') || low.includes('சனி')) return 'Saturn';
  if (low.includes('mercury') || low.includes('budha') || low.includes('புதன்')) return 'Mercury';
  if (low.includes('lagna') || low.includes('asc')) return 'Lagna';
  return raw.split('(')[0].trim();
}

export function cleanEnglishSignName(raw: string): string {
  if (!raw) return '';
  return raw.split('(')[0].trim();
}

export function normalizeLordKey(lordStr: string): string {
  if (!lordStr) return 'Mercury (Budha)';
  const norm = lordStr.toLowerCase();
  if (norm.includes('ketu')) return 'Ketu';
  if (norm.includes('venus') || norm.includes('sukra')) return 'Venus (Sukra)';
  if (norm.includes('sun') || norm.includes('surya')) return 'Sun (Surya)';
  if (norm.includes('moon') || norm.includes('chandra')) return 'Moon (Chandra)';
  if (norm.includes('mars') || norm.includes('sevvai')) return 'Mars (Sevvai)';
  if (norm.includes('rahu')) return 'Rahu';
  if (norm.includes('jupiter') || norm.includes('guru')) return 'Jupiter (Guru)';
  if (norm.includes('saturn') || norm.includes('sani')) return 'Saturn (Sani)';
  if (norm.includes('mercury') || norm.includes('budha')) return 'Mercury (Budha)';
  return 'Mercury (Budha)';
}

export function computeNakshatraGateDetails(params: {
  deliveringHandKey: string;
  natalLagnaIdx: number;
  natalRashiIdx: number;
  selectedMonth: number;
  transitPlacements: any[];
  monthlyGrahaSpans?: any[];
  flattenedD1: any[];
  monthlyMoonSpans: any[];
}): NakshatraGateInfo[] {
  const {
    deliveringHandKey,
    natalLagnaIdx,
    natalRashiIdx,
    selectedMonth,
    transitPlacements,
    monthlyGrahaSpans,
    flattenedD1,
    monthlyMoonSpans
  } = params;

  const lordMeta = LORD_NAKSHATRA_GATES[normalizeLordKey(deliveringHandKey)] || LORD_NAKSHATRA_GATES['Mercury (Budha)'];
  const monthShort = (MONTH_NAMES[selectedMonth] || 'Month').slice(0, 3);

  return lordMeta.nakshatras.map((nakName, idx) => {
    const rIdx = lordMeta.rashis[idx];
    const rMeta = RASHI_LIST_META.find(r => r.index === rIdx) || RASHI_LIST_META[0];
    const hLagna = ((rIdx - natalLagnaIdx + 12) % 12) + 1;
    const hRashi = ((rIdx - natalRashiIdx + 12) % 12) + 1;

    const grahaMap = new Map<string, ActiveTransitGrahaDetail>();

    for (const t of transitPlacements || []) {
      const signMatch =
        t.transit_rashi_index === rIdx || t.signIndex === rIdx || t.sign_index === rIdx;
      if (signMatch) {
        const gKey = t.graha_key || t.graha_name;
        const cleanName = cleanEnglishPlanetName(gKey);
        grahaMap.set(cleanName, {
          name: cleanName,
          key: gKey,
          type: 'transit_current',
          passageWindow: 'Active in House'
        });
      }
    }

    for (const span of monthlyGrahaSpans || []) {
      if (span.sign_index === rIdx || span.signIndex === rIdx) {
        const cleanName = cleanEnglishPlanetName(span.graha_key || span.graha_name);
        const windowStr = `${monthShort} ${span.start_day}–${span.end_day}`;
        const existing = grahaMap.get(cleanName);
        if (existing) {
          existing.passageWindow = windowStr;
          existing.isExalted = span.is_exalted;
        } else {
          grahaMap.set(cleanName, {
            name: cleanName,
            key: span.graha_key || cleanName,
            type: 'monthly_passage',
            passageWindow: windowStr,
            isExalted: span.is_exalted
          });
        }
      }
    }

    for (const np of flattenedD1 || []) {
      const rashiNorm = (np.rashi_name || '').toLowerCase();
      const signNorm = (rMeta.eng || '').toLowerCase();
      if (rashiNorm && (signNorm.includes(rashiNorm) || rashiNorm.includes(signNorm.slice(0, 4)))) {
        const cleanName = cleanEnglishPlanetName(np.body_name);
        if (cleanName === 'Lagna') continue;
        const existing = grahaMap.get(cleanName);
        if (existing) {
          existing.passageWindow = `${existing.passageWindow || 'Transit'} + Natal Seat`;
        } else {
          grahaMap.set(cleanName, {
            name: `${cleanName} (Natal)`,
            key: np.body_name,
            type: 'natal',
            passageWindow: 'Fixed Natal Position'
          });
        }
      }
    }

    const matchedMoonSpans = (monthlyMoonSpans || []).filter(
      (m: any) => m.signIndex === rIdx || m.houseNumber === hLagna
    );
    const moonIngressWindow =
      matchedMoonSpans.length > 0
        ? matchedMoonSpans.map((m: any) => `${monthShort} ${m.startDay}–${m.endDay}`).join(', ')
        : undefined;

    return {
      nakshatraName: nakName,
      rashiIndex: rIdx,
      rashiName: rMeta.eng,
      houseFromLagna: hLagna,
      houseFromRashi: hRashi,
      anatomicalSeat: lordMeta.anatomies[idx] || 'Vital Organs & Nerves',
      significations: lordMeta.signs[idx] || lordMeta.signs[0] || 'Karmic fruition gate',
      activeGrahasInGate: Array.from(grahaMap.values()),
      moonIngressWindow
    };
  });
}

export function buildHouseLordshipToGateLinks(params: {
  natalLagnaIdx: number;
  natalRashiIdx: number;
  selectedMonth: number;
  flattenedD1: any[];
  transitPlacements: any[];
  monthlyMoonSpans: any[];
  gateDetails: NakshatraGateInfo[];
  adChamberDynamics: ADChamberDynamics;
}): HouseLordshipToGateLink[] {
  const {
    natalLagnaIdx,
    natalRashiIdx,
    selectedMonth,
    flattenedD1,
    transitPlacements,
    monthlyMoonSpans,
    gateDetails,
    adChamberDynamics
  } = params;

  const monthShort = (MONTH_NAMES[selectedMonth] || 'Month').slice(0, 3);
  const links: HouseLordshipToGateLink[] = [];

  for (let hLagna = 1; hLagna <= 12; hLagna++) {
    const signIdx = ((natalLagnaIdx - 1 + (hLagna - 1)) % 12) + 1;
    const hMoon = ((signIdx - natalRashiIdx + 12) % 12) + 1;
    const signMeta = RASHI_LIST_META.find(r => r.index === signIdx) || RASHI_LIST_META[0];
    const cleanSign = cleanEnglishSignName(signMeta.eng);

    const natalOcc = (flattenedD1 || [])
      .filter(p => {
        const norm = (p.rashi_name || '').toLowerCase();
        const sLow = signMeta.eng.toLowerCase();
        const cLow = cleanSign.toLowerCase();
        const match =
          p.house_number === hLagna ||
          norm.includes(cLow) ||
          sLow.includes(norm.slice(0, 4));
        return match && cleanEnglishPlanetName(p.body_name) !== 'Lagna';
      })
      .map(p => `${cleanEnglishPlanetName(p.body_name)}${p.is_retrograde ? '(R)' : ''}`);

    const transitOcc = (transitPlacements || [])
      .filter(t => t.transit_rashi_index === signIdx)
      .map(t => `${cleanEnglishPlanetName(t.graha_key)}${t.is_retrograde ? '(R)' : ''}`);

    const isAdRuled = adChamberDynamics.ruledHouses.some(rh => rh.rashiIndex === signIdx);
    const matchingGate = gateDetails.find(g => g.rashiIndex === signIdx);
    const moonSpan = (monthlyMoonSpans || []).find(m => m.signIndex === signIdx);
    const moonDates = matchingGate?.moonIngressWindow || (moonSpan ? `${monthShort} ${moonSpan.startDay}–${moonSpan.endDay}` : undefined);

    const domainMeta = HOUSE_PORTFOLIO_LABELS[hLagna] || { portfolio: 'Life', label: `House ${hLagna}` };

    links.push({
      houseFromLagna: hLagna,
      houseFromMoon: hMoon,
      rashiName: cleanSign,
      rashiLord: cleanEnglishPlanetName(signMeta.lord),
      portfolioLabel: `${domainMeta.portfolio} • ${domainMeta.label}`,
      natalOccupants: Array.from(new Set(natalOcc)),
      transitOccupants: Array.from(new Set(transitOcc)),
      isActivatedByAdLordship: isAdRuled,
      isActivatedByDeliveringHandGate: !!matchingGate,
      matchingGateNakshatra: matchingGate ? `${matchingGate.nakshatraName} (${matchingGate.rashiName.split(' ')[0]})` : undefined,
      moonIgnitionDates: moonDates
    });
  }

  return links;
}

interface InWindowMoonMatch {
  hasMoonSupport: boolean;
  moonWindowDates?: string;
  timingExplanation: string;
}

function parseIsoDay(isoOrText?: string, fallback: number = 1): number {
  if (!isoOrText) return fallback;
  const isoMatch = isoOrText.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) return Math.max(1, Math.min(31, parseInt(isoMatch[3], 10)));
  const numMatch = isoOrText.match(/(\d{1,2})/);
  return numMatch ? Math.max(1, Math.min(31, parseInt(numMatch[1], 10))) : fallback;
}

function parseRangeDays(rangeStr?: string, defaultStart: number = 1, defaultEnd: number = 30): [number, number] {
  if (!rangeStr) return [defaultStart, defaultEnd];
  const isoMatches = rangeStr.match(/\d{4}-\d{2}-\d{2}/g);
  if (isoMatches && isoMatches.length >= 2) {
    return [parseIsoDay(isoMatches[0], defaultStart), parseIsoDay(isoMatches[1], defaultEnd)];
  }
  if (isoMatches && isoMatches.length === 1) {
    const d = parseIsoDay(isoMatches[0], defaultStart);
    return [d, d];
  }
  return [defaultStart, defaultEnd];
}

function formatMonthDays(monthShort: string, s: number, e: number): string {
  return s === e ? `${monthShort} ${s}` : `${monthShort} ${s}–${e}`;
}

function evaluateInWindowMoonTrigger(params: {
  targetSignIndices: number[];
  windowStartDay: number;
  windowEndDay: number;
  monthlyMoonSpans: any[];
  monthShort: string;
  activeLabel: string;
}): InWindowMoonMatch {
  const { targetSignIndices, windowStartDay, windowEndDay, monthlyMoonSpans, monthShort, activeLabel } = params;
  const uniqueSigns = Array.from(new Set(targetSignIndices.filter(s => s >= 1 && s <= 12)));
  const getSignShort = (idx: number) => {
    const meta = RASHI_LIST_META.find(r => r.index === idx);
    if (!meta) return `Sign ${idx}`;
    const m = meta.eng.match(/\(([^)]+)\)/);
    return m ? m[1] : meta.eng;
  };

  interface Hit {
    startDay: number;
    endDay: number;
    label: string;
  }
  const hits: Hit[] = [];
  const outOfWindowPre: string[] = [];
  const outOfWindowPost: string[] = [];

  for (const sIdx of uniqueSigns) {
    const signLabel = getSignShort(sIdx);
    const oppSignIdx = ((sIdx + 5) % 12) + 1;

    for (const m of monthlyMoonSpans || []) {
      const mStart = Number(m.startDay);
      const mEnd = Number(m.endDay);
      if (isNaN(mStart) || isNaN(mEnd)) continue;

      if (m.signIndex === sIdx) {
        const oStart = Math.max(mStart, windowStartDay);
        const oEnd = Math.min(mEnd, windowEndDay);
        if (oStart <= oEnd) {
          hits.push({
            startDay: oStart,
            endDay: oEnd,
            label: `${formatMonthDays(monthShort, oStart, oEnd)} (Moon in ${signLabel})`
          });
        } else if (mEnd < windowStartDay) {
          outOfWindowPre.push(`${formatMonthDays(monthShort, mStart, mEnd)} (${signLabel})`);
        } else if (mStart > windowEndDay) {
          outOfWindowPost.push(`${formatMonthDays(monthShort, mStart, mEnd)} (${signLabel})`);
        }
      } else if (m.signIndex === oppSignIdx) {
        const oStart = Math.max(mStart, windowStartDay);
        const oEnd = Math.min(mEnd, windowEndDay);
        if (oStart <= oEnd) {
          const moonSignLabel = getSignShort(m.signIndex);
          hits.push({
            startDay: oStart,
            endDay: oEnd,
            label: `${formatMonthDays(monthShort, oStart, oEnd)} (Moon in ${moonSignLabel} 7th-Aspect to ${signLabel})`
          });
        }
      }
    }
  }

  hits.sort((a, b) => a.startDay - b.startDay);
  const dedupLabels = Array.from(new Set(hits.map(h => h.label)));

  const preNote =
    outOfWindowPre.length > 0
      ? ` Prior Moon passage (${outOfWindowPre.join(', ')}) occurred BEFORE ${activeLabel} started.`
      : '';
  const postNote =
    outOfWindowPost.length > 0
      ? ` Later Moon passage (${outOfWindowPost.join(', ')}) falls AFTER ${activeLabel} ends.`
      : '';

  if (dedupLabels.length > 0) {
    const moonWindowDates = dedupLabels.join('; ');
    return {
      hasMoonSupport: true,
      moonWindowDates,
      timingExplanation: `Effort runs across ${activeLabel}, with tangible Moon activation during ${moonWindowDates}.${preNote}${postNote}`
    };
  }

  return {
    hasMoonSupport: false,
    moonWindowDates: undefined,
    timingExplanation: `Background effort/momentum runs during ${activeLabel}, but Moon neither transits nor casts a 7th aspect onto these signs during this active window (no acute Moon spike).${preNote}${postNote}`
  };
}

function buildDeterministicPortfolioCandidates(params: {
  selectedMonth: number;
  selectedYear: number;
  gateDetails: NakshatraGateInfo[];
  gatePerspectives: Record<number, GatePerspective>;
  adChamberDynamics: ADChamberDynamics;
  houseLinks: HouseLordshipToGateLink[];
  vedicSpecialEvents: VedicWindowAnalysis;
  monthlyMoonSpans: any[];
  monthlyGrahaSpans?: any[];
  transitPlacements?: any[];
}): CorrelatedManufacturedEvent[] {
  const {
    selectedMonth,
    selectedYear,
    gateDetails,
    gatePerspectives,
    adChamberDynamics,
    houseLinks,
    vedicSpecialEvents,
    monthlyMoonSpans,
    monthlyGrahaSpans,
    transitPlacements = []
  } = params;

  const monthShort = (MONTH_NAMES[selectedMonth] || 'Month').slice(0, 3);
  const daysInMonth = new Date(selectedYear, selectedMonth + 1, 0).getDate();
  const events: CorrelatedManufacturedEvent[] = [];

  // 1. Direct Nakshatra Gate Events (1-to-3) correlated with Houses & Lordships & in-window Moon overlaps
  gateDetails.forEach((gate, idx) => {
    const link = houseLinks.find(l => l.houseFromLagna === gate.houseFromLagna);
    const persp = gatePerspectives[idx] || 'combined';
    const perspLabel =
      persp === 'lagna'
        ? 'From Lagna (Physical/Anatomy)'
        : persp === 'rashi'
        ? 'From Janma Rashi (Psychological/Fortune)'
        : 'Combined Lagna+Moon';
    const transitingGrahas = gate.activeGrahasInGate.filter(g => g.type !== 'natal');
    const gateGrahaSpans = (monthlyGrahaSpans || []).filter(
      s => s.sign_index === gate.rashiIndex && cleanEnglishPlanetName(s.graha_key) !== 'Moon'
    );
    const wStart = gateGrahaSpans.length > 0 ? Math.min(...gateGrahaSpans.map(s => Number(s.start_day) || 1)) : 1;
    const wEnd = gateGrahaSpans.length > 0 ? Math.max(...gateGrahaSpans.map(s => Number(s.end_day) || daysInMonth)) : daysInMonth;

    const moonMatch = evaluateInWindowMoonTrigger({
      targetSignIndices: [gate.rashiIndex],
      windowStartDay: wStart,
      windowEndDay: wEnd,
      monthlyMoonSpans,
      monthShort,
      activeLabel: gateGrahaSpans.length > 0 ? `${monthShort} ${wStart}–${wEnd} transit` : `${monthShort} 1–${daysInMonth}`
    });

    const hasTransit = transitingGrahas.length > 0;
    const hasMoon = gateGrahaSpans.length > 0
      ? moonMatch.hasMoonSupport
      : (moonMatch.hasMoonSupport || Boolean(gate.moonIngressWindow));
    const effectiveMoonDates = gateGrahaSpans.length > 0
      ? moonMatch.moonWindowDates
      : (moonMatch.moonWindowDates || gate.moonIngressWindow);
    const baseProb = hasTransit && hasMoon ? 84 - idx * 4 : hasMoon ? 66 - idx * 3 : 38;
    const domainMeta = HOUSE_PORTFOLIO_LABELS[gate.houseFromLagna] || { portfolio: 'Life', label: `House ${gate.houseFromLagna}` };

    const grahaDesc =
      gate.activeGrahasInGate.length > 0
        ? gate.activeGrahasInGate.map(g => `${g.name}${g.passageWindow ? ` (${g.passageWindow})` : ''}`).join(', ')
        : 'Empty transit gate (responds strictly during Moon 2.5-day pulse)';

    const chamberAdNote = link?.isActivatedByAdLordship
      ? ` + Direct ${adChamberDynamics.adCleanName} AD Lordship house`
      : '';

    events.push({
      id: `det-gate-${idx + 1}`,
      title: `${gate.nakshatraName} Gate Trigger (${cleanEnglishSignName(gate.rashiName)}): ${domainMeta.portfolio} Activity`,
      portfolio: domainMeta.portfolio,
      probabilityScore: Math.max(25, Math.min(92, baseProb)),
      isHighProbability: baseProb >= 60,
      latencyStatus: hasMoon ? 'acute_moon_triggered' : 'dormant_latent',
      hasMoonSupport: hasMoon,
      moonWindowDates: hasMoon ? effectiveMoonDates : undefined,
      correlatedHousesAndLordships: `Lagna H${gate.houseFromLagna} / Moon H${gate.houseFromRashi} (${cleanEnglishSignName(gate.rashiName)}, Lord: ${link?.rashiLord || 'Lord'})${chamberAdNote}`,
      nakshatraGateTrigger: `Gate ${idx + 1}: ${gate.nakshatraName} [${perspLabel}] • Grahas: ${grahaDesc}`,
      narrative: hasTransit
        ? `${adChamberDynamics.pdCleanName} activates ${gate.nakshatraName} (${gate.significations}; seat: ${gate.anatomicalSeat}) under ${adChamberDynamics.adCleanName} AD (${adChamberDynamics.polarityLabel}). ${moonMatch.timingExplanation}`
        : `${gate.nakshatraName} (${gate.significations}) holds latent receptivity in L${gate.houseFromLagna}/M${gate.houseFromRashi}. ${moonMatch.timingExplanation}`,
      source: 'deterministic_gate_candidate'
    });
  });

  // 1B. Tier-1 Slow-Planet Boundary Ingresses, Adisara Motion & Double Transit (Jupiter + Saturn) Events
  const getTouchesForPlanet = (grahaKey: string, signIdx: number): Array<{ signIdx: number; label: string }> => {
    const out: Array<{ signIdx: number; label: string }> = [{ signIdx, label: 'Occupied' }];
    const opp = ((signIdx + 5) % 12) + 1;
    out.push({ signIdx: opp, label: '7th Aspect' });
    if (grahaKey === 'Jupiter') {
      out.push({ signIdx: ((signIdx + 3) % 12) + 1, label: '5th Aspect' });
      out.push({ signIdx: ((signIdx + 7) % 12) + 1, label: '9th Aspect' });
    } else if (grahaKey === 'Saturn') {
      out.push({ signIdx: ((signIdx + 1) % 12) + 1, label: '3rd Aspect' });
      out.push({ signIdx: ((signIdx + 8) % 12) + 1, label: '10th Aspect' });
    }
    return out;
  };

  const rawSpans = (monthlyGrahaSpans || []).map(s => ({
    grahaKey: cleanEnglishPlanetName(s.graha_key ?? s.grahaKey ?? ''),
    signIdx: Number(s.sign_index ?? s.rashiIndex ?? 0),
    startDay: Number(s.start_day ?? s.startDay ?? 1),
    endDay: Number(s.end_day ?? s.endDay ?? daysInMonth),
    motionType: s.motion_type ?? s.motionType ?? (s.is_retrograde || s.isRetrograde ? 'Vakra' : 'Normal'),
    isRetrograde: Boolean(s.is_retrograde ?? s.isRetrograde)
  }));

  let jupSpans = rawSpans.filter(s => s.grahaKey === 'Jupiter' && s.signIdx > 0);
  let satSpans = rawSpans.filter(s => s.grahaKey === 'Saturn' && s.signIdx > 0);

  if (jupSpans.length === 0) {
    const jt = transitPlacements.find((t: any) => cleanEnglishPlanetName(t.graha_key) === 'Jupiter');
    const jIdx = Number(jt?.transit_rashi_index || 0);
    if (jIdx > 0) {
      jupSpans = [{
        grahaKey: 'Jupiter',
        signIdx: jIdx,
        startDay: 1,
        endDay: daysInMonth,
        motionType: jt.motion_type || (jt.is_retrograde ? 'Vakra' : 'Normal'),
        isRetrograde: Boolean(jt.is_retrograde)
      }];
    }
  }
  if (satSpans.length === 0) {
    const st = transitPlacements.find((t: any) => cleanEnglishPlanetName(t.graha_key) === 'Saturn');
    const sIdx = Number(st?.transit_rashi_index || 0);
    if (sIdx > 0) {
      satSpans = [{
        grahaKey: 'Saturn',
        signIdx: sIdx,
        startDay: 1,
        endDay: daysInMonth,
        motionType: st.motion_type || (st.is_retrograde ? 'Vakra' : 'Normal'),
        isRetrograde: Boolean(st.is_retrograde)
      }];
    }
  }

  const mergeSameSignSpans = (list: typeof rawSpans) => {
    const merged: typeof rawSpans = [];
    for (const item of [...list].sort((a, b) => a.startDay - b.startDay)) {
      const prev = merged[merged.length - 1];
      if (prev && prev.signIdx === item.signIdx && item.startDay <= prev.endDay + 1) {
        prev.endDay = Math.max(prev.endDay, item.endDay);
        if (item.motionType === 'Adisara') prev.motionType = 'Adisara';
        if (item.isRetrograde) prev.isRetrograde = true;
      } else {
        merged.push({ ...item });
      }
    }
    return merged;
  };

  jupSpans = mergeSameSignSpans(jupSpans);
  satSpans = mergeSameSignSpans(satSpans);

  if (jupSpans.length > 0 && satSpans.length > 0) {
    const dayPoints = Array.from(new Set([
      1,
      ...jupSpans.map(s => s.startDay),
      ...jupSpans.map(s => s.endDay),
      ...satSpans.map(s => s.startDay),
      ...satSpans.map(s => s.endDay),
      daysInMonth
    ])).sort((a, b) => a - b);

    const seenDoubleKey = new Set<string>();
    for (let i = 0; i < dayPoints.length; i++) {
      const d = dayPoints[i];
      const jSpan = jupSpans.find(s => d >= s.startDay && d <= s.endDay);
      const sSpan = satSpans.find(s => d >= s.startDay && d <= s.endDay);
      if (!jSpan || !sSpan) continue;
      const wStart = Math.max(jSpan.startDay, sSpan.startDay);
      const wEnd = Math.min(jSpan.endDay, sSpan.endDay);
      if (wStart > wEnd) continue;

      const jTouches = getTouchesForPlanet('Jupiter', jSpan.signIdx);
      const sTouches = getTouchesForPlanet('Saturn', sSpan.signIdx);

      for (const jt of jTouches) {
        const st = sTouches.find(x => x.signIdx === jt.signIdx);
        if (!st) continue;
        const dk = `${jt.signIdx}-${wStart}-${wEnd}`;
        if (seenDoubleKey.has(dk)) continue;
        seenDoubleKey.add(dk);

        const matchedLink = houseLinks.find(l => {
          const rMeta = RASHI_LIST_META.find(r => r.index === jt.signIdx);
          return rMeta && cleanEnglishSignName(rMeta.eng).toLowerCase() === l.rashiName.toLowerCase();
        });
        const signShort = matchedLink?.rashiName || `Sign ${jt.signIdx}`;
        const hL = matchedLink?.houseFromLagna || 1;
        const hM = matchedLink?.houseFromMoon || 1;
        const pMeta = HOUSE_PORTFOLIO_LABELS[hL] || { portfolio: 'Money', label: `House ${hL}` };
        const portfolio = (hM === 2 || hM === 11 || hL === 2 || hL === 11) ? 'Money' : (hL === 10 || hM === 10 ? 'Work' : pMeta.portfolio);

        const activeLabel = `${formatMonthDays(monthShort, wStart, wEnd)}`;
        const moonMatch = evaluateInWindowMoonTrigger({
          targetSignIndices: [jt.signIdx],
          windowStartDay: wStart,
          windowEndDay: wEnd,
          monthlyMoonSpans,
          monthShort,
          activeLabel
        });
        const score = moonMatch.hasMoonSupport ? 86 : 62;

        events.push({
          id: `det-double-transit-${jt.signIdx}-${wStart}`,
          title: `Double Transit Activation: ${signShort} (L${hL}/M${hM}) — Jupiter ${jt.label} + Saturn ${st.label}`,
          portfolio,
          probabilityScore: score,
          isHighProbability: score >= 60,
          latencyStatus: moonMatch.hasMoonSupport ? 'acute_moon_triggered' : 'dormant_latent',
          hasMoonSupport: moonMatch.hasMoonSupport,
          moonWindowDates: moonMatch.moonWindowDates,
          correlatedHousesAndLordships: `Lagna H${hL} / Moon H${hM} (${signShort}, Lord: ${matchedLink?.rashiLord || 'Lord'})`,
          nakshatraGateTrigger: `Double Transit [${activeLabel}] -> ${adChamberDynamics.peakVentingGate}`,
          narrative: `Jupiter (${jt.label}${jSpan.motionType === 'Adisara' ? ', ADISARA' : ''}) + Saturn (${st.label}${sSpan.isRetrograde ? ', Vakra' : ''}) jointly unlock ${pMeta.label} & Moon H${hM}. ${moonMatch.timingExplanation}`,
          source: 'deterministic_gate_candidate'
        });
      }
    }
  }

  (vedicSpecialEvents.boundaryIngresses || []).forEach((ing, idx) => {
    if (!ing.isPriorMonthBoundary && !['Jupiter', 'Saturn', 'Mars', 'Venus', 'Sun'].includes(ing.grahaKey)) return;
    const ingDay = ing.isPriorMonthBoundary ? 1 : parseIsoDay(ing.ingressDate, 1);
    const matchingSpans = rawSpans.filter(
      s => s.grahaKey === ing.grahaKey && s.signIdx === ing.toSignIndex
    );
    const wStart = ing.isPriorMonthBoundary
      ? 1
      : (matchingSpans.length > 0 ? Math.min(...matchingSpans.map(s => s.startDay)) : ingDay);
    const wEnd = matchingSpans.length > 0 ? Math.max(...matchingSpans.map(s => s.endDay)) : daysInMonth;
    const activeLabel = `${formatMonthDays(monthShort, wStart, wEnd)} (${ing.ingressDate})`;

    const targetSigns = ing.grahaKey === 'Jupiter'
      ? [
          ing.toSignIndex,
          ((ing.toSignIndex + 3) % 12) + 1,
          ((ing.toSignIndex + 5) % 12) + 1,
          ((ing.toSignIndex + 7) % 12) + 1
        ]
      : [ing.toSignIndex];

    const moonMatch = evaluateInWindowMoonTrigger({
      targetSignIndices: targetSigns,
      windowStartDay: wStart,
      windowEndDay: wEnd,
      monthlyMoonSpans,
      monthShort,
      activeLabel
    });

    const pMeta = HOUSE_PORTFOLIO_LABELS[ing.toHouseFromLagna] || { portfolio: 'Work', label: `House ${ing.toHouseFromLagna}` };
    const isSlowMajor = ing.grahaKey === 'Jupiter' || ing.grahaKey === 'Saturn' || ing.isPriorMonthBoundary || ing.motionType === 'Adisara';
    const portfolio = ing.toHouseFromMoon === 2 || ing.toHouseFromMoon === 11 || ing.toHouseFromLagna === 2 || ing.toHouseFromLagna === 11
      ? 'Money'
      : (ing.toHouseFromLagna === 10 || ing.toHouseFromMoon === 10 ? 'Work' : pMeta.portfolio);
    const prob = moonMatch.hasMoonSupport ? (isSlowMajor ? 88 : 77) : (isSlowMajor ? 64 : 52);

    const aspectTags = ing.grahaKey === 'Jupiter'
      ? ` + aspects 5th->L${((ing.toHouseFromLagna + 3) % 12) + 1}/M${((ing.toHouseFromMoon + 3) % 12) + 1}, 7th->L${((ing.toHouseFromLagna + 5) % 12) + 1}/M${((ing.toHouseFromMoon + 5) % 12) + 1}, 9th->L${((ing.toHouseFromLagna + 7) % 12) + 1}/M${((ing.toHouseFromMoon + 7) % 12) + 1}`
      : '';
    const cleanToSign = cleanEnglishSignName(ing.toSignName);

    events.push({
      id: `det-ingress-${ing.grahaKey.toLowerCase()}-${idx + 1}`,
      title: `${ing.grahaKey} ${ing.isPriorMonthBoundary ? 'Boundary Shift' : 'Ingress'} -> ${cleanToSign} (L${ing.toHouseFromLagna}/M${ing.toHouseFromMoon})${ing.motionType === 'Adisara' ? ' [ADISARA]' : ''}`,
      portfolio,
      probabilityScore: prob,
      isHighProbability: prob >= 60,
      latencyStatus: moonMatch.hasMoonSupport ? 'acute_moon_triggered' : 'dormant_latent',
      hasMoonSupport: moonMatch.hasMoonSupport,
      moonWindowDates: moonMatch.moonWindowDates,
      correlatedHousesAndLordships: `Lagna H${ing.toHouseFromLagna} / Moon H${ing.toHouseFromMoon} (${cleanToSign})${aspectTags}`,
      nakshatraGateTrigger: `${ing.isPriorMonthBoundary ? 'Prior-Boundary' : 'In-Month'} Ingress (${ing.ingressDate}) -> ${adChamberDynamics.peakVentingGate}`,
      narrative: `${ing.eventImpact} ${moonMatch.timingExplanation}`,
      source: 'deterministic_gate_candidate'
    });
  });

  // 2. Parivartana / Station / Neecha Bhanga Events with STRICT in-window Moon transit & 7th-aspect intersection
  vedicSpecialEvents.parivartanaYogas.forEach((p, idx) => {
    const pStartDay = parseIsoDay(p.startDate, 1);
    const pEndDay = parseIsoDay(p.endDate, daysInMonth);
    const activeLabel = `${formatMonthDays(monthShort, pStartDay, pEndDay)} (${p.startDate} to ${p.endDate})`;
    const moonMatch = evaluateInWindowMoonTrigger({
      targetSignIndices: [p.signAIndex, p.signBIndex],
      windowStartDay: pStartDay,
      windowEndDay: pEndDay,
      monthlyMoonSpans,
      monthShort,
      activeLabel
    });

    const portfolio =
      p.lagnaHouseA === 10 || p.lagnaHouseB === 10 || p.lagnaHouseA === 6 || p.lagnaHouseB === 6
        ? 'Work'
        : p.lagnaHouseA === 2 || p.lagnaHouseB === 2 || p.lagnaHouseA === 11 || p.lagnaHouseB === 11
        ? 'Money'
        : p.lagnaHouseA === 5 || p.lagnaHouseB === 5 || p.lagnaHouseA === 7 || p.lagnaHouseB === 7
        ? 'Love'
        : 'Life';

    const prob = moonMatch.hasMoonSupport ? 88 : 56;

    events.push({
      id: `det-parivartana-${idx + 1}`,
      title: `Parivartana Exchange: ${cleanEnglishPlanetName(p.grahaA)} <-> ${cleanEnglishPlanetName(p.grahaB)} (${p.yogaClass})`,
      portfolio,
      probabilityScore: prob,
      isHighProbability: prob >= 60,
      latencyStatus: moonMatch.hasMoonSupport ? 'acute_moon_triggered' : 'dormant_latent',
      hasMoonSupport: moonMatch.hasMoonSupport,
      moonWindowDates: moonMatch.moonWindowDates,
      correlatedHousesAndLordships: `Lagna H${p.lagnaHouseA} (${p.signAName}) <-> H${p.lagnaHouseB} (${p.signBName}) | ${p.bhavaExchangeSummary} | ${p.lordshipSummary}`,
      nakshatraGateTrigger: `Parivartana (${p.startDate} to ${p.endDate}) vented via ${adChamberDynamics.peakVentingGate}`,
      narrative: `${p.predictedEvents || 'Mutual house & lordship exchange binds actions and outcomes between these two houses.'} ${moonMatch.timingExplanation}`,
      source: 'deterministic_gate_candidate'
    });
  });

  vedicSpecialEvents.sameSignStations.forEach((s, idx) => {
    const link = houseLinks.find(l => l.houseFromLagna === s.houseFromLagna);
    const portfolio = HOUSE_PORTFOLIO_LABELS[s.houseFromLagna]?.portfolio || 'Life';
    const [afterStart, afterEnd] = parseRangeDays(s.afterRange, parseIsoDay(s.stationDate, 14), daysInMonth);
    const activeLabel = `Direct/Post-Station phase ${formatMonthDays(monthShort, afterStart, afterEnd)} (Station ${s.stationDate})`;

    const moonMatch = evaluateInWindowMoonTrigger({
      targetSignIndices: [s.signIndex],
      windowStartDay: afterStart,
      windowEndDay: afterEnd,
      monthlyMoonSpans,
      monthShort,
      activeLabel
    });

    const prob = moonMatch.hasMoonSupport ? 81 : 54;

    events.push({
      id: `det-station-${idx + 1}`,
      title: `${cleanEnglishPlanetName(s.grahaKey)} Turns ${s.turnType} in Same House (${s.signName})`,
      portfolio,
      probabilityScore: prob,
      isHighProbability: prob >= 60,
      latencyStatus: moonMatch.hasMoonSupport ? 'acute_moon_triggered' : 'dormant_latent',
      hasMoonSupport: moonMatch.hasMoonSupport,
      moonWindowDates: moonMatch.moonWindowDates,
      correlatedHousesAndLordships: `Lagna H${s.houseFromLagna} / Moon H${s.houseFromMoon} (${s.signName}, Lord: ${link?.rashiLord || 'Lord'})`,
      nakshatraGateTrigger: `Station Date ${s.stationDate} (Before ${s.beforeRange} -> After ${s.afterRange})`,
      narrative: `${s.summary} ${s.eventImpact} ${moonMatch.timingExplanation}`,
      source: 'deterministic_gate_candidate'
    });
  });

  vedicSpecialEvents.debilitationEvents.forEach((d, idx) => {
    const link = houseLinks.find(l => l.houseFromLagna === d.houseFromLagna);
    const portfolio = HOUSE_PORTFOLIO_LABELS[d.houseFromLagna]?.portfolio || 'Work';
    const dStartDay = parseIsoDay(d.startDate, 1);
    const dEndDay = parseIsoDay(d.endDate, daysInMonth);
    const activeLabel = `${formatMonthDays(monthShort, dStartDay, dEndDay)} (${d.startDate} to ${d.endDate})`;

    const moonMatch = evaluateInWindowMoonTrigger({
      targetSignIndices: [d.signIndex],
      windowStartDay: dStartDay,
      windowEndDay: dEndDay,
      monthlyMoonSpans,
      monthShort,
      activeLabel
    });

    const baseScore = d.neechaBhangaStatus.includes('BHANGA') ? 78 : 66;
    const prob = moonMatch.hasMoonSupport ? baseScore : Math.min(55, baseScore - 20);

    events.push({
      id: `det-neecha-${idx + 1}`,
      title: `${cleanEnglishPlanetName(d.grahaKey)} in ${d.signName}: ${d.neechaBhangaStatus}`,
      portfolio,
      probabilityScore: prob,
      isHighProbability: prob >= 60,
      latencyStatus: moonMatch.hasMoonSupport ? 'acute_moon_triggered' : 'dormant_latent',
      hasMoonSupport: moonMatch.hasMoonSupport,
      moonWindowDates: moonMatch.moonWindowDates,
      correlatedHousesAndLordships: `Lagna H${d.houseFromLagna} / Moon H${d.houseFromMoon} (${d.signName}, Lord: ${link?.rashiLord || 'Lord'})`,
      nakshatraGateTrigger: `${d.neechaBhangaStatus} (${d.cancellationReasons.join('; ') || d.motionState})`,
      narrative: `${d.summary} ${d.predictedEvents} ${moonMatch.timingExplanation}`,
      source: 'deterministic_gate_candidate'
    });
  });

  // 3. Ensure Complete 7-Portfolio Coverage (Work, Money, Love, Health, Life, Friends, Trip)
  const portfolioTemplates: Array<{
    portfolio: string;
    houses: number[];
    title: string;
    narrativeBuilder: (matchingLinks: HouseLordshipToGateLink[]) => string;
  }> = [
    {
      portfolio: 'Work',
      houses: [10, 6],
      title: 'Career Authority, Role Execution & Workload Shift',
      narrativeBuilder: links =>
        `10th Karma (${links[0]?.rashiName}, Lord ${links[0]?.rashiLord}) & 6th Service (${links[1]?.rashiName}) process under ${adChamberDynamics.adCleanName} AD chamber (${adChamberDynamics.polarityLabel}) and vent through ${adChamberDynamics.peakVentingGate}.`
    },
    {
      portfolio: 'Money',
      houses: [2, 11],
      title: 'Liquidity Flow, Settlement & Capital Allocation',
      narrativeBuilder: links =>
        `2nd Dhana (${links[0]?.rashiName}, Lord ${links[0]?.rashiLord}) & 11th Labha (${links[1]?.rashiName}) govern cashflow stability, reimbursements, and strategic savings decisions.`
    },
    {
      portfolio: 'Love',
      houses: [5, 7],
      title: 'Relational Clarity, Attraction & Interpersonal Dialogue',
      narrativeBuilder: links =>
        `5th Purva Punya (${links[0]?.rashiName}, Lord ${links[0]?.rashiLord}) & 7th Kalatra (${links[1]?.rashiName}) clarify emotional expectations, boundaries, or unresolved heart dialogues.`
    },
    {
      portfolio: 'Health',
      houses: [1, 8, 6],
      title: 'Somatic Stress Watch, Gut/Sleep Rhythm & Vitality Pacing',
      narrativeBuilder: links =>
        `Lagna (${links[0]?.rashiName}), 8th (${links[1]?.rashiName}) & 6th (${links[2]?.rashiName}) interact with ${adChamberDynamics.pdCleanName}'s anatomical seats (${gateDetails.map(g => g.anatomicalSeat).join(' / ')}); manage rest around Chandrashtama/Moon pulses.`
    },
    {
      portfolio: 'Life',
      houses: [4, 9],
      title: 'Domestic Sanctuary, Mother & Property/Home Focus',
      narrativeBuilder: links =>
        `4th Sukha (${links[0]?.rashiName}, Lord ${links[0]?.rashiLord}) & 9th Bhagya (${links[1]?.rashiName}) steer household upkeep, family conversations, and fixed asset planning.`
    },
    {
      portfolio: 'Friends',
      houses: [11, 3],
      title: 'Peer Circle Engagement, Social Exchanges & Advisory Support',
      narrativeBuilder: links =>
        `11th Network (${links[0]?.rashiName}, Lord ${links[0]?.rashiLord}) & 3rd Peers (${links[1]?.rashiName}) indicate selective reconnection or practical coordination with trusted associates.`
    },
    {
      portfolio: 'Trip',
      houses: [3, 9, 12],
      title: 'Short Movement, Paperwork Readiness & Long-Distance / Visa Planning',
      narrativeBuilder: links =>
        `3rd Short-Trip (${links[0]?.rashiName}), 9th Long-Journey (${links[1]?.rashiName}) & 12th Foreign (${links[2]?.rashiName}) regulate travel logistics, consular/official documentation, and commuting rhythm.`
    }
  ];

  portfolioTemplates.forEach((tpl, idx) => {
    const alreadyHas = events.some(e => e.portfolio.toLowerCase() === tpl.portfolio.toLowerCase() && e.probabilityScore >= 65);
    const matchedLinks = tpl.houses
      .map(h => houseLinks.find(l => l.houseFromLagna === h))
      .filter((x): x is HouseLordshipToGateLink => Boolean(x));

    const hasTransit = matchedLinks.some(l => l.transitOccupants.length > 0);
    const hasGate = matchedLinks.some(l => l.isActivatedByDeliveringHandGate);
    const hasAdLord = matchedLinks.some(l => l.isActivatedByAdLordship);

    // Intersect Moon transit & 7th aspect strictly with active planetary span in the primary houses
    const targetSigns = matchedLinks.map(l => {
      const meta = RASHI_LIST_META.find(r => cleanEnglishSignName(r.eng).toLowerCase() === l.rashiName.toLowerCase());
      return meta ? meta.index : 0;
    }).filter(x => x > 0);
    const activeSpans = rawSpans.filter(
      s => targetSigns.includes(s.signIdx) && s.grahaKey !== 'Moon'
    );
    const wStart = activeSpans.length > 0 ? Math.min(...activeSpans.map(s => s.startDay)) : 1;
    const wEnd = activeSpans.length > 0 ? Math.max(...activeSpans.map(s => s.endDay)) : daysInMonth;

    const moonMatch = evaluateInWindowMoonTrigger({
      targetSignIndices: targetSigns.slice(0, 1), // Primary portfolio house sign + its 7th aspect
      windowStartDay: wStart,
      windowEndDay: wEnd,
      monthlyMoonSpans,
      monthShort,
      activeLabel: `${monthShort} ${wStart}–${wEnd}`
    });

    const rawScore = alreadyHas
      ? Math.max(40, (hasTransit ? 62 : 44) + (hasAdLord ? 10 : 0))
      : Math.min(84, (hasGate ? 66 : 48) + (hasTransit ? 14 : 0) + (hasAdLord ? 8 : 0));
    const hasMoon = moonMatch.hasMoonSupport;
    const score = hasMoon ? rawScore : Math.min(54, rawScore);

    const housesDesc = matchedLinks
      .map(
        l =>
          `H${l.houseFromLagna}/M${l.houseFromMoon} ${l.rashiName} (Lord: ${l.rashiLord}${
            l.transitOccupants.length ? `; Transit: ${l.transitOccupants.join(', ')}` : ''
          })`
      )
      .join(' + ');

    const gateNote =
      matchedLinks.find(l => l.matchingGateNakshatra)?.matchingGateNakshatra ||
      adChamberDynamics.peakVentingGate;

    events.push({
      id: `det-portfolio-${tpl.portfolio.toLowerCase()}-${idx}`,
      title: tpl.title,
      portfolio: tpl.portfolio,
      probabilityScore: score,
      isHighProbability: score >= 60,
      latencyStatus: hasMoon ? 'acute_moon_triggered' : 'dormant_latent',
      hasMoonSupport: hasMoon,
      moonWindowDates: moonMatch.moonWindowDates,
      correlatedHousesAndLordships: housesDesc,
      nakshatraGateTrigger: `AD Chamber (${adChamberDynamics.adCleanName}) -> Gate: ${gateNote}`,
      narrative: `${tpl.narrativeBuilder(matchedLinks)} ${moonMatch.timingExplanation}`,
      source: 'deterministic_gate_candidate'
    });
  });

  // Sort highest-confidence / Moon-supported events first BEFORE deduplicating by title
  const sorted = [...events].sort((a, b) => {
    if (a.hasMoonSupport !== b.hasMoonSupport) {
      return a.hasMoonSupport ? -1 : 1;
    }
    return b.probabilityScore - a.probabilityScore;
  });

  const seen = new Set<string>();
  return sorted.filter(ev => {
    const k = ev.title.toLowerCase().trim();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export function buildEventManufacturingSnapshot(params: {
  selectedMonth: number;
  selectedYear: number;
  natalLagnaIdx: number;
  natalRashiIdx: number;
  activeDashaHierarchy: {
    mahadasha: string;
    antardasha: string;
    pratyantardasha: string;
    startDate: string;
    endDate: string;
  };
  flattenedD1: any[];
  transitPlacements: any[];
  monthlyMoonSpans: any[];
  monthlyGrahaSpans?: any[];
  overrideMd?: string;
  overrideAd?: string;
  overrideHandKey?: string;
  gatePerspectives?: Record<number, GatePerspective>;
  preSynthesizedEvents?: CorrelatedManufacturedEvent[] | ManufacturedEventItem[];
  preSynthesizedModel?: string;
  vedicSpecialEvents?: VedicWindowAnalysis;
}): EventManufacturingSupersetPayload {
  const selectedMd = normalizeLordKey(params.overrideMd || params.activeDashaHierarchy.mahadasha);
  const selectedAd = normalizeLordKey(params.overrideAd || params.activeDashaHierarchy.antardasha);
  const deliveringHandKey = normalizeLordKey(params.overrideHandKey || params.activeDashaHierarchy.pratyantardasha);
  const deliveringHandClean = cleanEnglishPlanetName(deliveringHandKey);
  const gatePerspectives: Record<number, GatePerspective> = {
    0: params.gatePerspectives?.[0] || 'combined',
    1: params.gatePerspectives?.[1] || 'combined',
    2: params.gatePerspectives?.[2] || 'combined'
  };

  const gateDetails = computeNakshatraGateDetails({
    deliveringHandKey,
    natalLagnaIdx: params.natalLagnaIdx,
    natalRashiIdx: params.natalRashiIdx,
    selectedMonth: params.selectedMonth,
    transitPlacements: params.transitPlacements || [],
    monthlyGrahaSpans: params.monthlyGrahaSpans || [],
    flattenedD1: params.flattenedD1 || [],
    monthlyMoonSpans: params.monthlyMoonSpans || []
  });

  const adChamberDynamics = computeADChamberDynamics({
    adLord: selectedAd,
    pdLord: deliveringHandKey,
    natalLagnaIdx: params.natalLagnaIdx,
    natalRashiIdx: params.natalRashiIdx,
    natalPlacements: params.flattenedD1 || [],
    transitPlacements: params.transitPlacements || [],
    monthlyMoonSpans: params.monthlyMoonSpans || []
  });

  const daysInMonth = new Date(params.selectedYear, params.selectedMonth + 1, 0).getDate();
  const mStr = String(params.selectedMonth + 1).padStart(2, '0');
  const vedicSpecialEvents =
    params.vedicSpecialEvents ||
    analyzeVedicWindowEvents({
      startDateStr: `${params.selectedYear}-${mStr}-01`,
      endDateStr: `${params.selectedYear}-${mStr}-${String(daysInMonth).padStart(2, '0')}`,
      natalLagnaIdx: params.natalLagnaIdx,
      natalRashiIdx: params.natalRashiIdx,
      flattenedNatalD1: (params.flattenedD1 || []).map((p: any) => ({
        body_name: p.body_name || '',
        rashi_name: p.rashi_name || ''
      }))
    });

  const houseLinks = buildHouseLordshipToGateLinks({
    natalLagnaIdx: params.natalLagnaIdx,
    natalRashiIdx: params.natalRashiIdx,
    selectedMonth: params.selectedMonth,
    flattenedD1: params.flattenedD1 || [],
    transitPlacements: params.transitPlacements || [],
    monthlyMoonSpans: params.monthlyMoonSpans || [],
    gateDetails,
    adChamberDynamics
  });

  const deterministicCandidates = buildDeterministicPortfolioCandidates({
    selectedMonth: params.selectedMonth,
    selectedYear: params.selectedYear,
    gateDetails,
    gatePerspectives,
    adChamberDynamics,
    houseLinks,
    vedicSpecialEvents,
    monthlyMoonSpans: params.monthlyMoonSpans || [],
    monthlyGrahaSpans: params.monthlyGrahaSpans || [],
    transitPlacements: params.transitPlacements || []
  });

  const liveRaw = params.preSynthesizedEvents || [];
  const usedLiveEventEngineEvents = liveRaw.length > 0;

  const liveConverted: CorrelatedManufacturedEvent[] = liveRaw.map((item: any, idx: number) => {
    const portfolio = item.portfolio || 'Life';
    const matchingLink =
      houseLinks.find(l => l.portfolioLabel.toLowerCase().startsWith(portfolio.toLowerCase())) ||
      houseLinks[0];
    const fallbackHouseDesc = matchingLink
      ? `Lagna H${matchingLink.houseFromLagna} / Moon H${matchingLink.houseFromMoon} (${matchingLink.rashiName}, Lord: ${matchingLink.rashiLord})`
      : `${adChamberDynamics.adCleanName} AD Chamber H${adChamberDynamics.adNatalHouseFromLagna}`;

    return {
      id: item.id || `live-evt-${idx + 1}`,
      title: item.title,
      portfolio,
      probabilityScore: item.probabilityScore ?? 65,
      isHighProbability: Boolean(item.isHighProbability ?? (item.probabilityScore ?? 65) >= 60),
      latencyStatus:
        item.latencyStatus ||
        (item.hasMoonSupport ? 'acute_moon_triggered' : 'dormant_latent'),
      hasMoonSupport: Boolean(item.hasMoonSupport),
      moonWindowDates: item.hasMoonSupport ? item.moonWindowDates : undefined,
      correlatedHousesAndLordships: item.correlatedHousesAndLordships || fallbackHouseDesc,
      nakshatraGateTrigger: item.nakshatraGateTrigger || item.gateTrigger || adChamberDynamics.peakVentingGate,
      narrative: item.narrative,
      source: 'live_event_engine_llm'
    };
  });

  // Combine live events (if any) with deterministic gate/portfolio events, always placing Moon-supported events at the top
  const combinedMap = new Map<string, CorrelatedManufacturedEvent>();
  for (const ev of [...liveConverted, ...deterministicCandidates]) {
    const key = `${ev.portfolio.toLowerCase()}::${ev.title.toLowerCase().slice(0, 32)}`;
    if (!combinedMap.has(key)) {
      combinedMap.set(key, ev);
    }
  }
  const combinedEvents = Array.from(combinedMap.values())
    .sort((a, b) => {
      if (a.hasMoonSupport !== b.hasMoonSupport) {
        return a.hasMoonSupport ? -1 : 1;
      }
      return b.probabilityScore - a.probabilityScore;
    })
    .slice(0, 24);

  const gates: SupersetNakshatraGateSummary[] = gateDetails.map((g, idx) => ({
    gateIndex: idx + 1,
    nakshatraName: g.nakshatraName,
    rashiIndex: g.rashiIndex,
    rashiName: cleanEnglishSignName(g.rashiName),
    houseFromLagna: g.houseFromLagna,
    houseFromRashi: g.houseFromRashi,
    perspective: gatePerspectives[idx] || 'combined',
    anatomicalSeat: g.anatomicalSeat,
    significations: g.significations,
    moonIngressWindow: g.moonIngressWindow,
    activeGrahasInGate: g.activeGrahasInGate
  }));

  return {
    generatedAt: new Date().toISOString(),
    selectedMd: cleanEnglishPlanetName(selectedMd),
    selectedAd: cleanEnglishPlanetName(selectedAd),
    deliveringHandKey,
    deliveringHandClean,
    adChamberSummary: {
      adCleanName: adChamberDynamics.adCleanName,
      adNatalRashiName: cleanEnglishSignName(adChamberDynamics.adNatalRashiName),
      adNatalHouseFromLagna: adChamberDynamics.adNatalHouseFromLagna,
      adNatalHouseFromRashi: adChamberDynamics.adNatalHouseFromRashi,
      polarityLabel: adChamberDynamics.polarityLabel,
      netScore: adChamberDynamics.netScore,
      peakVentingGate: adChamberDynamics.peakVentingGate,
      atmosphereNarrative: adChamberDynamics.chamberAtmosphereNarrative,
      directOccupants: adChamberDynamics.directOccupants.map(
        o =>
          `${o.cleanName}${o.dignity === 'exalted' ? ' [EXALTED]' : ''} (${
            o.pressurePoints > 0 ? `+${o.pressurePoints}` : o.pressurePoints
          } pts)`
      ),
      incomingAspects: adChamberDynamics.incomingAspects.map(
        a =>
          `${a.cleanName} [${a.aspectLabel} from H${a.sourceHouseFromLagna}] (${
            a.pressurePoints > 0 ? `+${a.pressurePoints}` : a.pressurePoints
          } pts)`
      ),
      ruledHouses: adChamberDynamics.ruledHouses.map(rh => ({
        houseFromLagna: rh.houseFromLagna,
        houseFromRashi: rh.houseFromRashi,
        rashiName: cleanEnglishSignName(rh.rashiName),
        occupants: rh.occupants,
        aspectingGrahas: rh.aspectingGrahas
      }))
    },
    gates,
    houseLordshipToGateLinks: houseLinks,
    candidateOrSynthesizedEvents: combinedEvents,
    usedLiveEventEngineEvents,
    eventEngineModelUsed: params.preSynthesizedModel
  };
}
