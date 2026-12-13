import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Briefcase,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Eye,
  HardDrive,
  Loader2,
  RefreshCw,
  Sparkles,
  XCircle
} from 'lucide-react';
import { DashaIntervalItem } from '../data/apiService';
import { NatalPlacement, PersonMaster } from '../data/horoscopeData';
import { NatalV1EnrichmentInput } from '../services/natalDashaPromiseEngine';
import { fetchPersonFullLifelineBundle } from '../services/lifeHistoryService';
import {
  buildCareerIntelligenceContext,
  CareerBirthOverrideInput,
  CareerProviderId,
  CareerReportsByProvider,
  formatCareerPromptForCopy,
  runCareerIntelligenceAnalysis,
  StoredCareerIntelligenceReport
} from '../services/careerIntelligenceService';
import { renderEditorialMarkdown } from './ChartLifeHistorySection';

interface ChartCareerIntelligenceSectionProps {
  personId: string;
  profile: Partial<PersonMaster> & { person_id: string; person_name?: string };
  symbolicLabel?: string;
  placements: NatalPlacement[];
  enrichment?: NatalV1EnrichmentInput;
  expanded: boolean;
  onToggleExpand: () => void;
  reports: CareerReportsByProvider;
  isLoadingSavedReports?: boolean;
  defaultProvider?: CareerProviderId;
  runTriggerCounter?: number;
  onReportGenerated: (
    providerId: CareerProviderId,
    result: StoredCareerIntelligenceReport
  ) => void;
}

export const ChartCareerIntelligenceSection: React.FC<ChartCareerIntelligenceSectionProps> = ({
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
  onReportGenerated
}) => {
  const [loadedIntervals, setLoadedIntervals] = useState<DashaIntervalItem[] | undefined>(undefined);
  const [loadedEnrichment, setLoadedEnrichment] = useState<NatalV1EnrichmentInput | undefined>(enrichment);
  const [selectedProvider, setSelectedProvider] = useState<CareerProviderId>(() =>
    defaultProvider === 'claude_fable' ? 'claude_fable' : 'gemini_pro'
  );
  const [runningProvider, setRunningProvider] = useState<CareerProviderId | null>(null);
  const [copiedPrompt, setCopiedPrompt] = useState<boolean>(false);
  const [showPromptPreview, setShowPromptPreview] = useState<boolean>(false);
  const [showBirthOverride, setShowBirthOverride] = useState<boolean>(false);
  const [birthOverride, setBirthOverride] = useState<CareerBirthOverrideInput>({});

  const abortRef = useRef<AbortController | null>(null);
  const lastHandledTriggerRef = useRef<number>(runTriggerCounter);
  const userPickedProviderRef = useRef<boolean>(false);

  useEffect(() => {
    let cancelled = false;
    setLoadedIntervals(undefined);
    setLoadedEnrichment(enrichment);
    setBirthOverride({});

    fetchPersonFullLifelineBundle(personId, profile, placements).then(bundle => {
      if (cancelled) return;
      if (bundle.apiIntervals?.length) setLoadedIntervals(bundle.apiIntervals);
      if (bundle.enrichment) setLoadedEnrichment(bundle.enrichment);
    });

    return () => {
      cancelled = true;
      abortRef.current?.abort();
    };
  }, [personId]);

  useEffect(() => {
    if (!userPickedProviderRef.current) {
      if (reports[selectedProvider]?.success) return;
      if (reports.gemini_pro?.success) setSelectedProvider('gemini_pro');
      else if (reports.claude_fable?.success) setSelectedProvider('claude_fable');
    }
  }, [reports.gemini_pro?.success, reports.claude_fable?.success, selectedProvider]);

  const computedContext = useMemo(() => {
    return buildCareerIntelligenceContext({
      personId,
      profile,
      placements,
      apiIntervals: loadedIntervals,
      enrichment: loadedEnrichment || enrichment,
      birthOverride
    });
  }, [personId, profile, placements, loadedIntervals, loadedEnrichment, enrichment, birthOverride]);

  const handleRunSelectedProvider = async (overrideProvider?: CareerProviderId) => {
    const providerId = overrideProvider || selectedProvider;
    if (runningProvider !== null) return;

    userPickedProviderRef.current = true;
    setSelectedProvider(providerId);
    setRunningProvider(providerId);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      let ctxToRun = computedContext;
      if (!loadedIntervals) {
        const bundle = await fetchPersonFullLifelineBundle(personId, profile, placements);
        if (bundle.apiIntervals?.length || bundle.enrichment) {
          if (bundle.apiIntervals?.length) setLoadedIntervals(bundle.apiIntervals);
          if (bundle.enrichment) setLoadedEnrichment(bundle.enrichment);
          ctxToRun = buildCareerIntelligenceContext({
            personId,
            profile: bundle.profile,
            placements: bundle.placements,
            apiIntervals: bundle.apiIntervals,
            enrichment: bundle.enrichment || loadedEnrichment || enrichment,
            birthOverride
          });
        }
      }

      const result = await runCareerIntelligenceAnalysis({
        providerId,
        context: ctxToRun,
        abortSignal: controller.signal
      });
      onReportGenerated(providerId, result);
    } finally {
      abortRef.current = null;
      setRunningProvider(null);
    }
  };

  // Run automatically when triggered from the top Chart Selector "Career" button
  useEffect(() => {
    if (runTriggerCounter > lastHandledTriggerRef.current) {
      lastHandledTriggerRef.current = runTriggerCounter;
      void handleRunSelectedProvider(selectedProvider);
    }
  }, [runTriggerCounter]);

  const handleCancelRun = () => {
    abortRef.current?.abort();
  };

  const activeReport = reports[selectedProvider];
  const fullCopyablePrompt = useMemo(() => {
    const sys =
      activeReport?.success && activeReport.systemInstructionUsed
        ? activeReport.systemInstructionUsed
        : computedContext.promptResult.systemInstruction;
    const usr =
      activeReport?.success && activeReport.promptUsed
        ? activeReport.promptUsed
        : computedContext.promptResult.prompt;
    return formatCareerPromptForCopy(sys, usr);
  }, [activeReport, computedContext.promptResult]);

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(fullCopyablePrompt);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = fullCopyablePrompt;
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

  const anchors = computedContext.anchors;
  const isGeminiReady = Boolean(reports.gemini_pro?.success);
  const isFableReady = Boolean(reports.claude_fable?.success);

  return (
    <div id="career-intelligence-section" className="glass-panel rounded-2xl overflow-hidden transition-all scroll-mt-6">
      {/* Header */}
      <div
        onClick={onToggleExpand}
        className="glass-header-slab p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-2 cursor-pointer select-none"
      >
        <div className="flex items-center gap-2">
          <Briefcase className="w-4 h-4 text-amber-700 dark:text-amber-300" />
          <h4 className="text-sm font-bold text-slate-900 dark:text-white">
            7. Career, Earning Peak &amp; Network Intelligence
          </h4>
        </div>
        <div className="flex items-center gap-3">
          {(isGeminiReady || isFableReady) && (
            <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
              {[isGeminiReady ? 'Gemini Ready' : null, isFableReady ? 'Fable Ready' : null]
                .filter(Boolean)
                .join(' · ')}
            </span>
          )}
          <button
            type="button"
            className="glass-control p-1.5 rounded-lg text-slate-700 dark:text-slate-300 transition cursor-pointer"
            title={expanded ? 'Minimize Career Intelligence' : 'Expand Career Intelligence'}
          >
            {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="p-4 sm:p-5 space-y-5">
          {/* Deterministic Career Anchors Summary Strip */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="glass-subpanel rounded-xl p-3 space-y-1">
              <div className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                10th House &amp; Lord (Karma)
              </div>
              <div className="text-xs font-bold text-slate-900 dark:text-white">
                {anchors.tenthSign} · {anchors.tenthLord}
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-400">
                {anchors.tenthLordSummary
                  ? `D1 ${anchors.tenthLordSummary.signName} L${anchors.tenthLordSummary.hLagna} (${anchors.tenthLordSummary.nakshatra} P${anchors.tenthLordSummary.pada})`
                  : 'D1 Career Anchor'}
              </div>
            </div>

            <div className="glass-subpanel rounded-xl p-3 space-y-1">
              <div className="text-[11px] font-bold uppercase tracking-wider text-cyan-700 dark:text-cyan-300">
                Jaimini AmK &amp; Rajyapada (A10)
              </div>
              <div className="text-xs font-bold text-slate-900 dark:text-white">
                AmK: {anchors.amkPlanet} · A10: {anchors.a10Sign}
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-400">
                {anchors.amkSummary
                  ? `${anchors.amkSummary.signName} L${anchors.amkSummary.hLagna} (${anchors.amkSummary.nakshatra} P${anchors.amkSummary.pada})`
                  : 'Career Significator'}
              </div>
            </div>

            <div className="glass-subpanel rounded-xl p-3 space-y-1">
              <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                11th Gains, A11 &amp; 2nd Wealth
              </div>
              <div className="text-xs font-bold text-slate-900 dark:text-white">
                L11 {anchors.eleventhLord} · L2 {anchors.secondLord}
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-400">
                A11 {anchors.a11Sign} (L{anchors.a11HouseL}) · D10 Lagna {anchors.d10LagnaSign}
              </div>
            </div>

            <div className="glass-subpanel rounded-xl p-3 space-y-1">
              <div className="text-[11px] font-bold uppercase tracking-wider text-purple-700 dark:text-purple-300">
                Vargottama &amp; Vargas Included
              </div>
              <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                {anchors.vargottamaPlanets.length > 0 ? anchors.vargottamaPlanets.join(', ') : 'None (0 Vargottama)'}
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-400">
                D1 · D9 · D10 · D2 · D11 · D4 · D6 · D30
              </div>
            </div>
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
                  placeholder="Ayanamsa (Lahiri Chitrapaksha)"
                  className="glass-control rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-500"
                />
              </div>
            )}
          </div>

          {/* Workspace Card: Single Adapter Switcher + Run + Copy Prompt + Report */}
          <div className="glass-subpanel rounded-2xl overflow-hidden">
            <div className="glass-header-slab px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              {/* Single-Adapter Selector */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="glass-segmented flex items-center p-1 rounded-xl">
                  <button
                    type="button"
                    disabled={runningProvider !== null}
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
                    disabled={runningProvider !== null}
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
                  disabled={runningProvider !== null || isLoadingSavedReports}
                  onClick={() => handleRunSelectedProvider(selectedProvider)}
                  className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition whitespace-nowrap shrink-0 ${
                    runningProvider !== null || isLoadingSavedReports
                      ? 'glass-control text-slate-400 cursor-not-allowed'
                      : 'glass-btn-primary text-slate-950 cursor-pointer'
                  }`}
                >
                  {runningProvider === selectedProvider ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : activeReport?.success ? (
                    <RefreshCw className="w-3.5 h-3.5" />
                  ) : (
                    <Briefcase className="w-3.5 h-3.5 text-amber-900" />
                  )}
                  <span>
                    {runningProvider === selectedProvider
                      ? `Running ${selectedProvider === 'gemini_pro' ? 'Gemini' : 'Fable'}...`
                      : activeReport?.success
                      ? `Re-run ${selectedProvider === 'gemini_pro' ? 'Gemini' : 'Fable'}`
                      : `Run ${selectedProvider === 'gemini_pro' ? 'Gemini' : 'Fable'} Career Report`}
                  </span>
                </button>

                {runningProvider !== null && (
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

              {/* Copy Prompt & Inspect Prompt Controls */}
              <div className="flex items-center gap-2">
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

            {/* Expandable Exact Prompt Preview */}
            {showPromptPreview && (
              <div className="border-b border-slate-200/80 dark:border-white/10 bg-slate-100/75 dark:bg-slate-950/60 p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-600 dark:text-slate-400">
                  <span>
                    Exact Career &amp; Earning Intelligence Prompt ({computedContext.promptResult.charCount.toLocaleString()} chars · ~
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

            {/* Report Body */}
            <div className="p-4 sm:p-5">
              {runningProvider === selectedProvider ? (
                <div className="py-12 flex flex-col items-center justify-center text-center space-y-3">
                  <Loader2 className="w-7 h-7 text-amber-600 dark:text-amber-400 animate-spin" />
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    Generating Career, Earning &amp; Network Intelligence via{' '}
                    {selectedProvider === 'gemini_pro' ? 'Gemini' : 'Fable'}...
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 max-w-xl leading-relaxed">
                    Synthesizing D1, D9, D10, D2, D11, D4, D6, D30, SAV/BAV, Shadbala, Jaimini AmK/A10/A11, job role fit, capabilities &amp; reinforcement, earning periods, network ecosystem, work travel, career peak, and watch-out / worst windows.
                  </p>
                </div>
              ) : activeReport ? (
                activeReport.success ? (
                  <article className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white/80 dark:bg-slate-950/45 shadow-sm overflow-hidden">
                    <div className="px-6 py-4 sm:px-10 border-b border-slate-200/80 dark:border-white/10 bg-slate-50/75 dark:bg-white/[0.02] flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-[11px] font-sans font-semibold uppercase tracking-[0.14em] text-amber-700 dark:text-amber-300">
                        <Briefcase className="w-3.5 h-3.5" />
                        <span>
                          {selectedProvider === 'gemini_pro' ? 'Gemini Career Intelligence' : 'Fable Career Intelligence'}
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
                  </article>
                ) : (
                  <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-start gap-2.5 text-xs text-rose-800 dark:text-rose-200">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <div className="font-bold">
                        {activeReport.cancelled ? 'Synthesis Cancelled' : 'Career Intelligence Synthesis Error'}
                      </div>
                      <div className="text-rose-700 dark:text-rose-300">{activeReport.error}</div>
                    </div>
                  </div>
                )
              ) : (
                <div className="py-10 text-center space-y-2.5">
                  <div className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    Ready to Analyze Job Fit, Earnings, Networks, Career Peak &amp; Watch-Out Periods
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 max-w-xl mx-auto leading-relaxed">
                    Click the <strong>Career (Briefcase)</strong> icon in Chart Selector or{' '}
                    <strong>Run {selectedProvider === 'gemini_pro' ? 'Gemini' : 'Fable'} Career Report</strong> above to analyze job role fit, capabilities, earning channels &amp; periods, network dynamics, job travel &amp; side effects, career peak, and watch-out / worst career windows.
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
