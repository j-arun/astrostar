import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Copy,
  Download,
  Eye,
  Loader2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  XCircle
} from 'lucide-react';
import { DashaIntervalItem } from '../data/apiService';
import { NatalPlacement, PersonMaster } from '../data/horoscopeData';
import { NatalV1EnrichmentInput } from '../services/natalDashaPromiseEngine';
import { fetchPersonFullLifelineBundle } from '../services/lifeHistoryService';
import {
  buildGeneralQuestionStage1Context,
  formatGeneralPromptForCopy,
  GeneralQuestionProviderId,
  GeneralQuestionSystemId,
  resolveGeneralQuestionSlot,
  runGeneralQuestionStage1,
  runStage2ValidateWindow,
  SavedGeneralQuestionItem,
  Stage1BlueprintWindow
} from '../services/generalQuestionMeshService';
import { downloadGeneralQuestionPdf } from '../services/assetAndGeneralPdfExport';
import { renderEditorialMarkdown } from './ChartLifeHistorySection';

interface ChartGeneralQuestionSectionProps {
  personId: string;
  profile: Partial<PersonMaster> & { person_id: string; person_name?: string };
  symbolicLabel?: string;
  placements: NatalPlacement[];
  enrichment?: NatalV1EnrichmentInput;
  expanded: boolean;
  onToggleExpand: () => void;
  questions: SavedGeneralQuestionItem[];
  isLoadingQuestions?: boolean;
  defaultProvider?: GeneralQuestionProviderId;
  onSaveQuestion: (item: SavedGeneralQuestionItem) => Promise<void> | void;
  onDeleteQuestion: (questionId: string) => Promise<void> | void;
}

export const ChartGeneralQuestionSection: React.FC<ChartGeneralQuestionSectionProps> = ({
  personId,
  profile,
  symbolicLabel,
  placements,
  enrichment,
  expanded,
  onToggleExpand,
  questions,
  isLoadingQuestions = false,
  defaultProvider = 'gemini_pro',
  onSaveQuestion,
  onDeleteQuestion
}) => {
  const [loadedIntervals, setLoadedIntervals] = useState<DashaIntervalItem[] | undefined>(undefined);
  const [loadedEnrichment, setLoadedEnrichment] = useState<NatalV1EnrichmentInput | undefined>(enrichment);

  const [activeQuestionId, setActiveQuestionId] = useState<string | null>(questions[0]?.id || null);
  const [newQuestionDraft, setNewQuestionDraft] = useState<string>('');
  const [activeSystem, setActiveSystem] = useState<GeneralQuestionSystemId>('parashara_jaimini');
  const [selectedProvider, setSelectedProvider] = useState<GeneralQuestionProviderId>(() =>
    defaultProvider === 'claude_fable' ? 'claude_fable' : 'gemini_pro'
  );

  const [runningStage1Slot, setRunningStage1Slot] = useState<string | null>(null);
  const [validatingWindowId, setValidatingWindowId] = useState<string | null>(null);
  const [validatingAllProgress, setValidatingAllProgress] = useState<{ done: number; total: number } | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [expandedValidationId, setExpandedValidationId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const cancelAllRef = useRef<boolean>(false);

  useEffect(() => {
    let cancelled = false;
    setLoadedIntervals(undefined);
    setLoadedEnrichment(enrichment);
    fetchPersonFullLifelineBundle(personId, profile, placements).then(bundle => {
      if (cancelled) return;
      if (bundle.apiIntervals?.length) setLoadedIntervals(bundle.apiIntervals);
      if (bundle.enrichment) setLoadedEnrichment(bundle.enrichment);
    });
    return () => {
      cancelled = true;
      cancelAllRef.current = true;
      abortRef.current?.abort();
    };
  }, [personId]);

  useEffect(() => {
    if (activeQuestionId && questions.some(q => q.id === activeQuestionId)) return;
    setActiveQuestionId(questions[0]?.id || null);
  }, [questions, activeQuestionId]);

  const activeQuestionItem = useMemo(
    () => questions.find(q => q.id === activeQuestionId) || null,
    [questions, activeQuestionId]
  );

  const effectiveQuestionText = activeQuestionItem ? activeQuestionItem.question : newQuestionDraft.trim();
  const activeSlotId = resolveGeneralQuestionSlot(activeSystem, selectedProvider);
  const activeSlotData = activeQuestionItem?.slots[activeSlotId];

  const copyText = async (txt: string, key: string) => {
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
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(prev => (prev === key ? null : prev)), 2000);
  };

  const handleRunStage1 = async (providerId: GeneralQuestionProviderId) => {
    const qText = (activeQuestionItem ? activeQuestionItem.question : newQuestionDraft).trim();
    if (!qText || runningStage1Slot || validatingWindowId || isLoadingQuestions) return;

    const slotId = resolveGeneralQuestionSlot(activeSystem, providerId);
    setSelectedProvider(providerId);
    setRunningStage1Slot(slotId);
    setValidationError(null);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      let intervalsToUse = loadedIntervals;
      let enrichToUse = loadedEnrichment || enrichment;
      let profileToUse = profile;
      let placementsToUse = placements;

      if (!intervalsToUse) {
        const bundle = await fetchPersonFullLifelineBundle(personId, profile, placements);
        if (bundle.apiIntervals?.length) {
          intervalsToUse = bundle.apiIntervals;
          setLoadedIntervals(bundle.apiIntervals);
        }
        if (bundle.enrichment) {
          enrichToUse = bundle.enrichment;
          setLoadedEnrichment(bundle.enrichment);
        }
        profileToUse = bundle.profile;
        placementsToUse = bundle.placements;
      }

      const ctx = buildGeneralQuestionStage1Context({
        personId,
        systemId: activeSystem,
        question: qText,
        profile: profileToUse,
        placements: placementsToUse,
        apiIntervals: intervalsToUse,
        enrichment: enrichToUse
      });

      const slotResult = await runGeneralQuestionStage1({
        providerId,
        context: ctx,
        abortSignal: controller.signal
      });

      if (slotResult.cancelled) return;

      const nowIso = new Date().toISOString();
      const targetItem: SavedGeneralQuestionItem = activeQuestionItem
        ? {
            ...activeQuestionItem,
            updatedAt: nowIso,
            slots: {
              ...activeQuestionItem.slots,
              [slotId]: slotResult
            }
          }
        : {
            id: `gq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            question: qText,
            createdAt: nowIso,
            updatedAt: nowIso,
            slots: { [slotId]: slotResult }
          };

      await onSaveQuestion(targetItem);
      setActiveQuestionId(targetItem.id);
      if (!activeQuestionItem) setNewQuestionDraft('');
    } finally {
      abortRef.current = null;
      setRunningStage1Slot(null);
    }
  };

  const handleValidateSingleWindow = async (win: Stage1BlueprintWindow) => {
    if (!activeQuestionItem || !activeSlotData?.success || validatingWindowId || runningStage1Slot) return;
    setValidatingWindowId(win.id);
    setValidationError(null);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const ctx = buildGeneralQuestionStage1Context({
        personId,
        systemId: activeSystem,
        question: activeQuestionItem.question,
        profile,
        placements,
        apiIntervals: loadedIntervals,
        enrichment: loadedEnrichment || enrichment
      });

      const res = await runStage2ValidateWindow({
        providerId: selectedProvider,
        systemId: activeSystem,
        question: activeQuestionItem.question,
        window: win,
        context: ctx,
        abortSignal: controller.signal
      });

      if (res.cancelled) return;
      if (!res.validation) {
        setValidationError(res.error || 'Real-sky validation failed.');
        return;
      }

      const updatedItem: SavedGeneralQuestionItem = {
        ...activeQuestionItem,
        updatedAt: new Date().toISOString(),
        slots: {
          ...activeQuestionItem.slots,
          [activeSlotId]: {
            ...activeSlotData,
            validationsByWindowId: {
              ...(activeSlotData.validationsByWindowId || {}),
              [win.id]: res.validation
            }
          }
        }
      };

      await onSaveQuestion(updatedItem);
      setExpandedValidationId(win.id);
    } finally {
      abortRef.current = null;
      setValidatingWindowId(null);
    }
  };

  /**
   * Validates all unvalidated candidate windows SEQUENTIALLY (one focused LLM call per window)
   * so each window keeps full single-angle precision.
   */
  const handleValidateAllSequentially = async () => {
    if (!activeQuestionItem || !activeSlotData?.success || validatingWindowId || runningStage1Slot) return;
    const windows = activeSlotData.parsedWindows || [];
    const pending = windows.filter(w => !activeSlotData.validationsByWindowId?.[w.id]);
    const queue = pending.length > 0 ? pending : windows;
    if (queue.length === 0) return;

    cancelAllRef.current = false;
    setValidationError(null);
    setValidatingAllProgress({ done: 0, total: queue.length });

    let workingItem: SavedGeneralQuestionItem = activeQuestionItem;
    const workingValidations = { ...(activeSlotData.validationsByWindowId || {}) };

    try {
      const ctx = buildGeneralQuestionStage1Context({
        personId,
        systemId: activeSystem,
        question: activeQuestionItem.question,
        profile,
        placements,
        apiIntervals: loadedIntervals,
        enrichment: loadedEnrichment || enrichment
      });

      for (let i = 0; i < queue.length; i++) {
        if (cancelAllRef.current) break;
        const win = queue[i];
        setValidatingWindowId(win.id);
        const controller = new AbortController();
        abortRef.current = controller;

        const res = await runStage2ValidateWindow({
          providerId: selectedProvider,
          systemId: activeSystem,
          question: activeQuestionItem.question,
          window: win,
          context: ctx,
          abortSignal: controller.signal
        });

        if (res.cancelled || cancelAllRef.current) break;
        if (res.validation) {
          workingValidations[win.id] = res.validation;
          workingItem = {
            ...workingItem,
            updatedAt: new Date().toISOString(),
            slots: {
              ...workingItem.slots,
              [activeSlotId]: {
                ...activeSlotData,
                validationsByWindowId: { ...workingValidations }
              }
            }
          };
          await onSaveQuestion(workingItem);
          setExpandedValidationId(win.id);
        } else {
          setValidationError(`${win.mdLord}–${win.adLord}: ${res.error || 'Validation failed.'}`);
        }
        setValidatingAllProgress({ done: i + 1, total: queue.length });
      }
    } finally {
      abortRef.current = null;
      setValidatingWindowId(null);
      setValidatingAllProgress(null);
    }
  };

  const handleCancelAny = () => {
    cancelAllRef.current = true;
    abortRef.current?.abort();
  };

  const isGeminiReady = Boolean(activeQuestionItem?.slots[resolveGeneralQuestionSlot(activeSystem, 'gemini_pro')]?.success);
  const isFableReady = Boolean(activeQuestionItem?.slots[resolveGeneralQuestionSlot(activeSystem, 'claude_fable')]?.success);

  const stage1CopyText = () => {
    if (activeSlotData?.promptUsed) {
      return formatGeneralPromptForCopy(activeSlotData.systemInstructionUsed || '', activeSlotData.promptUsed);
    }
    if (!effectiveQuestionText) return '';
    const ctx = buildGeneralQuestionStage1Context({
      personId,
      systemId: activeSystem,
      question: effectiveQuestionText,
      profile,
      placements,
      apiIntervals: loadedIntervals,
      enrichment: loadedEnrichment || enrichment
    });
    return formatGeneralPromptForCopy(ctx.systemInstruction, ctx.prompt);
  };

  return (
    <div id="general-question-section" className="glass-panel rounded-2xl overflow-hidden transition-all scroll-mt-6">
      {/* Header */}
      <div
        onClick={onToggleExpand}
        className="glass-header-slab p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-2 cursor-pointer select-none"
      >
        <div className="flex items-center gap-2">
          <Compass className="w-4 h-4 text-sky-700 dark:text-sky-300" />
          <h4 className="text-sm font-bold text-slate-900 dark:text-white">
            9. Ask General Question (Blind Blueprint &rarr; Real-Sky Mesh)
          </h4>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300 tabular-nums">
            {questions.length} Saved Question{questions.length === 1 ? '' : 's'}
          </span>
          <button
            type="button"
            className="glass-control p-1.5 rounded-lg text-slate-700 dark:text-slate-300 transition cursor-pointer"
            title={expanded ? 'Minimize General Question Studio' : 'Expand General Question Studio'}
          >
            {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="p-4 sm:p-5 space-y-4">
          {/* Saved Questions Bar + New Question */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setActiveQuestionId(null);
                setValidationError(null);
              }}
              className={`flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer shrink-0 ${
                activeQuestionId === null
                  ? 'bg-sky-600 text-white shadow'
                  : 'glass-control text-slate-800 dark:text-slate-200'
              }`}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Question</span>
            </button>

            {questions.map(q => {
              const isSelected = q.id === activeQuestionId;
              return (
                <div
                  key={q.id}
                  className={`flex items-center gap-1 rounded-xl border transition max-w-[260px] ${
                    isSelected
                      ? 'bg-sky-600/15 border-sky-500/60 text-sky-900 dark:text-sky-200'
                      : 'glass-control text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setActiveQuestionId(q.id);
                      setValidationError(null);
                    }}
                    className="px-2.5 py-1.5 text-xs font-semibold truncate cursor-pointer text-left"
                    title={q.question}
                  >
                    {q.question}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteQuestion(q.id)}
                    className="pr-2 pl-0.5 py-1.5 text-slate-400 hover:text-rose-500 cursor-pointer shrink-0"
                    title="Delete saved question"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>

          <div className="glass-subpanel rounded-2xl overflow-hidden">
            {/* System + Stage 1 Provider Controls */}
            <div className="glass-header-slab px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="glass-segmented rounded-xl p-0.5 flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => setActiveSystem('parashara_jaimini')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer whitespace-nowrap ${
                      activeSystem === 'parashara_jaimini'
                        ? 'glass-nav-active text-white dark:text-amber-100'
                        : 'text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    Parashara / Jaimini
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveSystem('kp_system')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer whitespace-nowrap ${
                      activeSystem === 'kp_system'
                        ? 'bg-sky-600 text-white shadow'
                        : 'text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    KP System
                  </button>
                </div>

                {/* Gemini Stage 1 */}
                {isGeminiReady ? (
                  <button
                    type="button"
                    onClick={() => setSelectedProvider('gemini_pro')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                      selectedProvider === 'gemini_pro'
                        ? 'glass-nav-active text-white dark:text-amber-100'
                        : 'glass-control text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <span>Gemini Blueprint</span>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={runningStage1Slot !== null || validatingWindowId !== null || !effectiveQuestionText}
                    onClick={() => handleRunStage1('gemini_pro')}
                    className="glass-btn-primary px-3 py-1.5 rounded-xl text-xs font-bold text-slate-950 flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    {runningStage1Slot === resolveGeneralQuestionSlot(activeSystem, 'gemini_pro') ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    <span>Gemini Stage 1</span>
                  </button>
                )}

                {/* Fable Stage 1 */}
                {isFableReady ? (
                  <button
                    type="button"
                    onClick={() => setSelectedProvider('claude_fable')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                      selectedProvider === 'claude_fable'
                        ? 'bg-purple-600 text-white shadow'
                        : 'glass-control text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <span>Fable Blueprint</span>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={runningStage1Slot !== null || validatingWindowId !== null || !effectiveQuestionText}
                    onClick={() => handleRunStage1('claude_fable')}
                    className="bg-purple-600 hover:bg-purple-500 px-3 py-1.5 rounded-xl text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shadow"
                  >
                    {runningStage1Slot === resolveGeneralQuestionSlot(activeSystem, 'claude_fable') ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Compass className="w-3.5 h-3.5" />
                    )}
                    <span>Fable Stage 1</span>
                  </button>
                )}

                {(runningStage1Slot !== null || validatingWindowId !== null) && (
                  <button
                    type="button"
                    onClick={handleCancelAny}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-500/20 text-rose-800 dark:text-rose-200 border border-rose-500/40 text-xs font-semibold cursor-pointer"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Cancel</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={!effectiveQuestionText}
                  onClick={() => copyText(stage1CopyText(), 'stage1')}
                  className={`h-8 px-2.5 rounded-xl flex items-center gap-1 cursor-pointer disabled:opacity-40 ${
                    copiedKey === 'stage1'
                      ? 'bg-emerald-500/20 border border-emerald-500/50 text-emerald-700 dark:text-emerald-300'
                      : 'glass-control text-slate-700 dark:text-slate-200'
                  }`}
                  title="Copy Stage 1 Blind Blueprint prompt (zero transits)"
                >
                  {copiedKey === 'stage1' ? <Check className="w-3.5 h-3.5" /> : <><Eye className="w-3.5 h-3.5" /><Copy className="w-3 h-3 opacity-75" /></>}
                </button>
              </div>

              {activeQuestionItem && (
                <button
                  type="button"
                  onClick={() =>
                    downloadGeneralQuestionPdf({
                      profile,
                      symbolicLabel,
                      questionItem: activeQuestionItem,
                      slotId: activeSlotId
                    })
                  }
                  className="glass-btn-primary w-8 h-8 rounded-xl flex items-center justify-center text-slate-950 cursor-pointer"
                  title="Download Stage 1 + Stage 2 Mesh Report PDF"
                  aria-label="Download General Question PDF"
                >
                  <Download className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Question Composer or Active Question Banner */}
            <div className="px-4 sm:px-5 pt-4">
              {activeQuestionItem ? (
                <div className="glass-control rounded-xl px-4 py-3 space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                    Active Question · Stage 1 Blind (Zero Transits Sent)
                  </div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    {activeQuestionItem.question}
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <textarea
                    rows={2}
                    value={newQuestionDraft}
                    onChange={e => setNewQuestionDraft(e.target.value)}
                    placeholder="Ask any general life question (e.g., Do I have the capability of buying a house? What about settling abroad or marriage?)"
                    className="glass-control w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500/60 resize-none"
                  />
                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    {[
                      'Do I have the capability of buying a house?',
                      'Do I have a strong chance of foreign settlement?',
                      'When and how can marriage materialize?'
                    ].map(sample => (
                      <button
                        key={sample}
                        type="button"
                        onClick={() => setNewQuestionDraft(sample)}
                        className="glass-control px-2.5 py-1 rounded-lg text-slate-600 dark:text-slate-300 hover:text-sky-700 dark:hover:text-sky-300 cursor-pointer transition"
                      >
                        {sample}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Stage 1 + Stage 2 Content Area */}
            <div className="p-4 sm:p-5 space-y-5">
              {validationError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-800 dark:text-rose-200 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{validationError}</span>
                </div>
              )}

              {runningStage1Slot === activeSlotId ? (
                <div className="py-12 flex flex-col items-center justify-center text-center space-y-3">
                  <Loader2 className="w-7 h-7 text-sky-600 dark:text-sky-400 animate-spin" />
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    Stage 1: Building Blind Hypothesis Blueprint (Zero Transits)...
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 max-w-lg leading-relaxed">
                    Synthesizing natal promise, up to 6 nearest high-possibility Dasha-Bhukti windows, and Direct vs. Retrograde/Adisara transit mesh recipes without peeking at the live sky.
                  </p>
                </div>
              ) : activeSlotData?.success ? (
                <>
                  {/* Stage 2 Interactive Candidate Window Validation Cards */}
                  {activeSlotData.parsedWindows.length > 0 && (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h5 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                            <ShieldCheck className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                            <span>
                              Stage 2: Validate Against Real Sky ({activeSlotData.parsedWindows.length} Candidate Windows)
                            </span>
                          </h5>
                          <p className="text-[11px] text-slate-600 dark:text-slate-400">
                            Validate one focused window at a time for peak precision, or run all sequentially (one-by-one).
                          </p>
                        </div>

                        <button
                          type="button"
                          disabled={validatingWindowId !== null || runningStage1Slot !== null}
                          onClick={handleValidateAllSequentially}
                          className="glass-btn-primary px-3.5 py-1.5 rounded-xl text-xs font-bold text-slate-950 flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                        >
                          {validatingAllProgress ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              <span>
                                Validating {validatingAllProgress.done}/{validatingAllProgress.total}...
                              </span>
                            </>
                          ) : (
                            <>
                              <RefreshCw className="w-3.5 h-3.5" />
                              <span>Validate All {activeSlotData.parsedWindows.length} (One-by-One)</span>
                            </>
                          )}
                        </button>
                      </div>

                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                        {activeSlotData.parsedWindows.map(win => {
                          const val = activeSlotData.validationsByWindowId?.[win.id];
                          const isRunningThis = validatingWindowId === win.id;
                          const isExpanded = expandedValidationId === win.id;

                          return (
                            <div
                              key={win.id}
                              className="glass-control rounded-2xl p-4 flex flex-col justify-between gap-3"
                            >
                              <div className="space-y-2">
                                <div className="flex items-start justify-between gap-2">
                                  <div>
                                    <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                                      #{win.rank} · {win.startDate} &rarr; {win.endDate}
                                    </div>
                                    <div className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                                      {win.mdLord} MD &gt; {win.adLord} AD
                                    </div>
                                  </div>

                                  <div className="text-right shrink-0 tabular-nums">
                                    <div className="text-xs font-mono font-bold text-amber-700 dark:text-amber-300">
                                      Ideal {win.idealPct}%
                                    </div>
                                    {val && val.adjustedPct !== null && (
                                      <div
                                        className={`text-xs font-mono font-extrabold ${
                                          val.adjustedPct >= 70
                                            ? 'text-emerald-700 dark:text-emerald-300'
                                            : val.adjustedPct >= 45
                                            ? 'text-amber-700 dark:text-amber-300'
                                            : 'text-rose-700 dark:text-rose-300'
                                        }`}
                                      >
                                        Real {val.adjustedPct}%
                                      </div>
                                    )}
                                  </div>
                                </div>

                                <div className="text-[11px] text-slate-700 dark:text-slate-200 leading-relaxed">
                                  <strong>Mesh:</strong> {win.requiredSlowPlanets || win.recipeSummary}
                                </div>
                                {win.retroVsDirectNote && (
                                  <div className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                                    <strong>Motion (Direct / Retro):</strong> {win.retroVsDirectNote}
                                  </div>
                                )}
                                {win.starLordCondition && (
                                  <div className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                                    <strong>Star-Lord:</strong> {win.starLordCondition}
                                  </div>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-300/50 dark:border-white/10">
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    disabled={validatingWindowId !== null || runningStage1Slot !== null}
                                    onClick={() => handleValidateSingleWindow(win)}
                                    className="px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                                  >
                                    {isRunningThis ? (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <ShieldCheck className="w-3 h-3" />
                                    )}
                                    <span>
                                      {isRunningThis
                                        ? 'Checking Real Sky...'
                                        : val
                                        ? 'Re-Validate Sky'
                                        : 'Validate vs Real Sky'}
                                    </span>
                                  </button>

                                  {val && (
                                    <button
                                      type="button"
                                      onClick={() => setExpandedValidationId(isExpanded ? null : win.id)}
                                      className="glass-control px-2.5 py-1.5 rounded-xl text-[11px] font-semibold text-slate-800 dark:text-slate-200 cursor-pointer"
                                    >
                                      {isExpanded ? 'Hide Audit' : 'View Audit'}
                                    </button>
                                  )}
                                </div>

                                {val && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      copyText(
                                        formatGeneralPromptForCopy(val.systemInstructionUsed || '', val.promptUsed || ''),
                                        `val-${win.id}`
                                      )
                                    }
                                    className="glass-control h-7 px-2 rounded-lg text-[10px] flex items-center gap-1 cursor-pointer"
                                    title="Copy Stage 2 Real-Sky validation prompt"
                                  >
                                    {copiedKey === `val-${win.id}` ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                                  </button>
                                )}
                              </div>

                              {val && isExpanded && (
                                <div className="mt-2 pt-3 border-t border-slate-300/60 dark:border-white/10 rounded-xl bg-white/75 dark:bg-slate-950/55 p-3.5 max-h-[460px] overflow-y-auto space-y-2">
                                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] font-mono text-slate-600 dark:text-slate-300">
                                    <span>{val.verdict}</span>
                                    {val.peakSubWindow && <span>Peak: {val.peakSubWindow}</span>}
                                  </div>
                                  {renderEditorialMarkdown(val.answerMarkdown)}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Full Stage 1 Editorial Blueprint */}
                  <article className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white/80 dark:bg-slate-950/45 overflow-hidden shadow-sm">
                    <div className="px-6 py-3.5 sm:px-9 border-b border-slate-200/80 dark:border-white/10 bg-slate-50/75 dark:bg-white/[0.02] flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
                      <span className="font-semibold uppercase tracking-wider text-sky-800 dark:text-sky-300">
                        Stage 1 Blind Blueprint · {activeSystem === 'kp_system' ? 'KP System' : 'Parashara / Jaimini'} · Zero Transits
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="font-mono">{activeSlotData.modelUsed}</span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {(activeSlotData.executionTimeMs / 1000).toFixed(1)}s
                        </span>
                      </div>
                    </div>
                    <div className="max-h-[700px] overflow-y-auto px-6 py-7 sm:px-9">
                      <div className="mx-auto max-w-[82ch]">
                        {renderEditorialMarkdown(activeSlotData.displayMarkdown || activeSlotData.answerMarkdown)}
                      </div>
                    </div>
                  </article>
                </>
              ) : (
                <div className="py-10 text-center space-y-2 text-slate-600 dark:text-slate-400">
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Stage 1 sends zero transit data — pure Natal + Dasha-Bhukti hypothesis first.
                  </div>
                  <p className="text-[11px] max-w-xl mx-auto leading-relaxed">
                    Type any life question above and click <strong>Gemini Stage 1</strong> or <strong>Fable Stage 1</strong>. You will get up to 6 nearest high-possibility Dasha-Bhukti windows with full Direct / Retrograde / Star-Lord transit recipes — then validate any single window (or all 6 one-by-one) against the real sky.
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
