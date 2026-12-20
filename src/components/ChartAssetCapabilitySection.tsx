import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Columns,
  Copy,
  Download,
  Eye,
  HardDrive,
  Landmark,
  Loader2,
  Lock,
  MessageSquarePlus,
  Send,
  Sparkles,
  Trash2,
  XCircle
} from 'lucide-react';
import { DashaIntervalItem } from '../data/apiService';
import { NatalPlacement, PersonMaster } from '../data/horoscopeData';
import { NatalV1EnrichmentInput } from '../services/natalDashaPromiseEngine';
import { fetchPersonFullLifelineBundle } from '../services/lifeHistoryService';
import {
  AssetFollowUpTurn,
  AssetProviderId,
  AssetReportsBySlot,
  AssetStorageSlotId,
  AssetSystemId,
  buildAssetCapabilityContext,
  formatAssetPromptForCopy,
  resolveAssetStorageSlot,
  runAssetCapabilityAnalysis,
  runAssetFollowUpQuestion,
  StoredAssetCapabilityReport
} from '../services/assetCapabilityService';
import { downloadAssetCapabilityPdf } from '../services/assetAndGeneralPdfExport';
import { renderEditorialMarkdown } from './ChartLifeHistorySection';

interface ChartAssetCapabilitySectionProps {
  personId: string;
  profile: Partial<PersonMaster> & { person_id: string; person_name?: string };
  symbolicLabel?: string;
  placements: NatalPlacement[];
  enrichment?: NatalV1EnrichmentInput;
  expanded: boolean;
  onToggleExpand: () => void;
  reports: AssetReportsBySlot;
  isLoadingSavedReports?: boolean;
  defaultProvider?: AssetProviderId;
  runEnabled?: boolean;
  hasSavedReport?: boolean;
  onConsumeRunGate?: () => Promise<void> | void;
  onReportGenerated: (slotId: AssetStorageSlotId, result: StoredAssetCapabilityReport) => void;
  onFollowUpGenerated?: (slotId: AssetStorageSlotId, turn: AssetFollowUpTurn) => void;
  onReportDeleted?: (slotId: AssetStorageSlotId) => Promise<void> | void;
}

export const ChartAssetCapabilitySection: React.FC<ChartAssetCapabilitySectionProps> = ({
  personId,
  profile,
  symbolicLabel,
  placements,
  enrichment,
  expanded,
  onToggleExpand,
  reports,
  isLoadingSavedReports = false,
  defaultProvider = 'gemini_pro',
  runEnabled = false,
  hasSavedReport = false,
  onConsumeRunGate,
  onReportGenerated,
  onFollowUpGenerated,
  onReportDeleted
}) => {
  const [loadedIntervals, setLoadedIntervals] = useState<DashaIntervalItem[] | undefined>(undefined);
  const [loadedEnrichment, setLoadedEnrichment] = useState<NatalV1EnrichmentInput | undefined>(enrichment);
  const [activeSystem, setActiveSystem] = useState<AssetSystemId>('parashara_jaimini');
  const [compareMode, setCompareMode] = useState<boolean>(false);
  const [selectedProvider, setSelectedProvider] = useState<AssetProviderId>(() =>
    defaultProvider === 'claude_fable' ? 'claude_fable' : 'gemini_pro'
  );
  const [currentAssetsNote, setCurrentAssetsNote] = useState<string>('');
  const [runningSlot, setRunningSlot] = useState<AssetStorageSlotId | null>(null);
  const [copiedPrompt, setCopiedPrompt] = useState<boolean>(false);
  const [confirmDeleteSlot, setConfirmDeleteSlot] = useState<AssetStorageSlotId | null>(null);
  const [isDeletingSlot, setIsDeletingSlot] = useState<AssetStorageSlotId | null>(null);

  const [askComposerOpen, setAskComposerOpen] = useState<boolean>(false);
  const [followUpDraft, setFollowUpDraft] = useState<string>('');
  const [runningFollowUpSlot, setRunningFollowUpSlot] = useState<AssetStorageSlotId | null>(null);
  const [followUpError, setFollowUpError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const followUpAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoadedIntervals(undefined);
    setLoadedEnrichment(enrichment);
    setCompareMode(false);
    setAskComposerOpen(false);
    setFollowUpDraft('');
    setFollowUpError(null);

    fetchPersonFullLifelineBundle(personId, profile, placements).then(bundle => {
      if (cancelled) return;
      if (bundle.apiIntervals?.length) setLoadedIntervals(bundle.apiIntervals);
      if (bundle.enrichment) setLoadedEnrichment(bundle.enrichment);
    });

    return () => {
      cancelled = true;
      abortRef.current?.abort();
      followUpAbortRef.current?.abort();
    };
  }, [personId]);

  const computedContext = useMemo(() => {
    return buildAssetCapabilityContext({
      personId,
      systemId: activeSystem,
      profile,
      placements,
      apiIntervals: loadedIntervals,
      enrichment: loadedEnrichment || enrichment,
      currentAssetsNote
    });
  }, [personId, activeSystem, profile, placements, loadedIntervals, loadedEnrichment, enrichment, currentAssetsNote]);

  const activeSlot = resolveAssetStorageSlot(activeSystem, selectedProvider);
  const parasharaSlot = resolveAssetStorageSlot('parashara_jaimini', selectedProvider);
  const kpSlot = resolveAssetStorageSlot('kp_system', selectedProvider);
  const parasharaReport = reports[parasharaSlot];
  const kpReport = reports[kpSlot];
  const activeReport = reports[activeSlot];
  const bothSystemsReady = Boolean(parasharaReport?.success && kpReport?.success);
  const anySavedAssetReport = hasSavedReport || Object.values(reports).some(r => r?.success === true);
  const effectiveRunEnabled = runEnabled && !anySavedAssetReport;

  useEffect(() => {
    if (!bothSystemsReady && compareMode) setCompareMode(false);
  }, [bothSystemsReady, compareMode]);

  const handleRun = async (providerId: AssetProviderId) => {
    const slotId = resolveAssetStorageSlot(activeSystem, providerId);
    if (!effectiveRunEnabled || runningSlot !== null || runningFollowUpSlot !== null || isLoadingSavedReports) return;
    setSelectedProvider(providerId);
    setRunningSlot(slotId);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      let ctxToRun = computedContext;
      if (!loadedIntervals) {
        const bundle = await fetchPersonFullLifelineBundle(personId, profile, placements);
        if (bundle.apiIntervals?.length || bundle.enrichment) {
          if (bundle.apiIntervals?.length) setLoadedIntervals(bundle.apiIntervals);
          if (bundle.enrichment) setLoadedEnrichment(bundle.enrichment);
          ctxToRun = buildAssetCapabilityContext({
            personId,
            systemId: activeSystem,
            profile: bundle.profile,
            placements: bundle.placements,
            apiIntervals: bundle.apiIntervals,
            enrichment: bundle.enrichment || loadedEnrichment || enrichment,
            currentAssetsNote
          });
        }
      }

      if (controller.signal.aborted) return;
      // Consume one-shot gate immediately before sending paid generation request
      void onConsumeRunGate?.();

      const result = await runAssetCapabilityAnalysis({
        providerId,
        context: ctxToRun,
        abortSignal: controller.signal
      });
      onReportGenerated(slotId, result);
    } finally {
      abortRef.current = null;
      setRunningSlot(null);
    }
  };

  const handleCopyPrompt = async () => {
    const sys =
      activeReport?.success && activeReport.systemInstructionUsed
        ? activeReport.systemInstructionUsed
        : computedContext.promptResult.systemInstruction;
    const usr =
      activeReport?.success && activeReport.promptUsed
        ? activeReport.promptUsed
        : computedContext.promptResult.prompt;
    const txt = formatAssetPromptForCopy(sys, usr);
    try {
      await navigator.clipboard.writeText(txt);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = txt;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } catch {}
      document.body.removeChild(ta);
    }
    setCopiedPrompt(true);
    setTimeout(() => setCopiedPrompt(false), 2000);
  };

  const handleSubmitFollowUp = async () => {
    const q = followUpDraft.trim();
    if (!q || !activeReport?.success || runningFollowUpSlot !== null || runningSlot !== null) return;
    setRunningFollowUpSlot(activeSlot);
    setFollowUpError(null);
    const controller = new AbortController();
    followUpAbortRef.current = controller;

    try {
      const res = await runAssetFollowUpQuestion({
        providerId: selectedProvider,
        context: computedContext,
        priorReport: activeReport,
        followUpQuestion: q,
        abortSignal: controller.signal
      });
      if (res.turn) {
        onFollowUpGenerated?.(activeSlot, res.turn);
        setFollowUpDraft('');
        setAskComposerOpen(false);
      } else if (!res.cancelled) {
        setFollowUpError(res.error || 'Follow-up failed.');
      }
    } finally {
      followUpAbortRef.current = null;
      setRunningFollowUpSlot(null);
    }
  };

  const handleDelete = async (slotId: AssetStorageSlotId) => {
    if (!onReportDeleted || isDeletingSlot) return;
    setIsDeletingSlot(slotId);
    try {
      await onReportDeleted(slotId);
      setConfirmDeleteSlot(null);
    } finally {
      setIsDeletingSlot(null);
    }
  };

  const isGeminiReady = Boolean(reports[resolveAssetStorageSlot(activeSystem, 'gemini_pro')]?.success);
  const isFableReady = Boolean(reports[resolveAssetStorageSlot(activeSystem, 'claude_fable')]?.success);

  return (
    <div id="asset-capability-section" className="glass-panel rounded-2xl overflow-hidden transition-all scroll-mt-6">
      {/* Header */}
      <div
        onClick={onToggleExpand}
        className="glass-header-slab p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-2 cursor-pointer select-none"
      >
        <div className="flex items-center gap-2">
          <Landmark className="w-4 h-4 text-emerald-700 dark:text-emerald-300" />
          <h4 className="text-sm font-bold text-slate-900 dark:text-white">
            8. Asset Capability (Expand · Maintain · Shrink)
          </h4>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-[11px] font-mono text-slate-600 dark:text-slate-300 hidden sm:inline">
            {computedContext.anchors.headline}
          </span>
          <button
            type="button"
            className="glass-control p-1.5 rounded-lg text-slate-700 dark:text-slate-300 transition cursor-pointer"
            title={expanded ? 'Minimize Asset Capability' : 'Expand Asset Capability'}
          >
            {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="p-4 sm:p-5 space-y-4">
          {/* Quick Anchor Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="glass-control rounded-xl px-3 py-2">
              <div className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">4th House (Fixed)</div>
              <div className="text-xs font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums">
                {computedContext.anchors.fourthSign} · Lord {computedContext.anchors.fourthLord}
              </div>
              <div className="text-[10px] font-mono text-emerald-700 dark:text-emerald-300">SAV {computedContext.anchors.savH4}</div>
            </div>
            <div className="glass-control rounded-xl px-3 py-2">
              <div className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">2nd House (Liquid)</div>
              <div className="text-xs font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums">
                {computedContext.anchors.secondSign} · Lord {computedContext.anchors.secondLord}
              </div>
              <div className="text-[10px] font-mono text-amber-700 dark:text-amber-300">SAV {computedContext.anchors.savH2}</div>
            </div>
            <div className="glass-control rounded-xl px-3 py-2">
              <div className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">11th House (Gains)</div>
              <div className="text-xs font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums">
                {computedContext.anchors.eleventhSign} · Lord {computedContext.anchors.eleventhLord}
              </div>
              <div className="text-[10px] font-mono text-sky-700 dark:text-sky-300">SAV {computedContext.anchors.savH11}</div>
            </div>
            <div className="glass-control rounded-xl px-3 py-2">
              <div className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">D4 &amp; KP Sub-Lords</div>
              <div className="text-xs font-bold text-slate-900 dark:text-white mt-0.5">
                D4 {computedContext.anchors.d4LagnaSign} · 4CSL {computedContext.anchors.kp4Csl}
              </div>
              <div className="text-[10px] font-mono text-purple-700 dark:text-purple-300">
                2CSL {computedContext.anchors.kp2Csl} · 11CSL {computedContext.anchors.kp11Csl}
              </div>
            </div>
          </div>

          <div className="glass-subpanel rounded-2xl overflow-hidden">
            {/* Toolbar: System Toggle + Provider Controls + Eye/Copy + Compare + PDF */}
            <div className="glass-header-slab px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {/* System Switcher */}
                <div className="glass-segmented rounded-xl p-0.5 flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSystem('parashara_jaimini');
                      setCompareMode(false);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer whitespace-nowrap ${
                      activeSystem === 'parashara_jaimini' && !compareMode
                        ? 'glass-nav-active text-white dark:text-amber-100'
                        : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                    }`}
                  >
                    Parashara / Jaimini
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSystem('kp_system');
                      setCompareMode(false);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer whitespace-nowrap ${
                      activeSystem === 'kp_system' && !compareMode
                        ? 'bg-emerald-600 text-white shadow'
                        : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                    }`}
                  >
                    KP System
                  </button>
                </div>

                {/* Gemini Button */}
                {isGeminiReady ? (
                  <button
                    type="button"
                    onClick={() => setSelectedProvider('gemini_pro')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                      selectedProvider === 'gemini_pro'
                        ? 'glass-nav-active text-white dark:text-amber-100'
                        : 'glass-control text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <span>Gemini Asset</span>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!effectiveRunEnabled || runningSlot !== null || isLoadingSavedReports}
                    onClick={() => handleRun('gemini_pro')}
                    title={
                      anySavedAssetReport
                        ? 'One report per section per profile — delete the saved Asset report first to re-enable in Natal v1 Studio'
                        : !effectiveRunEnabled
                        ? 'Generation disabled for cost control — enable Asset in Natal v1 Studio to allow 1 run'
                        : 'Runs once and automatically locks until the report is deleted'
                    }
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition whitespace-nowrap shrink-0 ${
                      !effectiveRunEnabled || runningSlot !== null || isLoadingSavedReports
                        ? 'glass-control text-slate-400 dark:text-slate-500 cursor-not-allowed'
                        : 'glass-btn-primary text-slate-950 cursor-pointer'
                    }`}
                  >
                    {runningSlot === resolveAssetStorageSlot(activeSystem, 'gemini_pro') ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : !effectiveRunEnabled ? (
                      <Lock className="w-3.5 h-3.5" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {runningSlot === resolveAssetStorageSlot(activeSystem, 'gemini_pro')
                        ? 'Analyzing...'
                        : anySavedAssetReport
                        ? 'Locked (Saved)'
                        : !effectiveRunEnabled
                        ? 'Gemini Locked'
                        : 'Gemini Generate'}
                    </span>
                  </button>
                )}

                {/* Fable Button */}
                {isFableReady ? (
                  <button
                    type="button"
                    onClick={() => setSelectedProvider('claude_fable')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                      selectedProvider === 'claude_fable'
                        ? 'bg-purple-600 text-white shadow'
                        : 'glass-control text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <span>Fable Asset</span>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!effectiveRunEnabled || runningSlot !== null || isLoadingSavedReports}
                    onClick={() => handleRun('claude_fable')}
                    title={
                      anySavedAssetReport
                        ? 'One report per section per profile — delete the saved Asset report first to re-enable in Natal v1 Studio'
                        : !effectiveRunEnabled
                        ? 'Generation disabled for cost control — enable Asset in Natal v1 Studio to allow 1 run'
                        : 'Runs once and automatically locks until the report is deleted'
                    }
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition whitespace-nowrap shrink-0 ${
                      !effectiveRunEnabled || runningSlot !== null || isLoadingSavedReports
                        ? 'glass-control text-slate-400 dark:text-slate-500 cursor-not-allowed'
                        : 'bg-purple-600 hover:bg-purple-500 text-white cursor-pointer shadow'
                    }`}
                  >
                    {runningSlot === resolveAssetStorageSlot(activeSystem, 'claude_fable') ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : !effectiveRunEnabled ? (
                      <Lock className="w-3.5 h-3.5" />
                    ) : (
                      <Landmark className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {runningSlot === resolveAssetStorageSlot(activeSystem, 'claude_fable')
                        ? 'Analyzing...'
                        : anySavedAssetReport
                        ? 'Locked (Saved)'
                        : !effectiveRunEnabled
                        ? 'Fable Locked'
                        : 'Fable Generate'}
                    </span>
                  </button>
                )}

                {runningSlot !== null && (
                  <button
                    type="button"
                    onClick={() => abortRef.current?.abort()}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-800 dark:text-rose-200 border border-rose-500/40 text-xs font-semibold cursor-pointer"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Cancel</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleCopyPrompt}
                  className={`h-8 px-2.5 rounded-xl flex items-center gap-1 cursor-pointer transition shrink-0 ${
                    copiedPrompt
                      ? 'bg-emerald-500/20 border border-emerald-500/50 text-emerald-700 dark:text-emerald-300'
                      : 'glass-control text-slate-700 dark:text-slate-200'
                  }`}
                  title="Copy Asset Capability prompt to clipboard"
                >
                  {copiedPrompt ? <Check className="w-3.5 h-3.5" /> : <><Eye className="w-3.5 h-3.5" /><Copy className="w-3 h-3 opacity-75" /></>}
                </button>
              </div>

              <div className="flex items-center gap-2">
                {bothSystemsReady && (
                  <button
                    type="button"
                    onClick={() => setCompareMode(v => !v)}
                    className={`h-8 px-2.5 rounded-xl flex items-center gap-1.5 text-[11px] font-bold cursor-pointer transition ${
                      compareMode
                        ? 'bg-emerald-600 text-white shadow'
                        : 'glass-control text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <Columns className="w-3.5 h-3.5" />
                    <span>Compare</span>
                  </button>
                )}

                {activeReport?.success && onReportDeleted && (
                  confirmDeleteSlot === activeSlot ? (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={isDeletingSlot === activeSlot}
                        onClick={() => handleDelete(activeSlot)}
                        className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[10px] font-bold cursor-pointer"
                      >
                        {isDeletingSlot === activeSlot ? 'Deleting...' : 'Confirm'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteSlot(null)}
                        className="glass-control px-2 py-1 rounded-lg text-[10px] cursor-pointer"
                      >
                        No
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteSlot(activeSlot)}
                      className="glass-control w-8 h-8 rounded-xl flex items-center justify-center text-rose-600 dark:text-rose-400 cursor-pointer"
                      title="Delete saved Asset report"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )
                )}

                <button
                  type="button"
                  onClick={() =>
                    downloadAssetCapabilityPdf({
                      profile,
                      symbolicLabel,
                      context: computedContext,
                      slotId: activeSlot,
                      reports
                    })
                  }
                  className="glass-btn-primary w-8 h-8 rounded-xl flex items-center justify-center text-slate-950 cursor-pointer"
                  title="Download Asset Capability PDF"
                  aria-label="Download Asset Capability PDF"
                >
                  <Download className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Optional Current Assets / Loans / Goal Context Input */}
            <div className="px-4 sm:px-5 pt-3.5">
              <input
                type="text"
                value={currentAssetsNote}
                onChange={e => setCurrentAssetsNote(e.target.value)}
                placeholder="Optional: Current assets held, loans/mortgages, or goal (e.g., 1 house with mortgage + equities — will it expand, maintain, or shrink?)..."
                className="glass-control w-full rounded-xl px-3.5 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500/60"
              />
            </div>

            {/* Body */}
            <div className="p-4 sm:p-5">
              {compareMode && bothSystemsReady ? (
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                  <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white/80 dark:bg-slate-950/45 p-5 max-h-[680px] overflow-y-auto">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300 mb-3">
                      Parashara / Jaimini · {selectedProvider === 'gemini_pro' ? 'Gemini' : 'Fable'}
                    </div>
                    {renderEditorialMarkdown(parasharaReport!.answerMarkdown)}
                  </div>
                  <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white/80 dark:bg-slate-950/45 p-5 max-h-[680px] overflow-y-auto">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300 mb-3">
                      KP System · {selectedProvider === 'gemini_pro' ? 'Gemini' : 'Fable'}
                    </div>
                    {renderEditorialMarkdown(kpReport!.answerMarkdown)}
                  </div>
                </div>
              ) : runningSlot === activeSlot ? (
                <div className="py-12 flex flex-col items-center justify-center text-center space-y-3">
                  <Loader2 className="w-7 h-7 text-emerald-600 dark:text-emerald-400 animate-spin" />
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    Analyzing Asset Capability ({activeSystem === 'kp_system' ? 'KP System' : 'Parashara / Jaimini'})...
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 max-w-lg leading-relaxed">
                    Evaluating D2, D4, D11, D12, SAV bindus, debt vs. compounding mechanics, and Expand / Maintain / Shrink lifecycle trajectory.
                  </p>
                </div>
              ) : activeReport?.success ? (
                <div className="space-y-4">
                  <article className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white/80 dark:bg-slate-950/45 overflow-hidden shadow-sm">
                    <div className="px-6 py-3.5 sm:px-9 border-b border-slate-200/80 dark:border-white/10 bg-slate-50/75 dark:bg-white/[0.02] flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
                      <span className="font-semibold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                        {activeSystem === 'kp_system' ? 'KP System' : 'Parashara / Jaimini'} · Asset Capability · {personId}
                      </span>
                      <div className="flex items-center gap-2">
                        {activeReport.savedAt && (
                          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
                            <HardDrive className="w-3 h-3" />
                            {new Date(activeReport.savedAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                          </span>
                        )}
                        <span className="font-mono">{activeReport.modelUsed}</span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {(activeReport.executionTimeMs / 1000).toFixed(1)}s
                        </span>
                      </div>
                    </div>
                    <div className="max-h-[700px] overflow-y-auto px-6 py-7 sm:px-9">
                      <div className="mx-auto max-w-[82ch]">
                        {renderEditorialMarkdown(activeReport.answerMarkdown)}
                      </div>
                    </div>
                  </article>

                  {/* Follow-Up Q&A */}
                  {(activeReport.followUps?.length || 0) > 0 && (
                    <div className="space-y-3">
                      {activeReport.followUps!.map((turn, idx) => (
                        <div key={turn.id} className="glass-control rounded-2xl p-4 sm:p-5 space-y-2">
                          <div className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                            Follow-Up #{idx + 1}: {turn.question}
                          </div>
                          <div className="max-h-[420px] overflow-y-auto pr-1">
                            {renderEditorialMarkdown(turn.answerMarkdown)}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setAskComposerOpen(v => !v)}
                      className="glass-control flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer"
                    >
                      <MessageSquarePlus className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>Ask Asset Follow-Up</span>
                    </button>
                  </div>

                  {askComposerOpen && (
                    <div className="glass-control rounded-2xl p-3.5 space-y-2.5">
                      <textarea
                        rows={2}
                        value={followUpDraft}
                        onChange={e => setFollowUpDraft(e.target.value)}
                        placeholder="Ask about selling vs. holding a property, rental cashflow, leverage risk, or gold vs. real estate..."
                        className="w-full bg-transparent text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-500 focus:outline-none resize-none"
                      />
                      {followUpError && (
                        <div className="text-[11px] text-rose-600 dark:text-rose-400">{followUpError}</div>
                      )}
                      <div className="flex items-center justify-end gap-2">
                        {runningFollowUpSlot === activeSlot && (
                          <button
                            type="button"
                            onClick={() => followUpAbortRef.current?.abort()}
                            className="px-2.5 py-1 rounded-lg bg-rose-500/20 text-rose-700 dark:text-rose-300 text-xs font-semibold cursor-pointer"
                          >
                            Cancel
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={runningFollowUpSlot !== null || !followUpDraft.trim()}
                          onClick={handleSubmitFollowUp}
                          className="glass-btn-primary px-3 py-1.5 rounded-xl text-xs font-bold text-slate-950 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          {runningFollowUpSlot === activeSlot ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Send className="w-3.5 h-3.5" />
                          )}
                          <span>Send Follow-Up</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : activeReport && !activeReport.success ? (
                <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-800 dark:text-rose-200 text-xs flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>{activeReport.error || 'Asset capability generation failed.'}</div>
                </div>
              ) : (
                <div className="py-10 text-center space-y-2 text-slate-600 dark:text-slate-400">
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    No {activeSystem === 'kp_system' ? 'KP' : 'Parashara / Jaimini'} Asset Capability report yet for{' '}
                    <span className="font-mono text-emerald-700 dark:text-emerald-300">{personId}</span>.
                  </div>
                  <p className="text-[11px] max-w-xl mx-auto leading-relaxed">
                    {anySavedAssetReport ? (
                      <>A saved <strong>Asset Capability</strong> report already exists for this profile (one report per section). Delete the saved report first if you need to re-enable generation in <strong>Natal v1 Studio</strong>.</>
                    ) : effectiveRunEnabled ? (
                      <>Optionally enter current assets or loans above, then click <strong>Gemini Generate</strong> or <strong>Fable Generate</strong> to run once (auto-locks until deleted).</>
                    ) : (
                      <>Asset generation is currently <strong>locked</strong>. Enable <strong>Asset</strong> for this profile in <strong>Natal v1 Studio</strong> to allow one generation run.</>
                    )}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
