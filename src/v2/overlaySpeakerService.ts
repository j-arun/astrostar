import { calculateGrahaDrishti } from '../components/MonthlyTransitView';
import { getGrahaTransitPosition } from '../data/transitEphemeris';
import { cleanNatalPlanetName } from '../services/natalDashaPromiseEngine';
import { runNatalDashaAISynthesis } from '../services/natalDashaPromptBuilder';
import type { MonthlyOverlayCardItem } from './monthlyOverlayEngine';

export type OverlayPredictionProvider = 'gemini_pro' | 'claude_fable';

const OVERLAY_PROVIDER_STORAGE_KEY = 'v2_overlay_prediction_provider';

export function getOverlayPredictionProvider(): OverlayPredictionProvider {
  try {
    const val = localStorage.getItem(OVERLAY_PROVIDER_STORAGE_KEY);
    return val === 'claude_fable' ? 'claude_fable' : 'gemini_pro';
  } catch {
    return 'gemini_pro';
  }
}

export function setOverlayPredictionProvider(provider: OverlayPredictionProvider): void {
  try {
    localStorage.setItem(OVERLAY_PROVIDER_STORAGE_KEY, provider);
  } catch {
    // ignore storage errors
  }
}

export interface IncomingAspectBadge {
  source: string;
  layer: 'T' | 'N';
  relation: string; // e.g. "Conj", "5th", "7th", "3rd", "10th"
  label: string;    // e.g. "T-Jupiter (5th)"
  isKeySlow: boolean;
}

const KEY_SLOW_PLANETS = new Set(['Jupiter', 'Saturn', 'Rahu', 'Ketu']);
const ALL_TRANSIT_PLANETS = ['Jupiter', 'Saturn', 'Rahu', 'Ketu', 'Mars', 'Sun', 'Venus', 'Mercury'] as const;

function shortenAspectRelation(aspectType: string): string {
  const m = aspectType.match(/(\d+(?:st|nd|rd|th))/i);
  return m ? m[1] : aspectType.replace(/aspect/i, '').trim() || 'Asp';
}

/**
 * Computes all incoming transiting AND natal Drishti / conjunctions onto `targetSignIndex`
 * at `refUtcMs`, explicitly highlighting Jupiter, Saturn, Rahu, Ketu, and other planets.
 */
export function computeIncomingAspectsOnSign(params: {
  targetSignIndex: number;
  refUtcMs: number;
  placements: any[];
  natalLagnaIdx: number;
  natalRashiIdx: number;
  excludeTransitGraha: string;
  excludeNatalLord: string;
  includeMoonInTransit?: boolean;
}): IncomingAspectBadge[] {
  const {
    targetSignIndex,
    refUtcMs,
    placements,
    natalLagnaIdx,
    natalRashiIdx,
    excludeTransitGraha,
    excludeNatalLord
  } = params;

  const dt = new Date(refUtcMs);
  const badges: IncomingAspectBadge[] = [];

  // 1. Transiting planets sitting in or aspecting targetSignIndex
  for (const gKey of ALL_TRANSIT_PLANETS) {
    if (gKey.toLowerCase() === excludeTransitGraha.toLowerCase()) continue;
    const pos = getGrahaTransitPosition(gKey, dt, natalLagnaIdx, natalRashiIdx);
    const isKeySlow = KEY_SLOW_PLANETS.has(gKey);
    const retroTag = pos.is_retrograde && gKey !== 'Rahu' && gKey !== 'Ketu' ? 'R' : '';
    if (pos.transit_rashi_index === targetSignIndex) {
      badges.push({
        source: gKey,
        layer: 'T',
        relation: 'Conj',
        label: `T-${gKey}${retroTag ? '(R)' : ''} Conj`,
        isKeySlow
      });
    } else {
      const drishti = calculateGrahaDrishti(pos.transit_rashi_index, gKey);
      const hit = drishti.find(d => d.targetSignIndex === targetSignIndex);
      if (hit) {
        const rel = shortenAspectRelation(hit.aspectType);
        badges.push({
          source: gKey,
          layer: 'T',
          relation: rel,
          label: `T-${gKey}${retroTag ? '(R)' : ''} (${rel})`,
          isKeySlow
        });
      }
    }
  }

  // 2. Natal planets sitting in or aspecting targetSignIndex (mapped via sign index from placements)
  const SIGN_TO_IDX: Record<string, number> = {
    aries: 1, mesham: 1, mesha: 1,
    taurus: 2, rishabam: 2, vrishabha: 2,
    gemini: 3, mithunam: 3, mithuna: 3,
    cancer: 4, katakam: 4, karka: 4,
    leo: 5, simham: 5, simha: 5,
    virgo: 6, kanni: 6, kanya: 6,
    libra: 7, thulam: 7, tula: 7,
    scorpio: 8, viruchigam: 8, vrishchika: 8,
    sagittarius: 9, dhanusu: 9, dhanu: 9,
    capricorn: 10, makaram: 10, makara: 10,
    aquarius: 11, kumbam: 11, kumbha: 11,
    pisces: 12, meenam: 12, meena: 12
  };

  for (const p of placements || []) {
    const cleanName = cleanNatalPlanetName(p?.body_name || '');
    if (!cleanName || cleanName === 'Lagna' || cleanName === 'Ascendant') continue;
    if (cleanName.toLowerCase() === excludeNatalLord.toLowerCase()) continue;
    const rawSign = String(p?.rashi_name || '').toLowerCase();
    let signIdx = 0;
    for (const [k, v] of Object.entries(SIGN_TO_IDX)) {
      if (rawSign.includes(k)) {
        signIdx = v;
        break;
      }
    }
    if (!signIdx) continue;
    const isKeySlow = KEY_SLOW_PLANETS.has(cleanName);
    if (signIdx === targetSignIndex) {
      badges.push({
        source: cleanName,
        layer: 'N',
        relation: 'Conj',
        label: `N-${cleanName} Conj`,
        isKeySlow
      });
    } else {
      const drishti = calculateGrahaDrishti(signIdx, cleanName);
      const hit = drishti.find(d => d.targetSignIndex === targetSignIndex);
      if (hit) {
        const rel = shortenAspectRelation(hit.aspectType);
        badges.push({
          source: cleanName,
          layer: 'N',
          relation: rel,
          label: `N-${cleanName} (${rel})`,
          isKeySlow
        });
      }
    }
  }

  // Sort: key slow transiting first, then other transiting, then key slow natal, then others
  return badges.sort((a, b) => {
    if (a.layer !== b.layer) return a.layer === 'T' ? -1 : 1;
    if (a.isKeySlow !== b.isKeySlow) return a.isKeySlow ? -1 : 1;
    return a.source.localeCompare(b.source);
  });
}

export function pickReferenceUtcMsForOverlay(
  item: MonthlyOverlayCardItem,
  year: number,
  month: number,
  starMoonOn: boolean,
  trioOn: boolean
): number {
  if (trioOn && item.trioHits.length > 0) {
    return (item.trioHits[0].startUtcMs + item.trioHits[0].endUtcMs) / 2;
  }
  if (starMoonOn && item.moonAssociations.length > 0) {
    return (item.moonAssociations[0].startUtcMs + item.moonAssociations[0].endUtcMs) / 2;
  }
  if (starMoonOn && item.starHits.length > 0) {
    return (item.starHits[0].startUtcMs + item.starHits[0].endUtcMs) / 2;
  }
  const midDay = Math.round((item.startDay + item.endDay) / 2);
  return Date.UTC(year, month, midDay, 6, 30, 0);
}

function stripMarkdownForSpeech(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, '')
    .replace(/[#*_`>~]+/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface OverlaySpeakerVerdictResult {
  success: boolean;
  text: string;
  providerUsed: OverlayPredictionProvider;
  modeLabel: string;
  error?: string;
}

export async function runOverlaySpeakerVerdict(params: {
  item: MonthlyOverlayCardItem;
  monthName: string;
  year: number;
  starMoonOn: boolean;
  trioOn: boolean;
  incomingAspects: IncomingAspectBadge[];
  providerId?: OverlayPredictionProvider;
  abortSignal?: AbortSignal;
}): Promise<OverlaySpeakerVerdictResult> {
  const {
    item,
    monthName,
    year,
    starMoonOn,
    trioOn,
    incomingAspects,
    abortSignal
  } = params;

  const providerId = params.providerId || getOverlayPredictionProvider();

  const hasTrio = item.trioHits.length > 0;
  const hasMoonLink = item.moonAssociations.length > 0;
  const hasStarHit = item.starHits.length > 0;

  let modeLabel = 'Sign Overlay';
  let moonContextLine = 'Moon state: Not actively toggled (focus on the core planet-over-natal-lord overlay).';

  if (trioOn && hasTrio) {
    modeLabel = 'Trio Same-Star Combo';
    const w = item.trioHits[0];
    moonContextLine = `TRIO SAME-STAR COMBO ACTIVE: Transiting ${item.graha} + Transiting ${w.phase} Moon + Natal ${item.lord} ALL occupy exact Nakshatra ${w.nakshatraName} together (${w.compactRange} IST).`;
  } else if (trioOn && !hasTrio) {
    modeLabel = 'No Trio · Star Check';
    moonContextLine = `Trio switch is ON, but Moon does NOT share ${item.natalNakshatra || 'that natal star'} at the same time with ${item.graha} (${hasMoonLink ? `Moon only has a house-level ${item.moonAssociations[0].label} link: ${item.moonAssociations[0].compactRange}` : 'no Moon link in this crossing window'}).`;
  } else if (starMoonOn && hasMoonLink) {
    modeLabel = 'Star + Moon Link';
    const m = item.moonAssociations[0];
    moonContextLine = `STAR + MOON HOUSE LINK ACTIVE: While ${item.graha} crosses natal ${item.lord}'s star (${item.natalNakshatra || 'exact Nakshatra'}), transiting ${m.phase} Moon enters via ${m.label} (${m.moonSignName}, ${m.nakshatras.join('→')}) during ${m.compactRange} IST.`;
  } else if (starMoonOn && hasStarHit) {
    modeLabel = 'Star Trigger · No Moon';
    moonContextLine = `Star + Moon switch is ON: ${item.graha} crosses natal ${item.lord}'s exact star ${item.natalNakshatra} (${item.starHits[0].compactRange} IST), WITHOUT Moon sitting in or 7th-aspecting the house during that crossing.`;
  } else if (starMoonOn && !hasStarHit) {
    modeLabel = 'Sign Only · No Star Hit';
    moonContextLine = `Star + Moon switch is ON: ${item.graha} sits in ${item.natalSignName} this month (${monthName} ${item.startDay}–${item.endDay}) without crossing natal ${item.lord}'s exact star ${item.natalNakshatra || ''}.`;
  }

  const transitingAsp = incomingAspects.filter(a => a.layer === 'T').map(a => a.label);
  const natalAsp = incomingAspects.filter(a => a.layer === 'N').map(a => a.label);
  const slowFocusNames = ['Jupiter', 'Saturn', 'Rahu', 'Ketu'];
  const keySlowCheck = slowFocusNames
    .map(name => {
      const hits = incomingAspects.filter(a => a.source === name);
      return hits.length > 0 ? `${name}: ${hits.map(h => `${h.layer}-${h.relation}`).join(', ')}` : `${name}: none`;
    })
    .join(' | ');

  const systemInstruction =
    'You are a concise Classical Parashara Vedic astrologer speaking directly to a user listening via audio. Speak in plain, calm, natural English sentences—NO markdown, NO asterisks, NO bullet points, NO headings, NO jargon overload. Keep the entire spoken readout to 3 to 4 crisp sentences (70–95 words max) so it sounds effortless aloud.';

  const prompt = [
    `Overlay Readout (${monthName} ${year}):`,
    `- Active Role: ${item.role} lord ${item.lord} (Natal sign: ${item.natalSignName}, House H${item.houseFromLagna} from Lagna / M${item.houseFromMoon} from Moon, Bhava: ${item.houseFromLagnaName}).`,
    `- Natal Star of ${item.lord}: ${item.natalNakshatra || 'unknown'}${item.natalPada ? ` Pada ${item.natalPada}` : ''}${item.natalNakshatraLord ? ` (Lord: ${item.natalNakshatraLord})` : ''}.`,
    `- Transiting Planet: ${item.graha}${item.hasRetrograde ? ' (Retrograde)' : ''} in ${item.natalSignName} (${monthName} ${item.startDay}–${item.endDay}).`,
    `- Active Switch State (${modeLabel}): ${moonContextLine}`,
    `- Key Slow Aspects on ${item.natalSignName}: ${keySlowCheck}`,
    `- All Transiting Aspects on ${item.natalSignName}: ${transitingAsp.length > 0 ? transitingAsp.join(', ') : 'None'}`,
    `- All Natal Aspects on ${item.natalSignName}: ${natalAsp.length > 0 ? natalAsp.join(', ') : 'None'}`,
    '',
    'Deliver a direct spoken verdict covering:',
    '1. Whether this combination creates karmic friction/pressure or supports the natal promise of the active lord.',
    '2. How Moon facilitates this (or explicitly note if it unfolds without Moon).',
    '3. How incoming aspects—especially Jupiter, Saturn, Rahu, or Ketu if present—soften, amplify, or block this combo.',
    '4. One practical thing to keep in mind during this exact window.'
  ].join('\n');

  const res = await runNatalDashaAISynthesis({
    providerId,
    prompt,
    systemInstruction,
    abortSignal
  });

  if (!res.success) {
    return {
      success: false,
      text: '',
      providerUsed: providerId,
      modeLabel,
      error: res.error || 'Could not generate overlay readout.'
    };
  }

  return {
    success: true,
    text: stripMarkdownForSpeech(res.answerMarkdown),
    providerUsed: providerId,
    modeLabel
  };
}
