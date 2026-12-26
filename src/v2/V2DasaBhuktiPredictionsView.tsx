import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  CalendarDays,
  Check,
  Compass,
  Copy,
  Loader2,
  Orbit,
  RotateCcw,
  Sparkles,
  Square
} from 'lucide-react';
import { ingestedPersonsRegistry } from '../data/apiService';
import storedPersonsData from '../data/stored_persons.json';
import { renderEditorialMarkdown } from '../components/ChartLifeHistorySection';
import {
  buildDasaBhuktiCompletePromptPayload,
  buildDasaPromisePromptPayload,
  buildPdCompletePromptPayload,
  buildPdPromisePromptPayload,
  computeDasaBhuktiBundle,
  computeDasaBhuktiTransitCapability,
  computePdPromiseAssessment,
  computePdTransitCapability,
  NON_MOON_TRANSIT_GRAHAS,
  runDasaBhuktiCompletePrediction,
  runPdCompletePrediction,
  TRAFFIC_LIGHT_META,
  type TrafficLight
} from './dasaBhuktiPredictionEngine';
import {
  getOverlayPredictionProvider,
  setOverlayPredictionProvider,
  type OverlayPredictionProvider
} from './overlaySpeakerService';

export interface V2DasaBhuktiPredictionsViewProps {
  personId: string;
  symbolicLabel?: string;
}

const GRAHA_SYMBOL: Record<string, string> = {
  Sun: '☉',
  Mars: '♂',
  Mercury: '☿',
  Jupiter: '♃',
  Venus: '♀',
  Saturn: '♄',
  Rahu: '☊',
  Ketu: '☋'
};

const LIGHT_ORDER: TrafficLight[] = ['green', 'yellow', 'red'];

function shortRange(start: string, end: string): string {
  return `${start} → ${end}`;
}

export const V2DasaBhuktiPredictionsView: React.FC<V2DasaBhuktiPredictionsViewProps> = ({
  personId,
  symbolicLabel
}) => {
  const activeRecord = useMemo(() => {
    return (
      ingestedPersonsRegistry[personId] ||
      (storedPersonsData as Record<string, any>)[personId] ||
      ingestedPersonsRegistry['001ME'] ||
      (storedPersonsData as Record<string, any>)['001ME']
    );
  }, [personId]);

  const activeProfile = activeRecord.profile;
  const placements = activeRecord.placements || [];
  const apiIntervals = activeRecord.dashaRecords;

  const [selectedMdIndex, setSelectedMdIndex] = useState<number | undefined>(undefined);
  const [selectedAdIndex, setSelectedAdIndex] = useState<number | undefined>(undefined);
  const [selectedPdIndex, setSelectedPdIndex] = useState<number | undefined>(undefined);

  // Scope: 'bhukti' (MD-AD) or 'pd' (MD-AD-PD) — both use the exact same Step 1 + Step 2 template!
  const [scope, setScope] = useState<'bhukti' | 'pd'>('bhukti');
  const [showTransitCapability, setShowTransitCapability] = useState<boolean>(false);

  // Shared AI provider (Gemini default / Fable switchable)
  const [provider, setProvider] = useState<OverlayPredictionProvider>(() =>
    getOverlayPredictionProvider()
  );
  const [aiMarkdown, setAiMarkdown] = useState<string>('');
  const [aiModelUsed, setAiModelUsed] = useState<string>('');
  const [aiLoading, setAiLoading] = useState<boolean>(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [copiedAi, setCopiedAi] = useState<boolean>(false);
  const [copiedPromisePrompt, setCopiedPromisePrompt] = useState<boolean>(false);
  const [copiedTransitPrompt, setCopiedTransitPrompt] = useState<boolean>(false);
  const abortRef = useRef<AbortController | null>(null);

  // Reset selected MD/AD/PD when switching person so no stale out-of-bounds index remains
  useEffect(() => {
    setSelectedMdIndex(undefined);
    setSelectedAdIndex(undefined);
    setSelectedPdIndex(undefined);
  }, [personId]);

  // Reset AI readout when switching person, MD, AD, PD, or scope
  useEffect(() => {
    abortRef.current?.abort();
    setAiLoading(false);
    setAiMarkdown('');
    setAiError(null);
    setAiModelUsed('');
  }, [personId, selectedMdIndex, selectedAdIndex, selectedPdIndex, scope]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const { dashaTree, evaluation, dasaPromise } = useMemo(
    () =>
      computeDasaBhuktiBundle({
        personId,
        profile: activeProfile,
        placements,
        apiIntervals,
        selectedMdIndex,
        selectedAdIndex
      }),
    [personId, activeProfile, placements, apiIntervals, selectedMdIndex, selectedAdIndex]
  );

  // Note: evaluateNatalDashaPromise expects 0-based array indices, while md.index / ad.index are 1-based.
  const activeMdIdx = Math.max(
    0,
    dashaTree.findIndex(m => m.index === evaluation.selectedMd.index)
  );
  const activeMdNode = dashaTree[activeMdIdx] || dashaTree[0];
  const adOptions = activeMdNode?.antardashas || [];
  const activeAdIdx = Math.max(
    0,
    adOptions.findIndex(a => a.index === evaluation.selectedAd.index)
  );
  const pdWalkthrough = evaluation.pdWalkthrough;

  // Auto-resolve currently active PD inside the selected AD when selectedPdIndex is undefined
  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const effectivePdIndex = useMemo(() => {
    if (
      selectedPdIndex !== undefined &&
      pdWalkthrough.some(w => w.pdOption.index === selectedPdIndex)
    ) {
      return selectedPdIndex;
    }
    const activeNow = pdWalkthrough.find(
      w => w.pdOption.startDate <= todayIso && todayIso <= w.pdOption.endDate
    );
    return activeNow ? activeNow.pdOption.index : pdWalkthrough[0]?.pdOption.index;
  }, [selectedPdIndex, pdWalkthrough, todayIso]);

  const { pdItem, pdPromise } = useMemo(
    () => computePdPromiseAssessment(evaluation, effectivePdIndex),
    [evaluation, effectivePdIndex]
  );

  const isPdScope = scope === 'pd';

  // Unified Step 1 assessment values for the active scope
  const step1Promise = isPdScope ? pdPromise : dasaPromise;
  const dasaMeta = TRAFFIC_LIGHT_META[step1Promise.light];
  const activeRangeStart = isPdScope ? pdItem.pdOption.startDate : evaluation.selectedAd.startDate;
  const activeRangeEnd = isPdScope ? pdItem.pdOption.endDate : evaluation.selectedAd.endDate;
  const activeDays = isPdScope ? pdItem.pdOption.totalDays : evaluation.selectedAd.totalDays;

  // Unified Step 2 Transit Capability (strictly Moon-free)
  const transitCap = useMemo(() => {
    if (!showTransitCapability) return null;
    return isPdScope
      ? computePdTransitCapability({ evaluation, pdItem, pdPromise })
      : computeDasaBhuktiTransitCapability({ evaluation, dasaPromise });
  }, [showTransitCapability, isPdScope, evaluation, pdItem, pdPromise, dasaPromise]);

  const transitMeta = transitCap ? TRAFFIC_LIGHT_META[transitCap.light] : null;

  const handleJumpCurrent = () => {
    setSelectedMdIndex(undefined);
    setSelectedAdIndex(undefined);
    setSelectedPdIndex(undefined);
  };

  const handleSwitchProvider = (next: OverlayPredictionProvider) => {
    setProvider(next);
    setOverlayPredictionProvider(next);
  };

  const copyToClipboard = async (text: string, onSuccess: () => void) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } catch {}
      document.body.removeChild(ta);
    }
    onSuccess();
  };

  const handleCopyPromisePrompt = () => {
    const payload = isPdScope
      ? buildPdPromisePromptPayload(evaluation, pdItem, pdPromise)
      : buildDasaPromisePromptPayload(evaluation, dasaPromise);
    void copyToClipboard(payload.formatted, () => {
      setCopiedPromisePrompt(true);
      window.setTimeout(() => setCopiedPromisePrompt(false), 1800);
    });
  };

  const handleCopyTransitPrompt = () => {
    if (!transitCap) return;
    const payload = isPdScope
      ? buildPdCompletePromptPayload(
          evaluation,
          pdItem,
          pdPromise,
          transitCap as ReturnType<typeof computePdTransitCapability>
        )
      : buildDasaBhuktiCompletePromptPayload(evaluation, dasaPromise, transitCap);
    void copyToClipboard(payload.formatted, () => {
      setCopiedTransitPrompt(true);
      window.setTimeout(() => setCopiedTransitPrompt(false), 1800);
    });
  };

  const handleGeneratePrediction = async () => {
    if (!transitCap) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setAiLoading(true);
    setAiError(null);
    setAiMarkdown('');

    const res = isPdScope
      ? await runPdCompletePrediction({
          evaluation,
          pdItem,
          pdPromise,
          transitCap: transitCap as ReturnType<typeof computePdTransitCapability>,
          providerId: provider,
          abortSignal: controller.signal
        })
      : await runDasaBhuktiCompletePrediction({
          evaluation,
          dasaPromise,
          transitCap,
          providerId: provider,
          abortSignal: controller.signal
        });

    if (controller.signal.aborted) return;

    setAiLoading(false);
    if (!res.success) {
      setAiError(res.error || 'Could not generate prediction. Please check your provider settings.');
      return;
    }
    setAiMarkdown(res.answerMarkdown);
    setAiModelUsed(res.modelUsed);
  };

  const handleCopyAi = () => {
    if (!aiMarkdown) return;
    void copyToClipboard(aiMarkdown, () => {
      setCopiedAi(true);
      window.setTimeout(() => setCopiedAi(false), 1800);
    });
  };

  const activeTitle = isPdScope
    ? `${evaluation.mdSummary.planet} MD – ${evaluation.adSummary.planet} AD – ${pdItem.pdSummary.planet} PD`
    : `${evaluation.mdSummary.planet} MD – ${evaluation.adSummary.planet} AD`;

  return (
    <div className="max-w-[1220px] mx-auto space-y-4">
      <div className="v2-twilight-canvas rounded-3xl overflow-hidden p-4 sm:p-5 lg:p-6 space-y-5">
        {/* ================================================================= */}
        {/* HEADER + MD / AD (BHUKTI) / PD SELECTORS + LEVEL SWITCH           */}
        {/* ================================================================= */}
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="v2-solar-orb w-10 h-10 rounded-full flex items-center justify-center shrink-0">
                <Compass className="w-5 h-5 text-[#1e2d5c]" />
              </div>
              <div className="min-w-0">
                <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight leading-none">
                  Dasa Bhukti Predictions
                </h1>
                <p className="text-[11px] text-sky-100/75 mt-1 tabular-nums flex flex-wrap items-center gap-x-2">
                  <span>{symbolicLabel || activeProfile.person_name}</span>
                  <span aria-hidden="true">·</span>
                  <span>Dasa–Bhukti &amp; Bhukti–PD Capabilities</span>
                  <span aria-hidden="true">·</span>
                  <span>8-Graha Transit (No Moon)</span>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Same Step 1 + Step 2 template toggle: Bhukti (MD-AD) vs PD (MD-AD-PD) */}
              <div className="inline-flex rounded-xl border border-white/20 bg-[#152246]/80 p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setScope('bhukti')}
                  className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer transition ${
                    !isPdScope
                      ? 'bg-[#8ad4ff] text-[#152246] shadow-sm'
                      : 'text-sky-100/75 hover:text-white'
                  }`}
                >
                  Dasa–Bhukti (MD·AD)
                </button>
                <button
                  type="button"
                  onClick={() => setScope('pd')}
                  className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer transition ${
                    isPdScope
                      ? 'bg-emerald-300 text-[#152246] shadow-sm'
                      : 'text-sky-100/75 hover:text-white'
                  }`}
                >
                  Bhukti–PD (MD·AD·PD)
                </button>
              </div>

              <button
                type="button"
                onClick={handleJumpCurrent}
                className="h-8 px-3 rounded-lg bg-white/[0.10] hover:bg-white/[0.18] border border-white/[0.18] text-[11px] font-semibold text-[#ffe082] flex items-center gap-1.5 cursor-pointer transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Current</span>
              </button>
            </div>
          </div>

          {/* MD / AD / PD Selector Bar */}
          <div className="v2-main-chart-stage rounded-2xl p-3.5 grid grid-cols-1 md:grid-cols-[1fr_1.1fr_1.1fr_auto] gap-3 items-end">
            <label className="space-y-1 min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-sky-100/75">
                Mahadasha (Dasa)
              </span>
              <select
                value={activeMdIdx}
                onChange={e => {
                  setSelectedMdIndex(Number(e.target.value));
                  setSelectedAdIndex(0);
                  setSelectedPdIndex(undefined);
                }}
                className="w-full h-9 rounded-xl px-3 bg-[#152246]/90 border border-white/20 text-xs font-semibold text-[#ffe082] focus:outline-none focus:ring-1 focus:ring-[#8ad4ff] cursor-pointer"
              >
                {dashaTree.map((md, idx) => (
                  <option key={`${md.index}-${md.startDate}`} value={idx} className="bg-[#152246] text-white">
                    {md.cleanMdLord} MD ({md.startDate.slice(0, 4)}–{md.endDate.slice(0, 4)})
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-sky-100/75">
                Antardasha (Bhukti)
              </span>
              <select
                value={activeAdIdx}
                onChange={e => {
                  setSelectedAdIndex(Number(e.target.value));
                  setSelectedPdIndex(undefined);
                }}
                className="w-full h-9 rounded-xl px-3 bg-[#152246]/90 border border-white/20 text-xs font-semibold text-[#9ce0ff] focus:outline-none focus:ring-1 focus:ring-[#8ad4ff] cursor-pointer"
              >
                {adOptions.map((ad, idx) => (
                  <option key={`${ad.index}-${ad.startDate}`} value={idx} className="bg-[#152246] text-white">
                    {activeMdNode?.cleanMdLord || ad.mdLord}–{ad.cleanAdLord} ({ad.startDate} → {ad.endDate})
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-200/85">
                Pratyantardasha (PD)
              </span>
              <select
                value={effectivePdIndex}
                onChange={e => {
                  setSelectedPdIndex(Number(e.target.value));
                  setScope('pd');
                }}
                className="w-full h-9 rounded-xl px-3 bg-[#152246]/90 border border-emerald-300/35 text-xs font-semibold text-emerald-200 focus:outline-none focus:ring-1 focus:ring-emerald-300 cursor-pointer"
              >
                {pdWalkthrough.map(w => (
                  <option key={w.pdOption.index} value={w.pdOption.index} className="bg-[#152246] text-white">
                    {w.pdOption.cleanPdLord} PD ({w.pdOption.startDate} → {w.pdOption.endDate})
                  </option>
                ))}
              </select>
            </label>

            <div className="px-3 h-9 rounded-xl bg-white/[0.08] border border-white/15 flex items-center justify-center gap-2 text-[11px] font-mono text-sky-100 tabular-nums whitespace-nowrap">
              <CalendarDays className="w-3.5 h-3.5 text-[#ffd56b]" />
              <span>{activeDays} days</span>
            </div>
          </div>
        </div>

        {/* ================================================================= */}
        {/* STEP 1: NATAL PROMISE (GREEN / YELLOW / RED) — BHUKTI OR PD       */}
        {/* ================================================================= */}
        <section
          className={`v2-main-chart-stage rounded-2xl p-4 sm:p-5 border ${dasaMeta.borderCls} ${dasaMeta.glowCls} space-y-4`}
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1.5 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] font-bold uppercase tracking-wider text-sky-100/75">
                  Step 1 · {isPdScope ? 'Natal Bhukti–PD Promise' : 'Natal Dasa–Bhukti Promise'}
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 text-[10.5px] font-bold px-2.5 py-0.5 rounded-full border ${dasaMeta.badgeCls}`}
                >
                  <span className={`w-2 h-2 rounded-full ${dasaMeta.dotCls}`} />
                  <span>{dasaMeta.label}</span>
                </span>
              </div>
              <h2 className="text-lg sm:text-xl font-bold text-white leading-snug">
                {activeTitle}
              </h2>
              <p className="text-xs text-sky-100/80">
                {dasaMeta.meaning} · {shortRange(activeRangeStart, activeRangeEnd)}
              </p>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <div className={`px-4 py-2.5 rounded-2xl border text-center ${dasaMeta.badgeCls}`}>
                <div className="text-[9.5px] uppercase tracking-wider opacity-85 font-bold">
                  {isPdScope ? 'PD Score' : 'Dasa Score'}
                </div>
                <div className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums leading-none mt-0.5">
                  {step1Promise.score}
                  <span className="text-xs opacity-75">/100</span>
                </div>
              </div>
            </div>
          </div>

          {/* Lord Summary Cards */}
          <div className={`grid grid-cols-1 ${isPdScope ? 'md:grid-cols-3' : 'md:grid-cols-3'} gap-3`}>
            <div className="rounded-xl bg-white/[0.06] border border-white/[0.12] p-3 space-y-1">
              <div className="flex items-center justify-between gap-2 text-[10px] uppercase tracking-wider text-[#ffe082] font-bold">
                <span>MD · {evaluation.mdSummary.planet}</span>
                <span className="font-mono">{step1Promise.mdScore}/100</span>
              </div>
              <div className="text-xs font-semibold text-white">
                {evaluation.mdSummary.signName} (H{evaluation.mdSummary.hLagna}) · {evaluation.mdSummary.dignity}
              </div>
              <div className="text-[10.5px] text-sky-100/75">
                ★ {evaluation.mdSummary.nakshatra} P{evaluation.mdSummary.pada} · D9 {evaluation.mdSummary.d9Sign} ({evaluation.mdSummary.d9Dignity})
              </div>
            </div>

            <div className="rounded-xl bg-white/[0.06] border border-white/[0.12] p-3 space-y-1">
              <div className="flex items-center justify-between gap-2 text-[10px] uppercase tracking-wider text-[#9ce0ff] font-bold">
                <span>AD (Bhukti) · {evaluation.adSummary.planet}</span>
                <span className="font-mono">{step1Promise.adScore}/100</span>
              </div>
              <div className="text-xs font-semibold text-white">
                {evaluation.adSummary.signName} (H{evaluation.adSummary.hLagna}) · {evaluation.adSummary.dignity}
              </div>
              <div className="text-[10.5px] text-sky-100/75">
                ★ {evaluation.adSummary.nakshatra} P{evaluation.adSummary.pada} · D9 {evaluation.adSummary.d9Sign} ({evaluation.adSummary.d9Dignity})
              </div>
            </div>

            {isPdScope ? (
              <div className="rounded-xl bg-emerald-400/10 border border-emerald-300/35 p-3 space-y-1">
                <div className="flex items-center justify-between gap-2 text-[10px] uppercase tracking-wider text-emerald-200 font-bold">
                  <span>PD · {pdItem.pdSummary.planet}</span>
                  <span className="font-mono">{pdPromise.pdScore}/100</span>
                </div>
                <div className="text-xs font-semibold text-white">
                  {pdItem.pdSummary.signName} (H{pdItem.pdSummary.hLagna}) · {pdItem.pdSummary.dignity}
                </div>
                <div className="text-[10.5px] text-emerald-100/80">
                  ★ {pdItem.pdSummary.nakshatra} P{pdItem.pdSummary.pada} · D9 {pdItem.pdSummary.d9Sign} ({pdItem.pdSummary.d9Dignity})
                </div>
              </div>
            ) : (
              <div className="rounded-xl bg-white/[0.06] border border-white/[0.12] p-3 space-y-1">
                <div className="flex items-center justify-between gap-2 text-[10px] uppercase tracking-wider text-emerald-200 font-bold">
                  <span>MD–AD Sambandha</span>
                  <span className="font-mono">
                    {dasaPromise.sambandhaBonus >= 0 ? `+${dasaPromise.sambandhaBonus}` : dasaPromise.sambandhaBonus}
                  </span>
                </div>
                <div className="text-xs font-semibold text-white">
                  {evaluation.mdAdSambandha.patternLabel}
                </div>
                <div className="text-[10.5px] text-sky-100/75">
                  {evaluation.mdAdSambandha.friendshipLabel} · {evaluation.mdAdSambandha.houseDistanceD1} houses apart
                </div>
              </div>
            )}
          </div>

          {isPdScope && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px]">
              <div className="rounded-xl bg-white/[0.05] border border-white/[0.10] px-3 py-2 text-sky-100/90">
                <strong className="text-[#9ce0ff]">AD–PD Link:</strong> {pdItem.linkToAd.patternLabel} · {pdItem.linkToAd.friendshipLabel} ({pdItem.linkToAd.houseDistanceD1} houses apart)
              </div>
              <div className="rounded-xl bg-white/[0.05] border border-white/[0.10] px-3 py-2 text-sky-100/90">
                <strong className="text-[#ffe082]">MD–PD Link:</strong> {pdItem.linkToMd.patternLabel} · {pdItem.linkToMd.friendshipLabel} ({pdItem.linkToMd.houseDistanceD1} houses apart)
              </div>
            </div>
          )}

          {/* General Natal Promise + Chart Promise Overview (6 domains) */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
              <span className="uppercase tracking-wider font-bold text-sky-100/80">
                Chart Promise Baseline (Avg {step1Promise.chartBaselineAvg}%)
              </span>
              <span className="text-sky-100/65">
                Green = Happy · Yellow = In-Between · Red = Careful
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
              {step1Promise.aspectScores.map(asp => {
                const aMeta = TRAFFIC_LIGHT_META[asp.light];
                return (
                  <div
                    key={asp.id}
                    className={`rounded-xl border p-2.5 space-y-1 ${aMeta.badgeCls}`}
                    title={asp.verdict}
                  >
                    <div className="flex items-center justify-between gap-1 text-[10px] font-bold">
                      <span className="truncate">{asp.label}</span>
                      <span className={`w-2 h-2 rounded-full shrink-0 ${aMeta.dotCls}`} />
                    </div>
                    <div className="text-base font-extrabold font-mono tabular-nums leading-none">
                      {asp.score}%
                    </div>
                    <div className="text-[9.5px] opacity-80 truncate">{asp.tone}</div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Step 1 Actions: Copy Promise Prompt + Toggle Step 2 Transit Capability */}
          <div className="pt-2 border-t border-white/[0.12] flex flex-wrap items-center justify-between gap-3">
            <div className="text-[11px] text-sky-100/80 max-w-2xl">
              Now inspect how the <strong>8 non-Moon transiting planets</strong>, their <strong>Nakshatra-Pada moves</strong>, and <strong>mutual star/pada exchanges</strong> serve or disturb this {isPdScope ? 'PD sub-period' : 'Dasa–Bhukti'} promise.
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopyPromisePrompt}
                className="px-3.5 py-2.5 rounded-xl text-xs font-semibold border border-white/20 bg-white/[0.08] hover:bg-white/[0.16] text-sky-100 inline-flex items-center gap-1.5 cursor-pointer transition"
                title={`Copy the ${isPdScope ? 'PD' : 'Dasa-Bhukti'} Natal Promise prompt`}
              >
                {copiedPromisePrompt ? (
                  <Check className="w-3.5 h-3.5 text-emerald-300" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedPromisePrompt ? 'Prompt Copied' : 'Copy Promise Prompt'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowTransitCapability(prev => !prev)}
                className={`px-4 py-2.5 rounded-xl text-xs font-bold border inline-flex items-center gap-2 cursor-pointer transition shadow-sm ${
                  showTransitCapability
                    ? 'bg-[#ffd56b] text-[#152246] border-white/80 shadow-[0_0_20px_rgba(255,213,107,0.45)]'
                    : 'bg-[#8ad4ff] hover:bg-[#a6e0ff] text-[#152246] border-white/50 shadow-[0_0_18px_rgba(138,212,255,0.35)]'
                }`}
              >
                <Orbit className="w-4 h-4" />
                <span>
                  {showTransitCapability
                    ? 'Hide Transit Capability'
                    : `Check ${isPdScope ? 'PD ' : ''}Transit Capability (No Moon)`}
                </span>
              </button>
            </div>
          </div>
        </section>

        {/* ================================================================= */}
        {/* STEP 2: TRANSIT CAPABILITY + 3×3 COMBO THEME + PADA EXCHANGES     */}
        {/* ================================================================= */}
        {showTransitCapability && transitCap && transitMeta && (
          <div className="space-y-4">
            {/* Combination Verdict Hero Banner */}
            <section
              className={`rounded-2xl border bg-gradient-to-br p-4 sm:p-5 space-y-4 ${transitCap.combo.toneCls}`}
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1.5 max-w-3xl">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider opacity-85">
                      Step 2 · {isPdScope ? 'PD' : 'Dasa–Bhukti'} Combined Theme (Moon Excluded)
                    </span>
                    <span className={`inline-flex items-center gap-1.5 text-[10px] font-bold px-2 py-0.5 rounded-full border ${dasaMeta.badgeCls}`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${dasaMeta.dotCls}`} />
                      {isPdScope ? 'PD' : 'Dasa'} {dasaMeta.shortLabel} ({step1Promise.score})
                    </span>
                    <span className="text-xs font-bold opacity-80">+</span>
                    <span className={`inline-flex items-center gap-1.5 text-[10px] font-bold px-2 py-0.5 rounded-full border ${transitMeta.badgeCls}`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${transitMeta.dotCls}`} />
                      Transit {transitMeta.shortLabel} ({transitCap.score})
                    </span>
                  </div>
                  <h3 className="text-lg sm:text-xl font-extrabold text-white leading-snug">
                    {transitCap.combo.headline}
                  </h3>
                  <p className="text-xs sm:text-[13px] text-white/90 leading-relaxed">
                    {transitCap.combo.summary}
                  </p>
                </div>

                <div className={`px-4 py-2.5 rounded-2xl border text-center shrink-0 ${transitMeta.badgeCls}`}>
                  <div className="text-[9.5px] uppercase tracking-wider opacity-85 font-bold">
                    Transit Score
                  </div>
                  <div className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums leading-none mt-0.5">
                    {transitCap.score}
                    <span className="text-xs opacity-75">/100</span>
                  </div>
                </div>
              </div>

              {/* Visual 3×3 Theme Combination Matrix */}
              <div className="rounded-xl bg-[#0e1730]/55 border border-white/15 p-3 space-y-2 overflow-x-auto">
                <div className="text-[10px] font-bold uppercase tracking-wider text-sky-100/80">
                  {isPdScope ? 'PD Promise' : 'Dasa Promise'} × Transit Support Matrix (Active Cell Highlighted)
                </div>
                <table className="w-full min-w-[460px] text-[10.5px] border-separate border-spacing-1.5">
                  <thead>
                    <tr>
                      <th className="text-left text-sky-100/65 font-semibold px-2 py-1">
                        {isPdScope ? 'PD' : 'Dasa'} ↓ / Transit →
                      </th>
                      {LIGHT_ORDER.map(tL => (
                        <th
                          key={`col-${tL}`}
                          className={`px-2 py-1 rounded-lg border font-bold uppercase text-center ${TRAFFIC_LIGHT_META[tL].badgeCls}`}
                        >
                          {tL}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {LIGHT_ORDER.map(dL => (
                      <tr key={`row-${dL}`}>
                        <td
                          className={`px-2 py-1.5 rounded-lg border font-bold uppercase ${TRAFFIC_LIGHT_META[dL].badgeCls}`}
                        >
                          {isPdScope ? 'PD' : 'Dasa'} {dL}
                        </td>
                        {LIGHT_ORDER.map(tL => {
                          const isActive = dL === step1Promise.light && tL === transitCap.light;
                          const shortLabel =
                            dL === 'green' && tL === 'green'
                              ? 'Reaping Period'
                              : dL === 'green' && tL === 'yellow'
                              ? 'Steady Growth'
                              : dL === 'green' && tL === 'red'
                              ? 'Protected Test'
                              : dL === 'yellow' && tL === 'green'
                              ? 'Upward Lift'
                              : dL === 'yellow' && tL === 'yellow'
                              ? 'Balanced'
                              : dL === 'yellow' && tL === 'red'
                              ? 'Cautious Stretch'
                              : dL === 'red' && tL === 'green'
                              ? 'Relief in Storm'
                              : dL === 'red' && tL === 'yellow'
                              ? 'Partial Cushion'
                              : 'Very Careful';
                          return (
                            <td
                              key={`cell-${dL}-${tL}`}
                              className={`px-2 py-1.5 rounded-lg border text-center transition ${
                                isActive
                                  ? 'bg-white text-[#132042] font-extrabold border-white ring-2 ring-[#ffe082] shadow-[0_0_16px_rgba(255,224,130,0.65)]'
                                  : 'bg-white/[0.05] text-sky-100/65 border-white/[0.08]'
                              }`}
                            >
                              {isActive ? `★ ${shortLabel}` : shortLabel}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* 8-Graha Transit Capability Cards (NO Moon) */}
            <section className="v2-main-chart-stage rounded-2xl p-4 sm:p-5 space-y-3">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Orbit className="w-4 h-4 text-[#8ad4ff]" />
                  <span>All 8 Non-Moon Transiting Planets ({NON_MOON_TRANSIT_GRAHAS.join(', ')})</span>
                </h3>
                <p className="text-[10.5px] text-sky-100/70">
                  Evaluated across {transitCap.sampleCount} checkpoints ({transitCap.startDate} → {transitCap.endDate}). Moon is strictly excluded.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {transitCap.grahaRows.map(row => {
                  const rMeta = TRAFFIC_LIGHT_META[row.verdict];
                  return (
                    <div
                      key={row.graha}
                      className="rounded-xl bg-white/[0.06] border border-white/[0.12] p-3 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-white flex items-center gap-1.5">
                          <span className="text-base">{GRAHA_SYMBOL[row.graha]}</span>
                          <span>{row.graha}</span>
                          {row.hasRetrograde && (
                            <sup className="text-[9px] font-bold text-[#ffd56b]">R</sup>
                          )}
                        </span>
                        <span
                          className={`text-[9.5px] font-mono font-bold px-1.5 py-0.5 rounded-full border inline-flex items-center gap-1 ${rMeta.badgeCls}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${rMeta.dotCls}`} />
                          {row.scoreDelta >= 0 ? `+${row.scoreDelta}` : row.scoreDelta}
                        </span>
                      </div>
                      <div className="text-[10.5px] font-mono text-sky-100/90 tabular-nums">
                        {row.signsVisited.join(' → ')} · H{row.housesVisited.join(', H')}
                      </div>
                      <div className="text-[10px] text-sky-100/75 leading-snug">
                        {row.dominantDignity} · {row.padaShiftCount} Pada spans
                      </div>
                      <div className="text-[10px] text-white/85 leading-snug pt-1 border-t border-white/[0.08]">
                        {row.note}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Nakshatra-Pada Exchanges & Key Shifts */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <section className="v2-main-chart-stage rounded-2xl p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <ArrowLeftRight className="w-4 h-4 text-[#ffe082]" />
                    <span>Nakshatra-Pada Exchanges ({transitCap.padaExchanges.length})</span>
                  </h3>
                  <span className="text-[10px] font-mono text-sky-100/65">
                    Transit⇄Transit &amp; Transit⇄Natal
                  </span>
                </div>

                {transitCap.padaExchanges.length === 0 ? (
                  <p className="text-xs text-sky-100/70 rounded-xl bg-white/[0.05] border border-white/[0.10] p-3">
                    No mutual Nakshatra-Pada exchanges detected among the 8 non-Moon planets during this window.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
                    {transitCap.padaExchanges.map((ex, idx) => {
                      const exMeta = TRAFFIC_LIGHT_META[ex.tone];
                      return (
                        <div
                          key={`ex-${idx}`}
                          className={`rounded-xl border p-2.5 space-y-1 text-xs ${exMeta.badgeCls}`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <span className="font-bold text-white">
                              {ex.planetA} ({ex.planetAStar} P{ex.planetAPada}) ⇄ {ex.planetB} ({ex.planetBStar} P{ex.planetBPada})
                            </span>
                            {ex.samePada && (
                              <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-[#ffd56b] text-[#152246]">
                                Exact Pada
                              </span>
                            )}
                          </div>
                          <div className="font-mono text-[10px] opacity-85 tabular-nums">
                            {shortRange(ex.startDate, ex.endDate)}
                          </div>
                          <p className="text-[10.5px] opacity-95 leading-snug">{ex.summary}</p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              <section className="v2-main-chart-stage rounded-2xl p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-emerald-300" />
                    <span>Key Nakshatra-Pada Shifts ({transitCap.keyPadaShifts.length})</span>
                  </h3>
                  <span className="text-[10px] font-mono text-sky-100/65">No Moon</span>
                </div>

                <div className="space-y-1.5 max-h-[340px] overflow-y-auto pr-1">
                  {transitCap.keyPadaShifts.map((sp, idx) => (
                    <div
                      key={`ps-${idx}`}
                      className={`rounded-xl border px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[10.5px] ${
                        sp.matchesNatalLord
                          ? 'bg-[#ffd56b]/18 border-[#ffd56b]/55 text-white'
                          : 'bg-white/[0.05] border-white/[0.10] text-sky-100/90'
                      }`}
                    >
                      <div className="min-w-0">
                        <span className="font-bold text-white">
                          {GRAHA_SYMBOL[sp.graha]} {sp.graha}
                          {sp.isRetrograde ? ' (R)' : ''}
                        </span>
                        <span className="mx-1.5 opacity-50">·</span>
                        <span>
                          {sp.nakshatra} <strong>P{sp.pada}</strong> ({sp.nakshatraLord})
                        </span>
                        <span className="mx-1.5 opacity-50">·</span>
                        <span className="font-mono">
                          {sp.signName} H{sp.houseFromLagna}
                        </span>
                        {sp.matchesNatalLord && (
                          <div className="text-[9.5px] font-semibold text-[#ffe082] mt-0.5">
                            ★ {sp.matchesNatalLord}
                          </div>
                        )}
                      </div>
                      <span className="font-mono text-[9.5px] opacity-80 tabular-nums shrink-0">
                        {shortRange(sp.startDate, sp.endDate)}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            </div>

            {/* Complete Prediction Synthesis + Copy Full Prompt (Gemini / Fable) */}
            <section className="v2-main-chart-stage rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-[#ffe082]" />
                    <span>Complete {isPdScope ? 'PD' : 'Dasa-Bhukti'} + Transit Prediction</span>
                  </h3>
                  <p className="text-[10.5px] text-sky-100/70">
                    Synthesizes your {transitCap.combo.code} theme, all 8 non-Moon transits, Nakshatra-Pada shifts, and exchanges.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyTransitPrompt}
                    className="px-3 py-2 rounded-xl border border-white/20 bg-white/[0.08] hover:bg-white/[0.16] text-sky-100 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition"
                    title={`Copy the complete ${isPdScope ? 'PD' : 'Dasa-Bhukti'} + 8-graha Transit Capability prompt (no Moon)`}
                  >
                    {copiedTransitPrompt ? (
                      <Check className="w-3.5 h-3.5 text-emerald-300" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedTransitPrompt ? 'Prompt Copied' : 'Copy Full Prompt'}</span>
                  </button>

                  <div className="inline-flex rounded-lg border border-white/15 bg-white/[0.06] p-0.5 text-[10.5px]">
                    <button
                      type="button"
                      onClick={() => handleSwitchProvider('gemini_pro')}
                      className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer transition ${
                        provider === 'gemini_pro'
                          ? 'bg-sky-500 text-white'
                          : 'text-sky-100/75 hover:text-white'
                      }`}
                    >
                      Gemini
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSwitchProvider('claude_fable')}
                      className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer transition ${
                        provider === 'claude_fable'
                          ? 'bg-purple-500 text-white'
                          : 'text-sky-100/75 hover:text-white'
                      }`}
                    >
                      Fable
                    </button>
                  </div>

                  {aiLoading ? (
                    <button
                      type="button"
                      onClick={() => abortRef.current?.abort()}
                      className="px-3.5 py-2 rounded-xl bg-rose-500/25 border border-rose-400/50 text-rose-100 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Square className="w-3 h-3 fill-current" />
                      <span>Stop</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleGeneratePrediction()}
                      className="px-4 py-2 rounded-xl bg-[#ffd56b] hover:bg-[#ffe082] text-[#152246] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition shadow-sm"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>
                        Generate via {provider === 'gemini_pro' ? 'Gemini' : 'Fable'}
                      </span>
                    </button>
                  )}
                </div>
              </div>

              {aiLoading && (
                <div className="rounded-xl bg-white/[0.06] border border-sky-300/35 px-4 py-3 text-xs text-sky-100 flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-[#8ad4ff]" />
                  <span>
                    Synthesizing {activeTitle} promise, 8 non-Moon transits, and Nakshatra-Pada exchanges via {provider === 'gemini_pro' ? 'Gemini' : 'Fable'}...
                  </span>
                </div>
              )}

              {aiError && (
                <div className="rounded-xl bg-rose-500/20 border border-rose-400/45 px-4 py-3 text-xs text-rose-100">
                  {aiError}
                </div>
              )}

              {aiMarkdown && (
                <div className="rounded-xl bg-[#101a35]/80 border border-white/15 p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10 text-[10.5px] text-sky-100/75">
                    <span>
                      Synthesized by <strong className="text-white">{aiModelUsed || (provider === 'gemini_pro' ? 'Gemini' : 'Fable')}</strong> · Moon excluded
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyAi}
                      className="px-2 py-0.5 rounded bg-white/[0.10] hover:bg-white/[0.18] text-white inline-flex items-center gap-1 cursor-pointer"
                    >
                      {copiedAi ? <Check className="w-3 h-3 text-emerald-300" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedAi ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                  <div className="text-xs sm:text-[13px] leading-relaxed text-slate-100">
                    {renderEditorialMarkdown(aiMarkdown)}
                  </div>
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
};
