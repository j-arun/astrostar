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
  MessageSquarePlus,
  RefreshCw,
  Send,
  Sparkles,
  XCircle
} from 'lucide-react';
import { DashaIntervalItem } from '../data/apiService';
import { NatalPlacement, PersonMaster } from '../data/horoscopeData';
import { NatalV1EnrichmentInput } from '../services/natalDashaPromiseEngine';
import { fetchPersonFullLifelineBundle } from '../services/lifeHistoryService';
import {
  buildCareerFollowUpPrompt,
  buildCareerIntelligenceContext,
  CareerBirthOverrideInput,
  CareerFollowUpTurn,
  CareerProviderId,
  CareerReportsByProvider,
  formatCareerPromptForCopy,
  MAX_CAREER_FOLLOW_UPS,
  runCareerFollowUpQuestion,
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
  onFollowUpGenerated?: (
    providerId: CareerProviderId,
    followUpTurn: CareerFollowUpTurn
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
  onReportGenerated,
  onFollowUpGenerated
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
  const [customCareerQuestion, setCustomCareerQuestion] = useState<string>('');

  // Follow-up Career Q&A states
  const [askComposerOpenByProvider, setAskComposerOpenByProvider] = useState<Partial<Record<CareerProviderId, boolean>>>({});
  const [followUpDraftByProvider, setFollowUpDraftByProvider] = useState<Partial<Record<CareerProviderId, string>>>({});
  const [runningFollowUpProvider, setRunningFollowUpProvider] = useState<CareerProviderId | null>(null);
  const [followUpErrorByProvider, setFollowUpErrorByProvider] = useState<Partial<Record<CareerProviderId, string>>>({});
  const [copiedFollowUpKey, setCopiedFollowUpKey] = useState<string | null>(null);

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
    setAskComposerOpenByProvider({});
    setFollowUpDraftByProvider({});
    setFollowUpErrorByProvider({});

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
      birthOverride,
      customQuestion: customCareerQuestion
    });
  }, [personId, profile, placements, loadedIntervals, loadedEnrichment, enrichment, birthOverride, customCareerQuestion]);

  const handleRunSelectedProvider = async (overrideProvider?: CareerProviderId) => {
    const providerId = overrideProvider || selectedProvider;
    if (runningProvider !== null || runningFollowUpProvider !== null) return;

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
            birthOverride,
            customQuestion: customCareerQuestion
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

  const handleCancelFollowUpRun = () => {
    followUpAbortRef.current?.abort();
  };

  const activeReport = reports[selectedProvider];
  const hasUnsentCustomQuestion = customCareerQuestion.trim().length > 0;
  const fullCopyablePrompt = useMemo(() => {
    const sys =
      !hasUnsentCustomQuestion && activeReport?.success && activeReport.systemInstructionUsed
        ? activeReport.systemInstructionUsed
        : computedContext.promptResult.systemInstruction;
    const usr =
      !hasUnsentCustomQuestion && activeReport?.success && activeReport.promptUsed
        ? activeReport.promptUsed
        : computedContext.promptResult.prompt;
    return formatCareerPromptForCopy(sys, usr);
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

  const handleOpenAskComposer = (providerId: CareerProviderId) => {
    setAskComposerOpenByProvider(prev => ({ ...prev, [providerId]: true }));
    setFollowUpErrorByProvider(prev => ({ ...prev, [providerId]: undefined }));
    setTimeout(() => followUpTextareaRef.current?.focus(), 60);
  };

  const handleCopyFollowUpDraftPrompt = async (providerId: CareerProviderId) => {
    const report = reports[providerId];
    if (!report?.success) return;
    const draft = (followUpDraftByProvider[providerId] || '').trim() || '[Enter your specific Career question here]';
    const { prompt, systemInstruction } = buildCareerFollowUpPrompt({
      providerId,
      context: computedContext,
      priorReport: report,
      followUpQuestion: draft
    });
    await copyTextToClipboard(formatCareerPromptForCopy(systemInstruction, prompt), `draft-${providerId}`);
  };

  const handleCopySavedFollowUpPrompt = async (turn: CareerFollowUpTurn, providerId: CareerProviderId) => {
    const report = reports[providerId];
    const built =
      turn.promptUsed && turn.systemInstructionUsed
        ? { prompt: turn.promptUsed, systemInstruction: turn.systemInstructionUsed }
        : report?.success
        ? buildCareerFollowUpPrompt({
            providerId,
            context: computedContext,
            priorReport: report,
            followUpQuestion: turn.question
          })
        : { prompt: '', systemInstruction: '' };

    if (!built.prompt) return;
    await copyTextToClipboard(formatCareerPromptForCopy(built.systemInstruction, built.prompt), turn.id);
  };

  const handleSubmitFollowUpQuestion = async (providerId: CareerProviderId) => {
    const report = reports[providerId];
    const question = (followUpDraftByProvider[providerId] || '').trim();
    if (!report?.success || !question || runningFollowUpProvider !== null || runningProvider !== null) return;

    const existingFollowUps = Array.isArray(report.followUps) ? report.followUps : [];
    if (existingFollowUps.length >= MAX_CAREER_FOLLOW_UPS) {
      setFollowUpErrorByProvider(prev => ({
        ...prev,
        [providerId]: `Maximum of ${MAX_CAREER_FOLLOW_UPS} career follow-up questions reached for this report.`
      }));
      return;
    }

    setFollowUpErrorByProvider(prev => ({ ...prev, [providerId]: undefined }));
    setRunningFollowUpProvider(providerId);
    const controller = new AbortController();
    followUpAbortRef.current = controller;

    try {
      const res = await runCareerFollowUpQuestion({
        providerId,
        context: computedContext,
        priorReport: report,
        followUpQuestion: question,
        abortSignal: controller.signal
      });

      if (!res.success || !res.turn) {
        if (!res.cancelled) {
          setFollowUpErrorByProvider(prev => ({
            ...prev,
            [providerId]: res.error || 'Could not answer career follow-up question.'
          }));
        }
        return;
      }

      onFollowUpGenerated?.(providerId, res.turn);
      setFollowUpDraftByProvider(prev => ({ ...prev, [providerId]: '' }));
      setAskComposerOpenByProvider(prev => ({ ...prev, [providerId]: false }));
    } finally {
      followUpAbortRef.current = null;
      setRunningFollowUpProvider(null);
    }
  };

  const anchors = computedContext.anchors;
  const isGeminiReady = Boolean(reports.gemini_pro?.success);
  const isFableReady = Boolean(reports.claude_fable?.success);
  const dualLordLabel =
    anchors.tenthLordRuledHouses.length > 1
      ? `Rules ${anchors.tenthLordRuledHouses.map(h => `H${h}`).join(' & ')}`
      : 'Rules H10';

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
            7. Career, Career-Change &amp; Gochara Trigger Intelligence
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
          {/* Deterministic Career Significators & Gochara Anchors Strip */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="glass-subpanel rounded-xl p-3 space-y-1">
              <div className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                10th Lord &amp; Dual Lordship
              </div>
              <div className="text-xs font-bold text-slate-900 dark:text-white">
                {anchors.tenthSign} · {anchors.tenthLord} ({dualLordLabel})
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-400">
                {anchors.tenthLordSummary
                  ? `D1 ${anchors.tenthLordSummary.signName} L${anchors.tenthLordSummary.hLagna} (${anchors.tenthLordSummary.nakshatra} P${anchors.tenthLordSummary.pada})`
                  : 'Primary Career Anchor'}
              </div>
            </div>

            <div className="glass-subpanel rounded-xl p-3 space-y-1">
              <div className="text-[11px] font-bold uppercase tracking-wider text-cyan-700 dark:text-cyan-300">
                Career Significators (AmK · A10 · D10)
              </div>
              <div className="text-xs font-bold text-slate-900 dark:text-white">
                AmK: {anchors.amkPlanet} · A10: {anchors.a10Sign}
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-400">
                D10 Lagna {anchors.d10LagnaSign} · D10 10L {anchors.d10TenthLord}
              </div>
            </div>

            <div className="glass-subpanel rounded-xl p-3 space-y-1">
              <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                Service, Gains &amp; Switch Lords
              </div>
              <div className="text-xs font-bold text-slate-900 dark:text-white">
                L6 {anchors.sixthLord} · L11 {anchors.eleventhLord} · L2 {anchors.secondLord}
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
                A11 {anchors.a11Sign} (L{anchors.a11HouseL}) ·{' '}
                {anchors.vargottamaPlanets.length > 0 ? `Vargottama: ${anchors.vargottamaPlanets.join(', ')}` : 'D1..D30'}
              </div>
            </div>

            <div className="glass-subpanel rounded-xl p-3 space-y-1">
              <div className="text-[11px] font-bold uppercase tracking-wider text-purple-700 dark:text-purple-300">
                Gochara Move Triggers (36M)
              </div>
              <div className="text-xs font-bold text-slate-900 dark:text-white truncate" title={anchors.upcomingGocharaHeadline}>
                {anchors.upcomingGocharaHeadline}
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-400 truncate" title={anchors.careerSignificatorsLine}>
                Natal × Dasha × Transit Switch Matrix Ready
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

          {/* Workspace Card: Single Adapter Switcher + Question Input + Run + Copy Prompt + Report */}
          <div className="glass-subpanel rounded-2xl overflow-hidden">
            <div className="glass-header-slab px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              {/* Single-Adapter Selector */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="glass-segmented flex items-center p-1 rounded-xl">
                  <button
                    type="button"
                    disabled={runningProvider !== null || runningFollowUpProvider !== null}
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
                    disabled={runningProvider !== null || runningFollowUpProvider !== null}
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
                  disabled={runningProvider !== null || runningFollowUpProvider !== null || isLoadingSavedReports}
                  onClick={() => handleRunSelectedProvider(selectedProvider)}
                  className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition whitespace-nowrap shrink-0 ${
                    runningProvider !== null || runningFollowUpProvider !== null || isLoadingSavedReports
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
                      ? hasUnsentCustomQuestion
                        ? `Re-run ${selectedProvider === 'gemini_pro' ? 'Gemini' : 'Fable'} with Question`
                        : `Re-run ${selectedProvider === 'gemini_pro' ? 'Gemini' : 'Fable'}`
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

            {/* Dedicated Specific Career Question Input (Auto-injected into Career Report Prompt) */}
            <div className="px-4 sm:px-5 pt-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={customCareerQuestion}
                  onChange={e => setCustomCareerQuestion(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter' && customCareerQuestion.trim() && runningProvider === null) {
                      e.preventDefault();
                      void handleRunSelectedProvider(selectedProvider);
                    }
                  }}
                  placeholder={`Ask a specific career question for this report (e.g., When will a career move happen via ${anchors.tenthLord} [${dualLordLabel}] + Gochara triggers?)...`}
                  className="glass-control flex-1 min-w-[260px] rounded-xl px-3.5 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500/60"
                />
                {hasUnsentCustomQuestion && (
                  <button
                    type="button"
                    onClick={() => setCustomCareerQuestion('')}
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
                    Exact Career, Change-Period &amp; Gochara Prompt ({computedContext.promptResult.charCount.toLocaleString()} chars · ~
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
                    Generating Career, Career-Change &amp; Gochara Trigger Report via{' '}
                    {selectedProvider === 'gemini_pro' ? 'Gemini' : 'Fable'}...
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 max-w-xl leading-relaxed">
                    Synthesizing all career significators &amp; dual-lordships ({anchors.tenthLord} {dualLordLabel}), D1..D30, SAV/BAV, Shadbala, Vimshottari career-change periods, and 36-month Gochara natal × transit triggers.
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

                    {/* Interactive Career Follow-Up Questions Thread (Up to 5 per report) */}
                    {(() => {
                      const followUps = Array.isArray(activeReport.followUps) ? activeReport.followUps : [];
                      const remaining = Math.max(0, MAX_CAREER_FOLLOW_UPS - followUps.length);
                      const isAskOpen = Boolean(askComposerOpenByProvider[selectedProvider]);
                      const followUpDraft = followUpDraftByProvider[selectedProvider] || '';
                      const followUpError = followUpErrorByProvider[selectedProvider];
                      const isAskingThis = runningFollowUpProvider === selectedProvider;
                      const providerName = selectedProvider === 'gemini_pro' ? 'Gemini' : 'Fable';
                      const starterQuestions = [
                        `Explain all Career Significators and how ${anchors.tenthLord} (${dualLordLabel}) links career changes with external agreements.`,
                        'List exact Career Change / Job Switch MD > AD > PD periods and whether each is a promotion, switch, or exit.',
                        `Show exact Gochara triggers over natal ${anchors.tenthLord}, L10, L6 & L11 (Double Transit + ${anchors.tenthLord} transits) that force a career move.`
                      ];

                      return (
                        <div className="border-t border-slate-200/85 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.025] px-6 py-5 sm:px-10 sm:py-6 space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <MessageSquarePlus
                                className={`w-4 h-4 ${
                                  selectedProvider === 'gemini_pro'
                                    ? 'text-amber-700 dark:text-amber-300'
                                    : 'text-purple-700 dark:text-purple-300'
                                }`}
                              />
                              <h5 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                                Follow-Up Career Questions ({providerName})
                              </h5>
                            </div>
                            <span className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
                              {followUps.length} / {MAX_CAREER_FOLLOW_UPS} Questions Used
                            </span>
                          </div>

                          {/* Saved Follow-Up Q&A Turns */}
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
                                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-sans uppercase tracking-wider font-bold text-amber-800 dark:text-amber-300">
                                          <span>Career Q{qIdx + 1}</span>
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
                                        onClick={() => handleCopySavedFollowUpPrompt(turn, selectedProvider)}
                                        className={`h-8 px-2.5 rounded-lg flex items-center gap-1 text-[11px] font-semibold cursor-pointer transition shrink-0 ${
                                          isCopied
                                            ? 'bg-emerald-500/20 border border-emerald-500/50 text-emerald-700 dark:text-emerald-300'
                                            : 'glass-control text-slate-700 dark:text-slate-200 hover:text-amber-700 dark:hover:text-amber-300'
                                        }`}
                                        title={
                                          isCopied
                                            ? 'Career follow-up prompt copied!'
                                            : 'Copy the exact Career + Follow-Up prompt sent for this question'
                                        }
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

                          {/* Running Follow-Up Progress */}
                          {isAskingThis && (
                            <div className="glass-subpanel rounded-xl p-5 flex flex-col sm:flex-row items-center justify-between gap-3">
                              <div className="flex items-center gap-3">
                                <Loader2 className="w-5 h-5 text-amber-600 dark:text-amber-400 animate-spin shrink-0" />
                                <div>
                                  <div className="text-xs font-bold text-slate-900 dark:text-white">
                                    Asking {providerName} using Career Significators, Dasha &amp; Gochara Context...
                                  </div>
                                  <div className="text-[11px] text-slate-600 dark:text-slate-400">
                                    Evaluating your question against the full Career Intelligence prompt &amp; generated report.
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

                          {/* Composer or Trigger */}
                          {!isAskingThis && (
                            <>
                              {remaining > 0 ? (
                                isAskOpen ? (
                                  <div className="glass-subpanel rounded-xl p-4 space-y-3 border border-slate-300/70 dark:border-white/15">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                                        Ask a specific Career question on {providerName}&apos;s report ({remaining} left)
                                      </span>
                                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                        Includes Natal Significators, Gochara triggers &amp; generated Career report
                                      </span>
                                    </div>

                                    <div className="flex flex-wrap gap-1.5">
                                      {starterQuestions.map((preset, pIdx) => (
                                        <button
                                          key={pIdx}
                                          type="button"
                                          onClick={() =>
                                            setFollowUpDraftByProvider(prev => ({
                                              ...prev,
                                              [selectedProvider]: preset
                                            }))
                                          }
                                          className="glass-control px-2.5 py-1 rounded-lg text-[11px] text-slate-700 dark:text-slate-200 hover:text-amber-800 dark:hover:text-amber-300 cursor-pointer transition text-left"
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
                                        setFollowUpDraftByProvider(prev => ({
                                          ...prev,
                                          [selectedProvider]: e.target.value
                                        }))
                                      }
                                      onKeyDown={e => {
                                        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && followUpDraft.trim()) {
                                          e.preventDefault();
                                          void handleSubmitFollowUpQuestion(selectedProvider);
                                        }
                                      }}
                                      placeholder={`Ask about a job change date, promotion trigger, salary spike, ${anchors.tenthLord} (${dualLordLabel}) Gochara impact, or watch-out corridor...`}
                                      className="glass-control w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-[13px] text-slate-900 dark:text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500/60"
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
                                          disabled={!followUpDraft.trim() || runningFollowUpProvider !== null || runningProvider !== null}
                                          onClick={() => handleSubmitFollowUpQuestion(selectedProvider)}
                                          className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition ${
                                            !followUpDraft.trim() || runningFollowUpProvider !== null || runningProvider !== null
                                              ? 'glass-control text-slate-400 cursor-not-allowed'
                                              : selectedProvider === 'gemini_pro'
                                              ? 'glass-btn-primary text-slate-950 cursor-pointer'
                                              : 'bg-purple-600 hover:bg-purple-500 text-white cursor-pointer border-t border-purple-300/40 shadow'
                                          }`}
                                        >
                                          <Send className="w-3.5 h-3.5" />
                                          <span>Ask Career Question</span>
                                        </button>

                                        <button
                                          type="button"
                                          onClick={() => handleCopyFollowUpDraftPrompt(selectedProvider)}
                                          className={`h-9 px-3 rounded-xl flex items-center gap-1.5 text-xs font-semibold cursor-pointer transition ${
                                            copiedFollowUpKey === `draft-${selectedProvider}`
                                              ? 'bg-emerald-500/20 border border-emerald-500/50 text-emerald-700 dark:text-emerald-300'
                                              : 'glass-control text-slate-700 dark:text-slate-200 hover:text-amber-700 dark:hover:text-amber-300'
                                          }`}
                                        >
                                          {copiedFollowUpKey === `draft-${selectedProvider}` ? (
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
                                        onClick={() => setAskComposerOpenByProvider(prev => ({ ...prev, [selectedProvider]: false }))}
                                        className="glass-control px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                                      >
                                        Close
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenAskComposer(selectedProvider)}
                                    className="glass-control px-4 py-2.5 rounded-xl text-xs font-bold text-slate-800 dark:text-slate-100 hover:text-amber-700 dark:hover:text-amber-300 flex items-center gap-2 cursor-pointer transition"
                                  >
                                    <MessageSquarePlus className="w-4 h-4 text-amber-700 dark:text-amber-300" />
                                    <span>Ask a Career Question ({remaining} remaining)</span>
                                  </button>
                                )
                              ) : (
                                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                  All {MAX_CAREER_FOLLOW_UPS} Career follow-up questions used for this {providerName} report. Re-run the report above or clear a new focus question.
                                </div>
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
                    Ready to Analyze Career Significators, Change Periods, Gochara Triggers &amp; Earning Peak
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 max-w-xl mx-auto leading-relaxed">
                    Click <strong>Run {selectedProvider === 'gemini_pro' ? 'Gemini' : 'Fable'} Career Report</strong> above (optionally typing a custom Career Question first) to analyze every Career Significator ({anchors.tenthLord} {dualLordLabel}), role fit, earning periods, Career Change windows, Gochara natal × transit triggers, job travel, career peak, and watch-out corridors.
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
