import { DashaIntervalItem } from '../data/apiService';
import { NatalPlacement, PersonMaster } from '../data/horoscopeData';
import { CALIBRATED_ASHTAKAVARGA_001ME, SHADBALA_STRENGTHS_001ME, isChartSignature001ME } from '../data/vargaAndStrengthData';
import {
  cleanNatalPlanetName,
  cleanNatalSignName,
  evaluateLifetimeNatalWindows,
  evaluateNatalDashaPromise,
  LifetimeNatalEvaluation,
  NatalDashaPromiseEvaluation,
  NatalMdOption,
  NatalPersonProfileInput,
  NatalPlacementRow,
  NatalV1EnrichmentInput,
  PlanetD1Summary
} from './natalDashaPromiseEngine';
import {
  NatalDashaAiSynthesisResult,
  NatalDashaPromptResult,
  runNatalDashaAISynthesis
} from './natalDashaPromptBuilder';
import {
  buildKpChartModel,
  buildKpChronologicalDbaSections,
  formatKpModelBlocks,
  getKpConfidenceAndMissingRulesBlock,
  KpChartModel,
  selectFilteredKpSignificators
} from './kpAstrologyEngine';

export type AssetProviderId = 'gemini_pro' | 'claude_fable';
export type AssetSystemId = 'parashara_jaimini' | 'kp_system';
export type AssetStorageSlotId = 'gemini_pro' | 'claude_fable' | 'kp_gemini_pro' | 'kp_claude_fable';

export function resolveAssetStorageSlot(
  systemId: AssetSystemId,
  providerId: AssetProviderId
): AssetStorageSlotId {
  if (systemId === 'kp_system') {
    return providerId === 'claude_fable' ? 'kp_claude_fable' : 'kp_gemini_pro';
  }
  return providerId;
}

export interface AssetFollowUpTurn {
  id: string;
  question: string;
  answerMarkdown: string;
  modelUsed: string;
  executionTimeMs: number;
  createdAt: string;
  promptUsed?: string;
  systemInstructionUsed?: string;
  tokenTelemetry?: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
  };
}

export interface StoredAssetCapabilityReport extends NatalDashaAiSynthesisResult {
  savedAt?: string;
  promptUsed?: string;
  systemInstructionUsed?: string;
  currentAssetsNote?: string;
  followUps?: AssetFollowUpTurn[];
}

export type AssetReportsBySlot = Partial<Record<AssetStorageSlotId, StoredAssetCapabilityReport>>;

export interface AssetCapabilityAnchors {
  fourthSign: string;
  fourthLord: string;
  secondSign: string;
  secondLord: string;
  eleventhSign: string;
  eleventhLord: string;
  eighthLord: string;
  twelfthLord: string;
  d4LagnaSign: string;
  d2Note: string;
  savH4: number | string;
  savH2: number | string;
  savH11: number | string;
  kp4Csl: string;
  kp2Csl: string;
  kp11Csl: string;
  headline: string;
}

export interface AssetCapabilityComputedContext {
  personId: string;
  systemId: AssetSystemId;
  profile: NatalPersonProfileInput;
  placements: NatalPlacement[];
  dashaTree: NatalMdOption[];
  evaluation: NatalDashaPromiseEvaluation;
  lifetimeEval: LifetimeNatalEvaluation;
  kpModel: KpChartModel;
  anchors: AssetCapabilityAnchors;
  currentAssetsNote: string;
  promptResult: NatalDashaPromptResult;
}

const ASSET_STORAGE_KEY = 'astro_asset_capability_reports_v1';

const SIGN_NAMES_EN = [
  'Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo',
  'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces'
];

const SIGN_PRIMARY_LORD: Record<number, string> = {
  1: 'Mars', 2: 'Venus', 3: 'Mercury', 4: 'Moon',
  5: 'Sun', 6: 'Mercury', 7: 'Venus', 8: 'Mars',
  9: 'Jupiter', 10: 'Saturn', 11: 'Saturn', 12: 'Jupiter'
};

export function formatAssetPromptForCopy(systemInstruction: string, prompt: string): string {
  const sys = (systemInstruction || '').trim();
  const usr = (prompt || '').trim();
  if (!sys) return usr;
  return `[SYSTEM INSTRUCTION]\n${sys}\n\n[USER PROMPT]\n${usr}`;
}

export function loadCachedAssetReportsMap(): Record<string, AssetReportsBySlot> {
  try {
    if (typeof window === 'undefined') return {};
    const raw = localStorage.getItem(ASSET_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeCachedAssetEntry(personId: string, reports: AssetReportsBySlot): void {
  try {
    if (typeof window === 'undefined') return;
    const all = loadCachedAssetReportsMap();
    if (Object.keys(reports).length === 0) {
      delete all[personId];
    } else {
      all[personId] = reports;
    }
    if (Object.keys(all).length === 0) {
      localStorage.removeItem(ASSET_STORAGE_KEY);
    } else {
      localStorage.setItem(ASSET_STORAGE_KEY, JSON.stringify(all));
    }
  } catch {}
}

export async function loadProfileAssetReports(personId: string): Promise<AssetReportsBySlot> {
  const cached = loadCachedAssetReportsMap()[personId] || {};
  try {
    const res = await fetch(`/api/asset-capability?person_id=${encodeURIComponent(personId)}`);
    if (res.ok) {
      const data = await res.json();
      const serverReports: AssetReportsBySlot =
        data?.reports && typeof data.reports === 'object' ? data.reports : {};
      const resolved =
        data?.updatedAt !== null && data?.updatedAt !== undefined
          ? serverReports
          : { ...cached, ...serverReports };
      writeCachedAssetEntry(personId, resolved);
      return resolved;
    }
  } catch {}
  return cached;
}

export async function saveProfileAssetReport(
  personId: string,
  slotId: AssetStorageSlotId,
  report: StoredAssetCapabilityReport
): Promise<AssetReportsBySlot> {
  const cached = loadCachedAssetReportsMap()[personId] || {};
  const existingFollowUps = Array.isArray(cached[slotId]?.followUps) ? cached[slotId]!.followUps : [];
  const enriched: StoredAssetCapabilityReport = {
    ...report,
    savedAt: report.savedAt || new Date().toISOString(),
    followUps: Array.isArray(report.followUps) ? report.followUps : existingFollowUps
  };
  const optimistic: AssetReportsBySlot = { ...cached, [slotId]: enriched };
  writeCachedAssetEntry(personId, optimistic);

  try {
    const res = await fetch('/api/asset-capability', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ person_id: personId, provider_id: slotId, report: enriched })
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.reports && typeof data.reports === 'object') {
        writeCachedAssetEntry(personId, data.reports);
        return data.reports;
      }
    }
  } catch {}
  return optimistic;
}

export async function saveProfileAssetFollowUp(
  personId: string,
  slotId: AssetStorageSlotId,
  followUpTurn: AssetFollowUpTurn
): Promise<AssetReportsBySlot> {
  const cached = loadCachedAssetReportsMap()[personId] || {};
  const curr = cached[slotId];
  const optimistic: AssetReportsBySlot = curr
    ? { ...cached, [slotId]: { ...curr, followUps: [...(curr.followUps || []), followUpTurn] } }
    : cached;
  if (curr) writeCachedAssetEntry(personId, optimistic);

  try {
    const res = await fetch('/api/asset-capability', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        person_id: personId,
        provider_id: slotId,
        action: 'append_follow_up',
        follow_up: followUpTurn
      })
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.reports && typeof data.reports === 'object') {
        writeCachedAssetEntry(personId, data.reports);
        return data.reports;
      }
    }
  } catch {}
  return optimistic;
}

export async function deleteProfileAssetReport(
  personId: string,
  slotId: AssetStorageSlotId
): Promise<AssetReportsBySlot> {
  const cached = loadCachedAssetReportsMap()[personId] || {};
  const optimistic: AssetReportsBySlot = { ...cached };
  delete optimistic[slotId];
  writeCachedAssetEntry(personId, optimistic);

  try {
    const res = await fetch(
      `/api/asset-capability?person_id=${encodeURIComponent(personId)}&provider_id=${encodeURIComponent(slotId)}`,
      { method: 'DELETE' }
    );
    if (res.ok) {
      const data = await res.json();
      if (data?.reports && typeof data.reports === 'object') {
        writeCachedAssetEntry(personId, data.reports);
        return data.reports;
      }
    }
  } catch {}
  return optimistic;
}

function fmtPlanet(label: string, s: PlanetD1Summary | undefined): string {
  if (!s) return `${label}: N/A`;
  const flags: string[] = [];
  if (s.isRetro) flags.push('R');
  if (s.dignity) flags.push(s.dignity);
  if (s.hasNeechaBhanga) flags.push(`NB(${s.neechaBhangaReasons.join('; ')})`);
  if (s.isCombust) flags.push('Comb');
  return `${label}: ${s.planet} in ${s.signName} (L${s.hLagna}/M${s.hMoon}, ${s.degStr}, ${s.nakshatra} P${s.pada})${flags.length ? ` [${flags.join(', ')}]` : ''}`;
}

export function buildAssetCapabilityContext(params: {
  personId: string;
  systemId?: AssetSystemId;
  profile: Partial<PersonMaster> & { person_id: string };
  placements: NatalPlacement[];
  apiIntervals?: DashaIntervalItem[];
  enrichment?: NatalV1EnrichmentInput;
  currentAssetsNote?: string;
}): AssetCapabilityComputedContext {
  const {
    personId,
    systemId = 'parashara_jaimini',
    profile,
    placements,
    apiIntervals,
    enrichment,
    currentAssetsNote = ''
  } = params;

  const { dashaTree, evaluation } = evaluateNatalDashaPromise({
    personId,
    profile: profile as NatalPersonProfileInput,
    placements: placements as NatalPlacementRow[],
    apiIntervals,
    enrichment
  });

  const todayIso = new Date().toISOString().slice(0, 10);
  const lifetimeEval = evaluateLifetimeNatalWindows(evaluation, dashaTree, todayIso);
  const lagnaIdx = evaluation.lagnaIdx;
  const moonIdx = evaluation.moonIdx;
  const rawPlacements = placements as NatalPlacementRow[];
  const is001 = personId === '001ME' || isChartSignature001ME(lagnaIdx, moonIdx, rawPlacements);

  const getSignIdxForHouse = (h: number) => ((lagnaIdx - 1 + h - 1) % 12) + 1;
  const getHouseInfo = (h: number) => {
    const sIdx = getSignIdxForHouse(h);
    const sign = SIGN_NAMES_EN[sIdx - 1] || 'N/A';
    const lord = SIGN_PRIMARY_LORD[sIdx] || 'N/A';
    const occ = Object.values(evaluation.planetsD1)
      .filter(p => p.hLagna === h)
      .map(p => p.planet);
    return { sIdx, sign, lord, occ };
  };

  const h2 = getHouseInfo(2);
  const h4 = getHouseInfo(4);
  const h6 = getHouseInfo(6);
  const h8 = getHouseInfo(8);
  const h9 = getHouseInfo(9);
  const h11 = getHouseInfo(11);
  const h12 = getHouseInfo(12);

  const savMap = is001 ? CALIBRATED_ASHTAKAVARGA_001ME?.savTotalPoints : evaluation.ashtakavarga?.savTotalPoints;
  const savH2 = savMap?.[h2.sIdx] ?? 'N/A';
  const savH4 = savMap?.[h4.sIdx] ?? 'N/A';
  const savH11 = savMap?.[h11.sIdx] ?? 'N/A';
  const savH12 = savMap?.[h12.sIdx] ?? 'N/A';

  const d4Varga = evaluation.vargas['D4'];
  const d2Varga = evaluation.vargas['D2'];
  const d11Varga = evaluation.vargas['D11'];
  const d12Varga = evaluation.vargas['D12'];

  const kpModel = buildKpChartModel(evaluation, rawPlacements, {
    kpSnapshot: enrichment?.kpSnapshot,
    profile: profile as any
  });
  const kp4Csl = kpModel.cusps[3]?.subLord || 'N/A';
  const kp2Csl = kpModel.cusps[1]?.subLord || 'N/A';
  const kp11Csl = kpModel.cusps[10]?.subLord || 'N/A';

  const cleanAssetNote = currentAssetsNote.trim();
  const isPiiStripped = Boolean(evaluation.profile.is_pii_stripped || String(personId).startsWith('NV1-'));
  const redactBirthBoundary = isPiiStripped && evaluation.profile.redact_birth_boundary !== false;

  // D1 summary lines (no DOB, name, TOB, age)
  const d1Lines = Object.values(evaluation.planetsD1).map(p => {
    const flags: string[] = [];
    if (p.isRetro) flags.push('R');
    if (p.dignity) flags.push(p.dignity);
    if (p.hasNeechaBhanga) flags.push(`NB`);
    if (p.isCombust) flags.push('Comb');
    return `${p.planet} | ${p.signName} | L${p.hLagna}/M${p.hMoon} | ${p.degStr} | ${p.nakshatra} P${p.pada}${flags.length ? ` | ${flags.join(',')}` : ''}`;
  });

  const formatVarga = (v: typeof d2Varga, label: string): string => {
    if (!v) return `${label}: Unavailable`;
    const occ = (v.houses || [])
      .filter(h => Array.isArray(h.planets) && h.planets.length > 0)
      .map(h => `H${h.house}(${h.sign}):${h.planets.join(',')}`)
      .join(' | ');
    return `${label}: Lagna=${v.lagnaSign} | ${occ || 'Empty'}`;
  };

  const vargaLines = [
    formatVarga(d2Varga, 'D2 (Hora)'),
    formatVarga(d4Varga, 'D4 (Chaturthamsa — Fixed Assets/Land/House)'),
    formatVarga(d11Varga, 'D11 (Ekadasamsa — Multi-Stream Gains)'),
    formatVarga(d12Varga, 'D12 (Dwadasamsa — Ancestral/Inherited)')
  ];

  const shadbalaRows = is001 && SHADBALA_STRENGTHS_001ME
    ? Object.entries(SHADBALA_STRENGTHS_001ME).map(([pl, val]: [string, any]) => `${pl}: ${val.rupas ?? val.totalRupas ?? val} rupas (${val.ratio ?? ''})`)
    : (evaluation.shadbalaEntries || []).map(s => `${s.planet}: ${s.total} rupas (Ratio ${s.ratio}, ${s.status})`);

  const mdOverviewLines = dashaTree.map(md => {
    const startStr = redactBirthBoundary && md.index === 1 ? '[BIRTH_ORIGIN]' : md.startDate;
    return `MD#${md.index} ${md.cleanMdLord} (${startStr} to ${md.endDate})`;
  });

  const bestHouseWindows = (lifetimeEval.rankedByCategory.house || []).slice(0, 8).map(
    w => `- [${w.horizon.toUpperCase()}] ${w.mdLord} > ${w.adLord} (${w.startDate}..${w.endDate}) | Property Score ${w.score}% | ${w.sambandhaLabel}`
  );
  const bestFinanceWindows = (lifetimeEval.rankedByCategory.finance || []).slice(0, 8).map(
    w => `- [${w.horizon.toUpperCase()}] ${w.mdLord} > ${w.adLord} (${w.startDate}..${w.endDate}) | Wealth Score ${w.score}% | ${w.sambandhaLabel}`
  );
  const watchWindows = (lifetimeEval.rankedByCategory.watchout || []).slice(0, 6).map(
    w => `- [${w.horizon.toUpperCase()}] ${w.mdLord} > ${w.adLord} (${w.startDate}..${w.endDate}) | Erosion/Caution Risk ${w.score}% | ${w.rationale}`
  );

  const assetContextSection = cleanAssetNote
    ? `[OPTIONAL NATIVE ASSET SNAPSHOT (USER PROVIDED)]\n${cleanAssetNote}\nAnalyze strictly whether these existing assets & liabilities will EXPAND, MAINTAIN/CONSOLIDATE, or SHRINK/ERODE ahead based on this chart.`
    : `[OPTIONAL NATIVE ASSET SNAPSHOT]\nNot provided — evaluate baseline lifelong asset capability plus general guidance on acquiring, holding/maintaining, expanding, or risking erosion of assets.`;

  const assetOutputStructure = [
    'Respond in clean, publication-grade Markdown prose and pipe tables (NO JSON fences, NO raw HTML tags). Leave blank lines around headings, lists, and tables. DO NOT invent Gochara transits (pure natal + Dasha-Bhukti promise analysis).',
    '### 1. Executive Asset Verdict (Expand · Maintain · Shrink)',
    '- State clearly up front: overall asset-building tier, AND if assets are already held, the realistic forward trajectory (**EXPAND**, **MAINTAIN / CONSOLIDATE**, or **SHRINK / LIQUIDATION RISK**) with exact astrological proof.',
    '### 2. Asset Class Capability Matrix',
    'Emit a Markdown table (`| Asset Class | Natal Rating | Support Mechanism | Key Risk / Friction |`) covering: **Land & Residential House**, **Commercial / Rental Property**, **Liquid Cash & Savings**, **Equities / Market Investments**, **Business Equity**, **Vehicles & Movables**, **Gold / Precious Metals**, and **Ancestral / Inherited Assets**.',
    '### 3. How Assets Are Supported (Source & Leverage Mechanics)',
    '- Explain *where* and *how* asset wealth enters and stays: earned surplus vs. bank debt/mortgage vs. spouse/partner assets vs. family/inheritance vs. speculative spikes. Highlight retention vs. leakage (L2/L4/L11 vs. L6/L8/L12).',
    '### 4. Holding Existing Assets Moving Ahead (Hold vs. Sell vs. Expand Strategy)',
    '- Clearly address what happens to *already held* assets in the coming Dasha-Bhukti chapters (e.g., whether holding compounds steadily, stagnates/maintains, or faces forced sale/legal/repair drain). Incorporate the user’s optional asset snapshot if provided.',
    '### 5. Lifecycle Asset Dasha-Bhukti Roadmap (Expansion · Maintenance · Protection)',
    '- Emit a Markdown table (`| Horizon | MD > AD Window & Dates | Trajectory (Expand / Maintain / Shrink) | Asset Action Focus | Core Proof |`) ordered with **Active / Upcoming nearest windows first**, covering Expansion windows, Consolidation/Hold windows, and Shrinkage/Debt-caution corridors.',
    '### 6. Key Protection Rules & Transit Dependency Note',
    '- Practical chart-grounded capital-preservation rules and a 2-line reminder that Gochara transits (especially Saturn/Jupiter/Rahu) govern exact execution timing.'
  ].join('\n');

  let systemInstruction = '';
  let prompt = '';
  let scopeLabel = '';

  if (systemId === 'kp_system') {
    const filteredAssetSigs = selectFilteredKpSignificators({
      kpModel,
      primaryHouses: [4, 11],
      supportiveHouses: [2, 9],
      dominantAdverseHouses: [3, 8, 12]
    });
    const kpChrono = buildKpChronologicalDbaSections({
      kpModel,
      lifetimeEval,
      dashaTree,
      todayIso,
      nearTermMonths: 24
    });

    systemInstruction =
      'You are an Expert Krishnamurti Paddhati (KP) Astrologer specializing in Property, Fixed Assets, Wealth Retention & Asset Erosion (Expand vs. Maintain vs. Shrink). Evaluate strictly via KP 4-step ABCD significators, Cuspal Sub-Lords (especially 4th, 2nd, 11th vs 3rd, 8th, 12th), and Vimshottari DBA. ZERO Gochara transits are supplied or permitted.';
    scopeLabel = 'KP System Asset Capability (Expand / Maintain / Shrink — Pure Natal + DBA)';

    prompt = [
      `[PERSON & KP BASIS]\nLagna: ${kpModel.lagnaInfo.signName} ${kpModel.lagnaInfo.degInSignStr} (StarL:${kpModel.lagnaInfo.starLord} / SubL:${kpModel.lagnaInfo.subLord}) | Janma Rashi: ${evaluation.moonSign} | Janma Star: ${evaluation.janmaStar} | Reference Date: ${todayIso}\nAyanamsa: ${kpModel.ayanamsaLabel} | Mode: ${kpModel.hasExactPlacidus ? 'Placidus Cusps' : 'Equal-House Fallback'}`,
      `[KP CONFIDENCE & GUARDRAIL]\n${getKpConfidenceAndMissingRulesBlock(kpModel)}`,
      `[KP RULES FOR ASSETS]\n- Acquisition / Expansion of Fixed Assets (Land/House/Vehicles): 4th CSL connected to [4, 11, 12(investment)] & 2nd/11th wealth houses.\n- Maintenance / Retention: Strong [2, 4, 11] with controlled [6, 8, 12].\n- Shrink / Liquidation / Sale: Strong [3 (12th from 4th — parting with property), 5, 10, 12] without compensating 11.\n- Ancestral / Sudden / Leverage: [8, 9, 6 (loans/EMI)].`,
      `[KP CUSPS & 4-STEP SIGNIFICATORS]\n${formatKpModelBlocks(kpModel)}\n- Strong Asset Expansion [4, 11, 2] Significators: ${filteredAssetSigs.primaryStrong.join(', ') || 'None'}\n- Secondary Significators: ${filteredAssetSigs.secondaryAll.join(', ') || 'None'}\n- Liquidation/Erosion-Heavy [3, 8, 12]: ${filteredAssetSigs.excludedAsAdverse.join(', ') || 'None'}\n- 4th CSL: ${kp4Csl} | 2nd CSL: ${kp2Csl} | 11th CSL: ${kp11Csl}`,
      `[KP CHRONOLOGICAL DBA WINDOWS]\n${kpChrono.activeAndNearTermPdLines.join('\n')}\n\n${kpChrono.fullChronologicalAdLines.join('\n')}`,
      assetContextSection,
      `[OUTPUT STRUCTURE]\n${assetOutputStructure}`,
      `[FOCUS QUESTION]\nGive a complete KP Asset Capability & Forward Trajectory verdict (Expand vs. Maintain vs. Shrink), detailing which asset classes are supported, how assets are financed/retained, and the Dasha-Bhukti windows for acquiring, holding, or protecting assets.`
    ].join('\n\n');
  } else {
    systemInstruction =
      'You are a Classical Parashara & Jaimini Vedic Astrologer specializing in Asset Capability, Real Estate (D4), Wealth Durability (D2/D11), and Debt/Retention Analysis. Evaluate ONLY the natal chart artifacts and Vimshottari Dasha-Bhukti windows supplied below. Do NOT invent Gochara transits.';
    scopeLabel = 'Parashara & Jaimini Asset Capability (Expand / Maintain / Shrink — Pure Natal)';

    prompt = [
      `[NATAL BASIS — ZERO TRANSITS]\nLagna: ${evaluation.lagnaSign} (L1) | Janma Rashi: ${evaluation.moonSign} (M1) | Janma Star: ${evaluation.janmaStar} | Reference Date: ${todayIso}`,
      `[ASSET ANCHOR HOUSES & LORDS]\n- ${fmtPlanet('L2 (Liquid Wealth/Savings)', evaluation.planetsD1[h2.lord])} | Occupants: ${h2.occ.join(', ') || 'None'} | SAV: ${savH2}\n- ${fmtPlanet('L4 (Land/House/Fixed Assets)', evaluation.planetsD1[h4.lord])} | Occupants: ${h4.occ.join(', ') || 'None'} | SAV: ${savH4}\n- ${fmtPlanet('L11 (Multi-Stream Gains/Compounding)', evaluation.planetsD1[h11.lord])} | Occupants: ${h11.occ.join(', ') || 'None'} | SAV: ${savH11}\n- ${fmtPlanet('L6 (Loans/Mortgage/Debt)', evaluation.planetsD1[h6.lord])}\n- ${fmtPlanet('L8 (Inheritance/Hidden/Volatility)', evaluation.planetsD1[h8.lord])}\n- ${fmtPlanet('L9 (Fortune/Ancestral Grace)', evaluation.planetsD1[h9.lord])}\n- ${fmtPlanet('L12 (Expenses/Liquidation/Outflow)', evaluation.planetsD1[h12.lord])} | SAV: ${savH12}\n- Natural Karakas: Mars (Land/Real Estate), Venus (Vehicles/Luxury), Saturn (Older Assets/Long Holds), Jupiter (Expansion/Trusts), Mercury (Equities/Liquidity)`,
      `[D1 PLACEMENTS]\n${d1Lines.join('\n')}`,
      `[ASSET-CRITICAL DIVISIONAL CHARTS]\n${vargaLines.join('\n')}`,
      shadbalaRows.length ? `[SHADBALA STRENGTHS]\n${shadbalaRows.join('\n')}` : `[JAIMINI KARAKAS]\n${evaluation.jaiminiKarakas.map(k => `${k.rank}:${k.planet}(L${k.hL})`).join(' | ')}`,
      `[YOGAS & DOSHAS]\n${[...(evaluation.yogasAndDoshas?.rajaYogas || []).map(y => `- [RAJA] ${y.name}: ${y.condition}`), ...(evaluation.yogasAndDoshas?.generalYogas || []).map(y => `- [YOGA] ${y.name}: ${y.condition}`), ...(evaluation.yogasAndDoshas?.doshas || []).map(d => `- [DOSHA:${d.status}] ${d.name}`)].join('\n') || 'None'}`,
      `[VIMSHOTTARI ASSET & WEALTH WINDOWS]\nFull Spine:\n${mdOverviewLines.join('\n')}\n\nTop Property / Fixed Asset Windows:\n${bestHouseWindows.join('\n')}\n\nTop Wealth / Compounding Windows:\n${bestFinanceWindows.join('\n')}\n\nErosion / Liquidation / Debt Caution Windows:\n${watchWindows.join('\n')}`,
      assetContextSection,
      `[OUTPUT STRUCTURE]\n${assetOutputStructure}`,
      `[FOCUS QUESTION]\nGive a complete Parashara & Jaimini Asset Capability & Forward Trajectory verdict (Expand vs. Maintain vs. Shrink), detailing which asset classes are supported, how assets are financed/retained, what happens to existing assets moving ahead, and the key Dasha-Bhukti windows.`
    ].join('\n\n');
  }

  return {
    personId,
    systemId,
    profile: profile as NatalPersonProfileInput,
    placements,
    dashaTree,
    evaluation,
    lifetimeEval,
    kpModel,
    anchors: {
      fourthSign: h4.sign,
      fourthLord: h4.lord,
      secondSign: h2.sign,
      secondLord: h2.lord,
      eleventhSign: h11.sign,
      eleventhLord: h11.lord,
      eighthLord: h8.lord,
      twelfthLord: h12.lord,
      d4LagnaSign: d4Varga?.lagnaSign || 'N/A',
      d2Note: d2Varga ? `D2 ${d2Varga.lagnaSign}` : 'D2 N/A',
      savH4,
      savH2,
      savH11,
      kp4Csl,
      kp2Csl,
      kp11Csl,
      headline: `L4 ${h4.lord} · L2 ${h2.lord} · L11 ${h11.lord} · D4 ${d4Varga?.lagnaSign || 'N/A'} · KP 4CSL ${kp4Csl}`
    },
    currentAssetsNote: cleanAssetNote,
    promptResult: {
      prompt,
      systemInstruction,
      scope: 'general_lifetime',
      scopeLabel,
      sectionSummary: [],
      charCount: prompt.length,
      approxTokens: Math.round(prompt.length / 4),
      zeroTransitsVerified: true
    }
  };
}

export async function runAssetCapabilityAnalysis(params: {
  providerId: AssetProviderId;
  context: AssetCapabilityComputedContext;
  abortSignal?: AbortSignal;
}): Promise<StoredAssetCapabilityReport> {
  const res = await runNatalDashaAISynthesis({
    providerId: params.providerId,
    prompt: params.context.promptResult.prompt,
    systemInstruction: params.context.promptResult.systemInstruction,
    abortSignal: params.abortSignal
  });
  return {
    ...res,
    savedAt: res.success ? new Date().toISOString() : undefined,
    promptUsed: params.context.promptResult.prompt,
    systemInstructionUsed: params.context.promptResult.systemInstruction,
    currentAssetsNote: params.context.currentAssetsNote
  };
}

export function buildAssetFollowUpPrompt(params: {
  providerId: AssetProviderId;
  context: AssetCapabilityComputedContext;
  priorReport: StoredAssetCapabilityReport;
  followUpQuestion: string;
}): { prompt: string; systemInstruction: string } {
  const { context, priorReport, followUpQuestion } = params;
  const sys = priorReport.systemInstructionUsed || context.promptResult.systemInstruction;
  const basePrompt = priorReport.promptUsed || context.promptResult.prompt;
  const outIdx = basePrompt.indexOf('\n\n[OUTPUT STRUCTURE]\n');
  const coreBase = outIdx >= 0 ? basePrompt.slice(0, outIdx) : basePrompt;

  const priorTurns = (priorReport.followUps || [])
    .map((t, i) => `Q${i + 1}: ${t.question}\nA${i + 1}: ${t.answerMarkdown}`)
    .join('\n\n---\n\n');

  const fullPrompt = [
    coreBase,
    `[PRIOR ASSET CAPABILITY REPORT]\n${(priorReport.answerMarkdown || '').trim()}`,
    ...(priorTurns ? [`[PRIOR FOLLOW-UP Q&A]\n${priorTurns}`] : []),
    `[FOLLOW-UP QUESTION]\n${followUpQuestion.trim()}\n\nAnswer directly, concisely, and decisively in clean Markdown (Expand vs. Maintain vs. Shrink impact, exact houses/vargas/sub-lords, and Dasha-Bhukti timing; zero invented transits).`
  ].join('\n\n');

  return { prompt: fullPrompt, systemInstruction: sys };
}

export async function runAssetFollowUpQuestion(params: {
  providerId: AssetProviderId;
  context: AssetCapabilityComputedContext;
  priorReport: StoredAssetCapabilityReport;
  followUpQuestion: string;
  abortSignal?: AbortSignal;
}): Promise<{ turn?: AssetFollowUpTurn; cancelled?: boolean; error?: string }> {
  const built = buildAssetFollowUpPrompt(params);
  const res = await runNatalDashaAISynthesis({
    providerId: params.providerId,
    prompt: built.prompt,
    systemInstruction: built.systemInstruction,
    abortSignal: params.abortSignal
  });
  if (!res.success) {
    return { cancelled: res.cancelled, error: res.error || 'Asset follow-up failed.' };
  }
  return {
    turn: {
      id: `asset-fu-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      question: params.followUpQuestion.trim(),
      answerMarkdown: res.answerMarkdown,
      modelUsed: res.modelUsed,
      executionTimeMs: res.executionTimeMs,
      createdAt: new Date().toISOString(),
      promptUsed: built.prompt,
      systemInstructionUsed: built.systemInstruction,
      tokenTelemetry: res.tokenTelemetry
    }
  };
}
