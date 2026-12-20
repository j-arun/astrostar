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
  Heart,
  Loader2,
  Lock,
  MessageSquarePlus,
  RefreshCw,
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
  buildRomanceCompatibilityContext,
  buildRomanceFollowUpPrompt,
  formatRomancePromptForCopy,
  resolveRomanceStorageSlot,
  RomanceBirthOverrideInput,
  RomanceCompatibilityProviderId,
  RomanceFollowUpTurn,
  RomanceReportsByProvider,
  RomanceStorageSlotId,
  RomanceSystemId,
  runRomanceCompatibilityAnalysis,
  runRomanceFollowUpQuestion,
  StoredRomanceCompatibilityReport
} from '../services/romanceCompatibilityService';
import { downloadRomancePdf } from '../services/careerAndRomancePdfExport';
import { renderEditorialMarkdown } from './ChartLifeHistorySection';

interface ChartRomanceCompatibilitySectionProps {
  personId: string;
  profile: Partial<PersonMaster> & { person_id: string; person_name?: string };
  symbolicLabel?: string;
  placements: NatalPlacement[];
  enrichment?: NatalV1EnrichmentInput;
  expanded: boolean;
  onToggleExpand: () => void;
  reports: RomanceReportsByProvider;
  isLoadingSavedReports?: boolean;
  defaultProvider?: RomanceCompatibilityProviderId;
  runTriggerCounter?: number;
  runEnabled?: boolean;
  hasSavedReport?: boolean;
  onConsumeRunGate?: () => Promise<void> | void;
  onReportGenerated: (
    slotId: RomanceStorageSlotId,
    result: StoredRomanceCompatibilityReport
  ) => void;
  onFollowUpGenerated?: (
    slotId: RomanceStorageSlotId,
    followUpTurn: RomanceFollowUpTurn
  ) => void;
  onReportDeleted?: (slotId: RomanceStorageSlotId) => Promise<void> | void;
}

export const ChartRomanceCompatibilitySection: React.FC<ChartRomanceCompatibilitySectionProps> = ({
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
  runTriggerCounter = 0,
  runEnabled = false,
  hasSavedReport = false,
  onConsumeRunGate,
  onReportGenerated,
  onFollowUpGenerated,
  onReportDeleted
}) => {
  const [loadedIntervals, setLoadedIntervals] = useState<DashaIntervalItem[] | undefined>(undefined);
  const [loadedEnrichment, setLoadedEnrichment] = useState<NatalV1EnrichmentInput | undefined>(enrichment);
  const [activeSystem, setActiveSystem] = useState<RomanceSystemId>('parashara_jaimini');
  const [compareMode, setCompareMode] = useState<boolean>(false);
  const [selectedProvider, setSelectedProvider] = useState<RomanceCompatibilityProviderId>(() =>
    defaultProvider === 'claude_fable' ? 'claude_fable' : 'gemini_pro'
  );
  const [runningSlot, setRunningSlot] = useState<RomanceStorageSlotId | null>(null);
  const [copiedPrompt, setCopiedPrompt] = useState<boolean>(false);
  const [showPromptPreview, setShowPromptPreview] = useState<boolean>(false);
  const [showBirthOverride, setShowBirthOverride] = useState<boolean>(false);
  const [birthOverride, setBirthOverride] = useState<RomanceBirthOverrideInput>({});
  const [customLoveQuestion, setCustomLoveQuestion] = useState<string>('');

  // Follow-up Love Q&A states keyed by storage slot
  const [askComposerOpenBySlot, setAskComposerOpenBySlot] = useState<Partial<Record<RomanceStorageSlotId, boolean>>>({});
  const [followUpDraftBySlot, setFollowUpDraftBySlot] = useState<Partial<Record<RomanceStorageSlotId, string>>>({});
  const [runningFollowUpSlot, setRunningFollowUpSlot] = useState<RomanceStorageSlotId | null>(null);
  const [followUpErrorBySlot, setFollowUpErrorBySlot] = useState<Partial<Record<RomanceStorageSlotId, string>>>({});
  const [copiedFollowUpKey, setCopiedFollowUpKey] = useState<string | null>(null);
  const [confirmDeleteSlot, setConfirmDeleteSlot] = useState<RomanceStorageSlotId | null>(null);
  const [isDeletingSlot, setIsDeletingSlot] = useState<RomanceStorageSlotId | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const followUpAbortRef = useRef<AbortController | null>(null);
  const followUpTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const lastHandledTriggerRef = useRef<number>(runTriggerCounter);
  const userPickedProviderRef = useRef<boolean>(false);

  useEffect(() => {
    let cancelled = false;
    setLoadedIntervals(undefined);
    setLoadedEnrichment(enrichment);
    setBirthOverride({});
    setAskComposerOpenBySlot({});
    setFollowUpDraftBySlot({});
    setFollowUpErrorBySlot({});
    setCompareMode(false);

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

  useEffect(() => {
    if (!userPickedProviderRef.current) {
      const activeSlot = resolveRomanceStorageSlot(activeSystem, selectedProvider);
      if (reports[activeSlot]?.success) return;
      if (reports[resolveRomanceStorageSlot(activeSystem, 'gemini_pro')]?.success) {
        setSelectedProvider('gemini_pro');
      } else if (reports[resolveRomanceStorageSlot(activeSystem, 'claude_fable')]?.success) {
        setSelectedProvider('claude_fable');
      }
    }
  }, [
    activeSystem,
    selectedProvider,
    reports.gemini_pro?.success,
    reports.claude_fable?.success,
    reports.kp_gemini_pro?.success,
    reports.kp_claude_fable?.success
  ]);

  const computedContext = useMemo(() => {
    return buildRomanceCompatibilityContext({
      personId,
      profile,
      placements,
      apiIntervals: loadedIntervals,
      enrichment: loadedEnrichment || enrichment,
      birthOverride,
      systemId: activeSystem,
      customQuestion: customLoveQuestion
    });
  }, [
    personId,
    profile,
    placements,
    loadedIntervals,
    loadedEnrichment,
    enrichment,
    birthOverride,
    activeSystem,
    customLoveQuestion
  ]);

  const activeSlot = resolveRomanceStorageSlot(activeSystem, selectedProvider);
  const parasharaSlot = resolveRomanceStorageSlot('parashara_jaimini', selectedProvider);
  const kpSlot = resolveRomanceStorageSlot('kp_system', selectedProvider);
  const parasharaReport = reports[parasharaSlot];
  const kpReport = reports[kpSlot];
  const activeReport = reports[activeSlot];

  const isGeminiReady = Boolean(reports[resolveRomanceStorageSlot(activeSystem, 'gemini_pro')]?.success);
  const isFableReady = Boolean(reports[resolveRomanceStorageSlot(activeSystem, 'claude_fable')]?.success);
  const isParasharaReadyForProv = Boolean(parasharaReport?.success);
  const isKpReadyForProv = Boolean(kpReport?.success);
  const bothSystemsReady = isParasharaReadyForProv && isKpReadyForProv;
  const anySavedLoveReport = hasSavedReport || Object.values(reports).some(r => r?.success === true);
  const effectiveRunEnabled = runEnabled && !anySavedLoveReport;

  useEffect(() => {
    if (!bothSystemsReady && compareMode) {
      setCompareMode(false);
    }
  }, [bothSystemsReady, compareMode]);

  useEffect(() => {
    setConfirmDeleteSlot(null);
  }, [personId, activeSlot, activeSystem, compareMode]);

  const handleDeleteReport = async (slotId: RomanceStorageSlotId) => {
    if (!onReportDeleted || isDeletingSlot) return;
    setIsDeletingSlot(slotId);
    try {
      await onReportDeleted(slotId);
      setAskComposerOpenBySlot(prev => ({ ...prev, [slotId]: false }));
      setFollowUpDraftBySlot(prev => ({ ...prev, [slotId]: '' }));
      setFollowUpErrorBySlot(prev => ({ ...prev, [slotId]: undefined }));
      setConfirmDeleteSlot(null);
    } finally {
      setIsDeletingSlot(null);
    }
  };

  const handleRunSelectedProvider = async (
    overrideProvider?: RomanceCompatibilityProviderId,
    overrideSystem?: RomanceSystemId
  ) => {
    const providerId = overrideProvider || selectedProvider;
    const systemToRun = overrideSystem || activeSystem;
    const targetSlot = resolveRomanceStorageSlot(systemToRun, providerId);
    if (!effectiveRunEnabled || runningSlot !== null || runningFollowUpSlot !== null) return;

    userPickedProviderRef.current = true;
    setSelectedProvider(providerId);
    setActiveSystem(systemToRun);
    setRunningSlot(targetSlot);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      let ctxToRun =
        systemToRun === activeSystem
          ? computedContext
          : buildRomanceCompatibilityContext({
              personId,
              profile,
              placements,
              apiIntervals: loadedIntervals,
              enrichment: loadedEnrichment || enrichment,
              birthOverride,
              systemId: systemToRun,
              customQuestion: customLoveQuestion
            });

      if (!loadedIntervals) {
        const bundle = await fetchPersonFullLifelineBundle(personId, profile, placements);
        if (bundle.apiIntervals?.length || bundle.enrichment) {
          if (bundle.apiIntervals?.length) setLoadedIntervals(bundle.apiIntervals);
          if (bundle.enrichment) setLoadedEnrichment(bundle.enrichment);
          ctxToRun = buildRomanceCompatibilityContext({
            personId,
            profile: bundle.profile,
            placements: bundle.placements,
            apiIntervals: bundle.apiIntervals,
            enrichment: bundle.enrichment || loadedEnrichment || enrichment,
            birthOverride,
            systemId: systemToRun,
            customQuestion: customLoveQuestion
          });
        }
      }

      if (controller.signal.aborted) return;
      // Consume one-shot gate immediately before sending paid generation request
      void onConsumeRunGate?.();

      const result = await runRomanceCompatibilityAnalysis({
        providerId,
        context: ctxToRun,
        abortSignal: controller.signal
      });
      onReportGenerated(targetSlot, result);
    } finally {
      abortRef.current = null;
      setRunningSlot(null);
    }
  };

  // Run automatically when triggered from the top Chart Selector "Romance Compatibility" button
  useEffect(() => {
    if (runTriggerCounter > lastHandledTriggerRef.current) {
      lastHandledTriggerRef.current = runTriggerCounter;
      if (!effectiveRunEnabled) return;
      void handleRunSelectedProvider(selectedProvider, activeSystem);
    }
  }, [runTriggerCounter, effectiveRunEnabled]);

  const handleCancelRun = () => {
    abortRef.current?.abort();
  };

  const handleCancelFollowUpRun = () => {
    followUpAbortRef.current?.abort();
  };

  const hasUnsentCustomQuestion = customLoveQuestion.trim().length > 0;
  const fullCopyablePrompt = useMemo(() => {
    const sys =
      !hasUnsentCustomQuestion && activeReport?.success && activeReport.systemInstructionUsed
        ? activeReport.systemInstructionUsed
        : computedContext.promptResult.systemInstruction;
    const usr =
      !hasUnsentCustomQuestion && activeReport?.success && activeReport.promptUsed
        ? activeReport.promptUsed
        : computedContext.promptResult.prompt;
    return formatRomancePromptForCopy(sys, usr);
  }, [activeReport, computedContext.promptResult, hasUnsentCustomQuestion]);

  const copyTextToClipboard = async (text: string, stateKey?: string) => {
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
    if (stateKey) {
      setCopiedFollowUpKey(stateKey);
      setTimeout(() => setCopiedFollowUpKey(prev => (prev === stateKey ? null : prev)), 2000);
    }
  };

  const handleCopyPrompt = async () => {
    await copyTextToClipboard(fullCopyablePrompt);
    setCopiedPrompt(true);
    setTimeout(() => setCopiedPrompt(false), 2000);
  };

  const handleOpenAskComposer = (slotId: RomanceStorageSlotId) => {
    setAskComposerOpenBySlot(prev => ({ ...prev, [slotId]: true }));
    setFollowUpErrorBySlot(prev => ({ ...prev, [slotId]: undefined }));
    setTimeout(() => followUpTextareaRef.current?.focus(), 60);
  };

  const handleCopyFollowUpDraftPrompt = async (slotId: RomanceStorageSlotId) => {
    const report = reports[slotId];
    if (!report?.success) return;
    const draft = (followUpDraftBySlot[slotId] || '').trim() || '[Enter your specific Love/Marriage question here]';
    const { prompt, systemInstruction } = buildRomanceFollowUpPrompt({
      providerId: selectedProvider,
      context: computedContext,
      priorReport: report,
      followUpQuestion: draft
    });
    await copyTextToClipboard(formatRomancePromptForCopy(systemInstruction, prompt), `draft-${slotId}`);
  };

  const handleCopySavedFollowUpPrompt = async (turn: RomanceFollowUpTurn, slotId: RomanceStorageSlotId) => {
    const report = reports[slotId];
    const built =
      turn.promptUsed && turn.systemInstructionUsed
        ? { prompt: turn.promptUsed, systemInstruction: turn.systemInstructionUsed }
        : report?.success
        ? buildRomanceFollowUpPrompt({
            providerId: selectedProvider,
            context: computedContext,
            priorReport: report,
            followUpQuestion: turn.question
          })
        : { prompt: '', systemInstruction: '' };

    if (!built.prompt) return;
    await copyTextToClipboard(formatRomancePromptForCopy(built.systemInstruction, built.prompt), turn.id);
  };

  const handleSubmitFollowUpQuestion = async (slotId: RomanceStorageSlotId) => {
    const report = reports[slotId];
    const question = (followUpDraftBySlot[slotId] || '').trim();
    if (!report?.success || !question || runningFollowUpSlot !== null || runningSlot !== null) return;

    setFollowUpErrorBySlot(prev => ({ ...prev, [slotId]: undefined }));
    setRunningFollowUpSlot(slotId);
    const controller = new AbortController();
    followUpAbortRef.current = controller;

    try {
      const res = await runRomanceFollowUpQuestion({
        providerId: selectedProvider,
        context: computedContext,
        priorReport: report,
        followUpQuestion: question,
        abortSignal: controller.signal
      });

      if (!res.success || !res.turn) {
        if (!res.cancelled) {
          setFollowUpErrorBySlot(prev => ({
            ...prev,
            [slotId]: res.error || 'Could not answer Love/Marriage follow-up question.'
          }));
        }
        return;
      }

      onFollowUpGenerated?.(slotId, res.turn);
      setFollowUpDraftBySlot(prev => ({ ...prev, [slotId]: '' }));
      setAskComposerOpenBySlot(prev => ({ ...prev, [slotId]: false }));
    } finally {
      followUpAbortRef.current = null;
      setRunningFollowUpSlot(null);
    }
  };

  const handleDownloadRomancePdf = (scope: 'active' | 'compare_both') => {
    downloadRomancePdf({
      profile,
      symbolicLabel,
      context: computedContext,
      providerId: selectedProvider,
      systemScope: scope === 'compare_both' ? 'compare_both' : activeSystem,
      reports
    });
  };

  const anchors = computedContext.anchors;
  const anySystemReady = isParasharaReadyForProv || isKpReadyForProv;
  const readyBadges = [
    reports.gemini_pro?.success ? 'Parashara·Gemini' : null,
    reports.kp_gemini_pro?.success ? 'KP·Gemini' : null,
    reports.claude_fable?.success ? 'Parashara·Fable' : null,
    reports.kp_claude_fable?.success ? 'KP·Fable' : null
  ].filter(Boolean);

  return (
    <div id="romance-compatibility-section" className="glass-panel rounded-2xl overflow-hidden transition-all scroll-mt-6">
      {/* Header */}
      <div
        onClick={onToggleExpand}
        className="glass-header-slab p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-2 cursor-pointer select-none"
      >
        <div className="flex items-center gap-2">
          <Heart className="w-4 h-4 text-rose-600 dark:text-rose-400" />
          <h4 className="text-sm font-bold text-slate-900 dark:text-white">
            6. Love, Marriage &amp; Partner Profile (Parashara+Jaimini &amp; KP)
          </h4>
        </div>
        <div className="flex items-center gap-3">
          {readyBadges.length > 0 && (
            <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
              {readyBadges.join(' · ')}
            </span>
          )}
          <button
            type="button"
            className="glass-control p-1.5 rounded-lg text-slate-700 dark:text-slate-300 transition cursor-pointer"
            title={expanded ? 'Minimize Romance Compatibility' : 'Expand Romance Compatibility'}
          >
            {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="p-4 sm:p-5 space-y-5">
          {/* Deterministic Chart Anchors Summary Strip */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            {activeSystem === 'kp_system' ? (
              <>
                <div className="glass-subpanel rounded-xl p-3 space-y-1">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-purple-700 dark:text-purple-300">
                    KP 7th &amp; 5th Cuspal Sub-Lords
                  </div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white">
                    7th CSL: {anchors.kp7Csl} · 5th CSL: {anchors.kp5Csl}
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-400">
                    7CSL Signifies [{computedContext.kpModel.planets[anchors.kp7Csl]?.allSignifiedHouses.join(',') || '-'}]
                  </div>
                </div>

                <div className="glass-subpanel rounded-xl p-3 space-y-1">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300">
                    KP 11th CSL &amp; Marriage Promise
                  </div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white">
                    11th CSL: {anchors.kp11Csl} · [{computedContext.kpModel.lovePromiseVerdict.rating}]
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-400 truncate" title={anchors.kpLovePromiseHeadline}>
                    {anchors.kpLovePromiseHeadline}
                  </div>
                </div>

                <div className="glass-subpanel rounded-xl p-3 space-y-1">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                    KP Cusp Basis &amp; Ruling Planets
                  </div>
                  <div
                    className={`text-xs font-bold truncate ${
                      computedContext.kpModel.hasExactPlacidus
                        ? 'text-emerald-700 dark:text-emerald-300'
                        : 'text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {computedContext.kpModel.hasExactPlacidus
                      ? 'Placidus + KP New Ayanamsa'
                      : 'Equal-House Fallback (TOB/City Missing)'}
                  </div>
                  <div
                    className="text-[11px] text-slate-600 dark:text-slate-400 truncate"
                    title={anchors.rulingPlanetsSummary || computedContext.kpModel.cuspBasisNote}
                  >
                    {anchors.rulingPlanetsSummary || computedContext.kpModel.cuspBasisNote}
                  </div>
                </div>

                <div className="glass-subpanel rounded-xl p-3 space-y-1">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-cyan-700 dark:text-cyan-300">
                    KP Love Transit Locks (36M)
                  </div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white truncate" title={anchors.upcomingLoveGocharaHeadline}>
                    {anchors.upcomingLoveGocharaHeadline}
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-400">
                    [2,5,7,11] Filtered Sign-Star-Sub + DBA Ready
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="glass-subpanel rounded-xl p-3 space-y-1">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300">
                    7th House &amp; Lord
                  </div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white">
                    {anchors.seventhSign} · {anchors.seventhLord}
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-400">
                    {anchors.seventhLordSummary
                      ? `D1 ${anchors.seventhLordSummary.signName} L${anchors.seventhLordSummary.hLagna} (${anchors.seventhLordSummary.nakshatra} P${anchors.seventhLordSummary.pada})`
                      : 'D1 Lord Anchor'}
                  </div>
                </div>

                <div className="glass-subpanel rounded-xl p-3 space-y-1">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                    Jaimini Darakaraka &amp; UL
                  </div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white">
                    DK: {anchors.dkPlanet} · UL: {anchors.ulSign} (L{anchors.ulHouseL})
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
                    {anchors.dkSummary
                      ? `${anchors.dkSummary.signName} ${anchors.dkSummary.nakshatra} P${anchors.dkSummary.pada} · UL Lord ${anchors.ulLord}`
                      : `UL Lord ${anchors.ulLord}`}
                  </div>
                </div>

                <div className="glass-subpanel rounded-xl p-3 space-y-1">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-cyan-700 dark:text-cyan-300">
                    Vargottama &amp; Vargas
                  </div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                    {anchors.vargottamaPlanets.length > 0 ? anchors.vargottamaPlanets.join(', ') : 'None (0 Vargottama)'}
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-400">
                    D1 · D9 · D7 · D30 · D2 · SAV/BAV · Shadbala
                  </div>
                </div>

                <div className="glass-subpanel rounded-xl p-3 space-y-1">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-purple-700 dark:text-purple-300">
                    Celestial Love Gochara (36M)
                  </div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white truncate" title={anchors.upcomingLoveGocharaHeadline}>
                    {anchors.upcomingLoveGocharaHeadline}
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
                    Jup 7L/Ven Star &amp; Vakra + Sat Shifts + Double Transit
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Birth Metadata Strip */}
          <div className="glass-subpanel rounded-xl px-4 py-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="font-mono text-slate-700 dark:text-slate-200 break-words">
                {anchors.birthLine}
              </div>
              <button
                type="button"
                onClick={() => setShowBirthOverride(!showBirthOverride)}
                className="glass-control px-2.5 py-1 rounded-lg text-[11px] font-semibold text-amber-800 dark:text-amber-300 hover:opacity-85 cursor-pointer shrink-0"
              >
                {showBirthOverride ? 'Hide Birth Details Input' : 'Edit Birth Details in Prompt'}
              </button>
            </div>
            {activeSystem === 'kp_system' && !computedContext.kpModel.hasExactPlacidus && (
              <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-900 dark:text-amber-200 flex items-start gap-2">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-700 dark:text-amber-300" />
                <span>
                  Exact Birth Time &amp; City missing — KP is using Equal-House Lahiri fallback. Click{' '}
                  <strong>Edit Birth Details in Prompt</strong> to supply Exact Time &amp; Birth Place for true Placidus + KP New Ayanamsa cusps.
                </span>
              </div>
            )}
            {activeSystem === 'kp_system' && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-300/50 dark:border-white/10">
                <div className="text-[11px] font-mono text-slate-700 dark:text-slate-300 min-w-0 flex-1">
                  <span className="font-bold text-indigo-700 dark:text-indigo-300 mr-1.5">KP Ruling Planets:</span>
                  <span>{anchors.rulingPlanetsSummary || 'Computed at query time'}</span>
                  {computedContext.horaryResult && (
                    <span className="ml-2 text-emerald-700 dark:text-emerald-300">
                      · Horary #{computedContext.horaryResult.horaryNumber}: {computedContext.horaryResult.slot.signName}{' '}
                      {computedContext.horaryResult.slot.startDegStr} ({computedContext.horaryResult.slot.starLord}/
                      {computedContext.horaryResult.slot.subLord})
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <input
                    type="number"
                    min={1}
                    max={249}
                    value={birthOverride.horaryNumber ?? ''}
                    onChange={e => {
                      const val = parseInt(e.target.value, 10);
                      setBirthOverride(prev => ({
                        ...prev,
                        horaryNumber: Number.isFinite(val) && val >= 1 && val <= 249 ? val : undefined
                      }));
                    }}
                    placeholder="Horary # (1-249)"
                    className="glass-control w-32 rounded-lg px-2.5 py-1 text-[11px] font-mono text-slate-900 dark:text-white placeholder:text-slate-500"
                  />
                  <input
                    type="text"
                    value={birthOverride.queryPlace ?? ''}
                    onChange={e => setBirthOverride(prev => ({ ...prev, queryPlace: e.target.value }))}
                    placeholder={profile.place_of_birth || 'Query City (RP/Horary)'}
                    className="glass-control w-40 rounded-lg px-2.5 py-1 text-[11px] text-slate-900 dark:text-white placeholder:text-slate-500"
                  />
                </div>
              </div>
            )}
            {showBirthOverride && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-1 border-t border-slate-300/50 dark:border-white/10">
                <input
                  type="text"
                  value={birthOverride.date ?? ''}
                  onChange={e => setBirthOverride(prev => ({ ...prev, date: e.target.value }))}
                  placeholder={profile.date_of_birth || 'Birth Date (YYYY-MM-DD)'}
                  className="glass-control rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-500"
                />
                <input
                  type="text"
                  value={birthOverride.time ?? ''}
                  onChange={e => setBirthOverride(prev => ({ ...prev, time: e.target.value }))}
                  placeholder="Exact Time (e.g. 04:42 AM)"
                  className="glass-control rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-500"
                />
                <input
                  type="text"
                  value={birthOverride.place ?? ''}
                  onChange={e => setBirthOverride(prev => ({ ...prev, place: e.target.value }))}
                  placeholder={profile.place_of_birth || 'Birth Place'}
                  className="glass-control rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-500"
                />
                <input
                  type="text"
                  value={birthOverride.ayanamsa ?? ''}
                  onChange={e => setBirthOverride(prev => ({ ...prev, ayanamsa: e.target.value }))}
                  placeholder={activeSystem === 'kp_system' ? 'Ayanamsa (KP New)' : 'Ayanamsa (Lahiri Chitrapaksha)'}
                  className="glass-control rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-500"
                />
              </div>
            )}
          </div>

          {/* Workspace Card: System Switcher + Engine Switcher + PDF + Custom Question + Run */}
          <div className="glass-subpanel rounded-2xl overflow-hidden">
            <div className="glass-header-slab px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              {/* System Selector + Engine Selector + Run Action */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="glass-segmented flex items-center p-1 rounded-xl">
                  <button
                    type="button"
                    disabled={runningSlot !== null || runningFollowUpSlot !== null}
                    onClick={() => {
                      setCompareMode(false);
                      setActiveSystem('parashara_jaimini');
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                      !compareMode && activeSystem === 'parashara_jaimini'
                        ? 'glass-nav-active text-white dark:text-amber-100'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <span>Parashara &amp; Jaimini</span>
                    {isParasharaReadyForProv && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />}
                  </button>
                  <button
                    type="button"
                    disabled={runningSlot !== null || runningFollowUpSlot !== null}
                    onClick={() => {
                      setCompareMode(false);
                      setActiveSystem('kp_system');
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                      !compareMode && activeSystem === 'kp_system'
                        ? 'bg-indigo-600 text-white shadow'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <span>KP System</span>
                    {isKpReadyForProv && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300" />}
                  </button>
                  {bothSystemsReady && (
                    <button
                      type="button"
                      onClick={() => setCompareMode(!compareMode)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                        compareMode
                          ? 'bg-emerald-600 text-white shadow'
                          : 'text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10'
                      }`}
                      title="Compare Parashara & Jaimini vs KP System side by side"
                    >
                      <Columns className="w-3.5 h-3.5" />
                      <span>Compare Both</span>
                    </button>
                  )}
                </div>

                {/* Single-Adapter Selector */}
                <div className="glass-segmented flex items-center p-1 rounded-xl">
                  <button
                    type="button"
                    disabled={runningSlot !== null || runningFollowUpSlot !== null}
                    onClick={() => {
                      userPickedProviderRef.current = true;
                      setSelectedProvider('gemini_pro');
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                      selectedProvider === 'gemini_pro'
                        ? 'glass-nav-active text-white dark:text-amber-100'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <span>Gemini</span>
                    {isGeminiReady && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />}
                  </button>
                  <button
                    type="button"
                    disabled={runningSlot !== null || runningFollowUpSlot !== null}
                    onClick={() => {
                      userPickedProviderRef.current = true;
                      setSelectedProvider('claude_fable');
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                      selectedProvider === 'claude_fable'
                        ? 'bg-purple-600 text-white shadow'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <span>Fable</span>
                    {isFableReady && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300" />}
                  </button>
                </div>

                {/* Primary Run / Re-run Action */}
                <button
                  type="button"
                  disabled={!effectiveRunEnabled || runningSlot !== null || runningFollowUpSlot !== null || isLoadingSavedReports}
                  onClick={() => handleRunSelectedProvider(selectedProvider, activeSystem)}
                  title={
                    anySavedLoveReport
                      ? 'One report per section per profile — delete the saved Love report first to re-enable in Natal v1 Studio'
                      : !effectiveRunEnabled
                      ? 'Generation disabled for cost control — enable Love in Natal v1 Studio to allow 1 run'
                      : 'Runs once and automatically locks until the report is deleted'
                  }
                  className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition whitespace-nowrap shrink-0 ${
                    !effectiveRunEnabled || runningSlot !== null || runningFollowUpSlot !== null || isLoadingSavedReports
                      ? 'glass-control text-slate-400 dark:text-slate-500 cursor-not-allowed'
                      : 'glass-btn-primary text-slate-950 cursor-pointer'
                  }`}
                >
                  {runningSlot === activeSlot ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : !effectiveRunEnabled ? (
                    <Lock className="w-3.5 h-3.5" />
                  ) : activeReport?.success ? (
                    <RefreshCw className="w-3.5 h-3.5" />
                  ) : (
                    <Heart className="w-3.5 h-3.5 text-rose-700" />
                  )}
                  <span>
                    {runningSlot === activeSlot
                      ? `Running ${activeSystem === 'kp_system' ? 'KP' : 'Parashara'} (${selectedProvider === 'gemini_pro' ? 'Gemini' : 'Fable'})...`
                      : anySavedLoveReport
                      ? 'Locked — Report Saved'
                      : !effectiveRunEnabled
                      ? 'Locked — Enable in Studio'
                      : activeReport?.success
                      ? hasUnsentCustomQuestion
                        ? `Re-run ${activeSystem === 'kp_system' ? 'KP' : 'Parashara'} (${selectedProvider === 'gemini_pro' ? 'Gemini' : 'Fable'}) + Q`
                        : `Re-run ${activeSystem === 'kp_system' ? 'KP' : 'Parashara'} (${selectedProvider === 'gemini_pro' ? 'Gemini' : 'Fable'})`
                      : `Run ${activeSystem === 'kp_system' ? 'KP System' : 'Parashara'} (${selectedProvider === 'gemini_pro' ? 'Gemini' : 'Fable'})`}
                  </span>
                </button>

                {runningSlot !== null && (
                  <button
                    type="button"
                    onClick={handleCancelRun}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-800 dark:text-rose-200 border border-rose-500/40 text-xs font-semibold cursor-pointer transition whitespace-nowrap shrink-0"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Cancel</span>
                  </button>
                )}
              </div>

              {/* PDF Download, View Prompt & Copy Prompt Controls */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleDownloadRomancePdf(compareMode ? 'compare_both' : 'active')}
                  className="glass-control px-3 py-2 rounded-xl text-xs font-bold text-slate-800 dark:text-slate-100 hover:text-rose-700 dark:hover:text-rose-300 flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
                  title={
                    compareMode
                      ? 'Download Side-by-Side Comparison PDF (Parashara+Jaimini & KP System)'
                      : `Download ${activeSystem === 'kp_system' ? 'KP System' : 'Parashara & Jaimini'} Love PDF`
                  }
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>
                    {compareMode
                      ? 'Download Compare PDF'
                      : `Download ${activeSystem === 'kp_system' ? 'KP' : 'Love'} PDF`}
                  </span>
                </button>

                {anySystemReady && !compareMode && (
                  <button
                    type="button"
                    onClick={() => handleDownloadRomancePdf('compare_both')}
                    className="glass-control px-3 py-2 rounded-xl text-xs font-bold text-indigo-700 dark:text-indigo-300 hover:opacity-85 flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
                    title="Download combined Parashara+Jaimini vs KP System Comparison PDF"
                  >
                    <Columns className="w-3.5 h-3.5" />
                    <span>Compare PDF</span>
                  </button>
                )}

                {onReportDeleted && activeReport && !compareMode && (
                  confirmDeleteSlot === activeSlot ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isDeletingSlot !== null}
                        onClick={() => void handleDeleteReport(activeSlot)}
                        className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition disabled:opacity-50 whitespace-nowrap"
                        title="Confirm permanent deletion of this Love & Marriage report"
                      >
                        {isDeletingSlot === activeSlot ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="w-3.5 h-3.5" />
                        )}
                        <span>Confirm Delete</span>
                      </button>
                      <button
                        type="button"
                        disabled={isDeletingSlot !== null}
                        onClick={() => setConfirmDeleteSlot(null)}
                        className="glass-control px-2.5 py-2 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer transition whitespace-nowrap"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteSlot(activeSlot)}
                      className="px-3 py-2 rounded-xl bg-rose-500/12 hover:bg-rose-500/22 border border-rose-500/35 text-rose-700 dark:text-rose-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
                      title="Delete this generated Love & Marriage report so you can regenerate it"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  )
                )}

                <button
                  type="button"
                  onClick={() => setShowPromptPreview(!showPromptPreview)}
                  className="glass-control px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-amber-700 dark:hover:text-amber-300 flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>{showPromptPreview ? 'Hide Prompt' : 'View Prompt'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleCopyPrompt}
                  className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap ${
                    copiedPrompt
                      ? 'bg-emerald-500/20 border border-emerald-500/50 text-emerald-700 dark:text-emerald-300'
                      : 'glass-control text-slate-800 dark:text-slate-100 hover:text-amber-700 dark:hover:text-amber-300'
                  }`}
                >
                  {copiedPrompt ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>Prompt Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Prompt</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Dedicated Specific Love/Marriage Question Input */}
            <div className="px-4 sm:px-5 pt-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={customLoveQuestion}
                  onChange={e => setCustomLoveQuestion(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter' && effectiveRunEnabled && customLoveQuestion.trim() && runningSlot === null) {
                      e.preventDefault();
                      void handleRunSelectedProvider(selectedProvider, activeSystem);
                    }
                  }}
                  placeholder={
                    activeSystem === 'kp_system'
                      ? `Ask a KP love question (e.g., Does 7CSL ${anchors.kp7Csl} promise love-to-marriage [5,7,11], and what DBA + KP Transit locks bring the partner?)...`
                      : `Ask a specific love question (e.g., When does Jupiter in ${anchors.seventhLord}/Venus star bring marriage placement, or is the next bond Long-Term?)...`
                  }
                  className="glass-control flex-1 min-w-[260px] rounded-xl px-3.5 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-rose-500/60"
                />
                {hasUnsentCustomQuestion && (
                  <button
                    type="button"
                    onClick={() => setCustomLoveQuestion('')}
                    className="glass-control px-2.5 py-2 rounded-xl text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-300 cursor-pointer transition"
                  >
                    Clear Question
                  </button>
                )}
              </div>
            </div>

            {/* Expandable Exact Prompt Preview */}
            {showPromptPreview && (
              <div className="mt-3 border-y border-slate-200/80 dark:border-white/10 bg-slate-100/75 dark:bg-slate-950/60 p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-600 dark:text-slate-400">
                  <span>
                    {activeSystem === 'kp_system' ? 'KP System' : 'Parashara & Jaimini'} Love &amp; Marriage Prompt (
                    {computedContext.promptResult.charCount.toLocaleString()} chars · ~
                    {computedContext.promptResult.approxTokens.toLocaleString()} tokens)
                  </span>
                  <span>
                    {symbolicLabel ? `${personId} · ${symbolicLabel}` : personId}
                  </span>
                </div>
                <pre className="max-h-72 overflow-y-auto p-3 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-white/10 text-[11px] leading-relaxed font-mono text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
                  {fullCopyablePrompt}
                </pre>
              </div>
            )}

            {/* Report Body (Single OR Side-by-Side Comparison) */}
            <div className="p-4 sm:p-5">
              {compareMode && bothSystemsReady && parasharaReport && kpReport ? (
                <div className="space-y-4">
                  <div className="glass-subpanel rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 border border-emerald-500/30 bg-emerald-500/5">
                    <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <Columns className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      <span>
                        Side-by-Side Love &amp; Marriage Comparison ({selectedProvider === 'gemini_pro' ? 'Gemini' : 'Fable'}): Parashara &amp; Jaimini vs. KP System
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDownloadRomancePdf('compare_both')}
                      className="glass-btn-primary px-3 py-1.5 rounded-lg text-xs font-bold text-slate-950 flex items-center gap-1.5 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download Side-by-Side PDF</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                    <article className="rounded-2xl border border-rose-300/70 dark:border-rose-500/30 bg-white/80 dark:bg-slate-950/45 shadow-sm overflow-hidden">
                      <div className="px-5 py-3 border-b border-slate-200/80 dark:border-white/10 bg-rose-50/70 dark:bg-rose-950/20 flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wider text-rose-800 dark:text-rose-300">
                        <span>Parashara &amp; Jaimini + Gochara</span>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-slate-600 dark:text-slate-300">{parasharaReport.modelUsed}</span>
                          {onReportDeleted && (
                            confirmDeleteSlot === parasharaSlot ? (
                              <div className="flex items-center gap-1 normal-case tracking-normal">
                                <button
                                  type="button"
                                  disabled={isDeletingSlot !== null}
                                  onClick={() => void handleDeleteReport(parasharaSlot)}
                                  className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-bold cursor-pointer"
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteSlot(null)}
                                  className="px-2 py-0.5 rounded glass-control text-[10px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteSlot(parasharaSlot)}
                                className="p-1 rounded hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 cursor-pointer transition"
                                title="Delete Parashara & Jaimini Love report"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )
                          )}
                        </div>
                      </div>
                      <div className="max-h-[760px] overflow-y-auto px-5 py-5">
                        {renderEditorialMarkdown(parasharaReport.answerMarkdown)}
                      </div>
                    </article>

                    <article className="rounded-2xl border border-indigo-300/70 dark:border-indigo-500/30 bg-white/80 dark:bg-slate-950/45 shadow-sm overflow-hidden">
                      <div className="px-5 py-3 border-b border-slate-200/80 dark:border-white/10 bg-indigo-50/70 dark:bg-indigo-950/20 flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wider text-indigo-800 dark:text-indigo-300">
                        <span>KP System (Krishnamurti Paddhati)</span>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-slate-600 dark:text-slate-300">{kpReport.modelUsed}</span>
                          {onReportDeleted && (
                            confirmDeleteSlot === kpSlot ? (
                              <div className="flex items-center gap-1 normal-case tracking-normal">
                                <button
                                  type="button"
                                  disabled={isDeletingSlot !== null}
                                  onClick={() => void handleDeleteReport(kpSlot)}
                                  className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-bold cursor-pointer"
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteSlot(null)}
                                  className="px-2 py-0.5 rounded glass-control text-[10px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteSlot(kpSlot)}
                                className="p-1 rounded hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 cursor-pointer transition"
                                title="Delete KP System Love report"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )
                          )}
                        </div>
                      </div>
                      <div className="max-h-[760px] overflow-y-auto px-5 py-5">
                        {renderEditorialMarkdown(kpReport.answerMarkdown)}
                      </div>
                    </article>
                  </div>
                </div>
              ) : runningSlot === activeSlot ? (
                <div className="py-12 flex flex-col items-center justify-center text-center space-y-3">
                  <Loader2 className="w-7 h-7 text-rose-600 dark:text-rose-400 animate-spin" />
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    Generating {activeSystem === 'kp_system' ? 'KP System (7CSL + 4-Step ABCD + DBA)' : 'Parashara & Jaimini + Celestial Gochara'} Love Report via{' '}
                    {selectedProvider === 'gemini_pro' ? 'Gemini' : 'Fable'}...
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 max-w-xl mx-auto leading-relaxed">
                    {activeSystem === 'kp_system'
                      ? `Evaluating 7th CSL (${anchors.kp7Csl}), 5th CSL (${anchors.kp5Csl}), 11th CSL (${anchors.kp11Csl}), Ruling Planets, [2,5,7,11] vs [1,6,10,12] longevity, chronological DBA + Pratyantara dates, and filtered KP Transit Sign-Star-Sub locks.`
                      : 'Synthesizing D1..D30, SAV/BAV, Shadbala, Jaimini (candidate Indian states/regions, syllables), life-wide meeting timelines with Long-Term vs. Short-Term verdicts, and 36-month Celestial Jupiter/Saturn Nakshatra & Retrograde triggers.'}
                  </p>
                </div>
              ) : activeReport ? (
                activeReport.success ? (
                  <article className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white/80 dark:bg-slate-950/45 shadow-sm overflow-hidden">
                    <div className="px-6 py-4 sm:px-10 border-b border-slate-200/80 dark:border-white/10 bg-slate-50/75 dark:bg-white/[0.02] flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-[11px] font-sans font-semibold uppercase tracking-[0.14em] text-rose-700 dark:text-rose-300">
                        <Heart className="w-3.5 h-3.5" />
                        <span>
                          {activeSystem === 'kp_system' ? 'KP System' : 'Parashara & Jaimini'} ·{' '}
                          {selectedProvider === 'gemini_pro' ? 'Gemini' : 'Fable'} Love &amp; Marriage
                        </span>
                        <span className="text-slate-400 dark:text-slate-500">·</span>
                        <span className="font-mono text-slate-700 dark:text-slate-300">{personId}</span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-sans text-slate-600 dark:text-slate-400 tabular-nums">
                        {activeReport.savedAt && (
                          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300 font-medium">
                            <HardDrive className="w-3 h-3" />
                            <span>
                              {new Date(activeReport.savedAt).toLocaleString('en-US', {
                                month: 'short',
                                day: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit'
                              })}
                            </span>
                          </span>
                        )}
                        <span className="text-slate-400 dark:text-slate-600">·</span>
                        <span className="font-mono text-slate-700 dark:text-slate-300">{activeReport.modelUsed}</span>
                        <span className="text-slate-400 dark:text-slate-600">·</span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {(activeReport.executionTimeMs / 1000).toFixed(1)}s
                        </span>
                        {activeReport.tokenTelemetry && (
                          <>
                            <span className="text-slate-400 dark:text-slate-600">·</span>
                            <span className="font-mono">
                              {activeReport.tokenTelemetry.inputTokens.toLocaleString()} in /{' '}
                              {activeReport.tokenTelemetry.outputTokens.toLocaleString()} out
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="max-h-[780px] overflow-y-auto px-6 py-7 sm:px-10 sm:py-9">
                      <div className="mx-auto max-w-[82ch]">
                        {renderEditorialMarkdown(activeReport.answerMarkdown)}
                      </div>
                    </div>

                    {/* Interactive Love Follow-Up Questions Thread (Unlimited) */}
                    {(() => {
                      const followUps = Array.isArray(activeReport.followUps) ? activeReport.followUps : [];
                      const isAskOpen = Boolean(askComposerOpenBySlot[activeSlot]);
                      const followUpDraft = followUpDraftBySlot[activeSlot] || '';
                      const followUpError = followUpErrorBySlot[activeSlot];
                      const isAskingThis = runningFollowUpSlot === activeSlot;
                      const providerName = selectedProvider === 'gemini_pro' ? 'Gemini' : 'Fable';
                      const sysName = activeSystem === 'kp_system' ? 'KP System' : 'Parashara+Jaimini';
                      const starterQuestions =
                        activeSystem === 'kp_system'
                          ? [
                              `Analyze KP 7th CSL (${anchors.kp7Csl}) & 5th CSL (${anchors.kp5Csl}): does it confirm love marriage [5,7,11] and enduring [2,7,11] bond?`,
                              'List exact DBA (MD > AD > PD) dates triggering first meeting, Long-Term vs Short-Term duration, and formal commitment.',
                              'Using Ruling Planets + 4th CSL [4,11,12] / Horary (if supplied), judge marriage timing and house purchase separately.'
                            ]
                          : [
                              `Which upcoming Jupiter transits in 7L (${anchors.seventhLord}) / Venus / DK Nakshatra & Retrograde trigger serious partner placement?`,
                              'Compare every predicted meeting window in life: how long each bond lasts and which one becomes Long-Term Marriage.',
                              'Analyze Saturn Gochara shifts & Guru-Shani Double Transit over 7th, UL, 5th & 11th for marriage timing.'
                            ];

                      return (
                        <div className="border-t border-slate-200/85 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.025] px-6 py-5 sm:px-10 sm:py-6 space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <MessageSquarePlus
                                className={`w-4 h-4 ${
                                  activeSystem === 'kp_system'
                                    ? 'text-indigo-700 dark:text-indigo-300'
                                    : 'text-rose-700 dark:text-rose-300'
                                }`}
                              />
                              <h5 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                                Follow-Up Love &amp; Marriage Questions ({sysName} · {providerName})
                              </h5>
                            </div>
                            <span className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
                              {followUps.length} {followUps.length === 1 ? 'Question' : 'Questions'} Asked
                            </span>
                          </div>

                          {followUps.length > 0 && (
                            <div className="space-y-4">
                              {followUps.map((turn, qIdx) => {
                                const isCopied = copiedFollowUpKey === turn.id;
                                return (
                                  <div
                                    key={turn.id}
                                    className="glass-panel rounded-xl border border-slate-200/90 dark:border-white/10 overflow-hidden"
                                  >
                                    <div className="glass-header-slab px-4 py-3 flex flex-wrap items-start justify-between gap-2">
                                      <div className="space-y-1 min-w-0 flex-1">
                                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-sans uppercase tracking-wider font-bold text-rose-700 dark:text-rose-300">
                                          <span>Love Q{qIdx + 1}</span>
                                          <span className="text-slate-400 dark:text-slate-600">·</span>
                                          <span className="font-mono text-slate-600 dark:text-slate-300 normal-case tracking-normal font-medium tabular-nums">
                                            {turn.modelUsed} · {(turn.executionTimeMs / 1000).toFixed(1)}s
                                            {turn.tokenTelemetry
                                              ? ` · ${turn.tokenTelemetry.inputTokens.toLocaleString()} in / ${turn.tokenTelemetry.outputTokens.toLocaleString()} out`
                                              : ''}
                                          </span>
                                        </div>
                                        <div className="text-xs sm:text-[13px] font-semibold text-slate-900 dark:text-white leading-snug">
                                          {turn.question}
                                        </div>
                                      </div>

                                      <button
                                        type="button"
                                        onClick={() => handleCopySavedFollowUpPrompt(turn, activeSlot)}
                                        className={`h-8 px-2.5 rounded-lg flex items-center gap-1 text-[11px] font-semibold cursor-pointer transition shrink-0 ${
                                          isCopied
                                            ? 'bg-emerald-500/20 border border-emerald-500/50 text-emerald-700 dark:text-emerald-300'
                                            : 'glass-control text-slate-700 dark:text-slate-200 hover:text-rose-700 dark:hover:text-rose-300'
                                        }`}
                                      >
                                        {isCopied ? (
                                          <>
                                            <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                            <span>Copied</span>
                                          </>
                                        ) : (
                                          <>
                                            <Eye className="w-3.5 h-3.5" />
                                            <Copy className="w-3 h-3 opacity-75" />
                                          </>
                                        )}
                                      </button>
                                    </div>

                                    <div className="px-5 py-4 sm:px-7 sm:py-5">
                                      <div className="mx-auto max-w-[80ch]">
                                        {renderEditorialMarkdown(turn.answerMarkdown)}
                                      </div>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          {isAskingThis && (
                            <div className="glass-subpanel rounded-xl p-5 flex flex-col sm:flex-row items-center justify-between gap-3">
                              <div className="flex items-center gap-3">
                                <Loader2 className="w-5 h-5 text-rose-600 dark:text-rose-400 animate-spin shrink-0" />
                                <div>
                                  <div className="text-xs font-bold text-slate-900 dark:text-white">
                                    Asking {providerName} ({sysName})...
                                  </div>
                                  <div className="text-[11px] text-slate-600 dark:text-slate-400">
                                    Evaluating your question against the full {sysName} Love &amp; Marriage context.
                                  </div>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={handleCancelFollowUpRun}
                                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-800 dark:text-rose-200 border border-rose-500/40 text-xs font-semibold cursor-pointer transition shrink-0"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                <span>Cancel</span>
                              </button>
                            </div>
                          )}

                          {!isAskingThis && (
                            <>
                              {isAskOpen ? (
                                  <div className="glass-subpanel rounded-xl p-4 space-y-3 border border-slate-300/70 dark:border-white/15">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                                        Ask a Love/Marriage question on {sysName} · {providerName}
                                      </span>
                                    </div>

                                    <div className="flex flex-wrap gap-1.5">
                                      {starterQuestions.map((preset, pIdx) => (
                                        <button
                                          key={pIdx}
                                          type="button"
                                          onClick={() =>
                                            setFollowUpDraftBySlot(prev => ({
                                              ...prev,
                                              [activeSlot]: preset
                                            }))
                                          }
                                          className="glass-control px-2.5 py-1 rounded-lg text-[11px] text-slate-700 dark:text-slate-200 hover:text-rose-800 dark:hover:text-rose-300 cursor-pointer transition text-left"
                                        >
                                          {preset}
                                        </button>
                                      ))}
                                    </div>

                                    <textarea
                                      ref={followUpTextareaRef}
                                      rows={3}
                                      value={followUpDraft}
                                      onChange={e =>
                                        setFollowUpDraftBySlot(prev => ({
                                          ...prev,
                                          [activeSlot]: e.target.value
                                        }))
                                      }
                                      onKeyDown={e => {
                                        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && followUpDraft.trim()) {
                                          e.preventDefault();
                                          void handleSubmitFollowUpQuestion(activeSlot);
                                        }
                                      }}
                                      placeholder={
                                        activeSystem === 'kp_system'
                                          ? 'Ask a KP follow-up (e.g., "Will she call today?", "House purchase via 4th CSL [4,11,12]", exact PD dates, or Ruling Planets check)...'
                                          : 'Ask about partner region/Indian states, name syllables, Jupiter/Saturn Gochara windows, Long-Term vs Short-Term longevity...'
                                      }
                                      className="glass-control w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-[13px] text-slate-900 dark:text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-rose-500/60"
                                    />

                                    {followUpError && (
                                      <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-800 dark:text-rose-200 text-xs flex items-start gap-2">
                                        <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                                        <span>{followUpError}</span>
                                      </div>
                                    )}

                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <button
                                          type="button"
                                          disabled={!followUpDraft.trim() || runningFollowUpSlot !== null || runningSlot !== null}
                                          onClick={() => handleSubmitFollowUpQuestion(activeSlot)}
                                          className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition ${
                                            !followUpDraft.trim() || runningFollowUpSlot !== null || runningSlot !== null
                                              ? 'glass-control text-slate-400 cursor-not-allowed'
                                              : selectedProvider === 'gemini_pro'
                                              ? 'glass-btn-primary text-slate-950 cursor-pointer'
                                              : 'bg-purple-600 hover:bg-purple-500 text-white cursor-pointer border-t border-purple-300/40 shadow'
                                          }`}
                                        >
                                          <Send className="w-3.5 h-3.5" />
                                          <span>Ask Love Question</span>
                                        </button>

                                        <button
                                          type="button"
                                          onClick={() => handleCopyFollowUpDraftPrompt(activeSlot)}
                                          className={`h-9 px-3 rounded-xl flex items-center gap-1.5 text-xs font-semibold cursor-pointer transition ${
                                            copiedFollowUpKey === `draft-${activeSlot}`
                                              ? 'bg-emerald-500/20 border border-emerald-500/50 text-emerald-700 dark:text-emerald-300'
                                              : 'glass-control text-slate-700 dark:text-slate-200 hover:text-rose-700 dark:hover:text-rose-300'
                                          }`}
                                        >
                                          {copiedFollowUpKey === `draft-${activeSlot}` ? (
                                            <>
                                              <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                              <span>Prompt Copied</span>
                                            </>
                                          ) : (
                                            <>
                                              <Copy className="w-3.5 h-3.5" />
                                              <span>Copy Q&amp;A Prompt</span>
                                            </>
                                          )}
                                        </button>
                                      </div>

                                      <button
                                        type="button"
                                        onClick={() => setAskComposerOpenBySlot(prev => ({ ...prev, [activeSlot]: false }))}
                                        className="glass-control px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                                      >
                                        Close
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenAskComposer(activeSlot)}
                                    className="glass-control px-4 py-2.5 rounded-xl text-xs font-bold text-slate-800 dark:text-slate-100 hover:text-rose-700 dark:hover:text-rose-300 flex items-center gap-2 cursor-pointer transition"
                                  >
                                    <MessageSquarePlus className="w-4 h-4 text-rose-700 dark:text-rose-300" />
                                    <span>Ask a Love &amp; Marriage Question</span>
                                  </button>
                                )}
                            </>
                          )}
                        </div>
                      );
                    })()}
                  </article>
                ) : (
                  <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-start gap-2.5 text-xs text-rose-800 dark:text-rose-200">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <div className="font-bold">
                        {activeReport.cancelled ? 'Synthesis Cancelled' : 'Love & Marriage Synthesis Error'}
                      </div>
                      <div className="text-rose-700 dark:text-rose-300">{activeReport.error}</div>
                    </div>
                  </div>
                )
              ) : (
                <div className="py-10 text-center space-y-2.5">
                  <div className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-300">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    Ready for {activeSystem === 'kp_system' ? 'KP System (7th CSL + 4-Step ABCD + DBA)' : 'Parashara & Jaimini + Celestial Gochara'} Love Analysis
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 max-w-xl mx-auto leading-relaxed">
                    {activeSystem === 'kp_system'
                      ? `Run KP System (${selectedProvider === 'gemini_pro' ? 'Gemini' : 'Fable'}) above to judge marriage promise via 7th CSL (${anchors.kp7Csl}), 5th CSL (${anchors.kp5Csl}), 11th CSL (${anchors.kp11Csl}), Ruling Planets, optional Horary #1-249, DBA timelines, and filtered KP Transit Sign-Star-Sub locks.`
                      : 'Run Parashara & Jaimini above to map partner traits, candidate Indian states/regions, phonetic syllables, every meeting timeline with Long-Term vs Short-Term longevity, and Celestial Jupiter/Saturn Gochara partner-placement & shift triggers — or switch to KP System to compare both.'}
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
