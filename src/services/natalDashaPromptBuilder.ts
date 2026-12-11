/**
 * Transit-Free "Original Heartbeat" Natal Master Prompt Builder & Multi-LLM Runner.
 *
 * Includes ALL natal chart layers (Rules, Conventions, Lordships, House Lords, D1, D9,
 * Shadbala, SAV/BAV, Sodhya Pindas, Yogas, Doshas, Jaimini 7-Karaka/KK/Arudhas, 6-Aspect Karakas,
 * ALL Divisional Vargas D2..D30/D60) + Selected MD -> AD -> All 9 Sequential PDs + Focus Question.
 *
 * Contains ZERO transit (Gochara) data.
 */

import {
  CALIBRATED_ASHTAKAVARGA_001ME,
  SHADBALA_STRENGTHS_001ME,
  isChartSignature001ME
} from '../data/vargaAndStrengthData';
import { persistLLMPromptLog } from '../services/llm/adapters';
import { getPreferredGeminiModel } from '../services/llm/geminiModels';
import { LLM_PROVIDERS, LLMProviderId } from '../services/llm/types';
import {
  LifetimeNatalEvaluation,
  LifetimeWindowCandidate,
  NATAL_ASPECT_ORDER,
  NATAL_ASPECT_SPECS,
  NatalAspectId,
  NatalDashaPromiseEvaluation,
  NatalMdOption,
  NatalPlacementRow,
  cleanNatalPlanetName,
  cleanNatalSignName
} from './natalDashaPromiseEngine';
import { PdWindowTransitOverlayEvaluation } from './pdTransitOverlayEngine';

export type NatalDashaLevelScope = 'md' | 'ad' | 'pd' | 'pd_transit_overlay' | 'all_levels' | 'general_lifetime';

export interface NatalDashaPromptResult {
  prompt: string;
  systemInstruction: string;
  scope: NatalDashaLevelScope;
  scopeLabel: string;
  pdIndex?: number;
  sectionSummary: Array<{ tag: string; label: string; lines: number }>;
  charCount: number;
  approxTokens: number;
  zeroTransitsVerified: boolean;
}

export interface NatalDashaAiSynthesisResult {
  success: boolean;
  cancelled?: boolean;
  answerMarkdown: string;
  providerUsed: LLMProviderId;
  modelUsed: string;
  executionTimeMs: number;
  promptSent: string;
  systemInstruction: string;
  tokenTelemetry?: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
  };
  error?: string;
}

const SIGN_NAMES_EN = [
  'Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo',
  'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces'
];

const SIGN_PRIMARY_LORD: Record<number, string> = {
  1: 'Mars', 2: 'Venus', 3: 'Mercury', 4: 'Moon',
  5: 'Sun', 6: 'Mercury', 7: 'Venus', 8: 'Mars',
  9: 'Jupiter', 10: 'Saturn', 11: 'Saturn', 12: 'Jupiter'
};

export function buildNatalDashaMasterPrompt(params: {
  evaluation: NatalDashaPromiseEvaluation;
  rawPlacements: NatalPlacementRow[];
  focusQuestion?: string;
  aspectFilter?: NatalAspectId | 'all';
  scope?: NatalDashaLevelScope;
  pdIndex?: number;
}): NatalDashaPromptResult {
  const {
    evaluation,
    rawPlacements,
    focusQuestion,
    aspectFilter = 'all',
    scope = 'all_levels',
    pdIndex
  } = params;

  const focusedPd =
    scope === 'pd'
      ? evaluation.pdWalkthrough.find(item => item.pdOption.index === (pdIndex ?? 1)) || evaluation.pdWalkthrough[0]
      : undefined;

  const mdLord = evaluation.selectedMd.cleanMdLord;
  const adLord = evaluation.selectedAd.cleanAdLord;
  const pdLord = focusedPd?.pdSummary.planet || '';

  // === [ADDON: NATAL_V1_START] (Zero-PII guard & [BIRTH_ORIGIN] masking for NV1-* profiles) ===
  const isPiiStripped = Boolean(evaluation.profile.is_pii_stripped || String(evaluation.personId).startsWith('NV1-'));
  const redactBirthBoundary = isPiiStripped && evaluation.profile.redact_birth_boundary !== false;
  const firstMdId = evaluation.selectedMd.index === 1;
  const firstAdId = firstMdId && evaluation.selectedAd.index === 1;
  const mdStartDisplay = redactBirthBoundary && firstMdId ? '[BIRTH_ORIGIN]' : evaluation.selectedMd.startDate;
  const adStartDisplay = redactBirthBoundary && firstAdId ? '[BIRTH_ORIGIN]' : evaluation.selectedAd.startDate;
  // === [ADDON: NATAL_V1_END] ===

  const scopeLabel =
    scope === 'md'
      ? `${mdLord} Mahadasha (${mdStartDisplay} to ${evaluation.selectedMd.endDate})`
      : scope === 'ad'
      ? `${mdLord} MD > ${adLord} Antardasha (${adStartDisplay} to ${evaluation.selectedAd.endDate})`
      : scope === 'pd' && focusedPd
      ? `PD #${focusedPd.pdOption.index}: ${pdLord} inside ${mdLord}–${adLord} (${
          redactBirthBoundary && firstAdId && focusedPd.pdOption.index === 1 ? '[BIRTH_ORIGIN]' : focusedPd.pdOption.startDate
        } to ${focusedPd.pdOption.endDate})`
      : `${mdLord} MD > ${adLord} AD + All 9 PDs`;

  const cleanQuestion = (focusQuestion || '').replace(/[\r\n]+/g, ' ').trim();
  const effectiveQuestion = cleanQuestion
    ? cleanQuestion
    : scope === 'md'
    ? `Write a complete Mahadasha Natal Promise Report for ${mdLord} Mahadasha (${mdStartDisplay} to ${evaluation.selectedMd.endDate}) across Career, Finance, Love, Family, Health, and Litigations, plus how its Antardasha sub-cycles unfold (purely natal, zero transits).`
    : scope === 'ad'
    ? `Write a complete Antardasha Natal Promise Report for ${mdLord} MD > ${adLord} AD (${adStartDisplay} to ${evaluation.selectedAd.endDate}) across Career, Finance, Love, Family, Health, and Litigations, summarizing the arc across its 9 Pratyantardashas (purely natal, zero transits).`
    : scope === 'pd' && focusedPd
    ? `Write a focused Pratyantardasha Natal Promise Report for PD #${focusedPd.pdOption.index} (${pdLord}, ${
        redactBirthBoundary && firstAdId && focusedPd.pdOption.index === 1 ? '[BIRTH_ORIGIN]' : focusedPd.pdOption.startDate
      } to ${focusedPd.pdOption.endDate}, ${focusedPd.pdOption.totalDays} days) operating inside ${mdLord} MD > ${adLord} AD across Career, Finance, Love, Family, Health, and Litigations (purely natal, zero transits).`
    : aspectFilter === 'all'
    ? `Give a complete Natal + Dasha-Bhukti promise reading for ${mdLord} MD > ${adLord} AD and all 9 Pratyantardashas across Career, Finance, Love, Family, Health, and Litigations (purely natal, zero transits).`
    : `Evaluate ${NATAL_ASPECT_SPECS[aspectFilter].label} across ${mdLord} MD > ${adLord} AD and walk sequentially through all 9 Pratyantardashas using natal charts & Dasha-Bhukti only.`;

  const lagnaIdx = evaluation.lagnaIdx;
  const moonIdx = evaluation.moonIdx;
  const is001 = evaluation.personId === '001ME' || isChartSignature001ME(lagnaIdx, moonIdx, rawPlacements);

  const systemInstruction =
    'You are a Classical Parashara & Jaimini Vedic Astrologer. Evaluate ONLY the natal chart promise (D1, D9, Divisional Vargas D2..D30/D60, SAV/BAV, Shadbala, Yogas/Doshas, Jaimini) and the selected Mahadasha, Antardasha, and Pratyantardashas. Do NOT invent or assume Gochara transits—state clearly that external delivery timing/intensity depends on planetary transits elsewhere.';

  // 1. [RULES] (Transit-Free Natal Dasha Promise Laws)
  const rulesText = [
    'R0:NATAL_ONLY_LAW: Analyze strictly Natal Charts (D1, D9, Divisional Vargas D2..D30) + Vimshottari MD/AD/PD timelines provided below. ZERO Gochara transits are supplied or permitted in reasoning; explicitly note that transits govern external timing & magnitude.',
    'R1:HOUSE_NOTATION: D1 uses L#(house from D1 Lagna) and M#(house from Natal Moon) together; H# is strictly for D9 Navamsa and Divisional Charts (D2..D30).',
    'R2:DASHA_DELIVERY_CHAIN: Mahadasha (MD) sets macro karma & primary agenda; Antardasha (AD) channels MD through MD-AD Sambandha (1/5/9 harmony, 4/7/10 Kendra drive, 3/11 Upachaya, 6/8 Shadashtaka testing, 2/12 Dwirdwadasha cost) and dispositor/aspect ties; each of the 9 Pratyantardashas (PD) fires sequentially along that MD-AD corridor.',
    'R3:ASPECT_ROUTING: Route each of the 6 life aspects through both D1 Bhava/Karaka and confirming Vargas — Career(L10/L6/L11 + D10), Finance(L2/L11/L5/L9/L4 + D2/D11/D4), Love/Marriage(L7/L5/L11/L12 + D9/D7/D30), Family(L4/L2/L5/L9 + D4/D12/D7/D16), Health(L1/L6/L8/L12 + D6/D8/D27/D30), Litigations/Disputes(L6/L8/L12/L9/L7 + D6/D8/D30/D4).',
    'R4:FOCUS_QUESTION_DIRECTNESS: When a specific Focus Question is asked (e.g. marriage timing, litigation risk, career change within the chosen MD/AD/PD), answer Yes/Likely/Conditional/Unlikely directly up front with exact D1+D9+Varga proof.'
  ].join('\n');

  // 2. [CONVENTIONS]
  const conventionsText = [
    'Notation: L#=House from D1 Lagna | M#=House from Janma Rashi(Moon) | H#=Divisional House from that Varga Lagna',
    'Strengths: SAV>=28 Strong, 25-27 Neutral, <25 Friction | Shadbala>=1.00 Strong/<1.00 Weak | NB=Neecha Bhanga | R=Retrograde | Comb=Combust',
    'Calibration: Cite real planetary house seats, lordships, aspects, and Vargas directly from this dataset; never fabricate data.'
  ].join('\n');

  // 3. [PERSON] (Astronomical chart anchors only — zero RefID, DOB, or Age)
  const personBlock = `Lagna:${evaluation.lagnaSign} (L1) | JanmaRashi:${evaluation.moonSign} (M1) | JanmaStar:${evaluation.janmaStar} | StartingDasha:${evaluation.profile.starting_dasha_lord || 'N/A'}`;

  // 4. [LORDSHIPS] & 5. [HOUSE LORDS]
  const lordshipEntries = ['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn'].map(p => {
    const s = evaluation.planetsD1[p];
    return `${p}:L${s.ownedHousesL.join(',L')}(M${s.ownedHousesM.join(',M')})`;
  }).join(' | ');

  const houseLordEntries: string[] = [];
  for (let h = 1; h <= 12; h++) {
    const signIdx = ((lagnaIdx + h - 2) % 12) + 1;
    const lord = SIGN_PRIMARY_LORD[signIdx];
    const lm = evaluation.planetsD1[lord];
    const tags: string[] = [];
    if (lm?.isRetro) tags.push('R');
    if (lm?.dignity === 'Own' || lm?.dignity === 'Exalted' || lm?.dignity?.startsWith('Debil')) tags.push(lm.dignity);
    if (lm?.hasNeechaBhanga) tags.push('NB');
    if (lm?.isCombust) tags.push('Comb');
    houseLordEntries.push(`L${h}:${lord}@L${lm?.hLagna || '?'}(M${lm?.hMoon || '?'})${tags.length ? `[${tags.join(',')}]` : ''}`);
  }

  // 6. [D1]
  const d1RowsFiltered = rawPlacements.filter(r => !r.chart_type || r.chart_type === 'D1');
  const d1Lines = d1RowsFiltered.map(r => {
    const pName = cleanNatalPlanetName(r.body_name);
    const sName = cleanNatalSignName(r.rashi_name);
    if (pName === 'Lagna' || pName === 'Mandi') {
      const sIdx = SIGN_NAMES_EN.findIndex(x => x === sName) + 1 || lagnaIdx;
      const hL = r.house_number || (((sIdx - lagnaIdx + 12) % 12) + 1);
      const hM = ((sIdx - moonIdx + 12) % 12) + 1;
      return `${pName} | ${sName} | L${hL}/M${hM} | ${r.degree_sputa || '-'} | ${r.nakshatra_name || '-'} P${r.pada || 1}`;
    }
    const p = evaluation.planetsD1[pName];
    if (!p) return `${pName} | ${sName}`;
    const flags: string[] = [];
    if (p.isRetro) flags.push('R');
    if (p.dignity) flags.push(p.dignity);
    if (p.hasNeechaBhanga) flags.push(`NB(${p.neechaBhangaReasons.join('; ')})`);
    if (p.isCombust) flags.push(`Comb(${p.combustGapStr})`);
    if (p.conjunctWith.length) flags.push(`Conj:${p.conjunctWith.join(',')}`);
    if (p.aspectTargetsL.length) flags.push(`AspL:${p.aspectTargetsL.map(h => `L${h}`).join(',')}`);
    return `${p.planet} | ${p.signName} | L${p.hLagna}/M${p.hMoon} | ${p.degStr} | ${p.nakshatra} P${p.pada} | Nat:${p.functionalNature}${flags.length ? ` | ${flags.join(', ')}` : ''}`;
  });

  // 7. [D9]
  const d9Lines = ['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn', 'Rahu', 'Ketu'].map(g => {
    const p = evaluation.planetsD1[g];
    const flags: string[] = [];
    if (p.d9Dignity) flags.push(p.d9Dignity);
    if (p.isVargottama) flags.push('Vargottama');
    if (p.isRetro) flags.push('R');
    return `${g} | ${p.d9Sign} | H${p.d9House}${flags.length ? ` | ${flags.join(', ')}` : ''}`;
  });

  // 8. [SHADBALA]
  // === [ADDON: NATAL_V1_START] ===
  const activeShadbala = is001 ? SHADBALA_STRENGTHS_001ME : (evaluation.shadbalaEntries || []);
  const shadbalaLines = activeShadbala.length > 0
    ? activeShadbala.map(
        s => `${s.planet} ${s.ratio.toFixed(2)} (${s.total.toFixed(1)}/${s.required}, ${s.percent.toFixed(1)}% ${s.status}) | Sth:${s.sthana.toFixed(1)}, Dig:${s.dig.toFixed(1)}, Kaa:${s.kaala.toFixed(1)}, Che:${s.cheshta.toFixed(1)}, Nai:${s.naisargika.toFixed(1)}, Dri:${s.drik.toFixed(1)} | Ishta:${s.ishtaPhala.toFixed(1)}, Kashta:${s.kashtaPhala.toFixed(1)} | Vimsopaka: Shadvarga ${s.shadvargaVimsopaka}(${s.shadvargaAmsa}), Shodashavarga ${s.shodashavargaVimsopaka}(${s.shodashavargaAmsa})`
      )
    : ['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn'].map(g => {
        const p = evaluation.planetsD1[g];
        return `${g} | D1:${p.dignity}${p.hasNeechaBhanga ? '+NB' : ''}${p.isCombust ? '+Comb' : ''}${p.isRetro ? '+Vakra' : ''} | D9:H${p.d9House}${p.isVargottama ? '(Vargottama)' : p.d9Dignity ? `(${p.d9Dignity})` : ''} | Nat:${p.functionalNature}`;
      });
  // === [ADDON: NATAL_V1_END] ===

  // 9. [SAV] & [BAV] & [PINDAS]
  const savOverview = [...evaluation.ashtakavarga.allHousesOverview].sort((a, b) => a.houseNumber - b.houseNumber);
  const savLine = `${savOverview.map(s => `L${s.houseNumber}:${s.points}`).join(', ')} | Sum:${evaluation.ashtakavarga.savTotalSum}`;

  const bavRows: string[] = [];
  if (evaluation.ashtakavarga.bavByPlanet) {
    for (const pl of ['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn']) {
      const pMap = evaluation.ashtakavarga.bavByPlanet[pl];
      if (!pMap) continue;
      let total = 0;
      const cols: string[] = [];
      for (let h = 1; h <= 12; h++) {
        const sIdx = ((lagnaIdx + h - 2) % 12) + 1;
        const pts = pMap[sIdx] ?? 0;
        total += pts;
        cols.push(`L${h}:${pts}`);
      }
      bavRows.push(`${pl}(${total}): ${cols.join(', ')}`);
    }
  }
  // === [ADDON: NATAL_V1_START] ===
  const activeSodhyaPindas = is001 ? CALIBRATED_ASHTAKAVARGA_001ME.sodhyaPindas : (evaluation.sodhyaPindas || []);
  const pindasLine = activeSodhyaPindas.length > 0
    ? activeSodhyaPindas.map(p => `${p.planet}: R${p.rasiPinda}+G${p.grahaPinda}=${p.sodhyaPinda}(${p.pct}%)`).join(' | ')
    : 'Sodhya Pindas: Computed dynamically from D1 BAV when calibrated table unavailable';
  // === [ADDON: NATAL_V1_END] ===

  // 10. [YOGAS] & [DOSHAS]
  const yd = evaluation.yogasAndDoshas;
  const yogasLine = [
    yd.rajaYogas.length ? `Raja Yogas (${yd.rajaYogas.length}): ${yd.rajaYogas.map(y => `${y.name} [${y.participants.join(',')}] (${y.condition})`).join(' | ')}` : 'Raja Yogas: None',
    yd.generalYogas.length ? `General Yogas (${yd.generalYogas.length}): ${yd.generalYogas.map(y => `${y.name} (${y.condition})`).join(' | ')}` : 'General Yogas: None'
  ].join('\n');
  const doshasLine = yd.doshas.length
    ? yd.doshas.map(d => `${d.name} (${d.status}): ${d.reasons.join('; ')}`).join('\n')
    : 'None detected';

  // 11. [JAIMINI]
  const jaiminiLine = [
    `7-Karaka: ${evaluation.jaiminiKarakas.map(k => `${k.rank}:${k.planet}(${k.degStr} L${k.hL}/M${k.hM})`).join(' | ')}`,
    `${evaluation.karakamsa ? `KK:${evaluation.karakamsa.signName}(D1 L${evaluation.karakamsa.hL}/M${evaluation.karakamsa.hM}, D9 H${evaluation.karakamsa.hD9})` : 'KK:N/A'} | ${evaluation.arudhas.map(a => `${a.label}:${a.signName}(L${a.hL}/M${a.hM})`).join(', ')}`
  ].join('\n');

  // 12. [KARAKAS] (All 6 Aspects)
  const karakaLine = NATAL_ASPECT_ORDER.map(id => {
    const sp = NATAL_ASPECT_SPECS[id];
    return `${sp.shortLabel}: ${sp.houses.map(h => `L${h}`).join(',')}, Vargas:${sp.vargas.join('/')}, Karakas:${sp.karakas.join(',')}`;
  }).join('\n');

  // 13. ALL DIVISIONAL VARGAS (D2..D144)
  // === [ADDON: NATAL_V1_START] ===
  const defaultVargaOrder = ['D2', 'D3', 'D4', 'D6', 'D7', 'D8', 'D10', 'D11', 'D12', 'D16', 'D20', 'D24', 'D27', 'D30', 'D60'];
  const dynamicVargaCodes = Object.keys(evaluation.vargas || {}).filter(c => c !== 'D1' && c !== 'D9');
  const vargaCodesToEmit = Array.from(new Set([...defaultVargaOrder, ...dynamicVargaCodes]));
  // === [ADDON: NATAL_V1_END] ===
  const vargaBlocks: string[] = [];
  for (const code of vargaCodesToEmit) {
    const vc = evaluation.vargas[code];
    if (!vc) continue;
    const occupiedRows = vc.houses
      .filter(h => h.planets.length > 0)
      .map(h => `H${h.house} ${h.sign}:${h.planets.map(p => cleanNatalPlanetName(p)).join(',')}`)
      .join(' | ');
    vargaBlocks.push(`[VARGA ${vc.code} ${vc.name.toUpperCase()}]\nLagna: ${vc.lagnaSign} ${vc.lagnaDeg} | ${occupiedRows}`);
  }

  // 14. [DASHA BHUKTI NATAL PROMISE] — ZERO TRANSITS (Scoped by MD / AD / PD / All)
  const md = evaluation.mdSummary;
  const ad = evaluation.adSummary;
  const baselineLines = NATAL_ASPECT_ORDER.map(id => {
    const b = evaluation.baselineAspects[id];
    return `- ${b.label}: ${b.score}% [${b.band}] — ${b.verdict} | ${b.focusHousesSummary}`;
  }).join('\n');

  const mdAspectLines = NATAL_ASPECT_ORDER.map(id => {
    const m = evaluation.mdAspects[id];
    return `- ${m.label}: ${m.score}% (${m.tone}) — ${m.verdict} | ${m.rationale}`;
  }).join('\n');

  const adAspectLines = NATAL_ASPECT_ORDER.map(id => {
    const a = evaluation.adAspects[id];
    return `- ${a.label}: ${a.score}% (${a.tone}) — ${a.verdict} | ${a.rationale}`;
  }).join('\n');

  const mdAdRoadmapLines = evaluation.selectedMd.antardashas
    .map(
      subAd =>
        `#${subAd.index} ${mdLord}-${subAd.cleanAdLord} AD (${
          redactBirthBoundary && firstMdId && subAd.index === 1 ? '[BIRTH_ORIGIN]' : subAd.startDate
        }..${subAd.endDate}, ${subAd.totalDays}d)`
    )
    .join('\n');

  const pdWalkLines = evaluation.pdWalkthrough
    .map(item => {
      const p = item.pdSummary;
      const aspShort = NATAL_ASPECT_ORDER.map(id => `${NATAL_ASPECT_SPECS[id].shortLabel}:${item.aspectEvaluations[id].score}%`).join(' ');
      const noteStr = item.pdOption.savedNote ? ` | RecordedNote:"${item.pdOption.savedNote}"` : '';
      const pdS = redactBirthBoundary && firstAdId && item.pdOption.index === 1 ? '[BIRTH_ORIGIN]' : item.pdOption.startDate;
      return `#${item.pdOption.index} ${pdS}..${item.pdOption.endDate} (${item.pdOption.totalDays}d) PD:${p.planet} [L${p.hLagna}/M${p.hMoon}, ${p.dignity || 'Neutral'}, owns L${p.ownedHousesL.join('/L') || 'Node'}] | LinkAD:${item.linkToAd.patternLabel} | LinkMD:${item.linkToMd.patternLabel} | Vargas:${item.vargaHighlights.join(', ')} | Aspects:[${aspShort}]${noteStr}`;
    })
    .join('\n');

  let dashaScopeHeader = '';
  let dashaBlock = '';
  let outputStructure = '';

  if (scope === 'md') {
    dashaScopeHeader = `SCOPE: MAHADASHA LEVEL ONLY — ${mdLord} Mahadasha (${mdStartDisplay} to ${evaluation.selectedMd.endDate})`;
    dashaBlock = [
      dashaScopeHeader,
      `Selected MD: ${mdLord} (${mdStartDisplay} to ${evaluation.selectedMd.endDate}, ${evaluation.selectedMd.totalDays} days) — Seat L${md.hLagna}/M${md.hMoon} ${md.signName}, Nat:${md.functionalNature}, Dignity:${md.dignity}${md.hasNeechaBhanga ? '+NB' : ''}${md.isCombust ? '+Comb' : ''}${md.isRetro ? ' [R]' : ''}, D9 H${md.d9House} ${md.d9Sign}, SAV:${md.savAtSeat}, Owns L${md.ownedHousesL.join('/L') || 'Node'}`,
      `Natal Baseline (6 Aspects):\n${baselineLines}`,
      `${mdLord} Mahadasha Deterministic Baseline (6 Aspects):\n${mdAspectLines}`,
      `Antardasha Roadmap Inside ${mdLord} Mahadasha:\n${mdAdRoadmapLines}`
    ].join('\n\n');

    outputStructure = [
      'Respond in clean, well-structured Markdown prose & tables (NO JSON fences). Strictly DO NOT mention or invent any Gochara transits.',
      `### 1. Executive Verdict for ${mdLord} Mahadasha (${mdStartDisplay} to ${evaluation.selectedMd.endDate})`,
      'Answer any Focus Question directly up front (Yes/Likely/Conditional/Unlikely) and summarize the core karmic agenda of this Mahadasha using D1 (L#/M#), D9 (H#), Shadbala, SAV, Yogas/Doshas, and Vargas.',
      '### 2. Six-Aspect Mahadasha Promise Report (Career, Finance, Love, Family, Health, Litigations)',
      'Dedicate a clear verdict + astrological proof (citing specific D1/D9/Varga seats and lordships) for EACH of the 6 life aspects during this Mahadasha.',
      `### 3. Key Antardasha Phases Inside ${mdLord} MD`,
      'Highlight which Antardashas within this Mahadasha act as peak delivery windows vs testing/frictional corridors based on natal Sambandha.',
      '### 4. Transit (Gochara) Delivery Disclaimer',
      'Close with a brief 2-line reminder that this reading reflects structural Natal + Mahadasha promise only, and exact external timing/amplitude is governed by Gochara transits.'
    ].join('\n');
  } else if (scope === 'ad') {
    dashaScopeHeader = `SCOPE: ANTARDASHA LEVEL — ${mdLord} MD > ${adLord} AD (${adStartDisplay} to ${evaluation.selectedAd.endDate})`;
    dashaBlock = [
      dashaScopeHeader,
      `Parent MD: ${mdLord} (${mdStartDisplay} to ${evaluation.selectedMd.endDate}) — Seat L${md.hLagna}/M${md.hMoon} ${md.signName}, Nat:${md.functionalNature}, Dignity:${md.dignity}${md.hasNeechaBhanga ? '+NB' : ''}, D9 H${md.d9House}, Owns L${md.ownedHousesL.join('/L') || 'Node'}`,
      `Selected AD: ${adLord} (${adStartDisplay} to ${evaluation.selectedAd.endDate}, ${evaluation.selectedAd.totalDays} days) — Seat L${ad.hLagna}/M${ad.hMoon} ${ad.signName}, Nat:${ad.functionalNature}, Dignity:${ad.dignity}${ad.hasNeechaBhanga ? '+NB' : ''}, D9 H${ad.d9House}, SAV:${ad.savAtSeat}, Owns L${ad.ownedHousesL.join('/L') || 'Node'}`,
      `MD-AD Sambandha: ${evaluation.mdAdSambandha.summary} (${evaluation.mdAdSambandha.patternLabel}, ${evaluation.mdAdSambandha.friendshipLabel})`,
      `Natal Baseline (6 Aspects):\n${baselineLines}`,
      `MD–AD Deterministic Scores (6 Aspects):\n${adAspectLines}`,
      `All 9 Sequential PDs inside ${mdLord} MD > ${adLord} AD:\n${pdWalkLines}`
    ].join('\n\n');

    outputStructure = [
      'Respond in clean, well-structured Markdown prose & tables (NO JSON fences). Strictly DO NOT mention or invent any Gochara transits.',
      `### 1. Executive Verdict for ${mdLord}–${adLord} Antardasha (${adStartDisplay} to ${evaluation.selectedAd.endDate})`,
      'Answer any Focus Question directly up front and explain how the Antardasha lord channels the Mahadasha through their D1/D9 Sambandha.',
      '### 2. Six-Aspect Antardasha Promise Breakdown',
      'Provide clear verdicts and natal D1+D9+Varga reasoning for Career, Finance, Love, Family, Health, and Litigations.',
      `### 3. How the 9 Pratyantardashas Unfold Inside ${mdLord}–${adLord}`,
      'Summarize the chronological arc across all 9 PDs (peak opening/harvest PDs vs sensitive/caution PDs with exact dates).',
      '### 4. Transit (Gochara) Delivery Disclaimer',
      'Close with a brief 2-line reminder that this reading reflects structural Natal + Antardasha promise only, and exact external timing/amplitude is governed by Gochara transits.'
    ].join('\n');
  } else if (scope === 'pd' && focusedPd) {
    const p = focusedPd.pdSummary;
    const focusedPdStart = redactBirthBoundary && firstAdId && focusedPd.pdOption.index === 1 ? '[BIRTH_ORIGIN]' : focusedPd.pdOption.startDate;
    const pdAspectLines = NATAL_ASPECT_ORDER.map(id => {
      const ev = focusedPd.aspectEvaluations[id];
      return `- ${NATAL_ASPECT_SPECS[id].label}: ${ev.score}% (${ev.tone}) — ${ev.verdict} | ${ev.rationale}`;
    }).join('\n');

    dashaScopeHeader = `SCOPE: PRATYANTARDASHA LEVEL — PD #${focusedPd.pdOption.index}: ${p.planet} (${focusedPdStart} to ${focusedPd.pdOption.endDate}, ${focusedPd.pdOption.totalDays} days) inside ${mdLord} MD > ${adLord} AD`;
    dashaBlock = [
      dashaScopeHeader,
      `Parent Corridor: ${mdLord} MD (${mdStartDisplay}..${evaluation.selectedMd.endDate}) > ${adLord} AD (${adStartDisplay}..${evaluation.selectedAd.endDate}) | MD-AD Sambandha: ${evaluation.mdAdSambandha.patternLabel}`,
      `Focused PD #${focusedPd.pdOption.index}: ${p.planet} (${focusedPdStart} to ${focusedPd.pdOption.endDate}, ${focusedPd.pdOption.totalDays} days) — Seat L${p.hLagna}/M${p.hMoon} ${p.signName}, Nat:${p.functionalNature}, Dignity:${p.dignity || 'Neutral'}${p.hasNeechaBhanga ? '+NB' : ''}${p.isCombust ? '+Comb' : ''}${p.isRetro ? ' [R]' : ''}, D9 H${p.d9House} ${p.d9Sign}, SAV:${p.savAtSeat}, Owns L${p.ownedHousesL.join('/L') || 'Node'}`,
      `PD Ties: Link to AD(${adLord}): ${focusedPd.linkToAd.patternLabel} (${focusedPd.linkToAd.friendshipLabel}) | Link to MD(${mdLord}): ${focusedPd.linkToMd.patternLabel} (${focusedPd.linkToMd.friendshipLabel})`,
      `PD Divisional Varga Highlights: ${focusedPd.vargaHighlights.join(' | ')}`,
      focusedPd.pdOption.savedNote
        ? `Recorded Human Observation on This PD (Rating ${focusedPd.pdOption.savedRating ?? 'N/A'}/10): "${focusedPd.pdOption.savedNote}"`
        : 'Recorded Human Observation: None saved',
      `Natal Baseline (6 Aspects):\n${baselineLines}`,
      `Focused PD #${focusedPd.pdOption.index} (${p.planet}) 6-Aspect Deterministic Scores:\n${pdAspectLines}`
    ].join('\n\n');

    outputStructure = [
      'Respond in clean, well-structured Markdown prose & tables (NO JSON fences). Strictly DO NOT mention or invent any Gochara transits.',
      `### 1. Focused Verdict for PD #${focusedPd.pdOption.index}: ${p.planet} (${focusedPdStart} to ${focusedPd.pdOption.endDate})`,
      `Directly state what ${p.planet} Pratyantardasha activates inside the ${mdLord}–${adLord} corridor (and answer any Focus Question directly up front), citing D1 (L#/M#), D9 (H#), PD–AD & PD–MD Sambandha, and Divisional Vargas.`,
      '### 2. Six-Aspect PD Window Report (Career, Finance, Love, Family, Health, Litigations)',
      'Deliver sharp, concrete natal-dasha expectations for EACH of the 6 aspects during these specific days.',
      '### 3. Practical Focus & Caution Markers for This PD Window',
      'List 2–3 key opportunities and 1–2 natal friction points to watch in this PD window (reminding that final external timing depends on Gochara transits).'
    ].join('\n');
  } else {
    dashaScopeHeader = `SCOPE: FULL CORRIDOR — ${mdLord} MD > ${adLord} AD + ALL 9 PDs`;
    dashaBlock = [
      dashaScopeHeader,
      `Selected MD: ${mdLord} (${mdStartDisplay} to ${evaluation.selectedMd.endDate}) — Seat L${md.hLagna}/M${md.hMoon} ${md.signName}, Nat:${md.functionalNature}, Dignity:${md.dignity}${md.hasNeechaBhanga ? '+NB' : ''}, D9 H${md.d9House}, Owns L${md.ownedHousesL.join('/L') || 'Node'}`,
      `Selected AD: ${adLord} (${adStartDisplay} to ${evaluation.selectedAd.endDate}) — Seat L${ad.hLagna}/M${ad.hMoon} ${ad.signName}, Nat:${ad.functionalNature}, Dignity:${ad.dignity}${ad.hasNeechaBhanga ? '+NB' : ''}, D9 H${ad.d9House}, Owns L${ad.ownedHousesL.join('/L') || 'Node'}`,
      `MD-AD Sambandha: ${evaluation.mdAdSambandha.summary}`,
      `Natal Baseline (6 Aspects):\n${baselineLines}`,
      `MD-AD Summary (6 Aspects):\n${adAspectLines}`,
      `All 9 Sequential PDs inside ${mdLord} MD > ${adLord} AD:\n${pdWalkLines}`
    ].join('\n\n');

    outputStructure = [
      'Respond in clean, well-structured Markdown prose & tables (NO JSON fences). Strictly DO NOT mention or invent any Gochara transits.',
      '### 1. Direct Answer to Focus Question',
      'Answer the user question directly first with explicit D1 (L#/M#), D9 (H#), relevant Divisional Varga (D2..D30), Yoga/Dosha, and MD/AD/PD proof (name exact PD date windows).',
      '### 2. Natal Chart Baseline Promise (All 6 Aspects)',
      'Summarize inherent natal promise for Career, Finance, Love, Family, Health, and Litigations.',
      `### 3. ${mdLord} Mahadasha & ${adLord} Antardasha Synthesis`,
      'Explain MD agenda, MD-AD Sambandha, and deliver clear verdicts across all 6 aspects for this AD window.',
      '### 4. Sequential Pratyantardasha (PD 1–9) Natal Walkthrough',
      'Walk chronologically through ALL 9 PDs with exact date ranges, stating how each PD shifts Career, Finance, Love, Family, Health, and Litigations.',
      '### 5. Transit (Gochara) Delivery Disclaimer',
      'Close with a brief 2-line reminder that this reading reflects structural Natal + Dasha-Bhukti promise only, and exact external timing/amplitude is governed by Gochara transits.'
    ].join('\n');
  }

  const baseSections: Array<{ tag: string; label: string; body: string }> = [
    { tag: '[RULES]', label: 'Natal + Dasha-Bhukti Reasoning Rules (Zero Transits)', body: rulesText },
    { tag: '[CONVENTIONS]', label: 'House & Calibration Conventions', body: conventionsText },
    { tag: '[PERSON]', label: 'Chart Coordinates & Birth Balance', body: personBlock },
    { tag: '[LORDSHIPS]', label: 'D1 House Lordships (L# / M#)', body: lordshipEntries },
    { tag: '[HOUSE LORDS]', label: 'L1..L12 Placement Lookup', body: houseLordEntries.join(' | ') },
    { tag: '[D1]', label: 'D1 Natal Rashi Chart', body: d1Lines.join('\n') },
    { tag: '[D9]', label: 'D9 Navamsha Chart', body: d9Lines.join('\n') },
    { tag: '[SHADBALA]', label: 'Planetary Strengths & Vimsopaka', body: shadbalaLines.join('\n') },
    { tag: '[SAV]', label: 'Sarvashtakavarga (337 Bindus)', body: savLine },
    { tag: '[BAV]', label: '7-Planet Bhinnashtakavarga', body: bavRows.join('\n') || 'BAV unavailable' },
    { tag: '[PINDAS]', label: 'Sodhya Pindas', body: pindasLine },
    { tag: '[YOGAS]', label: 'Validated D1 Yogas', body: yogasLine },
    { tag: '[DOSHAS]', label: 'D1 Doshas & Afflictions', body: doshasLine },
    { tag: '[JAIMINI]', label: 'Jaimini 7-Karaka, Karakamsa & Arudhas', body: jaiminiLine },
    { tag: '[KARAKAS]', label: '6-Aspect House, Varga & Karaka Routing', body: karakaLine },
    { tag: '[VARGAS D2..D60]', label: `All Divisional Charts (${vargaBlocks.length} Charts)`, body: vargaBlocks.join('\n') },
    { tag: '[DASHA BHUKTI NATAL PROMISE]', label: scopeLabel, body: dashaBlock }
  ];

  const sections: Array<{ tag: string; label: string; body: string }> = [
    ...baseSections,
    { tag: '[OUTPUT STRUCTURE]', label: 'Required Output Structure', body: outputStructure },
    { tag: '[FOCUS QUESTION]', label: 'User Dasha Question', body: effectiveQuestion }
  ];

  const prompt = sections.map(s => `${s.tag === '[VARGAS D2..D60]' ? '' : `${s.tag}\n`}${s.body}`).join('\n\n');

  const sectionSummary = sections.map(s => ({
    tag: s.tag,
    label: s.label,
    lines: s.body.split('\n').length
  }));

  return {
    prompt,
    systemInstruction,
    scope,
    scopeLabel,
    pdIndex: focusedPd?.pdOption.index,
    sectionSummary,
    charCount: prompt.length,
    approxTokens: Math.round(prompt.length / 4),
    zeroTransitsVerified: !prompt.includes('[LUNAR]') && !prompt.includes('[TRIGGER WINDOWS]') && !prompt.includes('GOCHARA')
  };
}

export interface NatalDashaFollowUpContext {
  targetProviderLabel: string;
  priorPredictionMarkdown: string;
  alternatePrediction?: {
    providerLabel: string;
    markdown: string;
  };
  priorFollowUps?: Array<{
    question: string;
    answerMarkdown: string;
  }>;
}

export function buildNatalDashaFollowUpPrompt(params: {
  evaluation: NatalDashaPromiseEvaluation;
  rawPlacements: NatalPlacementRow[];
  followUpQuestion: string;
  aspectFilter?: NatalAspectId | 'all';
  scope?: NatalDashaLevelScope;
  pdIndex?: number;
  followUpContext: NatalDashaFollowUpContext;
}): NatalDashaPromptResult {
  const {
    evaluation,
    rawPlacements,
    followUpQuestion,
    aspectFilter = 'all',
    scope = 'ad',
    pdIndex,
    followUpContext
  } = params;

  const baseResult = buildNatalDashaMasterPrompt({
    evaluation,
    rawPlacements,
    focusQuestion: followUpQuestion,
    aspectFilter,
    scope,
    pdIndex
  });

  // Preserve all natal + dasha sections up to [DASHA BHUKTI NATAL PROMISE], replacing [OUTPUT STRUCTURE] & [FOCUS QUESTION]
  const outputMarker = '\n\n[OUTPUT STRUCTURE]\n';
  const markerIdx = baseResult.prompt.indexOf(outputMarker);
  const coreNatalAndDashaPrompt = markerIdx >= 0 ? baseResult.prompt.slice(0, markerIdx) : baseResult.prompt;

  const extraBlocks: Array<{ tag: string; label: string; body: string }> = [
    {
      tag: `[PRIOR DELIVERED PREDICTION — ${followUpContext.targetProviderLabel.toUpperCase()}]`,
      label: `Prior ${followUpContext.targetProviderLabel} Prediction`,
      body: followUpContext.priorPredictionMarkdown.trim()
    }
  ];

  if (followUpContext.alternatePrediction?.markdown?.trim()) {
    extraBlocks.push({
      tag: `[COMPANION PREDICTION — ${followUpContext.alternatePrediction.providerLabel.toUpperCase()}]`,
      label: `Companion ${followUpContext.alternatePrediction.providerLabel} Prediction`,
      body: followUpContext.alternatePrediction.markdown.trim()
    });
  }

  if (followUpContext.priorFollowUps && followUpContext.priorFollowUps.length > 0) {
    const historyBody = followUpContext.priorFollowUps
      .map((turn, idx) => `Follow-Up #${idx + 1} Q: ${turn.question}\nFollow-Up #${idx + 1} A:\n${turn.answerMarkdown.trim()}`)
      .join('\n\n---\n\n');
    extraBlocks.push({
      tag: '[PRIOR FOLLOW-UP CONVERSATION]',
      label: `Prior Follow-Up Turns (${followUpContext.priorFollowUps.length})`,
      body: historyBody
    });
  }

  const followUpOutputStructure = [
    'Respond in clean, well-structured Markdown prose & comparison tables (NO JSON fences). Strictly DO NOT mention or invent any Gochara transits.',
    '### 1. Direct Answer & Relative Impact Verdict',
    'Directly answer the follow-up question in the context of the Prior Delivered Prediction above. Explicitly quantify or rank relative impact (e.g., High / Moderate / Minor / Negligible, and Net Gain vs Friction %) across the relevant aspects or placements.',
    '### 2. Why the Chart Weights This Way (Natal & Dasha Evidence)',
    'Trace exact D1 (L#/M#), D9 (H#), Shadbala/SAV, Yoga/Dosha, and Divisional Varga (D2..D30) drivers explaining why one factor outweighs another in this period.',
    '### 3. Practical Relative Comparison & Takeaways',
    'Summarize what matters most vs least during this Dasha window (and note briefly that Gochara transits govern final external trigger timing).'
  ].join('\n');

  extraBlocks.push(
    { tag: '[OUTPUT STRUCTURE]', label: 'Follow-Up Impact Structure', body: followUpOutputStructure },
    { tag: '[FOLLOW-UP QUESTION]', label: 'User Follow-Up Question', body: followUpQuestion.trim() }
  );

  const fullPrompt = [
    coreNatalAndDashaPrompt,
    ...extraBlocks.map(b => `${b.tag}\n${b.body}`)
  ].join('\n\n');

  const baseCoreSummary = baseResult.sectionSummary.filter(
    s => s.tag !== '[OUTPUT STRUCTURE]' && s.tag !== '[FOCUS QUESTION]'
  );

  const sectionSummary = [
    ...baseCoreSummary,
    ...extraBlocks.map(b => ({
      tag: b.tag,
      label: b.label,
      lines: b.body.split('\n').length
    }))
  ];

  return {
    ...baseResult,
    prompt: fullPrompt,
    sectionSummary,
    charCount: fullPrompt.length,
    approxTokens: Math.round(fullPrompt.length / 4),
    zeroTransitsVerified:
      !fullPrompt.includes('[LUNAR]') && !fullPrompt.includes('[TRIGGER WINDOWS]') && !fullPrompt.includes('GOCHARA')
  };
}

function formatLifetimeCandidateLine(rank: number, item: LifetimeWindowCandidate): string {
  const statusTag =
    item.horizon === 'active'
      ? 'ACTIVE NOW'
      : item.horizon === 'upcoming'
      ? 'UPCOMING'
      : 'PAST / ELAPSED (Ranked Last)';
  const pdList = item.topPds
    .map(
      p =>
        `PD#${p.pdIndex} ${p.pdLord} (${p.startDate}..${p.endDate}, ${p.score}%${p.isPast ? ' [PAST]' : ''})`
    )
    .join(' | ');
  return `#${rank} [${statusTag}] ${item.mdLord} MD > ${item.adLord} AD (${item.startDate}..${item.endDate}, ${item.totalDays}d) => ${item.score}% | ${item.sambandhaLabel} | ${item.vargaNote} | Proof: ${item.rationale}${pdList ? ` | Top PDs: ${pdList}` : ''}`;
}

/**
 * Transit-Free Lifetime General Natal Prompt Builder (Irrespective of any single selected Dasha-Bhukti).
 * Feeds ALL natal artifacts + complete Vimshottari MD -> AD -> PD life-stream,
 * strictly enforcing Upcoming/Active windows FIRST by % and Past/Elapsed windows LAST.
 */
export function buildNatalLifetimeGeneralPrompt(params: {
  evaluation: NatalDashaPromiseEvaluation;
  rawPlacements: NatalPlacementRow[];
  dashaTree: NatalMdOption[];
  lifetimeEval: LifetimeNatalEvaluation;
  focusQuestion?: string;
}): NatalDashaPromptResult {
  const { evaluation, rawPlacements, dashaTree, lifetimeEval, focusQuestion } = params;

  // Reuse the complete 16 natal chart sections built by buildNatalDashaMasterPrompt
  const baseMaster = buildNatalDashaMasterPrompt({
    evaluation,
    rawPlacements,
    scope: 'ad',
    aspectFilter: 'all'
  });

  const marker = '\n\n[DASHA BHUKTI NATAL PROMISE]\n';
  const markerIdx = baseMaster.prompt.indexOf(marker);
  const natalCorePrompt = markerIdx >= 0 ? baseMaster.prompt.slice(0, markerIdx) : baseMaster.prompt;

  const isPiiStripped = Boolean(evaluation.profile.is_pii_stripped || String(evaluation.personId).startsWith('NV1-'));
  const redactBirthBoundary = isPiiStripped && evaluation.profile.redact_birth_boundary !== false;
  const cleanQuestion = (focusQuestion || '').replace(/[\r\n]+/g, ' ').trim();
  const isDefaultGeneral = !cleanQuestion;

  const effectiveQuestion = cleanQuestion
    ? cleanQuestion
    : 'Give a complete Lifetime General Natal Prediction irrespective of any single Dasha-Bhukti: cover Marriage, Buying a House/Property, Career & Wealth peaks, and Entire-Life Watch-Out Periods. Provide Top 3-4 highest-possibility windows with % scores and exact PD sub-windows (Upcoming/Active FIRST by %, Past/Elapsed LAST).';

  const lifetimeSystemInstruction =
    'You are a Classical Parashara & Jaimini Vedic Astrologer conducting a LIFETIME NATAL PROMISE ANALYSIS across the entire Vimshottari life-stream. Use ONLY the complete natal artifacts (D1, D9, Divisional Vargas D2..D60, Shadbala, SAV/BAV, Yogas/Doshas, Jaimini) and the full lifetime MD/AD/PD dataset provided. Strictly ZERO Gochara transits may be invented or assumed. Enforce the mandatory ordering rule: Upcoming/Active windows (endDate >= Reference Date) MUST appear FIRST sorted by highest %, and Past/Elapsed windows (endDate < Reference Date, including childhood) MUST be placed LAST—even if a past window has a higher raw %. Always list exact Pratyantardasha (PD) sub-windows inside each window.';

  const natalBaselineSummary = NATAL_ASPECT_ORDER.map(id => {
    const b = evaluation.baselineAspects[id];
    return `- ${b.label}: ${b.score}% [${b.band}] — ${b.verdict} | ${b.focusHousesSummary} | ${b.vargaSummary}`;
  }).join('\n');

  const mdOverviewLines = dashaTree
    .map(m => {
      const mStart = redactBirthBoundary && m.index === 1 ? '[BIRTH_ORIGIN]' : m.startDate;
      const status = m.endDate < lifetimeEval.referenceDateIso ? 'PAST' : m.startDate <= lifetimeEval.referenceDateIso ? 'ACTIVE' : 'UPCOMING';
      return `MD#${m.index} ${m.cleanMdLord} (${mStart}..${m.endDate}) [${status}]`;
    })
    .join(' | ');

  const topMarriageBlock = lifetimeEval.top4WithPastLast.marriage
    .map((w, i) => formatLifetimeCandidateLine(i + 1, w))
    .join('\n');
  const topHouseBlock = lifetimeEval.top4WithPastLast.house
    .map((w, i) => formatLifetimeCandidateLine(i + 1, w))
    .join('\n');
  const topWatchOutBlock = lifetimeEval.top4WithPastLast.watchout
    .map((w, i) => formatLifetimeCandidateLine(i + 1, w))
    .join('\n');
  const topCareerBlock = lifetimeEval.top4WithPastLast.career
    .map((w, i) => formatLifetimeCandidateLine(i + 1, w))
    .join('\n');
  const topFinanceBlock = lifetimeEval.top4WithPastLast.finance
    .map((w, i) => formatLifetimeCandidateLine(i + 1, w))
    .join('\n');

  const fullStreamLines = lifetimeEval.chronologicalAds
    .map(ad => {
      const st = ad.horizon === 'active' ? 'ACTIVE' : ad.horizon === 'upcoming' ? 'UPCOMING' : 'PAST';
      const bestMarPd = ad.topMarriagePds[0]
        ? `${ad.topMarriagePds[0].pdLord}(${ad.topMarriagePds[0].startDate}..${ad.topMarriagePds[0].endDate},${ad.topMarriagePds[0].score}%)`
        : '-';
      const bestHousePd = ad.topHousePds[0]
        ? `${ad.topHousePds[0].pdLord}(${ad.topHousePds[0].startDate}..${ad.topHousePds[0].endDate},${ad.topHousePds[0].score}%)`
        : '-';
      const bestWatchPd = ad.topWatchOutPds[0]
        ? `${ad.topWatchOutPds[0].pdLord}(${ad.topWatchOutPds[0].startDate}..${ad.topWatchOutPds[0].endDate},${ad.topWatchOutPds[0].score}%)`
        : '-';
      return `[${st}] ${ad.mdLord}-${ad.adLord} (${ad.startDate}..${ad.endDate}) [${ad.sambandhaLabel}] | Mar:${ad.marriageScore}%[PD:${bestMarPd}] House:${ad.houseScore}%[PD:${bestHousePd}] Car:${ad.careerScore}% Fin:${ad.financeScore}% Risk:${ad.watchOutScore}%[PD:${bestWatchPd}]`;
    })
    .join('\n');

  const lifetimeStreamBody = [
    `REFERENCE TODAY DATE: ${lifetimeEval.referenceDateIso}`,
    `MANDATORY ORDERING LAW (UPCOMING-FIRST / PAST-LAST): Always rank UPCOMING or ACTIVE windows (endDate >= ${lifetimeEval.referenceDateIso}) FIRST by highest % probability. Place PAST / ELAPSED / CHILDHOOD windows (endDate < ${lifetimeEval.referenceDateIso}) LAST at the bottom of any Top 3-4 list—EVEN IF a past period had a higher raw % score. Every recommended window MUST also cite its key Pratyantardasha (PD) sub-windows with exact dates and %.`,
    `Full Life Mahadasha Spine:\n${mdOverviewLines}`,
    `Complete Natal Baseline (6 Aspects + Property & Watch-Out):\n${natalBaselineSummary}\n- Buying a House / Fixed Property: ${lifetimeEval.houseBaselineSummary}\n- Watch-Out Vulnerability Baseline: ${lifetimeEval.watchOutBaselineSummary}`,
    `Pre-Ranked Top 4 Marriage / Partnership Candidates (Upcoming First, Past Last + PD Sub-Windows):\n${topMarriageBlock}`,
    `Pre-Ranked Top 4 Buying a House / Property Candidates (Upcoming First, Past Last + PD Sub-Windows):\n${topHouseBlock}`,
    `Pre-Ranked Top 4 Entire-Life Watch-Out / Caution Candidates (Upcoming First, Past Last + PD Sub-Windows):\n${topWatchOutBlock}`,
    `Pre-Ranked Top 4 Career Peak Candidates (Upcoming First, Past Last + PD Sub-Windows):\n${topCareerBlock}`,
    `Pre-Ranked Top 4 Wealth & Finance Candidates (Upcoming First, Past Last + PD Sub-Windows):\n${topFinanceBlock}`,
    `Complete Chronological Life-Stream MD -> AD Matrix (${lifetimeEval.chronologicalAds.length} Periods):\n${fullStreamLines}`
  ].join('\n\n');

  const outputStructure = isDefaultGeneral
    ? [
        'Respond in clean, well-structured Markdown prose & tables (NO JSON fences). Strictly DO NOT mention or invent any Gochara transits.',
        'MANDATORY RULE: For every Top 3-4 list below, put UPCOMING / ACTIVE periods FIRST (highest % first), and put PAST / ELAPSED periods LAST—even if a past period has a higher %. Always name exact MD > AD dates AND exact PD sub-windows with % inside every period.',
        '### 1. Lifetime Natal Promise Summary (All Natal Artifacts, Zero Transits)',
        'Summarize overall structural promise from D1, D9, Divisional Vargas (D4, D7, D9, D10, D2/D11), Shadbala, SAV/BAV, Yogas/Doshas & Jaimini.',
        '### 2. Top 3-4 Windows for Marriage & Partnership (% Possibility + PD Sub-Windows)',
        'Provide a ranked Markdown table + brief proof for the top 3-4 windows (Upcoming/Active FIRST by %, Past/Elapsed LAST even if higher %), showing Status, MD > AD & Dates, Exact Top PD Sub-Windows & Dates, % Possibility, and D1/D9/D7 proof.',
        '### 3. Top 3-4 Windows for Buying a House / Property (% Possibility + PD Sub-Windows)',
        'Provide a ranked Markdown table + brief proof citing D1 L4/L2/L11, D4 (Chaturthamsa), and property karakas (Upcoming/Active FIRST by %, Past/Elapsed LAST), including exact PD sub-windows & %.',
        '### 4. Top Career & Wealth Peak Windows (% Possibility + PD Sub-Windows)',
        'Highlight Top 3-4 Upcoming-first windows with % scores and PD sub-windows using D10/D2/D11.',
        '### 5. Top 3-4 Lifetime Watch-Out & Caution Periods (Entire Life — % Risk + Sensitive PDs)',
        'Rank the highest-caution corridors across life (Upcoming/Active FIRST by risk %, Past/Elapsed LAST), citing exact MD > AD dates, critical PD sub-windows, health/legal/financial vulnerabilities, and practical precautions.',
        '### 6. Transit (Gochara) Delivery Disclaimer',
        'Close with a 2-line reminder that this general lifetime reading reflects pure natal chart + Vimshottari promise only, and external delivery timing depends on Gochara transits.'
      ].join('\n')
    : [
        'Respond in clean, well-structured Markdown prose & tables (NO JSON fences). Strictly DO NOT mention or invent any Gochara transits.',
        'MANDATORY RULE: Rank UPCOMING / ACTIVE windows (endDate >= Reference Date) FIRST ordered by highest % possibility, and place PAST / ELAPSED / CHILDHOOD windows LAST at the bottom of the Top 3-4 list—EVEN IF a past period has a higher %. Always include exact Pratyantardasha (PD) sub-windows inside every window.',
        '### 1. Direct Life-Stream Answer & Natal Chart Promise',
        'Answer [FOCUS QUESTION] directly up front across the entire life stream using complete natal artifacts (D1, D9, relevant Divisional Vargas D2..D60, SAV/BAV, Shadbala, Yogas/Doshas, Jaimini). State the overall structural promise clearly.',
        '### 2. Top 3-4 Highest-Possibility / Key Windows Across Life (Upcoming First, Past Last + PD Sub-Windows)',
        'Emit a Markdown table + concise natal-proof bullet per rank showing: Rank (#1..#4), Horizon Status (ACTIVE / UPCOMING first, PAST last), MD > AD Window & Dates, Key PD Sub-Windows (exact PD dates & %), % Possibility / Risk Score, and D1/D9/Varga/Sambandha Proof.',
        '### 3. Companion Entire-Life Watch-Out Note & Key Precautions',
        'Briefly highlight the primary watch-out corridor(s) and key sensitive PD sub-windows related to this life question (Upcoming first, Past last).',
        '### 4. Transit (Gochara) Delivery Disclaimer',
        'Close with a 2-line reminder that this global reading evaluates strictly Natal Artifacts + Vimshottari Dasha/AD/PD promise with zero Gochara transits.'
      ].join('\n');

  const lifetimeSections: Array<{ tag: string; label: string; body: string }> = [
    ...baseMaster.sectionSummary
      .filter(s => s.tag !== '[DASHA BHUKTI NATAL PROMISE]' && s.tag !== '[OUTPUT STRUCTURE]' && s.tag !== '[FOCUS QUESTION]')
      .map(s => ({ ...s, body: '' })),
    {
      tag: '[LIFETIME VIMSHOTTARI LIFE-STREAM & PD WINDOWS]',
      label: `Entire Life Stream (${lifetimeEval.chronologicalAds.length} ADs + PDs, Upcoming First)`,
      body: lifetimeStreamBody
    },
    {
      tag: '[OUTPUT STRUCTURE]',
      label: 'Lifetime General Report Output Structure',
      body: outputStructure
    },
    {
      tag: '[FOCUS QUESTION]',
      label: 'Global Life-Stream Question',
      body: effectiveQuestion
    }
  ];

  const prompt = [
    natalCorePrompt,
    `[LIFETIME VIMSHOTTARI LIFE-STREAM & PD WINDOWS]\n${lifetimeStreamBody}`,
    `[OUTPUT STRUCTURE]\n${outputStructure}`,
    `[FOCUS QUESTION]\n${effectiveQuestion}`
  ].join('\n\n');

  const sectionSummary = [
    ...baseMaster.sectionSummary.filter(
      s => s.tag !== '[DASHA BHUKTI NATAL PROMISE]' && s.tag !== '[OUTPUT STRUCTURE]' && s.tag !== '[FOCUS QUESTION]'
    ),
    ...lifetimeSections.slice(-3).map(s => ({
      tag: s.tag,
      label: s.label,
      lines: s.body.split('\n').length
    }))
  ];

  return {
    prompt,
    systemInstruction: lifetimeSystemInstruction,
    scope: 'general_lifetime',
    scopeLabel: 'General Lifetime Natal Reading (All Natal Artifacts • Entire Life Stream • Zero Transits)',
    sectionSummary,
    charCount: prompt.length,
    approxTokens: Math.round(prompt.length / 4),
    zeroTransitsVerified:
      !prompt.includes('[LUNAR]') && !prompt.includes('[TRIGGER WINDOWS]') && !prompt.includes('GOCHARA')
  };
}

export function buildNatalLifetimeFollowUpPrompt(params: {
  evaluation: NatalDashaPromiseEvaluation;
  rawPlacements: NatalPlacementRow[];
  dashaTree: NatalMdOption[];
  lifetimeEval: LifetimeNatalEvaluation;
  followUpQuestion: string;
  followUpContext: NatalDashaFollowUpContext;
}): NatalDashaPromptResult {
  const { evaluation, rawPlacements, dashaTree, lifetimeEval, followUpQuestion, followUpContext } = params;

  const baseResult = buildNatalLifetimeGeneralPrompt({
    evaluation,
    rawPlacements,
    dashaTree,
    lifetimeEval,
    focusQuestion: followUpQuestion
  });

  const outputMarker = '\n\n[OUTPUT STRUCTURE]\n';
  const markerIdx = baseResult.prompt.indexOf(outputMarker);
  const coreLifetimePrompt = markerIdx >= 0 ? baseResult.prompt.slice(0, markerIdx) : baseResult.prompt;

  const extraBlocks: Array<{ tag: string; label: string; body: string }> = [
    {
      tag: `[PRIOR LIFETIME REPORT — ${followUpContext.targetProviderLabel.toUpperCase()}]`,
      label: `Prior ${followUpContext.targetProviderLabel} Lifetime Report`,
      body: followUpContext.priorPredictionMarkdown.trim()
    }
  ];

  if (followUpContext.alternatePrediction?.markdown?.trim()) {
    extraBlocks.push({
      tag: `[COMPANION LIFETIME REPORT — ${followUpContext.alternatePrediction.providerLabel.toUpperCase()}]`,
      label: `Companion ${followUpContext.alternatePrediction.providerLabel} Lifetime Report`,
      body: followUpContext.alternatePrediction.markdown.trim()
    });
  }

  if (followUpContext.priorFollowUps && followUpContext.priorFollowUps.length > 0) {
    const historyBody = followUpContext.priorFollowUps
      .map((turn, idx) => `Follow-Up #${idx + 1} Q: ${turn.question}\nFollow-Up #${idx + 1} A:\n${turn.answerMarkdown.trim()}`)
      .join('\n\n---\n\n');
    extraBlocks.push({
      tag: '[PRIOR FOLLOW-UP CONVERSATION]',
      label: `Prior Follow-Up Turns (${followUpContext.priorFollowUps.length})`,
      body: historyBody
    });
  }

  const followUpOutputStructure = [
    'Respond in clean, well-structured Markdown prose & comparison tables (NO JSON fences). Strictly DO NOT mention or invent any Gochara transits.',
    'Keep the Upcoming-First / Past-Last ordering law and cite exact MD > AD dates, % scores, and PD sub-windows.',
    '### 1. Direct Answer & Percentage Comparison Across Life Windows',
    'Directly answer the follow-up question referencing the prior lifetime report, comparing exact % probabilities and PD sub-windows.',
    '### 2. Complete Natal & Divisional Varga Evidence',
    'Trace exact D1, D9, Vargas (D4/D7/D10/D2/D11/D6/D8), SAV, Shadbala, Yogas/Doshas, and Dasha Sambandha.',
    '### 3. Practical Next-Window Takeaways (Upcoming First, Past Last)',
    'Summarize actionable timing prioritization (noting Gochara transits govern final external timing).'
  ].join('\n');

  extraBlocks.push(
    { tag: '[OUTPUT STRUCTURE]', label: 'Lifetime Follow-Up Output Structure', body: followUpOutputStructure },
    { tag: '[FOLLOW-UP QUESTION]', label: 'User Lifetime Follow-Up Question', body: followUpQuestion.trim() }
  );

  const fullPrompt = [
    coreLifetimePrompt,
    ...extraBlocks.map(b => `${b.tag}\n${b.body}`)
  ].join('\n\n');

  const baseCoreSummary = baseResult.sectionSummary.filter(
    s => s.tag !== '[OUTPUT STRUCTURE]' && s.tag !== '[FOCUS QUESTION]'
  );

  return {
    ...baseResult,
    prompt: fullPrompt,
    sectionSummary: [
      ...baseCoreSummary,
      ...extraBlocks.map(b => ({
        tag: b.tag,
        label: b.label,
        lines: b.body.split('\n').length
      }))
    ],
    charCount: fullPrompt.length,
    approxTokens: Math.round(fullPrompt.length / 4),
    zeroTransitsVerified:
      !fullPrompt.includes('[LUNAR]') && !fullPrompt.includes('[TRIGGER WINDOWS]') && !fullPrompt.includes('GOCHARA')
  };
}

export async function runNatalDashaAISynthesis(params: {
  providerId: LLMProviderId;
  prompt: string;
  systemInstruction: string;
  abortSignal?: AbortSignal;
}): Promise<NatalDashaAiSynthesisResult> {
  const { providerId, prompt, systemInstruction, abortSignal } = params;
  const startMs = Date.now();
  const provMeta = LLM_PROVIDERS[providerId] || LLM_PROVIDERS.gemini_pro;

  if (abortSignal?.aborted) {
    return {
      success: false,
      cancelled: true,
      answerMarkdown: '',
      providerUsed: providerId,
      modelUsed: provMeta.model,
      executionTimeMs: 0,
      promptSent: prompt,
      systemInstruction,
      error: 'Request cancelled by user.'
    };
  }

  const sanitizeStoredKey = (val: string | null): string => {
    let s = (val || '').trim();
    s = s.replace(/^(?:ANTHROPIC_API_KEY|CLAUDE_API_KEY|GEMINI_API_KEY)\s*=\s*/i, '').trim();
    s = s.replace(/^Bearer\s+/i, '').trim();
    if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
      s = s.slice(1, -1).trim();
    }
    return s.replace(/[\r\n]/g, '').trim();
  };

  const geminiKey =
    typeof window !== 'undefined' ? sanitizeStoredKey(localStorage.getItem('astro_gemini_api_key')) : '';
  const anthropicKey =
    typeof window !== 'undefined' ? sanitizeStoredKey(localStorage.getItem('astro_anthropic_api_key')) : '';
  const thinkingMode =
    (typeof window !== 'undefined'
      ? (localStorage.getItem('astro_anthropic_thinking_mode') as 'disabled' | 'enabled' | 'auto')
      : null) || 'disabled';

  try {
    if (providerId === 'gemini_pro') {
      const model = getPreferredGeminiModel();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (geminiKey.trim()) headers['x-goog-api-key'] = geminiKey.trim();

      const res = await fetch('/api/llm/gemini', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model,
          prompt,
          systemInstruction,
          responseMimeType: 'text/plain',
          apiKey: geminiKey.trim() || undefined
        }),
        signal: abortSignal
      });
      const json = await res.json().catch(() => ({}));
      const elapsed = Date.now() - startMs;
      if (!res.ok || !json.text) {
        const err = json.error || `Gemini HTTP ${res.status}`;
        await persistLLMPromptLog({
          engine: 'NatalDashaPromise',
          model_name: model,
          fired_at: new Date().toISOString(),
          prompt_text: prompt,
          response_text: err,
          time_taken_ms: elapsed,
          status: 'ERROR'
        }).catch(() => {});
        return {
          success: false,
          answerMarkdown: '',
          providerUsed: providerId,
          modelUsed: model,
          executionTimeMs: elapsed,
          promptSent: prompt,
          systemInstruction,
          error: err
        };
      }

      const usage = json.usageMetadata;
      const telemetry = usage
        ? {
            inputTokens: Number(usage.promptTokenCount ?? Math.round(prompt.length / 4)),
            outputTokens: Number(usage.candidatesTokenCount ?? Math.round(json.text.length / 4)),
            totalTokens: Number(usage.totalTokenCount ?? 0)
          }
        : undefined;

      await persistLLMPromptLog({
        engine: 'NatalDashaPromise',
        model_name: json.model || model,
        fired_at: new Date().toISOString(),
        prompt_text: prompt,
        response_text: json.text,
        time_taken_ms: elapsed,
        status: 'SUCCESS'
      }).catch(() => {});

      return {
        success: true,
        answerMarkdown: json.text.trim(),
        providerUsed: providerId,
        modelUsed: json.model || model,
        executionTimeMs: elapsed,
        promptSent: prompt,
        systemInstruction,
        tokenTelemetry: telemetry
      };
    }

    if (
      providerId === 'claude_sonnet' ||
      providerId === 'claude_haiku' ||
      providerId === 'claude_fable' ||
      providerId === 'claude'
    ) {
      const model = provMeta.model;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (anthropicKey.trim()) headers['x-api-key'] = anthropicKey.trim();

      const res = await fetch('/api/llm/claude', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model,
          system: systemInstruction,
          prompt,
          thinkingMode,
          maxTokens: 16000,
          apiKey: anthropicKey.trim() || undefined
        }),
        signal: abortSignal
      });
      const json = await res.json().catch(() => ({}));
      const elapsed = Date.now() - startMs;
      if (!res.ok || !json.text) {
        const err = json.error || `Claude HTTP ${res.status}`;
        await persistLLMPromptLog({
          engine: 'NatalDashaPromise',
          model_name: model,
          fired_at: new Date().toISOString(),
          prompt_text: prompt,
          response_text: err,
          time_taken_ms: elapsed,
          status: 'ERROR'
        }).catch(() => {});
        return {
          success: false,
          answerMarkdown: '',
          providerUsed: providerId,
          modelUsed: model,
          executionTimeMs: elapsed,
          promptSent: prompt,
          systemInstruction,
          error: err
        };
      }

      const telemetry = json.usage
        ? {
            inputTokens: Number(json.usage.input_tokens ?? 0),
            outputTokens: Number(json.usage.output_tokens ?? 0),
            totalTokens: Number(json.usage.input_tokens ?? 0) + Number(json.usage.output_tokens ?? 0)
          }
        : undefined;

      await persistLLMPromptLog({
        engine: 'NatalDashaPromise',
        model_name: json.model || model,
        fired_at: new Date().toISOString(),
        prompt_text: prompt,
        response_text: json.text,
        time_taken_ms: elapsed,
        status: 'SUCCESS'
      }).catch(() => {});

      return {
        success: true,
        answerMarkdown: json.text.trim(),
        providerUsed: providerId,
        modelUsed: json.model || model,
        executionTimeMs: elapsed,
        promptSent: prompt,
        systemInstruction,
        tokenTelemetry: telemetry
      };
    }

    // Local Ollama Qwen 14B
    const localModel =
      (typeof window !== 'undefined' ? localStorage.getItem('astro_local_ollama_model') : null) ||
      provMeta.model;
    const localEndpoint =
      (typeof window !== 'undefined' ? localStorage.getItem('astro_ollama_endpoint') : null) ||
      'http://localhost:11434';

    const res = await fetch('/api/llm/ollama-generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        endpoint: localEndpoint,
        model: localModel,
        system: systemInstruction,
        prompt,
        options: { temperature: 0.25, num_predict: 3200, num_ctx: 12288 }
      }),
      signal: abortSignal
    });
    const json = await res.json().catch(() => ({}));
    const elapsed = Date.now() - startMs;
    const text = (json.response || json.text || '').trim();
    if (!res.ok || !text) {
      return {
        success: false,
        answerMarkdown: '',
        providerUsed: providerId,
        modelUsed: localModel,
        executionTimeMs: elapsed,
        promptSent: prompt,
        systemInstruction,
        error: json.error || `Ollama proxy HTTP ${res.status}`
      };
    }

    await persistLLMPromptLog({
      engine: 'NatalDashaPromise',
      model_name: json.model || localModel,
      fired_at: new Date().toISOString(),
      prompt_text: prompt,
      response_text: text,
      time_taken_ms: elapsed,
      status: 'SUCCESS'
    }).catch(() => {});

    return {
      success: true,
      answerMarkdown: text,
      providerUsed: providerId,
      modelUsed: json.model || localModel,
      executionTimeMs: elapsed,
      promptSent: prompt,
      systemInstruction
    };
  } catch (err: any) {
    const isCancelled = err?.name === 'AbortError' || Boolean(abortSignal?.aborted);
    return {
      success: false,
      cancelled: isCancelled,
      answerMarkdown: '',
      providerUsed: providerId,
      modelUsed: provMeta.model,
      executionTimeMs: Date.now() - startMs,
      promptSent: prompt,
      systemInstruction,
      error: isCancelled
        ? 'Request cancelled by user.'
        : (err?.message || 'Unexpected network error during Natal Dasha synthesis.')
    };
  }
}

/**
 * Clear, inspectable Gemini-ONLY prompt for a PD's 30/60/90-day split window:
 * Combines:
 *   1. Full Natal Backbone + Static PD scores
 *   2. Exact 30/60/90-day Gochara Transit Overlay (capped at Month 6 / 180d)
 *   3. Optional Ephemeral Personal Incident (never persisted) & Question
 * Instructs Gemini to output BOTH:
 *   - 1. Baseline Playout WITHOUT the Incident
 *   - 2. Real-Life Walk-of-Life Trajectory WITH the Incident Encoded
 */
export function buildPdWindowTransitOverlayGeminiPrompt(params: {
  evaluation: NatalDashaPromiseEvaluation;
  rawPlacements: NatalPlacementRow[];
  pdIndex: number;
  overlayEval: PdWindowTransitOverlayEvaluation;
  incidentText?: string;
  userQuestion?: string;
  aspectFilter?: NatalAspectId | 'all';
}): NatalDashaPromptResult {
  const {
    evaluation,
    rawPlacements,
    pdIndex,
    overlayEval,
    incidentText = '',
    userQuestion = '',
    aspectFilter = 'all'
  } = params;

  const cleanIncident = incidentText.trim();
  const cleanQuestion = userQuestion.trim();
  const { split, plan } = overlayEval;

  // Reuse full Natal Heartbeat sections up to [OUTPUT STRUCTURE]
  const baseNatalResult = buildNatalDashaMasterPrompt({
    evaluation,
    rawPlacements,
    focusQuestion: cleanQuestion,
    aspectFilter,
    scope: 'pd',
    pdIndex
  });

  const outputMarker = '\n\n[OUTPUT STRUCTURE]\n';
  const markerIdx = baseNatalResult.prompt.indexOf(outputMarker);
  const coreNatalPrefix = markerIdx >= 0 ? baseNatalResult.prompt.slice(0, markerIdx) : baseNatalResult.prompt;

  const mdLord = evaluation.selectedMd.cleanMdLord;
  const adLord = evaluation.selectedAd.cleanAdLord;
  const focusedPd = evaluation.pdWalkthrough.find(item => item.pdOption.index === pdIndex) || evaluation.pdWalkthrough[0];
  const pdLord = focusedPd?.pdSummary.planet || '';

  const transitGrahaLines = overlayEval.grahaSnapshots.map(g => {
    const moveStr = g.signChanged
      ? `${g.startSign} (L${g.startHouseL}/M${g.startHouseM}) -> ${g.endSign} (L${g.endHouseL}/M${g.endHouseM})`
      : `${g.startSign} (L${g.startHouseL}/M${g.startHouseM})`;
    return `- ${g.graha}: ${moveStr} | Mid SAV: ${g.savAtMidSign} | Motion: ${g.motionNote} | Gochara: ${g.gocharaTag}`;
  });

  const aspectCompareLines = NATAL_ASPECT_ORDER.map(id => {
    const a = overlayEval.aspectOverlays[id];
    const dStr = a.transitDelta >= 0 ? `+${a.transitDelta}%` : `${a.transitDelta}%`;
    return `- ${a.label}: Static Natal = ${a.natalScore}% | Transit Delta = ${dStr} | Combined (Natal+Transit) = ${a.combinedScore}% (${a.combinedTone}) | Drivers: ${a.transitDrivers.join('; ')}`;
  });

  const specialEventsLines: string[] = [];
  if (overlayEval.doubleTransitHousesL.length > 0) {
    specialEventsLines.push(`- Jupiter+Saturn Double Transit Active Houses (from Lagna): L${overlayEval.doubleTransitHousesL.join(', L')}`);
  }
  for (const s of overlayEval.vedicEvents.sameSignStations) {
    specialEventsLines.push(`- Station: ${s.grahaName} ${s.turnType} on ${s.stationDate} in ${s.signName} (L${s.houseFromLagna}/M${s.houseFromMoon})`);
  }
  for (const b of overlayEval.vedicEvents.boundaryIngresses) {
    specialEventsLines.push(`- Ingress: ${b.grahaName} moves ${b.fromSignName} -> ${b.toSignName} on ${b.ingressDate} (L${b.toHouseFromLagna}/M${b.toHouseFromMoon})`);
  }
  for (const pv of overlayEval.vedicEvents.parivartanaYogas) {
    specialEventsLines.push(`- Parivartana (${pv.kind}): ${pv.grahaA} (${pv.signAName}) <-> ${pv.grahaB} (${pv.signBName}) [${pv.startDate}..${pv.endDate}]`);
  }
  for (const db of overlayEval.vedicEvents.debilitationEvents) {
    specialEventsLines.push(`- ${db.neechaBhangaStatus}: ${db.grahaName} in ${db.signName} [${db.startDate}..${db.endDate}]`);
  }
  if (overlayEval.chandrashtamaSpans.length > 0) {
    specialEventsLines.push(
      `- Chandrashtama Caution Windows (Moon in M8): ${overlayEval.chandrashtamaSpans
        .map(c => `${c.startDate}..${c.endDate} (${c.signName})`)
        .join(' | ')}`
    );
  }
  if (overlayEval.auspiciousMoonSpans.length > 0) {
    specialEventsLines.push(
      `- Gold/Supportive Moon Trine & Gain Windows (M1/M5/M9/M10/M11): ${overlayEval.auspiciousMoonSpans
        .slice(0, 12)
        .map(c => `${c.startDate}..${c.endDate} [M${c.houseFromMoon}/L${c.houseFromLagna}]`)
        .join(' | ')}`
    );
  }

  const transitOverlayBlock = [
    `Active Corridor: ${mdLord} MD > ${adLord} AD > PD #${pdIndex} ${pdLord}`,
    `Selected Split Window: ${split.label} (${split.startDate} to ${split.endDate}, ${split.totalDays} days / ~${split.approxMonthsLabel})`,
    `Full PD Span: ${plan.pdStartDate} to ${plan.pdOriginalEndDate} (${plan.pdOriginalTotalDays}d)${
      plan.wasCappedAtSixMonths
        ? ` | Hard 6-Month (180d) Cutoff Applied: Evaluating up to ${plan.effectiveEndDate}; ${plan.discardedDaysAfterSixMonths} days past Month 6 discarded.`
        : ''
    }`,
    `Combined Window Index: Static Natal ${overlayEval.overallNatalScore}% + Transit Overlay (${overlayEval.overallTransitDelta >= 0 ? `+${overlayEval.overallTransitDelta}` : overlayEval.overallTransitDelta}%) => Combined ${overlayEval.overallCombinedScore}% (${overlayEval.overallVerdictLabel})`,
    '',
    '9-Graha Gochara Transits Inside This Exact Window (Start -> End, Mid SAV, Motion):',
    ...transitGrahaLines,
    '',
    'Static Natal vs. Transit-Adjusted 6-Aspect Scores:',
    ...aspectCompareLines,
    ...(specialEventsLines.length > 0 ? ['', 'Special Transit Events & Lunar Micro-Timing Triggers:', ...specialEventsLines] : [])
  ].join('\n');

  const incidentAndQuestionBlock = [
    `Personal Incident Entered by Native (Session-Only Ephemeral Input): ${
      cleanIncident ? cleanIncident : '(No incident entered — provide Baseline Without-Incident playout cleanly and explain how an active incident in this window would pivot the trajectory.)'
    }`,
    `User Question: ${
      cleanQuestion
        ? cleanQuestion
        : `How do the Natal ${pdLord} PD promise and the ${split.approxMonthsLabel} (${split.startDate}..${split.endDate}) Gochara transits play out together — both WITHOUT the incident and WITH the incident encoded?`
    }`
  ].join('\n');

  const outputContractBlock = [
    'Use clean structured Markdown (headings + concise bullets + compact summary table; NO JSON code fences).',
    'You MUST combine BOTH the Natal Dasha/Varga charts above AND the Gochara Transit Overlay for this exact split window.',
    '',
    `### 1. WITHOUT INCIDENT — Baseline Natal + Transit Playout (${split.label}: ${split.startDate} to ${split.endDate})`,
    '- Describe clearly how this exact 1-month / 2-month / 3-month PD + Transit overlay naturally feels and manifests based purely on chart geometry (Static Natal PD baseline + Gochara Double Transit, PD lord transit, SAV bindus, Stations/Ingresses, and Moon/Chandrashtama triggers), assuming NO personal incident was injected.',
    '- Give concrete domain expectations (Career, Finance, Love/Relationship, Family, Health, Litigations/Friction) and cite exact date windows inside this split.',
    '',
    '### 2. WITH INCIDENT ENCODED — Real-Life Walk-of-Life Playout',
    cleanIncident
      ? '- Anchor the exact Incident the native described into the Natal PD + Transit planetary mechanics above (which planet/house/transit triggered it, why it manifested this way).'
      : '- Explain what concrete real-life pivot occurs if a major trigger event happens inside the key transit window.',
    '- Then explain how the REST of this same period actually plays out in daily walk of life WITH that incident encoded — showing which outcomes intensify, which risks soften or shift, updated domain trajectory (Career, Finance, Love, Family, Health, Disputes), and specific caution/action dates.',
    '',
    '### 3. Side-by-Side Comparison & Direct Answer',
    '- Present a compact comparison (`Without Incident Baseline` vs. `With Incident Encoded` across mindset, practical outcome, peak opportunity dates, and watch-out dates) plus a direct answer to the User Question.'
  ].join('\n');

  const blocks = [
    { tag: '[30/60/90-DAY PD TRANSIT OVERLAY WINDOW]', label: `Gochara Overlay (${split.shortLabel})`, body: transitOverlayBlock },
    { tag: '[USER INCIDENT & QUESTION]', label: 'Ephemeral Incident & Question', body: incidentAndQuestionBlock },
    { tag: '[OUTPUT STRUCTURE]', label: 'Gemini Dual-Playout Contract', body: outputContractBlock }
  ];

  const prompt = [coreNatalPrefix, ...blocks.map(b => `${b.tag}\n${b.body}`)].join('\n\n');

  const systemInstruction = [
    'Role: Master Parashara & Jaimini Jyotish Astrologer specializing in Natal Dasha-Bhukti Synthesis COMBINED with Exact Gochara Transit Overlays.',
    'Objective: Compare a fixed Natal Pratyantardasha (PD) window overlaid with real Gochara transits for a 30/60/90-day split.',
    'Dual Requirement: Always deliver BOTH (1) how the period plays out purely from Natal + Transits WITHOUT any personal incident, AND (2) how the same period plays out in real life WITH the user-supplied incident encoded into the planetary mechanics.',
    'Ground Rules: Cite exact D1/D9/Varga/SAV/Shadbala facts AND exact Gochara house positions (L#/M#), dates, and combined % provided. Never invent dates outside the window or exceed the 6-month (180-day) PD boundary.'
  ].join('\n');

  const baseCoreSummary = baseNatalResult.sectionSummary.filter(
    s => s.tag !== '[OUTPUT STRUCTURE]' && s.tag !== '[FOCUS QUESTION]'
  );

  return {
    prompt,
    systemInstruction,
    scope: 'pd_transit_overlay',
    scopeLabel: `PD #${pdIndex} ${pdLord} (${split.shortLabel}) — Natal + Transit Overlay`,
    pdIndex,
    sectionSummary: [
      ...baseCoreSummary,
      ...blocks.map(b => ({ tag: b.tag, label: b.label, lines: b.body.split('\n').length }))
    ],
    charCount: prompt.length,
    approxTokens: Math.round(prompt.length / 4),
    zeroTransitsVerified: false
  };
}

/**
 * Strictly Gemini-only executor for PD 30/60/90-day Natal + Transit Overlay synthesis.
 * Fires ONLY on explicit user submit. Never invokes Claude or Ollama.
 */
export async function runGeminiOnlyPdTransitOverlay(params: {
  prompt: string;
  systemInstruction: string;
  abortSignal?: AbortSignal;
}): Promise<NatalDashaAiSynthesisResult> {
  return runNatalDashaAISynthesis({
    providerId: 'gemini_pro',
    prompt: params.prompt,
    systemInstruction: params.systemInstruction,
    abortSignal: params.abortSignal
  });
}
